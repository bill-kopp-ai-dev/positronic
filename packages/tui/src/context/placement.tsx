import { createSignal } from "solid-js"
import { createSimpleContext } from "./helper"
import { useSDK } from "./sdk"
import { createPlacementClient, type PlacementClient } from "../placement"

export const { use: usePlacement, provider: PlacementProvider } = createSimpleContext({
  name: "Placement",
  init: (props: { value?: PlacementClient }) => {
    const sdk = useSDK()
    const client = props.value ?? createPlacementClient(sdk)
    const [changed, setChanged] = createSignal<{ sessionID: string; sequence: number }>()
    const publish = (sessionID: string) => setChanged((previous) => ({ sessionID, sequence: (previous?.sequence ?? 0) + 1 }))
    return {
      ...client,
      changed,
      select: async (sessionID: string, key: string) => { const result = await client.select(sessionID, key); publish(sessionID); return result },
      close: async (sessionID: string, revision?: number) => { const result = await client.close(sessionID, revision); publish(sessionID); return result },
      transition: async (input: Parameters<PlacementClient["transition"]>[0]) => { const result = await client.transition(input); publish(input.sessionID); return result },
      receipt: async (sessionID: string, requestID: string) => { const result = await client.receipt(sessionID, requestID); publish(sessionID); return result },
    }
  },
})
