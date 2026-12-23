import { useEffect, useId, useRef, useState } from 'react'
import { Check, CornerDownRight, Link as LinkIcon, Lock, Minus, Pencil, Plus, ScrollText, StickyNote, Trash2, Users, X } from 'lucide-react'
import { formatDateLong } from './time.js'
import { formatInteger } from '../format.js'
import Markdown from './Markdown.jsx'
import { plainTextPreview } from './plain-text.js'
import { recordedTurnIndex } from './recorded-turn.js'
import { NoteReader, NoteTargetKind, insertLink, linkedFromHere, noteRange, noteTurns, openLink, rangeLoaded, targetsHere } from './transcript-notes.js'

/* The margin beside the turns. A note sits next to the first turn it covers; the open one shows its
   whole text, who can read it, and what links to it. */

/** @typedef {import('./transcript-notes.js').TranscriptNote} TranscriptNote */
/** @typedef {import('./transcript-notes.js').NoteDraft} NoteDraft */

/* Focus, then bring the note into the transcript's own view: the browser's scrolling would move every
   scroller around it. The note's top stays in sight. */
function reveal(note, target) {
  target?.focus({ preventScroll: true })
  const stream = note?.closest('.txn-stream')
  if (!stream) return
  const box = note.getBoundingClientRect(), view = stream.getBoundingClientRect()
  if (box.top < view.top) stream.scrollTop -= view.top - box.top + EDGE
  else if (box.bottom > view.bottom) stream.scrollTop += Math.min(box.bottom - view.bottom, box.top - view.top) + EDGE
}
/* Once, for the note the reader just opened. A note drawn again, after a search or another tab, stays where it is. */
function useArrival(arrivingRef, ref) {
  useEffect(() => {
    if (!arrivingRef.current) return
    arrivingRef.current = false
    reveal(ref.current?.closest('.txn-note'), ref.current)
  }, [arrivingRef, ref])
}
const EDGE = 8

const ONLY_YOU = Object.freeze([{ reader: NoteReader.OnlyYou }])
const TARGET_ICONS = { [NoteTargetKind.Session.wire]: ScrollText, [NoteTargetKind.Turn.wire]: CornerDownRight, [NoteTargetKind.Note.wire]: StickyNote }
const messages = ({ count, whole }) => `${formatInteger(count)} ${whole ? '' : 'loaded '}${count === 1 ? 'message' : 'messages'}`
const isReader = (a, b) => a.wire === b.wire

const ReaderIcon = ({ reader }) => (isReader(reader, NoteReader.OnlyYou) ? <Lock size={14} aria-hidden="true" /> : <Users size={14} aria-hidden="true" />)

