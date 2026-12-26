import { useState } from 'react'
import { PageSize } from '@peasant-labs/schema'
import { closed } from './closed-value.js'
import { ColumnAlign } from './table/column-align.js'
import { TranscriptLibraryTable } from './TranscriptLibraryTable.jsx'
import TranscriptRowTitle from './TranscriptRowTitle.jsx'
import { PublishStateLabel } from './Publish.jsx'
import OverflowList from './OverflowList.jsx'
import ViewMenu, { ViewMenuOne, ViewMenuMany } from './ViewMenu.jsx'

/* the canonical transcript library table, grouped by project with numbered pages.
   classes + tokens come from src/index.css via .storybook/preview.jsx; the theme
   toolbar flips data-theme. the rows are published transcripts across two
   projects, so a group header reads as the project name and a session title keeps
   its own case. */

const GroupBy = Object.freeze({
  Project: closed('project', 'project'),
  None: closed('none', 'nothing'),
})
const GROUP_BY_OPTIONS = [GroupBy.Project, GroupBy.None]
const ColumnId = Object.freeze({
  Transcript: closed('transcript', 'transcript'),
  Provider: closed('provider', 'provider'),
  Turns: closed('turns', 'turns'),
})

const COLUMNS = [
  { id: ColumnId.Transcript, label: 'transcript', align: ColumnAlign.Start, render: (row) => row.title },
  { id: ColumnId.Provider, label: 'provider', align: ColumnAlign.Start, render: (row) => row.provider },
  { id: ColumnId.Turns, label: 'turns', align: ColumnAlign.Decimal, numeric: true, render: (row) => row.turns },
]

const ROWS = [
  { id: 's-01', title: 'refactoring the ledger', provider: 'claude-code', turns: 48, projects: ['peasant-labs'] },
  { id: 's-02', title: 'porting tokens to css vars', provider: 'gemini-cli', turns: 21, projects: ['peasant-labs'] },
  { id: 's-03', title: 'debugging the redaction pass', provider: 'claude-code', turns: 94, projects: ['fairtrade-design-system'] },
  { id: 's-04', title: 'a11y audit of the library', provider: 'gemini-cli', turns: 37, projects: ['fairtrade-design-system'] },
]

const LABELS = new Map([
  ['project:peasant-labs', 'peasant-labs'],
  ['project:fairtrade-design-system', 'fairtrade-design-system'],
])

const PAGE = { index: 2, size: PageSize.P25, total: 120 }

const baseArgs = {
  caption: 'your transcripts',
  rows: ROWS,
  rowKey: (row) => row.id,
  columns: COLUMNS,
  groupBy: GroupBy.Project,
  groupByOptions: GROUP_BY_OPTIONS,
  groupKeys: (row) => row.projects,
  groupLabel: (id) => LABELS.get(id) ?? id,
  nextGroupKeys: null,
  continuedGroupKeys: null,
  page: PAGE,
  viewState: null,
  onViewStateChange: () => {},
  onPageChange: () => {},
  onPageSizeChange: () => {},
}

/* The controlled saved view a host composes: `groupBy` from the URL and
   `visibleColumns` and `collapsed` from the device. The story plays the host and
   keeps the three parts in local state, so the pickers and group toggles report
   their changes back the way a real page would. The host clears `collapsed` when
   the grouping changes, because the ids belong to the old grouping. */
function SavedViewExample({ initialCollapsed = [], ...args }) {
  const [view, setView] = useState({
    groupBy: GroupBy.Project,
    visibleColumns: [ColumnId.Transcript, ColumnId.Provider, ColumnId.Turns],
    collapsed: initialCollapsed,
  })
  return (
    <TranscriptLibraryTable
      {...args}
      groupBy={view.groupBy}
      groupKeys={(row) => (view.groupBy.wire === GroupBy.None.wire ? [] : row.projects)}
      viewState={view}
      onViewStateChange={(next) => setView((current) => (
        next.groupBy.wire === current.groupBy.wire ? next : { ...next, collapsed: [] }
      ))}
    />
  )
}

const meta = {
  title: 'components/TranscriptLibraryTable',
  component: TranscriptLibraryTable,
  tags: ['autodocs'],
  args: baseArgs,
  argTypes: {
    caption: { control: 'text' },
    page: { control: 'object' },
    rows: { control: 'object' },
    nextGroupKeys: { control: 'object' },
    continuedGroupKeys: { control: 'object' },
  },
}
export default meta

/** page two opens inside the first project: one compact continuation row, then its sessions. */
export const ContinuingGroupPageTwo = {
  args: { continuedGroupKeys: ['peasant-labs'] },
}

