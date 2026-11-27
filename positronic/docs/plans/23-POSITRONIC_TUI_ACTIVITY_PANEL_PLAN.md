# Plano 23 — Painel de atividades da TUI

**Planejado.** Abrir a atividade da sessão a partir do rodapé com navegação por teclado. Entregar primeiro leitura de agenda e goal e acrescentar fontes e ações à medida que seus contratos de servidor forem verificados. Usar o Plano 20 para a integração visual e o resolvedor de destino do Plano 21 para abrir sessões. [Referência de interação upstream](https://github.com/anomalyco/opencode/pull/64972)

## Fontes e dependências

| Fonte | Disponível no checkout e trabalho de integração |
| --- | --- |
| Agenda de prompt | Reusar a leitura de runs por nome que o Schedule Workshop já usa. Correlacionar por `scheduleID`, `run.id` e pelos IDs de sessão, mensagem e pai/filha do recibo quando presentes. Um alvo V2 atual identifica o pai e o dispatcher cria uma filha por ocorrência. Para listar pela sessão, pedir uma consulta com escopo e limite explícitos ou mostrar um atalho para o Workshop enquanto a consulta existir apenas por agenda. Qualificar novamente o fluxo de nova ocorrência V2 depois da integração com o Plano 19. [Plano 15](15-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) · [Adaptador do Workshop](../../../packages/tui/src/feature-plugins/positronic/schedules/api.ts) |
| Comandos fixos | Reusar o histórico da agenda e mostrar no contexto do projeto quando pertinente. O job é dono `schedule`, usa o ID do run e executa sem inbox ou sessão dona. O cancelamento existente pertence à agenda e já tem operação HTTP e CLI. O Workshop atualmente orienta pelo comando CLI. [Plano 18](18-POSITRONIC_SCHEDULE_FIXED_SHELL_PLAN.md) · [Detalhe no Workshop](../../../packages/tui/src/feature-plugins/positronic/schedules/detail.tsx) |
| Goal | Reusar a leitura de status do Goal Workshop para a sessão dona e sua revisão. Mostrar opt-in, espera humana, pausa, limite e resultado conforme a resposta. O Plano 19 faz a revisão do pai aguardar uma delegação ainda ocupando slot. A filha conserva seu próprio escopo de goal e um shell de sessão ativo pode coexistir com a revisão. [Plano 16](16-POSITRONIC_V2_GOAL_CONTINUATION_PLAN.md#registro-de-execução) · [Plano 19](19-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md#etapa-6--integração-com-a-agenda-e-o-goal) · [Apresentação no Workshop](../../../packages/tui/src/feature-plugins/positronic/goals/presentation.ts) |
| Inbox | O V2 persiste admissão, promoção e disposição e já expõe eventos duráveis no histórico por sequência. Verificar se esses eventos permitem reconstruir a fila com cobertura suficiente após abrir a TUI no meio de um drain ou reconectar. Se faltarem uma leitura inicial completa ou limites adequados, integrar uma consulta autorizada e limitada do estado atual no servidor. Usar `sessionID` e message ID, modo `steer` ou `queue` e origem disponível. Substituir o `QUEUED` inferido da transcrição V2, preservando a compatibilidade do legado. [Histórico V2](../../../packages/protocol/src/groups/session.ts) · [Inbox](../../../packages/core/src/session/input.ts) · [Rótulo atual](../../../packages/tui/src/routes/session/index.tsx) |
| Shell da sessão | O Plano 17 fornece `shell_job` e `shell_job_cancel` ao modelo V2 da sessão dona, usando job ID e Location. Falta operação de observação para a TUI. Projetar leitura autorizada a partir do recibo e qualificar o cancelamento pelo mesmo dono antes de expor a ação. [Plano 17](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md#fase-5--consulta-cancelamento-e-entrega-à-sessão) · [Ferramentas](../../../packages/core/src/tool/bash.ts) |
| Subagentes V2 | `SessionDelegation` e `task_wait` dão ao pai vínculo, recibo e resultado durável. Uma relação `parentID` permite navegação quando autorizada. A consulta de estado e o cancelamento da delegação geral ainda precisam de operação para o cliente e prova pela composição de `opencode serve`. A delegação emitida por agenda remete ao run dono. [Plano 19](19-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md#registro-de-execução) · [Serviço de delegação](../../../packages/core/src/session/delegation.ts) |

## Implementação por fases

Preparar os contratos e as fixtures de fonte ao iniciar este plano, na [ordem de execução da TUI](README.md#ordem-de-execução-e-integração). A primeira entrega cobre agenda e goal em leitura. Qualificar as demais fontes e ações individualmente com o servidor.

### Fase 1 — Protótipo e leitura de agenda e goal

- [x] Prototipar o painel em fixture e ligar as leituras de agenda e goal que já têm consumidores. Mostrar o escopo de sessão ou projeto e distinguir lista vazia, fonte indisponível e estado desatualizado. Usar consultas limitadas no servidor, com autorização e Location verificadas. Evitar consultar o histórico de todas as agendas para abrir um painel de sessão.

**Critérios de conclusão**

- [x] Preparar fixtures de lista vazia, erro de fonte e estado desatualizado, com navegação de teclado e indicação de escopo.
- [x] Qualificar a leitura de agenda e goal pelo servidor e usar o atalho para o Workshop enquanto faltar consulta de runs por sessão.

Execução no checkout sobre `999cac7c2f`, com Bun 1.4.2 e OpenTUI 0.9.9: a
rota `/activity-panel` abre pelo rodapé da sessão e por `ctrl+shift+v`, e
mostra um escopo por vez. O escopo da Fase 1 é o da sessão; o escopo de
projeto ainda não está ligado e a rota sem sessão diz isso em vez de adivinhar.

As duas fontes leem o contrato publicado e nada mais. Agenda: a lista de
agendas é filtrada pela sessão antes de qualquer histórico, e só as agendas
da sessão têm o histórico lido, com `limit` explícito e o `directory` da
sessão na consulta. Goal: a leitura por sessão do Goal Workshop. A
correlação do pai é o alvo V2 e, no legado, o `sessionID` da agenda. O
painel nunca lê o histórico das agendas que não pertencem ao escopo, e
declara quantas entradas ficaram de fora quando o teto de leitura corta
algo. O painel só lê: abrir, fechar, recarregar e mover a seleção não
revisa, promove, acorda nem gera nada.

Os três estados que o operador precisa distinguir são derivados: lista
vazia, fonte indisponível e estado desatualizado, com a última leitura
datada e a falha visível. O atalho para o Workshop substitui a consulta de
runs por sessão enquanto ela não existir; `w` abre o Schedule Workshop e
`g` o Goal Workshop, e `↵` abre o workshop da entrada selecionada.

Evidência no checkout: `bun test test/feature-plugins/positronic/activity-panel.test.tsx`
(14 testes) cobre a derivação de estado, a correlação das agendas da sessão,
o teto e a Location da consulta, as fixtures de lista vazia, erro de fonte e
estado desatualizado, a indicação de escopo, a navegação de teclado e a
ausência de mutação; `bun test` do pacote (938 testes), `bun typecheck`, o
catálogo regenerado e `bun run check:arch` passaram. A fixture do painel
registra as alternativas de tecla, que o app expande pelo registro de
bindings por vírgula.

Qualificação pelo servidor no checkout: `opencode serve` com HOME isolado
respondeu 200 a `GET /experimental/positronic/schedule` (com e sem o
`directory` que a TUI envia), a
`GET /experimental/positronic/schedule/:name/runs?limit=10&directory=...` e a
`GET /experimental/positronic/goal/:sessionID`. A lista expôs o
`sessionID` legado de uma agenda apontada para a sessão, o campo que a
correlação do painel lê. Limite: o alvo V2 exige projeto registrado e a
troca de projeto da sessão respondeu 403 ao cliente não ligado, então a
correlação do pai V2 ficou por fixture; o ciclo do alvo V2 no servidor tem
cobertura própria.

Pendências: a Location da leitura de agenda é a `directory` da sessão e a
Location do objetivo, a sessão dona; o escopo de projeto, a consulta de
runs por sessão e as demais fontes e ações ficam para as fases seguintes.

### Fase 2 — Correlação e integração das fontes

- [x] Apresentar admissão, promoção, execução e desfecho conforme a evidência de cada fonte. Evitar contar uma ocorrência, sua entrada e sua filha como trabalhos independentes. Correlacionar pelos IDs de origem e manter os links para os detalhes. Mostrar separadamente o estado do run, do processo ou da delegação quando puderem divergir. Um retorno de ferramenta, sessão ociosa ou cancelamento solicitado pode coexistir com trabalho pendente. Expor apenas os campos e recortes necessários ao operador. Abrir o painel e seus detalhes é uma operação de leitura.

**Critérios de conclusão**

- [x] Exercitar a identidade da ocorrência e de sua filha com estados divergentes e conferir a navegação autorizada para cada destino.
- [x] Qualificar a reconstrução do inbox após abertura tardia e reconexão. Integrar a consulta limitada se os eventos forem insuficientes.
- [x] Qualificar a leitura autorizada do shell pelo recibo e da delegação geral pelo vínculo e pela Location antes de habilitar cada fonte.

Execução no checkout sobre `fc5f716a57`, com Bun 1.4.2 e OpenTUI 0.9.9: a
fonte da agenda deixou de ser uma lista de ocorrências e virou a fonte de
trabalho do painel. O painel lista **um trabalho por linha**, e as fontes
contribuem facetas dessa linha em vez de linhas próprias.

A correlação é por identidade de origem. A ocorrência vem do recibo da
agenda (`scheduleID` e `runID`); a entrada traz a mesma origem em
`SessionInput.Origin`; a filha da agenda carrega a mesma origem no recibo
da delegação. Uma entrada ou uma delegação que nomeiam a mesma ocorrência
entram como faceta dela; o que não casa fica na sua própria linha, e a
painel mostra só a evidência que tem. Assim a ocorrência, a entrada e a
filha deixam de ser três trabalhos contados três vezes.

Os estados ficam separados por faceta. O detalhe mostra o ciclo de vida
(admissão, promoção, execução e desfecho), cada fase com a evidência da
fonte que a relata e a marcação de "sem evidência" quando nenhuma fonte a
relata, e mostra o estado do run, da entrada, da filha e do processo em
linhas próprias. A divergência é mostrada, não resolvida: um run
terminado com a filha ativa, um cancelamento pedido com o trabalho
seguindo e um processo em dúvida ao lado de um run completo são estados
reais. `↵` abre a sessão filha quando o trabalho tem uma, e a filha vive
na mesma Location da sessão lida, então a navegação fica no escopo
autorizado; sem filha, `↵` abre o workshop que dona a evidência.

O servidor ganhou uma leitura limitada da sessão,
`GET /experimental/positronic/session/:sessionID/activity`, que devolve as
entradas que a sessão ainda deve, as que ela já assentou, as delegações
que ela possui e os processos de shell que ela possui, com o total de
cada lista para o painel declarar o que o teto deixou de fora. Os
delegação e os processos são lidos com autorização: a delegação pelo
vínculo do pai e pela Location da sessão, o processo pelo recibo, com o
dono e a Location conferidos. A leitura não promove, não dispõe, não
acorda e não gera nada.

Os eventos duráveis não bastam para reconstruir a fila. O histórico é
lido para frente a partir de um cursor, então uma entrada admitida há
muito e ainda pendente fica atrás das páginas mais novas; por isso a
reconstrução do inbox é uma consulta de estado, limitada e com totais, e
não a releitura do histórico. A sessão que abre o painel tarde lê a fila
pendente inteira, e uma leitura que falha mantém as entradas anteriores
como vista desatualizada.

Evidência no checkout: `bun test
test/feature-plugins/positronic/activity-panel.test.tsx` (22 testes)
cobre a dobra da ocorrência com a entrada e a filha numa linha só, a
linha própria do que não casa, os estados divergentes e a marcação da
divergência, o ciclo de vida com as lacunas nomeadas, a navegação para a
sessão filha, a leitura limitada da sessão e a ausência de mutação;
`bun test` do pacote TUI (946 testes), `bun typecheck` nos três pacotes
afetados e o `bun test test/session-input-read.test.ts` do core
(2 testes, a separação entre pendente e assentado e a honestidade do
total com o teto) passaram.

Qualificação pelo servidor no checkout: `opencode serve` com HOME isolado
respondeu 200 a `GET /experimental/positronic/session/:sessionID/activity`
com a sessão V2 e com a sessão legada, 404 para sessão inexistente e 400
para `limit` fora de 1 a 50. O recibo de shell apareceu na leitura
apenas para a sessão dona e apenas na Location dela: um recibo de outra
sessão e um recibo da mesma sessão em outra Location ficaram de fora. A
leitura de delegação pelo vínculo e pela Location tem cobertura própria
no core (`SessionDelegation.list`).

Limites: a admissão de uma entrada V2 viva não pôde ser exercitada
porque `POST /api/session/:sessionID/prompt` responde 500 com `Unbound
layer node: @opencode/v2/SessionExecution`, a pendência já registrada no
Plano 22 e visível no mesmo grafo no teste de `LocationServiceMap` do
core. A separação entre pendente e assentado e a leitura do recibo de
shell foram qualificadas no core e no servidor; a fila V2 pendente e uma
filha de delegação viva não puderam ser observadas neste checkout. A
consulta de runs por sessão, o escopo de projeto e as ações por fonte
continuam para as fases seguintes.

### Fase 3 — Ações por fonte e confirmação de desfecho

- [ ] Habilitar ações por fonte após verificar a operação e reler o estado pela identidade original. A rota de cancelamento de agenda atual pode devolver `delegation cancelled` mesmo após ignorar uma falha de `SessionDelegation.cancel`. Corrigir e qualificar esse contrato no produtor antes de ligar o botão para uma filha da agenda. Usar o estado confirmado do run e da delegação para mostrar o desfecho, inclusive após resposta perdida. Para shell fixo, conservar a regra de fechamento do slot do Plano 18. [Handler de cancelamento](../../../packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)

**Critérios de conclusão**

- [ ] Exercitar o cancelamento de shell fixo pela agenda e confirmar o fechamento do slot conforme o Plano 18.
- [ ] Qualificar cancelamento de shell de sessão e de delegação geral na respectiva operação do servidor antes de expor cada ação.
- [ ] Exercitar falha de cancelamento de filha da agenda e perda de resposta, confirmando o desfecho pela identidade original.

## Fase 4 — Verificação e recuperação

- [ ] Demonstrar cada fonte pelo consumidor de produto contra `opencode serve`. Exercitar reconexão e resposta atrasada após troca de sessão ou projeto, falha de leitura, ausência de histórico suficiente, autorização em outro escopo e duas TUIs cancelando o mesmo item quando houver ação. Verificar que abrir, fechar e reconectar o painel preservam entradas, processos, contabilidade e slots, sem disparar revisão, promoção, wake ou spawn.
- [ ] Rodar testes focados e `bun typecheck` nos packages afetados com Bun `1.4.2`. Registrar mudanças de contrato no plano que possui a fonte e aplicar a [geração de cliente correspondente](README.md#contratos-e-verificações-em-comum).

## Registro de execução

Pendente. Registrar por fonte a interface efetivamente usada, estados expostos, ações suportadas e evidência de fixture e servidor. O fechamento de um plano produtor, por si só, deixa a integração da TUI por verificar.

Marcar cada caixa após verificar o item. Registrar abaixo da fase a revisão avaliada, o ambiente, a evidência e as pendências observadas.
