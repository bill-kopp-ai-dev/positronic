import { expect, test } from "bun:test"
import { FSUtil } from "../src/fs-util"
import { SystemContext } from "../src/system-context"
import { SessionStore } from "../src/session/store"

test("facade retains the exact upstream services and context keys", async () => {
  const fs = await import("@opencode-ai/core/fs-util")
  const context = await import("@opencode-ai/core/system-context")
  const sessions = await import("@opencode-ai/core/session/store")
  expect(FSUtil.Service).toBe(fs.FSUtil.Service)
  expect(FSUtil.node).toBe(fs.FSUtil.node)
  expect(SystemContext.Key).toBe(context.SystemContext.Key)
  expect(SessionStore.Service).toBe(sessions.SessionStore.Service)
})
