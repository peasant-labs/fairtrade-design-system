#!/usr/bin/env node
/* Mounted-source gate for the page of one change: the facts under the title, one row per file with its
   counts, the diff a row opens, the linked sessions, the possible ones behind their own closed count,
   the publish press, the menu a host fills, and the end of the page. Cases: scripts/testdata/change-detail.yaml (+ .manifest.yaml).
   Run: pnpm test:change-detail; mutations: pnpm test:change-detail:mutations. */
import { loadFixturePair, withMountedSource, createReport, click } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/change-detail.yaml'
const MANIFEST = 'scripts/testdata/change-detail.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST)
const report = createReport('change detail')
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const generated = (count, binding) => Array.from({ length: count }, (_, index) => ({ sessionId: `${binding}${index}`, title: `Session ${index}`, harness: 'codex', binding, tasks: [] }))

await withMountedSource(async ({ load, mount, React, window }) => {
  const ChangeDetail = (await load('/src/ui/graph/ChangeDetail.jsx')).default
  const { providerDisplayName } = await load('/src/ui/provider-policy.js')
  for (const { name, host, change, work, generate, diffs = {}, backHref, expect } of fixture.cases) {
    const calls = []
    const asked = []
    const mounted = await mount(React.createElement(ChangeDetail, {
      payload: {
        ...fixture.payload,
        ...change,
        work: work ?? [...generated(generate.bound, 'bound'), ...generated(generate.candidate, 'candidate')],
      },
      backHref,
      nowMs: fixture.nowMs,
      getDiff: (file) => { asked.push(file.path); return diffs[file.path] },
      ...Object.fromEntries(host.map((callback) => [callback, (...args) => calls.push([callback, ...args])])),
    }))
    const all = (selector) => [...mounted.container.querySelectorAll(selector)]
    const is = (what, actual, wanted) => report.check(same(actual, wanted), `${name}: ${what} must be ${JSON.stringify(wanted)}, received ${JSON.stringify(actual)}`)
    const press = (node) => mounted.act(() => click(window, node))
    const rows = (list) => [...(list?.querySelectorAll('.gmp-change-session') ?? [])].map((row) => [
      row.querySelector('[role="img"]')?.getAttribute('aria-label'),
      text(row.querySelector('.gmp-change-session-name')),
      text(row.querySelector('.gmp-change-session-when')) ?? null,
    ])
    const named = (list) => list.map(([harness, ...rest]) => [providerDisplayName(harness), ...rest])
    const linkedList = () => all('[aria-label="linked sessions"]')[0]
    const possibleList = () => all('[aria-label="possibly related sessions"]')[0]

    is('the title', all('h1').map(text), [fixture.payload.branch])
    is('the headings', all('h2').map(text), fixture.headings)
    is('the facts', text(all('.gmp-detail-facts')[0]), expect.facts)
    is('the way back', all('.gmp-detail-back').map((link) => [text(link), link.getAttribute('href')]), backHref ? [['changes', backHref]] : [])
    is('the end of the page', text(all('.gmp-detail-last')[0]), expect.last ?? fixture.last)
    const entries = () => all('.gmp-detail-head [role="menuitem"]')
    is('the menu', all('.gmp-detail-head [aria-haspopup="menu"]').map((trigger) => [trigger.getAttribute('aria-label'), trigger.getAttribute('aria-expanded'), ...entries().map(text)]), expect.menu ? [['more', 'false', ...expect.menu.map((entry) => entry.label)]] : [])
    for (const [index, entry] of (expect.menu ?? []).entries()) {
      await press(all('.gmp-detail-head [aria-haspopup="menu"]')[0])
      await press(entries()[index])
      is(`the press on ${entry.label}`, calls.splice(0), [entry.calls])
    }
    if (expect.signals) is('the signals', all('.gmp-signal').map(text), expect.signals)
    if (expect.files) {
      is('the file rows', all('.gmp-file > button').map((button) => [button.getAttribute('aria-expanded'), button.getAttribute('aria-label')]), expect.files.map((row) => ['false', row.label]))
      is('the file facts', all('.gmp-file-facts').map((facts) => [...facts.children].map(text)), expect.files.map((row) => row.facts))
      is('the diffs asked for before a row opens', asked, [])
      for (const [index, row] of expect.files.entries()) {
        await press(all('.gmp-file > button')[index])
        const file = all('.gmp-file')[index]
        is(`the opened row ${row.label}`, [file.firstElementChild.getAttribute('aria-expanded'), text(file.querySelector('.gmp-file-body')), file.querySelectorAll('.dv-head').length], ['true', row.opened, 0])
        if (row.source) {
          await press(file.querySelector('.gmp-hunk-link'))
          is('the opened source', calls.pop(), ['onOpenSession', row.source])
        }
      }
    }

    is('the linked sessions', linkedList() ? rows(linkedList()).slice(0, 3) : null, expect.linked && named(expect.linked))
    is('the empty text', all('.gmp-detail-sec > .gmp-detail-note').map(text), expect.empty ?? [])
    const toggle = all('.gmp-possible-toggle')[0]
    is('the possible sessions, closed', [text(toggle) ?? null, toggle?.getAttribute('aria-expanded') ?? null, possibleList() ? 'listed' : 'not listed'], expect.possible ? [expect.possible.label, 'false', 'not listed'] : [null, null, 'not listed'])

    is('the publish button', all('.gmp-detail-publish').map(text), expect.publish ? [expect.publish.label] : [])
    if (expect.publish) {
      await press(all('.gmp-detail-publish')[0])
      is('the publish press', calls.pop(), ['onShare', expect.publish.ids ?? generated(generate.bound, 'bound').map((session) => session.sessionId)])
    }
    if (expect.more) {
      const [label, count, back] = expect.more
      const button = () => all('.gmp-sessions-all')[0]
      is('the first page', [linkedList().children.length, text(button()), button().getAttribute('aria-expanded')], [25, label, 'false'])
      await press(button())
      is('the whole list', [linkedList().children.length, text(button()), button().getAttribute('aria-expanded')], [count, back, 'true'])
    }
    if (expect.possible) {
      await press(toggle)
      is('the reason', text(all('.gmp-possible .gmp-detail-note')[0]), expect.possible.reason)
      if (expect.possible.rows) is('the possible sessions, opened', rows(possibleList()), named(expect.possible.rows))
      is('the possible sessions open state', toggle.getAttribute('aria-expanded'), 'true')
    }
    report.check(all('.gmp-change-session .pv-icon').every((mark) => mark.style.color.startsWith('var(--')), `${name}: every harness mark must carry its colour`)
    is('the rows that open', all('.gmp-change-session > button').length > 0, expect.open != null)
    if (expect.open) {
      await press(all('.gmp-change-session > button')[0])
      is('the opened session', calls.pop(), ['onOpenSession', expect.open])
    }
    const words = text(mounted.container)
    for (const line of expect.absent ?? []) report.check(!words.includes(line), `${name}: the page must not read ${JSON.stringify(line)}`)
    await mounted.unmount()
  }
})
report.finish("the change page's facts, files, sessions, menu and end")
