import { useMemo, useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import PrivacyReview from './PrivacyReview.jsx'
import ReviewTranscript from './ReviewTranscript.jsx'
import RedactedList from './RedactedList.jsx'
import { RedactedImage, ReviewImageDialog, ReviewImageGrid } from './ReviewImages.jsx'
import { FilesLeftOut } from './ReviewFiles.jsx'
import { SettingGroup, SettingRow } from './Settings.jsx'
import { AgentReviewButton, AgentReviewDialog } from './AgentReview.jsx'
import { PublishDialog } from './Publish.jsx'
import { ReviewChoice, ReviewPane } from './privacy-review-values.js'
import { ReviewLabel, fileAnswerName, leaveInName } from './privacy-review-words.js'
import { openStepById, reviewCounts, showPane, startReview } from './privacy-review.js'
import { frame } from './story-frame.jsx'
import { FILES_WITH_TEXT, REVIEW_DATA, REVIEW_REDACTED, REVIEW_SESSION, REVIEW_TRANSCRIPT, longReview, reviewImages, wholeReview, withFiles, withOwnImages, withPlaces, withSuggestions } from '../mockups/inuse/privacy-review-fixture.js'

/* in use/Privacy review: the step-by-step review before publishing. Each story holds the person's
   review the way a host would, over one invented session (scripts/testdata/privacy-review-data.yaml).
   A story opens in one state and works from there. */
const meta = {
  title: 'in use/Privacy review',
  component: PrivacyReview,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen', controls: { include: [] } },
}
export default meta

const redact = { choice: ReviewChoice.Redact.wire }
const leave = { choice: ReviewChoice.LeaveIn.wire }
const everyImage = REVIEW_DATA.images.map((image) => image.id)
const REVIEWED = { s1: redact, s2: leave, m1: redact, m2: redact, l1: leave }
const { session, categories, prompt } = REVIEW_SESSION

function Review({ data = REVIEW_DATA, start, phone, agent, height = '100vh', width = '100%' }) {
  const [value, setValue] = useState(() => startReview(start))
  return (
    <div style={{ blockSize: height, inlineSize: width, maxInlineSize: '100%' }}>
      <PrivacyReview
        data={data}
        value={value}
        onChange={setValue}
        messages={session.messages}
        categories={categories}
        agent={{ brand: 'claude', onAsk: fn(), onStopWaiting: fn(), ...agent }}
        onContinue={fn()}
        phone={phone}
        renderTranscript={(props) => <ReviewTranscript viewModel={REVIEW_TRANSCRIPT} {...props} />}
      />
    </div>
  )
}

export const Start = { name: 'nothing decided yet', render: () => <Review /> }
export const PartWay = {
  name: 'part way, two passwords done',
  render: () => <Review start={{ answers: { s1: { ...redact, always: true }, s2: leave } }} />,
}
export const Finished = {
  name: 'everything reviewed',
  render: () => <Review start={{ answers: REVIEWED, images: { reviewed: everyImage, redacted: everyImage.slice(0, 7) } }} />,
}
/* the step's place is inside a tool result further down: it is opened, scrolled to and marked */
export const CommonWord = {
  name: 'a common word',
  render: () => <Review start={{ answers: { s1: redact }, openId: 's2' }} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const mark = canvasElement.querySelector('.prv-mark-open')?.getBoundingClientRect()
      const pane = canvasElement.querySelector('.prv-tx').getBoundingClientRect()
      expect(mark).toBeDefined()
      expect(mark.top).toBeGreaterThanOrEqual(pane.top)
      expect(mark.bottom).toBeLessThanOrEqual(pane.bottom)
      expect(mark.width).toBeGreaterThan(0)
    }, { timeout: 5000 })
  },
}
/* a word in many places: redact all, leave all in, or choose among them */
const chosenPlaces = { ...redact, leftIn: withPlaces().steps.find((step) => step.id === 's2').places.map((spot) => spot.id).filter((id) => !['pin', 'note', 'valley'].includes(id)) }
export const ManyPlaces = { name: 'a word in many places', render: () => <Review data={withPlaces()} start={{ answers: { s1: redact }, openId: 's2' }} /> }
export const ChoosePlaces = {
  name: 'a word in many places, choosing',
  render: () => <Review data={withPlaces()} start={{ answers: { s1: redact }, openId: 's2' }} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: ReviewLabel.Choose }))
    const boxes = () => [...canvasElement.querySelectorAll('.prv-place input')]
    await waitFor(() => expect(boxes().map((box) => box.checked).indexOf(true)).toBe(0))
    /* the keyboard on a row brings its place up, in another tool result */
    await userEvent.click(canvasElement.querySelector('.prv-places [aria-expanded]'))
    boxes().at(-2).focus()
    await waitFor(() => {
      const mark = canvasElement.querySelector('.prv-mark-open')?.getBoundingClientRect()
      const pane = canvasElement.querySelector('.prv-tx').getBoundingClientRect()
      expect(canvasElement.querySelectorAll('.prv-mark-open')).toHaveLength(1)
      expect(mark.top).toBeGreaterThanOrEqual(pane.top)
      expect(mark.bottom).toBeLessThanOrEqual(pane.bottom)
    }, { timeout: 5000 })
  },
}
export const PlacesChosen = { name: 'a word in many places, a finished line', render: () => <Review data={withPlaces()} start={{ answers: { s1: redact, s2: chosenPlaces } }} /> }
/* pointing at the open step draws a line to its place */
export const PointedAt = {
  name: 'pointing at the open step',
  render: () => <Review />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.prv-mark-open')).not.toBeNull(), { timeout: 5000 })
    /* a phone draws no line */
    if (canvasElement.querySelector('.is-phone')) return
    await userEvent.hover(canvasElement.querySelector('.prv-card'))
    await waitFor(() => expect(canvasElement.querySelector('.prv-leader > polyline')).not.toBeNull())
  },
}
export const AlwaysQuestion = {
  name: 'redact in all future transcripts, the question',
  render: () => <Review />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(within(canvasElement).getByRole('checkbox', { name: ReviewLabel.Always }))
    await waitFor(() => expect(page.getByRole('dialog', { name: ReviewLabel.AlwaysQuestion })).toBeVisible())
  },
}
export const AlwaysQuestionCommonWord = {
  name: 'redact in all future transcripts, a common word',
  render: () => <Review start={{ openId: 's2' }} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(within(canvasElement).getByRole('checkbox', { name: ReviewLabel.Always }))
    await waitFor(() => expect(page.getByRole('button', { name: ReviewLabel.OnlyHere })).toBeVisible())
  },
}
/* 60 characters with nowhere to break */
const LONG_WORD = 'thyme_rosemary_lavender_marigold_nasturtium_borage_chamomile'
export const AlwaysQuestionLongWord = {
  name: 'redact in all future transcripts, a long word',
  render: () => <Review data={{ ...REVIEW_DATA, steps: REVIEW_DATA.steps.map((step) => (step.id === 's1' ? { ...step, text: LONG_WORD } : step)) }} />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(within(canvasElement).getByRole('checkbox', { name: ReviewLabel.Always }))
    const dialog = await page.findByRole('dialog', { name: ReviewLabel.AlwaysQuestion })
    await waitFor(() => expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth))
  },
}
export const RedactedInPlace = {
  name: 'a redacted piece in the transcript',
  render: () => <Review start={{ answers: { s1: redact }, openId: 's1' }} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.prv-tx')).toHaveTextContent('rain-barrel-73 [redacted]'))
    await waitFor(() => expect(canvasElement.querySelector('.prv-mark-open')).not.toBeNull())
  },
}
export const Images = { name: 'the images step', render: () => <Review start={{ answers: { s1: redact, s2: redact }, openId: 'img' }} /> }
export const ImagesOneByOne = {
  name: 'the images, one by one',
  render: () => <Review start={{ answers: { s1: redact, s2: redact }, openId: 'img', pane: ReviewPane.Images.wire, images: { reviewed: [], redacted: ['img-3', 'img-9', 'img-10'] } }} />,
}
export const OwnImages = { name: 'images you attached', render: () => <Review data={withOwnImages()} start={{ answers: { s1: redact, s2: redact }, openId: 'own' }} /> }
export const OwnImagesDecided = { name: 'images you attached, included, and none from tools', render: () => <Review data={withOwnImages()} start={{ answers: { s1: redact, s2: redact }, images: { reviewed: ['own-1', 'own-2', 'own-3', ...everyImage], redacted: ['own-2', ...everyImage] } }} /> }
export const ManyImages = {
  name: 'one thousand images',
  render: () => <Review data={{ ...REVIEW_DATA, images: reviewImages(1000) }} start={{ openId: 'img', pane: ReviewPane.Images.wire }} />,
}
/* the instruction and memory files the agent loaded, one item with a choice for each kind */
const { kinds, long } = REVIEW_SESSION.files
const [instructions, memory] = kinds
const bySettings = (choice) => kinds.map((kind) => ({ ...kind, setting: choice.wire }))
export const Files = { name: 'files the agent loaded', render: () => <Review data={withFiles()} start={{ answers: { s1: redact, s2: redact }, images: { reviewed: everyImage, redacted: [] } }} /> }
export const FilesShown = {
  name: 'files the agent loaded, shown in the transcript',
  render: () => <Review data={withFiles(FILES_WITH_TEXT)} start={{ answers: { [instructions.id]: leave }, openId: 'files' }} />,
  play: async ({ canvasElement }) => {
    const [file] = await waitFor(() => { const found = canvasElement.querySelectorAll('.prv-file'); expect(found).toHaveLength(3); return found })
    await expect(file).not.toHaveTextContent('cold hands')
    await userEvent.click(file.querySelector('[aria-expanded]'))
    await waitFor(() => expect(file).toHaveTextContent('cold hands'))
  },
}
export const FilesDecided = {
  name: 'files the agent loaded, both decided',
  render: () => <Review data={withFiles()} start={{ answers: { s1: redact, s2: redact, [instructions.id]: leave, [memory.id]: redact }, images: { reviewed: everyImage, redacted: [] }, openId: 'files' }} />,
}
export const FilesFolded = {
  name: 'files the agent loaded, a finished line',
  render: () => <Review data={withFiles()} start={{ answers: { s1: redact, s2: redact, [instructions.id]: leave, [memory.id]: redact }, images: { reviewed: everyImage, redacted: [] } }} />,
}
export const FilesBySettings = { name: 'files the agent loaded, left out by the settings', render: () => <Review data={withFiles(bySettings(ReviewChoice.Redact))} start={{ openId: 'files' }} /> }
export const FilesBySettingsFolded = { name: 'files the agent loaded, a finished line from the settings', render: () => <Review data={withFiles(bySettings(ReviewChoice.Redact))} /> }
export const FilesOneKind = { name: 'files the agent loaded, only memory', render: () => <Review data={withFiles([memory])} start={{ openId: 'files' }} /> }
export const FilesLong = {
  name: 'files the agent loaded, a long list',
  render: () => <Review data={withFiles([{ ...instructions, names: long }, memory])} start={{ openId: 'files' }} />,
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector('.prv-card')
    await userEvent.click(card.querySelector('[aria-expanded]'))
    await waitFor(() => expect(card).toHaveTextContent(long.at(-1)))
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth)
    if (canvasElement.querySelector('.is-phone')) return
    /* without the files' text the line goes to where they were loaded */
    await waitFor(() => expect(canvasElement.querySelector('.prv-leader > polyline')?.getAttribute('points').split(' ')).toHaveLength(4))
  },
}

