import { Context } from "effect"
import type { Effect } from "effect"
import type { Schedule } from "@positronic/schedule"

export interface ScheduleAuthorizationContext {
  readonly scheduleID: string
  readonly runID: string
  readonly projectPath?: string
  readonly grants: readonly Schedule.Schema.AuthorizationGrant[]
  readonly validate?: () => Effect.Effect<boolean>
  readonly state: {
    hadAuthorizedTool: boolean
    blocked?: { action: "ask" | "deny"; permission: string }
  }
}

export class ScheduleAuthorization extends Context.Service<ScheduleAuthorization, ScheduleAuthorizationContext>()(
  "@opencode/ScheduleAuthorization",
) {}
