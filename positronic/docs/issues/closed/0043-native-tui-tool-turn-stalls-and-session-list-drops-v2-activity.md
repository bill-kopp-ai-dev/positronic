# Issue 0043 — TUI nativa para no meio de uma ferramenta e a lista de sessões perde a atividade V2

> **Encerramento administrativo — 2026-11-24:** Issue arquivada em `closed` por decisão do operador, Bill Kopp, junto dos planos relacionados. Este arquivamento não declara os critérios técnicos abaixo cumpridos; preserve o status e as pendências descritos neste registro.
>
> **Atualização de 2026-11-24:** os critérios técnicos passaram a ser cumpridos
> em fixture e na release instalada; o encerramento está na última seção.

| Campo | Valor |
| --- | --- |
| Status | Encerrada — critérios cumpridos em fixture e na release instalada `0.1.0-native.2740b3136177.aa9cb39e1b95` |
| Prioridade | Alta — o chat operacional para de aceitar o turno seguinte e `/sessions` não representa a atividade recente |
| Severidade | Alta — duas sessões de 2026-11-22 ficaram com ferramenta `running` sem `finish`; a TUI chegou a travar depois das tentativas |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-22 |
| Componentes | Runner de ferramentas da sessão V2, admissão de prompt, projeção `session.time_updated` e totais, hidratação V2 da TUI, lista `/sessions` |
| Relações | [Issue 0039 — histórico e títulos V2](0039-session-list-v2-history-and-titles.md); [Issue 0041 — chat sem resposta](0041-native-tui-chat-provider-requests-fail.md); [Issue 0042 — primeiro turno não renderizado](0042-native-tui-first-chat-turn-does-not-render-after-event-stream-rework.md); [Plano 7](../../plans/closed/07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md); [Plano 8](../../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md); [Plano 9](../../plans/closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md); [Plano 10](../../plans/closed/10-POSITRONIC_AGENT_STATS_TUI_PLAN.md); [Plano 11](../../plans/closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md) |

## Relato

Depois dos ciclos dos planos 7, 8, 9 e 10, a TUI principal deixou de concluir o
chat. Nas capturas de 2026-11-22 19:32, 19:33 e 19:34 em
`/home/bill/Pictures/Screenshots`, a sessão Percival OSM mostra os turnos
anteriores e, em seguida, a frase “Qual é o status da task?” sem resposta do
agente. A terceira captura ainda abre a paleta em `/sessions`. Bill relata que,
após algumas tentativas, a TUI travou, que os registros das últimas sessões
não aparecem corretamente e que algumas sessões ficam inacessíveis.

## Ambiente observado

Consulta somente leitura em 2026-11-22, depois das capturas. Nenhum serviço,
banco, sessão ou MCP foi alterado.

- Release instalada: `0.1.0-native.c0567c0734ca.34a13d608df1`, package
  `44026120b050762cc374e51836d0ec5907616395c2d1b8e80c171f6587140e8d`, commit
  `c0567c0734` (2026-11-22 18:27, `fix(tui): clarify quiet pressure and follow MCP selection`).
  O binário inclui os commits de `/agent-stats` até esse ponto. O Plano 10
  registra que a apresentação E6 não qualifica a release instalada.
- `positronic-broker-native.service` `active` desde 18:49, PID 22532, sem
  restart. Escuta `https://127.0.0.1:4096`. Health na subida:
  `0.1.0-native.c0567c0734ca.34a13d608df1`.
- TUI: `opencode attach https://127.0.0.1:4096 --dir /home/bill/.positronic`,
  PID 68127, ainda vivo e em `ep_poll` na inspeção. Não houve crash do
  processo.
- HOME `/home/bill/.positronic`, projetos `/home/bill`, banco
  `runtime/data/opencode/opencode-positronic-oci.db`. MCP na subida:
  `degraded` (`khan-calendar` e `notes` `not-started`; `agentmail`,
  `deep-research`, `weather` e `osm` `ready`).
- Cgroup do servidor na inspeção: cerca de 1,1 GB em uso, pico cerca de
  2,8 GB. Sem evento `oom` nesta rodada. A memória continua risco da
  [Issue 0037](0037-server-oom-leaves-launcher-connection-refused.md), sem
  causalidade atribuída a este sintoma.

## Evidência

### Chat preso na ferramenta

