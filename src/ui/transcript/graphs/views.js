// @ts-check
import { closed } from '../../closed-value.js'

const GraphViewValues = Object.freeze({
  Effort: closed('effort', 'effort', { question: 'where did this session spend its effort?' }),
  OverTime: closed('over-time', 'over time', { question: 'when was each file worked on?' }),
  Words: closed('prompt-words', 'words', { question: 'what did the prompts keep asking about?' }),
  Tools: closed('tools', 'tools', { question: 'what ran after what?' }),
  Network: closed('network', 'network', { question: 'how do the turns, files and words connect?' }),
  Topics: closed('topics', 'turns ↔ topics', { question: 'which turns share a topic?' }),
  Matrix: closed('matrix', 'matrix', { question: 'which topics come back across turns?' }),
  Flow: closed('flow', 'flow', { question: 'what happened, step by step?' }),
})

/**
 * One way to draw a session. `question` is the heading the graph answers.
 * @typedef {(typeof GraphViewValues)[keyof typeof GraphViewValues]} GraphView
 */
export const GraphView = GraphViewValues

/** Every view, in tab order. @type {readonly GraphView[]} */
export const GRAPH_VIEWS = Object.freeze(Object.values(GraphViewValues))

/** @param {unknown} wire @returns {GraphView} the named view, or the first one */
export const graphViewOf = (wire) => GRAPH_VIEWS.find((view) => view.wire === wire) ?? GraphView.Effort
