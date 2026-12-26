// @ts-check
/* How an open panel stays inside the window. The panel is positioned by its own CSS; these two
   rules correct that place after it is measured, and only when it would leave the window. */

import { closed } from './closed-value.js'

/** The side of its button an open panel is on, as its CSS reads it from `data-side`. */
export const PanelSide = Object.freeze({
  Bottom: closed('bottom', 'under the button'),
  Top: closed('top', 'above the button'),
})

/** An open panel keeps this far from the sides of the window: the page inset, in pixels. */
const INSET = 16

/**
 * Move a panel sideways when lining it up with its button puts it outside the page inset. A button
 * can be nearer the edge than the inset, and then its own edge is the limit. The move is a margin,
 * so it never fights an entrance animation.
 *
 * @param {HTMLElement} panel
 * @param {HTMLElement} trigger
 */
export function keepInsideSides(panel, trigger) {
  panel.style.marginInline = ''
  const box = panel.getBoundingClientRect(), button = trigger.getBoundingClientRect()
  const first = Math.min(INSET, button.left), last = Math.max(document.documentElement.clientWidth - INSET, button.right)
  const move = Math.round(Math.max(first - box.left, Math.min(0, last - box.right)))
  // the edge the panel is pinned by is moved by its own margin, and the other margin keeps the width
  if (move) panel.style.marginInline = `${move}px ${-move}px`
}

/**
 * Keep a panel inside the window's height: under its button when it fits there, else on the side
 * with more room, and never taller than that side. The panel's CSS reads `data-side` and scrolls
 * inside itself. A shortened panel ends halfway through a row, so a reader sees that there is more
 * where the system hides its scrollbars. Above the button, the page's own scroll padding is left
 * free for a sticky bar.
 *
 * @param {HTMLElement} panel
 * @param {HTMLElement} trigger
 * @param {ArrayLike<Element>} rows the panel's rows, in order. Captions between them are not rows.
 */
export function keepInsideHeight(panel, trigger, rows) {
  panel.style.maxBlockSize = ''
  panel.dataset.side = PanelSide.Bottom.wire
  const box = panel.getBoundingClientRect(), button = trigger.getBoundingClientRect(), root = document.documentElement
  const gap = box.top - button.bottom
  const under = root.clientHeight - INSET - button.bottom - gap
  const above = button.top - gap - INSET - (Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0)
  if (box.height <= under) return
  if (above > under) panel.dataset.side = PanelSide.Top.wire
  const room = Math.max(under, above)
  if (box.height <= room) return
  const top = panel.getBoundingClientRect().top
  const middles = Array.from(rows, (row) => { const at = row.getBoundingClientRect(); return at.top + at.height / 2 - top })
  // the last row whose middle fits, and never less than the first row and half of the second
  const fitting = middles.filter((middle, index) => index > 0 && middle <= room)
  panel.style.maxBlockSize = `${fitting[fitting.length - 1] ?? middles[1] ?? room}px`
}
