// @ts-check
/* privacy-review: the state of a privacy review and every change a person can make to it, as pure
   functions. The host keeps the value (a plain, JSON-safe object) and hands it back; the parts call
   these and pass on the result, so every app moves, undoes and counts the same way.

   Nothing here decides what blocks publishing, what a possible password is, or what is really
   redacted: it holds the person's answers, and the host acts on them. */

import { ReviewChoice, ReviewPane } from './privacy-review-values.js'
import { joinWords, plural, positionWords } from './privacy-review-words.js'

/**
 * One kind of thing to review, in the host's words.
 * @typedef {object} ReviewGroup
 * @property {string} id
 * @property {string} label - the heading over its steps ("possible passwords").
 * @property {string} [one] - the same for one ("possible password"); also the open step's kind.
 * @property {string} [note] - one line under the heading, shown while something in it is undecided.
 * @property {{ one: string, many: string }} [noun] - how the publish popup counts it ("email", "emails"); defaults to `one` and `label`.
 */

/**
 * Where a step's text is in the transcript.
 * @typedef {object} ReviewPlace
 * @property {number} turnIndex
 * @property {string} [toolId] - the tool call that holds it, when it is inside one; it is opened.
 */

/**
 * One kind of file the person's agent loaded by itself, with a choice of its own.
 * @typedef {import('./privacy-review-words.js').LoadedFiles & { id: string, setting?: import('./privacy-review-values.js').ReviewChoiceWire }} ReviewFiles
 * `id` is also the key of its answer, so it differs from every step's id. `setting` is what an "always" setting decided; the person can still choose otherwise here.
 */

/**
 * One thing to decide on.
 * @typedef {object} ReviewStep
 * @property {string} id
 * @property {string} group - a ReviewGroup id.
 * @property {string} [text] - the text to redact or leave in, exactly as recorded. For an image, what it is ("a face in image 9").
 * @property {boolean} [images] - this step is every image from tools together; its words come from the images.
 * @property {ReadonlyArray<ReviewFiles>} [files] - this step is the instruction and memory files the agent loaded; its words come from them. `redact` leaves a kind out, `leave-in` includes it. A kind without an answer or a setting is left out.
 * @property {string} [image] - the id of the one image this step is about.
 * @property {string} [place] - where it is, in words ("user #1").
 * @property {number} [count] - how many places it is in, this one included.
 * @property {string} [reason] - why it is suggested ("a person’s full name").
 * @property {{ example: string }} [common] - the host found that this is a common word; `example` is one harmless use of it.
 * @property {string} [agent] - the BrandMark name of the agent that suggested it; an empty string for an agent with no mark.
 * @property {ReviewPlace} [at]
 */

/**
 * @typedef {object} ReviewImage
 * @property {string} id
 * @property {string} src - an address the host lets the page load.
 * @property {string} [alt]
 * @property {number} [turnIndex] - the turn whose tool made it.
 * @property {string} [source] - what made it, in words ("browser tool").
 */

/**
 * Something that was redacted before the review.
 * @typedef {object} RedactedDetail
 * @property {string} id
 * @property {string} category - a RedactedCategory id.
 * @property {string} text - as it is in the session.
 * @property {string} replacement - what readers see.
 * @property {number} count - how many times it was found.
 * @property {boolean} [asksFirst] - leaving it in needs a second yes (a key).
 */

/** @typedef {{ id: string, label: string }} RedactedCategory a category and its plain word ("keys"), from the host */

/**
 * What there is to review.
 * @typedef {object} ReviewData
 * @property {ReadonlyArray<ReviewGroup>} groups - in the order they are shown.
 * @property {ReadonlyArray<ReviewStep>} steps
 * @property {ReadonlyArray<ReviewImage>} [images]
 * @property {ReadonlyArray<RedactedDetail>} [redacted]
 */

/** @typedef {{ choice: import('./privacy-review-values.js').ReviewChoiceWire, always?: boolean }} ReviewAnswer */
/** @typedef {{ reviewed: ReadonlyArray<string>, redacted: ReadonlyArray<string> }} ReviewImages the ids of the images that were there when the person decided, and of the redacted ones. An image a later scan adds is in neither, so the step opens again. */
/** @typedef {Readonly<Record<string, ReviewAnswer>>} ReviewAnswers */

