// @ts-check
/* What a session was about, counted in the page: the files its prompts touched, the commands they
   ran, and the words and code names they used. Every graph draws these same topics, so a pick in one
   means the same thing in the next. No model reads the text and nothing is sent anywhere. */

import { closed } from '../../closed-value.js'
import { commandName, stepCells } from '../insight.js'
import { ToolGroup } from '../view-model.js'
import { callFailed } from '../work-summary.js'
import { STOP_WORDS } from './stop-words.js'

/** @typedef {import('../insight.js').SessionStep} SessionStep */
/** @typedef {import('../insight.js').SessionInsight} SessionInsight */

const TopicKindValues = Object.freeze({
  File: closed('file', 'files'),
  Command: closed('command', 'commands'),
  Tool: closed('tool', 'tools'),
  Name: closed('name', 'code names'),
  Word: closed('word', 'words'),
  Phase: closed('phase', 'phases'),
  Part: closed('part', 'turns'),
})

/** @typedef {(typeof TopicKindValues)[keyof typeof TopicKindValues]} TopicKind */
export const TopicKind = TopicKindValues

/**
 * How often one step used a topic.
 * @typedef {object} TopicUse
 * @property {number} times
 * @property {number} edits
 * @property {number} failed
 */

/**
 * Something the session came back to, and the steps it came back in.
 * @typedef {object} Topic
 * @property {string} id
 * @property {TopicKind} kind
 * @property {string} label
 * @property {string} title   the whole name when `label` is shortened
 * @property {SessionStep[]} steps   in session order
 * @property {Map<string, TopicUse>} uses  by step id
 */

/**
 * One tool or command running right after another.
 * @typedef {object} Handover
 * @property {string} from  a topic id
 * @property {string} to    a topic id
 * @property {number} times
 * @property {SessionStep[]} steps
 * @property {boolean} afterFailure  the first one had failed
 */

/**
 * @typedef {object} SessionTopics
 * @property {SessionStep[]} steps
 * @property {Topic[]} files      most used first, like every list here
 * @property {Topic[]} commands
 * @property {Topic[]} names
 * @property {Topic[]} words
 * @property {Topic[]} phases     in session order; equal parts of the session when it has no phases
 * @property {Topic[]} tools      commands by name and every other tool, in the order they first ran
 * @property {Handover[]} handovers
 */

