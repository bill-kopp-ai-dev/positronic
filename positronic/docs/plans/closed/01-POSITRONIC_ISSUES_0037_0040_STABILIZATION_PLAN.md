# Plano 1 — Estabilização funcional das issues 0037 a 0040

> **Encerramento administrativo — 2026-11-24:** encerrado por decisão explícita do operador Bill Kopp. Este registro arquivado preserva resultados, critérios não atendidos e limites; o encerramento não afirma conclusão técnica nem qualificação que não tenha sido demonstrada.

> **Revisão 2026-11-17 — [ADR 0057](../../decisions/0057-native-agent-runtime.md):** As correções funcionais são qualificadas em fixtures; launcher, supervisão e qualificação instalada foram consolidados no Plano 3. O diagnóstico de memória segue no Plano 2.


| Campo | Valor |
| --- | --- |
| Data | 2026-11-17 (E6 consolidada em 19/11/2026) |
| Status | Encerrado administrativamente em 2026-11-24 por decisão explícita de Bill Kopp. E0–E4 e E6 foram concluídas no checkout; critérios de qualificação instalada permanecem incompletos e não são declarados satisfeitos. |
| Owner e único decisor | Bill Kopp |
| Decisão de Bill em 17/11 | Separar e commitar os planos. Entregar e qualificar as correções funcionais antes de iniciar a execução do plano de memória. |
| Checkout analisado | `b6946487a5fcb39e6b639d215a95099ef100b9e9`, com alterações documentais locais preexistentes preservadas |
| Revisão da candidata em fixture | `7392cde2d0` (delta E1–E4), com as alterações documentais e de catálogo de E6 aplicadas por cima |
| Plano seguinte | [Plano 2 — Diagnóstico e correção de memória da issue 0037](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) |

## Execução vigente

E0–E4 e E6 estabelecem a candidata funcional em fixtures; com E6 consolidada em
19/11/2026, a candidata está pronta no checkout. A implementação e a
qualificação de launcher, supervisão e recovery pertencem ao [Plano
3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md); sua evidência é reutilizada
no fechamento das issues. A candidata funcional em fixture, sem depender do
corte operacional, libera o Plano 2.

**Autorização de execução (17/11/2026):** a instrução de Bill para executar este
plano autoriza E0–E4 e E6 no checkout e em fixtures isoladas, incluindo as
verificações proporcionais necessárias. Não inclui instalação ou alteração da
release/runtime operacional; launcher, supervisão, recovery e qualificação
instalada seguem o Plano 3. O Plano 2 preserva o diagnóstico de memória;
a refatoração segue no [Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).
A pendência de navegação paginada no histórico legado e misto de E2
também segue na fase 5 do Plano 8; a qualificação instalada fica em E7.

## 1. Objetivo, fontes e limites da análise

Corrigir a reutilização de sessão após /new, a ambiguidade de projeto,
a leitura incompleta do histórico V2 e os títulos padrão. Na issue 0037,
entregar o diagnóstico do launcher e a recuperação segura quando o servidor
fica indisponível. A origem do crescimento de memória, seu perfil e sua
correção pertencem ao Plano 2. O aceite funcional pode avançar enquanto a
investigação de memória permanece aberta.

Fontes analisadas:

- [0037 — OOM e launcher](../../issues/closed/0037-server-oom-leaves-launcher-connection-refused.md).
- [0038 — Navigator e Home](../../issues/closed/0038-projects-navigator-operator-open-misleading-on-fresh-home.md).
- [0039 — histórico e títulos V2](../../issues/closed/0039-session-list-v2-history-and-titles.md).
- [0040 — `/new` reutiliza sessão](../../issues/closed/0040-new-session-reuses-previous-home-session.md).
- [Docker first](./POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md), especialmente conclusões Q1–Q6 e os limites da observação Q5.
- [Reconexão e recuperação OOM](../deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md), especialmente P1/P2, consolidação P6 e investigação causal final.
- [Seleção por sessão](./POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md), especialmente P4/P7/P8 e a decisão posterior sobre Enter no registro de execução.
- [ADR 0049](../../decisions/0049-tui-project-indicator.md), com sua revisão por sessão; instruções da raiz e de `positronic/AGENTS.md`.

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

