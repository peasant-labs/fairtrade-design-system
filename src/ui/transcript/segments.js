/* Transcript segments — the loaded-region model the reader surface renders.

   The transcript is a document cut into ~1 MiB segments on clean turn boundaries.
   A host loads one segment at a time (or a window's covering run) and this module
   turns those loaded pieces into everything the viewer needs to be honest about
   what it has read:

     • the loaded turn ranges (regions), with adjacent segments merged;
     • one boundary per unloaded edge, naming the conversation turns it stands in
       front of when the directory carries positions, and its segments and bytes
       when it does not;
     • the timeline spans: one per directory segment, loaded or hollow;
     • the scope sentence the filters rail and the Files tab state;
     • the covering-segment set a window descriptor still needs.

   Every function is pure. Nothing here fetches, and nothing here parses wire:
   the host cooks wire turns into `TurnVM`s before handing a segment over, exactly
   as it does for a whole-transcript view model.

   `TurnVM` carries `segmentIndex`, `truncated` and `byteLength` when it came from
   a segment read; the truncation notice and the mounted-card bound read them. */

import { isConversationTurn } from '@peasant-labs/schema'
import { buildDiffs, buildFiles, buildHighlights, buildToolGroupCounts, indexAnnotations } from './adapter.js'
import { buildPatternAnnotations } from './analytics.js'
import { TurnContentState } from './view-model.js'
import { formatInteger } from '../format.js'
import { hasImageParts } from './image-parts.js'

/** @typedef {import('./view-model.js').TurnVM} TurnVM */

/** Which unloaded edge a boundary stands at. */
const BOUNDARY_SIDE = Object.freeze({ Older: 'older', Newer: 'newer', Between: 'between', All: 'all' })

/** Extra turns a mounted region may draw beyond the turns it was given. The viewer
    never invents turn content, so the overscan budget stays zero and the bound is the
    loaded segments' own turns. Named so a surface cannot quietly grow it. */
export const SEGMENT_OVERSCAN_TURNS = 0

/**
 * Where one segment sits in the session's conversation turns. Counts, never identities.
 * @typedef {object} ConversationTurnSpanVM
 * @property {number} before   conversation turns in every earlier segment of the session
 * @property {number} count    conversation turns in this segment; may be 0
 */

/**
 * A run of conversation turns stated against the session total. A reader's range is
 * `before + 1` through `before + count`.
 * @typedef {object} ConversationPositionVM
 * @property {number} before
 * @property {number} count
 * @property {number} total
 */

/**
 * One segment reference from the directory.
 * @typedef {object} SegmentRefVM
 * @property {number} index
 * @property {number} firstTurn
 * @property {number} lastTurn
 * @property {number} byteLength
 * @property {ConversationTurnSpanVM} [conversationTurns]
 * @property {number} [sourceFirstPosition]  positioned directories: the segment's first position in served order
 * @property {number} [sourceLastPosition]   positioned directories: the segment's last position in served order
 */

/**
 * The transcript's only global index.
 * @typedef {object} SegmentDirectoryVM
 * @property {string} [sessionId]
 * @property {string} [revision]
 * @property {boolean} [complete] false while the directory can grow; defaults to true
 * @property {number} [totalTurns]
 * @property {number} [totalSegments]
 * @property {number} [totalConversationTurns]  the total a position is stated against. A host passes a directory its server validated; absent means no position is shown
 * @property {SegmentRefVM[]} [segments]
 * @property {number} [directoryPage]
 * @property {number} [directoryPerPage]
 * @property {number} [sourceBytesLoaded]  preview directories: source bytes loaded so far (present together with sourceBytesTotal)
 * @property {number} [sourceBytesTotal]   preview directories: total source bytes of the capture (present together with sourceBytesLoaded)
 */

/**
 * Validated source-byte progress from a preview directory.
 * @typedef {object} PreviewSourceBytes
 * @property {number} loaded
 * @property {number} total
 */