/**
 * What one undo brings back.
 * @typedef {object} ReviewMoment
 * @property {ReviewAnswers} answers
 * @property {ReviewImages} images
 * @property {ReadonlyArray<string>} leftIn
 * @property {string | null} openId
 * @property {import('./privacy-review-values.js').ReviewPaneWire} pane
 */

/**
 * @typedef {object} ReviewBefore
 * @property {Readonly<Record<string, ReviewAnswers>>} groupsBefore - each group's answers before its "all" button.
 * @property {ReviewImages | null} imagesBefore - the images before include all or include none.
 * @property {ReadonlyArray<ReviewMoment>} history
 */

/**
 * A person's review so far. JSON-safe, so a host can store it.
 * @typedef {ReviewMoment & ReviewBefore} PrivacyReviewValue
 */

/** @typedef {{ value: PrivacyReviewValue, said: string }} ReviewChange a new value, and what happened in words for a screen reader */

/** @type {ReviewImages} */
const NO_IMAGES = Object.freeze({ reviewed: Object.freeze([]), redacted: Object.freeze([]) })

/** The undo steps kept. */
const HISTORY_LIMIT = 200

/**
 * A review nobody has started.
 * @param {Partial<ReviewMoment>} [start]
 * @returns {PrivacyReviewValue}
 */
export function startReview(start = {}) {
  return {
    answers: {},
    images: NO_IMAGES,
    leftIn: [],
    openId: null,
    pane: ReviewPane.Transcript.wire,
    ...start,
    groupsBefore: {},
    imagesBefore: null,
    history: [],
  }
}

/* ── reading it ─────────────────────────────────────────────────────────── */

/**
 * The steps in the order they are shown: by group, then as the host gave them.
 * @param {ReviewData} data
 * @returns {ReviewStep[]}
 */
export function orderedSteps(data) {
  const known = new Set(data.groups.map((group) => group.id))
  const stray = data.steps.find((step) => !known.has(step.group))
  if (stray) throw new TypeError(`PrivacyReview: step ${JSON.stringify(stray.id)} is in group ${JSON.stringify(stray.group)}, which is not one of ${[...known].join(', ')}.`)
  return data.groups.flatMap((group) => data.steps.filter((step) => step.group === group.id))
}

/** Every image there is now was there when the person decided. @param {ReviewData} data @param {PrivacyReviewValue} value */
function imagesReviewed(data, value) {
  const reviewed = new Set(value.images.reviewed)
  return reviewed.size > 0 && (data.images ?? []).every((image) => reviewed.has(image.id))
}

/** What holds for one kind of file: the person's answer, or else the setting. @param {PrivacyReviewValue} value @param {ReviewFiles} kind */
export const fileChoice = (value, kind) => value.answers[kind.id]?.choice ?? kind.setting

/** The person answered for one of the kinds, whatever a setting says. @param {PrivacyReviewValue} value @param {ReviewStep} step */
export const answeredFiles = (value, step) => !!step.files?.some((kind) => value.answers[kind.id])

/** @param {ReviewData} data @param {PrivacyReviewValue} value @param {ReviewStep} step */
export function isDecided(data, value, step) {
  if (step.images) return imagesReviewed(data, value)
  if (step.files) return step.files.every((kind) => fileChoice(value, kind) !== undefined)
  return value.answers[step.id] !== undefined
}

/**
 * The step that is open. A finished review opens again by itself when a new step arrives.
 * @param {ReviewData} data
 * @param {PrivacyReviewValue} value
 * @returns {ReviewStep | null}
 */
export function openStep(data, value) {
  const steps = orderedSteps(data)
  return steps.find((step) => step.id === value.openId) ?? steps.find((step) => !isDecided(data, value, step)) ?? null
}

/** @param {number} total @param {number} redacted */
export function imageWords(total, redacted) {
  if (redacted === 0) return `all ${total} included`
  if (redacted >= total) return 'none included'
  return `${total - redacted} included, ${redacted} redacted`
}

/** How many of the images there are now are redacted. @param {ReviewData} data @param {PrivacyReviewValue} value */
export function redactedImageCount(data, value) {
  const redacted = new Set(value.images.redacted)
  return (data.images ?? []).filter((image) => redacted.has(image.id)).length
}

/** @param {string | undefined} choice */
const fileResult = (choice) => (choice === ReviewChoice.LeaveIn.wire ? 'included' : 'left out')

