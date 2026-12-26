/* Journey: where the session overview is mounted, on the built demo, both themes.
 *
 * Reads scripts/testdata/transcript-overview-placement.yaml (+ .manifest.yaml). On a compact viewer
 * the overview is a card, the first child of the transcript's scroller, so the chrome above the
 * stream is the header alone and a scroll down takes the card out of view. On a wide viewer it stays
 * the band above the body. A named CSS mutation proves the gate fails for that reason.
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
assertExactNames(spec.mutations.map((m) => m.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)

const Placement = Object.freeze({ Card: 'card', Band: 'band' })
for (const viewport of spec.viewports) {
  if (!Object.values(Placement).includes(viewport.placement)) throw new Error(`${FIXTURE} ${viewport.name}: placement must be one of ${Object.values(Placement).join(', ')}`)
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
  const facts = {
    mounted: true,
    count: document.querySelectorAll('#inuse .txn-overview').length,
    inStream: overview.parentElement === stream,
    firstInStream: stream.firstElementChild === overview,
    inPage: overview.parentElement === page,
    card: overview.classList.contains('txn-overview-card'),
    chromeAboveStream: stream.getBoundingClientRect().top - header.getBoundingClientRect().top,
    headerHeight: header.getBoundingClientRect().height,
  }
  if (facts.inStream) {
    const start = stream.scrollTop
    stream.scrollTop = overview.offsetHeight + stream.clientHeight / 2
    await frame()
    facts.scrolled = stream.scrollTop - start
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
  if (viewport.placement === Placement.Card) {
    if (!facts.firstInStream) failures.push(`${where}: the overview is not the first child of the transcript scroller`)
    if (!facts.card) failures.push(`${where}: the overview is not drawn as a card`)
    if (facts.chromeAboveStream > facts.headerHeight + 1) failures.push(`${where}: ${facts.chromeAboveStream}px of chrome above the stream, more than the ${facts.headerHeight}px header`)
    if (facts.inStream && !(facts.scrolled > 0)) failures.push(`${where}: the transcript scroller did not scroll`)
    if (facts.inStream && facts.cardBottomBelowStreamTop > 0) failures.push(`${where}: the card stays in view after a scroll (${facts.cardBottomBelowStreamTop}px below the scroller top)`)
  } else {
    if (!facts.inPage) failures.push(`${where}: the overview is not the band above the body`)
    if (facts.inStream || facts.card) failures.push(`${where}: the overview moved into the transcript scroller`)
  }
  return failures
}

const open = async (browser, viewport, theme) => {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.touch, isMobile: viewport.touch, colorScheme: theme, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(`${origin}/${spec.screen.path}&fb=off&theme=${theme}#inuse`)
  await expect(page.locator('#inuse .txn-overview')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await settled(page, { theme })
  return { context, page }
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

test('transcript overview placement mutations', async ({ browser }, info) => {
  const viewport = spec.viewports.find((row) => row.name === spec.mutationViewport)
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
