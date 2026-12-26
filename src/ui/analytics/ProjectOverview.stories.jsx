/* Stories + interaction tests for the analytics dashboard. The play()
   functions port the surface's DOM interaction suite (the visible-section
   toggle and the weekly active|new metric toggle) so `sbsmoke` exercises them
   headlessly on every build — the section chips and the per-card series
   toggle are the dashboard's two stateful controls. */

import { expect, userEvent, waitFor, within } from 'storybook/test'
import { frame } from '../story-frame.jsx'
import { ProjectOverview } from './index.js'
import { SAMPLE_SESSIONS, SCALE_SESSIONS } from './fixtures.js'

export default {
  title: 'analytics/ProjectOverview',
  component: ProjectOverview,
  decorators: frame('full'),
}

const PAYLOAD = { sessions: SAMPLE_SESSIONS }

export const Overview = {
  args: {
    payload: PAYLOAD,
    title: 'project overview',
    contributorLimit: 10,
  },
}

export const TokensFromSomeSessions = {
  args: { payload: { sessions: SAMPLE_SESSIONS.map((session, index) => (index < 3 ? { ...session, totalTokens: 0 } : session)) }, title: 'project overview' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.gan-typnote')?.textContent).toBe('from 5 of 8 sessions')
  },
}

export const NoSessionWithTokens = {
  args: { payload: { sessions: SAMPLE_SESSIONS.map((session) => ({ ...session, totalTokens: 0 })) }, title: 'project overview' },
  play: async ({ canvasElement }) => {
    const labels = [...canvasElement.querySelectorAll('.gan-typlab')].map((label) => label.textContent)
    await expect(labels).toEqual(['duration', 'turns', 'tool calls'])
  },
}

export const SectionToggleHidesAndRestores = {
  args: { payload: PAYLOAD, title: 'project overview' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    // All 8 sections start visible; the headline metrics list is on screen.
    await expect(canvas.getByRole('list', { name: 'headline metrics' })).toBeInTheDocument()

    // Toggling the "summary" chip hides the KPI list…
    await userEvent.click(canvas.getByRole('button', { name: 'summary section' }))
    await waitFor(() =>
      expect(canvas.queryByRole('list', { name: 'headline metrics' })).not.toBeInTheDocument(),
    )

    // …and toggling it again restores it.
    await userEvent.click(canvas.getByRole('button', { name: 'summary section' }))
    await waitFor(() =>
      expect(canvas.getByRole('list', { name: 'headline metrics' })).toBeInTheDocument(),
    )

    // The "new" section chip only affects the standalone new-contributors
    // card, never the weekly-active card.
    await userEvent.click(canvas.getByRole('button', { name: 'new section' }))
    await waitFor(() =>
      expect(canvas.queryByText('new contributors per week')).not.toBeInTheDocument(),
    )
    await expect(canvas.getByText('weekly active contributors')).toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'new section' }))
  },
}

export const WeeklyMetricToggleSwapsSeries = {
  args: { payload: PAYLOAD, title: 'project overview' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const toggle = within(canvas.getByRole('group', { name: 'series' }))

    // Starts on the active-contributor series; the subtitle carries the
    // current series' total.
    await expect(toggle.getByRole('button', { name: 'active' })).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.getByText('7 active')).toBeInTheDocument()

    // Switching to "new" swaps the card's subtitle and series without touching its title. The
    // standalone new-contributors card's aside already reads "3 new", so the subtitle makes two.
    await expect(canvas.getAllByText('3 new')).toHaveLength(1)
    await userEvent.click(toggle.getByRole('button', { name: 'new' }))
    await waitFor(() => expect(canvas.getAllByText('3 new')).toHaveLength(2))
    await expect(canvas.getByText('weekly active contributors')).toBeInTheDocument()
    await expect(canvas.getByText('new contributors per week')).toBeInTheDocument()
  },
}

