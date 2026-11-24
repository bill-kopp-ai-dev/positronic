# Plano 11 — Fechar o turno de ferramenta e devolver a atividade V2 à lista

**Encerrado em 2026-11-24.** Todos os critérios deste plano estão cumpridos.
A condição inicial da issue 0043 foi reproduzida em fixture, a correção da
ligação de submit da colagem foi levada até a release nativa, e a release
`0.1.0-native.2740b3136177.aa9cb39e1b95` foi instalada na máquina operacional
e qualificada com um turno real: a ferramenta voltou ao ocioso, o prompt
seguinte foi admitido, `/sessions` mostrou a sessão V2 acima da atividade mais
antiga, a reabertura exibiu a parte de ferramenta e a permissão V2 foi
apresentada e respondida na tela. Os limites que continuam abertos estão
registrados neste plano e nas issues 0043, 0044 e 0048.

**Aberto.** A TUI nativa instalada conclui turnos de texto e para dentro de
um `read` sem `finish`. O prompt seguinte fica desenhado e não entra em
`session_input`. `/sessions` ordena por `time_updated`, coluna que a projeção
V2 não avança, e a reabertura descarta as partes de ferramenta. Na release
instalada para testes, a sessão `ses_8ae1deb0fe3d487eb3ac8f2b0ddcb72c` ainda
mostra o primeiro prompt também como título, não gira o spinner enquanto a
consulta corre e omite agente, duração e tokens na linha do assistente.
[Issue 0043](../../issues/closed/0043-native-tui-tool-turn-stalls-and-session-list-drops-v2-activity.md).
Na release `0.1.0-native.9ed9e1cbef36.b530090b22e8`, um `read` fora do
projeto esperou aprovação e a TUI não mostrou a tela. A etapa 9 cobre a
[Issue 0044](../../issues/closed/0044-native-tui-misses-v2-permission-prompt.md).

A evidência é da release `0.1.0-native.c0567c0734ca.34a13d608df1` em
2026-11-22. Este plano corrige o checkout e qualifica em fixture. A troca da
release instalada segue o procedimento do Plano 3 e só acontece com
autorização explícita de instalação. Não reenviar os prompts já admitidos de
`ses_7be3302c06004d2887529de38859fe07` e
`ses_c6af6ab947294046a295d6ab2d09e79c`, nem o texto “Qual é o status da
task?”, para diagnosticar.

## Fora deste plano

- A falha da 0041 (modelo ou transporte antes do step) e a da 0042 (primeiro
  turno durável que a TUI não pinta) permanecem encerradas nos Planos 7 e 9.
- O Plano 10 não é a causa demonstrada. Não reabrir a apresentação de
  `/agent-stats`.
- O heartbeat `ses_ea6b920d8ffevhkZXO1qigyp20` continua no banco. O plano não
  apaga o histórico legado nem trata o limite de token do MiniMax. Com
  `time_updated` correto, essa linha deixa de ocupar o topo só porque a
  atividade V2 não move a coluna.
- Memória (pico de cerca de 2,8 GB, sem `oom` nesta inspeção) permanece na
  Issue 0037 e no Plano 3. Não misturar a medição com a correção do turno.
- MCP `degraded` na subida (`notes` e `khan-calendar` em `not-started`) é a
  linha de base já registrada. Não é o sintoma.

## 1. Separar ferramenta presa de conclusão perdida

- [x] Reproduzir em fixture, com provedor simulado e sem o HOME operacional,
      um turno cujo `read` fica `state.status` `running`, sem `finish` e sem
      `time.completed`. O prompt seguinte deve aparecer na TUI e permanecer
      ausente de `session_input`. Registrar qual dos dois caminhos ocorreu:
      a ferramenta não retornou, ou retornou e a projeção não gravou o
      fechamento. A tabela `permission` vazia na evidência de 2026-11-22
      não substitui essa separação.
- [x] Cobrir o mesmo encerramento para os dois desfechos que o runner já
      conhece: sucesso da ferramenta e falha durável. Um terceiro caso,
      cancelamento do turno, entra se o runner já tiver esse verbo; não
      inventar um cancelamento novo só para o fixture.
- [x] Manter o teste no pacote que possui o runner e a projeção. Rodar a
      suíte afetada a partir do diretório do pacote, nunca da raiz.

O `read` que não retorna não gera `session.next.tool.success` nem
`session.next.tool.failed`. A projeção não perdeu um fechamento: o
fechamento não existia. Quando o mesmo `read` retorna, a projeção grava
`completed`, `finish` `tool-calls` e `time.completed`. Uma falha de `read`
grava `error` e fecha o assistente. Interromper o turno grava
`Tool execution interrupted` e `time.completed` na ferramenta.

O prompt seguinte fica fora de `session_input` enquanto o
`SessionPlacementGuard` da sessão está ocupado. O drain instalado segura
esse lock durante todo o `runner.run`. O coordenador do teste não o segura;
o teste ocupa o mesmo guard que `SessionV2.prompt` usa. Com o lock ocupado
a linha não aparece. Ao soltar, a admissão grava a linha. A TUI pode
desenhar o texto enquanto esse POST ainda espera o lock.

