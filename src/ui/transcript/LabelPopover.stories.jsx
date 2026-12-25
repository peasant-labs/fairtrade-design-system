import { useRef, useState } from 'react'
import LabelPopover from './LabelPopover.jsx'

/* LabelPopover story (exported as TranscriptLabelPopover). The per-turn labelling box; in the
   composite it renders ONLY when capabilities.canLabel is true. With an anchor it opens beside its
   button; without one it draws its own full-bleed scrim, so no story frame. */

const meta = {
  title: 'in use/transcript/TranscriptLabelPopover',
  component: LabelPopover,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
}
export default meta

function Anchored(args) {
  const button = useRef(null)
  const [open, setOpen] = useState(true)
  return (
    <div style={{ padding: 'var(--sp-7)' }}>
      <button type="button" ref={button} className="txn-labelbtn" onClick={() => setOpen(!open)}>label</button>
      {open && <LabelPopover {...args} anchorRef={button} onClose={() => setOpen(false)} />}
    </div>
  )
}

export const Beside = { args: { turnId: 4, turnLabel: '2b' }, render: (args) => <Anchored {...args} /> }
export const New = { args: { turnId: 4, turnLabel: '2b' } }
export const Existing = { args: { turnId: 4, turnLabel: '2b', current: { outcome: 'bad', flag: 'retry-loop' } } }
