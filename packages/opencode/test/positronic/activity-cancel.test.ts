import { describe, expect, test } from "bun:test"
import {
  delegationCancelled,
  delegationOutcome,
  processConfirmed,
  processOutcome,
} from "../../src/positronic/activity-cancel"

describe("activity cancel outcome", () => {
  test("a delegation counts as cancelled only when it is terminal and says so", () => {
    expect(delegationCancelled({ id: "del_1", state: "terminal", outcome: "cancelled" })).toBeTrue()
    expect(delegationCancelled({ id: "del_1", state: "terminal", outcome: "failure" })).toBeFalse()
    expect(delegationCancelled({ id: "del_1", state: "started", outcome: "cancelled" })).toBeFalse()
    expect(delegationCancelled({ id: "del_1", state: "terminal" })).toBeFalse()
  })

  test("a delegation that did not honour the cancel is reported as requested", () => {
    expect(
      delegationOutcome({ id: "del_1", state: "started", cancelRequestedAt: 1_700_000_000_000 }),
    ).toBe("delegation del_1 is started; the cancel was requested")
    expect(delegationOutcome({ id: "del_1", state: "started" })).toBe(
      "delegation del_1 is started; the cancel did not reach it",
    )
    expect(delegationOutcome({ id: "del_1", state: "terminal", outcome: "cancelled" })).toBe(
      "delegation del_1 is cancelled",
    )
  })

  test("a shell job is confirmed once the receipt left the running states", () => {
    expect(processConfirmed({ id: "call_1", state: "running" })).toBeFalse()
    expect(processConfirmed({ id: "call_1", state: "reserved" })).toBeFalse()
    expect(processConfirmed({ id: "call_1", state: "cancelled" })).toBeTrue()
    expect(processConfirmed({ id: "call_1", state: "uncertain" })).toBeTrue()
  })

  test("a shell job that no process answered keeps the failure visible", () => {
    expect(processOutcome({ id: "call_1", state: "running" })).toBe(
      "shell job call_1 is running; the cancel did not reach the process",
    )
    expect(processOutcome({ id: "call_1", state: "running", cancelRequestedAt: 1_700_000_000_000 })).toBe(
      "shell job call_1 is running; the cancel was requested",
    )
    expect(processOutcome({ id: "call_1", state: "cancelled" })).toBe("shell job call_1 is cancelled")
  })
})
