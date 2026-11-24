# Plano 7 — Restaurar o chat da TUI nativa (Issue 0041)

**Prioridade máxima.** Começar por este plano. O número 07 é o identificador no índice.
**Estado em 2026-11-20.** E1–E8 estão concluídas no checkout, nas fixtures e na
release nativa instalada. E1–E3 reproduziram a
rejeição antes do HTTP e localizaram a perda da atualização ao vivo na TUI
padrão. A causa específica da falha histórica de transporte do MiniMax segue
indeterminada. E4 e E5 registram a persistência e a instalação anterior. E6
alinhou a elegibilidade com o runner V2, verificou a restauração da seleção
durável em build de desenvolvimento e cobriu o resultado durável de falha
de preparação no checkout. Em E7, a entrega ao vivo V2 ao renderer padrão,
a classificação de falha durável e a fixture de qualificação estão
implementadas e commitadas nos itens 1–3. A seleção visual de Beta foi
corrigida pela hidratação do histórico durável. A candidata limpa final passou
os cenários positivos e negativos. E8 também qualificou e instalou uma release
nativa corrigida; evidência e identidade estão nas seções 7 e 8.
Ver [issue 0041](../../issues/closed/0041-native-tui-chat-provider-requests-fail.md).

## Objetivo e limites

Restaurar o chat iniciado com `positronic` na instalação nativa. A TUI deve
enviar o modelo selecionado, receber e mostrar a resposta em streaming e
exibir um erro acionável quando a seleção ou a chamada falhar. A prova final
é uma nova TUI usando a release nativa instalada e o serviço
`positronic-broker-native.service`.

Usar `opencode serve` como autoridade e preservar o HOME, as credenciais,
as sessões e os servidores MCP. O [Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md)
fornece o procedimento de release e a baseline de integração. A
[issue 0037](../../issues/closed/0037-server-oom-leaves-launcher-connection-refused.md)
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

## Ordem de execução

1. Em E7, partir dos contratos e checks de E6. Completar a entrega ao vivo
   na TUI padrão e a classificação dos erros até o evento durável e o
   renderer. Provar esses caminhos por input na fixture e identificar a
   release candidata pronta para instalar.
2. Em E8, verificar o preflight e a baseline da autoridade no host. Após
   a instalação autorizada do artefato verificado em E7, conferir as conexões
   V2 na Location efetiva e qualificar o chat com os providers do relato.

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
- [x] Reconciliar os inputs anteriores por ID. Verificar a fixture HTTP
  existente com ambiente temporário, configuração mínima, credencial
  fictícia e endpoint local controlado.
- [x] Completar a fixture de chat da TUI padrão. Reusar o endpoint de teste
  e a abordagem de PTY e launcher de
  `positronic/tests/native-attach-smoke.py`. Localizar o caminho do chat no
  checkout e na revisão instalada. Abrir `positronic` sem argumentos
  contra a autoridade isolada, com HOME e projeto temporários. Enviar um
  único prompt de uma sessão nova e correlacionar sessão, input, admissão,
  chegada ao endpoint e saída do terminal. Usar texto de resposta exclusivo
  do endpoint, ausente do prompt e dos dados iniciais da TUI. Registrar
  a falha reproduzida ou o resultado observado antes de alterar esse fluxo.

**Saída esperada.** Baseline identificada e um turno observado desde a TUI
padrão até o resultado no ambiente isolado. A evidência deve mostrar até
onde o turno chegou e o que a interface exibiu. O resultado positivo e os
casos de erro da correção são verificados em E7.

### Observação parcial — 2026-11-19, 08:55–09:00 -03

- A unit efetiva estava ativa, sem drop-ins ou reinícios, com PID 63271 executando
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

### E1 parcial — 2026-11-19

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
  `a7ec1b1a…c1f700a`. Esses arquivos deixam modelo, provider e base URL a
  cargo dos defaults. As credenciais legadas constam em
  `runtime/data/opencode/auth.json`, privado (0600). A consulta posterior
  aos metadados V2 está registrada em E3. Os backups nativos
  preservados de 20/10 e 04/11 apontam ao mesmo HOME, projetos e configuração;
  diferem somente nas releases históricas e não mostram alteração que explique
  as falhas. Nenhum arquivo foi restaurado.
- A fixture HTTP existente está em
  `packages/opencode/test/server/httpapi-sdk.test.ts`, auxiliada por
  `test/lib/test-provider.ts` e `test/lib/llm-server.ts`. Ela cria HOME e
  diretório temporários, injeta configuração mínima com chave fictícia,
  registra `test/test-model` e inicia endpoint OpenAI-compatível em
  loopback aleatório. O cenário `matches generated SDK prompt streaming
  through fake LLM` usa `sdk.session.prompt` na API legada e confirma uma
  chamada ao endpoint, o modelo recebido e o texto na resposta e no estado
  persistido. `httpapi-session.test.ts` cobre admissão, promoção e retry exato
  pelo V2. A execução posterior da rota V2 pela TUI padrão está registrada
  na rodada isolada abaixo.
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

### E1 concluída — 2026-11-19

- A fixture versionada `positronic/tests/native-tui-chat-fixture.py` reutiliza
  o launcher gerado pelo instalador e o padrão de PTY de
  `native-attach-smoke.py`. Ela usa `positronic-serve-native.py` e o binário
  `opencode` da release instalada
  `5cc05352dda88fb47f8cec7c97351a5392078aa02a2ab5eb3fb3c8ab26cefe5a`,
  enquanto o caminho equivalente no checkout é o compositor em
  `packages/opencode/src/cli/cmd/run/footer.prompt.tsx`.
- A execução isolada preservou a instalação: criou HOME, projeto, banco,
  autoridade loopback e endpoint OpenAI compatível temporários; abriu
  `positronic` sem argumentos em PTY e enviou um único prompt em sessão nova.
  O endpoint oferecia o marcador exclusivo
  `fixture-response-9b6c8d65`, que não consta no prompt ou na configuração
  inicial da TUI.
- Resultado observado em `/tmp/positronic-native-tui-chat-i1fr8l44/result.json`:
  a sessão `ses_ead5c620310546a68c192058964df2ed` selecionou
  `test/test-model`; o input `msg_4edf0981e0554c5eaf7066f9d53b5d27` foi
  admitido como `steer` na sequência 1 e promovido na sequência 2. Houve zero
  chamadas ao endpoint e o marcador não apareceu no terminal. O log da
  autoridade registra `SessionRunnerModel.ModelUnavailableError` para
  `test/test-model` antes de `step.started`.
- Portanto, E1 reproduz a falha e fixa sua fronteira: a TUI padrão, criação
  de sessão e admissão V2 funcionam; a elegibilidade/resolução do modelo
  impede a execução do provider. Não houve alteração do fluxo de chat, da
  release instalada ou de credenciais. E6 trata a correção e E7 retesta o
  caminho positivo com o mesmo marcador.

## 2. Seguir a seleção do modelo até o request

- [x] Em uma nova TUI, selecionar um modelo explícito e enviar um prompt
  curto em sessão nova. Correlacionar seleção, criação, admissão, promoção
  e resultado da resolução pelo ID da sessão e do input.
- [x] Na fixture de E1, trocar de provider numa sessão já aberta e repetir
  a coleta após reabrir a sessão. Correlacionar o modelo mostrado no
  seletor e no prompt, a solicitação de troca, o modelo persistido da
  sessão, o modelo resolvido e o destino HTTP. Usar o mesmo diretório e
  Location nos pontos comparados.
- [x] Partir de `packages/tui/src/component/dialog-model.tsx` e
  `packages/tui/src/component/prompt/index.tsx`, seguir a rota efetiva
  de sessão até a admissão V2 e a resolução em
  `packages/core/src/session/runner/model.ts`. Verificar se o histórico,
  a seleção por agente, a reabertura ou um default da sessão sobrescrevem
  a escolha explícita. Procurar o primeiro ponto em que os IDs divergem.
Registrar timestamp, versão, sessão, ID de input/mensagem, modelo escolhido,
modelo persistido, resultado da resolução e tentativa HTTP quando observada.
Após perda de resposta, consultar o input original e seu resultado antes de
qualquer reenvio. Preservar a semântica de retry exato.

**Saída esperada.** Evidência de que a escolha chega ao runner, ou reprodução
do primeiro ponto de divergência. A correlação por provider real fica em E8.

### E2 parcial — 2026-11-19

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
- Na revisão anterior a E4, a troca em sessão existente perdia a seleção
  antes do runner. Em `dialog-model.tsx`, `onSelect` chamava somente
  `local.model.set(...)`. O POST V2 de prompt em `prompt/index.tsx` enviava
  `id`, `prompt` e `resume`. A troca no seletor deixava `session.model` com
  a seleção anterior porque esse fluxo não chamava `SessionV2.switchModel`.
- A rodada usou uma sessão nova e IDs inéditos e não repetiu requests de
  resultado incerto. A automação PTY não recebeu renderização estável do
  diálogo de troca na segunda abertura. O defeito de persistência foi
  identificado pela inspeção do fluxo e de seus contratos. A sessão nova
  criada pela TUI registra criação e admissão. E3 registra a rejeição local
  de Kimi. A rodada isolada abaixo registra a reabertura. A qualificação
  dos providers reais segue em E8.

