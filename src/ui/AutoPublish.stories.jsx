import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { AutoPublishReport, AutoPublishSetting, AutoPublishWarning, TakeBackDialog } from './AutoPublish.jsx'
import Button from './Button.jsx'
import Checkbox from './Checkbox.jsx'
import { Field } from './Input.jsx'
import { TakeBack } from './privacy-review-values.js'
import { ReviewLabel } from './privacy-review-words.js'
import { frame } from './story-frame.jsx'
import { REVIEW_SESSION } from '../mockups/inuse/privacy-review-fixture.js'

/* in use/Automatic publishing: the rule in settings, the warning before it is turned on, and the
   report on home with a way to take a session back. */
const meta = {
  title: 'in use/Automatic publishing',
  component: AutoPublishReport,
  tags: ['autodocs'],
  parameters: { layout: 'padded', controls: { include: [] } },
  decorators: frame('wide'),
}
export default meta

const { session: { repository }, collectives, report } = REVIEW_SESSION
const names = collectives.map((collective) => collective.name)

function Setting({ start = false }) {
  const [on, setOn] = useState(start)
  const [asking, setAsking] = useState(false)
  return (
    <>
      <AutoPublishSetting repository={repository} collectives={names} on={on} onTurnOff={() => setOn(false)}>
        <Field label="git remote">{({ id }) => <input id={id} className="input is-input" readOnly value={`github.com:${repository}`} />}</Field>
        <div role="group" aria-label="publish to" style={{ display: 'grid', gap: 'var(--sp-2)' }}><span className="label">publish to</span>{collectives.map((collective) => <Checkbox key={collective.id} defaultChecked>{collective.name}, {collective.members} members</Checkbox>)}</div>
        <Button type="button" variant="primary" onClick={() => setAsking(true)}>save rule</Button>
      </AutoPublishSetting>
      <AutoPublishWarning open={asking} onClose={() => setAsking(false)} repository={repository} collectives={collectives} onTurnOn={() => { setAsking(false); setOn(true) }} />
    </>
  )
}
export const SettingOff = { name: 'settings, before it is on', render: () => <Setting /> }
export const SettingOn = { name: 'settings, on', render: () => <Setting start /> }
export const Warning = {
  name: 'the warning',
  render: () => <AutoPublishWarning open onClose={fn()} repository={repository} collectives={collectives} onTurnOn={fn()} />,
}
export const WarningTyped = {
  name: 'the warning, the name typed',
  render: () => <AutoPublishWarning open onClose={fn()} repository={repository} collectives={collectives} onTurnOn={fn()} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const field = await page.findByRole('textbox')
    const button = page.getByRole('button', { name: ReviewLabel.TurnOn })
    await expect(button).toBeDisabled()
    await userEvent.type(field, repository)
    await waitFor(() => expect(button).toBeEnabled())
  },
}

function Report({ sessions: start }) {
  const [sessions, setSessions] = useState(start)
  const [dismissed, setDismissed] = useState(false)
  const [taking, setTaking] = useState(null)
  const mark = (id, taken) => setSessions((items) => items.map((item) => (item.id === id ? { ...item, taken } : item)))
  return (
    <>
      <AutoPublishReport repository={repository} time={report.time} collectives={names} sessions={sessions} onLook={fn()} onTakeBack={setTaking} onUndo={(id) => mark(id, undefined)} settingsHref="#settings" dismissed={dismissed} onDismiss={setDismissed} />
      <TakeBackDialog open={taking !== null} onClose={() => setTaking(null)} title={sessions.find((item) => item.id === taking)?.title ?? ''} collectives={names.length} readers={report.readers} since={report.time} onTakeBack={(how) => { mark(taking, how); setTaking(null) }} />
    </>
  )
}
export const HomeReport = { name: 'home, a possible password went out', render: () => <Report sessions={report.sessions} /> }
export const HomeReportCalm = { name: 'home, nothing of that kind went out', render: () => <Report sessions={report.sessions.filter((item) => !item.found && !item.checking)} /> }
export const HomeReportTaken = { name: 'home, sessions taken back', render: () => <Report sessions={report.sessions.map((item, index) => ({ ...item, taken: [TakeBack.Remove.wire, TakeBack.Delete.wire][index] }))} /> }
export const HomeReportDismissed = { name: 'home, dismissed', render: () => <AutoPublishReport repository={repository} time={report.time} collectives={names} sessions={report.sessions} onTakeBack={fn()} dismissed onDismiss={fn()} /> }
export const TakingBack = {
  name: 'taking one back',
  render: () => <TakeBackDialog open onClose={fn()} title={report.sessions[0].title} collectives={names.length} readers={report.readers} since={report.time} onTakeBack={fn()} />,
}
