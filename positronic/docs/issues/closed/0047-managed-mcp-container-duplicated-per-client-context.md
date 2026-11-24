# Issue 0047 — Container de servidor MCP gerenciado é duplicado por contexto de cliente

| Campo | Valor |
| --- | --- |
| Status | Encerrada — o checkout de 2026-11-23 reaproveita uma execução global por `(home, servidor)` com holders, e a release instalada foi conferida |
| Prioridade | Média — desperdício de recursos e confusão operacional, sem perda de correção nem de isolamento efetivo |
| Severidade | Média — dois containers idênticos por servidor MCP ativo, um por diretório de cliente |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-23 |
| Componentes | `packages/positronic-mcp-docker` (execução, executor, config), `packages/opencode` (`InstanceState.directory`, `MCP.refreshManaged`, destino de projeto da sessão) |
| Relações | [Issue 0045](./0045-session-list-stays-on-global-instance.md) — mesma raiz: o destino de projeto da sessão altera o diretório da instância; [Plano 12](../../plans/closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md) |

## Relato

Em 2026-11-23 Bill observation no `docker ps` que o servidor MCP `percival-osm`
(`positronic-mcp-osm`) rodava em dois containers ao mesmo tempo. A captura
`/home/bill/Pictures/Screenshots/docker2.png` mostra oito containers gerenciados:
`positronic-mcp-osm-e382192400b0`, `positronic-mcp-agentmail-67d5657176de`,
`positronic-mcp-weather-c8613b1ced79` e `positronic-mcp-deep-research-f6614808de09`
além de `positronic-mcp-osm-1e6e086d73d4`, `positronic-mcp-agentmail-bdca08031e25`,
`positronic-mcp-weather-5052302f6e76` e `positronic-mcp-deep-research-b2b3658ef969`.

Esperado: um container por servidor MCP gerenciado ativo. Observado: dois
containers por servidor, com o mesmo nome lógico e imagem idêntica.

## Ambiente observado

Consulta somente leitura em 2026-11-23. Nenhum serviço, banco, sessão, registry ou
container foi alterado para este registro.

- HOME `/home/bill/.positronic`. Servidor `opencode serve` em `127.0.0.1:4096`
  (pid 1043), executor (pid 2756).
- Cliente de controle: `opencode attach https://127.0.0.1:4096 --dir /home/bill/.positronic`
  (pid 198456, pts/2).
- Registry `~/.positronic/mcp/registry.json`: `osm`, `agentmail`, `weather`,
  `deep-research`, `notes` e `khan-calendar` — todos com `scope: "global"` e
  `allowedProjects: []`.
- Estado da Home `~/.positronic/state.json`: `activeProjectPath =
  /home/bill/Projects/percival-osm`.

## Evidência

### Dois contextos, um por diretório de cliente

Os containers carregam o label `io.positronic.context`, que é a identidade do
diretório do cliente (`sha256` do caminho resolvido):

| Contexto | `io.positronic.context` | Containers | Diretório |
| --- | --- | --- | --- |
| Home | `5c9e98ce905e…` | 4 | `/home/bill/.positronic` |
| Projeto | `83aa9274d486…` | 4 | `/home/bill/Projects/percival-osm` |

Os quatro servidores do contexto Home estão no ar desde 07:23–08:36Z; os quatro do
contexto de projeto nasceram às 09:39:26–09:39:33Z e seguiam ativos na inspeção.

### O caminho que produz o segundo conjunto

1. `packages/opencode/src/positronic/project-context.ts:21-33` — quando a sessão
   tem destino `selection: "project"`, o efeito roda com
   `directory: placement.location.directory`, sobrescrevendo o diretório da instância.
2. `packages/opencode/src/mcp/index.ts:390-397` e
   `packages/opencode/src/mcp/managed-stdio.ts:91` — o comando MCP gerenciado é
   executado com `cwd = InstanceState.directory`.
3. `packages/positronic-mcp-docker/src/execution.ts:153` — o registro da execução
   grava `context: homeIdentity(contextDirectory ?? process.cwd())`, e
   `execution.ts:177` grava o label correspondente.
4. `packages/positronic-mcp-docker/src/executor.ts:295-307` — cada acquire cria uma
   execução nova (`execution.ts:124`, `crypto.randomUUID()`), sem reaproveitar a
   execução equivalente de outro contexto.

