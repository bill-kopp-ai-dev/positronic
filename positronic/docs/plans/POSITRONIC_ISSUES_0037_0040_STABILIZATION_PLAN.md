# Plano 1 — Estabilização funcional das issues 0037 a 0040

> **Revisão 2026-11-17 — [ADR 0057](../decisions/0057-native-agent-runtime.md):** Executar E0–E5 sobre código compartilhado e fixtures; para E6/E7 construir release nativa identificada com o build suportado, qualificar launcher/serviço/TUI e integração MCP, preservando HOME e sessões. Gates de imagem, Compose e controller OCI abaixo são históricos; implantação e restart exigem autorização operacional própria. Não presumir resolvido o OOM.


| Campo | Valor |
| --- | --- |
| Data | 2026-11-17 |
| Status | Planejado. Implementação e qualificação funcional pendentes. |
| Owner e único decisor | Bill Kopp |
| Decisão de Bill em 17/11 | Separar e commitar os planos. Entregar e qualificar as correções funcionais antes de iniciar a execução do plano de memória. |
| Checkout analisado | `b6946487a5fcb39e6b639d215a95099ef100b9e9`, com alterações documentais locais preexistentes preservadas |
| Plano seguinte | [Plano 2 — Diagnóstico e correção de memória da issue 0037](./POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) |

## Execução vigente para o alvo nativo

- [ ] Reproduzir em fixtures as issues 0038–0040 e a falha do launcher 0037; corrigir identidade de sessão, placement e histórico/títulos conforme contratos das issues.
- [ ] Testar isolamento e concorrência de sessões, apresentação da TUI, erros e preservação de dados; registrar testes proporcionais.
- [ ] Qualificar build nativa e seu serviço/TUI e MCPs quando houver autorização operacional; registrar resultados por issue e seguir para diagnóstico de memória.

As seções anteriores ao redirecionamento arquitetural, inclusive checklists de implantação OCI, são mantidas abaixo como evidência histórica; somente requisitos compartilhados compatíveis com as etapas acima permanecem aplicáveis.

## 1. Objetivo, fontes e limites da análise

Corrigir a reutilização de sessão após /new, a ambiguidade de projeto,
a leitura incompleta do histórico V2 e os títulos padrão. Na issue 0037,
entregar o diagnóstico do launcher e a recuperação segura quando o servidor
fica indisponível. A origem do crescimento de memória, seu perfil e sua
correção pertencem ao Plano 2. O aceite funcional pode avançar enquanto a
investigação de memória permanece aberta.

Fontes analisadas:

- [0037 — OOM e launcher](../issues/0037-server-oom-leaves-launcher-connection-refused.md).
- [0038 — Navigator e Home](../issues/0038-projects-navigator-operator-open-misleading-on-fresh-home.md).
- [0039 — histórico e títulos V2](../issues/0039-session-list-v2-history-and-titles.md).
- [0040 — `/new` reutiliza sessão](../issues/0040-new-session-reuses-previous-home-session.md).
- [Docker first](./closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md), especialmente conclusões Q1–Q6 e os limites da observação Q5.
- [Reconexão e recuperação OOM](./deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md), especialmente P1/P2, consolidação P6 e investigação causal final.
- [Seleção por sessão](./closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md), especialmente P4/P7/P8 e a decisão posterior sobre Enter no registro de execução.
- [ADR 0049](../decisions/0049-tui-project-indicator.md), com sua revisão por sessão; instruções da raiz e de `positronic/AGENTS.md`.

O diagnóstico funcional abaixo vem da revisão estática e das evidências
descritas nas issues. A observação operacional posterior de 17/11, com série,
kernel, SQLite e capturas, está preservada no Plano 2. Equivalência dos fluxos
funcionais com a release capturada permanece uma verificação explícita.

## 2. Diagnóstico conjunto

### 2.1. Causas e grau de certeza

