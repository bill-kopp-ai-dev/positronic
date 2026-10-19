import { describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { make } from "../src/manage"

const content = (name: string) => `---\nname: ${name}\ndescription: A test skill.\n---\n\n# ${name}\n`

function paths(home: string) {
  return {
    home,
    projects: home,
    source: { home: "env" as const, projects: "env" as const },
  }
}

describe("SkillManage", () => {
  test("lists an empty global scope when the legacy root is absent", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-skill-manage-"))
    const manage = make(paths(home), "operator")

    expect(await Effect.runPromise(manage.list({ scope: "global" }))).toEqual([])
  })

  test("reads a legacy global skill and rejects traversal names", async () => {
    const home = await mkdtemp(join(tmpdir(), "positronic-skill-manage-"))
    await mkdir(join(home, "skills", "legacy-guide"), { recursive: true })
    await writeFile(join(home, "skills", "legacy-guide", "SKILL.md"), content("legacy-guide"))
    const manage = make(paths(home), "operator")

    expect((await Effect.runPromise(manage.show({ name: "legacy-guide", scope: "global" }))).content).toBe(
      content("legacy-guide"),
    )
    await expect(Effect.runPromise(manage.show({ name: "../agents", scope: "global" }))).rejects.toMatchObject({
      reason: "invalid-input",
    })
  })
})
