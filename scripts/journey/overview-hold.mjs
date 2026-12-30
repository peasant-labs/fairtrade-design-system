/* The overview card's hold check, shared by the placement journey and the source-mutation runner
 * (scripts/transcript-overview-hold.mutations.mjs), so both measure the same thing.
 *
 * The page is a viewer on the demo transcript, with the card opened when there is one to open. Scroll anchoring is turned off (Safari has
 * none), the stream is scrolled past the card, and each step of the action must leave the turn at
 * the top of the stream where it was. Returns the failure lines; an empty list is a pass.
 */
import { settled } from './lib/settled.mjs'
import { openPlace } from './places.mjs'

/** What a hold case does to the card. */
export const HoldAction = Object.freeze({ Search: 'search', SearchAnchored: 'search-anchored', Fold: 'fold', TabReturn: 'tab-return', OpenScroll: 'open-scroll', LoadRest: 'load-rest' })

/** Where a hold case starts: past the card (its height and half the stream), with the first turn past
    the card on the reading line, or past a selected turn that is out of view. */
export const HoldScroll = Object.freeze({ Past: 'past', Reading: 'reading', SelectedAway: 'selected-away' })

/** The window and the demo address a hold case runs in: its own, or the fixture's. */
export function holdScreen(spec, hold) {
  const name = hold.viewport ?? spec.mutationViewport
  const viewport = spec.viewports.find((row) => row.name === name)
  if (!viewport) throw new Error(`${hold.name}: no viewport named ${name}`)
  return { viewport, path: hold.path ?? spec.screen.path }
}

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
  // the line that offers the rest leaves on a wide viewer, and becomes the closed card on a phone
  [HoldAction.LoadRest]: (page) => [
    async () => { await press(page, '#inuse .txn-whole button'); await page.locator('#inuse .txn-whole').waitFor({ state: 'detached' }) },
  ],
}

/** How far the open card grows in the forced step of an open-scroll case, in px. */
const GROWS_BY = 120

/** From the top, open the card and scroll past it 0 to 3 frames later: the card still grows then, and
    the turn the reader landed on must stay where it is. Which of the two the page hears of first, the
    scroll or the card's new height, decides what can go wrong: a scroll set in a frame's own callback
    comes second, one from a task before the frame comes first, as a finger's does. Both are tried, and
    the last step forces the second on a card at rest, whatever the speed of the page. */
const openScrollFailures = async (page, hold) => {
  const found = await page.evaluate(async ({ tolerance, growsBy }) => {
    const stream = document.querySelector('#inuse .txn-stream'), out = []
    const seen = (turn) => turn.getBoundingClientRect().top - stream.getBoundingClientRect().top
    const frames = async (count) => { for (let n = 0; n < count; n++) await new Promise((done) => requestAnimationFrame(done)) }
    const closed = () => stream.querySelector('.txn-overview').classList.contains('txn-overview-line')
    const toggle = () => stream.querySelector('.txn-ov-toggle').click()
    const task = () => new Promise((done) => setTimeout(done))
    const card = () => stream.querySelector('.txn-overview-card')
    const toTop = async () => {
      stream.scrollTop = 0
      await frames(20)
      if (stream.scrollTop !== 0) out.push(`the stream did not go back to its top: ${stream.scrollTop}`)
    }
    const scrollPast = async (when) => {
      stream.scrollTop = card().offsetHeight + stream.clientHeight / 2
      const turn = [...stream.querySelectorAll('[id^="turn-"]')].find((node) => seen(node) >= 0), before = seen(turn)
      await frames(20)
      if (Math.abs(seen(turn) - before) > tolerance) out.push(`${when}, the scroll was undone: ${turn.id} from ${before} to ${seen(turn)}`)
    }
    for (const ownTask of [false, true]) {
      for (const wait of [0, 1, 2, 3]) {
        if (!closed()) { toggle(); await frames(20) }
        await toTop()
        toggle()
        await frames(wait)
        if (ownTask) await task()
        await scrollPast(`${wait} frames after the card opens${ownTask ? ', in a task of its own' : ''}`)
      }
    }
    await toTop()
    const heard = [], onScroll = () => heard.push('scroll'), sizes = new ResizeObserver(() => heard.push('height'))
    stream.addEventListener('scroll', onScroll)
    sizes.observe(card(), { box: 'border-box' })
    await frames(2)
    await task()
    heard.length = 0
    card().style.transition = 'none'
    card().style.height = `${card().offsetHeight + growsBy}px`
    await scrollPast('in the task the card grows in')
    stream.removeEventListener('scroll', onScroll)
    sizes.disconnect()
    if (heard[0] !== 'scroll' || !heard.includes('height')) out.push(`the page must hear of the scroll before the card's new height, heard ${heard.join(', ') || 'nothing'}`)
    return out
  }, { ...hold, growsBy: GROWS_BY })
  return found.map((line) => `${hold.name}: ${line}`)
}

