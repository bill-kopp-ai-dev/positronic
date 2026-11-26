import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261126195159_session_delegation_authority",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`ALTER TABLE \`session_delegation\` ADD \`authority\` text;`)
    })
  },
} satisfies DatabaseMigration.Migration
