/* The served-build check. A journey that checks the served build runs it before it trusts what
 * it sees: every stylesheet and entry module the page links from its own /assets/ (each
 * <link rel=stylesheet> and <script type=module src>) must be the bytes in this checkout's build,
 * so a stale server or another worktree's build cannot supply the evidence. A chunk loaded with
 * import() adds no element and is not compared itself; the entry module names it by content
 * hash, so a matching entry pins it. `markers` names text the build under test must carry (a
 * class or a string only the change introduces), so a build from before the change fails too; a
 * marker must therefore live in a linked asset, not in a lazily imported chunk. The HTML document
 * itself is not compared.
 *
 * servedBuildFailures is the comparison, kept pure so scripts/journey/served-build.test.mjs can
 * drive it with the cases in scripts/testdata/served-build.yaml. That test also holds every
 * journey that checks the served build to this one definition.
 */
import { expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from '../css-source.mjs'

/** Where a build is written: the demo app, or the Storybook a story page is served from. */
export const BuildRoot = Object.freeze({ App: 'dist', Storybook: 'storybook-static' })

/** What a loaded asset is, read from the element that loaded it. */
export const AssetKind = Object.freeze({ Stylesheet: 'stylesheet', Module: 'module' })

const BUILD_ROOTS = Object.values(BuildRoot)
const ASSET_KINDS = Object.values(AssetKind)

/** The stylesheets and module scripts the page's elements link from its own origin's /assets/:
    entry modules, and stylesheets inserted for lazy chunks too. An import() chunk adds no element. */
async function loadedAssets(page) {
  const loaded = await page.locator('link[rel="stylesheet"], script[type="module"][src]').evaluateAll((nodes, kinds) => nodes
    .map((el) => ({ url: new URL(el.href || el.src, location.href), kind: el.localName === 'link' ? kinds.Stylesheet : kinds.Module }))
    .filter(({ url }) => url.origin === location.origin && url.pathname.startsWith('/assets/'))
    .map(({ url, kind }) => ({ asset: url.pathname, kind })), AssetKind)
  return [...new Map(loaded.map((entry) => [entry.asset, entry])).values()]
}

/**
 * What is wrong with a page's served assets, or an empty list when every one is the build's bytes.
 * @param {{asset: string, kind: string, served: Buffer, built: Buffer | null}[]} files each loaded
 *   asset, the bytes the server sent, and the bytes in the build root (null when it has no such file)
 * @param {{root: string, markers?: Record<string, string[]>}} options the build root, and per asset
 *   kind the text some served asset of that kind must carry
 */
export function servedBuildFailures(files, { root, markers = {} }) {
  if (!BUILD_ROOTS.includes(root)) throw new Error(`served build: unknown build root ${JSON.stringify(root)}; use one of ${BUILD_ROOTS.join(', ')}`)
  const unknown = Object.keys(markers).filter((kind) => !ASSET_KINDS.includes(kind))
  if (unknown.length) throw new Error(`served build: markers name unknown asset kinds ${unknown.join(', ')}; use ${ASSET_KINDS.join(', ')}`)
  const failures = []
  for (const kind of ASSET_KINDS) {
    if (!files.some((file) => file.kind === kind)) failures.push(`the page loaded no ${kind} from /assets/`)
  }
  for (const { asset, served, built } of files) {
    if (built === null) failures.push(`${asset} is not in ${root}/`)
    else if (!served.equals(built)) failures.push(`${asset} is not the bytes in ${root}/`)
  }
  for (const [kind, texts] of Object.entries(markers)) {
    for (const text of texts) {
      if (!files.some((file) => file.kind === kind && file.served.includes(text))) failures.push(`no served ${kind} carries ${JSON.stringify(text)}`)
    }
  }
  return failures
}

/**
 * Prove the page is served from this checkout's build, and return each asset's sha256 for evidence.
 * @param {import('@playwright/test').Page} page a page already on the built demo or Storybook
 * @param {{root?: string, markers?: Record<string, string[]>}} [options]
 */
export async function assertServedBuild(page, { root = BuildRoot.App, markers } = {}) {
  const files = []
  for (const { asset, kind } of await loadedAssets(page)) {
    const served = await (await page.request.get(new URL(asset, page.url()).href)).body()
    const path = join(ROOT, root, asset.slice(1))
    files.push({ asset, kind, served, built: existsSync(path) ? readFileSync(path) : null })
  }
  const failures = servedBuildFailures(files, { root, markers })
  expect(failures, `served build: ${failures.join('; ')}`).toEqual([])
  return files.map(({ asset, served }) => ({ asset, sha256: createHash('sha256').update(served).digest('hex') }))
}