O destino de projeto da sessão está persistido: a nota de journal
`~/.positronic/journals/g6qSdNSGdM9nMKCgU-AIAueinwEtNgyJIDEj880Umwg/notes/20261123-114435-session-project-selection-confirmed-58b1eb79-428.md`
registra `sessionID: ses_6e8672a29ddb4e4e9ee81a688a8f8da5`, `selection: "project"`,
`projectKey: g6qSdNSGdM9nMKCgU-AIAueinwEtNgyJIDEj880Umwg`, revisão 1.

O log de auditoria `~/.positronic/logs/audit.jsonl` mostra, no mesmo instante, a
aquisição dos quatro servidores no contexto do projeto:

```
12:39:26.312Z lifecycle id=agentmail     result=started project=/home/bill/Projects/percival-osm stage=acquire
12:39:26.313Z lifecycle id=osm           result=started project=/home/bill/Projects/percival-osm stage=acquire
12:39:26.313Z lifecycle id=weather       result=started project=/home/bill/Projects/percival-osm stage=acquire
12:39:26.313Z lifecycle id=deep-research result=started project=/home/bill/Projects/percival-osm stage=acquire
```

Runs resultantes: `e3821924-00b0-44dc-8580-4e706dd52791` (osm),
`c8613b1c-ed79-47e1-a37e-aad3db81d113` (weather),
`67d56571-76de-4d7f-b6ea-4ed71f8f6cd5` (agentmail),
`f6614808-de09-43ef-bf7a-672b2bf4ace3` (deep-research).

### Descartar a instância não resolve

Às 09:39 local, antes da segunda aquisição, o conjunto do projeto havia sido
descartado pela rota suportada (`POST /instance/dispose?directory=…`). O descarte
removeu containers e registros de execução, mas não o destino de projeto da sessão.
Na atividade seguinte da mesma sessão — a rodada de `positronic mcp vcs
status|preflight|publish` sobre todos os projetos, iniciada às 12:39:24Z — o
gerenciador recriou a instância do diretório do projeto e adquiriu de novo os
quatro servidores. O conjunto do projeto permaneceu em uso: há tentativas de
resolução de `khan-calendar` e `notes` às 12:44:49Z, ainda no mesmo contexto.

### A duplicação não agrega isolamento

Para servidores de `scope: "global"`, a configuração resolvida não depende do
diretório:

- `packages/positronic-mcp-docker/src/managed.ts:706-732` (`effective`) resolve
  `config(server.id, server.scope === "local" ? root : undefined)` e monta o
  comando `docker run` a partir dessa config;
- `packages/opencode/src/mcp/index.ts:983` faz o mesmo do lado do cliente.

Como os seis servidores registrados têm `scope: "global"`, o `docker run` — imagem,
env, mounts, tools — é idêntico nos dois contextos. Entre os containers
`positronic-mcp-osm-1e6e086d73d4` e `positronic-mcp-osm-e382192400b0` só difere o
label `io.positronic.context` e o identificador do run. O isolamento por diretório
só tem efeito para servidores de `scope: "local"`, onde a config é resolvida por
diretório (`managed.ts:718`).

A skill `positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md:162`
orienta a contar "every active container instance", o que é coerente com o
comportamento atual, mas não distingue a duplicação idêntica da multiplicidade
legítima.

## Sugestões

1. **Reaproveitar a execução por servidor, não por contexto, para `scope: "global"`.**
   Em `packages/positronic-mcp-docker/src/executor.ts:295-307`, quando o servidor
   efetivo é global, procurar uma execução viva para `(home, server)` e conectá-la
   em vez de criar um run novo. Para `scope: "local"`, manter a execução por
   contexto, porque nesse caso a config depende do diretório
   (`managed.ts:718`) e o isolamento é o objetivo declarado.
2. **Tratar a posse como contagem de holders.** Hoje a execução tem um único dono
   (`owner.json` com `state: "acquired"`, lease `flock`, `nonce`,
   `execution.ts:143-215`), e o cleanup remove o container na morte do dono
   (`execution.ts:271-314`). Com vários clientes no mesmo container, o fechamento de
   um não pode derrubar o container dos demais: a execução precisa registrar os
   holders e só ser encerrada quando o último fechar. As verificações de identidade
   (`execution.ts:356-361`) precisam validar o conjunto de holders, não um dono só.
