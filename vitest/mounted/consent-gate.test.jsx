// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import ConsentDialog from '../../src/ui/ConsentDialog.jsx'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import YAML from 'yaml'
import { assertExactNames, assertFields } from '../../scripts/mounted-parts.mjs'
import { walkCss, isStyleRule } from '../../scripts/css-source.mjs'

/* The consent gate renders in the dialog's pinned foot, above the buttons, and
 * never in the scrolling body. jsdom does no layout, so this pins the DOM
 * placement that the stylesheet's flex: none foot keeps on screen; the
 * Storybook stories and their screenshots cover the rendered look. */

// Vitest exposes a transformed import.meta.url, not always a file: URL, so the
// repository-root fixture paths resolve from the command's working directory.
const FIXTURE_PATH = 'scripts/testdata/consent-gate.yaml'
const MANIFEST_PATH = 'scripts/testdata/consent-gate.manifest.yaml'
const STYLESHEET_PATH = 'src/ui/ConsentDialog.css'
const readYaml = (path) => YAML.parse(readFileSync(resolve(process.cwd(), path), 'utf8'), { strict: true, uniqueKeys: true })
const fixture = readYaml(FIXTURE_PATH)
const manifest = readYaml(MANIFEST_PATH)
assertExactNames(fixture.cases.map((row) => row.name), manifest.requiredCaseNames, 'consent-gate cases')

const CASE_FIELDS = ['name', 'requireConsent', 'childChoiceRow', 'gateInFoot', 'bodyCheckboxes', 'primaryEnabledBeforeTick', 'primaryEnabledAfterTick']

globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** @type {HTMLDivElement | null} */
let container = null
/** @type {import('react-dom/client').Root | null} */
let root = null

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount())
    root = null
  }
  if (container) {
    container.remove()
    container = null
  }
})

/**
 * Mount one open ConsentDialog and return its panel.
 * @param {{ requireConsent: boolean, childChoiceRow: boolean }} testCase
 * @returns {Promise<HTMLElement>}
 */
async function mount(testCase) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(
      <ConsentDialog
        open
        title="leave the collective"
        intro="a lede"
        requireConsent={testCase.requireConsent}
        consentLabel={fixture.consentLabel}
        onCancel={() => {}}
        onConfirm={() => {}}
      >
        {testCase.childChoiceRow && (
          <label className="cns-consent">
            <input type="checkbox" className="cns-consent-box" />
            <span className="cns-consent-label">also retract my contributions</span>
          </label>
        )}
      </ConsentDialog>,
    )
  })
  const panel = document.querySelector('[role="dialog"]')
  if (!(panel instanceof HTMLElement)) throw new Error('the dialog panel did not mount')
  return panel
}

describe('ConsentDialog consent gate placement', () => {
  for (const testCase of fixture.cases) {
    it(testCase.name, async () => {
      assertFields(testCase, CASE_FIELDS, `consent-gate case ${testCase.name}`)
      const panel = await mount(testCase)
      const body = panel.querySelector('.cns-body')
      const foot = panel.querySelector('.cns-foot')
      const actions = foot?.querySelector('.cns-actions')
      expect(body).not.toBeNull()
      expect(actions).not.toBeNull()

      expect(body?.querySelectorAll('input[type="checkbox"]').length).toBe(testCase.bodyCheckboxes)

      const gate = foot?.querySelector('label.cns-consent input[type="checkbox"]') ?? null
      if (testCase.gateInFoot) {
        expect(gate).not.toBeNull()
        expect(gate?.closest('label')?.textContent).toBe(fixture.consentLabel)
        // the gate leads the foot, so it reads before the action it unlocks.
        const follows = gate?.compareDocumentPosition(actions)
        expect(Boolean((follows ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
      } else {
        expect(gate).toBeNull()
      }

      const primary = actions?.querySelector('.cns-btn--primary')
      expect(primary).toBeInstanceOf(HTMLButtonElement)
      expect(primary?.disabled).toBe(!testCase.primaryEnabledBeforeTick)
      if (gate) await act(async () => gate.click())
      expect(primary?.disabled).toBe(!testCase.primaryEnabledAfterTick)
    })
  }
})

/* jsdom does no layout, so the shrink rule is read from the stylesheet: a row
 * in the capped, scrolling body must opt out of flex shrinking, or a wrapped
 * label is clipped at the row's min-height on a narrow screen. */
describe('ConsentDialog body rows keep their height', () => {
  const blocks = walkCss(readFileSync(resolve(process.cwd(), STYLESHEET_PATH), 'utf8')).blocks.filter(isStyleRule)
  const shrinkOff = (decl) =>
    fixture.shrinkOffDeclarations.some((off) => decl.prop === off.prop && decl.value === off.value)
  for (const selector of fixture.bodyRowsKeepTheirHeight) {
    it(`${selector} does not shrink`, () => {
      const rules = blocks.filter((block) => block.context.length === 0 && block.prelude === selector)
      expect(rules.length).toBeGreaterThan(0)
      expect(rules.some((block) => block.decls.some(shrinkOff))).toBe(true)
    })
  }
})
