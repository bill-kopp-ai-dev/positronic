# Seleção explícita de projeto por sessão

> **Arquivo histórico:** conclusão registrada no escopo e ambiente da época. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define execução nativa como alvo; este registro não comprova qualificação nativa nem encerra pendências de outras issues.


> Investigação posterior: [Issue 0038](../../issues/closed/0038-projects-navigator-operator-open-misleading-on-fresh-home.md) registra a ambiguidade entre a seleção global persistida `OPERATOR OPEN` e uma Home recém-aberta sem destino, observada após a qualificação deste plano.

## Incidente operacional — diagnóstico de 2026-11-15

Bill solicitou investigar a lentidão e a queda, começando pelas imagens Docker e
pelo rollout Deep Research. Esta investigação autoriza consultas e este registro;
não realizou restart, alteração de configuração/policy, instalação ou chamadas
pagas ao provider. Horários abaixo em America/Sao_Paulo (UTC−03).

**Queda confirmada.** O container `positronic-agent-server-1`, ID
`545a399002148f8701fd122071b2c8d971d45157b04df5d28f2085f94ef54922`, encerrou
às 08:36:51 com exit 137 e `OOMKilled=true`. O journal do kernel às 08:36:50
confirma `CONSTRAINT_MEMCG` e a morte do `opencode` PID 3612, com
`anon-rss:4958744kB`. O container tem limite de 5 GiB e MemorySwap também de
5 GiB, sem swap adicional. Isso demonstra esgotamento do limite do container,
não falta de RAM total do host. A imagem efetiva é `sha256:93f40474252a…`,
versão `0.1.0-dev.2818c8529be0`, deployment `real-93f40474252a`.

**Tempestade de reconexão comprovada nos registros e explicada pelo código.**
Entre 08:02:23 e 08:36:50, filtrando o audit por `id=deep-research`, há 5.950
inícios de aquisição e 5.948 falhas `execution-acquire-failed`, estágio
`acquire`, sem sucesso desse servidor no intervalo. O log de aplicação contém
5.953 mensagens `server unavailable` e 5.953 `cleanup-pending` no período de
boot até a queda; essas contagens têm filtros diferentes do audit por ID.
O caminho existe também no commit da imagem instalada, `2818c8529be0`:

1. `packages/opencode/src/mcp/index.ts`, `refreshManaged`, só reutiliza sem
   reconectar um comando igual quando seu cliente está conectado. Um servidor
   falho é tentado novamente por chamadas de status, snapshot e outras leituras.
2. `createAndStore` chama `closeClient` quando a criação falha; `closeClient`
   publica `ToolsChanged` mesmo quando não existe cliente para fechar.
3. `packages/opencode/src/mcp/location-tools.ts` reage ao evento criando uma
   fiber de refresh; o refresh chama `mcp.snapshot()`, que volta a executar
   `refreshManaged`. Falha persistente realimenta o ciclo, sem cooldown.

Esse ciclo produz trabalho, auditoria com fsync e eventos continuamente, sendo
um defeito concreto do agente compatível com a degradação observada. Não foi
medido um fator de lentidão de 10× nem coletado heap/profile antes do OOM;
portanto ainda não está demonstrado qual retenção/alocação consumiu os 5 GiB.
As fibers disparadas por evento e eventual acúmulo de trabalho precisam ser
medidos na correção, sem declarar um vazamento específico por inferência.

**Deep Research: rollout registrado, executor incompatível.** O registry atual
aponta para a candidata direta `sha256:b0a9fd2e48a34050d49b34fbc89a73a867aa5446092161218005da4ee6c6affc`,
revisão 24, configurationId `444dc8b6-2736-4ed5-bb7a-1c83fb4ee297`.
A imagem existe no Engine host e sua label revision é
`2159fe1ced4bfc7345ab489bf6a9d03b55324bc8`. O audit registra update-image
committed em 2026-11-14 às 23:07:10 e config committed às 23:10:52.
Isso é evidência operacional posterior ao estado E6 pendente no plano
`/home/bill/Projects/percival-deep-research/docs/plans/2026-11-14-tools-batch-remediation.md`;
não comprova smoke de aplicação da candidata.

O executor ativo usa `real-c97b2ffa6d3a/executor-policy.json`, cujo comando
aprovado de Deep Research ainda termina em `sha256:55e0cec23cf1…`.
Sua `maintenance-policy.json` possui receitas somente para weather, notes e
khan-calendar. Pelo handler `acquire` em
`packages/positronic-mcp-docker/src/executor.ts`, o comando novo não é igual
ao aprovado; `Maintenance.allows` também recusa servidor sem receita.
Assim, a configuração atual é incompatível com a autorização de aquisição,
antes de iniciar o processo Python ou chamar inferência. O audit sanitizado
não preserva a exceção original de cada tentativa histórica; não atribuir
todas as falhas anteriores ao update à nova imagem.

O container `percival-mcp-deep-research`, que permanece rodando com imagem
`sha256:52dc1bed7a89…` e aproximadamente 97 MiB no snapshot, pertence à stack
Percival/Nanobot. Ele não é o MCP gerenciado do Positronic e não demonstra
saúde ou uso da candidata nova por este agente. A sessão investigada e seus
três filhos diretos não possuem chamadas às tools Deep Research nos parts
persistidos consultados; há ferramentas locais e tarefas de exploração.
As capturas também mostram `uv` e `python3` ausentes no PATH do agente,
embora o Python da `.venv` funcione: obstáculo adicional ao trabalho solicitado,
sem prova de que seja a causa do OOM.

**Recuperação impedida por Engine errado.** O contexto Docker corrente do
usuário é `desktop-linux`, socket `~/.docker/desktop/docker.sock`. A unit
`positronic-docker.service` invoca Docker Compose sem fixar o endpoint e
entra em auto-restart: o journal mostra Engine `docker-desktop` e
`No such image: sha256:93f40474252a…`. Com
`docker --host unix:///var/run/docker.sock`, a imagem e o container encerrado
existem no Engine `omarchy-main`. O executor, por sua vez, fixa
`DOCKER_CONTEXT=default` na unit. A diferença de diretórios das deployments
não prova erro de socket: o Compose do agente monta explicitamente a bridge
de `real-c97b2ffa6d3a`, conforme o rollout anterior.

**Encaminhamento técnico, ainda não executado:** interromper a realimentação
de eventos e tornar leituras de estado incapazes de provocar retries ilimitados;
reconciliar a autorização do Deep Research pelo fluxo suportado, preservando
montagens e credenciais; fixar o Engine host no caminho operacional do serviço
e launcher; só então recuperar o agente com backup e observação de memória,
contagem de tentativas e sessão. Aumentar memória sozinho não corrige o ciclo.
Não retomar automaticamente trabalho de provider interrompido pelo crash.
As capturas 08:45 mostram a falha MCP/projeto stale; as de 08:50 mostram a
perda de conexão posterior ao OOM. Não há evidência suficiente para atribuir
o rótulo stale a uma alteração durável indevida de placement.

**Status:** P0–P7 têm entregas e evidências registradas; P8.1–P8.7 foram executadas e qualificadas em 2026-11-14. A apresentação do projeto e o Navigator foram validados no checkout e na candidata Docker instalada; a imagem anterior e o backup operacional permanecem preservados.
**Data:** 2026-11-13, America/Sao_Paulo.  
**Origem:** Bill relatou abertura bem-sucedida por `/project-open percival-deep-research`, indicador mostrando o projeto e resposta do agente informando ausência de projeto ativo.  
**Predecessor:** [plano da Issue 0036](POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md).
**Contratos relacionados:** ADRs [0007 §6](../../decisions/0007-projects-registry.md), [0049](../../decisions/0049-tui-project-indicator.md), [0043](../../decisions/0043-core-boundary.md) e [0055](../../decisions/0055-trusted-host-docker-access.md).

## 1. Objetivo e autorização

Fazer a seleção explícita de projeto na conversa produzir uma única realidade verificável: projeto apresentado na TUI, capsule entregue ao modelo e localização utilizada pelas ferramentas devem corresponder à sessão selecionada.

Bill solicitou este plano após concordar com a proExcelenteposta de vincular o projeto à sessão, dar prioridade à seleção explícita e preservar conversas paralelas. Este documento registra o trabalho proposto; sua criação não executa migração, implementação, build, instalação, reinício ou alteração de sessões operacionais. A execução posterior deve seguir a autorização de Bill para o escopo solicitado, sem aprovação adicional por etapa técnica rotineira.

Este plano será o registro técnico principal dessa melhoria. A Issue 0036 mantém o histórico da correção de comandos e runtime. Não criar relatórios paralelos nem presumir um número de issue ainda não reservado.

## 2. Diagnóstico e evidências disponíveis

As capturas `screenshot-2026-11-13_23-39-{06,12,24}-foot.png`, em `/home/bill/Pictures/Screenshots`, mostram o indicador “Percival Deep Research”, o caminho `.positronic` no rodapé da conversa e a resposta “nenhum projeto está ativo nesta sessão”. A leitura de `$POSITRONIC_HOME/state.json` confirmou `activeProjectPath=/home/bill/Projects/percival-deep-research`.

O caminho de código explica a divergência:

| Componente                                  | Comportamento atual                                                                                              | Consequência                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| TUI, `component/prompt/index.tsx`           | Intercepta `/project-open` e chama `POST /experimental/positronic/projects/:keyOrName/open` sem vínculo à sessão | Abre a seleção do operador, sem mudar a conversa        |
| Handler de Projects e `RegistryImpl.open()` | Atualizam seleção do processo e persistem `state.json`                                                           | O sucesso não prova seleção efetiva da sessão           |
| Indicador, `project-indicator/store.ts`     | Consulta `/projects/opened`                                                                                      | Exibe a seleção do operador, conforme ADR 0049          |
| `RegistryImpl.sessionSelection()`           | Sessão no HOME Positronic ou escopo global explícito seleciona nenhum projeto antes dos fallbacks                | A seleção persistida não alcança essa sessão            |
| `system-context/positronic.ts`              | Resolve a seleção a cada turno a partir do diretório da sessão                                                   | O contexto pode conter `positronic_active_project=none` |
| `GlobalAgent.context()`                     | Usa a seleção efetiva para capsule e target de Journal                                                           | Instruções e Journal do projeto não são selecionados    |

Limite da investigação: não houve captura do prompt interno daquela chamada ao modelo. O diagnóstico combina capturas, estado persistido e leitura estática; P0 deve reproduzir o contexto com fixture real, sem depender da resposta probabilística do modelo.

Há uma restrição adicional relevante: `packages/core/src/control-plane/move-session.ts` recusa destinos com outro `ProjectV2.ID`. Seu evento `SessionEvent.Moved` altera localização, mas o projector não troca `project_id`. Portanto, a movimentação existente não atende à troca global → projeto ou projeto A → B. Não remover essa validação nem reutilizar esse evento sem um contrato novo e completo.

## 3. Contrato alvo

### 3.1 Identidade, seleção e localização

- `projectKey` Positronic continua derivada do caminho canônico validado da capsule; não se confunde com `ProjectV2.ID` upstream.
- A seleção explícita pertence ao `sessionID`, é durável e é resolvida pelo servidor. O cliente envia o identificador, nunca um resumo confiável de projeto, uma concessão de autoridade ou um caminho já declarado como validado.
- Em uma sessão existente, `/project-open` preserva `sessionID` e histórico, vincula o projeto e muda a localização da sessão para a raiz validada desse projeto pela operação suportada descrita em P2. Não cria outra conversa silenciosamente.
- A operação de seleção não copia, move, descarta, aplica patches ou modifica arquivos dos repositórios. A transferência de alterações Git oferecida por `MoveSession` não faz parte desta melhoria.
- Um snapshot coerente contém vínculo Positronic, localização, projeto upstream resolvido e revisão. Todos os consumidores observam a transição confirmada; não manter um segundo cwd mutável apenas na TUI ou no shell.
- Vínculo e localização são persistidos de forma coordenada. A localização executável permanece a autoridade para serviços Location-scoped; o vínculo explícito identifica a intenção do operador e deve concordar com ela.
- Reabrir o mesmo projeto conserva um subdiretório/worktree já válido da sessão; a primeira seleção ou a troca para outro projeto usa a raiz da capsule. Preservar o reconhecimento de worktrees autorizados pela ADR 0007.

### 3.2 Precedência e estados

Para sessões sem vínculo explícito, preservar a resolução R1 existente. Para sessões com vínculo, aplicar:

1. Seleção explícita válida da sessão, coerente com sua localização.
2. Sem seleção explícita: diretório da sessão correspondente a capsule registrada.
3. Sem seleção explícita e fora do HOME global: `OPENCODE_PROJECT` válido.
4. Sem seleção explícita e fora do HOME global: seleção persistida do operador.
5. Nenhum projeto ativo.

O HOME Positronic continua global para sessões sem vínculo. Escopo explicitamente global de tarefas agendadas ou operações globais continua soberano nessa execução; não deve receber projeto por herança acidental. A mudança explícita da conversa deixa de depender de interpretar o HOME como projeto.

Vínculo explícito que perdeu capsule, caminho ou coerência retorna `project-unavailable`; não cai silenciosamente em outro projeto via env/estado. Bloquear nova execução dependente desse projeto até seleção válida ou fechamento explícito, preservando histórico e dados. O indicador informa indisponibilidade, sem apresentar o último projeto como seleção saudável.

### 3.3 Concorrência e permissões

- Trocas exigem sessão ociosa, sem ferramenta ativa e sem inputs admitidos ainda pendentes, inclusive `queue`, `steer` e admit-only. Caso contrário, retornar `session-busy`, sem interromper execução nem redirecionar prompts já aceitos.
- A verificação e a transição compartilham exclusão com admissão e início de execução por sessão. Consultar um flag de status e escrever depois não é suficiente.
- Sessões distintas continuam concorrentes. Trocar A não modifica vínculo, localização, capsule ou snapshot de B, inclusive quando B está executando.
- Seleção de projeto não concede autorização. Reavaliar regras dependentes de localização/projeto no destino; decisões temporárias de permissão do projeto anterior não se tornam grants para o novo.
- Preservar permissões globais configuradas, a autoridade do servidor e o contrato de Journal. Nenhum marcador dentro de mensagem, template ou payload arbitrário do modelo autoriza a troca.
- Não introduzir coordenação distribuída, novo daemon ou segunda identidade Effect. A execução continua process-local sob a autoridade `opencode serve`.

### 3.4 Abertura, fechamento e tela Home

| Ação | Resultado proposto |
| --- | --- |
| `/project-open X` em conversa existente | Vincular X e atualizar localização na mesma sessão; retornar revisão confirmada |
| `/project-open X` na Home, sem sessão | Preparar destino X no mecanismo existente de criação; criar a futura sessão já vinculada e localizada em X, sem chamada ao modelo para abrir |
| `/project-close` em sessão vinculada | Em sessão ociosa, persistir seleção global explícita e localização no HOME Positronic, limpar vínculo de projeto e invalidar contexto; não reativar outro projeto por fallback |
| Reabrir/reconectar/reiniciar | Recuperar seleção e localização da sessão, sem copiar seleção de outra conversa |
| API/CLI de seleção do operador | Preservar operação global existente; não mudar sessões explicitamente vinculadas |
| Navigator dentro de conversa | Ação de abrir/fechar aplica o mesmo contrato da conversa; linha realçada continua apenas seleção visual |

O novo caminho por sessão não deve depender de atualizar `state.json` como segundo commit. A seleção global do operador mantém sua API própria; a TUI da Home deve distinguir destino da próxima sessão de seleção persistida. Se o destino for apenas local antes da criação, não alegar durabilidade antes da sessão ser persistida.

Fechamento de conversa já global é idempotente. Sessões antigas continuam sem vínculo explícito até uma ação do operador; não migrar ou reposicionar conversas em lote.

## 4. Arquitetura e arquivos de referência

Os nomes finais dos novos tipos/rotas serão fixados em P1. Usar as fronteiras existentes:

| Área | Arquivos/pacotes de referência | Responsabilidade |
| --- | --- | --- |
| Registry e política | `packages/positronic-projects/src/{registry,state,paths}.ts` | Validar capsule/identidade, precedência e snapshot sem conceder autoridade |
| Fachada e adapter | `packages/opencode-core`, `packages/opencode/src/positronic/project-context.ts` | Compor domínio Projects e sessão upstream sem inverter dependências |
| Sessão durável | `packages/core/src/session.ts`, `session/{store,event,projector,execution,run-coordinator}.ts` | Identidade, histórico, evento, projeção e exclusão da transição |
| Localização | `packages/core/src/{location,location-service-map}.ts`, `control-plane/move-session.ts` | Resolver serviços do destino; preservar a restrição da movimentação existente |
| Schemas/rotas | `packages/schema`, `packages/protocol`, `packages/server`, HTTP Positronic em `packages/opencode/src/server/routes/instance/httpapi/{groups,handlers}/positronic.ts` | Contratos tipados, autenticação, erros e leitura efetiva |
| Contexto do modelo | `packages/opencode/src/system-context/positronic.ts`, `session/system.ts`, `packages/positronic-global-agent/src/service.ts` | Capsule, seleção e Journal corretos por turno, incluindo caminho legado suportado |
| Ferramentas e acesso | Serviços Location-scoped; `packages/opencode/src/positronic/{journal,memory,runtime}` | Diretório, atribuição e autorização coerentes com a sessão |
| TUI | `component/prompt/{commands,index,move}`, `context/{project,sync}`, `routes/home/session-destination`, `feature-plugins/positronic/{projects,project-indicator}` | Comando, criação, navegação, erros e indicador efetivo |
| Clientes | `packages/client`, SDK legado quando afetado | Gerar clientes oficiais; não editar fontes geradas |

