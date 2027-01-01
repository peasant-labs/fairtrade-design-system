import { useState } from 'react'
import { Users } from 'lucide-react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { AutoPublishReport, AutoPublishSetting, AutoPublishWarning, UnshareDialog } from './AutoPublish.jsx'
import Button from './Button.jsx'
import Checkbox from './Checkbox.jsx'
import { Field } from './Input.jsx'
import { PublishDialog } from './Publish.jsx'
import { AutoPublishLeftOut, UnshareChoice } from './privacy-review-values.js'
import { ReviewLabel } from './privacy-review-words.js'
import { frame } from './story-frame.jsx'
import YAML from 'yaml'
import popups from '../../scripts/testdata/publish-review.yaml?raw'
import { REVIEW_SESSION } from '../mockups/inuse/privacy-review-fixture.js'

/* in use/Automatic publishing: the rule in settings, the warning before it is turned on, and the
   report on home with a way to unshare a session. */
const meta = {
  title: 'in use/Automatic publishing',
  component: AutoPublishReport,
  tags: ['autodocs'],
  parameters: { layout: 'padded', controls: { include: [] } },
  decorators: frame('wide'),
}
export default meta

const { session: { repository, title }, collectives, report, automatic } = REVIEW_SESSION
const names = collectives.map((collective) => collective.name)
const ten = YAML.parse(popups).popup.find((row) => row.name === 'ten collectives').collectives

function Setting({ start = false }) {
  const [on, setOn] = useState(start)
  const [asking, setAsking] = useState(false)
  return (
    <>
      <AutoPublishSetting repository={repository} collectives={names} on={on} onTurnOff={() => setOn(false)}>
        <Field label="git remote">{({ id }) => <input id={id} className="input is-input" readOnly value={`github.com:${repository}`} />}</Field>
        <div role="group" aria-label="publish to these collectives" style={{ display: 'grid', gap: 'var(--sp-2)' }}><span className="label">publish to these collectives</span>{collectives.map((collective) => <Checkbox key={collective.id} defaultChecked><span className="apb-collective"><Users aria-hidden="true" />{collective.name}, {collective.members} members</span></Checkbox>)}</div>
        <Button type="button" variant="primary" onClick={() => setAsking(true)}>save rule</Button>
      </AutoPublishSetting>
      <AutoPublishWarning open={asking} onClose={() => setAsking(false)} repository={repository} collectives={collectives} onTurnOn={() => { setAsking(false); setOn(true) }} />
    </>
  )
}
export const SettingOff = { name: 'settings, before it is on', render: () => <Setting /> }
export const SettingOn = { name: 'settings, on', render: () => <Setting start /> }
/* with the day it was turned on, the card says what happens with older sessions */
export const SettingSince = { name: 'settings, on, with older sessions', render: () => <AutoPublishSetting repository={repository} collectives={names} on since={automatic.since} onTurnOff={fn()} /> }
export const SettingTenCollectives = { name: 'settings, ten collectives', render: () => <AutoPublishSetting repository={repository} collectives={ten.map((item) => item.name)} on since={automatic.since} onTurnOff={fn()} /> }
export const SettingOwnHook = { name: 'settings, a hook of your own is in the way', render: () => <AutoPublishSetting repository={repository} collectives={names} ownHook={{ lines: automatic.lines }} onTurnOff={fn()} /> }

/* the publish popup, where automatic publishing is on but doesn't cover this session */
function Popup({ state = 'ready', ...rest }) {
  return (
    <PublishDialog
      open onClose={fn()} title={title} state={state} onRescan={fn()} onPublish={fn()}
      review={{ redacted: { count: 312, one: 'detail', many: 'details' }, remaining: [], started: true, reviewed: { redacted: 3, leftIn: 2, images: { included: 71 } }, onShowRedacted: fn(), onChange: fn() }}
      collectives={collectives} onToggleCollective={fn()} noticeHref="#privacy" {...rest}
    />
  )
}
const leftOut = (reason, rest) => ({ checked: false, onChange: fn(), leftOut: reason.wire, ...rest })
export const PopupEarlier = { name: 'popup, this session started before', render: () => <Popup autoPublish={leftOut(AutoPublishLeftOut.Earlier, { since: automatic.since })} /> }
export const PopupFolderUnknown = { name: 'popup, the repository isn’t known', render: () => <Popup autoPublish={leftOut(AutoPublishLeftOut.FolderUnknown)} /> }
export const PopupOwnHook = { name: 'popup, published, a hook of your own is in the way', render: () => <Popup state="done" done={{ url: 'https://village.example/t/frost-dates', collectives: names, ownHook: { settingsHref: '#settings' } }} /> }
export const Warning = {
  name: 'the warning',
  render: () => <AutoPublishWarning open onClose={fn()} repository={repository} collectives={collectives} onTurnOn={fn()} />,
}
export const WarningTenCollectives = { name: 'the warning, four of ten collectives', render: () => <AutoPublishWarning open onClose={fn()} repository={repository} collectives={ten.filter((item) => item.checked)} onTurnOn={fn()} /> }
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
  const [unsharing, setUnsharing] = useState(null)
  const mark = (id, unshared) => setSessions((items) => items.map((item) => (item.id === id ? { ...item, unshared } : item)))
  return (
    <>
      <AutoPublishReport repository={repository} time={report.time} collectives={names} sessions={sessions} onOpen={fn()} onUnshare={setUnsharing} onUndo={(id) => mark(id, undefined)} settingsHref="#settings" dismissed={dismissed} onDismiss={setDismissed} />
      <UnshareDialog open={unsharing !== null} onClose={() => setUnsharing(null)} title={sessions.find((item) => item.id === unsharing)?.title ?? ''} collectives={names.length} staysPublic={false} subagents={report.subagents} readers={report.readers} since={report.time} onUnshare={(how) => { mark(unsharing, how); setUnsharing(null) }} />
    </>
  )
}
export const HomeReport = { name: 'home, a possible password went out', render: () => <Report sessions={report.sessions} /> }
export const HomeReportCalm = { name: 'home, nothing of that kind went out', render: () => <Report sessions={report.sessions.filter((item) => !item.found && !item.checking)} /> }
export const HomeReportUnshared = { name: 'home, sessions unshared and deleted', render: () => <Report sessions={report.sessions.map((item, index) => ({ ...item, unshared: [UnshareChoice.Unshare.wire, UnshareChoice.Delete.wire][index] }))} /> }
export const HomeReportDismissed = { name: 'home, dismissed', render: () => <AutoPublishReport repository={repository} time={report.time} collectives={names} sessions={report.sessions} onUnshare={fn()} dismissed onDismiss={fn()} /> }
const unshare = { open: true, onClose: fn(), title: report.sessions[0].title, collectives: names.length, subagents: report.subagents, readers: report.readers, since: report.time, onUnshare: fn() }
export const Unsharing = { name: 'unsharing one', render: () => <UnshareDialog {...unshare} staysPublic={false} /> }
export const UnsharingPublic = { name: 'unsharing one that stays public', render: () => <UnshareDialog {...unshare} staysPublic /> }
export const Deleting = {
  name: 'unsharing one, delete chosen',
  render: () => <UnshareDialog {...unshare} staysPublic={false} />,
  play: async ({ canvasElement }) => {
    const [, remove] = await within(canvasElement.ownerDocument.body).findAllByRole('radio')
    await userEvent.click(remove)
    await waitFor(() => expect(remove).toBeChecked())
  },
}
