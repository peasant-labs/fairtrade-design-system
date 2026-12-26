# transcript data-binding contract

The canonical reference for how the transcript **wire** maps to the cooked **view model** that every
presentational component renders. It tells each consumer (the lifted fairtrade components, and
peasant / village) per field: what the backend provides, what the one adapter cooks, what is
fixture-fed today pending a backend surface, and what is already shipped.

Two seams own this contract end to end:

- **`@peasant-labs/schema`** — the generated canonical wire types and runtime enum objects. Fairtrade
  imports them through `wire-types.js`; it does not maintain a second copy of the contract.
- **`wire-types.js`** — schema-backed re-exports plus the explicitly named `LegacyGitContext` and
  `LegacyCommit` accepted only by `TranscriptWireInput`. No component binds a wire type directly.
- **`view-model.js`** — `TranscriptViewModel`, the cooked output of `adaptTranscript`. Field-for-field
  it is every component's prop contract.

`adapter.js` (`adaptTranscript`) is the only code that reads the wire and the only legacy-compatibility
boundary. The host passes wire turns unchanged: when every turn in a call supplies `displayNumber`
(from `TranscriptTurn.displayNumber`), `adaptTranscript` uses those wire values as `TurnVM.label`
without calling `computeTurnLabels` (partial or malformed `displayNumber` fails closed); when none
supplies it, `adaptTranscript` computes labels with `computeTurnLabels` as before. Canonical flat
`gitBranch`, `gitRemote`, and `workingDirectory` win when both shapes are
present; nullable canonical `turns` becomes an empty list. Both data modules carry `// @ts-check` and are pinned by `tsc -p tsconfig.contract.json`
(`pnpm test:contract`).

## normalized evidence, current sources, and earlier history

`adaptTranscript(durablePayload, annotations, analytics, options)` validates the complete
evidence-bearing value with schema's `parseSessionDetailPayloadValue` before filtering. Hosts
must still use the canonical text parser at the network boundary for lexical JSON validation.
For published content, hosts must first validate the complete envelope using schema's
`parseTranscriptContentText`, then pass its `sessionDetail` with
`{ payloadMode: 'published' }` as the adapter's fourth argument. Published mode trusts that
validated detail and skips the incompatible local parser; it must not be used on unvalidated
input. The default is `local`. `TranscriptViewer` accepts only the resulting `viewModel`, not
wire payloads, so it needs no payload-mode prop.
Do not pass the flat read DTO as durable content: separate `relationshipNavigation` into
`options.relationshipNavigation`. Village supplies this option from metadata, not from `/content`.

The adapter protects turns with source refs, present provenance (including unknown evidence),
or folded call/result evidence. Protected rows bypass legacy noise removal, equal-text collapse,
and leading `<thinking>` inference. Only normalized `entryType: thinking` cooks a protected
`ThinkingVM`. Truly legacy rows retain their old filter and wrapper behavior. The exported
`prefilterTurns` uses canonical field validators; full cross-partition identity/attachment checks
belong to the complete-payload adapter boundary, never a synthetic partial payload.
The adapter cooks the canonical parser's returned value, including its optional-empty-ref
normalization, while retaining the explicitly supported legacy `gitContext` extension.
Optional empty refs do not weaken required usage-owner/source or attachment validation.

The adapter classifies a context-compaction boundary from typed wire fields only. A depth-0 system turn whose `provenance.origin` equals `ContentOrigin.GeneratedSummary` or that carries an attached `NativeMetadataKind.ClaudeCodeCompactionDetails` or `NativeMetadataKind.PiCompactionDetails` record (matched by `turnIndex` and `source.entryRef`) cooks `TurnVM.compaction` with label `context compacted`. Trigger, pre/post token counts, and duration are read from the native metadata `data` payload using `isClaudeCodeCompactionTrigger` and numeric checks; a boundary without native metadata facts still renders with no numbers, and its disclosure renders the recorded content as Markdown. Do not compare closed sets with string literals: import `ContentOrigin`, `NativeMetadataKind`, and `isClaudeCodeCompactionTrigger` from `@peasant-labs/schema`.