### E2 concluída — 2026-11-19

- A fixture de E1 agora oferece `alpha/alpha-model` e `beta/beta-model` em
  endpoints falsos distintos (`/alpha/v1` e `/beta/v1`) e registra o tráfego
  da TUI por um proxy loopback. Na execução
  `/tmp/positronic-native-tui-chat-q0w2wmqi/result.json`, a sessão
  `ses_5003efb0020b4aa091980803b456e563` foi criada com Alpha, o seletor
  mostrou Beta e enviou `POST /api/session/<id>/model` com
  `beta/beta-model`. O evento durável `session.next.model.switched.1` e a
  projeção da sessão confirmam o mesmo modelo persistido.
- A TUI foi encerrada e reaberta com `--session` no mesmo projeto temporário.
  Todos os POSTs usam a mesma Location, o HOME temporário; o diretório de
  lançamento permanece o projeto temporário. O segundo prompt foi visível,
  admitido e promovido nas sequências 5/6 como
  `msg_a01685e1fd71466496d2d8de059f7d2d`. Após a reabertura, porém, o footer
  ainda mostrou Alpha e não Beta: a seleção visível diverge da troca durável.
- Não houve `step.started`, modelo resolvido observável, chamada ao endpoint
  Beta, resposta exclusiva ou texto no terminal. Assim a coleta fixa a
  fronteira da falha sem inferir uma resolução inexistente: a troca HTTP e a
  persistência funcionam, mas a TUI reaberta restaura Alpha no prompt e a
  execução não chega ao provider. No checkout, o efeito de abertura em
  `packages/tui/src/component/prompt/index.tsx` inicializa modelo e variante
  pela última mensagem do usuário. E6 deve validar esse caminho quando
  houver uma troca persistida depois dessa mensagem.
- Checks: `python3 -m py_compile positronic/tests/native-tui-chat-fixture.py`
  passou; a execução acima terminou com `observed-failure`, que é o resultado
  registrado da fixture. E6 e E7 seguem responsáveis por corrigir e provar
  resolução, destino HTTP e renderização positivos.

## 3. Diagnosticar resolução, transporte e resposta

- [x] Correlacionar as rejeições locais de OpenAI e Kimi com o catálogo
  oferecido à TUI, a elegibilidade V2 e os metadados de conexão.
- [x] Classificar `HTTP transport failed` do MiniMax. Conferir endpoint,
  resolver, CA e contexto do processo nativo. Usar o timeout DNS anterior
  como pista temporal e registrar a causa observada quando houver
  evidência. E7 cobre classificação e apresentação na fixture.
- [x] Classificar respostas HTTP dos providers quando observadas. Registrar
  status e código seguro e distinguir autenticação, autorização/modelo,
  limite de conta/taxa e erro do provider. Usar os turnos autorizados de
  E8 para as observações reais. Os GETs anônimos registram alcance do host
  na rodada anterior.
- [x] Localizar onde se perde o texto no caminho para a TUI padrão. E1
  mostrou a falha antes do step. Usar o turno manual MiniMax com texto
  persistido para seguir eventos e partes até a assinatura e o renderer.
  A verificação do streaming e do término do turno fica em E7.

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
  V2 no transporte da interface `--mini`. A correlação com o renderer da
  TUI padrão está no diagnóstico abaixo, com verificação pendente em E7.
- O terceiro input daquela sessão e o input de uma nova sessão MiniMax
  (`ses_722aba01f425424688715d7057907813`) foram admitidos e promovidos, mas
  ficaram sem `step.started`, mensagem de assistente, tokens ou custo no
  estado observado. A causa do primeiro caso foi reconciliada no log abaixo.
  O turno da nova sessão MiniMax ficou inconclusivo, pois a automação PTY
  podia confundir o texto digitado com a resposta e encerrar a TUI cedo.
- A release nativa `0.1.0-native.8c6b4c48731c.23aea5a73aca` foi construída
  com Bun 1.4.2, instalada pelo instalador suportado e estava ativa sem
  reinício nessa rodada. O backup anterior é `native-gdseotx7`. Health
  estava saudável e a baseline MCP registrava os mesmos dois MCPs não iniciados.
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
  `ses_3b560086e18a49989023ec2b8f2a6c4e`. A classificação desse erro está
  abaixo. A fixture de E1 reproduziu a rejeição local anterior ao HTTP.

### E3 concluída — diagnóstico em 2026-11-19

- **Transporte MiniMax.** Na sessão
  `ses_3b560086e18a49989023ec2b8f2a6c4e`, o evento durável de sequência
  7 iniciou o step com `minimax/MiniMax-M3`; a sequência 8 encerrou com
  `{type: "unknown", message: "HTTP transport failed"}`. Não há status HTTP,
  código do provider nem identificador de request persistidos nessa falha.
  O catálogo em cache da instalação aponta o provider para
  `https://api.minimax.io/anthropic/v1`; o runner usa a URL da API do modelo
  e o transporte monta o caminho da rota. O GET anônimo anterior alcançou
  `api.minimax.io` por DNS, TCP e TLS, mas usou `/v1/models`, outro caminho e
  outro processo. O timeout `getaddrinfo ETIMEOUT api.minimax.io` do heartbeat
  anterior é pista temporal, não causa demonstrada deste step. O executor
  converte causas que não são `HttpClientError` em mensagem genérica e descarta
  a origem; portanto a classe comprovada é **falha de transporte sem resposta
  HTTP**, com subtipo DNS/TLS/socket/timeout indeterminado.
- O contexto nativo configurado usa HOME `/home/bill/.positronic`, perfil
  `docker` e release `0.1.0-native.8c6b4c48731c.23aea5a73aca`. O resolver
  do host aponta para o stub `127.0.0.53`, e o bundle CA do sistema está
  presente em `/etc/ssl/cert.pem`. A unit não define variáveis de ambiente;
  a inspeção histórica da issue não encontrou proxy no processo servidor.
  Nesta leitura, a unit está `failed` desde 13:28 -03 por erro de preflight
  (status 78), sem processo nativo para repetir DNS, TLS ou CA no contexto
  exato. A consulta ao estado do resolved foi recusada pelo ambiente de
  inspeção. Essas condições limitam a atribuição de causa e não alteram a
  classificação durável do turno anterior.
- **HTTP.** Os turnos com falha examinados ficaram sem status ou código HTTP
  de provider. OpenAI e Kimi falharam antes do request. O step MiniMax
  falhou no transporte. O HTTP 401 dos GETs anônimos indica ausência de
  autenticação na sondagem. No checkout, `RequestExecutor.statusReason` distingue 401
  (autenticação), 403 (permissão), 429 com quota (cota) ou sem quota (taxa),
  400/404/409/413/422 (request ou modelo inválido), e 5xx (erro do provider);
  o status e um código seguro devem ser coletados somente quando uma resposta
  real existir. E7 exercita respostas controladas e E8 registra as respostas
  dos providers autorizados. Não se atribuiu uma dessas classes HTTP ao
  `HTTP transport failed`.
- **Texto na TUI padrão.** A sessão manual
  `ses_b2ac59ccd8ce4a4ea85e772f6be36fb5` tem `step.started` na sequência
  7, `text.started` na 8, `text.ended` na 9 com 771 caracteres e `step.ended`
  na 10. A projeção `session_message` contém a mesma parte de texto de 771
  caracteres e `finish: stop`; a tabela legada `message` tem zero linhas
  nessa sessão. `EventV2Bridge` publica `session.next.*` no `/global/event`.
  `DataProvider` aplica esses eventos à projeção V2, mas o renderer padrão em
  `routes/session/index.tsx` lê `sync.data.message` e `sync.data.part`.
  `SyncProvider` importa a projeção V2 em `session.sync()` na abertura. Seu
  assinante ao vivo trata eventos legados `message.updated` e
  `message.part.*`, sem casos para `session.next.step/text.*`. A atualização
  ao vivo do `SyncProvider` é o primeiro ponto onde o texto deixa de seguir
  para o renderer. Reabrir a sessão pode carregar o texto persistido. E7
  corrige o caminho ao vivo e verifica texto parcial, texto final e estado
  ocioso na TUI padrão.
- A correlação foi somente leitura: eventos, projeções, catálogo em cache,
  fonte do checkout e configuração do host. Nenhum input foi reenviado e
  nenhum prompt, token, chave, cabeçalho ou corpo HTTP foi registrado aqui.

## 4. Corrigir e verificar no checkout

- [x] Persistir a escolha explícita de provider, modelo e variante ao
  trocar a seleção em uma sessão existente.
- [x] Exercitar a persistência da troca e a admissão V2 seguinte na fixture
  HTTP. Rodar os checks e typechecks pertinentes ao delta, conforme o
  registro abaixo.

**Escopo comprovado.** A fixture HTTP verifica persistência e admissão. E2
também confirmou a requisição de troca e o evento durável pela interface.
A reabertura com o modelo correto no prompt e a execução desse modelo
continuam como regressões de E6 e E7. Usar os testes de runner e de executor
afetados, typecheck dos respectivos pacotes e as regras do AGENTS.md para
fontes incorporadas e mudanças de contrato.

