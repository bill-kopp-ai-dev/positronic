import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FSUtil } from "@positronic/opencode-core/fs-util"
import { Capsule, Paths } from "@positronic/projects"
import { LayerNode } from "@positronic/runtime/layer-node"
import { ProjectRegistry } from "../src/project-registry"

const filesystem: Layer.Layer<FSUtil.Service, never, never> = LayerNode.compile(FSUtil.node)

test("host project resolution uses the valid owner set from the Projects registry", async () => {
  const directory = await mkdtemp(join(tmpdir(), "positronic-host-projects-"))
  const projects = join(directory, "Projects")
  await mkdir(projects)
  await Effect.runPromise(
    Capsule.createCapsule({ projectRoot: join(projects, "registered") }).pipe(Effect.provide(filesystem)),
  )
  await mkdir(join(projects, "orphan"))
  await writeFile(join(projects, "orphan", "README.md"), "not a registered capsule")
  const owners = await ProjectRegistry.owners({
    home: join(directory, "home"),
    projects: directory,
    source: { home: "env", projects: "env" },
  })
  expect(owners).toHaveLength(1)
  expect(owners[0]).toMatchObject({ projectRoot: join(projects, "registered") })
  await rm(directory, { recursive: true, force: true })
})
