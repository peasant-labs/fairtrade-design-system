/* The trajectory graph view: the @xyflow engine that lays out a transcript as a
   node-link trajectory and renders each node with this package's presentation-only
   graph visuals.

   It reuses the `turnsToFlow` mapper, so the topology stays consistent with the
   list view, while every visual element comes from the design system.

   `@xyflow/react` is an OPTIONAL PEER DEPENDENCY of this package. A host installs
   it (and imports `@xyflow/react/dist/style.css` once) only if it mounts this
   graph; an app that imports only `@peasant-labs/fairtrade/ui` never pulls it in. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  ReactFlow,
  MiniMap,
  Background,
  BackgroundVariant,
  useNodesState,
  useEdgesState,
  useReactFlow,
  ReactFlowProvider,
} from '@xyflow/react'
import { Role } from '@peasant-labs/schema'
import { turnsToFlow, computeLaneHeaders } from './turnsToFlow.js'
import { useCanvasSync } from './useCanvasSync.js'
import { useSameValue } from './useSameValue.js'
import { NODE_DIMENSIONS, EDGE_DEFAULTS, firstView } from './constants.js'
import { TurnCardNode } from './nodes/TurnCardNode.jsx'
import { ToolPillNode } from './nodes/ToolPillNode.jsx'
import { SubagentBranchNode } from './nodes/SubagentBranchNode.jsx'
import { GraphControls } from './GraphControls.jsx'
import { TrajectoryGraphLegend } from './TrajectoryGraphLegend.jsx'

/** @typedef {import('./types.js').TurnNodeData} TurnNodeData */

/** @param {{ type?: string }} node */
const isTurn = (node) => node.type === 'turn'

/**
 * The turn drawn nearest to a height of the canvas.
 * @param {import('./types.js').FlowNode[]} nodes
 * @param {number} height
 */
function turnNearest(nodes, height) {
  const away = (/** @type {import('./types.js').FlowNode} */ node) => Math.abs(node.position.y + NODE_DIMENSIONS.turnBaseHeight / 2 - height)
  return nodes.reduce((/** @type {import('./types.js').FlowNode | null} */ nearest, node) => (isTurn(node) && (!nearest || away(node) < away(nearest)) ? node : nearest), null)
}

/** The custom node registry the engine renders each node type through. */
const nodeTypes = {
  turn: TurnCardNode,
  toolCall: ToolPillNode,
  subagentLane: SubagentBranchNode,
}

/**
 * @typedef {import('./types.js').TrajectoryCanvasProps & {
 *   provider?: import('@peasant-labs/schema').Harness,
 *   className?: string,
 * }} TrajectoryGraphProps
 */

/**
 * The trajectory graph. Owns its own `<ReactFlowProvider>`, so a host can mount
 * it directly (for example into the transcript viewer's graph slot).
 * @param {TrajectoryGraphProps} props
 * @returns {JSX.Element}
 */
export function TrajectoryGraph(props) {
  return (
    <ReactFlowProvider>
      <TrajectoryGraphCanvas {...props} />
    </ReactFlowProvider>
  )
}

/**
 * The canvas itself. Split out because the @xyflow hooks it uses require an
 * enclosing provider.
 * @param {TrajectoryGraphProps} props
 * @returns {JSX.Element}
 */
