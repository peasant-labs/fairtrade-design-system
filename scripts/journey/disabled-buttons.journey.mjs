/* Journey: disabled buttons on the built demo and the publish dialog, both themes.
 *
 * Reads scripts/testdata/disabled-buttons.yaml (+ .manifest.yaml). A disabled button is built from
 * tokens, never a faded copy of its variant, so for every row the button as rendered:
 *   - draws at opacity 1 (itself and every ancestor) and takes no pointer events;
 *   - paints the row's fill, label and edge tokens, and never an amber fill;
 *   - keeps its label readable against the fill it sits on;
 *   - paints its glyphs with the row's glyph token, when the row names one;
 *   - keeps a busy ring readable, when it carries one;
 *   - differs from the same variant enabled on the same page, when the row names that twin.
 * The served assets must be the bytes in dist/, so the measurement is of this build and not of a
 * stale server. Named CSS mutations (the opacity-only rule this gate replaced among them) prove it
 * fails for the intended reason.
 *
 * DISABLED_BUTTONS_CAPTURE_DIR=<dir> also writes each page's region at 1440 and 390 in the
 * project's theme, the measured numbers and the asset provenance, for a pull request's evidence.
 */
import { test, expect } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { ROOT, loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { PROJECT_THEMES } from './theme-rows.mjs'

const FIXTURE = 'scripts/testdata/disabled-buttons.yaml'
const MANIFEST = 'scripts/testdata/disabled-buttons.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.pages.map((p) => p.name), manifest.requiredPageNames, `${FIXTURE} pages`)
assertExactNames(spec.rows.map((r) => r.name), manifest.requiredRowNames, `${FIXTURE} rows`)
assertExactNames(spec.mutations.map((m) => m.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)
for (const item of [...spec.rows, ...spec.mutations]) {
  if (!spec.pages.some((p) => p.name === item.page)) throw new Error(`${FIXTURE}: ${item.name} names an unknown page ${JSON.stringify(item.page)}`)
}

const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`
const CAPTURE = process.env.DISABLED_BUTTONS_CAPTURE_DIR
const CAPTURE_VIEWPORTS = [{ name: '1440', width: 1440, height: 900 }, { name: '390', width: 390, height: 844 }]

/** In the page: every row's disabled button as rendered, with the colours a reader sees. */
const measureRows = ({ rows, within, amberTokens }) => {
  const parse = (value) => {
    const m = value.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/)
    if (!m) throw new Error(`unparsed colour ${value}`)
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])]
  }
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1)
  const lum = ([r, g, b]) => {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const ratio = (a, b) => { const [x, y] = [lum(a) + 0.05, lum(b) + 0.05]; return Math.round((Math.max(x, y) / Math.min(x, y)) * 100) / 100 }
  const same = (a, b) => a[3] === 0 && b[3] === 0 ? true : a.every((v, i) => Math.abs(v - b[i]) <= (i === 3 ? 0.01 : 1))
  const scope = document.querySelector(within)
  if (!scope) return { error: `${within} is not mounted` }
  // a token as this element's cascade resolves it, read through a probe beside it
  const token = (host, name) => {
    if (name === 'transparent') return [0, 0, 0, 0]
    const probe = document.createElement('span')
    probe.style.color = `var(${name})`
    host.parentElement.appendChild(probe)
    const value = parse(getComputedStyle(probe).color)
    probe.remove()
    return value
  }
  // what sits behind an element: its ancestors' fills composited down from the first opaque one
  const ground = (el) => {
    const fills = []
    for (let node = el.parentElement; node; node = node.parentElement) {
      const fill = parse(getComputedStyle(node).backgroundColor)
      if (fill[3] > 0) fills.push(fill)
      if (fill[3] === 1) break
    }
    let paint = fills.length && fills[fills.length - 1][3] === 1 ? fills.pop() : token(el, '--canvas')
    while (fills.length) paint = over(fills.pop(), paint)
    return paint
  }
  const read = (el) => {
    const style = getComputedStyle(el)
    let opacity = 1
    for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity)
    const behind = ground(el)
    const fill = parse(style.backgroundColor)
    const label = parse(style.color)
    const edge = parse(style.borderTopColor)
    // the element draws as a layer, then that layer is laid over the ground at its opacity
    const drawn = (paint) => over([...paint.slice(0, 3), opacity], behind)
    const base = fill[3] > 0 ? over(fill, behind) : behind
    const shownFill = fill[3] > 0 ? drawn(base) : behind
    // a colour painted inside the button (its label, a busy ring's arc) as the reader sees it
    const shown = (paint) => drawn(over(paint, base))
    const shownEdge = parseFloat(style.borderTopWidth) > 0 && edge[3] > 0 ? drawn(over(edge, behind)) : null
    return { style, opacity: Math.round(opacity * 100) / 100, behind, fill, label, edge, shown, shownFill, shownLabel: shown(label), shownEdge }
  }
  const pick = (selector, text) => [...scope.querySelectorAll(selector)]
    .filter((el) => el.getClientRects().length && (text === undefined || el.textContent.trim() === text))
  const hex = (c) => c[3] === 0 ? 'transparent' : '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  return { rows: rows.map((row) => {
    const found = pick(row.selector, row.text)
    if (found.length !== 1) return { name: row.name, error: `${row.selector}${row.text === undefined ? '' : ` "${row.text}"`} matched ${found.length} visible buttons, expected 1` }
    const el = found[0]
    const m = read(el)
    const out = {
      name: row.name,
      opacity: m.opacity,
      pointerEvents: m.style.pointerEvents,
      fill: hex(m.fill), label: hex(m.label), edge: hex(m.edge),
      fillOk: same(m.fill, token(el, row.fill)),
      labelOk: same(m.label, token(el, row.ink)),
      edgeOk: same(m.edge, token(el, row.edge)),
      amber: amberTokens.filter((name) => m.fill[3] > 0 && same(m.fill, token(el, name))),
      labelContrast: ratio(m.shownLabel, m.shownFill),
      edgeContrast: m.shownEdge ? ratio(m.shownEdge, m.behind) : null,
      fillContrast: ratio(m.shownFill, m.behind),
    }
    if (row.glyph) {
      const expected = token(el, row.glyph)
      const glyphs = [...el.querySelectorAll('.lucide, svg.brand')]
      out.glyphs = glyphs.map((g) => hex(parse(getComputedStyle(g).color)))
      out.glyphOk = glyphs.length > 0 && glyphs.every((g) => same(parse(getComputedStyle(g).color), expected))
      out.glyphContrast = glyphs.length ? ratio(m.shown(parse(getComputedStyle(glyphs[0]).color)), m.shownFill) : null
    }
    if (row.ring) {
      const ring = el.querySelector(row.ring)
      out.ringContrast = ring ? ratio(m.shown(parse(getComputedStyle(ring).borderTopColor)), m.shownFill) : null
    }
    if (row.enabled) {
      const twins = pick(row.enabled, row.text)
      if (twins.length !== 1) out.twinError = `${row.enabled} "${row.text}" matched ${twins.length} visible buttons, expected 1`
      else {
        const t = read(twins[0])
        const edgeOf = (r) => r.shownEdge ?? r.behind
        out.sameAsTwin = same(t.shownFill, m.shownFill) && same(t.shownLabel, m.shownLabel) && same(edgeOf(t), edgeOf(m))
      }
    }
    return out
  }) }
}

/** The breaches in one page's measurements. */
const failuresFor = (measured, rows) => {
  if (measured.error) return [measured.error]
  const failures = []
  for (const m of measured.rows) {
    const row = rows.find((r) => r.name === m.name)
    if (m.error) { failures.push(`${m.name}: ${m.error}`); continue }
    if (m.opacity !== 1) failures.push(`${m.name}: is faded to opacity ${m.opacity}`)
    if (m.pointerEvents !== spec.pointerEvents) failures.push(`${m.name}: pointer-events is ${m.pointerEvents}, expected ${spec.pointerEvents}`)
    if (m.amber.length) failures.push(`${m.name}: keeps the amber fill (${m.amber.join(', ')})`)
    if (!m.fillOk) failures.push(`${m.name}: fill is ${m.fill}, expected ${row.fill}`)
    if (!m.labelOk) failures.push(`${m.name}: label is ${m.label}, expected ${row.ink}`)
    if (!m.edgeOk) failures.push(`${m.name}: edge is ${m.edge}, expected ${row.edge}`)
    if (m.labelContrast < spec.labelFloor) failures.push(`${m.name}: label contrast ${m.labelContrast}:1 is under the ${spec.labelFloor}:1 floor`)
    if (row.glyph && !m.glyphOk) failures.push(`${m.name}: glyph is ${(m.glyphs || []).join(', ') || 'missing'}, expected ${row.glyph}`)
    if (row.ring && !(m.ringContrast >= spec.ringFloor)) failures.push(`${m.name}: busy ring arc contrast ${m.ringContrast}:1 is under the ${spec.ringFloor}:1 floor`)
    if (m.twinError) failures.push(`${m.name}: ${m.twinError}`)
    if (m.sameAsTwin) failures.push(`${m.name}: looks the same as its enabled twin`)
  }
  return failures
}

const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

/** Open one page in the project's theme and prove the server serves this build's bytes. */
const open = async (page, info, target, viewport) => {
  const theme = PROJECT_THEMES.find((name) => name === info.project.name)
  expect(theme, `unknown journey project ${info.project.name}`).toBeTruthy()
  if (viewport) await page.setViewportSize({ width: viewport.width, height: viewport.height })
  await page.goto(`${origin}/${target.path}&theme=${theme}#${target.hash}`, { waitUntil: 'networkidle' })
  await expect(page.locator(target.within).first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(settle)
  expect(await page.locator('html').getAttribute('data-theme') || 'dark').toBe(theme)
  const assets = await page.locator('link[rel="stylesheet"][href^="/assets/"], script[type="module"][src^="/assets/"]').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('href') || el.getAttribute('src')))
  expect(assets.some((asset) => asset.endsWith('.css')), 'the page must load a built stylesheet').toBe(true)
  const provenance = []
  for (const asset of assets) {
    const bytes = await (await page.request.get(new URL(asset, origin).href)).body()
    expect(bytes.equals(readFileSync(join(ROOT, 'dist', asset.replace(/^\//, ''))))).toBe(true)
    provenance.push({ asset, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  return { theme, provenance }
}

const slug = (name) => name.replace(/[^a-z0-9]+/g, '-')

for (const target of spec.pages) {
  test(`disabled buttons ${target.name}`, async ({ page }, info) => {
    const rows = spec.rows.filter((row) => row.page === target.name)
    const { theme, provenance } = await open(page, info, target)
    const measured = await page.evaluate(measureRows, { rows, within: target.within, amberTokens: spec.amberTokens })
    await info.attach(`${slug(target.name)}-disabled-buttons`, { body: JSON.stringify(measured, null, 2), contentType: 'application/json' })
    const failures = failuresFor(measured, rows)
    expect(failures, failures.join('\n')).toEqual([])
    if (!CAPTURE) return
    mkdirSync(CAPTURE, { recursive: true })
    writeFileSync(join(CAPTURE, `${slug(target.name)}-${theme}-measured.json`), JSON.stringify({ head: process.env.CAPTURE_HEAD, origin, theme, provenance, rows: measured.rows }, null, 2))
    for (const viewport of CAPTURE_VIEWPORTS) {
      await open(page, info, target, viewport)
      const region = page.locator(target.capture).first()
      await region.scrollIntoViewIfNeeded()
      await region.screenshot({ path: join(CAPTURE, `${slug(target.name)}-${theme}-${viewport.name}.png`) })
    }
  })
}

/* Each named mutation breaks the disabled state in the page and must make the gate report the
   breach it names, so the gate is proven to fail for the intended reason. */
test('disabled buttons mutations', async ({ page }, info) => {
  let opened
  for (const mutation of spec.mutations) {
    const target = spec.pages.find((p) => p.name === mutation.page)
    const rows = spec.rows.filter((row) => row.page === target.name)
    if (opened !== target) {
      await open(page, info, target)
      opened = target
    }
    const style = await page.addStyleTag({ content: mutation.css })
    await page.evaluate(settle)
    const failures = failuresFor(await page.evaluate(measureRows, { rows, within: target.within, amberTokens: spec.amberTokens }), rows)
    await style.evaluate((node) => node.remove())
    await page.evaluate(settle)
    expect(failures.some((line) => line.includes(mutation.expect)), `${mutation.name}: the gate must report "${mutation.expect}", received:\n${failures.slice(0, 6).join('\n')}`).toBe(true)
  }
})