export const AlreadyRedacted = { name: 'already redacted', render: () => <Review start={{ pane: ReviewPane.Redacted.wire, leftIn: ['r3'] }} /> }
export const AgentWaits = { name: 'waiting for the agent', render: () => <Review agent={{ waiting: true }} /> }
export const AgentStillReading = {
  name: 'continue while the agent still reads',
  render: () => <Review agent={{ waiting: true }} start={{ answers: REVIEWED, images: { reviewed: everyImage, redacted: [] } }} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: ReviewLabel.Continue }))
    await waitFor(() => expect(within(canvasElement.ownerDocument.body).getByRole('dialog', { name: ReviewLabel.StillReading })).toBeVisible())
  },
}
export const AgentFirst = { name: 'the first suggestion is here', render: () => <Review data={withSuggestions(1)} agent={{ waiting: true }} /> }
export const AgentSuggested = {
  name: 'steps suggested by the agent',
  render: () => <Review data={withSuggestions()} start={{ answers: REVIEWED, images: { reviewed: everyImage, redacted: [] } }} />,
}
export const AgentSuggestedImage = {
  name: 'an image suggested by the agent',
  render: () => <Review data={withSuggestions()} start={{ answers: REVIEWED, images: { reviewed: everyImage, redacted: [] }, openId: 'a3' }} />,
}
export const LongList = { name: 'a long list of steps', render: () => <Review data={longReview(24)} start={{ answers: { s1: redact, s2: leave }, openId: 'grower-9' }} /> }
export const NothingToReview = { name: 'nothing to review', render: () => <Review data={{ ...REVIEW_DATA, steps: [], images: [] }} /> }

