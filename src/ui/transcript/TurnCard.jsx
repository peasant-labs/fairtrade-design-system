import { Role } from '@peasant-labs/schema'
import { Presentation } from './state-capabilities.js'
import { CornerDownRight, User, Wrench, Check, Link as LinkIcon, AlertTriangle, Coins } from 'lucide-react'
import { useId, useLayoutEffect, useState } from 'react'
import ProviderIcon from '../ProviderIcon.jsx'
import BrandMark from '../BrandMark.jsx'
import { providerAccent, providerDisplayName } from '../provider-policy.js'
import { MemoMarkdown as Markdown } from './Markdown.jsx'
import Thinking from './Thinking.jsx'
import ToolCall from './ToolCall.jsx'
import TranscriptSystemRow from './SystemRow.jsx'
import TranscriptControlRow from './ControlRow.jsx'
import TranscriptCompactionBoundary from './CompactionBoundary.jsx'
import TranscriptImageAttachment from './ImageAttachment.jsx'
import { imageParts } from './image-parts.js'
import { useImageUrl } from './image-url.js'
import TranscriptWorkGroup, { ModelActions } from './WorkGroup.jsx'
import { drawsAsSubagent, turnHasProse } from './work-summary.js'
import UsageDisclosure from './UsageDisclosure.jsx'
import { Term } from '../Explainer.jsx'
import { formatRelative as formatRelativeTime, isKnownTime } from './time.js'
import { formatCount } from '../format.js'
import { toolStateKey } from './tool-state-key.js'
import { IntegrityMark } from './IntegrityBadge.jsx'
import { INTEGRITY_COPY } from './integrity.js'
import { recordedTurnIndex } from './recorded-turn.js'
import { SubagentChildDetail } from './TaskBody.jsx'
import { TurnContentState } from './view-model.js'

/** @param {string | undefined} sessionId @param {ReadonlyMap<string, import('./view-model.js').SubagentChildDetailVM> | Record<string, import('./view-model.js').SubagentChildDetailVM> | undefined} byId */
function lookupChildDetail(sessionId, byId) {
  if (!sessionId || !byId) return undefined
  if (byId instanceof Map) return byId.get(sessionId)
  return Object.prototype.hasOwnProperty.call(byId, sessionId) ? byId[sessionId] : undefined
}

/* TurnCard — one transcript turn, lifted verbatim from the canonical mockup
   (src/mockups/inuse/TranscriptApp.jsx:541). DUMB: it renders a cooked `TurnVM`
   (role / label / content / thinking / tool calls the adapter produced) and composes the
   lifted Markdown, Thinking, and ToolCall primitives. Every view-state input (active /
   open-tools / copied / saved label / compact / expand-all) is controllable with a sane
   default. It NEVER parses wire or reads a git field.

   Reconciliation note vs the mockup: the per-turn commit "checkpoint" marker is NOT drawn
   here. The cooked model relocates commits to the session-level `session.git.commits`
   (render-when-present), which the composite TranscriptViewer places between turns via the
   existing CheckpointMarker primitive. */

/** @typedef {import('./view-model.js').TurnVM} TurnVM */

/** compact token count, e.g. 1700 → "1.7k". @param {number} n @returns {string} */
/* a model id without its provider prefix: "anthropic/claude-fable-5" reads "claude-fable-5" */
const modelName = (id) => String(id ?? '').split('/').pop()

/** The turn's time label, the fallback when no curated `time` is supplied (a real app derives it
 *  from the wire timestamp; a static demo pins a stable `time`, since "ago" is non-deterministic).
 *  A recorded time reads relative, then as a date past a week; an unknown one (zero, epoch, Go
 *  zero-time) reads as nothing; an unparseable curated string passes through as written. */
function turnTimeLabel(ts) {
  if (!ts) return ''
  if (!Number.isFinite(Date.parse(ts))) return ts
  return isKnownTime(ts) ? formatRelativeTime(ts) : ''
}

