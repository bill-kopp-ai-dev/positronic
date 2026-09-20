import { expect, test } from "bun:test"
import { wordmark } from "../../src/logo"
import { sessionEpilogue } from "../../src/util/presentation"

test("formats session continuation summary", () => {
  const epilogue = sessionEpilogue({ title: "A session", sessionID: "ses_123" })
  const plain = epilogue.replaceAll(/\x1b\[[0-9;]*m/g, "")
  expect(plain).toContain("A session")
  expect(plain).toContain("opencode -s ses_123")
  expect(plain).toContain("<positronic>")
})

test("keeps the wordmark legible in narrow terminals", () => {
  expect(wordmark).toEqual(["<positronic>"])
})
