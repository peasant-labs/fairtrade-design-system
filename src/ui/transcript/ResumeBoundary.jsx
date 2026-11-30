import { ChevronDown, ChevronRight, History } from 'lucide-react'
import { useId, useState } from 'react'
import { parseEarlierHistoryState } from './earlier-history-state.js'

/* TranscriptResumeBoundary - an inline resume provenance boundary in the single timeline.

   Marks where a resumed session's earlier history meets the current run, rendered directly
   before the row carrying `resumeBoundary`. Names the EarlierHistoryState (both its
   reader-facing label and the wire state name) and places its explanation behind a real
   disclosure button. When an outline shell signals `resumeBoundary: true` before the
   segment delivers the exact state, it renders a static outline boundary row. */

/** @typedef {import('./earlier-history-state.js').ParsedEarlierHistoryState} ParsedEarlierHistoryState */
/** @typedef {import('@peasant-labs/schema').EarlierHistoryState} WireEarlierHistoryState */

/**
 * @param {object} props
 * @param {ParsedEarlierHistoryState | WireEarlierHistoryState | boolean | null} [props.state]
 * @param {boolean} [props.open]        controlled disclosure state; omit to let the row own it
 * @param {(open: boolean) => void} [props.onToggle] called with the next state whenever the disclosure changes
 */
export default function TranscriptResumeBoundary({ state, open: openProp, onToggle }) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const controlled = openProp !== undefined
  const open = controlled ? !!openProp : uncontrolledOpen
  const setOpen = (next) => {
    if (!controlled) setUncontrolledOpen(next)
    if (onToggle) onToggle(next)
  }
  const bodyId = useId()
  if (!state) return null

  if (state === true) {
    return (
      <div className="txn-resume" role="note" data-resume-boundary="outline">
        <div className="txn-resume-head-row">
          <span className="txn-resume-head txn-resume-head-static">
            <History size={14} aria-hidden="true" />
            <span className="txn-resume-label">resumed session</span>
          </span>
        </div>
      </div>
    )
  }

  const parsed = typeof state === 'string' ? parseEarlierHistoryState(state) : state
  const wire = typeof parsed?.wire === 'string' && parsed.wire.length > 0 ? parsed.wire : undefined
  const stateKey = wire ?? 'unrecognized'
  const label = parsed?.label ?? 'unknown history state'
  const explanation = parsed?.explanation

  return (
    <div className="txn-resume" role="note" data-resume-boundary={stateKey}>
      <div className="txn-resume-head-row">
        {explanation ? (
          <button
            type="button"
            className="txn-resume-head"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen(!open)}
          >
            {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            <History size={14} aria-hidden="true" />
            <span className="txn-resume-label">resumed session</span>
            <span className="txn-resume-state">{label}</span>
            {wire && <span className="txn-resume-wire mono">({wire})</span>}
          </button>
        ) : (
          <span className="txn-resume-head txn-resume-head-static">
            <History size={14} aria-hidden="true" />
            <span className="txn-resume-label">resumed session</span>
            <span className="txn-resume-state">{label}</span>
            {wire && <span className="txn-resume-wire mono">({wire})</span>}
          </span>
        )}
      </div>
      {explanation && (
        <div id={bodyId} hidden={!open} className="txn-resume-body">
          <p className="txn-resume-explanation">{explanation}</p>
        </div>
      )}
    </div>
  )
}