/**
 * One loaded segment, already cooked to `TurnVM`s.
 * @typedef {object} SegmentVM
 * @property {number} index
 * @property {number} firstTurn
 * @property {number} lastTurn
 * @property {number} byteLength
 * @property {boolean} [hasOlder]
 * @property {boolean} [hasNewer]
 * @property {TurnVM[]} turns
 */

/**
 * A window descriptor. It carries no turn content: only where the window is and
 * which segments cover it.
 * @typedef {object} SegmentWindowVM
 * @property {string} [sessionId]
 * @property {string} [revision]
 * @property {number} requestedAnchor
 * @property {number} anchorTurn
 * @property {number} span
 * @property {number} firstTurn
 * @property {number} lastTurn
 * @property {number[]} segments
 * @property {boolean} [hasOlder]
 * @property {boolean} [hasNewer]
 */

/**
 * One contiguous run of loaded segments.
 * @typedef {object} SegmentRegionVM
 * @property {string} key
 * @property {number} firstSegment
 * @property {number} lastSegment
 * @property {number} firstTurn
 * @property {number} lastTurn
 * @property {SegmentRefVM[]} refs
 * @property {TurnVM[]} turns
 */

/**
 * One unloaded edge in front of a rendered region.
 * @typedef {object} SegmentBoundaryVM
 * @property {string} key
 * @property {'older' | 'newer' | 'between' | 'all'} side
 * @property {number} firstTurn
 * @property {number} lastTurn
 * @property {number[]} segmentIndexes
 * @property {number} segmentCount
 * @property {number} byteLength
 * @property {number} loadSegment   the segment a load-more on this edge appends/prepends
 * @property {ConversationPositionVM | null} position   the conversation turns behind this edge, or null when the directory does not carry them for every segment of the gap
 * @property {boolean} [positioned]  the edge's refs are positioned, so it is placed by segment ordinal
 */

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)

/** Whether a ref names its run by served position (a positioned directory). A positioned viewer
    keys every turn on its position, so the ref's coordinates are positions, not recorded indexes. */
export const isPositionedRef = (ref) => isFiniteNumber(ref?.sourceFirstPosition) && isFiniteNumber(ref?.sourceLastPosition)

/** A ref's first and last coordinate in the viewer's turn key: positions for a positioned ref,
    recorded indexes otherwise. Undefined when the ref carries neither. */
const refFirst = (ref) => (isPositionedRef(ref) ? ref.sourceFirstPosition : isFiniteNumber(ref?.firstTurn) ? ref.firstTurn : undefined)
const refLast = (ref) => (isPositionedRef(ref) ? ref.sourceLastPosition : isFiniteNumber(ref?.lastTurn) ? ref.lastTurn : undefined)

/** The smallest and largest turn key of a list, in one pass: a dense segment can hold more turns
    than a spread call accepts. */
function turnKeyBounds(turns) {
  let min = Infinity
  let max = -Infinity
  for (const turn of turns) {
    const key = turn?.index
    if (!isFiniteNumber(key)) continue
    if (key < min) min = key
    if (key > max) max = key
  }
  return { min, max }
}

/** The directory's conversation-turn total, or null when it sent none. Every position
    is stated against it, so without it no surface names a position. */
const conversationTotal = (directory) => {
  if (isFiniteNumber(directory?.totalConversationTurns)) return directory.totalConversationTurns
  if (directory?.complete === false) {
    const refs = directory.segments ?? []
    if (refs.length && refs.every(hasSpan)) {
      const span = refs[refs.length - 1].conversationTurns
      return span.before + span.count
    }
  }
  return null
}

/** Whether a ref carries its span. Presence only: the counts are the producer's, and
    are trusted exactly as `index` and `byteLength` are. */
const hasSpan = (ref) => isFiniteNumber(ref?.conversationTurns?.before) && isFiniteNumber(ref?.conversationTurns?.count)

/** The conversation turns a run of refs covers, from its first and last span. No count
    is summed. The caller has already checked that every ref of the run carries a span. */
