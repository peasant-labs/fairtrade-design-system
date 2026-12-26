/* The overview card's hold check, shared by the placement journey and the source-mutation runner
 * (scripts/transcript-overview-hold.mutations.mjs), so both measure the same thing.
 *
 * The page is a phone viewer on the demo transcript, with the card opened. Scroll anchoring is turned off (Safari has
 * none), the stream is scrolled past the card, and each step of the action must leave the turn at
 * the top of the stream where it was. Returns the failure lines; an empty list is a pass.
 */
import { settled } from './lib/settled.mjs'
import { openPlace } from './places.mjs'

/** What a hold case does to the card. */
export const HoldAction = Object.freeze({ Search: 'search', SearchAnchored: 'search-anchored', Fold: 'fold', TabReturn: 'tab-return', OpenScroll: 'open-scroll' })

/** Where a hold case starts: past the card (its height and half the stream), or with the first turn
    past the card on the reading line. */
export const HoldScroll = Object.freeze({ Past: 'past', Reading: 'reading' })

/** In the page: the first turn whose top is inside the stream, and its top in the viewer (the page
    around the demo can scroll, so the viewer is the frame). */
const readingTurn = (id) => {
  const stream = document.querySelector('#inuse .txn-stream')
  if (!stream) return null
  const app = document.querySelector('#inuse .txn-app').getBoundingClientRect()
  const view = stream.getBoundingClientRect()
  const turn = id ? document.getElementById(id) : [...stream.querySelectorAll('[id^="turn-"]')].find((node) => node.getBoundingClientRect().top >= view.top)
  return turn ? { id: turn.id, top: turn.getBoundingClientRect().top - app.top, streamTop: view.top - app.top } : null
}

/** Press a control from the keyboard without scrolling to it (the card is out of view). */
const press = async (page, selector) => {
  await page.locator(selector).evaluate((node) => node.focus({ preventScroll: true }))
  await page.keyboard.press('Enter')
}

const overview = (page) => page.locator('#inuse .txn-overview')
const folded = async (page, want) => {
  await page.waitForFunction((on) => document.querySelector('#inuse .txn-overview')?.classList.contains('txn-overview-line') === on, want)
}

/** The steps of each action; the turn is measured after every one. */
const STEPS = {
  [HoldAction.Search]: (page) => [
    async () => { await page.locator('#inuse .txn-search-trigger').click(); await overview(page).waitFor({ state: 'detached' }) },
    async () => { await page.keyboard.press('Escape'); await overview(page).waitFor({ state: 'attached' }) },
  ],
  // the same steps from a place where the reader anchor has a character to hold
  [HoldAction.SearchAnchored]: (page) => STEPS[HoldAction.Search](page),
  [HoldAction.Fold]: (page) => [
    async () => { await press(page, '#inuse .txn-ov-toggle'); await folded(page, true) },
    async () => { await press(page, '#inuse .txn-ov-toggle'); await folded(page, false) },
  ],
  // fold the card, leave the full trace for another tab, and come back: the saved reading place lands
  [HoldAction.TabReturn]: (page, hold) => [
    async () => { await press(page, '#inuse .txn-ov-toggle'); await folded(page, true) },
    async () => {
      await openPlace(page.locator('#inuse'), hold.away)
      await page.locator('#inuse .txn-stream').waitFor({ state: 'detached' })
      await openPlace(page.locator('#inuse'), hold.back)
      await overview(page).waitFor({ state: 'attached' })
    },
  ],
}

/** From the top, open the card and scroll past it 0 to 3 frames later: the card still grows then, and
    the turn the reader landed on must stay where it is. */
