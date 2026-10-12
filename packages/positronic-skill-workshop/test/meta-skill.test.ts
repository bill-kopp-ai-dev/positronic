import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { join, resolve } from "node:path"
import { SKILL_CREATOR_CONTENT, SKILL_PROJECT_BOOTSTRAP_CONTENT } from "../src/meta-skill"
import { validateSkillContent } from "../src/store"

test("bundled global skills match the versioned install templates", async () => {
  const repositoryRoot = resolve(import.meta.dir, "../../../../..")
  const templates = join(repositoryRoot, "positronic", "share", "templates", "global-skills")

  await expect(Bun.file(join(templates, "skill-creator", "SKILL.md")).text()).resolves.toBe(SKILL_CREATOR_CONTENT)
  await expect(Bun.file(join(templates, "project-bootstrap", "SKILL.md")).text()).resolves.toBe(
    SKILL_PROJECT_BOOTSTRAP_CONTENT,
  )
})

describe("skill-creator meta-skill", () => {
  test("uses the same valid v1 frontmatter required of proposed skills", async () => {
    await expect(Effect.runPromise(validateSkillContent("skill-creator", SKILL_CREATOR_CONTENT))).resolves.toBe(
      SKILL_CREATOR_CONTENT,
    )
  })
})

describe("project-bootstrap meta-skill", () => {
  test("uses the same valid v1 frontmatter required of proposed skills", async () => {
    await expect(
      Effect.runPromise(validateSkillContent("project-bootstrap", SKILL_PROJECT_BOOTSTRAP_CONTENT)),
    ).resolves.toBe(SKILL_PROJECT_BOOTSTRAP_CONTENT)
  })

  test("creates an R&D brief and forbids direct writes to the capsule", () => {
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("name: project-bootstrap")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Purpose and intended outcome")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Deliverables and evidence of success")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Ask one short question at a time")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Tailor only what is relevant")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Never** write directly to `<projectRoot>/.positronic/*`")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Never** invoke `/goal`")
  })

  test("only references capabilities that exist in this build", () => {
    // The skill must not promise capabilities that have not been
    // shipped yet (e.g. `experimental.positronic.mcp.set`).
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).not.toContain("experimental.positronic.mcp.set")
    // Capabilities that are wired today.
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("experimental.positronic.project.instructions.update")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("experimental.positronic.project.policy.update")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("experimental.positronic.skill.workshop.propose")
  })

  test("explains how to handle a missing <name>", () => {
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Project name, only when missing")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("empty `$ARGUMENTS`")
  })
})
