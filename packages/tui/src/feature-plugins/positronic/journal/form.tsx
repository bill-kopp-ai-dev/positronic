/** @jsxImportSource @opentui/solid */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { InputRenderable } from "@opentui/core"
import { createEffect, createSignal, For } from "solid-js"
import { useBindings } from "../../../keymap"

export function JournalForm(props: {
  api: TuiPluginApi
  identity: boolean
  value: string
  onInput: (value: string) => void
  fields: readonly { label: string; value: string; change: (amount: number) => void }[]
}) {
  const [focus, setFocus] = createSignal(0)
  let input: InputRenderable | undefined
  const fields = () => (props.identity ? [] : props.fields)
  createEffect(() => {
    props.identity
    setFocus(0)
  })
  createEffect(() => {
    if (focus() === 0) input?.focus()
    else input?.blur()
  })
  const shift = (amount: number) => setFocus((value) => (value + amount + fields().length + 1) % (fields().length + 1))
  useBindings(() => ({
    priority: 4,
    commands: [
      { name: "journal-form.next", title: "Next field", run: () => shift(1) },
      { name: "journal-form.previous", title: "Previous field", run: () => shift(-1) },
      { name: "journal-form.increase", title: "Next value", run: () => fields()[focus() - 1]?.change(1) },
      { name: "journal-form.decrease", title: "Previous value", run: () => fields()[focus() - 1]?.change(-1) },
    ],
    bindings: props.api.ui.dialog.open
      ? []
      : [
          { key: "tab", cmd: "journal-form.next" },
          { key: "shift+tab", cmd: "journal-form.previous" },
          ...(focus() > 0
            ? [
                { key: "right", cmd: "journal-form.increase" },
                { key: "down", cmd: "journal-form.increase" },
                { key: "left", cmd: "journal-form.decrease" },
                { key: "up", cmd: "journal-form.decrease" },
              ]
            : []),
        ],
  }))
  return (
    <box flexDirection="column" flexShrink={0}>
      <For each={fields()}>
        {(field, index) => (
          <text
            fg={focus() === index() + 1 ? props.api.theme.current.primary : props.api.theme.current.textMuted}
            bg={focus() === index() + 1 ? props.api.theme.current.backgroundElement : undefined}
            onMouseDown={() => setFocus(index() + 1)}
          >
            {focus() === index() + 1 ? "▶ " : "  "}
            {field.label}: {field.value}
            {focus() === index() + 1 ? " · ←→ choose" : ""}
          </text>
        )}
      </For>
      <text fg={focus() === 0 ? props.api.theme.current.primary : props.api.theme.current.textMuted}>
        {focus() === 0 ? "▶ " : "  "}
        {props.identity ? "Typed confirmation:" : "Reason (required):"}
      </text>
      <input
        ref={(value) => {
          input = value
          if (focus() === 0) value.focus()
        }}
        value={props.value}
        onInput={props.onInput}
        onMouseDown={() => setFocus(0)}
        focusedTextColor={props.api.theme.current.text}
        cursorColor={props.api.theme.current.primary}
      />
    </box>
  )
}

export function cycle(value: number, amount: number, length: number) {
  return (value + amount + length) % length
}