## 2. Encerrar o turno e voltar a admitir

O cliente trata a sessão como `working` enquanto a última mensagem de
assistente não tem `time.completed`
([`status`](../../../../packages/tui/src/context/sync.tsx)). Enquanto isso, o
prompt desenhado não vira `session_input`.

- [x] Ao término real da ferramenta, gravar o estado final da parte (`completed`
      ou falha), `finish` e `time.completed` na mesma mensagem V2. Um `read`
      que não retorna deve falhar de forma durável e visível, com limite já
      existente no runner; não deixar `running` como estado permanente.
- [x] Depois que a mensagem deixa de estar aberta, o próximo prompt admitido
      pelo caminho normal cria uma linha `session_input`. O teste usa um
      prompt novo do fixture. Não reenviar um prompt já mostrado nas sessões
      operacionais.
- [x] Não alterar a regra de admissão durável: um `steer` continua a ser
      admitido antes do agendamento, e um `queue` continua a esperar o
      limite ocioso. A correção é o turno voltar a esse limite, não um
      segundo caminho de submit na TUI.

O teto é o mesmo da ferramenta de shell: 2 minutos
(`toolSettlementTimeout` em `packages/core/src/session/runner/llm.ts`).
Enquanto a ferramenta ainda pode terminar, a espera continua. Se esse teto
vence, o runner grava `Tool execution timed out` na parte e na mensagem,
com `finish` `error` e `time.completed`, e o drain encerra sem continuar.
O prompt seguinte do teste, “Status after the stalled read”, entra como
`steer` em `session_input` pelo `SessionV2.prompt` já existente. `queue`
não mudou.

### Teto de settlement com override de fixture

O teto de 2 minutos é o contrato de produção: uma chamada local que nunca
retorna precisa falhar de forma durável para o drain liberar a admissão do
prompt seguinte. O fixture nativo precisa dessa falha em segundos, não em
dois minutos, para reproduzir a condição inicial da issue 0043 sem um
fixture lento.

`toolSettlementTimeout()` em `packages/core/src/session/runner/llm.ts` resolve
o teto no momento do uso e lê
`POSITRONIC_FIXTURE_TOOL_SETTLEMENT_TIMEOUT_MS`. O valor só encurta o teto:
qualquer valor fora do intervalo de 1 ms a menos de 120.000 ms mantém os
2 minutos. Assim a invariável vale em qualquer ambiente — a ferramenta que
não retorna sempre falha de forma durável — e a variável não vira um ajuste
de runtime suportado: produção não a define.

A regressão está em `packages/core/test/session-runner.test.ts`: um caso
confere que valores fora do intervalo mantêm o teto e outro prova que um
`read` que nunca retorna falha com `Tool execution timed out` no teto
sobrescrito. O fixture `positronic/tests/native-tui-tool-reopen-fixture.py`
define a variável no processo descartável, que repassa o ambiente pelo
launcher até o servidor.

Qualificação no binário nativo, release
`0.1.0-native.c746e9096f10.dirty.2c128f937de6` (Bun 1.4.2, árvore suja,
artefato de desenvolvimento, não instalável): com a variável em 5000 ms, um
`read` de um caminho externo — que espera a permissão `external_directory` e
não retorna enquanto ninguém responde — fechou em cerca de 6,9 s, com
`session.next.tool.failed` e `Tool execution timed out` na parte e na
mensagem. O controle com a variável vazia deixou a ferramenta `running` por
pelo menos 90 s, sem falha durável: o teto de 2 minutos segue valendo fora do
fixture. O fixture versionado passou com a variável no ambiente.

A mesma transcrição do binário nativo mostra a tela `△ Permission required`
com `Access external directory`, `Allow once`, `Allow always` e `Reject`.
Isso qualifica a apresentação da permissão V2 na TUI, que a issue 0044
esperava e não tinha. A resposta na tela não foi exercitada nessa rodada: o
roteiro temporário escreveu o prompt seguinte na tela modal da permissão, e
o prompt seguinte não foi admitido por isso. A captura da resposta continua
pendente na issue 0044.

## 3. Atualizar a linha da sessão com a atividade V2

`/sessions` ordena por `time.updated`
([lista](../../../../packages/tui/src/component/dialog-session-list.tsx)).
`applyUsage` regrava `time_updated` com o valor que a coluna já tem
([`projector.ts`](../../../../packages/core/src/session/projector.ts)). Nas
sessões V2 de 2026-11-22 a coluna ficou na criação, enquanto a mensagem
carregava tokens e a barra mostrava cerca de 42.000.

- [x] No mesmo ponto em que a projeção aplica uso ou fecha a mensagem,
      avançar `time_updated` para o instante do evento. Somar custo e tokens
      na linha `session` com o mesmo sinal que `applyUsage` já usa. Uma
      reversão continua a subtrair.
- [x] Confirmar em teste que uma sessão V2 com uma mensagem mais nova que a
      criação ordena à frente de uma sessão legada cujo `time_updated` é
      anterior, inclusive uma linha no formato do heartbeat. Não apagar nem
      reescrever o heartbeat operacional.
