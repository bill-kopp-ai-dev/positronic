import { describe, expect, test } from "bun:test"
import { Okf } from "../src/okf"

describe("OKF v0.2 journal parser", () => {
  test("unknown types/fields and both verified forms survive deterministic round-trip", () => {
    for (const verified of [
      { by: "human:reviewer", at: "2026-10-14T12:00:00Z" },
      [{ by: "process:check", at: "2026-10-14T12:00:00-03:00" }],
    ]) {
      const metadata = { type: "Future:Type", extension: { nested: ["東京", 3, null] }, verified }
      const document = Okf.serialize(metadata, "Evidence.[^source]\n\n[^source]: record\n")
      expect(Okf.parse(document)).toEqual({ metadata, body: "Evidence.[^source]\n\n[^source]: record\n" })
      expect(Okf.serialize(Okf.parse(document).metadata, Okf.parse(document).body)).toBe(document)
    }
  })
  test("does not repair unsafe, ambiguous or excessively complex YAML", () => {
    for (const yaml of [
      "type: one\ntype: two",
      "type: &x Entry\nother: *x",
      "type: !!js/function function(){}",
      "type: [invalid]",
      "type: Entry\nvalue: .nan",
      "type: Entry\n" + "a: ".repeat(40) + "null",
    ])
      expect(() => Okf.parse(`---\n${yaml}\n---\nbody`)).toThrow()
  })
  test("validates dates without changing metadata or inserting a clock", () => {
    expect(() => Okf.parse("---\ntype: Entry\noccurred_at: 2026-02-30T12:00:00Z\n---\nbody")).toThrow()
    expect(Okf.parse("---\ntype: Entry\nlifecycle: cold\n---\nbody").metadata).toEqual({
      type: "Entry",
      lifecycle: "cold",
    })
  })
  test("limits the complete serialized document in UTF-8 bytes", () => {
    expect(() => Okf.serialize({ type: "Entry" }, "🌍".repeat(2100))).toThrow()
    expect(Okf.parse(Okf.serialize({ type: "Entry" }, "🌍".repeat(1000))).body).toHaveLength(2000)
  })
})