A sessão da captura é `ses_7be3302c06004d2887529de38859fe07` (o id exibido na
barra foi lido com um dígito trocado). Diretório
`/home/bill/Projects/percival-osm`, agente `build`, modelo `openai/gpt-6-luna`,
versão da linha igual à release instalada. Criada e com `time_updated` em
2026-11-22 19:13:19. Título igual ao primeiro prompt visível.

Três inputs `steer` foram admitidos e promovidos (19:13, 19:14 e 19:16). Há
23 linhas em `session_message` e zero na tabela legada `message`. Os turnos
visíveis na captura correspondem a mensagens com `finish` `stop` ou
`tool-calls` e texto em `content`. O chat concluiu esses turnos.

A última mensagem, `msg_205576fff001paB04JPSgpm1mS`, foi criada às 19:19:06.
Não tem `finish` nem `time.completed`. O conteúdo é um `read` com
`state.status` `running` desde 19:19:06, sobre `mcp-docker-local-runbook.md`.
Não há linha desse id no trecho recente de `opencode.log`. A tabela
`permission` está vazia.

A frase “Qual é o status da task?” não existe em `session_input` nem em
`session_message`. O servidor não a admitiu. A barra ainda mostrava os to-dos
do turno anterior e cerca de 42.000 tokens; a linha `session` permanece com
tokens e custo 0.

A sessão anterior no mesmo diretório,
`ses_c6af6ab947294046a295d6ab2d09e79c`, repete o padrão. O terceiro input,
promovido às 19:09, tem cerca de 614 KB. A última mensagem de assistente,
`msg_2054f4c07001aV8fnWoDahSg6c` às 19:10:12, também está sem `finish`, com um
`read` em `running` e com `bash` e `grep` já `completed`.

### Lista e reabertura

`/sessions` ordena por `time.updated`
(`packages/tui/src/component/dialog-session-list.tsx`). Nas sessões V2 de
hoje, `session.time_updated` fica na criação. `applyUsage` em
`packages/core/src/session/projector.ts` regrava `time_updated` com o valor
que a coluna já tem. A última mensagem de `ses_7be…` é 346 s mais nova que
`time_updated`.

A linha que avança é o heartbeat interno
`ses_ea6b920d8ffevhkZXO1qigyp20` (“Positronic global heartbeat (internal)”):
2.197 mensagens na tabela legada, zero em `session_message`, 123.332.308
tokens de entrada, `time_updated` 19:19:11, id no formato ascendente antigo
(sufixo não hexadecimal). O log registra, para essa sessão,
`getaddrinfo ETIMEOUT api.minimax.io` e “Token Plan usage limit has been
reached”. Entre as 400 sessões mais recentes há 146 ids nesse formato. Abrir
essa entrada hidrata histórico legado grande.

`adaptV2Message` em `packages/tui/src/context/sync.tsx` só copia itens de
`content` com `text` string (`text` e `reasoning`). Em `ses_7be…` há 18
mensagens de assistente com `tool` e 2 com `text`. Na sessão ao vivo as
ferramentas chegaram pelo stream. Na hidratação elas somem. O texto do
usuário permanece, porque está no campo `text` da mensagem. A página legada
`session.messages` com `limit` continua lendo `MessageTable`; o merge V1+V2
não devolve as ferramentas V2.

## Diagnóstico

São dois defeitos observados, distintos das issues anteriores.

O chat não está na falha da 0041 (modelo indisponível ou transporte antes do
step) nem na da 0042 (turno durável que a TUI não pinta). Os turnos anteriores
foram persistidos e renderizados. O que não fecha é a ferramenta `read`: duas
sessões ficaram com `status` `running` e sem `finish`. Enquanto a última
mensagem de assistente não tem `time.completed`, o cliente trata a sessão
como `working`. O prompt seguinte foi desenhado na TUI e não virou
`session_input`. A causa de o `read` não retornar — ferramenta bloqueada,
conclusão perdida na projeção, ou os dois — não foi separada. Não há diálogo
de permissão pendente no banco.

A lista não perde a linha da sessão nova. Ela ordena pela coluna que a
projeção V2 não atualiza, então o heartbeat legado fica à frente da atividade
real. Reabrir a sessão V2 descarta as partes de ferramenta. Os totais da
linha `session` ficam em zero mesmo quando a mensagem carrega tokens. A
[Issue 0039](0039-session-list-v2-history-and-titles.md) cobriu a página
legada vazia e o título; o merge atual cobre o texto e deixa ferramenta,
ordenação e totais de fora.

