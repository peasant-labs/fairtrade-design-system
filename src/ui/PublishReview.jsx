import { AlertTriangle, Brain, CircleCheck, CircleHelp, Clock, KeyRound, List, Loader, RotateCw, ShieldCheck } from 'lucide-react'
import AgentMark from './agent-mark.jsx'
import { ReviewCopy, counted, fileWords, joinWords, kindWords, plural, remainingWords } from './privacy-review-words.js'
import './Publish.css'

/* PublishReview: the privacy part of the publish popup when the host runs a privacy review. Three
   lines say what leaves the machine (what was redacted, what is left to review, what no check
   covers), a box says what holds publishing back, and the footer offers the review first. The host
   counts, and the host decides what blocks; these parts only say it. */

/**
 * The privacy review as the publish popup shows it.
 * @typedef {object} PublishReview
 * @property {import('./privacy-review-words.js').Counted} redacted - what is redacted now ({ count: 312, one: 'detail', many: 'details' }), without what the person left in.
 * @property {{ count: number, keys?: number }} [leftIn] - already redacted details the person left in, and how many different keys are among them.
 * @property {ReadonlyArray<import('./privacy-review-words.js').Counted>} remaining - what is still to review, one entry per kind, most urgent first. Empty when nothing is left.
 * @property {number} [ownImages] - how many of the images still to review are the person's own. They stay out until the person includes them, so the line says so.
 * @property {boolean} [started] - some of it is reviewed, so the button says "continue review".
 * @property {{ redacted?: number, leftIn?: number, images?: { included: number } }} [reviewed] - the person's answers so far. Omit it when there was nothing to review.
 * @property {import('./privacy-review-words.js').Counted} [blocked] - what holds publishing back until it is reviewed ({ count: 2, one: 'possible password', many: 'possible passwords' }). The host decides; while it is set publish is off.
 * @property {{ size: string, limit: string, images?: number }} [tooLarge] - the transcript is over the size limit. Both sizes are the host's, in words ("212 MB"). Publish is off. `images` offers to review them.
 * @property {number} [newMessages] - messages recorded since the session was last harvested. A re-scan reads only what is harvested, so it does not pick them up.
 * @property {() => void} [onHarvest] - `harvest again` beside the new messages. Omit it when the app cannot do it.
 * @property {{ brand?: string, waiting?: boolean, onSelect: () => void }} [agent] - the person's own agent: its BrandMark name, whether its suggestions are awaited, and what the line's button opens.
 * @property {() => void} [onShowRedacted] - `show` beside the redacted count.
 * @property {() => void} [onReview] - `start review` or `continue review`.
 * @property {() => void} [onChange] - `change` beside a finished review.
 * @property {ReadonlyArray<ReviewedFiles>} [files] - the instruction and memory files the person's agent loaded, one entry per kind. They never hold publishing back: one nobody decided about is left out.
 * @property {() => void} [onReviewFiles] - `change` beside them: opens that item of the review.
 * @property {() => void} [onReviewImages] - `review 78 images` when the transcript is too large.
 */

/** @typedef {import('./privacy-review-words.js').LoadedFiles & { included: boolean, bySettings?: boolean }} ReviewedFiles whether one kind of file goes along, and whether a setting decided that */

const isCount = (value) => Number.isInteger(value) && value >= 0
const isCounted = (item) => !!item && isCount(item.count) && typeof item.one === 'string' && typeof item.many === 'string'

/**
 * A review the popup can state in full. Anything else keeps publishing off.
 * @param {unknown} review
 * @returns {boolean}
 */
export function isPublishReview(review) {
  if (!review || typeof review !== 'object') return false
  const { redacted, remaining, blocked, files } = /** @type {PublishReview} */ (review)
  return isCounted(redacted) && Array.isArray(remaining) && remaining.every(isCounted) && (blocked === undefined || isCounted(blocked))
    && (files === undefined || (Array.isArray(files) && files.every((kind) => typeof kind?.label === 'string' && typeof kind.included === 'boolean')))
}

