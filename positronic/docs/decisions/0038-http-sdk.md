# ADR 0038 — HTTP V2 e SDK

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Rotas Positronic e suas autorizações precisam ser compostas no servidor e refletidas no SDK.

## Decision

Preservar grupos, handlers, middlewares e fontes geradoras; SDK gerado continua derivado do HttpApi.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `http-sdk`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/opencode/test/server/httpapi-sdk.test.ts`
- `packages/opencode/test/server/httpapi-positronic-goal.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Compor grupos externos por API pública upstream quando disponível, mantendo prefixo e autorização.

## Consequences and alternatives

Manter agora. Reavaliar a cada bump/release, especialmente patches acima de
seis meses. Não há patch dessa idade neste corte. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — issue 0015 (2026-10-20)

A [ADR 0046](0046-mcp-execution-ownership.md) define ownership por execução,
cleanup verificado no Engine, descoberta compartilhada com prazo e recuperação
de donos mortos. Comandos desejados continuam estáveis; UUID/CID são adquiridos
no start. Serve usa o FileLock existente para excluir outra autoridade na HOME.
Testes e resultados ficam no relatório da issue 0015.

## Adendo — issue 0017 (2026-10-20)

O inventário MCP inclui a observação runtime efêmera da instância corrente.
Apply de transição mantém o resultado de configuração mesmo se a reconciliação
falhar e retorna o estado runtime separadamente. A ação autenticada `reconnect`
solicita reconciliação pelo serviço MCP existente. Clientes gerados são
regenerados a partir do contrato HTTP.
# Adendo — issue 0017: diagnóstico sanitizado

O inventário e as respostas de reconciliação MCP incluem `message` opcional
de lifecycle e `warnings` de labels antigas. São mensagens controladas, sem
stderr arbitrário ou credenciais. A consulta confirma container em execução
no Engine; falha de consulta degrada a observação. O SDK é regenerado.

## Adendo — Stage-2 (2026-11-02)

A [ADR 0053](./0053-trusted-vps-mcp-policy.md) registra as decisões aprovadas
para VPS dedicada, identidade/lock, hardening e chamadas MCP. A execução, os
checks e os limites de qualificação ficam no plano Stage-2 ativo.
