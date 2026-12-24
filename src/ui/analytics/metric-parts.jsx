import { useId, useState } from 'react'
import { formatDuration } from './format.js'
import { MetricsBucket } from './session-metrics.js'
import { formatCount, formatInteger } from '../format.js'

/* The drawings of the metrics pages: a row of totals, bars over time, ranked bars, the hours of a
   week, and a usual session. One amber hue throughout; every number a mark shows is also text. */

const count = (value, [one, many]) => `${formatInteger(value)} ${value === 1 ? one : many}`
const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const DAY_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short' })
const MONTH_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' })
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

const tickLabel = (period, bucket) => (bucket.wire === MetricsBucket.Month.wire
  ? period.start.getMonth() === 0 ? String(period.start.getFullYear()) : MONTH.format(period.start)
  : DAY.format(period.start))
function periodLabel(period, bucket) {
  if (bucket.wire === MetricsBucket.Day.wire) return DAY_YEAR.format(period.start)
  if (bucket.wire === MetricsBucket.Month.wire) return MONTH_YEAR.format(period.start)
  const last = new Date(period.end.getFullYear(), period.end.getMonth(), period.end.getDate() - 1)
  return `${DAY.format(period.start)} to ${DAY.format(last)}`
}

/** Whole-number gridlines from zero to at least the largest value, five at most. @param {number} max */
export function axisTicks(max) {
  const top = Math.max(1, max)
  let step = 1
  for (const next of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]) { step = next; if (top / step <= 5) break }
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, index) => index * step)
}

function PartHead({ title, id, children }) {
  return <header className="gan-m-parthead"><h2 id={id}>{title}</h2>{children}</header>
}

/** @param {{ items: { label: string, value: string }[], label?: string }} props */
export function MetricTotals({ items, label = 'totals' }) {
  return <ul className="gan-m-totals" aria-label={label}>{items.map((item) => <li key={item.label}><b className="tnum">{item.value}</b> <span>{item.label}</span></li>)}</ul>
}

/**
 * Bars over time, one per period, the empty ones too. The arrow keys move between the bars.
 * @param {object} props
 * @param {string} props.title
 * @param {React.ReactNode} [props.aside]
 * @param {import('./session-metrics.js').MetricsBucket} props.bucket
 * @param {{ start: Date, end: Date, value: number, detail?: string }[]} props.periods  `end` is the first moment after the period
 * @param {[string, string]} props.unit   what a bar counts, as one and as many
 */
export function PeriodBars({ title, aside, bucket, periods, unit }) {
  const id = useId()
  const [active, setActive] = useState(-1)
  const [stop, setStop] = useState(periods.length - 1)
  const ticks = axisTicks(Math.max(0, ...periods.map((period) => period.value)))
  const top = ticks[ticks.length - 1]
  const every = Math.ceil(periods.length / 6)
  const current = Math.min(stop, periods.length - 1)
  const shown = periods[active]
  function onKeyDown(event) {
    if (event.key === 'Escape') { setActive(-1); return }
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: periods.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    event.currentTarget.children[Math.max(0, Math.min(periods.length - 1, next))].focus()
  }
  return (
    <section className="gan-m-part" aria-labelledby={id}>
      <PartHead title={title} id={id}>{aside && <span className="gan-m-aside tnum">{aside}</span>}</PartHead>
      <div className="gan-m-plot" style={{ '--gan-m-count': periods.length }}>
        <div className="gan-m-grid" aria-hidden="true">{ticks.map((tick) => <span key={tick} style={{ '--at': tick / top }}><i className="tnum">{formatInteger(tick)}</i></span>)}</div>
        <div className="gan-m-bars" role="group" aria-label={title} onKeyDown={onKeyDown} onPointerLeave={() => setActive(-1)}>
          {periods.map((period, index) => (
            <span
              key={period.start.getTime()} role="img" tabIndex={index === current ? 0 : -1} data-active={index === active || undefined}
              aria-label={[count(period.value, unit), periodLabel(period, bucket), period.detail].filter(Boolean).join(', ')}
              onPointerEnter={() => setActive(index)} onFocus={() => { setStop(index); setActive(index) }} onBlur={() => setActive(-1)}
            >
              {period.value > 0 && <i style={{ '--at': period.value / top }} />}
            </span>
          ))}
          {shown && (
            <div className="gan-m-tip tnum" aria-hidden="true" style={{ '--at': (active + 0.5) / periods.length, '--up': shown.value / top }}>
              <b>{count(shown.value, unit)}</b><span>{[periodLabel(shown, bucket), shown.detail].filter(Boolean).join(', ')}</span>
            </div>
          )}
        </div>
        <div className="gan-m-dates tnum" aria-hidden="true">{periods.map((period, index) => (index % every === 0 ? <span key={period.start.getTime()} style={{ '--at': (index + 0.5) / periods.length }}>{tickLabel(period, bucket)}</span> : null))}</div>
      </div>
    </section>
  )
}

