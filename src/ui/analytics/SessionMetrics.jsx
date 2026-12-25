import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { isHarness } from '@peasant-labs/schema'
import { Segmented } from '../Button.jsx'
import Menu from '../Menu.jsx'
import { ProviderIcon } from '../ProviderIcon.jsx'
import { providerDisplayName } from '../provider-policy.js'
import { formatDuration, formatTokens } from './format.js'
import { MetricTotals, PeriodBars, RankedBars, UsualSession, WorkHours } from './metric-parts.jsx'
import { METRICS_RANGES, MetricsRange, metricsRangeOf, summarizeSessions } from './session-metrics.js'
import { formatInteger } from '../format.js'

const RANGE_OPTIONS = METRICS_RANGES.map((range) => ({ value: range.wire, label: range.label }))
const SESSION = /** @type {[string, string]} */ (['session', 'sessions'])
const harnessName = (harness) => (isHarness(harness) ? providerDisplayName(harness) : harness)
const harnessIcon = (harness) => (isHarness(harness) ? <ProviderIcon harness={harness} accent /> : null)

/** Controlled when the host gives a value, its own state when not. */
function useChoice(given, onChange, initial) {
  const [own, setOwn] = useState(initial)
  return [given === undefined ? own : given, (next) => { setOwn(next); onChange?.(next) }]
}

/**
 * The metrics page, for all of a person's sessions or for one project.
 * @param {object} props
 * @param {readonly import('./session-metrics.js').MetricsSession[]} props.sessions
 * @param {React.ReactNode} [props.title]
 * @param {boolean} [props.titleIsContent]   the title is a name someone chose, so its case is kept
 * @param {React.ReactNode} [props.breadcrumb]
 * @param {React.ReactNode} [props.actions]  after the filters
 * @param {React.ReactNode} [props.empty]    shown when there is no session at all
 * @param {Date} [props.now]
 * @param {import('./session-metrics.js').MetricsRange} [props.range]
 * @param {(range: import('./session-metrics.js').MetricsRange) => void} [props.onRangeChange]
 * @param {string | null} [props.harness]
 * @param {(harness: string | null) => void} [props.onHarnessChange]
 * @param {string} [props.projectKey]        the page is about this project only
 * @param {(projectKey: string) => string} [props.projectHref]
 * @param {(projectKey: string) => void} [props.onProjectOpen]  opens a project's own page; with it the page has a project menu
 * @param {readonly import('./session-metrics.js').MetricsPrompt[]} [props.prompts]  a project's prompts and the files each one edited, in any order
 * @param {boolean} [props.promptsCut]  `prompts` are only the latest ones, so the page says how many it read
 * @param {React.ElementType} [props.LinkComponent]
 */
