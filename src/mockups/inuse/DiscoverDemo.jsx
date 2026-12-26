import { useState } from 'react'
import { DEFAULT_DISCOVER_FILTERS, DiscoverList, DiscoverOrder } from '../../ui/commons/index.js'
import { getExploreFixture } from './CommonsExplore.jsx'

/* Discover on the village demo: the shared list over the mock corpus, filtered and paged here the
   way a server would. Four rows to a page keeps the pager on screen. */
const PAGE_SIZE = 4
const { transcripts, popularTags } = getExploreFixture()
const ROWS = transcripts.transcripts.map((row) => ({
  ...row,
  harness: row.modelProvider,
  project: row.projectName,
  publisher: row.owner.githubUsername || 'anonymous',
  publishedAt: row.sessionEnd,
}))
const HARNESSES = [...new Set(ROWS.map((row) => row.harness))].map((harness) => ({ harness, count: ROWS.filter((row) => row.harness === harness).length }))
const TOPICS = popularTags.map(({ name, usageCount }) => ({ name, count: usageCount }))
const SORT_BY = new Map([
  [DiscoverOrder.Newest, (a, b) => b.publishedAt.localeCompare(a.publishedAt)],
  [DiscoverOrder.MostTurns, (a, b) => b.turnCount - a.turnCount],
  [DiscoverOrder.MostTokens, (a, b) => b.tokenCount - a.tokenCount],
])

export default function DiscoverDemo({ onNavigate }) {
  const [filters, setFilters] = useState(DEFAULT_DISCOVER_FILTERS)
  const query = filters.query.trim().toLowerCase()
  const found = ROWS
    .filter((row) => (filters.harness === null || row.harness === filters.harness)
      && filters.topics.every((topic) => row.tags.some((tag) => tag.name === topic))
      && `${row.title} ${row.project} ${row.publisher}`.toLowerCase().includes(query))
    .sort(SORT_BY.get(filters.order))
  return (
    <>
      <h2 className="cex-h2">discover</h2>
      <DiscoverList
        transcripts={found.slice((filters.page - 1) * PAGE_SIZE, filters.page * PAGE_SIZE)}
        total={found.length}
        pageSize={PAGE_SIZE}
        filters={filters}
        onFiltersChange={setFilters}
        harnesses={HARNESSES}
        topics={TOPICS}
        transcriptHref={() => '?commons=explore-transcript'}
        publisherHref={(row) => (row.owner.githubUsername ? '?commons=profile' : null)}
        onNavigate={(href) => onNavigate(href.slice(href.indexOf('=') + 1))}
      />
    </>
  )
}
