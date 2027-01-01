/* barrel: the single import surface for the ported + new tier-2 components.
   visual styling lives in src/index.css (token-driven classes) — import that once at
   the app / storybook root; these components only emit the matching class names. */
export { default as Button, ButtonGroup, Segmented } from './Button.jsx'
export { default as Input, Textarea, Select, Field } from './Input.jsx'
export { default as Checkbox, Radio, RadioGroup } from './Checkbox.jsx'
export { default as Switch } from './Switch.jsx'
export { default as Chip, FilterChip, StatusDot, CountBadge } from './Chip.jsx'
export { default as Card, CardImg, Row, MetaItem } from './Card.jsx'
export { default as Tabs } from './Tabs.jsx'
export { default as Breadcrumb, Steps } from './Breadcrumb.jsx'
export { default as Pager } from './Pager.jsx'
export { default as Pagination } from './Pagination.jsx'
export { default as Menu } from './Menu.jsx'
export { default as Tooltip, Popover } from './Tooltip.jsx'
export { Avatar, AvatarGroup, Kbd, KbdChord, Tag } from './Avatar.jsx'
export { default as BrandMark, resolveBrand } from './BrandMark.jsx'
// the one in-app wheat mark, as geometry a host can draw
export { WHEAT_LOGO } from './brand-geometry.js'
// the one number format for every numeric display: compact counts, exact integers, costs, decimals
export { formatCount, formatInteger, formatCost, formatDecimal, MISSING_NUMBER } from './format.js'
export { providerAccent, providerDisplayName } from './provider-policy.js'
export { default as EmptyState } from './EmptyState.jsx'
export { Skeleton, Progress, Spinner, Toast, FeedbackPanel } from './Feedback.jsx'
export { default as DataTable } from './DataTable.jsx'
export { DataTableToolbar, DataTablePaginationControls } from './DataTableControls.jsx'
/* the shared transcript library table: the table, the two grouping helpers a host uses to
   build a page's key unions, the contract types a host annotates its composed view with,
   and the ColumnAlign closed set a host column declares. the named value export keeps the
   grouping helpers visible to the component manifest; the typedef aliases carry the
   generic types a host imports from ./ui. */
export { TranscriptLibraryTable, groupPageRows, groupKeysFor } from './TranscriptLibraryTable.jsx'
/* the first cell of a one-line row, and the one menu for how a list is shown */
export { default as TranscriptRowTitle } from './TranscriptRowTitle.jsx'
export { default as ViewMenu, ViewMenuOne, ViewMenuMany } from './ViewMenu.jsx'
/**
 * @template {string} Value
 * @typedef {import('./ViewMenu.jsx').ViewOption<Value>} ViewOption
 */
/**
 * @template {import('./closed-value.js').ClosedValue<string, string>} GroupBy
 * @template {import('./closed-value.js').ClosedValue<string, string>} ColumnId
 * @typedef {import('./TranscriptLibraryTable.jsx').SavedView<GroupBy, ColumnId>} SavedView
 */
/**
 * @template Row
 * @template {import('./closed-value.js').ClosedValue<string, string>} ColumnId
 * @typedef {import('./TranscriptLibraryTable.jsx').TranscriptLibraryColumn<Row, ColumnId>} TranscriptLibraryColumn
 */
/**
 * @template Row
 * @template {import('./closed-value.js').ClosedValue<string, string>} GroupBy
 * @template {import('./closed-value.js').ClosedValue<string, string>} ColumnId
 * @typedef {import('./TranscriptLibraryTable.jsx').TranscriptLibraryTableProps<Row, GroupBy, ColumnId>} TranscriptLibraryTableProps
 */
/** @typedef {import('./TranscriptLibraryTable.jsx').TranscriptLibraryPage} TranscriptLibraryPage */
/**
 * @template Row
 * @typedef {import('./groupPageRows.js').TranscriptLibraryGroup<Row>} TranscriptLibraryGroup
 */
export { ColumnAlign, ALL_COLUMN_ALIGNS, parseColumnAlign } from './table/column-align.js'
export { default as ChartBar } from './ChartBar.jsx'
export { default as ChartLine } from './ChartLine.jsx'
export { default as Sparkline } from './Sparkline.jsx'
export { default as Accordion } from './Accordion.jsx'
export { default as SessionGroupDisclosure } from './SessionGroupDisclosure.jsx'
export { default as HelperGroup, HelperGroupListItem, HelperThreadRow, useHelperSelection, helperOwnerState, helperSelectionIds, helperOwnerToggle, helperMemberToggle, HELPER_OWNER_STATE } from './HelperGroup.jsx'
export { default as Timeline, TimelineItem, ToolCall, ThinkingBlock } from './Timeline.jsx'
export { default as ToastProvider, useToast } from './ToastHost.jsx'
export { default as DateRange, DateRangeCalendar, formatRange, DATE_PRESETS } from './DateRange.jsx'
export { default as Dialog } from './Dialog.jsx'
/** @typedef {import('./data-attributes.js').DataAttributes} DataAttributes */
export { default as CommandPalette } from './CommandPalette.jsx'
/* tier-3 "in use" composites (peasant app families). these ship their OWN colocated css file
   (imported by the component), not src/index.css, so they stay self-contained; the styling still
   reads only system tokens. */
