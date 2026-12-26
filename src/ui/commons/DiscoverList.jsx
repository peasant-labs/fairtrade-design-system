import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { closed } from '../closed-value.js'
import { formatDate, formatInteger } from '../format.js'
import Pagination from '../Pagination.jsx'
import { providerDisplayName } from '../provider-policy.js'
import { ColumnAlign } from '../table/column-align.js'
import { TranscriptLibraryTable } from '../TranscriptLibraryTable.jsx'
import TranscriptRowTitle from '../TranscriptRowTitle.jsx'
import ViewMenu, { ViewMenuMany, ViewMenuOne } from '../ViewMenu.jsx'
import { ALL_DISCOVER_ORDERS, DiscoverOrder, parseDiscoverOrder } from './discover-order.js'
import Target from './Target.jsx'

/* DiscoverList: the public transcripts as one list. A search field and one filters menu sit above
   short rows: the harness's mark, the title, who published it, the project, and the day it was
   published, which is what "newest" sorts by.

   It is controlled: the host holds the filters, asks its server, and passes back the page it read. */

const GROUP_BY_NOTHING = closed('none', 'none')
const Column = Object.freeze({
  Transcript: closed('transcript', 'transcript'),
  PublishedBy: closed('published-by', 'published by'),
  Project: closed('project', 'project'),
  Published: closed('published', 'published'),
})

/** What the filters menu sends for "every harness". No harness has an empty name. */
const EVERY_HARNESS = ''

/** How long the search field waits after the last key before it reports. */
const SEARCH_DELAY_MS = 250

const NO_UNIT = () => ''
const UNTITLED = 'untitled'

/**
 * What the reader asked for.
 *
 * @typedef {object} DiscoverFilters
 * @property {string} query
 * @property {DiscoverOrder} order
 * @property {import('@peasant-labs/schema').Harness | null} harness null for every harness.
 * @property {readonly string[]} topics
 * @property {number} page 1-based.
 */

/** Newest first, with nothing filtered out. @type {Readonly<DiscoverFilters>} */
export const DEFAULT_DISCOVER_FILTERS = Object.freeze({ query: '', order: DiscoverOrder.Newest, harness: null, topics: Object.freeze([]), page: 1 })

/**
 * @typedef {object} DiscoverTranscript
 * @property {string} id
 * @property {string | null} title
 * @property {string} harness the wire harness.
 * @property {string} publisher the publisher's handle, or the words for one who can't be named.
 * @property {string | null} project
 * @property {string} publishedAt ISO-8601 datetime.
 */

/**
 * @param {object} props
 * @param {readonly DiscoverTranscript[]} props.transcripts the page the host read.
 * @param {number} props.total how many transcripts match, on every page.
 * @param {number} props.pageSize
 * @param {DiscoverFilters} props.filters
 * @param {(filters: DiscoverFilters) => void} props.onFiltersChange a new search, order or filter asks for page 1.
 * @param {readonly { harness: import('@peasant-labs/schema').Harness, count: number }[]} [props.harnesses] what the harness filter offers. Without any it is left out.
 * @param {readonly { name: string, count: number }[]} [props.topics] what the topics filter offers. Without any it is left out.
 * @param {(transcript: DiscoverTranscript) => string} props.transcriptHref
 * @param {(transcript: DiscoverTranscript) => string | null} props.publisherHref null for a publisher with no profile to open; their row then has no link and no "@".
 * @param {(href: string) => void} [props.onNavigate] a host's own router. It receives a plain click on a link; a click for a new tab stays the browser's.
 * @param {import('react').ReactNode} [props.beforeList] what the search also found, such as collectives.
 * @param {import('react').ReactNode} [props.afterList]
 * @param {string} [props.className]
 */
