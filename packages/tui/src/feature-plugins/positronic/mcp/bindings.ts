import type { Accessor } from "solid-js"
import { useBindings } from "../../../keymap"
import type { McpMode, McpPane, McpSection } from "./types"

export type McpAction =
  | "previous"
  | "next"
  | "open"
  | "focusList"
  | "focusDetail"
  | "overview"
  | "catalogs"
  | "profiles"
  | "legacy"
  | "actions"
  | "filter"
  | "refresh"
  | "help"
  | "exitFilter"
  | "exitHelp"
  | "close"
  | "back"
export type McpActions = Record<McpAction, () => void>
export type McpBinding = { key: string; action: McpAction; desc: string }

export function mcpBindings(mode: McpMode, pane: McpPane, section: McpSection): readonly McpBinding[] {
  if (mode === "prompt") return []
  if (mode === "help")
    return [
      { key: "?", action: "exitHelp", desc: "Close help" },
      { key: "q", action: "exitHelp", desc: "Close help" },
      { key: "escape", action: "exitHelp", desc: "Close help" },
    ]
  if (mode === "filter")
    return [
      { key: "escape", action: "exitFilter", desc: "Clear filter" },
      { key: "return", action: "open", desc: "Open match" },
    ]
  return [
    { key: "up", action: "previous", desc: "Previous" },
    { key: "down", action: "next", desc: "Next" },
    { key: "return", action: "open", desc: "Open detail" },
    { key: "tab", action: "focusDetail", desc: "Focus detail" },
    { key: "shift+tab", action: "focusList", desc: "Focus list" },
    { key: "1", action: "overview", desc: "Overview" },
    { key: "2", action: "catalogs", desc: "Catalogs" },
    { key: "3", action: "profiles", desc: "Profiles" },
    { key: "4", action: "legacy", desc: "Legacy" },
    ...(section === "legacy" ? [] : [{ key: "a", action: "actions" as const, desc: "Actions" }]),
    { key: "/", action: "filter", desc: "Filter" },
    { key: "r", action: "refresh", desc: "Refresh" },
    { key: "?", action: "help", desc: "Help" },
    { key: "q", action: "close", desc: "Close MCP" },
    {
      key: "escape",
      action: pane === "detail" ? "back" : "close",
      desc: pane === "detail" ? "Back to list" : "Close MCP",
    },
    ...(pane === "detail" ? [{ key: "h", action: "back" as const, desc: "Back to list" }] : []),
  ]
}

export function useMcpBindings(
  mode: Accessor<McpMode>,
  pane: Accessor<McpPane>,
  section: Accessor<McpSection>,
  actions: McpActions,
) {
  useBindings(() => {
    const bindings = mcpBindings(mode(), pane(), section())
    return {
      commands: bindings.map((binding) => ({
        name: `positronic.mcp.${binding.action}`,
        title: binding.desc,
        category: "Positronic MCP",
        run: actions[binding.action],
      })),
      bindings: bindings.map((binding) => ({
        key: binding.key,
        cmd: `positronic.mcp.${binding.action}`,
        desc: binding.desc,
      })),
    }
  })
}
