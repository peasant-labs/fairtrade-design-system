import { formatInteger } from '../format.js'
import { headingTag } from '../heading.js'
import { Fragment, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  ArrowRight, ChevronRight, ChevronDown, ChevronUp, Coins, ShieldCheck, FileText,
  Search, Pencil, ListTree, LayoutList, SlidersHorizontal, Share2, Users,
  Link as LinkIcon, MoreHorizontal, Download, AlertTriangle,
  GitCommitHorizontal, Eye,
  Filter as FilterIcon, FileSearch, Sparkles, Flag, Play, RefreshCw, RotateCcw,
  CornerDownRight, Check, X, PanelLeftClose, PanelLeftOpen,
  PanelRightClose, PanelRightOpen, Menu as MenuIcon, StickyNote,
} from 'lucide-react'
import { isConversationTurn, Role } from '@peasant-labs/schema'
import { TranscriptContinuationState, TranscriptContinuationLabels } from './continuation-values.js'
import { Presentation, TranscriptTab, ViewMode } from './state-capabilities.js'
import ProviderIcon from '../ProviderIcon.jsx'
import { transcriptHeadingLevel } from './heading.js'
import { MarkdownContext } from './markdown-context.js'
import { endingsRecorded } from './work-summary.js'
import { formatDurationMins, formatDurationMs } from './time.js'
import { DEFAULT_TRANSCRIPT_FILTERS, categoryCounts, filtersActive as countActiveFilters, projectTurn } from './filters.js'
import { actionGroups } from './action-groups.js'
import {
  formatByteExtent,
  isWordlessAssistant,
  loadedRegions,
  loadedScope,
  loadedLists,
  loadedToolGroupCounts,
  mountedCardBound,
  normaliseSegments,
  previewSourceBytes,
  regionBoundaries,
  timelineSpans,
  turnsFromSegments,
  placeBoundaries,
  segmentSeekTarget,
  SegmentLanding,
  turnUnit,
  windowCoverage,
  windowFailureCaption,
} from './segments.js'
import TranscriptBoundary from './TranscriptBoundary.jsx'
import { turnAtReadingLine } from './scroll-position.js'
import useReaderWidthAnchor from './useReaderWidthAnchor.js'
import TurnCard from './TurnCard.jsx'
import TranscriptResumeBoundary from './ResumeBoundary.jsx'
import { TurnContentState } from './view-model.js'
import IntegrityBadge from './IntegrityBadge.jsx'
import { integrityView } from './integrity.js'
import Collapsible from './Collapsible.jsx'
import TranscriptContext from './TranscriptContext.jsx'
import { PositionedReadFailureKind, PositionedReadStatus, POSITIONED_READ_COPY, positionedFailureSentence } from './positioned-read.js'
import { UsageScopes } from './UsageDisclosure.jsx'
import DiffEntryCard from './DiffEntryCard.jsx'
import FilePath from './FilePath.jsx'
import OutlineRail from './OutlineRail.jsx'
import FiltersRail from './FiltersRail.jsx'
import TranscriptSystemGroup from './SystemGroup.jsx'
import { systemGroups as groupSystemTurns } from './system-groups.js'
import { systemGroupFacetKinds, filterSystemGroupMembers, systemGroupFacetKey, systemGroupFacetSelected, toggleSystemGroupFacet } from './system-group-facet.js'
import { hasImageParts } from './image-parts.js'
import { useImageUrl } from './image-url.js'
import TranscriptMinimap from './Minimap.jsx'
import Scorecard from './Scorecard.jsx'
import LabelPopover from './LabelPopover.jsx'
import LoadingTurns from './LoadingTurns.jsx'
import TranscriptOutcomeChip from './OutcomeChip.jsx'
import useTranscriptInitialPosition from './useTranscriptInitialPosition.jsx'
import { transcriptInitialPositionReadiness } from './initial-position.js'
import { onlyRecordsTitle, transcriptTitle } from './title.js'
import Tooltip from '../Tooltip.jsx'
import { toolStateKey } from './tool-state-key.js'
import { renderedSearchRanges } from './search-highlights.js'
import SearchHighlights from './SearchHighlights.jsx'
import { SearchKind, matchCounts, matchesOfKind, searchMatches, searchResults } from './search-results.js'
import { isComposing } from './composing.js'
import { SearchPlace, SearchResults, SearchTop } from './SearchPanel.jsx'
import { sessionInsight } from './insight.js'
import { shortNames } from './file-names.js'
import Menu from '../Menu.jsx'
import SessionRecords from './SessionRecords.jsx'
import { hasOverview } from './SessionOverview.jsx'
import OverviewCard from './OverviewCard.jsx'
import WholeDocumentNote from './WholeDocumentNote.jsx'
import useTurnNotes from './useTurnNotes.jsx'
import SessionGraphs from './graphs/SessionGraphs.jsx'
import { WholeDocumentStatus, atServedPositions } from './whole-document.js'
import { recordedTurnIndex } from './recorded-turn.js'
import { attachStreamScrollObserver, createTranscriptScrollHandle } from './scroll-restore.js'

/** @type {AnimationPlayState} */
const runningAnimation = 'running'

/* ───────────────────────────────────────────────────────────────────────────
   TranscriptViewer — the composite single-transcript surface (the headline)
   ─────────────────────────────────────────────────────────────────────────
   Lifted from the canonical mockup's `TranscriptApp` (src/mockups/inuse/
   TranscriptApp.jsx:880) into an EXPORTED, DUMB composite. It assembles the
   chrome + the canvas (the turn cards, or the consumer's `graphSlot` in graph
   mode) + the rails + timeline + scorecard + the between-turn markers, ALL from a
   single cooked `TranscriptViewModel`. It never parses wire and never reads a git
   wire field — only `vm`.

   STATE: every view-state prop is `{value?, onChange?}`-controllable with a
   canonical default, so `<TranscriptViewer viewModel={vm} capabilities={caps} />`
   works fully unmanaged. THEME is optional (default dark). CAPABILITIES are
   REQUIRED (the type contract errors if omitted — state-capabilities.contract.type-test.js).
   CALLBACKS are capability-GATED: each affordance + its callback is wired ONLY
   when the matching capability is true, so a gated callback can never fire.

   GRAPH: the composite owns NO graph engine. In `viewMode:'graph'` it hands
   the `graphSlot` render-prop a cooked context and renders whatever it returns
   (a consuming app plugs fairtrade's own `/graph` @xyflow engine; the mockup
   plugs SVG); no `@xyflow` dependency here.

   CHECKPOINTS: commits live outside the per-turn card; the composite draws
   them between turns from the cooked `session.git.commits` (render-when-present),
   anchored to a turn when the cooked commit carries one, else clustered at the end.

   PRESENTATION: `classic` is the report-style surface. `ledger` (the default) keeps
   the same state, callbacks and gating but swaps the chrome: a subtitle under the
   title, the timeline alone in the pinned trace header (classic leads it with the
   provider/model), and user-turn task cards in the left rail instead of the
   duration waterfall.
   ─────────────────────────────────────────────────────────────────────────── */

/** @typedef {import('./state-capabilities.js').TranscriptViewerProps} TranscriptViewerProps */
/** @typedef {import('./state-capabilities.js').TranscriptFilters} TranscriptFilters */
/** @typedef {{sessionId: string, scrollTop: number, focusOrigin: {kind: 'tab'} | {kind: 'scroller'} | {kind: 'descendant', turnIndex: number, control: 'anchor'}}} TraceReadingSnapshot */
/** @typedef {{sessionId: string, scrollTop: number, focusOrigin: {kind: 'tab'} | {kind: 'scroller'} | {kind: 'descendant', turnIndex: number, control: 'anchor'}, requestKey: string, restoreRequested: boolean}} TraceReadingPosition */


/** controllable-with-default: use `value` when provided (controlled), else internal state seeded
    by `defaultValue`; `onChange` fires in both modes so the host always hears the change. */
function useControllable(value, onChange, defaultValue) {
  const [internal, setInternal] = useState(defaultValue)
  const isControlled = value !== undefined
  const current = isControlled ? value : internal
  const set = useCallback(
    (next) => {
      const resolved = typeof next === 'function' ? next(isControlled ? value : internal) : next
      if (!isControlled) setInternal(resolved)
      if (onChange) onChange(resolved)
    },
    [isControlled, onChange, value, internal],
  )
  return [current, set]
}

/* trace scroll offset past which the condensed timeline header pins and the session
   header leaves; the slack is the extra stream overflow required before the header's
   height is released so the scroller cannot clamp back under the threshold. */
const STICKY_SCROLL_THRESHOLD = 56
const HERO_RELEASE_SLACK = 24

/* the reading column's width: any width from 600 to `full`, the whole content width of the
   stream (up to the lane that holds the zen control and the handle). There are no snaps: a drag
   rests wherever it is released, and the keyboard moves in READER_STEP increments. `full` is
   measured, so it follows a window resize or a rail opening and closing; a width dragged to the
   end is stored as `full` so it keeps following, while a narrower width stays the pixels chosen
   and renders at the space it has when that space shrinks below it. */
export const READER_FULL = 'full'
const READER_MIN = 600
const READER_STEP = 40
const DEFAULT_READER_WIDTH = 840
const DEFAULT_SIDEBAR_LAYOUT = Object.freeze({ outline: true, filters: false, host: true })

/** the widest the column can be: the measured full width, or the default before layout. */
function readerMaxPx(fullPx) {
  return Math.max(READER_MIN, fullPx ?? DEFAULT_READER_WIDTH)
}

/** clamp a pixel width to 600..full. Before layout only the minimum applies. */
function clampReaderPx(px, fullPx) {
  if (!Number.isFinite(px)) return DEFAULT_READER_WIDTH
  return Math.max(READER_MIN, fullPx == null ? px : Math.min(readerMaxPx(fullPx), px))
}

/** the pixel width a stored width renders at: `full` is the measured width (null before
    layout); a number is clamped to the space it has. */
function readerPxOf(width, fullPx) {
  if (width === READER_FULL) return fullPx
  return clampReaderPx(width, fullPx)
}

/** the width to store once a drag or a key lands: the end of the range is `full`, so it keeps
    following the space; anything narrower is the pixels themselves. */
function restingReaderWidth(px, fullPx) {
  const clamped = clampReaderPx(px, fullPx)
  return fullPx != null && clamped >= readerMaxPx(fullPx) ? READER_FULL : clamped
}

/** a host-supplied readerWidth: `full` stays full, a number is used as given (clamped when it
    renders), and a non-finite value falls back to the default. */
function normaliseReaderWidth(width) {
  if (width === READER_FULL) return READER_FULL
  return Number.isFinite(width) ? width : DEFAULT_READER_WIDTH
}

/** the stream's content width: its inner width less the inline padding that reserves the
    control lanes. Null when nothing has been laid out (a server render, jsdom). */
function measureReaderFull(stream) {
  if (!stream) return null
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(stream) : null
  const pad = (parseFloat(style?.paddingLeft) || 0) + (parseFloat(style?.paddingRight) || 0)
  const grid = stream.closest('.txn-body-grid')
  let width = (stream.clientWidth || 0) - pad
  if (grid?.dataset.readerRoom === 'true') {
    const sideWidth = side => {
      const state = grid.dataset[`${side}Rail`]
      if (state === 'none') return 0
      return grid.querySelector(`.txn-rail${state === 'closed' ? '-strip' : ''}-${side}`)?.getBoundingClientRect().width ?? 0
    }
    width = grid.clientWidth - sideWidth('left') - sideWidth('right') - pad
  }
  width = Math.floor(width)
  return width > 0 ? width : null
}

/* the five session views (count badges come off the cooked VM). */
const TAB_ORDER = Object.values(TranscriptTab)
/** The tabs a reader meets first; the rest wait behind `more`. */
const TABS_IN_VIEW = [TranscriptTab.Trace, TranscriptTab.Highlights, TranscriptTab.Diffs]
/* The graphs are the trace drawn another way, so a host still sees `trace` with the graph view mode.
   In the bottom bar they are a place of their own, right after the full trace. */
const GRAPHS_PLACE = 'graphs'
const TAB_LABEL = { [TranscriptTab.Trace]: 'full trace', [TranscriptTab.Highlights]: 'highlights', [TranscriptTab.Diffs]: 'diffs', [TranscriptTab.Files]: 'files', [TranscriptTab.Annotations]: 'annotations' }
/* what an empty tab says it has none of */
const TAB_EMPTY = { highlights: 'no highlights', diffs: 'no edits', files: 'no files read or changed', annotations: 'no errors, retries, re-edits or subagents' }
/** The same for a session where nothing says whether its calls worked: it says nothing about failures. */
const NO_REEDITS = 'no re-edits or subagents'
const NONE = Object.freeze([])
const NO_INDEX = Object.freeze({})
const countOf = (count, one) => `${formatInteger(count)} ${count === 1 ? one : `${one}s`}`
/** "1 read, 2 edits": what was done to a file. */
const fileUses = (file) => [[file.reads, 'read'], [file.edits, 'edit'], [file.writes, 'write'], [file.deletes, 'delete']].filter(([count]) => count > 0).map(([count, one]) => countOf(count, one)).join(', ')
const CONTINUATION_STATES = new Set(Object.values(TranscriptContinuationState))

/* phase id/key → glyph (PhaseVM carries a semantic key, not a component). */
const PHASE_ICON = { exploration: FileSearch, debugging: AlertTriangle, implementation: Pencil, planning: ListTree, review: ShieldCheck }
/* highlight kind → glyph. */
const HIGHLIGHT_ICON = { request: Play, phase: Flag, error: AlertTriangle, checkpoint: GitCommitHorizontal, final: Sparkles }
const FAILED_MARK = 'failed'
/** Whether a highlight's title already ends in the word of its failed mark: "Bash failed", but not "Error". @param {string} title */
const titleSaysFailed = (title) => title.toLowerCase().endsWith(` ${FAILED_MARK}`)
/**
 * Whether the session's token total is a count. A server that has no count for a session can send 0,
 * and a session with a reply always used some, so 0 counts only once every turn is here and none of
 * them is a reply.
 */
function tokensCounted(session, whole, turns) {
  if (session.totalTokens == null) return false
  return session.totalTokens > 0 || (whole && !turns.some((turn) => turn.role === Role.Assistant))
}

/* annotation kind → label + glyph + tooltip. */
const ANNOTATION_META = {
  error: { label: 'error', icon: AlertTriangle, chip: 'chip-err', tip: 'a tool returned an error or a non-zero exit code' },
  retry: { label: 'retry', icon: RefreshCw, chip: 'chip-warn', tip: 'two or more calls failed in a row' },
  revert: { label: 're-edit', icon: RotateCcw, chip: 'chip-warn', tip: 'a file was edited again after an earlier change' },
  subagent: { label: 'subagent', icon: CornerDownRight, chip: '', tip: 'a subagent was started here' },
}

/* the canonical default view-state lives in filters.js so the rail's fallback, this
   viewer's unmanaged state, and every host's onClear reset cannot disagree. */
const DEFAULT_FILTERS = DEFAULT_TRANSCRIPT_FILTERS

// Controlled hosts may recreate equivalent filter objects on every render.
const filterFingerprint = (filters) => JSON.stringify([
  ...['categories', 'toolGroups', 'tags', 'views'].map((key) => Object.entries(filters[key] ?? {}).sort(([a], [b]) => a.localeCompare(b))),
  filters.checkpoint,
])

/* ── between-turn markers (lifted from the mockup's inline trace markup so the .txn-* CSS matches
   exactly; the composite draws them, not the per-turn TurnCard) ─────────────────────────────── */

// Native focus and explicit turn navigation reserve the same sticky-heading space.
function turnScrollTop(scroller, turn) {
  const padding = Number.parseFloat(getComputedStyle(scroller).scrollPaddingTop)
  return turn.offsetTop - (Number.isFinite(padding) ? padding : 12)
}

function PhaseDivider({ phase, heading: Heading = 'h3' }) {
  const Icon = PHASE_ICON[phase.icon] ?? PHASE_ICON[phase.id] ?? Flag
  return (
    <div className="phase txn-phase">
      <Heading className="lbl"><Icon size={14} aria-hidden="true" /> {phase.label}</Heading>
      {(phase.turnCount != null || phase.errors) && <span className="rng tnum">{phase.turnCount != null ? `${formatInteger(phase.turnCount)} ${turnUnit(phase.turnCount)}` : ''}{phase.errors ? `${phase.turnCount != null ? ', ' : ''}${formatInteger(phase.errors)} error` : ''}</span>}
    </div>
  )
}

function TaskBoundary({ task, turn }) {
  const label = turn?.numberAbsent ? null : (turn?.label || task.index)
  const meta = [
    formatDurationMs(task.durationMs) || null,
    task.tools != null ? `${task.tools} tools` : null,
    task.stat || null,
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <div className="txn-taskboundary">
      <span className="txn-tb-chip">{label != null ? `user turn ${label}` : 'user turn'}</span>
      {meta && <span className="txn-tb-meta tnum">{meta}</span>}
    </div>
  )
}

function CheckpointMarker({ commit }) {
  // render the +adds −dels, N files stat when the cooked commit carries churn (render-when-present:
  // the adapter populates it from the input commit's churn when available, else hash + message only).
  const stat = commit.adds != null || commit.dels != null || commit.files != null
    ? `+${commit.adds ?? 0} −${commit.dels ?? 0}${commit.files != null ? `, ${commit.files} files` : ''}`
    : null
  return (
    <div className="marker txn-checkpoint">
      <span className="r" />
      <span className="mkc">
        <GitCommitHorizontal size={14} aria-hidden="true" />
        <span className="hash mono">{commit.shortHash ?? commit.hash}</span>
        <span className="txn-cp-msg mkc-msg">{commit.message}</span>
        {stat && <span className="txn-cp-stat tnum">{stat}</span>}
      </span>
      <span className="r" />
    </div>
  )
}

/** A row of the transcript with its margin. A host without notes gets the row alone. */
function NoteRow({ aside, children }) {
  return aside === undefined ? children : <div className="txn-noterow">{children}{aside}</div>
}

/** The first item of the transcript scroller, after the overview card when there is one. A row with
    room for notes has no box of its own while they are closed, so its turn stands for it. */
function firstRow(stream, card) {
  const row = card ? card.nextElementSibling : stream.firstElementChild
  return row?.matches('.txn-noterow') ? row.firstElementChild : row
}

/** Where the turns start in the transcript scroller: after the overview card, or at its first item. */
function turnsStart(stream) {
  const first = firstRow(stream, stream.querySelector(':scope > .txn-overview-card'))
  return first instanceof HTMLElement ? first.offsetTop : 0
}

/** The room the overview card takes above the turns in the transcript scroller, its margin included;
    0 when the card is not there. */
function overviewCardSpace(stream) {
  const card = stream?.querySelector(':scope > .txn-overview-card')
  if (!card) return 0
  const next = firstRow(stream, card)
  return next ? next.offsetTop - card.offsetTop : card.offsetHeight
}

/**
 * @param {TranscriptViewerProps} props
 */
