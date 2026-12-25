import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'

/* An open menu is inside the window at every width, and beside its button when it fits.
   Cases: scripts/testdata/menu-placement.yaml (+ .manifest.yaml). */
const CASES = 'scripts/testdata/menu-placement.yaml'
const REQUIRED = 'scripts/testdata/menu-placement.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { cases: 'requiredCaseNames' })
const INSET = 16
const pages = {
  demo: (row, theme) => `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}/?fb=off&app=transcript&${row.query}&theme=${theme}#inuse`,
  story: (row, theme) => `http://localhost:${process.env.JOURNEY_SB_PORT || 6017}/iframe.html?id=overlays-menu--at-the-edges&viewMode=story&globals=theme:${theme}`,
}
/* how far the menu's lined-up side is from the same side of its button */
const apart = {
  start: (box, button) => box.x - button.x,
  end: (box, button) => box.x + box.width - button.x - button.width,
}
const places = {
  inset: ({ box, width }) => box.x >= INSET && box.x + box.width <= width - INSET,
  stays: ({ box, button, row }) => Math.abs(apart[row.align](box, button)) <= 1,
}

for (const row of fixture.cases) {
  test(`menu placement: ${row.name}`, async ({ browser }, info) => {
    const theme = info.project.name, wrong = []
    for (const width of row.widths) {
      const window = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: theme })
      const page = await window.newPage()
      await page.goto(pages[row.on](row, theme))
      await page.evaluate(() => document.fonts.ready)
      await settled(page, { theme })
      if (row.opener) { await page.getByRole('button', { name: row.opener, exact: true }).click(); await settled(page) }
      const trigger = page.getByRole('button', { name: row.menu, exact: true }).filter({ visible: true })
      await trigger.scrollIntoViewIfNeeded()
      await trigger.click()
      const menu = page.getByRole('menu', { name: row.menu, exact: true })
      await expect(menu).toBeVisible()
      await settled(page)
      const box = await page.locator('.menu-pop').filter({ has: menu }).boundingBox(), button = await trigger.boundingBox()
      if (!places[row.place]({ box, button, row, width })) wrong.push(`${width}: the menu is ${Math.round(box.x)} to ${Math.round(box.x + box.width)}, its button ${Math.round(button.x)} to ${Math.round(button.x + button.width)}`)
      await window.close()
    }
    expect(wrong, `${row.name} (${theme}): ${row.place}`).toEqual([])
  })
}
