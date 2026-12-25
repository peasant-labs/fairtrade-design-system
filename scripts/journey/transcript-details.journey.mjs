import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'

/* Details of the reading view on the built in-use demo, in both themes.
   Cases: scripts/testdata/transcript-details.yaml (+ .manifest.yaml). */
const CASES = 'scripts/testdata/transcript-details.yaml'
const REQUIRED = 'scripts/testdata/transcript-details.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { cases: 'requiredCaseNames' })
const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`
const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

const checks = {
  async loading({ view, row, context }) {
    const line = view.locator('.txn-trace-loading')
    await expect(line.getByRole('status'), context).toHaveText(row.text)
    const bar = line.getByRole('progressbar', { name: row.bar })
    const track = await bar.boundingBox(), fill = await bar.locator('.pub-track-fill').boundingBox()
    expect(fill.width / track.width, `${context}: the bar shows the share that is loaded`).toBeCloseTo(row.share, 1)
  },
  async label({ page, view, row, context }) {
    const card = view.locator('.txn-turn').filter({ has: page.locator('.txn-turnnum', { hasText: new RegExp(`^#${row.turn}$`) }) })
    const button = card.locator('.txn-labelbtn')
    await button.evaluate((node, atFoot) => node.scrollIntoView({ block: atFoot ? 'end' : 'center' }), row.atFoot === true)
    await button.click()
    const box = page.getByRole('dialog', { name: `label turn #${row.turn}` })
    await expect(box, context).toBeVisible()
    await settled(page)
    const [at, from, window] = [await box.boundingBox(), await button.boundingBox(), page.viewportSize()]
    const seen = JSON.stringify({ at, from, window })
    const gap = row.atFoot ? from.y - (at.y + at.height) : at.y - (from.y + from.height)
    expect(gap, `${context}: the box is next to its button ${seen}`).toBeCloseTo(8, 0)
    expect(at.x < from.x + from.width && from.x < at.x + at.width, `${context}: the box lines up with its button ${seen}`).toBe(true)
    expect(at.x >= 0 && at.y >= 0 && at.x + at.width <= window.width && at.y + at.height <= window.height, `${context}: the whole box is on screen ${seen}`).toBe(true)
    await expect(page.locator('.txn-label-scrim'), `${context}: the page is not dimmed`).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(box, context).toHaveCount(0)
    await expect(button, `${context}: focus goes back to the button`).toBeFocused()
  },
  async pick({ page, view, row, context }) {
    await view.locator('.txn-viewtoggle button').last().click()
    const zen = await view.locator('.txn-zen-control').boundingBox()
    await view.locator('[data-mark]').first().click()
    await settled(page)
    const drawing = await view.locator('.txn-graphs > .tabpanel:visible').boundingBox(), list = await view.locator('.txn-gr-picked').boundingBox()
    const seen = JSON.stringify({ drawing, list, zen })
    if (row.beside) expect(list.x >= drawing.x + drawing.width && list.y === drawing.y, `${context}: the list is beside the drawing ${seen}`).toBe(true)
    else expect(list.y >= drawing.y + drawing.height, `${context}: the list is under the drawing ${seen}`).toBe(true)
    for (const tab of await view.locator('.txn-graphs').getByRole('tab').all()) {
      await tab.click()
      await settled(page)
      const covered = await view.locator('.txn-graphs').boundingBox()
      expect(apart(covered, await view.locator('.txn-zen-control').boundingBox()), `${context}: zen covers nothing in ${await tab.textContent()}`).toBe(true)
    }
  },
  async key({ view, row, context }) {
    const key = view.locator('.txn-search-trigger kbd')
    await expect(key, context).toHaveText(row.text)
    const drawn = await key.evaluate((node) => { const style = getComputedStyle(node); return { border: parseFloat(style.borderTopWidth), transform: style.textTransform } })
    expect(drawn.border, `${context}: the key has an edge`).toBeGreaterThan(0)
    expect(drawn.transform, `${context}: the key keeps its capital`).toBe('none')
  },
}

for (const row of fixture.cases) {
  test(`reading view ${row.name}`, async ({ browser }, info) => {
    const window = await browser.newContext({ viewport: { width: row.width, height: row.height ?? 900 }, colorScheme: info.project.name })
    const page = await window.newPage()
    await page.goto(`${origin}/?fb=off&app=transcript&${row.query}&theme=${info.project.name}#inuse`)
    const view = page.locator('#inuse')
    await view.locator('.txn-app').scrollIntoViewIfNeeded()
    await page.evaluate(() => document.fonts.ready)
    await settled(page, { theme: info.project.name })
    await checks[row.kind]({ page, view, row, context: `${row.name} (${info.project.name})` })
    await window.close()
  })
}
