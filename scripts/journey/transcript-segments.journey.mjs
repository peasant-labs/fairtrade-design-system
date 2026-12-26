import { test, expect } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { AssetKind, assertServedBuild } from './served-build.mjs'

/* The segmented transcript journey. It drives the built app (vite preview on dist)
   in both themes and proves the reader-visible contract:
     • one faded dotted boundary per unloaded edge, each with exactly one load-more;
     • every boundary names conversation turns against the session total, none names a
       turn past the total the header states, and the timeline slider states that total;
     • a jump into an unloaded middle segment renders only after its covering run is
       in hand, with a boundary before and after;
     • the mounted turn cards never exceed the loaded segments' turns;
     • the timeline draws one span per segment, hollow where a segment is not loaded;
     • the served build is this worktree's dist, not a stale artifact.

   Run: pnpm build && pnpm journey:ci (or target this file directly).
   JOURNEY_SCREENSHOT=on and SEGMENT_CAPTURE_DIR give the both-theme captures. */
const ROOT = new URL('../..', import.meta.url).pathname
const origin = `http://localhost:${process.env.JOURNEY_APP_PORT || '5180'}`
const captureDir = process.env.SEGMENT_CAPTURE_DIR || join(ROOT, 'scripts/journey/.artifacts/transcript-segments')

async function provenance(page, theme) {
  const assets = await assertServedBuild(page, { markers: { [AssetKind.Stylesheet]: ['txn-segboundary'] } })
  return { theme, assets, head: process.env.CAPTURE_HEAD ?? null }
}

/* The position copy a reader is shown, checked before every capture. Each caption is a
   range against the total (or the no-turn copy), and the comparison parses the header
   total the upper bound of every named range, and the total each range is stated against,
   which must equal the header total: a string match alone is not enough. */
const RANGE = /^turns? \d[\d,]*(?:–\d[\d,]*)? of \d[\d,]*$/
const NO_TURNS = /^no conversation turns, \d[\d,]* segments?, \d[\d.]* (?:bytes|KiB|MiB|GiB)$/
const integer = (digits) => Number(digits.replaceAll(',', ''))
async function expectPositions(page, label) {
  const root = page.locator('#inuse')
  /* the timeline counts loaded visible turns, then states the session total it reads against */
  const valueText = await root.locator('.txn-trace .txn-minimap').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-valuetext') ?? ''))
  /* the bar states the total until the timeline takes its place; read it at the top, then go back */
  const stream = root.locator('.txn-stream'), stated = root.locator('.txn-trace-count, .txn-facts .txn-fact').filter({ hasText: /\d turns?$/ }).first()
  const at = await stated.count() ? null : await stream.evaluate((node) => { const top = node.scrollTop; node.scrollTop = 0; return top })
  const header = (await stated.innerText()).trim()
  if (at !== null) await stream.evaluate((node, top) => { node.scrollTop = top }, at)
  const headerMatch = /(\d[\d,]*) turns?$/.exec(header)
  expect(headerMatch, `${label}: the header ${JSON.stringify(header)} states a total`).not.toBeNull()
  const total = integer(headerMatch[1])
  const captions = (await root.locator('.txn-segboundary-caption').allInnerTexts()).map((caption) => caption.trim())
  for (const caption of captions) {
    expect(RANGE.test(caption) || NO_TURNS.test(caption), `${label}: boundary caption ${JSON.stringify(caption)} names conversation turns`).toBe(true)
  }
  for (const text of valueText) {
    const stated = /, (\d[\d,]*) (?:conversation )?turns? in all$/.exec(text)
    if (stated) expect(integer(stated[1]), `${label}: the timeline ${JSON.stringify(text)} states a total other than the header total ${total}`).toBe(total)
  }
  const labels = await root.locator('.txn-segboundary-load').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label') ?? ''))
  const copies = [...captions, ...labels]
  for (const copy of copies) {
    for (const match of copy.matchAll(/\bturns? (\d[\d,]*)(?:–(\d[\d,]*))?/g)) {
      const upper = integer(match[2] ?? match[1])
      expect(upper, `${label}: ${JSON.stringify(copy)} names a turn past the header total ${total}`).toBeLessThanOrEqual(total)
    }
    for (const match of copy.matchAll(/\bturns? \d[\d,]*(?:–\d[\d,]*)? of (\d[\d,]*)/g)) {
      expect(integer(match[1]), `${label}: ${JSON.stringify(copy)} states a total other than the header total ${total}`).toBe(total)
    }
  }
  return { header, captions, valueText }
}