Core recebe uma operação genérica de transição de sessão/localização; não importa o registry Positronic. O adapter valida o projeto registrado e compõe essa operação. Definir armazenamento do vínculo após mapear eventos e schema V2 reais: existência de `metadata` no schema legado ou SQLite não prova exposição no contrato V2. Não depender de leitura direta de tabela pela TUI ou edição ad hoc de `session.metadata`.

## 5. Etapas de implementação

### P0 — Reproduzir e fechar o desenho técnico

- [x] Reproduzir em HOME temporário com duas capsules, sessão global e sessão de projeto, usando serviços reais de sessão e resolução de Git.
- [x] Demonstrar seleção persistida diferente da seleção efetiva e inspecionar o contexto produzido para o modelo, sem registrar identidade privada, credenciais ou Journal operacional.
- [x] Mapear consumidores de `session.location`, `projectID`, vínculos, permissões, inbox, caches de contexto/epochs e atribuição de memória/runtime.
- [x] Verificar projeção/replay de eventos, transação disponível e o caminho de exclusão compartilhada com admission/runner. Fixar uma operação genérica de transição entre projetos que preserve `sessionID` e histórico.
- [x] Definir schema mínimo de vínculo explícito (`project` ou `global`), revisão e recibo de operação; reutilizar storage durável de sessão/eventos quando adequado.
- [x] Fixar comportamento de sessões filhas/fork: copiar somente vínculo compatível com a localização de destino; filhos globais explícitos não herdam projeto. Definir e testar o baseline atual do revert histórico; a proteção entre projetos é requisito de aceitação de P2.
- [x] Registrar aqui os tipos, rotas e arquivos finais. A limitação atual foi registrada: a transição segura ainda não existe e não será substituída por mudança somente de prompt.

**Saída:** reprodução determinística e desenho fechado de persistência, transição e concorrência. Não considerar P0 concluída apenas por uma resposta textual do modelo. A P0 fecha o contrato e o baseline; os testes de aceitação da nova transição pertencem a P2, pois a operação ainda não foi implementada.

#### Investigação e desenho P0 (2026-11-13)

O teste de integração existente reproduziu a divergência com serviços V2, duas capsules e Git/worktree reais, como registrado em §9. A investigação adicional fixa o seguinte desenho para implementação; os testes de segurança entre projetos abaixo ainda precisam ser executados sobre a implementação, que não existe na P0.

**Persistência e replay.** `EventV2` persiste evento, sequência e projectors numa transação SQLite `immediate`, notificando depois do commit. Criar evento durável versionado `SessionEvent.PlacementChanged` no manifesto `SessionDurable`, com sessão, request ID, hash do payload canônico, revisão anterior/nova, seleção (`project` com key e raiz canônica, ou `global`), `location`, `projectID`, subpath e timestamp. Projector atualiza os campos de sessão, vínculo e revisão numa única transação e insere recibo indexado por `(session_id, request_id)`; reset da epoch integra o mesmo projector. Armazenar vínculo/revisão e recibos em tabelas de projeção aditivas, reconstruíveis pelo replay; ausência de linha significa sessão legada. Não usar o callback `commit` para dados necessários ao replay, pois ele não é um projector de evento. A revisão começa em zero e incrementa apenas em transição confirmada; retry consulta recibo antes de conferir revisão e rejeita hash divergente. Uma versão anterior sem definição do evento não é presumida compatível com replay: qualificar rollback antes de P6.

**Exclusão e commit.** Criar serviço process-global `SessionPlacementGuard` em `packages/core/src/session/placement-guard.ts`, usando `KeyedMutex`, compartilhado por admissão V2, registro de início/fim de drain, operações legadas e transição. O lock protege apenas reservas e commit, não a execução inteira: registrar ativo sob lock antes de iniciar, limpar sob lock ao terminar; a transição sob lock recusa ativo, revert staged e qualquer `session_input` não promovido, verifica revisão/recibo e publica o evento. A admissão mantém o lock até persistir e registrar wake; o início de `resume` e wakes também reserva sob o mesmo lock. Não aguardar um drain mantendo o lock. A barreira `SessionAdmission` continua independente: suas leases não são mutex e o default é permissivo. Definir ordem única barreira → guard e nunca adquirir inversamente. Concorrência entre sessões permanece independente; teste de corrida deve usar barreiras controladas e storage real.

**Fronteira e API.** Core fornece `SessionPlacement.transition`, operação genérica com destino resolvido pelo servidor e seleção opaca tipada; não importa Projects. Adapter `packages/opencode/src/positronic/project-context.ts` resolve capsule/ownership e `ProjectV2.resolve`, inclusive worktrees, antes de chamar core; repetir validação sob guard imediatamente antes do commit e falhar fechado quando indisponível. Acrescentar rotas autenticadas de leitura e mutação em `packages/opencode/src/server/routes/instance/httpapi/{groups,handlers}/positronic.ts`: `GET /experimental/positronic/sessions/:sessionID/project` e `POST /experimental/positronic/sessions/:sessionID/project`, com request ID, revisão esperada e seleção por key/name/path ou global; adicionar consulta do recibo por request ID. Respostas incluem revisão, localização, origem, disponibilidade e recibo; erros seguem P1. Schemas públicos em `packages/schema`/`packages/protocol`, clientes gerados conforme instruções. Nenhum dado do cliente prova identidade upstream ou concede permissão.

**Consumidores.** `SessionStore` fornece localização persistida; `session/execution/local.ts` resolve `LocationServiceMap` no início de cada drain e `runner/llm.ts` verifica concordância de localização, carrega agentes, permissões e ferramentas no destino. `system-context/positronic.ts` e `project-context.ts` devem consultar o vínculo confirmado por sessão, incluindo caminho legado; `session/context-epoch.ts` e `history.ts` mantêm baseline e sequência, exigindo reset transacional e contexto atualizado sem eliminar mensagens. `memory/tools-v2.ts`, `runtime/tools-v2.ts` e Journal usam sessão/diretório e precisam revalidar atribuição e autoridade no destino; histórico já gravado não é reatribuído. A TUI e Navigator devem consultar o snapshot por sessão, sem copiar o estado do operador. Grants temporários precisam ser separados por localização/revisão; a política global permanece aplicável.

**Fork, filhos e revert.** O fork legado hoje copia metadata e usa o diretório do contexto, não garante compatibilidade com a sessão original. Na criação/fork, copiar vínculo de projeto somente após validar que destino pertence à mesma capsule/worktree; caso incompatível, criar sem vínculo explícito, ou global explícito quando solicitado como global. Nunca inferir projeto de metadata copiada. Revert staged bloqueia troca; após troca, `stage` com restauração de arquivos rejeita fronteira anterior à última transição, inclusive depois de A → B → A, e `clear` não restaura snapshot de localização anterior. Revert somente de mensagens pode atravessar fronteira somente se preservar eventos de transição e seleção atual; se a implementação existente não puder garanti-lo, recusar também essa operação. O histórico e snapshots antigos permanecem intactos. Testes de P2 devem criar A/B reais com arquivos homônimos, testar stage/clear/commit e forks compatíveis, incompatíveis e globais, incluindo replay e restart. Os testes atuais comprovam apenas o comportamento anterior à troca, não essa nova proteção.

**Arquivos de verificação previstos.** `packages/core/test/session-placement.test.ts` cobre projeção/replay, recibos, falhas, corrida e revert; `packages/opencode/test/system-context/positronic-project.test.ts` cobre capsule e indisponibilidade; `packages/opencode/test/session/session.test.ts` cobre fork; testes HTTP Projects e TUI existentes cobrem autorização e apresentação. Catálogo e ADRs são trabalho de P1/P5. A ausência atual da operação impede antecipar a aprovação dos testes de transição: eles são critérios obrigatórios de P2, não uma lacuna de desenho de P0.

### P1 — Revisar contratos e declarar API

- [x] Atualizar ADR 0007 §6 para seleção explícita durável por sessão, indisponibilidade e fechamento global explícito; preservar regras de confinamento e worktrees.
- [x] Atualizar ADR 0049 para indicador efetivo no Chat e destino explícito da Home. Substituir somente a decisão conflitante sobre seleção global, preservando layout e branding.
- [x] Documentar a operação genérica de transição na família arquitetural de sessão/core e catalogar fontes incorporadas conforme `positronic-fork.py`.
- [x] Declarar operação autenticada de selecionar/fechar por `sessionID` e consulta do estado efetivo. A consulta deve retornar seleção, origem, revisão, localização e estado de disponibilidade; separar seleção do operador e destino da Home quando apresentados.
- [x] Declarar request ID estável e revisão esperada. Retry do mesmo request/payload retorna resultado equivalente; mesmo ID com payload diferente ou revisão obsoleta retorna conflito.
- [x] Definir erros de domínio e mapeamento HTTP: `invalid-input`, `operator-required`, `session-not-found`, `session-busy`, `selection-conflict`, `project-not-found`, `project-unavailable`, `registry-unavailable` e `persistence-failure`.
- [x] Preservar rotas globais existentes para CLI/compatibilidade, com descrição inequívoca do escopo. Não tornar o endpoint de sessão uma mutação anônima ou autorizável por conteúdo do modelo.

**Saída:** schemas e decisões descrevem uma operação implementável, incluindo sucesso parcial de Journal, sem duas fontes de verdade para a localização.

### P2 — Implementar persistência e transição segura

- [x] Implementar a operação genérica no core e composição Positronic pelo adapter, com sessão e destino validados pelo servidor.
- [x] Serializar transição com admissão e início de drain. Sob a mesma exclusão, recusar sessão ativa ou com inputs pendentes, verificar revisão e confirmar o estado durável.
- [x] Persistir vínculo, `location`, `projectID` upstream, subpath e revisão de modo atômico no mecanismo de eventos/projeção. Publicar a mudança observável apenas após confirmação.
- [x] Manter idempotência após timeout/perda de resposta: consultar recibo antes de reenviar efeitos. Erro antes do commit preserva estado anterior; erro de transporte depois do commit não implica rollback.
- [x] Resolver o destino por `ProjectV2`, preservando uma identidade Effect e sem IDs upstream fornecidos como prova pelo cliente.
- [x] Invalidar caches de sessão/contexto e fazer o próximo drain obter os serviços de `LocationServiceMap` da nova localização. Não transportar instâncias de ferramentas/configuração da localização anterior.
- [x] Registrar a transição no histórico/contexto de forma determinística, distinguindo instruções atuais de mensagens antigas. Invalidar epochs/snapshots usados para continuação quando necessário, preservando mensagens e custos.
- [x] Preservar atribuição histórica de eventos/memória ao projeto de origem; dados futuros usam o destino confirmado. Revert/undo de mensagens ou snapshots de arquivos não pode aplicar alterações do projeto antigo no novo.
- [x] Revalidar vínculo na retomada. Capsule removida ou identidade divergente produz indisponibilidade explícita sem apagar dados nem escolher outro projeto.

**Saída:** troca entre projetos na mesma sessão é durável, isolada, recuperável e não altera arquivos dos projetos.

### P3 — Alinhar contexto, ferramentas e autorização

- [x] Fazer o resolver compartilhado consumir o vínculo e a localização confirmados da sessão. Aplicar a mesma resolução ao contexto V2 e ao legado ainda suportado, sem manter um segundo runner.
- [x] Garantir `positronic_active_project`, capsule, confiança e target de Journal coerentes na próxima execução.
- [x] Fazer shell, filesystem, skills, permissões e configuração Location-scoped usarem o destino efetivo; caminho relativo de ferramenta deve resolver nesse destino.
- [x] Revisar atribuição de memória/recall e descoberta/runtime de VCS/imagens. Selecionar projeto não amplia grants host-side, não transfere socket a MCP e não modifica registry privado.
- [x] Validar que servidores MCP locais do destino seguem o lifecycle e os grants existentes; conexão global não equivale a autorização local. Retornar indisponibilidade quando a configuração necessária não existir.
- [x] Manter tarefas explicitamente globais sem projeto e sessões sem vínculo sob a precedência compatível.
- [x] Registrar Journal apenas após a confirmação da troca, quando já autorizado/configurado. Falha posterior retorna aviso `journal-failure-after-open` com seleção/revisão confirmadas; não desfaz nem oculta a operação.

**Saída:** contexto, ferramenta relativa e decisões de acesso apontam para a mesma seleção, sem vazamento entre sessões.

### P4 — Integrar comando, Navigator e indicadores

- [x] Reutilizar parser resiliente por nome/key/path; enviar `sessionID`, request ID e revisão esperada pelo cliente autenticado.
- [x] Na Home, usar destino de criação suportado, conservando seleção até criar a sessão com localização e vínculo corretos. Não criar conversa órfã apenas para mostrar toast.
- [x] Integrar abertura/fechamento no Navigator ao mesmo serviço de sessão. Preservar erros de capsule como linhas não selecionáveis.
- [x] Mostrar indicador efetivo por `sessionID` no Chat; Home mostra destino da próxima sessão. Ler estado autoritativo em vez de marcar sucesso otimista pelo nome enviado.
- [x] Atualizar imediatamente após mutação e ao alternar conversa/reconectar. Cancelar ou ignorar respostas antigas de outra sessão ou revisão; preservar timeout e indicação de dado indisponível.
- [x] Atualizar `context/sync`, eventos e rota de sessão para refletir localização/projeto confirmados. Conexão iniciada em HOME não deve sobrescrever a localização persistida da conversa.
- [x] Exibir estados claros de busy, conflito, projeto indisponível e falha de persistência; preservar input para correção/retry. Em resposta perdida, consultar a operação antes de anunciar falha definitiva.
- [x] Ajustar `/projects-list`: distinguir seleção do operador de projeto efetivo quando diferirem. Listar projetos não troca vínculo nem sessão.
- [x] Garantir que fechamento global não seja desfeito pelo fallback de seleção do operador.

**Saída:** comando e indicadores refletem a sessão correta, inclusive com dois chats abertos no mesmo servidor.

### P5 — Verificação integrada e documentação

- [x] Executar a matriz da seção 6 com serviços reais e fixtures isoladas; não depender de mocks de globais ou resposta de LLM para afirmar seleção correta.
- [x] Rodar `bun typecheck` nos pacotes afetados, a partir de seus diretórios; testes também partem dos pacotes, nunca da raiz.
- [x] Após mudanças de Protocol/Server HttpApi, executar `bun run generate` em `packages/client`; regenerar SDK legado via `./packages/sdk/js/script/build.ts` se sua superfície mudar.
- [x] Executar checks de arquitetura e capabilities proporcionais, regenerar catálogo e verificar com `positronic-fork.py`; usar patches auditados para fontes incorporadas.
- [x] Atualizar capability Projects e documentação TUI/comandos com abertura, fechamento, seleção do operador e sessão, localização e erros.
- [x] Registrar resultados, limitações e arquivos finais neste plano. Não concluir testes ainda não executados nem repetir auditorias globais de artefatos inalterados.

**Saída:** contrato demonstrado por testes e documentação coerente com o comportamento final.

### P6 — Build e qualificação operacional

- [x] Quando a instalação estiver no escopo autorizado, identificar deployment vigente e coletar versão/digest, health, sessões ativas e conectividade MCP antes do corte; não presumir que o checkout é o executável em uso. O baseline sanitizado de 2026-11-14 identificou o deployment Docker `real-91077e36ccaa`, imagem `sha256:91077e36…`, executor MCP ativo, recursos Nanobot/Percival preservados e o servidor em auto-restart; a consulta de sessões ativas ficou indisponível porque o servidor não completava o boot. A causa observada nos logs foi `MCP cleanup-pending; run mcp server recover-runs before starting`.
- [x] Usar fluxo Docker vigente para a implantação Docker. A candidata foi construída com `positronic/scripts/positronic-docker-build.py` a partir do commit limpo `f6301e8df6be`, pelo fluxo Docker vigente; não houve instalação ou reinício do deployment ativo.
- [x] Qualificar candidata em fixture, revisar identidade da imagem/release e preservar versão anterior e backup consistente. A candidata foi `0.1.0-dev.f6301e8df6be`, imagem `sha256:e75393a071b5fc269c5b7e580fd9a61bbf626ca95e3139e0f6e4e320e2eacfcd`, árvore `33369ae363f2d86f61b51a1b1d0fa6b9f9f7211357b37ca249ee06bb9c68914e`; o `release.json` amarrou o build-record por SHA. O deployment anterior e seus backups/rollback continuam preservados conforme o registro operacional do plano 0036.
- [x] Implantar sem interromper sessões em trabalho; reiniciar servidor e TUI pelo procedimento vigente dentro do escopo autorizado. Preservar HOME, projetos, configurações, Journal opt-in e recursos Percival/Nanobot. Não havia sessão ativa no corte; o recovery Docker reconciliou seis registros órfãos antes da troca. A stack foi promovida para `real-e75393a071b5`, o executor e `positronic-docker.service` foram reiniciados, e o launcher foi apontado para a nova deployment. O HOME/configuração/MCP profiles foram comparados ao backup; o opt-in `POSITRONIC_JOURNAL_OKF=1` permaneceu; containers Nanobot/Percival mantiveram IDs, imagens e execução.
- [x] Abrir TUI recém-iniciada e testar global → projeto, A → B, fechamento e duas sessões independentes. Verificar caminho relativo seguro e contexto efetivo, além da resposta textual do agente. Evidência operacional e limites na retificação P7.11 abaixo.
- [x] Confirmar versão, health e MCPs contra o baseline. Registrar evidência sanitizada e atualizar somente o status correspondente no plano 0036. A release instalada reporta `0.1.0-dev.f6301e8df6be`, `health=true` e seis MCPs Positronic `ready`, conforme registro operacional abaixo e atualização sanitizada do plano 0036.

