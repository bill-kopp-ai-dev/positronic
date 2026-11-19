# Plano 7 — Restaurar o chat da TUI nativa (Issue 0041)

**Prioridade máxima.** Começar por este plano. O número 07 é o identificador no índice.
**Estado em 2026-11-19.** Diagnóstico confirmado para a divergência de
catálogo. A qualificação do chat padrão segue pendente nas etapas 6 a 8.
Ver [issue 0041](../issues/0041-native-tui-chat-provider-requests-fail.md).

## Objetivo e limites

Restaurar o chat iniciado com `positronic` na instalação nativa. A TUI deve
enviar o modelo selecionado, receber e mostrar a resposta em streaming e
exibir um erro acionável quando a seleção ou a chamada falhar. A prova final
é uma nova TUI usando a release nativa instalada e o serviço
`positronic-broker-native.service`.

Usar `opencode serve` como autoridade e preservar o HOME, as credenciais,
as sessões e os servidores MCP. O [Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md)
fornece o procedimento de release e a baseline de integração. A
[issue 0037](../issues/0037-server-oom-leaves-launcher-connection-refused.md)
acompanha memória em paralelo. Usar o retorno para uma release **nativa**
anterior se for preciso recuperar a instalação.

**Autorização de chamadas reais — Bill, 2026-11-19.** Estão autorizadas
chamadas API reais, curtas e necessárias para testar o agente `positronic`
durante esta investigação da issue 0041. O custo baixo dessas chamadas é
aceito e justificado pela gravidade do defeito. Esta autorização cobre os
testes do agente descritos neste plano; não amplia o escopo para operações de
produção, publicação ou uso fora desta investigação. Registrar provider,
modelo, resultado e custo observado quando disponível, sem registrar prompts,
tokens, cabeçalhos ou outros segredos.

## 1. Confirmar ambiente e preparar a reprodução

- [x] Correlacionar launcher, unit efetiva, binário do processo, versão
  servida, release instalada, endpoint do attach, diretório do attach,
  HOME e banco efetivo. Usar a release registrada na issue como referência
  histórica e confirmar a identidade atual antes dos testes.
- [x] Confirmar health autenticado e registrar readiness MCP, uso de memória
  e contadores de OOM no início e no fim da rodada. Correlacionar mudanças
  com o horário das falhas.
- [x] Conferir precedência de configuração no contexto da sessão, diretórios
  de runtime e origem das credenciais por provider. Comparar com a auditoria
  do HOME por metadados e registros de backup. Inspecionar presença e tipo
  de credencial sem exibir seu valor. Só restaurar um arquivo se a diferença
  observada explicar a falha e a restauração estiver no escopo autorizado.
- [x] Reconciliar o estado dos testes anteriores por ID e usar sessões novas
  para a reprodução. Preparar fixture com HOME temporário, configuração
  mínima, credenciais fictícias e endpoint HTTP local controlado. Localizar
  primeiro os caminhos equivalentes na revisão instalada e no checkout.

**Saída esperada.** Baseline identificada e ambiente isolado capaz de receber
uma solicitação pela TUI sem usar credenciais reais.

### Observação parcial — 2026-11-19, 08:55–09:00 -03

- A unit efetiva está ativa, sem drop-ins ou reinícios, com PID 63271 executando
  `opencode serve --hostname 127.0.0.1 --port 4096` da release
  `619dc04e5b185fcf194318ead0e96741d552ffd3bd9c35d13c381242b6b2c251`.
  Launcher, configuração e health autenticado indicam versão
  `0.1.0-native.d08d347e4f2a.f6e043024e1e`; o build registra commit
  `d08d347e4f2a7766f36610e03646ee010723419c` e SHA-256 do binário
  `4a9c639b88e187eab520a3f9a1b24ae6697af8bd646671ece218c4141d5454ee`.
  Não havia processo TUI attach no momento da inspeção. O diretório e endpoint
  do attach anterior são evidência histórica da issue, não observação atual.