function positionOf(total, refs) {
  const first = refs[0].conversationTurns
  const last = refs[refs.length - 1].conversationTurns
  return { before: first.before, count: last.before + last.count - first.before, total }
}

/** The unit beside a turn count: the singular for exactly one. Every turn-count sentence
 * takes its unit here, from the number it sits beside (the total in an "of" pair). */
export function turnUnit(count) {
  return count === 1 ? 'turn' : 'turns'
}

/** A position's range in a reader's one-based numbering, without its total. */
function positionRange(position) {
  if (position.count === 0) return 'no conversation turns'
  const first = `${turnUnit(position.count)} ${formatInteger(position.before + 1)}`
  return position.count === 1 ? first : `${first}–${formatInteger(position.before + position.count)}`
}

/** Turn a host's loaded segments into a sorted list. Accepts an array, a record keyed by
    segment index, or a `Map`; each segment keeps all of its own fields. */
export function normaliseSegments(segments) {
  if (segments == null) return []
  const list = segments instanceof Map
    ? [...segments.values()]
    : Array.isArray(segments)
      ? segments
      : Object.values(segments)
  return list
    .filter((segment) => segment != null && isFiniteNumber(segment.index))
    .map((segment) => ({ ...segment, turns: Array.isArray(segment.turns) ? segment.turns : [] }))
    .sort((a, b) => a.index - b.index)
}

/** The loaded turns, in identity order, without duplicates. A turn is the transport
    unit's content, so the same identity must never render twice when two loads
    overlap at a region edge. */
export function turnsFromSegments(segments) {
  const seen = new Set()
  const turns = []
  for (const segment of normaliseSegments(segments)) {
    for (const turn of segment.turns) {
      if (!isFiniteNumber(turn?.index) || seen.has(turn.index)) continue
      seen.add(turn.index)
      turns.push({ ...turn, segmentIndex: turn.segmentIndex ?? segment.index })
    }
  }
  return turns.sort((a, b) => a.index - b.index)
}

/** A segment ref from a loaded segment when the directory does not carry one. */
function refOfSegment(segment) {
  const bounds = turnKeyBounds(segment.turns)
  const ref = {
    index: segment.index,
    firstTurn: isFiniteNumber(segment.firstTurn) ? segment.firstTurn : bounds.min,
    lastTurn: isFiniteNumber(segment.lastTurn) ? segment.lastTurn : bounds.max,
    byteLength: isFiniteNumber(segment.byteLength) ? segment.byteLength : 0,
  }
  if (isPositionedRef(segment)) {
    ref.sourceFirstPosition = segment.sourceFirstPosition
    ref.sourceLastPosition = segment.sourceLastPosition
  }
  return ref
}

/** Every ref the directory knows, sorted, extended with loaded segments the directory
    did not name (a window beside a paged-out directory row still renders). */
function refsOf(directory, segments) {
  const byIndex = new Map()
  for (const ref of directory?.segments ?? []) {
    if (ref != null && isFiniteNumber(ref.index)) byIndex.set(ref.index, ref)
  }
  for (const segment of segments) {
    if (!byIndex.has(segment.index)) byIndex.set(segment.index, refOfSegment(segment))
  }
  return [...byIndex.values()].sort((a, b) => a.index - b.index)
}

/** Merge adjacent loaded segments into rendered regions. A segment load that touches a
    region extends it; a load that does not stays a separate region. */
