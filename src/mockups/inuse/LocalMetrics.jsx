import { useState } from 'react'
import { ArrowRight, ExternalLink } from 'lucide-react'
import { NoMetricsYet, SessionMetrics } from '../../ui/analytics/index.js'
import { Breadcrumb, Button, ProviderIcon } from '../../ui'
import { closed } from '../../ui/closed-value.js'
import { AnalyticsView } from './GraphAnalytics.jsx'
import { METRICS_NOW, METRICS_PROJECTS, METRICS_PROMPTS, METRICS_SESSIONS } from './metrics-fixture.js'

const MetricsDemo = Object.freeze({ Empty: closed('empty', 'before the first session'), Overview: closed('overview', 'the earlier overview') })

/* The local app's metrics page: every session, or one project's. `?metrics=empty` shows the page
   before the first session, and `?metrics=overview` the earlier project overview, which the library
   still exports. */
export default function MetricsView({ theme }) {
  const [project, setProject] = useState(null)
  const shown = new URLSearchParams(window.location.search).get('metrics')
  const LinkComponent = ({ href, children }) => <a href={href} onClick={(event) => { event.preventDefault(); setProject(href.slice(1)) }}>{children}</a>
  if (shown === MetricsDemo.Overview.wire) return <AnalyticsView theme={theme} />
  return (
    <div className="iu-page">
      {project ? (
        <SessionMetrics
          sessions={METRICS_SESSIONS} now={METRICS_NOW} projectKey={project}
          title={METRICS_PROJECTS[project]} titleIsContent
          breadcrumb={<Breadcrumb items={[{ label: 'metrics', href: '#metrics', onClick: (event) => { event.preventDefault(); setProject(null) } }, { label: METRICS_PROJECTS[project] }]} />}
          actions={<a className="btn btn-secondary" href="#sessions" onClick={(event) => event.preventDefault()}>sessions <ArrowRight size={14} aria-hidden="true" /></a>}
          prompts={METRICS_PROMPTS}
        />
      ) : (
        <SessionMetrics
          sessions={shown === MetricsDemo.Empty.wire ? [] : METRICS_SESSIONS} now={METRICS_NOW}
          projectHref={(key) => `#${key}`} LinkComponent={LinkComponent} onProjectOpen={setProject}
          empty={(
            <NoMetricsYet
              actions={<><Button variant="primary">index your sessions</Button><a className="btn btn-secondary" href="#docs" onClick={(event) => event.preventDefault()}>how indexing works <ExternalLink size={14} aria-hidden="true" /></a></>}
              note={<>or run <kbd className="kbd">/peasant</kbd> in your harness {['claude-code', 'codex', 'cursor', 'gemini-cli', 'opencode'].map((harness) => <ProviderIcon key={harness} harness={harness} />)}</>}
            >
              Your metrics start with the first session indexed on this computer.
            </NoMetricsYet>
          )}
        />
      )}
    </div>
  )
}