`TurnDetail.contentParts` is the producer's ordered text/image blocks, and the adapter copies them
into `TurnVM.contentParts` in the recorded order. `content` stays the text fallback: a payload with
no parts renders exactly as before, and a part kind this contract does not render is dropped rather
than guessed at. An image-bearing turn is retained even when its text is empty (an image-only
prompt is content, not an empty legacy banner), and equal-text collapse never merges two image
turns. The renderer resolves a present image's `ref` through the host's `imageUrl(ref)` prop,
which returns a URL or `null`/`undefined` when it cannot resolve the image. With no resolver or no
URL, the viewer renders an unavailable placeholder and requests no bytes. An omitted image (too
large, unsupported, missing, or `not_published`) renders its reason and never calls the resolver.
The deprecated `attachmentUrl` alias remains supported; use `imageUrl` in new hosts. If both are
supplied, `imageUrl` takes precedence, even when it returns no URL, and a development-only warning
asks the host to remove the alias. The resolver reaches both main turns and earlier history. The
standalone `TranscriptTurnCard` and `TranscriptImageAttachment` exports accept the same props.

Cooked `TurnVM.identity` is scoped by `partition` (`main` or `earlier-N`) plus source ref, falling
back to the index only for legacy rows. Refs/provenance and folded refs/provenance are retained.
`vm.earlierHistory` contains independently cooked turns, usage scopes and native metadata. Main
indices, filters, annotations, totals and tool lookup maps never incorporate an earlier section.
The viewer renders earlier history collapsed before the first current turn; expanding reads
already-captured data and never fetches a parent. Earlier DOM anchors are scoped and never alias
the main `turn-N` anchors or main active-turn observer.

`vm.relationships` cooks labels and unavailable/conflict states. A durable target is not permission
to navigate. Only a separately authorized read target is supplied to
`callbacks.onNavigateRelationship(navigation)`. The link's words come from the row's `action`: `open the
parent session` for a starter, `open the earlier session` for inherited context, and the parent's words
when one session is both. Without that callback, the viewer displays
`navigation unavailable`, never a dummy link. The host builds the current-target route and owns
authorization, query/scroll/selection restoration and Back. Source/starter labels combine only
when their known targets and read navigation agree. An exact anchor is passed only when the
authorized read result confirms the durable entry and public revision; otherwise the callback
receives a general current-source link and the viewer explains the unverified earlier state.

A positioned read serves only turns, so `usePositionedTranscript` takes the same two lists from the
host's metadata: `relationships` and `relationshipNavigation`, both optional. With `relationships` the
rows are the ones above. A host that holds no `relationships` passes `relationshipNavigation` alone and
gets the same words from it: an entry links only when its status is `resolved` or `general_link_only`
and it names one id. Any other status is shown without a link, and an id beside it is dropped. Two
entries become one row only when both link to the same id. Open the page with
`initialPosition: { kind: 'top' }` when no turn is asked for: the rows are above the first turn.
`cookSourceRows(relationships, relationshipNavigation)` is the same function for a host that draws the
rows itself.

`earlierHistoryOpen` and `onEarlierHistoryOpenChange` form a controllable section-ID disclosure
map for host Back restoration. Default is closed. Hosts scope that saved map to the session.
Earlier turns deliberately do not invoke legacy numeric main-turn label/copy-link callbacks.

`session.inputSubmissionCount` preserves optional presence exactly. The overview labels it (the facts line does when there is no overview)
`prompts` (`prompt` for exactly one); omitted shows nothing, present zero shows `0`.
Helper-group rows keep their own `input submissions` wording. Filtering, expanding and navigation
never recount it. `session.turnCount` remains the producer's main-record count,
and helper-thread counts remain the independent saved-identity metric. Normalized evidence also
disables the viewer's legacy first-prompt title guess; hosts may supply their already-authoritative
title through `vm.session.title` without lowercasing it.

The mounted canonical example is `?app=transcript&transcript=context#inuse`.
`contextCase`, `contextPartition`, `contextNavigation` and `contextCount` select named synthetic
YAML fixture states. They exercise the same production adapter and composite as consumers.
Run `pnpm test:transcript-provenance` for all retention/invalid/count/navigation cases, then
build the production app and run `pnpm test:transcript-provenance:mounted` for keyboard
disclosures, current-target callbacks, Back restoration, both-theme style probes and captures.
The mounted gate refuses a build without this renderer and fixture; it records exact served
asset hashes and the source revision. These fixtures are not native harness decoders.

## header chrome a host controls

The header's action row always starts with the host's `headerActions`. Optional props shape
the rest; each default keeps the long-standing header.

