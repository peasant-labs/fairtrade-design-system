import { useState } from 'react'
import { ArrowLeft, ChevronDown, ChevronUp, Eye } from 'lucide-react'
import Button from './Button.jsx'
import Dialog from './Dialog.jsx'
import ReviewToggle from './review-toggle.jsx'
import { ReviewLabel, leaveInName } from './privacy-review-words.js'
import './PrivacyReview.css'

/* RedactedList: what was redacted before the review began. A row can be left in for this transcript;
   one the host marks (a key) asks first. The categories and their plain words come from the host. */

/** A category longer than this shows its first few rows and a button for the rest. */
const FOLD_ABOVE = 8
const FOLDED_ROWS = 4

/** @typedef {import('./privacy-review.js').RedactedDetail} RedactedDetail */
/** @typedef {import('./privacy-review.js').RedactedCategory} RedactedCategory */

const total = (details) => details.reduce((sum, detail) => sum + detail.count, 0)

function DetailRow({ detail, leftIn, onChange }) {
  return (
    <tr role="row" className={leftIn ? 'prv-red-row is-left-in' : 'prv-red-row'}>
      <td role="cell" className="mono">{detail.text}</td>
      <td role="cell">
        {leftIn
          ? <span className={detail.asksFirst ? 'prv-state is-risk' : 'prv-state'}><Eye aria-hidden="true" />will be published</span>
          : <span className="mono prv-replacement">{detail.replacement}</span>}
      </td>
      <td role="cell" className="prv-red-count tnum">{detail.count}<span className="prv-red-found"> found</span></td>
      <td role="cell" className="prv-red-act">
        <Button type="button" size="sm" variant={leftIn ? 'ghost' : 'include'} aria-label={leftIn ? `undo, ${detail.text}` : leaveInName(detail.text)} onClick={onChange}>{leftIn ? 'undo' : 'leave in'}</Button>
      </td>
    </tr>
  )
}

/**
 * @param {object} props
 * @param {ReadonlyArray<RedactedDetail>} props.details
 * @param {ReadonlyArray<RedactedCategory>} props.categories - in the order they are shown, with the host's plain words ("keys", "paths", "emails").
 * @param {ReadonlyArray<string>} props.leftIn - the ids of the rows left in.
 * @param {(id: string, leaveIn: boolean) => void} props.onLeaveIn
 * @param {() => void} [props.onBack] - `back to transcript`; without it no button is drawn.
 */
export default function RedactedList({ details, categories, leftIn, onLeaveIn, onBack }) {
  const [only, setOnly] = useState(null)
  const [unfolded, setUnfolded] = useState([])
  const [asking, setAsking] = useState(null)
  const off = new Set(leftIn)
  const stray = details.find((detail) => !categories.some((category) => category.id === detail.category))
  if (stray) throw new TypeError(`RedactedList: detail ${JSON.stringify(stray.id)} has category ${JSON.stringify(stray.category)}, which has no label in categories.`)
  const shown = categories.filter((category) => (only === null || category.id === only) && details.some((detail) => detail.category === category.id))
  const change = (detail) => {
    if (off.has(detail.id)) onLeaveIn(detail.id, false)
    else if (detail.asksFirst) setAsking(detail)
    else onLeaveIn(detail.id, true)
  }
  return (
    <section className="prv-pane" aria-label="already redacted">
      <header className="prv-pane-head">
        {onBack && <Button size="sm" icon={ArrowLeft} type="button" className="prv-back" onClick={onBack}>{ReviewLabel.BackToTranscript}</Button>}
        <div className="prv-buttons" role="group" aria-label="type">
          <ReviewToggle pressed={only === null} onClick={() => setOnly(null)}>all {total(details)}</ReviewToggle>
          {categories.map((category) => (
            <ReviewToggle key={category.id} pressed={only === category.id} onClick={() => setOnly(category.id)}>{category.label} {total(details.filter((detail) => detail.category === category.id))}</ReviewToggle>
          ))}
        </div>
      </header>
      <div className="prv-scroll prv-red" tabIndex={0} role="region" aria-label="already redacted details">
        <p>already redacted. “leave in” publishes it as it is, in this transcript only.</p>
        {/* the roles are spelled out: the narrow layout stacks the rows, which can cost a table its meaning */}
        <table role="table" className="prv-red-table">
          <thead role="rowgroup">
            <tr role="row"><th role="columnheader" scope="col">in your session</th><th role="columnheader" scope="col">readers see</th><th role="columnheader" scope="col" className="prv-red-count">instances found</th><th role="columnheader" scope="col"><span className="prv-sr">change</span></th></tr>
          </thead>
          {shown.map((category) => {
            const rows = details.filter((detail) => detail.category === category.id)
            const folds = rows.length > FOLD_ABOVE
            const open = !folds || unfolded.includes(category.id)
            // a row that is left in stays in sight whatever is folded
            const visible = open ? rows : rows.filter((detail, index) => index < FOLDED_ROWS || off.has(detail.id))
            const rest = rows.length - visible.length
            return (
              <tbody role="rowgroup" key={category.id}>
                {visible.map((detail) => <DetailRow key={detail.id} detail={detail} leftIn={off.has(detail.id)} onChange={() => change(detail)} />)}
                {folds && (open || rest > 0) && (
                  <tr role="row" className="prv-red-more">
                    <td role="cell" colSpan={4}>
                      <Button type="button" variant="ghost" size="sm" icon={open ? ChevronUp : ChevronDown} aria-expanded={open} onClick={() => setUnfolded((ids) => (open ? ids.filter((id) => id !== category.id) : [...ids, category.id]))}>
                        {open ? `show fewer ${category.label}` : `show ${rest} more ${category.label}`}
                      </Button>
                    </td>
                  </tr>
                )}
              </tbody>
            )
          })}
        </table>
      </div>
      <Dialog
        open={asking !== null}
        size="wide"
        className="prv-dialog prv-dialog-small"
        labelId="prv-key-title"
        title={ReviewLabel.KeyQuestion}
        onClose={() => setAsking(null)}
        footer={(
          <div className="prv-dialog-foot">
            <Button type="button" onClick={() => setAsking(null)}>cancel</Button>
            <Button type="button" variant="danger" onClick={() => { onLeaveIn(asking.id, true); setAsking(null) }}>leave it in</Button>
          </div>
        )}
      >
        <pre className="prv-pre">{asking?.text}</pre>
        <p className="prv-text">everyone who can open the transcript will be able to read the whole key. if it still works, they can use it.</p>
      </Dialog>
    </section>
  )
}
