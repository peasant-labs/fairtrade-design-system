import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { withAxeRetry } from './lib/assertions.mjs'
import { loadFixturePair } from '../mounted-parts.mjs'
import { openFilters, openPlace, expectPlace } from './places.mjs'

/* AppSidebar motion on the built Storybook: the current-item indicator rests on the current item
   (desktop after a choice, and inside the phone drawer mid-stagger), the drawer opens to the left
   edge and closes out of view, reduced motion leaves nothing running, and axe finds every part of
   the sidebar inside a landmark. region is a page-level rule, so axe scans the whole page and only
   the findings inside the sidebar count (the story's placeholder page is not a product surface).
   Cases: scripts/testdata/app-sidebar-motion.yaml (+ .manifest.yaml). */
const { fixture } = loadFixturePair('scripts/testdata/app-sidebar-motion.yaml', 'scripts/testdata/app-sidebar-motion.manifest.yaml', { cases: 'requiredCaseNames', motions: 'requiredMotionNames', viewportCases: 'requiredViewportCaseNames', pagePadCases: 'requiredPagePadCaseNames', keyHintCases: 'requiredKeyHintCaseNames' })

const settle = (page) => page.evaluate(async () => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  await Promise.allSettled(document.getAnimations().map((animation) => animation.finished))
})
// sidebar motion longer than a millisecond (the base layer's reduce rule clamps every transition
// to .01ms); motion elsewhere on the page is not the sidebar's to assert
const perceptible = (page) => page.evaluate(() => document.getAnimations()
  .filter((animation) => animation.playState === 'running' && animation.effect?.target?.closest?.('.asb'))
  .map((animation) => ({ timing: animation.effect.getTiming(), target: animation.effect.target?.className?.baseVal ?? animation.effect.target?.className, property: animation.transitionProperty }))
  .filter(({ timing }) => Number(timing.duration) + Number(timing.delay) > 1)
  .map(({ target, property, timing }) => `${target} ${property} ${timing.duration}ms+${timing.delay}ms`))
// the indicator's box against the current item's box, in viewport pixels
const alignment = (page) => page.evaluate(() => {
  const bar = document.querySelector('.asb-indicator')
  const item = document.querySelector('.asb-panel nav:not(.asb-apps) .asb-item[aria-current="page"]')
  const a = bar.getBoundingClientRect()
  const b = item.getBoundingClientRect()
  return { placed: bar.dataset.placed, label: item.querySelector('.asb-label')?.textContent, dx: Math.abs(a.left - b.left), dy: Math.abs(a.top - b.top), dw: Math.abs(a.width - b.width), dh: Math.abs(a.height - b.height) }
})
// axe over the whole page, keeping the findings inside the sidebar: every part of it must sit in
// a landmark, and no other rule may fail there
const expectAxeClean = async (page, context) => {
  const { violations } = await withAxeRetry(() => new AxeBuilder({ page }).analyze())
  const findings = []
  for (const violation of violations) {
    for (const node of violation.nodes) {
      const selector = node.target[node.target.length - 1]
      const inside = await page.evaluate((sel) => !!document.querySelector(sel)?.closest('.asb'), selector)
      if (inside) findings.push(`${violation.id}: ${selector}`)
    }
  }
  expect(findings, `${context}: axe findings inside the sidebar`).toEqual([])
}
const expectAligned = async (page, label, context) => {
  const at = await alignment(page)
  expect(at.placed, `${context}: the indicator must be placed`).toBe('true')
  expect(at.label, `${context}: the current item`).toBe(label)
  expect(Math.max(at.dx, at.dy, at.dw, at.dh), `${context}: the indicator must rest on ${label} ${JSON.stringify(at)}`).toBeLessThanOrEqual(1)
}