| prop | default | effect |
|---|---|---|
| `showTail` | `false` | hosts explicitly opt in with `showTail={true}` to retain the legacy `share` (including capability-gated `contribute`) and `more actions` menus after `headerActions`. By default a host owns publish and overflow through `headerActions`. The opt-in `more actions` menu renders only when `canEdit` or `canExport` gives it an item. |
| `utilityActions` | omitted | host secondary actions render beside primary header actions on desktop and in the bottom bar on phones. Supply compact icon controls here; place status messages with `headerActions` so feedback does not expand the phone toolbar. Primary actions remain in `headerActions` at every width. |
| `showOutcome` | `true` | renders the outcome chip when `session.outcome` is present. `false` hides it without touching the cooked outcome. |
| `showSearchTrigger` | `false` | renders a `search transcript` button with its `⌘F` hint at the end of the session views in the bottom bar. It opens the search bar exactly as the shortcut does, and it stays when `showTail` is `false`. |
| `footer` | omitted | `{ hints, progress }`, both off by default. `hints` renders the `⌘f search, j/k step turns` line, without its search half when `showSearchTrigger` puts that key on a button, and `progress` the visible-turn position counter, in the bottom bar beside the session views. A host opts in per part. The hint leaves a coarse pointer below the phone breakpoint, since it names keys a touch screen does not have; the counter exists only on the trace view in list mode. |
| `pullRequests` | omitted | a host node rendered on the facts line. The host owns the list, its data and any "show all" control; the composite renders nothing when it is omitted and hides it with the title while the header is condensed. |
| `showOverview` | `false` | how the session ended, its counts, its steps, its files and what was recorded about it. It is the first of the graphs, at every width; without `showGraphs` it is a place of its own in the bottom bar, `overview`. A compact viewer also has it as the first item of the transcript, a card that starts as one closed line and scrolls away with the turns; `overviewOpen` and `onOverviewOpenChange` control that card. While a host has loaded part of the session (`wholeDocument`), the first item at every width is instead the line that says how much is here, with its way to the rest. The model, the tokens and the counts then live in the overview; without `showOverview` they stay on the facts line under the title. |
| `showGraphs` | `false` | the graph view becomes `graphs`, a place in the bottom bar: the overview (with `showOverview`) and `over time` as tabs, and the other drawings of the session behind `more graphs`, each worked out in the page. The host's `graphSlot` stays as the last of them, `flow`. With none of `showGraphs`, `showOverview` and `graphSlot` there is no such place, and `viewMode: 'graph'` opens the trace. |
| `wholeDocument` | omitted | `{ status, viewModel, load }` for a host that loads a session in parts. The graphs call `load` when they open; until it is ready, search, the overview and the graphs state what they cover. |
| `notes` | omitted | the notes margin, below. |

The combinations and the controls each one must show or omit are fixtured in
`scripts/testdata/transcript-viewer-chrome.yaml`; `pnpm test:transcript-viewer-chrome` mounts
the real viewer for every case. No wire field is involved.

## notes

`notes` draws notes beside the turns they are about. The host owns the data:

- `items` are `TranscriptNote`s keyed by the recorded entry index, like `savedLabels`.
  `notesFromAnnotations(annotations, { reader, mine })` makes them from the free-text turn
  annotations (`NOTE_TYPE_ID`) both backends store. The caller states who can read them, because
  that is a fact of where the list was read from.
- `readers` are the choices a new note has. Only-you is chosen at the start whenever it is one of
  them, in any order. When it isn't, nothing is chosen and the note can't be saved until its writer
  chooses. Without `readers` a note is `NoteReader.OnlyYou`. A host must never send an only-you note
  off the computer it was written on.
- `save(draft)` and `remove(id)` return promises. A rejected save keeps the text and says
  so, also when the writer has closed the note by then.
  Without `save` the notes are read only.
- `search(query)` offers other sessions and notes after `[[`; this session's own turns and notes are
  always offered. A link is ordinary Markdown to the host's `anchorHref`. The writer sees a target's
  `title` while choosing; the link in the note shows its `linkText`, which everyone who can read the
  note sees. Give `linkText` only when all of them may read the target. Without it the link says
  "session" or "note". An only-you note of this session is named by its turns.
- `linkedFrom` names the places outside this session that link to a note. Links between notes of
  this session are worked out in the page.

## scroll-restore handle

`TranscriptViewer` accepts a React `ref` (`TranscriptScrollHandle`) so hosts can save and restore
a reading position by served main-row position without querying Fairtrade's private DOM classes or
attributes:

- `getScrollTop()` — returns the main stream's `scrollTop` in pixels, or `undefined` when the
  stream is not rendered or is disconnected.
- `setScrollTop(value)` — sets the main stream's `scrollTop` to `value` and returns `true`, or
  returns `false` when the stream is not rendered or disconnected, or when `value` is not finite
  or is negative.