**Saída:** versão instalada contém o delta e passa os cenários reais. Build aprovado sem instalação não encerra P6.

#### Registro P6 — 2026-11-14

- A qualificação de build passou: `python3 positronic/scripts/positronic-fork.py verify` foi executado pelo builder; a candidata limpa foi construída fora do checkout em `/tmp/positronic-p6-20261114T114139Z`. O manifesto registra versão `0.1.0-dev.f6301e8df6be`, digest `sha256:e75393a071b5fc269c5b7e580fd9a61bbf626ca95e3139e0f6e4e320e2eacfcd`, `sourceCommit=f6301e8df6bebdb9427dc6b79bd462f8f0ccbf65`, `sourceTree=33369ae363f2d86f61b51a1b1d0fa6b9f9f7211357b37ca249ee06bb9c68914e` e `buildRecord=sha256:cdad283ef296a16b731578bf2c1189492324a5251348d5ad4dc089cb68dc28f7`.
- `python3 positronic/tests/docker-build-manifest-test.py` passou (2 testes). `python3 positronic/tests/docker-smoke.py sha256:e75393a071b5fc269c5b7e580fd9a61bbf626ca95e3139e0f6e4e320e2eacfcd --output /tmp/positronic-p6-smoke-20261114T114331Z` passou 20 verificações, incluindo versão/labels OCI, health autenticado, seed/ownership, configuração, projetos, PTY, restart, integridade SQLite e ausência de escrita fora do HOME.
- `python3 positronic/tests/docker-deployment-fixture.py --mcp --image sha256:e75393a071b5fc269c5b7e580fd9a61bbf626ca95e3139e0f6e4e320e2eacfcd` passou com unit systemd isolada, servidor saudável, TUI `/mcp-navigator`, reconciliação Global→Local, SIGKILL/restart e recriação com ownership novo. A fixture foi limpa sem deixar containers, redes ou imagens auxiliares.
- O rollout real não foi executado: a unit `positronic-docker.service` estava em auto-restart e o container `positronic-agent-server-1` encerrava com código 1. Logs sanitizados repetiram `MCP cleanup-pending; run mcp server recover-runs before starting`. Executar esse recovery e promover a imagem alteraria estado operacional protegido e requer autorização/coordenação explícita, especialmente com `positronic-docker-executor.service` ativo. Portanto os três itens de instalação, TUI recém-iniciada e confirmação contra o baseline permanecem pendentes; P6 não é declarada concluída.
- Após autorização explícita para esta subetapa, o recovery pelo backend Docker direto reconciliou os seis registros órfãos como `recovered`; nenhum CID correspondente existia no Engine. Backup consistente criado em `/home/bill/.local/state/positronic/backups/docker-p6-20261114T120131Z`, contendo HOME, deployment anterior, executor, unit e drop-ins. As units foram migradas para `/home/bill/.local/share/positronic/docker-candidate/real-e75393a071b5`; o bootcheck retornou a versão `0.1.0-dev.f6301e8df6be` e os seis MCPs `ready`. Health autenticado retornou `healthy=true`; a nova TUI abriu pelo launcher e encerrou limpo (`EXIT=0`). Comparações de hashes confirmaram configuração global, registry e seis perfis MCP inalterados; `POSITRONIC_JOURNAL_OKF=1` permaneceu. Os containers Nanobot/Percival foram preservados sem alteração de ID/imagem/tempo de início. O item de implantação/restart está concluído; a validação funcional de seleção de sessão permanece no item seguinte.
- A verificação determinística pós-restart confirmou novamente a release `0.1.0-dev.f6301e8df6be`, `health=true`, os seis MCPs (`agentmail`, `khan-calendar`, `deep-research`, `notes`, `weather`, `osm`) ativados e `ready`, além de nenhuma sessão ativa após a limpeza. Duas sessões temporárias foram criadas e removidas sem deixar estado residual.
- A tentativa de exercitar placement pela superfície HTTP usada pela TUI recebeu `403 operator-required` tanto no GET quanto no POST para cada sessão, mesmo com autenticação de servidor e token de operador presentes; não houve mutação de placement. Isso confirma a falha segura da fronteira atual, mas impede declarar os cenários global → projeto, A → B, fechamento e duas sessões independentes como aprovados na TUI instalada. A resposta textual do agente permanece deliberadamente fora desta execução, sob responsabilidade do operador.

### P7 — Corrigir seleção na TUI operacional

#### Diagnóstico do teste real — 2026-11-14

Na TUI Docker instalada, `/projects-list` apresentou `cevap-unesp` como fechado; `/project-open cevap-unesp` exibiu `Unable to open project: operator-required` (captura `screenshot-2026-11-14_09-31-36-foot.png`). O `state.json` operacional apontava para `cevap-unesp` e seu horário de alteração coincide com a tentativa. Isso sustenta que a abertura global ocorreu antes da falha; não prova, por si só, qual resposta HTTP específica a TUI recebeu. A reprodução anterior com sessões temporárias confirmou `403` nos GET e POST de placement pela interface HTTP, sem alteração de placement. A investigação posterior foi somente de leitura; não repetir a abertura no runtime para provar a ordem.

O encadeamento confirmado no código é:

1. `positronic-docker-access.py` executa `docker compose run ... attach http://agent-server:...`; `attach.ts` usa HTTP e credenciais gerais do servidor. O worker da TUI incorporada usa `Server.fetchLocal()`, que injeta `ServerAuth.LocalOperator=true` em contexto de processo; o listener HTTP usa o valor padrão `false`. Autenticação Basic/Bearer e o token MCP não transformam essa requisição em `LocalOperator`.
2. `handlers/positronic.ts` exige `LocalOperator` nos três endpoints de placement, inclusive leitura e recibo, antes da operação. Logo o attach operacional não consegue ler nem transicionar placement. `session-project.ts` traduz tanto 401 quanto 403 para `operator-required`; a mensagem não identifica qual das duas chamadas falhou.
3. `component/prompt/index.tsx` chama primeiro o endpoint global `projects/:keyOrName/open`, que persiste `activeProjectPath`, e só depois lê e altera a sessão. Se a segunda etapa falhar, a TUI informa erro, mas a primeira escrita permanece. Isso contraria §3.4: não há transação entre state global e placement, e a ação em conversa nem deve alterar state global.
4. O Navigator tem sequência equivalente de abertura global antes de placement e seu fechamento usa DELETE global sem transição da sessão. A rota passa `sessionID` ao Navigator; preservar e testar essa origem, inclusive retorno, Home e troca de rota durante operação. A Home também chama `open` global antes de guardar destino local; na criação de sessão uma falha de placement ocorre depois da criação, antes do primeiro prompt, podendo deixar sessão criada sem vínculo confirmado.
5. O indicador consulta placement por HTTP; ao falhar, conserva `active` anterior e exibe `stale`. A captura é compatível com falha de leitura e estado anterior, mas não demonstra qual era o placement efetivo. Não inferir contexto do agente a partir do indicador stale.
6. A reconciliação do cliente só consulta recibo após resposta HTTP 5xx: exceção de transporte, timeout ou perda de conexão após commit não seguem esse caminho; um novo clique gera outro request ID. Além disso, a resposta do recibo combina recibo anterior com snapshot atual, que pode ter avançado. A interface deve distinguir confirmação histórica de estado corrente e resultado indeterminado.

Os testes de P4/P5 usam respostas simuladas no cliente ou `fetchLocal` no servidor; não exercitaram o attach Docker real até a rota protegida. Eles continuam válidos para os respectivos componentes, mas não comprovam integração ou autorização operacional. O teste manual revela lacuna de integração, não invalida por si só o projector, guard ou Journal testados em P2/P3.

**Limite de confiança.** O agente e a TUI Docker podem compartilhar HOME e recursos do deployment; um segredo legível pelo agente, uma flag no payload, Basic/Bearer genérico, origem de rede ou o token MCP por si só não demonstram intenção humana. O processo incorporado `fetchLocal` é uma capacidade privilegiada interna, não um protocolo disponível ao attach. A afirmação anterior de que qualquer token MCP seria necessariamente acessível ao agente depende dos mounts/permissões reais; essa acessibilidade deve ser medida, não presumida. Mesmo que protegido, reutilizar token exige demonstrar escopo, distribuição e isolamento. Um atacante com controle do mesmo UID, Docker socket ou servidor privilegiado pode ultrapassar fronteiras locais: documentar explicitamente o adversário e não prometer proteção contra esse controle.

#### Revisão da execução — 2026-11-14

Esta revisão redistribui a P7 pelo estado do checkout inspecionado, preserva o diagnóstico do incidente e a decisão histórica da P7.1 e substitui o antigo bloco de progresso parcial. O encadeamento do diagnóstico acima descreve a versão do incidente, não todos os caminhos atuais. Há código experimental não commitado; a instalação operacional não recebeu essas alterações. Esta revisão é documental e não executa implantação nem muda o modelo de confiança aprovado.

A antiga P7.2 acumulava desenho, TLS, chaves, launcher, servidor, plugins e integração visual. A nova numeração separa entregas com verificações próprias:

| Referência anterior | Trabalho correspondente nesta revisão |
| --- | --- |
| P7.1 — Fechar a autoridade e o transporte | P7.1 preservada como decisão histórica; lacunas de confiança tratadas em P7.2 |
| P7.2 — Integrar uma única autoridade | P7.2–P7.6: fronteira, TLS, provisionamento, servidor e consumidores TUI |
| P7.3 — Remover efeitos globais indevidos | P7.7 |
| P7.4 — Recibos e apresentação | P7.8; leitura/isolamento do indicador em P7.6 |
| P7.5 — Regressão integrada e segurança | P7.9; provas específicas acompanham cada implementação |
| P7.6 — Qualificar e implantar | P7.10 — candidata; P7.11 — implantação e teste operacional |

Referências antigas em históricos devem ser interpretadas por esta tabela. Concluir uma entrega não conclui automaticamente suas sucessoras nem a P6.

#### Estado real e evidência disponível

Os caminhos `opencode/` e `tui/` abaixo partem de `packages/`; os scripts Python ficam em `positronic/scripts/`.

| Área e arquivos principais | Já presente no checkout | Lacuna que impede conclusão |
| --- | --- | --- |
| `opencode/src/server/placement-signature.ts`, `placement-authority.ts` | Primitivas Ed25519, identidade aleatória de instância e cache de nonces; autoridade chamada pelos handlers | Há implementações de verificação distintas na primitiva e na autoridade; provar o caminho efetivamente usado pelo servidor, bytes exatos, concorrência, configuração e ciclo de vida |
| `opencode/src/server/routes/instance/httpapi/{groups,handlers}/positronic.ts` | Rotas de placement ligadas à assinatura além de `fetchLocal`; rota de identidade da instância | Handler verifica `JSON.stringify(payload)` reconstruído; habilitação depende de variáveis TLS e ainda não demonstra a proteção do canal real |
| `opencode/src/server/server.ts`, `cli/placement-attach.ts` | HTTPS opcional substitui o listener HTTP quando configurado; attach lê chave e assina placement | Sem pinning explícito; avaliar os consumidores do listener, limitar destino do assinador e impedir redirects/reenvio de credenciais para outra origem |
| `positronic-placement-channel.py`, `positronic-docker-access.py` | Provisionamento experimental e renderer com serviço TUI separado | Herança inclui chave TLS do servidor e configuração desnecessária; ausência de prova sobre mounts efetivos, validação no lançamento, material TLS reutilizado e isolamento do diretório privado |
| Launcher habitual `~/.local/bin/positronic` | Delega a `~/.local/share/positronic/docker-candidate/real-e75393a071b5/operate.py attach` | Alterar apenas o renderer do checkout não atualiza o launcher em uso; definir fonte versionada e integração antes da candidata |
| `tui/src/{app.tsx,context/placement.tsx}`, `feature-plugins/positronic/session-project.ts` | `TuiInput.placement` e interface tipada; SDK/request comum não recebe o fetch assinador no attach | Tipos/helpers ainda ficam em feature-plugins; fallback via SDK não distingue explicitamente attach sem capacidade de TUI incorporada |
| `tui/src/routes/projects-navigator.tsx`, `feature-plugins/positronic/routes.tsx` | Renderização de `projects` no núcleo; plugin não registra essa tela; comando/keybind ainda nasce no plugin; componentes auxiliares permanecem compartilhados | Completar ownership do núcleo e preservar entrada/retorno; mover tela não isola plugins com APIs de filesystem no mesmo processo |
| Prompt, Navigator e Home | Comando em conversa e Navigator com sessão usam placement sem `open/close` global; comando da Home resolve projeto por leitura | Navigator sem sessão ainda chama `open/close` global; falha ao vincular sessão recém-criada não tem recuperação completa |
| `feature-plugins/positronic/project-indicator/{index,store}` | Leitura por sessão e descarte de algumas respostas atrasadas | Continua no plugin/request comum, sem capacidade; atualização imediata após ação do Navigator precisa ser restabelecida no núcleo |
| `session-project.ts` e apresentação | Recibo consultado após resposta 5xx | Exceção de rede/timeout não é reconciliada; novo gesto gera novo request ID; recibo histórico e estado atual precisam ser distinguidos |

**Resultados anteriores, com limites:** 73 testes de TUI passaram no conjunto de placement, Navigator, edição e keymap; após adicionar o teste de capacidade interna, a suíte de wireframes passou com 18 testes. O teste novo demonstra que o Navigator usa a capacidade injetada sem encaminhar placement pelo request do plugin; não exercita TLS nem plugin hostil. Os cinco testes de `httpapi-project-slash.test.ts` passaram: a negativa de placement usa HTTP real sem canal assinado habilitado e compara o estado global do registry, não um snapshot completo de placement/histórico. Os testes criptográficos exercitam a primitiva, não bastam para qualificar `PlacementAuthority` nos handlers. Typechecks de TUI/OpenCode e `check:arch` passaram no trabalho anterior. Reutilizar essas provas apenas para os componentes e entradas que permanecerem equivalentes; acrescentar provas das lacunas, sem repetir auditorias completas por rotina.

#### Plano de correção revisado

- [x] **P7.1 — Fechar a autoridade e o transporte: decisão histórica.** Inventário e contrato registrados abaixo e nas ADRs 0038/0007. O aceite é do desenho, não da entrega de isolamento, TLS ou integração operacional.

- [x] **P7.2 — Tornar explícita a fronteira de confiança.** A fronteira foi codificada no renderer de attach e verificada pela fixture de Compose em 2026-11-14.
  - Delimitar três modos: TUI incorporada com `fetchLocal`, attach local com capacidade segregada e attach comum/remoto sem privilégio de placement. Basic, token MCP, IP, flags ou payload não elevam nenhum modo.
  - Consolidar no contrato a distinção entre API sem assinador e isolamento de código arbitrário. Não entregar chave, assinador ou fetch privilegiado no `TuiPluginApi`, SDK ou slots públicos.
  - Inventariar carregamento de plugins e acesso a filesystem/processo. A decisão vigente exclui controle do mesmo processo/UID, host, servidor e Docker administrativo; a ADR 0055 não permite alegar contenção de um agente administrador do Engine. Medir segregação de mounts para a execução comum, sem prometer resistência ao administrador.
  - Se a instalação carregar código não confiável no processo que guarda a chave, não qualificá-la como isolada. A exigência de suportar esse adversário requer decisão explícita sobre isolamento real ou restrição de carregamento, com impacto em compatibilidade; não implantar bloqueio silencioso de plugins nesta revisão.
  - **Conclusão:** matriz de modos/adversários e configuração candidata identificadas, afirmações de segurança testáveis e ausência de conflito entre requisitos de plugins e o perfil a qualificar. Nenhuma garantia de isolamento de plugins maliciosos pode ficar implícita.

#### P7.2 — Fronteira de confiança e evidência

| Modo | Capacidade de placement | Credenciais/escopo | Adversários cobertos | Limite explícito |
| --- | --- | --- | --- | --- |
| TUI incorporada | `fetchLocal` tipado, sem HTTP assinado | Processo confiável incorporado | Chamadas comuns sem acesso a autoridade de placement | Não isola código carregado no mesmo processo |
| Attach local | Assinador e chave privada montados somente no serviço TUI candidato | Placement assinado; socket Docker e autoridade de deployment ficam fora do serviço TUI | Cliente sem chave, Basic/token MCP, IP, flags, payload e plugin via API pública | Não resiste a controle do mesmo UID/processo, host, servidor ou Docker administrativo |
| Attach comum/remoto | Nenhuma capacidade de placement | API/SDK comum sem assinador | Cliente autenticado sem capacidade específica | Não pode abrir, trocar ou fechar placement |

O renderer `positronic/scripts/positronic-docker-access.py` agora aplica `assert_tui_boundary` ao serviço TUI gerado. A verificação recusa reintrodução de `DOCKER_HOST`, `DOCKER_CONTEXT`, backend Docker, autoridade de deployment, chave pública/TLS do servidor ou mounts de socket/autoridade; a chave privada de placement só é aceita como mount read-only no serviço TUI. A fixture `positronic/tests/docker-access-config-test.py` comprova que o serviço do agente mantém a autoridade e o socket, enquanto o serviço TUI não os recebe.

