import { useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-react'
import { formatInteger } from '../format.js'

/* TaskBody — the task / subagent tool-call body, lifted verbatim from the canonical mockup
   (src/mockups/inuse/TranscriptApp.jsx:495). DUMB: it renders the cooked `ToolCallVM` (the
   parsed `args` / `output` the adapter produced); it never parses wire. Each key/value row is
   render-when-present, so a sparse wire task (the Go `Task` args carry only a subagent +
   description) degrades cleanly instead of drawing empty cells. */

/** @typedef {import('./view-model.js').ToolCallVM} ToolCallVM */
/** @typedef {import('./view-model.js').SubagentChildDetailVM} SubagentChildDetailVM */

/** @param {unknown} v @returns {Record<string, unknown> | undefined} */
function rec(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
    ? /** @type {Record<string, unknown>} */ (v)
    : undefined
}
/** @param {unknown} v @returns {string | undefined} */
function str(v) {
  return typeof v === 'string' ? v : undefined
}

/**
 * Optional, later-arriving child-session detail slot shared by TaskBody and TurnCard's
 * subagent cards/shells. Renders only the fields present; returns null when empty.
 * @param {object} props
 * @param {SubagentChildDetailVM | null} [props.detail]
 */
export function SubagentChildDetail({ detail }) {
  if (!detail) return null
  const title = typeof detail.title === 'string' && detail.title.trim() !== '' ? detail.title : undefined
  const turnCount = typeof detail.turnCount === 'number' && Number.isInteger(detail.turnCount) && detail.turnCount >= 0 ? detail.turnCount : undefined
  const status = typeof detail.status === 'string' && detail.status.trim() !== '' ? detail.status : undefined
  const href = typeof detail.href === 'string' && detail.href.trim() !== '' ? detail.href : undefined
  const onOpen = typeof detail.onOpen === 'function' ? detail.onOpen : undefined
  if (!title && turnCount === undefined && !status && !href && !onOpen) return null

  return (
    <div className="txn-child-detail" data-child-detail="true">
      <dl className="txn-kv txn-child-detail-kv">
        {title && (
          <div>
            <dt>child session</dt>
            <dd className="txn-child-title">{title}</dd>
          </div>
        )}
        {turnCount !== undefined && (
          <div>
            <dt>turns</dt>
            <dd className="txn-child-turns tnum">{formatInteger(turnCount)} {turnCount === 1 ? 'turn' : 'turns'}</dd>
          </div>
        )}
        {status && (
          <div>
            <dt>child status</dt>
            <dd className="txn-child-status">{status}</dd>
          </div>
        )}
        {(href || onOpen) && (
          <div>
            <dt>session</dt>
            <dd>
              {href ? (
                <a
                  className="txn-child-link"
                  href={href}
                  onClick={onOpen ? (event) => { event.preventDefault(); onOpen() } : undefined}
                >
                  open child session <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              ) : (
                <button type="button" className="txn-child-link" onClick={onOpen}>
                  open child session <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              )}
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}

/**
 * @param {object} props
 * @param {ToolCallVM} [props.tool]
 * @param {SubagentChildDetailVM | null} [props.childDetail] optional later-arriving child-session summary
 */
export default function TaskBody({ tool, childDetail }) {
  const [open, setOpen] = useState(false)
  if (!tool) return null
  const a = rec(tool.args)
  const agent = str(a?.subagent_type) ?? str(a?.subagent) ?? str(a?.agent)
  const status = str(a?.status) ?? (tool.isError ? 'failed' : 'done')
  const task = str(a?.description) ?? str(a?.task) ?? tool.preview
  const owner = str(a?.owner)
  const promptBody = str(a?.prompt)
  const result = str(tool.output) ?? ''
  const detail = childDetail ?? tool.childDetail
  return (
    <div className="txn-tcbody">
      <dl className="txn-kv">
        {agent && (
          <div>
            <dt>agent</dt>
            <dd className="mono">{agent}</dd>
          </div>
        )}
        {status && (
          <div>
            <dt>status</dt>
            <dd>{status}</dd>
          </div>
        )}
        {task && (
          <div>
            <dt>task</dt>
            <dd>{task}</dd>
          </div>
        )}
        {owner && (
          <div>
            <dt>owner</dt>
            <dd className="mono">{owner}</dd>
          </div>
        )}
      </dl>
      <SubagentChildDetail detail={detail} />
      {promptBody && <div className="txn-fetch-md">{promptBody}</div>}
      <button
        type="button"
        className="txn-details-toggle"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />} result
      </button>
      {open && <pre className="txn-code" tabIndex={0} aria-label="task result">{result}</pre>}
    </div>
  )
}
