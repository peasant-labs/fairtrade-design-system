#!/usr/bin/env node
/* Mounted-source gate for one change's page: publishing is the first and only amber exit, the
   sessions behind the change are listed once each with coloured harness marks, the page says
   "sessions", and each number is said once and only when somebody counted it. Cases: scripts/testdata/change-detail.yaml (+ .manifest.yaml).
   Run: pnpm test:change-detail; mutations: pnpm test:change-detail:mutations. */
import { loadFixturePair, withMountedSource, createReport, click } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/change-detail.yaml'
const MANIFEST = 'scripts/testdata/change-detail.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST)
const report = createReport('change detail')
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

await withMountedSource(async ({ load, mount, React, window }) => {
  const ChangeDetail = (await load('/src/ui/graph/ChangeDetail.jsx')).default
  const { providerDisplayName } = await load('/src/ui/provider-policy.js')
  for (const { name, host, change, work, generate, expect } of fixture.cases) {
    const calls = []
    const mounted = await mount(React.createElement(ChangeDetail, {
      payload: {
        ...fixture.payload,
        ...change,
        work: work ?? Array.from({ length: generate }, (_, index) => ({ sessionId: `s${index}`, title: `Session ${index}`, harness: 'codex', binding: 'bound', tasks: [] })),
      },
      ...Object.fromEntries(host.map((callback) => [callback, (...args) => calls.push([callback, ...args])])),
    }))
    const all = (selector) => [...mounted.container.querySelectorAll(selector)]
    const is = (what, actual, wanted) => report.check(same(actual, wanted), `${name}: ${what} must be ${JSON.stringify(wanted)}, received ${JSON.stringify(actual)}`)
    is('the exits', all('.gmp-exits button').map(text), expect.exits)
    is('the amber exits', all('.gmp-exits .btn-primary').map(text), expect.primary)
    is('the sentence', text(all('.gmp-caption')[0]), expect.sentence)
    is('the totals', all('.gmp-totals > *').map(text), expect.totals)
    report.check(expect.totals.length > 0 || all('.gmp-totals').length === 0, `${name}: a strip with no totals must not be drawn`)
    if (expect.signals) is('the signals', all('.gmp-signal').map(text), expect.signals)
    if (expect.files) is('the file buttons', all('.gmp-file-head').map((button) => [button.getAttribute('aria-expanded'), button.getAttribute('aria-label')]), expect.files)
    if (expect.sessions) {
      is('the sessions', all('.gmp-change-session').map((row) => [
        row.querySelector('[role="img"]')?.getAttribute('aria-label'),
        text(row.querySelector('.gmp-change-session-name')),
        text(row.querySelector('.gmp-change-session-when')) ?? null,
        text(row.querySelector('.gmp-change-session-maybe')) ?? null,
      ]), expect.sessions.map(([harness, ...rest]) => [providerDisplayName(harness), ...rest]))
    }
    if (expect.shown) is('the sessions shown', all('.gmp-change-session').length, expect.shown)
    report.check(all('.gmp-change-session .pv-icon').every((mark) => mark.style.color.startsWith('var(--')), `${name}: every harness mark must carry its colour`)
    const words = text(mounted.container)
    for (const line of expect.lines) report.check(words.includes(line), `${name}: the page must read ${JSON.stringify(line)}`)
    for (const line of expect.absent) report.check(!words.includes(line), `${name}: the page must not read ${JSON.stringify(line)}`)
    is('the rows that open', all('button.gmp-change-session-name').length > 0, expect.open !== null)
    if (expect.open) {
      await mounted.act(() => click(window, all('button.gmp-change-session-name')[0]))
      is('the opened session', calls.pop(), ['onOpenSession', expect.open])
    }
    if (expect.primary.length) {
      await mounted.act(() => click(window, all('.gmp-exits .btn-primary')[0]))
      is('the publish press', calls.pop(), ['onShare', expect.published ?? Array.from({ length: generate }, (_, index) => `s${index}`)])
    }
    if (expect.more) {
      const [label, count, back] = expect.more
      const toggle = all('.gmp-detail-sec > .btn')[0]
      is('the disclosure', [text(toggle), toggle.getAttribute('aria-expanded')], [label, 'false'])
      await mounted.act(() => click(window, toggle))
      is('the opened list', [all('.gmp-change-session').length, text(toggle), toggle.getAttribute('aria-expanded')], [count, back, 'true'])
    }
    await mounted.unmount()
  }
})
report.finish("the change page's exits, sessions and words")
