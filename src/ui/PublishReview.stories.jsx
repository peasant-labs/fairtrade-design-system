import { useState } from 'react'
import { fn } from 'storybook/test'
import YAML from 'yaml'
import source from '../../scripts/testdata/publish-review.yaml?raw'
import { PublishDialog } from './Publish.jsx'

/* in use/Publish with a review: the publish popup when the host runs a privacy review. One story
   per state of scripts/testdata/publish-review.yaml, which its gate walks too. */
const meta = {
  title: 'in use/Publish with a review',
  component: PublishDialog,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen', controls: { include: [] } },
}
export default meta

const fixture = YAML.parse(source)

function Popup({ row }) {
  const [collectives, setCollectives] = useState(row.collectives ?? fixture.collectives)
  const review = row.review && { ...row.review, agent: { ...fixture.agent, ...row.agent, onSelect: fn() }, onShowRedacted: fn(), onReview: fn(), onChange: fn(), onReviewImages: fn(), onReviewFiles: fn(), ...(row.harvest ? { onHarvest: fn() } : {}) }
  return (
    <PublishDialog
      open onClose={fn()} title={fixture.title} mode={row.mode} state={row.state} scan={row.scan} review={review} onRescan={fn()}
      collectives={collectives}
      onToggleCollective={(id, checked) => setCollectives((items) => items.map((item) => (item.id === id ? { ...item, checked } : item)))}
      noticeHref="#privacy" onPublish={fn()}
    />
  )
}
const story = (name) => {
  const row = fixture.popup.find((entry) => entry.name === name)
  if (!row) throw new Error(`publish-review.yaml has no popup row named ${name}`)
  return { name, render: () => <Popup row={row} /> }
}

export const NeedsReview = story('needs review')
export const OwnImages = story('images of the person\'s own stay out until they choose')
export const PartReviewed = story('part of it reviewed')
export const Blocked = story('blocked by a possible password')
export const Reviewed = story('everything reviewed')
export const KeyLeftIn = story('a key left in')
export const TooLarge = story('too large')
export const NewMessages = story('new messages since the last harvest')
export const NewMessagesTextOnly = story('new messages the app cannot harvest')
export const FilesLeftOut = story('instructions and memory left out')
export const FilesIncluded = story('instructions included')
export const FilesLongList = story('both included, a long list')
export const FilesBySettings = story('left out by the settings')
export const WaitingForAgent = story('waiting for the agent')
export const NothingToReview = story('nothing to review')
export const TenCollectives = story('ten collectives')
export const OnlyYou = story('no collective chosen')
export const Update = story('an update needs review')
