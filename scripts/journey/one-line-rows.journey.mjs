import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'

/* A transcript list with one line per row, and the view menu beside it. A wide table sets every
   figure on its title's own line; a table too narrow for columns puts the state and the figures under
   the title. The menu stays inside the window, applies a choice at once and stays open.
   Cases: scripts/testdata/one-line-rows.yaml (+ .manifest.yaml). */
const FIXTURE = 'scripts/testdata/one-line-rows.yaml'
const MANIFEST = 'scripts/testdata/one-line-rows.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { rowCases: 'requiredRowCaseNames', menuCases: 'requiredMenuCaseNames', mutations: 'requiredMutationNames' })
const INSET = 16
// a wrapped title narrower than this is hard to read
const READABLE = 150
const GAP = 40

async function openStory(browser, info, row) {
  const theme = info.project.name
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: row.viewport, hasTouch: !!row.touch, isMobile: !!row.touch, colorScheme: theme })
  const page = await context.newPage()
  await page.goto(`/iframe.html?id=${fixture.story}&viewMode=story&globals=theme:${theme}`)
  await expect(page.locator('.libt-row').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await settled(page, { theme })
  if (row.add) {
    await page.getByRole('button', { name: fixture.button.name, exact: true }).click()
    for (const column of row.add) await page.getByRole('checkbox', { name: column, exact: true }).check()
    await page.keyboard.press('Escape')
    await settled(page)
  }
  // the words that take the most room, in a row that also has a state
  if (row.long) {
    const line = page.locator('.libt-row', { hasText: fixture.long.row })
    if (await line.locator('.libt-name').count()) await line.locator('.libt-name').evaluate((node, words) => { node.textContent = words }, fixture.long.project)
    await line.locator('.trow-title > a').evaluate((node, words) => { node.textContent = words }, fixture.long.title)
    await settled(page)
  }
  return { context, page, row }
}

