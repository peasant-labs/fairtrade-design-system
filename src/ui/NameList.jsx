import { useState } from 'react'
import { joinWords } from './privacy-review-words.js'
import './NameList.css'

/* NameList: names in a sentence or a list that may be many. Up to three are all named. Of more, the
   first two are, and a button counts the others and shows them. */

const NAMED = 3
const FIRST = 2

/**
 * Which names to show, and how many a button has to count.
 * @param {number} count
 * @returns {{ shown: number, folds: boolean, open: boolean, toggle: () => void }}
 */
export function useNameFold(count) {
  const [open, setOpen] = useState(false)
  const folds = count > NAMED
  return { shown: folds && !open ? FIRST : count, folds, open, toggle: () => setOpen((now) => !now) }
}

/** The button after the names: "and 8 more", and "show fewer" once they are all there.
 * @param {{ open: boolean, rest: number, onClick: () => void }} props */
export const MoreNames = ({ open, rest, onClick }) => <button type="button" className="nml-more tnum" aria-expanded={open} onClick={onClick}>{open ? 'show fewer' : `and ${rest} more`}</button>

/** Names inside a sentence, each in its own case: "Allotment Tools, Mossgate Garden and 8 more".
 * @param {{ names: ReadonlyArray<string> }} props */
export function NameList({ names }) {
  const { shown, folds, open, toggle } = useNameFold(names.length)
  const named = names.slice(0, shown)
  return <><span className="nml-names">{folds && !open ? named.join(', ') : joinWords(named)}</span>{folds && <> <MoreNames open={open} rest={names.length - shown} onClick={toggle} /></>}</>
}
