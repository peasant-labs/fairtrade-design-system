#!/usr/bin/env node
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import YAML from 'yaml'
import { applyProviderMutationStrategy } from './provider-harnesses.mutation-strategies.mjs'

const manifestPath = resolve('scripts/testdata/provider-harnesses.manifest.yaml')
const document = YAML.parseDocument(readFileSync(manifestPath, 'utf8'), { strict: true, uniqueKeys: true })
if (document.errors.length > 0) throw new Error(`provider harness manifest is invalid: ${document.errors.map((error) => error.message).join('; ')}`)
const manifest = document.toJS()
if (!Array.isArray(manifest?.mutations) || manifest.expectedMutationCount !== manifest.mutations.length) throw new Error('provider harness manifest must contain its exact mutation inventory')
for (const [index, mutation] of manifest.mutations.entries()) {
  if (!Number.isInteger(mutation?.expectedFailedCheckCount) || mutation.expectedFailedCheckCount < 1) {
    throw new Error(`provider harness manifest mutation ${index} (${mutation?.name ?? 'unnamed'}) must declare a positive integer expectedFailedCheckCount`)
  }
}

const libraryPath = resolve('dist/lib')
const entryPath = resolve(libraryPath, 'ui.js')

/**
 * Every built module reachable from `dist/lib/ui.js`, followed transitively across
 * preserved subdirectories.
 * @returns {string[]} absolute file paths
 */