/* the phone layout, by its own width */
const phoneStory = (name, props) => ({ name: `phone, ${name}`, render: () => <Review width="390px" height="min(844px, 100vh)" {...props} /> })
export const PhoneStep = phoneStory('one step at a time', {})
export const PhoneImages = phoneStory('the images one by one', { start: { openId: 'img', pane: ReviewPane.Images.wire, images: { reviewed: [], redacted: ['img-3'] } } })
export const PhonePlaces = {
  ...phoneStory('a word in many places, choosing', { data: withPlaces(), start: { openId: 's2' } }),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: ReviewLabel.Choose }))
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: ReviewLabel.DoneChoosing })).toBeVisible())
  },
}
export const PhoneOwnImages = phoneStory('images you attached', { data: withOwnImages(), start: { openId: 'own' } })
export const PhoneFiles = phoneStory('files the agent loaded', { data: withFiles(), start: { openId: 'files' } })
export const PhoneFilesFolded = {
  ...phoneStory('files the agent loaded, in the list', { data: withFiles(), start: { answers: { [instructions.id]: leave, [memory.id]: redact } } }),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: ReviewLabel.ShowAll }))
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: ReviewLabel.Continue })).toBeVisible())
  },
}
export const PhoneRedacted = phoneStory('already redacted', { start: { pane: ReviewPane.Redacted.wire, leftIn: ['r0'] } })
export const PhoneFinished = phoneStory('everything reviewed', { start: { answers: REVIEWED, images: { reviewed: everyImage, redacted: [] } } })
export const PhoneAllSteps = {
  ...phoneStory('all steps', { start: { answers: { s1: redact, s2: leave } } }),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: ReviewLabel.ShowAll }))
    await waitFor(() => expect(within(canvasElement).getByRole('button', { name: ReviewLabel.Continue })).toBeVisible())
  },
}

