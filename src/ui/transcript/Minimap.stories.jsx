import { useState } from 'react'
import { expect, within, fireEvent } from 'storybook/test'
import TranscriptMinimap, { TranscriptMinimapLabels } from './Minimap.jsx'
import { timelineSpans } from './segments.js'
import YAML from 'yaml'
import layoutFixture from '../../../scripts/testdata/minimap-layout.yaml?raw'

/* TranscriptMinimap story (exported as TranscriptMinimap). One focusable slider over the visible
   turns, in turn order: the decorative bars form one filled 6px bar on a three-step shape
   ladder — a user turn fills the 6px bar (teal), an agent turn is a 4px centred band (amber), and
   a system notice is a 2px centred band (ink-4) — with an ink-strong cursor marking the active
   position however narrow the bars get. Wrapped in a bar (the minimap is `flex:1` inside the
   pinned trace header). The play function runs in a real browser, so it reads the computed
   geometry and the token paint, which jsdom cannot. */

const turns = [
  { index: 0, role: 'user', label: '1', toolCalls: [] },
  { index: 1, role: 'assistant', label: '1a', toolCalls: [{ id: 't1' }] },
  { index: 2, role: 'assistant', label: '1b', toolCalls: [] },
  { index: 3, role: 'user', label: '2', toolCalls: [] },
  { index: 4, role: 'assistant', label: '2a', toolCalls: [] },
  { index: 5, role: 'assistant', label: '2b', toolCalls: [] },
  { index: 6, role: 'system', label: '3', toolCalls: [] },
]

function Bar({ active, theme, onJump, sourceBytes = null }) {
  return (
    <div
      data-theme={theme}
      style={{ display: 'flex', alignItems: 'center', width: 480, padding: '6px 12px', background: 'var(--surface-2)', border: 'var(--bd)' }}
    >
      <TranscriptMinimap turns={turns} activeTurn={active} sourceBytes={sourceBytes} onJump={onJump} />
    </div>
  )
}

/* the story drives a controlled active turn, so the keyboard and pointer paths are observable. */
function Controlled({ theme, start = 2, sourceBytes = null }) {
  const [active, setActive] = useState(turns[start].index)
  return <Bar active={active} theme={theme} sourceBytes={sourceBytes} onJump={setActive} />
}

const meta = {
  title: 'in use/transcript/TranscriptMinimap',
  component: TranscriptMinimap,
  tags: ['autodocs'],
}
export default meta

/* the play function is shared by both theme stories, so the geometry and the token paint are
   asserted in both. */
