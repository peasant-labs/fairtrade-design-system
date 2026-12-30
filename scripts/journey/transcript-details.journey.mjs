import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'
import { openPlace, openGraph } from './places.mjs'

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
  async rail({ page, view, row, context, go }) {
    const rows = () => view.locator('.txn-rail-left .txn-rail-turns').evaluate((list) => [...list.querySelectorAll('.txn-rail-turn')].map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect(), copy = node.querySelector('.txn-rail-turn-copy')
      return { held: node.matches('.txn-rail-turn-awaited'), box: { x, y: y - list.getBoundingClientRect().y, width }, height, lines: Math.round(copy.clientHeight / parseFloat(getComputedStyle(copy).lineHeight)), moves: node.getAnimations({ subtree: true }).length }
    }))
    const before = await rows(), held = before.filter((one) => one.held)
    expect(held.length, `${context}: rows hold the place of the turns to come`).toBeGreaterThan(0)
    expect(held.every((one) => one.moves === 0), `${context}: a held row stays still`).toBe(true)
    await go(row.after)
    if (row.press) { await view.locator(row.press).first().click(); await expect(view.locator('.txn-rail-left .txn-rail-turn:not(.txn-rail-turn-awaited)'), context).toHaveCount(before.length - held.length + 1); await settled(page) }
    const after = await rows(), seen = JSON.stringify({ before, after })
    expect(after.some((one) => one.held), `${context}: no held row stays once the turns are here ${seen}`).toBe(false)
    const first = before.findIndex((one) => one.held)
    expect(after.slice(0, first + 1).map((one) => one.box), `${context}: what the list showed keeps its place, and the next row takes the first held one ${seen}`).toEqual(before.slice(0, first + 1).map((one) => one.box))
    const twin = after.find((one) => one.lines === held[0].lines)
    expect(twin, `${context}: a real row has as many lines as a held one ${seen}`).toBeTruthy()
    expect(held.every((one) => Math.abs(one.height - twin.height) <= 1), `${context}: a held row is as tall as a real one ${seen}`).toBe(true)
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
    await openPlace(view, 'graphs')
    await openGraph(view, row.graph)
    const zen = await view.locator('.txn-zen-control').boundingBox()
    await view.locator('[data-mark]').first().click()
    await settled(page)
    const drawing = await view.locator('.txn-graphs > .tabpanel:visible').boundingBox(), list = await view.locator('.txn-gr-picked').boundingBox()
    const seen = JSON.stringify({ drawing, list, zen })
    if (row.beside) expect(list.x >= drawing.x + drawing.width && list.y === drawing.y, `${context}: the list is beside the drawing ${seen}`).toBe(true)
    else expect(list.y >= drawing.y + drawing.height, `${context}: the list is under the drawing ${seen}`).toBe(true)
    for (const name of row.graphs) {
      await openGraph(view, name)
      await settled(page)
      const covered = await view.locator('.txn-graphs').boundingBox()
      expect(apart(covered, await view.locator('.txn-zen-control').boundingBox()), `${context}: zen covers nothing in ${name}`).toBe(true)
    }
  },
  async handle({ page, view, row, context }) {
    const handle = view.locator('.txn-reader-handle'), grid = view.locator('.txn-body-grid')
    const toggles = { open: (side) => `.txn-rail-strip-${side} .txn-rail-reopen`, closed: (side) => `.txn-rail-${side} .txn-rail-collapse` }
    const setRail = async (side, state) => {
      if (await grid.getAttribute(`data-${side}-rail`) !== state) await view.locator(toggles[state](side)).click()
      await expect(grid).toHaveAttribute(`data-${side}-rail`, state)
    }
    const setRails = async (mix) => { const [turns, filters] = mix.split('/'); await setRail('left', turns); await setRail('right', filters); await settled(page) }
    if (row.drag) {
      await setRails('closed/closed')
      const from = await handle.boundingBox()
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
      await page.mouse.down()
      await page.mouse.move(from.x + from.width / 2 + row.drag, from.y + from.height / 2, { steps: 4 })
      await page.mouse.up()
    }
    const wrong = []
    for (const mix of row.rails) {
      await setRails(mix)
      if (row.noHandle?.includes(mix)) { if (await handle.count() > 0) wrong.push(`${mix}: a handle with no width to choose`); continue }
      const column = await view.locator('.txn-turnwrap-ledger').first().boundingBox(), at = await handle.boundingBox({ timeout: 2000 }).catch(() => null)
      const gap = at && at.x - (column.x + column.width)
      if (gap === null || Math.abs(gap) > 1) wrong.push(`${mix}: the column is ${Math.round(column.x)} to ${Math.round(column.x + column.width)}, the handle ${at ? `starts at ${Math.round(at.x)}` : 'is missing'}`)
    }
    expect(wrong, `${context}: the handle starts where the column ends`).toEqual([])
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
    const view = page.locator('#inuse')
    const go = async (query) => {
      await page.goto(`${origin}/?fb=off&app=transcript&${query}&theme=${info.project.name}#inuse`)
      await view.locator('.txn-app').scrollIntoViewIfNeeded()
      await page.evaluate(() => document.fonts.ready)
      await settled(page, { theme: info.project.name })
    }
    await go(row.query)
    await checks[row.kind]({ page, view, row, go, context: `${row.name} (${info.project.name})` })
    await window.close()
  })
}
