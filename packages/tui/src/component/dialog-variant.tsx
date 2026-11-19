import { createMemo } from "solid-js"
import { useLocal } from "../context/local"
import { DialogSelect } from "../ui/dialog-select"
import { useDialog } from "../ui/dialog"
import { useSDK } from "../context/sdk"
import { useToast } from "../ui/toast"
import { useData } from "../context/data"

export function DialogVariant(props: { sessionID?: string }) {
  const local = useLocal()
  const dialog = useDialog()
  const sdk = useSDK()
  const toast = useToast()
  const data = useData()

  async function select(variant: string | undefined) {
    const model = local.model.current()
    if (!model) return
    if (props.sessionID) {
      try {
        const response = await sdk.request(`/api/session/${encodeURIComponent(props.sessionID)}/model`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ model: { providerID: model.providerID, id: model.modelID, variant } }),
        })
        if (!response.ok) throw new Error(`model variant switch failed (${response.status})`)
      } catch (error) {
        toast.show({
          title: "Failed to switch model variant",
          message: `The session still uses its previous model variant: ${error instanceof Error ? error.message : String(error)}`,
          variant: "error",
        })
        return
      }
      data.session.setModel(props.sessionID, { providerID: model.providerID, id: model.modelID, variant })
    }
    local.model.variant.set(variant)
    dialog.clear()
  }

  const options = createMemo(() => {
    return [
      {
        value: "default",
        title: "Default",
        onSelect: () => void select(undefined),
      },
      ...local.model.variant.list().map((variant) => ({
        value: variant,
        title: variant,
        onSelect: () => void select(variant),
      })),
    ]
  })

  return (
    <DialogSelect<string>
      options={options()}
      title={"Select variant"}
      current={local.model.variant.selected()}
      flat={true}
    />
  )
}
