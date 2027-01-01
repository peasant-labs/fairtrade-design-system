#!/usr/bin/env node
/* Mounted-source gate for what a publish shows around the popup's states: the collectives as
   checkboxes and their filter, the measured check, the step list and what its live region says,
   closing and cancelling while it runs, the finished links, and the background list (PublishJobs).
   Cases: scripts/testdata/publish-progress.yaml (+ .manifest.yaml).
   Run: pnpm test:publish-states; mutations: pnpm test:publish-states:mutations. */
import { loadFixturePair, withMountedSource, createReport, assertExactNames, click, keydown } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/publish-progress.yaml'
const MANIFEST = 'scripts/testdata/publish-progress.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { popup: 'requiredPopupNames', refused: 'requiredRefusedNames', jobs: 'requiredJobNames' })
const report = createReport('publish progress')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const text = (node) => node?.textContent.replace(/\s+/g, ' ').trim()
const nameOf = (node) => node.getAttribute('aria-label') ?? text(node)
const isEvent = (window, arg) => !!arg && typeof arg === 'object' && (arg instanceof window.Event || 'nativeEvent' in arg)

await withMountedSource(async ({ load, mount, window, React }) => {
  const ui = await load('/src/ui/index.js')
  assertExactNames([...new Set(fixture.popup.flatMap((row) => row.expect.stepStates ?? []))], ui.PUBLISH_STEP_STATES.map((state) => state.wire), 'publish progress: step states against PUBLISH_STEP_STATES')
  assertExactNames([...new Set(fixture.jobs.flatMap((row) => row.jobs.map((job) => job.state)))], ui.PUBLISH_JOB_STATES.map((state) => state.wire), 'publish progress: job states against PUBLISH_JOB_STATES')
  const recorder = (calls) => (name) => (...args) => { calls.push([name, ...args.filter((arg) => !isEvent(window, arg))]) }

  for (const row of fixture.popup) {
    const { name, expect } = row
    const calls = []
    const record = recorder(calls)
    const mounted = await mount(React.createElement(ui.PublishDialog, {
      open: true, onClose() {}, title: fixture.session, scan: fixture.scan, onPublish() {},
      autoPublish: { checked: false, onChange() {} },
      ...row.props,
      ...row.also,
      ...Object.fromEntries(row.calls.map((callback) => [callback, record(callback)])),
    }))
    const body = mounted.document.body
    const dialog = body.querySelector('[role="dialog"]')
    // a long list is folded, and opens with its filter
    if (row.type) await mounted.act(() => click(window, dialog.querySelector('.nml-more')))
    const filter = dialog.querySelector('input[type="search"]')
    if (expect.filter !== undefined) report.check(!!filter === expect.filter, `${name}: the filter must be ${expect.filter ? 'offered' : 'absent'}`)
    if (row.type) {
      await mounted.act(() => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(filter, row.type)
        filter.dispatchEvent(new window.Event('input', { bubbles: true }))
      })
    }
    if (expect.heading) report.check(text(dialog.querySelector('.dlg-head h3')) === expect.heading, `${name}: heading expected ${JSON.stringify(expect.heading)}, received ${JSON.stringify(text(dialog.querySelector('.dlg-head h3')))}`)
    const boxes = [...dialog.querySelectorAll('.pub-choice input[type="checkbox"]')]
    if (expect.choices) {
      report.check(same(boxes.map(nameOf), expect.choices), `${name}: the choices must be ${JSON.stringify(expect.choices)}, received ${JSON.stringify(boxes.map(nameOf))}`)
      const checked = boxes.filter((box) => box.checked).map(nameOf)
      report.check(same(checked, expect.checked), `${name}: the checked collectives must be ${JSON.stringify(expect.checked)}, received ${JSON.stringify(checked)}`)
    }
    if (expect.primary) report.check(text(dialog.querySelector('.dlg-foot .btn-primary')) === expect.primary, `${name}: primary expected ${JSON.stringify(expect.primary)}, received ${JSON.stringify(text(dialog.querySelector('.dlg-foot .btn-primary')))}`)
    const words = text(dialog)
    for (const line of expect.lines ?? []) report.check(words.includes(line), `${name}: the popup must read ${JSON.stringify(line)}`)
    for (const line of expect.absent ?? []) report.check(!words.includes(line), `${name}: the popup must not read ${JSON.stringify(line)}`)
    if (expect.bars) {
      const bars = [...dialog.querySelectorAll('[role="progressbar"]')].map((bar, index) => ({
        label: bar.getAttribute('aria-label'), now: bar.getAttribute('aria-valuenow'), max: bar.getAttribute('aria-valuemax'), text: bar.getAttribute('aria-valuetext'), parts: bar.children.length,
        ...(expect.bars[index]?.widths ? { widths: [...bar.querySelectorAll('.pub-track-fill')].map((fill) => fill.style.width) } : {}),
      }))
      report.check(same(bars, expect.bars), `${name}: the bars must be ${JSON.stringify(expect.bars)}, received ${JSON.stringify(bars)}`)
    }
    if (expect.stepStates) {
      const rows = [...dialog.querySelectorAll('.pub-step')]
      const states = rows.map((step) => [...step.classList].find((entry) => entry.startsWith('pub-step-')).slice('pub-step-'.length))
      report.check(same(states, expect.stepStates), `${name}: step states expected ${JSON.stringify(expect.stepStates)}, received ${JSON.stringify(states)}`)
      const marks = rows.map((step) => step.querySelector('.pub-step-mark .lucide') ? [...step.querySelector('.pub-step-mark .lucide').classList].filter((entry) => entry.startsWith('lucide-')) : [text(step.querySelector('.pub-step-mark'))])
      report.check(marks.length === expect.marks.length && marks.every((mark, index) => mark.includes(expect.marks[index])), `${name}: step marks expected ${JSON.stringify(expect.marks)}, received ${JSON.stringify(marks)}`)
    }
    if (expect.current) report.check(text(dialog.querySelector('[aria-current="step"]'))?.includes(expect.current), `${name}: the current step must be ${expect.current}`)
    if (expect.spoken) {
      const spoken = [...dialog.querySelectorAll('[role="status"]')].map(text).filter(Boolean)
      report.check(same(spoken, expect.spoken), `${name}: the live regions must say ${JSON.stringify(expect.spoken)}, received ${JSON.stringify(spoken)}`)
    }
    if (expect.busy) {
      const busy = [...dialog.querySelectorAll('.dlg-foot [aria-busy="true"]')]
      report.check(same(busy.map(text), [expect.busy]) && !busy[0].disabled, `${name}: ${expect.busy} must be busy and keep focus`)
    }
    for (const step of row.steps) {
      calls.length = 0
      if (step.key) await mounted.act(() => { keydown(window, dialog, step.key) })
      else if (step.scrim) await mounted.act(() => { body.querySelector('.dlg-overlay > .scrim').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })) })
      else {
        const control = [...dialog.querySelectorAll('button, a, input[type="checkbox"]')].find((node) => nameOf(node) === step.press)
        report.check(!!control, `${name}: a control named ${JSON.stringify(step.press)} must render`)
        if (control) await mounted.act(() => { click(window, control) })
      }
      const what = step.press ?? step.key ?? 'the scrim'
      report.check(same(calls, step.calls), `${name}: ${what} must call ${JSON.stringify(step.calls)}, received ${JSON.stringify(calls)}`)
    }
    await mounted.unmount()
  }

  for (const row of fixture.refused) {
    const parse = row.part === 'steps' ? ui.parsePublishStepState : ui.parsePublishJobState
    let message = null
    try { parse(row.state) } catch (error) { message = error instanceof TypeError ? error.message : null }
    report.check(!!message?.includes(row.state), `${row.name}: received ${JSON.stringify(message)}`)
  }

  for (const row of fixture.jobs) {
    const { name, expect } = row
    const calls = []
    const record = recorder(calls)
    const mounted = await mount(React.createElement(ui.PublishJobs, { jobs: row.jobs, onCancel: record('onCancel'), ...(row.dismiss ? { onDismiss: record('onDismiss') } : {}), note: row.note }))
    const root = mounted.container
    if (expect === null) {
      report.check(root.childElementCount === 0, `${name}: received ${root.innerHTML}`)
      await mounted.unmount()
      continue
    }
    const button = root.querySelector('.pub-jobs-button')
    report.check(text(button) === expect.button, `${name}: the button must read ${JSON.stringify(expect.button)}, received ${JSON.stringify(text(button))}`)
    report.check(!!button.querySelector(`.${expect.icon}`), `${name}: the button must lead with ${expect.icon}`)
    report.check(text(root.querySelector('[role="status"]')) === expect.button, `${name}: the live region says the button's words`)
    report.check(!root.querySelector('.pub-jobs-pop') && button.getAttribute('aria-expanded') === 'false', `${name}: the list starts closed`)
    await mounted.act(() => { click(window, button) })
    const list = root.querySelector('.pub-jobs-pop')
    report.check(button.getAttribute('aria-expanded') === 'true' && button.getAttribute('aria-controls') === list?.id, `${name}: the button opens and names its list`)
    const titles = [...list.querySelectorAll('.pub-job-title')].map(text)
    report.check(same(titles, expect.titles), `${name}: the jobs must be ${JSON.stringify(expect.titles)}, received ${JSON.stringify(titles)}`)
    report.check((text(list.querySelector('.pub-jobs-note')) ?? null) === expect.note, `${name}: the note must be ${JSON.stringify(expect.note)}`)
    report.check(list.querySelectorAll('[role="progressbar"]').length === expect.bars, `${name}: ${expect.bars} measured bars`)
    const links = [...list.querySelectorAll('a')].map(nameOf)
    report.check(same(links, expect.links), `${name}: the links must be ${JSON.stringify(expect.links)}, received ${JSON.stringify(links)}`)
    const actions = [...list.querySelectorAll('button')].map(nameOf)
    report.check(same(actions, expect.presses.map((step) => step.press)), `${name}: the list's buttons must be ${JSON.stringify(expect.presses.map((step) => step.press))}, received ${JSON.stringify(actions)}`)
    for (const step of expect.presses) {
      calls.length = 0
      const control = [...list.querySelectorAll('button')].find((node) => nameOf(node) === step.press)
      if (control) await mounted.act(() => { click(window, control) })
      report.check(same(calls, step.calls), `${name}: ${step.press} must call ${JSON.stringify(step.calls)}, received ${JSON.stringify(calls)}`)
    }
    await mounted.act(() => { keydown(window, list, 'Escape') })
    report.check(!root.querySelector('.pub-jobs-pop') && window.document.activeElement === button, `${name}: Escape must close the list and return to its button`)
    await mounted.act(() => { click(window, button) })
    await mounted.act(() => { window.document.body.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })) })
    report.check(!root.querySelector('.pub-jobs-pop'), `${name}: a press outside must close the list`)
    await mounted.unmount()
  }
})

report.finish(`${fixture.popup.length} popup rows and ${fixture.jobs.length} background lists.`)
