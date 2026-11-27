import { For, Show } from "solid-js"
import { useRoute } from "../context/route"
import { useSessionTabs } from "../context/session-tabs"
import { useTheme } from "../context/theme"

export function SessionTabs() {
  const route = useRoute()
  const tabs = useSessionTabs()
  const { theme } = useTheme()
  return (
    <Show when={tabs.enabled() && tabs.tabs().length > 0}>
      <box flexDirection="row" flexShrink={0} backgroundColor={theme.backgroundElement} paddingLeft={1} paddingRight={1}>
        <For each={tabs.tabs()}>
          {(tab) => (
            <box
              flexDirection="row"
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={route.data.type === "session" && route.data.sessionID === tab.id ? theme.background : undefined}
              onMouseDown={() => void tabs.open(tab.id)}
            >
              <text fg={theme.text}>{tab.title}</text>
              <text fg={theme.textMuted} onMouseDown={(event: { stopPropagation(): void }) => { event.stopPropagation(); tabs.close(tab.id) }}>
                {" ×"}
              </text>
            </box>
          )}
        </For>
      </box>
    </Show>
  )
}