export { default as MapNode, IntensitySwatch, RampLegend, Heatmap, IntensityScope, coverageLevel, effortLevel, locSize } from './Intensity.jsx'
export { default as Treemap, squarify } from './Treemap.jsx'
export { default as CommitGraph } from './CommitGraph.jsx'
/** @typedef {import('./graph/timelineNavigation.js').TimelineNavigationAction} TimelineNavigationAction */
export { default as DiffView } from './DiffView.jsx'
export { default as StepWizard, StepIndicator, StepWizardFrame } from './StepWizard.jsx'
export { default as TimeStrip } from './TimeStrip.jsx'
export { default as Explainer, Term } from './Explainer.jsx'
export { default as RedactionReview, WhereDoesThisGo } from './Redaction.jsx'
/* tier-3, second pass: the governance / map / viewer / onboarding families that complete the set
   needed to rebuild peasant + village from scratch. all colocated-css, tokens-only. */
export { default as ConsentDialog, ConsentSummary } from './ConsentDialog.jsx'
export { default as PolicySelect } from './PolicySelect.jsx'
export { default as ModerationQueue, ApprovalBar } from './ModerationQueue.jsx'
export { default as RoleRoster, ConfirmInline, DangerZone } from './RoleRoster.jsx'
export { default as MapCanvas } from './MapCanvas.jsx'
export { default as RailShell, RailSection, SplitRail } from './RailShell.jsx'
export { default as AppSidebar, AppSidebarLayout, AppPage, APP_SIDEBAR_APPS } from './AppSidebar.jsx'
/** @typedef {import('./AppSidebar.jsx').AppSidebarProps} AppSidebarProps */
/** @typedef {import('./AppSidebar.jsx').AppSidebarLayoutProps} AppSidebarLayoutProps */
/** @typedef {import('./AppSidebar.jsx').AppPageProps} AppPageProps */
/** @typedef {import('./AppSidebar.jsx').AppSidebarGroup} AppSidebarGroup */
/** @typedef {import('./AppSidebar.jsx').AppSidebarItem} AppSidebarItem */
/** @typedef {import('./AppSidebar.jsx').AppSidebarApp} AppSidebarApp */
/** @typedef {import('./AppSidebar.jsx').AppSidebarAccount} AppSidebarAccount */
export { default as ProviderIcon, ProviderTag, ProviderName, AccentLegend, PROVIDER_ACCENT } from './ProviderIcon.jsx'
export { default as StepsWaterfall } from './StepsWaterfall.jsx'
export { default as GroupedMultiSelect } from './GroupedMultiSelect.jsx'
export { default as SelectionTree } from './SelectionTree.jsx'
export {
  SelectionNodeKind,
  SelectionNodeState,
  ALL_SELECTION_NODE_KINDS,
  ALL_SELECTION_NODE_STATES,
  parseNodeKind,
  parseNodeState,
  SelectionNodeParseError,
} from './selection-tree-values.js'
export { default as EvidenceCaption, EvidenceTarget } from './EvidenceCaption.jsx'
export { default as PromptDigest } from './PromptDigest.jsx'
export { PhaseDivider, Phase, TaskBoundary, CheckpointMarker, TurnContextBar } from './TranscriptMarkers.jsx'
export { default as ToolCallRenderer } from './ToolRenderers.jsx' // distinct from Timeline's ToolCall
export { default as Tour } from './Tour.jsx'
export { default as ConnectionPill, DataState, TeachingEmptyState, LocalOfflineBanner } from './ConnectionState.jsx'
export { default as SignInProviders, HandleClaim, OnboardingCard } from './SignIn.jsx'
export { default as CliSteps, CommandBlock, GettingStarted } from './CliOnboard.jsx'
export { default as FacetRail } from './FacetRail.jsx'
export { StatTile, StatGrid, GovTile, ProviderBars } from './StatTiles.jsx'
export { default as StatsStrip } from './StatsStrip.jsx'
export { default as CopyIconButton } from './CopyIconButton.jsx'
export { default as OverflowList } from './OverflowList.jsx'
export { default as PublishJobs } from './PublishJobs.jsx'
/** @typedef {import('./PublishJobs.jsx').PublishJob} PublishJob */
/** @typedef {import('./PublishProgress.jsx').PublishStep} PublishStep */
/** @typedef {import('./Publish.jsx').CollectiveChoice} CollectiveChoice */
export { PublishStepState, PublishJobState, PUBLISH_STEP_STATES, PUBLISH_JOB_STATES, parsePublishStepState, parsePublishJobState } from './publish-values.js'
export { PublishStateLabel, PublishBar, AccessList, CollectivePicker, PublishDialog, PUBLISH_STATES, PUBLISH_DIALOG_STATES } from './Publish.jsx'
/** @typedef {import('./PublishReview.jsx').PublishReview} PublishReview */
/* the review before publishing: the parts, the person's review as a value, and the closed sets.
   the host keeps the value, supplies what there is to review and decides what blocks publishing. */
