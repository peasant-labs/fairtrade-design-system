// @ts-check
/* Contract type-test for the TranscriptViewer state + capabilities API.
   It imports the ACTUAL production sub-barrel (the surface
   every consumer imports) and asserts, at the type level, the load-bearing
   guarantee of the API: CAPABILITIES ARE REQUIRED (no default), every flag
   included, while THEME + every view-state prop are optional (defaulted). Enforced
   by:
     pnpm test:contract        (tsc -p tsconfig.contract.json; checkJs+strict, noEmit)
   and wired into `build:lib`, so a capabilities-contract leak FAILS the build gate.

   The negative pins use `@ts-expect-error`: each one MUST surface a real tsc error
   to be suppressed. If `capabilities` (or any flag) were made optional, the missing
   error turns the `@ts-expect-error` itself into TS2578 (unused) — so these pins
   BITE: relaxing the contract turns this file red. */

/** @typedef {import('./index.js').TranscriptViewerProps} TranscriptViewerProps */
/** @typedef {import('./index.js').TranscriptInitialPosition} TranscriptInitialPosition */
/** @typedef {import('./index.js').ViewerCapabilities} ViewerCapabilities */
/** @typedef {import('./index.js').ViewerCallbacks} ViewerCallbacks */
/** @typedef {import('./index.js').TranscriptFilters} TranscriptFilters */
/** @typedef {import('./index.js').TranscriptSidebarLayout} TranscriptSidebarLayout */
/** @typedef {import('./index.js').SavedLabel} SavedLabel */
/** @typedef {import('./index.js').Theme} Theme */
/** @typedef {import('./index.js').Presentation} Presentation */
/** @typedef {import('./index.js').TranscriptTab} TranscriptTab */

/* a stand-in cooked VM: the VM contract is pinned in contract.type-test.js; here we
   only exercise the PROPS shape, so the viewModel value is cast through `any`. */
const vm = /** @type {import('./index.js').TranscriptViewModel} */ (/** @type {any} */ ({}))

/* a complete, valid capability surface — every flag present + boolean. */
/** @type {ViewerCapabilities} */
const caps = {
  canEdit: true,
  canLabel: true,
  canContribute: false,
  canChangeVisibility: false,
  canExport: true,
}

/* ── (1) POSITIVE: minimal props (viewModel + capabilities only) compile ─────────
   Proves THEME + every view-state prop is optional/defaulted: the viewer "just
   works" unmanaged with only the two required props. */
/** @type {TranscriptViewerProps} */
const minimal = { viewModel: vm, capabilities: caps }

/** @type {TranscriptViewerProps} */
const contextualTrail = { viewModel: vm, capabilities: caps, breadcrumbContext: [{ label: 'collectives', href: '/collectives' }] }
/** @type {TranscriptViewerProps} */
// @ts-expect-error — a full breadcrumb and ancestor context cannot both be provided
const ambiguousTrail = { viewModel: vm, capabilities: caps, breadcrumb: [], breadcrumbContext: [] }
void minimal

/* ── (2) POSITIVE: fully-controlled props compile ────────────────────────────────
   Every controllable view-state value+onChange pair, theme, callbacks, graphSlot. */
/** @type {SavedLabel} */
const savedLabel = { outcome: 'good', flag: 'clean' }
/** @type {TranscriptFilters} */
const filters = {
  categories: { prompts: true, responses: true, thinking: true, toolcalls: true },
  toolGroups: { edits: true, bash: true, read: true, search: true, fetch: true, tasks: true, other: true },
  tags: { errors: false, retries: false, revert: false },
  views: { hidden: true, expandAll: false, compact: false },
  checkpoint: 'all',
}
/** @type {ViewerCallbacks} */
const callbacks = {
  onEdit: () => {},
  onLabel: (turnIndex, label) => void [turnIndex, label.outcome],
  onContribute: () => {},
  onCopyLink: () => {},
  onChangeVisibility: () => {},
  onExport: (format) => void format,
}
/** @type {TranscriptViewerProps} */
const controlled = {
  viewModel: vm,
  capabilities: caps,
  callbacks,
  theme: 'light',
  graphSlot: (ctx) => void [ctx.activeTurn, ctx.viewModel, ctx.onSelectTurn],
  activeTab: 'trace',
  onTabChange: (tab) => void tab,
  viewMode: 'list',
  onViewModeChange: (mode) => void mode,
  sidebarLayout: { outline: true, filters: false, host: false },
  onSidebarLayoutChange: (layout) => void [layout.outline, layout.filters, layout.host],
  zen: false,
  onZenChange: (zen) => void zen,
  readerWidth: 840,
  onReaderWidthChange: (width) => void width,
  leftRailOpen: true,
  onLeftRailOpenChange: (open) => void open,
  rightRailOpen: false,
  onRightRailOpenChange: (open) => void open,
  openTools: { t1: true },
  onOpenToolsChange: (m) => void m,
  initialPosition: /** @type {TranscriptInitialPosition} */ ({ kind: 'turn', turnIndex: 42 }),
  activeTurn: 0,
  onActiveTurnChange: (i) => void i,
  search: '',
  onSearchChange: (q) => void q,
  filters,
  onFiltersChange: (f) => void f,
  savedLabels: { 0: savedLabel },
  onSavedLabelsChange: (m) => void m,
  shareOpen: false,
  onShareOpenChange: (open) => void open,
  moreOpen: false,
  onMoreOpenChange: (open) => void open,
  streamPrelude: 'host transcript controls',
  showTail: false,
  showOutcome: false,
  showSearchTrigger: true,
  presentation: 'ledger',
  subtitle: 'a public transcript from fairtrade, read as a ledger.',
  pullRequests: 'host pull request list',
}
void controlled

