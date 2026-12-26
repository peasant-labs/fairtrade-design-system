import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowRight, X } from 'lucide-react'
import Menu from '../../Menu.jsx'
import Tabs from '../../Tabs.jsx'
import { formatDurationMs } from '../time.js'
import { formatInteger } from '../../format.js'
import { GRAPH_VIEWS, GraphView, graphViewOf } from './views.js'
import { TopicKind, findTopic, sessionTopics, topicMs, topicTotal } from './topics.js'
import { EffortGraph, MatrixGraph, NetworkGraph, OverTimeGraph, ToolsGraph, TopicsGraph, WordsGraph } from './drawings.jsx'
import SessionOverview from '../SessionOverview.jsx'
import { Named, counted, stepName } from './marks.jsx'

/* One session, drawn seven ways, and the host's own flow graph beside them. A pick in any drawing
   lists its turns beside it, or under it where there is no room, so a graph always leads back to what
   was said and done. */

/** Below this the network and tool drawings cannot be read; the drawing scrolls sideways instead. */
const LEAST = { [GraphView.Network.wire]: 620, [GraphView.Tools.wire]: 440 }
/** The turns of a pick stand beside the drawing once the widest drawing still fits next to them. */
const SIDE = { width: 272, gap: 24 }
const BESIDE = Math.max(...Object.values(LEAST)) + SIDE.gap + SIDE.width
const DRAWINGS = {
  [GraphView.Effort.wire]: EffortGraph,
  [GraphView.OverTime.wire]: OverTimeGraph,
  [GraphView.Words.wire]: WordsGraph,
  [GraphView.Tools.wire]: ToolsGraph,
  [GraphView.Network.wire]: NetworkGraph,
  [GraphView.Topics.wire]: TopicsGraph,
  [GraphView.Matrix.wire]: MatrixGraph,
}

/** The views a reader meets first; the rest wait behind one door. */
const IN_VIEW = [GraphView.Overview, GraphView.OverTime]

/** The heading one level under another. @param {string} heading */
const headingUnder = (heading) => /** @type {'h3' | 'h4' | 'h5' | 'h6'} */ (`h${Math.min(6, Number(heading[1]) + 1)}`)

/** The inner width of a node, kept up to date. */
function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

/** What the pick amounts to over the whole session. */
function factsOf(topic) {
  const failed = topicTotal(topic, 'failed'), edits = topicTotal(topic, 'edits'), times = topicTotal(topic, 'times')
  const ended = failed > 0 ? `${formatInteger(failed)} failed` : ''
  switch (topic.kind.wire) {
    case TopicKind.File.wire: return [formatDurationMs(topicMs(topic)), edits > 0 && counted(edits, 'edit'), times - edits - failed > 0 && counted(times - edits - failed, 'read'), ended]
    case TopicKind.Command.wire:
    case TopicKind.Tool.wire: return [`ran ${counted(times, 'time')}`, ended]
    case TopicKind.Name.wire:
    case TopicKind.Word.wire: return [`in ${counted(topic.steps.length, 'prompt')}`]
    default: return [counted(topic.steps.length, 'prompt'), formatDurationMs(topicMs(topic)), ended]
  }
}

/** What the pick did in one turn. */
function factsIn(topic, step) {
  const use = topic.uses.get(step.id)
  if (topic.kind.wire !== TopicKind.File.wire) return use.failed > 0 ? `${formatInteger(use.failed)} failed` : ''
  return [use.edits > 0 && counted(use.edits, 'edit'), use.failed > 0 && `${formatInteger(use.failed)} failed`, use.edits + use.failed === 0 && 'read'].filter(Boolean).join(', ')
}