/** "left out", "left out by your settings", or "instructions included, memory left out". @param {PrivacyReviewValue} value @param {ReviewStep} step */
function filesResult(value, step) {
  const kinds = step.files ?? []
  const results = kinds.map((kind) => fileResult(fileChoice(value, kind)))
  if (new Set(results).size > 1) return kinds.map((kind, index) => `${kind.label} ${results[index]}`).join(', ')
  return answeredFiles(value, step) ? results[0] : `${results[0]} by your settings`
}

/**
 * What a decided step says beside itself.
 * @param {ReviewData} data
 * @param {PrivacyReviewValue} value
 * @param {ReviewStep} step
 */
export function resultWords(data, value, step) {
  if (step.images) return imageWords(data.images?.length ?? 0, redactedImageCount(data, value))
  if (step.files) return filesResult(value, step)
  const answer = value.answers[step.id]
  if (!answer) return ''
  if (answer.choice === ReviewChoice.Redact.wire) return answer.always ? 'redacted from now on' : ReviewChoice.Redact.label
  return ReviewChoice.LeaveIn.label
}

/** What a step is called. @param {ReviewData} data @param {ReviewStep} step */
export function stepText(data, step) {
  if (step.images) return `${plural(data.images?.length ?? 0, 'image', 'images')} from tools`
  return step.files ? joinWords(step.files.map((kind) => kind.label)) : step.text ?? ''
}

/** What a finished step's line is called: short, so its result keeps the room. @param {ReviewData} data @param {ReviewStep} step */
export function lineText(data, step) {
  if (step.images) return 'images'
  return step.files && step.files.length > 1 ? 'files' : stepText(data, step)
}

/** @param {ReviewData} data @param {PrivacyReviewValue} value */
function whereWords(data, value) {
  const open = openStep(data, value)
  if (!open) return 'everything is reviewed'
  const steps = orderedSteps(data)
  return `${positionWords(steps.indexOf(open) + 1, steps.length)}, ${stepText(data, open)}`
}

/**
 * The counts the publish popup shows. It counts and decides nothing: what blocks publishing is the
 * host's to add. The agent's files are not in what remains: until someone decides they are left out,
 * so nothing about them is waiting to go out.
 * @param {ReviewData} data
 * @param {PrivacyReviewValue} value
 */
export function reviewCounts(data, value) {
  const all = orderedSteps(data)
  const steps = all.filter((step) => !step.files)
  const files = all.flatMap((step) => step.files ?? [])
  const left = steps.filter((step) => !isDecided(data, value, step))
  const imageTotal = data.images?.length ?? 0
  const remaining = data.groups.flatMap((group) => {
    const count = left.filter((step) => step.group === group.id).reduce((sum, step) => sum + (step.images ? imageTotal : 1), 0)
    return count ? [{ count, one: group.noun?.one ?? group.one ?? group.label, many: group.noun?.many ?? group.label }] : []
  })
  const answers = steps.flatMap((step) => (value.answers[step.id] ? [value.answers[step.id].choice] : []))
  const leftIn = new Set(value.leftIn)
  return {
    remaining,
    started: left.length < steps.length || all.some((step) => answeredFiles(value, step)),
    reviewed: steps.length === 0 ? undefined : {
      redacted: answers.filter((choice) => choice === ReviewChoice.Redact.wire).length,
      leftIn: answers.filter((choice) => choice === ReviewChoice.LeaveIn.wire).length,
      ...(steps.some((step) => step.images) ? { images: { included: imageTotal - redactedImageCount(data, value) } } : {}),
    },
    files: files.length === 0 ? undefined : files.map((kind) => ({
      label: kind.label,
      names: kind.names,
      count: kind.count,
      included: fileChoice(value, kind) === ReviewChoice.LeaveIn.wire,
      bySettings: !value.answers[kind.id] && kind.setting !== undefined,
    })),
    leftIn: {
      count: (data.redacted ?? []).reduce((sum, detail) => sum + (leftIn.has(detail.id) ? detail.count : 0), 0),
      keys: (data.redacted ?? []).filter((detail) => detail.asksFirst && leftIn.has(detail.id)).length,
    },
  }
}

/* ── changing it ────────────────────────────────────────────────────────── */

/**
 * Keep this moment, then change it.
 * @param {PrivacyReviewValue} value
 * @param {Partial<PrivacyReviewValue>} change
 * @returns {PrivacyReviewValue}
 */
