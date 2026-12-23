// @ts-check
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, ChevronLeft, ChevronUp, CornerDownRight, Search, User, Wrench, X } from 'lucide-react'
import { Role } from '@peasant-labs/schema'
import { formatInteger } from '../format.js'
import ProviderIcon from '../ProviderIcon.jsx'
import TurnStrip from './TurnStrip.jsx'
import { SEARCH_KINDS, SearchKind, THINKING_PART, searchSnippet } from './search-results.js'

/* Search inside a transcript. The bar and the strip sit across the top; the results take the left
   rail's place and the transcript stays on the right, at the current match. */

/** @typedef {import('./search-results.js').SearchResult} SearchResult */

const PAGE = 100

/**
 * @param {object} props
 * @param {import('react').Ref<HTMLInputElement>} props.inputRef
 * @param {string} props.query
 * @param {(query: string) => void} props.onQueryChange
 * @param {number} props.current  the current match, from 0
 * @param {number} props.total    the matches of the chosen kind
 * @param {boolean} props.unrendered  the current match is recorded but not shown
 * @param {SearchKind} props.kind
 * @param {ReadonlyMap<SearchKind, number>} props.counts
 * @param {(kind: SearchKind) => void} props.onKindChange
 * @param {(delta: number) => void} props.onMove
 * @param {() => void} props.onOpen   close the search at the current match
 * @param {() => void} props.onClose
 * @param {import('./insight.js').SessionInsight['groups'] | null} props.groups
 * @param {ReadonlySet<number>} props.marked
 * @param {number} [props.currentTurn]
 * @param {(turn: number) => void} props.onJump
 * @param {import('react').ReactNode} [props.note]
 */
