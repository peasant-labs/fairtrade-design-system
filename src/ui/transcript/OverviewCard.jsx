// @ts-check
import { ChevronDown, ChevronUp } from 'lucide-react'
import SessionOverview from './SessionOverview.jsx'
import WholeDocumentNote from './WholeDocumentNote.jsx'

/** @typedef {import('react').ComponentProps<typeof SessionOverview>} OverviewProps */

/**
 * The first line in the transcript's own scroller, so it scrolls away with the turns. It says how
 * much of a session is loaded, at every width and without a press. Once every turn is here, a compact
 * viewer offers the overview in its place, closed, and it opens where it stands.
 * @param {object} props
 * @param {OverviewProps['insight'] | null} props.insight  null while only a part of the session is loaded
 * @param {{ loaded: number, total: number | null, wholeDocument?: import('./whole-document.js').WholeDocument }} [props.partial]
 * @param {boolean} props.open
 * @param {(open: boolean) => void} props.onOpenChange
 * @param {Omit<OverviewProps, 'insight' | 'heading'>} props.overview
 * @param {OverviewProps['heading']} props.heading
 */
export default function OverviewCard({ insight, partial, open, onOpenChange, overview, heading: Heading }) {
  const card = 'txn-overview txn-overview-card'
  const line = `${card} txn-overview-line`
  if (!insight) return partial ? <section className={line} aria-label="overview"><WholeDocumentNote {...partial} /></section> : null
  const head = (
    <>
      <Heading className="txn-ov-label">overview</Heading>
      <button type="button" className="txn-textlink txn-ov-toggle" aria-expanded={open} aria-label={open ? 'hide overview' : 'show overview'} onClick={() => onOpenChange(!open)}>
        {open ? 'hide' : 'show'} {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
    </>
  )
  if (!open) return <section className={line} aria-label="overview">{head}</section>
  return (
    <section className={card} aria-label="overview">
      <div className="txn-overview-line">{head}</div>
      <SessionOverview insight={insight} heading={Heading} {...overview} />
    </section>
  )
}
