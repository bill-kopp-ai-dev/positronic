import { createSimpleContext } from "./helper"
import { useSDK } from "./sdk"
import { createPlacementClient, type PlacementClient } from "../placement"

export const { use: usePlacement, provider: PlacementProvider } = createSimpleContext({
  name: "Placement",
  init: (props: { value?: PlacementClient }) => {
    const sdk = useSDK()
    return props.value ?? createPlacementClient(sdk)
  },
})
