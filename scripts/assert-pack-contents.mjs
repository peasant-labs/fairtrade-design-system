#!/usr/bin/env node
/* pack-content assertion
   Asserts the ACTUAL npm tarball file set — not just on-disk dist — so a
   files[] <-> exports drift (or a dist-less build) cannot ship a package that
   omits a documented export. This is the tarball-level guard against the exact
   failure class that shipped @peasant-labs/fairtrade@0.0.1 with no dist/.

   Wired into build:lib (= the prepack hook), and runnable standalone via
   `pnpm pack:check`. */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import { SURFACE_BUNDLES, findForeignNamespaces } from './surface-namespaces.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

// fileCount floor: with output.preserveModules the healthy tarball ships ~469
// files (one per source module plus CSS/fonts/declarations); a dist-less tarball
// is ~3 and a collapsed single-chunk build is ~67. 200 sits safely between.
const FLOOR = 200

// Every concrete file the exports map promises (js + css + json + the .d.ts
// "types" targets), normalized to a package-relative path (npm reports paths
// without a leading "./").
const norm = (p) => p.replace(/^\.\//, '')
const targets = new Set()
for (const entry of Object.values(pkg.exports ?? {})) {
  if (typeof entry === 'string') targets.add(norm(entry))
  else for (const v of Object.values(entry)) if (typeof v === 'string') targets.add(norm(v))
}
// A wildcard export ("./share/fonts/*") promises a directory, not one file: it is asserted by name
// in the share-entry block below, so it leaves the concrete-target set.
for (const t of [...targets]) if (t.includes('*')) targets.delete(t)

// The four faces the share card is drawn in, plus their license texts, as packed under the
// "./share/fonts/*" export. The card asks a renderer for exactly these; a tarball without them
// ships an entry whose fonts 404.
const SHARE_FONT_DIR = 'dist/lib/share-fonts'
const SHARE_FONT_FILES = [
  'AtkinsonHyperlegible-Regular.ttf',
  'AtkinsonHyperlegible-Bold.ttf',
  'AtkinsonHyperlegibleMono-Regular.ttf',
  'AtkinsonHyperlegibleMono-Bold.ttf',
  'OFL-AtkinsonHyperlegible.txt',
  'OFL-AtkinsonHyperlegibleMono.txt',
]

// Ask npm what it WOULD pack. --ignore-scripts is essential: this script runs at
// the tail of build:lib, which is itself the prepack hook, so a plain `npm pack`
// here would recurse into prepack -> build:lib. --dry-run --json just reports the
// file list for the current on-disk dist, which is exactly what we assert.
let report
try {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  report = JSON.parse(out)[0]
} catch (err) {
  throw new Error(
    `pack-content assertion failed in scripts/assert-pack-contents.mjs: could not run \`npm pack --dry-run --json --ignore-scripts\` in ${ROOT}: ${err?.message ?? err}. Fix: ensure npm is on PATH and package.json parses.`,
  )
}

const packed = new Set((report.files ?? []).map((f) => f.path))
const fileCount = report.entryCount ?? report.files?.length ?? 0

const problems = []
const runtimeReact = ['react', 'react-dom'].filter((name) => Object.hasOwn(pkg.dependencies ?? {}, name))
if (runtimeReact.length) problems.push(`React host packages incorrectly ship as runtime dependencies: ${runtimeReact.join(', ')}`)
for (const name of ['react', 'react-dom']) {
  if (pkg.peerDependencies?.[name] !== '>=19.0.0 <20') problems.push(`${name} peer range must be the supported React 19 contract ">=19.0.0 <20"`)
  if (pkg.devDependencies?.[name] !== '19.2.7') problems.push(`${name} dev dependency must remain exactly pinned to 19.2.7 for reproducible package gates`)
}
const missing = [...targets].filter((t) => !packed.has(t))
if (missing.length) problems.push(`exports targets absent from the packed tarball: ${missing.join(', ')}`)
const missingFonts = SHARE_FONT_FILES.filter((f) => !packed.has(`${SHARE_FONT_DIR}/${f}`))
if (missingFonts.length) problems.push(`share fonts absent from the packed tarball under ${SHARE_FONT_DIR}: ${missingFonts.join(', ')}`)
if (fileCount < FLOOR) {
  problems.push(`packed fileCount ${fileCount} is below the floor ${FLOOR} — dist/lib is likely missing (the 0.0.1 dist-less failure class)`)
}

// ── Fairtest packed-path manifest (source-only boundary) ───────────────────
// The private workspace child is source-only: no Fairtest path may reach the
// published tarball. The forbidden fragments are owned by the named fixture
// scripts/testdata/fairtest-boundary.yaml (single source with the boundary
// guard); this check fails closed when the fixture is missing or malformed,
// and also rejects any packed path under packages/ outright.
let fairtestFragments = []
try {
  const boundary = YAML.parse(readFileSync(join(ROOT, 'scripts', 'testdata', 'fairtest-boundary.yaml'), 'utf8'))
  if (!boundary || !Array.isArray(boundary.forbiddenPackFragments) || boundary.forbiddenPackFragments.length === 0) {
    throw new Error('forbiddenPackFragments must be a non-empty list')
  }
  fairtestFragments = boundary.forbiddenPackFragments
} catch (err) {
  problems.push(`Fairtest pack manifest unreadable: ${err?.message ?? err} — repair: restore scripts/testdata/fairtest-boundary.yaml`)
}
const fairtestLeaks = [...packed].filter((path) => path.startsWith('packages/') || fairtestFragments.some((fragment) => path.includes(fragment)))
if (fairtestLeaks.length) {
  problems.push(`packed tarball carries Fairtest paths: ${fairtestLeaks.join(', ')} — the private child must stay source-only and unpacked`)
}
const staticSurface = [...targets, ...(pkg.files ?? [])]
const staticLeaks = staticSurface.filter((path) => typeof path === 'string' && (/fairtest/i.test(path) || String(path).startsWith('packages/')))
if (staticLeaks.length) {
  problems.push(`package surface references Fairtest paths: ${staticLeaks.join(', ')} — keep exports and files free of the private child`)
}

if (problems.length) {
  throw new Error(
    [
      'pack-content assertion FAILED in scripts/assert-pack-contents.mjs.',
      `What went wrong (the tarball would ship ${fileCount} files):`,
      ...problems.map((p) => `  - ${p}`),
      'Why it matters: every package.json "exports" target must be present in the published tarball; this is the',
      'exact failure class that shipped @peasant-labs/fairtrade@0.0.1 with no dist/.',
      'How to fix: run pnpm build:lib (so dist/lib + dist/lib/types exist) and keep package.json files[] <-> exports in sync.',
    ].join('\n'),
  )
}

// ── Per-surface JS bundle isolation (HYBRID boundary) ─────────────────────────
// Each per-surface JS entry that the tarball ships (graph.js / commons.js) must
// carry ONLY its own surface code — never the OTHER surface family's class-name
// namespaces. A lifted surface emits its prefixed className strings into its
// bundle, so a co-bundling leak (e.g. peasant's ./graph entry pulling in village's
// ./commons surface) would surface the foreign prefix in the wrong bundle. This is
// the JS half of the intra-package isolation guarantee (the CSS half is asserted
// in finalize-lib-build.mjs). Asserted on the packed dist bytes.
const DIST = join(ROOT, 'dist', 'lib')
const isoProblems = []
const initialPositionDeclaration = join(DIST, 'types', 'transcript', 'initial-position.d.ts')
if (!existsSync(initialPositionDeclaration)) {
  isoProblems.push('packed initial-position declaration is missing')
} else if (!/resolveTranscriptInitialPosition[\s\S]*?position:\s*TranscriptInitialPosition \| null;/.test(readFileSync(initialPositionDeclaration, 'utf8'))) {
  isoProblems.push('resolveTranscriptInitialPosition.position must be declared as TranscriptInitialPosition | null')
}
const bundledReactMarkers = [
  'react.development.js',
  'react.production.js',
  '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE',
  '__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE',
]
/**
 * Every packed module an entry loads, including the entry itself, followed transitively
 * across subdirectories (static `from`, bare `import`, and dynamic `import()`).
 * @param {string} entryFile  a dist/lib-relative path (e.g. 'ui.js')
 * @returns {string[]} dist/lib-relative module paths in the closure, in discovery order
 */
function entryChunkClosure(entryFile) {
  const seen = new Set()
  const queue = [entryFile]
  const importRe = /(?:from\s*|import\s*\(?\s*)["'](\.\.?\/[^"']+\.js)["']/g
  while (queue.length) {
    const name = queue.shift()
    if (seen.has(name)) continue
    const path = join(DIST, name)
    if (!existsSync(path)) continue
    seen.add(name)
    const text = readFileSync(path, 'utf8')
    const baseDir = dirname(path)
    for (const match of text.matchAll(importRe)) {
      const nextRel = relative(DIST, resolve(baseDir, match[1])).replaceAll('\\', '/')
      if (!nextRel.startsWith('..')) queue.push(nextRel)
    }
  }
  return [...seen]
}

const checkedReact = new Set()
for (const entry of ['ui.js', 'graph.js', 'commons.js', 'analytics.js', 'share.js']) {
  if (!existsSync(join(DIST, entry))) continue
  for (const name of entryChunkClosure(entry)) {
    if (checkedReact.has(name)) continue
    checkedReact.add(name)
    const text = readFileSync(join(DIST, name), 'utf8')
    const marker = bundledReactMarkers.find((candidate) => text.includes(candidate))
    if (marker) isoProblems.push(`${name} (reachable from ${entry}) contains bundled React marker ${marker}; React must remain host-owned and external`)
  }
}
// The @xyflow/react optional-peer boundary. The trajectory-graph engine is the
// ONLY code in the package that reaches @xyflow/react, and it ships behind the
// ./graph entry alone. An app importing ./ui (or ./commons, or ./analytics) must
// therefore never be asked to resolve the optional peer — so nothing those entries
// LOAD may name it. ./graph is the one entry allowed to.
//
// Asserted over each entry's TRANSITIVE module closure, never the entry file alone.
// With preserveModules each entry is a thin barrel re-exporting module files, so an
// entry-only check would be vacuous.
const XYFLOW_MARKER = '@xyflow'

for (const entry of ['ui.js', 'commons.js', 'analytics.js', 'share.js']) {
  if (!existsSync(join(DIST, entry))) continue
  const leaked = entryChunkClosure(entry).filter((name) => readFileSync(join(DIST, name), 'utf8').includes(XYFLOW_MARKER))
  if (leaked.length) {
    isoProblems.push(
      `the ./${entry.replace(/\.js$/, '')} entry loads ${XYFLOW_MARKER} via ${leaked.join(', ')} — only the ./graph entry may, because @xyflow/react is an OPTIONAL peer dependency and a consumer of this entry is not required to install it`,
    )
  }
}
if (existsSync(join(DIST, 'graph.js'))) {
  const carriers = entryChunkClosure('graph.js').filter((name) => readFileSync(join(DIST, name), 'utf8').includes(XYFLOW_MARKER))
  if (carriers.length === 0) {
    isoProblems.push(
      `the ./graph entry does not load ${XYFLOW_MARKER} anywhere in its module closure — the trajectory-graph engine did not reach the ./graph bundle, so the boundary check above proves nothing`,
    )
  }
}

// ── Share entry isolation ──────────────────────────────────────────────────────
// ./share is drawn by satori on a server (Next's ImageResponse) as well as by React DOM, so its
// whole module closure must stay renderer-neutral: no react-dom, no hook (satori cannot run one),
// and none of the ./ui barrel or transcript viewer UI (a server image route must not load the
// transcript UI).
const HOOK_NAMES = [
  'useState', 'useEffect', 'useRef', 'useContext', 'useLayoutEffect', 'useMemo', 'useCallback', 'useReducer',
  'useSyncExternalStore', 'useId', 'useTransition', 'useDeferredValue', 'useImperativeHandle', 'useInsertionEffect',
]
const HOOK_PATTERN = new RegExp(`\\b(?:${HOOK_NAMES.join('|')})\\b`)
if (!existsSync(join(DIST, 'share.js'))) {
  isoProblems.push('share.js is missing from dist/lib (the ./share entry did not build)')
} else {
  const closure = entryChunkClosure('share.js')
  for (const name of closure) {
    const text = readFileSync(join(DIST, name), 'utf8')
    if (/from\s*["']react-dom(?:\/[^"']*)?["']|import\s*["']react-dom|require\(["']react-dom/.test(text)) {
      isoProblems.push(`the ./share entry loads react-dom via ${name} — a server image route must not need a DOM renderer`)
    }
    const hook = text.match(HOOK_PATTERN)
    if (hook) isoProblems.push(`the ./share entry references the hook ${hook[0]} in ${name} — satori cannot run hooks`)
    if (name === 'ui.js' || name === 'ui/index.js' || /^ui-.*\.js$/.test(name) || name === 'ui/transcript/TranscriptViewer.js') {
      isoProblems.push(`the ./share entry loads the ./ui module ${name} — the card must not pull in the transcript UI`)
    }
  }
}

for (const { surface, js, forbidden } of SURFACE_BUNDLES) {
  const path = join(DIST, js)
  if (!existsSync(path)) {
    isoProblems.push(`${js} is missing from dist/lib (the per-surface JS entry did not build)`)
    continue
  }
  const closure = entryChunkClosure(js)
  if (closure.length <= 1) {
    isoProblems.push(`${js} (the ${surface} entry) resolved only ${closure.length} module(s) — expected a preserved module closure`)
    continue
  }
  const leakedByNs = new Map()
  for (const name of closure) {
    const text = readFileSync(join(DIST, name), 'utf8')
    for (const ns of findForeignNamespaces(text, forbidden)) {
      if (!leakedByNs.has(ns)) leakedByNs.set(ns, [])
      leakedByNs.get(ns).push(name)
    }
  }
  if (leakedByNs.size) {
    const detail = [...leakedByNs.entries()].map(([ns, files]) => `${ns} (via ${files.join(', ')})`).join('; ')
    isoProblems.push(
      `${js} (the ${surface} entry) contains foreign surface namespace(s) ${detail} — a consumer importing ./${surface} would bundle the other app's surface code`,
    )
  }
}
if (isoProblems.length) {
  throw new Error(
    [
      'pack-content assertion FAILED in scripts/assert-pack-contents.mjs: per-surface JS bundle isolation FAILED.',
      'What went wrong (a per-surface entry co-bundled the OTHER surface family):',
      ...isoProblems.map((p) => `  - ${p}`),
      'Why it matters: the HYBRID package boundary promises an app importing one surface entry (./graph or',
      './commons) never ships the other app\'s surfaces; a leaked namespace breaks that intra-package isolation.',
      'How to fix: keep src/ui/graph/index.js and src/ui/commons/index.js importing ONLY their own surface',
      'modules — never cross-import the other sub-barrel. For an @xyflow leak, keep the trajectory-graph',
      'engine (src/ui/transcript/graph/engine/) reachable ONLY from src/ui/graph/index.js — never from',
      'src/ui/index.js or the transcript sub-barrels.',
    ].join('\n'),
  )
}

console.log(
  `pack-content assertion: all ${targets.size} exports targets present in the tarball; fileCount ${fileCount} (floor ${FLOOR}); per-surface bundle isolation OK; share entry isolation OK; no Fairtest path in ${packed.size} packed files (${fairtestFragments.length} forbidden fragments).`,
)