- [Estado da Home](../../../../packages/tui/src/routes/home/session-destination.tsx), [comando `/new` e montagem do provider](../../../../packages/tui/src/app.tsx) e [envio do prompt](../../../../packages/tui/src/component/prompt/index.tsx).
- [Hidratação da TUI](../../../../packages/tui/src/context/sync.tsx), [handlers HTTP](../../../../packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts), [leitor legado](../../../../packages/opencode/src/session/message-v2.ts) e [fachada Session legada](../../../../packages/opencode/src/session/session.ts).
- [Leitura/criação V2](../../../../packages/core/src/session.ts), [projector](../../../../packages/core/src/session/projector.ts), [schema de mensagens](../../../../packages/schema/src/session-message.ts) e [runner V2](../../../../packages/core/src/session/runner/llm.ts).
- [Título legado](../../../../packages/opencode/src/session/prompt.ts), [registry](../../../../packages/positronic-projects/src/registry.ts), [lista](../../../../packages/tui/src/feature-plugins/positronic/projects/browse.tsx) e [detalhe do Navigator](../../../../packages/tui/src/feature-plugins/positronic/projects/detail.tsx).
- [Launcher Docker](../../../scripts/positronic-docker-launch.py), [renderer/execução](../../../scripts/positronic-docker-access.py) e [Compose de referência](../../../compose/core.compose.yml).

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

Os itens abaixo estão pendentes e serão executados sob a autorização registrada
acima. Não há segundo aprovador ou aceite por etapa. Instalação e operações
externas permanecem fora deste escopo; trabalho no checkout e em fixtures
prossegue sem depender do acesso ao host.

Ordem: E0 → E1 → E2/E3 → E4 → E6. As issues 0035/0036 são verificadas junto a E3. O Plano 3 cuida do launcher e da supervisão (antigo E5) e da instalação e transição (antigo E7). A candidata funcional em fixture fornece a referência para o Plano 2; a evidência da release instalada é incorporada ao fechamento de cada issue quando disponível.

### E0 — Preparar reprodução

- [x] Identificar a revisão e reproduzir os defeitos relevantes em fixtures isoladas, reutilizando registros e testes existentes. Preservar dados do operador; não reiniciar a instalação para obter uma reprodução.
- [x] Acrescentar regressões nos limites afetados quando necessárias. O inventário do deployment é feito uma vez no Plano 3, no momento da transição.

**Execução em 2026-11-17:** checkout `647953a0e462d9d9a2b703c473f90714b2294396`, branch `main`; testes rodados nos diretórios dos packages com Bun 1.4.4. Em `packages/tui`, os testes de `sync-undefined-messages`, `sync-live-hydration`, `prompt-submit-race` e `project-selection-regression` passaram (18 testes). Em `packages/opencode`, `messages-pagination`, `session-messages` e `httpapi-session` passaram (77 testes). Os testes usam instâncias, bancos e diretórios temporários; não acessam o HOME operacional.

**Comentário de conclusão:** os fluxos podem ser reproduzidos parcialmente com as fixtures atuais e as evidências registradas nas issues. Os testes exercitam os limites de sync, paginação V2, Navigator e submit; as capturas e o registro de banco das issues documentam os sintomas observados. Não há uma fixture pronta que monte a TUI completa e reproduza as sequências reais de `/new` ou a reabertura HTTP de histórico exclusivamente V2. Criá-la requer novos harnesses e entra nas regressões específicas de E1–E3. O teste `sync-undefined-messages` não verifica retry após erro, `prompt-submit-race` usa um espelho da lógica, e os testes HTTP atuais não semeiam somente `session_message` no endpoint consumido pela TUI. E0 fica concluída como preparação e reprodução possível no escopo das fixtures existentes, com essas limitações registradas; nenhum dado ou runtime operacional foi alterado.

Os registros das issues preservam evidência histórica para orientar as fixtures: capturas e relato de 0038, sessão V2 identificada no banco histórico de 0039, sequência de `/new` relatada para 0040 e ocorrência de OOM/launcher de 0037. Nenhuma dessas evidências identifica a release instalada atual. Reproduções completas e isoladas, com requisições e estado persistido observáveis, permanecem como cobertura de regressão em E1–E3. A indisponibilidade de 0037 permanece no escopo de recuperação do Plano 3 e diagnóstico do Plano 2.

### E1 — Corrigir identidade de criação e `/new` (0040; prioridade de integridade)

- [x] Substituir o ID solto da Home por estado de criação associado a uma intenção
  explícita: pronta → criando → criada/placement pendente → admitindo → entregue;
  representar erro/resultado incerto sem perder a identidade correspondente.
- [x] Centralizar a ação de nova conversa usada por `/new`, `/clear` e demais
  entradas equivalentes. Iniciar intenção nova, conservar destino escolhido e
  preferências de modelo/agente; não herdar ID, mensagens ou contexto de A.
- [x] Ao confirmar admissão/navegação, retirar o ID provisório da Home corrente.
  Não simplesmente apagar o signal em qualquer troca de rota: isso perderia
  reconciliação de criação/placement em andamento.
