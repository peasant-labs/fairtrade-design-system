import { useEffect, useRef, useState } from 'react'
import { Copy, Link as LinkIcon, MoreHorizontal } from 'lucide-react'
import { Menu, PublishBar, PublishDialog, Toast, PUBLISH_DIALOG_STATES, PUBLISH_STATES, RedactionCategory } from '../../ui'

/* The host side of the publish flow for the in-use transcript demo. It stands in for peasant: it
   owns the state, fakes the sign-in, the scan and the publish with short timers, and hands the
   controlled parts what they show. The parts themselves never advance.

   `?publish=<popup state>` opens the popup in that state and `?bar=<label state>` sets the bar, so
   every state can be reached directly. */

const SCAN = {
  total: 37,
  matchCount: 9,
  matches: [
    { id: 'm1', category: RedactionCategory.Secrets, confidence: 0.99, before: 'AKIAIOSFODNN7EXAMPLE', after: '<AWS_ACCESS_KEY>' },
    { id: 'm2', category: RedactionCategory.PII, confidence: 0.97, before: 'alice@acme.dev', after: '<EMAIL>' },
    { id: 'm3', category: RedactionCategory.Paths, confidence: 0.91, before: '/Users/alice/work/acme/ingest-api', after: '/Users/<USER>/work/acme/ingest-api' },
  ],
}
/* every collective this person can publish to. a suggested one starts checked; one whose owner
   approves first joins only once they do. */
const COLLECTIVES = [
  { id: 'platform', name: 'Acme Platform', members: 12, note: 'linked to acme/ingest-api', suggested: true },
  { id: 'company', name: 'Acme Company', members: 87, note: 'github org acme', suggested: true },
  { id: 'ml', name: 'ML Reading Group', members: 38, note: 'an owner approves first', approves: true },
]
const DONE = { url: 'https://village.peasantlabs.org/transcripts/3f9c0a17', pullRequest: { number: 42, repository: 'acme/ingest-api', href: '?app=commons&commons=pull-request#inuse' } }

/* one moment of a publish, as the real host would report it: the check is over, the upload is halfway */
const stepsFor = (names, mode) => [
  { id: 'check', label: 'privacy check, 9 matches hidden', state: 'done' },
  { id: 'upload', label: mode === 'update' ? 'uploading the new turns' : 'uploading', state: 'active', progress: { done: 1, total: 2 }, facts: { start: '1 of 2 MiB' } },
  ...(names.length ? [{ id: 'share', label: `share with ${names.join(' and ')}`, state: 'waiting' }] : []),
]

const PUBLISHED = ['published', 'new-turns', 'auto-publish']

function initial() {
  const params = new URLSearchParams(window.location.search)
  const popup = params.get('publish')
  const bar = params.get('bar')
  return {
    popup: PUBLISH_DIALOG_STATES.includes(popup) ? popup : null,
    // an update is a publish of something already published; the popup keeps the mode it opened in
    mode: PUBLISHED.includes(bar) ? 'update' : 'publish',
    bar: popup === 'done' || popup === 'waits-approval' ? 'published' : popup === 'publishing' ? 'publishing' : PUBLISH_STATES.includes(bar) ? bar : 'not-published',
  }
}

