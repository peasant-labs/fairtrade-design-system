#!/usr/bin/env node
/* Mounted-source gate for page-1 outline turn shells, inline resume provenance
   boundaries, subagent outline stubs, and the later-arriving child-session detail slot.

   Five named fixture cases (scripts/testdata/transcript-outline-resume.yaml + .manifest.yaml):
     - outline_first_then_segment_upgrades_in_place
     - segment_first_renders_ready_without_shells
     - resume_boundary_renders_inline_marker
     - subagent_shell_from_outline_stub
     - child_detail_slot_fills_after_paint

   Run: pnpm test:transcript-outline-resume
   Mutations: pnpm test:transcript-outline-resume:mutations */
import {
  TranscriptSegmentPartitionKind,
  TranscriptUsagePresence,
  zPositionedDirectory,
  zPositionedSegment,
  zPositionedWindow,
  zTranscriptPageOutline,
} from '@peasant-labs/schema'
import { loadFixturePair, withMountedSource, click, createReport } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/transcript-outline-resume.yaml'
const MANIFEST = 'scripts/testdata/transcript-outline-resume.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames' })
const report = createReport('transcript outline shells & resume boundary')

const DOC = fixture.document
const CAPABILITIES = { canEdit: false, canLabel: false, canContribute: false, canChangeVisibility: false, canExport: false }
const TOOL_GROUPS = ['edits', 'bash', 'read', 'search', 'fetch', 'tasks', 'other']
const SYSTEM_ON = {
  categories: { prompts: true, responses: true, thinking: true, toolcalls: true, system: true },
  toolGroups: Object.fromEntries(TOOL_GROUPS.map((id) => [id, true])),
  tags: { errors: false, retries: false, revert: false },
  views: { hidden: true, expandAll: false, compact: false },
  checkpoint: 'all',
}

const settle = async (rounds = 15) => {
  for (let i = 0; i < rounds; i += 1) await new Promise((done) => setTimeout(done, 0))
}
const text = (node) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim()
const defer = () => {
  let resolve
  const promise = new Promise((res) => { resolve = res })
  return { promise, resolve }
}

const parse = (parser, body, label) => {
  const result = parser.safeParse(body)
  if (!result.success) throw new Error(`${label} failed schema validation: ${result.error.message}`)
  return body
}

function makeBodies(rows, outlineRows) {
  const count = rows?.length ?? outlineRows?.length ?? 0
  const context = {
    protocolVersion: '0.2.0',
    representation: DOC.representation,
    revision: DOC.revision,
    harness: DOC.harness,
    model: DOC.model,
    nativePresence: 'absent',
    validation: 'published_strict',
    transport: DOC.transport,
    totalTurns: count,
    totalSegments: 1,
    contentSessionId: DOC.sessionId,
  }
  const partition = { kind: TranscriptSegmentPartitionKind.Main }
  const directory = parse(zPositionedDirectory, {
    context,
    partition,
    directoryPage: 1,
    directoryPerPage: 50,
    usagePresent: TranscriptUsagePresence.Empty,
    segments: [{
      index: 0,
      byteLength: 2048,
      sourceFirstPosition: 0,
      sourceLastPosition: Math.max(0, count - 1),
    }],
  }, 'directory')
  const windowBody = parse(zPositionedWindow, {
    context,
    partition,
    requestedAnchor: 0,
    anchorTurn: 0,
    anchorPosition: 0,
    anchorSegment: 0,
    firstPosition: 0,
    lastPosition: Math.max(0, count - 1),
    segments: [0],
    span: 1,
    hasOlder: false,
    hasNewer: false,
  }, 'window')
  const segment = rows ? parse(zPositionedSegment, {
    context,
    partition,
    index: 0,
    byteLength: 2048,
    hasOlder: false,
    hasNewer: false,
    rows,
  }, 'segment 0') : null
  const outline = outlineRows ? parse(zTranscriptPageOutline, {
    sessionId: DOC.sessionId,
    revision: DOC.revision,
    representation: DOC.representation,
    hasMore: false,
    rows: outlineRows,
  }, 'outline') : null
  return { directory, windowBody, segment, outline }
}