export function loadedRegions(directory, segments) {
  const list = normaliseSegments(segments)
  const loaded = new Map(list.map((segment) => [segment.index, segment]))
  /** @type {SegmentRegionVM[]} */
  const regions = []
  let current = null
  /* one resident key set per region: a turn key already held is not added twice, and the check
     is constant time so a dense region stays linear */
  let held = new Set()
  for (const ref of refsOf(directory, list)) {
    const segment = loaded.get(ref.index)
    if (!segment) {
      if (current) { regions.push(current); current = null }
      continue
    }
    if (!current) {
      const bounds = turnKeyBounds(segment.turns)
      held = new Set()
      current = {
        key: `segment-region-${ref.index}`,
        firstSegment: ref.index,
        lastSegment: ref.index,
        firstTurn: refFirst(ref) ?? bounds.min,
        lastTurn: refLast(ref) ?? bounds.max,
        refs: [ref],
        turns: [],
      }
    } else {
      current.lastSegment = ref.index
      current.lastTurn = refLast(ref) ?? current.lastTurn
      current.refs.push(ref)
    }
    for (const turn of segment.turns) {
      if (held.has(turn.index)) continue
      held.add(turn.index)
      current.turns.push({ ...turn, segmentIndex: turn.segmentIndex ?? ref.index })
    }
  }
  if (current) regions.push(current)
  for (const region of regions) region.turns.sort((a, b) => a.index - b.index)
  return regions
}

/**
 * One boundary per unloaded edge adjacent to a rendered region, in document order.
 * A gap between two regions gets one boundary with one load-more control (the
 * proposal's boundary carries one control, not a pager); the control advances the
 * older region into the gap.
 *
 * @param {SegmentDirectoryVM | null | undefined} directory
 * @param {SegmentRegionVM[]} regions
 * @returns {SegmentBoundaryVM[]}
 */
export function regionBoundaries(directory, regions) {
  const byIndex = new Map()
  for (const ref of refsOf(directory, [])) byIndex.set(ref.index, ref)
  for (const region of regions) for (const ref of region.refs) if (!byIndex.has(ref.index)) byIndex.set(ref.index, ref)
  const refs = [...byIndex.values()].sort((a, b) => a.index - b.index)
  const total = Math.max(0, directory?.complete === false ? refs.length : isFiniteNumber(directory?.totalSegments) ? directory.totalSegments : refs.length)
  if (total === 0) return []
  const conversationTurns = conversationTotal(directory)
  /* One pass over the gap: the refs the directory has received for it, and whether every
     segment of the gap has one that carries a span. A gap that reaches into a directory
     page not yet received, or a ref without a span, names no position. */
  const gapRefs = (from, to) => {
    const list = []
    let positioned = conversationTurns != null
    for (let index = from; index <= to; index += 1) {
      const ref = byIndex.get(index)
      if (ref) list.push(ref)
      if (!hasSpan(ref)) positioned = false
    }
    return { list, positioned }
  }
  const make = (side, { list, positioned }, loadSegment) => {
    const first = list[0]
    const last = list[list.length - 1]
    if (!first || !last) return null
    return {
      key: `segment-boundary-${side}-${first.index}-${last.index}`,
      side,
      firstTurn: refFirst(first),
      lastTurn: refLast(last),
      positioned: isPositionedRef(first) && isPositionedRef(last),
      segmentIndexes: list.map((ref) => ref.index),
      segmentCount: list.length,
      byteLength: list.reduce((sum, ref) => sum + (isFiniteNumber(ref.byteLength) ? ref.byteLength : 0), 0),
      loadSegment,
      position: positioned ? positionOf(conversationTurns, list) : null,
    }
  }
  if (regions.length === 0) {
    const all = gapRefs(0, total - 1)
    const boundary = make('all', all, all.list[0]?.index ?? 0)
    return boundary ? [boundary] : []
  }
  /** @type {SegmentBoundaryVM[]} */
  const boundaries = []
  const first = regions[0]
  if (first.firstSegment > 0) {
    const boundary = make('older', gapRefs(0, first.firstSegment - 1), first.firstSegment - 1)
    if (boundary) boundaries.push(boundary)
  }
  for (let i = 1; i < regions.length; i += 1) {
    const previous = regions[i - 1]
    const next = regions[i]
    if (next.firstSegment > previous.lastSegment + 1) {
      const boundary = make('between', gapRefs(previous.lastSegment + 1, next.firstSegment - 1), previous.lastSegment + 1)
      if (boundary) boundaries.push(boundary)
    }
  }
  const last = regions[regions.length - 1]
  if (last.lastSegment < total - 1) {
    const boundary = make('newer', gapRefs(last.lastSegment + 1, total - 1), last.lastSegment + 1)
    if (boundary) boundaries.push(boundary)
  }
  return boundaries
}

