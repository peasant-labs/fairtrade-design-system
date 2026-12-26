#!/usr/bin/env node
/* Build a source-mutated demo per fixture row, serve it, and prove the named overview hold case
 * fails for its intended reason on a 390px phone. The hold check itself is
 * scripts/journey/overview-hold.mjs, the same code the placement journey runs, so the journey's
 * hold cases are shown able to fail. Fixture: scripts/testdata/transcript-overview-hold.mutations.yaml
 * (+ .manifest.yaml). Uses Playwright's bundled Chromium. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { loadStrictYaml, assertExactNames } from './css-source.mjs'
import { holdFailures } from './journey/overview-hold.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const VIEWER = resolve(ROOT, 'src/ui/transcript/TranscriptViewer.jsx')
const FIXTURE = 'scripts/testdata/transcript-overview-hold.mutations.yaml'
const MANIFEST = 'scripts/testdata/transcript-overview-hold.mutations.manifest.yaml'
const PLACEMENT = 'scripts/testdata/transcript-overview-placement.yaml'
const placement = loadStrictYaml(PLACEMENT)
const fixture = loadStrictYaml(FIXTURE)
assertExactNames(fixture.mutations.map((row) => row.name), loadStrictYaml(MANIFEST).requiredMutationNames, `${FIXTURE} mutations`)
const phone = placement.viewports.find((row) => row.name === placement.mutationViewport)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json' }

const source = readFileSync(VIEWER, 'utf8')
const outputRoot = mkdtempSync(join(tmpdir(), 'fairtrade-overview-hold-mutant-'))
const browser = await chromium.launch()
try {
  for (const mutation of fixture.mutations) {
    assert.deepEqual(Object.keys(mutation).sort(), ['expect', 'find', 'hold', 'name', 'replace'], `${mutation.name}: fields`)
    assert.equal(source.split(mutation.find).length - 1, 1, `${mutation.name}: the mutation anchor must occur exactly once in ${VIEWER}`)
    const hold = placement.holds.find((row) => row.name === mutation.hold)
    assert.ok(hold, `${mutation.name}: no hold case named ${mutation.hold} in ${PLACEMENT}`)
    const outDir = join(outputRoot, mutation.name.replace(/[^a-z0-9]+/gi, '-'))
    await build({
      root: ROOT, configFile: resolve(ROOT, 'vite.config.js'), logLevel: 'silent',
      plugins: [inMemory(VIEWER, source.replace(mutation.find, mutation.replace))],
      build: { outDir, emptyOutDir: true },
    })
    const server = createStaticServer(outDir)
    await new Promise((done) => server.listen(0, '127.0.0.1', done))
    const context = await browser.newContext({ viewport: { width: phone.width, height: phone.height }, hasTouch: phone.touch, isMobile: phone.touch, colorScheme: 'dark', reducedMotion: 'reduce' })
    try {
      const page = await context.newPage()
      await page.goto(`http://127.0.0.1:${server.address().port}/${placement.screen.path}&fb=off&theme=dark#inuse`)
      await page.locator('#inuse .txn-overview').waitFor()
      await page.evaluate(() => document.fonts.ready)
      const failures = await holdFailures(page, hold, { theme: 'dark' })
      assert.ok(failures.some((line) => line.includes(mutation.expect)), `${mutation.name}: the mutation survived "${hold.name}"; it must report "${mutation.expect}", received:\n${failures.join('\n') || '(no failures)'}`)
      console.log(`killed: ${mutation.name} -> ${failures[0]}`)
    } finally {
      await context.close()
      await new Promise((done) => server.close(done))
    }
  }
  console.log(`transcript overview hold mutations: ${fixture.mutations.length} source mutations were killed by the hold cases`)
} finally {
  await browser.close()
  rmSync(outputRoot, { recursive: true, force: true })
}

function inMemory(path, mutated) {
  const id = normalize(path)
  return { name: 'in-memory-viewer-mutation', enforce: 'pre', load: (file) => (normalize(file.split('?')[0]) === id ? mutated : null) }
}

function createStaticServer(root) {
  return createServer(async (req, res) => {
    let pathname = decodeURIComponent((req.url ?? '/').split('?')[0])
    if (pathname === '/') pathname = '/index.html'
    const file = join(root, normalize(pathname).replace(/^(\.\.[/\\])+/, ''))
    if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
    res.end(await readFile(file))
  })
}
