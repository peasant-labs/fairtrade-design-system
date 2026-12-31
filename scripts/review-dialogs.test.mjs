#!/usr/bin/env node
/* Mounted-source gate for the dialogs around a privacy review: what the agent dialog says, copies
   and calls.
   Cases: scripts/testdata/review-dialogs.yaml (+ .manifest.yaml).
   Run: pnpm test:privacy-review; mutations: pnpm test:privacy-review:mutations. */
import { loadFixturePair, withMountedSource, createReport, assertFields, click } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/review-dialogs.yaml'
const MANIFEST = 'scripts/testdata/review-dialogs.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST)
const report = createReport('review dialogs')
const CALLBACKS = ['onClose', 'onCopied', 'onCarryOn']
for (const row of fixture.cases) {
  assertFields(row, ['name', 'part', 'props', 'say', 'absent', 'do'], `review dialogs case ${row.name}`, ['clipboard', 'bold'])
  for (const action of row.do) assertFields(action, [], `review dialogs case ${row.name} action`, ['press', 'calls', 'say'])
}
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim()

await withMountedSource(async ({ load, mount, window, React }) => {
  const ui = await load('/src/ui/index.js')
  for (const row of fixture.cases) {
    const calls = []
    const isEvent = (arg) => !!arg && typeof arg === 'object'
    const callbacks = Object.fromEntries(CALLBACKS.map((name) => [name, (...args) => { calls.push([name, ...args.filter((arg) => !isEvent(arg))]) }]))
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (words) => { if (row.clipboard) throw new Error(row.clipboard); calls.push(['clipboard', words]) } } })
    const mounted = await mount(React.createElement(ui[row.part], { ...callbacks, ...row.props }))
    const scope = () => mounted.document.querySelector('[role="dialog"]') ?? mounted.container
    const says = (lines, at) => { for (const line of lines) report.check(text(scope()).includes(line), `${row.name}: ${at}, it must say ${JSON.stringify(line)}`) }
    says(row.say, 'when it opens')
    if (row.bold) report.check(text(scope().querySelector('b')) === row.bold, `${row.name}: ${row.bold} must be bold`)
    for (const line of row.absent) report.check(!text(scope()).includes(line), `${row.name}: it must not say ${JSON.stringify(line)}`)
    for (const [index, action] of row.do.entries()) {
      const at = `after ${index + 1}. ${action.press}`
      const target = [...scope().querySelectorAll('button')].find((node) => (node.getAttribute('aria-label') ?? text(node)) === action.press)
      report.check(!!target, `${row.name}: ${action.press} must be offered`)
      if (!target) continue
      await mounted.act(() => click(window, target))
      await mounted.settle()
      if (action.calls) report.check(JSON.stringify(calls) === JSON.stringify(action.calls), `${row.name}: ${at}, the host must have been called ${JSON.stringify(action.calls)}, received ${JSON.stringify(calls)}`)
      if (action.say) says(action.say, at)
    }
    await mounted.unmount()
  }
})
report.finish('what the agent dialog says, copies and calls')
