import { describe, expect, test } from "bun:test"
import { createHistoryNavigation, isDuplicateEntry, MAX_HISTORY_ENTRIES, mergePromptHistory, parsePromptHistory, type PromptInfo } from "../../src/prompt/history"

const entry = (input: string, parts: PromptInfo["parts"] = []): PromptInfo => ({ input, parts })

describe("prompt history", () => {
  test("recovers valid JSONL entries around corruption", () => {
    expect(parsePromptHistory(`${JSON.stringify(entry("one"))}\nnot-json\n${JSON.stringify(entry("two"))}\n`)).toEqual([
      entry("one"),
      entry("two"),
    ])
  })

  test("retains only the newest entries", () => {
    const input = Array.from({ length: MAX_HISTORY_ENTRIES + 5 }, (_, index) =>
      JSON.stringify(entry(String(index))),
    ).join("\n")
    const result = parsePromptHistory(input)
    expect(result).toHaveLength(MAX_HISTORY_ENTRIES)
    expect(result[0]?.input).toBe("5")
  })

  test("dedupes only identical consecutive entries", () => {
    expect(isDuplicateEntry(undefined, entry("hello"))).toBe(false)
    expect(isDuplicateEntry(entry("hello"), entry("hello"))).toBe(true)
    expect(isDuplicateEntry(entry("foo"), entry("bar"))).toBe(false)
    expect(isDuplicateEntry({ ...entry("ls"), mode: "normal" }, { ...entry("ls"), mode: "shell" })).toBe(false)
  })

  test("does not dedupe entries with different parts", () => {
    const a = entry("describe this", [
      { type: "file", mime: "image/png", filename: "a.png", url: "data:image/png;base64,AAA" },
    ])
    const b = entry("describe this", [
      { type: "file", mime: "image/png", filename: "b.png", url: "data:image/png;base64,BBB" },
    ])
    expect(isDuplicateEntry(a, b)).toBe(false)
  })

  test("keeps entries appended while the initial history read is in flight", () => {
    expect(mergePromptHistory([entry("saved")], [entry("new")])).toEqual([entry("saved"), entry("new")])
  })

  test("dedupes an entry already present in the file snapshot", () => {
    expect(mergePromptHistory([entry("saved")], [entry("saved")])).toEqual([entry("saved")])
  })

  for (const mode of ["normal", "shell"] as const) {
    test(`restores a ${mode} draft, including parts, when it matches history`, () => {
      const history = [{ ...entry("same"), mode }, entry("older")]
      const navigation = createHistoryNavigation(() => history)
      const draft = {
        prompt: { ...entry("older", [{ type: "file", mime: "image/png", filename: "a.png", url: "data:image/png;base64,AAA" }]), mode },
        cursor: 0,
      }
      expect(navigation.move(-1, draft)).toEqual({ prompt: history[1], cursor: 0 })
      expect(navigation.move(-1, { prompt: entry("edited"), cursor: 0 })).toEqual({ prompt: history[0], cursor: 0 })
      expect(navigation.move(-1, draft)).toBeUndefined()
      expect(navigation.move(1, draft)).toEqual({ prompt: history[1], cursor: 5 })
      expect(navigation.move(1, draft)).toEqual(draft)
      expect(navigation.move(1, draft)).toBeUndefined()
    })
  }

  test("isolates navigators and resets captured drafts", () => {
    const history = [entry("previous")]
    const first = createHistoryNavigation(() => history)
    const second = createHistoryNavigation(() => history)
    const draft = { prompt: entry("draft"), cursor: 3 }
    expect(first.move(-1, draft)?.prompt.input).toBe("previous")
    expect(second.move(1, draft)).toBeUndefined()
    first.reset()
    expect(first.move(1, draft)).toBeUndefined()
    expect(first.move(-1, draft)?.prompt.input).toBe("previous")
    expect(first.move(1, draft)).toEqual(draft)
  })
})
