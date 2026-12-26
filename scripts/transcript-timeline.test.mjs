#!/usr/bin/env node
/* The one transcript timeline: pure geometry and the mounted production path.

   The pure half asserts `timelineSpans` span by span (kind, segment, weight, start, share), the
   long-directory summary, and that loading a segment never moves a span. The mounted half mounts
   the REAL `TranscriptViewer` through vite into jsdom for every presentation x coverage cell and
   asserts the pinned timeline a reader reaches: one slider, one span per segment, hollow spans for
   segments not on screen (one outline per run), the cursor, the keys (an arrow at the edge of the
   loaded content loads the next segment once and lands on the right turn), the pointer (a hollow press loads its segment once
   through the boundary's load path; a drag never loads), the value text, and the filtered line.

   Every case lives in scripts/testdata/transcript-timeline.yaml with its required-NAME manifest;
   no case table lives here. Pointer rows stub the control's rectangle, so they prove ordinal,
   guard and clamp logic only; the story play() proves real layout.

   Run: pnpm test:transcript-timeline
   Mutations: pnpm test:transcript-timeline:mutations */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { Role } from '@peasant-labs/schema'
import { loadFixturePair, assertExactNames, assertFields, withMountedSource, click, keydown, createReport, ROOT } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/transcript-timeline.yaml'
const MANIFEST = 'scripts/testdata/transcript-timeline.manifest.yaml'
const { fixture, manifest } = loadFixturePair(FIXTURE, MANIFEST, {
  spanCases: 'requiredSpanCases',
  spanSummaries: 'requiredSpanSummaries',
  geometryPairs: 'requiredGeometryPairs',
  coverages: 'requiredCoverages',
  matrixCases: 'requiredMatrixCases',
  mountedCases: 'requiredMountedCases',
  retiredTokens: 'requiredRetiredTokens',
})
const report = createReport('transcript timeline')

/* ── fixture parameters → directories and turns ─────────────────────────────── */
const fraction = (text) => {
  const [num, den = '1'] = String(text).split('/')
  return Number(num) / Number(den)
}
const close = (a, b) => Math.abs(a - b) < 1e-9

function segmentSizes(def) {
  if (typeof def.segments === 'string') {
    const [count, size] = def.segments.split('x').map(Number)
    return Array.from({ length: count }, () => size)
  }
  return def.segments
}

/** The cooked turns of every segment, by ordinal. */
function segmentTurns(def) {
  const sizes = segmentSizes(def)
  const systemOnly = new Set(def.systemOnly ?? [])
  const leadSystem = new Set(def.leadSystem ?? [])
  const wordless = new Set(def.wordless ?? [])
  let next = 0
  return sizes.map((size, ordinal) => Array.from({ length: size }, (_, offset) => {
    const index = next++
    const system = systemOnly.has(ordinal) || (offset === 0 && leadSystem.has(ordinal))
    const role = system ? Role.System : offset === 0 ? Role.User : Role.Assistant
    const label = def.letterLabels ? `${index + 1}a` : String(index + 1)
    if (wordless.has(ordinal) && !system) {
      return { index, role: Role.Assistant, label, depth: 0, content: '', entryType: 'tool_use', toolCalls: [{ id: `call-${index}`, name: 'Read', group: 'read', filePath: `/src/file-${index}.js`, sourceIndex: 0, sourceIdUnique: true }], annotations: [], identity: `main:${index}`, sourceIndexUnique: true, segmentIndex: ordinal }
    }
    const turn = { index, role, label, depth: 0, content: system ? `system note ${index}` : role === Role.User ? `request ${index}` : `reply ${index}`, toolCalls: [], annotations: [], identity: `main:${index}`, sourceIndexUnique: true, segmentIndex: ordinal }
    if (!system) turn.entryType = 'text'
    return turn
  }))
}

function buildDirectory(def) {
  if (def == null) return null
  const turns = segmentTurns(def)
  const withSpans = def.spans !== false
  const dropSpan = new Set(def.dropSpan ?? [])
  const received = def.received ? new Set(def.received) : null
  let before = 0
  const refs = turns.map((list, index) => {
    const count = list.filter((turn) => turn.role !== Role.System && turn.content !== '').length
    const ref = { index, firstTurn: list[0].index, lastTurn: list[list.length - 1].index, byteLength: 1024 }
    if (withSpans && !dropSpan.has(index)) ref.conversationTurns = { before, count }
    before += count
    return ref
  })
  const directory = {
    sessionId: 'sess_timeline_fixture',
    revision: '1',
    totalSegments: def.totalSegments ?? refs.length,
    totalTurns: turns.flat().length,
    segments: received ? refs.filter((ref) => received.has(ref.index)) : refs,
  }
  if (def.complete === false) directory.complete = false
  if (withSpans) directory.totalConversationTurns = before
  if (def.bytes) { directory.sourceBytesLoaded = def.bytes.loaded; directory.sourceBytesTotal = def.bytes.total }
  return directory
}

