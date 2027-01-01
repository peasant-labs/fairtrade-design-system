import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import TranscriptViewer from './transcript/TranscriptViewer.jsx'
import { FilesLeftOut, ShownFiles } from './ReviewFiles.jsx'
import { ReviewStrip } from './ReviewImages.jsx'
import { ReviewChoice } from './privacy-review-values.js'
import { fileChoice, hasPlaces, imageNumber, imagesOf, imagesOut, openStep, placesLeftIn, redactsSome } from './privacy-review.js'
import { plural } from './privacy-review-words.js'
import { cutTo, leaderPoints, lineBoxes, markRanges, rangeOfSpot, scrollBoxes, tagRedacted, tagTurns, textRows } from './review-marks.js'
import './PrivacyReview.css'

/* ReviewTranscript: the transcript beside a privacy review. It is the ordinary TranscriptViewer,
   driven through its own props: the open step's turn is the active turn and the position to scroll
   to, its tool call is opened, and the images a turn's tools made sit in the turn's panel slot. The
   marks are drawn in a layer over the viewer, so recorded text is never wrapped or rewritten in
   place; a redacted piece gets "[redacted]" after it as plain text in the view model.

   What this shows is the person's choice so far. The host does the redacting. */

/** The frames to wait for the viewer to finish placing the turn before the mark is brought in. */
const SETTLE_FRAMES = 60
/** The distance from the pane's top edge at which a mark is brought in, as a part of the pane. */
const MARK_AT = 0.25

/* the texts of a step's files, each with the turn it was loaded in */
const shownFiles = (step) => (step.files ?? []).flatMap((kind) => (kind.contents ?? []).map((file) => ({ kind, file, turnIndex: file.turnIndex ?? step.at?.turnIndex })))

/* the turn that belongs to a step; for the images it is the first turn that has any of them */
function stepTurn(step, data) {
  if (!step) return undefined
  if (step.files) return shownFiles(step)[0]?.turnIndex ?? step.at?.turnIndex
  if (step.at) return step.at.turnIndex
  if (step.images) return imagesOf(data, step).find((image) => image.turnIndex !== undefined)?.turnIndex
  return step.image ? data.images?.find((image) => image.id === step.image)?.turnIndex : undefined
}

/* the place of a step the transcript shows: the one the person points at, or else the step's own */
function shownPlace(step, placeId) {
  if (!step || !hasPlaces(step)) return undefined
  return step.places.find((spot) => spot.id === placeId)
    ?? step.places.find((spot) => spot.at.turnIndex === step.at?.turnIndex && spot.at.toolId === step.at?.toolId)
    ?? step.places[0]
}

