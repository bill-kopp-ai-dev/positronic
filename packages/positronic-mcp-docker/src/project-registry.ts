import { Effect } from "effect"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Paths, Registry } from "@positronic/projects"
import { LayerNode } from "@positronic/runtime/layer-node"

export * as ProjectRegistry from "./project-registry"

const filesystem = LayerNode.compile(FSUtil.node)

/** Read the same validated project-owner set consumed by the Projects UI. */
export function owners(paths: Paths.PositronicPaths) {
  return Effect.runPromise(Registry.make(paths).owners().pipe(Effect.provide(filesystem)))
}

export function nameForRoot(value: string) {
  const name = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63)
  return /^[a-z0-9][a-z0-9_-]{0,62}$/.test(name) ? name : undefined
}