function resolveUiClosure() {
  const seen = new Set()
  const queue = [entryPath]
  const importRe = /(?:from\s*|import\s*\(?\s*)["'](\.\.?\/[^"']+\.js)["']/g
  while (queue.length) {
    const file = queue.shift()
    if (seen.has(file) || !existsSync(file)) continue
    seen.add(file)
    const text = readFileSync(file, 'utf8')
    const baseDir = dirname(file)
    for (const match of text.matchAll(importRe)) {
      const next = resolve(baseDir, match[1])
      if (next.startsWith(libraryPath)) queue.push(next)
    }
  }
  return [...seen]
}

const uiClosure = resolveUiClosure()
const uiClosureSet = new Set(uiClosure)

/**
 * Resolve the single entry-reachable module that carries a source file. With
 * output.preserveModules (root `src`) each source file ships as its own module
 * under dist/lib at the same relative path, with a `.js` extension, so each
 * mutation target is located across ui.js's transitive closure by that path.
 * Older bundler releases also marked the module with `//#region <sourceName>`;
 * a module carrying that marker counts too, so the guard below still sees a
 * source that was folded into another module.
 *
 * @param {string} label      the target name used in the manifest
 * @param {string} sourceName the source file to locate, relative to the repository
 * @returns {string} absolute path to the module holding that source
 */
function resolveChunkForRegion(label, sourceName) {
  const preserved = resolve(libraryPath, sourceName.replace(/^src\//, '').replace(/\.jsx?$/, '.js'))
  const candidates = uiClosure.filter((path) => path === preserved || readFileSync(path, 'utf8').includes(`//#region ${sourceName}`))
  if (candidates.length !== 1) {
    throw new Error(
      `provider harness mutations require exactly one production module carrying ${sourceName} for target "${label}", received ${candidates.length}; ` +
        'update the target resolution in scripts/provider-harnesses.mutations.mjs.',
    )
  }
  return candidates[0]
}
const sourcePaths = {
  'provider-policy': resolveChunkForRegion('provider-policy', 'src/ui/provider-policy.js'),
  'brand-geometry': resolveChunkForRegion('brand-geometry', 'src/ui/brand-geometry.js'),
  ui: resolveChunkForRegion('ui', 'src/ui/transcript/TurnCard.jsx'),
  'graph-visuals': resolveChunkForRegion('graph-visuals', 'src/ui/transcript/graph/GraphTurnNode.jsx'),
}
const STRATEGY_TARGET_OVERRIDE = Object.freeze({
  'mutate-strike-mark': 'brand-geometry',
})
const librarySnapshot = snapshotLibrary(libraryPath)

const REPORT_LINE = /^PROVIDER_HARNESS_REPORT=(.+)$/m

/**
 * Run scripts/provider-harnesses.test.mjs (optionally against a mutated
 * production entry module) and parse its structured PROVIDER_HARNESS_REPORT
 * trailer -- the single source of truth for how many checks executed and
 * how many failed. Never inspect combined stdout/stderr for a bare
 * substring: that only proves SOME text appeared somewhere, not that the
 * full expected check inventory ran with exactly the designated failures.
 */
function runHarnessGate(env, label) {
  const result = spawnSync(process.execPath, ['scripts/provider-harnesses.test.mjs'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, ...env },
  })
  if (result.error) throw new Error(`${label}: process failed to start (${result.error.message})`)
  const match = REPORT_LINE.exec(result.stdout ?? '')
  if (!match) {
    throw new Error(`${label}: provider-harnesses.test.mjs did not print a PROVIDER_HARNESS_REPORT trailer; stdout was ${JSON.stringify(result.stdout)}, stderr was ${JSON.stringify(result.stderr)}`)
  }
  let report
  try {
    report = JSON.parse(match[1])
  } catch (error) {
    throw new Error(`${label}: PROVIDER_HARNESS_REPORT trailer was not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!Number.isInteger(report.totalChecks) || !Number.isInteger(report.failedChecks) || !Array.isArray(report.failures) || report.failures.length !== report.failedChecks) {
    throw new Error(`${label}: PROVIDER_HARNESS_REPORT trailer had an inconsistent shape: ${JSON.stringify(report)}`)
  }
  return { status: result.status, report }
}

let baseline
try {
  // Setup control: prove the harness itself is clean against the real,
  // unmutated production bundle BEFORE trusting any mutant result. This rules
  // out the possibility that a mutation's designated failure is coincidental
  // (e.g. a pre-existing, unrelated failure already present in dist/lib) and
  // establishes the exact total check inventory every mutant run must match.
  baseline = runHarnessGate({ FAIRTRADE_PROVIDER_MODULE: undefined }, 'baseline (unmutated dist/lib/ui.js)')
  if (baseline.status !== 0 || baseline.report.failedChecks !== 0 || baseline.report.totalChecks < 1) {
    throw new Error(`baseline provider harness gate must pass cleanly with at least one check before any mutation runs; received ${JSON.stringify(baseline.report)}`)
  }

  for (const [index, mutation] of manifest.mutations.entries()) {
    const resolvedTarget = (mutation?.strategy && STRATEGY_TARGET_OVERRIDE[mutation.strategy]) || mutation?.target
    if (!mutation || typeof mutation !== 'object' || !Object.hasOwn(sourcePaths, resolvedTarget)) throw new Error(`mutation ${index} has an unsupported target`)
    const sourcePath = sourcePaths[resolvedTarget]
    const source = readFileSync(sourcePath, 'utf8')
    const mutatedSource = applyMutation(source, mutation)
    if (!uiClosureSet.has(sourcePath)) throw new Error(`${mutation.name}: production UI entry does not transitively import ${relative(libraryPath, sourcePath)}`)
    const isolatedRoot = createIsolatedBundle()
    try {
      const isolatedLibraryPath = resolve(isolatedRoot, 'lib')
      const isolatedSourcePath = resolve(isolatedLibraryPath, relative(libraryPath, sourcePath))
      writeFileSync(isolatedSourcePath, mutatedSource)

      const { status, report } = runHarnessGate({ FAIRTRADE_PROVIDER_MODULE: resolve(isolatedLibraryPath, 'ui.js') }, mutation.name)
      if (status === 0) throw new Error(`${mutation.name}: isolated production mutation survived the focused behavior gate; report was ${JSON.stringify(report)}`)
      if (report.totalChecks !== baseline.report.totalChecks) {
        throw new Error(`${mutation.name}: expected the full baseline check inventory (${baseline.report.totalChecks}) to run under the mutation, received ${report.totalChecks}; the mutation likely short-circuited the gate before every check executed`)
      }
      if (report.failedChecks !== mutation.expectedFailedCheckCount) {
        throw new Error(`${mutation.name}: expected exactly ${mutation.expectedFailedCheckCount} failed check(s) and every other check in the ${baseline.report.totalChecks}-check inventory to pass, received ${report.failedChecks} failed: ${JSON.stringify(report.failures)}`)
      }
      if (!report.failures.some((failure) => failure.includes(mutation.expectedError))) {
        throw new Error(`${mutation.name}: none of the ${report.failedChecks} failed check(s) matched the designated diagnostic; expected a failure containing ${JSON.stringify(mutation.expectedError)}, received ${JSON.stringify(report.failures)}`)
      }
    } finally {
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  }
} finally {
  assertLibrarySnapshot(librarySnapshot)
  assertNoProviderMutationDirectories()
}

console.log(`provider harness mutations: ${manifest.mutations.length} isolated production mutations were killed, each proven against the full ${baseline.report.totalChecks}-check baseline inventory.`)

function applyMutation(source, mutation) {
  if (!mutation.strategy) {
    const occurrences = source.split(mutation.find).length - 1
    if (occurrences !== 1) throw new Error(`${mutation.name}: literal mutation target must occur exactly once in the production bundle, received ${occurrences}`)
    return source.replace(mutation.find, mutation.replace)
  }
  return applyProviderMutationStrategy(source, mutation, mutateRegion)
}

function createIsolatedBundle() {
  const root = mkdtempSync(join(tmpdir(), 'fairtrade-provider-harness-'))
  try {
    cpSync(libraryPath, resolve(root, 'lib'), { recursive: true })
    symlinkSync(resolve('node_modules'), resolve(root, 'node_modules'), 'dir')
    return root
  } catch (error) {
    rmSync(root, { recursive: true, force: true })
    throw error
  }
}

function assertNoProviderMutationDirectories() {
  const directories = []
  collectProviderMutationDirectories(resolve('dist'), directories)
  if (directories.length > 0) {
    throw new Error(`provider mutation cleanup left directories beneath dist: ${directories.join(', ')}; remove them before packaging and rerun the mutation gate`)
  }
}

function snapshotLibrary(directory) {
  const files = new Map()
  collectLibraryFiles(directory, files)
  return files
}

function collectLibraryFiles(directory, files) {
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((left, right) => left.name.localeCompare(right.name))) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      collectLibraryFiles(path, files)
    } else if (entry.isFile()) {
      files.set(relative(libraryPath, path), createHash('sha256').update(readFileSync(path)).digest('hex'))
    } else {
      throw new Error(`provider mutation snapshot encountered a non-regular dist/lib entry at ${path}; remove it before running the mutation gate`)
    }
  }
}

function assertLibrarySnapshot(before) {
  const after = snapshotLibrary(libraryPath)
  const differences = []
  for (const [path, hash] of before) {
    if (!after.has(path)) differences.push(`removed ${path}`)
    else if (after.get(path) !== hash) differences.push(`modified ${path}`)
  }
  for (const path of after.keys()) {
    if (!before.has(path)) differences.push(`added ${path}`)
  }
  if (differences.length > 0) {
    throw new Error(`provider mutation changed the packed dist/lib tree: ${differences.sort().join(', ')}; mutation sandboxes must remain outside dist/lib`)
  }
}

function collectProviderMutationDirectories(directory, matches) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('.provider-harness-') || entry.name.startsWith('fairtrade-provider-harness-')) matches.push(path)
    collectProviderMutationDirectories(path, matches)
  }
}

function mutateRegion(source, mutation, sourceName, pattern, replacement) {
  const marker = `//#region ${sourceName}`
  let start = source.indexOf(marker)
  if (start < 0) {
    // When a module shares a chunk with a neighbour the bundler can fold its region into that
    // neighbour's, leaving no marker of its own. The module's validation message names its source
    // path, so the region that holds that message is the module's.
    const named = source.indexOf(`at ${sourceName} during`)
    if (named >= 0) start = source.lastIndexOf('//#region', named)
  }
  let end = start < 0 ? -1 : source.indexOf('//#endregion', start)
  if (start < 0 && !source.includes('//#region')) {
    // A bundler release that marks no regions ships each preserved module as its own file, and
    // resolveChunkForRegion picked this file by the source's preserved path, so the whole file is
    // the module's region.
    start = 0
    end = source.length
  }
  if (start < 0 || end < 0) throw new Error(`${mutation.name}: production bundle is missing the ${sourceName} region marker`)
  const region = source.slice(start, end)
  const matches = [...region.matchAll(new RegExp(pattern.source, 'g'))]
  if (matches.length !== 1) throw new Error(`${mutation.name}: semantic mutation target must occur exactly once in ${sourceName}, received ${matches.length}`)
  return source.slice(0, start) + region.replace(pattern, replacement) + source.slice(end)
}