- A configuração nativa aponta HOME `/home/bill/.positronic`, projetos
  `/home/bill`, banco `runtime/data/opencode/opencode-positronic-oci.db` e
  `positronic/opencode.example.jsonc` como configuração explícita. Health
  retornou saudável; readiness MCP degradada, com `notes` e `khan-calendar`
  não iniciados e os outros quatro prontos. Memória da unit passou de
  3.401.207.808 para 3.419.701.248 bytes; pico 4.936.507.392 bytes e
  contadores `oom`/`oom_kill` iguais a zero na leitura inicial. A issue
  contém os horários e resultados anteriores; não se estabeleceu causalidade.
- Metadados: `auth.json` tem modo 600 e alteração em 14/11; configuração
  runtime tem modo 600 e alteração em 21/10. Não foram expostos valores nem
  restaurados arquivos. A comparação completa de precedência, credenciais e
  backups permanece pendente.
- Os testes existentes `positronic/tests/native-attach-smoke.py` e
  `packages/core/test/session-runner.test.ts` oferecem referências de PTY e
  modelos fictícios, respectivamente. Ainda não constituem a fixture de chat
  com endpoint HTTP controlado exigida aqui. Falta reconciliar os inputs por
  ID, preparar e executar essa fixture e coletar health, MCP e OOM no fim da
  rodada completa. Nenhum item da etapa foi marcado concluído.

### E1 concluída — 2026-11-19, 11:59–12:01 -03

- A consulta somente de metadados reconciliou os cinco inputs da issue: os
  dois IDs da sessão `ses_238eadb86fd946e28ae6c54742f0dbc1` foram admitidos e
  promovidos como `openai/gpt-6-luna`; os três da sessão
  `ses_5ca65425cc2a477cafbcbd38ad6e5881` foram admitidos e promovidos como
  `minimax/MiniMax-M3`. As mensagens de assistente persistidas na segunda
  sessão também carregam MiniMax. Não houve reenvio de prompt nem leitura de
  conteúdo dos inputs.
- A unit estabelece `OPENCODE_CONFIG` para
  `positronic/opencode.example.jsonc`. Ele e a cópia em
  `runtime/config/opencode/opencode.jsonc` têm o mesmo SHA-256
  `a7ec1b1a…c1f700a`; nenhum fixa modelo, provider ou base URL. As credenciais
  vêm de `runtime/data/opencode/auth.json`, privado (0600); foram verificados
  apenas nomes de providers presentes, nunca valores. Os backups nativos
  preservados de 20/10 e 04/11 apontam ao mesmo HOME, projetos e configuração;
  diferem somente nas releases históricas e não mostram alteração que explique
  as falhas. Nenhum arquivo foi restaurado.
- A fixture pronta para a reprodução é
  `packages/opencode/test/server/httpapi-sdk.test.ts`, auxiliada por
  `test/lib/test-provider.ts` e `test/lib/llm-server.ts`. Ela cria HOME e
  diretório temporários, injeta configuração mínima com chave fictícia,
  registra `test/test-model` e inicia endpoint OpenAI-compatível em
  loopback aleatório. O cenário `matches generated SDK prompt streaming
  through fake LLM` cria sessão nova, envia o contrato HTTP usado pelo attach,
  confirma uma chamada ao endpoint, o modelo recebido e texto streaming tanto
  na resposta quanto no estado persistido. `httpapi-session.test.ts` prova em
  separado admissão, promoção e retry exato do input V2. A fixture não abre o
  renderer OpenTUI em um PTY; ela prova a fronteira TUI/attach–servidor que
  será correlacionada na etapa 2.
- Verificação executada a partir de `packages/opencode`:
  `bun test test/server/httpapi-sdk.test.ts test/server/httpapi-session.test.ts`
  (39 pass, 0 fail) e `bun run test:httpapi` (coverage, auth e effect,
  concluídos). A primeira tentativa no sandbox falhou antes dos testes porque
  a política impediu `listen`; a repetição autorizada fora do sandbox passou.
- Encerramento da rodada instalada: health autenticado saudável, PID 63271,
  sem restart; memória atual 3.355.619.328 bytes, pico inalterado
  4.936.507.392 bytes, e todos os contadores OOM permaneceram zero. MCP segue
  degradado somente por `notes` e `khan-calendar` não iniciados; agentmail,
  deep-research, weather e osm estavam prontos. Essa fixture isolada não
  exercitou o serviço instalado nem credenciais reais.

## 2. Seguir a seleção do modelo até o request

