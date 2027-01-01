import { useState } from 'react'
import { Check, ChevronDown, ChevronUp, FileMinus } from 'lucide-react'
import Button from './Button.jsx'
import { ReviewChoice } from './privacy-review-values.js'
import { chooseFiles, fileChoice, isDecided, openStep } from './privacy-review.js'
import { fileAnswerName, fileWords, kindWords, leftOutWords } from './privacy-review-words.js'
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
      <p className="prv-text"><b>{names.length ? kind.label : kindWords(kind)}</b> <span className="prv-as-is">{fileWords(kind, unfolded ? names.length : undefined)}</span></p>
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

/* a longer file folds to its first lines, or to this many characters when they are long ones */
const SHOWN_LINES = 12
const SHOWN_CHARACTERS = 1200
/* and of many files these are opened */
const SHOWN_FILES = 6

/** @param {string} text */
function foldText(text) {
  const lines = text.replace(/\n+$/, '').split('\n')
  const start = lines.slice(0, SHOWN_LINES).join('\n').slice(0, SHOWN_CHARACTERS)
  return { lines: lines.length, start, folds: start.length < lines.join('\n').length }
}

function ShownFile({ kind, file, included, spot }) {
  const [unfolded, setUnfolded] = useState(false)
  const name = file.name ? fileWords({ label: kind.label, names: [file.name] }) : `${kind.label} file`
  const state = included ? 'included' : 'left out'
  const { lines, start, folds } = foldText(file.text)
  return (
    <section className="prv-file" aria-label={`${name}, ${state}`}>
      <p className="prv-file-head" data-review-spot={spot || undefined}>
        <b className="prv-as-is">{name}</b>
        <span className="prv-label">{kind.label}</span>
        <span className={included ? 'prv-file-state is-in' : 'prv-file-state'}>{included ? <Check aria-hidden="true" /> : <FileMinus aria-hidden="true" />}{state}</span>
      </p>
      <pre className="prv-file-text">{unfolded || !folds ? file.text : start}</pre>
      {folds && (
        <Button type="button" variant="ghost" size="sm" icon={unfolded ? ChevronUp : ChevronDown} aria-expanded={unfolded} aria-label={`${unfolded ? 'show less' : 'show the whole file'}, ${name}`} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? 'show less' : <span className="tnum">show the whole file{lines > SHOWN_LINES ? `, ${lines} lines` : ''}</span>}
        </Button>
      )}
    </section>
  )
}

/** The files of one place in the transcript, opened there while their item is open.
 * @param {{ files: ReadonlyArray<{ kind: import('./privacy-review.js').ReviewFiles, file: import('./privacy-review.js').ReviewFileText }>, value: import('./privacy-review.js').PrivacyReviewValue, first: boolean }} props `first` - the review scrolls and points to this place. */
export function ShownFiles({ files, value, first }) {
  const [unfolded, setUnfolded] = useState(false)
  const shown = unfolded ? files : files.slice(0, SHOWN_FILES)
  return (
    <div className="prv-files-shown">
      {shown.map(({ kind, file }, index) => <ShownFile key={`${kind.id}:${index}`} kind={kind} file={file} included={fileChoice(value, kind) === ReviewChoice.LeaveIn.wire} spot={first && index === 0} />)}
      {files.length > SHOWN_FILES && (
        <Button type="button" variant="ghost" size="sm" icon={unfolded ? ChevronUp : ChevronDown} aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? 'show fewer' : `show ${files.length - SHOWN_FILES} more`}
        </Button>
      )}
    </div>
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
