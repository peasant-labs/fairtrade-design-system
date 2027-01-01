import { useId, useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronUp, CircleCheck, Loader, Repeat, RotateCcw, Users, X } from 'lucide-react'
import Button from './Button.jsx'
import { Radio } from './Checkbox.jsx'
import CopyIconButton from './CopyIconButton.jsx'
import Dialog from './Dialog.jsx'
import { MoreNames, NameList, useNameFold } from './NameList.jsx'
import { UnshareChoice } from './privacy-review-values.js'
import { ReviewLabel, counted, plural } from './privacy-review-words.js'
import './AutoPublish.css'

/* AutoPublish (.apb-*): publishing without being asked, said plainly at each point. The settings
   card says what the rule does, the warning says what it can miss and who can read it before it is
   turned on, and the report on home says what went out, with a way to unshare each session. The
   host turns rules on and off, runs the checks and takes things back. */

/** @typedef {{ name: string, members?: number }} AutoPublishCollective a collective, its name in its own case */

/* "the collective Mossgate Garden", "the collectives Allotment Tools and Mossgate Garden": a name in a
   sentence says what it names */
const TheCollectives = ({ names }) => <>{names.length === 1 ? 'the collective' : 'the collectives'} <NameList names={names} /></>

/* what unsharing leaves. a public transcript stays public, and when the host does not say, neither does this */
const readersAfter = (staysPublic) => (staysPublic === undefined ? null : staysPublic ? 'it stays public: anyone with the link can read it' : 'only you can read it')

/**
 * AutoPublishSetting: the settings card for one repository's rule. Off, it says what turning it on
 * does and holds the host's form; on, it says where sessions go and turns it off. A saved rule that
 * the person's own hook keeps from running says so, with the lines to add.
 *
 * @param {object} props
 * @param {string} [props.repository] - in its own case ("mossgate/seed-planner"); needed when it is on.
 * @param {ReadonlyArray<string>} [props.collectives] - the names of the collectives it publishes to.
 * @param {boolean} [props.on=false] - the rule is active and its hook runs. A paused rule, or one whose hook is missing or blocked by the person's own, is not on.
 * @param {string} [props.since] - on: when it was turned on, in words ("December 12"). The card then says what happens with older sessions.
 * @param {{ lines: string, hook?: string }} [props.ownHook] - the rule is saved, but the repository's own hook is in the way: the exact lines to add to it, and which hook ('pre-push').
 * @param {() => void} [props.onTurnOff]
 * @param {import('react').ReactNode} [props.children] - the host's form, shown while it is off.
 */
export function AutoPublishSetting({ repository, collectives = [], on = false, since, ownHook, onTurnOff, children }) {
  const titleId = useId()
  const saved = on || !!ownHook
  return (
    <section className="apb-card" aria-labelledby={titleId}>
      <h3 className="apb-title" id={titleId}>{saved ? 'automatic publishing' : 'enable automatic publishing'}</h3>
      {saved ? (
        <div className="apb-rule">
          {ownHook ? <AlertTriangle aria-hidden="true" /> : <Repeat aria-hidden="true" />}
          <span className="apb-main">
            <span className="apb-name">{repository}</span>
            <span className="apb-label">{ownHook ? 'saved, not running yet' : collectives.length ? <>publishes to <TheCollectives names={collectives} /> on git push</> : 'publishes on git push, only you can read them'}</span>
          </span>
          {onTurnOff && <Button type="button" size="sm" aria-label={`turn off automatic publishing for ${repository}`} onClick={onTurnOff}>turn off</Button>}
          {ownHook && (
            <div className="apb-rule-more">
              <p className="apb-text">this repository has its own {ownHook.hook ?? 'pre-push'} hook. nothing is published automatically until you add these lines to it:</p>
              <div className="apb-lines"><pre>{ownHook.lines}</pre><CopyIconButton value={ownHook.lines} label="copy the lines" /></div>
            </div>
          )}
          {!ownHook && since && <p className="apb-text apb-rule-more">you turned on auto-publishing on <span className="apb-as-is">{since}</span>. older sessions aren’t included, but if you publish one yourself, it’ll auto-publish from then on.</p>}
        </div>
      ) : (
        <>
          <p className="apb-text">every git push publishes the sessions you start in this repository from now on, without asking you first.</p>
          {children && <div className="apb-form">{children}</div>}
        </>
      )}
    </section>
  )
}

