/* The overview band scrolls away into the transcript (on a phone it is a card at the top of the transcript), the search sits beside it and keeps the line being read, the graphs fit
   the room they have, and a note opens without moving the text. All of it is layout and native scrolling, which JSDOM cannot run. */
import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'

const CASES = 'scripts/testdata/transcript-overview-browser.yaml'
const REQUIRED = 'scripts/testdata/transcript-overview-browser.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { scrolls: 'requiredScrollNames', searches: 'requiredSearchNames', holds: 'requiredHoldNames', landings: 'requiredLandingNames', refusals: 'requiredRefusalNames', figures: 'requiredFigureNames', toolRows: 'requiredToolRowNames', graphs: 'requiredGraphNames', notes: 'requiredNoteNames', edges: 'requiredEdgeNames' })
// what the controls are called, stated once beside the cases
const { names } = fixture
const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`

async function open(page, theme, viewport, transcript = 'ledger-long') {
  await page.setViewportSize(viewport)
  await page.goto(`${origin}/?app=transcript&transcript=${transcript}&fb=off&theme=${theme}#inuse`)
  await expect(page.locator('.txn-app')).toHaveAttribute('data-theme', theme)
  await page.evaluate(async () => { await document.fonts.ready; document.getElementById('inuse').scrollIntoView({ block: 'start', behavior: 'instant' }) })
}
const place = (page) => page.evaluate(() => {
  const band = document.querySelector('.txn-page'), stream = document.querySelector('.txn-stream')
  // a compact viewer has no band to pass: its overview is a card inside the transcript
  if (!band.hasAttribute('data-band')) return { left: 0, stream: Math.round(stream.scrollTop), width: stream.clientWidth, past: true }
  return { left: Math.round(band.scrollHeight - band.clientHeight - band.scrollTop), stream: Math.round(stream.scrollTop), width: stream.clientWidth, past: band.hasAttribute('data-past') }
})

/** Nothing in the viewer has moved or changed size for a few frames. */
const settled = (page) => page.evaluate(() => new Promise((done) => {
  const app = document.querySelector('.txn-app'), stream = app.querySelector('.txn-stream')
  let last = '', still = 0
  const look = () => {
    const now = `${stream.scrollTop} ${stream.scrollHeight} ${stream.clientWidth} ${stream.getBoundingClientRect().top}`
    const moving = app.getAnimations({ subtree: true }).some((entry) => { const { endTime } = entry.effect.getComputedTiming(); return Number.isFinite(endTime) && entry.currentTime < endTime })
    still = now === last && !moving ? still + 1 : 0
    last = now
    if (still < 6) requestAnimationFrame(look)
    else done()
  }
  requestAnimationFrame(look)
}))

for (const row of fixture.scrolls) test(`transcript overview ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport)
  const overview = page.getByRole('region', { name: names.overview, exact: true })
  await expect(overview).toBeVisible()
  if (!row.band) {
    // the card is the transcript's first item and scrolls with the turns; there is no band to pass
    expect(await page.locator('.txn-page').getAttribute('data-band')).toBeNull()
    expect(await overview.evaluate((node) => node.parentElement.matches('.txn-stream') && !node.previousElementSibling)).toBe(true)
    const over = await page.locator('.txn-stream').boundingBox()
    await page.mouse.move(over.x + over.width / 2, over.y + 40)
    await expect.poll(async () => { await page.mouse.wheel(0, 300); return (await place(page)).stream }).toBeGreaterThan(await overview.evaluate((node) => node.offsetHeight))
    await expect(overview).not.toBeInViewport()
    // back by exactly as far, in one turn: a turn too many scrolls the demo page, and the viewer with it
    await settled(page)
    await page.mouse.wheel(0, -(await place(page)).stream)
    await expect.poll(async () => (await place(page)).stream).toBe(0)
    await expect(overview).toBeInViewport()
    await page.locator('.txn-strip-cell').nth(row.cell).click()
    await expect(page.locator(`#turn-${row.turn}`)).toBeInViewport()
    await expect(overview).not.toBeInViewport()
    return
  }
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
  await page.getByRole('textbox', { name: names.search, exact: true }).fill(row.query)
  const results = page.getByRole('complementary', { name: names.results }), stream = page.locator('.txn-stream')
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
  const box = page.getByRole('textbox', { name: names.search, exact: true }), count = page.locator('.txn-search-count')
  // only the place counts: the total can change when a match opens the part it is in
  const at = Number.parseInt(await count.innerText(), 10)
  await box.press('Enter')
  await expect(count).toHaveText(new RegExp(`^${at + 1} of`))
  await box.press('Shift+Enter')
  await expect(count).toHaveText(new RegExp(`^${at} of`))
  await box.press('Escape')
  await expect(page.locator('.txn-search-top')).toHaveCount(0)
  await expect(page.locator(`#turn-${row.turn}`)).toBeInViewport()
})

