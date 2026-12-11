#!/usr/bin/env node
/* Filter-evaluation contract for the transcript filters rail.

   The regression this locks down: eleven of the rail's fourteen controls —
   `thinking`, `tool calls`, all seven tool groups, `retries` and `re-edit` —
   rendered, counted and toggled while `visibleTurns` read only `prompts`,
   `responses` and `tags.errors`. Unchecking them changed nothing on screen, and
   the `tool calls` umbrella left every child checked because the umbrella and
   the group map were independent state.

   Every case below asserts on the OBSERVABLE outcome (which turns survive, what
   the boxes read), not on internal shape, so the rules can be reimplemented
   without rewriting the test.

   Run: `node scripts/transcript-filters.test.mjs` (wired into build:lib). */

import assert from 'node:assert/strict'
import {
  DEFAULT_TRANSCRIPT_FILTERS,
  applyFilterIntent,
  categoryCounts,
  encodeFilterIntent,
  filtersActive,
  kindsOf,
  normalizeFilterIntent,
  cascadeToolGroups,
  matchesFilters,
  projectTurn,
  setToolCalls,
  toggleToolGroup,
  toolGroupsState,
} from '../src/ui/transcript/filters.js'
import { TOOL_GROUPS } from '../src/ui/transcript/view-model.js'
import { assertExactNames, loadStrictYaml } from './mounted-parts.mjs'

const allGroups = (on) => Object.fromEntries(TOOL_GROUPS.map((id) => [id, on]))

/* The viewer's default filter state, imported rather than restated: system entries are
   hidden until the reader reveals them, and a case that means "the default" has to move
   with the default. */
const DEFAULT_FILTERS = DEFAULT_TRANSCRIPT_FILTERS

/* One turn per part kind, plus turns that hold several parts (7, 8, 9), which
   is the ordinary Claude Code shape: text, then tool calls, in one folded turn.
   Categories act on PARTS: a turn keeps whatever the filters still want and
   leaves the trace only when nothing survives. */
const TURNS = [
  { index: 0, role: 'user', content: 'do the thing', toolCalls: [] },
  { index: 1, role: 'assistant', content: 'on it', toolCalls: [] },
  { index: 2, role: 'assistant', content: '', thinking: 'hmm', toolCalls: [] },
  { index: 3, role: 'assistant', content: '', toolCalls: [{ id: 'a', group: 'bash', isError: false }] },
  { index: 4, role: 'assistant', content: '', toolCalls: [{ id: 'b', group: 'edits', isError: false }] },
  { index: 5, role: 'assistant', content: '', toolCalls: [{ id: 'c', group: 'read', isError: true }] },
  { index: 6, role: 'system', content: 'session notice', toolCalls: [] },
  { index: 7, role: 'assistant', content: 'after some thought', thinking: 'hmm', toolCalls: [] },
  { index: 8, role: 'assistant', content: 'let me edit', toolCalls: [{ id: 'd', group: 'edits', isError: false }] },
  { index: 9, role: 'assistant', content: 'two tools', toolCalls: [{ id: 'e', group: 'bash', isError: false }, { id: 'f', group: 'edits', isError: false }] },
]

const ANNOTATIONS = { 3: [{ kind: 'retry' }], 4: [{ kind: 'revert' }], 5: [{ kind: 'error' }] }

const visible = (filters, ctx = { annotationsByTurn: ANNOTATIONS }) =>
  TURNS.filter((t) => matchesFilters(t, filters, ctx)).map((t) => t.index)

const withCategories = (patch) => ({ ...DEFAULT_FILTERS, categories: { ...DEFAULT_FILTERS.categories, ...patch } })
const withTags = (patch) => ({ ...DEFAULT_FILTERS, tags: { ...DEFAULT_FILTERS.tags, ...patch } })

const failures = []
const check = (name, fn) => {
  try {
    fn()
  } catch (err) {
    failures.push(`${name}: ${err.message}`)
  }
}

