// @ts-check
/* What a transcript says about itself, worked out in the page from the cooked view model: what each
   prompt led to, how the session ended, the files edited most and the commands run. The overview, the
   strip of prompts and the graphs all read this one result, so they never disagree.

   Everything here is counted, never judged. There is no outcome, no retry count and no time per phase:
   the recorded data does not support them. A caller that holds only part of a session must say so
   beside these numbers. */

import { shortNames } from './file-names.js'
import { Role } from '@peasant-labs/schema'
import { plainTextPreview } from './plain-text.js'
import { ToolGroup } from './view-model.js'
import { callFailed } from './work-summary.js'

/** @typedef {import('./view-model.js').TranscriptViewModel} TranscriptViewModel */
/** @typedef {import('./view-model.js').TurnVM} TurnVM */
/** @typedef {import('./view-model.js').ToolCallVM} ToolCallVM */

/**
 * How one step used one file.
 * @typedef {object} FileUse
 * @property {string} path
 * @property {number} edits   edits and writes that went through
 * @property {number} reads
 * @property {number} failed  edits and writes that failed
 */

/**
 * One prompt and everything up to the next one.
 * @typedef {object} SessionStep
 * @property {string} id
 * @property {string | null} label  the prompt's own number, or null when the session opens without a prompt
 * @property {number} turn          the first turn's index, where a jump lands
 * @property {string} prompt        the prompt as shown, empty when there is none
 * @property {TurnVM[]} turns
 * @property {number} [durationMs]
 * @property {number} edits
 * @property {number} commands
 * @property {number} calls
 * @property {number} failed
 * @property {FileUse[]} files
 * @property {string | null} phase  the label of the phase the step starts in
 */

/**
 * One command name, with how often it ran and where it failed.
 * @typedef {object} CommandTotal
 * @property {string} name
 * @property {number} runs
 * @property {SessionStep[]} failedIn  each step it failed in, once
 */

/**
 * One edited file over the whole session.
 * @typedef {object} EditedFile
 * @property {string} path
 * @property {string} leaf  the file's name, with its folder when two edited files share the name
 * @property {number} edits
 */

/**
 * @typedef {object} SessionInsight
 * @property {SessionStep[]} steps
 * @property {{ label: string | null, steps: SessionStep[] }[]} groups  consecutive steps of one phase
 * @property {{ edits: number, files: number, commands: number, failed: number }} counts
 * @property {EditedFile[]} files        most edits first
 * @property {CommandTotal[]} commands   most runs first
 * @property {{ turn: number, label: string, text: string } | null} ending  the last reply with words
 */

