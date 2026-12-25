import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import BrandMark from './BrandMark.jsx'

/* a self-contained, accessible dropdown menu (the react version of the overlays-section live
   specimen). the trigger reuses .btn + .menu-trigger and declares aria-haspopup="menu" +
   aria-expanded; the open popout is a .menu-pop.menu-float with a role="menu" list of
   role="menuitem" rows (icon + .menu-text + optional .menu-kbd shortcut, .menu-danger variant,
   aria-disabled rows skipped). keyboard/focus behavior is ported from App.jsx's [data-menu-trigger]
   useEffect: click/Down/Up opens (Down -> first item, Up -> last), arrows move between enabled
   items, Home/End jump, Esc/Tab/outside-click close, and Esc returns focus to the trigger.
   reuses the .menu-* styles with zero new css. */

// an open menu keeps this far from the sides of the window: the page inset, in pixels
const INSET = 16

/**
 * @typedef {Object} MenuItem
 * @property {string}   label            row label (passed-through children case preserved)
 * @property {React.ComponentType<any>} [icon]    leading lucide icon component (e.g. icon={Copy})
 * @property {string}   [brand]          leading provider mark (e.g. brand="claude-code"); takes precedence over icon
 * @property {string}   [kbd]            right-aligned shortcut hint (e.g. "⌘D")
 * @property {boolean}  [danger]         destructive (.menu-danger) variant - clay, keeps icon + label
 * @property {boolean}  [disabled]       aria-disabled row, skipped by arrow keys, not selectable
 * @property {boolean}  [separator]      a role="separator" .menu-sep hairline row, skipped by keyboard nav
 * @property {() => void} [onSelect]     invoked when the row is chosen (click or Enter/Space)
 */

/**
 * Menu - a dropdown menu controlled by a single trigger button.
 *
 * @param {Object} props
 * @param {React.ReactNode} [props.label]           trigger label (lowercase chrome by default); omit it with `icon`
 * @param {MenuItem[]} [props.items=[]]             menu rows
 * @param {'start'|'end'} [props.align='start']     which edge of the trigger the popout aligns to
 * @param {React.ReactNode} [props.caption]         optional .menu-cap caption rendered inside the popout before the list
 * @param {boolean} [props.defaultOpen=false]       render with the popout already open (specimen / screenshot state)
 * @param {React.ComponentType<any>} [props.icon]   icon-only trigger: the glyph replaces the label and the caret
 * @param {string} [props.ariaLabel]               the trigger's accessible name; required with `icon`, and the menu's name
 * @param {'sm'|'md'} [props.size='md']             `sm` uses the compact control height (header rows)
 * @param {'bottom'|'top'} [props.side='bottom']    which side of the trigger the popout opens on; `top` for a
 *        trigger at the foot of a column (a sidebar's account row)
 * @param {string} [props.triggerClassName]         a host-drawn trigger: these classes replace the button's own,
 *        and the caret is left out, so a row can be its own menu trigger
 */