/**
 * @typedef {object} TurnCardBaseProps
 * @property {TurnVM} [turn]
 * @property {boolean} [active]
 * @property {(turnIndex: number) => void} [onSelect] select the prose card without scrolling
 * @property {Record<string, boolean>} [openTools]   tool id → open?
 * @property {(id: string) => void} [toggleTool]
 * @property {(turnIndex: number) => void} [onCopyAnchor]
 * @property {boolean} [allowClipboard]
 * @property {boolean} [copied]
 * @property {(turnIndex: number, el: HTMLElement | null) => void} [registerRef]
 * @property {(turnIndex: number) => void} [onLabel]   called with the turn's recorded index; omit to hide the "label" affordance, which a positioned row without a recorded index never shows
 * @property {(turn: object) => unknown} [renderActions]  host-owned per-turn actions; replaces the built-in label button (hosts with their own label models render their own popover)
 * @property {{ outcome: string, flag?: string }} [savedLabel]
 * @property {boolean} [compact]
 * @property {boolean} [expandAll]
 * @property {number} [revealRequest] explicit search navigation sequence
 * @property {number} [headingLevel=4] the turn heading's level: h4 under a viewer whose title is an h2, h3 under one
 *        whose title is the page's h1
 * @property {boolean} [flagged=false] the integrity check marked this turn: the article takes `is-flagged`, the
 *        heading gains a hidden suffix naming the flag, and a visible mark shows in the head (or the system row's
 *        trailing cluster, or the start of a ledger detail turn's work block)
 * @property {ReadonlySet<number>} [flaggedPositions] source positions marked in a work group this card renders
 * @property {'loading' | 'ready'} [contentState] hydration state: `'loading'` paints a static turn shell from an outline row; `'ready'` (default) renders full turn content
 * @property {import('./view-model.js').SubagentChildDetailVM | null} [childDetail] optional later-arriving child-session summary for a subagent card
 * @property {ReadonlyMap<string, import('./view-model.js').SubagentChildDetailVM> | Record<string, import('./view-model.js').SubagentChildDetailVM>} [childDetailsBySessionId] optional map of child session ids to later-arriving summaries for subagent shells
 * @property {'classic' | 'ledger'} [presentation='classic'] chrome presentation. `ledger` leads with a
 *        square role well and the role word, groups the turn's tool calls into one work panel, and renders a
 *        system turn as a compact row; absent, the classic card renders exactly as before. In ledger the head
 *        carries only the role, the turn number, the time, and the copy anchor (plus the host's
 *        `renderActions`); the built-in collapse control, label affordance, model name, error chip, token
 *        badge, and saved-label chip are intentionally hidden there for now. The host's own per-turn
 *        `renderActions` and `renderTurnPanel` keep rendering on every role, so a host extension is never
 *        dropped by the presentation switch.
 */
