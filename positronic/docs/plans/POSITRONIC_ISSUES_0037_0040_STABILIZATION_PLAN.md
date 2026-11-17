# Estabilização conjunta — issues 0037 a 0040

| Campo | Valor |
| --- | --- |
| Data | 2026-11-17 |
| Status | Planejamento concluído; observação operacional E5 iniciada em 17/11; implementação e demais etapas pendentes |
| Owner e único decisor | Bill Kopp |
| Autorização desta tarefa | Análise e plano; ampliada por Bill em 17/11 para inspeção do agente/TUI, coleta externa e comparação com OOM, preservação das evidências e commit. Bill reiniciará o computador; medição controlada posterior será conduzida após retorno. Não inclui implementação, push, instalação ou replay |
| Checkout analisado | `b6946487a5fcb39e6b639d215a95099ef100b9e9`, com alterações documentais locais preexistentes preservadas |
| Registro técnico deste ciclo | Este arquivo; planos anteriores conservam suas evidências históricas |

## 1. Objetivo, fontes e limites da análise

Resolver conjuntamente indisponibilidade recorrente por memória, ambiguidade de
projeto, leitura incompleta do histórico V2, títulos padrão e reutilização de
sessão após `/new`. O trabalho deve recuperar confiança na identidade da
conversa e no seu contexto, preservando histórico e efeitos já admitidos.

Fontes analisadas:

- [0037 — OOM e launcher](../issues/0037-server-oom-leaves-launcher-connection-refused.md).
- [0038 — Navigator e Home](../issues/0038-projects-navigator-operator-open-misleading-on-fresh-home.md).
- [0039 — histórico e títulos V2](../issues/0039-session-list-v2-history-and-titles.md).
- [0040 — `/new` reutiliza sessão](../issues/0040-new-session-reuses-previous-home-session.md).
- [Docker first](./POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md), especialmente conclusões Q1–Q6 e os limites da observação Q5.
- [Reconexão e recuperação OOM](./POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md), especialmente P1/P2, consolidação P6 e investigação causal final.
- [Seleção por sessão](./POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md), especialmente P4/P7/P8 e a decisão posterior sobre Enter no registro de execução.
- [ADR 0049](../decisions/0049-tui-project-indicator.md), com sua revisão por sessão; instruções da raiz e de `positronic/AGENTS.md`.

A análise adicional foi estática, sobre código e testes locais. Não houve
inspeção nova do Engine, banco operacional, imagens ou screenshots, reprodução
interativa, perfil de memória ou chamada de provider. Evidências de kernel,
SQLite e telas citadas abaixo são as registradas nas issues e nos planos.
Equivalência com a release capturada permanece uma verificação explícita.

## 2. Diagnóstico conjunto

### 2.1. Causas e grau de certeza

| Problema | Causa sustentada pela evidência | Limite da conclusão |
| --- | --- | --- |
| 0037: servidor morto | O kernel registrou OOM de cgroup no limite de 5 GiB; o consumo dominante era RSS anônimo de `opencode` | Confirma o mecanismo imediato; não identifica qual alocação ou operação causou o crescimento |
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

Uma ligação com memória é **hipótese**, não conclusão: reutilizar A pode
prolongar seu histórico e aumentar carga; hidratação sem limites, serialização
repetida, retenção de streams, fibers ou serviços por Location também podem
contribuir. Não há correlação de sessão/request com os perfis de memória dos
crashes. As correções de UI não encerram 0037 por inferência.

O defeito comum demonstrável é de integração e ciclo de vida entre autoridades
distintas. Não há evidência de uma única causa técnica para as quatro issues,
nem de que Docker direto ou MCP sejam a causa interna do OOM.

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

Ordem: E0 → E1 → E2/E3 → E4 → E5 → E6 → E7 → E8.
A instrumentação E5 pode começar logo após E0, enquanto se corrigem as falhas
de sessão; cargas combinadas devem usar E1–E4 corrigidas para não misturar causas.
E6 pode avançar com E5, mas sua contenção não substitui o diagnóstico causal.

### E0 — Fixar baseline, identidades e regressões

