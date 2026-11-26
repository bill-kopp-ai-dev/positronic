import { Effect } from "effect"
import type { DatabaseMigration } from "../migration"

export default {
  id: "20261126193445_session_delegation",
  up(tx) {
    return Effect.gen(function* () {
      yield* tx.run(`
        CREATE TABLE \`session_delegation\` (
          \`id\` text PRIMARY KEY,
          \`origin\` text NOT NULL,
          \`parent_session_id\` text NOT NULL,
          \`assistant_message_id\` text,
          \`tool_call_id\` text,
          \`schedule_id\` text,
          \`run_id\` text,
          \`child_session_id\` text NOT NULL,
          \`message_id\` text NOT NULL,
          \`project_id\` text NOT NULL,
          \`directory\` text NOT NULL,
          \`workspace_id\` text,
          \`placement_kind\` text,
          \`placement_key\` text,
          \`placement_revision\` integer NOT NULL,
          \`agent\` text,
          \`model\` text,
          \`mode\` text NOT NULL,
          \`deadline\` integer NOT NULL,
          \`payload_hash\` text NOT NULL,
          \`state\` text NOT NULL,
          \`outcome\` text,
          \`result_id\` text,
          \`cancel_requested_at\` integer,
          \`finished_at\` integer,
          \`delivered_at\` integer,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `)
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_delegation_child_idx\` ON \`session_delegation\` (\`child_session_id\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_delegation_message_idx\` ON \`session_delegation\` (\`message_id\`);`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_delegation_tool_idx\` ON \`session_delegation\` (\`parent_session_id\`,\`assistant_message_id\`,\`tool_call_id\`) WHERE "session_delegation"."origin" = 'tool';`,
      )
      yield* tx.run(
        `CREATE UNIQUE INDEX \`session_delegation_schedule_idx\` ON \`session_delegation\` (\`schedule_id\`,\`run_id\`) WHERE "session_delegation"."origin" = 'schedule';`,
      )
      yield* tx.run(`CREATE INDEX \`session_delegation_parent_idx\` ON \`session_delegation\` (\`parent_session_id\`);`)
    })
  },
} satisfies DatabaseMigration.Migration
