/* Journey: the code map's boxes, on the demo's spatial map, both themes.
 *
 * Reads scripts/testdata/code-map-nodes.yaml (+ .manifest.yaml). jsdom has no layout, so this gate
 * reads computed geometry and colour: a box's second line has its full height, each part of it shows
 * whole or not at all and never under the button that opens the folder, and the line and the warning
 * badge keep the stated contrast. Named CSS mutations prove each check fails for its reason.
 */
import { test, expect } from './lib/fixtures.mjs'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { assertMutationReported, ReportMatch } from './mutations.mjs'

const FIXTURE = 'scripts/testdata/code-map-nodes.yaml'
const MANIFEST = 'scripts/testdata/code-map-nodes.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.grains.map((row) => row.name), manifest.requiredGrainNames, `${FIXTURE} grains`)
assertExactNames(spec.mutations.map((row) => row.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)

const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`
const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

async function open(page, grain, theme) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(`${origin}/?app=graph&section=map&fb=off&theme=${theme}#inuse`)
  const map = page.locator('.gmp-root')
  await map.getByRole('button', { name: spec.mapButton, exact: true }).click()
  await map.getByRole('radio', { name: grain.name, exact: true }).click()
  await expect(map.locator('.mc-node')).toHaveCount(grain.boxes)
  await expect(map.locator('.mc-node-viol')).toHaveCount(grain.badges)
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(settle)
}

/** In the page: failure lines for every box. Sizes are the layout's own, before the map's zoom. */
function measureBoxes(minRatio) {
  const paint = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const rgba = (colour) => {
    paint.clearRect(0, 0, 1, 1)
    paint.fillStyle = colour
    paint.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
    return [r, g, b, a / 255]
  }
  const over = (top, under, alpha) => under.slice(0, 3).map((c, i) => top[i] * alpha + c * (1 - alpha))
  const luminance = (colour) => colour.slice(0, 3).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }
  const fail = []
  for (const box of document.querySelectorAll('.gmp-root .mc-node')) {
    const name = box.querySelector('.mc-node-name').textContent
    const line = box.querySelector('.mc-node-meta')
    const style = getComputedStyle(line)
    const fill = rgba(getComputedStyle(box).backgroundColor)
    const ratio = contrast(over(rgba(style.color), fill, Number(style.opacity)), fill)
    if (ratio < minRatio) fail.push(`${name}: second line contrast ${ratio.toFixed(2)}:1 under ${minRatio}:1`)
    const need = parseFloat(style.lineHeight)
    if (line.clientHeight < Math.floor(need)) fail.push(`${name}: second line is ${line.clientHeight}px tall and needs ${need}px`)
    const button = box.nextElementSibling?.matches('.mc-node-disclosure') ? box.nextElementSibling.getBoundingClientRect() : null
    const view = line.getBoundingClientRect()
    const shown = [...line.children].filter((part) => part.getBoundingClientRect().top < view.bottom - 1)
    if (shown.length === 0) fail.push(`${name}: second line shows nothing`)
    for (const part of shown) {
      const at = part.getBoundingClientRect()
      const said = JSON.stringify(part.textContent)
      if (part.scrollWidth > part.offsetWidth || at.right > view.right + 1 || at.right > box.getBoundingClientRect().right) fail.push(`${name}: ${said} is cut`)
      if (button && at.right > button.left && at.bottom > button.top) fail.push(`${name}: ${said} is under the button`)
    }
    const badge = box.querySelector('.mc-node-viol')
    if (!badge) continue
    const ground = rgba(getComputedStyle(badge).backgroundColor)
    const badgeRatio = contrast(rgba(getComputedStyle(badge).color), over(ground, fill, ground[3]))
    if (badgeRatio < minRatio) fail.push(`${name}: badge contrast ${badgeRatio.toFixed(2)}:1 under ${minRatio}:1`)
  }
  return fail
}

const measure = (page) => page.evaluate(measureBoxes, spec.minRatio)

for (const grain of spec.grains) {
  test(`code map boxes ${grain.name}`, async ({ page, theme }) => {
    await open(page, grain, theme)
    const failures = await measure(page)
    expect(failures, failures.join('\n')).toEqual([])
  })
}

test('code map boxes mutations', async ({ page, theme }) => {
  for (const mutation of spec.mutations) {
    await open(page, spec.grains.find((row) => row.name === mutation.grain), theme)
    await assertMutationReported(page, mutation, {
      measure: () => measure(page),
      expected: mutation.expect,
      match: ReportMatch.Prefix,
      settle: () => page.evaluate(settle),
      clean: true,
    })
  }
})
