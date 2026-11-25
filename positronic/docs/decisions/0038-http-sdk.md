# ADR 0038 — HTTP V2 e SDK

> **Adendo E1, em implementação (2026-11-17):** `POST /api/session` expõe a
> verificação opcional `exact` e responde conflito para criação divergente.
> O estado de integração e as verificações constam no Plano 1.
>
> **Adendo E6 (2026-11-19):** as respostas V2 de modelos e providers omitem
> `apiKey` de `api.settings` e `request.body`. A resolução interna mantém a
> chave configurada para autenticar chamadas ao provider.
>
> **Adendo E3 (2026-11-19):** `GET /experimental/positronic/projects/:keyOrName`
> responde `404` para cápsula inexistente, em vez de erro interno. O erro é
> declarado no contrato do endpoint e a apresentação do Navigator distingue
> cápsula inexistente de falha de transporte.
>
> **Adendo E4 (2026-11-19):** o evento durável `session.next.title.updated`
> entra no inventário público de eventos; o SDK legado e o client gerado são
> regenerados a partir do contrato, sem edição manual de gerados.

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
- `packages/opencode/test/server/httpapi-project-slash.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Compor grupos externos por API pública upstream quando disponível, mantendo prefixo e autorização.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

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

## Adendo — contrato HTTP de placement por sessão (2026-11-14)

P1 declara, para implementação em P2, a seguinte superfície autenticada. A
autenticação normal do servidor é necessária, e a mutação exige também
`ServerAuth.LocalOperator`, atribuído pelo transporte local confiável; payload,
header e conteúdo de modelo não podem fornecer esse marcador.

```text
GET  /experimental/positronic/sessions/:sessionID/project
POST /experimental/positronic/sessions/:sessionID/project
GET  /experimental/positronic/sessions/:sessionID/project/requests/:requestID
```

`POST` recebe `{ requestID, expectedRevision, selection }`, onde `selection`
é `{ scope: "project", keyOrName: string }` ou `{ scope: "global" }`.
`keyOrName` é somente uma solicitação de resolução server-side: nunca inclui
`projectID`, diretório, root, worktree ou grant. `requestID` é opaco, não vazio
e estável entre retries; `expectedRevision` é inteiro não negativo. A resposta
de mutação e a consulta de recibo retornam o mesmo `PlacementResult`:

```text
{
  receipt: { requestID, payloadHash, committedAt },
  state: {
    selection: { scope: "global" } |
      { scope: "project", projectKey, projectRoot },
    origin: "session-placement" | "legacy-location",
    revision: number,
    location: { directory, projectID, subpath? },
    availability: "available" | "unavailable",
    availabilityReason?: "project-unavailable" | "registry-unavailable"
  },
  journal:
    { status: "not-configured" } |
    { status: "recorded", noteID } |
    { status: "journal-failure-after-open" }
}
```

O `GET` de estado retorna `state` mesmo quando indisponível e não consulta nem
altera a seleção global do operador. Superfícies que exibem a seleção do
operador (`projects/opened`) ou o destino da Home mantêm schemas distintos;
elas não são campos alternativos de `state`. Após um `POST` confirmado,
`journal.status: "journal-failure-after-open"` é sucesso parcial: seleção, revisão e recibo
continuam confirmados.

Erros de domínio usam resposta sanitizada `{ code }`, sem path bruto ou dados
de capsule, com este mapeamento: `invalid-input` → 400;
`operator-required` → 403; `session-not-found` e `project-not-found` → 404;
`session-busy` e `selection-conflict` → 409; `project-unavailable` → 409;
`registry-unavailable` → 503; `persistence-failure` → 500. Reuso de request
ID com payload diferente e revisão obsoleta são ambos
`selection-conflict`; retry de payload idêntico retorna o recibo antes da
comparação de revisão. As rotas globais atuais de Projects continuam estáveis
e descrevem seleção do operador, nunca uma mutação anônima de sessão.

P2 adicionará schemas Effect e endpoints/handlers juntos, então executará
`bun run generate` em `packages/client` e a regeneração do SDK legado somente
se sua superfície for exposta. Até então este é um contrato de arquitetura,
não uma rota publicada sem handler.

## Adendo — autoridade de placement no attach local (2026-11-14)

A base de assinatura Ed25519 em `packages/opencode/src/server/placement-signature.ts`
é um componente isolado: enquanto não estiver ligada a TLS autenticado,
provisionamento segregado e verificação nas rotas, não concede autoridade ao attach.

Os três endpoints implementados exigem hoje `LocalOperator`, inclusive leitura
e recibo. O attach HTTP operacional não recebe esse contexto. A P7.1 do
[plano de seleção](../plans/closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md#p71--inventário-e-decisão-de-transporte--2026-11-14)
decide acrescentar uma capacidade específica para essas três operações, sem
conceder `LocalOperator` ao HTTP: assinatura pela TUI com chave privada entregue
somente pelo launcher local, verificada pelo servidor com chave pública fixada
na inicialização, sobre TLS com identidade de servidor fixada. A assinatura é
vinculada à instância, método, caminho, corpo, expiração e nonce; concorrência,
replay, rotação, revogação e falhas seguem o plano. Autenticação geral continua
necessária quando configurada; Basic, Bearer, token MCP, localhost e payload
não concedem essa capacidade. Attach remoto permanece sem ela por padrão.

A fronteira depende de isolar a chave da execução normal do agente e do acesso
de plugins não confiáveis; não contém controle do mesmo processo/UID com acesso
ao segredo, host, servidor ou Docker administrativo. A chave identifica o canal,
não uma pessoa. O deployment atual ainda não implementa nem demonstra essa
separação ou TLS; o attach atual continua falhando fechado. Implementação e
testes integrados são P7.2/P7.5, sem presumir que a decisão já foi entregue.

## Adendo — opção de projeção na listagem de sessões (2026-11-20)

`GET /session` aceita o parâmetro opcional `projection`, com os valores `full`
(padrão, resposta legada) e `light` (a projeção leve descrita no
[ADR 0033](0033-session-context.md)). O parâmetro é aditivo e opcional: a
resposta padrão não muda, e quem pede `light` recebe a mesma lista de IDs, na
mesma ordem e com a mesma paginação, sem `summary.diffs` e sem o payload de
`revert`.

O contrato público da rota não muda para quem não pede a projeção: os campos
opcionais `summary.diffs` e `revert` continuam presentes quando existem, e o
caminho de detalhe (`GET /session/:sessionID`) devolve o payload original. A
troca do bootstrap da TUI para a projeção leve pertence à fase 4 do
[plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md); esta fase
entrega o caminho leve exposto, o SDK regenerado pelos scripts oficiais e os
testes do caminho HTTP.

## Adendo — prévia limitada e detalhe por arquivo na rota de diff (2026-11-21)

`FileDiff.Info` ganhou o campo opcional `limited`: ele marca o arquivo cuja
prévia é limitada porque o conteúdo está acima do orçamento de prévia, sem
patch gerado. A rota `GET /session/{sessionID}/diff` ganhou o parâmetro
opcional `file`: sem ele a rota devolve a prévia guardada no resumo da
mensagem; com ele devolve o diff detalhado de um arquivo, lido sob demanda.

O SDK v2 foi regenerado com as duas mudanças. O contrato público anterior
continua válido: o campo é opcional e o parâmetro é opcional.

As fontes incorporadas dessa família são `packages/schema/src/file-diff.ts` e
os artefatos gerados de `packages/sdk/js`.

## Adendo — overflow do SSE por Location (2026-11-21)

A rota legada `/event` limita a fila por assinante e filtra eventos antes de
enfileirar. No adaptador Node, um overflow destrói a resposta HTTP, inclusive
quando a escrita pode estar aguardando o consumidor; no caminho em memória a fila falha.
A rota não fornece cursor de replay. A reconciliação após desconexão ainda
não foi implementada ou qualificada, e o fechamento não garante por si só a
recuperação da visão do consumidor. O `run` não interativo limita sua
assinatura a uma tentativa e informa falha se o stream termina antes do
estado idle, sem retomar silenciosamente uma visão incompleta. Isso não
implementa recuperação, nem altera a política de outros consumidores ou do
SDK. O estado e os limites da evidência estão
na [fase 12 do plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-12--colocar-limite-nas-filas-de-clientes-lentos).

## Extensão — contrato de reconciliação dos consumidores (2026-11-21)

Como `/event` não expõe cursor durável, o consumidor deve abrir a nova
assinatura antes de reconstruir sua visão por snapshot. O snapshot consulta o
estado durável enquanto os eventos posteriores permanecem retidos pela nova
assinatura; a entrega deduplica por identidade e conteúdo do recurso. O
consumidor Slack aplica esse contrato às notificações de tools, e o `run`
aplica-o a mensagens, partes, sessões filhas e status. Clientes externos não
devem habilitar retry automático desacompanhado dessa barreira e devem tratar
o snapshot como observação, nunca como autorização para repetir efeitos.

## Extensão — demanda de watcher por assinaturas

No servidor Positronic, `/event` mantém uma referência ao watcher da Location
roteada enquanto a resposta estiver aberta. `/global/event` e `/api/event`
não filtram por Location: enquanto houver consumidores, mantêm demanda
pelos watchers das Locations montadas. Não há mudança no formato dos eventos
nem nos endpoints. A busca HTTP usa o mesmo mapa do runner, incluindo o
workspace roteado, conforme a [ADR 0032](0032-context-extension.md).

## Extensão — orçamento de bytes no feed global (2026-11-21)

A rota global do servidor V2 (`/api/event`) passou a limitar a fila por
assinante em eventos e em bytes: no máximo 256 eventos e 1 MiB de payload
retidos. O teto de bytes foi aplicado no mesmo contrato do feed de Location
(`/event`), que já o possuía desde a fase 12. O tamanho de cada evento é
medido no payload serializado, e o evento em consumo permanece contado até
o próximo.

O estouro encerra o stream com erro explícito, como antes; a reconciliação
após a desconexão continua sendo responsabilidade do consumidor, que abre
uma nova assinatura e reconstrói a visão por snapshot. Nenhum formato de
evento, rota ou contrato de autorização mudou.

## Extensão — feeds por Location e por consumo (2026-11-21)

O `run` não interativo e o Slack consomem o feed por Location (`/event`),
que é limitado em eventos e em bytes. O aplicativo desktop consome o feed
global do servidor V2 (`/api/event`) no modo V2 e o barramento global
legado (`/global/event`) no modo V1. O barramento legado não tem teto de
eventos nem de bytes; a correção e o contrato de recuperação são registrados
no adendo seguinte.

## Extensão — orçamento e recuperação de `/global/event` (2026-11-22)

Cada assinante de `/global/event` mantém no máximo 256 quadros SSE e 1 MiB
codificado em UTF-8. A conexão inicial, heartbeats e eventos publicados usam
a mesma fila e orçamento; o item em trânsito permanece contado até o próximo
quadro. O overflow limpa a fila, remove o listener e encerra a resposta HTTP,
inclusive no transporte Node, em vez de descartar eventos como sucesso.

Esse feed global não tem cursor durável. O aplicativo desktop V1 identifica
`server.connected` posteriores como reconexões e refaz as consultas
autoritativas de bootstrap, sessões ativas, Home e Locations atualmente
abertas, mesmo durante a guarda curta de inicialização. Não há replay nem
tentativa automática de repetir mutações. Outros consumidores que usem essa
rota devem igualmente reconstruir seu estado por APIs autoritativas após a
reconexão; a rota não oferece recuperação transacional de eventos.

Limites e regressões no checkout estão registrados na
[fase 12 do Plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-12--colocar-limite-nas-filas-de-clientes-lentos).

## Extensão — leitura do consumo de memória do agente (2026-11-22)

O grupo Positronic do `HttpApi` ganhou `GET /experimental/positronic/agent/stats`
(identificador `experimental.positronic.agentStats.snapshot`). A operação é de
leitura, autenticada pela política do grupo, e devolve uma amostra do grupo do
cgroup v2 que contém os processos da própria autoridade: `memory.current`,
`memory.peak`, `memory.stat` (`anon`, `file`, `kernel`),
`memory.swap.current`, `memory.swap.peak`, `memory.events` (`high`, `max`,
`oom`, `oom_kill`) e PSI de memória (`some` e `full` com `avg10`).

O perímetro vem no corpo: `agent-service`, `agent-container` ou
`server-process`. Um grupo só é declarado do agente quando `cgroup.procs`
mostra apenas a árvore de processos da própria autoridade; sem essa prova, a
operação degrada para o RSS do processo do servidor e informa o motivo. O
caminho da unit ou do mount, sozinho, não prova o perímetro. A identidade da
geração é opaca e muda quando o grupo ou o servidor mudam. A operação não
devolve paths, argumentos de processo, sockets ou credenciais, e uma métrica
ausente é omitida, nunca zero. A leitura não escreve no cgroup e não habilita
perfilamento de heap.

O coletor vive em `packages/opencode/src/positronic/agent-stats/`, no dono do
domínio Linux, e é registrado como nó global no grafo do servidor. O SDK
legado foi regenerado e o cenário de cobertura da rota foi adicionado ao
exerciser do `HttpApi`.

A mesma entrega acrescenta três operações de leitura no mesmo grupo:

| Operação | Identificador | Autenticação além do grupo |
|---|---|---|
| `GET /experimental/positronic/mcp/inventory` | `experimental.positronic.agentStats.mcp` | Header `x-positronic-operator` igual ao token do HOME. Token ausente ou diferente responde 401. |
| `GET /experimental/positronic/agent/projects` | `experimental.positronic.agentStats.projects` | Sem `sessionID`, só a autenticação do grupo. Com `sessionID`, a assinatura de placement; sem ela, 403. |
| `POST /experimental/positronic/agent/projects/:projectKey/measure` | `experimental.positronic.agentStats.projects.measure` | Operador local do processo, ou o mesmo token do HOME no header `x-positronic-operator` (401 se o header existe e não confere). Sem esse header, vale a assinatura de placement (403). |

O inventário MCP devolve uma página com chave opaca, rótulo, escopo, rótulo da
Location e estado. Não devolve path absoluto, CID, socket nem credencial. A
memória só entra quando a identidade do container foi revalidada; a ausência
é `unavailable` com motivo, nunca zero. A lista de projetos devolve chave,
rótulo, paginação e, quando o placement autorizado identifica o projeto da
sessão, `effectiveProjectKey`. Não devolve árvore, Git nem path. A medição
devolve `busy` ou `measured` com cobertura `complete`, `partial` ou
`unavailable`, contagens e um motivo sanitizado. Um corpo de erro não é um
inventário vazio. O cliente Effect em `packages/client` não inclui o grupo
Positronic; o contrato tipado dessas rotas é o `HttpApi` do servidor e o SDK
JavaScript legado gerado a partir dele. O cliente não depende de Core nem de
Server em runtime.
