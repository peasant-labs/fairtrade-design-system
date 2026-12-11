import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyJourneyScope, isVersionOnlyManifestChange, JourneyScope } from './scope.mjs'

const { cases, manifests } = JSON.parse(
  readFileSync(new URL('./scope-fixtures.json', import.meta.url), 'utf8'),
)
const scopes = new Set(Object.values(JourneyScope))

for (const fixture of cases) {
  test(`scope: ${fixture.name}`, () => {
    assert.ok(scopes.has(fixture.scope), `unknown scope ${fixture.scope} in scope-fixtures.json`)
    const options = { manifestVersionOnly: fixture.manifestVersionOnly === true }
    assert.equal(classifyJourneyScope(fixture.paths, options).scope, fixture.scope)
  })
}

for (const fixture of manifests) {
  test(`manifest: ${fixture.name}`, () => {
    const text = (value) => JSON.stringify(value, null, 2)
    assert.equal(isVersionOnlyManifestChange(text(fixture.before), text(fixture.after)), fixture.versionOnly)
  })
}

const cli = fileURLToPath(new URL('./scope.mjs', import.meta.url))
const runCli = (args, cwd) => execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

test('cli: missing or zero base runs', () => {
  assert.equal(runCli(['', 'HEAD']), 'journeys=run')
  assert.equal(runCli(['0000000000000000000000000000000000000000', 'HEAD']), 'journeys=run')
})

test('cli: unknown commit runs', () => {
  assert.equal(runCli(['deadbeefdeadbeef', 'HEAD']), 'journeys=run')
})

test('cli: moving a UI file into docs runs', () => {
  const repo = mkdtempSync(join(tmpdir(), 'journey-scope-'))
  try {
    const git = (...args) => execFileSync('git', ['-c', 'user.email=ci@example.invalid', '-c', 'user.name=ci', ...args], { cwd: repo })
    git('init', '-q')
    mkdirSync(join(repo, 'src'))
    writeFileSync(join(repo, 'src', 'Foo.jsx'), 'export const Foo = 1\n')
    git('add', '.')
    git('commit', '-qm', 'base')
    mkdirSync(join(repo, 'docs'))
    git('mv', 'src/Foo.jsx', 'docs/Foo.md')
    git('commit', '-qm', 'move')
    assert.equal(runCli(['HEAD^', 'HEAD'], repo), 'journeys=run')
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('manifest: unparseable text is a UI change', () => {
  assert.equal(isVersionOnlyManifestChange('{', '{}'), false)
})
