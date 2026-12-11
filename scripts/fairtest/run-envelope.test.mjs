#!/usr/bin/env node
// @ts-check

// Fairtest run-envelope fixture executor.
//
// Loads scripts/testdata/fairtest-run-envelope.yaml and its required-name
// manifest, then executes the named cases against the REAL run-envelope command
// modules (init, list, select, selection-receipt, preflight) in throwaway run
// roots, and against the real .github/workflows/ci.yml source. Every negative
// case is a source mutation that must fail for its named field; the workflow
// mutations edit the workflow text and require the CI guard to go red. No case
// table is inline: combinatorial cases live in the fixture. Browser-free; it
// starts no service.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import YAML from 'yaml'
import { loadSingleDocument } from '../fairtest-single-document.mjs'
import { importFairtestSource } from '../fairtest-source.mjs'
import { FAIRTEST_EVIDENCE_ROW_KEYS, fairtestEvidencePolicyInput, fairtestRegistryRows } from './fairtest-evidence-policy.mjs'
import { FAIRTEST_DEFAULT_MOUNTED_WORKERS } from './fairtest-runtime.mjs'
import {
  CI_ROW_KEYS,
  EVIDENCE_REL,
  FAIRTEST_BUDGET,
  FAIRTEST_PROJECT,
  GUARDS_FILE_OWNERS,
  LOCAL_ROW_KEYS,
  MODE_KEYS,
  PROCESS_CLEANUP_RECEIPT_REL,
  PRODUCER_ARTIFACT_CLASSES,
  RUN_ENVELOPE_REL,
  RUN_SUBTREES,
  SELECTION_RECEIPT_REL,
  SELECTION_REL,
  UPLOAD_PIN,
  assertExactKeys,
  inventoryReceiptRel,
  writeJsonAtomic,
} from './run-envelope-contract.mjs'

const processContract = await importFairtestSource('src/bridge/process.mjs')

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const CORPUS_REL = 'scripts/testdata/fairtest-run-envelope.yaml'
const MANIFEST_REL = 'scripts/testdata/fairtest-run-envelope.manifest.yaml'
const WORKFLOW_REL = '.github/workflows/ci.yml'

const CHECKS = [
  'key-set', 'policy-rows', 'pre-service-flow', 'init-missing-root', 'init-wrong-root', 'init-prior-root',
  'select-prior-selection', 'select-run-id-mismatch', 'receipt-missing-selection', 'receipt-tampered-envelope',
  'preflight-missing-root', 'preflight-missing-envelope', 'preflight-missing-inventory-receipt',
  'preflight-missing-selection-receipt', 'preflight-missing-process-receipt', 'preflight-malformed-process-receipt',
  'preflight-foreign-process-receipt', 'preflight-unbound-process-receipt',
  'preflight-incomplete-evidence', 'preflight-selection-digest-mismatch',
  'preflight-local-mode-selection', 'preflight-undeclared-sibling',
  'preflight-complete-run', 'budget-sum', 'envelope-shape',
  'verify-prior-evidence', 'verify-wrong-root',
  'workflow', 'workflow-order', 'workflow-budget',
]
const CASE_FIELDS = ['name', 'check']
const CASE_OPTIONAL_FIELDS = new Set(['mode', 'keys', 'expectValid', 'expectedErrorContains', 'fragment', 'dropRequiredRow'])
const MUTATION_KINDS = ['delete-record', 'stale-name', 'duplicate-name', 'delete-field', 'rename-field', 'unknown-field', 'bad-value', 'trailing-document']

const corpusSource = readFileSync(resolve(ROOT, CORPUS_REL), 'utf8')
const manifestSource = readFileSync(resolve(ROOT, MANIFEST_REL), 'utf8')
/** @type {Record<string, any>} */
const manifest = loadSingleDocument(manifestSource, MANIFEST_REL)
/** @type {Record<string, any>} */
const corpus = loadSingleDocument(corpusSource, CORPUS_REL)
const workflowSource = readFileSync(resolve(ROOT, WORKFLOW_REL), 'utf8')

validateManifest(manifest)
validateCorpus(corpus, CORPUS_REL)

let runCounter = 0

/**
 * Run one Fairtest command module as a real child process.
 * @param {string} script repository-relative script path
 * @param {string[]} args command arguments
 * @param {{ root?: string, runId?: string, env?: Record<string, string> }} [options]
 * @returns {{ status: number, stdout: string, stderr: string, combined: string }}
 */
function runCli(script, args, options = {}) {
  const env = { ...process.env, ...options.env }
  if (options.root !== undefined) env.FAIRTEST_RUN_ROOT = options.root
  if (options.runId !== undefined) env.FAIRTEST_RUN_ID = options.runId
  const result = spawnSync(process.execPath, [resolve(ROOT, script), ...args], { cwd: ROOT, encoding: 'utf8', env })
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  return { status: result.status ?? 1, stdout, stderr, combined: `${stdout}\n${stderr}` }
}

/**
 * Create a unique run root whose final path segment is the run id. The parent
 * directory is removed by the caller.
 * @returns {{ parent: string, root: string, runId: string }}
 */
function makeRunRoot() {
  runCounter += 1
  const parent = mkdtempSync(join(tmpdir(), 'fairtest-envelope-'))
  const runId = `run-${process.pid}-${runCounter}`
  const root = join(parent, runId)
  return { parent, root, runId }
}

/**
 * Populate a fresh run root with every pre-service owner's output.
 * @param {{ mode?: string }} [options]
 * @returns {{ parent: string, root: string, runId: string }}
 */
function setupRun(options = {}) {
  const mode = options.mode ?? 'ci'
  const { parent, root, runId } = makeRunRoot()
  const init = runCli('scripts/fairtest/init-fairtest.mjs', [], { root, runId })
  assert.equal(init.status, 0, `init must succeed:\n${init.combined}`)
  const listCi = runCli('scripts/fairtest/list-fairtest.mjs', ['--mode=ci'], { root, runId })
  assert.equal(listCi.status, 0, `list:ci must succeed:\n${listCi.combined}`)
  const listLocal = runCli('scripts/fairtest/list-fairtest.mjs', ['--mode=local'], { root, runId })
  assert.equal(listLocal.status, 0, `list:local must succeed:\n${listLocal.combined}`)
  const select = runCli('scripts/fairtest/select-fairtest.mjs', [`--mode=${mode}`], { root, runId })
  assert.equal(select.status, 0, `select must succeed:\n${select.combined}`)
  const receipt = runCli('scripts/fairtest/selection-receipt.mjs', [], { root, runId })
  assert.equal(receipt.status, 0, `selection-receipt must succeed:\n${receipt.combined}`)
  // The process supervisor owns the durable process cleanup receipt under
  // guards/. This browser-free fixture writes a contract-valid receipt (the
  // supervisor itself supervises real OS processes, which this suite does not)
  // so the preflight completeness path can require and bind it.
  writeProcessReceipt(root, runId)
  // The mounted producers own the fourth subtree; this browser-free fixture
  // creates the directory so the preflight's exact-subtree check can pass
  // without running a browser. The preflight reads no producer row here.
  mkdirSync(join(root, 'producer'), { recursive: true })
  return { parent, root, runId }
}

/**
 * Write a synthetic but structurally valid verifier report so the preflight
 * completeness path can be exercised without a browser.
 * @param {string} root run root
 * @param {string} runId run id
 * @param {{ complete?: boolean }} [options]
 * @returns {void}
 */
