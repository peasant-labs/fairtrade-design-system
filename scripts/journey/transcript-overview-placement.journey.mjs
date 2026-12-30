/* Journey: where the session overview is mounted, on the built demo, both themes.
 *
 * Reads scripts/testdata/transcript-overview-placement.yaml (+ .manifest.yaml). On a compact viewer
 * the overview is a card, the first item of the transcript's scroller, so the chrome above the
 * stream is the header alone and a scroll down takes the card out of view. It starts closed, as one
 * line, and stays as the reader leaves it. On a wide viewer nothing stands above the conversation:
 * the overview is the first of the graphs. The partial-read line is checked at both widths, and a
 * change to the card's space must not move the turn being read. Named mutations prove the gate
 * fails for each reason.
 */
import { test, expect } from '@playwright/test'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { assertMutationReported } from './mutations.mjs'
import { settled } from './lib/settled.mjs'
import { openPlace, openGraph } from './places.mjs'
import { HoldAction, holdFailures, holdScreen } from './overview-hold.mjs'

const FIXTURE = 'scripts/testdata/transcript-overview-placement.yaml'
const MANIFEST = 'scripts/testdata/transcript-overview-placement.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.viewports.map((v) => v.name), manifest.requiredViewportNames, `${FIXTURE} viewports`)
assertExactNames(spec.holds.map((h) => h.name), manifest.requiredHoldNames, `${FIXTURE} holds`)
assertExactNames(spec.mutations.map((m) => m.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)

const Placement = Object.freeze({ Card: 'card', Graphs: 'graphs' })
for (const viewport of spec.viewports) {
  if (!Object.values(Placement).includes(viewport.placement)) throw new Error(`${FIXTURE} ${viewport.name}: placement must be one of ${Object.values(Placement).join(', ')}`)
}
for (const hold of spec.holds) {
  if (!Object.values(HoldAction).includes(hold.action)) throw new Error(`${FIXTURE} ${hold.name}: action must be one of ${Object.values(HoldAction).join(', ')}`)
}
const viewportNamed = (name) => {
  const found = spec.viewports.find((row) => row.name === name)
  if (!found) throw new Error(`${FIXTURE}: no viewport named ${name}`)
  return found
}

const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || 5180}`

/** In the page: where the overview sits, and what a scroll of the stream does to it. */
const measure = async () => {
  const overview = document.querySelector('#inuse .txn-overview')
  const stream = document.querySelector('#inuse .txn-stream')
  const header = document.querySelector('#inuse .txn-header')
  if (!overview || !stream || !header) return { mounted: false }
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const top = overview.getBoundingClientRect().top
  const facts = {
    mounted: true,
    count: document.querySelectorAll('#inuse .txn-overview').length,
    inStream: overview.parentElement === stream,
    // first in the DOM and drawn above every other item of the scroller
    firstInStream: stream.firstElementChild === overview && [...stream.children].every((child) => child === overview || child.getBoundingClientRect().height === 0 || child.getBoundingClientRect().top >= top),
    card: overview.classList.contains('txn-overview-card'),
    sideways: overview.scrollWidth - overview.clientWidth,
    // the pinned timeline is the viewer's own scroll chrome, there with or without the card
    chromeAboveStream: stream.getBoundingClientRect().top - header.getBoundingClientRect().top - (document.querySelector('#inuse .txn-sticky-disclosure')?.getBoundingClientRect().height ?? 0),
    headerHeight: header.getBoundingClientRect().height,
  }
  if (facts.inStream) {
    // from the top each time, so an earlier measure's scroll cannot shorten this one
    stream.scrollTop = 0
    await frame()
    const start = stream.scrollTop
    stream.scrollTop = overview.offsetHeight + stream.clientHeight / 2
    await frame()
    facts.scrolled = stream.scrollTop - start
    facts.cardHeight = overview.offsetHeight
    facts.cardBottomBelowStreamTop = overview.getBoundingClientRect().bottom - stream.getBoundingClientRect().top
    stream.scrollTop = start
    await frame()
  }
  return facts
}

const failuresFor = (facts, viewport) => {
  const where = `${viewport.name} ${viewport.width}px`
  if (!facts.mounted) return [`${where}: the overview, the stream or the header is missing`]
  const failures = []
  if (facts.count !== 1) failures.push(`${where}: the overview is mounted ${facts.count} times, not once`)
  if (facts.sideways > 0) failures.push(`${where}: the overview scrolls sideways by ${facts.sideways}px`)
  if (!facts.firstInStream) failures.push(`${where}: the overview is not the first item of the transcript scroller`)
  if (!facts.card) failures.push(`${where}: the overview is not drawn as a card`)
  if (facts.chromeAboveStream > facts.headerHeight + 1) failures.push(`${where}: ${facts.chromeAboveStream}px of chrome above the stream, more than the ${facts.headerHeight}px header`)
  if (facts.inStream && !(facts.scrolled >= facts.cardHeight)) failures.push(`${where}: the transcript scroller scrolled ${facts.scrolled}px, less than the ${facts.cardHeight}px card`)
  if (facts.inStream && facts.cardBottomBelowStreamTop > 0) failures.push(`${where}: the card stays in view after a scroll (${facts.cardBottomBelowStreamTop}px below the scroller top)`)
  return failures
}

const open = async (browser, viewport, theme, path = spec.screen.path) => {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.touch, isMobile: viewport.touch, colorScheme: theme, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(`${origin}/${path}&fb=off&theme=${theme}#inuse`)
  await expect(page.locator('#inuse .txn-stream')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await settled(page, { theme })
  return { context, page }
}