- [x] Capturar intenção, destino, payload e IDs antes de awaits; callbacks e o
  timer de navegação não podem publicar resultados sobre uma intenção posterior.
  Serializar submit efetivo; tratar `/new` e saída da rota durante operação.
- [x] Verificar o contrato real de `session.create` para retry com identidade
  estável. Se não existir, especificar o menor delta de API necessário, com
  conflito de payload, em vez de prometer idempotência apenas no cliente.
  Prompt e placement mantêm suas próprias identidades e recibos.
- [x] Reconciliar respostas perdidas antes de reenvio; uma admissão confirmada
  não é reenviada. Operação antiga pode concluir em sua sessão original, mas
  não pode receber o texto novo ou navegar a nova Home para a sessão antiga.

**Arquivos:** provider da Home, `app.tsx`, prompt, cliente de placement e testes
TUI; Core/HttpApi somente se a lacuna de criação for confirmada.

**Saída:** A/B/C têm IDs distintos em ciclos reais; nenhum prompt/placement de
B modifica A; retry da mesma intenção não duplica sessões ou inputs.

**Investigação em 17/11/2026:** a TUI usa `POST /session`, cujo `Session.CreateInput`
não aceita ID: `Session.create` gera o ID no servidor. Uma resposta perdida não
permite identificar com segurança a sessão criada, e repetir esse POST pode
criar outra. A API V2 `/api/session` aceita ID, mas a adoção de uma sessão
existente por si só não demonstra conflito de payload nem substitui o contrato
da rota usada pela TUI. O menor delta necessário na criação é aceitar um ID de
intenção estável, persistir atomicamente os parâmetros efetivos de criação e
retornar a mesma sessão para retry idêntico; reutilização com parâmetros
diferentes deve falhar com conflito, inclusive em chamadas concorrentes. A
identidade deve cobrir também directory/workspace efetivos. Para admissão, é
necessário usar uma identidade de mensagem estável e um recibo durável que
confirme o mesmo payload antes de qualquer reenvio; o retorno assíncrono atual
não autoriza presumir que um erro de transporte signifique ausência de admissão.

O prompt capturava texto e destino depois de awaits de criação e placement, e o
timer navegava sem conferir se a intenção ainda era corrente. O guard de submit
era local ao componente, portanto não serializava operações entre desmontagem e
remontagem. Esses pontos foram corrigidos na implementação abaixo.

**Execução em 17/11/2026:** a criação V2 recebeu `exact: true`, ID de sessão
fornecido pela Home e conflito quando o retry usa directory, workspace, agente
ou modelo diferentes do evento original. A Home agora mantém uma intenção com
IDs estáveis de sessão e mensagem, estados de criação/admissão/incerteza e um
destino separado; `/new` e `/clear` iniciam a ação centralizada sem importar a
sessão anterior. O prompt captura texto, partes, destino e intenção antes de
awaits, usa a admissão V2 durável, conserva o ID para retry e só limpa o texto
após confirmação. Placement usa o cliente com reconciliação de receipt; o
timer de navegação verifica o token da intenção antes de publicar a rota.

Regressões cobrem IDs distintos para A/B/C, retry concorrente e conflito de
payload em `SessionV2.create`, admissão/retry de mensagem em `session-prompt`,
placement com resposta perdida e o guard de submit da TUI. A criação e admissão
de anexos são mapeadas para o contrato V2; operações shell e slash continuam
nos handlers legados. A qualificação da sequência completa depende da fixture
TUI/servidor instalada do Plano 3; nenhum runtime operacional foi alterado.

### E2 — Ligar leitura durável V2 à TUI e corrigir sync (0039)

**Conclusão no checkout:** a hidratação rejeita erro HTTP ou resposta inválida antes de consolidar a sessão, preserva todo/diff já confirmado e permite retry. A TUI consulta as projeções legada e V2, adapta mensagens públicas de usuário/assistente, dá precedência à projeção V2, deduplica por ID e mantém eventos de controle fora do histórico renderizável. As rotas V2 já fornecem páginas limitadas, cursores escopados e headers de continuação; as rotas legadas preservam compatibilidade e os testes cobrem limite, ausência de limite, `limit=0`, cursores inválidos, mensagem individual, histórico vazio e sessão inexistente. A hidratação mantém uma janela visível limitada e reconcilia deltas ao vivo por ID sem ressuscitar partes removidas. E2 concluída no checkout; a qualificação da release instalada permanece no Plano 3.

- [x] Definir um serviço de leitura compatível no limite de aplicação/server:
  aproveitar `SessionV2.messages` para V2 e preservar leitura legada. Não fazer
  Client depender de Core/Server nem pôr conversão específica de UI no Schema.
