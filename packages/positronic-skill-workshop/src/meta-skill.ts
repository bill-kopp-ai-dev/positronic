export const SKILL_CREATOR_CONTENT = await Bun.file(
  `${import.meta.dir}/../assets/skill-creator/SKILL.md`,
).text()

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
 */
export const SKILL_PROJECT_BOOTSTRAP_CONTENT = await Bun.file(
  `${import.meta.dir}/../assets/project-bootstrap/SKILL.md`,
).text()
