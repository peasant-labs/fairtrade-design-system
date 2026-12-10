/* Journey: disabled buttons on the built demo (controls, states, the publish, consent and tour
 * dialogs) and, for states the demo does not mount, the built Storybook, in each fixture theme.
 *
 * Reads scripts/testdata/disabled-buttons.yaml (+ .manifest.yaml), whose header lists what each
 * row's button must hold as rendered. The served assets must be the bytes in dist/ (or
 * storybook-static/), so the measurement is of this build and not of a stale server. Named CSS
 * mutations (the opacity-only rules this gate replaced among them) prove it fails for the intended
 * reason.
 *
 * DISABLED_BUTTONS_CAPTURE_DIR=<dir> also writes each page's region at 1440 and 390, the measured
 * numbers and the asset provenance, for a pull request's evidence.
 */
import { test, expect } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { ROOT, loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { PROJECT_THEMES, assertThemeRows, rowRunsInProject } from './theme-rows.mjs'

const FIXTURE = 'scripts/testdata/disabled-buttons.yaml'
const MANIFEST = 'scripts/testdata/disabled-buttons.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.themes.map((t) => t.name), manifest.requiredThemeNames, `${FIXTURE} themes`)
assertThemeRows(spec.themes)
assertExactNames(spec.themes.map((t) => t.theme), [...PROJECT_THEMES], `${FIXTURE} theme values`)
assertExactNames(spec.pages.map((p) => p.name), manifest.requiredPageNames, `${FIXTURE} pages`)
assertExactNames(spec.rows.map((r) => r.name), manifest.requiredRowNames, `${FIXTURE} rows`)
assertExactNames(spec.mutations.map((m) => m.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)
// a misspelt key would switch its check off, so a row carries only these
const ROW_KEYS = ['name', 'page', 'selector', 'text', 'variant', 'enabled', 'ring']
for (const row of spec.rows) {
  const unknown = Object.keys(row).filter((key) => !ROW_KEYS.includes(key))
  if (unknown.length) throw new Error(`${FIXTURE}: ${row.name} carries unknown keys ${unknown.join(', ')}`)
  if (!Object.hasOwn(spec.variants, row.variant)) throw new Error(`${FIXTURE}: ${row.name} names an unknown variant ${JSON.stringify(row.variant)}`)
}
const VARIANT_KEYS = ['fill', 'edge']
for (const [name, variant] of Object.entries(spec.variants)) {
  assertExactNames(Object.keys(variant), VARIANT_KEYS, `${FIXTURE} variant ${name} keys`)
}
for (const item of [...spec.rows, ...spec.mutations]) {
  if (!spec.pages.some((p) => p.name === item.page)) throw new Error(`${FIXTURE}: ${item.name} names an unknown page ${JSON.stringify(item.page)}`)
}
// a mutation's expect names a row on its page, then the breach, so it cannot match any failure
for (const mutation of spec.mutations) {
  const row = spec.rows.find((r) => r.page === mutation.page && mutation.expect.startsWith(`${r.name}: `))
  if (!row || mutation.expect.length <= row.name.length + 2) throw new Error(`${FIXTURE}: ${mutation.name} must expect "<a row on ${mutation.page}>: <breach>"`)
}
// the amber family is every --amber* token the stylesheet declares, so a new one is covered too
const AMBER = [...new Set([...readFileSync(join(ROOT, 'src/index.css'), 'utf8').matchAll(/(--amber[\w-]*)\s*:/g)].map((m) => m[1]))]
if (!AMBER.length) throw new Error('src/index.css declares no --amber tokens')

const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`
const storybook = `http://localhost:${process.env.JOURNEY_SB_PORT || 6017}`
const CAPTURE = process.env.DISABLED_BUTTONS_CAPTURE_DIR
const CAPTURE_VIEWPORTS = [{ name: '1440', width: 1440, height: 900 }, { name: '390', width: 390, height: 844 }]

/** A page's rows with their variant's fill and edge and the shared label ink. */
const rowsOf = (target) => spec.rows.filter((row) => row.page === target.name)
  .map((row) => ({ ...row, ...spec.variants[row.variant], ink: spec.ink }))
const measureArgs = (target) => ({ rows: rowsOf(target), within: target.within, amber: AMBER, rest: { filter: spec.filter, mixBlendMode: spec.mixBlendMode } })

/** In the page: every row's disabled button as rendered, with the colours a reader sees. */
const measureRows = ({ rows, within, amber, rest }) => {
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
    if (!getComputedStyle(host).getPropertyValue(name).trim()) throw new Error(`${name} is not a declared token`)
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
    const filters = []
    for (let node = el; node; node = node.parentElement) {
      const s = getComputedStyle(node)
      opacity *= Number(s.opacity)
      if (s.filter !== rest.filter) filters.push(`filter ${s.filter}`)
      if (s.mixBlendMode !== rest.mixBlendMode) filters.push(`mix-blend-mode ${s.mixBlendMode}`)
    }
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
    // its own box, not its width: a grid cell can stretch or shrink a button around its label
    const shape = `height ${style.height}, padding ${style.padding}, border ${style.borderWidth}, weight ${style.fontWeight}`
    return { style, opacity: Math.round(opacity * 100) / 100, filters, behind, fill, label, edge, shape, shownFill, shownLabel: shown(label), shownEdge, shown }
  }
  const pick = (selector, text) => [...scope.querySelectorAll(selector)]
    .filter((el) => el.getClientRects().length && (text === undefined || el.textContent.trim() === text))
  const hex = (c) => c[3] === 0 ? 'transparent' : '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  return { rows: rows.map((row) => {
    const found = pick(row.selector, row.text)
    if (found.length !== 1) return { name: row.name, error: `${row.selector}${row.text === undefined ? '' : ` "${row.text}"`} matched ${found.length} visible buttons, expected 1` }
    const el = found[0]
    const m = read(el)
    const ink = token(el, row.ink)
    // a glyph as drawn: a lucide icon strokes and a brand mark fills, at the opacity down to it
    const glyphs = [...el.querySelectorAll('.lucide, svg.brand')].map((g) => {
      let fade = 1
      for (let node = g; node && node !== el; node = node.parentElement) fade *= Number(getComputedStyle(node).opacity)
      return { paint: parse(g.matches('svg.brand') ? getComputedStyle(g).fill : getComputedStyle(g).stroke), fade: Math.round(fade * 100) / 100 }
    })
    const out = {
      name: row.name,
      opacity: m.opacity,
      filters: m.filters,
      pointerEvents: m.style.pointerEvents,
      fill: hex(m.fill), label: hex(m.label), edge: hex(m.edge), glyphs: glyphs.map((g) => hex(g.paint)), shape: m.shape,
      glyphOpacity: Math.min(1, ...glyphs.map((g) => g.fade)),
      fillOk: same(m.fill, token(el, row.fill)),
      labelOk: same(m.label, ink),
      edgeOk: same(m.edge, token(el, row.edge)),
      glyphOk: glyphs.every((g) => same(g.paint, ink)),
      amber: amber.filter((name) => m.fill[3] > 0 && same(m.fill, token(el, name))),
      labelContrast: ratio(m.shownLabel, m.shownFill),
      edgeContrast: m.shownEdge ? ratio(m.shownEdge, m.behind) : null,
      // reported for the evidence, not held to a floor: a disabled fill is deliberately quiet
      fillContrast: ratio(m.shownFill, m.behind),
    }
    if (row.ring) {
      // the arc is the ring's most visible side: a spinner leaves a gap or a track on the others
      const ring = el.querySelector(row.ring)
      const sides = ring ? ['Top', 'Right', 'Bottom', 'Left'].map((side) => ratio(m.shown(parse(getComputedStyle(ring)[`border${side}Color`])), m.shownFill)) : []
      out.ringContrast = sides.length ? Math.max(...sides) : null
    }
    if (row.enabled) {
      const twins = pick(row.enabled, row.text)
      if (twins.length !== 1) out.twinError = `${row.enabled} "${row.text}" matched ${twins.length} visible buttons, expected 1`
      else {
        const t = read(twins[0])
        const edgeOf = (r) => r.shownEdge ?? r.behind
        out.twinShape = t.shape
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
    const fail = (breach) => failures.push(`${m.name}: ${breach}`)
    if (m.error) { fail(m.error); continue }
    if (m.opacity !== 1) fail(`is faded to opacity ${m.opacity}`)
    if (m.filters.length) fail(`is faded by ${m.filters.join(', ')}`)
    if (m.pointerEvents !== spec.pointerEvents) fail(`pointer-events is ${m.pointerEvents}, expected ${spec.pointerEvents}`)
    if (m.amber.length) fail(`keeps the amber fill (${m.amber.join(', ')})`)
    if (!m.fillOk) fail(`fill is ${m.fill}, expected ${row.fill}`)
    if (!m.labelOk) fail(`label is ${m.label}, expected ${row.ink}`)
    if (!m.edgeOk) fail(`edge is ${m.edge}, expected ${row.edge}`)
    if (m.glyphOpacity !== 1) fail(`glyph is faded to opacity ${m.glyphOpacity}`)
    if (!m.glyphOk) fail(`glyph is ${m.glyphs.join(', ')}, expected ${row.ink}`)
    if (m.labelContrast < spec.labelFloor) fail(`label contrast ${m.labelContrast}:1 is under the ${spec.labelFloor}:1 floor`)
    if (row.edge !== 'transparent' && !(m.edgeContrast >= spec.edgeFloor)) fail(`edge contrast ${m.edgeContrast ?? 'none'}:1 is under the ${spec.edgeFloor}:1 floor`)
    if (row.ring && !(m.ringContrast >= spec.ringFloor)) fail(`busy ring arc contrast ${m.ringContrast}:1 is under the ${spec.ringFloor}:1 floor`)
    if (m.twinError) fail(m.twinError)
    if (m.twinShape && m.twinShape !== m.shape) fail(`changes shape against its enabled twin (${m.shape}, enabled ${m.twinShape})`)
    if (m.sameAsTwin) fail('looks the same as its enabled twin')
  }
  return failures
}

const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

/** Where a page is served: the built demo, or for a `story` the built Storybook. */
const servedFrom = (target, run) => target.story
  ? { host: storybook, root: 'storybook-static', url: `${storybook}/iframe.html?id=${target.story}&viewMode=story&globals=theme:${run.theme}` }
  : { host: origin, root: 'dist', url: `${origin}/${target.path}&theme=${run.theme}#${target.hash}` }

/** Open one page in the run's theme and prove the server serves this build's bytes. */
const open = async (page, run, target, viewport) => {
  const served = servedFrom(target, run)
  if (viewport) await page.setViewportSize({ width: viewport.width, height: viewport.height })
  // a fresh document each time: two pages can differ only by hash, and a dialog left open traps focus
  await page.goto('about:blank')
  await page.goto(served.url, { waitUntil: 'networkidle' })
  if (target.open) await page.locator(target.open).click()
  await expect(page.locator(target.within).first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(settle)
  expect(await page.locator('html').getAttribute('data-theme') || 'dark').toBe(run.theme)
  // every stylesheet and module the page loaded from its own /assets/, the lazily inserted ones too
  const assets = [...new Set(await page.locator('link[rel="stylesheet"], script[type="module"][src]').evaluateAll((nodes) => nodes
    .map((el) => new URL(el.href || el.src, location.href))
    .filter((url) => url.origin === location.origin && url.pathname.startsWith('/assets/'))
    .map((url) => url.pathname)))]
  expect(assets.some((asset) => asset.endsWith('.css')), 'the page must load a built stylesheet').toBe(true)
  const provenance = []
  for (const asset of assets) {
    const bytes = await (await page.request.get(new URL(asset, served.host).href)).body()
    expect(bytes.equals(readFileSync(join(ROOT, served.root, asset.replace(/^\//, '')))), `${asset} must be the bytes in ${served.root}/`).toBe(true)
    provenance.push({ asset, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  return provenance
}

const slug = (name) => name.replace(/[^a-z0-9]+/g, '-')

for (const run of spec.themes) {
  for (const target of spec.pages) {
    test(`disabled buttons ${target.name} ${run.name}`, async ({ page }, info) => {
      test.skip(!rowRunsInProject(run, info.project.name), 'fixture theme runs in its matching project')
      const rows = rowsOf(target)
      const provenance = await open(page, run, target)
      const measured = await page.evaluate(measureRows, measureArgs(target))
      await info.attach(`${slug(target.name)}-disabled-buttons`, { body: JSON.stringify(measured, null, 2), contentType: 'application/json' })
      const failures = failuresFor(measured, rows)
      expect(failures, failures.join('\n')).toEqual([])
      if (!CAPTURE) return
      mkdirSync(CAPTURE, { recursive: true })
      writeFileSync(join(CAPTURE, `${slug(target.name)}-${run.theme}-measured.json`), JSON.stringify({ head: process.env.CAPTURE_HEAD, served: servedFrom(target, run).root, theme: run.theme, provenance, rows: measured.rows }, null, 2))
      for (const viewport of CAPTURE_VIEWPORTS) {
        await open(page, run, target, viewport)
        const region = page.locator(target.capture).first()
        await region.scrollIntoViewIfNeeded()
        await region.screenshot({ path: join(CAPTURE, `${slug(target.name)}-${run.theme}-${viewport.name}.png`) })
      }
    })
  }

  /* Each named mutation breaks the disabled state on a page that measures clean and must make the
     gate report the breach it names, so the gate is proven to fail for the intended reason. */
  test(`disabled buttons mutations ${run.name}`, async ({ page }, info) => {
    test.skip(!rowRunsInProject(run, info.project.name), 'fixture theme runs in its matching project')
    let opened
    for (const mutation of spec.mutations) {
      const target = spec.pages.find((p) => p.name === mutation.page)
      const rows = rowsOf(target)
      if (opened !== target) {
        await open(page, run, target)
        opened = target
      }
      const clean = failuresFor(await page.evaluate(measureRows, measureArgs(target)), rows)
      expect(clean, `${mutation.name}: the page must measure clean first:\n${clean.join('\n')}`).toEqual([])
      const style = await page.addStyleTag({ content: mutation.css })
      await page.evaluate(settle)
      const failures = failuresFor(await page.evaluate(measureRows, measureArgs(target)), rows)
      await style.evaluate((node) => node.remove())
      await page.evaluate(settle)
      expect(failures.some((line) => line.startsWith(mutation.expect)), `${mutation.name}: the gate must report "${mutation.expect}", received:\n${failures.slice(0, 8).join('\n')}`).toBe(true)
    }
  })
}