/**
 * AutoPublishWarning: asked once, before a rule is turned on. The button waits for the repository's
 * name, typed exactly. The publish popup's switch keeps the host's own short words and hook note, so
 * this belongs to the step that turns a rule on and never sits beside them.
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
  const { shown, folds, open, toggle } = useNameFold(collectives.length)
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
      <p className="apb-text apb-risk">every time you git push, the sessions you start in this repository from now on are published. you won’t be asked first.</p>
      <dl className="apb-facts">
        <div><dt>what isn’t sent</dt><dd>sessions you started earlier, unless you already published them. sessions whose folder peasant doesn’t know.</dd></div>
        <div><dt>what it can miss</dt><dd>names, photos, private talk and unusual passwords.</dd></div>
        <div><dt>images</dt><dd>screenshots and other images from tools are published too.</dd></div>
        <div>
          <dt>{collectives.length === 0 ? 'who can read them' : collectives.length === 1 ? 'collective that can read them' : 'collectives that can read them'}</dt>
          {collectives.length
            ? collectives.slice(0, shown).map((collective) => <dd key={collective.name} className="apb-collective"><Users aria-hidden="true" />{collective.name}{collective.members === undefined ? '' : `, ${plural(collective.members, 'member', 'members')}`}</dd>)
            : <dd>only you, until you add a collective.</dd>}
          {folds && <dd><MoreNames open={open} rest={collectives.length - shown} onClick={toggle} /></dd>}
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
 * @property {import('./privacy-review-values.js').UnshareChoiceWire} [unshared] - it was unshared or deleted since.
 * @property {boolean} [staysPublic] - whether an unshared session is still public. The host knows; without it the row only says "unshared".
 */

/* a longer report shows this many; a session with something found is never among the folded ones */
const SHOWN_SESSIONS = 8

