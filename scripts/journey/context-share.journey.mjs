import { test, expect } from '@playwright/test'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { assertThemeRows, rowRunsInProject } from './theme-rows.mjs'
import { AssetKind, assertServedBuild } from './served-build.mjs'

const spec = loadStrictYaml('scripts/testdata/context-share.yaml')
const manifest = loadStrictYaml('scripts/testdata/context-share.manifest.yaml')
assertExactNames(spec.cases.map((row) => row.name), manifest.requiredCaseNames, 'context share rows')
assertThemeRows(spec.cases)
const appURL = `http://localhost:${process.env.JOURNEY_APP_PORT || '5180'}`

for (const row of spec.cases) {
  test(row.name, async ({ page, context }, testInfo) => {
    // Each fixture already pins its theme; the other project repeats this exact row.
    test.skip(!rowRunsInProject(row, testInfo.project.name), 'fixture theme runs in its matching project')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto(`${appURL}/?fb=off&app=transcript&transcript=context&theme=${row.theme}#inuse`)
    await assertServedBuild(page, { markers: { [AssetKind.Module]: ['context-retention-demo'] } })
    await expect.poll(() => page.locator('html').evaluate((el) => el.dataset.theme || 'dark')).toBe(row.theme)
    const viewer = page.locator('#inuse .txn-app')
    await viewer.getByRole('button', { name: 'share', exact: true }).click()
    await viewer.getByRole('menuitem', { name: 'copy link', exact: true }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(page.url())
  })
}