### E4 — Persistência de modelo verificada no checkout em 2026-11-19

- O primeiro ponto comprovado em E2 foi corrigido no checkout. Ao escolher um
  modelo com uma rota de sessão aberta, `dialog-model.tsx` agora faz
  `POST /api/session/:id/model` antes de atualizar o estado local e os
  recentes. A API V2 publica o evento durável `ModelSwitched`, de modo que a
  próxima execução recebe a seleção explícita para resolver. Se a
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
- A rejeição local da sessão de E2 foi confirmada depois em E3. A causa
  específica do erro de transporte segue aberta. E5 registra a instalação
  desta correção, e E8 exige a prova do chat na candidata final.

## 5. Registrar a instalação e a baseline da candidata anterior

- [x] Com a mudança operacional autorizada, usar o build nativo com o Bun
  fixado pelo script (1.4.2 nesta revisão), diretório de saída único e
  registro de build revisado. Identificar versão, revisão, artefato e release
  nativa anterior para recuperação.
- [x] Conferir sessões, inputs V2 e ownership antes da parada. Preservar
  a configuração efetiva de HOME, projetos, OpenCode e Journal. Usar o
  instalador do repositório e seu backup consistente, conforme o procedimento
  nativo do AGENTS.md. Reiniciar o serviço e abrir uma nova TUI pelo comando
  habitual para carregar o novo binário.
- [x] Conferir identidade servida, health, leitura de sessões anteriores e
  baseline MCP após a instalação da candidata abaixo.

A rodada abaixo chegou à admissão e à promoção. E8 concentra a prova de
chat por provider na candidata final.

Em caso de regressão operacional, reconciliar trabalho em curso, seguir
o procedimento de recuperação com a release anterior e o backup do
instalador e conferir ownership, health e estado preservado.

### E5 — Instalação da candidata em 2026-11-19

- A candidata limpa foi construída a partir de `5bf0d8810f147aa03d6cae296e42565ac465e3c6`, árvore limpa, com Bun oficial 1.4.2 isolado em `/tmp`. O record identifica a versão `0.1.0-native.5bf0d8810f14.dc9b3b0bb8c1`, árvore de fontes `dc9b3b0b…9ce461` e binário SHA-256 `6cecb873…bd658`; o diretório de build único é `/tmp/positronic-issue0041-native-20261119T133500Z`. A release anterior era `0.1.0-native.d08d347e4f2a.f6e043024e1e`, package `619dc04e…2c251`.
- Antes da parada não havia input V2 não promovido, sessão em compactação ou TUI attach aberta. A unidade antiga estava ativa, sem reinício; os quatro filhos `docker start --attach` pertencentes ao reconciliador foram deixados sob o ciclo suportado de parada/recuperação. O instalador foi chamado com o HOME, projetos, configuração e Journal já configurados, criou o backup consistente `/home/bill/.local/state/positronic/backups/native-n2z14ugf` e publicou o package `edb7371…78e23`, preservando banco, perfil Docker, bridge, policy authority e configuração.
- Após reiniciar, `positronic --version`, a unit e health autenticado confirmaram a versão nova, PID 940709 e zero reinícios. As sessões `ses_576bd7197ad54326956705277e2fee03` (rodada E2) e `ses_7b0d2fd5ea6b4f3d91ababdb76a90f12` (rodada E5) foram lidas do banco preservado. A baseline MCP permaneceu igual: agentmail, deep-research, weather e osm prontos; notes e khan-calendar não iniciados.
- A nova TUI pelo launcher habitual abriu uma sessão distinta, persistiu
  `openai/gpt-6.2-sol` e admitiu/promoveu o input
  `msg_e6b9ead834b44d97b505234cd34efd49` (sequências 1/2). O log da
  aplicação confirmou depois a rejeição local registrada na etapa 3.
  A automação PTY encerrou sem verificar o diálogo de troca nem reenviar
  o input. A rodada se limitou a esse modelo.
- Ao fim da rodada, o serviço estava ativo, com health saudável e sem OOM,
  OOM-kill ou reinício. O cgroup atingiu `memory.max` de 5 GiB
  (`memory.current` cerca de 5,35 GB, `memory.peak` 5 GiB, `max=1527`,
  `oom=0`, `oom_kill=0`). A decomposição aponta aproximadamente 740 MiB
  anônimos e 4,03 GiB de file cache, com cerca de 733 MiB RSS no processo
  servidor. A Issue 0037 acompanha esse risco. A rodada deixou a relação
  com o delta da TUI indeterminada.
- Resultado: a instalação da candidata que contém a persistência de troca
  foi verificada e a seleção na criação de sessão foi preservada. O diálogo
  de troca e a resposta renderizada ficaram pendentes. A correlação
  posterior da etapa 3 encontrou a rejeição do modelo no executor. A
  qualificação do chat e dos providers continua nas etapas 6 a 8.

## 6. Alinhar seletor, sessão e executor V2

- [x] Rastrear por que os modelos controlados aparecem no seletor e falham
  antes do step. Comparar a configuração efetiva, o catálogo e a conexão V2,
  a API do modelo e a resolução do runner na Location retornada pela
  autoridade. Preparar Alpha e Beta pelo fluxo de configuração ou integração
  suportado e registrar se a falha exige ajuste na fixture ou no produto.
  Preservar a rejeição de modelos desativados, depreciados e com API
  incompatível.
- [x] Corrigir a elegibilidade V2 para configurações suportadas com chave em
  `provider.options.apiKey`. A migração de `@ai-sdk/openai-compatible` coloca
  essa chave em `api.settings`, mas `Catalog.provider.available()` só a
  reconhece em `request.body` ou numa conexão. Cobrir a configuração migrada
  sem expor a chave e preservar os filtros de elegibilidade existentes.
- [x] Usar a elegibilidade V2 da Location efetiva no seletor e nos
  caminhos de seleção automática, recentes e favoritos. `GET /api/model`
  usa `Catalog.model.available()`. Conferir também o suporte à API aplicado
  por `SessionRunnerModel` antes de oferecer um modelo para chat. Cobrir a
  criação e a troca em sessão existente, incluindo a atualização do catálogo
  quando a conexão mudar.
- [x] Restaurar provider, modelo e variante pela seleção durável da sessão
  ao reabrir. Cobrir uma troca persistida depois da última mensagem do usuário,
  mantendo o histórico como fonte de compatibilidade para sessões sem seleção
  durável. Confirmar Beta no seletor e no campo de prompt antes do segundo
  envio, a mesma seleção na projeção e a mesma Location nos dois pontos.
  Preservar a escolha explícita quando o modelo ficar indisponível e permitir
  ao operador escolher outro modelo.
- [x] Fazer o servidor produzir um resultado acionável quando uma seleção
  persistida ficar indisponível ou a preparação falhar antes de
  `step.started`. Vincular a falha ao input admitido e tornar o término
  observável para a TUI. Preservar admissão durável, retry exato e a
  execução de um único turno por input de teste. Em E7, verificar zero
  requests ao provider, ausência de fallback e retorno ao estado ocioso.

### E6 — diagnóstico de Alpha e Beta em 2026-11-19

- A fixture original fornecia `OPENCODE_CONFIG` ao inventário legado, mas o
  catálogo V2 lê os arquivos descobertos na Location e no diretório de
  configuração global. Ela também declarava `env: []`, criando integrações
  sem conexão. A chave fictícia em `options.apiKey` era migrada para
  `api.settings`, enquanto a elegibilidade do provider considera chave em
  `request.body` ou conexão ativa. A divergência de chave configurada é uma
  pendência de produto, além do ajuste de configuração da fixture.
- A fixture agora prepara a configuração no diretório XDG isolado da
  autoridade e declara uma variável de ambiente fictícia para cada integração.
  Na release instalada `0.1.0-native.8c6b4c48731c.23aea5a73aca`, a
  autoridade retornou a mesma Location do `HOME` temporário para catálogo e
  integrações. Alpha e Beta tinham conexões `env`, modelos ativos e API
  `@ai-sdk/openai-compatible` com URLs locais distintas. O runner aceita essa
  API quando a URL está presente. O catálogo inicial pode estar vazio durante
  a inicialização assíncrona, portanto a observação foi feita após o início
  da sessão.
- Na sessão isolada `ses_029b19c999c1444394a7354f78fe7891`, os eventos
  `step.started` registraram Alpha na sequência 4 e Beta na sequência 11.
  Houve duas chamadas ao endpoint controlado, com Beta no destino e modelo
  correspondentes após a troca. A projeção persistiu Beta e o prompt reaberto
  ainda mostrou Alpha. A fixture observou o marcador no terminal, mas seu
  proxy ainda acumula o stream e a presença do marcador não comprova a
  renderização incremental de ambos os turnos. Esses checks continuam em E7.
- Os filtros existentes de modelo desativado ou depreciado permanecem em
  `Catalog.model.available()`, e `SessionRunnerModel` rejeita API incompatível.
  Esta investigação não alterou esses filtros. A evidência corresponde à
  release instalada usada como artefato em autoridade e HOME descartáveis.

