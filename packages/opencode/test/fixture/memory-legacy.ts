import { lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Effect } from "effect"
import { Projects } from "@positronic/projects"
import { ProjectStorage } from "../../src/positronic/memory/project-storage"

/** Old experimental data is a fixture only; the runtime must never open this storage. */
export async function seedLegacyMemory(projectRoot: string, backend: "graphify" | "sqlite") {
  const storage = new ProjectStorage(
    { projectRoot, projectKey: Projects.Paths.projectKeyForPath(projectRoot) },
    { backend },
  )
  await Effect.runPromise(
    storage.mutate(
      (lease) =>
        lease.memory.upsert({
          scope: "project",
          projectKey: storage.owner.projectKey,
          id: "legacy-private",
          kind: "fact",
          content: "old graph must stay untouched",
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        }),
      true,
    ),
  )
  await writeFile(storage.path("settings.json"), JSON.stringify({ version: 1, dreamEnabled: true }), { mode: 0o600 })
  await writeFile(
    storage.path("coordinator.json"),
    JSON.stringify({ version: 1, nextAutomaticCheckAt: 0, lastSuccessfulUpdateAt: 123 }),
    { mode: 0o600 },
  )
  // A corrupt old checkpoint catches accidental discovery even if a consumer skips the graph.
  const manifest = await Effect.runPromise(storage.manifest())
  const dreamRoot = join(storage.generationPath(manifest.generation!), "dream")
  await mkdir(dreamRoot, { recursive: true, mode: 0o700 })
  await writeFile(join(dreamRoot, "status.json"), "incompatible legacy checkpoint", { mode: 0o600 })
  return storage
}

export async function seedLegacyHome(home: string) {
  for (const [file, content] of [
    ["memory.sqlite", "old HOME SQLite"],
    ["dream/status.json", "old HOME checkpoints"],
    ["identity/SOUL.md", "identity preserved"],
    ["journals/global/journal.md", "journal preserved"],
    ["state.sqlite", "session database preserved"],
  ]) {
    await mkdir(dirname(join(home, file)), { recursive: true, mode: 0o700 })
    await writeFile(join(home, file), content, { mode: 0o600 })
  }
}

/** Capture bytes, type, mode and modification time, including directory changes and deletions. */
export async function memorySnapshot(root: string) {
  return Promise.all(
    ["", ...(await readdir(root, { recursive: true })).sort()].map(async (file) => {
      const target = join(root, file)
      const entry = await lstat(target)
      return {
        file,
        mode: entry.mode,
        modified: entry.mtimeMs,
        content: entry.isFile() ? (await readFile(target)).toString("base64") : undefined,
      }
    }),
  )
}