/** One explicit choice per note. With a single choice there is nothing to pick, so it is stated. */
function ReaderChoice({ choices, value, onChange, disabled }) {
  const name = useId()
  if (choices.length === 1) return <p className="txn-note-reader"><ReaderIcon reader={value} /> {value.label}</p>
  return (
    <fieldset className="txn-note-readers" disabled={disabled}>
      <legend>who can read this note</legend>
      {choices.map(({ reader, detail }) => (
        <label key={reader.wire}>
          <input type="radio" name={name} value={reader.wire} checked={isReader(reader, value)} onChange={() => onChange(reader)} />
          <span><ReaderIcon reader={reader} /> {reader.label}{detail && <small>{detail}</small>}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** The places `[[` can link to: this session at once, the host's other sessions as they arrive. */
function useTargets(query, session, search) {
  const [far, setFar] = useState({ query: null, targets: [] })
  useEffect(() => {
    if (query === null || !search || !query.trim()) return undefined
    let current = true
    search(query).then((targets) => { if (current) setFar({ query, targets }) }, () => { if (current) setFar({ query, targets: [] }) })
    return () => { current = false }
  }, [query, search])
  if (query === null) return []
  return [...targetsHere({ query, ...session }), ...(far.query === query ? far.targets : [])]
}

/**
 * @param {object} props
 * @param {NoteDraft} props.draft
 * @param {(draft: NoteDraft) => void} props.onChange
 * @param {() => void} props.onClose
 * @param {() => void} props.onSaved
 */
function NoteEditor({ draft, arrivingRef, onChange, onClose, onSaved, notes, session, range, canGrow, canShrink, onResize }) {
  const [caret, setCaret] = useState(draft.text.length)
  const [at, setAt] = useState(0)
  const [state, setState] = useState({ saving: false, failed: false })
  const [dismissed, setDismissed] = useState(-1)
  const ref = useRef(null)
  const listId = useId()
  const open = openLink(draft.text, caret)
  const targets = useTargets(open && open.start !== dismissed ? open.query : null, session, notes.search)
  const current = Math.min(at, targets.length - 1)
  useArrival(arrivingRef, ref)

  function pick(target) {
    const next = insertLink(draft.text, caret, target)
    onChange({ ...draft, text: next.text })
    setCaret(next.caret)
    setAt(0)
    requestAnimationFrame(() => { ref.current?.focus({ preventScroll: true }); ref.current?.setSelectionRange(next.caret, next.caret) })
  }
  async function save() {
    if (!draft.text.trim() || state.saving) return
    setState({ saving: true, failed: false })
    try {
      await notes.save({ ...draft, text: draft.text.trim() })
      onSaved()
    } catch {
      setState({ saving: false, failed: true })
    }
  }
  function onKeyDown(event) {
    // a key that belongs to the word being composed is never a command
    if (event.nativeEvent.isComposing) return
    if (targets.length > 0) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
      if (step) { event.preventDefault(); setAt((current + step + targets.length) % targets.length); return }
      if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); pick(targets[current]); return }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setDismissed(open.start); return }
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); save() }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() }
  }
  return (
    <section className="txn-note is-open" aria-label={`note on ${range.label}`}>
      <header className="txn-note-head">
        <StickyNote size={14} aria-hidden="true" />
        <span className="tnum">{range.label}</span>
        <span className="txn-note-tools"><button type="button" aria-label="close" title="close" onClick={onClose}><X size={14} aria-hidden="true" /></button></span>
      </header>
      <div className="txn-note-size">
        <span className="tnum" aria-live="polite">covers {messages(range)}</span>
        <button type="button" aria-label="cover one message less" disabled={!canShrink || state.saving} onClick={() => onResize(-1)}><Minus size={14} aria-hidden="true" /></button>
        <button type="button" aria-label="cover one message more" disabled={!canGrow || state.saving} onClick={() => onResize(1)}><Plus size={14} aria-hidden="true" /></button>
      </div>
      <textarea
        ref={ref}
        aria-label="note"
        placeholder="write a note. type [[ to link."
        value={draft.text}
        rows={4}
        readOnly={state.saving}
        role={targets.length > 0 ? 'combobox' : undefined}
        aria-expanded={targets.length > 0 ? true : undefined}
        aria-controls={targets.length > 0 ? listId : undefined}
        aria-activedescendant={targets.length > 0 ? `${listId}-${current}` : undefined}
        onChange={(event) => { onChange({ ...draft, text: event.target.value }); setCaret(event.target.selectionStart); setAt(0); setDismissed(-1) }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
      />
      {targets.length > 0 && (
        <ul className="txn-note-targets" id={listId} role="listbox" aria-label="link to">
          {targets.map((target, index) => {
            const Icon = TARGET_ICONS[target.kind.wire]
            return (
              <li key={target.id} id={`${listId}-${index}`} role="option" aria-selected={index === current} onPointerDown={(event) => { event.preventDefault(); pick(target) }}>
                <Icon size={14} aria-hidden="true" />
                <span><b>{target.title}</b>{target.detail && <small>{target.detail}</small>}</span>
              </li>
            )
          })}
        </ul>
      )}
      <ReaderChoice choices={notes.readers ?? ONLY_YOU} value={draft.reader} disabled={state.saving} onChange={(reader) => onChange({ ...draft, reader })} />
      {state.failed && <p className="txn-note-failed" role="alert">could not save this note. your text is still here.</p>}
      <footer><button type="button" className="btn btn-primary btn-sm" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={state.saving || !draft.text.trim()} onClick={save}>{state.saving ? 'saving…' : 'save'}</button></footer>
    </section>
  )
}

function OpenNote({ note, arrivingRef, range, notes, session, copied, onCopy, onEdit, onClose }) {
  const [removing, setRemoving] = useState({ asked: false, busy: false, failed: false })
  const closeRef = useRef(null)
  useArrival(arrivingRef, closeRef)
  const from = [...linkedFromHere(note, session), ...(notes.linkedFrom?.[note.id] ?? [])]
  async function remove() {
    setRemoving({ asked: true, busy: true, failed: false })
    try { await notes.remove(note.id); onClose() } catch { setRemoving({ asked: true, busy: false, failed: true }) }
  }
  return (
    <section className="txn-note is-open" aria-label={`note on ${range.label}`} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <header className="txn-note-head">
        <StickyNote size={14} aria-hidden="true" />
        <span className="tnum">{range.label}</span>
        <span className="txn-note-tools">
          {note.mine && notes.save && <button type="button" aria-label="edit note" title="edit" onClick={onEdit}><Pencil size={14} aria-hidden="true" /></button>}
          {onCopy && <button type="button" aria-label="copy link to note" title="copy link" onClick={onCopy}>{copied ? <Check size={14} aria-hidden="true" /> : <LinkIcon size={14} aria-hidden="true" />}</button>}
          {note.mine && notes.remove && <button type="button" aria-label="delete note" title="delete" onClick={() => setRemoving({ asked: true, busy: false, failed: false })}><Trash2 size={14} aria-hidden="true" /></button>}
          <button type="button" aria-label="close" title="close" ref={closeRef} onClick={onClose}><X size={14} aria-hidden="true" /></button>
        </span>
      </header>
      {removing.asked && (
        <div className="txn-note-remove" role="alert">
          <p>{removing.failed ? 'could not delete this note.' : 'delete this note?'}</p>
          <button type="button" className="btn btn-danger btn-sm" disabled={removing.busy} onClick={remove}>{removing.failed ? 'try again' : 'delete'}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={removing.busy} onClick={() => setRemoving({ asked: false, busy: false, failed: false })}>don’t delete</button>
        </div>
      )}
      <p className="txn-note-reader"><ReaderIcon reader={note.reader} /> <span>{[note.author, note.reader.label].filter(Boolean).join(', ')}</span></p>
      {note.createdAt && <time className="txn-note-time tnum" dateTime={note.createdAt}>{formatDateLong(note.createdAt)}</time>}
      <div className="txn-note-text"><Markdown text={note.text} /></div>
      {from.length > 0 && (
        <div className="txn-note-from">
          <p>linked from {from.length.toLocaleString()}</p>
          <ul>{from.map((target) => {
            const Icon = TARGET_ICONS[target.kind.wire]
            return <li key={target.id}><Icon size={14} aria-hidden="true" /><a href={target.href}>{target.title}</a>{target.detail && <small>{target.detail}</small>}</li>
          })}</ul>
        </div>
      )}
    </section>
  )
}