/* ── categories partition the trace ──────────────────────────────────────────── */

check('each turn reports every kind it carries', () => {
  assert.deepEqual(TURNS.map((t) => kindsOf(t)), [
    ['prompts'], ['responses'], ['thinking'], ['toolcalls'], ['toolcalls'], ['toolcalls'], ['system'],
    ['responses', 'thinking'], ['responses', 'toolcalls'], ['responses', 'toolcalls'],
  ])
})

check('the default filter shows every conversation turn', () => {
  assert.deepEqual(visible(DEFAULT_FILTERS), [0, 1, 2, 3, 4, 5, 7, 8, 9])
})

check('unchecking prompts hides only user turns', () => {
  assert.deepEqual(visible(withCategories({ prompts: false })), [1, 2, 3, 4, 5, 7, 8, 9])
})

check('unchecking responses hides text responses but KEEPS tool + thinking turns', () => {
  // The pre-fix predicate matched `role === 'assistant'`, which took 3, 4 and 5
  // with it and made the tool-call checkbox unobservable.
  assert.deepEqual(visible(withCategories({ responses: false })), [0, 2, 3, 4, 5, 7, 8, 9])
})

check('unchecking thinking drops thinking-only turns, not a reply that thought first', () => {
  assert.deepEqual(visible(withCategories({ thinking: false })), [0, 1, 3, 4, 5, 7, 8, 9])
})

check('unchecking tool calls drops tool-only turns, not the text beside a call', () => {
  assert.deepEqual(visible(withCategories({ toolcalls: false })), [0, 1, 2, 7, 8, 9])
})

check('system turns are hidden by default and absent means hidden', () => {
  // State saved before the category existed carries no `system` key. Absence follows the
  // documented default (hidden), so an old saved state cannot silently reveal the
  // bookkeeping; only an explicit true does.
  const older = { ...DEFAULT_FILTERS.categories, prompts: false, responses: false, thinking: false, toolcalls: false }
  delete older.system
  assert.deepEqual(visible({ ...DEFAULT_FILTERS, categories: older }), [])
  assert.deepEqual(visible({ ...DEFAULT_FILTERS, categories: { ...older, system: true } }), [6])
})

check('compaction and resume boundaries stay visible under default filters while plain system turns stay hidden', () => {
  const compactionTurn = {
    index: 10,
    role: 'system',
    content: 'Summary of earlier work.',
    compaction: { label: 'context compacted', text: 'Summary of earlier work.' },
    toolCalls: [],
  }
  const resumeTurn = {
    index: 11,
    role: 'system',
    content: 'Resumed session row.',
    resumeBoundary: { wire: 'uncertain_migrated', label: 'migrated history' },
    toolCalls: [],
  }
  const plainSystemTurn = TURNS[6]
  const sample = [TURNS[0], plainSystemTurn, compactionTurn, resumeTurn, TURNS[1]]

  // Under default filters (system: false), boundaries survive and plain system turns stay hidden.
  const defaultVisible = sample.filter((t) => matchesFilters(t, DEFAULT_FILTERS)).map((t) => t.index)
  assert.deepEqual(defaultVisible, [0, 10, 11, 1])

  // Absent `system` key behaves identically to default.
  const absentSystem = { ...DEFAULT_FILTERS, categories: { prompts: true, responses: true, thinking: true, toolcalls: true } }
  assert.deepEqual(sample.filter((t) => matchesFilters(t, absentSystem)).map((t) => t.index), [0, 10, 11, 1])

  // With system on, plain system turns and boundaries both render.
  const systemOnVisible = sample.filter((t) => matchesFilters(t, withCategories({ system: true }))).map((t) => t.index)
  assert.deepEqual(systemOnVisible, [0, 6, 10, 11, 1])

  // Boundaries are timeline structure, not governed by Category.System, so they do not inflate the system filter count.
  assert.deepEqual(kindsOf(compactionTurn), [])
  assert.deepEqual(kindsOf(resumeTurn), [])
  assert.equal(categoryCounts(sample).system, 1)

  // Checkpoint scoping and semantic tags still narrow boundaries.
  assert.equal(projectTurn(compactionTurn, DEFAULT_FILTERS, { checkpointTurn: 9 }), null)
  assert.equal(projectTurn(compactionTurn, DEFAULT_FILTERS, { checkpointTurn: 10 }), compactionTurn)
  assert.equal(projectTurn(compactionTurn, withTags({ errors: true })), null)
  assert.equal(projectTurn(resumeTurn, withTags({ errors: true })), null)
})