- `getRowOffset(position)` — returns the main row's top offset relative to the stream's top in
  pixels, or `undefined` when the stream or row is not rendered.
- `isRowInView(position)` — returns whether the main row intersects the stream's visible viewport,
  or `false` when the stream or row is not rendered.
- `restoreRowOffset(position, savedOffset)` — shifts `stream.scrollTop` by
  `offsetNow - savedOffset` so the main row returns to `savedOffset`, returning `true` when
  applied and `false` when the row is not rendered or `savedOffset` is not finite.
- `subscribeScroll(listener)` — subscribes to stream scroll events with `{ cause }` classified by
  the closed `TranscriptScrollCause` set (`TranscriptScrollCause.ReaderInput` for `wheel`,
  `touchstart`, and `keydown`; `TranscriptScrollCause.Other` for `scroll`), returning an
  unsubscribe function.

Rows inside earlier-history sections are never matched by any method, and missing or unrendered
positions return `undefined` or `false` without throwing.

## integrity

The viewer takes a served integrity flag and draws it; it never decides one.

| prop | meaning |
|---|---|
| `integrity` | the served `VillageTranscriptIntegrity`, passed through untouched. A well formed value means the transcript is flagged and the header shows the badge in every presentation and at every width. Absent, `null` or malformed renders nothing. |
| `transcriptContentHash` | the detail response's `transcript.content_hash`: the content `flagged_turns` refer to. |
| `contentHash` | the bare hash of the content `viewModel` was cooked from, from the content route's `Village-Content-Hash` header. |

Position binding: each entry of `flagged_turns` is a position in the wire `turns` array. The adapter
records it on every main turn as `sourcePosition`, before any turn is dropped or merged, so a served
position finds its turn even when the cooked list is shorter than the wire list. Earlier history
carries no position and is never marked. A position with no visible turn draws nothing.

Hash rule: turns are marked only when `contentHash` equals `transcriptContentHash` and both are
non-empty. Any other combination draws the badge alone, because positions of other content point at
other turns. The viewer never derives integrity from the turns it renders. The behaviour is fixtured
in `scripts/testdata/transcript-integrity-viewer.yaml`; `pnpm test:transcript-integrity-viewer`
mounts the real viewer for every case.

## observed model resolution

`TurnDetail.observedModel` is source evidence from assistant output. The adapter resolves it over the
complete ordered payload before noise filtering or an optional host projection. Root assistant
observations update root state; omissions inherit that state. Inline subagent observations attribute
only their own turn and never mutate root state. Child sessions are separate payloads and therefore
separate resolver scopes.

The cooked `TurnVM.effectiveModel` is the model attributable to that assistant turn.
`TurnVM.modelChangedFrom` is present only on a visible observed transition and drives the normal-flow
change marker. Legacy payloads without observations inherit the stable session seed without inventing
transitions. Invalid or non-assistant observations are ignored defensively while their turn content
remains renderable. Hosts that need a subset pass `visibleTurnIndices` as the fourth adapter argument;
this is a post-resolution projection and cannot alter sticky state.

## provenance — a closed classification

Each cooked field is classified once, statically, rather than ad hoc:

| provenance | meaning |
|---|---|
| `BACKEND_READY` | computed + persisted by the backend today; needs only wire **surfacing**. |
| `BACKEND_SMALL_EXT` | the compute primitive exists (`gitops.DiffStats`); needs a small ingest extension + column + migration. |
| `ADAPTER_DERIVED` | a pure projection in the one fairtrade adapter; no backend dependency. |
| `RENDER_WHEN_PRESENT` | fed by fixtures / the retired nested shape today; the real source is one of the above once surfaced. Absent ⇒ the field is simply not rendered. |

