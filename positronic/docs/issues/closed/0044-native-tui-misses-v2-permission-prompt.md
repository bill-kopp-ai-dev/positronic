# Issue 0044 — A TUI nativa não mostra a permissão V2 e o turno estoura em timeout

**Encerrada em 2026-11-24.** A permissão V2 foi apresentada e respondida na
tela, no fixture e na release instalada na máquina operacional. O mecanismo e
os limites estão no
[Plano 11](../../plans/closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md).

| Campo | Valor |
| --- | --- |
| Status | Encerrada — tela de permissão V2 exibida e respondida no fixture e na release instalada `0.1.0-native.2740b3136177.aa9cb39e1b95` |
| Prioridade | Alta — uma ferramenta que precisa de aprovação fica muda por 120 segundos e o passo é encerrado |
| Severidade | Alta — a task operacional para sem o operador ver a pergunta |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-22 |
| Componentes | Permissão V2, ponte de eventos, sincronização da TUI, tela `PermissionPrompt`, resposta da permissão |
| Relações | [Issue 0043](0043-native-tui-tool-turn-stalls-and-session-list-drops-v2-activity.md); [Plano 11](../../plans/closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md) |

## Relato

Na release `0.1.0-native.9ed9e1cbef36.b530090b22e8`, a sessão Percival OSM pediu
um `read` de um arquivo fora do projeto. A TUI mostrou o raciocínio e depois
ficou em `esc interrupt` por cerca de dois minutos. Nenhuma tela de permissão
apareceu. O passo terminou com `Tool execution timed out` e a task não seguiu
para commit, push nem imagem. Bill confirmou que a tela de permissão não foi
exibida em momento algum.

As capturas estão em `/home/bill/Pictures/Screenshots`:

- `screenshot-2026-11-22_22-29-03-foot.png`, durante a primeira espera
- `screenshot-2026-11-22_22-31-01-foot.png`, durante a segunda espera
- `screenshot-2026-11-22_22-32-58-foot.png`, depois do segundo timeout

## Ambiente observado

Consulta somente leitura em 2026-11-22. Nenhum serviço, banco, sessão ou MCP
foi alterado para este registro.

- Release instalada: `0.1.0-native.9ed9e1cbef36.b530090b22e8`, commit
  `9ed9e1cbef36`, árvore limpa, Bun 1.4.2. `positronic --version` e
  `/global/health` reportaram essa versão com `healthy: true`.
- Serviço `positronic-broker-native.service` ativo, sem restart nessa rodada.
- HOME `/home/bill/.positronic`. Banco
  `runtime/data/opencode/opencode-positronic-oci.db`.

## Evidência

A sessão da captura é `ses_3b2d0642c5da43669e49733bf1d039d8`. O id desenhado na
barra lateral foi lido com um caractere trocado. Diretório
`/home/bill/Projects/percival-osm`. Há sete linhas em `session_message`.

Duas chamadas `read` usaram só o argumento `path` e apontaram para
`/home/bill/Projects/nanobot/docs/operations/mcp-docker-local-runbook.md`, fora
do diretório da sessão:

| Chamada | Início | Fim | Resultado |
| --- | --- | --- | --- |
| `chatcmpl-tool-ba97d719dbea16fa` | 22:27:58 | 22:29:58 | `Tool execution timed out` |
| `chatcmpl-tool-8207d67e21c3b196` | 22:30:51 | 22:32:51 | `Tool execution timed out` |

Os dois intervalos têm 120 segundos. Os `bash` dos mesmos passos terminaram em
um ou dois segundos. A mensagem `msg_206044987001PRqh5ogO9W5N27` e a mensagem
`msg_20606c9fc001nJCPbVjoX6qQQf` ficaram com `finish: error`. Os 81 eventos
duráveis da sessão não contêm `permission.v2.asked`: esse evento não é
durável. `runtime_policy_get` falhou na hora com `invalid-request` e não
segurou a tela.

## Causa

O `read` V2, em `packages/core/src/tool/read.ts`, resolve o caminho por
`LocationMutation`. Um absoluto fora da Location pede `external_directory` e
depois a permissão `read`. `PermissionV2.assert` só segue quando a regra é
`allow`. Quando a regra é `ask`, publica `permission.v2.asked` e espera o
`Deferred` da resposta.

A ponte em `packages/opencode/src/event-v2-bridge.ts` entrega o evento ao
barramento global com o tipo original e com `properties` igual a `event.data`.
O payload V2 traz `action`, `resources`, `save` e `source`. A tela da TUI
espera o pedido legado: `permission`, `patterns`, `always` e `tool`.

