import { useMemo } from 'react'
import { formatDurationMs } from '../time.js'
import { stepCells } from '../insight.js'
import { TopicKind, fileEffort, topicTotal } from './topics.js'
import { FlowLinkKind, bandPath, closestPairs, fit, layFlow, layTools, packFolders, pairs, settle, sharedSteps, textWidth, toolLine } from './layout.js'
import { Mark, Named, counted, isPicked, litOf, stepName } from './marks.jsx'
import { formatInteger } from '../../format.js'
import { placeLabels } from './layout.js'

/* The seven drawings. Each takes the same topics, the width it has and the current pick, and returns
   the sentence that answers its question, the drawing, and the key to read it by. Marks carry their
   meaning in shape, pattern or text as well as in colour. A failure is named, and its mark explained,
   only in a drawing that has one. */

/** @typedef {import('./topics.js').SessionTopics} SessionTopics */
/** @typedef {import('./topics.js').Topic} Topic */
/** @typedef {{ topics: SessionTopics, width: number, picked: Topic | null, onPick: (topic: Topic) => void, onRead: (turn: number) => void }} DrawingProps */

const ROW = 24
const byKind = (kind) => (topic) => topic.kind.wire === kind.wire

function Frame({ says, keys, width, height, label, children }) {
  return (
    <>
      <p className="txn-gr-says">{says}</p>
      <div className="txn-gr-scroll"><svg className="txn-gr-svg" role="group" aria-label={label} width={width} height={Math.ceil(height)} viewBox={`0 0 ${width} ${Math.ceil(height)}`}>{children}</svg></div>
      <div className="txn-gr-keys">{keys}</div>
    </>
  )
}
const Key = ({ kind, children }) => <span className="txn-gr-key">{kind && <span className="txn-gr-swatch" data-kind={kind} aria-hidden="true" />}{children}</span>
const Empty = ({ children }) => <p className="txn-gr-says">{children}</p>

/* ── effort ─────────────────────────────────────────────────────────────────── */

const EFFORT_FILES = 24

/** The file at the top, if there is one. A prompt's time counts for every file it touched, so it is
    never said to be the file's own. @param {{ files: Topic[], effort: ReturnType<typeof fileEffort> }} props */
function EffortAnswer({ files, effort }) {
  const { timed } = effort
  const most = Math.max(...files.map(effort.of))
  const first = files.filter((file) => effort.of(file) === most)
  const tied = first.length
  const spent = timed ? `prompts lasting ${formatDurationMs(most)}` : counted(most, 'prompt')
  if (tied > 1) return <>{counted(tied, 'file')} tie: each was touched in {spent}.</>
  return <><Named topic={first[0]} /> was touched in {spent}{files.length > 1 && `, the ${timed ? 'longest' : 'most'} of any file`}.</>
}

