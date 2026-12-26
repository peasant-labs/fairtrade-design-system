#!/usr/bin/env node
/* The graphs of one session: the topics they draw and the views, mounted through the real viewer.
   Cases: scripts/testdata/transcript-graphs.yaml (+ .manifest.yaml).
   Run: pnpm test:transcript-graphs; mutations: pnpm test:transcript-graphs:mutations. */
import { loadFixturePair, withMountedSource, createReport, click, openView } from './mounted-parts.mjs'
import { transcriptPayload } from '../src/mockups/inuse/session-rows.js'

const CASES = 'scripts/testdata/transcript-graphs.yaml'
const REQUIRED = 'scripts/testdata/transcript-graphs.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { prompts: 'requiredPromptNames', topics: 'requiredTopicNames', answers: 'requiredAnswerNames', failures: 'requiredFailureNames', folders: 'requiredFolderNames', layouts: 'requiredLayoutNames', labels: 'requiredLabelNames', graphs: 'requiredGraphNames' })
const report = createReport('transcript graphs')
const CAPABILITIES = { canLabel: false, canContribute: false, canEdit: false, canExport: false, canChangeVisibility: false }
const SPLIT = 30
const HOST_GRAPH = 'host-graph'
const DRAWING_WIDTH = 900
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? null
const same = (label, actual, expected) => report.check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)