- [ ] Registrar revisão da fonte, delta local, versões dos scripts, catálogo e
  disponibilidade dos commits das releases. Preservar alterações preexistentes,
  inclusive o plano de seleção, as issues não rastreadas e `.positronic/state.sqlite`.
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

### E5 — Identificar e corrigir a causa interna de memória (0037)

- [ ] Instrumentar coleta externa ao processo observado, sobrevivente à sua morte:
  a cada 10 s, UTC, Engine/CID/image/PID, cgroup `memory.current/stat/events`,
  limites/swap, RSS/PSS quando disponível, CPU, PIDs/FDs e eventos de lifecycle.
- [ ] Acrescentar métricas internas disponíveis na versão Bun da imagem: heap
  usado/reservado, memória externa/ArrayBuffers, contadores de sessões/drains,
  streams/assinantes, filas/fibers, serviços por Location, MCP tentativas/eventos,
  processos Docker filhos e bytes de audit. Registrar custo e disponibilidade
  de cada medida; RSS menos heap não identifica automaticamente memória nativa.
- [ ] Usar rotação e retenção limitadas. Perfis/snapshots podem conter conteúdo
  sensível: armazenar com acesso restrito fora do repo; anexar aqui apenas resumo
  de classes/retentores e identidades. Não produzir dump grande perto do limite
  em produção; capturar antecipadamente em fixture com margem de memória.
- [ ] Separar experimentos no mesmo Engine/runtime/limite: idle e attach/reopen;
  muitas sessões novas; uma sessão longa com outputs grandes; muitas Locations
  e transições; ferramentas locais/subtarefas; MCP saudável; falha MCP persistente
  isolada; cliente SSE lento/desconectado; histórico/paginação. Fixar volume,
  duração, concorrência e payload sintético para comparação antes/depois.
- [ ] Correlacionar crescimento com operações e IDs. Inspecionar, guiado pelas
  medições, retenção de history/context epochs, serialização/projeção por delta,
  filas/SSE, listeners/fibers, lifecycle de `LocationServiceMap`/`InstanceState`,
  caches, buffers/subprocessos e binding nativo/runtime. Quantificar quantidade
  de objetos/recursos versus bytes; não começar alterando tudo ao mesmo tempo.
- [ ] Rastrear os processos Docker pequenos do incidente: pai, finalidade e
  término. Separar sua memória do processo principal; presença não prova causa.
- [ ] Produzir reprodução causal: a operação gera crescimento repetível; perfil
  identifica retenção/alocação; correção direcionada altera essa tendência sob
  carga equivalente. Se apontar para Bun/dependência, fixar versão e reprodução
  mínima antes de propor troca de pin ou dependência.
- [ ] Executar ensaio representativo mínimo de **12 h**, superior às ~2h41 da
  ocorrência de 17/11, após aquecimento e sob limite de 5 GiB. Amostrar baseline
  sem patch quando viável em fixture e candidata com mesma carga. Publicar série,
  picos, ciclos de GC observáveis e inclinação por janela após aquecimento.
  Acrescentar idle/cooldown para distinguir cache limitado de retenção crescente.
- [ ] Interromper carga sintética em fixture se atingir 90% do limite, preservando
  métricas; isso conta como falha do ensaio, não estabilidade. Não aumentar limite,
  adicionar swap ou usar restart periódico como prova de correção. Critério:
  recursos estabilizam/retornam a faixa comparável entre ciclos equivalentes,
  sem crescimento sustentado inexplicado nem OOM sob a carga registrada.

**Saída:** causa e patch demonstrados, regressão focada e ensaio prolongado
registrado. Se o mecanismo continuar desconhecido, manter 0037 aberta mesmo que
launcher e recuperação estejam corrigidos. Doze horas sem OOM, isoladamente,
não demonstram causa nem ausência universal de vazamento.

### E6 — Diagnóstico do launcher e recuperação segura (0037)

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
  Limitar repetição de falhas para evitar ciclos de OOM/restart; registrar falha
  terminal acionável. Docker healthcheck sozinho não reinicia processo morto.
- [ ] Não ligar simplesmente `unless-stopped` sem provar compatibilidade com
  locks/leases e reaquisição MCP. Se restart direto for seguro, demonstrá-lo;
  se exigir reconciliação, usar o caminho existente e corrigir seu delta, sem
  criar outro controller. Atualizar contrato/ADR operacional se necessário.