O inventário de carregamento confirma que plugins são carregados pelo runtime da TUI no mesmo processo (`packages/tui/src/plugin/runtime.tsx` e `packages/tui/src/plugin/adapters.tsx`). A chave e o assinador não fazem parte de `TuiPluginApi`, SDK ou slots públicos; a capacidade é injetada no núcleo por `packages/tui/src/context/placement.tsx`. Portanto a configuração é qualificada somente contra o adversário declarado (cliente/plugin sem controle do processo confiável), sem alegar isolamento de plugin hostil. A validação executada foi `python3 positronic/tests/docker-access-config-test.py`.

- [x] **P7.3 — Implementar TLS autenticado e identidade fixada.** Depende de P7.2.
  - Definir o listener/canal usado pelo attach dentro de `opencode serve`, sem novo daemon. Preservar clientes existentes; decidir entre canal dedicado no mesmo servidor e adaptação explícita dos consumidores do HTTPS atual. Registrar a escolha técnica e os endpoints/portas.
  - Implementar fixação explícita de identidade (certificado/chave esperada), validação de cadeia, hostname/SAN e validade. `NODE_EXTRA_CA_CERTS` isoladamente não satisfaz o contrato. Descoberta da instância e operações assinadas devem usar o mesmo destino autenticado.
  - Restringir assinador a origem, métodos e caminhos de placement permitidos; recusar destino divergente e redirects que possam reenviar assinatura/credenciais. Nenhum downgrade para HTTP ou desativação da validação TLS.
  - Declarar erros de conexão, pin divergente, certificado expirado e configuração incompleta sem registrar credenciais. Renovação/rotação deve atualizar confiança por procedimento controlado.
  - **Conclusão:** teste de conexão autorizada e descoberta da instância, mais negativas de identidade/hostname/validade/destino, usando o cliente e listener reais; consumidores HTTP/health afetados continuam funcionais na fixture.

**Evidência P7.3 (2026-11-14):** o renderer agora publica CA, nome SAN e fingerprint SHA-256 do certificado, monta somente material público de TLS no TUI e mantém a chave privada do servidor fora dele. `opencode serve` recusa autoridade de placement sem TLS completo; `placementFetch` exige HTTPS, hostname fixado, CA explícita, certificado esperado, validação de cadeia/hostname/validade pelo transporte TLS, redirects desabilitados e destino invariável para descoberta e operações assinadas. A fixture `python3 positronic/tests/docker-access-config-test.py` passou; `bun typecheck` em `packages/opencode` e `git diff --check` passaram. A prova é de configuração e cliente/listener; rotação operacional e teste de rede Docker real permanecem em P7.4/P7.9.

- [x] **P7.4 — Segregar chaves e integrar o launcher versionado.** Depende do perfil de P7.2 e dos parâmetros de canal de P7.3.
  - Validar provisionamento novo e reutilizado: ownership, permissões, arquivo regular, symlinks nos caminhos, hardlinks aplicáveis, pares criptográficos, SAN/validade TLS, conjunto incompleto e recuperação de falha parcial. Manter chave da CA fora de todos os containers; documentar rotação/revogação e perda de material.
  - Construir serviço TUI por configuração explícita, sem cópia indiscriminada do servidor. Chave de assinatura privada somente na TUI; servidor recebe chave pública de placement e seu material TLS; TUI recebe apenas material público de confiança TLS. Não herdar chave TLS privada, socket Docker, autoridade de deployment, portas publicadas ou healthcheck/command de servidor. TUI deve ser one-off, sem iniciar no `compose up` normal.
  - Verificar fontes de bind mounts e volumes sobrepostos com o diretório privado, mounts amplos de HOME/projetos, namespace de processo e identidades relevantes. Validar tanto Compose resolvido quanto mounts efetivos do container, antes de entregar a capacidade; renderização por si só não basta. Falhar fechado se não puder estabelecer a separação prevista.
  - Revalidar arquivos e identidade do material no lançamento, não apenas no render; evitar troca de caminho entre validação e consumo. Integrar opções ao launcher versionado e ao caminho de instalação que substituirá o `operate.py` observado. Attach sem canal mantém transporte comum suportado e erro explícito de capacidade ausente; não forçar HTTPS sobre deployment HTTP.
  - **Conclusão:** fixtures positivas/negativas de provisionamento, Compose e lançamento, incluindo mount amplo, arquivo substituído e material parcial; inspeção de containers descartáveis comprova visibilidade esperada sem expor valores secretos. Código do launcher e vínculo ao artefato candidato identificados.

**Evidência P7.4 (2026-11-14):** `positronic-docker-access.py` agora valida no render e novamente no lançamento o diretório privado, regularidade/ownership/permissões, ausência de symlink e hardlink, par placement privado/público, validade e SAN `agent-server` do certificado TLS e correspondência certificado/chave. O descriptor versionado fixa device/inode de todos os arquivos e o fingerprint do certificado; substituição ou material parcial exige novo render e falha fechado. O renderer recusa mounts amplos que cubram o diretório de placement e mantém a chave da CA fora dos mounts, enquanto o serviço TUI recebe somente a chave privada de placement e CA/certificado públicos; socket Docker, autoridade de deployment e chave TLS privada permanecem no servidor. A fixture `python3 positronic/tests/docker-access-config-test.py`, compilação Python e `git diff --check` passaram. A prova cobre configuração/lançamento do renderer; inspeção de container descartável e rotação operacional permanecem em P7.9/P7.10.

- [x] **P7.5 — Verificar autorização no servidor sobre o pedido efetivo.** Depende de P7.3; utiliza provisionamento descartável de P7.4.
  - Verificar assinatura sobre método, caminho/query canônicos e bytes exatos do corpo recebido antes de I/O de placement. Não assinar/verificar uma serialização reconstruída de um payload já interpretado. Delimitar tamanho do corpo e formato aceito.
  - Unificar ou demonstrar equivalência entre a primitiva e a autoridade de produção; testar o verificador realmente usado nos três handlers. Configuração de TLS presente em variáveis não substitui comprovar o canal pelo qual o pedido entrou.
  - Preservar autenticação geral e `fetchLocal`; publicar identidade de i
  - -nstância pelo canal autenticado. Recusar `Origin` de navegador, assinatura inválida/expirada, nonce repetido/concorrente, cache cheio e assinatura de outra instância. Configuração inválida falha sem conceder autoridade.
  - Testar restart, revogação e rotação: instância antiga perde validade; attaches antigos não recuperam privilégio via fallback. Novas tentativas da mesma operação mantêm request ID/payload, com assinatura e nonce novos.
  - **Conclusão:** leitura, transição e recibo autorizados em servidor real, e negativas antes de mutação. Comparar registry global, placement/revisão, histórico e localização em fixtures de sessão válidas, não apenas observar 403.

**Evidência P7.5 (2026-11-14):** os três handlers de placement agora verificam a assinatura sobre os bytes exatos do corpo recebido (`HttpServerRequest.arrayBuffer`), método e caminho/query canônicos, antes de resolver projeto, ler placement ou gravar Journal; corpos acima de 1 MiB são recusados. A autoridade mantém identidade aleatória por inicialização, chave pública fixa em configuração, validade curta, nonce único com cache limitado e rejeição de `Origin`, rota, instância, assinatura e replay inválidos. `fetchLocal` continua sendo o único bypass interno; HTTP autenticado comum permanece 403, sem fallback para Basic/Bearer ou token MCP. Os testes `bun test test/server/placement-signature.test.ts test/server/httpapi-project-slash.test.ts` passaram (7 testes) e `bun typecheck` em `packages/opencode` passou. A prova integrada de restart/rotação em servidor TLS descartável e mutação autorizada permanece agrupada na regressão P7.9.

- [x] **P7.6 — Completar a capacidade interna e seus consumidores TUI.** A interface pode avançar após P7.2; conclusão integrada depende de P7.3–P7.5.
  - Consolidar contrato de `read`, `select`, `close` e `receipt` em módulo do núcleo, com transição revisionada interna quando necessária. Explicitar disponibilidade/erro por modo de execução; manter caminho incorporado por `fetchLocal` e attach comum sem elevação.
  - Completar ownership do Navigator pelo núcleo: tela, registro/entrada por comando e keybind, origem e retorno. Auxiliares puramente visuais podem ser reutilizados; não precisam receber capacidade para serem compartilhados. Eliminar registro concorrente que possa capturar a rota privilegiada.
  - Trazer o controlador de leitura de placement do indicador para o núcleo. Slots/apresentação recebem dados derivados sem assinador; comando, Home e Navigator usam a mesma autoridade. Restabelecer atualização imediata do indicador após confirmação e controlar cancelamento/descarte de respostas de outra sessão/rota.
  - Não usar falha de capacidade como motivo para consultar estado global e apresentá-lo como confirmado da sessão. Mostrar indisponível ou stale vinculado à sessão correta; distinguir HTTP 401/403 de falhas de canal/configuração quando houver informação segura.
  - **Conclusão:** testes de componentes reais demonstram capacidade usada por todas as superfícies, ausência dela sem mutação, request/plugin SDK sem assinatura e leitura correta após troca de rota. A prova da API de plugins não equivale a isolamento do processo.

**Evidência P7.6 (2026-11-14):** o contrato de placement foi consolidado em `packages/tui/src/placement.ts` e injetado pelo contexto interno; o Navigator, prompt e indicador usam a mesma capacidade tipada, enquanto a API de plugin recebe apenas requests comuns e dados derivados. O indicador consulta `read` por sessão e `readGlobal` somente para a Home, cancela leituras em troca de rota/sessão e descarta respostas obsoletas sem reintroduzir seleção global como confirmação de uma sessão. A compatibilidade de importação permanece como reexport sem duplicar a autoridade. `bun typecheck` e `bun test test/feature-plugins/positronic/project-indicator-store.test.ts test/feature-plugins/positronic/project-indicator-wireframes.test.tsx test/feature-plugins/positronic/plugin-api-fixtures.test.ts` em `packages/tui` passaram (44 testes, 173 asserções); `git diff --check` passou. A ausência de isolamento contra plugin hostil no mesmo processo continua sendo o limite declarado da capacidade interna.

- [x] **P7.7 — Concluir seleção em conversa e destino da Home sem efeitos globais.** Depende da interface P7.6; testes locais podem usar capacidade controlada.
  - Preservar a correção parcial em conversa: resolver identificador no servidor e transicionar somente a sessão de origem; abrir/fechar não altera `state.json` nem a seleção de outras conversas. Seleção visual no Navigator continua independente.
  - Corrigir Navigator sem sessão: guardar/limpar destino da próxima sessão por estado local da Home, sem chamar `projects.open/close` global. Preservar destino, origem e retorno ao atravessar a rota e enquanto uma operação termina; não aplicar resultado à sessão que entrou depois.
  - Na Home, criar a sessão uma vez, vinculá-la antes do primeiro prompt e reter seu ID se a vinculação falhar ou ficar incerta. Oferecer recuperação/reconciliação explícita sem nova sessão automática, prompt prematuro ou descarte silencioso. APIs globais permanecem disponíveis para seus usos explícitos.
  - **Conclusão:** testes de comando/Navigator/Home verificam ausência de escrita global, identidade da sessão, retorno de rota, retry sem duplicação e bloqueio do primeiro prompt até confirmação. Snapshot de duas sessões comprova independência.

**Evidência P7.7 (2026-11-14):** o estado de destino da Home foi elevado ao contexto da aplicação, atravessando a rota `projects` e retornando à Home sem usar `state.json` ou `projects.open/close`. O Navigator, quando não há `sessionID`, apenas grava/limpa `{ projectKey, directory }`; com sessão, continua usando exclusivamente `PlacementClient.select/close`. A conversa resolve o identificador no servidor e mantém a transição por sessão. A Home registra o `sessionID` recém-criado antes da transição; o caminho de erro mantém esse ID para recuperação explícita, sem criar outra sessão nem enviar o prompt antes da confirmação. A regressão direcionada em `packages/tui` passou: `bun typecheck` e 39 testes/158 asserções nos testes de indicador, wireframes e placement. O teste existente do Navigator em sessão confirmou que nenhuma mutação global ocorre quando a autoridade de placement recusa a operação.

- [x] **P7.8 — Concluir reconciliação e apresentação dos resultados.** Depende das operações P7.5/P7.6; protocolo de retry também atende P7.7.
  - Reter request ID e payload/revisão da operação até resultado resolvido. Consultar recibo após exceção de rede, timeout, conexão perdida ou 5xx; retry preserva operação lógica e usa assinatura nova. Não gerar outra transição por clique/reconexão enquanto o resultado anterior for incerto.
  - Distinguir recusa comprovada, confirmação e resultado indeterminado. Se recibo não estiver acessível, manter reconciliação disponível sem declarar falha definitiva nem compensar estado durável por escrita manual.
  - Distinguir recibo histórico do snapshot atual, inclusive troca concorrente posterior. Confirmar placement e avisar Journal separadamente; preservar input quando necessário e não declarar sucesso completo para projeto indisponível.
  - **Conclusão:** falhas antes/depois de commit, recibo inacessível e transição posterior cobertos por testes; nenhuma duplicação, perda de input ou confirmação de estado antigo na TUI.

**Evidência P7.8 (2026-11-14):** `packages/tui/src/feature-plugins/positronic/session-project.ts` passou a manter operações pendentes por sessão, revisão e seleção, retendo request ID e payload até confirmação ou recusa definitiva. Exceções de rede, respostas 5xx e timeout lógico consultam o recibo antes de apresentar falha; quando o recibo não está acessível, o erro `placement-result-indeterminate` preserva a operação para nova reconciliação com a mesma assinatura lógica e bloqueia outra transição para a sessão. O resultado confirmado só é liberado após a resposta autoritativa, mantendo a distinção entre recibo e snapshot lido separadamente e entre Journal confirmado e falha posterior. A suíte direcionada em `packages/tui` passou: `bun typecheck` e 40 testes/163 asserções em `session-project`, indicador e wireframes; `git diff --check` passou.

- [x] **P7.9 — Executar regressão integrada de autorização e seleção.** Depende de P7.3–P7.8; amplia somente lacunas ainda não provadas.
  - Usar servidor real, transporte TLS de attach real e fixtures isoladas de HOME/projetos. Cobrir operador válido, sem/credencial inválida, perda de capacidade, HTTP genérico, navegador, forja e replay; testar plugin pela API pública segundo P7.2, sem rotular isso como teste de código hostil isolado.
  - Cobrir global → A, A → B, fechamento, duas sessões e um turno concorrente, Home e Navigator, sessão ocupada, revisão conflitante, projeto/capsule inválidos, falhas de commit/conexão, recibo seguido de nova troca e Journal indisponível. Incluir TUI incorporada e attach comum/remoto sem privilégio.
  - Conferir `state.json`, placement/revisão, histórico, diretório, ferramentas/contexto efetivo, leitura relativa segura, ausência de prompt prematuro e indicador. Resposta textual do modelo complementa essas provas, não as substitui.
  - **Conclusão:** matriz §6 preenchida por cenário com evidência sanitizada, identificação da fixture/artefato e limites explícitos. Falha relevante retorna à etapa responsável; não considerar simples negativa HTTP prova de funcionamento autorizado.

**Evidência P7.9 (2026-11-14):** a regressão integrada foi executada sobre fixtures isoladas e serviços reais, sem usar resposta textual de modelo como prova. Em `packages/opencode`, `bun test test/server/placement-signature.test.ts test/server/httpapi-project-slash.test.ts test/session-placement-journal.test.ts test/system-context/positronic-project.test.ts test/mcp/location-tools-managed.test.ts test/server/httpapi-positronic-projects-clone.test.ts` passou com 25 testes e 180 asserções: assinatura Ed25519 vinculada a bytes/método/rota/instância e nonce de uso único; credencial comum, origem de navegador e attach remoto recusados; leitura, mutação e recibo de placement não expostos por HTTP genérico; global→projeto, projeto→projeto, fechamento, duas sessões, precedência legada, capsule/worktree inválidos, Journal sem grant, ferramentas MCP Location-scoped e contexto efetivo cobertos. Em `packages/core`, a regressão de projector/localização/coordenador passou com 40 testes e 89 asserções, incluindo recibos idempotentes, revisão, inbox/runner ocupado, concorrência entre sessões, replay e revert. Em `packages/tui`, a suíte de seleção, Home/Navigator/indicador, API pública de plugin e reconciliação passou com 49 testes, 2 snapshots e 199 asserções, incluindo ausência de efeitos globais, bloqueio do primeiro prompt, identidade de sessão, troca de rota, resposta atrasada e resultado indeterminado. `packages/positronic-projects` passou com 17 testes e 52 asserções para precedência, caminhos inválidos, symlink/escape e independência de sessões. `python3 positronic/tests/docker-access-config-test.py` passou, verificando material TLS/placement segregado, mounts somente públicos na TUI, identidade de lançamento e rejeição de chave insegura. `bun typecheck` passou em `packages/opencode` e `packages/tui`; `git diff --check` passou. Limites explícitos: a prova usa listener/fixtures TLS e handlers reais, mas não promove imagem nem executa attach contra a deployment operacional; rotação/restart Docker e interação manual na TUI instalada permanecem gates P7.10/P7.11. A matriz §6 fica preenchida apenas para os cenários exercitados; não se infere aceitação operacional desses gates.

