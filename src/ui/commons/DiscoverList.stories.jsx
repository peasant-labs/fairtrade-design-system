import { useState } from 'react'
import DiscoverList, { DEFAULT_DISCOVER_FILTERS } from './DiscoverList.jsx'

/* one row of this year and one of an earlier year, whatever today is */
const THIS_YEAR = new Date().getUTCFullYear()

const ROWS = [
  { id: 'd41a8e', title: 'Port the transcript canvas into the shared package', harness: 'claude-code', publisher: 'alice-dev', project: 'Tide-Tables', publishedAt: `${THIS_YEAR}-10-02T09:00:00Z` },
  { id: '7c2b90', title: 'A longer title that says what the session changed, why the ingest dropped commits after a rebase, and which test now covers it', harness: 'codex', publisher: 'a-publisher-with-a-long-handle', project: 'a-project-name-that-keeps-going-past-its-column', publishedAt: '2026-10-01T09:00:00Z' },
  { id: '5f60c1', title: 'Investigate why the tokenizer benchmark reproduces on the shared runner but not on a laptop, then write the migration notes for every pipeline that reads its cached results, check that the nightly job still finds them, and say in the changelog which version of the cache each one needs before it can start', harness: 'opencode', publisher: 'bob-ai', project: 'ml-notes', publishedAt: '2026-09-30T09:00:00Z' },
  { id: 'b9f33c', title: null, harness: 'gemini-cli', publisher: 'anonymous', project: null, hidden: true, publishedAt: '2026-09-28T09:00:00Z' },
  { id: 'e2107a', title: 'Refactor the migration runner', harness: 'opencode', publisher: 'bob-ai', project: 'acme/ingest-api', publishedAt: '2025-12-30T09:00:00Z' },
]
const HARNESSES = [{ harness: 'claude-code', count: 1204 }, { harness: 'codex', count: 311 }, { harness: 'gemini-cli', count: 28 }]
const TOPICS = [{ name: 'debugging', count: 33 }, { name: 'refactoring', count: 24 }, { name: 'greenfield', count: 17 }]

function Example(args) {
  const [filters, setFilters] = useState({ ...DEFAULT_DISCOVER_FILTERS, ...args.filters })
  const narrow = (next) => { setFilters(next); args.onFiltersChange?.(next) }
  return <DiscoverList {...args} filters={filters} onFiltersChange={narrow} />
}

export default {
  title: 'commons/DiscoverList',
  component: DiscoverList,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  render: (args) => <Example {...args} />,
  args: {
    transcripts: ROWS,
    total: 1543,
    pageSize: 25,
    harnesses: HARNESSES,
    topics: TOPICS,
    transcriptHref: (row) => `#/transcripts/${row.id}`,
    publisherHref: (row) => (row.hidden ? null : `#/users/${row.publisher}`),
  },
}

/** a page of a long list. a narrow page puts who, project and date on one line under each title. */
export const Paged = {}

/** what the filters button says while something is filtered. */
export const Filtered = { args: { filters: { harness: 'codex', topics: ['debugging'] }, transcripts: ROWS.slice(1, 2), total: 1 } }

export const NoMatch = { args: { filters: { query: 'nothing says this' }, transcripts: [], total: 0 } }

/** nothing has been published, so there is nothing to clear. */
export const Empty = { args: { transcripts: [], total: 0, harnesses: [], topics: [] } }
