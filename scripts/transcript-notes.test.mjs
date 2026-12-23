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
  const { NoteReader, NoteTargetKind, notesFromAnnotations, openLink, insertLink } = await load('/src/ui/transcript/notes.js')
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
    if (row.inserted) same(`${row.name}: inserted`, insertLink(row.text, row.caret, { title: 'a [title]', href: '/s?turn=1' }).text, row.inserted)
  }

  const elsewhere = { ...fixture.elsewhere, kind: Object.values(NoteTargetKind).find((kind) => kind.wire === fixture.elsewhere.kind) }
  for (const row of fixture.viewer) {
    const saves = [], removes = []
    const items = (row.notes ?? []).map((name) => ({ ...fixture.notes[name], reader: readerOf(fixture.notes[name].reader) }))
    const notes = row.host === null ? undefined : {
      items,
      ...(row.readers ? { readers: row.readers.map((wire) => ({ reader: readerOf(wire) })) } : {}),
      ...(row.readOnly ? {} : {
        save: async (draft) => { if (row.fails) throw new Error('refused'); saves.push(plain(draft)) },
        remove: async (id) => { removes.push(id) },
        search: async (query) => (elsewhere.title.toLowerCase().includes(query.toLowerCase()) ? [elsewhere] : []),
      }),
      linkedFrom: { root: [elsewhere] },
    }
    const filters = row.filters ? { ...DEFAULT_TRANSCRIPT_FILTERS, categories: { ...DEFAULT_TRANSCRIPT_FILTERS.categories, ...row.filters } } : undefined
    const mounted = await mount(React.createElement(TranscriptViewer, { viewModel, capabilities: CAPABILITIES, notes, anchorHref: (at) => `/s?turn=${at}`, ...(filters ? { filters } : {}) }))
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
      if (step.key) { await mounted.act(async () => { keydown(window, area, step.key) }); await mounted.settle(20) }
      if (step.save) await press(all('.txn-note footer button')[0], 'save')

      if (step.toggle !== undefined) same(`${name}: toggle`, text($('.txn-notes-toggle')), step.toggle)
      if (step.buttons !== undefined) same(`${name}: turns with a control`, all('.txn-note-add').length, step.buttons)
      if (step.cards) same(`${name}: notes`, all('button.txn-note').map((card) => [text(card.querySelector('.txn-note-where')), card.querySelector('.txn-note-who').title, text(card.querySelector('.txn-note-peek'))].join(' | ')), step.cards)
      if (step.beside !== undefined) same(`${name}: the note is beside turn`, $('button.txn-note')?.closest('.txn-noterow').querySelector('[id^="turn-"]')?.id, `turn-${step.beside}`)
      if (step.covers) same(`${name}: turns marked`, all('.txn-turnrow[data-noted] [id^="turn-"]').map((node) => Number(node.id.slice(5))), step.covers)
      if (step.from) same(`${name}: linked from`, all('.txn-note-from a').map(text), step.from)
      if (step.choices) same(`${name}: choices`, all('.txn-note-readers label').map(text), step.choices)
      if (step.chosen) same(`${name}: chosen`, $('.txn-note-readers input:checked')?.value, step.chosen)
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
