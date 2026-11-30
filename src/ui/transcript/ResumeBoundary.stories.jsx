import { expect, userEvent } from 'storybook/test'
import TranscriptResumeBoundary from './ResumeBoundary.jsx'
import { frame } from '../story-frame.jsx'

/* TranscriptResumeBoundary story. Renders the inline resume provenance boundary
   inside the single timeline before a row carrying `resumeBoundary`, naming the
   EarlierHistoryState and disclosing its explanation on demand. */

const meta = {
  title: 'in use/transcript/TranscriptResumeBoundary',
  component: TranscriptResumeBoundary,
  tags: ['autodocs'],
  decorators: frame('wide'),
}
export default meta

export const MigratedHistory = {
  args: { state: 'uncertain_migrated' },
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector('[data-resume-boundary="uncertain_migrated"]')
    const head = canvasElement.querySelector('button.txn-resume-head')
    const body = canvasElement.querySelector('.txn-resume-body')
    await expect(root).not.toBeNull()
    await expect(canvasElement.querySelector('.txn-resume-label')).toHaveTextContent('resumed session')
    await expect(canvasElement.querySelector('.txn-resume-state')).toHaveTextContent('migrated history')
    await expect(canvasElement.querySelector('.txn-resume-wire')).toHaveTextContent('(uncertain_migrated)')
    await expect(head).toHaveAttribute('aria-expanded', 'false')
    await expect(body).toHaveAttribute('hidden')
    await userEvent.click(head)
    await expect(head).toHaveAttribute('aria-expanded', 'true')
    await expect(body).not.toHaveAttribute('hidden')
  },
}

export const OwnershipUnresolved = {
  args: { state: 'uncertain_unresolved' },
}

export const OutlinePending = {
  args: { state: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-resume-boundary="outline"]')).not.toBeNull()
    await expect(canvasElement.querySelector('.txn-resume-label')).toHaveTextContent('resumed session')
  },
}

export const UnknownState = {
  args: { state: 'future_history_state' },
}
