// @ts-check
/* Waits for a story to finish its own checks, and collects what failed on the way.
 *
 * Storybook says on its preview channel which phase a story is in. It is "completing" once its play()
 * is over; what follows only waits for animations, a tenth of a second or more for each story. A story that
 * is only waited for until it is on screen passes while its checks still fail behind it, and one that is
 * only waited for until its checks are over can still be about to open its popup, so both are waited for.
 * The limit is for a story that never gets there.
 */

/** Errors a story does not cause: a request the static server cannot answer, and React's own advert. */
const RESOURCE_NOISE = /Failed to load resource|ERR_NAME_NOT_RESOLVED|net::ERR|favicon|Download the React DevTools|preload/i
/** An error in an effect or a promise can come a moment after a story without checks is on screen. */
const GRACE_MS = 50

/** Runs in the page before Storybook: Storybook puts its channel on this name as it starts. */
function listen() {
  const checks = { mounted: 0, finished: false, errors: /** @type {string[]} */ ([]) }
  /** @type {any} */
  const page = window
  page.storyChecks = checks
  /** @type {any} */
  let channel
  Object.defineProperty(window, '__STORYBOOK_ADDONS_CHANNEL__', {
    configurable: true,
    get: () => channel,
    set(next) {
      channel = next
      /** @param {any} error */
      const words = (error) => String(error?.message ?? error?.description ?? error?.title ?? error)
      for (const event of ['playFunctionThrewException', 'storyThrewException', 'storyErrored', 'storyMissing', 'configError']) {
        next.on(event, (/** @type {any} */ error) => checks.errors.push(`${event}: ${words(error)}`))
      }
      next.on('unhandledErrorsWhilePlaying', (/** @type {any[]} */ errors) => checks.errors.push(...errors.map((error) => `unhandled: ${words(error)}`)))
      next.on('storyRenderPhaseChanged', (/** @type {{ newPhase: string }} */ { newPhase }) => {
        if (['completing', 'completed', 'errored', 'finished'].includes(newPhase)) checks.finished = true
      })
    },
  })
}

const CONSOLE_ERROR = 'error'

/** @param {import('@playwright/test').Page} page */
export const listenForStories = (page) => page.addInitScript(listen)

/**
 * Opens one story and waits until its checks are over.
 * @param {import('@playwright/test').Page} page a page `listenForStories` was called on
 * @param {string} url
 * @param {{ limitMs?: number }} [options] how long a story may take to finish
 * @returns {Promise<string[]>} what failed, empty for a story that passed
 */
export async function runStory(page, url, { limitMs = 30_000 } = {}) {
  /** @type {string[]} */
  const errors = []
  const onConsole = (/** @type {import('@playwright/test').ConsoleMessage} */ message) => {
    if (message.type() === CONSOLE_ERROR && !RESOURCE_NOISE.test(message.text())) errors.push(message.text())
  }
  const onPageError = (/** @type {Error} */ error) => errors.push('pageerror: ' + error.message)
  page.on('console', onConsole)
  page.on('pageerror', onPageError)
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 })
    const ended = await page.waitForFunction((grace) => {
      /** @type {any} */
      const { storyChecks: checks } = window
      // a story that failed has shown its error; one that finished gets the moment for a late one
      if (checks.errors.length) return true
      const root = document.querySelector('#storybook-root,#root')
      if ((root?.childElementCount ?? 0) > 0 || document.querySelector('.dlg-overlay [role="dialog"]')) checks.mounted ||= performance.now()
      return checks.finished && checks.mounted > 0 && performance.now() - checks.mounted >= grace
    }, GRACE_MS, { timeout: limitMs }).then(() => true, (error) => {
      if (error.name !== 'TimeoutError') throw error
      return false
    })
    const { mounted, finished, found } = await page.evaluate(() => {
      /** @type {any} */
      const { storyChecks: checks } = window
      return { mounted: checks.mounted > 0, finished: checks.finished, found: checks.errors }
    })
    errors.unshift(...found)
    if (!ended && !finished) errors.unshift(`its checks had not finished after ${limitMs / 1000} s`)
    else if (!mounted && errors.length === 0) errors.push('empty root')
    return errors
  } finally {
    page.off('console', onConsole)
    page.off('pageerror', onPageError)
  }
}