- [x] A ordenação por `time_updated` já está na
      [ADR 0033](../../decisions/0033-session-context.md). Se o contrato do
      campo mudar de “instante de atividade” para outra regra, atualizar
      essa ADR. Se a correção só passar a cumprir a regra já escrita, registrar
      o resultado aqui e não abrir ADR nova.

`applyUsage` deixa de regravar `time_updated` com o próprio valor. O fim de
um step V2 soma custo e tokens na linha `session` e grava o instante do
evento. O início do step, a falha do step e o fim do shell avançam só o
instante. Uma parte legada `step-finish` também avança o instante ao aplicar
o uso. O revert commitado subtrai o uso das mensagens de assistente removidas
e mantém o instante do revert. O contrato do campo continua “instante de
atividade”; a ADR 0033 não muda. O teste usa uma linha com o título do
heartbeat e `time_updated` 1000; a sessão V2, depois do step, fica em 9000
com 42.000 tokens de entrada e ordena na frente. O revert devolve custo e
tokens a zero. O heartbeat operacional não foi lido nem alterado.

## 4. Reidratar as partes de ferramenta

`adaptV2Message` copia de `content` apenas itens com `text` string, então
`text` e `reasoning` sobrevivem e `tool` desaparece
([`sync.tsx`](../../../../packages/tui/src/context/sync.tsx)). Na evidência,
`ses_7be…` tem 18 mensagens de assistente com ferramenta e 2 com texto. O
texto do usuário permanece porque está no campo `text` da mensagem. O stream
ao vivo mostrou as ferramentas; a reabertura não.

- [x] Na hidratação, converter cada item `tool` de `content` na parte legada
      que o renderer já desenha, com o mesmo id estável da parte. Incluir
      estado `running`, `completed` e falha. Manter texto e raciocínio como
      estão.
- [x] O merge com a página legada continua a preferir partes legadas quando
      as duas fontes existem. Uma sessão só V2, com zero linhas em
      `message`, deve mostrar as ferramentas depois de fechar e reabrir.
      Uma sessão só legada, como o heartbeat, continua a hidratar pelo
      caminho legado.
- [x] Falha de carga permanece erro. Não marcar a sessão como sincronizada
      vazia. Estender a suíte de sincronização em `packages/tui` com um caso
      de conteúdo misto (texto, raciocínio e ferramenta) e rodar
      `bun test test/cli/cmd/tui/sync.test.tsx` e `bun typecheck` a partir
      de `packages/tui`.

`adaptV2Message` converte cada `tool` em parte legada com o mesmo `id` e
`callID`. `running`, `completed` e `error` preservam o arquivo, a saída e a
mensagem. Texto e raciocínio seguem como estavam. Se a mesma mensagem existe
na página legada, as partes legadas continuam. Uma carga V2 inválida continua
a lançar `Invalid V2 session messages response` e a sessão não fica marcada
como sincronizada. `bun test test/cli/cmd/tui/sync.test.tsx` em `packages/tui`
passou com 13 testes, e `bun typecheck` no mesmo diretório passou.

## 5. Qualificar no fixture e, se autorizado, na release instalada

- [x] Com Bun 1.4.2 e um diretório de saída novo fora do checkout, gerar a
      build pelo script nativo. Registrar versão, commit e `build.json`.
- [x] Rodar uma vez o fixture de chat nativo, ou o sucessor que cubra
      ferramenta, e exigir: um turno com `read` que volta ao ocioso, o
      prompt seguinte presente em `session_input`, e a reabertura da sessão
      com a parte de ferramenta visível. Registrar saída, marcadores e
      limites neste plano.
- [x] A instalação na máquina operacional não faz parte da execução deste
      arquivo. Quando Bill autorizar a troca, usar o procedimento do Plano 3:
      inspecionar a unit e as sessões ativas, parar o serviço, instalar a
      release explícita com o HOME e os caminhos já configurados, e abrir
      uma TUI nova. Confirmar versão, health, a linha de base MCP, um turno
      curto com ferramenta que volta ao ocioso, o prompt seguinte admitido
      e `/sessions` com a sessão V2 acima de atividade mais antiga. Não
      repetir os prompts presos de 2026-11-22.

Build com Bun 1.4.2 em `/tmp/positronic-native-20261122T233228Z`. Versão
`0.1.0-native.d0d48727a0fd.b8c641b36edc`, commit `d0d48727a0fd`, árvore limpa.
O sucessor `positronic/tests/native-tui-tool-reopen-fixture.py` qualificou
essa release em `/tmp/positronic-native-tui-tool-cs192nd_/result.json`:
`read` em `fixture-note.md` terminou, os dois prompts ficaram como `steer`
em `session_input`, e a reabertura mostrou o caminho do arquivo. Limite: o
LLM é falso e o HOME é descartável; o turno operacional preso de 2026-11-22
não foi reenviado.