function writeEvidence(root, runId, options = {}) {
  const complete = options.complete ?? true
  const path = join(root, EVIDENCE_REL)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify({
    policyVersion: 1,
    runId,
    mode: 'single-capture',
    complete,
    verdict: complete ? 'pass' : 'fail',
    failureCodes: complete ? [] : ['missing-row'],
    failures: [],
    rows: [],
    artifactClasses: [...PRODUCER_ARTIFACT_CLASSES],
  }, null, 2)}\n`)
}

/**
 * Write a contract-valid process cleanup receipt so the preflight completeness
 * path can be exercised without supervising real OS processes. The shape is
 * produced by the owning process contract, so a drift fails here instead of in
 * CI.
 * @param {string} root run root
 * @param {string} runId run id
 * @param {{ runId?: string, project?: string }} [overrides] binding overrides
 * @returns {object} the receipt written
 */
function writeProcessReceipt(root, runId, overrides = {}) {
  const signals = ['completed', 'terminated', 'interrupted', 'interrupted']
  const cases = processContract.PROCESS_CASE_IDS.map((/** @type {string} */ caseId, /** @type {number} */ index) => ({
    caseId,
    scenario: processContract.PROCESS_SCENARIOS[index],
    outcome: processContract.PROCESS_OUTCOMES[index],
    signal: signals[index],
    reaped: true,
    portReleased: true,
    pid: 1000 + index,
    port: 41000 + index,
    processGroup: `pgid-${index}`,
    deadlineExceeded: processContract.PROCESS_OUTCOMES[index] === 'deadline-exceeded',
    observedAtMs: 1,
  }))
  const receipt = processContract.createProcessCleanupReceipt({
    version: processContract.PROCESS_RECEIPT_VERSION,
    runId: overrides.runId ?? runId,
    project: overrides.project ?? FAIRTEST_PROJECT,
    purpose: processContract.PROCESS_INVOCATION_PURPOSE,
    invocationId: `process-${runId}`.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 64),
    cases,
    observedAtMs: 1,
  })
  writeJsonAtomic(join(root, PROCESS_CLEANUP_RECEIPT_REL), receipt)
  return receipt
}

/**
 * Build a complete run root whose process cleanup receipt carries one named
 * defect, so both the fixture case and the source mutation prove the preflight
 * rejects it for the intended reason.
 * @param {'missing'|'malformed'|'foreign'|'unbound'} defect receipt defect
 * @returns {{ parent: string, root: string, runId: string }} the defective run
 */
function defectRunRoot(defect) {
  const run = setupRun()
  writeEvidence(run.root, run.runId)
  if (defect === 'missing') {
    unlinkSync(join(run.root, PROCESS_CLEANUP_RECEIPT_REL))
  } else if (defect === 'malformed') {
    writeFileSync(join(run.root, PROCESS_CLEANUP_RECEIPT_REL), `${JSON.stringify({ runId: run.runId, project: FAIRTEST_PROJECT }, null, 2)}\n`)
  } else if (defect === 'foreign') {
    writeProcessReceipt(run.root, run.runId, { runId: 'another-run-id' })
  } else if (defect === 'unbound') {
    writeProcessReceipt(run.root, run.runId, { project: 'another-project' })
  } else {
    throw new Error(`defectRunRoot: unknown defect ${JSON.stringify(defect)}`)
  }
  return run
}

/**
 * Assert a command failed and that its diagnostic names every expected
 * fragment.
 * @param {{ status: number, combined: string }} result command result
 * @param {string[]} fragments expected substrings
 * @param {string} label case label used in the assertion message
 * @returns {void}
 */
function expectFailure(result, fragments, label) {
  assert.notEqual(result.status, 0, `${label}: command must fail:\n${result.combined}`)
  for (const fragment of fragments) {
    assert.ok(result.combined.includes(fragment), `${label}: diagnostic must include ${JSON.stringify(fragment)}:\n${result.combined}`)
  }
}

/**
 * Cross-check the fixture key sets against the contract and the verifier's
 * required rows, so the fixture cannot drift from production.
 * @param {Record<string, any>} value parsed corpus
 * @returns {void}
 */
function assertKeySetsMatchContract(value) {
  for (const mode of ['ci', 'local']) {
    const actual = value?.keySets?.[mode]?.keys
    const expected = MODE_KEYS[mode]
    if (JSON.stringify(actual) !== JSON.stringify([...expected])) {
      throw new Error(
        `${CORPUS_REL}: key set drifted for field "keySets.${mode}.keys" at path keySets.${mode}.keys; ` +
        `expected ${JSON.stringify([...expected])} observed ${JSON.stringify(actual)}; ` +
        `repair: keep the ${mode} key set equal to the run-envelope contract.`,
      )
    }
  }
  if (JSON.stringify([...CI_ROW_KEYS]) !== JSON.stringify([...MODE_KEYS.ci])) {
    throw new Error(
      `${CORPUS_REL}: CI key set does not match the verifier rows for field "keySets.ci.keys" at path keySets.ci.keys; ` +
      'repair: keep the CI key set equal to the evidence policy required rows.',
    )
  }
  if (LOCAL_ROW_KEYS.some((key) => CI_ROW_KEYS.includes(key))) {
    throw new Error(
      `${CORPUS_REL}: a local key appears in the CI set for field "keySets.local.keys" at path keySets.local.keys; ` +
      'repair: keep local exploration identities out of the CI evidence set.',
    )
  }
}

/**
 * Hold the evidence policy's two row declarations against each other and
 * against the rows the producers write. The declared row keys, the keys of the
 * policy's required rows, and the rows derived from the product route and
 * component story registries must be the same list in the same order, and
 * every required row must carry the kind, theme, and built-tree root its
 * registry entry implies. The optional drop removes one required row first,
 * so a case can prove the comparison fails for the dropped key.
 * @param {{ dropRequiredRow?: string }} [options] probe options
 * @returns {void}
 */
function assertPolicyRowsAgree({ dropRequiredRow } = {}) {
  const requiredRows = fairtestEvidencePolicyInput('run-envelope-policy-rows').requiredRows
    .filter((row) => row.key !== dropRequiredRow)
  const declared = [...FAIRTEST_EVIDENCE_ROW_KEYS]
  const required = requiredRows.map((row) => row.key)
  const registry = fairtestRegistryRows()
  const describe = (/** @type {string[]} */ left, /** @type {string[]} */ right) =>
    `missing ${JSON.stringify(left.filter((key) => !right.includes(key)))} extra ${JSON.stringify(right.filter((key) => !left.includes(key)))}`
  if (JSON.stringify(required) !== JSON.stringify(declared)) {
    throw new Error(
      `fairtest envelope probe: evidence policy rows disagree for field "requiredRows" at path policy.requiredRows; ` +
      `FAIRTEST_EVIDENCE_ROW_KEYS ${JSON.stringify(declared)} against requiredRows ${JSON.stringify(required)}: ${describe(declared, required)}; ` +
      'repair: declare every row key once in both lists, in the same order.',
    )
  }
  const derived = registry.map((row) => row.key)
  if (JSON.stringify(derived) !== JSON.stringify(declared)) {
    throw new Error(
      `fairtest envelope probe: evidence policy rows disagree with the target registries for field "rowKeys" at path policy.rowKeys; ` +
      `the registries produce ${JSON.stringify(derived)}: ${describe(derived, declared)}; ` +
      'repair: declare one row per product route and component story in each theme, in registry order.',
    )
  }
  for (const [index, row] of requiredRows.entries()) {
    const want = registry[index]
    for (const field of /** @type {const} */ (['kind', 'theme', 'root'])) {
      if (row[field] !== want[field]) {
        throw new Error(
          `fairtest envelope probe: required row ${JSON.stringify(row.key)} declares ${field} ${JSON.stringify(row[field])} for field "${field}" at path policy.requiredRows[${index}].${field}; ` +
          `its registry entry implies ${JSON.stringify(want[field])}; ` +
          `repair: declare the ${field} the producer writes for "${row.key}".`,
        )
      }
    }
  }
  if (JSON.stringify(declared) !== JSON.stringify([...MODE_KEYS.ci])) {
    throw new Error(
      `fairtest envelope probe: CI key set disagrees with the evidence policy for field "keys" at path selection.keys; ` +
      'repair: keep the CI key set equal to the evidence policy row keys.',
    )
  }
}

/* ── fixture shape validation ─────────────────────────────────────────── */

/**
 * Validate the corpus record shape.
 * @param {Record<string, any>} value parsed corpus
 * @param {string} label owning file
 * @returns {void}
 */
function validateCorpus(value, label) {
  checkKeys(value, ['expectedCaseCount', 'keySets', 'cases'], 'document', label)
  const keySets = value.keySets
  if (!keySets || typeof keySets !== 'object') {
    throw new Error(`${label}: missing key sets for field "keySets" at path keySets; repair: restore the ci and local key sets.`)
  }
  for (const mode of ['ci', 'local']) {
    const entry = keySets[mode]
    if (!entry || typeof entry !== 'object') {
      throw new Error(`${label}: missing key set for field "keySets.${mode}" at path keySets.${mode}; repair: restore the ${mode} key set record.`)
    }
    checkKeys(entry, ['keys'], `key set ${mode}`, label, `keySets.${mode}`)
    const keys = entry.keys
    if (!Array.isArray(keys) || keys.length === 0 || keys.some((key) => typeof key !== 'string' || key.length === 0)) {
      throw new Error(`${label}: invalid key list for field "keySets.${mode}.keys" at path keySets.${mode}.keys; repair: name the exact ${mode} keys.`)
    }
  }
  assertKeySetsMatchContract(value)
  const cases = value.cases
  if (!Array.isArray(cases) || cases.length === 0) {
    throw new Error(`${label}: no cases for field "cases" at path cases; repair: restore the named case list.`)
  }
  const seen = new Set()
  for (const [index, entry] of cases.entries()) {
    const path = `cases[${index}]`
    if (!entry || typeof entry !== 'object') {
      throw new Error(`${label}: malformed case at path ${path}; repair: restore the case record.`)
    }
    for (const field of CASE_FIELDS) {
      if (!(field in entry)) {
        throw new Error(`${label}: missing required field "${field}" at path ${path}.${field}; repair: restore "${field}".`)
      }
    }
    for (const key of Object.keys(entry)) {
      if (!CASE_FIELDS.includes(key) && !CASE_OPTIONAL_FIELDS.has(key)) {
        throw new Error(`${label}: unknown field "${key}" at path ${path}.${key}; repair: remove "${key}" from the case.`)
      }
    }
    if (!CHECKS.includes(entry.check)) {
      throw new Error(`${label}: unknown check discriminator ${JSON.stringify(entry.check)} for field "check" at path ${path}.check; repair: use one of ${CHECKS.join(', ')}.`)
    }
    if (seen.has(entry.name)) {
      throw new Error(`${label}: duplicate case name ${JSON.stringify(entry.name)} at path ${path}.name; repair: give every case a unique name.`)
    }
    seen.add(entry.name)
  }
}

/* ── manifest validation ──────────────────────────────────────────────── */

/**
 * Validate the required-name manifest shape.
 * @param {Record<string, any>} value parsed manifest
 * @returns {void}
 */
function validateManifest(value) {
  checkKeys(value, [
    'expectedCaseCount', 'requiredCaseNames',
    'expectedMutationCount', 'requiredMutationNames', 'mutations',
    'expectedWorkflowMutationCount', 'requiredWorkflowMutationNames', 'workflowMutations',
    'expectedSourceMutationCount', 'requiredSourceMutationNames', 'sourceMutations',
  ], 'manifest', MANIFEST_REL)
  assert.equal(value.expectedCaseCount, value.requiredCaseNames.length, `${MANIFEST_REL}: case count must equal the required-name inventory at path manifest.expectedCaseCount; repair: align expectedCaseCount with requiredCaseNames.`)
  assert.equal(value.expectedMutationCount, value.mutations.length, `${MANIFEST_REL}: mutation count must equal the inventory at path manifest.expectedMutationCount; repair: align the counts.`)
  assert.equal(value.expectedWorkflowMutationCount, value.workflowMutations.length, `${MANIFEST_REL}: workflow mutation count must equal the inventory at path manifest.expectedWorkflowMutationCount; repair: align the counts.`)
  assert.equal(value.expectedSourceMutationCount, value.sourceMutations.length, `${MANIFEST_REL}: source mutation count must equal the inventory at path manifest.expectedSourceMutationCount; repair: align the counts.`)
  checkRequiredNames(value.mutations.map((/** @type {{ name: string }} */ entry) => entry.name), value.requiredMutationNames, MANIFEST_REL)
  checkRequiredNames(value.workflowMutations.map((/** @type {{ name: string }} */ entry) => entry.name), value.requiredWorkflowMutationNames, MANIFEST_REL)
  checkRequiredNames(value.sourceMutations.map((/** @type {{ name: string }} */ entry) => entry.name), value.requiredSourceMutationNames, MANIFEST_REL)
  for (const [index, mutation] of value.mutations.entries()) {
    const fields = ['name', 'kind', 'target', 'expectedField']
    if (['delete-field', 'unknown-field', 'bad-value'].includes(mutation.kind)) fields.push('field')
    if (mutation.kind === 'rename-field') fields.push('field', 'newField')
    if (['unknown-field', 'bad-value'].includes(mutation.kind)) fields.push('value')
    if (mutation.kind === 'stale-name') fields.push('value')
    checkKeys(mutation, fields, 'mutation', MANIFEST_REL, `manifest.mutations[${index}]`)
    assert.ok(MUTATION_KINDS.includes(mutation.kind), `${MANIFEST_REL}: mutation ${index} names an unknown kind at path manifest.mutations[${index}].kind; repair: use one of ${MUTATION_KINDS.join(', ')}.`)
  }
  for (const [index, mutation] of value.workflowMutations.entries()) {
    checkKeys(mutation, ['name', 'find', 'replace', 'expectedField'], 'workflow mutation', MANIFEST_REL, `manifest.workflowMutations[${index}]`)
    assert.equal(typeof mutation.find, 'string', `${MANIFEST_REL}: workflow mutation ${index} must declare a find string at path manifest.workflowMutations[${index}].find; repair: restore the exact source substring.`)
  }
  for (const [index, mutation] of value.sourceMutations.entries()) {
    checkKeys(mutation, ['name', 'source', 'defect', 'find', 'replace', 'expectedField'], 'source mutation', MANIFEST_REL, `manifest.sourceMutations[${index}]`)
    for (const field of ['source', 'find', 'replace', 'expectedField']) {
      assert.equal(typeof mutation[field], 'string', `${MANIFEST_REL}: source mutation ${index} must declare a ${field} string at path manifest.sourceMutations[${index}].${field}; repair: restore the exact source substring.`)
    }
    assert.ok(['missing', 'malformed', 'foreign', 'unbound', 'ownership'].includes(mutation.defect), `${MANIFEST_REL}: source mutation ${index} names an unknown defect at path manifest.sourceMutations[${index}].defect; repair: use one of missing, malformed, foreign, unbound, ownership.`)
  }
}

/**
 * Assert an object holds exactly the declared fields.
 * @param {unknown} value object to check
 * @param {string[]} fields declared fields
 * @param {string} tag record label
 * @param {string} label owning file
 * @param {string} [path] value path
 * @returns {void}
 */
function checkKeys(value, fields, tag, label, path = '') {
  const where = path ? ` at path ${path}` : ''
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${tag}: record is missing or malformed${where} in ${label}; repair: restore the record with exactly: ${fields.join(', ')}.`)
  }
  for (const field of fields) {
    if (!(field in value)) {
      throw new Error(`${tag}: missing required field "${field}"${where} in ${label}; repair: restore "${field}" in ${label}.`)
    }
  }
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) {
      throw new Error(`${tag}: unknown field "${key}"${where} in ${label}; repair: remove "${key}" from ${label}.`)
    }
  }
}

