import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { createComponent } from "solid-js"
import { ProjectHome } from "./home"
import { ProjectSidebar } from "./sidebar"
import { ProjectChatFooter } from "./chat-footer"
import { createProjectIndicator } from "./store"
import { createPlacementClient } from "../../../placement"

export function registerProjectIndicator(api: TuiPluginApi) {
  const placement = createPlacementClient(api)
  const indicator = createProjectIndicator({
    request: (path, init) => api.request(path, init),
    placement,
    signal: api.lifecycle.signal,
    route: () => api.route.current.name,
    sessionID: () => {
      const params: Record<string, unknown> | undefined = "params" in api.route.current ? api.route.current.params : undefined
      return typeof params?.sessionID === "string" ? params.sessionID : undefined
    },
    report: (code) => console.error(`[positronic.project-indicator] ${code}`),
  })
  api.lifecycle.onDispose(indicator.dispose)
  // The host owns removal of scoped slot registrations on plugin disposal.
  api.slots.register({
    order: 50,
    slots: {
      home_footer: () => createComponent(ProjectHome, { api, state: indicator.state }),
      sidebar_content: () => createComponent(ProjectSidebar, { api, state: indicator.state }),
      sidebar_footer: (_ctx, props) =>
        createComponent(ProjectChatFooter, {
          api,
          state: indicator.state,
          get sessionID() {
            return props.session_id
          },
        }),
    },
  })
  return indicator.refresh
}
