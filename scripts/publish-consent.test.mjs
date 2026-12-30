import { loadFixturePair, withMountedSource, createReport, click } from './mounted-parts.mjs'

const { fixture } = loadFixturePair('scripts/testdata/publish-consent.yaml', 'scripts/testdata/publish-consent.manifest.yaml')
const report = createReport('publish consent')
await withMountedSource(async ({ load, mount, React, window }) => {
  const { PublishDialog } = await load('/src/ui/Publish.jsx')
  for (const row of fixture.cases) {
    let changed
    const props = {
      open: true, onClose() {}, title: 'Recorded Session', state: 'ready',
      scan: { matches: [] }, access: row.readers ?? [{ id: 'c', name: 'Readers' }],
      ...(row.accessFailure ? { accessFailure: { line: row.accessFailure } } : {}),
      autoPublish: { checked: row.checked, description: row.description, hint: row.hint ?? undefined, settingsHref: row.settingsHref, readers: row.ruleReaders, onChange(value) { changed = value } },
    }
    const mounted = await mount(React.createElement(PublishDialog, props))
    report.check(mounted.document.body.querySelector('.pub-auto label')?.textContent.trim() === fixture.label, `${row.name}: exact switch label`)
    report.check((mounted.document.body.querySelector('.pub-auto .pub-hint')?.textContent ?? null) === row.expected, `${row.name}: exact consent must read ${JSON.stringify(row.expected)}`)
    const lines = () => [...mounted.document.body.querySelectorAll('.pub-auto-text > span')].map((line) => line.textContent)
    const link = () => mounted.document.body.querySelector('.pub-auto a')?.textContent ?? null
    const reads = (label, words) => report.check(JSON.stringify(lines()) === JSON.stringify(words), `${row.name}: ${label} must read ${JSON.stringify(words)}, got ${JSON.stringify(lines())}`)
    if (row.words) reads('the words beside the switch', row.words)
    if (row.settingsHref) report.check(link() === (row.checked ? fixture.settingsLink : null), `${row.name}: the settings link shows only while on, got ${JSON.stringify(link())}`)
    const control = mounted.document.body.querySelector('.pub-auto [role="switch"]')
    report.check(mounted.document.body.querySelector('.pub-auto label')?.htmlFor === control?.id, `${row.name}: the title names the switch`)
    await mounted.act(() => click(window, control))
    report.check(changed === !row.checked, `${row.name}: the switch calls the host with the next state`)
    await mounted.rerender(React.createElement(PublishDialog, { ...props, autoPublish: { ...props.autoPublish, checked: true } }))
    if (row.wordsOn) reads('the words once it is on', row.wordsOn)
    if (row.settingsHref) report.check(link() === fixture.settingsLink, `${row.name}: on, the settings link shows`)
    if (!row.wordsOn) report.check(mounted.document.body.querySelector('.pub-auto .pub-hint')?.textContent === (row.checked ? row.expected : fixture.checkedSentence), `${row.name}: checking visibly renders canonical consent`)
    await mounted.unmount()
  }
})
report.finish('exact default and host-supplied consent states')
