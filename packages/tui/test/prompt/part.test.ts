import { describe, expect, test } from "bun:test"
import { TextareaRenderable } from "@opentui/core"
import { createTestRenderer } from "@opentui/core/testing"
import { promptOffsetWidth } from "../../src/prompt/display"
import type { PromptInfo } from "../../src/prompt/history"
import {
  expandSelectedPastedText,
  expandTrackedPastedText,
  pastedTextPart,
  preparePromptPayload,
  reconcilePromptParts,
  restoreEditedMentions,
  stripPromptPartIDs,
  trackedPastedTextRanges,
} from "../../src/prompt/part"

describe("prompt part", () => {
  test("restores the exact tracked paste through editor undo and redo", async () => {
    const setup = await createTestRenderer({ width: 80, height: 24 })
    const input = new TextareaRenderable(setup.renderer, { id: "prompt" })
    setup.renderer.root.add(input)
    try {
      const marker = "[Pasted ~2 lines]"
      const prefix = "\t中🙂 "
      input.insertText(prefix + marker)
      const start = promptOffsetWidth(prefix)
      expect(input.cursorOffset).toBe(promptOffsetWidth(prefix + marker))
      const type = input.extmarks.registerType("prompt-part")
      const id = input.extmarks.create({ start, end: start + marker.length, virtual: true, typeId: type })
      const attachment = { type: "file" as const, mime: "image/png", url: "data:image/png;base64,AAA" }
      let parts: PromptInfo["parts"] = [attachment, pastedTextPart("alpha\nbeta", marker, start, start + marker.length)]
      let indexes = new Map([[id, 1]])
      const removed = new Map<number, PromptInfo["parts"][number]>()
      const sync = () => {
        const result = reconcilePromptParts(parts, indexes, removed, input.extmarks.getAllForTypeId(type))
        parts = result.parts
        indexes = result.indexes
      }
      input.setSelection(start, start + marker.length)
      input.deleteSelection()
      sync()
      expect(parts).toEqual([attachment])
      expect(expandTrackedPastedText(input.plainText, trackedPastedTextRanges(parts, input.plainText))).toBe(prefix)
      input.undo()
      sync()
      expect(expandTrackedPastedText(input.plainText, trackedPastedTextRanges(parts, input.plainText))).toBe(prefix + "alpha\nbeta")
      expect(parts[0]).toEqual(attachment)
      input.redo()
      sync()
      expect(parts).toEqual([attachment])
    } finally {
      setup.renderer.destroy()
    }
  })

  test("copies only fully selected tracked markers, including identical occurrences", () => {
    const marker = "[Pasted ~2 lines]"
    const prefix = `\t中 ${marker} `
    const input = prefix + marker
    const start = promptOffsetWidth(prefix)
    const parts = [pastedTextPart("second\npaste", marker, start, start + marker.length)]
    expect(expandSelectedPastedText(input, parts, { start: 0, end: start })).toBe(prefix)
    expect(expandSelectedPastedText(input, parts, { start, end: start + marker.length })).toBe("second\npaste")
    expect(expandSelectedPastedText(input, parts, { start: start + 1, end: start + marker.length })).toBe(marker.slice(1))
  })

  test("converts repeated mentions from editor string indices to document cells", () => {
    const text = "\t中🙂 @agent and @agent"
    const mention = { type: "agent" as const, name: "agent", source: { start: 0, end: 6, value: "@agent" } }
    const parts = restoreEditedMentions(text, [mention, mention])
    expect(parts.map((part) => part.type === "agent" && part.source?.start)).toEqual([
      promptOffsetWidth("\t中🙂 "),
      promptOffsetWidth("\t中🙂 @agent and "),
    ])
  })

  test("prepares the submitted payload with tracked paste, attachment, and mention", () => {
    const marker = "[Pasted ~2 lines]"
    const input = `ask @agent ${marker}`
    const start = promptOffsetWidth("ask @agent ")
    const parts: PromptInfo["parts"] = [
      { type: "agent", name: "agent", source: { start: 4, end: 10, value: "@agent" } },
      { type: "file", mime: "image/png", filename: "a.png", url: "data:image/png;base64,AAA" },
      pastedTextPart("alpha\nbeta", marker, start, start + marker.length),
    ]
    expect(preparePromptPayload(input, parts)).toEqual({
      text: "ask @agent alpha\nbeta",
      files: [{ uri: "data:image/png;base64,AAA", mime: "image/png", name: "a.png" }],
      agents: [{ name: "agent" }],
    })
    expect(preparePromptPayload("ask @agent [edited]", parts).text).toBe("ask @agent [edited]")
  })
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
