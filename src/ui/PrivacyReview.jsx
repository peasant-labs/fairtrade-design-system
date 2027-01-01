import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, ChevronUp, List, Loader, X } from 'lucide-react'
import AgentMark from './agent-mark.jsx'
import { AgentOffer, AgentReviewButton } from './AgentReview.jsx'
import { Kbd } from './Avatar.jsx'
import Button from './Button.jsx'
import Checkbox from './Checkbox.jsx'
import Dialog from './Dialog.jsx'
import RedactedList from './RedactedList.jsx'
import { ReviewImageDialog, ReviewImageGrid, ReviewStrip } from './ReviewImages.jsx'
import { FilesAnswer } from './ReviewFiles.jsx'
import ReviewPlaces from './ReviewPlaces.jsx'
import ReviewToggle from './review-toggle.jsx'
import { ReviewChoice, ReviewPane } from './privacy-review-values.js'
import { ReviewCopy, ReviewLabel, joinWords, plural, positionWords } from './privacy-review-words.js'
import {
  answeredFiles, chooseGroup, choosePlaces, chooseStep, clearStep, coversAll, finishImages, groupHas, hasPlaces,
  imageNumber, imagesOf, imagesOut, imageWords, includeImages, includesImages, isDecided, leaveDetailIn,
  lineText, moveStep, openStep, openStepById, orderedSteps, redactedImageCount, redactImage, resultWords,
  reviewCounts, showPane, skipStep, stepText, stopAlways, undoReview,
} from './privacy-review.js'
import './PrivacyReview.css'

/* PrivacyReview (.prv-*): the review before publishing, one step at a time, beside the transcript.
   The host gives what there is to review and keeps the person's answers (`value`); every change comes
   back through `onChange`. One step is open; the finished ones fold to a line each. Choosing goes on
   to the next undecided step, and everything can be undone.

   The host decides what is possibly a password, what a common word is and what blocks publishing.
   Recorded text is always drawn as text, in its own case. */

/** More steps than this in one group show a few around the open one. */
const FOLD_ABOVE = 8
const FOLDED_ROWS = 4
/** More steps than this give the bar a piece for each kind, so every piece can still be hit. */
const BAR_PARTS = 12
/** Longer text than this is set a size smaller, so it stays readable as one thing. */
const LONG_TEXT = 30
/** Below this width of its own the review takes the phone layout. */
const PHONE_WIDTH = 768

/** @typedef {import('./privacy-review.js').ReviewData} ReviewData */
/** @typedef {import('./privacy-review.js').PrivacyReviewValue} PrivacyReviewValue */

/**
 * What `renderTranscript` is called with: hand it on to a ReviewTranscript.
 * @typedef {object} ReviewTranscriptProps
 * @property {ReviewData} data
 * @property {PrivacyReviewValue} value
 * @property {(id: string) => void} onOpen
 * @property {(id: string) => void} onOpenImage
 * @property {boolean} visible
 * @property {boolean} narrow
 * @property {string | null} placeId - of a text in many places, the one the person points at.
 * @property {boolean} pointing - the person points at the open step, or has the keyboard in it.
 * @property {import('react').RefObject<HTMLElement | null>} cardRef - the open step.
 */

/**
 * The person's agent, as the review shows it.
 * @typedef {object} ReviewAgent
 * @property {string} [brand] - its BrandMark name; without a known one the bot icon is drawn.
 * @property {boolean} [waiting] - the prompt was copied and suggestions are awaited.
 * @property {() => void} onAsk - `use your agent to review`.
 * @property {() => void} [onStopWaiting]
 */

