// @ts-check
import { formatCount, formatInteger } from '../format.js'

/** @typedef {import('./view-model.js').SessionVM} SessionVM */

const counted = (/** @type {number} */ n, /** @type {string} */ one) => `${formatInteger(n)} ${one}${n === 1 ? '' : 's'}`

/**
 * What was recorded about a session beside its harness, time and turns. The summary
 * shows it; a viewer without one keeps it on the line under the title. A figure that was not
 * recorded is left out, never shown as unknown or as zero.
 * @param {{ session: SessionVM, tokens: boolean }} props  `tokens`: the session's tokens were counted
 */
export default function SessionRecords({ session, tokens }) {
  const { git } = session
  const commits = git?.commits?.length ?? 0
  const lines = git && (git.insertions != null || git.deletions != null)
  const split = tokens ? [[session.tokensIn, 'tokens in'], [session.tokensOut, 'tokens out']].filter(([count]) => count) : []
  return (
    <>
      {session.model && <span className="txn-fact txn-fact-name">{session.model}</span>}
      {tokens && <span className="txn-fact tnum">{formatCount(session.totalTokens)} tokens</span>}
      {git?.author && <span className="txn-fact txn-fact-name">by {git.author}</span>}
      {session.inputSubmissionCount != null && <span className="txn-fact tnum">{counted(session.inputSubmissionCount, 'prompt')}</span>}
      {session.toolCallCount != null && <span className="txn-fact tnum">{counted(session.toolCallCount, 'tool call')}</span>}
      {split.length > 0 && <span className="txn-fact tnum">{split.map(([count, name]) => `${formatCount(/** @type {number} */ (count))} ${name}`).join(', ')}</span>}
      {commits > 0 && <span className="txn-fact tnum">{counted(commits, 'commit')}</span>}
      {(git?.filesChanged != null || lines) && (
        <span className="txn-fact tnum">
          {git?.filesChanged != null && `${counted(git.filesChanged, 'file')} changed `}
          {lines && <><span className="txn-churn-add">+{formatInteger(git.insertions ?? 0)}</span> <span className="txn-churn-del">−{formatInteger(git.deletions ?? 0)}</span></>}
        </span>
      )}
    </>
  )
}
