#!/usr/bin/env node
import { existsSync, statSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as ui from '../dist/lib/ui.js'
import * as icons from '../dist/lib/icons.js'
import * as closedValue from '../dist/lib/closed-value.js'
import * as graph from '../dist/lib/graph.js'
import * as commons from '../dist/lib/commons.js'
import * as analytics from '../dist/lib/analytics.js'
import YAML from 'yaml'

const helperFixtures = YAML.parse(readFileSync(new URL('./testdata/helper_group_listing.yaml', import.meta.url), 'utf8'))
const observationFixtures = YAML.parse(readFileSync(new URL('./testdata/village-observations.yaml', import.meta.url), 'utf8'), { merge: true })
const sectionFixtures = YAML.parse(readFileSync(new URL('./testdata/app-sections.yaml', import.meta.url), 'utf8'))

// Types-emit assertion (runs after `tsc -p tsconfig.lib.json`). tsconfig.lib has
// noEmitOnError:false, so a silent declaration-emit failure (bad include glob,
// wrong outDir) would ship a package whose ./ui + ./icons "types" paths 404 —
// runtime fine, types broken. The exports map points ./ui types -> index.d.ts
// and ./icons types -> icons.d.ts, so assert both exist and are non-empty.
const TYPES = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'lib', 'types')
const typeFailures = []
// index.d.ts/icons.d.ts back ./ui + ./icons; graph/commons back the per-surface
// ./graph + ./commons entries (their "types" targets in package.json exports).
for (const decl of ['index.d.ts', 'icons.d.ts', 'closed-value.d.ts', 'graph/index.d.ts', 'commons/index.d.ts', 'analytics/index.d.ts', 'share/index.d.ts']) {
  const p = join(TYPES, decl)
  if (!existsSync(p)) typeFailures.push(`${decl}: missing from dist/lib/types (tsc did not emit it)`)
  else if (statSync(p).size === 0) typeFailures.push(`${decl}: present but empty in dist/lib/types`)
}
if (typeFailures.length) {
  throw new Error(
    [
      'fairtrade smoke failed in scripts/smoke-lib.mjs: declaration-emit assertion failed after tsc.',
      'What went wrong: a "types" target named in package.json exports is missing/empty:',
      ...typeFailures.map((f) => `  - ${f}`),
      'Why it matters: consumers resolving @peasant-labs/fairtrade/ui or /icons types would hit a 404 type path.',
      'How to fix: check tsconfig.lib.json include/exclude + outDir and re-run pnpm build:lib.',
    ].join('\n'),
  )
}

const chartData = [{ label: 'a', count: 1 }, { label: 'b', count: 2 }]
const diffHunks = [
  {
    header: '@@ -1,1 +1,1 @@',
    lines: [
      { type: 'del', oldNo: 1, text: 'old line' },
      { type: 'add', newNo: 1, text: 'new line' },
    ],
  },
]
const commits = [{ id: 'abc123', lane: 0, message: 'initial package smoke', session: true, time: 'now' }]
const steps = [{ id: 'one', label: 'one' }, { id: 'two', label: 'two' }]
const timelineItem = { id: 't1', kind: 'turn', role: 'user', label: '1', body: 'hello' }
const timelineTool = { id: 'tool1', kind: 'read', name: 'Read', preview: 'src/index.css', path: 'src/index.css' }
const rendererTool = { kind: 'read', status: 'ok', args: { file: 'src/index.css', excerpt: ':root {}' }, durationMs: 1 }

// transcript rendering primitives: cooked TranscriptViewModel fixtures so the smoke renders the
// real render path (the dumb components read these cooked shapes; they never parse wire).
const txnReadTool = { id: 'r1', name: 'Read', kind: 'read', group: 'read', preview: 'TurnRow.tsx', filePath: 'src/canvas/TurnRow.tsx', args: { file_path: 'src/canvas/TurnRow.tsx' }, output: 'export function TurnRow() {}' }
const txnBashTool = { id: 'b1', name: 'Bash', kind: 'execute', group: 'bash', preview: 'pnpm -r typecheck', exitCode: 0, durationMs: 820, args: { command: 'pnpm -r typecheck' }, output: 'ok' }
const txnTaskTool = { id: 'k1', name: 'Task', kind: 'other', group: 'tasks', preview: 'verify exports', args: { subagent_type: 'researcher', description: 'verify exports', prompt: 'check exports resolve' }, output: 'done' }
const txnDiffEntry = { path: 'src/lib/tasks.ts', leaf: 'tasks.ts', adds: 1, dels: 0, turn: 5, toolCallId: 't5a', hunks: [{ lines: [{ sign: 'ctx', oldNo: '1', newNo: '1', text: 'const a = 1' }, { sign: 'add', newNo: '2', text: 'const b = 2' }, { sign: 'add', text: '' }] }] }
const txnTurn = { index: 2, role: 'assistant', label: '2', depth: 0, provider: 'claude-code', content: 'Reading **TurnRow** before extracting it.', thinking: { text: 'read first', words: 2 }, toolCalls: [txnReadTool], annotations: [], tokens: { in: 2100, out: 640 }, timestamp: '2026-06-17T09:13:00Z' }
const txnUserTurn = { index: 0, role: 'user', label: '1', depth: 0, content: 'Port the transcript canvas into the shared package.', toolCalls: [], annotations: [], tokens: { in: 280, out: 0 } }

