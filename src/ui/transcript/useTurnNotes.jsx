import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NoteButton, TurnNotes } from './Notes.jsx'
import { NoteReader, noteTurns } from './transcript-notes.js'
import { recordedTurnIndex } from './recorded-turn.js'
import { formatInteger } from '../format.js'

/** @typedef {import('./transcript-notes.js').NoteDraft} NoteDraft */

const draftKey = (session, draft) => JSON.stringify([session, draft.id ?? null, draft.turnIndex])
/* "only you" is where a note starts whenever the host can keep one private, whatever order it lists.
   When it can't, nothing is chosen: a note others can read is always the writer's own choice. */
const firstReader = (readers) => (!readers?.length || readers.some(({ reader }) => reader.wire === NoteReader.OnlyYou.wire) ? NoteReader.OnlyYou : null)
const IDLE = Object.freeze({ saving: false, failed: false })

/* Beside the text a row's notes take no height, so opening one never moves the transcript. A note that
   would run into the one below pushes it down instead. Under the text they are ordinary content. */
const GAP = 12
function separate(stream) {
  const blocks = [...(stream?.querySelectorAll('.txn-notes') ?? [])]
  const beside = blocks.filter((block) => block.offsetHeight === 0 && block.childElementCount > 0)
  const boxes = beside.map((block) => {
    const shift = Number.parseFloat(block.style.top) || 0
    return { top: block.getBoundingClientRect().top - shift, height: block.lastElementChild.getBoundingClientRect().bottom - block.getBoundingClientRect().top }
  })
  let end = -Infinity
  boxes.forEach((box, index) => {
    const shift = Math.max(0, Math.ceil(end + GAP - box.top))
    beside[index].style.top = shift > 0 ? `${shift}px` : ''
    end = box.top + shift + box.height
  })
  for (const block of blocks) if (!beside.includes(block)) block.style.top = ''
}

/* The notes of the transcript on screen: whether their margin is open, which one is, and the draft
   being written. The viewer places what this returns; the host's `notes` owns the data. */