/** The host holds publishing back. @param {PublishReview} review */
export const reviewHolds = (review) => !!review.blocked?.count || !!review.tooLarge

const leftToReview = (review) => review.remaining.some((item) => item.count > 0)

function reviewedWords(reviewed) {
  const parts = [
    reviewed.redacted ? `${reviewed.redacted} redacted` : null,
    reviewed.leftIn ? `${reviewed.leftIn} left in` : null,
    reviewed.images ? (reviewed.images.included ? `${plural(reviewed.images.included, 'image', 'images')} included` : 'no images included') : null,
  ].filter(Boolean)
  return `reviewed: ${parts.join(', ')}`
}

/* "instructions (e.g. CLAUDE.md) and memory left out", "includes instructions (CLAUDE.md), memory left out" */
function filesWords(files) {
  const included = files.filter((kind) => kind.included)
  const out = files.filter((kind) => !kind.included)
  const words = [
    included.length ? `includes ${joinWords(included.map((kind) => `${kind.label} (${fileWords(kind)})`))}` : null,
    out.length ? `${joinWords(out.map(kindWords))} left out` : null,
  ].filter(Boolean).join(', ')
  return files.every((kind) => kind.bySettings) ? `${words} by your settings` : words
}

/* one line: its icon, its words, and at most one action at the row's end */
function Row({ icon: Icon, tone, stack = false, action, children }) {
  return (
    <li className={['pub-row', stack ? 'pub-row-stack' : '', tone ? `pub-row-${tone}` : ''].filter(Boolean).join(' ')}>
      <Icon aria-hidden="true" />
      <span className="pub-row-text">{children}</span>
      {action}
    </li>
  )
}

const RowButton = ({ children, ...rest }) => <button type="button" className="btn btn-ghost btn-sm pub-row-action" {...rest}>{children}</button>

/**
 * What holds publishing back, or what the scan missed, above the popup's sections.
 * @param {{ review: PublishReview, verb: string }} props
 */
export function ReviewNotices({ review, verb }) {
  const { blocked, tooLarge, newMessages } = review
  return (
    <>
      {tooLarge ? (
        <p className="pub-line pub-line-alert pub-review-hold" role="status">
          <AlertTriangle aria-hidden="true" />
          <span className="pub-line-text">
            this transcript is too large to publish ({tooLarge.size}), and the limit is {tooLarge.limit}.{' '}
            {tooLarge.images ? `most of it is the ${plural(tooLarge.images, 'image', 'images')}. redact some and try again, or publish a shorter part of the session.` : 'publish a shorter part of the session.'}
          </span>
        </p>
      ) : blocked?.count ? (
        <p className="pub-line pub-line-alert pub-review-hold" role="status">
          <AlertTriangle aria-hidden="true" />
          <span className="pub-line-text">review {counted(blocked)} before you {verb}.</span>
        </p>
      ) : null}
      {newMessages ? (
        <p className="pub-line pub-line-box pub-review-new">
          <Clock aria-hidden="true" />
          <span className="pub-line-text" role="status">{newMessages === 1 ? '1 new message came in since you last harvested. it won’t' : `${newMessages} new messages came in since you last harvested. they won’t`} be published unless you harvest again.</span>
          {review.onHarvest && <button type="button" className="btn btn-secondary btn-sm pub-failure-action" onClick={review.onHarvest}>harvest again</button>}
        </p>
      ) : null}
    </>
  )
}

/**
 * What leaves the machine, in three lines, and one more when the agent loaded files of its own.
 * @param {{ review: PublishReview, titleId: string, onRescan?: () => void, disabled: boolean }} props
 */
