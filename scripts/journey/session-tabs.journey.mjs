import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { settled } from './lib/settled.mjs'
import { openPlace, expectPlace, openGraph, openFilters } from './places.mjs'

/* The tabs beside the trace on the built in-use demo, in both themes.
   Cases: scripts/testdata/session-tabs.yaml (+ .manifest.yaml). */
const CASES = 'scripts/testdata/session-tabs.yaml'
const REQUIRED = 'scripts/testdata/session-tabs.manifest.yaml'
const { fixture } = loadFixturePair(CASES, REQUIRED, { cases: 'requiredCaseNames' })
const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`
const inside = (box, frame) => box.y >= frame.y - 1 && box.y + Math.min(box.height, 24) <= frame.y + frame.height + 1

const checks = {
  async zen({ page, view, row, context }) {
    const zen = view.locator('.txn-zen-control')
    const seen = {}
    const look = async (name) => {
      await settled(page)
      const covers = await zen.evaluate((node) => {
        const at = node.getBoundingClientRect()
        return [...document.querySelectorAll('.txn-center :is(.txn-stream, .txn-highlights, .txn-diffs, .txn-files, .txn-annotations, .txn-list-empty, .txn-graphslot)')]
          .filter((list) => { const box = list.getBoundingClientRect(); return box.width > 0 && box.bottom > at.top && box.top < at.bottom && box.right > at.left && box.left < at.right }).map((list) => list.className)
      })
      expect(covers, `${context}: on ${name} the switch covers nothing`).toEqual([])
      await expect(view.locator('.txn-trace-head .txn-zen-control'), `${context}: on ${name} the switch is in the head`).toBeVisible()
      const [box, column] = [await zen.boundingBox(), await view.locator('.txn-center').boundingBox()]
      const head = await view.locator('.txn-trace-head').filter({ visible: true }).boundingBox()
      seen[name] = `${Math.round(column.x + column.width - box.x - box.width)} from the end, ${Math.round(box.y - head.y)} down a head of ${Math.round(head.height)}`
    }
    for (const name of row.tabs) { await openPlace(view, name); await look(name) }
    expect(new Set(Object.values(seen)).size, `${context}: one place on every tab ${JSON.stringify(seen)}`).toBe(1)
  },
  async click({ page, view, row, context }) {
    await openPlace(view, row.tab)
    const edited = row.row === 'last edited'
    const target = edited ? view.locator('.txn-file-cell').filter({ has: page.locator('.lucide-pencil') }).last() : view.locator('.txn-hl-card').filter({ hasText: row.row }).first()
    await expect(target, `${context}: ${row.tab} lists it`).toBeVisible()
    const path = edited ? (await target.getAttribute('aria-label')).split(', ')[0] : null
    await target.click()
    await expectPlace(view, row.opens, context)
    const landed = edited ? view.locator('.txn-fg-head').filter({ has: page.locator('.txn-fg-path', { hasText: path }) }).first() : view.locator(`#${row.turn}`)
    const frame = view.locator(edited ? '.txn-diffs' : '.txn-stream')
    await expect.poll(async () => inside(await landed.boundingBox(), await frame.boundingBox()), `${context}: what was clicked is in view`).toBe(true)
    if (edited) await expect(landed, `${context}: and has the focus`).toBeFocused()
  },
  async counts({ page, view, row, context }) {
    await openPlace(view, row.tab)
    await settled(page)
    const found = await view.locator('.txn-file-cell').evaluateAll((cells) => cells.map((cell) => {
      const at = (part) => cell.querySelector(part).getBoundingClientRect()
      const counts = cell.querySelector('.txn-file-counts'), icon = at('.lucide'), name = at('.txn-file-path'), box = cell.getBoundingClientRect()
      return { tall: counts.offsetHeight / parseFloat(getComputedStyle(counts).lineHeight), inside: at('.txn-file-counts').right <= box.right + 1, beside: name.left > icon.right && name.top < icon.bottom }
    }))
    expect(found.length, `${context}: there are files`).toBeGreaterThan(0)
    for (const file of found) { expect(file.tall, context).toBeLessThan(1.5); expect(file.inside && file.beside, context).toBe(true) }
  },
  async names({ page, view, row, context }) {
    await openPlace(view, row.tab)
    await settled(page)
    const found = await view.locator('.txn-diffs').evaluate((list, { deep, widths }) => {
      const paths = [...list.querySelectorAll('.txn-path')].map((path) => ({ name: path.querySelector('.txn-path-name'), folders: path.querySelector('.txn-path-folders') })).filter((path) => path.folders)
      const size = (node) => { const box = node.getBoundingClientRect(); return { width: box.width, height: box.height } }
      // a path deep enough that its folders are cut at every width
      for (const { folders } of paths) folders.querySelector('bdi').textContent = deep
      const whole = paths.map(({ name }) => { name.style.cssText = 'flex: none; white-space: nowrap; max-width: none'; const own = size(name); name.style.cssText = ''; return own })
      const broken = [], uncut = []
      for (const width of widths) {
        list.style.inlineSize = `${width}px`
        paths.forEach(({ name, folders }, at) => {
          const now = size(name)
          if (folders.scrollWidth <= folders.clientWidth) uncut.push(`${name.textContent} at ${width}`)
          if (now.width < whole[at].width || now.height > whole[at].height) broken.push(`${name.textContent} at ${width}: ${now.width} x ${now.height}, whole ${whole[at].width} x ${whole[at].height}`)
        })
      }
      return { names: paths.length, uncut, broken }
    }, row)
    expect(found.names, `${context}: there are paths with folders`).toBeGreaterThan(0)
    expect(found.uncut, `${context}: the folders give way at every width`).toEqual([])
    // a name even a little narrower than its text breaks after a letter
    expect(found.broken, `${context}: the name keeps its whole width, on one line`).toEqual([])
  },
  async cards({ page, view, row, context }) {
    await openPlace(view, row.tab)
    await settled(page)
    const found = await view.locator('.txn-hl-card').evaluateAll((cards, long) => {
      const out = [], squeezed = [], marks = [], heard = [], unbroken = { title: 0, sub: 0 }
      for (const card of cards) {
        const box = card.getBoundingClientRect(), side = card.querySelector('.txn-hl-side').getBoundingClientRect()
        const title = card.querySelector('.txn-hl-title'), mark = card.querySelector('.chip-err')
        if (mark?.checkVisibility()) marks.push(title.textContent)
        if (mark) heard.push([title, ...(mark.checkVisibility() && !mark.ariaHidden ? [mark] : [])].map((node) => node.textContent).join(' ').match(/\bfailed\b/g)?.length ?? 0)
        for (const part of Object.keys(unbroken)) {
          const node = card.querySelector(`.txn-hl-${part}`)
          if (!node) continue
          if (node.textContent.split(/\s/).some((word) => word.length >= long)) unbroken[part] += 1
          const text = document.createRange()
          text.selectNodeContents(node)
          for (const line of text.getClientRects()) if (line.right > (part === 'title' ? side.left : box.right) + 1) { out.push(node.textContent.slice(0, 40)); break }
          if (part === 'sub' && node.getBoundingClientRect().width < box.width * 0.7) squeezed.push(node.textContent.slice(0, 40))
        }
      }
      return { out, squeezed, marks, heard, unbroken }
    }, row.unbroken)
    expect(found.unbroken, `${context}: a title and a text have no place to break`).toEqual({ title: 1, sub: 1 })
    expect(found.out, `${context}: nothing runs past its card or under what is beside it`).toEqual([])
    expect(found.squeezed, `${context}: the text has the width of the card`).toEqual([])
    expect(found.marks, `${context}: the failed mark is where it says something, or there is room`).toEqual(row.marks)
    expect(found.heard, `${context}: a screen reader hears failed once for each`).toEqual([1, 1, 1])
  },
  async once({ view, row, context }) {
    await openPlace(view, row.tab)
    const titles = await view.locator('.txn-hl-title').allTextContents()
    expect(titles.map((title) => title.toLowerCase()), `${context}: the title stands alone`).toContain(row.row)
  },
  async strip({ page, view, row, context }) {
    await openFilters(page, view)
    await view.locator('.txn-rail-right .txn-checkrow').filter({ hasText: new RegExp(`^\\s*${row.off}`) }).click()
    await view.locator('.txn-rail-right .txn-rail-collapse').click()
    await settled(page)
    const count = view.locator('.txn-rail-strip-right .chipx-count')
    await expect(count, `${context}: it says how many are on`).toHaveText(row.says)
    const [box, strip] = [await count.boundingBox(), await view.locator('.txn-rail-strip-right').boundingBox()]
    expect(await count.evaluate((node) => getComputedStyle(node).writingMode), `${context}: the figure stands upright`).toBe('horizontal-tb')
    expect(box.x >= strip.x && box.x + box.width <= strip.x + strip.width, `${context}: it is inside the strip`).toBe(true)
  },
  async lists({ view, row, context }) {
    const lists = view.locator('.txn-stream .txn-md-list')
    await lists.first().scrollIntoViewIfNeeded()
    const found = await lists.evaluateAll((nodes) => nodes.map((list) => {
      const item = list.querySelector('li')
      return { marker: getComputedStyle(item).listStyleType, room: item.getBoundingClientRect().left - list.getBoundingClientRect().left }
    }))
    expect(found.map((list) => list.marker), `${context}: every list shows its markers`).toEqual(row.markers)
    for (const list of found) expect(list.room, `${context}: with room for them`).toBeGreaterThanOrEqual(16)
  },
  async labels({ page, view, row, context }) {
    await openPlace(view, 'graphs')
    await openGraph(view, row.graph)
    await settled(page)
    await view.locator('.txn-gr-svg').scrollIntoViewIfNeeded()
    const found = await view.locator('.txn-gr-svg').evaluate((svg) => {
      const crossed = [], names = [...svg.querySelectorAll('text')]
      let behind = 0
      for (const name of names) {
        const box = name.getBoundingClientRect()
        let through = false
        for (let x = box.left; x < box.right; x += 1) for (let y = box.top; y < box.bottom; y += 2) {
          const stack = document.elementsFromPoint(x, y), line = stack.findIndex((node) => node.matches('.txn-gr-line'))
          if (line < 0) continue
          const plate = stack.findIndex((node) => node.matches('.txn-gr-plate'))
          if (plate >= 0 && plate < line) behind += 1
          else through = true
        }
        if (through) crossed.push(name.textContent)
      }
      return { crossed, names: names.length, behind }
    })
    expect(found.names, `${context}: the graph has names`).toBeGreaterThan(0)
    expect(found.crossed, `${context}: no line shows through a name`).toEqual([])
    expect(found.behind, `${context}: a line does pass behind one, so the check looks at something`).toBeGreaterThan(0)
  },
}

for (const row of fixture.cases) {
  test(`session tabs: ${row.name}`, async ({ browser }, info) => {
    const window = await browser.newContext({ viewport: { width: row.width, height: 900 }, colorScheme: info.project.name })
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
