/* Journey: SessionGroupDisclosure element.
 *
 * Drives the shared disclosure story through the real Storybook iframe in both
 * themes: asserts the control is compact (no indent, no hint, a one-line
 * label whose accessible name is exactly the label), states its count, one press reveals
 * the rows and flips the aria wiring, the design-token contract holds, and
 * axe reports no blocking violations. Records the ARIA tree and axe report
 * for agent review.
 *
 * The story id, the selector bundle, the collapsed label, and the revealed row
 * texts are app-owned and declared once in the Fairtest component target; this
 * journey is a compatibility consumer of that declaration, so the story under
 * test can never drift between the broad catalog and the mounted component
 * proof.
 */
import { writeFileSync } from 'node:fs'
import { test, expect, storyUrl } from './lib/fixtures.mjs'
import { loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { assertMutationReported, ReportMatch } from './mutations.mjs'
import { assertWebServerServing } from './server-liveness.mjs'
import {
  scanAxe,
  seriousViolations,
  expectComputedTokens,
} from './lib/assertions.mjs'
import {
  COMPONENT_COLLAPSED_LABEL,
  COMPONENT_ROW_TEXTS,
  COMPONENT_SELECTORS,
  COMPONENT_STORY_ID,
} from '../fairtest/fairtrade-component-target.mjs'

const FIXTURE = 'scripts/testdata/session-group-disclosure.yaml'
const MANIFEST = 'scripts/testdata/session-group-disclosure.manifest.yaml'
const { cases, mutations } = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
assertExactNames(cases.map(({ name }) => name), manifest.requiredCaseNames, `${FIXTURE} cases`)
assertExactNames(mutations.map(({ name }) => name), manifest.requiredMutationNames, `${FIXTURE} mutations`)
/* the fixture row that must match the Fairtest component target */
const CaseName = Object.freeze({ Default: 'default' })
const defaultCase = cases.find(({ name }) => name === CaseName.Default)
expect(defaultCase.story).toBe(COMPONENT_STORY_ID)
expect(defaultCase.label).toBe(COMPONENT_COLLAPSED_LABEL)

async function open(page, fixture, theme) {
  if (fixture.width) await page.setViewportSize({ width: fixture.width, height: 720 })
  await page.goto(storyUrl(fixture.story, theme) + (fixture.args ? `&args=${encodeURIComponent(fixture.args).replaceAll('%3A', ':').replaceAll('%3B', ';').replaceAll('%21', '!')}` : ''))
  await expect(page.getByRole('button', { name: fixture.label, exact: true })).toBeVisible()
}

/** In the page: failure lines for the compact form. */
function measureCompact(fixture) {
  const fail = []
  const root = document.querySelector('.sgd')
  const count = root?.querySelector('.sgd-count')
  if (!root || !count) return [`${fixture.name}: .sgd or .sgd-count missing`]
  const style = getComputedStyle(root)
  if (style.paddingLeft !== '0px') fail.push(`${fixture.name}: padding-left ${style.paddingLeft}, expected 0px`)
  for (const part of ['.sgd-show', '.sgd-spacer']) {
    if (root.querySelector(part)) fail.push(`${fixture.name}: ${part} is rendered`)
  }
  const countStyle = getComputedStyle(count)
  const line = countStyle.lineHeight === 'normal' ? parseFloat(countStyle.fontSize) * 1.5 : parseFloat(countStyle.lineHeight)
  const height = count.getBoundingClientRect().height
  if (height > line + 0.5) fail.push(`${fixture.name}: label ${height}px tall, more than one ${line}px line`)
  if (fixture.bare && style.borderTopWidth !== '0px') fail.push(`${fixture.name}: border-top-width ${style.borderTopWidth}, expected 0px`)
  return fail
}

test.describe('session group disclosure', () => {
  // This suite drives the served Storybook, which starts once for the run and
  // is never restarted. A failed beforeAll stops the rest of the file instead
  // of letting every row fail on a dead port, and the beforeEach keeps a retry
  // or a later row reporting the missing server rather than a connection error.
  test.beforeAll(async () => {
    await assertWebServerServing()
  })
  test.beforeEach(async () => {
    await assertWebServerServing()
  })
  for (const fixture of cases) {
  test(`${fixture.name}: expands, collapses, states its count, and passes axe`, async ({ page, theme }, testInfo) => {
    await open(page, fixture, theme)

    const toggle = page.locator(COMPONENT_SELECTORS.toggle)
    await expect(toggle).toHaveAccessibleName(fixture.label)
    const root = page.locator(COMPONENT_SELECTORS.root)
    const rows = page.locator(COMPONENT_SELECTORS.rows)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toHaveAttribute('aria-controls', 'sgd-story-rows')
    await expect(page.locator(COMPONENT_SELECTORS.label)).toHaveText(fixture.label)
    await expect(toggle.locator('.lucide-chevron-right')).toHaveCount(1)
    await expect(rows).toHaveCount(0)
    // Storybook's default dark theme uses an empty attribute; normalize it here,
    // at the app-owned boundary, without changing the shared theme assertion.
    await expect.poll(() => page.locator('html').evaluate((el) => el.getAttribute('data-theme') || 'dark')).toBe(theme)

    // Design-system contract on computed values, not class strings.
    await expectComputedTokens(page, COMPONENT_SELECTORS.trigger, {
      fontFamilyIncludes: 'mono',
      minFontSize: 14,
      borderRadius: '0px',
    })
    const compact = await page.evaluate(measureCompact, fixture)
    expect(compact, compact.join('\n')).toEqual([])
    const target = await root.locator('.sgd').evaluate((el) => ({
      height: getComputedStyle(el.querySelector('button')).minHeight,
      token: getComputedStyle(el).getPropertyValue('--target-comfortable').trim(),
    }))
    expect(target.height).toBe(target.token)
    await root.screenshot({ path: testInfo.outputPath('collapsed.png') })

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(toggle).toBeFocused()
    await expect(toggle).toHaveAccessibleName(fixture.label)
    await expect(toggle.locator('.lucide-chevron-down')).toHaveCount(1)
    await expect(rows).toBeVisible()
    await expect(rows.getByText(COMPONENT_ROW_TEXTS[0])).toBeVisible()
    await expect(rows.getByText(COMPONENT_ROW_TEXTS[1])).toBeVisible()
    await root.screenshot({ path: testInfo.outputPath('expanded.png') })

    const aria = await page.locator(COMPONENT_SELECTORS.root).ariaSnapshot()
    writeFileSync(testInfo.outputPath('sgd-aria.yml'), aria)
    await testInfo.attach('sgd-aria.yml', {
      path: testInfo.outputPath('sgd-aria.yml'),
      contentType: 'text/yaml',
    })

    const axe = await scanAxe(page)
    writeFileSync(testInfo.outputPath('axe.json'), JSON.stringify(axe, null, 2))
    await testInfo.attach('axe.json', {
      path: testInfo.outputPath('axe.json'),
      contentType: 'application/json',
    })
    const blocking = seriousViolations(axe)
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([])

    await toggle.press('Space')
    await expect(toggle).toBeFocused()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(rows).toHaveCount(0)
    await expect(toggle.locator('.lucide-chevron-right')).toHaveCount(1)
    await toggle.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(rows).toBeVisible()
    await expect(toggle).toBeFocused()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(rows).toHaveCount(0)
  })
  }

  for (const mutation of mutations) {
    test(`mutation: ${mutation.name}`, async ({ page, theme }) => {
      const fixture = cases.find(({ name }) => name === mutation.row)
      await open(page, fixture, theme)
      await assertMutationReported(page, mutation, {
        measure: () => page.evaluate(measureCompact, fixture),
        expected: mutation.expect,
        match: ReportMatch.Prefix,
        settle: () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))),
        clean: true,
      })
    })
  }
})
