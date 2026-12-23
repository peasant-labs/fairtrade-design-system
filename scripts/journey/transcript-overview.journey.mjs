/* The overview band scrolls away into the transcript, the search sits beside it, and the graphs fit
   the room they have. All of it is layout and native scrolling, which JSDOM cannot run. */
import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'

const { fixture } = loadFixturePair('scripts/testdata/transcript-overview-browser.yaml', 'scripts/testdata/transcript-overview-browser.manifest.yaml', { scrolls: 'requiredScrollNames', searches: 'requiredSearchNames', graphs: 'requiredGraphNames' })
const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`

async function open(page, theme, viewport) {
  await page.setViewportSize(viewport)
  await page.goto(`${origin}/?app=transcript&transcript=ledger-long&fb=off&theme=${theme}#inuse`)
  await expect(page.locator('.txn-app')).toHaveAttribute('data-theme', theme)
  await page.evaluate(async () => { await document.fonts.ready; document.getElementById('inuse').scrollIntoView({ block: 'start', behavior: 'instant' }) })
}
const place = (page) => page.evaluate(() => {
  const band = document.querySelector('.txn-page'), stream = document.querySelector('.txn-stream')
  return { left: Math.round(band.scrollHeight - band.clientHeight - band.scrollTop), stream: Math.round(stream.scrollTop), width: stream.clientWidth, past: band.hasAttribute('data-past') }
})

for (const row of fixture.scrolls) test(`transcript overview ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport)
  await expect(page.getByRole('region', { name: 'overview', exact: true })).toBeVisible()
  const start = await place(page)
  expect(start.left).toBeGreaterThan(0)
  expect(start.past).toBe(false)
  const over = await page.locator('.txn-stream').boundingBox()
  await page.mouse.move(over.x + over.width / 2, over.y + 40)

  // every wheel step moves the band until it has gone; only then does the transcript move
  for (let turns = 0; turns < 40 && !(await place(page)).past; turns++) {
    const before = await place(page)
    expect(before.stream).toBe(0)
    await page.mouse.wheel(0, 60)
    await expect.poll(async () => (await place(page)).left).toBeLessThan(before.left)
  }
  await page.mouse.wheel(0, 300)
  await expect.poll(async () => (await place(page)).stream).toBeGreaterThan(0)
  expect((await place(page)).left).toBe(0)
  // letting the transcript go adds no scrollbar gutter, so no column moved
  expect((await place(page)).width).toBe(start.width)

  await expect.poll(async () => { await page.mouse.wheel(0, -400); return (await place(page)).left }).toBeGreaterThan(0)
  expect((await place(page)).stream).toBe(0)

  await page.locator('.txn-strip-cell').nth(row.cell).click()
  await expect.poll(async () => (await place(page)).left).toBe(0)
  await expect(page.locator(`#turn-${row.turn}`)).toBeInViewport()
})

for (const row of fixture.searches) test(`transcript search split ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport)
  await page.locator('.txn-search-trigger').click()
  await page.getByRole('textbox', { name: 'search transcript', exact: true }).fill(row.query)
  const results = page.getByRole('complementary', { name: 'search results' }), stream = page.locator('.txn-stream')
  await expect(results).toBeVisible()
  if (row.sideBySide) {
    const list = await results.boundingBox(), body = await stream.boundingBox()
    expect(list.x + list.width).toBeLessThanOrEqual(body.x + 1)
    expect(list.y).toBeGreaterThanOrEqual((await page.locator('.txn-search-top').boundingBox()).y + 1)
  } else await expect(stream).toBeHidden()
  await results.locator('.txn-result').nth(row.pick).click()
  await expect(stream).toBeVisible()
  await expect(page.locator('.txn-search-highlight.is-current')).toBeInViewport()
  if (!row.sideBySide) {
    await expect(results).toBeHidden()
    await page.locator('.txn-search-place button').first().click()
    await expect(results).toBeVisible()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await page.getByRole('textbox', { name: 'search transcript', exact: true }).press('Enter')
  await expect(page.locator('.txn-search-top')).toHaveCount(0)
  await expect(page.locator(`#turn-${row.turn}`)).toBeInViewport()
})

for (const row of fixture.graphs) test(`transcript graphs ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport)
  if (row.inTools) await page.getByRole('button', { name: 'transcript tools', exact: true }).click()
  await page.getByRole('button', { name: 'graphs', exact: true }).click()
  const tabs = page.locator('.txn-graphs [role="tab"]')
  const first = tabs.first()
  for (let index = 0; index < await tabs.count() - 1; index++) {
    await tabs.nth(index).click()
    await expect(page.locator('.txn-gr-svg')).toBeVisible()
    const faults = await page.evaluate(() => {
      const drawing = document.querySelector('.txn-gr-svg'), edge = drawing.getBoundingClientRect(), found = []
      for (const mark of drawing.querySelectorAll('[data-mark]')) {
        const box = mark.getBoundingClientRect(), name = mark.getAttribute('aria-label')
        if (box.height < 24 || box.width < 24) found.push(`${name} is ${box.width} by ${box.height}`)
      }
      for (const text of drawing.querySelectorAll('text')) {
        const box = text.getBoundingClientRect()
        if (box.left < edge.left - 1 || box.right > edge.right + 1) found.push(`${text.textContent} leaves the drawing`)
      }
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('the page scrolls sideways')
      return found
    })
    expect(faults, await tabs.nth(index).innerText()).toEqual([])
  }
  await first.click()
  await page.locator(`[data-mark][aria-label^="${row.pick},"]`).click()
  // the arrow keys move between the marks, from the one that is picked
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-mark]:focus')).toHaveCount(1)
  await page.locator('.txn-gr-step').nth(row.step).click()
  // reading lands in the transcript, not back on the band above it
  await expect(page.locator(`#turn-${row.turn}`)).toBeInViewport()
  expect((await place(page)).left).toBe(0)
})