/* the marks, one box per line of text, placed over the viewer's own scroller */
function useMarks({ rootRef, marks, openId, turnIndex, revision }) {
  const [boxes, setBoxes] = useState([])
  const findOpen = useRef(() => null)
  useLayoutEffect(() => {
    const root = rootRef.current
    const stream = root?.querySelector('.txn-stream')
    if (!stream) return undefined
    let frame = 0
    let found = null
    const collect = () => marks.flatMap((mark) => {
      const turn = stream.querySelector(`.txn-turnwrap[data-turn="${mark.turnIndex}"]`)
      if (!turn) return []
      const ranges = markRanges(turn, mark.text, mark.redacted)
      // of a text in many places only one is the open one; `here` is null in the other turns
      const at = mark.spots ? (mark.here === null ? -1 : rangeOfSpot(ranges, mark.spots, mark.here)) : undefined
      return [{ mark, turn, at, ranges: ranges.map((range) => ({ ...range, inside: scrollBoxes(range.whole.startContainer, stream) })) }]
    })
    findOpen.current = () => {
      found ??= collect()
      const entry = found.find(({ mark }) => mark.id === openId && mark.here !== null)
      const text = entry?.ranges[entry.at ?? 0]
      if (text) {
        const cut = (edges) => text.inside.reduce((rect, box) => cutTo(rect, box.getBoundingClientRect()), edges)
        const boxes = lineBoxes(text.whole).map(cut).filter((box) => box.right - box.left > 1 && box.bottom - box.top > 1)
        const rect = cut(text.whole.getBoundingClientRect())
        // scrolled out of sight in a box of its own: the line goes to that box, at the edge in its direction
        return { rect: boxes.length || !text.inside.length ? rect : { ...rect, left: text.inside[0].getBoundingClientRect().left }, boxes, range: text.whole, inside: text.inside }
      }
      // the images or a file of the open step, or a turn whose text the viewer draws differently
      const block = stream.querySelector('[data-review-spot]') ?? entry?.turn
      if (block) return { rect: block.getBoundingClientRect() }
      // nothing in the turn to point at: the line goes to the turn, and the viewer has already placed it
      const turn = turnIndex === undefined ? null : stream.querySelector(`.txn-turnwrap[data-turn="${turnIndex}"]`)
      return turn ? { rect: turn.getBoundingClientRect(), placed: true } : null
    }
    const measure = () => {
      found ??= collect()
      const origin = root.getBoundingClientRect()
      const clip = stream.getBoundingClientRect()
      const next = []
      const add = (range, inside, kind, id, opens = false) => {
        for (const whole of lineBoxes(range)) {
          const line = inside.reduce((edges, box) => cutTo(edges, box.getBoundingClientRect()), whole)
          if (line.right <= line.left || line.bottom <= line.top) continue
          if (line.bottom <= clip.top || line.top >= clip.bottom) continue
          next.push({ key: `${id}:${next.length}`, id, kind, opens, left: line.left - origin.left, top: line.top - origin.top, width: line.right - line.left, height: line.bottom - line.top })
        }
      }
      for (const { mark, turn, ranges, at } of found) {
        const open = mark.id === openId
        ranges.forEach(({ whole, struck, tag, inside }, index) => {
          if (tag) add(tag, inside, 'tag', mark.id)
          if (struck) add(struck, inside, 'struck', mark.id)
          const here = open && (at === undefined || at === index)
          add(whole, inside, here ? 'open' : 'other', mark.id, !open)
        })
        // text the viewer draws differently from how it was recorded cannot be found: mark its turn
        if (open && mark.here !== null && !ranges[at ?? 0]) {
          const box = turn.getBoundingClientRect()
          next.push({ key: `${mark.id}:turn`, id: mark.id, kind: 'turn', left: box.left - origin.left, top: box.top - origin.top, width: box.width, height: box.height })
        }
      }
      setBoxes((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next))
    }
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure) }
    const changed = () => { found = null; later() }
    measure()
    const mutations = new MutationObserver(changed)
    mutations.observe(stream, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'inert', 'class'] })
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(changed)
    resize?.observe(stream)
    window.addEventListener('scroll', later, true)
    return () => { cancelAnimationFrame(frame); mutations.disconnect(); resize?.disconnect(); window.removeEventListener('scroll', later, true) }
  }, [rootRef, marks, openId, turnIndex, revision])
  return { boxes, findOpen }
}

/* the thin dotted line from the open step to its place, while the person points at the step or has the
   keyboard in it. it lies over both columns, so it is placed on the page and not in the pane. */
function Leader({ rootRef, cardRef, findOpen, turnIndex }) {
  const svgRef = useRef(null)
  const [points, setPoints] = useState('')
  const draw = useCallback(() => {
    const card = cardRef.current
    const stream = rootRef.current?.querySelector('.txn-stream')
    const svg = svgRef.current
    if (!card || !stream || !svg) return
    const spot = findOpen.current()
    const drawn = stream.querySelector('.txn-turnwrap[data-turn]')?.dataset.turn
    const line = leaderPoints({
      card: card.getBoundingClientRect(),
      list: (card.closest('.prv-scroll') ?? card).getBoundingClientRect(),
      pane: stream.getBoundingClientRect(),
      spot: spot?.rect ?? null,
      boxes: spot?.boxes,
      rows: spot?.boxes?.length ? textRows(stream, spot.rect, spot.inside) : undefined,
      before: turnIndex !== undefined && turnIndex < Number(drawn),
    })
    const origin = svg.getBoundingClientRect()
    setPoints(line ? line.map(([x, y]) => `${Math.round(x - origin.left)},${Math.round(y - origin.top)}`).join(' ') : '')
  }, [rootRef, cardRef, findOpen, turnIndex])
  // the marks move whenever the transcript does, and draw this again with them
  useLayoutEffect(draw)
  useEffect(() => {
    let frame = 0
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw) }
    window.addEventListener('scroll', later, true)
    window.addEventListener('resize', later)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', later, true); window.removeEventListener('resize', later) }
  }, [draw])
  return <svg className="prv-leader" ref={svgRef} aria-hidden="true">{points && <polyline points={points} />}</svg>
}