3. **Registrar a origem do compartilhamento.** O label `io.positronic.context` passa
   a descrever o primeiro contexto ou a lista de contextos que compartilham a
   execução, para que a auditoria continue explicando por que um container atende a
   mais de um diretório.
4. **Alternativa mais simples, se a contagem de holders for custosa:** manter o
   contexto técnico sempre no HOME e usar o diretório do cliente apenas para
   resolver a config local. O efeito prático é o mesmo para servidores globais.
5. **Ajustar a orientação da skill** `mcp-docker-workflow` para distinguir
   multiplicidade legítima (vários clientes, mesmo container, `scope: "local"`) de
   duplicação idêntica (vários containers para o mesmo servidor global).
6. **Mitigações operacionais hoje, e por que elas não são definitivas.** Mover a
   sessão do agente para o destino global (`/project-close`) ou reconectar o cliente
   com `--dir /home/bill/Projects/percival-osm` faz os dois contextos coincidirem e
   deixa um container por servidor. Ambas se desfazem na próxima troca de destino de
   projeto da sessão, que é o fluxo normal de trabalho no repositório — a sessão
   volta a rodar no diretório do projeto e o segundo conjunto nasce.

## Critérios de resolução

- [x] Com dois clientes em diretórios diferentes (Home e um projeto), um servidor de
      `scope: "global"` tem exatamente um container rodando, com imagem, env, mounts
      e tools iguais aos resolvidos para cada diretório. Release instalada,
      2026-11-23: Home e `/home/bill/Projects/percival-osm` compartilham os quatro
      servidores ready, dois holders e dois contextos por execução.
- [x] Um servidor de `scope: "local"` mantém uma execução por diretório, com a
      config do diretório correspondente. Checkout e fixture executor, 2026-11-23/24.
- [x] Fechar um dos clientes não remove o container compartilhado; o container é
      removido quando o último holder fecha, e o cleanup continua verificando
      identidade, Engine e labels antes de remover. Checkout e fixture executor, 2026-11-23/24.
- [x] A auditoria e os registros de execução distinguem "vários clientes no mesmo container" de
      "vários containers para o mesmo servidor". Checkout, contexto compartilhado em registro/auditoria, 2026-11-23.
- [x] Testes cobrem: acquire de dois clientes em diretórios distintos com o mesmo
      servidor global; close de um cliente mantendo o container; close do último
      removendo container e registro; e o caso local permanecendo separado.
- [x] A skill `mcp-docker-workflow` é atualizada para descrever a regra de contagem
      vigente.

## Registro

O Plano 12, etapa 3, implementou a contagem de holders no lease existente
(2026-11-23). O `flock` segue com um dono. Servidor global compartilha a
execução; servidor local continua separado. A etapa 4 cobriu esse
comportamento em `execution.test.ts` com um Docker falso e atualizou a frase
de contagem no template da skill. A etapa 5 repetiu o acquire global
compartilhado, o holder que permanece, a remoção pelo último holder e o par
local numa fixture com imagem descartável e label próprio; os containers que
já servem a máquina não foram removidos. O descarte do
conjunto duplicado feito antes da abertura desta issue ocorreu em contexto
distinto (correção da issue do servidor MCP `percival-osm`) e não altera o
diagnóstico acima.

Rechecagem de 2026-11-24: `bun test test/execution.test.ts
test/plan12-qualification.test.ts` (11 pass) e `bun typecheck` passaram em
`packages/positronic-mcp-docker`. O teste de fixture usa Engine descartável e
remove somente recursos da própria corrida.

## Encerramento — 2026-11-24

Os critérios de dois clientes foram conferidos na release instalada
`0.1.0-native.2740b3136177.aa9cb39e1b95`. Os quatro servidores `scope:
"global"` do registry (`osm`, `agentmail`, `deep-research`, `weather`) rodam em
um container cada, e o registro de execução de cada um traz o mesmo conjunto de
holders e contextos. Nenhum container duplicado do mesmo servidor global
permanece na máquina.

O contrato publicado mudou: a execução deixa de ter um dono por conexão
concorrente e passa a ter um dono do lease com holders. O registro está no
[adendo da ADR 0046](../../decisions/0046-mcp-execution-ownership.md).