export default function DiscoverList({ transcripts, total, pageSize, filters, onFiltersChange, harnesses = [], topics = [], transcriptHref, publisherHref, onNavigate, beforeList, afterList, className = '' }) {
  const [draft, setDraft] = useSearchDraft(filters, onFiltersChange)
  /** @param {Partial<DiscoverFilters>} part */
  const pick = (part) => onFiltersChange({ ...filters, ...part, page: 1 })
  const on = (filters.harness === null ? 0 : 1) + filters.topics.length
  const narrowed = on > 0 || filters.query.trim() !== ''

  /** @type {import('../TranscriptLibraryTable.jsx').TranscriptLibraryColumn<DiscoverTranscript, typeof Column[keyof typeof Column]>[]} */
  const columns = [
    {
      id: Column.Transcript, label: Column.Transcript.label, align: ColumnAlign.Start,
      render: (row) => <TranscriptRowTitle harness={row.harness} title={link(transcriptHref(row), row.title || UNTITLED, onNavigate)} titleText={row.title || UNTITLED} />,
    },
    {
      id: Column.PublishedBy, label: Column.PublishedBy.label, align: ColumnAlign.Start, unit: NO_UNIT,
      render: (row) => {
        const href = publisherHref(row)
        return <span className="cex-who libt-name">{href ? link(href, `@${row.publisher}`, onNavigate) : row.publisher}</span>
      },
    },
    // a page on which nobody named a project has no column to leave empty
    ...(transcripts.some((row) => row.project) ? [{
      id: Column.Project, label: Column.Project.label, align: ColumnAlign.Start, unit: (row) => (row.project ? '' : null),
      render: (row) => <span className="cex-from libt-name">{row.project}</span>,
    }] : []),
    {
      id: Column.Published, label: Column.Published.label, align: ColumnAlign.End, numeric: true, unit: NO_UNIT,
      render: (row) => <time className="cex-published tnum" dateTime={row.publishedAt}><PublishedDay at={row.publishedAt} /></time>,
    },
  ]
  const harnessOptions = useMemo(() => [
    { value: EVERY_HARNESS, label: 'every harness' },
    ...harnesses.map(({ harness, count }) => ({ value: harness, label: providerDisplayName(harness), count })),
  ], [harnesses])

  return (
    <div className={['cex-discover', className].filter(Boolean).join(' ')}>
      <div className="cex-discover-tools">
        <div className="input-ico cex-discover-search" role="search">
          <Search aria-hidden="true" />
          <input className="input" type="search" aria-label="search transcripts" placeholder="search transcripts" value={draft} onChange={(event) => setDraft(event.target.value)} />
        </div>
        <ViewMenu label="filters" count={on} alignEnd iconOnPhone>
          <ViewMenuOne label="order" options={ALL_DISCOVER_ORDERS.map((order) => ({ value: order.wire, label: order.label }))} value={filters.order.wire} onChange={(wire) => pick({ order: parseDiscoverOrder(wire) })} />
          {harnesses.length > 0 && (
            <ViewMenuOne label="harness" options={harnessOptions} value={filters.harness ?? EVERY_HARNESS} onChange={(wire) => pick({ harness: harnesses.find(({ harness }) => harness === wire)?.harness ?? null })} />
          )}
          <ViewMenuMany label="topics" options={topics.map(({ name, count }) => ({ value: name, label: name, count, ownCase: true }))} value={filters.topics} onChange={(next) => pick({ topics: next })} />
        </ViewMenu>
      </div>
      {beforeList}
      <TranscriptLibraryTable
        caption="transcripts"
        oneLine
        hideHead
        tools={false}
        rows={transcripts}
        rowKey={(row) => row.id}
        columns={columns}
        groupBy={GROUP_BY_NOTHING}
        groupKeys={() => []}
        groupLabel={(id) => id}
        nextGroupKeys={null}
        continuedGroupKeys={null}
        page={null}
        emptyState={narrowed ? (
          <span className="cex-discover-none">
            <span>no transcripts match.</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onFiltersChange({ ...DEFAULT_DISCOVER_FILTERS, order: filters.order })}>clear search and filters</button>
          </span>
        ) : 'no transcripts have been published yet.'}
      />
      {total > 0 && (
        <div className="cex-discover-pages">
          <span className="tnum">{`${formatInteger(total)} ${total === 1 ? 'transcript' : 'transcripts'}`}</span>
          {total > pageSize && <Pagination label="transcript pages" page={filters.page} totalItems={total} pageSize={pageSize} onChange={(page) => onFiltersChange({ ...filters, page })} />}
        </div>
      )}
      {afterList}
    </div>
  )
}

/**
 * The day, such as "dec 26, 2026". A narrow list leaves out the year when it is this one.
 *
 * @param {{ at: string }} props
 */
function PublishedDay({ at }) {
  const day = formatDate(at)
  const year = `, ${new Date().getUTCFullYear()}`
  return day.endsWith(year) ? <>{day.slice(0, -year.length)}<span className="cex-this-year">{year}</span></> : day
}

/**
 * @param {string} href
 * @param {string} text
 * @param {((href: string) => void) | undefined} onNavigate
 */
function link(href, text, onNavigate) {
  return <Target href={href} onOpen={onNavigate ? () => onNavigate(href) : undefined}>{text}</Target>
}

/**
 * The words in the search field. They are reported a moment after the last key, and they follow the
 * host when it changes the search itself, but never while the reader is still typing: only a query
 * this field did not send replaces its words.
 *
 * @param {DiscoverFilters} filters
 * @param {(filters: DiscoverFilters) => void} onFiltersChange
 * @returns {[string, (value: string) => void]}
 */
function useSearchDraft(filters, onFiltersChange) {
  const [draft, setDraft] = useState(filters.query)
  const known = useRef(filters.query)
  useEffect(() => {
    if (filters.query === known.current) return
    known.current = filters.query
    setDraft(filters.query)
  }, [filters.query])
  useEffect(() => {
    if (draft === known.current) return undefined
    const timer = setTimeout(() => {
      known.current = draft
      onFiltersChange({ ...filters, query: draft, page: 1 })
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [draft, filters, onFiltersChange])
  return [draft, setDraft]
}