/**
 * ReviewTranscript. Give it what `renderTranscript` of a PrivacyReview passes, and the transcript.
 *
 * @param {object} props
 * @param {import('./privacy-review.js').ReviewData} props.data
 * @param {import('./privacy-review.js').PrivacyReviewValue} props.value
 * @param {(id: string) => void} props.onOpen - a marked piece of text was pressed: open its step.
 * @param {(id: string) => void} [props.onOpenImage] - an image in a turn was pressed.
 * @param {boolean} [props.visible=true] - false while another pane covers it; it keeps its place.
 * @param {boolean} [props.narrow=false] - the phone layout: fewer images in a strip.
 * @param {string | null} [props.placeId] - of a text in many places, the one to show. Without it, the step's own.
 * @param {boolean} [props.pointing=false] - draw the line from the open step to its place.
 * @param {import('react').RefObject<HTMLElement | null>} [props.cardRef] - the open step, where that line starts.
 * @param {import('./transcript/view-model.js').TranscriptViewModel} props.viewModel
 * @param {ReadonlyArray<object> | Map<number, object> | Record<number, object>} [props.segments] - for a transcript read in segments, as TranscriptViewer takes them.
 * @param {(turn: import('./transcript/view-model.js').TurnVM) => import('react').ReactNode} [props.renderTurnPanel] - the host's own panel, above the images.
 * Every other prop goes to TranscriptViewer (directory, onLoadSegment, imageUrl, filters).
 */
