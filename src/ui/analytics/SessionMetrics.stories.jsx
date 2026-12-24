import { frame } from '../story-frame.jsx'
import { MetricsRange, SessionMetrics } from './index.js'
import { EDITED_FILES, METRICS_NOW, METRICS_SESSIONS, REEDITED_FILES } from '../../mockups/inuse/metrics-fixture.js'

export default { title: 'analytics/SessionMetrics', component: SessionMetrics, decorators: frame('full'), args: { sessions: METRICS_SESSIONS, now: METRICS_NOW, projectHref: (key) => `#${key}` } }

export const AllSessions = {}
export const FourWeeksOfOneHarness = { args: { range: MetricsRange.FourWeeks, harness: METRICS_SESSIONS[0].harness } }
export const OneProject = { args: { title: 'activity-export-demo', titleIsContent: true, projectKey: 'export', editedFiles: EDITED_FILES, reeditedFiles: REEDITED_FILES } }
/* ten sessions or fewer: no usual session and no busiest hour */
export const AFewSessions = { args: { sessions: METRICS_SESSIONS.slice(-6) } }
export const NoSessions = { args: { sessions: [], empty: 'Your metrics start with the first session indexed on this computer.' } }
