// @ts-check
/* What the metrics page says about a person's own sessions, worked out from the list of them. No
   React and no I/O. Days, weeks and hours are read on the clock of the machine that shows the page:
   "when you work" is about the reader's day, not UTC. */

import { closed } from '../closed-value.js'
import { formatDecimal } from '../format.js'
import { medianAndP90 } from './stats.js'
import { isKnownTime } from '../transcript/time.js'

const MetricsBucketValues = Object.freeze({
  Day: closed('day', 'day'),
  Week: closed('week', 'week'),
  Month: closed('month', 'month'),
})
/** The length of time one bar covers. @typedef {(typeof MetricsBucketValues)[keyof typeof MetricsBucketValues]} MetricsBucket */
export const MetricsBucket = MetricsBucketValues

const MetricsRangeValues = Object.freeze({
  FourWeeks: closed('4w', '4 weeks', { bucket: MetricsBucketValues.Day, count: 28 }),
  TwelveWeeks: closed('12w', '12 weeks', { bucket: MetricsBucketValues.Week, count: 12 }),
  Year: closed('1y', '1 year', { bucket: MetricsBucketValues.Month, count: 12 }),
  All: closed('all', 'all', { bucket: null, count: null }),
})
/** How far back the page looks. @typedef {(typeof MetricsRangeValues)[keyof typeof MetricsRangeValues]} MetricsRange */
export const MetricsRange = MetricsRangeValues
/** @type {readonly MetricsRange[]} */
export const METRICS_RANGES = Object.freeze(Object.values(MetricsRangeValues))

/** Reads a stored or typed range; anything unknown is the default. @param {unknown} wire @returns {MetricsRange} */
export const metricsRangeOf = (wire) => METRICS_RANGES.find((range) => range.wire === wire) ?? MetricsRange.TwelveWeeks

/**
 * One session. Leave a count out when it is not known: a total over it is then left out too, never
 * shown as zero. Output tokens are the exception, because some harnesses never report them: they are
 * added up over the sessions that have a count, and the total says how many those are. An output
 * token count of 0 is read as not counted.
 * @typedef {object} MetricsSession
 * @property {string} id
 * @property {string} startTime         ISO time, with its time of day
 * @property {string} harness           the harness slug
 * @property {string} projectKey
 * @property {string} projectLabel
 * @property {number} durationMins
 * @property {number} [totalTokens]     used for a usual session only: it holds the context, so it is never added up. 0 is read as not counted
 * @property {number} [outputTokens]
 * @property {number} [turnCount]
 * @property {number} [toolCallCount]
 * @property {number} [commitCount]
 */

/**
 * One prompt and the files edited while it was answered, each named once.
 * @typedef {{ sessionId: string, editedFiles: readonly string[] }} MetricsPrompt
 */
/** @typedef {{ path: string, count: number }} FileCount */
/** @typedef {{ start: Date, end: Date, sessions: number, minutes: number }} MetricsPeriod  end is the first moment after it */
/** @typedef {{ key: string, label: string, sessions: number }} MetricsCount */
/** @typedef {{ key: string, label: string, typical: number, long: number }} UsualRow */

/**
 * One thing about this session next to the same thing in the person's other sessions.
 * @typedef {object} UsualComparison
 * @property {string} key
 * @property {string} label
 * @property {number} at        where this session is on the row's scale, 0 to 1
 * @property {number} usualAt   where the usual session is on the same scale
 * @property {string} note      the comparison in words
 */

/**
 * @typedef {object} MetricsSummary
 * @property {MetricsBucket} bucket
 * @property {MetricsPeriod[]} periods    every period of the range, the empty ones too
 * @property {{ sessions: number, minutes: number, outputTokens: number | null, outputTokensFrom: number, toolCalls: number | null, withCommit: number | null }} totals   outputTokensFrom: how many of the sessions have an output token count
 * @property {number[][]} hours           sessions started, by weekday (monday first) and hour
 * @property {{ weekday: number, hour: number } | null} busiest   null without one clear peak
 * @property {MetricsCount[]} byHarness   most first; the harness filter does not apply to it
 * @property {MetricsCount[]} byProject   most first; the project filter does not apply to it
 * @property {UsualRow[] | null} usual    null for too few sessions to say
 * @property {FileCount[]} edited         the prompts that edited each file, most first
 * @property {FileCount[]} editedAgain    how often a later prompt of the same session edited the file again
 */

const USUAL_MIN = 10
const BUSIEST_MIN = 20
const DAY_MS = 86_400_000
/** monday is 0. @param {Date} date */
const weekdayOf = (date) => (date.getDay() + 6) % 7

