#!/usr/bin/env node
/* Notes beside the transcript: what counts as one, who can read it, and writing, linking and
   deleting one in the mounted viewer. Cases: scripts/testdata/transcript-notes.yaml (+ .manifest.yaml).
   Run: pnpm test:transcript-notes; mutations: pnpm test:transcript-notes:mutations. */
import { loadFixturePair, withMountedSource, createReport, click, keydown } from './mounted-parts.mjs'

const CASES = 'scripts/testdata/transcript-notes.yaml'
const REQUIRED = 'scripts/testdata/transcript-notes.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { adapter: 'requiredAdapterNames', links: 'requiredLinkNames', viewer: 'requiredViewerNames' })
const report = createReport('transcript notes')
const CAPABILITIES = { canLabel: false, canContribute: false, canEdit: false, canExport: false, canChangeVisibility: false }
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? null
const same = (label, actual, expected) => report.check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)

await withMountedSource(async ({ load, mount, window, React }) => {
  const { NoteReader, NoteTargetKind, notesFromAnnotations, openLink, insertLink } = await load('/src/ui/transcript/transcript-notes.js')
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { DEFAULT_TRANSCRIPT_FILTERS } = await load('/src/ui/transcript/filters.js')
  const { longSessionViewModel: viewModel } = await load('/src/mockups/inuse/longSession.js')
  const readerOf = (wire) => Object.values(NoteReader).find((reader) => reader.wire === wire)
  const plain = (value) => JSON.parse(JSON.stringify(value))

  for (const row of fixture.adapter) {
    const [note = null] = notesFromAnnotations([row.annotation], { reader: NoteReader.Readers, mine: () => row.mine === true })
    same(row.name, plain(note), row.note)
  }
  for (const row of fixture.links) {
    same(row.name, openLink(row.text, row.caret)?.query ?? null, row.query)
    if (row.inserted) same(`${row.name}: inserted`, insertLink(row.text, row.caret, { title: 'what only the writer sees', linkText: row.linkText, kind: NoteTargetKind.Note, href: '/s?turn=1' }).text, row.inserted)
  }

  const elsewhere = { ...fixture.elsewhere, kind: Object.values(NoteTargetKind).find((kind) => kind.wire === fixture.elsewhere.kind) }
  for (const row of fixture.viewer) {
    const saves = [], removes = [], waiting = []
    const slow = () => (row.slow ? new Promise((resolve) => waiting.push(resolve)) : undefined)
    const items = (row.notes ?? []).map((name) => ({ ...fixture.notes[name], reader: readerOf(fixture.notes[name].reader) }))
    const notes = row.host === null ? undefined : {
      items,
      ...(row.readers ? { readers: row.readers.map((wire) => ({ reader: readerOf(wire) })) } : {}),
      ...(row.readOnly ? {} : {
        save: async (draft) => { if (!row.fails) saves.push(plain(draft)); await slow(); if (row.fails) throw new Error('refused') },
        remove: async (id) => { removes.push(id); await slow() },
        search: async (query) => (elsewhere.title.toLowerCase().includes(query.toLowerCase()) ? [elsewhere] : []),
      }),
      linkedFrom: { root: [elsewhere] },
      ...(row.turnHref ? { turnHref: (at) => `/kept?turn=${at}` } : {}),
    }
    const filters = row.filters ? { ...DEFAULT_TRANSCRIPT_FILTERS, categories: { ...DEFAULT_TRANSCRIPT_FILTERS.categories, ...row.filters } } : undefined
    const { turns } = viewModel, piece = (index, from, to) => ({ index, firstTurn: from, lastTurn: to, byteLength: 1000, conversationTurns: { before: from, count: to - from + 1 }, turns: turns.slice(from, to + 1) })
    const pieces = row.loaded ? [piece(0, 0, row.loaded - 1), piece(1, row.loaded, turns.length - 1)] : []
    const part = row.loaded ? { segments: [pieces[0]], onLoadSegment: () => {}, directory: { sessionId: viewModel.session.id, revision: 'r1', complete: true, totalTurns: turns.length, totalSegments: 2, totalConversationTurns: turns.length, segments: pieces.map(({ turns: _turns, ...ref }) => ref) } } : {}
    const element = (session = viewModel.session.id) => React.createElement(TranscriptViewer, { viewModel: { ...viewModel, session: { ...viewModel.session, id: session } }, capabilities: CAPABILITIES, showSearchTrigger: true, notes, anchorHref: (at) => `/s?turn=${at}`, ...(filters ? { filters } : {}), ...part })
    const mounted = await mount(element())
    const $ = (selector) => mounted.container.querySelector(selector)
    const all = (selector) => [...mounted.container.querySelectorAll(selector)]
    const nameOf = (node) => node.getAttribute('aria-label') ?? text(node)
    const press = async (node, label) => {
      report.check(!!node, `${row.name}: ${label} is there to press`)
      if (node) await mounted.act(async () => { click(window, node) })
      await mounted.settle(20)
    }
    for (const [index, step] of row.steps.entries()) {
      const name = `${row.name}: step ${index + 1}`
      if (step.add) await press(all('.txn-note-add').find((node) => nameOf(node).endsWith(` ${step.add}`)), step.add)
      if (step.open) await press(all('button.txn-note').find((node) => text(node).startsWith(step.open)), step.open)
      if (step.press) await press(all('.txn-note.is-open button, .txn-notes-toggle').find((node) => nameOf(node) === step.press), step.press)
      const area = $('.txn-note textarea')
      if (step.type !== undefined) {
        await mounted.act(async () => {
          Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(area, step.type)
          area.setSelectionRange(step.type.length, step.type.length)
          area.dispatchEvent(new window.Event('input', { bubbles: true }))
        })
        await mounted.settle(20)
      }
      if (step.reader) await press($(`.txn-note-readers input[value="${step.reader}"]`), step.reader)
      if (step.key) { await mounted.act(async () => { if (step.composing) area.dispatchEvent(new window.KeyboardEvent('keydown', { key: step.key, bubbles: true, cancelable: true, isComposing: true })); else keydown(window, area, step.key) }); await mounted.settle(20) }
      if (step.save) await press(all('.txn-note footer button')[0], 'save')
      if (step.answer) { await mounted.act(async () => { for (const answer of waiting.splice(0)) answer() }); await mounted.settle(40) }
      if (step.session) { await mounted.rerender(element(step.session)); await mounted.settle(20) }
      if (step.unfocused) await mounted.act(async () => { window.document.activeElement?.blur() })
      if (step.search !== undefined) await press($(step.search ? '.txn-search-trigger' : '.txn-search-x'), 'search')
      if (step.focus !== undefined) {
        await mounted.settle(60)
        const held = window.document.activeElement
        same(`${name}: focus`, held === window.document.body ? null : held.dataset.note ?? nameOf(held), step.focus)
      }
      if (step.unsaved) same(`${name}: not saved`, all('[role="alert"] button.txn-note[data-unsaved]').map((card) => [text(card.querySelector('.txn-note-where')), text(card.querySelector('.txn-note-peek'))].join(' | ')), step.unsaved)
      if (step.cannotSave) report.check($('.txn-note footer button').disabled, `${name}: it cannot be saved yet`)
      if (step.asks) same(`${name}: the question`, text($('.txn-note-readers legend')), step.asks)
      if (step.locked) report.check(area.readOnly, `${name}: the text is locked`)

      if (step.toggle !== undefined) same(`${name}: toggle`, text($('.txn-notes-toggle')), step.toggle)
      if (step.buttons !== undefined) same(`${name}: turns with a control`, all('.txn-note-add').length, step.buttons)
      if (step.cards) same(`${name}: notes`, all('button.txn-note').map((card) => [text(card.querySelector('.txn-note-where')), card.querySelector('.txn-note-who').title, text(card.querySelector('.txn-note-peek'))].join(' | ')), step.cards)
      if (step.beside !== undefined) same(`${name}: the note is beside turn`, $('button.txn-note')?.closest('.txn-noterow').querySelector('[id^="turn-"]')?.id, `turn-${step.beside}`)
      if (step.covers) same(`${name}: turns marked`, all('.txn-turnrow[data-noted] [id^="turn-"]').map((node) => Number(node.id.slice(5))), step.covers)
      if (step.from) same(`${name}: linked from`, all('.txn-note-from a').map(text), step.from)
      if (step.choices) same(`${name}: choices`, all('.txn-note-readers label').map(text), step.choices)
      if (step.chosen !== undefined) same(`${name}: chosen`, $('.txn-note-readers input:checked')?.value ?? null, step.chosen)
      if (step.controls) same(`${name}: controls`, all('.txn-note.is-open button').map(nameOf), step.controls)
      if (step.targets) same(`${name}: link targets`, all('.txn-note-targets b').map(text), step.targets)
      if (step.text !== undefined) same(`${name}: the text`, $('.txn-note textarea')?.value ?? null, step.text)
      if (step.alert) same(`${name}: alert`, text($('.txn-note [role="alert"]')), step.alert)
      if (step.saves) { same(`${name}: saved`, saves, step.saves); report.check(!$('.txn-note textarea'), `${name}: the editor closes`) }
      if (step.removes) same(`${name}: deleted`, removes, step.removes)
    }
    await mounted.unmount()
  }
})

report.finish('a note is only yours until you choose otherwise, it stays beside its turn, and no text is lost.')
