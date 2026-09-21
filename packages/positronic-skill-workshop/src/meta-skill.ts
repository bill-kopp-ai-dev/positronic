export const SKILL_CREATOR_CONTENT = await Bun.file(
  `${import.meta.dir}/../assets/skill-creator/SKILL.md`,
).text()
