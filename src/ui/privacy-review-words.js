// @ts-check
/* The words the privacy review says in more than one place, written once. */

export const ReviewCopy = Object.freeze({
  /** what the check cannot see, as a line of the publish popup */
  NotChecked: 'not checked: unstructured private info, like names or faces',
  /** the same limit as a sentence about peasant, with what to do about it; AgentOffer in AgentReview.jsx names it */
  AgentOffer: 'cannot natively identify unstructured private info, like names or faces. if you want, you can use your agent to read it and suggest things to redact.',
  /** what a reader sees where a person redacted text */
  Redacted: '[redacted]',
})

/** What the parts call themselves, for whatever looks one up by its name. */
export const ReviewLabel = Object.freeze({
  ShowAll: 'show all',
  Always: 'redact in all future transcripts',
  AlwaysQuestion: 'redact in all future transcripts?',
  Continue: 'continue to publish',
  StillReading: 'your agent is still reading',
  Wait: 'wait',
  Anyway: 'publish anyway',
  KeepReviewing: 'keep reviewing',
  BackToTranscript: 'back to transcript',
  Choose: 'choose',
  DoneChoosing: 'done choosing',
  KeyQuestion: 'leave this key in?',
  OnlyHere: 'redact it only here',
  TurnOn: 'turn on',
})
/** Where the person is in the review. @param {number} number @param {number} total */
export const positionWords = (number, total) => `${number} of ${total} to review`
/** @param {string} text */
export const leaveInName = (text) => `leave in, ${text}`

/** @param {{ label: string }} kind @param {boolean} include */
export const fileAnswerName = (kind, include) => `${include ? 'include' : 'leave out'} ${kind.label}`

/**
 * A counted thing in the host's words.
 * @typedef {object} Counted
 * @property {number} count
 * @property {string} one - "possible password"
 * @property {string} many - "possible passwords"
 */

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 */
export const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`

/** @param {Counted} item */
export const counted = (item) => plural(item.count, item.one, item.many)

/** Join parts as a sentence does: "a", "a and b", "a, b and c". @param {readonly string[]} parts */
export function joinWords(parts) {
  if (parts.length < 2) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/* the popup names every kind while there are few, and the first two once there are more */
const NAMED_KINDS = 3
const NAMED_BEFORE_REST = 2

/**
 * What is left to review, in one line: "2 possible passwords, 78 images and 3 more".
 * @param {readonly Counted[]} items
 */
export function remainingWords(items) {
  const left = items.filter((item) => item.count > 0)
  if (left.length <= NAMED_KINDS) return joinWords(left.map(counted))
  const rest = left.slice(NAMED_BEFORE_REST).reduce((sum, item) => sum + item.count, 0)
  return joinWords([...left.slice(0, NAMED_BEFORE_REST).map(counted), `${rest} more`])
}

/* a long list of files names this many, and counts the others */
const NAMED_FILES = 3

/**
 * Files of one kind that the person's agent loaded by itself.
 * @typedef {object} LoadedFiles
 * @property {string} label - what they are, in the host's words ("instructions", "memory").
 * @property {string} [example] - a file name that explains the label ("CLAUDE.md"), for where the real names are not beside it.
 * @property {ReadonlyArray<string>} [names] - their names. Only the last part of a path is ever shown.
 * @property {number} [count] - how many there are; without it, as many as there are names. A file that is better not named is only counted.
 */

/** The kind where no file names stand beside it: "instructions (e.g. CLAUDE.md)". @param {LoadedFiles} kind */
export const kindWords = ({ label, example }) => (example ? `${label} (e.g. ${example})` : label)

/** The files of one kind: "CLAUDE.md", "2 files" or "CLAUDE.md, AGENTS.md, style.md and 9 more".
 * @param {LoadedFiles} files @param {number} [limit] */
export function fileWords({ names = [], count = names.length }, limit = NAMED_FILES) {
  const shown = names.slice(0, limit).map((name) => name.replace(/^.*[\\/]/s, ''))
  const others = Math.max(count, names.length) - shown.length
  if (!shown.length) return plural(others, 'file', 'files')
  return `${shown.join(', ')}${others ? ` and ${others} more` : ''}`
}

/**
 * What a reader sees where the files were: "instructions left out (CLAUDE.md)", or
 * "instructions and memory left out (CLAUDE.md, 2 memory files)" where both were.
 * @param {ReadonlyArray<LoadedFiles>} kinds
 */
export function leftOutWords(kinds) {
  /** @param {LoadedFiles} kind */
  const own = (kind) => (kind.names?.length || kinds.length === 1 ? fileWords(kind) : plural(kind.count ?? 0, `${kind.label} file`, `${kind.label} files`))
  return `${joinWords(kinds.map((kind) => (kind.names?.length ? kind.label : kindWords(kind))))} left out (${kinds.map(own).join(', ')})`
}
