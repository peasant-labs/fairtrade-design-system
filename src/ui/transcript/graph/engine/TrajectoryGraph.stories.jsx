import '@xyflow/react/dist/style.css'
import { longSessionViewModel } from '../../../../mockups/inuse/longSession.js'
import { TrajectoryGraph } from './TrajectoryGraph.jsx'

/* The flow graph as a host mounts it: the real engine, with its map, controls and legend. The node
   visuals on their own are the GraphNodes stories. */
export default {
  title: 'in use/transcript/TrajectoryGraph',
  component: TrajectoryGraph,
  parameters: { layout: 'fullscreen' },
}

const turns = longSessionViewModel.turns.map((turn) => ({ ...turn, toolCalls: turn.toolCalls ?? [], depth: turn.depth ?? 0 }))
const toolVMsByTurn = new Map(turns.map((turn) => [turn.index, turn.toolCalls]))

/** The story fills the window, so its width is the canvas width. */
export const LongSession = {
  render: () => (
    <div style={{ height: '100vh' }}>
      <TrajectoryGraph
        turns={turns}
        filteredTurns={turns}
        toolVMsByTurn={toolVMsByTurn}
        phases={[]}
        annotations={[]}
        searchMatches={[]}
        selectedTurns={new Set()}
      />
    </div>
  ),
}