export function EffortGraph({ topics, width, picked, onPick }) {
  const effort = useMemo(() => fileEffort(topics.files), [topics])
  const files = useMemo(() => [...topics.files].sort((a, b) => effort.of(b) - effort.of(a)).slice(0, EFFORT_FILES), [topics, effort])
  const layout = useMemo(() => packFolders(files, width, effort.of), [files, width, effort])
  const links = useMemo(() => pairs(files, 18), [files])
  if (files.length === 0) return <Empty>this session touched no files.</Empty>
  const at = new Map(layout.boxes.flatMap((box) => box.files.map((file) => [file.topic.id, file])))
  const most = Math.max(1, ...links.map((link) => link.shared))
  const weight = (file) => (effort.timed ? formatDurationMs(effort.of(file)) : '')
  return (
    <Frame
      label="files by effort" width={width} height={layout.height}
      says={<EffortAnswer files={topics.files} effort={effort} />}
      keys={<><Key>{effort.timed ? 'size: time of the prompts that touched the file' : 'size: prompts that touched the file'}</Key><Key>line: touched in the same prompt</Key>{topics.files.length > files.length && <Key>{files.length} of {counted(topics.files.length, 'file')}</Key>}</>}
    >
      {layout.boxes.map((box) => (
        <g key={box.folder}>
          <rect className="txn-gr-box" x={box.x + 0.5} y={box.y + 0.5} width={box.width - 1} height={box.height - 1} />
        </g>
      ))}
      {links.map(({ from, to, shared }) => {
        const a = at.get(from.id), b = at.get(to.id)
        const lit = picked && (isPicked(from, picked) || isPicked(to, picked) ? 'near' : 'far')
        return <line key={`${from.id} ${to.id}`} className="txn-gr-line" data-lit={lit || undefined} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={1 + (shared / most) * 2} />
      })}
      {/* every name is drawn after the lines, on a plate, so a line passes behind it */}
      {layout.boxes.map((box) => (
        <g key={box.folder}>
          <rect className="txn-gr-plate" x={box.x + 12} y={box.y + 8} width={textWidth(box.name) + 8} height={20} />
          <text className="txn-gr-quiet" data-label="" x={box.x + 16} y={box.y + 22}>{box.name}</text>
        </g>
      ))}
      {[...at.values()].map(({ topic, x, y, size }) => {
        const names = [fit(topic.label, 136), weight(topic) || counted(topic.steps.length, 'prompt')], plate = Math.max(...names.map(textWidth)) + 8
        return (
        <Mark key={topic.id} name={`${topic.title}, ${[weight(topic), counted(topic.steps.length, 'prompt')].filter(Boolean).join(', ')}`} picked={isPicked(topic, picked)} lit={litOf(topic, picked)} onPick={() => onPick(topic)}>
          <rect className="txn-gr-plate" x={x - plate / 2} y={y + 29} width={plate} height={37} />
          <rect className="txn-gr-hit" x={x - 70} y={y - 28} width={140} height={94} />
          <rect className="txn-gr-fill" x={x - size / 2} y={y - size / 2} width={size} height={size} />
          <text data-label="" x={x} y={y + 42} textAnchor="middle">{names[0]}</text>
          <text className="txn-gr-quiet" data-label="" x={x} y={y + 60} textAnchor="middle">{names[1]}</text>
        </Mark>
        )
      })}
    </Frame>
  )
}

/* ── shared rows: one topic per row, one column per prompt ──────────────────── */

/** The rows with a heading before each kind, and where each one sits. */
function rowsOf(groups, top) {
  let y = top
  return {
    rows: groups.filter((group) => group.length > 0).flatMap((group) => {
      const heading = { heading: group[0].kind.label, y: y + ROW / 2 }
      y += ROW
      const rows = group.map((topic) => { const row = { topic, y: y + ROW / 2 }; y += ROW; return row })
      y += ROW / 3
      return [heading, ...rows]
    }),
    get height() { return y },
  }
}

/** The columns of a drawing with a name at the left of each row. */
function columnsOf(steps, width, after = 0) {
  const start = Math.min(208, Math.round(width * 0.4))
  const cells = stepCells(steps, Math.floor((width - start - after) / 14))
  const wide = Math.min(40, (width - start - after) / cells.length)
  return { start, wide, end: start + wide * cells.length, columns: cells.map((cell, index) => ({ ...cell, x: start + (index + 0.5) * wide })) }
}

/** The numbers over the columns: as many as fit, always the first one, and none that reaches the word at `until`. */
function ColumnNumbers({ columns, wide, y, until = Infinity }) {
  const every = Math.max(1, Math.ceil(48 / wide))
  const fits = (column) => column.x + textWidth(stepName(column.steps[0])) / 2 + 8 <= until
  return columns.filter((column, index) => index % every === 0 && fits(column)).map((column) => <text key={column.steps[0].id} className="txn-gr-quiet" x={column.x} y={y} textAnchor="middle">{stepName(column.steps[0])}</text>)
}

/** What a topic did in one column. */
function usedIn(topic, column) {
  const uses = column.steps.map((step) => topic.uses.get(step.id)).filter(Boolean)
  if (uses.length === 0) return null
  const sum = (key) => uses.reduce((total, use) => total + use[key], 0)
  return { times: sum('times'), edits: sum('edits'), failed: sum('failed') }
}

/** How often work left a topic and returned to it. @param {Topic} topic @param {Map<string, number>} places */
function returns(topic, places) {
  const at = topic.steps.map((step) => places.get(step.id))
  return at.filter((place, index) => index > 0 && place - at[index - 1] > 1).length
}

