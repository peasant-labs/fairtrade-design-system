// @ts-check
import { formatInteger } from '../format.js'
import { turnUnit } from './segments.js'
import { WholeDocumentStatus } from './whole-document.js'

/**
 * Says how much of a session is loaded, and offers the rest. A number worked out from a part of a
 * session is never shown without it.
 * @param {object} props
 * @param {string} [props.lead]    what the reader is missing, before the count
 * @param {number} props.loaded
 * @param {number | null} props.total
 * @param {import('./whole-document.js').WholeDocument} [props.wholeDocument]
 */
export default function WholeDocumentNote({ lead, loaded, total, wholeDocument }) {
  const status = wholeDocument?.status.wire
  const loading = status === WholeDocumentStatus.Loading.wire
  const failed = status === WholeDocumentStatus.Failed.wire
  const count = total != null
    ? `${formatInteger(loaded)} of ${formatInteger(total)} ${turnUnit(total)} are loaded.`
    : `${formatInteger(loaded)} ${turnUnit(loaded)} loaded so far.`
  return (
    <p className="txn-whole tnum" role="status">
      <span>{lead ? `${lead} ` : ''}{failed ? 'could not load the rest.' : count}</span>
      {wholeDocument && (
        <button type="button" className="txn-textlink" disabled={loading} onClick={() => wholeDocument.load()}>
          {loading ? 'loading the rest…' : failed ? 'try again' : 'load the rest'}
        </button>
      )}
    </p>
  )
}
