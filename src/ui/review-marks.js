// @ts-check
/* review-marks: what a privacy review shows inside the transcript, worked out without touching the
   transcript's own markup. Two parts: the text a redaction adds to the view model, and the places
   the marks are drawn over. */

import { ReviewCopy } from './privacy-review-words.js'
import { renderedSearchRanges } from './transcript/search-highlights.js'

/** What stands in the text after a redacted piece of it. */
const TAG = ` ${ReviewCopy.Redacted}`

/* how much of the text around a place is read to tell it from the others */
const AROUND = 120
const COMPARED = 24

/* the words around a place as they are both recorded and drawn: no tags, no Markdown emphasis, single spaces */
/** @param {string} text */
const plain = (text) => text.split(TAG).join('').replace(/[*_`]/g, '').replace(/\s+/g, ' ')

/** @typedef {import('./privacy-review.js').ReviewSpot} ReviewSpot */

/**
 * Tells which of a text's places an occurrence is, by the words around it. Places with the same words
 * around them are told apart by their order. Ask in the order the text stands there.
 * @template {{ before?: string, after?: string }} Spot
 * @param {ReadonlyArray<Spot>} spots
 * @returns {(before: string, after: string) => Spot | undefined}
 */
export function spotFinder(spots) {
  const known = spots.map((spot) => ({ spot, before: plain(spot.before ?? '').slice(-COMPARED), after: plain(spot.after ?? '').slice(0, COMPARED) }))
  /** @type {Map<string, number>} */
  const seen = new Map()
  return (before, after) => {
    const [left, right] = [plain(before), plain(after)]
    // the shorter of the two decides: a recorded place or a drawn line may stop early
    const matching = known.flatMap((entry, index) => ((left.endsWith(entry.before) || entry.before.endsWith(left)) && (right.startsWith(entry.after) || entry.after.startsWith(right)) ? [index] : []))
    if (!matching.length) return undefined
    const key = matching.join()
    const nth = seen.get(key) ?? 0
    seen.set(key, nth + 1)
    return known[matching[Math.min(nth, matching.length - 1)]].spot
  }
}

/* straight after the tag these would make a Markdown link of it */
const LINK_OPENERS = new Set(['(', '[', ':'])

/**
 * Put "[redacted]" after every place `text` is in. The text itself stays, so the person still sees
 * what they redacted; the marks strike it through.
 * @param {string} source
 * @param {readonly string[]} texts - longest first.
 * @param {(text: string, before: string, after: string) => boolean} [leftIn] - whether a text is left in at the place between these words.
 */
export function tagRedacted(source, texts, leftIn) {
  if (!texts.some((text) => source.includes(text))) return source
  let out = ''
  let at = 0
  while (at < source.length) {
    const found = texts.find((text) => source.startsWith(text, at))
    if (found === undefined) { out += source[at]; at += 1; continue }
    const before = source.slice(Math.max(0, at - AROUND), at)
    at += found.length
    out += leftIn?.(found, before, source.slice(at, at + AROUND)) ? found : found + TAG + (LINK_OPENERS.has(source[at]) ? ' ' : '')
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
 * @param {ReadonlyArray<{ text: string, places: ReadonlyArray<ReviewSpot>, leftIn: readonly string[] }>} [chosen] - the texts redacted only in some of their places. A place that cannot be told for sure shows as redacted.
 * @returns {ReadonlyArray<TurnVM>}
 */
export function tagTurns(turns, redacted, chosen = []) {
  const texts = [...new Set(redacted)].filter(Boolean).sort((a, b) => b.length - a.length)
  if (!texts.length) return turns
  /** @param {number} turnIndex @param {string} [toolId] @returns {(text: string) => string} */
  const tagIn = (turnIndex, toolId) => {
    const kept = new Map(chosen.flatMap(({ text, places, leftIn }) => {
      const here = places.filter(({ at }) => at.turnIndex === turnIndex && at.toolId === toolId)
      return here.length ? [[text, { find: spotFinder(here), left: new Set(leftIn), all: here.every(({ id }) => leftIn.includes(id)) }]] : []
    }))
    return (source) => tagRedacted(source, texts, (text, before, after) => {
      const known = kept.get(text)
      if (!known) return false
      const spot = known.find(before, after)
      return spot ? known.left.has(spot.id) : known.all
    })
  }
  return turns.map((turn) => {
    const tag = tagIn(turn.index)
    const next = /** @type {TurnVM} */ (tagFields(turn, TURN_TEXT, tag))
    const parts = turn.contentParts?.map((part) => ('text' in part ? /** @type {typeof part} */ (tagFields(part, ['text'], tag)) : part))
    const calls = turn.toolCalls?.map((call) => /** @type {typeof call} */ (tagFields(call, TOOL_TEXT, tagIn(turn.index, call.id))))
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
  // a text can be redacted in one place and left in at the next, so every place is kept
  const tagged = renderedSearchRanges(turn, text + TAG)
  return exact.map((struck) => {
    const whole = tagged.find((range) => range.startContainer === struck.startContainer && range.startOffset === struck.startOffset)
    if (!whole) return { whole: struck }
    const tag = whole.cloneRange()
    tag.setStart(struck.endContainer, struck.endOffset)
    return { whole, struck, tag }
  })
}

/** @param {Range} range @returns {[string, string]} the words drawn before and after it, in the same block */
function wordsAround({ startContainer, startOffset, endContainer, endOffset }) {
  const block = startContainer.parentElement?.closest('p, pre, button, li, td, th, h1, h2, h3, h4, h5, h6') ?? startContainer.parentElement
  /** @param {Node} from @param {string} start @param {boolean} back */
  const gather = (from, start, back) => {
    const walker = startContainer.ownerDocument?.createTreeWalker(block ?? from, 4)
    let text = start
    if (!walker) return text
    walker.currentNode = from
    while (text.length < COMPARED && (back ? walker.previousNode() : walker.nextNode())) text = back ? `${walker.currentNode.textContent}${text}` : `${text}${walker.currentNode.textContent}`
    return text
  }
  return [
    gather(startContainer, (startContainer.textContent ?? '').slice(Math.max(0, startOffset - AROUND), startOffset), true),
    gather(endContainer, (endContainer.textContent ?? '').slice(endOffset, endOffset + AROUND), false),
  ]
}

/** Which of the drawn ranges is the place with this id, or -1.
 * @param {MarkRange[]} ranges @param {ReadonlyArray<ReviewSpot>} spots @param {string} id */
export function rangeOfSpot(ranges, spots, id) {
  const find = spotFinder(spots)
  return ranges.findIndex(({ whole, struck }) => find(...wordsAround(struck ?? whole))?.id === id)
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

/* the overflow values that cut off what does not fit */
const CUTS = /auto|scroll|hidden|clip/

/** The boxes around a node that scroll by themselves, such as a long tool result, up to `root`.
 * @param {Node} node @param {Element} root @returns {Element[]} */
export function scrollBoxes(node, root) {
  /** @type {Element[]} */
  const boxes = []
  for (let element = node.parentElement; element && element !== root; element = element.parentElement) {
    if (element.scrollHeight <= element.clientHeight && element.scrollWidth <= element.clientWidth) continue
    const style = element.ownerDocument.defaultView?.getComputedStyle(element)
    if (style && CUTS.test(`${style.overflowX} ${style.overflowY}`)) boxes.push(element)
  }
  return boxes
}

/** What of a box is in sight inside another. A box out of sight ends up flat, on the edge in its direction.
 * @param {Edges} edges @param {Edges} box @returns {Edges} */
export function cutTo(edges, box) {
  return { left: within(edges.left, box.left, box.right), top: within(edges.top, box.top, box.bottom), right: within(edges.right, box.left, box.right), bottom: within(edges.bottom, box.top, box.bottom) }
}

/* how far the line keeps from the pane's edge and from the thing it points at */
const GUTTER = 12
const CLEAR = 5

/** @param {number} value @param {number} low @param {number} high */
const within = (value, low, high) => Math.max(low, Math.min(high, value))

/**
 * The line from the open step to its place in the transcript: out to the transcript's margin, then up or
 * down, then in to the place. It keeps to the margin and under the words, so it crosses none. A place
 * that is out of sight ends the line at the edge in its direction.
 * @param {object} from
 * @param {Edges} from.card - the open step.
 * @param {Edges} from.list - the list it is in; only what is in sight there counts.
 * @param {Edges} from.pane - the transcript.
 * @param {Edges | null} from.spot - the place, also when it is scrolled out of sight. Null when it is not drawn at all.
 * @param {boolean} from.block - the place is an image or a file: the line meets its side, not its underline.
 * @param {boolean} from.before - for a place that is not drawn: it comes before what is in sight.
 * @returns {Array<[number, number]> | null} the corners, or null when the step itself is out of sight.
 */
export function leaderPoints({ card, list, pane, spot, block, before }) {
  const top = Math.max(card.top, list.top)
  const bottom = Math.min(card.bottom, list.bottom)
  if (bottom <= top) return null
  const start = (top + bottom) / 2
  const margin = pane.left + GUTTER
  /** @type {Array<[number, number]>} */
  const out = [[card.right, start], [margin, start]]
  if (spot ? spot.bottom <= pane.top : before) return [...out, [margin, pane.top]]
  if (!spot || spot.top >= pane.bottom) return [...out, [margin, pane.bottom]]
  const end = within(block ? (Math.max(spot.top, pane.top) + Math.min(spot.bottom, pane.bottom)) / 2 : spot.bottom + CLEAR, pane.top, pane.bottom)
  return [...out, [margin, end], [Math.max(margin, block ? spot.left - CLEAR : spot.right), end]]
}
