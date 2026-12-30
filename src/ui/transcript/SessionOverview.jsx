// @ts-check
import { AlertTriangle } from 'lucide-react'
import { formatInteger } from '../format.js'
import { sessionRecords } from './SessionRecords.jsx'
import TurnStrip, { MAX_CELLS, MIN_STEPS } from './TurnStrip.jsx'

/* The first of the graphs: how the session ended, what it did, and what else was recorded about it.
   Every number is counted from the recorded turns. */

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
 * @param {SessionInsight} props.insight
 * @param {import('./view-model.js').SessionVM} props.session
 * @param {boolean} props.tokens             the session's tokens were counted
 * @param {(turn: number) => void} props.onJump
 * @param {readonly UsualComparison[] | null} [props.usual]  this session next to the reader's others
 * @param {'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'h1'} props.heading
 */
export default function SessionOverview({ insight, session, tokens, onJump, usual, heading: Heading }) {
  const { counts, ending } = insight
  const tallies = [
    { key: 'edits', n: counts.edits, unit: counts.edits === 1 ? 'edit' : 'edits' },
    { key: 'files', n: counts.files, unit: counts.files === 1 ? 'file' : 'files' },
    { key: 'commands', n: counts.commands, unit: counts.commands === 1 ? 'command' : 'commands' },
    { key: 'failed', n: counts.failed, unit: 'failed' },
  ].filter((tally) => tally.n > 0)
  const records = sessionRecords({ session, tokens })
  const tables = [
    insight.files.length > 0 && <div key="files"><Heading className="txn-ov-label">files edited most</Heading><Files insight={insight} /></div>,
    insight.commands.length > 0 && <div key="commands"><Heading className="txn-ov-label">commands run</Heading><Commands insight={insight} onJump={onJump} /></div>,
    !!usual && usual.length > 0 && <div key="usual"><Heading className="txn-ov-label">compared with your usual session</Heading><p className="txn-ov-says">the <span className="txn-ov-key" aria-hidden="true" /> mark is your usual.</p><NextToUsual rows={usual} /></div>,
    records.length > 0 && <div key="records"><Heading className="txn-ov-label">about this session</Heading><div className="txn-ov-records">{records}</div></div>,
  ].filter(Boolean)
  return (
    <>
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
      </div>
      {insight.steps.length >= MIN_STEPS && (
        <div>
          <Heading className="txn-ov-label">from start to end</Heading>
          <p className="txn-ov-says">{insight.steps.length > MAX_CELLS ? 'each block is a few user turns in a row.' : 'each block is one user turn.'}{counts.failed > 0 && ' a tall one had a failure.'}</p>
          <TurnStrip groups={insight.groups} onJump={onJump} />
        </div>
      )}
      {tables.length > 0 && <div className="txn-ov-tables">{tables}</div>}
    </>
  )
}