for (const motion of fixture.motions) for (const row of fixture.cases) {
  test(`app sidebar ${row.name} ${motion.name}`, async ({ page }, info) => {
    const context = `${row.name} (${motion.name}, ${info.project.name})`
    await page.emulateMedia({ reducedMotion: motion.value })
    await page.setViewportSize(row.viewport)
    await page.goto(`/iframe.html?id=${row.story}&viewMode=story&globals=theme:${info.project.name}`)
    await expect(page.locator('.asb-indicator[data-placed="true"]')).toHaveCount(1)
    await page.evaluate(() => document.fonts.ready)
    if (row.kind === 'desktop') {
      await settle(page)
      await expectAligned(page, row.first, `${context} at rest`)
      await expectAxeClean(page, `${context} at rest`)
      await page.getByRole('link', { name: row.choose, exact: true }).click()
      await expect(page.getByRole('link', { name: row.choose, exact: true })).toHaveAttribute('aria-current', 'page')
      if (motion.value === 'reduce') expect(await perceptible(page), `${context}: nothing may move perceptibly under reduced motion`).toEqual([])
      await settle(page)
      await expectAligned(page, row.choose, `${context} after choosing`)
    } else {
      const menu = page.getByRole('button', { name: 'open the menu' })
      const panel = page.locator('aside.asb-panel')
      await expect(panel).toBeHidden()
      await expectAxeClean(page, `${context} with the drawer closed`)
      await menu.click()
      await expect(page.getByRole('button', { name: 'close the menu' })).toHaveAttribute('aria-expanded', 'true')
      if (motion.value === 'reduce') expect(await perceptible(page), `${context}: nothing may move perceptibly under reduced motion`).toEqual([])
      await settle(page)
      await expect(panel).toBeVisible()
      expect(Math.round((await panel.boundingBox()).x), `${context}: the open drawer must sit on the left edge`).toBe(0)
      await expectAligned(page, row.first, `${context} in the open drawer`)
      // scan the drawer as a reader meets it: once its items are named and on screen
      await expect(panel.getByRole('link', { name: row.first, exact: true })).toBeVisible()
      await expectAxeClean(page, `${context} with the drawer open`)
      await page.getByRole('button', { name: 'close the menu' }).click()
      await settle(page)
      await expect(panel).toBeHidden()
      await expect(page.getByRole('button', { name: 'open the menu' })).toHaveAttribute('aria-expanded', 'false')
    }
  })
}

for (const row of fixture.viewportCases) {
  test(row.name, async ({ page }, info) => {
    await page.setViewportSize(row.viewport)
    await page.goto(`/iframe.html?id=${row.story}&viewMode=story&globals=theme:${info.project.name}`)
    const stream = page.getByRole('region', { name: 'full trace turns' })
    const footer = page.locator('.txn-footer')
    await expect(stream).toBeVisible()
    const bounds = async () => page.evaluate(() => {
      const box = (selector) => document.querySelector(selector)?.getBoundingClientRect().toJSON() ?? null
      return { frame: box('.asb-layout'), notice: box('.asb-notice'), stream: box('.txn-stream'), footer: box('.txn-footer'), height: innerHeight }
    })
    const withNotice = await bounds()
    expect(withNotice.frame.bottom).toBeLessThanOrEqual(withNotice.height)
    expect(withNotice.stream.top).toBeGreaterThanOrEqual(withNotice.notice.bottom)
    expect(withNotice.footer.bottom).toBeLessThanOrEqual(withNotice.height)
    if (row.controls === 'rails') {
      await page.getByRole('button', { name: 'zen mode' }).click()
      await expect(page.locator('.asb')).toBeHidden()
      await page.getByRole('button', { name: 'zen mode' }).click()
      await expect(page.locator('.asb')).toBeVisible()
      await openFilters(page, page.locator('.txn-app'))
      await page.getByRole('switch', { name: 'compact mode' }).click()
    } else {
      await expect(page.getByRole('button', { name: 'zen mode' })).toBeHidden()
      const tools = page.getByRole('button', { name: 'transcript tools', exact: true })
      await tools.click()
      await page.locator('.txn-mobile-controls').getByRole('button', { name: 'filters', exact: true }).click()
      const drawer = page.getByRole('dialog', { name: 'filters', exact: true })
      await expect(drawer).toBeVisible()
      await drawer.getByRole('switch', { name: 'compact mode' }).click()
      await drawer.getByRole('button', { name: 'close drawer', exact: true }).click()
      await expect(drawer).not.toBeVisible()
      await expect(tools).toBeFocused()
    }
    await expect(page.locator('.txn-modelactions-head').first()).toHaveAttribute('aria-expanded', 'false')
    await openPlace(page.locator('.txn-app'), 'highlights')
    // what is known about the recorded pull request is in the line under the title, on every view
    await page.getByRole('button', { name: fixture.pullRequest.known }).click()
    await page.getByRole('menuitem', { name: fixture.pullRequest.source }).click()
    await expectPlace(page.locator('.txn-app'), row.controls === 'rails' ? 'full trace' : 'trace', row.name)
    const source = page.locator('.txn-toolcall').filter({ hasText: 'printf target-gamma' })
    await expect(source.locator('button').first()).toHaveAttribute('aria-expanded', 'true')
    await expect(source).toContainText('target-gamma-output')
    await expect(source.locator('button').first()).toBeFocused()
    await page.getByRole('button', { name: 'dismiss notice' }).click()
    await expect(page.locator('.asb-notice')).toHaveCount(0)
    const withoutNotice = await bounds()
    expect(withoutNotice.footer.bottom).toBeLessThanOrEqual(withoutNotice.height)
    expect(withoutNotice.stream.height).toBeGreaterThan(withNotice.stream.height)
    await stream.evaluate((node) => { node.scrollTop = node.scrollHeight })
    await expect(footer).toBeVisible()
    expect(await stream.evaluate((node) => Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop))).toBeLessThanOrEqual(1)
    expect(await footer.evaluate((node) => { const r = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) })).toBe(true)
  })
}