async function play({ canvasElement }) {
  const canvas = within(canvasElement)
  const slider = canvas.getByRole('slider', { name: TranscriptMinimapLabels.Timeline })
  // the set-position state: one control, the active position, the total.
  expect(slider).toHaveAttribute('aria-valuemin', '0')
  expect(slider).toHaveAttribute('aria-valuemax', String(turns.length - 1))
  expect(slider).toHaveAttribute('aria-valuenow', '2')
  expect(slider).toHaveAttribute('aria-valuetext', `turn 3 of ${turns.length}`)
  // the bars are decorative: no per-turn focusable control inside the slider.
  expect(within(slider).queryAllByRole('button')).toHaveLength(0)
  expect(slider.querySelectorAll('.txn-minimap-seg')).toHaveLength(turns.length)
  for (const kind of ['user', 'agent', 'tool']) {
    expect(slider.querySelectorAll('.txn-minimap-' + kind).length).toBeGreaterThan(0)
  }
  // the bar is one filled 6px track, and a kind is read by a three-step shape ladder as well as by
  // hue: a user turn fills the bar, an agent turn is a 4px centred band, a tool turn is the
  // shortest 2px centred band. This is the layer where geometry exists, so the shape cue is
  // asserted here rather than in jsdom.
  const track = slider.querySelector('.txn-minimap-track')
  const trackHeight = parseFloat(getComputedStyle(track).height)
  expect(trackHeight).toBe(6)
  const segment = (kind) => slider.querySelector('.txn-minimap-' + kind)
  const height = (kind) => parseFloat(getComputedStyle(segment(kind)).height)
  expect(height('user')).toBe(trackHeight)
  expect(height('agent')).toBe(4)
  expect(height('tool')).toBe(2)
  // the ladder is strictly descending, so user and agent are never told apart by hue alone.
  expect(height('user')).toBeGreaterThan(height('agent'))
  expect(height('agent')).toBeGreaterThan(height('tool'))
  // every step of the ladder is a visible bar, never a collapsed or clipped tick.
  for (const kind of ['user', 'agent', 'tool']) {
    expect(height(kind), `the ${kind} turn must render a visible bar`).toBeGreaterThan(0)
  }
  // the position cursor is a painted ink-strong line that stands taller than the bar, so it reads
  // against both the teal and the amber fills in either theme. The probe sits in the same themed
  // subtree as the slider, so it resolves the same token value.
  const cursor = getComputedStyle(slider.querySelector('.txn-minimap-cursor'))
  const probe = canvasElement.ownerDocument.createElement('span')
  probe.style.background = 'var(--ink-strong)'
  slider.parentElement.appendChild(probe)
  const inkStrong = getComputedStyle(probe).backgroundColor
  probe.remove()
  expect(cursor.backgroundColor).toBe(inkStrong)
  expect(cursor.backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
  // a 1px ground halo, so the cursor's adjacent colour is the bar's surface where it crosses the
  // teal and amber fills (both themes).
  expect(cursor.boxShadow).not.toBe('none')
  expect(parseFloat(cursor.height)).toBeGreaterThan(trackHeight)
  // keyboard seek: one turn per arrow, Home/End to the ends.
  await fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider).toHaveAttribute('aria-valuenow', '3')
  expect(slider).toHaveAttribute('aria-valuetext', `turn 4 of ${turns.length}`)
  await fireEvent.keyDown(slider, { key: 'End' })
  expect(slider).toHaveAttribute('aria-valuenow', String(turns.length - 1))
  await fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider).toHaveAttribute('aria-valuenow', '0')
  // pointer seek: the middle of the track selects the middle turn.
  const rect = slider.getBoundingClientRect()
  await fireEvent.pointerDown(slider, { clientX: rect.left + rect.width / 2 })
  expect(slider).toHaveAttribute('aria-valuenow', String(Math.round((turns.length - 1) / 2)))
}

export const Default = { render: () => <Controlled />, play }

export const LightTheme = { render: () => <Controlled theme="light" />, play }

