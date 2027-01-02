import { useState } from 'react'
import { expect, userEvent, within } from 'storybook/test'
import SelectionTree from './SelectionTree.jsx'
import { SelectionNodeKind, SelectionNodeState } from './selection-tree-values.js'
import { frame } from './story-frame.jsx'

const kind = (member) => member.wire
const state = (member) => member.wire
/** @type {Readonly<{Selection: 'selection-ids', Preview: 'preview-id'}>} */
const StoryTestId = Object.freeze({ Selection: 'selection-ids', Preview: 'preview-id' })

const FOREST = [
  { id: 'project-a', parentId: '', kind: kind(SelectionNodeKind.Project), state: state(SelectionNodeState.Some), label: 'IngestPipeline', childCount: 1 },
  { id: 'group-a', parentId: 'project-a', kind: kind(SelectionNodeKind.Group), state: state(SelectionNodeState.None), label: 'local clone', childCount: 1 },
  { id: 'branch-a', parentId: 'group-a', kind: kind(SelectionNodeKind.Branch), state: state(SelectionNodeState.All), label: 'main', childCount: 1284 },
  { id: 'session-a', parentId: 'branch-a', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.All), label: 'Parse raw events', harness: 'claude' },
  { id: 'session-locked', parentId: 'branch-a', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.None), label: 'Ambiguous branch', locked: true },
]

const KEYBOARD_NODES = [
  { id: 'project-ingest', parentId: '', kind: kind(SelectionNodeKind.Project), state: state(SelectionNodeState.Some), label: 'IngestPipeline', childCount: 2 },
  { id: 'group-clone', parentId: 'project-ingest', kind: kind(SelectionNodeKind.Group), state: state(SelectionNodeState.None), label: 'local clone' },
  { id: 'branch-main', parentId: 'group-clone', kind: kind(SelectionNodeKind.Branch), state: state(SelectionNodeState.All), label: 'main' },
  { id: 'session-parse', parentId: 'branch-main', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.None), label: 'Parse raw events', harness: 'claude' },
  { id: 'session-locked', parentId: 'branch-main', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.All), label: 'Ambiguous branch', locked: true },
]

const meta = {
  title: 'in use/SelectionTree',
  component: SelectionTree,
  tags: ['autodocs'],
  decorators: frame('wide'),
  args: {
    ariaLabel: 'sessions',
    nodes: FOREST,
  },
}
export default meta

/**
 * Visual reference: four kinds, three states, a locked row, a host child count,
 * and a label that keeps its case. The host supplies state. The tree does not roll it up.
 */
export const Forest = {
  render: (args) => <RecordingTree {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    expect(canvas.getByText(FOREST[0].label)).toBeInTheDocument()
    expect(canvas.getByText(FOREST[1].label)).toBeInTheDocument()
    expect(canvas.getByText(FOREST[2].label)).toBeInTheDocument()
    expect(canvas.getByText(FOREST[3].label)).toBeInTheDocument()
    expect([...canvasElement.querySelectorAll('.st-kind')].map((node) => node.textContent))
      .toEqual(['project', 'group', 'branch', 'session', 'session'])
    expect(canvas.getByText(StoryCopy.FormattedCount)).toBeInTheDocument()
    expect(canvas.getByText(StoryCopy.Locked)).toBeInTheDocument()

    const project = canvas.getByRole('checkbox', { name: FOREST[0].label })
    expect(project).toHaveAttribute('aria-checked', 'mixed')
    const clear = canvas.getByRole('checkbox', { name: FOREST[1].label })
    expect(clear).toHaveAttribute('aria-checked', 'false')
    const full = canvas.getByRole('checkbox', { name: FOREST[2].label })
    expect(full).toHaveAttribute('aria-checked', 'true')
    const locked = canvas.getByRole('checkbox', { name: StoryCopy.LockedName })
    expect(locked).toBeDisabled()
    expect(locked).toHaveAttribute('aria-checked', 'false')
  },
}

/**
 * One session checkbox. Space selects it. The story updates that row's host
 * state from the reported ids; the component does not roll the project up.
 */
export const KeyboardToggle = {
  render: () => <KeyboardForest />,
}

/* the preview contract: with `onPreview` a row has three controls and each does one thing. the
   caret folds, the checkbox selects, and the title previews. a title click never changes the
   selection, a checkbox click never previews, and the previewed row is marked on its title
   (`aria-pressed`) and on the row (the amber selection inset over a quiet fill), not by colour
   alone. the long title wraps and its row carries no count; every other row keeps its count.
   both themes are captured from this story by scripts/sbshot.mjs, and on a coarse pointer the
   title and the checkbox hit rise to --target-comfortable with the rest of the controls. */
