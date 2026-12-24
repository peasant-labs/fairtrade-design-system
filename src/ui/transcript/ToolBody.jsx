import { Clock, Globe } from 'lucide-react'
import { memo } from 'react'
import { DiffHunks } from './DiffEntryCard.jsx'
import TaskBody from './TaskBody.jsx'
import { formatDurationMs } from './time.js'
import { ToolGroup } from './view-model.js'

export const COMMAND_INPUT_HEADING = 'input'

/* ToolBody — the per-kind tool-call body, lifted verbatim from the canonical mockup
   (src/mockups/inuse/TranscriptApp.jsx:400). DUMB: it dispatches on the cooked
   `ToolCallVM.group` to one of the six lifted renderers — read / edit / bash / grep (search) /
   webfetch (fetch) / task — plus a catch-all, each reading the parsed `args` / `output` the
   adapter already cooked. It NEVER parses wire / calls JSON.parse on a wire string.

   Dispatch keys off `group` (not `kind`): the cooked ToolGroup set maps one-to-one onto the
   six renderers (`edits` covers edit+write, `tasks` has no `ToolCallKind` equivalent). */

/** @typedef {import('./view-model.js').ToolCallVM} ToolCallVM */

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
/** @param {unknown} v @returns {number | undefined} */
function num(v) {
  return typeof v === 'number' ? v : undefined
}
/** a tool's duration in the one transcript format ("820ms", "1.4s", "1m 15s"); zero reads as nothing */
const fmtDuration = formatDurationMs

/** read: file path + an optional line meta, then the excerpt. @param {{ tool: ToolCallVM }} props */
function ReadBody({ tool }) {
  const a = rec(tool.args)
  const path = tool.filePath ?? str(a?.file_path) ?? str(a?.path) ?? ''
  const excerpt = str(tool.output) ?? ''
  const offset = num(a?.offset)
  const limit = num(a?.limit)
  const lineMeta =
    offset != null && limit != null
      ? `${offset}–${offset + limit - 1}`
      : excerpt
        ? String(excerpt.split('\n').length)
        : ''
  return (
    <div className="txn-tcbody">
      <div className="txn-code-head">
        <span className="mono txn-code-path">{path}</span>
        {lineMeta && <span className="txn-code-meta tnum">lines {lineMeta}</span>}
      </div>
      <pre className="txn-code" tabIndex={0} aria-label="file excerpt">{excerpt}</pre>
    </div>
  )
}

/** edit / write: path + churn, then the cooked diff hunks. @param {{ tool: ToolCallVM }} props */
function EditBody({ tool }) {
  const a = rec(tool.args)
  const path = tool.filePath ?? str(a?.file_path) ?? str(a?.path) ?? ''
  return (
    <div className="txn-tcbody">
      <div className="txn-diff-head">
        <span className="mono txn-code-path">{path}</span>
        <span className="txn-churn tnum">
          <span className="txn-churn-add">+{tool.adds ?? 0}</span> <span className="txn-churn-del">−{tool.dels ?? 0}</span>
        </span>
      </div>
      <DiffHunks hunks={tool.diff} />
    </div>
  )
}

/** bash: optional description, the command, an exit/duration eyebrow, then stdout. @param {{ tool: ToolCallVM }} props */
function BashBody({ tool }) {
  const a = rec(tool.args)
  const description = str(a?.description)
  const command = str(a?.command) ?? ''
  const stdout = str(tool.output) ?? ''
  const exit = tool.exitCode ?? 0
  const failed = tool.exitCode != null && tool.exitCode !== 0
  const duration = fmtDuration(tool.durationMs)
  return (
    <div className="txn-tcbody">
      {description && <div className="txn-tc-desc">{description}</div>}
      <div className="txn-out-eyebrow"><span>{COMMAND_INPUT_HEADING}</span></div>
      <div className="txn-term">
        <span className="txn-term-prompt" aria-hidden="true">$</span>
        <span className="mono">{command}</span>
      </div>
      <div className="txn-out-eyebrow">
        <span>stdout</span>
        <span className="txn-out-badges">
          {duration && (
            <span className="txn-durbadge tnum">
              <Clock size={14} aria-hidden="true" /> {duration}
            </span>
          )}
          <span
            className={'txn-exitbadge tnum' + (failed ? ' txn-exit-failed' : '')}
            title={'exit code ' + exit}
          >
            exit {exit}
          </span>
        </span>
      </div>
      <pre className="txn-code" tabIndex={0} aria-label="command output">{stdout}</pre>
    </div>
  )
}

