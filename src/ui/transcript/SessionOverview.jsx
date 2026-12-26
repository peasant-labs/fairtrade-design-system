// @ts-check
import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react'
import { formatInteger } from '../format.js'
import TurnStrip from './TurnStrip.jsx'
import WholeDocumentNote from './WholeDocumentNote.jsx'

/* The band above the transcript: how the session ended and what it did, read before the body and
   scrolled past into it. Every number is counted from the recorded turns. */

/** @typedef {import('./insight.js').SessionInsight} SessionInsight */
/** @typedef {import('../analytics/session-metrics.js').UsualComparison} UsualComparison */

const ROWS = 3
const count = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${formatInteger(n)} ${n === 1 ? one : many}`

/**
 * Whether a session has enough in it for a summary to say more than its first screen does.
 * @param {SessionInsight} insight
 */
export const hasOverview = (insight) => insight.steps.length > 1 || insight.counts.edits > 0 || insight.counts.commands > 0

/** @param {{ insight: SessionInsight }} props */
function Files({ insight }) {
  const most = insight.files[0].edits
  return (
    <ul className="txn-ov-rows">
      {insight.files.slice(0, ROWS).map((file) => (
        <li key={file.path} className="txn-ov-file">
          <span className="txn-ov-name" title={file.path}>{file.leaf}</span>
          <span className="txn-ov-track"><span className="txn-ov-bar" style={{ inlineSize: `${(file.edits / most) * 100}%` }} /></span>
          <span className="txn-ov-figure tnum">{count(file.edits, 'edit', 'edits')}</span>
        </li>
      ))}
    </ul>
  )
}

/** @param {{ insight: SessionInsight, onJump: (turn: number) => void }} props */
function Commands({ insight, onJump }) {
  const { commands } = insight
  // "1 other" would take the row the last command could have had
  const shown = commands.length > ROWS ? commands.slice(0, ROWS - 1) : commands
  const rest = commands.slice(shown.length)
  return (
    <ul className="txn-ov-rows">
      {shown.map((command) => (
        <li key={command.name} className="txn-ov-command">
          <span className="txn-ov-name">{command.name}</span>
          <span className="txn-ov-figure tnum">{count(command.runs, 'run', 'runs')}</span>
          {command.failedIn.length > 0 && (
            <button type="button" className="txn-textlink txn-ov-failed tnum" onClick={() => onJump(command.failedIn[0].turn)}>
              <AlertTriangle size={14} aria-hidden="true" />
              {command.failedIn.length === 1 && command.failedIn[0].label ? `#${command.failedIn[0].label} failed` : `failed in ${count(command.failedIn.length, 'turn', 'turns')}`}
            </button>
          )}
        </li>
      ))}
      {rest.length > 0 && (
        <li className="txn-ov-command">
          <span className="txn-ov-name">{rest.length} others</span>
          <span className="txn-ov-figure tnum">{count(rest.reduce((sum, command) => sum + command.runs, 0), 'run', 'runs')}</span>
        </li>
      )}
    </ul>
  )
}

/** @param {{ rows: readonly UsualComparison[] }} props */
function NextToUsual({ rows }) {
  return (
    <ul className="txn-ov-rows">
      {rows.map((row) => (
        <li key={row.key} className="txn-ov-usual">
          <span className="txn-ov-name">{row.label}</span>
          <span className="txn-ov-scale" aria-hidden="true"><span className="txn-ov-bar" style={{ inlineSize: `${row.at * 100}%` }} /><span className="txn-ov-tick" style={{ insetInlineStart: `${row.usualAt * 100}%` }} /></span>
          <span className="txn-ov-figure tnum">{row.note}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * @param {object} props
 * @param {SessionInsight | null} props.insight  null while only a part of the session is loaded
 * @param {{ loaded: number, total: number | null, wholeDocument?: import('./whole-document.js').WholeDocument }} [props.partial]
 * @param {boolean} props.open
 * @param {(open: boolean) => void} props.onOpenChange
 * @param {(turn: number) => void} props.onJump
 * @param {readonly UsualComparison[] | null} [props.usual]  this session next to the reader's others
 * @param {'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'h1'} props.heading
 * @param {boolean} [props.card]  drawn as a card at the top of the transcript, scrolled past with the
 *   turns (a compact viewer), instead of the band above the body
 */
export default function SessionOverview({ insight, partial, open, onOpenChange, onJump, usual, heading: Heading, card = false }) {
  const placed = card ? ' txn-overview-card' : ''
  const toggle = (
    <button type="button" className="txn-textlink txn-ov-toggle" aria-expanded={open} aria-label={open ? 'hide overview' : 'show overview'} onClick={() => onOpenChange(!open)}>
      {open ? 'hide' : 'show'} {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
    </button>
  )
  if (!open || !insight) {
    return (
      <section className={'txn-overview txn-overview-line' + placed} aria-label="overview">
        <Heading className="txn-ov-label">overview</Heading>
        {open && partial && <WholeDocumentNote {...partial} />}
        {toggle}
      </section>
    )
  }
  const { counts, ending } = insight
  const tallies = [
    { key: 'edits', n: counts.edits, unit: counts.edits === 1 ? 'edit' : 'edits' },
    { key: 'files', n: counts.files, unit: counts.files === 1 ? 'file' : 'files' },
    { key: 'commands', n: counts.commands, unit: counts.commands === 1 ? 'command' : 'commands' },
    { key: 'failed', n: counts.failed, unit: 'failed' },
  ].filter((tally) => tally.n > 0)
  const compared = !!usual && usual.length > 0, edited = insight.files.length > 0
  // the band has room for two tables, and the commands are the one to leave out
  const tables = [
    edited && <div key="files"><Heading className="txn-ov-label">files edited most</Heading><Files insight={insight} /></div>,
    insight.commands.length > 0 && !(compared && edited) && <div key="commands"><Heading className="txn-ov-label">commands run</Heading><Commands insight={insight} onJump={onJump} /></div>,
    compared && <div key="usual"><Heading className="txn-ov-label">next to your other sessions <span className="txn-ov-key">your usual</span></Heading><NextToUsual rows={usual} /></div>,
  ].filter(Boolean)
  return (
    <section className={'txn-overview' + placed} aria-label="overview">
      <div className="txn-ov-lead">
        {ending && (
          <div className="txn-ov-ending">
            <Heading className="txn-ov-label">
              how it ended
              <button type="button" className="txn-textlink tnum" aria-label="go to the last reply" onClick={() => onJump(ending.turn)}>{ending.label ? `#${ending.label}` : 'open'}</button>
            </Heading>
            <p className="txn-ov-text">{ending.text}</p>
          </div>
        )}
        {tallies.length > 0 && (
          <dl className="txn-ov-tallies">
            {tallies.map((tally) => (
              <div key={tally.key} data-tally={tally.key}>
                <dt>{tally.unit}</dt>
                <dd className="tnum">{formatInteger(tally.n)}</dd>
              </div>
            ))}
          </dl>
        )}
        {toggle}
      </div>
      <TurnStrip groups={insight.groups} onJump={onJump} />
      {tables.length > 0 && <div className="txn-ov-tables">{tables}</div>}
    </section>
  )
}