function remember(value, change) {
  // the already redacted list stays open across an undo; the image grid does not come back by itself
  const pane = value.pane === ReviewPane.Redacted.wire ? value.pane : ReviewPane.Transcript.wire
  const moment = { answers: value.answers, images: value.images, leftIn: value.leftIn, openId: value.openId, pane }
  return { ...value, ...change, history: [...value.history, moment].slice(-HISTORY_LIMIT) }
}

/** @param {ReviewAnswers} answers @param {Readonly<Record<string, ReviewAnswer | null>>} changes @returns {ReviewAnswers} */
function withAnswers(answers, changes) {
  const next = { ...answers }
  for (const [id, answer] of Object.entries(changes)) {
    if (answer) next[id] = answer
    else delete next[id]
  }
  return next
}

/** @param {ReviewImages} images @param {string} id @param {boolean} redact @returns {ReviewImages} */
function withImage(images, id, redact) {
  const rest = images.redacted.filter((entry) => entry !== id)
  return { ...images, redacted: redact ? [...rest, id] : rest }
}

/** A step about one image and that image are one decision, so they change together.
 * @param {readonly ReviewStep[]} steps @param {ReviewImages} images @param {ReviewAnswers} answers */
function imagesFromAnswers(steps, images, answers) {
  return steps.reduce((next, step) => (step.image ? withImage(next, step.image, answers[step.id]?.choice === ReviewChoice.Redact.wire) : next), images)
}

/** @param {readonly ReviewStep[]} steps @param {ReviewAnswers} answers @param {ReviewImages} images */
function answersFromImages(steps, answers, images) {
  const redacted = new Set(images.redacted)
  return withAnswers(answers, Object.fromEntries(steps.flatMap((step) => (step.image && answers[step.id]
    ? [[step.id, redacted.has(step.image) ? { choice: ReviewChoice.Redact.wire } : { choice: ReviewChoice.LeaveIn.wire }]]
    : []))))
}

/** The next undecided step after `id`, going round once. @param {ReviewData} data @param {PrivacyReviewValue} value @param {string | null} id */
function nextOpen(data, value, id) {
  const steps = orderedSteps(data)
  const from = steps.findIndex((step) => step.id === id)
  return [...steps.slice(from + 1), ...steps.slice(0, from + 1)].find((step) => !isDecided(data, value, step))?.id ?? null
}

/** @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} id @returns {PrivacyReviewValue} */
const advance = (data, value, id) => ({ ...value, openId: nextOpen(data, value, id), pane: ReviewPane.Transcript.wire })

/** @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} [first] @returns {ReviewChange} */
const change = (data, value, first) => ({ value, said: [first, whereWords(data, value)].filter(Boolean).join('. ') })

/**
 * Answer a step and go on to the next undecided one. The same answer again takes it back and stays.
 * @param {ReviewData} data
 * @param {PrivacyReviewValue} value
 * @param {string} id
 * @param {import('./privacy-review-values.js').ReviewChoiceWire} choice
 * @param {{ always?: boolean }} [options] - `always` redacts it in all future transcripts too, and never takes the answer back.
 * @returns {ReviewChange}
 */
export function chooseStep(data, value, id, choice, { always } = {}) {
  const current = value.answers[id]
  const steps = orderedSteps(data)
  const takeBack = always === undefined && current?.choice === choice
  const answer = takeBack ? null : { choice, ...(always && choice === ReviewChoice.Redact.wire ? { always: true } : {}) }
  const answers = withAnswers(value.answers, { [id]: answer })
  const images = imagesFromAnswers(steps.filter((step) => step.id === id), value.images, answers)
  const next = remember(value, { answers, images, openId: id })
  if (takeBack) return change(data, next, 'undone')
  const step = steps.find((entry) => entry.id === id)
  return change(data, advance(data, next, id), step ? resultWords(data, next, step) : undefined)
}

/**
 * Leave one kind of the agent's files out, or include it. The same answer again takes it back. It goes
 * on once every kind is answered; when it already was, the person is changing it and stays.
 * @param {ReviewData} data
 * @param {PrivacyReviewValue} value
 * @param {string} id - the step.
 * @param {string} kindId
 * @param {import('./privacy-review-values.js').ReviewChoiceWire} choice
 * @returns {ReviewChange}
 */
