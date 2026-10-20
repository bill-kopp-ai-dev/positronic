# ADR 0042 — MCP e descoberta de skills

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Broker local e raízes canônicas/legadas de skills precisam participar do runtime e ACP.

## Decision

Preservar broker e discovery; legado somente leitura; contratos de plugin permanecem públicos.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `mcp-skills`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/opencode/test/cli/acp/skills.test.ts`
- `packages/opencode/test/mcp/catalog.test.ts`
- `packages/positronic-skill-workshop/test/protect.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Substituir glue por hooks públicos equivalentes sem recriar registries paralelos.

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

O cliente MCP conectado, a lista de tools carregada e a geração efetiva são
expostos como observação da instância. Leituras administrativas não iniciam
conexões. Apply de escopo retorna o commit e a reconciliação runtime em campos
separados; reconexão explícita reutiliza o semáforo por instância. O estado de
setup do perfil não prova disponibilidade do cliente.
