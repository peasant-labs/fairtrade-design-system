// @ts-check
/* Notes beside a transcript. A note is the free-text turn annotation both backends already store,
   on one turn or a run of them. The host owns reading and saving; this file owns what a note is,
   which turns it covers, and what its text links to. */

import { closed } from '../closed-value.js'
import { recordedTurnIndex } from './recorded-turn.js'
import { plainTextPreview } from './plain-text.js'

/** @typedef {import('./view-model.js').TurnVM} TurnVM */

const NoteReaderValues = Object.freeze({
  OnlyYou: closed('only-you', 'only you'),
  Readers: closed('readers', 'everyone who can read this transcript'),
})

/**
 * Who can read a note. `OnlyYou` means it never leaves the computer it was written on.
 * @typedef {(typeof NoteReaderValues)[keyof typeof NoteReaderValues]} NoteReader
 */
export const NoteReader = NoteReaderValues

const NoteTargetKindValues = Object.freeze({
  Session: closed('session', 'session'),
  Turn: closed('turn', 'turn'),
  Note: closed('note', 'note'),
})
/** What a link in a note goes to. @typedef {(typeof NoteTargetKindValues)[keyof typeof NoteTargetKindValues]} NoteTargetKind */
export const NoteTargetKind = NoteTargetKindValues

/** The annotation type both backends seed for free text on a turn. */
export const NOTE_TYPE_ID = 'user.custom_label'

/**
 * @typedef {object} TranscriptNote
 * @property {string} id
 * @property {number} turnIndex        the recorded index of the first turn it covers, as in `savedLabels`
 * @property {number} endTurnIndex     the recorded index of the last one; equal to `turnIndex` for one turn
 * @property {string} text             markdown
 * @property {NoteReader} reader
 * @property {boolean} mine            the person looking wrote it, so they can change it
 * @property {string} [author]         who wrote it, when it was someone else
 * @property {string} [createdAt]      ISO time
 */

/**
 * A note on its way to the host. No `id` is a new note.
 * @typedef {object} NoteDraft
 * @property {string} [id]
 * @property {number} turnIndex
 * @property {number} endTurnIndex
 * @property {string} text
 * @property {NoteReader} reader
 */

/**
 * Something a note can link to, or that links to a note.
 * @typedef {object} NoteTarget
 * @property {string} id
 * @property {NoteTargetKind} kind
 * @property {string} title             what the writer sees while choosing it
 * @property {string} [linkText]        the words the link then shows, to everyone who can read the note. Give the title here only when all of them may read what it goes to; without it the link says only what kind of thing that is
 * @property {string} [detail]
 * @property {string} href
 */

/**
 * The host's notes for one transcript. Leave `save` out for a reader who cannot write: the notes
 * then show with no control to change them.
 * @typedef {object} TranscriptNotes
 * @property {TranscriptNote[]} items
 * @property {{ reader: NoteReader, detail?: string }[]} [readers]  the choices a new note has; only-you alone when left out. A new note starts as only-you when that is one of them; otherwise nothing is chosen, and it cannot be saved until its writer chooses
 * @property {(draft: NoteDraft) => Promise<unknown>} [save]
 * @property {(id: string) => Promise<unknown>} [remove]
 * @property {(query: string) => Promise<NoteTarget[]>} [search]    other sessions and their notes, for `[[`; this session's turns and notes are always offered
 * @property {(turnIndex: number) => string} [turnHref]             the lasting address of a turn, which a link in a note keeps. The transcript's own turn links when left out; give it when those also carry the state of the page
 * @property {Record<string, NoteTarget[]>} [linkedFrom]            note id to the places outside this session that link to it
 */

/**
 * The notes in a list of annotations. Who can read them is a fact of where the list was read from,
 * so the caller states it. An annotation's range ends before `targetEntryEndIndex`; a note names the
 * last turn it covers, so a host that saves one sends `endTurnIndex + 1`.
 * @param {readonly import('@peasant-labs/schema').AnnotationSummary[] | null | undefined} annotations
 * @param {{ reader: NoteReader, mine: (annotation: import('@peasant-labs/schema').AnnotationSummary) => boolean }} source
 * @returns {TranscriptNote[]}
 */
export function notesFromAnnotations(annotations, { reader, mine }) {
  /** @type {TranscriptNote[]} */
  const notes = []
  for (const entry of annotations ?? []) {
    if (entry.typeId !== NOTE_TYPE_ID || entry.targetEntryIndex == null || entry.supersededBy) continue
    const own = mine(entry), created = Number(entry.createdAt), start = entry.targetEntryIndex
    notes.push({
      id: entry.id,
      turnIndex: start,
      endTurnIndex: Math.max(start, (entry.targetEntryEndIndex ?? start + 1) - 1),
      text: entry.value,
      reader,
      mine: own,
      ...(!own && entry.annotatorName ? { author: entry.annotatorName } : {}),
      ...(created > 0 ? { createdAt: new Date(created).toISOString() } : {}),
    })
  }
  return notes
}

