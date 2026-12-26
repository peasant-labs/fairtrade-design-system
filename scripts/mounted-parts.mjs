/* Shared harness for the mounted-source part gates (transcript viewer chrome, app sections,
   local offline banner, prompt digest split, the page parts). Each gate reads one strict YAML
   fixture plus its required-name manifest, loads the REAL component source through vite's
   ssrLoadModule (no build step), mounts it into jsdom with React's act(), and asserts the DOM a
   user would reach. A manifest may also carry production mutations: FAIRTRADE_PARTS_MUTATION
   holds one {file, find, replace} that the vite transform applies before the source loads, and
   scripts/parts-mutations.mjs re-runs a gate under each one to prove the gate goes red.

   jsdom performs no layout and no default actions (a keydown Enter on a button does not click
   it), so gates drive the component through the events React listens to and leave browser
   behaviour to the Storybook play() functions and the Fairtest mounted rows. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import YAML from 'yaml'
import { FAIRTRADE_VITE_CACHE_DIR } from './vite-cache-dir.mjs'

export const ROOT = resolve(new URL('..', import.meta.url).pathname)

/** Parse exactly one strict YAML mapping document with unique keys. */
export function loadStrictYaml(relativePath) {
  const source = readFileSync(resolve(ROOT, relativePath), 'utf8')
  const documents = YAML.parseAllDocuments(source, { strict: true, uniqueKeys: true })
  if (documents.length !== 1) throw new Error(`${relativePath}: expected exactly one YAML document`)
  const [document] = documents
  if (document.errors.length > 0) throw new Error(`${relativePath}: invalid YAML: ${document.errors.map((error) => error.message).join('; ')}`)
  const value = document.toJS()
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${relativePath}: the document root must be a mapping`)
  return value
}

/** The names in `actual` must be unique and equal the required set exactly. */
export function assertExactNames(actual, required, label) {
  if (!Array.isArray(required) || required.some((name) => typeof name !== 'string' || name.length === 0)) {
    throw new Error(`${label}: the manifest must list non-empty names`)
  }
  const seen = new Set(actual)
  if (seen.size !== actual.length) throw new Error(`${label}: duplicate case names`)
  const missing = required.filter((name) => !seen.has(name))
  const extra = actual.filter((name) => !required.includes(name))
  if (missing.length || extra.length) {
    throw new Error(`${label}: case names differ from the required-name manifest; missing=${JSON.stringify(missing)} unexpected=${JSON.stringify(extra)}`)
  }
}

/** Every object in `rows` carries exactly `fields` (plus any `optional` ones). */
export function assertFields(row, fields, label, optional = []) {
  const unknown = Object.keys(row).filter((key) => !fields.includes(key) && !optional.includes(key))
  const missing = fields.filter((key) => !(key in row))
  if (unknown.length || missing.length) throw new Error(`${label}: unknown=${unknown.join(',')} missing=${missing.join(',')}`)
}

/** Load a fixture and its manifest, check the case inventory, and validate the mutation list. */
export function loadFixturePair(fixturePath, manifestPath, families = { cases: 'requiredCaseNames' }) {
  const fixture = loadStrictYaml(fixturePath)
  const manifest = loadStrictYaml(manifestPath)
  for (const [family, requiredKey] of Object.entries(families)) {
    if (!Array.isArray(fixture[family])) throw new Error(`${fixturePath}: ${family} must be a list`)
    assertExactNames(fixture[family].map((row) => row.name), manifest[requiredKey], `${fixturePath} ${family}`)
  }
  const mutations = manifest.mutations ?? []
  if (!Array.isArray(mutations)) throw new Error(`${manifestPath}: mutations must be a list`)
  if (mutations.length > 0) {
    assertExactNames(mutations.map((row) => row.name), manifest.requiredMutationNames, `${manifestPath} mutations`)
    for (const mutation of mutations) {
      assertFields(mutation, ['name', 'file', 'find', 'replace', 'expectedDiagnostic'], `${manifestPath} mutation ${mutation.name}`)
      for (const key of ['name', 'file', 'find', 'expectedDiagnostic']) {
        if (typeof mutation[key] !== 'string' || mutation[key].length === 0) throw new Error(`${manifestPath} mutation ${mutation.name}: ${key} must be a non-empty string`)
      }
    }
  }
  return { fixture, manifest }
}

function mutationPlugin() {
  const raw = process.env.FAIRTRADE_PARTS_MUTATION
  const mutation = raw ? JSON.parse(raw) : null
  return {
    name: 'fairtrade-parts-mutation',
    enforce: 'pre',
    transform(code, id) {
      if (!mutation || !id.split('?')[0].endsWith(`/${mutation.file}`)) return null
      const count = code.split(mutation.find).length - 1
      if (count !== 1) throw new Error(`${mutation.name}: the mutation anchor must occur exactly once in ${mutation.file}, found ${count}`)
      return { code: code.replace(mutation.find, mutation.replace), map: null }
    },
  }
}

/**
 * Start vite in middleware mode over the repo, install a jsdom window as the globals React needs,
 * and hand the gate `load(path)` and `mount(element)`. Everything is torn down in finally.
 * `plugins` adds vite transforms that run after the mutation, such as a call counter a gate places
 * on a production function it must prove is not called.
 * @param {{ url?: string, plugins?: import('vite').Plugin[] }} [options]
 */
export async function withMountedSource(run, { url = 'https://fairtrade.invalid/', plugins = [] } = {}) {
  // Fixture validation and mutation orchestration do not need a DOM or a Vite server.
  // Load the mounted-only dependencies in the isolated process that actually mounts.
  const [{ default: React, act }, { JSDOM }, { default: react }, { createServer }] = await Promise.all([
    import('react'), import('jsdom'), import('@vitejs/plugin-react'), import('vite'),
  ])
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url, pretendToBeVisual: true })
  dom.window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {}
  dom.window.HTMLElement.prototype.scrollTo = function scrollTo() {}
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node,
    Event: dom.window.Event, KeyboardEvent: dom.window.KeyboardEvent, MouseEvent: dom.window.MouseEvent,
    MutationObserver: dom.window.MutationObserver, getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: (callback) => setTimeout(() => callback(Date.now()), 0),
    cancelAnimationFrame: (handle) => clearTimeout(handle),
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  }
  const previous = new Map()
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  // react-dom reads the DOM's capabilities (input events and the like) when it first loads, so it
  // loads only after the jsdom globals exist; loaded earlier it falls back to legacy event paths.
  const { createRoot } = await import('react-dom/client')
  // This harness only uses ssrLoadModule. Scanning index.html and prebundling the
  // client application wastes memory and can race separate mutation processes.
  const server = await createServer({ cacheDir: FAIRTRADE_VITE_CACHE_DIR, appType: 'custom', configFile: false, logLevel: 'silent', plugins: [mutationPlugin(), ...plugins, react()], root: ROOT, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true } })
  const roots = []
  try {
    const load = (path) => server.ssrLoadModule(path)
    const mount = async (element) => {
      const container = dom.window.document.createElement('div')
      dom.window.document.body.appendChild(container)
      const root = createRoot(container)
      roots.push({ root, container })
      await act(async () => { root.render(element); await Promise.resolve() })
      return {
        container,
        document: dom.window.document,
        async act(step) { await act(async () => { await step(); await Promise.resolve() }) },
        async settle(ms = 5) { await act(async () => { await new Promise((done) => setTimeout(done, ms)) }) },
        async rerender(next) { await act(async () => { root.render(next); await Promise.resolve() }) },
        async unmount() {
          await act(async () => root.unmount())
          container.remove()
          const index = roots.findIndex((entry) => entry.root === root)
          if (index >= 0) roots.splice(index, 1)
        },
      }
    }
    return await run({ load, mount, window: dom.window, React })
  } finally {
    for (const { root, container } of roots.splice(0)) {
      await act(async () => root.unmount())
      container.remove()
    }
    await server.close()
    dom.window.close()
    for (const [key, descriptor] of previous) {
      if (descriptor === undefined) delete globalThis[key]
      else Object.defineProperty(globalThis, key, descriptor)
    }
  }
}

/** Dispatch a click the way React hears it. */
export function click(window, element) {
  element.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
}

/**
 * A view of the session by its name: its tab in the bottom bar, or its row behind `more`, which this
 * opens. A row carries its count in its words, a tab in `.cnt`; `viewCount` reads either.
 */
export async function findView(window, { container, act }, name) {
  const named = (node) => { const said = node.textContent.replace(/\s+/g, ' ').trim(); return said === name || said.startsWith(`${name} `) }
  const tab = [...container.querySelectorAll('.txn-foot-tabs [role="tab"]')].find(named)
  if (tab) return tab
  const more = container.querySelector('.txn-foot-more button[aria-haspopup="menu"]')
  if (!more) return undefined
  if (more.getAttribute('aria-expanded') !== 'true') await act(() => click(window, more))
  return [...container.querySelectorAll('.txn-foot-more [role="menuitem"]')].find(named)
}

/** The number a view says beside its name, or null when it says none. */
export const viewCount = (node, name) => node.textContent.replace(/\s+/g, ' ').trim().slice(name.length).trim() || null

/** Open a view by its name, wherever the bar keeps it. */
export async function openView(window, view, name) {
  const node = await findView(window, view, name)
  if (!node) throw new Error(`the bar has no ${name}, and neither has the menu beside it`)
  await view.act(() => click(window, node))
}

/** How many turns the viewer says there are: in the bar when only some are shown, else on the facts line. */
export function saidTurns(container) {
  const words = (node) => node.textContent.replace(/\s+/g, ' ').trim()
  const inBar = container.querySelector('.txn-trace-count')
  if (inBar && words(inBar)) return words(inBar)
  return [...container.querySelectorAll('.txn-facts .txn-fact')].map(words).find((said) => /\bturns?\b/.test(said)) ?? ''
}

/** Dispatch a keydown the way React hears it; returns whether a handler prevented the default. */
export function keydown(window, element, key, init = {}) {
  const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  element.dispatchEvent(event)
  return event.defaultPrevented
}

/** Collect named failures and report them with the gate's context, or print the pass line. */
export function createReport(gate) {
  const failures = []
  let checks = 0
  let diagnostic = ''
  try {
    const mutation = JSON.parse(process.env.FAIRTRADE_PARTS_MUTATION || 'null')
    if (typeof mutation?.expectedDiagnostic === 'string') diagnostic = mutation.expectedDiagnostic
  } catch {
    // Invalid mutations retain the normal reporting path; the Vite plugin
    // still reports malformed input when a mounted gate actually loads it.
  }
  function failIfAny() {
    if (failures.length > 0) {
      console.error(`${gate} failed:\n- ${failures.join('\n- ')}`)
      process.exit(1)
    }
  }
  return {
    // Mutation exit skips teardown safely: the Vite transform is in-memory and
    // the process is ending. The contract test lives in scripts/run-test-lib.test.mjs
    // so the gate inventory does not move.
    check(passed, message) {
      checks += 1
      if (!passed) {
        const text = String(message)
        failures.push(text)
        if (diagnostic && text.includes(diagnostic)) failIfAny()
      }
    },
    failIfAny,
    finish(summary) {
      failIfAny()
      console.log(`${gate}: ${checks} checks passed; ${summary}`)
    },
  }
}
