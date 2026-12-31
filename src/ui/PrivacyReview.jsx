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
import ReviewToggle from './review-toggle.jsx'
import { ReviewChoice, ReviewPane } from './privacy-review-values.js'
import { ReviewCopy, ReviewLabel, plural, positionWords } from './privacy-review-words.js'
import {
  answeredFiles, chooseGroup, chooseStep, clearStep, finishImages, groupHas, imageWords, includeImages, includesImages, isDecided, lineText,
  leaveDetailIn, moveStep, openStep, openStepById, orderedSteps, redactImage, redactedImageCount, resultWords,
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
/** More steps than this draw one continuous bar instead of a part each. */
const BAR_PARTS = 20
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
 */

/**
 * The person's agent, as the review shows it.
 * @typedef {object} ReviewAgent
 * @property {string} [brand] - its BrandMark name; without a known one the bot icon is drawn.
 * @property {boolean} [waiting] - the prompt was copied and suggestions are awaited.
 * @property {() => void} onAsk - `use your agent to review`.
 * @property {() => void} [onStopWaiting]
 */

function Progress({ total, done, openIndex, extra }) {
  const continuous = total > BAR_PARTS
  return (
    <div className="prv-head">
      <div className="prv-head-row">
        <h2 className="prv-title tnum">{openIndex >= 0 ? positionWords(openIndex + 1, total) : total ? `all ${total} reviewed` : 'nothing to review'}</h2>
        {extra}
      </div>
      {total > 0 && (
        <div className={continuous ? 'prv-bar is-one' : 'prv-bar'} role="progressbar" aria-label="review progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done.filter(Boolean).length} aria-valuetext={`${done.filter(Boolean).length} of ${total} done`}>
          {continuous
            ? <span className="prv-bar-part is-done" style={{ inlineSize: `${(done.filter(Boolean).length / total) * 100}%` }} />
            : done.map((ready, index) => <span key={index} className={['prv-bar-part', ready ? 'is-done' : '', index === openIndex ? 'is-current' : ''].filter(Boolean).join(' ')} />)}
        </div>
      )}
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

function ImagesAnswer({ data, value, narrow, act }) {
  const images = useMemo(() => data.images ?? [], [data.images])
  const redacted = redactedImageCount(data, value)
  const inGrid = value.pane === ReviewPane.Images.wire
  const touched = redacted > 0 || value.images.reviewed.length > 0
  const numbered = useMemo(() => images.map((image, index) => ({ image, number: index + 1 })), [images])
  const off = useMemo(() => new Set(value.images.redacted), [value.images.redacted])
  // focus goes on with the review when it moves on, and stays on the button when it does not
  const include = (all) => {
    const change = includeImages(data, value, all)
    act(change, { card: openStep(data, change.value)?.id !== openStep(data, value)?.id })
  }
  return (
    <>
      <p className="prv-text">{touched ? `${imageWords(images.length, redacted)}.` : 'screenshots and pictures your agent’s tools made.'} images you pasted into your own messages aren’t published.</p>
      {!narrow && !inGrid && <ReviewStrip images={numbered} redacted={off} limit={4} />}
      <div className="prv-pick">
        <Button type="button" variant="redact" pressed={includesImages(data, value, false)} onClick={() => include(false)}>include none</Button>
        <Button type="button" variant="include" pressed={includesImages(data, value, true)} onClick={() => include(true)}>include all</Button>
        <ReviewToggle wide pressed={inGrid} onClick={() => act(showPane(value, inGrid ? ReviewPane.Transcript.wire : ReviewPane.Images.wire))}>review one by one</ReviewToggle>
      </div>
      {inGrid && <Button type="button" variant="primary" onClick={() => act(finishImages(data, value), { card: true })}>done with images</Button>}
    </>
  )
}

/* where a piece of text is: "a person’s full name, in user #2 and 5 other places." */
function placeWords(step) {
  const others = (step.count ?? 1) - 1
  const where = step.place ? `in ${step.place}${others > 0 ? ` and ${others} other ${others === 1 ? 'place' : 'places'}` : ''}` : others > 0 ? `in ${others + 1} places` : ''
  const words = [step.reason, where].filter(Boolean).join(', ')
  return words && `${words}.`
}

function StepCard({ data, value, step, number, total, kind, narrow, act, onAlways, cardRef }) {
  const answer = value.answers[step.id]
  const text = stepText(data, step)
  const decided = isDecided(data, value, step)
  const steps = orderedSteps(data)
  const others = steps.some((entry) => entry.id !== step.id && !isDecided(data, value, entry))
  const picture = step.image ? (data.images ?? []).findIndex((image) => image.id === step.image) : -1
  const choose = (choice) => act(chooseStep(data, value, step.id, choice.wire), { card: true })
  const where = placeWords(step)
  return (
    <div className="prv-card" ref={cardRef} tabIndex={-1} role="group" aria-label={`${positionWords(number, total)}: ${kind}, ${text}`}>
      <div className="prv-card-head">
        <span className="prv-number is-current tnum">{number}</span>
        {step.agent !== undefined && <AgentTag brand={step.agent} named />}
        <span className="prv-label">{kind}</span>
      </div>
      <p className={text.length > LONG_TEXT ? 'prv-value is-long' : 'prv-value'}>{text}</p>
      {step.images ? <ImagesAnswer data={data} value={value} narrow={narrow} act={act} /> : step.files ? <FilesAnswer data={data} value={value} step={step} act={act} /> : (
        <>
          {picture >= 0 && <ReviewStrip images={[{ image: data.images[picture], number: picture + 1 }]} redacted={new Set(value.images.redacted)} limit={1} />}
          {where && <p className="prv-text">{where}</p>}
          {step.common && (
            <p className="prv-note prv-box">
              <AlertTriangle aria-hidden="true" />
              <span>this is a common word. redacting it covers all {step.count ?? 1} places, like “{step.common.example}”.</span>
            </p>
          )}
          <div className="prv-pick">
            <Button type="button" variant="redact" pressed={answer?.choice === ReviewChoice.Redact.wire} onClick={() => choose(ReviewChoice.Redact)}>redact</Button>
            <Button type="button" variant="include" pressed={answer?.choice === ReviewChoice.LeaveIn.wire} onClick={() => choose(ReviewChoice.LeaveIn)}>leave in</Button>
          </div>
        </>
      )}
      <div className="prv-card-foot">
        {step.images || step.image || step.files ? <span /> : (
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
  const several = steps.length > 1
  const heading = several ? group.label : group.one ?? group.label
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
          <button type="button" className="prv-link" onClick={() => act(showPane(value, listing ? ReviewPane.Transcript.wire : ReviewPane.Redacted.wire), { pane: !listing })}>{listing ? 'back to the transcript' : 'show them'}</button>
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
          <span>this is a common word. it is in this transcript {step.count ?? 1} times, like “{step.common.example}”. your later transcripts will have gaps wherever someone writes it.</span>
        </p>
      )}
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
  const [largeId, setLargeId] = useState(null)
  const [said, setSaid] = useState({ turn: 0, words: '' })
  const steps = useMemo(() => orderedSteps(data), [data])
  const done = steps.map((step) => isDecided(data, value, step))
  const open = openStep(data, value)
  const openId = open?.id ?? null
  const openIndex = open ? steps.indexOf(open) : -1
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
    return <StepCard key={step.id} data={data} value={value} step={step} number={steps.indexOf(step) + 1} total={steps.length} kind={group?.one ?? group?.label ?? ''} narrow={phone} act={act} onAlways={setAsking} cardRef={cardRef} />
  }
  const listToggle = phone && open ? (
    <Button type="button" size="sm" icon={listOpen ? X : List} aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>{listOpen ? 'close' : ReviewLabel.ShowAll}</Button>
  ) : null

  const column = (
    <div className="prv-column" onKeyDown={onKeyDown}>
      <Progress total={steps.length} done={done} openIndex={openIndex} extra={listToggle} />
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
            <button type="button" ref={continueRef} className={`btn ${open ? 'btn-secondary' : 'btn-primary'}`} onClick={onContinue}>{ReviewLabel.Continue}</button>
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
            {renderTranscript({ data, value, onOpen: (id) => act(openStepById(data, value, id), { card: true }), onOpenImage: setLargeId, visible: pane === ReviewPane.Transcript.wire && !(phone && showsList), narrow: phone })}
          </section>
          {pane === ReviewPane.Images.wire && (
            <ReviewImageGrid images={data.images ?? []} redacted={value.images.redacted} onRedact={(id, redact) => act(redactImage(data, value, id, redact))} onOpen={setLargeId} onBack={toTranscript} />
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
      {asking && (
        <AlwaysDialog
          step={asking}
          onClose={() => setAsking(null)}
          onAll={() => { setAsking(null); act(chooseStep(data, value, asking.id, ReviewChoice.Redact.wire, { always: true }), { card: true }) }}
          onHere={() => { setAsking(null); act(chooseStep(data, value, asking.id, ReviewChoice.Redact.wire, { always: false }), { card: true }) }}
        />
      )}
      <ReviewImageDialog images={data.images ?? []} openId={largeId} redacted={value.images.redacted} onRedact={(id, redact) => act(redactImage(data, value, id, redact))} onOpen={setLargeId} onClose={() => setLargeId(null)} />
    </div>
  )
}
