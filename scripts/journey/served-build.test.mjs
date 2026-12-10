// The served-build check without a browser: servedBuildFailures against the cases in
// scripts/testdata/served-build.yaml, and the one-definition rule over the journeys.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { ROOT, loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { servedBuildFailures } from './served-build.mjs'

const FIXTURE = 'scripts/testdata/served-build.yaml'
const MANIFEST = 'scripts/testdata/served-build.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
const JOURNEYS = join(ROOT, 'scripts/journey')
const CATALOG = 'scripts/testdata/journey-catalog.json'
const TITLE_SEPARATOR = ' › '
const HELPER = './served-build.mjs'
const CHECK = 'assertServedBuild'

/* The steps the hand copies took: hash an asset's bytes, fetch it (through the page or the
   request fixture, or from the browser), listen for the page's responses, read a response body.
   Only served-build.mjs takes them, so a journey line that does carries its own copy of the check.
   waitForResponse stays allowed: journeys wait on API calls with it. */
const COPY_STEPS = Object.freeze({
  hash: /\bcreateHash\b/,
  requestGet: /\brequest\.get\(/,
  fetch: /\bfetch\(/,
  responseListener: /\.(?:on|once|waitForEvent)\(\s*['"]response['"]/,
  body: /\.body\(\)/,
})
const copySteps = (line) => Object.keys(COPY_STEPS).filter((step) => COPY_STEPS[step].test(line))

/** Whether a journey source imports the shared check from ./served-build.mjs, and calls it. The
    source is parsed, so a comment or a string never counts as either. */
function servedBuildUse(source) {
  const use = { imports: false, calls: false }
  const walk = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === HELPER) {
      const named = node.importClause?.namedBindings
      if (named && ts.isNamedImports(named) && named.elements.some((el) => (el.propertyName ?? el.name).text === CHECK)) use.imports = true
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === CHECK) use.calls = true
    ts.forEachChild(node, walk)
  }
  walk(ts.createSourceFile('journey.mjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS))
  return use
}

/** Every journey file Playwright collects, read from the catalog that catalog-gate.mjs holds
    equal to `playwright test --list` in the same CI step: the file part of each title. */
const journeyFiles = () => [...new Set(JSON.parse(readFileSync(join(ROOT, CATALOG), 'utf8')).map((pair) => pair.title.split(TITLE_SEPARATOR)[0]))].sort()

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

test('only a parsed import and call make a caller', () => {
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
    assert.equal(imports, calls, `${file}: imports ${CHECK} without calling it, or calls it without importing it from '${HELPER}'`)
    if (calls) callers.push(file)
  }
  assertExactNames(callers, manifest.requiredCallers, 'served-build callers')
})