/** The file that was picked up again most often. @param {{ topics: SessionTopics }} props */
function ReturnAnswer({ topics: { files, steps } }) {
  const places = new Map(steps.map((step, index) => [step.id, index]))
  let top = null, back = 0
  for (const file of files) {
    const times = returns(file, places)
    if (times > back) { top = file; back = times }
  }
  if (top) return <><Named topic={top} /> came back {counted(back, 'time')} after {stepName(top.steps[0])}.</>
  if (files.length === 0) return 'this session ran commands and touched no files.'
  return files.every((file) => file.steps.length === 1) ? 'each file was worked on once and left alone.' : 'no file was left and picked up again.'
}

export function OverTimeGraph({ topics, width, picked, onPick }) {
  const files = topics.files.slice(0, 14), commands = topics.commands.slice(0, 10)
  if (files.length + commands.length === 0) return <Empty>this session touched no files and ran no commands.</Empty>
  const { start, wide, end, columns } = columnsOf(topics.steps, width)
  const phased = topics.phases[0]?.kind.wire === TopicKind.Phase.wire
  const layout = rowsOf([files, commands], phased ? 64 : 36)
  const spans = !phased ? [] : columns.reduce((list, column) => {
    const label = column.steps[0].phase ?? '', last = list[list.length - 1]
    if (last && last.label === label) last.end = column.x + wide / 2
    else list.push({ label, start: column.x - wide / 2, end: column.x + wide / 2 })
    return list
  }, [])
  const size = Math.min(12, wide - 2)
  const fails = [...files, ...commands].some((topic) => topicTotal(topic, 'failed') > 0)
  return (
    <Frame
      label="files and commands over time" width={width} height={layout.height}
      says={<ReturnAnswer topics={topics} />}
      keys={<><Key kind="solid">edited or ran</Key><Key kind="hollow">read</Key>{fails && <Key kind="failed">failed</Key>}<Key>{columns.some((column) => column.steps.length > 1) ? 'column: a few prompts' : 'column: one prompt'}</Key></>}
    >
      <ColumnNumbers columns={columns} wide={wide} y={16} />
      {spans.map((span) => (
        <g key={span.start}>
          <rect className="txn-gr-box" x={span.start + 0.5} y={28.5} width={span.end - span.start - 1} height={ROW} />
          {span.end - span.start > 40 && <text className="txn-gr-quiet" x={span.start + 6} y={45}>{fit(span.label, span.end - span.start - 12)}</text>}
        </g>
      ))}
      {layout.rows.map(({ heading, topic, y }) => {
        if (heading) return <text key={heading} className="txn-gr-quiet" x={0} y={y + 5}>{heading}</text>
        const used = columns.map((column) => ({ column, use: usedIn(topic, column) })).filter((entry) => entry.use)
        return (
          <Mark key={topic.id} name={`${topic.title}, ${counted(topic.steps.length, 'prompt')}`} picked={isPicked(topic, picked)} lit={picked ? (isPicked(topic, picked) ? 'near' : 'far') : undefined} onPick={() => onPick(topic)}>
            <rect className="txn-gr-hit" x={0} y={y - ROW / 2} width={end} height={ROW} />
            <text x={0} y={y + 5}>{fit(topic.label, start - 12)}</text>
            <line className="txn-gr-thread" x1={used[0].column.x} x2={used[used.length - 1].column.x} y1={y} y2={y} />
            {used.map(({ column, use }) => {
              const kind = use.failed > 0 ? 'failed' : topic.kind.wire === TopicKind.File.wire && use.edits === 0 ? 'hollow' : 'solid'
              return (
                <g key={column.steps[0].id} className="txn-gr-cell" data-kind={kind}>
                  <rect x={column.x - size / 2} y={y - size / 2} width={size} height={size} />
                  {use.failed > 0 && <path d={`M${column.x - size / 2},${y - size / 2} l${size},${size} m0,${-size} l${-size},${size}`} />}
                </g>
              )
            })}
          </Mark>
        )
      })}
    </Frame>
  )
}

