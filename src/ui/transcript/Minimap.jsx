import { useMemo, useRef } from 'react'
import { formatInteger } from '../format.js'
import { TimelineSpanKind, timelineSpans, turnUnit } from './segments.js'

/* TranscriptMinimap — the one timeline in the pinned trace header, for every presentation and
   every read (whole payload, segmented, preview). DUMB: it reads the cooked `TurnVM` list the
   reader can currently see (the viewer passes its navigable turns), reports a chosen turn as a
   turn index through `onJump`, a pressed hollow segment through `onSeekSegment`, and holds no
   view state.

   It is ONE focusable slider control (role=slider), not one control per turn: the tab-stop
   count and the hit target stay constant however long the trace grows. The track is a row of
   spans, one per segment of the transcript (one span for a whole payload), then an optional
   preview tail. A loaded span draws its turns as decorative bars: a kind is encoded by colour
   AND by a three-step shape ladder (a user turn fills the 6px bar, an agent turn is a shorter
   centred band, and a tool turn is the shortest centred band), never by hue alone. A segment the
   reader does not have on screen is a hollow span, the same look as the preview tail, so hollow
   versus filled is a shape difference. A rendered segment whose turns are all filtered out draws
   a thin solid line. An ink-strong cursor marks the active position.

   Arrow keys step one loaded turn, Home/End jump to the first/last loaded turn, PageUp/PageDown
   step ten; the keyboard never loads. A pointer press on a loaded span picks its nearest turn (a
   half step rounds up) and starts a drag; a drag, and a press on the tail or a filtered line,
   clamp to the nearest loaded turn (the earlier one on a tie) and never load. A press on a hollow span asks the host for that segment.
   Exported as `TranscriptMinimap`. */

/** @typedef {import('./view-model.js').TurnVM} TurnVM */
/** @typedef {import('./segments.js').TimelineSpanVM} TimelineSpanVM */

/** the bar kind of a cooked turn: the role decides it. A user prompt fills the bar, an agent
   turn is the amber band, and a system notice is the short neutral mark. Tool calls ride on the
   agent turn that made them, so they never turn a run of agent turns into neutral marks. */
function segmentKind(turn) {
  if (turn.role === 'user') return 'user'
  if (turn.role === 'system') return 'tool'
  return 'agent'
}

/** Accessible copy owned by TranscriptMinimap. */
export const TranscriptMinimapLabels = Object.freeze({
  Timeline: 'transcript timeline',
})

/* the keyboard step for each handled key; Home/End are handled beside this map. */
const KEY_STEP = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }

/** Fail-closed validation of optional preview source-byte progress. */
function validSourceBytes(sourceBytes) {
  if (sourceBytes == null || typeof sourceBytes !== 'object') return null
  const { loaded, total } = sourceBytes
  if (!Number.isSafeInteger(loaded) || !Number.isSafeInteger(total)) return null
  if (loaded < 0 || total < 0 || loaded > total) return null
  return { loaded, total }
}

/** The x fraction of bar `j` of `n` in a span. A one-bar span puts its bar at the centre. */
const barX = (span, j, n) => span.start + span.share * (n === 1 ? 0.5 : j / (n - 1))

/**
 * The bars and the slider stops. Bars are every visible turn, in span order, each with its x
 * fraction. A stop is a turn the slider can rest on (a drawn card). A bar that is not a stop (a
 * wordless tool turn whose actions ride on the card before it) maps to that card: the last stop
 * before it, or the first stop after it when none comes before.
 */
function layoutBars(spans, stops, barTurns) {
  const bySegment = new Map()
  for (const turn of barTurns) {
    const key = turn.segmentIndex ?? null
    if (!bySegment.has(key)) bySegment.set(key, [])
    bySegment.get(key).push(turn)
  }
  const stopSet = new Set(stops.map((turn) => turn.index))
  const perSpan = new Map()
  const bars = []
  for (const span of spans) {
    if (span.kind !== TimelineSpanKind.Loaded) continue
    const own = span.segment == null ? barTurns : (bySegment.get(span.segment) ?? [])
    perSpan.set(span.key, own)
    own.forEach((turn, j) => bars.push({ turn, x: barX(span, j, own.length), span: span.key, stop: null }))
  }
  const flat = []
  let lastStop = null
  const waiting = []
  for (const bar of bars) {
    if (stopSet.has(bar.turn.index)) {
      lastStop = bar.turn
      flat.push({ turn: bar.turn, x: bar.x })
      for (const early of waiting.splice(0)) early.stop = bar.turn
    }
    if (lastStop) bar.stop = lastStop
    else waiting.push(bar)
  }
  const byTurn = new Map(bars.map((bar) => [bar.turn.index, bar]))
  return { perSpan, flat, bars: bars.filter((bar) => bar.stop != null), byTurn }
}

