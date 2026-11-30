import { expect } from 'storybook/test'
import TaskBody from './TaskBody.jsx'
import { frame } from '../story-frame.jsx'

/* TaskBody story. CSF3, title 'in use/transcript/TaskBody'. The task / subagent body renders
   the cooked ToolCallVM args (subagent + description + prompt) and the result behind a toggle.
   Rows are render-when-present, so a sparse wire task degrades cleanly. */

const task = {
  id: 'k1',
  name: 'Task',
  kind: 'other',
  group: 'tasks',
  preview: 'verify exports',
  args: {
    subagent_type: 'researcher',
    description: 'verify every lifted primitive resolves from the barrel',
    prompt:
      'Check the transcript sub-barrel re-exports TurnCard, Thinking, Markdown, TranscriptToolCall, ToolBody, TaskBody, and DiffEntryCard.',
  },
  output: 'all primitives resolve from @peasant-labs/fairtrade/ui.',
}

const meta = {
  title: 'in use/transcript/TranscriptTaskBody',
  component: TaskBody,
  tags: ['autodocs'],
  decorators: frame('wide'),
}
export default meta

export const Default = { args: { tool: task } }

// a sparse wire task (only a subagent + description) — owner / explicit status absent.
export const Sparse = {
  args: {
    tool: { id: 'k2', name: 'Task', kind: 'other', group: 'tasks', preview: 'sweep', args: { subagent_type: 'verifier', description: 'sweep the build' }, output: 'done' },
  },
}

// later-arriving child-session detail slot filled after paint.
export const WithChildDetail = {
  args: {
    tool: task,
    childDetail: {
      sessionId: '3c4f6b20-1d7a-4b92-8e1a-9a0b1c2d3e4f',
      title: 'Verify transcript barrel exports',
      turnCount: 14,
      status: 'completed',
      href: '/sessions/3c4f6b20-1d7a-4b92-8e1a-9a0b1c2d3e4f',
    },
  },
  play: async ({ canvasElement }) => {
    const slot = canvasElement.querySelector('[data-child-detail]')
    await expect(slot).not.toBeNull()
    await expect(slot).toHaveTextContent('Verify transcript barrel exports')
    await expect(slot).toHaveTextContent('14 turns')
    await expect(slot).toHaveTextContent('completed')
    await expect(slot.querySelector('a.txn-child-link')).toHaveAttribute('href', '/sessions/3c4f6b20-1d7a-4b92-8e1a-9a0b1c2d3e4f')
  },
}
