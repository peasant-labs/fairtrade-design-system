import { useId } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Disclosure } from './table/library-pickers.jsx'
import { formatInteger } from './format.js'
import './ViewMenu.css'

/* ViewMenu: one button for how a list is shown. Its panel holds the host's parts under short
   captions, such as what to show, which projects and which columns: `ViewMenuOne` where one option
   is on, `ViewMenuMany` where any number are. Every choice is a native radio or checkbox, applies at
   once and leaves the panel open, so several can change in one visit.

   It is controlled: the host holds the choices and keeps them where it wants to. */

/**
 * @template {string} Value
 * @typedef {object} ViewOption
 * @property {Value} value the host's own key, unique in its part.
 * @property {string} label
 * @property {number} [count] how many rows it stands for.
 * @property {boolean} [ownCase] true for a name a person gave, such as a project's: it keeps its case.
 */

/**
 * @param {object} props
 * @param {import('react').ReactNode} props.children the parts: `ViewMenuOne` and `ViewMenuMany`.
 * @param {string} [props.label] the button's word, and the panel's name.
 * @param {string} [props.value] what the button says about a choice that hides something, such as "2 of 4 projects".
 * @param {number} [props.count] how many choices are on that hide something. The button says "2 on" in place of a `value`, and keeps the number beside its icon on a phone. Zero says nothing.
 * @param {import('react').ElementType} [props.icon]
 * @param {boolean} [props.alignEnd] true when the button is at the end of its line: the panel then lines up with the button's end.
 * @param {boolean} [props.iconOnPhone] true to show only the icon on a phone, where the button shares its line; the words stay its name.
 * @param {string} [props.className]
 */
export default function ViewMenu({ children, label = 'view', value, count = 0, icon = SlidersHorizontal, alignEnd = false, iconOnPhone = false, className = '' }) {
  const classes = ['vmenu', alignEnd && 'vmenu-end', iconOnPhone && 'vmenu-icon-on-phone', className].filter(Boolean).join(' ')
  const said = count > 0 ? `${formatInteger(count)} on` : value
  return (
    <Disclosure className={classes} icon={icon} triggerLabel={said ? `${label}: ${said}` : label} triggerMark={count > 0 && <span className="vmenu-count tnum" aria-hidden="true">{formatInteger(count)}</span>} panelLabel={label} role="group">
      {children}
    </Disclosure>
  )
}

/**
 * A part of the menu where one option is on. Without options it draws nothing.
 *
 * @template {string} Value
 * @param {object} props
 * @param {string} props.label the part's caption.
 * @param {readonly ViewOption<Value>[]} props.options
 * @param {Value} props.value
 * @param {(value: Value) => void} props.onChange
 */
export function ViewMenuOne({ label, options, value, onChange }) {
  const name = useId()
  return (
    <ViewPart label={label} role="radiogroup" options={options} mark={(option) => (
      <input type="radio" className="is-radio-dot" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
    )} />
  )
}

/**
 * A part of the menu where any number of options are on. Without options it draws nothing.
 *
 * @template {string} Value
 * @param {object} props
 * @param {string} props.label the part's caption.
 * @param {readonly ViewOption<Value>[]} props.options
 * @param {readonly Value[]} props.value
 * @param {(value: readonly Value[]) => void} props.onChange receives every value that is on, in the options' order. A value no option names is kept, after them, until the reader clears the part.
 * @param {boolean} [props.bulk] true for a list that can be long, such as projects: adds `select all` and `clear` beside the caption.
 */
export function ViewMenuMany({ label, options, value, onChange, bulk = false }) {
  const known = options.map((option) => option.value)
  const unknown = value.filter((option) => !known.includes(option))
  /** @param {Value} changed */
  const toggle = (changed) => {
    const on = new Set(value)
    if (!on.delete(changed)) on.add(changed)
    onChange([...known.filter((option) => on.has(option)), ...unknown])
  }
  return (
    <ViewPart label={label} role="group" options={options} actions={bulk && (
      <span className="vmenu-bulk">
        <button type="button" className="btn btn-ghost btn-sm" aria-label={`select all ${label}`} onClick={() => onChange([...known, ...unknown])}>select all</button>
        <button type="button" className="btn btn-ghost btn-sm" aria-label={`clear ${label}`} onClick={() => onChange([])}>clear</button>
      </span>
    )} mark={(option) => (
      <input type="checkbox" className="check-box" checked={value.includes(option.value)} onChange={() => toggle(option.value)} />
    )} />
  )
}

/**
 * @template {string} Value
 * @param {{ label: string, role: 'group' | 'radiogroup', options: readonly ViewOption<Value>[], actions?: import('react').ReactNode, mark: (option: ViewOption<Value>) => import('react').ReactNode }} props
 */
function ViewPart({ label, role, options, actions, mark }) {
  const caption = useId()
  if (options.length === 0) return null
  return (
    <div className="vmenu-part" role={role} aria-labelledby={caption}>
      <div className="vmenu-head">
        <p className="menu-cap" id={caption}>{label}</p>
        {actions}
      </div>
      {options.map((option) => (
        <label key={option.value} className="libt-pick-row">
          {mark(option)}
          <span className={option.ownCase ? 'libt-pick-label vmenu-own' : 'libt-pick-label'}>{option.label}</span>
          {option.count !== undefined && <span className="libt-pick-note tnum">{formatInteger(option.count)}</span>}
        </label>
      ))}
    </div>
  )
}
