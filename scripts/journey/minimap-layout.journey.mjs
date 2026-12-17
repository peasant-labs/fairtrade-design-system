/* Journey: the timeline's real layout, in Storybook, both themes.
 *
 * Reads scripts/testdata/minimap-layout.yaml (+ .manifest.yaml). jsdom has no layout, so this gate
 * reads computed geometry: narrow tracks keep every bar visible and drop the paint-only separator
 * when bars are dense; a hollow run is a light solid outline drawn inside its box over a mirrored
 * diagonal hatch, no taller than the agent band, and its colour keeps the stated floor against the
 * track's ground. Named CSS mutations prove each row fails for its intended reason.
 */
import { test, expect, storyUrl } from './lib/fixtures.mjs'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { assertMutationReported, ReportMatch } from './mutations.mjs'

const FIXTURE = 'scripts/testdata/minimap-layout.yaml'
const MANIFEST = 'scripts/testdata/minimap-layout.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.bars.map((row) => row.name), manifest.requiredBarNames, `${FIXTURE} bars`)
assertExactNames(spec.hollow.map((row) => row.name), manifest.requiredHollowNames, `${FIXTURE} hollow`)
assertExactNames(spec.mutations.map((row) => row.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)

const NARROW_STORY = 'in-use-transcript-transcriptminimap--narrow-bars'
const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
const rowByName = new Map([...spec.bars, ...spec.hollow].map((row) => [row.name, row]))

async function open(page, row, theme) {
  const url = row.story ? storyUrl(row.story, theme) : storyUrl(NARROW_STORY, theme) + `&args=row:${row.name}`
  await page.goto(url)
  await expect(page.locator('.txn-minimap-track')).toBeVisible()
  await page.evaluate(settle)
}

/** In the page: failure lines for a bars row. */
function measureBars(row) {
  const fail = []
  const span = document.querySelector('.txn-minimap-span-loaded')
  const segs = [...document.querySelectorAll('.txn-minimap-seg')]
  if (!span || segs.length !== row.bars) return [`${row.name}: expected ${row.bars} bars in one loaded span, found ${segs.length}`]
  const widths = segs.map((seg) => seg.getBoundingClientRect().width)
  const zero = widths.filter((width) => !(width > 0)).length
  if (zero) fail.push(`${row.name}: ${zero} of ${row.bars} bars have no width`)
  const sum = widths.reduce((a, b) => a + b, 0)
  const spanWidth = span.getBoundingClientRect().width
  if (Math.abs(sum - spanWidth) > 1) fail.push(`${row.name}: bars sum to ${sum.toFixed(2)}px in a ${spanWidth.toFixed(2)}px span`)
  const shadow = getComputedStyle(segs[1]).boxShadow
  const inset = /(-?[\d.]+px) 0px 0px 0px inset/.exec(shadow)?.[1] ?? (/^none$/.test(shadow) ? '0px' : shadow)
  if (inset !== row.separator) fail.push(`${row.name}: separator ${inset}, expected ${row.separator} (box-shadow ${shadow})`)
  return fail
}

/** In the page: failure lines for a hollow row. Colours are composited over the first opaque
    ancestor background, so a translucent layer is never read as transparent. */
function measureHollow(row) {
  const fail = []
  const track = document.querySelector('.txn-minimap-track')
  const run = document.querySelector('.txn-minimap-gap-run')
  const agent = document.querySelector('.txn-minimap-agent')
  if (!track || !run || !agent) return [`${row.name}: track, gap run or agent band missing`]
  const style = getComputedStyle(run)
  if (row.name === 'hollow-outline') {
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      if (style[`border${side}Width`] !== '0px') fail.push(`${row.name}: border-${side.toLowerCase()}-width ${style[`border${side}Width`]}, expected 0px`)
    }
    if (style.outlineStyle !== 'solid') fail.push(`${row.name}: outline-style ${style.outlineStyle}, expected solid`)
    if (!(parseFloat(style.outlineOffset) < 0)) fail.push(`${row.name}: outline-offset ${style.outlineOffset}, expected negative`)
    const runHeight = run.getBoundingClientRect().height
    const agentHeight = agent.getBoundingClientRect().height
    if (runHeight > agentHeight + 0.01) fail.push(`${row.name}: hollow ${runHeight}px is taller than the agent band ${agentHeight}px`)
    const runWidth = run.getBoundingClientRect().width
    const gapSum = [...run.children].reduce((total, child) => total + child.getBoundingClientRect().width, 0)
    if (Math.abs(gapSum - runWidth) > 1) fail.push(`${row.name}: gaps fill ${gapSum.toFixed(2)}px of a ${runWidth.toFixed(2)}px run`)
    const sum = [...track.children].reduce((total, child) => total + child.getBoundingClientRect().width, 0)
    const width = track.getBoundingClientRect().width
    if (Math.abs(sum - width) > 1) fail.push(`${row.name}: spans sum to ${sum.toFixed(2)}px on a ${width.toFixed(2)}px track`)
    return fail
  }
  if (row.name === 'hollow-hatch') {
    if (!/^repeating-linear-gradient\(/.test(style.backgroundImage)) fail.push(`${row.name}: background-image ${style.backgroundImage}, expected a repeating hatch`)
    else if (!style.backgroundImage.includes(style.outlineColor)) fail.push(`${row.name}: hatch colour is not the outline colour ${style.outlineColor} (${style.backgroundImage})`)
    /* the computed hatch reads as `repeating-linear-gradient(<angle>, <ink> 0px, <ink> <stripe>,
       transparent <stripe>, transparent <period>)`; a string that does not parse fails loudly */
    const angle = /^repeating-linear-gradient\((-?[\d.]+deg),/.exec(style.backgroundImage)?.[1]
    const stops = [...style.backgroundImage.matchAll(/ (-?[\d.]+px)(?=[,)])/g)].map((m) => m[1])
    if (!angle || stops.length !== 4) {
      fail.push(`${row.name}: hatch shape unreadable: ${style.backgroundImage}`)
    } else {
      if (angle !== row.angle) fail.push(`${row.name}: angle ${angle}, expected ${row.angle}`)
      if (stops[1] !== row.stripe || stops[2] !== row.stripe) fail.push(`${row.name}: stripe ${stops[1]}/${stops[2]}, expected ${row.stripe}`)
      if (stops[3] !== row.period) fail.push(`${row.name}: period ${stops[3]}, expected ${row.period}`)
    }
    if (!/^rgba\(0, 0, 0, 0\)$/.test(style.backgroundColor)) fail.push(`${row.name}: background-color ${style.backgroundColor}, expected transparent`)
    return fail
  }
  /* any computed colour (rgb, oklab from color-mix) as sRGB [r, g, b, alpha] through a canvas;
     null when the canvas does not accept the value */
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const paint = canvas.getContext('2d')
  const parse = (value) => {
    const sentinel = 'rgba(1, 2, 3, 0.5)'
    paint.fillStyle = sentinel
    const before = paint.fillStyle
    paint.fillStyle = value
    if (paint.fillStyle === before && !/^rgba\(1, 2, 3, 0\.5\)$/.test(value)) return null
    paint.clearRect(0, 0, 1, 1)
    paint.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
    return [r, g, b, a / 255]
  }
  const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3])).concat(1)
  const ground = (el) => {
    const layers = []
    for (let node = el; node; node = node.parentElement) {
      const colour = parse(getComputedStyle(node).backgroundColor)
      if (colour && colour[3] > 0) { layers.push(colour); if (colour[3] >= 1) break }
    }
    let base = [255, 255, 255, 1]
    if (layers.length && layers[layers.length - 1][3] >= 1) base = layers.pop()
    return layers.reverse().reduce((under, top) => over(top, under), base)
  }
  const luminance = ([r, g, b]) => [r, g, b].map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
  const back = ground(track)
  const outline = parse(style.outlineColor)
  if (!outline) return [`${row.name}: outline-color ${style.outlineColor} is not a readable colour`]
  const fore = over(outline, back)
  const [hi, lo] = [luminance(fore), luminance(back)].sort((a, b) => b - a)
  const ratio = (hi + 0.05) / (lo + 0.05)
  if (ratio < row.minRatio) fail.push(`${row.name}: outline contrast ${ratio.toFixed(2)}:1 under ${row.minRatio}:1`)
  return fail
}

const measure = (page, row) => page.evaluate(row.story ? measureHollow : measureBars, row)

for (const row of [...spec.bars, ...spec.hollow]) {
  test(`minimap layout ${row.name}`, async ({ page, theme }, info) => {
    await open(page, row, theme)
    const failures = await measure(page, row)
    await info.attach(`${row.name}-${theme}`, { body: JSON.stringify(failures, null, 2), contentType: 'application/json' })
    expect(failures, failures.join('\n')).toEqual([])
  })
}

for (const mutation of spec.mutations) {
  test(`minimap layout mutation: ${mutation.name}`, async ({ page, theme }) => {
    const row = rowByName.get(mutation.row)
    await open(page, row, theme)
    await assertMutationReported(page, mutation, {
      measure: () => measure(page, row),
      expected: mutation.expect,
      match: ReportMatch.Prefix,
      settle: () => page.evaluate(settle),
      clean: true,
    })
  })
}
