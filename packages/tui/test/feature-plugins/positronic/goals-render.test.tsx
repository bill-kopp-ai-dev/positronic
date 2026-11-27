/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { GoalBrowse } from "../../../src/feature-plugins/positronic/goals/browse"
import { GoalDetail } from "../../../src/feature-plugins/positronic/goals/detail"
import { GoalTabs } from "../../../src/feature-plugins/positronic/goals/tabs"
import { parsePositiveInteger, parsePositiveMillionTokens } from "../../../src/feature-plugins/positronic/goals/limits"
import { ConfirmGoal } from "../../../src/feature-plugins/positronic/goals/confirm"
import type { GoalRecord } from "../../../src/feature-plugins/positronic/goals/types"
import { continuationView } from "../../../src/feature-plugins/positronic/goals/presentation"
import { api } from "./__fixtures__"

const goal: GoalRecord = {
  schemaVersion: 1,
  id: "goal-123",
  sessionID: "ses-123",
  projectKey: "demo",
  projectPath: "/Projects/demo",
  displayName: "Demo project",
  objective: "Review the Docker implementation.",
  status: "active",
  createdAt: Date.now() - 3_600_000,
  updatedAt: Date.now() - 60_000,
  progress: { turns: 3, tokens: 1500, noProgressTurns: 0 },
  limits: { maxTurns: 25, maxDurationSeconds: 3600, maxTokens: 20_000, maxNoProgressTurns: 2, minProgressTokens: 100 },
}

test("continuation view names the visible review state", () => {
  expect(continuationView({ ...goal, continuation: "on", review: { state: "started" } }).label).toBe("reviewing")
  expect(continuationView({ ...goal, review: { state: "decided", reason: "waiting-human" } })).toMatchObject({
    optIn: "off",
    label: "waiting for a person",
    reason: "waiting-human",
  })
  expect(continuationView({ ...goal, status: "paused", reason: "hold", review: { state: "decided", reason: "waiting-human" } }).label).toBe("paused")
  expect(continuationView({ ...goal, status: "budget_limited", reason: "maximum turns reached" }).label).toBe("limited")
  expect(continuationView({ ...goal, status: "complete" }).label).toBe("complete")
})

