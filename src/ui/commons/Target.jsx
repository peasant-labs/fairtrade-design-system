/**
 * Where a commons row leads: a destination the host names renders as a link; a callback alone
 * renders as a button. A plain click on a link goes through the host's callback; a modified click
 * (a new tab) stays the browser's.
 *
 * @param {object} props
 * @param {string | null} [props.href]
 * @param {() => void} [props.onOpen]
 * @param {string} [props.className]
 * @param {import('react').ReactNode} props.children
 */
export default function Target({ href, onOpen, className = '', children }) {
  if (href) {
    /** @param {import('react').MouseEvent} event */
    const onClick = (event) => {
      if (!onOpen || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      onOpen()
    }
    return <a className={className} href={href} onClick={onClick}>{children}</a>
  }
  if (onOpen) return <button type="button" className={`${className} cmg-link-button`} onClick={onOpen}>{children}</button>
  return <span className={className}>{children}</span>
}
