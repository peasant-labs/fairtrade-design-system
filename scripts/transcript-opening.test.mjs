#!/usr/bin/env node
/* The line above the first turn that says where turn #1 went, mounted through the real viewer from a
   served payload, and the filter that brings the hidden messages back.
   Cases: scripts/testdata/transcript-opening.yaml (+ .manifest.yaml).
   Run: pnpm test:transcript-opening; mutations: pnpm test:transcript-opening:mutations. */
import { loadFixturePair, withMountedSource, createReport, click } from './mounted-parts.mjs'
import { transcriptPayload } from '../src/mockups/inuse/session-rows.js'

const CASES = 'scripts/testdata/transcript-opening.yaml'
const REQUIRED = 'scripts/testdata/transcript-opening.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { opening: 'requiredOpeningNames' })
const report = createReport('transcript opening')
const CAPABILITIES = { canLabel: false, canContribute: false, canEdit: false, canExport: false, canChangeVisibility: false }
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? null
const same = (label, actual, expected) => report.check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)

await withMountedSource(async ({ load, mount, window, React }) => {
  const { default: TranscriptViewer } = await load('/src/ui/transcript/TranscriptViewer.jsx')
  const { adaptTranscript } = await load('/src/ui/transcript/adapter.js')

  for (const row of fixture.opening) {
    const payload = transcriptPayload([...row.messages, { user: 'add a dry run' }, { assistant: 'the scheduler prints its plan now' }])
    payload.turns = payload.turns.map((turn, index) => (row.messages[index]?.kind ? { ...turn, controlKind: row.messages[index].kind } : turn))
    const adapted = adaptTranscript(payload)
    // the app lays the stored title over the adapted session
    const viewModel = { ...adapted, session: { ...adapted.session, title: fixture.title } }
    const mounted = await mount(React.createElement(TranscriptViewer, { viewModel, capabilities: CAPABILITIES }))
    const page = mounted.container
    const messages = () => row.messages.filter((_, index) => page.querySelector(`#turn-${index}`)).length
    same(`${row.name}: the title at the top`, text(page.querySelector('.txn-title')), fixture.title)
    same(`${row.name}: the line above the first turn`, text(page.querySelector('.txn-opening')), row.line)
    same(`${row.name}: system messages before the filter`, messages(), 0)

    const open = page.querySelector('[aria-label="expand filters"]')
    if (open) await mounted.act(() => click(window, open))
    const system = [...page.querySelectorAll('[role="checkbox"], input[type="checkbox"], label')].find((node) => text(node)?.startsWith('system') || text(node.closest('label'))?.startsWith('system'))
    report.check(system, `${row.name}: the filters offer system messages`)
    if (system) await mounted.act(() => click(window, system))
    same(`${row.name}: system messages the filter shows`, messages(), row.messages.length)
    same(`${row.name}: the line once they are shown`, text(page.querySelector('.txn-opening')), null)
    await mounted.unmount()
  }
})
report.finish('where turn #1 went, and the filter that shows it')