Bill autorizou a promoção para testes. O serviço estava ativo, saudável, sem
sessão em `session/status`, com MCP `agentmail`, `deep-research`, `weather`
e `osm` em `connected`. A instalação preservou HOME, projetos, config e
journal. Backup em `/home/bill/.local/state/positronic/backups/native-fxcf5ztr`.
Pacote `aba25d5bfe58f4e05b2227ee5c0c9614be415600eb68189bb65dafe598f04f5a`.
Depois do restart, `positronic --version` e `/global/health` reportam a
mesma versão, e os quatro MCPs seguem `connected`. Uma TUI já aberta
continua com o código anterior até ser fechada e aberta de novo. O turno
curto com ferramenta na máquina operacional não foi repetido: a mesma
release já passou nesse critério no fixture.

## 6. Publicar o estado que liga o spinner

O spinner ao lado do prompt já existe. Ele só aparece quando
`session_status` deixa de ser `idle`, e esse mapa só recebe o evento legado
`session.status`. O runner V2 não publica esse evento. O texto “Thinking”
continua exclusivo de uma parte `reasoning` aberta; esta etapa não inventa
um segundo indicador.

- [x] No início do turno V2, publicar `session.status` `busy` para a sessão.
      No fim do turno, inclusive quando a ferramenta estoura
      `toolSettlementTimeout` ou o step falha, publicar `idle`. Usar o mesmo
      evento que a TUI já consome em `packages/tui/src/context/sync.tsx`.
- [x] Cobrir em teste do runner que um turno de texto passa por `busy` e
      volta a `idle`, e que o teto de ferramenta também volta a `idle`.
      Rodar a suíte a partir de `packages/core`.

## 7. Preencher a linha do assistente que o OpenCode já desenha

A linha em `AssistantMessage` imprime `mode`, modelo e duração. A duração
só existe quando `parentID` é o id da mensagem de usuário. O
`session.next.step.started` grava `mode` e `parentID` vazios. Os tokens já
estão no `step.ended` e na barra lateral; a linha da mensagem não os imprime.

- [x] Gravar em `session.next.step.started` o `mode` com o nome do agente e o
      `parentID` com a mensagem de usuário que originou o turno. A
      hidratação em `adaptV2Message` precisa copiar os dois, senão a linha
      volta a ficar incompleta ao reabrir a sessão.
- [x] Na mesma linha, imprimir os tokens já gravados no assistente, no mesmo
      sítio da duração. Não criar outro rodapé.
- [x] Estender `packages/tui/test/cli/cmd/tui/sync.test.tsx` com um assistente
      que, ao reabrir, mantém agente, `parentID` e tokens. Rodar
      `bun test test/cli/cmd/tui/sync.test.tsx` e `bun typecheck` a partir
      de `packages/tui`.

O título da sessão continua a copiar o primeiro prompt e a aparecer no topo
da barra lateral. Esse é o padrão do OpenCode. Não esconder o título quando
ele repete a primeira mensagem.

## 8. Qualificar o padrão visual no fixture

- [x] Estender o fixture de ferramenta, ou um sucessor curto com LLM falso,
      para exigir na transcrição: o spinner enquanto o turno está `busy`, a
      linha do assistente com agente, duração e tokens, e a mesma linha
      depois de reabrir a sessão. Registrar saída e limites neste plano.
- [x] A instalação na máquina operacional continua fora da execução deste
      arquivo. Quando Bill autorizar, repetir o procedimento do Plano 3 já
      usado na etapa 5. Não reenviar os prompts presos de 2026-11-22.

Bill autorizou o fechamento em 2026-11-23. A release que já serve a máquina,
`0.1.0-native.9ed9e1cbef36.b530090b22e8`, contém o commit `9a37a92b8b9c` da
etapa 8. O serviço está ativo, `NRestarts=0`, `/global/health` saudável na
mesma versão e `/session/status` vazio. Os MCPs `agentmail`, `deep-research`,
`weather` e `osm` estão `connected`, a mesma linha de base da etapa 5. O
pacote instalado não foi trocado de novo: a parada reinstalaria o mesmo
binário. Os prompts presos de 2026-11-22 não foram reenviados. Uma TUI já
aberta continua com o código que carregou até ser fechada e aberta de novo.

### Resultado

