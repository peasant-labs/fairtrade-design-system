import { useLayoutEffect, useId, useRef, useState } from 'react'
import {
  AlertTriangle,
  CircleCheck,
  CircleDashed,
  CircleFadingArrowUp,
  ExternalLink,
  GitPullRequest,
  Info,
  ListX,
  Loader,
  MoreHorizontal,
  Plus,
  Repeat,
  RotateCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import Dialog from './Dialog.jsx'
import Checkbox from './Checkbox.jsx'
import Menu from './Menu.jsx'
import { SignInProviders } from './SignIn.jsx'
import CopyIconButton from './CopyIconButton.jsx'
import { RedactionReview } from './Redaction.jsx'
import { hasKnownRedactionCategories } from './redaction-categories.js'
import './Publish.css'

/* Publish (.pub-*) — the parts of the one outward action. Publishing works like sharing a
   document: one popup shows what leaves the machine (the redaction check) and who can read it (the
   collectives), then publishes. Every part is controlled: state in, callbacks out. None of them
   fetches, caches, scans or publishes; the host owns transport, the scan cache and fail-closed
   behavior, and hands each part the state it is in.

     <PublishStateLabel state />   the transcript's publish state as an icon and words
     <PublishBar state onAction /> that label plus the one action for the state (publish, update
                                    for an existing publish) and an optional overflow menu
     <AccessList items onRemove /> who can read it: one row per collective, each with a named
                                   remove button; the host marks rows pending in text
     <CollectivePicker ... />      search and suggestions for adding a collective; village reuses it
     <PublishDialog ... />         the popup itself, in every state the flow reaches

   Copy is lowercase chrome; collective names, session titles, urls and commands keep their case.
   No state rides on colour alone: every state pairs an icon with words. */

/* the publish state vocabulary (PUBLISH_STATES and its PublishState typedef) is declared after
   PublishBar, so this file's first doc block stays the label's. */

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`
/* a count the host did not give is left out rather than stated as zero */
const countOf = (count, one, many) => (typeof count === 'number' ? plural(count, one, many) : null)
/* the host's visibility, when it gives one; anything else says nothing */
const visibilityWord = (visibility) => (visibility === 'public' || visibility === 'private' ? visibility : null)

const STATE_META = {
  'not-published': { icon: CircleDashed, text: () => 'not published', action: 'publish' },
  publishing: { icon: Loader, text: ({ collectives }) => (collectives ? `publishing to ${plural(collectives, 'collective', 'collectives')}` : 'publishing'), action: 'publish' },
  /* up to date is the default, so it goes unsaid. "public" and "private" come only from the host's
     `visibility`, never from a missing count: a transcript no collective reads can still be public. */
  published: { icon: CircleCheck, text: ({ collectives, visibility }) => visibilityWord(visibility) === 'public' ? 'published, public' : collectives ? `published to ${plural(collectives, 'collective', 'collectives')}` : visibilityWord(visibility) === 'private' ? 'published, private' : 'published', action: 'publish' },
  'new-turns': { icon: CircleFadingArrowUp, text: () => 'needs update', action: 'publish' },
  'auto-publish': { icon: Repeat, text: ({ collective }) => (collective ? `auto-publish on, ${collective}` : 'auto-publish on'), action: 'publish' },
  'outside-lists': { icon: ListX, text: () => 'not published, outside your saved lists', action: 'publish' },
}

function stateMeta(state) {
  if (!Object.hasOwn(STATE_META, state)) {
    throw new TypeError(`PublishStateLabel: unknown publish state ${JSON.stringify(state)}; use one of ${PUBLISH_STATES.join(', ')}.`)
  }
  return STATE_META[state]
}

/**
 * PublishStateLabel — the transcript's publish state: an icon and its words.
 *
 * @param {object} props
 * @param {PublishState} props.state
 * @param {number} [props.collectives] - how many collectives can read it (published, new-turns, publishing); left out of the words when omitted.
 * @param {number} [props.newTurns] - turns recorded since the last publish (new-turns); the label says "needs update".
 * @param {string} [props.collective] - the collective(s) the project's auto-publish rule targets (auto-publish).
 * @param {'public'|'private'} [props.visibility] - published: who can find it beyond its collectives, as the host knows
 *        it. "published, public" and "published, private" are said only from this; without it a transcript no
 *        collective reads is just "published".
 * @param {string} [props.className]
 */
export function PublishStateLabel({ state, collectives, newTurns, collective, visibility, className = '', ...rest }) {
  const meta = stateMeta(state)
  const Icon = meta.icon
  const cls = ['pub-state', `pub-state-${state}`, className].filter(Boolean).join(' ')
  return (
    <span className={cls} data-state={state} {...rest}>
      <Icon className={state === 'publishing' ? 'pub-state-icon pub-spin' : 'pub-state-icon'} aria-hidden="true" />
      <span className="pub-state-text">{meta.text({ collectives, newTurns, collective, visibility })}</span>
    </span>
  )
}

/**
 * PublishBar — the status and the one action for it, for a transcript header row. The action is
 * publish (not published, outside the saved lists) or update (published, new turns,
 * auto-publish on); while publishing it stays visible and busy.
 *
 * @param {object} props
 * @param {PublishState} props.state - a PublishStateLabel state.
 * @param {number} [props.collectives]
 * @param {number} [props.newTurns]
 * @param {string} [props.collective]
 * @param {'public'|'private'} [props.visibility]
 * @param {() => void} [props.onAction] - the one button. omit it and no button renders.
 * @param {string} [props.actionLabel] - replaces the state's default label.
 * @param {import('./Menu.jsx').MenuItem[]} [props.moreItems] - an optional overflow menu after the button.
 * @param {string} [props.className]
 */
export function PublishBar({ state, collectives, newTurns, collective, visibility, onAction, actionLabel, moreItems, className = '', ...rest }) {
  const meta = stateMeta(state)
  const busy = state === 'publishing'
  const label = actionLabel ?? meta.action
  const cls = ['pub-bar', className].filter(Boolean).join(' ')
  return (
    <div className={cls} role="group" aria-label="publish" {...rest}>
      <span role="status" className="pub-bar-status">
        <PublishStateLabel state={state} collectives={collectives} newTurns={newTurns} collective={collective} visibility={visibility} />
      </span>
      {onAction && (
        <button
          type="button"
          className={'btn btn-sm ' + (state === 'published' || state === 'auto-publish' ? 'btn-secondary' : 'btn-primary') + ' pub-bar-action'}
          aria-haspopup="dialog"
          aria-busy={busy ? 'true' : undefined}
          aria-disabled={busy ? 'true' : undefined}
          onClick={() => { if (!busy) onAction() }}
        >
          {label}
        </button>
      )}
      {/* the more trigger matches the action beside it: the control height, 44px for a finger */}
      {moreItems?.length ? <Menu icon={MoreHorizontal} ariaLabel="more" align="end" items={moreItems} /> : null}
    </div>
  )
}

/**
 * A transcript's publish state. `auto-publish` states the rule for the project, not how this
 * transcript was published.
 * @typedef {'not-published'|'publishing'|'published'|'new-turns'|'auto-publish'|'outside-lists'} PublishState
 */
/** Every PublishState, in order. @type {ReadonlyArray<PublishState>} */
export const PUBLISH_STATES = Object.freeze(['not-published', 'publishing', 'published', 'new-turns', 'auto-publish', 'outside-lists'])

/**
 * @typedef {object} AccessItem
 * @property {string} id
 * @property {string} name - the collective's name, kept in its case.
 * @property {number} [members]
 * @property {string} [note] - why it is here ("suggested, repo acme/ingest-api is linked").
 * @property {'adding'|'approval'|'removal'} [pending] - a change the next publish or update makes:
 *           `adding` (joins on publish), `approval` (joins once its owner approves), `removal`
 *           (loses access on update). stated in words on the row.
 */

const PENDING_TEXT = {
  adding: 'adding',
  approval: 'adding, waits for approval',
  removal: 'removing, loses access when you update',
}

/**
 * AccessList — who can read the transcript: one row per collective with a named remove button.
 * A row pending removal says so and offers `keep` instead.
 *
 * @param {object} props
 * @param {AccessItem[]} props.items
 * @param {(id: string) => void} [props.onRemove] - the row's x; omit it for a read-only list.
 * @param {(id: string) => void} [props.onRestore] - `keep` on a row pending removal.
 * @param {import('react').ReactNode} [props.empty] - shown when no collective can read it.
 * @param {string} [props.label='who can read it']
 * @param {string} [props.className]
 */
export function AccessList({ items, onRemove, onRestore, empty = 'no collective can read it yet.', label = 'who can read it', className = '', ...rest }) {
  const cls = ['pub-access', className].filter(Boolean).join(' ')
  if (!items?.length) return <p className={['pub-access-empty', className].filter(Boolean).join(' ')}>{empty}</p>
  return (
    <ul className={cls} aria-label={label} {...rest}>
      {items.map((item) => {
        const removal = item.pending === 'removal'
        return (
          <li key={item.id} className={removal ? 'pub-access-row pub-access-removal' : 'pub-access-row'}>
            <Users className="pub-access-icon" aria-hidden="true" />
            <span className="pub-access-main">
              <span className="pub-access-name">{item.name}</span>
              {(item.note || item.pending) && (
                <span className="pub-access-note">
                  {[item.note, item.pending ? PENDING_TEXT[item.pending] : null].filter(Boolean).join(', ')}
                </span>
              )}
            </span>
            {item.members != null && <span className="pub-access-members tnum">{plural(item.members, 'member', 'members')}</span>}
            {removal && onRestore ? (
              <button type="button" className="btn btn-ghost btn-sm pub-access-keep" aria-label={`keep ${item.name}`} onClick={() => onRestore(item.id)}>keep</button>
            ) : onRemove && !removal ? (
              <button type="button" className="btn btn-ghost btn-sm btn-icon pub-access-remove" aria-label={`remove ${item.name}`} onClick={() => onRemove(item.id)}>
                <X aria-hidden="true" />
              </button>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * CollectivePicker — search and suggestions for adding a collective. The host searches (village
 * knows the collectives) and passes the results as `suggestions`; the picker renders them and
 * reports the query and the choice.
 *
 * @param {object} props
 * @param {{ id: string, name: string, members?: number, note?: string }[]} props.suggestions
 * @param {(id: string) => void} props.onAdd
 * @param {string} [props.query] - controlled query; omit it to let the picker keep its own.
 * @param {(query: string) => void} [props.onQueryChange]
 * @param {string} [props.label='add a collective'] - the field's label.
 * @param {string} [props.placeholder='collective or github org']
 * @param {import('react').ReactNode} [props.empty] - shown for a query with no suggestions.
 * @param {string} [props.className]
 */
export function CollectivePicker({ suggestions, onAdd, query: queryProp, onQueryChange, label = 'add a collective', placeholder = 'collective or github org', empty = 'no collective matches that name.', className = '', ...rest }) {
  const [internal, setInternal] = useState('')
  const query = queryProp ?? internal
  const inputId = useId()
  const listId = `${inputId}-suggestions`
  const setQuery = (next) => {
    if (queryProp === undefined) setInternal(next)
    onQueryChange?.(next)
  }
  const cls = ['pub-picker', className].filter(Boolean).join(' ')
  return (
    <div className={cls} {...rest}>
      <label className="pub-picker-label" htmlFor={inputId}>{label}</label>
      <div className="input-ico pub-picker-field">
        <Search className="lucide" aria-hidden="true" />
        <input
          id={inputId}
          className="input is-input"
          type="search"
          autoComplete="off"
          placeholder={placeholder}
          value={query}
          aria-controls={listId}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {suggestions?.length ? (
        <ul className="pub-picker-list" id={listId} aria-label="suggested collectives">
          {suggestions.map((suggestion) => (
            <li key={suggestion.id} className="pub-picker-row">
              <span className="pub-access-main">
                <span className="pub-access-name">{suggestion.name}</span>
                {suggestion.note && <span className="pub-access-note">{suggestion.note}</span>}
              </span>
              {suggestion.members != null && <span className="pub-access-members tnum">{plural(suggestion.members, 'member', 'members')}</span>}
              <button type="button" className="btn btn-secondary btn-sm pub-picker-add" aria-label={`add ${suggestion.name}`} onClick={() => onAdd(suggestion.id)}>
                <Plus aria-hidden="true" /> add
              </button>
            </li>
          ))}
        </ul>
      ) : query.trim() ? (
        <p className="pub-picker-empty" id={listId}>{empty}</p>
      ) : null}
    </div>
  )
}

/* ── the popup ─────────────────────────────────────────────────────────────── */

/**
 * A state of the publish popup.
 * @typedef {'connect'|'waiting-github'|'checking'|'scan-failed'|'no-collective'|'ready'|'publishing'|'stopped'|'done'|'waits-approval'} PublishDialogState
 */
/** Every state the popup reaches, in the order a first publish meets them. @type {ReadonlyArray<PublishDialogState>} */
export const PUBLISH_DIALOG_STATES = Object.freeze(['connect', 'waiting-github', 'checking', 'scan-failed', 'no-collective', 'ready', 'publishing', 'stopped', 'done', 'waits-approval'])

/** Copy the popup renders that a host or a test queries by name. */
export const PublishDialogCopy = Object.freeze({
  /** the link text of the privacy notice in the ready state's foot note */
  PrivacyNotice: 'privacy notice',
})

function joinNames(names) {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

// Missing review data permits prerequisite reads, never an actual publication retry.
function reviewRefused(scan) {
  return scan !== undefined && (
    scan === null || typeof scan !== 'object' || Array.isArray(scan) ||
    scan.failure !== undefined || !hasKnownRedactionCategories(scan.matches)
  )
}

/* a host's actionable detail (what failed, why, where, the fix), one disclosure away in its box */
function FailureDetail({ detail }) {
  if (typeof detail !== 'string' || !detail) return null
  return (
    <details className="pub-failure-detail">
      <summary>details</summary>
      <pre>{detail}</pre>
    </details>
  )
}

function WhatLeaves({ state, scan, onRescan, checkingStage, readOnlyReview }) {
  const titleId = useId()
  const matches = Array.isArray(scan?.matches) ? scan.matches : []
  const matchCount = scan?.matchCount ?? matches.length
  const sampled = matchCount > matches.length
  const kept = matches.filter((match) => match?.kept).length
  // the matches open by themselves when one will leave un-redacted; the toggle overrides that
  const [openChoice, setOpen] = useState(null)
  const open = openChoice ?? kept > 0
  const checking = state === 'checking'
  const failed = state === 'scan-failed' || scan?.failure !== undefined
  const unscanned = !Array.isArray(scan?.matches) && !checking && !failed
  const unsupported = reviewRefused(scan)
  return (
    <section className="pub-section" aria-labelledby={titleId}>
      <div className="pub-section-head">
        <p className="pub-section-title" id={titleId}>what leaves your machine</p>
        {onRescan && (
          <button type="button" className="btn btn-ghost btn-sm pub-rescan" onClick={onRescan} disabled={checking || state === 'publishing'}>
            <RotateCw aria-hidden="true" /> re-scan
          </button>
        )}
      </div>
      {checking ? (
        <div className="pub-checking" role="status">
          <p className="pub-line">
            <Loader className="pub-spin" aria-hidden="true" />
            <span className="pub-line-text">{checkingStage?.stage || 'checking for sensitive content'}</span>
            {checkingStage?.progress && Number.isFinite(checkingStage.progress.done) && Number.isFinite(checkingStage.progress.total) ? (
              <span className="pub-progress"><span className="tnum">{checkingStage.progress.done}</span> of <span className="tnum">{checkingStage.progress.total}</span></span>
            ) : null}
          </p>
          {/* why publish waits, when a step runs long: a quiet line, announced with the stage */}
          {checkingStage?.note ? <p className="pub-hint">{checkingStage.note}</p> : null}
        </div>
      ) : failed ? (
        <div className="pub-line pub-line-alert" role="alert">
          <AlertTriangle aria-hidden="true" />
          <span className="pub-line-text">{typeof scan?.failure === 'string' && scan.failure ? scan.failure : 'the scan failed, so publish is off. re-scan to try again.'}</span>
          {/* the one action that fixes it, when the host has one (re-index and retry) */}
          {scan?.failureAction?.label && typeof scan.failureAction.onSelect === 'function' ? (
            <button type="button" className="btn btn-secondary btn-sm pub-failure-action" onClick={() => scan.failureAction.onSelect()} disabled={!!scan.failureAction.busy} aria-busy={scan.failureAction.busy ? 'true' : undefined}>
              {scan.failureAction.busy ? <Loader className="pub-spin" aria-hidden="true" /> : null}{scan.failureAction.label}
            </button>
          ) : null}
          <FailureDetail detail={scan?.failureDetail} />
        </div>
      ) : unsupported ? (
        <p className="pub-line pub-line-alert" role="alert"><AlertTriangle aria-hidden="true" /><span className="pub-line-text">the scan contains an unsupported redaction category, so publish is off. update the scanner and re-scan.</span></p>
      ) : unscanned ? (
        <p className="pub-line pub-line-alert">
          <AlertTriangle aria-hidden="true" /><span className="pub-line-text">not scanned yet, so publish is off.{onRescan ? ' re-scan to check it.' : ''}</span>
        </p>
      ) : (
        <>
          {/* the count wraps, and its toggle stays on the count's first line at every width */}
          <p className={kept ? 'pub-line pub-line-alert' : 'pub-line'}>
            {kept ? <AlertTriangle aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
            <span className="pub-line-text">
              <span className="tnum">{matchCount}</span> {matchCount === 1 ? 'match' : 'matches'}
              {kept ? <>, <span className="tnum">{kept}</span> kept un-redacted, will be sent</> : matchCount ? ', all redacted' : ', nothing to redact'}
            </span>
            {matches.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm pub-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
                {sampled ? (open ? 'hide examples' : `show ${matches.length} examples`) : (open ? 'hide matches' : 'show matches')}
              </button>
            )}
          </p>
          {/* the host's quiet note on the scanned copy (what it leaves out, and why): information,
              never an alert, and it does not hold publishing back */}
          {typeof scan?.note?.line === 'string' && scan.note.line ? (
            <div className="pub-line pub-line-note">
              <Info aria-hidden="true" />
              <span className="pub-line-text">{scan.note.line}</span>
              <FailureDetail detail={scan.note.detail} />
            </div>
          ) : null}
          {open && matches.length > 0 && (
            <RedactionReview readOnly={readOnlyReview} matches={matches} total={scan?.total ?? matches.length} availableLevels={['standard']} className="pub-review" />
          )}
        </>
      )}
    </section>
  )
}

/**
 * PublishDialog — the one publish popup, for a first publish (`mode="publish"`) and an update
 * (`mode="update"`). It shows what leaves the machine, who can read it, and the auto-publish
 * checkbox, then the done state with the village link. The host drives `state`; the popup never
 * advances on its own.
 *
 * States: `connect` (this computer is not signed in to peasant online), `waiting-github` (after continue
 * with github), `checking` (the redaction check is running), `scan-failed` (publish is off,
 * re-scan stays on), `no-collective` (signed in, in no collective), `ready`, `publishing`,
 * `stopped` (a named step failed; the host names any changes already applied), `done`, `waits-approval` (done, and
 * a curated collective shows it once its owner approves).
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose - cancel, the close button, Escape and the scrim.
 * @param {string} props.title - the session title, kept in its case.
 * @param {'publish'|'update'} [props.mode='publish']
 * @param {PublishDialogState} props.state - one of PUBLISH_DIALOG_STATES.
 * @param {{ matches?: import('./Redaction.jsx').RedactionMatch[], matchCount?: number, total?: number, failure?: string, failureDetail?: string, failureAction?: { label: string, onSelect: () => void, busy?: boolean }, note?: { line: string, detail?: string } }} [props.scan] - the host's scan result. `note` is a quiet line under a finished scan's count (what the scanned copy leaves out, and why), with its detail behind a "details" disclosure; it is information, not an alert, and publishing stays on. `failure` is one plain line; `failureAction` is a button in the failure box (the one action that fixes it); `failureDetail`, the actionable detail (what, why, where, the fix), shows as pre-wrapped mono text behind a "details" disclosure in the failure box. `matchCount` is the full occurrence count when `matches` contains only examples. Until it carries a
 *        `matches` list, the popup says the transcript is not scanned and keeps publish off. A match with `kept: true` leaves un-redacted, and the
 *        popup says so and opens the matches.
 * @param {() => void} [props.onRescan]
 * @param {{ stage: string, note?: string, progress?: { done: number, total: number } }} [props.checking] - while state is
 *        'checking': the step being done (replaces "checking for sensitive content"), a quiet note on why publish waits
 *        when a step runs long, and a determinate count ("120 of 468"). All of it sits in the status region.
 * @param {{ summary: string }} [props.changes] - update mode: what changed since the last publish.
 * @param {AccessItem[]} [props.access] - who can read it after this publish.
 * @param {(id: string) => void} [props.onRemove]
 * @param {(id: string) => void} [props.onRestore]
 * @param {object} [props.picker] - CollectivePicker props (suggestions, onAdd, query, onQueryChange).
 * @param {{ checked: boolean, onChange: (checked: boolean) => void, hint?: string }} [props.autoPublish] - hint is the unchecked line, shown only when given; checked consent is always component-owned.
 * @param {string} [props.accessSummary] - update mode: the access change in words ("adds ML Reading Group, removes nothing").
 * @param {string} [props.primaryLabel] - replaces the derived primary label.
 * @param {() => void} [props.onPublish]
 * @param {() => void} [props.onConnect] - `continue with github`.
 * @param {string} [props.joinHref] - `create or join one on peasant online`.
 * @param {string} [props.noticeHref] - the privacy notice of the instance the host publishes to (its web base plus
 *        `/privacy`). When set, the ready state (a first publish or an update) links it beside the publish action,
 *        in words that restate what the notice covers and decide nothing. The popup builds no URL itself.
 * @param {string} [props.stoppedAt] - the step that failed, in words ("setting who can read it").
 * @param {string} [props.stoppedDetail] - stopped state: the host's actionable detail, pre-wrapped mono text behind a
 *        "details" disclosure in the stopped box.
 * @param {{ line: string, detail?: string, onRetry?: () => void, busy?: boolean }} [props.accessFailure] - the
 *        collectives could not be read. "who can read it" shows the line, a retry for that read and the detail in
 *        place of the access list and picker, and publishing stays off. The dialog's state stays the host's.
 * @param {() => void} [props.onRecover] - stopped-state prerequisite read/sign-in recovery only; may run before a scan or audience exists, but never with an explicitly refused review. Mutually exclusive with onRetry. Must not publish.
 * @param {() => void} [props.onRetry] - stopped-state actual publication retry; requires a valid review and audience. Mutually exclusive with onRecover.
 * @param {{ url: string, collectives: string[], pending?: string[], pullRequest?: { number: number, branch: string, href?: string } }} [props.done]
 * @param {import('./data-attributes.js').DataAttributes} [props.panelProps] - consumer `data-*` attributes applied to the dialog panel element.
 */
export function PublishDialog({
  open,
  onClose,
  title,
  mode = 'publish',
  state,
  scan,
  onRescan,
  checking,
  changes,
  access = [],
  onRemove,
  onRestore,
  picker,
  autoPublish,
  accessSummary,
  primaryLabel,
  onPublish,
  onConnect,
  joinHref,
  noticeHref,
  stoppedAt,
  stoppedDetail,
  accessFailure,
  onRecover,
  onRetry,
  done,
  panelProps,
}) {
  const labelId = useId()
  const sectionId = useId()
  const previousOpen = useRef(false)
  if (!PUBLISH_DIALOG_STATES.includes(state)) {
    throw new TypeError(`PublishDialog: unknown state ${JSON.stringify(state)}; use one of ${PUBLISH_DIALOG_STATES.join(', ')}.`)
  }
  const verb = mode === 'update' ? 'update' : 'publish'
  const readers = access.filter((item) => item.pending !== 'removal')
  const finished = state === 'done' || state === 'waits-approval'
  const gate = state === 'connect' || state === 'waiting-github'
  const publishing = state === 'publishing'
  const ready = state === 'ready'
  const adds = access.filter((item) => item.pending === 'adding' || item.pending === 'approval').length
  const removes = access.filter((item) => item.pending === 'removal').length
  const derived = mode === 'update'
    ? ['update', adds ? `add ${plural(adds, 'collective', 'collectives')}` : null, removes ? `remove ${plural(removes, 'collective', 'collectives')}` : null].filter(Boolean).join(' and ')
    : readers.length ? `publish to ${plural(readers.length, 'collective', 'collectives')}` : 'publish'
  const ambiguousRetry = !!onRecover && !!onRetry
  const blocked = state === 'checking' || state === 'scan-failed' || state === 'no-collective' || publishing || (readers.length === 0 && !(mode === 'update' && removes > 0)) || scan === undefined || reviewRefused(scan) || ambiguousRetry || !!accessFailure
  const recoveryBlocked = reviewRefused(scan) || ambiguousRetry
  const latestActions = useRef(null)
  useLayoutEffect(() => {
    latestActions.current = { open, state, blocked, recoveryBlocked, onRecover, onRetry, onPublish }
    return () => { latestActions.current = null }
  })
  // Read the latest committed state even if a host retained an older button callback.
  const runRecover = () => {
    const latest = latestActions.current
    if (latest?.open && latest.state === 'stopped' && !latest.recoveryBlocked) latest.onRecover?.()
  }
  const runRetry = () => {
    const latest = latestActions.current
    if (latest?.open && latest.state === 'stopped' && !latest.onRecover && !latest.blocked) latest.onRetry?.()
  }
  const runPublish = () => {
    const latest = latestActions.current
    if (latest?.open && latest.state === 'ready' && !latest.blocked) latest.onPublish?.()
  }
  // while publishing, cancel, the close button, Escape and the scrim all wait for the result
  const dismissible = !publishing

  const doneReaders = done?.collectives ?? readers.map((item) => item.name)
  const pendingReaders = done?.pending ?? []
  const heading = finished
    ? doneReaders.length
      ? <>published to <span className="pub-title-content">{joinNames(doneReaders)}</span></>
      : pendingReaders.length
        ? <>submitted to <span className="pub-title-content">{joinNames(pendingReaders)}</span></>
        : mode === 'update' ? 'updated, no collective can read it' : 'published privately'
    : <>{verb} <span className="pub-title-content" title={title}>“{title}”</span></>

  // A state change may disable or remove the focused close, checkbox or audience control.
  // Repair that handoff before paint; an enabled primary survives the busy state.
  useLayoutEffect(() => {
    const wasOpen = previousOpen.current
    previousOpen.current = open
    if (!open) return
    // Dialog owns first-open focus and must capture the opener before we repair later states.
    if (!wasOpen) return
    const dialog = document.getElementById(labelId)?.closest('[role="dialog"]')
    const active = document.activeElement
    if (dialog && (!dialog.contains(active) || active === dialog || active?.matches(':disabled'))) {
      const target = dialog.querySelector('.dlg-foot .btn-primary:not(:disabled)')
        ?? dialog.querySelector('button:not(:disabled)')
        ?? dialog
      target.focus()
    }
  }, [open, state, labelId])

  let footer
  if (finished) {
    footer = <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>done</button>
  } else if (gate) {
    footer = (
      <>
        <span className="pub-foot-note">nothing leaves your machine until you publish.</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>cancel</button>
      </>
    )
  } else {
    footer = (
      <>
        {/* stopped: the box says what happened, and some of it may have left already, so no note */}
        {state === 'stopped' ? null : (
          <span className="pub-foot-note">
            {publishing ? 'sending your redacted transcript to peasant online.' : `nothing leaves your machine until you ${verb}.`}
            {/* the dialog's own quiet link (ink, dotted underline), not the amber a.link: the amber primary beside it is
                this region's one amber mark. the sentence starts its own line, so each line stays inside the measure. */}
            {ready && noticeHref ? <><br />the <a className="pub-link" href={noticeHref} target="_blank" rel="noopener noreferrer">{PublishDialogCopy.PrivacyNotice}</a> says what publishing shares.</> : null}
          </span>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={publishing}>cancel</button>
        {state === 'stopped' ? (onRecover || onRetry) && (
          <button type="button" className="btn btn-primary btn-sm" disabled={onRecover ? recoveryBlocked : blocked} onClick={onRecover ? runRecover : runRetry}><RotateCw aria-hidden="true" /> retry</button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm pub-primary"
            disabled={blocked && !publishing}
            aria-disabled={blocked ? 'true' : undefined}
            aria-busy={publishing ? 'true' : undefined}
            onClick={runPublish}
          >
            {publishing ? <Loader className="pub-spin" aria-hidden="true" /> : null}
            {primaryLabel ?? derived}
          </button>
        )}
      </>
    )
  }

  return (
    <Dialog open={open} onClose={onClose} dismissible={dismissible} title={heading} labelId={labelId} size="wide" className="pub-dialog" panelProps={panelProps} footer={<div className="pub-foot">{footer}</div>}>
      {state === 'connect' && (
        <div className="pub-gate">
          <p className="pub-line">connect this computer to peasant online once to publish.</p>
          <SignInProviders onSignIn={() => onConnect?.()} />
        </div>
      )}
      {state === 'waiting-github' && (
        <p className="pub-line" role="status"><Loader className="pub-spin" aria-hidden="true" /><span className="pub-line-text">waiting for github in your browser</span></p>
      )}

      {!gate && !finished && (
        <>
          {mode === 'update' && changes && (
            <section className="pub-section" aria-labelledby={`${sectionId}-changed`}>
              <p className="pub-section-title" id={`${sectionId}-changed`}>what changed</p>
              <p className="pub-line">{changes.summary}</p>
            </section>
          )}
          <WhatLeaves state={state} scan={scan} onRescan={onRescan} checkingStage={checking} readOnlyReview />

          <section className="pub-section" aria-labelledby={`${sectionId}-readers`}>
            <p className="pub-section-title" id={`${sectionId}-readers`}>who can read it</p>
            {state === 'no-collective' ? (
              <p className="pub-line">
                you are not in a collective yet.{' '}
                {joinHref && <a className="link" href={joinHref}>create or join one on peasant online <ExternalLink aria-hidden="true" /></a>}
              </p>
            ) : accessFailure ? (
              <div className="pub-line pub-line-alert" role="alert">
                <AlertTriangle aria-hidden="true" />
                <span className="pub-line-text">{accessFailure.line || 'your collectives could not be read.'}</span>
                {typeof accessFailure.onRetry === 'function' ? (
                  <button type="button" className="btn btn-secondary btn-sm pub-failure-action" aria-label="retry loading your collectives" onClick={() => accessFailure.onRetry()} disabled={!!accessFailure.busy} aria-busy={accessFailure.busy ? 'true' : undefined}>
                    {accessFailure.busy ? <Loader className="pub-spin" aria-hidden="true" /> : <RotateCw aria-hidden="true" />} retry
                  </button>
                ) : null}
                <FailureDetail detail={accessFailure.detail} />
              </div>
            ) : (
              <>
                <AccessList items={access} onRemove={publishing ? undefined : onRemove} onRestore={publishing ? undefined : onRestore} />
                {picker && !publishing && <CollectivePicker {...picker} />}
                {mode === 'update' && <p className="pub-hint">removing a collective takes the transcript back from it.</p>}
              </>
            )}
            {autoPublish && state !== 'no-collective' && (
              <div className="pub-auto">
                <Checkbox checked={autoPublish.checked} onChange={(checked) => autoPublish.onChange(checked)} disabled={publishing}>
                  publish this repo automatically on git push
                </Checkbox>
                {/* checked, the consent sentence is the component's own; unchecked, only the host's hint, if any */}
                {autoPublish.checked ? <span className="pub-hint">on: later pushes publish this repo's new sessions and updates to already-published sessions, redacted, without review, to this rule's collectives.</span> : autoPublish.hint ? <span className="pub-hint">{autoPublish.hint}</span> : null}
              </div>
            )}
            {mode === 'update' && accessSummary && <p className="pub-line pub-delta">{accessSummary}</p>}
          </section>

          {publishing && (
            <p className="pub-line" role="status"><Loader className="pub-spin" aria-hidden="true" /><span className="pub-line-text">{mode === 'update' ? 'updating' : `publishing to ${plural(readers.length, 'collective', 'collectives')}`}</span></p>
          )}
          {state === 'stopped' && (
            <div className="pub-line pub-line-alert" role="alert">
              <AlertTriangle aria-hidden="true" />
              <span className="pub-line-text">stopped while {stoppedAt ?? 'publishing'}.</span>
              <FailureDetail detail={stoppedDetail} />
            </div>
          )}
        </>
      )}

      {finished && done && (
        <div className="pub-done">
          <div className="pub-link-row">
            <a className="pub-link mono" href={done.url}>{done.url.replace(/^https?:\/\//, '')}</a>
            <CopyIconButton value={done.url} label="copy link" />
            <a className="btn btn-secondary btn-sm" href={done.url} target="_blank" rel="noreferrer">open <ExternalLink aria-hidden="true" /></a>
          </div>
          {state === 'waits-approval' && done.pending?.length ? (
            <p className="pub-line" role="status">{joinNames(done.pending)} {done.pending.length === 1 ? 'shows' : 'show'} it once {done.pending.length === 1 ? 'its owner approves' : 'their owners approve'}.</p>
          ) : null}
          {done.pullRequest && (
            <div className="pub-pr">
              <p className="pub-line">
                <GitPullRequest aria-hidden="true" />
                <span>
                  pull request {done.pullRequest.href ? <a className="link tnum" href={done.pullRequest.href}>#{done.pullRequest.number}</a> : <span className="tnum">#{done.pullRequest.number}</span>} is open for <code className="mono">{done.pullRequest.branch}</code>. comment <code className="mono">/peasant attach</code> on it to link this transcript.
                </span>
              </p>
              <CopyCommandButton value="/peasant attach" />
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}

/* a labelled copy button for a command the user pastes elsewhere. */
function CopyCommandButton({ value }) {
  const [copied, setCopied] = useState(false)
  if (typeof navigator === 'undefined' || !navigator.clipboard) return null
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={async () => {
        try { await navigator.clipboard.writeText(value) } catch { return }
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
      }}
    >
      {copied ? 'copied' : <>copy <code className="mono">{value}</code></>}
    </button>
  )
}