const resize = async (page, viewport, theme) => {
  await page.setViewportSize({ width: viewport.width, height: viewport.height })
  await settled(page, { theme })
}

for (const viewport of spec.viewports) {
  test(`transcript overview placement ${viewport.name}`, async ({ browser }, info) => {
    const { context, page } = await open(browser, viewport, info.project.name)
    if (viewport.placement === Placement.Graphs) {
      const view = page.locator('#inuse')
      await expect(view.locator('.txn-overview'), 'nothing of the overview stands above the conversation').toHaveCount(0)
      expect(await view.locator('.txn-stream').evaluate((stream) => stream.firstElementChild.getBoundingClientRect().top - stream.getBoundingClientRect().top), 'the first turn is at the top of the transcript').toBeLessThan(viewport.height / 4)
      await openPlace(view, 'graphs')
      await openGraph(view, 'overview')
      await expect(view.locator('.txn-overview')).toHaveCount(1)
      await context.close()
      return
    }
    const facts = await page.evaluate(measure)
    await info.attach(`${viewport.name}-overview`, { body: JSON.stringify(facts, null, 2), contentType: 'application/json' })
    const failures = failuresFor(facts, viewport)
    expect(failures, failures.join('\n')).toEqual([])
    await context.close()
  })
}

for (const name of spec.partial.viewports) test(`transcript overview placement partial read ${name}`, async ({ browser }, info) => {
  const viewport = viewportNamed(name)
  const { context, page } = await open(browser, viewport, info.project.name, spec.partial.path)
  await expect(page.locator('#inuse .txn-whole')).toHaveCount(1)
  // how much is here is said without a press
  await expect(page.locator('#inuse .txn-whole')).toContainText(spec.partial.says)
  await expect(page.locator('#inuse .txn-ov-toggle')).toHaveCount(0)
  // and said once: the turns bar leaves the count to this line
  const counts = await page.locator('#inuse .txn-center').evaluate((node) => node.innerText.match(/\d+ of \d+ turns/g) ?? [])
  expect(counts, 'the count of loaded turns is said once').toHaveLength(1)
  const facts = await page.evaluate(measure)
  // a wide viewer has its turns bar above the stream, with or without this line
  const failures = failuresFor(facts, viewport).filter((line) => !line.includes('scrolled') && !line.includes('stays in view') && !(viewport.placement === Placement.Graphs && line.includes('of chrome above')))
  expect(failures, failures.join('\n')).toEqual([])
  // the load button is reached by Tab from the transcript region, the card being its first stop
  const load = page.locator('#inuse .txn-whole button', { hasText: spec.partial.load })
  await page.locator('#inuse .txn-stream').focus()
  let reached = false
  for (let press = 0; press < spec.partial.tabs && !reached; press++) {
    await page.keyboard.press('Tab')
    reached = await load.evaluate((button) => button === document.activeElement)
  }
  expect(reached, `Tab from the stream must reach "${spec.partial.load}" within ${spec.partial.tabs} presses`).toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.locator('#inuse .txn-whole')).toHaveCount(0)
  if (viewport.placement === Placement.Card) {
    await expect(page.locator('#inuse .txn-ov-toggle')).toHaveAttribute('aria-expanded', 'false')
    expect(await page.evaluate(() => document.querySelector('#inuse .txn-stream').firstElementChild?.matches('.txn-overview-card'))).toBe(true)
  } else await expect(page.locator('#inuse .txn-overview')).toHaveCount(0)
  await context.close()
})

