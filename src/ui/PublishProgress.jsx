import { AlertTriangle, Check, Loader } from 'lucide-react'
import { PublishStepState, parsePublishStepState } from './publish-values.js'
import './Publish.css'

/* What a publish shows while it runs (.pub-steps, .pub-track): the step list and the bar under a
   step. Both only draw what the host measured. With no measurement there is no bar, so a wait is
   never dressed up as a percentage. */

/** Whether a host's progress can be drawn: two finite numbers and a total above zero. */
export function measured(progress) {
  return !!progress && Number.isFinite(progress.done) && Number.isFinite(progress.total) && progress.total > 0
}

/**
 * The bar: one track, or one per part when the host uploads in parts.
 *
 * @param {object} props
 * @param {{ done: number, total: number, segments?: number }} props.progress
 * @param {string} props.label - what is being measured, the bar's accessible name.
 * @param {string} [props.valueText] - the measurement in words ("36 of 72 MiB").
 */
export function PublishTrack({ progress, label, valueText }) {
  if (!measured(progress)) return null
  const done = Math.min(progress.total, Math.max(0, progress.done))
  const count = Number.isInteger(progress.segments) && progress.segments > 1 ? progress.segments : 1
  const filled = (done / progress.total) * count
  return (
    <div
      className="pub-track"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={done}
      aria-valuetext={valueText}
    >
      {Array.from({ length: count }, (_, part) => (
        <span key={part} className="pub-track-part">
          <span className="pub-track-fill" style={{ width: `${Math.min(1, Math.max(0, filled - part)) * 100}%` }} />
        </span>
      ))}
    </div>
  )
}

/** The words under a bar: what is done at the start, the time at the end. */
export function PublishFacts({ start, end }) {
  if (!start && !end) return null
  return (
    <p className="pub-facts">
      <span>{start}</span>
      <span>{end}</span>
    </p>
  )
}

/**
 * One step of a publish, as the host reports it.
 * @typedef {object} PublishStep
 * @property {string} id
 * @property {string} label - what the step does ("privacy check, 14 matches hidden"), drawn as given.
 * @property {'done'|'active'|'waiting'|'failed'|import('./publish-values.js').PublishStepState} state - a PublishStepState member or its wire value.
 * @property {string} [aside] - the right end of the label's line ("part 3 of 5").
 * @property {{ done: number, total: number, segments?: number }} [progress] - the measured progress of the active
 *           step. Without it no bar is drawn. `segments` above 1 splits the bar into that many parts.
 * @property {{ start?: string, end?: string }} [facts] - under the active step ("36 of 72 MiB", "about 1 min left").
 */

function StepMark({ state, number }) {
  if (state === PublishStepState.Done) return <Check aria-hidden="true" />
  if (state === PublishStepState.Active) return <Loader className="pub-spin" aria-hidden="true" />
  if (state === PublishStepState.Failed) return <AlertTriangle aria-hidden="true" />
  return <span className="tnum" aria-hidden="true">{number}</span>
}

/**
 * The step list of a publish. The live region speaks the step a publish is on, so a screen reader
 * hears each change of step and not every byte.
 *
 * @param {object} props
 * @param {ReadonlyArray<PublishStep>} props.steps
 */
export function PublishSteps({ steps }) {
  const rows = steps.map((step) => ({ ...step, state: parsePublishStepState(step.state) }))
  const spoken = rows.find((step) => step.state === PublishStepState.Failed) ?? rows.find((step) => step.state === PublishStepState.Active)
  return (
    <>
      <ol className="pub-steps">
        {rows.map((step, index) => {
          const active = step.state === PublishStepState.Active
          return (
            <li key={step.id} className={`pub-step pub-step-${step.state.wire}`} aria-current={active ? 'step' : undefined}>
              <span className="pub-step-mark"><StepMark state={step.state} number={index + 1} /></span>
              <div className="pub-step-main">
                <p className="pub-step-line">
                  <span className="pub-step-label">{step.label}<span className="sr-only">, {step.state.label}</span></span>
                  {step.aside ? <span className="pub-step-aside">{step.aside}</span> : null}
                </p>
                {active ? <PublishTrack progress={step.progress} label={step.label} valueText={step.facts?.start} /> : null}
                {active && step.facts ? <PublishFacts {...step.facts} /> : null}
              </div>
            </li>
          )
        })}
      </ol>
      <span className="sr-only" role="status">{spoken ? `${spoken.label}, ${spoken.state.label}` : ''}</span>
    </>
  )
}