/**
 * Require exact name membership.
 * @param {string[]} actual observed names
 * @param {string[]} required required names
 * @param {string} label owning file
 * @returns {void}
 */
function checkRequiredNames(actual, required, label) {
  if (new Set(actual).size !== actual.length) {
    throw new Error(`${label}: names must be unique at path manifest; repair: list every name once.`)
  }
  const missing = required.filter((name) => !actual.includes(name))
  const unknown = actual.filter((name) => !required.includes(name))
  if (missing.length > 0 || unknown.length > 0) {
    throw new Error(
      `${label}: required inventory mismatch at path manifest; missing ${JSON.stringify(missing)} unknown ${JSON.stringify(unknown)}; ` +
      'repair: restore the missing record or update the manifest required names.',
    )
  }
}

/* ── fixture mutations ────────────────────────────────────────────────── */

/**
 * Apply one executable mutation to a cloned corpus.
 * @param {Record<string, any>} value cloned corpus
 * @param {Record<string, any>} mutation mutation record
 * @returns {void}
 */
function applyCorpusMutation(value, mutation) {
  if (mutation.kind === 'duplicate-name') {
    const cases = value.cases
    const donor = cases.find((/** @type {{ name: string }} */ entry) => entry.name !== mutation.target) ?? cases[0]
    cases.push({ ...structuredClone(donor), name: mutation.target })
    return
  }
  if (mutation.kind === 'delete-record') {
    const index = value.cases.findIndex((/** @type {{ name: string }} */ entry) => entry.name === mutation.target)
    assert.notEqual(index, -1, `unknown mutation target ${mutation.target}`)
    value.cases.splice(index, 1)
    return
  }
  const [family, identity] = String(mutation.target).split(':')
  let target
  if (family === 'case') target = value.cases.find((/** @type {{ name: string }} */ entry) => entry.name === identity)
  else if (family === 'keySet') target = value.keySets[identity]
  else throw new Error(`unknown mutation family ${family}`)
  assert.ok(target, `unknown mutation target ${mutation.target}`)
  if (mutation.kind === 'stale-name') {
    target.name = mutation.value
    return
  }
  const segments = String(mutation.field).split('.')
  if (mutation.kind === 'delete-field') {
    deletePath(target, segments)
    return
  }
  if (mutation.kind === 'rename-field') {
    const node = segments.length === 1 ? target : getPath(target, segments.slice(0, -1))
    const last = /** @type {string} */ (segments.at(-1))
    const value_ = node[last]
    delete node[last]
    node[mutation.newField] = value_
    return
  }
  setPath(target, segments, structuredClone(mutation.value))
}