export function chooseFiles(data, value, id, kindId, choice) {
  const step = orderedSteps(data).find((entry) => entry.id === id)
  const kind = step?.files?.find((entry) => entry.id === kindId)
  if (!step || !kind) return { value, said: '' }
  const takeBack = value.answers[kindId]?.choice === choice
  const next = remember(value, { answers: withAnswers(value.answers, { [kindId]: takeBack ? null : { choice } }), openId: id })
  const goesOn = !isDecided(data, value, step) && isDecided(data, next, step)
  return change(data, goesOn ? advance(data, next, id) : next, takeBack ? 'undone' : `${kind.label} ${fileResult(choice)}`)
}

/** Stop redacting it in future transcripts; it stays redacted here.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} id @returns {ReviewChange} */
export function stopAlways(data, value, id) {
  const answers = withAnswers(value.answers, { [id]: { choice: ReviewChoice.Redact.wire } })
  return { value: remember(value, { answers }), said: 'off for future transcripts. it is still redacted here' }
}

/** Take a step's answer back and open it.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} id @returns {ReviewChange} */
export function clearStep(data, value, id) {
  const steps = orderedSteps(data)
  const step = steps.find((entry) => entry.id === id)
  if (!step) return { value, said: '' }
  const pane = ReviewPane.Transcript.wire
  if (step.images) {
    // the images and every step about one of them go back to undecided together
    const answers = withAnswers(value.answers, Object.fromEntries(steps.filter((entry) => entry.image).map((entry) => [entry.id, null])))
    return change(data, remember(value, { answers, images: NO_IMAGES, imagesBefore: null, openId: id, pane }), 'undone')
  }
  const answers = withAnswers(value.answers, Object.fromEntries((step.files ?? [step]).map((entry) => [entry.id, null])))
  return change(data, remember(value, { answers, images: imagesFromAnswers([step], value.images, answers), openId: id, pane }), 'undone')
}

/** Every step of the group has this answer.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} group @param {string} choice */
export function groupHas(data, value, group, choice) {
  const steps = data.steps.filter((step) => step.group === group)
  return steps.length > 0 && steps.every((step) => value.answers[step.id]?.choice === choice)
}

/**
 * Give every step of a group one answer. The same button again puts the earlier answers back.
 * @param {ReviewData} data
 * @param {PrivacyReviewValue} value
 * @param {string} group
 * @param {import('./privacy-review-values.js').ReviewChoiceWire} choice
 * @returns {ReviewChange}
 */
export function chooseGroup(data, value, group, choice) {
  const steps = orderedSteps(data).filter((step) => step.group === group)
  const pane = ReviewPane.Transcript.wire
  if (groupHas(data, value, group, choice)) {
    const before = value.groupsBefore[group] ?? {}
    const answers = withAnswers(value.answers, Object.fromEntries(steps.map((step) => [step.id, before[step.id] ?? null])))
    const first = steps.find((step) => answers[step.id] === undefined)
    return change(data, remember(value, { answers, images: imagesFromAnswers(steps, value.images, answers), openId: first?.id ?? value.openId, pane }), 'undone')
  }
  const held = Object.fromEntries(steps.flatMap((step) => (value.answers[step.id] ? [[step.id, value.answers[step.id]]] : [])))
  const answers = withAnswers(value.answers, Object.fromEntries(steps.map((step) => {
    const current = value.answers[step.id]
    return [step.id, current?.choice === choice ? current : { choice }]
  })))
  const opened = openStep(data, value)?.id ?? steps[0]?.id ?? null
  const next = remember(value, { answers, images: imagesFromAnswers(steps, value.images, answers), groupsBefore: { ...value.groupsBefore, [group]: held }, openId: opened, pane })
  const open = openStep(data, next)
  const words = choice === ReviewChoice.Redact.wire ? ReviewChoice.Redact.label : ReviewChoice.LeaveIn.label
  return change(data, open && isDecided(data, next, open) ? advance(data, next, open.id) : next, `${steps.length} ${words}`)
}

/** `include all` or `include none` is what holds now.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @param {boolean} include */
export function includesImages(data, value, include) {
  const count = redactedImageCount(data, value)
  return include ? count === 0 && imagesReviewed(data, value) : count > 0 && count === data.images?.length
}

/**
 * Include every image, or none. The same button again puts the earlier choice back.
 * @param {ReviewData} data
 * @param {PrivacyReviewValue} value
 * @param {boolean} include
 * @returns {ReviewChange}
 */