// a fully-populated cooked TranscriptViewModel + a complete capability surface, so the composite
// TranscriptViewer + the rails/timeline/scorecard render their real production path in the smoke.
const txnViewModel = {
  session: {
    id: 'sess_demo_0001', harness: 'claude-code', startTime: '', endTime: '', durationMins: 8,
    totalTokens: 18400, tokensIn: 12200, tokensOut: 6200, turnCount: 2, toolCallCount: 1,
    project: 'transcript-browser', model: 'claude-opus-4-7', outcome: 'resolved',
    git: { branch: 'main', insertions: 312, deletions: 24, commits: [{ hash: '9f3c1ad0', shortHash: '9f3c1ad', message: 'port TurnRow + tool renderers', turn: 2, adds: 312, dels: 24, files: 7 }] },
  },
  turns: [txnUserTurn, txnTurn],
  toolCallsById: new Map([[txnReadTool.id, txnReadTool]]),
  diffs: [txnDiffEntry],
  files: [{ path: 'src/lib/tasks.ts', leaf: 'tasks.ts', reads: 0, writes: 0, edits: 1, deletes: 0, adds: 3, dels: 1, edited: true, turn: 2 }],
  tasks: [{ id: 'task-0', index: 1, prompt: 'Port the transcript canvas into the shared package.', turnIndices: [0], durationMs: 300000, tools: 1, outcome: 'ok' }],
  highlights: [{ id: 'h1', kind: 'request', turn: 0, title: 'initial request', sub: 'Port the transcript canvas…', time: '8m ago' }],
  filterIndex: { toolGroupCounts: { edits: 1, bash: 0, read: 1, search: 0, fetch: 0, tasks: 0, other: 0 }, annotationsByTurn: {}, tags: [], tagCounts: {}, totalTurns: 2 },
  analytics: {
    phases: [{ id: 'exploration', label: 'exploration', from: 0, to: 1 }],
    scorecardBands: [{ id: 'token', label: 'token efficiency', band: 'watch', value: '8% retry tokens', detail: '1,300 tokens spent on the retry' }],
    patternAnnotations: [{ id: 'a1', kind: 'error', turn: 1, label: 'pnpm -r typecheck · exit 2', preview: 'error TS2532' }],
  },
}
const txnCaps = { canEdit: true, canLabel: true, canContribute: true, canChangeVisibility: true, canExport: true }
const txnFilters = { categories: { prompts: true, responses: true, thinking: true, toolcalls: true }, toolGroups: { edits: true, bash: true, read: true, search: true, fetch: true, tasks: true, other: true }, tags: { errors: false, retries: false, revert: false }, views: { hidden: true, expandAll: false, compact: false }, checkpoint: 'all' }

/* the digest the prompt-digest family renders: one item of each chain kind, with the header counts
   describing exactly that chain, so the smoke exercises all four rendering branches. */