export default function TranscriptViewer({
  viewModel,
  capabilities,
  callbacks = {},
  theme: themeProp,
  onThemeChange,
  graphSlot,
  activeTab: activeTabProp,
  onTabChange,
  viewMode: viewModeProp,
  onViewModeChange,
  sidebarLayout: sidebarLayoutProp,
  onSidebarLayoutChange,
  zen: zenProp,
  onZenChange,
  readerWidth: readerWidthProp,
  onReaderWidthChange,
  leftRailOpen: leftRailOpenProp,
  onLeftRailOpenChange,
  rightRailOpen: rightRailOpenProp,
  onRightRailOpenChange,
  openTools: openToolsProp,
  onOpenToolsChange,
  earlierHistoryOpen: earlierHistoryOpenProp,
  onEarlierHistoryOpenChange,
  initialPosition: initialPositionProp,
  activeTurn: activeTurnProp,
  onActiveTurnChange,
  search: searchProp,
  onSearchChange,
  filters: filtersProp,
  onFiltersChange,
  savedLabels: savedLabelsProp,
  onSavedLabelsChange,
  shareOpen: shareOpenProp,
  onShareOpenChange,
  moreOpen: moreOpenProp,
  onMoreOpenChange,
  breadcrumb,
  breadcrumbContext,
  beforeHeader,
  LinkComponent,
  renderTurnPanel,
  renderTurnActions,
  imageUrl,
  attachmentUrl,
  anchorHref,
  headerActions,
  utilityActions,
  streamPrelude,
  showTail = false,
  showOutcome = true,
  showSearchTrigger = false,
  showOverview = false,
  showGraphs = false,
  overviewOpen: overviewOpenProp,
  onOverviewOpenChange,
  usual,
  wholeDocument,
  notes,
  footer,
  presentation = Presentation.Ledger,
  subtitle,
  pullRequests,
  headingLevel,
  allowMarkdownImages,
  allowClipboard = true,
  integrity,
  transcriptContentHash,
  contentHash,
  directory,
  segments: segmentsProp,
  window: windowProp,
  onLoadSegment,
  onLoadWindow,
  ref,
  continuation: continuationProp,
  positionedRead,
  childDetailsBySessionId,
}) {
  if (continuationProp != null && !CONTINUATION_STATES.has(continuationProp.state)) {
    throw new TypeError(`TranscriptViewer refused continuation.state ${String(continuationProp.state)}: pass one of ${[...CONTINUATION_STATES].join(', ')} to describe the segment continuation.`)
  }
  const resolvedImageUrl = useImageUrl(imageUrl, attachmentUrl)
  if (breadcrumb != null && breadcrumbContext != null) {
    throw new TypeError('TranscriptViewer cannot use breadcrumb and breadcrumbContext together; pass either a complete breadcrumb or ancestor context, not both.')
  }
  if (allowMarkdownImages !== undefined && typeof allowMarkdownImages !== 'boolean') {
    throw new TypeError('TranscriptViewer: allowMarkdownImages must be a boolean; pass false to prevent Markdown image requests in a local-only preview.')
  }
  // Explore keeps its page-level contract; this viewer also supports nested host panes.
  const pageLevel = transcriptHeadingLevel(headingLevel)
  const markdownContext = useMemo(() => ({ allowImages: allowMarkdownImages !== false, allowClipboard, turnHeadingLevel: pageLevel + 2 }), [allowMarkdownImages, allowClipboard, pageLevel])
  const TitleHeading = headingTag(pageLevel, 0)
  const PhaseHeading = headingTag(pageLevel, 1)
  const EmptyHeading = headingTag(pageLevel, 1)
  const segmentMode = segmentsProp != null
  const loadedSegments = useMemo(() => (segmentMode ? normaliseSegments(segmentsProp) : []), [segmentMode, segmentsProp])
  const windowKey = segmentMode && windowProp
    ? `${viewModel?.session?.id ?? ''}:${windowProp.revision ?? ''}:${windowProp.anchorTurn}:${(windowProp.segments ?? []).join(',')}`
    : ''
  const [windowFailure, setWindowFailure] = useState(null)
  const [windowRetry, setWindowRetry] = useState(0)
  const activeFailure = windowFailure && windowFailure.sessionId === viewModel?.session?.id && (!windowKey || !windowFailure.key || windowFailure.key === windowKey) ? windowFailure : null
  const rawCoverage = useMemo(() => (segmentMode ? windowCoverage(windowProp, loadedSegments) : null), [segmentMode, windowProp, loadedSegments])
  const coverage = activeFailure ? null : rawCoverage
  /* A window renders only once every covering segment is in hand. A partly loaded
     window is held back, so the reader never meets a false boundary inside it. */
  const heldWindow = !!(segmentMode && coverage?.required && !coverage.complete)
  const heldSegments = heldWindow ? loadedSegments.filter((segment) => coverage.indexes.includes(segment.index)) : []
  const heldRegions = loadedRegions(directory, heldSegments)
  const renderedSegments = useMemo(
    () => (segmentMode
      ? (heldWindow ? loadedSegments.filter((segment) => !coverage.indexes.includes(segment.index)) : loadedSegments)
      : []),
    [segmentMode, heldWindow, loadedSegments, coverage],
  )
  const previewSegments = segmentMode && continuationProp != null
  const previewBytes = useMemo(() => (previewSegments ? previewSourceBytes(directory) : null), [previewSegments, directory])
  const incompleteTail = segmentMode && directory?.complete === false
  const allSegmentTurns = useMemo(() => {
    if (!segmentMode) return null
    const list = turnsFromSegments(loadedSegments)
    if (!incompleteTail && !previewSegments) return list
    const latest = [...list].reverse().find(turn => turn.role === Role.Assistant && turn.depth === 0 && turn.content?.trim())
    return list.map(turn => {
      const { isFinal: _final, ...withoutFinal } = turn
      return !incompleteTail && turn.index === latest?.index ? { ...withoutFinal, isFinal: true } : withoutFinal
    })
  }, [segmentMode, loadedSegments, incompleteTail, previewSegments])
  const segmentTurns = useMemo(() => {
    if (!segmentMode) return null
    const rendered = new Set(renderedSegments.map(segment => segment.index))
    return (allSegmentTurns ?? []).filter(turn => rendered.has(turn.segmentIndex))
  }, [segmentMode, renderedSegments, allSegmentTurns])
  const vm = useMemo(() => (segmentMode ? { ...viewModel, turns: segmentTurns } : viewModel), [segmentMode, viewModel, segmentTurns])
  /* The region model is the segments in hand, including a window run that is still
     arriving: a loaded segment is never reported as unloaded just because its window
     is incomplete. The trace mounts only `renderedSegments`; the boundary and scope
     describe what the host has actually loaded. */
  const regions = useMemo(() => (segmentMode ? loadedRegions(directory, loadedSegments) : []), [segmentMode, directory, loadedSegments])
  const boundaries = useMemo(() => (segmentMode ? regionBoundaries(directory, regions) : []), [segmentMode, directory, regions])
  const scope = useMemo(() => (segmentMode ? loadedScope(directory, regions) : null), [segmentMode, directory, regions])
  const renderedIndexes = useMemo(() => new Set(renderedSegments.map((segment) => segment.index)), [renderedSegments])
  /* the one timeline's track: one span per directory segment (loaded or hollow), or one span
     over the whole payload, plus the preview tail. Presentation and coverage never change it. */
  const spans = useMemo(
    () => (segmentMode ? timelineSpans(directory, renderedIndexes, previewBytes) : timelineSpans(null, null, null)),
    [segmentMode, directory, renderedIndexes, previewBytes],
  )
  const loadedTurnBound = useMemo(() => (segmentMode ? mountedCardBound(loadedSegments) : 0), [segmentMode, loadedSegments])
  const tabsId = useId()
  /* the served integrity flag: null draws nothing; otherwise the badge draws, and the listed
     positions are marked only when the rendered content is the content the flag refers to */
  const integrityState = useMemo(() => integrityView(integrity, transcriptContentHash, contentHash), [integrity, transcriptContentHash, contentHash])
  const caps = capabilities ?? {}
  /* the ledger presentation is a CHROME switch only: same view state, same capabilities,
     same callbacks; the root class scopes the ledger CSS block. */
  const ledger = presentation === Presentation.Ledger

  /* ── controllable view state (each works unmanaged via its default) ─────────── */
  const [theme] = useControllable(themeProp, onThemeChange, 'dark')
  const [tab, setTab] = useControllable(activeTabProp, onTabChange, TranscriptTab.Trace)
  const [askedViewMode, setViewMode] = useControllable(viewModeProp, onViewModeChange, ViewMode.List)
  /* The graphs are a place only where there is something to draw. A host that gives none has no such
     place, and a saved or linked view that names it opens the trace. */
  const ownGraphs = showGraphs || showOverview
  const hasGraphs = ownGraphs || !!graphSlot
  const viewMode = hasGraphs ? askedViewMode : ViewMode.List
  const [zen, setZen] = useControllable(zenProp, onZenChange, false)
  /* zen is a ledger reading mode; a host that passes the prop to classic changes nothing. */
  const zenActive = ledger && zen
  const [rawReaderWidth, setReaderWidth] = useControllable(readerWidthProp, onReaderWidthChange, DEFAULT_READER_WIDTH)
  /* the width the column and the separator actually report. A supplied readerWidth is
     normalised ONCE at this boundary and clamped to 600..full when it renders, never drawn
     raw; a live drag keeps its own pixel preview so the column follows the pointer.
     `readerFullPx` is the measured full width; `readerPx` is what the column renders at. */
  const [readerDragWidth, setReaderDragWidth] = useState(null)
  const [readerFullPx, setReaderFullPx] = useState(null)
  const readerStored = normaliseReaderWidth(rawReaderWidth)
  const readerPx = readerDragWidth ?? readerPxOf(readerStored, readerFullPx)
  const [openTools, setOpenTools] = useControllable(openToolsProp, onOpenToolsChange, {})
  const [earlierHistoryOpen, setEarlierHistoryOpen] = useControllable(earlierHistoryOpenProp, onEarlierHistoryOpenChange, {})
  const [activeTurn, setActiveTurn] = useControllable(activeTurnProp, onActiveTurnChange, vm?.turns?.[0]?.index ?? 0)
  const [query, setQuery] = useControllable(searchProp, onSearchChange, '')
  const [overviewOpen, setOverviewOpen] = useControllable(overviewOpenProp, onOverviewOpenChange, false)
  const [filters, setFilters] = useControllable(filtersProp, onFiltersChange, DEFAULT_FILTERS)
  const [savedLabels, setSavedLabels] = useControllable(savedLabelsProp, onSavedLabelsChange, {})
  // the action-menu disclosures are view-state too (controllable; default CLOSED).
  const [shareOpen, setShareOpen] = useControllable(shareOpenProp, onShareOpenChange, false)
  const [moreOpen, setMoreOpen] = useControllable(moreOpenProp, onMoreOpenChange, false)
  // Compact overlays follow the viewer's own width, including a narrow embed on a
  // wide screen. They never update the persisted desktop rail layout.
  const viewerRef = useRef(null)
  const [mobile, setMobile] = useState(false)
  // a phone has room for the conversation and one other tab
  const shownTabs = TAB_ORDER.filter((id) => (mobile ? id === TranscriptTab.Trace : TABS_IN_VIEW.includes(id)) || id === tab)
  /* On a phone a place from `more` gives the menu its name, so the bar never scrolls and never cuts one. */
  const placeInMore = mobile && tab !== TranscriptTab.Trace ? tab : null
  const places = shownTabs.flatMap((id) => (id === TranscriptTab.Trace ? (hasGraphs ? [id, GRAPHS_PLACE] : [id]) : id === placeInMore ? [] : [id]))
  const place = tab === TranscriptTab.Trace && viewMode === ViewMode.Graph ? GRAPHS_PLACE : tab
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false)
  const [mobileDrawer, setMobileDrawer] = useState(null)
  const [exitingMobileDrawer, setExitingMobileDrawer] = useState(null)
  const mobileDialogRef = useRef(null)
  const mobileOpenerRef = useRef(null)
  const mobileOutlineRef = useRef(null)
  const mobileFiltersRef = useRef(null)
  const mobileToolsRef = useRef(null)
  const mobileDrawerKindRef = useRef(null)
  if (mobileDrawer) mobileDrawerKindRef.current = mobileDrawer
  const mobileDrawerId = useId()
  const closeMobileDrawer = useCallback(() => {
    setExitingMobileDrawer(mobileDrawer)
    setMobileDrawer(null)
    requestAnimationFrame(() => mobileOpenerRef.current?.focus())
  }, [mobileDrawer])
  const onDrawerKey = event => {
    if (event.key !== 'Tab') return
    const controls = [...event.currentTarget.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(element => element.getClientRects().length > 0 && !element.closest('[inert]'))
    const first = controls[0], last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last?.focus({ preventScroll: true })
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first?.focus({ preventScroll: true })
    }
  }
  useEffect(() => {
    const dialog = mobileDialogRef.current
    if (!dialog) return
    if (mobileDrawer && !dialog.open) { setExitingMobileDrawer(null); dialog.showModal() }
    if (!mobileDrawer && dialog.open) {
      dialog.close()
    }
  }, [mobileDrawer])
  useEffect(() => {
    if (mobileDrawer || !exitingMobileDrawer) return
    let cancelled = false
    const frame = requestAnimationFrame(() => {
      const panel = mobileDialogRef.current?.querySelector('.txn-mobile-drawer-panel')
      const animations = panel?.getAnimations().filter(a => a.transitionProperty === 'transform') ?? []
      Promise.all(animations.map(a => a.finished.catch(() => {}))).then(() => { if (!cancelled) setExitingMobileDrawer(null) })
    })
    return () => { cancelled = true; cancelAnimationFrame(frame) }
  }, [mobileDrawer, exitingMobileDrawer])
  useLayoutEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return undefined
    const update = () => {
      // The established two-rail fit width is the laptop token plus one large inset.
      const style = getComputedStyle(viewer)
      const railFit = parseFloat(style.getPropertyValue('--bp-lg')) + parseFloat(style.getPropertyValue('--sp-8'))
      // Server/test renders without layout keep their desktop presentation.
      if (!viewer.clientWidth || !Number.isFinite(railFit)) return
      const compact = viewer.clientWidth < railFit
      setMobile(compact)
      if (!compact) { setMobileDrawer(null); setMobileToolsOpen(false) }
    }
    update()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(viewer)
    window.addEventListener('resize', update)
    return () => { observer?.disconnect(); window.removeEventListener('resize', update) }
  }, [])
  useEffect(() => { setMobileDrawer(null); setMobileToolsOpen(false) }, [vm?.session?.id])
  // Open groups and a temporary system reveal belong to one transcript. Reset on a session
  // CHANGE only: a passive reset on mount would close a group an initial position just opened.
  const groupStateSessionRef = useRef(vm?.session?.id ?? '')
  useEffect(() => {
    const sessionId = vm?.session?.id ?? ''
    if (groupStateSessionRef.current === sessionId) return
    groupStateSessionRef.current = sessionId
    setOpenSystemGroups({})
    setSystemFacet({})
    setSystemReveal(null)
  }, [vm?.session?.id])
  useEffect(() => {
    if (!mobileToolsOpen) return
    const onKey = (event) => { if (event.key === 'Escape' && !event.defaultPrevented) { setMobileToolsOpen(false); mobileToolsRef.current?.focus() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileToolsOpen])
  useEffect(() => {
    revealTab(tabRefs.current[place])
  }, [mobile, place])

  /* ── the sidebar layout view model ──────────────────────────────────────────
     Openness is USER STATE, never a function of the reading width. `sidebarLayout`
     is the single view model when supplied (it wins for `outline`, `filters` and
     `host`); the legacy left/right rail props remain per-rail aliases that win for
     their own rail. With neither supplied the internal default opens everything.
     Reading width never writes any of this: only an explicit rail action, or zen's
     own collapse/restore, does. */
  const [internalSidebarLayout, setInternalSidebarLayout] = useState(DEFAULT_SIDEBAR_LAYOUT)
  const sidebarLayout = useMemo(() => ({
    outline: leftRailOpenProp !== undefined ? leftRailOpenProp : (sidebarLayoutProp?.outline ?? internalSidebarLayout.outline),
    filters: rightRailOpenProp !== undefined ? rightRailOpenProp : (sidebarLayoutProp?.filters ?? internalSidebarLayout.filters),
    host: sidebarLayoutProp?.host ?? internalSidebarLayout.host,
  }), [leftRailOpenProp, rightRailOpenProp, sidebarLayoutProp, internalSidebarLayout])
  const leftRailOpen = sidebarLayout.outline
  const rightRailOpen = sidebarLayout.filters

  /* The layout an explicit action starts from. Event handlers are recreated each render,
     so the current render's layout is the truth; the ref exists for the zen layout effect,
     whose deps are the zen value alone (a width change must never re-run that snapshot). */
  const sidebarLayoutRef = useRef(sidebarLayout)
  sidebarLayoutRef.current = sidebarLayout
  const zenSnapshotRef = useRef(DEFAULT_SIDEBAR_LAYOUT)
  /* starts false so a host that MOUNTS the viewer already in zen still gets the collapse. */
  const previousZenRef = useRef(false)

  /** emit the FULL layout for one explicit rail action (or zen), and own the internal copy. */
  function commitSidebarLayout(partial) {
    const current = sidebarLayoutRef.current
    const next = { ...current, ...partial }
    if (sidebarLayoutProp === undefined) setInternalSidebarLayout(next)
    if (next.outline !== current.outline && onLeftRailOpenChange) onLeftRailOpenChange(next.outline)
    if (next.filters !== current.filters && onRightRailOpenChange) onRightRailOpenChange(next.filters)
    if (onSidebarLayoutChange) onSidebarLayoutChange(next)
  }

  /* Zen snapshots the exact layout on entry, collapses all three, and restores that same
     object on exit. Driven by the VALUE change, so an uncontrolled click and a controlled
     host prop both take this one path. A width change never touches the snapshot. */
  useLayoutEffect(() => {
    if (!ledger) return
    if (previousZenRef.current === zen) return
    previousZenRef.current = zen
    if (zen) {
      zenSnapshotRef.current = { ...sidebarLayoutRef.current }
      commitSidebarLayout({ outline: false, filters: false, host: false })
    } else {
      commitSidebarLayout(zenSnapshotRef.current)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding commitSidebarLayout, recreated each render, would repeatedly overwrite the reader sidebar layout
  }, [zen, ledger])

  // Unmanaged disclosure state is session-local. Controlled hosts restore their
  // own saved map on Back and are not reset by this default behavior.
  useEffect(() => {
    if (earlierHistoryOpenProp === undefined) setEarlierHistoryOpen({})
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding earlierHistoryOpenProp or setEarlierHistoryOpen would reset disclosure state on controlled-prop or setter identity changes
  }, [vm?.session?.id])

  /* ── local (non-exposed) UI state ───────────────────────────────────────────── */
  const [copiedTurn, setCopiedTurn] = useState(null)
  const [copiedLink, setCopiedLink] = useState(false)
  // the turn being labelled: its recorded index, and the number the reader sees on it
  const [labelFor, setLabelFor] = useState(null)
  const labelAnchorRef = useRef(null)
  const [sticky, setSticky] = useState(false)
  // The session header condenses to its breadcrumb + actions row once the trace is
  // scrolled past the sticky threshold: the title and meta chips leave, so the
  // condensed timeline header does not stack under the full hero. It only condenses
  // when the stream keeps enough overflow after the released height reaches the
  // scroller; otherwise the browser would clamp scrollTop back under the threshold
  // and the hero would flicker.
  const [heroHidden, setHeroHidden] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  // An open search folds the header at once, so stepping through matches never changes the layout.
  const onList = tab === TranscriptTab.Trace && viewMode === ViewMode.List
  // on a phone the graphs need the height more than the title does
  const heroCondensed = ((heroHidden || searchOpen) && onList) || (mobile && tab === TranscriptTab.Trace && viewMode === ViewMode.Graph)
  const [matchIdx, setMatchIdx] = useState(0)
  const [searchKind, setSearchKind] = useState(SearchKind.All)
  // a narrow viewer shows the results or the transcript, never both
  const [searchReading, setSearchReading] = useState(false)
  const [searchNavigation, setSearchNavigation] = useState(0)
  const [searchReveal, setSearchReveal] = useState(null)
  /* a session-scoped temporary reveal for a turn hidden ONLY by the system category: a
     search hit or a copied anchor must be able to land on it without writing the reader's
     persisted filter choice. Ended by any filter change (the fingerprint stops matching)
     or a session switch. */
  const [systemReveal, setSystemReveal] = useState(null)
  const [openSystemGroups, setOpenSystemGroups] = useState({})
  /* Ephemeral per-kind facet selection for a system-entry group, keyed by group id. It is
     reader state for one reading: never persisted, and a group whose id changes starts
     unfiltered. */
  const [systemFacet, setSystemFacet] = useState({})
  const [searchUnrendered, setSearchUnrendered] = useState(false)
  const [searchMeasurements, setSearchMeasurements] = useState({ query: '', sections: {} })
  const [selectedSearchRange, setSelectedSearchRange] = useState(null)
  const [diffMode, setDiffMode] = useState('file')
  const [diffGroupsOpen, setDiffGroupsOpen] = useState({}) // path -> open? (default open)
  const [fileSort, setFileSort] = useState({ key: 'path', dir: 'asc' })
  /** @type {[TraceReadingPosition | null, (value: TraceReadingPosition | null) => void]} */
  const [traceReadingPosition, setTraceReadingPosition] = useState(null)

  const session = vm?.session ?? {}
  // eslint-disable-next-line react-hooks/exhaustive-deps -- stabilizing empty turns would stop the search-measurement reset effect on renders without turns
  const turns = vm?.turns ?? []

  /* ── segmented window loading ──────────────────────────────────────────────────
     A window descriptor names its covering segments in order. The viewer asks for
     each one it does not hold, in descriptor order, exactly once; once all are in
     hand the region renders whole. A window whose turns are already mounted asks
     for nothing. */
  const pendingJumpRef = useRef(null)
  const pendingSeekRef = useRef(null)
  const ackScrollRef = useRef(null)
  const windowAttemptRef = useRef({ sessionId: session.id, sequence: 0 })
  if (windowAttemptRef.current.sessionId !== session.id) windowAttemptRef.current = { sessionId: session.id, sequence: 0 }
  const [loadingSegment, setLoadingSegment] = useState(null)
  const windowRequestRef = useRef({ key: '', indexes: new Set() })
  const loadedIndexKey = loadedSegments.map((segment) => segment.index).join(',')
  const previousWindowRef = useRef(null)
  useEffect(() => {
    const previous = previousWindowRef.current
    if (windowKey && rawCoverage?.complete && activeFailure?.key === windowKey) setWindowFailure(null)
    if (!windowKey && previous?.key && previous.incomplete && previous.sessionId === session.id) {
      setWindowFailure(current => current ?? { ...previous, kind: 'window' })
    }
    if (windowKey && activeFailure?.kind === 'window' && (!previous || previous.key !== windowKey) && windowProp.anchorTurn === activeFailure.anchor) setWindowFailure(null)
    previousWindowRef.current = windowKey ? { key: windowKey, anchor: windowProp.anchorTurn, segments: windowProp.segments ?? [], sessionId: session.id, incomplete: !rawCoverage?.complete, missing: rawCoverage?.missing ?? [] } : null
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding rawCoverage.missing identity would rewrite previous window history whenever an equal missing array is recreated
  }, [windowKey, rawCoverage?.complete, session.id, windowProp, activeFailure])
  useEffect(() => {
    if (!segmentMode || !windowKey) {
      windowRequestRef.current = { key: '', indexes: new Set() }
      return
    }
    if (activeFailure) return
    if (typeof onLoadSegment !== 'function') return
    if (windowRequestRef.current.key !== windowKey) windowRequestRef.current = { key: windowKey, indexes: new Set() }
    const request = windowRequestRef.current
    const held = new Set(loadedSegments.map((segment) => segment.index))
    for (const index of windowProp.segments ?? []) {
      if (held.has(index) || windowRequestRef.current.indexes.has(index)) continue
      windowRequestRef.current.indexes.add(index)
      const fail = () => {
        if (windowRequestRef.current === request) setWindowFailure({ key: windowKey, anchor: windowProp.anchorTurn, segments: windowProp.segments ?? [], sessionId: session.id, kind: 'segment' })
      }
      try {
        const result = onLoadSegment(index)
        if (result && typeof result.then === 'function') Promise.resolve(result).catch(fail)
      } catch {
        fail()
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding loadedSegments, session.id or windowProp anchorTurn and segments identities can retry the request effect on unrelated parent renders
  }, [segmentMode, windowKey, loadedIndexKey, onLoadSegment, activeFailure, windowRetry])

  function requestWindow(anchor) {
    const attempt = ++windowAttemptRef.current.sequence
    const fail = () => {
      if (windowAttemptRef.current.sessionId === session.id && windowAttemptRef.current.sequence === attempt) setWindowFailure({ key: '', anchor, sessionId: session.id, kind: 'window' })
    }
    try {
      const result = onLoadWindow(anchor)
      if (result && typeof result.then === 'function') Promise.resolve(result).catch(fail)
    } catch {
      fail()
    }
  }

  function retryWindow() {
    if (!activeFailure) return
    const failure = activeFailure
    setWindowFailure(null)
    if (failure.kind === 'segment' && windowKey) {
      windowRequestRef.current = { key: '', indexes: new Set() }
      setWindowRetry(value => value + 1)
    } else if (typeof onLoadWindow === 'function') {
      requestWindow(failure.anchor)
    } else if (typeof onLoadSegment === 'function') {
      for (const index of failure.missing ?? []) {
        const fail = () => setWindowFailure(failure)
        try {
          const result = onLoadSegment(index)
          if (result && typeof result.then === 'function') Promise.resolve(result).catch(fail)
        } catch {
          fail()
        }
      }
    }
  }

  useEffect(() => {
    setSearchMeasurements({ query: '', sections: {} })
    setSelectedSearchRange(null)
  }, [turns, session.id])

  const turnRefs = useRef({})
  const actionRefs = useRef(new Map())
  const revealSequence = useRef(0)
  const scrollRef = useRef(null)
  // the overview card's last space and the scroll it was measured at (see holdCardShift)
  const cardHoldRef = useRef({ space: 0, top: 0, rel: 0, expected: null })
  const [graphView, setGraphView] = useState(/** @type {string | null} */ (null))
  const [graphPick, setGraphPick] = useState(null)
  const pendingSearchRef = useRef(null)
  const headerRef = useRef(null)
  const heroHeightRef = useRef(0)
  const searchInputRef = useRef(null)
  const readerDragRef = useRef(null)
  const bodyGridRef = useRef(null)
  const [readerRoom, setReaderRoom] = useState(false)
  useLayoutEffect(() => {
    const grid = bodyGridRef.current
    if (!ledger || tab !== TranscriptTab.Trace || viewMode !== ViewMode.List || !grid || readerStored === READER_FULL) { setReaderRoom(false); return undefined }
    const update = () => {
      const style = getComputedStyle(grid)
      const measure = name => {
        const probe = document.createElement('div')
        probe.style.cssText = `position:absolute;visibility:hidden;width:var(${name});`
        grid.appendChild(probe)
        const width = probe.getBoundingClientRect().width
        probe.remove()
        return width
      }
      const rail = Math.max(measure('--txn-outline-w'), measure('--txn-filters-w'))
      const lane = measure('--txn-reader-lane')
      setReaderRoom(grid.clientWidth >= Math.max(READER_MIN, readerStored) + 2 * (rail + lane))
    }
    update()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(grid)
    window.addEventListener('resize', update)
    return () => { observer?.disconnect(); window.removeEventListener('resize', update) }
  }, [ledger, readerStored, tab, viewMode])
  const railFocusRef = useRef(null)
  useLayoutEffect(() => {
    const side = railFocusRef.current
    if (!side) return
    railFocusRef.current = null
    const rail = bodyGridRef.current?.querySelector(`.txn-rail-${side}[aria-hidden="false"], .txn-rail-strip-${side}[aria-hidden="false"]`)
    rail?.querySelector('.txn-rail-collapse, .txn-rail-reopen')?.focus({ preventScroll: true })
  }, [leftRailOpen, rightRailOpen, zenActive])
  const activeTurnRef = useRef(activeTurn)
  const navigationTargetRef = useRef(null)
  useLayoutEffect(() => { activeTurnRef.current = activeTurn }, [activeTurn])
  useLayoutEffect(() => { navigationTargetRef.current = null; pendingSearchRef.current = null }, [session.id])
  /* keep the `full` snap's width current: the stream's content width changes with the window
     and with every rail opening or closing, and a reader resting at full must follow it. */
  useEffect(() => {
    if (!ledger || tab !== TranscriptTab.Trace || viewMode !== ViewMode.List) return undefined
    const stream = scrollRef.current
    if (!stream) return undefined
    const update = () => setReaderFullPx((prev) => measureReaderFull(stream) ?? prev)
    // The search only borrows room, and the column never grows past the room it has. Measuring that
    // room would draw every turn a second time, so an open search follows the window alone.
    if (!searchOpen) update()
    const observer = !searchOpen && typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(stream)
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [ledger, tab, viewMode, readerRoom, leftRailOpen, rightRailOpen, searchOpen])
  const tabRefs = useRef({})
  // Scroll only the strip: scrollIntoView would also move the host/page. The
  // canonical inset focus ring stays inside the revealed tab's border box.
  function revealTab(item) {
    const strip = item?.parentElement
    if (!item || !strip) return
    const view = strip.getBoundingClientRect(), box = item.getBoundingClientRect()
    // the strip fades over its end padding, so a tab is in view only once it clears that too
    const end = view.right - (parseFloat(getComputedStyle(strip).paddingRight) || 0)
    if (box.left < view.left) strip.scrollLeft -= view.left - box.left
    else if (box.right > end) strip.scrollLeft += box.right - end
  }
  const traceReadingPositionIdRef = useRef(0)
  /** @type {import('react').MutableRefObject<TraceReadingSnapshot | null>} */
  const latestTraceReadingSnapshotRef = useRef(null)
  const traceReadingPositionRef = useRef(null)
  const skipTraceRestoreRef = useRef(false)
  const previousTabRef = useRef(tab)
  const readingPositionSessionRef = useRef(session?.id ?? '')

  const registerRef = useCallback((id, el) => {
    if (el) turnRefs.current[id] = el
    else delete turnRefs.current[id]
  }, [])

  const scrollListenersRef = useRef(new Set())
  useEffect(() => {
    const stream = scrollRef.current
    if (!stream) return undefined
    return attachStreamScrollObserver(stream, (event) => {
      for (const listener of [...scrollListenersRef.current]) listener(event)
    })
  }, [tab, viewMode])

  useImperativeHandle(ref, () => createTranscriptScrollHandle({
    getStream: () => scrollRef.current,
    getRow: (position) => turnRefs.current[position],
    subscribe: (listener) => {
      scrollListenersRef.current.add(listener)
      return () => {
        scrollListenersRef.current.delete(listener)
      }
    },
  }), [])

  const toggleTool = (id) => setOpenTools(previous => ({ ...previous, [id]: !previous[id] }))
  const registerActionRef = useCallback((turn, where, el) => {
    const key = `${turn}:${where}`
    if (el) actionRefs.current.set(key, el)
    else actionRefs.current.delete(key)
  }, [])
  function revealAction(turn, where, { select = true, search = false, occurrence = 0, sourceOnly = false } = {}) {
    if (where !== 'body' && where !== 'thinking') {
      const call = turns.find(item => item.index === turn)?.toolCalls?.find(tool => tool.id === where || `source:${tool.sourceIndex}` === where)
      if (call) setOpenTools(previous => ({ ...previous, [toolStateKey(turn, call)]: true }))
    }
    setSearchReveal({ turn, where, select, search, occurrence, sourceOnly, sequence: ++revealSequence.current })
  }

  /* ── cooked slices off the VM ───────────────────────────────────────────────── */
  const phases = vm?.analytics?.phases ?? []
  /* A segmented viewer reads only what it has loaded. The VM's task/file/highlight
     slices may describe the whole session (the host supplies the header projection),
     so keep the entries whose turns are in the rendered regions. */
  const loadedTurnIndexes = useMemo(() => new Set(allSegmentTurns?.map((turn) => turn.index) ?? []), [allSegmentTurns])
  const tasks = useMemo(
    () => (segmentMode
      ? (vm?.tasks ?? []).filter((task) => (task.turnIndices ?? []).some((index) => loadedTurnIndexes.has(index)))
      : vm?.tasks ?? []),
    [segmentMode, vm?.tasks, loadedTurnIndexes],
  )
  const loaded = useMemo(
    () => (segmentMode ? loadedLists(directory, regions, { phases: vm?.analytics?.phases, git: vm?.session?.git }) : null),
    [segmentMode, directory, regions, vm?.analytics?.phases, vm?.session?.git],
  )
  const files = loaded?.files ?? vm?.files ?? NONE
  const diffs = loaded?.diffs ?? vm?.diffs ?? NONE
  const highlights = loaded?.highlights ?? vm?.highlights ?? NONE
  /* a list from a part of the session is not the session's: its count says so, and an empty one is
     not yet a zero */
  const annotationsByTurn = loaded?.annotationsByTurn ?? vm?.filterIndex?.annotationsByTurn ?? NO_INDEX
  const listsWhole = !loaded || loaded.whole
  const endingsKnown = useMemo(() => endingsRecorded(turns), [turns])
  const scorecardBands = vm?.analytics?.scorecardBands ?? []
  // eslint-disable-next-line react-hooks/exhaustive-deps -- stabilizing empty commits would stop visible and system-hidden turn projections recomputing when commits are absent
  const commits = session?.git?.commits ?? []
  const annotations = useMemo(
    () => loaded?.annotations ?? vm?.analytics?.patternAnnotations ?? turns.flatMap((t) => t.annotations ?? []),
    [loaded, vm?.analytics?.patternAnnotations, turns],
  )
  const toolGroupCounts = useMemo(
    () => (segmentMode ? loadedToolGroupCounts(allSegmentTurns ?? []) : vm?.filterIndex?.toolGroupCounts ?? {}),
    [segmentMode, allSegmentTurns, vm?.filterIndex?.toolGroupCounts],
  )
  const activeModel = turns.find((turn) => turn.index === activeTurn)?.effectiveModel
  /* The left rail reads the same loaded regions the trace does: its tasks, files and
     annotations come from the turns the viewer actually holds, never a whole-session
     projection. */
  const railViewModel = useMemo(
    () => (segmentMode
      ? { ...vm, tasks, files, diffs, highlights, analytics: { ...(vm?.analytics ?? {}), patternAnnotations: annotations } }
      : vm),
    [segmentMode, vm, tasks, files, diffs, highlights, annotations],
  )

  /* user-prompt → its task (a task's first turn is its user prompt). */
  const taskByFirstTurn = useMemo(() => {
    const m = new Map()
    for (const t of tasks) { const first = t.turnIndices?.[0]; if (first != null) m.set(first, t) }
    return m
  }, [tasks])

  /* ── capability-gated callbacks (an affordance is wired ONLY when its flag is true) ── */
  const canLabel = !!caps.canLabel

  /* ── filtered turn set. Each entry is the turn PROJECTED through the filters:
        a category hides its part kind inside the turn (tool cards, the thinking
        block, the text) and the turn leaves only when no part survives; tags and
        the checkpoint anchor act on the whole turn. The rules live in filters.js
        so the rail's controls and the trace cannot drift apart. ──────────────── */
  const visibleTurns = useMemo(() => {
    const { checkpoint } = filters
    const selCommit = checkpoint !== 'all' ? commits.find((c) => c.shortHash === checkpoint || c.hash === checkpoint) : null
    const ctx = {
      annotationsByTurn,
      checkpointTurn: selCommit?.turn ?? null, // adapter-joined anchor; scopes only when present
    }
    const sourceFiltersMatch = searchReveal?.sourceIndex != null && searchReveal.filterFingerprint === filterFingerprint(filters)
    const systemRevealMatch = systemReveal != null && systemReveal.sessionId === session.id && systemReveal.filterFingerprint === filterFingerprint(filters)
    return turns.map((t) => {
      // A temporary system reveal projects exactly its one turn with the system category
      // on; every other filter dimension stays the reader's, so nothing else appears.
      const effectiveFilters = systemRevealMatch && systemReveal.turn === t.index && t.role === 'system'
        ? { ...filters, categories: { ...filters.categories, system: true } }
        : filters
      const projected = projectTurn(t, effectiveFilters, ctx)
      // A deliberate source jump may temporarily reveal exactly its readable
      // call without changing the reader's persisted filter choices. A later
      // filter change or session switch ends that exception.
      if (!sourceFiltersMatch || searchReveal.sessionId !== session.id || searchReveal.turn !== t.index || !t.sourceIndexUnique) return projected
      const call = t.toolCalls?.find((tool) => tool.sourceIndex === searchReveal.sourceIndex)
      if (!call || !call.sourceIdUnique || (searchReveal.toolCallId !== undefined && searchReveal.toolCallId !== call.id)) return projected
      if (projected?.toolCalls?.some((tool) => tool.sourceIndex === call.sourceIndex)) return projected
      const base = projected ?? { ...t, content: '', displayContent: '', thinking: undefined, toolCalls: [] }
      return { ...base, toolCalls: [...(base.toolCalls ?? []), call].sort((a, b) => a.sourceIndex - b.sourceIndex) }
    }).filter((t) => t != null)
  }, [turns, filters, commits, annotationsByTurn, searchReveal, systemReveal, session.id])
  const actionLayout = useMemo(() => actionGroups(turns, visibleTurns), [turns, visibleTurns])

  /* Conversation turns. Every turn COUNT reports this set, and the contract owns the
     rule (`isConversationTurn`): a top-level user or assistant entry of text or image.
     System entries, tool rows and thinking rows are not conversation turns. The filters
     still reveal them, and each category's badge keeps its own entry count. */
  const conversationTurns = useMemo(() => turns.filter(isConversationTurn), [turns])
  const visibleConversationCount = useMemo(() => visibleTurns.filter(isConversationTurn).length, [visibleTurns])
  /* How much of the session is here while more of it is on its way. A shell painted from the outline
     is not a loaded turn. Without a recorded total there is nothing to measure against. */
  const readInFlight = loadingSegment != null || (positionedRead?.status === PositionedReadStatus.Loading && !positionedRead.failure)
  const heldConversationCount = useMemo(() => conversationTurns.filter((turn) => turn.contentState !== TurnContentState.Loading).length, [conversationTurns])
  const totalConversationCount = scope?.totalConversationTurns ?? null
  const turnsLoading = segmentMode && readInFlight && totalConversationCount != null && heldConversationCount < totalConversationCount
  const traceBadgeCount = segmentMode
    ? scope?.complete && scope.totalConversationTurns != null && visibleConversationCount === conversationTurns.length
      ? scope.totalConversationTurns
      : (allSegmentTurns ?? []).filter(isConversationTurn).length
    : conversationTurns.length
  /* The trace header's count. With a directory total the header stays in one unit while
     segments load: the total alone once every segment is held and no filter hides a held
     conversation turn, otherwise the visible count against it. Neither client count is
     compared with the total, because the adapter can drop or merge legacy turns. The
     unit agrees with the number beside it: the total in an "of" pair, as in the boundary
     caption "turn 20 of 77". */
  const traceCountText = useMemo(() => {
    /* a positioned read with nothing in hand has no count to state yet */
    if (positionedRead && loadedSegments.length === 0) return ''
    if (directory?.complete === false) {
      const refs = directory.segments ?? []
      const first = refs[0]?.conversationTurns
      const last = refs[refs.length - 1]?.conversationTurns
      if (first && last && last.before + last.count > first.before) {
        const start = first.before + 1
        const end = last.before + last.count
        return `${turnUnit(end - start + 1)} ${formatInteger(start)}${start === end ? '' : `–${formatInteger(end)}`} loaded so far`
      }
      const bytes = refs.reduce((sum, ref) => sum + (ref.byteLength || 0), 0)
      return `${formatInteger(refs.length)} ${refs.length === 1 ? 'segment' : 'segments'}, ${formatByteExtent(bytes)} loaded so far`
    }
    const total = scope?.totalConversationTurns
    if (total != null) {
      return scope.complete && visibleConversationCount === conversationTurns.length
        ? `${formatInteger(total)} ${turnUnit(total)}`
        : `${formatInteger(visibleConversationCount)} of ${formatInteger(total)} ${turnUnit(total)}`
    }
    if (segmentMode && scope && !scope.complete) return `${formatInteger(visibleConversationCount)} of ${formatInteger(scope.totalTurns)} ${turnUnit(scope.totalTurns)}`
    return visibleConversationCount === conversationTurns.length
      ? `${formatInteger(conversationTurns.length)} ${turnUnit(conversationTurns.length)}`
      : `${formatInteger(visibleConversationCount)} of ${formatInteger(conversationTurns.length)} ${turnUnit(conversationTurns.length)}`
  }, [directory?.complete, directory?.segments, segmentMode, scope, visibleConversationCount, conversationTurns.length, positionedRead, loadedSegments.length])

  /* Runs of consecutive visible system turns. Ledger-only: classic keeps its full cards, so
     there is nothing to fold there. */
  const systemGroups = useMemo(() => (ledger ? groupSystemTurns(visibleTurns) : new Map()), [ledger, visibleTurns])

  /* Where each boundary renders. A folded system-group member is not its own row. A
     between boundary normally follows the last rendered turn before the gap; when a
     held window leaves none, it renders before the first rendered turn after the gap
     so a counted boundary can never be missing from the DOM. */
  /* A positioned read's own state: still loading, or a failure with what the reader can do. A
     denied or unavailable read replaces the trace; any other failure keeps every loaded row and
     draws its notice above them. Busy is a status, not an alert: it tries again on its own. */
  const positionedFailure = positionedRead?.failure ?? null
  const positionedSettled = !positionedRead || (positionedRead.status === PositionedReadStatus.Ready && !positionedFailure)
  const positionedNotice = !positionedRead ? null
    : positionedFailure?.kind === PositionedReadFailureKind.Denied || positionedFailure?.kind === PositionedReadFailureKind.Unavailable ? (
      <div className="empty txn-read-refused" role="alert" data-read-failure={positionedFailure.kind}>
        <div className="ring"><FileText size={20} aria-hidden="true" /></div>
        <EmptyHeading>{positionedFailure.kind === PositionedReadFailureKind.Denied ? POSITIONED_READ_COPY.deniedHeading : POSITIONED_READ_COPY.unavailableHeading}</EmptyHeading>
        <p>{positionedFailure.kind === PositionedReadFailureKind.Denied ? POSITIONED_READ_COPY.deniedBody : POSITIONED_READ_COPY.unavailableBody}</p>
      </div>
    ) : positionedFailure && positionedFailure.kind !== PositionedReadFailureKind.Busy && loadedSegments.length === 0 ? (
      /* nothing in hand: the failure is the page, drawn as the empty state with its one action */
      <div className="empty txn-read-refused" role="alert" data-read-failure={positionedFailure.kind}>
        <div className="ring"><AlertTriangle size={20} aria-hidden="true" /></div>
        <EmptyHeading>{positionedFailure.kind === PositionedReadFailureKind.Stale ? POSITIONED_READ_COPY.staleHeading : POSITIONED_READ_COPY.failedHeading}</EmptyHeading>
        <p>{positionedFailureSentence(positionedFailure.kind)}</p>
        <button type="button" className="txn-read-action" onClick={() => positionedRead.retry()}>
          {positionedFailure.kind === PositionedReadFailureKind.Stale ? POSITIONED_READ_COPY.staleAction : POSITIONED_READ_COPY.retryAction}
        </button>
      </div>
    ) : positionedFailure ? (
      <div className={'txn-read-notice' + (positionedFailure.kind === PositionedReadFailureKind.Busy ? ' txn-read-notice-quiet' : '')} role={positionedFailure.kind === PositionedReadFailureKind.Busy ? 'status' : 'alert'} data-read-failure={positionedFailure.kind}>
        {positionedFailure.kind !== PositionedReadFailureKind.Busy && <AlertTriangle size={14} aria-hidden="true" />}
        <span className="txn-read-notice-text">{positionedFailureSentence(positionedFailure.kind, positionedFailure.retryAfterSeconds)}</span>
        <button type="button" className="txn-read-action" onClick={() => positionedRead.retry()}>
          {positionedFailure.kind === PositionedReadFailureKind.Stale ? POSITIONED_READ_COPY.staleAction : positionedFailure.kind === PositionedReadFailureKind.Busy ? POSITIONED_READ_COPY.busyAction : POSITIONED_READ_COPY.retryAction}
        </button>
      </div>
    ) : positionedRead.status === PositionedReadStatus.Loading && loadedSegments.length === 0 ? (
      <p className="txn-held-window" role="status" data-read-loading="true">{POSITIONED_READ_COPY.loading}</p>
    ) : null

  const boundaryPlacement = useMemo(() => {
    if (!segmentMode) return { leading: null, trailing: null, after: new Map(), before: new Map(), count: 0 }
    const isRenderedRow = (turn) => {
      const group = systemGroups.get(turn.index)
      return !group || group.owner.index === turn.index
    }
    return placeBoundaries(boundaries, visibleTurns.filter(isRenderedRow))
  }, [segmentMode, boundaries, visibleTurns, systemGroups])
  /* the turns on their way after the last one here. While only a part before it is missing, the list already ends where it will. */
  const turnsAwaited = turnsLoading && (regions.length === 0 || boundaryPlacement.trailing) ? totalConversationCount - heldConversationCount : 0


  /* A model-actions block is not a turn: only a turn that draws a card (prose, an image, or the
     system row) owns the reading position and the keyboard step. */
  const cardTurns = useMemo(
    () => visibleTurns.filter((t) => t.role === 'system' || t.contentState === TurnContentState.Loading || hasImageParts(t) || String(t.displayContent ?? t.content ?? '').trim() !== ''),
    [visibleTurns],
  )

  /* The kinds each group offers, derived from that group's own (unfiltered) members. A run of
     one kind gets no facet: the head summary already names it. */
  const systemGroupFacets = useMemo(() => {
    /** @type {Map<string, Array<{ id: string, label: string, count: number }>>} */
    const byGroup = new Map()
    for (const group of new Set(systemGroups.values())) byGroup.set(group.id, systemGroupFacetKinds(group.members))
    return byGroup
  }, [systemGroups])

  /* The navigable list: the drawn cards, with a system-entry group collapsed to one stop at
     its owner plus the members of groups the reader has opened AND the facet still shows.
     Progress, the keyboard step, the reading line, the minimap and jump-latest all read this
     one list, so a closed group is one stop and opening it adds only its visible members. */
  const navigableTurns = useMemo(() => {
    if (systemGroups.size === 0) return cardTurns
    return cardTurns.filter((turn) => {
      const group = systemGroups.get(turn.index)
      if (!group) return true
      if (group.owner.index === turn.index) return true
      if (openSystemGroups[group.id] !== true) return false
      return systemGroupFacetSelected(systemFacet[group.id], systemGroupFacetKey(turn))
    })
  }, [cardTurns, systemGroups, openSystemGroups, systemFacet])

  /* The timeline's bars: every visible turn, so a wordless tool turn whose actions ride on the
     card before it still draws in its own segment, except the members of a system group the
     navigable list folds away (a closed group stays one bar). */
  const timelineBarTurns = useMemo(() => {
    if (systemGroups.size === 0) return visibleTurns
    const stops = new Set(navigableTurns.map((turn) => turn.index))
    return visibleTurns.filter((turn) => !systemGroups.has(turn.index) || stops.has(turn.index))
  }, [visibleTurns, navigableTurns, systemGroups])

  /* Turns hidden ONLY by the system category: re-project with system on and every other
     filter unchanged. Search enumerates this set so a hit can never exist that no reveal can
     show, and an initial position can reveal one of these without writing the reader's filters. */
  const systemHiddenTurns = useMemo(() => {
    if (filters.categories?.system === true) return []
    const { checkpoint } = filters
    const selCommit = checkpoint !== 'all' ? commits.find((c) => c.shortHash === checkpoint || c.hash === checkpoint) : null
    const ctx = {
      annotationsByTurn,
      checkpointTurn: selCommit?.turn ?? null,
    }
    const revealFilters = { ...filters, categories: { ...filters.categories, system: true } }
    const shown = new Set(visibleTurns.map((turn) => turn.index))
    return turns.map((turn) => projectTurn(turn, revealFilters, ctx)).filter((turn) => turn != null && !shown.has(turn.index))
  }, [turns, filters, commits, annotationsByTurn, visibleTurns])
  const readerAnchor = useReaderWidthAnchor({ readerPx, scrollRef, activeTurnRef, turnRefs, actionRefs, actionLayout, visibleTurns, ledger, sessionId: session.id, tab, viewMode, searchOpen, onSettle: () => { if (scrollRef.current) syncScrollChrome(scrollRef.current) } })
  const turnNotes = useTurnNotes({ notes, sessionId: session.id, complete: !segmentMode || scope?.complete === true, hidden: searchOpen, turns, visibleTurns, systemGroups, anchorHref, readerAnchor, scrollRef, copied: copiedTurn, onCopy: allowClipboard ? copyAnchor : undefined })
  useEffect(() => {
    readerDragRef.current = null
    setReaderDragWidth(null)
    return () => { readerDragRef.current = null }
  }, [session.id, tab, viewMode])

  const readTraceReadingSnapshot = useCallback(() => {
    const sc = scrollRef.current
    if (!sc) return null
    const activeElement = typeof document !== 'undefined' ? document.activeElement : null
    const focusedAnchor = activeElement instanceof Element ? activeElement.closest('.txn-anchor[data-turn-control]') : null
    return {
      sessionId: session?.id ?? '',
      scrollTop: sc.scrollTop,
      // the overview card above the turns, so a restore without it (or with it grown) lands on the same text
      cardSpace: overviewCardSpace(sc),
      focusOrigin: focusedAnchor && sc.contains(focusedAnchor)
        ? { kind: 'descendant', turnIndex: Number(focusedAnchor.getAttribute('data-turn-control')), control: 'anchor' }
        : activeElement === sc
          ? { kind: 'scroller' }
          : { kind: 'tab' },
    }
  }, [session?.id])

  const armTraceReadingPosition = useCallback((snapshot) => {
    if (!snapshot || snapshot.sessionId !== (session?.id ?? '') || traceReadingPositionRef.current != null) return
    traceReadingPositionIdRef.current += 1
    const nextPosition = {
      ...snapshot,
      requestKey: `trace-reading-position-${traceReadingPositionIdRef.current}`,
      restoreRequested: false,
    }
    traceReadingPositionRef.current = nextPosition
    setTraceReadingPosition(nextPosition)
  }, [session?.id])

  const captureTraceReadingPosition = useCallback(() => {
    if (tab !== TranscriptTab.Trace || viewMode !== ViewMode.List) return
    // A deliberate turn jump may temporarily remount the trace at another
    // location. Keep the original reading position until the user explicitly
    // selects full trace; an intermediate tab departure must not replace it.
    armTraceReadingPosition(readTraceReadingSnapshot())
  }, [armTraceReadingPosition, readTraceReadingSnapshot, tab, viewMode])

  /* Opening the menu beside the tabs moves the focus into it, so where the reader was is noted
     first. Nothing is kept for them until they choose a place: they may close the menu and read on. */
  const moreRef = useRef(null)
  const moreFocusRef = useRef(null)
  const selectFromMore = (next) => {
    const snapshot = tab === TranscriptTab.Trace && viewMode === ViewMode.List ? readTraceReadingSnapshot() : null
    if (snapshot && moreFocusRef.current) armTraceReadingPosition({ ...snapshot, focusOrigin: moreFocusRef.current })
    moreFocusRef.current = null
    selectTab(next)
  }

  // A turn opened from a graph is where the reader now is, so an older place must not come back.
  const forgetTraceReadingPosition = () => {
    traceReadingPositionRef.current = null
    setTraceReadingPosition(null)
  }

  const requestTraceReadingPosition = useCallback(() => {
    const savedPosition = traceReadingPositionRef.current
    if (!savedPosition || savedPosition.sessionId !== (session?.id ?? '') || savedPosition.restoreRequested) return
    const requestedPosition = { ...savedPosition, restoreRequested: true }
    traceReadingPositionRef.current = requestedPosition
    setTraceReadingPosition(requestedPosition)
    setViewMode(ViewMode.List)
  }, [session?.id, setViewMode])

  // Reading position is ephemeral to one transcript. Clear every mutable copy
  // before a newly supplied session can arm or request restoration.
  useLayoutEffect(() => {
    const sessionId = session?.id ?? ''
    if (readingPositionSessionRef.current === sessionId) return
    readingPositionSessionRef.current = sessionId
    latestTraceReadingSnapshotRef.current = null
    traceReadingPositionRef.current = null
    traceReadingPositionIdRef.current = 0
    skipTraceRestoreRef.current = false
    previousTabRef.current = tab
    setTraceReadingPosition(null)
  }, [session?.id, tab])

  // Keep a last-known trace snapshot so a controlled parent can change tabs
  // without giving this component a pointer or keyboard event to intercept.
  useLayoutEffect(() => {
    if (tab !== TranscriptTab.Trace || viewMode !== ViewMode.List) return
    const snapshot = readTraceReadingSnapshot()
    if (snapshot) latestTraceReadingSnapshotRef.current = snapshot
  }, [readTraceReadingSnapshot, tab, viewMode, visibleTurns])

  // Internal activation captures before the tab unmounts the trace. This
  // layout fallback covers the public controlled-tab path, where a parent can
  // replace activeTab without an event originating inside this component.
  useLayoutEffect(() => {
    if (previousTabRef.current === TranscriptTab.Trace && tab !== TranscriptTab.Trace) {
      armTraceReadingPosition(latestTraceReadingSnapshotRef.current)
    } else if (previousTabRef.current !== TranscriptTab.Trace && tab === TranscriptTab.Trace && activeTabProp !== undefined) {
      if (skipTraceRestoreRef.current) skipTraceRestoreRef.current = false
      else requestTraceReadingPosition()
    }
    previousTabRef.current = tab
  }, [activeTabProp, armTraceReadingPosition, requestTraceReadingPosition, tab])

  const selectTab = useCallback((nextTab) => {
    if (nextTab === TranscriptTab.Trace) {
      requestTraceReadingPosition()
    } else {
      captureTraceReadingPosition()
    }
    setTab(nextTab)
  }, [captureTraceReadingPosition, requestTraceReadingPosition, setTab])

  const selectPlace = (next) => {
    if (next === GRAPHS_PLACE) {
      captureTraceReadingPosition()
      if (tab !== TranscriptTab.Trace) {
        // a host that holds the tab sees it turn to `trace`; that is not a return to the reading place
        if (activeTabProp !== undefined) skipTraceRestoreRef.current = true
        setTab(TranscriptTab.Trace)
      }
      setViewMode(ViewMode.Graph)
      return
    }
    if (next === TranscriptTab.Trace) setViewMode(ViewMode.List)
    selectTab(next)
  }

  const applyInitialPosition = useCallback((position) => {
    if (position.kind === 'tool-call') {
      const owners = turns.filter(turn => turn.index === position.turnIndex)
      const owner = owners[0]
      const tool = owner?.toolCalls?.find(call => call.sourceIndex === position.toolCallIndex)
      if (owners.length !== 1 || !owner.sourceIndexUnique || !tool || !tool.sourceIdUnique || (position.toolCallId !== undefined && position.toolCallId !== tool.id)) return 'discarded'
      const key = toolStateKey(owner.index, tool)
      if (!tool.id && turns.some(turn => turn.toolCalls?.some(call => call.id === key))) return 'discarded'
      if (tab !== TranscriptTab.Trace) { skipTraceRestoreRef.current = true; setTab(TranscriptTab.Trace); return 'pending' }
      if (viewMode !== ViewMode.List) { setViewMode(ViewMode.List); return 'pending' }
      if (!scrollRef.current) return 'pending'
      selectTurn(owner.index)
      setOpenTools(previous => ({ ...previous, [key]: true }))
      setSearchReveal({ turn: owner.index, where: `source:${position.toolCallIndex}`, sourceIndex: position.toolCallIndex, toolCallId: position.toolCallId, sessionId: session.id, filterFingerprint: filterFingerprint(filters), select: false, focus: true, sequence: ++revealSequence.current })
      return 'applied'
    }
    const sc = scrollRef.current
    /* A deep link to a turn in an unloaded segment asks for that turn's window. */
    if (position.kind === 'turn' && segmentMode && !turns.some((turn) => turn.index === position.turnIndex) && typeof onLoadWindow === 'function') {
      if (pendingJumpRef.current !== position.turnIndex) {
        pendingJumpRef.current = position.turnIndex
        requestWindow(position.turnIndex)
      }
      return 'pending'
    }
    // A turn hidden only by the system category is not mounted; reveal it temporarily and
    // let the readiness pass retry once it is present. The reader's filters are untouched.
    if (position.kind === 'turn' && systemHiddenTurns.some((turn) => turn.index === position.turnIndex)) {
      setSystemReveal({ turn: position.turnIndex, sessionId: session.id, filterFingerprint: filterFingerprint(filters), sequence: ++revealSequence.current })
      return 'pending'
    }
    const el = position.kind === 'turn' ? turnRefs.current[position.turnIndex] : null
    const result = transcriptInitialPositionReadiness(position, {
      authoritativeTurnIndices: turns.map((turn) => turn.index),
      renderedTurnIndices: visibleTurns.map((turn) => turn.index),
      viewReady: tab === TranscriptTab.Trace && viewMode === ViewMode.List,
      scrollerReady: sc != null,
      targetReady: position.kind === 'top' || el != null,
    })
    if (result !== 'applied') return result

    if (position.kind === 'top') {
      navigationTargetRef.current = null
      sc.scrollTo({ top: 0, behavior: 'auto' })
      latestTraceReadingSnapshotRef.current = readTraceReadingSnapshot()
      return 'applied'
    }

    // The link names this turn, so the counter and the rail do too, wherever on screen it comes to rest.
    // The scrolls of the landing and of the page settling keep it; the reader's own scroll releases it.
    selectTurn(position.turnIndex, { report: activeTurnRef.current !== position.turnIndex })
    // the turns a jump to it was waiting for are here, and this is that landing
    if (pendingJumpRef.current === position.turnIndex) pendingJumpRef.current = null

    const projected = visibleTurns.find(turn => turn.index === position.turnIndex)
    const location = ledger && !String(projected?.displayContent ?? projected?.content ?? '').trim() ? actionLayout.locations.get(position.turnIndex) : null
    const group = openGroupForTurn(position.turnIndex)
    if (location) revealAction(position.turnIndex, location.where, { select: false })
    else if (group) {
      // The member's own anchor, after the fold commits. The fold's own height motion
      // changes the scroller's anchor while it runs, so measure and scroll once that
      // motion settles; scrolling on the first frame lands the member one fold-height off.
      requestAnimationFrame(() => {
        const memberEl = turnRefs.current[position.turnIndex]
        if (!memberEl) return
        const scrollToMember = () => {
          if (!memberEl.isConnected) return
          sc.scrollTo({ top: turnScrollTop(sc, memberEl), behavior: 'auto' })
          latestTraceReadingSnapshotRef.current = readTraceReadingSnapshot()
        }
        const fold = memberEl.closest('.txn-systemgroup')?.querySelector('.txn-disclosure')
        const motion = fold?.getAnimations?.() ?? []
        if (motion.length) Promise.allSettled(motion.map((animation) => animation.finished)).then(scrollToMember)
        else scrollToMember()
      })
    }
    // Only the reading stream moves; scrollIntoView also scrolls clipped layout ancestors.
    else sc.scrollTo({ top: turnScrollTop(sc, el), behavior: 'auto' })
    latestTraceReadingSnapshotRef.current = readTraceReadingSnapshot()
    return 'applied'
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding onLoadWindow, openGroupForTurn, requestWindow, revealAction, segmentMode or selectTurn can recreate the restoration callback and retrigger position readiness
  }, [readTraceReadingSnapshot, tab, turns, viewMode, visibleTurns, systemHiddenTurns, ledger, actionLayout, setTab, setViewMode, setOpenTools, filters, session.id, systemGroups])

  const applyTraceReadingPosition = useCallback((position) => {
    const target = traceReadingPositionRef.current ?? traceReadingPosition
    if (!target || target.sessionId !== (session?.id ?? '') || position.requestKey !== target.requestKey) return 'discarded'
    const sc = scrollRef.current
    const result = transcriptInitialPositionReadiness(position, {
      authoritativeTurnIndices: turns.map((turn) => turn.index),
      renderedTurnIndices: visibleTurns.map((turn) => turn.index),
      viewReady: tab === TranscriptTab.Trace && viewMode === ViewMode.List,
      scrollerReady: sc != null,
      targetReady: true,
    })
    if (result !== 'applied') return result

    const restoredTop = target.scrollTop > 0 ? Math.max(0, target.scrollTop + overviewCardSpace(sc) - (target.cardSpace ?? 0)) : 0
    sc.scrollTo({ top: restoredTop, behavior: 'auto' })
    cardHoldRef.current = { space: overviewCardSpace(sc), top: sc.scrollTop, rel: turnsStart(sc) - sc.scrollTop, expected: null }
    if (target.focusOrigin.kind === 'scroller') sc.focus({ preventScroll: true })
    else if (target.focusOrigin.kind === 'descendant') {
      const idx = target.focusOrigin.turnIndex
      const group = openGroupForTurn(idx)
      const focusAnchor = () => {
        const turn = turnRefs.current[idx]
        const control = turn?.querySelector?.(`.txn-anchor[data-turn-control="${idx}"]`)
        ;(control ?? tabRefs.current.trace)?.focus({ preventScroll: true })
      }
      // A grouped member is inert until its group opens; focus on the next frame.
      if (group) requestAnimationFrame(focusAnchor)
      else focusAnchor()
    } else tabRefs.current.trace?.focus({ preventScroll: true })
    latestTraceReadingSnapshotRef.current = {
      scrollTop: sc.scrollTop,
      cardSpace: overviewCardSpace(sc),
      focusOrigin: target.focusOrigin,
    }
    traceReadingPositionRef.current = null
    setTraceReadingPosition(null)
    return 'applied'
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding openGroupForTurn, recreated each render, can retrigger reading-position readiness and scroll restoration
  }, [session?.id, tab, traceReadingPosition, turns, viewMode, visibleTurns, segmentMode, onLoadWindow])

  useTranscriptInitialPosition({
    sessionId: session?.id,
    initialPosition: initialPositionProp,
    legacyInitialPosition: activeTurnProp == null ? null : { kind: 'turn', turnIndex: activeTurnProp },
    readiness: [tab, viewMode, turns, visibleTurns],
    apply: applyInitialPosition,
  })

  useTranscriptInitialPosition({
    sessionId: session?.id,
    initialPosition: traceReadingPosition?.restoreRequested ? { kind: 'top', requestKey: traceReadingPosition.requestKey } : null,
    readiness: [traceReadingPosition?.restoreRequested, traceReadingPosition?.requestKey, tab, viewMode, turns, visibleTurns],
    apply: applyTraceReadingPosition,
  })

  /* Category + tool-group counts the FiltersRail shows. Category counts are
     turn-based and disjoint (see filters.js) so each badge counts exactly the
     turns its own checkbox hides. */
  const counts = useMemo(() => ({
    categories: categoryCounts(turns),
    toolGroups: toolGroupCounts,
  }), [turns, toolGroupCounts])

  /* The "clear (N)" badge counts how many choices deviate from the canonical default.
     The rule lives in filters.js beside the default it compares against, so the rail's
     fallback and this count cannot drift. */
  const filtersActive = countActiveFilters(filters)

  /* A session read in pieces is whole once every piece is in hand, or once the host has read the
     stored copy. Until then nothing here is presented as the session's own total. */
  const storedCopy = segmentMode && !scope?.complete && wholeDocument?.status.wire === WholeDocumentStatus.Ready.wire ? wholeDocument.viewModel ?? null : null
  const positionedRows = turns.some((turn) => turn.position !== undefined)
  const wholeRead = useMemo(() => (storedCopy && positionedRows ? atServedPositions(storedCopy) : storedCopy), [storedCopy, positionedRows])
  const partial = segmentMode && !scope?.complete && !wholeRead
  const graphOpen = tab === TranscriptTab.Trace && viewMode === ViewMode.Graph && !searchOpen
  const graphsShown = ownGraphs && graphOpen
  const insightNeeded = graphsShown || (onList && (searchOpen || (mobile && showOverview)))
  const insight = useMemo(
    () => (insightNeeded ? sessionInsight(wholeRead ?? railViewModel) : null),
    [insightNeeded, wholeRead, railViewModel],
  )
  /* The graphs draw the whole session, so opening them asks for the rest of it. A failed read stays
     failed until the reader asks again; the graphs then draw the loaded part and say so. */
  const wholeStatus = wholeDocument?.status.wire
  const readWhole = wholeDocument?.load
  useEffect(() => {
    if (graphsShown && partial && wholeStatus === WholeDocumentStatus.Idle.wire) readWhole?.()
  }, [graphsShown, partial, wholeStatus, readWhole])
  const graphsWait = partial && !!wholeDocument && wholeStatus !== WholeDocumentStatus.Failed.wire
  // a pick belongs to one session, and to the turns it names
  const picked = graphPick?.session === session.id ? graphPick : null
  const pickedSteps = useMemo(() => (picked ? new Set(picked.steps) : null), [picked])
  const partialRead = partial ? { loaded: conversationTurns.length, total: scope?.totalConversationTurns ?? null, wholeDocument } : undefined
  // search reaches past the loaded turns only when the host can bring a match in
  const searchesPart = wholeRead !== null && typeof onLoadWindow !== 'function'
  const searchRead = searchesPart ? { loaded: conversationTurns.length, total: scope?.totalConversationTurns ?? null } : partialRead

  /* search matches: substring across turn content + tool previews/output. */
  const unloadedTurns = useMemo(() => {
    if (!wholeRead || typeof onLoadWindow !== 'function') return []
    const ctx = { annotationsByTurn: wholeRead.filterIndex?.annotationsByTurn ?? {}, checkpointTurn: null }
    return wholeRead.turns.filter((turn) => !loadedTurnIndexes.has(turn.index)).map((turn) => projectTurn(turn, filters, ctx)).filter((turn) => turn != null)
  }, [wholeRead, onLoadWindow, loadedTurnIndexes, filters])
  const searchedTurns = useMemo(
    () => (unloadedTurns.length ? [...visibleTurns, ...unloadedTurns].sort((a, b) => a.index - b.index) : visibleTurns),
    [visibleTurns, unloadedTurns],
  )
  const allMatches = useMemo(
    () => searchMatches({ query, turns: searchedTurns, hiddenTurns: systemHiddenTurns, measured: searchMeasurements.query === query ? searchMeasurements.sections : {} }),
    [query, searchedTurns, systemHiddenTurns, searchMeasurements],
  )
  const searchCounts = useMemo(() => matchCounts(allMatches), [allMatches])
  // a kind the query no longer finds falls back to every match, never to an empty list
  const activeKind = searchCounts.get(searchKind) ? searchKind : SearchKind.All
  const matches = useMemo(() => matchesOfKind(allMatches, activeKind), [allMatches, activeKind])
  const matchAt = Math.max(0, Math.min(matchIdx, matches.length - 1))
  const currentMatch = matches[matchAt]
  const results = useMemo(() => (searchOpen ? searchResults(matches, [...searchedTurns, ...systemHiddenTurns]) : []), [searchOpen, matches, searchedTurns, systemHiddenTurns])
  const markedTurns = useMemo(() => new Set(matches.map((match) => match.turn)), [matches])
  const searching = searchOpen && query.trim() !== ''
  const matchStep = currentMatch && insight?.steps.find((step) => step.turns.some((turn) => turn.index === currentMatch.turn))
  const matchTurn = currentMatch && results.findLast((result) => result.first <= matchAt)?.turn

  /* ── the overview card ─────────────────────────────────────────────────────────
     The conversation comes first, so on a wide viewer the overview is only among the graphs. On a
     compact one it is also the first thing in the transcript's own scroller: one closed line that
     opens in place and scrolls away with the turns. At every width that line is where a session that
     is loaded in part says so, and offers the rest. */
  const cardShown = onList && showOverview && !searchOpen && !zenActive && positionedSettled && turns.length > 0
    && (partial ? !!wholeDocument : mobile && hasOverview(insight))
  /* The card sits above the turns inside the transcript's own scroller, so it appearing, leaving
     (search, zen, a positioned read settling) or changing height (hide, show, the rest of a session
     arriving) would move the text being read. Hold the text still: correct the scroll by the change
     in the card's space, unless the browser's own scroll anchoring already has. A reader at the top
     stays at the top and sees the card. */
  const holdCardShift = useCallback(() => {
    const sc = scrollRef.current
    const hold = cardHoldRef.current
    if (!sc) { hold.space = 0; return }
    const card = sc.querySelector(':scope > .txn-overview-card')
    // no card now and none before: nothing to hold, and no layout read
    if (!card && hold.space === 0) return
    const space = card ? overviewCardSpace(sc) : 0
    // where the turns start, against the scroll: what the reader sees stays put while this does
    const start = turnsStart(sc)
    if (space !== hold.space && hold.top > 0) {
      // a card that has just appeared stands where the turns started
      const rel = hold.space === 0 ? card.offsetTop - hold.top : hold.rel
      const wanted = Math.max(0, start - rel)
      if (Math.abs(sc.scrollTop - wanted) > 1) {
        sc.scrollTop = wanted
        const expected = sc.scrollTop
        hold.expected = expected
        // a write the browser clamps sends no scroll event; never swallow a later real scroll
        requestAnimationFrame(() => requestAnimationFrame(() => { if (hold.expected === expected) hold.expected = null }))
      }
    }
    hold.space = space
    hold.top = sc.scrollTop
    hold.rel = start - sc.scrollTop
  }, [])
  useLayoutEffect(holdCardShift)
  // observed from layout, so a height the card settles to on the next frame is held too
  useLayoutEffect(() => {
    const card = cardShown ? scrollRef.current?.querySelector(':scope > .txn-overview-card') : null
    if (!card || typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver(holdCardShift)
    // the border box: a change of padding alone moves the turns too
    observer.observe(card, { box: 'border-box' })
    return () => observer.disconnect()
  }, [cardShown, overviewOpen, holdCardShift])
  const progress = useMemo(() => {
    // a turn drawn inside another card, or folded away, counts as the card it is in
    const idx = navigableTurns.findLastIndex((t) => t.index <= activeTurn)
    return { cur: Math.max(1, idx + 1), total: navigableTurns.length }
  }, [activeTurn, navigableTurns])
  /* The bottom bar's quiet row is host opt-in: a host that wants the shortcut hint or the position
     counter passes `footer` with that flag; both stay out of the surface by default. */
  const footerHints = footer?.hints === true
  const footerProgress = footer?.progress === true && tab === TranscriptTab.Trace && viewMode === ViewMode.List && navigableTurns.length > 0

  /* ── navigation + interactions (effects/handlers only; safe under static render) ── */
  function selectTurn(idx, { report = true } = {}) {
    readerAnchor.clear()
    activeTurnRef.current = idx
    navigationTargetRef.current = idx
    if (report) setActiveTurn(idx)
  }
  function releaseTurnNavigation() {
    readerAnchor.clear()
    navigationTargetRef.current = null
  }
  /* A member of a system-entry group resolves to its owner for selection and readiness, but a
     landing still targets the member's own anchor.
     Landing on a folded member also releases a facet that would hide it: the reader asked to
     reach THAT record (a search hit, a copied anchor, an initial position), so a remembered
     per-group narrowing must not make the target unreachable. */
  function openGroupForTurn(idx) {
    const group = systemGroups.get(idx)
    // The owner IS the group's one stop, so landing on it leaves the group closed; landing on
    // a folded member opens the group so that member can be reached.
    if (group && group.owner.index !== idx) {
      setOpenSystemGroups((previous) => (previous[group.id] ? previous : { ...previous, [group.id]: true }))
      setSystemFacet((previous) => (previous[group.id] ? { ...previous, [group.id]: {} } : previous))
    }
    return group
  }
  function jumpTo(idx, { switchTab = true } = {}) {
    if (switchTab && tab !== TranscriptTab.Trace) {
      skipTraceRestoreRef.current = true
      setTab(TranscriptTab.Trace)
    }
    setViewMode(ViewMode.List)
    /* A jump to a turn the viewer has not loaded asks the host for that turn's window
       descriptor. The window's covering segments arrive through onLoadSegment; the
       pending effect below lands the reader once they are mounted. */
    if (segmentMode && !turns.some((turn) => turn.index === idx) && typeof onLoadWindow === 'function') {
      pendingJumpRef.current = idx
      selectTurn(idx)
      requestWindow(idx)
      return
    }
    const group = openGroupForTurn(idx)
    // A closed group is one stop at its owner; once opened, its members are stops of their own.
    const groupOpen = group ? openSystemGroups[group.id] === true : false
    const owner = group && !groupOpen ? group.owner.index : idx
    selectTurn(owner)
    const projected = visibleTurns.find(turn => turn.index === owner)
    const location = ledger && !String(projected?.displayContent ?? projected?.content ?? '').trim() ? actionLayout.locations.get(owner) : null
    if (location) { revealAction(owner, location.where); return }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (navigationTargetRef.current !== owner) return
        // The group's fold commits before this frame, so a member inside it is laid out now.
        const el = turnRefs.current[idx] ?? turnRefs.current[owner]
        const sc = scrollRef.current
        if (el && sc) {
          const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
          sc.scrollTo({ top: turnScrollTop(sc, el), behavior: reduce ? 'auto' : 'smooth' })
        }
      })
    }
  }
  /* Land a jump once its window's covering segments are mounted. */
  useEffect(() => {
    const target = pendingJumpRef.current
    if (target == null) return
    if (!turns.some((turn) => turn.index === target)) return
    pendingJumpRef.current = null
    jumpTo(target, { switchTab: false })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding jumpTo, recreated each render, would retry a pending jump on unrelated renders
  }, [turns])
  /* A requested segment (boundary, timeline, window) arrives as new props. Hold the
     reader's turn when content is prepended: remember the reading line, then correct
     the scroll offset against the same turn after layout. */
  useLayoutEffect(() => {
    const pending = ackScrollRef.current
    if (!pending) return
    ackScrollRef.current = null
    const sc = scrollRef.current
    if (!sc || tab !== TranscriptTab.Trace || viewMode !== ViewMode.List) return
    const el = turnRefs.current[pending.turnIndex]
    if (!el) return
    sc.scrollTop = el.offsetTop - pending.offset
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding tab or viewMode would restore the pending scroll when switching views instead of on loaded turns
  }, [loadedIndexKey, turns])
  useEffect(() => { setLoadingSegment(null) }, [loadedIndexKey])
  function captureReadingAnchor() {
    const sc = scrollRef.current
    if (!sc || typeof document === 'undefined') return null
    const anchor = navigableTurns.find((turn) => {
      const el = turnRefs.current[turn.index]
      return el && el.offsetTop + el.offsetHeight > sc.scrollTop
    }) ?? navigableTurns[0]
    const el = anchor ? turnRefs.current[anchor.index] : null
    /* the anchor's distance from the viewport top; restoring `offsetTop - offset`
       puts the same turn back at the same place after the prepend shifts the offsets */
    return el ? { turnIndex: anchor.index, offset: el.offsetTop - sc.scrollTop } : null
  }
  function loadSegmentAt(index, { prepend = false, onSettle } = {}) {
    if (typeof onLoadSegment !== 'function' || index == null || index < 0) return
    if (prepend) {
      const anchor = captureReadingAnchor()
      if (anchor) ackScrollRef.current = anchor
    }
    const result = onLoadSegment(index)
    if (result && typeof result.then === 'function') {
      setLoadingSegment(index)
      const settle = (ok) => () => {
        setLoadingSegment((current) => (current === index ? null : current))
        onSettle?.(ok)
      }
      Promise.resolve(result).then(settle(true), settle(false))
    }
  }
  function loadBoundary(boundary) {
    loadSegmentAt(boundary?.loadSegment, { prepend: boundary?.side === 'older' || boundary?.side === 'between' })
  }
  /* A press on a hollow timeline segment. A rendered segment jumps to its first navigable turn;
     a loaded segment held back by an incomplete window waits for the window; otherwise the
     segment is requested once through the boundary's own load path, so its in-stream control
     shows the same loading state. A request in flight, or a seek already waiting on this
     segment, asks for nothing. A rejected load clears the waiting seek so a second press retries;
     a load that resolves without the segment rendering marks the seek settled, so a second press
     asks again instead of waiting forever. `landing` picks the segment's first or last navigable
     turn; a seek that lands last (an arrow key moving back) loads as a prepend, so the reading
     anchor holds while the older turns arrive above it. */
  function seekSegment(ordinal, landing = SegmentLanding.First) {
    if (!Number.isInteger(ordinal) || ordinal < 0) return
    if (renderedIndexes.has(ordinal)) {
      /* the timeline never offers a rendered segment (it draws it as loaded), so `landing` is
         unreachable here today; it is passed so a future caller lands where it asked */
      const target = segmentSeekTarget(ordinal, navigableTurns, true, landing)
      if (target != null) jumpTo(target, { switchTab: false })
      return
    }
    if (loadedSegments.some((segment) => segment.index === ordinal)) {
      pendingSeekRef.current = { index: ordinal, held: true, landing }
      return
    }
    if (typeof onLoadSegment !== 'function') return
    const waiting = pendingSeekRef.current
    if (loadingSegment === ordinal || (waiting?.index === ordinal && !waiting.settled)) return
    pendingSeekRef.current = { index: ordinal, held: false, landing }
    loadSegmentAt(ordinal, {
      prepend: landing === SegmentLanding.Last,
      onSettle: (ok) => {
        const current = pendingSeekRef.current
        if (current?.index !== ordinal) return
        if (ok) current.settled = true
        else pendingSeekRef.current = null
      },
    })
  }
  useEffect(() => {
    const pending = pendingSeekRef.current
    if (!pending) return
    /* a held seek ends when its window fails, or is released without rendering the segment */
    if (pending.held && activeFailure) { pendingSeekRef.current = null; return }
    if (!renderedIndexes.has(pending.index)) {
      if (pending.held && !(windowProp?.segments ?? []).includes(pending.index)) pendingSeekRef.current = null
      return
    }
    const target = segmentSeekTarget(pending.index, navigableTurns, true, pending.landing)
    pendingSeekRef.current = null
    if (target != null) jumpTo(target, { switchTab: false })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding jumpTo, recreated each render, would retry a pending seek on unrelated renders
  }, [navigableTurns, renderedIndexes, activeFailure, windowKey])
  function stepTurn(dir) {
    const ids = (navigableTurns.length ? navigableTurns : visibleTurns).map((t) => t.index)
    const cur = ids.indexOf(activeTurnRef.current)
    if (cur < 0) {
      // Search may select a wordless source whose actions render in another card.
      // Step around that source in transcript order, never around its group owner.
      const source = turns.findIndex(turn => turn.index === activeTurnRef.current)
      const eligible = new Set(ids)
      const candidates = dir > 0 ? turns.slice(source + 1) : turns.slice(0, source).reverse()
      const next = candidates.find(turn => eligible.has(turn.index))?.index ?? ids[dir > 0 ? ids.length - 1 : 0]
      if (next != null && next !== activeTurnRef.current) jumpTo(next, { switchTab: false })
      return
    }
    const next = Math.max(0, Math.min(ids.length - 1, cur + dir))
    if (ids[next] != null && ids[next] !== activeTurnRef.current) jumpTo(ids[next], { switchTab: false })
  }
  function copyAnchor(idx) {
    setCopiedTurn(idx)
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      // Hosts with real routes supply anchorHref so a copied turn link is a
      // working permalink; a root-relative return is absolutized against the
      // page so the clipboard always holds something shareable. The bare
      // '#turn-N' default is the demo's (no router to link into).
      let text = '#turn-' + idx
      if (anchorHref) {
        const href = anchorHref(idx)
        text = href.startsWith('/') && typeof window !== 'undefined'
          ? window.location.origin + href
          : href
      }
      navigator.clipboard.writeText(text).catch(() => {})
    }
    setTimeout(() => setCopiedTurn((c) => (c === idx ? null : c)), 1500)
  }
  function copyLink() {
    setCopiedLink(true)
    callbacks.onCopyLink && callbacks.onCopyLink()
    setTimeout(() => setCopiedLink(false), 1500)
  }
  function toggleLabel(index, button, turn) {
    labelAnchorRef.current = button
    setLabelFor((open) => (open?.index === index ? null : { index, turnLabel: turn.numberAbsent ? undefined : turn.label }))
  }
  function saveLabel(outcome, flag) {
    if (labelFor == null) return
    const label = { outcome, flag }
    setSavedLabels({ ...savedLabels, [labelFor.index]: label })
    callbacks.onLabel && callbacks.onLabel(labelFor.index, label)
    setLabelFor(null)
  }
  function syncScrollChrome(sc) {
    const pinned = sc.scrollTop > STICKY_SCROLL_THRESHOLD
    setSticky(pinned)
    const header = headerRef.current
    // Measure the EXPANDED hero only: while condensed the header still has the
    // breadcrumb row's height, and adopting that smaller figure would loosen the
    // release guard mid-flight. Subtract the header's released height and add
    // back the sticky disclosure's height so flex scroller growth never
    // double-subtracts the released header against the expanded baseline.
    const headerMoving = header?.getAnimations?.({ subtree: true }).some(animation => animation.playState === runningAnimation)
    if (header && header.offsetHeight > 0 && !header.closest('.txn-app-condensed') && !headerMoving) {
      heroHeightRef.current = header.offsetHeight
    }
    const stickyDisclosure = sc.closest?.('.txn-trace')?.querySelector?.('.txn-sticky-disclosure')
    const stickyConsumed = stickyDisclosure?.offsetHeight ?? 0
    const releasedByHeader = header && heroHeightRef.current > 0
      ? Math.max(0, heroHeightRef.current - header.offsetHeight)
      : 0
    const expandedClientHeight = sc.clientHeight - releasedByHeader + stickyConsumed
    const overflowAfterRelease = sc.scrollHeight - expandedClientHeight - heroHeightRef.current
    const focusInHeader = !!header && typeof document !== 'undefined' && header.contains(document.activeElement)
    setHeroHidden(pinned && !focusInHeader && overflowAfterRelease > STICKY_SCROLL_THRESHOLD + HERO_RELEASE_SLACK)
  }
  function onScroll() {
    const sc = scrollRef.current
    if (!sc) return
    const hold = cardHoldRef.current
    // the card's own correction is not the reader scrolling: it keeps every held turn and anchor
    if (hold.expected != null && Math.abs(sc.scrollTop - hold.expected) < 1) { hold.expected = null; syncScrollChrome(sc); return }
    hold.expected = null
    const fromTop = hold.top === 0
    hold.top = sc.scrollTop
    // a scroll that does not change the card (the reader's own, or the browser's anchoring) moves the held place;
    // from the top there was no place to hold, so a scroll in the frame the card opens in is the reader's
    if (hold.space > 0 && (fromTop || overviewCardSpace(sc) === hold.space)) hold.rel = turnsStart(sc) - sc.scrollTop
    latestTraceReadingSnapshotRef.current = readTraceReadingSnapshot()
    if (readerAnchor.skipScroll(sc)) return
    syncScrollChrome(sc)
    // A requested turn may never reach the reading line at a scroll boundary. Keep that
    // selection through the smooth scroll; a real wheel, touch or scrollbar gesture releases it.
    if (navigationTargetRef.current != null && visibleTurns.some(t => t.index === navigationTargetRef.current)) return
    navigationTargetRef.current = null
    setActiveTurn(turnAtReadingLine(navigableTurns,
      index => turnRefs.current[index]?.offsetTop ?? Infinity,
      sc.scrollTop + sc.clientHeight * 0.4))
  }

  const diffsByPath = useMemo(() => {
    const m = new Map()
    for (const d of diffs) { if (!m.has(d.path)) m.set(d.path, []); m.get(d.path).push(d) }
    return m
  }, [diffs])
  const diffsByTurn = useMemo(() => {
    const m = new Map()
    for (const d of diffs) { if (!m.has(d.turn)) m.set(d.turn, []); m.get(d.turn).push(d) }
    return m
  }, [diffs])
  const fileNames = useMemo(() => shortNames([...files, ...diffs].map((file) => file.path)), [files, diffs])
  const diffGroupRefs = useRef(new Map())
  const diffLandingRef = useRef(null)
  function openFile(file) {
    if (!diffsByPath.has(file.path)) return jumpTo(file.turn ?? 0)
    setDiffMode('file')
    setDiffGroupsOpen((groups) => ({ ...groups, [file.path]: true }))
    diffLandingRef.current = file.path
    selectTab(TranscriptTab.Diffs)
  }
  /* the diffs open at the file the reader picked */
  useLayoutEffect(() => {
    const path = diffLandingRef.current
    if (tab !== TranscriptTab.Diffs || path === null) return
    diffLandingRef.current = null
    const head = diffGroupRefs.current.get(path)
    const list = head?.closest('.txn-diffs')
    if (!list) return
    list.scrollTop += head.getBoundingClientRect().top - list.getBoundingClientRect().top
    head.focus({ preventScroll: true })
  }, [tab])

  /* ── reading width: the drag handle changes ONLY --txn-reader-width ───────────
     The column is centred, so the trailing edge moves half as far as the width: two
     pixels of pointer travel per pixel of width. A drag adjusts live (clamped to the
     measured full width) and rests wherever it is released; the keyboard moves in
     READER_STEP increments, Home to the minimum and End to full. No handler here reads or
     writes the sidebar layout. A press can end without a pointerup (capture loss, the
     pointer leaving the handle, a window blur), so every end path clears the drag and
     keeps the width it reached; a mouse move with no button held never resizes. Each
     press re-measures, so a drag never clamps to a stale width. */
  function endReaderDrag(clientX) {
    const drag = readerDragRef.current
    if (!drag) return
    readerDragRef.current = null
    setReaderDragWidth(null)
    const released = typeof clientX === 'number' && clientX > 0 ? drag.startWidth + (clientX - drag.startX) * 2 : (readerPx ?? drag.startWidth)
    setReaderWidth(restingReaderWidth(released, drag.fullPx))
    readerAnchor.finish()
  }
  useEffect(() => {
    const onBlur = () => {
      if (readerDragRef.current) endReaderDrag()
      else readerAnchor.clear()
    }
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  })
  function remeasureReaderFull() {
    const full = measureReaderFull(scrollRef.current) ?? readerFullPx
    if (full !== readerFullPx) setReaderFullPx(full)
    return full
  }
  function onReaderPointerDown(e) {
    if (e.button !== 0 && e.pointerType !== 'touch') return
    const fullPx = remeasureReaderFull()
    readerAnchor.begin()
    readerDragRef.current = { startX: e.clientX, startWidth: readerPxOf(readerStored, fullPx) ?? readerMaxPx(fullPx), fullPx }
    if (typeof e.currentTarget.setPointerCapture === 'function') {
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* synthetic pointer ids cannot be captured */ }
    }
  }
  function onReaderPointerMove(e) {
    const drag = readerDragRef.current
    if (!drag) return
    /* a mouse move with no button held is a hover, not a drag: an interrupted press must not
       leave the next pass over the handle resizing the column. */
    if (e.pointerType !== 'touch' && e.buttons === 0) return
    readerAnchor.ensure()
    const next = clampReaderPx(drag.startWidth + (e.clientX - drag.startX) * 2, drag.fullPx)
    setReaderDragWidth(next)
    setReaderWidth(next)
  }
  function onReaderPointerUp(e) {
    const drag = readerDragRef.current
    if (!drag) return
    if (typeof e.currentTarget.releasePointerCapture === 'function' && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* capture may already be gone */ }
    }
    endReaderDrag(e.clientX)
  }
  function onReaderPointerLeave(e) {
    if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) endReaderDrag()
  }
  function onReaderLostPointerCapture() {
    endReaderDrag()
  }
  function onReaderKeyDown(e) {
    const fullPx = remeasureReaderFull()
    const current = readerPxOf(readerStored, fullPx) ?? readerMaxPx(fullPx)
    let next
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = restingReaderWidth(current - READER_STEP, fullPx)
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = restingReaderWidth(current + READER_STEP, fullPx)
    else if (e.key === 'Home') next = READER_MIN
    else if (e.key === 'End') next = READER_FULL
    else return
    e.preventDefault()
    readerAnchor.begin()
    setReaderWidth(next)
    readerAnchor.finish()
  }
  const onTabKey = (e) => {
    const i = Math.max(0, places.indexOf(place))
    let j = i
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % places.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + places.length) % places.length
    else if (e.key === 'Home') j = 0
    else if (e.key === 'End') j = places.length - 1
    else return
    e.preventDefault()
    captureTraceReadingPosition()
    selectPlace(places[j])
    tabRefs.current[places[j]]?.focus({ preventScroll: true })
  }

  /* the one way search opens: the ⌘F shortcut and the optional header trigger share it, so the
     trigger does exactly what the shortcut does (open the bar on the trace tab, focus its field). */
  function openSearch() {
    // the search takes room above and beside the text, so the line being read is held in place
    readerAnchor.begin()
    // drawn at once, so the key pressed right after the shortcut is already typed into the box
    flushSync(() => {
      setSearchOpen(true); setSearchReading(false); selectTab(TranscriptTab.Trace); setViewMode(ViewMode.List)
      setSearchNavigation(sequence => sequence + 1)
    })
    readerAnchor.finish()
    searchInputRef.current?.focus()
  }

  function pickMatch(index) {
    setMatchIdx(index)
    setSearchNavigation(sequence => sequence + 1)
  }
  function navigateSearch(delta) {
    pickMatch(matches.length ? (matchAt + delta + matches.length) % matches.length : 0)
  }
  function changeSearch(next) {
    setSelectedSearchRange(null); setSearchUnrendered(false); setSearchReading(false)
    setQuery(next)
    pickMatch(0)
  }
  function changeSearchKind(kind) {
    setSearchKind(kind)
    pickMatch(0)
  }
  // The transcript already stands at the current match, so leaving the search keeps the reader there.
  // A match that is still loading is where "open here" goes, once its turns arrive.
  function leaveSearch() {
    readerAnchor.begin()
    setSearchOpen(false)
    readerAnchor.finish()
    scrollRef.current?.focus({ preventScroll: true })
  }
  // Closing asks for nothing more, so turns that arrive later must not move the reader.
  function closeSearch() {
    pendingSearchRef.current = null
    leaveSearch()
  }
  // A cell of the strip goes to its first match, or to the turn itself when it holds none.
  function jumpFromStrip(turn) {
    const step = insight?.steps.find((entry) => entry.turn === turn)
    const at = matches.findIndex((match) => step?.turns.some((entry) => entry.index === match.turn))
    setSearchReading(true)
    if (at >= 0) pickMatch(at)
    else jumpTo(turn, { switchTab: false })
  }

  /* cmd/ctrl+F search + j/k step (browser only; no-op under static render). */
  useEffect(() => {
    function onKey(e) {
      if (e.defaultPrevented || isComposing(e)) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault(); openSearch(); return
      }
      if (e.key === 'Escape' && searchOpen) { closeSearch(); return }
      const typing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '')
      if (searchOpen || typing || e.metaKey || e.ctrlKey || e.altKey) return
      if (tab !== TranscriptTab.Trace || viewMode !== ViewMode.List) return
      if (['PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) releaseTurnNavigation()
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); stepTurn(1) }
      else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); stepTurn(-1) }
    }
    if (typeof window === 'undefined') return undefined
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding openSearch, releaseTurnNavigation or stepTurn, recreated each render, would reinstall keyboard listeners on unrelated renders
  }, [searchOpen, tab, viewMode, activeTurn, visibleTurns, selectTab])

  /* Only deliberate search input/navigation reveals a turn, never passive activation. */
  useLayoutEffect(() => {
    pendingSearchRef.current = null
    if (!searchOpen || matches.length === 0) return
    const m = currentMatch
    if (!turns.some((turn) => turn.index === m.turn) && !m.hiddenSystem) {
      // The match is in a part of the session the viewer has not loaded: bring that part in first.
      pendingSearchRef.current = m.turn
      requestWindow(m.turn)
      return
    }
    if (m.hiddenSystem) {
      // Temporary, session-scoped reveal: it never writes onFiltersChange, and any filter
      // change ends it (the fingerprint stops matching).
      setSystemReveal({ turn: m.turn, sessionId: session.id, filterFingerprint: filterFingerprint(filters), sequence: ++revealSequence.current })
    }
    revealAction(m.turn, m.where, { search: true, occurrence: m.occurrence, sourceOnly: m.sourceOnly })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding currentMatch, filters, matches, requestWindow, revealAction, searchOpen, session.id or turns would replay search reveal without a navigation request
  }, [searchNavigation])
  useEffect(() => {
    const turn = pendingSearchRef.current
    if (turn == null || !turns.some((entry) => entry.index === turn)) return
    pendingSearchRef.current = null
    if (searchOpen) setSearchNavigation(sequence => sequence + 1)
    else jumpTo(turn, { switchTab: false })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding jumpTo, recreated each render, or searchOpen would repeat a landing without new turns
  }, [turns])

  /* A reveal that lands on a grouped member opens its group first, so the member is laid out
     and no longer inert before the scroll measures it. */
  useLayoutEffect(() => {
    if (!searchReveal) return
    const group = systemGroups.get(searchReveal.turn)
    if (group && group.owner.index !== searchReveal.turn) {
      setOpenSystemGroups((previous) => (previous[group.id] ? previous : { ...previous, [group.id]: true }))
      setSystemFacet((previous) => (previous[group.id] ? { ...previous, [group.id]: {} } : previous))
    }
  }, [searchReveal, systemGroups])

  /* The matching card opens in its layout effect before this scroll action. */
  useEffect(() => {
    if (!searchReveal) return
    let cancelled = false
    const scroll = async () => {
      // Child layout effects reveal the list/output before measuring its actual row.
      // Wait for their real disclosure motion so a far-down match ends on screen.
      const sc = scrollRef.current
      if (!sc) return
      const animations = [sc, headerRef.current].flatMap(node => node?.getAnimations?.({ subtree: true }) ?? []).filter(animation => animation.effect?.target?.classList?.contains('txn-disclosure'))
      await Promise.allSettled(animations.map(animation => animation.finished))
      if (cancelled) return
      const sourceTarget = searchReveal.where.startsWith('source:')
      const el = (ledger || sourceTarget || searchReveal.search) && searchReveal.where !== 'body'
        ? actionRefs.current.get(`${searchReveal.turn}:${searchReveal.where}`)
        : turnRefs.current[searchReveal.turn]
      if (!el || el.closest('[hidden], [inert]')) return
      const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const padding = Number.parseFloat(getComputedStyle(sc).scrollPaddingTop) || 12
      const scope = searchReveal.where === 'body' ? el.querySelector('.txn-body') : searchReveal.where === 'thinking' ? el.querySelector('.txn-thinking-box') : el
      const ranges = searchReveal.search ? renderedSearchRanges(scope, query) : []
      const match = searchReveal.search && !searchReveal.sourceOnly ? ranges[searchReveal.occurrence] : null
      if (searchReveal.search) {
        const key = `${searchReveal.turn}:${searchReveal.where}`
        setSearchMeasurements(previous => previous.query === query && previous.sections[key] === ranges.length ? previous : { query, sections: { ...(previous.query === query ? previous.sections : {}), [key]: ranges.length } })
        setSearchUnrendered(!match)
        setSelectedSearchRange(match ?? null)
      }
      if (match) {
        // Bring the text into every inner scrolling viewport before positioning the outer stream.
        for (let ancestor = match.startContainer.parentElement; ancestor && ancestor !== sc; ancestor = ancestor.parentElement) {
          const style = getComputedStyle(ancestor)
          const hit = match.getClientRects()[0] ?? match.getBoundingClientRect(), box = ancestor.getBoundingClientRect()
          if (/(auto|scroll)/.test(style.overflowX) && ancestor.scrollWidth > ancestor.clientWidth && (hit.left < box.left || hit.right > box.right)) ancestor.scrollLeft += hit.left - box.left - ancestor.clientWidth * 0.4
          if (/(auto|scroll)/.test(style.overflowY) && ancestor.scrollHeight > ancestor.clientHeight && (hit.top < box.top || hit.bottom > box.bottom)) ancestor.scrollTop += hit.top - box.top - ancestor.clientHeight * 0.4
        }
      }
      const top = match
        ? sc.scrollTop + match.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * 0.4
        : (ledger || sourceTarget || searchReveal.search) && searchReveal.where !== 'body'
        ? sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - padding
        : turnScrollTop(sc, el)
      sc.scrollTo({ top, behavior: !searchReveal.select || reduce ? 'auto' : 'smooth' })
      if (searchReveal.focus) el.querySelector('button')?.focus({ preventScroll: true })
      if (searchReveal.select) selectTurn(searchReveal.turn)
    }
    const frame = requestAnimationFrame(scroll)
    return () => { cancelled = true; cancelAnimationFrame(frame) }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- adding query or selectTurn would reschedule scrolling for unrelated query or callback identity changes
  }, [searchReveal, ledger])

  /* files / diffs derived. */
  const sortedFiles = useMemo(() => {
    const arr = [...files]
    arr.sort((a, b) => {
      const cmp = fileSort.key === 'path' ? a.path.localeCompare(b.path) : a.adds + a.dels - (b.adds + b.dels)
      return fileSort.dir === 'asc' ? cmp : -cmp
    })
    return arr
  }, [files, fileSort])

  /* commits split into per-turn-anchored (the adapter joined commitTime→turn) vs end-cluster
     (no anchor available — e.g. turns without parseable timestamps). */
  const anchoredCommits = commits.filter((c) => c.turn != null)
  const looseCommits = commits.filter((c) => c.turn == null)

  // prefer a curated session title (editorial summary); else derive one from the first task / prompt,
  // bounded to 160 characters so a run-on title cannot swallow the header (the pre-composite
  // viewers truncated; consumers rely on it). The share card uses the same rule.
  const title = transcriptTitle({
    title: session.title,
    hasNormalizedEvidence: session.hasNormalizedEvidence,
    firstTaskPrompt: tasks[0]?.prompt,
    firstUserContent: turns.find((t) => t.role === 'user')?.content,
    id: session.id,
  })

  /* The default trail ends on the transcript itself, so it reads as the title, not an opaque id.
     A host-supplied breadcrumb still wins unchanged (it carries the host's own routes). */
  const derivedTrail = breadcrumb == null
  const trail = breadcrumb ?? (breadcrumbContext != null ? [...breadcrumbContext, { label: title }] : [
    { label: 'sessions', href: '#' },
    { label: session.project ?? 'session', href: '#' },
    { label: title },
  ])

  /* The title is on the page once: big at the top, and on the trail only after the big one has
     scrolled away. A crumb with somewhere to go, or one that names another place, always stays. */
  const crumbs = !heroCondensed && trail.length > 1 && trail.at(-1).href == null && trail.at(-1).label === title ? trail.slice(0, -1) : trail
  const tokensShown = !vm.usageScopes?.length && tokensCounted(session, listsWhole, turns)
  // what the facts line leaves out is in the overview, where there is one
  const summarised = showOverview && showGraphs

  // the graphs count the whole session, so no filter would change them
  const tabHasFilters = (tab === TranscriptTab.Trace && !graphsShown) || tab === TranscriptTab.Highlights
  /* ledger only: classic gains no control and no mode class. The switch is the last thing in the
     head of every tab, the one place it never covers content. A compact viewer has no rails to
     hide, so it shows the switch only to leave a zen it kept, in the footer. The word "zen" never
     changes, the switch tracks the pressed state, and its name stays "zen mode". */
  const zenControl = ledger && (
    <button
      type="button"
      className="txn-zen-control"
      aria-pressed={zen}
      aria-label="zen mode"
      onClick={() => {
        setZen(!zen)
        // The compact exit leaves once zen is off, so keep keyboard focus in
        // the persistent footer controls instead of dropping it on the page.
        if (mobile && zen) requestAnimationFrame(() => mobileToolsRef.current?.focus({ preventScroll: true }))
      }}
    >
      <span className="txn-zen-label">zen</span>
      <span className="txn-zen-switch" aria-hidden="true" />
    </button>
  )
  /* On a wide viewer the timeline takes the place of the count in the turns bar, so scrolling adds
     no bar and moves no text. A phone has no turns bar, so there it still opens above the turns. */
  const timelineInHead = !mobile && sticky && viewMode === ViewMode.List
  const timeline = (<>
    {/* classic leads the timeline with the harness and the model of the turn being read */}
    {!ledger && session.harness && <ProviderIcon harness={session.harness} accent />}
    {!ledger && activeModel && <span className="txn-sticky-model mono">{activeModel}</span>}
    <TranscriptMinimap
      turns={navigableTurns}
      barTurns={timelineBarTurns}
      activeTurn={activeTurn}
      sourceBytes={previewBytes}
      spans={spans}
      totalTurns={scope?.totalTurns ?? null}
      totalConversationTurns={scope?.totalConversationTurns ?? null}
      openDirectory={segmentMode && directory?.complete === false}
      onJump={(idx) => jumpTo(idx, { switchTab: false })}
      onSeekSegment={seekSegment}
    />
  </>)
  // the first line of the transcript says how much of a session is loaded; the bar adds a count only when a filter makes it another one
  const lineSaysCount = cardShown && partialRead?.total != null && directory?.complete !== false && visibleConversationCount === partialRead.loaded
  // the facts line already says how many turns there are; the bar speaks when part of them is out of view
  const countSaysMore = viewMode === ViewMode.List && !lineSaysCount && traceCountText !== `${formatInteger(session.conversationTurnCount ?? session.turnCount ?? -1)} ${turnUnit(session.conversationTurnCount ?? session.turnCount ?? -1)}`
  /* Turns keep their recorded numbers, so a session whose first turn is a hidden system message
     opens at #2. One quiet line says where #1 went, and brings it back. A message that only holds
     the session's title needs no line: the title is at the top, and the filters still show it. */
  const opening = (() => {
    const [next] = visibleTurns.filter(isConversationTurn)
    const hidden = next ? systemHiddenTurns.filter((turn) => turn.index < next.index && !turn.numberAbsent) : []
    if (hidden.every((turn) => onlyRecordsTitle(turn, title))) return []
    // a session loaded from its middle has more before these than one line can say
    return hidden[0]?.label === '1' ? hidden : []
  })()
  const showOpening = () => {
    if (opening.length === 1) setSystemReveal({ turn: opening[0].index, sessionId: session.id, filterFingerprint: filterFingerprint(filters), sequence: ++revealSequence.current })
    else setFilters({ ...filters, categories: { ...filters.categories, system: true } })
  }
  /* One quiet line of facts. On a wide viewer it is the start of the turns bar, where the timeline
     takes over once the reader scrolls; a phone has no turns bar, so there it is under the title.
     The model, the tokens and the rest are in the overview, at every width. A viewer without one
     keeps them here. */
  const factsInBar = summarised && !mobile
  const turnTotal = session.conversationTurnCount ?? session.turnCount
  const facts = (
    <div className={'txn-facts' + (factsInBar ? ' txn-facts-bar' : '')} role="group" aria-label="about this session">
      <div className="txn-facts-line">
        {showOutcome && session.outcome && <TranscriptOutcomeChip outcome={session.outcome} />}
        {session.harness && <span className="txn-fact"><ProviderIcon harness={session.harness} accent /> <span className="txn-fact-word">{String(session.harness).replace(/-/g, ' ')}</span></span>}
        {formatDurationMins(session.durationMins) && <span className="txn-fact txn-fact-time tnum">{formatDurationMins(session.durationMins)}</span>}
        {factsInBar && countSaysMore ? <span className="txn-fact tnum">{traceCountText}</span>
          : turnTotal != null && <span className="txn-fact tnum">{formatInteger(turnTotal)} {turnUnit(turnTotal)}</span>}
        {!summarised && <SessionRecords session={session} tokens={tokensShown} />}
      </div>
      {pullRequests != null && <div className="txn-prs">{pullRequests}</div>}
    </div>
  )
  const listScope = listsWhole ? '' : ' in the loaded part of the session'
  /** The head of a tab beside the trace, and its sentence when it has nothing to list. */
  const lists = {
    highlights: { count: highlights.length, says: countOf(highlights.length, 'highlight') },
    diffs: {
      count: diffs.length,
      says: `${countOf(diffs.length, 'edit')} across ${countOf(diffsByPath.size, 'file')}`,
      actions: (
        <div className="bs-seg" role="group" aria-label="group diffs by">
          <button type="button" className="bs-seg-opt" aria-pressed={diffMode === 'file'} onClick={() => setDiffMode('file')}>by file</button>
          <button type="button" className="bs-seg-opt" aria-pressed={diffMode === 'turn'} onClick={() => setDiffMode('turn')}>by turn</button>
        </div>
      ),
    },
    files: { count: files.length, says: countOf(files.length, 'file') },
    annotations: { count: annotations.length, says: countOf(annotations.length, 'annotation'), ...(endingsKnown ? {} : { unsure: true, empty: NO_REEDITS }) },
  }
  /** The turn an edit was made in, named as the transcript names it. */
  const editTurnName = (index) => {
    const turn = turns.find((t) => t.index === index)
    return turn?.label && !turn.numberAbsent ? `#${turn.label}` : 'this turn'
  }
  const listCount = ({ count, unsure }) => (count === 0 && unsure ? null : listsWhole ? count : count > 0 ? `${count}+` : null)
  const listHead = ({ count, says, actions, empty = TAB_EMPTY[tab] }) => (<>
    <div className="txn-trace-head txn-list-head">
      {turnsLoading ? <LoadingTurns loaded={heldConversationCount} total={totalConversationCount} /> : <span className="txn-trace-count tnum">{count > 0 && says + listScope}</span>}
      <div className="txn-trace-actions">{count > 0 && actions}{!mobile && zenControl}</div>
    </div>
    {count === 0 && <p className="txn-list-empty">{empty}{listScope || ' in this session'}.</p>}
  </>)
  // named after what is behind it: the one view a host gives, or `graphs` where there are more
  const graphsName = showGraphs || (showOverview && graphSlot) ? 'graphs' : showOverview ? 'overview' : 'graph'
  const tabStrip = (
    <div className="tabs txn-tabs" role="tablist" aria-label="session views" onKeyDown={onTabKey} onFocusCapture={event => revealTab(event.target)}>
      {places.map((id, at) => {
        const on = place === id
        // a phone has room for short names only; the facts line and each list say how many
        const count = mobile || id === GRAPHS_PLACE ? null : id === TranscriptTab.Trace ? traceBadgeCount : listCount(lists[id])
        return (
          <button
            key={id}
            ref={(el) => (tabRefs.current[id] = el)}
            type="button"
            role="tab"
            id={`${tabsId}-${id}`}
            aria-controls={`${tabsId}-panel`}
            aria-selected={on}
            // the bar keeps one tab stop, also while the open place is in the menu beside it
            tabIndex={on || (placeInMore && at === 0) ? 0 : -1}
            className={'tab txn-tab' + (on ? ' active' : '')}
            onMouseDown={(event) => {
              // Capture before the browser moves focus from the stream to a
              // clicked alternate tab. The click handler remains the
              // fallback for programmatic activation and keyboard clicks.
              if (event.button === 0 && id !== TranscriptTab.Trace) captureTraceReadingPosition()
            }}
            onClick={() => selectPlace(id)}
          >
            {id === GRAPHS_PLACE ? graphsName : mobile && id === TranscriptTab.Trace ? 'trace' : TAB_LABEL[id]}{count !== null && <>{' '}<span className="cnt tnum">{count}</span></>}
          </button>
        )
      })}
    </div>
  )

  const moreActions = (caps.canEdit || caps.canExport) && (
            <div className="menu-anchor">
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-icon menu-trigger"
                aria-label="more actions"
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                onClick={() => { setMoreOpen((o) => !o); setShareOpen(false) }}
              >
                <MoreHorizontal size={14} aria-hidden="true" />
              </button>
              {moreOpen && (
                <div className="menu-pop menu-float txn-more-pop" data-align="end" role="menu" aria-label="more actions">
                  <ul className="menu-list">
                    {caps.canEdit && (
                      <li><button type="button" className="menu-item" role="menuitem" onClick={() => { setMoreOpen(false); callbacks.onEdit && callbacks.onEdit() }}><Pencil size={14} aria-hidden="true" /><span className="menu-text">edit</span></button></li>
                    )}
                    {caps.canExport && (
                      <>
                        {caps.canEdit && <li role="separator"><hr className="menu-sep" /></li>}
                        <li className="menu-cap">download</li>
                        {['json', 'jsonl', 'markdown'].map((fmt) => (
                          <li key={fmt}><button type="button" className="menu-item" role="menuitem" onClick={() => { setMoreOpen(false); callbacks.onExport && callbacks.onExport(/** @type {'json'|'jsonl'|'markdown'} */ (fmt)) }}><Download size={14} aria-hidden="true" /><span className="menu-text">{fmt}</span></button></li>
                        ))}
                      </>
                    )}
                  </ul>
                </div>
              )}
            </div>
            )

  return (
    <MarkdownContext.Provider value={markdownContext}>
    <div
      ref={viewerRef}
      className={'txn-app' + (theme === 'light' ? ' txn-light' : '') + (ledger ? ' txn-ledger' : '') + (ledger && zen ? ' txn-zen' : '') + (mobile ? ' txn-compact' : '') + (heroCondensed ? ' txn-app-condensed' : '')}
      data-theme={theme}
      data-host-visible={!zenActive && sidebarLayout.host ? 'true' : 'false'}
      style={ledger ? { '--txn-reader-width': readerPx != null ? `${readerPx}px` : '100%' } : undefined}
    >
      <SearchHighlights scrollRef={scrollRef} query={query} enabled={searchOpen && onList && !(mobile && searching && !searchReading)} revision={visibleTurns} selected={selectedSearchRange} />
      {/* The session views live in the bottom bar, which comes after the whole panel in DOM order.
          This control keeps them one keystroke from the top of the viewer, and only shows itself
          while focused. */}
      <button
        type="button"
        className="txn-skip"
        onClick={() => { (tabRefs.current[place] ?? moreRef.current?.querySelector('.menu-trigger'))?.focus() }}
      >
        skip to session views
      </button>
      {beforeHeader != null && <div className="txn-before-header">{beforeHeader}</div>}
      {/* ===================== HEADER ===================== */}
      <header className="txn-header" ref={headerRef}>
        <div className="txn-header-top">
          {/* Host-routable trail: pass `breadcrumb` (+ a router LinkComponent) to
              replace the demo's static sessions/{project}/{title} crumb — hosts have
              real routes and origin-aware trails (map, node > project > id). */}
          <nav className={'crumb txn-crumb' + (derivedTrail ? ' txn-crumb-derived' : '')} aria-label="breadcrumb">
            {crumbs.map((item, i, items) => {
              const CrumbLink = LinkComponent ?? 'a'
              const last = i === items.length - 1
              return (
                <Fragment key={`${item.label}-${i}`}>
                  {i > 0 && <ChevronRight size={14} aria-hidden="true" />}
                  {/* a crumb with somewhere to go is a link, the last one too; only a crumb
                      without an href is the current place */}
                  {item.href != null
                    ? <CrumbLink className="link" href={item.href}>{item.label}</CrumbLink>
                    : <span className={last ? 'cur' : 'link'} aria-current={last ? 'page' : undefined}>{item.label}</span>}
                </Fragment>
              )
            })}
          </nav>

          <div className="txn-actions">
            {/* host session-level actions (attest etc.) lead the row — the
                composite's fixed capability set stays the shared tail */}
            {headerActions}
            {!mobile && utilityActions}
            {showTail && (<>
            <div className="menu-anchor">
              <button
                type="button"
                className="btn btn-secondary btn-sm menu-trigger"
                aria-expanded={shareOpen}
                aria-haspopup="menu"
                onClick={() => { setShareOpen((o) => !o); setMoreOpen(false) }}
              >
                <Share2 size={14} aria-hidden="true" /> share
                <ChevronDown size={14} aria-hidden="true" className="menu-caret" />
              </button>
              {shareOpen && (
                <div className="menu-pop menu-float" data-align="end" role="menu" aria-label="share">
                  <ul className="menu-list">
                    {caps.canContribute && (
                      <li><button type="button" className="menu-item" role="menuitem" onClick={() => { setShareOpen(false); callbacks.onContribute && callbacks.onContribute() }}><Users size={14} aria-hidden="true" /><span className="menu-text">contribute</span></button></li>
                    )}
                    {allowClipboard && <li>
                      <button type="button" className="menu-item" role="menuitem" onClick={() => { setShareOpen(false); copyLink() }}>
                        {copiedLink ? <Check size={14} aria-hidden="true" /> : <LinkIcon size={14} aria-hidden="true" />}
                        <span className="menu-text">{copiedLink ? 'copied' : 'copy link'}</span>
                      </button>
                    </li>}
                    {caps.canChangeVisibility && (
                      <li><button type="button" className="menu-item" role="menuitem" onClick={() => { setShareOpen(false); callbacks.onChangeVisibility && callbacks.onChangeVisibility() }}><Eye size={14} aria-hidden="true" /><span className="menu-text">visibility</span></button></li>
                    )}
                  </ul>
                </div>
              )}
            </div>

            {!mobile && moreActions}
            </>)}
          </div>
        </div>

        <Collapsible open={!heroCondensed} keepMounted className="txn-header-details">
        {/* a served integrity flag draws its badge on the title's line, one step after the text, and
            wraps under it when the title fills the line or the screen is narrow; never in the
            actions row, so the host's actions hold their place. It folds away with the title. */}
        {integrityState
          ? (
            <div className="txn-title-row">
              <TitleHeading className="txn-title" title={title}>{title}</TitleHeading>
              <IntegrityBadge headingLevel={pageLevel + 1} folded={heroCondensed} />
            </div>
          )
          : <TitleHeading className="txn-title" title={title}>{title}</TitleHeading>}
        {/* an optional one-line deck under the title (ledger reads it as the transcript's
            provenance line); render-when-supplied so classic is untouched. A div, not a
            paragraph: the prop takes a node, and a composed deck may hold block content. */}
        {subtitle != null && <div className="txn-sub">{subtitle}</div>}

        {!factsInBar && facts}
        </Collapsible>
        <UsageScopes scopes={vm.usageScopes} />
      </header>

      {searchOpen && (
        <SearchTop
          inputRef={searchInputRef}
          query={query}
          onQueryChange={changeSearch}
          current={matchAt}
          total={matches.length}
          unrendered={searchUnrendered}
          kind={activeKind}
          counts={searchCounts}
          onKindChange={changeSearchKind}
          onMove={navigateSearch}
          onClose={closeSearch}
          groups={insight?.groups ?? null}
          marked={markedTurns}
          currentTurn={currentMatch?.turn}
          onJump={jumpFromStrip}
          note={searchRead && <WholeDocumentNote lead="this searches the loaded turns only." {...searchRead} />}
        />
      )}

      {/* ===================== BODY ===================== */}
      {/* only the trace and the highlights have filters; any other tab leaves the right rail out.
          Zen collapses both viewer rails and hides their strips, so its body grid holds the center
          alone and the zen control is the one way back out. */}
      <div className="txn-page">
      <div
        className="txn-body-grid"
        ref={bodyGridRef}
        data-search={!searchOpen ? undefined : searching && !searchReading ? 'results' : 'reading'}
        data-left-rail={searchOpen ? 'open' : zenActive ? 'none' : leftRailOpen ? 'open' : 'closed'}
        data-right-rail={zenActive || searchOpen ? 'none' : !tabHasFilters ? 'none' : rightRailOpen ? 'open' : 'closed'}
        data-zen={ledger ? (zenActive ? 'true' : 'false') : undefined}
        data-reader-fixed={ledger && !searchOpen && onList && readerStored !== READER_FULL ? 'true' : undefined}
        data-reader-room={ledger && readerRoom && !zenActive && !searchOpen ? 'true' : undefined}
      >
        {/* LEFT: outline */}
          <Collapsible as="aside" className="txn-rail txn-rail-left" aria-label={searching ? 'search results' : 'user turns outline'}
            open={searchOpen || (!zenActive && leftRailOpen)} keepMounted animateSize={false}>
            {searching ? (
              <SearchResults
                results={results}
                query={query}
                current={matchAt}
                total={matches.length}
                kind={activeKind}
                onPick={(index) => { setSearchReading(true); pickMatch(index) }}
                onClearKind={() => changeSearchKind(SearchKind.All)}
                onClearFilters={filtersActive > 0 ? () => setFilters(DEFAULT_FILTERS) : undefined}
              />
            ) : (<>
            <div className="txn-rail-head">
              <LayoutList size={14} aria-hidden="true" /> <span className="txn-rail-title">user turns</span>
              <button type="button" className="txn-rail-collapse" aria-label="collapse user turns outline" title="collapse" onClick={() => { railFocusRef.current = 'left'; commitSidebarLayout({ outline: false }) }}>
                <PanelLeftClose size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="txn-rail-body" id="txn-rail-left-body">
              <OutlineRail viewModel={pickedSteps && wholeRead ? wholeRead : railViewModel} only={pickedSteps} onClearOnly={() => setGraphPick(null)} awaited={turnsAwaited} partial={segmentMode && !scope?.complete} tab="trace" presentation={presentation} activeTurn={activeTurn} onJump={(idx) => jumpTo(idx)} />
            </div>
            </>)}
          </Collapsible>
          <Collapsible className="txn-rail-strip txn-rail-strip-left"
            open={!searchOpen && !zenActive && !leftRailOpen} keepMounted animateSize={false}>
            <button type="button" className="txn-rail-reopen" aria-label="expand user turns outline" title="expand user turns" onClick={() => { railFocusRef.current = 'left'; commitSidebarLayout({ outline: true }) }}>
              <PanelLeftOpen size={14} aria-hidden="true" />
              <span className="txn-rail-strip-label">user turns</span>
            </button>
          </Collapsible>

        {/* CENTER */}
        <section className="txn-center" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${place}`} onClickCapture={() => { if (mobileToolsOpen) setMobileToolsOpen(false) }}>
          {tab === TranscriptTab.Trace && (
            <div className={'txn-trace' + (sticky && viewMode === ViewMode.List ? ' txn-trace-pinned' : '')}>
              <Collapsible open={mobile && sticky && viewMode === ViewMode.List && !searchOpen} className="txn-sticky-disclosure">
                <div className="txn-sticky">
                  {timeline}
                </div>
              </Collapsible>
              {searching && matchTurn && (
                <SearchPlace
                  phase={matchStep?.phase ?? null}
                  label={matchTurn.numberAbsent ? 'this turn' : `#${matchTurn.label}`}
                  onOpen={leaveSearch}
                  onBack={mobile ? () => setSearchReading(false) : undefined}
                />
              )}
              {!searchOpen && <div className="txn-trace-head">
                {/* a step on the timeline can load turns, so the timeline stays while they load */}
                {timelineInHead && timeline}
                {turnsLoading
                  ? <LoadingTurns loaded={heldConversationCount} total={totalConversationCount} />
                  : timelineInHead ? null
                  : factsInBar ? facts
                  : <span className="txn-trace-count tnum">{countSaysMore ? traceCountText : ''}</span>}
                <div className="txn-trace-actions">
                  {notes && viewMode === ViewMode.List && (
                    <button type="button" className="txn-notes-toggle tnum" aria-pressed={turnNotes.open} title={turnNotes.missing > 0 ? 'the others are on turns that are not loaded yet' : undefined} onClick={() => turnNotes.show(!turnNotes.open)}><StickyNote size={14} aria-hidden="true" /> notes {turnNotes.count}</button>
                  )}
                  {!mobile && zenControl}
                </div>
              </div>}

              {viewMode === ViewMode.Graph ? (
                <div className="txn-graphslot">
                  {ownGraphs
                    ? insight && (
                      <SessionGraphs
                        insight={insight}
                        view={graphView}
                        onViewChange={setGraphView}
                        picked={picked?.id ?? null}
                        onPick={(id, steps) => setGraphPick(id === null ? null : { session: session.id, id, steps })}
                        onRead={(turn) => { forgetTraceReadingPosition(); jumpTo(turn, { switchTab: false }) }}
                        flow={graphSlot?.({ viewModel: wholeRead ?? vm, activeTurn, onSelectTurn: (idx) => setActiveTurn(idx) })}
                        waiting={graphsWait}
                        drawings={showGraphs}
                        overview={showOverview ? { session, usual, tokens: tokensShown } : undefined}
                        note={partialRead && <WholeDocumentNote lead={graphsWait ? (showGraphs ? 'the graphs draw the whole session.' : 'the overview covers the whole session.') : showGraphs ? 'this draws the loaded turns only.' : 'this covers the loaded turns only.'} {...partialRead} />}
                        heading={PhaseHeading}
                      />
                    )
                    : graphSlot?.({ viewModel: vm, activeTurn, onSelectTurn: (idx) => setActiveTurn(idx) })}
                </div>
              ) : (
                <div className="txn-streamwrap">
                  <div className="txn-stream" ref={scrollRef} role="region" aria-label="full trace turns"
                    data-notes={turnNotes.open || undefined}
                    data-mounted-turn-bound={segmentMode ? loadedTurnBound : undefined}
                    data-positioned-read={positionedRead ? positionedRead.failure?.kind ?? positionedRead.status : undefined}
                    data-segment-boundaries={segmentMode ? boundaryPlacement.count : undefined}
                    data-segment-mode={segmentMode ? 'true' : undefined}
                    onWheel={releaseTurnNavigation} onTouchStart={releaseTurnNavigation}
                    // a press on the overview card's own controls is not a move away from the selected turn
                    onPointerDown={(e) => { if (!(e.target instanceof Element && e.target.closest('.txn-overview-card'))) releaseTurnNavigation() }}
                    onFocusCapture={() => {
                    const snapshot = readTraceReadingSnapshot()
                    if (snapshot) latestTraceReadingSnapshotRef.current = snapshot
                  }} onScroll={onScroll} tabIndex={0}>
                    {cardShown && (
                      <OverviewCard
                        insight={partial ? null : insight}
                        partial={partialRead}
                        open={overviewOpen}
                        onOpenChange={setOverviewOpen}
                        overview={{ session, usual, tokens: tokensShown, onJump: (idx) => jumpTo(idx, { switchTab: false }) }}
                        heading={PhaseHeading}
                      />
                    )}
                    {streamPrelude != null && (
                      <div className="txn-stream-prelude">{streamPrelude}</div>
                    )}
                    <TranscriptContext
                      key={session.id}
                      relationships={vm.relationships}
                      earlierHistory={vm.earlierHistory}
                      onNavigate={callbacks.onNavigateRelationship}
                      open={earlierHistoryOpen}
                      toggle={id => setEarlierHistoryOpen(previous => ({ ...previous, [id]: !previous[id] }))}
                      openTools={openTools}
                      toggleTool={toggleTool}
                      imageUrl={resolvedImageUrl}
                      headingLevel={pageLevel + 2}
                    />
                    {activeFailure && (
                      <div className="txn-held-window" role="alert">
                        <span>{windowFailureCaption(directory, activeFailure)}</span>{' '}
                        {(typeof onLoadWindow === 'function' || (typeof onLoadSegment === 'function' && (windowKey || activeFailure.missing?.length))) && (
                          <button type="button" className="txn-segboundary-load" onClick={retryWindow}>try again</button>
                        )}
                      </div>
                    )}
                    {positionedNotice}
                    {opening.length > 0 && (
                      <p className="txn-opening tnum">
                        {opening.length === 1 ? `#${opening[0].label} is a system message.` : `#${opening[0].label} to #${opening.at(-1).label} are system messages.`}{' '}
                        <button type="button" className="txn-textlink" onClick={showOpening}>show</button>
                      </p>
                    )}
                    {segmentMode && positionedSettled && directory?.complete !== false && (directory?.totalSegments ?? 0) === 0 && (
                      <div className="empty txn-not-indexed" data-not-indexed="true">
                        <div className="ring"><FileText size={20} aria-hidden="true" /></div>
                        <EmptyHeading>not indexed</EmptyHeading>
                        <p>this transcript has no segments yet. its turns are not available to read.</p>
                      </div>
                    )}
                    {visibleTurns.length === 0 && positionedSettled && !(segmentMode && (directory?.totalSegments ?? 0) === 0) && (
                      <div className="empty"><div className="ring"><FilterIcon size={20} aria-hidden="true" /></div><EmptyHeading>no turns to display</EmptyHeading>
                        {filters.categories.system !== true && counts.categories.system > 0 ? (
                          <>
                            <p>
                              {counts.categories.system === 1
                                ? '1 system entry is hidden by the system filter.'
                                : `${counts.categories.system} system entries are hidden by the system filter.`}
                            </p>
                            {/* The one control that makes the hidden records reachable. It writes the
                                reader's filters because this is the reader asking to see them. */}
                            <button
                              type="button"
                              className="txn-empty-show-system"
                              onClick={() => setFilters({ ...filters, categories: { ...filters.categories, system: true } })}
                            >
                              show system entries
                            </button>
                          </>
                        ) : (
                          <p>{segmentMode && boundaries.length > 0
                            ? 'no turn in the loaded segments matches this view. the session continues past the loaded regions.'
                            : 'every turn is filtered out. clear a filter to bring them back.'}</p>
                        )}
                        {segmentMode && boundaries.length > 0 && (
                          <button type="button" className="txn-empty-load" onClick={() => loadBoundary(boundaries[0])}>
                            load more
                          </button>
                        )}
                      </div>
                    )}
                    {(() => {
                      /* In the ledger each prose turn starts its own run of actions. A wordless
                         turn appends to the current run; a user turn closes it; a system row
                         stays where it is and does not split it. A run with no prose of its own
                         anchors at its first work turn, and a run whose source prose anchor is
                         hidden anchors at its first visible work turn, so work never moves
                         forward across a prose boundary. Every other turn in the run draws no
                         work of its own, so no action renders twice. */
                      const groups = ledger ? actionLayout.groups : new Map()
                      const foldedWork = ledger ? actionLayout.folded : new Set()
                      const renderTurn = (t) => (
                        <>
                          <TurnCard
                            headingLevel={pageLevel + 2}
                            presentation={presentation}
                            turn={t}
                            active={activeTurn === t.index}
                            onSelect={ledger ? selectTurn : undefined}
                            revealRequest={searchReveal?.turn === t.index ? searchReveal.sequence : 0}
                            openTools={openTools}
                            toggleTool={toggleTool}
                            onCopyAnchor={allowClipboard ? copyAnchor : undefined}
                            allowClipboard={allowClipboard}
                            copied={copiedTurn === t.index}
                            registerRef={registerRef}
                            onLabel={canLabel ? (index, button) => toggleLabel(index, button, t) : undefined}
                            renderActions={renderTurnActions}
                            noteAction={turnNotes.button(t)}
                            imageUrl={resolvedImageUrl}
                            savedLabel={savedLabels[recordedTurnIndex(t)]}
                            compact={filters.views.compact}
                            expandAll={filters.views.expandAll}
                            modelActions={groups.get(t.index)}
                            actionReveal={searchReveal && (ledger ? (actionLayout.locations.get(searchReveal.turn)?.owner ?? searchReveal.turn) === t.index : searchReveal.turn === t.index) ? searchReveal : undefined}
                            registerActionRef={registerActionRef}
                            suppressWork={foldedWork.has(t.index)}
                            flagged={integrityState?.positions.has(t.sourcePosition) ?? false}
                            flaggedPositions={integrityState?.positions}
                            childDetailsBySessionId={childDetailsBySessionId}
                          />
                          {t.truncated && (
                            <div className="txn-truncation" role="note">
                              <span className="txn-truncation-copy">this turn's text is truncated; {formatByteExtent(t.byteLength)} in full.</span>
                              {callbacks.onLoadFullTurn && (
                                <button type="button" className="txn-truncation-load" onClick={() => callbacks.onLoadFullTurn(t.index)}>
                                  load this turn in full
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      )
                      /* One gap boundary, placed once: after the last rendered turn
                         before it, or before the first rendered turn after it when a
                         held window leaves no preceding row. */
                      const isRenderedRow = (turn) => {
                        const group = systemGroups.get(turn.index)
                        return !group || group.owner.index === turn.index
                      }
                      const firstVisibleAfter = (turnIndex) => visibleTurns.find((turn) => turn.index > turnIndex && isRenderedRow(turn))
                      const firstRendered = visibleTurns.find(isRenderedRow)
                      const { leading, trailing, after: internalAfter, before: internalBefore } = boundaryPlacement
                      const continuation = (where) => (
                        <div className="txn-action-continuation" role="note">
                          <span className="txn-action-continuation-rule" aria-hidden="true" />
                          <span>actions continue {where}</span>
                        </div>
                      )
                      let heldPosition = 0
                      const heldBefore = (turnIndex) => {
                        const notes = []
                        while (heldPosition < heldRegions.length && heldRegions[heldPosition].firstTurn < turnIndex) {
                          const region = heldRegions[heldPosition++]
                          notes.push(<div key={region.key} className="txn-held-window" role="status">these turns are hidden because surrounding turns are not loaded</div>)
                        }
                        return notes
                      }
                      return (
                        <>
                          {leading && heldBefore(leading.firstTurn)}
                          {leading && <TranscriptBoundary boundary={leading} loading={loadingSegment === leading.loadSegment} onLoadMore={() => loadBoundary(leading)} />}
                          {segmentMode && leading && firstRendered && !internalBefore.has(firstRendered.index) && isWordlessAssistant(firstRendered) && continuation('from the unloaded turn above')}
                          {visibleTurns.map((t, i) => {
                          const group = systemGroups.get(t.index)
                          /* members 2..N render inside the owner's fold, never as their own row */
                          if (group && group.owner.index !== t.index) return null
                          const prev = visibleTurns[i - 1]
                          const phase = phases.find((p) => t.index >= p.from && t.index <= p.to)
                          const prevPhase = prev ? phases.find((p) => prev.index >= p.from && prev.index <= p.to) : null
                          const showPhase = filters.views.hidden && phase && (!prevPhase || prevPhase.id !== phase.id)
                          const task = taskByFirstTurn.get(t.index)
                          const turnCommits = anchoredCommits.filter((c) => c.turn === t.index)
                          const groupReveal = group && searchReveal && group.owner.index !== searchReveal.turn && group.members.some((member) => member.index === searchReveal.turn) ? searchReveal.sequence : 0
                          const internal = segmentMode ? internalAfter.get(t.index) ?? null : null
                          const internalBeforeThis = segmentMode ? internalBefore.get(t.index) ?? null : null
                          return (
                            <Fragment key={t.identity ?? t.index}>
                              {heldBefore(internalBeforeThis?.firstTurn ?? t.index)}
                              {internalBeforeThis && (
                                <>
                                  <TranscriptBoundary boundary={internalBeforeThis} loading={loadingSegment === internalBeforeThis.loadSegment} onLoadMore={() => loadBoundary(internalBeforeThis)} />
                                  {segmentMode && isWordlessAssistant(firstVisibleAfter(internalBeforeThis.lastTurn)) && continuation('from the unloaded turns between')}
                                </>
                              )}
                              {heldBefore(t.index)}
                              <NoteRow aside={turnNotes.aside(t)}>
                              <div className={ledger ? 'txn-turnrow' : undefined} data-noted={turnNotes.covers(t) || undefined}>
                                {showPhase && <PhaseDivider phase={phase} heading={PhaseHeading} />}
                                {/* in ledger a faint rule marks where the role changes; classic gains none */}
                                {ledger && !showPhase && prev && prev.role !== t.role && <hr className="txn-turn-rule" aria-hidden="true" />}
                                {/* in ledger the rail card carries the task identity and duration and
                                    the turn head carries the per-turn identity, so the classic
                                    boundary would repeat both before the first line of prose. */}
                                {!ledger && t.role === 'user' && task && <TaskBoundary task={task} turn={t} />}
                                {t.resumeBoundary && <TranscriptResumeBoundary state={t.resumeBoundary} />}
                                {group ? (
                                  <TranscriptSystemGroup
                                    group={group}
                                    open={openSystemGroups[group.id] === true}
                                    onToggle={(open) => setOpenSystemGroups((previous) => ({ ...previous, [group.id]: open }))}
                                    owner={renderTurn(t)}
                                    revealRequest={groupReveal}
                                    facetKinds={systemGroupFacets.get(group.id) ?? []}
                                    facetSelection={systemFacet[group.id]}
                                    onFacetToggle={(id) => setSystemFacet((previous) => ({
                                      ...previous,
                                      [group.id]: toggleSystemGroupFacet(previous[group.id], id),
                                    }))}
                                  >
                                    {filterSystemGroupMembers(group.members.slice(1), systemFacet[group.id]).map((member) => (
                                      <div key={member.identity ?? member.index}>{renderTurn(member)}</div>
                                    ))}
                                  </TranscriptSystemGroup>
                                ) : renderTurn(t)}
                                {/* host per-turn extension (touched-files panels etc.) —
                                    rendered under the card, inside the turn's anchor block */}
                                {renderTurnPanel ? renderTurnPanel(t) : null}
                                {turnCommits.map((c) => <CheckpointMarker key={c.hash} commit={c} />)}
                              </div>
                              </NoteRow>
                              {internal && heldBefore(internal.firstTurn)}
                              {internal && <TranscriptBoundary boundary={internal} loading={loadingSegment === internal.loadSegment} onLoadMore={() => loadBoundary(internal)} />}
                              {segmentMode && internal && isWordlessAssistant(firstVisibleAfter(internal.lastTurn)) && continuation('from the unloaded turns between')}
                            </Fragment>
                          )
                        })}
                          {heldBefore(trailing?.firstTurn ?? Infinity)}
                          {trailing && <TranscriptBoundary boundary={trailing} loading={loadingSegment === trailing.loadSegment} onLoadMore={() => loadBoundary(trailing)} />}
                          {segmentMode && continuationProp && (
                            <div className="txn-segboundary txn-segboundary-newer" data-transcript-continuation>
                              <span className="txn-segboundary-rule" aria-hidden="true" />
                              <div className="txn-segboundary-controls">
                                {(continuationProp.state === TranscriptContinuationState.More || continuationProp.state === TranscriptContinuationState.Loading)
                                  ? <button type="button" className="txn-segboundary-load" aria-label={TranscriptContinuationLabels.LoadMore} disabled={continuationProp.state === TranscriptContinuationState.Loading || typeof continuationProp.onLoadMore !== 'function'} onClick={continuationProp.onLoadMore}>{continuationProp.state === TranscriptContinuationState.Loading ? 'loading' : 'load more'}</button>
                                  : continuationProp.notice}
                              </div>
                            </div>
                          )}
                        </>
                      )
                    })()}
                    {looseCommits.map((c) => <CheckpointMarker key={c.hash} commit={c} />)}
                  </div>
                </div>
              )}
              {/* the reader's trailing edge: the one width control. It lives inside the trace
                  (not the header) so it tracks the column, and only ever writes the width.
                  A viewport-bound column has no adjustable range, so it has no handle. */}
              {ledger && viewMode === ViewMode.List && readerFullPx != null && readerFullPx > READER_MIN && (
                <div
                  className="txn-reader-handle"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="reading width"
                  aria-valuemin={READER_MIN}
                  aria-valuemax={readerMaxPx(readerFullPx)}
                  aria-valuenow={readerPx ?? readerMaxPx(readerFullPx)}
                  aria-valuetext={readerDragWidth == null && readerStored === READER_FULL ? 'full width' : `${readerPx} pixels wide`}
                  tabIndex={0}
                  onPointerDown={onReaderPointerDown}
                  onPointerMove={onReaderPointerMove}
                  onPointerUp={onReaderPointerUp}
                  onPointerCancel={onReaderPointerUp}
                  onPointerLeave={onReaderPointerLeave}
                  onLostPointerCapture={onReaderLostPointerCapture}
                  onKeyDown={onReaderKeyDown}
                />
              )}
            </div>
          )}

          {lists[tab] && listHead(lists[tab])}
          {tab === TranscriptTab.Highlights && (highlights.length > 0 || scorecardBands.length > 0) && (
            <div className="txn-highlights">
              <Scorecard bands={scorecardBands} />
              <div className="txn-hl-cards">
                {highlights.map((h) => {
                  const Icon = HIGHLIGHT_ICON[h.kind] ?? Sparkles
                  const isStatic = h.kind === 'checkpoint'
                  return (
                    <button key={h.id} type="button" className={'txn-hl-card' + (isStatic ? ' txn-hl-static' : '')} disabled={isStatic} onClick={() => !isStatic && jumpTo(h.turn)}>
                      <span className={'txn-hl-ico' + (h.err ? ' txn-hl-err' : '')}>
                        {h.kind === 'final' && session.harness ? <ProviderIcon harness={session.harness} accent /> : <Icon size={15} aria-hidden="true" />}
                      </span>
                      <span className="txn-hl-text">
                        <span className="txn-hl-title">{h.title}{h.tag && !h.title.toLowerCase().includes(h.tag.toLowerCase()) && <span className="txn-hl-tag">{h.tag}</span>}</span>
                        {h.sub && <span className="txn-hl-sub">{h.sub}</span>}
                        {h.stat && <span className="txn-hl-stat tnum">{h.stat}</span>}
                      </span>
                      <span className="txn-hl-side">
                        {h.err && <span className={'chip chip-err txn-pill' + (titleSaysFailed(h.title) ? ' txn-hl-said' : '')} aria-hidden={titleSaysFailed(h.title) || undefined}><AlertTriangle size={14} aria-hidden="true" /> {FAILED_MARK}</span>}
                        {h.tokens && <span className="txn-tokbadge tnum"><Coins size={14} aria-hidden="true" /> {h.tokens}</span>}
                        {h.time && <span className="txn-hl-time">{h.time}</span>}
                        {!isStatic && <ChevronRight size={14} aria-hidden="true" />}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {tab === TranscriptTab.Diffs && diffs.length > 0 && (
            <div className="txn-diffs">
              {diffMode === 'file' ? (
                [...diffsByPath].map(([path, entries]) => {
                  const adds = entries.reduce((n, d) => n + d.adds, 0)
                  const dels = entries.reduce((n, d) => n + d.dels, 0)
                  const open = diffGroupsOpen[path] ?? true // file groups default open
                  return (
                    <div className="txn-filegroup" key={path}>
                      <div className="txn-fg-bar">
                      <button type="button" className="txn-fg-head" ref={(el) => { if (el) diffGroupRefs.current.set(path, el); else diffGroupRefs.current.delete(path) }} aria-expanded={open} onClick={() => setDiffGroupsOpen((m) => ({ ...m, [path]: !(m[path] ?? true) }))}>
                        {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                        <Pencil size={14} aria-hidden="true" />
                        <span className="txn-fg-path"><FilePath path={path} short={mobile ? fileNames.get(path) : undefined} /></span>
                        {/* on a phone the rows below already count the edits, and the file's name needs the room */}
                        {entries.length > 1 && !(mobile && open) && <span className="txn-fg-count tnum">{countOf(entries.length, 'edit')}</span>}
                        <span className="txn-churn tnum"><span className="txn-churn-add">+{adds}</span> <span className="txn-churn-del">−{dels}</span></span>
                      </button>
                      {/* one edit says everything the file's row says, so it has no row of its own */}
                      {entries.length === 1 && entries[0].turn != null && <button type="button" className="txn-jump" aria-label={`jump to ${editTurnName(entries[0].turn)}`} onClick={() => jumpTo(entries[0].turn)}>{editTurnName(entries[0].turn)} <ArrowRight size={14} aria-hidden="true" /></button>}
                      </div>
                      {open && entries.map((d, i) => <DiffEntryCard key={i} entry={d} label={editTurnName(d.turn)} bare={entries.length === 1} onJump={d.turn != null ? () => jumpTo(d.turn) : undefined} />)}
                    </div>
                  )
                })
              ) : (
                [...diffsByTurn].map(([turn, entries]) => (
                  <div className="txn-filegroup" key={turn ?? 'none'}>
                    <div className="txn-fg-bar txn-fg-turn">
                      <span className="tnum">{editTurnName(turn)}</span>
                      {entries.length > 1 && <span className="txn-fg-count tnum">{countOf(entries.length, 'edit')}</span>}
                      {turn != null && <button type="button" className="txn-jump" onClick={() => jumpTo(turn)}>jump to turn <ArrowRight size={14} aria-hidden="true" /></button>}
                    </div>
                    {entries.map((d, i) => <DiffEntryCard key={i} entry={d} label={<FilePath path={d.path} short={mobile ? fileNames.get(d.path) : undefined} />} />)}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === TranscriptTab.Files && files.length > 0 && (
            <div className="txn-files">
              <table className="dtable txn-filetable">
                <thead>
                  <tr>
                    <th><button type="button" className="txn-sort" onClick={() => setFileSort((s) => ({ key: 'path', dir: s.key === 'path' && s.dir === 'asc' ? 'desc' : 'asc' }))}>file {fileSort.key === 'path' ? (fileSort.dir === 'asc' ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />) : null}</button></th>
                    <th className="txn-files-churn-col"><button type="button" className="txn-sort" onClick={() => setFileSort((s) => ({ key: 'churn', dir: s.key === 'churn' && s.dir === 'asc' ? 'desc' : 'asc' }))}>lines +/− {fileSort.key === 'churn' ? (fileSort.dir === 'asc' ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />) : null}</button></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedFiles.map((f) => (
                    <tr key={f.path} className="txn-filerow">
                      <td>
                        <button
                          type="button"
                          className="txn-file-cell"
                          onClick={() => openFile(f)}
                          aria-label={`${f.path}, ${diffsByPath.has(f.path) ? 'jump to diffs' : 'jump to last read'}`}
                          title={diffsByPath.has(f.path) ? 'jump to diffs' : 'jump to last read'}
                        >
                          {f.edited ? <Pencil size={14} aria-hidden="true" /> : <FileText size={14} aria-hidden="true" />}
                          <span className="txn-file-path"><FilePath path={f.path} short={fileNames.get(f.path) ?? f.leaf} /></span>
                          <span className="txn-file-counts tnum">{fileUses(f)}</span>
                        </button>
                      </td>
                      <td className="txn-files-churn-col">
                        {f.adds || f.dels ? (
                          <span className="txn-churn tnum"><span className="txn-churn-add">+{f.adds}</span> <span className="txn-churn-del">−{f.dels}</span></span>
                        ) : (<span className="txn-readonly tnum" title="read-only, no edits">—</span>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === TranscriptTab.Annotations && annotations.length > 0 && (
            <div className="txn-annotations">
              {annotations.map((a) => {
                const meta = ANNOTATION_META[a.kind] ?? { label: a.kind, icon: AlertTriangle, chip: '', tip: a.kind }
                const Icon = meta.icon
                // the annotated turn's role and label are derived from the VM (not carried on the annotation).
                const annoTurn = turns.find((t) => t.index === a.turn)
                const annoRole = annoTurn?.role
                const annoLabel = annoTurn && !annoTurn.numberAbsent && annoTurn.label ? annoTurn.label : a.turn
                return (
                  <Tooltip key={a.id} content={meta.tip}><button type="button" className="txn-anno-row" onClick={() => jumpTo(a.turn)}>
                    <span className="txn-anno-turn tnum">turn {annoLabel}{annoRole ? ', ' + annoRole : ''}</span>
                    <span className={'chip txn-pill ' + meta.chip}><Icon size={14} aria-hidden="true" /> {meta.label}</span>
                    {/* the chip already says what kind it is; only a failure has more to add before its command */}
                    {(a.kind === 'error' || !a.preview) && <span className="txn-anno-label">{a.label}</span>}
                    {a.preview && <span className="txn-anno-preview mono">{a.preview}</span>}
                    <ChevronRight size={14} aria-hidden="true" />
                  </button></Tooltip>
                )
              })}
            </div>
          )}

        </section>

        {/* RIGHT: filters */}
          <Collapsible as="aside" className="txn-rail txn-rail-right" aria-label="filters"
            open={!searchOpen && !zenActive && tabHasFilters && rightRailOpen} keepMounted animateSize={false}>
            <div className="txn-rail-head">
              <SlidersHorizontal size={14} aria-hidden="true" /> <span className="txn-rail-title">filters</span>
              {filtersActive > 0 && <span className="chipx-count unread tnum">{filtersActive}</span>}
              <button type="button" className="txn-rail-collapse" aria-label="collapse filters" title="collapse" onClick={() => { railFocusRef.current = 'right'; commitSidebarLayout({ filters: false }) }}>
                <PanelRightClose size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="txn-rail-body" id="txn-rail-right-body">
              {directory?.complete === false && <p className="txn-scope">in the loaded part of the session</p>}
              <FiltersRail
                tab={tab}
                filters={filters}
                onFiltersChange={setFilters}
                counts={counts}
                checkpoints={commits}
                filtersActive={filtersActive}
                onClear={() => setFilters(DEFAULT_FILTERS)}
                onJumpStart={() => jumpTo(navigableTurns[0]?.index ?? 0, { switchTab: false })}
                onJumpLatest={() => jumpTo(navigableTurns[navigableTurns.length - 1]?.index ?? 0, { switchTab: false })}
              />
            </div>
          </Collapsible>
          <Collapsible className="txn-rail-strip txn-rail-strip-right"
            open={!searchOpen && !zenActive && tabHasFilters && !rightRailOpen} keepMounted animateSize={false}>
            <button type="button" className="txn-rail-reopen" aria-label={filtersActive > 0 ? `expand filters, ${filtersActive} on` : 'expand filters'} title="expand filters" onClick={() => { railFocusRef.current = 'right'; commitSidebarLayout({ filters: true }) }}>
              <PanelRightOpen size={14} aria-hidden="true" />
              <span className="txn-rail-strip-label">filters{filtersActive > 0 ? <span className="chipx-count unread tnum">{filtersActive}</span> : null}</span>
            </button>
          </Collapsible>
      </div>
      </div>

      {/* ===================== OVERLAYS ===================== */}
      <dialog
        id={mobileDrawerId}
        ref={mobileDialogRef}
        className="txn-mobile-drawer"
        aria-label={mobileDrawer === 'outline' ? 'user turns' : 'filters'}
        onTransitionEnd={(event) => { if (event.target === event.currentTarget && event.propertyName === 'display' && !mobileDrawer) setExitingMobileDrawer(null) }}
        onClose={() => {
          // Resizing out of compact mode removes its opener. Return to the
          // corresponding desktop rail instead of leaving focus on the page body.
          if (!mobile) {
            const side = mobileDrawerKindRef.current === 'outline' ? 'left' : 'right'
            viewerRef.current?.querySelector(`.txn-rail-${side}[aria-hidden="false"] .txn-rail-collapse, .txn-rail-strip-${side}[aria-hidden="false"] .txn-rail-reopen`)?.focus({ preventScroll: true })
          }
        }}
        onCancel={(event) => { event.preventDefault(); closeMobileDrawer() }}
        onKeyDown={onDrawerKey}
        onClick={(event) => { if (event.target === event.currentTarget) closeMobileDrawer() }}
      >
        {(mobileDrawer || exitingMobileDrawer) && <div className="txn-mobile-drawer-panel" inert={!mobileDrawer} onTransitionEnd={(event) => { if (event.target === event.currentTarget && event.propertyName === 'transform' && !mobileDrawer) setExitingMobileDrawer(null) }}>
          <div className="txn-mobile-drawer-head">
            <button type="button" aria-pressed={mobileDrawer === 'outline'} onClick={() => { mobileOpenerRef.current = mobileToolsRef.current; if (mobileDrawer === 'outline') closeMobileDrawer(); else setMobileDrawer('outline') }}>user turns</button>
            {tabHasFilters && <button type="button" aria-pressed={mobileDrawer === 'filters'} onClick={() => { mobileOpenerRef.current = mobileToolsRef.current; if (mobileDrawer === 'filters') closeMobileDrawer(); else setMobileDrawer('filters') }}>filters</button>}
            <button type="button" aria-label="close drawer" onClick={closeMobileDrawer}><X size={14} aria-hidden="true" /></button>
          </div>
          <div className="txn-mobile-drawer-body">
            {mobileDrawer === 'filters' && directory?.complete === false && <p className="txn-scope">in the loaded part of the session</p>}
            {(mobileDrawer || exitingMobileDrawer) === 'outline'
              ? <OutlineRail viewModel={pickedSteps && wholeRead ? wholeRead : railViewModel} only={pickedSteps} onClearOnly={() => setGraphPick(null)} awaited={turnsAwaited} partial={segmentMode && !scope?.complete} tab="trace" presentation={presentation} activeTurn={activeTurn} onJump={(idx) => { jumpTo(idx); closeMobileDrawer() }} />
              : <FiltersRail tab={tab} filters={filters} onFiltersChange={setFilters} counts={counts} checkpoints={commits} filtersActive={filtersActive}
                onClear={() => setFilters(DEFAULT_FILTERS)}
                onJumpStart={() => { jumpTo(navigableTurns[0]?.index ?? 0, { switchTab: false }); closeMobileDrawer() }}
                onJumpLatest={() => { jumpTo(navigableTurns[navigableTurns.length - 1]?.index ?? 0, { switchTab: false }); closeMobileDrawer() }} />}
          </div>
        </div>}
      </dialog>
      {/* per-turn label popover — rendered ONLY when canLabel (capability-gated). */}
      {canLabel && labelFor != null && (
        <LabelPopover key={labelFor.index} turnId={labelFor.index} turnLabel={labelFor.turnLabel} anchorRef={labelAnchorRef} current={savedLabels[labelFor.index]} onSave={saveLabel} onClose={() => setLabelFor(null)} />
      )}

      {/* The bottom bar carries the session views as its first row and the (keyboard-only) hint
          and position as a smaller second one. The tab row never leaves — a touch screen has no
          keyboard, but it still needs to reach every view. */}
      <footer className="txn-footer">
        <Collapsible open={mobile && mobileToolsOpen} keepMounted className="txn-mobile-utilities">
        <div className="txn-mobile-controls">
          {mobile && utilityActions}
          {mobile && showTail && moreActions}
          <button className="txn-mobile-rail-button" ref={mobileOutlineRef} type="button" aria-label="user turns" title="user turns" aria-controls={mobileDrawerId} aria-expanded={mobileDrawer === 'outline'} onClick={() => { mobileOpenerRef.current = mobileToolsRef.current; setMobileToolsOpen(false); setMobileDrawer('outline') }}><LayoutList size={14} aria-hidden="true" /></button>
          {notes && onList && !searchOpen && <button className="txn-mobile-rail-button" type="button" aria-label="notes" title="notes" aria-pressed={turnNotes.open} onClick={() => { setMobileToolsOpen(false); turnNotes.show(!turnNotes.open) }}><StickyNote size={14} aria-hidden="true" /></button>}
          {tabHasFilters && <button className="txn-mobile-rail-button" ref={mobileFiltersRef} type="button" aria-label="filters" title="filters" aria-controls={mobileDrawerId} aria-expanded={mobileDrawer === 'filters'} onClick={() => { mobileOpenerRef.current = mobileToolsRef.current; setMobileToolsOpen(false); setMobileDrawer('filters') }}><SlidersHorizontal size={14} aria-hidden="true" /></button>}
        </div>
        </Collapsible>
        <div className="txn-foot-tabs">
          {tabStrip}
          <div
            ref={moreRef}
            className={'txn-foot-more' + (placeInMore ? ' txn-foot-more-here' : '')}
            onMouseDownCapture={(event) => { if (event.target.closest('.menu-trigger')) moreFocusRef.current = readTraceReadingSnapshot()?.focusOrigin ?? null }}
          >
            <Menu label={placeInMore ? <span id={`${tabsId}-${placeInMore}`} aria-current="true">{TAB_LABEL[placeInMore]}</span> : 'more'} ariaLabel={placeInMore ? `${TAB_LABEL[placeInMore]}, more views` : 'more views'} size="sm" side="top" align="start" items={TAB_ORDER.filter((id) => !shownTabs.includes(id)).map((id) => ({ label: `${TAB_LABEL[id]} ${listCount(lists[id]) ?? ''}`.trim(), onSelect: () => selectFromMore(id) }))} />
          </div>
          {mobile && zenActive && zenControl}
          {showSearchTrigger && (
            <button
              type="button"
              className="btn btn-secondary txn-search-trigger"
              aria-keyshortcuts="Meta+F Control+F"
              onClick={openSearch}
            >
              <Search size={14} aria-hidden="true" />
              <span className="txn-search-trigger-text">search transcript</span>{' '}
              <kbd className="kbd-key txn-search-key">⌘F</kbd>
            </button>
          )}
          {mobile && <button ref={mobileToolsRef} type="button" className="txn-mobile-tools-toggle" aria-label={filtersActive > 0 ? `transcript tools, filters: ${formatInteger(filtersActive)} on` : 'transcript tools'} title="transcript tools" aria-expanded={mobileToolsOpen} onClick={() => setMobileToolsOpen(open => !open)}><MenuIcon size={14} aria-hidden="true" />{filtersActive > 0 && <span className="txn-tools-count tnum" aria-hidden="true">{formatInteger(filtersActive)}</span>}</button>}
        </div>
        {(footerHints || footerProgress) && (
          <div className="txn-foot-meta">
            {footerHints && (
              <div className="txn-hint">
                {searchOpen
                  ? <><kbd className="kbd-key">↑</kbd><kbd className="kbd-key">↓</kbd> move, <kbd className="kbd-key">esc</kbd> close</>
                  : <>{!showSearchTrigger && <><kbd className="kbd-key">⌘</kbd><kbd className="kbd-key">f</kbd> search, </>}<kbd className="kbd-key">j</kbd>/<kbd className="kbd-key">k</kbd> step turns</>}
              </div>
            )}
            {footerProgress && (
              <div className="txn-progress tnum" aria-hidden="true">{progress.cur} of {progress.total}</div>
            )}
          </div>
        )}
      </footer>
    </div>
    </MarkdownContext.Provider>
  )
}