/* the parts by themselves, for a host that places them elsewhere */
function Grid({ images }) {
  const [redacted, setRedacted] = useState(['img-3'])
  const [open, setOpen] = useState(null)
  const change = (id, on) => setRedacted((ids) => (on ? [...ids, id] : ids.filter((entry) => entry !== id)))
  return (
    <div style={{ blockSize: '100vh' }}>
      <ReviewImageGrid images={images} redacted={redacted} onRedact={change} onOpen={setOpen} onBack={fn()} />
      <ReviewImageDialog images={images} openId={open} redacted={redacted} onRedact={change} onOpen={setOpen} onClose={() => setOpen(null)} />
    </div>
  )
}
export const ImageGrid = { name: 'part, the image grid', render: () => <Grid images={REVIEW_DATA.images} /> }
function Large({ start }) {
  const [redacted, setRedacted] = useState(start.redacted)
  const [open, setOpen] = useState(start.open)
  return <ReviewImageDialog images={REVIEW_DATA.images} openId={open} redacted={redacted} onRedact={(id, on) => setRedacted(on ? [id] : [])} onOpen={setOpen} onClose={fn()} />
}
export const LargeImage = { name: 'part, one image large', render: () => <Large start={{ open: 'img-9', redacted: [] }} /> }
export const LargeImageRedacted = { name: 'part, one image large, redacted', render: () => <Large start={{ open: 'img-9', redacted: ['img-9'] }} /> }
export const ImageUnavailable = { name: 'part, an image that cannot load', render: () => <ReviewImageDialog images={[{ id: 'gone', src: 'data:image/png;base64,AAAA' }]} openId="gone" redacted={[]} onRedact={fn()} onOpen={fn()} onClose={fn()} /> }
function List({ leftIn: start }) {
  const [leftIn, setLeftIn] = useState(start)
  return <div style={{ blockSize: '100vh' }}><RedactedList details={REVIEW_REDACTED} categories={categories} leftIn={leftIn} onLeaveIn={(id, on) => setLeftIn((ids) => (on ? [...ids, id] : ids.filter((entry) => entry !== id)))} onBack={fn()} /></div>
}
export const RedactedPart = { name: 'part, the already redacted list', render: () => <List leftIn={['r0', 'r3']} /> }
export const RedactedKeyQuestion = {
  name: 'part, leaving a key in asks first',
  render: () => <List leftIn={[]} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: leaveInName(REVIEW_REDACTED[0].text) }))
    await waitFor(() => expect(within(canvasElement.ownerDocument.body).getByRole('dialog', { name: ReviewLabel.KeyQuestion })).toBeVisible())
  },
}
export const ReaderSees = { name: 'part, what a reader sees for an image', decorators: frame('panel'), parameters: { layout: 'padded' }, render: () => <RedactedImage /> }
export const ReaderSeesFiles = {
  name: 'part, what a reader sees for files left out',
  decorators: frame('panel'),
  parameters: { layout: 'padded' },
  render: () => <div>{[[instructions], [memory], kinds, [{ ...instructions, names: long }]].map((files, index) => <FilesLeftOut key={index} files={files} />)}</div>,
}

