import { isAbsolute, resolve } from "node:path"

const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/
const AGENT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/
const PROPOSAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function assertWorkshopHome(home: string): string {
  if (!isAbsolute(home)) throw new Error("POSITRONIC_HOME must be an absolute path")
  return resolve(home)
}

export function assertSkillName(name: string): string {
  if (!SKILL_NAME.test(name)) throw new Error("skill name must be a lowercase slug up to 63 characters")
  return name
}

export function assertAgentID(agentID: string): string {
  if (!AGENT_ID.test(agentID)) throw new Error("agent ID must contain only letters, digits, underscores, or hyphens")
  return agentID
}

export function assertProposalID(proposalID: string): string {
  if (!PROPOSAL_ID.test(proposalID)) throw new Error("proposal ID must be a UUID")
  return proposalID
}

export function workshopRoot(home: string, agentID: string): string {
  return resolve(assertWorkshopHome(home), "agents", assertAgentID(agentID), "workshop")
}

export function proposalDirectory(home: string, agentID: string, proposalID: string): string {
  return resolve(workshopRoot(home, agentID), assertProposalID(proposalID))
}

export function globalSkillDirectory(home: string, name: string): string {
  return resolve(globalSkillsRoot(home), assertSkillName(name), "SKILL.md")
}

export function globalSkillsRoot(home: string): string {
  return resolve(assertWorkshopHome(home), "global-skills")
}

export function legacyGlobalSkillsRoot(home: string): string {
  return resolve(assertWorkshopHome(home), "skills")
}

export function legacyGlobalSkillDirectory(home: string, name: string): string {
  return resolve(legacyGlobalSkillsRoot(home), assertSkillName(name))
}

export function projectSkillDirectory(projectPath: string, name: string): string {
  if (!isAbsolute(projectPath)) throw new Error("project path must be an absolute path")
  return resolve(projectPath, ".positronic", "skills", assertSkillName(name))
}

export * as Paths from "./paths"
