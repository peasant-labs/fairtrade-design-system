import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'

/* The public transcript list. The search field and the filters button share a line at every size, a
   long handle or project name breaks inside its row, and a narrow list puts who, project and date
   under the title. The filters panel opens inside the window.
   Cases: scripts/testdata/discover-list-layout.yaml (+ .manifest.yaml). */
const FIXTURE = 'scripts/testdata/discover-list-layout.yaml'
const MANIFEST = 'scripts/testdata/discover-list-layout.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames', mutations: 'requiredMutationNames' })

async function layoutFailures(page, row) {
  const seen = await page.evaluate(() => {
    const box = (node) => node.getBoundingClientRect().toJSON()
    const scroller = document.querySelector('.tbl-scroll')
    return {
      page: document.documentElement.scrollWidth, table: box(scroller), sideways: scroller.scrollWidth - scroller.clientWidth,
      search: box(document.querySelector('.cex-discover-search')), button: box(document.querySelector('.vmenu button')),
      days: [...document.querySelectorAll('.cex-published')].map((node) => node.innerText.trim()),
      rows: [...document.querySelectorAll('.libt-row')].map((line) => ({
        title: box(line.querySelector('.trow-title')),
        facts: [...line.querySelectorAll('.cex-who, .cex-from, .cex-published')].filter((node) => node.textContent && node.getClientRects().length)
          .map((node) => ({ text: node.textContent, box: box(node) })),
      })),
    }
  })
  const wrong = []
  if (seen.page > row.viewport.width) wrong.push(`the page is ${seen.page}px wide in a ${row.viewport.width}px window`)
  if (seen.sideways > 0) wrong.push(`the table scrolls sideways by ${seen.sideways}px`)
  if (seen.button.top >= seen.search.bottom || seen.button.left < seen.search.right) wrong.push('the filters button is not beside the search field')
  if (seen.button.right > seen.table.right + 1) wrong.push('the filters button runs past the list')
  // the story's first row is from this year and its last from an earlier one
  if (/\d{4}$/.test(seen.days[0]) === row.narrow) wrong.push(`this year's day reads "${seen.days[0]}"`)
  if (!/, \d{4}$/.test(seen.days.at(-1))) wrong.push(`an earlier year's day reads "${seen.days.at(-1)}"`)
  for (const { title, facts } of seen.rows) {
    if (facts.length === 0) wrong.push('a row says nothing under its title')
    for (const { text, box } of facts) {
      if (box.right > seen.table.right + 1) wrong.push(`"${text}" runs past the list`)
      if (row.narrow && box.top < title.bottom - 1) wrong.push(`"${text}" is not under the title`)
      if (!row.narrow && box.top >= title.bottom) wrong.push(`"${text}" is not on the title's line`)
    }
  }
  return wrong
}

for (const row of fixture.cases) {
  test(`discover list: ${row.name}`, async ({ browser }, info) => {
    const theme = info.project.name
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: row.viewport, hasTouch: !!row.touch, isMobile: !!row.touch, colorScheme: theme })
    const page = await context.newPage()
    await page.goto(`/iframe.html?id=${fixture.story}&viewMode=story&globals=theme:${theme}`)
    await expect(page.locator('.libt-row').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await settled(page, { theme })
    expect(await layoutFailures(page, row)).toEqual([])
    for (const mutation of fixture.mutations.filter((entry) => entry.case === row.name)) {
      const style = await page.addStyleTag({ content: mutation.css })
      await settled(page)
      const found = await layoutFailures(page, row)
      expect(found.some((line) => line.includes(mutation.expected)), `${mutation.name}: the check must report "${mutation.expected}", received ${JSON.stringify(found)}`).toBe(true)
      await style.evaluate((node) => node.remove())
      await settled(page)
    }
    await page.locator('.vmenu button').first().click()
    await settled(page)
    const panel = await page.locator('.vmenu .libt-pick-panel').boundingBox()
    expect(panel.x >= 0 && panel.x + panel.width <= row.viewport.width && panel.y >= 0 && panel.y + panel.height <= row.viewport.height, `the filters panel stays inside the window: ${JSON.stringify(panel)}`).toBe(true)
    // the button says how many are on: in words, or beside its icon where the words don't fit
    await page.locator('.vmenu .is-radio-dot').last().click()
    await page.locator('.vmenu .check-box').first().click()
    const button = page.getByRole('button', { name: 'filters: 2 on' })
    await expect(button).toBeVisible()
    await expect(button.locator('.vmenu-count')).toBeVisible({ visible: row.narrow })
    await context.close()
  })
}
