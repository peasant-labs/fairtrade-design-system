import { useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import Button from './Button.jsx'
import Checkbox from './Checkbox.jsx'
import { finishPlaces, placesLeftIn, placesWords, redactPlaces } from './privacy-review.js'
import { ReviewLabel } from './privacy-review-words.js'
import './PrivacyReview.css'

/* The places a text is in, one row each: where it stands and the words around it, with a box to tick
   to redact it there. The places the host marked as likely come first, so none hides in the fold. */

const FOLD_ABOVE = 8
/** A pointer that only passes over the rows does not move the transcript. */
const SHOW_AFTER_MS = 120

/**
 * @param {object} props
 * @param {import('./privacy-review.js').ReviewData} props.data
 * @param {import('./privacy-review.js').PrivacyReviewValue} props.value
 * @param {import('./privacy-review.js').ReviewStep} props.step
 * @param {(change: import('./privacy-review.js').ReviewChange, focus?: { card?: boolean }) => void} props.act
 * @param {(id: string) => void} props.onShow - bring this place up in the transcript.
 */
export default function ReviewPlaces({ data, value, step, act, onShow }) {
  const [unfolded, setUnfolded] = useState(false)
  const timer = useRef(null)
  const listRef = useRef(null)
  const places = step.places ?? []
  const ordered = [...places.filter((spot) => spot.likely), ...places.filter((spot) => !spot.likely)]
  const folds = places.length > FOLD_ABOVE
  const shown = folds && !unfolded ? ordered.slice(0, FOLD_ABOVE) : ordered
  const leftIn = new Set(placesLeftIn(value, step))
  const all = places.map((spot) => spot.id)
  const later = (id) => { clearTimeout(timer.current); timer.current = setTimeout(() => onShow(id), SHOW_AFTER_MS) }
  // in the list the arrows go from row to row, and no letter answers for the whole word by accident
  const onKeyDown = (event) => {
    if (event.key === 'u' || event.key === 'Tab' || event.key === 'Escape') return
    event.stopPropagation()
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    const boxes = [...listRef.current.querySelectorAll('input')]
    boxes[boxes.indexOf(event.target) + by]?.focus()
  }
  return (
    <div className="prv-places">
      <div className="prv-places-head">
        <p className="prv-text">tick the ones to redact. {placesWords(value, step)}.</p>
        <div className="prv-buttons">
          <Button type="button" size="sm" onClick={() => act(redactPlaces(value, step, all, true))}>select all</Button>
          <Button type="button" size="sm" onClick={() => act(redactPlaces(value, step, all, false))}>select none</Button>
        </div>
      </div>
      <ul className="prv-place-list" ref={listRef} aria-label="places" onKeyDown={onKeyDown} onPointerLeave={() => clearTimeout(timer.current)}>
        {shown.map((spot) => (
          <li key={spot.id} className="prv-place" onPointerEnter={() => later(spot.id)} onFocus={() => { clearTimeout(timer.current); onShow(spot.id) }}>
            <Checkbox labelClassName="prv-place-check" checked={!leftIn.has(spot.id)} onChange={(checked) => act(redactPlaces(value, step, [spot.id], checked))}>
              <span className="prv-place-words">
                <span className="prv-label">{spot.place}</span>{' '}
                <span className="prv-as-is">{spot.before}<mark>{step.text}</mark>{spot.after}</span>
              </span>
            </Checkbox>
          </li>
        ))}
      </ul>
      {folds && (
        <Button type="button" variant="ghost" size="sm" icon={unfolded ? ChevronUp : ChevronDown} aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? 'show fewer' : `show ${places.length - shown.length} more`}
        </Button>
      )}
      <Button type="button" variant="primary" className="prv-places-done" onClick={() => act(finishPlaces(data, value, step), { card: true })}>{ReviewLabel.DoneChoosing}</Button>
    </div>
  )
}
