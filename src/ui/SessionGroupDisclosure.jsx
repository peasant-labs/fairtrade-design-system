import { ChevronDown, ChevronRight } from 'lucide-react'

/* session group disclosure (.sgd-*): one collapsed count control that sits at
   the end of a session list, states how many rows the list holds back, and
   reveals them in place while it is open. Ported from village's local
   SessionGroupDisclosure so the design system owns the control once; the saved
   helper-group tree renders its chip through this same component. */

/**
 * SessionGroupDisclosure - the one collapsed count control for a session list.
 *
 * The label names the group's membership and its count ("orphan sessions 2")
 * and a chevron leads it. The control is compact: no indent and no trailing
 * hint, and the label stays on one line (a clipped label keeps its full text in
 * `title` when it is a string). The control is a real `<button>` with `aria-expanded` and
 * `aria-controls`, so the row it reveals is named, not inferred.
 *
 * Expansion state stays with the caller: a group is an aside, and a viewer who
 * opened it once has not asked for it to be open on every future visit. The
 * revealed content renders only while expanded, so a folded row cannot be
 * mistaken for a visible one and holds no page height.
 *
 * @param {object} props
 * @param {import('react').ReactNode} props.label - the control's text while OPEN
 * @param {import('react').ReactNode} props.collapsedLabel - the control's text
 *   while CLOSED; the caller writes it, because the sibling groups do not agree
 *   on a leading mark
 * @param {boolean} props.expanded
 * @param {() => void} props.onToggle
 * @param {string} props.rowsID - the `id` of the element this control reveals;
 *   the caller owns that element
 * @param {boolean} [props.bare] - drop the outer border when the group sits
 *   inside an already-bordered panel
 * @param {boolean} [props.indent] - @deprecated ignored; the control is always
 *   compact. Removed at the next breaking release (fairtrade-design-system#401).
 * @param {boolean} [props.showActionHint] - @deprecated ignored; the control
 *   never shows a trailing hint. Removed at the next breaking release (fairtrade-design-system#401).
 * @param {string} [props.testID] - base for the wrapper and control test ids:
 *   `<base>`, `<base>-toggle`, and `<base>-label`
 * @param {import('react').ReactNode} [props.children] - revealed only while
 *   expanded
 */
export default function SessionGroupDisclosure({
  label,
  collapsedLabel,
  expanded,
  onToggle,
  rowsID,
  bare = false,
  // `indent` and `showActionHint` are accepted and ignored (see the JSDoc above)
  testID = 'session-group-disclosure',
  children,
}) {
  const className = `sgd${bare ? ' sgd-bare' : ''}`
  const shown = expanded ? label : collapsedLabel
  return (
    <div className={className} data-testid={testID}>
      <button
        type="button"
        className="sgd-trigger"
        aria-expanded={expanded}
        aria-controls={rowsID}
        data-testid={`${testID}-toggle`}
        onClick={onToggle}
      >
        {expanded
          ? <ChevronDown className="sgd-chevron" aria-hidden="true" />
          : <ChevronRight className="sgd-chevron" aria-hidden="true" />}
        <span className="sgd-count" data-testid={`${testID}-label`} title={typeof shown === 'string' ? shown : undefined}>
          {shown}
        </span>
      </button>

      {expanded && children}
    </div>
  )
}
