# Agent tools

These pages describe named tools in the checkout. The runner, model, configured integrations and effective permissions determine which tools are actually offered. Use the runtime discovery interface where available. Names supplied by plugins and MCP servers are dynamic and cannot be enumerated here.

- [`read`](../projects/tools/read.md) — Read a file, including supported images, using a path and optional pagination.
- [`write`](../projects/tools/write.md) — Write file content at a path; it can replace existing content.
- [`edit`](../projects/tools/edit.md) — Replace text in an existing file using the supplied old and new text.
- [`apply_patch`](../projects/tools/apply_patch.md) — Apply structured file additions, edits and deletions.
- [`glob`](../projects/tools/glob.md) — Find paths matching a glob pattern under a directory.
- [`grep`](../projects/tools/grep.md) — Search file contents by pattern under a directory.
- [`bash`](../agent/tools/bash.md) — Execute a shell command in the active Location or an authorized working directory.
- [`shell_job`](../agent/tools/shell_job.md) — Read the status and output of a background shell job by its ID.
- [`shell_job_cancel`](../agent/tools/shell_job_cancel.md) — Request cancellation of a background shell job by its ID.
- [`task`](../agent/tools/task.md) — Delegate a prompt to an eligible subagent in the session Location.
- [`task_wait`](../agent/tools/task_wait.md) — Observe an existing child delegation by its identifier.
- [`question`](../agent/tools/question.md) — Request a structured answer from the user.
- [`todowrite`](../agent/tools/todowrite.md) — Replace the session task list with the supplied items and statuses.
- [`skill`](../skills/tools/skill.md) — Load the instructions of an available installed skill by name.
- [`webfetch`](../agent/tools/webfetch.md) — Fetch a URL and return the requested text, Markdown or HTML representation.
- [`websearch`](../agent/tools/websearch.md) — Search the web for a query using the configured search backend.
- [`memory_retrieve`](../memory/tools/memory_retrieve.md) — Read a global memory node by ID or search a bounded page using a filter.
- [`memory_upsert`](../memory/tools/memory_upsert.md) — Create or update global memory evidence using its key and origin scope.
- [`memory_traverse`](../memory/tools/memory_traverse.md) — Inspect bounded graph relations from a global memory node.
- [`journal_read`](../memory/tools/journal_read.md) — List, search, index or read a Journal note for an authorized target.
- [`journal_request`](../memory/tools/journal_request.md) — Obtain a signed request ID for a Journal append or update.
- [`journal_append`](../memory/tools/journal_append.md) — Append a note using a signed request ID and ifAbsent.
- [`journal_update`](../memory/tools/journal_update.md) — Update a note using its signed request ID and exact document revision.
- [`journal_operation`](../memory/tools/journal_operation.md) — Inspect a prior Journal write using its original request ID.
- [`goal_complete`](../automation/tools/goal_complete.md) — Mark the active session goal complete.
- [`goal_block`](../automation/tools/goal_block.md) — Mark the active session goal blocked.
- [`heartbeat_inspect`](../automation/tools/heartbeat_inspect.md) — Inspect the configured global heartbeat.
- [`runtime_capabilities`](../runtime/tools/runtime_capabilities.md) — Discover host executor targets, applicable grants and recoverable request IDs.
- [`vcs_status`](../runtime/vcs/tools/vcs_status.md) — Observe an existing remote branch OID for a project and repository.
- [`vcs_preflight`](../runtime/vcs/tools/vcs_preflight.md) — Inspect host check requirements for a specific immutable target commit and branch.
- [`vcs_publish`](../runtime/vcs/tools/vcs_publish.md) — Publish an immutable commit to an existing granted branch.
- [`vcs_operation`](../runtime/vcs/tools/vcs_operation.md) — Inspect or reconcile an earlier VCS request using its requestId.
- [`image_scan`](../runtime/images/tools/image_scan.md) — Scan an existing immutable image ID for a registered project and recipe.
- [`image_job`](../runtime/images/tools/image_job.md) — Inspect or cancel an image maintenance job by requestId.
- [`image_authorize`](../runtime/images/tools/image_authorize.md) — Authorize the eligible derived digest of a completed managed build and scan.
- [`runtime_policy_get`](../runtime/policy/tools/runtime_policy_get.md) — Read effective host executor policy and revision for a selected scope.
- [`runtime_policy_update`](../runtime/policy/tools/runtime_policy_update.md) — Submit an explicitly requested typed host policy change.
- [`runtime_policy_operation`](../runtime/policy/tools/runtime_policy_operation.md) — Inspect the result of an earlier policy update by requestId.
- [`deployment_submit`](../runtime/deployment/tools/deployment_submit.md) — Submit an authorized deployment update with target, candidate and previous release.
- [`deployment_status`](../runtime/deployment/tools/deployment_status.md) — Inspect or reconcile a prior deployment request using requestId and action.

Historical `image_build` and `image_remove` request contracts are retained for compatibility but are not registered as agent tools. Managed equivalents use the maintenance CLI. Legacy-only or experimental tools may differ from the V2 set; see the [inventory](../../inventory.md).

## Conditional legacy and internal tools

- [`lsp`](../agent/tools/lsp.md) — Query supported language-server information for a source location. This is a legacy experimental tool; the LSP feature flag, a configured language server and applicable permissions are required. V2 registration is not established.
- [`plan_exit`](../agent/tools/plan_exit.md) — Exit legacy experimental plan mode. This tool is conditional on plan mode and the CLI client; availability in V2 is not established.
- [`execute`](../agent/tools/execute.md) — Run a code-mode request against the eligible tool catalog. This is an experimental legacy surface requiring the code-mode flag, eligible underlying tools and their permissions; V2 registration is not established.
- [`invalid`](../agent/tools/invalid.md) — Internal fallback for an invalid tool call. It reports the invalid invocation and is not a user-invocable capability or a substitute for a registered tool.
