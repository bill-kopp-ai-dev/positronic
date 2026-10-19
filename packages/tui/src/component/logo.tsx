import { TextAttributes } from "@opentui/core"
import { For, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { useTheme } from "../context/theme"
import { homeLogo, homeLogoColumns } from "../logo"

export function Logo() {
  const { theme } = useTheme()
  const dimensions = useTerminalDimensions()
  const muted = () => theme.textMuted
  const accent = () => theme.primary

  return (
    <box flexShrink={0}>
      <Show
        when={dimensions().width >= homeLogoColumns + 4 && dimensions().height >= 18}
        fallback={
          <text attributes={TextAttributes.BOLD} selectable={false} wrapMode="none">
            <span style={{ fg: muted() }}>{"<posit"}</span>
            <span style={{ fg: accent() }}>ronic</span>
            <span style={{ fg: muted() }}>{">"}</span>
            <span style={{ fg: accent() }}>_</span>
          </text>
        }
      >
        <For each={homeLogo.left}>
          {(line, index) => (
            <text width={homeLogoColumns} height={1} selectable={false} wrapMode="none">
              <span style={{ fg: muted() }}>{line}</span>
              <span style={{ fg: accent() }}>{" " + homeLogo.right[index()]}</span>
              <span style={{ fg: muted() }}>{" " + homeLogo.bracket[index()]}</span>
              <span style={{ fg: accent() }}>{" " + homeLogo.cursor[index()]}</span>
            </text>
          )}
        </For>
      </Show>
    </box>
  )
}