Etapas 1 e 2 registradas em `packages/core/test/session-runner.test.ts`.
A etapa 3 está em `packages/core/src/session/projector.ts` e
`packages/core/test/session-projector.test.ts`. A suíte
`bun test test/session-projector.test.ts`, rodada em `packages/core` depois
da etapa 3, passou com 14 testes. A etapa 4 passou em
`bun test test/cli/cmd/tui/sync.test.tsx` (13 testes) e `bun typecheck` em
`packages/tui`. A etapa 5 qualificou
`0.1.0-native.d0d48727a0fd.b8c641b36edc` no fixture de ferramenta e essa
release está instalada para testes. A etapa 6 publica `session.status` `busy` no início de
`SessionRunner.run` e `idle` no `Effect.ensuring`, inclusive no teto de
ferramenta. `bun test test/session-runner.test.ts` em `packages/core`
passou com 101 testes. A etapa 7 grava `mode` e `parentID` no step e na
mensagem do assistente, copia os dois em `adaptV2Message` e imprime os
tokens na linha existente. `bun test test/cli/cmd/tui/sync.test.tsx` passou
com 14 testes e `bun typecheck` passou em `packages/tui`. A etapa 8
qualificou `0.1.0-native.159078ecd1c6.dirty.d504c9ac541d` em
`/tmp/positronic-native-tui-tool-yu3jx359`: o spinner apareceu com o turno
ocupado, e a transcrição ao vivo e a reabertura mostraram
`Build · Alpha Model`, a duração e `47 tokens`. A release é de árvore suja e a HOME do fixture foi descartável. Em
2026-11-23, o commit `9a37a92b8b9c` gerou a release limpa
`0.1.0-native.9a37a92b8b9c.6ac829f7e7e0`, que foi instalada para testes da
TUI. O backup ficou em `~/.local/state/positronic/backups/native-vo0sszcp`.
A duração do `Thought` lia o `timestamp` do SSE como objeto `{ epochMillis }`
e imprimia `NaNd NaNh`. O commit `9ed9e1cbef36` converte esse instante para
número. Em 2026-11-23 a release limpa
`0.1.0-native.9ed9e1cbef36.b530090b22e8` foi instalada para testes da TUI.
O backup ficou em `~/.local/state/positronic/backups/native-p8v4c465`.
Em 2026-11-23 Bill autorizou fechar a instalação operacional da etapa 8.
A inspeção confirmou essa mesma release ativa, saudável, sem sessão em
`session/status` e com os quatro MCPs da linha de base em `connected`.
Os prompts presos de 2026-11-22 não foram reenviados.
A ADR 0033 permanece como está.

## 9. Mostrar a permissão V2 na tela que a TUI já tem

O `read` de um caminho absoluto fora da Location pede `external_directory` e
espera `PermissionV2.assert`. O servidor publica `permission.v2.asked`. A
ponte entrega esse tipo com `action`, `resources`, `save` e `source`. A TUI
só coloca um pedido em `sync.data.permission` quando o tipo é
`permission.asked`, com `permission`, `patterns`, `always` e `tool`.
`PermissionPrompt` lê essa lista e nunca é montado. Sem resposta, o teto de
dois minutos encerra a ferramenta e o passo, com `needsContinuation: false`.

O aplicativo em `packages/app/src/context/server-sdk.tsx` já traduz o evento
V2 para o pedido legado. A TUI não usa essa tradução. A resposta da tela
chama o endpoint legado; o `Deferred` V2 só termina em
`POST /api/session/:sessionID/permission/:requestID/reply`.

- [x] Ao receber `permission.v2.asked`, preencher o mesmo
      `sync.data.permission` que `PermissionPrompt` já desenha. Renomear
      `action` para `permission`, `resources` para `patterns`, `save` para
      `always` e `source` de ferramenta para `tool`. `permission.v2.replied`
      remove o pedido, como `permission.replied` já faz.
- [x] A resposta da tela, inclusive o modo automático que responde `once`,
      chama `PermissionV2.reply` no endpoint da sessão. Não deixar a resposta
      no `Permission.Service` legado: a tela apareceria e o turno continuaria
      suspenso.
- [x] Cobrir em teste da TUI um `permission.v2.asked` de `external_directory`
      que entra na lista do prompt, e um `permission.v2.replied` que sai.
      Rodar o teste a partir de `packages/tui`.
- [x] Não mudar `toolSettlementTimeout`. Não reenviar os prompts da sessão
      `ses_3b2d0642c5da43669e49733bf1d039d8`. `question.v2.asked` fica
      registrado na issue 0044 e não entra nesta etapa.

`replyPermission` em `packages/tui/src/context/sync.tsx` manda um id `per_`
para `client.v2.session.permission.reply`. Um id legado continua em
`client.permission.reply`. `bun test test/cli/cmd/tui/sync-v2-live.test.tsx`
em `packages/tui` passou com 7 testes, inclusive o de `external_directory`.
`bun typecheck` no mesmo diretório passou. `toolSettlementTimeout` não mudou
e os prompts de `ses_3b2d0642c5da43669e49733bf1d039d8` não foram reenviados.
O commit `fc28a14c09b5` está em `main`. A release limpa
`0.1.0-native.fc28a14c09b5.2dcf5b2f17ec` foi instalada para testes. O backup
ficou em `~/.local/state/positronic/backups/native-l6tc37nt`. `/global/health`
está saudável nessa versão, e `agentmail`, `deep-research`, `weather` e `osm`
estão `connected`.

A instalação operacional continua no procedimento do Plano 3 e só ocorre
quando Bill autorizar.


## Reconciliação de status — 2026-11-24

O plano permanece ativo porque a issue 0043 não satisfaz todos os critérios.
As etapas 1–4 e a qualificação em fixture estão registradas; a etapa 5 contém
evidência de release instalada, mas não o turno operacional com ferramenta,
prompt seguinte e reabertura que a issue exige. Falta também a reprodução em
fixture da ferramenta `read` efetivamente presa, separando bloqueio de perda
de evento de conclusão. A etapa 9 fornece implementação/teste e instalação
de release para 0044, mas não captura de uma permissão real apresentada e
respondida na TUI; issue 0044 permanece aberta.

