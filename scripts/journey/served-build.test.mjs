// The served-build check without a browser: servedBuildFailures against the cases in
// scripts/testdata/served-build.yaml, and the one-definition rule over the journeys.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { servedBuildFailures } from './served-build.mjs'

const FIXTURE = 'scripts/testdata/served-build.yaml'
const MANIFEST = 'scripts/testdata/served-build.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
const JOURNEYS = join(ROOT, 'scripts/journey')

/* The two steps every hand copy took: fetch an asset from the server, and hash it. Only
   served-build.mjs takes them, so a journey that does is carrying its own copy of the check. */
const COPY_STEPS = [/\bcreateHash\b/, /\brequest\.get\(/]
const copyStep = (line) => COPY_STEPS.find((step) => step.test(line))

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

test('the copy guard trips on a hand copy and passes a journey line', () => {
  for (const line of spec.copies.flagged) assert.ok(copyStep(line), `must trip the copy guard: ${line}`)
  for (const line of spec.copies.allowed) assert.equal(copyStep(line), undefined, `must pass the copy guard: ${line}`)
})

test('every journey that checks the served build uses the one definition', () => {
  const callers = []
  for (const file of readdirSync(JOURNEYS).filter((name) => name.endsWith('.journey.mjs')).sort()) {
    const source = readFileSync(join(JOURNEYS, file), 'utf8')
    source.split('\n').forEach((line, index) => {
      const step = copyStep(line)
      assert.equal(step, undefined, `${file}:${index + 1} carries its own served-build step (${step}); call assertServedBuild from served-build.mjs instead`)
    })
    const imports = /import\s*\{[^}]*\bassertServedBuild\b[^}]*\}\s*from\s*'\.\/served-build\.mjs'/.test(source)
    const calls = /\bassertServedBuild\(page\b/.test(source)
    assert.equal(imports, calls, `${file}: imports assertServedBuild without calling it, or calls it without importing it`)
    if (calls) callers.push(file)
  }
  assertExactNames(callers, manifest.requiredCallers, 'served-build callers')
})
