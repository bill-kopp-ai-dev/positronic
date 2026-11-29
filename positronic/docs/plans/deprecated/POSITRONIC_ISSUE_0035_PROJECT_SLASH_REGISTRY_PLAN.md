# Issue 0035 — Fluxos de projetos e registry autoritativo

> **Consolidado em 2026-11-17:** este registro foi substituído pelo [registro consolidado](../closed/POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md); as pendências estão em [F5](../closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md); suas pendências não foram consideradas resolvidas e as evidências históricas permanecem abaixo.


> **Revisão 2026-11-17 — [ADR 0057](../../decisions/0057-native-agent-runtime.md):** P0–P3 comprovadas nas fixtures documentadas. Falta qualificar `/projects-list` e `/project-open` na release nativa, incluindo operador local, erros e registry; os resultados Docker são históricos. Não instalar ou migrar HOME nesta revisão.


| Campo | Valor |
| --- | --- |
| Issue | [0035 — fluxos slash sem tools autoritativas](../../issues/closed/0035-project-slash-flows-run-without-authoritative-registry-tools.md) |
| Estado | **P0–P3 concluídas em fixture isolada; qualificação da instalação pendente** |
| Owner e decisor | Bill Kopp |
| Criado em | 2026-11-13 |
| Base da análise | `fd9b94f25a`; issue 0035 não rastreada no checkout |
| Registro técnico | Este plano; registrar aqui decisões, evidências, comandos e limites da execução |

## Execução vigente para o alvo nativo

- [ ] Qualificar listagem, abertura e erros em release nativa identificada, com registry real e autoridade local; confirmar isolamento e negação remota.
- [ ] Registrar evidência e reconciliar o fechamento das issues 0035/0036 somente após verificação correspondente.

As seções anteriores ao redirecionamento arquitetural, inclusive checklists de implantação OCI, são mantidas abaixo como evidência histórica; somente requisitos compartilhados compatíveis com as etapas acima permanecem aplicáveis.

## 1. Objetivo

Fazer `/projects-list` e `/project-open <name|key|absolute-path>` operarem sobre o registry da instância correta, com resultado e erros verificáveis, sem tratar o contexto injetado como resposta atual. Rejeitar argumentos inválidos de listagem antes de qualquer consulta. Esclarecer o alcance da seleção de projeto e manter autorização e leitura de Journal em suas próprias fronteiras.

Este documento planeja a solução; sua criação não autoriza implantação ou alteração do runtime operacional. A execução deve seguir a instrução de Bill aplicável, sem aceitações adicionais para decisões já autorizadas.

## 2. Diagnóstico e limites da evidência

- A issue relata ausência das tools na sessão afetada, listagem construída do contexto e aceitação de `*`. A captura retrospectiva da sessão original não está disponível, mas P0 capturou a instância Docker ativa e o seu toolset; a limitação não impede identificar a ausência estrutural do adaptador HTTP→tool.
- [Registry](../../../../packages/positronic-projects/src/registry.ts) implementa as operações; [capabilities](../../../../docs/reference/capabilities/project.md) descrevem contratos Effect; [HTTP](../../../../packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) declara identificadores OpenAPI. Nenhuma dessas definições, isoladamente, registra tools para um modelo.
- [Session tools](../../../../packages/opencode/src/session/tools.ts) compõe tools registradas e MCP. P0 confirmou que não há conversão das rotas HTTP de Projects em tools e que os seis MCPs conectados na instância ativa (`agentmail`, `khan-calendar`, `deep-research`, `notes`, `weather` e `osm`) não constituem uma bridge de Projects.
- [Templates](../../../../packages/opencode/src/command/template/positronic) orientam o modelo; [prompt.ts](../../../../packages/opencode/src/session/prompt.ts) substitui argumentos. A rejeição de argumentos de listagem depende atualmente da instrução, não de validação específica comprovada no roteamento.
- O [contexto global](../../../../packages/positronic-global-agent/src/service.ts) pode limitar itens, omitir campos e converter falha de listagem em lista vazia. Ele não é resultado verificável da consulta solicitada no turno.
- `list()` retorna itens com `summary` opcional ou `issue` e `projectRoot`; campos `createdAt` e `open` pertencem ao summary. A [ADR 0007 §6](../../decisions/0007-projects-registry.md) distingue seleção persistida do operador e seleção efetiva da sessão.
- `info` e `open` no handler HTTP mapeiam falhas para `InternalServerError`; fidelidade da mensagem e classificação no cliente exigem prova. `operator` na documentação não demonstra, sozinho, uma delegação restrita no runtime.

