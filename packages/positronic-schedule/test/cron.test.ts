import { describe, expect, test } from "bun:test"
import { nextCronAt, validateCron } from "../src/cron"

describe("cron", () => {
  test("supports five-field intervals", () => {
    expect(nextCronAt("*/5 * * * *", Date.UTC(2026, 8, 18, 10, 2))).toBe(Date.UTC(2026, 8, 18, 10, 5))
  })

  test("uses local calendar fields for constrained schedules", () => {
    const after = new Date(2026, 8, 18, 8, 59).getTime()
    const next = new Date(nextCronAt("0 9 * * 1-5", after))

    expect(next.getHours()).toBe(9)
    expect(next.getMinutes()).toBe(0)
    expect(next.getDay()).toBe(5)
  })

  test("rejects unsupported cron syntax", () => {
    expect(() => validateCron("0 9 * *")).toThrow("five fields")
    expect(() => validateCron("61 * * * *")).toThrow("between 0 and 59")
  })
})
