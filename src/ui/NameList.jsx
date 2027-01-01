import { useState } from 'react'
import { joinWords } from './privacy-review-words.js'
import './NameList.css'

/* NameList: names in a sentence or a list that may be many. Up to three are all named. Of more, the
   first two are, and a button counts the others and shows them. */

const NAMED = 3
const FIRST = 2

/**
 * The ones to show of a list that may be long, in their order: every one that has to stay, and at least the
 * first two. The button counts the others.
 * @template T
 * @param {ReadonlyArray<T>} items
 * @param {(item: T) => boolean} [stays]
 * @returns {T[]}
 */
export function foldNames(items, stays = () => false) {
  if (items.length <= NAMED) return [...items]
  const fill = items.filter((item) => !stays(item)).slice(0, Math.max(0, FIRST - items.filter(stays).length))
  return items.filter((item) => stays(item) || fill.includes(item))
}

/** The button after the names: "and 8 more", and "show fewer" once they are all there.
 * @param {{ open: boolean, rest: number, onClick: () => void }} props */
export const MoreNames = ({ open, rest, onClick }) => <button type="button" className="nml-more tnum" aria-expanded={open} onClick={onClick}>{open ? 'show fewer' : `and ${rest} more`}</button>

/** Names inside a sentence, each in its own case: "Allotment Tools, Mossgate Garden and 8 more".
 * @param {{ names: ReadonlyArray<string> }} props */
export function NameList({ names }) {
  const [open, setOpen] = useState(false)
  const kept = foldNames(names)
  const rest = names.length - kept.length
  return <><span className="nml-names">{rest && !open ? kept.join(', ') : joinWords([...names])}</span>{rest > 0 && <> <MoreNames open={open} rest={rest} onClick={() => setOpen(!open)} /></>}</>
}
