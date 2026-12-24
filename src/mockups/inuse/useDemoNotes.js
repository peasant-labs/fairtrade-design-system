import { useCallback, useMemo, useState } from 'react'
import { NoteReader, NoteTargetKind } from '../../ui/transcript/transcript-notes.js'
import { longSessionNotes } from './longSession.js'

const OTHER_SESSIONS = [
  { id: 'other-rest', kind: NoteTargetKind.Session, title: 'Building a REST API', linkText: 'Building a REST API', detail: 'orders-service, nov 21', href: '#other-rest' },
  { id: 'other-queries', kind: NoteTargetKind.Note, title: 'One IN query per page instead of one per row', linkText: 'One IN query per page instead of one per row', detail: 'on Optimizing query count, #12', href: '#other-queries' },
]
const READERS = [{ reader: NoteReader.OnlyYou, detail: 'it stays on this computer' }, { reader: NoteReader.Readers, detail: 'today: Acme Platform' }]
const LINKED_FROM = { 'note-root-cause': [{ id: 'other-checklist', kind: NoteTargetKind.Note, title: 'Checklist for any paginated read', detail: 'Building a REST API, #52', href: '#other-checklist' }] }

const REFUSAL_MS = 3000

/** Notes held in the page, so the demo can write, change and delete them. With `refuses`, a save takes a moment and fails. */
export function useDemoNotes(enabled, refuses = false) {
  const [items, setItems] = useState(longSessionNotes)
  const save = useCallback(async (draft) => {
    if (refuses) { await new Promise((done) => { setTimeout(done, REFUSAL_MS) }); throw new Error('the demo refuses this note') }
    setItems((notes) => {
      const note = { ...draft, id: draft.id ?? `note-${notes.length}-${draft.turnIndex}`, mine: true, createdAt: '2026-12-08T10:30:00Z' }
      return draft.id ? notes.map((entry) => (entry.id === draft.id ? note : entry)) : [...notes, note]
    })
  }, [refuses])
  const remove = useCallback(async (id) => setItems((notes) => notes.filter((note) => note.id !== id)), [])
  const search = useCallback(async (query) => OTHER_SESSIONS.filter((target) => target.title.toLowerCase().includes(query.trim().toLowerCase())), [])
  return useMemo(() => (enabled ? { items, readers: READERS, save, remove, search, linkedFrom: LINKED_FROM } : undefined), [enabled, items, save, remove, search])
}