### E6 — elegibilidade com chave configurada

- No checkout, `Catalog.provider.available()` reconhece a chave migrada em
  `api.settings.apiKey` depois de verificar se o provider está desativado.
  A resolução mantém a chave para autenticação. As respostas V2 de modelos e
  providers omitem `apiKey` de `api.settings` e `request.body`.
- O teste da migração V1 configura provider OpenAI-compatible com `env: []`,
  verifica disponibilidade sem conexão, resolução e exclusão de modelo
  depreciado e provider desativado. Os testes existentes cobrem APIs
  incompatíveis e seleção de modelos depreciados. O teste HTTP consulta lista
  e detalhe de providers e lista de modelos com chaves fictícias e verifica
  que não aparecem nas respostas.
- Verificados os testes focados de catálogo, configuração e resolução, o
  teste HTTP e os typechecks de core e server. O typecheck de opencode falhou
  em `test/runtime-tools-v2.test.ts:180` por um valor `unknown` incompatível
  com `string`, fora do delta. O resultado aplica-se ao checkout, sem nova
  release instalada.

### E6 — seleção pela Location efetiva

- O seletor, os modelos automáticos e os ciclos de recentes e favoritos usam
  `GET /api/model` da Location da sessão ou do destino de criação, filtrado
  pelo mesmo critério de API de chat do runner. O destino de criação inclui
  o workspace escolhido. Antes de criar a sessão, o prompt consulta novamente
  a Location de destino e recusa uma escolha que não esteja disponível.
- `catalog.updated` e `integration.updated` atualizam o catálogo por Location.
  Respostas anteriores não sobrescrevem uma atualização mais recente. Os
  atalhos de recentes e favoritos persistem a troca na sessão aberta, como o
  seletor. A restauração da seleção durável continua no item seguinte.
- No checkout, o teste dos contextos da TUI cobre destino e workspace,
  seleção automática, modelo com API incompatível, atualização de conexão e
  trocas por favoritos e recentes. Os testes de catálogo cobrem modelos
  depreciados e providers desativados. Passaram os testes focados de TUI e
  core e os typechecks de ambos. O teste usa respostas HTTP controladas para
  os contextos e não executa uma criação de sessão pelo PTY. A qualificação de
  ponta a ponta permanece na fixture de E7 e na instalação de E8.

### E6 — restauração da seleção durável

- No checkout, a TUI consulta a projeção V2 ao abrir a sessão e usa seu
  provider, modelo, variante e Location. A seleção explícita continua visível
  quando não está no catálogo elegível; uma nova escolha elegível é persistida.
  Sem seleção durável, o prompt continua recuperando o modelo do histórico.
  O ciclo de variante também persiste a escolha na sessão.
- O teste de contexto cobre a troca posterior à última mensagem, reabertura,
  precedência da projeção Beta, variante, Location, perda de elegibilidade e
  escolha de Alpha. Para sessão sem seleção durável, duas mensagens históricas
  restauram modelo e variante da última; outro teste confirma que a fusão
  das projeções preserva esses campos da mensagem legada. Passaram seis testes
  focados e o typecheck da TUI.
- A fixture nativa com build de desenvolvimento `0.1.0-native.2a3757558f53.dirty.1cce0958bd37`
  e Bun 1.4.2 abriu a sessão `ses_d05e1084e8f2409ba52ed384bc15c95d`,
  trocou Alpha por Beta e reabriu na mesma Location temporária. Antes do
  segundo input, a projeção retornou `beta/beta-model` e variante `default`,
  o PTY mostrou `beta-model` no prompt e o seletor confirmou Beta ao receber
  Enter sem movimento do cursor. Essa confirmação gerou uma segunda troca
  explícita para Beta. O input seguinte foi admitido e promovido; o step e o
  endpoint também registraram Beta. Evidência em
  `/tmp/positronic-native-tui-chat-z8x8uupg/result.json`. A confirmação de
  streaming e dos erros permanece em E7; este build não foi instalado.

### E6 — falha antes do step

- O runner publica `session.next.preparation.failed` durável com IDs dos
  inputs, código e orientação sanitizada para modelo, variante, API ou falha
  genérica de preparação. A projeção expõe a falha como mensagem de sistema
  para leitura e replay, sem enviá-la como instrução ao provider. O evento
  também alimenta o `DataProvider`; a apresentação no renderer é trabalho
  de E7. A falha não cria `step.started` e não altera a seleção persistida.
- No checkout, os testes exercitam modelo indisponível, falha antes da
  promoção, defeito com sentinela de segredo, replay, retry exato e novo input.
  A seleção indisponível produziu zero chamadas e nenhum step; o retry exato
  não criou outro turno e o novo input produziu uma chamada. O input anterior
  à promoção permanece pendente quando a inicialização falha. Passaram 94
  testes do runner, seis de Location, oito do `DataProvider` e os typechecks
  de core, schema, client e TUI. A verificação pela TUI padrão, incluindo
  ausência de fallback e retorno a ocioso, continua em E7.

## 7. Corrigir e verificar o chat na TUI padrão

Reusar o catálogo, a seleção durável e o resultado de falha de preparação
de E6. A fixture já coleta `resolvedModels` dos eventos de início de step.
Falta vincular cada step, chamada HTTP e janela do PTY ao respectivo input.
O build de desenvolvimento de E6 serve como referência para a seleção
reaberta. A prova abaixo usa a candidata que poderá ser instalada em E8.

- [x] Entregar as atualizações V2 ao estado consumido pelo renderer da
  TUI padrão. Partir de `/global/event`, `DataProvider` e `SyncProvider`,
  conforme E3, e usar `session.next.preparation.failed` de E6 para
  apresentar a falha local. Cobrir início, deltas e texto final, término
  por sucesso ou erro e estado ocioso no prompt. Reusar os testes de
  hidratação ao vivo para verificar reabertura, atualizações durante a
  hidratação e ausência de mensagens ou partes duplicadas, preservando
  a compatibilidade com o histórico legado.
- [x] Preservar a classificação de falha entre
  `packages/llm/src/route/executor.ts`, o runner V2, `step.failed` e a
  TUI. Hoje o publicador reduz a falha a `unknown` e uma mensagem. Para
  transporte sem resposta, manter a categoria de transporte e incluir um
  subtipo seguro quando o runtime o fornecer. Para resposta HTTP, manter
  categoria, status e, quando permitidos, código e identificador de
  correlação. Reusar os checks do executor para autenticação, permissão,
  request/modelo, cota, taxa e erro do provider. Conferir com sentinelas
  que evento durável, diagnóstico e TUI omitem credenciais, cabeçalhos
  sensíveis, query strings e corpos brutos.
- [x] Adaptar `positronic/tests/native-tui-chat-fixture.py` para encaminhar
  `/global/event` incrementalmente, pelo proxy ou direto da autoridade.
  Usar HOME, projeto e credenciais fictícias isolados. Fazer o endpoint
  aguardar a confirmação do trecho parcial no PTY antes de liberar o
  restante, com timeout que faça o cenário falhar. Registrar por input a
  sessão, Location, admissão, promoção, eventos de step quando existirem,
  destino HTTP e janela correspondente do PTY. Manter as observações
  históricas como referência e retornar erro quando faltar um critério
  para qualificar a candidata.
- [x] Abrir `positronic` sem argumentos e executar um turno com Alpha.
  Após o término, trocar para Beta e reabrir a mesma sessão com `--session`
  no mesmo diretório e Location. Confirmar Beta ativo no seletor, no prompt
  e na projeção antes de enviar o segundo input, sem reaplicar a troca.
  Para cada um dos dois IDs, comprovar uma admissão e promoção duráveis,
  um step com o modelo esperado e uma única chamada ao endpoint
  correspondente. Usar marcadores distintos por turno, ausentes do prompt
  e da TUI inicial. Confirmar cada trecho parcial antes da liberação do
  final, o texto completo, o término durável e o retorno a ocioso.
  Alpha e Beta completam admissão, step, endpoint, streaming, texto final e
  idle na candidata identificada abaixo. A TUI pode mostrar brevemente
  `No provider selected` durante a hidratação; antes do segundo input, o
  footer atualiza para `Beta Model`, a projeção V2 confirma Beta e o seletor
  também mostra Beta, sem uma segunda chamada de troca.
- [x] Exercitar pela TUI uma seleção durável que perdeu elegibilidade,
  uma falha de transporte sem resposta e um erro HTTP controlado sem
  retry automático, como 401. Confirmar orientação acionável e retorno
  a ocioso em cada caso. Para as falhas de transporte e HTTP, confirmar
  também a categoria em `step.failed` e o status quando houver resposta.
  Para a seleção inelegível, correlacionar o input admitido com
  `session.next.preparation.failed` e verificar zero `step.started`, zero
  requests e ausência de fallback. Confirmar que a seleção persiste e
  que o operador pode escolher outro modelo após a falha. Reusar os
  testes de E6 para a preparação anterior à promoção e o retry exato.
