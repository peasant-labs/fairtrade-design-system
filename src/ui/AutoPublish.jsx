import { useId, useState } from 'react'
import { AlertTriangle, CircleCheck, Loader, Repeat, RotateCcw, X } from 'lucide-react'
import Button from './Button.jsx'
import { Radio } from './Checkbox.jsx'
import Dialog from './Dialog.jsx'
import { TakeBack } from './privacy-review-values.js'
import { ReviewLabel, counted, joinWords, plural } from './privacy-review-words.js'
import './AutoPublish.css'

/* AutoPublish (.apb-*): publishing without being asked, said plainly at each point. The settings
   card says what the rule does, the warning says what it can miss and who can read it before it is
   turned on, and the report on home says what went out, with a way to take each session back. The
   host turns rules on and off, runs the checks and takes things back. */

/** @typedef {{ name: string, members?: number }} AutoPublishCollective a collective, its name in its own case */

/* "the collective", "both collectives", "all 3 collectives" */
const theCollectives = (count) => (count === 1 ? 'the collective' : count === 2 ? 'both collectives' : `all ${count} collectives`)

/**
 * AutoPublishSetting: the settings card for one repository's rule. Off, it says what turning it on
 * does and holds the host's form; on, it says where sessions go and turns it off.
 *
 * @param {object} props
 * @param {string} [props.repository] - in its own case ("mossgate/seed-planner"); needed when it is on.
 * @param {ReadonlyArray<string>} [props.collectives] - the names of the collectives it publishes to.
 * @param {boolean} [props.on=false]
 * @param {() => void} [props.onTurnOff]
 * @param {import('react').ReactNode} [props.children] - the host's form, shown while it is off.
 */
export function AutoPublishSetting({ repository, collectives = [], on = false, onTurnOff, children }) {
  const titleId = useId()
  return (
    <section className="apb-card" aria-labelledby={titleId}>
      <h3 className="apb-title" id={titleId}>{on ? 'automatic publishing' : 'enable automatic publishing'}</h3>
      {on ? (
        <div className="apb-rule">
          <Repeat aria-hidden="true" />
          <span className="apb-main">
            <span className="apb-name">{repository}</span>
            <span className="apb-label">{collectives.length ? <>publishes to <span className="apb-as-is">{joinWords(collectives)}</span> on git push</> : 'publishes on git push, only you can read them'}</span>
          </span>
          {onTurnOff && <Button type="button" size="sm" aria-label={`turn off automatic publishing for ${repository}`} onClick={onTurnOff}>turn off</Button>}
        </div>
      ) : (
        <>
          <p className="apb-text">every git push publishes the sessions you started in this repository, without asking you first.</p>
          {children && <div className="apb-form">{children}</div>}
        </>
      )}
    </section>
  )
}

/**
 * AutoPublishWarning: asked once, before a rule is turned on. The button waits for the repository's
 * name, typed exactly.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {string} props.repository
 * @param {ReadonlyArray<AutoPublishCollective>} props.collectives - who can read the sessions; empty means only the person.
 * @param {() => void} props.onTurnOn
 * @param {boolean} [props.busy=false]
 */
export function AutoPublishWarning({ open, ...rest }) {
  // a new opening starts with an empty field
  return open ? <WarningDialog {...rest} /> : null
}

