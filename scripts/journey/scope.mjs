#!/usr/bin/env node
// Decides whether the CI journey jobs must run for a change.
//
// The journeys build the app and Storybook and import fixtures from across
// src/, scripts/, and packages/, so the rule is fail-closed: journeys are
// skipped only when EVERY changed path matches a known non-UI pattern. Any
// other path, including a new top-level file, runs them. An empty or unknown
// change set also runs them. A package.json change that touches only the
// `version` field (the bot release PR) counts as non-UI.
//
// CLI: node scripts/journey/scope.mjs <base-sha> <head-sha>
// Prints `journeys=run` or `journeys=skip` (GITHUB_OUTPUT format) and the
// first path that forced a run.

import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const JourneyScope = Object.freeze({
  Run: 'run',
  Skip: 'skip',
})

// Paths that cannot change what the journey jobs build or assert.
// .github/workflows/ci.yml is deliberately absent: it defines the journeys.
// Anything else under .github/ (for example a composite action) runs them; if
// the journeys ever call another workflow, keep it out of this list.
export const NON_UI_PATTERNS = Object.freeze([
  /^[^/]+\.md$/,
  /^docs\//,
  /^llm\//,
  /^llms\.txt$/,
  /^LICENSE$/,
  /^\.unstring(-baseline)?\.yaml$/,
  /^vitest\//,
  /^tsconfig\.[^/]+\.json$/,
  /^vite\.lib[^/]*\.config\.js$/,
  /^eslint\.config\.mjs$/,
  /^railway\.json$/,
  /^\.github\/workflows\/(?!ci\.yml$)[^/]+$/,
  /^\.github\/[^/]+\.ya?ml$/,
])

export function isNonUiPath(path) {
  return NON_UI_PATTERNS.some((pattern) => pattern.test(path))
}

export const MANIFEST_PATH = 'package.json'

// True when two package.json texts differ only in the top-level `version`
// field, which is what the bot release PR changes. Unparseable input is a UI
// change.
export function isVersionOnlyManifestChange(beforeText, afterText) {
  try {
    const before = JSON.parse(beforeText)
    const after = JSON.parse(afterText)
    delete before.version
    delete after.version
    // Key order counts, so a pure reorder is a UI change. That fails closed.
    return JSON.stringify(before) === JSON.stringify(after)
  } catch {
    return false
  }
}

// Returns { scope, reason } where reason names the first UI path, or why the
// change set alone forces a run. `manifestVersionOnly` says whether a changed
// package.json changed only its version field.
export function classifyJourneyScope(paths, { manifestVersionOnly = false } = {}) {
  if (paths.length === 0) {
    return { scope: JourneyScope.Run, reason: 'empty change set' }
  }
  const uiPath = paths.find(
    (path) => !isNonUiPath(path) && !(path === MANIFEST_PATH && manifestVersionOnly),
  )
  if (uiPath !== undefined) {
    return { scope: JourneyScope.Run, reason: uiPath }
  }
  return { scope: JourneyScope.Skip, reason: 'every changed path is non-UI' }
}

const ZERO_SHA = /^0+$/

function changedPaths(base, head) {
  // --no-renames lists both sides of a move, so moving a UI file into a
  // non-UI directory still reports the removed UI path.
  const out = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...${head}`], {
    encoding: 'utf8',
  })
  return out.split('\0').filter(Boolean)
}

function manifestVersionOnly(base, head, paths) {
  if (!paths.includes(MANIFEST_PATH)) return false
  const show = (rev) =>
    execFileSync('git', ['show', `${rev}:${MANIFEST_PATH}`], { encoding: 'utf8' })
  const mergeBase = execFileSync('git', ['merge-base', base, head], { encoding: 'utf8' }).trim()
  return isVersionOnlyManifestChange(show(mergeBase), show(head))
}

function main([base, head]) {
  let result
  if (!base || !head || ZERO_SHA.test(base)) {
    result = { scope: JourneyScope.Run, reason: 'no base commit to compare against' }
  } else {
    try {
      const paths = changedPaths(base, head)
      result = classifyJourneyScope(paths, {
        manifestVersionOnly: manifestVersionOnly(base, head, paths),
      })
    } catch (error) {
      result = { scope: JourneyScope.Run, reason: `git diff ${base}...${head} failed: ${error.message}` }
    }
  }
  const line = `journey scope: ${result.scope} (${result.reason})`
  console.log(`journeys=${result.scope}`)
  console.error(line)
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2))
}