const PREVIEW_FOREST = [
  { id: 'project-pipeline', parentId: '', kind: kind(SelectionNodeKind.Project), state: state(SelectionNodeState.Some), label: 'IngestPipeline', childCount: 2 },
  { id: 'branch-main', parentId: 'project-pipeline', kind: kind(SelectionNodeKind.Branch), state: state(SelectionNodeState.Some), label: 'main', childCount: 2 },
  { id: 'session-scan', parentId: 'branch-main', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.All), label: 'Parse raw events', harness: 'claude' },
  { id: 'session-long', parentId: 'branch-main', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.None), label: 'Explain why the daemon ignores the config file when it starts before the first scan' },
  { id: 'branch-feat', parentId: 'project-pipeline', kind: kind(SelectionNodeKind.Branch), state: state(SelectionNodeState.None), label: 'feat/kickstart', childCount: 1 },
  { id: 'session-stops', parentId: 'branch-feat', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.None), label: 'Draft the stops' },
]
const LONG_TITLE = PREVIEW_FOREST[3].label
const StoryCopy = Object.freeze({
  FormattedCount: '1,284',
  Locked: 'locked',
  LockedName: `${FOREST[4].label}, locked`,
  PreviewButton: /^preview /,
  HideMain: `hide ${PREVIEW_FOREST[1].label}`,
})

export const Preview = {
  render: () => <PreviewForest />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    expect(canvas.getAllByRole('button', { name: StoryCopy.PreviewButton })).toHaveLength(PREVIEW_FOREST.length)

    const title = canvas.getByRole('button', { name: `preview ${LONG_TITLE}` })
    await userEvent.click(title)
    expect(title).toHaveAttribute('aria-pressed', 'true')
    expect(canvas.getByTestId(StoryTestId.Preview)).toHaveTextContent(/^previewed: session-long$/)
    expect(canvas.getByTestId(StoryTestId.Selection)).toHaveTextContent(/^selected: session-scan$/)

    const checkbox = canvas.getByRole('checkbox', { name: LONG_TITLE })
    await userEvent.click(checkbox)
    expect(canvas.getByTestId(StoryTestId.Selection)).toHaveTextContent(/^selected: session-scan, session-long$/)
    expect(canvas.getByTestId(StoryTestId.Preview)).toHaveTextContent(/^previewed: session-long$/)

    // the caret folds: a folded row mounts no children, so its rows leave the page and the tree.
    await userEvent.click(canvas.getByRole('button', { name: StoryCopy.HideMain }))
    expect(canvas.queryByRole('checkbox', { name: LONG_TITLE })).not.toBeInTheDocument()
    expect(canvas.getByTestId(StoryTestId.Selection)).toHaveTextContent(/^selected: session-scan, session-long$/)
  },
}

function PreviewForest() {
  const [ids, setIds] = useState(['session-scan'])
  const [previewId, setPreviewId] = useState(null)
  return (
    <div style={{ display: 'grid', gap: 'var(--sp-2)' }}>
      <SelectionTree
        ariaLabel="sessions to import"
        nodes={PREVIEW_FOREST}
        value={ids}
        onSelectionChange={setIds}
        onPreview={setPreviewId}
        previewId={previewId}
      />
      <output data-testid={StoryTestId.Selection}>selected: {ids.join(', ')}</output>
      <output data-testid={StoryTestId.Preview}>previewed: {previewId ?? 'none'}</output>
    </div>
  )
}

function RecordingTree({ nodes, ...props }) {
  const [ids, setIds] = useState(['session-a'])
  return (
    <div>
      <SelectionTree
        {...props}
        nodes={nodes}
        value={ids}
        onSelectionChange={setIds}
      />
      <output data-testid={StoryTestId.Selection}>{ids.join(',')}</output>
    </div>
  )
}

function KeyboardForest() {
  const [nodes, setNodes] = useState(KEYBOARD_NODES)
  const [value, setValue] = useState(['session-locked'])
  return (
    <SelectionTree
      ariaLabel="sessions"
      nodes={nodes}
      value={value}
      onSelectionChange={(ids) => {
        setValue(ids)
        const selected = new Set(ids)
        setNodes((current) => current.map((node) => (
          node.kind === SelectionNodeKind.Session.wire
            ? { ...node, state: selected.has(node.id) ? SelectionNodeState.All.wire : SelectionNodeState.None.wire }
            : node
        )))
      }}
    />
  )
}

