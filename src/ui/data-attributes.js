// @ts-check

/**
 * Consumer-supplied HTML `data-*` attributes. Only `data-*` keys with string
 * values are allowed so callers cannot override `className`, `style`, event
 * handlers, or ARIA/DOM attributes through this path.
 *
 * @typedef {Readonly<Record<`data-${string}`, string>>} DataAttributes
 */

const DATA_ATTRIBUTE_PREFIX = 'data-'

/** @type {DataAttributes} */
const EMPTY_DATA_ATTRIBUTES = Object.freeze({})

/**
 * Filter a consumer-supplied attribute bag down to own `data-*` keys with
 * string values. Non-`data-*` keys (such as `className`, `style`, or `on*`
 * handlers), empty `data-` keys, and non-string values are ignored.
 *
 * @param {unknown} attributes
 * @returns {DataAttributes}
 */
export function pickDataAttributes(attributes) {
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) {
    return EMPTY_DATA_ATTRIBUTES
  }
  /** @type {Record<`data-${string}`, string>} */
  const picked = {}
  let count = 0
  for (const [key, value] of Object.entries(attributes)) {
    if (!key.startsWith(DATA_ATTRIBUTE_PREFIX) || key.length <= DATA_ATTRIBUTE_PREFIX.length) continue
    if (typeof value !== 'string') continue
    picked[/** @type {`data-${string}`} */ (key)] = value
    count += 1
  }
  return count === 0 ? EMPTY_DATA_ATTRIBUTES : picked
}