/** @param {TurnCardBaseProps & import('./image-url.js').ImageUrlProps} props */
export default function TurnCard({
  turn,
  active = false,
  onSelect,
  openTools = {},
  toggleTool = () => {},
  onCopyAnchor = () => {},
  allowClipboard = true,
  copied = false,
  registerRef = () => {},
  onLabel,
  renderActions,
  imageUrl,
  attachmentUrl,
  savedLabel,
  compact = false,
  expandAll = false,
  revealRequest = 0,
  headingLevel = 4,
  modelActions,
  actionReveal,
  registerActionRef,
  suppressWork = false,
  presentation = Presentation.Classic,
  flagged = false,
  flaggedPositions,
  contentState,
  childDetail,
  childDetailsBySessionId,
}) {
  const resolvedImageUrl = useImageUrl(imageUrl, attachmentUrl)
  const TurnHeading = `h${Math.min(6, Math.max(1, headingLevel))}`
  /* the hidden suffix that makes a flagged turn's accessible name say so; the visible mark is aria-hidden */
  const flagName = flagged ? <span className="txn-sr">{INTEGRITY_COPY.turnName}</span> : null
  const flagMark = flagged ? <IntegrityMark /> : null
  const ledger = presentation === Presentation.Ledger
  const [expanded, setExpanded] = useState(true)
  const bodyId = useId()
  const headingId = useId()
  useLayoutEffect(() => {
    if (revealRequest) setExpanded(true)
  }, [revealRequest])
  if (!turn) return null
  const resolvedContentState = contentState ?? turn.contentState ?? TurnContentState.Ready
  const isLoading = resolvedContentState === TurnContentState.Loading
  const isUser = turn.role === Role.User
  const isEarlier = !!turn.partition && turn.partition !== 'main'
  /* Only a turn with words earns a card. An agent turn that is only thinking or tool work is
     inline detail: no role line, no number, no time, just its lines under the previous turn.
     An outline loading shell always paints its card so its position, role, number and depth stay
     visible until segment 0 hydrates it in place. */
  const hasProse = turnHasProse(turn)
  const ledgerDetail = ledger && !isUser && !hasProse && !isLoading
  const timeLabel = turn.time || turnTimeLabel(turn.timestamp)
  // A nested turn is a subagent's unless it is only thinking under a top-level reply; the one
  // predicate decides it for both presentations.
  const isSub = drawsAsSubagent(turn)
  // Only nested assistant prose (or an outline loading shell at depth > 0) draws an inset card.
  // Tool/thinking-only entries remain inline work, even when their source carries a nesting depth.
  // Clamp presentation only: the recorded depth remains intact on the turn and DOM.
  const insetAgent = ledger && turn.role === Role.Assistant && isSub && (hasProse || isLoading)
  // The assistant is the agent, so a present canonical provider selects its
  // accent. Curated turns may omit provider and use the neutral assistant
  // fallback; a present invalid value fails through providerAccent.
  const provider = turn.provider
  const providerLabel = provider === undefined ? undefined : providerDisplayName(provider)
  const roleLabel = isSub ? 'subagent' : turn.role
  const accentName = provider === undefined ? 'amber' : providerAccent(provider)
  const asstAccent = `var(--${accentName})`

  const roleStyle = turn.role === Role.Assistant && !isSub ? { color: asstAccent } : undefined
  const roleGlyph = turn.role === Role.Assistant && !isSub && provider !== undefined ? (
    <ProviderIcon
      harness={provider}
      accent
      label={providerLabel}
    />
  ) : isSub ? (
    <CornerDownRight size={14} aria-hidden="true" />
  ) : isUser ? (
    <User size={14} aria-hidden="true" />
  ) : (
    <Wrench size={14} aria-hidden="true" />
  )
  /* A positioned row the server sent no number for prints none: no guess, no local count. Its
     name says the number was not served, so a screen reader hears the same fact. */
  const numbered = !turn.numberAbsent
  const turnName = numbered ? `turn ${turn.label}` : 'turn, number not served'
  /* The copy link and the label address the recorded index; a positioned row without one has no address. */
  const linkIndex = recordedTurnIndex(turn)
  const anchorButton = !isEarlier && allowClipboard && linkIndex !== undefined ? (
    <button
      type="button"
      className="txn-anchor"
      data-turn-control={turn.index}
      aria-label={numbered ? 'copy link to turn ' + turn.label : `copy link to this ${roleLabel} turn`}
      title="copy link to this turn"
      onClick={() => onCopyAnchor(linkIndex)}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <LinkIcon size={14} aria-hidden="true" />}
    </button>
  ) : null

  const head = (
    <div className={'txn-turnhead' + (ledger ? ' txn-turnhead-ledger' : '')}>
      <TurnHeading id={headingId} className="txn-turn-heading">{roleLabel} {turnName}{flagName}</TurnHeading>
      {ledger ? (
        <>
          {/* the ledger head: the square role well and the role word, then the turn number, the
              time, and the copy anchor. The well is not aria-hidden so a provider mark keeps its
              accessible name; the role word beside it names the role either way. */}
          <span className="txn-roleico" style={roleStyle}>{roleGlyph}</span>
          <span className="txn-rolelabel" style={roleStyle}>{roleLabel}</span>
          {numbered && <span className="txn-turnnum tnum">#{turn.label}</span>}
          {flagMark}
          {timeLabel && (
            <Term className="txn-turntime" def={turn.timeTitle ?? turn.timestamp ?? turn.time}>
              {timeLabel}
            </Term>
          )}
          {anchorButton}
          {renderActions ? renderActions(turn) : null}
        </>
      ) : (
        <>
          <span className="txn-rolelabel" style={roleStyle}>
            {roleGlyph}
            {roleLabel}
          </span>
          {turn.effectiveModel && <span className="txn-turnmodel mono">{turn.effectiveModel}</span>}
          {isSub && <span className="txn-depth tnum">depth {turn.depth}</span>}
          {numbered && <span className="txn-turnnum tnum">#{turn.label}</span>}
          {flagMark}
          <button type="button" className="txn-turn-disclosure" aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded(value => !value)}>
            {expanded ? 'collapse' : 'expand'} {numbered ? `turn ${turn.label}` : 'this turn'}
          </button>
          {timeLabel && (
            <Term className="txn-turntime" def={turn.timeTitle ?? turn.timestamp ?? turn.time}>
              {timeLabel}
            </Term>
          )}
          {anchorButton}
          {renderActions ? (
            renderActions(turn)
          ) : onLabel && linkIndex !== undefined && (
            <button type="button" className="txn-labelbtn" onClick={() => onLabel(linkIndex)}>
              label
            </button>
          )}
          {turn.isError && (
            <span className="chip chip-err txn-pill">
              <AlertTriangle size={14} aria-hidden="true" /> error
            </span>
          )}
          {turn.tokens && (
            <Term className="txn-tokbadge tnum" def={formatCount(turn.tokens.in) + ' input tokens, ' + formatCount(turn.tokens.out) + ' output tokens'}>
              <Coins size={14} aria-hidden="true" /> {formatCount(turn.tokens.in + turn.tokens.out)} tokens
            </Term>
          )}
        </>
      )}
    </div>
  )

  /* The producer's ordered content parts are the turn's body when present: text blocks render as
     Markdown and image blocks render inline, in the order they were recorded. A turn with no parts
     (every payload before content_parts_v1) renders its `content` exactly as before. An outline
     loading shell renders static placeholder lines instead of Markdown until segment 0 arrives. */
  const parts = turn.contentParts
  const images = imageParts(parts)
  const hasRenderablePart = images.length > 0 || (parts ?? []).some((part) => part?.type === 'text' && String(part.text ?? '').trim() !== '')
  let imagePosition = 0
  const bodyContent = isLoading ? (
    <div className="txn-turn-shell-body" aria-label="loading turn content">
      <span className="txn-shell-line txn-shell-line-wide" aria-hidden="true" />
      <span className="txn-shell-line txn-shell-line-mid" aria-hidden="true" />
    </div>
  ) : parts && hasRenderablePart ? (
    parts.map((part, i) => {
      if (part?.type === 'text') {
        return String(part.text ?? '').trim() === '' ? null : <Markdown key={`part-${i}`} text={part.text} />
      }
      if (part?.type !== 'image') return null
      imagePosition += 1
      return (
        <TranscriptImageAttachment
          key={`part-${i}`}
          part={part}
          position={imagePosition}
          total={images.length}
          imageUrl={resolvedImageUrl}
        />
      )
    })
  ) : (
    <Markdown text={turn.displayContent ?? turn.content} />
  )

  const resolvedChildDetail = childDetail ?? turn.childDetail ?? lookupChildDetail(turn.childDetail?.sessionId, childDetailsBySessionId)
  const subagentShells = turn.subagentStubs?.length ? (
    <div className="txn-subagent-shells">
      {turn.subagentStubs.map((stub) => {
        const stubDetail = lookupChildDetail(stub.subagentSessionId, childDetailsBySessionId)
        return (
          <div
            key={stub.subagentSessionId}
            className="subtask txn-subtask txn-subtask-shell"
            data-subagent-shell={stub.subagentSessionId}
            data-content-state={stubDetail ? TurnContentState.Ready : TurnContentState.Loading}
            aria-busy={stubDetail ? undefined : true}
          >
            <div className="subtask-head">
              <CornerDownRight size={14} aria-hidden="true" />
              <span className="who">subagent</span>
              <span className="txn-subtask-id mono">{stub.subagentSessionId}</span>
            </div>
            <div className="txn-subtask-shell-body">
              {stubDetail ? (
                <SubagentChildDetail detail={stubDetail} />
              ) : (
                <div className="txn-turn-shell-body" aria-label="loading subagent details">
                  <span className="txn-shell-line txn-shell-line-mid" aria-hidden="true" />
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  ) : null

  const body = (
    <>
      {savedLabel && !ledger && (
        <div className="txn-savedchips">
          <span
            className={
              'chip ' +
              (savedLabel.outcome === 'bad' ? 'chip-err' : savedLabel.outcome === 'good' ? 'chip-ok' : '')
            }
            title={'saved label, ' + savedLabel.outcome}
          >
            {savedLabel.outcome}
            {savedLabel.flag ? ', ' + savedLabel.flag : ''}
          </span>
        </div>
      )}
      {bodyContent}
      <SubagentChildDetail detail={resolvedChildDetail} />
      {subagentShells}
      {!ledger && turn.thinking && <Thinking block={turn.thinking} actionRef={el => registerActionRef?.(turn.index, 'thinking', el)} revealRequest={actionReveal?.where === 'thinking' ? actionReveal.sequence : 0} />}
      <UsageDisclosure usage={turn.usage} />
      {turn.toolCalls && !ledger && (
        turn.toolCalls.map((t) => (
          <ToolCall
            key={toolStateKey(turn.index, t)}
            tool={t}
            actionRef={el => { registerActionRef?.(turn.index, t.id, el); if (t.sourceIndex != null) registerActionRef?.(turn.index, `source:${t.sourceIndex}`, el) }}
            open={expandAll || !!openTools[toolStateKey(turn.index, t)]}
            onToggle={() => toggleTool(toolStateKey(turn.index, t))}
          />
        ))
      )}
    </>
  )

  /* A ledger turn's work is its own block after the card: the prose ends the turn, and the tool
     and thinking lines follow as a separate group rather than a footer inside it. */
  const hasWork = !!(turn.toolCalls?.length || turn.thinking)
  const workBlock = ledger && !suppressWork && (hasWork || modelActions?.length) ? (
    <div className="txn-turnwork">
      {/* a work block drawn without group rows has no row to carry the mark, so it leads the block */}
      {ledgerDetail && !modelActions?.length && turn.role !== Role.System ? flagMark : null}
      {modelActions?.length || turn.role === Role.User || turn.role === Role.System ? (
        <ModelActions turns={modelActions?.length ? modelActions : [turn]} openTools={openTools} onToggle={toggleTool} expandAll={expandAll} compact={compact} flaggedPositions={flaggedPositions} cardTurn={ledgerDetail ? undefined : turn} reveal={actionReveal} registerActionRef={registerActionRef} />
      ) : turn.toolCalls?.length ? (
        <TranscriptWorkGroup
          tools={turn.toolCalls}
          thinking={turn.thinking}
          openTools={openTools}
          onToggle={toggleTool}
          expandAll={expandAll}
        />
      ) : (
        <Thinking block={turn.thinking} />
      )}
    </div>
  ) : null

  const cardClass =
    'turn txn-turn ' +
    (isUser ? 'user' : isSub ? 'sub' : turn.role === Role.System ? 'system' : 'asst') +
    (active ? ' txn-active' : '') +
    (compact ? ' txn-compact' : '') +
    (ledger ? ' txn-turn-ledger' : '') +
    (isLoading ? ' txn-turn-loading' : '')

  const wrapClass = 'txn-turnwrap' + (ledger ? ' txn-turnwrap-ledger' : '') + (flagged ? ' is-flagged' : '') + (isLoading ? ' is-loading' : '')

  /* a ledger system turn is one compact row, not a card: it renders inside the same article the
     other turns use (one anchor id, one registerRef, the partition data), with the hidden heading
     and the row as its children. The row keeps the same trailing cluster every ledger turn has:
     the copy anchor plus the host's own per-turn actions, so a host extension survives the role
     switch. */
  const systemRow = (ledger || isLoading) && turn.role === Role.System
  /* A compaction boundary is an action of the conversation, so it renders through its own
     component before the row kinds, but only when the adapter cooked a descriptor for it. */
  const compactionBoundary = systemRow && !!turn.compaction
  /* The server says which system rows are control records. Only a ledger system row with
     a producer kind becomes a control row; every other system row keeps the system row. */
  const controlRow = systemRow && !!turn.controlKind

  return (
    <article
      className={wrapClass}
      data-agent-depth={insetAgent ? turn.depth : undefined}
      style={insetAgent ? { '--txn-agent-depth': Math.min(3, turn.depth) } : undefined}
      aria-labelledby={headingId}
      aria-busy={isLoading ? true : undefined}
      ref={(el) => registerRef(turn.index, el)}
      data-turn={isEarlier ? undefined : turn.index}
      data-content-state={resolvedContentState}
      data-source-entry-ref={turn.sourceEntryRef}
      data-partition={turn.partition ?? 'main'}
      id={isEarlier ? `${turn.partition}-turn-${turn.index}` : 'turn-' + turn.index}
    >
      {systemRow ? (
        <>
          <TurnHeading id={headingId} className="txn-turn-heading">{roleLabel} {turnName}{flagName}</TurnHeading>
          {compactionBoundary ? (
            <TranscriptCompactionBoundary
              turn={turn}
              revealRequest={revealRequest}
              actions={<>{flagMark}{anchorButton}{renderActions ? renderActions(turn) : null}</>}
            />
          ) : controlRow ? (
            <TranscriptControlRow
              turn={turn}
              revealRequest={revealRequest}
              actions={<>{flagMark}{anchorButton}{renderActions ? renderActions(turn) : null}</>}
            />
          ) : (
            <TranscriptSystemRow
              turn={turn}
              revealRequest={revealRequest}
              actions={<>{flagMark}{anchorButton}{renderActions ? renderActions(turn) : null}</>}
            />
          )}
          {workBlock}
        </>
      ) : (
        <>
          {turn.modelChangedFrom && turn.effectiveModel && (
            <div className="txn-modelchange mono">
              {/* the model names without their provider prefix; the arrow is drawn, the sentence reads "to" */}
              model changed: {modelName(turn.modelChangedFrom)} <span aria-hidden="true">→</span><span className="txn-sr"> to</span> {modelName(turn.effectiveModel)}
            </div>
          )}
          {isSub && !ledger ? (
            <div className="subtask txn-subtask">
              <div className="subtask-head">
                <CornerDownRight size={14} aria-hidden="true" /> <span className="who">{turn.agentName}</span> subagent
              </div>
              <div className={cardClass}>
                {head}
                <div id={bodyId} hidden={!expanded}>{body}</div>
              </div>
              <div className="subtask-foot">
                <span className="elbow">
                  <CornerDownRight size={14} aria-hidden="true" /> returned to <BrandMark name="claude" /> claude
                </span>
              </div>
            </div>
          ) : ledgerDetail ? (
            <>
              <TurnHeading id={headingId} className="txn-turn-heading">{roleLabel} {turnName}{flagName}</TurnHeading>
              {workBlock ?? (flagged && !suppressWork ? <div className="txn-turnwork txn-turnwork-solo">{flagMark}</div> : null)}
            </>
          ) : (
            <>
              <div className={cardClass}
                onClick={ledger && onSelect ? () => onSelect(turn.index) : undefined}
                onFocus={ledger && onSelect ? () => onSelect(turn.index) : undefined}
              >
                {head}
                <div id={bodyId} hidden={!expanded}>{body}</div>
              </div>
              {workBlock}
            </>
          )}
        </>
      )}
    </article>
  )
}