function TrajectoryGraphCanvas({
  turns: givenTurns,
  toolVMsByTurn: givenToolVMs,
  filteredTurns: givenFilteredTurns,
  phases: givenPhases,
  annotations: givenAnnotations,
  searchMatches: givenMatches,
  searchQuery,
  activeMatchIndex,
  focusTurn: focusTurnCmd,
  focusPhase: focusPhaseCmd,
  onPhaseActivate,
  onViewportChange,
  selectedTurns: givenSelection,
  provider,
  className = '',
}) {
  const rf = useReactFlow()
  // a host may build these again on every render; the graph is only worked out again when they differ
  const turns = useSameValue(givenTurns)
  const toolVMsByTurn = useSameValue(givenToolVMs)
  const phases = useSameValue(givenPhases)
  const annotations = useSameValue(givenAnnotations)
  const searchMatches = useSameValue(givenMatches)
  const selectedTurns = useSameValue(givenSelection)
  const { focusTurn, focusPhase } = useCanvasSync(phases, turns, onPhaseActivate)

  // the filtered turns are found by identity, so both lists are read as the host gave them
  const filteredIndices = useSameValue(useMemo(() => {
    /** @type {Set<number>} */
    const positions = new Set()
    if (givenFilteredTurns.length === givenTurns.length) return positions
    const filteredSet = new Set(givenFilteredTurns)
    for (let i = 0; i < givenTurns.length; i++) {
      if (filteredSet.has(givenTurns[i])) positions.add(i)
    }
    return positions
  }, [givenTurns, givenFilteredTurns]))

  const flowGraph = useMemo(
    () =>
      turnsToFlow({
        turns,
        toolVMsByTurn,
        phases,
        annotations,
        searchMatches,
        filteredIndices,
        searchQuery,
        selectedTurns,
      }),
    [turns, toolVMsByTurn, phases, annotations, searchMatches, filteredIndices, searchQuery, selectedTurns],
  )

  const nodesWithProvider = useMemo(
    () => flowGraph.nodes.map((n) => (n.type === 'turn' ? { ...n, data: { ...n.data, provider } } : n)),
    [flowGraph.nodes, provider],
  )

  const laneHeaderNodes = useMemo(() => computeLaneHeaders(nodesWithProvider), [nodesWithProvider])

  const edges = useMemo(
    () =>
      flowGraph.edges.map((e) => {
        const isToolEdge = e.sourceHandle === 'tool-source'
        return {
          ...e,
          style: {
            ...e.style,
            ...(isToolEdge ? { stroke: 'var(--edge)', strokeWidth: 1 } : {}),
          },
          animated: isToolEdge ? false : e.animated,
        }
      }),
    [flowGraph.edges],
  )

  const allNodes = useMemo(() => [...laneHeaderNodes, ...nodesWithProvider], [laneHeaderNodes, nodesWithProvider])

  const [nodes, setNodes, onNodesChange] = useNodesState(allNodes)
  const [edgeState, setEdges, onEdgesChange] = useEdgesState(edges)

  /* A new graph replaces the drawn one and leaves the reader where they are. A turn that had nothing to
     show can get a card when its tool calls arrive, which moves every card below it, so the view moves
     along with the card in the middle of it. */
  const canvasRef = useRef(/** @type {HTMLDivElement | null} */ (null))
  const drawn = useRef({ nodes: allNodes, edges })
  useLayoutEffect(() => {
    const before = drawn.current
    if (before.nodes === allNodes && before.edges === edges) return
    drawn.current = { nodes: allNodes, edges }
    const { x, y, zoom } = rf.getViewport()
    const read = turnNearest(before.nodes, ((canvasRef.current?.clientHeight ?? 0) / 2 - y) / zoom)
    const moved = read ? (allNodes.find((node) => node.id === read.id)?.position.y ?? read.position.y) - read.position.y : 0
    // a card that was measured keeps its size, so it is not hidden while it is measured again
    setNodes((current) => {
      const was = new Map(current.map((node) => [node.id, node]))
      return allNodes.map((node) => { const old = was.get(node.id); return old ? { ...node, measured: old.measured, selected: old.selected } : node })
    })
    setEdges(edges)
    if (moved) rf.setViewport({ x, y: y - moved * zoom, zoom })
  }, [allNodes, edges, rf, setNodes, setEdges])

  // a match is brought into view once; cards that are measured or drawn again don't bring it back
  const shownMatch = useRef(/** @type {string | null} */ (null))
  useEffect(() => {
    const entryIdx = activeMatchIndex === undefined ? undefined : turns[activeMatchIndex]?.index
    if (entryIdx === undefined) { shownMatch.current = null; return }
    const asked = JSON.stringify([searchQuery, activeMatchIndex, entryIdx])
    if (shownMatch.current === asked) return
    const match = nodes.find((n) => n.type === 'turn' && /** @type {TurnNodeData} */ (n.data).turn.index === entryIdx)
    if (match) {
      shownMatch.current = asked
      rf.setCenter(
        match.position.x + NODE_DIMENSIONS.turnWidth / 2,
        match.position.y + NODE_DIMENSIONS.turnBaseHeight / 2,
        { zoom: 1, duration: 350 },
      )
    }
  }, [activeMatchIndex, searchQuery, nodes, rf, turns])

  const prevFocusTurnSeq = useRef(-1)
  useEffect(() => {
    if (!focusTurnCmd || focusTurnCmd.seq === prevFocusTurnSeq.current) return
    prevFocusTurnSeq.current = focusTurnCmd.seq
    focusTurn(focusTurnCmd.target)
  }, [focusTurnCmd, focusTurn])

  const prevFocusPhaseSeq = useRef(-1)
  useEffect(() => {
    if (!focusPhaseCmd || focusPhaseCmd.seq === prevFocusPhaseSeq.current) return
    prevFocusPhaseSeq.current = focusPhaseCmd.seq
    focusPhase(focusPhaseCmd.target)
  }, [focusPhaseCmd, focusPhase])

  const fitted = useRef(false)
  useEffect(() => {
    if (nodes.length > 0 && !fitted.current) {
      fitted.current = true
      setTimeout(() => {
        const first = nodes.find(isTurn)
        if (first) {
          const canvas = canvasRef.current
          rf.setViewport(firstView(first.position, { width: canvas?.clientWidth ?? 0, height: canvas?.clientHeight ?? 0 }), { duration: 300 })
        } else {
          rf.fitView({ padding: 0.1, duration: 300 })
        }
      }, 100)
    }
  }, [nodes.length, rf, nodes])

  const minimapNodeColor = useCallback(
    /** @param {{ type?: string, data: Record<string, unknown> }} n */
    (n) => {
      if (n.type === 'turn') {
        const d = /** @type {TurnNodeData} */ (/** @type {unknown} */ (n.data))
        const hasErr = d.annotations?.some?.((a) => a.type === 'error')
        if (hasErr) return 'var(--danger)'
        if (d.isFilteredOut) return 'var(--rule)'
        if (d.turn.role === Role.User) return 'var(--teal)'
        if (d.turn.role === Role.Assistant) return 'var(--amber)'
        return 'var(--ink-2)'
      }
      if (n.type === 'toolCall') return 'var(--ink-3)'
      return 'var(--rule)'
    },
    [],
  )

  const onNodeClick = useCallback(
    /**
     * @param {import('react').MouseEvent} _e
     * @param {{ type?: string, data: Record<string, unknown> }} n
     */
    (_e, n) => {
      if (n.type !== 'turn') return
      const d = /** @type {TurnNodeData} */ (/** @type {unknown} */ (n.data))
      onViewportChange?.({ start: d.turn.index, end: d.turn.index })
    },
    [onViewportChange],
  )

  const cls = ['tb-root', 'tb-graph', className].filter(Boolean).join(' ')

  return (
    <div className={cls}>
      <div className="tb-graph-bar">
        <TrajectoryGraphLegend provider={provider} />
        <GraphControls />
      </div>
      <div className="tb-graph-flow" ref={canvasRef}>
        <ReactFlow
          nodes={nodes}
          edges={edgeState}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          nodeTypes={nodeTypes}
          fitView={false}
          minZoom={0.2}
          maxZoom={2}
          defaultEdgeOptions={{
            style: { stroke: EDGE_DEFAULTS.sequentialColor, strokeWidth: EDGE_DEFAULTS.sequentialWidth },
          }}
          proOptions={{ hideAttribution: true }}
          nodesDraggable={false}
          nodesConnectable={false}
          edgesFocusable={false}
          selectNodesOnDrag={false}
          panOnDrag
          panOnScroll
          zoomOnScroll
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--rule)" />
          <MiniMap
            zoomable
            pannable
            nodeColor={minimapNodeColor}
            nodeStrokeColor="var(--rule)"
            nodeBorderRadius={0}
            maskColor="color-mix(in srgb, var(--canvas) 70%, transparent)"
            className="tb-graph-minimap"
          />
        </ReactFlow>
      </div>
    </div>
  )
}
