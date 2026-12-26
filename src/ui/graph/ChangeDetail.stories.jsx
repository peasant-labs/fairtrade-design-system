import ChangeDetail from './ChangeDetail.jsx'

/* One change's page as a host mounts it: it fills the window, so the window's width is the page's. */
export default {
  title: 'in use/ChangeDetail',
  component: ChangeDetail,
  parameters: { layout: 'fullscreen' },
  render: (args) => <div style={{ height: '100vh', display: 'grid' }}><ChangeDetail {...args} /></div>,
}

/** @type {import('./types.js').ChangeDetailPayload} */
const change = {
  branch: 'feat/skip-after-rain',
  baseRef: 'a3f9c1',
  defaultBranch: 'main',
  files: [
    { path: 'scheduler/report.py', status: 'M', linesAdded: 12, linesRemoved: 4 },
    { path: 'scheduler/weather.py', status: 'M', linesAdded: 31, linesRemoved: 2 },
    { path: 'tests/test_rain.py', status: 'A', linesAdded: 48, linesRemoved: 0 },
  ],
  slice: { nodes: [], structureEdges: [], activityEdges: [] },
  newEdges: [{ from: 'scheduler/report', to: 'scheduler/weather', count: 1 }, { from: 'tests', to: 'scheduler/weather', count: 1 }],
  removedEdges: [{ from: 'scheduler/report', to: 'scheduler/zones', count: 1 }],
  newNodes: [],
  removedNodes: [],
  violations: [],
  work: [
    { sessionId: 'sess-rain', title: 'Skip watering zones that already got rain, and say why in the report', harness: 'claude-code', startMs: 1766361600000, binding: 'bound', tasks: [] },
    { sessionId: 'sess-zones', title: 'Find out why the north zone waters twice', harness: 'codex', startMs: 1766275200000, binding: 'candidate', tasks: [] },
  ],
  unrecordedCommits: [],
  unusual: [],
  frictions: [],
  filesChanged: 3,
  linesAdded: 91,
  linesRemoved: 6,
  outputTokens: 12400,
  costUsd: 4.81,
}

const exits = { onOpenSession: () => {}, onShare: () => {}, onOpenMap: () => {}, onCopyRecap: () => {} }

export const Default = { args: { payload: change, ...exits } }

/** No session is proven to be behind the change, so nobody counted its tokens or its cost. */
export const PossibleSessionsOnly = {
  args: {
    ...exits,
    payload: { ...change, newEdges: [], removedEdges: [], outputTokens: 0, costUsd: undefined, work: change.work.map((session) => ({ ...session, binding: 'candidate' })) },
  },
}