async function hollowPlay({ canvasElement }) {
  const canvas = within(canvasElement)
  const slider = canvas.getByRole('slider', { name: TranscriptMinimapLabels.Timeline })
  expect(slider).toHaveAttribute('aria-valuetext', `turn 3 of ${turns.length}, 50% of source loaded`)
  const track = slider.querySelector('.txn-minimap-track')
  const loaded = slider.querySelector('.txn-minimap-span-loaded')
  const tail = slider.querySelector('.txn-minimap-tail')
  expect(loaded).not.toBeNull()
  expect(tail).not.toBeNull()
  const trackWidth = track.getBoundingClientRect().width
  const loadedWidth = loaded.getBoundingClientRect().width
  expect(Math.abs(loadedWidth - trackWidth * 0.5)).toBeLessThanOrEqual(2)
  // the hollow tail is a square solid outline in the hollow ink (--txn-minimap-hollow-ink), drawn
  // inside the box, over a hatch. The probe sits inside the tail so it resolves the same ink.
  const tailStyle = getComputedStyle(tail)
  const probe = canvasElement.ownerDocument.createElement('span')
  probe.style.outlineColor = 'var(--txn-minimap-hollow-ink)'
  tail.appendChild(probe)
  const ruleColour = getComputedStyle(probe).outlineColor
  probe.remove()
  expect(tailStyle.borderTopWidth).toBe('0px')
  expect(tailStyle.outlineStyle).toBe('solid')
  expect(tailStyle.backgroundImage).toMatch(/^repeating-linear-gradient\(-45deg,/)
  expect(tailStyle.outlineColor).toBe(ruleColour)
  expect(parseFloat(tailStyle.outlineOffset)).toBeLessThan(0)
  expect(tailStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(tailStyle.borderTopLeftRadius).toBe('0px')
  // seeking at the loaded boundary (50%) lands on the last loaded turn; seeking into the hollow
  // tail (85%) clamps to the last loaded turn and never moves the cursor into the hollow area.
  const rect = slider.getBoundingClientRect()
  await fireEvent.pointerDown(slider, { clientX: rect.left + rect.width * 0.5 })
  expect(slider).toHaveAttribute('aria-valuenow', String(turns.length - 1))
  expect(slider.querySelector('.txn-minimap-cursor').style.left).toBe('50%')
  await fireEvent.pointerDown(slider, { clientX: rect.left + rect.width * 0.85 })
  expect(slider).toHaveAttribute('aria-valuenow', String(turns.length - 1))
  expect(slider.querySelector('.txn-minimap-cursor').style.left).toBe('50%')
  await fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider).toHaveAttribute('aria-valuenow', '0')
  expect(slider.querySelector('.txn-minimap-cursor').style.left).toBe('0%')
}

export const HollowTail = {
  render: () => <Controlled sourceBytes={{ loaded: 512, total: 1024 }} />,
  play: hollowPlay,
}

export const HollowTailLight = {
  render: () => <Controlled theme="light" sourceBytes={{ loaded: 512, total: 1024 }} />,
  play: hollowPlay,
}

/* SegmentGaps: a segmented transcript with segments the reader has not got on screen. Each one is
   a hollow span between the loaded spans, sized by its share of the directory. The play function
   runs in a real browser, so it proves the real layout: the spans fill the track exactly (the
   width sum is within 1px of the WHOLE track, not per span), the loaded spans draw their own
   share (same whole-track tolerance), nothing overflows, a run of gaps is one solid outline
   drawn inside its box, and the outline paints the hollow ink. The 500-segment arguments are the
   long-directory cases: 3 loaded, and every 5th segment loaded (many narrow loaded spans, each
   after a gap). */
function segmentArgs(total, loaded) {
  const refs = Array.from({ length: total }, (_, index) => ({ index, firstTurn: index * 4, lastTurn: index * 4 + 3, byteLength: 1024 }))
  const rendered = new Set(loaded)
  const segmentTurns = [...rendered].sort((a, b) => a - b).flatMap((segment) => [0, 1, 2, 3].map((offset) => ({
    index: segment * 4 + offset,
    role: offset === 0 ? 'user' : 'assistant',
    label: String(segment * 4 + offset + 1),
    segmentIndex: segment,
    toolCalls: [],
  })))
  return { directory: { complete: true, totalSegments: total, totalTurns: total * 4, segments: refs }, rendered, segmentTurns }
}

function GapsBar({ theme, total, loaded }) {
  const { directory, rendered, segmentTurns } = segmentArgs(total, loaded)
  const [active, setActive] = useState(segmentTurns[0].index)
  const [pressed, setPressed] = useState(null)
  return (
    <div
      data-theme={theme}
      data-pressed-segment={pressed ?? ''}
      style={{ display: 'flex', alignItems: 'center', width: 480, padding: '6px 12px', background: 'var(--surface-2)', border: 'var(--bd)' }}
    >
      <TranscriptMinimap
        turns={segmentTurns}
        activeTurn={active}
        spans={timelineSpans(directory, rendered, null)}
        totalTurns={directory.totalTurns}
        onJump={setActive}
        onSeekSegment={setPressed}
      />
    </div>
  )
}

async function gapsPlay({ canvasElement }) {
  const canvas = within(canvasElement)
  const slider = canvas.getByRole('slider', { name: TranscriptMinimapLabels.Timeline })
  const track = slider.querySelector('.txn-minimap-track')
  const spans = [...track.children]
  const gaps = [...track.querySelectorAll('.txn-minimap-gap')]
  expect(gaps.length).toBeGreaterThan(0)
  expect(slider.getAttribute('aria-valuetext')).toMatch(/^turn 1 of \d+ loaded, [\d,]+ turns in all$/)
  // nothing overflows the track, and the spans fill it exactly: 1px tolerance for the whole track.
  expect(track.scrollWidth).toBeLessThanOrEqual(track.clientWidth)
  const trackWidth = track.getBoundingClientRect().width
  const sum = spans.reduce((total, span) => total + span.getBoundingClientRect().width, 0)
  expect(Math.abs(sum - trackWidth), `span widths sum to ${sum}px on a ${trackWidth}px track`).toBeLessThanOrEqual(1)
  // the loaded spans keep their own share: flexbox would hide a separator that takes layout width
  // by shrinking the gaps, so the total alone cannot see it. Same whole-track 1px tolerance.
  const loadedSpans = spans.filter((span) => !span.classList.contains('txn-minimap-hollow'))
  const loadedWidth = loadedSpans.reduce((total, span) => total + span.getBoundingClientRect().width, 0)
  const loadedShare = loadedSpans.reduce((total, span) => total + Number(span.style.flexGrow), 0) * trackWidth
  expect(Math.abs(loadedWidth - loadedShare), `loaded spans draw ${loadedWidth}px for a ${loadedShare}px share`).toBeLessThanOrEqual(1)
  // a run of gaps is one solid outline in the hollow ink, inside its box, over a hatch in the same
  // colour on a transparent ground, with no border.
  const probe = canvasElement.ownerDocument.createElement('span')
  probe.style.outlineColor = 'var(--txn-minimap-hollow-ink)'
  gaps[0].closest('.txn-minimap-gap-run').appendChild(probe)
  const ruleColour = getComputedStyle(probe).outlineColor
  probe.remove()
  const run = gaps[0].closest('.txn-minimap-gap-run')
  expect(run).not.toBeNull()
  const runStyle = getComputedStyle(run)
  expect(runStyle.borderLeftWidth).toBe('0px')
  expect(runStyle.borderTopWidth).toBe('0px')
  expect(runStyle.outlineStyle).toBe('solid')
  expect(runStyle.backgroundImage).toMatch(/^repeating-linear-gradient\(-45deg,/)
  expect(runStyle.backgroundImage).toContain(ruleColour)
  expect(runStyle.outlineColor).toBe(ruleColour)
  expect(parseFloat(runStyle.outlineOffset)).toBeLessThan(0)
  expect(runStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(runStyle.borderTopLeftRadius).toBe('0px')
  expect(getComputedStyle(gaps[0]).outlineStyle).toBe('none')
  // a press on a gap asks for that segment and never moves the cursor.
  const before = slider.getAttribute('aria-valuenow')
  const box = gaps[0].getBoundingClientRect()
  await fireEvent.pointerDown(slider, { clientX: box.left + box.width / 2 })
  expect(canvasElement.querySelector('[data-pressed-segment]').getAttribute('data-pressed-segment')).toBe(gaps[0].getAttribute('data-segment-index'))
  expect(slider.getAttribute('aria-valuenow')).toBe(before)
}

export const SegmentGaps = { render: () => <GapsBar total={3} loaded={[0, 2]} />, play: gapsPlay }
export const SegmentGapsLight = { render: () => <GapsBar theme="light" total={3} loaded={[0, 2]} />, play: gapsPlay }
export const SegmentGapsFiveHundred = { render: () => <GapsBar total={500} loaded={[0, 250, 499]} />, play: gapsPlay }
export const SegmentGapsFiveHundredLight = { render: () => <GapsBar theme="light" total={500} loaded={[0, 250, 499]} />, play: gapsPlay }
const everyFifth = Array.from({ length: 100 }, (_, i) => i * 5)
export const SegmentGapsAlternating = { render: () => <GapsBar total={500} loaded={everyFifth} />, play: gapsPlay }
export const SegmentGapsAlternatingLight = { render: () => <GapsBar theme="light" total={500} loaded={everyFifth} />, play: gapsPlay }

/* NarrowBars: one loaded span with many bars in a narrow track. The rows come from the
   minimap-layout fixture by name, so a deleted row fails here instead of passing silently; the
   journey of the same name measures the real layout in both themes. Args: `row` names the
   fixture row. */
const LAYOUT_FIXTURE_PATH = 'scripts/testdata/minimap-layout.yaml'
const layoutRows = YAML.parse(layoutFixture).bars
function layoutRow(name) {
  const row = layoutRows.find((candidate) => candidate.name === name)
  if (!row) throw new Error(`Minimap.stories NarrowBars: no row ${JSON.stringify(name)} in ${LAYOUT_FIXTURE_PATH}; add it or pick one of ${layoutRows.map((r) => r.name).join(', ')}`)
  return row
}
function NarrowBar({ theme, row }) {
  const { width, bars } = layoutRow(row)
  const barTurns = Array.from({ length: bars }, (_, index) => ({
    index,
    role: ['user', 'assistant', 'system'][index % 3],
    label: String(index + 1),
    toolCalls: [],
  }))
  const [active, setActive] = useState(0)
  return (
    <div data-theme={theme} style={{ display: 'flex', alignItems: 'center', width, padding: 0, background: 'var(--surface)' }}>
      <TranscriptMinimap turns={barTurns} activeTurn={active} onJump={setActive} />
    </div>
  )
}
export const NarrowBars = { args: { row: 'bars-visible-160' }, render: (args) => <NarrowBar row={args.row} /> }
export const NarrowBarsLight = { args: { row: 'bars-visible-160' }, render: (args) => <NarrowBar theme="light" row={args.row} /> }