/** @param {{ session: AutoPublishedSession, shared: boolean, onOpen?: (id: string) => void, onUnshare: (id: string) => void, onUndo?: (id: string) => void }} props */
function SessionRow({ session, shared, onOpen, onUnshare, onUndo }) {
  const { unshared, checking, found, images, title } = session
  const deleted = unshared === UnshareChoice.Delete.wire
  const risky = !!found?.count
  const readers = readersAfter(session.staysPublic)
  const line = unshared
    ? deleted ? `${UnshareChoice.Delete.label}.` : [`${UnshareChoice.Unshare.label}.`, readers && `${readers}.`].filter(Boolean).join(' ')
    : [
      checking ? 'still checking.' : risky ? `${counted(found)} ${found.count === 1 ? 'was' : 'were'} published.` : null,
      images ? `${plural(images, 'image', 'images')}.` : 'no images.',
    ].filter(Boolean).join(' ')
  const Icon = unshared ? RotateCcw : checking ? Loader : risky ? AlertTriangle : CircleCheck
  const tone = unshared || checking ? '' : risky ? 'is-risk' : 'is-ok'
  // a session no collective can read has nothing to unshare
  const verb = shared ? 'unshare' : 'delete'
  return (
    <li className="apb-session">
      <span className="apb-main">
        <span className="apb-name">{title}</span>
        <span className={`apb-state tnum ${tone}`}><Icon className={!unshared && checking ? 'apb-spin' : undefined} aria-hidden="true" />{line}</span>
      </span>
      {unshared ? (!deleted && onUndo && <Button type="button" size="sm" aria-label={`undo unsharing the transcript ${title}`} onClick={() => onUndo(session.id)}>undo</Button>) : (
        <span className="apb-buttons">
          {onOpen && <Button type="button" size="sm" aria-label={`open the transcript ${title}`} onClick={() => onOpen(session.id)}>open</Button>}
          <Button type="button" size="sm" aria-label={`${verb} the transcript ${title}`} onClick={() => onUnshare(session.id)}>{verb}</Button>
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
 * @param {(id: string) => void} [props.onOpen]
 * @param {(id: string) => void} props.onUnshare - opens the UnshareDialog for it.
 * @param {(id: string) => void} [props.onUndo] - share an unshared session again.
 * @param {string} [props.settingsHref]
 * @param {boolean} [props.dismissed=false]
 * @param {(dismissed: boolean) => void} [props.onDismiss] - called with true for `dismiss` and false for its undo.
 */
export function AutoPublishReport({ repository, time, collectives, sessions, onOpen, onUnshare, onUndo, settingsHref, dismissed = false, onDismiss }) {
  const [unfolded, setUnfolded] = useState(false)
  if (dismissed) {
    return <p className="apb-text" role="status">report dismissed. {onDismiss && <button type="button" className="apb-link" onClick={() => onDismiss(false)}>undo</button>}</p>
  }
  // the sign stays after unsharing: it was out there for a while
  const risky = sessions.some((session) => session.found?.count)
  const checking = !risky && sessions.some((session) => session.checking)
  const Icon = risky ? AlertTriangle : checking ? Loader : CircleCheck
  const count = sessions.length
  const first = sessions.filter((session, index) => index < SHOWN_SESSIONS || session.found?.count)
  return (
    <section className="apb-card apb-report" aria-label="automatic publishing report">
      <div className="apb-report-head">
        <Icon className={['apb-report-icon', risky ? 'is-risk' : checking ? 'apb-spin' : 'is-ok'].join(' ')} aria-hidden="true" />
        <p className="apb-text"><b>{count} {count === 1 ? 'session was' : 'sessions were'} published automatically</b> when you pushed to <span className="apb-as-is">{repository}</span> at {time}.</p>
        {onDismiss && <Button type="button" variant="ghost" size="sm" icon={X} onClick={() => onDismiss(true)}>dismiss</Button>}
        <p className="apb-text apb-readers">{collectives.length ? <><TheCollectives names={collectives} /> can read them.</> : 'only you can read them.'}</p>
      </div>
      <ul className="apb-sessions">
        {(unfolded ? sessions : first).map((session) => <SessionRow key={session.id} session={session} shared={collectives.length > 0} onOpen={onOpen} onUnshare={onUnshare} onUndo={onUndo} />)}
      </ul>
      {first.length < count && (
        <Button type="button" variant="ghost" size="sm" icon={unfolded ? ChevronUp : ChevronDown} aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? 'show fewer' : `show ${count - first.length} more`}
        </Button>
      )}
      <p className="apb-text apb-report-foot">unstructured private info, like names or faces, wasn’t checked.{settingsHref ? <> <a className="apb-link" href={settingsHref}>automatic publishing settings</a></> : null}</p>
    </section>
  )
}

/**
 * UnshareDialog: unshare one automatically published session, or delete it.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {string} props.title - the session's title.
 * @param {number} props.collectives - how many collectives can read it. With none there is nothing to unshare, so it can only be deleted.
 * @param {boolean} [props.staysPublic] - what unsharing leaves: true when the transcript is public and stays so, false when only the person can read it. Without it the dialog claims neither.
 * @param {number} [props.subagents=0] - how many subagent transcripts go with it.
 * @param {number} [props.readers] - how many people could read it.
 * @param {string} [props.since] - since when ("14:02").
 * @param {(how: import('./privacy-review-values.js').UnshareChoiceWire) => void} props.onUnshare
 * @param {boolean} [props.busy=false]
 */
export function UnshareDialog({ open, ...rest }) {
  return open ? <UnshareForm {...rest} /> : null
}

function UnshareForm({ onClose, title, collectives, staysPublic, subagents = 0, readers, since, onUnshare, busy = false }) {
  const [how, setHow] = useState(collectives ? UnshareChoice.Unshare.wire : UnshareChoice.Delete.wire)
  const name = useId()
  const deletes = how === UnshareChoice.Delete.wire
  const options = [
    { how: UnshareChoice.Unshare, words: 'unshare', then: readersAfter(staysPublic) },
    { how: UnshareChoice.Delete, words: 'delete', then: 'the link stops working, and you can’t undo this' },
  ]
  return (
    <Dialog
      open
      size="wide"
      className="apb-dialog"
      labelId="apb-unshare-title"
      title={<>{collectives ? 'unshare' : 'delete'} the transcript <span className="apb-as-is">“{title}”</span>?</>}
      onClose={onClose}
      footer={(
        <div className="apb-foot">
          <Button type="button" variant="ghost" onClick={onClose}>cancel</Button>
          <Button type="button" variant={deletes ? 'danger' : 'primary'} loading={busy} onClick={() => { if (!busy) onUnshare(how) }}>{deletes ? 'delete' : 'unshare'}</Button>
        </div>
      )}
    >
      {collectives ? (
        <fieldset className="apb-options">
          <legend className="apb-sr">unshare or delete</legend>
          {options.map((option) => (
            <Radio key={option.how.wire} name={name} value={option.how.wire} checked={how === option.how.wire} onChange={() => setHow(option.how.wire)}>
              <span className="apb-main"><span className="apb-text">{option.words}</span>{option.then && <span className="apb-label">{option.then}</span>}</span>
            </Radio>
          ))}
        </fieldset>
      ) : <p className="apb-text">{options[1].then}.</p>}
      {subagents > 0 && <p className="apb-text" role="status">this also {deletes ? 'deletes' : 'unshares'} its {subagents === 1 ? 'subagent transcript' : `${subagents} subagent transcripts`}.</p>}
      <p className="apb-text">
        {readers ? `${plural(readers, 'person', 'people')} could read it${since ? ` since ${since}` : ''}, and may have kept a copy.` : 'someone may have kept a copy.'} if a real password was in it, change the password.
      </p>
    </Dialog>
  )
}