test("wide Goal Workshop shows one objective, status, limits, and only valid actions", async () => {
  const app = await testRender(
    () => (
      <box width={120} height={30} flexDirection="row">
        <box width={34} height="100%" border={["right"]}>
          <GoalBrowse api={api} goal={goal} focused={false} />
        </box>
        <box width={86} height="100%" flexDirection="column">
          <GoalTabs api={api} active="status" onSelect={() => {}} />
          <GoalDetail api={api} goal={goal} tab="status" />
        </box>
      </box>
    ),
    { width: 120, height: 30 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("GOAL SUMMARY")
    expect(frame).toContain("▸ STATUS")
    expect(frame).toContain("OBJECTIVE")
    expect(frame).toContain(goal.objective)
    expect(frame.split(goal.objective).length - 1).toBe(1)
    expect(frame).toContain("CONTINUATION")
    expect(frame).toContain("Opt-in               off")
    expect(frame).toContain("LIMITS USED")
    expect(frame).not.toContain("No-progress turns")
    expect(frame).toContain("p pause · c clear")
    expect(frame).not.toContain("r resume")
    expect(frame).not.toContain("HISTORY")
  } finally {
    app.renderer.destroy()
  }
})

test("narrow detail is independently visible and lifecycle explains the next action", async () => {
  const app = await testRender(
    () => (
      <box width={72} height={24} flexDirection="column">
        <GoalTabs api={api} active="lifecycle" onSelect={() => {}} />
        <GoalDetail
          api={api}
          goal={{ ...goal, status: "paused", reason: "Operator requested a pause." }}
          tab="lifecycle"
        />
      </box>
    ),
    { width: 72, height: 24 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("▸ LIFECYCLE")
    expect(frame).toContain("Operator requested a pause.")
    expect(frame).toContain("r resume · c clear")
  } finally {
    app.renderer.destroy()
  }
})

test("completed goal shows persisted evidence and pre-completion usage", async () => {
  const completed: GoalRecord = {
    ...goal,
    status: "complete",
    progress: { turns: 4, tokens: 2400, noProgressTurns: 0 },
    evidence: {
      summary: "Verified the requested change.",
      criteria: [{ criterion: "tests pass", evidence: "bun test succeeded" }],
      checks: [{ name: "unit tests", status: "passed" }],
      changedFiles: ["src/example.ts"],
      limitations: "No live provider smoke test.",
    },
  }
  const app = await testRender(() => <GoalDetail api={api} goal={completed} tab="status" />, { width: 100, height: 30 })
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("COMPLETION EVIDENCE")
    expect(frame).toContain("Verified the requested change.")
    expect(frame).toContain("tests pass: bun test succeeded")
    expect(frame).toContain("Changed files: src/example.ts")
    expect(frame).toContain("No live provider smoke test.")
    expect(frame).toContain("0.0024M / 0.02M tokens")
  } finally {
    app.renderer.destroy()
  }
})

test("limits tab presents budget meters and current configuration", async () => {
  const budgeted = { ...goal, limits: { ...goal.limits, maxTokens: 375_000, maxTurns: 12 } }
  const app = await testRender(
    () => (
      <box width={92} height={30} flexDirection="column">
        <GoalTabs api={api} active="limits" onSelect={() => {}} />
        <GoalDetail api={api} goal={budgeted} tab="limits" />
      </box>
    ),
    { width: 92, height: 30 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("▸ LIMITS")
    expect(frame).toContain("BUDGET GUARDRAILS")
    expect(frame).toContain("TOKEN BUDGET")
    expect(frame).toContain("0.0015M / 0.375M tokens")
    expect(frame).toContain("TURN BUDGET")
    expect(frame).toContain("3 / 12 turns")
    expect(frame).toContain("HOW LIMITS WORK")
    expect(frame).toContain("duration cap applies to each active run")
    expect(frame).toContain("send a prompt to continue")
  } finally {
    app.renderer.destroy()
  }
})

test("limits editor explains retained usage and exposes both ceilings", async () => {
  const app = await testRender(
    () => (
      <box width={92} height={30} flexDirection="column">
        <GoalTabs api={api} active="limits" onSelect={() => {}} />
        <GoalDetail
          api={api}
          goal={goal}
          tab="limits"
          editingLimits
          maxTokens="0.03"
          maxTurns="40"
          onMaxTokensChange={() => {}}
          onMaxTurnsChange={() => {}}
        />
      </box>
    ),
    { width: 92, height: 30 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("CONFIGURE BUDGET")
    expect(frame).toContain("TOKEN CEILING")
    expect(frame).toContain("TURN CEILING")
    expect(frame).toContain("Token limits use millions: 1 = 1M tokens")
    expect(frame.replace(/[│\s]+/g, " ")).toContain("is kept.")
    expect(frame).toContain("↵ save")
    expect(frame).toContain("tab next field")
  } finally {
    app.renderer.destroy()
  }
})

test("limit inputs accept only positive safe whole numbers", () => {
  expect(parsePositiveInteger("200000")).toBe(200_000)
  expect(parsePositiveInteger(" 25 ")).toBe(25)
  expect(parsePositiveInteger("0")).toBeUndefined()
  expect(parsePositiveInteger("1.5")).toBeUndefined()
  expect(parsePositiveInteger("9e4")).toBeUndefined()
  expect(parsePositiveInteger(String(Number.MAX_SAFE_INTEGER + 1))).toBeUndefined()
})

test("million-token inputs convert exact decimals to token counts", () => {
  expect(parsePositiveMillionTokens("0.375")).toBe(375_000)
  expect(parsePositiveMillionTokens("1.000001")).toBe(1_000_001)
  expect(parsePositiveMillionTokens("0")).toBeUndefined()
  expect(parsePositiveMillionTokens("0.0000001")).toBeUndefined()
  expect(parsePositiveMillionTokens("9e1")).toBeUndefined()
})

test("clear confirmation uses a danger card and shows the exact phrase", async () => {
  const app = await testRender(
    () => (
      <box width={80} height={20}>
        <ConfirmGoal api={api} intent={{ kind: "clear", goal }} confirmInput="" status="idle" />
      </box>
    ),
    { width: 80, height: 20 },
  )
  try {
    await app.renderOnce()
    const frame = app.captureCharFrame()
    expect(frame).toContain("DESTRUCTIVE ACTION")
    expect(frame).toContain("clear goal ses-123")
    expect(frame).toContain("esc cancel")
  } finally {
    app.renderer.destroy()
  }
})
