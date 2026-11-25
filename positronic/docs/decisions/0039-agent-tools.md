# ADR 0039 — Tools Positronic

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) define a execução nativa do agente. Os contratos de tools e recibos permanecem, com integração nativa a qualificar. Referências ao agente OCI descrevem a implantação anterior.

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Journal, memória, goals e write guards precisam participar do registry de tools da aplicação.

## Decision

Manter arquivos próprios e pequenos registros/guards upstream com regras de autorização vigentes.

O incremento de 2026-11-06 registra oito tools nativas para descoberta,
publicação Git e jobs de imagens, sem shell genérico nem administração MCP.
As folhas V1/V2 usam sessão e chamada autenticadas e a fachada compartilhada;
a admissão do legado ocorre por `ctx.metadata` antes de despachar efeitos.
Contratos de permissões, recuperação e ponte estão na [ADR 0054](./0054-oci-mcp-executor.md);
as evidências de qualificação e implantação estão no [plano arquivado](../plans/closed/POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md).

Em 2026-11-06, `image_scan` acrescenta scan/SBOM de imagem existente por ID
imutável, sem rebuild. O host exige associação local imagem/projeto ou recibo
de build bem-sucedido; a operação não concede autorização nem promoção. A
extensão está no [plano de grants por projeto](../plans/closed/POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md).

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `agent-tools`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/opencode/test/tool/registry.test.ts`
- `packages/opencode/test/tool/goal-tools.test.ts`
- `packages/opencode/test/tool/code-mode-integration.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Registrar por API pública de tools quando suportar o mesmo contexto e autorização.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — Stage-2 (2026-11-02)

A [ADR 0053](./0053-trusted-vps-mcp-policy.md) registra as decisões aprovadas
para VPS dedicada, identidade/lock, hardening e chamadas MCP. A execução, os
checks e os limites de qualificação ficam no plano Stage-2 ativo.

## Adendo — Saída do shell (2026-11-03)

O shell converte caracteres de controle C0/C1, incluindo ESC e CR, em texto
visível antes de atualizar preview, metadata, buffer completo ou arquivo de
saída truncada. Assim, saída não confiável de processos filhos não é interpretada
como sequência de controle pelo terminal do operador. O teste dedicado fica em
`packages/opencode/test/tool/shell.test.ts`; a alteração é registrada na família
`agent-tools` do catálogo.


## Extensão 0032 — 2026-11-08

As tools `runtime_policy_get`, `runtime_policy_update` e
`runtime_policy_operation` integram os registros legado e V2, usando a mesma
fachada de autorização e o backend host da [ADR 0054](0054-oci-mcp-executor.md).
Chamada durável, recurso explícito, assinatura do payload, revisão e recibo
preservam escopo e recuperação. Nenhuma tool oferece path de policy ou edição
arbitrária. O [plano ativo](../plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md)
concentra resultados e limites de implantação.

## Adendo — P4 / tools Docker diretas (2026-11-10)

Sob a [ADR 0055](./0055-trusted-host-docker-access.md), Docker geral usa a CLI
direta pelo shell. `image_build` e `image_remove` saem dos registros legado e
V2; os schemas permanecem para recuperar chamadas persistidas. `image_scan`,
`image_job` e `image_authorize` continuam onde já eram expostas, e o CLI de
manutenção preserva jobs tipados e recibos. `runtime_capabilities` descreve a
configuração do endpoint sem sondar Engine/plugins por turno. A implementação,
provas e limites de implantação estão no [plano ativo](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md#p4--descoberta-ferramentas-e-redução-da-ponte).