/** a project that starts on this page keeps the full header. */
export const FullHeaderOnPage = {
  args: { continuedGroupKeys: null },
}

/** a project with rows on the next page is marked in text at the end of its block. */
export const ContinuesOnNextPage = {
  args: { nextGroupKeys: ['fairtrade-design-system'] },
}

/** a project that ends exactly at the page boundary is not marked. */
export const ExactPageBoundary = {
  args: { nextGroupKeys: ['another-project'] },
}

/** page one: no previous page is known, so every group keeps its full header. */
export const FirstPage = {
  args: { page: { ...PAGE, index: 1 }, continuedGroupKeys: null },
}

/** a complete list passes page={null}: every row renders and the pager is absent. */
export const CompleteList = {
  args: { page: null },
}

/** the controlled saved view: the group-by and column pickers with every group open. */
export const SavedView = {
  render: (args) => <SavedViewExample {...args} />,
  args: { page: { ...PAGE, index: 1 }, continuedGroupKeys: null },
}

/** a saved view that names every group in `collapsed` renders them all closed, each toggle announcing collapsed. */
export const SavedViewCollapsed = {
  render: (args) => <SavedViewExample {...args} />,
  args: { page: { ...PAGE, index: 1 }, continuedGroupKeys: null, initialCollapsed: ['project:peasant-labs', 'project:fairtrade-design-system'] },
}

/* enough columns that their picker is taller than a short window */
const MANY_COLUMNS = [
  ...COLUMNS,
  ...['project', 'model', 'branch', 'commit', 'files', 'tokens', 'duration', 'labels', 'visibility', 'started', 'last active'].map((label) => ({
    id: closed(label, label), label, align: ColumnAlign.Start, render: () => '-',
  })),
]

/** the pickers with fourteen columns to choose from: an open panel stays inside the window, and scrolls when it is taller. */
export const ManyColumns = {
  render: (args) => <SavedViewExample {...args} />,
  args: { columns: MANY_COLUMNS, page: { ...PAGE, index: 1 }, continuedGroupKeys: null },
}

/** an empty page keeps the caption and the table semantics. */
export const Empty = {
  args: { rows: [], page: { index: 1, size: PageSize.P25, total: 0 } },
}

/** below 880px the pager wraps under the grouping status instead of crowding it. */
export const Narrow = {
  parameters: { viewport: { defaultViewport: 'mobile1' } },
}

/* ---- one line per row, with the view menu a host draws beside its search ---- */
const LineColumn = Object.freeze({
  Session: closed('session', 'session'),
  Project: closed('project', 'project'),
  Readers: closed('readers', 'who can read'),
  Turns: closed('turns', 'turns'),
  Duration: closed('duration', 'duration'),
  When: closed('when', 'when'),
  Tokens: closed('tokens', 'tokens'),
  Status: closed('status', 'status'),
})
const lineState = (row, state = row.state) => state && <PublishStateLabel state={state} collectives={row.readers.length || undefined} />
const LINE_COLUMNS = [
  { id: LineColumn.Session, label: 'session', align: ColumnAlign.Start, render: (row) => <TranscriptRowTitle harness={row.harness} title={<a href={`#${row.id}`}>{row.title}</a>} status={lineState(row)} /> },
  { id: LineColumn.Project, label: 'project', align: ColumnAlign.Start, render: (row) => <span className="libt-name">{row.project}</span> },
  { id: LineColumn.Readers, label: 'who can read', align: ColumnAlign.Start, render: (row) => <OverflowList items={row.readers} limit={1} label="who can read" noun={['collective', 'collectives']} empty="only you" /> },
  { id: LineColumn.Turns, label: 'turns', align: ColumnAlign.End, numeric: true, unit: (row) => (row.turns === 1 ? 'turn' : 'turns'), render: (row) => row.turns },
  { id: LineColumn.Duration, label: 'duration', align: ColumnAlign.End, numeric: true, unit: (row) => (row.duration === null ? null : ''), render: (row) => row.duration ?? '\u2014' },
  { id: LineColumn.When, label: 'when', align: ColumnAlign.End, numeric: true, render: (row) => row.when },
  { id: LineColumn.Tokens, label: 'tokens', align: ColumnAlign.End, numeric: true, unit: (row) => (row.tokens ? 'tokens' : null), render: (row) => row.tokens ?? '\u2014' },
  { id: LineColumn.Status, label: 'status', align: ColumnAlign.Start, render: (row) => lineState(row, row.state ?? 'not-published') },
]
/* a status in its own column is not said again beside the title */
const LINE_COLUMNS_WITH_STATUS = LINE_COLUMNS.map((column) => (column.id === LineColumn.Session ? { ...column, render: (row) => <TranscriptRowTitle harness={row.harness} title={<a href={`#${row.id}`}>{row.title}</a>} /> } : column))
const LINE_ROWS = [
  { id: 'l-01', harness: 'claude-code', title: 'hello?', state: 'published', project: 'orchard', readers: ['Acme Platform'], turns: 1, duration: null, when: '4h ago', tokens: '1,204' },
  { id: 'l-02', harness: 'claude-code', title: 'what does due() do?', state: 'waits-approval', project: 'orchard', readers: [], turns: 2, duration: 'under 1m', when: '4h ago' },
  { id: 'l-03', harness: 'codex', title: 'Skip watering zones that already got rain, and say why in the daily report', project: 'orchard', readers: ['Acme Platform', 'ML Reading Group'], turns: 17, duration: '14m', when: '8h ago', note: '3 helper threads' },
  { id: 'l-06', harness: 'codex', title: 'Read the rain gauge history', project: 'orchard', readers: [], turns: 6, duration: '2m', when: '8h ago', depth: 1, note: 'teammate rain, irrigation' },
  { id: 'l-04', harness: 'a-harness-from-the-future', title: 'Add a dry run to the scheduler', project: 'Tide-Tables', readers: [], turns: 512, duration: '19h 16m', when: '1d ago', tokens: '78.3k' },
  { id: 'l-05', harness: 'gemini-cli', title: 'Explain how the retry queue decides to give up, and write that down in the operations handbook next to the alert it raises', state: 'new-turns', project: 'Tide-Tables', readers: ['Acme Platform'], turns: 21, duration: '51m', when: '3d ago' },
]
const LINE_PROJECTS = ['orchard', 'Tide-Tables']