export function includeImages(data, value, include) {
  const all = data.images ?? []
  const steps = orderedSteps(data)
  const active = includesImages(data, value, include)
  const imageStep = steps.find((step) => step.images)
  if (active) {
    const images = value.imagesBefore ?? NO_IMAGES
    const next = remember(value, { images, answers: answersFromImages(steps, value.answers, images), openId: imageStep?.id ?? value.openId })
    return { value: { ...next, pane: value.pane }, said: `undone. ${imageWords(all.length, redactedImageCount(data, next))}` }
  }
  const ids = all.map((image) => image.id)
  const images = { reviewed: ids, redacted: include ? [] : ids }
  const next = remember(value, { images, imagesBefore: value.images, answers: answersFromImages(steps, value.answers, images), openId: imageStep?.id ?? value.openId })
  const words = imageWords(all.length, images.redacted.length)
  // in the grid the person is still looking, so nothing moves away under them
  if (value.pane === ReviewPane.Images.wire || !imageStep) return { value: next, said: words }
  return change(data, advance(data, next, imageStep.id), words)
}

/** Redact one image, or include it again.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} id @param {boolean} redact @returns {ReviewChange} */
export function redactImage(data, value, id, redact) {
  const images = withImage(value.images, id, redact)
  const about = orderedSteps(data).filter((step) => step.image === id)
  const answers = withAnswers(value.answers, Object.fromEntries(about.map((step) => [step.id, redact ? { choice: ReviewChoice.Redact.wire } : null])))
  const next = remember(value, { images, answers })
  const number = (data.images ?? []).findIndex((image) => image.id === id) + 1
  return { value: next, said: `image ${number} ${redact ? 'redacted' : 'included'}` }
}

/** Done with the images one by one: keep the ticks and go on.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @returns {ReviewChange} */
export function finishImages(data, value) {
  const step = orderedSteps(data).find((entry) => entry.images)
  if (!step) return { value, said: '' }
  const next = remember(value, { images: { ...value.images, reviewed: (data.images ?? []).map((image) => image.id) }, openId: step.id })
  return change(data, advance(data, next, step.id), resultWords(data, next, step))
}

/** Leave an already redacted detail in, or redact it again.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} id @param {boolean} leave @returns {ReviewChange} */
export function leaveDetailIn(data, value, id, leave) {
  const rest = value.leftIn.filter((entry) => entry !== id)
  const detail = data.redacted?.find((entry) => entry.id === id)
  const name = detail?.asksFirst ? 'the key' : detail?.text ?? ''
  return { value: remember(value, { leftIn: leave ? [...rest, id] : rest }), said: `${name} ${leave ? 'will be published' : 'is redacted again'}` }
}

/** Undo the last change, whatever it was.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @returns {ReviewChange} */
export function undoReview(data, value) {
  const last = value.history[value.history.length - 1]
  if (!last) return { value, said: 'nothing to undo' }
  return change(data, { ...value, ...last, history: value.history.slice(0, -1) }, 'undone')
}

/* ── moving through it; none of these is a choice, so none is undone ─────── */

/** Open a step. The grid stays open for the images it belongs to.
 * @param {ReviewData} data @param {PrivacyReviewValue} value @param {string} id @returns {ReviewChange} */
export function openStepById(data, value, id) {
  const step = data.steps.find((entry) => entry.id === id)
  const keepsGrid = !!step?.images && value.pane === ReviewPane.Images.wire
  return change(data, { ...value, openId: id, pane: keepsGrid ? value.pane : ReviewPane.Transcript.wire })
}

/** Go one step up or down without deciding. @param {ReviewData} data @param {PrivacyReviewValue} value @param {1 | -1} by @returns {ReviewChange} */
export function moveStep(data, value, by) {
  const steps = orderedSteps(data)
  if (!steps.length) return { value, said: '' }
  const open = openStep(data, value)
  const at = open ? steps.indexOf(open) + by : by > 0 ? 0 : steps.length - 1
  return openStepById(data, value, steps[Math.max(0, Math.min(steps.length - 1, at))].id)
}

/** Go to the next undecided step, leaving this one as it is. @param {ReviewData} data @param {PrivacyReviewValue} value @returns {ReviewChange} */
export function skipStep(data, value) {
  const open = openStep(data, value)
  const id = nextOpen(data, value, open?.id ?? null)
  return id === null || id === open?.id ? change(data, value) : openStepById(data, value, id)
}

/** Show the transcript, the images or the already redacted list.
 * @param {PrivacyReviewValue} value @param {import('./privacy-review-values.js').ReviewPaneWire} pane @returns {ReviewChange} */
export const showPane = (value, pane) => ({ value: { ...value, pane }, said: '' })