## 3. Escopo e invariantes

**Incluído:** diagnóstico da instância e do caminho de invocação; ligação suportada entre slash e registry; validação determinística de argumentos; apresentação fiel de dados, escopo e falhas; autorização de abertura; tratamento separado do Journal; testes e documentação dos contratos alterados.

**Excluído:** migração de HOME, capsules ou journals; mudança de layout do registry; ampliação de trust, permissões ou grant de Journal para contornar falhas; deployment, publicação ou alteração do estado real fora de autorização própria. Não editar registros privados de gestores ou expor credenciais.

Preservar `opencode serve` como autoridade, configuração e HOME existentes, identidade path-based e precedência da ADR 0007. Uma chamada CLI separada só serve se comprovadamente usa a mesma autoridade e semântica; não pressupor que seu processo compartilhe o estado em memória do servidor. Não criar uma ponte genérica OpenAPI→MCP como pré-condição.

## 4. Contrato pretendido

1. **Listagem:** sem argumentos não vazios, consultar o registry na autoridade adequada e apresentar todos os itens retornados. Para summary, usar `name`, `displayName`, `trust`, `open`, `createdAt`; identificar o escopo de `open`. Para item ilegível, apresentar caminho e `issue`, com campos desconhecidos explícitos. Lista vazia, item ilegível e falha da consulta são resultados distintos.
2. **Abertura:** resolver por nome, key ou path absoluto via `info`, depois chamar `open` com identificador resolvido estável; ambas operações já resolvem identificadores, sem criar uma chamada `resolve` adicional. Reportar confirmação retornada, path, trust e o efeito sobre a seleção do operador. Não prometer mudança da seleção efetiva de sessão que possui precedência própria. Tratar mudança ou desaparecimento entre `info` e `open` como falha real; não afirmar sucesso antecipadamente.
3. **Journal:** após abertura, usar somente leitura autorizada de list/index para o `projectKey` retornado. Se indisponível ou negada, informar abertura bem-sucedida e falha separada de Journal; não obter conteúdo por acesso indireto ao bundle nem iniciar journal ou goal.
4. **Erros:** distinguir entrada inválida, tool/serviço indisponível, transporte, permissão, projeto não encontrado e falha do registry quando a origem fornecer informação suficiente. Preservar a mensagem original quando disponível, sem inventar detalhes; se o transporte a perder, indicar essa limitação e corrigir a fronteira relevante. Não relatar chamada que não ocorreu.
5. **Autoridade:** `open` representa intenção explícita do operador. O caminho escolhido deve provar a origem e limitar a mutação ao fluxo autorizado, sem confiar em texto produzido pelo modelo como prova de autoridade. Não expor indiscriminadamente um endpoint de operador como tool com o mesmo privilégio.

## 5. Execução

| Etapa | Estado | Evidência e pendência |
| --- | --- | --- |
| P0 — Identificar o caminho real | Concluída | Checkout, instância Docker ativa, configuração por paths, autenticação, seleção, tools anunciadas e reprodução isolada foram verificados. A sessão histórica da issue não pôde ser recuperada, limitação registrada abaixo. |
| P1 — Escolher e fixar a fronteira | Concluída | Adaptador determinístico no servidor ativo; `open` exige o contexto em processo `ServerAuth.LocalOperator`. O attach HTTP comum falha fechado até que tenha canal local confiável próprio. |
| P2 — Implementar o fluxo | Concluída | O adaptador determinístico chama o registry da instância do turno antes de template/provider; `open` exige origem local, e Journal é informado separadamente. |
| P3 — Verificar e documentar | Concluída em fixture isolada | Integração HTTP real, seleção, autorização, Journal separado, falhas e argumentos inválidos foram exercitados; a instalação operacional permanece fora desta execução. |

### P0 — Identificar o caminho real — concluída

