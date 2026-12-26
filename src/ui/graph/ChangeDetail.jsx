import { useId, useState } from 'react'
import {
  ArrowLeft,
  TriangleAlert,
  RotateCw,
  ChevronDown,
  ChevronRight,
  Tag,
  Check,
  X,
  Box,
  FileText,
  GitCompare,
  MoreHorizontal,
} from 'lucide-react'
import DiffView from '../DiffView.jsx'
import Menu from '../Menu.jsx'
import { ProviderIcon } from '../ProviderIcon.jsx'
import { ChangeBinding, DiffLineKind, FileChangeStatus } from '@peasant-labs/schema'
import { assertChangeDetailPayloadEnums, assertChangeDiffPayloadEnums } from './types.js'
import { formatCost, formatCount, formatDate, formatInteger } from '../format.js'
import { formatRelative } from '../transcript/time.js'

/* ChangeDetail: the page of one change. It answers two questions in reading order: what changed (one
   row per file, its counts in the row, its diff opened in place and fetched only then) and which
   sessions are linked to it. A linked session is proven: it has a commit in the branch and edited at
   least one of the changed files. A possibly related one shares only a branch, a file or a commit, so
   it waits behind its own closed disclosure and is never counted or published as a linked one.
   Everything else a host offers for the change is in one menu beside the title, and what the linked
   sessions used closes the page.

   tokens only, square, hairline, lowercase chrome around content that keeps its case, both themes. */

/** What a file row says happened to the file. */
const STATUS_WORD = Object.freeze({
  [FileChangeStatus.Added]: 'new',
  [FileChangeStatus.Modified]: 'changed',
  [FileChangeStatus.Deleted]: 'deleted',
  [FileChangeStatus.Renamed]: 'renamed',
})
/** The kit diff's line type for each wire line kind. */
const LINE_TYPE = Object.freeze({
  [DiffLineKind.Context]: 'ctx',
  [DiffLineKind.Add]: 'add',
  [DiffLineKind.Delete]: 'del',
})

/* one page of sessions, the size the session lists use; a longer list folds the rest. */
const SESSIONS_SHOWN = 25
/* one session can carry several bindings to a branch; it is still one session, and a proven
   binding outranks a possible one. */
function distinctSessions(work) {
  const byId = new Map()
  for (const session of work) {
    if (!byId.has(session.sessionId) || session.binding === ChangeBinding.Bound) byId.set(session.sessionId, session)
  }
  return [...byId.values()]
}

const counted = (n, one, many) => `${formatInteger(n)} ${n === 1 ? one : many}`
const fileCount = (n) => counted(n, 'file', 'files')
const lineCount = (n) => counted(n, 'line', 'lines')
const sessionCount = (n) => counted(n, 'session', 'sessions')