export function MatrixGraph({ topics, width, picked, onPick }) {
  const groups = [topics.files.slice(0, 8), topics.names.slice(0, 5), topics.words.slice(0, 10)]
  if (groups.flat().length === 0) return <Empty>nothing comes back often enough to draw.</Empty>
  const after = 56
  const { start, wide, end, columns } = columnsOf(topics.steps, width, after)
  const layout = rowsOf(groups, 28)
  const top = [...groups.flat()].sort((a, b) => b.steps.length - a.steps.length)[0]
  const failed = top.steps.filter((step) => step.failed > 0).length
  return (
    <Frame
      label="topics by turn" width={width} height={layout.height}
      says={<><Named topic={top} /> comes up in {counted(top.steps.length, 'turn')}{failed > 0 && <>, {formatInteger(failed)} of them with a failure</>}.</>}
      keys={<><Key kind="once">once</Key><Key kind="twice">twice</Key><Key kind="often">3 times or more</Key>{columns.some((column) => column.failed > 0) && <Key kind="column">turn with a failure</Key>}</>}
    >
      <ColumnNumbers columns={columns} wide={wide} y={16} until={end + after - textWidth('turns')} />
      <text className="txn-gr-quiet" x={end + after} y={16} textAnchor="end">turns</text>
      {columns.filter((column) => column.failed > 0).map((column) => <rect key={column.steps[0].id} className="txn-gr-column" x={column.x - wide / 2 + 0.5} y={24.5} width={wide - 1} height={layout.height - 28} />)}
      {layout.rows.map(({ heading, topic, y }) => heading
        ? <text key={heading} className="txn-gr-quiet" x={0} y={y + 5}>{heading}</text>
        : (
          <Mark key={topic.id} name={`${topic.title}, ${counted(topic.steps.length, 'turn')}`} picked={isPicked(topic, picked)} lit={picked ? (isPicked(topic, picked) ? 'near' : 'far') : undefined} onPick={() => onPick(topic)}>
            <rect className="txn-gr-hit" x={0} y={y - ROW / 2} width={end + after} height={ROW} />
            <text x={0} y={y + 5}>{fit(topic.label, start - 12)}</text>
            {columns.map((column) => {
              const use = usedIn(topic, column)
              const place = { x: column.x - wide / 2 + 1, y: y - ROW / 2 + 1, width: wide - 2, height: ROW - 2 }
              return use
                ? <rect key={column.steps[0].id} className="txn-gr-heat" data-kind={use.times > 2 ? 'often' : use.times > 1 ? 'twice' : 'once'} {...place} />
                : <circle key={column.steps[0].id} className="txn-gr-dot" cx={column.x} cy={y} r={1} />
            })}
            <text x={end + after} y={y + 5} textAnchor="end">{topic.steps.length}</text>
          </Mark>
        ))}
    </Frame>
  )
}

/* ── words ──────────────────────────────────────────────────────────────────── */