/**
 * The notes that sit beside one row of the transcript.
 * @param {object} props
 * @param {TranscriptNote[]} props.items
 * @param {import('./transcript-notes.js').TranscriptNotes} props.notes
 * @param {{ turns: import('./view-model.js').TurnVM[], complete: boolean, notes: TranscriptNote[], hrefOf: (turnIndex: number) => string }} props.session
 * @param {string | null} props.openId
 * @param {(id: string) => void} props.onOpen
 * @param {(note: TranscriptNote) => void} props.onClose  the open note was closed or deleted
 * @param {React.RefObject<boolean>} props.arrivingRef  true until the note the reader just opened has taken focus
 * @param {NoteDraft | null} props.draft        the draft that starts here
 * @param {(draft: NoteDraft) => void} props.onEdit   opens a saved note as a draft
 * @param {(draft: NoteDraft) => void} props.onDraft  the draft changed
 * @param {(saved: boolean, draft: NoteDraft) => void} props.onDone  this draft was saved, or its editor was closed
 * @param {(turnIndex: number) => void} [props.onCopy]
 * @param {number | null} [props.copied]        the turn whose link was just copied
 */
export function TurnNotes({ items, notes, session, openId, onOpen, onClose, arrivingRef, draft, onEdit, onDraft, onDone, onCopy, copied }) {
  const rangeOf = (span) => {
    const covered = noteTurns(span, session.turns), whole = session.complete || rangeLoaded(span, session.turns)
    // a range that goes on past the loaded turns names only where it starts
    const goesOn = !whole && covered.every((turn) => (recordedTurnIndex(turn) ?? 0) < span.endTurnIndex)
    const label = noteRange(goesOn ? covered.slice(0, 1) : covered)
    return { label: label ? `${goesOn ? 'from ' : ''}${label}` : 'this turn', count: covered.length, whole }
  }
  // a range ends on a turn that has an address, so it can be stored and found again
  const ends = draft ? noteTurns({ turnIndex: draft.turnIndex, endTurnIndex: Infinity }, session.turns).map(recordedTurnIndex) : []
  const end = draft ? ends.indexOf(draft.endTurnIndex) : -1
  return (
    <div className="txn-notes">
      {items.map((note) => {
        if (draft?.id === note.id) return null
        const range = rangeOf(note)
        if (note.id === openId) return <OpenNote key={note.id} note={note} arrivingRef={arrivingRef} range={range} notes={notes} session={session} copied={copied === note.turnIndex} onCopy={onCopy && (() => onCopy(note.turnIndex))} onEdit={() => onEdit({ id: note.id, turnIndex: note.turnIndex, endTurnIndex: note.endTurnIndex, text: note.text, reader: note.reader })} onClose={() => onClose(note)} />
        return (
          <button key={note.id} type="button" className="txn-note" data-note={note.id} aria-expanded="false" onClick={() => onOpen(note.id)}>
            <span className="txn-note-where tnum">{range.label}, {messages(range)} <span className="txn-note-who" title={note.reader.label}><ReaderIcon reader={note.reader} /></span></span>
            <span className="txn-note-peek">{plainTextPreview(note.text)}</span>
          </button>
        )
      })}
      {draft && (
        <NoteEditor
          key={draft.id ?? `new-${draft.turnIndex}`} draft={draft} arrivingRef={arrivingRef} range={rangeOf(draft)} notes={notes} session={session}
          canGrow={end >= 0 && end < ends.length - 1} canShrink={end > 0}
          onResize={(step) => onDraft({ ...draft, endTurnIndex: ends[end + step] })}
          onChange={onDraft} onClose={() => onDone(false, draft)} onSaved={() => onDone(true, draft)}
        />
      )}
    </div>
  )
}

/** The control in a turn's head: it opens the turn's notes, or starts one. */
export function NoteButton({ turnIndex, name, noted, onPress }) {
  return (
    <button type="button" className="txn-anchor txn-note-add" data-note-turn={turnIndex} data-noted={noted || undefined} aria-label={noted ? `notes on ${name}` : `add a note to ${name}`} title={noted ? 'notes on this turn' : 'add a note'} onClick={onPress}>
      <StickyNote size={14} aria-hidden="true" />
    </button>
  )
}