test('transcript overview placement closed card', async ({ browser }, info) => {
  const theme = info.project.name
  const viewport = viewportNamed(spec.closed.viewport)
  const { context, page } = await open(browser, viewport, theme)
  const card = page.locator('#inuse .txn-overview'), toggle = page.locator('#inuse .txn-ov-toggle')
  // it starts as one line, so the conversation is on the first screen
  await expect(card).toHaveClass(/txn-overview-line/)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(await card.evaluate((node) => node.offsetHeight), 'the closed card is one line').toBeLessThanOrEqual(spec.closed.height)
  await page.locator('#inuse').evaluate((node) => node.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await expect(page.locator('#inuse .txn-turn').first()).toBeInViewport()
  for (const [press, open] of [[spec.closed.show, true], [spec.closed.hide, false]]) {
    await page.getByRole('button', { name: press, exact: true }).click()
    await expect(toggle).toHaveAttribute('aria-expanded', String(open))
    const facts = await page.evaluate(measure)
    const failures = failuresFor(facts, viewport)
    expect(failures, failures.join('\n')).toEqual([])
    const off = await card.evaluate((node) => {
      const middle = (part) => { const words = document.createRange(); words.selectNodeContents([...node.querySelector(part).childNodes].find((child) => child.nodeType === Node.TEXT_NODE)); const { top, bottom } = words.getBoundingClientRect(); return (top + bottom) / 2 }
      return Math.abs(middle('.txn-ov-label') - middle('.txn-ov-toggle'))
    })
    expect(off, `${press}: the card's name and its ${press} button stand on one line`).toBeLessThanOrEqual(1)
    if (open) {
      const rows = await card.evaluate((node) => {
        const box = node.getBoundingClientRect(), style = getComputedStyle(node), end = box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)
        return [...node.querySelectorAll('.txn-ov-rows > li')].map((row) => ({
          says: row.textContent, past: Math.max(...[...row.children].map((part) => part.getBoundingClientRect().right)) - end, scale: row.querySelector('.txn-ov-scale')?.getBoundingClientRect().width ?? null }))
      })
      expect(rows.filter((row) => row.past > 1), 'no row runs into the padding of the card').toEqual([])
      expect(rows.filter((row) => row.scale !== null && row.scale < spec.closed.scale), 'a bar has room to be read').toEqual([])
      expect(rows.some((row) => row.scale !== null), 'the card compares with the usual session').toBe(true)
    }
    // a wide viewer has no card; back on a narrow one it is as the reader left it
    await resize(page, viewportNamed(spec.closed.through), theme)
    await expect(card).toHaveCount(0)
    await resize(page, viewport, theme)
    await expect(toggle, `${press}: it is as it was left after the resize`).toHaveAttribute('aria-expanded', String(open))
  }
  await context.close()
})

for (const hold of spec.holds) {
  test(`transcript overview placement holds the turn when ${hold.name}`, async ({ browser }, info) => {
    const theme = info.project.name
    const { viewport, path } = holdScreen(spec, hold)
    const { context, page } = await open(browser, viewport, theme, path)
    const failures = await holdFailures(page, hold, { theme })
    expect(failures, failures.join('\n')).toEqual([])
    await context.close()
  })
}

test('transcript overview placement mutations', async ({ browser }, info) => {
  const viewport = viewportNamed(spec.mutationViewport)
  const { context, page } = await open(browser, viewport, info.project.name)
  for (const mutation of spec.mutations) {
    await assertMutationReported(page, mutation, {
      clean: true,
      expected: mutation.expect,
      measure: async () => failuresFor(await page.evaluate(measure), viewport),
    })
  }
  await context.close()
})
