import { useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, ChevronDown, CircleCheck, CircleSlash, Loader, X } from 'lucide-react'
import { PublishTrack } from './PublishProgress.jsx'
import { PublishJobState, parsePublishJobState } from './publish-values.js'
import './Publish.css'

/* PublishJobs (.pub-jobs) — the publishes that keep going after their popup closed: one button that
   says how many are running or how they ended, and the list it opens upward. The host owns the jobs
   and places the button in its page's flow. With no job it renders nothing. */

/**
 * One background publish.
 * @typedef {object} PublishJob
 * @property {string} id
 * @property {string} title - the session's title, kept in its case.
 * @property {'active'|'done'|'failed'|'stopped'|import('./publish-values.js').PublishJobState} state - a PublishJobState member or its wire value.
 * @property {string} line - where it is, in words ("uploading, 36 of 72 MiB", "published").
 * @property {{ done: number, total: number }} [progress] - measured progress; without it no bar is drawn.
 * @property {string} [href] - where the session opens.
 * @property {boolean} [cancelling] - cancel was pressed and has not finished.
 */

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`

function summarize(jobs) {
  const active = jobs.filter((job) => job.state === PublishJobState.Active).length
  if (active > 0) return { state: PublishJobState.Active, text: `publishing ${plural(active, 'session', 'sessions')}` }
  const failed = jobs.filter((job) => job.state === PublishJobState.Failed).length
  if (failed > 0) return { state: PublishJobState.Failed, text: plural(failed, 'publish failed', 'publishes failed') }
  if (jobs.some((job) => job.state === PublishJobState.Done)) return { state: PublishJobState.Done, text: 'published' }
  return { state: PublishJobState.Stopped, text: 'stopped' }
}

function JobIcon({ state }) {
  if (state === PublishJobState.Active) return <Loader className="pub-spin" aria-hidden="true" />
  if (state === PublishJobState.Failed) return <AlertTriangle className="pub-job-failed" aria-hidden="true" />
  if (state === PublishJobState.Stopped) return <CircleSlash aria-hidden="true" />
  return <CircleCheck className="pub-job-done" aria-hidden="true" />
}

/**
 * @param {object} props
 * @param {ReadonlyArray<PublishJob>} props.jobs
 * @param {(id: string) => void} props.onCancel - `cancel` on a running job.
 * @param {(id: string) => void} [props.onDismiss] - gives a finished or failed job an x that clears it.
 * @param {boolean} [props.open] - controlled open state; omit it to let the button keep its own.
 * @param {(open: boolean) => void} [props.onOpenChange]
 * @param {string} [props.note] - the list's last line. Say "you can close this tab. it keeps going." only
 *        when the publish really runs outside the tab.
 * @param {string} [props.className]
 */
export default function PublishJobs({ jobs, onCancel, onDismiss, open: openProp, onOpenChange, note, className = '' }) {
  const [internal, setInternal] = useState(false)
  const open = openProp ?? internal
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const listId = useId()
  const setOpen = (next) => {
    if (openProp === undefined) setInternal(next)
    onOpenChange?.(next)
  }
  const latestSetOpen = useRef(setOpen)
  useEffect(() => { latestSetOpen.current = setOpen })
  const empty = !jobs?.length

  useEffect(() => {
    if (!open || empty) return undefined
    const onDown = (event) => { if (!rootRef.current?.contains(event.target)) latestSetOpen.current(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, empty])

  if (empty) return null
  const rows = jobs.map((job) => ({ ...job, state: parsePublishJobState(job.state) }))
  const summary = summarize(rows)
  return (
    <div
      ref={rootRef}
      className={['pub-jobs', className].filter(Boolean).join(' ')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        buttonRef.current?.focus()
      }}
    >
      {open && (
        <section className="pub-jobs-pop" id={listId} aria-label="publishes">
          <p className="pub-jobs-head">{summary.state === PublishJobState.Active ? 'publishing' : 'publishes'}</p>
          <ul className="pub-jobs-list">
            {rows.map((job) => {
              const active = job.state === PublishJobState.Active
              return (
                <li key={job.id} className="pub-job">
                  <p className="pub-job-title" title={job.title}>{job.title}</p>
                  {active ? <PublishTrack progress={job.progress} label={`publishing ${job.title}`} valueText={job.line} /> : null}
                  <div className="pub-job-row">
                    <span className="pub-job-line">
                      {active && job.progress ? null : <JobIcon state={job.state} />}
                      {job.line}
                    </span>
                    {active ? (
                      <button type="button" className="pub-job-act" aria-label={`${job.cancelling ? 'cancelling' : 'cancel'} ${job.title}`} aria-disabled={job.cancelling ? 'true' : undefined} aria-busy={job.cancelling ? 'true' : undefined} onClick={() => { if (!job.cancelling) onCancel(job.id) }}>
                        {job.cancelling ? 'cancelling' : 'cancel'}
                      </button>
                    ) : null}
                    {job.href ? <a className="pub-job-act" href={job.href} aria-label={`open ${job.title}`}>open</a> : null}
                    {!active && onDismiss ? (
                      <button type="button" className="btn btn-ghost btn-sm btn-icon pub-job-dismiss" aria-label={`clear ${job.title}`} onClick={() => { buttonRef.current?.focus(); onDismiss(job.id) }}>
                        <X aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
          {note ? <p className="pub-jobs-note">{note}</p> : null}
        </section>
      )}
      <button ref={buttonRef} type="button" className="btn btn-secondary pub-jobs-button" data-state={summary.state.wire} aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => setOpen(!open)}>
        <JobIcon state={summary.state} />
        {summary.text}
        <ChevronDown className="pub-jobs-caret" data-open={open || undefined} aria-hidden="true" />
      </button>
      <span className="sr-only" role="status">{summary.text}</span>
    </div>
  )
}