/**
 * @param {import('@playwright/test').Page} page  a viewer on the hold's own screen (holdScreen), settled
 * @param {{name: string, action: string, scroll: string, tolerance: number, away?: string, back?: string}} hold
 * @param {{theme?: string}} [options]
 * @returns {Promise<string[]>}
 */
export async function holdFailures(page, hold, { theme } = {}) {
  if (!Object.values(HoldAction).includes(hold.action)) return [`${hold.name}: unknown action ${hold.action}; use one of ${Object.values(HoldAction).join(', ')}`]
  if (!Object.values(HoldScroll).includes(hold.scroll)) return [`${hold.name}: scroll must be one of ${Object.values(HoldScroll).join(', ')}`]
  if (hold.action === HoldAction.OpenScroll) return openScrollFailures(page, hold)
  if (hold.action !== HoldAction.LoadRest) {
    await press(page, '#inuse .txn-ov-toggle')
    await folded(page, false)
  }
  await page.addStyleTag({ content: '#inuse .txn-stream, #inuse .txn-stream * { overflow-anchor: none !important; }' })
  // the start is worked out from the card's full height, so it is the same place on a slow page
  await settled(page, { theme })
  if (hold.scroll === HoldScroll.SelectedAway) {
    await page.keyboard.press('j')
    await settled(page, { theme })
  }
  const away = await page.evaluate(({ scroll, places }) => {
    const stream = document.querySelector('#inuse .txn-stream'), card = stream.querySelector('.txn-overview-card')
    const past = card.offsetHeight + stream.clientHeight / 2
    if (scroll === places.Past) { stream.scrollTop = past; return null }
    if (scroll === places.SelectedAway) {
      // the first turn that can stand at the reading place with the selected one above the stream
      const selected = stream.querySelector('.txn-active')
      if (!selected) return 'no turn is selected'
      const top = stream.getBoundingClientRect().top - stream.scrollTop
      const end = selected.getBoundingClientRect().bottom - top
      const next = [...stream.querySelectorAll('[id^="turn-"]')].find((node) => node.getBoundingClientRect().top - top - stream.clientHeight * 0.3 > Math.max(end, past))
      if (!next) return 'no turn stands far enough below the selected one'
      stream.scrollTop = next.getBoundingClientRect().top - top - stream.clientHeight * 0.3
      return null
    }
    // the first turn past the card, its top a little above the reading line (40% down), so its text is on it
    const turn = [...stream.querySelectorAll('[id^="turn-"]')].find((node) => node.offsetTop >= past)
    stream.scrollTop = turn.offsetTop - stream.clientHeight * 0.3
    return null
  }, { scroll: hold.scroll, places: HoldScroll })
  if (away) return [`${hold.name}: ${away}`]
  await settled(page, { theme })
  if (hold.scroll === HoldScroll.SelectedAway) {
    // the reader anchor holds a place in the selected turn, so with that turn away only the card hold is left
    const inView = await page.evaluate(() => {
      const view = document.querySelector('#inuse .txn-stream').getBoundingClientRect(), box = document.querySelector('#inuse .txn-stream .txn-active')?.getBoundingClientRect()
      return !box || (box.bottom > view.top && box.top < view.bottom)
    })
    if (inView) return [`${hold.name}: the selected turn must be out of view, so that only the card hold can keep the place`]
  }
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