- [x] Mapear todos os tipos de `SessionMessage` ao contrato público consumido:
  usuário, texto, reasoning, tools e estados, anexos, shell, compaction e eventos
  de mudança relevantes. Campos ausentes não recebem custo/token inventados;
  estado parcial/erro não vira sucesso. Reusar adapters existentes se aplicáveis.
- [x] Definir precedência e deduplicação por ID para sessões mistas; ausência em
  uma página V2 não prova que a sessão inteira seja legada. Ordenar pelo contrato
  durável e tie-breaker estável, documentando reconciliação entre as projeções.
- [x] Implementar página limitada, cursor validado e escopado à sessão/fonte,
  compatibilidade dos cursores existentes e headers `Link`/`X-Next-Cursor`.
  Cobrir a coleção, a mensagem individual e consumidores de export/fork/histórico
  que compartilhem o defeito, delimitando apenas os caminhos confirmados.
- [x] Testar consulta com limite, sem limite e `limit=0`; não usar leitura completa
  seguida de slice como paginação. Manter compatibilidade explícita dos contratos
  existentes sem impor carga ilimitada à TUI.
- [x] Em sync, verificar erro antes de consolidar. Só marcar êxito após validar
  mensagens; preservar histórico já confirmado e oferecer retry. Tratar todo/diff
  como resultados separados quando a falha desses dados não invalida mensagens.
- [x] Reconciliar hidratação e eventos ao vivo, inclusões, updates e remoções
  durante a leitura; não deixar resposta antiga ressuscitar partes ou sobrescrever
  sessão/instância atual. Implementar navegação para páginas anteriores além das
  100 mensagens visíveis, com cache limitado e sem perda do histórico no storage.

**Arquivos:** handlers Session, serviço de compatibilidade, Core somente no
delta necessário, sync e paginação TUI; testes HTTP, projector/history e renderer.

**Saída:** reabrir sessão V2 exclusiva recupera mensagens/partes e páginas;
V1/mista/vazia continuam corretas; falhas de HTTP/decode são recuperáveis.

### E3 — Tornar os estados de projeto inequívocos (0038, junto de E1)

- [x] Reproduzir Home nova sem destino explícito com `activeProjectPath` anterior,
  registry restaurado e outra conversa em projeto diferente. Registrar separadamente
  destino, seleção global e snapshot/revisão da conversa.
- [x] Dar destaque primário ao destino/seleção da rota e rotular o estado global
  como seleção persistida do operador, independente da conversa. Revisar seções,
  linhas e detalhes; evitar que `OPERATOR OPEN` sozinho indique contexto atual.
  Home sem destino explícito deve informar isso, mesmo com seleção global anterior.
- [x] Preservar decisão Enter: no Chat, confirmar placement antes da abertura
  global; na Home, refletir a abertura confirmada no destino. Exibir e reconciliar
  resultado parcial sem repetir transição já confirmada. Cursor/filtro/cancelar
  não escrevem estado, e outras sessões mantêm seus vínculos.
- [x] `/new` preserva o destino escolhido, sem importar silenciosamente o estado
  global. `/project-close` na Home limpa destino, não identidade de operação
  incerta; no Chat usa fechamento explícito. Não limpar o registry no fechamento
  da TUI, não migrar estado nem transformar inspeção em aquisição de MCP.
- [x] Alinhar ADR 0049, capability/comandos e os trechos superados de P8 à decisão
  posterior. Mudança de persistência global ou adoção automática na inicialização
  seria outra decisão de produto, não é necessária à correção proposta.

**Saída:** apresentação distingue os três estados antes/depois de Enter,
reabertura, erro e reconexão, inclusive com duas TUIs e sessões diferentes.

### E3 adicional — Comandos de projetos — issues 0035 e 0036

As correções e fixtures históricas estão no [registro encerrado](./POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md). As issues permanecem abertas até evidência por critério; o encerramento do plano anterior apenas transfere sua execução.

- [x] Verificar `/projects-list` com entrada vazia e rejeição de `*`, flags e argumentos; comprovar registry autoritativo e apresentação de cápsulas ilegíveis.
- [x] Verificar `/project-open` por nome, chave e caminho; inexistência, indisponibilidade e erro de transporte; autorização do operador e negação de origem não autorizada.
- [x] Distinguir seleção persistida, projeto por sessão e destino Home; confirmar que falha de Journal não mascara abertura nem produz escrita indevida.
- [ ] Qualificar parser e fluxos na TUI em fixture e reutilizar a qualificação da release nativa do Plano 3; registrar resultados por issue. Fechar cada issue somente com seus critérios demonstrados.

