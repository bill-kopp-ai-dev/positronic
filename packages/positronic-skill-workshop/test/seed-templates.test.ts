import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { tmpdir } from "node:os"
import { SeedTemplates, globalSkillDirectory, globalSkillsRoot } from "../src"

const SKILL = "journaling-workflow" as const
const CONTENT = "---\nname: journaling-workflow\ndescription: fixture\n---\n\n# Fixture\n"

async function makeHome() {
  const home = await mkdtemp(join(tmpdir(), "positronic-seed-"))
  return home
}

async function readMode(path: string): Promise<number> {
  const stats = await stat(path)
  return stats.mode & 0o777
}

describe("SeedTemplates", () => {
  test("seedSkill writes a fresh skill with 0700 directory and 0600 file modes", async () => {
    const home = await makeHome()
    const result = await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    expect(result.outcome).toBe("created")
    expect(result.path).toBe(globalSkillDirectory(home, SKILL))
    const written = await readFile(result.path, "utf8")
    expect(written).toBe(CONTENT)
    expect(await readMode(globalSkillsRoot(home))).toBe(0o700)
    expect(await readMode(dirname(result.path))).toBe(0o700)
    expect(await readMode(result.path)).toBe(0o600)
  })

  test("seedSkill is non-destructive when the file already exists (operator edit preserved)", async () => {
    const home = await makeHome()
    const local = await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    const edited = "# Operator-local edit\n"
    await writeFile(local.path, edited, { mode: 0o600 })
    const result = await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    expect(result.outcome).toBe("skipped")
    const onDisk = await readFile(result.path, "utf8")
    expect(onDisk).toBe(edited)
  })

  test("concurrent seeds never replace the winning content", async () => {
    const home = await makeHome()
    const results = await Promise.all([
      SeedTemplates.seedSkill(home, SKILL, CONTENT),
      SeedTemplates.seedSkill(home, SKILL, "other content"),
    ])
    expect(results.map((result) => result.outcome).toSorted()).toEqual(["created", "skipped"])
    expect(await readFile(results[0]!.path, "utf8")).toBe(results[0]!.outcome === "created" ? CONTENT : "other content")
  })

  test("concurrent upgrades from the same preview preserve the winning version and its backup", async () => {
    const home = await makeHome()
    const seeded = await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    const preview = await SeedTemplates.upgradeDiff(home, SKILL, "first")
    const results = await Promise.allSettled([
      SeedTemplates.upgradeSkill(home, SKILL, "first", { confirm: true, expectedCurrentHash: preview.currentHash }),
      SeedTemplates.upgradeSkill(home, SKILL, "second", { confirm: true, expectedCurrentHash: preview.currentHash }),
    ])
    const winners = results.filter((result) => result.status === "fulfilled")
    expect(winners).toHaveLength(1)
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1)
    const winner = winners[0]!.value
    expect(await readFile(seeded.path, "utf8")).toBe(results[0]!.status === "fulfilled" ? "first" : "second")
    expect(await readFile(winner.backupPath!, "utf8")).toBe(CONTENT)
  })

  test("seedSkill rejects a relative home and an invalid skill name", async () => {
    await expect(SeedTemplates.seedSkill("./relative", SKILL, CONTENT)).rejects.toThrow(/absolute/i)
    await expect(SeedTemplates.seedSkill("/tmp/positronic-bad-home", "../../../etc/passwd", CONTENT)).rejects.toThrow(
      /lowercase slug/i,
    )
  })

  test("assertUnderRoot rejects a target that escapes the global skills root", async () => {
    const home = await makeHome()
    expect(() => SeedTemplates._testing.assertUnderRoot(home, "/etc/passwd")).toThrow(/must live under/i)
  })

  test("seedAll seeds every bundled skill whose mirror is present and reports the rest as absent", async () => {
    const home = await makeHome()
    const result = await SeedTemplates.seedAll(home)
    // At least the three bundled skills resolve to non-empty mirrors in this package.
    const skills = result.results.map((entry) => entry.skill)
    expect(skills).toContain("journaling-workflow")
    expect(skills).toContain("journaling-dream-worker")
    expect(skills).toContain("memory-navigation-workflow")
    expect(skills).toContain("memory-maintenance")
    expect(skills).toContain("memory-care")
    expect(skills).toContain("mcp-docker-workflow")
    for (const entry of result.results) expect(entry.outcome).toBe("created")
    expect(result.absent).toEqual([])
  })

  test("current distributed VCS and policy templates seed and offer non-destructive upgrades", async () => {
    const templates = join(import.meta.dir, "../../../positronic/share/templates/global-skills")
    const home = await makeHome()
    const policy = await readFile(join(templates, "runtime-policy-management/SKILL.md"), "utf8")
    expect(await SeedTemplates.bundledContent("runtime-policy-management")).toBe(policy)
    await SeedTemplates.seedAll(home)
    expect(await readFile(globalSkillDirectory(home, "runtime-policy-management"), "utf8")).toBe(policy)
    const vcs = await readFile(join(templates, "vcs-publication/SKILL.md"), "utf8")
    const created = await SeedTemplates.seedSkill(home, "vcs-publication", vcs)
    expect(await readFile(created.path, "utf8")).toBe(vcs)
    for (const [skill, content] of [["runtime-policy-management", policy], ["vcs-publication", vcs]] as const) {
      const path = globalSkillDirectory(home, skill)
      const custom = `# operator customization for ${skill}\n`
      await writeFile(path, custom)
      expect((await SeedTemplates.seedSkill(home, skill, content)).outcome).toBe("skipped")
      const proposal = await SeedTemplates.upgradeSkill(home, skill, content)
      expect(proposal.applied).toBe(false)
      expect(proposal.diff.some((line) => line.kind === "removed" && line.text === custom.trim())).toBe(true)
      expect(proposal.diff.some((line) => line.kind === "added")).toBe(true)
      expect(await readFile(path, "utf8")).toBe(custom)
    }
  })

  test("discoverSkills returns the bundled names after a fresh install", async () => {
    const home = await makeHome()
    await SeedTemplates.seedAll(home)
    const found = await SeedTemplates.discoverSkills(home)
    expect(new Set(found)).toEqual(
      new Set([
        "journaling-workflow",
        "journaling-dream-worker",
        "memory-navigation-workflow",
        "memory-maintenance",
        "memory-care",
        "runtime-policy-management",
        "mcp-docker-workflow",
      ]),
    )
  })

  test("discoverSkills is empty on a fresh, empty HOME", async () => {
    const home = await makeHome()
    const found = await SeedTemplates.discoverSkills(home)
    expect(found).toEqual([])
  })

  test("upgradeDiff is identical when the on-disk skill matches the proposal", async () => {
    const home = await makeHome()
    await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    const diff = await SeedTemplates.upgradeDiff(home, SKILL, CONTENT)
    expect(diff.identical).toBe(true)
    expect(diff.diff).toEqual([])
  })

  test("upgradeDiff returns added/removed lines for a meaningful change", async () => {
    const home = await makeHome()
    await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    const proposed = "---\nname: journaling-workflow\ndescription: fixture\n---\n\n# Fixture v2\n"
    const diff = await SeedTemplates.upgradeDiff(home, SKILL, proposed)
    expect(diff.identical).toBe(false)
    const removed = diff.diff.filter((line) => line.kind === "removed").map((line) => line.text)
    const added = diff.diff.filter((line) => line.kind === "added").map((line) => line.text)
    expect(removed).toContain("# Fixture")
    expect(added).toContain("# Fixture v2")
  })

  test("upgradeSkill without confirm returns the diff but never writes", async () => {
    const home = await makeHome()
    await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    const proposed = "---\nname: journaling-workflow\ndescription: fixture\n---\n\n# Fixture v2\n"
    const before = await readFile(globalSkillDirectory(home, SKILL), "utf8")
    const result = await SeedTemplates.upgradeSkill(home, SKILL, proposed)
    expect(result.applied).toBe(false)
    expect(result.outcome).toBe("absent")
    const after = await readFile(globalSkillDirectory(home, SKILL), "utf8")
    expect(after).toBe(before)
  })

  test("upgradeSkill with confirm replaces the file and re-applies 0600 mode", async () => {
    const home = await makeHome()
    await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    const proposed = "---\nname: journaling-workflow\ndescription: fixture\n---\n\n# Fixture v2\n"
    const preview = await SeedTemplates.upgradeDiff(home, SKILL, proposed)
    const result = await SeedTemplates.upgradeSkill(home, SKILL, proposed, {
      confirm: true,
      expectedCurrentHash: preview.currentHash,
    })
    expect(result.applied).toBe(true)
    expect(result.outcome).toBe("created")
    const onDisk = await readFile(result.path, "utf8")
    expect(onDisk).toBe(proposed)
    expect(await readMode(result.path)).toBe(0o600)
    expect(result.backupPath).toBeDefined()
    expect(await readFile(result.backupPath!, "utf8")).toBe(CONTENT)
  })

  test("upgradeSkill rejects stale previews and leaves operator changes intact", async () => {
    const home = await makeHome()
    await SeedTemplates.seedSkill(home, SKILL, CONTENT)
    const proposed = `${CONTENT}\nUpdated\n`
    const preview = await SeedTemplates.upgradeDiff(home, SKILL, proposed)
    const custom = `${CONTENT}\nOperator change\n`
    await writeFile(preview.path, custom)
    await expect(
      SeedTemplates.upgradeSkill(home, SKILL, proposed, {
        confirm: true,
        expectedCurrentHash: preview.currentHash,
      }),
    ).rejects.toThrow(/changed since preview/i)
    expect(await readFile(preview.path, "utf8")).toBe(custom)
  })

  test("mcp Docker skill seeds fresh, previews historical/custom content, backs up, and reapplies", async () => {
    const templates = join(import.meta.dir, "../../../positronic/share/templates/global-skills")
    const source = await readFile(join(templates, "mcp-docker-workflow/SKILL.md"), "utf8")
    expect(await SeedTemplates.bundledContent("mcp-docker-workflow")).toBe(source)

    const freshHome = await makeHome()
    const fresh = await SeedTemplates.seedSkill(freshHome, "mcp-docker-workflow", source)
    expect(fresh.outcome).toBe("created")
    expect(await readFile(fresh.path, "utf8")).toBe(source)
    expect((await SeedTemplates.seedSkill(freshHome, "mcp-docker-workflow", source)).outcome).toBe("skipped")

    const historicalHome = await makeHome()
    const historical = "# Previous Docker workflow\nRecipe is required for all builds.\n"
    const installed = await SeedTemplates.seedSkill(historicalHome, "mcp-docker-workflow", historical)
    const preview = await SeedTemplates.upgradeDiff(historicalHome, "mcp-docker-workflow", source)
    expect(preview.diff.some((line) => line.kind === "removed" && line.text.includes("Recipe"))).toBe(true)
    const applied = await SeedTemplates.upgradeSkill(historicalHome, "mcp-docker-workflow", source, {
      confirm: true,
      expectedCurrentHash: preview.currentHash,
    })
    expect(await readFile(applied.path, "utf8")).toBe(source)
    expect(await readFile(applied.backupPath!, "utf8")).toBe(historical)
    expect((await SeedTemplates.upgradeDiff(historicalHome, "mcp-docker-workflow", source)).identical).toBe(true)

    const customizedHome = await makeHome()
    const customized = await SeedTemplates.seedSkill(customizedHome, "mcp-docker-workflow", source)
    const custom = `${source}\n# Operator notes\n`
    await writeFile(customized.path, custom)
    const customPreview = await SeedTemplates.upgradeDiff(customizedHome, "mcp-docker-workflow", source)
    expect(customPreview.diff.some((line) => line.kind === "removed" && line.text === "# Operator notes")).toBe(true)
    expect(await readFile(customized.path, "utf8")).toBe(custom)
    await expect(
      SeedTemplates.upgradeSkill(customizedHome, "mcp-docker-workflow", source, {
        confirm: true,
        expectedCurrentHash: "stale-preview",
      }),
    ).rejects.toThrow(/changed since preview/i)
    expect(await readFile(customized.path, "utf8")).toBe(custom)
  })

  test("upgradeAll never writes; every per-skill entry is unconfirmed", async () => {
    const home = await makeHome()
    await SeedTemplates.seedAll(home)
    const proposal = await SeedTemplates.upgradeAll(home)
    expect(proposal.absent).toEqual([])
    expect(proposal.identical).toEqual([
      "journaling-workflow",
      "journaling-dream-worker",
      "memory-navigation-workflow",
      "memory-maintenance",
      "memory-care",
      "runtime-policy-management",
      "mcp-docker-workflow",
    ])
    for (const entry of proposal.results) expect(entry.applied).toBe(false)
  })
})
