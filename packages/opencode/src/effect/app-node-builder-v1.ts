import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { InstanceBootstrap } from "@/project/bootstrap"
import { InstanceStore } from "@/project/instance-store"
import { SessionAdmission } from "@opencode-ai/core/session/admission"
import { UpdateAdmission } from "@/positronic/runtime/update-admission"

const bootstrapReplacement = [InstanceStore.bootstrapNode, InstanceBootstrap.node] as const

export function build<A, E>(root: LayerNode.Node<A, E, any>, replacements: LayerNode.Replacements = []) {
  const directory = process.env.POSITRONIC_UPDATE_BARRIER_DIR
  const admission = directory !== undefined && !replacements.some(([node]) => node.name === SessionAdmission.node.name)
    ? [[SessionAdmission.node, UpdateAdmission.layer(directory)] as const]
    : []
  return AppNodeBuilder.build(root, replacements.concat(admission, [bootstrapReplacement]))
}

export * as AppNodeBuilderV1 from "./app-node-builder-v1"
