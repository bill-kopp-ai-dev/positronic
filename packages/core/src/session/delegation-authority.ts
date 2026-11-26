import type { Permission } from "@opencode-ai/schema/permission"
import { Wildcard } from "../util/wildcard"

/** One child level, one open child per parent, two open children per server. */
export const DEPTH = 1
export const ACTIVE_PER_PARENT = 1
export const ACTIVE_AGGREGATE = 2
/** Execution past this offset from reservation is outside the pilot. */
export const ABSOLUTE_MS = 30 * 60 * 1000

/** Saved grants and operator approvals are not transferred onto a child. */
export const TRANSFERRED = ["parent", "child", "location"] as const

export const BLOCKED_ACTIONS = ["bash", "task", "goal", "delegation", "external_directory"] as const
const blockedAction = new Set<string>(BLOCKED_ACTIONS)

export type Rules = Permission.Ruleset

export function holdsSlot(state: string, outcome: string | null) {
  if (state !== "terminal") return true
  return outcome === "uncertain" || outcome === null
}

export function effectiveDeadline(requested: number, reservedAt: number) {
  return Math.min(requested, reservedAt + ABSOLUTE_MS)
}

export function humanChain(origins: ReadonlyArray<{ readonly type: string } | null | undefined>) {
  if (origins.length === 0) return false
  return origins.every((origin) => !origin || origin.type === "human")
}

export function delegationAllowed(parent: Rules, agentID: string) {
  return effectOf(parent, "delegation", agentID) === "allow" || effectOf(parent, "delegation", "*") === "allow"
}

/**
 * Parent allows, child rules, and location policy. `deny` wins. `ask` is blocked.
 * An empty location policy adds no restriction. Grants from another session are not an input.
 */
/** Run grants that the delegable ceiling still allows. Blocked actions stay denied. */
export function granted(parent: Rules, child: Rules, location: Rules, grants: Rules): Rules {
  const live = ceiling(parent, child, location)
  const kept = grants.filter(
    (rule) => rule.effect === "allow" && !blockedAction.has(rule.action) && allowed(live, rule.action, rule.resource),
  )
  return [...kept, ...BLOCKED_ACTIONS.map((action) => ({ action, resource: "*", effect: "deny" as const }))]
}

export function ceiling(parent: Rules, child: Rules, location: Rules): Rules {
  const grants = parent.filter((rule) => rule.effect === "allow" && !blockedAction.has(rule.action))
  const kept = grants.filter((rule) => {
    const childEffect = effectOf(child, rule.action, rule.resource)
    const locationEffect = matching(location, rule.action, rule.resource)
    return childEffect === "allow" && locationEffect !== "deny" && locationEffect !== "ask"
  })
  return [...kept, ...BLOCKED_ACTIONS.map((action) => ({ action, resource: "*", effect: "deny" as const }))]
}

export function blocked(value: string) {
  return blockedAction.has(value)
}

export function allowed(rules: Rules, action: string, resource: string) {
  return effectOf(rules, action, resource) === "allow"
}

export function outsideDirectory(directory: string, resource: string) {
  if (resource === "*") return false
  const root = directory.endsWith("/") ? directory : `${directory}/`
  return resource.startsWith("/") && resource !== directory && !resource.startsWith(root)
}

function effectOf(rules: Rules, action: string, resource: string) {
  return matching(rules, action, resource) ?? "ask"
}

function matching(rules: Rules, action: string, resource: string) {
  return rules.findLast((rule) => Wildcard.match(action, rule.action) && Wildcard.match(resource, rule.resource))?.effect
}