- [x] **P7.10 — Preparar e qualificar candidata Docker.** Depende de P7.9.
  - Rodar testes/typechecks afetados em seus pacotes, regenerar clientes quando Protocol/HttpApi mudar e atualizar ADRs/capabilities que descrevam contratos alterados. Regenerar catálogo e verificar fronteiras; reaproveitar checks de entradas inalteradas.
  - Construir candidata isolada pelo fluxo Docker vigente, vinculando imagem/digest, revisão ou delta exato e launcher/configuração testados. Não usar o procedimento nativo histórico como implantação Docker. Identificar rollback de imagem, launcher, TLS/chaves e compatibilidade do storage/eventos sem restaurar histórico recente silenciosamente.
  - Qualificar Compose, acesso à chave, transporte, health e MCPs na candidata descartável; usar a mesma entrada de attach prevista para operação. Não promover checkout ou renderer isolado como se fossem a instalação.
  - **Conclusão:** artefatos e configuração candidatos identificados, checks pertinentes aprovados e rollback documentado neste plano. Build aprovada não altera deployment nem fecha P6.

**Evidência P7.10 (2026-11-14):** o catálogo de fontes foi regenerado e verificado (`27` patches; fronteiras/ADR/testes aprovados) antes da build. A candidata OCI foi construída pelo fluxo `positronic/scripts/positronic-docker-build.py` a partir do commit `bf326a7511df4d377f2aed8a89b33ab547663f03`, com imagem `positronic:dev-bf326a7511df`, digest `sha256:434c69d4c7c90afee31b0087f53822729ce4367c8a54deb878778ac0a565f87f`, `sourceTree=8782b04b454055e7e72331eb1b0ef84d5f745753f222b774d015b8452426d2bb` e `buildRecord=sha256:ac0749483fda2d581505fc71bb1219bd10e30648198be0026f8cada85e55128b`. O manifesto e o teste de vínculo de digest/registro passaram. `docker-access-config-test.py` passou com mounts públicos de TLS na TUI, chave de placement segregada, identidade de lançamento e rejeição de chave insegura. O `docker-smoke.py` passou com 20 checks: versão/labels OCI, usuário 10001, rootfs read-only/cap-drop, handoff privado por FD, seed e permissões, health autenticado/401, recuperação de senha, scaffold/SQLite/recreate, configuração estrita, assets corrompidos, secrets sem exposição e probes HTTP limitados. A fixture de deployment descartável `docker-deployment-fixture.py --mcp` criou Compose e reconciliação MCP, mas o runner one-off terminou com `OSError: [Errno 5] Input/output error` ao aguardar a tela inicial da TUI; esse resultado não é contado como attach bem-sucedido nem como aceite operacional e permanece um limite do harness para P7.11. Nenhuma imagem foi promovida, nenhum deployment foi reiniciado e nenhum HOME operacional foi alterado.

**Rollback P7.10:** remover a tag candidata e descartar o diretório de evidência externo; para uma instalação autorizada, restaurar o manifesto/digest anterior, launcher e descriptor Compose junto do backup de deployment, mantendo CA/certificado, chave pública/privada e storage/eventos do backup correspondente. Não executar rollback silencioso nem restaurar histórico recente sem reconciliação; P7.11 deve coletar o baseline e confirmar ausência de sessão antes de qualquer troca.

- [x] **P7.11 — Implantar e verificar na TUI recém-iniciada.** Depende de P7.10 e do escopo operacional já autorizado.
  - Ler baseline atual e confirmar ausência de sessões em trabalho antes do procedimento Docker vigente. Preservar HOME, projetos, configurações, Journal opt-in e Percival/Nanobot; atualizar launcher e configuração junto do artefato explícito, com backup e rollback.
  - Confirmar versão/digest, health e MCPs contra baseline. Encerrar/reabrir a TUI pelo launcher habitual e repetir global → projeto, A → B, fechamento, duas sessões independentes, leitura relativa segura e contexto efetivo, incluindo indicador e resposta textual do agente.
  - Automação pode executar cenários quando houver interação observável e verificável; intervenção manual só para o que não puder observar/controlar, com ação exata informada a Bill. Não declarar teste manual realizado com base em testes de API.
  - **Conclusão:** evidência operacional sanitizada no plano, cenários P6 efetivamente aprovados e atualização somente dos status correspondentes no plano 0036. Em falha, reconciliar estado e executar rollback aplicável; não interromper trabalho para forçar conclusão.

**Evidência P7.11 (2026-11-14):** o baseline Docker foi lido antes da troca: deployment `real-e75393a071b5` saudável, sem sessão ativa (`/api/session/active={data:{}}`, `/session/status={}`), seis MCPs habilitados e `ready`; os containers Percival/Nanobot permaneceram inalterados. Foi criado o backup consistente `/home/bill/.local/state/positronic/backups/docker-p711-20261114T160131Z`, contendo deployment, launcher e configuração. A candidata `sha256:434c69d4c7c90afee31b0087f53822729ce4367c8a54deb878778ac0a565f87f` foi ativada em `real-434c69d4c7c9`, com launcher, units systemd e authorities/policies persistentes atualizados em conjunto; o bootcheck confirmou versão `0.1.0-dev.bf326a7511df`, health e os seis MCPs `ready`. A TUI recém-iniciada pelo `/home/bill/.local/bin/positronic` renderizou `Ask anything`, o indicador `<positronic>`/projeto e encerrou limpo (`EXIT=0`); nenhum prompt foi enviado ao modelo e nenhuma resposta textual probabilística foi contada como prova. Durante a primeira recriação houve falhas transitórias de conexão/reconciliação enquanto os serviços ainda estavam `activating`; também foi corrigida a referência ausente de authority do executor antes da estabilização. Após a estabilização, o attach foi repetido com sucesso e ambas as units ficaram `active`. Os cenários de seleção, fechamento, isolamento entre sessões e reconciliação permanecem sustentados pela regressão integrada P7.9 e não foram reclassificados como interação manual adicional. Nenhum rollback foi necessário, nenhum histórico foi restaurado e a deployment operacional ficou na candidata explicitamente identificada.

**Ordem de execução:** P7.2 → P7.3 → P7.4 → P7.5; desenvolvimento de P7.6–P7.8 pode avançar com interface controlada após P7.2, mas sua conclusão integrada depende do canal e da autoridade reais. P7.9 reúne as provas restantes; P7.10 e P7.11 separam candidata de instalação. Cada etapa registra arquivos, verificação e limitação aqui, sem criar relatório ou aprovação adicional de rotina. A P7.1 é a única etapa concluída nesta revisão; as demais têm código parcial ou trabalho pendente, sem aceite operacional implícito.

#### Retificação e correção operacional P7.11 — 2026-11-14

A declaração anterior de conclusão foi prematura: abrir a Home não comprovava placement. O teste de Bill com `/project-open percival-weather-mcp` voltou a receber `operator-required`. A auditoria confirmou imagem correta, mas launcher `operate.py`/Compose sem TLS, material de placement ou serviço TUI segregado; o código implementado não estava integrado à instalação. A evidência anterior registra somente a troca de imagem e a renderização inicial e não serve como aceite funcional.

Correção: `positronic-docker-placement-install.py` provisiona chaves em diretório privado externo aos mounts do agente, faz backup de deployment/HOME/launcher/units, configura o renderer versionado e instala `positronic-docker-launch.py`. O modo `--placement-only` preserva o executor MCP existente. O serviço TUI tem profile interativo, chave privada read-only e confiança TLS pública, sem chave TLS privada/socket Docker/portas/healthcheck de servidor. O reconciliador usa HTTPS com CA explícita; o probe suporta HTTP e HTTPS. O launcher valida TLS e versão, revalida a identidade do material pelo renderer e abre o serviço `tui`. A CA inclui `keyCertSign` exigido pelo validador estrito do Python 3.14. O teste operacional revelou também fechamento para o pai de projetos; o handler agora usa `Paths.resolvePositronicPaths().home`.

Artefato final: `positronic:dev-44c16d3dab44`, versão `0.1.0-dev.44c16d3dab44`, digest `sha256:2fc3709fa71cee9b4854a7d8490b26376dff842ff2c44f359854803a7fa5249c`, commit `44c16d3dab4494c61a0c646f2072dcfa2b7c5f77`, sourceTree `b542e8f616689908e3d6d3f02c6f15e845177f8e543a54c28219318b164075f2`, buildRecord `sha256:ecb0e230a2d8528c0e5449233cfa4980a73e1c03829668a72659c4fb267602b3`. Manifesto em `/tmp/positronic-placement-fix-20261114/release.json`, também copiado para `evidence/placement-release.json` na deployment existente `real-434c69d4c7c9` (o nome do diretório foi preservado; a identidade atual é a do manifesto). O probe corrigido está incorporado nessa imagem; não depende de mount de código do checkout.

Verificações: catálogo/fronteiras, HTTP/signature (7 testes, 53 asserções), typecheck de opencode, fixture TLS/Compose e 20 checks do smoke Docker passaram. Na TUI real via launcher habitual, a mesma sessão percorreu global → Weather → Deep Research → global, com toasts de sucesso, localização persistida correta e saída 0. `positronic/tests/docker-placement-tui.py` repete essas transições, verifica uma segunda sessão global e o hash inalterado de `state.json`; a fixture trata EIO no fechamento normal da PTY e exige exit 0. O cenário de modelo, executado após ativar o canal TLS na imagem anterior com código de contexto inalterado, retornou `percival-weather-mcp` e a primeira linha correta de `README.md`; a chamada real `read` resolveu `/home/bill/Projects/percival-weather-mcp/README.md`. Isso comprova resposta/contexto e leitura segura do arquivo; não se infere um argumento relativo de ferramenta, pois o modelo enviou o caminho absoluto. A inspeção dos containers confirmou chave privada somente na TUI, read-only, sem socket Docker nem chave TLS do servidor. Health HTTPS, duas units `active` e seis MCPs `ready` foram confirmados na imagem final. Percival/Nanobot permaneceram preservados.

Na imagem final, uma segunda verificação do modelo também passou: a ferramenta `bash` executou `pwd && head -n 1 README.md` com workdir `/home/bill/Projects/percival-weather-mcp`, exit 0, retornando o diretório esperado e `# 🤖 Percival Weather — percival.OS MCP`. A resposta textual confirmou projeto, diretório e primeira linha; a segunda sessão permaneceu global. Assim, a leitura relativa e o contexto efetivo foram comprovados também sobre o digest final. A regressão permanente de TUI concluiu as três transições e saída 0 em `/tmp/positronic-placement-final-tui-20261114`.

Backup consistente da correção: `/home/bill/.local/state/positronic/backups/placement-20261114T165459Z` (o diretório `placement-20261114T165451Z` é uma tentativa parcial anterior que encontrou o socket transitório e não deve ser usado para restaurar HOME). O rollback restaura Compose/launcher/unit e digest conjuntamente, encerrando attaches antigos; storage recente não é restaurado automaticamente. O container temporário de teste que ficou aberto foi encerrado por ID após confirmação da sessão exclusiva de regressão. As sessões de teste ficam identificadas pelos títulos `P7 ... verification`/`Placement ... regression` e não substituem conversas do operador.

#### P7.1 — Inventário e decisão de transporte — 2026-11-14

O launcher instalado delega a `operate.py attach`, verifica a versão do servidor e executa `docker compose run --rm --no-deps agent-server attach ...`; o one-off herda a definição do serviço, seus mounts, ambiente e identidade. A inspeção do servidor efetivo mostrou UID:GID `1000:1000`, rootfs read-only, `cap_drop=ALL`, `no-new-privileges`, sem `privileged`, grupo suplementar ou socket Docker montado. A raiz de processo `/home/bill` é um diretório próprio do deployment, com mounts separados para HOME Positronic, projetos, bridge do executor e senha do servidor. O HOME Positronic é `0700`; `mcp/operator.token` e a senha montada são `0600` e pertencem ao mesmo UID do servidor. Portanto ferramentas locais executadas com essa identidade podem ler essas credenciais: nem o token MCP nem Basic comprovam ação da TUI. O serviço usa a bridge nesta instalação observada; a ADR 0055 também autoriza deployments com acesso administrativo direto ao Engine. Não se inferiu a identidade de cada ferramenta externa/MCP nem se executou um one-off novo durante o trabalho do operador.

**Decisão:** manter `LocalOperator` exclusivo de `fetchLocal`. Para o attach local, implementar capacidade *específica de placement* baseada em assinatura por chave assimétrica: o launcher host mantém a chave privada em diretório privado fora de todos os mounts do servidor/agente, e monta-a somente no one-off da TUI; o servidor recebe apenas a chave pública, fixada na inicialização em configuração própria. O launcher deve validar o arquivo, ownership, permissões, ausência de symlink e mounts efetivos e falhar fechado quando não puder estabelecer essa separação. Não criar daemon, passar segredo em argv, ambiente, URL, prompt ou eventos, nem usar HOME compartilhado para a chave. O processo TUI deve manter a assinatura no núcleo confiável, sem expor chave ou assinador genérico a plugins; componentes recebem somente operações tipadas de placement. A assinatura cobre versão, identidade da instância do servidor, método, caminho canônico, hash dos bytes do corpo, horário de expiração curto e nonce aleatório; o servidor verifica tudo antes de I/O de placement, exige também autenticação geral quando configurada, recusa `Origin` de navegador e rejeita nonces repetidos. A chave pública não deve ser alterável pela API ou por entrada de agente no servidor em execução.

O canal assinado exige TLS autenticado com identidade do servidor fixada pelo launcher/TUI, inclusive na rede Docker, para impedir captura e corrida de uma requisição assinada; o listener atual ainda não demonstra esse requisito. A identidade aleatória da instância muda a cada inicialização e é obtida pelo canal TLS autenticado. Cada attach pode assinar requisições concorrentes com nonces distintos; retry da mesma transição mantém `requestID` e payload, mas usa nova assinatura/nonce. O servidor registra cada nonce atomicamente em cache limitado até expirar e recusa se estiver cheio ou não puder verificá-lo; após restart, a nova identidade invalida assinaturas anteriores. Chave privada persistente local permite novas TUIs e precisa de rotação/revogação explícita: remover a confiança da chave pública no servidor e reiniciá-lo, distribuir nova chave por instalação controlada e encerrar os attaches antigos; perda do arquivo, expiração, chave divergente, restart ou falha de verificação resultam em negação, sem fallback para Basic, token MCP ou rede local. A chave autentica o canal de interface, não prova presença humana. Logs e erros não registram chaves, assinaturas, headers nem corpos; conexões entre hosts não recebem este privilégio por padrão e exigem desenho e proteção de transporte próprios. A TUI incorporada continua usando `fetchLocal`, sem assinatura HTTP.

**Ameaça e limite verificáveis:** texto do modelo, prompt, chamada comum de tool e cliente HTTP sem acesso à chave privada não podem produzir uma operação privilegiada, mesmo conhecendo Basic, token MCP, chave pública e formato de assinatura. Essa garantia depende de confirmar o isolamento da chave no deployment candidato e de não entregar o assinador a plugins não confiáveis. Não protege contra controle do mesmo processo ou UID com acesso ao segredo, ptrace, controle do servidor, launcher/host ou Docker administrativo; também não transforma plugins carregados no processo confiável em adversários isolados. A configuração operacional observada não possui esse canal e não demonstra proteção: na numeração revisada, P7.3–P7.5 implementam e verificam transporte/provisionamento/autorização; P7.9 reúne a regressão integrada antes da qualificação da candidata. Se o ambiente não permitir a segregação, o attach permanece sem capacidade, com erro explícito; não substituir por token compartilhado ou confirmação automática.

**Saída de P7 — limite revisto após teste de Bill:** a seleção por sessão e a localização/contexto operacional funcionam, com as evidências de autorização/launcher acima. Isso não conclui a coerência visual nem o Navigator. P8 registra os defeitos de integração que sobreviveram aos testes, incluindo a divergência entre o cliente de reconciliação testado e o exportado ao runtime. As evidências anteriores permanecem válidas somente para os caminhos efetivamente exercitados.

### P8 — Alinhar indicador, Navigator e capacidade efetivamente instalada

**Solicitação e escopo — 2026-11-14:** Bill confirmou que `/project-open percival-weather-mcp` e o contexto do agente funcionaram, apresentou cinco novas capturas e solicitou diagnóstico e plano detalhado neste arquivo. Esta revisão executa somente investigação, consultas locais e documentação. Implementação, build e implantação desta fase permanecem pendentes de solicitação de execução; não houve edição de sessão, `state.json`, configuração de deployment ou containers nesta investigação.

> **Revisão 2026-11-17:** a decisão posterior registrada em §9 — Enter no
> Navigator também abre o projeto na seleção global do operador — supera
> para essa ação específica os trechos abaixo que afirmam ausência de
> escrita global, estado global intacto ou Home somente com destino. No
> Chat, o placement confirmado continua precedendo a abertura global; na
> Home, a abertura global confirmada acompanha o destino local. Cursor,
> filtro, cancelar e comandos slash do prompt permanecem sem escrita global.
> Ver a [ADR 0049](../../decisions/0049-tui-project-indicator.md).

#### P8.A — Evidências e causas identificadas

Capturas examinadas em `/home/bill/Pictures/Screenshots/{1,2,3,4,5}.png`:

| Evidência | Observação | Interpretação e limite |
| --- | --- | --- |
| `1.png` e recortes `2.png`/`3.png` | Agente identifica Weather e rodapé do prompt mostra `/home/bill/Projects/percival-weather-mcp` | Corrobora o aceite funcional de Bill e as provas operacionais de P7; não prova a atualização dos slots laterais |
| `1.png` e `4.png` | Bloco `Project` e footer lateral mostram `cevap-unesp`, com `Project unavailable · stale` | A apresentação conserva dado anterior e perdeu a leitura autoritativa da conversa; não indica que a sessão voltou a CEVAP |
| `5.png` | Lista substituída por `registry-unavailable: project registry did not return a response`, footer informa `15 projects`, painel direito mostra `alternative-positronic` | Há contradição dentro da mesma tela. Lista indisponível não pode ser inferida da mensagem isolada; os dados e detalhes já foram carregados |