export default function useTurnNotes({ notes, sessionId, complete, hidden, turns, visibleTurns, systemGroups, anchorHref, readerAnchor, scrollRef, copied, onCopy }) {
  // null until the reader decides: a transcript with notes, or with one that was not saved, opens with them beside it
  const [choice, setChoice] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [draft, setDraft] = useState(null)
  // every unsaved text, stored as it is typed, so nothing that closes an editor can drop it
  const keptRef = useRef(new Map())
  // the saves that are running or were refused, by draft. They outlive the editor that started them
  const [saves, setSaves] = useState(() => new Map())
  const sessionRef = useRef(sessionId)
  useLayoutEffect(() => { sessionRef.current = sessionId }, [sessionId])
  // set when the reader opens a note; the note then takes focus once, and never when it is only drawn again
  const arrivingRef = useRef(false)
  const [owner, setOwner] = useState(sessionId)
  if (owner !== sessionId) {
    setOwner(sessionId)
    setChoice(null)
    setOpenId(null)
    setDraft(null)
  }
  const items = notes?.items
  const unsaved = useMemo(() => {
    const writing = draft && draftKey(sessionId, draft)
    return [...saves].filter(([key, save]) => save.failed && save.session === sessionId && key !== writing).map(([, save]) => save.draft)
  }, [saves, draft, sessionId])
  const open = !!notes && !hidden && (choice ?? (items.length > 0 || unsaved.length > 0))

  /* A note sits beside the row its first turn is in. When a filter or a fold hides that turn, it
     moves to the row above, so no note disappears with the turn it was written on. */
  const newDraft = draft && !draft.id ? draft : null
  const rows = useMemo(() => {
    const placed = { notes: new Map(), unsaved: new Map(), draft: null }
    if (!open) return placed
    const shown = visibleTurns.filter((turn) => { const group = systemGroups.get(turn.index); return !group || group.owner.index === turn.index })
    const rowOf = (span) => {
      const first = noteTurns(span, turns)[0]
      return first && (shown.filter((turn) => turn.index <= first.index).pop() ?? shown[0])
    }
    for (const note of items) {
      const row = rowOf(note)
      if (row) placed.notes.set(row.index, [...(placed.notes.get(row.index) ?? []), note])
    }
    for (const failed of unsaved) {
      const row = rowOf(failed)
      if (row) placed.unsaved.set(row.index, [...(placed.unsaved.get(row.index) ?? []), failed])
    }
    placed.draft = newDraft ? rowOf(newDraft)?.index ?? null : null
    return placed
  }, [open, items, newDraft, unsaved, visibleTurns, systemGroups, turns])

  const covered = useMemo(() => {
    const spans = open ? [draft ?? items.find((note) => note.id === openId)].filter(Boolean) : []
    return new Set(spans.flatMap((span) => noteTurns(span, turns).map((turn) => turn.index)))
  }, [open, items, openId, draft, turns])

  // every render can move a row or change a note; what changes size on its own is watched
  useLayoutEffect(() => { if (open) separate(scrollRef.current) })
  useEffect(() => {
    const stream = scrollRef.current
    if (!open || !stream) return undefined
    const place = () => separate(stream)
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    observer?.observe(stream)
    for (const note of stream.querySelectorAll('.txn-note')) observer?.observe(note)
    stream.addEventListener('transitionend', place)
    return () => { observer?.disconnect(); stream.removeEventListener('transitionend', place) }
  }, [open, items, openId, draft, unsaved, scrollRef])

  // the text column narrows for the margin, so the line being read is held in place
  function show(next) {
    readerAnchor.begin()
    setChoice(next)
    readerAnchor.finish()
  }
  /** @param {string} key @param {{ session: string, draft: NoteDraft, saving: boolean, failed: boolean } | null} state */
  function mark(key, state) {
    setSaves((current) => {
      const next = new Map(current)
      if (state) next.set(key, state)
      else next.delete(key)
      return next
    })
  }
  /** The draft changed. Its text is the editor's; the transcript only draws which turns it covers. @param {NoteDraft} next */
  function type(next) {
    const key = draftKey(sessionId, next)
    if (next.text.trim()) keptRef.current.set(key, next)
    else keptRef.current.delete(key)
    if (saves.get(key)?.failed) mark(key, next.text.trim() ? { ...saves.get(key), draft: next } : null)
    setDraft((current) => (current?.endTurnIndex === next.endTurnIndex ? current : next))
  }
  const latestOf = (/** @type {NoteDraft} */ of) => keptRef.current.get(draftKey(sessionId, of)) ?? of
  /** Opens a draft, with whatever was left unsaved in it. @param {NoteDraft} next */
  function write(next) {
    arrivingRef.current = true
    setOpenId(null)
    setDraft(latestOf(next))
  }
  /** @param {string} id */
  function openNote(id) {
    arrivingRef.current = true
    setDraft(null)
    setOpenId(id)
  }
  /* What had focus is gone with the note it was in. Focus moves on only when nothing else took it. */
  function focusNext(at, noteId) {
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      const stream = scrollRef.current
      const card = [...(stream?.querySelectorAll('[data-note]') ?? [])].find((node) => node.dataset.note === noteId)
      ;(card ?? stream?.querySelector(`[data-note-turn="${at}"]`))?.focus({ preventScroll: true })
    })
  }
  function press(at) {
    const written = items.find((note) => note.turnIndex === at)
    const wasOpen = open
    if (!wasOpen) show(true)
    if (written && (!wasOpen || !notes.save)) openNote(written.id)
    else if (notes.save) write({ turnIndex: at, endTurnIndex: at, text: '', reader: firstReader(notes.readers) })
  }
  /* A save or a delete can finish after the reader has moved on. It closes only what it was about. */
  function done(finished) {
    const key = draftKey(sessionId, finished)
    setDraft((current) => (current && draftKey(sessionRef.current, current) === key ? null : current))
    if (sessionRef.current === sessionId) focusNext(finished.turnIndex, finished.id)
  }
  /** @param {NoteDraft} written */
  async function save(written) {
    const key = draftKey(sessionId, written), state = { session: sessionId, draft: written }
    mark(key, { ...state, saving: true, failed: false })
    try {
      await notes.save({ ...written, text: written.text.trim() })
    } catch {
      // the writer may have closed the note or the margin: open it, so the refusal is seen
      mark(key, { ...state, saving: false, failed: true })
      if (sessionRef.current === sessionId) show(true)
      return
    }
    keptRef.current.delete(key)
    mark(key, null)
    done(written)
  }
  function close(note) {
    setOpenId((current) => (current === note.id ? null : current))
    focusNext(note.turnIndex, note.id)
  }

  const loaded = useMemo(() => (items ? items.filter((note) => noteTurns(note, turns).length > 0).length : 0), [items, turns])
  const session = notes ? { turns, complete, notes: items, hrefOf: notes.turnHref ?? ((at) => (anchorHref ? anchorHref(at) : `#turn-${at}`)) } : null
  return {
    open,
    /** "5", or "2 of 5" while the turns of the others are not loaded. */
    count: notes ? (loaded < items.length ? `${formatInteger(loaded)} of ${formatInteger(items.length)}` : formatInteger(items.length)) : '',
    missing: notes ? items.length - loaded : 0,
    show,
    covers: (turn) => covered.has(turn.index),
    button(turn) {
      const at = notes && recordedTurnIndex(turn)
      if (at === undefined) return null
      const noted = items.some((note) => note.turnIndex === at)
      if (!noted && !notes.save) return null
      return <NoteButton turnIndex={at} noted={noted} name={turn.numberAbsent ? 'this turn' : `turn ${turn.label}`} onPress={() => press(at)} />
    },
    /* undefined without notes, so a host that has none keeps its rows as they were */
    aside(turn) {
      if (!notes) return undefined
      const here = rows.notes.get(turn.index) ?? [], failed = rows.unsaved.get(turn.index) ?? []
      const drafted = draft && (draft.id ? here.some((note) => note.id === draft.id) : rows.draft === turn.index) ? draft : null
      if (here.length === 0 && failed.length === 0 && !drafted) return null
      return (
        <TurnNotes
          items={here} notes={notes} session={session}
          openId={openId} onOpen={openNote} onClose={close} arrivingRef={arrivingRef}
          draft={drafted} latestOf={latestOf} saveState={(drafted && saves.get(draftKey(sessionId, drafted))) || IDLE} unsaved={failed}
          onEdit={write} onDraft={type} onSave={save} onDone={done}
          onCopy={onCopy} copied={copied}
        />
      )
    },
  }
}