- [x] Em uma nova TUI, selecionar um modelo explícito e enviar um prompt
  curto em sessão nova. Em fixture, também trocar de provider numa sessão
  já aberta e repetir a coleta após reabrir a sessão. Comparar o modelo
  mostrado no seletor e no prompt com o capturado no envio, o payload de
  criação/admissão, o modelo do input durável, o modelo resolvido e o destino
  HTTP. Usar o mesmo diretório e Location nos pontos comparados.
- [x] Partir de `packages/tui/src/component/dialog-model.tsx` e
  `packages/tui/src/component/prompt/index.tsx`, seguir a rota efetiva
  de sessão até a admissão V2 e a resolução em
  `packages/core/src/session/runner/model.ts`. Verificar se o histórico,
  a seleção por agente, a reabertura ou um default da sessão sobrescrevem
  a escolha explícita. Procurar o primeiro ponto em que os IDs divergem.
- [x] Registrar timestamp, versão, sessão, ID de input/mensagem, modelo
  escolhido, admitido e resolvido, e se houve tentativa HTTP. Separar
  admissão, promoção, execução e entrega dos eventos à TUI. Após perda de
  resposta, consultar o input original e seu resultado antes de qualquer
  reenvio. Preservar a semântica de retry exato e evitar repetir chamadas
  cujo resultado esteja incerto.

**Saída esperada.** Evidência de que a escolha chega ao runner, ou reprodução
do primeiro ponto de perda. Aplicar a mesma correlação a Moonshot e Kimi
caso sejam os providers dos testes relatados.

### E2 concluída — 2026-11-19, 12:00–12:15 -03

- Uma TUI nova da release instalada foi aberta com a seleção explícita
  `openai/gpt-6.2-sol` e enviou um prompt curto em
  `ses_576bd7197ad54326956705277e2fee03`. A sessão persistida contém
  `openai/gpt-6.2-sol`, e o input
  `msg_52ef46493d7b49afa6c156dae3ba9ff6` foi admitido (sequência 1) e
  promovido (sequência 2). A consulta autenticada, sem conteúdo de prompt,
  encontrou somente `prompt.admitted`, `prompted` e a atualização de título:
  não houve evento de início de step, modelo resolvido, tentativa HTTP,
  mensagem de assistente, tokens ou custo. A seleção chega à criação e à
  admissão durável. A correlação posterior com o log da aplicação, registrada
  na etapa 3, confirmou que o executor rejeitou o modelo antes da chamada HTTP.
- A troca em sessão existente perde a seleção antes do runner. Em
  `dialog-model.tsx`, `onSelect` chama somente `local.model.set(...)`.
  Em `prompt/index.tsx`, o POST V2 de prompt envia `id`, `prompt` e `resume`,
  sem modelo, provider ou variante. O contrato do endpoint aceita modelo como
  campo opcional, mas a TUI não o fornece; e `PATCH /session/:id` não aceita
  modelo. Embora o núcleo ofereça `SessionV2.switchModel`, nenhum dos caminhos
  da TUI/HTTP usados aqui o chama. Portanto, trocar o seletor numa sessão já aberta não
  pode alterar `session.model`, o modelo resolvido nem o destino HTTP. Essa é
  a primeira divergência comprovada e explica por que uma troca visível pode
  continuar usando o provider anterior.
- A rodada usou uma sessão nova e IDs inéditos e não repetiu requests de
  resultado incerto. A automação PTY não recebeu renderização estável do
  diálogo de troca na segunda abertura, portanto a conclusão de troca vem do
  traço completo do caminho executado e dos contratos tipados, não de uma
  alegação de renderização manual. A nova sessão efetivamente criada pela TUI
  estabelece a metade criação/admissão dessa correlação. Moonshot e Kimi
  permanecem para a qualificação posterior, depois da correção da propagação
  da troca e da investigação da falta de execução desta sessão.

## 3. Diagnosticar resolução, transporte e resposta

