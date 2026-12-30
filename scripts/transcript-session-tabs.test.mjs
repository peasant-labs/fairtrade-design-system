#!/usr/bin/env node
/* Gate for the tabs beside the trace when a session is read part by part: the real viewer over
   `usePositionedTranscript`, fed by the demo's mock transport.
   Cases: scripts/testdata/transcript-session-tabs.yaml (+ .manifest.yaml, which also carries the
   mutations). */
import { loadFixturePair, withMountedSource, click, createReport, findView, viewCount } from './mounted-parts.mjs'

const CASES = 'scripts/testdata/transcript-session-tabs.yaml'
const REQUIRED = 'scripts/testdata/transcript-session-tabs.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, {
  sessionCases: 'requiredSessionCaseNames', clickCases: 'requiredClickCaseNames', buildCases: 'requiredBuildCaseNames', runCases: 'requiredRunCaseNames',
})
const report = createReport('transcript session tabs')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const text = (node) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim()

/* how many times the lists are built; read-only */
globalThis.__fairtradeListBuilds = 0
const BUILDER = 'export function loadedLists(directory, regions, { phases = [], git } = {}) {'
const counter = {
  name: 'fairtrade-list-build-counter',
  enforce: 'pre',
  transform(code, id) {
    if (!id.split('?')[0].endsWith('/src/ui/transcript/segments.js')) return null
    if (code.split(BUILDER).length !== 2) throw new Error('the list builder is not where the counter expects it')
    return { code: code.replace(BUILDER, `${BUILDER}\n globalThis.__fairtradeListBuilds += 1\n`), map: null }
  },
}