- [x] Depois dos checks focados, construir a candidata de um commit com
  árvore limpa, usando o Bun fixado pelo script nativo. Executar os
  cenários positivos e negativos acima com `--release` apontando para
  essa candidata. Registrar o diretório da release, commit, versão,
  SHA-256 do binário e resultados por cenário. Entregar esse artefato
  identificado para E8.

### E7 — entrega ao vivo, classificação e fixture (checkout) — 2026-11-19/20

- **Item 1 (commit `1b370ab111`).** O `SyncProvider` passa a tratar os
  eventos `session.next.*` ao vivo, gravando nos stores legados
  `message`/`part` que o renderer padrão consome: `prompted` (usuário),
  `step.started` (assistente com modelo), `text/reasoning.started/delta/
  ended`, `step.ended` e `step.failed` (erro legado via
  `UnknownError`/`APIError`), e `preparation.failed` (orientação como
  mensagem de erro acionável). O `message.updated`/`message.part.updated`
  legados foram reescritos sobre os mesmos helpers de upsert, preservando
  janela de 100 e tracker de hidratação. Cobre início, deltas, texto
  final, término por sucesso/erro e retorno a ocioso (mensagem completa →
  `pending` indefinido). Checks: typecheck da TUI; 80 testes TUI pass
  (incl. 6 novos em `sync-v2-live.test.tsx`: turno completo ao vivo, falha
  de step, falha de preparação, hidratação durante streaming, sem
  duplicatas pós-hidratação) e os testes de hidratação legados intactos.
- **Item 2 (commit `0e48eecb85`).** `SessionMessage.Failure` é uma união
  classificada (`transport`, `authentication`, `rate-limit`,
  `quota-exceeded`, `content-policy`, `provider-internal`,
  `invalid-request`, `unknown-provider`, `unknown`) com apenas campos
  sanitizados: mensagem, subtipo seguro, status, retryAfterMs,
  classification e requestId de correlação. O mapper `toFailure` no runner
  converte o `LLMError` tipado do executor; o `step.failed` durável e a
  projeção carregam a categoria; a TUI mapeia para o erro legado do
  renderer. Códigos de provider específicos permanecem nos diagnósticos
  limitados e redigidos do pacote LLM, fora do evento durável. SDK
  regenerado (`bun run generate` em `packages/client` e build do SDK JS).
  Checks: 104 testes do core (runner + mapper + identidade de schema), 17
  do llm (executor intacto), 40 HTTP API do opencode, typechecks de
  schema, core, llm, tui, client e opencode. Teste novo
  `session-runner-failure.test.ts` com sentinelas de segredo (chave em
  cabeçalho, query e corpo) ausentes do evento durável.
- **Falhas pré-existentes fora do delta** (reproduzem com as alterações
  removidas): `packages/schema/test/event-manifest.test.ts` (2, contagem
  do manifest) e `packages/core` DatabaseMigration (1, migração não
  gerada). Não bloqueiam E7; registradas para correção futura.
- **Item 3 (commit `da1fd6ef3d`).** A fixture reescrita encaminha
  `/global/event` incrementalmente pelo proxy (caminho real do attach da
  TUI), grava eventos por um SSE direto da autoridade, faz o endpoint
  aguardar a confirmação do trecho parcial no PTY antes de liberar o
  restante (timeout falha o cenário) e correlaciona por input: sessão,
  Location, admissão/promoção duráveis, step events, destino HTTP e janela
  do PTY. Cenários: turnos Alpha/Beta com marcadores exclusivos, seleção
  inelegível durável (`ghost-model` via API), falha de transporte sem
  resposta e 401 controlado sem retry.
- **Execução da fixture dos itens 4–5 — 2026-11-19/20; item não qualificado.** A fixture correlaciona
  steps depois da admissão do input correspondente, observa eventos duráveis
  por SQLite read-only e lê o PTY enquanto o stream está aberto. Cada turno
  usa marcadores próprios; o endpoint só libera o restante depois de
  confirmar o marcador parcial no PTY. A rodada qualificada usou autoridade,
  HOME e projeto descartáveis em `/tmp/positronic-native-tui-chat-m5k98nif`.
- Na sessão `ses_7d60588974e340cb8bb08d1d22a8a732`, Location
  `/tmp/positronic-native-tui-chat-m5k98nif/home` e diretório de lançamento
  `/tmp/positronic-native-tui-chat-m5k98nif/project`, Alpha usou o input
  `msg_9df2f622b4a649c18afba8bdb3badfe0` (admitido/promovido nas sequências
  1/2), step `alpha/alpha-model` e uma chamada a
  `/alpha/v1/chat/completions`. Beta usou
  `msg_22804135fa904b8686dd816a795bc94f` (sequências 9/10), step
  `beta/beta-model` e uma chamada a `/beta/v1/chat/completions`. O texto
  completo está no evento `text.ended`; parcial, trecho intermediário e final
  apareceram no PTY, cada step terminou com `finish: stop`, e
  `/api/session/active` confirmou ocioso depois dos dois turnos.
- A tentativa exploratória `/tmp/positronic-native-tui-chat-m5k98nif` passou,
  mas a candidata limpa revelou que o resultado não era estável. Em três
  candidatas limpas sucessivas, a única troca durável para Beta e a projeção
  retornada em GET V2 confirmaram `beta/beta-model`; ao reabrir com `--session`
  no mesmo projeto e Location, o footer antes do segundo input mostrou
  `No provider selected`. O seletor mostrava Beta e abrir/fechar não gerou
  outra chamada `POST /model`, mas a condição visual exigida falhou.
- Evidência da última tentativa: candidata
  `/tmp/positronic-issue0041-e7-20261120T004500Z/release`, commit
  `40137b65cb5f13f94f0362847b07554cd509b151`, versão
  `0.1.0-native.40137b65cb5f.9bdd75acb61b`, Bun 1.4.2, binário SHA-256
  `5d36bfd2dba3ef492563bc76777651645b904072821ddac080c7cf76f9db4039`.
  Resultado `/tmp/positronic-issue0041-e7-20261120T004500Z/fixture.stdout`
  (`observed-failure`, somente `reopened prompt did not show Beta before the
  second input`) e TUI em `/tmp/positronic-native-tui-chat-tr0ertj5/tui.ansi`.
  A sessão `ses_2b25612642e84c6fac614e69461192e0` usou Alpha input
  IDs registrados no `result.json`; ambos tiveram admissão/promoção,
  step/modelo correto, endpoint único, parcial antes do final, texto completo,
  término e idle. A fixture não reexecutou a troca ao reabrir. O primeiro
  GET V2 rápido ainda mostrava Alpha, o GET seguinte Beta; a projeção SQLite
  terminou em Beta. Nenhuma candidata foi instalada nem runtime operacional
  alterado. A causa pendente é a sincronização do prompt/footer com a seleção
  V2 durante hidratação inicial; o estado atual do checkout evita fallback e
  consulta o modelo durável ao enviar, mas não corrige a renderização inicial.
- A mesma execução passou a seleção inelegível sem fallback, a falha de
  transporte sem resposta e o HTTP 401 controlado sem retry automático.
  `result.json` registra `qualified`, `failures: []`, os dois inputs, modelos,
  chamadas, texto final e idle. Evidência em
  `/tmp/positronic-native-tui-chat-m5k98nif/result.json` e `tui.ansi`.
- O build limpo usado foi criado com Bun 1.4.2 a partir do commit
  `acd23141c5533fb8c34adb940fba24880aa11ba7`, versão
  `0.1.0-native.acd23141c553.5f66d98d520c`, SHA-256 do binário
  `c35a5966c0d992c23f32fbe94a8bf538394892131a85b6ebea205bb47b8bc485`, em
  `/tmp/positronic-issue0041-e7-20261119T211500Z/release`. O último ajuste
  de asserts da fixture ainda precisa ser incluído em um build limpo do
  commit final para fechar o item 6. Nenhuma instalação ou alteração do
  runtime operacional foi feita.
- **Correção e candidata final — 2026-11-20.** `DataProvider` conserva
  eventos `model.switched` recebidos antes da hidratação V2 terminar; ao
  reabrir uma sessão, `data.session.refresh` consulta também a página de
  histórico durável e aplica a troca mais recente sobre uma projeção ainda
  desatualizada. Checks focados em `packages/tui`: `bun typecheck` passou e
  `bun test test/cli/tui/data.test.tsx` passou (10/10), incluindo regressões
  para evento ao vivo durante GET e histórico Beta com projeção Alpha.
- A candidata final foi construída de árvore limpa com Bun 1.4.2:
  diretório `/tmp/positronic-issue0041-e7-20261120T-build-52dfe95ad/release`,
  commit `52dfe95ad8bda35144c274d3545be334bcf575ad`, versão
  `0.1.0-native.52dfe95ad8bd.613d85d311b8` e SHA-256 do binário
  `b7460820146caffd6c775cf2287389c48bb0ae3cd01686612df3be25eddec4c8`.
  `build.json` registra `dirty: false`; a candidata não foi instalada.