export { default as PrivacyReview } from './PrivacyReview.jsx'
export { default as ReviewTranscript } from './ReviewTranscript.jsx'
export { RedactedImage, ReviewImageGrid, ReviewImageDialog } from './ReviewImages.jsx'
export { FilesLeftOut } from './ReviewFiles.jsx'
export { default as RedactedList } from './RedactedList.jsx'
export { AgentReviewButton, AgentReviewDialog } from './AgentReview.jsx'
export { startReview as startPrivacyReview, reviewCounts as privacyReviewCounts, showPane as showReviewPane, openStepById as openReviewStep } from './privacy-review.js'
export { AutoPublishLeftOut, ReviewChoice, ReviewPane, UnshareChoice } from './privacy-review-values.js'
export { AutoPublishSetting, AutoPublishWarning, AutoPublishReport, UnshareDialog } from './AutoPublish.jsx'
/** @typedef {import('./privacy-review.js').ReviewData} ReviewData */
/** @typedef {import('./privacy-review.js').ReviewGroup} ReviewGroup */
/** @typedef {import('./privacy-review.js').ReviewStep} ReviewStep */
/** @typedef {import('./privacy-review.js').ReviewFiles} ReviewFiles */
/** @typedef {import('./privacy-review.js').ReviewFileText} ReviewFileText */
/** @typedef {import('./privacy-review.js').ReviewSpot} ReviewSpot */
/** @typedef {import('./privacy-review.js').ReviewImage} ReviewImage */
/** @typedef {import('./privacy-review.js').RedactedDetail} RedactedDetail */
/** @typedef {import('./privacy-review.js').RedactedCategory} RedactedCategory */
/** @typedef {import('./privacy-review.js').PrivacyReviewValue} PrivacyReviewValue */
/** @typedef {import('./PrivacyReview.jsx').ReviewAgent} ReviewAgent */
/** @typedef {import('./AutoPublish.jsx').AutoPublishedSession} AutoPublishedSession */
/** @typedef {import('./AutoPublish.jsx').AutoPublishCollective} AutoPublishCollective */
export { SettingRow, SettingGroup, SettingStatus, SETTING_ROW_STATES } from './Settings.jsx'
export { SettingsNav, SettingsLayout } from './SettingsNav.jsx'
/** @typedef {import('./SettingsNav.jsx').SettingsNavSection} SettingsNavSection */
/** @typedef {import('./SettingsNav.jsx').SettingsNavProps} SettingsNavProps */
/** @typedef {import('./SettingsNav.jsx').SettingsLayoutProps} SettingsLayoutProps */
export { default as RepoPicker } from './RepoPicker.jsx'
export { default as VisibilitySegmented, VisibilityEye, ScopeChip, FocusedModeToggle } from './VisibilityControl.jsx'
export { default as InUseShell, GraphAppShell, GraphSectionNav, IN_USE_APPS, LOCAL_APP_SECTIONS, GRAPH_APP_SECTIONS } from './inuse/InUseShell.jsx'
export { default as VillageObservations } from './VillageObservations.jsx'
/** @typedef {import('./VillageObservations.jsx').VillageObservationsProps} VillageObservationsProps */
/** @typedef {import('./VillageObservations.jsx').ObservationDomain} ObservationDomain */
/** @typedef {import('./VillageObservations.jsx').ObservedCollective} ObservedCollective */
/** @typedef {import('./VillageObservations.jsx').ContributionEvidenceCategory} ContributionEvidenceCategory */
/** @typedef {import('./VillageObservations.jsx').ContributionEvidenceRow} ContributionEvidenceRow */
/* transcript family: the schema-backed wire contract + cooked TranscriptViewModel, plus the lifted
   single-transcript components (composite + primitives) and the graph node visuals. The two
   sub-barrels carry the actual surface, so additions land in those files rather than on this
   hand-maintained barrel. */
export * from './transcript/index.js'
export * from './transcript/graph/index.js'
// Canonical engine-derived category bindings and same-name types come from Schema.
export {
  RedactionCategory,
  RedactionCategoryLabel,
  AllRedactionCategories,
  AllRedactionCategoryLabels,
  isRedactionCategory,
  parseRedactionCategory,
  parseRedactionCategoryLabel,
  redactionCategoryFromLabel,
  redactionCategoryLabel,
} from '@peasant-labs/schema'
