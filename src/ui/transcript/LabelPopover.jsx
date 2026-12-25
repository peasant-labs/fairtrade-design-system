import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Flag } from 'lucide-react'

/* LabelPopover — the per-turn labelling box. DUMB: the outcome/flag selections are local form
   state (seeded from `current`); on save it reports the cooked `SavedLabel` back through
   `onSave(outcome, flag)`. With an `anchorRef` it opens beside the button that asked for it, in the
   browser's top layer so no scroller clips it, and follows that button; the page behind stays
   readable and usable. Without one it is centred over its host. Closes on outside-click or Escape,
   and every way out but an outside-click gives focus back to the button. The composite renders this ONLY
   when `capabilities.canLabel` is true, so a labelling action can never fire without the
   capability. Exported as `TranscriptLabelPopover`. */

/** @typedef {import('./state-capabilities.js').SavedLabel} SavedLabel */

const OUTCOMES = [['good', 'good'], ['neutral', 'neutral'], ['bad', 'bad']]
/** The box keeps this far from its button, and from the edges of the window. */
const GAP = 8
const GUTTER = 16
const FLAGS = [['', 'none'], ['error', 'error'], ['retry-loop', 'retry loop'], ['revert', 'revert'], ['highlight', 'highlight']]

/**
 * @param {object} props
 * @param {number} [props.turnId]                                  the recorded index of the turn being labelled; never shown
 * @param {string} [props.turnLabel]                               the turn's number as the transcript shows it ("4b"); left out when the turn has none
 * @param {import('react').RefObject<HTMLElement | null>} [props.anchorRef]  the button that opened it
 * @param {SavedLabel} [props.current]                             the existing label, if any
 * @param {(outcome: SavedLabel['outcome'], flag: string) => void} [props.onSave]
 * @param {Function} [props.onClose]
 */
export default function LabelPopover({ turnId, turnLabel, anchorRef, current, onSave = () => {}, onClose = () => {} }) {
  const [outcome, setOutcome] = useState(current?.outcome || 'neutral')
  const [flag, setFlag] = useState(current?.flag || '')
  const ref = useRef(null)
  const anchored = anchorRef != null
  const title = turnLabel ? `label turn #${turnLabel}` : 'label this turn'
  const leave = () => { anchorRef?.current?.focus(); onClose() }
  useEffect(() => {
    // the button that opened it closes it too, so a press there is not an outside one
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target) && !anchorRef?.current?.contains(e.target)) onClose() }
    function onKey(e) { if (e.key === 'Escape') { anchorRef?.current?.focus(); onClose() } }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [onClose, anchorRef])
  useLayoutEffect(() => {
    const pop = ref.current, button = anchorRef?.current
    if (!pop || !button) return undefined
    pop.showPopover?.()
    pop.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true })
    let drop = 0
    // the side is chosen once, so the box keeps its place beside the turn while the reader scrolls
    const place = () => {
      const at = button.getBoundingClientRect()
      pop.style.left = `${Math.max(GUTTER, Math.min(at.right - pop.offsetWidth, document.documentElement.clientWidth - pop.offsetWidth - GUTTER))}px`
      pop.style.top = `${at.top + drop}px`
    }
    const settle = () => {
      const at = button.getBoundingClientRect(), high = pop.offsetHeight, room = document.documentElement.clientHeight - GUTTER
      const below = at.bottom + GAP, above = at.top - GAP - high
      const top = below + high <= room ? below : above >= GUTTER ? above : Math.max(GUTTER, room - high)
      drop = top - at.top
      place()
    }
    settle()
    document.addEventListener('scroll', place, true)
    window.addEventListener('resize', settle)
    return () => { document.removeEventListener('scroll', place, true); window.removeEventListener('resize', settle) }
  }, [anchorRef])
  const box = (
    <div className={'pop-card txn-label-pop' + (anchored ? ' txn-label-beside' : '')} ref={ref} role="dialog" aria-label={title} data-labelled-turn={turnId} popover={anchored ? 'manual' : undefined}>
      <div className="pop-head">
        <Flag size={14} aria-hidden="true" />
        <span className="pop-title">{title}</span>
      </div>
      <div className="pop-body">
        <div>
          <span className="txn-label-cap">outcome</span>
          <div className="bs-seg txn-label-seg">
            {OUTCOMES.map(([v, l]) => (
              <button key={v} type="button" className="bs-seg-opt" aria-pressed={outcome === v} onClick={() => setOutcome(v)}>{l}</button>
            ))}
          </div>
        </div>
        <div>
          <span className="txn-label-cap">flag</span>
          <div className="txn-label-flags">
            {FLAGS.map(([v, l]) => (
              <button key={v || 'none'} type="button" className={'chip txn-label-flag' + (flag === v ? ' txn-flag-on' : '')} aria-pressed={flag === v} onClick={() => setFlag(v)}>{l}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="pop-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={leave}>cancel</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { anchorRef?.current?.focus(); onSave(outcome, flag) }}>save label</button>
      </div>
    </div>
  )
  return anchored ? box : <div className="txn-label-scrim">{box}</div>
}
