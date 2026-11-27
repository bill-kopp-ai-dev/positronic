import { expect, test } from "bun:test"
import type { TuiPluginMeta } from "@opencode-ai/plugin/tui"
import plugin from "../../../src/feature-plugins/positronic/routes"
import { stubPluginApi } from "./plugin-api-fixtures"

test("routes do not start the core-owned project indicator", async () => {
  await using fixture = stubPluginApi({ request: () => { throw new Error("unexpected request") } })
  await plugin.tui(fixture.api, undefined, {} as TuiPluginMeta)
  expect(fixture.disposers).toHaveLength(0)
})

test("plugin lifecycle and disposal callbacks belong to each fixture instance", async () => {
  await using first = stubPluginApi()
  await using second = stubPluginApi()
  await plugin.tui(first.api, undefined, {} as TuiPluginMeta)
  await plugin.tui(second.api, undefined, {} as TuiPluginMeta)
  first.api.lifecycle.onDispose(() => {})
  second.api.lifecycle.onDispose(() => {})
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