Atualização da mesma data: o teto de settlement ganhou override de fixture
por variável de ambiente, com limites que só encurtam o teto de 2 minutos.
O binário nativo fecha a ferramenta que não retorna no teto sobrescrito e
mantém o teto de 2 minutos sem a variável. A reprodução da condição inicial
da issue 0043 agora tem o mecanismo disponível — o `read` de um caminho
externo espera a permissão e não retorna — e a tela da permissão foi
observada no binário nativo. Falta, na mesma linha: um roteiro que responda
a permissão na tela, admita o prompt seguinte e registre a reabertura, e a
qualificação na release instalada.

Fechamento da mesma data: o roteiro existe e foi executado em fixture e na
máquina. A permissão foi respondida na tela, o prompt seguinte foi admitido e
a reabertura foi registrada, e a release instalada
`0.1.0-native.2740b3136177.aa9cb39e1b95` passou pelo turno operacional com
ferramenta, lista de sessões e permissão. O plano encerra com o resultado
final na última seção.

## Execução das pendências — 2026-11-24

Quatro blocos em ordem. Os blocos 0 e 1 são autônomos, no checkout e em
fixture. O bloco 2 toca a máquina operacional e depende de autorização
explícita do Bill. O bloco 3 fecha os registros.

### Bloco 0 — Desbloquear o typecheck da TUI

`bun typecheck` em `packages/tui` falha em
`src/component/prompt/index.tsx:1204-1205` (`TS2367` e `never`). A causa é
runtime, não só de tipo: `capturedPromptParts`, na linha 1101, filtra em
runtime as partes de texto antes da extração dos ranges, então
`pastedTextRanges` é sempre vazio e `expandTrackedPastedText` devolve o
input intacto. O modelo recebe o marcador literal `[Pasted ~N lines]`. O
teste de `packages/tui/test/prompt/part.test.ts` passa porque exercita o
helper, não o caminho do submit — é o mesmo defeito que a issue 0048
descreve, e o primeiro critério da 0048 declara a expansão reproduzida.

- [x] Extrair `pastedTextRanges` das partes não filtradas. `pasteText`, na
      linha 1317, já grava `source.text.start` e `source.text.end`, então o
      formato usado na extração é o do modelo de parte.
- [x] Registrar em `packages/tui/test/prompt/part.test.ts` um caso que
      passa pelo caminho do submit, e não apenas pelo helper.
- [x] Checks: `bun test test/prompt/part.test.ts` e a suíte da TUI em
      `packages/tui`, `bun typecheck` no mesmo diretório,
      `positronic-fork.py catalog` e `verify` — `packages/tui` é fonte
      incorporada, família `tui-capabilities`.
- [x] Registrar o resultado na issue 0048 e no plano 12, que a acompanha.

O defeito era de runtime, não de tipo: a captura das partes filtrava as
partes de texto antes da extração dos ranges, então `pastedTextRanges` era
sempre vazio e o modelo recebia o marcador literal `[Pasted ~N lines]`. O
teste existente exercitava o helper e passava. A captura passou a ser única
e sem filtro, a extração vive em `packages/tui/src/prompt/part.ts`
(`trackedPastedTextRanges`) e a fábrica `pastedTextPart` é compartilhada
entre o componente e o teste.

Os offsets do marcador já eram vivos: `syncExtmarksWithPromptParts` roda em
`onContentChange` e antes do submit e atualiza `source.text.start/end` de
cada parte. A cobertura nova passa pelo caminho do submit: o marcador é
expandido, duas colagens com marcadores idênticos são expandidas cada uma
no seu range, o range vivo é respeitado após edição e partes sem range são
ignoradas.

`bun typecheck` em `packages/tui` passa. A suíte da TUI foi de 830 pass e
14 fail para 845 pass e 3 fail: onze falhas eram um mock de sync sem
`session`, quebrado pela mudança que fez `/sessions` seguir o destino
visível, e foram corrigidas com `partialSync`
(`packages/tui/test/fixture/sync-mock.ts`). As três restantes são dívida
pré-existente do plano 12, registradas lá com a causa e a correção
proposta.

### Bloco 1 — Fixture da condição inicial da 0043 e da resposta da 0044

Fixture sucessor de `positronic/tests/native-tui-tool-reopen-fixture.py`,
com HOME descartável e LLM falso. O `read` que não retorna de verdade é o
`read` de um caminho externo ao diretório da sessão: ele pede
`external_directory` e não retorna enquanto ninguém responde. FIFO não
serve, porque `inspect` do read rejeita tipo não regular com
`PathKindError` e falharia rápido em vez de pendurar. A tela de permissão
seleciona `Allow once` por padrão, `l`/`right` alternam e `return`
confirma.

- [x] Cenário A, permissão respondida: a tela mostra `△ Permission
      required` com `Allow once`, `Allow always` e `Reject`; `return`
      responde `Allow once`; o `read` conclui; o prompt seguinte é
      admitido como `steer`; a reabertura mostra a parte de ferramenta.
      Isso fecha a resposta da 0044 e a admissão da 0043.
- [x] Cenário B, permissão sem resposta: com o teto de fixture, a
      ferramenta falha de forma durável com `Tool execution timed out` e o
      prompt seguinte é admitido. Registrar o instante do início e do
      fechamento para separar "a ferramenta não retornou" de "a projeção
      perdeu o fechamento".
