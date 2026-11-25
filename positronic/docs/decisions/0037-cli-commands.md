# ADR 0037 — Comandos CLI e templates

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) define releases nativas como alvo para o agente. Referências a releases OCI descrevem o processo anterior. As interfaces e contratos tipados permanecem sujeitos à qualificação no nativo.

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Issue 0035: os templates de projetos explicitam que identificadores de
capabilities não provam a disponibilidade de tools; falhas não devem ser
substituídas por contexto de sessão. A integração determinística continua
pendente no [plano 0035](../plans/deprecated/POSITRONIC_ISSUE_0035_PROJECT_SLASH_REGISTRY_PLAN.md).

O registry upstream não oferece composição externa de todos os comandos e templates Positronic.

## Decision

Preservar registries e arquivos próprios; não transformar discovery de skills em slash commands.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `cli-commands`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/opencode/test/cli/positronic-skill-cli.test.ts`
- `packages/opencode/test/skill/command.test.ts`
- `packages/opencode/test/cli/exit-code-preservation.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Mover comandos próprios para plugin ou composição pública quando suportada.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

## Extensão 0031 — CLI VCS, 2026-11-06

O grupo `mcp vcs` e o alias administrativo `mcp-docker vcs` usam a ponte Unix
autenticada da ADR 0054 para capabilities/status, dry-run, publicação tipada
e reconciliação sem replay. O CLI não aceita transporte livre ou force, e não
inicializa uma instância de projeto para essas operações. O catálogo desta
família inclui o roteamento e testes; contrato e evidências ficam no
[plano 0031](../plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md).

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — issue 0015 (2026-10-20)

A [ADR 0046](0046-mcp-execution-ownership.md) define ownership por execução,
cleanup verificado no Engine, descoberta compartilhada com prazo e recuperação
de donos mortos. Comandos desejados continuam estáveis; UUID/CID são adquiridos
no start. Serve usa o FileLock existente para excluir outra autoridade na HOME.
Testes e resultados ficam no relatório da issue 0015.

## Adendo — issue 0017 (2026-10-20)

Comandos CLI que gravam inventário/perfil mantêm semântica de commit de
configuração. A disponibilidade MCP é observada na instância `opencode serve`
e pode ser reconciliada pelo endpoint administrativo autenticado; CLI não
declara que o commit, por si só, conectou o servidor.

## Adendo — Stage-2 (2026-11-02)

A [ADR 0053](./0053-trusted-vps-mcp-policy.md) registra as decisões aprovadas
para VPS dedicada, identidade/lock, hardening e chamadas MCP. A execução, os
checks e os limites de qualificação ficam no plano Stage-2 ativo.


## Extensão 0032 — 2026-11-08

A [ADR 0054](0054-oci-mcp-executor.md#diagnóstico-e-administração-pelo-agente--issue-0032-2026-11-08)
registra as decisões de Bill para diagnóstico seguro, administração de policy
via tools legado/V2, autorização verificável pelo host, CLI equivalente e skill
orientadora. O backend único conserva escopo, CAS, recibos e recuperação;
credencial comum da ponte não concede essa autoridade. Evidências e pendências
operacionais ficam no [plano ativo](../plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md).

## Extensão — validação de manutenção CLI (2026-11-15)

`positronic mcp maintenance` valida os argumentos obrigatórios de `submit`,
`scan` e consulta de job antes de verificar a disponibilidade do executor.
Assim, uso incompleto retorna erro de contrato previsível mesmo quando a ponte
não está configurada; nenhum pedido ou efeito é enviado. A alteração e o teste
de regressão pertencem à família `cli-commands` do catálogo upstream, que deve
ser regenerado e verificado junto com cada release OCI.

## Extensão — interrupção do stream não interativo (2026-11-21)

O `run` não interativo não tenta reabrir silenciosamente `/event` após falha:
um encerramento antes do estado idle é informado como erro, pois a visão pode
estar incompleta. Isso não cancela necessariamente o prompt nem recupera
eventos perdidos. A recuperação por snapshot e seus limites estão na
[fase 12 do plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-12--colocar-limite-nas-filas-de-clientes-lentos).

## Extensão — recuperação do `run` após overflow (2026-11-21)

O `run` não interativo abre uma nova assinatura antes de consultar mensagens,
sessões filhas e status duráveis. Eventos concorrentes ficam pendentes no
iterador e são deduplicados por identidade e conteúdo antes da apresentação.
Há no máximo três recuperações; depois disso o comando falha explicitamente.
O snapshot só reconstrói observação: não reenvia prompt, responde permissão ou
repete qualquer efeito externo.

## Extensão — eventos do worker da TUI embarcada

Quando a TUI embarcada recebe o feed global pelo worker em vez de HTTP,
o runtime web local contabiliza esse consumidor como demanda global de
watchers. A demanda acompanha o runtime do worker, sem abrir um SSE
paralelo. Ver [ADR 0032](0032-context-extension.md).

## Extensão — retenção por resumo no `run` não interativo (2026-11-21)

O `run` não interativo mantém, para cada evento distinto, a identidade usada
na deduplicação. Essa identidade passou a ser um resumo de 64 bits do
conteúdo serializado, e não o payload: o processo do CLI retém o resumo e
descarta o payload, em vez de manter vivas as saídas de tools — inclusive as
maiores — até o fim da execução. O mesmo resumo substitui o payload no
mapa de impressões digitais usado para reconciliar a visão após uma
reconexão, e no identificador do evento de status reconciliado.

A semântica de entrega não muda: a deduplicação continua sendo por
identidade e conteúdo do recurso, e um recurso com o mesmo identificador e
conteúdo alterado continua sendo apresentado de novo. O resumo é um
identificador, não uma autorização: ele não reenvia prompt, não responde
permissão e não repete efeito externo. A regressão está em
`packages/opencode/test/cli/run/event-stream.test.ts`.