/**
 * Where each boundary renders among the rendered rows. A positioned edge is placed by segment
 * ordinal: after the last row from an earlier segment, else before the first row from a later
 * one. Any other edge keeps its turn-index placement.
 * @param {SegmentBoundaryVM[]} boundaries
 * @param {TurnVM[]} rows  the rendered rows, in order
 * @returns {{ leading: SegmentBoundaryVM | null, trailing: SegmentBoundaryVM | null, after: Map<number, SegmentBoundaryVM>, before: Map<number, SegmentBoundaryVM>, count: number }}
 */
export function placeBoundaries(boundaries, rows) {
  const side = BOUNDARY_SIDE
  const after = new Map()
  const before = new Map()
  for (const boundary of boundaries) {
    if (boundary.side !== side.Between) continue
    const firstOrdinal = boundary.segmentIndexes[0]
    const lastOrdinal = boundary.segmentIndexes[boundary.segmentIndexes.length - 1]
    const precedes = boundary.positioned
      ? (turn) => isFiniteNumber(turn.segmentIndex) && turn.segmentIndex < firstOrdinal
      : (turn) => turn.index < boundary.firstTurn
    const follows = boundary.positioned
      ? (turn) => isFiniteNumber(turn.segmentIndex) && turn.segmentIndex > lastOrdinal
      : (turn) => turn.index > boundary.lastTurn
    let preceding
    for (let i = rows.length - 1; i >= 0; i -= 1) if (precedes(rows[i])) { preceding = rows[i]; break }
    if (preceding) after.set(preceding.index, boundary)
    else {
      const following = rows.find(follows)
      if (following) before.set(following.index, boundary)
    }
  }
  const leading = boundaries.find((boundary) => boundary.side === side.Older || boundary.side === side.All) ?? null
  const trailing = boundaries.find((boundary) => boundary.side === side.Newer) ?? null
  return { leading, trailing, after, before, count: after.size + before.size + (leading ? 1 : 0) + (trailing ? 1 : 0) }
}

/** Where a timeline seek lands inside its segment: the first navigable turn (a press, or an
    arrow key moving forward) or the last (an arrow key moving back into an older segment). */
export const SegmentLanding = Object.freeze({ First: 'first', Last: 'last' })

/** The turn a timeline seek to segment `ordinal` lands on, read from the navigable turns.
    The first navigable turn of that segment when it has one, or its last one when `landing` is
    `SegmentLanding.Last`. A rendered segment whose every turn is filtered out lands on the
    nearest navigable turn of another segment, the earlier one on a tie. Null while the segment
    is not rendered: the seek waits for its turns. */
export function segmentSeekTarget(ordinal, turns, rendered = false, landing = SegmentLanding.First) {
  if (!isFiniteNumber(ordinal)) return null
  const own = landing === SegmentLanding.Last
    ? turns.findLast((turn) => turn.segmentIndex === ordinal)
    : turns.find((turn) => turn.segmentIndex === ordinal)
  if (own) return own.index
  if (!rendered) return null
  let before = null
  let after = null
  for (const turn of turns) {
    if (!isFiniteNumber(turn.segmentIndex)) continue
    if (turn.segmentIndex < ordinal) before = turn
    else if (after == null) after = turn
  }
  if (before && after) return ordinal - before.segmentIndex <= after.segmentIndex - ordinal ? before.index : after.index
  return (before ?? after)?.index ?? null
}