async function captureCopy(page, theme, name) {
  await expectPositions(page, `${name} ${theme}`)
  const root = page.locator('#inuse')
  const visibleText = async (selector) => {
    const nodes = root.locator(selector)
    const result = []
    for (let i = 0; i < await nodes.count(); i += 1) {
      const node = nodes.nth(i)
      if (await node.isVisible() && await node.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const clip = element.closest('.txn-stream')?.getBoundingClientRect()
        return box.bottom > Math.max(0, clip?.top ?? 0) && box.top < Math.min(innerHeight, clip?.bottom ?? innerHeight) && box.right > 0 && box.left < innerWidth
      })) result.push((await node.innerText()).trim())
    }
    return result
  }
  mkdirSync(captureDir, { recursive: true })
  await root.screenshot({ path: join(captureDir, `${name}-${theme}.png`) })
  console.log(JSON.stringify({ capture: name, theme, header: await visibleText('.txn-trace-count'), boundary: await visibleText('.txn-segboundary-caption'), phase: await visibleText('.txn-phase .rng'), held: await visibleText('.txn-held-window') }))
}

for (const anchor of [60]) {
  test(`segments jump window ${anchor}`, async ({ page }, info) => {
    const theme = info.project.name
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${origin}/?app=transcript&transcript=segments&turn=${anchor}&fb=off&theme=${theme}#inuse`, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    expect(await page.locator('html').getAttribute('data-theme') || 'dark').toBe(theme)

    const evidence = await provenance(page, theme)
    const stream = page.locator('#inuse .txn-stream')
    await expect(stream).toHaveAttribute('data-segment-mode', 'true')

    /* the window's covering run renders, and nothing else does */
    const cards = page.locator('#inuse .txn-turn')
    await expect(cards.first()).toBeVisible()
    const mounted = await cards.count()
    const bound = Number(await stream.getAttribute('data-mounted-turn-bound'))
    expect(bound).toBeGreaterThan(0)
    expect(mounted, 'mounted cards stay within the loaded segments').toBeLessThanOrEqual(bound)

    /* a boundary before and after the window, one control each */
    const boundaries = page.locator('#inuse [data-segment-boundary]')
    await expect(boundaries).toHaveCount(2)
    for (const side of ['older', 'newer']) {
      const boundary = page.locator(`#inuse [data-segment-boundary="${side}"]`)
      await expect(boundary).toHaveCount(1)
      await expect(boundary.locator('button.txn-segboundary-load')).toHaveCount(1)
      await expect(boundary.locator('.txn-segboundary-caption')).toHaveText(RANGE)
      const dot = await boundary.locator('.txn-segboundary-rule').evaluate((node) => {
        const style = getComputedStyle(node)
        return { style: style.borderLeftStyle, width: style.borderLeftWidth, color: style.borderLeftColor }
      })
      expect(dot.style).toBe('dotted')
      expect(parseFloat(dot.width)).toBeGreaterThan(0)
      expect(dot.color).not.toBe('rgba(0, 0, 0, 0)')
    }

    /* the timeline draws one span per segment; the transcript has thirteen, and the ones
       outside the window are hollow */
    await stream.evaluate((node) => { node.scrollTop = node.scrollHeight })
    await expect(page.locator('#inuse .txn-trace .txn-minimap')).toHaveCount(1)
    await expect(page.locator('#inuse .txn-trace .txn-minimap-track > .txn-minimap-span:not(.txn-minimap-gap-run), #inuse .txn-trace .txn-minimap-gap')).toHaveCount(13)
    expect(await page.locator('#inuse .txn-trace .txn-minimap-gap').count()).toBeGreaterThan(0)
    const positions = await expectPositions(page, `segments jump ${anchor} ${theme}`)
    expect(positions.valueText).toHaveLength(1)
    expect(positions.valueText[0]).toMatch(/^turn .+ of \d+ loaded, \d[\d,]* (?:conversation )?turns? in all$/)

    mkdirSync(captureDir, { recursive: true })
    await captureCopy(page, theme, 'jump')
    await info.attach('transcript-segments-provenance', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' })

    /* loading the older edge walks the region up to the start; each load never grows
       the boundary count, and the older edge disappears once segment 0 is in hand */
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const older = page.locator('#inuse [data-segment-boundary="older"] .txn-segboundary-load')
      if ((await older.count()) === 0) break
      await older.first().click()
      await page.waitForTimeout(120)
    }
    await expect(page.locator('#inuse [data-segment-boundary="older"]')).toHaveCount(0)
    await expect(page.locator('#inuse [data-segment-boundary]')).toHaveCount(1)
    await expectPositions(page, `segments jump ${anchor} ${theme} loaded`)
    await page.locator('#inuse').screenshot({ path: join(captureDir, `jump-${anchor}-${theme}-loaded.png`) })
  })
}