/** A file's own name is what tells two rows apart, so its folders are cut first. @param {{ path: string }} props */
function PathName({ path }) {
  const name = path.lastIndexOf('/') + 1
  return <span className="gan-m-path"><bdi>{path.slice(0, name)}</bdi><bdi>{path.slice(name)}</bdi></span>
}

/**
 * Names and their counts, most first. A row is a link, a button that filters, or text.
 * @param {object} props
 * @param {string} props.title
 * @param {React.ReactNode} [props.aside]
 * @param {{ key: string, label: string, value: number, icon?: React.ReactNode, chrome?: boolean, path?: boolean, href?: string, onPress?: () => void, pressed?: boolean, muted?: boolean }[]} props.rows  `chrome` lowercases a name that is ours, never a person's own words; `path` cuts a long name before its last part
 * @param {number} [props.limit]          the rows shown before the rest are added up
 * @param {boolean} [props.wide]          the bar beside the name instead of under it
 * @param {React.ElementType} [props.LinkComponent]
 */
export function RankedBars({ title, aside, rows, limit = 6, wide = false, LinkComponent = 'a' }) {
  const id = useId()
  const [all, setAll] = useState(false)
  const most = Math.max(1, ...rows.map((row) => row.value))
  // a single row over the limit is shown, not summed into "1 more"
  const cut = all || rows.length <= limit + 1 ? rows.length : limit
  const rest = rows.slice(cut)
  return (
    <section className="gan-m-part" aria-labelledby={id}>
      <PartHead title={title} id={id}>{aside && <span className="gan-m-aside tnum">{aside}</span>}</PartHead>
      <ul className="gan-m-ranked" data-wide={wide || undefined}>
        {rows.slice(0, cut).map((row) => {
          const body = <><span className="gan-m-name" data-chrome={row.chrome || undefined} title={row.label}>{row.icon}{row.path ? <PathName path={row.label} /> : <bdi>{row.label}</bdi>}</span> <span className="gan-m-value tnum">{formatInteger(row.value)}</span><i style={{ '--at': row.value / most }} /></>
          return (
            <li key={row.key} data-muted={row.muted || undefined}>
              {row.href ? <LinkComponent href={row.href}>{body}</LinkComponent>
                : row.onPress ? <button type="button" aria-pressed={!!row.pressed} onClick={row.onPress}>{body}</button>
                  : <span>{body}</span>}
            </li>
          )
        })}
        {rest.length > 0 && <li><button type="button" className="gan-m-more" onClick={() => setAll(true)}><span className="gan-m-name" data-chrome="">{formatInteger(rest.length)} more</span> <span className="gan-m-value tnum">{formatInteger(rest.reduce((sum, row) => sum + row.value, 0))}</span></button></li>}
      </ul>
    </section>
  )
}

const LEVELS = 4
/** 0 for none, then four even steps up to the most. @param {number} value @param {number} most */
const levelOf = (value, most) => (value === 0 ? 0 : Math.max(1, Math.ceil(value * LEVELS / Math.max(LEVELS, most))))

