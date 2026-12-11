import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

test('manifest: unparseable text is a UI change', () => {
  assert.equal(isVersionOnlyManifestChange('{', '{}'), false)
})
