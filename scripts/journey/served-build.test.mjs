// The served-build check without a browser: servedBuildFailures against the cases in
// scripts/testdata/served-build.yaml, and the one-definition rule over the journeys, the mounted
// probes outside this folder, and Fairtest's provenance comparison.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import ts from 'typescript'
import { ROOT, loadStrictYaml, assertExactNames } from '../css-source.mjs'
import { CATALOG, REGENERATE, catalogFiles } from './catalog-gate.mjs'
import { servedBuildFailures } from './served-build.mjs'

const FIXTURE = 'scripts/testdata/served-build.yaml'
const MANIFEST = 'scripts/testdata/served-build.manifest.yaml'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
const SCRIPTS = join(ROOT, 'scripts')
const JOURNEYS = join(SCRIPTS, 'journey')
const HELPER = './served-build.mjs'
const CHECK = 'assertServedBuild'
/** The comparison a caller that keeps only served digests (Fairtest) makes through. */
const DIGEST_CHECK = 'buildMismatch'

/** The specifier a module under scripts/ imports the shared check with. */
function helperFor(file) {
  const path = relative(dirname(join(SCRIPTS, file)), join(JOURNEYS, HELPER))
  return path.startsWith('.') ? path : `./${path}`
}

/* The steps the hand copies took: hash an asset's bytes, fetch it (through the page or the
   request fixture, or from the browser), listen for the page's responses, read a response body.
   Only served-build.mjs takes them, so a journey line that does carries its own copy of the check.
   waitForResponse stays allowed: journeys wait on API calls with it. */
const COPY_STEPS = Object.freeze({
  hash: /\bcreateHash\b/,
  requestGet: /\brequest\.get\(/,
  fetch: /\bfetch\(/,
  responseListener: /\.(?:on|once|waitForEvent)\(['"]response['"]/,
  body: /\.body\(\)/,
})
const copySteps = (line) => Object.keys(COPY_STEPS).filter((step) => COPY_STEPS[step].test(line))

/** Whether a source imports the shared check from the helper (./served-build.mjs for a journey),
    and calls it, by its own name or the name it is imported as. The source is parsed, so a comment
    or a string never counts as either. */
function servedBuildUse(source, { helper = HELPER, check = CHECK } = {}) {
  const file = ts.createSourceFile('journey.mjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const names = new Set()
  for (const statement of file.statements) {
    const named = ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === helper ? statement.importClause?.namedBindings : undefined
    for (const el of named && ts.isNamedImports(named) ? named.elements : []) if ((el.propertyName ?? el.name).text === check) names.add(el.name.text)
  }
  let calls = false
  const walk = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && (names.has(node.expression.text) || node.expression.text === check)) calls = true
    ts.forEachChild(node, walk)
  }
  walk(file)
  return { imports: names.size > 0, calls }
}

/** The guard's verdict on one journey: a failure for each line that takes a copy step, and one when
    it imports the shared check without calling it or calls it without importing it. A journey that
    imports and calls it is a caller. */
function journeyVerdict(file, source, helper = HELPER) {
  const failures = source.split('\n').flatMap((line, index) => {
    const steps = copySteps(line)
    return steps.length ? [`${file}:${index + 1} carries its own served-build step (${steps.join(', ')}); call ${CHECK} from ${helper} instead`] : []
  })
  const { imports, calls } = servedBuildUse(source, { helper })
  if (imports && !calls) failures.push(`${file} imports ${CHECK} and never calls it`)
  if (calls && !imports) failures.push(`${file} calls ${CHECK} without importing it from ${helper}`)
  return { caller: imports && calls, failures }
}

/** Every journey file Playwright collects, read from the catalog that catalog-gate.mjs holds equal
    to `playwright test --list` in the same CI step. */
const journeyFiles = () => catalogFiles(JSON.parse(readFileSync(join(ROOT, CATALOG), 'utf8')))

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

test('a journey fails on each copy step, and on an import without a call or a call without an import', () => {
  assertExactNames(spec.journeys.map((j) => j.name), manifest.requiredJourneyCaseNames, `${FIXTURE} journeys`)
  for (const j of spec.journeys) assert.deepEqual(journeyVerdict('journey.mjs', j.source), { caller: j.caller, failures: j.failures }, j.name)
})

test('the catalog lists every top-level journey in scripts/journey/, and only journeys that exist', () => {
  const listed = journeyFiles()
  assert.deepEqual(readdirSync(JOURNEYS).filter((name) => name.endsWith('.journey.mjs') && !listed.includes(name)), [], `journeys missing from ${CATALOG}: regenerate it with ${REGENERATE}. Playwright lists only journeys that declare a test, so one still missing after that needs a test.`)
  assert.deepEqual(listed.filter((file) => !existsSync(join(JOURNEYS, file))), [], `${CATALOG} lists journeys that do not exist: regenerate it with ${REGENERATE}.`)
})

test('every journey that checks the served build uses the one definition', () => {
  const verdicts = journeyFiles().map((file) => ({ file, ...journeyVerdict(file, readFileSync(join(JOURNEYS, file), 'utf8')) }))
  assert.deepEqual(verdicts.flatMap((verdict) => verdict.failures), [])
  assertExactNames(verdicts.filter((verdict) => verdict.caller).map((verdict) => verdict.file), manifest.requiredCallers, 'served-build callers')
})

/** The mounted probes at the top of scripts/: *.probe.mjs, *-probe.mjs and *.browser.mjs. */
const probeFiles = () => readdirSync(SCRIPTS).filter((name) => /(?:\.probe|-probe|\.browser)\.mjs$/.test(name))

test('every mounted probe outside scripts/journey checks the served build through the one definition', () => {
  assertExactNames(probeFiles(), manifest.requiredProbeCallers, 'mounted probes in scripts/ (a new probe calls assertServedBuild and is listed in requiredProbeCallers)')
  const verdicts = manifest.requiredProbeCallers.map((file) => ({ file, ...journeyVerdict(file, readFileSync(join(SCRIPTS, file), 'utf8'), helperFor(file)) }))
  assert.deepEqual(verdicts.flatMap((verdict) => verdict.failures), [])
  assert.deepEqual(verdicts.filter((verdict) => !verdict.caller).map((verdict) => verdict.file), [], `each probe must import ${CHECK} from served-build.mjs and call it`)
})

test("Fairtest compares its served digests through the check's comparison", () => {
  for (const file of manifest.requiredDigestCallers) {
    assert.deepEqual(servedBuildUse(readFileSync(join(SCRIPTS, file), 'utf8'), { helper: helperFor(file), check: DIGEST_CHECK }), { imports: true, calls: true }, `${file} must import ${DIGEST_CHECK} from served-build.mjs and call it`)
  }
})
