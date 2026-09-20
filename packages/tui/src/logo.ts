// A single-line wordmark remains legible in narrow terminals and across fonts.
export const wordmark = ["<positronic>"]
export const wordmarkColumns = wordmark[0].length
export const logo = { left: wordmark, right: wordmark.map(() => "") }

// Retained for consumers of the previous logo module shape and background effect.
export const go = { left: wordmark, right: wordmark.map(() => "") }
export const marks = "_^~,"
