import {
  Pencil, FileText, Play, Flag, AlertTriangle, GitCommitHorizontal, Sparkles,
  RefreshCw, RotateCcw, CornerDownRight, ChevronRight, X,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import StepsWaterfall, { formatDuration } from '../StepsWaterfall.jsx'
import { Term } from '../Explainer.jsx'
import { Presentation as PresentationValue, TranscriptTab } from './state-capabilities.js'

/* OutlineRail — the left rail's per-tab outline, lifted verbatim from the canonical mockup
   (src/mockups/inuse/TranscriptApp.jsx:1691). DUMB: it reads the cooked slices off the
   `TranscriptViewModel` (files / highlights / annotations / tasks) and never parses wire.
   Each tab projects a different slice:
     • diffs       → edited files by churn
     • files       → every touched file, by name
     • highlights  → vm.highlights (BACKS the highlights tab)
     • annotations → the cooked friction annotations, grouped by kind
     • trace       → the per-task duration waterfall (StepsWaterfall), or, in the ledger
                     presentation, one card per task (#turn, duration, prompt)
   Exported as `TranscriptOutlineRail`. */

/** @typedef {import('./view-model.js').TranscriptViewModel} TranscriptViewModel */
/** @typedef {import('./view-model.js').AnnotationVM} AnnotationVM */
/** @typedef {import('./state-capabilities.js').Presentation} Presentation */

/* highlight kind → glyph (the cooked HighlightVM carries a semantic `kind`, not a component). */
const HIGHLIGHT_ICON = { request: Play, phase: Flag, error: AlertTriangle, checkpoint: GitCommitHorizontal, final: Sparkles }

/* annotation kind → label + glyph + tooltip (mirrors the mockup's ANNOTATION_META). */
const ANNOTATION_META = {
  error: { label: 'error', icon: AlertTriangle, tip: 'a tool returned an error or a non-zero exit code' },
  retry: { label: 'retry', icon: RefreshCw, tip: 'two or more calls failed in a row' },
  revert: { label: 're-edit', icon: RotateCcw, tip: 'a file was edited again after an earlier change' },
  subagent: { label: 'subagent', icon: CornerDownRight, tip: 'a subagent was started here' },
}
const ANNOTATION_ORDER = ['error', 'retry', 'revert', 'subagent']

/** the nearest ancestor that scrolls vertically, or null. */
function scrollParent(node) {
  for (let el = node?.parentElement; el; el = el.parentElement) {
    const overflowY = getComputedStyle(el).overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el
  }
  return null
}

/* the ledger's user-turn cards. The rail follows the reader: when the task holding the active
   turn changes, its card is scrolled into the rail's view (the nearest edge, instantly), so a deep
   transcript never leaves the current card out of sight. Only the rail scrolls; the page and the
   trace stay where the reader put them. A rail shorter than the card, as while the page is still
   laying out, stops at the card's top. */
const AWAITED_ROWS = 8
const AWAITED_LINES = 3

/** Rows that hold the place of user turns still on their way. How many user turns are coming isn't known,
    only how many turns, so there are never more rows than turns and never more than fill the rail. */
function AwaitedRows({ turns }) {
  return Array.from({ length: Math.min(turns, AWAITED_ROWS) }, (_, row) => (
    <li key={`awaited-${row}`} aria-hidden="true">
      <span className="txn-rail-turn txn-rail-turn-awaited">
        <span className="txn-rail-turn-top"><span><span className="txn-rail-bar" /></span></span>
        <span className="txn-rail-turn-copy">{Array.from({ length: AWAITED_LINES }, (_line, line) => <span key={line} className="txn-rail-bar" />)}</span>
      </span>
    </li>
  ))
}

function LedgerTurnCards({ viewModel, activeTurn, onJump, only, onClearOnly, awaited }) {
  const listRef = useRef(null)
  const turns = viewModel?.turns ?? []
  const tasks = viewModel?.tasks ?? []
  const activeTask = tasks.find((task) => (task.turnIndices ?? []).includes(activeTurn))
  const activeKey = activeTask ? activeTask.id ?? activeTask.turnIndices?.[0] : null
  useEffect(() => {
    if (activeKey == null) return
    const card = listRef.current?.querySelector('.txn-rail-turn[aria-current="true"]')
    const scroller = card && scrollParent(card)
    if (!scroller) return
    const view = scroller.getBoundingClientRect()
    const box = card.getBoundingClientRect()
    if (box.top < view.top) scroller.scrollTop -= view.top - box.top
    else if (box.bottom > view.bottom) scroller.scrollTop += Math.min(box.bottom - view.bottom, box.top - view.top)
  }, [activeKey])
  const shown = only ? tasks.filter((task) => only.has(task.id)) : tasks
  return (
    <>
    {only && (
      <p className="txn-rail-only tnum">
        <span>{shown.length} of {tasks.length} match</span>
        <button type="button" className="txn-rail-only-clear" aria-label="show every user turn" title="show every user turn" onClick={onClearOnly}><X size={14} aria-hidden="true" /></button>
      </p>
    )}
    <ul className="txn-rail-turns" ref={listRef}>
      {shown.map((task) => {
        const first = task.turnIndices?.[0]
        if (first == null) return null
        const firstTurn = turns.find((turn) => turn.index === first)
        const active = task === activeTask
        const prompt = task.displayPrompt ?? task.prompt
        return (
          <li key={task.id ?? first}>
            <button
              type="button"
              className="txn-rail-turn"
              aria-current={active ? 'true' : undefined}
              title={prompt}
              onClick={() => onJump(first)}
            >
              <span className="txn-rail-turn-top">
                {!firstTurn?.numberAbsent && <b className="tnum">#{firstTurn?.label ?? task.index}</b>}
                <span className="tnum">{formatDuration(task.durationMs)}</span>
              </span>
              <span className="txn-rail-turn-copy">{prompt}</span>
            </button>
          </li>
        )
      })}
      {!only && awaited > 0 && <AwaitedRows turns={awaited} />}
    </ul>
    </>
  )
}

/**
 * @param {object} props
 * @param {TranscriptViewModel} props.viewModel
 * @param {import('./state-capabilities.js').TranscriptTab} props.tab
 * @param {Presentation} [props.presentation]          chrome mode; defaults to 'classic'
 * @param {number} [props.activeTurn]                   the active TURN INDEX, for the ledger cards
 * @param {(turnIndex: number) => void} [props.onJump]
 * @param {ReadonlySet<string> | null} [props.only]    the ids of the tasks to list, for a pick in a graph; ledger cards only
 * @param {() => void} [props.onClearOnly]
 * @param {number} [props.awaited]   how many turns after the listed ones are on their way; ledger cards only
 * @param {boolean} [props.partial]   only a part of the session is loaded, so its task times add up to no total
 */
export default function OutlineRail({ viewModel, tab, onJump = () => {}, presentation = PresentationValue.Classic, activeTurn, only = null, onClearOnly, awaited = 0, partial = false }) {
  const files = viewModel?.files ?? []
  const highlights = viewModel?.highlights ?? []
  /* the cooked friction annotations: prefer the analytics-derived patterns, else the per-turn
     annotations flattened off the turns (both are AnnotationVM). */
  const annotations =
    viewModel?.analytics?.patternAnnotations ?? (viewModel?.turns ?? []).flatMap((t) => t.annotations ?? [])

  if (tab === TranscriptTab.Diffs) {
    return (
      <ul className="txn-outline">
        {files.filter((f) => f.edited).sort((a, b) => b.adds + b.dels - (a.adds + a.dels)).map((f) => (
          <li key={f.path}>
            <button type="button" className="txn-ol-row" onClick={() => onJump(f.turn ?? 0)}>
              <Pencil size={14} aria-hidden="true" />
              <span className="txn-ol-leaf mono">{f.leaf}</span>
              <span className="txn-churn tnum"><span className="txn-churn-add">+{f.adds}</span> <span className="txn-churn-del">−{f.dels}</span></span>
            </button>
          </li>
        ))}
      </ul>
    )
  }

  if (tab === TranscriptTab.Files) {
    return (
      <ul className="txn-outline">
        {[...files].sort((a, b) => a.leaf.localeCompare(b.leaf)).map((f) => (
          <li key={f.path}>
            <button type="button" className="txn-ol-row" onClick={() => onJump(f.turn ?? 0)}>
              <FileText size={14} aria-hidden="true" />
              <span className="txn-ol-leaf mono">{f.leaf}</span>
              <span className="txn-ol-meta tnum">{f.reads}r {f.edits}e {f.writes}w</span>
            </button>
          </li>
        ))}
      </ul>
    )
  }

  if (tab === TranscriptTab.Highlights) {
    return (
      <ul className="txn-outline">
        {highlights.map((h) => {
          const Icon = HIGHLIGHT_ICON[h.kind] ?? ChevronRight
          const isStatic = h.kind === 'checkpoint'
          return (
            <li key={h.id}>
              <button type="button" className="txn-ol-row" disabled={isStatic} onClick={() => !isStatic && onJump(h.turn)}>
                <Icon size={14} aria-hidden="true" className={h.err ? 'txn-ol-err' : ''} />
                <span className="txn-ol-leaf">{h.title}</span>
              </button>
            </li>
          )
        })}
      </ul>
    )
  }

  if (tab === TranscriptTab.Annotations) {
    return (
      <div className="txn-outline-grouped">
        {ANNOTATION_ORDER.map((kind) => {
          const items = annotations.filter((a) => a.kind === kind)
          if (!items.length) return null
          const meta = ANNOTATION_META[kind]
          const Icon = meta.icon
          return (
            <div key={kind} className="txn-ol-group">
              <div className="txn-ol-grouphead"><Term def={meta.tip}><Icon size={14} aria-hidden="true" /> {meta.label} <span className="chipx-count">{items.length}</span></Term></div>
              <ul className="txn-outline">
                {items.map((a) => {
                  const turn = (viewModel?.turns ?? []).find((t) => t.index === a.turn)
                  const turnDisplay = turn && !turn.numberAbsent && turn.label ? turn.label : a.turn
                  return (
                    <li key={a.id}>
                      <button type="button" className="txn-ol-row" onClick={() => onJump(a.turn)}>
                        <span className="txn-ol-leaf tnum">turn {turnDisplay}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
    )
  }

  /* trace in the ledger presentation → one card per task: its #turn, its duration, and the
     prompt the reader is jumping to. The card covering the active turn is marked current. A
     task with no first turn offers no destination, so it is skipped rather than sent to turn 0. */
  if (tab === TranscriptTab.Trace && presentation === PresentationValue.Ledger) {
    return (
      <LedgerTurnCards viewModel={viewModel} activeTurn={activeTurn} onJump={onJump} only={only} onClearOnly={onClearOnly} awaited={awaited} />
    )
  }

  /* trace → the per-task duration trail. Map each cooked TaskGroupVM onto a StepsWaterfall row;
     `id` is the first turn of the task so onJump scrolls there (stays on the trace tab). */
  const turns = viewModel?.turns ?? []
  const waterfallTasks = (viewModel?.tasks ?? []).map((t) => {
    const first = t.turnIndices?.[0]
    const firstTurn = first != null ? turns.find((turn) => turn.index === first) : undefined
    return {
      id: String(first ?? t.index),
      index: t.index,
      ...(!firstTurn?.numberAbsent && firstTurn?.label ? { label: firstTurn.label } : {}),
      prompt: t.displayPrompt ?? t.prompt,
      durationMs: t.durationMs ?? 0,
      tools: t.tools,
      outcome: t.outcome,
      error: t.error,
    }
  })
  return (
    <StepsWaterfall
      className="txn-ol-waterfall"
      tasks={waterfallTasks}
      totalMs={partial ? 0 : undefined}
      label="user turns by duration"
      onJump={(id) => onJump(Number(id))}
    />
  )
}
