import { expect } from "bun:test"
import { Effect } from "effect"
import { cliIt } from "../lib/cli-process"

cliIt.live("maintenance CLI rejects incomplete mutations before requiring an executor", (fixture) =>
  Effect.gen(function* () {
    const submit = yield* fixture.opencode.spawn(["mcp-docker", "maintenance", "submit"])
    fixture.opencode.expectExit(submit, 1)
    expect(submit.stderr).toContain("submit requires --project, --recipe, --session and --request-id")

    const scan = yield* fixture.opencode.spawn(["mcp-docker", "maintenance", "scan"])
    fixture.opencode.expectExit(scan, 1)
    expect(scan.stderr).toContain("scan requires --project, --recipe, --image-id, --session and --request-id")

  }),
  20_000,
)