- [x] Registrar SHA, versão/identidade da instância, tipo de sessão/harness, HOME e projects configurados (somente paths necessários), e ferramentas anunciadas ao modelo; não registrar credenciais. Diferenciar checkout, build instalada e processo conectado.
- [x] Rastrear registro, seleção/permissões e eventuais plugins/MCPs até o provider. Conferir API publicada da **mesma** instância, adaptadores e filtros; não inferir descoberta de tools por operation ID.
- [x] Em fixture isolada, reproduzir `/projects-list *`, listagem sem argumentos e abertura por path, capturando chamadas efetivas, mensagens e efeitos. Se a sessão original não for reproduzível, registrar a limitação e não atribuir causa operacional específica.
- [x] Inspecionar o contrato de erro efetivamente transportado, autenticação HTTP, ator, e precedência em sessão global, sessão em capsule e fallback. Registrar causa confirmada e hipóteses descartadas neste plano.

### P1 — Escolher e fixar a fronteira — concluída

- [x] Comparar o caminho nativo de comandos determinísticos com tools tipadas já existentes ou adaptador específico, levando em conta descoberta, identidade da instância, autorização e preservação de erros. Reusar o serviço e padrões existentes; escolher a menor integração que satisfaça o contrato e registrar a escolha e seus motivos.
- [x] Definir onde argumentos são validados **antes** da consulta e como resultados estruturados chegam à apresentação. Uma instrução em prompt isolada não garante essa propriedade.
- [x] Definir o vínculo confiável entre a solicitação do operador e `open`; provar negação para chamada não autorizada e que entrada arbitrária de modelo não fabrica esse vínculo. Se as fronteiras existentes não permitirem isso sem alteração material de política, registrar a decisão necessária antes de ampliar autoridade.
- [x] Fixar representação tipada de erros e escopo de seleção de ponta a ponta. Se HTTP público mudar, atualizar schema e consumidores, gerar cliente com `bun run generate` em `packages/client`; nunca editar código gerado à mão. Atualizar ADR 0007 e documentação de capabilities somente se o contrato mudar.

**Decisão P1.** Os dois slash commands passam a ser adaptados de modo
determinístico pelo servidor que possui o registry: não são prompts para o
provider, tools do `ToolRegistry`, nem uma bridge genérica de OpenAPI/MCP.
Essa é a menor ligação que mantém a instância, HOME e `Projects.Service` que
efetivamente respondem ao turno. Expor `info`/`open` como tools daria ao modelo
um canal reutilizável de mutação; delegar a um CLI separado poderia atingir
outro processo ou outra configuração.

O adaptador será chamado antes de carregar template ou provider. `/projects-list`
aceita somente argumentos vazios/whitespace e executa `restore()` seguido de
`list()`; `/project-open` exige um único identificador não vazio, executa
`restore()`, `info()` e `open()` pelo `projectKey` retornado por `info()`.
Assim, a consulta e a mutação usam a mesma resolução e uma troca entre as duas
é um erro real, não uma confirmação antecipada. A apresentação recebe um
resultado estruturado do adaptador, preservando cada `ProjectListItem` (inclusive
`issue` e `projectRoot`) e o `ProjectSummary` retornado; ela não consulta o
contexto global como fallback.

`open` somente é aceito quando o handler da requisição carrega
`ServerAuth.LocalOperator`. Esse contexto é atribuído exclusivamente por
`Server.fetchLocal()` ao chamador em processo; não pode ser definido por
`CommandPayload`, header ou texto produzido pelo modelo. O HTTP attach comum,
mesmo autenticado, continua sem essa prova e deve receber o erro tipado
`operator-required`, sem chamar `info()` ou `open()`. A ferramenta/modelo não
receberá adaptador que construa uma chamada `session.command`, logo não pode
fabricar a origem apenas escolhendo argumentos. A prova de P3 deve cobrir tanto
o caminho local positivo quanto o attach negativo.

O contexto `LocalOperator` não atravessa a fronteira de processo. Portanto, um
cliente conectado ao servidor Docker por HTTP não ganha implicitamente esse
privilégio; P2 deve falhar fechado nesse modo. Um futuro canal remoto de
operador exigirá desenho próprio com prova não exposta ao agente e atualização
da ADR antes de ser aceito. O token em `$POSITRONIC_HOME/mcp/operator.token`
não é reutilizável aqui: ele foi criado para o gestor MCP, reside no HOME do
runtime e não prova por si só que a solicitação veio da interação do operador.

Os resultados e erros serão valores de domínio do adaptador: `invalid-input`,
`operator-required`, `registry` (com a mensagem/categoria original quando o
serviço a fornecer) e `journal` separado após uma abertura confirmada. A
seleção retornada é a seleção persistida do operador; o adaptador deve declarar
que a seleção efetiva do turno continua obedecendo à precedência da ADR 0007.
P2 decide se esse erro precisa entrar no schema HTTP público; se entrar, gera o
cliente de `packages/client` e não edita artefatos gerados.