/** @param {Record<string, any>} root @param {string[]} segments @returns {any} */
function getPath(root, segments) {
  let node = root
  for (const segment of segments) node = node[segment]
  return node
}

/** @param {Record<string, any>} root @param {string[]} segments @param {any} value @returns {void} */
function setPath(root, segments, value) {
  let node = root
  for (const segment of segments.slice(0, -1)) {
    if (!node[segment] || typeof node[segment] !== 'object') node[segment] = {}
    node = node[segment]
  }
  node[/** @type {string} */ (segments.at(-1))] = value
}

/** @param {Record<string, any>} root @param {string[]} segments @returns {void} */
function deletePath(root, segments) {
  const parent = segments.length === 1 ? root : getPath(root, segments.slice(0, -1))
  delete parent[/** @type {string} */ (segments.at(-1))]
}

/* ── workflow guard ───────────────────────────────────────────────────── */

/**
 * Throw an actionable workflow-guard failure.
 * @param {string} field the field that is wrong
 * @param {string} detail what was expected and observed
 * @returns {never}
 */
function workflowFail(field, detail) {
  throw new Error(
    `fairtest workflow guard: invalid value for field "${field}" at path ${WORKFLOW_REL}; ${detail}; ` +
    'repair: restore the exact Fairtest CI wiring in .github/workflows/ci.yml.',
  )
}

/**
 * Parse the workflow and return one named job.
 * @param {string} text workflow source
 * @param {string} name job name
 * @returns {Record<string, any>} the job
 */
function jobByName(text, name) {
  let doc
  try {
    doc = YAML.parse(text)
  } catch (error) {
    workflowFail('yaml', `the workflow does not parse: ${error instanceof Error ? error.message : String(error)}`)
  }
  const job = doc?.jobs?.[name]
  if (!job) workflowFail(`jobs.${name}`, `the ${name} job is missing`)
  return job
}

/**
 * Find a step by an exact name.
 * @param {Record<string, any>[]} steps workflow steps
 * @param {string} name exact step name
 * @returns {Record<string, any>} the step
 */
function stepByName(steps, name) {
  const step = steps.find((entry) => entry.name === name)
  if (!step) workflowFail(name, `the step ${JSON.stringify(name)} is missing`)
  return step
}

/** @param {Parameters<typeof stepByName>[0]} steps @param {string} jobName @returns {void} */
function inspectBuilds(steps, jobName) {
  for (const [name, command] of [['Build (contrast gate + vite build)', 'pnpm build'], ['Build Storybook', 'pnpm build-storybook']]) {
    const matches = steps.filter((step) => step.name === name)
    if (matches.length !== 1 || matches[0].run !== command || matches[0].if !== undefined || matches[0]['continue-on-error'] !== undefined) {
      workflowFail(name, `${jobName} must run ${command} exactly once and preserve failures`)
    }
  }
}

/**
 * The upload pin guard: the Fairtest upload step is pinned to the declared
 * commit SHA, uploads the run root, fails when no files are found, and is
 * bounded; the preflight runs always.
 * @param {string} text workflow source
 * @returns {void}
 */
function inspectWorkflowPin(text) {
  const job = jobByName(text, 'fairtest')
  const steps = Array.isArray(job.steps) ? job.steps : []
  inspectBuilds(steps, 'fairtest')
  const upload = steps.find((entry) => entry.name === 'Fairtest evidence upload')
  if (!upload) workflowFail('Fairtest evidence upload', 'the Fairtest evidence upload step is missing')
  if (upload.uses !== `${UPLOAD_PIN.action}@${UPLOAD_PIN.sha}`) {
    workflowFail('uses', `expected ${UPLOAD_PIN.action}@${UPLOAD_PIN.sha} observed ${JSON.stringify(upload.uses)}`)
  }
  if (upload.if !== 'always()') workflowFail('if', `the upload step must run always, observed ${JSON.stringify(upload.if)}`)
  if (!String(upload.with?.path ?? '').includes('FAIRTEST_RUN_ROOT')) {
    workflowFail('path', `the upload path must target the one run root, observed ${JSON.stringify(upload.with?.path)}`)
  }
  if (upload.with?.['if-no-files-found'] !== UPLOAD_PIN.ifNoFilesFound) {
    workflowFail('if-no-files-found', `expected ${JSON.stringify(UPLOAD_PIN.ifNoFilesFound)} observed ${JSON.stringify(upload.with?.['if-no-files-found'])}`)
  }
  if (upload.with?.['retention-days'] !== UPLOAD_PIN.retentionDays) {
    workflowFail('retention-days', `expected ${UPLOAD_PIN.retentionDays} observed ${JSON.stringify(upload.with?.['retention-days'])}`)
  }
  const preflight = steps.find((entry) => entry.name === 'Fairtest evidence preflight')
  if (!preflight) workflowFail('Fairtest evidence preflight', 'the preflight step is missing')
  if (preflight.if !== 'always()') workflowFail('always()', `the preflight must run always, observed ${JSON.stringify(preflight.if)}`)
}

/**
 * The ordering guard: the run starts after the clean builds, the browser-free
 * contracts run before the producers, verification precedes the always-run
 * preflight and upload, and the existing journey and timeline gates remain.
 * @param {string} text workflow source
 * @returns {void}
 */
