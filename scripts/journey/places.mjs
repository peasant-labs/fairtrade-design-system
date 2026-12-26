/* Where a journey finds a part of the session viewer that its bars do not always show: a view is a
   tab of the bottom bar or a row of the menu beside it, and a closed rail opens from its strip. */
import { expect } from '@playwright/test'
import { settled } from './lib/settled.mjs'

/** A view's tab in the bottom bar: its name, with a count beside it or without. */
export const tabNamed = (view, name) => view.locator('.txn-foot-tabs').getByRole('tab', { name: new RegExp(`^${name}( [\\d,]+\\+?)?$`) })

/** Open a view by its name, from its tab, or from the menu beside the tabs when it has none there. */
export async function openPlace(view, name) {
  const tab = tabNamed(view, name)
  if (await tab.count() > 0) await tab.click()
  else {
    await view.locator('.txn-foot-more .menu-trigger').click()
    await view.locator('.txn-foot-more').getByRole('menuitem', { name: new RegExp(`^${name}( [\\d,]+\\+?)?$`) }).click()
  }
}

/** The view that is open names itself: on its tab, or on the menu it was picked from. */
export async function expectPlace(view, name, context) {
  const chosen = view.locator('.txn-foot-tabs [role="tab"][aria-selected="true"], .txn-foot-more-here .menu-trigger')
  await expect(chosen, context).toHaveText(new RegExp(`^${name}`))
}

/** Open one of the graphs, from its tab or from `more graphs`. */
export async function openGraph(view, name) {
  const graphs = view.locator('.txn-graphs'), tab = graphs.getByRole('tab', { name, exact: true })
  if (await tab.count() > 0) await tab.click()
  else {
    await graphs.locator('.txn-gr-door .menu-trigger').click()
    await graphs.getByRole('menuitem', { name, exact: true }).click()
  }
  await expect(tab).toHaveAttribute('aria-selected', 'true')
}

/** Open the filters rail of a wide viewer, which starts closed. */
export async function openFilters(page, view) {
  // a compact viewer has no rails: its filters are in the drawer behind transcript tools
  if (await view.evaluate((node) => (node.closest('.txn-app') ?? node.querySelector('.txn-app')).classList.contains('txn-compact'))) return
  const strip = view.locator('.txn-rail-strip-right .txn-rail-reopen')
  if (await strip.isVisible()) await strip.click()
  await expect(view.locator('.txn-rail-right .txn-rail-collapse')).toBeVisible()
  await settled(page)
}
