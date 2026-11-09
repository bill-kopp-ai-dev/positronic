import { expect, test } from "bun:test"
import { Diagnostics } from "../src/diagnostics"

test("segmented stderr emits only constant classifications and bounded metadata", () => {
  const secret = "SYNTHETIC_PRIVATE_TOKEN"
  const capture = Diagnostics.capture(100)
  for (const value of [
    "\u001b[31mtemporary failure in name resol",
    "ution ",
    secret.slice(0, 8),
    secret.slice(8),
    "\u001b[0m",
    "x".repeat(10000),
  ])
    capture.write(Buffer.from(value))
  const result = capture.finish("build", 1)
  expect(result).toMatchObject({ stage: "build", reason: "name-resolution-failed", truncated: true, exitCode: 1 })
  expect(result.stderrBytes).toBeGreaterThan(10000)
  expect(JSON.stringify(result)).not.toContain(secret)
})

test("invalid UTF8, unknown output and arbitrary hook text do not cross the boundary", () => {
  const capture = Diagnostics.capture(64)
  capture.write(Buffer.from([255, 254, 1, 0]))
  capture.write(Buffer.from("password=hidden-value"))
  expect(capture.finish("build", 17)).toEqual({
    stage: "build",
    reason: "unclassified",
    exitCode: 17,
    stderrBytes: 25,
    truncated: false,
  })
  for (const reason of ["timeout", "cancelled", "output-limit", "tool-unavailable"] as const) {
    const capture = Diagnostics.capture()
    capture.write(Buffer.from("unknown private output"))
    expect(capture.finish("build", 137, reason).reason).toBe(reason)
  }
})