| Problema | Causa sustentada pela evidência | Limite da conclusão |
| --- | --- | --- |
| 0037: indisponibilidade persistente | O container inspecionado tinha restart `no` e zero reinícios; o reconciliador permaneceu vivo | Origem da configuração efetiva e integração com supervisão host ainda precisam ser rastreadas |
| 0037: traceback ao lançar | `positronic-docker-launch.py` consulta `/global/health` com `urlopen`, e seu entrypoint chama `main()` sem tratamento dessas falhas | Defeito confirmado no checkout; conferir cópia instalada e cadeia de delegação |
| 0038: projeto aparentemente aberto sem destino | Registry global persistido e destino local da Home têm vidas diferentes; lista/detalhe enfatizam `summary.open` com `OPERATOR OPEN`, `operator open/opened` | Explica a apresentação; o valor persistido exato que produziu as telas não foi confirmado nesta tarefa |
| 0039: histórico V2 invisível | A rota paginada da TUI usa `MessageV2.page`, que lê `message/part`; eventos V2 são projetados em `session_message`, lido por `SessionV2.messages` | Defeito de integração confirmado no checkout; a issue comprova registros V2 para uma sessão, não para todas |
| 0039: falha confundida com vazio | `sync.tsx` aceita `messages.data ?? []` e adiciona a sessão a `fullSyncedSessions`; a consulta de mensagens não usa `throwOnError` | Uma resposta SDK com erro pode ser consolidada como sincronização vazia; testar o comportamento HTTP/SDK real |
| 0039: títulos com timestamp | Core V2 cria título padrão; a geração descritiva está no loop legado; o runner V2 lista títulos entre trabalhos pendentes | Lacuna confirmada; não estabelece a origem de cada título operacional |
| 0040: novo prompt volta a A | Provider da Home mantém `sessionID` acima das rotas; `/new` só navega; submit reutiliza esse ID; `clear()` só limpa destino | Encadeamento confirmado no checkout; persistência e execução exatas da release capturada ainda não foram reproduzidas |

Arquivos principais que sustentam o diagnóstico:

- [Estado da Home](../../../packages/tui/src/routes/home/session-destination.tsx), [comando `/new` e montagem do provider](../../../packages/tui/src/app.tsx) e [envio do prompt](../../../packages/tui/src/component/prompt/index.tsx).
- [Hidratação da TUI](../../../packages/tui/src/context/sync.tsx), [handlers HTTP](../../../packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts), [leitor legado](../../../packages/opencode/src/session/message-v2.ts) e [fachada Session legada](../../../packages/opencode/src/session/session.ts).
- [Leitura/criação V2](../../../packages/core/src/session.ts), [projector](../../../packages/core/src/session/projector.ts), [schema de mensagens](../../../packages/schema/src/session-message.ts) e [runner V2](../../../packages/core/src/session/runner/llm.ts).
- [Título legado](../../../packages/opencode/src/session/prompt.ts), [registry](../../../packages/positronic-projects/src/registry.ts), [lista](../../../packages/tui/src/feature-plugins/positronic/projects/browse.tsx) e [detalhe do Navigator](../../../packages/tui/src/feature-plugins/positronic/projects/detail.tsx).
- [Launcher Docker](../../scripts/positronic-docker-launch.py), [renderer/execução](../../scripts/positronic-docker-access.py) e [Compose de referência](../../compose/core.compose.yml).

**Achado adicional sobre 0039:** retirar `limit: 100` não resolve o desenho.
No handler atual, a consulta sem limite chama a fachada `Session.messages`,
que também percorre `MessageV2.page` nas tabelas legadas. Além disso, carregar
todo o histórico seria uma regressão potencial de memória. É necessário ligar
as projeções V2 ao contrato de leitura e apresentação, mantendo paginação.
O GET de mensagem individual também usa `MessageV2.get`; deve entrar no
levantamento de consumidores, não apenas o GET da coleção.

### 2.2. Relações entre as issues