const KIND = { loaded: 'loaded', unloaded: 'unloaded', tail: 'tail' }

/** What a row's segment host returns: the vocabulary of the fixture's `host` field. */
/** Where an arrow row reaches its start turn from: the fixture's `from` field. */
const StartFrom = Object.freeze({ Home: 'home', End: 'end' })
const HostMode = Object.freeze({ None: 'none', Record: 'record', Sync: 'sync', Promise: 'promise', Reject: 'reject' })
/** The fixture's `presentation` field, mapped onto the viewer's own closed set once it loads. */
const PRESENTATION_FIELD = Object.freeze({ Ledger: 'ledger', Classic: 'classic' })

await withMountedSource(async ({ load, mount, window, React }) => {
  const segmentsModule = await load('/src/ui/transcript/segments.js')
  const { timelineSpans, TimelineSpanKind } = segmentsModule
  report.check(TimelineSpanKind.Loaded === KIND.loaded && TimelineSpanKind.Unloaded === KIND.unloaded && TimelineSpanKind.Tail === KIND.tail, 'span kinds: the closed set is loaded, unloaded and tail')
  const pureSpans = (def, rendered) => timelineSpans(buildDirectory(def), new Set(rendered), def?.bytes ?? null)

  /* ── pure geometry ─────────────────────────────────────────────────────────── */
  for (const row of fixture.spanCases) {
    assertFields(row, ['name', 'directory', 'rendered', 'expect'], `${FIXTURE} ${row.name}`)
    const spans = pureSpans(row.directory, row.rendered)
    const got = spans.map((span) => [span.kind, span.segment, span.weight, span.start, span.share])
    const same = got.length === row.expect.length && row.expect.every(([kind, segment, weight, start, share], i) => {
      const [k, s, w, st, sh] = got[i]
      return k === kind && s === segment && w === weight && close(st, fraction(start)) && close(sh, fraction(share))
    })
    report.check(same, `${row.name}: spans ${JSON.stringify(got)} must equal ${JSON.stringify(row.expect)}`)
  }
  for (const row of fixture.spanSummaries) {
    const spans = pureSpans(row.directory, row.rendered)
    const sum = spans.reduce((total, span) => total + span.share, 0)
    const loaded = spans.filter((span) => span.kind === KIND.loaded).map((span) => span.segment)
    report.check(spans.length === row.expect.spans && close(sum, 1), `${row.name}: ${spans.length} spans summing to ${sum}, expected ${row.expect.spans} summing to 1`)
    report.check(JSON.stringify(loaded) === JSON.stringify(row.expect.loaded), `${row.name}: loaded spans ${JSON.stringify(loaded)} must equal ${JSON.stringify(row.expect.loaded)}`)
    report.check(spans.every((span) => span.share > 0), `${row.name}: every span keeps a width`)
  }
  {
    const byName = new Map(fixture.geometryPairs.map((row) => [row.name, row]))
    for (const row of fixture.geometryPairs) {
      const other = byName.get(row.pairedWith)
      const a = pureSpans(row.directory, row.rendered)
      const b = pureSpans(other.directory, other.rendered)
      const stable = a.length === b.length && a.every((span, i) => span.segment === b[i].segment && close(span.start, b[i].start) && close(span.share, b[i].share))
      report.check(stable, `${row.name}: every span keeps its start and share against ${other.name}`)
    }
  }

  /* ── the mounted production path ──────────────────────────────────────────── */
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { Presentation } = await load('/src/ui/transcript/state-capabilities.js')
  const presentationOf = (field = PRESENTATION_FIELD.Ledger) => (field === PRESENTATION_FIELD.Classic ? Presentation.Classic : Presentation.Ledger)
  const coverages = new Map(fixture.coverages.map((row) => [row.name, row]))
  const CAPABILITIES = { canEdit: false, canLabel: false, canContribute: true, canChangeVisibility: false, canExport: true }
  const viewModel = (turns) => ({
    session: { id: 'sess_timeline_fixture', title: 'a segmented transcript', harness: 'claude-code' },
    turns,
    toolCallsById: new Map(),
    diffs: [],
    files: [],
    tasks: [],
    highlights: [],
    filterIndex: { annotationsByTurn: {}, toolGroupCounts: {} },
    analytics: {},
  })

  /** Viewer props for a coverage, a loaded set and a host. */
  function propsFor(coverage, { loaded = coverage.loaded, presentation = Presentation.Ledger, host, onActive } = {}) {
    const def = coverage.directory
    const turns = segmentTurns(def)
    const base = { capabilities: CAPABILITIES, presentation, callbacks: { onLoadFullTurn: () => {} }, onActiveTurnChange: onActive }
    if (coverage.whole) return { ...base, viewModel: viewModel(turns.flat()) }
    const directory = buildDirectory(def)
    const segments = (loaded ?? []).map((index) => ({ index, firstTurn: turns[index][0].index, lastTurn: turns[index].at(-1).index, byteLength: 1024, turns: turns[index] }))
    const props = { ...base, viewModel: viewModel([]), directory, segments }
    if (coverage.window) {
      const first = turns[coverage.window[0]][0].index
      const last = turns[coverage.window.at(-1)].at(-1).index
      props.window = { sessionId: directory.sessionId, revision: directory.revision, requestedAnchor: first, anchorTurn: first, span: last - first + 1, firstTurn: first, lastTurn: last, segments: coverage.window }
    }
    if (def.bytes) props.continuation = { state: 'more', onLoadMore: () => {} }
    if (host) props.onLoadSegment = host
    return props
  }

  async function pin(mounted) {
    await mounted.settle()
    await mounted.act(() => {
      const stream = mounted.container.querySelector('.txn-stream')
      if (!stream) return
      stream.scrollTop = 300
      stream.dispatchEvent(new window.Event('scroll', { bubbles: true }))
    })
    await mounted.settle()
  }
  const timeline = (mounted) => mounted.container.querySelector('.txn-trace .txn-minimap')
  /* one unit per segment, in track order: a loaded, filtered or tail span, or one gap inside a
     run's single outline */
  const segmentUnits = (node) => [...(node?.querySelector('.txn-minimap-track')?.children ?? [])]
    .flatMap((child) => (child.classList.contains('txn-minimap-gap-run') ? [...child.children] : [child]))
  /* a unit's share of the track: a gap inside a run grows by its share of the run */
  const unitShare = (unit) => {
    const run = unit.parentElement?.classList.contains('txn-minimap-gap-run') ? unit.parentElement : null
    return Number(unit.style.flexGrow) * (run ? Number(run.style.flexGrow) : 1)
  }
  const shape = (node) => ({
    spans: node ? segmentUnits(node).length : -1,
    gaps: node?.querySelectorAll('.txn-minimap-gap').length ?? -1,
    tails: node?.querySelectorAll('.txn-minimap-tail').length ?? -1,
    bars: node?.querySelectorAll('.txn-minimap-seg').length ?? -1,
    filtered: node?.querySelectorAll('.txn-minimap-filtered').length ?? -1,
  })

  for (const row of fixture.matrixCases) {
    const coverage = coverages.get(row.coverage)
    if (!coverage || !Object.values(PRESENTATION_FIELD).includes(row.presentation)) throw new Error(`${FIXTURE} ${row.name}: coverage ${row.coverage} or presentation ${row.presentation} is unknown`)
    const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage, { presentation: presentationOf(row.presentation), host: () => {} })))
    await pin(mounted)
    const sticky = mounted.container.querySelector('.txn-trace-head')
    const timelines = mounted.container.querySelectorAll('.txn-trace .txn-minimap')
    report.check(timelines.length === 1, `${row.name}: exactly one pinned timeline, found ${timelines.length}`)
    const got = shape(timelines[0])
    const want = Object.fromEntries(Object.keys(got).map((key) => [key, coverage.expect[key] ?? 0]))
    report.check(JSON.stringify(got) === JSON.stringify(want), `${row.name}: timeline shape ${JSON.stringify(got)} must equal ${JSON.stringify(want)}`)
    if (presentationOf(row.presentation) === Presentation.Classic) {
      const icon = sticky?.querySelector('.pv-icon')
      const ordered = !!icon && !!timelines[0] && (icon.compareDocumentPosition(timelines[0]) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      report.check(ordered, `${row.name}: the provider mark leads the timeline`)
    }
    await mounted.unmount()
  }

  /* the control's rectangle: 1000px wide at x 0, for every timeline element */
  const rectDescriptor = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, 'getBoundingClientRect')
  const baseRect = window.HTMLElement.prototype.getBoundingClientRect
  window.HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    if (this.classList?.contains('txn-minimap')) return { left: 0, top: 0, width: 1000, height: 24, right: 1000, bottom: 24, x: 0, y: 0, toJSON() {} }
    return baseRect.call(this)
  }
  const pointer = (node, type, at) => node.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: at * 1000, clientY: 12 }))
  /* the centre of a hollow span, as a track fraction, from the spans' own inline shares */
  const gapCentre = (node, ordinal) => {
    let start = 0
    for (const span of segmentUnits(node)) {
      const share = unitShare(span)
      if (span.classList.contains('txn-minimap-gap') && Number(span.dataset.segmentIndex) === ordinal) return start + share / 2
      start += share
    }
    return null
  }
  /** A host whose every call is recorded; `mode` decides what a call returns. */
  function makeHost(mode) {
    const calls = []
    const pending = []
    if (mode === HostMode.None) return { calls, pending, fn: undefined }
    const fn = (index) => {
      calls.push(index)
      if (mode === HostMode.Sync || mode === HostMode.Record) return undefined
      /* a promise the row settles itself, so the pending state is observable */
      let settle
      const promise = new Promise((done, fail) => { settle = mode === HostMode.Reject ? () => fail(new Error('segment load failed')) : done })
      promise.catch(() => {})
      pending.push(settle)
      return promise
    }
    return { calls, pending, fn }
  }

  const SCENARIOS = {
    async 'share-matches-pure'(row, coverage) {
      const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage)))
      await pin(mounted)
      const grows = segmentUnits(timeline(mounted)).map(unitShare)
      const pure = pureSpans(coverage.directory, coverage.loaded).map((span) => span.share)
      report.check(grows.length === pure.length && grows.every((grow, i) => close(grow, pure[i])), `${row.name}: inline shares ${JSON.stringify(grows)} must equal the pure shares ${JSON.stringify(pure)}`)
      await mounted.unmount()
    },
    async 'share-stable-after-load'(row, coverage) {
      const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage)))
      await pin(mounted)
      const before = segmentUnits(timeline(mounted)).map(unitShare)
      await mounted.rerender(React.createElement(TranscriptViewer, propsFor(coverage, { loaded: [...coverage.loaded, row.load].sort((a, b) => a - b) })))
      await mounted.settle()
      const after = segmentUnits(timeline(mounted)).map(unitShare)
      report.check(JSON.stringify(before) === JSON.stringify(after), `${row.name}: shares ${JSON.stringify(after)} after the load must equal ${JSON.stringify(before)}`)
      await mounted.unmount()
    },
    async cursor(row, coverage) {
      for (const active of [row.active, row.alsoActive].filter((value) => value != null)) {
        const mounted = await mount(React.createElement(TranscriptViewer, { ...propsFor(coverage), activeTurn: active, onActiveTurnChange: () => {} }))
        await pin(mounted)
        const left = parseFloat(timeline(mounted)?.querySelector('.txn-minimap-cursor')?.style.left)
        report.check(close(left / 100, fraction(row.cursor)), `${row.name}: the cursor for turn ${active} sits at ${left}%, expected ${fraction(row.cursor) * 100}%`)
        await mounted.unmount()
      }
    },
    async keys(row, coverage) {
      const host = makeHost(HostMode.Record)
      let active = row.start
      const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage, { host: host.fn, onActive: (turn) => { active = turn } })))
      await pin(mounted)
      await mounted.act(() => {
        const node = timeline(mounted)
        node.focus?.()
      })
      /* start from the stated turn through the slider's own Home/ArrowRight path */
      await mounted.act(() => keydown(window, timeline(mounted), 'Home'))
      for (let i = 0; active !== row.start && i < 20; i += 1) await mounted.act(() => keydown(window, timeline(mounted), 'ArrowRight'))
      for (const [key, expected] of row.keys) {
        await mounted.act(() => keydown(window, timeline(mounted), key))
        report.check(active === expected, `${row.name}: ${key} reaches turn ${active}, expected ${expected}`)
      }
      report.check(host.calls.length === 0, `${row.name}: the keys request no segment, received ${JSON.stringify(host.calls)}`)
      if (row.boundaryLoads != null) {
        const button = mounted.container.querySelector('[data-segment-boundary] .txn-segboundary-load')
        await mounted.act(() => click(window, button))
        report.check(host.calls.length === row.boundaryLoads, `${row.name}: the in-stream boundary control loads once, received ${JSON.stringify(host.calls)}`)
      }
      await mounted.unmount()
    },
    async gapPress(row, coverage) {
      const host = makeHost(row.host)
      let active = null
      let props = propsFor(coverage, { host: host.fn, onActive: (turn) => { active = turn } })
      const mounted = await mount(React.createElement(TranscriptViewer, props))
      await pin(mounted)
      host.calls.length = 0
      if (row.name !== 'held-gap-press-cleared-on-window-failure') host.pending.length = 0
      const press = async () => {
        const node = timeline(mounted)
        const at = gapCentre(node, row.gap)
        await mounted.act(() => pointer(node, 'pointerdown', at))
      }
      const boundaryFor = () => [...mounted.container.querySelectorAll('[data-segment-boundary] .txn-segboundary-load')][0]
      const loadInto = async () => {
        props = propsFor(coverage, { loaded: [...coverage.loaded, row.gap].sort((a, b) => a - b), host: host.fn, onActive: (turn) => { active = turn } })
        await mounted.rerender(React.createElement(TranscriptViewer, props))
        await mounted.settle()
      }
      switch (row.name) {
        case 'gap-press-requests-ordinal':
        case 'gap-press-second-segment-of-run':
        case 'sync-host-double-press':
        case 'gap-seek-skips-filtered-first-turn': {
          for (let i = 0; i < (row.presses ?? 1); i += 1) await press()
          if (row.calls) report.check(JSON.stringify(host.calls) === JSON.stringify(row.calls), `${row.name}: requests ${JSON.stringify(host.calls)} must equal ${JSON.stringify(row.calls)}`)
          else report.check(JSON.stringify(host.calls) === JSON.stringify([row.gap]), `${row.name}: one request for segment ${row.gap}, received ${JSON.stringify(host.calls)}`)
          await loadInto()
          for (const resolve of host.pending) resolve()
          await mounted.settle()
          report.check(active === row.landsOn, `${row.name}: after the load the active turn is ${active}, expected ${row.landsOn}`)
          break
        }
        case 'wordless-gap-load-draws-bars': {
          await press()
          await loadInto()
          for (const resolve of host.pending) resolve()
          await mounted.settle()
          const span = timeline(mounted)?.querySelector(`.txn-minimap-span[data-segment-index="${row.segment}"]`)
          const bars = span?.querySelectorAll('.txn-minimap-seg').length ?? 0
          report.check(!!span && !span.classList.contains('txn-minimap-filtered') && bars === row.bars, `${row.name}: the loaded segment ${row.segment} draws ${bars} bars (classes ${span?.className}), expected ${row.bars}`)
          break
        }
        case 'gap-press-sets-loading-state': {
          await press()
          const during = boundaryFor()?.disabled === true
          for (const resolve of host.pending) resolve()
          await mounted.settle()
          const afterSettle = boundaryFor()?.disabled === false
          report.check(during && afterSettle, `${row.name}: the boundary control is disabled while the request is pending (${during}) and enabled after it settles (${afterSettle})`)
          break
        }
        case 'gap-press-after-reject-requests-again': {
          const settleAll = async () => { for (const settle of host.pending.splice(0)) settle(); await mounted.settle() }
          await press()
          const firstDuring = boundaryFor()?.disabled === true
          await settleAll()
          const firstAfter = boundaryFor()?.disabled === false
          await press()
          const secondDuring = boundaryFor()?.disabled === true
          await settleAll()
          const secondAfter = boundaryFor()?.disabled === false
          report.check(JSON.stringify(host.calls) === JSON.stringify(row.calls), `${row.name}: requests ${JSON.stringify(host.calls)} must equal ${JSON.stringify(row.calls)}`)
          report.check(firstDuring && firstAfter && secondDuring && secondAfter, `${row.name}: the boundary control shows loading during each request and not after (${[firstDuring, firstAfter, secondDuring, secondAfter]})`)
          break
        }
        case 'gap-press-retries-after-unrendered-resolve': {
          await press()
          for (const settle of host.pending.splice(0)) settle()
          await mounted.settle()
          await press()
          report.check(JSON.stringify(host.calls) === JSON.stringify(row.calls), `${row.name}: requests ${JSON.stringify(host.calls)} must equal ${JSON.stringify(row.calls)}`)
          break
        }
        case 'gap-press-without-host-sets-nothing': {
          await press()
          const withHost = makeHost(HostMode.Promise)
          props = propsFor(coverage, { host: withHost.fn, onActive: (turn) => { active = turn } })
          await mounted.rerender(React.createElement(TranscriptViewer, props))
          await mounted.settle()
          await press()
          report.check(JSON.stringify(withHost.calls) === JSON.stringify(row.calls), `${row.name}: a press after the host arrives requests ${JSON.stringify(withHost.calls)}, expected ${JSON.stringify(row.calls)}`)
          break
        }
        case 'held-gap-press-requests-nothing': {
          await press()
          report.check(host.calls.length === 0, `${row.name}: a held segment press requests nothing, received ${JSON.stringify(host.calls)}`)
          props = propsFor(coverage, { loaded: [...coverage.loaded, ...coverage.window].filter((v, i, all) => all.indexOf(v) === i).sort((a, b) => a - b), host: host.fn, onActive: (turn) => { active = turn } })
          await mounted.rerender(React.createElement(TranscriptViewer, props))
          await mounted.settle()
          report.check(active === row.landsOn, `${row.name}: once the window renders the active turn is ${active}, expected ${row.landsOn}`)
          break
        }
        case 'held-gap-press-cleared-on-window-failure': {
          /* the press waits on the held segment; then the window's own request for its missing
             segment rejects, the window fails, and the failure releases the waiting seek */
          await press()
          for (const settle of host.pending.splice(0)) settle()
          await mounted.settle()
          const failed = !!mounted.container.querySelector('.txn-held-window[role="alert"]')
          const pressedTarget = segmentTurns(coverage.directory)[row.gap][0].index
          report.check(failed && active !== pressedTarget, `${row.name}: a failed window (${failed}) drops the waiting seek; the active turn is ${active}, not ${pressedTarget}`)
          break
        }
        default:
          throw new Error(`${FIXTURE} ${row.name}: no gap scenario for this name`)
      }
      await mounted.unmount()
    },
    async drag(row, coverage) {
      const host = makeHost(HostMode.Record)
      let active = null
      const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage, { host: host.fn, onActive: (turn) => { active = turn } })))
      await pin(mounted)
      host.calls.length = 0
      const node = timeline(mounted)
      if (row.at != null) {
        await mounted.act(() => pointer(node, 'pointerdown', row.at))
      } else {
        await mounted.act(() => pointer(node, 'pointerdown', row.from))
        for (const at of row.through ?? []) await mounted.act(() => pointer(node, 'pointermove', at))
        if (row.endAt != null) {
          await mounted.act(() => pointer(node, 'pointermove', row.endAt))
          await mounted.act(() => pointer(node, 'pointerup', row.endAt))
          await mounted.act(() => pointer(node, 'pointermove', row.after))
        }
      }
      report.check(active === row.landsOn, `${row.name}: the active turn is ${active}, expected ${row.landsOn}`)
      report.check(host.calls.length === 0, `${row.name}: the pointer requests no segment, received ${JSON.stringify(host.calls)}`)
      await mounted.unmount()
    },
    async valueText(row, coverage) {
      /* the active turn is held at the first turn: pinning scrolls, and the reading line would move it */
      const mounted = await mount(React.createElement(TranscriptViewer, { ...propsFor(coverage, { presentation: presentationOf(row.presentation), host: () => {} }), activeTurn: row.active ?? 0, onActiveTurnChange: () => {} }))
      await pin(mounted)
      const node = timeline(mounted)
      if (row.text != null) report.check(node?.getAttribute('aria-valuetext') === row.text, `${row.name}: value text ${JSON.stringify(node?.getAttribute('aria-valuetext'))} must equal ${JSON.stringify(row.text)}`)
      if (row.valuenow != null) report.check(node?.getAttribute('aria-valuenow') === row.valuenow, `${row.name}: aria-valuenow ${node?.getAttribute('aria-valuenow')} must equal ${row.valuenow}`)
      await mounted.unmount()
    },
    /* An arrow key at the edge of the loaded content. Each sub-case reaches its start turn from
       Home (stepping right) or End (stepping left) inside one loaded span, presses `key`
       `presses` times, and checks the requests and that the cursor did not move. With `landsOn`
       the requested segment then renders and the host settles: the active turn must be
       `landsOn`, and with `scrolledTo` the last stream scroll must target that turn's card. */
    async arrowLoad(row) {
      for (const sub of row.subCases ?? [row]) {
        const label = sub.label ? `${row.name} (${sub.label})` : row.name
        const coverage = coverages.get(sub.coverage ?? row.coverage)
        if (!coverage) throw new Error(`${FIXTURE} ${label}: unknown coverage ${sub.coverage}`)
        const host = makeHost(sub.host ?? row.host)
        let active = null
        const onActive = (turn) => { active = turn }
        const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage, { host: host.fn, onActive })))
        await pin(mounted)
        await mounted.act(() => keydown(window, timeline(mounted), sub.from === StartFrom.End ? 'End' : 'Home'))
        const walk = sub.from === StartFrom.End ? 'ArrowLeft' : 'ArrowRight'
        for (let i = 0; active !== sub.start && i < 20; i += 1) await mounted.act(() => keydown(window, timeline(mounted), walk))
        report.check(active === sub.start, `${label}: reached turn ${active}, expected the start ${sub.start}`)
        host.calls.length = 0
        const settleAll = async () => { for (const settle of host.pending.splice(0)) settle(); await mounted.settle() }
        for (let i = 0; i < (sub.presses ?? 1); i += 1) {
          await mounted.act(() => keydown(window, timeline(mounted), sub.key))
          if (sub.settleEach) await settleAll()
        }
        report.check(JSON.stringify(host.calls) === JSON.stringify(sub.calls), `${label}: requests ${JSON.stringify(host.calls)} must equal ${JSON.stringify(sub.calls)}`)
        if (sub.reaches == null) report.check(active === sub.start, `${label}: the key keeps the cursor on turn ${sub.start} until the segment arrives, received ${active}`)
        else report.check(active === sub.reaches, `${label}: the key reaches turn ${active}, expected ${sub.reaches}`)
        if (sub.landsOn != null) {
          /* jsdom lays nothing out: each turn card sits 1000px below the one before, so a scroll
             top names exactly one card */
          const scrolls = []
          const base = window.HTMLElement.prototype.scrollTo
          const offsetTop = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, 'offsetTop')
          Object.defineProperty(window.HTMLElement.prototype, 'offsetTop', { configurable: true, get() { const turn = this.getAttribute('data-turn'); return turn == null ? 0 : 100 + 1000 * Number(turn) } })
          window.HTMLElement.prototype.scrollTo = function scrollTo(options) {
            if (this.classList?.contains('txn-stream')) scrolls.push(options?.top)
            return base?.call(this, options)
          }
          let expectedTop = null
          try {
            const loaded = [...new Set([...coverage.loaded, ...(coverage.window ?? []), ...(sub.calls.length ? sub.calls : [])])].sort((a, b) => a - b)
            await mounted.rerender(React.createElement(TranscriptViewer, propsFor(coverage, { loaded, host: host.fn, onActive })))
            await mounted.settle()
            await settleAll()
            await mounted.settle()
            const card = sub.scrolledTo == null ? null : mounted.container.querySelector(`[data-turn="${sub.scrolledTo}"]`)
            if (card) expectedTop = card.offsetTop - 12
          } finally {
            window.HTMLElement.prototype.scrollTo = base
            if (offsetTop) Object.defineProperty(window.HTMLElement.prototype, 'offsetTop', offsetTop)
          }
          report.check(active === sub.landsOn, `${label}: after the load the active turn is ${active}, expected ${sub.landsOn}`)
          if (sub.scrolledTo != null) {
            report.check(expectedTop != null && scrolls.length > 0 && scrolls.at(-1) === expectedTop, `${label}: the last stream scroll ${JSON.stringify(scrolls)} must target the card of turn ${sub.scrolledTo} (top ${expectedTop})`)
          }
        }
        await mounted.unmount()
      }
    },
    async 'gap-run-draws-one-outline'(row, coverage) {
      const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage)))
      await pin(mounted)
      const runs = [...timeline(mounted).querySelectorAll('.txn-minimap-gap-run')].map((run) => [...run.children].map((gap) => (gap.classList.contains('txn-minimap-gap') ? Number(gap.dataset.segmentIndex) : null)))
      const outlined = timeline(mounted).querySelectorAll('.txn-minimap-gap.txn-minimap-hollow').length
      report.check(JSON.stringify(runs) === JSON.stringify(row.runs) && outlined === 0, `${row.name}: gap runs ${JSON.stringify(runs)} must equal ${JSON.stringify(row.runs)}, each one outline (${outlined} gaps carry their own)`)
      await mounted.unmount()
    },
    async 'wordless-segment-draws-bars'(row, coverage) {
      const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage)))
      await pin(mounted)
      const span = timeline(mounted)?.querySelector(`.txn-minimap-span[data-segment-index="${row.segment}"]`)
      const bars = span?.querySelectorAll('.txn-minimap-seg').length ?? 0
      report.check(!!span && !span.classList.contains('txn-minimap-filtered') && bars === row.bars, `${row.name}: segment ${row.segment} draws ${bars} bars (classes ${span?.className}), expected ${row.bars} and no filtered line`)
      await mounted.unmount()
    },
    async 'filtered-segment-draws-a-line'(row, coverage) {
      const mounted = await mount(React.createElement(TranscriptViewer, propsFor(coverage)))
      await pin(mounted)
      const span = timeline(mounted)?.querySelector(`.txn-minimap-span[data-segment-index="${row.segment}"]`)
      report.check(!!span && span.classList.contains('txn-minimap-filtered') && !span.classList.contains('txn-minimap-hollow'), `${row.name}: segment ${row.segment} draws a thin line (classes ${span?.className}), never a hollow span`)
      await mounted.unmount()
    },
  }
  const scenarioOf = (row) => {
    if (SCENARIOS[row.name]) return SCENARIOS[row.name]
    if (row.cursor != null) return SCENARIOS.cursor
    if (row.subCases || row.key) return SCENARIOS.arrowLoad
    if (row.keys) return SCENARIOS.keys
    if (row.gap != null) return SCENARIOS.gapPress
    if (row.from != null || row.at != null) return SCENARIOS.drag
    if (row.text != null || row.valuenow != null) return SCENARIOS.valueText
    throw new Error(`${FIXTURE} ${row.name}: no scenario reads this row`)
  }
  try {
    for (const row of fixture.mountedCases) {
      const coverage = coverages.get(row.coverage)
      if (!coverage) throw new Error(`${FIXTURE} ${row.name}: unknown coverage ${row.coverage}`)
      if (row.host != null && !Object.values(HostMode).includes(row.host)) throw new Error(`${FIXTURE} ${row.name}: host ${row.host} is not one of ${Object.values(HostMode).join(', ')}`)
      if (row.presentation != null && !Object.values(PRESENTATION_FIELD).includes(row.presentation)) throw new Error(`${FIXTURE} ${row.name}: presentation ${row.presentation} is not one of ${Object.values(PRESENTATION_FIELD).join(', ')}`)
      await scenarioOf(row)(row, coverage)
    }
  } finally {
    if (rectDescriptor) Object.defineProperty(window.HTMLElement.prototype, 'getBoundingClientRect', rectDescriptor)
  }
})

