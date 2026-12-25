import { useRef, useState } from 'react'
import {
  TriangleAlert,
  RotateCw,
  Coins,
  ChevronDown,
  ChevronRight,
  Tag,
  Check,
  MessageSquare,
  Waypoints,
  Hash,
  CornerDownRight,
  X,
  Box,
  Upload,
  FileText,
} from 'lucide-react'
import DiffView from '../DiffView.jsx'
import { ProviderIcon } from '../ProviderIcon.jsx'
import { ChangeBinding } from '@peasant-labs/schema'
import { assertChangeDetailPayloadEnums, assertChangeDiffPayloadEnums } from './types.js'
import { formatCost, formatCount, formatDate } from '../format.js'

/* ChangeDetail — the lifted "one line of work, told in full" surface, lifted from the demo
   GraphMap.jsx ChangeDetailView and parameterised onto the cooked ChangeDetailPayload: a
   one sentence whose numbers jump to the files and the sessions, a signal band, the totals that
   somebody counted, per-file LAZY diffs (the separate ChangeDiffPayload, fetched on expand) with per-hunk
   conversation attribution rendered onto the kit <DiffView>, and an inline annotation chip + popover.

   tokens only, square, hairline, lowercase chrome, both themes free. amber is scarce (the proof
   jump + the open annotation), red (--danger) only on rule-break signals. */

const STATUS_LABEL = { M: 'changed', A: 'added', D: 'deleted', R: 'renamed' }
const STATUS_TONE = { A: 'chip-ok', M: '', D: 'chip-err', R: 'chip-warn' }
const KIND_TO_TYPE = { context: 'ctx', add: 'add', del: 'del' }

