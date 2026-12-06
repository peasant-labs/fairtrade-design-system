import { availableParallelism } from 'node:os'

/**
 * Resolve a bounded worker or concurrency cap (`max(1, floor(cpuCount / 4))`,
 * optionally further bounded by `hardMax`). Rejects non-integer or non-positive
 * env overrides instead of silently falling back or uncapping.
 *
 * @param {object} [options]
 * @param {number} [options.cpuCount] logical CPU count
 * @param {string | undefined} [options.envValue] optional override string
 * @param {string} [options.envName] environment variable name for error messages
 * @param {string} [options.caller] caller label for diagnostics
 * @param {number | undefined} [options.hardMax] optional hard upper bound
 * @returns {number} clamped worker count
 */
export function resolveBoundedWorkers({
  cpuCount = availableParallelism(),
  envValue,
  envName = 'FAIRTRADE_MAX_WORKERS',
  caller = 'worker cap',
  hardMax,
} = {}) {
  const cpuCeiling = Math.max(1, Math.floor(cpuCount / 4))
  const ceiling = hardMax === undefined ? cpuCeiling : Math.min(hardMax, cpuCeiling)
  if (envValue === undefined || envValue === '') return ceiling
  const parsed = Number(envValue)
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(
      `${caller}: invalid ${envName} ${JSON.stringify(envValue)} for field "${envName}" at path cli.env; repair: use a positive integer <= ${ceiling}, or unset it.`,
    )
  }
  return Math.min(parsed, ceiling)
}