check('a multi-part turn leaves only when every part it carries is unwanted', () => {
  assert.deepEqual(visible(withCategories({ responses: false, thinking: false })), [0, 3, 4, 5, 8, 9])
  assert.deepEqual(visible(withCategories({ responses: false, toolcalls: false })), [0, 2, 7])
})

check('category counts are turn-based; a compound turn counts under each kind it carries', () => {
  const counts = categoryCounts(TURNS)
  assert.deepEqual(counts, { prompts: 1, responses: 4, thinking: 2, toolcalls: 5, system: 1 })
})

/* ── categories act on parts inside a turn ───────────────────────────────────── */

check('tool calls off strips the tool cards from a text turn and keeps its text', () => {
  const t = projectTurn(TURNS[8], withCategories({ toolcalls: false }))
  assert.equal(t.content, 'let me edit')
  assert.deepEqual(t.toolCalls, [])
})

check('responses off strips the text and keeps the tool cards', () => {
  const t = projectTurn(TURNS[8], withCategories({ responses: false }))
  assert.equal(t.content, '')
  assert.deepEqual(t.toolCalls.map((c) => c.id), ['d'])
})

check('thinking off strips the block and keeps the text', () => {
  const t = projectTurn(TURNS[7], withCategories({ thinking: false }))
  assert.equal(t.thinking, undefined)
  assert.equal(t.content, 'after some thought')
})

check('a group off drops only that group\'s calls inside a turn', () => {
  const t = projectTurn(TURNS[9], { ...DEFAULT_FILTERS, toolGroups: { ...allGroups(true), edits: false } })
  assert.deepEqual(t.toolCalls.map((c) => c.id), ['e'])
  assert.equal(t.content, 'two tools')
})

check('a projection keeps the turn identity fields', () => {
  const t = projectTurn(TURNS[9], withCategories({ toolcalls: false }))
  assert.equal(t.index, 9)
  assert.equal(t.role, 'assistant')
})

check('an untouched turn is returned as the same object', () => {
  assert.equal(projectTurn(TURNS[9], DEFAULT_FILTERS), TURNS[9])
})

/* ── tool groups narrow tool turns ───────────────────────────────────────────── */

check('a single tool group narrows to its own turns', () => {
  assert.deepEqual(visible({ ...DEFAULT_FILTERS, toolGroups: { ...allGroups(false), bash: true } }), [0, 1, 2, 3, 7, 8, 9])
})

check('tool groups do not affect non-tool turns', () => {
  const noGroups = { ...DEFAULT_FILTERS, toolGroups: allGroups(false) }
  assert.deepEqual(visible(noGroups), [0, 1, 2, 7, 8, 9])
})

check('a group absent from the map counts as enabled', () => {
  assert.deepEqual(visible({ ...DEFAULT_FILTERS, toolGroups: {} }), [0, 1, 2, 3, 4, 5, 7, 8, 9])
})

/* ── semantic tags narrow everything ─────────────────────────────────────────── */

check('no tag checked keeps every conversation turn', () => {
  assert.deepEqual(visible(DEFAULT_FILTERS), [0, 1, 2, 3, 4, 5, 7, 8, 9])
})

check('retries narrows to retry-annotated turns', () => {
  assert.deepEqual(visible(withTags({ retries: true })), [3])
})

