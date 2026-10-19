import { describe, expect, test } from "bun:test"
import { skillsLayoutForWidth, skillsNavigationWidth } from "../../../src/feature-plugins/positronic/skills/layout"

describe("Skills Navigator responsive layout", () => {
  test("uses one focused pane below 80 columns", () => {
    expect(skillsLayoutForWidth(79)).toBe("compact")
  })

  test("keeps the split at the 80-column baseline", () => {
    expect(skillsLayoutForWidth(80)).toBe("split")
    expect(skillsNavigationWidth(80)).toBe(34)
  })

  test("uses the Projects-sized navigation rail on wide terminals", () => {
    expect(skillsLayoutForWidth(99)).toBe("split")
    expect(skillsNavigationWidth(99)).toBe(34)
    expect(skillsNavigationWidth(100)).toBe(42)
    expect(skillsNavigationWidth(189)).toBe(42)
  })
})