/** Programs whose first argument is a command of its own, so `git commit` and `git push` stay apart. */
const WITH_SUBCOMMANDS = new Set(['git', 'gh', 'go', 'cargo', 'npm', 'pnpm', 'yarn', 'bun', 'deno', 'npx', 'docker', 'kubectl', 'make', 'just', 'nix', 'brew', 'uv', 'poetry', 'pip', 'terraform', 'dotnet', 'mvn', 'gradle', 'swift', 'zig', 'mix', 'bundle', 'composer', 'systemctl', 'aws', 'gcloud'])
/** Subcommands that only pass on the next word: `pnpm run build` is about `build`. */
const PASSES_ON = new Set(['run', 'exec', 'x', 'dlx'])
/** A leading `cd somewhere &&` moves; the command is what follows. The folder may be quoted. */
const FOLDER_CHANGE = /^cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;)\s*/
const SETTING = /^[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+/
const PLAIN_WORD = /^[A-Za-z][\w:.-]*$/

/**
 * The name a recorded command is counted under: the program, and its subcommand when it has them.
 * It reads the first command of a chain, which is what the reader sees in the row.
 * @param {unknown} command
 * @returns {string | null}
 */
export function commandName(command) {
  if (typeof command !== 'string') return null
  let rest = command.trim()
  for (let match = FOLDER_CHANGE.exec(rest); match; match = FOLDER_CHANGE.exec(rest)) rest = rest.slice(match[0].length)
  for (let match = SETTING.exec(rest); match; match = SETTING.exec(rest)) rest = rest.slice(match[0].length)
  const words = rest.split(/[;&|\n]/, 1)[0].trim().split(/\s+/)
  const program = words[0]?.split('/').filter(Boolean).pop()
  if (!program) return null
  if (!WITH_SUBCOMMANDS.has(program)) return program
  const parts = [program]
  for (const word of words.slice(1)) {
    if (!PLAIN_WORD.test(word)) break
    parts.push(word)
    if (!PASSES_ON.has(word)) break
  }
  return parts.join(' ')
}

/** @param {ToolCallVM} call */
const commandOf = (call) => {
  const args = /** @type {{ command?: unknown } | undefined} */ (call.args && typeof call.args === 'object' ? call.args : undefined)
  return commandName(args?.command)
}

/** @param {string} path @param {number} [parts] */
const tailOf = (path, parts = 1) => path.split('/').filter(Boolean).slice(-parts).join('/') || path

/** @param {TurnVM[]} turns @returns {FileUse[]} */
function fileUses(turns) {
  /** @type {Map<string, FileUse>} */
  const uses = new Map()
  for (const turn of turns) {
    for (const call of turn.toolCalls ?? []) {
      if (!call.filePath || (call.group !== ToolGroup.Edits && call.group !== ToolGroup.Read)) continue
      const use = uses.get(call.filePath) ?? { path: call.filePath, edits: 0, reads: 0, failed: 0 }
      if (call.group === ToolGroup.Read) use.reads += 1
      else if (callFailed(call)) use.failed += 1
      else use.edits += 1
      uses.set(call.filePath, use)
    }
  }
  return [...uses.values()]
}

/**
 * The session's steps, one per prompt. They follow the view model's task groups; a leading run of
 * harness bookkeeping is no step.
 * @param {TranscriptViewModel} viewModel
 * @returns {SessionStep[]}
 */
export function sessionSteps(viewModel) {
  const byIndex = new Map(viewModel.turns.map((turn) => [turn.index, turn]))
  const phases = viewModel.analytics?.phases ?? []
  /** @type {SessionStep[]} */
  const steps = []
  const tasks = viewModel.tasks ?? []
  /* Work recorded before the first prompt, or in a session with none, belongs to no task. It is still
     work the session did, so it opens the session as a step without a prompt. */
  const inTask = new Set(tasks.flatMap((task) => task.turnIndices))
  const loose = viewModel.turns.filter((turn) => !inTask.has(turn.index))
  const opensAt = loose.findIndex((turn) => turn.role !== Role.System)
  const spans = [
    ...(opensAt < 0 ? [] : [{ id: 'opening', prompt: null, durationMs: undefined, turns: loose.slice(opensAt) }]),
    ...tasks.map((task) => ({ id: task.id, prompt: task.displayPrompt ?? task.prompt, durationMs: task.durationMs, turns: /** @type {TurnVM[]} */ (task.turnIndices.map((index) => byIndex.get(index)).filter(Boolean)) })),
  ]
  for (const { turns, ...span } of spans) {
    const first = turns[0]
    if (!first) continue
    const prompted = span.prompt !== null && first.role === Role.User
    const calls = turns.flatMap((turn) => turn.toolCalls ?? [])
    const files = fileUses(turns)
    steps.push({
      id: span.id,
      label: prompted && !first.numberAbsent ? first.label : null,
      turn: first.index,
      prompt: prompted ? span.prompt ?? '' : '',
      turns,
      ...(span.durationMs ? { durationMs: span.durationMs } : {}),
      edits: calls.filter((call) => call.group === ToolGroup.Edits && !callFailed(call)).length,
      commands: calls.filter((call) => call.group === ToolGroup.Bash).length,
      calls: calls.length,
      failed: calls.filter(callFailed).length,
      files,
      phase: phases.find((phase) => phase.from <= first.index && first.index <= phase.to)?.label ?? null,
    })
  }
  return steps
}

/** @param {SessionStep[]} steps @returns {CommandTotal[]} */
function commandTotals(steps) {
  /** @type {Map<string, CommandTotal>} */
  const totals = new Map()
  for (const step of steps) {
    for (const call of step.turns.flatMap((turn) => turn.toolCalls ?? [])) {
      const name = call.group === ToolGroup.Bash ? commandOf(call) : null
      if (!name) continue
      const total = totals.get(name) ?? { name, runs: 0, failedIn: [] }
      total.runs += 1
      if (callFailed(call) && !total.failedIn.includes(step)) total.failedIn.push(step)
      totals.set(name, total)
    }
  }
  return [...totals.values()].sort((a, b) => b.runs - a.runs)
}

/** @param {SessionStep[]} steps @returns {EditedFile[]} */
function editedFiles(steps) {
  /** @type {Map<string, EditedFile>} */
  const files = new Map()
  for (const use of steps.flatMap((step) => step.files)) {
    if (use.edits === 0) continue
    const file = files.get(use.path) ?? { path: use.path, leaf: tailOf(use.path), edits: 0 }
    file.edits += use.edits
    files.set(use.path, file)
  }
  const names = shortNames([...files.keys()])
  return [...files.values()].sort((a, b) => b.edits - a.edits).map((file) => ({ ...file, leaf: names.get(file.path) ?? file.leaf }))
}

/**
 * Everything the viewer shows about a session as a whole.
 * @param {TranscriptViewModel} viewModel
 * @returns {SessionInsight}
 */
export function sessionInsight(viewModel) {
  const steps = sessionSteps(viewModel)
  /** @type {SessionInsight['groups']} */
  const groups = []
  for (const step of steps) {
    const last = groups[groups.length - 1]
    if (last && last.label === step.phase) last.steps.push(step)
    else groups.push({ label: step.phase, steps: [step] })
  }
  const files = editedFiles(steps)
  const sum = (/** @type {(step: SessionStep) => number} */ read) => steps.reduce((total, step) => total + read(step), 0)
  const reply = [...viewModel.turns].reverse().find((turn) => turn.role === Role.Assistant && turn.depth === 0 && plainTextPreview(turn.displayContent ?? turn.content) !== '')
  return {
    steps,
    groups,
    counts: { edits: sum((step) => step.edits), files: files.length, commands: sum((step) => step.commands), failed: sum((step) => step.failed) },
    files,
    commands: commandTotals(steps),
    ending: reply ? { turn: reply.index, label: reply.numberAbsent ? '' : reply.label, text: plainTextPreview(reply.displayContent ?? reply.content) } : null,
  }
}

/**
 * "#4", or "#4–9" for a run of steps. Empty when none of them is numbered.
 * @param {SessionStep[]} steps
 * @returns {string}
 */
export function stepRange(steps) {
  const labels = steps.map((step) => step.label).filter((label) => label !== null)
  if (labels.length === 0) return ''
  return labels.length === 1 ? `#${labels[0]}` : `#${labels[0]}–${labels[labels.length - 1]}`
}

/**
 * One cell of the strip of prompts.
 * @typedef {object} StripCell
 * @property {SessionStep[]} steps
 * @property {string} range
 * @property {number} failed
 */

/** @param {SessionStep[]} steps @param {number} size @returns {StripCell[]} */
function cellsOf(steps, size) {
  /** @type {StripCell[]} */
  const cells = []
  for (let at = 0; at < steps.length; at += size) {
    const shared = steps.slice(at, at + size)
    cells.push({ steps: shared, range: stepRange(shared), failed: shared.reduce((total, step) => total + step.failed, 0) })
  }
  return cells
}

/**
 * The steps in at most `limit` cells: one each, or neighbours sharing one.
 * @param {SessionStep[]} steps
 * @param {number} limit
 * @returns {StripCell[]}
 */
export const stepCells = (steps, limit) => cellsOf(steps, Math.max(1, Math.ceil(steps.length / Math.max(1, limit))))

/**
 * The strip's cells. Up to `limit` prompts get a cell each; past that, neighbours in one group
 * share a cell. A group never shares with the next one, so more groups than `limit` get a cell each.
 * @param {SessionInsight['groups']} groups
 * @param {number} limit
 * @returns {{ label: string | null, range: string, cells: StripCell[] }[]}
 */
export function stripCells(groups, limit) {
  const total = groups.reduce((sum, group) => sum + group.steps.length, 0)
  const longest = Math.max(1, ...groups.map((group) => group.steps.length))
  // every group rounds its cells up, so an even share can still be too many
  const needed = (/** @type {number} */ each) => groups.reduce((sum, group) => sum + Math.ceil(group.steps.length / each), 0)
  let size = Math.max(1, Math.ceil(total / limit))
  while (size < longest && needed(size) > limit) size += 1
  return groups.map((group) => ({ label: group.label, range: stepRange(group.steps), cells: cellsOf(group.steps, size) }))
}