/* Both resolver names remain callable; the replacement has the same input and output contract. */
_acceptViewerProps({ viewModel: vm, capabilities: caps, imageUrl: (ref) => ref ? `/images/${ref}` : null })
_acceptViewerProps({ viewModel: vm, capabilities: caps, attachmentUrl: () => undefined })
_acceptViewerProps({ viewModel: vm, capabilities: caps, imageUrl: () => 'new', attachmentUrl: () => 'old' })
// @ts-expect-error - a resolver returns a URL or nullish value, not a number
_acceptViewerProps({ viewModel: vm, capabilities: caps, imageUrl: () => 7 })
// @ts-expect-error - the deprecated resolver keeps the same return contract
_acceptViewerProps({ viewModel: vm, capabilities: caps, attachmentUrl: () => 7 })

/** @param {Parameters<typeof import('./index.js').TranscriptTurnCard>[0]} props */
function _acceptTurnCardProps(props) { void props }
/** @param {Parameters<typeof import('./index.js').TranscriptImageAttachment>[0]} props */
function _acceptImageProps(props) { void props }
/** @param {Parameters<typeof import('./TranscriptContext.jsx').default>[0]} props */
function _acceptContextProps(props) { void props }
const contextControls = { open: {}, toggle: () => {}, openTools: {}, toggleTool: () => {} }
_acceptTurnCardProps({ imageUrl: (ref) => ref, attachmentUrl: () => null })
_acceptImageProps({ imageUrl: () => undefined, attachmentUrl: (ref) => ref })
_acceptContextProps({ ...contextControls, imageUrl: (ref) => ref, attachmentUrl: () => null })
// @ts-expect-error - standalone turn cards have the same resolver contract
_acceptTurnCardProps({ imageUrl: () => 7 })
// @ts-expect-error - the standalone image's alias has the same resolver contract
_acceptImageProps({ attachmentUrl: () => 7 })
// @ts-expect-error - the retained-history resolver has the same return contract
_acceptContextProps({ ...contextControls, imageUrl: () => 7 })

/* the presentation union is re-exported from the barrel, so a host can hold the choice in a
   variable without repeating the union. */
/** @type {Presentation} */
const ledgerPresentation = 'ledger'
void ledgerPresentation

/* ── (5d) POSITIVE + NEGATIVE: the sidebar view model is the closed three-boolean shape ─────
   The layout the viewer emits and restores is one object; a partial emission or an optional
   rail must fail the contract, not drift silently. */
/** @type {TranscriptSidebarLayout} */
const sidebarLayout = { outline: false, filters: true, host: false }
const sidebarProps = { sidebarLayout, onSidebarLayoutChange: (/** @type {TranscriptSidebarLayout} */ layout) => void layout }
void sidebarProps

// @ts-expect-error — every TranscriptSidebarLayout member is required; host is missing
_acceptViewerProps({ viewModel: vm, capabilities: caps, sidebarLayout: { outline: true, filters: true } })

// @ts-expect-error — zen is the closed boolean toggle, not a mode string
_acceptViewerProps({ viewModel: vm, capabilities: caps, zen: 'on' })

// @ts-expect-error — readerWidth is a number or 'full', not the CSS string a host might persist
_acceptViewerProps({ viewModel: vm, capabilities: caps, readerWidth: '840px' })

// the measured full width is the one named snap
_acceptViewerProps({ viewModel: vm, capabilities: caps, readerWidth: 'full' })

/* the three negative pins use the typed-parameter call idiom (matching
   contract.type-test.js): the bad value is an ARGUMENT, so the `@ts-expect-error`
   sits directly above the failing call — never separated from it by a JSDoc cast. */

