/* compaction - the producer's context-compaction boundary, cooked once.

   The adapter classifies by provenance first: a depth-0 system turn whose
   `provenance.origin` is `ContentOrigin.GeneratedSummary` is a compaction
   boundary, whatever its content holds. That is the harness-neutral signal and
   it covers OpenCode today; Claude Code and Codex follow once peasant marks
   them. A `generated_summary` descriptor carries no trigger, token or duration
   facts, so its label is `context compacted` and the disclosure shows the
   summary as ordinary Markdown.

   The text parser below is the temporary fallback for today's Claude Code
   boundary rows, which carry no provenance yet (peasant-labs/peasant#1193).
   It runs only for a depth-0 system turn with no `controlKind` and no
   `provenance`. These are the exact one-line previews
   `claudeCompactBoundaryPreview` emits:

     Context compacted
     Context compacted (auto)
     Context compacted (auto): 168104 -> 24000 tokens
     Context compacted: 120000 -> 40000 tokens in 1200ms
     Context compacted: 120000 tokens before
     Context compacted: 120000 tokens after
     Context compacted in 500ms
     Context compacted (auto) in 500ms
     Conversation compacted

   The match is deliberately narrow. The trimmed text must begin, case-sensitively,
   with `Context compacted` or `Conversation compacted`; an optional parenthesized
   trigger may follow (letters, underscores and hyphens, no spaces); an optional
   colon tail must be one of the canonical count forms; and an optional ` in Nms`
   duration may end any accepted form. The producer never writes commas in counts,
   so a comma is not canonical. A system message that merely mentions compaction,
   or that adds an unrecognized tail, stays an ordinary system row. The adapter
   calls this once; components render the descriptor and never parse.

   Follow-up peasant-labs/fairtrade-design-system#337 removes this parser once
   peasant-labs/schema#301 carries the compaction facts on the wire. That change
   also coalesces the future adjacent Claude marker+summary pair (a
   `system_control` marker with the facts plus a `generated_summary` summary) into
   ONE boundary row: facts from the marker, the summary in the disclosure. This
   file must never produce two boundary rows for that pair. */

const BOUNDARY_NOTICE = /^(Context|Conversation) compacted(?: \(([A-Za-z][A-Za-z_-]*)\))?(?:: (?:(\d+) -> (\d+) tokens|(\d+) tokens before|(\d+) tokens after))?(?: in (\d+)ms)?$/

/** @param {string | undefined} digits @returns {number | undefined} */
function countOf(digits) {
  if (digits === undefined) return undefined
  const value = Number(digits)
  return Number.isFinite(value) ? value : undefined
}

/**
 * Cook one system turn's recorded content into a compaction descriptor, or undefined
 * when the text is not the producer's boundary notice.
 *
 * @param {string | undefined | null} content the recorded turn content
 * @returns {import('./view-model.js').CompactionVM | undefined}
 */
export function parseCompactionNotice(content) {
  if (typeof content !== 'string') return undefined
  const match = BOUNDARY_NOTICE.exec(content.trim())
  if (!match) return undefined
  const [, base, trigger, pre, post, before, after, durationMs] = match
  /** @type {import('./view-model.js').CompactionVM} */
  const notice = {
    label: base === 'Conversation' ? 'conversation compacted' : 'context compacted',
    text: content,
  }
  if (trigger !== undefined) notice.trigger = trigger
  const preTokens = countOf(pre ?? before)
  const postTokens = countOf(post ?? after)
  if (preTokens !== undefined) notice.preTokens = preTokens
  if (postTokens !== undefined) notice.postTokens = postTokens
  const duration = countOf(durationMs)
  if (duration !== undefined) notice.durationMs = duration
  return notice
}