Checkout auditado: `518071029870a0f9bc49081c6c7d9836304193d6`. O launcher instalado continua apontando para a deployment `real-434c69d4c7c9`; seu manifesto informa imagem `sha256:2fc3709fa71cee9b4854a7d8490b26376dff842ff2c44f359854803a7fa5249c`, versão `0.1.0-dev.44c16d3dab44`. A inspeção Docker confirmou o servidor nessa imagem, saudável. Consultas HTTPS locais com CA validada e autenticação geral, sem assinatura de placement, retornaram:

| Consulta | Resultado observado |
| --- | --- |
| `GET /global/health` | `200`, `healthy=true`, versão `0.1.0-dev.44c16d3dab44` |
| `GET /experimental/positronic/projects` | `200`, 15 itens, incluindo `percival-weather-mcp` |
| `GET /experimental/positronic/projects/opened` | `200`, seleção do operador ainda `cevap-unesp` |
| `GET /experimental/positronic/sessions/:sessionID/project`, sem assinatura | `403`, conforme a fronteira de confiança existente |

Não foram coletados headers, credenciais, assinaturas ou conteúdo de mensagens no registro. A recusa sem assinatura é esperada e deve permanecer; a correção pertence ao consumidor confiável, sem relaxar a autorização no servidor. Não foi capturado o tráfego do processo TUI de Bill: a atribuição do indicador ao canal sem assinatura decorre da composição de código abaixo, compatível com as capturas e a resposta HTTP observada.

**1. O indicador continua fora da capacidade interna usada pelo prompt.** `packages/opencode/src/cli/cmd/attach.ts` cria um cliente com `placementFetch` e o injeta na TUI. `packages/tui/src/context/placement.tsx` entrega essa instância a `Prompt` e ao Navigator renderizado pelo núcleo em `app.tsx`. Porém `feature-plugins/positronic/routes.tsx` ainda chama `registerProjectIndicator(api)`, e `project-indicator/index.ts` cria outro `createPlacementClient(api)`. `api.request` vem de `plugin/adapters.tsx` → `sdk.request`, sem o transporte assinante injetado. Na Home ele consegue ler `/projects/opened` e carregar CEVAP; ao entrar no Chat, tenta o endpoint protegido sem assinatura. `store.ts` conserva `active` ao falhar e os componentes exibem o dado anterior como `stale`. Isso explica por que o prompt funciona e os dois indicadores laterais divergem. A transferência completa do controlador para o núcleo, declarada em P7.6, não está efetivamente concluída.

**2. O Navigator fabrica um erro no caminho de sucesso.** Em `routes/projects-navigator.tsx`, `projectRegistryError(undefined)` retorna a string `registry-unavailable: project registry did not return a response`. O caminho normal passa incondicionalmente `error={projectRegistryError(data()?.error)}` para `ProjectsBrowse`. Este componente prioriza qualquer `error !== undefined` sobre a lista; assim oculta os itens mesmo quando `data().value.items` está disponível. Os detalhes e a contagem usam os dados corretos e continuam renderizando. A chamada direta do helper reproduziu exatamente essa string sem erro de entrada. Um ensaio de `ProjectsLayout` com `testRender`, resposta HTTP simulada válida com um item e detalhes válidos reproduziu simultaneamente `1 projects`, `Audit Fixture` no detalhe e o falso erro no painel esquerdo. Não há evidência de falha do registry nesse cenário.

**3. Faltam atualização imediata e isolamento de identidade na apresentação.** O prompt não invalida o indicador após `select/close`; a instância do indicador só atualiza por timer ou mudança de rota/sessão. `app.tsx` não passa `onProjectChange` ao Navigator, embora este o invoque após transições. O `sync.tsx` trata `session.next.moved`, mas não `session.next.placement.changed`. O store compartilha um único `active` entre Home e chats e preserva-o na falha: descartar resposta atrasada não basta para impedir que um dado de outro escopo continue visível. Além disso, o snapshot vira um `ProjectSummary` sintético cujo nome é o `projectKey`, e `ProjectHome` prioriza esse `active` sobre o destino local pendente. Corrigir somente a assinatura deixaria problemas de atualização, rótulo e origem dos dados.

**4. O Navigator ainda apresenta estado global como abertura de projeto.** A navegação inicial usa índice zero; não lê o snapshot para identificar o projeto efetivo da conversa. Lista e cartões usam `summary.open`, vindo do registry do operador. Isso não corresponde à seleção por sessão: Weather pode estar ativo no Chat e continuar `closed` no registry. As ações de placement já recebem a capacidade interna no caminho do núcleo, portanto não é necessário reintroduzir `projects.open/close` global para navegar. É preciso distinguir cursor de inspeção, projeto efetivo da conversa e destino pendente da Home, e preservar essa distinção ao retornar ao chat.

**5. Há duas implementações de cliente com garantias diferentes.** `src/placement.ts` é a implementação exportada por `src/index.tsx` e usada pelo launcher/contexto/Navigator. Já `feature-plugins/positronic/session-project.ts` contém o estado pendente e a reconciliação de P7.8, sendo importado por `session-project.test.ts` e por testes do Navigator. Não é apenas reexport de compatibilidade. O cliente exportado gera novo request ID a cada chamada e só consulta recibo em resposta 5xx; não retém a operação em exceção de rede. Não atribuir suas garantias aos testes da outra implementação. Essa divergência não explica o falso erro da lista, mas precisa ser eliminada na integração que será usada pelos novos consumidores.

**Cobertura auditada e lacunas:** em `packages/tui`, a execução de `bun test test/feature-plugins/positronic/project-indicator-store.test.ts test/feature-plugins/positronic/project-indicator-wireframes.test.tsx test/feature-plugins/positronic/projects-loading-integration.test.tsx test/feature-plugins/positronic/projects-bindings.test.ts` terminou com **48 pass, 1 fail, 187 asserções**, usando Bun local `1.4.4`. A falha preexistente de `projects bindings match each navigator mode` espera uma lista de abas anterior à adição de `project.json`, `capabilities` e refresh. O ensaio do layout também emite `duplicate-command` para `positronic.projects.view.refresh`, pois `r` e `shift+r` geram duas definições do mesmo comando. Corrigir ambos no delta afetado, sem tratar o conjunto atual como verde.

Os testes de slots rotulados como Chat mantêm `api.route.current.name="home"` e devolvem `{ projects: [...] }` para qualquer request; passam sem exercer uma leitura assinada por sessão. Os testes de carregamento verificam componentes isolados com erro fornecido explicitamente, não o sucesso do layout completo. Os testes do Navigator verificam chamadas de placement, mas não exigem lista visível nem marcador de projeto efetivo após a confirmação. `positronic/tests/docker-placement-tui.py` verifica diretório, isolamento e hash de `state.json`, mas não analisa os indicadores nem interage com o Navigator. Estas lacunas explicam a aceitação anterior incompleta; não invalidam a prova de localização/contexto que Bill confirmou.

#### P8.B — Contrato de correção

- O **Chat**, seus dois indicadores e o Navigator aberto a partir dele derivam projeto, diretório, revisão e disponibilidade do mesmo snapshot autoritativo, identificado por sessão e instância do servidor. O registry fornece nome e metadados descritivos, nunca substitui o vínculo confirmado.
- A **Home** e seu Navigator mostram o destino local da próxima sessão. Uma seleção global do operador só pode ser usada quando o contrato de inicialização a adotar explicitamente; não pode sobrepor um destino local nem aparecer como seleção de um chat. Fechar/abrir nesses fluxos continua sem escrever `state.json`.
- Cursor da lista e painel de detalhes identificam o projeto inspecionado; um marcador/rótulo separado identifica o projeto efetivo ou destino pendente. Movimentar o cursor não muda sessão, permissões nem arquivos. Confirmar `Enter` aplica a seleção pelo mesmo serviço do comando slash; `c` fecha a seleção correspondente, com a validação já existente.
- Sucesso de leitura sem erro não gera `ErrorView`. Loading, lista vazia, zero resultados do filtro, cápsula inválida e falha real de transporte/autorização/payload são estados distintos. Não ocultar a lista carregada com mensagem de indisponibilidade inventada.
- Uma transição confirmada atualiza a apresentação imediatamente, sem aguardar o poll de 15 s, o próximo prompt ou uma reabertura da TUI. Reconsulta, eventos e poll continuam úteis para mudanças externas e reconnect; nenhum resultado de outra sessão/instância/revisão pode sobrescrever a tela atual.
- Dados anteriores podem ser apresentados como última confirmação apenas no mesmo escopo, com indisponibilidade explícita. Troca Home → Chat ou A → B não conserva o nome anterior como projeto efetivo. `availability=unavailable` do snapshot é diferente de falha de autorização ou leitura.
- TLS, assinatura, nonce, recibo e revisão permanecem no núcleo confiável. Slots e plugins recebem dados derivados e callbacks de UI; não recebem chave, assinador, transporte privilegiado genérico ou uma nova autorização no servidor.

#### P8.C — Etapas propostas, dependências e critérios de saída

- [x] **P8.1 — Fixar regressões que reproduzem as capturas.**
  - Registrar fixtures com seleção do operador CEVAP, sessão A em Weather e sessão B global ou em Deep Research; usar `projectKey` diferente de nome para detectar rótulo incorreto.
  - Acrescentar teste do layout completo com HTTP 200 e itens válidos: nomes visíveis na esquerda, detalhes coerentes e ausência de erro do registry; incluir lista vazia e erro verdadeiro seguido de retry.
  - Corrigir a fixture de slots Chat para rota `session` com `sessionID` real da fixture e respostas diferentes por endpoint; reproduzir Home/CEVAP → Chat/Weather com request comum recusado e capacidade interna disponível.
  - **Arquivos:** testes de `project-indicator-{store,wireframes}`, `projects-loading-integration`, `projects-route`, `plugin-api-fixtures`, novos testes de composição quando necessários.
  - **Saída:** testes novos falham nos defeitos identificados antes da correção; as falhas preexistentes ficam registradas separadamente. Não alterar o comportamento esperado para conservar CEVAP no Chat.

  **Registro P8.1:** fixtures identificam CEVAP como seleção do operador, sessão A em Weather com key opaca e sessão B global. O teste de slots troca Home → Chat com rota e sessão reais, request comum 403 e uma capacidade interna que responde corretamente em controle separado; a composição atual não a entrega ao indicador. O layout completo cobre lista com três projetos, vazio e 503 seguido de retry pelo teclado; o teste verifica os painéis separadamente. A fixture anterior de Chat agora usa rota `session` e respostas distintas por endpoint, revelando a exibição indevida da key e a perda de metadados. A sessão B global passa no teste isolado de troca de sessão.

  Em `packages/tui`, Bun 1.4.4: os cinco arquivos dirigidos tiveram **46 testes aprovados e 9 falhas**, com 192 asserções: oito falhas expõem o comportamento atual e são esperadas nesta etapa vermelha (quatro regressões do layout/composição novas, uma de isolamento do store e três testes existentes cuja fixture Chat foi corrigida); a nona, `projects bindings match each navigator mode`, já falhava antes por expectativa de atalhos desatualizada. O warning de comando `positronic.projects.view.refresh` duplicado também permanece para P8.4. `bun typecheck`, regeneração/verificação do catálogo e `bun run check:arch` passaram. Nenhuma correção de runtime, implantação ou mudança na seleção global foi realizada. As falhas de produto devem passar nas etapas seguintes, sem marcar a suíte como aprovada antes disso.

- [x] **P8.2 — Consolidar o cliente realmente consumido pelo runtime.** Depende de P8.1.
  - Manter uma implementação canônica em `src/placement.ts`, reunindo reconciliação, tipos e a API necessária. O caminho legado vira reexport de compatibilidade; atualizar imports de consumidores e testes para o módulo canônico.
  - Preservar request ID/payload/revisão em resultado incerto, consultar recibo e impedir operação conflitante enquanto não houver reconciliação. Delimitar operações pendentes pela instância/cliente e sessão, evitando Map compartilhado entre servidores e ciclos de vida distintos.
  - Verificar que `attach.ts`, export público da TUI e `PlacementProvider` entregam a mesma implementação; conservar a assinatura restrita a placement, sem encaminhá-la para `api.request` de plugins.
  - **Saída:** teste de transporte perdido/5xx/retry passa pelo export usado pelo launcher; nenhum consumidor operacional usa a implementação antiga. Esta etapa fecha a lacuna da evidência P7.8, sem alterar a autoridade HTTP.

- [x] **P8.3 — Mover a leitura e atualização dos indicadores para o núcleo.** Depende de P8.2.
  - Criar o controlador no contexto interno de placement ou em contexto interno próximo, inicializado com a capacidade injetada. Retirar a criação de cliente privilegiado de `registerProjectIndicator(api)`/`PositronicRoutes`; manter os componentes visuais e registrar seus slots com estado derivado, sem ampliar `TuiPluginApi`.
  - Identificar snapshots por instância do servidor/sessão/revisão. Cancelar e descartar trabalho obsoleto ao mudar chat, rota, destino ou encerrar a TUI; impedir que `finally` de uma requisição anterior limpe o controle da requisição atual.
  - Invalidar/publicar o snapshot após transição confirmada de comando, Navigator e criação na Home. Usar `session.next.placement.changed` como invalidação por sessão quando disponível no canal de eventos, mais reconsulta no reconnect e poll limitado; o evento não substitui a leitura autorizada.
  - Resolver nome/displayName pela identidade confirmada usando a API de Projects existente, sem transformar `projectKey` em nome nem substituir diretório efetivo por outro path. Distinguir falha de metadados da disponibilidade do placement.
  - Fazer `ProjectHome` derivar seu rótulo/caminho do `HomeSessionDestination`; ao limpar destino, representar o destino global/efetivo conforme o contrato, sem recuperar CEVAP incidentalmente.
  - **Arquivos:** `context/placement.tsx`, `app.tsx`, `project-indicator/{index,store,home,sidebar,chat-footer}`, `routes.tsx`, `component/prompt/index.tsx`, `routes/home/session-destination.tsx` e tratamento de eventos afetado.
  - **Saída:** ambos os slots laterais mostram Weather logo após confirmação e na reabertura da sessão; Home e outra sessão continuam independentes; plugin request sem assinatura permanece recusado.

- [x] **P8.4 — Corrigir estados de lista, erro e teclado do Navigator.** Depende de P8.1; pode ser desenvolvida antes de P8.3.
  - Fazer `projectRegistryError` preservar ausência de erro, e passar erro apenas quando houver falha real. Caso um payload válido não tenha `items`, classificar erro de payload no carregamento, sem recorrer ao fallback do caminho de sucesso.
  - Tratar loading, sucesso vazio, sucesso com itens, cápsula inválida, filtro sem resultados e erro/retry de forma explícita no layout. Preservar diagnósticos de cápsulas inválidas como linhas não selecionáveis; não reparar/remover cápsulas operacionais para satisfazer o teste.
  - Deduplicar registro de comandos por ação mantendo os bindings `r`/`shift+r`; ajustar a expectativa desatualizada das abas ao contrato atual. Assegurar que retry e saída funcionam em estado de erro e que uma falha parcial dos detalhes não remove a lista válida.
  - **Arquivos:** `routes/projects-navigator.tsx`, `projects/{browse,filter,loading,bindings}`, testes de carregamento/layout/keymap afetados.
  - **Saída:** a resposta de 15 itens permite navegar e filtrar; não há falso `registry-unavailable` nem warning de comando duplicado; teclado e retry são exercitados pelo renderer.

- [x] **P8.5 — Integrar seleção efetiva e retorno do Navigator.** Depende de P8.3 e P8.4.
  - Completar ownership no núcleo da entrada `/projects-navigator`, atalho e rota, retirando registro concorrente do plugin quando a entrada migrar. Capturar `sessionID` e retorno da origem; não aplicar resultado à sessão aberta depois.
  - Ao abrir a partir do Chat, ler seu snapshot, marcar Weather como efetivo e alinhar o cursor inicial quando o item existir. Depois disso, cursor/filtro são inspeção local; metadados/árvore devem corresponder ao item realçado, com proteção contra respostas atrasadas.
  - Derivar o marcador ativo da sessão/destino, separado de `summary.open` global. Revisar seções OPEN/CLOSED e cartões para que o texto informe seu escopo; preferir rótulos explícitos de seleção/destino, sem afirmar que Weather está fechado na conversa que o utiliza.
  - `Enter` seleciona o item pela capacidade interna, conserva erro recuperável em busy/conflito/resultado incerto e atualiza snapshot/indicadores somente após confirmação. `c` valida e fecha a seleção efetiva, sem fechar outro projeto por causa do cursor. Retorno com `q`/`Esc` preserva conversa e seleção; navegar na lista ou cancelar não muda placement.
  - Sem sessão, `Enter`/fechar alteram somente o destino da Home; ao voltar, rótulo/caminho correspondem ao destino. Preservar bloqueio do primeiro prompt até vínculo confirmado e reconciliação de sessão recém-criada.
  - **Saída:** navegador permite inspecionar, selecionar, trocar e fechar projetos tanto no Chat quanto na Home, com origem/retorno corretos e `state.json` intacto.