test('large run shows both load-more boundaries', async ({ page }, info) => {
    const theme = info.project.name
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${origin}/?app=transcript&transcript=segments&large=1&fb=off&theme=${theme}#inuse`, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await page.locator('#inuse').scrollIntoViewIfNeeded()
    const evidence = await provenance(page, theme)
    const stream = page.locator('#inuse .txn-stream')
    await expect(stream).toHaveAttribute('data-segment-mode', 'true')
    const older = page.locator('#inuse [data-segment-boundary="older"]')
    const newer = page.locator('#inuse [data-segment-boundary="newer"]')
    await expect(older).toHaveCount(1)
    await expect(newer).toHaveCount(1)
    await expect(older.locator('button.txn-segboundary-load')).toBeInViewport()
    await expect(newer.locator('button.txn-segboundary-load')).toBeInViewport()
    expect(Number(await stream.getAttribute('data-mounted-turn-bound'))).toBeGreaterThan(0)
    /* the middle segment opens first: a short run of large tool calls */
    const cards = await page.locator('#inuse .txn-turn').count()
    expect(cards).toBeLessThanOrEqual(Number(await stream.getAttribute('data-mounted-turn-bound')))
    mkdirSync(captureDir, { recursive: true })
    await expectPositions(page, `large run paging ${theme}`)
    await page.locator('#inuse').screenshot({ path: join(captureDir, `large-run-both-sides-${theme}.png`) })
    await info.attach('large-run-both-sides-provenance', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' })

    await older.locator('button.txn-segboundary-load').click()
    await expect(page.locator('#inuse [data-segment-boundary="older"]')).toHaveCount(0)
    await expect(page.locator('#inuse [data-segment-boundary="newer"]')).toHaveCount(1)
    await page.locator('#inuse [data-segment-boundary="newer"] button.txn-segboundary-load').click()
    await expect(page.locator('#inuse [data-segment-boundary="newer"]')).toHaveCount(0)
})

test('large run jumps to the post-run user turn', async ({ page }, info) => {
  const theme = info.project.name
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${origin}/?app=transcript&transcript=segments&large=1&turn=16&fb=off&theme=${theme}#inuse`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.locator('#inuse').scrollIntoViewIfNeeded()
  const evidence = await provenance(page, theme)
  await expect(page.locator('#inuse #turn-16')).toBeVisible()
  await expect(page.locator('#inuse [data-segment-boundary="older"]')).toHaveCount(1)
  await expect(page.locator('#inuse [data-segment-boundary="newer"]')).toHaveCount(1)
  await expect(page.locator('#inuse [data-segment-boundary="older"] button.txn-segboundary-load')).toHaveCount(1)
  await expect(page.locator('#inuse [data-segment-boundary="newer"] button.txn-segboundary-load')).toHaveCount(1)
  /* bring the newer edge into the same frame as the post-run user turn */
  await page.locator('#inuse .txn-stream').evaluate((node) => { node.scrollTop += 180 })
  await page.waitForTimeout(120)
  mkdirSync(captureDir, { recursive: true })
  await expectPositions(page, `large run jump ${theme}`)
  await page.locator('#inuse').screenshot({ path: join(captureDir, `large-run-after-jump-${theme}.png`) })
  await info.attach('large-run-after-jump-provenance', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' })
})

test('incomplete window names its held range and continuation', async ({ page }, info) => {
  const theme = info.project.name
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${origin}/?app=transcript&transcript=segments&large=1&turn=16&held=1&fb=off&theme=${theme}#inuse`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.locator('#inuse').scrollIntoViewIfNeeded()
  expect(await page.locator('html').getAttribute('data-theme') || 'dark').toBe(theme)
  await provenance(page, theme)
  await expect(page.locator('#inuse .txn-held-window')).toHaveText('these turns are hidden because surrounding turns are not loaded')
  await captureCopy(page, theme, 'held')
  await expect(page.locator('#inuse [data-segment-boundary]')).toHaveCount(2)
  await expect(page.locator('#inuse .txn-action-continuation')).toHaveCount(1)
  await expect(page.locator('#inuse .txn-action-continuation')).toContainText('actions continue from the unloaded turns between')
})

test('phase captions name counts, not indexes', async ({ page }, info) => {
  const theme = info.project.name
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${origin}/?app=transcript&transcript=segments&turn=60&fb=off&theme=${theme}#inuse`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await provenance(page, theme)
  const phase = page.locator('#inuse .txn-phase .rng').first()
  await expect(phase).toHaveText(/^\d[\d,]* turns?(?:, \d[\d,]* error)?$/)
  await phase.scrollIntoViewIfNeeded()
  await captureCopy(page, theme, 'phase')
})

test('segments open at the first segment', async ({ page }, info) => {
  const theme = info.project.name
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${origin}/?app=transcript&transcript=segments&fb=off&theme=${theme}#inuse`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  const stream = page.locator('#inuse .txn-stream')
  await expect(stream).toHaveAttribute('data-segment-mode', 'true')
  await expect(page.locator('#inuse [data-segment-boundary="older"]')).toHaveCount(0)
  await expect(page.locator('#inuse [data-segment-boundary="newer"]')).toHaveCount(1)
  const mounted = await page.locator('#inuse .txn-turn').count()
  expect(mounted).toBeLessThanOrEqual(Number(await stream.getAttribute('data-mounted-turn-bound')))
  mkdirSync(captureDir, { recursive: true })
  const positions = await expectPositions(page, `open ${theme}`)
  expect(positions.header).toMatch(/^\d[\d,]* of \d[\d,]* turns?$/)
  expect(positions.captions).toHaveLength(1)
  expect(positions.captions[0]).toMatch(RANGE)
  await page.locator('#inuse').screenshot({ path: join(captureDir, `open-${theme}.png`) })
})