function OneLineExample(args) {
  const [groupBy, setGroupBy] = useState(GroupBy.Project)
  const [columns, setColumns] = useState([LineColumn.Turns.wire, LineColumn.Duration.wire, LineColumn.When.wire])
  const [projects, setProjects] = useState(LINE_PROJECTS)
  const [collapsed, setCollapsed] = useState([])
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 'var(--sp-3)' }}>
        <ViewMenu
          alignEnd
          iconOnPhone
          value={projects.length < LINE_PROJECTS.length ? `${projects.length} of ${LINE_PROJECTS.length} projects` : undefined}
        >
          <ViewMenuOne label="group by" value={groupBy.wire} options={GROUP_BY_OPTIONS.map((by) => ({ value: by.wire, label: by.label }))} onChange={(wire) => { setGroupBy(GROUP_BY_OPTIONS.find((by) => by.wire === wire)); setCollapsed([]) }} />
          <ViewMenuMany bulk label="projects" value={projects} options={LINE_PROJECTS.map((name) => ({ value: name, label: name, ownCase: true, count: LINE_ROWS.filter((row) => row.project === name).length }))} onChange={setProjects} />
          <ViewMenuMany label="columns" value={columns} options={LINE_COLUMNS.slice(1).map(({ id }) => ({ value: id.wire, label: id.label }))} onChange={setColumns} />
        </ViewMenu>
      </div>
      <TranscriptLibraryTable
        {...args}
        oneLine
        tools={false}
        rows={LINE_ROWS.filter((row) => projects.includes(row.project))}
        columns={columns.includes(LineColumn.Status.wire) ? LINE_COLUMNS_WITH_STATUS : LINE_COLUMNS}
        rowDepth={(row) => row.depth ?? 0}
        rowMore={(row) => (row.note ? <span className="mono">{row.note}</span> : null)}
        groupBy={groupBy}
        groupByOptions={GROUP_BY_OPTIONS}
        groupKeys={(row) => (groupBy === GroupBy.Project ? [row.project] : [])}
        groupLabel={(id) => id.slice(id.indexOf(':') + 1)}
        viewState={{ groupBy, visibleColumns: LINE_COLUMNS.map(({ id }) => id).filter((id) => id === LineColumn.Session || columns.includes(id.wire)), collapsed }}
        onViewStateChange={(next) => setCollapsed(next.collapsed)}
      />
    </div>
  )
}

/** one line per row: the harness's mark, the title, a state worth saying, then the chosen columns. a narrow table puts the columns under the title. */
export const OneLinePerRow = {
  parameters: { layout: 'padded' },
  render: (args) => <OneLineExample {...args} />,
  args: { page: null },
}
