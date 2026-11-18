import { DialogPrompt } from "../ui/dialog-prompt"
import { useDialog } from "../ui/dialog"
import { useSync } from "../context/sync"
import { Show, createMemo, createResource } from "solid-js"
import { useSDK } from "../context/sdk"
import { isDefaultTitle, suggestTitle } from "../util/session"
import { Spinner } from "./spinner"
import { useTheme } from "../context/theme"

interface DialogSessionRenameProps {
  session: string
}

export function DialogSessionRename(props: DialogSessionRenameProps) {
  const dialog = useDialog()
  const sync = useSync()
  const sdk = useSDK()
  const { theme } = useTheme()
  const session = createMemo(() => sync.session.get(props.session))

  // Read-only local suggestion for sessions that never received a useful
  // title. The rename is only persisted when the operator confirms.
  const [suggestion] = createResource(
    () => {
      const current = session()
      return current && isDefaultTitle(current.title) ? props.session : undefined
    },
    async (sessionID) => {
      const result = await sdk.client.v2.session.messages({ sessionID, order: "asc" }, { throwOnError: true })
      const first = result.data?.data.find((message) => message.type === "user" && message.text.trim().length > 0)
      return first?.type === "user" ? suggestTitle(first.text) : undefined
    },
  )

  const loading = createMemo(() => {
    const current = session()
    return current !== undefined && isDefaultTitle(current.title) && suggestion.state === "pending"
  })

  return (
    <Show
      when={!loading()}
      fallback={
        <box paddingLeft={2} paddingRight={2} gap={1}>
          <text fg={theme.textMuted}>Suggesting a title…</text>
          <Spinner color={theme.textMuted} />
        </box>
      }
    >
      <DialogPrompt
        title="Rename Session"
        value={suggestion() ?? session()?.title}
        onConfirm={(value) => {
          void sdk.client.session.update({
            sessionID: props.session,
            title: value,
          })
          dialog.clear()
        }}
        onCancel={() => dialog.clear()}
      />
    </Show>
  )
}