/** A file row read aloud: its path, what happened to it, its counts, and that it opens. */
function fileLabel({ path, status, linesAdded, linesRemoved }) {
  const facts = [path, STATUS_WORD[status]]
  if (linesAdded > 0) facts.push(`${lineCount(linesAdded)} added`)
  if (linesRemoved > 0) facts.push(`${lineCount(linesRemoved)} removed`)
  return `${facts.join(', ')}, show diff`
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
    const type = LINE_TYPE[l.kind]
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

/** Where one part of a diff came from: the session that wrote its lines. */
function HunkSource({ hunk, onOpenSession }) {
  const { sessionId, sessionTitle } = hunk
  if (!sessionTitle) return null
  return (
    <p className="gmp-hunk-source">
      <span>from</span>{' '}
      {sessionId && onOpenSession
        ? <button type="button" className="gmp-hunk-link" onClick={() => onOpenSession(sessionId)}>{sessionTitle}</button>
        : <span className="gmp-hunk-title">{sessionTitle}</span>}
    </p>
  )
}

/** What an opened file shows: its diff, or one sentence that says why there is none. */
function FileDiff({ file, diff, onOpenSession }) {
  if (!diff) return <p className="gmp-diff-state">loading the diff…</p>
  assertChangeDiffPayloadEnums(diff)
  if (diff.error) return <p className="gmp-diff-state gmp-diff-error">{diff.error}</p>
  if (diff.binary) return <p className="gmp-diff-state">this file is binary, so there are no lines to show.</p>
  if (diff.hunks.length === 0) return <p className="gmp-diff-state">no line changed.</p>
  return (
    <>
      {diff.hunks.map((hunk, index) => (
        <div key={index} className="gmp-hunk">
          <HunkSource hunk={hunk} onOpenSession={onOpenSession} />
          <DiffView file={file.path} showHeader={false} hunks={[toKitHunk(hunk)]} />
        </div>
      ))}
      {diff.truncated && <p className="gmp-diff-state">the file is large, so only the first part is shown.</p>}
    </>
  )
}

/** One changed file: closed by default, its diff fetched when it opens. */
function FileRow({ file, diff, open, onToggle, onOpenSession }) {
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <li className="gmp-file">
      <button type="button" className="gmp-row" aria-expanded={open} aria-label={fileLabel(file)} onClick={onToggle}>
        <span className="gmp-row-mark" aria-hidden="true"><Chevron /></span>
        <span className="gmp-file-line">
          <span className="gmp-file-path">{file.path}</span>
          <span className="gmp-file-facts">
            {file.linesAdded > 0 && <span className="gmp-file-added tnum">+{formatInteger(file.linesAdded)}</span>}
            {file.linesRemoved > 0 && <span className="gmp-file-removed tnum">−{formatInteger(file.linesRemoved)}</span>}
            <span className="gmp-file-status">{STATUS_WORD[file.status]}</span>
          </span>
        </span>
      </button>
      {open && <div className="gmp-file-body"><FileDiff file={file} diff={diff} onOpenSession={onOpenSession} /></div>}
    </li>
  )
}

/** A list of sessions, newest first as the host sent them; a long one opens with the first page. */
function SessionList({ sessions, label, now, onOpenSession }) {
  const [all, setAll] = useState(false)
  const shown = all ? sessions : sessions.slice(0, SESSIONS_SHOWN)
  return (
    <>
      <ul className="gmp-rows gmp-change-sessions" role="list" aria-label={label}>
        {shown.map((session) => {
          const started = session.startMs > 0 ? new Date(Number(session.startMs)).toISOString() : null
          const row = (
            <>
              <span className="gmp-row-mark"><ProviderIcon harness={session.harness} accent label /></span>
              <span className="gmp-change-session-name">{session.title || session.sessionId}</span>
              {started && <time className="gmp-change-session-when tnum" dateTime={started} title={formatDate(Number(session.startMs))}>{formatRelative(started, now)}</time>}
            </>
          )
          return (
            <li key={session.sessionId} className="gmp-change-session">
              {onOpenSession
                ? <button type="button" className="gmp-row" onClick={() => onOpenSession(session.sessionId)}>{row}</button>
                : <div className="gmp-row">{row}</div>}
            </li>
          )
        })}
      </ul>
      {sessions.length > SESSIONS_SHOWN && (
        <button type="button" className="btn btn-ghost btn-sm gmp-sessions-all" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'show fewer' : `show all ${sessionCount(sessions.length)}`}
        </button>
      )}
    </>
  )
}

/** The sessions that only might belong to the change: a closed count that opens to the reason and the list. */
function PossibleSessions({ sessions, now, onOpenSession }) {
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <div className="gmp-possible">
      <button type="button" className="gmp-possible-toggle" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={() => setOpen(!open)}>
        <Chevron aria-hidden="true" /> {formatInteger(sessions.length)} possibly related
      </button>
      {open && (
        <div id={bodyId}>
          <p className="gmp-detail-note">
            {sessions.length === 1 ? 'it' : 'each'} shares a Git branch, a file or a commit with this change. that is not enough to link it.
          </p>
          <SessionList sessions={sessions} label="possibly related sessions" now={now} onOpenSession={onOpenSession} />
        </div>
      )}
    </div>
  )
}