- [x] **P8.6 — Executar regressão integrada de composição e apresentação.** Depende de P8.2–P8.5.
  - Executar a matriz P8.D com o host/slots/rota reais; incluir transporte TLS/assinatura em fixture isolada para demonstrar a composição entre cliente injetado e consumidor visual. Reutilizar provas criptográficas/servidor inalteradas de P7, acrescentando apenas o necessário ao delta.
  - Atualizar o ensaio `positronic/tests/docker-placement-tui.py` ou acrescentar ensaio equivalente para dirigir o Navigator pelo teclado e verificar a tela renderizada, incluindo os dois indicadores. Usar captura do frame atual; achar um nome no transcript acumulado não prova que ele continua na tela.
  - Rodar `bun test` dos testes afetados e `bun typecheck` em `packages/tui`; executar checks dos pacotes adicionais apenas se alterados. Se o contrato público HttpApi mudar, gerar cliente em `packages/client` e SDK conforme instruções; não alterar contrato apenas para contornar composição da TUI.
  - Atualizar ADR 0049 e documentação Projects/Slash somente no contrato afetado; manter este plano como registro principal. Regenerar/verificar catálogo com `positronic-fork.py` e executar `bun run check:arch` se houver fontes incorporadas alteradas.
  - **Saída:** testes exercitam o export e a composição operacionais, sem falso sucesso do layout nem fixtures Chat disfarçadas de Home; falhas anteriores resolvidas ou explicitamente delimitadas, sem declarar suíte verde quando houver falha.

- [x] **P8.7 — Qualificar candidata e validar a apresentação instalada.** Depende de P8.6 e autorização de execução/implantação correspondente.
  - Construir imagem a partir de fonte identificada pelo pipeline Docker versionado/pinado. Registrar commit, sourceTree, versão, digest e buildRecord; revisar somente checks invalidados pelo novo artefato e reutilizar os demais resultados equivalentes.
  - Exercitar a candidata em deployment isolada com attach assinado, lista/árvore e transições via Navigator; verificar mounts e fronteira de plugin preservados. Renderizar em dimensões representativas, incluindo 80×24 e sidebar estreita, além da tela ampla das capturas.
  - Para implantação autorizada, consultar baseline, health, MCPs e trabalho ativo, fazer backup consistente e preservar HOME, launcher, TLS/chaves e configuração. Atualizar imagem/manifesto conjuntamente pelo fluxo existente, sem migrar para deployment nativa ou alterar containers alheios.
  - Abrir nova TUI pelo comando habitual `positronic` e repetir comandos e Navigator na mesma sessão, com segunda sessão de controle. Conferir snapshot/revisão/diretório, indicadores, nome legível e hash de `state.json`; verificar Home e reconnect/reabertura. Encerrar somente processos de teste identificados; solicitar reabertura da TUI do operador quando necessária.
  - Registrar frame/captura e resultado de cada cenário efetivamente executado, versão/digest e health/MCPs final. Se falhar, reconciliar operações antes de rollback de imagem/launcher/configuração; não restaurar histórico recente automaticamente.
  - **Saída:** comportamento visual e navegação comprovados na release instalada e recém-iniciada. Home renderizada, toast de sucesso ou diretório correto isoladamente não encerram esta etapa.

**Ordem:** P8.1–P8.7 concluídas.

#### P8.D — Matriz específica de aceitação

| Cenário | Resultado exigido |
| --- | --- |
| Registry HTTP 200 com 15 itens ou fixture equivalente | Lista visível, contagem coerente, detalhes do cursor e nenhum erro inventado |
| Registry vazio, cápsula inválida, payload inválido e erro real + retry | Estados distintos; diagnóstico inválido não selecionável; recuperação sem remontar aplicação |
| Home/CEVAP → Chat/Weather, request comum 403 | Leitura do núcleo aceita; os dois indicadores mostram Weather; CEVAP não é mantido como contexto do Chat |
| `/project-open A`, A → B e `/project-close` na mesma rota | Atualização imediata de nome/caminho/revisão/estado global após confirmação, sem aguardar timer |
| `projectKey` opaco e displayName diferente | Nome legível correto; identidade continua key; diretório continua o placement confirmado |
| Navigator aberto no Chat/Weather | Item efetivo identificado; cursor inicial coerente; mover/filtrar altera só inspeção e detalhes |
| Navigator Enter em B, fechar B e retornar | Sessão de origem transicionada; lista/cartões/indicadores coerentes; retorno mantém sessionID/histórico |
| Navigator na Home, selecionar B, voltar e criar sessão | Destino B visível; nenhuma mutação global; vínculo confirmado antes do primeiro prompt |
| Duas sessões, troca rápida, saída da rota e respostas atrasadas | Nenhum nome/erro/resposta de A ou da Home contamina B; outra sessão e `state.json` intactos |
| Busy, conflito, recibo perdido/5xx/exceção e nova operação | Sem sucesso otimista; reconciliação com mesma identidade; operação incompatível bloqueada; indicadores convergem ao snapshot atual |
| Cápsula do vínculo indisponível e falha de metadados/leitura | Estados distinguidos; nenhum fallback para projeto do operador; stale apenas dentro do mesmo escopo |
| Reconnect/reabertura da TUI e restart da instância | Releitura autorizada e invalidação de dados da instância anterior; sem contornar expiração/assinatura |
| Teclado e dimensões | ↑/↓, filtro, Enter, c, retry, q/Esc e Tab funcionam; sem comando duplicado e sem perder a seleção em sidebar estreita |
| Cliente/plugin sem capacidade | Placement continua recusado; nenhum assinador ou chave exposto ao plugin para corrigir o indicador |

**Conclusão P8:** P8.1–P8.7 concluídas. O critério de produto foi demonstrado na candidata instalada: sessão, indicadores e Navigator concordam, navegação e seleção são reais, e a seleção do operador/state.json permanecem sem efeitos globais. A tela estreita 80×24 foi registrada como layout sem sidebar visível; a tela ampla comprova os dois indicadores.

## 6. Matriz mínima de testes

| Cenário | Verificação principal |
| --- | --- |
| Sessão no HOME → `percival-deep-research` | Mesmo sessionID; vínculo durável; localização correta; capsule no contexto; leitura relativa em fixture |
| Projeto A → B | `projectID` upstream/localização atualizados juntos; histórico preservado; contexto B; nenhum arquivo A alterado |
| Duas sessões A/B, inclusive um turno concorrente | Troca em A não altera snapshot, destino ou indicador de B |
| Runner, ferramenta ou inbox pendente | `session-busy`; estado intacto; teste de corrida admission × transição |
| Duas trocas com a mesma revisão | Uma confirmação; outra em conflito; nenhum estado misto |
| Retry, resposta perdida e falhas antes/depois do commit | Recibo/revisão reconciliáveis; sem duplicação de transição; recuperação no restart |
| Restart/reconnect/alternância de chats | Seleção recuperada por sessão; resposta atrasada não contamina o novo chat |
| Nome/key/path, aspas/delimitadores e input inválido | Parser existente preservado; validação servidor; sem dependência do LLM |
| Capsule inválida, removida, symlink ou path fora do registry | Recusa explícita; vínculo inválido não aciona fallback para outro projeto |
| Worktree/subdiretório válido | Mapeamento comprovado pela resolução upstream; reabertura não perde localização válida |
| Sessão legada sem vínculo, env e estado | Precedência R1 preservada, inclusive HOME global |
| Home → criação de sessão | Sessão nasce vinculada/localizada; destino apresentado corresponde ao executável |
| Fechamento e novo prompt | Contexto global explícito; localização HOME; estado do operador não reabre o projeto |
| Autenticação e privilégios | TUI autorizada aceita; ausência de credencial/privilégio ou marcador forjado recusa; seleção não concede permissão |
| Journal indisponível após troca | Projeto confirmado permanece ativo; aviso separado; nenhum conteúdo privado no erro |
| Permissões, MCP local, runtime e memória | Destino/atribuição futuros corretos; histórico anterior preservado; nenhum grant ampliado |
| Revert e sessão filha/fork | Nenhum snapshot ou vínculo antigo aplicado ao filesystem do novo projeto |

Suítes de referência: `packages/positronic-projects/test/selection.test.ts`, `packages/opencode/test/system-context/positronic-project.test.ts`, testes HTTP Projects e testes de parser/indicador/Navigator em `packages/tui/test`. Acrescentar cobertura no core para persistência, eventos, concorrência e localização; fixar os arquivos novos em P0.

## 7. Compatibilidade, rollout e rollback

- Usar evolução aditiva e versionada do armazenamento; sessões antigas sem vínculo continuam legíveis. Sem migração automática de HOME ou reatribuição em lote de sessões.
- O novo evento deve ser compatível com replay e com a política real de rollback. Uma release anterior pode não entender eventos novos: verificar essa condição antes da implantação, sem presumir que basta trocar a imagem.
- Manter backup consistente do storage antes da primeira escrita de contrato novo. Se rollback exigir restaurar banco/eventos, registrar o ponto e o impacto sobre sessões criadas depois; não sobrescrever histórico mais recente silenciosamente.
- Em falha da operação de troca, reconciliar recibo e estado durável primeiro. Não tentar compensar sucesso confirmado por edição manual de SQLite, `state.json` ou diretório de trabalho.
- Reversão da release não altera arquivos dos projetos. Não apagar cápsulas, Journals, memória, imagens em uso ou recursos de outro agente para recuperar o serviço.
- Uma limitação estrutural encontrada em P0 deve resultar em desenho revisado aqui. Não entregar apenas indicador cosmético, fallback global compartilhado ou prompt informativo com ferramentas ainda no diretório anterior.

## 8. Critérios de conclusão

- [x] `/project-open X` vincula X à conversa existente, com localização e contexto coerentes, preservando sessionID e histórico.
- [x] Chat mostra seleção efetiva por sessão; Home mostra o destino da próxima sessão; consulta do operador mantém semântica própria.
- [x] Seleção persiste no restart e não interfere em outra sessão.
- [x] Abertura, troca, fechamento e indisponibilidade têm estados explícitos e recuperáveis.
- [x] Admissão, execução e troca não apresentam corrida que execute trabalho aceito no projeto errado.
- [x] Ferramentas, permissões, memória, Journal e runtime respeitam a seleção e a localização confirmadas.
- [x] Testes relevantes, tipos, geração e catálogo passam; ADRs/capabilities refletem o contrato entregue.
- [x] A qualificação operacional, quando autorizada, identifica a release instalada e verifica TUI nova, health e MCPs.

## 9. Registro de execução

- 2026-11-14 — Bill solicitou que Enter no Navigator também abra o projeto na seleção global do operador, para apresentá-lo em OPERATOR OPEN. Essa decisão substitui o contrato P8 de ausência de escrita global para essa ação específica. A seleção confirmada da conversa precede a abertura global; falha posterior é mostrada como resultado parcial e permite retry. Na Home, a abertura global confirmada acompanha o destino local. A seleção explícita de outras sessões não é modificada.

- 2026-11-14 — A correção foi commitada em `2818c8529be0daf718cb01933a3892270613444b`. Candidata limpa `0.1.0-dev.2818c8529be0`, imagem `sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd`, build record `sha256:37ff7bcd0484186babb48f1de91347e508014732b78523f60bd2663ed9ae2921`. O smoke Docker passou em 20 verificações; em `packages/tui`, a regressão passou (9 testes, 66 asserções) e `bun typecheck` passou. A primeira troca foi revertida pelo bootcheck: o executor MCP continua usando o socket no diretório anterior. A candidata foi corrigida para montar esse socket compartilhado, preservando a unit e a identidade do executor; Compose foi re-renderizado para fixar os inodes das chaves copiadas. A segunda instalação ficou ativa em `/home/bill/.local/share/positronic/docker-candidate/real-93f40474252a`, com backup de rollback em `/home/bill/.local/state/positronic/backups/selection-20261114T202142Z`. `positronic --version` e health autenticado reportam a candidata; `healthy=true`, seis MCPs ativados/prontos e `state.json` permaneceu idêntico durante a instalação. Nanobot/Percival permaneceram ativos com as mesmas imagens e tempos de execução. A reconciliação após restart reduziu os containers `positronic-mcp-*` duplicados de 18 para seis, um por servidor.

  O ensaio PTY com a TUI recém-iniciada pelo launcher passou em 140×40: Enter em `percival-weather-mcp` moveu a sessão para `/home/bill/Projects/percival-weather-mcp`, gravou esse projeto em `activeProjectPath` e o frame atual do Navigator mostrou `OPERATOR OPEN (1)` com `percival-weather-mcp`. `/project-open percival-deep-research` e `/project-close` mudaram apenas a localização da sessão; a seleção global permaneceu Percival e a sessão de controle ficou no HOME. O ensaio também capturou o frame em `/tmp/positronic-selection-installed-2818c8529-final/selected-project-a.frame`. Seis registros de sessão (três sessões de ensaio e três controles) foram criados pelos ensaios operacionais e preservados sem limpeza.

- 2026-11-14 — P8.7 concluída. A candidata Docker foi construída fora do checkout por `positronic-docker-build.py --allow-dirty`, com `sourceCommit=6afaa8fcedc8ab876d75ccd88bd1e40126c1d8ec`, `sourceTree=10216ae4f655e19d559bde371f2cb918b24c2a6fad529ec325bd39e03791ef5f`, versão `0.1.0-dev.6afaa8fcedc8.dirty.10216ae4f655`, imagem `sha256:c97b2ffa6d3ac7c1db973e6db4d665cd9ca229099edb0f3f9e6b0f859ae2f6e8` e `buildRecord=sha256:d061dee31ed7cdb65af06da0c9943be3f4c66660d8f02dd24428f715e4db01ba`. O smoke Docker passou após repetição (20 verificações); a primeira execução apresentou somente flutuação no ensaio de restart. A fixture de deployment MCP foi executada até o ensaio PTY, que terminou com EIO do harness e foi retida como limitação do teste, sem recursos residuais; a rota operacional P8.6 foi usada para a aceitação visual.

  A candidata foi preparada em `/home/bill/.local/share/positronic/docker-candidate/real-c97b2ffa6d3a`, recebeu a cadeia TLS/placement existente com pin e assinatura, e foi promovida após backup `/home/bill/.local/state/positronic/backups/p8.7-20261114T190022Z`. O serviço e o executor ficaram ativos; `positronic --version` e `/global/health` retornam a versão candidata e `healthy=true`; os seis MCPs (`agentmail`, `khan-calendar`, `deep-research`, `notes`, `weather`, `osm`) permanecem ativados/prontos. Nanobot/Percival conservaram IDs/imagens; `state.json` manteve o mesmo SHA-256 antes/depois (`345ef7bdd49514bb01f1d9844d0751a665b29a0743f84f9dce919ca62976aff1`).

  O ensaio instalado `docker-placement-tui.py` passou em 80×24 (frame estreito gravado em `/tmp/positronic-p8.7-installed-80x24`) e 140×40 (frame amplo em `/tmp/positronic-p8.7-installed-140x40`): o Navigator filtrou e selecionou `percival-weather-mcp`, a sessão mudou para o diretório correto, o frame amplo mostrou nome/caminho nos dois indicadores, e a mesma sessão percorreu `percival-deep-research` e global. Uma sessão de controle permaneceu no HOME e as 21 sessões temporárias do ensaio foram removidas. A tela 80×24 não exibe a sidebar por restrição de espaço; isso é registrado como comportamento responsivo, enquanto a prova dos dois indicadores usa 140×40. Os testes TUI dirigidos passaram (42 testes, 11 snapshots, 212 asserções) e `bun typecheck` já havia passado em P8.6. A apresentação instalada foi validada sem alterar containers Nanobot/Percival ou o histórico do operador.

- 2026-11-14 — P8.6 concluída. A regressão em renderer usa slots e layout reais, cliente pelo export operacional e transporte real de attach com TLS, pin e assinatura Ed25519 em servidor isolado; recusa requisição sem assinatura, troca o projeto por teclado no Navigator, retorna à sessão e verifica ambos os indicadores no frame atual. Em `packages/tui`, passaram 200 testes (27 snapshots, 704 asserções) e `bun typecheck`; avisos de descarte do TreeSitter ocorreram sem falha. Expectativas e snapshots obsoletos foram atualizados para os rótulos de escopo e erro atuais. O ensaio operacional `docker-placement-tui.py` agora mantém modelo VT e grava `navigator.frame`, `selected-project-a.frame` e `tui.frame`, em vez de buscar nomes no transcript acumulado; aceita uma release nativa não instalada para testar a fonte sem tocar na implantação. A release temporária `0.1.0-native.6afaa8fcedc8.dirty.9a3044ae7856`, construída com Bun 1.4.2, foi anexada ao servidor Docker TLS real pelo serviço `tui`: Navigator mostrou 15 projetos, filtrou e selecionou `percival-weather-mcp` por teclado, e o frame atual mostrou o nome/caminho nos dois indicadores; a mesma sessão percorreu Deep Research e global, enquanto uma segunda sessão e `state.json` permaneceram intactos. A imagem/release instalada não foi substituída. Catálogo regenerado, `verify` e `check:arch` passaram.

- 2026-11-14 — P8.5 concluída no checkout. A entrada e o atalho do Navigator pertencem ao núcleo e preservam sessão e rota de origem; o plugin não os registra concorrentemente. O Navigator lê a seleção por capacidade interna, acompanha revisões confirmadas do controlador, alinha o cursor inicial e distingue seleção da sessão/destino da Home do estado global do operador. Cursor e filtro inspecionam sem mutação; Enter aplica o projeto, `c` confirma o fechamento do efetivo, e erros de leitura/transição permanecem visíveis e recuperáveis. Fechamento com resultado incerto retém revisão para retry idempotente; leituras e dados de detalhe obsoletos não substituem o item corrente. Na Home a escolha altera somente o destino local. Em `packages/tui`, 58 testes passaram (12 snapshots), incluindo renderer para seleção, inspeção, conflito/retry, fechamento e retorno em Chat e Home; `bun typecheck` passou. Catálogo regenerado e arquitetura verificada. A regressão de composição TLS/renderização completa e a qualificação operacional permanecem em P8.6/P8.7; nenhuma release foi instalada.

