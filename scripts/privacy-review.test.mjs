#!/usr/bin/env node
/* Mounted-source gate for the privacy review: a person's presses, ticks and keys through the real
   PrivacyReview, and what it then says (the open step, the finished lines, the announcement, the
   pressed answers and where focus is). Every kind of choice is made twice and undone twice. The
   marks' geometry needs layout, so it is checked in a browser by the stories.
   Cases: scripts/testdata/privacy-review.yaml (+ .manifest.yaml), over privacy-review-data.yaml.
   Run: pnpm test:privacy-review; mutations: pnpm test:privacy-review:mutations. */
import { loadFixturePair, withMountedSource, createReport, assertFields, click, keydown } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/privacy-review.yaml'
const MANIFEST = 'scripts/testdata/privacy-review.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames', tags: 'requiredTagNames', placeTags: 'requiredPlaceTagNames', leaders: 'requiredLeaderNames', leftOut: 'requiredLeftOutNames' })
const report = createReport('privacy review')
const SEE = ['title', 'open', 'done', 'results', 'said', 'pressed', 'focus', 'always', 'dialog', 'has', 'absent', 'missing']
for (const row of fixture.cases) {
  assertFields(row, ['name', 'do'], `privacy review case ${row.name}`, ['start', 'data', 'phone', 'agent', 'see', 'counts'])
  if (row.see) assertFields(row.see, [], `privacy review case ${row.name} see`, SEE)
  for (const action of row.do) {
    assertFields(action, [], `privacy review case ${row.name} action`, ['press', 'tick', 'key', 'arrive', 'in', 'meta', 'see', 'calls', 'counts'])
    if (action.see) assertFields(action.see, [], `privacy review case ${row.name} see`, SEE)
  }
}
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