| Evidência | Verificação e decisão |
|---|---|
| `ModelUnavailableError` para `openai/gpt-6-luna` | Comparar inventário com elegibilidade efetiva no runner, considerando credencial, catálogo, API suportada e modelo explícito. Se o modelo estiver indisponível de forma legítima, validar erro claro e escolher explicitamente um modelo OpenAI elegível para a prova positiva. Se for elegível, corrigir a divergência. |
| MiniMax chegou ao executor e retornou `HTTP transport failed` | Em `packages/llm/src/route/executor.ts`, preservar causa técnica sanitizada e distinguir falha de DNS, conexão, TLS, timeout, cancelamento e resposta HTTP. Inspecionar endpoint e configuração efetivos, resolver, CA e contexto do processo nativo. Comparar com o caminho equivalente no host e na fixture. Usar o timeout DNS anterior como pista temporal. |
| Resposta HTTP do provider | Registrar status e código seguro quando disponíveis. Distinguir autenticação, autorização/modelo, limite de conta/taxa e erro do provider. Usar chamadas autenticadas curtas no runner para casos representativos após confirmar seleção e destino. Os GETs anônimos existentes servem como referência de alcance do host. |
| Servidor gera texto e a TUI fica vazia | Seguir eventos e partes persistidas até a assinatura e a renderização do attach. Conferir contexto da sessão, eventos terminais e saída do estado ocupado. |

Preferir campos permitidos explicitamente nos logs. Omitir chaves, tokens,
prompts, cabeçalhos, corpos brutos e parâmetros de URL. Para falhas remotas,
usar categoria, status, código permitido e identificador de correlação seguro.
Se a reprodução inicial exigir instrumentação, começar na fixture e
confirmar que os casos negativos não expõem segredos antes de usá-la no host.

### E3 parcial — 2026-11-19, 10:51–11:11 -03

- A sessão manual `ses_b2ac59ccd8ce4a4ea85e772f6be36fb5` separa dois
  sintomas. O turno MiniMax criou step, texto e encerramento duráveis; o texto
  persistido tem 771 caracteres e nenhum token/custo foi exposto nesta
  consulta. A TUI padrão não exibiu a resposta no teste manual. O commit
  `8c6b4c487` adapta envelopes duráveis `sync` e cobre a renderização de texto
  V2 no transporte da interface `--mini`. A entrega ao renderer da TUI
  padrão exige a reprodução da etapa 7.
- O terceiro input daquela sessão e o input de uma nova sessão MiniMax
  (`ses_722aba01f425424688715d7057907813`) foram admitidos e promovidos, mas
  ficaram sem `step.started`, mensagem de assistente, tokens ou custo no
  estado observado. A causa do primeiro caso foi reconciliada no log abaixo.
  O turno da nova sessão MiniMax ficou inconclusivo, pois a automação PTY
  podia confundir o texto digitado com a resposta e encerrar a TUI cedo.
- A release nativa `0.1.0-native.8c6b4c48731c.23aea5a73aca` foi construída
  com Bun 1.4.2, instalada pelo instalador suportado e está ativa sem
  reinício. O backup anterior é `native-gdseotx7`. Health e a baseline MCP
  permanecem operacionais/degradados nos mesmos dois MCPs não iniciados.
  A qualificação do chat ficou pendente após essa rodada.

### E3 — Correlação com o log da aplicação e o catálogo servido

- O log da aplicação registra `ModelUnavailableError` nas sessões E2 e E5
  que escolheram `openai/gpt-6.2-sol`. Na sessão manual
  `ses_b2ac59ccd8ce4a4ea85e772f6be36fb5`, registra o mesmo erro para
  `openai/gpt-6-luna` e `kimi-code-plan-global/kimi-for-coding`. Nesses
  turnos, o executor promoveu a entrada e rejeitou o modelo antes do HTTP.
- Na release `0.1.0-native.8c6b4c48731c.23aea5a73aca` e na Location
  `/home/bill/.positronic`, os três modelos constam em
  `GET /config/providers`, usado pelo seletor, e estão ausentes de
  `GET /api/model`, que lista os modelos disponíveis no V2. MiniMax M3
  aparece nos dois. A consulta aos metadados encontrou conexões legadas para
  OpenAI, Kimi, Moonshot e MiniMax, e apenas uma credencial V2 de MiniMax
  entre esses providers. Os valores das credenciais ficaram fora da coleta.
- MiniMax M3 teve um turno com resposta persistida na sessão manual e um
  turno posterior com `step.failed` e `HTTP transport failed` na sessão
  `ses_3b560086e18a49989023ec2b8f2a6c4e`. A causa específica do erro de
  transporte segue pendente. A primeira prova a executar é a fixture da
  TUI padrão com um endpoint controlado, conforme a etapa 7.