export function SearchTop({ inputRef, query, onQueryChange, current, total, unrendered, kind, counts, onKindChange, onMove, onOpen, onClose, groups, marked, currentTurn, onJump, note }) {
  const asked = query.trim() !== ''
  return (
    <div className="txn-search-top" role="search" aria-label="transcript">
      <div className="txn-search-row">
        <div className="txn-search">
          <Search size={16} aria-hidden="true" className="txn-search-ico" />
          <input
            ref={inputRef}
            className="txn-search-input"
            placeholder="search this transcript…"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              const act = { ArrowDown: () => onMove(1), ArrowUp: () => onMove(-1), Enter: () => { if (total) onOpen() }, Escape: onClose }[event.key]
              if (!act || event.nativeEvent.isComposing) return
              event.preventDefault()
              event.stopPropagation()
              act()
            }}
            aria-label="search transcript"
          />
          <span className="txn-search-count tnum" role="status" aria-live="polite" aria-label={total ? `match ${current + 1} of ${total}` : undefined}>{total ? `${formatInteger(current + 1)} of ${formatInteger(total)}` : asked ? '0 matches' : ''}</span>
          {asked && <abbr className="txn-search-estimate" title="Search uses source text. Counts can change when sections open, and rendered-only text may not be found." aria-label="source search; counts can change when sections open and rendered-only text may not be found">approx.</abbr>}
          <button type="button" className="txn-search-nav" aria-label="previous match" disabled={!total} onClick={() => onMove(-1)}><ChevronUp size={16} aria-hidden="true" /></button>
          <button type="button" className="txn-search-nav" aria-label="next match" disabled={!total} onClick={() => onMove(1)}><ChevronDown size={16} aria-hidden="true" /></button>
          <button type="button" className="txn-search-x" aria-label="close search" onClick={onClose}><X size={16} aria-hidden="true" /></button>
        </div>
        {asked && (
          <div className="txn-search-kinds" role="group" aria-label="where to look">
            {SEARCH_KINDS.map((entry) => {
              const n = counts.get(entry) ?? 0
              return (
                <button key={entry.wire} type="button" className="txn-search-kind tnum" aria-pressed={entry === kind} disabled={n === 0 && entry !== SearchKind.All} onClick={() => onKindChange(entry)}>
                  {entry.label} <span>{formatInteger(n)}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
      {unrendered && total > 0 && <p className="txn-search-unrendered" role="status">match in source, not visible in rendered content</p>}
      {note}
      {groups && <TurnStrip groups={groups} currentTurn={currentTurn} marked={marked} onJump={onJump} />}
    </div>
  )
}

/** @param {{ result: SearchResult }} props */
function ResultIcon({ result: { turn, call } }) {
  if (call || turn.role === Role.System) return <Wrench size={16} aria-hidden="true" />
  if (turn.role === Role.User) return <User size={16} aria-hidden="true" />
  if (turn.depth > 0 || turn.provider === undefined) return <CornerDownRight size={16} aria-hidden="true" />
  return <ProviderIcon harness={turn.provider} accent />
}

/** @param {SearchResult} result */
const resultName = ({ turn, call, where }) => (call ? call.name : where === THINKING_PART ? 'thinking' : turn.depth > 0 ? 'subagent' : turn.role)

/** @param {{ result: SearchResult, query: string, current: boolean, onPick: (match: number) => void }} props */
function Result({ result, query, current, onPick }) {
  const ref = useRef(/** @type {HTMLLIElement | null} */ (null))
  const parts = useMemo(() => searchSnippet(result.source, query), [result.source, query])
  useEffect(() => { if (current) ref.current?.scrollIntoView?.({ block: 'nearest' }) }, [current])
  return (
    <li ref={ref}>
      <button type="button" className="txn-result" aria-current={current ? 'true' : undefined} onClick={() => onPick(result.first)}>
        <span className="txn-result-top">
          <ResultIcon result={result} />
          <span className="txn-result-who">{resultName(result)}</span>
          {result.count > 1 && <span className="tnum">{formatInteger(result.count)} matches</span>}
          {!result.turn.numberAbsent && <span className="txn-result-turn tnum">#{result.turn.label}</span>}
        </span>
        <span className="txn-result-text">{parts.map((part, index) => (part.hit ? <mark key={index}>{part.text}</mark> : part.text))}</span>
      </button>
    </li>
  )
}

/**
 * @param {object} props
 * @param {SearchResult[]} props.results
 * @param {string} props.query
 * @param {number} props.current  the current match, from 0
 * @param {number} props.total
 * @param {SearchKind} props.kind
 * @param {(match: number) => void} props.onPick
 * @param {() => void} props.onClearKind
 * @param {() => void} [props.onClearFilters]  given when the reader's filters hide a part of the session
 */
export function SearchResults({ results, query, current, total, kind, onPick, onClearKind, onClearFilters }) {
  const [limit, setLimit] = useState(PAGE)
  // results are in match order, so the current one is the last that starts at or before it
  const at = results.filter((result) => result.first <= current).length - 1
  // the current result is always in the list, however far the reader has stepped
  const shown = Math.max(limit, Math.ceil((at + 1) / PAGE) * PAGE)
  const narrowed = kind !== SearchKind.All
  return (
    <>
      <div className="txn-rail-head txn-results-head">
        <span className="tnum"><b>{formatInteger(total)}</b> {total === 1 ? 'match' : 'matches'} {kind.within}</span>
        {narrowed && <button type="button" className="txn-textlink" onClick={onClearKind}><X size={14} aria-hidden="true" /> clear filter</button>}
      </div>
      <div className="txn-rail-body txn-results">
        {results.length === 0 && (
          <div className="txn-results-none">
            <p>{onClearFilters ? 'nothing matches in what the filters show.' : 'nothing matches. try a shorter word.'}</p>
            {onClearFilters && <button type="button" className="txn-textlink" onClick={onClearFilters}>clear filters</button>}
          </div>
        )}
        <ol>
          {results.slice(0, shown).map((result, index) => <Result key={result.key} result={result} query={query} current={index === at} onPick={onPick} />)}
        </ol>
        {results.length > shown && <button type="button" className="txn-textlink txn-results-more" onClick={() => setLimit(shown + PAGE)}>show more</button>}
      </div>
    </>
  )
}

/**
 * Where the transcript on the right stands, and the way into it.
 * @param {{ phase: string | null, label: string, onOpen: () => void, onBack?: () => void }} props
 */
export function SearchPlace({ phase, label, onOpen, onBack }) {
  return (
    <div className="txn-search-place">
      {onBack && <button type="button" className="txn-textlink" onClick={onBack}><ChevronLeft size={14} aria-hidden="true" /> results</button>}
      <span className="txn-search-path tnum">{phase && <>{phase} <span aria-hidden="true">›</span> </>}<b>{label}</b></span>
      <button type="button" className="txn-textlink" onClick={onOpen}>open here <ArrowRight size={14} aria-hidden="true" /></button>
    </div>
  )
}
