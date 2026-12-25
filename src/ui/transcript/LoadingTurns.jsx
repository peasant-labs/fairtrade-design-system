// @ts-check
import { formatInteger } from '../format.js'
import { PublishTrack } from '../PublishProgress.jsx'
import { turnUnit } from './segments.js'

/**
 * How much of the session is here while the rest is on its way. The bar is a count of turns, never a
 * guess at the time left.
 * @param {object} props
 * @param {number} props.loaded
 * @param {number} props.total
 */
export default function LoadingTurns({ loaded, total }) {
  const count = `${formatInteger(loaded)} of ${formatInteger(total)}`
  return (
    <div className="txn-trace-loading">
      <span className="txn-trace-count tnum" role="status">loading turns {count}</span>
      <PublishTrack progress={{ done: loaded, total }} label="loaded turns" valueText={`${count} ${turnUnit(total)}`} />
    </div>
  )
}