export function WordsGraph({ topics, width, picked, onPick }) {
  const words = useMemo(() => [...topics.words.slice(0, 18), ...topics.names.slice(0, 8)], [topics])
  const layout = useMemo(() => {
    const links = closestPairs(words)
    const most = Math.max(1, ...words.map((word) => word.steps.length))
    const marks = words.map((topic) => {
      const size = 10 + 14 * Math.sqrt(topic.steps.length / most)
      return { id: topic.id, topic, size, text: `${topic.label} ${topic.steps.length}`, width: textWidth(`${topic.label} ${topic.steps.length}`) + size + 8, height: 26 }
    })
    return { links, marks, ...settle(marks, links.map((link) => ({ from: link.from.id, to: link.to.id })), width) }
  }, [words, width])
  if (words.length === 0) return <Empty>no word comes back in more than one prompt.</Empty>
  const top = [...words].sort((a, b) => b.steps.length - a.steps.length)[0]
  // a line runs between the marks, so it starts at the shape and not under its label
  const dot = (id) => { const mark = layout.marks.find((entry) => entry.id === id), at = layout.at.get(id); return { x: at.x - mark.width / 2 + mark.size / 2, y: at.y } }
  return (
    <Frame
      label="words of the prompts" width={width} height={layout.height}
      says={<><Named topic={top} /> is in {formatInteger(top.steps.length)} of {counted(topics.steps.length, 'prompt')}.</>}
      keys={<><Key kind="word">word</Key><Key kind="hollow">code name</Key><Key>number: prompts that use it</Key><Key>line: used together most</Key></>}
    >
      {layout.links.map(({ from, to }) => {
        const a = dot(from.id), b = dot(to.id)
        const lit = picked && (isPicked(from, picked) || isPicked(to, picked) ? 'near' : 'far')
        return <line key={`${from.id} ${to.id}`} className="txn-gr-line" data-lit={lit || undefined} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      })}
      {layout.marks.map(({ id, topic, size, width: wide }) => {
        const { x, y } = dot(id)
        return (
          <Mark key={id} name={`${topic.title}, ${counted(topic.steps.length, 'prompt')}`} picked={isPicked(topic, picked)} lit={litOf(topic, picked)} onPick={() => onPick(topic)}>
            <rect className="txn-gr-plate" x={x} y={y - 9} width={wide - size / 2} height={18} />
            <rect className="txn-gr-hit" x={x - size / 2} y={y - 13} width={wide} height={26} />
            {topic.kind.wire === TopicKind.Word.wire
              ? <circle className="txn-gr-fill" cx={x} cy={y} r={size / 2} />
              : <rect className="txn-gr-hollow" x={x - size / 2} y={y - size / 2} width={size} height={size} />}
            <text className="txn-gr-halo" x={x + size / 2 + 6} y={y + 5}>{topic.label} <tspan className="txn-gr-quiet">{topic.steps.length}</tspan></text>
          </Mark>
        )
      })}
    </Frame>
  )
}

/* ── tools ──────────────────────────────────────────────────────────────────── */

const TOOL_LINES = 16