/** @param {TranscriptViewerProps} _p */
function _acceptViewerProps(_p) { void _p }
/** @param {ViewerCapabilities} _c */
function _acceptCapabilities(_c) { void _c }
/** @param {Theme} _t */
function _acceptTheme(_t) { void _t }
/** @param {TranscriptInitialPosition} _p */
function _acceptInitialPosition(_p) { void _p }

/* ── (3) NEGATIVE: omitting `capabilities` is a COMPILE ERROR ─────────────────────
   The headline guarantee. `capabilities` has no `?` on TranscriptViewerProps, so a
   props object without it fails assignability (property missing). Making
   capabilities optional removes the error and turns this @ts-expect-error red (TS2578). */
// @ts-expect-error — capabilities is REQUIRED on TranscriptViewerProps (no default)
_acceptViewerProps({ viewModel: vm })

/* ── (4) NEGATIVE: a partial capability surface is a COMPILE ERROR ────────────────
   Every flag is required, so a consumer cannot pass some flags and silently leave
   the rest unset. Dropping `canExport` here must error. */
// @ts-expect-error — every ViewerCapabilities flag is required; canExport is missing
_acceptCapabilities({ canEdit: true, canLabel: true, canContribute: true, canChangeVisibility: true })

/* ── (5) NEGATIVE: theme is a closed union ───────────────────────────────────────
   Guards against a stringly-typed theme leaking in. */
// @ts-expect-error — theme is the closed 'dark' | 'light' union, not an arbitrary string
_acceptTheme('midnight')

// @ts-expect-error — a turn position requires a numeric sparse turn identity
_acceptInitialPosition({ kind: 'turn', turnIndex: '42' })

// @ts-expect-error — the initial-position union is closed
_acceptInitialPosition({ kind: 'middle', turnIndex: 42 })

/* ── (5b) NEGATIVE: the header chrome switches are booleans ───────────────────────
   A stringly "false" would render the tail (truthy), so the switches stay typed. */
// @ts-expect-error — showTail is a boolean, not the string 'false'
_acceptViewerProps({ viewModel: vm, capabilities: caps, showTail: 'false' })

// @ts-expect-error — showSearchTrigger is a boolean, not a number
_acceptViewerProps({ viewModel: vm, capabilities: caps, showSearchTrigger: 1 })

// @ts-expect-error — showOutcome is a boolean, not null
_acceptViewerProps({ viewModel: vm, capabilities: caps, showOutcome: null })

_acceptViewerProps({ viewModel: vm, capabilities: caps, headingLevel: 3, allowMarkdownImages: false })
_acceptViewerProps({ viewModel: vm, capabilities: caps, headingLevel: 4 })

// @ts-expect-error — a viewer title may be no deeper than h4, to leave room for phases and turns
_acceptViewerProps({ viewModel: vm, capabilities: caps, headingLevel: 5 })

// @ts-expect-error — a string must never silently enable resource requests
_acceptViewerProps({ viewModel: vm, capabilities: caps, allowMarkdownImages: 'false' })

/* ── (5c) NEGATIVE: presentation is a closed union ───────────────────────────────
   The ledger value is the one a consumer opts into; a typo or a widened string must fail. */
// @ts-expect-error — presentation is the closed 'classic' | 'ledger' union
_acceptViewerProps({ viewModel: vm, capabilities: caps, presentation: 'ledger ' })

/* ── (5d) integrity props: the served shape is passed through, its hashes are strings ──── */
_acceptViewerProps({ viewModel: vm, capabilities: caps, integrity: { flagged_turns: [1] }, transcriptContentHash: 'sha256:a', contentHash: 'sha256:a' })

// @ts-expect-error - contentHash is a string or null, not a number
_acceptViewerProps({ viewModel: vm, capabilities: caps, contentHash: 7 })

// @ts-expect-error - flagged_turns holds numeric source positions, not strings
_acceptViewerProps({ viewModel: vm, capabilities: caps, integrity: { flagged_turns: ['1'] } })

/* ── (6) POSITIVE: a capability flag is genuinely boolean ─────────────────────────
   A bare read does not bite under strictNullChecks, so dereference through a use. */
/** @param {ViewerCapabilities} c */
function _pinFlagsBoolean(c) {
  return c.canEdit && c.canLabel && c.canContribute && c.canChangeVisibility && c.canExport
}
void _pinFlagsBoolean

/* The component's own parameter is TranscriptViewerProps. The `@param` block must sit directly on
   `export default function TranscriptViewer`; a helper placed between them detaches it, and the
   emitted declaration falls back to an inferred object whose props without defaults turn required. */
/**
 * @template A, B
 * @typedef {(<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false} SameType
 */
/** @type {SameType<Parameters<typeof import('./index.js').TranscriptViewer>[0], TranscriptViewerProps>} */
export const viewerParameterIsTranscriptViewerProps = true