/* The key hint is drawn only where a keyboard is likely. The search button keeps its name and its
   declared shortcut everywhere. */
for (const row of fixture.keyHintCases) {
  test(row.name, async ({ browser }, info) => {
    const { baseURL } = info.project.use
    const context = await browser.newContext({ baseURL, viewport: row.viewport, hasTouch: row.touch, isMobile: row.touch, colorScheme: info.project.name })
    const page = await context.newPage()
    await page.goto(`/iframe.html?id=${row.story}&viewMode=story&globals=theme:${info.project.name}`)
    const menu = page.locator('.asb-menu')
    await expect(page.locator('.asb-main')).toBeVisible()
    if (await menu.isVisible()) await menu.click()
    const search = page.locator('button.asb-search')
    await expect(search).toBeVisible()
    await expect(search).toHaveAccessibleName(row.search)
    await expect(search).toHaveAttribute('aria-keyshortcuts', 'Meta+K')
    await expect(search.locator('.asb-kbd')).toBeVisible({ visible: row.hint })
    await context.close()
  })
}

/* The page's inline padding, and the --asb-page-pad the notice slot reads beside it, at each width.
   The slot is the div AppSidebarLayout renders before the page when a host passes `notice`. */
for (const row of fixture.pagePadCases) {
  test(row.name, async ({ page }, info) => {
    await page.setViewportSize(row.viewport)
    await page.goto(`/iframe.html?id=${row.story}&viewMode=story&globals=theme:${info.project.name}`)
    await expect(page.locator('.asb-page')).toBeVisible()
    const pads = await page.evaluate(() => {
      const notice = document.createElement('div')
      notice.className = 'asb-notice'
      document.querySelector('.asb-main').prepend(notice)
      const pageStyle = getComputedStyle(document.querySelector('.asb-page'))
      return {
        page: pageStyle.getPropertyValue('--asb-page-pad').trim(),
        left: pageStyle.paddingLeft,
        right: pageStyle.paddingRight,
        notice: getComputedStyle(notice).getPropertyValue('--asb-page-pad').trim(),
      }
    })
    expect(pads).toEqual({ page: row.pad, left: row.pad, right: row.pad, notice: row.pad })
  })
}