/** The turns a note covers, in order. @param {{ turnIndex: number, endTurnIndex: number }} note @param {TurnVM[]} turns */
export const noteTurns = (note, turns) => turns.filter((turn) => {
  const at = recordedTurnIndex(turn)
  return at !== undefined && at >= note.turnIndex && at <= note.endTurnIndex
})

/**
 * Whether every turn of a note is in hand. A long session is loaded in pieces, so a note can start
 * in one that is loaded and end in one that is not.
 * @param {{ turnIndex: number, endTurnIndex: number }} note @param {TurnVM[]} turns
 */
export function rangeLoaded(note, turns) {
  const covered = noteTurns(note, turns), first = covered[0], last = covered[covered.length - 1]
  if (!first || !turns.some((turn) => (recordedTurnIndex(turn) ?? -1) >= note.endTurnIndex)) return false
  return first.position === undefined || last.position === undefined || last.position - first.position + 1 === covered.length
}

/** "#18a", or "#18a–18b" for a run. @param {TurnVM[]} covered */
export function noteRange(covered) {
  const labels = covered.filter((turn) => !turn.numberAbsent).map((turn) => turn.label)
  if (labels.length === 0) return ''
  return labels.length === 1 ? `#${labels[0]}` : `#${labels[0]}–${labels[labels.length - 1]}`
}

/** The addresses a note's text links to. @param {string} text */
export const noteLinks = (text) => [...text.matchAll(/\]\(\s*<?([^\s)>]+)/g)].map((match) => match[1])

/** The unfinished `[[` just before the caret, or null. @param {string} text @param {number} caret */
export function openLink(text, caret) {
  const start = text.lastIndexOf('[[', caret - 1)
  if (start < 0) return null
  const query = text.slice(start + 2, caret)
  return /[\]\n]/.test(query) ? null : { start, query }
}

/** Replaces the open `[[…` with a link. The target's own title stays out of the text. @param {string} text @param {number} caret @param {NoteTarget} target */
export function insertLink(text, caret, target) {
  const open = openLink(text, caret)
  if (!open) return { text, caret }
  const link = `[${(target.linkText || target.kind.label).replace(/[[\]\\]/g, '\\$&')}](<${target.href.replace(/[<>\n]/g, encodeURIComponent)}>)`
  return { text: text.slice(0, open.start) + link + text.slice(caret), caret: open.start + link.length }
}

const TARGET_LIMIT = 6
/**
 * The turns and notes of this session that a link can go to.
 * @param {{ query: string, turns: TurnVM[], notes: TranscriptNote[], hrefOf: (turnIndex: number) => string }} input
 * @returns {NoteTarget[]}
 */
export function targetsHere({ query, turns, notes, hrefOf }) {
  const wanted = query.trim().toLowerCase().replace(/^#/, '')
  /** @type {NoteTarget[]} */
  const found = []
  for (const note of notes) {
    const text = plainTextPreview(note.text)
    if (!wanted || !text.toLowerCase().includes(wanted)) continue
    const title = text.slice(0, 80), range = noteRange(noteTurns(note, turns))
    // the note being written can be shared later, so a private one is only ever named by its turns
    found.push({ id: `note-${note.id}`, kind: NoteTargetKind.Note, title, linkText: note.reader.wire === NoteReader.Readers.wire ? title : range, detail: range, href: hrefOf(note.turnIndex) })
  }
  for (const turn of turns) {
    const at = recordedTurnIndex(turn), text = plainTextPreview(turn.displayContent ?? turn.content)
    if (at === undefined || turn.numberAbsent || !text) continue
    if (turn.label.toLowerCase().startsWith(wanted) || (wanted.length > 1 && text.toLowerCase().includes(wanted))) found.push({ id: `turn-${turn.index}`, kind: NoteTargetKind.Turn, title: `#${turn.label}`, linkText: `#${turn.label}`, detail: text.slice(0, 120), href: hrefOf(at) })
  }
  return found.slice(0, TARGET_LIMIT)
}

/**
 * The other notes of this session that link to a turn this note covers.
 * @param {TranscriptNote} note
 * @param {{ turns: TurnVM[], notes: TranscriptNote[], hrefOf: (turnIndex: number) => string }} session
 * @returns {NoteTarget[]}
 */
export function linkedFromHere(note, { turns, notes, hrefOf }) {
  const addresses = new Set(noteTurns(note, turns).map((turn) => hrefOf(/** @type {number} */ (recordedTurnIndex(turn)))))
  return notes
    .filter((other) => other.id !== note.id && noteLinks(other.text).some((href) => addresses.has(href)))
    .map((other) => ({ id: other.id, kind: NoteTargetKind.Note, title: plainTextPreview(other.text), detail: noteRange(noteTurns(other, turns)), href: hrefOf(other.turnIndex) }))
}