## 4. Corrigir e verificar no checkout

- [x] Aplicar a correção no primeiro ponto comprovado de falha. Preservar
  a escolha explícita de provider/modelo, rejeitar uma escolha inelegível
  sem troca silenciosa e manter a admissão durável independente da execução.
  Corrigir defeitos independentes em mudanças que possam ser verificadas
  separadamente.
- [x] Exercitar os caminhos afetados com fixture local. Cobrir criação e
  troca de modelo, serialização e promoção V2, resposta em streaming e
  término visível em caso de erro. Para transporte alterado, simular resposta
  HTTP de erro e falha sem resposta, verificando classificação e sanitização.
  Para elegibilidade alterada, provar escolha disponível e rejeição local
  com zero requests para a indisponível.
- [x] Partir de `packages/core/test/session-runner-model.test.ts`,
  `packages/core/test/session-runner.test.ts` e
  `packages/llm/test/executor.test.ts` conforme o delta. Rodar checks e
  typecheck dos pacotes afetados a partir dos respectivos diretórios.
  Se houver alteração de fonte incorporada ou contrato público, cumprir a
  atualização de catálogo, ADR e geração de SDK aplicáveis no AGENTS.md.

**Saída esperada.** Reprodução anterior à correção e evidência de regressão
corrigida no caminho real correspondente. Registrar comandos, resultados
e limitações neste plano.

### E4 concluída — 2026-11-19, 13:20–13:31 -03

- O primeiro ponto comprovado em E2 foi corrigido no checkout. Ao escolher um
  modelo com uma rota de sessão aberta, `dialog-model.tsx` agora faz
  `POST /api/session/:id/model` antes de atualizar o estado local e os
  recentes. A API V2 publica o evento durável `ModelSwitched`, de modo que a
  próxima admissão resolve o provider/modelo explicitamente escolhido. Se a
  troca for recusada ou falhar no transporte, o seletor mantém o modelo
  anterior e mostra erro acionável; não há fallback silencioso. Na Home, onde
  ainda não há sessão, a escolha permanece local e é incluída na criação da
  sessão como antes.
- `dialog-variant.tsx` recebeu a mesma persistência quando o seletor apresenta
  variantes. A troca inicial grava o modelo com variante default; escolher uma
  variante grava uma segunda troca antes de atualizar o estado local. Assim a
  variante visível não pode divergir da variante persistida após erro HTTP.
  A lista da TUI continua filtrada pelo inventário sincronizado, e
  `SessionRunnerModel` mantém a rejeição local para variante/modelo
  explicitamente indisponível, sem request ao provider.
- A regressão HTTP nova usa HOME, credencial fictícia e LLM controlado já
  preparados em E1. Ela cria sessão, persiste a troca V2 para
  `test/test-model`, admite o prompt seguinte e confirma `200/204/200/200` e
  o modelo na projeção da sessão. A fixture de streaming existente no mesmo
  arquivo continua cobrindo criação, request ao LLM falso e texto persistido;
  a nova regressão deliberadamente não exige execução para provar que a
  admissão durável permanece independente dela. Não houve chamada real,
  alteração do serviço instalado ou alteração de credenciais nesta etapa.
- Checks executados: em `packages/tui`, `bun typecheck`; em
  `packages/opencode`, `bun test test/server/httpapi-sdk.test.ts` (19 pass,
  0 fail) e `bun typecheck`; em `packages/core`,
  `bun test test/session-create.test.ts` (20 pass, 0 fail),
  `bun test test/session-runner-model.test.ts` (13 pass, 0 fail) e
  `bun typecheck`. `git diff --check` passou. O delta é TUI e teste de
  integração do fork, sem alteração de fonte incorporada, contrato público,
  schema ou SDK gerado; portanto catálogo, ADR e geração não se aplicam.
- Limite: a causa independente pela qual a sessão real de E2 não iniciou o
  executor, e o diagnóstico/classificação do transporte dos providers, ficam
  na etapa 3. A correção ainda precisa da qualificação na release nativa da
  etapa 5; o checkout não modifica a instalação em execução.

## 5. Qualificar a release nativa instalada