/** A Git name as one word of a shell command: a branch name may hold characters a shell would act on. */
const shellWord = (word) => (/^[\w./@%+=:,-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`)
/** The command that shows this change in a terminal. */
const diffCommand = ({ defaultBranch, branch }) => `git diff ${shellWord(`${defaultBranch}...${branch}`)}`

/** The end of the page, two quiet lines: what the linked sessions used, when that is known, and what the page does not say. */
function Footer({ payload }) {
  const used = []
  // the wire's token count is an int64, and it is 0 when nothing was recorded
  if (Number(payload.outputTokens) > 0) used.push(`${formatCount(Number(payload.outputTokens))} tokens written`)
  if (Number(payload.costUsd) > 0) used.push(`estimated cost ${formatCost(payload.costUsd)}`)
  return (
    <footer className="gmp-detail-last">
      {used.length > 0 && <p>linked sessions: {used.join(', ')}.</p>}{' '}
      <p>shows what changed, not whether it's correct or secure.</p>
    </footer>
  )
}

/**
 * @param {object} props
 * @param {import('./types.js').ChangeDetailPayload} props.payload  the cooked change-detail payload
 * @param {(file: import('./types.js').FileChangePayload) => import('./types.js').ChangeDiffPayload | null | undefined} [props.getDiff]
 *   resolve the lazy per-file diff (the separate ChangeDiffPayload) for an opened file; return
 *   null/undefined while loading, or a ChangeDiffPayload whose host-side `error` sentinel is set
 *   (with empty hunks) when the fetch failed: the row then says so instead of loading forever
 * @param {string} [props.title]  a title in place of the branch name
 * @param {string} [props.backHref]  the address of the list of changes; without it no way back is drawn (a host whose shell already has one)
 * @param {import('react').ElementType} [props.LinkComponent='a']  the host's router link for `backHref`
 * @param {number} [props.nowMs]  pins the relative times (default Date.now()); a harness fixes it for stable captures
 * @param {string} [props.annotation]  the saved user label (host-owned)
 * @param {(value: string) => void} [props.onSaveAnnotation]
 * @param {() => void} [props.onRemoveAnnotation]
 * @param {() => void} [props.onOpenMap]  "see on the code map" in the menu beside the title (host owns the route)
 * @param {(sessionIds: string[]) => void} [props.onShare]  publishes the linked sessions, given their ids (host owns the flow);
 *   a possibly related session is never passed. Without it, or without a linked session, the button is not drawn
 * @param {(sessionId: string) => void} [props.onOpenSession]  opens one session; without it the sessions are plain rows
 * @param {() => void} [props.onCopyRecap]  "copy recap" in the menu (host owns the recap and the clipboard)
 * @param {(command: string) => void} [props.onCopyDiffCommand]  "copy git diff command" in the menu, given the command to copy.
 *   The menu lists only what the host passes, and is not drawn when the host passes none of the three
 * @param {Record<string, boolean>} [props.initialOpenFiles]  files open on first render (path → open?)
 * @param {import('react').ReactNode} [props.headerActions]  the host's own controls for the head (a docs link, say), before the publish button
 */
export default function ChangeDetail({
  payload,
  getDiff,
  title,
  backHref,
  LinkComponent = 'a',
  nowMs,
  annotation = '',
  onSaveAnnotation,
  onRemoveAnnotation,
  onOpenMap,
  onShare,
  onOpenSession,
  onCopyRecap,
  onCopyDiffCommand,
  initialOpenFiles = {},
  headerActions,
}) {
  assertChangeDetailPayloadEnums(payload)
  const [openFiles, setOpenFiles] = useState(initialOpenFiles)
  const [annotOpen, setAnnotOpen] = useState(false)
  const [annotDraft, setAnnotDraft] = useState('')
  const headings = useId()

  const now = nowMs ?? Date.now()
  const sessions = distinctSessions(payload.work)
  const linked = sessions.filter((session) => session.binding === ChangeBinding.Bound)
  const possible = sessions.filter((session) => session.binding === ChangeBinding.Candidate)
  const publishes = onShare != null && linked.length > 0
  const actions = [
    onOpenMap && { label: 'see on the code map', icon: Box, onSelect: () => onOpenMap() },
    onCopyRecap && { label: 'copy recap', icon: FileText, onSelect: () => onCopyRecap() },
    onCopyDiffCommand && { label: 'copy git diff command', icon: GitCompare, onSelect: () => onCopyDiffCommand(diffCommand(payload)) },
  ].filter(Boolean)

  const toggleFile = (path) => setOpenFiles((o) => ({ ...o, [path]: !o[path] }))

  function saveAnnotation(e) {
    e.preventDefault()
    const v = annotDraft.trim()
    if (v) onSaveAnnotation?.(v)
    setAnnotOpen(false)
    setAnnotDraft('')
  }

  return (
    <div className="gmp-root gmp-detail-root">
      <header className="gmp-detail-head">
        <div className="gmp-detail-heading">
          {backHref && <LinkComponent className="gmp-detail-back" href={backHref}><ArrowLeft aria-hidden="true" /> changes</LinkComponent>}
          <h1 className="iu-page-title iu-page-title-content">{title ?? payload.branch}</h1>
          <p className="gmp-detail-facts">
            {fileCount(payload.filesChanged)} changed, compared with <span className="gmp-detail-base">{payload.defaultBranch}</span>
          </p>
        </div>
        {(headerActions || publishes || actions.length > 0) && (
          <div className="gmp-head-actions">
            {headerActions}
            {publishes && (
              <button type="button" className="btn btn-secondary gmp-detail-publish" onClick={() => onShare(linked.map((session) => session.sessionId))}>
                publish {sessionCount(linked.length)}
              </button>
            )}
            {actions.length > 0 && <Menu icon={MoreHorizontal} ariaLabel="more" align="end" items={actions} />}
          </div>
        )}
      </header>

      {/* repeated attempts and rule breaks: neutral facts, never a verdict, and only when there are any */}
      {(payload.frictions.length > 0 || payload.violations.length > 0) && (
        <ul className="gmp-signals" role="list">
          {payload.frictions.map((friction, index) => (
            <li key={index} className="gmp-signal">
              <RotateCw aria-hidden="true" />
              <span>{friction.label} in <span className="gmp-signal-file">{friction.file}</span>, {counted(friction.count, 'time', 'times')} in {sessionCount(friction.sessions)}</span>
            </li>
          ))}
          {payload.violations.length > 0 && (
            <li className="gmp-signal gmp-signal-warn">
              <TriangleAlert aria-hidden="true" />
              <span>{counted(payload.violations.length, 'rule break', 'rule breaks')}</span>
            </li>
          )}
        </ul>
      )}

      <section className="gmp-detail-sec" aria-labelledby={`${headings}-files`}>
        <h2 className="gmp-detail-sechead" id={`${headings}-files`}>what changed</h2>
        {payload.files.length > 0 ? (
          <ul className="gmp-rows" role="list">
            {payload.files.map((file) => (
              <FileRow
                key={file.path}
                file={file}
                diff={openFiles[file.path] ? getDiff?.(file) : undefined}
                open={!!openFiles[file.path]}
                onToggle={() => toggleFile(file.path)}
                onOpenSession={onOpenSession}
              />
            ))}
          </ul>
        ) : <p className="gmp-detail-note">there is no file to show.</p>}
      </section>

      <section className="gmp-detail-sec" aria-labelledby={`${headings}-sessions`}>
        <h2 className="gmp-detail-sechead" id={`${headings}-sessions`}>linked sessions</h2>
        {linked.length > 0
          ? <SessionList sessions={linked} label="linked sessions" now={now} onOpenSession={onOpenSession} />
          : <p className="gmp-detail-note">no session is linked to this change.</p>}
        {possible.length > 0 && <PossibleSessions sessions={possible} now={now} onOpenSession={onOpenSession} />}
      </section>

      {/* inline annotation chip + popover (host-owned value) */}
      {(annotation || onSaveAnnotation) && <section className="gmp-detail-sec" aria-labelledby={`${headings}-annotation`}>
        <h2 className="gmp-detail-sechead" id={`${headings}-annotation`}>your annotation</h2>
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
      </section>}

      <Footer payload={payload} />
    </div>
  )
}