/** returns the bar for the header row and the popup to render beside the viewer */
export function usePublishFlow(viewModel) {
  const [copied, setCopied] = useState('')
  const copiedTimer = useRef(null)
  useEffect(() => () => clearTimeout(copiedTimer.current), [])
  const announce = (message) => { setCopied(message); clearTimeout(copiedTimer.current); copiedTimer.current = setTimeout(() => setCopied(''), 1800) }
  const copyTranscript = async () => {
    const text = (viewModel?.turns ?? []).map(turn => `${turn.role}: ${turn.content ?? ''}`).join('\n\n')
    try { if (!navigator.clipboard) return; await navigator.clipboard.writeText(text); announce('transcript copied') } catch { /* denied clipboard writes must not report success */ }
  }
  const copyLink = async () => {
    try { if (!navigator.clipboard) return; await navigator.clipboard.writeText(window.location.href); announce('link copied') } catch { /* denied clipboard writes must not report success */ }
  }
  const start = useRef(initial()).current
  const [bar, setBar] = useState(start.bar)
  const [popup, setPopup] = useState(start.popup)
  const [connected, setConnected] = useState(start.popup !== 'connect' && start.popup !== 'waiting-github')
  // who reads it now (after a publish) and who is checked in the popup
  const [granted, setGranted] = useState(() => (start.mode === 'update' ? ['platform', 'company'] : []))
  const [checked, setChecked] = useState(() => COLLECTIVES.filter((item) => item.suggested).map((item) => item.id))
  const [auto, setAuto] = useState(false)
  const timer = useRef(null)
  const beforePublish = useRef('not-published')
  useEffect(() => () => clearTimeout(timer.current), [])
  const later = (ms, next) => { clearTimeout(timer.current); timer.current = setTimeout(next, ms) }

  const [mode, setMode] = useState(start.mode)
  const scan = () => { setPopup('checking'); later(1200, () => setPopup('ready')) }
  const open = () => { setMode(PUBLISHED.includes(bar) ? 'update' : 'publish'); if (!connected) setPopup('connect'); else scan() }
  // the publish goes on without the popup; anything else stops with it
  const close = () => { if (popup !== 'publishing') clearTimeout(timer.current); setPopup(null) }
  const publish = () => {
    beforePublish.current = bar === 'publishing' ? 'not-published' : bar
    setPopup('publishing')
    setBar('publishing')
    later(1500, () => {
      const waiting = pending.length > 0
      setGranted(checked)
      setBar('published')
      // a popup closed meanwhile stays closed: the bar says it is published
      setPopup((current) => (current === null ? null : waiting ? 'waits-approval' : 'done'))
    })
  }
  const cancelPublish = () => { clearTimeout(timer.current); setBar(beforePublish.current); setPopup(null) }
  const named = (test) => COLLECTIVES.filter(test).map((item) => item.name)
  const waits = (item) => item.approves && checked.includes(item.id) && !granted.includes(item.id)
  const readers = named((item) => checked.includes(item.id) && !waits(item))
  const pending = named(waits)
  const choices = COLLECTIVES.map(({ suggested, approves, ...item }) => {
    const on = checked.includes(item.id)
    const reads = granted.includes(item.id)
    const change = mode !== 'update' || on === reads ? undefined : on ? (approves ? 'approval' : 'adding') : 'removal'
    return { ...item, checked: on, pending: change }
  })

  const barNode = (
    <PublishBar
      state={bar}
      collectives={readers.length}
      newTurns={6}
      collective="Acme Platform"
      onAction={open}
    />
  )
  const utilityNode = <>
    <button type="button" className="btn btn-secondary btn-sm btn-icon" aria-label="copy transcript" onClick={copyTranscript}><Copy size={14} aria-hidden="true" /></button>
    <Menu icon={MoreHorizontal} ariaLabel="more" size="sm" align="end" items={[
      { label: 'copy as markdown', icon: Copy, onSelect: copyTranscript },
      { label: 'copy link', icon: LinkIcon, onSelect: copyLink },
    ]} />
  </>
  const dialogNode = (
    <PublishDialog
      open={popup != null}
      onClose={close}
      title="Port the transcript canvas into the shared package"
      mode={mode}
      state={popup ?? 'ready'}
      scan={SCAN}
      onRescan={scan}
      changes={{ summary: '6 new turns since you published, 1 new match, redacted' }}
      collectives={choices}
      onToggleCollective={(id, on) => setChecked((ids) => (on ? [...ids, id] : ids.filter((entry) => entry !== id)))}
      autoPublish={{ checked: auto, onChange: setAuto, settingsHref: '?app=graph&section=settings#inuse' }}
      onPublish={publish}
      onConnect={() => { setPopup('waiting-github'); later(1500, () => { setConnected(true); scan() }) }}
      steps={stepsFor([...readers, ...pending], mode)}
      onCancelPublish={cancelPublish}
      stoppedAt="setting who can read it"
      onRetry={publish}
      done={{ ...DONE, collectives: readers, pending }}
    />
  )
  return { bar: barNode, utility: utilityNode, dialog: dialogNode, toast: copied ? <Toast className="txn-copy-toast" title={copied} /> : null }
}