/** The start of the period a moment is in, moved by whole periods. Calendar arithmetic, so a clock change moves nothing. @param {Date} date @param {MetricsBucket} bucket @param {number} [by] */
function startOf(date, bucket, by = 0) {
  const year = date.getFullYear(), month = date.getMonth(), day = date.getDate()
  if (bucket.wire === MetricsBucket.Month.wire) return new Date(year, month + by, 1)
  if (bucket.wire === MetricsBucket.Week.wire) return new Date(year, month, day - weekdayOf(date) + by * 7)
  return new Date(year, month, day + by)
}

/** @param {number} days */
const bucketFor = (days) => (days <= 35 ? MetricsBucket.Day : days <= 182 ? MetricsBucket.Week : MetricsBucket.Month)

/** @param {MetricsRange} range @param {Date} now @param {number} first the earliest session @returns {{ bucket: MetricsBucket, periods: MetricsPeriod[] }} */
function layPeriods(range, now, first) {
  const bucket = range.bucket ?? bucketFor((now.getTime() - first) / DAY_MS)
  let start = range.count === null ? startOf(new Date(first), bucket) : startOf(now, bucket, 1 - range.count)
  /** @type {MetricsPeriod[]} */
  const periods = []
  while (start <= now) {
    const end = startOf(start, bucket, 1)
    periods.push({ start, end, sessions: 0, minutes: 0 })
    start = end
  }
  return { bucket, periods }
}

/** @param {Map<string, MetricsCount>} counts @param {string} key @param {string} label */
function add(counts, key, label) {
  const count = counts.get(key)
  if (count) count.sessions += 1
  else counts.set(key, { key, label, sessions: 1 })
}
/** @param {Map<string, MetricsCount>} counts */
const ranked = (counts) => [...counts.values()].sort((a, b) => b.sessions - a.sessions || a.label.localeCompare(b.label))

/** A total, or null as soon as one session does not know its part. @param {MetricsSession[]} sessions @param {(session: MetricsSession) => number | undefined} read */
const totalOf = (sessions, read) => sessions.reduce((/** @type {number | null} */ total, session) => {
  const value = read(session)
  return total === null || typeof value !== 'number' ? null : total + value
}, 0)

/** @type {readonly { key: string, label: string, more: string, less: string, compared: boolean, read: (session: MetricsSession) => number | undefined }[]} */
const USUAL = Object.freeze([
  { key: 'time', label: 'time', more: 'longer', less: 'shorter', compared: true, read: (session) => session.durationMins },
  // a session nobody counted can arrive as 0, and one that used none says nothing about a usual session
  { key: 'tokens', label: 'tokens', more: 'more', less: 'fewer', compared: true, read: (session) => session.totalTokens || undefined },
  { key: 'tools', label: 'tool calls', more: 'more', less: 'fewer', compared: true, read: (session) => session.toolCallCount },
  // the session header already says how many turns there are, and tool calls move with them
  { key: 'turns', label: 'turns', more: 'more', less: 'fewer', compared: false, read: (session) => session.turnCount },
])

/** @param {MetricsSession[]} sessions @returns {UsualRow[] | null} */
function usualOf(sessions) {
  const rows = USUAL.flatMap(({ key, label, read }) => {
    const { count, median, p90 } = medianAndP90(sessions.flatMap((session) => read(session) ?? []))
    return count < USUAL_MIN || median === null || p90 === null ? [] : [{ key, label, typical: median, long: p90 }]
  })
  return rows.length > 0 ? rows : null
}

const NEARLY_ALL = 0.9
/** within this factor of the usual, either way, a session is about usual */
const ABOUT = 1.5

/** @param {number} value @param {number} usual @param {number[]} others @param {{ more: string, less: string }} words */
function noteOf(value, usual, others, { more, less }) {
  /** @param {(other: number) => boolean} test */
  const share = (test) => others.filter(test).length / others.length
  if (share((other) => other < value) >= NEARLY_ALL) return `${more} than 9 in 10`
  if (share((other) => other > value) >= NEARLY_ALL) return `${less} than 9 in 10`
  if (value === usual || (value < usual * ABOUT && value > usual / ABOUT)) return 'about usual'
  if (value < usual) return `${less} than usual`
  const times = value / usual
  return Number.isFinite(times) ? `${times < 3 ? Number(formatDecimal(times, 1)) : Math.round(times)}× your usual` : `${more} than usual`
}

/**
 * One session next to the person's others. Null when the session is not in the list, or when there
 * are too few others to call anything usual.
 * @param {readonly MetricsSession[]} sessions  the list the metrics page reads, this session in it
 * @param {string} id
 * @returns {UsualComparison[] | null}
 */