check('re-edit narrows to revert-annotated turns', () => {
  assert.deepEqual(visible(withTags({ revert: true })), [4])
})

check('errors still matches the turn-level flag it always did', () => {
  assert.deepEqual(visible(withTags({ errors: true })), [5])
})

check('two tags checked are a union, not an intersection', () => {
  assert.deepEqual(visible(withTags({ retries: true, revert: true })), [3, 4])
})

/* ── checkpoint scoping ──────────────────────────────────────────────────────── */

check('a checkpoint anchor scopes to a prefix', () => {
  const seen = TURNS.filter((t) => matchesFilters(t, DEFAULT_FILTERS, { annotationsByTurn: ANNOTATIONS, checkpointTurn: 3 }))
  assert.deepEqual(seen.map((t) => t.index), [0, 1, 2, 3])
})

/* ── the umbrella and its children are one decision ──────────────────────────── */

const counts = { edits: 1, bash: 1, read: 1, search: 0, fetch: 0, tasks: 0, other: 0 }

check('unchecking the umbrella unchecks every child', () => {
  const next = setToolCalls(DEFAULT_FILTERS, false)
  assert.equal(next.categories.toolcalls, false)
  for (const id of TOOL_GROUPS) assert.equal(next.toolGroups[id], false, `${id} should be off`)
})

check('re-checking the umbrella re-checks every child', () => {
  const next = setToolCalls(setToolCalls(DEFAULT_FILTERS, false), true)
  assert.equal(next.categories.toolcalls, true)
  for (const id of TOOL_GROUPS) assert.equal(next.toolGroups[id], true, `${id} should be on`)
})

check('unchecking the last live group turns the umbrella off', () => {
  let f = DEFAULT_FILTERS
  for (const id of ['edits', 'bash', 'read']) f = toggleToolGroup(f, id, counts)
  assert.equal(f.categories.toolcalls, false)
})

check('re-checking any group turns the umbrella back on', () => {
  let f = setToolCalls(DEFAULT_FILTERS, false)
  f = toggleToolGroup(f, 'bash', counts)
  assert.equal(f.categories.toolcalls, true)
  assert.equal(f.toolGroups.bash, true)
})

check('a click under a legacy unchecked umbrella enables that one group only', () => {
  // Filter state persisted before the cascade existed: umbrella off over an
  // all-true map. The rail shows every child unchecked; the user's click on
  // `bash` must yield bash alone, not the other six.
  const legacy = { ...DEFAULT_FILTERS, categories: { ...DEFAULT_FILTERS.categories, toolcalls: false }, toolGroups: allGroups(true) }
  const next = toggleToolGroup(legacy, 'bash', counts)
  assert.equal(next.categories.toolcalls, true)
  assert.deepEqual(next.toolGroups, { ...allGroups(false), bash: true })
})

check('a partial selection reports mixed', () => {
  assert.equal(toolGroupsState(allGroups(true), counts), true)
  assert.equal(toolGroupsState(allGroups(false), counts), false)
  assert.equal(toolGroupsState({ ...allGroups(true), bash: false }, counts), 'mixed')
})

check('groups with zero matches never hold the umbrella in mixed', () => {
  // search/fetch/tasks/other are disabled in the rail; if they counted, a user
  // could never resolve the tri-state.
  const onlyLiveOn = { ...allGroups(false), edits: true, bash: true, read: true }
  assert.equal(toolGroupsState(onlyLiveOn, counts), true)
})

check('cascade writes every group, including ones with no matches', () => {
  assert.deepEqual(cascadeToolGroups(true), allGroups(true))
  assert.deepEqual(cascadeToolGroups(false), allGroups(false))
})

/* ── the rail and the trace agree ────────────────────────────────────────────── */

