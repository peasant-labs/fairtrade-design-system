/* Made-up sessions for the metrics page. The spread is worked out, not random, so every capture is the
   same: more on weekdays, most of it mid-morning and mid-afternoon. Nothing here is a real session. */
export const METRICS_NOW = new Date(2026, 11, 8, 18, 0)

export const METRICS_PROJECTS = Object.freeze({ export: 'activity-export-demo', ledger: 'ledger-sync', tiles: 'tile-renderer', billing: 'billing-webhooks', dotfiles: 'dotfiles', notes: 'ml-notes', infra: 'infra', cli: 'cli' })

const PER_WEEK = [8, 10, 9, 12, 11, 14, 7, 13, 15, 12, 14, 17]
const HOURS = [10, 14, 9, 15, 11, 16, 10, 13, 8, 15, 19, 10, 21, 14, 11, 17, 20]
const DAYS = [2, 1, 0, 3, 2, 4, 1, 3, 2, 0, 5, 2, 6]
const HARNESSES = ['claude-code', 'codex', 'claude-code', 'cursor', 'claude-code', 'codex', 'claude-code', 'gemini-cli', 'claude-code', 'claude-code', 'codex', 'opencode', 'claude-code']
const PROJECT_ORDER = ['export', 'ledger', 'export', 'tiles', 'ledger', 'export', 'billing', 'tiles', 'dotfiles', 'export', 'ledger', 'notes', 'tiles', 'billing', 'export', 'infra', 'ledger', 'cli']

export const METRICS_SESSIONS = PER_WEEK.flatMap((sessions, week) => Array.from({ length: sessions }, (_, index) => {
  const n = week * 17 + index
  const day = week === PER_WEEK.length - 1 ? n % 2 : DAYS[(n * 5) % DAYS.length]
  const start = new Date(2026, 8, 21 + week * 7 + day, HOURS[(n * 5) % HOURS.length], (n * 7) % 60)
  const size = ((n * 11) % 23) + 1
  return {
    id: `demo-${n}`,
    startTime: start.toISOString(),
    harness: HARNESSES[n % HARNESSES.length],
    projectKey: PROJECT_ORDER[(n * 7) % PROJECT_ORDER.length],
    projectLabel: METRICS_PROJECTS[PROJECT_ORDER[(n * 7) % PROJECT_ORDER.length]],
    durationMins: size * 4,
    totalTokens: 6000 + size * 4100,
    outputTokens: 900 + size * 650,
    turnCount: 6 + size * 4,
    toolCallCount: 3 + size * 3,
    commitCount: n % 8 < 3 ? 1 : 0,
  }
}))

export const EDITED_FILES = [['src/routes/export.ts', 61], ['src/export/csv.ts', 38], ['src/export/repository.ts', 35], ['test/export.test.ts', 29], ['src/export/cursor.ts', 18], ['README.md', 9]].map(([path, edits]) => ({ path, edits }))
export const REEDITED_FILES = [['src/routes/export.ts', 22], ['src/export/repository.ts', 13], ['src/export/csv.ts', 9]].map(([path, times]) => ({ path, times }))
