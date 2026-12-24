import { stepRange } from '../insight.js'
import { sharedSteps } from './layout.js'
import { formatInteger } from '../../format.js'

/* What every graph shares: a mark a reader can pick, and how a pick lights the rest. */

/**
 * A pick in the drawing. The parts it draws are the caller's; this one owns the role, the name,
 * the keyboard and the lit state. `[data-mark]` is what the arrow keys move between.
 * @param {object} props
 * @param {string} props.name
 * @param {() => void} props.onPick
 * @param {boolean} [props.picked]
 * @param {'near' | 'far'} [props.lit]
 * @param {string} [props.className]
 * @param {import('react').ReactNode} props.children
 */
export function Mark({ name, onPick, picked, lit, className, children }) {
  return (
    <g
      className={`txn-gr-mark${className ? ` ${className}` : ''}`}
      role="button"
      tabIndex={-1}
      data-mark=""
      data-lit={lit}
      aria-label={name}
      aria-pressed={picked}
      onClick={onPick}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPick() } }}
    >
      <title>{name}</title>
      {children}
    </g>
  )
}

/** Whether a topic belongs to the pick, shares a prompt with it, or does neither. */
export function litOf(topic, picked) {
  if (!picked) return undefined
  return topic.id === picked.id || sharedSteps(topic, picked) > 0 ? 'near' : 'far'
}

/** @param {{ id: string } | null} a @param {{ id: string } | null} b */
export const isPicked = (a, b) => !!a && a.id === b?.id

/** The number a step goes by. */
export const stepName = (step) => stepRange([step]) || 'start'

/** "3 prompts", with the number the reader's locale writes. */
export const counted = (count, one, many = `${one}s`) => `${formatInteger(count)} ${count === 1 ? one : many}`

/** A name out of the session, never lowercased. */
export const Named = ({ topic }) => <strong className="txn-gr-name" title={topic.title}>{topic.label}</strong>
