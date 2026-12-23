import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NoteButton, TurnNotes } from './Notes.jsx'
import { NoteReader, noteTurns } from './notes.js'
import { recordedTurnIndex } from './recorded-turn.js'

/** @typedef {import('./notes.js').NoteDraft} NoteDraft */

const draftKey = (draft) => draft.id ?? `new-${draft.turnIndex}`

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
export default function useTurnNotes({ notes, hidden, turns, visibleTurns, systemGroups, anchorHref, readerAnchor, scrollRef, copied, onCopy }) {
  // null until the reader decides: a transcript with notes opens with them beside it
  const [choice, setChoice] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [draft, setDraft] = useState(null)
  const keptRef = useRef(new Map())
  const items = notes?.items
  const open = !!notes && !hidden && (choice ?? items.length > 0)

  /* A note sits beside the row its first turn is in. When a filter or a fold hides that turn, it
     moves to the row above, so no note disappears with the turn it was written on. */
  const newDraft = draft && !draft.id ? draft : null
  const rows = useMemo(() => {
    const placed = { notes: new Map(), draft: null }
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
    placed.draft = newDraft ? rowOf(newDraft)?.index ?? null : null
    return placed
  }, [open, items, newDraft, visibleTurns, systemGroups, turns])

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
  }, [open, items, openId, draft, scrollRef])

  // the text column narrows for the margin, so the line being read is held in place
  function show(next) {
    readerAnchor.begin()
    setChoice(next)
    readerAnchor.finish()
  }
  function keep(current) {
    if (!current) return
    if (current.text.trim()) keptRef.current.set(draftKey(current), current)
    else keptRef.current.delete(draftKey(current))
  }
  /** Opens a draft, with whatever was left unsaved in it. @param {NoteDraft} next */
  function write(next) {
    keep(draft)
    setOpenId(null)
    setDraft(keptRef.current.get(draftKey(next)) ?? next)
  }
  function press(at) {
    const written = items.find((note) => note.turnIndex === at)
    const wasOpen = open
    if (!wasOpen) show(true)
    if (written && (!wasOpen || !notes.save)) { keep(draft); setDraft(null); setOpenId(written.id) }
    else if (notes.save) write({ turnIndex: at, endTurnIndex: at, text: '', reader: notes.readers?.[0]?.reader ?? NoteReader.OnlyYou })
  }
  function done(saved) {
    if (saved) keptRef.current.delete(draftKey(draft))
    else keep(draft)
    const at = draft.turnIndex
    setDraft(null)
    requestAnimationFrame(() => scrollRef.current?.querySelector(`[data-note-turn="${at}"]`)?.focus({ preventScroll: true }))
  }

  const session = notes ? { turns, notes: items, hrefOf: (at) => (anchorHref ? anchorHref(at) : `#turn-${at}`) } : null
  return {
    open,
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
      const here = rows.notes.get(turn.index) ?? []
      const drafted = draft && (draft.id ? here.some((note) => note.id === draft.id) : rows.draft === turn.index) ? draft : null
      if (here.length === 0 && !drafted) return null
      return (
        <TurnNotes
          items={here} notes={notes} session={session}
          openId={openId} onOpen={(id) => { keep(draft); setDraft(null); setOpenId(id) }}
          draft={drafted} onEdit={write} onDraft={setDraft} onDone={done}
          onCopy={onCopy} copied={copied}
        />
      )
    },
  }
}
