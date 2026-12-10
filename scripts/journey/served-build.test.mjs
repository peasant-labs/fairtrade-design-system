// The served-build check without a browser: servedBuildFailures against the cases in
// scripts/testdata/served-build.yaml, and the one-definition rule over the journeys.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { ROOT, loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { servedBuildFailures } from './served-build.mjs'

const FIXTURE = 'scripts/testdata/served-build.yaml'
const MANIFEST = 'scripts/testdata/served-build.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
const JOURNEYS = join(ROOT, 'scripts/journey')

/* The steps the hand copies took: hash an asset's bytes, fetch it (through the page or the
   request fixture, or from the browser), listen for the page's responses, read a response body.
   Only served-build.mjs takes them, so a journey line that does carries its own copy of the check.
   waitForResponse stays allowed: journeys wait on API calls with it. */
const COPY_STEPS = Object.freeze({
  hash: /\bcreateHash\b/,
  requestGet: /\brequest\.get\(/,
  fetch: /\bfetch\(/,
  responseListener: /\.(?:on|once|addListener|waitForEvent)\(\s*['"](?:response|requestfinished)['"]/,
  body: /\.body\(\)/,
})
const copySteps = (line) => Object.keys(COPY_STEPS).filter((step) => COPY_STEPS[step].test(line))

/* A journey's source without its comments, so a commented-out import or call is not a caller:
   block comments that open a line, and // comments that open a line or follow whitespace (a
   URL's :// is not one). A /* inside a string, such as a route glob, is left alone. */
const withoutComments = (source) => source.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/(^|\s)\/\/.*$/gm, '$1')

/** Whether a journey source imports the shared check from its own folder, and calls it. */
function servedBuildUse(source) {
  const code = withoutComments(source)
  return {
    imports: /import\s*\{[^}]*\bassertServedBuild\b[^}]*\}\s*from\s*(['"])\.\/served-build\.mjs\1/.test(code),
    calls: /\bassertServedBuild\(/.test(code),
  }
}

/** Every *.journey.mjs under a folder, as Playwright's testMatch finds them: subfolders included,
    dot folders (run output) left out. Paths use / on every platform. */
const journeyFiles = (dir = JOURNEYS) => readdirSync(dir, { recursive: true })
  .map((path) => path.split(sep).join('/'))
  .filter((path) => path.endsWith('.journey.mjs') && !path.split('/').some((part) => part.startsWith('.')))
  .sort()
const SCAN_PREFIX = 'served-build-scan-'

const toFiles = (files) => files.map(({ asset, kind, served, built }) => ({
  asset,
  kind,
  served: Buffer.from(served),
  built: built === null ? null : Buffer.from(built),
}))

test('each case reports exactly the failures it names', () => {
  assertExactNames(spec.cases.map((c) => c.name), manifest.requiredCaseNames, `${FIXTURE} cases`)
  for (const c of spec.cases) {
    assert.deepEqual(servedBuildFailures(toFiles(c.files), { root: c.root, markers: c.markers }), c.failures, c.name)
  }
})

test('a bad option is refused before anything is compared', () => {
  assertExactNames(spec.refusals.map((r) => r.name), manifest.requiredRefusalNames, `${FIXTURE} refusals`)
  for (const r of spec.refusals) {
    assert.throws(() => servedBuildFailures([], { root: r.root, markers: r.markers }), new RegExp(r.error), r.name)
  }
})

test('the copy guard finds exactly the hand-copy steps each line takes', () => {
  assertExactNames(spec.copies.map((c) => c.name), manifest.requiredCopyNames, `${FIXTURE} copies`)
  assertExactNames([...new Set(spec.copies.flatMap((c) => c.steps))], Object.keys(COPY_STEPS), `${FIXTURE} copy steps`)
  for (const c of spec.copies) assert.deepEqual(copySteps(c.line), c.steps, `${c.name}: ${c.line}`)
})

test('the scan finds every journey under a folder and nothing else', () => {
  assertExactNames(spec.scans.map((s) => s.name), manifest.requiredScanNames, `${FIXTURE} scans`)
  for (const scan of spec.scans) {
    const dir = mkdtempSync(join(tmpdir(), SCAN_PREFIX))
    try {
      for (const file of scan.files) {
        mkdirSync(dirname(join(dir, file)), { recursive: true })
        writeFileSync(join(dir, file), '')
      }
      assert.deepEqual(journeyFiles(dir), [...scan.journeys].sort(), scan.name)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('only an import and a call outside comments make a caller', () => {
  assertExactNames(spec.callers.map((c) => c.name), manifest.requiredCallerCaseNames, `${FIXTURE} callers`)
  for (const c of spec.callers) assert.deepEqual(servedBuildUse(c.source), { imports: c.imports, calls: c.calls }, c.name)
})

test('every journey that checks the served build uses the one definition', () => {
  const callers = []
  for (const file of journeyFiles()) {
    const source = readFileSync(join(JOURNEYS, file), 'utf8')
    source.split('\n').forEach((line, index) => {
      const steps = copySteps(line)
      assert.deepEqual(steps, [], `${file}:${index + 1} carries its own served-build step (${steps.join(', ')}); call assertServedBuild from served-build.mjs instead`)
    })
    const { imports, calls } = servedBuildUse(source)
    assert.equal(imports, calls, `${file}: imports assertServedBuild without calling it, or calls it without importing it from './served-build.mjs'`)
    if (calls) callers.push(file)
  }
  assertExactNames(callers, manifest.requiredCallers, 'served-build callers')
})
