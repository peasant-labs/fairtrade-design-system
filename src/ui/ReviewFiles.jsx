import { useState } from 'react'
import { ChevronDown, ChevronUp, FileMinus } from 'lucide-react'
import Button from './Button.jsx'
import { ReviewChoice } from './privacy-review-values.js'
import { chooseFiles, fileChoice, isDecided, openStep } from './privacy-review.js'
import { fileAnswerName, fileWords, leftOutWords } from './privacy-review-words.js'
import './PrivacyReview.css'

/* The instruction and memory files the person's agent loaded by itself: the review's one item about
   them, and the line a reader sees where they were. Only file names are shown, never folders. */

function FileKind({ kind, choice, bySettings, onChoose }) {
  const [unfolded, setUnfolded] = useState(false)
  const names = kind.names ?? []
  const folds = fileWords(kind) !== fileWords(kind, names.length)
  const answer = (value, variant) => (
    <Button type="button" variant={variant} pressed={choice === value.wire} aria-label={fileAnswerName(kind, value === ReviewChoice.LeaveIn)} onClick={() => onChoose(value.wire)}>
      {value === ReviewChoice.LeaveIn ? 'include' : 'leave out'}
    </Button>
  )
  return (
    <div className="prv-files">
      <p className="prv-text"><b>{kind.label}</b> <span className="prv-as-is">{fileWords(kind, unfolded ? names.length : undefined)}</span></p>
      {folds && (
        <Button type="button" variant="ghost" size="sm" icon={unfolded ? ChevronUp : ChevronDown} aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? 'show fewer names' : 'show every name'}
        </Button>
      )}
      {bySettings && <p className="prv-label">{choice === ReviewChoice.LeaveIn.wire ? 'included' : 'left out'} by your settings</p>}
      <div className="prv-pick">
        {answer(ReviewChoice.Redact, 'redact')}
        {answer(ReviewChoice.LeaveIn, 'include')}
      </div>
    </div>
  )
}

/** The open step's answer when it is about the agent's files.
 * @param {{ data: import('./privacy-review.js').ReviewData, value: import('./privacy-review.js').PrivacyReviewValue, step: import('./privacy-review.js').ReviewStep, act: (change: import('./privacy-review.js').ReviewChange, focus?: { card?: boolean }) => void }} props */
export function FilesAnswer({ data, value, step, act }) {
  // focus goes on with the review when it moves on, and stays on the button when it does not
  const choose = (kind, choice) => {
    const change = chooseFiles(data, value, step.id, kind.id, choice)
    act(change, { card: openStep(data, change.value)?.id !== step.id })
  }
  return (
    <>
      <p className="prv-text">your agent loaded files that you may want to keep private.{isDecided(data, value, step) ? '' : ' if you don’t choose, they’re left out.'}</p>
      {step.files.map((kind) => (
        <FileKind key={kind.id} kind={kind} choice={fileChoice(value, kind)} bySettings={kind.setting !== undefined && !value.answers[kind.id]} onChoose={(choice) => choose(kind, choice)} />
      ))}
    </>
  )
}

/**
 * FilesLeftOut: one quiet line for a reader, where files the agent loaded were left out.
 * @param {object} props
 * @param {ReadonlyArray<import('./privacy-review-words.js').LoadedFiles>} props.files - the kinds that were left out here.
 * @param {string} [props.className]
 */
export function FilesLeftOut({ files, className = '', ...rest }) {
  if (!files.length) return null
  return <p className={['prv-label prv-files-out tnum', className].filter(Boolean).join(' ')} {...rest}><FileMinus aria-hidden="true" /><span>{leftOutWords(files)}</span></p>
}