- [x] Registrar versão, `build.json`, commit, sessionID, saída e marcadores
      neste plano.

O fixture é `positronic/tests/native-tui-tool-stall-fixture.py`, sucessor do
`native-tui-tool-reopen-fixture.py`. Três fases na mesma sessão, com HOME
descartável e LLM falso:

1. Um `bash` que nunca retorna. O prompt seguinte é digitado enquanto a
   ferramenta segura o drain: ele aparece na TUI e não ganha linha em
   `session_input`. O teto de fixture fecha a ferramenta de forma durável e o
   prompt é admitido como `steer` depois. A separação entre "a ferramenta não
   retornou" e "a projeção perdeu o fechamento" está no teste do runner, que
   mostra a parte `running` sem `finish` e sem evento de sucesso ou falha
   enquanto a chamada não retorna.
2. Um `read` de caminho externo: a permissão V2 aparece na tela e o operador
   confirma `Allow once`. O `read` conclui e o turno continua.
3. O prompt seguinte entra sozinho, sem carregar o texto do prompt anterior.

Qualificação na release limpa `0.1.0-native.223b001919e9.eba8177545e8`
(Bun 1.4.2, commit `223b001919e9`, árvore limpa), em
`/tmp/positronic-native-tui-stall-3i1m8h5m/result.json`: zero falhas. O teto
de 15 s fechou a ferramenta em 15,0 s; o prompt seguinte foi desenhado durante
o turno preso; a tela de permissão apareceu 0,79 s depois do prompt e uma
confirmação bastou; o `read` ficou `completed`; os quatro prompts entraram
como `steer` separados.

Um defeito do próprio harness foi corrigido no caminho: o proxy dos fixtures
usava `response.read(4096)`, que bloqueia até juntar 4096 bytes e prendia o
quadro pequeno do evento de permissão. Com `read1` o evento chega na hora.
Uma sonda SSE no fixture mediu a entrega do servidor em 0,08 s, o que separa
o atraso do harness do atraso do produto.

### Bloco 2 — Release, instalação e qualificação operacional

Depende de autorização explícita do Bill para a instalação e para o turno
operacional. A autorização foi dada no questionário `ask_9933640781ebfe5f78fa9be7`
em 2026-11-24, no escopo do bloco 2.

- [x] Build nativo limpo com Bun 1.4.2, em diretório de saída único fora
      do checkout, a partir da árvore depois do bloco 0. Revisar
      `build.json`, o registro de build e a versão antes de instalar.
- [x] Procedimento do Plano 3: inspecionar a unit e as sessões ativas,
      parar o serviço, instalar a release explícita com o HOME e os
      caminhos já configurados, iniciar e confirmar versão, health e a
      linha de base MCP.
- [x] Turno operacional curto com ferramenta que volta ao ocioso, prompt
      seguinte admitido, `/sessions` com a sessão V2 acima da atividade mais
      antiga e reabertura com a parte de ferramenta. Não reenviar os prompts
      presos de 2026-11-22.
- [x] Se a 0044 exigir permissão real na máquina, um `read` de caminho
      externo com a tela presente e respondida.

O build limpo saiu de `/tmp/positronic-native-20261124T210756Z/release`,
com Bun 1.4.2, commit `2740b3136177`, árvore limpa (`dirty: false`) e versão
`0.1.0-native.2740b3136177.aa9cb39e1b95`. O `build.json` traz
`architecture linux-x86_64`, `nativePlacement loopback-tls` e os requisitos de
host conferidos.

Antes de instalar, a unidade e a base foram inspecionadas: serviço `active`
desde 13:41, PID 1033, `NRestarts=0`, HOME `/home/bill/.positronic`, projetos
`/home/bill`, configuração `positronic/opencode.example.jsonc`, opt-in de
journal já configurado e ponte de executor e chave de autoridade preservadas.
A base operacional não tinha entrada pendente em `session_input` e nenhuma
sessão em trabalho; o heartbeat interno foi o único registro recente e não foi
tocada. Três servidores de fixture órfãos do `/tmp` foram encerrados antes da
instalação.

A instalação foi feita pelo instalador do Plano 3, com a release explícita, o
HOME e os caminhos já configurados e `--journal-okf`, sem `--enable` e sem
`--linger`. O instalador criou o backup
`/home/bill/.local/state/positronic/backups/native-vsh9yxht`. Depois da
subida: `positronic --version` reporta
`0.1.0-native.2740b3136177.aa9cb39e1b95`, o health do serviço responde com a
mesma versão e `healthy: true`, o serviço está `active` com `NRestarts=0` e a
linha de base MCP é idêntica à anterior — `agentmail`, `deep-research`,
`weather` e `osm` `ready`, `khan-calendar` e `notes` `not-started`, com os
quatro contêineres gerenciados de pé. A configuração preservou `home`,
`projects`, `opencodeConfig`, `port`, `profile`, `database`, `engine`, `bridge`,
`policyAuthorityKey`, `placement` e o opt-in de journal.