/** Reads down to a turn and remembers a character of the line at the reading point, 40% down. */
async function readAt(page, turn) {
  // past the band first: until it has gone, the transcript does not scroll
  await page.evaluate(() => { const band = document.querySelector('.txn-page'); if (band.hasAttribute('data-band')) band.scrollTop = band.scrollHeight })
  await expect.poll(async () => (await place(page)).past).toBe(true)
  await page.evaluate((at) => {
    const stream = document.querySelector('.txn-stream'), row = document.getElementById(`turn-${at}`)
    stream.scrollTop += row.getBoundingClientRect().top - stream.getBoundingClientRect().top - stream.clientHeight * 0.3
  }, turn)
  await settled(page)
  await page.evaluate((at) => {
    const view = document.querySelector('.txn-stream').getBoundingClientRect(), prose = document.querySelector(`#turn-${at} .txn-body`)
    for (const down of [0, 12, 24, -12, 40, -40]) {
      const found = document.caretPositionFromPoint(view.left + view.width / 2, view.top + view.height * 0.4 + down)
      if (found?.offsetNode.nodeType !== Node.TEXT_NODE || !prose.contains(found.offsetNode)) continue
      window.lineRead = document.createRange()
      window.lineRead.setStart(found.offsetNode, found.offset)
      return
    }
    throw new Error(`no text of turn ${at} at the reading point`)
  }, turn)
}
const lineTop = (page) => page.evaluate(() => { if (!window.lineRead.startContainer.isConnected) throw new Error('the line was drawn again'); return window.lineRead.getBoundingClientRect().top })

for (const row of fixture.holds) test(`transcript search holds the line ${row.name}`, async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: row.motion })
  await open(page, info.project.name, row.viewport)
  await readAt(page, row.turn)
  // measuring the borrowed room would set this and draw every turn again
  const column = () => page.locator('.txn-app').evaluate((app) => app.style.getPropertyValue('--txn-reader-width'))
  const from = await lineTop(page), wide = await column()
  for (const [key, open] of [['ControlOrMeta+f', 1], ['Escape', 0]]) {
    await page.keyboard.press(key)
    await expect(page.locator('.txn-search-top')).toHaveCount(open)
    await settled(page)
    expect(Math.abs(await lineTop(page) - from), `${key} moved the line`).toBeLessThanOrEqual(1)
    expect(await column()).toBe(wide)
  }
})

/** The turn the viewer says the reader is on: its counter, and the marked card of the user turns. */
const named = (page) => page.evaluate(() => ({
  counter: document.querySelector('.txn-progress').textContent,
  rail: document.querySelector('.txn-rail-turn[aria-current="true"] b')?.textContent ?? null,
}))

for (const row of fixture.landings) test(`transcript turn link lands ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport, `ledger-long&turn=${row.turn}${row.notes ? '' : '&notes=none'}`)
  const linked = { counter: row.counter, rail: row.rail }
  await settled(page)
  await expect(page.locator(`#turn-${row.turn}`)).toBeInViewport()
  await expect(page.locator('.txn-note').first()).toBeAttached({ attached: row.notes })
  expect(await named(page), 'the linked turn is named').toEqual(linked)
  // a narrower window wraps every line again and moves the transcript; the reader has still not scrolled
  await page.setViewportSize({ ...row.viewport, width: row.viewport.width - 40 })
  await settled(page)
  expect(await named(page), 'the page settling does not name another turn').toEqual(linked)
  const stream = await page.locator('.txn-stream').boundingBox()
  await page.mouse.move(stream.x + stream.width / 2, stream.y + 60)
  await page.mouse.wheel(0, row.wheel)
  await expect.poll(async () => (await named(page)).counter, { message: 'the reader scrolls on' }).not.toBe(row.counter)
})

for (const row of fixture.refusals) test(`transcript refused note holds the line ${row.name}`, async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: row.motion })
  await open(page, info.project.name, row.viewport, 'ledger-long&notes=refused')
  await readAt(page, row.turn)
  await page.locator(`[data-note-turn="${row.turn}"]`).click()
  await page.getByRole('textbox', { name: names.note, exact: true }).fill('do not lose me')
  await page.locator('.txn-note').getByRole('button', { name: names.save, exact: true }).click()
  if (row.inTools) await page.getByRole('button', { name: names.tools, exact: true }).click()
  await page.getByRole('button', { name: row.inTools ? names.notes : names.notesCount, exact: true }).click()
  await expect(page.locator('.txn-note')).toHaveCount(0)
  await settled(page)
  await readAt(page, row.turn)
  const from = await lineTop(page)
  // the margin is still closed here, so what follows measures the refusal opening it
  await expect(page.locator('.txn-note')).toHaveCount(0)
  await expect(page.locator('.txn-note [role="alert"]')).toBeAttached()
  await settled(page)
  expect(Math.abs(await lineTop(page) - from), 'the refusal moved the line').toBeLessThanOrEqual(1)
})

