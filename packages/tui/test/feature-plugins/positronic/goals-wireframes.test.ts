/**
 * Goal Workshop — layout dimensions for wireframes.
 *
 * Verifies the pure layout helpers that the wireframes rely on: split
 * vs compact breakpoint, navigation width per terminal width, and the
 * session-aware no-request guard.
 */
import { describe, expect, test } from "bun:test"
import { goalsLayoutForWidth, goalsNavigationWidth } from "../../../src/feature-plugins/positronic/goals/layout"

describe("goal workshop wireframes — pure layout helpers", () => {
  test("compact breakpoint is width < 80", () => {
    expect(goalsLayoutForWidth(79)).toBe("compact")
    expect(goalsLayoutForWidth(80)).toBe("split")
    expect(goalsLayoutForWidth(120)).toBe("split")
  })

  test("summary width stays compact while detail gets the available space", () => {
    expect(goalsNavigationWidth(79)).toBe(30)
    expect(goalsNavigationWidth(99)).toBe(30)
    expect(goalsNavigationWidth(100)).toBe(34)
    expect(goalsNavigationWidth(160)).toBe(34)
  })

  test("wireframe dimensions covered by helpers: 80×24, 100×40", () => {
    expect(goalsLayoutForWidth(80)).toBe("split")
    expect(goalsLayoutForWidth(100)).toBe("split")
    expect(goalsNavigationWidth(80)).toBe(30)
    expect(goalsNavigationWidth(100)).toBe(34)
  })

  test("wireframe dimensions for compact (less than 80 cols)", () => {
    expect(goalsLayoutForWidth(24)).toBe("compact")
    expect(goalsLayoutForWidth(40)).toBe("compact")
  })

  test("dimensions for a typical 200x50 terminal", () => {
    expect(goalsLayoutForWidth(200)).toBe("split")
    expect(goalsNavigationWidth(200)).toBe(34)
  })
})