await withMountedSource(async ({ load, mount, window, React }) => {
  /* The page has no layout here, so the drawing is told its width. */
  let roomWidth = DRAWING_WIDTH
  globalThis.ResizeObserver = class {
    constructor(notify) { this.notify = notify }
    observe(target) { this.notify([{ target, contentRect: { width: roomWidth, height: 0 } }], this) }
    unobserve() {}
    disconnect() {}
  }

  const { adaptTranscript } = await load('/src/ui/transcript/adapter.js')
  const { sessionInsight } = await load('/src/ui/transcript/insight.js')
  const { promptWords, sessionTopics, topicMs, findTopic } = await load('/src/ui/transcript/graphs/topics.js')

  for (const row of fixture.prompts) same(row.name, promptWords(row.prompt), { names: row.names, words: row.words })

  for (const row of fixture.topics) {
    const topics = sessionTopics(sessionInsight(adaptTranscript(transcriptPayload(fixture.sessions[row.session].turns))))
    const list = (key, name = 'label') => topics[key].map((topic) => `${topic[name]} ${topic.steps.length}`)
    same(`${row.name}: files`, list('files'), row.files)
    same(`${row.name}: words`, list('words'), row.words)
    same(`${row.name}: commands`, list('commands'), row.commands)
    same(`${row.name}: tools`, list('tools'), row.tools)
    for (const [id, ms] of Object.entries(row.ms)) same(`${row.name}: time of ${id}`, topicMs(findTopic(topics, id)), ms)
    same(`${row.name}: handovers`, topics.handovers.map((entry) => `${entry.from.slice(5)} to ${entry.to.slice(5)} ${entry.times}${entry.afterFailure ? ' after a failure' : ''}`), row.handovers)
  }

  const { EffortGraph, OverTimeGraph, MatrixGraph, WordsGraph, ToolsGraph, NetworkGraph, TopicsGraph } = await load('/src/ui/transcript/graphs/drawings.jsx')
  for (const row of fixture.answers) {
    const topics = sessionTopics(sessionInsight(adaptTranscript(transcriptPayload(row.turns))))
    for (const [name, Graph, says] of [['effort', EffortGraph, row.effort], ['over time', OverTimeGraph, row.overTime]]) {
      const mounted = await mount(React.createElement(Graph, { topics, width: DRAWING_WIDTH, picked: null, onPick: () => {}, onRead: () => {} }))
      same(`answers: ${row.name}: ${name}`, text(mounted.container.querySelector('.txn-gr-says')), says)
      if (Graph === EffortGraph) same(`answers: ${row.name}: the key`, text(mounted.container.querySelector('.txn-gr-key')), row.size)
      await mounted.unmount()
    }
  }

  // every word about a failure, on screen and in the names a screen reader says
  const seven = { effort: EffortGraph, 'over time': OverTimeGraph, words: WordsGraph, tools: ToolsGraph, network: NetworkGraph, 'turns and topics': TopicsGraph, matrix: MatrixGraph }
  for (const row of fixture.failures) {
    const topics = sessionTopics(sessionInsight(adaptTranscript(transcriptPayload(row.turns))))
    same(`failures: ${row.name}: every graph is covered`, Object.keys(row.said), Object.keys(seven))
    for (const [name, Graph] of Object.entries(seven)) {
      const mounted = await mount(React.createElement(Graph, { topics, width: DRAWING_WIDTH, picked: null, onPick: () => {}, onRead: () => {}, id: 'graph' }))
      report.check(!!mounted.container.querySelector('.txn-gr-svg'), `failures: ${row.name}: ${name} is drawn`)
      const said = [
        text(mounted.container.querySelector('.txn-gr-says')),
        ...[...mounted.container.querySelectorAll('.txn-gr-key')].map(text),
        ...[...mounted.container.querySelectorAll('[aria-label]')].map((node) => node.getAttribute('aria-label')),
      ].filter((words) => /fail/i.test(words))
      same(`failures: ${row.name}: ${name}`, said, row.said[name])
      await mounted.unmount()
    }
  }

  const { packFolders, settle, closestPairs, layFlow, textWidth, labelArea } = await load('/src/ui/transcript/graphs/layout.js')
  const { longSessionViewModel: viewModel } = await load('/src/mockups/inuse/longSession.js')
  const demo = sessionTopics(sessionInsight(viewModel))
  const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
  const everyPair = (list, test) => list.every((a, index) => list.slice(index + 1).every((b) => test(a, b)))
  for (const row of fixture.layouts) {
    const { boxes, height } = packFolders(demo.files, row.width)
    report.check(boxes.every((box) => box.x >= 0 && box.x + box.width <= row.width && box.y + box.height <= height), `${row.name}: every folder is inside the drawing`)
    report.check(everyPair(boxes, apart), `${row.name}: no two folders overlap`)
    const marks = demo.words.map((topic) => ({ id: topic.id, width: textWidth(topic.label) + 24, height: 26 }))
    const placed = settle(marks, closestPairs(demo.words).map((link) => ({ from: link.from.id, to: link.to.id })), row.width)
    const names = marks.map((mark) => { const at = placed.at.get(mark.id); return { ...mark, x: at.x - mark.width / 2, y: at.y - mark.height / 2 } })
    report.check(everyPair(names, apart), `${row.name}: no two names touch`)
    report.check(names.every((name) => name.x >= -1 && name.x + name.width <= row.width + 1 && name.y >= -1 && name.y + name.height <= placed.height + 1), `${row.name}: every name is inside the drawing`)
  }
  // a fixed-width font, so a label's area follows from its place and its length
  const prompts = (row) => row.runs ?? Array.from({ length: row.prompts }, () => [])
  for (const row of fixture.labels) {
    const said = prompts(row).flatMap((tools, index) => [{ user: index % 2 ? 'the export again' : 'the cursor again', at: index * 60 }, { assistant: '', tools: tools.map((name) => ({ tool: name.replace('!', ''), file: 'src/a.ts', failed: name.endsWith('!') })), at: index * 60 + 30 }])
    const topics = sessionTopics(sessionInsight(adaptTranscript(transcriptPayload(said))))
    for (const width of row.widths) {
      const mounted = await mount(React.createElement(seven[row.graph], { topics, width, picked: null, onPick: () => {}, onRead: () => {}, id: 'graph' }))
      const label = `labels: ${row.name}: ${width}px`
      const all = (selector) => [...mounted.container.querySelectorAll(selector)]
      const number = (node, name) => Number(node.getAttribute(name))
      const areas = all(row.paths !== undefined ? '.txn-gr-next text' : '.txn-gr-svg > text[text-anchor]').map((node) => {
        const area = labelArea({ x: number(node, 'x'), y: number(node, 'y') }, node.textContent)
        return node.matches('[text-anchor="end"]') ? { ...area, x: area.x - area.width / 2 } : area
      })
      const boxes = all('.txn-gr-tool rect').map((node) => ({ x: number(node, 'x'), y: number(node, 'y'), width: number(node, 'width'), height: number(node, 'height') }))
      const height = Number(mounted.container.querySelector('.txn-gr-svg').getAttribute('height'))
      report.check(areas.length > 1, `${label}: there are labels to compare`)
      report.check(everyPair([...boxes, ...areas], apart), `${label}: no label covers another or a tool`)
      report.check(areas.every((area) => area.y >= 0 && area.y + area.height <= height), `${label}: every label is inside the drawing`)
      if (row.paths !== undefined) {
        const paths = all('.txn-gr-next path').map((node) => node.getAttribute('d'))
        same(`${label}: lines`, paths.length, row.paths)
        const ends = (path) => { const [, x1, y1, , x2, y2] = /^M(\S+),(\S+) (.*[ L])(\S+),(\S+)$/.exec(path) ?? []; return [x1, x2].sort().join() + [y1, y2].map((y) => Math.round(Number(y) / 4)).sort().join() }
        same(`${label}: each line has a path of its own`, new Set(paths.map(ends)).size, paths.length)
      }
      await mounted.unmount()
    }
  }
  for (const row of fixture.folders) {
    const files = row.files.map((title) => ({ id: title, title, steps: [{ id: title }], uses: new Map() }))
    same(`folders: ${row.name}`, packFolders(files, 1400).boxes.map((box) => box.name), row.shown)
  }
  // a band is as thick as the prompts it stands for, wherever it runs
  const [one, two, three] = demo.steps
  const nodes = ['a', 'b', 'c'].map((id, column) => ({ id, label: id, topic: null, column, steps: [] }))
  const { bands, at } = layFlow(nodes, [{ from: 'a', to: 'b', kind: 'read', steps: [one] }, { from: 'b', to: 'c', kind: 'mentioned', steps: [one, two, three] }], 300)
  report.check(Math.abs(bands[1].thick - 3 * bands[0].thick) < 0.01, 'bands: three prompts are three times as thick as one')
  report.check(Math.abs(at.get('c').height - bands[1].thick) < 0.01, 'bands: a bar is as tall as the bands that reach it')

  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { WholeDocumentStatus } = await load('/src/ui/transcript/whole-document.js')
  const { turns } = viewModel
  const piece = (index, from, to) => ({ index, firstTurn: from, lastTurn: to, byteLength: 1000, conversationTurns: { before: from, count: to - from + 1 }, turns: turns.slice(from, to + 1) })
  const pieces = [piece(0, 0, SPLIT - 1), piece(1, SPLIT, turns.length - 1)]
  const directory = { sessionId: viewModel.session.id, revision: 'r1', complete: true, totalTurns: turns.length, totalSegments: 2, totalConversationTurns: turns.length, segments: pieces.map(({ turns: _turns, ...ref }) => ref) }

  for (const row of fixture.graphs) {
    const asked = [], reading = []
    roomWidth = row.width ?? DRAWING_WIDTH
    const status = Object.values(WholeDocumentStatus).find((entry) => entry.wire === row.whole)
    const mounted = await mount(React.createElement(TranscriptViewer, {
      viewModel, capabilities: CAPABILITIES, showGraphs: true, ...row.props,
      onActiveTurnChange: (turn) => reading.push(turn),
      ...(row.hostGraph ? { graphSlot: () => React.createElement('div', { id: HOST_GRAPH }) } : {}),
      ...(row.loaded ? { directory, segments: [pieces[0]], onLoadSegment: () => {}, onLoadWindow: (turn) => { asked.push(turn) } } : {}),
      ...(status ? { wholeDocument: { status, viewModel: status === WholeDocumentStatus.Ready ? viewModel : null, load: () => asked.push('whole') } } : {}),
    }))
    const $ = (selector) => mounted.container.querySelector(selector)
    const all = (selector) => [...mounted.container.querySelectorAll(selector)]
    const press = async (node, label) => {
      report.check(!!node, `${row.name}: ${label} is there to press`)
      if (node) await mounted.act(() => click(window, node))
      await mounted.settle(20)
    }
    if (row.bar) {
      const places = () => all('.txn-foot-tabs [role="tab"]')
      const nameOf = (node) => node && [...node.childNodes].filter((child) => !child.classList?.contains('cnt')).map((child) => child.textContent).join('').trim()
      same(`${row.name}: the places in the bar`, places().map(nameOf), row.bar)
      const chosen = () => places().find((node) => node.getAttribute('aria-selected') === 'true')
      const key = async (name) => { await mounted.act(() => places()[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))); await mounted.settle(20) }
      await key('End')
      same(`${row.name}: the End key opens`, nameOf(chosen()), row.end)
      await key('Home')
      same(`${row.name}: the Home key opens`, nameOf(chosen()), row.bar[0])
    }
    if (row.place !== null) await openView(window, mounted, row.place ?? 'graphs')
    await mounted.settle(20)
    for (const [index, step] of row.steps.entries()) {
      const name = `${row.name}: step ${index + 1}`
      if (step.tab) await press(all('.txn-graphs [role="tab"]').find((node) => text(node) === step.tab), step.tab)
      if (step.more) {
        await press($('.txn-graphs button[aria-haspopup="menu"]'), 'more graphs')
        if (step.behind) same(`${name}: behind more graphs`, all('.txn-graphs [role="menuitem"]').map(text), step.behind)
        await press(all('.txn-graphs [role="menuitem"]').find((node) => text(node).startsWith(step.more)), step.more)
      }
      if (step.pick) await press(all('[data-mark]').find((node) => node.getAttribute('aria-label').startsWith(`${step.pick},`)), step.pick)
      if (step.press) await press(all('.txn-gr-picked-head button').find((node) => text(node) === step.press), step.press)
      if (step.turn) await press(all('.txn-gr-step').find((node) => text(node.querySelector('b')) === step.turn), step.turn)
      if (step.tabs) same(`${name}: tabs`, all('.txn-graphs [role="tab"]').map(text), step.tabs)
      if (step.ask) same(`${name}: question`, text($('.txn-gr-ask')), step.ask)
      for (const part of step.shows ?? []) report.check(text($('.txn-graphs .txn-overview'))?.includes(part), `${name}: the overview must show ${JSON.stringify(part)}, got ${JSON.stringify(text($('.txn-graphs .txn-overview')))}`)
      for (const part of step.absent ?? []) report.check(!text($('.txn-graphs .txn-overview'))?.includes(part), `${name}: the overview must not show ${JSON.stringify(part)}`)
      if (step.says) same(`${name}: answer`, text($('.txn-gr-says')), step.says)
      if (step.drawn !== undefined) same(`${name}: a drawing`, !!$('.txn-gr-svg'), step.drawn)
      if (step.beside !== undefined) same(`${name}: the pick is beside the drawing`, $('.txn-graphs').hasAttribute('data-beside'), step.beside)
      if (step.drawnWidth !== undefined) same(`${name}: the drawing's width`, Number($('.txn-gr-svg').getAttribute('width')), step.drawnWidth)
      if (step.host) report.check(!!$(`#${HOST_GRAPH}`), `${name}: the host's graph is drawn`)
      if (step.facts !== undefined) same(`${name}: the pick`, text($('.txn-gr-picked-head p')), step.facts)
      if (step.turns) same(`${name}: its turns`, all('.txn-gr-step b').map(text), step.turns)
      if (step.rail !== undefined) same(`${name}: the rail`, text($('.txn-rail-only > span')), step.rail)
      if (step.railTurns) same(`${name}: the rail's turns`, all('.txn-rail-left .txn-rail-turn b').map(text), step.railTurns)
      if (step.note !== undefined) same(`${name}: note`, text($('.txn-graphs .txn-whole > span')), step.note)
      if (step.asked) same(`${name}: reads asked for`, asked, step.asked)
      if (step.list) report.check(!!$('.txn-stream') && !$('.txn-graphs'), `${name}: the transcript opens`)
      if (step.reading !== undefined) same(`${name}: the turn the reader is on`, reading[reading.length - 1], step.reading)
    }
    await mounted.unmount()
  }
})

report.finish('the drawings answer from the same topics, a pick leads back to its turns, and a part is never drawn as the whole.')
