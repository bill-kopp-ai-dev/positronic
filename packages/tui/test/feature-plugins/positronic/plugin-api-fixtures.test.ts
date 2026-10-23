import { expect, test } from "bun:test"
import type { TuiPluginMeta } from "@opencode-ai/plugin/tui"
import plugin from "../../../src/feature-plugins/positronic/routes"
import { stubPluginApi } from "./plugin-api-fixtures"

test("routes register indicator disposal that aborts an in-flight project request", async () => {
  const requests: AbortSignal[] = []
  await using fixture = stubPluginApi({
    request: (_path: string, init?: RequestInit) => {
      if (!init?.signal) throw new Error("Project request is missing its abort signal")
      requests.push(init.signal)
      return new Promise<Response>(() => {})
    },
  })
  expect(fixture.disposers).toHaveLength(0)
  await plugin.tui(fixture.api, undefined, {} as TuiPluginMeta)
  expect(fixture.disposers).toHaveLength(1)
  expect(requests).toHaveLength(1)
  expect(requests[0].aborted).toBe(false)

  // Invoke onDispose directly so lifecycle abort cannot mask a missing callback.
  await fixture.disposers[0]()
  expect(requests[0].aborted).toBe(true)
  expect(fixture.api.lifecycle.signal.aborted).toBe(false)
})

test("plugin lifecycle and disposal callbacks belong to each fixture instance", async () => {
  await using first = stubPluginApi()
  await using second = stubPluginApi()
  await plugin.tui(first.api, undefined, {} as TuiPluginMeta)
  await plugin.tui(second.api, undefined, {} as TuiPluginMeta)
  expect(first.api.lifecycle.signal).not.toBe(second.api.lifecycle.signal)
  expect(first.disposers).toHaveLength(1)
  expect(second.disposers).toHaveLength(1)

  await first.dispose()
  expect(first.api.lifecycle.signal.aborted).toBe(true)
  expect(first.disposers).toHaveLength(0)
  expect(second.api.lifecycle.signal.aborted).toBe(false)
  expect(second.disposers).toHaveLength(1)
})

test("onDispose supports unregistering and awaits async cleanup once", async () => {
  await using fixture = stubPluginApi()
  const calls: string[] = []
  const remove = fixture.api.lifecycle.onDispose(() => {
    calls.push("removed")
  })
  fixture.api.lifecycle.onDispose(async () => {
    await Promise.resolve()
    calls.push("disposed")
  })
  remove()
  remove()
  expect(fixture.disposers).toHaveLength(1)

  await fixture.dispose()
  await fixture.dispose()
  expect(calls).toEqual(["disposed"])
})