function WarningDialog({ onClose, repository, collectives, onTurnOn, busy = false }) {
  const [typed, setTyped] = useState('')
  const fieldId = useId()
  const matches = typed.trim() === repository
  const turnOn = () => { if (matches && !busy) onTurnOn() }
  return (
    <Dialog
      open
      size="wide"
      className="apb-dialog apb-warning"
      labelId="apb-warning-title"
      title={<span className="apb-warning-title"><AlertTriangle aria-hidden="true" /><span>turn on automatic publishing for <span className="apb-as-is">{repository}</span>?</span></span>}
      onClose={onClose}
      footer={(
        <div className="apb-foot">
          <span className="apb-foot-note">you’ll see what was published on home after each push.</span>
          <Button type="button" onClick={onClose}>cancel</Button>
          <Button type="button" variant="primary" disabled={!matches} loading={busy} onClick={turnOn}>{ReviewLabel.TurnOn}</Button>
        </div>
      )}
    >
      <p className="apb-text apb-risk">every time you git push, the sessions you start in this repository are published. you won’t be asked first.</p>
      <dl className="apb-facts">
        <div><dt>what it can miss</dt><dd>names, photos, private talk and unusual passwords.</dd></div>
        <div><dt>images</dt><dd>screenshots and other images from tools are published too.</dd></div>
        <div>
          <dt>who can read them</dt>
          {collectives.length
            ? collectives.map((collective) => <dd key={collective.name}>{collective.name}{collective.members === undefined ? '' : `, ${plural(collective.members, 'member', 'members')}`}</dd>)
            : <dd>only you, until you add a collective.</dd>}
        </div>
      </dl>
      <div className="apb-field">
        <label className="apb-text" htmlFor={fieldId}>type <b className="mono">{repository}</b> to turn it on</label>
        <input id={fieldId} className="input is-input" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={typed} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') turnOn() }} />
      </div>
    </Dialog>
  )
}

/**
 * One session an automatic publish sent.
 * @typedef {object} AutoPublishedSession
 * @property {string} id
 * @property {string} title - in its own case.
 * @property {import('./privacy-review-words.js').Counted} [found] - what the check found afterwards that matters ({ count: 1, one: 'possible password', many: 'possible passwords' }). The host decides what does.
 * @property {number} images - how many images went out with it.
 * @property {boolean} [checking] - the check has not finished.
 * @property {import('./privacy-review-values.js').TakeBackWire} [taken] - it was taken back, and how.
 */

/** @param {{ session: AutoPublishedSession, collectives: number, onLook?: (id: string) => void, onTakeBack: (id: string) => void, onUndo?: (id: string) => void }} props */
function SessionRow({ session, collectives, onLook, onTakeBack, onUndo }) {
  const { taken, checking, found, images } = session
  const deleted = taken === TakeBack.Delete.wire
  const risky = !!found?.count
  const line = taken
    ? deleted ? TakeBack.Delete.label : collectives ? `${TakeBack.Remove.label} from ${theCollectives(collectives)}` : TakeBack.Remove.label
    : [
      checking ? 'still checking.' : risky ? `${counted(found)} ${found.count === 1 ? 'was' : 'were'} published.` : null,
      images ? `${plural(images, 'image', 'images')}.` : 'no images.',
    ].filter(Boolean).join(' ')
  const Icon = taken ? RotateCcw : checking ? Loader : risky ? AlertTriangle : CircleCheck
  const tone = taken || checking ? '' : risky ? 'is-risk' : 'is-ok'
  return (
    <li className="apb-session">
      <span className="apb-main">
        <span className="apb-name">{session.title}</span>
        <span className={`apb-state tnum ${tone}`}><Icon className={!taken && checking ? 'apb-spin' : undefined} aria-hidden="true" />{line}</span>
      </span>
      {taken ? (!deleted && onUndo && <Button type="button" size="sm" aria-label={`undo, ${session.title}`} onClick={() => onUndo(session.id)}>undo</Button>) : (
        <span className="apb-buttons">
          {onLook && <Button type="button" size="sm" aria-label={`look, ${session.title}`} onClick={() => onLook(session.id)}>look</Button>}
          <Button type="button" size="sm" aria-label={`take back, ${session.title}`} onClick={() => onTakeBack(session.id)}>take back</Button>
        </span>
      )}
    </li>
  )
}

/**
 * AutoPublishReport: what went out by itself on the last push, on home.
 *
 * @param {object} props
 * @param {string} props.repository
 * @param {string} props.time - when it was pushed, in the host's words ("14:02").
 * @param {ReadonlyArray<string>} props.collectives - the names of who can read them.
 * @param {ReadonlyArray<AutoPublishedSession>} props.sessions
 * @param {(id: string) => void} [props.onLook]
 * @param {(id: string) => void} props.onTakeBack - opens the TakeBackDialog for it.
 * @param {(id: string) => void} [props.onUndo] - put a removed session back.
 * @param {string} [props.settingsHref]
 * @param {boolean} [props.dismissed=false]
 * @param {(dismissed: boolean) => void} [props.onDismiss] - called with true for `dismiss` and false for its undo.
 */
