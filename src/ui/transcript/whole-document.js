// @ts-check
/* A long session is read in pieces, so what the viewer holds can be a part of it. The overview, the
   graphs and a complete search need all of it. The host owns that read; this is how it reports it. */

import { closed } from '../closed-value.js'

const WholeDocumentStatusValues = Object.freeze({
  Idle: closed('idle', 'not loaded'),
  Loading: closed('loading', 'loading'),
  Ready: closed('ready', 'loaded'),
  Failed: closed('failed', 'could not load'),
})

/**
 * Where the read of the whole session stands.
 * @typedef {(typeof WholeDocumentStatusValues)[keyof typeof WholeDocumentStatusValues]} WholeDocumentStatus
 */
export const WholeDocumentStatus = WholeDocumentStatusValues

/**
 * The host's read of the whole session. `load` starts it, and starts it again after a failure.
 * `viewModel` is set once the status is `Ready`: the stored document as `adaptTranscript` cooks it. The
 * viewer matches its turns to the loaded rows, positioned or not.
 * @typedef {object} WholeDocument
 * @property {WholeDocumentStatus} status
 * @property {import('./view-model.js').TranscriptViewModel | null} [viewModel]
 * @property {() => void} load
 */

/**
 * The whole document with its turns at the places a positioned read serves them. In a whole document a
 * turn's index is its recorded index; a positioned row's index is its place in the stored document,
 * which `sourcePosition` states on both sides. Without this, a jump would land on another turn.
 * @param {import('./view-model.js').TranscriptViewModel} viewModel
 * @returns {import('./view-model.js').TranscriptViewModel}
 */
export function atServedPositions(viewModel) {
  /** @type {Map<number, number>} */
  const placeOf = new Map()
  const turns = viewModel.turns.flatMap((turn) => {
    const place = turn.sourcePosition
    if (place === undefined) return []
    if (!placeOf.has(turn.index)) placeOf.set(turn.index, place)
    return [{ ...turn, index: place, position: place, recordedIndex: turn.index, identity: `${turn.partition}:position-${place}` }]
  })
  const placed = (/** @type {number[]} */ indexes) => [...new Set(indexes.flatMap((index) => placeOf.get(index) ?? []))]
  return {
    ...viewModel,
    turns: turns.map((turn) => (turn.replyIndex === undefined ? turn : { ...turn, replyIndex: placeOf.get(turn.replyIndex) })),
    tasks: viewModel.tasks.map((task) => ({ ...task, turnIndices: placed(task.turnIndices) })),
    analytics: { ...viewModel.analytics, phases: viewModel.analytics?.phases?.flatMap((phase) => {
      const [from, to] = [placeOf.get(phase.from), placeOf.get(phase.to)]
      return from === undefined || to === undefined ? [] : [{ ...phase, from, to }]
    }) },
    filterIndex: { ...viewModel.filterIndex, annotationsByTurn: Object.fromEntries(Object.entries(viewModel.filterIndex.annotationsByTurn).flatMap(([index, list]) => {
      const place = placeOf.get(Number(index))
      return place === undefined ? [] : [[place, list]]
    })) },
  }
}
