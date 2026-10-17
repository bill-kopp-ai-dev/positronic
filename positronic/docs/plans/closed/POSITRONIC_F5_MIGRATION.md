# MCP Docker F2.1 → F5 migration guide (preflight)

> Histórico: a direção F5 foi substituída pela [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md). Para a migração vigente, use o [plano MCP](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e `positronic mcp server migrate`.

The F5 migration is not yet executable end to end. Docker MCP v0.43.3 is now
installed and its read-only CLI contract has been checked, but F3 has not
supplied a published catalog OCI reference and content digest. The Gateway
agent gate and automatic activation-driven reconciliation remain pending. Keep the F2.1
registry, activations and broker-owned containers until
an equivalence check and an explicit operator action.

1. Back up `$POSITRONIC_HOME/mcp/registry.json` and every project's
   `.positronic/mcp.json` before editing. Do not remove F2.1 containers.
2. For each active manifest, inspect the pinned image, mounts, network and
   secrets. Image digest alone does not prove catalog equivalence. Mounts,
   network and secrets require manual analysis; manifests with unsupported
   settings cannot be converted automatically.
3. Publish or pull a versioned OCI catalog. Record the catalog content digest,
   inspect each server and verify that its local image digest matches the old
   manifest. Remote servers require a separate policy and are excluded from
   this migration.
4. Create a v2 Positronic profile specification under the appropriate global
   or local `mcp/profiles/<name>.json`. `mcp profile preview <projectPath>`
   composes v2 specifications without changing Docker state. `mcp profile
   validate <projectPath>` checks the installed catalog digest, image and tool
   names without changing Docker state. A v1 activation deliberately fails
   this preview until migration is performed.
5. Run `mcp profile reconcile <projectPath>` after validation. It creates a
   content-addressed Docker profile, disables all tools before enabling the
   declared allowlist, verifies the resulting profile and writes
   `.positronic/mcp/gateway.json`. It is idempotent for the same specification
   and preserves the previous marker on failure. The profile is not injected
   into the agent yet. Compare every enabled tool and run a Gateway dry run
   in an isolated Docker environment.
6. Switch the project's activation to schema v2 only after reconciliation,
   policy opt-in, a passing agent gate and durable audit. Retain backups and
   the original registry for the compatibility release. Roll back by restoring
   the saved activation file and restarting the MCP connection; do not delete
   Docker profiles or containers automatically.

Legacy command mapping is deliberately narrow. `mcp pull <manifest>` pulls a
container image; `mcp catalog pull <oci>` pulls a catalog artifact. Legacy
`activate` cannot be redirected until that manifest has been converted and
verified. Legacy `up`, `down`, `logs` and `containers` apply only to
broker-owned F2.1 containers and have no Gateway aliases.
