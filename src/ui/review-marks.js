// @ts-check
/* review-marks: what a privacy review shows inside the transcript, worked out without touching the
   transcript's own markup. Two parts: the text a redaction adds to the view model, and the places
   the marks are drawn over. */

import { ReviewCopy } from './privacy-review-words.js'
import { renderedSearchRanges } from './transcript/search-highlights.js'

/** What stands in the text after a redacted piece of it. */
const TAG = ` ${ReviewCopy.Redacted}`

/* straight after the tag these would make a Markdown link of it */
const LINK_OPENERS = new Set(['(', '[', ':'])

/**
 * Put "[redacted]" after every place `text` is in. The text itself stays, so the person still sees
 * what they redacted; the marks strike it through.
 * @param {string} source
 * @param {readonly string[]} texts - longest first.
 */
export function tagRedacted(source, texts) {
  if (!texts.some((text) => source.includes(text))) return source
  let out = ''
  let at = 0
  while (at < source.length) {
    const found = texts.find((text) => source.startsWith(text, at))
    if (found === undefined) { out += source[at]; at += 1; continue }
    at += found.length
    out += found + TAG + (LINK_OPENERS.has(source[at]) ? ' ' : '')
  }
  return out
}

/** @param {unknown} value @param {(text: string) => string} tag @returns {unknown} */
function tagDeep(value, tag) {
  if (typeof value === 'string') return tag(value)
  if (Array.isArray(value)) {
    const next = value.map((entry) => tagDeep(entry, tag))
    return next.some((entry, index) => entry !== value[index]) ? next : value
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
    const next = entries.map(([key, entry]) => /** @type {const} */ ([key, tagDeep(entry, tag)]))
    return next.some(([, entry], index) => entry !== entries[index][1]) ? Object.fromEntries(next) : value
  }
  return value
}

/** @typedef {import('./transcript/view-model.js').TurnVM} TurnVM */

/* the parts of a turn a reader sees as text; ids, names and paths keep working as they are */
const TURN_TEXT = /** @type {const} */ (['content', 'displayContent', 'thinking', 'compaction'])
const TOOL_TEXT = /** @type {const} */ (['preview', 'args', 'output', 'diff'])

/** @param {object} source @param {readonly string[]} keys @param {(text: string) => string} tag */
function tagFields(source, keys, tag) {
  const fields = /** @type {Record<string, unknown>} */ (source)
  const changed = keys.flatMap((key) => {
    const next = tagDeep(fields[key], tag)
    return next === fields[key] ? [] : [[key, next]]
  })
  return changed.length ? { ...source, ...Object.fromEntries(changed) } : source
}

/**
 * The turns with their redacted pieces tagged. A turn with none of them is returned as it is.
 * @param {ReadonlyArray<TurnVM>} turns
 * @param {readonly string[]} redacted
 * @returns {ReadonlyArray<TurnVM>}
 */
export function tagTurns(turns, redacted) {
  const texts = [...new Set(redacted)].filter(Boolean).sort((a, b) => b.length - a.length)
  if (!texts.length) return turns
  /** @param {string} text */
  const tag = (text) => tagRedacted(text, texts)
  return turns.map((turn) => {
    const next = /** @type {TurnVM} */ (tagFields(turn, TURN_TEXT, tag))
    const parts = turn.contentParts?.map((part) => ('text' in part ? /** @type {typeof part} */ (tagFields(part, ['text'], tag)) : part))
    const calls = turn.toolCalls?.map((call) => /** @type {typeof call} */ (tagFields(call, TOOL_TEXT, tag)))
    const partsChanged = parts?.some((part, index) => part !== turn.contentParts?.[index])
    const callsChanged = calls?.some((call, index) => call !== turn.toolCalls[index])
    if (next === turn && !partsChanged && !callsChanged) return turn
    return { ...next, ...(partsChanged ? { contentParts: parts } : {}), ...(callsChanged ? { toolCalls: calls } : {}) }
  })
}

/**
 * @typedef {object} MarkRange
 * @property {Range} whole
 * @property {Range} [struck] - the redacted text itself.
 * @property {Range} [tag] - the "[redacted]" after it.
 */

/**
 * Where a step's text is drawn inside one turn.
 * @param {Element} turn
 * @param {string} text
 * @param {boolean} redacted
 * @returns {MarkRange[]}
 */
export function markRanges(turn, text, redacted) {
  const exact = renderedSearchRanges(turn, text).filter((range) => range.toString() === text)
  if (!redacted) return exact.map((whole) => ({ whole }))
  return renderedSearchRanges(turn, text + TAG).flatMap((whole) => {
    const struck = exact.find((range) => range.startContainer === whole.startContainer && range.startOffset === whole.startOffset)
    if (!struck) return []
    const tag = whole.cloneRange()
    tag.setStart(struck.endContainer, struck.endOffset)
    return [{ whole, struck, tag }]
  })
}

/** @typedef {{ left: number, top: number, right: number, bottom: number }} Edges */

/**
 * A range as one box per line, joined across the pieces of text a line is made of.
 * @param {Range} range
 * @returns {Edges[]}
 */
export function lineBoxes(range) {
  /** @type {Edges[]} */
  const lines = []
  for (const rect of range.getClientRects()) {
    if (rect.width === 0 || rect.height === 0) continue
    const last = lines[lines.length - 1]
    const middle = (rect.top + rect.bottom) / 2
    if (last && middle > last.top && middle < last.bottom) {
      last.left = Math.min(last.left, rect.left)
      last.right = Math.max(last.right, rect.right)
      last.top = Math.min(last.top, rect.top)
      last.bottom = Math.max(last.bottom, rect.bottom)
    } else lines.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
  }
  return lines
}