/* what a piece of the bar stands for: a step, or a whole kind once there are too many steps to hit */
function barPieces(data, value, steps) {
  if (steps.length <= BAR_PARTS) {
    return steps.map((step, index) => {
      const kind = data.groups.find((group) => group.id === step.group)
      const decided = isDecided(data, value, step)
      return { id: step.id, opens: step.id, holds: [step.id], size: 1, part: decided ? 1 : 0, name: [index + 1, kind?.one ?? kind?.label, stepText(data, step), decided ? resultWords(data, value, step) : null].filter(Boolean).join(', ') }
    })
  }
  return data.groups.flatMap((group) => {
    const own = steps.filter((step) => step.group === group.id)
    if (!own.length) return []
    const left = own.filter((step) => !isDecided(data, value, step))
    return [{ id: group.id, opens: (left[0] ?? own[0]).id, holds: own.map((step) => step.id), size: own.length, part: 1 - left.length / own.length, name: `${group.label}, ${own.length - left.length} of ${own.length} done` }]
  })
}

/* the bar is one stop for the keyboard; the left and right arrows go along it */
function ProgressBar({ data, value, steps, openId, onOpen }) {
  const [at, setAt] = useState(null)
  const pieces = barPieces(data, value, steps)
  const current = pieces.findIndex((piece) => piece.holds.includes(openId))
  const stop = Math.min(at ?? Math.max(0, current), pieces.length - 1)
  const done = steps.filter((step) => isDecided(data, value, step)).length
  const onKeyDown = (event) => {
    const to = { ArrowRight: stop + 1, ArrowLeft: stop - 1, Home: 0, End: pieces.length - 1 }[event.key]
    if (to === undefined || !pieces[to]) return
    event.preventDefault()
    setAt(to)
    event.currentTarget.children[to].focus()
  }
  return (
    <div className="prv-bar" role="toolbar" aria-label={`review progress, ${done} of ${steps.length} done`} onKeyDown={onKeyDown} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setAt(null) }}>
      {pieces.map((piece, index) => (
        <button
          type="button" key={piece.id} className="prv-bar-part" style={{ flexGrow: piece.size }} tabIndex={index === stop ? 0 : -1}
          aria-label={piece.name} title={piece.name} aria-current={index === current ? 'step' : undefined}
          onFocus={() => setAt(index)} onClick={() => onOpen(piece.opens)}
        >
          <span className="prv-bar-piece"><span className="prv-bar-done" style={{ inlineSize: `${piece.part * 100}%` }} /></span>
        </button>
      ))}
    </div>
  )
}

function Progress({ data, value, steps, openId, extra, onOpen }) {
  const openIndex = steps.findIndex((step) => step.id === openId)
  return (
    <div className="prv-head">
      <div className="prv-head-row">
        <h2 className="prv-title tnum">{openIndex >= 0 ? positionWords(openIndex + 1, steps.length) : steps.length ? `all ${steps.length} reviewed` : 'nothing to review'}</h2>
        {extra}
      </div>
      {steps.length > 0 && <ProgressBar data={data} value={value} steps={steps} openId={openId} onOpen={onOpen} />}
    </div>
  )
}

const AgentTag = ({ brand, named = false }) => <span className="prv-agent"><AgentMark brand={brand} />{!named && <span className="prv-sr">suggested by your agent, </span>}</span>

function StepRow({ data, value, step, number, onOpen, onUndo }) {
  const decided = isDecided(data, value, step)
  const text = decided ? lineText(data, step) : stepText(data, step)
  return (
    <li className={decided ? 'prv-row is-done' : 'prv-row'}>
      <button type="button" className="prv-row-open" onClick={onOpen}>
        <span className="prv-number tnum">{decided ? <Check aria-hidden="true" /> : number}</span>{' '}
        <span className="prv-row-text">{step.agent !== undefined && <AgentTag brand={step.agent} />}{text}</span>{' '}
        {decided ? <span className="prv-label tnum">{resultWords(data, value, step)}</span> : <ChevronRight className="prv-row-go" aria-hidden="true" />}
      </button>
      {decided && (!step.files || answeredFiles(value, step)) && <Button type="button" variant="ghost" size="sm" className="prv-row-undo" aria-label={`undo, ${text}`} onClick={onUndo}>undo</Button>}
    </li>
  )
}

