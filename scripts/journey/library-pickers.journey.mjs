import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'
import { PanelSide } from '../../src/ui/window-placement.js'

/* The "group by" and "columns" pickers above the transcript library table: an open panel stays inside
   the window and lets a reader reach its last choice, and a mark that is not chosen looks empty.
   Cases: scripts/testdata/library-pickers.yaml (+ .manifest.yaml). */
const FIXTURE = 'scripts/testdata/library-pickers.yaml'
const MANIFEST = 'scripts/testdata/library-pickers.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { panelCases: 'requiredPanelCaseNames', markCases: 'requiredMarkCaseNames', mutations: 'requiredMutationNames' })
const INSET = 16
// WCAG 1.4.11: the edge of a control against what is beside it
const EDGE_CONTRAST = 3
// a mark the browser does not draw has this computed `appearance`
const Appearance = Object.freeze({ None: 'none' })
const DESKTOP = { width: 1440, height: 900 }

async function openPicker(browser, info, row) {
  const theme = info.project.name, viewport = row.viewport ?? DESKTOP
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport, hasTouch: !!row.touch, isMobile: !!row.touch, colorScheme: theme })
  const page = await context.newPage()
  await page.goto(`/iframe.html?id=${fixture.story}&viewMode=story&globals=theme:${theme}`)
  const button = page.locator('.libt-pick-btn').filter({ hasText: row.picker })
  await expect(button).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // a table is taller than the window, so the page has room to scroll as it does in an app
  await page.addStyleTag({ content: `body { padding-block: ${row.top ?? 0}px 100vh !important; }` })
  await settled(page, { theme })
  await button.click()
  const panel = page.locator('.libt-pick-panel')
  await expect(panel).toBeVisible()
  await settled(page)
  return { context, page, button, panel, viewport }
}

async function panelFailures({ page, button, panel, viewport }, row) {
  const wrong = [], box = await panel.boundingBox(), trigger = await button.boundingBox()
  // a table wider than the page takes its buttons out of the window, and their panels with them
  const wide = await page.evaluate(() => document.documentElement.scrollWidth)
  if (wide > viewport.width) wrong.push(`the page is ${wide}px wide in a ${viewport.width}px window`)
  if (box.x < INSET - 1 || box.x + box.width > viewport.width - INSET + 1) wrong.push(`the panel runs from ${box.x} to ${box.x + box.width} across a ${viewport.width}px window`)
  if (box.y < INSET - 1 || box.y + box.height > viewport.height - INSET + 1) wrong.push(`the panel ends at ${box.y} and ${box.y + box.height} in a ${viewport.height}px window`)
  const side = box.y >= trigger.y + trigger.height ? PanelSide.Bottom : PanelSide.Top
  if (side.wire !== row.side) wrong.push(`the panel is ${side.label}`)
  if (side === PanelSide.Top && box.y + box.height > trigger.y) wrong.push('the panel covers its button')
  const scrolls = await panel.evaluate((node) => node.scrollHeight > node.clientHeight + 1)
  if (scrolls !== row.scrolls) wrong.push(`the panel ${scrolls ? 'scrolls' : 'does not scroll'}`)
  // a shortened panel cuts a row in two, so a reader sees that there is more
  const tops = await panel.locator('.libt-pick-row').evaluateAll((rows) => rows.map((node) => node.getBoundingClientRect().toJSON()))
  const edge = box.y + box.height
  if (scrolls && !tops.some((rect) => rect.top + rect.height / 4 < edge && rect.bottom - rect.height / 4 > edge)) wrong.push('the panel ends between two rows')
  // the keyboard reaches the last choice, and the panel brings it into view without moving the page
  const before = await page.evaluate(() => scrollY)
  const last = panel.locator('input').last()
  await last.focus()
  const at = await last.boundingBox()
  if (at.y < box.y || at.y + at.height > Math.min(box.y + box.height, viewport.height)) wrong.push(`the last choice is at ${at.y}, outside the panel`)
  if (await page.evaluate(() => scrollY) !== before) wrong.push('reaching the last choice scrolls the page')
  return wrong
}

async function markFailures({ panel }, row) {
  const mark = panel.locator(`input[type="${row.mark}"]:not(:checked)`).first()
  const seen = await mark.evaluate((node) => {
    const style = getComputedStyle(node), canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const rgba = (value) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = value; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data] }
    const luminance = (value) => {
      const [r, g, b] = rgba(value).map((part) => (part / 255 <= 0.03928 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ground = getComputedStyle(node.closest('.libt-pick-panel')).backgroundColor
    const [high, low] = [luminance(style.borderTopColor), luminance(ground)].sort((a, b) => b - a)
    const visible = rgba(style.borderTopColor)[3] === 255 && Number.parseFloat(style.borderTopWidth) >= 1
    return { fill: style.backgroundColor, ground, appearance: style.appearance, contrast: visible ? (high + 0.05) / (low + 0.05) : 1, disabled: node.disabled }
  })
  const wrong = []
  if (seen.disabled) wrong.push('the mark is disabled')
  if (seen.appearance !== Appearance.None) wrong.push('the browser draws the mark')
  if (seen.fill !== seen.ground) wrong.push(`an empty mark is filled with ${seen.fill}`)
  if (seen.contrast < EDGE_CONTRAST) wrong.push(`the edge has a contrast of ${seen.contrast.toFixed(2)}`)
  return wrong
}

const kinds = [[fixture.panelCases, panelFailures], [fixture.markCases, markFailures]]
for (const [rows, failures] of kinds) {
  for (const row of rows) {
    test(`library pickers: ${row.name}`, async ({ browser }, info) => {
      const opened = await openPicker(browser, info, row)
      expect(await failures(opened, row), `${row.name} (${info.project.name})`).toEqual([])
      for (const mutation of fixture.mutations.filter((entry) => entry.case === row.name)) {
        const style = await opened.page.addStyleTag({ content: mutation.css })
        await opened.panel.evaluate((node) => { node.scrollTop = 0 })
        await settled(opened.page)
        const found = await failures(opened, row)
        expect(found.some((line) => line.includes(mutation.expected)), `${mutation.name}: the check must report "${mutation.expected}", received ${JSON.stringify(found)}`).toBe(true)
        await style.evaluate((node) => node.remove())
      }
      await opened.context.close()
    })
  }
}

test('library pickers: every mutation names a case', () => {
  const names = kinds.flatMap(([rows]) => rows.map((row) => row.name))
  expect(fixture.mutations.map((entry) => entry.case).filter((name) => !names.includes(name))).toEqual([])
})
