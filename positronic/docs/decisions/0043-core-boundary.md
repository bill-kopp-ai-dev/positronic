# ADR 0043 — Fachada, adapters e locks

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Capabilities importavam internals sem uma fronteira de adaptação. FileLock é uma adição Positronic no core upstream.

## Decision

Criar @positronic/opencode-core com exports explícitos e changelog; runtime/platform reexportam objetos upstream sem wrappers que criem tags ou domínio de lock. Incorporar todos os workspaces e licenças.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `core-boundary`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

O workspace schema recebe a versão local `0.0.0-positronic.f38`, mantendo
`private`, para Bun resolver `workspace:*` no tarball da fachada. Essa versão
não representa uma publicação upstream. LLM e Core conservam `1.18.31`.
Uma única instância Effect permanece fixada no catálogo/lockfile.

## Regression

- `packages/platform/test/file-lock.test.ts`
- `packages/runtime/test/identity.test.ts`
- `packages/opencode-core/test/exports.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Mover implementações próprias para platform/runtime apenas com prova de interoperabilidade; adotar APIs upstream públicas quando estáveis.

## Consequences and alternatives

Nos backports da [ADR 0001](./0001-fork-strategy.md), revise os exports da
fachada e dos adapters quando o delta atingir seus consumidores. Se o
contrato exportado mudar, atualize versão e changelog e valide identidade
Effect, interoperabilidade do lock e consumidores afetados. A revisão de
release do produto continua considerando os patches mantidos por mais de
seis meses. A fronteira preserva a autoridade de `opencode serve`, o
storage, as políticas e os defaults opt-in.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — Saída de Git em capabilities (2026-11-03)

Mensagens de falha vindas de stderr Git em clone/inicialização são convertidas
para texto sem controles C0/C1 antes de entrarem em errors/logs apresentados ao
operador. A decisão não altera o contrato da capability nem o conteúdo de
stdout usado para processar referências; os bytes são rastreados na família
`core-boundary` e no plano Stage-2 A-005.
