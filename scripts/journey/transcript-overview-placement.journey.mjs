/* Journey: where the session overview is mounted, on the built demo, both themes.
 *
 * Reads scripts/testdata/transcript-overview-placement.yaml (+ .manifest.yaml). On a compact viewer
 * the overview is a card, the first item of the transcript's scroller, so the chrome above the
 * stream is the header alone and a scroll down takes the card out of view. On a wide viewer it stays
 * the band above the body. The partial-read line and the folded card are checked too, and a change
 * to the card's space must not move the turn being read. Named mutations prove the gate fails for
 * each reason.
 */
import { test, expect } from '@playwright/test'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { assertMutationReported } from './mutations.mjs'
import { settled } from './lib/settled.mjs'

const FIXTURE = 'scripts/testdata/transcript-overview-placement.yaml'
const MANIFEST = 'scripts/testdata/transcript-overview-placement.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(spec.viewports.map((v) => v.name), manifest.requiredViewportNames, `${FIXTURE} viewports`)
assertExactNames(spec.holds.map((h) => h.name), manifest.requiredHoldNames, `${FIXTURE} holds`)
assertExactNames(spec.mutations.map((m) => m.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)

const Placement = Object.freeze({ Card: 'card', Band: 'band' })
const HoldAction = Object.freeze({ Search: 'search', Fold: 'fold' })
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
  const page = document.querySelector('#inuse .txn-page')
  const header = document.querySelector('#inuse .txn-header')
  if (!overview || !stream || !page || !header) return { mounted: false }
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const top = overview.getBoundingClientRect().top
  const facts = {
    mounted: true,
    count: document.querySelectorAll('#inuse .txn-overview').length,
    inStream: overview.parentElement === stream,
    // first in the DOM and drawn above every other item of the scroller
    firstInStream: stream.firstElementChild === overview && [...stream.children].every((child) => child === overview || child.getBoundingClientRect().height === 0 || child.getBoundingClientRect().top >= top),
    inPage: overview.parentElement === page,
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
  if (!facts.mounted) return [`${where}: the overview, the stream, the page or the header is missing`]
  const failures = []
  if (facts.count !== 1) failures.push(`${where}: the overview is mounted ${facts.count} times, not once`)
  if (facts.sideways > 0) failures.push(`${where}: the overview scrolls sideways by ${facts.sideways}px`)
  if (viewport.placement === Placement.Card) {
    if (!facts.firstInStream) failures.push(`${where}: the overview is not the first item of the transcript scroller`)
    if (!facts.card) failures.push(`${where}: the overview is not drawn as a card`)
    if (facts.chromeAboveStream > facts.headerHeight + 1) failures.push(`${where}: ${facts.chromeAboveStream}px of chrome above the stream, more than the ${facts.headerHeight}px header`)
    if (facts.inStream && !(facts.scrolled >= facts.cardHeight)) failures.push(`${where}: the transcript scroller scrolled ${facts.scrolled}px, less than the ${facts.cardHeight}px card`)
    if (facts.inStream && facts.cardBottomBelowStreamTop > 0) failures.push(`${where}: the card stays in view after a scroll (${facts.cardBottomBelowStreamTop}px below the scroller top)`)
  } else {
    if (!facts.inPage) failures.push(`${where}: the overview is not the band above the body`)
    if (facts.inStream || facts.card) failures.push(`${where}: the overview moved into the transcript scroller`)
  }
  return failures
}

const open = async (browser, viewport, theme, path = spec.screen.path) => {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.touch, isMobile: viewport.touch, colorScheme: theme, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(`${origin}/${path}&fb=off&theme=${theme}#inuse`)
  await expect(page.locator('#inuse .txn-overview')).toBeVisible()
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
    const facts = await page.evaluate(measure)
    await info.attach(`${viewport.name}-overview`, { body: JSON.stringify(facts, null, 2), contentType: 'application/json' })
    const failures = failuresFor(facts, viewport)
    expect(failures, failures.join('\n')).toEqual([])
    await context.close()
  })
}

test('transcript overview placement partial read', async ({ browser }, info) => {
  const viewport = viewportNamed(spec.partial.viewport)
  const { context, page } = await open(browser, viewport, info.project.name, spec.partial.path)
  await expect(page.locator('#inuse .txn-whole')).toHaveCount(1)
  const facts = await page.evaluate(measure)
  const failures = failuresFor(facts, { ...viewport, placement: Placement.Card }).filter((line) => !line.includes('scrolled') && !line.includes('stays in view'))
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
  await expect(page.locator('#inuse .txn-overview')).not.toHaveClass(/txn-overview-line/)
  expect(await page.evaluate(() => document.querySelector('#inuse .txn-stream').firstElementChild?.matches('.txn-overview-card'))).toBe(true)
  await context.close()
})

