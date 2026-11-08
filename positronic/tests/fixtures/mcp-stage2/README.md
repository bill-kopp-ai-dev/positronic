# Stage-2 MCP qualification fixtures

The canonical results, exact image identities and remaining work are in the
[archived plan, §15](../../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md#15-execu%C3%A7%C3%A3o-local--revis%C3%A3o-610-2026-11-03).

`Dockerfile` creates local derivatives of the existing MCP images, offline.
Before building, inspect the full base image ID and assign a task-specific local
tag for `BASE_IMAGE` (BuildKit treats a bare `sha256:...` FROM as an image name).
Pass the original user through `ORIGINAL_USER`; pass `PROFILE=agentmail` only
for AgentMail. `patch.py` requires MCP Python 1.30.0 and exact single occurrences
of the affected code, and records the before/after file hashes in
`/stage2-patch.json`. Other base OCI labels still describe the parent image;
these derivatives are qualification artifacts, without publication or production
approval.

The MCP repair makes response/cancellation terminal transitions idempotent.
`check.py` tests both orderings and repeated cancellation with real SDK session
streams. AgentMail also disables HTTP retries for `mail_send_email`;
`check_send.py` drives its production function against a local HTTP 503 server
and requires exactly one request. Both checks run with `--network none`.

Run `mcp-profile-qualification.ts` explicitly from `packages/opencode` with the
pinned Bun 1.3.14 and the full candidate image ID. Each invocation owns its HOME,
registry, data and containers. Profiles use synthetic state by default.
`--research-workload=success|cancel|timeout|total-deadline` uses
`research-fixture.ts` and `research-upstream.py` for a disposable HTTP upstream
on the Docker bridge, with no host ports or real provider credentials.

`research-http-probe.mjs <streamable-http|sse> <url>` checks initialize,
discovery and a synthetic missing-research-ID read on an isolated Research
server. It does not exercise long work, cancellation, authentication or the
managed stdio transport. The operator must provide and clean up the disposable
server separately; use a synthetic key and bind any published port to loopback.

AgentMail authentication requires `--agentmail-auth`. The separate
`--send-authorized-email` opt-in is restricted to Bill's recorded recipient,
checks the no-retry repair and creates an exclusive attempt journal before
dispatch. The authorized email for this execution has already been sent. Do
not repeat it in another evidence directory. Authenticated stderr and remote
account content are omitted from persisted evidence. API acceptance does not
establish recipient delivery or qualification of a model-driven Session.
