#!/usr/bin/env node
/* Mounted-source gate for how the transcript viewer formats what it shows: an edit counts the lines
   its diff adds and removes (a same-length rewrite reads +3 −3), a thinking block counts in words,
   a failed session with more retries than usual says so,
   a model change names the models without their provider prefix and draws an arrow, a breadcrumb
   item with an href stays a link even when it is last, a tab without filters has no filters rail,
   and the stylesheet keeps chrome labels on one line, fades the narrow tab strip, wraps a long diff
   line instead of clipping it, and leaves the key hints out on a touch screen. It cooks the REAL
   adapter, mounts the REAL TranscriptViewer and Thinking, and reads the REAL stylesheet through the
   same loader, so a manifest mutation reaches it too.
   Cases: scripts/testdata/transcript-viewer-format.yaml (+ .manifest.yaml).
   Run: pnpm test:transcript-viewer-format; mutations: pnpm test:transcript-viewer-format:mutations. */
import { loadFixturePair, withMountedSource, click, createReport } from './mounted-parts.mjs'
import { walkCss } from './css-source.mjs'

const FIXTURE = 'scripts/testdata/transcript-viewer-format.yaml'
const MANIFEST = 'scripts/testdata/transcript-viewer-format.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames' })
const report = createReport('transcript viewer format')

const CAPABILITIES = { canEdit: false, canLabel: false, canContribute: false, canChangeVisibility: false, canExport: false }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const text = (node) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim()
// What a sighted reader sees: the text without the screen-reader-only words.
const shown = (node) => {
  const copy = node.cloneNode(true)
  for (const sr of copy.querySelectorAll('.txn-sr')) sr.remove()
  return text(copy)
}