/* distances closer than this are a tie: shares are float fractions, so two bars the same
   distance away can differ in the last bits. */
const TIE_EPSILON = 1e-9

/** The nearest bar to fraction `x` among `bars`; the earlier bar wins a tie. */
function nearestBar(bars, x) {
  let best = null
  let distance = Infinity
  for (const bar of bars) {
    const next = Math.abs(bar.x - x)
    if (next < distance - TIE_EPSILON) { distance = next; best = bar }
  }
  return best
}

/**
 * @param {object} props
 * @param {TurnVM[]} [props.turns]        the slider stops (the drawn cards the reader can step to), in turn order
 * @param {TurnVM[]} [props.barTurns]     every visible turn, drawn as bars; absent means `turns`. A bar that is not a stop moves the slider to the card it rides on
 * @param {number} [props.activeTurn]     the active TURN INDEX (TurnVM.index)
 * @param {import('./segments.js').PreviewSourceBytes | null} [props.sourceBytes]  optional preview byte progress; when loaded < total, draws the remaining share as a hollow tail
 * @param {TimelineSpanVM[]} [props.spans]  the track spans from `timelineSpans`; absent means one span over every turn
 * @param {number | null} [props.totalTurns]               the directory's turn total, named when segments are missing
 * @param {number | null} [props.totalConversationTurns]   the directory's conversation-turn total; preferred over `totalTurns`
 * @param {boolean} [props.openDirectory]  the directory can still grow, so the total is unknown
 * @param {(turnIndex: number) => void} [props.onJump]
 * @param {(segment: number) => void} [props.onSeekSegment]  a press on a hollow segment
 * @param {string} [props.label]          accessible name for the slider
 */
