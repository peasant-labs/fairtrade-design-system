import { useEffect, useRef, useState } from 'react'
import { Copy, Loader } from 'lucide-react'
import AgentMark from './agent-mark.jsx'
import Button from './Button.jsx'
import Dialog from './Dialog.jsx'
import { ReviewCopy, ReviewLabel, plural } from './privacy-review-words.js'
import './PrivacyReview.css'

/* AgentReview: asking the person's own agent to read the transcript and suggest things to redact. The
   host writes the prompt and knows whether suggestions are awaited; these parts say so, and copy. */

const COPIED = 'copied'
const COPY_FAILED = 'could not copy. select the text and copy it.'
const SAID_MS = 3500

/**
 * AgentReviewButton: `use your agent to review`, led by the agent's own mark.
 * @param {object} props
 * @param {string} [props.brand] - the BrandMark name of the agent the session was recorded with; without a known one the bot icon is drawn.
 * @param {() => void} props.onClick
 */
export function AgentReviewButton({ brand, onClick }) {
  return <button type="button" className="btn btn-secondary btn-sm" onClick={onClick}><AgentMark brand={brand} /> use your agent to review</button>
}

/** What the check cannot see, and what to do about it. */
export const AgentOffer = () => <><b>peasant</b> {ReviewCopy.AgentOffer}</>

/* where the suggestions show up: beside the transcript, or on a phone, where there is no left, just the review */
const InTheReview = () => <><span className="prv-if-wide">in the review on the left</span><span className="prv-if-narrow">in your review</span></>

/**
 * The dialog's waiting line: nothing yet, or how many suggestions are here while the agent still reads.
 * @param {{ received?: number }} props
 */
function AgentWaiting({ received = 0 }) {
  return (
    <p className="prv-note prv-waiting" role="status">
      <Loader className="prv-spin" aria-hidden="true" />
      <span>
        {received
          ? `${plural(received, 'suggestion', 'suggestions')} so far. your agent is still reading.`
          : <>waiting for your agent’s suggestions. they’ll show up <InTheReview />.</>}
      </span>
    </p>
  )
}

/**
 * AgentReviewDialog: the prompt to paste, then the wait.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {string} props.agentName - where to paste it, in its own case ("Claude Code").
 * @param {string} props.prompt - the whole prompt, from the host. Shown and copied exactly as given.
 * @param {boolean} [props.waiting=false] - the prompt was copied and suggestions are awaited.
 * @param {number} [props.received=0] - the suggestions that have arrived so far.
 * @param {() => void} [props.onCopied] - the prompt is on the clipboard; the host starts waiting.
 * @param {() => void} props.onCarryOn - `keep reviewing`: close this and go on with the review.
 */
export function AgentReviewDialog({ open, onClose, agentName, prompt, waiting = false, received = 0, onCopied, onCarryOn }) {
  const [said, setSaid] = useState('')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    let words = COPIED
    try {
      await navigator.clipboard.writeText(prompt)
      onCopied?.()
    } catch {
      words = COPY_FAILED
    }
    setSaid(words)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setSaid(''), SAID_MS)
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="wide"
      className="prv-dialog"
      labelId="prv-agent-title"
      title="use your agent to review"
      footer={(
        <div className="prv-dialog-foot">
          <span className="prv-foot-start prv-said" role="status">{said}</span>
          {waiting
            ? <><Button type="button" icon={Copy} onClick={copy}>copy again</Button><Button type="button" variant="primary" onClick={onCarryOn}>{ReviewLabel.KeepReviewing}</Button></>
            : <Button type="button" variant="primary" icon={Copy} onClick={copy}>copy</Button>}
        </div>
      )}
    >
      {!waiting && <p className="prv-text"><AgentOffer /></p>}
      <div className="prv-stack">
        <p className="prv-text">paste this into {agentName}:</p>
        {/* it scrolls and can be selected by hand where the clipboard is not allowed */}
        <pre className="prv-pre" tabIndex={0} aria-label="the prompt">{prompt}</pre>
      </div>
      {waiting ? <AgentWaiting received={received} /> : <p className="prv-text">its suggestions will show up <InTheReview />.</p>}
    </Dialog>
  )
}