function PickedTurns({ topic, onRead, onClear }) {
  return (
    <section className="txn-gr-picked" aria-label="turns of the pick">
      <header className="txn-gr-picked-head">
        <span className="txn-gr-swatch" data-kind="picked" aria-hidden="true" />
        <p><Named topic={topic} /> <span className="tnum">{factsOf(topic).filter(Boolean).join(', ')}</span></p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRead(topic.steps[0].turn)}>read {counted(topic.steps.length, 'turn')} <ArrowRight size={14} aria-hidden="true" /></button>
        <button type="button" className="txn-gr-clear" aria-label="clear the pick" title="clear" onClick={onClear}><X size={14} aria-hidden="true" /></button>
      </header>
      <ul>
        {topic.steps.map((step) => (
          <li key={step.id}>
            <button type="button" className="txn-gr-step" onClick={() => onRead(step.turn)}>
              <b className="tnum">{stepName(step)}</b>
              <span className="txn-gr-step-copy">{step.prompt || 'before the first prompt'}</span>
              <span className="txn-gr-step-facts tnum">{factsIn(topic, step)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * @param {object} props
 * @param {import('../insight.js').SessionInsight} props.insight
 * @param {string} props.view                          a `GraphView` wire value
 * @param {(view: string) => void} props.onViewChange
 * @param {string | null} props.picked                 a topic id
 * @param {(id: string | null, stepIds: string[]) => void} props.onPick
 * @param {(turn: number) => void} props.onRead        opens the transcript at a turn
 * @param {import('react').ReactNode} [props.flow]      the host's own graph; its tab is left out without one
 * @param {import('react').ReactNode} [props.note]      says what part of the session is drawn
 * @param {Pick<import('react').ComponentProps<typeof SessionOverview>, 'session' | 'usual' | 'tokens'>} [props.overview]  what the overview needs beside the insight; its tab is left out without it
 * @param {boolean} [props.drawings]                   default true: the drawings of the session; false leaves the overview and the host's own graph
 * @param {boolean} [props.waiting]                    the whole session is on its way, so nothing is drawn yet
 * @param {'h2' | 'h3' | 'h4' | 'h5' | 'h6'} [props.heading]
 */
export default function SessionGraphs({ insight, view, onViewChange, picked, onPick, onRead, flow, note, overview, drawings = true, waiting = false, heading: Heading = 'h3' }) {
  const id = useId()
  const [ref, width] = useWidth()
  const drawingRef = useRef(null)
  const topics = useMemo(() => sessionTopics(insight), [insight])
  const pick = findTopic(topics, picked)
  const offered = GRAPH_VIEWS.filter((entry) => (entry === GraphView.Flow ? flow != null : entry === GraphView.Overview ? overview !== undefined : drawings))
  const current = offered.find((entry) => entry === graphViewOf(view)) ?? (offered.includes(GraphView.Overview) ? GraphView.Overview : GraphView.OverTime)
  // a view taken from behind the door gets a tab for as long as it is open
  const views = offered.filter((entry) => !drawings || IN_VIEW.includes(entry) || entry === current)
  const behind = offered.filter((entry) => !views.includes(entry))

  // one mark is in the tab order: the picked one, or the first
  useEffect(() => {
    const marks = [...(drawingRef.current?.querySelectorAll('[data-mark]') ?? [])]
    const stop = marks.find((mark) => mark.getAttribute('aria-pressed') === 'true') ?? marks[0]
    marks.forEach((mark) => { mark.tabIndex = mark === stop ? 0 : -1 })
  })

  function onKeyDown(event) {
    if (event.key === 'Escape' && pick) { event.stopPropagation(); onPick(null, []); return }
    const marks = [...drawingRef.current.querySelectorAll('[data-mark]')]
    const at = marks.indexOf(document.activeElement)
    const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: marks.length - 1 }[event.key]
    if (at < 0 || next === undefined) return
    event.preventDefault()
    event.stopPropagation()
    marks[Math.min(marks.length - 1, Math.max(0, next))].focus()
  }

  const listed = pick && !waiting && current !== GraphView.Flow && current !== GraphView.Overview
  const beside = listed && width >= BESIDE
  // the drawing is laid out again for the room it has left, so what was picked is brought back into view
  useEffect(() => {
    drawingRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [beside])

  const Drawing = DRAWINGS[current.wire]
  const content = current === GraphView.Flow ? flow : current === GraphView.Overview ? (
    <div className="txn-gr-body">
      <Heading className="txn-gr-ask">{current.question}</Heading>
      {!waiting && <div className="txn-overview"><SessionOverview insight={insight} onJump={onRead} heading={headingUnder(Heading)} {...overview} /></div>}
    </div>
  ) : (
    <div className="txn-gr-body">
      <Heading className="txn-gr-ask">{current.question}</Heading>
      {!waiting && width > 0 && (
        <div className="txn-gr-drawing" ref={drawingRef} onKeyDown={onKeyDown}>
          <Drawing id={id} topics={topics} width={Math.max(beside ? width - SIDE.gap - SIDE.width : width, LEAST[current.wire] ?? 0)} picked={pick} onRead={onRead}
            onPick={(topic) => (topic.id === picked ? onPick(null, []) : onPick(topic.id, topic.steps.map((step) => step.id)))} />
        </div>
      )}
    </div>
  )
  return (
    <div className="txn-graphs" data-beside={beside || undefined} style={beside ? { '--txn-gr-side': `${SIDE.width}px` } : undefined}>
      {note}
      {behind.length > 0 && <div className="txn-gr-door"><Menu label="more graphs" align="end" size="sm" items={behind.map((entry) => ({ label: entry.label, onSelect: () => onViewChange(entry.wire) }))} /></div>}
      <div className="txn-gr-measure" ref={ref} aria-hidden="true" />
      {views.length === 1 && !drawings ? <div className="tabpanel" role="region" aria-label={current.label} tabIndex={0}>{content}</div> : <Tabs aria-label="graphs" value={current.wire} onChange={onViewChange} tabs={views.map((entry) => ({ id: entry.wire, label: entry.label, content: entry === current ? content : null }))} />}
      {listed && <PickedTurns topic={pick} onRead={onRead} onClear={() => onPick(null, [])} />}
    </div>
  )
}
