// @ts-check
/* What the metrics page says about a person's own sessions, worked out from the list of them. No
   React and no I/O. Days, weeks and hours are read on the clock of the machine that shows the page:
   "when you work" is about the reader's day, not UTC. */

import { closed } from '../closed-value.js'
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
 * shown as zero.
 * @typedef {object} MetricsSession
 * @property {string} id
 * @property {string} startTime         ISO time, with its time of day
 * @property {string} harness           the harness slug
 * @property {string} projectKey
 * @property {string} projectLabel
 * @property {number} durationMins
 * @property {number} [totalTokens]     used for a usual session only: it holds the context, so it is never added up
 * @property {number} [outputTokens]
 * @property {number} [turnCount]
 * @property {number} [toolCallCount]
 * @property {number} [commitCount]
 */

/** @typedef {{ start: Date, end: Date, sessions: number, minutes: number }} MetricsPeriod  end is the first moment after it */
/** @typedef {{ key: string, label: string, sessions: number }} MetricsCount */
/** @typedef {{ key: string, label: string, typical: number, long: number }} UsualRow */

/**
 * @typedef {object} MetricsSummary
 * @property {MetricsBucket} bucket
 * @property {MetricsPeriod[]} periods    every period of the range, the empty ones too
 * @property {{ sessions: number, minutes: number, outputTokens: number | null, toolCalls: number | null, withCommit: number | null }} totals
 * @property {number[][]} hours           sessions started, by weekday (monday first) and hour
 * @property {{ weekday: number, hour: number } | null} busiest   null without one clear peak
 * @property {MetricsCount[]} byHarness   most first; the harness filter does not apply to it
 * @property {MetricsCount[]} byProject   most first; the project filter does not apply to it
 * @property {UsualRow[] | null} usual    null for too few sessions to say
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

/** @type {readonly { key: string, label: string, read: (session: MetricsSession) => number | undefined }[]} */
const USUAL = Object.freeze([
  { key: 'time', label: 'time', read: (session) => session.durationMins },
  { key: 'tokens', label: 'tokens', read: (session) => session.totalTokens },
  { key: 'tools', label: 'tool calls', read: (session) => session.toolCallCount },
  { key: 'turns', label: 'turns', read: (session) => session.turnCount },
])

/** @param {MetricsSession[]} sessions @returns {UsualRow[] | null} */
function usualOf(sessions) {
  const rows = USUAL.flatMap(({ key, label, read }) => {
    const { count, median, p90 } = medianAndP90(sessions.flatMap((session) => read(session) ?? []))
    return count < USUAL_MIN || median === null || p90 === null ? [] : [{ key, label, typical: median, long: p90 }]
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

/**
 * @param {readonly MetricsSession[]} sessions
 * @param {{ range: MetricsRange, now: Date, harness?: string | null, project?: string | null }} view
 * @returns {MetricsSummary}
 */
export function summarizeSessions(sessions, { range, now, harness = null, project = null }) {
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
  return {
    bucket,
    periods,
    totals: {
      sessions: shown.length,
      minutes: periods.reduce((sum, period) => sum + period.minutes, 0),
      outputTokens: totalOf(shown, (session) => session.outputTokens),
      toolCalls: totalOf(shown, (session) => session.toolCallCount),
      withCommit: totalOf(shown, (session) => (session.commitCount === undefined ? undefined : Number(session.commitCount > 0))),
    },
    hours,
    busiest: busiestOf(hours, shown.length),
    byHarness: ranked(harnesses),
    byProject: ranked(projects),
    usual: usualOf(shown),
  }
}
