// @ts-check
import { useState } from 'react'

/**
 * Whether two values hold the same data: plain objects, arrays, maps and sets by what is in them,
 * anything else by identity. Shared parts are not read, so a host that keeps its objects costs nothing.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function sameData(a, b) {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, index) => sameData(item, b[index]))
  if (a instanceof Map) return b instanceof Map && a.size === b.size && [...a].every(([key, item]) => b.has(key) && sameData(item, b.get(key)))
  if (a instanceof Set) return b instanceof Set && a.size === b.size && [...a].every((item) => b.has(item))
  const prototype = Object.getPrototypeOf(a)
  if (prototype !== Object.prototype && prototype !== null) return false
  const left = /** @type {Record<string, unknown>} */ (a), right = /** @type {Record<string, unknown>} */ (b)
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && sameData(left[key], right[key]))
}

/**
 * The value, as the same object for as long as what is in it stays the same. A host may build its
 * props again on every render; what is computed from them is then not computed again.
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function useSameValue(value) {
  const [kept, setKept] = useState(() => value)
  if (sameData(kept, value)) return kept
  setKept(() => value)
  return value
}