export default function Menu({ label, items = [], align = 'start', caption, defaultOpen = false, icon: TriggerIcon, ariaLabel, size = 'md', side = 'bottom', triggerClassName }) {
  const [open, setOpen] = useState(defaultOpen)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const focusFrame = useRef(null)
  const openRef = useRef(defaultOpen)
  const menuId = useId()

  // index of each item that is selectable (skips aria-disabled rows AND role="separator" rows),
  // matching App.jsx's items() helper that queries [role="menuitem"]:not([aria-disabled="true"]).
  const enabledIndexes = items.map((it, i) => (it.disabled || it.separator ? -1 : i)).filter((i) => i >= 0)

  // focus an item row by its index into `items`. refs are collected per-render below.
  const itemRefs = useRef([])
  const focusItem = (idx) => {
    if (idx == null || idx < 0) return
    itemRefs.current[idx]?.focus()
  }
  const firstEnabled = () => enabledIndexes[0]
  const lastEnabled = () => enabledIndexes[enabledIndexes.length - 1]

  const openMenu = (which) => {
    openRef.current = true
    setOpen(true)
    // wait for the popout to render, then place focus on the first / last enabled item
    if (focusFrame.current != null) cancelAnimationFrame(focusFrame.current)
    focusFrame.current = requestAnimationFrame(() => {
      focusFrame.current = null
      if (openRef.current) focusItem(which === 'last' ? lastEnabled() : firstEnabled())
    })
  }
  const close = (returnFocus) => {
    openRef.current = false
    if (focusFrame.current != null) cancelAnimationFrame(focusFrame.current)
    focusFrame.current = null
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }

  useEffect(() => () => {
    if (focusFrame.current != null) cancelAnimationFrame(focusFrame.current)
  }, [])

  // outside-click + Tab-out dismissal (Esc is handled on the menu so it can return focus)
  useEffect(() => {
    if (!open) return
    const onDocDown = (e) => {
      if (!menuRef.current?.contains(e.target) && !triggerRef.current?.contains(e.target)) close(false)
    }
    document.addEventListener('mousedown', onDocDown)
    return () => document.removeEventListener('mousedown', onDocDown)
  }, [open])

  /* a menu lines up with its button, and moves sideways only when that puts it outside the page
     inset. A button can be nearer the edge than the inset, and then its own edge is the limit. The
     move is a margin, so it never fights the menuIn slide. */
  useLayoutEffect(() => {
    const pop = menuRef.current, trigger = triggerRef.current
    if (!open || !pop || !trigger) return undefined
    const place = () => {
      pop.style.marginInline = ''
      const box = pop.getBoundingClientRect(), button = trigger.getBoundingClientRect()
      const first = Math.min(INSET, button.left), last = Math.max(document.documentElement.clientWidth - INSET, button.right)
      const move = Math.round(Math.max(first - box.left, Math.min(0, last - box.right)))
      // the edge that `align` pins is moved by its own margin, and the other margin keeps the width
      if (move) pop.style.marginInline = `${move}px ${-move}px`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, align])

  const onTriggerClick = (e) => {
    e.preventDefault()
    open ? close(true) : openMenu('first')
  }
  const onTriggerKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); openMenu('first') }
    else if (e.key === 'ArrowUp') { e.preventDefault(); openMenu('last') }
    else if (e.key === 'Escape' && openRef.current) { e.preventDefault(); close(true) }
  }

  const onMenuKey = (e) => {
    const order = enabledIndexes
    if (!order.length) {
      if (e.key === 'Escape') { e.preventDefault(); close(true) }
      else if (e.key === 'Tab') close(false)
      return
    }
    const active = itemRefs.current.indexOf(document.activeElement)
    const pos = order.indexOf(active)
    if (e.key === 'Escape') { e.preventDefault(); close(true) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(order[(pos + 1) % order.length]) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(order[(pos - 1 + order.length) % order.length]) }
    else if (e.key === 'Home') { e.preventDefault(); focusItem(order[0]) }
    else if (e.key === 'End') { e.preventDefault(); focusItem(order[order.length - 1]) }
    else if (e.key === 'Tab') close(false)
  }

  const choose = (item) => {
    if (item.disabled) return
    item.onSelect?.()
    close(true)
  }
  const onItemKey = (item) => (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(item) }
  }

  return (
    <div className="menu-anchor">
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName ? 'menu-trigger ' + triggerClassName : 'btn btn-secondary menu-trigger' + (size === 'sm' ? ' btn-sm' : '') + (TriggerIcon ? ' btn-icon' : '')}
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        aria-controls={menuId}
        aria-label={ariaLabel}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKey}
      >
        {TriggerIcon
          ? <TriggerIcon size={14} aria-hidden="true" />
          : triggerClassName ? label : <>{label} <ChevronDown className="menu-caret" aria-hidden="true" /></>}
      </button>
      <div
        ref={menuRef}
        className="menu-pop menu-float"
        id={menuId}
        hidden={!open}
        data-align={align}
        data-side={side}
      >
        {caption != null && <p className="menu-cap">{caption}</p>}
        <ul className="menu-list" role="menu" aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)} onKeyDown={onMenuKey}>
          {items.map((item, i) => {
            if (item.separator) return <li key={i} role="separator" className="menu-sep" />
            const Icon = item.icon
            return (
              <li
                key={i}
                ref={(el) => (itemRefs.current[i] = el)}
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled ? 'true' : undefined}
                className={'menu-item' + (item.danger ? ' menu-danger' : '')}
                onClick={() => { if (!item.disabled) choose(item) }}
                onKeyDown={onItemKey(item)}
              >
                {item.brand ? <BrandMark name={item.brand} /> : Icon && <Icon aria-hidden="true" />}
                <span className="menu-text">{item.label}</span>
                {item.kbd && <kbd className="kbd menu-kbd">{item.kbd}</kbd>}
              </li>
            )
          })}
          {!items.length && (
            <li className="menu-item menu-empty" aria-disabled="true">
              <span className="menu-text">no actions</span>
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}
