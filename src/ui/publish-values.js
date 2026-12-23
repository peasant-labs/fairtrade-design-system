// @ts-check
/* The closed sets of a publish in progress: the state of one step in the popup's step list and the
   state of one job in the background list. Each wire value is written once, here, inside closed().
   A host passes a member or its wire value; the parsers resolve it, and an unknown value throws,
   never relabeled as the first member. */

import { closed } from './closed-value.js'

const PublishStepStateValues = Object.freeze({
  Done: closed('done', 'done'),
  Active: closed('active', 'in progress'),
  Waiting: closed('waiting', 'waiting'),
  Failed: closed('failed', 'failed'),
})

const PublishJobStateValues = Object.freeze({
  Active: closed('active', 'publishing'),
  Done: closed('done', 'published'),
  Failed: closed('failed', 'publish failed'),
  Stopped: closed('stopped', 'stopped'),
})

/**
 * Where one step of a publish is.
 * @typedef {(typeof PublishStepStateValues)[keyof typeof PublishStepStateValues]} PublishStepState
 */

/**
 * Where one background publish is.
 * @typedef {(typeof PublishJobStateValues)[keyof typeof PublishJobStateValues]} PublishJobState
 */

/** The step states. Compare `.wire`, never a raw literal. */
export const PublishStepState = PublishStepStateValues

/** The job states. Compare `.wire`, never a raw literal. */
export const PublishJobState = PublishJobStateValues

/** Every step state, in the order a step meets them. */
export const PUBLISH_STEP_STATES = Object.freeze([
  PublishStepState.Done,
  PublishStepState.Active,
  PublishStepState.Waiting,
  PublishStepState.Failed,
])

/** Every job state, in the order a job meets them. */
export const PUBLISH_JOB_STATES = Object.freeze([
  PublishJobState.Active,
  PublishJobState.Done,
  PublishJobState.Failed,
  PublishJobState.Stopped,
])

/** Built once. Membership is Map.has, so a prototype key cannot enter the set. */
const STEP_BY_WIRE = new Map(PUBLISH_STEP_STATES.map((member) => [member.wire, member]))
const JOB_BY_WIRE = new Map(PUBLISH_JOB_STATES.map((member) => [member.wire, member]))

/**
 * @template T
 * @param {unknown} raw
 * @param {ReadonlyMap<string, T>} byWire
 * @param {string} what
 * @returns {T}
 */
function parse(raw, byWire, what) {
  const wire = typeof raw === 'object' && raw !== null && 'wire' in raw ? raw.wire : raw
  const member = typeof wire === 'string' ? byWire.get(wire) : undefined
  if (member !== undefined) return member
  throw new TypeError(`${what}: unknown state ${JSON.stringify(wire)}; use one of ${[...byWire.keys()].join(', ')}.`)
}

/**
 * Resolve a host's step state: a PublishStepState member or its wire value. Anything else throws.
 * @param {unknown} raw
 * @returns {PublishStepState}
 */
export function parsePublishStepState(raw) {
  return parse(raw, STEP_BY_WIRE, 'PublishStep')
}

/**
 * Resolve a host's job state: a PublishJobState member or its wire value. Anything else throws.
 * @param {unknown} raw
 * @returns {PublishJobState}
 */
export function parsePublishJobState(raw) {
  return parse(raw, JOB_BY_WIRE, 'PublishJob')
}
