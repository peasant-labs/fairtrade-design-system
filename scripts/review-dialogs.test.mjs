#!/usr/bin/env node
/* Mounted-source gate for automatic publishing and for asking the person's agent: what the settings
   card, the warning, the report on home, the unshare dialog and the agent dialog say, and what
   their buttons call. The warning turns on only for the exact repository name.
   Cases: scripts/testdata/review-dialogs.yaml (+ .manifest.yaml).
   Run: pnpm test:privacy-review; mutations: pnpm test:privacy-review:mutations. */
import { loadFixturePair, withMountedSource, createReport, assertFields, click } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/review-dialogs.yaml'
const MANIFEST = 'scripts/testdata/review-dialogs.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST)
const report = createReport('review dialogs')
const CALLBACKS = ['onTurnOff', 'onTurnOn', 'onClose', 'onOpen', 'onUnshare', 'onUndo', 'onDismiss', 'onCopied', 'onCarryOn']
for (const row of fixture.cases) {
  assertFields(row, ['name', 'part', 'props', 'say', 'absent', 'do'], `review dialogs case ${row.name}`, ['icon', 'clipboard', 'bold', 'icons', 'noSwitch', 'lead'])
  for (const action of row.do) assertFields(action, [], `review dialogs case ${row.name} action`, ['press', 'type', 'pick', 'calls', 'tone', 'disabled', 'missing', 'say'])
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
    if (row.icons !== undefined) report.check(scope().querySelectorAll('dd > .lucide-users[aria-hidden="true"]').length === row.icons, `${row.name}: ${row.icons} collective icons must stand before the names`)
    if (row.lead) report.check(!!scope().querySelector(`.pub-auto .${row.lead}[aria-hidden="true"]`), `${row.name}: the line must lead with ${row.lead}`)
    if (row.noSwitch !== undefined) report.check(!scope().querySelector('[role="switch"]') === row.noSwitch, `${row.name}: the switch must ${row.noSwitch ? 'not ' : ''}be there`)
    if (row.icon) report.check(scope().querySelector('.apb-report-icon')?.classList.contains(row.icon), `${row.name}: the report must lead with ${row.icon}`)
    for (const [index, action] of row.do.entries()) {
      const at = `after ${index + 1}. ${action.press ?? action.pick ?? `typing ${action.type}`}`
      if (action.type !== undefined) {
        const field = scope().querySelector('input')
        await mounted.act(() => {
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(field, action.type)
          field.dispatchEvent(new window.Event('input', { bubbles: true }))
        })
        continue
      }
      const target = action.pick
        ? [...scope().querySelectorAll('input[type="radio"]')].find((node) => text(node.closest('label')).startsWith(action.pick))
        : [...scope().querySelectorAll('button')].find((node) => (node.getAttribute('aria-label') ?? text(node)) === action.press)
      report.check(!!target === !action.missing, `${row.name}: ${action.press ?? action.pick} must ${action.missing ? 'not be offered' : 'be offered'}`)
      if (!target) continue
      if (action.press) report.check(target.disabled === !!action.disabled, `${row.name}: ${at}, the button must be ${action.disabled ? 'disabled' : 'enabled'}`)
      if (action.tone) report.check(target.classList.contains(`btn-${action.tone}`), `${row.name}: ${at}, the button must be ${action.tone}`)
      await mounted.act(() => click(window, target))
      await mounted.settle()
      if (action.calls) report.check(JSON.stringify(calls) === JSON.stringify(action.calls), `${row.name}: ${at}, the host must have been called ${JSON.stringify(action.calls)}, received ${JSON.stringify(calls)}`)
      if (action.say) says(action.say, at)
    }
    await mounted.unmount()
  }
})
report.finish('the setting, the warning, the report, unsharing and the agent dialog')