export function ReviewSection({ review, titleId, onRescan, disabled }) {
  const { redacted, leftIn, remaining, reviewed, agent, files } = review
  const left = leftToReview(review)
  return (
    <section className="pub-section pub-review-section" aria-labelledby={titleId}>
      <div className="pub-section-head">
        <p className="pub-section-title" id={titleId}>what leaves your machine</p>
        {onRescan && (
          <button type="button" className="btn btn-ghost btn-sm pub-rescan" onClick={onRescan} disabled={disabled}>
            <RotateCw aria-hidden="true" /> re-scan
          </button>
        )}
      </div>
      <ul className="pub-rows">
        <Row icon={ShieldCheck} action={review.onShowRedacted && <RowButton aria-label="show what is redacted" onClick={review.onShowRedacted} disabled={disabled}>show</RowButton>}>
          {counted(redacted)} redacted{leftIn?.count ? `, ${leftIn.count} left in` : ''}
          {leftIn?.count && leftIn.keys ? <> (includes <span className="pub-row-key"><KeyRound aria-hidden="true" /> {leftIn.keys === 1 ? 'a key' : `${leftIn.keys} keys`}</span>)</> : null}
        </Row>
        {left ? (
          <Row icon={List}>{remainingWords(remaining)} to review {review.ownImages ? `(not redacted, but ${review.ownImages === 1 ? 'the image you attached stays' : `the ${review.ownImages} images you attached stay`} out)` : '(not redacted)'}</Row>
        ) : reviewed ? (
          <Row icon={CircleCheck} tone="ok" action={review.onChange && <RowButton aria-label="change what you reviewed" onClick={review.onChange} disabled={disabled}>change</RowButton>}>{reviewedWords(reviewed)}</Row>
        ) : (
          <Row icon={CircleCheck} tone="ok">nothing to review</Row>
        )}
        {files?.length ? (
          <Row icon={Brain} action={review.onReviewFiles && <RowButton aria-label={`change whether ${joinWords(files.map(kindWords))} go along`} onClick={review.onReviewFiles} disabled={disabled}>change</RowButton>}>{filesWords(files)}</Row>
        ) : null}
        <Row icon={CircleHelp} stack action={agent && (
          <RowButton onClick={agent.onSelect} disabled={disabled}>
            {agent.waiting ? <><Loader className="pub-spin" aria-hidden="true" /> waiting for your agent</> : <><AgentMark brand={agent.brand} /> use your agent</>}
          </RowButton>
        )}>{ReviewCopy.NotChecked}</Row>
      </ul>
    </section>
  )
}

/**
 * The footer's buttons: the review first while something is left, publishing once nothing is.
 * @param {{ review: PublishReview, verb: string, publishLabel: string, blocked: boolean, onPublish: () => void, onClose: () => void }} props
 */
export function ReviewActions({ review, verb, publishLabel, blocked, onPublish, onClose }) {
  const { tooLarge } = review
  const holds = reviewHolds(review)
  const left = leftToReview(review)
  const cancel = <button type="button" className="btn btn-ghost pub-review-cancel" onClick={onClose}>cancel</button>
  const reviewLabel = tooLarge?.images && review.onReviewImages
    ? `review ${plural(tooLarge.images, 'image', 'images')}`
    : left ? (review.started ? 'continue review' : 'start review') : null
  const onReview = tooLarge?.images && review.onReviewImages ? review.onReviewImages : review.onReview
  // the review leads whenever there is one to do; publishing stays one step away unless the host holds it
  const leads = reviewLabel !== null && typeof onReview === 'function'
  return (
    <>
      {cancel}
      <button type="button" className={`btn ${leads ? 'btn-secondary' : 'btn-primary'} pub-primary`} disabled={blocked} aria-disabled={blocked ? 'true' : undefined} onClick={onPublish}>
        {leads && left && !holds ? `${verb} without reviewing` : publishLabel}
      </button>
      {leads && <button type="button" className="btn btn-primary pub-review-start" onClick={onReview}>{reviewLabel}</button>}
    </>
  )
}
