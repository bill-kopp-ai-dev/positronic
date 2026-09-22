import { Effect } from "effect"
import { WorkshopError } from "./schema"
import type { Scope, SkillScope } from "./schema"

/**
 * Asymmetric guard for any mutation that targets a Global Skill.
 *
 * Skill-management operations are asymmetric: a Local Skill can be edited
 * or removed in place by an operator without an extra acknowledgement,
 * while a Global Skill change always requires an explicit confirmation
 * (the `--i-understand-this-is-global` CLI flag, a textual phrase in the
 * TUI, or an `acknowledgeGlobal: true` payload in HTTP).
 *
 * This helper is the **last gate** of that policy: it lives in the
 * service layer so no slash command, CLI subcommand, TUI dialog, or
 * HTTP handler can bypass it. When `scope === "global"` and the caller
 * did not acknowledge the mutation, the effect fails with a
 * `WorkshopError({ reason: "forbidden-global-action" })` mapped to
 * HTTP 403 / CLI exit 4 / TUI red banner.
 */
export const assertGlobalMutationAcknowledged = (
  scope: SkillScope | Scope,
  acknowledgement: boolean | undefined,
): Effect.Effect<void, WorkshopError> => {
  if (scope !== "global") return Effect.void
  if (acknowledgement === true) return Effect.void
  return Effect.fail(
    new WorkshopError({
      reason: "forbidden-global-action",
      message:
        "Refusing global mutation: pass --i-understand-this-is-global (CLI), " +
        'type the matching phrase in the TUI, or send "acknowledgeGlobal": true (HTTP).',
    }),
  )
}

/**
 * Helper used by TUI and CLI to build the exact phrase the operator
 * must type to acknowledge a global mutation. The phrase is case
 * sensitive and matches `delete global skill <name>`,
 * `update global skill <name>`, or `create global skill <name>`.
 */
export const globalMutationPhrase = (
  operation: "create" | "update" | "delete",
  name: string,
): string => `${operation} global skill ${name}`
