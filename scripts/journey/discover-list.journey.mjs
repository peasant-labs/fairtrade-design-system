import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'

/* The public transcript list. The search field fills the line up to the filters button, a long handle
   or project name breaks inside its row, and a narrow list puts who, project and date under the
   title. The column names are for screen readers only, and a publisher's name is quieter than a
   title. A title is two lines at most, and a longer one has a button that shows the rest.
   The filters panel opens inside the window.
   Cases: scripts/testdata/discover-list-layout.yaml (+ .manifest.yaml). */
const FIXTURE = 'scripts/testdata/discover-list-layout.yaml'
const MANIFEST = 'scripts/testdata/discover-list-layout.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames', mutations: 'requiredMutationNames' })

async function layoutFailures(page, row) {
  const seen = await page.evaluate(() => {
    const box = (node) => node.getBoundingClientRect().toJSON()
    const scroller = document.querySelector('.tbl-scroll')
    const lineHeight = (line) => parseFloat(getComputedStyle(line.querySelector('.trow-title')).lineHeight)
    const linesOf = (line) => Math.round(line.querySelector('.trow-title > a').getBoundingClientRect().height / lineHeight(line))
    // how many lines the title would take uncut: the fonts differ between systems, so this is measured
    const linesUncut = (line) => {
      const title = line.querySelector('.trow-title > a')
      title.style.setProperty('-webkit-line-clamp', 'none', 'important')
      const lines = linesOf(line)
      title.style.removeProperty('-webkit-line-clamp')
      return lines
    }
    return {
      page: document.documentElement.scrollWidth, table: box(scroller), sideways: scroller.scrollWidth - scroller.clientWidth,
      search: box(document.querySelector('.cex-discover-search')), button: box(document.querySelector('.vmenu button')),
      heads: box(document.querySelector('.libt thead')), quiet: getComputedStyle(document.querySelector('.cex-from')).color,
      gap: parseFloat(getComputedStyle(document.querySelector('.cex-discover-tools')).columnGap),
      days: [...document.querySelectorAll('.cex-published')].map((node) => node.innerText.trim()),
      rows: [...document.querySelectorAll('.libt-row')].map((line) => ({
        id: line.dataset.rowKey, title: { ...box(line.querySelector('.trow-title')), lineHeight: lineHeight(line) },
        more: (line.querySelector('.trow-more')?.getClientRects().length ?? 0) > 0, lines: linesOf(line), uncut: linesUncut(line),
        whoLink: line.querySelector('.cex-who > a') && getComputedStyle(line.querySelector('.cex-who > a')).color,
        facts: [...line.querySelectorAll('.cex-who, .cex-from, .cex-published')].filter((node) => node.textContent && node.getClientRects().length)
          .map((node) => ({ text: node.textContent, box: box(node), lines: Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)) })),
      })),
    }
  })
  const wrong = []
  if (seen.page > row.viewport.width) wrong.push(`the page is ${seen.page}px wide in a ${row.viewport.width}px window`)
  if (seen.sideways > 0) wrong.push(`the table scrolls sideways by ${seen.sideways}px`)
  if (seen.button.top >= seen.search.bottom || seen.button.left < seen.search.right) wrong.push('the filters button is not beside the search field')
  const hole = seen.button.left - seen.search.right - seen.gap
  if (Math.abs(seen.search.left - seen.table.left) > 1 || hole > 1) wrong.push(`the search field leaves ${Math.round(hole)}px of its line empty`)
  if (seen.heads.width > 1 || seen.heads.height > 1) wrong.push(`the column names take ${Math.round(seen.heads.height)}px`)
  if (!(seen.rows.find(({ id }) => id === fixture.longTitle)?.uncut > 2)) wrong.push('the long title fits on two lines, so it proves nothing')
  if (seen.button.right > seen.table.right + 1) wrong.push('the filters button runs past the list')
  // the story's first row is from this year and its last from an earlier one
  if (/\d{4}$/.test(seen.days[0]) === row.narrow) wrong.push(`this year's day reads "${seen.days[0]}"`)
  if (!/, \d{4}$/.test(seen.days.at(-1))) wrong.push(`an earlier year's day reads "${seen.days.at(-1)}"`)
  for (const { id, title, facts, lines, uncut, more, whoLink } of seen.rows) {
    if (more !== uncut > 2) wrong.push(`the title of ${id} needs ${uncut} lines and ${more ? 'has' : 'lacks'} its button`)
    if (lines > 2) wrong.push(`the title of ${id} takes more than two lines: ${lines}`)
    if (whoLink !== null && whoLink !== seen.quiet) wrong.push(`the name on ${id} is not in the quiet colour: ${whoLink}`)
    if (facts.length === 0) wrong.push('a row says nothing under its title')
    for (const { text, box, lines } of facts) {
      if (!row.narrow && lines > Math.ceil(text.length / fixture.nameWidth)) wrong.push(`"${text}" breaks over ${lines} lines`)
      if (box.right > seen.table.right + 1) wrong.push(`"${text}" runs past the list`)
      if (row.narrow && box.top < title.bottom - 1) wrong.push(`"${text}" is not under the title`)
      if (!row.narrow && Math.abs(box.top - title.top) > title.lineHeight / 2) wrong.push(`"${text}" does not start on the title's first line`)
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
    // a screen reader keeps the column names, and the keyboard opens and closes a long title in place
    await expect(page.getByRole('columnheader')).toHaveText(fixture.said.columns)
    const long = page.locator(`.libt-row[data-row-key="${fixture.longTitle}"]`)
    const words = await long.locator('.trow-title > a').textContent()
    const height = async () => (await long.locator('.trow-title > a').boundingBox()).height
    const short = await height()
    await long.getByRole('link', { name: words }).focus()
    await page.keyboard.press('Tab')
    await expect(long.getByRole('button', { name: `${fixture.said.open}: ${words}`, exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(long.getByRole('button', { name: `${fixture.said.close}: ${words}`, exact: true })).toBeFocused()
    expect(await height(), 'the whole title is on the page').toBeGreaterThan(short)
    await page.keyboard.press('Enter')
    await expect(long.getByRole('button', { name: `${fixture.said.open}: ${words}`, exact: true })).toBeFocused()
    expect(await height(), 'the title is two lines again').toBe(short)
    await page.locator('.vmenu button').first().click()
    await settled(page)
    const panel = await page.locator('.vmenu .libt-pick-panel').boundingBox()
    expect(panel.x >= 0 && panel.x + panel.width <= row.viewport.width && panel.y >= 0 && panel.y + panel.height <= row.viewport.height, `the filters panel stays inside the window: ${JSON.stringify(panel)}`).toBe(true)
    // the button says how many are on: in words, or beside its icon where the words don't fit
    await page.locator('.vmenu .is-radio-dot').last().click()
    await page.locator('.vmenu .check-box').first().click()
    const button = page.getByRole('button', { name: fixture.said.twoFilters })
    await expect(button).toBeVisible()
    await expect(button.locator('.vmenu-count')).toBeVisible({ visible: row.narrow })
    await context.close()
  })
}