await withMountedSource(async ({ load, mount, React, window }) => {
  const { adaptTranscript } = await load('/src/ui/transcript/adapter.js')
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { DEFAULT_TRANSCRIPT_FILTERS } = await load('/src/ui/transcript/filters.js')
  const { default: Thinking } = await load('/src/ui/transcript/Thinking.jsx')
  const { assessScorecard } = await load('/src/ui/transcript/analytics.js')
  const { default: Scorecard } = await load('/src/ui/transcript/Scorecard.jsx')
  const { UnverifiedPullRequests } = await load('/src/ui/index.js')
  const { normalizeTranscriptInitialPosition, transcriptInitialPositionToken } = await load('/src/ui/transcript/initial-position.js')
  const vm = adaptTranscript(fixture.payload)
  const viewer = (props) => React.createElement(TranscriptViewer, { viewModel: vm, capabilities: CAPABILITIES, ...props })

  for (const row of fixture.cases) {
    const name = row.name
    if (row.kind === 'diff-counts') {
      const counts = vm.diffs.map((entry) => ({ adds: entry.adds, dels: entry.dels }))
      report.check(same(counts, [{ adds: row.expected.adds, dels: row.expected.dels }]), `${name}: counts must be ${JSON.stringify(row.expected)}, received ${JSON.stringify(counts)}`)
      const taskStat = vm.tasks.find((task) => task.turnIndices?.includes(1))?.stat ?? null
      report.check(taskStat === row.expected.taskStat, `${name}: the task's churn must be ${JSON.stringify(row.expected.taskStat)}, received ${JSON.stringify(taskStat)}`)
      const mounted = await mount(viewer({ activeTab: 'diffs' }))
      const churn = [...mounted.container.querySelectorAll('.txn-diffs .txn-churn')].map(text)
      report.check(same(churn, [row.expected.churn]), `${name}: counts on the diffs tab must read ${JSON.stringify(row.expected.churn)}, received ${JSON.stringify(churn)}`)
      await mounted.unmount()
    } else if (row.kind === 'thinking-words') {
      const badges = []
      for (const block of row.blocks) {
        const mounted = await mount(React.createElement(Thinking, { block }))
        const badge = mounted.container.querySelector('.txn-thinking-wc')
        badges.push(text(badge))
        report.check(!!badge?.querySelector('.tnum'), `${name}: the badge for ${block.words} must set its number in tabular figures`)
        await mounted.unmount()
      }
      report.check(same(badges, row.expected), `${name}: the badge must read ${JSON.stringify(row.expected)}, received ${JSON.stringify(badges)}`)
    } else if (row.kind === 'scorecard-flags') {
      for (const session of row.sessions) {
        const mounted = await mount(React.createElement(Scorecard, { bands: assessScorecard(session.scorecard, row.medians) }))
        const cards = mounted.container.querySelectorAll('.txn-sc-card')
        const flags = [...mounted.container.querySelectorAll('.txn-sc-flags li')].map(text)
        report.check(cards.length === 1 && same(flags, session.flags), `${name}: the token card must list ${JSON.stringify(session.flags)}, received ${JSON.stringify(flags)}`)
        await mounted.unmount()
      }
    } else if (row.kind === 'model-marker') {
      const mounted = await mount(viewer())
      const markers = [...mounted.container.querySelectorAll('.txn-modelchange')]
      const marker = markers[0]
      report.check(markers.length === 1, `${name}: the marker must render once, received ${markers.length}`)
      report.check(text(marker) === row.expected.text, `${name}: the marker must read ${JSON.stringify(row.expected.text)}, received ${JSON.stringify(text(marker))}`)
      report.check(!!marker && shown(marker) === row.expected.shown, `${name}: the marker must show ${JSON.stringify(row.expected.shown)}, received ${JSON.stringify(marker ? shown(marker) : null)}`)
      const arrow = marker?.querySelector('[aria-hidden="true"]')
      report.check(text(arrow) === '→', `${name}: the arrow must be decorative, received ${JSON.stringify(arrow ? text(arrow) : null)}`)
      await mounted.unmount()
    } else if (row.kind === 'crumb') {
      const mounted = await mount(viewer({ breadcrumb: row.breadcrumb }))
      const trail = mounted.container.querySelector('nav[aria-label="breadcrumb"]') ?? mounted.container.querySelector('.txn-crumb, .crumb')
      const items = row.breadcrumb.map((item) => [...(trail ?? mounted.container).querySelectorAll('a, span')].find((node) => text(node) === item.label && node.children.length === 0))
      const crumbs = items.map((node) => ({ tag: node?.tagName ?? null, href: node?.getAttribute('href') ?? null, current: node?.getAttribute('aria-current') ?? null }))
      report.check(same(crumbs, row.expected), `${name}: crumbs must be ${JSON.stringify(row.expected)}, received ${JSON.stringify(crumbs)}`)
      await mounted.unmount()
    } else if (row.kind === 'crumb-context') {
      const mounted = await mount(viewer({ breadcrumbContext: row.breadcrumbContext }))
      const trail = mounted.container.querySelector('nav[aria-label="breadcrumb"]')
      const links = [...trail.querySelectorAll('a')].map((node) => ({ label: text(node), href: node.getAttribute('href') }))
      report.check(same(links, row.breadcrumbContext), `${name}: ancestor links must be preserved`)
      const current = () => trail.querySelector('[aria-current="page"]')
      /* the title is the heading right below, so the trail says it only once that has scrolled away */
      report.check(current() === null && text(mounted.container.querySelector('.txn-title')) === row.title, `${name}: at the top the title must be said once, as the heading`)
      const stream = mounted.container.querySelector('.txn-stream')
      for (const [prop, size] of [['scrollHeight', 3000], ['clientHeight', 600]]) Object.defineProperty(stream, prop, { configurable: true, value: size })
      await mounted.act(() => { stream.scrollTop = 240; stream.dispatchEvent(new window.Event('scroll', { bubbles: true })) })
      report.check(text(current()) === row.title, `${name}: further down the current crumb must be ${JSON.stringify(row.title)}, received ${JSON.stringify(text(current()))}`)
      await mounted.unmount()
    } else if (row.kind === 'unverified-pulls') {
      /* each pull request on its own, then all of them in one menu */
      for (const pulls of [...row.pullRequests.map((pull) => [pull]), row.pullRequests]) {
        const selected = [], opened = []
        window.open = (address) => opened.push(address)
        const mounted = await mount(React.createElement(UnverifiedPullRequests, { pullRequests: pulls, onSourceSelect: (source) => selected.push(source) }))
        const said = pulls.map((pull) => `#${pull.number}`).join(' and ')
        const links = [...mounted.container.querySelectorAll('a')].map((node) => node.href)
        report.check(same(links, pulls.length === 1 ? pulls.filter((pull) => pull.linked).map((pull) => pull.url) : []), `${name}: ${said}: only github's own address may be linked, received ${JSON.stringify(links)}`)
        const trigger = mounted.container.querySelector('button')
        report.check(text(trigger).includes('not verified'), `${name}: ${said}: evidence must be identified as unverified, received ${JSON.stringify(text(trigger))}`)
        for (const [at, pull] of pulls.entries()) {
          for (const [step, item] of [`${pull.owner}/${pull.repo}#${pull.number}`, 'show where it was recorded'].entries()) {
            await mounted.act(() => click(window, trigger))
            const menu = window.document.querySelector('[role="menu"]')
            report.check(text(menu?.parentElement).includes('nobody has checked'), `${name}: ${said}: the menu must say nobody has checked it`)
            const rowAt = [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])][at * 2 + step]
            report.check(text(rowAt).includes(item), `${name}: ${said}: the menu must offer ${JSON.stringify(item)}, received ${JSON.stringify(text(rowAt))}`)
            const off = rowAt?.disabled || rowAt?.getAttribute('aria-disabled') === 'true'
            if (step === 0) report.check(!!off === !pull.linked, `${name}: ${said}: #${pull.number} must ${pull.linked ? '' : 'not '}open from the menu`)
            await mounted.act(() => click(window, rowAt))
            if (off) await mounted.act(() => click(window, trigger))
          }
        }
        report.check(same(opened, pulls.filter((pull) => pull.linked).map((pull) => pull.url)), `${name}: ${said}: only github's own address may open, received ${JSON.stringify(opened)}`)
        report.check(same(selected, pulls.map((pull) => pull.source)), `${name}: ${said}: selection must preserve the exact sparse source locator, received ${JSON.stringify(selected)}`)
        await mounted.unmount()
      }
      const empty = await mount(React.createElement(UnverifiedPullRequests, { pullRequests: [], onSourceSelect: () => {} }))
      report.check(empty.container.childElementCount === 0, `${name}: an empty list must render nothing`)
      await empty.unmount()
    } else if (row.kind === 'source-normalizer') {
      report.check(same(normalizeTranscriptInitialPosition(row.valid), row.valid), `${name}: a valid source must preserve all coordinates`)
      let rejected = false
      try { normalizeTranscriptInitialPosition(row.invalid) } catch { rejected = true }
      report.check(rejected, `${name}: an invalid call index must be rejected`)
      report.check(transcriptInitialPositionToken('session', row.valid) !== transcriptInitialPositionToken('session', { ...row.valid, toolCallIndex: 2 }), `${name}: a changed call index must rearm the request`)
    } else if (row.kind === 'source-jump') {
      const sourcePayload = structuredClone(fixture.sourcePayload)
      if (row.variant === 'duplicate-turn') sourcePayload.turns.push({ index: 42, role: 'assistant', content: 'Another ambiguous turn.' })
      if (row.variant === 'duplicate-id') sourcePayload.turns[1].toolCalls.forEach((tool) => { tool.id = 'repeated' })
      if (row.variant === 'unique-id') sourcePayload.turns[1].toolCalls[1].id = 'exact-id'
      if (row.variant === 'user-role') sourcePayload.turns[1].role = 'user'
      if (row.variant === 'system-role') sourcePayload.turns[1].role = 'system'
      const sourceVM = adaptTranscript(sourcePayload)
      const filterChanges = []
      const SourceViewer = ({ overrideFilters }) => {
        const [tab, setTab] = React.useState('highlights')
        const [, rerenderHost] = React.useState(0)
        return React.createElement(TranscriptViewer, { viewModel: sourceVM, capabilities: CAPABILITIES, activeTab: tab, onTabChange: setTab, initialPosition: row.position, ...(row.filters ? { filters: structuredClone(overrideFilters ?? row.filters), onFiltersChange: (next) => filterChanges.push(next), onOpenToolsChange: () => rerenderHost(n => n + 1) } : {}) })
      }
      const mounted = await mount(React.createElement(SourceViewer))
      await mounted.settle(30)
      const open = [...mounted.container.querySelectorAll('.txn-toolcall')].filter((node) => node.querySelector('button')?.getAttribute('aria-expanded') === 'true')
      if (row.expectedOpen === 'none') report.check(open.length === 0, `${name}: no call may open for an absent or inconsistent source`)
      else {
        report.check(open.length === 1 && text(open[0]).includes('printf second'), `${name}: only the second recorded command must open`)
        report.check(open.length === 1 && text(open[0]).includes('second-result'), `${name}: the matching recorded result must be shown`)
        report.check(!!mounted.container.querySelector('[role="tab"][aria-selected="true"]') && text(mounted.container.querySelector('[role="tab"][aria-selected="true"]')).includes('full trace'), `${name}: source navigation must switch to the trace`)
        if (row.filters) {
          report.check(filterChanges.length === 0, `${name}: revealing evidence must not rewrite persisted filters`)
          report.check(mounted.container.querySelectorAll('.txn-toolcall').length === 1, `${name}: unrelated filtered calls must stay hidden`)
          const changed = structuredClone(row.filters)
          changed.views.compact = false
          await mounted.rerender(React.createElement(SourceViewer, { overrideFilters: changed }))
          report.check(mounted.container.querySelectorAll('.txn-toolcall').length === 0, `${name}: a later filter change must end the temporary reveal`)
        }
      }
      await mounted.unmount()
    } else if (row.kind === 'filters-rail') {
      for (const [tab, want] of Object.entries(row.tabs)) {
        const mounted = await mount(viewer({ activeTab: tab }))
        const rail = mounted.container.querySelector('aside.txn-rail-right:not([hidden])')
        const grid = mounted.container.querySelector('.txn-body-grid')?.getAttribute('data-right-rail') ?? null
        report.check(!!rail === want.rail, `${name}: ${tab} must ${want.rail ? 'show' : 'leave out'} the filters rail`)
        report.check(grid === want.grid, `${name}: ${tab} grid must be data-right-rail=${JSON.stringify(want.grid)}, received ${JSON.stringify(grid)}`)
        report.check(!/not available/.test(text(mounted.container)), `${name}: ${tab} must never say a panel is not available`)
        await mounted.unmount()
      }
    } else if (row.kind === 'filters-strip') {
      for (const step of row.steps) {
        const categories = { ...DEFAULT_TRANSCRIPT_FILTERS.categories }
        for (const category of step.off) {
          if (categories[category] !== true) throw new Error(`${name}: ${category} is not a category that starts on`)
          categories[category] = false
        }
        const mounted = await mount(viewer({ filters: { ...DEFAULT_TRANSCRIPT_FILTERS, categories }, onFiltersChange: () => {} }))
        const strip = mounted.container.querySelector('.txn-rail-strip-right:not([hidden]) .txn-rail-reopen')
        report.check(text(strip) === step.says, `${name}: with ${JSON.stringify(step.off)} off the strip must say ${JSON.stringify(step.says)}, received ${JSON.stringify(text(strip))}`)
        report.check(strip?.getAttribute('aria-label') === step.named, `${name}: with ${JSON.stringify(step.off)} off the strip must be named ${JSON.stringify(step.named)}, received ${JSON.stringify(strip?.getAttribute('aria-label'))}`)
        await mounted.unmount()
      }
    } else if (row.kind === 'stylesheet') {
      const { default: sheet } = await load('/src/index.css?raw')
      const { blocks } = walkCss(sheet)
      for (const rule of row.rules) {
        const values = blocks
          .filter((block) => block.prelude === rule.selector && block.context.join(' > ') === rule.context)
          .flatMap((block) => block.decls.filter((decl) => decl.prop === rule.prop).map((decl) => decl.value))
        report.check(values.includes(rule.value), `${name}: ${rule.context} ${rule.selector} must set ${rule.prop}: ${rule.value}, received ${JSON.stringify(values)}`)
      }
    } else {
      throw new Error(`${FIXTURE}: unknown case kind ${row.kind}`)
    }
  }
})

report.finish(`${fixture.cases.length} cases over diff counts, thinking words, scorecard flags, the model change, breadcrumbs, the filters rail and the stylesheet.`)