/** @param {{ title: string, hours: number[][], busiest: { weekday: number, hour: number } | null }} props */
export function WorkHours({ title, hours, busiest }) {
  const id = useId()
  const most = Math.max(0, ...hours.flat())
  // the night is left out unless there is work in it
  const from = hours.some((day) => day.slice(0, 6).some(Boolean)) ? 0 : 6
  const clock = Array.from({ length: 24 - from }, (_, index) => from + index)
  return (
    <section className="gan-m-part" aria-labelledby={id}>
      <PartHead title={title} id={id}><span className="gan-m-legend tnum" aria-hidden="true">0 {[0, 1, 2, 3, 4].map((level) => <i key={level} data-level={level} />)} {formatInteger(Math.max(LEVELS, most))}</span></PartHead>
      <table className="gan-m-hours tnum" aria-labelledby={id}>
        <thead><tr><td />{clock.map((hour) => <th key={hour} scope="col" aria-label={`${hour}:00`}>{hour % 3 === 0 && <span data-minor={hour % 6 !== 0 || undefined}>{hour}:00</span>}</th>)}</tr></thead>
        <tbody>{hours.map((day, weekday) => (
          <tr key={WEEKDAYS[weekday]}>
            <th scope="row">{WEEKDAYS[weekday]}</th>
            {clock.map((hour) => <td key={hour} data-level={levelOf(day[hour], most)} aria-label={String(day[hour])} title={`${WEEKDAYS[weekday]} ${hour}:00, ${count(day[hour], ['session', 'sessions'])}`} />)}
          </tr>
        ))}</tbody>
      </table>
      {busiest && <p className="gan-m-say">You start sessions most often on {WEEKDAY_NAMES[busiest.weekday]}s, and around {busiest.hour}:00.</p>}
    </section>
  )
}
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const usualValue = (key, value) => (key === 'time' ? formatDuration(value) : formatCount(Math.round(value)))

/** @param {{ rows: import('./session-metrics.js').UsualRow[] }} props */
export function UsualSession({ rows }) {
  const id = useId()
  return (
    <section className="gan-m-part" aria-labelledby={id}>
      <h2 id={id} className="gan-m-tabletitle">your usual session</h2>
      <table className="gan-m-usual tnum" aria-labelledby={id}>
        <colgroup><col className="gan-m-col-name" /><col /><col className="gan-m-col-value" /><col className="gan-m-col-value" /></colgroup>
        <thead><tr><td colSpan={2} /><th scope="col" title="half of your sessions have less">typical</th><th scope="col" title="1 in 10 of your sessions has more">long</th></tr></thead>
        <tbody>{rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}</th>
            <td aria-hidden="true"><i style={{ '--at': row.long > 0 ? row.typical / row.long : 0 }} /></td>
            <td>{usualValue(row.key, row.typical)}</td>
            <td>{usualValue(row.key, row.long)}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  )
}

const OUTLINE = [20, 35, 27, 47, 40, 65, 30, 55, 75, 52, 70, 95]

/**
 * The page before the first session: what is missing, how to start, and where the bars will stand.
 * @param {object} props
 * @param {React.ReactNode} props.children   what fills the page
 * @param {React.ReactNode} [props.actions]  the way to start, then where to read more
 * @param {React.ReactNode} [props.note]     another way to start, outside this page
 */
export function NoMetricsYet({ children, actions, note }) {
  return (
    <div className="gan-m-none">
      <div className="gan-m-none-say">
        <h2>no sessions yet</h2>
        <p>{children}</p>
        {actions && <div className="gan-m-none-actions">{actions}</div>}
        {note && <div className="gan-m-none-note">{note}</div>}
      </div>
      <div className="gan-m-outline" aria-hidden="true">{OUTLINE.map((height, index) => <i key={index} style={{ '--at': height / 100 }} />)}</div>
    </div>
  )
}
