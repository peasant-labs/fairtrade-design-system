import { useEffect, useRef, useState } from 'react'
import { isHarness } from '@peasant-labs/schema'
import { ProviderIcon } from './ProviderIcon.jsx'
import './TranscriptRowTitle.css'

/* TranscriptRowTitle: the first cell of a one-line transcript row. The harness's mark leads, the
   host's own title follows, and a state that is worth saying sits beside it. In a table too narrow
   for columns the state takes its own line under the title, where neither squeezes the other.

   A host that also gives the title in words gets it held to two lines. A longer title then has a
   button under it that shows the rest in place, so a keyboard and a touch screen reach every word.

   The mark carries the harness's name for a screen reader. A harness this version does not know
   leaves its place empty, so the titles under each other still line up. */

const SHOW_ALL = 'show full title'
const SHORTEN = 'shorten title'

/**
 * @typedef {object} TranscriptRowTitleProps
 * @property {string | null} [harness] the wire harness, as the host received it.
 * @property {import('react').ReactNode} title the host's title, usually its link; it keeps its own case.
 * @property {string} [titleText] the title in words. With it the title is held to two lines, and `title` must be one element, such as its link.
 * @property {import('react').ReactNode} [status] a state worth saying, such as a `PublishStateLabel`. The ordinary state goes unsaid.
 */

/**
 * Attributes it does not name, such as an id or a host's data attributes, go on its own box.
 *
 * @param {TranscriptRowTitleProps & Omit<import('react').HTMLAttributes<HTMLDivElement>, 'title'>} props
 */
export default function TranscriptRowTitle({ harness = null, title, titleText, status = null, className = '', ...rest }) {
  const { box, cut, open, setOpen } = useTwoLines(titleText)
  return (
    <div className={['trow', className].filter(Boolean).join(' ')} {...rest}>
      <span className="trow-mark">{isHarness(harness) && <ProviderIcon harness={harness} accent label />}</span>
      <div className="trow-line">
        <div ref={box} className={titleText === undefined || open ? 'trow-title' : 'trow-title trow-short'}>
          {title}
          {cut && (
            <button type="button" className="trow-more" aria-label={`${open ? SHORTEN : SHOW_ALL}: ${titleText}`} onClick={() => setOpen(!open)}>
              {open ? SHORTEN : SHOW_ALL}
            </button>
          )}
        </div>
        {status != null && status !== false && <div className="trow-status">{status}</div>}
      </div>
    </div>
  )
}

/**
 * Whether two lines are too few for the title. That depends on the column's width and on the font,
 * so it is measured, and measured again when either changes. An open title keeps the button that
 * opened it.
 *
 * @param {string | undefined} text
 */
function useTwoLines(text) {
  const box = useRef(/** @type {HTMLDivElement | null} */ (null))
  const [cut, setCut] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const title = box.current?.firstElementChild
    if (text === undefined || open || !title || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => setCut(title.scrollHeight > title.clientHeight + 1)
    const watcher = new ResizeObserver(measure)
    watcher.observe(title)
    // the web font can add a line to a title that already fills its two, which moves no box
    document.fonts?.addEventListener('loadingdone', measure)
    return () => {
      watcher.disconnect()
      document.fonts?.removeEventListener('loadingdone', measure)
    }
  }, [open, text])
  return { box, cut: text !== undefined && cut, open, setOpen }
}
