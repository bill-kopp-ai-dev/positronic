import { describe, expect, test } from "bun:test"
import { reconcileIndex } from "../../../src/feature-plugins/positronic/skills/reconcile"

describe("reconcileIndex (cursor survival across refresh)", () => {
  test("empty visible list lands on 0", () => {
    expect(reconcileIndex([], [], 5)).toBe(0)
    expect(reconcileIndex([], undefined, 0)).toBe(0)
  })

  test("with no prior visible list, clamp current into range", () => {
    expect(reconcileIndex(["a", "b", "c"], undefined, 2)).toBe(2)
    expect(reconcileIndex(["a", "b", "c"], [], 99)).toBe(2)
    expect(reconcileIndex(["a"], undefined, -1)).toBe(0)
  })

  test("item survives refresh and keeps identity position", () => {
    const before = ["alpha", "beta", "gamma"]
    // "gamma" was selected at index 2; after refresh the same item
    // moved to index 1, so the cursor must follow it.
    const after = ["alpha", "gamma", "beta"]
    expect(reconcileIndex(after, before, 2)).toBe(1)
  })

  test("item disappears and cursor falls back to clamp", () => {
    const before = ["alpha", "beta", "gamma"]
    const after = ["delta", "epsilon", "zeta", "eta"]
    // The previously selected slot (index 2) referenced "gamma" which
    // is no longer present, so we fall back to clamping the old index
    // into the new range.
    expect(reconcileIndex(after, before, 2)).toBe(2)
  })

  test("item survives and stays in same slot (stable order)", () => {
    const before = ["a", "b", "c"]
    const after = ["a", "b", "c"]
    expect(reconcileIndex(after, before, 1)).toBe(1)
  })

  test("currentIndex outside previous range clamps before lookup", () => {
    const before = ["a", "b"]
    const after = ["a", "b", "c"]
    expect(reconcileIndex(after, before, 999)).toBe(1)
  })
})
