import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'
import { assertMutationReported } from './mutations.mjs'

/* The consent summary says what a decision reveals and to whom, so its texts must be easy to read at
   every width: stacked on a phone, side by side from 480px. The dialog's buttons leave room above and
   below their words on one line or two, and one line has the standard button height.
   Cases: scripts/testdata/consent-summary.yaml (+ .manifest.yaml). */
const FIXTURE = 'scripts/testdata/consent-summary.yaml'
const MANIFEST = 'scripts/testdata/consent-summary.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { uses: 'requiredUseNames', layouts: 'requiredLayoutNames', mutations: 'requiredMutationNames', buttonMutations: 'requiredButtonMutationNames' })
const HEIGHT = 844
// the widest a phone is held upright; a wider window is a computer with a mouse
const PHONE_MAX = 479

const near = (a, b) => Math.abs(a - b) <= 1
const rowFailures = {
  stacked: ({ label, chip, key, text, left, right }) => [
    text.top < Math.max(chip.bottom, key.bottom) - 1 && `the text of "${label}" is not under its label`,
    (!near(text.left, left) || !near(text.right, right)) && `the text of "${label}" takes ${Math.round(text.width)}px of the row's ${Math.round(right - left)}px`,
    key.left < chip.right && `"${label}" covers its icon`,
  ],
  beside: ({ label, key, text }) => [
    (text.left < key.right || !near(text.top, key.top)) && `the text of "${label}" is not beside its label`,
  ],
}

/** What the dialog's buttons break, one line per breach, and how many lines the longest has. */
async function buttonsOf(page, use, touch) {
  const buttons = await page.locator('.cns-btn').evaluateAll((nodes) => nodes.map((node) => {
    const words = document.createRange()
    words.selectNodeContents([...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE))
    const outer = node.getBoundingClientRect(), text = words.getBoundingClientRect()
    return {
      label: node.textContent, height: outer.height, lines: new Set([...words.getClientRects()].map((line) => Math.round(line.top))).size,
      above: text.top - outer.top, below: outer.bottom - text.bottom,
    }
  }))
  const oneLine = touch ? fixture.button.touchHeight : fixture.button.mouseHeight
  const wrong = buttons.flatMap(({ label, height, lines, above, below }) => [
    Math.min(above, below) < fixture.button.room && `"${label}" has ${above.toFixed(1)}px above its words and ${below.toFixed(1)}px below`,
    lines === 1 && !near(height, oneLine) && `"${label}" is on one line and ${height.toFixed(1)}px high`,
  ]).filter(Boolean)
  if (buttons.length !== use.buttons) wrong.push(`the dialog has ${buttons.length} buttons`)
  return { wrong, lines: Math.max(0, ...buttons.map((button) => button.lines)) }
}

async function failuresOf(page, layout) {
  const { rows, wide } = await page.locator('.cns-summary').evaluate((summary) => {
    const box = (node) => node.getBoundingClientRect().toJSON()
    return {
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rows: [...summary.querySelectorAll('.cns-axis')].map((row) => {
        const style = getComputedStyle(row), outer = box(row), key = row.querySelector('.cns-axis-key')
        return {
          label: key.textContent, chip: box(row.querySelector('.cns-axis-chip')), key: box(key), text: box(row.querySelector('.cns-axis-val')),
          left: outer.left + Number.parseFloat(style.paddingLeft), right: outer.right - Number.parseFloat(style.paddingRight),
        }
      }),
    }
  })
  const wrong = rows.flatMap(rowFailures[layout.name]).filter(Boolean)
  if (rows.length < 2) wrong.push(`the summary has ${rows.length} rows`)
  if (wide > 0) wrong.push(`the page is ${wide}px wider than the window`)
  if (!rows.every((row) => near(row.text.left, rows[0].text.left))) wrong.push('the texts start at different edges')
  return wrong
}

for (const use of fixture.uses) for (const layout of fixture.layouts) {
  test(`consent summary: ${use.name}, ${layout.name}`, async ({ browser }, info) => {
    const theme = info.project.name
    for (const width of layout.widths) {
      const touch = width <= PHONE_MAX
      const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width, height: HEIGHT }, hasTouch: touch, isMobile: touch, colorScheme: theme })
      const page = await context.newPage()
      await page.goto(`/iframe.html?id=${use.story}&viewMode=story&globals=theme:${theme}`)
      if (use.opener) {
        // the story's own play opens and closes its dialog, so wait for the end of it
        await expect(page.locator('.cns-list-more')).toBeVisible()
        await settled(page, { theme })
        await page.getByRole('button', { name: use.opener, exact: true }).click()
      }
      await expect(page.locator('.cns-summary')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await settled(page, { theme })
      expect(await failuresOf(page, layout), `${use.name} at ${width} (${theme})`).toEqual([])
      for (const mutation of fixture.mutations.filter((entry) => entry.layout === layout.name)) {
        const style = await page.addStyleTag({ content: mutation.css })
        await settled(page)
        const found = await failuresOf(page, layout)
        expect(found.some((line) => line.includes(mutation.expected)), `${mutation.name}, ${use.name} at ${width}: the check must report "${mutation.expected}", received ${JSON.stringify(found)}`).toBe(true)
        await style.evaluate((node) => node.remove())
      }
      expect((await buttonsOf(page, use, touch)).wrong, `the buttons of ${use.name} at ${width} (${theme})`).toEqual([])
      if (use.buttons > 0) {
        const narrow = await page.addStyleTag({ content: fixture.button.narrow })
        await settled(page)
        const { wrong, lines } = await buttonsOf(page, use, touch)
        expect(wrong, `the buttons of ${use.name} at ${width}, held narrow`).toEqual([])
        expect(lines, 'the narrow buttons need a second line').toBeGreaterThan(1)
        for (const mutation of fixture.buttonMutations) {
          await assertMutationReported(page, mutation, { measure: async () => (await buttonsOf(page, use, touch)).wrong, expected: mutation.expected })
        }
        await narrow.evaluate((node) => node.remove())
      }
      await context.close()
    }
  })
}
