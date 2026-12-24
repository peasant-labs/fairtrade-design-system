// @ts-check

/**
 * Whether an input method is still using this key, for example to pick or drop a word. Safari sends
 * the last key after the word is done, and marks it only with key code 229.
 * @param {KeyboardEvent} event the browser's own event
 */
export const isComposing = (event) => event.isComposing || event.keyCode === 229