export default function SessionMetrics({ sessions, title = 'metrics', titleIsContent = false, breadcrumb, actions, empty, now, range: givenRange, onRangeChange, harness: givenHarness, onHarnessChange, projectKey, projectHref, onProjectOpen, prompts, promptsCut = false, LinkComponent }) {
  const [range, setRange] = useChoice(givenRange, onRangeChange, MetricsRange.TwelveWeeks)
  const [harness, setHarness] = useChoice(givenHarness, onHarnessChange, null)
  // a refreshed list can hold sessions newer than the page, so the clock is read again with it
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sessions is the reason to read the clock, not an input to it
  const read = useMemo(() => new Date(), [sessions])
  const at = now ?? read
  const summary = useMemo(() => summarizeSessions(sessions, { range, now: at, harness, project: projectKey ?? null, prompts }), [sessions, range, at, harness, projectKey, prompts])
  const { totals, byHarness, byProject, usual, edited, editedAgain } = summary
  const inRange = byHarness.reduce((sum, row) => sum + row.sessions, 0)
  const any = projectKey === undefined ? sessions.length > 0 : sessions.some((session) => session.projectKey === projectKey)
  const files = projectKey !== undefined && edited.length > 0
  const span = range.wire === MetricsRange.All.wire ? '' : ` in the last ${range.label}`

  const harnesses = <RankedBars wide={projectKey !== undefined} title="by harness" aside={harness === null ? undefined : `${formatInteger(totals.sessions)} of ${formatInteger(inRange)}`} rows={byHarness.map((row) => ({ key: row.key, label: harnessName(row.key), chrome: true, value: row.sessions, icon: harnessIcon(row.key), pressed: row.key === harness, muted: harness !== null && row.key !== harness, onPress: () => setHarness(row.key === harness ? null : row.key) }))} />

  return (
    <div className="gan-m">
      <header className="gan-m-head">
        {breadcrumb}
        <h1 className={titleIsContent ? 'iu-page-title iu-page-title-content' : 'iu-page-title'}>{title}</h1>
        {any && (
          <div className="gan-m-filters">
            <Segmented options={RANGE_OPTIONS} value={range.wire} onChange={(wire) => setRange(metricsRangeOf(wire))} label="time range" />
            {harness !== null
              ? <button type="button" className="btn btn-secondary gan-m-clear" aria-label={`stop showing only ${harnessName(harness)}`} onClick={() => setHarness(null)}><span className="gan-m-key">harness</span> {harnessIcon(harness)} {harnessName(harness)} <X size={14} aria-hidden="true" /></button>
              : byHarness.length > 1 && <Menu label={<><span className="gan-m-key">harness</span> all</>} ariaLabel="harness, all" align="end" items={byHarness.map((row) => ({ label: harnessName(row.key), ...(isHarness(row.key) ? { brand: row.key } : {}), onSelect: () => setHarness(row.key) }))} />}
            {projectKey === undefined && onProjectOpen && byProject.length > (harness === null ? 1 : 0) && <Menu label={<><span className="gan-m-key">project</span> all</>} ariaLabel="project, all" align="end" items={byProject.map((row) => ({ label: <bdi className="gan-m-own">{row.label}</bdi>, onSelect: () => onProjectOpen(row.key) }))} />}
            {actions}
          </div>
        )}
      </header>
      {!any ? <div className="gan-m-empty">{empty}</div> : totals.sessions === 0 ? (
        <div className="gan-m-empty">
          <p>{harness === null ? `no sessions${span}` : `no ${harnessName(harness)} sessions${span}`}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setHarness(null); setRange(MetricsRange.All) }}>show all sessions</button>
        </div>
      ) : (
        <>
          <MetricTotals items={[
            { value: formatInteger(totals.sessions), label: totals.sessions === 1 ? 'session' : 'sessions' },
            { value: formatDuration(totals.minutes), label: 'in sessions' },
            ...(totals.outputTokens === null ? [] : [{ value: formatTokens(totals.outputTokens), label: 'tokens written', ...(totals.outputTokensFrom < totals.sessions ? { note: `from ${formatInteger(totals.outputTokensFrom)} of ${formatInteger(totals.sessions)} sessions` } : {}) }]),
            ...(totals.toolCalls === null ? [] : [{ value: formatInteger(totals.toolCalls), label: totals.toolCalls === 1 ? 'tool call' : 'tool calls' }]),
            ...(totals.withCommit === null ? [] : [{ value: formatInteger(totals.withCommit), label: 'linked to a commit' }]),
          ]} />
          <div className="gan-m-body">
            <PeriodBars key={range.wire} title={`sessions per ${summary.bucket.label}`} bucket={summary.bucket} unit={SESSION} periods={summary.periods.map((period) => ({ start: period.start, end: period.end, value: period.sessions, ...(period.sessions > 0 ? { detail: formatDuration(period.minutes) } : {}) }))} />
            <WorkHours title={projectKey === undefined ? 'when you work' : 'when you work here'} hours={summary.hours} busiest={summary.busiest} />
            {projectKey === undefined ? (
              <>
                <div className="gan-m-pair">
                  {harnesses}
                  <RankedBars title="by project" LinkComponent={LinkComponent} rows={byProject.map((row) => ({ key: row.key, label: row.label, value: row.sessions, ...(projectHref ? { href: projectHref(row.key) } : {}) }))} />
                </div>
                {usual && <UsualSession rows={usual} />}
              </>
            ) : (
              <>
                {files ? <RankedBars wide title="files edited most" aside={promptsCut ? `last ${formatInteger(prompts.length)} prompts` : 'prompts'} rows={edited.map((file) => ({ key: file.path, label: file.path, path: true, value: file.count }))} /> : harnesses}
                {files ? (
                  <div className="gan-m-stack">
                    {editedAgain.length > 0 && <RankedBars wide title="edited again in the same session" aside="times" rows={editedAgain.map((file) => ({ key: file.path, label: file.path, path: true, value: file.count }))} />}
                    {harnesses}
                  </div>
                ) : usual && <UsualSession rows={usual} />}
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
