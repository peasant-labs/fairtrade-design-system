/* Journey: the sessions behind a change, in Storybook, both themes.
 *
 * Reads scripts/testdata/change-detail-layout.yaml (+ .manifest.yaml). jsdom has no layout, so this
 * reads the boxes: a title has most of its row at every width, a button or the git command leaves room around its words, and the page never scrolls sideways.
 */
import { test, expect, storyUrl } from './lib/fixtures.mjs'
import { settled } from './lib/settled.mjs'
import { assertMutationReported } from './mutations.mjs'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'

const FIXTURE = 'scripts/testdata/change-detail-layout.yaml'
const MANIFEST = 'scripts/testdata/change-detail-layout.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.canvases.map((row) => row.name), manifest.requiredCanvasNames, `${FIXTURE} canvases`)
assertExactNames(spec.mutations.map((row) => row.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)

/** What the list breaks at this width, one line per breach. */
const measure = (page, { under, share }, spare) => page.locator('.gmp-change-session').evaluateAll((rows, want) => {
  const root = document.querySelector('.gmp-detail-root')
  const breaches = root.scrollWidth > root.clientWidth ? ['the page scrolls sideways'] : []
  for (const row of rows) {
    const title = row.querySelector('.gmp-change-session-name').getBoundingClientRect()
    const meta = row.querySelector('.gmp-change-session-meta').getBoundingClientRect()
    const part = title.width / row.clientWidth
    if (part < want.share) breaches.push(`a title has ${part.toFixed(2)} of its row`)
    if ((meta.top >= title.bottom) !== want.under) breaches.push(`the doubt and the date must sit ${want.under ? 'under' : 'beside'} the title`)
  }
  for (const box of document.querySelectorAll('.gmp-exits > *')) {
    const words = document.createRange()
    words.selectNodeContents(box)
    const spare = box.clientHeight - words.getBoundingClientRect().height
    if (spare < want.spare) breaches.push(`${box.textContent.trim()} has ${spare.toFixed(0)}px of room around its words`)
  }
  return breaches
}, { under, share, spare })

for (const row of spec.canvases) {
  test(`change page ${row.name}`, async ({ page, theme }) => {
    await page.setViewportSize(row.viewport)
    await page.goto(storyUrl(spec.story, theme))
    await expect(page.locator('.gmp-change-session')).toHaveCount(2)
    await settled(page)
    expect(await measure(page, row, spec.buttonRoom)).toEqual([])
    if (row.narrow) {
      await page.addStyleTag({ content: row.narrow })
      await settled(page)
      expect(await measure(page, row, spec.buttonRoom), 'with two lines in every box').toEqual([])
    }
    for (const mutation of spec.mutations.filter((each) => each.canvas === row.name)) {
      await assertMutationReported(page, mutation, { measure: () => measure(page, row, spec.buttonRoom), expected: mutation.expected, clean: true })
    }
  })
}