function ImagesAnswer({ data, value, step, narrow, act }) {
  const numbered = useMemo(() => imagesOf(data, step).map((image, index) => ({ image, number: index + 1 })), [data, step])
  const off = useMemo(() => new Set(imagesOut(data, value)), [data, value])
  const inGrid = value.pane === ReviewPane.Images.wire
  const touched = numbered.some(({ image }) => value.images.redacted.includes(image.id) || value.images.reviewed.includes(image.id))
  const start = step.own ? 'pictures you pasted or attached. if you don’t choose, they’re left out.' : 'screenshots and pictures your agent’s tools made.'
  // focus goes on with the review when it moves on, and stays on the button when it does not
  const include = (all) => {
    const change = includeImages(data, value, step, all)
    act(change, { card: openStep(data, change.value)?.id !== openStep(data, value)?.id })
  }
  return (
    <>
      <p className="prv-text">{touched ? `${imageWords(numbered.length, redactedImageCount(data, value, step))}.` : start}</p>
      {!narrow && !inGrid && <ReviewStrip images={numbered} redacted={off} limit={4} />}
      <div className="prv-pick">
        <Button type="button" variant="redact" pressed={includesImages(data, value, step, false)} onClick={() => include(false)}>include none</Button>
        <Button type="button" variant="include" pressed={includesImages(data, value, step, true)} onClick={() => include(true)}>include all</Button>
        <ReviewToggle wide pressed={inGrid} onClick={() => act(showPane(value, inGrid ? ReviewPane.Transcript.wire : ReviewPane.Images.wire))}>review one by one</ReviewToggle>
      </div>
      {inGrid && <Button type="button" variant="primary" onClick={() => act(finishImages(data, value, step), { card: true })}>done with images</Button>}
    </>
  )
}

/* where a piece of text is: "a person’s full name, in user #2 and 5 other places." */
function placeWords(step) {
  const others = (step.count ?? step.places?.length ?? 1) - 1
  const where = step.place ? `in ${step.place}${others > 0 ? ` and ${others} other ${others === 1 ? 'place' : 'places'}` : ''}` : others > 0 ? `in ${others + 1} places` : ''
  const words = [step.reason, where].filter(Boolean).join(', ')
  return words && `${words}.`
}