export function AutoPublishReport({ repository, time, collectives, sessions, onLook, onTakeBack, onUndo, settingsHref, dismissed = false, onDismiss }) {
  if (dismissed) {
    return <p className="apb-text" role="status">report dismissed. {onDismiss && <button type="button" className="apb-link" onClick={() => onDismiss(false)}>undo</button>}</p>
  }
  // the sign stays after a take back: it was out there for a while
  const risky = sessions.some((session) => session.found?.count)
  const checking = !risky && sessions.some((session) => session.checking)
  const Icon = risky ? AlertTriangle : checking ? Loader : CircleCheck
  const count = sessions.length
  return (
    <section className="apb-card apb-report" aria-label="automatic publishing report">
      <div className="apb-report-head">
        <Icon className={['apb-report-icon', risky ? 'is-risk' : checking ? 'apb-spin' : 'is-ok'].join(' ')} aria-hidden="true" />
        <p className="apb-text"><b>{count} {count === 1 ? 'session was' : 'sessions were'} published automatically</b> when you pushed to <span className="apb-as-is">{repository}</span> at {time}.</p>
        {onDismiss && <Button type="button" variant="ghost" size="sm" icon={X} onClick={() => onDismiss(true)}>dismiss</Button>}
        <p className="apb-text apb-readers">{collectives.length ? `${joinWords(collectives)} can read them.` : 'only you can read them.'}</p>
      </div>
      <ul className="apb-sessions">
        {sessions.map((session) => <SessionRow key={session.id} session={session} collectives={collectives.length} onLook={onLook} onTakeBack={onTakeBack} onUndo={onUndo} />)}
      </ul>
      <p className="apb-text apb-report-foot">names, places, faces and private talk weren’t checked.{settingsHref ? <> <a className="apb-link" href={settingsHref}>automatic publishing settings</a></> : null}</p>
    </section>
  )
}

/**
 * TakeBackDialog: how to take one automatically published session back.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {string} props.title - the session's title.
 * @param {number} props.collectives - how many collectives can read it.
 * @param {number} [props.readers] - how many people could read it.
 * @param {string} [props.since] - since when ("14:02").
 * @param {(how: import('./privacy-review-values.js').TakeBackWire) => void} props.onTakeBack
 * @param {boolean} [props.busy=false]
 */
export function TakeBackDialog({ open, ...rest }) {
  return open ? <TakeBackForm {...rest} /> : null
}

function TakeBackForm({ onClose, title, collectives, readers, since, onTakeBack, busy = false }) {
  const [how, setHow] = useState(collectives ? TakeBack.Remove.wire : TakeBack.Delete.wire)
  const name = useId()
  const options = [
    ...(collectives ? [{ how: TakeBack.Remove, words: `remove it from ${theCollectives(collectives)}`, then: 'it stays online, but only you can read it' }] : []),
    { how: TakeBack.Delete, words: 'delete it', then: 'the link stops working, and you can’t undo this' },
  ]
  return (
    <Dialog
      open
      size="wide"
      className="apb-dialog"
      labelId="apb-back-title"
      title={<>take back <span className="apb-as-is">“{title}”</span>?</>}
      onClose={onClose}
      footer={(
        <div className="apb-foot">
          <Button type="button" variant="ghost" onClick={onClose}>cancel</Button>
          <Button type="button" variant="danger" loading={busy} onClick={() => { if (!busy) onTakeBack(how) }}>take it back</Button>
        </div>
      )}
    >
      <fieldset className="apb-options">
        <legend className="apb-sr">how to take it back</legend>
        {options.map((option) => (
          <Radio key={option.how.wire} name={name} value={option.how.wire} checked={how === option.how.wire} onChange={() => setHow(option.how.wire)}>
            <span className="apb-main"><span className="apb-text">{option.words}</span><span className="apb-label">{option.then}</span></span>
          </Radio>
        ))}
      </fieldset>
      <p className="apb-text">
        {readers ? `${plural(readers, 'person', 'people')} could read it${since ? ` since ${since}` : ''}, and may have kept a copy.` : 'someone may have kept a copy.'} if a real password was in it, change the password.
      </p>
    </Dialog>
  )
}
