import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import TranscriptViewer from './transcript/TranscriptViewer.jsx'
import { FilesLeftOut } from './ReviewFiles.jsx'
import { ReviewStrip } from './ReviewImages.jsx'
import { ReviewChoice } from './privacy-review-values.js'
import { fileChoice, openStep } from './privacy-review.js'
import { plural } from './privacy-review-words.js'
import { lineBoxes, markRanges, tagTurns } from './review-marks.js'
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

/* the turn that belongs to a step; for the images it is the first turn that has any */
function stepTurn(step, images) {
  if (!step) return undefined
  if (step.at) return step.at.turnIndex
  if (step.images) return images.find((image) => image.turnIndex !== undefined)?.turnIndex
  return step.image ? images.find((image) => image.id === step.image)?.turnIndex : undefined
}

/* the marks, one box per line of text, placed over the viewer's own scroller */
function useMarks({ rootRef, marks, openId, revision }) {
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
      return [{ mark, turn, ranges: markRanges(turn, mark.text, mark.redacted) }]
    })
    findOpen.current = () => {
      const entry = collect().find(({ mark }) => mark.id === openId)
      return entry ? (entry.ranges[0]?.whole ?? entry.turn).getBoundingClientRect() : null
    }
    const measure = () => {
      found ??= collect()
      const origin = root.getBoundingClientRect()
      const clip = stream.getBoundingClientRect()
      const next = []
      const add = (range, kind, id, opens = false) => {
        for (const line of lineBoxes(range)) {
          if (line.bottom <= clip.top || line.top >= clip.bottom) continue
          next.push({ key: `${id}:${next.length}`, id, kind, opens, left: line.left - origin.left, top: line.top - origin.top, width: line.right - line.left, height: line.bottom - line.top })
        }
      }
      for (const { mark, turn, ranges } of found) {
        const open = mark.id === openId
        for (const { whole, struck, tag } of ranges) {
          if (tag) add(tag, 'tag', mark.id)
          if (struck) add(struck, 'struck', mark.id)
          add(whole, open ? 'open' : 'other', mark.id, !open)
        }
        // text the viewer draws differently from how it was recorded cannot be found: mark its turn
        if (open && !ranges.length) {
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
  }, [rootRef, marks, openId, revision])
  return { boxes, findOpen }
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
 * @param {import('./transcript/view-model.js').TranscriptViewModel} props.viewModel
 * @param {ReadonlyArray<object> | Map<number, object> | Record<number, object>} [props.segments] - for a transcript read in segments, as TranscriptViewer takes them.
 * @param {(turn: import('./transcript/view-model.js').TurnVM) => import('react').ReactNode} [props.renderTurnPanel] - the host's own panel, above the images.
 * Every other prop goes to TranscriptViewer (directory, onLoadSegment, imageUrl, filters).
 */
export default function ReviewTranscript({ data, value, onOpen, onOpenImage, visible = true, narrow = false, viewModel, segments, renderTurnPanel, ...viewer }) {
  const rootRef = useRef(null)
  const viewerRef = useRef(null)
  const { steps, images: givenImages } = data
  const images = useMemo(() => givenImages ?? [], [givenImages])
  const open = openStep(data, value)
  const openId = open?.id ?? null
  const turnIndex = stepTurn(open, images)
  const toolId = open?.at?.toolId

  const marks = useMemo(() => steps.flatMap((step) => (step.at && step.text && !step.image
    ? [{ id: step.id, text: step.text, turnIndex: step.at.turnIndex, redacted: value.answers[step.id]?.choice === ReviewChoice.Redact.wire }]
    : [])), [steps, value.answers])
  const redactedKey = JSON.stringify(marks.filter((mark) => mark.redacted).map((mark) => mark.text))
  const redacted = useMemo(() => /** @type {string[]} */ (JSON.parse(redactedKey)), [redactedKey])
  const shownModel = useMemo(() => (viewModel?.turns ? { ...viewModel, turns: tagTurns(viewModel.turns, redacted) } : viewModel), [viewModel, redacted])
  const shownSegments = useMemo(() => {
    if (segments == null) return undefined
    const list = segments instanceof Map ? [...segments.values()] : Object.values(segments)
    return list.map((segment) => (segment?.turns ? { ...segment, turns: tagTurns(segment.turns, redacted) } : segment))
  }, [segments, redacted])

  const [openTools, setOpenTools] = useState({})
  // the open step's own tool call opens with it; the person can still close it
  const [openedFor, setOpenedFor] = useState(null)
  if (toolId !== undefined && openedFor !== openId) {
    setOpenedFor(openId)
    setOpenTools((previous) => ({ ...previous, [toolId]: true }))
  }

  const { boxes, findOpen } = useMarks({ rootRef, marks, openId, revision: `${visible}:${redactedKey}` })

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
      const mark = findOpen.current()
      if (stream && mark && top !== undefined && top === last) {
        const pane = stream.getBoundingClientRect()
        if (mark.top < pane.top || mark.bottom > pane.bottom) viewerRef.current.setScrollTop(top + mark.top - pane.top - pane.height * MARK_AT)
        return
      }
      last = top
      if (left > 0) frame = requestAnimationFrame(settle)
    }
    frame = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(frame)
  }, [openId, turnIndex, visible, findOpen])

  const byTurn = useMemo(() => {
    const groups = new Map()
    images.forEach((image, index) => {
      if (image.turnIndex === undefined) return
      groups.set(image.turnIndex, [...(groups.get(image.turnIndex) ?? []), { image, number: index + 1 }])
    })
    return groups
  }, [images])
  /* what a reader sees where the agent's files were, for the kinds that stay out */
  const filesOut = useMemo(() => new Map(steps.flatMap((step) => (step.files && step.at
    ? [[step.at.turnIndex, step.files.filter((kind) => fileChoice(value, kind) !== ReviewChoice.LeaveIn.wire)]]
    : []))), [steps, value])
  const redactedImages = useMemo(() => new Set(value.images.redacted), [value.images.redacted])
  const aboutImages = !!open?.images || !!open?.image
  const panel = useCallback((turn) => {
    const own = byTurn.get(turn.index)
    return (
      <>
        {renderTurnPanel?.(turn)}
        <FilesLeftOut files={filesOut.get(turn.index) ?? []} />
        {own && (
          <div className="prv-turn-images">
            <span className="prv-label tnum">{own[0].image.source ?? 'tools'}, {plural(own.length, 'image', 'images')}</span>
            <ReviewStrip images={own} first={open?.image} redacted={redactedImages} limit={narrow ? 3 : 5} current={aboutImages && turn.index === turnIndex} onOpen={onOpenImage} />
          </div>
        )}
      </>
    )
  }, [byTurn, filesOut, renderTurnPanel, redactedImages, narrow, aboutImages, turnIndex, open?.image, onOpenImage])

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
        initialPosition={turnIndex === undefined ? null : { kind: 'turn', turnIndex, requestKey: `review:${openId}` }}
        renderTurnPanel={byTurn.size || filesOut.size || renderTurnPanel ? panel : undefined}
      />
      {/* the marks repeat the open step and the list, which a keyboard and a screen reader use */}
      <div className="prv-marks" aria-hidden="true">
        {boxes.map(({ key, id, kind, opens, ...box }) => (
          <span key={key} className={`prv-mark prv-mark-${kind}`} style={box} onClick={opens ? () => onOpen(id) : undefined} />
        ))}
      </div>
    </div>
  )
}
