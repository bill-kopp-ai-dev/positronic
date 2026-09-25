import { Effect, Schema } from "effect"
import { Goal } from "@positronic/goal"
import { Tool } from "./tool"

export const Parameters = Schema.Struct({
  evidence: Goal.Schema.GoalEvidence.annotate({
    description:
      'Structured evidence. Example: {"summary":"Updated the SDK and verified the build.","criteria":[{"criterion":"SDK updated","evidence":"package.json specifies version 2.0.4"}],"checks":[{"name":"unit tests","status":"passed"}],"changedFiles":["package.json"]}. The checks array is a required top-level field of evidence.',
  }),
})

export const GoalCompleteTool = Tool.define(
  "goal_complete",
  Effect.gen(function* () {
    const goal = yield* Goal.Service
    return {
      description:
        "Complete the active goal of this session after verifying its objective. Provide concrete evidence for every criterion. This tool changes only the current session goal.",
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        goal.complete(ctx.sessionID, params.evidence).pipe(
          Effect.map((result) => ({
            title: "Goal completed",
            output: `Completed the goal for session ${ctx.sessionID}. The evidence is saved in the goal record.`,
            metadata: { status: result.status },
          })),
          Effect.catch((error) =>
            Effect.succeed({
              title: "Goal not completed",
              output: `Goal completion failed: ${error.message ?? error.reason}`,
              metadata: { status: "error" },
            }),
          ),
        ),
    }
  }),
)
