import { Effect } from "effect"
import type { AuthorizeInput, Decision, PolicyError } from "@positronic/policy-hierarchy"
import type { TriggerKind } from "./schema"

/**
 * Lightweight trigger-level policy gate for the scheduler. The full policy
 * hierarchy is consulted at runtime, but the dispatcher needs a static rule
 * to keep scheduling deterministic when the policy service is unavailable
 * (e.g. unit tests, single-process boot). The default is permissive because
 * ADR 0006 establishes trust-by-default; the runtime overrides this when a
 * Policy.Service is provided.
 *
 * @capability experimental.positronic.schedule.trigger-gate
 * @invoker scheduler
 * @input TriggerKind
 * @output { allowed: boolean, reason?: string }
 */
export function classifyTrigger(
  trigger: TriggerKind,
  decision?: Decision | undefined,
): { allowed: boolean; reason?: string } {
  if (!decision) {
    return { allowed: true, reason: undefined }
  }
  if (decision.action === "deny") {
    return { allowed: false, reason: `policy denied: ${decision.scope}/${decision.trust}` }
  }
  if (trigger === "notify_only") {
    return { allowed: true, reason: undefined }
  }
  return { allowed: decision.action === "allow", reason: undefined }
}

export interface PolicyAuthorizer {
  readonly authorize: (input: AuthorizeInput) => Effect.Effect<Decision, PolicyError>
}

export function gateTrigger(
  policy: PolicyAuthorizer,
  scheduleName: string,
  trigger: TriggerKind,
  sessionID?: string,
  projectPath?: string,
  callID?: string,
): Effect.Effect<{ allowed: boolean; reason?: string }, PolicyError> {
  return Effect.gen(function* () {
    const decision = yield* policy.authorize({
      permission: `schedule.trigger.${trigger}`,
      pattern: scheduleName,
      ...(sessionID ? { sessionID } : {}),
      ...(projectPath ? { projectPath } : {}),
      ...(callID ? { callID } : {}),
    })
    return classifyTrigger(trigger, decision)
  })
}

export * as Policy from "./policy-decision"
