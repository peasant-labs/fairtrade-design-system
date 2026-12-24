/* A made-up session of 28 prompts: long enough for the overview, the search split and the graphs to
   have something to say. Nothing in it comes from a real transcript. */
import { NoteReader } from '../../ui/transcript/transcript-notes.js'
import { adaptTranscript } from '../../ui/transcript/index.js'
import { transcriptPayload } from './session-rows.js'

const ROUTE = 'src/routes/export.ts'
const REPO = 'src/activity/repository.ts'
const CSV = 'src/activity/csv.ts'
const CURSOR = 'src/activity/cursor.ts'
const SPEC = 'test/export.test.ts'
const CURSOR_SPEC = 'test/cursor.test.ts'
const DOCS = 'docs/export.md'

const read = (file) => ({ tool: 'Read', file, ms: 300 })
const edit = (file, from, to) => ({ tool: 'Edit', file, from, to, ms: 200 })
const write = (file, to) => ({ tool: 'Write', file, to, ms: 200 })
const bash = (command, output = 'done', more = {}) => ({ tool: 'Bash', command, output, ms: 6000, ...more })

/* [phase, seconds the step took, prompt, first reply, tools, closing reply] */
const STEPS = [
  ['planning', 240, 'Build a resumable activity export. Stream CSV in bounded pages, preserve stable ordering, support cancellation, and test resume boundaries. This is a synthetic demonstration project.', 'I will inspect the export path and tests before changing the cursor or streaming behavior.', [read(ROUTE), read(REPO)], 'The route loads every activity into one array before it writes a row.'],
  ['planning', 120, 'Check the current export instructions and document the existing behavior before you edit anything.', 'Reading the export notes and the route together.', [read(DOCS)], 'The docs promise a cursor, but nothing in the route reads one.'],
  ['planning', 130, 'Locate the unbounded query.', 'Searching the repository for the query that has no limit.', [bash('rg "findMany" src', `${REPO}:42: findMany({ where })`)], 'It is `listActivities` in the repository. It takes no page size.'],
  ['planning', 90, 'What ordering do we rely on today?', 'The query orders by the created timestamp only, so two rows with the same timestamp can swap.', [], ''],
  ['planning', 150, 'Propose a cursor that survives duplicate timestamps.', 'A cursor of timestamp and id is stable: the pair is unique, and the index already covers it.', [read(CURSOR)], ''],
  ['planning', 60, 'Good. Keep the cursor opaque to clients.', 'I will encode the pair and never document its shape.', [], ''],
  ['implementation', 260, 'Add a bounded page query to the repository.', 'Adding a page query that takes a cursor and a limit.', [edit(REPO, 'findMany({ where })', 'findMany({ where, take: limit, cursor })')], 'The repository now returns one page and the next cursor.'],
  ['implementation', 200, 'Encode and decode the cursor in its own module.', 'Writing the cursor module with one encoder and one parser.', [write(CURSOR, 'export const encode = (row) => btoa(`${row.at}|${row.id}`)')], 'A malformed cursor is refused with a 400, not ignored.'],
  ['implementation', 230, 'Stream rows instead of building the array.', 'Replacing the array with an async iterator.', [edit(ROUTE, 'const rows = await all()', 'for await (const row of pages(cursor))')], 'The route holds one page in memory at a time.'],
  ['implementation', 180, 'Escape commas, quotes and newlines in the CSV.', 'Moving escaping into one function so every column goes through it.', [write(CSV, 'export const cell = (value) => `"${value.replaceAll(\'"\', \'""\')}"`')], ''],
  ['implementation', 140, 'Respect backpressure.', 'The writer now waits for drain before it asks for the next page.', [edit(ROUTE, 'res.write(line)', 'if (!res.write(line)) await drain(res)')], ''],
  ['implementation', 110, 'Stop querying when the client disconnects.', 'Passing the request signal down to the repository.', [edit(REPO, 'take: limit', 'take: limit, signal')], ''],
  ['implementation', 90, 'Name the file after the date range.', 'Setting the content disposition from the two dates.', [edit(ROUTE, "'export.csv'", 'fileName(range)')], ''],
  ['implementation', 160, 'Send the header row only on the first page.', 'The header depends on the cursor: a resumed export starts mid-file.', [edit(CSV, 'header()', 'cursor ? "" : header()')], ''],
  ['implementation', 100, 'Return the next cursor in a trailer.', 'A trailer keeps the body pure CSV.', [edit(ROUTE, 'res.end()', "res.addTrailers({ 'next-cursor': next }); res.end()")], ''],
  ['implementation', 80, 'Is the page size configurable?', 'It is a constant for now. A bad value would be a way to load the whole table again.', [], ''],
  ['implementation', 210, 'Write the first tests.', 'Covering one page, two pages, and an empty export.', [write(SPEC, "test('exports two pages')")], 'Three cases, all through the route.'],
  ['debugging', 340, 'Run them.', 'Running the focused suite to verify the cursor predicate under page size one.', [bash('pnpm test export', 'expected 4 rows, received 5: row 3 repeats at the cursor', { exit: 1 })], 'The cursor repeats the row it points at. The predicate has to be strictly after it.'],
  ['debugging', 190, 'Fix the predicate.', 'Changing the comparison to strictly after the pair.', [edit(REPO, '>=', '>')], ''],
  ['debugging', 120, 'Again, only the focused tests.', 'Repeating the focused tests after changing only the cursor predicate.', [bash('pnpm test export', '3 passed')], ''],
  ['debugging', 280, 'Run lint and type checking before the integration tests.', '', [bash('pnpm lint && pnpm typecheck', "src/routes/export.ts: 'cursor' is assigned but never used", { exit: 1 })], 'The old cursor variable survived the refactor. I will remove it rather than suppress the lint rule.'],
  ['testing', 150, 'Remove the unused state and keep cursor ownership inside the iterator.', '', [edit(ROUTE, 'let cursor = null\n', '')], 'The route now only parses the incoming cursor and forwards it. It no longer keeps a copy.'],
  ['testing', 170, 'Test duplicate timestamps.', 'Adding a case with three rows on one timestamp.', [write(CURSOR_SPEC, "test('duplicate timestamps')"), bash('pnpm test cursor', '4 passed')], ''],
  ['testing', 130, 'Test a cancelled download.', 'The test aborts after the first page and counts the queries.', [edit(SPEC, "test('exports two pages')", "test('stops when aborted')")], ''],
  ['testing', 90, 'Document the resume contract.', '', [edit(DOCS, 'TODO', 'Pass the next-cursor trailer back to resume.')], 'The docs state the guarantees without exposing the cursor’s internal encoding as a client API.'],
  ['testing', 80, 'Lint once more.', '', [bash('pnpm lint', 'no problems')], ''],
  ['testing', 110, 'What does the change touch?', '', [bash('git diff --stat', '7 files changed, 212 insertions(+), 38 deletions(-)')], 'Seven files, all in the export path and its tests.'],
  ['testing', 160, 'Commit it.', '', [bash('git commit -m "feat: stream the activity export in pages"', '1 file changed')], 'Implemented bounded CSV streaming, opaque resume cursors, stable duplicate-timestamp handling, escaping, backpressure, and cancellation. Fixed the initially failing cursor predicate.'],
]