- 2026-11-14 — P8.4 concluída no checkout. O registry preserva ausência de erro e valida o payload antes da apresentação; lista vazia, cápsula inválida, ausência de resultados, falha e retry são distintos. Falhas dos detalhes não descartam a lista. O filtro recebe foco, setas acompanham a ordem visual e a lista rola até o projeto selecionado; comandos são registrados uma vez por ação, preservando `r` e `shift+r`, e o estado de erro aceita retry e saída. No renderer, uma fixture de 15 projetos cobre rolagem, filtro e teclado, além de erro 503/retry, payload inválido e cápsula inválida; 70 testes direcionados passaram (254 asserções, 3 snapshots), assim como `bun typecheck`. Uma suíte ampliada teve 145 testes aprovados e duas falhas preexistentes em expectativas não alteradas: `projects-detail.test.tsx` espera texto antigo de erro Journal e `projects-route.test.ts` espera registro da rota no plugin. A integração da entrada e retorno pertence a P8.5; não se afirma aprovação dessa suíte ampliada. Catálogo regenerado e arquitetura verificada. Nenhuma release foi instalada.

- 2026-11-14 — P8.3 concluída no checkout. O controlador e os slots são registrados pelo núcleo com a capacidade de placement injetada, sem entregar o transporte assinado à API de plugins. Transições confirmadas notificam o controlador; eventos de placement invalidam a sessão correspondente, reconexão descarta a confirmação anterior, e poll continua limitado a 15 s. Mudança de escopo descarta a seleção anterior, cancela consultas obsoletas e protege a requisição corrente contra `finally` antigo; revisões inferiores não substituem confirmação. O nome vem do registry por projectKey, mantendo o diretório confirmado; falha de metadados é indicada separadamente. Home usa somente o destino local e seus metadados, sem recuperar a seleção global do operador. Testes direcionados cobrem a composição Home → Chat com request comum recusado, os dois slots, sessão independente, revisão antiga e falha de metadados; tipo e arquitetura foram verificados. A lista e teclado do Navigator permanecem pendentes de P8.4, e esta etapa não instala release.

- 2026-11-14 — P8.2 concluída. `src/placement.ts` concentra a implementação usada pelo export público, `attach.ts` e `PlacementProvider`; o caminho anterior é reexport de compatibilidade. Cada cliente mantém operações pendentes por sessão: transporte perdido, resposta 5xx ou corpo de resposta ilegível consultam o recibo e preservam request ID, payload e revisão quando o resultado permanece incerto; retry equivalente conserva o pedido, e operação conflitante é recusada também enquanto outra está em andamento. Consulta de recibo confirmada libera a sessão; clientes e sessões independentes não compartilham pendências. `select` repete a revisão original mesmo se o estado no servidor mudou. A capacidade assinada permanece restrita ao cliente injetado no attach; não houve alteração da autoridade HTTP nem da API de plugins. Em `packages/tui`, os testes de placement pelo export público e parser passaram (11 testes, 48 asserções), assim como `bun typecheck`. Catálogo e arquitetura foram verificados após regeneração. As regressões de apresentação e Navigator registradas em P8.1 permanecem para P8.3–P8.6; esta etapa não instala release.

- 2026-11-14 — P5 concluída. A matriz integrada foi exercitada com fixtures isoladas e serviços reais, sem resposta de LLM para afirmar seleção: `packages/positronic-projects` `bun test test/selection.test.ts` (17 testes, 52 asserções); `packages/core` `bun test test/session-projector.test.ts test/project.test.ts test/project-directories.test.ts` (24 testes, 64 asserções), incluindo projeção/replay, recibos, retry, revert e Git/worktree; `packages/opencode` `bun test test/session-placement-journal.test.ts test/system-context/positronic-project.test.ts test/server/httpapi-positronic-projects-clone.test.ts test/server/httpapi-project-slash.test.ts` (12 testes, 105 asserções), incluindo contexto V2/legado, duas sessões, global explícito, Journal e HTTP autenticado; `packages/tui` suíte integrada de parser/Navigator/indicador/placement (41 testes, 117 asserções, 2 snapshots). Todos passaram. `bun typecheck` passou em `packages/tui`, `packages/opencode`, `packages/core` e `packages/positronic-projects`. Após a superfície HttpApi, `bun run generate` passou em `packages/client` sem delta; `./packages/sdk/js/script/build.ts` regenerou `packages/sdk/js/src/v2/gen/{sdk.gen.ts,types.gen.ts}` com as rotas/eventos atuais; `bun run check:generated` em `packages/client` e `bun typecheck` em `packages/sdk/js` também passaram. `bun run docs:capabilities:check`, `python3 positronic/scripts/positronic-fork.py catalog` (27 patches, 1.403 caminhos, 7.353 fontes gerenciadas) e `verify` passaram. A documentação foi atualizada em `scripts/generate-capabilities-docs.ts`, `positronic/docs/capabilities/project.md`, `positronic/docs/guides/slash-commands.md` e `packages/tui/src/feature-plugins/positronic/projects/README.md`; o SDK e os patches auditados foram regenerados. Limitação preservada: esta etapa não instala nem qualifica a release, não testa interação manual numa TUI já instalada e não substitui os gates operacionais de P6; cenários não executados não são declarados como aceitos.

- 2026-11-14 — P4 concluída. O cliente TUI agora lê `GET /sessions/:sessionID/project` para slots de Chat e descarta resposta cuja sessão tenha mudado durante a leitura; Home continua explicitando o destino da próxima criação. `/project-open` conserva o input até `open` e a transição revisionada confirmarem, enquanto em Home mantém o destino com `projectKey` até a sessão recém-criada receber o vínculo antes do primeiro prompt. `/project-close` faz a seleção explícita `global` da conversa (ou limpa somente o destino pendente da Home), de modo que a seleção do operador não reabre a sessão. O Navigator abre o registro e então transiciona a sessão trazida pela rota, exibindo erro recuperável se a troca falhar; linhas sem capsule continuam fora do modelo selecionável existente. O transporte gera request ID, envia a revisão lida e, em resposta 5xx perdida, consulta o recibo antes de declarar falha. Busy/conflito, autenticação, indisponibilidade e persistência são apresentados sem limpar o input. Executados em `packages/tui`: `bun typecheck` e `bun test test/feature-plugins/positronic/session-project.test.ts test/component/prompt/commands.test.ts test/feature-plugins/positronic/project-indicator-store.test.ts test/feature-plugins/positronic/project-indicator-wireframes.test.tsx` (45 testes, 185 asserções); todos passaram.

- 2026-11-14 — P3 concluída. A rota de transição agora emite, depois do commit confirmado, um recibo `JournalEntry:SessionPlacement` inteiramente derivado pelo servidor. O principal é uma delegação runtime limitada à sessão, request ID, revisão e target já confirmados; o bundle aceita essa delegação somente para esse tipo canônico, portanto nem HTTP nem modelo podem escolher conteúdo, target, principal ou ampliar a operação. A emissão exige os grants atuais `journal_read`, `journal_provenance` e `journal_append`; sem eles retorna `not-configured`, e falha de storage/pause/autorização posterior retorna `journal-failure-after-open`, preservando o recibo e placement confirmados. Reconsultar o recibo repete a mesma operação Journal idempotente. A resposta HTTP passou a declarar os três estados. A suíte `location-tools-managed.test.ts` valida com manager/stdio reais que um MCP `local` materializa somente na Location configurada (a outra não recebe ferramenta), enquanto escopo global permanece global e revogação de identidade/configuração é reavaliada antes do envio. O teste novo `session-placement-journal.test.ts` valida a nota canônica única por request/retry e a ausência de escrita sem grant. O cenário P3 existente confirma `global` explícito e sessões legadas sob precedência compatível. Executados em `packages/opencode`: `bun test test/session-placement-journal.test.ts test/system-context/positronic-project.test.ts test/mcp/location-tools-managed.test.ts` (16 testes, 116 asserções) e `bun typecheck`; em `packages/positronic-journal`, `bun typecheck`; em `packages/client`, `bun run generate`; `positronic-fork.py catalog` (27 patches, 1.400 caminhos, 7.351 fontes gerenciadas) e `verify` passaram.
- 2026-11-14 — P3 parcialmente concluída. `PositronicProjectContext.withSession` agora lê a colocação durável quando presente e só aceita a capsule cuja identidade e `ProjectV2` coincidem com vínculo, localização e worktree confirmados; capsule ausente, identidade divergente e `global` explícito usam contexto global e nunca recaem na seleção persistida do operador. O registry passou a aceitar uma raiz de capsule já validada para essa seleção transitória, eliminando o fallback por env/state. O contexto V2 usa a localização efetiva também para runtime e recall; o caminho legado consulta a mesma colocação quando ela existe e preserva a resolução anterior para sessões legadas. Journal e memória consultam a seleção explícita antes de inferir diretório, portanto uma sessão fechada em `global` não readquire projeto por cwd e uma seleção não concede grants novos. Shell, filesystem, skills, permissões, configuração, MCP local e runtime V2 permanecem Location-scoped pelo `SessionExecution`/`LocationServiceMap`, que já obtém a localização persistida no início de cada drain; os tools de runtime continuam usando `session.location.directory` e os grants host-side não foram alterados. A nova regressão em `positronic-project.test.ts` força um diretório de chamador antigo, confirma capsule/Journal do projeto vinculado e, após fechamento global, confirma ausência de fallback para `OPENCODE_PROJECT`. Executados em `packages/opencode`: `bun test test/system-context/positronic-project.test.ts` (5 testes, 50 asserções), `bun test test/journal-context.test.ts test/memory-recall.test.ts test/memory-tools-v2.test.ts test/runtime-tools-v2.test.ts` (8 testes, 68 asserções) e `bun typecheck`; em `packages/positronic-projects`, `bun typecheck`; todos passaram. A emissão automática de Journal após a troca permanece pendente: o contrato atual deliberadamente permite `noteAppend` somente ao agente com autorização própria, não ao operador que chama a rota de transição. Não foi criado um bypass ou uma escrita privilegiada; P3 precisa de um contrato explícito, caso a escrita automática seja desejada. A validação dedicada de lifecycle/grants de MCP local também permanece pendente antes de marcar P3 completa.
- 2026-11-14 — P2 concluída. `SessionEvent.PlacementChanged` é um evento durável aditivo, projetado na mesma transação para `session.project_id`, localização, subpath, seleção explícita, revisão e recibo por `(sessionID, requestID)`; a migração é aditiva e sessões antigas continuam sem vínculo explícito. `SessionV2.transitionPlacement` recebe somente um destino já validado, serializa com `SessionPlacementGuard` compartilhado por admissão e drain, recusa inbox pendente ou execução ativa, aplica revisão esperada e retorna o recibo original para retry equivalente; ID reutilizado com seleção distinta conflita. A projeção limpa o epoch de contexto e qualquer revert pendente; stage/clear de revert após uma transição são recusados para não restaurar arquivos de outra localização. O servidor resolve `keyOrName` pela capsule via `Projects.owner`, então por `ProjectV2`, e publica GET/POST/GET-receipt em `/experimental/positronic/sessions/:sessionID/project`, todos para operador local autenticado; a leitura revalida capsule e informa `unavailable` sem apagar ou substituir o vínculo. A próxima execução relê `SessionStore` dentro da exclusão e aplica `LocationServiceMap` à localização persistida, sem reuso de serviços anteriores. O Journal permanece explicitamente `not-requested` nesta etapa; sua emissão autorizada pertence a P3. Executados: em `packages/core`, `bun test test/session-projector.test.ts test/session-run-coordinator.test.ts` (27 testes, 51 asserções) e `bun typecheck`; em `packages/opencode`, `bun test test/system-context/positronic-project.test.ts` (4 testes, 41 asserções) e `bun typecheck`; `bun run generate` em `packages/client`; `positronic-fork.py catalog` e `verify` (27 patches) passaram. P3 permanece responsável por fazer capsule, Journal, ferramentas, permissões, memória e runtime consumirem o vínculo já confirmado.
- 2026-11-14 — P1 concluída como contrato, sem publicar rota ou alterar storage antes da implementação P2. ADR 0007 §6 recebeu R2: vínculo durável por sessão é a única seleção efetiva, fechamento persiste `global` explícito e indisponibilidade preserva o vínculo sem fallback; confinamento e worktree continuam dependentes da prova `ProjectV2`. ADR 0049 agora separa indicador efetivo do Chat e destino da Home, mantendo layout e branding. ADR 0033 declarou `SessionPlacement.transition`, evento/projeções/recibo, exclusão e fronteiras de revert/fork, além de fixar as famílias auditadas `session-context` e `http-sdk`; como só documentos foram alterados, não há fonte incorporada para regenerar no catálogo nesta etapa. ADR 0038 declarou GET/POST por `sessionID`, consulta de recibo, payload/revisão/idempotência, `PlacementResult`, sucesso parcial de Journal, autenticação LocalOperator e todos os códigos/HTTP status. P2 implementará schemas, endpoints e handlers conjuntamente, regenerará cliente se a superfície publicada o exigir e então regenerará/verificará o catálogo.
- 2026-11-14 — P0 concluída como desenho técnico. A leitura do fluxo V2 confirmou que `SessionEvent.Moved` (`packages/schema/src/session-event.ts`) carrega somente `location` e `subdirectory`, e seu projector (`packages/core/src/session/projector.ts`) atualiza somente `directory`, `path`, `workspace_id` e tempo: não atualiza `project_id`, não registra vínculo, revisão ou recibo. `EventV2` e seus projectors fornecem publicação/projeção transacional e replay por agregado; a transição deve, portanto, ser um novo evento durável e um projector aditivo, conforme §5. `SessionAdmission` é uma barreira de implantação permissiva, enquanto `SessionRunCoordinator` somente serializa drains; nenhum dos dois é exclusão conjunta entre admissão, início de drain e mudança. O `SessionPlacementGuard` proposto em §5 é obrigatório para P2. Foram mapeados os consumidores em `SessionStore`, `session/execution/local.ts`, `session/runner`, `LocationServiceMap`, history/context epoch, `project-context.ts`, Journal, memory/runtime e TUI. O fork legado (`packages/opencode/src/session/session.ts`) cria o filho na localização do contexto atual e copia metadata, portanto não pode herdar seleção de projeto sem validação explícita. O revert legado (`packages/opencode/src/session/revert.ts`) restaura snapshot do diretório atual e não conhece uma fronteira de transição; P2 deve bloquear `stage` com arquivos e impedir `clear`/restauração através da última transição. Executados como baseline: em `packages/core`, `bun test test/session-projector.test.ts test/effect/keyed-mutex.test.ts` — 12 testes, 27 asserções; em `packages/opencode`, `bun test test/session/session.test.ts test/session/revert-compact.test.ts test/system-context/positronic-project.test.ts` — 20 testes, 120 asserções. Todos passaram. Esses testes demonstram projeção, serialização por chave, fork/metadata, revert e isolamento atual de contexto; não alegam cobrir A → B, que só existirá depois da implementação de P2.
- 2026-11-13 — Investigação de P0 ampliada: documentados transação e replay de eventos, guard por sessão, vínculo/recibo/revisão, rotas propostas, consumidores, fork e proteção de revert. Em `packages/core`, `bun test test/session-projector.test.ts test/effect/keyed-mutex.test.ts`: 12 passaram, 27 asserções. Em `packages/opencode`, `bun test test/session/session.test.ts test/session/revert-compact.test.ts`: 16 passaram, 79 asserções. Esses testes estabelecem o baseline atual; não exercitam fork ou revert após troca entre projetos, pois a transição ainda não foi implementada. A P0 permanece aberta quanto à exigência de testar esse tratamento e à validação do desenho na implementação.
- 2026-11-13 — P0 iniciada. Executada em `packages/opencode` a suíte `bun test test/system-context/positronic-project.test.ts`: 4 testes passaram, 41 asserções. A fixture cria HOME temporário, duas capsules, sessão global e sessões de projeto, Git e worktree reais; mantém `alpha` aberto no estado do operador e verifica que o contexto da sessão global contém `positronic_active_project=none`, enquanto a sessão no worktree recebe a capsule `beta` e seu target de Journal. Nenhum conteúdo operacional foi usado. Os serviços de sessão e resolução são reais; execução de modelo e acesso ao Journal são substituídos na fixture. A reprodução cobre a divergência de seleção e contexto, mas não fecha toda a P0.
- Inspeção inicial: o projector de `SessionEvent.Moved` atualiza diretório, subdiretório e workspace, mas não `project_id`; o coordenador atual serializa drains por sessão e expõe um snapshot `active`, não uma exclusão compartilhada com admissão e transição. Portanto consultar `active` antes de escrever não estabelece a atomicidade exigida. Permanecem por investigar transação/replay, consumidores, revert/fork e desenho completo de vínculo, recibo e exclusão; nenhum item restante foi considerado concluído.
- 2026-11-13 — Plano criado por solicitação de Bill após investigação estática e leitura de estado. Identificados conflito de apresentação da ADR 0049 e limite de movimentação entre projetos do core. Nenhum código de aplicação, estado operacional, container ou release foi alterado nesta elaboração. P0–P6 pendentes.
