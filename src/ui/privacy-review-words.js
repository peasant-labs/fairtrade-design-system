// @ts-check
/* The words the privacy review says in more than one place, written once. */

export const ReviewCopy = Object.freeze({
  /** what the check cannot see, as a line of the publish popup */
  NotChecked: 'not checked: unstructured private info, like names or faces',
  /** the same limit as a sentence, with what to do about it */
  AgentOffer: 'peasant cannot natively identify unstructured private info, like names or faces. if you want, you can use your agent to read it and suggest things to redact.',
  /** what a reader sees where a person redacted text */
  Redacted: '[redacted]',
})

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