function buildRows() {
  const rows = []
  const phases = []
  let at = 0
  for (const [phase, seconds, prompt, reply, tools, closing] of STEPS) {
    const from = rows.length
    rows.push({ user: prompt, at })
    rows.push({ assistant: reply, at: at + 10, ...(tools.length ? { tools } : {}) })
    if (closing) rows.push({ assistant: closing, at: at + seconds - 10 })
    at += seconds
    const last = phases[phases.length - 1]
    if (last?.id === phase) { last.to = rows.length - 1; last.turnCount = last.to - last.from + 1 } else phases.push({ id: phase, label: phase, icon: phase, from, to: rows.length - 1, turnCount: rows.length - from })
  }
  return { rows, phases, minutes: Math.round(at / 60) }
}

const { rows, phases, minutes } = buildRows()
export const longSessionPayload = transcriptPayload(rows, {
  id: 'demo-activity-export', project: 'activity-export-demo', model: 'anthropic/claude-sonnet-4',
  durationMins: minutes, totalTokens: 77300, tokensIn: 61200, tokensOut: 16100, conversationTurnCount: rows.length, inputSubmissionCount: STEPS.length,
})
const cooked = adaptTranscript(longSessionPayload)
/** The cooked session, with the demo's own phase names in place of the detected ones. */
export const longSessionViewModel = { ...cooked, session: { ...cooked.session, title: 'Build a resumable activity export' }, analytics: { ...cooked.analytics, phases } }

/* Two notes on the demo session, kept in the page only. */
export const longSessionNotes = [
  { id: 'note-root-cause', turnIndex: 42, endTurnIndex: 43, text: 'Root cause: the cursor compared only `occurred_at`, so rows with equal timestamps came back twice.\n\n- fixed in [#19](<#turn-44>)\n- the page-size-one test is what caught it', reader: NoteReader.OnlyYou, mine: true, createdAt: '2026-12-08T10:12:00Z' },
  { id: 'note-lint', turnIndex: 48, endTurnIndex: 50, text: 'Lint caught the stale cursor copy the refactor left behind. Same tie as [#18a](<#turn-42>).', reader: NoteReader.Readers, mine: true, createdAt: '2026-12-08T10:20:00Z' },
]
