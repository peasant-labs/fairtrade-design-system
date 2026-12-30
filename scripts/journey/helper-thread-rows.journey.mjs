import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'

/* Helper-thread rows in a table. A title wraps and takes two lines at most, in a row and in an opened
   helper thread, so the table keeps to its box; and what is out of view in a table that has to scroll never widens the page.
   Cases: scripts/testdata/helper-thread-rows.yaml (+ .manifest.yaml). */
const FIXTURE = 'scripts/testdata/helper-thread-rows.yaml'
const MANIFEST = 'scripts/testdata/helper-thread-rows.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames', mutations: 'requiredMutationNames' })

async function failures(page, row) {
  const seen = await page.evaluate(() => {
    const scroller = document.querySelector('.tbl-scroll')
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      table: scroller.scrollWidth - scroller.clientWidth,
      commas: [...document.querySelectorAll('.helper-thread-sep')].map((comma) => {
        const words = document.createRange()
        words.setStart(comma.parentNode, 0)
        words.setEndBefore(comma)
        const at = comma.getBoundingClientRect(), before = [...words.getClientRects()].at(-1)
        return { text: comma.parentNode.textContent, gap: before.top < at.bottom && at.top < before.bottom ? at.left - before.right : Infinity }
      }),
      titles: [...document.querySelectorAll('.helper-thread-open')].map((title) => {
        const words = document.createRange()
        words.selectNodeContents(title)
        const box = title.getBoundingClientRect(), line = parseFloat(getComputedStyle(title).lineHeight)
        return { text: title.textContent, width: box.width, past: words.getBoundingClientRect().right - box.right, lines: title.clientHeight / line, uncut: title.scrollHeight / line }
      }),
    }
  })
  const wrong = []
  if (seen.page > 0) wrong.push(`the page scrolls sideways by ${seen.page}px`)
  if (!row.scrolls && seen.table > 0) wrong.push(`the table is ${seen.table}px wider than its box`)
  if (row.scrolls && seen.table <= 0) wrong.push('the table fits its box, so it proves nothing about the page')
  if (seen.commas.length === 0) wrong.push('no facts line has a comma, so it proves nothing about one')
  for (const { text, gap } of seen.commas) if (gap > 1) wrong.push(`"${text}" is ${gap}px from its comma`)
  if (seen.titles.length !== fixture.titles) wrong.push(`${seen.titles.length} titles are on the page`)
  if (!seen.titles.some(({ uncut }) => uncut > 2.5)) wrong.push('every title fits on two lines, so none proves the cut')
  for (const { text, width, past, lines } of seen.titles) {
    if (lines > 2.5) wrong.push(`"${text}" takes ${lines} lines`)
    if (past > 1) wrong.push(`"${text}" is cut off by ${past}px`)
    if (!row.scrolls && width < fixture.readable) wrong.push(`"${text}" has only ${width}px`)
  }
  return wrong
}

for (const row of fixture.cases) {
  test(`helper-thread rows: ${row.name}`, async ({ browser }, info) => {
    const theme = info.project.name
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: row.viewport, hasTouch: !!row.touch, isMobile: !!row.touch, colorScheme: theme })
    const page = await context.newPage()
    await page.goto(`/iframe.html?id=${fixture.story}&viewMode=story&globals=theme:${theme}&args=oneLine:${row.oneLine}`)
    await page.getByRole('button', { name: fixture.open }).click()
    await page.evaluate(() => document.fonts.ready)
    await settled(page, { theme })
    expect(await failures(page, row), `${row.name} (${theme})`).toEqual([])
    for (const mutation of fixture.mutations.filter((entry) => entry.case === row.name)) {
      const style = await page.addStyleTag({ content: mutation.css })
      await settled(page)
      const found = await failures(page, row)
      expect(found.some((line) => line.includes(mutation.expected)), `${mutation.name}: the check must report "${mutation.expected}", received ${JSON.stringify(found)}`).toBe(true)
      await style.evaluate((node) => node.remove())
      await settled(page)
    }
    await context.close()
  })
}

test('helper-thread rows: every mutation names a case', () => {
  const names = fixture.cases.map((row) => row.name)
  expect(fixture.mutations.map((entry) => entry.case).filter((name) => !names.includes(name))).toEqual([])
})
