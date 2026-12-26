/* Journey: the flow graph's layout on the real engine, in Storybook, both themes.
 *
 * Reads scripts/testdata/flow-graph-layout.yaml (+ .manifest.yaml). jsdom has no layout, so this reads
 * the boxes: a narrow canvas has no map over its cards and its legend and controls sit above the
 * drawing, the first card is whole when the graph opens, and a card cuts its words between two lines,
 * never through one.
 */
import { test, expect, storyUrl } from './lib/fixtures.mjs'
import { settled } from './lib/settled.mjs'
import { assertMutationReported } from './mutations.mjs'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'

const FIXTURE = 'scripts/testdata/flow-graph-layout.yaml'
const MANIFEST = 'scripts/testdata/flow-graph-layout.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.canvases.map((row) => row.name), manifest.requiredCanvasNames, `${FIXTURE} canvases`)
assertExactNames(spec.mutations.map((row) => row.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)

/** What the graph's first view breaks, one line per breach. */
const measure = (page, strip) => page.evaluate((wantsStrip) => {
  const box = (node) => node.getBoundingClientRect()
  const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const drawing = box(document.querySelector('.react-flow'))
  const first = box(document.querySelector('.react-flow__node .ft-gnode'))
  const breaches = []
  if (first.left < drawing.left || first.right > drawing.right || first.top < drawing.top) breaches.push('the first card is cut')
  const words = [...document.querySelectorAll('.tb-graph-legend .ft-graph-legend-item')].map(box)
  if (wantsStrip && words.some((word) => meets(word, drawing))) breaches.push('the legend lies on the drawing')
  const buttons = [...document.querySelectorAll('.tb-graph-controls-btn')].map(box)
  if (wantsStrip && buttons.some((button) => meets(button, drawing))) breaches.push('the controls lie on the drawing')
  if (words.some((word) => buttons.some((button) => meets(word, button)))) breaches.push('the legend and the controls meet')
  return breaches
}, strip)

for (const row of spec.canvases) {
  test(`flow graph ${row.name}`, async ({ page, theme }) => {
    await page.setViewportSize(row.viewport)
    await page.goto(storyUrl('in-use-transcript-trajectorygraph--long-session', theme))
    await expect(page.locator('.ft-gnode-prev').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('.tb-graph-minimap')).toBeVisible({ visible: row.map })
    await expect(page.locator('.tb-graph-controls')).toBeVisible()

    // the graph opens on its first card a moment after it draws
    await expect.poll(() => measure(page, row.strip)).toEqual([])
    await settled(page)
    expect(await measure(page, row.strip)).toEqual([])
    for (const mutation of spec.mutations.filter((each) => each.canvas === row.name)) {
      await assertMutationReported(page, mutation, { measure: () => measure(page, row.strip), expected: mutation.expected, clean: true })
    }

    const cards = await page.locator('.ft-gnode-prev').evaluateAll((all) => all.map((card) => {
      const style = getComputedStyle(card)
      const line = parseFloat(style.lineHeight)
      // the words are cut at the padding edge, so everything under the top padding can show them
      return { shown: (card.clientHeight - parseFloat(style.paddingTop)) / line, words: (card.scrollHeight - parseFloat(style.paddingTop)) / line }
    }))
    expect(cards.some((card) => card.words > row.lines + 0.5), 'some card has more words than it shows').toBe(true)
    expect(Math.max(...cards.map((card) => card.shown)), 'lines a card shows').toBeLessThanOrEqual(row.lines + 0.05)
  })
}
