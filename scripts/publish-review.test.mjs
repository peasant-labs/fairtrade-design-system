#!/usr/bin/env node
/* Mounted-source gate for the publish popup with a privacy review: every state's words, buttons,
   the one amber button, and what each press calls. A review that blocks, or that the popup cannot
   read, keeps publishing off.
   Cases: scripts/testdata/publish-review.yaml (+ .manifest.yaml).
   Run: pnpm test:privacy-review; mutations: pnpm test:privacy-review:mutations. */
import { loadFixturePair, withMountedSource, createReport, assertFields, click } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/publish-review.yaml'
const MANIFEST = 'scripts/testdata/publish-review.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { popup: 'requiredPopupNames', folds: 'requiredFoldNames' })
const report = createReport('publish review')
for (const row of fixture.popup) assertFields(row, ['name', 'state', 'review', 'lines', 'absent', 'buttons', 'primary', 'presses'], `publish review row ${row.name}`, ['mode', 'agent', 'scan', 'collectives', 'harvest', 'missing', 'icon'])
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim()

await withMountedSource(async ({ load, mount, window, React }) => {
  const { PublishDialog } = await load('/src/ui/Publish.jsx')
  for (const row of fixture.popup) {
    for (const press of [null, ...row.presses]) {
      const calls = []
      const record = (name) => () => calls.push([name])
      const mounted = await mount(React.createElement(PublishDialog, {
        open: true, title: fixture.title, state: row.state, mode: row.mode, scan: row.scan,
        review: { ...row.review, ...(row.harvest ? { onHarvest: record('onHarvest') } : {}), agent: { ...fixture.agent, ...row.agent, onSelect: record('onAgent') }, onShowRedacted: record('onShowRedacted'), onReview: record('onReview'), onChange: record('onChange'), onReviewImages: record('onReviewImages'), onReviewFiles: record('onReviewFiles') },
        collectives: row.collectives ?? fixture.collectives, noticeHref: fixture.notice,
        onToggleCollective: record('onToggleCollective'), onRescan: record('onRescan'), onClose: record('onClose'), onPublish: record('onPublish'),
      }))
      const dialog = mounted.document.querySelector('[role="dialog"]')
      const words = text(dialog)
      const button = (name) => [...dialog.querySelectorAll('button')].find((node) => (node.getAttribute('aria-label') ?? text(node)) === name)
      if (press) {
        const target = button(press.press)
        report.check(!!target, `${row.name}: the popup must have the button ${JSON.stringify(press.press)}`)
        if (target) await mounted.act(() => click(window, target))
        report.check(JSON.stringify(calls) === JSON.stringify(press.calls), `${row.name}: ${press.press} must call ${JSON.stringify(press.calls)}, received ${JSON.stringify(calls)}`)
        for (const line of press.say ?? []) report.check(text(dialog).includes(line), `${row.name}: after ${press.press}, the popup must say ${JSON.stringify(line)}`)
      } else {
        for (const line of row.lines) report.check(words.includes(line), `${row.name}: the popup must say ${JSON.stringify(line)}`)
        for (const line of row.absent) report.check(!words.includes(line), `${row.name}: the popup must not say ${JSON.stringify(line)}`)
        for (const [name, state] of Object.entries(row.buttons)) {
          const node = button(name)
          report.check(!!node && node.disabled === (state === 'disabled'), `${row.name}: the button ${JSON.stringify(name)} must be ${state}`)
        }
        if (row.icon) report.check(!!dialog.querySelector(`.pub-row > .${row.icon}[aria-hidden="true"]`), `${row.name}: the line must have the icon ${row.icon}`)
        for (const name of row.missing ?? []) report.check(!button(name), `${row.name}: the button ${JSON.stringify(name)} must not be offered`)
        const amber = [...dialog.querySelectorAll('.dlg-foot .btn-primary')].map(text)
        report.check(JSON.stringify(amber) === JSON.stringify([row.primary]), `${row.name}: the one amber button must be ${JSON.stringify(row.primary)}, received ${JSON.stringify(amber)}`)
      }
      await mounted.unmount()
    }
  }
  // the list of who can read it: a ticked collective is never behind the button
  for (const row of fixture.folds) {
    assertFields(row, ['name', 'collectives', 'ticked', 'steps'], `publish review fold ${row.name}`)
    function Popup() {
      const [collectives, setCollectives] = React.useState(row.collectives.map((item) => ({ ...item, checked: row.ticked.includes(item.id) })))
      return React.createElement(PublishDialog, { open: true, title: fixture.title, state: 'ready', collectives, onToggleCollective: (id, checked) => setCollectives((items) => items.map((item) => (item.id === id ? { ...item, checked } : item))), onClose() {}, onPublish() {} })
    }
    const mounted = await mount(React.createElement(Popup))
    const list = () => mounted.document.querySelector('.pub-choices')
    const more = () => text(mounted.document.querySelector('.pub-more-choices .nml-more')) ?? null
    for (const step of row.steps) {
      assertFields(step, [], `publish review fold ${row.name} step`, ['press', 'tick', 'names', 'button'])
      const at = step.press ?? step.tick ?? 'it opens'
      if (step.press) {
        report.check(more() === step.press, `${row.name}: the button must be ${JSON.stringify(step.press)}, received ${JSON.stringify(more())}`)
        await mounted.act(() => click(window, mounted.document.querySelector('.pub-more-choices .nml-more')))
      }
      if (step.tick) await mounted.act(() => click(window, [...list().querySelectorAll('input')].find((node) => node.getAttribute('aria-label') === step.tick)))
      const names = [...list().querySelectorAll('.pub-access-name')].map(text)
      if (step.names) report.check(JSON.stringify(names) === JSON.stringify(step.names), `${row.name}: after ${at}, the list must show ${step.names.join(', ')}, received ${names.join(', ')}`)
      if ('button' in step) report.check(more() === step.button, `${row.name}: after ${at}, the button must be ${JSON.stringify(step.button)}, received ${JSON.stringify(more())}`)
      const ticked = [...list().querySelectorAll('input')].filter((node) => node.checked).length
      const label = text(mounted.document.querySelector('.dlg-foot .btn-primary'))
      report.check(label === (ticked ? `publish to ${ticked} ${ticked === 1 ? 'collective' : 'collectives'}` : 'publish'), `${row.name}: after ${at}, every ticked collective must be in the list, received ${ticked} and "${label}"`)
    }
    await mounted.unmount()
  }
})
report.finish('every state of the popup with a review, and what its buttons call')