const FOLDED_NODES = [
  { id: 'project-ledger', kind: kind(SelectionNodeKind.Project), state: state(SelectionNodeState.All), label: 'ledger', facts: '2 Git branches, 24 sessions' },
  { id: 'session-round', parentId: 'project-ledger', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.All), label: 'Fix the ledger rounding', harness: 'claude', facts: '2 hours ago' },
  { id: 'project-site', kind: kind(SelectionNodeKind.Project), state: state(SelectionNodeState.None), label: 'marketing-site', facts: '1 Git branch, 2 sessions' },
  { id: 'session-footer', parentId: 'project-site', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.None), label: 'Try a darker footer', harness: 'codex', facts: 'yesterday' },
]
const FoldLabel = Object.freeze({ Expand: 'expand all', Collapse: 'collapse all' })
const PROJECT_IDS = ['project-ledger', 'project-site']

function FoldingTree() {
  const [collapsedIds, setCollapsedIds] = useState(/** @type {readonly string[]} */ ([]))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
      <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCollapsedIds([])}>{FoldLabel.Expand}</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCollapsedIds(PROJECT_IDS)}>{FoldLabel.Collapse}</button>
      </div>
      <SelectionTree ariaLabel="sessions" nodes={FOLDED_NODES} value={['session-round']} collapsedIds={collapsedIds} onCollapsedChange={setCollapsedIds} />
    </div>
  )
}

/** The host folds every row at once and says each row's facts in its own words. */
export const HostFolding = {
  render: () => <FoldingTree />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByText(FoldLabel.Collapse))
    await expect(canvas.queryByText(FOLDED_NODES[1].label)).toBeNull()
    await userEvent.click(canvas.getByText(FoldLabel.Expand))
    await expect(canvas.getByText(FOLDED_NODES[1].label)).toBeVisible()
  },
}

/* the import list: sessions of several agents. each has its mark alone, in one column, and its name in
   a tooltip, on hover and while the row's title has the focus. an agent without a mark
   has its first letter in a square; the tooltip tells two with the same letter apart. */
const session = (id, label, harness, facts) => ({ id, parentId: 'project-orchard', kind: kind(SelectionNodeKind.Session), state: state(SelectionNodeState.None), label, harness, facts })
const AGENT_NODES = [
  { id: 'project-orchard', kind: kind(SelectionNodeKind.Project), state: state(SelectionNodeState.None), label: 'orchard-map', facts: '2 Git branches, 8 sessions' },
  session('session-rows', 'Plan the rows for the new apple trees', 'claude-code', '2 hours ago'),
  session('session-map', 'Draw the map from the survey points', 'codex', 'yesterday'),
  session('session-water', 'Work out why the watering plan skips the last row when the north gate is closed', 'cursor', '3 days ago'),
  session('session-names', 'Name every tree after its row', 'aider', '5 days ago'),
  session('session-count', 'Count the trees on the east slope', 'amp', '6 days ago'),
  session('session-frost', 'Add the frost dates', 'gemini-cli', 'last week'),
  session('session-print', 'Print the map on one page', 'opencode', 'last week'),
  session('session-float', 'Let the labels float above the trees', 'antigravity', 'last month'),
]
function ImportTree() {
  const [ids, setIds] = useState(/** @type {readonly string[]} */ ([]))
  const [previewId, setPreviewId] = useState(/** @type {string | null} */ (null))
  const nodes = AGENT_NODES.map((node) => (ids.includes(node.id) ? { ...node, state: state(SelectionNodeState.All) } : node))
  return <SelectionTree ariaLabel="sessions to import" harnessIcons nodes={nodes} value={ids} onSelectionChange={setIds} onPreview={setPreviewId} previewId={previewId} />
}
export const AgentIcons = {
  name: 'agents as icons',
  parameters: { layout: 'padded' },
  render: () => <ImportTree />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const [mark] = canvas.getAllByRole('img')
    await userEvent.click(mark)
    await userEvent.unhover(mark)
    await expect(canvasElement.querySelectorAll('input:checked')).toHaveLength(0)
    const title = canvas.getByRole('button', { name: `preview ${AGENT_NODES[1].label}` })
    await userEvent.click(title)
    title.blur()
    title.focus()
    await expect(canvas.getByRole('tooltip')).toBeVisible()
  },
}