/* ── the retired tick scrubber stays gone ────────────────────────────────────── */
{
  const tokens = fixture.retiredTokens.map((row) => row.name)
  const allowed = new Set([FIXTURE, MANIFEST])
  const hits = []
  const walk = (dir) => {
    for (const entry of readdirSync(join(ROOT, dir))) {
      if (entry === 'node_modules' || entry.startsWith('.')) continue
      const path = join(dir, entry)
      const full = join(ROOT, path)
      if (statSync(full).isDirectory()) { walk(path); continue }
      if (allowed.has(path) || !/\.(?:m?js|jsx|css|ya?ml|json|md)$/.test(entry)) continue
      const text = readFileSync(full, 'utf8')
      for (const token of tokens) if (text.includes(token)) hits.push(`${relative(ROOT, full)}: ${token}`)
    }
  }
  walk('src')
  walk('scripts')
  report.check(hits.length === 0, `retired selector tokens must not appear under src/ or scripts/; found ${JSON.stringify(hits)}`)
}

assertExactNames(fixture.mountedCases.map((row) => row.name), manifest.requiredMountedCases, `${FIXTURE} mountedCases`)
report.finish(`${fixture.spanCases.length} span cases, ${fixture.matrixCases.length} presentation x coverage cells, ${fixture.mountedCases.length} mounted rows`)
