import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261125230333_session_input_origin_disposition",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`ALTER TABLE \`session_input\` ADD \`origin\` text;`)
      yield* tx.run(`ALTER TABLE \`session_input\` ADD \`disposition\` text;`)
    })
  },
} satisfies DatabaseMigration.Migration