**Execução em 2026-11-18 — qualificação em fixture registrada; reutilização nativa bloqueada; issues mantidas abertas.** Qualificação em fixture no checkout `a7c620bc52` (Bun 1.4.4, sem tocar no runtime operacional): parser TUI aprovado (`commands.test.ts`, 4 testes — aspas/`<chave>`/delimitador não fechado, rejeição de argumentos extras, whitespace de `/projects-list`, `/project-close`); fluxos TUI do Navigator e de placement aprovados (`project-selection-regression`, `session-project`, browse/detail/route/bindings — inclui `registry-unavailable` e `journal-failure-after-open`); servidor aprovado (`httpapi-project-slash`, 6 testes — listagem autoritativa com cápsulas ilegíveis preservadas como aviso, rejeição de `*`/flags/argumentos antes do registry, `operator-required` remoto vs. local, receipt de placement 403 via HTTP autenticado, resolução por nome/chave/caminho, 404 para inexistente); `@positronic/projects` 145 testes aprovados; `bun typecheck` limpo em TUI/opencode. A suíte TUI completa tem 3 falhas pré-existentes (`journal-route`, `plugin-api-fixtures` ×2), confirmadas no commit base `647953a0e4` em worktree isolado — fora do delta E3.

Limite registrado em 17/11 e mantido: a fixture não monta o componente `Prompt` inteiro com digitação real; o parser é qualificado como função pura e o dispatch em `prompt/index.tsx` é coberto indiretamente pelos testes de placement/Navigator.

A reutilização da qualificação da release nativa do Plano 3 não foi possível: o Plano 3 não tem qualificação registrada (todos os itens pendentes), a release nativa instalada `7f787351fe8db107` (commit `fa1da06f`, 04/11) é anterior a todas as correções dos comandos de projeto (`e64e436dc3`, 13/11) e seu serviço está inativo; o deployment operacional é OCI com imagem de 16/11, anterior aos commits E3 de 17/11. Nenhum artefato instalado contém o delta.

Resultados por issue: **0035** — todos os critérios funcionais demonstrados em fixture (marcações datadas na issue); permanece aberta apenas pela qualificação da instalação nativa. **0036** — critérios funcionais demonstrados em fixture (parser sem argumento acidental, ação local autorizada com negação remota, nome/chave/caminho/inexistente/cápsula inválida/Journal); permanece aberta pela validação na release nativa. Nenhuma issue foi fechada sem seus critérios completos.

**Execução em 2026-11-17 — E3 principal concluída no checkout; item adicional de qualificação integral pendente.** A Home passou a expor o destino explícito separado do fallback de diretório; seu footer distingue ausência, destino de diretório e novo destino de sessão. O Navigator ordena e rotula primeiro a seleção efetiva da rota (`HOME DESTINATION` ou `SESSION SELECTION`), depois `OPERATOR SELECTION · PERSISTED` e por fim os demais projetos; linhas e detalhes não apresentam mais a persistência global como abertura/contexto da conversa. A fixture reproduz Home nova com seleção global restaurada e dois snapshots de sessão diferentes, sem escrita em inspeção.

Enter preserva a decisão global: no Chat, o placement confirmado precede o `POST /open`; na Home, o destino local só é publicado após confirmação global. As etapas confirmadas são conservadas entre retries: falha de refresh pede `r` sem repetir placement/abertura; resposta global incerta é reconciliada por `/opened` antes de reenvio; o cursor é ancorado ao projeto cujo placement acabou de confirmar, para que a reordenação da lista não mire o retry em outro item. `/project-close` usa o cliente de placement para conservar request ID e revisão quando a resposta é incerta; `/project-open` distingue placement confirmado, cápsula indisponível e falha posterior de Journal; `GET /projects/:keyOrName` agora retorna 404 para cápsula inexistente. ADR 0049, ADR 0007, capability, guia de comandos, README do Navigator e o plano fechado P8 foram alinhados à decisão posterior do Enter.

Checks em fixtures, com Bun 1.4.4 e sem alterar runtime operacional: TUI 109 testes aprovados (`project-selection-regression`, `session-project`, indicadores e wireframes/browse/detail/layout do Navigator, parser e regressão de submit); opencode 12 testes aprovados (`httpapi-project-slash`, Journal de placement e contexto de projeto); `@positronic/projects` 17 testes de seleção/restaurar; `bun typecheck` em TUI/opencode; `bun run generate` e `bun run check:generated` em client sem delta; `docs:capabilities:check`, catálogo (`28 patches`), `verify` e `check:arch` aprovados. Limites: a fixture não monta simultaneamente duas TUIs completas nem o componente Prompt inteiro dos comandos slash; o parser, servidor e fluxos do Navigator estão qualificados. A qualificação da release instalada e o fechamento das issues 0035/0036/0038 permanecem dependentes do Plano 3.