/** branch → an editorial title ("feat/map-review-contribute" → "Map review contribute"). */
function titleFromBranch(branch) {
  const leaf = branch.split('/').pop() ?? branch
  const words = leaf.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/* one page of sessions, the size the session lists use; a longer branch folds the rest. */
const SESSIONS_SHOWN = 25
/* what a caption number can jump to */
const PROOF = Object.freeze({ files: 'files', sessions: 'sessions' })
/* one session can carry several bindings to a branch; it is still one session, and a proven
   binding outranks a possible one. */
function distinctSessions(work) {
  const byId = new Map()
  for (const session of work) {
    if (!byId.has(session.sessionId) || session.binding === ChangeBinding.Bound) byId.set(session.sessionId, session)
  }
  return [...byId.values()]
}

const fileCount = (n) => `${n} ${n === 1 ? 'file' : 'files'}`
/* what changed between the files, or null when nothing did */
function connectionCount(added, removed) {
  if (added === 0 && removed === 0) return null
  const noun = (added || removed) === 1 ? 'connection' : 'connections'
  if (added === 0) return `${removed} ${noun} removed`
  return `${added} ${noun} added${removed === 0 ? '' : `, ${removed} removed`}`
}
const sessionCount = (n) => `${n} ${n === 1 ? 'session' : 'sessions'}`
/* What the counted sessions have to do with the change. A proven session has a commit in the branch and
   edited at least one of the changed files, not all of them; a possible one is never counted as proven. */
function sessionClaim(proven, possible) {
  if (proven === 0) return 'may be related.'
  return possible === 0 ? 'worked on this.' : `worked on this, ${possible} more may be related.`
}

/**
 * Map one wire ChangeDiffPayload hunk onto the kit <DiffView> hunk shape, deriving the
 * old/new gutter line numbers from oldStart/newStart + position (the wire carries only kind+text).
 * @param {import('./types.js').DiffHunkPayload} h
 */
function toKitHunk(h) {
  let oldNo = h.oldStart
  let newNo = h.newStart
  const lines = h.lines.map((l) => {
    const type = KIND_TO_TYPE[l.kind] ?? 'ctx'
    const row =
      type === 'add'
        ? { type, newNo: newNo++, text: l.text }
        : type === 'del'
          ? { type, oldNo: oldNo++, text: l.text }
          : { type, oldNo: oldNo++, newNo: newNo++, text: l.text }
    return row
  })
  // Prefer the wire's git hunk header (carries the function-context, e.g.
  // "@@ -211,3 +211,3 @@ func (p *Pipeline) Run"); fall back to a numeric range.
  const header = h.header ?? `-${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines}`
  return { header, lines }
}

/** One file's lazy diff: closed by default; opens to fetch + render hunks with per-hunk attribution. */
function DiffFile({ file, diff, open, onToggle }) {
  if (diff) assertChangeDiffPayloadEnums(diff)
  const status = file.status
  const convos = diff ? new Set(diff.hunks.map((h) => h.sessionId).filter(Boolean)).size : null
  return (
    <div className="gmp-file">
      <button type="button" className="gmp-file-head" aria-expanded={open} aria-label={`${file.path} ${STATUS_LABEL[status] ?? status}, show diff`} onClick={onToggle}>
        {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
        <span className="mono gmp-file-path">{file.path}</span>
        <span className={'chip gmp-file-status ' + (STATUS_TONE[status] ?? '')}>{STATUS_LABEL[status] ?? status}</span>
        {convos != null && convos > 0 && (
          <span className="gmp-file-convos metaitem">
            <MessageSquare size={14} aria-hidden="true" /> <span className="tnum">{convos}</span>
          </span>
        )}
      </button>
      {open && (
        <div className="gmp-file-body">
          {!diff ? (
            <p className="gmp-diff-state mono">loading diff…</p>
          ) : diff.error ? (
            <p className="gmp-diff-state gmp-diff-error mono">{diff.error}</p>
          ) : diff.binary ? (
            <p className="gmp-diff-state mono">binary file — no textual diff.</p>
          ) : diff.hunks.length === 0 ? (
            <p className="gmp-diff-state mono">no line changes.</p>
          ) : (
            diff.hunks.map((h, i) => (
              <div key={i} className="gmp-hunk">
                {h.sessionTitle && (
                  <div className="gmp-hunk-attrib">
                    <CornerDownRight size={14} aria-hidden="true" />
                    <span className="gmp-hunk-from">from</span>
                    <span className="gmp-hunk-link">{h.sessionTitle}</span>
                    {h.sessionId && <span className="mono gmp-hunk-hash">{h.sessionId.slice(0, 7)}</span>}
                  </div>
                )}
                <DiffView file="" hunks={[toKitHunk(h)]} className="gmp-hunk-diff" />
                {diff.truncated && i === diff.hunks.length - 1 && (
                  <p className="gmp-diff-state mono">diff truncated (file exceeds the size cap).</p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

/**
 * @param {object} props
 * @param {import('./types.js').ChangeDetailPayload} props.payload  the cooked change-detail payload
 * @param {(file: import('./types.js').FileChangePayload) => import('./types.js').ChangeDiffPayload | null | undefined} [props.getDiff]
 *   resolve the lazy per-file diff (the separate ChangeDiffPayload) for an opened file; return
 *   null/undefined while loading, or a ChangeDiffPayload whose host-side `error` sentinel is set
 *   (with empty hunks) when the fetch failed — the surface then renders an error row, not a spinner
 * @param {string} [props.title]  editorial title; default derived from the branch name
 * @param {string} [props.annotation]  the saved user label (host-owned)
 * @param {(value: string) => void} [props.onSaveAnnotation]
 * @param {() => void} [props.onRemoveAnnotation]
 * @param {() => void} [props.onOpenMap]    the "see this work on the code map" exit (host owns the route)
 * @param {(sessionIds: string[]) => void} [props.onShare]  publishes the sessions proven to be behind the change, given their ids (host owns the flow);
 *   a possibly related session is listed but never passed. Without it, or without a proven session, the button is not drawn
 * @param {(sessionId: string) => void} [props.onOpenSession]  opens one session from the list; without it the titles are plain text
 * @param {() => void} [props.onCopyRecap]  the "copy recap" exit (host owns the clipboard recap)
 * @param {Record<string, boolean>} [props.initialOpenFiles]  files open on first render (path → open?)
 * @param {import('react').ReactNode} [props.headerActions]  the host's own controls for the head row, at the crumb's end (a docs link, say)
 */
export default function ChangeDetail({
  payload,
  getDiff,
  title,
  annotation = '',
  onSaveAnnotation,
  onRemoveAnnotation,
  onOpenMap,
  onShare,
  onOpenSession,
  onCopyRecap,
  initialOpenFiles = {},
  headerActions,
}) {
  assertChangeDetailPayloadEnums(payload)
  const [openFiles, setOpenFiles] = useState(initialOpenFiles)
  const [jumpTarget, setJumpTarget] = useState(/** @type {string | null} */ (null))
  const [annotOpen, setAnnotOpen] = useState(false)
  const [annotDraft, setAnnotDraft] = useState('')
  const [allSessions, setAllSessions] = useState(false)
  const sessionsRef = useRef(/** @type {HTMLDivElement | null} */ (null))
  const fileRefs = useRef(/** @type {Record<string, HTMLElement | null>} */ ({}))
  const scrollRef = useRef(/** @type {HTMLDivElement | null} */ (null))

  const displayTitle = title ?? titleFromBranch(payload.branch)
  const sessions = distinctSessions(payload.work)
  const boundIds = sessions.filter((session) => session.binding === ChangeBinding.Bound).map((session) => session.sessionId)
  const shownSessions = allSessions ? sessions : sessions.slice(0, SESSIONS_SHOWN)
  const connections = connectionCount(payload.newEdges.length, payload.removedEdges.length)
  /* outputTokens is the schema's wire int64 (bigint); token counts never approach
     Number.MAX_SAFE_INTEGER, so Number() is a safe conversion. 0 is read as not counted. */
  const outputTokens = Number(payload.outputTokens)

  const toggleFile = (path) => setOpenFiles((o) => ({ ...o, [path]: !o[path] }))

  function jumpTo(fragKey, filePath) {
    setJumpTarget(fragKey)
    if (filePath) setOpenFiles((o) => ({ ...o, [filePath]: true }))
    const el = filePath ? fileRefs.current[filePath] : fragKey === PROOF.sessions ? sessionsRef.current : null
    const scroller = scrollRef.current
    if (el && scroller) {
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      scroller.scrollTo({ top: el.offsetTop - 12, behavior: reduce ? 'auto' : 'smooth' })
    }
  }

  function saveAnnotation(e) {
    e.preventDefault()
    const v = annotDraft.trim()
    if (v) onSaveAnnotation?.(v)
    setAnnotOpen(false)
    setAnnotDraft('')
  }

  const firstFilePath = payload.files[0]?.path

  return (
    <div className="gmp-root gmp-detail-root" ref={scrollRef}>
      <div className="gmp-detail-head">
        <div className="gmp-head-row">
          <div className="crumb">
            review <ChevronRight size={14} aria-hidden="true" /> {payload.defaultBranch}{' '}
            <ChevronRight size={14} aria-hidden="true" /> <span className="cur">{payload.branch}</span>
          </div>
          {headerActions ? <div className="gmp-head-actions">{headerActions}</div> : null}
        </div>
        <div className="gmp-detail-title">{displayTitle}</div>

        <p className="gmp-caption">
          <button type="button" className={'gmp-frag' + (jumpTarget === PROOF.files ? ' gmp-frag-on' : '')} onClick={() => jumpTo(PROOF.files, firstFilePath)}>
            {fileCount(payload.filesChanged)}
          </button>{' '}
          changed.
          {sessions.length > 0 && <>{' '}<button type="button" className={'gmp-frag' + (jumpTarget === PROOF.sessions ? ' gmp-frag-on' : '')} onClick={() => jumpTo(PROOF.sessions)}>
            {sessionCount(boundIds.length || sessions.length)}
          </button>{' '}
          {sessionClaim(boundIds.length, sessions.length - boundIds.length)}</>}
        </p>
      </div>

      {/* signal band — recurring frictions + the rule-break count (neutral facts, never a verdict). */}
      {(payload.frictions.length > 0 || payload.violations.length > 0) && (
        <div className="gmp-signals">
          {payload.frictions.map((f, i) => (
            <span key={i} className="gmp-signal">
              <RotateCw size={14} aria-hidden="true" /> {f.label}, <span className="mono">{f.file}</span> <b className="tnum">{f.count}×</b> across {sessionCount(f.sessions)}
            </span>
          ))}
          {payload.violations.length > 0 && (
            <span className="gmp-signal gmp-signal-warn">
              <TriangleAlert size={14} aria-hidden="true" /> <b className="tnum">{payload.violations.length}</b> {payload.violations.length === 1 ? 'rule break' : 'rule breaks'}
            </span>
          )}
        </div>
      )}

      {/* only what somebody counted; the sentence above already says how many files */}
      {(connections || outputTokens > 0 || payload.costUsd != null) && <div className="gmp-totals">
        {connections && (
          <span className="metaitem tnum">
            <Waypoints size={14} aria-hidden="true" /> {connections}
          </span>
        )}
        {outputTokens > 0 && (
          <span className="metaitem tnum">
            <Hash size={14} aria-hidden="true" /> sessions wrote {formatCount(outputTokens)} tokens
          </span>
        )}
        {payload.costUsd != null && (
          <span className="metaitem tnum">
            <Coins size={14} aria-hidden="true" /> estimated cost {formatCost(payload.costUsd)}
          </span>
        )}
      </div>}

      {/* files changed with lazy per-file diffs */}
      <div className="gmp-detail-sec">
        <div className="sb-head gmp-detail-sechead">files changed</div>
        <div className="gmp-files">
          {payload.files.map((f) => (
            <div key={f.path} ref={(el) => { fileRefs.current[f.path] = el }}>
              <DiffFile
                file={f}
                diff={openFiles[f.path] ? getDiff?.(f) : undefined}
                open={!!openFiles[f.path]}
                onToggle={() => toggleFile(f.path)}
              />
            </div>
          ))}
        </div>
      </div>

      {sessions.length > 0 && (
        <div className="gmp-detail-sec" ref={sessionsRef}>
          <div className="sb-head gmp-detail-sechead">sessions behind it</div>
          <ul className="gmp-change-sessions" role="list">
            {shownSessions.map((session) => {
              const name = session.title || session.sessionId
              return (
                <li key={session.sessionId} className="gmp-change-session">
                  <ProviderIcon harness={session.harness} accent label />
                  {onOpenSession
                    ? <button type="button" className="gmp-change-session-name" onClick={() => onOpenSession(session.sessionId)}>{name}</button>
                    : <span className="gmp-change-session-name">{name}</span>}
                  {(session.binding === ChangeBinding.Candidate || session.startMs != null) && <span className="gmp-change-session-meta">
                    {session.binding === ChangeBinding.Candidate && <span className="gmp-change-session-maybe">possibly related</span>}
                    {session.startMs != null && <span className="gmp-change-session-when tnum">{formatDate(Number(session.startMs))}</span>}
                  </span>}
                </li>
              )
            })}
          </ul>
          {sessions.length > SESSIONS_SHOWN && (
            <button type="button" className="btn btn-ghost btn-sm" aria-expanded={allSessions} onClick={() => setAllSessions((all) => !all)}>
              {allSessions ? 'show fewer' : `show all ${sessionCount(sessions.length)}`}
            </button>
          )}
        </div>
      )}

      {/* inline annotation chip + popover (host-owned value) */}
      {(annotation || onSaveAnnotation) && <div className="gmp-detail-sec">
        <div className="sb-head gmp-detail-sechead">your annotation</div>
        <div className="gmp-annot">
          {annotation && (
            <span className="gmp-label-chip gmp-annot-chip">
              <Tag size={14} aria-hidden="true" /> {annotation}
              {onRemoveAnnotation && <button type="button" className="gmp-annot-x" aria-label="remove annotation" onClick={() => onRemoveAnnotation?.()}>
                <X size={14} aria-hidden="true" />
              </button>}
            </span>
          )}
          {onSaveAnnotation && <button type="button" className="gmp-annot-add" aria-expanded={annotOpen} onClick={() => setAnnotOpen((o) => !o)}>
            <Tag size={14} aria-hidden="true" /> {annotation ? 'change label' : 'add a label'}
          </button>}
          {onSaveAnnotation && annotOpen && (
            <form className="gmp-annot-pop" onSubmit={saveAnnotation}>
              <span className="label">user.custom_label</span>
              <input
                className="input"
                type="text"
                autoFocus
                value={annotDraft}
                onChange={(e) => setAnnotDraft(e.target.value)}
                placeholder="e.g. good handoff"
                aria-label="annotation value"
              />
              <div className="gmp-annot-pop-foot">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAnnotOpen(false)}>cancel</button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Check size={14} aria-hidden="true" /> save
                </button>
              </div>
            </form>
          )}
        </div>
      </div>}

      {/* exits — the host owns each destination; publishing is not drawn without a
          host for it or without a proven session, and an un-wired map or recap exit is inert. */}
      <div className="gmp-exits">
        {onShare && boundIds.length > 0 && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onShare(boundIds)}>
            <Upload size={14} aria-hidden="true" /> publish {sessionCount(boundIds.length)}
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenMap?.()}>
          <Box size={14} aria-hidden="true" /> see this work on the code map
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCopyRecap?.()}>
          <FileText size={14} aria-hidden="true" /> copy recap
        </button>
        <code className="gmp-gitdiff mono">git diff {payload.defaultBranch}...{payload.branch}</code>
      </div>
      <p className="gmp-boundary mono">
        shows what changed and the sessions behind it, not whether the change is correct or secure.
      </p>
    </div>
  )
}
