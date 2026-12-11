#!/usr/bin/env node
/* Mounted-source gate for the producer's context-compaction boundary. It cooks the REAL
   adapter and mounts the REAL TranscriptViewer through vite: boundaries classified by
   provenance and/or attached compaction native metadata become their own boundary row at
   the recorded position, with a trigger, a pre/post or one-sided token delta, and a
   duration when recorded; the recorded content stays behind a focusable disclosure; and
   an ordinary system message, a bare notice string without wire metadata, or a control
   record is never reclassified.
   Cases: scripts/testdata/transcript-compaction-boundary.yaml (+ .manifest.yaml).
   Run: pnpm test:transcript-compaction-boundary;
   mutations: node scripts/parts-mutations.mjs scripts/transcript-compaction-boundary.test.mjs
   scripts/testdata/transcript-compaction-boundary.manifest.yaml */
import { Role } from '@peasant-labs/schema'
import { loadFixturePair, withMountedSource, click, createReport } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/transcript-compaction-boundary.yaml'
const MANIFEST = 'scripts/testdata/transcript-compaction-boundary.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, {
  cases: 'requiredCaseNames',
})
const report = createReport('transcript compaction boundaries')

const CAPABILITIES = { canEdit: false, canLabel: false, canContribute: false, canChangeVisibility: false, canExport: false }
const TOOL_GROUPS = ['edits', 'bash', 'read', 'search', 'fetch', 'tasks', 'other']
const SYSTEM_ON = {
  categories: { prompts: true, responses: true, thinking: true, toolcalls: true, system: true },
  toolGroups: Object.fromEntries(TOOL_GROUPS.map((id) => [id, true])),
  tags: { errors: false, retries: false, revert: false },
  views: { hidden: true, expandAll: false, compact: false },
  checkpoint: 'all',
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const text = (node) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim()

/** The descriptor fields in one stable order so the fixture can compare the whole shape. */
const shape = (notice) => notice === undefined ? null : {
  label: notice.label,
  ...(notice.trigger !== undefined ? { trigger: notice.trigger } : {}),
  ...(notice.preTokens !== undefined ? { preTokens: notice.preTokens } : {}),
  ...(notice.postTokens !== undefined ? { postTokens: notice.postTokens } : {}),
  ...(notice.durationMs !== undefined ? { durationMs: notice.durationMs } : {}),
  text: notice.text,
}

await withMountedSource(async ({ load, mount, window, React }) => {
  const { adaptTranscript } = await load('/src/ui/transcript/adapter.js')
  const { Category } = await load('/src/ui/transcript/filters.js')
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { default: TranscriptCompactionBoundary } = await load('/src/ui/transcript/CompactionBoundary.jsx')
  const { default: TurnCard } = await load('/src/ui/transcript/TurnCard.jsx')

  const cook = (row) => {
    const base = { ...fixture.payload }
    if (row.harness) base.harness = row.harness
    if (row.turns) {
      base.turns = row.turns
      base.turnCount = row.turns.length
      if (row.nativeMetadata) base.nativeMetadata = row.nativeMetadata
      else delete base.nativeMetadata
    } else if (row.nativeMetadata) {
      base.nativeMetadata = row.nativeMetadata
    }
    return adaptTranscript(base)
  }
  const viewer = (vm, filters = SYSTEM_ON) => mount(React.createElement(TranscriptViewer, {
    viewModel: vm,
    capabilities: CAPABILITIES,
    presentation: 'ledger',
    ...(filters !== null ? { filters } : {}),
  }))
  const systemBadgeText = (container) => {
    const row = [...container.querySelectorAll('.txn-catlist .txn-checkrow')]
      .find((el) => text(el.querySelector('.txn-cr-label')) === Category.System)
    return text(row?.querySelector('.txn-cr-count'))
  }
  const article = (container, index) => container.querySelector(`article[data-turn="${index}"]`)

  for (const row of fixture.cases) {
    const name = row.name
    if (row.kind === 'descriptor' || row.kind === 'not-compaction' || row.kind === 'control-record') {
      const vm = cook(row)
      const turn = vm.turns.find((entry) => entry.index === row.turn)
      if (row.kind === 'descriptor') {
        const actual = shape(turn?.compaction)
        report.check(same(actual, row.expected), `${name}: turn ${row.turn} compaction must read ${JSON.stringify(row.expected)}, received ${JSON.stringify(actual)}`)
      } else {
        report.check(turn?.compaction === undefined, `${name}: the recorded text must not cook a compaction boundary, received ${JSON.stringify(turn?.compaction)}`)
        if (row.kind === 'control-record') {
          report.check(turn?.controlKind === row.controlKind && turn?.isControl === true, `${name}: the control record must keep kind ${JSON.stringify(row.controlKind)}, received ${JSON.stringify({ kind: turn?.controlKind, isControl: turn?.isControl })}`)
        }
      }
    } else if (row.kind === 'position') {
      const vm = cook(row)
      const indices = vm.turns.map((turn) => turn.index)
      report.check(same(indices, row.expected), `${name}: cooked turns must keep the recorded order ${JSON.stringify(row.expected)}, received ${JSON.stringify(indices)}`)
      const before = vm.turns.find((turn) => turn.index === row.before)
      const after = vm.turns.find((turn) => turn.index === row.after)
      report.check(before?.role === Role.Assistant && after?.role === Role.System, `${name}: the boundary must sit between the same neighbouring turns, received ${JSON.stringify([before?.role, after?.role])}`)
    } else if (row.kind === 'system-group') {
      const mounted = await viewer(cook(row))
      const groups = mounted.container.querySelectorAll('.txn-systemgroup')
      report.check(groups.length === 0, `${name}: compaction boundaries must not fold into a system group, received ${groups.length} group(s)`)
      for (const index of row.turnsPresent) {
        const card = article(mounted.container, index)
        report.check(!!card && !card.closest('.txn-systemgroup'), `${name}: turn ${index} must render inline outside any system group`)
      }
      await mounted.unmount()
    } else if (row.kind === 'system-group-split') {
      const mounted = await viewer(cook(row))
      const groups = [...mounted.container.querySelectorAll('.txn-systemgroup')]
      const actualGroups = groups.map((group) => [...group.querySelectorAll('article[data-turn]')].map((entry) => Number(entry.dataset.turn)))
      report.check(same(actualGroups, row.groups), `${name}: compaction boundary must split adjacent system runs into ${JSON.stringify(row.groups)}, received ${JSON.stringify(actualGroups)}`)
      const boundary = article(mounted.container, row.boundaryTurn)
      report.check(!!boundary?.querySelector('[data-compaction]') && !boundary.closest('.txn-systemgroup'), `${name}: boundary turn ${row.boundaryTurn} must render inline outside any system group`)
      await mounted.unmount()
    } else if (row.kind === 'default-filters') {
      const vm = cook(row)
      const defaultMounted = await viewer(vm, null)
      const compactionCard = article(defaultMounted.container, row.compactionTurn)
      report.check(!!compactionCard?.querySelector('[data-compaction]'), `${name}: default filters must render [data-compaction] for turn ${row.compactionTurn}`)
      report.check(!compactionCard?.closest('.txn-systemgroup') && !compactionCard?.closest('[hidden]'), `${name}: compaction boundary must render visibly inline under default filters`)
      report.check(!article(defaultMounted.container, row.plainSystemTurn), `${name}: plain system turn ${row.plainSystemTurn} must stay hidden under default filters`)
      report.check(systemBadgeText(defaultMounted.container) === String(row.expectedSystemBadge), `${name}: system filter count must exclude the compaction boundary, expected ${row.expectedSystemBadge}, received ${JSON.stringify(systemBadgeText(defaultMounted.container))}`)
      report.check(text(defaultMounted.container.querySelector('.txn-trace-count')) === row.expectedTraceCount, `${name}: trace count must report conversation turns only, expected ${JSON.stringify(row.expectedTraceCount)}, received ${JSON.stringify(text(defaultMounted.container.querySelector('.txn-trace-count')))}`)
      await defaultMounted.unmount()

      const systemOnMounted = await viewer(vm, SYSTEM_ON)
      const compactionOn = article(systemOnMounted.container, row.compactionTurn)
      const plainOn = article(systemOnMounted.container, row.plainSystemTurn)
      report.check(!!compactionOn?.querySelector('[data-compaction]'), `${name}: with system on, turn ${row.compactionTurn} must render [data-compaction]`)
      report.check(!!plainOn?.querySelector('.txn-systemrow'), `${name}: with system on, plain system turn ${row.plainSystemTurn} must render a system row`)
      report.check(systemOnMounted.container.querySelectorAll('.txn-systemgroup').length === 0, `${name}: with system on, compaction boundary and adjacent plain system turn must not fold into a system group`)
      await systemOnMounted.unmount()
    } else if (row.kind === 'default-filters-adjacent') {
      const mounted = await viewer(cook(row), null)
      for (const index of row.compactionTurns) {
        const card = article(mounted.container, index)
        report.check(!!card?.querySelector('[data-compaction]') && !card.closest('.txn-systemgroup'), `${name}: turn ${index} must render [data-compaction] inline under default filters`)
      }
      for (const index of row.hiddenSystemTurns) {
        report.check(!article(mounted.container, index), `${name}: non-compaction system turn ${index} must stay hidden under default filters`)
      }
      report.check(mounted.container.querySelectorAll('.txn-systemgroup').length === 0, `${name}: adjacent compaction boundaries must never fold into a system group`)
      report.check(systemBadgeText(mounted.container) === String(row.expectedSystemBadge), `${name}: system filter count must count only non-compaction system turns (${row.expectedSystemBadge}), received ${JSON.stringify(systemBadgeText(mounted.container))}`)
      await mounted.unmount()
    } else if (row.kind === 'mounted') {
      const mounted = await viewer(cook(row))
      const card = article(mounted.container, row.turn)
      report.check(!!card?.querySelector('.txn-compaction'), `${name}: turn ${row.turn} must render a compaction boundary`)
      report.check(!card?.querySelector('.txn-systemrow') && !card?.querySelector('.txn-control-row'), `${name}: a boundary must not also render a system row or a control row`)
      report.check(text(card?.querySelector('.txn-compaction-label')) === row.expected.label, `${name}: the label must read ${JSON.stringify(row.expected.label)}, received ${JSON.stringify(text(card?.querySelector('.txn-compaction-label')))}`)
      const trigger = card?.querySelector('.txn-compaction-trigger')
      if (row.expected.trigger !== undefined) {
        report.check(text(trigger) === `(${row.expected.trigger})`, `${name}: the trigger must print as recorded, expected ${JSON.stringify(`(${row.expected.trigger})`)}, received ${JSON.stringify(text(trigger))}`)
      } else {
        report.check(!trigger, `${name}: a boundary without a trigger must print none`)
      }
      const delta = card?.querySelector('.txn-compaction-delta')
      if (row.expected.noDelta) {
        report.check(!delta, `${name}: a boundary without counts must print no delta`)
      } else if (row.expected.deltaSide) {
        report.check(!!delta && text(delta).includes(`tokens ${row.expected.deltaSide}`), `${name}: the delta must say tokens ${row.expected.deltaSide}, received ${JSON.stringify(text(delta))}`)
        report.check(!card?.querySelector('.txn-compaction-arrow'), `${name}: a one-sided count must not draw an arrow`)
      } else {
        report.check(!!delta && text(delta).includes(row.expected.pre) && text(delta).includes(row.expected.post) && /tokens/.test(text(delta)), `${name}: the token delta must read pre to post, received ${JSON.stringify(text(delta))}`)
        report.check(card?.querySelector('.txn-compaction-delta')?.classList.contains('tnum'), `${name}: the token delta must carry tabular figures`)
        report.check(card?.querySelectorAll('.txn-compaction-count.tnum').length === 2, `${name}: both token counts must carry tabular figures`)
      }
      if (row.expected.duration !== undefined) {
        report.check(text(card?.querySelector('.txn-compaction-duration')) === row.expected.duration, `${name}: the duration must read ${JSON.stringify(row.expected.duration)}, received ${JSON.stringify(text(card?.querySelector('.txn-compaction-duration')))}`)
        report.check(card?.querySelector('.txn-compaction-duration')?.classList.contains('tnum'), `${name}: the duration must carry tabular figures`)
      } else {
        report.check(!card?.querySelector('.txn-compaction-duration'), `${name}: a boundary without a duration must print none`)
      }
      await mounted.unmount()
    } else if (row.kind === 'disclosure') {
      const mounted = await viewer(cook(row))
      const card = article(mounted.container, row.turn)
      const head = card?.querySelector('.txn-compaction-head')
      const body = card?.querySelector('.txn-compaction-body')
      report.check(head?.tagName === 'BUTTON' && head?.tabIndex === 0 && head?.disabled !== true, `${name}: the boundary row must be a focusable button`)
      report.check(head?.getAttribute('aria-expanded') === 'false', `${name}: the boundary must start collapsed, received ${JSON.stringify(head?.getAttribute('aria-expanded'))}`)
      report.check(body?.hidden === true, `${name}: the recorded notice must start hidden`)
      const controls = head?.getAttribute('aria-controls')
      report.check(!!controls && !!mounted.container.querySelector(`[id="${controls}"]`), `${name}: aria-controls must name the mounted body, received ${JSON.stringify(controls)}`)
      report.check(head?.getAttribute('aria-label') === null, `${name}: the visible compact text is the accessible name, so the button carries no aria-label override`)
      const shownName = text(head)
      report.check(shownName.includes('context compacted') && shownName.includes('(auto)') && shownName.includes('168.1k') && shownName.includes('24k') && shownName.includes('tokens'), `${name}: the accessible name must follow the visible compact copy, received ${JSON.stringify(shownName)}`)
      const describedBy = head?.getAttribute('aria-describedby')
      const described = describedBy ? mounted.container.querySelector(`[id="${describedBy}"]`) : null
      report.check(!!described && text(described) === '168,104 tokens before, 24,000 tokens after', `${name}: aria-describedby must carry the exact recorded sides, received ${JSON.stringify(described ? text(described) : null)}`)
      report.check(!head?.querySelector('.txn-sr'), `${name}: the button must not carry a dead hidden " to " span`)
      if (head) await mounted.act(() => click(window, head))
      report.check(head?.getAttribute('aria-expanded') === 'true', `${name}: expanding must set aria-expanded true`)
      report.check(body?.hidden === false, `${name}: expanding must reveal the recorded notice`)
      report.check(text(body) === row.expected, `${name}: the body must show the recorded notice verbatim, expected ${JSON.stringify(row.expected)}, received ${JSON.stringify(text(body))}`)
      await mounted.unmount()
    } else if (row.kind === 'ordinary') {
      const mounted = await viewer(cook(row))
      const card = article(mounted.container, row.turn)
      report.check(!!card?.querySelector('.txn-systemrow'), `${name}: an ordinary system message must keep the system row`)
      report.check(!card?.querySelector('.txn-compaction'), `${name}: an ordinary system message must not render a boundary`)
      await mounted.unmount()
    } else if (row.kind === 'control-row') {
      const mounted = await viewer(cook(row))
      const card = article(mounted.container, row.turn)
      report.check(!!card?.querySelector('.txn-control-row'), `${name}: a producer control record must keep the control row`)
      report.check(!card?.querySelector('.txn-compaction'), `${name}: a producer control record must not render a boundary`)
      report.check(text(card?.querySelector('.txn-control-kind')) === row.controlKind, `${name}: the control kind must stay ${JSON.stringify(row.controlKind)}, received ${JSON.stringify(text(card?.querySelector('.txn-control-kind')))}`)
      await mounted.unmount()
    } else if (row.kind === 'generated-summary') {
      const mounted = await viewer(cook(row))
      const card = article(mounted.container, row.turn)
      const head = card?.querySelector('.txn-compaction-head')
      const body = card?.querySelector('.txn-compaction-body')
      report.check(!!card?.querySelector('.txn-compaction'), `${name}: a generated summary must render a boundary`)
      report.check(!!head && !card?.querySelector('.txn-compaction-trigger') && !card?.querySelector('.txn-compaction-delta') && !card?.querySelector('.txn-compaction-duration'), `${name}: a provenance boundary carries no trigger, token or duration facts`)
      if (head) await mounted.act(() => click(window, head))
      report.check(body?.hidden === false, `${name}: the summary disclosure must open`)
      report.check((body?.querySelectorAll('p').length ?? 0) >= 2 || !!body?.querySelector('h2, h3, ul, ol'), `${name}: the summary must render as Markdown structure, received ${JSON.stringify(text(body))}`)
      report.check(!text(body).includes('## '), `${name}: the summary heading must render, not remain raw Markdown`)
      await mounted.unmount()
    } else if (row.kind === 'reveal-request') {
      const boundaryTurn = cook(row).turns.find((entry) => entry.index === row.turn)
      const boundary = (revealRequest) => React.createElement(TranscriptCompactionBoundary, { turn: boundaryTurn, revealRequest })
      const mounted = await mount(boundary(0))
      let head = mounted.container.querySelector('.txn-compaction-head')
      let body = mounted.container.querySelector('.txn-compaction-body')
      report.check(head?.getAttribute('aria-expanded') === 'false' && body?.hidden === true, `${name}: the boundary must start collapsed`)
      await mounted.rerender(boundary(1))
      head = mounted.container.querySelector('.txn-compaction-head')
      body = mounted.container.querySelector('.txn-compaction-body')
      report.check(head?.getAttribute('aria-expanded') === 'true', `${name}: a reveal request must open the boundary`)
      report.check(body?.hidden === false, `${name}: a reveal request must reveal the recorded notice`)
      await mounted.unmount()
    } else if (row.kind === 'both-kinds') {
      const cooked = cook(row).turns.find((entry) => entry.index === row.turn)
      const both = { ...cooked, controlKind: row.controlKind, isControl: true }
      const mounted = await mount(React.createElement(TurnCard, { turn: both, presentation: 'ledger' }))
      report.check(!!mounted.container.querySelector('.txn-compaction'), `${name}: a turn with both a compaction and a control kind must render the boundary`)
      report.check(!mounted.container.querySelector('.txn-control-row'), `${name}: the boundary branch must win over the control row`)
      await mounted.unmount()
    } else if (row.kind === 'refused-payload') {
      let thrown
      try {
        cook(row)
      } catch (error) {
        thrown = error
      }
      report.check(
        thrown instanceof TypeError && thrown.message.includes(row.expectedError),
        `${name}: must refuse payload with ${JSON.stringify(row.expectedError)}, received ${thrown ? thrown.message : 'no error'}`,
      )
    } else {
      throw new Error(`${FIXTURE}: unknown case kind ${row.kind}`)
    }
  }
})

report.finish(`${fixture.cases.length} cooked and mounted cases over context-compaction boundaries.`)
