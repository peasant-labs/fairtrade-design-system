#!/usr/bin/env node
/* What the viewer works out from a transcript: the prompts and what each led to, the ending, the
   files and commands (insight.js), and the search results (search-results.js). It cooks each
   fixture session through the real adapter.
   Cases: scripts/testdata/transcript-insight.yaml (+ .manifest.yaml).
   Run: pnpm test:transcript-insight; mutations: pnpm test:transcript-insight:mutations. */
import { loadFixturePair, withMountedSource, createReport } from './mounted-parts.mjs'
import { transcriptPayload } from '../src/mockups/inuse/session-rows.js'

const FIXTURE = 'scripts/testdata/transcript-insight.yaml'
const MANIFEST = 'scripts/testdata/transcript-insight.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { insights: 'requiredInsightNames', strips: 'requiredStripNames', commandNames: 'requiredCommandNames', searches: 'requiredSearchNames', snippets: 'requiredSnippetNames' })
const report = createReport('transcript insight')
const same = (label, actual, expected) => report.check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)

await withMountedSource(async ({ load }) => {
  const { adaptTranscript } = await load('/src/ui/transcript/adapter.js')
  const insight = await load('/src/ui/transcript/insight.js')
  const search = await load('/src/ui/transcript/search-results.js')
  const viewModel = (name) => {
    const { phases, turns } = fixture.sessions[name]
    const cooked = adaptTranscript(transcriptPayload(turns))
    return { ...cooked, analytics: { ...cooked.analytics, phases } }
  }

  for (const row of fixture.insights) {
    const result = insight.sessionInsight(viewModel(row.session))
    same(`${row.name}: steps`, result.steps.map((step) => ({ label: step.label, turn: step.turn, turns: step.turns.length, failed: step.failed, edits: step.edits, phase: step.phase })), row.steps)
    same(`${row.name}: groups`, result.groups.map((group) => `${group.label} ${group.steps.length}`), row.groups)
    same(`${row.name}: counts`, result.counts, row.counts)
    same(`${row.name}: files`, result.files.map((file) => `${file.leaf} ${file.edits}`), row.files)
    same(`${row.name}: commands`, result.commands.map((command) => `${command.name} ${command.runs}`), row.commands)
    same(`${row.name}: command failures`, Object.fromEntries(result.commands.filter((command) => command.failedIn.length).map((command) => [command.name, command.failedIn.map((step) => step.label)])), row.commandFailures)
    same(`${row.name}: ending`, result.ending && { turn: result.ending.turn, text: result.ending.text }, row.ending)
  }

  for (const row of fixture.strips) {
    const groups = insight.stripCells(insight.sessionInsight(viewModel(row.session)).groups, row.limit)
    same(row.name, groups.map((group) => ({ label: group.label, range: group.range, cells: group.cells.map((cell) => `${cell.range} ${cell.failed}`) })), row.groups)
  }

  for (const row of fixture.commandNames) same(row.name, insight.commandName(row.command), row.is)

  for (const row of fixture.searches) {
    const { turns } = viewModel(row.session)
    const all = search.searchMatches({ query: row.query, turns })
    same(`${row.name}: kinds`, Object.fromEntries([...search.matchCounts(all)].map(([kind, count]) => [kind.wire, count])), row.kinds)
    const kind = search.SEARCH_KINDS.find((entry) => entry.wire === row.kind)
    const results = search.searchResults(search.matchesOfKind(all, kind), turns)
    same(`${row.name}: results`, results.map((result) => `${result.turn.index}:${result.call ? 'tool' : result.where} ${result.count}`), row.results)
    same(`${row.name}: snippets`, results.map((result) => search.searchSnippet(result.source, row.query).map((part) => (part.hit ? `[${part.text}]` : part.text)).join('')), row.snippets)
  }

  const many = ({ start = '', text = '', times = 0, end = '' } = {}) => start + text.repeat(times) + end
  for (const row of fixture.snippets) {
    const source = many(row.before) + row.text + many(row.after)
    same(row.name, search.searchSnippet(source, row.query).map((part) => (part.hit ? `[${part.text}]` : part.text)).join(''), row.is)
  }
})

report.finish('the steps, the ending, the files, the commands and the search results.')
