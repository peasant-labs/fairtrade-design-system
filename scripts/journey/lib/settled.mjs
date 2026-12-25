// @ts-check
/* When a page is ready to be measured.
 *
 * Every journey runs with reduced motion, where the base layer shortens each transition to .01ms
 * but does not remove it, and an element without a `transition` of its own transitions every
 * property. So a theme switch, or a style a mutation adds or removes, starts one transition per
 * element and property, and until its frame arrives a computed colour is still the old one. An
 * inherited colour takes turns: a child starts its own transition only when its parent's has
 * ended. A slow machine spreads that over more frames than any fixed number.
 */
const THEME_TIMEOUT_MS = 10_000
const MOTION_TIMEOUT_MS = 10_000
/* the play state of the Web Animations API that this waits out */
const PlayState = Object.freeze({ Running: 'running' })

/**
 * Wait until the page shows `theme` and none of its transitions or finite animations is running.
 * It fails, naming what still moves, when that does not happen.
 * @param {import('@playwright/test').Page} page
 * @param {object} [options]
 * @param {string} [options.theme] the theme the page was opened in. Storybook renders a story in
 *   dark before it applies the theme, so pass it after every navigation.
 */
export async function settled(page, { theme } = {}) {
  if (theme) await page.waitForFunction((name) => (document.documentElement.getAttribute('data-theme') || 'dark') === name, theme, { timeout: THEME_TIMEOUT_MS })
  const moving = await page.evaluate(async ({ limit, playing }) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    // getAnimations applies pending styles first, so it also returns what those styles start
    const running = () => document.getAnimations().filter((animation) => animation.playState === playing && Number.isFinite(animation.effect?.getComputedTiming().endTime))
    const start = performance.now()
    // two frames for the page to render what was just changed, then two in a row without motion
    await frame()
    await frame()
    for (let still = 0; still < 2;) {
      const now = running()
      still = now.length ? 0 : still + 1
      if (now.length && performance.now() - start > limit) {
        return now.map((animation) => {
          const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null
          const motion = animation instanceof CSSTransition ? animation.transitionProperty : animation instanceof CSSAnimation ? animation.animationName : 'animation'
          return `${target?.localName}.${target?.getAttribute('class') ?? ''} ${motion}`
        })
      }
      await frame()
    }
    return []
  }, { limit: MOTION_TIMEOUT_MS, playing: PlayState.Running })
  if (moving.length) throw new Error(`the page is still moving after ${MOTION_TIMEOUT_MS}ms:\n${[...new Set(moving)].slice(0, 8).join('\n')}`)
}
