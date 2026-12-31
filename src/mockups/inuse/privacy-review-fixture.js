/* The privacy review's invented session, cooked for the stories: the data of
   scripts/testdata/privacy-review-data.yaml, its drawn pictures, and a transcript view model. */
import YAML from 'yaml'
import { Role } from '@peasant-labs/schema'
import source from '../../../scripts/testdata/privacy-review-data.yaml?raw'

export const REVIEW_SESSION = YAML.parse(source)

/* a simple drawn picture for image `number`: a page, a garden bed, a chart, or a face for the one the agent finds */
const PAINT = { ground: '#efe9dc', line: '#b9b09a', dark: '#5d574b', plate: '#a9b688', dish: '#b5654a', sea: '#5f8f85' }
const box = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
const DRAWINGS = [
  (n) => box(12, 14, 40 + (n % 5) * 14, 8, PAINT.dark) + [34, 48, 62, 76].map((y, i) => box(12, y, 14, 9, PAINT.line) + box(32, y + 2, 112 - ((n + i) % 4) * 18, 5, PAINT.line)).join(''),
  (n) => dot(80, 50, 38, PAINT.line) + dot(80, 50, 30, PAINT.plate) + dot(68 + (n % 4) * 6, 44, 8, PAINT.dish) + dot(92, 60, 6, PAINT.dish),
  (n) => [0, 1, 2, 3, 4, 5].map((i) => box(16 + i * 22, 86 - 12 * ((n + i) % 6) - 10, 14, 12 * ((n + i) % 6) + 10, i % 2 ? PAINT.sea : PAINT.line)).join(''),
  (n) => box(20, 16, 120, 44, PAINT.line) + box(20, 72, 120, 8, PAINT.line) + box(20, 72, 20 + (n % 9) * 12, 8, PAINT.sea),
]
const face = box(0, 74, 160, 26, PAINT.line) + dot(80, 40, 20, PAINT.dish) + '<path d="M40 100c0-28 18-38 40-38s40 10 40 38z" fill="#5f8f85"/>' + dot(73, 38, 2, PAINT.ground) + dot(87, 38, 2, PAINT.ground) + '<path d="M72 48q8 6 16 0" stroke="#efe9dc" stroke-width="2" fill="none"/>'
const picture = (number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100" width="640" height="400">${box(0, 0, 160, 100, PAINT.ground)}${number === REVIEW_SESSION.face ? face : DRAWINGS[number % DRAWINGS.length](number)}</svg>`)}`

/* the session's images in the turns that made them; `many` stretches the last turn's */
export function reviewImages(many) {
  const turns = REVIEW_SESSION.imageTurns.flatMap((entry) => Array.from({ length: entry.count }, () => entry))
  const last = turns.at(-1)
  return Array.from({ length: many ?? turns.length }, (_, index) => {
    const turn = turns[index] ?? last
    return { id: `img-${index + 1}`, src: picture(index + 1), turnIndex: turn.turnIndex, source: turn.source }
  })
}

const { plots } = REVIEW_SESSION
export const REVIEW_REDACTED = [
  ...REVIEW_SESSION.redacted,
  ...Array.from({ length: plots.count }, (_, index) => {
    const text = `${plots.folder}${index + 1}`
    return { id: `plot-${index + 1}`, category: plots.category, text, replacement: text.replace('gardener', '<USER>'), count: index < plots.twice ? 2 : 1 }
  }),
]

export const REVIEW_DATA = {
  groups: REVIEW_SESSION.groups,
  steps: REVIEW_SESSION.steps,
  images: reviewImages(),
  redacted: REVIEW_REDACTED,
}
/* the same review once the agent's suggestions are in; `count` takes the first few of them */
export const withSuggestions = (count) => ({ ...REVIEW_DATA, steps: [...REVIEW_SESSION.steps, ...REVIEW_SESSION.suggested.slice(0, count)] })
/* the same review with the files the agent loaded, after the images */
export function withFiles(kinds = REVIEW_SESSION.files.kinds, data = REVIEW_DATA) {
  const { group, step } = REVIEW_SESSION.files
  const images = data.steps.find((entry) => entry.images).group
  const groups = data.groups.flatMap((entry) => (entry.id === images ? [entry, group] : [entry]))
  return { ...data, groups, steps: [...data.steps, { ...step, files: kinds }] }
}
/* the files' kinds with what stood in them */
export const FILES_WITH_TEXT = REVIEW_SESSION.files.kinds.map((kind) => ({ ...kind, contents: REVIEW_SESSION.files.contents[kind.id] }))

/* the same review with the images the person attached, above the ones from tools; `count` makes more of them */
export function withOwnImages(data = REVIEW_DATA, count = REVIEW_SESSION.own.images.length) {
  const { step, images } = REVIEW_SESSION.own
  const own = Array.from({ length: count }, (_, index) => ({ ...(images[index] ?? images.at(-1)), id: `own-${index + 1}`, own: true, src: picture(200 + index) }))
  return { ...data, images: [...own, ...data.images], steps: data.steps.flatMap((entry) => (entry.images ? [step, entry] : [entry])) }
}

/* every place the common word is in, and the list of beds most of them stand in */
const { beds, written, step: wordStep } = REVIEW_SESSION.places
const word = REVIEW_SESSION.steps.find((step) => step.id === wordStep).text
const bedLine = (index) => [`${beds.before}${index + 1}${beds.then}`, `${beds.after}${(index % 28) + 1} May`]
const WORD_PLACES = [...written, ...Array.from({ length: beds.count }, (_, index) => {
  const [before, after] = bedLine(index)
  return { id: `bed-${index + 1}`, place: beds.place, at: beds.at, before, after }
})].sort((a, b) => a.at.turnIndex - b.at.turnIndex)
/* the same review where the person can choose among the common word's places */
export const withPlaces = (data = REVIEW_DATA, places = WORD_PLACES) => ({ ...data, steps: data.steps.map((step) => (step.id === wordStep ? { ...step, places, count: places.length } : step)) })
/* and everything at once, as a real session has it */
export const wholeReview = () => withFiles(FILES_WITH_TEXT, withOwnImages(withPlaces()))
/* a long review: many addresses of one kind, so its list folds */
export const longReview = (count) => ({
  ...REVIEW_DATA,
  steps: [...REVIEW_SESSION.steps.filter((step) => step.group !== 'emails'), ...Array.from({ length: count }, (_, index) => ({ id: `grower-${index + 1}`, group: 'emails', text: `grower${index + 1} (at) mossgate.example`, place: 'user #2', at: { turnIndex: 4 } }))],
})

const turns = REVIEW_SESSION.turns.map(({ tool, ...turn }) => ({
  depth: 0,
  annotations: [],
  tokens: { in: 0, out: 0 },
  ...(turn.role === Role.Assistant ? { provider: 'claude-code' } : {}),
  ...turn,
  toolCalls: tool ? [{ kind: 'execute', group: 'other', ...tool, ...(tool.id === beds.at.toolId ? { output: `${tool.output}\n${Array.from({ length: beds.count }, (_, index) => bedLine(index).join(word)).join('\n')}` } : {}) }] : [],
}))
export const REVIEW_TRANSCRIPT = {
  session: { id: REVIEW_SESSION.session.id, harness: 'claude-code', title: REVIEW_SESSION.session.title, startTime: '', endTime: '', durationMins: 41, totalTokens: 0, tokensIn: 0, tokensOut: 0, turnCount: turns.length, toolCallCount: turns.filter((turn) => turn.toolCalls.length).length, project: 'seed-planner' },
  turns,
  toolCallsById: new Map(turns.flatMap((turn) => turn.toolCalls.map((call) => [call.id, call]))),
  diffs: [],
  files: [],
  tasks: [],
  highlights: [],
  filterIndex: { toolGroupCounts: { edits: 0, bash: 1, read: 0, search: 0, fetch: 0, tasks: 0, other: 3 }, annotationsByTurn: {}, tags: [], tagCounts: {}, totalTurns: turns.length },
  analytics: { phases: [], scorecardBands: [], patternAnnotations: [] },
}