### E4 — Dar títulos úteis às sessões V2 (0039)

- [x] Adotar inicialmente título local determinístico a partir do primeiro input
  promovido elegível, com normalização, tamanho limitado e tratamento de mensagem
  sem texto. Isso elimina dependência de uma chamada adicional paga para resolver
  os títulos padrão. Não usar raciocínio privado, output de tools ou secrets.
- [x] Integrar atualização à autoridade de metadata/eventos existente. Atualizar
  somente título ainda padrão, com proteção atômica contra rename concorrente;
  replay/exact retry não duplicam trabalho nem desfazem título manual.
- [x] Preservar títulos explícitos, filhos e sessões internas conforme regras
  documentadas; ausência de conteúdo elegível pode manter fallback identificável.
  Falha de título não bloqueia admissão nem execução da conversa.
- [x] Se geração descritiva por modelo for necessária para paridade de produto,
  especificá-la como tarefa auxiliar limitada, observável e independente do turno
  principal; não invocar `SessionPrompt.loop`. Modelo inelegível, erro ou quota
  preservam o título local e não disparam retries ilimitados. *(Avaliada como
  desnecessária nesta etapa: o título local determinístico resolve a identificação
  sem chamada paga. Se a paridade de produto exigir título descritivo por modelo
  no futuro, especificação registrada no registro de execução abaixo.)*
- [x] Para sessões antigas com título padrão, mostrar sugestão local na lista
  ou disponibilizar ação explícita; não fazer backfill mutante ao ler `/sessions`.
  Não apagar sessões internas/de teste para tornar a lista aparentemente correta.

**Saída:** novas sessões V2 elegíveis recebem título útil, rename prevalece e
abertura de sessões antigas não produz chamadas pagas nem alteração silenciosa.

**Execução em 2026-11-18 — títulos V2 implementados e qualificados em fixture.**

- Evento durável novo `session.next.title.updated` (`@opencode-ai/schema/session-event`),
  publicado pelo runner V2 (`packages/core/src/session/runner/llm.ts`) na promoção
  do primeiro input elegível; `SessionInput.promoteSteers/promoteNextQueued` agora
  retornam os inputs promovidos. Derivação pura e determinística em
  `packages/core/src/session/title.ts` (normalização de whitespace, limite de 100
  caracteres com "...", sem texto elegível mantém o fallback padrão identificável).
  Só texto do prompt é usado — nunca raciocínio, output de tools ou secrets.
- Proteção atômica no projetor (`packages/core/src/session/projector.ts`): o
  `UPDATE ... WHERE title LIKE 'New session - ____-__-__T__:__:__.___Z'` só
  aplica enquanto o título é o padrão de criação. Rename manual (evento
  `session.updated` legado) vence em qualquer ordem; replay/retry exato é
  idempotente e nunca desfaz título manual. Filhos (`parentID`) não são tocados;
  falha de título é logada e não bloqueia admissão nem o turno.
- TUI: `DialogSessionRename` pré-preenche a rename com a sugestão local derivada
  da primeira mensagem do usuário quando o título ainda é o padrão (leitura
  somente; nada é escrito sem confirmação do operador — sem backfill mutante em
  `/sessions`); `sync.tsx` aplica `session.next.title.updated` na lista viva.
- Especificação futura (se a paridade exigir título descritivo por modelo):
  tarefa auxiliar limitada executada após o término do turno principal, com
  modelo pequeno configurável, observabilidade de custo/quota, no máximo N
  tentativas com backoff limitado; inelegibilidade/erro/quota preservam o título
  local; nunca invocar `SessionPrompt.loop`; publicar pelo mesmo evento
  `session.next.title.updated` para manter a proteção de rename.
- Checks (Bun 1.4.4, sem alterar runtime operacional): core 1123 testes (novos:
  `session-title` 9, runner 4 — título derivado/limite, rename preservado, sem
  texto elegível, filho não titulado; projetor 2 — aplicação condicional e rename
  manual imune), 1 falha pré-existente (`database-migration`, confirmada no
  baseline); TUI 756 testes com as mesmas 3 falhas pré-existentes da E3;
  opencode `test/session` + `httpapi-project-slash` 443 testes e `test/server/`
  com 97 falhas idênticas ao baseline; schema 15 testes — o manifest test, que
  falhava no baseline por drift de +4 eventos, foi realinhado (55/85/32/85 →
  60/90/37/90 incluindo o evento novo); `bun typecheck` limpo em core/opencode/
  tui/client/sdk/protocol/server; `bun run generate` (client) e SDK legado
  regenerados; `check:generated` só reclama do diff não commitado.

### E5 — Launcher e recovery (transferido)