/* the setting's words are a proposal for the host, which owns the row and its values */
const FILE_SETTING = [{ value: 'ask', label: 'ask me each time' }, { value: 'include', label: 'always include' }, { value: 'leave-out', label: 'always leave out' }]
export const FilesSetting = {
  name: 'settings, instruction and memory files',
  decorators: frame('wide'),
  parameters: { layout: 'padded' },
  render: () => (
    <SettingGroup label="publishing" defaultOpen>
      <SettingRow label="instruction and memory files" help="files your agent loads by itself, such as CLAUDE.md. when nobody can be asked, they’re left out." control="select" value={FILE_SETTING[0].value} options={FILE_SETTING} onCommit={fn()} />
    </SettingGroup>
  ),
}

/* somebody set the two apart in the config file: the row says so with both values, and any of the
   three choices sets both again. "set separately" can be read there but not picked. */
const APART = { value: 'apart', label: 'set separately', disabled: true }
function SetApart() {
  const [value, setValue] = useState(APART.value)
  const apart = value === APART.value
  const [ask, include, leaveOut] = FILE_SETTING
  const both = [[instructions.label, include], [memory.label, leaveOut]].map(([kind, option]) => `${kind}: ${option.label}`).join(', ')
  return (
    <SettingGroup label="publishing" defaultOpen>
      <SettingRow
        label="instruction and memory files"
        help={<>files your agent loads by itself, such as CLAUDE.md. when nobody can be asked, they’re left out.{apart && <><br />{both}</>}</>}
        control="select" value={value} options={apart ? [APART, ask, include, leaveOut] : FILE_SETTING} onCommit={setValue}
      />
    </SettingGroup>
  )
}
export const FilesSetApart = {
  name: 'settings, instruction and memory files set separately',
  decorators: frame('wide'),
  parameters: { layout: 'padded' },
  render: () => <SetApart />,
}

