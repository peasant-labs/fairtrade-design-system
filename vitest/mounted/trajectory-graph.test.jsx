// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import YAML from 'yaml'
import { assertExactNames } from '../../scripts/mounted-parts.mjs'
import { NODE_DIMENSIONS } from '../../src/ui/transcript/graph/engine/constants.js'

/* The flow graph on the real @xyflow engine: what it shows follows its props also when the number of
 * turns stays the same, the reader keeps their place, and a host that builds its props again on every
 * render does not have the graph worked out again. jsdom does no layout, so the sizes are stubbed. */

const built = vi.hoisted(() => ({ times: 0 }))
vi.mock('../../src/ui/transcript/graph/engine/turnsToFlow.js', async (original) => {
  const real = /** @type {Record<string, any>} */ (await original())
  return { ...real, turnsToFlow: (options) => { built.times += 1; return real.turnsToFlow(options) } }
})
const { TrajectoryGraph } = await import('../../src/ui/transcript/graph/engine/TrajectoryGraph.jsx')

const readYaml = (path) => YAML.parse(readFileSync(resolve(process.cwd(), path), 'utf8'), { strict: true, uniqueKeys: true })
const FIXTURE = 'scripts/testdata/trajectory-graph.yaml'
const MANIFEST = 'scripts/testdata/trajectory-graph.manifest.yaml'
const fixture = readYaml(FIXTURE)
assertExactNames(fixture.cases.map((row) => row.name), readYaml(MANIFEST).requiredCaseNames, 'trajectory-graph cases')

const CARD = NODE_DIMENSIONS.turnBaseHeight + NODE_DIMENSIONS.verticalGap
const CANVAS = 200
/* the first card is brought in 100ms after the graph opens, over 300ms */
const OPENED = 600

globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.DOMMatrixReadOnly = class { m22 = 1 }
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => CANVAS })
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => CANVAS })

/** @type {HTMLDivElement | null} */
let container = null
/** @type {import('react-dom/client').Root | null} */
let root = null
afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  root = container = null
})

const wait = (ms) => act(() => new Promise((done) => { setTimeout(done, ms) }))
/** Every object is new on every call, as a host that builds its props while it renders. */
function propsOf({ turns, phases = [], annotations = [], filtered, match }) {
  const cooked = turns.map(([index, role, content, tools = []]) => ({
    index, role, content, depth: 0,
    toolCalls: tools.map(([name, isError = false], at) => ({ id: `${index}-${at}`, name, arguments: '{}', isError })),
  }))
  return {
    turns: cooked,
    filteredTurns: filtered ? cooked.filter((turn) => filtered.includes(turn.index)) : [...cooked],
    toolVMsByTurn: new Map(cooked.map((turn) => [turn.index, turn.toolCalls.map(({ id, name }) => ({ id, preview: `${name} preview` }))])),
    phases: phases.map((phase) => ({ ...phase })),
    annotations: annotations.map((annotation) => ({ ...annotation })),
    ...(match === undefined ? { searchMatches: [] } : { searchMatches: [match], searchQuery: 'cursor', activeMatchIndex: match }),
    selectedTurns: new Set(),
  }
}
const draw = (props) => act(async () => root?.render(<TrajectoryGraph {...props} />))
const all = (selector) => [...(container?.querySelectorAll(selector) ?? [])]
const turnOf = (node) => Number(node.closest('[data-turn-index]').dataset.turnIndex)
function view() {
  const [, x, y, zoom] = all('.react-flow__viewport')[0].style.transform.match(/translate\((.+)px, ?(.+)px\) scale\((.+)\)/).map(Number)
  return { x, y, zoom }
}
/** The reader wheels until the card of a turn is in the middle of the canvas. */
async function readTo(turn) {
  const { y, zoom } = view()
  const middle = turn * CARD + NODE_DIMENSIONS.turnBaseHeight / 2
  // the engine moves the canvas by half of what the wheel reports
  const deltaY = (y - (CANVAS / 2 - middle * zoom)) * 2
  await act(async () => all('.react-flow__renderer')[0].dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })))
  await wait(50)
}

describe('the flow graph follows its props', () => {
  for (const row of fixture.cases) {
    it(row.name, async () => {
      container = document.createElement('div')
      document.body.appendChild(container)
      root = createRoot(container)
      await draw(propsOf(row))
      await wait(OPENED)
      // a card without words is not drawn, so the cards below it stand one place higher
      const above = row.turns.filter(([index, , content, tools]) => index < (row.reading ?? 0) && !content && !tools).length
      const opened = view()
      await readTo((row.reading ?? 1) - above)
      const before = view()
      expect(before.y, 'the reader has moved the canvas').not.toBe(opened.y)

      built.times = 0
      await draw(propsOf({ ...row, ...row.next }))
      await wait(50)
      expect(built.times, 'how often the graph was worked out again').toBe(row.worked)
      expect(all('.react-flow__node-turn [data-turn-index]').map((node) => Number(node.dataset.turnIndex))).toEqual(row.cards)
      const tools = Object.fromEntries(all('.react-flow__node-toolCall').map((node) => [node.dataset.id.replace('tools-', ''), [...node.querySelectorAll('.ft-gnode-tools-name')].map((name) => name.textContent)]))
      expect(tools).toEqual(row.tools)
      expect(all('.ft-gnode-tools-row-failed')).toHaveLength(row.failed)
      expect(all('.ft-gnode-turn.ft-gnode-error').map(turnOf)).toEqual(row.errors ?? [])
      expect(all('.ft-gnode-turn.ft-gnode-dimmed').map(turnOf)).toEqual(row.dimmed ?? [])

      const after = view()
      expect(after.zoom).toBe(before.zoom)
      expect(after.x).toBe(before.x)
      expect(after.y).toBeCloseTo(before.y - row.down * CARD * before.zoom, 3)

      // the host renders again and again, and nothing in its props has changed
      built.times = 0
      for (let times = 0; times < 5; times++) await draw(propsOf({ ...row, ...row.next }))
      expect(built.times, 'equal props work out nothing').toBe(0)
      expect(view()).toEqual(after)
    })
  }
})
