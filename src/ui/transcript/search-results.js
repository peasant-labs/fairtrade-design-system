// @ts-check
/* Search inside one transcript: every match, the kind of part it sits in, and the list a reader
   scans. Pure; the viewer owns the query, the current match and the scrolling. */

import { Role } from '@peasant-labs/schema'
import { closed } from '../closed-value.js'
import { plainTextPreview } from './plain-text.js'
import { searchExpression } from './search-highlights.js'
import { callFailed } from './work-summary.js'

/** @typedef {import('./view-model.js').TurnVM} TurnVM */
/** @typedef {import('./view-model.js').ToolCallVM} ToolCallVM */

const SearchKindValues = Object.freeze({
  All: closed('all', 'all', { within: '' }),
  Prompts: closed('in-prompts', 'prompts', { within: 'in prompts' }),
  Replies: closed('replies', 'replies', { within: 'in replies' }),
  Tools: closed('tools', 'tools', { within: 'in tools' }),
  Thinking: closed('thinking', 'thinking', { within: 'in thinking' }),
  Errors: closed('errors', 'errors', { within: 'in failed calls' }),
})

/**
 * The part of a transcript a search is narrowed to. `errors` overlaps the others: it is the
 * matches inside a failed call.
 * @typedef {(typeof SearchKindValues)[keyof typeof SearchKindValues]} SearchKind
 */
export const SearchKind = SearchKindValues

/** Every kind, in the order the row shows them. */
export const SEARCH_KINDS = Object.freeze([
  SearchKind.All,
  SearchKind.Prompts,
  SearchKind.Replies,
  SearchKind.Tools,
  SearchKind.Thinking,
  SearchKind.Errors,
])

/** The parts of a turn a match can name besides a tool call's own id. */
export const BODY_PART = 'body'
export const THINKING_PART = 'thinking'

/**
 * @typedef {object} SearchMatch
 * @property {number} turn
 * @property {string} where         `body`, `thinking`, or the call it is in
 * @property {number} occurrence    its place among the matches of that part
 * @property {boolean} sourceOnly   recorded, but not in what the part renders
 * @property {boolean} hiddenSystem in a system entry the filters hide
 * @property {SearchKind | null} kind  null for a system entry, which only `all` counts
 * @property {boolean} failed
 */

/** @param {ToolCallVM} call */
const callText = (call) => {
  const output = typeof call.output === 'string' ? call.output : call.output != null ? JSON.stringify(call.output) : ''
  return [call.preview, output].filter(Boolean).join(' ')
}
/** A call without an id is named by its place in the turn. @param {ToolCallVM & { sourceIndex?: number }} call */
const callPart = (call) => call.id || (call.sourceIndex != null ? `source:${call.sourceIndex}` : '')

/**
 * The searchable parts of a turn, in reading order.
 * @param {TurnVM} turn
 * @returns {{ where: string, text: string, kind: SearchKind | null, failed: boolean }[]}
 */
function turnParts(turn) {
  const system = turn.role === Role.System
  const prose = system ? null : turn.role === Role.User ? SearchKind.Prompts : SearchKind.Replies
  /** @type {{ where: string, text: string, kind: SearchKind | null, failed: boolean }[]} */
  const parts = [
    { where: BODY_PART, text: turn.displayContent ?? turn.content ?? '', kind: prose, failed: false },
    { where: THINKING_PART, text: turn.thinking?.text ?? '', kind: system ? null : SearchKind.Thinking, failed: false },
  ]
  for (const call of turn.toolCalls ?? []) {
    const where = callPart(call)
    if (where) parts.push({ where, text: callText(call), kind: system ? null : SearchKind.Tools, failed: callFailed(call) })
  }
  return parts
}

/**
 * Every match, in reading order. `measured` holds the number of matches a part really rendered,
 * once a reader has opened it; the rest of that part's matches are then source only.
 * @param {{ query: string, turns: TurnVM[], hiddenTurns?: TurnVM[], measured?: Record<string, number> }} input
 * @returns {SearchMatch[]}
 */
export function searchMatches({ query, turns, hiddenTurns = [], measured = {} }) {
  if (!query.trim()) return []
  const needle = searchExpression(query)
  /** @type {SearchMatch[]} */
  const found = []
  const append = (/** @type {TurnVM} */ turn, /** @type {boolean} */ hiddenSystem) => {
    for (const part of turnParts(turn)) {
      const recorded = [...part.text.matchAll(needle)].length
      if (!recorded) continue
      const rendered = measured[`${turn.index}:${part.where}`] ?? recorded
      const push = (/** @type {number} */ occurrence, /** @type {boolean} */ sourceOnly) => found.push({ turn: turn.index, where: part.where, occurrence, sourceOnly, hiddenSystem, kind: part.kind, failed: part.failed })
      for (let occurrence = 0; occurrence < rendered; occurrence++) push(occurrence, false)
      for (let occurrence = 0; occurrence < recorded - rendered; occurrence++) push(occurrence, true)
    }
  }
  for (const turn of turns) append(turn, false)
  // A match the system category hides can still be reached: the viewer reveals that one turn.
  for (const turn of hiddenTurns) append(turn, true)
  return found
}

