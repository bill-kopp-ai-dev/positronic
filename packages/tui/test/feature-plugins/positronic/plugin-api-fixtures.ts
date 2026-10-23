import type { TuiDispose, TuiPluginApi } from "@opencode-ai/plugin/tui"

/** Defaults for route registration; rendering tests supply their own UI and keymap. */
export function stubPluginApi(overrides: Partial<Record<Exclude<keyof TuiPluginApi, "lifecycle">, unknown>> = {}) {
  const controller = new AbortController()
  const disposers: TuiDispose[] = []
  const lifecycle: TuiPluginApi["lifecycle"] = {
    signal: controller.signal,
    onDispose(fn) {
      disposers.push(fn)
      return () => {
        const index = disposers.indexOf(fn)
        if (index !== -1) disposers.splice(index, 1)
      }
    },
  }
  const api = {
    route: { current: { name: "home" }, register: () => () => {}, navigate() {} },
    keymap: { registerLayer: () => () => {} },
    tuiConfig: { keybinds: { gather: () => [] } },
    ui: { dialog: { clear() {} } },
    slots: { register: () => "fixture" },
    request: async () => Response.json({ projects: [] }),
    ...overrides,
    lifecycle,
  } as unknown as TuiPluginApi

  async function dispose() {
    controller.abort()
    for (const fn of disposers.splice(0).reverse()) await fn()
  }

  return { api, disposers, dispose, [Symbol.asyncDispose]: dispose }
}