- [x] Com a mudança operacional autorizada, usar o build nativo com o Bun
  fixado pelo script (1.4.2 nesta revisão), diretório de saída único e
  registro de build revisado. Identificar versão, revisão, artefato e release
  nativa anterior para recuperação.
- [x] Conferir sessões, inputs, jobs e ownership antes da parada. Preservar
  a configuração efetiva de HOME, projetos, OpenCode e Journal. Usar o
  instalador do repositório e seu backup consistente, conforme o procedimento
  nativo do AGENTS.md. Reiniciar o serviço e abrir uma nova TUI pelo comando
  habitual para carregar o novo binário.
- [ ] Conferir identidade servida, health, leitura de sessões anteriores e
  baseline MCP. Usar sessões distintas e um turno curto por provider
  confirmado para os casos relatados, incluindo MiniMax e os outros dois
  providers ativos escolhidos por Bill. Correlacionar seleção, admissão,
  execução, texto renderizado e retorno ao estado ocioso. Se a credencial
  OpenAI estiver operacional, usar um modelo elegível para a prova positiva
  e registrar separadamente a disposição de `gpt-6-luna`.
- [ ] Se a release introduzir regressão operacional, reconciliar trabalho
  em curso e usar o procedimento de recuperação nativa com a release
  anterior e o backup do instalador. Conferir ownership, health e estado
  preservado depois da recuperação. Manter a issue aberta se o fluxo de chat
  continuar sem prova na release instalada.

### E5 executada — 2026-11-19, 13:35–13:48 -03 — qualificação bloqueada

- A candidata limpa foi construída a partir de `5bf0d8810f147aa03d6cae296e42565ac465e3c6`, árvore limpa, com Bun oficial 1.4.2 isolado em `/tmp`. O record identifica a versão `0.1.0-native.5bf0d8810f14.dc9b3b0bb8c1`, árvore de fontes `dc9b3b0b…9ce461` e binário SHA-256 `6cecb873…bd658`; o diretório de build único é `/tmp/positronic-issue0041-native-20261119T133500Z`. A release anterior era `0.1.0-native.d08d347e4f2a.f6e043024e1e`, package `619dc04e…2c251`.
- Antes da parada não havia input V2 não promovido, sessão em compactação ou TUI attach aberta. A unidade antiga estava ativa, sem reinício; os quatro filhos `docker start --attach` pertencentes ao reconciliador foram deixados sob o ciclo suportado de parada/recuperação. O instalador foi chamado com o HOME, projetos, configuração e Journal já configurados, criou o backup consistente `/home/bill/.local/state/positronic/backups/native-n2z14ugf` e publicou o package `edb7371…78e23`, preservando banco, perfil Docker, bridge, policy authority e configuração.
- Após reiniciar, `positronic --version`, a unit e health autenticado confirmaram a versão nova, PID 940709 e zero reinícios. As sessões `ses_576bd7197ad54326956705277e2fee03` (rodada E2) e `ses_7b0d2fd5ea6b4f3d91ababdb76a90f12` (rodada E5) foram lidas do banco preservado. A baseline MCP permaneceu igual: agentmail, deep-research, weather e osm prontos; notes e khan-calendar não iniciados.
- A nova TUI pelo launcher habitual abriu uma sessão distinta, persistiu
  `openai/gpt-6.2-sol` e admitiu/promoveu o input
  `msg_e6b9ead834b44d97b505234cd34efd49` (sequências 1/2). O log da
  aplicação confirmou depois a rejeição local registrada na etapa 3.
  A automação PTY encerrou sem verificar o diálogo de troca nem reenviar
  o input. A rodada se limitou a esse modelo.
- A release continua ativa porque health permaneceu saudável, sem OOM, OOM-kill ou reinício. Porém o cgroup atingiu `memory.max` de 5 GiB (`memory.current` cerca de 5,35 GB, `memory.peak` 5 GiB, `max=1527`, `oom=0`, `oom_kill=0`) durante a rodada. A decomposição aponta aproximadamente 740 MiB anônimos e 4,03 GiB de file cache; o processo do servidor tinha cerca de 733 MiB RSS. Isto é risco sob a Issue 0037, não uma regressão causal atribuída ao delta da TUI; manter observação e não alegar qualificação de memória.
- Resultado: a instalação da candidata que contém a persistência de troca
  foi verificada e a seleção na criação de sessão foi preservada. O diálogo
  de troca e a resposta renderizada ficaram pendentes. A correlação
  posterior da etapa 3 encontrou a rejeição do modelo no executor. A
  qualificação do chat e dos providers continua nas etapas 6 a 8.

