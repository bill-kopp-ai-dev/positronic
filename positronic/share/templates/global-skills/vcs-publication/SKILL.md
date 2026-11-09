---
name: vcs-publication
description: Discover allowed remote Git publication, publish an existing commit to GitHub through the host executor, and recover or reconcile interrupted publication.
---

# Host-mediated Git publication

Use `runtime_capabilities` to discover the exact granted project, repository
and existing `refs/heads/...` refs, availability and current permissions. If
the bounded overview is truncated, query `runtime_capabilities(project=...)`
and advance `offset` by 24 until `truncated` is false. Project enrollment is
the source of default eligibility; the host still reports operation-specific
configuration and effective session permissions.
Publication uses host-held authentication. Missing GitHub SSH keys or SSH/Docker
binaries in the agent container do not establish that the bridge is unavailable.
Do not copy keys, mount Docker sockets, or claim general GitHub API access.

Publish only an existing commit requested by the user. Read the current remote
OID with `vcs_status`; fix complete `expectedRemoteOid` and `targetOid`, then
use `vcs_publish`. Local uncommitted files are excluded. Never reinterpret
`HEAD` on retry. Host checks, mandatory fast-forward and exact remote CAS remain
in force. `dryRun` runs validation without writing or reserving the ref. It has
its own durable receipt, recovered with `vcs_operation(action=status)`; reconciliation
does not apply. Publishing after validation is a distinct intent with a new request
identity. Reusing a dry-run request for publication returns `request-conflict`.

Keep the returned `requestId`. On timeout, cancellation, connection loss or
restart, consult `runtime_capabilities`: handles are recoverable from the
persisted calls even if the first reply was lost. Use `vcs_operation` to query
or reconcile the original request. Reconciliation never republishes and remote
observation alone does not prove authorship. `vcs_publish(retryOf=...)` requires
the identical immutable payload and only queries the previous request.

Never use a fresh call or `newIntent` to retry an uncertain publication.
`job-not-found` immediately after a disconnect does not establish that the
original request cannot still be admitted. Report unresolved outcomes with
their handle. Read an actual receipt/status before claiming success.

Inspect the concrete diagnostic for grant, permission, check, authentication,
transport or concurrent ref changes. Do not reduce these failures to a generic
claim that Docker or SSH is missing. Creating repositories, PRs, branches/tags,
force pushes and credential renewal are outside these tools.

The supported fallback is `positronic mcp vcs`: capabilities, status, publish,
status with `--job`, and `--reconcile`. Keep the same session/request identity
for an exact CLI retry; never bypass hooks or host grants.
