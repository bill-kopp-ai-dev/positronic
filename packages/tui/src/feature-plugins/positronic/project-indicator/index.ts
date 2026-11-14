import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createComponent } from "solid-js"
import { ProjectHome } from "./home"
import { ProjectSidebar } from "./sidebar"
import { ProjectChatFooter } from "./chat-footer"

export function projectIndicatorSlots(api: TuiPluginApi, state: import("solid-js").Accessor<import("./store").IndicatorState>) {
  return {
    id: "internal:positronic-project-indicator",
    order: 50,
    slots: {
      home_footer: () => createComponent(ProjectHome, { api, state }),
      sidebar_content: () => createComponent(ProjectSidebar, { api, state }),
      sidebar_footer: (_ctx, props) => createComponent(ProjectChatFooter, { api, state, get sessionID() { return props.session_id } }),
    },
  } satisfies import("../../../plugin/slots").HostSlotPlugin
}
