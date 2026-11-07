import { Effect } from "effect"
import { basename } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Paths, Registry } from "@positronic/projects"
import { LayerNode } from "@positronic/runtime/layer-node"

export * as ProjectRegistry from "./project-registry"

const filesystem = LayerNode.compile(FSUtil.node)

/** Read the same validated project-owner set consumed by the Projects UI. */
export function owners(paths: Paths.PositronicPaths) {
  return Effect.runPromise(Registry.make(paths).owners().pipe(Effect.provide(filesystem)))
}

/** Resolve one unambiguous public project identity for each validated capsule owner. */
export async function registered(paths: Paths.PositronicPaths) {
  return identify(await owners(paths))
}

/** Apply the same collision-safe public identity mapping to any registry read. */
export function identify(entries: readonly { projectKey: string; projectRoot: string }[]) {
  const named = entries.flatMap((owner) => {
    const project = nameForRoot(basename(owner.projectRoot))
    return project ? [{ ...owner, project }] : []
  })
  const counts = new Map<string, number>()
  for (const entry of named) counts.set(entry.project, (counts.get(entry.project) ?? 0) + 1)
  return named.filter((entry) => counts.get(entry.project) === 1)
}

export function nameForRoot(value: string) {
  const name = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63)
  return /^[a-z0-9][a-z0-9_-]{0,62}$/.test(name) ? name : undefined
}
