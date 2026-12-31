import { Check } from 'lucide-react'
import './PrivacyReview.css'

/* A quiet on/off choice inside the review (which images to show, which kinds to list): neutral ink
   with a check when on. Clay and olive stay for the two answers, amber for the way forward. */

/** @param {{ pressed: boolean, wide?: boolean, children: import('react').ReactNode, onClick: () => void }} props */
export default function ReviewToggle({ pressed, wide = false, children, onClick }) {
  return (
    <button type="button" className={`btn btn-secondary prv-toggle tnum ${wide ? 'prv-toggle-wide' : 'btn-sm'}`} aria-pressed={pressed} onClick={onClick}>
      {pressed && <Check aria-hidden="true" />}
      <span>{children}</span>
    </button>
  )
}
