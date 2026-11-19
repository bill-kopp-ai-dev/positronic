# Plano 7 — Restaurar o chat da TUI nativa (Issue 0041)

**Prioridade máxima.** Começar por este plano. O número 07 é o identificador no índice.
**Estado em 2026-11-19.** E1–E3 concluíram a reprodução e o diagnóstico.
A TUI pode oferecer modelos que o runner V2 rejeita antes do HTTP. A troca
persiste, mas o prompt reaberto pode mostrar o modelo anterior. Um turno
MiniMax gravou a resposta sem exibi-la ao vivo na TUI padrão. Outro falhou
no transporte sem status HTTP e com causa específica indeterminada.
E4 e E5 registram a correção da persistência e a instalação anterior.
A próxima etapa é E6, seguida da prova isolada em E7 e da prova instalada em E8.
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

## Ordem de execução

1. Em E6, usar a fixture de E1/E2 para alinhar catálogo, seleção exibida e
   resolução no mesmo contexto. Provar que Alpha e Beta são elegíveis e que
   a reabertura mostra a escolha durável. Produzir um resultado rastreável
   também quando a execução falha antes do step.
2. Em E7, exercitar a TUI padrão contra a candidata isolada. Correlacionar
   o destino HTTP por input e provar streaming ao vivo, erro acionável e
   retorno ao estado ocioso.
3. Em E8, verificar a autoridade nativa e a baseline operacional antes da
   instalação autorizada, preparar as conexões V2 e qualificar a mesma
   candidata com os providers reais do relato. A falha de preflight
   observada no fim de E3 precisa ser reconciliada no host se persistir.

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

- [ ] Fazer a TUI padrão aplicar as atualizações V2 ao estado que o
  renderer consome. Partir do caminho entre `/global/event`, `DataProvider`
  e `SyncProvider` identificado em E3. Cobrir texto parcial, texto final,
  falha e transição para ocioso, com reabertura que hidrate o histórico
  sem duplicar mensagens ou partes.
- [ ] Em `packages/llm/src/route/executor.ts`, preservar a categoria de
  transporte e o subtipo seguro quando o runtime o fornecer. Para uma
  resposta HTTP, preservar status e código permitido quando disponíveis.
  Manter categoria genérica de transporte quando a causa for indeterminada.
  Verificar a distinção entre erro local, transporte sem resposta e erro HTTP,
  incluindo autenticação, permissão, request/modelo, cota, taxa e erro do
  provider nos checks do executor. Usar os campos permitidos de E3 ao
  registrar ou apresentar essas falhas.
- [ ] Preparar a fixture para verificar a candidata isolada e a entrega ao
  vivo. Usar a identidade da release passada à fixture. Fazer o proxy repassar
  o stream à medida que chega ou usar um caminho direto para `/global/event`.
  Extrair o modelo resolvido dos eventos duráveis, pois o resultado atual
  fixa esse campo como ausente. Correlacionar cada requisição do endpoint e
  a respectiva janela de saída do PTY com o input enviado. A presença de
  qualquer resposta na transcrição inteira é insuficiente para aprovar a troca.
- [ ] Executar o cenário positivo pelo launcher sem argumentos. Enviar um
  prompt novo com Alpha, trocar para Beta, reabrir a mesma sessão no mesmo
  diretório e Location e enviar um segundo input com ID próprio. Em cada
  turno, confirmar seleção, admissão, promoção, modelo em `step.started` e
  uma única chamada ao destino correspondente, com o ID de modelo esperado.
  Usar marcadores exclusivos por turno, ausentes do prompt e da TUI inicial.
  Confirmar no PTY o trecho parcial antes de liberar o trecho final no
  endpoint. Aguardar o texto completo, o término durável e o prompt ocioso.
- [ ] Pela TUI padrão, exercitar seleção persistida inelegível, falha de
  transporte sem resposta e uma resposta HTTP controlada de erro. Confirmar
  o erro acionável e o retorno a ocioso em cada cenário. Para a seleção
  inelegível, comprovar zero requests e ausência de fallback. Usar valores
  sentinela para verificar que segredos e corpos brutos ficam fora do
  diagnóstico e da saída exibida. Registrar o resultado por cenário e
  distinguir a reprodução histórica do critério de sucesso da candidata.

## 8. Qualificar o chat completo na release nativa instalada

- [ ] Revalidar launcher, unit, binário, HOME, banco, Engine e identidade
  da autoridade instalada. Se o preflight com status 78 observado em E3
  persistir, identificar a condição no host e reconciliar a disponibilidade
  pelo procedimento nativo do Plano 3. Registrar o bloqueio concreto se a
  condição impedir a prova instalada. A investigação do host pode ocorrer
  em paralelo ao trabalho isolado de E6 e E7.
- [ ] Usar o mesmo artefato da prova de E7 na instalação autorizada.
  Se houver novo build, usar o Bun fixado e verificar o artefato resultante
  na fixture antes de instalar. Conferir sessões, inputs, jobs e ownership
  antes da parada e seguir o procedimento nativo de E5. Confirmar backup,
  versão servida, health, sessões preservadas, readiness MCP e memória.
- [ ] Confirmar os providers do relato, incluindo MiniMax e os outros
  dois providers ativos escolhidos por Bill. Conferir a conexão ativa e
  pelo menos um modelo elegível na Location efetiva pelos metadados V2.
  Quando necessário, restabelecer a conexão pelo fluxo de integração
  suportado no escopo autorizado e preservar o HOME e as credenciais
  existentes. Registrar eventual bloqueio de integração. Para OpenAI,
  registrar a disposição de `gpt-6-luna` e usar um modelo elegível para
  a prova positiva se a conexão estiver operacional.
- [ ] Abrir uma TUI nova por `positronic` e executar um turno curto em
  sessão nova por provider confirmado, com IDs próprios. Correlacionar
  seleção, admissão, modelo resolvido, chamada, texto visível durante o turno
  e retorno ao estado ocioso. Conferir também a seleção exibida após reabrir
  uma sessão com troca persistida. Reconciliar pelo ID original qualquer
  tentativa de resultado incerto antes de considerar um novo envio.
- [ ] Registrar versão, modelo, resultado e custo quando disponível por
  provider. Se MiniMax voltar a falhar no transporte, coletar a categoria
  sanitizada e os sinais do processo nativo para investigar o subtipo no
  mesmo contexto. Se houver resposta HTTP de erro, registrar status, código
  permitido e correlação quando disponíveis. Se o erro anterior não voltar,
  registrar o resultado da nova rodada e manter a causa histórica como
  indeterminada. Registrar o estado operacional ao fim e manter a issue
  aberta enquanto faltar a prova de chat na TUI padrão instalada.

## Critérios de conclusão

- [ ] O chat iniciado por `positronic` mostra texto durante o turno e volta
  a ocioso com o provider e modelo selecionados na release nativa identificada.
  O prompt reaberto reflete a última troca durável.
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