`packages/tui/src/context/sync.tsx` só coloca um pedido em
`sync.data.permission` no caso `permission.asked`. `PermissionPrompt`, em
`packages/tui/src/routes/session/permission.tsx`, lê essa lista. O evento
`permission.v2.asked` não entra em nenhum dos dois casos, então a tela não é
montada. O mesmo corte existe para `permission.v2.replied`.

O aplicativo em `packages/app/src/context/server-sdk.tsx` já traduz
`permission.v2.asked` para `permission.asked` e renomeia os campos. A TUI não
usa essa tradução.

Sem resposta, `SessionRunner` espera `toolSettlementTimeout`, dois minutos, em
`packages/core/src/session/runner/llm.ts`. No estouro, marca a ferramenta e o
passo com `Tool execution timed out` e devolve `needsContinuation: false`. O
modelo não recebe outro turno.

A resposta da tela atual chama `sdk.client.permission.reply`, o endpoint
legado servido por `Permission.Service`. O `Deferred` V2 só é concluído por
`PermissionV2.reply`, em `POST /api/session/:sessionID/permission/:requestID/reply`.
Traduzir o evento sem trocar a resposta deixaria a tela visível e o turno
ainda suspenso.

`question.v2.asked`, `question.v2.replied` e `question.v2.rejected` passam pelo
mesmo corte: o aplicativo traduz, a TUI só trata os tipos legados. Esta
ocorrência não exercitou pergunta; o defeito observado é a permissão.

## Fora deste registro

- Reenviar os prompts desta sessão.
- Alterar o teto de dois minutos. Ele encerrou uma espera sem operador; não é
  a causa da tela ausente.
- Tratar `runtime_policy_get` `invalid-request` como falha da tela de
  permissão.

## Evidência de correção no checkout e fixture

O Plano 11, etapa 9, registra a tradução de `permission.v2.asked/replied`, a
resposta pelo endpoint V2 e testes da TUI para `external_directory`; os testes
e o typecheck passaram em `packages/tui`. Também registra release nativa
`0.1.0-native.fc28a14c09b5.2dcf5b2f17ec` saudável, com os quatro MCPs na
baseline. Isso comprova implementação e teste de release, mas não a exibição
de uma permissão real nessa release; a issue permanece aberta até essa
verificação comportamental ser registrada.

## Evidência de exibição no binário nativo — 2026-11-24

A release `0.1.0-native.223b001919e9.eba8177545e8` (Bun 1.4.2, commit
`223b001919e9`, árvore limpa) desenhou a tela de permissão no fixture nativo
com HOME descartável. O `read` de um caminho externo ao diretório da sessão
pediu `external_directory` e a transcrição da TUI mostra `△ Permission
required`, `Access external directory`, `Allow once`, `Allow always` e
`Reject`. O `return` respondeu `Allow once`, o `read` ficou `completed` e o
turno continuou.

A tela apareceu 0,79 s depois do prompt. Uma sonda SSE no próprio fixture
mediu a entrega do servidor em 0,08 s. O atraso que se observava antes vinha
do proxy dos fixtures, que lia a resposta com `response.read(4096)` e
prendia o quadro pequeno do evento até juntar 4096 bytes; com `read1` o
evento chega na hora.

A permissão real foi apresentada e respondida na mesma execução, com o turno
seguindo depois da resposta. A issue permanecia com o último critério: a
verificação na release instalada dependia da autorização de instalação.

## Evidência na release instalada — 2026-11-24

A autorização de instalação foi dada por Bill Kopp e a release
`0.1.0-native.2740b3136177.aa9cb39e1b95` (Bun 1.4.2, commit
`2740b3136177`, árvore limpa) foi instalada na máquina operacional pelo
procedimento do Plano 3. O serviço voltou `active`, com health da mesma
versão e a linha de base MCP idêntica à anterior.

A TUI real, anexada ao servidor em execução e com o HOME operacional, pediu um
`read` de `/home/bill/operational-external-note-184855.md`, caminho fora do
diretório da sessão. A tela mostrou `△ Permission required` com `Allow once`,
`Allow always` e `Reject`. Uma confirmação bastou, o `read` ficou `completed`
e o modelo reportou a leitura concedida com o marcador pedido. A sessão foi
`ses_2438906cc72e46b38abce39de42ec40a`.

Evidências: `/tmp/positronic-operational-qualification3-184855.json` e a
transcrição de tela em `/tmp/positronic-operational-screen3-184855.log`.

A permissão V2 aparece na tela e a resposta conclui a ferramenta na release
instalada, não só no fixture. Com isso, o último critério desta issue está
cumprido e ela encerra. A causa histórica do `read` que não retornava em
2026-11-22 continua sem reidentificação e registrada na
[issue 0043](0043-native-tui-tool-turn-stalls-and-session-list-drops-v2-activity.md).

O mecanismo e os limites estão no
[Plano 11](../../plans/closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md).