A implementação e os cenários de indisponibilidade, identidade, supervisão limitada e ausência de replay estão no [Plano 3, etapa 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md). A issue 0037 permanece aberta também para o diagnóstico de memória do Plano 2.

### E6 — Consolidar regressões e preparar candidata

- [x] Executar as verificações pertinentes de §5 nos componentes afetados. Reusar suites válidas
  de criptografia, grants e MCP sem alterações; adicionar prova do delta, não
  repetir chamadas pagas nem qualificação de todas as stacks.
- [x] Rodar `bun test` e `bun typecheck` nos pacotes afetados, a partir de seus
  diretórios. Expandir apenas por falha, mudança adicional ou dúvida concreta.
  Bases: TUI sync/live-hydration, Projects/placement, prompt; opencode
  `server/session-messages`, `session/messages-pagination`; Core history,
  projector, runner e coordenador; fixtures Docker access/deployment/placement.
- [x] Se mudar Protocol/Server HttpApi, executar `bun run generate` em
  `packages/client`; SDK legado por `./packages/sdk/js/script/build.ts` quando
  afetado. Não editar gerados manualmente. Preservar uma identidade Effect/lock.
- [x] Aplicar patches de fontes incorporadas por `positronic-fork.py`, regenerar
  catálogo, verificar procedência/arquitetura e registrar ADR da família afetada.
  Atualizar capabilities apenas onde o contrato mudar.
- [x] Registrar a revisão e os resultados da candidata funcional em fixture. A produção e identificação do artefato nativo, sua instalação e ensaio de retorno são executados uma vez no [Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md).

**Execução em 2026-11-19 — candidata funcional consolidada em fixture; E6
concluída no checkout.** Revisão `7392cde2d0` (`feat(core): derive useful V2
session titles from first promoted input`) como base do delta E1–E4, com as
alterações documentais desta etapa aplicadas por cima. Bun 1.4.4; nenhum runtime
operacional foi reiniciado, instalado ou alterado; as fixtures usam instâncias,
bancos e diretórios temporários.

**Testes e typecheck, por pacote afetado.** `bun typecheck` limpo em core, tui,
opencode, schema, protocol, server, client e sdk/js. `bun test`: core 1117
pass / 1 fail / 6 skip (falha pré-existente `database-migration`); tui 756 pass /
3 fail / 1 skip (as mesmas 3 falhas pré-existentes de `journal-route` e
`plugin-api-fixtures` ×2, confirmadas no baseline `647953a0e4` em E3); opencode
`test/session` + `server/session-messages` + `httpapi-project-slash` 441 pass /
0 fail, e `test/server/` com 307 pass / 97 fail idênticas ao baseline registrado
em E4; schema 15 pass; client 16 pass; sdk/js 1 pass; `@positronic/projects`
145 pass. As suítes de criptografia, grants, MCP e Journal não foram tocadas
pelo delta e foram reutilizadas, sem repetição de chamadas pagas.

**Fixtures Docker.** As suítes offline de access/deployment/placement passaram:
`docker-access-config-test.py`, `docker-launch-engine-test.py`,
`docker-fixture-guard-test.py`, `docker-build-manifest-test.py` e
`docker-qualification-test.py`. As fixtures que exigem Engine real
(`docker-access-fixture.py`, `docker-deployment-fixture.py`,
`docker-placement-tui.py`) continuam vinculadas a um candidato OCI específico e
não foram reexecutadas: o delta E1–E4 não toca `positronic/scripts/` nem
`positronic/tests/`, e a release operacional em uso é de 16/11, anterior ao
delta. A qualificação com artefato identificado permanece no Plano 3.

**Artefatos gerados.** `bun run generate` em `packages/client` e
`packages/sdk/js/script/build.ts` reexecutados: ambos produzem saída idêntica à
versionada, sem diff residual. Nenhum gerado foi editado à mão; a identidade
Effect/lock permanece única (`effect@4.0.0-beta.83` em `bun.lock`, sem
alteração de dependências).

**Catálogo de fontes incorporadas.** O `verify` falhava no checkout: o delta E4
havia alterado `packages/core/src/session/message-updater.ts` sem regenerar o
catálogo. Regenerado com `positronic-fork.py catalog` (28 patches, 1434 paths
alterados, 7366 fontes gerenciadas) e conferido com `verify` e com `replay`
contra a base fixada `3dd1b305` — 28 patches aplicados sem conflito, sem
ajuste manual. O delta do catálogo corresponde exatamente ao trabalho E1–E4
(família `session-context`: `session.ts`, `session/input.ts`,
`session/title.ts`, `session/message-updater.ts`, `session/projector.ts`,
`session/runner/llm.ts` e testes; `http-sdk`: `server/handlers/session.ts` e o
SDK gerado; `build-support`: `protocol/src/groups/session.ts`,
`schema/src/session-event.ts`, o manifesto de eventos e o client gerado;
`tui-capabilities`: `context/sync.tsx`, `component/dialog-session-rename.tsx`,
`util/session.ts` e testes). `bun run check:arch` e
`bun run docs:capabilities:check` aprovados.

