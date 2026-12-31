// @ts-check
/* The words the privacy review says in more than one place, written once. */

export const ReviewCopy = Object.freeze({
  /** what the check cannot see, as a line of the publish popup */
  NotChecked: 'not checked: names, places, faces and private talk',
  /** the same limit as a sentence about peasant, with what to do about it; AgentOffer in AgentReview.jsx names it */
  AgentOffer: 'cannot natively identify names, places, faces or private talk. if you want, you can use your agent to read it and suggest what to redact.',
  /** what a reader sees where a person redacted text */
  Redacted: '[redacted]',
})

/** What the parts call themselves, for whatever looks one up by its name. */
export const ReviewLabel = Object.freeze({
  ShowAll: 'show all',
  Always: 'redact in all future transcripts',
  AlwaysQuestion: 'redact in all future transcripts?',
  Continue: 'continue to publish',
  KeyQuestion: 'leave this key in?',
  OnlyHere: 'redact it only here',
  TurnOn: 'turn on',
})
/** Where the person is in the review. @param {number} number @param {number} total */
export const positionWords = (number, total) => `${number} of ${total} to review`
/** @param {string} text */
export const leaveInName = (text) => `leave in, ${text}`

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