function StepCard({ data, value, step, number, total, kind, narrow, act, onAlways, onPoint, onPlace, cardRef }) {
  const answer = value.answers[step.id]
  const text = stepText(data, step)
  const decided = isDecided(data, value, step)
  const steps = orderedSteps(data)
  const others = steps.some((entry) => entry.id !== step.id && !isDecided(data, value, entry))
  const picture = step.image ? (data.images ?? []).findIndex((image) => image.id === step.image) : -1
  const choose = (choice) => act(chooseStep(data, value, step.id, choice.wire), { card: true })
  const where = placeWords(step)
  const many = hasPlaces(step)
  const choosing = value.choosing?.id === step.id
  const covers = (choice) => !choosing && coversAll(value, step, choice.wire)
  return (
    <div
      className="prv-card" ref={cardRef} tabIndex={-1}
      onPointerEnter={() => onPoint({ over: step.id })} onPointerLeave={() => onPoint({ over: null })}
      onFocus={(event) => { if (event.target.matches(':focus-visible')) onPoint({ keys: step.id }) }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onPoint({ keys: null }) }}
      role="group" aria-label={`${positionWords(number, total)}: ${kind}, ${text}`}
    >
      <div className="prv-card-head">
        <span className="prv-number is-current tnum">{number}</span>
        {step.agent !== undefined && <AgentTag brand={step.agent} named />}
        <span className="prv-label">{kind}</span>
      </div>
      <p className={text.length > LONG_TEXT && !step.files ? 'prv-value is-long' : 'prv-value'}>{step.files ? joinWords(step.files.map((entry) => entry.label)) : text}</p>
      {step.images ? <ImagesAnswer data={data} value={value} step={step} narrow={narrow} act={act} /> : step.files ? <FilesAnswer data={data} value={value} step={step} act={act} /> : (
        <>
          {picture >= 0 && <ReviewStrip images={[{ image: data.images[picture], number: imageNumber(data, step.image) }]} redacted={new Set(imagesOut(data, value))} limit={1} />}
          {where && <p className="prv-text">{where}</p>}
          {step.common && !choosing && (
            <p className="prv-note prv-box">
              <AlertTriangle aria-hidden="true" />
              <span>this is a common word. redacting it covers all {step.count ?? step.places?.length ?? 1} places, like “{step.common.example}”.</span>
            </p>
          )}
          <div className="prv-pick">
            <Button type="button" variant="redact" pressed={covers(ReviewChoice.Redact)} onClick={() => choose(ReviewChoice.Redact)}>{many ? `redact all ${step.places.length}` : 'redact'}</Button>
            <Button type="button" variant="include" pressed={covers(ReviewChoice.LeaveIn)} onClick={() => choose(ReviewChoice.LeaveIn)}>{many ? 'leave all in' : 'leave in'}</Button>
            {many && <ReviewToggle wide pressed={choosing || (!!answer && !covers(ReviewChoice.Redact) && !covers(ReviewChoice.LeaveIn))} onClick={() => act(choosePlaces(data, value, step))}>{ReviewLabel.Choose}</ReviewToggle>}
          </div>
          {choosing && <ReviewPlaces data={data} value={value} step={step} act={act} onShow={onPlace} />}
        </>
      )}
      <div className="prv-card-foot">
        {step.images || step.image || step.files || choosing ? <span /> : (
          <Checkbox labelClassName="prv-always" checked={!!answer?.always} onChange={(checked) => (checked ? onAlways(step) : act(stopAlways(data, value, step.id)))}>{ReviewLabel.Always}</Checkbox>
        )}
        <span className="prv-buttons">
          {number > 1 && <Button type="button" variant="ghost" size="sm" icon={ArrowLeft} onClick={() => act(openStepById(data, value, steps[number - 2].id), { card: true })}>back</Button>}
          {(!decided || others) && <Button type="button" variant="ghost" size="sm" icon={ArrowRight} onClick={() => act(skipStep(data, value), { card: true })}>{decided ? 'next' : 'skip'}</Button>}
        </span>
      </div>
    </div>
  )
}

function StepGroup({ data, value, group, steps, openId, renderCard, act }) {
  const [unfolded, setUnfolded] = useState(false)
  const all = orderedSteps(data)
  const folds = steps.length > FOLD_ABOVE
  const at = Math.max(0, steps.findIndex((step) => step.id === openId))
  const from = folds && !unfolded ? Math.max(0, Math.min(at - 1, steps.length - FOLDED_ROWS)) : 0
  const shown = folds && !unfolded ? steps.slice(from, from + FOLDED_ROWS) : steps
  // the images have an answer of their own for each kind
  const several = steps.length > 1 && !steps.some((step) => step.images)
  const heading = steps.length > 1 ? group.label : group.one ?? group.label
  const id = useId()
  return (
    <section className="prv-group" aria-labelledby={id}>
      <div className="prv-group-head">
        <h3 className="prv-group-title" id={id}>{heading}{folds && <> <span className="tnum">{steps.length}</span></>}</h3>
        {several && (
          <div className="prv-buttons" role="group" aria-label={`all ${group.label}`}>
            {[[ReviewChoice.Redact, 'redact', 'redact all'], [ReviewChoice.LeaveIn, 'include', 'leave all in']].map(([choice, variant, label]) => (
              <Button key={choice.wire} type="button" size="sm" variant={variant} pressed={groupHas(data, value, group.id, choice.wire)} onClick={() => act(chooseGroup(data, value, group.id, choice.wire))}>{label}</Button>
            ))}
          </div>
        )}
        {group.note && steps.some((step) => !isDecided(data, value, step)) && <p className="prv-group-note">{group.note}</p>}
      </div>
      <ol className="prv-rows">
        {shown.map((step) => (step.id === openId && renderCard
          ? <li key={step.id}>{renderCard(step)}</li>
          : <StepRow key={step.id} data={data} value={value} step={step} number={all.indexOf(step) + 1} onOpen={() => act(openStepById(data, value, step.id), { card: true })} onUndo={() => act(clearStep(data, value, step.id), { card: true })} />))}
      </ol>
      {folds && (
        <Button type="button" variant="ghost" size="sm" className="prv-more" icon={unfolded ? ChevronUp : ChevronDown} aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? 'show fewer' : `show ${steps.length - shown.length} more`}
        </Button>
      )}
    </section>
  )
}

