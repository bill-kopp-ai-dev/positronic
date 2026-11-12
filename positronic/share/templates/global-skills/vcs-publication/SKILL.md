---
name: vcs-publication
description: Diagnose host Git checks, publish an authorized existing commit, and recover interrupted publication through the host executor.
---

# Host-mediated Git publication

Use `runtime_capabilities` to discover the exact granted project, repository,
existing `refs/heads/...` ref, permissions and recoverable requests. If the
overview is truncated, query the project and advance `offset` by 24 until it
is complete. In a global session specify the project explicitly. If a prior
effect is uncertain, recover its request before considering a new intention.
Host authentication stays on the host; missing SSH or Docker in the agent
container does not establish that the bridge is unavailable.

Inspect local status and the commits included in the requested publication.
Resolve the target to a full immutable OID; do not silently include others'
changes or publish uncommitted files. Observe the ref using `vcs_status` and
fix the full `expectedRemoteOid`. A changed ref requires reviewing the new
state, never silently replacing the expected OID or force pushing.

When requirements are unknown, changed, or checks fail, use
`runtime_policy_get` for the effective profile, origin and safe checks summary,
and `vcs_preflight` with the exact project, repository, ref and both OIDs.
For example, a fixture repository may report both a missing target hook
`.githooks/pre-push` and a missing host dependency `node_modules`. Fix the
observed cause within the authorized scope; an empty directory does not supply
dependencies, and a new hook must use the required toolchain and sandbox.
Preflight examines requirements only: it runs no hook, probes no remote, reserves
no ref and does not guarantee that checks or publication will succeed. The
host revalidates on execution. Reuse valid evidence for unchanged requirements;
preflight is not mandatory before every publication. If unavailable on an old
executor, say what diagnostic is missing and what host action is needed.

Changing checks policy is a persistent administrative decision, separate from
repair and publication. Never select `none` automatically to get past a failure.
Reuse an existing decision by the user; if a profile choice is missing, explain
its scope and consequences and ask once. Use `runtime-policy-management` for an
authorized change. A request to push is not a choice of profile.

Run `vcs_publish` with `dryRun` only to resolve a real uncertainty. A dry-run
executes checks, has its own durable receipt and does not reserve the ref;
publication is a distinct intent with a new request identity. Publish only an
existing commit requested by the user, using the observed OIDs. Consult
`vcs_operation` until terminal or explicitly uncertain. Report the target,
result, any policy change and limits of the evidence. A stale local
`origin/main` after host publication does not invalidate a confirmed remote.

| Result | Next action |
| --- | --- |
| Invalid input | Correct it; do not invent a job when admission failed. |
| `hook-missing` | Inspect the hook in the target commit and its required toolchain. |
| `dependency-unavailable` or `executable-unavailable` | Use the returned requirement and cause; repair the host dependency in scope. |
| Ref conflict | Observe and review the new remote state before another intent. |
| Authentication or transport failure | Report the actual host diagnostic; do not infer missing container SSH keys. |
| Timeout or uncertain result | Recover the original request; never resubmit an uncertain effect. |

For a known terminal failure, retry only after correcting the cause or a new
decision. Keep the returned `requestId`; after a lost response consult
`runtime_capabilities` and `vcs_operation`. Reconciliation observes the remote,
never republishes, and observation alone does not prove authorship.
`job-not-found` immediately after disconnect does not prove admission cannot
still occur. `retryOf` requires the identical payload and only queries the
previous request; a fresh call or `newIntent` is not recovery.

The supported fallback is `positronic mcp vcs` including `preflight`,
`capabilities`, `status`, `publish` and operation status/reconciliation. Keep
the same session/request identity for an exact CLI retry. Do not extract
binaries, search private databases or logs indiscriminately, bypass host grants,
or repeat speculative attempts to compensate for missing product diagnostics.
These tools do not create repositories, PRs, branches or tags, force push, or
renew credentials.
