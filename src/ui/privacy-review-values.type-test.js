// @ts-check
/* Contract type-test for the privacy review: a host may pass an answer or a pane as its wire
   value but never an unknown one, and what `privacyReviewCounts` returns fits the publish popup's
   `review` as it is. Enforced by `pnpm test:contract`. */

import { privacyReviewCounts, startPrivacyReview } from './index.js'

/** @type {import('./index.js').ReviewData} */
const data = {
  groups: [{ id: 'emails', label: 'email addresses', one: 'email address', noun: { one: 'email', many: 'emails' } }],
  steps: [{ id: 's1', group: 'emails', text: 'a (at) b.example', at: { turnIndex: 0 } }],
}
/** @type {import('./index.js').PublishReview} */
const popup = { ...privacyReviewCounts(data, startPrivacyReview()), redacted: { count: 3, one: 'detail', many: 'details' } }
/** @type {import('./index.js').PrivacyReviewValue} */
const answered = startPrivacyReview({ answers: { s1: { choice: 'redact', always: true } }, pane: 'images' })
/** @type {import('./index.js').PrivacyReviewValue} */
// @ts-expect-error - an unknown answer is refused
const unknownAnswer = startPrivacyReview({ answers: { s1: { choice: 'hide' } } })
/** @type {import('./index.js').PrivacyReviewValue} */
// @ts-expect-error - an unknown pane is refused
const unknownPane = startPrivacyReview({ pane: 'video' })
void [popup, answered, unknownAnswer, unknownPane]
