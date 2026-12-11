/* The mutation step the journeys share. A journey proves its gate fails for the intended reason by
 * applying each named fixture mutation to a mounted page, measuring, undoing it, and requiring a
 * failure that names the mutation's breach. Each journey keeps its own fixture, measure function
 * and loop; this owns the apply-measure-undo-assert step, so the journeys cannot drift apart on it.
 */
import { expect } from '@playwright/test'

/** How a failure line must carry a mutation's expected text: as its start, anywhere in it, or as
    the whole line. */
export const ReportMatch = Object.freeze({ Prefix: 'prefix', Substring: 'substring', Line: 'line' })

const MATCHES = Object.freeze({
  [ReportMatch.Prefix]: (line, text) => line.startsWith(text),
  [ReportMatch.Substring]: (line, text) => line.includes(text),
  [ReportMatch.Line]: (line, text) => line === text,
})

/**
 * Apply one fixture mutation. A `css` mutation adds a style tag. An `attribute` mutation sets
 * `value` on every element `selector` matches, or removes the attribute when it names no value.
 * @returns {Promise<() => Promise<void>>} what undoes it: removes the style tag, or restores those
 *   same elements' attribute
 */
export async function applyMutation(page, mutation) {
  if ('css' in mutation) {
    const style = await page.addStyleTag({ content: mutation.css })
    return () => style.evaluate((node) => node.remove())
  }
  if (!('attribute' in mutation)) throw new Error(`${mutation.name}: a mutation carries css or attribute`)
  const { selector, name, value = null } = mutation.attribute
  const elements = await page.locator(selector).elementHandles()
  expect(elements, `${mutation.name}: ${selector} matches nothing`).not.toHaveLength(0)
  const changed = await page.evaluateHandle(([els, attribute, next]) => els.map((el) => {
    const previous = el.getAttribute(attribute)
    if (next === null) el.removeAttribute(attribute)
    else el.setAttribute(attribute, next)
    return { el, previous }
  }), [elements, name, value])
  return () => changed.evaluate((list, attribute) => list.forEach(({ el, previous }) => {
    if (previous === null) el.removeAttribute(attribute)
    else el.setAttribute(attribute, previous)
  }), name)
}

/**
 * Prove a gate reports one mutation's breach: when `clean`, the page must measure clean first;
 * then apply the mutation, settle, measure, undo it, settle, and require a failure line that
 * carries `expected` the way `match` says.
 * @param {import('@playwright/test').Page} page
 * @param {{name: string, css?: string, attribute?: object}} mutation
 * @param {object} options
 * @param {() => Promise<string[]>} options.measure the gate's failure lines for the page as it is
 * @param {string} options.expected the breach the gate must report
 * @param {string} [options.match] a ReportMatch value; Substring by default
 * @param {() => Promise<unknown>} [options.settle] waits for the page to apply a change
 * @param {boolean} [options.clean] require a clean measure before the mutation
 * @param {number} [options.shown] how many failure lines a failed assertion prints
 * @param {number} [options.pollMs] keep measuring for up to this long while the breach is absent,
 *   for a page that can reflect a change after one settle
 * @returns {Promise<string[]>} the failures measured under the mutation
 */
export async function assertMutationReported(page, mutation, { measure, expected, match = ReportMatch.Substring, settle = async () => {}, clean = false, shown = Infinity, pollMs = 0 }) {
  const matches = Object.hasOwn(MATCHES, match) ? MATCHES[match] : null
  if (!matches) throw new Error(`${mutation.name}: unknown match ${JSON.stringify(match)}; use one of ${Object.values(ReportMatch).join(', ')}`)
  const reported = (failures) => failures.some((line) => matches(line, expected))
  if (clean) {
    const before = await measure()
    expect(before, `${mutation.name}: the page must measure clean first:\n${before.join('\n')}`).toEqual([])
  }
  const undo = await applyMutation(page, mutation)
  await settle()
  let failures = await measure()
  if (pollMs > 0 && !reported(failures)) {
    // the final assertion below keeps the diagnostic, so a timeout here only ends the wait
    await expect.poll(async () => reported(failures = await measure()), { timeout: pollMs }).toBe(true).catch(() => {})
  }
  await undo()
  await settle()
  expect(reported(failures), `${mutation.name}: the gate must report "${expected}", received:\n${failures.slice(0, shown).join('\n')}`).toBe(true)
  return failures
}