await withMountedSource(async ({ load, mount, window, React }) => {
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { usePositionedTranscript, PositionedLanding } = await load('/src/ui/transcript/positioned-read.js')
  const { buildPositionedDemo } = await load('/src/mockups/inuse/positioned-fixture.js')
  const { loadedLists, loadedRegions } = await load('/src/ui/transcript/segments.js')

  const open = async (read) => {
    const demo = buildPositionedDemo(read, { delayMs: 0 })
    const Host = () => {
      const { viewerProps } = usePositionedTranscript({ transport: demo.transport, target: demo.target, landing: PositionedLanding.Exact })
      return React.createElement(TranscriptViewer, { ...viewerProps, presentation: 'ledger', capabilities: {} })
    }
    const view = await mount(React.createElement(Host))
    await view.settle(40)
    const { container } = view
    const tabOf = (name) => findView(window, view, name)
    const go = async (node) => { await view.act(() => click(window, node)); await view.settle() }
    return { ...view, tabOf, go }
  }

  for (const row of fixture.sessionCases) {
    const view = await open(row.read)
    for (const [name, count] of Object.entries(row.counts ?? {})) {
      const shown = viewCount(await view.tabOf(name), name)
      report.check(shown === count, `${row.name}: the ${name} tab says ${shown ?? 'no number'}, not ${count ?? 'no number'}`)
    }
    if (row.rail) {
      const items = [...view.container.querySelectorAll('.txn-rail-left .txn-rail-turns > li')], held = items.filter((item) => item.querySelector('.txn-rail-turn-awaited'))
      report.check(same([items.length - held.length, held.length], row.rail), `${row.name}: the rail lists ${items.length - held.length} user turns and holds ${held.length} places, not ${JSON.stringify(row.rail)}`)
      report.check(items.slice(0, items.length - held.length).every((item) => !held.includes(item)), `${row.name}: the held places are not after the user turns`)
      report.check(held.every((item) => item.getAttribute('aria-hidden') === 'true' && !item.querySelector('button, a, [tabindex]') && text(item) === ''), `${row.name}: a held place can be read out or pressed`)
    }
    if (row.tokens !== undefined) {
      const fact = [...view.container.querySelectorAll('.txn-facts .txn-fact')].map(text).find((said) => said.endsWith('tokens')) ?? null
      report.check(fact === row.tokens, `${row.name}: the tokens say ${JSON.stringify(fact)}, not ${JSON.stringify(row.tokens)}`)
    }
    for (const [command, want] of Object.entries(row.commands ?? {})) {
      const call = [...view.container.querySelectorAll('.txn-toolcall')].find((node) => text(node.querySelector('.path')) === command)
      const closed = text(call.querySelector('.chip-err')) || null
      report.check(closed === want.closed, `${row.name}: ${command}, closed, says ${closed}, not ${want.closed}`)
      await view.go(call.querySelector('.txn-tc-head'))
      const badge = call.querySelector('.txn-exitbadge'), open = text(badge) || null
      report.check(open === want.open, `${row.name}: ${command}, opened, says ${open}, not ${want.open}`)
      report.check(!!badge?.matches('.txn-exit-failed') === want.failed, `${row.name}: ${command}, opened, ${want.failed ? 'does not look failed' : 'looks failed'}`)
    }
    for (const [name, want] of Object.entries(row.filtered ?? {})) {
      const box = () => [...view.container.querySelectorAll('.txn-filters label, .txn-filters [role="checkbox"]')].find((node) => text(node).startsWith(name))
      const press = () => view.go(box().querySelector('input') ?? box())
      await press()
      const left = [...view.container.querySelectorAll('.txn-stream [id^="turn-"]')].map((node) => node.id)
      report.check(same(left, want), `${row.name}: with only ${name} ticked the trace holds ${JSON.stringify(left)}`)
      await press()
    }
    for (const [name, line] of Object.entries(row.heads ?? {})) {
      await view.go(await view.tabOf(name))
      const said = text(view.container.querySelector('.txn-list-empty')) || text(view.container.querySelector('.txn-list-head [role="status"]') ?? view.container.querySelector('.txn-list-head .txn-trace-count'))
      report.check(said === line, `${row.name}: over ${name} it says ${JSON.stringify(said)}, not ${JSON.stringify(line)}`)
      report.check(text(view.container.querySelector('.txn-rail-left .txn-rail-title')) === 'user turns' && view.container.querySelector('.txn-rail-left .mono') === null, `${row.name}: beside ${name} the rail lists user turns and no file`)
    }
    await view.go(await view.tabOf('highlights'))
    const titles = [...view.container.querySelectorAll('.txn-hl-title')].map(text)
    report.check(!row.highlights || same(titles, row.highlights), `${row.name}: the highlights are ${JSON.stringify(titles)}`)
    if (row.files) {
      await view.go(await view.tabOf('files'))
      const rows = [...view.container.querySelectorAll('.txn-file-cell')].map((cell) => `${text(cell.querySelector('.txn-file-path'))} ${text(cell.querySelector('.txn-file-counts'))}`)
      report.check(same([...rows].sort(), [...row.files].sort()), `${row.name}: the files are ${JSON.stringify(rows)}`)
    }
    if (row.found) {
      await view.go(await view.tabOf('annotations'))
      const found = [...view.container.querySelectorAll('.txn-anno-row')].map((node) => ['.txn-pill', '.txn-anno-label', '.txn-anno-preview'].map((part) => text(node.querySelector(part))).filter(Boolean).join(', '))
      report.check(same(found, row.found), `${row.name}: the annotations are ${JSON.stringify(found)}`)
    }
    await view.unmount()
  }

  for (const row of fixture.clickCases) {
    const view = await open(row.read)
    await view.go(await view.tabOf(row.tab))
    const target = [...view.container.querySelectorAll('.txn-center button')].find((node) => node.getAttribute('aria-label') === row.click || text(node.querySelector('.txn-hl-title')) === row.click)
    report.check(!!target, `${row.name}: there is no ${JSON.stringify(row.click)} to click`)
    if (!target) { await view.unmount(); continue }
    await view.go(target)
    await view.settle(20)
    const selected = text(view.container.querySelector('[role="tab"][aria-selected="true"]'))
    report.check(selected.startsWith(row.opens), `${row.name}: opened ${selected}`)
    const landed = !row.lands.startsWith('turn-') ? text(window.document.activeElement?.querySelector?.('.txn-fg-path')) : view.container.querySelector('.txn-active')?.closest('[id^="turn-"]')?.id
    report.check(landed === row.lands, `${row.name}: landed on ${landed || 'nothing'}, not ${row.lands}`)
    const current = [...view.container.querySelectorAll('.txn-rail-turn[aria-current="true"] b')].map(text)
    report.check(same(current, [row.rail]), `${row.name}: the rail marks ${JSON.stringify(current)}, not ${row.rail}`)
    await view.unmount()
  }

  for (const row of fixture.buildCases) {
    const view = await open(row.read)
    const before = globalThis.__fairtradeListBuilds
    report.check(before > 0, `${row.name}: the lists were built once to begin with`)
    const stream = view.container.querySelector('.txn-stream')
    for (let at = 0; at < row.scrolls; at += 1) await view.act(() => { stream.scrollTop = at * 50; stream.dispatchEvent(new window.Event('scroll', { bubbles: true })) })
    await view.settle(10)
    const builds = globalThis.__fairtradeListBuilds - before
    report.check(builds === row.builds, `${row.name}: ${row.scrolls} scrolls built them ${builds} times`)
    await view.unmount()
  }

  const callOf = (word) => { const name = word.replace('!', ''); return { id: name, name, group: 'other', filePath: 'src/a.js', ...(word.endsWith('!') ? { isError: true } : {}) } }
  const plainTurns = { prompt: { role: 'user', content: 'a prompt' }, says: { role: 'assistant', content: 'a message' } }
  const turnOf = (said) => plainTurns[said] ?? { role: 'assistant', content: '', depth: said.startsWith('>') ? 1 : 0, toolCalls: said.split(' ').filter((word) => word !== '>').map(callOf) }
  for (const row of fixture.runCases) {
    let index = 0
    const segments = row.segments.map((segment) => ({
      index: segment.index,
      turns: [
        ...(segment.talk ? [{ role: 'user', content: 'a prompt' }] : []),
        ...segment.turns.map(turnOf),
        ...(segment.talk ? [{ role: 'assistant', content: 'a reply' }] : []),
      ].map((turn) => ({ index: index++, depth: 0, annotations: [], toolCalls: [], ...turn, ...(segment.loading ? { contentState: 'loading' } : {}) })),
    }))
    const directory = { complete: true, totalSegments: row.totalSegments, segments: Array.from({ length: row.totalSegments }, (_, at) => ({ index: at })) }
    const lists = loadedLists(directory, loadedRegions(directory, segments))
    const found = lists.annotations.map((annotation) => annotation.label)
    report.check(same(found, row.annotations), `${row.name}: found ${JSON.stringify(found)}`)
    if (row.highlights) report.check(same(lists.highlights.map((highlight) => highlight.title), row.highlights), `${row.name}: the highlights are ${JSON.stringify(lists.highlights.map((highlight) => highlight.title))}`)
    if (row.whole !== undefined) report.check(lists.whole === row.whole, `${row.name}: whole is ${lists.whole}`)
  }
}, { plugins: [counter] })
report.finish('every tab beside the trace lists what the loaded turns hold.')
