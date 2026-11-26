# ADR 0020 — Schedule run authorization

- **Status:** Accepted
- **Date:** 2026-10-04
- **Phase:** F1 follow-up
- **Deciders:** operador + agente
- **Companions:** ADR 0006 (permissive default), ADR 0010 (schedules), ADR 0011 (policy hierarchy)

## Context

Schedules can wake a session while no operator is present. The trigger gate
currently treats a policy `ask` as a terminal `skipped` run. Allowing only the
schedule trigger is also insufficient for scheduled prompts that need external
tools: the individual tool checks still need explicit authorization. Storing
those grants as project or generic session rules would widen their scope and
could authorize unrelated manual work in the same session.

## Decision

- A schedule may carry an explicit list of grants, each expressed as an
  existing exact policy permission and its pattern. Wildcards in permission
  names are rejected. The operator reviews and confirms these grants; prompt
  text is never parsed into executable authorization. A tool whose permission
  request only exposes pattern `*` receives tool-wide authorization for that
  exact tool; the UI explains this and does not imply recipient/argument-level
  filtering that the tool does not provide.
- Approval is bound to a digest of the schedule identity and execution-relevant
  definition: prompt, trigger, session/skill destination, project, timing and
  grants. Any change invalidates the approval and requires explicit approval
  again. A prompt update retains the prior grants and fingerprint as evidence,
  so the definition reports `approval-stale` and remains blocked until explicit
  reapproval. An API/TUI prompt edit that would stale a current approval
  requires explicit invalidation confirmation before saving. The update
  response signals when it invalidates a current approval. Direct Markdown
  edits remain subject to the dispatch-time fingerprint check. Explicit grant
  revocation removes both grants and fingerprint.
  For V2 destinations, a pause persists an invalidation marker that survives
  resume; explicit reapproval is required before unattended dispatch can use
  the grants again. This does not alter legacy v1 fingerprint calculation.
  Legacy definitions without grants remain unapproved.
- Desativação não equivale a retry: depois de pausar uma definição V2, a
  runtime deve localizar entradas abertas pela identidade original e usar a
  operação de cancelamento V2 suportada. O cancelamento fecha o recibo e o run
  de forma atômica; não reutiliza o retry legado, não apaga histórico e não
  concede autoridade à versão anterior para promover um contrato que ela não
  reconhece.
- A CLI authorization state describes the Markdown definition read at that
  moment. The dispatcher reads the definition again at execution time; a
  `current` state reported earlier does not guarantee a future run. The CLI
  distinguishes `current`, `approval-stale` (grants with a missing or mismatched
  fingerprint) and `grants-absent`.
- At dispatch, a validated approval provides temporary inherited `allow`
  rules for that run only. It may authorize the matching schedule trigger and
  matching tool checks. It is carried in Effect execution context and is not
  written to project policy or generic session approvals.
- The existing resolver remains authoritative: explicit `deny` wins over
  every `allow`, including run grants. Operator-only capabilities and
  capability-specific gates remain outside schedule grants.
- Schedule grant validation rejects known operator-only permissions (`docker.run`,
  `service.*`, `system.shutdown`, `goal.edit`, MCP configuration and skill
  management namespaces). Independent MCP/catalog gates still validate each
  invocation.
- A trigger decision `ask` or missing/invalid approval is persisted as
  `blocked`; an explicit `deny` is terminal and recorded as `skipped` with a
  denial detail. Blocked runs require an explicit operator retry after
  policy/approval changes. Retry keeps the same run ID and does not claim a
  new occurrence.
- The dispatcher must not automatically replay a run after an ambiguous
  external effect. Only a known pre-dispatch policy block is retryable.
- A recovery de uma versão anterior deve ser ensaiada em cópia dos dois
  domínios de estado. Falha de leitura do schema V2 interrompe o dispatcher;
  restauração conjunta exige registrar a janela entre o backup coerente e a
  recuperação, além dos IDs de schedule/run afetados.
- Schedule history records state transitions and the retry attempt count.
  Policy audit continues to record permission decisions; audit metadata must
  not include prompt bodies, tool payloads, email content or secrets.
- Trigger rejections retain their existing detail and record a reason code:
  `grants-absent`, `approval-stale`, `policy-ask`, or `policy-deny`. Explicit
  policy denial is terminal `skipped`; an `ask` is `blocked`. Older history
  entries may have no reason code.

## Consequences

- Schedules without explicit grants continue through normal policy and may
  block when the policy asks for an operator.
- Consent is narrow to the schedule revision and current run. Editing the
  prompt, project, destination, timing or grants requires renewed review.
- `succeeded` still means the session turn finished without an assistant
  runtime error; it does not prove the semantic success of every requested
  external action.
- Run history and operator interfaces must expose `blocked`, denial detail,
  retry count and explicit retry.
- `schedule audit` reports the definition's last recorded modification time
  when an approval is stale. This is not an approval timestamp; the system does
  not persist approval history, and manually removing both grants and fingerprint
  cannot be distinguished from a definition that was never approved.
- For a blocked run with absent or stale approval, the operator can inspect
  `positronic schedule audit <name>`, reauthorize the current definition with
  `positronic schedule authorize <name> --grant permission=pattern
  --approve-automation`, then use `positronic schedule retry <run-id>`. The
  audit compares the current Markdown definition with the SQLite index without
  reindexing the schedule; it does not predict policy decisions or future file edits.
- Finalize the prompt before approving unattended grants. Reconfirming an edit
  acknowledges that existing approval will become stale; it does not approve
  the new prompt. Reauthorization still requires the operator to review the
  current definition and grants.
- The first implementation targets the existing `wake_session` runtime;
  future trigger adapters must preserve the same run authorization boundary.

## Alternatives considered

- Raising project trust to `full`: rejected because it authorizes unrelated
  project actions.
- Persisting schedule grants as project policy rules: rejected because they
  outlive or exceed the schedule/run and affect manual sessions.
- Adding grants to generic session rules: rejected because the session can
  contain manual work and session permissions have broader lifetime.
- Inferring grants from natural-language prompts: rejected because an LLM
  interpretation is not operator consent.
- Automatically retrying failed/ambiguous runs: rejected because an external
  side effect may already have occurred.

## References

- [Schedule preapproval plan](../plans/closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md)
- [ADR 0010 — Schedules](./0010-schedules.md)
- [ADR 0011 — Policy Hierarchy](./0011-policy-hierarchy.md)