test('transcript overview placement collapsed card', async ({ browser }, info) => {
  const theme = info.project.name
  const viewport = viewportNamed(spec.collapsed.viewport)
  const { context, page } = await open(browser, viewport, theme)
  await page.getByRole('button', { name: spec.collapsed.hide, exact: true }).click()
  await expect(page.locator('#inuse .txn-overview')).toHaveClass(/txn-overview-line/)
  const facts = await page.evaluate(measure)
  const failures = failuresFor(facts, viewport).filter((line) => !line.includes('scrolled'))
  expect(failures, failures.join('\n')).toEqual([])
  for (const name of spec.collapsed.through) {
    const through = viewportNamed(name)
    await resize(page, through, theme)
    await expect(page.locator('#inuse .txn-ov-toggle'), `${name}: the fold survives the resize`).toHaveAttribute('aria-expanded', 'false')
    expect(await page.evaluate(() => document.querySelector('#inuse .txn-overview').classList.contains('txn-overview-card')), `${name}: the card follows the width`).toBe(through.placement === Placement.Card)
  }
  await context.close()
})

/** In the page: the first turn whose top is inside the stream, and its top in the viewer (the page
    around the demo can scroll, so the viewer is the frame). */
const readingTurn = (id) => {
  const stream = document.querySelector('#inuse .txn-stream')
  const app = document.querySelector('#inuse .txn-app').getBoundingClientRect()
  const view = stream.getBoundingClientRect()
  const turn = id ? document.getElementById(id) : [...stream.querySelectorAll('[id^="turn-"]')].find((node) => node.getBoundingClientRect().top >= view.top)
  return turn ? { id: turn.id, top: turn.getBoundingClientRect().top - app.top } : null
}

const press = async (page, selector) => {
  await page.locator(selector).evaluate((node) => node.focus({ preventScroll: true }))
  await page.keyboard.press('Enter')
}

for (const hold of spec.holds) {
  test(`transcript overview placement holds the turn when ${hold.name}`, async ({ browser }, info) => {
    const theme = info.project.name
    const viewport = viewportNamed(spec.mutationViewport)
    const { context, page } = await open(browser, viewport, theme)
    /* Chromium's scroll anchoring would hold the turn by itself; Safari on a phone has none. Turn it
       off, so what holds the turn is the viewer's own correction. */
    await page.addStyleTag({ content: '#inuse .txn-stream, #inuse .txn-stream * { overflow-anchor: none !important; }' })
    await page.evaluate((scroll) => {
      const stream = document.querySelector('#inuse .txn-stream'), card = stream.querySelector('.txn-overview-card')
      stream.scrollTop = scroll === 'past' ? card.offsetHeight + stream.clientHeight / 2 : Number(scroll)
    }, hold.scroll)
    await settled(page, { theme })
    const from = await page.evaluate(readingTurn, null)
    expect(from, 'a turn must be in the stream').not.toBeNull()
    const steps = hold.action === HoldAction.Search
      ? [async () => { await page.locator('#inuse .txn-search-trigger').click(); await expect(page.locator('#inuse .txn-overview')).toHaveCount(0) },
         async () => { await page.keyboard.press('Escape'); await expect(page.locator('#inuse .txn-overview')).toHaveCount(1) }]
      // the toggle is out of view, so it is pressed from the keyboard without scrolling to it
      : [async () => { await press(page, '#inuse .txn-ov-toggle'); await expect(page.locator('#inuse .txn-overview')).toHaveClass(/txn-overview-line/) },
         async () => { await press(page, '#inuse .txn-ov-toggle'); await expect(page.locator('#inuse .txn-overview')).not.toHaveClass(/txn-overview-line/) }]
    for (const [index, step] of steps.entries()) {
      await step()
      await settled(page, { theme })
      const now = await page.evaluate(readingTurn, from.id)
      expect(Math.abs(now.top - from.top), `${hold.name}, step ${index + 1}: ${from.id} moved from ${from.top} to ${now.top}`).toBeLessThanOrEqual(hold.tolerance)
    }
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
