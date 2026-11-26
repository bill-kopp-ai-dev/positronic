import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261126201546_session_delegation_result",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`ALTER TABLE \`session_delegation\` ADD \`result_reason\` text;`)
      yield* tx.run(`ALTER TABLE \`session_delegation\` ADD \`result_output\` text;`)
      yield* tx.run(`ALTER TABLE \`session_delegation\` ADD \`result_message_id\` text;`)
    })
  },
} satisfies DatabaseMigration.Migration