for (const row of fixture.figures) test(`transcript header figures ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport, row.transcript)
  await page.evaluate(() => document.fonts.ready)
  const figures = await page.locator('.txn-meta .metaitem').evaluateAll((all) => all.map((figure) => {
    const { top, height } = figure.getBoundingClientRect()
    return { opens: figure.matches('.term'), top, height }
  }))
  expect(figures.filter((figure) => figure.opens), 'figures that open a definition').toHaveLength(row.definitions)
  for (const { top, height } of figures) {
    expect(Math.abs(top - figures[0].top), 'one line').toBeLessThanOrEqual(0.5)
    expect(Math.abs(height - figures[0].height), 'one height').toBeLessThanOrEqual(0.5)
  }
})

for (const row of fixture.toolRows) test(`transcript tool rows ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport, row.transcript)
  await expect(page.locator('.txn-tc-head:visible').first()).toBeVisible()
  const faults = await page.evaluate(() => [...document.querySelectorAll('.txn-tc-head')].filter((head) => head.clientWidth > 0).flatMap((head) => {
    const kind = head.querySelector('.kind')
    return [
      head.scrollWidth > head.clientWidth + 1 && `${kind.innerText} is ${head.scrollWidth} in ${head.clientWidth}`,
      kind.clientWidth < kind.scrollWidth - 1 && `the name ${kind.innerText} is cut`,
    ].filter(Boolean)
  }))
  expect(faults).toEqual([])
})

for (const row of fixture.graphs) test(`transcript graphs ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport)
  if (row.inTools) await page.getByRole('button', { name: names.tools, exact: true }).click()
  await page.getByRole('button', { name: names.graphs, exact: true }).click()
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

for (const row of fixture.notes) test(`transcript notes ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport)
  const stream = page.locator('.txn-stream'), turn = page.locator(`#turn-${row.turn}`)
  await page.locator('.txn-strip-cell').nth(17).click()
  await expect(turn).toBeInViewport()
  const card = page.locator('button.txn-note', { hasText: row.note })
  await card.scrollIntoViewIfNeeded()
  // the text a note is about does not move or change width when the note opens beside it
  const from = await turn.evaluate((node) => { const box = node.getBoundingClientRect(), view = document.querySelector('.txn-stream'); return { top: Math.round(box.top + view.scrollTop), width: Math.round(box.width) } })
  await card.click()
  const note = page.getByRole('region', { name: `${names.note} on ${row.note}` })
  await expect(note).toBeInViewport()
  const now = await turn.evaluate((node) => { const box = node.getBoundingClientRect(), view = document.querySelector('.txn-stream'); return { top: Math.round(box.top + view.scrollTop), width: Math.round(box.width) } })
  expect(now).toEqual(from)
  const text = await turn.boundingBox(), margin = await note.boundingBox()
  if (row.beside) expect(margin.x).toBeGreaterThanOrEqual(text.x + text.width)
  else expect(margin.y).toBeGreaterThanOrEqual(text.y + text.height - 1)
  await note.getByRole('button', { name: names.edit }).click()
  const editor = page.getByRole('textbox', { name: names.note, exact: true })
  await expect(editor).toBeFocused()
  await editor.fill(Array.from({ length: 24 }, (_, line) => `line ${line}`).join('\n'))
  // a note that grows pushes the next one down, and nothing in it is cut off
  await expect.poll(() => page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.txn-note')].map((node) => node.getBoundingClientRect())
    return boxes.slice(1).filter((box, index) => box.top < boxes[index].bottom).length
  })).toBe(0)
  expect(await page.evaluate(() => {
    const open = document.querySelector('.txn-note.is-open'), edge = open.getBoundingClientRect()
    return [...open.querySelectorAll('*')].filter((node) => node.getBoundingClientRect().right > edge.right + 1).map((node) => node.className || node.tagName)
  })).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  if (row.inTools) await page.getByRole('button', { name: names.tools, exact: true }).click()
  await page.getByRole('button', { name: row.inTools ? names.notes : names.notesCount, exact: true }).click()
  await expect(page.locator('.txn-note')).toHaveCount(0)
  await expect(stream).toBeVisible()
})

for (const row of fixture.edges) test(`transcript turns share one edge with notes open ${row.name}`, async ({ page }, info) => {
  await open(page, info.project.name, row.viewport)
  await expect(page.locator('button.txn-note').first()).toBeAttached()
  if (row.zen) await page.getByRole('button', { name: names.zen, exact: true }).click()
  await settled(page)
  const boxes = await page.locator('.txn-stream .txn-turnrow').evaluateAll((rows) => rows.map((node) => { const { left, width } = node.getBoundingClientRect(); return `${Math.round(left)}+${Math.round(width)}` }))
  expect(boxes.length).toBeGreaterThan(1)
  // short and long turns start at one place and are equally wide, whatever they say
  expect([...new Set(boxes)]).toHaveLength(1)
})