**Status** — `IMPLEMENTED` = present in the cooked view model today (no new frontend code needed);
`SURFACE` = waiting on a backend follow-up (see [deferred follow-ups](#deferred-backend-follow-ups)).

## the git-cluster binding table

The git cluster is the contract's worked example: mostly built server-side, fully shaped client-side,
with a thin backend surfacing seam still deferred. The view-model fields below already exist and are
populated from fixtures / the retired nested shape; when the backend surfaces commits on the wire, the
adapter binds them with **no frontend change** (the field names already align — the source merely
flips fixture → wire).

| view-model field (cooked) | backend source of truth | provenance | status |
|---|---|---|---|
| `session.git.branch` | `sessions.git_branch` / `meta.Git.Branch` (on wire as `gitBranch`) | `BACKEND_READY` | IMPLEMENTED — adapter binds |
| `session.git.remote` | `host_slugs.git_remote` / `meta.Git.Remote` (on wire as `gitRemote`) | `BACKEND_READY` | IMPLEMENTED |
| `session.git.author` | legacy `gitContext.user`; absent on the canonical flat wire | `RENDER_WHEN_PRESENT` | IMPLEMENTED (`cookGit` binds the legacy field at the adapter boundary) |
| `session.git.commits[]` | `session_commits` / `GitContext.Commits` (metadata v4+) | `BACKEND_READY` + `RENDER_WHEN_PRESENT` | IMPLEMENTED (fixture); SURFACE on wire |
| `commit.hash` / `message` / `author` / `commitTime` | `session_commits` columns | `BACKEND_READY` | IMPLEMENTED (`cookCommit`); SURFACE on wire |
| `commit.shortHash` | — (`hash.slice(0, 7)`) | `ADAPTER_DERIVED` | IMPLEMENTED |
| `commit.session` (bool) | a `session_commits` row ⇒ produced in-session by construction | `BACKEND_READY` (implied) | IMPLEMENTED |
| `commit.adds` / `dels` / `files` (per-commit churn) | `gitops.DiffStats` per commit — not yet joined to session commits | `BACKEND_SMALL_EXT` + `RENDER_WHEN_PRESENT` | IMPLEMENTED (fixture / legacy shape); SURFACE = ingest ext + columns + migration |
| `commit.turn` (anchor) | — (`commitTime` → nearest turn at/before it) | `ADAPTER_DERIVED` | IMPLEMENTED (`anchorCommitsToTurns`) |
| `session.git.{filesChanged,insertions,deletions}` (aggregate) | sum of per-commit churn | `ADAPTER_DERIVED` | IMPLEMENTED (`cookGit`) |
| `task.stat` / `highlight.stat` (string, e.g. `"+312 −24, 7 files"`) | cooked from churn at the render edge | `ADAPTER_DERIVED` | IMPLEMENTED |

The same pattern generalises to every cooked field: a component reads `TranscriptViewModel`, never the
wire; anything optional is **render-when-present** (absent ⇒ the chip / region degrades, never an empty
`+0 −0, 0 files`).

## parse enforcement — why "no wire parse in components" holds

`ToolCallDetail.arguments` and `.result` are JSON-encoded **strings** on the wire. The invariant that
no presentational component ever parses one is **not** a lint hack — it is a three-layer structural
stack, strongest first:

1. **Type contract (primary).** Components are typed to receive the **cooked** `ToolCallVM`
   (`.args` / `.output` already parsed, plus `preview` and diff hunks). There is structurally no raw
   wire string in a component's props to parse. `adapter.contract.type-test.js` pins this under
   `tsc` (strict, `noImplicitAny`); the `// @ts-check` hardening of `view-model.js` + `wire-types.js`
   strengthens it by strict-checking the data modules' own definitions.
2. **Module boundary.** `adapter.parse.js` is a **leaf** holding the SOLE `JSON.parse` of tool
   args/result (`parseJson`; `parseArgs` / `parseResult` wrap it). It imports nothing from
   `adapter.js` / `analytics.js`, and the only importers are those two data modules (plus the
   type-test) — **never a presentational component**. `adaptTranscript` is the one wire-touching seam.
3. **Audit (backstop).** transcript-browser carries a committed test that comment-strips the lifted
   source and asserts zero wire-parse outside the adapter — catching a regression the type system
   cannot express ("exactly one parse site"), since `JSON.parse` returns `any` and JSX here is not
   strictly checked.

This design relies on the static analysis already in place: no new bespoke parse gate and no ESLint
(neither repo runs it). Layers 1–3 are the enforcement; the `// @ts-check` hardening is the
complement to layer 1, not a replacement for it.

## deferred backend follow-ups

These are intentionally **not** in scope here; the cooked view model already tolerates them via
render-when-present, so they land with no frontend change:

- **git-cluster wire surfacing** (a tracked backend follow-up) — surface `Commits []CommitInfo` onto the
  `session_detail` payload from the existing `session_commits` table / metadata, plus the small
  per-commit churn ingest extension (reusing `gitops.DiffStats`) + columns + migration. When it lands,
  `cookCommit` / `cookGit` bind it unchanged — the source flips fixture → wire.
- **tool-sibling thinking emission** — surfacing the per-turn thinking/“reasoning” content as a
  first-class sibling of tool calls is a separate follow-up effort; today the adapter derives inline
  thinking from folded turn content as a forward/demo convention.
