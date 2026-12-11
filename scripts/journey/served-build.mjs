/* The served-build check: the one definition of "the page is served from this checkout's build".
 * A page that checks the served build runs it before it trusts what it sees: every stylesheet and
 * entry module the page links from its own /assets/ (each <link rel=stylesheet> and
 * <script type=module src>) must be the bytes in the build root, so a stale server or another
 * worktree's build cannot supply the evidence. A chunk loaded with import() adds no element and is
 * not compared itself; the entry module names it by content hash, so a matching entry pins it.
 * `markers` names text the build under test must carry (a class or a string only the change
 * introduces), so a build from before the change fails too; a marker must therefore live in a
 * linked asset, not in a lazily imported chunk. The HTML document itself is not compared.
 *
 * Journeys (Playwright) and the mounted probes (Playwright or Puppeteer) call assertServedBuild.
 * Fairtest's provenance records keep only served digests, so they compare through buildMismatch,
 * the comparison servedBuildFailures makes for each asset.
 *
 * servedBuildFailures and buildMismatch are pure, so scripts/journey/served-build.test.mjs can
 * drive them with the cases in scripts/testdata/served-build.yaml. That test also holds every
 * caller to this one definition.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { ROOT } from '../css-source.mjs'

/** Where a build is written under this checkout: the demo app, or the Storybook a story page is
    served from. A caller whose build lives elsewhere names its absolute directory instead. */
export const BuildRoot = Object.freeze({ App: 'dist', Storybook: 'storybook-static' })

/** What a loaded asset is, read from the element that loaded it. */
export const AssetKind = Object.freeze({ Stylesheet: 'stylesheet', Module: 'module' })

/** Why a served asset is not the build's: the build root has no file at its path, or holds other bytes. */
export const BuildMismatch = Object.freeze({ Missing: 'missing', Differs: 'differs' })

const BUILD_ROOTS = Object.values(BuildRoot)
const ASSET_KINDS = Object.values(AssetKind)
const LOADED = 'link[rel="stylesheet"], script[type="module"][src]'

/** The sha256 of some bytes, as lowercase hex. */
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

function assertBuildRoot(root) {
  if (!BUILD_ROOTS.includes(root) && !(typeof root === 'string' && isAbsolute(root))) {
    throw new Error(`served build: unknown build root ${JSON.stringify(root)}; use one of ${BUILD_ROOTS.join(', ')}, or an absolute directory`)
  }
}

/** The bytes a build root holds at an asset's path, or null when it holds none. */
export function builtBytes(root, asset) {
  assertBuildRoot(root)
  const path = join(BUILD_ROOTS.includes(root) ? join(ROOT, root) : root, asset.replace(/^\//, ''))
  return existsSync(path) ? readFileSync(path) : null
}

/**
 * The comparison every served-build check makes: what a server sent for an asset, by its sha256,
 * against the bytes the build root holds at the asset's path.
 * @param {string} servedSha256 the sha256 of the bytes the server sent
 * @param {Buffer | null} built the build root's bytes for the asset, null when it has none
 * @returns {string | null} a BuildMismatch value, or null when they are the same bytes
 */
export function buildMismatch(servedSha256, built) {
  if (built === null) return BuildMismatch.Missing
  return sha256(built) === servedSha256 ? null : BuildMismatch.Differs
}

/** The stylesheets and module scripts the page's elements link from its own origin's /assets/:
    entry modules, and stylesheets inserted for lazy chunks too. An import() chunk adds no element.
    Runs in the page under either driver. */
function linkedAssets(nodes, kinds) {
  const loaded = nodes
    .map((el) => ({ url: new URL(el.href || el.src, location.href), kind: el.localName === 'link' ? kinds.Stylesheet : kinds.Module }))
    .filter(({ url }) => url.origin === location.origin && url.pathname.startsWith('/assets/'))
    .map(({ url, kind }) => ({ asset: url.pathname, kind }))
  return [...new Map(loaded.map((entry) => [entry.asset, entry])).values()]
}

/** The bytes the server sends for a page's asset: through Playwright's request context when the
    page has one, otherwise (a Puppeteer page) with fetch. */
async function servedBytes(page, asset) {
  const url = new URL(asset, page.url()).href
  if (typeof page.request?.get === 'function') return (await page.request.get(url)).body()
  return Buffer.from(await (await fetch(url)).arrayBuffer())
}

/**
 * What is wrong with a page's served assets, or an empty list when every one is the build's bytes.
 * @param {{asset: string, kind: string, served: Buffer, built: Buffer | null}[]} files each loaded
 *   asset, the bytes the server sent, and the bytes in the build root (null when it has no such file)
 * @param {{root: string, markers?: Record<string, string[]>}} options the build root, and per asset
 *   kind the text some served asset of that kind must carry
 */
export function servedBuildFailures(files, { root, markers = {} }) {
  assertBuildRoot(root)
  const unknown = Object.keys(markers).filter((kind) => !ASSET_KINDS.includes(kind))
  if (unknown.length) throw new Error(`served build: markers name unknown asset kinds ${unknown.join(', ')}; use ${ASSET_KINDS.join(', ')}`)
  const failures = []
  for (const kind of ASSET_KINDS) {
    if (!files.some((file) => file.kind === kind)) failures.push(`the page loaded no ${kind} from /assets/`)
  }
  for (const { asset, served, built } of files) {
    const mismatch = buildMismatch(sha256(served), built)
    if (mismatch === BuildMismatch.Missing) failures.push(`${asset} is not in ${root}/`)
    else if (mismatch === BuildMismatch.Differs) failures.push(`${asset} is not the bytes in ${root}/`)
  }
  for (const [kind, texts] of Object.entries(markers)) {
    for (const text of texts) {
      if (!files.some((file) => file.kind === kind && file.served.includes(text))) failures.push(`no served ${kind} carries ${JSON.stringify(text)}`)
    }
  }
  return failures
}

/**
 * Prove the page is served from the build root, and return each asset's sha256 for evidence.
 * @param {object} page a Playwright or Puppeteer page already on the built demo or Storybook
 * @param {{root?: string, markers?: Record<string, string[]>}} [options] the build root (a
 *   BuildRoot under this checkout, or an absolute directory), and the markers it must carry
 */
export async function assertServedBuild(page, { root = BuildRoot.App, markers } = {}) {
  const files = []
  for (const { asset, kind } of await page.$$eval(LOADED, linkedAssets, AssetKind)) {
    files.push({ asset, kind, served: Buffer.from(await servedBytes(page, asset)), built: builtBytes(root, asset) })
  }
  const failures = servedBuildFailures(files, { root, markers })
  assert.deepEqual(failures, [], `served build: ${failures.join('; ')}`)
  return files.map(({ asset, served }) => ({ asset, sha256: sha256(served) }))
}
