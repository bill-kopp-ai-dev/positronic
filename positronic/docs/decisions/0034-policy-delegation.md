# ADR 0034 — Autorização e configuração

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Permission.ask e autorização HTTP precisam respeitar política Positronic e grants limitados ao run.

## Decision

Manter a delegação ao Policy, audit append-only e validação de configuração sem ampliar grants.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `policy-delegation`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/opencode/test/server/httpapi-authorization.test.ts`
- `packages/positronic-policy-hierarchy/test/store.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Migrar para Permission.Decider público equivalente, com os mesmos testes de negação e isolamento.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)


## Extensão 0032 — 2026-11-08

A [ADR 0054](0054-oci-mcp-executor.md#diagnóstico-e-administração-pelo-agente--issue-0032-2026-11-08)
registra as decisões de Bill para diagnóstico seguro, administração de policy
via tools legado/V2, autorização verificável pelo host, CLI equivalente e skill
orientadora. O backend único conserva escopo, CAS, recibos e recuperação;
credencial comum da ponte não concede essa autoridade. Evidências e pendências
operacionais ficam no [plano ativo](../plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md).

## Adendo — limites de bytes da saída de tools (2026-11-21)

A configuração `tool_output` passou a ter três limites próprios além de
`max_lines` e `max_bytes`: `max_structured_bytes` (orçamento do campo
estruturado), `max_attachment_bytes` (orçamento de um anexo) e
`max_stored_bytes` (bytes retidos por chamada de tool, que também é o teto de
captura do shell). Os três têm valor padrão no código e são ajustáveis pela
configuração, sem chave de política nova e sem alterar a forma de
autorização: o efeito é apenas sobre quanto conteúdo de tool é materializado e
guardado. Os detalhes e a medição estão no
[plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).