### P2 — Implementar o fluxo — concluída

- [x] Implementar o caminho selecionado para list/info/open na autoridade apropriada, com restauração e escopo de seleção explícitos. Não desviar chamadas para o contexto global ou arquivos locais como fallback.
- [x] Aplicar validação determinística de argumentos de listagem antes de acesso ao registry; aceitar vazio ou whitespace e rejeitar qualquer token, inclusive `*`.
- [x] Preservar `summary`, `issue` e path dos resultados, classificar erros sem perder mensagens disponíveis e impedir alegações de sucesso sem resultado confirmado.
- [x] Ajustar templates e apresentação ao mecanismo realmente disponível; separar sucesso de abertura da leitura posterior do Journal. Preservar verificações de autorização do Journal.
- [x] Como fontes incorporadas foram modificadas, regenerar catálogo e manter a ADR 0007 como contrato da família.

### P3 — Verificar e documentar — concluída em fixture isolada

- [x] Testar por integração o caminho efetivo até o registry com HOME/projects temporários: lista vazia, múltiplos projetos, cápsula ilegível, campos e datas; resolução por nome, key e path; inexistente; abertura e persistência confirmadas.
- [x] Testar `*`, flags e outros tokens, inclusive whitespace: argumentos inválidos produzem erro e **zero chamadas** ao registry; validar também que a resposta não é produzida do contexto injetado.
- [x] Testar indisponibilidade, transporte, negação e falhas do registry com seus erros preservados quando disponíveis; testar autorização positiva e negativa de `open`, inclusive tentativa fora do fluxo do operador.
- [x] Testar precedência e apresentação: sessão global, sessão associada a projeto diferente e fallback persistido; demonstrar o que muda e o que continua selecionado. Testar abertura bem-sucedida seguida de Journal negado/indisponível e ausência de mutação de Journal.
- [x] Exercitar discovery e invocação no harness real escolhido, não apenas chamando o service diretamente. O teste usa o listener HTTP real e `Server.fetchLocal()` no mesmo grafo de serviços, com provider controlado para verificar a sequência.
- [x] Executar testes afetados dos diretórios de seus packages e `bun typecheck` nos packages alterados. Foram executados os testes HTTP, seleção e slash focados; `bun run check:arch`, `bun run docs:capabilities:check`, catálogo e `git diff --check` passaram.
- [x] Atualizar issue, plano e índice de planos; registrar evidência, escopo da seleção, limites de erros e status neste plano, sem duplicar relatório.

**Limite da verificação.** A P3 foi concluída contra fixtures isoladas com `Projects.Service` real, listener HTTP temporário, autenticação Basic, `Server.fetchLocal()` e diretórios temporários. Isso não qualifica a release instalada nem reinicia o serviço operacional; essa etapa exige autorização e procedimento de release separados.

## 6. Critérios de conclusão

- [x] Causa da sessão original demonstrada ou limitação documentada; mecanismo e identidade da instância para o fluxo corrigido comprovados.
- [x] Ambos os fluxos usam fonte autoritativa; ausência ou falha é explícita, sem inventário substituto apresentado como resultado. Itens ilegíveis não desaparecem.
- [x] Qualquer argumento de listagem é rejeitado antes da consulta; abertura por nome/key/path faz `info` e `open`, preserva erros disponíveis e aplica somente a autoridade apropriada.
- [x] Seleção persistida e seleção efetiva são apresentadas conforme a ADR; resultado de Journal não mascara resultado de abertura.
- [ ] Testes P3 e checks aplicáveis passam; contratos, geração, catálogo e ADR são atualizados quando exigidos. Issue só é encerrada com evidência correspondente, distinguindo verificação em fixture de instalação real.

## 7. Qualificação operacional e rollback

A execução deste plano não inclui instalar ou reiniciar o serviço real. Se implantação for posteriormente autorizada, identificar deployment ativo e baseline de versão, saúde, conexões e sessões; seguir o procedimento específico ao deployment vigente e preservar HOME/configuração. Validar os dois fluxos na instância nova e registrar identidade e resultados sem secrets. Não aplicar automaticamente o procedimento nativo a uma instalação OCI.

