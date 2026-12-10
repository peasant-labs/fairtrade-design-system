// The served-build check without a browser: servedBuildFailures against the cases in
// scripts/testdata/served-build.yaml, and the one-definition rule over the journeys.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { ROOT, loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { servedBuildFailures } from './served-build.mjs'

const FIXTURE = 'scripts/testdata/served-build.yaml'
const MANIFEST = 'scripts/testdata/served-build.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
const JOURNEYS = join(ROOT, 'scripts/journey')

/* The steps a hand copy takes: hash an asset's bytes; fetch it through the page, the request
   fixture or the browser; capture the page's responses; read a response body. Only
   served-build.mjs takes them, so a journey line that does carries its own copy of the check. */
const COPY_STEPS = [/\bcreateHash\b/, /\brequest\.get\(/, /\bfetch\(/, /\.on\(\s*['"]response['"]/, /\.body\(\)/]
const copyStep = (line) => COPY_STEPS.find((step) => step.test(line))

/* A journey's source with its comments removed, so a commented-out import or call is not a
   caller: block comments, and lines that are only a // comment. */
const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/** Whether a journey source imports the shared check and calls it on a page. */
function servedBuildUse(source) {
  const code = withoutComments(source)
  return {
    imports: /import\s*\{[^}]*\bassertServedBuild\b[^}]*\}\s*from\s*'(?:\.\/|(?:\.\.\/)+)served-build\.mjs'/.test(code),
    calls: /\bassertServedBuild\(page\b/.test(code),
  }
}

/** Every *.journey.mjs Playwright's testMatch finds under scripts/journey, subfolders included;
    dot folders hold run output. */
const journeyFiles = () => readdirSync(JOURNEYS, { recursive: true })
  .filter((path) => path.endsWith('.journey.mjs') && !path.split(sep).some((part) => part.startsWith('.')))
  .sort()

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

test('the copy guard trips on each hand-copy shape and passes a journey line', () => {
  assertExactNames(spec.copies.map((c) => c.name), manifest.requiredCopyNames, `${FIXTURE} copies`)
  for (const c of spec.copies) {
    assert.equal(copyStep(c.line) !== undefined, c.flagged, `${c.name}: must ${c.flagged ? 'trip' : 'pass'} the copy guard: ${c.line}`)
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
      const step = copyStep(line)
      assert.equal(step, undefined, `${file}:${index + 1} carries its own served-build step (${step}); call assertServedBuild from served-build.mjs instead`)
    })
    const { imports, calls } = servedBuildUse(source)
    assert.equal(imports, calls, `${file}: imports assertServedBuild without calling it, or calls it without importing it`)
    if (calls) callers.push(file)
  }
  assertExactNames(callers, manifest.requiredCallers, 'served-build callers')
})