const openScrollFailures = async (page, hold) => {
  const found = await page.evaluate(async ({ tolerance }) => {
    const stream = document.querySelector('#inuse .txn-stream'), out = []
    const seen = (turn) => turn.getBoundingClientRect().top - stream.getBoundingClientRect().top
    const frames = async (count) => { for (let n = 0; n < count; n++) await new Promise((done) => requestAnimationFrame(done)) }
    const closed = () => stream.querySelector('.txn-overview').classList.contains('txn-overview-line')
    const toggle = () => stream.querySelector('.txn-ov-toggle').click()
    for (const wait of [0, 1, 2, 3]) {
      if (!closed()) { toggle(); await frames(20) }
      stream.scrollTop = 0
      await frames(20)
      if (stream.scrollTop !== 0) out.push(`the stream did not go back to its top: ${stream.scrollTop}`)
      toggle()
      await frames(wait)
      stream.scrollTop = stream.querySelector('.txn-overview-card').offsetHeight + stream.clientHeight / 2
      const turn = [...stream.querySelectorAll('[id^="turn-"]')].find((node) => seen(node) >= 0), before = seen(turn)
      await frames(20)
      if (Math.abs(seen(turn) - before) > tolerance) out.push(`${wait} frames after the card opens, the scroll was undone: ${turn.id} from ${before} to ${seen(turn)}`)
    }
    return out
  }, hold)
  return found.map((line) => `${hold.name}: ${line}`)
}

/**
 * @param {import('@playwright/test').Page} page  a phone viewer on the demo transcript, settled
 * @param {{name: string, action: string, scroll: string, tolerance: number, away?: string, back?: string}} hold
 * @param {{theme?: string}} [options]
 * @returns {Promise<string[]>}
 */
export async function holdFailures(page, hold, { theme } = {}) {
  if (!Object.values(HoldAction).includes(hold.action)) return [`${hold.name}: unknown action ${hold.action}; use one of ${Object.values(HoldAction).join(', ')}`]
  if (!Object.values(HoldScroll).includes(hold.scroll)) return [`${hold.name}: scroll must be one of ${Object.values(HoldScroll).join(', ')}`]
  if (hold.action === HoldAction.OpenScroll) return openScrollFailures(page, hold)
  await press(page, '#inuse .txn-ov-toggle')
  await folded(page, false)
  await page.addStyleTag({ content: '#inuse .txn-stream, #inuse .txn-stream * { overflow-anchor: none !important; }' })
  await page.evaluate(([scroll, reading]) => {
    const stream = document.querySelector('#inuse .txn-stream'), card = stream.querySelector('.txn-overview-card')
    const past = card.offsetHeight + stream.clientHeight / 2
    if (scroll !== reading) { stream.scrollTop = past; return }
    // the first turn past the card, its top a little above the reading line (40% down), so its text is on it
    const turn = [...stream.querySelectorAll('[id^="turn-"]')].find((node) => node.offsetTop >= past)
    stream.scrollTop = turn.offsetTop - stream.clientHeight * 0.3
  }, [hold.scroll, HoldScroll.Reading])
  await settled(page, { theme })
  const from = await page.evaluate(readingTurn, null)
  if (!from) return [`${hold.name}: no turn in the stream to hold`]
  const failures = []
  // each step is held against the place before it: the search bar's own move is the reader
  // anchor's to hold, and a step it does not hold must not count against the next one
  let before = from
  for (const [index, step] of STEPS[hold.action](page, hold).entries()) {
    await step()
    await settled(page, { theme })
    const now = await page.evaluate(readingTurn, from.id)
    if (!now) { failures.push(`${hold.name}, step ${index + 1}: ${from.id} is not in the stream`); break }
    const inViewer = Math.abs(now.top - before.top) <= hold.tolerance
    // the search bar moves the scroller; the text keeping its place in the scroller is held too
    const inScroller = Math.abs((now.top - now.streamTop) - (before.top - before.streamTop)) <= hold.tolerance
    if (!inViewer && !(hold.action === HoldAction.Search && inScroller)) failures.push(`${hold.name}, step ${index + 1}: the turn moved: ${from.id} from ${before.top} to ${now.top}`)
    before = now
  }
  return failures
}