function inspectWorkflowOrder(text) {
  const job = jobByName(text, 'fairtest')
  const steps = Array.isArray(job.steps) ? job.steps : []
  const names = [
    'Build Storybook',
    'Fairtest run envelope',
    'Fairtest browser-free contracts',
    'Fairtest inventory and selection (browser-free, before services)',
    'Fairtest mounted producer',
    'Fairtest evidence verification',
    'Fairtest evidence preflight',
  ]
  const indices = names.map((name) => {
    const index = steps.findIndex((entry) => entry.name === name)
    if (index < 0) workflowFail(name, `the step ${JSON.stringify(name)} is missing`)
    return index
  })
  for (let index = 1; index < indices.length; index += 1) {
    if (indices[index] <= indices[index - 1]) {
      workflowFail(names[index], `step ${JSON.stringify(names[index])} must follow ${JSON.stringify(names[index - 1])}`)
    }
  }
  // One invocation mounts both journeys so product and component rows share
  // the worker pool. A split pair would serialize the targets again, and a
  // changed command would silently stop running one of them.
  const mounted = stepByName(steps, 'Fairtest mounted producer')
  if (mounted.run !== 'pnpm test:fairtest:mounted -- --target=all') {
    workflowFail('run', `the mounted producer must run both journeys in one invocation, observed ${JSON.stringify(mounted.run)}`)
  }
  if (String(mounted.env?.JOURNEY_HTML ?? '') !== '0') {
    workflowFail('JOURNEY_HTML', `the mounted producer must keep JOURNEY_HTML=0, observed ${JSON.stringify(mounted.env?.JOURNEY_HTML)}`)
  }
  for (const legacy of ['Fairtest mounted product producer', 'Fairtest mounted component producer']) {
    if (steps.some((entry) => entry.name === legacy)) {
      workflowFail('steps', `the split mounted step ${JSON.stringify(legacy)} is no longer part of the parallel contract`)
    }
  }
  // The cheap browser-free guards must actually run in the contracts step: the
  // type program and its coverage, path, boundary, and dispatch guards, the
  // run-envelope wiring guard, and the SurfaceGate compatibility gate are
  // required gates, so dropping any of these commands turns this guard red.
  const browserFree = stepByName(steps, 'Fairtest browser-free contracts')
  const browserFreeCommands = String(browserFree.run ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  for (const command of [
    'pnpm test:fairtest:types',
    'pnpm test:fairtest:type-coverage',
    'pnpm test:fairtest:paths',
    'pnpm test:fairtest:boundary',
    'pnpm test:fairtest:dispatch',
    'pnpm test:fairtest:envelope',
    'pnpm test:fairtest:compat',
    'pnpm --filter @peasant-labs/fairtest test:capture',
  ]) {
    if (!browserFreeCommands.includes(command)) {
      workflowFail(command, `the browser-free contracts step must run ${command}, observed ${JSON.stringify(browserFree.run)}`)
    }
  }
  const uploadIndex = steps.findIndex((entry) => entry.name === 'Fairtest evidence upload')
  if (uploadIndex < indices[indices.length - 1]) {
    workflowFail('Fairtest evidence upload', 'the upload step must follow the preflight')
  }
}

/**
 * The journey guard: the journey job is a two-project matrix, each project
 * runs the catalog at the measured 3-worker optimum, and the timeline route
 * gate runs only in the dark project.
 * @param {string} text workflow source
 * @returns {void}
 */
function inspectJourneyWorkflow(text) {
  const job = jobByName(text, 'journeys')
  const steps = Array.isArray(job.steps) ? job.steps : []
  if (job.env?.JOURNEY_SCREENSHOT !== 'off') workflowFail('JOURNEY_SCREENSHOT', 'journeys must retain screenshots on failure only')
  inspectBuilds(steps, 'journeys')
  const projects = job.strategy?.matrix?.project
  if (!Array.isArray(projects) || projects.length !== 2 || projects[0] !== 'dark' || projects[1] !== 'light') {
    workflowFail('matrix.project', `the journey job must declare [dark, light], observed ${JSON.stringify(projects)}`)
  }
  if (Object.keys(job.strategy.matrix).some((key) => key !== 'project')) {
    workflowFail('matrix.project', 'the journey matrix must not add, exclude, or override project combinations')
  }
  if (job.if !== "needs.verdict.outputs.inherit != 'true' && needs.journey-scope.outputs.journeys == 'run'" || job['continue-on-error'] !== undefined || job.strategy['fail-fast'] !== false || job.concurrency !== undefined ||
      (job.strategy['max-parallel'] !== undefined && (!Number.isInteger(job.strategy['max-parallel']) || job.strategy['max-parallel'] < 2))) {
    workflowFail('journeys', 'the journey job must run both projects concurrently and preserve their failures')
  }
  if (job['timeout-minutes'] !== 40) {
    workflowFail('timeout-minutes', `the journeys job must stay at 40 minutes, observed ${JSON.stringify(job['timeout-minutes'])}`)
  }
  const journey = steps.find((entry) => entry.run === 'pnpm journey:ci --workers=3 --project=${{ matrix.project }}')
  if (!journey) {
    const observed = steps.find((entry) => String(entry.run ?? '').includes('pnpm journey:ci'))?.run
    workflowFail('project', `the journey gate must run both projects at exactly three workers, observed ${JSON.stringify(observed)}`)
  }
  if (journey.if !== undefined || journey['continue-on-error'] !== undefined) {
    workflowFail('project', 'the journey step must run and preserve failures in both projects')
  }
  for (const name of ['Build (contrast gate + vite build)', 'Build Storybook']) {
    if (steps.indexOf(stepByName(steps, name)) > steps.indexOf(journey)) workflowFail(name, `the ${name} step must precede the journey`)
  }
  const artifacts = steps.filter((entry) => entry.name === 'Upload Storybook build on failure')
  if (artifacts.length !== 1 || artifacts[0].with?.name !== 'storybook-static-${{ matrix.project }}-${{ github.run_id }}-${{ github.run_attempt }}') {
    workflowFail('storybook-static', 'the Storybook failure artifact must be unique to each project')
  }
  const timelines = steps.filter((entry) => entry.name === 'Timeline route gate (production build + source mutation)' || (typeof entry.run === 'string' && entry.run.includes('pnpm test:timeline-rendered')))
  if (timelines.length !== 1) workflowFail('pnpm test:timeline-rendered', 'the journeys job must contain exactly one timeline gate')
  const timeline = timelines[0]
  if (timeline.if !== "matrix.project == 'dark'") workflowFail('matrix.project', `the timeline gate must run in the dark project, observed ${JSON.stringify(timeline.if)}`)
  const timelineCommand = 'export CHROME_PATH="$(pnpm exec node -e "console.log(require(\'@playwright/test\').chromium.executablePath())")"\ntest -x "$CHROME_PATH"\npnpm test:timeline-rendered && pnpm test:timeline-session-route:mutations'
  if (timeline.run?.trim() !== timelineCommand || timeline['continue-on-error'] !== undefined) {
    workflowFail('pnpm test:timeline-rendered', 'the timeline gate must run both probes and preserve failures')
  }
}

/** @param {string} text workflow source @returns {void} */
function inspectTimingWorkflow(text) {
  if (YAML.parse(text)?.permissions?.actions !== 'read') workflowFail('permissions.actions', 'runner timing must have read access to Actions timestamps')
  for (const [jobName, captureName, jobIdentity, reportPath, uploadName, artifactName] of [
    ['fairtest', 'Capture Fairtest runner facts', 'fairtest', '/tmp/fairtest-timing/report.json', 'Upload Fairtest timing report', 'fairtest-timing-${{ github.run_id }}-${{ github.run_attempt }}'],
    ['journeys', 'Capture journey runner facts', 'journeys (${{ matrix.project }})', 'scripts/journey/.artifacts/report.json', 'Upload journey timing report', 'journey-timing-${{ matrix.project }}-${{ github.run_id }}-${{ github.run_attempt }}'],
  ]) {
    const job = jobByName(text, jobName)
    /** @type {Parameters<typeof stepByName>[0]} */
    const steps = Array.isArray(job.steps) ? job.steps : []
    if (job.env?.ROUTER_REASON !== '${{ needs.determine-runner.outputs.reason }}') workflowFail('ROUTER_REASON', 'the merge fallback must also receive the router reason')
    const capture = stepByName(steps, captureName)
    if (capture.run !== 'node scripts/journey/runner-facts.mjs capture' || capture.if !== undefined || capture['continue-on-error'] !== true || capture.env?.RUNNER_JOB_NAME !== jobIdentity || capture.env?.ROUTER_REASON !== '${{ needs.determine-runner.outputs.reason }}' || capture.env?.GITHUB_TOKEN !== '${{ github.token }}' || steps.indexOf(capture) > steps.findIndex((step) => step.name === 'Install (frozen lockfile)')) workflowFail(captureName, 'runner capture must precede installation and remain non-blocking with the job identity, router reason and GitHub token')
    const merge = steps.find((step) => String(step.run || '').includes(`node scripts/journey/runner-facts.mjs merge ${reportPath}`))
    if (!merge || merge.if !== 'always()' || merge['continue-on-error'] !== true || steps.indexOf(merge) < steps.indexOf(capture)) workflowFail('timing merge', 'the report must include captured facts on every run without blocking the gate')
    const upload = stepByName(steps, uploadName)
    if (upload.if !== 'always()' || upload['continue-on-error'] !== true || upload.uses !== `${UPLOAD_PIN.action}@${UPLOAD_PIN.sha}` || upload.with?.name !== artifactName || upload.with?.path !== reportPath || upload.with?.['if-no-files-found'] !== 'warn' || steps.indexOf(upload) < steps.indexOf(merge)) workflowFail(uploadName, 'the per-job timing report must upload on every run without blocking the gate')
  }
  const journeyJob = jobByName(text, 'journeys')
  /** @type {Parameters<typeof stepByName>[0]} */
  const journeySteps = Array.isArray(journeyJob.steps) ? journeyJob.steps : []
  const catalog = stepByName(journeySteps, 'Journey catalog name manifest')
  if (catalog.if !== undefined || !catalog.run?.includes('node scripts/journey/catalog-gate.mjs') || !catalog.run?.includes('node --test scripts/journey/catalog-gate.test.mjs scripts/journey/runner-facts.test.mjs scripts/journey/recording-policy.test.mjs scripts/journey/theme-rows.test.mjs scripts/journey/check-light-transparency.test.mjs scripts/journey/served-build.test.mjs') || journeySteps.indexOf(catalog) > journeySteps.findIndex((step) => step.name === 'Journey gates')) workflowFail('catalog manifest', 'the catalog, fixture guards and recording mutations must precede journeys')
  const light = stepByName(journeySteps, 'Verify light transparency ran')
  if (light.if !== "matrix.project == 'light'" || light.run !== 'node scripts/journey/check-light-transparency.mjs' || light['continue-on-error'] !== undefined || journeySteps.indexOf(light) < journeySteps.findIndex((step) => step.name === 'Journey gates')) workflowFail('light transparency', 'the light project must prove the mounted check ran after journeys')
  const artifact = stepByName(journeySteps, 'Upload journey artifacts on failure')
  if (artifact.if !== 'failure()' || artifact.uses !== `${UPLOAD_PIN.action}@${UPLOAD_PIN.sha}` || artifact.with?.name !== 'journey-artifacts-${{ matrix.project }}-${{ github.run_id }}-${{ github.run_attempt }}' || artifact.with?.path !== 'scripts/journey/.artifacts') workflowFail('journey artifacts', 'failure artifacts must upload the per-project Playwright directory')
}

/**
 * The aggregator guard: the required "gates" check is a thin job that needs
 * both the Fairtest job and the journey matrix, runs always, and fails when
 * either side fails. A skipped journey matrix passes only when journey-scope
 * succeeded and said skip.
 * @param {string} text workflow source
 * @returns {void}
 */
const GATES_ENV = {
  LIB_RESULT: '${{ needs.lib.result }}',
  FAIRTEST_RESULT: '${{ needs.fairtest.result }}',
  SCOPE_RESULT: '${{ needs.journey-scope.result }}',
  SCOPE: '${{ needs.journey-scope.outputs.journeys }}',
  JOURNEYS_RESULT: '${{ needs.journeys.result }}',
}
const GATES_RUN = [
  'set -euo pipefail',
  'test "${LIB_RESULT}" = "success"',
  'test "${FAIRTEST_RESULT}" = "success"',
  'test "${SCOPE_RESULT}" = "success"',
  'if [ "${SCOPE}" = "skip" ]; then',
  '  test "${JOURNEYS_RESULT}" = "skipped"',
  '  echo "journeys skipped: no UI paths changed" >> "$GITHUB_STEP_SUMMARY"',
  'else',
  '  test "${SCOPE}" = "run"',
  '  test "${JOURNEYS_RESULT}" = "success"',
  'fi',
].join('\n')

function inspectWorkflowAggregator(text) {
  const job = jobByName(text, 'gates')
  const needs = Array.isArray(job.needs) ? job.needs : [job.needs]
  if (!needs.includes('verdict') || !needs.includes('lib') || !needs.includes('fairtest') || !needs.includes('journey-scope') || !needs.includes('journeys')) {
    workflowFail('needs', `the gates aggregator must need verdict, lib, fairtest, journey-scope, and journeys, observed ${JSON.stringify(job.needs)}`)
  }
  if (job.if !== "always() && needs.verdict.result == 'success' && needs.verdict.outputs.inherit != 'true'") workflowFail('if', `the gates aggregator must run whenever verdict does not inherit, observed ${JSON.stringify(job.if)}`)
  const matches = Array.isArray(job.steps) ? job.steps.filter((entry) => entry.name === 'Require all suite jobs') : []
  const step = matches[0]
  const run = String(step?.run ?? '')
  if (job['continue-on-error'] !== undefined || job.defaults !== undefined || matches.length !== 1 || step?.if !== undefined || step?.shell !== undefined || step?.['continue-on-error'] !== undefined ||
      run.trim() !== GATES_RUN || JSON.stringify(step?.env) !== JSON.stringify(GATES_ENV)) {
    workflowFail('needs.result', `the gates aggregator must assert all suite job results, observed ${JSON.stringify(run)}`)
  }
}

/**
 * The budget guard: the job stays at 40 minutes and the workflow declares the
 * same 12-minute Fairtest budget the run envelope records.
 * @param {string} text workflow source
 * @returns {void}
 */
function inspectWorkflowBudget(text) {
  const job = jobByName(text, 'fairtest')
  if (job['timeout-minutes'] !== 40) {
    workflowFail('timeout-minutes', `the fairtest job must stay at 40 minutes, observed ${JSON.stringify(job['timeout-minutes'])}`)
  }
  if (String(job.env?.FAIRTEST_BUDGET_MINUTES) !== String(FAIRTEST_BUDGET.totalMinutes)) {
    workflowFail('FAIRTEST_BUDGET_MINUTES', `expected ${FAIRTEST_BUDGET.totalMinutes} observed ${JSON.stringify(job.env?.FAIRTEST_BUDGET_MINUTES)}`)
  }
  if (String(job.env?.FAIRTEST_MOUNTED_WORKERS) !== String(FAIRTEST_DEFAULT_MOUNTED_WORKERS)) {
    workflowFail('FAIRTEST_MOUNTED_WORKERS', `expected ${FAIRTEST_DEFAULT_MOUNTED_WORKERS} observed ${JSON.stringify(job.env?.FAIRTEST_MOUNTED_WORKERS)}`)
  }
  if (!String(job.env?.FAIRTEST_RUN_ROOT ?? '').includes('/review-capture/fairtest/')) {
    workflowFail('FAIRTEST_RUN_ROOT', `the job must declare the one run root, observed ${JSON.stringify(job.env?.FAIRTEST_RUN_ROOT)}`)
  }
  if (!job.env?.FAIRTEST_RUN_ID) workflowFail('FAIRTEST_RUN_ID', 'the job must declare the one run id')
}

/**
 * Run every workflow guard; the first violation throws.
 * @param {string} text workflow source
 * @returns {void}
 */
function inspectWorkflow(text) {
  inspectWorkflowPin(text)
  inspectWorkflowOrder(text)
  inspectWorkflowBudget(text)
  inspectJourneyWorkflow(text)
  inspectWorkflowAggregator(text)
  inspectTimingWorkflow(text)
}

/* ── case dispatch ────────────────────────────────────────────────────── */

/**
 * Execute one fixture case against the real commands or the real workflow.
 * @param {Record<string, any>} entry case record
 * @returns {void}
 */
function runCase(entry) {
  const name = entry.name
  const expectValid = entry.expectValid !== false
  switch (entry.check) {
    case 'key-set': {
      let message = null
      try {
        assertExactKeys(entry.mode, entry.keys, 'fairtest envelope probe')
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      if (expectValid) assert.equal(message, null, `${name}: expected a valid key set but failed: ${message}`)
      else expectMessage(message, entry.expectedErrorContains, name)
      return
    }
    case 'policy-rows': {
      let message = null
      try {
        assertPolicyRowsAgree({ dropRequiredRow: entry.dropRequiredRow })
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      if (expectValid) assert.equal(message, null, `${name}: expected the policy rows to agree but failed: ${message}`)
      else expectMessage(message, entry.expectedErrorContains, name)
      return
    }
    case 'pre-service-flow': {
      const run = setupRun({ mode: entry.mode ?? 'ci' })
      try {
        for (const rel of [RUN_ENVELOPE_REL, inventoryReceiptRel('ci'), inventoryReceiptRel('local'), SELECTION_REL, SELECTION_RECEIPT_REL]) {
          assert.ok(existsSync(join(run.root, rel)), `${name}: expected owner output ${rel}`)
        }
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'init-missing-root': {
      const { parent, root, runId } = makeRunRoot()
      try {
        const result = runCli('scripts/fairtest/init-fairtest.mjs', [], { runId, env: { FAIRTEST_RUN_ROOT: '' } })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(parent, { recursive: true, force: true })
      }
      return
    }
    case 'init-wrong-root': {
      const { parent, runId } = makeRunRoot()
      const wrong = join(parent, 'not-the-run-id')
      try {
        const result = runCli('scripts/fairtest/init-fairtest.mjs', [], { root: wrong, runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(parent, { recursive: true, force: true })
      }
      return
    }
    case 'init-prior-root': {
      const run = setupRun()
      try {
        const result = runCli('scripts/fairtest/init-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'select-prior-selection': {
      const run = setupRun()
      try {
        const result = runCli('scripts/fairtest/select-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'select-run-id-mismatch': {
      const run = setupRun()
      try {
        const envelopePath = join(run.root, RUN_ENVELOPE_REL)
        const envelope = JSON.parse(readFileSync(envelopePath, 'utf8'))
        envelope.runId = 'another-run-id'
        writeFileSync(envelopePath, `${JSON.stringify(envelope, null, 2)}\n`)
        const result = runCli('scripts/fairtest/select-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'receipt-missing-selection': {
      const run = setupRun()
      try {
        unlinkSync(join(run.root, SELECTION_REL))
        const result = runCli('scripts/fairtest/selection-receipt.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'receipt-tampered-envelope': {
      const run = setupRun()
      try {
        unlinkSync(join(run.root, SELECTION_RECEIPT_REL))
        const selectionPath = join(run.root, SELECTION_REL)
        const selection = JSON.parse(readFileSync(selectionPath, 'utf8'))
        selection.runEnvelopeDigest = 'deadbeef'
        writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`)
        const result = runCli('scripts/fairtest/selection-receipt.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-missing-root': {
      const { parent, runId } = makeRunRoot()
      try {
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { runId, env: { FAIRTEST_RUN_ROOT: '' } })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-missing-envelope': {
      const { parent, root, runId } = makeRunRoot()
      try {
        mkdirSync(root, { recursive: true })
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root, runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-missing-inventory-receipt': {
      const run = setupRun()
      try {
        unlinkSync(join(run.root, inventoryReceiptRel('ci')))
        writeEvidence(run.root, run.runId)
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-missing-selection-receipt': {
      const run = setupRun()
      try {
        unlinkSync(join(run.root, SELECTION_RECEIPT_REL))
        writeEvidence(run.root, run.runId)
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-missing-process-receipt': {
      const run = defectRunRoot('missing')
      try {
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-malformed-process-receipt': {
      const run = defectRunRoot('malformed')
      try {
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-foreign-process-receipt': {
      const run = defectRunRoot('foreign')
      try {
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-unbound-process-receipt': {
      const run = defectRunRoot('unbound')
      try {
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-incomplete-evidence': {
      const run = setupRun()
      try {
        writeEvidence(run.root, run.runId, { complete: false })
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-selection-digest-mismatch': {
      const run = setupRun()
      try {
        writeEvidence(run.root, run.runId)
        const selectionPath = join(run.root, SELECTION_REL)
        const selection = JSON.parse(readFileSync(selectionPath, 'utf8'))
        selection.keys = [...selection.keys].reverse()
        writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`)
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-local-mode-selection': {
      const run = setupRun({ mode: 'local' })
      try {
        writeEvidence(run.root, run.runId)
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-undeclared-sibling': {
      const run = setupRun()
      try {
        writeEvidence(run.root, run.runId)
        mkdirSync(join(run.root, 'extra-undeclared'), { recursive: true })
        writeFileSync(join(run.root, 'extra-undeclared', 'stray.txt'), 'stray bytes\n')
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'preflight-complete-run': {
      const run = setupRun()
      try {
        writeEvidence(run.root, run.runId)
        const result = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
        assert.equal(result.status, 0, `${name}: preflight must accept a complete run:\n${result.combined}`)
        for (const rel of [RUN_ENVELOPE_REL, EVIDENCE_REL]) {
          assert.ok(result.combined.includes(rel), `${name}: preflight must report the retained ${rel}`)
        }
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'verify-prior-evidence': {
      const { parent, root, runId } = makeRunRoot()
      try {
        const init = runCli('scripts/fairtest/init-fairtest.mjs', [], { root, runId })
        assert.equal(init.status, 0, `${name}: init must succeed:\n${init.combined}`)
        writeEvidence(root, runId)
        const result = runCli('scripts/fairtest/verify-fairtest.mjs', [], { root, runId })
        expectFailure(result, entry.expectedErrorContains, name)
      } finally {
        rmSync(parent, { recursive: true, force: true })
      }
      return
    }
    case 'verify-wrong-root': {
      const { parent, runId } = makeRunRoot()
      const wrong = join(parent, 'not-the-run-id')
      try {
        const result = runCli('scripts/fairtest/verify-fairtest.mjs', [], { root: wrong, runId })
        expectFailure(result, entry.expectedErrorContains, name)
        assert.ok(
          !existsSync(join(wrong, 'evidence', 'evidence.json')),
          `${name}: verify must refuse the wrong root before writing any evidence`,
        )
      } finally {
        rmSync(parent, { recursive: true, force: true })
      }
      return
    }
    case 'budget-sum': {
      const sum = FAIRTEST_BUDGET.stages.reduce((total, stage) => total + stage.minutes, 0)
      assert.ok(Math.abs(sum - FAIRTEST_BUDGET.totalMinutes) < 1e-9, `${name}: stage minutes must sum to ${FAIRTEST_BUDGET.totalMinutes}, observed ${sum}`)
      assert.equal(FAIRTEST_BUDGET.totalMinutes, 12, `${name}: the Fairtest budget must stay 12 minutes`)
      assert.equal(FAIRTEST_BUDGET.retries, 0, `${name}: retries must stay 0`)
      assert.equal(FAIRTEST_BUDGET.journeyHtml, 0, `${name}: JOURNEY_HTML must stay 0`)
      return
    }
    case 'envelope-shape': {
      const run = setupRun()
      try {
        const envelope = JSON.parse(readFileSync(join(run.root, RUN_ENVELOPE_REL), 'utf8'))
        assert.equal(envelope.runId, run.runId, `${name}: envelope run id`)
        assert.equal(envelope.project, 'fairtest', `${name}: envelope project`)
        assert.deepEqual(envelope.subtrees, [...RUN_SUBTREES], `${name}: envelope subtrees`)
        assert.deepEqual(Object.keys(envelope.ownership).sort(), ['evidence', 'guards', 'producer', 'selection'], `${name}: envelope ownership`)
        assert.deepEqual(envelope.ownership.guards, { ...GUARDS_FILE_OWNERS }, `${name}: envelope guards ownership must name every guards/ writer, including the process receipt owner`)
        assert.equal(envelope.ownership.guards['process-cleanup.json'], 'process-supervisor.mjs', `${name}: envelope must declare the sole process cleanup receipt writer`)
        assert.equal(envelope.upload.action, UPLOAD_PIN.action, `${name}: upload action`)
        assert.equal(envelope.upload.sha, UPLOAD_PIN.sha, `${name}: upload pin`)
        assert.equal(envelope.budget.totalMinutes, FAIRTEST_BUDGET.totalMinutes, `${name}: envelope budget`)
      } finally {
        rmSync(run.parent, { recursive: true, force: true })
      }
      return
    }
    case 'workflow': {
      inspectWorkflowPin(workflowSource)
      return
    }
    case 'workflow-order': {
      inspectWorkflowOrder(workflowSource)
      return
    }
    case 'workflow-budget': {
      inspectWorkflowBudget(workflowSource)
      return
    }
    default:
      throw new Error(`${name}: unknown check ${entry.check}`)
  }
}

/**
 * Assert a message exists and contains every fragment.
 * @param {string | null} message captured failure message
 * @param {string[]} fragments expected substrings
 * @param {string} label case label
 * @returns {void}
 */
function expectMessage(message, fragments, label) {
  assert.ok(message, `${label}: expected a failure but the guard accepted the input`)
  for (const fragment of fragments) {
    assert.ok(message.includes(fragment), `${label}: diagnostic must include ${JSON.stringify(fragment)}; got ${message}`)
  }
}

/* ── tests ────────────────────────────────────────────────────────────── */

test('run-envelope fixture: valid corpus and manifest inventory', () => {
  assert.equal(corpus.cases.length, manifest.expectedCaseCount, `${CORPUS_REL}: case count must match the manifest`)
  checkRequiredNames(corpus.cases.map((/** @type {{ name: string }} */ entry) => entry.name), manifest.requiredCaseNames, CORPUS_REL)
})

test('run-envelope fixture: key sets match the contract and the verifier rows', () => {
  assertKeySetsMatchContract(corpus)
})

test('run-envelope: the producer artifact classes are the one shared evidence-policy list', () => {
  const policyClasses = fairtestEvidencePolicyInput('run-envelope-fixture').artifactClasses
  assert.deepEqual(
    [...PRODUCER_ARTIFACT_CLASSES],
    [...policyClasses],
    'run-envelope-contract.mjs: PRODUCER_ARTIFACT_CLASSES must be the one shared fairtest-artifacts.mjs list the evidence policy reads at path artifacts; repair: import ARTIFACT_CLASSES instead of re-spelling the six-class set.',
  )
})

test('run-envelope: every named case behaves as declared', () => {
  for (const entry of corpus.cases) runCase(entry)
})

test('run-envelope: fixture mutations fail for their intended field', () => {
  for (const mutation of manifest.mutations) {
    let message = null
    try {
      if (mutation.kind === 'trailing-document') {
        loadSingleDocument(`${corpusSource.trimEnd()}\n---\norphan: true\n`, CORPUS_REL)
      } else {
        const mutated = structuredClone(corpus)
        applyCorpusMutation(mutated, mutation)
        validateCorpus(mutated, CORPUS_REL)
        checkRequiredNames(mutated.cases.map((/** @type {{ name: string }} */ entry) => entry.name), manifest.requiredCaseNames, CORPUS_REL)
      }
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    assert.ok(message, `${mutation.name}: mutated input passed validation instead of failing`)
    assert.ok(message.includes(mutation.expectedField), `${mutation.name}: diagnostic names the wrong field; expected ${mutation.expectedField}, received ${message}`)
  }
})

test('run-envelope: workflow mutations fail for their intended field', () => {
  for (const mutation of manifest.workflowMutations) {
    let message = null
    try {
      const occurrences = workflowSource.split(mutation.find).length - 1
      assert.equal(occurrences, 1, `${mutation.name}: find string must match exactly once, observed ${occurrences}`)
      const mutated = workflowSource.split(mutation.find).join(mutation.replace)
      inspectWorkflow(mutated)
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    assert.ok(message, `${mutation.name}: mutated workflow passed the guard instead of failing`)
    assert.ok(message.includes(mutation.expectedField), `${mutation.name}: diagnostic names the wrong field; expected ${mutation.expectedField}, received ${message}`)
  }
})

test('run-envelope: timing and catalog workflow wiring', () => {
  inspectTimingWorkflow(workflowSource)
  inspectJourneyWorkflow(workflowSource)
})

/**
 * The process receipt source mutations prove each new preflight guard is
 * load-bearing. A mutation removes the guard from an in-memory (never on-disk)
 * copy of the production source; the real preflight must still redden for the
 * intended field on the defective run root, and the mutant must no longer do
 * so. A mutation that survives (the mutant still reddens) means the guard it
 * removes was redundant and the fixture case is not observing it.
 */
test('run-envelope: process receipt source mutations redden for their intended field', () => {
  for (const mutation of manifest.sourceMutations) {
    const sourcePath = resolve(ROOT, mutation.source)
    const source = readFileSync(sourcePath, 'utf8')
    const occurrences = source.split(mutation.find).length - 1
    assert.equal(occurrences, 1, `${mutation.name}: source mutation anchor must occur exactly once in ${mutation.source}, observed ${occurrences}`)
    const mutated = source.replace(mutation.find, mutation.replace)
    if (mutation.defect === 'ownership') {
      guardGuardsOwnership(source)
      let message = null
      try {
        guardGuardsOwnership(mutated)
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      assert.ok(message && message.includes(mutation.expectedField), `${mutation.name}: the guards ownership guard did not redden for the removed process receipt owner; got ${message}`)
      assert.equal(readFileSync(sourcePath, 'utf8'), source, `${mutation.name}: the ownership source was not restored`)
      continue
    }
    const mutantDir = mkdtempSync(join(tmpdir(), 'fairtest-envelope-mutant-'))
    const mutantPath = join(mutantDir, 'preflight-mutant.mjs')
    const run = defectRunRoot(mutation.defect)
    try {
      writeFileSync(mutantPath, rewriteMutantImports(mutated))
      const real = runCli('scripts/fairtest/preflight-fairtest.mjs', [], { root: run.root, runId: run.runId })
      expectFailure(real, [mutation.expectedField], mutation.name)
      const mutant = runCli(mutantPath, [], { root: run.root, runId: run.runId })
      assert.ok(
        !mutant.combined.includes(mutation.expectedField),
        `${mutation.name}: source mutation survived; the mutant preflight still reddened for ${JSON.stringify(mutation.expectedField)}:\n${mutant.combined}`,
      )
      // The tracked source is never written: the mutant lives in a temp dir.
      assert.equal(readFileSync(sourcePath, 'utf8'), source, `${mutation.name}: the tracked source must be restored unchanged`)
    } finally {
      rmSync(run.parent, { recursive: true, force: true })
      rmSync(mutantDir, { recursive: true, force: true })
    }
  }
})

/**
 * Rewrite the production module's relative imports to absolute file URLs so a
 * mutant copy can run from a temp directory. The tracked source is never
 * written; the mutant only ever lives in the caller's throwaway directory.
 * @param {string} source mutated module source
 * @returns {string} the standalone mutant source
 */
function rewriteMutantImports(source) {
  const rewrites = [
    ["'./run-envelope-contract.mjs'", pathToFileURL(resolve(ROOT, 'scripts/fairtest/run-envelope-contract.mjs')).href],
    ["'../fairtest-source.mjs'", pathToFileURL(resolve(ROOT, 'scripts/fairtest-source.mjs')).href],
  ]
  let mutated = source
  for (const [from, to] of rewrites) {
    assert.equal(mutated.split(from).length - 1, 1, `mutant import rewrite anchor ${from} must occur exactly once`)
    mutated = mutated.replace(from, JSON.stringify(to))
  }
  return mutated
}

/**
 * The guards ownership declaration guard: the envelope's per-file owner map
 * must name process-supervisor.mjs as the sole writer of the process receipt.
 * @param {string} source run-envelope-contract.mjs source
 * @returns {void}
 */
function guardGuardsOwnership(source) {
  const declaration = source.match(/GUARDS_FILE_OWNERS = Object\.freeze\(\{([\s\S]*?)\n\}\)/)
  if (!declaration) {
    throw new Error('run-envelope-contract.mjs: missing guards ownership declaration for field "process-supervisor.mjs" at path GUARDS_FILE_OWNERS; repair: restore the per-file guards owner map.')
  }
  const owner = declaration[1].match(/'process-cleanup\.json':\s*'([^']+)'/)
  if (!owner || owner[1] !== 'process-supervisor.mjs') {
    throw new Error(`run-envelope-contract.mjs: wrong process cleanup receipt owner ${JSON.stringify(owner?.[1])} for field "process-supervisor.mjs" at path GUARDS_FILE_OWNERS.process-cleanup.json; repair: name process-supervisor.mjs as the sole writer.`)
  }
}
