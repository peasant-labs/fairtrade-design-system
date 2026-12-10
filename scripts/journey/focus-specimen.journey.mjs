/* Journey: the controls specimen's focus examples on the built demo, in each fixture theme.
 *
 * Reads scripts/testdata/focus-specimen.yaml (+ .manifest.yaml), whose header lists what each row
 * must hold. Each forced example ([data-focus-visible]) must paint exactly what the same control
 * paints when it really has keyboard focus, so a change to the real focus style changes the
 * specimen too. Every forced example on the page must have a row, so none goes unmeasured, and
 * none may be a Tab stop: it is a picture of focus, and Tab would land on a ring that is always
 * drawn. Named mutations, the colours the specimen used to fake among them, prove it fails for
 * the intended reason.
 *
 * FOCUS_SPECIMEN_CAPTURE_DIR=<dir> also writes the states specimen at 1440 and 390 and the
 * measured values, for a pull request's evidence.
 */
import { test, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { PROJECT_THEMES, assertThemeRows, rowRunsInProject } from './theme-rows.mjs'
import { assertServedBuild } from './served-build.mjs'

const FIXTURE = 'scripts/testdata/focus-specimen.yaml'
const MANIFEST = 'scripts/testdata/focus-specimen.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.themes.map((t) => t.name), manifest.requiredThemeNames, `${FIXTURE} themes`)
assertThemeRows(spec.themes)
assertExactNames(spec.themes.map((t) => t.theme), [...PROJECT_THEMES], `${FIXTURE} theme values`)
assertExactNames(spec.rows.map((r) => r.name), manifest.requiredRowNames, `${FIXTURE} rows`)
assertExactNames(spec.properties, manifest.requiredProperties, `${FIXTURE} properties`)
assertExactNames(spec.mutations.map((m) => m.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)
// a misspelt key would switch its narrowing off, so a row carries only these
const ROW_KEYS = ['name', 'forced', 'twin', 'twinText']
for (const row of spec.rows) {
  const unknown = Object.keys(row).filter((key) => !ROW_KEYS.includes(key))
  if (unknown.length) throw new Error(`${FIXTURE}: ${row.name} carries unknown keys ${unknown.join(', ')}`)
}
// a failure is led by its row's name, or by PAGE for a breach of the page's forced examples; a
// mutation's expect names one of them, then the breach, so it cannot match any failure, and the
// mutation makes exactly one change
const PAGE = 'page'
const MUTATION_CHANGES = ['css', 'attribute']
for (const mutation of spec.mutations) {
  const scope = [...spec.rows.map((r) => r.name), PAGE].find((name) => mutation.expect.startsWith(`${name}: `))
  if (!scope || mutation.expect.length <= scope.length + 2) throw new Error(`${FIXTURE}: ${mutation.name} must expect "<a row or ${PAGE}>: <breach>"`)
  const unknown = Object.keys(mutation).filter((key) => !['name', 'expect', ...MUTATION_CHANGES].includes(key))
  const changes = MUTATION_CHANGES.filter((key) => key in mutation)
  if (unknown.length || changes.length !== 1) throw new Error(`${FIXTURE}: ${mutation.name} must carry one of ${MUTATION_CHANGES.join(', ')} and no other keys`)
}

const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`
const CAPTURE = process.env.FOCUS_SPECIMEN_CAPTURE_DIR
const CAPTURE_VIEWPORTS = [{ name: '1440', width: 1440, height: 900 }, { name: '390', width: 390, height: 844 }]
const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

/** The one visible control a selector names inside the page, narrowed by its text. */
const control = (page, selector, text) => {
  const found = page.locator(spec.page.within).locator(selector).filter({ visible: true })
  return text === undefined ? found : found.filter({ hasText: new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) })
}

/** Focus the twin, then read both controls as they paint. */
async function measure(page, row) {
  const twin = control(page, row.twin, row.twinText)
  const forced = control(page, row.forced)
  await expect(twin, `${row.name}: the twin must match one visible control`).toHaveCount(1)
  await expect(forced, `${row.name}: the forced example must match one visible control`).toHaveCount(1)
  await twin.focus()
  await page.evaluate(settle)
  const read = (el, properties) => {
    const style = getComputedStyle(el)
    return { focusVisible: el.matches(':focus-visible'), focused: el.matches(':focus'), values: Object.fromEntries(properties.map((p) => [p, style.getPropertyValue(p)])) }
  }
  const measured = { name: row.name, twin: await twin.evaluate(read, spec.properties), forced: await forced.evaluate(read, spec.properties) }
  await twin.blur()
  return measured
}

/** What the measured controls break, one line per breach, each led by the row's name. */
function failuresFor(m) {
  const failures = []
  const fail = (text) => failures.push(`${m.name}: ${text}`)
  if (!m.twin.focusVisible) fail('the focused control does not match :focus-visible')
  if (m.twin.values['outline-style'] === spec.noRing) fail('the focused control draws no ring')
  if (m.forced.focused) fail('the forced example holds focus, so it does not show the forced state')
  for (const property of spec.properties) {
    if (m.forced.values[property] !== m.twin.values[property]) fail(`${property} ${m.forced.values[property]}, the focused control ${m.twin.values[property]}`)
  }
  return failures
}

const measureAll = async (page) => {
  const measured = []
  for (const row of spec.rows) measured.push(await measure(page, row))
  return measured
}

/** What the page's forced examples break: each must be a row's forced example and no Tab stop. */
async function pageFailures(page) {
  const rowed = []
  for (const row of spec.rows) rowed.push(await control(page, row.forced).elementHandle())
  const forced = await page.locator(spec.page.forced).evaluateAll((els, rowed) => els.map((el) => ({
    example: `${el.localName}.${[...el.classList].join('.')} "${(el.value || el.textContent).trim()}"`,
    rowed: rowed.includes(el),
    tabStop: el.tabIndex >= 0,
  })), rowed)
  return forced.flatMap((f) => [
    ...(f.rowed ? [] : [`${PAGE}: a forced example has no row, so nothing measures it (${f.example})`]),
    ...(f.tabStop ? [`${PAGE}: a forced example is a Tab stop, so Tab lands on a ring that is always drawn (${f.example})`] : []),
  ])
}

/** Every breach on the page: each row's, then the page's forced examples'. */
const gateFailures = async (page) => [...(await measureAll(page)).flatMap(failuresFor), ...await pageFailures(page)]

/** Apply a mutation; returns what undoes it. An `attribute` mutation sets `value` on every
    element `selector` matches, or removes the attribute when it names no value, and the undo
    restores those same elements. */
async function mutate(page, mutation) {
  if ('css' in mutation) {
    const style = await page.addStyleTag({ content: mutation.css })
    return () => style.evaluate((node) => node.remove())
  }
  const { selector, name, value = null } = mutation.attribute
  const elements = await page.locator(selector).elementHandles()
  expect(elements, `${mutation.name}: ${selector} matches nothing`).not.toHaveLength(0)
  const changed = await page.evaluateHandle(([els, attribute, next]) => els.map((el) => {
    const previous = el.getAttribute(attribute)
    if (next === null) el.removeAttribute(attribute)
    else el.setAttribute(attribute, next)
    return { el, previous }
  }), [elements, name, value])
  return () => changed.evaluate((list, attribute) => list.forEach(({ el, previous }) => {
    if (previous === null) el.removeAttribute(attribute)
    else el.setAttribute(attribute, previous)
  }), name)
}

async function open(page, run, viewport) {
  if (viewport) await page.setViewportSize({ width: viewport.width, height: viewport.height })
  await page.goto(`${origin}/${spec.page.path}&theme=${run.theme}#${spec.page.hash}`, { waitUntil: 'networkidle' })
  await expect(page.locator(spec.page.within)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(settle)
  expect(await page.locator('html').getAttribute('data-theme') || 'dark').toBe(run.theme)
  return assertServedBuild(page)
}

for (const run of spec.themes) {
  test(`focus specimen ${run.name}`, async ({ page }, info) => {
    test.skip(!rowRunsInProject(run, info.project.name), 'fixture theme runs in its matching project')
    const provenance = await open(page, run)
    const measured = await measureAll(page)
    await info.attach('focus-specimen', { body: JSON.stringify(measured, null, 2), contentType: 'application/json' })
    const failures = [...measured.flatMap(failuresFor), ...await pageFailures(page)]
    expect(failures, failures.join('\n')).toEqual([])
    if (!CAPTURE) return
    mkdirSync(CAPTURE, { recursive: true })
    writeFileSync(join(CAPTURE, `focus-specimen-${run.theme}-measured.json`), JSON.stringify({ head: process.env.CAPTURE_HEAD, theme: run.theme, provenance, measured }, null, 2))
    for (const viewport of CAPTURE_VIEWPORTS) {
      await open(page, run, viewport)
      const region = page.locator(spec.page.capture).first()
      await region.scrollIntoViewIfNeeded()
      await region.screenshot({ path: join(CAPTURE, `focus-specimen-${run.theme}-${viewport.name}.png`) })
    }
  })

  /* Each named mutation breaks the focus examples on a page that measures clean and must make the
     gate report the breach it names; once the last one is undone the page must measure clean. */
  test(`focus specimen mutations ${run.name}`, async ({ page }, info) => {
    test.skip(!rowRunsInProject(run, info.project.name), 'fixture theme runs in its matching project')
    await open(page, run)
    for (const mutation of spec.mutations) {
      const clean = await gateFailures(page)
      expect(clean, `${mutation.name}: the page must measure clean first:\n${clean.join('\n')}`).toEqual([])
      const undo = await mutate(page, mutation)
      await page.evaluate(settle)
      const failures = await gateFailures(page)
      await undo()
      await page.evaluate(settle)
      expect(failures.some((line) => line.startsWith(mutation.expect)), `${mutation.name}: the gate must report "${mutation.expect}", received:\n${failures.slice(0, 8).join('\n')}`).toBe(true)
    }
    const after = await gateFailures(page)
    expect(after, `the page must measure clean once the last mutation is undone:\n${after.join('\n')}`).toEqual([])
  })
}