- [ ] Injetar SIGKILL e OOM de cgroup somente em fixture com Engine/CID/owner
  exclusivos; comparar com indisponibilidade HTTP, stop explícito e Engine
  inacessível. Verificar ownership, cleanup, backoff e TUI reconectada.
- [ ] Demonstrar que recovery não retoma provider/tools nem promove pendências
  históricas por conta própria. Contar chamadas de provider e efeitos no servidor
  falso antes/depois; estados incertos permanecem visíveis para reconciliação.

**Saída:** launcher útil com servidor morto e recuperação previsível, limitada
e sem replay. Contenção é resultado separado da correção causal E5.

### E7 — Consolidar regressões e preparar candidata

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

### E8 — Qualificar instalação autorizada e encerrar por issue

- [ ] Antes do corte autorizado, reidentificar deployment e Engine; conferir
  execução legada e V2, drains, inbox, jobs, leases, requests/controller/barreiras.
  Estado ambíguo exige reconciliação antes da troca. Servidor parado não equivale
  a ausência de trabalho durável.
- [ ] Preparar backup consistente de configuração e artefatos host afetados,
  preservar release viável e documentar recovery testado. Não assumir que a
  dispensa histórica de rollback das imagens defeituosas vale para este ciclo.
  Se recovery indispensável não estiver disponível, preparar alternativa concreta
  e apresentar a decisão material antes do corte.
- [ ] Seguir [runbook P6](./POSITRONIC_P6_RECOVERY_RUNBOOK.md) e update path
  existente, com paths absolutos visíveis ao daemon, TLS, UID/GID, HOME, projetos,
  Journal opt-in e overrides preservados. Não migrar HOME nem tocar Percival/Nanobot.
- [ ] Confirmar imagem/Engine/versão servida, unit/service result, health, MCPs
  e ownership contra baseline. Locations global/projeto podem legitimamente ter
  containers distintos; não remover por contagem ou ausência no `/proc` do agente.
- [ ] Abrir TUI nova pelo launcher habitual e executar `/new`/`/clear`, Navigator,
  troca de projeto, `/sessions`, reabertura de V2 anterior e paginação. Não enviar
  prompts nas conversas do operador para diagnosticar; novas chamadas usam fixture
  local ou sessão de teste identificada e payload sem efeitos.
- [ ] Observar recursos/logs com a instrumentação qualificada. Reusar E5 quando
  imagem e ambiente forem equivalentes; complementar apenas diferenças materiais.
  Não provocar OOM no deployment operacional para aceite.
- [ ] Encerrar cada issue somente com seus critérios satisfeitos; atualizar seu
  status e links para este registro. Planos anteriores recebem referência e
  retificação pontual de status atual, preservando os resultados históricos Q1–Q6.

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
| Servidor morto, auth/TLS inválidos, Engine errado, stop deliberado | Erro acionável/exit code, sem traceback, fallback ou restart oculto | E6 / 0037 |
| Crash/OOM controlados em fixture com input/tool/provider incertos | Recovery limitado, owner/Engine corretos, zero replay automático | E6 / 0037 |
| Carga isolada e combinada ≥12 h após aquecimento | Séries cgroup/RSS/heap, recursos/IDs, perfil causal, tendência antes/depois e limites | E5 / 0037 |
| TUI recém-iniciada após instalação | Identidade de release e frames atuais do fluxo; transcript antigo não basta | E8 / todas |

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
- **0037:** causa interna identificada e corrigida com evidência causal e carga
  prolongada; recuperação segura e launcher acionável; instalação qualificada.
  Corrigir apenas mensagem ou restart permite registrar entrega parcial, não fechar OOM.

**Registro desta elaboração — 2026-11-17:** leitura conjunta das quatro issues,
dos três planos e dos caminhos de implementação/teste indicados. Nenhum teste de
runtime foi executado e nenhuma correção foi implementada. A verificação desta
entrega é documental: referências locais e whitespace. O plano não declara
regressões reproduzidas nem estabilidade operacional já alcançada.

## 7. Observação operacional de 0037 — 2026-11-17

