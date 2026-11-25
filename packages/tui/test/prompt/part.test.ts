import { describe, expect, test } from "bun:test"
import {
  expandTrackedPastedText,
  pastedTextPart,
  stripPromptPartIDs,
  trackedPastedTextRanges,
} from "../../src/prompt/part"

describe("prompt part", () => {
  test("strips persisted IDs from reused parts", () => {
    expect(
      stripPromptPartIDs({
        id: "prt_old",
        sessionID: "ses_old",
        messageID: "msg_old",
        type: "file" as const,
        mime: "image/png",
        filename: "tiny.png",
        url: "data:image/png;base64,abc",
      }),
    ).toEqual({
      type: "file",
      mime: "image/png",
      filename: "tiny.png",
      url: "data:image/png;base64,abc",
    })
  })

  test("preserves wide characters around pasted text", () => {
    const marker = "[Pasted ~3 lines]"
    const prefix = "你好你好\n"

    expect(
      expandTrackedPastedText(prefix + marker + "\n阿斯顿法国红酒看来", [
        {
          start: Bun.stringWidth("你好你好") + 1,
          end: Bun.stringWidth("你好你好") + 1 + Bun.stringWidth(marker),
          text: "public:\n\tvoid ExecuteTask();\nprivate:",
        },
      ]),
    ).toBe("你好你好\npublic:\n\tvoid ExecuteTask();\nprivate:\n阿斯顿法国红酒看来")
  })

  test("only expands the tracked placeholder occurrence", () => {
    const marker = "[Pasted ~3 lines]"
    const prefix = `keep ${marker} then `

    expect(
      expandTrackedPastedText(prefix + marker + " tail", [
        {
          start: Bun.stringWidth(prefix),
          end: Bun.stringWidth(prefix + marker),
          text: "alpha\nbeta\ngamma",
        },
      ]),
    ).toBe(`keep ${marker} then alpha\nbeta\ngamma tail`)
  })

  test("expands multiline paste among typed text before prompt submission", () => {
    const marker = "[Pasted ~2 lines]"
    const input = `before ${marker} after ${marker}`
    const pasted = "first line\nsecond line"
    const start = Bun.stringWidth("before ")

    expect(
      expandTrackedPastedText(input, [
        { start, end: start + Bun.stringWidth(marker), text: pasted },
      ]),
    ).toBe(`before ${pasted} after ${marker}`)
  })

  test("expands the pasted marker on the submit path", () => {
    const marker = "[Pasted ~2 lines]"
    const pasted = "first line\nsecond line"
    const input = `before ${marker} after`
    const parts = [pastedTextPart(pasted, marker, Bun.stringWidth("before "), Bun.stringWidth("before " + marker))]

    expect(expandTrackedPastedText(input, trackedPastedTextRanges(parts, input))).toBe(`before ${pasted} after`)
  })

  test("expands every paste when two markers are identical", () => {
    const marker = "[Pasted ~2 lines]"
    const input = `one ${marker} two ${marker}`
    const first = Bun.stringWidth("one ")
    const second = Bun.stringWidth(`one ${marker} two `)
    const parts = [
      pastedTextPart("alpha\nalpha", marker, first, first + Bun.stringWidth(marker)),
      pastedTextPart("beta\nbeta", marker, second, second + Bun.stringWidth(marker)),
    ]

    expect(expandTrackedPastedText(input, trackedPastedTextRanges(parts, input))).toBe(
      "one alpha\nalpha two beta\nbeta",
    )
  })

  test("follows the live marker range after the operator edited the input", () => {
    const marker = "[Pasted ~2 lines]"
    const pasted = "alpha\nbeta"
    const edited = `edited ${marker}`
    // The extmark sync moves the range when the input changes around the marker,
    // so the expansion follows the marker the operator left in the input.
    const start = Bun.stringWidth("edited ")
    const parts = [pastedTextPart(pasted, marker, start, start + Bun.stringWidth(marker))]

    expect(expandTrackedPastedText(edited, trackedPastedTextRanges(parts, edited))).toBe(`edited ${pasted}`)
  })

  test("ignores parts that carry no tracked range", () => {
    const marker = "[Pasted ~2 lines]"
    const input = `before ${marker} after`

    expect(trackedPastedTextRanges([{ type: "text", text: "content" }], input)).toEqual([])
    expect(trackedPastedTextRanges([{ type: "file", text: "content" }], input)).toEqual([])
    expect(expandTrackedPastedText(input, trackedPastedTextRanges([{ type: "text", text: "content" }], input))).toBe(input)
  })

  test("does not restore pasted content after its marker was removed or edited", () => {
    const marker = "[Pasted ~2 lines]"
    const part = pastedTextPart("secret\ncontent", marker, Bun.stringWidth("before "), Bun.stringWidth(`before ${marker}`))
    expect(trackedPastedTextRanges([part], "before  after")).toEqual([])
    expect(trackedPastedTextRanges([part], "before [Edited] after")).toEqual([])
  })
})
