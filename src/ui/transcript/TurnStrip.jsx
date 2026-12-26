// @ts-check
import { useRef } from 'react'
import { stripCells } from './insight.js'

/* The session at a glance: one cell per prompt, in order, grouped by phase when the session has
   them. A prompt with a failure is a taller clay cell, so the shape says it as well as the colour.
   The whole strip is one tab stop; the arrow keys move inside it. */

/** @typedef {import('./insight.js').SessionStep} SessionStep */

/** More cells than this are too narrow to press, so neighbours share one. */
export const MAX_CELLS = 72
/** Fewer prompts than this are all on the first screen already. */
export const MIN_STEPS = 4

/**
 * @param {object} props
 * @param {import('./insight.js').SessionInsight['groups']} props.groups
 * @param {(turn: number) => void} props.onJump
 * @param {number} [props.currentTurn]        the turn whose cell is outlined
 * @param {ReadonlySet<number>} [props.marked] turns that hold a match
 */
export default function TurnStrip({ groups, onJump, currentTurn, marked }) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null))
  const cells = stripCells(groups, MAX_CELLS)
  const holds = (/** @type {SessionStep[]} */ steps, /** @type {(turn: number) => boolean} */ test) => steps.some((step) => step.turns.some((turn) => test(turn.index)))
  const flat = cells.flatMap((group) => group.cells)
  const current = currentTurn === undefined ? undefined : flat.find((cell) => holds(cell.steps, (turn) => turn === currentTurn))
  const stop = current ?? flat[0]
  if (groups.reduce((sum, group) => sum + group.steps.length, 0) < MIN_STEPS) return null

  /** @param {import('react').KeyboardEvent} event */
  function onKeyDown(event) {
    const buttons = [...(ref.current?.querySelectorAll('button') ?? [])]
    const at = buttons.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement))
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (at < 0 || next === undefined) return
    event.preventDefault()
    buttons[Math.min(buttons.length - 1, Math.max(0, next))].focus()
  }

  return (
    <div className="txn-strip" ref={ref} role="group" aria-label="user turns in order" style={/** @type {import('react').CSSProperties} */ ({ '--strip-cells': flat.length })} data-dense={flat.length > 40 || undefined} onKeyDown={onKeyDown}>
      {cells.map((group, index) => (
        <div className="txn-strip-group" key={`${group.label}-${index}`} style={{ flexGrow: group.cells.length }}>
          <div className="txn-strip-cells">
            {group.cells.map((cell) => {
              const matched = !!marked && holds(cell.steps, (turn) => marked.has(turn))
              const name = [cell.range ? `turn ${cell.range}` : 'before the first prompt', cell.failed ? `${cell.failed} failed` : '', matched ? 'has a match' : ''].filter(Boolean).join(', ')
              // a shared cell opens at the prompt that failed, which is what its colour points at
              const target = cell.steps.find((step) => step.failed > 0) ?? cell.steps[0]
              return (
                <button
                  key={cell.steps[0].id}
                  type="button"
                  className="txn-strip-cell"
                  tabIndex={cell === stop ? 0 : -1}
                  aria-label={name}
                  aria-current={cell === current ? 'true' : undefined}
                  title={[group.label, cell.range, cell.steps[0].prompt.slice(0, 120)].filter(Boolean).join(' ')}
                  data-failed={cell.failed > 0 || undefined}
                  data-matched={matched || undefined}
                  onClick={() => onJump(target.turn)}
                />
              )
            })}
          </div>
          {group.label && <span className="txn-strip-label tnum">{group.label}{group.range && <> <span className="txn-strip-range">{group.range}</span></>}</span>}
        </div>
      ))}
    </div>
  )
}