export const DonutHoverSwapsCenter = {
  args: { payload: PAYLOAD, title: 'project overview' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const svg = canvasElement.querySelector('.gan-donut-svg')

    // Resting state: the center shows the session total.
    await expect(within(svg).getByText('8')).toBeInTheDocument()
    await expect(within(svg).getByText('sessions')).toBeInTheDocument()

    // Hovering a legend row highlights it and swaps the center number/label
    // to that slice ("failed": 2 sessions in the fixture).
    const failedRow = canvas.getByText('failed').closest('li')
    await userEvent.hover(failedRow)
    await waitFor(() => expect(failedRow).toHaveClass('is-hot'))
    await expect(within(svg).getByText('2')).toBeInTheDocument()
    await expect(within(svg).getByText('failed')).toBeInTheDocument()

    // Leaving restores the resting total.
    await userEvent.unhover(failedRow)
    await waitFor(() => expect(within(svg).getByText('sessions')).toBeInTheDocument())
    await expect(within(svg).getByText('8')).toBeInTheDocument()
  },
}

export const HostHiddenSectionsStayDisabled = {
  args: {
    payload: PAYLOAD,
    title: 'project overview',
    sections: { contributorTable: false, newContributorVelocity: false },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    // A host-hidden section's chip is disabled and its card absent.
    await expect(canvas.getByRole('button', { name: 'table section' })).toBeDisabled()
    await expect(canvas.queryByText('contributors', { selector: 'h3' })).not.toBeInTheDocument()

    // Hiding the new-contributor section also disables the weekly card's
    // "new" series option — a host-hidden section stays un-selectable.
    const toggle = within(canvas.getByRole('group', { name: 'series' }))
    await expect(toggle.getByRole('button', { name: 'new' })).toBeDisabled()
    await expect(toggle.getByRole('button', { name: 'active' })).toHaveAttribute('aria-pressed', 'true')
  },
}

/* Live-data-scale legibility gate: 27 iso-weeks / ~1.4k sessions. Asserts the
   axis defects a live run surfaced stay dead — x ticks must thin instead of
   overlapping, y ticks must abbreviate instead of clipping ("3000" in a
   too-small gutter rendered as "000"). */
export const ScaleOverviewAxesLegible = {
  args: { payload: { sessions: SCALE_SESSIONS }, title: 'project overview', contributorLimit: 10 },
  play: async ({ canvasElement }) => {
    // ResponsiveContainer paints ticks on a second pass after measuring, so
    // gate on tick TEXTS being present in every chart, not on the axis node.
    await waitFor(
      () => {
        const charts = [...canvasElement.querySelectorAll('.chart')]
        if (charts.length < 4) throw new Error(`only ${charts.length} charts mounted`)
        for (const chart of charts) {
          const n = chart.querySelectorAll('.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value').length
          // a sparse series (single first-appearance week) legitimately renders one tick
          if (n < 1) throw new Error(`chart has ${n} x ticks (not painted yet?)`)
        }
      },
      { timeout: 10000 },
    )
    const charts = canvasElement.querySelectorAll('.chart')
    for (const chart of charts) {
      // X: no two rendered tick labels may overlap horizontally.
      const xTicks = [...chart.querySelectorAll('.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value')]
      const rects = xTicks.map((el) => el.getBoundingClientRect()).sort((a, b) => a.left - b.left)
      for (let i = 1; i < rects.length; i++) {
        if (rects[i].left < rects[i - 1].right) {
          throw new Error(`x ticks overlap: "${xTicks[i - 1].textContent}" and "${xTicks[i].textContent}"`)
        }
      }
      // Y: every tick fits its gutter un-clipped and reads as a number or Nk.
      for (const el of chart.querySelectorAll('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value')) {
        const label = el.textContent
        if (!/^\d+(\.\d+)?k?$/.test(label)) throw new Error(`unexpected y tick "${label}"`)
        if (/^0\d/.test(label)) throw new Error(`y tick looks clipped: "${label}"`)
        const box = el.getBoundingClientRect()
        const svgBox = chart.querySelector('.recharts-surface').getBoundingClientRect()
        if (box.left < svgBox.left - 1) throw new Error(`y tick "${label}" spills the plot gutter`)
      }
    }
    // At live scale at least one chart's y axis reaches 4-digit values — the
    // compact formatter must be active (bare "3000" clipped to "000" before).
    const allY = [...canvasElement.querySelectorAll('.chart .recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value')].map((t) => t.textContent)
    if (!allY.some((label) => /k$/.test(label))) {
      throw new Error(`expected a k-compacted y tick at scale; got: ${[...new Set(allY)].join(' ')}`)
    }
  },
}
