import { Layer } from "effect"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { makeGlobalNode } from "@opencode-ai/core/effect/app-node"
import { Service, layer as registryLayer } from "./registry"
import type { Interface } from "./registry"

export { Service }
export type { Interface }

export const layer: Layer.Layer<Service, never, FSUtil.Service> = registryLayer

export const node = makeGlobalNode({
  service: Service,
  layer: layer as Layer.Layer<Service, never, never>,
  deps: [FSUtil.node],
})

export * from "./paths"
export * from "./capsule"
export * from "./clone"
export * from "./git"
export * from "./registry"
export * from "./state"

export * as Projects from "."