export function ToolsGraph({ topics, width, picked, onPick, id }) {
  const label = (topic) => `${topic.label} ×${topicTotal(topic, 'times')}`
  const kept = new Set([...topics.tools].sort((a, b) => topicTotal(b, 'times') - topicTotal(a, 'times')).slice(0, 12))
  const tools = topics.tools.filter((tool) => kept.has(tool))
  if (tools.length === 0) return <Empty>this session used no tools.</Empty>
  const { boxes, column, height } = layTools(tools, width, label)
  const at = new Map(boxes.map((box) => [box.topic.id, box]))
  const lines = topics.handovers.filter((entry) => entry.from !== entry.to && at.has(entry.from) && at.has(entry.to))
    // a way back from a failure is the reason to look here, so it is never the one left out
    .sort((a, b) => Number(b.afterFailure) - Number(a.afterFailure)).slice(0, TOOL_LINES)
  const drawn = lines.map((entry) => ({ entry, text: entry.times > 1 ? `${entry.times}×` : stepName(entry.steps[0]), ...toolLine(at.get(entry.from), at.get(entry.to), column, entry.afterFailure) }))
  const places = placeLabels(drawn, boxes)
  const failing = [...tools].sort((a, b) => topicTotal(b, 'failed') - topicTotal(a, 'failed'))[0]
  const failures = topicTotal(failing, 'failed')
  const often = topics.handovers.find((entry) => entry.from !== entry.to && at.has(entry.from) && at.has(entry.to))
  return (
    <Frame
      label="tools in the order they ran" width={width} height={height}
      says={failures > 0
        ? <><Named topic={failing} /> failed {formatInteger(failures)} of the {counted(topicTotal(failing, 'times'), 'time')} it ran.</>
        : often ? <><Named topic={at.get(often.to).topic} /> ran right after <Named topic={at.get(often.from).topic} /> {counted(often.times, 'time')}.</> : 'one tool did all of it.'}
      keys={<><Key kind="arrow">ran next</Key>{lines.some((entry) => entry.afterFailure) && <Key kind="arrow-failed">ran after a failure</Key>}<Key>#n: the prompt it happened in</Key>{topics.tools.length > tools.length && <Key>{tools.length} of {counted(topics.tools.length, 'tool')}</Key>}</>}
    >
      <defs>
        {['next', 'failed', 'near'].map((kind) => (
          <marker key={kind} id={`${id}-${kind}`} className="txn-gr-head" data-kind={kind} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L8,4 L0,8 Z" /></marker>
        ))}
      </defs>
      {drawn.map(({ entry, path }) => {
        const near = picked && (entry.from === picked.id || entry.to === picked.id)
        return (
          <g key={`${entry.from} ${entry.to} ${entry.afterFailure}`} className="txn-gr-next" data-failed={entry.afterFailure || undefined} data-lit={picked ? (near ? 'near' : 'far') : undefined}>
            <path d={path} strokeWidth={entry.times > 2 ? 2 : 1} markerEnd={`url(#${id}-${entry.afterFailure ? 'failed' : near ? 'near' : 'next'})`} />
          </g>
        )
      })}
      {/* every label is over every line, so a line never runs through a number */}
      {drawn.map(({ entry, text }, index) => (
        <g key={`${entry.from} ${entry.to} ${entry.afterFailure}`} className="txn-gr-next" data-failed={entry.afterFailure || undefined} data-lit={picked ? (entry.from === picked.id || entry.to === picked.id ? 'near' : 'far') : undefined}>
          <text className="txn-gr-halo txn-gr-quiet" x={places[index].x} y={places[index].y} textAnchor="middle">{text}</text>
        </g>
      ))}
      {boxes.map(({ topic, text, x, y, width: wide, height: high }) => (
        <Mark key={topic.id} className="txn-gr-tool" name={[topic.title, `ran ${counted(topicTotal(topic, 'times'), 'time')}`, topicTotal(topic, 'failed') > 0 && `${topicTotal(topic, 'failed')} failed`].filter(Boolean).join(', ')} picked={isPicked(topic, picked)} onPick={() => onPick(topic)}>
          <rect x={x - wide / 2} y={y - high / 2} width={wide} height={high} />
          <text x={x} y={y + 5} textAnchor="middle">{text}</text>
        </Mark>
      ))}
    </Frame>
  )
}

/* ── network ────────────────────────────────────────────────────────────────── */

/** The busiest topics as rows of their own, and one row for the rest. */
function withRest(list, limit, column, one) {
  const shown = list.slice(0, list.length === limit + 1 ? limit + 1 : limit)
  const rest = list.slice(shown.length)
  const nodes = shown.map((topic) => ({ id: topic.id, label: topic.label, topic, members: [topic], column }))
  return rest.length === 0 ? nodes : [...nodes, { id: `rest-${column}`, label: `${formatInteger(rest.length)} more ${one}s`, topic: null, members: rest, column }]
}

/** Every step the two rows share, by what happened to the file in it. */
function linksBetween(from, to, kindOf) {
  const kinds = new Map()
  for (const step of new Set(from.members.flatMap((topic) => topic.steps))) {
    const kind = to.members.some((topic) => topic.uses.has(step.id)) ? kindOf(step) : null
    if (kind) kinds.set(kind, [...(kinds.get(kind) ?? []), step])
  }
  return [...kinds].map(([kind, steps]) => ({ from: from.id, to: to.id, kind, steps }))
}

const BAND_KINDS = Object.values(FlowLinkKind)

export function NetworkGraph({ topics, width, picked, onPick, id }) {
  const flow = useMemo(() => {
    const parts = withRest(topics.phases, 7, 0, 'part')
    const files = withRest(topics.files, 6, 1, 'file')
    const words = withRest(topics.words, 5, 2, 'word')
    const fileKind = (file) => (step) => {
      const uses = file.members.map((topic) => topic.uses.get(step.id)).filter(Boolean)
      return uses.some((use) => use.failed > 0) ? 'failed' : uses.some((use) => use.edits > 0) ? 'edited' : 'read'
    }
    const links = [
      ...parts.flatMap((part) => files.flatMap((file) => linksBetween(part, file, fileKind(file)))),
      ...files.flatMap((file) => words.flatMap((word) => linksBetween(file, word, () => 'mentioned'))),
    ]
    const joined = new Set(links.flatMap((link) => [link.from, link.to]))
    const nodes = [...parts, ...files, ...words].filter((node) => joined.has(node.id))
    const height = Math.max(360, Math.max(parts.length, files.length, words.length) * 60)
    return { nodes, height, ...(nodes.length > 0 ? layFlow(nodes, links, height) : { at: new Map(), bands: [] }) }
  }, [topics])
  if (flow.nodes.length === 0) return <Empty>this session touched no files, so there is nothing to connect.</Empty>
  const top = 32, bar = 12
  const left = Math.min(168, width * 0.24), right = width - Math.min(144, width * 0.22)
  const xs = [left, (left + right) / 2, right]
  const spread = (file) => topics.phases.filter((part) => sharedSteps(part, file) > 0).length
  const widest = [...topics.files].sort((a, b) => spread(b) - spread(a))[0]
  const phased = topics.phases[0].kind.wire === TopicKind.Phase.wire
  return (
    <Frame
      label="turns, files and words joined by bands" width={width} height={flow.height + top + 8}
      says={<><Named topic={widest} /> was worked on in {formatInteger(spread(widest))} of {counted(topics.phases.length, phased ? 'phase' : 'part')} of the session.</>}
      keys={<><Key kind="solid">edited</Key><Key kind="read">read</Key><Key kind="mentioned">word in the same prompt</Key>{flow.bands.some((band) => band.link.kind === FlowLinkKind.Failed) && <Key kind="failed-band">failed</Key>}<Key>thicker: more prompts</Key></>}
    >
      <defs>
        {BAND_KINDS.flatMap((kind) => ['', '-near'].map((lit) => (
          <pattern key={kind + lit} id={`${id}-${kind}${lit}`} className="txn-gr-pattern" data-kind={kind} data-lit={lit ? 'near' : undefined} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect className="txn-gr-ground" width="6" height="6" />
            {kind === FlowLinkKind.Read && <path d="M-1,1 l2,-2 M0,6 l6,-6 M5,7 l2,-2" />}
            {kind === FlowLinkKind.Mentioned && <circle cx="3" cy="3" r="1" />}
            {kind === FlowLinkKind.Failed && <path d="M0,0 l6,6 M6,0 l-6,6" />}
          </pattern>
        )))}
      </defs>
      {[phased ? 'phase' : 'turns', 'file', 'word'].map((name, index) => <text key={name} className="txn-gr-quiet" x={index === 0 ? xs[0] : index === 1 ? xs[1] + bar / 2 : xs[2]} y={14} textAnchor={index === 0 ? 'end' : index === 1 ? 'middle' : 'start'}>{name}</text>)}
      <g transform={`translate(0,${top})`}>
        {flow.bands.map(({ link, ...band }) => {
          const from = flow.at.get(link.from), to = flow.at.get(link.to)
          const near = picked && (link.from === picked.id || link.to === picked.id)
          return <path key={`${link.from} ${link.to} ${link.kind}`} className="txn-gr-band" data-lit={picked ? (near ? 'near' : 'far') : undefined} fill={`url(#${id}-${link.kind}${near ? '-near' : ''})`} d={bandPath(xs[from.column] + bar, xs[to.column], band)} />
        })}
        {flow.nodes.map((node) => {
          const { y, height, column } = flow.at.get(node.id)
          const middle = y + height / 2 + 5
          const room = column === 0 ? left - 8 : column === 1 ? (right - left) / 2 - bar - 12 : width - right - bar - 8
          const inside = (
            <>
              <rect className="txn-gr-hit" x={column === 0 ? 0 : xs[column]} y={middle - 5 - Math.max(height, ROW) / 2} width={room + bar + 8} height={Math.max(height, ROW)} />
              <rect className="txn-gr-fill" x={xs[column]} y={y} width={bar} height={Math.max(2, height)} />
              <text className="txn-gr-halo" x={column === 0 ? xs[0] - 8 : xs[column] + bar + 8} y={middle} textAnchor={column === 0 ? 'end' : 'start'}>{fit(node.label, room)}</text>
            </>
          )
          return node.topic
            ? <Mark key={node.id} name={`${node.topic.title}, ${counted(node.topic.steps.length, 'prompt')}`} picked={isPicked(node.topic, picked)} lit={litOf(node.topic, picked)} onPick={() => onPick(node.topic)}>{inside}</Mark>
            : <g key={node.id} className="txn-gr-rest" data-lit={picked ? 'far' : undefined}>{inside}</g>
        })}
      </g>
    </Frame>
  )
}

/* ── turns and topics ───────────────────────────────────────────────────────── */

export function TopicsGraph({ topics, width, picked, onPick, onRead }) {
  const list = [topics.files.slice(0, 8), topics.names.slice(0, 5), topics.words.slice(0, 9)].flat()
  if (list.length === 0) return <Empty>nothing comes back often enough to draw.</Empty>
  const cells = stepCells(topics.steps, 36)
  const groups = [TopicKind.File, TopicKind.Name, TopicKind.Word].map((kind) => list.filter(byKind(kind)))
  const { rows, height: tall } = rowsOf(groups, 0)
  const height = Math.max(cells.length * ROW, tall)
  const space = height / cells.length, extra = (height - tall) / 2
  const from = textWidth(cells.reduce((most, cell) => (cell.range.length > most.length ? cell.range : most), '')) + 24
  const to = width - Math.min(200, Math.round(width * 0.42))
  const lines = rows.filter((row) => row.topic).flatMap(({ topic, y }) => cells.map((cell, index) => ({ topic, cell, y1: (index + 0.5) * space, y2: y + extra })).filter(({ cell }) => usedIn(topic, cell)))
  const top = [...list].sort((a, b) => b.steps.length - a.steps.length)[0]
  const middle = (from + to) / 2
  return (
    <Frame
      label="turns joined to their topics" width={width} height={height}
      says={<><Named topic={top} /> joins {counted(top.steps.length, 'turn')}, from {stepName(top.steps[0])} to {stepName(top.steps[top.steps.length - 1])}.</>}
      keys={<><Key kind="solid">turn, pick it to read</Key>{cells.some((cell) => cell.failed > 0) && <Key kind="failed">turn with a failure</Key>}<Key>line: the topic comes up in that turn</Key></>}
    >
      {lines.map(({ topic, cell, y1, y2 }) => (
        <path key={`${topic.id} ${cell.steps[0].id}`} className="txn-gr-line" data-lit={picked ? (isPicked(topic, picked) ? 'near' : 'far') : undefined} d={`M${from},${y1} C${middle},${y1} ${middle},${y2} ${to},${y2}`} />
      ))}
      {cells.map((cell, index) => {
        const y = (index + 0.5) * space
        const lit = picked ? (usedIn(picked, cell) ? 'near' : 'far') : undefined
        return (
          <Mark key={cell.steps[0].id} className="txn-gr-turn" name={`read turn ${cell.range}${cell.failed ? `, ${cell.failed} failed` : ''}`} lit={lit} onPick={() => onRead(cell.steps[0].turn)}>
            <rect className="txn-gr-hit" x={0} y={y - ROW / 2} width={from + 4} height={ROW} />
            <text x={from - 16} y={y + 5} textAnchor="end">{cell.range || 'start'}</text>
            <g className="txn-gr-cell" data-kind={cell.failed ? 'failed' : 'solid'}>
              <rect x={from - 8} y={y - 4} width={8} height={8} />
              {cell.failed > 0 && <path d={`M${from - 8},${y - 4} l8,8 m0,-8 l-8,8`} />}
            </g>
          </Mark>
        )
      })}
      {rows.map(({ heading, topic, y }) => heading
        ? <text key={heading} className="txn-gr-quiet" x={to + 14} y={y + extra + 5}>{heading}</text>
        : (
          <Mark key={topic.id} name={`${topic.title}, ${counted(topic.steps.length, 'turn')}`} picked={isPicked(topic, picked)} lit={picked ? (isPicked(topic, picked) ? 'near' : 'far') : undefined} onPick={() => onPick(topic)}>
            <rect className="txn-gr-hit" x={to - 6} y={y + extra - ROW / 2} width={width - to + 6} height={ROW} />
            <circle className="txn-gr-fill" cx={to} cy={y + extra} r={4} />
            <text x={to + 14} y={y + extra + 5}>{fit(topic.label, width - to - 14)}</text>
          </Mark>
        ))}
    </Frame>
  )
}
