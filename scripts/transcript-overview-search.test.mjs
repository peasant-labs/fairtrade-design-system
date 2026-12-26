#!/usr/bin/env node
/* The overview card, the line that says how much is loaded, and the search split, mounted through the real viewer. Layout and scrolling are
   the browser's; scripts/journey/transcript-overview.journey.mjs proves those.
   Cases: scripts/testdata/transcript-overview-search.yaml (+ .manifest.yaml).
   Run: pnpm test:transcript-overview-search; mutations: pnpm test:transcript-overview-search:mutations. */
import { loadFixturePair, withMountedSource, createReport, click, keydown, openView } from './mounted-parts.mjs'

const CASES = 'scripts/testdata/transcript-overview-search.yaml'
const REQUIRED = 'scripts/testdata/transcript-overview-search.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { overview: 'requiredOverviewNames', keeps: 'requiredKeepNames', search: 'requiredSearchNames' })
const report = createReport('transcript overview and search')
const CAPABILITIES = { canLabel: false, canContribute: false, canEdit: false, canExport: false, canChangeVisibility: false }
const SPLIT = 30
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? null
const same = (label, actual, expected) => report.check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)

await withMountedSource(async ({ load, mount, window, React }) => {
  /* The page has no layout here, so a compact viewer is told its width, and the width that is compact. */
  const COMPACT_WIDTH = 390
  let viewerWidth = 0
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.matches('.txn-app') ? viewerWidth : 0 } })
  const sizes = window.document.createElement('style')
  sizes.textContent = '.txn-app { --bp-lg: 1024px; --sp-8: 56px; }'
  window.document.head.append(sizes)
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { WholeDocumentStatus } = await load('/src/ui/transcript/whole-document.js')
  const { longSessionViewModel: viewModel } = await load('/src/mockups/inuse/longSession.js')
  const { turns } = viewModel
  const piece = (index, from, to) => ({ index, firstTurn: from, lastTurn: to, byteLength: 1000, conversationTurns: { before: from, count: to - from + 1 }, turns: turns.slice(from, to + 1) })
  const pieces = [piece(0, 0, SPLIT - 1), piece(1, SPLIT, turns.length - 1)]
  const directory = { sessionId: viewModel.session.id, revision: 'r1', complete: true, totalTurns: turns.length, totalSegments: 2, totalConversationTurns: turns.length, segments: pieces.map(({ turns: _turns, ...ref }) => ref) }

  /* One session read both ways: rows at their place in the stored document, and the whole copy by recorded index. */
  const recordedAt = (place) => place * 10 + 5
  const rows = pieces[0].turns.map((turn, place) => ({ ...turn, position: place, sourcePosition: place, recordedIndex: recordedAt(place) }))
  const stored = {
    ...viewModel,
    turns: turns.map((turn, place) => ({ ...turn, index: recordedAt(place), sourcePosition: place })),
    tasks: viewModel.tasks.map((task) => ({ ...task, turnIndices: task.turnIndices.map(recordedAt) })),
    analytics: { ...viewModel.analytics, phases: viewModel.analytics.phases.map((phase) => ({ ...phase, from: recordedAt(phase.from), to: recordedAt(phase.to) })) },
  }

  const viewer = (row, asked, extra = {}) => {
    const status = Object.values(WholeDocumentStatus).find((entry) => entry.wire === row.whole)
    return React.createElement(TranscriptViewer, {
      viewModel, capabilities: CAPABILITIES, showSearchTrigger: true, ...row.props,
      ...(row.bare ? { viewModel: { ...viewModel, session: { id: viewModel.session.id, harness: viewModel.session.harness, title: viewModel.session.title } } } : {}),
      ...(row.otherSession ? { viewModel: { ...viewModel, session: { ...viewModel.session, id: 'another-session' } } } : {}),
      ...(row.loaded ? { directory: row.otherSession ? { ...directory, sessionId: 'another-session' } : directory, segments: row.arrived ? pieces : [row.recorded ? { ...pieces[0], turns: rows } : pieces[0]], onLoadSegment: () => {}, ...(row.window === false ? {} : { onLoadWindow: (turn) => { asked.push(turn) } }) } : {}),
      ...(status ? { wholeDocument: { status, viewModel: status === WholeDocumentStatus.Ready ? (row.recorded ? stored : viewModel) : null, load: () => asked.push('whole') } } : {}),
      ...extra,
    })
  }

  for (const row of fixture.overview) {
    const asked = []
    viewerWidth = row.compact ? COMPACT_WIDTH : 0
    const mounted = await mount(viewer(row, asked))
    await mounted.settle()
    const band = mounted.container.querySelector('.txn-overview')
    if (row.text === null) report.check(!band, `${row.name}: nothing is drawn, got ${JSON.stringify(text(band))}`)
    else {
      for (const part of row.text) report.check(text(band)?.includes(part), `${row.name}: ${JSON.stringify(part)} must show, got ${JSON.stringify(text(band))}`)
      for (const part of row.absent ?? []) report.check(!text(band)?.includes(part), `${row.name}: ${JSON.stringify(part)} must not show`)
    }
    const more = band?.querySelector('.txn-whole button')
    if (more) {
      await mounted.act(() => click(window, more))
      same(`${row.name}: the read it asks for`, asked, more.disabled ? [] : ['whole'])
    }
    await mounted.unmount()
  }

  for (const row of fixture.keeps) {
    viewerWidth = COMPACT_WIDTH
    const mounted = await mount(viewer({ props: { showOverview: true } }, []))
    await mounted.settle()
    const toggle = () => mounted.container.querySelector('.txn-overview-card .txn-ov-toggle')
    const state = () => toggle()?.getAttribute('aria-expanded') ?? 'no card'
    same(`${row.name}: at first`, state(), 'false')
    for (let press = 0; press < row.presses; press++) await mounted.act(() => click(window, toggle()))
    for (const name of [...row.away, 'trace']) { await openView(window, mounted, name); await mounted.settle() }
    same(`${row.name}: back in the transcript`, state(), String(row.open))
    await mounted.unmount()
  }
  viewerWidth = 0

  for (const row of fixture.search) {
    const asked = []
    const reading = []
    const watch = { onActiveTurnChange: (turn) => reading.push(turn) }
    const mounted = await mount(viewer(row, asked, watch))
    const $ = (selector) => mounted.container.querySelector(selector)
    let ready = false
    await mounted.act(() => { click(window, $('.txn-search-trigger')); ready = window.document.activeElement === $('.txn-search-input') })
    report.check(ready, `${row.name}: the box takes the very next key`)
    await mounted.settle()
    for (const [index, step] of row.steps.entries()) {
      const name = `${row.name}: step ${index + 1}`
      const input = $('.txn-search-input')
      const button = (scope, label) => [...mounted.container.querySelectorAll(`${scope} button`)].find((node) => (node.getAttribute('aria-label') ?? text(node)).startsWith(label))
      if (step.arrives) await mounted.rerender(viewer({ ...row, arrived: true, otherSession: step.arrives === 'another session' }, asked, watch))
      else if (step.type !== undefined) {
        await mounted.act(() => {
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, step.type)
          input.dispatchEvent(new window.Event('input', { bubbles: true }))
        })
      } else {
        await mounted.act(() => {
          if (step.key) keydown(window, input, step.key, { shiftKey: step.shift, isComposing: step.composing, keyCode: step.code })
          else click(window, step.kind ? button('.txn-search-kinds', step.kind) : step.cell ? button('.txn-strip', step.cell) : button(':is(.txn-results-head, .txn-search-place)', step.press))
        })
      }
      await mounted.settle(20)
      if (step.count !== undefined) same(`${name}: count`, text($('.txn-search-count')), step.count)
      if (step.kinds) same(`${name}: kinds`, [...mounted.container.querySelectorAll('.txn-search-kind')].map(text), step.kinds)
      if (step.off) same(`${name}: kinds with nothing`, [...mounted.container.querySelectorAll('.txn-search-kind:disabled')].map((node) => text(node).split(' ')[0]), step.off)
      if (step.heading) same(`${name}: heading`, text($('.txn-results-head > span')), step.heading)
      if (step.current) same(`${name}: current result`, text($('.txn-result[aria-current="true"] .txn-result-turn')), step.current)
      if (step.place) same(`${name}: place`, text($('.txn-search-path')), step.place)
      if (step.note !== undefined) same(`${name}: note`, text($('.txn-search-top .txn-whole > span')), step.note)
      if (step.asked) same(`${name}: turns asked for`, asked, step.asked)
      if (step.closed) {
        report.check(!$('.txn-search-top'), `${name}: the search closes`)
        report.check(!!$('.txn-rail-turns'), `${name}: the user turns come back`)
      }
      if (step.reading !== undefined) same(`${name}: the turn the reader is on`, reading[reading.length - 1], step.reading)
    }
    await mounted.unmount()
  }
})

report.finish('the overview states only what is whole and starts closed, and the search list, kinds, strip and transcript move together.')