async function rowFailures({ page, row }) {
  const seen = await page.evaluate(() => {
    // an empty inline block's bottom edge is the baseline of the line it is on
    const baseline = (node) => {
      const probe = document.createElement('span')
      probe.style.cssText = 'display:inline-block;width:0;height:0'
      node.prepend(probe)
      const at = probe.getBoundingClientRect().bottom
      probe.remove()
      return at
    }
    const scroller = document.querySelector('.tbl-scroll')
    return {
      page: document.documentElement.scrollWidth, sideways: scroller.scrollWidth - scroller.clientWidth,
      heads: [...document.querySelectorAll('thead .tbl-th')].slice(1).map((cell) => {
        const text = document.createRange()
        text.selectNodeContents(cell)
        return { text: cell.textContent, slack: text.getBoundingClientRect().left - cell.getBoundingClientRect().left - parseFloat(getComputedStyle(cell).paddingInlineStart) }
      }),
      names: [...document.querySelectorAll('.libt-name')].map((node) => ({ text: node.textContent, lines: Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)) })),
      rows: [...document.querySelectorAll('.libt-row')].map((line) => {
        const title = line.querySelector('.trow-title'), state = line.querySelector('.pub-state-text')
        const figures = [...line.querySelectorAll('.tbl-td')].slice(1).filter((cell) => cell.getClientRects().length)
        return {
          mark: line.querySelector('.trow-mark').getBoundingClientRect().left,
          more: line.nextElementSibling?.matches('.libt-more') ? (() => { const text = document.createRange(); text.selectNodeContents(line.nextElementSibling.querySelector('td')); return text.getBoundingClientRect().left })() : null,
          spare: line.nextElementSibling?.matches('.libt-more') ? {
            above: parseFloat(getComputedStyle(line).paddingBottom) + parseFloat(getComputedStyle(line.querySelector('.tbl-td')).paddingBottom),
            under: parseFloat(getComputedStyle(line.nextElementSibling.querySelector('td')).paddingBottom),
          } : null,
          slack: figures.map((cell) => cell.querySelector('.tnum') && cell.querySelector('.tnum').getBoundingClientRect().left - cell.getBoundingClientRect().left - parseFloat(getComputedStyle(cell).paddingInlineStart)),
          titleLines: title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight), words: (() => { const text = document.createRange(); text.selectNodeContents(title); return text.getBoundingClientRect().width })(), room: title.parentElement.getBoundingClientRect().width,
          name: title.textContent, titleLine: baseline(title.querySelector('a')), title: title.getBoundingClientRect().toJSON(),
          state: state && { beside: !!state.closest('.trow'), width: state.getBoundingClientRect().width, line: baseline(state), top: state.getBoundingClientRect().top, lines: state.getClientRects().length && Math.round(state.getBoundingClientRect().height / parseFloat(getComputedStyle(state).lineHeight)) },
          figures: figures.map((cell) => ({ text: cell.innerText.trim(), line: baseline(cell.querySelector('.tnum') ?? cell), left: cell.getBoundingClientRect().left, top: cell.getBoundingClientRect().top })),
        }
      }),
    }
  })
  const wrong = []
  if (seen.page > row.viewport.width) wrong.push(`the page is ${seen.page}px wide in a ${row.viewport.width}px window`)
  if (seen.sideways > 0) wrong.push(`the table scrolls sideways by ${seen.sideways}px`)
  for (const name of seen.names) if (name.lines > 1) wrong.push(`the name ${name.text} breaks over ${name.lines} lines`)
  const nested = seen.rows.find((line) => line.name.startsWith(fixture.nested.row)), under = seen.rows.find((line) => line.name.startsWith(fixture.nested.under))
  if (Math.abs(nested.mark - under.title.left) > 1) wrong.push(`a nested row's mark is at ${nested.mark}, the title above it at ${under.title.left}`)
  for (const line of seen.rows) if (line.more !== null && Math.abs(line.more - line.title.left) > 1) wrong.push(`${line.name}: what belongs to it starts at ${line.more}, its title at ${line.title.left}`)
  for (const line of seen.rows) if (line.spare && line.spare.above !== line.spare.under) wrong.push(`${line.name}: what belongs to it has ${line.spare.above}px above and ${line.spare.under}px under`)
  for (const line of seen.rows) if (line.titleLines > 1.5 && line.title.width < READABLE) wrong.push(`${line.name}: its title has only ${line.title.width}px`)
  if (!row.narrow) for (const [index, head] of seen.heads.entries()) {
    const spare = Math.min(head.slack, ...seen.rows.map((line) => line.slack[index]))
    if (spare > 1) wrong.push(`the ${head.text} column is ${spare}px wider than what it holds`)
  }
  for (const line of seen.rows) {
    if (!row.narrow) {
      // a state beside a title stays on its line while both fit; else it goes under the title
      const under = line.state?.beside && line.state.top > line.title.bottom - 1
      if (line.state?.beside && !under && line.titleLines > 1.5) wrong.push(`${line.name}: its state takes room from its title`)
      if (under && line.titleLines < 1.5 && line.words + line.state.width + GAP < line.room) wrong.push(`${line.name}: its state is under the title, where it fits beside it`)
      const others = [...(line.state && !under ? [{ text: 'the state', line: line.state.line }] : []), ...line.figures]
      if (line.state?.lines > 1) wrong.push(`${line.name}: its state takes more than one line`)
      for (const part of others) if (Math.abs(part.line - line.titleLine) > 1) wrong.push(`${line.name}: "${part.text}" is ${part.line - line.titleLine}px off the title's line`)
      continue
    }
    if (line.state && line.state.top < line.title.bottom - 1) wrong.push(`${line.name}: the state is not under the title`)
    if (line.figures.some((part) => part.top < line.title.bottom - 1)) wrong.push(`${line.name}: a figure is not under the title`)
    if (Math.abs(line.figures[0].left - line.title.left) > 1) wrong.push(`${line.name}: the figures start at ${line.figures[0].left}, the title at ${line.title.left}`)
  }
  const expected = row.figures ?? (row.narrow ? ['1 turn', '4h ago'] : ['1', '—', '4h ago'])
  const read = seen.rows[0].figures.map((part) => part.text)
  if (read.join('|') !== expected.join('|')) wrong.push(`the figures read ${read.join(', ')}`)
  // the heads leave the screen on a phone, never the table
  if (await page.getByRole('columnheader', { name: fixture.head }).count() !== 1) wrong.push('the turns column has no head to announce')
  return wrong
}

