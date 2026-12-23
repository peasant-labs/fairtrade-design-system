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
 * `viewModel` is set once the status is `Ready`.
 * @typedef {object} WholeDocument
 * @property {WholeDocumentStatus} status
 * @property {import('./view-model.js').TranscriptViewModel | null} [viewModel]
 * @property {() => void} load
 */

export {}