/** Human byte extent: the boundary caption's size, and the truncation notice's own. */
export function formatByteExtent(bytes) {
  if (!isFiniteNumber(bytes) || bytes <= 0) return '0 bytes'
  const units = ['bytes', 'KiB', 'MiB', 'GiB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1 }
  const rounded = value >= 10 || unit === 0 ? Math.round(value) : Math.round(value * 10) / 10
  return `${rounded} ${units[unit]}`
}

/** The boundary's caption: the conversation turns behind that edge against the session
    total. A gap that holds none, and a directory that sent no positions, name the
    unloaded extent in segments and bytes. */
export function boundaryCaption(boundary) {
  const segments = `${boundary.segmentCount} ${boundary.segmentCount === 1 ? 'segment' : 'segments'}`
  const extent = `${segments}, ${formatByteExtent(boundary.byteLength)}`
  const position = boundary.position
  if (position == null) return extent
  if (position.count === 0) return `${positionRange(position)}, ${extent}`
  return `${positionRange(position)} of ${formatInteger(position.total)}`
}

/** The jump-failure sentence. It names the conversation turns of the segments the failed
    window covers, or of the segment that holds the anchor when no descriptor arrived.
    Without a position it names no number: a turn identity is not a reader's position. */
export function windowFailureCaption(directory, failure) {
  const refs = refsOf(directory, [])
  const covering = Array.isArray(failure?.segments) && failure.segments.length > 0
    ? failure.segments.map((index) => refs.find((ref) => ref.index === index))
    : [refs.find((ref) => isFiniteNumber(failure?.anchor) && refFirst(ref) <= failure.anchor && failure.anchor <= refLast(ref))]
  const total = conversationTotal(directory)
  const position = total != null && covering.every(hasSpan) ? positionOf(total, covering) : null
  return position != null && position.count > 0
    ? `could not load the window around ${positionRange(position)}.`
    : 'could not load that part of the transcript.'
}

/** The kind of one timeline span. A loaded span draws its turns as bars, an unloaded span is a
    hollow segment the reader has not got on screen, and the tail is preview source not yet cut
    into any segment. */
export const TimelineSpanKind = Object.freeze({ Loaded: 'loaded', Unloaded: 'unloaded', Tail: 'tail' })

/** @typedef {typeof TimelineSpanKind[keyof typeof TimelineSpanKind]} TimelineSpanKindValue */

/**
 * One span of the timeline track. `start` and `share` are fractions of the track width.
 * @typedef {object} TimelineSpanVM
 * @property {string} key
 * @property {TimelineSpanKindValue} kind
 * @property {number | null} segment   the segment ordinal; null for the whole payload and the tail
 * @property {number} weight   the directory weight the share was computed from (0 for the tail);
 *   diagnostic only: it lets a reader or a test see which unit rule produced the shares
 * @property {number} start
 * @property {number} share
 */

/** The weight rule for a directory, chosen once so units never mix: every ordinal's
    conversation-turn count, else every ordinal's turn range, else one unit per segment. */
function segmentWeights(ordinals, byIndex) {
  const refs = ordinals.map((ordinal) => byIndex.get(ordinal))
  if (refs.every(hasSpan)) return refs.map((ref) => Math.max(1, ref.conversationTurns.count))
  if (refs.every((ref) => isFiniteNumber(refFirst(ref)) && isFiniteNumber(refLast(ref)))) {
    return refs.map((ref) => Math.max(1, refLast(ref) - refFirst(ref) + 1))
  }
  return refs.map(() => 1)
}

/**
 * The timeline track: one span per directory segment ordinal, in order, then an optional preview
 * tail. A segment is Loaded only when the viewer renders it; every other ordinal (unloaded, or
 * loaded but held back by an incomplete window) is Unloaded. A closed directory spans
 * `0 .. max(totalSegments, refs received) - 1`; an open directory spans only the refs received.
 * Without a directory the track is one Loaded span over the whole payload. The tail takes
 * `1 - loaded / total` source bytes; the segment spans share the rest by weight. Spans with share 0
 * are left out. Widths are approximate: weights count directory turns, not visible bars.
 * @param {SegmentDirectoryVM | null | undefined} directory
 * @param {Set<number> | null | undefined} renderedIndexes
 * @param {PreviewSourceBytes | null | undefined} sourceBytes
 * @returns {TimelineSpanVM[]}
 */
export function timelineSpans(directory, renderedIndexes, sourceBytes) {
  const bytes = validPreviewBytes(sourceBytes)
  const hasTail = bytes != null && bytes.total > 0 && bytes.loaded < bytes.total
  const segmentShare = hasTail ? bytes.loaded / bytes.total : 1
  /** @type {TimelineSpanVM[]} */
  const spans = []
  if (directory == null) {
    spans.push({ key: 'timeline-all', kind: TimelineSpanKind.Loaded, segment: null, weight: 1, start: 0, share: segmentShare })
  } else {
    const rendered = renderedIndexes ?? new Set()
    const byIndex = new Map()
    for (const ref of directory.segments ?? []) {
      if (ref != null && isFiniteNumber(ref.index) && ref.index >= 0) byIndex.set(ref.index, ref)
    }
    const ordinalSet = new Set(byIndex.keys())
    if (directory.complete !== false) {
      let count = isFiniteNumber(directory.totalSegments) ? directory.totalSegments : 0
      for (const index of byIndex.keys()) count = Math.max(count, index + 1)
      for (let index = 0; index < count; index += 1) ordinalSet.add(index)
    }
    for (const index of rendered) if (isFiniteNumber(index) && index >= 0) ordinalSet.add(index)
    const ordinals = [...ordinalSet].sort((a, b) => a - b)
    const weights = segmentWeights(ordinals, byIndex)
    const sum = weights.reduce((total, weight) => total + weight, 0)
    let start = 0
    ordinals.forEach((ordinal, i) => {
      const share = sum > 0 ? (segmentShare * weights[i]) / sum : 0
      spans.push({
        key: `timeline-segment-${ordinal}`,
        kind: rendered.has(ordinal) ? TimelineSpanKind.Loaded : TimelineSpanKind.Unloaded,
        segment: ordinal,
        weight: weights[i],
        start,
        share,
      })
      start += share
    })
  }
  if (hasTail) spans.push({ key: 'timeline-tail', kind: TimelineSpanKind.Tail, segment: null, weight: 0, start: segmentShare, share: 1 - segmentShare })
  return spans.filter((span) => span.share > 0)
}

/** What the trace count has actually read. */
export function loadedScope(directory, regions) {
  const totalSegments = Math.max(0, isFiniteNumber(directory?.totalSegments) ? directory.totalSegments : regions.length)
  const loadedSegments = regions.reduce((sum, region) => sum + region.refs.length, 0)
  const loadedTurns = regions.reduce((sum, region) => sum + region.turns.length, 0)
  const totalTurns = Math.max(loadedTurns, isFiniteNumber(directory?.totalTurns) ? directory.totalTurns : loadedTurns)
  const complete = directory?.complete !== false && totalSegments > 0 && loadedSegments >= totalSegments
  const totalConversationTurns = conversationTotal(directory)
  const loadedConversationTurns = regions.reduce((sum, region) => sum + region.turns.filter(isConversationTurn).length, 0)
  return {
    loadedSegments,
    totalSegments,
    loadedTurns,
    totalTurns,
    complete,
    loadedConversationTurns,
    totalConversationTurns,
  }
}

/** Whether every covering segment a window descriptor names is in hand. */
export function windowCoverage(window, segments) {
  if (!window || !Array.isArray(window.segments) || window.segments.length === 0) {
    return { required: false, complete: true, missing: [], indexes: [] }
  }
  const loaded = new Set(normaliseSegments(segments).map((segment) => segment.index))
  const missing = window.segments.filter((index) => !loaded.has(index))
  return { required: true, complete: missing.length === 0, missing, indexes: [...window.segments] }
}

/** The mounted-card bound: the turns of the loaded segments, and nothing else. */
export function mountedCardBound(segments) {
  return normaliseSegments(segments).reduce((sum, segment) => sum + segment.turns.length, 0) + SEGMENT_OVERSCAN_TURNS
}

/** The Files tab derived from the turns in hand: file, read/edit/write counts, churn,
    and the first loaded turn that touched it. The one derivation lives in `adapter.js`,
    so a segmented viewer and a whole-transcript view model cannot disagree. */
export function loadedFiles(turns) {
  return buildFiles(turns ?? [])
}

/**
 * What the tabs beside the trace list, from the turns in hand and by the builders the whole
 * transcript uses. A turn whose content is still on its way adds nothing. Patterns are looked for in
 * one unbroken run at a time, so two calls with a missing part between them never read as a retry.
 * `whole` is true when these lists are the session's own: nothing is missing or on its way.
 * @param {SegmentDirectoryVM | null | undefined} directory
 * @param {SegmentRegionVM[]} regions
 * @param {{ phases?: import('./view-model.js').PhaseVM[], git?: import('./view-model.js').SessionGitVM }} [session]
 */
export function loadedLists(directory, regions, { phases = [], git } = {}) {
  const runs = regions.map((region) => region.turns.filter((turn) => turn.contentState !== TurnContentState.Loading))
  const turns = runs.flat()
  const held = new Set(turns.map((turn) => turn.index))
  const last = Math.max((directory?.totalSegments ?? 0) - 1, ...(directory?.segments ?? []).map((ref) => ref.index))
  const reaches = {
    start: regions[0]?.firstSegment === 0 && held.has(regions[0].turns[0]?.index),
    end: directory?.complete !== false && regions.at(-1)?.lastSegment === last && held.has(regions.at(-1).turns.at(-1)?.index),
  }
  const annotations = runs.flatMap((run) => buildPatternAnnotations(run).map((found) => ({ ...found, id: `${found.id}-${found.turn}` })))
  return {
    files: buildFiles(turns),
    diffs: buildDiffs(turns),
    highlights: buildHighlights(turns, phases, git, reaches).filter((highlight) => held.has(highlight.turn)),
    annotations,
    annotationsByTurn: indexAnnotations(annotations),
    whole: regions.length === 1 && reaches.start && reaches.end && turns.length === regions[0].turns.length,
  }
}

/** Tool-group counts scoped to the turns the viewer actually holds. */
export function loadedToolGroupCounts(turns) {
  return buildToolGroupCounts(turns ?? [])
}

/** Whether a turn is a wordless assistant turn: a run of model actions that may have
    started in a segment the reader has not loaded. */
export function isWordlessAssistant(turn) {
  // An image is content of its own. A turn that carries one is not a continuation of
  // model actions from an unloaded segment, even when its text is empty.
  return !!turn && turn.role === 'assistant' && !hasImageParts(turn) && String(turn.displayContent ?? turn.content ?? '').trim() === ''
}

/**
 * Structurally parse optional `sourceBytesLoaded` / `sourceBytesTotal` from a preview
 * directory with fail-closed checks: both fields must be safe non-negative integers with
 * `loaded <= total`. Absent or invalid/half-present pairs return `null` so normal minimap
 * behavior is preserved without inventing progress or a hollow tail.
 * @param {SegmentDirectoryVM | null | undefined} directory
 * @returns {PreviewSourceBytes | null}
 */
export function previewSourceBytes(directory) {
  if (!directory || typeof directory !== 'object') return null
  return validPreviewBytes({ loaded: directory.sourceBytesLoaded, total: directory.sourceBytesTotal })
}

/**
 * The one rule for preview source-byte progress: both counts safe non-negative integers with
 * `loaded <= total`. Anything else is null, so no surface invents progress or a hollow tail.
 * The timeline spans, the slider's percent and `previewSourceBytes` all read this rule.
 * @param {unknown} value
 * @returns {PreviewSourceBytes | null}
 */
export function validPreviewBytes(value) {
  if (value == null || typeof value !== 'object') return null
  const { loaded, total } = /** @type {{ loaded?: unknown, total?: unknown }} */ (value)
  if (!Number.isSafeInteger(loaded) || !Number.isSafeInteger(total)) return null
  if (loaded < 0 || total < 0 || loaded > total) return null
  return { loaded, total }
}
