// @ts-check

const partsOf = (/** @type {string} */ path) => path.split('/').filter(Boolean)

/**
 * A short name for each path: the file's own name, with as many folders before it as it takes to
 * tell it from every other file here.
 * @param {readonly string[]} paths
 * @returns {Map<string, string>}
 */
export function shortNames(paths) {
  /** @type {Map<string, string>} */
  const names = new Map()
  let left = [...new Set(paths)]
  for (let size = 1; left.length > 0; size++) {
    /** @type {Map<string, string[]>} */
    const same = new Map()
    for (const path of left) {
      const name = partsOf(path).slice(-size).join('/') || path
      same.set(name, [...(same.get(name) ?? []), path])
    }
    left = []
    for (const [name, sharing] of same) {
      for (const path of sharing) {
        // a path with no folder left to add keeps the name it has
        if (sharing.length === 1 || partsOf(path).length <= size) names.set(path, name)
        else left.push(path)
      }
    }
  }
  return names
}