function Ask({ waiting: start = false, received }) {
  const [waiting, setWaiting] = useState(start)
  return <AgentReviewDialog open onClose={fn()} agentName="Claude Code" prompt={prompt} waiting={waiting} received={received} onCopied={() => setWaiting(true)} onCarryOn={fn()} />
}
export const AgentDialog = { name: 'agent, the prompt to paste', render: () => <Ask /> }
export const AgentDialogWaiting = { name: 'agent, waiting', render: () => <Ask waiting /> }
export const AgentDialogReceived = { name: 'agent, a suggestion is here', render: () => <Ask waiting received={1} /> }
export const AgentButtons = {
  name: 'agent, its own mark',
  parameters: { layout: 'padded' },
  render: () => <div className="btn-row">{['claude', 'openai', 'unknown'].map((brand) => <AgentReviewButton key={brand} brand={brand} onClick={fn()} />)}</div>,
}

/* the popup and the review together, the way a host joins them. `reviewCounts` counts; which kind
   blocks publishing is this host's rule. */
function WholeFlow() {
  const [value, setValue] = useState(() => startReview())
  const [popup, setPopup] = useState(true)
  const [asking, setAsking] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [published, setPublished] = useState(false)
  const [chosen, setChosen] = useState(REVIEW_SESSION.collectives)
  const data = useMemo(() => wholeReview(), [])
  const counts = reviewCounts(data, value)
  const secrets = counts.remaining.find((entry) => entry.one === 'possible password')
  const total = REVIEW_REDACTED.reduce((sum, detail) => sum + detail.count, 0)
  const review = (next) => { if (next) setValue(next.value); setPopup(false) }
  const ask = () => { setPopup(false); setAsking(true) }
  return (
    <div style={{ blockSize: '100vh' }}>
      <PrivacyReview
        data={data} value={value} onChange={setValue} messages={session.messages} categories={categories}
        agent={{ brand: 'claude', waiting, onAsk: ask, onStopWaiting: () => setWaiting(false) }}
        onContinue={() => setPopup(true)}
        renderTranscript={(props) => <ReviewTranscript viewModel={REVIEW_TRANSCRIPT} {...props} />}
      />
      <PublishDialog
        open={popup} onClose={() => setPopup(false)} title={session.title} state={published ? 'done' : 'ready'} onRescan={fn()}
        review={{
          redacted: { count: total - counts.leftIn.count, one: 'detail', many: 'details' },
          leftIn: counts.leftIn, files: counts.files,
          remaining: counts.remaining, ownImages: counts.ownImages, started: counts.started, reviewed: counts.reviewed, blocked: secrets,
          agent: { brand: 'claude', waiting, onSelect: ask },
          onShowRedacted: () => review(showPane(value, ReviewPane.Redacted.wire)),
          onReview: () => review(),
          onReviewFiles: () => review(openStepById(data, value, 'files')),
          onChange: () => review(openStepById(data, value, data.steps[0].id)),
        }}
        collectives={chosen}
        onToggleCollective={(id, checked) => setChosen((items) => items.map((item) => (item.id === id ? { ...item, checked } : item)))}
        noticeHref="#privacy" onPublish={() => setPublished(true)}
        done={{ url: 'https://village.example/t/frost-dates', collectives: chosen.filter((item) => item.checked).map((item) => item.name) }}
      />
      <AgentReviewDialog open={asking} onClose={() => setAsking(false)} agentName="Claude Code" prompt={prompt} waiting={waiting} onCopied={() => setWaiting(true)} onCarryOn={() => setAsking(false)} />
    </div>
  )
}
export const WithThePopup = { name: 'the popup and the review together', render: () => <WholeFlow /> }
