# ADR 0045 — Documentação e assets incorporados

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

O fork também diverge em traduções e assets; omiti-los perderia alterações já entregues.

## Decision

Preservar todos os arquivos e catalogar hashes e patches. Geradores de capabilities precisam resolver os novos paths.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `documentation-assets`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `positronic/tests/fork-patched.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Migrar conteúdo próprio ao doc site de F4 quando apropriado; manter atribuição upstream.

## Consequences and alternatives

Manter agora. Reavaliar a cada bump/release, especialmente patches acima de
seis meses. Não há patch dessa idade neste corte. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — documentação das capacidades da TUI (2026-11-22)

A documentação de usuário das capacidades Positronic da TUI acompanha cada
feature plugin no seu próprio diretório, em `README.md`. O arquivo novo do
painel `/agent-stats` entra na família `documentation-assets` pelo critério
existente de extensão `.md` e é catalogado com o restante da documentação
incorporada.
