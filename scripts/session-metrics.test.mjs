#!/usr/bin/env node
/* The metrics page: what is counted, which period it falls in, when there is too little to say, and
   the page that shows it. Cases: scripts/testdata/session-metrics.yaml (+ .manifest.yaml).
   Run: pnpm test:session-metrics; mutations: pnpm test:session-metrics:mutations. */
import { loadFixturePair, withMountedSource, createReport, click } from './mounted-parts.mjs'

const CASES = 'scripts/testdata/session-metrics.yaml'
const REQUIRED = 'scripts/testdata/session-metrics.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { summaries: 'requiredSummaryNames', patterns: 'requiredPatternNames', comparisons: 'requiredComparisonNames', page: 'requiredPageNames' })
const report = createReport('session metrics')
const now = new Date(fixture.now)
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? null
const same = (label, actual, expected) => report.check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)
const dayOf = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

const sessionsOf = (row) => fixture.sessions
  .filter((session) => !row.only || row.only.includes(session.id))
  .map((session) => Object.fromEntries(Object.entries(session).filter(([key]) => !(row.drop ?? []).includes(key) && !(row.dropFrom?.[session.id] ?? []).includes(key))))
  .map((session) => ({ ...session, ...row.set?.[session.id] }))

await withMountedSource(async ({ load, mount, window, React }) => {
  const { MetricsRange, metricsRangeOf, compareWithUsual, summarizeSessions } = await load('/src/ui/analytics/session-metrics.js')
  const { default: SessionMetrics } = await load('/src/ui/analytics/SessionMetrics.jsx')

  const read = (summary) => ({
    bucket: summary.bucket.wire, periods: summary.periods.length,
    first: dayOf(summary.periods[0].start), last: dayOf(summary.periods[summary.periods.length - 1].start),
    ...summary.totals,
    byHarness: summary.byHarness.map((row) => `${row.key} ${row.sessions}`).join(', '),
    byProject: summary.byProject.map((row) => `${row.key} ${row.sessions}`).join(', '),
    busiest: summary.busiest && `${WEEKDAYS[summary.busiest.weekday]} ${summary.busiest.hour}`,
    usual: summary.usual && summary.usual.map((row) => `${row.label} ${Math.round(row.typical)}/${Math.round(row.long)}`).join(', '),
  })
  for (const row of fixture.summaries) {
    const summary = summarizeSessions(sessionsOf(row), { range: metricsRangeOf(row.range), now, harness: row.harness, project: row.project })
    const got = read(summary)
    for (const [key, value] of Object.entries(row.want)) same(`${row.name}: ${key}`, got[key], value)
    same(`${row.name}: the bars add up to the total`, summary.periods.reduce((sum, period) => sum + period.sessions, 0), summary.totals.sessions)
    same(`${row.name}: the hours add up to the total`, summary.hours.flat().reduce((sum, count) => sum + count, 0), summary.totals.sessions)
  }
  for (const row of fixture.patterns) {
    const [weekday, hour] = row.peak ?? [0, 9]
    const sessions = Array.from({ length: row.times }, (_, index) => {
      const off = row.tie ? index % 2 : index % 4 === 3 ? 1 : 0
      return { ...fixture.sessions[0], id: String(index), startTime: new Date(2026, 10, 30 + weekday + off, hour + off).toISOString(), durationMins: 2 + index * 2, totalTokens: 200 + index * 200, toolCallCount: 3, turnCount: 7 }
    })
    const got = read(summarizeSessions(sessions, { range: MetricsRange.TwelveWeeks, now }))
    for (const [key, value] of Object.entries(row.want)) same(`${row.name}: ${key}`, got[key], value)
  }
  for (const row of fixture.comparisons) {
    const session = (id, value) => ({ ...fixture.sessions[0], id, durationMins: value, totalTokens: value, toolCallCount: value })
    const counted = (one, who) => (row.uncounted === who ? { ...one, totalTokens: 0 } : one)
    const others = Array.from({ length: row.others }, (_, index) => counted(session(String(index), row.zero ? 0 : row.same ? 10 : (index + 1) * 10), 'others'))
    const own = Object.fromEntries(Object.entries(counted(session('this', row.value), 'this')).filter(([key]) => !row.unknown?.includes(key)))
    const got = compareWithUsual(row.missing ? others : [...others, own], 'this')
    same(row.name, got && got.map((one) => `${one.label} ${one.note}`), row.want)
    if (row.want) same(`${row.name}: where the bar and the tick stand`, [got[0].at, got[0].usualAt].map((at) => Number(at.toFixed(2))), [row.at, row.usualAt])
  }
  for (const row of fixture.page) {
    const opened = []
    const mounted = await mount(React.createElement(SessionMetrics, { sessions: sessionsOf(row), now, range: MetricsRange.FourWeeks, empty: 'index your sessions', onProjectOpen: (key) => opened.push(key), ...(row.projectKey ? { projectKey: row.projectKey } : {}), ...(row.prompts ? { prompts: fixture.prompts, promptsCut: !!row.promptsCut } : {}), ...(row.href ? { projectHref: (key) => `/analytics/${key}` } : {}) }))
    const all = (selector) => [...mounted.container.querySelectorAll(selector)]
    const part = (title) => all('.gan-m-part').find((node) => text(node.querySelector('h2')) === title)
    const names = (title) => [...(part(title)?.querySelectorAll('li') ?? [])].map(text)
    const press = async (selector, test) => { await mounted.act(async () => { click(window, all(selector).find(test)) }); await mounted.settle(20) }
    if (row.menu) await press('.menu-trigger', (node) => node.getAttribute('aria-label') === row.menu)
    if (row.press) await press(row.menu ? '.menu-pop:not([hidden]) [role="menuitem"]' : '.gan-m-ranked button', (node) => text(node).startsWith(row.press))
    const got = {
      totals: all('.gan-m-totals li').map(text), title: text(part('sessions per day')?.querySelector('h2')), bars: all('.gan-m-bars > span').length,
      harnesses: names('by harness'), usual: !!part('your usual session'), pressed: all('.gan-m-ranked [aria-pressed="true"]').map(text), clear: all('.gan-m-clear').length === 1,
      opened, menus: all('.menu-trigger').map((node) => node.getAttribute('aria-label')), parts: all('.gan-m-part > header h2, .gan-m-tabletitle').map(text), files: names('files edited most'), again: names('edited again in the same session'), unit: text(part('files edited most')?.querySelector('.gan-m-aside')),
      links: all('.gan-m-ranked a').map((node) => node.getAttribute('href')), empty: text(mounted.container.querySelector('.gan-m-empty p') ?? mounted.container.querySelector('.gan-m-empty')),
    }
    for (const [key, value] of Object.entries(row.want)) same(`${row.name}: ${key}`, got[key], value)
    await mounted.unmount()
  }
})

report.finish('every session is in one bar and one hour, an unknown count is left out, and nothing is called usual from too few.')