- Fixture `qualified`, `failures: []`, sessão
  `ses_8c7dd156db494825bfc740c55d3ecf11`, diretório de lançamento
  `/tmp/positronic-native-tui-chat-jy5086dc/project` e Location
  `/tmp/positronic-native-tui-chat-jy5086dc/home`. Resultado detalhado em
  `/tmp/positronic-native-tui-chat-jy5086dc/result.json`; transcrição PTY em
  `/tmp/positronic-native-tui-chat-jy5086dc/tui.ansi`.
- Cenário positivo Alpha: input `msg_0d62e34885a64a7e8d73e07dffa0f392`,
  admissão/promoção duráveis 1/2, step `alpha/alpha-model`, uma chamada a
  `/alpha/v1/chat/completions`, parcial observado antes de liberar o final,
  texto completo persistido, `step.ended` e idle.
- Cenário positivo Beta após reabrir com `--session`: input
  `msg_e629ab6b74e3478193d4dcd0d9b2d8da`, admissão/promoção 9/10, projeção
  V2 Beta, footer e seletor `Beta Model` antes do input, step
  `beta/beta-model`, uma chamada a `/beta/v1/chat/completions`, parcial antes
  do final, texto completo, `step.ended` e idle. A fixture observou uma única
  chamada de troca de modelo em todo o fluxo.
- Cenário negativo de seleção inelegível: input
  `msg_f7e0b2c385ba4a8e9d699e16cae1d5a2`, admissão/promoção 16/17,
  `model-unavailable`, sem step ou chamada ao provider, seleção persistida e
  orientação acionável no PTY; a escolha Beta foi restaurada pelo seletor.
- Cenário negativo de transporte: input
  `msg_2861b33dd4d5499a885b3e1d57ed5099`, admissão/promoção 26/27,
  exatamente uma chamada Beta, `step.failed` classificado como transporte e
  sem resposta HTTP. Cenário HTTP 401: input
  `msg_d9f771e0aaa04a2aad2b1f48d175abd1`, admissão/promoção 30/31,
  exatamente uma chamada Beta sem retry, erro de autenticação, status 401 e
  ID de correlação preservado.
- Nenhuma mutação do runtime operacional ocorreu. A release identificada
  está pronta para ser fornecida como artefato de E8.

## 8. Qualificar o chat completo na release nativa instalada

- [x] Revalidar launcher, unit, processo, binário, endpoint, HOME, banco,
  configuração efetiva e Engine do perfil instalado. Se persistir o status
  78 de E3, identificar a condição pelo diagnóstico do preflight e
  reconciliar o serviço pelo procedimento nativo do Plano 3. Registrar a
  causa observada ou o bloqueio concreto. A inspeção do host pode começar
  enquanto E7 estiver em andamento. Com a autoridade disponível, registrar
  a baseline autenticada de health, readiness MCP, memória, OOM e reinícios.
- [x] Na instalação autorizada, usar a release identificada e verificada
  na fixture de E7. Se o artefato mudar, verificar a nova candidata na
  fixture antes de instalar. Reconciliar sessões, drenos V1 e V2, inputs
  pendentes, jobs e ownership do HOME antes da parada. Usar o instalador
  suportado, preservar HOME, projetos, configuração e Journal, e confirmar
  backup e release nativa de retorno. Após reiniciar, correlacionar versão
  servida e binário com E7, verificar health e a leitura de sessões
  anteriores, e comparar readiness MCP e memória com a baseline.
- [x] Identificar MiniMax e os outros dois providers efetivamente usados
  no relato de Bill. Conferir a Location retornada pela autoridade,
  a configuração efetiva e a elegibilidade de chat pelos metadados V2,
  com conexão ativa ou chave configurada por um fluxo suportado. E3
  encontrou credenciais legadas sem conexão V2 correspondente para parte
  dos providers. Quando necessário e autorizado, restabelecer a conexão
  pela integração suportada, preservando HOME e credenciais. Registrar
  a elegibilidade de `openai/gpt-6-luna` e
  `kimi-code-plan-global/kimi-for-coding`, rejeitados em E3. Se um modelo
  continuar inelegível, usar um modelo elegível do mesmo provider para a
  prova positiva quando houver e registrar a disposição do modelo original.
- [x] Abrir uma TUI nova por `positronic` e enviar um turno curto em
  sessão nova por provider confirmado e elegível, dentro da autorização
  já registrada. Correlacionar seleção visível e persistida, Location,
  admissão, modelo em `step.started`, destino efetivo da chamada com
  evidência sanitizada, texto visível durante o turno, término e retorno
  a ocioso. Em uma das sessões de prova, persistir uma troca e confirmar
  a nova seleção no seletor, no prompt e na projeção ao reabrir, sem
  chamada adicional. Reconciliar pelo ID original qualquer tentativa
  de resultado incerto antes de considerar um novo envio.
- [x] Registrar por provider versão, modelo, sessão, input, resultado e
  custo observado quando disponível. Se MiniMax voltar a falhar no
  transporte, coletar categoria, subtipo seguro quando disponível e
  sinais de DNS, TLS ou socket no contexto do processo nativo. Quando
  houver resposta de erro, registrar status, código permitido e
  correlação quando disponíveis. Se a falha de transporte não voltar,
  manter a causa histórica indeterminada. Comparar o estado operacional
  final com a baseline e registrar bloqueios de host, integração ou
  provider com a condição específica que falta resolver. Manter a
  issue aberta enquanto faltar a prova de chat na TUI padrão instalada.

## Critérios de conclusão

- [x] O chat iniciado por `positronic` mostra texto durante o turno e volta
  a ocioso com o provider e modelo selecionados na release nativa identificada.
  O prompt reaberto reflete a última troca durável.
- [x] As falhas observadas na issue têm disposição baseada em evidência.
  Trocas de modelo são rastreáveis, e erros de seleção, HTTP e transporte
  são distinguíveis e apresentados à TUI sem exposição de credenciais.
- [x] A fixture prova streaming por turno, falhas acionáveis e ausência de
  chamada ou fallback para a seleção inelegível no artefato usado em E8.
  Os providers do relato passam na instalação. Registrar qualquer condição
  externa que impeça uma prova necessária e manter a issue aberta até
  concluir essa prova.
- [x] O plano registra o ambiente, os checks executados, os resultados por
  provider e o efeito sobre a baseline de memória e MCP. A issue e o Plano 3
  apontam para esse registro ao atualizar o estado.

### E8 — Inspeção da instalação e baseline do host — 2026-11-19

- O launcher `/home/bill/.local/bin/positronic`, sem argumentos, encaminha
  para o wrapper nativo instalado em
  `/home/bill/.local/share/positronic/native/5cc05352dda88fb47f8cec7c97351a5392078aa02a2ab5eb3fb3c8ab26cefe5a`.
  A unit efetiva é `positronic-broker-native.service`, sem drop-ins, ativa e
  executando desde 17:42:11 -03, PID 1052, `NRestarts=0`, exit status 0.
  `positronic --version` e health autenticado retornaram
  `0.1.0-native.8c6b4c48731c.23aea5a73aca`.
- O processo executa o binário indicado pela configuração privada
  `/home/bill/.config/positronic/native.json`. Release e hash configurados
  coincidem: SHA-256
  `8354a31703e483894b18713754469696b4b67353e9f847ff08dc8575b5e89599`.
  Perfil efetivo `docker`, endpoint autenticado HTTPS em `127.0.0.1:4096`,
  HOME `/home/bill/.positronic`, projetos `/home/bill`, configuração
  `positronic/opencode.example.jsonc` e banco existente
  `/home/bill/.positronic/runtime/data/opencode/opencode-positronic-oci.db`.
  O endpoint Docker configurado é `unix:///var/run/docker.sock`; o Engine
  consultado respondeu com o UUID pinado
  `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`. O serviço Docker principal está
  inativo, o executor Docker está ativo; não foi feita mutação de serviço.
- A falha histórica de E3 não persiste no boot atual. A journal dos boots
  anteriores só guarda o diagnóstico genérico de preflight (verificar config
  privada, hash, ownership, diretório, Engine e porta), status 78, seguido
  de `loopback connection refused` no `ExecStartPost`; ela não preserva qual
  validação individual falhou. No boot atual, health autenticado valida
  configuração, hash, identidade do processo/listener e versão; a leitura
  MCP valida health e conclui. Logo não foi necessário reconciliar nem
  reiniciar a autoridade. Causa mais específica do status 78 anterior segue
  indeterminada; não foi atribuída ao provider.
- Baseline autenticada: health saudável; MCP `degraded`, com agentmail,
  deep-research, weather e osm `ready`, e khan-calendar e notes
  `not-started`. No cgroup do serviço, `memory.max=5368709120` (5 GiB),
  amostra `memory.current=5368659968`, pico `5368782848`; `memory.events`
  registra `max=3429777`, `oom=0`, `oom_kill=0`. O processo servidor tinha
  RSS de 1,758,072 KiB; `memory.stat` mostrava aproximadamente 1.70 GiB
  anônimos, 2.92 GiB de file cache e 386 MiB de kernel. Portanto não houve
  OOM nem reinício observado, mas o cgroup está praticamente no limite e
  apresenta pressão/reclaim; isso permanece risco da Issue 0037.
