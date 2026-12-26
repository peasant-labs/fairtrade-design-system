import { isHarness } from '@peasant-labs/schema'
import { ProviderIcon } from './ProviderIcon.jsx'
import './TranscriptRowTitle.css'

/* TranscriptRowTitle: the first cell of a one-line transcript row. The harness's mark leads, the
   host's own title follows, and a state that is worth saying sits beside it. In a table too narrow
   for columns the state takes its own line under the title, where neither squeezes the other.

   The mark carries the harness's name for a screen reader. A harness this version does not know
   leaves its place empty, so the titles under each other still line up. */

/**
 * @typedef {object} TranscriptRowTitleProps
 * @property {string | null} [harness] the wire harness, as the host received it.
 * @property {import('react').ReactNode} title the host's title, usually its link; it keeps its own case.
 * @property {import('react').ReactNode} [status] a state worth saying, such as a `PublishStateLabel`. The ordinary state goes unsaid.
 */

/**
 * Attributes it does not name, such as an id or a host's data attributes, go on its own box.
 *
 * @param {TranscriptRowTitleProps & Omit<import('react').HTMLAttributes<HTMLDivElement>, 'title'>} props
 */
export default function TranscriptRowTitle({ harness = null, title, status = null, className = '', ...rest }) {
  return (
    <div className={['trow', className].filter(Boolean).join(' ')} {...rest}>
      <span className="trow-mark">{isHarness(harness) && <ProviderIcon harness={harness} accent label />}</span>
      <div className="trow-line">
        <div className="trow-title">{title}</div>
        {status != null && status !== false && <div className="trow-status">{status}</div>}
      </div>
    </div>
  )
}