const caseOf = (name) => {
  const row = fixture.cases.find((item) => item.name === name)
  if (!row) throw new Error(`fixture has no case ${name}`)
  return row
}

await withMountedSource(async ({ load, mount, window, React }) => {
  const { usePositionedTranscript, PositionedLanding } = await load('/src/ui/transcript/positioned-read.js')
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { default: TaskBody } = await load('/src/ui/transcript/TaskBody.jsx')

  function Harness({ transport, childDetailsBySessionId }) {
    const { viewerProps } = usePositionedTranscript({
      transport,
      target: { transport: DOC.transport },
      landing: PositionedLanding.Exact,
    })
    return React.createElement(TranscriptViewer, {
      ...viewerProps,
      capabilities: CAPABILITIES,
      presentation: 'ledger',
      filters: SYSTEM_ON,
      childDetailsBySessionId,
    })
  }

  /* ── 1. outline_first_then_segment_upgrades_in_place ─────────────────────── */
  {
    const name = 'outline_first_then_segment_upgrades_in_place'
    const row = caseOf(name)
    const { directory, windowBody, segment, outline } = makeBodies(row.segmentRows, row.outlineRows)
    const segGate = defer()
    const transport = {
      directory: async () => ({ status: 200, body: directory }),
      window: async () => ({ status: 200, body: windowBody }),
      outline: async () => ({ status: 200, body: outline }),
      segment: async () => segGate.promise,
    }
    const mounted = await mount(React.createElement(Harness, { transport }))
    await mounted.settle(20)

    const beforeArticles = [...mounted.container.querySelectorAll('article[data-turn]')]
    const beforePositions = beforeArticles.map((el) => Number(el.getAttribute('data-turn')))
    report.check(
      JSON.stringify(beforePositions) === JSON.stringify([0, 1, 2]),
      `${name}: outline paints exact positions [0,1,2] before segment 0 arrives (got ${JSON.stringify(beforePositions)})`,
    )
    const beforeStates = beforeArticles.map((el) => el.getAttribute('data-content-state'))
    report.check(
      beforeStates.every((s) => s === 'loading') && beforeArticles.every((el) => el.getAttribute('aria-busy') === 'true'),
      `${name}: every outline shell starts with contentState="loading" and aria-busy="true" (got ${JSON.stringify(beforeStates)})`,
    )
    report.check(
      text(beforeArticles[0]).includes('#1') && text(beforeArticles[2]).includes('#2'),
      `${name}: outline shells show served display numbers #1 and #2`,
    )
    report.check(
      beforeArticles[1].querySelector('[data-compaction]') !== null,
      `${name}: outline compaction row renders inline compaction boundary`,
    )
    const outlineResume = mounted.container.querySelector('[data-resume-boundary="outline"]')
    report.check(
      outlineResume !== null,
      `${name}: outline resumeBoundary renders inline outline resume marker before row 2`,
    )

    segGate.resolve({ status: 200, body: segment })
    await mounted.settle(20)

    const afterArticles = [...mounted.container.querySelectorAll('article[data-turn]')]
    const afterPositions = afterArticles.map((el) => Number(el.getAttribute('data-turn')))
    const sameDomNodes = afterArticles.length === beforeArticles.length && afterArticles.every((el, idx) => el === beforeArticles[idx])
    report.check(
      JSON.stringify(afterPositions) === JSON.stringify([0, 1, 2]) && sameDomNodes,
      `${name}: segment 0 upgrades the exact same DOM article nodes in place with no reordering`,
    )
    const afterStates = afterArticles.map((el) => el.getAttribute('data-content-state'))
    report.check(
      afterStates.every((s) => s === 'ready') && afterArticles.every((el) => !el.hasAttribute('aria-busy')),
      `${name}: upgraded rows carry contentState="ready" and clear aria-busy (got ${JSON.stringify(afterStates)})`,
    )
    report.check(
      text(afterArticles[2]).includes('Hydrated turn content replaces the loading shell in place.'),
      `${name}: upgraded row renders hydrated prose`,
    )
    const hydratedResume = mounted.container.querySelector('[data-resume-boundary="uncertain_migrated"]')
    report.check(
      hydratedResume !== null && text(hydratedResume).includes('uncertain_migrated'),
      `${name}: resume marker upgrades to name uncertain_migrated`,
    )
    await mounted.unmount()
  }

  /* ── 2. segment_first_renders_ready_without_shells ───────────────────────── */
  {
    const name = 'segment_first_renders_ready_without_shells'
    const row = caseOf(name)
    const { directory, windowBody, segment, outline } = makeBodies(row.segmentRows, row.outlineRows)
    const outlineGate = defer()
    const transport = {
      directory: async () => ({ status: 200, body: directory }),
      window: async () => ({ status: 200, body: windowBody }),
      segment: async () => ({ status: 200, body: segment }),
      outline: async () => outlineGate.promise,
    }
    const mounted = await mount(React.createElement(Harness, { transport }))
    await mounted.settle(20)

    const loadingBefore = mounted.container.querySelectorAll('[data-content-state="loading"]').length
    const readyBefore = mounted.container.querySelectorAll('article[data-turn][data-content-state="ready"]').length
    report.check(
      loadingBefore === 0 && readyBefore === 2,
      `${name}: segment-first renders ready turns with zero loading shells (loading=${loadingBefore}, ready=${readyBefore})`,
    )

    outlineGate.resolve({ status: 200, body: outline })
    await mounted.settle(20)

    const loadingAfter = mounted.container.querySelectorAll('[data-content-state="loading"]').length
    const readyAfter = mounted.container.querySelectorAll('article[data-turn][data-content-state="ready"]').length
    report.check(
      loadingAfter === 0 && readyAfter === 2 && text(mounted.container).includes('Ready content without any outline shell.'),
      `${name}: late outline never overwrites ready segment 0 with shells (loading=${loadingAfter}, ready=${readyAfter})`,
    )
    await mounted.unmount()
  }

  /* ── 3. resume_boundary_renders_inline_marker ────────────────────────────── */
  {
    const name = 'resume_boundary_renders_inline_marker'
    const row = caseOf(name)
    const { directory, windowBody, segment } = makeBodies(row.segmentRows, null)
    const transport = {
      directory: async () => ({ status: 200, body: directory }),
      window: async () => ({ status: 200, body: windowBody }),
      segment: async () => ({ status: 200, body: segment }),
    }
    const mounted = await mount(React.createElement(Harness, { transport }))
    await mounted.settle(20)

    const migrated = mounted.container.querySelector('[data-resume-boundary="uncertain_migrated"]')
    const unresolved = mounted.container.querySelector('[data-resume-boundary="uncertain_unresolved"]')
    const turn1 = mounted.container.querySelector('article[data-turn="1"]')
    const turn2 = mounted.container.querySelector('article[data-turn="2"]')
    report.check(
      migrated !== null && turn1 !== null && !!(migrated.compareDocumentPosition(turn1) & 4),
      `${name}: uncertain_migrated boundary renders inline before turn 1`,
    )
    report.check(
      text(migrated).includes('migrated history') && text(migrated).includes('uncertain_migrated'),
      `${name}: uncertain_migrated boundary names its label and wire state`,
    )
    report.check(
      unresolved !== null && turn2 !== null && !!(unresolved.compareDocumentPosition(turn2) & 4) && text(unresolved).includes('uncertain_unresolved'),
      `${name}: uncertain_unresolved boundary renders inline before turn 2 and names its state`,
    )
    const toggle = migrated?.querySelector('button.txn-resume-head')
    report.check(toggle?.getAttribute('aria-expanded') === 'false', `${name}: resume boundary disclosure starts collapsed`)
    if (toggle) {
      await mounted.act(() => { click(window, toggle) })
      await mounted.settle(5)
      report.check(toggle.getAttribute('aria-expanded') === 'true', `${name}: clicking resume boundary opens its explanation`)
    }
    await mounted.unmount()
  }

  /* ── 4. subagent_shell_from_outline_stub ─────────────────────────────────── */
  {
    const name = 'subagent_shell_from_outline_stub'
    const row = caseOf(name)
    const { directory, windowBody, outline } = makeBodies(null, row.outlineRows)
    const segGate = defer()
    const transport = {
      directory: async () => ({ status: 200, body: directory }),
      window: async () => ({ status: 200, body: windowBody }),
      outline: async () => ({ status: 200, body: outline }),
      segment: async () => segGate.promise,
    }
    const mounted = await mount(React.createElement(Harness, { transport }))
    await mounted.settle(20)

    const shell = mounted.container.querySelector(`[data-subagent-shell="${row.subagentSessionId}"]`)
    report.check(
      shell !== null && shell.getAttribute('data-content-state') === 'loading' && shell.getAttribute('aria-busy') === 'true',
      `${name}: subagentStubs paints a loading subagent shell for ${row.subagentSessionId}`,
    )
    report.check(
      text(shell).includes(row.subagentSessionId) && text(shell).includes('subagent'),
      `${name}: subagent shell identifies itself and its child session id`,
    )
    await mounted.unmount()
  }

  /* ── 5. child_detail_slot_fills_after_paint ──────────────────────────────── */
  {
    const name = 'child_detail_slot_fills_after_paint'
    const row = caseOf(name)
    const stubCase = caseOf('subagent_shell_from_outline_stub')
    const { directory, windowBody, outline } = makeBodies(null, stubCase.outlineRows)
    const segGate = defer()
    const transport = {
      directory: async () => ({ status: 200, body: directory }),
      window: async () => ({ status: 200, body: windowBody }),
      outline: async () => ({ status: 200, body: outline }),
      segment: async () => segGate.promise,
    }

    // 5a: subagent shell in TurnCard fills in after initial paint
    const mounted = await mount(React.createElement(Harness, { transport }))
    await mounted.settle(20)
    report.check(
      mounted.container.querySelector('[data-child-detail]') === null,
      `${name}: subagent shell starts without child detail before Milestone 3 fills it`,
    )
    await mounted.rerender(React.createElement(Harness, {
      transport,
      childDetailsBySessionId: { [row.subagentSessionId]: row.detail },
    }))
    await mounted.settle(10)
    const shell = mounted.container.querySelector(`[data-subagent-shell="${row.subagentSessionId}"]`)
    const slot = shell?.querySelector('[data-child-detail]')
    const link = slot?.querySelector('a.txn-child-link')
    report.check(
      shell?.getAttribute('data-content-state') === 'ready' && slot !== null,
      `${name}: subagent shell upgrades to ready and renders child-detail slot after paint`,
    )
    report.check(
      text(slot).includes(row.detail.title) && text(slot).includes('14 turns') && text(slot).includes(row.detail.status) && link?.getAttribute('href') === row.detail.href,
      `${name}: subagent shell child-detail slot shows title, turn count, status and link`,
    )
    await mounted.unmount()

    // 5b: TaskBody fills in child-detail slot after initial paint
    const taskMount = await mount(React.createElement(TaskBody, { tool: row.taskTool }))
    report.check(
      taskMount.container.querySelector('[data-child-detail]') === null,
      `${name}: TaskBody renders cleanly without childDetail before arrival`,
    )
    await taskMount.rerender(React.createElement(TaskBody, { tool: row.taskTool, childDetail: row.detail }))
    const taskSlot = taskMount.container.querySelector('[data-child-detail]')
    const taskLink = taskSlot?.querySelector('a.txn-child-link')
    report.check(
      taskSlot !== null && text(taskSlot).includes(row.detail.title) && text(taskSlot).includes('14 turns') && text(taskSlot).includes(row.detail.status) && taskLink?.getAttribute('href') === row.detail.href,
      `${name}: TaskBody child-detail slot shows title, turn count, status and link after paint`,
    )
    await taskMount.unmount()
  }
})

report.finish('5 cases ran.')