await withMountedSource(async ({ load, mount, window, React }) => {
  const ui = await load('/src/ui/index.js')
  const { leaderPoints, tagRedacted, tagTurns } = await load('/src/ui/review-marks.js')
  const session = await load('/src/mockups/inuse/privacy-review-fixture.js')

  const words = await load('/src/ui/privacy-review-words.js')
  for (const row of fixture.leftOut) report.check(words.leftOutWords(row.files) === row.expected, `left out ${row.name}: expected ${JSON.stringify(row.expected)}, received ${JSON.stringify(words.leftOutWords(row.files))}`)
  for (const row of fixture.tags) {
    const longestFirst = [...row.redacted].sort((a, b) => b.length - a.length)
    report.check(tagRedacted(row.text, longestFirst) === row.expected, `tag ${row.name}: expected ${JSON.stringify(row.expected)}, received ${JSON.stringify(tagRedacted(row.text, longestFirst))}`)
  }
  for (const row of fixture.placeTags) {
    const [turn] = tagTurns([{ index: 0, content: row.text, toolCalls: [{ id: 'tool', output: row.output ?? '' }] }], [row.word], [{ text: row.word, places: row.places, leftIn: row.leftIn }])
    report.check(turn.content === row.expected && turn.toolCalls[0].output === (row.expectedOutput ?? ''), `place tag ${row.name}: expected ${JSON.stringify([row.expected, row.expectedOutput])}, received ${JSON.stringify([turn.content, turn.toolCalls[0].output])}`)
  }
  for (const row of fixture.leaders) {
    const points = leaderPoints({ ...fixture.leaderPanes, ...row.from })
    report.check(same(points, row.expected), `line ${row.name}: expected ${JSON.stringify(row.expected)}, received ${JSON.stringify(points)}`)
  }
  const { turns } = session.REVIEW_TRANSCRIPT
  for (const step of session.withSuggestions().steps.filter((entry) => entry.text && !entry.image)) {
    report.check(JSON.stringify(turns.find((turn) => turn.index === step.at.turnIndex)).includes(step.text), `sample data: ${step.id} must be in the turn it points at`)
  }
  const tagged = tagTurns(turns, ['clover'])
  report.check(tagged.every((turn, index) => (JSON.stringify(turns[index]).includes('clover') ? turn !== turns[index] : turn === turns[index])), 'tag turns: a turn without the text must be handed back as it is')
  report.check(tagged.some((turn) => turn.toolCalls.some((call) => String(call.output).includes('STATION_PIN=clover [redacted]'))), 'tag turns: a tool result must be tagged too')

  const { keys } = ui.privacyReviewCounts(session.REVIEW_DATA, ui.startPrivacyReview({ leftIn: session.REVIEW_REDACTED.slice(0, 3).map((detail) => detail.id) })).leftIn
  report.check(keys === 2, `counts: a key left in must be counted, expected 2, received ${keys}`)

  const { kinds } = session.REVIEW_SESSION.files
  const [instructions, memory] = kinds
  const wordStep = session.withPlaces().steps.find((step) => step.places)
  for (const { at, before, after } of wordStep.places) {
    const turn = turns.find((entry) => entry.index === at.turnIndex)
    const words = at.toolId ? turn.toolCalls.find((call) => call.id === at.toolId).output : turn.content
    report.check(words.includes(`${before}${wordStep.text}${after}`), `sample data: ${before}${wordStep.text}${after} must be where it says`)
  }
  const later = { id: 'later', place: 'user #3', at: { turnIndex: 9 }, before: 'more ', after: ' please' }
  const datasets = {
    places: session.withPlaces(),
    'one more place': session.withPlaces(session.REVIEW_DATA, [...wordStep.places, later]),
    'own images': session.withOwnImages(),
    undefined: session.REVIEW_DATA,
    suggested: session.withSuggestions(),
    'first suggestion': session.withSuggestions(1),
    files: session.withFiles(),
    'only memory': session.withFiles([memory]),
    'files left out by settings': session.withFiles(kinds.map((kind) => ({ ...kind, setting: 'redact' }))),
    'files included by settings': session.withFiles(kinds.map((kind) => ({ ...kind, setting: 'leave-in' }))),
    'a long list of files': session.withFiles([{ ...instructions, names: session.REVIEW_SESSION.files.long.map((name) => `/home/gardener/${name}`) }, memory]),
    nothing: { ...session.REVIEW_DATA, steps: [], images: [] },
  }
  const ids = session.REVIEW_DATA.images.map((image) => image.id)
  const imageSets = { every: ids, 'all but the last': ids.slice(0, -1) }

  for (const row of fixture.cases) {
    let data = datasets[row.data]
    if (!data) throw new Error(`${row.name}: unknown data ${row.data}`)
    const calls = []
    let value = ui.startPrivacyReview({ ...row.start, ...(row.start?.images ? { images: { reviewed: imageSets[row.start.images], redacted: [] } } : {}) })
    const element = () => React.createElement(ui.PrivacyReview, {
      data, value, onChange: (next) => { value = JSON.parse(JSON.stringify(next)) },
      categories: session.REVIEW_SESSION.categories, messages: 46, phone: !!row.phone,
      agent: { brand: 'claude', ...row.agent, onAsk: () => calls.push('ask'), onStopWaiting: () => calls.push('stopWaiting') },
      onContinue: () => calls.push('continue'),
      renderTranscript: () => React.createElement('p', null, 'the transcript'),
    })
    const mounted = await mount(element())
    const body = mounted.document.body
    const dialog = () => [...body.querySelectorAll('[role="dialog"]')].at(-1)
    const scope = () => dialog() ?? mounted.container
    const nameOf = (node) => node.getAttribute('aria-label') ?? text(node)
    const shown = (node) => !node.closest('[hidden]')
    const button = (name) => {
      // "redact all, possible passwords": the button of that name in the group it belongs to
      const [label, group] = name.split(', ')
      if (group === 'the open step') return [...mounted.container.querySelectorAll('.prv-card button')].find((node) => nameOf(node) === label)
      const named = [...scope().querySelectorAll('button')].filter((node) => shown(node) && nameOf(node) === name)
      if (named.length) return named.at(-1)
      return [...scope().querySelectorAll('[role="group"]')].filter((node) => node.getAttribute('aria-label') === `all ${group}`).flatMap((node) => [...node.querySelectorAll('button')]).find((node) => nameOf(node) === label)
    }
    const box = (name) => [...scope().querySelectorAll('input[type="checkbox"]')].find((node) => (node.getAttribute('aria-label') ?? text(node.closest('label'))) === name)
    const look = (see, at) => {
      const container = mounted.container
      const card = container.querySelector('.prv-card')
      const checks = {
        title: () => text(container.querySelector('.prv-title')),
        open: () => text(card?.querySelector('.prv-value')) ?? null,
        done: () => container.querySelector('[role="toolbar"]')?.getAttribute('aria-label').replace('review progress, ', ''),
        results: () => Object.fromEntries([...container.querySelectorAll('.prv-row.is-done')].map((line) => [text(line.querySelector('.prv-row-text')).replace('suggested by your agent, ', ''), text(line.querySelector('.prv-row-open > .prv-label'))])),
        said: () => text(container.querySelector('.prv > .prv-sr')),
        pressed: () => [...scope().querySelectorAll('.btn-redact[aria-pressed="true"], .btn-include[aria-pressed="true"]')].map((node) => text(node)),
        focus: () => { const active = mounted.document.activeElement; return active === card ? 'step' : text(active) === 'continue to publish' ? 'continue' : text(active) },
        always: () => card?.querySelector('.prv-always input')?.checked,
        dialog: () => text(dialog()?.querySelector('h3')) ?? null,
      }
      for (const [field, read] of Object.entries(checks)) {
        if (!(field in see)) continue
        report.check(same(read(), see[field]), `${row.name}: after ${at}, ${field} must be ${JSON.stringify(see[field])}, received ${JSON.stringify(read())}`)
      }
      for (const pair of scope().querySelectorAll('.prv-pick')) report.check(pair.firstElementChild.classList.contains('btn-redact'), `${row.name}: after ${at}, the red answer must be on the left`)
      for (const name of see.missing ?? []) report.check(!button(name), `${row.name}: after ${at}, the button ${JSON.stringify(name)} must not be offered`)
      const page = text(body)
      for (const words of see.has ?? []) report.check(page.includes(words), `${row.name}: after ${at}, the page must say ${JSON.stringify(words)}`)
      for (const words of see.absent ?? []) report.check(!page.includes(words), `${row.name}: after ${at}, the page must not say ${JSON.stringify(words)}`)
    }
    if (row.see) look(row.see, 'opening')
    // the popup's line about the files comes from the same value
    const counts = (expected, at) => { if (expected) report.check(same(ui.privacyReviewCounts(data, value).files?.map((kind) => [words.kindWords(kind), kind.included, kind.bySettings]), expected.files) && ['started', 'ownImages', 'remaining'].every((field) => !(field in expected) || same(ui.privacyReviewCounts(data, value)[field], expected[field])), `${row.name}: after ${at}, the popup must be told ${JSON.stringify(expected)}, received ${JSON.stringify(ui.privacyReviewCounts(data, value))}`) }
    counts(row.counts, 'opening')
    for (const [index, action] of row.do.entries()) {
      const at = `${index + 1}. ${action.press ?? action.tick ?? (action.arrive ? `arrive ${action.arrive}` : `key ${action.key}`)}`
      if (action.arrive) {
        data = datasets[action.arrive]
        await mounted.rerender(element())
        look(action.see, at)
        continue
      }
      const places = { page: () => body, grid: () => mounted.container.querySelector('.prv-grid') }
      const target = action.press ? button(action.press) : action.tick ? box(action.tick)
        : action.in ? places[action.in]() : mounted.container.querySelector('.prv-card') ?? mounted.container.querySelector('.prv-column .prv-scroll')
      if (!target) { report.check(false, `${row.name}: ${at} is not on the page`); break }
      await mounted.act(() => { if (action.key) keydown(window, target, action.key, { metaKey: !!action.meta }); else { target.focus(); click(window, target) } })
      await mounted.rerender(element())
      await mounted.settle()
      if (action.see) look(action.see, at)
      counts(action.counts, at)
      if (action.calls) report.check(same(calls, action.calls), `${row.name}: after ${at}, the host must have been called ${JSON.stringify(action.calls)}, received ${JSON.stringify(calls)}`)
    }
    await mounted.unmount()
  }

  // the files themselves: only while their item is open, marked as chosen, long ones folded, as text only
  const shown = await mount(React.createElement(ui.PrivacyReview, { data: session.withFiles([{ ...session.FILES_WITH_TEXT[0], contents: [...session.FILES_WITH_TEXT[0].contents, { text: '<img src=x onerror=alert(1)>', turnIndex: 0 }] }, session.FILES_WITH_TEXT[1]]), value: ui.startPrivacyReview({ openId: 'files', answers: { instructions: { choice: 'leave-in' } } }), onChange() {}, categories: session.REVIEW_SESSION.categories, onContinue() {}, renderTranscript: (props) => React.createElement(ui.ReviewTranscript, { viewModel: session.REVIEW_TRANSCRIPT, ...props }) }))
  const files = () => [...shown.container.querySelectorAll('.prv-file')]
  report.check(same(files().map((node) => node.getAttribute('aria-label')), fixture.shownFiles.labels), `shown files: expected ${JSON.stringify(fixture.shownFiles.labels)}, received ${JSON.stringify(files().map((node) => node.getAttribute('aria-label')))}`)
  report.check(!text(files()[0]).includes(fixture.shownFiles.folded), 'shown files: a long file must be folded')
  await shown.act(() => click(window, files()[0]?.querySelector('[aria-expanded]')))
  report.check(text(files()[0]).includes(fixture.shownFiles.folded), 'shown files: a long file must open')
  report.check(!files().some((node) => node.querySelector('pre img')), 'shown files: recorded markup must be drawn as text')
  // many of them are folded too
  const { many } = fixture.shownFiles
  const several = await mount(React.createElement(ui.PrivacyReview, { data: session.withFiles([{ ...session.FILES_WITH_TEXT[0], contents: many.names.map((name) => ({ name, text: name, turnIndex: 0 })) }, session.FILES_WITH_TEXT[1]].map((kind, index) => (index ? { ...kind, contents: undefined } : kind))), value: ui.startPrivacyReview({ openId: 'files' }), onChange() {}, categories: session.REVIEW_SESSION.categories, onContinue() {}, renderTranscript: (props) => React.createElement(ui.ReviewTranscript, { viewModel: session.REVIEW_TRANSCRIPT, ...props }) }))
  const names = () => [...several.container.querySelectorAll('.prv-file')].map((node) => node.textContent)
  const more = () => [...several.container.querySelectorAll('.prv-files-shown > .btn')]
  report.check(names().length === many.shown.length && many.shown.every((name, index) => names()[index].includes(name)) && text(more()[0]) === many.button, `many shown files: expected ${many.shown.join(', ')} and "${many.button}", received ${names().length} files and "${text(more()[0])}"`)
  await several.act(() => click(window, more()[0]))
  report.check(names().length === many.names.length && text(more()[0]) === many.fewer, `many shown files: all must open, received ${names().length} and "${text(more()[0])}"`)
  await shown.unmount()

  // recorded text is drawn as text: the review never turns a session's words into markup
  const markup = '<img src=x onerror=alert(1)>'
  const hostile = { ...session.REVIEW_DATA, steps: [{ ...session.REVIEW_DATA.steps[0], text: markup, reason: markup, common: { example: markup } }] }
  const mounted = await mount(React.createElement(ui.PrivacyReview, { data: hostile, value: ui.startPrivacyReview(), onChange() {}, categories: session.REVIEW_SESSION.categories, onContinue() {}, renderTranscript: (props) => React.createElement(ui.ReviewTranscript, { viewModel: session.REVIEW_TRANSCRIPT, ...props }) }))
  report.check(text(mounted.container.querySelector('.prv-value')) === markup && !mounted.container.querySelector('.prv-card img'), 'recorded markup must be drawn as text')
  report.check(mounted.container.querySelectorAll('.prv-tx .txn-turnwrap').length === turns.length, 'the transcript must be drawn beside the steps')
  await mounted.unmount()
})
report.finish('every step, answer, undo and pane of the review, by press, tick and key')