A qualificação operacional usou a TUI real anexada ao servidor em execução,
com o modelo real e o HOME operacional, dirigindo a tela por um pty e
confirmando cada passo na base operacional. A sessão
`ses_2438906cc72e46b38abce39de42ec40a`, no diretório
`/home/bill/Projects/alternative-positronic`, com o modelo
`minimax/MiniMax-M3.1-Flash`:

- Um `bash` com `echo` concluiu com estado `completed` e o turno terminou; o
  compositor voltou a aceitar entrada e o turno seguinte constou como ocioso.
- O prompt seguinte foi admitido como `steer` com o texto exato e recebeu
  resposta do modelo, o que prova a admissão depois do fechamento da
  ferramenta.
- A lista de sessões, aberta pelo paleta de comandos (`ctrl+p`, “Switch
  session”), mostrou a sessão V2 no grupo “Today”, acima da atividade mais
  antiga da lista.
- A reabertura da sessão pelo `--session` exibiu a parte de ferramenta.
- A permissão V2 apareceu na tela com `Allow once`, `Allow always` e `Reject`;
  uma confirmação bastou, o `read` de caminho externo ficou `completed` e o
  modelo reportou a leitura concedida.

Evidências: `/tmp/positronic-operational-qualification-183029.json` (turno,
prompt seguinte e reabertura) e
`/tmp/positronic-operational-qualification3-184855.json` (lista de sessões e
permissão), com as transcrições de tela em
`/tmp/positronic-operational-screen-183029.log` e
`/tmp/positronic-operational-screen3-184855.log`.

O que a qualificação não cobre: a ligação de submit da colagem foi corrigida
e testada no checkout e está na release instalada, mas o turno operacional não
a exercita com uma colagem real, porque o modelo da máquina não recebeu uma
colagem durante a janela da qualificação. A parte de edição e exclusão de
marcadores com offsets possivelmente obsoletos permanece com a issue 0048.

### Bloco 3 — Fechamento dos registros

- [x] Atualizar os critérios da issue 0043 e o seu status, a issue 0044 com
      a resposta na tela, o plano 12 com a correção do bloco 0 e o índice
      de planos.
- [x] Gravar o resultado final neste plano, incluindo os limites do que
      continua sem qualificação, e encerrar o plano pelo procedimento de
      encerramento.
- [x] Commitar e empurrar `main` quando Bill pedir.

### Dependências e limites

| bloqueio | pendência | depende de |
|---|---|---|
| Bloco 0 | typecheck quebrado na TUI | nada; é pré-existente em `main` desde `a45008bd21` |
| Bloco 1 | fixture da condição inicial | bloco 0 não é estritamente necessário, mas o build do bloco 2 leva a correção |
| Bloco 2 | release e turno operacional | autorização do Bill; release instalada hoje é `ca37a60ee1c6`, 8 commits atrás do `HEAD` |
| Bloco 3 | fechamento documental | blocos 0 a 2 |

Limites conhecidos: o fixture usa LLM falso e HOME descartável, então não
qualifica o modelo real; a release do bloco 1 é de árvore suja e não é
instalável; o defeito do bloco 0 tem a parte de edição e exclusão de
marcadores com offsets possivelmente obsoletos, que permanece com a issue
0048.

## Resultado final — 2026-11-24

O plano fecha com os quatro blocos executados e a release
`0.1.0-native.2740b3136177.aa9cb39e1b95` instalada e qualificada na máquina
operacional.

O que está resolvido:

- A condição inicial da issue 0043 está reproduzida e separada: a ferramenta
  que não retorna segura o drain e a projeção não perde um fechamento, porque
  o fechamento não existe. O teto de settlement fecha a ferramenta de forma
  durável e o prompt seguinte entra depois.
- A admissão do prompt seguinte, a atividade V2 da linha de sessão, a
  reidratação das partes de ferramenta e a linha do assistente com agente,
  duração e tokens estão no checkout, em fixture e na release instalada.
- A permissão V2 aparece na tela da TUI e a resposta pelo endpoint V2
  conclui a ferramenta; isso vale no fixture e na máquina.
- A ligação de submit da colagem foi corrigida: a captura das partes de texto
  não filtra mais antes da extração dos ranges, e o marcador `[Pasted ~N
  lines]` chega ao modelo expandido.

O que continua sem qualificação:

- A edição e a exclusão de marcadores com offsets possivelmente obsoletos
  permanecem com a issue 0048.
- O turno operacional não exercitou a colagem com texto colado de verdade; a
  correção da ligação está no teste do caminho de submit e na release
  instalada, sem repetição da colagem na máquina.
- A causa histórica do `read` que não retornava em 2026-11-22 não é
  reidentificada: o registro observa o sintoma e a separação entre bloqueio e
  perda de conclusão, não a causa da machine.
- Três falhas pré-existentes da suíte da TUI continuam registradas como
  dívida no plano 12.
- A sessão nova da implantação operacional abre sem provedor selecionado e o
  operador precisa escolher um modelo em `/models` antes do primeiro prompt.
  É o comportamento vigente do produto, não um defeito deste plano, e vale
  para o plano 12.

O plano 12 permanece ativo com os critérios 0045, 0046 e 0047; a etapa 6 dele
ainda tem um item de release instalada em aberto, que este plano não
qualifica.