async function menuFailures({ page, row }) {
  const wrong = [], panel = page.locator('.vmenu .libt-pick-panel')
  const box = await panel.boundingBox()
  if (box.x < INSET - 1 || box.x + box.width > row.viewport.width - INSET + 1) wrong.push(`the panel runs from ${box.x} to ${box.x + box.width} across a ${row.viewport.width}px window`)
  if (box.y + box.height > row.viewport.height - INSET + 1) wrong.push(`the panel ends at ${box.y + box.height} in a ${row.viewport.height}px window`)
  const name = panel.getByText(fixture.project.name, { exact: true })
  // innerText is the text as drawn, after the menu's own lowercase
  const drawn = await name.evaluate((node) => node.innerText)
  if (drawn !== fixture.project.name) wrong.push(`a project's name is drawn ${drawn}`)
  return wrong
}

for (const row of fixture.rowCases) {
  test(`one-line rows: ${row.name}`, async ({ browser }, info) => {
    const opened = await openStory(browser, info, row)
    await holds(opened, row, rowFailures, info)
    await opened.context.close()
  })
}

for (const row of fixture.menuCases) {
  test(`one-line rows: ${row.name}`, async ({ browser }, info) => {
    const opened = await openStory(browser, info, row), { page } = opened
    const button = page.getByRole('button', { name: fixture.button.name, exact: true })
    const words = await button.locator('.libt-pick-value').boundingBox()
    expect(words.width <= 1, 'the button shows only its icon').toBe(row.icon)
    await button.click()
    await settled(page)
    await holds(opened, row, menuFailures, info)

    // a choice applies at once and the menu stays open for the next one
    const column = page.getByRole('checkbox', { name: fixture.column.label })
    await column.check()
    await expect(page.locator('.libt-row').first()).toContainText(fixture.column.reader)
    await page.getByRole('checkbox', { name: fixture.project.name }).uncheck()
    await expect(page.getByRole('button', { name: fixture.button.narrowed })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('.libt-row')).toHaveCount(fixture.project.rowsWithout)
    await page.getByRole('button', { name: fixture.project.clear }).click()
    await expect(page.locator('.libt-row')).toHaveCount(0)
    await page.getByRole('button', { name: fixture.project.all }).click()
    await expect(page.locator('.libt-row')).toHaveCount(fixture.project.rows)
    await page.getByRole('checkbox', { name: fixture.project.name }).uncheck()
    await column.press('Escape')
    await expect(page.locator('.vmenu .libt-pick-panel')).toHaveCount(0)
    await expect(page.getByRole('button', { name: fixture.button.narrowed })).toBeFocused()
    expect(await rowFailures({ page, row: { ...row, narrow: row.icon } }).then((found) => found.filter((line) => !line.startsWith('the figures read')))).toEqual([])
    await opened.context.close()
  })
}

async function holds(opened, row, failures, info) {
  expect(await failures(opened), `${row.name} (${info.project.name})`).toEqual([])
  for (const mutation of fixture.mutations.filter((entry) => entry.case === row.name)) {
    const style = await opened.page.addStyleTag({ content: mutation.css })
    await settled(opened.page)
    const found = await failures(opened)
    expect(found.some((line) => line.includes(mutation.expected)), `${mutation.name}: the check must report "${mutation.expected}", received ${JSON.stringify(found)}`).toBe(true)
    await style.evaluate((node) => node.remove())
    await settled(opened.page)
  }
}

test('one-line rows: every mutation names a case', () => {
  const names = [...fixture.rowCases, ...fixture.menuCases].map((row) => row.name)
  expect(fixture.mutations.map((entry) => entry.case).filter((name) => !names.includes(name))).toEqual([])
})