0038 e 0040 compartilham a fronteira **Home → criação → sessão**: destino de
projeto e identidade de conversa foram mantidos no mesmo provider, mas exigem
vidas diferentes. O destino pode ser conservado para a próxima conversa;
o ID de uma conversa concluída não pode ser tratado como criação pendente.
Com 0040, o primeiro envio também pode tentar placement sobre a sessão antiga.
O guard do servidor continua necessário, mas não corrige a intenção errada
enviada pela interface.

0039 cruza outra fronteira da mesma refatoração: a lista compartilha metadata
de sessão, mas a leitura de mensagens e a geração de título ainda seguem
caminhos legados. Receber eventos enquanto o Chat está aberto e reconstruir
o Chat após reabertura são operações diferentes. O reaparecimento de mensagens
no caso 0040 não demonstra que 0039 esteja resolvida.

A recuperação da disponibilidade tem uma fronteira própria. O launcher pode
diagnosticar um servidor indisponível e a supervisão pode preservar trabalho
incerto independentemente da causa da queda. O Plano 2 usa a versão funcional
qualificada como baseline para medir memória.

### 2.3. O que os planos anteriores provam e o que ficou descoberto

1. Q1–Q6 fecharam o escopo Docker first local. A investigação de memória ficou
   explicitamente residual; a ocorrência de 17/11 é posterior à correção de
   reconexão e exige investigação própria. Não reabrir todos os testes de
   Docker/MCP inalterados, nem usar o fechamento local como prova de estabilidade.
2. O plano de recuperação contém cabeçalho/itens históricos abertos e uma
   consolidação posterior que fecha P6 localmente com limites. Usar a conclusão
   final: causa interna do OOM desconhecida. Atualizar referências ao novo ciclo
   durante execução, preservando datas e evidências anteriores.
3. P7/P8 demonstraram transições, contexto e apresentação em seus cenários.
   Não estabeleceram a identidade de uma nova intenção após vários ciclos de
   `/new`, nem a reabertura de histórico produzido exclusivamente por V2.
4. A decisão de Bill de 14/11, no §9 do plano de seleção, determina que Enter no
   Navigator **também abre o projeto global do operador**. Ela supera os itens
   anteriores que exigiam ausência de escrita global para essa ação. Preservar
   ordem, resultado parcial e isolamento das outras sessões; não apagar
   `activeProjectPath` nem remover essa função para corrigir 0038.
5. O teste `prompt-submit-race.test.ts` replica uma implementação de submit;
   não monta o componente efetivo. `server/session-messages.test.ts` preenche
   mensagens via serviço legado. Esses testes continuam úteis nos seus limites,
   mas não demonstram os fluxos problemáticos com armazenamento V2 real.

## 3. Contratos propostos para a correção

- **Nova intenção:** cada `/new` ou `/clear` inicia uma identidade de criação
  independente. Home pode continuar exibindo o destino escolhido; só pode
  guardar sessão provisória pertencente à intenção corrente e ainda não entregue.
- **Retry:** conservar IDs de sessão, prompt e placement da mesma operação
  incerta; uma nova intenção não reutiliza os IDs da anterior. Não transformar
  timeout em criação duplicada ou replay de prompt já admitido.
- **Projeto:** Home mostra destino da próxima criação; Chat mostra placement
  durável da sessão; registry global mostra seleção persistida do operador.
  Persistência global não significa sessão ou destino atuais. Inspecionar não
  seleciona. Enter conserva seu efeito global autorizado.
- **Histórico:** eventos/projeções duráveis são a fonte; adapter de apresentação
  não cria uma segunda cópia autoritativa. Mesmos IDs e conteúdo devem ser
  recuperáveis antes/depois de restart e pelo fluxo paginado.
- **Erros:** vazio confirmado, carregamento, indisponibilidade, erro de decode e
  falta de permissão são distinguíveis e recuperáveis; erro não marca sync completo.
- **Execução:** admissão durável separada de drain; `SessionExecution` global
  por Session ID; serviços/runner por Location; um `llm.stream(request)` por
  turno do provider. Sem ponte pelo loop legado nem retomada automática pós-crash.