export default function TranscriptMinimap({
  turns = [],
  barTurns,
  activeTurn,
  sourceBytes = null,
  spans: spansProp,
  totalTurns = null,
  totalConversationTurns = null,
  openDirectory = false,
  onJump = () => {},
  onSeekSegment = () => {},
  label = TranscriptMinimapLabels.Timeline,
}) {
  const controlRef = useRef(null)
  const dragging = useRef(false)
  const validBytes = validSourceBytes(sourceBytes)
  const spans = useMemo(() => spansProp ?? timelineSpans(null, null, validBytes), [spansProp, validBytes?.loaded, validBytes?.total]) // eslint-disable-line react-hooks/exhaustive-deps -- the byte pair is compared by value
  const { perSpan, flat, bars, byTurn } = useMemo(() => layoutBars(spans, turns, barTurns ?? turns), [spans, turns, barTurns])
  const last = flat.length - 1
  /* the active stop: the active turn itself, or the card a wordless active turn rides on */
  const activeStop = flat.some((stop) => stop.turn.index === activeTurn) ? activeTurn : byTurn.get(activeTurn)?.stop?.index
  const index = Math.max(0, flat.findIndex((stop) => stop.turn.index === activeStop))
  const hasTail = spans.some((span) => span.kind === TimelineSpanKind.Tail)
  const hasGaps = spans.some((span) => span.kind === TimelineSpanKind.Unloaded)
  const segmentCount = spans.filter((span) => span.segment != null).length
  const loadedShare = hasTail && validBytes ? validBytes.loaded / validBytes.total : 1
  const loadedPercent = hasTail
    ? (validBytes?.loaded === 0 ? 0 : Math.min(99, Math.max(1, Math.round(loadedShare * 100))))
    : 100
  const cursorPct = (flat[index]?.x ?? 0) * 100
  /* a 1-based position among the loaded stops, never a display label, so it never exceeds the count */
  const position = `turn ${flat.length === 0 ? 0 : index + 1} of ${flat.length}`
  let valueText
  if (hasTail) {
    valueText = flat.length === 0 ? `${loadedPercent}% of source loaded` : `${position}, ${loadedPercent}% of source loaded`
  } else if (!hasGaps) {
    valueText = position
  } else if (openDirectory) {
    valueText = `${position} loaded so far`
  } else if (Number.isFinite(totalConversationTurns)) {
    valueText = `${position} loaded, ${formatInteger(totalConversationTurns)} conversation ${turnUnit(totalConversationTurns)} in all`
  } else if (Number.isFinite(totalTurns)) {
    valueText = `${position} loaded, ${formatInteger(totalTurns)} ${turnUnit(totalTurns)} in all`
  } else {
    valueText = `${position} loaded`
  }

  /* the track fraction under a pointer x, or null when the control has no width. */
  function fractionAt(clientX) {
    const control = controlRef.current
    if (!control) return null
    const rect = control.getBoundingClientRect()
    if (!rect.width) return null
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
  }

  /* the span under a track fraction; the last span owns the right edge. */
  function spanAt(x) {
    for (let i = 0; i < spans.length; i += 1) {
      const span = spans[i]
      if (x < span.start + span.share || i === spans.length - 1) return span
    }
    return null
  }

  function jumpToBar(bar) {
    if (bar) onJump((bar.stop ?? bar.turn).index)
  }

  function endDrag(event) {
    dragging.current = false
    if (typeof event.currentTarget.releasePointerCapture !== 'function') return
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  function onPointerDown(event) {
    const x = fractionAt(event.clientX)
    if (x == null) return
    const span = spanAt(x)
    if (span?.kind === TimelineSpanKind.Unloaded) {
      onSeekSegment(span.segment)
      return
    }
    const own = span ? bars.filter((bar) => bar.span === span.key) : []
    if (!own.length) {
      /* the tail or a filtered line: clamp to the nearest loaded turn, never a load */
      jumpToBar(nearestBar(bars, x))
      return
    }
    /* inside a loaded span the press keeps the slider's rounding: the nearer bar, a half step up */
    const local = span.share > 0 ? Math.max(0, Math.min(1, (x - span.start) / span.share)) : 0
    jumpToBar(own[own.length > 1 ? Math.round(local * (own.length - 1)) : 0])
    dragging.current = true
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* synthetic pointer ids cannot be captured */ }
    }
  }

  function onPointerMove(event) {
    if (!dragging.current) return
    const x = fractionAt(event.clientX)
    if (x != null) jumpToBar(nearestBar(bars, x))
  }

  function onKeyDown(event) {
    const step = KEY_STEP[event.key]
    let target
    if (step != null) target = index + step
    else if (event.key === 'Home') target = 0
    else if (event.key === 'End') target = last
    else return
    event.preventDefault()
    jumpToBar(flat[Math.max(0, Math.min(last, target))])
  }

  return (
    <div
      ref={controlRef}
      className="txn-minimap"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, last)}
      aria-valuenow={index}
      aria-valuetext={valueText}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    >
      <span className="txn-minimap-track" aria-hidden="true">
        {spans.map((span, i) => {
          const style = { flexGrow: span.share }
          if (span.kind === TimelineSpanKind.Tail) {
            return <span key={span.key} className="txn-minimap-span txn-minimap-hollow txn-minimap-tail" style={style} />
          }
          if (span.kind === TimelineSpanKind.Unloaded) {
            const ordinal = formatInteger(span.segment + 1)
            return (
              <span
                key={span.key}
                className="txn-minimap-span txn-minimap-hollow txn-minimap-gap"
                data-segment-index={span.segment}
                title={openDirectory ? `segment ${ordinal}, not loaded` : `segment ${ordinal} of ${formatInteger(segmentCount)}, not loaded`}
                style={style}
              />
            )
          }
          const bars = perSpan.get(span.key) ?? []
          const afterGap = spans[i - 1]?.kind === TimelineSpanKind.Unloaded ? ' txn-minimap-after-gap' : ''
          if (bars.length === 0) {
            return <span key={span.key} className={'txn-minimap-span txn-minimap-filtered' + afterGap} data-segment-index={span.segment ?? undefined} style={style} />
          }
          return (
            <span key={span.key} className={'txn-minimap-span txn-minimap-span-loaded' + afterGap} data-segment-index={span.segment ?? undefined} style={style}>
              <span className="txn-minimap-span-bars">
                {bars.map((t) => (
                  <span key={t.identity ?? t.index} className={'txn-minimap-seg txn-minimap-' + segmentKind(t)} />
                ))}
              </span>
            </span>
          )
        })}
      </span>
      <span className="txn-minimap-cursor" aria-hidden="true" style={{ left: cursorPct + '%' }} />
    </div>
  )
}