/* the agent is still reading: said at the end of the list, where what it suggests will be */
function AgentReading({ onStop }) {
  return (
    <div className="prv-wait">
      <p className="prv-note prv-waiting">
        <Loader className="prv-spin" aria-hidden="true" />
        <span>your agent is still reading. its suggestions will be added here.</span>
      </p>
      {onStop && <Button type="button" variant="ghost" size="sm" onClick={onStop}>stop waiting</Button>}
    </div>
  )
}

/* what was already redacted, and what no check covers */
function QuietTail({ data, value, agent, act }) {
  const total = (data.redacted ?? []).reduce((sum, detail) => sum + detail.count, 0)
  const left = reviewCounts(data, value).leftIn.count
  const listing = value.pane === ReviewPane.Redacted.wire
  return (
    <div className="prv-tail">
      {total > 0 && (
        <p className="prv-text">
          {left ? `${plural(total - left, 'detail is', 'details are')} redacted, and you left ${left} in.` : `${plural(total, 'detail was', 'details were')} already redacted.`}{' '}
          <button type="button" className="prv-link" onClick={() => act(showPane(value, listing ? ReviewPane.Transcript.wire : ReviewPane.Redacted.wire), { pane: !listing })}>{listing ? ReviewLabel.BackToTranscript : 'show them'}</button>
        </p>
      )}
      <p className="prv-text">{agent ? <AgentOffer /> : `${ReviewCopy.NotChecked}.`}</p>
      {agent && <AgentReviewButton brand={agent.brand} onClick={agent.onAsk} />}
    </div>
  )
}

function AlwaysDialog({ step, onClose, onAll, onHere }) {
  return (
    <Dialog
      open
      size="wide"
      className="prv-dialog prv-dialog-small"
      labelId="prv-always-title"
      title={ReviewLabel.AlwaysQuestion}
      onClose={onClose}
      footer={(
        <div className="prv-dialog-foot">
          {step.common
            ? <><Button type="button" onClick={onAll}>redact in all</Button><Button type="button" variant="primary" onClick={onHere}>{ReviewLabel.OnlyHere}</Button></>
            : <><Button type="button" variant="ghost" onClick={onClose}>cancel</Button><Button type="button" variant="primary" onClick={onAll}>redact in all</Button></>}
        </div>
      )}
    >
      <p className="prv-text">peasant will redact <span className="prv-as-is">“{step.text}”</span> in everything you publish from now on, in every project. what you already published won’t change. you can remove it in settings, under “your own patterns”.</p>
      {step.common && (
        <p className="prv-note prv-box is-risk">
          <AlertTriangle aria-hidden="true" />
          <span>this is a common word. it is in this transcript {step.count ?? step.places?.length ?? 1} times, like “{step.common.example}”. your later transcripts will have gaps wherever someone writes it.</span>
        </p>
      )}
    </Dialog>
  )
}

