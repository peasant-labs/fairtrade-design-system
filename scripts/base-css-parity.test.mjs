#!/usr/bin/env node
/* Parity of the published base stylesheet with the app's base layer. packages/tokens/base.css is
   the consumer-safe subset of `@layer base` in src/index.css, restated by hand in buildBaseCss()
   (scripts/gen-llm-artifacts.mjs) with each Tailwind @apply resolved. Every style rule in either
   base layer must be in the other with the same declarations, unless the fixture names it as one
   file's own and says why. Data: scripts/testdata/base-css-parity.yaml (+ .manifest.yaml).
   Run: node --test scripts/base-css-parity.test.mjs */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, walkCss, isStyleRule, loadStrictYaml, assertExactNames } from './css-source.mjs'

const FIXTURE = 'scripts/testdata/base-css-parity.yaml'
const MANIFEST = 'scripts/testdata/base-css-parity.manifest.yaml'
const SOURCE = 'src/index.css'
const BASE = 'packages/tokens/base.css'
const LAYER = '@layer base'
const APPLY = '--apply'
const spec = loadStrictYaml(FIXTURE)
const manifest = loadStrictYaml(MANIFEST)
const FILES = Object.freeze({ source: SOURCE, base: BASE })
const read = (file) => readFileSync(join(ROOT, file), 'utf8')

/** Each style rule in a sheet's base layer, by its context inside the layer and its selector, to
    its declarations. walkCss drops at-rule statements, so an @apply is read as an APPLY
    declaration first. A sheet that is all base layer (base.css) reports any rule outside it. */
function baseRules(css, file, failures, { allLayered = false } = {}) {
  const rules = new Map()
  for (const block of walkCss(css.replace(/@apply\s+([^;}]+);/g, `${APPLY}: $1;`)).blocks) {
    if (!isStyleRule(block)) continue
    if (block.context[0] !== LAYER) {
      if (allLayered) failures.push(`${file} holds ${block.prelude} outside ${LAYER}`)
      continue
    }
    const name = [...block.context.slice(1), block.prelude].join(' > ')
    if (rules.has(name)) failures.push(`${file} holds ${name} twice in its base layer`)
    rules.set(name, block.decls)
  }
  return rules
}

/** A rule's declarations as sorted "prop: value" lines, each @apply utility resolved through the
    fixture; a utility the fixture does not resolve is reported, and its name recorded as used. */
function declarations(name, decls, file, failures, used) {
  const lines = []
  for (const { prop, value } of decls) {
    if (prop !== APPLY) {
      lines.push(`${prop}: ${value}`)
      continue
    }
    for (const utility of value.split(/\s+/)) {
      used.add(utility)
      const resolved = spec.apply[utility]
      if (resolved) lines.push(`${resolved.prop}: ${resolved.value}`)
      else failures.push(`${name}: ${file} applies ${utility}, which ${FIXTURE} does not resolve`)
    }
  }
  return lines.sort()
}

/** What keeps the two base layers from agreeing, or an empty list. */
function parityFailures(sourceCss, baseCss) {
  const failures = []
  const used = new Set()
  const sourceOnly = new Set(spec.sourceOnly.map((row) => row.name))
  const baseOnly = new Set(spec.baseOnly.map((row) => row.name))
  const source = baseRules(sourceCss, SOURCE, failures)
  const base = baseRules(baseCss, BASE, failures, { allLayered: true })
  for (const [name, decls] of source) {
    const ours = declarations(name, decls, SOURCE, failures, used)
    if (!base.has(name)) {
      if (!sourceOnly.has(name)) failures.push(`${name} is in ${SOURCE} but not in ${BASE}`)
      continue
    }
    if (sourceOnly.has(name)) failures.push(`${name} is named source-only in ${FIXTURE} but is in ${BASE}`)
    if (baseOnly.has(name)) failures.push(`${name} is named base-only in ${FIXTURE} but is in ${SOURCE}`)
    const theirs = declarations(name, base.get(name), BASE, failures, new Set())
    const onlyOurs = ours.filter((line) => !theirs.includes(line))
    const onlyTheirs = theirs.filter((line) => !ours.includes(line))
    if (onlyOurs.length || onlyTheirs.length) failures.push(`${name}: only ${SOURCE} has ${JSON.stringify(onlyOurs)}; only ${BASE} has ${JSON.stringify(onlyTheirs)}`)
  }
  for (const name of base.keys()) {
    if (!source.has(name) && !baseOnly.has(name)) failures.push(`${name} is in ${BASE} but not in ${SOURCE}`)
  }
  for (const name of sourceOnly) if (!source.has(name)) failures.push(`${FIXTURE} names ${name} source-only, but ${SOURCE} has no such rule`)
  for (const name of baseOnly) if (!base.has(name)) failures.push(`${FIXTURE} names ${name} base-only, but ${BASE} has no such rule`)
  for (const utility of Object.keys(spec.apply)) if (!used.has(utility)) failures.push(`${FIXTURE} resolves ${utility}, which ${SOURCE}'s base layer never applies`)
  return failures
}

test('the published base stylesheet restates the app base layer', () => {
  assert.deepEqual(parityFailures(read(SOURCE), read(BASE)), [])
})

test('every rule one file holds alone says why', () => {
  for (const row of [...spec.sourceOnly, ...spec.baseOnly]) {
    assert.ok(typeof row.reason === 'string' && row.reason.trim().length > 0, `${FIXTURE}: ${row.name} needs a reason`)
  }
})

test('each mutation makes the check report exactly its failures', () => {
  assertExactNames(spec.mutations.map((m) => m.name), manifest.requiredMutationNames, `${FIXTURE} mutations`)
  for (const m of spec.mutations) {
    const file = FILES[m.file]
    assert.ok(file, `${m.name}: file must be one of ${Object.keys(FILES).join(', ')}`)
    const sheets = { source: read(SOURCE), base: read(BASE) }
    assert.equal(sheets[m.file].split(m.find).length - 1, 1, `${m.name}: ${file} must hold ${JSON.stringify(m.find)} exactly once`)
    sheets[m.file] = sheets[m.file].replace(m.find, () => m.replace)
    assert.deepEqual(parityFailures(sheets.source, sheets.base), m.failures, m.name)
  }
})
