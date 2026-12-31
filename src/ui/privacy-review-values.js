// @ts-check
/* The closed sets of the privacy review: the two answers a step takes, and what the review shows
   beside its steps. Each wire value is written once, here; a stored review holds the wire values. */

import { closed } from './closed-value.js'

/** The two answers. The label is what a finished step says. */
export const ReviewChoice = Object.freeze({
  Redact: closed('redact', 'redacted'),
  LeaveIn: closed('leave-in', 'left in'),
})

/** What the review shows beside its steps. */
export const ReviewPane = Object.freeze({
  Transcript: closed('transcript', 'transcript'),
  Images: closed('images', 'images'),
  Redacted: closed('redacted', 'already redacted'),
})

/** @typedef {(typeof ReviewChoice)[keyof typeof ReviewChoice]} ReviewChoiceValue */
/** @typedef {(typeof ReviewPane)[keyof typeof ReviewPane]} ReviewPaneValue */
/** @typedef {ReviewChoiceValue['wire']} ReviewChoiceWire */
/** @typedef {ReviewPaneValue['wire']} ReviewPaneWire */

/** How an automatically published session is taken back. The label is what its row says afterwards;
 *  a removal also names the collectives. */
export const TakeBack = Object.freeze({
  Remove: closed('remove-shares', 'removed'),
  Delete: closed('delete-session', 'deleted'),
})

/** @typedef {(typeof TakeBack)[keyof typeof TakeBack]} TakeBackValue */
/** @typedef {TakeBackValue['wire']} TakeBackWire */