export function compareWithUsual(sessions, id) {
  const session = sessions.find((one) => one.id === id)
  if (!session) return null
  const rows = USUAL.filter((row) => row.compared).flatMap(({ key, label, read, ...words }) => {
    const value = read(session)
    const others = sessions.flatMap((other) => { const known = other.id === id ? undefined : read(other); return typeof known === 'number' && Number.isFinite(known) ? [known] : [] })
    const { median, p90 } = medianAndP90(others)
    if (typeof value !== 'number' || !Number.isFinite(value) || others.length < USUAL_MIN || median === null || p90 === null) return []
    const top = Math.max(value, p90)
    return [{ key, label, at: top > 0 ? value / top : 0, usualAt: top > 0 ? median / top : 0, note: noteOf(value, median, others, words) }]
  })
  return rows.length > 0 ? rows : null
}

/** @param {number[][]} hours @param {number} sessions */
function busiestOf(hours, sessions) {
  if (sessions < BUSIEST_MIN) return null
  const days = hours.map((day) => day.reduce((sum, count) => sum + count, 0))
  const clock = Array.from({ length: 24 }, (_, hour) => hours.reduce((sum, day) => sum + day[hour], 0))
  /** @param {number[]} counts */
  const peak = (counts) => { const most = Math.max(...counts); return counts.indexOf(most) === counts.lastIndexOf(most) ? counts.indexOf(most) : -1 }
  const weekday = peak(days), hour = peak(clock)
  return weekday < 0 || hour < 0 ? null : { weekday, hour }
}

/** @param {Map<string, number>} counts @returns {FileCount[]} */
const rankedFiles = (counts) => [...counts].map(([path, count]) => ({ path, count })).sort((a, b) => b.count - a.count || a.path.localeCompare(b.path))

/** @param {readonly MetricsPrompt[]} prompts @param {MetricsSession[]} sessions */
function filesOf(prompts, sessions) {
  /** @type {Map<string, Set<string>>} the files each session has edited so far */
  const seen = new Map(sessions.map((session) => [session.id, new Set()]))
  const edited = new Map(), again = new Map()
  for (const { sessionId, editedFiles } of prompts) {
    const before = seen.get(sessionId)
    if (!before) continue
    for (const path of editedFiles) {
      edited.set(path, (edited.get(path) ?? 0) + 1)
      if (before.has(path)) again.set(path, (again.get(path) ?? 0) + 1)
      before.add(path)
    }
  }
  return { edited: rankedFiles(edited), editedAgain: rankedFiles(again) }
}

/**
 * @param {readonly MetricsSession[]} sessions
 * @param {{ range: MetricsRange, now: Date, harness?: string | null, project?: string | null, prompts?: readonly MetricsPrompt[] }} view
 * @returns {MetricsSummary}
 */
export function summarizeSessions(sessions, { range, now, harness = null, project = null, prompts = [] }) {
  const timed = sessions.flatMap((session) => {
    const at = Date.parse(session.startTime)
    return !isKnownTime(session.startTime) || at > now.getTime() ? [] : [{ session, at }]
  }).sort((a, b) => a.at - b.at)
  const { bucket, periods } = layPeriods(range, now, timed[0]?.at ?? now.getTime())
  const from = periods[0].start.getTime()
  const harnesses = new Map(), projects = new Map()
  const hours = Array.from({ length: 7 }, () => new Array(24).fill(0))
  /** @type {MetricsSession[]} */
  const shown = []
  let index = 0
  for (const { session, at } of timed) {
    if (at < from) continue
    const inHarness = harness === null || session.harness === harness, inProject = project === null || session.projectKey === project
    if (inProject) add(harnesses, session.harness, session.harness)
    if (inHarness) add(projects, session.projectKey, session.projectLabel)
    if (!inHarness || !inProject) continue
    while (periods[index].end.getTime() <= at) index += 1
    const minutes = Number.isFinite(session.durationMins) ? Math.max(0, session.durationMins) : 0, date = new Date(at)
    periods[index].sessions += 1
    periods[index].minutes += minutes
    hours[weekdayOf(date)][date.getHours()] += 1
    shown.push(session)
  }
  const written = shown.flatMap((session) => session.outputTokens || [])
  return {
    bucket,
    periods,
    totals: {
      sessions: shown.length,
      minutes: periods.reduce((sum, period) => sum + period.minutes, 0),
      outputTokens: shown.length > 0 && written.length === 0 ? null : written.reduce((sum, count) => sum + count, 0),
      outputTokensFrom: written.length,
      toolCalls: totalOf(shown, (session) => session.toolCallCount),
      withCommit: totalOf(shown, (session) => (session.commitCount === undefined ? undefined : Number(session.commitCount > 0))),
    },
    hours,
    busiest: busiestOf(hours, shown.length),
    byHarness: ranked(harnesses),
    byProject: ranked(projects),
    usual: usualOf(shown),
    ...filesOf(prompts, shown),
  }
}
