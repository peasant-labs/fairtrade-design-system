/* Journey: the flow graph's layout on the real engine, in Storybook, both themes.
 *
 * Reads scripts/testdata/flow-graph-layout.yaml (+ .manifest.yaml). jsdom has no layout, so this reads
 * the boxes: a narrow canvas has no map over its cards, and a card cuts its words between two lines,
 * never through one.
 */
import { test, expect, storyUrl } from './lib/fixtures.mjs'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'

const FIXTURE = 'scripts/testdata/flow-graph-layout.yaml'
const MANIFEST = 'scripts/testdata/flow-graph-layout.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.canvases.map((row) => row.name), manifest.requiredCanvasNames, `${FIXTURE} canvases`)

for (const row of spec.canvases) {
  test(`flow graph ${row.name}`, async ({ page, theme }) => {
    await page.setViewportSize(row.viewport)
    await page.goto(storyUrl('in-use-transcript-trajectorygraph--long-session', theme))
    await expect(page.locator('.ft-gnode-prev').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('.tb-graph-minimap')).toBeVisible({ visible: row.map })
    await expect(page.locator('.tb-graph-controls')).toBeVisible()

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
