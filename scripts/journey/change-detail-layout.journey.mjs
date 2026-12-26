/* Journey: the page of one change, in Storybook, both themes.
 *
 * Reads scripts/testdata/change-detail-layout.yaml (+ .manifest.yaml). jsdom has no layout, so this
 * reads the boxes: every text of a row stands on one baseline, the counts end at one edge on a wide page, the way
 * back has room above the title, the page's actions have their place, their menu opens inside the page, an opened diff has no second bar,
 * and the page never scrolls sideways.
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

/** What the page breaks at this width, one line per breach. */
const measure = (page, { actionsUnder, countsAligned }) => page.locator('.gmp-detail-root').evaluate((root, want) => {
  const box = (node) => node.getBoundingClientRect()
  const near = (a, b) => Math.abs(a - b) <= 1
  // an empty inline block stands on its line's baseline
  const baseline = (node) => {
    const probe = document.createElement('span')
    probe.style.cssText = 'display:inline-block;width:0;height:0'
    node.prepend(probe)
    const at = box(probe).bottom
    probe.remove()
    return at
  }
  const all = (selector) => [...root.querySelectorAll(selector)]
  const breaches = root.scrollWidth > root.clientWidth ? ['the page scrolls sideways'] : []
  const inset = Number.parseFloat(getComputedStyle(root).paddingLeft)
  for (const section of all('.gmp-detail-sec')) {
    if (!near(box(section).left, box(root).left + inset) || !near(box(section).width, root.clientWidth - 2 * inset)) breaches.push('a section does not fill the page')
  }
  const ends = new Set()
  for (const row of all('.gmp-row')) {
    const name = row.querySelector('.gmp-file-path, .gmp-change-session-name')
    const facts = [...row.querySelectorAll('.gmp-file-facts > *, .gmp-change-session-when')]
    const label = name.textContent
    if (box(row).height < want.target) breaches.push(`${label} is ${box(row).height.toFixed(0)}px high`)
    if (facts.length === 0) continue
    const under = box(facts[0]).top >= box(name).bottom - 1
    const lines = facts.map(baseline)
    if (!lines.every((line) => near(line, lines[0]))) breaches.push(`the facts of ${label} stand on different lines`)
    if (!under && !near(baseline(name), lines[0])) breaches.push(`${label} and its facts stand on different lines`)
    if (!under && box(facts[0]).left < box(name).right) breaches.push(`${label} runs into its facts`)
    if (!under && facts.length > 1) ends.add(Math.round(box(facts.at(-2)).right))
  }
  if (want.countsAligned && ends.size > 1) breaches.push(`the counts end at ${ends.size} edges`)
  const back = root.querySelector('.gmp-detail-back'), title = root.querySelector('h1'), actions = root.querySelector('.gmp-head-actions')
  const room = box(title).top - box(back).bottom
  if (room < want.room) breaches.push(`${room.toFixed(0)}px between the way back and the title`)
  if ((box(actions).top >= box(title).bottom) !== want.actionsUnder) breaches.push(`the actions must stand ${want.actionsUnder ? 'under' : 'beside'} the title`)
  if (all('.dv-head').length > 0) breaches.push('an opened diff has a second bar')
  const menu = box(root.querySelector('.gmp-head-actions .menu-pop'))
  if (menu.width === 0) breaches.push('the menu is not open')
  if (menu.left < box(root).left || menu.right > box(root).left + root.clientWidth) breaches.push('the menu leaves the page')
  return breaches
}, { actionsUnder, countsAligned, target: spec.rowHeight, room: spec.titleRoom })

for (const canvas of spec.canvases) {
  test(`change page ${canvas.name}`, async ({ page, theme }) => {
    await page.setViewportSize(canvas.viewport)
    await page.goto(storyUrl(canvas.story, theme))
    await expect(page.locator('.gmp-detail-root h2').first()).toBeVisible()
    await page.locator('.gmp-possible-toggle').click()
    await expect(page.locator('.gmp-possible .gmp-change-sessions')).toBeVisible()
    await page.locator('.gmp-head-actions [aria-haspopup="menu"]').click()
    await settled(page)
    expect(await measure(page, canvas)).toEqual([])
    for (const mutation of spec.mutations.filter((each) => each.canvas === canvas.name)) {
      await assertMutationReported(page, mutation, { measure: () => measure(page, canvas), expected: mutation.expected, clean: true })
    }
  })
}
