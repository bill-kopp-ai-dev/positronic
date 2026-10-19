import { describe, expect, test } from "bun:test"
import {
  actionFor,
  describeAction,
  footerHint,
  type EditAction,
  type Trust,
} from "../../../src/feature-plugins/positronic/projects/trust"

describe("actionFor", () => {
  test("full trust is always direct", () => {
    expect(actionFor({ trust: "full", sensitive: false })).toEqual<EditAction>({ _tag: "direct" })
    expect(actionFor({ trust: "full", sensitive: true })).toEqual<EditAction>({ _tag: "direct" })
  })

  test("default trust requires confirmation only on sensitive paths", () => {
    expect(actionFor({ trust: "default", sensitive: false })).toEqual<EditAction>({ _tag: "direct" })
    expect(actionFor({ trust: "default", sensitive: true })).toEqual<EditAction>({
      _tag: "confirm",
      reason: "sensitive",
    })
  })

  test("minimal trust blocks sensitive paths and confirms on the rest", () => {
    expect(actionFor({ trust: "minimal", sensitive: false })).toEqual<EditAction>({
      _tag: "confirm",
      reason: "trust-gated",
    })
    expect(actionFor({ trust: "minimal", sensitive: true })).toEqual<EditAction>({
      _tag: "block",
      reason: "trust-gated",
    })
  })

  test("describeAction returns a stable label for each branch", () => {
    expect(describeAction({ _tag: "direct" })).toBe("direct")
    expect(describeAction({ _tag: "confirm", reason: "sensitive" })).toBe("confirm (sensitive)")
    expect(describeAction({ _tag: "confirm", reason: "trust-gated" })).toBe("confirm (trust-gated)")
    expect(describeAction({ _tag: "block", reason: "trust-gated" })).toBe("blocked (trust-gated)")
  })
})

describe("footerHint", () => {
  const cases: Array<{ trust: Trust; sensitive: boolean; label: string }> = [
    { trust: "full", sensitive: false, label: "e edit" },
    { trust: "full", sensitive: true, label: "e edit" },
    { trust: "default", sensitive: false, label: "e edit" },
    { trust: "default", sensitive: true, label: "e edit (y confirm, sensitive)" },
    { trust: "minimal", sensitive: false, label: "e edit (y confirm)" },
    { trust: "minimal", sensitive: true, label: "e edit (blocked by trust)" },
  ]
  for (const { trust, sensitive, label } of cases) {
    test(`${trust} + sensitive=${sensitive} -> ${label}`, () => {
      const hint = footerHint({ trust, sensitive })
      expect(hint.label).toBe(label)
      expect(hint.tone).toBeOneOf(["muted", "warn", "danger"])
    })
  }
})
