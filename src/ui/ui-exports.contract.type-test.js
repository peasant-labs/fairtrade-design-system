// @ts-check
/* Contract type-test for the public ./ui barrel (src/ui/index.js).

   The library table's contract lives deep in `TranscriptLibraryTable.jsx`, but a
   host imports it from `@peasant-labs/fairtrade/ui`. This file imports the BARREL,
   not the deep module, and asserts every type a host needs resolves through it:

     - `SavedView` for the host's composed URL grouping + device columns/collapsed;
     - `TranscriptLibraryTableProps` for the mounted component;
     - `TranscriptLibraryColumn` for a host column;
     - `TranscriptLibraryPage` for the offset page;
     - `TranscriptLibraryGroup` for a host using `groupPageRows`.

   Enforced by `pnpm test:contract` (tsc -p tsconfig.contract.json). The file
   carries `// @ts-check` because that program sets `checkJs: false`. */

import { closed } from './closed-value.js'
import { ViewMenuMany, ViewMenuOne, TranscriptRowTitle, ColumnAlign, ConsentDialog, Dialog, PublishDialog, TranscriptLibraryTable, TranscriptContinuationState, TranscriptContinuationLabels, TranscriptTail, TranscriptScrollCause, isTranscriptScrollCause, adaptTranscript, historySectionId, parseHistorySectionId } from './index.js'

/** @type {string} */
const earlierSectionId = historySectionId(0)
/** @type {number | undefined} */
const earlierSectionIndex = parseHistorySectionId(earlierSectionId)
void earlierSectionIndex

/** @type {boolean} */
const scrollCauseValid = isTranscriptScrollCause(TranscriptScrollCause.ReaderInput)
void scrollCauseValid

/** @type {import('./index.js').TranscriptScrollHandle | null} */
const scrollHandle = null
void scrollHandle

/** @type {import('./index.js').PreviewSourceBytes | null} */
const previewBytes = null
void previewBytes

/** @type {import('./index.js').TranscriptViewerProps['continuation']} */
const continuation = { state: TranscriptContinuationState.More }
void continuation
/** @type {'load more of this session'} */
const continuationLabel = TranscriptContinuationLabels.LoadMore
void continuationLabel
/** @param {import('./transcript/wire-types.js').TranscriptWireInput} payload */
function acceptsTail(payload) {
  adaptTranscript(payload, undefined, undefined, { tail: TranscriptTail.Incomplete })
  // @ts-expect-error - the tail set excludes unknown values
  adaptTranscript(payload, undefined, undefined, { tail: 'unknown' })
}
void acceptsTail
// @ts-expect-error - continuation states are a closed set
const invalidContinuation = /** @type {import('./index.js').TranscriptViewerProps['continuation']} */ ({ state: 'unknown' })
void invalidContinuation

/** @typedef {{ title: string, project: string }} Row */

const GroupBy = closed('project', 'project')
const OtherGroupBy = closed('agent', 'agent')
const ColumnId = closed('transcript', 'transcript')

/** @type {import('./index.js').SavedView<typeof GroupBy, typeof ColumnId>} */
const view = { groupBy: GroupBy, visibleColumns: [ColumnId], collapsed: [] }
void view

// @ts-expect-error - collapsed is required; an empty list means every group is open
const viewWithoutCollapsed = /** @type {import('./index.js').SavedView<typeof GroupBy, typeof ColumnId>} */ ({ groupBy: GroupBy, visibleColumns: [ColumnId] })
void viewWithoutCollapsed

/** @type {readonly import('./index.js').TranscriptLibraryColumn<Row, typeof ColumnId>[]} */
const columns = [{ id: ColumnId, label: 'transcript', align: ColumnAlign.Start, render: (row) => row.title }]
void columns

/** @type {import('./index.js').TranscriptLibraryPage} */
const page = { index: 1, size: 25, total: 3 }
void page

