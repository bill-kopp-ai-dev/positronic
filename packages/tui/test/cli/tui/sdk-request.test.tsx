/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { SDKProvider, useSDK } from "../../../src/context/sdk"
import { eventSource } from "../../fixture/tui-sdk"

async function mount(fetcher: typeof fetch, url = "http://worker", directory = "/tmp/projeto São Paulo") {
  let sdk!: ReturnType<typeof useSDK>
  function Probe() {
    sdk = useSDK()
    return <box />
  }
  const app = await testRender(() => (
    <SDKProvider
      url={url}
      directory={directory}
      fetch={fetcher}
      headers={{ authorization: "Bearer test" }}
      events={eventSource()}
    >
      <Probe />
    </SDKProvider>
  ))
  return { app, sdk }
}

test("SDKProvider plugin GET and POST preserve directory, headers, body and signal before worker serialization", async () => {
  const calls: Request[] = []
  const controller = new AbortController()
  let signal: AbortSignal | null | undefined
  const view = await mount((async (input, init) => {
    signal = init?.signal
    calls.push(new Request(input, init))
    return Response.json({})
  }) as typeof fetch)
  try {
    await view.sdk.request("/experimental/positronic/memory/navigator/status")
    await view.sdk.request("/experimental/positronic/memory/graph/operate?limit=2", {
      method: "POST",
      headers: { "content-type": "application/json", "x-operator": "test" },
      body: '{"action":"update"}',
      signal: controller.signal,
    })
    expect(calls.map((call) => new URL(call.url).searchParams.get("directory"))).toEqual([
      "/tmp/projeto São Paulo",
      "/tmp/projeto São Paulo",
    ])
    expect(calls.map((call) => call.method)).toEqual(["GET", "POST"])
    expect(calls.every((call) => call.headers.get("authorization") === "Bearer test")).toBeTrue()
    expect(calls[1].headers.get("x-operator")).toBe("test")
    expect(new URL(calls[1].url).searchParams.get("limit")).toBe("2")
    expect(await calls[1].text()).toBe('{"action":"update"}')
    expect(signal).toBe(controller.signal)
    await view.sdk.client.path.get()
    expect(new URL(calls[2].url).searchParams.get("directory")).toBe("/tmp/projeto São Paulo")
  } finally {
    view.app.renderer.destroy()
  }
})

test("SDKProvider retains explicit query/header routing and works without a directory", async () => {
  const calls: Request[] = []
  const fetcher = (async (input, init) => {
    calls.push(new Request(input, init))
    return Response.json({})
  }) as typeof fetch
  const view = await mount(fetcher)
  try {
    await view.sdk.request("/experimental/positronic/memory/navigator/status?directory=%2Ftmp%2Fselected")
    await view.sdk.request("/experimental/positronic/memory/navigator/status", {
      headers: { "x-opencode-directory": "/tmp/header" },
    })
    expect(new URL(calls[0].url).searchParams.get("directory")).toBe("/tmp/selected")
    expect(new URL(calls[1].url).searchParams.has("directory")).toBeFalse()
    expect(calls[1].headers.get("x-opencode-directory")).toBe("/tmp/header")
  } finally {
    view.app.renderer.destroy()
  }
  const global = await mount(fetcher, "http://worker", "")
  try {
    await global.sdk.request("/experimental/positronic/projects")
    expect(new URL(calls[2].url).searchParams.has("directory")).toBeFalse()
  } finally {
    global.app.renderer.destroy()
  }
})