/* publishing while the agent still reads would go without what it has not suggested yet */
function StillReadingDialog({ onClose, onContinue }) {
  return (
    <Dialog
      open
      size="wide"
      className="prv-dialog prv-dialog-small"
      labelId="prv-reading-title"
      title={ReviewLabel.StillReading}
      onClose={onClose}
      footer={(
        <div className="prv-dialog-foot">
          <Button type="button" onClick={onContinue}>{ReviewLabel.Anyway}</Button>
          <Button type="button" variant="primary" onClick={onClose}>{ReviewLabel.Wait}</Button>
        </div>
      )}
    >
      <p className="prv-text">if you publish now, you won’t see its suggestions.</p>
    </Dialog>
  )
}

/* the review's own width decides its layout, so it is right in a narrow host as well as on a phone */
function usePhone(ref, fixed) {
  const [phone, setPhone] = useState(false)
  useLayoutEffect(() => {
    const node = ref.current
    if (fixed !== undefined || !node) return undefined
    const update = () => { if (node.clientWidth) setPhone(node.clientWidth < PHONE_WIDTH) }
    update()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref, fixed])
  return fixed ?? phone
}

/**
 * PrivacyReview: the step-by-step review and the pane beside it.
 *
 * @param {object} props
 * @param {ReviewData} props.data - what there is to review. The kinds, their words and their order are the host's.
 * @param {PrivacyReviewValue} props.value - the person's review so far, from `startReview()`. JSON-safe.
 * @param {(value: PrivacyReviewValue) => void} props.onChange
 * @param {(props: ReviewTranscriptProps) => import('react').ReactNode} props.renderTranscript - draws the transcript, usually `(p) => <ReviewTranscript viewModel={vm} {...p} />`.
 * @param {number} [props.messages] - how many messages the transcript has, for the pane's heading.
 * @param {ReadonlyArray<import('./privacy-review.js').RedactedCategory>} [props.categories] - the plain words for the kinds in `data.redacted`.
 * @param {ReviewAgent} [props.agent] - omit it and the review does not offer the person's agent.
 * @param {() => void} props.onContinue - `continue to publish`; the host opens the publish popup.
 * @param {boolean} [props.phone] - fixes the layout; without it the review's own width decides.
 * @param {string} [props.className]
 */
