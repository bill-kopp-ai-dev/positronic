export * as Token from "./token"

const CHARS_PER_TOKEN = 4

/** Estimate the tokens of a payload already measured in characters. */
export const estimateLength = (length: number) => Math.max(0, Math.round(length / CHARS_PER_TOKEN))

export const estimate = (input: string) => estimateLength(input.length)
