// @ts-check
/**
 * How much of a code area came from sessions: the share of its files, from 0 to 1. Undefined when the
 * area has no counted files, so an area nobody counted never reads as 0%.
 *
 * @param {unknown} recordedFiles
 * @param {unknown} totalFiles
 * @returns {number | undefined}
 */
export function sessionShare(recordedFiles, totalFiles) {
  const total = Number(totalFiles) || 0
  if (total <= 0) return undefined
  return Math.max(0, Math.min(1, (Number(recordedFiles) || 0) / total))
}

/** A share as a whole percent: "75%". @param {number} share */
export const sharePercent = (share) => `${Math.round(share * 100)}%`