- A release instalada observada (`8c6b…`) não é a candidata E7
  `0.1.0-native.52dfe95ad8bd.613d85d311b8` (fixture qualificada). Esta
  inspeção não instalou release nem alterou o runtime; a correlação com a
  candidata instalada pertence à próxima task de E8.

### E8 — candidata E7 instalada e verificada após reboot — 2026-11-19

- A candidata E7 original e sua fixture em `/tmp` não sobreviveram ao reboot.
  Recriei uma candidata limpa do HEAD commitado `542e2caba153a69ef61a74a0f6e70f974b6ae154`
  com Bun 1.4.2 em
  `/tmp/positronic-issue0041-e8-build-20261119T234500Z/release`. A versão é
  `0.1.0-native.542e2caba153.9e88d87e6c5c`, `dirty: false`, source tree
  `9e88d87e6c5c8a7b58eca15bfc595b02d38aecd5f8eb83fefb0e7fa14314cdd7` e
  SHA-256 do binário `570282866d0e123f9a4cb3720915912ea6956409d32225a848d80ebc8f9ac8a5`.
  A fixture completa passou como `qualified`, `failures: []`, em
  `/tmp/positronic-native-tui-chat-7arenumn`; cobriu streaming Alpha e Beta,
  troca persistente após reabertura, seleção inelegível sem chamada/fallback,
  falha de transporte e HTTP 401 sem retry.
- Antes da parada, o serviço antigo estava saudável, sem restart, na versão
  `0.1.0-native.8c6b4c48731c.23aea5a73aca`; o Engine pinado respondeu pelo
  ID esperado. `/api/session/active` e `/session/status` estavam vazios. A
  leitura SQLite encontrou 160 sessões, 31 inputs e zero inputs sem
  `promoted_seq`. O inventário persistido do executor tinha 48 jobs, todos
  terminais (43 `succeeded`, 5 `failed`); o executor permaneceu ativo e seu
  processo host-owned foi preservado. Os quatro containers MCP filhos foram
  correlacionados ao mesmo owner/instance deste HOME e deixados para o ciclo
  suportado de stop/reconcile.
- A amostra imediatamente anterior à instalação foi `memory.current`
  687.407.104 bytes e `memory.peak` 1.230.376.960; todos os contadores OOM
  eram zero. Readiness estava `degraded`, com agentmail, deep-research,
  weather e osm `ready`, e khan-calendar e notes `not-started`, igual à
  baseline E8. A sessão anterior `ses_ea6b920d8ffevhkZXO1qigyp20` foi listada
  pela API, seus metadados foram lidos e uma página de mensagem foi retornada
  sem registrar conteúdo.
- O instalador suportado publicou o pacote
  `dc36de22cf3215bce5827e3cf40b6607c333126e0755e0193b11deef37463da3`, mantendo
  HOME `/home/bill/.positronic`, projetos `/home/bill`, configuração
  `positronic/opencode.example.jsonc`, banco
  `runtime/data/opencode/opencode-positronic-oci.db`, perfil Docker, Engine
  `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, bridge/policy existentes e Journal
  OKF habilitado. O backup consistente é
  `/home/bill/.local/state/positronic/backups/native-6ajm5x82`; o banco do
  backup passou `integrity_check` e o registro aponta para a release nativa
  anterior preservada em
  `/home/bill/.local/share/positronic/native/5cc05352dda88fb47f8cec7c97351a5392078aa02a2ab5eb3fb3c8ab26cefe5a`.
- Após a ativação, a unit está `active`, PID 311738, `NRestarts=0`. Launcher,
  health autenticado, configuração e `build.json` concordam na versão
  `0.1.0-native.542e2caba153.9e88d87e6c5c`; hash configurado, registrado e
  calculado do binário concordam. O banco mantém 160 sessões e 31 inputs,
  zero pendentes, e `quick_check` retorna `ok`. A mesma sessão histórica e sua
  página foram lidas pela API após o restart. Uma TUI nova via launcher padrão
  exibiu o prompt de chat no PTY sem enviar mensagem.
- Readiness MCP pós-instalação permanece igual à baseline (quatro `ready`, dois
  `not-started`). Memória após a inicialização: `memory.current` 654.643.200,
  `memory.peak` 1.168.101.376 bytes; `oom`, `oom_kill` e `oom_group_kill`
  seguem zero. Health saudável. A task de instalação está concluída; as provas
  com providers reais e os critérios restantes de E8 foram concluídos na
  atualização posterior desta seção.

### E8 — providers do relato e elegibilidade V2 — 2026-11-20

**Correção:** a conclusão de elegibilidade e conexão abaixo foi baseada em
`/provider` legado, não no catálogo efetivo V2. A reconciliação posterior nesta
seção de E8 substitui essa conclusão; OpenAI segue sem conexão V2.

- O relato/inputs reconciliados em E1 e E3 identificam OpenAI (`openai`), Kimi
  For Coding (`kimi-code-plan-global`) e MiniMax (`minimax`). Na authority TLS
  autenticada, `GET /experimental/positronic/placement/instance` retornou
  instance `73fa2a7ba39d9d22b32d567bc932e1f7638ccafb2a527bc5c177f326a51721ad`.
  Consultei `GET /provider` roteado para a Location
  `/home/bill/.positronic`, HOME efetivo da instalação. O endpoint `/location`
  respondeu 403 e não foi usado como evidência.
- A configuração nativa efetiva continua apontando para esse HOME, o banco
  existente `runtime/data/opencode/opencode-positronic-oci.db` e
  `positronic/opencode.example.jsonc`. A resposta V2 de `/provider` lista os
  três IDs em `connected`, com credenciais já configuradas no armazenamento
  suportado; `positronic providers list` também mostrou credenciais para
  OpenAI OAuth, Kimi For Coding API e MiniMax API. Valores não foram lidos,
  exibidos nem alterados e não foi necessário iniciar fluxo de login.
- Os metadados V2 mostram `openai/gpt-6-luna` `active`, API
  `@ai-sdk/openai`, variantes `none/low/medium/high/xhigh/max`; e
  `kimi-code-plan-global/kimi-for-coding` `active`, API
  `@ai-sdk/openai-compatible`, endpoint `https://api.kimi.ai/coding/v1`,
  variantes `none/low/high/max`. Ambos os modelos rejeitados em E3 estão
  elegíveis agora. MiniMax `MiniMax-M3` e `MiniMax-M3.1-Flash` também estão
  `active` no mesmo catálogo V2, com endpoints MiniMax e variantes disponíveis.
  Assim, a disposição dos modelos originais de OpenAI e Kimi é retestar os
  modelos originais; não foi preciso substituí-los por outro modelo do provider.
- A lista V1 de `positronic models` foi usada apenas para checagem cruzada; a
  conclusão de elegibilidade acima vem dos metadados V2 da authority. Não houve
  chamadas de chat reais nesta task. Os turnos curtos, correlação visível e
  persistida e observação de resultado/custo continuam na task seguinte de E8.

### E8 — turnos na TUI instalada e correção do catálogo — 2026-11-19/20

- A authority serviu `0.1.0-native.542e2caba153.9e88d87e6c5c`. A consulta
  correta `GET /api/model` e `GET /api/integration`, com Location explícita,
  revelou que MiniMax tinha uma conexão V2, enquanto OpenAI e Kimi tinham
  zero. O endpoint legado `/provider` da seção anterior não prova conexão nem
  elegibilidade no runner V2. Antes da reconexão, apenas os modelos MiniMax
  apareciam no catálogo V2 e no seletor, inclusive na Location
  `/home/bill/.positronic`.
- A conexão Kimi foi estabelecida por `POST /api/integration/kimi-code-plan-global/connect/key`,
  usando em memória a chave API já existente no armazenamento legado, sem
  exibir seu valor ou alterar a credencial original. A resposta foi 204; a
  integração passou a ter uma conexão e `kimi-for-coding` passou a constar em
  `/api/model`. OpenAI conserva OAuth legado, mas não possui conexão V2;
  `openai/gpt-6-luna` não está disponível no catálogo V2. A conexão suportada
  exige um login OAuth interativo ou uma chave API apropriada. Não foi enviado
  turno OpenAI.
- MiniMax: a TUI nova mostrou `minimax/MiniMax-M3` no prompt e enviou um
  único input `msg_197de6a710b244418a23e22b3ded8ada`, sessão
  `ses_2e0276d0280a4bdf94f12f4c1066937d`, Location `/home/bill` retornada
  pela projeção. Admissão/promoção nas sequências 1/2, `step.started` 4 com
  o mesmo modelo e `step.failed` 5 com `transport`/`TransportError`; a TUI
  exibiu `HTTP transport failed`. A configuração do catálogo aponta para
  `https://api.minimax.io/anthropic/v1`, mas não há evidência de resposta HTTP
  ou de destino efetivamente alcançado. Sondagem anônima posterior no host
  teve timeout de resolução DNS; esse sinal não prova a causa da falha do
  turno. Não há custo observado nem texto de resposta.
- Na mesma sessão, selecionei `minimax/MiniMax-M3.1-Flash`; o evento durável
  `model.switched` é sequência 6. Após reabertura, o prompt e o seletor
  mostraram a nova escolha e a projeção retornou o mesmo modelo e Location.
  O banco manteve um único input e nenhum novo step; não houve novo envio.