Em falha antes da implantação, reverter apenas o delta da implementação e manter issue aberta. Após implantação autorizada, restaurar a release anterior por seu procedimento e backup, verificar saúde e conexões e registrar qualquer efeito já persistido; rollback de código não desfaz automaticamente seleção de projeto. Não apagar ou migrar dados para facilitar a recuperação.

## 8. Histórico

- 2026-11-13: plano criado a partir da issue e análise do checkout. A execução P0–P3 posterior substitui o estado inicial desta entrada.
- 2026-11-13: Bill autorizou a execução P0–P3. Checkout `fd9b94f25a58924f76a89ba7555493cf69d49212`; Bun 1.4.4. A sessão original, versão instalada e toolset efetivo não foram capturados, portanto sua causa específica permanece desconhecida.
- P0: o caminho da TUI envia `session.command` ao servidor; o handler delega a `SessionPrompt.command`. Esse endpoint não verifica uma identidade distinta para operador e agente. A autenticação genérica permite credenciais válidas e, em certas configurações, acesso sem credenciais; o handler HTTP de `project.open` chama o serviço sem controle adicional específico de operador. O próprio código documenta esse HTTP como entrada de operador, mas a documentação não prova que uma chamada originada por um processo do agente possa ser distinguida. Erros de `info`/`open` são convertidos em `InternalServerError` sem mensagem original. Não se verificou a instância operacional nem se alterou seu estado.
- P1: expor `open` como tool genérica ou executar qualquer `session.command` autenticado como prova de intenção do operador não demonstraria a negação requerida para chamadas arbitrárias do modelo. É necessária uma fronteira confiável de origem ou uma decisão explícita sobre o modelo de autoridade existente; não foi ampliado o privilégio. O plano permanece aberto, inclusive a escolha do mecanismo final para listagem e abertura.
- P2 parcial: `SessionPrompt.command` rejeita argumentos de `/projects-list` antes de carregar template ou chamar o modelo. Templates instruem a declarar indisponibilidade e não substituir respostas por contexto; isso é mitigação probabilística, não a integração autoritativa. Seleção e falha de Journal são descritas separadamente. Sem alterações no registry ou autorização.
- P3 parcial: `bun test test/session/prompt.test.ts -t 'projects-list rejects arguments'` em `packages/opencode`: passou, exercitando `*`, flag, texto, quebra de linha e whitespace, com zero chamadas ao modelo nas entradas inválidas. `bun typecheck` no mesmo pacote: passou. O teste não prova consulta ao registry, apresentação pela TUI, autenticação ou Journal. A issue continua aberta; os demais testes P3 continuam pendentes.
- Catálogo regenerado com `python3 positronic/scripts/positronic-fork.py catalog`; `bun run check:arch` e `git diff --check` passaram após sua conclusão. Uma primeira execução concorrente do check observou o catálogo em atualização e falhou por checksum; a execução sequencial passou.
- 2026-11-13 — P0 concluída. Checkout: `d0748208cd`; instância conectada: Docker `positronic-agent-server-1`, imagem `0.1.0-dev.f09a5cdfbbfc.dirty.d027147f21d6` (`f09a5cdfbbfc`), publicada em `127.0.0.1:4196`; portanto checkout e runtime não são a mesma build. Configuração efetiva, sem segredos: HOME `/home/bill/.positronic`, projects `/home/bill`, config OpenCode versionada em `positronic/opencode.example.jsonc`. O broker nativo está inativo; os serviços Docker de agente e executor estão ativos.
- 2026-11-13 — P0 confirmou a causa imediata. A API HTTP Projects está registrada em `PositronicApi`, mas `ToolRegistry` monta somente built-ins, plugins/config e tools MCP; não há adaptador de rotas OpenAPI/HTTP de Projects para `ToolRegistry`. Na instância ativa, `GET /experimental/tool/ids` autenticado não retornou IDs de Projects, e `GET /experimental/tool` para o modelo/harness ativo retornou lista vazia após filtro por `project|positronic`. Os MCPs conectados são `agentmail`, `khan-calendar`, `deep-research`, `notes`, `weather` e `osm`; nenhum é uma bridge de Projects. Sem autenticação, o discovery retornou `401`.
- 2026-11-13 — P0 também observou a fonte e os erros reais. `GET /experimental/positronic/projects` autenticado retornou 15 itens, em duas formas (`summary` ou `issue` com `projectRoot`); consulta de identificador inexistente retornou somente `{ "_tag": "InternalServerError" }`, confirmando que `asInternal` elimina a mensagem original. A política HTTP aceita credencial de servidor ou bearer válido; não há sinal de origem operador/agente nessa chamada. ADR 0007 §6 e `selection.test.ts` confirmam a precedência capsule da sessão → env → seleção persistida, isolada por `withSession`.
- 2026-11-13 — Reprodução isolada: `bun test test/session/prompt.test.ts -t 'project slash commands reach the provider without project registry tools'` em `packages/opencode` passou. `/projects-list *` continua rejeitado antes do modelo pelo teste anterior; `/projects-list` vazio e `/project-open /tmp/issue-0035-project` enviaram seus templates ao provider simulado, cada qual sem tool de Projects e sem `tool` part persistida. A sessão histórica da issue não pode ser reaberta retroativamente; a causa acima foi confirmada tanto no runtime ativo quanto no harness controlado.
- 2026-11-13 — P1 concluída. Foram comparadas três opções: templates/tools do modelo, CLI separado e adaptador determinístico no servidor ativo. A primeira não fornece ferramenta nem prova de origem; a segunda pode consultar outra instância/configuração. Foi escolhido o adaptador determinístico, antes do provider, ligado a `Projects.Service` na instância do turno. `list` é leitura estruturada; `open` é `restore → info → open(projectKey)` e somente aceita `ServerAuth.LocalOperator`.
- 2026-11-13 — A fronteira reutiliza `Server.fetchLocal()`/`ServerAuth.LocalOperator`, já usada para mutações confiáveis de Harness. `CommandPayload`, HTTP auth genérica e instrução do modelo não podem criar esse contexto. Attach HTTP normal deverá falhar fechado como `operator-required`; o token MCP não é uma prova apropriada porque pertence a outro contrato e fica no HOME do runtime. ADR 0007 registra a decisão. A autorização administrativa Docker da ADR 0055 significa que esta fronteira não é uma contenção contra um agente host-administrador; ela impede delegação acidental pelo fluxo normal de tools/modelo e preserva a intenção explícita da interface confiável.
- 2026-11-13 — P2 concluída. `SessionPrompt.command` intercepta `/projects-list` e `/project-open` antes de carregar template ou provider. A lista executa `restore() → list()` e persiste o resultado estruturado integral; a abertura, após o handler anexar a prova interna de `LocalOperator`, executa `restore() → info(identifier) → open(projectKey)`. O handler converte `ProjectSlashError` em erro HTTP tipado, sem aceitar o marcador pelo payload. Após `open` confirmado, `JournalAccess.noteList(projectKey, { limit: 1 }, { invoker: "operator" })` produz um estado separado; falha de Journal não reverte nem mascara a abertura. `ProjectSlashError` preserva `invalid-input`, `operator-required` e `registry` com mensagem disponível. Nenhum schema de payload foi ampliado; o schema de erro público foi gerado em `packages/client`. Checks: `bun test test/session/prompt.test.ts` em `packages/opencode` (68 pass, 1 skip), teste focado dos três casos slash (3 pass), `bun typecheck` em `packages/opencode` e `packages/client`, `bun run check:arch`, `bun run docs:capabilities:check` e `git diff --check` passaram; catálogo regenerado. Essas fixtures cobrem o adaptador e não encerram P3, que ainda requer integração real, transporte local/attach e instalação.
- 2026-11-13 — P3 concluída em fixture isolada. `bun test test/server/httpapi-project-slash.test.ts` passou (4 testes, 35 expectativas), cobrindo listener HTTP real, registry com múltiplos projetos e cápsula ilegível, argumentos inválidos, attach remoto negado, caminho local autorizado, resolução por nome/key/path e inexistente. `bun test test/selection.test.ts` passou (17 testes, 52 expectativas), cobrindo precedência de sessão, env e seleção persistida. O teste focado de prompt passou (3 testes, 19 expectativas), incluindo erro de transporte preservado como `ProjectSlashError` sem chamada ao provider. A correção de fronteira em `failProjectSlash` usa `Effect.fail` para manter erros tipados no middleware HTTP, evitando conversão acidental em 500. `bun typecheck` em `packages/opencode`, `bun run check:arch`, `bun run docs:capabilities:check`, catálogo e `git diff --check` passaram. A instalação operacional não foi alterada nem reiniciada; a issue continua aberta até essa qualificação separada.
