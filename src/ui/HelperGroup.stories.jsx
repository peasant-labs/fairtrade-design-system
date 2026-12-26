import HelperGroupsDemo from '../mockups/inuse/HelperGroupsDemo.jsx'
import { closed } from './closed-value.js'
import HelperGroup, { HelperGroupListItem, HelperThreadRow } from './HelperGroup.jsx'
import { ColumnAlign } from './table/column-align.js'
import { TranscriptLibraryTable } from './TranscriptLibraryTable.jsx'
import { expect, userEvent, within, waitFor } from 'storybook/test'

export default {
  title: 'lists/helper groups',
  component: HelperGroupsDemo,
  parameters: { layout: 'padded' },
}

export const OwnerRetained = {
  args: { scenario: 'three-independent-counts' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const trigger = canvas.getByRole('button', { name: /2 helper threads/ })
    const label = canvas.getByTestId('helper-group-label')
    const tree = canvasElement.querySelector('.helper-tree')
    const rail = canvasElement.querySelector('.helper-tree-rail')
    await expect(tree).not.toBeNull()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(label).toHaveTextContent('2 helper threads')
    await expect(within(trigger).queryByText('show')).toBeNull()
    // The owner row anchors the collapsed tree: one checkbox, one rail stub.
    await waitFor(() => expect(rail).toHaveAttribute('data-anchor-count', '1'))
    // Members exist only while the control is open.
    await expect(canvas.queryByRole('checkbox', { name: /\(G1\)/ })).toBeNull()
    await userEvent.click(trigger)
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect(within(trigger).queryByText('hide')).toBeNull()
    // The rail traces the owner plus both revealed members, nothing else.
    await waitFor(() => expect(rail).toHaveAttribute('data-anchor-count', '3'))
    await userEvent.click(canvas.getByRole('checkbox', { name: /\(G2\)/ }))
    await expect(canvas.getByText('selected transcripts: G2')).toBeVisible()
    // A member pick never widens up or across; the owner states the mixed
    // rollup (checked is false, the accessible mixed state is set).
    const owner = canvas.getByRole('checkbox', { name: /\(P1\)/ })
    await expect(owner).not.toBeChecked()
    await expect(owner).toHaveAttribute('aria-checked', 'mixed')
    await expect(owner.indeterminate).toBe(true)
    await expect(canvas.getByRole('checkbox', { name: /\(G1\)/ })).not.toBeChecked()
    // Closing the control leaves the selection stated on it, never silent.
    await userEvent.click(trigger)
    await expect(label).toHaveTextContent('2 helper threads, 1 selected')
    await expect(canvas.queryByRole('checkbox', { name: /\(G2\)/ })).toBeNull()
    // The collapsed tree is back to its single owner anchor.
    await waitFor(() => expect(rail).toHaveAttribute('data-anchor-count', '1'))
  },
}
export const HelperOnlySearch = {
  args: { scenario: 'helper-only-search' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const trigger = canvas.getByRole('button', { name: /1 helper thread/ })
    const label = canvas.getByTestId('helper-group-label')
    // Count one singularizes; one member reveals as an ordinary row.
    await expect(label).toHaveTextContent('1 helper thread')
    await expect(label).not.toHaveTextContent('1 helper threads')
    await userEvent.click(trigger)
    await expect(canvas.getByRole('link', { name: 'Review Parser' })).toBeVisible()
    // An ownerless result traces only the member it reveals.
    await waitFor(() => expect(canvasElement.querySelector('.helper-tree-rail')).toHaveAttribute('data-anchor-count', '1'))
  },
}
export const UnknownOwners = { args: { scenario: 'unresolved-independent' } }
export const IdenticalHelpers = { args: { scenario: 'identical-independent-helpers' } }
export const TrunkAppend = { args: { scenario: 'trunk-append' } }
export const TrunkReplacement = { args: { scenario: 'trunk-replacement' } }
export const UnavailableOwner = { args: { scenario: 'unavailable-owner' } }
export const ExpiredQuery = {
  args: { scenario: 'scope-expired' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /1 helper thread/ }))
    await expect(canvas.getByText(/no broader results were loaded/)).toBeVisible()
    await expect(canvasElement.querySelector('.helper-group-members')).toBeNull()
    // Nothing is mounted to trace, so the fail-closed tree paints no connector.
    await waitFor(() => expect(canvasElement.querySelector('.helper-tree-rail')).toHaveAttribute('data-anchor-count', '0'))
  },
}
export const NestedOwner = {
  args: { scenario: 'measured-zero' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /1 helper thread/ }))
    // G1 is an ordinary row that itself owns this group; G2 sits one level in.
    const owner = canvas.getByRole('checkbox', { name: /\(G1\)/ })
    // Both rows state 0 input submissions, so scope the fact to its own row.
    const member = canvasElement.querySelector('[data-thread-id="G2"]')
    await expect(within(member).getByText('0 input submissions')).toBeVisible()
    await waitFor(() => expect(canvasElement.querySelector('.helper-tree-rail')).toHaveAttribute('data-anchor-count', '2'))
    // The owner cascades: ticking G1 selects G1 and the helper member under it.
    await userEvent.click(owner)
    await expect(owner).toBeChecked()
    await expect(owner).not.toHaveAttribute('aria-checked', 'mixed')
    await expect(canvas.getByRole('checkbox', { name: /\(G2\)/ })).toBeChecked()
    await expect(canvas.getByText('selected transcripts: G1, G2')).toBeVisible()
  },
}
export const OwnerCascade = {
  args: { scenario: 'three-independent-counts' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /2 helper threads/ }))
    const owner = canvas.getByRole('checkbox', { name: /\(P1\)/ })
    const g1 = canvas.getByRole('checkbox', { name: /\(G1\)/ })
    const g2 = canvas.getByRole('checkbox', { name: /\(G2\)/ })
    // The repro sequence: with nothing selected, pick a helper, then the owner.
    // The owner press selects the whole tree; the next press RESTORES the manual
    // pick instead of clearing it, so the helper the viewer chose first survives
    // and the owner reads partial.
    await userEvent.click(g1)
    await expect(canvas.getByText('selected transcripts: G1')).toBeVisible()
    await expect(owner).toHaveAttribute('aria-checked', 'mixed')
    await userEvent.click(owner)
    await expect(owner).toBeChecked()
    await expect(g1).toBeChecked()
    await expect(g2).toBeChecked()
    await expect(canvas.getByText('selected transcripts: P1, G1, G2')).toBeVisible()
    await userEvent.click(owner)
    await expect(owner).not.toBeChecked()
    await expect(owner).toHaveAttribute('aria-checked', 'mixed')
    await expect(owner.indeterminate).toBe(true)
    await expect(g1).toBeChecked()
    await expect(g2).not.toBeChecked()
    await expect(canvas.getByText('selected transcripts: G1')).toBeVisible()
    // Check the owner again, then edit a member while the whole tree is in the
    // all-selection. Unticking G2 writes the manual side to all-but-G2, so the
    // owner press after that restores all-but-G2 rather than a bare clear.
    await userEvent.click(owner)
    await expect(g2).toBeChecked()
    await userEvent.click(g2)
    await expect(g2).not.toBeChecked()
    await expect(g1).toBeChecked()
    await expect(owner).toHaveAttribute('aria-checked', 'mixed')
    await expect(canvas.getByText('selected transcripts: P1, G1')).toBeVisible()
    await userEvent.click(owner)
    await expect(g2).toBeChecked()
    await expect(canvas.getByText('selected transcripts: P1, G1, G2')).toBeVisible()
    await userEvent.click(owner)
    await expect(g2).not.toBeChecked()
    await expect(g1).toBeChecked()
    await expect(owner).toHaveAttribute('aria-checked', 'mixed')
    await expect(canvas.getByText('selected transcripts: P1, G1')).toBeVisible()
  },
}
export const UnknownInputs = { args: { scenario: 'unknown-input-count' } }
export const OrdinaryChildExit = { args: { scenario: 'ordinary-child-exit' } }
export const TwoLivePagingStates = {
  args: { scenario: 'two-live-paging-states' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = (id) => canvasElement.querySelector(`[data-group-id="${id}"] > .sgd > .helper-group-body`)
    const ownRows = (id) => [...canvasElement.querySelectorAll(
      `[data-group-id="${id}"] > .sgd > .helper-group-body > .helper-group-members > li > [data-thread-id]`)]
      .map((row) => row.dataset.threadId)
    const paging = (id) => body(id).querySelector(`.helper-group-footer > [data-helper-paging="${id}"]`)
    const indicator = (id) => paging(id).querySelector('.helper-demo-page').textContent
    // The owner's group opens on its first page. The paging controls sit in the
    // group's canonical footer slot, after the rows they page.
    await userEvent.click(canvas.getByRole('button', { name: /4 helper threads/ }))
    await expect(indicator('hg_paged_parent')).toBe('page 1 of 2')
    await expect(ownRows('hg_paged_parent')).toEqual(['G1', 'G3'])
    await expect(body('hg_paged_parent').lastElementChild.classList.contains('helper-group-footer')).toBe(true)
    await expect(paging('hg_paged_parent').querySelector('[data-helper-prev]').disabled).toBe(true)
    // G1 owns the nested group: opening it reveals the second independent page state.
    await userEvent.click(canvasElement.querySelector('[data-group-id="hg_paged_nested"] .sgd-trigger'))
    await expect(indicator('hg_paged_nested')).toBe('page 1 of 2')
    await expect(ownRows('hg_paged_nested')).toEqual(['G2', 'G5'])
    // Paging the nested group leaves the parent exactly where it was.
    await userEvent.click(paging('hg_paged_nested').querySelector('[data-helper-next]'))
    await expect(indicator('hg_paged_nested')).toBe('page 2 of 2')
    await expect(ownRows('hg_paged_nested')).toEqual(['G7'])
    await expect(paging('hg_paged_nested').querySelector('[data-helper-next]').disabled).toBe(true)
    await expect(indicator('hg_paged_parent')).toBe('page 1 of 2')
    await expect(ownRows('hg_paged_parent')).toEqual(['G1', 'G3'])
    // Paging the parent moves only the parent; the nested group's controlling row
    // leaves the mounted page, and when it returns the host page is still page 2.
    await userEvent.click(paging('hg_paged_parent').querySelector('[data-helper-next]'))
    await expect(indicator('hg_paged_parent')).toBe('page 2 of 2')
    await expect(ownRows('hg_paged_parent')).toEqual(['G4', 'G6'])
    await expect(canvasElement.querySelector('[data-group-id="hg_paged_nested"]')).toBeNull()
    await userEvent.click(paging('hg_paged_parent').querySelector('[data-helper-prev]'))
    await expect(indicator('hg_paged_parent')).toBe('page 1 of 2')
    await userEvent.click(canvasElement.querySelector('[data-group-id="hg_paged_nested"] .sgd-trigger'))
    await expect(indicator('hg_paged_nested')).toBe('page 2 of 2')
    await expect(ownRows('hg_paged_nested')).toEqual(['G7'])
  },
}
export const DisplayOnly = {
  args: { scenario: 'three-independent-counts', plain: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const trigger = canvas.getByRole('button', { name: /2 helper threads/ })
    await userEvent.click(trigger)
    await expect(canvas.getAllByText('Review Parser')).toHaveLength(2)
    await expect(canvas.queryByRole('checkbox')).toBeNull()
    await expect(canvas.queryByRole('link')).toBeNull()
    // No checkboxes means nothing to trace: the tree paints no connector.
    await expect(canvasElement.querySelector('.helper-tree')).not.toBeNull()
    await waitFor(() => expect(canvasElement.querySelector('.helper-tree-rail')).toHaveAttribute('data-anchor-count', '0'))
    await expect(canvasElement.querySelector('.helper-tree-rail__path')).toBeNull()
  },
}