- **Disponibilidade:** supervisão de processo e recuperação de trabalho são
  contratos diferentes. Reiniciar servidor não autoriza reexecutar input,
  provider ou tool de resultado incerto.

## 4. Sequência de execução

Todos os itens abaixo estão pendentes. Uma autorização futura de execução vale
para seu escopo inteiro; não há segundo aprovador ou aceite por etapa. Instalação
e operações externas precisam estar incluídas nessa autorização. Trabalho
independente no checkout continua se acesso ao host estiver indisponível.

Ordem: E0 → E1 → E2/E3 → E4 → E5 → E6 → E7.
O diagnóstico do launcher e a recuperação (E5) podem avançar em paralelo às
correções de sessão. A qualificação funcional encerra o Plano 1 e fornece a
candidata de referência para o Plano 2.

### E0 — Fixar baseline, identidades e regressões

- [ ] Registrar revisão da fonte, delta local, versões dos scripts, catálogo e
  disponibilidade dos commits das releases. Preservar os dados locais do operador.
- [ ] Com acesso de leitura necessário, correlacionar launcher → script instalado
  → unit/drop-ins → Compose efetivo com profiles → Engine ID → CID/image ID →
  versão servida/build record. Se parado, registrar última versão como histórica.
- [ ] Usar como referência histórica Q4: versão `0.1.0-dev.bd0fc500bba6`, imagem
  `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`,
  Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`. Diretório
  `real-93f40474252a` não prova a imagem atual; não inferir pelo nome.
- [ ] Preservar evidência de 15/11 e 17/11 por ocorrência: horários, kernel,
  limites, eventos Docker, estado de execução, inputs e efeitos incertos. Leitura
  de SQLite deve ser consistente, somente leitura, respeitando WAL; coletar
  contagens/IDs em vez de conteúdos. Ausência de API viva não prova ausência de trabalho.
- [ ] Criar fixtures HOME/DB/Engine isoladas e identificadas. Fixar casos vermelhos
  da matriz §5, usando runner/projector reais e provider determinístico local.

**Saída:** baseline sanitizado, equivalência de fonte conhecida ou limitada
explicitamente, e reproduções que falham nas fronteiras reais. Sem restart
operacional para obter a reprodução.

### E1 — Corrigir identidade de criação e `/new` (0040; prioridade de integridade)

- [ ] Substituir o ID solto da Home por estado de criação associado a uma intenção
  explícita: pronta → criando → criada/placement pendente → admitindo → entregue;
  representar erro/resultado incerto sem perder a identidade correspondente.
- [ ] Centralizar a ação de nova conversa usada por `/new`, `/clear` e demais
  entradas equivalentes. Iniciar intenção nova, conservar destino escolhido e
  preferências de modelo/agente; não herdar ID, mensagens ou contexto de A.
- [ ] Ao confirmar admissão/navegação, retirar o ID provisório da Home corrente.
  Não simplesmente apagar o signal em qualquer troca de rota: isso perderia
  reconciliação de criação/placement em andamento.
- [ ] Capturar intenção, destino, payload e IDs antes de awaits; callbacks e o
  timer de navegação não podem publicar resultados sobre uma intenção posterior.
  Serializar submit efetivo; tratar `/new` e saída da rota durante operação.
- [ ] Verificar o contrato real de `session.create` para retry com identidade
  estável. Se não existir, especificar o menor delta de API necessário, com
  conflito de payload, em vez de prometer idempotência apenas no cliente.
  Prompt e placement mantêm suas próprias identidades e recibos.
- [ ] Reconciliar respostas perdidas antes de reenvio; uma admissão confirmada
  não é reenviada. Operação antiga pode concluir em sua sessão original, mas
  não pode receber o texto novo ou navegar a nova Home para a sessão antiga.

**Arquivos:** provider da Home, `app.tsx`, prompt, cliente de placement e testes
TUI; Core/HttpApi somente se a lacuna de criação for confirmada.

**Saída:** A/B/C têm IDs distintos em ciclos reais; nenhum prompt/placement de
B modifica A; retry da mesma intenção não duplica sessões ou inputs.

### E2 — Ligar leitura durável V2 à TUI e corrigir sync (0039)

- [ ] Definir um serviço de leitura compatível no limite de aplicação/server:
  aproveitar `SessionV2.messages` para V2 e preservar leitura legada. Não fazer
  Client depender de Core/Server nem pôr conversão específica de UI no Schema.
- [ ] Mapear todos os tipos de `SessionMessage` ao contrato público consumido:
  usuário, texto, reasoning, tools e estados, anexos, shell, compaction e eventos
  de mudança relevantes. Campos ausentes não recebem custo/token inventados;
  estado parcial/erro não vira sucesso. Reusar adapters existentes se aplicáveis.
- [ ] Definir precedência e deduplicação por ID para sessões mistas; ausência em
  uma página V2 não prova que a sessão inteira seja legada. Ordenar pelo contrato
  durável e tie-breaker estável, documentando reconciliação entre as projeções.
- [ ] Implementar página limitada, cursor validado e escopado à sessão/fonte,
  compatibilidade dos cursores existentes e headers `Link`/`X-Next-Cursor`.
  Cobrir a coleção, a mensagem individual e consumidores de export/fork/histórico
  que compartilhem o defeito, delimitando apenas os caminhos confirmados.
- [ ] Testar consulta com limite, sem limite e `limit=0`; não usar leitura completa
  seguida de slice como paginação. Manter compatibilidade explícita dos contratos
  existentes sem impor carga ilimitada à TUI.
- [ ] Em sync, verificar erro antes de consolidar. Só marcar êxito após validar
  mensagens; preservar histórico já confirmado e oferecer retry. Tratar todo/diff
  como resultados separados quando a falha desses dados não invalida mensagens.
- [ ] Reconciliar hidratação e eventos ao vivo, inclusões, updates e remoções
  durante a leitura; não deixar resposta antiga ressuscitar partes ou sobrescrever
  sessão/instância atual. Implementar navegação para páginas anteriores além das
  100 mensagens visíveis, com cache limitado e sem perda do histórico no storage.

**Arquivos:** handlers Session, serviço de compatibilidade, Core somente no
delta necessário, sync e paginação TUI; testes HTTP, projector/history e renderer.

**Saída:** reabrir sessão V2 exclusiva recupera mensagens/partes e páginas;
V1/mista/vazia continuam corretas; falhas de HTTP/decode são recuperáveis.

### E3 — Tornar os estados de projeto inequívocos (0038, junto de E1)

- [ ] Reproduzir Home nova sem destino explícito com `activeProjectPath` anterior,
  registry restaurado e outra conversa em projeto diferente. Registrar separadamente
  destino, seleção global e snapshot/revisão da conversa.
- [ ] Dar destaque primário ao destino/seleção da rota e rotular o estado global
  como seleção persistida do operador, independente da conversa. Revisar seções,
  linhas e detalhes; evitar que `OPERATOR OPEN` sozinho indique contexto atual.
  Home sem destino explícito deve informar isso, mesmo com seleção global anterior.
- [ ] Preservar decisão Enter: no Chat, confirmar placement antes da abertura
  global; na Home, refletir a abertura confirmada no destino. Exibir e reconciliar
  resultado parcial sem repetir transição já confirmada. Cursor/filtro/cancelar
  não escrevem estado, e outras sessões mantêm seus vínculos.
- [ ] `/new` preserva o destino escolhido, sem importar silenciosamente o estado
  global. `/project-close` na Home limpa destino, não identidade de operação
  incerta; no Chat usa fechamento explícito. Não limpar o registry no fechamento
  da TUI, não migrar estado nem transformar inspeção em aquisição de MCP.
- [ ] Alinhar ADR 0049, capability/comandos e os trechos superados de P8 à decisão
  posterior. Mudança de persistência global ou adoção automática na inicialização
  seria outra decisão de produto, não é necessária à correção proposta.

**Saída:** apresentação distingue os três estados antes/depois de Enter,
reabertura, erro e reconexão, inclusive com duas TUIs e sessões diferentes.

### E4 — Dar títulos úteis às sessões V2 (0039)

- [ ] Adotar inicialmente título local determinístico a partir do primeiro input
  promovido elegível, com normalização, tamanho limitado e tratamento de mensagem
  sem texto. Isso elimina dependência de uma chamada adicional paga para resolver
  os títulos padrão. Não usar raciocínio privado, output de tools ou secrets.
- [ ] Integrar atualização à autoridade de metadata/eventos existente. Atualizar
  somente título ainda padrão, com proteção atômica contra rename concorrente;
  replay/exact retry não duplicam trabalho nem desfazem título manual.
- [ ] Preservar títulos explícitos, filhos e sessões internas conforme regras
  documentadas; ausência de conteúdo elegível pode manter fallback identificável.
  Falha de título não bloqueia admissão nem execução da conversa.
- [ ] Se geração descritiva por modelo for necessária para paridade de produto,
  especificá-la como tarefa auxiliar limitada, observável e independente do turno
  principal; não invocar `SessionPrompt.loop`. Modelo inelegível, erro ou quota
  preservam o título local e não disparam retries ilimitados.
- [ ] Para sessões antigas com título padrão, mostrar sugestão local na lista
  ou disponibilizar ação explícita; não fazer backfill mutante ao ler `/sessions`.
  Não apagar sessões internas/de teste para tornar a lista aparentemente correta.

**Saída:** novas sessões V2 elegíveis recebem título útil, rename prevalece e
abertura de sessões antigas não produz chamadas pagas nem alteração silenciosa.

### E5 — Diagnóstico do launcher e recuperação segura (0037)

- [ ] Tratar conexão recusada, timeout, HTTP auth, TLS, configuração e divergência
  de identidade no launcher correto. Exibir erro curto, exit code não zero e
  diagnóstico/ação suportada usando unit/deployment efetivos; sem traceback cru,
  credenciais, fallback de Engine ou restart implícito ao abrir TUI.
- [ ] Rastrear a configuração restart efetiva: o Compose de referência declara
  `unless-stopped`, mas o container da issue tinha `no`. Conferir geração,
  overrides, installer, controller e configuração instalada. A unit gerada pelo
  renderer é oneshot/RemainAfterExit: seu estado ativo não monitora por si só
  a vida posterior do container iniciado com `up -d`.
- [ ] Definir um único caminho host-owned de supervisão integrado ao lifecycle
  existente. Recuperação deve validar Engine, release e owner, reconciliar MCPs
  pelo gestor e respeitar barreira/controller, stop deliberado e manutenção.
  Limitar repetição de falhas para evitar ciclos de restart e registrar falha
  terminal acionável. Docker healthcheck sozinho não reinicia processo morto.
- [ ] Não ligar simplesmente `unless-stopped` sem provar compatibilidade com
  locks/leases e reaquisição MCP. Se restart direto for seguro, demonstrá-lo;
  se exigir reconciliação, usar o caminho existente e corrigir seu delta, sem
  criar outro controller. Atualizar contrato/ADR operacional se necessário.
- [ ] Simular saída inesperada com SIGKILL em fixture com Engine/CID/owner
  exclusivos. Comparar com indisponibilidade HTTP, stop explícito e Engine
  inacessível. Verificar ownership, cleanup, backoff e TUI reconectada.
- [ ] Demonstrar que recovery não retoma provider/tools nem promove pendências
  históricas por conta própria. Contar chamadas de provider e efeitos no servidor
  falso antes/depois; estados incertos permanecem visíveis para reconciliação.

**Saída:** launcher útil com servidor morto e recuperação previsível, limitada
e sem replay. O Plano 2 qualifica a correção do consumo de memória.

### E6 — Consolidar regressões e preparar candidata

- [ ] Executar matriz §5 nos serviços e composição reais. Reusar suites válidas
  de criptografia, grants e MCP sem alterações; adicionar prova do delta, não
  repetir chamadas pagas nem qualificação de todas as stacks.
- [ ] Rodar `bun test` e `bun typecheck` nos pacotes afetados, a partir de seus
  diretórios. Expandir apenas por falha, mudança adicional ou dúvida concreta.
  Bases: TUI sync/live-hydration, Projects/placement, prompt; opencode
  `server/session-messages`, `session/messages-pagination`; Core history,
  projector, runner e coordenador; fixtures Docker access/deployment/placement.
- [ ] Se mudar Protocol/Server HttpApi, executar `bun run generate` em
  `packages/client`; SDK legado por `./packages/sdk/js/script/build.ts` quando
  afetado. Não editar gerados manualmente. Preservar uma identidade Effect/lock.
- [ ] Aplicar patches de fontes incorporadas por `positronic-fork.py`, regenerar
  catálogo, verificar procedência/arquitetura e registrar ADR da família afetada.
  Atualizar capabilities apenas onde o contrato mudar.
- [ ] Preparar fonte commitada e limpa antes do build de aceite. Não incluir
  arquivos do operador ou deltas preexistentes sem relação; commit/push somente
  quando solicitados. Build por `positronic-docker-build.py --output <diretório
  único vazio fora do checkout>`, seguindo pins OCI, sem `--allow-dirty`.
- [ ] Conferir release/build-record, commit/tree, versão e image ID; qualificar
  imagem exata em fixture. Atualizar separadamente cópias instaláveis de launcher,
  renderer, dispatcher/executor/controller afetados; imagem nova não os substitui.

**Saída:** candidata identificada, resultados por cenário e procedimento concreto
de instalação/recovery. Falta de acesso host bloqueia só a qualificação dependente.

### E7 — Qualificar instalação autorizada e encerrar por issue

- [ ] Antes do corte autorizado, reidentificar deployment e Engine; conferir
  execução legada e V2, drains, inbox, jobs, leases, requests/controller/barreiras.
  Estado ambíguo exige reconciliação antes da troca. Servidor parado não equivale
  a ausência de trabalho durável.
- [ ] Preparar backup consistente de configuração e artefatos host afetados,
  preservar release viável e documentar recovery testado. Não assumir que a
  dispensa histórica de rollback das imagens defeituosas vale para este ciclo.
  Se recovery indispensável não estiver disponível, preparar alternativa concreta
  e apresentar a decisão material antes do corte.
- [ ] Seguir [runbook P6](../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md) e update path
  existente, com paths absolutos visíveis ao daemon, TLS, UID/GID, HOME, projetos,
  Journal opt-in e overrides preservados. Não migrar HOME nem tocar Percival/Nanobot.
- [ ] Confirmar imagem/Engine/versão servida, unit/service result, health, MCPs
  e ownership contra baseline. Locations global/projeto podem legitimamente ter
  containers distintos; não remover por contagem ou ausência no `/proc` do agente.
- [ ] Abrir TUI nova pelo launcher habitual e executar `/new`/`/clear`, Navigator,
  troca de projeto, `/sessions`, reabertura de V2 anterior e paginação. Não enviar
  prompts nas conversas do operador para diagnosticar; novas chamadas usam fixture
  local ou sessão de teste identificada e payload sem efeitos.
- [ ] Observar saúde, recursos e logs por um período compatível com os fluxos
  funcionais. Registrar imagem, configuração, testes e eventuais desvios para
  estabelecer a referência do Plano 2.
- [ ] Encerrar 0038–0040 quando seus critérios forem satisfeitos. Registrar a
  entrega de launcher e recuperação na 0037 e manter a issue aberta para o
  Plano 2. Preservar os resultados históricos Q1–Q6.

**Saída:** correções comprovadas na instalação apropriada. Checkout corrigido,
imagem construída e runtime implantado são três resultados distintos.

## 5. Matriz mínima de regressão e evidência

| Cenário | Evidência obrigatória | Etapa/issue |
| --- | --- | --- |
| A → `/new` → B → `/clear` → C, com/sem troca de modelo | IDs distintos, inputs por sessão, A sem mensagem/placement novos, destino preservado | E1 / 0040 |
| Abrir A por `/sessions`, depois `/new`; vários ciclos | Identidade independente da origem da rota e do cache da Home | E1 / 0040 |
| Enter duplo, criação/placement/admissão com resposta perdida | Uma intenção, uma sessão/input; recibo e retry estáveis; prompt preservado | E1 / 0040 |
| `/new`/troca de destino/saída da rota durante await | Callback antigo não altera intenção nova nem navega para A | E1/E3 / 0040 |
| V2 exclusiva, V1 exclusiva, mista e realmente vazia | Banco/eventos reais → HTTP → SDK → frame TUI; IDs, ordem, partes e custos corretos | E2 / 0039 |
| Mais de 100 mensagens, timestamps iguais e cursor inválido/de outra sessão | Todas as páginas acessíveis, sem duplicação/omissão, sem leitura completa para slice | E2 / 0039 |
| Deltas/remoções durante hidratação, reconnect/restart e HTTP/decode com erro | Sem regressão de partes nem falso sync vazio; retry recupera | E2 / 0039 |
| Título inicial, rename concorrente, retry/replay, filho/interna/sem texto | Título útil quando elegível; manual preservado; nenhum provider extra implícito | E4 / 0039 |
| Home sem destino com seleção global anterior; apenas inspecionar e sair | Estados distinguíveis; nenhuma mutação causada pela inspeção | E3 / 0038 |
| Enter em Home/Chat, falha de abertura global, segunda sessão/TUI | Destino/placement confirmado, resultado parcial explícito, outras sessões intactas | E3 / 0038 |
| Servidor morto, auth/TLS inválidos, Engine errado, stop deliberado | Erro acionável/exit code, sem traceback, fallback ou restart oculto | E5 / 0037 |
| Saída inesperada em fixture com input/tool/provider incertos | Recovery limitado, owner/Engine corretos, zero replay automático | E5 / 0037 |
| TUI recém-iniciada após instalação | Identidade de release e frames atuais do fluxo; transcript antigo não basta | E7 / escopo funcional |

Provider de teste deve atravessar o runner real e capturar requests. Não
substituir a implementação de submit por um espelho nem semear somente tabelas
legadas para afirmar leitura V2. Falhas preexistentes ficam separadas dos
resultados do delta. Cleanup remove apenas recursos criados para o ensaio,
confirmados por Engine/CID/owner; sem prune global ou exclusão de histórico alheio.

## 6. Registro e critérios de conclusão

Ao executar cada etapa, acrescentar aqui: data, commit/tree e artefatos;
comando/diretório e resultado; cenário/IDs sem conteúdo sensível; limites da
prova; pendência ou desvio. Evidências grandes ficam em diretório privado de
artefatos com identificação/hash, referenciado aqui; não criar relatórios
duplicados ou novos gates de aprovação.

- **0040:** identidade nova demonstrada, isolamento de inputs/placement e retry
  seguro no fluxo real e instalado.
- **0039:** histórico V2/legado/misto e paginação íntegros; erros recuperáveis;
  títulos úteis com rename respeitado; reabertura instalada comprovada.
- **0038:** destino, seleção da conversa e estado persistido inequívocos;
  Enter global preservado; reabertura e outras sessões independentes.
- **0037 (entrega funcional):** launcher acionável e recuperação segura
  qualificados. O Plano 2 define os critérios para resolver a causa e fechar a issue.

**Registro de 17/11/2026.** Bill decidiu separar a entrega funcional do
  diagnóstico e correção de memória. Este desmembramento é documental. A
  implementação funcional, a qualificação da instalação e a correção de
  memória permanecem pendentes.
