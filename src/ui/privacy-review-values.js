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

/** Why automatic publishing, which is on for the repository, leaves this session out. The host says which. */
export const AutoPublishLeftOut = Object.freeze({
  Earlier: closed('started-earlier', 'started before'),
  FolderUnknown: closed('folder-unknown', 'folder unknown'),
})

/** @typedef {(typeof AutoPublishLeftOut)[keyof typeof AutoPublishLeftOut]['wire']} AutoPublishLeftOutWire */

/** What happens to a session that was published automatically. The label is what its row says afterwards. */
export const UnshareChoice = Object.freeze({
  Unshare: closed('unshare', 'unshared'),
  Delete: closed('delete-session', 'deleted'),
})

/** @typedef {(typeof UnshareChoice)[keyof typeof UnshareChoice]} UnshareChoiceValue */
/** @typedef {UnshareChoiceValue['wire']} UnshareChoiceWire */