## 6. Alinhar seletor, credenciais e executor V2

Antes das correções, executar a reprodução isolada descrita na etapa 7.

- [ ] Usar a elegibilidade V2 da Location efetiva da sessão no seletor e
  nos caminhos de seleção automática, recentes, favoritos e reabertura.
  Cobrir criação e troca de modelo em sessão existente. Preservar a seleção
  explícita e aplicar a mesma regra de disponibilidade e API suportada na
  interface e na resolução do runner.
- [ ] Restabelecer as conexões V2 dos providers necessários pelo fluxo
  suportado de integração. Verificar modelo elegível e conexão ativa pelos
  metadados do V2. Preservar o HOME e as credenciais existentes.
- [ ] Fazer o servidor produzir um resultado acionável quando uma seleção
  persistida ficar indisponível ou a preparação falhar antes de
  `step.started`. A TUI deve mostrar o erro e terminar o turno, preservando
  o vínculo com o input durável. Na fixture, provar zero requests remotos
  para uma seleção inelegível e zero fallback silencioso.

## 7. Reproduzir e corrigir o chat na TUI padrão

- [ ] Como primeira prova, combinar a fixture HTTP isolada de E1 com o PTY
  de `positronic/tests/native-attach-smoke.py`. Abrir o caminho de
  `positronic` sem argumentos contra a autoridade isolada, com HOME e
  projeto temporários, credencial fictícia e endpoint HTTP controlado.
  Reproduzir o sintoma antes de alterar o fluxo de entrega.
- [ ] Seguir os eventos V2 do servidor até o estado usado pelo renderer
  padrão e corrigir o primeiro ponto que perde texto ou erro. Confirmar
  uma única chamada com o modelo selecionado, texto parcial seguido de
  texto final e retorno ao estado ocioso. Usar um marcador gerado somente
  pelo endpoint na resposta, ausente do prompt e dos dados iniciais da TUI.
- [ ] Cobrir erros de seleção e transporte no mesmo caminho da TUI.
  No executor HTTP, preservar a categoria sanitizada da falha e o status
  quando disponível. Verificar na fixture a apresentação do erro e o
  encerramento do turno. Registrar o caso MiniMax conforme os sinais
  observados no runtime, sem incluir corpos, cabeçalhos ou segredos.

## 8. Qualificar o chat completo na release nativa instalada

- [ ] Construir a candidata após a prova da etapa 7. Seguir o procedimento
  nativo da etapa 5 para instalar e conferir versão servida, backup, health,
  sessões preservadas e baseline MCP.
- [ ] Abrir uma TUI nova por `positronic` e executar um turno curto em
  sessão nova por provider previsto na etapa 5, com IDs próprios e modelo
  elegível. Correlacionar seleção, admissão, chamada ao provider, texto
  visível e retorno ao estado ocioso. Reconciliar pelo ID original qualquer
  tentativa de resultado incerto antes de considerar um novo envio.
- [ ] Registrar o resultado por provider, a distinção entre erro local,
  HTTP e transporte e o estado operacional ao fim da rodada. Manter a
  issue aberta enquanto faltar a prova de chat na TUI padrão instalada.

## Critérios de conclusão

- [ ] O chat iniciado por `positronic` mostra texto de resposta e termina
  o turno com o provider/modelo selecionado na release nativa identificada.
- [ ] As falhas observadas na issue têm disposição baseada em evidência.
  Trocas de modelo são rastreáveis, e erros de seleção, HTTP e transporte
  são distinguíveis e apresentados à TUI sem exposição de credenciais.
- [ ] As regressões afetadas passam na fixture. Os providers ativos do
  relato passam na instalação ou ficam registrados como bloqueios
  específicos se a validação depender de uma condição externa ainda pendente.
  Um bloqueio que impeça provar a resolução mantém a issue aberta.
- [ ] O plano registra o ambiente, os checks executados, os resultados por
  provider e o efeito sobre a baseline de memória e MCP. A issue e o Plano 3
  apontam para esse registro ao atualizar o estado.
