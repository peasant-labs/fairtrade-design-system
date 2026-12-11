import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { pickDataAttributes } from './data-attributes.js'

/**
 * Dialog - a real, accessible modal dialog.
 *
 * `role="dialog"` + `aria-modal` + `aria-labelledby`; focus is trapped while
 * open; Escape and a scrim click close it; focus returns to the opener;
 * background scroll is locked. `size="wide"` uses `--dialog-w-wide` and becomes
 * a full-width bottom sheet below the md breakpoint. `dismissible={false}`
 * holds the dialog open while work is in flight: Escape and the scrim do nothing
 * and the close button is disabled.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {import('react').ReactNode} props.title
 * @param {string} [props.labelId='dlg-title']
 * @param {import('react').ReactNode} [props.children]
 * @param {import('react').ReactNode} [props.footer]
 * @param {import('react').RefObject<HTMLElement | null>} [props.returnFocusRef]
 * @param {'default' | 'wide'} [props.size='default']
 * @param {string} [props.className='']
 * @param {boolean} [props.dismissible=true]
 * @param {import('./data-attributes.js').DataAttributes} [props.panelProps] - consumer `data-*` attributes applied to the dialog panel element.
 */
export default function Dialog({ open, onClose, title, labelId = 'dlg-title', children, footer, returnFocusRef, size = 'default', className = '', dismissible = true, panelProps }) {
  const dialogRef = useRef(null)
  const [portalTarget, setPortalTarget] = useState(null)
  useEffect(() => { setPortalTarget(document.body) }, [])
  const onCloseRef = useRef(onClose)
  onCloseRef.current = dismissible ? onClose : () => {}
  const rfRef = useRef(returnFocusRef)
  rfRef.current = returnFocusRef

  useEffect(() => {
    if (!open || !portalTarget) return
    const prevFocus = document.activeElement
    const dlg = dialogRef.current
    const focusables = () =>
      [...dlg.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.offsetParent !== null || el === document.activeElement)
    ;(focusables()[0] || dlg).focus()

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusables()
      if (!items.length) {
        e.preventDefault()
        dlg.focus()
        return
      }
      const a = items[0]
      const z = items[items.length - 1]
      if (!dlg.contains(document.activeElement)) {
        e.preventDefault()
        ;(e.shiftKey ? z : a).focus()
      } else if (e.shiftKey && document.activeElement === a) {
        e.preventDefault()
        z.focus()
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault()
        a.focus()
      }
    }
    const onFocus = (e) => {
      if (!dlg.contains(e.target)) (focusables()[0] || dlg).focus()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('focusin', onFocus)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('focusin', onFocus)
      document.body.style.overflow = prevOverflow
      const rf = rfRef.current
      const target = (rf && rf.current) || prevFocus
      if (target && typeof target.focus === 'function') requestAnimationFrame(() => target.focus())
    }
  }, [open, portalTarget])

  if (!open || !portalTarget) return null
  const panelDataProps = pickDataAttributes(panelProps)
  return createPortal(
    <div className="dlg-overlay" onMouseDown={(e) => { if (dismissible && e.target.classList.contains('scrim')) onClose() }}>
      <div className="scrim" />
      <div
        {...panelDataProps}
        className={['dialog', 'framed', size === 'wide' ? 'dialog-wide' : '', className].filter(Boolean).join(' ')}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        tabIndex={-1}
      >
        <div className="dlg-head">
          <h3 id={labelId}>{title}</h3>
          <button className="btn btn-ghost btn-icon" aria-label="close dialog" onClick={onClose} disabled={!dismissible}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="dlg-body">{children}</div>
        {footer && <div className="dlg-foot">{footer}</div>}
      </div>
    </div>,
    portalTarget,
  )
}