**ADRs e gates de regressão.** Adendos registrados nas famílias afetadas: ADR
0033 (evento durável de título, derivação local, proteção de rename, promotion
que devolve os inputs promovidos), ADR 0038 (`exact`/`ConflictError` em
`POST /api/session`, `404` de cápsula inexistente, regeneração do SDK), ADR
0044 (superfície `/api/session`, inventário público de eventos e manifesto) e
ADR 0040 (intenção de criação, hidratação/histórico V2, título na lista viva e
separação dos estados do Navigator). As listas de regressão dessas famílias
passaram a incluir os testes novos do delta e a coincidir com `families.json`;
`positronic/tests/fork-patched.test.ts` aprova 19/19 com cobertura de ADR e
patch por família. A capability de `project` foi alterada apenas onde o
contrato mudou, em E3.

**Limites registrados.** A candidata é funcional e qualificada em fixture; ela
não prova a sequência instalada de `/new`, a reabertura HTTP de histórico
exclusivamente V2 nem a emissão de títulos na release instalada. O fixture de
componente `Prompt` completo com digitação real segue não montado. As issues
0038, 0039 e 0040 permanecem abertas pelos critérios de instalação, e 0037
permanece aberta pelo diagnóstico de memória do Plano 2.

### E7 — Qualificação instalada (transferida)

O Plano 3 reúne a qualificação em instalação isolada e, quando autorizada, a transição. Reutilizar seus resultados para fechar 0038–0040 pelos critérios de cada issue; registrar a entrega funcional de 0037 e manter seu diagnóstico de memória no Plano 2. Não é necessário instalar uma release intermediária para iniciar a medição em fixture.

## 5. Verificações funcionais

Cobrir, nos testes pertinentes ao delta: criação e retry de sessões sem mistura de inputs; histórico V1/V2, paginação e recuperação de erros; distinção entre projeto da sessão, destino e seleção persistida; e títulos que preservam renomeação manual. Reutilizar testes existentes e acrescentar casos apenas para lacunas reais. Launcher, recuperação e verificação instalada pertencem ao Plano 3.

## 6. Registro e critérios de conclusão

Registrar brevemente mudanças, testes e resultados, limitações e pendências neste plano; identificar o artefato quando o resultado depender dele. Reutilizar o resultado instalado do Plano 3, sem relatório ou aceite separado.

- **0040:** identidade nova demonstrada, isolamento de inputs/placement e retry
  seguro no fluxo real e instalado.
- **0039:** histórico V2/legado/misto e paginação íntegros; erros recuperáveis;
  títulos úteis com rename respeitado; reabertura instalada comprovada.
- **0038:** destino, seleção da conversa e estado persistido inequívocos;
  Enter global preservado; reabertura e outras sessões independentes.
- **0037 (entrega funcional):** launcher acionável e recuperação segura
  qualificados. O Plano 2 preserva o diagnóstico e o Plano 8 define as
  metas de memória nativa; a issue mantém seus critérios próprios de encerramento.

**Registro de 17/11/2026.** Bill decidiu separar a entrega funcional do
diagnóstico e correção de memória. Este desmembramento é documental. A
implementação funcional, a qualificação da instalação e a correção de
memória permanecem pendentes.

**Registro de 19/11/2026.** Com E0–E4 e E6 concluídas, a implementação
funcional no checkout está completa e qualificada em fixture; a candidata
registrada é a revisão `7392cde2d0` com o delta documental e de catálogo de E6.
A qualificação da instalação e a correção de memória permanecem pendentes,
nas instâncias do Plano 3 e do Plano 2. Nenhuma issue foi fechada: 0038, 0039 e
0040 seguem aguardando os critérios de instalação registrados em §6, e 0037
segue aguardando o diagnóstico de memória do Plano 2.

### Reconciliação desta execução — 2026-11-24

Reutilizada a evidência funcional das issues 0035/0036: parser, fluxos TUI e
servidor já passaram em fixture em 18/11; nenhuma alteração funcional nesses
fluxos foi necessária nesta rodada. `packages/opencode/test/session/prompt.test.ts`
passou com 69 testes e 1 skip após a correção de `time.completed` nas respostas
determinísticas de projetos, relevante também para a issue 0048. A qualificação
instalada continua pendente no Plano 3; nenhum runtime foi alterado.