export default function PrivacyReview({ data, value, onChange, renderTranscript, messages, categories = [], agent, onContinue, phone: phoneProp, className = '' }) {
  const rootRef = useRef(null)
  const cardRef = useRef(null)
  const continueRef = useRef(null)
  const paneRef = useRef(null)
  const listRef = useRef(null)
  const focusNext = useRef(null)
  const phone = usePhone(rootRef, phoneProp)
  const [listOpen, setListOpen] = useState(false)
  const [asking, setAsking] = useState(null)
  const [leaving, setLeaving] = useState(false)
  const [pointed, setPointed] = useState({ over: null, keys: null })
  const onPoint = (change) => setPointed((now) => ({ ...now, ...change }))
  const [place, setPlace] = useState({ step: null, id: null })
  const [largeId, setLargeId] = useState(null)
  const [said, setSaid] = useState({ turn: 0, words: '' })
  const steps = useMemo(() => orderedSteps(data), [data])
  const open = openStep(data, value)
  const openId = open?.id ?? null
  const out = useMemo(() => imagesOut(data, value), [data, value])
  // the grid shows the images of the open step; one large image goes through its own kind
  const gridImages = imagesOf(data, open?.images ? open : {})
  const largeImages = imagesOf(data, data.images?.find((image) => image.id === largeId) ?? {})
  const { pane } = value
  // with no step open there is nothing to dock, so a phone shows the list
  const showsList = !phone || listOpen || (!open && pane === ReviewPane.Transcript.wire)

  const act = (change, focus = {}) => {
    if (change.said) setSaid(({ turn }) => ({ turn: turn + 1, words: change.said }))
    const changes = change.value !== value
    // when the value changes, focus waits for the host to hand the new one back, however long it takes
    const wanted = focus.card ? 'card' : focus.pane && phone ? 'pane' : null
    focusNext.current = wanted && { place: wanted, after: changes ? value : undefined }
    if (wanted) setListOpen(false)
    if (changes) onChange(change.value)
  }

  // focus follows what the person did, never what arrived by itself. every render looks: the value it
  // waits for can come back in any of them
  useLayoutEffect(() => {
    const wanted = focusNext.current
    if (!wanted || wanted.after === value) return
    focusNext.current = null
    const target = wanted.place === 'pane' ? paneRef.current?.querySelector('.prv-back') : cardRef.current ?? continueRef.current
    target?.focus({ preventScroll: true })
  })

  // suggestions arrive by themselves and make the count grow, so that is said, and nothing moves
  const suggested = steps.filter((step) => step.agent !== undefined).length
  const [heard, setHeard] = useState(suggested)
  if (suggested !== heard) {
    setHeard(suggested)
    if (suggested > heard) setSaid(({ turn }) => ({ turn: turn + 1, words: `your agent added ${plural(suggested - heard, 'suggestion', 'suggestions')}. ${steps.length} to review` }))
  }

  // the open step stays in sight in the list, whole when it fits, also when it grows
  useEffect(() => {
    const list = listRef.current
    const card = cardRef.current
    if (!list || !card || !list.contains(card)) return undefined
    const bringIn = () => {
      const box = list.getBoundingClientRect()
      const rect = card.getBoundingClientRect()
      if (rect.top < box.top || rect.height > box.height) list.scrollTop += rect.top - box.top
      else if (rect.bottom > box.bottom) list.scrollTop += rect.bottom - box.bottom
    }
    bringIn()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(bringIn)
    observer.observe(card)
    return () => observer.disconnect()
  }, [openId, phone, listOpen, pane])

  const onKeyDown = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
    // the transcript beside it listens on the page for the same keys; they are the review's here
    if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation()
    if (event.target.matches('input:not([type="checkbox"]), textarea, select')) return
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    const choice = { r: ReviewChoice.Redact, l: ReviewChoice.LeaveIn }[event.key]
    // the list itself scrolls with the arrows; anywhere else in it they move between steps
    if (by && event.target !== listRef.current) {
      event.preventDefault()
      act(moveStep(data, value, by), { card: true })
    } else if (event.key === 'u') {
      event.preventDefault()
      act(undoReview(data, value), { card: true })
    } else if (choice && open && !open.images && !open.files) {
      event.preventDefault()
      const same = value.answers[open.id]?.choice === choice.wire
      act(same ? skipStep(data, value) : chooseStep(data, value, open.id, choice.wire), { card: true })
    }
  }

  const card = (step) => {
    const group = data.groups.find((entry) => entry.id === step.group)
    return <StepCard key={step.id} data={data} value={value} step={step} number={steps.indexOf(step) + 1} total={steps.length} kind={group?.one ?? group?.label ?? ''} narrow={phone} act={act} onAlways={setAsking} onPoint={onPoint} onPlace={(id) => setPlace({ step: step.id, id })} cardRef={cardRef} />
  }
  const listToggle = phone && open ? (
    <Button type="button" size="sm" icon={listOpen ? X : List} aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>{listOpen ? 'close' : ReviewLabel.ShowAll}</Button>
  ) : null

  const column = (
    <div className="prv-column" onKeyDown={onKeyDown}>
      <Progress data={data} value={value} steps={steps} openId={openId} extra={listToggle} onOpen={(id) => act(openStepById(data, value, id), { card: true })} />
      {showsList && (
        <>
          <div className="prv-scroll" ref={listRef} tabIndex={0} role="region" aria-label="what to review">
            {data.groups.map((group) => {
              const own = steps.filter((step) => step.group === group.id)
              return own.length ? <StepGroup key={group.id} data={data} value={value} group={group} steps={own} openId={openId} renderCard={phone ? null : card} act={act} /> : null
            })}
            {agent?.waiting && <AgentReading onStop={agent.onStopWaiting} />}
            <QuietTail data={data} value={value} agent={agent} act={act} />
          </div>
          <div className="prv-column-foot">
            <button type="button" ref={continueRef} className={`btn ${open ? 'btn-secondary' : 'btn-primary'}`} onClick={() => (agent?.waiting ? setLeaving(true) : onContinue())}>{ReviewLabel.Continue}</button>
          </div>
        </>
      )}
    </div>
  )

  const toTranscript = () => act(showPane(value, ReviewPane.Transcript.wire), { card: true })
  return (
    <div className={['prv', phone ? 'is-phone' : '', className].filter(Boolean).join(' ')} ref={rootRef} role="group" aria-label="privacy review">
      <div className="prv-columns">
        {column}
        <div className="prv-side" ref={paneRef} hidden={phone && showsList}>
          {/* the transcript keeps its place and what is loaded while another pane covers it */}
          <section className="prv-pane" aria-label="transcript" hidden={pane !== ReviewPane.Transcript.wire}>
            <header className={phone ? 'prv-sr' : 'prv-pane-head'}><h3 className="prv-label tnum">transcript{messages === undefined ? '' : `, ${plural(messages, 'message', 'messages')}`}</h3></header>
            {renderTranscript({ data, value, onOpen: (id) => act(openStepById(data, value, id), { card: true }), onOpenImage: setLargeId, visible: pane === ReviewPane.Transcript.wire && !(phone && showsList), narrow: phone, placeId: place.step === openId ? place.id : null, pointing: !phone && openId !== null && (pointed.over === openId || pointed.keys === openId), cardRef })}
          </section>
          {pane === ReviewPane.Images.wire && (
            <ReviewImageGrid images={gridImages} redacted={out} onRedact={(id, redact) => act(redactImage(data, value, id, redact))} onOpen={setLargeId} onBack={toTranscript} />
          )}
          {pane === ReviewPane.Redacted.wire && (
            <RedactedList details={data.redacted ?? []} categories={categories} leftIn={value.leftIn} onLeaveIn={(id, leave) => act(leaveDetailIn(data, value, id, leave))} onBack={toTranscript} />
          )}
        </div>
        {phone && !showsList && open && pane !== ReviewPane.Redacted.wire && <div className="prv-dock" onKeyDown={onKeyDown}>{card(open)}</div>}
      </div>
      {!phone && (
        <div className="prv-keys" aria-label="keys in the list to review" role="group">
          <span><Kbd>r</Kbd> redact</span>
          <span><Kbd>l</Kbd> leave in</span>
          <span><Kbd>up</Kbd> <Kbd>down</Kbd> move</span>
          <span><Kbd>u</Kbd> undo</span>
        </div>
      )}
      <p className="prv-sr" role="status"><span key={said.turn}>{said.words}</span></p>
      {leaving && <StillReadingDialog onClose={() => setLeaving(false)} onContinue={() => { setLeaving(false); onContinue() }} />}
      {asking && (
        <AlwaysDialog
          step={asking}
          onClose={() => setAsking(null)}
          onAll={() => { setAsking(null); act(chooseStep(data, value, asking.id, ReviewChoice.Redact.wire, { always: true }), { card: true }) }}
          onHere={() => { setAsking(null); act(chooseStep(data, value, asking.id, ReviewChoice.Redact.wire, { always: false }), { card: true }) }}
        />
      )}
      <ReviewImageDialog images={largeImages} openId={largeId} redacted={out} onRedact={(id, redact) => act(redactImage(data, value, id, redact))} onOpen={setLargeId} onClose={() => setLargeId(null)} />
    </div>
  )
}