export default function ReviewTranscript({ data, value, onOpen, onOpenImage, visible = true, narrow = false, placeId, pointing = false, cardRef, viewModel, segments, renderTurnPanel, ...viewer }) {
  const rootRef = useRef(null)
  const viewerRef = useRef(null)
  const { steps, images: givenImages } = data
  const images = useMemo(() => givenImages ?? [], [givenImages])
  const open = openStep(data, value)
  const openId = open?.id ?? null
  const spot = shownPlace(open, placeId)
  const turnIndex = spot ? spot.at.turnIndex : stepTurn(open, data)
  const toolId = spot ? spot.at.toolId : open?.at?.toolId
  const spotId = spot?.id

  const marks = useMemo(() => steps.flatMap((step) => {
    if (!step.at || !step.text || step.image) return []
    const mark = { id: step.id, text: step.text, turnIndex: step.at.turnIndex, redacted: redactsSome(value, step) }
    if (step.id !== openId || !hasPlaces(step)) return [mark]
    // every turn the open step's text is in; one of them has the place that is shown
    return [...new Set(step.places.map((entry) => entry.at.turnIndex))].map((turn) => ({ ...mark, turnIndex: turn, spots: step.places.filter((entry) => entry.at.turnIndex === turn), here: turn === turnIndex ? spotId : null }))
  }), [steps, value, openId, turnIndex, spotId])
  const redactedKey = JSON.stringify(marks.filter((mark) => mark.redacted).map((mark) => mark.text))
  const redacted = useMemo(() => /** @type {string[]} */ (JSON.parse(redactedKey)), [redactedKey])
  // the texts redacted only in some of their places
  const leftInKey = JSON.stringify(steps.flatMap((step) => {
    const ids = hasPlaces(step) ? placesLeftIn(value, step) : []
    return ids.length ? [[step.id, ids]] : []
  }))
  const chosen = useMemo(() => JSON.parse(leftInKey).map(([id, leftIn]) => {
    const { text, places } = steps.find((step) => step.id === id)
    return { text, places, leftIn }
  }), [steps, leftInKey])
  const shownModel = useMemo(() => (viewModel?.turns ? { ...viewModel, turns: tagTurns(viewModel.turns, redacted, chosen) } : viewModel), [viewModel, redacted, chosen])
  const shownSegments = useMemo(() => {
    if (segments == null) return undefined
    const list = segments instanceof Map ? [...segments.values()] : Object.values(segments)
    return list.map((segment) => (segment?.turns ? { ...segment, turns: tagTurns(segment.turns, redacted, chosen) } : segment))
  }, [segments, redacted, chosen])

  const [openTools, setOpenTools] = useState({})
  // the tool call that holds the open place opens with it; the person can still close it
  const [openedFor, setOpenedFor] = useState(null)
  const place = `${openId}:${spotId ?? ''}`
  if (toolId !== undefined && openedFor !== place) {
    setOpenedFor(place)
    setOpenTools((previous) => ({ ...previous, [toolId]: true }))
  }

  const { boxes, findOpen } = useMarks({ rootRef, marks, openId, turnIndex, revision: `${visible}:${redactedKey}:${leftInKey}` })

  /* the viewer brings the turn in; in a long turn the text itself can still be out of sight */
  useEffect(() => {
    if (!visible || turnIndex === undefined || typeof requestAnimationFrame === 'undefined') return undefined
    let frame = 0
    let left = SETTLE_FRAMES
    let last
    const settle = () => {
      left -= 1
      const stream = rootRef.current?.querySelector('.txn-stream')
      const top = viewerRef.current?.getScrollTop()
      const found = findOpen.current()
      if (stream && found && !found.placed && top !== undefined && top === last) {
        const pane = stream.getBoundingClientRect()
        // a long tool result scrolls by itself: first the text into its box, then the box into the pane
        for (const box of found.inside ?? []) {
          const [text, edges] = [found.range.getBoundingClientRect(), box.getBoundingClientRect()]
          if (text.top < edges.top || text.bottom > edges.bottom) box.scrollTop += text.top - edges.top - edges.height * MARK_AT
          if (text.left < edges.left || text.right > edges.right) box.scrollLeft += text.left - edges.left - edges.width * MARK_AT
        }
        const mark = findOpen.current().rect
        if (mark.top < pane.top || mark.bottom > pane.bottom) viewerRef.current.setScrollTop(top + mark.top - pane.top - pane.height * MARK_AT)
        return
      }
      last = top
      if (left > 0) frame = requestAnimationFrame(settle)
    }
    frame = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(frame)
  }, [place, turnIndex, visible, findOpen])

  const byTurn = useMemo(() => {
    const groups = new Map()
    for (const image of images) {
      if (image.turnIndex !== undefined) groups.set(image.turnIndex, [...(groups.get(image.turnIndex) ?? []), { image, number: imageNumber(data, image.id) }])
    }
    return groups
  }, [images, data])
  /* what a reader sees where the agent's files were, for the kinds that stay out */
  const filesOut = useMemo(() => new Map(steps.flatMap((step) => (step.files && step.at
    ? [[step.at.turnIndex, step.files.filter((kind) => fileChoice(value, kind) !== ReviewChoice.LeaveIn.wire)]]
    : []))), [steps, value])
  /* while their item is open, the files themselves, in the turns that loaded them */
  const filesShown = useMemo(() => {
    const places = new Map()
    for (const { kind, file, turnIndex: turn } of open?.files ? shownFiles(open) : []) {
      if (turn !== undefined) places.set(turn, [...(places.get(turn) ?? []), { kind, file: { ...file, text: tagRedacted(file.text, redacted) } }])
    }
    return places
  }, [open, redacted])
  // without their text, the line about them is the place
  const filesLine = open?.files && !filesShown.has(turnIndex) ? turnIndex : null
  const redactedImages = useMemo(() => new Set(imagesOut(data, value)), [data, value])
  // the images the open step is about: its own kind, or the kind the one image is of
  const aboutOwn = open?.images ? !!open.own : open?.image ? !!images.find((image) => image.id === open.image)?.own : null
  const panel = useCallback((turn) => {
    return (
      <>
        {renderTurnPanel?.(turn)}
        <FilesLeftOut files={filesOut.get(turn.index) ?? []} data-review-spot={turn.index === filesLine || undefined} />
        {filesShown.has(turn.index) && <ShownFiles files={filesShown.get(turn.index)} value={value} first={turn.index === turnIndex} />}
        {[true, false].map((mine) => {
          const own = (byTurn.get(turn.index) ?? []).filter(({ image }) => !!image.own === mine)
          return own.length > 0 && (
            <div className="prv-turn-images" key={String(mine)}>
              <span className="prv-label tnum">{mine ? `${plural(own.length, 'image', 'images')} you attached` : `${own[0].image.source ?? 'tools'}, ${plural(own.length, 'image', 'images')}`}</span>
              <ReviewStrip images={own} first={open?.image} redacted={redactedImages} limit={narrow ? 3 : 5} current={aboutOwn === mine && turn.index === turnIndex} onOpen={onOpenImage} />
            </div>
          )
        })}
      </>
    )
  }, [byTurn, filesOut, filesShown, filesLine, value, renderTurnPanel, redactedImages, narrow, aboutOwn, turnIndex, open?.image, onOpenImage])

  return (
    <div className="prv-tx" ref={rootRef} data-quiet={open ? 'true' : undefined}>
      <TranscriptViewer
        {...viewer}
        ref={viewerRef}
        viewModel={shownModel}
        segments={shownSegments}
        zen
        openTools={openTools}
        onOpenToolsChange={setOpenTools}
        activeTurn={turnIndex}
        initialPosition={turnIndex === undefined ? null : { kind: 'turn', turnIndex, requestKey: `review:${place}` }}
        renderTurnPanel={byTurn.size || filesOut.size || filesShown.size || renderTurnPanel ? panel : undefined}
      />
      {/* the marks repeat the open step and the list, which a keyboard and a screen reader use */}
      <div className="prv-marks" aria-hidden="true">
        {boxes.map(({ key, id, kind, opens, ...box }) => (
          <span key={key} className={`prv-mark prv-mark-${kind}`} style={box} onClick={opens ? () => onOpen(id) : undefined} />
        ))}
      </div>
      {pointing && visible && cardRef && <Leader rootRef={rootRef} cardRef={cardRef} findOpen={findOpen} turnIndex={turnIndex} />}
    </div>
  )
}