/** @param {SearchMatch} match @param {SearchKind} kind */
const isKind = (match, kind) => kind === SearchKind.All || (kind === SearchKind.Errors ? match.failed : match.kind === kind)

/** @param {SearchMatch[]} matches @param {SearchKind} kind */
export const matchesOfKind = (matches, kind) => (kind === SearchKind.All ? matches : matches.filter((match) => isKind(match, kind)))

/** @param {SearchMatch[]} matches @returns {Map<SearchKind, number>} */
export const matchCounts = (matches) => new Map(SEARCH_KINDS.map((kind) => [kind, matchesOfKind(matches, kind).length]))

/** @typedef {{ text: string, hit: boolean }} SnippetPart */

/* the words kept before the first match, and the whole snippet's length, in characters */
const LEAD = 48
const SNIPPET = 200
/* the recorded text cleaned on each side of a match: room for the snippet and the markup around it */
const AROUND = 1000
/* a match inside dropped markup is passed over for one a reader can see, this many times */
const TRIES = 20

/** Moves a cut off the middle of a character stored as two units. @param {string} text @param {number} at */
const wholeCharacter = (text, at) => (/^[\uDC00-\uDFFF]/.test(text.slice(at, at + 1)) ? at + 1 : at)

/** The recorded text around a match, with the match in it. A tool's output can be megabytes long, so
    it is never cleaned whole for one row. @param {string} source @param {{ index: number, 0: string }} match */
function around(source, match) {
  const from = wholeCharacter(source, Math.max(0, match.index - AROUND))
  const to = wholeCharacter(source, Math.min(source.length, match.index + match[0].length + AROUND))
  return { text: source.slice(from, to), before: /\S/.test(source.slice(0, from)), after: /\S/.test(source.slice(to)) }
}

/**
 * The readable text around the first match a reader can see. A match that is only inside dropped
 * markup (a link's address) is still found in the recorded text.
 * @param {string} source
 * @param {RegExp} needle
 */
function readableAround(source, needle) {
  let first = null, tries = 0
  for (const match of source.matchAll(needle)) {
    const piece = around(source, match)
    const text = plainTextPreview(piece.text)
    if (text.search(needle) >= 0) return { ...piece, text }
    first ??= piece
    if (++tries === TRIES) break
  }
  first ??= around(source, { index: 0, 0: '' })
  return { ...first, text: first.text.replace(/\s+/g, ' ').trim() }
}

/**
 * The words around the first match, cut at word edges, with every match marked.
 * @param {string} source
 * @param {string} query
 * @returns {SnippetPart[]}
 */
export function searchSnippet(source, query) {
  const needle = searchExpression(query)
  const { text, before, after } = readableAround(source, needle)
  const at = Math.max(0, text.search(needle))
  const space = at > LEAD ? text.indexOf(' ', at - LEAD) : -1
  /* text without spaces (Chinese, minified code) is cut by length, never down to the bare match */
  const start = space >= 0 && space < at ? space + 1 : wholeCharacter(text, Math.max(0, at - LEAD))
  let end = Math.min(text.length, start + SNIPPET)
  if (end < text.length) {
    const edge = text.lastIndexOf(' ', end)
    end = edge > at + query.length ? edge : wholeCharacter(text, Math.max(end, at + query.length))
  }
  const shown = text.slice(start, end)
  /** @type {SnippetPart[]} */
  const parts = []
  let from = 0
  for (const match of shown.matchAll(needle)) {
    if (match.index > from) parts.push({ text: shown.slice(from, match.index), hit: false })
    parts.push({ text: match[0], hit: true })
    from = match.index + match[0].length
  }
  if (from < shown.length) parts.push({ text: shown.slice(from), hit: false })
  if (start > 0 || before) parts.unshift({ text: '…', hit: false })
  if (end < text.length || after) parts.push({ text: '…', hit: false })
  return parts
}

/**
 * One row of the results: a part of a turn with its matches.
 * @typedef {object} SearchResult
 * @property {string} key
 * @property {TurnVM} turn
 * @property {ToolCallVM | null} call
 * @property {string} where
 * @property {number} first   the place of its first match in `matches`
 * @property {number} count
 * @property {string} source  the recorded text of the part, for `searchSnippet`
 */

/**
 * The matches as the rows a reader scans, one per part of a turn, in the order of `matches`.
 * @param {SearchMatch[]} matches
 * @param {TurnVM[]} turns  every turn the matches name
 * @returns {SearchResult[]}
 */
export function searchResults(matches, turns) {
  const byIndex = new Map(turns.map((turn) => [turn.index, turn]))
  /** @type {SearchResult[]} */
  const results = []
  matches.forEach((match, index) => {
    const key = `${match.turn}:${match.where}`
    const last = results[results.length - 1]
    if (last?.key === key) { last.count += 1; return }
    const turn = byIndex.get(match.turn)
    if (!turn) return
    const call = turn.toolCalls?.find((entry) => callPart(entry) === match.where) ?? null
    const source = turnParts(turn).find((part) => part.where === match.where)?.text ?? ''
    results.push({ key, turn, call, where: match.where, first: index, count: 1, source })
  })
  return results
}