O Plano 10 não é a causa demonstrada. O binário instalado contém esse
trabalho, e o sintoma está no turno de ferramenta e na projeção da sessão.

## Critérios de resolução

- [x] Implementar e testar os caminhos de timeout, sucesso/falha da ferramenta, admissão subsequente, projeção de atividade e reidratação de ferramentas V2; qualificar os fluxos cobertos em fixture e registrar resultados no Plano 11 (checkout e fixtures, 2026-11-22/23).
- [x] Reproduzir em fixture um turno cuja ferramenta `read` fica `running`
      sem `finish`, e o prompt seguinte aparece na TUI sem linha em
      `session_input`. Distinguir ferramenta que não retorna de conclusão
      que a projeção não grava. `positronic/tests/native-tui-tool-stall-fixture.py`, release limpa `0.1.0-native.223b001919e9.eba8177545e8`, 2026-11-24: a ferramenta que não retorna segurou o drain, o prompt seguinte foi desenhado e ficou fora de `session_input`, e o teto de fixture a fechou de forma durável antes da admissão. A separação está no teste do runner: a parte fica `running`, sem `finish` e sem evento de sucesso ou falha, enquanto a chamada não retorna.
- [x] Fazer o turno preso terminar em sucesso, falha durável ou cancelamento
      visível, e voltar a admitir o prompt seguinte sem reenviar um prompt
      já mostrado. Mesmo fixture: a falha durável gravou `Tool execution timed
      out` e o prompt seguinte foi admitido como `steer` depois do
      fechamento.
- [x] Atualizar `time_updated` e os totais da linha `session` com a atividade
      V2, para `/sessions` ordenar pela última mensagem e não pelo heartbeat
      legado. Checkout e teste do projetor, Plano 11, 2026-11-22.
- [x] Reidratar partes de ferramenta V2 junto com texto e raciocínio, sem
      regressão do histórico legado. Tratar falha de carga como erro, sem
      marcar a sessão como sincronizada vazia. Checkout e testes de sync da TUI,
      Plano 11, 2026-11-22.
- [x] Verificar na release nativa instalada: um turno curto que usa
      ferramenta e volta ao ocioso, o prompt seguinte admitido, e `/sessions`
      abrindo a sessão V2 com ferramentas e a ordem da atividade recente.
      Não reenviar os prompts já admitidos destas sessões para diagnóstico.
      Release `0.1.0-native.2740b3136177.aa9cb39e1b95` (Bun 1.4.2, commit
      `2740b3136177`, árvore limpa) instalada na máquina operacional em
      2026-11-24 pelo procedimento do Plano 3. A sessão
      `ses_2438906cc72e46b38abce39de42ec40a` mostrou o `bash` concluído, o
      prompt seguinte admitido como `steer` com o texto exato e respondido, a
      lista de sessões com a sessão V2 no grupo “Today”, acima da atividade
      mais antiga, e a reabertura com a parte de ferramenta visível.
      Evidências em `/tmp/positronic-operational-qualification-183029.json` e
      `/tmp/positronic-operational-qualification3-184855.json`.

## Estado reconciliado — 2026-11-24

O Plano 11 foi mantido ativo. Implementação e testes de timeout/fechamento,
admissão, atividade V2 e hidratação já estão registrados; isso não resolve
a causa operacional do `read` preso. A fixture ainda precisa reproduzir a
condição inicial descrita no primeiro critério e distinguir bloqueio real da
ferramenta de perda de conclusão. A qualificação instalada do último critério
também permanece pendente. Os prompts operacionais anteriores não foram
reenviados.

## Encerramento — 2026-11-24

O Plano 11 executou os quatro blocos e encerrou. A condição inicial foi
reproduzida em fixture e separada: a ferramenta que não retorna segura o
drain e a projeção não perde um fechamento, porque o fechamento não existe.
O teto de settlement fecha a ferramenta de forma durável e o prompt seguinte
entra depois. A release `0.1.0-native.2740b3136177.aa9cb39e1b95` foi
instalada na máquina operacional pelo procedimento do Plano 3 e qualificada
com um turno real, conforme o critério acima.

O arquivo permanece em `closed` por decisão do operador, Bill Kopp. O
encerramento declara cumpridos os critérios técnicos desta issue; a causa
histórica do `read` que não retornava em 2026-11-22 não é reidentificada, e
a edição e exclusão de marcadores com offsets possivelmente obsoletos
permanece com a
[issue 0048](../0048-tui-pasted-text-and-project-list-markdown.md).