check('umbrella off hides exactly the tool-only turns its badge counted', () => {
  // Reveal the system turn first so the only thing this case removes is tool calls.
  const off = setToolCalls(withCategories({ system: true }), false)
  const hidden = TURNS.filter((t) => !matchesFilters(t, off, { annotationsByTurn: ANNOTATIONS }))
  const toolOnly = TURNS.filter((t) => kindsOf(t).length === 1 && kindsOf(t)[0] === 'toolcalls')
  assert.equal(hidden.length, toolOnly.length)
  assert.equal(categoryCounts(TURNS).toolcalls, toolOnly.length + 2) // + the two text+tool turns
})

/* ── the versioned filter-intent contract ────────────────────────────────────── */

const INTENT_FIXTURE = 'scripts/testdata/filter-intent.yaml'
const INTENT_MANIFEST = 'scripts/testdata/filter-intent.manifest.yaml'
const intentFixture = loadStrictYaml(INTENT_FIXTURE)
const intentManifest = loadStrictYaml(INTENT_MANIFEST)

assertExactNames(intentFixture.cases.map((row) => row.name), intentManifest.requiredCaseNames, `${INTENT_FIXTURE} cases`)
assertExactNames(intentFixture.encodeCases.map((row) => row.name), intentManifest.requiredEncodeCaseNames, `${INTENT_FIXTURE} encode cases`)

/* The base has the entries VISIBLE: that is what makes "absent" observable. If absence
   inherited the base instead of following the default, these cases would fail. */
const VISIBLE_BASE = { ...DEFAULT_FILTERS, categories: { ...DEFAULT_FILTERS.categories, system: true } }

for (const row of intentFixture.cases) {
  check(`intent: ${row.name}`, () => {
    assert.deepEqual(normalizeFilterIntent(row.stored), row.normalized)
    const applied = applyFilterIntent(VISIBLE_BASE, row.stored)
    assert.equal(applied.categories.system, row.system)
    // nothing but the system category moves, and stored state never supplies a checkpoint
    assert.deepEqual(applied.categories.prompts, VISIBLE_BASE.categories.prompts)
    assert.deepEqual(applied.views, VISIBLE_BASE.views)
    assert.equal(applied.checkpoint, VISIBLE_BASE.checkpoint)
  })
}

for (const row of intentFixture.encodeCases) {
  check(`intent encode: ${row.name}`, () => {
    const filters = {
      ...DEFAULT_FILTERS,
      ...(row.categories ? { categories: { ...row.categories } } : {}),
      ...(row.toolGroups ? { toolGroups: { ...row.toolGroups } } : {}),
      ...(row.tags ? { tags: { ...row.tags } } : {}),
      ...(row.views ? { views: { ...row.views } } : {}),
      ...(row.checkpoint ? { checkpoint: row.checkpoint } : {}),
    }
    assert.deepEqual(encodeFilterIntent(filters), row.expected)
  })
}

check('an encoded intent round-trips through the applier', () => {
  for (const categories of [{ system: true }, { system: false }, {}]) {
    const filters = { ...DEFAULT_FILTERS, categories: { ...DEFAULT_FILTERS.categories, ...categories } }
    const applied = applyFilterIntent(DEFAULT_FILTERS, encodeFilterIntent(filters))
    assert.equal(applied.categories.system, filters.categories.system === true, JSON.stringify(categories))
  }
})

check('an explicit hidden toggle is not an active filter', () => {
  assert.equal(filtersActive(DEFAULT_FILTERS), 0)
  assert.equal(filtersActive({ ...DEFAULT_FILTERS, categories: { prompts: true, responses: true, thinking: true, toolcalls: true } }), 0)
  assert.equal(filtersActive({ ...DEFAULT_FILTERS, categories: { ...DEFAULT_FILTERS.categories, system: true } }), 1)
})

if (failures.length) {
  console.error(`transcript-filters: ${failures.length} failing case(s)\n`)
  for (const f of failures) console.error('  ✗ ' + f)
  process.exit(1)
}
console.log('transcript-filters: all cases pass')
