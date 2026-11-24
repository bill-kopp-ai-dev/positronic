# Issue 0045 — `/sessions` permanece na instância global depois de abrir o projeto

| Campo | Valor |
| --- | --- |
| Status | Encerrada — conferida na release instalada `0.1.0-native.2740b3136177.aa9cb39e1b95` |
| Prioridade | Alta — o operador não encontra as conversas do projeto que acabou de abrir |
| Severidade | Alta — o histórico recente fica invisível em `/sessions` mesmo com o projeto selecionado |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-23 |
| Componentes | Destino de projeto da TUI, diretório do cliente SDK, `Session.list`, diálogo `/sessions` |
| Relações | [Issue 0038](./0038-projects-navigator-operator-open-misleading-on-fresh-home.md); [Issue 0039](./0039-session-list-v2-history-and-titles.md); [Issue 0040](./0040-new-session-reuses-previous-home-session.md); [Issue 0043](./0043-native-tui-tool-turn-stalls-and-session-list-drops-v2-activity.md); [Plano 11](../../plans/closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md); [Plano 12](../../plans/closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md) |

## Relato

Em 2026-11-23 Bill abriu `/sessions` a partir da Home sem destino e não encontrou
as sessões de 22 de novembro. Depois mudou para o projeto Percival OSM. O
painel e o prompt passaram a mostrar esse projeto, mas `/sessions` continuou
com o heartbeat global, sessões intituladas `ping` e a sessão nova vazia. As
conversas recentes de Percival OSM não apareceram.

Capturas em `/home/bill/Pictures/Screenshots`:

- `screenshot-2026-11-23_08-07-07-foot.png`, Home sem destino
- `screenshot-2026-11-23_08-07-17-foot.png`, `/sessions` nessa Home
- `screenshot-2026-11-23_08-20-34-foot.png`, `/project-open percival-osm`
- `screenshot-2026-11-23_08-20-48-foot.png`, prompt em `/home/bill/Projects/percival-osm`
- `screenshot-2026-11-23_08-20-54-foot.png`, paleta em `/sessions`
- `screenshot-2026-11-23_08-21-09-foot.png`, lista ainda com heartbeat, `ping` e a sessão nova

## Ambiente observado

Consulta somente leitura em 2026-11-23. Nenhum serviço, banco, sessão ou MCP
foi alterado para este registro.

- Release instalada: `0.1.0-native.fc28a14c09b5.2dcf5b2f17ec`, commit
  `fc28a14c09b5fd3f106cd2287ec9f9974e2af856`, árvore limpa, Bun 1.4.2.
  `positronic --version` reportou essa versão. O checkout está um commit de
  documentação à frente, `2c4f045655`.
- `positronic-broker-native.service` ativo, `NRestarts=0`, em
  `https://127.0.0.1:4096`.
- HOME `/home/bill/.positronic`. Banco
  `runtime/data/opencode/opencode-positronic-oci.db`.

## Evidência

A instância padrão do servidor, sem `directory` na requisição, é o projeto
`global`, diretório `/home/bill`, worktree `/`. `GET /session` nessa instância
devolve o heartbeat `ses_ea6b920d8ffevhkZXO1qigyp20` e as sessões cujo título
gravado é `ping`.

`GET /path?directory=/home/bill/Projects/percival-osm` resolve worktree e
diretório nesse projeto. `GET /project/current` com o mesmo diretório devolve
`55f57b06f80b6279189cb6aa716b3e7dcb5e8c9a`. `GET /session` com esse diretório,
`roots=true` e `scope=project`, devolve as sessões de Percival OSM ordenadas
por `time.updated`. As primeiras são:

| Atualizada | Sessão | Título |
| --- | --- | --- |
| 2026-11-23 08:20 | `ses_a8c0217310ad4d619607fe800a9e4e39` | `New session - 2026-11-23T11:20:02.569Z` |
| 2026-11-23 07:54 | `ses_8dea1bd509de462d9edc439aa8b49a62` | prompt sobre a issue de Percival OSM |
| 2026-11-23 07:48 | `ses_5718161407804a08` | continuar o servidor MCP percival-osm |
| 2026-11-22 23:32 | `ses_0817b722a2e94280` | seguir no servidor MCP percival-osm |
| 2026-11-22 22:32 | `ses_3b2d0642c5da4366` | testar a versão atualizada do MCP |

