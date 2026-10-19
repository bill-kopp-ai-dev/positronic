import { join } from "node:path"

/**
 * Best-effort load of a bundled meta-skill asset. Returns the empty
 * string when the asset is missing so that importing this module
 * never throws and never blocks `@opencode/Command` from registering
 * the rest of the slash commands. A missing asset surfaces as a
 * silently disabled skill: the operator keeps the deterministic
 * paths (`projects create <name>` without the bootstrap skill) and
 * sees a warning at startup if `loadOptional` is wired to logging.
 */
async function loadOptional(relativePath: string): Promise<string> {
  const packaged = process.env.POSITRONIC_SKILL_ASSETS_DIR
  const path = packaged
    ? join(packaged, relativePath.replace(/^assets\//, ""))
    : join(import.meta.dir, "..", relativePath)
  if (packaged) {
    const content = await Bun.file(path).text()
    if (!content.trim()) throw new Error("Packaged skill asset is empty")
    return content
  }
  try {
    const file = Bun.file(path)
    if (!(await file.exists())) {
      console.warn(
        `[positronic-skill-workshop] bundled skill asset missing: ${path}; related slash command will fall back to its deterministic template only.`,
      )
      return ""
    }
    return await file.text()
  } catch (cause) {
    console.warn(
      `[positronic-skill-workshop] failed to read bundled skill asset ${path}: ${
        cause instanceof Error ? cause.message : String(cause)
      }; related slash command will fall back to its deterministic template only.`,
    )
    return ""
  }
}

/**
 * Bundled `skill-creator` meta-skill content. Read at module load
 * from `assets/skill-creator/SKILL.md` (a mirror of the versioned
 * template at `positronic/share/templates/global-skills/skill-creator/SKILL.md`,
 * kept in sync by the F3.1 install pipeline).
 *
 * Empty string if the asset is missing — see `loadOptional`.
 */
export const SKILL_CREATOR_CONTENT = await loadOptional("assets/skill-creator/SKILL.md")

/**
 * Companion global skill that turns a freshly-scaffolded project into
 * one that matches the operator's intent. Shipped by
 * `@positronic/skill-workshop` so that the agent can hand off the
 * post-creation phase (`/project-create`, `opencode projects create`)
 * without the runtime ever having to call into the agent loop.
 *
 * Sourced from the `assets/project-bootstrap/SKILL.md` mirror of
 * `positronic/share/templates/global-skills/project-bootstrap/SKILL.md`
 * (kept in sync by the install pipeline and the F3.1.scaffold copy
 * step). The two files are byte-identical at release time.
 *
 * Empty string if the asset is missing — see `loadOptional`.
 */
export const SKILL_PROJECT_BOOTSTRAP_CONTENT = await loadOptional("assets/project-bootstrap/SKILL.md")
