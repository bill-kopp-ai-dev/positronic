import type { Accessor } from "solid-js"
import { useBindings } from "../../../keymap"
import type { ScheduleTab } from "./tabs"
import type { Mode } from "./types"

const command = (name: string) => `positronic.schedule-workshop.${name}`

export function scheduleBindings(mode: Mode, tab: ScheduleTab) {
  if (mode === "dialog" || mode === "edit") return []
  if (mode === "confirm-delete")
    return [
      { key: "return", cmd: command("confirmDelete"), desc: "Delete schedule" },
      { key: "escape,ctrl+c,q", cmd: command("cancelDelete"), desc: "Cancel" },
    ]
  if (mode === "grants-view")
    return ["escape", "ctrl+c", "q"].map((key) => ({
      key,
      cmd: command("cancelGrantsView"),
      desc: "Close stored grants",
    }))
  if (mode === "help") return [{ key: "escape,?", cmd: command("back"), desc: "Close help" }]
  return [
    { key: "1", cmd: command("tabSchedules"), desc: "Schedules" },
    { key: "2", cmd: command("tabHeartbeats"), desc: "Heartbeats" },
    { key: "escape,q", cmd: command("back"), desc: "Close" },
    ...(tab === "schedules"
      ? [
          { key: "up,k", cmd: command("previous"), desc: "Previous" },
          { key: "down,j", cmd: command("next"), desc: "Next" },
          { key: "tab", cmd: command("pane"), desc: "List/detail" },
          { key: "e", cmd: command("edit"), desc: "Edit prompt" },
          { key: "t", cmd: command("target"), desc: "Set V2 session target" },
          { key: "a", cmd: command("grants"), desc: "View stored grants" },
          { key: "p", cmd: command("pause"), desc: "Pause" },
          { key: "r", cmd: command("resume"), desc: "Resume" },
          { key: "shift+r", cmd: command("retryBlocked"), desc: "Retry blocked run" },
          { key: "x", cmd: command("delete"), desc: "Delete" },
          { key: "/", cmd: command("filter"), desc: "Filter" },
          { key: "f5", cmd: command("refresh"), desc: "Refresh" },
          { key: "l", cmd: command("reload"), desc: "Reload snapshot" },
          { key: "d", cmd: command("definition"), desc: "Definition" },
          { key: "o", cmd: command("prompt"), desc: "Prompt" },
          { key: "h", cmd: command("runs"), desc: "Runs" },
        ]
      : []),
    { key: "?", cmd: command("help"), desc: "Help" },
  ]
}

export function useScheduleBindings(
  mode: Accessor<Mode>,
  tab: Accessor<ScheduleTab>,
  actions: Record<string, () => void>,
) {
  useBindings(() => ({
    commands: Object.entries(actions).map(([name, run]) => ({
      name: command(name),
      title: name,
      category: "Positronic",
      run,
    })),
    bindings: scheduleBindings(mode(), tab()),
  }))
}
