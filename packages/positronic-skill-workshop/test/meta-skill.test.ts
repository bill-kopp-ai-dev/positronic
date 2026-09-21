import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { SKILL_CREATOR_CONTENT, SKILL_PROJECT_BOOTSTRAP_CONTENT } from "../src/meta-skill"
import { validateSkillContent } from "../src/store"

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

  test("documents the post-create inputs and forbids direct writes to the capsule", () => {
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("name: project-bootstrap")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Primary stack")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Verify commands")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Never** write directly to `<projectRoot>/.positronic/*`")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("Never** invoke `/goal`")
  })

  test("only references capabilities that exist in this build", () => {
    // The skill must not promise capabilities that have not been
    // shipped yet (e.g. `experimental.positronic.mcp.set`).
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).not.toContain("experimental.positronic.mcp.set")
    // Capabilities that are wired today.
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("updateInstructions")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("experimental.positronic.project.policy.edit")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain(
      "experimental.positronic.skill.workshop.propose",
    )
  })

  test("explains how to detect a missing <name>", () => {
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("How to detect that you were invoked without a name")
    expect(SKILL_PROJECT_BOOTSTRAP_CONTENT).toContain("--bootstrap-only")
  })
})
