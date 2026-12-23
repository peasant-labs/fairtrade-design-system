// @ts-check
/* Contract type-test for the publish step and job states: the ordered sets list every member, so
   adding one without listing it fails here, and a host may pass a step or a job with its wire value
   but never an unknown one. Enforced by `pnpm test:contract`. */

import { PUBLISH_JOB_STATES, PUBLISH_STEP_STATES, parsePublishJobState, parsePublishStepState } from './publish-values.js'

/** @typedef {import('./publish-values.js').PublishStepState} StepState */
/** @typedef {import('./publish-values.js').PublishJobState} JobState */

/** @type {Exclude<StepState, (typeof PUBLISH_STEP_STATES)[number]> extends never ? true : never} */
const allStepStatesListed = true
/** @type {Exclude<JobState, (typeof PUBLISH_JOB_STATES)[number]> extends never ? true : never} */
const allJobStatesListed = true
/** @type {StepState} */
const step = parsePublishStepState('active')
/** @type {JobState} */
const job = parsePublishJobState('done')
void [allStepStatesListed, allJobStatesListed, step, job]

/** @type {import('./index.js').PublishStep} */
const wireStep = { id: 'upload', label: 'uploading in parts', state: 'active', progress: { done: 1, total: 5, segments: 5 } }
/** @type {import('./index.js').PublishJob} */
const wireJob = { id: 'a', title: 'a session', state: 'failed', line: 'the upload stopped' }
/** @type {import('./index.js').PublishStep} */
// @ts-expect-error - an unknown step state is refused
const unknownStep = { id: 'upload', label: 'uploading in parts', state: 'paused' }
void [wireStep, wireJob, unknownStep]
