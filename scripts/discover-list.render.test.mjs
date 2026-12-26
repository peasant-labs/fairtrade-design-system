#!/usr/bin/env node
/* Mounted-source gate for the public transcript list (DiscoverList). It mounts the REAL component in
   jsdom behind a host that holds the filters, does what a reader does, and checks what the host was
   asked for, where links went, and what the page says.

   Cases: scripts/testdata/discover-list.yaml (+ .manifest.yaml).
   Mutations: node scripts/parts-mutations.mjs scripts/discover-list.render.test.mjs scripts/testdata/discover-list.manifest.yaml */
import { createReport, loadFixturePair, withMountedSource } from './mounted-parts.mjs'

const FIXTURE = 'scripts/testdata/discover-list.yaml'
const MANIFEST = 'scripts/testdata/discover-list.manifest.yaml'
const { fixture } = loadFixturePair(FIXTURE, MANIFEST, { cases: 'requiredCaseNames', orders: 'requiredOrderNames' })
/* longer than the field waits, and shorter than any step may take on a slow machine */
const AFTER_SEARCH_MS = 400
const BETWEEN_KEYS_MS = 20
const report = createReport('discover list')

await withMountedSource(async ({ load, mount, React, window }) => {
  const { DiscoverList, DEFAULT_DISCOVER_FILTERS, parseDiscoverOrder } = await load('/src/ui/commons/index.js')

  for (const row of fixture.orders) {
    report.check(parseDiscoverOrder(row.raw)?.wire === row.wire, `${row.name}: "${row.raw}" must read as "${row.wire}"`)
  }

  // jsdom has no other page to go to; a click nothing handled ends here
  window.document.body.addEventListener('click', (event) => event.preventDefault())

  /** The fixture's filters over the defaults. */
  const filtersFrom = ({ order, ...rest } = {}) => ({ ...DEFAULT_DISCOVER_FILTERS, ...rest, ...(order ? { order: parseDiscoverOrder(order) } : {}) })
  const plain = (filters) => JSON.stringify({ ...filters, order: filters.order.wire })

  /** The text a screen reader gets. */
  const heard = (node) => {
    const copy = node.cloneNode(true)
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
    return copy.textContent
  }

  for (const row of fixture.cases) {
    const asked = [], went = []
    let hostFilters
    const Host = () => {
      const [filters, setFilters] = React.useState(() => filtersFrom(row.filters))
      hostFilters = (part) => setFilters((now) => ({ ...now, ...part }))
      return React.createElement(DiscoverList, {
        transcripts: row.rows ?? fixture.rows,
        total: row.total ?? 1543,
        pageSize: 25,
        filters,
        onFiltersChange: (next) => { asked.push(plain(next)); setFilters(next) },
        ...(row.bare ? {} : { harnesses: fixture.harnesses, topics: fixture.topics }),
        transcriptHref: ({ id }) => `/transcripts/${id}`,
        publisherHref: ({ publisher, profile }) => (profile ? `/users/${publisher}` : null),
        onNavigate: (href) => went.push(href),
      })
    }
    const page = await mount(React.createElement(Host))
    const { container } = page
    const field = container.querySelector('input[type="search"]')
    const named = (selector, name) => [...container.querySelectorAll(selector)].find((node) => (node.getAttribute('aria-label') ?? heard(node)).trim() === name)
    const must = (node, what) => { if (!node) throw new Error(`${row.name}: ${what} is not on the page: ${container.textContent}`); return node }
    const press = (node, init = {}) => page.act(() => { node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })) })

    for (const step of row.steps ?? []) {
      if ('type' in step) {
        await page.act(() => {
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(field, step.type)
          field.dispatchEvent(new window.Event('input', { bubbles: true }))
        })
        await page.settle(BETWEEN_KEYS_MS)
      } else if (step.wait) await page.settle(AFTER_SEARCH_MS)
      else if (step.host) await page.act(() => hostFilters(step.host))
      else if (step.menu) await press(must(named('button', step.menu), `the button "${step.menu}"`))
      else if (step.press) await press(must(named('button', step.press), `the button "${step.press}"`))
      else if (step.click) await press(must(named('a', step.click), `the link "${step.click}"`), { metaKey: step.meta === true })
      else if (step.choose) {
        const label = [...container.querySelectorAll('.vmenu label')].find((node) => node.querySelector('.libt-pick-label')?.textContent.toLowerCase() === step.choose.toLowerCase())
        await press(must(label, `the choice "${step.choose}"`).querySelector('input'))
      } else throw new Error(`${row.name}: unknown step ${JSON.stringify(step)}`)
    }

    const said = container.textContent
    for (const text of row.shows ?? []) report.check(said.includes(text), `${row.name}: must say "${text}"`)
    for (const text of row.absent ?? []) report.check(!said.includes(text), `${row.name}: must not say "${text}"`)
    if (row.links) report.check(JSON.stringify([...container.querySelectorAll('a')].map((node) => node.getAttribute('href'))) === JSON.stringify(row.links), `${row.name}: the links differ`)
    if (row.columns) report.check([...container.querySelectorAll('thead th')].map((node) => node.textContent.trim()).join() === row.columns.join(), `${row.name}: columns`)
    if ('field' in row) report.check(field.value === row.field, `${row.name}: the field reads "${field.value}"`)
    if (row.button) report.check(!!named('button', row.button), `${row.name}: no button says "${row.button}"`)
    if (row.asked) {
      const expected = row.asked.map((part) => plain(filtersFrom(part)))
      report.check(asked.join('\n') === expected.join('\n'), `${row.name}: asked for\n${asked.join('\n')}\nexpected\n${expected.join('\n')}`)
    }
    report.check(went.join() === (row.went ?? []).join(), `${row.name}: went to ${went.join() || 'nowhere'}`)
    await page.unmount()
  }
})
report.finish(`${fixture.cases.length} journeys through the list`)
