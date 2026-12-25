/* Journey: a measure waits for the page to stop moving, in Storybook, both themes.
 *
 * Reduced motion leaves every transition .01ms long, so whether a measure lands inside one is up to
 * the machine. Here the browser plays them 50,000 times slower, half a second each, which is what a
 * slow machine does by chance. The nested test first proves that two frames are then not enough, so
 * the slowing is known to work.
 */
import { test, expect, storyUrl } from './lib/fixtures.mjs'
import { settled } from './lib/settled.mjs'
import { PROJECT_THEMES } from './theme-rows.mjs'

const STORY = 'in-use-transcript-transcriptminimap--segment-gaps'
const SLOWED = 1 / 50_000

const twoFrames = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
/* the parent, the child and the grandchild inherit one colour, so their transitions take turns */
const colours = (page) => page.evaluate(() => [...document.querySelectorAll('[data-nested]')].map((el) => getComputedStyle(el).color))

async function openSlowed(page, theme) {
  const browser = await page.context().newCDPSession(page)
  await browser.send('Animation.enable')
  await browser.send('Animation.setPlaybackRate', { playbackRate: SLOWED })
  await page.goto(storyUrl(STORY, theme))
  await expect(page.locator('.txn-minimap-gap-run')).toBeVisible()
  await settled(page, { theme })
}

test('settled: a story shows its own theme and one colour', async ({ page, theme }) => {
  await openSlowed(page, theme)
  const run = await page.locator('.txn-minimap-gap-run').evaluate((el) => {
    const { outlineColor, backgroundImage } = getComputedStyle(el)
    return { theme: document.documentElement.getAttribute('data-theme') || 'dark', outlineColor, backgroundImage }
  })
  expect(run.theme).toBe(theme)
  expect(run.backgroundImage).toContain(run.outlineColor)
})

test('settled: an inherited colour has reached the innermost element', async ({ page, theme }) => {
  await openSlowed(page, theme)
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div data-nested style="color: rgb(10, 20, 30)"><div data-nested><div data-nested>x</div></div></div>')
  })
  await settled(page)
  await page.evaluate(() => { document.querySelector('[data-nested]').style.color = 'rgb(200, 100, 50)' })
  await twoFrames(page)
  expect(await colours(page), 'two frames must be too few here, or the slowing does not work').not.toEqual(Array(3).fill('rgb(200, 100, 50)'))
  await settled(page)
  expect(await colours(page)).toEqual(Array(3).fill('rgb(200, 100, 50)'))
})

// on a plain page: Storybook applies its theme again on its own and would hide a missing wait
test('settled: a theme that arrives late is waited for', async ({ page, theme }) => {
  await page.setContent('<p>x</p>')
  const other = PROJECT_THEMES.find((name) => name !== theme)
  await page.evaluate(([first, late]) => {
    const root = document.documentElement
    root.setAttribute('data-theme', first)
    setTimeout(() => root.setAttribute('data-theme', late), 1000)
  }, [other, theme])
  await settled(page, { theme })
  expect(await page.locator('html').getAttribute('data-theme')).toBe(theme)
})
