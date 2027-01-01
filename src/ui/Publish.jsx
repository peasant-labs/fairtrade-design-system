import { useLayoutEffect, useId, useRef, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CircleCheck,
  CircleDashed,
  CircleFadingArrowUp, CircleHelp,
  Clock,
  ExternalLink,
  GitPullRequest,
  Globe,
  Info,
  ListX,
  Loader,
  Lock,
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
import Switch from './Switch.jsx'
import { SignInProviders } from './SignIn.jsx'
import CopyIconButton from './CopyIconButton.jsx'
import { MoreNames, NameList, foldNames } from './NameList.jsx'
import { MATCH_UNIT, RedactionReview } from './Redaction.jsx'
import { hasKnownRedactionCategories } from './redaction-categories.js'
import { PublishFacts, PublishSteps, PublishTrack, measured } from './PublishProgress.jsx'
import { AutoPublishLeftOut } from './privacy-review-values.js'
import { ReviewActions, ReviewNotices, ReviewSection, isPublishReview, reviewHolds } from './PublishReview.jsx'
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
     <PublishJobs ... />           PublishJobs.jsx: the publishes that go on after the popup closed

   Copy is lowercase chrome; collective names, session titles, urls and commands keep their case.
   No state rides on colour alone: every state pairs an icon with words. */

/* the publish state vocabulary (PUBLISH_STATES and its PublishState typedef) is declared after
   PublishBar, so this file's first doc block stays the label's. */

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`
/* a count the host did not give is left out rather than stated as zero */
const countOf = (count, one, many) => (typeof count === 'number' ? plural(count, one, many) : null)
/* the host's visibility, when it gives one; anything else says nothing */
const visibilityWord = (visibility) => (visibility === 'public' || visibility === 'private' ? visibility : null)
const isPublic = (visibility) => visibilityWord(visibility) === 'public'

/* `quiet`: nothing is left for the reader to do, so the bar's button is outlined, not filled */
const STATE_META = {
  'not-published': { icon: CircleDashed, text: () => 'not published', action: 'publish' },
  publishing: { icon: Loader, text: ({ collectives }) => (collectives ? `publishing to ${plural(collectives, 'collective', 'collectives')}` : 'publishing'), action: 'publish' },
  /* up to date is the default, so it goes unsaid. "public" and "private" come only from the host's
     `visibility`, never from a missing count: a transcript no collective reads can still be public. */
  published: { icon: CircleCheck, text: ({ collectives, visibility }) => isPublic(visibility) ? 'published, public' : collectives ? `published to ${plural(collectives, 'collective', 'collectives')}` : visibilityWord(visibility) === 'private' ? 'published, private' : 'published', action: 'update', quiet: true },
  'new-turns': { icon: CircleFadingArrowUp, text: () => 'needs update', action: 'update' },
  'auto-publish': { icon: Repeat, text: ({ collective }) => (collective ? `automatic publishing on, ${collective}` : 'automatic publishing on'), action: 'update', quiet: true },
  /* published, and every collective it was sent to has still to approve it: nobody there reads it yet */
  'waits-approval': { icon: Clock, text: () => 'waits for approval', action: 'update', quiet: true },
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
 * automatic publishing on); while publishing it stays visible and busy.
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
          className={'btn ' + (meta.quiet ? 'btn-secondary' : 'btn-primary') + ' pub-bar-action'}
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
 * @typedef {'not-published'|'publishing'|'published'|'new-turns'|'auto-publish'|'outside-lists'|'waits-approval'} PublishState
 */
/** Every PublishState, in order. @type {ReadonlyArray<PublishState>} */
export const PUBLISH_STATES = Object.freeze(['not-published', 'publishing', 'published', 'new-turns', 'auto-publish', 'outside-lists', 'waits-approval'])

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

/* what takes the place of the switch, when automatic publishing leaves this session out */
const LEFT_OUT = {
  [AutoPublishLeftOut.Earlier.wire]: (since) => (
    <span className="pub-line"><Calendar aria-hidden="true" /><span className="pub-line-text">on for this repository{since ? <> since <span className="pub-title-content">{since}</span></> : ''}</span></span>
  ),
  [AutoPublishLeftOut.FolderUnknown.wire]: () => 'peasant couldn’t tell which repository this session belonged to, so it won’t be published automatically. this can happen with tools that don’t always save it, like Cursor or Antigravity. you can still publish it here.',
}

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
              <button type="button" className="btn btn-secondary pub-picker-add" aria-label={`add ${suggestion.name}`} onClick={() => onAdd(suggestion.id)}>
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

/**
 * A collective the popup lists with a checkbox. Checked collectives read the transcript.
 * @typedef {object} CollectiveChoice
 * @property {string} id
 * @property {string} name - the collective's name, kept in its case.
 * @property {boolean} checked
 * @property {number} [members]
 * @property {string} [note] - why it is here or what it needs ("linked to acme/ingest-api", "an owner approves first").
 * @property {'adding'|'approval'|'removal'} [pending] - the change an update makes, as on AccessItem. It counts
 *           toward the update's label; `removal` is stated on the row.
 */

/** Above this many collectives the list gets its own filter field. */
const FILTER_ABOVE = 8

/* the collectives as checkboxes. the whole row toggles. this list says who can read the transcript, so a
   checked or changing row is always in it: a long list folds only the unchecked ones behind a button that
   counts them, and the filter never takes a checked one away. */
function CollectiveChoices({ choices, onToggle, disabled }) {
  const baseId = useId()
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const [open, setOpen] = useState(false)
  const reads = (choice) => choice.checked || !!choice.pending
  const readers = () => new Set(choices.filter(reads).map((choice) => choice.id))
  // those come first, in the order the list last folded with, so a row does not move when it is ticked
  const [leading, setLeading] = useState(readers)
  const ordered = [...choices.filter((choice) => leading.has(choice.id)), ...choices.filter((choice) => !leading.has(choice.id))]
  const kept = foldNames(ordered, (choice) => reads(choice) || (!open && leading.has(choice.id)))
  const rest = choices.length - kept.length
  const toggle = () => {
    if (open) setLeading(readers())
    setOpen(!open)
  }
  const filters = choices.length > FILTER_ABOVE && open
  const filtered = filters && wanted !== ''
  const found = (choice) => choice.name.toLowerCase().includes(wanted) || (choice.note ?? '').toLowerCase().includes(wanted)
  const shown = filtered ? ordered.filter((choice) => choice.checked || choice.pending || found(choice)) : open ? ordered : kept
  return (
    <>
      {filters && (
        <div className="input-ico">
          <Search className="lucide" aria-hidden="true" />
          <input className="input is-input" type="search" autoComplete="off" aria-label="filter collectives" placeholder="filter collectives" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      )}
      <ul className="pub-choices" aria-label="collectives that can read it">
        {shown.map((choice, index) => {
          const note = choice.pending === 'removal' ? 'loses access when you update' : choice.note
          const noteId = `${baseId}-note-${index}`
          return (
            <li key={choice.id}>
              <Checkbox labelClassName="pub-choice" checked={choice.checked} disabled={disabled} aria-label={choice.name} aria-describedby={note ? noteId : undefined} onChange={(checked) => onToggle?.(choice.id, checked)}>
                <Users className="pub-access-icon" aria-hidden="true" />
                <span className="pub-access-main">
                  <span className="pub-access-name">{choice.name}</span>
                  {note && <span className="pub-access-note" id={noteId}>{note}</span>}
                </span>
                {choice.members != null && <span className="pub-access-members tnum">{plural(choice.members, 'member', 'members')}</span>}
              </Checkbox>
            </li>
          )
        })}
      </ul>
      {rest > 0 && <p className="pub-more-choices"><MoreNames open={open} rest={rest} onClick={toggle} /></p>}
      {filtered && !choices.some(found) ? <p className="pub-picker-empty" role="status">no collective matches that name.</p> : null}
    </>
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
  /** the link text of the privacy policy in the ready state's foot note */
  PrivacyNotice: 'privacy policy',
})

// Missing review data permits prerequisite reads, never an actual publication retry.
function reviewRefused(scan) {
  return scan !== undefined && (
    scan === null || typeof scan !== 'object' || Array.isArray(scan) ||
    scan.failure !== undefined || !hasKnownRedactionCategories(scan.matches)
  )
}

// The host can run the check again: its re-scan, or the action that fixes the failure.
function canCheckAgain(scan, onRescan) {
  return typeof onRescan === 'function' || (!!scan?.failureAction?.label && typeof scan.failureAction.onSelect === 'function')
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

/* the comment that links a transcript to a pull request */
const ATTACH_COMMAND = '/peasant attach'

/* who reads it beyond the collectives: everyone when it is public, else only the publisher. `later` is the line before
   publishing, where a collective can still be added. */
function BeyondCollectives({ worldReadable, unknown = false, later = false }) {
  const Icon = worldReadable ? Globe : unknown ? CircleHelp : Lock
  return (
    <p className="pub-line">
      <Icon aria-hidden="true" />
      <span className="pub-line-text">{worldReadable ? 'it is public, so anyone can read it.' : unknown ? "it is in no collective. who else can read it isn't known here." : later ? 'only you can read it until you add a collective.' : 'only you can read it.'}</span>
    </p>
  )
}

function WhatLeaves({ state, scan, onRescan, checkingStage, readOnlyReview }) {
  const titleId = useId()
  const matches = Array.isArray(scan?.matches) ? scan.matches : []
  const matchCount = scan?.matchCount ?? matches.length
  const sampled = matchCount > matches.length
  const unit = scan?.unit ?? MATCH_UNIT
  const kept = matches.filter((match) => match?.kept).length
  // the matches open by themselves when one will leave un-redacted; the toggle overrides that
  const [openChoice, setOpen] = useState(null)
  const open = openChoice ?? kept > 0
  const checking = state === 'checking'
  const failed = state === 'scan-failed' || scan?.failure !== undefined
  const unscanned = !Array.isArray(scan?.matches) && !checking && !failed
  const unsupported = reviewRefused(scan)
  const progress = checkingStage?.progress
  const checked = measured(progress) ? progress.label ?? `${progress.done} of ${progress.total}` : undefined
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
        <div className="pub-checking">
          <p className="pub-line" role="status">
            <Loader className="pub-spin" aria-hidden="true" />
            <span className="pub-line-text">{checkingStage?.stage || 'checking for sensitive content'}</span>
          </p>
          {/* the bar only when the host measured one; its words change with every step of it, so they
              stay out of the live region. */}
          <PublishTrack progress={checkingStage?.progress} label={checkingStage?.stage || 'checking for sensitive content'} valueText={checkingStage?.progress?.label} />
          <PublishFacts start={checked} end={checkingStage?.time} />
          {/* why publish waits, when a step runs long: a quiet line of its own */}
          <p className="pub-hint" role="status">{checkingStage?.note}</p>
        </div>
      ) : failed ? (
        <div className="pub-failure" role="alert">
          <p className="pub-line">
            <AlertTriangle aria-hidden="true" />
            <span className="pub-line-text">
              {typeof scan?.failure === 'string' && scan.failure ? scan.failure : `the scan failed, so publish is off.${onRescan ? ' re-scan to try again.' : ''}`}
              {typeof scan?.failureHint === 'string' && scan.failureHint ? <span className="pub-line-more">{scan.failureHint}</span> : null}
            </span>
          </p>
          <div className="pub-failure-actions">
            {/* the one action that fixes it, when the host has one (re-index and retry). publish is off
                while the check failed, so this is the popup's one amber button. */}
            {scan?.failureAction?.label && typeof scan.failureAction.onSelect === 'function' ? (
              <button type="button" className="btn btn-primary pub-failure-action" onClick={() => scan.failureAction.onSelect()} disabled={!!scan.failureAction.busy} aria-busy={scan.failureAction.busy ? 'true' : undefined}>
                {scan.failureAction.busy ? <Loader className="pub-spin" aria-hidden="true" /> : null}{scan.failureAction.label}
              </button>
            ) : null}
            <FailureDetail detail={scan?.failureDetail} />
          </div>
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
              <span className="tnum">{matchCount}</span> {matchCount === 1 ? unit.one : unit.many}
              {kept ? <>, <span className="tnum">{kept}</span> kept un-redacted, will be sent</> : matchCount ? ' redacted' : ', nothing to redact'}
            </span>
            {matches.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm pub-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
                {sampled ? (open ? 'hide examples' : `show ${matches.length} examples`) : `${open ? 'hide' : 'show'} ${unit.many}`}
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
            <RedactionReview readOnly={readOnlyReview} matches={matches} unit={unit} found={matchCount} total={scan?.total ?? matches.length} availableLevels={['standard']} className="pub-review" />
          )}
        </>
      )}
    </section>
  )
}

/**
 * PublishDialog — the one publish popup, for a first publish (`mode="publish"`) and an update
 * (`mode="update"`). It shows what leaves the machine, who can read it, and automatic publishing,
 * then the done state with the village link. The host drives `state`; the popup never advances on
 * its own. A collective is never required: with none, only the publisher can read the transcript.
 *
 * States: `connect` (this computer is not signed in to peasant online), `waiting-github` (after continue
 * with github), `checking` (the redaction check is running), `scan-failed` (publish is off,
 * and the popup says it waits for the check only when the host gives a way to run it again: `onRescan` or
 * `scan.failureAction`), `no-collective` (kept for hosts that send it; it acts as `ready`), `ready`, `publishing`,
 * `stopped` (a named step failed, or the person cancelled it; the host names any changes already applied), `done`, `waits-approval` (done, and
 * a curated collective shows it once its owner approves).
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose - cancel, the close button, Escape and the scrim.
 * @param {string} props.title - the session title, kept in its case.
 * @param {'publish'|'update'} [props.mode='publish']
 * @param {PublishDialogState} props.state - one of PUBLISH_DIALOG_STATES.
 * @param {{ matches?: import('./Redaction.jsx').RedactionMatch[], matchCount?: number, unit?: { one: string, many: string }, total?: number, failure?: string, failureHint?: string, failureDetail?: string, failureAction?: { label: string, onSelect: () => void, busy?: boolean }, note?: { line: string, detail?: string } }} [props.scan] - the host's scan result. `note` is a quiet line under a finished scan's count (what the scanned copy leaves out, and why), with its detail behind a "details" disclosure; it is information, not an alert, and publishing stays on. `failure` is one plain line and `failureHint` a second, quieter one (what fixes it); `failureAction` is the primary button in the failure box (the one action that fixes it); `failureDetail`, the actionable detail (what, why, where, the fix), shows as pre-wrapped mono text behind a "details" disclosure in the failure box. `matchCount` is the full occurrence count when `matches` contains only examples. `unit` names what is counted, for one and for many (default match / matches). Until it carries a
 *        `matches` list, the popup says the transcript is not scanned and keeps publish off. A match with `kept: true` leaves un-redacted, and the
 *        popup says so and opens the matches.
 * @param {import('./PublishReview.jsx').PublishReview} [props.review] - the host's privacy review. When given, the popup
 *        says what leaves the machine in three lines, says what holds publishing back, and offers the review
 *        before publishing. It stands in for a finished `scan`; while the check runs or has failed the popup shows that
 *        as before. The host decides what blocks. A review the popup cannot read keeps publish off.
 * @param {() => void} [props.onRescan]
 * @param {{ stage: string, note?: string, time?: string, progress?: { done: number, total: number, label?: string } }} [props.checking] - while
 *        state is 'checking': the step being done (replaces "checking for sensitive content"), a quiet note on why
 *        publish waits when a step runs long, the time in words ("4 min so far"), and measured
 *        progress, drawn as a bar with its `label` ("58 of 72 MiB", else "58 of 72"). With no `progress` there is
 *        no bar. The stage and the note are announced; the moving count is not.
 * @param {{ summary: string }} [props.changes] - update mode: what changed since the last publish.
 * @param {AccessItem[]} [props.access] - who can read it after this publish.
 * @param {(id: string) => void} [props.onRemove]
 * @param {(id: string) => void} [props.onRestore]
 * @param {object} [props.picker] - CollectivePicker props (suggestions, onAdd, query, onQueryChange).
 * @param {ReadonlyArray<CollectiveChoice>} [props.collectives] - the collectives as checkboxes. When given it replaces
 *        `access`, `onRemove`, `onRestore` and `picker`, and the checked ones are the readers.
 * @param {(id: string, checked: boolean) => void} [props.onToggleCollective]
 * @param {'public'|'private'} [props.visibility] - who can find an already published transcript beyond its collectives,
 *        as the host knows it. On a public one the popup never says that only the publisher can read it.
 *        An update without it has an audience nobody has read, so the popup says that who else can read it isn't known.
 * @param {{ checked: boolean, onChange: (checked: boolean) => void, description?: string, hint?: string, settingsHref?: string, readers?: number, leftOut?: import('./privacy-review-values.js').AutoPublishLeftOutWire, since?: string }} [props.autoPublish] - the
 *        "automatic publishing" switch. `description` says what it does, off and on, so it is what a person agrees to:
 *        it must name what is published and that nobody is asked first. The component adds who gets it. Without a
 *        description the component says all of that itself once the switch is on. `hint` is one more line, in both states. `settingsHref` links, while on, where to change it.
 *        `readers` is how many collectives the rule publishes to; omit it when the rule takes the popup's own.
 *        `leftOut` says why this session isn't published automatically, one of AutoPublishLeftOut: a line takes the place
 *        of the switch, which would read as off for the whole repository. `since` is when it was turned on, in words ("December 12").
 * @param {string} [props.accessSummary] - update mode: the access change in words ("adds ML Reading Group, removes nothing").
 * @param {string} [props.primaryLabel] - replaces the derived primary label.
 * @param {() => void} [props.onPublish]
 * @param {() => void} [props.onConnect] - `continue with github`.
 * @param {string} [props.joinHref] - accepted for older hosts and not drawn: publishing needs no collective.
 * @param {string} [props.noticeHref] - the privacy policy of the instance the host publishes to (its web base plus
 *        `/privacy`). When set, the ready state (a first publish or an update) links it beside the publish action,
 *        in words that restate what the notice covers and decide nothing. The popup builds no URL itself.
 * @param {string} [props.stoppedAt] - the step that failed, in words ("setting who can read it").
 * @param {string} [props.stoppedDetail] - stopped state: the host's actionable detail, pre-wrapped mono text behind a
 *        "details" disclosure in the stopped box.
 * @param {boolean} [props.cancelled] - stopped state: the person asked for this stop (`cancel publish`). The line keeps
 *        its words and its place, without the warning mark, and is announced as a status instead of an alert.
 * @param {{ line: string, detail?: string, onRetry?: () => void, busy?: boolean }} [props.accessFailure] - the
 *        collectives could not be read. "who can read it" shows the line, a retry for that read and the detail in
 *        place of the access list and picker, and publishing stays off. The dialog's state stays the host's.
 * @param {() => void} [props.onRecover] - stopped-state prerequisite read/sign-in recovery only; may run before a scan or audience exists, but never with an explicitly refused review. Mutually exclusive with onRetry. Must not publish.
 * @param {() => void} [props.onRetry] - stopped-state actual publication retry; requires a valid review and audience. Mutually exclusive with onRecover.
 * @param {() => void} [props.onCancelPublish] - `cancel publish` while publishing. Giving it says the publish goes on
 *        without the popup, so the close button, Escape, the scrim and `keep going in the background` all call
 *        onClose. Without it nothing closes the popup while publishing.
 * @param {boolean} [props.cancelling] - `cancel publish` was pressed and has not finished.
 * @param {ReadonlyArray<import('./PublishProgress.jsx').PublishStep>} [props.steps] - while publishing: the steps of this
 *        publish, in place of the popup's sections.
 * @param {{ url: string, collectives: string[], pending?: string[], pullRequest?: { number: number, branch?: string, repository?: string, href?: string }, ownHook?: { hook?: string, settingsHref?: string } }} [props.done]
 *        `ownHook`: automatic publishing was turned on with this publish and the rule is saved, but the repository's own
 *        hook (`hook`, 'pre-push' without it) keeps it from running. `settingsHref` goes to the lines to add.
 * @param {import('./data-attributes.js').DataAttributes} [props.panelProps] - consumer `data-*` attributes applied to the dialog panel element.
 */
export function PublishDialog({
  open,
  onClose,
  title,
  mode = 'publish',
  state,
  scan,
  review,
  onRescan,
  checking,
  changes,
  access = [],
  onRemove,
  onRestore,
  picker,
  collectives,
  onToggleCollective,
  visibility,
  autoPublish,
  accessSummary,
  primaryLabel,
  onPublish,
  onConnect,
  joinHref,
  noticeHref,
  stoppedAt,
  stoppedDetail,
  cancelled = false,
  accessFailure,
  onRecover,
  onRetry,
  onCancelPublish,
  cancelling = false,
  steps,
  done,
  panelProps,
}) {
  const labelId = useId()
  const sectionId = useId()
  const autoId = useId()
  const previousOpen = useRef(false)
  if (!PUBLISH_DIALOG_STATES.includes(state)) {
    throw new TypeError(`PublishDialog: unknown state ${JSON.stringify(state)}; use one of ${PUBLISH_DIALOG_STATES.join(', ')}.`)
  }
  const updating = mode === 'update'
  const verb = updating ? 'update' : 'publish'
  // the audience, from whichever list the host gave: the checked collectives, or the access rows
  const choices = Array.isArray(collectives) ? collectives : null
  const audience = choices ?? access
  const readers = choices ? choices.filter((item) => item.checked) : access.filter((item) => item.pending !== 'removal')
  const finished = state === 'done' || state === 'waits-approval'
  const gate = state === 'connect' || state === 'waiting-github'
  const publishing = state === 'publishing'
  // an older host's "in no collective" is an ordinary ready popup: publishing needs none
  const ready = state === 'ready' || state === 'no-collective'
  const adds = audience.filter((item) => item.pending === 'adding' || item.pending === 'approval').length
  const removes = audience.filter((item) => item.pending === 'removal').length
  const derived = updating
    ? ['update', adds ? `add ${plural(adds, 'collective', 'collectives')}` : null, removes ? `remove ${plural(removes, 'collective', 'collectives')}` : null].filter(Boolean).join(' and ')
    : readers.length ? `publish to ${plural(readers.length, 'collective', 'collectives')}` : 'publish'
  const ambiguousRetry = !!onRecover && !!onRetry
  // who can read it never holds publishing back; an unfinished or refused check always does
  const reviewed = isPublishReview(review)
  // a review stands in for the scan's result, unless the popup cannot read it
  const unreadable = review !== undefined && !reviewed
  const held = unreadable || (reviewed ? reviewHolds(review) : scan === undefined)
  const unchecked = state === 'checking' || state === 'scan-failed'
  const blocked = unchecked || publishing || held || reviewRefused(scan) || ambiguousRetry || !!accessFailure
  const recoveryBlocked = reviewRefused(scan) || ambiguousRetry
  const latestActions = useRef(null)
  useLayoutEffect(() => {
    latestActions.current = { open, state, ready, blocked, recoveryBlocked, onRecover, onRetry, onPublish }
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
    if (latest?.open && latest.ready && !latest.blocked) latest.onPublish?.()
  }
  // a publish the host can cancel runs without the popup, so the popup may close. otherwise the close
  // button, Escape and the scrim all wait for the result
  const background = publishing && typeof onCancelPublish === 'function'
  const dismissible = !publishing || background
  const stepping = publishing && Array.isArray(steps) && steps.length > 0

  const doneReaders = done?.collectives ?? readers.map((item) => item.name)
  const pendingReaders = done?.pending ?? []
  const running = updating ? 'updating' : readers.length ? `publishing to ${plural(readers.length, 'collective', 'collectives')}` : 'publishing'
  const heading = finished
    ? updating ? 'updated' : 'published'
    : stepping ? running
      : <>{verb} <span className="pub-title-content" title={title}>“{title}”</span></>
  const worldReadable = isPublic(visibility)
  const unknownReach = updating && visibilityWord(visibility) === null
  // the consent calls new transcripts private only when the rule is known to reach no collective
  const leftOut = LEFT_OUT[autoPublish?.leftOut]
  const rulePrivate = !accessFailure && (autoPublish?.readers ?? readers.length) === 0
  const ruleAudience = rulePrivate ? 'a new transcript is private to you, and an update keeps its readers.' : "they go to this rule's collectives."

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

  // a check that runs, failed or was refused is said the way it always is; the review speaks once there is a result
  const showsReview = reviewed && !unchecked && !reviewRefused(scan)
  const stopped = state === 'stopped'
  const stoppedByPerson = stopped && cancelled
  const stoppedLine = (
    <>
      <span className="pub-line-text">stopped while {stoppedAt ?? 'publishing'}.</span>
      <FailureDetail detail={stoppedDetail} />
    </>
  )

  let footer
  if (finished) {
    footer = <button type="button" className="btn btn-primary" onClick={onClose}>done</button>
  } else if (gate) {
    footer = (
      <>
        <span className="pub-foot-note">nothing leaves your machine until you publish.</span>
        <button type="button" className="btn btn-secondary" onClick={onClose}>cancel</button>
      </>
    )
  } else if (background) {
    footer = (
      <>
        <span className="pub-foot-note">you can close this.</span>
        <button type="button" className="btn btn-secondary" aria-disabled={cancelling ? 'true' : undefined} aria-busy={cancelling ? 'true' : undefined} onClick={() => { if (!cancelling) onCancelPublish() }}>
          {cancelling ? <><Loader className="pub-spin" aria-hidden="true" /> cancelling</> : 'cancel publish'}
        </button>
        <button type="button" className="btn btn-primary" onClick={onClose}>keep going in the background</button>
      </>
    )
  } else if (showsReview && ready) {
    footer = (
      <>
        <span className="pub-foot-note pub-review-note">
          nothing leaves your machine until you {verb}.
          {noticeHref ? <> <a className="pub-link" href={noticeHref} target="_blank" rel="noopener noreferrer">{PublishDialogCopy.PrivacyNotice}</a></> : null}
        </span>
        <ReviewActions review={review} verb={verb} publishLabel={primaryLabel ?? derived} blocked={blocked} onPublish={runPublish} onClose={onClose} />
      </>
    )
  } else {
    footer = (
      <>
        {/* stopped: the box says what happened, and some of it may have left already, so no note.
            a failed check nothing can run again: its own sentence says why, and there is nothing to wait for */}
        {stopped || (state === 'scan-failed' && !canCheckAgain(scan, onRescan)) ? null : (
          <span className="pub-foot-note">
            {publishing ? 'sending your redacted transcript to peasant online.'
              : state === 'checking' ? 'you can close this popup, the check goes on while this tab is open.'
                : state === 'scan-failed' ? `${verb} waits for the check.`
                  : `nothing leaves your machine until you ${verb}.`}
            {/* the dialog's own quiet link (ink, dotted underline), not the amber a.link: the amber primary beside it is
                this region's one amber mark. the sentence starts its own line, so each line stays inside the measure. */}
            {ready && noticeHref ? <><br />the <a className="pub-link" href={noticeHref} target="_blank" rel="noopener noreferrer">{PublishDialogCopy.PrivacyNotice}</a> says what publishing shares.</> : null}
          </span>
        )}
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={publishing}>{state === 'checking' ? 'close' : 'cancel'}</button>
        {stopped ? (onRecover || onRetry) && (
          <button type="button" className="btn btn-primary" disabled={onRecover ? recoveryBlocked : blocked} onClick={onRecover ? runRecover : runRetry}><RotateCw aria-hidden="true" /> retry</button>
        ) : (
          <button
            type="button"
            className="btn btn-primary pub-primary"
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

      {stepping && <PublishSteps steps={steps} />}

      {!gate && !finished && !stepping && (
        <>
          {showsReview && ready && <ReviewNotices review={review} verb={verb} />}
          {updating && changes && (
            <section className="pub-section" aria-labelledby={`${sectionId}-changed`}>
              <p className="pub-section-title" id={`${sectionId}-changed`}>what changed</p>
              <p className="pub-line">{changes.summary}</p>
            </section>
          )}
          {showsReview
            ? <ReviewSection review={review} titleId={`${sectionId}-leaves`} onRescan={onRescan} disabled={publishing} />
            : <WhatLeaves state={state} scan={unreadable ? undefined : scan} onRescan={onRescan} checkingStage={checking} readOnlyReview />}

          <section className="pub-section" aria-labelledby={`${sectionId}-readers`}>
            <p className="pub-section-title" id={`${sectionId}-readers`}>who can read it</p>
            {accessFailure ? (
              <div className="pub-line pub-line-alert" role="alert">
                <AlertTriangle aria-hidden="true" />
                <span className="pub-line-text">{accessFailure.line || 'your collectives could not be read.'}</span>
                {typeof accessFailure.onRetry === 'function' ? (
                  <button type="button" className="btn btn-secondary pub-failure-action" aria-label="retry loading your collectives" onClick={() => accessFailure.onRetry()} disabled={!!accessFailure.busy} aria-busy={accessFailure.busy ? 'true' : undefined}>
                    {accessFailure.busy ? <Loader className="pub-spin" aria-hidden="true" /> : <RotateCw aria-hidden="true" />} retry
                  </button>
                ) : null}
                <FailureDetail detail={accessFailure.detail} />
              </div>
            ) : (
              <>
                {choices ? choices.length > 0 && <CollectiveChoices choices={choices} onToggle={onToggleCollective} disabled={publishing} /> : (
                  <>
                    {access.length > 0 && <AccessList items={access} onRemove={publishing ? undefined : onRemove} onRestore={publishing ? undefined : onRestore} />}
                    {picker && !publishing && <CollectivePicker {...picker} />}
                  </>
                )}
                {(worldReadable || readers.length === 0) && <BeyondCollectives worldReadable={worldReadable} unknown={unknownReach} later />}
                {updating && audience.length > 0 && <p className="pub-hint">removing a collective takes the transcript back from it.</p>}
              </>
            )}
            {updating && accessSummary && <p className="pub-line pub-delta">{accessSummary}</p>}
          </section>

          {autoPublish && leftOut && (
            <section className="pub-section pub-auto" aria-labelledby={`${sectionId}-auto`}>
              <div className="pub-auto-text">
                <p className="pub-section-title" id={`${sectionId}-auto`}>automatic publishing</p>
                <span className="pub-auto-what">{leftOut(autoPublish.since)}</span>
              </div>
            </section>
          )}
          {autoPublish && !leftOut && (
            <section className="pub-section pub-auto" aria-labelledby={`${sectionId}-auto`}>
              <div className="pub-auto-row">
                <div className="pub-auto-text">
                  <label className="pub-section-title" id={`${sectionId}-auto`} htmlFor={autoId}>automatic publishing</label>
                  {/* a host that says what the switch does is read in both states, so nothing it said goes away when the
                      switch turns on. who gets the sessions is always the component's to say, so no host can leave it out.
                      without a host's words the whole consent sentence is the component's own. */}
                  {autoPublish.checked && !autoPublish.description ? (
                    <span className="pub-hint pub-consent">on: later pushes publish this repo's new sessions and updates to already-published sessions, redacted, without review{rulePrivate ? '. a new transcript is private to you, and an update keeps its readers.' : ", to this rule's collectives."}</span>
                  ) : (
                    <span className="pub-auto-what">{autoPublish.description ? `${autoPublish.description} ${ruleAudience}` : "publish this repo's new sessions every time you git push."}</span>
                  )}
                  {autoPublish.hint ? <span className="pub-hint">{autoPublish.hint}</span> : null}
                  {autoPublish.checked && autoPublish.settingsHref ? <a className="pub-link pub-auto-link" href={autoPublish.settingsHref}>change it in settings</a> : null}
                </div>
                <Switch id={autoId} checked={autoPublish.checked} onChange={(next) => autoPublish.onChange(next)} disabled={publishing} stateMarker />
              </div>
            </section>
          )}

          {publishing && (
            <p className="pub-line" role="status"><Loader className="pub-spin" aria-hidden="true" /><span className="pub-line-text">{running}</span></p>
          )}
          {stopped && !stoppedByPerson && (
            <div className="pub-line pub-line-alert" role="alert">
              <AlertTriangle aria-hidden="true" />
              {stoppedLine}
            </div>
          )}
        </>
      )}
      {/* a stop the person asked for is no fault. its region is in the popup while publishing, before its words
          are, since a status that arrives together with its words may not be announced. */}
      {(publishing || stoppedByPerson) && <div className={stoppedByPerson ? 'pub-line pub-line-box pub-cancelled' : 'pub-cancelled'} role="status">{stoppedByPerson ? stoppedLine : null}</div>}

      {finished && done && (
        <div className="pub-done">
          {doneReaders.length ? (
            <p className="pub-line pub-line-ok">
              <CircleCheck aria-hidden="true" />
              <span className="pub-line-text"><NameList names={doneReaders} /> can read it.</span>
            </p>
          ) : null}
          {worldReadable || !doneReaders.length ? <BeyondCollectives worldReadable={worldReadable} unknown={unknownReach} /> : null}
          {done.ownHook && (
            <div className="pub-line pub-line-alert" role="status">
              <AlertTriangle aria-hidden="true" />
              <span className="pub-line-text">
                <b>automatic publishing isn’t running yet.</b> the rule is saved, but this repository has its own {done.ownHook.hook ?? 'pre-push'} hook. nothing is published automatically until you add peasant’s lines to it.
                {done.ownHook.settingsHref ? <> <a className="pub-link pub-auto-link" href={done.ownHook.settingsHref}>see the lines in settings</a></> : null}
              </span>
            </div>
          )}
          {state === 'waits-approval' && pendingReaders.length ? (
            <p className="pub-line" role="status"><span className="pub-line-text"><NameList names={pendingReaders} /> {pendingReaders.length === 1 ? 'shows' : 'show'} it once {pendingReaders.length === 1 ? 'its owner approves' : 'their owners approve'}.</span></p>
          ) : null}
          <div className="pub-link-row">
            <a className="pub-field mono" href={done.url} title={done.url}>{done.url}</a>
            <CopyIconButton value={done.url} label="copy link" size="md" />
            <a className="btn btn-secondary" href={done.url} target="_blank" rel="noreferrer">open <ExternalLink aria-hidden="true" /></a>
          </div>
          {done.pullRequest && (
            <div className="pub-pr">
              <p className="pub-line">
                <GitPullRequest aria-hidden="true" />
                <span className="pub-line-text">
                  link it to pull request <span className="tnum pub-pr-number">#{done.pullRequest.number}</span>
                  {done.pullRequest.repository ? <> in <span className="pub-title-content">{done.pullRequest.repository}</span></> : done.pullRequest.branch ? <> for <code className="mono">{done.pullRequest.branch}</code></> : null}
                  <span className="pub-line-more">post this as a comment on the pull request, on github.</span>
                </span>
              </p>
              <div className="pub-link-row">
                <code className="pub-field mono">{ATTACH_COMMAND}</code>
                <CopyIconButton value={ATTACH_COMMAND} label="copy command" size="md" />
                {done.pullRequest.href ? <a className="btn btn-secondary" href={done.pullRequest.href} target="_blank" rel="noreferrer">open <span className="tnum">#{done.pullRequest.number}</span> <ExternalLink aria-hidden="true" /></a> : null}
              </div>
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}