/** grep / search: pattern + scope (+ optional type), match count, then the results. @param {{ tool: ToolCallVM }} props */
function GrepBody({ tool }) {
  const a = rec(tool.args)
  const pattern = str(a?.pattern) ?? str(a?.query) ?? ''
  const scope = str(a?.path) ?? str(a?.glob) ?? '.'
  const glob = str(a?.type)
  const results = str(tool.output) ?? ''
  const matches = Array.isArray(tool.output)
    ? tool.output.length
    : results
      ? results.split('\n').filter((l) => l.trim() !== '').length
      : 0
  return (
    <div className="txn-tcbody">
      <div className="txn-grep-meta">
        <code className="txn-grep-pat mono">{pattern}</code>
        <span className="txn-grep-in">
          in <span className="mono">{scope}</span>
        </span>
        {glob && <span className="txn-grep-type tnum">type={glob}</span>}
        <span className="txn-grep-n tnum">{matches} matches</span>
      </div>
      <pre className="txn-code" tabIndex={0} aria-label="search results">{results}</pre>
    </div>
  )
}

/** webfetch / fetch: the url, an optional prompt, then the fetched markdown. @param {{ tool: ToolCallVM }} props */
function WebFetchBody({ tool }) {
  const a = rec(tool.args)
  const url = str(a?.url) ?? ''
  const prompt = str(a?.prompt)
  const result = str(tool.output) ?? ''
  return (
    <div className="txn-tcbody">
      <a className="link txn-url" href={url} target="_blank" rel="noreferrer">
        <Globe size={14} aria-hidden="true" /> {url}
      </a>
      {prompt && <div className="txn-tc-desc">{prompt}</div>}
      <div className="txn-fetch-md">{result}</div>
    </div>
  )
}

/** default catch-all: pretty-printed args + the result. @param {{ tool: ToolCallVM }} props */
function DefaultBody({ tool }) {
  const result = str(tool.output) ?? (tool.output != null ? JSON.stringify(tool.output, null, 2) : '')
  return (
    <div className="txn-tcbody txn-generic">
      <div className="txn-out-eyebrow">
        <span>arguments</span>
      </div>
      <pre className="txn-code" tabIndex={0} aria-label="tool arguments">{JSON.stringify(tool.args ?? {}, null, 2)}</pre>
      <div className="txn-out-eyebrow">
        <span>{tool.pending ? 'result pending' : tool.isError ? 'error result' : 'result'}</span>
      </div>
      <pre className="txn-code" tabIndex={0} aria-label="tool result">{tool.pending ? 'no result recorded' : result}</pre>
      {tool.nativeMetadata?.map(record => <details className="txn-native-details" key={record.id}>
        <summary>recorded tool details</summary>
        <pre className="txn-code" tabIndex={0} aria-label="recorded tool details">{JSON.stringify(record.data, null, 2)}</pre>
      </details>)}
    </div>
  )
}

/**
 * @param {object} props
 * @param {ToolCallVM} [props.tool]
 */
export default function ToolBody({ tool }) {
  if (!tool) return null
  if (tool.pending) return <DefaultBody tool={tool} />
  switch (tool.group) {
    case ToolGroup.Read:
      return <ReadBody tool={tool} />
    case ToolGroup.Edits:
      return <EditBody tool={tool} />
    case ToolGroup.Bash:
      return <BashBody tool={tool} />
    case ToolGroup.Search:
      return <GrepBody tool={tool} />
    case ToolGroup.Fetch:
      return <WebFetchBody tool={tool} />
    case ToolGroup.Tasks:
      return <TaskBody tool={tool} />
    default:
      return <DefaultBody tool={tool} />
  }
}

// An open tool can contain hundreds of diff rows. Reader chrome updates do not
// change its cooked tool value, so keep its body out of those renders.
export const MemoToolBody = memo(ToolBody)
