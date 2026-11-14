# Seleção explícita de projeto por sessão

**Status:** P0–P3 concluídas; integração de interface e implantação pendentes.
**Data:** 2026-11-13, America/Sao_Paulo.  
**Origem:** Bill relatou abertura bem-sucedida por `/project-open percival-deep-research`, indicador mostrando o projeto e resposta do agente informando ausência de projeto ativo.  
**Predecessor:** [plano da Issue 0036](POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md).  
**Contratos relacionados:** ADRs [0007 §6](../decisions/0007-projects-registry.md), [0049](../decisions/0049-tui-project-indicator.md), [0043](../decisions/0043-core-boundary.md) e [0055](../decisions/0055-trusted-host-docker-access.md).

## 1. Objetivo e autorização

Fazer a seleção explícita de projeto na conversa produzir uma única realidade verificável: projeto apresentado na TUI, capsule entregue ao modelo e localização utilizada pelas ferramentas devem corresponder à sessão selecionada.

Bill solicitou este plano após concordar com a proposta de vincular o projeto à sessão, dar prioridade à seleção explícita e preservar conversas paralelas. Este documento registra o trabalho proposto; sua criação não executa migração, implementação, build, instalação, reinício ou alteração de sessões operacionais. A execução posterior deve seguir a autorização de Bill para o escopo solicitado, sem aprovação adicional por etapa técnica rotineira.

Este plano será o registro técnico principal dessa melhoria. A Issue 0036 mantém o histórico da correção de comandos e runtime. Não criar relatórios paralelos nem presumir um número de issue ainda não reservado.

## 2. Diagnóstico e evidências disponíveis

As capturas `screenshot-2026-11-13_23-39-{06,12,24}-foot.png`, em `/home/bill/Pictures/Screenshots`, mostram o indicador “Percival Deep Research”, o caminho `.positronic` no rodapé da conversa e a resposta “nenhum projeto está ativo nesta sessão”. A leitura de `$POSITRONIC_HOME/state.json` confirmou `activeProjectPath=/home/bill/Projects/percival-deep-research`.

O caminho de código explica a divergência:

| Componente | Comportamento atual | Consequência |
| --- | --- | --- |
| TUI, `component/prompt/index.tsx` | Intercepta `/project-open` e chama `POST /experimental/positronic/projects/:keyOrName/open` sem vínculo à sessão | Abre a seleção do operador, sem mudar a conversa |
| Handler de Projects e `RegistryImpl.open()` | Atualizam seleção do processo e persistem `state.json` | O sucesso não prova seleção efetiva da sessão |
| Indicador, `project-indicator/store.ts` | Consulta `/projects/opened` | Exibe a seleção do operador, conforme ADR 0049 |
| `RegistryImpl.sessionSelection()` | Sessão no HOME Positronic ou escopo global explícito seleciona nenhum projeto antes dos fallbacks | A seleção persistida não alcança essa sessão |
| `system-context/positronic.ts` | Resolve a seleção a cada turno a partir do diretório da sessão | O contexto pode conter `positronic_active_project=none` |
| `GlobalAgent.context()` | Usa a seleção efetiva para capsule e target de Journal | Instruções e Journal do projeto não são selecionados |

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

- [ ] Quando a instalação estiver no escopo autorizado, identificar deployment vigente e coletar versão/digest, health, sessões ativas e conectividade MCP antes do corte; não presumir que o checkout é o executável em uso.
- [ ] Usar fluxo Docker vigente para a implantação Docker. Se a instalação for nativa, seguir as instruções de release com Bun fixado no AGENTS, preservando settings e ownership de HOME.
- [ ] Qualificar candidata em fixture, revisar identidade da imagem/release e preservar versão anterior e backup consistente. Revisar compatibilidade de storage/eventos para rollback antes da promoção.
- [ ] Implantar sem interromper sessões em trabalho; reiniciar servidor e TUI pelo procedimento vigente dentro do escopo autorizado. Preservar HOME, projetos, configurações, Journal opt-in e recursos Percival/Nanobot.
- [ ] Abrir TUI recém-iniciada e testar global → projeto, A → B, fechamento e duas sessões independentes. Verificar caminho relativo seguro e contexto efetivo, além da resposta textual do agente.
- [ ] Confirmar versão, health e MCPs contra o baseline. Registrar evidência sanitizada e atualizar somente o status correspondente no plano 0036.

**Saída:** versão instalada contém o delta e passa os cenários reais. Build aprovado sem instalação não encerra P6.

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

- [ ] `/project-open X` vincula X à conversa existente, com localização e contexto coerentes, preservando sessionID e histórico.
- [ ] Chat mostra seleção efetiva por sessão; Home mostra o destino da próxima sessão; consulta do operador mantém semântica própria.
- [ ] Seleção persiste no restart e não interfere em outra sessão.
- [ ] Abertura, troca, fechamento e indisponibilidade têm estados explícitos e recuperáveis.
- [ ] Admissão, execução e troca não apresentam corrida que execute trabalho aceito no projeto errado.
- [ ] Ferramentas, permissões, memória, Journal e runtime respeitam a seleção e a localização confirmadas.
- [ ] Testes relevantes, tipos, geração e catálogo passam; ADRs/capabilities refletem o contrato entregue.
- [ ] A qualificação operacional, quando autorizada, identifica a release instalada e verifica TUI nova, health e MCPs.

## 9. Registro de execução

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