### 7.1. Escopo e identidade

Bill solicitou analisar o agente e a TUI enquanto executa uma task e comparar
com eventual encerramento por memória. Inspeção no host com Docker explícito
`unix:///var/run/docker.sock`, `/proc`, cgroup v2, journal do kernel, GETs
autenticados e SQLite `mode=ro`/`query_only`. Sem restart, alteração de limites,
configuração, sessão, aquisição MCP, chamada de ferramenta/provider ou envio de
input. A coleta grava somente artefatos próprios fora do container e este registro.

- Janela inicial: **18:15–18:23 UTC / 15:15–15:23 America/Sao_Paulo**.
- Engine confirmado: `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, host `omarchy-main`.
- Launcher instalado: `/home/bill/.local/bin/positronic`, delegando para
  `docker-candidate/real-93f40474252a/positronic-docker-launch.py`.
- Servidor: `a1f23e33d6b7eb9cd056cac7b107d091cea9a8d93faa09584edc2d53f4c4ae24`,
  `positronic-agent-server-1`; mesma identidade de container da issue, agora
  iniciado em **16:52:26.836335069 UTC**. PID init host `3074`, `opencode` `3159`.
  O `FinishedAt=12:49:37` retido em inspect pertence à execução anterior;
  o estado desta execução é `running`, `OOMKilled=false`.
- Imagem servidor/TUI/reconciliador:
  `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`.
  Labels da imagem e metadata instalada indicam commit
  `bd0fc500bba673b81e7a6c3ae2f9fec691523078`, tree
  `25be27d2fa832592c9d5301a572360a74e8af344774cdf02f81842034046e8dc`;
  `/global/health` confirmou `0.1.0-dev.bd0fc500bba6`, healthy, em ~18 ms.
  Isto correlaciona os artefatos observados; não foi repetido o build/proveniência.
- TUI: `b45faa9663d3aa9c44db93e6b9c1f029efa696b7f4684520ffcacc1820aaaa34`,
  `positronic-tui-run-726faa480bca`, iniciada **17:19:24 UTC**, init host `104873`,
  `opencode` `104922`. Inspeção do processo/conexões, sem captura ou interação
  com a tela; não comprova fidelidade de renderização do Chat.
- Reconciliador: `7af68148474893c63c80e62674fa9bfeac7196cc734fd2922f953c5be22b974b`.
  Unit `positronic-docker.service` `active/exited`, consistente com oneshot;
  isto não substitui o estado dos containers.
- Servidor e TUI: limite **5 GiB**, memória+swap **5 GiB**;
  `memory.swap.max=0`. Servidor continua com restart **`no`**. A configuração
  de recuperação identificada na issue ainda está presente nesta observação.

### 7.2. Memória e atividade observadas

| Medida | Observação | Interpretação limitada |
| --- | --- | --- |
| Docker stats inicial, ~18:15 | Servidor 4,689 GiB/5 GiB, CPU 166,75%; TUI 512,6 MiB; reconciliador 17,91 MiB | Stats desconta cache inativo; não equivale a `memory.current` bruto |
| Cgroup servidor, 18:19:21 | 5.368.561.664 bytes, praticamente 5 GiB; anônima 3.851,92 MiB, arquivo 328,32 MiB, kernel 938,66 MiB | Pressão real do limite já durante a execução, sem novo OOM confirmado |
| Slab servidor na mesma amostra | 897,72 MiB reclaimable e 25,90 MiB unreclaimable | Parte relevante é contabilização de kernel/cache recuperável; não chamar todo esse consumo de heap ou vazamento |
| Processo `opencode` servidor | RSS 3.901.968 KiB na primeira amostra; HWM previamente observado 4.166.088 KiB | Processo principal domina o RSS dos processos; RSS anônimo não distingue objetos JS de alocações nativas |
| Mapas privados sujos, ~18:22 | ~2.924.548 KiB sem nome; `WKFastMalloc` 847.128 KiB; `JSGigacage` 58.284 KiB; outros menores | Nomes do allocator/runtime orientam próximo perfil, mas não identificam retentores nem causa |
| Eventos cgroup 18:19:21 → 18:23:01 | `max` 7.663.881 → 8.294.627; `oom=0`, `oom_kill=0` | Muitos encontros com o limite/reclaim; contador `max` não é número de crashes nem bytes |
| PSI servidor na primeira amostra | `some avg10=1.07`, `full avg10=0.92`, ambos não zero | Há stalls por memória; não apenas grande reserva virtual |
| Última amostra desta janela, 18:23:01 | Servidor 5.099,8 MiB; TUI 738,7 MiB; reconciliador 58,5 MiB, valores brutos de cgroup | Valores oscilam; janela curta e carga variável não provam tendência de vazamento |
| FDs primeira amostra detalhada | Servidor 114 (44 sockets); TUI 32 (5 sockets) | Linha de base para verificar retenção posterior, sem evidência aqui de milhares de FDs |
| Memória host inicial | ~9,5 GiB disponíveis e ~38 GiB de swap livre | Disponibilidade global não remove limite do cgroup nem habilita seu swap |

O GET `/session/status` no projeto confirmou **busy** para
`ses_e15793fffffeSxFTREhqwhr3Ot`, em `/home/bill/Projects/percival-osm`.
O processo tinha `pytest` e um filho Python no instante inicial; posteriormente
restavam init, `opencode` e 12 clientes Docker. Seis desses clientes datavam do
start global e seis do contexto posterior do projeto. Há dois conjuntos de MCPs
no inventário do Engine, situação compatível com Locations global/projeto;
não estabelece duplicação indevida e não autoriza cleanup. O GET de installed
retornou os seis MCPs globais ativados como `ready` em ~755 ms. Não houve
handshake/tool call novo para repetir conformance.

SQLite efetivo correlacionado com `XDG_DATA_HOME` do processo e bind do HOME:
`/home/bill/.positronic/runtime/data/opencode/opencode-positronic-oci.db`,
2.969.300.992 bytes no instante consultado. Consultas indexadas da sessão busy
encontraram **106 mensagens legadas** (101 assistentes, cinco usuários),
**zero `session_input` e zero `session_message`**, 126 partes de ferramenta
somando 983.310 caracteres e eventos legados somando ~17,5 milhões de caracteres.
Não foram lidos prompts/outputs para este registro. `length(TEXT)` mede
caracteres, não memória ocupada nem necessariamente bytes UTF-8.

Logo, **a task observada usa persistência/eventos V1**. A hipótese de que apenas
o runner/histórico V2 cause este consumo não é suficiente. Isso não elimina
retenções em serviços compartilhados, trabalho de outras sessões ou código
comum aos dois fluxos. O tamanho do banco em disco também não demonstra sua
retenção integral em RAM. As partes duráveis desta sessão, isoladamente, não
explicam os vários GiB anônimos; cópias, caches, fibers/streams, buffers e
allocators exigem perfil próprio.

Nenhum OOM novo apareceu no journal do kernel desde 16:52:26 até esta coleta;
os contadores cgroup também estavam zerados para OOM nesta execução. Os GETs
continuam saudáveis apesar do limite pressionado. Não foi anexado debugger,
forçado GC, enviado sinal ou produzido heap dump perto do limite. Não há nesta
linha de base medição do heap JS vivo nem atribuição causal das alocações.

### 7.3. Coleta preservada e comparação após a queda

Coletor externo ao container iniciado no host, usuário operador, PID **593140**
após ajuste exclusivo do próprio coletor para tolerar remoção automática da TUI.
Diretório privado, modo 0700:
`/tmp/positronic-0037-observation-20261117T181920Z`.
Script: `/tmp/positronic-0037-observe.py`. A identidade inicial permanece
registrada; o ajuste não alterou processos/configuração do agente.

- Amostras a cada **10 s**, por até **12 h** da inicialização do coletor atual
  (~06:21 UTC de 18/11), sem depender de manter esta conversa aberta.
- `identity.json`: Engine, endpoint, CID, image, versão, início, limites/restart.
- `samples.jsonl`: métricas cgroup, PSI, CPU, processos com PID/start ticks,
  RSS/anônima/threads e memória host; FDs e `smaps_rollup` a cada minuto.
  Até quatro segmentos de ~16 MiB (rotação), além de metadados pequenos.
- `session-status-baseline.json`, `kernel-baseline.json` e resumo quantitativo
  limitado do tail de log; nenhum conteúdo de conversa/credencial anexado.
- Na saída observada ou troca da identidade/início do servidor, salva
  `terminal.json`, tenta capturar linhas OOM do kernel nos últimos dez minutos
  e termina. Fechar/remover a TUI não encerra a observação do servidor.
- `collector.pid`, `collector.log`, `errors.jsonl` se houver erro, e
  `finished.json` ao terminar normalmente. Para encerrar apenas a coleta:
  criar `STOP` dentro desse diretório. A evidência está no host, mas `/tmp`
  não oferece garantia de retenção após reboot/limpeza; não depende do HOME
  do agente nem sobrevive necessariamente a reinicialização do host.

Após aviso de nova queda: ler estes arquivos e reidentificar Engine/CID/start;
comparar memória anônima e arquivo/slab, PSI, CPU, processos, FDs e eventos
antes da saída; confirmar `OOMKilled`, exit code e kernel. Correlacionar o
último estado durável da mesma sessão sem replay de input/tool. Se houver
restart manual antes da análise, preservar os horários de cada execução e não
misturar contadores. Se o kernel matar apenas subprocesso e o servidor
permanecer vivo, a coleta continua e `memory.events` registra o evento.

**Resultado parcial:** pressão no limite reproduzida sob uso real e baseline
preservada. Causa interna, correção, estabilidade prolongada e recovery seguem
pendentes; 0037 permanece aberta.

### 7.4. Após conclusão da task — 17/11, 18:32 UTC

Bill informou que a task terminou e o agente está sem tarefa. Comparação das
amostras de 18:19:21 e 18:32:11 UTC, com o mesmo CID e mesmo start do servidor:

| Medida | Durante a task | Após conclusão informada |
| --- | ---: | ---: |
| Cgroup servidor | 5.119,9 MiB | 5.120,0 MiB |
| Anônima do cgroup servidor | 3.851,9 MiB | 4.214,4 MiB |
| Arquivo do cgroup servidor | 328,3 MiB | 151,5 MiB |
| Slab recuperável | 897,7 MiB | 710,1 MiB |
| RSS do processo principal | 3.901.968 KiB | 4.273.920 KiB |
| Cgroup TUI | 626,1 MiB | 612,6 MiB |
| Cgroup reconciliador | 58,2 MiB | 58,3 MiB |

O crescimento anônimo de 362,5 MiB ocorreu ao longo de toda a janela,
que inclui execução da task; sem horário exato da conclusão e sem janela de
repouso estabelecida não é possível afirmar crescimento em idle. A redução
de arquivo/slab acompanhou maior memória anônima sob o mesmo limite. O contador
`memory.events max` passou de 7.663.881 para 10.015.569, enquanto `oom` e
`oom_kill` permaneceram zero. PSI `full avg60=1.46` na amostra final indica
pressão recente. O servidor permanecia running, `OOMKilled=false`; Docker
stats marcou 4,893 GiB e 21,19% CPU em sua própria janela de amostragem.
O coletor segue ativo; sua série permitirá avaliar cooldown sem inferir causa
ou estabilidade a partir desta comparação curta.

### 7.5. Compactação da sessão — 17/11, 18:35–18:36 UTC

Bill executou `/compact` e informou conclusão. A parte de compactação da sessão
`ses_e15793fffffeSxFTREhqwhr3Ot` foi criada às 18:35:49,565 UTC e atualizada
às 18:36:10,683 UTC; `time_compacting` estava vazio na consulta posterior.
Durante a operação, o servidor permaneceu próximo de 5.120 MiB de cgroup.
Na amostra de 18:35:41, a memória anônima era 4.362,3 MiB; subiu até
4.436,9 MiB às 18:36:31 e caiu para 4.084,5 MiB às 18:36:41. Na última
amostra, arquivo era 435,3 MiB e slab recuperável 555,9 MiB; o cgroup ainda
marcava 5.119,8 MiB. A TUI oscilou entre ~618 e 654 MiB nessa janela.

O servidor permaneceu em execução e os contadores `oom`/`oom_kill` zerados.
A queda da memória anônima foi acompanhada por aumento de arquivo/slab: não
é evidência de redução duradoura da memória total nem prova de causalidade
ou de GC. A coleta continua para observar o repouso e eventual queda.

### 7.6. Novo OOM durante task — 17/11, 18:43 UTC

Bill iniciou outra task e informou a queda. No mesmo Engine, imagem e execução
identificados em 7.1, o kernel registrou `CONSTRAINT_MEMCG` às **18:43:49 UTC**
e matou `opencode` PID 3159 com **4.666.508 KiB de RSS anônimo** e 43.664 KiB
de RSS de arquivo. Docker registrou término às 18:43:50.386 UTC,
`OOMKilled=true`, exit 137 e zero restarts. Reconciliador e TUI continuavam
em execução na última inspeção; o servidor não foi reiniciado.

Na série, às 18:43:31 o cgroup tinha 4.316,6 MiB anônimos; às 18:43:41 tinha
4.701,5 MiB anônimos, 12,1 MiB de arquivo e 355,9 MiB de slab recuperável,
com 5 GiB de uso total e `full` PSI avg10 15,75%. O salto inclui todos os
processos do cgroup e não identifica a origem da alocação. O kernel registrou
`docker-buildx` como processo que acionou o OOM ao tentar alocar; escolheu
`opencode` como vítima. Vários processos Docker/Compose/Buildx transitórios
aparecem nas amostras, além de 12 clientes Docker de longa duração. Não há
prova de que Buildx tenha causado o acúmulo anterior, nem de sua ligação com
a task; rastrear origem e frequência desses processos em investigação futura.

Consulta SQLite somente leitura mostrou atividade recente da mesma sessão
legada `ses_e15793fffffeSxFTREhqwhr3Ot`: último `step-finish` às
18:43:30,376 UTC e último `read` registrado como concluído às 18:43:30,201 UTC.
Isso não prova que não houvesse provider ou outro efeito em andamento quando
o processo morreu; reconciliar antes de qualquer continuação, sem replay.

Coletor finalizou às 18:43:51 UTC, preservando amostras, identidade, terminal e
linhas do kernel em `/tmp/positronic-0037-observation-20261117T181920Z`.
Esta ocorrência estabelece a sequência de pressão e o gatilho imediato, mas
não identifica o retentor da memória anônima nem prova a causa interna da
issue 0037. Não reiniciar ou repetir a task como parte desta análise.

**Preservação antes do reboot:** cópia privada dos artefatos e do script em
`/home/bill/.local/state/positronic-diagnostics/0037-20261117T181920Z`.
SHA-256 de `samples.jsonl`:
`480fe55077cc199f811f02e36c7bceb723a3c23f68f4c6be5c8798aa0adac94e`;
`kernel-oom.txt`:
`eb8a078f3f2bef35aa49b08350aae69fc4d6d27dee1a598d7b70e01456bd02c6`;
`observer.py`:
`2f46cfe79883d4be3f757b593fa2761cc040bbfe7d30d6b3fea0dfeb292c55ab`.
Os arquivos contêm metadados operacionais e permanecem privados, fora do Git.

### 7.7. Próxima observação controlada após reboot

Bill reiniciará o computador e pretende repetir o teste com medições desde o
início. Ao retornar, confirmar boot ID, Engine/endpoint, imagem e nova execução,
limite, saúde, processos e estado das sessões antes de iniciar trabalho. Validar
se serviços iniciaram automaticamente e preservar efeitos incertos do crash.
Iniciar coleta externa privada imediatamente após a identificação, com horário
UTC, cgroup/RSS/PSI, processos e eventos; registrar explicitamente eventual
intervalo entre start do servidor e primeira amostra. Observar baseline idle e
marcar horários de abertura da TUI, início e fim de cada task e compactação.
Comparar somente períodos/cargas conhecidos; não repetir operações incertas
automaticamente nem assumir que o último prompt terminou. Perfis de heap devem
ser avaliados com margem e em fixture, pois a série atual não identifica objetos.
Preservar evidência de eventual OOM e manter a investigação aberta até demonstrar
a operação, a retenção e o efeito da correção sob condições comparáveis.