/** A session without phases is told in this many parts. */
const PARTS = 6
/* a pasted log is not what the prompt asks about, and it would drown every other word */
const PROMPT_LIMIT = 4000
const CODE_NAME = /\b(?:[a-z][a-z0-9]*(?:[A-Z][a-z0-9]+)+|[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+|[a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g
const NOISE = /```[\s\S]*?(?:```|$)|https?:\/\/\S+|\S*[/\\]\S+/g
/** @type {{ segment: (text: string) => Iterable<{ segment: string, isWordLike?: boolean }> } | null} */
const segmenter = 'Segmenter' in Intl ? new (/** @type {any} */ (Intl).Segmenter)(undefined, { granularity: 'word' }) : null
/** Words as the reader's language splits them; a browser without the splitter gets runs of letters. @param {string} text */
const wordsOf = (text) => (segmenter ? [...segmenter.segment(text)].filter((part) => part.isWordLike).map((part) => part.segment) : text.match(/\p{L}[\p{L}\p{M}']*/gu) ?? [])

/** @param {string} prompt @returns {{ names: string[], words: string[] }} */
export function promptWords(prompt) {
  /** @type {string[]} */
  const names = []
  const text = prompt.slice(0, PROMPT_LIMIT).replace(NOISE, ' ').replace(CODE_NAME, (name) => { names.push(name); return ' ' })
  /** @type {string[]} */
  const words = []
  for (const part of wordsOf(text)) {
    const word = part.toLowerCase()
    if (/\p{L}{2}/u.test(word) && !/\d/.test(word) && !STOP_WORDS.has(word) && (word.length > 2 || /[^\p{Script=Latin}]/u.test(word))) words.push(word)
  }
  return { names, words }
}

/** Collects topics by id, keeping one use per step. */
class TopicIndex {
  /** @param {TopicKind} kind */
  constructor(kind) {
    this.kind = kind
    /** @type {Map<string, Topic>} */
    this.topics = new Map()
  }

  /** @param {SessionStep} step @param {string} key @param {{ label?: string, times?: number, edits?: number, failed?: number }} use */
  add(step, key, { label = key, times = 1, edits = 0, failed = 0 } = {}) {
    let topic = this.topics.get(key)
    if (!topic) {
      topic = { id: `${this.kind.wire}:${key}`, kind: this.kind, label, title: key, steps: [], uses: new Map() }
      this.topics.set(key, topic)
    }
    const use = topic.uses.get(step.id)
    if (use) { use.times += times; use.edits += edits; use.failed += failed; return }
    topic.steps.push(step)
    topic.uses.set(step.id, { times, edits, failed })
  }

  /** Most steps first; the order of first use breaks a tie. */
  ranked() { return [...this.topics.values()].sort((a, b) => b.steps.length - a.steps.length) }
}

/** "tests" is counted with "test" when the prompts use both. @param {TopicIndex} index */
function foldPlurals(index) {
  for (const [word, topic] of index.topics) {
    const singular = word.endsWith('s') ? index.topics.get(word.slice(0, -1)) : undefined
    if (!singular) continue
    for (const step of topic.steps) index.add(step, singular.title, { times: topic.uses.get(step.id)?.times })
    singular.steps.sort((a, b) => a.turn - b.turn)
    index.topics.delete(word)
  }
}

/** @param {Topic[]} files @returns {Topic[]} */
const withFolders = (files) => files.map((file) => {
  const parts = file.title.split('/').filter(Boolean)
  const leaf = parts[parts.length - 1] ?? file.title
  const shared = files.some((other) => other !== file && other.title.split('/').pop() === leaf)
  return { ...file, label: shared ? parts.slice(-2).join('/') : leaf }
})

/**
 * @param {SessionInsight} insight
 * @returns {SessionTopics}
 */
export function sessionTopics(insight) {
  const files = new TopicIndex(TopicKind.File)
  const commands = new TopicIndex(TopicKind.Command)
  const names = new TopicIndex(TopicKind.Name)
  const words = new TopicIndex(TopicKind.Word)
  const phases = new TopicIndex(TopicKind.Phase)
  const parts = new TopicIndex(TopicKind.Part)
  const tools = new TopicIndex(TopicKind.Tool)
  /** @type {Map<string, Handover>} */
  const handovers = new Map()
  /** @type {{ id: string, failed: boolean } | null} */
  let previous = null

  for (const step of insight.steps) {
    if (step.phase) phases.add(step, step.phase, { failed: step.failed })
    for (const use of step.files) files.add(step, use.path, { times: use.edits + use.reads + use.failed, edits: use.edits, failed: use.failed })
    const said = promptWords(step.prompt)
    for (const name of said.names) names.add(step, name)
    for (const word of said.words) words.add(step, word)
    for (const call of step.turns.flatMap((turn) => turn.toolCalls ?? [])) {
      const failed = callFailed(call)
      const args = /** @type {{ command?: unknown } | undefined} */ (call.args && typeof call.args === 'object' ? call.args : undefined)
      const command = call.group === ToolGroup.Bash ? commandName(args?.command) : null
      const id = command ?? call.name
      if (command) commands.add(step, command, { failed: failed ? 1 : 0 })
      tools.add(step, id, { failed: failed ? 1 : 0 })
      if (previous) {
        const key = JSON.stringify([previous, id])
        const handover = handovers.get(key) ?? { from: `tool:${previous.id}`, to: `tool:${id}`, times: 0, steps: [], afterFailure: previous.failed }
        handover.times += 1
        if (handover.steps[handover.steps.length - 1] !== step) handover.steps.push(step)
        handovers.set(key, handover)
      }
      previous = { id, failed }
    }
  }
  foldPlurals(words)
  for (const cell of stepCells(insight.steps, PARTS)) for (const step of cell.steps) parts.add(step, cell.range || 'start', { failed: step.failed })
  // a word of one prompt is what that prompt said, not what the session kept coming back to
  const repeated = (/** @type {Topic} */ topic) => topic.steps.length > 1
  return {
    steps: insight.steps,
    files: withFolders(files.ranked()),
    commands: commands.ranked(),
    names: names.ranked().filter(repeated),
    words: words.ranked().filter(repeated),
    phases: [...(phases.topics.size > 1 ? phases : parts).topics.values()],
    tools: [...tools.topics.values()],
    handovers: [...handovers.values()].sort((a, b) => b.times - a.times),
  }
}

/** The time of the prompts a topic came up in; 0 when any of them has no time, because the sum of the
    others would read as the whole. @param {Topic} topic */
export const topicMs = (topic) => (topic.steps.every((step) => step.durationMs) ? topic.steps.reduce((sum, step) => sum + (step.durationMs ?? 0), 0) : 0)

/**
 * What the files are compared by: the time of their prompts when every one of those has a time, or
 * the number of prompts. One unit for all of them, so no file is measured in another one's.
 * @param {Topic[]} files
 * @returns {{ timed: boolean, of: (file: Topic) => number }}
 */
export function fileEffort(files) {
  const timed = files.length > 0 && files.every((file) => topicMs(file) > 0)
  return { timed, of: (file) => (timed ? topicMs(file) : file.steps.length) }
}

/** @param {Topic} topic @param {keyof TopicUse} key */
export const topicTotal = (topic, key) => [...topic.uses.values()].reduce((sum, use) => sum + use[key], 0)

/** @param {SessionTopics} topics @param {string | null} id @returns {Topic | null} */
export const findTopic = (topics, id) => (id === null ? null : [topics.files, topics.commands, topics.tools, topics.names, topics.words, topics.phases].flat().find((topic) => topic.id === id) ?? null)
