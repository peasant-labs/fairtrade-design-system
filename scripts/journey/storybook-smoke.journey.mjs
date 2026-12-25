/* Journey: Storybook smoke.
 *
 * Ports scripts/sbsmoke.mjs onto Playwright: loads every non-docs story
 * iframe, waits until the story says its play() is over (story-checks.mjs),
 * and fails on real JS errors, a failed or unfinished check, or an empty root.
 * Clicks are trusted input events, so this also absorbs what
 * scripts/check-map-pointer.mjs proves separately with a raw CDP mouse.
 *
 * One test per theme; stories run serially in a single page. A story that
 * fails is retried once in isolation is unnecessary here — serial execution
 * has no tab-pool contention to absorb.
 */
import { readFile } from 'node:fs/promises'
import { test as base, expect } from '@playwright/test'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { storyUrl } from './lib/fixtures.mjs'
import { assertWebServerServing } from './server-liveness.mjs'
import { listenForStories, runStory } from './story-checks.mjs'

const STORY_CHECKS = 'scripts/testdata/story-checks.yaml'
const STORY_NAMES = 'scripts/testdata/story-checks.manifest.yaml'
const spec = loadStrictYaml(STORY_CHECKS)
const manifest = loadStrictYaml(STORY_NAMES)
assertExactNames(spec.stories.map((row) => row.name), manifest.requiredStoryNames, 'story-checks stories')

// No determinism shim here: stories' own play() functions assume a live
// clock (e.g. the daterange keyboard-nav story asserts the current year),
// and sbsmoke.mjs runs them unshimmed too. Theme still comes from the
// Playwright project name.
const test = base.extend({
  theme: async ({}, use, testInfo) => {
    await use(testInfo.project.name)
  },
})

test.describe('storybook smoke', () => {
  // The full catalog is hundreds of stories through one serial page; the
  // shared 60s timeout cannot hold it.
  test.setTimeout(600_000)
  // The served Storybook is started once for the whole run. Check it is still
  // there before the catalog walk (a failed beforeAll stops the remaining
  // tests in this file instead of letting each one fail on a dead port) and
  // again before the retry, so a mid-run death is reported as a missing server.
  test.beforeAll(async () => {
    await assertWebServerServing()
  })
  test.beforeEach(async () => {
    await assertWebServerServing()
  })
  test('every story renders without JS errors', async ({ page, theme }) => {
    const idx = JSON.parse(await readFile('storybook-static/index.json', 'utf8'))
    const ids = Object.values(idx.entries || idx.stories || {})
      .filter((e) => e.type !== 'docs')
      .map((e) => e.id)
    expect(ids.length).toBeGreaterThan(0)

    await listenForStories(page)
    const failures = []
    for (const id of ids) {
      try {
        const errs = await runStory(page, storyUrl(id, theme))
        if (errs.length) failures.push({ id, errs: errs.slice(0, 2) })
      } catch (e) {
        // A dead static server surfaces here as a navigation failure on the
        // story being loaded. Re-check liveness first: when the server is gone,
        // one actionable failure naming it beats a list of connection refusals
        // against the story ids that happened to be next.
        await assertWebServerServing()
        failures.push({ id, errs: ['goto: ' + e.message] })
      }
    }
    expect(failures, JSON.stringify(failures.slice(0, 5), null, 2)).toEqual([])
  })

  /** A page that sends on Storybook's channel what a story with these events would. */
  const storyPage = (row) => `<!doctype html><title>story</title><div id="storybook-root">${row.shows ? '<p>story</p>' : ''}</div><script>
    const heard = {}
    window.__STORYBOOK_ADDONS_CHANNEL__ = { on: (type, act) => { (heard[type] ??= []).push(act) } }
    for (const { at, type = 'storyRenderPhaseChanged', message, phase } of ${JSON.stringify(row.events)}) setTimeout(() => heard[type]?.forEach((act) => act(type === 'unhandledErrorsWhilePlaying' ? [{ message }] : { message, newPhase: phase })), at)
    if (${row.popupAt ?? 0}) setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<div class="dlg-overlay"><div role="dialog">popup</div></div>'), ${row.popupAt ?? 0})
    if (${row.logsAt ?? 0}) setTimeout(() => console.error('too late'), ${row.logsAt ?? 0})
  </script>`
  for (const row of spec.stories) test(`a story that ${row.name}`, async ({ page }) => {
    await listenForStories(page)
    await page.route('http://story.test/', (route) => route.fulfill({ contentType: 'text/html', body: storyPage(row) }))
    expect(await runStory(page, 'http://story.test/', { limitMs: spec.limitMs })).toEqual(row.expected)
  })
})
