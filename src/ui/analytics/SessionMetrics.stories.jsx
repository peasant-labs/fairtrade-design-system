import { frame } from '../story-frame.jsx'
import { MetricsRange, NoMetricsYet, SessionMetrics } from './index.js'
import { METRICS_NOW, METRICS_PROMPTS, METRICS_SESSIONS } from '../../mockups/inuse/metrics-fixture.js'

export default { title: 'analytics/SessionMetrics', component: SessionMetrics, decorators: frame('full'), args: { sessions: METRICS_SESSIONS, now: METRICS_NOW, projectHref: (key) => `#${key}`, onProjectOpen: () => {} } }

export const AllSessions = {}
export const FourWeeksOfOneHarness = { args: { range: MetricsRange.FourWeeks, harness: METRICS_SESSIONS[0].harness } }
export const OneProject = { args: { title: 'activity-export-demo', titleIsContent: true, projectKey: 'export', prompts: METRICS_PROMPTS } }
/* ten sessions or fewer: no usual session and no busiest hour */
export const AFewSessions = { args: { sessions: METRICS_SESSIONS.slice(-6) } }
export const NoSessions = { args: { sessions: [], empty: <NoMetricsYet actions={<button type="button" className="btn btn-primary">index your sessions</button>}>Your metrics start with the first session indexed on this computer.</NoMetricsYet> } }
