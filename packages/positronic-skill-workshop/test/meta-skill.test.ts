import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { SKILL_CREATOR_CONTENT } from "../src/meta-skill"
import { validateSkillContent } from "../src/store"

describe("skill-creator meta-skill", () => {
  test("uses the same valid v1 frontmatter required of proposed skills", async () => {
    await expect(Effect.runPromise(validateSkillContent("skill-creator", SKILL_CREATOR_CONTENT))).resolves.toBe(
      SKILL_CREATOR_CONTENT,
    )
  })
})