const promptDigest = {
  header: {
    sessionCount: 1,
    promptCount: 1,
    commitsCovered: 1,
    commitsTotal: 1,
    harness: 'claude-code',
    redactionLevel: 'standard',
    villageUrl: 'https://village.example/pulls/peasant-labs/village/116',
  },
  skills: [{ name: '/toolkit:write-plan', invocationCount: 1 }],
  items: [
    { kind: 'session', transcriptId: '7b1e4d2a-9c3f-4e8b-a1d6-2f5c8e9a0b13', timestamp: '2026-09-06T14:00:00Z', text: 'session 1', promptCount: 1, commitCount: 1 },
    { kind: 'prompt', transcriptId: '7b1e4d2a-9c3f-4e8b-a1d6-2f5c8e9a0b13', timestamp: '2026-09-06T14:02:00Z', text: 'Add a GitHub check that posts the prompts behind a pull request.', turnIndex: 4, ordinal: 1 },
    { kind: 'skill', transcriptId: '7b1e4d2a-9c3f-4e8b-a1d6-2f5c8e9a0b13', timestamp: '2026-09-06T14:02:30Z', text: '/toolkit:write-plan', turnIndex: 5 },
    { kind: 'commit', transcriptId: '7b1e4d2a-9c3f-4e8b-a1d6-2f5c8e9a0b13', timestamp: '2026-09-06T14:41:00Z', text: '', commitSha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678' },
  ],
}

const libraryGroupBy = closedValue.closed('project', 'project')
const libraryColumnId = closedValue.closed('transcript', 'transcript')
const libraryColumns = [{ id: libraryColumnId, label: 'transcript', align: ui.ColumnAlign.Start, render: (row) => row.title }]

// one small review: a piece of text, the images, and one detail that was already redacted
const reviewCategories = [{ id: 'keys', label: 'keys' }]
const reviewData = {
  groups: [{ id: 'emails', label: 'email addresses', one: 'email address' }, { id: 'images', label: 'images' }],
  steps: [{ id: 's1', group: 'emails', text: 'a (at) b.dev', place: 'user #1', at: { turnIndex: 0 } }, { id: 'img', group: 'images', images: true }],
  images: [{ id: 'i1', src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', turnIndex: 2, source: 'browser tool' }],
  redacted: [{ id: 'd1', category: 'keys', text: 'sample-key', replacement: '<KEY>', count: 1, asksFirst: true }],
}
const reviewValue = ui.startPrivacyReview()

const sampleProps = {
  UnverifiedPullRequests: { pullRequests: [], onSourceSelect: () => {} },
  TranscriptLibraryTable: {
    caption: 'sample transcripts',
    rows: [{ id: 'a', title: 'sample session', project: 'acme' }],
    rowKey: (row) => row.id,
    columns: libraryColumns,
    groupBy: libraryGroupBy,
    groupKeys: (row) => [row.project],
    groupLabel: (id) => id,
    nextGroupKeys: null,
    continuedGroupKeys: null,
    page: null,
  },
  TranscriptRowTitle: { harness: 'claude-code', title: 'sample session', status: 'waits for approval' },
  ViewMenu: { children: 'parts' },
  ViewMenuOne: { label: 'group by', options: [{ value: 'project', label: 'project' }], value: 'project', onChange: () => {} },
  ViewMenuMany: { label: 'columns', options: [{ value: 'turns', label: 'turns' }], value: ['turns'], onChange: () => {} },
  VillageObservations: observationFixtures.base,
  HelperGroup: { ...helperFixtures.smoke.group, getMemberKey: (id) => id,
    renderMember: (id) => React.createElement(ui.HelperThreadRow, helperFixtures.rows[id]),
    onRefreshList: () => {} },
  HelperGroupListItem: helperFixtures.smoke.context,
  HelperThreadRow: helperFixtures.rows[helperFixtures.smoke.thread],
  ChartBar: { data: chartData, xKey: 'label', series: [{ key: 'count', name: 'count' }], title: 'bars' },
  ChartLine: { data: chartData, xKey: 'label', series: [{ key: 'count', name: 'count' }], title: 'line' },
  CommandPalette: {
    open: true,
    onClose: () => {},
    onTheme: () => {},
    sections: [{ id: 'tokens', label: 'tokens' }],
  },
  CommitGraph: { commits },
  DataTable: {
    columns: [{ key: 'name', label: 'name', sortable: true }],
    rows: [{ id: 'a', name: 'alpha' }],
    caption: 'sample table',
  },
  DiffView: { file: 'sample.diff', hunks: diffHunks },
  PromptDigest: { digest: promptDigest, itemHref: (item) => `https://village.example/items/${item.transcriptId}`, layout: 'split' },
  StatsStrip: { items: [{ value: 1284, label: 'sessions' }, { label: 'longest streak', value: '3 wk', order: 'label-first' }] },
  LocalOfflineBanner: { onRetry: () => {}, checkedAt: new Date('2026-09-28T14:32:05Z') },
  CopyIconButton: { value: 'https://village.example/transcripts/1', label: 'copy link' },
  OverflowList: { items: ['#42', '#45', '#51'], label: 'pull requests', noun: ['pull request', 'pull requests'] },
  PublishJobs: { jobs: [{ id: 'a', title: 'Fix flaky ingest test', state: 'active', line: 'uploading, 1 of 2 MiB', progress: { done: 1, total: 2 } }], onCancel: () => {} },
  PublishStateLabel: { state: 'new-turns', collectives: 2, newTurns: 6 },
  PublishBar: { state: 'published', collectives: 2, onAction: () => {}, moreItems: [{ label: 'copy link' }] },
  AccessList: { items: [{ id: 'a', name: 'Acme Platform', members: 12 }, { id: 'b', name: 'ML Reading Group', pending: 'approval' }], onRemove: () => {} },
  CollectivePicker: { suggestions: [{ id: 'a', name: 'Acme Platform', members: 12 }], onAdd: () => {} },
  PublishDialog: { open: true, onClose: () => {}, title: 'Fix flaky ingest test', state: 'ready', scan: { matches: [{ id: 'm1', category: 'pii', confidence: 0.97, before: 'a@b.dev', after: '<EMAIL>' }] }, access: [{ id: 'a', name: 'Acme Platform', members: 12 }], onPublish: () => {} },
  PrivacyReview: { data: reviewData, value: reviewValue, categories: reviewCategories, onChange: () => {}, onContinue: () => {}, renderTranscript: () => null },
  ReviewTranscript: { viewModel: txnViewModel, data: reviewData, value: reviewValue, visible: true, onOpen: () => {}, onOpenImage: () => {} },
  RedactedImage: {},
  FilesLeftOut: { files: [{ label: 'instructions', names: ['CLAUDE.md'] }] },
  ReviewImageGrid: { images: reviewData.images, redacted: [], onRedact: () => {}, onOpen: () => {} },
  ReviewImageDialog: { images: reviewData.images, openId: 'i1', redacted: [], onRedact: () => {}, onOpen: () => {}, onClose: () => {} },
  RedactedList: { details: reviewData.redacted, categories: reviewCategories, leftIn: [], onLeaveIn: () => {} },
  AgentReviewButton: { brand: 'claude', onClick: () => {} },
  AgentReviewDialog: { open: true, onClose: () => {}, agentName: 'Claude Code', prompt: 'Read this session.', onCarryOn: () => {} },
  AutoPublishSetting: { repository: 'acme/api', collectives: ['Acme Platform'], on: true },
  AutoPublishWarning: { open: true, onClose: () => {}, repository: 'acme/api', collectives: [{ name: 'Acme Platform', members: 12 }], onTurnOn: () => {} },
  AutoPublishReport: { repository: 'acme/api', time: '14:02', collectives: ['Acme Platform'], sessions: [{ id: 'a', title: 'Fix flaky ingest test', images: 2 }], onUnshare: () => {} },
  UnshareDialog: { open: true, onClose: () => {}, title: 'Fix flaky ingest test', collectives: 1, onUnshare: () => {} },
  SettingRow: { label: 'include new branches automatically', control: 'switch', value: true, onCommit: async () => {}, tag: 'not in peasant config' },
  SettingGroup: { label: 'village', defaultOpen: true, children: 'rows' },
  SettingsNav: { sections: [{ id: 'general', label: 'general', href: '?section=general' }, { id: 'access', label: 'access', href: '?section=access' }], currentId: 'general' },
  SettingsLayout: { sections: [{ id: 'profile', label: 'profile', href: '#profile' }], currentId: 'profile', children: 'sections' },
  AppPage: { children: 'page' },
  RepoPicker: { open: true, onClose: () => {}, owners: [{ id: 'acme', login: 'acme', kind: 'org', repos: [{ id: 'acme/api', name: 'acme/api' }] }], initialSelected: ['acme/api'], onSave: () => {} },
  SelectionTree: {
    ariaLabel: 'sessions',
    value: [],
    nodes: [
      { id: 'project-a', kind: 'project', state: 'some', label: 'IngestPipeline', childCount: 1 },
      { id: 'session-a', parentId: 'project-a', kind: 'session', state: 'none', label: 'Parse raw events', harness: 'claude' },
    ],
  },
  ProviderIcon: { harness: 'antigravity', label: true },
  ProviderName: { harness: 'antigravity' },
  ProviderTag: { harness: 'antigravity' },
  Field: { label: 'field', children: ({ id }) => React.createElement('input', { id }) },
  StepIndicator: { steps, current: 'one' },
  StepWizard: { steps, children: ['first', 'second'] },
  StepWizardFrame: { steps, current: 'one', footStart: 'back', footEnd: 'continue', children: 'body' },
  Tabs: { tabs: [{ id: 'a', label: 'alpha', content: 'alpha panel' }] },
  ThinkingBlock: { block: { words: 4, text: 'sample thought' } },
  TimelineItem: { item: timelineItem },
  Timeline: { items: [timelineItem] },
  ToolCall: { tool: timelineTool },
  ToolCallRenderer: { tool: rendererTool },
  GraphTurnNode: {
    role: 'assistant',
    turnNumber: 1,
    contentPreview: 'sample turn',
    toolCount: 2,
    totalTokens: 1200,
    provider: 'claude-code',
  },
  GraphToolNode: { tools: [{ id: 't1', name: 'Read', preview: 'src/index.css' }], totalDurationMs: 120 },
  GraphSubagentBranch: { agentName: 'docs-writer', depth: 1 },
  // transcript rendering primitives (Transcript* public-export convention)
  TranscriptMarkdown: { text: 'a **bold** word and `code`.' },
  TranscriptThinking: { block: { words: 3, text: 'weighing the options' } },
  TranscriptToolCall: { tool: txnReadTool, open: true },
  TranscriptToolBody: { tool: txnBashTool },
  TranscriptTaskBody: { tool: txnTaskTool },
  TranscriptDiffHunks: { hunks: txnDiffEntry.hunks },
  TranscriptDiffEntryCard: { entry: txnDiffEntry },
  TranscriptTurnCard: { turn: txnTurn, expandAll: true },
  TranscriptSegmentBoundary: {
    boundary: {
      key: 'segment-boundary-newer-2-3',
      side: 'newer',
      firstTurn: 24,
      lastTurn: 47,
      segmentIndexes: [2, 3],
      segmentCount: 2,
      byteLength: 4096,
      loadSegment: 2,
    },
    onLoadMore: () => {},
  },
  // transcript composite + view chrome (consume the cooked TranscriptViewModel)
  TranscriptViewer: { viewModel: txnViewModel, capabilities: txnCaps },
  TranscriptOutlineRail: { viewModel: txnViewModel, tab: 'trace' },
  TranscriptFiltersRail: { tab: 'trace', filters: txnFilters, counts: { categories: { prompts: 1, responses: 1, thinking: 1, toolcalls: 1 }, toolGroups: txnViewModel.filterIndex.toolGroupCounts }, checkpoints: txnViewModel.session.git.commits },
  TranscriptFilterSection: { title: 'outcome', children: 'rows' },
  TranscriptCheckRow: { checked: true, count: 2, children: 'errors' },
  TranscriptViewSwitch: { label: 'compact mode', on: true },
  TranscriptScorecard: { bands: txnViewModel.analytics.scorecardBands },
  TranscriptLabelPopover: { turnId: 0, current: { outcome: 'good', flag: 'clean' } },
}

const expectedExports = [
  'ALL_COLUMN_ALIGNS',
  'ALL_SELECTION_NODE_KINDS',
  'ALL_SELECTION_NODE_STATES',
  'APP_SIDEBAR_APPS',
  'AccentLegend',
  'AccessList',
  'Accordion',
  'AgentReviewButton',
  'AgentReviewDialog',
  'AllRedactionCategories',
  'AllRedactionCategoryLabels',
  'AppPage',
  'AppSidebar',
  'AppSidebarLayout',
  'ApprovalBar',
  'AutoPublishLeftOut',
  'AutoPublishReport',
  'AutoPublishSetting',
  'AutoPublishWarning',
  'Avatar',
  'AvatarGroup',
  'BrandMark',
  'Breadcrumb',
  'Button',
  'ButtonGroup',
  'Card',
  'CardImg',
  'ChartBar',
  'ChartLine',
  'Checkbox',
  'CheckpointMarker',
  'Chip',
  'CliSteps',
  'CollectivePicker',
  'ColumnAlign',
  'CommandBlock',
  'CommandPalette',
  'CommitGraph',
  'ConfirmInline',
  'ConnectionPill',
  'ConsentDialog',
  'ConsentSummary',
  'CopyIconButton',
  'CountBadge',
  'DATE_PRESETS',
  'DEFAULT_TRANSCRIPT_FILTERS',
  'DangerZone',
  'DataState',
  'DataTable',
  'DataTablePaginationControls',
  'DataTableToolbar',
  'DateRange',
  'DateRangeCalendar',
  'Dialog',
  'DiffView',
  'ENTRY_TYPES',
  'EmptyState',
  'EvidenceCaption',
  'EvidenceTarget',
  'Explainer',
  'FILTER_INTENT_VERSION',
  'FacetRail',
  'FeedbackPanel',
  'Field',
  'FilesLeftOut',
  'FilterChip',
  'FocusedModeToggle',
  'GRAPH_APP_SECTIONS',
  'GRAPH_LEGEND_ITEMS',
  'GettingStarted',
  'GovTile',
  'GraphAppShell',
  'GraphLegend',
  'GraphSectionNav',
  'GraphSubagentBranch',
  'GraphToolNode',
  'GraphTurnNode',
  'GroupedMultiSelect',
  'HARNESSES',
  'HELPER_OWNER_STATE',
  'HandleClaim',
  'Heatmap',
  'HelperGroup',
  'HelperGroupListItem',
  'HelperThreadRow',
  'IN_USE_APPS',
  'InUseShell',
  'Input',
  'IntensityScope',
  'IntensitySwatch',
  'Kbd',
  'KbdChord',
  'LOCAL_APP_SECTIONS',
  'LocalOfflineBanner',
  'MISSING_NUMBER',
  'MapCanvas',
  'MapNode',
  'Menu',
  'MetaItem',
  'ModerationQueue',
  'NOTE_TYPE_ID',
  'NoteReader',
  'NoteTargetKind',
  'OnboardingCard',
  'OverflowList',
  'PROVIDER_ACCENT',
  'PUBLISH_DIALOG_STATES',
  'PUBLISH_JOB_STATES',
  'PUBLISH_STATES',
  'PUBLISH_STEP_STATES',
  'Pager',
  'Pagination',
  'Phase',
  'PhaseDivider',
  'PolicySelect',
  'Popover',
  'PositionedLanding',
  'PositionedReadFailureKind',
  'PositionedReadStatus',
  'PrivacyReview',
  'Progress',
  'PromptDigest',
  'ProviderBars',
  'ProviderIcon',
  'ProviderName',
  'ProviderTag',
  'PublishBar',
  'PublishDialog',
  'PublishJobState',
  'PublishJobs',
  'PublishStateLabel',
  'PublishStepState',
  'READER_FULL',
  'ROLES',
  'Radio',
  'RadioGroup',
  'RailSection',
  'RailShell',
  'RampLegend',
  'RedactedImage',
  'RedactedList',
  'RedactionCategory',
  'RedactionCategoryLabel',
  'RedactionReview',
  'RepoPicker',
  'ReviewChoice',
  'ReviewImageDialog',
  'ReviewImageGrid',
  'ReviewPane',
  'ReviewTranscript',
  'RoleRoster',
  'Row',
  'SEGMENT_OVERSCAN_TURNS',
  'SESSION_OUTCOMES',
  'SETTING_ROW_STATES',
  'STOP_REASONS',
  'ScopeChip',
  'Segmented',
  'Select',
  'SelectionNodeKind',
  'SelectionNodeParseError',
  'SelectionNodeState',
  'SelectionTree',
  'SessionGroupDisclosure',
  'SettingGroup',
  'SettingRow',
  'SettingStatus',
  'SettingsLayout',
  'SettingsNav',
  'SignInProviders',
  'Skeleton',
  'Sparkline',
  'Spinner',
  'SplitRail',
  'StatGrid',
  'StatTile',
  'StatsStrip',
  'StatusDot',
  'StepIndicator',
  'StepWizard',
  'StepWizardFrame',
  'Steps',
  'StepsWaterfall',
  'Switch',
  'TOOL_CALL_KINDS',
  'TOOL_GROUPS',
  'Tabs',
  'Tag',
  'TaskBoundary',
  'TeachingEmptyState',
  'Term',
  'Textarea',
  'ThinkingBlock',
  'TimeStrip',
  'Timeline',
  'TimelineItem',
  'Toast',
  'ToastProvider',
  'ToolCall',
  'ToolCallRenderer',
  'Tooltip',
  'Tour',
  'TranscriptCheckRow',
  'TranscriptCompactionBoundary',
  'TranscriptResumeBoundary',
  'TranscriptContinuationLabels',
  'TranscriptContinuationState',
  'TranscriptControlRow',
  'TranscriptDiffEntryCard',
  'TranscriptDiffHunks',
  'TranscriptFilterSection',
  'TranscriptFiltersRail',
  'TranscriptImageAttachment',
  'TranscriptLabelPopover',
  'TranscriptLibraryTable',
  'TranscriptMarkdown',
  'TranscriptMinimap',
  'TranscriptOutcomeChip',
  'TranscriptOutlineRail',
  'TranscriptRowTitle',
  'TranscriptScorecard',
  'TranscriptScrollCause',
  'TranscriptSegmentBoundary',
  'TranscriptSystemGroup',
  'TranscriptSystemRow',
  'TranscriptTail',
  'TranscriptTaskBody',
  'TranscriptThinking',
  'TranscriptToolBody',
  'TranscriptTab',
  'TranscriptToolCall',
  'TranscriptTurnCard',
  'TranscriptViewSwitch',
  'TranscriptViewer',
  'TranscriptWorkGroup',
  'Treemap',
  'TurnContentState',
  'TurnContextBar',
  'UnshareChoice',
  'UnshareDialog',
  'UnverifiedPullRequests',
  'ViewMenu',
  'ViewMenuMany',
  'ViewMenuOne',
  'ViewMode',
  'VillageObservations',
  'VisibilityEye',
  'VisibilitySegmented',
  'WHEAT_LOGO',
  'WhereDoesThisGo',
  'WholeDocumentStatus',
  'adaptTranscript',
  'advanceTranscriptInitialPositionConsumption',
  'annotateTranscript',
  'applyFilterIntent',
  'assessScorecard',
  'boundaryCaption',
  'buildFiles',
  'buildTaskWaterfall',
  'buildToolGroupCounts',
  'cleanSessionTitle',
  'composeSessionTitle',
  'computeAnalytics',
  'computePersonalMedians',
  'computeTaskGroups',
  'computeTasks',
  'computeTurnLabels',
  'cookSourceRows',
  'coverageLevel',
  'createPositionedReader',
  'detectPhases',
  'diffLines',
  'effortLevel',
  'encodeFilterIntent',
  'formatByteExtent',
  'formatCost',
  'formatCount',
  'formatDateLong',
  'formatDecimal',
  'formatDurationMins',
  'formatDurationMs',
  'formatDurationSeconds',
  'formatInteger',
  'formatRange',
  'formatRelative',
  'groupKeysFor',
  'groupPageRows',
  'helperMemberToggle',
  'helperOwnerState',
  'helperOwnerToggle',
  'helperSelectionIds',
  'historySectionId',
  'isKnownTime',
  'isPositionedLanding',
  'isPositionedReadFailureKind',
  'isPositionedReadStatus',
  'isRedactionCategory',
  'isTranscriptScrollCause',
  'loadedFiles',
  'loadedRegions',
  'loadedScope',
  'loadedToolGroupCounts',
  'locSize',
  'mountedCardBound',
  'nextNavTurn',
  'normaliseSegments',
  'normalizeFilterIntent',
  'normalizeTranscriptInitialPosition',
  'noteLinks',
  'notesFromAnnotations',
  'parseColumnAlign',
  'parseHistorySectionId',
  'parseNodeKind',
  'parseNodeState',
  'parsePublishJobState',
  'parsePublishStepState',
  'parseRedactionCategory',
  'parseRedactionCategoryLabel',
  'phaseLabel',
  'prefilterTurns',
  'previewSourceBytes',
  'privacyReviewCounts',
  'projectLabel',
  'providerAccent',
  'providerDisplayName',
  'redactionCategoryFromLabel',
  'redactionCategoryLabel',
  'regionBoundaries',
  'resolveBrand',
  'resolveTranscriptInitialPosition',
  'shouldApplyTranscriptInitialPosition',
  'showReviewPane',
  'squarify',
  'startPrivacyReview',
  'summarizePrompt',
  'systemGroupSummary',
  'systemGroups',
  'transcriptInitialPositionReadiness',
  'transcriptInitialPositionToken',
  'turnsFromSegments',
  'unwrapUserQuery',
  'useHelperSelection',
  'usePositionedTranscript',
  'useToast',
  'useTranscriptInitialPosition',
  'windowCoverage',
  'workSummary',
  'openReviewStep',
]

const failures = []
for (const [entry, mod] of Object.entries({ ui, graph })) {
  try {
    const expectedRegistry = sectionFixtures.entries.map(({ id, label, inNav }) => ({ id, label, inNav }))
    if (JSON.stringify(mod.LOCAL_APP_SECTIONS) !== JSON.stringify(expectedRegistry)) failures.push(`${entry}: built local section registry differs from the canonical fixture`)
    if (!Object.isFrozen(mod.LOCAL_APP_SECTIONS) || !mod.LOCAL_APP_SECTIONS.every(Object.isFrozen)) failures.push(`${entry}: built local section registry and entries must be frozen`)
    if (JSON.stringify(mod.GRAPH_APP_SECTIONS) !== JSON.stringify(sectionFixtures.deprecatedAlias)) failures.push(`${entry}: built deprecated graph registry changed value`)
    const markup = renderToStaticMarkup(React.createElement(mod.VillageObservations, observationFixtures.base))
    if (!markup.includes(observationFixtures.base.collectives[0].name)) failures.push(`${entry}: VillageObservations did not render the cooked catalog`)
    const declarations = readFileSync(join(TYPES, entry === 'ui' ? 'index.d.ts' : 'graph/index.d.ts'), 'utf8')
    if (!declarations.includes('VillageObservationsProps')) failures.push(`${entry}: VillageObservationsProps is absent from emitted declarations`)
  } catch (error) {
    failures.push(`${entry}: VillageObservations package render/type check failed: ${error.message}`)
  }
}
// Ownership split: this smoke test owns the closed runtime /ui export name set
// (exact membership of Object.keys(ui)), while src/ui/ui-exports.contract.type-test.js
// owns the exported types. Adding a runtime export means updating expectedExports here.
const expectedExportSet = new Set(expectedExports)
for (const name of expectedExports) {
  if (!(name in ui)) failures.push(`${name}: missing from dist/lib/ui.js`)
}
for (const name of Object.keys(ui)) {
  if (!expectedExportSet.has(name)) failures.push(`${name}: unexpected export in dist/lib/ui.js (update expectedExports in scripts/smoke-lib.mjs if intentional)`)
}

let rendered = 0
const notComponents = new Set(['SelectionNodeParseError'])
for (const [name, value] of Object.entries(ui)) {
  if (notComponents.has(name) || typeof value !== 'function' || !/^[A-Z]/.test(name)) continue
  try {
    const props = sampleProps[name] ?? {}
    renderToStaticMarkup(React.createElement(value, props))
    rendered += 1
  } catch (error) {
    failures.push(`${name}: ${error?.message?.split('\n')[0] ?? error}`)
  }
}

// ./icons passthrough: confirm the externalized lucide-react re-export resolves
// and surfaces named icons + createLucideIcon for consumers that tree-shake them.
const expectedIcons = ['Code2', 'createLucideIcon']
for (const name of expectedIcons) {
  if (!(name in icons)) {
    failures.push(`${name}: missing from dist/lib/icons.js (lucide-react passthrough re-export)`)
  }
}
const iconCount = Object.keys(icons).length
if (iconCount < 100) {
  failures.push(`dist/lib/icons.js re-exported only ${iconCount} symbols; expected the full lucide-react surface (>100)`)
}

// ./closed-value: the shared closed-set factory resolves from the built entry and
// returns a frozen member whose hooks derive from the wire. This is the one
// definition site every surface set (and a host's own set) is built from.
if (typeof closedValue.closed !== 'function') {
  failures.push('closed: missing from dist/lib/closed-value.js (shared closed-set factory export)')
} else {
  const probe = closedValue.closed('probe-wire', 'probe-label')
  if (!Object.isFrozen(probe)) failures.push('closed: dist/lib/closed-value.js did not return a frozen member')
  if (probe.wire !== 'probe-wire') failures.push('closed: a built member does not preserve its wire')
  if (probe.String() !== 'probe-wire' || probe.toString() !== 'probe-wire' || probe.toJSON() !== 'probe-wire') {
    failures.push('closed: a built member derives its text and JSON from the label, not the wire')
  }
  if (JSON.stringify(probe) !== '"probe-wire"') failures.push('closed: a built member does not serialize with toJSON()')
}

// Per-surface entries (./graph, ./commons): confirm each surface bundle resolves
// and surfaces its canonical enum-value arrays (the runtime exports that anchor
// the contract). Empty here would mean a broken per-surface entry import.
const surfaceChecks = [
  ['graph', graph, ['MAP_NODE_KINDS', 'CHANGE_BINDINGS', 'EDGE_VIOLATION_KINDS', 'FILE_CHANGE_STATUSES', 'DIFF_LINE_KINDS', 'LOCAL_APP_SECTIONS', 'GRAPH_APP_SECTIONS']],
  ['commons', commons, ['TRANSCRIPT_VISIBILITIES', 'ACCEPTANCE_MODES', 'DATA_ACCESS_POLICIES', 'TRANSCRIPT_DELETION_POLICIES', 'COLLECTIVE_ROLES']],
  ['analytics', analytics, ['ANALYTICS_SESSION_OUTCOMES', 'PROJECT_OVERVIEW_SECTION_KEYS']],
]
for (const name of ['CODE_MAP_STATE_VERSION', 'createCodeMapState', 'reduceCodeMapState', 'deriveCodeMapView']) {
  if (!(name in graph)) failures.push(`${name}: missing from dist/lib/graph.js (code-map state runtime export)`)
}
// Trajectory-graph engine: the ./graph entry must resolve the @xyflow engine and
// the node visuals it wraps. Importing this module at all proves the built bundle
// can resolve its optional peer; TrajectoryGraph is deliberately NOT server-rendered
// here because the engine measures a live viewport.
for (const name of ['TrajectoryGraph', 'GraphControls', 'TrajectoryGraphLegend', 'TurnCardNode', 'ToolPillNode', 'SubagentBranchNode', 'useCanvasSync', 'GraphTurnNode', 'GraphToolNode', 'GraphSubagentBranch', 'GraphLegend']) {
  if (typeof graph[name] !== 'function' && typeof graph[name] !== 'object') {
    failures.push(`${name}: missing from dist/lib/graph.js (trajectory-graph engine export)`)
  }
}
for (const name of ['turnsToFlow', 'computeLaneHeaders']) {
  if (typeof graph[name] !== 'function') failures.push(`${name}: missing from dist/lib/graph.js (trajectory-graph mapper export)`)
}
for (const name of ['NODE_DIMENSIONS', 'EDGE_DEFAULTS']) {
  if (!graph[name] || typeof graph[name] !== 'object') failures.push(`${name}: missing from dist/lib/graph.js (trajectory-graph constants export)`)
}
// Exercise the built mapper end to end: two turns must produce two nodes and the
// one sequential edge between them, so a broken bundle cannot pass on exports alone.
{
  const turn = (index, role) => ({ index, depth: 0, role, content: `built bundle smoke turn ${index}`, timestamp: '2024-01-01T00:00:00.000Z' })
  const built = graph.turnsToFlow({ turns: [turn(0, 'user'), turn(1, 'assistant')], phases: [], annotations: [], searchMatches: [], filteredIndices: new Set() })
  if (built.nodes.length !== 2 || built.edges.length !== 1 || built.edges[0].id !== 'e-turn-0-turn-1') {
    failures.push(`turnsToFlow from dist/lib/graph.js produced ${built.nodes.length} node(s)/${built.edges.length} edge(s); expected 2 nodes and the edge e-turn-0-turn-1`)
  }
}
for (const [surface, mod, names] of surfaceChecks) {
  for (const name of names) {
    if (!(name in mod)) {
      failures.push(`${name}: missing from dist/lib/${surface}.js (per-surface entry export)`)
    } else if (!Array.isArray(mod[name]) || mod[name].length === 0) {
      failures.push(`${name}: not a non-empty frozen array in dist/lib/${surface}.js`)
    }
  }
}

if (failures.length) {
  throw new Error(
    [
      'fairtrade smoke failed in scripts/smoke-lib.mjs after building dist/lib/ui.js.',
      'What went wrong: one or more documented UI exports are missing or failed server render.',
      'Why it matters: consumers importing @peasant-labs/fairtrade/ui could hit broken package exports.',
      'Fix: inspect the named export/component below, update sampleProps when a component requires new mandatory props, or repair the export/build.',
      '',
      failures.join('\n'),
    ].join('\n'),
  )
}

console.log(`fairtrade smoke: imported ${Object.keys(ui).length} symbols; rendered ${rendered} component exports; ./icons re-exported ${iconCount} lucide symbols`)