/** @type {readonly import('./index.js').TranscriptLibraryGroup<Row>[]} */
const groups = [{ id: 'project:alpha', label: 'alpha', rows: [{ title: 'one', project: 'alpha' }], continued: false, continues: false }]
void groups

/** @type {import('./index.js').TranscriptLibraryTableProps<Row, typeof GroupBy, typeof ColumnId>} */
const props = {
  caption: 'your transcripts',
  rows: [{ title: 'one', project: 'alpha' }],
  rowKey: (row) => row.title,
  columns: [{ id: ColumnId, label: 'transcript', align: ColumnAlign.Start, render: (row) => row.title }],
  groupBy: GroupBy,
  groupKeys: (row) => [row.project],
  groupLabel: (id) => id,
  groupHeaderProps: (id) => ({ 'data-feedback-mask': id }),
  nextGroupKeys: null,
  continuedGroupKeys: null,
  page,
  viewState: view,
  onViewStateChange: (next) => {
    /** @type {'project'} */
    const grouping = next.groupBy.wire
    void grouping
  },
  onPageChange: () => {},
  onPageSizeChange: () => {},
}
void props
void TranscriptLibraryTable

// @ts-expect-error - the barrel carries a nominal closed-set member, not a bare wire
const bareGroupBy = /** @type {import('./index.js').SavedView<typeof GroupBy, typeof ColumnId>} */ ({
  groupBy: 'project',
  visibleColumns: [ColumnId],
})
void bareGroupBy

// @ts-expect-error - another host's GroupBy member is not this host's member
const foreignGroupBy = /** @type {import('./index.js').SavedView<typeof GroupBy, typeof ColumnId>} */ ({
  groupBy: OtherGroupBy,
  visibleColumns: [ColumnId],
})
void foreignGroupBy

/** @type {import('./index.js').DataAttributes} */
const panelData = { 'data-feedback-mask': 'transcript-content' }
/** @type {Parameters<typeof Dialog>[0]['panelProps']} */
const dialogPanelProps = panelData
/** @type {Parameters<typeof PublishDialog>[0]['panelProps']} */
const publishPanelProps = panelData
/** @type {Parameters<typeof ConsentDialog>[0]['panelProps']} */
const consentPanelProps = panelData
void [dialogPanelProps, publishPanelProps, consentPanelProps]

/** @type {Parameters<typeof Dialog>[0]['panelProps']} */
// @ts-expect-error - Dialog panelProps rejects non-data props such as className
const badDialogClass = { className: 'override' }
/** @type {Parameters<typeof PublishDialog>[0]['panelProps']} */
// @ts-expect-error - PublishDialog panelProps rejects event handlers
const badPublishHandler = { onClick: () => {} }
/** @type {Parameters<typeof ConsentDialog>[0]['panelProps']} */
// @ts-expect-error - ConsentDialog panelProps rejects style overrides
const badConsentStyle = { style: { color: 'red' } }
/** @type {Parameters<typeof Dialog>[0]['panelProps']} */
// @ts-expect-error - panelProps data-* values must be strings
const badPanelValue = { 'data-count': 1 }
void [badDialogClass, badPublishHandler, badConsentStyle, badPanelValue]

/* the view menu's parts: one value or a list, typed by the host's own set */
/** @typedef {'project' | 'none'} HostView */
/** @type {readonly import('./index.js').ViewOption<HostView>[]} */
const viewOptions = [{ value: 'project', label: 'project', count: 2, ownCase: true }, { value: 'none', label: 'nothing' }]
/** @type {HostView} */
const hostView = 'project'
ViewMenuOne({ label: 'group by', options: viewOptions, value: hostView, onChange: (/** @type {HostView} */ value) => void value })
ViewMenuMany({ label: 'columns', bulk: true, options: viewOptions, value: [hostView], onChange: (/** @type {readonly HostView[]} */ values) => void values })
// @ts-expect-error - a part of many holds a list, never one value
ViewMenuMany({ label: 'columns', options: viewOptions, value: hostView, onChange: () => {} })
TranscriptRowTitle({ title: 'sample', harness: 'claude-code' })
