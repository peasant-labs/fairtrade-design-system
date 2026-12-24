import { useState } from 'react'
import { SessionMetrics } from '../../ui/analytics/index.js'
import { Breadcrumb, Button } from '../../ui'
import { closed } from '../../ui/closed-value.js'
import { AnalyticsView } from './GraphAnalytics.jsx'
import { METRICS_NOW, METRICS_PROJECTS, METRICS_SESSIONS, REEDITED_FILES, EDITED_FILES } from './metrics-fixture.js'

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
          editedFiles={EDITED_FILES} reeditedFiles={REEDITED_FILES}
        />
      ) : (
        <SessionMetrics
          sessions={shown === MetricsDemo.Empty.wire ? [] : METRICS_SESSIONS} now={METRICS_NOW}
          projectHref={(key) => `#${key}`} LinkComponent={LinkComponent}
          empty={<><p>Your metrics start with the first session indexed on this computer.</p><Button>index your sessions</Button></>}
        />
      )}
    </div>
  )
}
