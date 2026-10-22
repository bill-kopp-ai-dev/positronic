# ADR 0040 — Capacidades e extensões TUI

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Navegadores, keybinds e editores próprios precisam compor a TUI upstream.

## Decision

Manter plugins próprios e a API pública @opencode-ai/plugin/tui; preservar funcionalidades e proteção de escopo.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `tui-capabilities`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/tui/test/config.test.tsx`
- `packages/tui/test/editor.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Adotar feature plugin paths e keybinds públicos quando disponíveis.

## Consequences and alternatives

Manter agora. Reavaliar a cada bump/release, especialmente patches acima de
seis meses. Não há patch dessa idade neste corte. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)
# Adendo — issue 0017: mounts e diagnóstico

Setup explica que o host e o usuário da imagem precisam acessar os mounts.
Detalhes de runtime mostram a etapa/causa sanitizada e avisos de labels
Percival; containers legados não satisfazem `Ready` nem são adotados.

## Complemento — indicador de projeto (2026-10-22)

A [ADR 0049](./0049-tui-project-indicator.md) compõe os slots existentes com
ordem 50 e estado privado por ativação de PositronicRoutes. Preserva os
footers nativos como fallback. A cobertura adicional da família
`tui-capabilities` exercita concorrência, lifecycle e apresentação de Home/Chat.