- Kimi: uma TUI nova mostrou `kimi-code-plan-global/kimi-for-coding` e
  enviou o input `msg_a77e7e202597433b92a62333b275e347`, sessão
  `ses_29a5ce849c814391bcd15e5e4f1b77c6`, Location
  `/home/bill/.positronic`. Admissão/promoção 1/2, `step.started` 4 com o
  mesmo modelo, `text.started`/`text.ended` 7/8 e `step.ended` 9 com
  `finish: stop` e custo registrado 0. A TUI mostrou texto durante o turno;
  a projeção manteve a seleção. O catálogo configura
  `https://api.kimi.ai/coding/v1`; o sucesso demonstra resposta do provider,
  mas não foi capturada evidência independente do destino efetivo do socket.
- Após os turnos, `/api/session/active` retornou vazio. Esta rodada inicial
  ficou incompleta: a conexão e prova OpenAI, a prova positiva MiniMax e a
  observação sanitizada do destino efetivo foram concluídas nas atualizações
  posteriores de E8. Não repetir o input MiniMax original; seu resultado foi
  reconciliado acima.

### E8 — OAuth OpenAI e nova tentativa MiniMax — 2026-11-20

- O login de Bill pelo seletor da TUI concluiu o fluxo legado e não criou
  conexão V2. O código da TUI instalada usa `provider.oauth` legado. Iniciei
  o método suportado `chatgpt-browser` da integração V2 e Bill concluiu a
  autorização no navegador. `/api/integration` passou a mostrar uma conexão
  OpenAI, e `/api/model` passou a listar `openai/gpt-6-luna`; a elegibilidade
  de catálogo agora está confirmada. O valor das credenciais não foi registrado.
- A TUI nova mostrou `GPT-6 Luna` e admitiu o input
  `msg_22223a986e5f42fdb9ec80987962068b` na sessão
  `ses_684a4b32305b4c1ba034999d774a22a8`, Location
  `/home/bill/.positronic`; admissão/promoção 1/2 e `step.started` 4
  confirmam `openai/gpt-6-luna`. O `step.failed` 5 registrou HTTP 401,
  categoria `authentication`, código `invalid_request_error` e correlação
  `req_5c04119867ec447193881c1704e7788a`; a resposta indicou ausência do
  escopo `api.responses.write` e foi mostrada na TUI. Nenhuma resposta de
  texto ou custo foi observada. A projeção conservou a seleção.
- A inspeção do código aponta uma lacuna de integração: o resolver V2 usa o
  access token OAuth como credencial do modelo, e o plugin V2 configura
  Responses sem o redirecionamento implementado pelo plugin legado de
  ChatGPT para o endpoint Codex. Isso é uma hipótese técnica consistente com
  o 401, ainda sem captura independente do destino efetivo da chamada.
  Corrigir e verificar esse caminho antes de outra prova OpenAI; não atribuir
  o erro à conta de Bill nem repetir o input já reconciliado.
- Após o DNS de `api.minimax.io` voltar a resolver, executei uma nova prova
  MiniMax em sessão própria, com input
  `msg_c873b8775c8c40e6908a7909ffd02a7b`, sessão
  `ses_853f8f78e0d34a9ab51c1702983cd46e`, Location
  `/home/bill/.positronic`. O seletor, prompt, projeção e `step.started` 4
  identificaram `minimax/MiniMax-M3`; admissão/promoção 1/2, texto 5/6 e
  `step.ended` 7 com `finish: stop` e custo registrado 0. A TUI exibiu texto.
  A resposta prova o turno positivo, sem capturar independentemente o socket.
  Após as duas tentativas, `/api/session/active` retornou vazio.
- A correção e prova positiva OpenAI, além da correlação sanitizada do destino,
  foram concluídas na atualização E8 abaixo. O input que recebeu 401 permanece
  reconciliado e não foi reenviado.

### E8 — correção OAuth ChatGPT, fixture e instalação — 2026-11-20

- O runner V2 distingue os métodos OAuth ChatGPT da OpenAI das chaves API e
  dos demais providers. Para esses métodos, prepara a rota Codex Responses,
  envia o modelo selecionado e usa o token e o identificador de conta apenas
  nos cabeçalhos; separa instruções e força `store: false`. O executor passa a
  redigir o identificador de conta também quando refletido por erros HTTP.
- No checkout, a fixture do executor observou URL, modelo, autenticação e
  resposta SSE de teste; um HTTP 401 e erro SSE simulados confirmaram a
  redação de token e conta. Passaram `bun test test/session-runner-model.test.ts`
  (15 testes), `bun test test/executor.test.ts` (16 testes), typechecks de
  core e llm, `positronic-fork.py verify` e `git diff --check`.
- A candidata limpa do commit `6cfc7456f1508ccc15082ff93babf0b85b696826`,
  Bun 1.4.2, versão `0.1.0-native.6cfc7456f150.def18ca19587`, tem binário
  SHA-256 `c40eab4d737dddb9481be988d48158f17472d3001637a725ff91dffb1bc6755d`.
  A fixture geral da TUI passou em
  `/tmp/positronic-native-tui-chat-vnoo_t2w`. A fixture OAuth específica
  `positronic/tests/native-chatgpt-oauth-fixture.py`, executada contra a
  mesma release em `/tmp/positronic-chatgpt-oauth-fixture-2ork1h59`, usou
  HOME e credenciais sintéticas e proxy TLS loopback: duas sessões da TUI
  enviaram `gpt-6-luna` para `/backend-api/codex/responses`, com autenticação
  e conta corretas, instruções e `store: false`. A resposta positiva e o
  HTTP 401 controlado foram mostrados; o modelo foi confirmado em
  `step.started`, os valores sintéticos sensíveis não apareceram na TUI nem
  no resultado durável, e as sessões voltaram a ocioso. O proxy capturou o
  destino e o modelo, não credenciais reais.
- Antes da parada, health da release `542e2caba153` estava saudável; os
  inventários V1 e V2 de sessões estavam vazios, havia 164 sessões, 35 inputs
  e nenhum input sem promoção. Os 48 jobs VCS estavam terminais (43 sucesso,
  5 falhas); o inventário de manutenção não tinha job ativo. O HOME pertencia
  ao UID 1000. Readiness MCP era `degraded` com quatro prontos e dois não
  iniciados, igual à baseline. O instalador suportado preservou HOME,
  projetos, configuração, perfil Docker e Journal OKF, criando
  `/home/bill/.local/state/positronic/backups/native-m08im6it`; o banco do
  backup passou `quick_check` e aponta para a release anterior preservada
  `dc36de22cf3215bce5827e3cf40b6607c333126e0755e0193b11deef37463da3`.
- A release instalada é o pacote
  `b58485fc7afcdaea10e328d642537d99abe1ab52ffe115a7915ba1d48ab28452`.
  Health e `positronic --version` reportaram a versão da candidata; o hash do
  binário corresponde à configuração; unit ativa, PID 443081, zero restarts.
  A readiness MCP manteve os mesmos estados; uma página de sessão histórica
  foi lida e o banco ativo passou `quick_check`. Após a prova, a memória do
  cgroup era 3.443.589.120 bytes e os contadores OOM eram zero.
- Uma TUI nova selecionou `openai/gpt-6-luna` e admitiu o input
  `msg_72c69cd18f2b4f73976cb916ce4b45d0` na sessão
  `ses_a415980315294de2a9369de3f7a5a656`, Location
  `/home/bill/.positronic`. Admissão/promoção 1/2, `step.started` 4 com o
  modelo escolhido, texto 5/6 visível na TUI e `step.ended` 7 com
  `finish: stop` e custo registrado 0. A projeção preservou a escolha e a
  lista de sessões ativas voltou vazia. O input anterior com 401 permanece
  reconciliado sem reenvio. A fixture prova o destino da implementação; não
  houve captura independente do socket do turno real.

**E8 concluída.** Foram exercitadas sessões novas por provider confirmado e
elegível, incluindo MiniMax, Kimi e OpenAI. A fixture verificou o destino
efetivo da rota OAuth ChatGPT e os metadados da chamada de forma sanitizada;
para o turno real OpenAI, a evidência correlaciona seleção visível, Location,
admissão, modelo em `step.started`, texto, término, projeção e retorno a ocioso,
sem afirmar captura independente do socket. A troca de modelo foi persistida e
confirmada no seletor, no prompt e na projeção após reabrir a TUI, sem chamada
adicional. As tentativas de resultado incerto foram reconciliadas pelos IDs
originais antes de novos envios. A release instalada, fixture, baseline, backup
e caminho de retorno estão registrados nesta seção; não há trabalho restante
para E8.


### Reconciliação de critérios — 2026-11-24

A issue 0041 foi atualizada para marcar os critérios demonstrados pela E8:
turnos novos em MiniMax, Kimi e OpenAI, reconciliação por ID, resposta visível
e artefato instalado. A causa histórica específica do erro de transporte
MiniMax segue indeterminada e está declarada como limite; não foi atribuída
causa sem evidência.