/* ---- the rows in a table, as an app lists them ---- */
const NOTHING = closed('none', 'none')
const THREADS = {
  P1: { title: 'Skip watering zones that already got rain, and say why in the daily report', inputSubmissionCount: 140, turnCount: 512 },
  G1: { title: 'Read the rain gauge history for the last two weeks and list each day whose reading is missing or looks wrong', inputSubmissionCount: 6, turnCount: 17 },
  P2: { title: 'hello?', inputSubmissionCount: 1, turnCount: 1 },
  P3: { title: 'Work out why the nightly export of the watering history takes four minutes on a small garden, write down every query it runs with its time, then change the slowest one so that it reads each zone once, and check the result against last week before touching the schedule or the numbers shown on the front page', inputSubmissionCount: 6, turnCount: 20 },
}
const thread = (id) => <HelperThreadRow id={id} href={`#${id}`} {...THREADS[id]} />
/* a host without a route opens the thread itself, so the title is a button */
const openedByHost = (id) => <HelperThreadRow id={id} onOpen={() => {}} {...THREADS[id]} />
const TABLE_COLUMNS = [
  {
    id: closed('session', 'session'), label: 'session', align: ColumnAlign.Start,
    render: (row) => row.helper ? (
      <HelperGroupListItem owner={thread(row.id)}>
        <HelperGroup groupId={`hg_${row.id}`} memberScope="table" helperThreadCount={1} members={[row.helper]} renderMember={thread} getMemberKey={(id) => id} />
      </HelperGroupListItem>
    ) : row.href === false ? openedByHost(row.id) : thread(row.id),
  },
  { id: closed('harness', 'harness'), label: 'harness', align: ColumnAlign.Start, render: () => <span style={{ whiteSpace: 'nowrap' }}>claude code</span> },
  { id: closed('tokens', 'tokens'), label: 'tokens', align: ColumnAlign.End, numeric: true, unit: (row) => (row.tokens ? 'tokens' : null), render: (row) => row.tokens ?? <><span aria-hidden="true">{'\u2014'}</span><span className="sr-only">not recorded</span></> },
]

/** a title is two lines at most, in a row and in an opened helper thread. `oneLine` puts the other cells under the title where the table is narrow. */
export const InATable = {
  args: { oneLine: true },
  render: ({ oneLine }) => (
    <TranscriptLibraryTable
      caption="sessions"
      oneLine={oneLine}
      tools={false}
      rows={[{ id: 'P1', helper: 'G1', tokens: '205,400' }, { id: 'P2' }, { id: 'P3', href: false, tokens: '92,000' }]}
      rowKey={(row) => row.id}
      columns={TABLE_COLUMNS}
      groupBy={NOTHING}
      groupKeys={() => []}
      groupLabel={(id) => id}
      nextGroupKeys={null}
      continuedGroupKeys={null}
      page={null}
    />
  ),
}
