import ChangeDetail from './ChangeDetail.jsx'

/* One change's page as a host mounts it: it fills the window, so the window's width is the page's. */
export default {
  title: 'in use/ChangeDetail',
  component: ChangeDetail,
  parameters: { layout: 'fullscreen' },
  render: (args) => <div style={{ height: '100vh', display: 'grid' }}><ChangeDetail {...args} /></div>,
}

const NOW = 1766404800000
const hoursAgo = (hours) => NOW - hours * 3_600_000

const LINKED = [
  { sessionId: 'sess-rain', title: 'Skip watering zones that already got rain, and say why in the daily report', harness: 'claude-code', startMs: hoursAgo(8), binding: 'bound', tasks: [] },
  { sessionId: 'sess-dry', title: 'Add a dry run to the scheduler', harness: 'codex', startMs: hoursAgo(25), binding: 'bound', tasks: [] },
]
const POSSIBLE = [
  { sessionId: 'sess-export', title: 'Find out why the export takes four minutes', harness: 'claude-code', startMs: hoursAgo(4), binding: 'candidate', tasks: [] },
  { sessionId: 'sess-station', title: 'Look at every reading of the garden station and tell me how a missing day is recorded', harness: 'claude-code', startMs: hoursAgo(9), binding: 'candidate', tasks: [] },
  { sessionId: 'sess-zones', title: 'Find out why the north zone waters twice', harness: 'codex', startMs: hoursAgo(24 * 30), binding: 'candidate', tasks: [] },
]

/** @type {import('./types.js').ChangeDetailPayload} */
const change = {
  branch: 'feat/skip-after-rain',
  baseRef: 'a3f9c1',
  defaultBranch: 'main',
  files: [
    { path: 'scheduler/cli.py', status: 'A', linesAdded: 3, linesRemoved: 0 },
    { path: 'scheduler/report.py', status: 'M', linesAdded: 12, linesRemoved: 4 },
    { path: 'scheduler/weather.py', status: 'M', linesAdded: 31, linesRemoved: 2 },
    { path: 'tests/test_rain.py', status: 'A', linesAdded: 48, linesRemoved: 0 },
    { path: 'scheduler/legacy_rain.py', status: 'D', linesAdded: 0, linesRemoved: 26 },
  ],
  slice: { nodes: [], structureEdges: [], activityEdges: [] },
  newEdges: [],
  removedEdges: [],
  newNodes: [],
  removedNodes: [],
  violations: [],
  work: [...LINKED, ...POSSIBLE],
  unrecordedCommits: [],
  unusual: [],
  frictions: [],
  filesChanged: 5,
  linesAdded: 94,
  linesRemoved: 32,
  outputTokens: 12400,
  costUsd: 4.81,
}

const part = (file, rest) => ({ branch: change.branch, file, oldPath: null, status: 'M', binary: false, truncated: false, hunks: [], ...rest })
const CLI_PART = {
  oldStart: 0, oldLines: 0, newStart: 1, newLines: 3, sessionId: 'sess-dry', sessionTitle: 'Add a dry run to the scheduler',
  lines: [
    { kind: 'add', text: 'def main():' },
    { kind: 'add', text: '    rain = {day: rainfall(station, day) for day in last_days(today, 3)}' },
    { kind: 'add', text: '    decisions = plan(zones, runs, today, rain)' },
  ],
}
const REPORT_PARTS = [
  {
    oldStart: 14, oldLines: 3, newStart: 14, newLines: 4, sessionId: 'sess-rain', sessionTitle: 'Skip watering zones that already got rain, and say why in the daily report',
    lines: [
      { kind: 'context', text: 'def line(decision):' },
      { kind: 'del', text: '    return decision.zone' },
      { kind: 'add', text: '    why = decision.reason or "due"' },
      { kind: 'add', text: '    return f"{decision.zone}: {why}"' },
      { kind: 'context', text: '' },
    ],
  },
  { oldStart: 40, oldLines: 2, newStart: 41, newLines: 1, lines: [{ kind: 'context', text: 'def write(lines):' }, { kind: 'del', text: '    print(lines)' }] },
]
const DIFFS = {
  'scheduler/cli.py': part('scheduler/cli.py', { status: 'A', hunks: [CLI_PART] }),
  'scheduler/report.py': part('scheduler/report.py', { hunks: REPORT_PARTS }),
  'scheduler/large.py': part('scheduler/large.py', { hunks: [CLI_PART], truncated: true }),
  'docs/garden.png': part('docs/garden.png', { binary: true }),
  'scheduler/broken.py': part('scheduler/broken.py', { error: 'this diff could not be read.' }),
  'scheduler/moved.py': part('scheduler/moved.py', { status: 'R' }),
}

const page = { payload: change, nowMs: NOW, backHref: '#changes', getDiff: (file) => DIFFS[file.path] ?? null, onOpenSession: () => {}, onShare: () => {}, onOpenMap: () => {}, onCopyRecap: () => {}, onCopyDiffCommand: () => {} }

export const Default = { args: page }

/** A file opens in place, with the session that wrote each part. */
export const FileOpen = { args: { ...page, initialOpenFiles: { 'scheduler/cli.py': true, 'scheduler/report.py': true } } }

/** No session is proven to be behind the change. */
export const PossibleSessionsOnly = { args: { ...page, payload: { ...change, work: POSSIBLE, outputTokens: 0, costUsd: null } } }

export const NoSessions = { args: { ...page, payload: { ...change, work: [], outputTokens: 0, costUsd: null } } }

const LONG_FILES = [
  { path: 'internal/ingest/managed_generation_unchanged_settle_with_a_very_long_name.go', status: 'M', linesAdded: 12431, linesRemoved: 9876 },
  { path: 'scheduler/large.py', status: 'M', linesAdded: 4200, linesRemoved: 1 },
  { path: 'docs/garden.png', status: 'A', linesAdded: 0, linesRemoved: 0 },
  { path: 'scheduler/broken.py', status: 'M', linesAdded: 1, linesRemoved: 1 },
  { path: 'scheduler/moved.py', status: 'R', oldPath: 'moved.py', linesAdded: 0, linesRemoved: 0 },
  { path: 'scheduler/slow.py', status: 'M', linesAdded: 2, linesRemoved: 0 },
]

/** Long names, large counts, repeated attempts, a rule break, and every answer a diff can give. */
export const EveryState = {
  args: {
    ...page,
    payload: {
      ...change,
      branch: 'gardener/scheduler-1494--feat--skip-after-rain-and-say-why-on-every-surface',
      files: LONG_FILES,
      filesChanged: LONG_FILES.length,
      frictions: [{ kind: 'retryLoop', label: 'retry loop', file: 'scheduler/weather.py', count: 4, sessions: 2 }],
      violations: [{ kind: 'cycle', from: 'scheduler/report', to: 'scheduler/weather' }],
      work: [...LINKED, ...Array.from({ length: 28 }, (_, index) => ({ ...POSSIBLE[index % 3], sessionId: `possible-${index}` }))],
    },
    initialOpenFiles: Object.fromEntries(LONG_FILES.slice(1).map((file) => [file.path, true])),
  },
}
