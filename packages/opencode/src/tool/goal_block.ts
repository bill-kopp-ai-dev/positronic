import { Effect, Schema } from "effect"
import { Goal } from "@positronic/goal"
import { Tool } from "./tool"

export const Parameters = Schema.Struct({
  reason: Schema.String.check(Schema.isMinLength(1)).annotate({
    description: "The concrete external blocker that prevents further work on the active goal.",
  }),
})

export const GoalBlockTool = Tool.define(
  "goal_block",
  Effect.gen(function* () {
    const goal = yield* Goal.Service
    return {
      description:
        "Mark this session's active goal blocked by a concrete external dependency. Use only when work cannot continue without outside input or a changed external state.",
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        goal.block(ctx.sessionID, params.reason).pipe(
          Effect.map((result) => ({
            title: "Goal blocked",
            output: `Blocked the goal for session ${ctx.sessionID}: ${result.reason}`,
            metadata: { status: result.status },
          })),
          Effect.catch((error) =>
            Effect.succeed({
              title: "Goal not blocked",
              output: `Goal block failed: ${error.message ?? error.reason}`,
              metadata: { status: "error" },
            }),
          ),
        ),
    }
  }),
)
