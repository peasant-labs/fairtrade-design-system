/* Journey: a transcript turn's header on touch phones, on the built Storybook, both themes.
 *
 * Reads scripts/testdata/turn-header.yaml (+ .manifest.yaml), which says what is checked at each width.
 */
import { test, expect } from '@playwright/test'
import { loadFixturePair } from '../mounted-parts.mjs'
import { assertMutationReported } from './mutations.mjs'
import { settled } from './lib/settled.mjs'

const FIXTURE = 'scripts/testdata/turn-header.yaml'
const MANIFEST = 'scripts/testdata/turn-header.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames', turns: 'requiredTurnNames', mutations: 'requiredMutationNames' })

/** In the page: one turn header's lines, its words on screen, and its buttons. */
const measure = (index) => {
  const head = document.querySelector(`#turn-${index} .txn-turnhead`)
  head.scrollIntoView({ block: 'center' })
  const shown = [...head.children].filter((el) => !el.classList.contains('txn-turn-heading') && el.getClientRects().length > 0)
  /* a new line starts where an item sits wholly under the ones before it */
  let lines = 0
  let bottom = -Infinity
  for (const box of shown.map((el) => el.getBoundingClientRect())) {
    if (box.top >= bottom) { lines += 1; bottom = box.bottom }
    else bottom = Math.max(bottom, box.bottom)
  }
  return {
    lines,
    heading: head.querySelector('.txn-turn-heading').textContent.trim(),
    text: shown.map((el) => el.innerText.trim()),
    sideways: document.documentElement.scrollWidth > innerWidth,
    buttons: [...head.querySelectorAll('button')].map((button) => {
      const { left, right, top, bottom } = button.getBoundingClientRect()
      const corners = [[left + 1, top + 1], [right - 1, top + 1], [left + 1, bottom - 1], [right - 1, bottom - 1]]
      return {
        name: button.getAttribute('aria-label') ?? button.innerText.trim(),
        // the age is a word in the line that says its full date when pressed, not a button of its own
        inline: button.matches('.txn-turntime'),
        left, right, top, bottom,
        width: Math.round((right - left) * 10) / 10,
        height: Math.round((bottom - top) * 10) / 10,
        reached: corners.every(([x, y]) => button.contains(document.elementFromPoint(x, y))),
      }
    }),
  }
}

const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5

const failuresFor = (turn, head) => {
  const failures = []
  if (head.lines > 1 && !turn.mayWrap) failures.push(`${turn.name}: the header takes ${head.lines} lines`)
  if (head.sideways) failures.push(`${turn.name}: the page scrolls sideways`)
  if (head.heading !== turn.heading) failures.push(`${turn.name}: the heading reads "${head.heading}", not "${turn.heading}"`)
  for (const words of turn.shown) if (!head.text.some((text) => text.includes(words))) failures.push(`${turn.name}: "${words}" is not on screen`)
  const names = head.buttons.filter((button) => !button.inline).map((button) => button.name)
  if (names.join('\n') !== turn.buttons.join('\n')) failures.push(`${turn.name}: the buttons are ${names.join(', ')}`)
  head.buttons.forEach((button, at) => {
    if (!button.inline && (button.width < fixture.target || button.height < fixture.target)) failures.push(`${turn.name}: ${button.name} is ${button.width}x${button.height}px, under ${fixture.target}px`)
    if (!button.reached) failures.push(`${turn.name}: something covers part of ${button.name}`)
    for (const other of head.buttons.slice(at + 1)) if (overlaps(button, other)) failures.push(`${turn.name}: ${button.name} overlaps ${other.name}`)
  })
  return failures
}

const open = async (browser, theme, width) => {
  const context = await browser.newContext({ viewport: { width, height: fixture.height }, hasTouch: true, isMobile: true, colorScheme: theme, reducedMotion: 'reduce', baseURL: test.info().project.use.baseURL })
  const page = await context.newPage()
  await page.goto(`/iframe.html?id=${fixture.story}&viewMode=story&globals=theme:${theme}`)
  await page.locator('.txn-turnhead').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await settled(page, { theme })
  return { context, page }
}

const failuresOn = async (page) => {
  const failures = []
  for (const turn of fixture.turns) failures.push(...failuresFor(turn, await page.evaluate(measure, turn.index)))
  return failures
}

for (const row of fixture.cases) {
  test(`turn header ${row.name}`, async ({ browser }, info) => {
    const { context, page } = await open(browser, info.project.name, row.width)
    try {
      const failures = await failuresOn(page)
      expect(failures, failures.join('\n')).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test('turn header mutations', async ({ browser }, info) => {
  for (const mutation of fixture.mutations) {
    const { context, page } = await open(browser, info.project.name, mutation.width)
    try {
      await assertMutationReported(page, mutation, { measure: () => failuresOn(page), expected: mutation.expect, clean: true, pollMs: 10_000 })
    } finally {
      await context.close()
    }
  }
})
