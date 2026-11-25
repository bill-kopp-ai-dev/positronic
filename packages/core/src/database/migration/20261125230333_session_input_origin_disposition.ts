import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261125230333_session_input_origin_disposition",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`session_placement_receipt\` (
          \`session_id\` text NOT NULL,
          \`request_id\` text NOT NULL,
          \`selection\` text NOT NULL,
          \`project_key\` text,
          \`revision\` integer NOT NULL,
          \`time_created\` integer NOT NULL,
          CONSTRAINT \`session_placement_receipt_pk\` PRIMARY KEY(\`session_id\`, \`request_id\`),
          CONSTRAINT \`fk_session_placement_receipt_session_id_session_id_fk\` FOREIGN KEY (\`session_id\`) REFERENCES \`session\`(\`id\`) ON DELETE CASCADE
        );
      `)
      yield* tx.run(`ALTER TABLE \`session_input\` ADD \`origin\` text;`)
      yield* tx.run(`ALTER TABLE \`session_input\` ADD \`disposition\` text;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`placement_kind\` text;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`placement_key\` text;`)
      yield* tx.run(`ALTER TABLE \`session\` ADD \`placement_revision\` integer DEFAULT 0 NOT NULL;`)
    })
  },
} satisfies DatabaseMigration.Migration