Essas linhas têm `project_id` de Percival OSM e `directory`
`/home/bill/Projects/percival-osm`. O `time_updated` avançou com a atividade.
A etapa 3 do Plano 11, que corrige a ordenação dentro da lista pedida, não
explica esta ausência.

A sessão nova é a única linha de Percival OSM visível no diálogo. Ela entra
porque é a sessão da rota atual e o diálogo a acrescenta ao resultado. O
rótulo `percival-osm` ao lado dela é o diretório gravado na linha. O restante
da lista é o conjunto do projeto global.

O cliente da TUI fixa o diretório na criação de `SDKProvider`
(`packages/tui/src/app.tsx`, `packages/tui/src/context/sdk.tsx`).
`DialogSessionList` pede `session.list` com esse cliente
(`packages/tui/src/component/dialog-session-list.tsx`). Abrir o projeto muda
o destino da sessão e o caminho mostrado no prompt. A lista continua na
instância com que a TUI foi ligada. Sem `directory`, o servidor responde pelo
projeto global.

## Sugestões

1. Fazer `/sessions` e a carga de sessões do sync usarem o diretório do
   destino visível, o mesmo diretório com que a sessão do projeto é criada.
   No caso observado, esse valor é `/home/bill/Projects/percival-osm`.
2. Quando o operador troca de projeto sem reiniciar a TUI, atualizar o
   diretório enviado pelo cliente. O diretório preso na montagem de
   `SDKProvider` não acompanha `/project-open` nem o navigator.
3. Se a lista falhar ou ainda não tiver resposta, não apresentar as linhas de
   outro projeto como se fossem as do destino. A sessão aberta pode continuar
   em destaque, separada desse resultado.
4. Cobrir em teste da TUI: Home sem destino lista o projeto global; depois de
   abrir Percival OSM, `/sessions` mostra as sessões desse projeto, com a das
   07:54 acima da das 23:32, e não mostra o heartbeat; ao voltar para o
   global, o heartbeat volta e as sessões de Percival OSM saem. Não alterar
   sessões operacionais nem reenviar prompts já admitidos.

## Critérios de resolução

- [x] Com Percival OSM selecionado, `/sessions` lista as sessões desse projeto,
      ordenadas por `time.updated`, incluindo as de 2026-11-22 e as da manhã
      de 2026-11-23. Release instalada `0.1.0-native.ca37a60ee1c6.c0c9cd3754c3`,
      2026-11-23. A das 23:32 ficou abaixo da janela; a lista completa a mostra
      depois da das 07:54.
- [x] O heartbeat e as sessões `ping` do projeto global só aparecem quando o
      destino é o global. Release instalada, TUI nova, 2026-11-23.
- [x] Trocar o destino sem reiniciar a TUI atualiza o diretório enviado pela
      lista. Checkout e fixture, 2026-11-23. A leitura das linhas na release
      instalada foi feita na etapa 6 do Plano 12.
- [x] A sessão aberta não é o único registro do projeto selecionado. Release
      instalada, diálogo de Percival OSM, 2026-11-23.
- [x] O teste cobre a troca nos dois sentidos e não depende de chamada paga.
      `packages/tui/test/component/dialog-session-list.test.ts`, checkout,
      2026-11-23.

## Encerramento — 2026-11-24

A release atualmente instalada `0.1.0-native.2740b3136177.aa9cb39e1b95` contém
a correção (`901be58e6f` é ancestral do commit instalado). A leitura da lista
na release vigente foi feita em 2026-11-24: o diálogo de sessões mostrou a
sessão V2 do turno no grupo "Today", acima da atividade mais antiga, com a
ordenação por `time.updated` já aplicada.

Os critérios acima foram conferidos em 2026-11-23 na release
`0.1.0-native.ca37a60ee1c6.c0c9cd3754c3`, que já trazia a mesma correção; a
release posterior manteve o comportamento.

