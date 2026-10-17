# Estado de desenvolvimento do <positronic>

- **Data da auditoria:** 2026-10-12
- **Base:** checkout local de `alternative-positronic`, incluindo o submódulo `source/opencode/`; documentação em `positronic/docs/`.
- **Método:** leitura dos planos F0–F3, planos paralelos, ADRs, issues, contratos e registros de execução; confronto pontual com packages, CLI, servidor e TUI. Esta auditoria é estática: não executou a suíte, instalador nem smoke operacional.

**Atualização:** o texto da auditoria abaixo preserva o baseline anterior.
Memory/Dream/Explorer foram posteriormente implementados e verificados no
[fechamento MD0–MD7](POSITRONIC_MEMORY_DREAM_EXECUTION_2026-10-12.md);
veja a atualização ao final deste documento.

## Resumo executivo

O <positronic> é um fork funcional do OpenCode para uso local: há serviços persistentes, CLI, API HTTP e rotas TUI para projetos, journal, goals, schedules, policy, skills, MCP, memória, Dream, agente global e heartbeat. Há **11 packages `positronic-*`** no fork, incluindo o heartbeat acrescentado depois dos planos F0–F2. A documentação analisada compreende **93 arquivos**: 35 em `plans/`, 23 em `decisions/` (20 ADRs numeradas, duas variantes da 0004 e o índice), 16 em `capabilities/`, dez issues, cinco documentos TUI e quatro arquivos nas demais seções.

**F0/F1:** entregas estruturais e funcionais implementadas, embora partes do texto de F1 descrevam um baseline antigo. **F2:** implementação substancialmente entregue, mas seu Definition of Done operacional permanece quase todo desmarcado; não se deve confundir código existente com todos os cenários de aceitação executados. **F3:** parte do scaffolding e dos mecanismos de acesso remoto surgiu antecipadamente; a distribuição e a operação como produto ainda não foram entregues. Trabalhos paralelos de Projects, Skills, MCP, Schedules e Heartbeat avançaram significativamente além dos planos de fase.

## Estado por fase

| Fase | Evidência presente | Limite atual |
|---|---|---|
| F0 | Infraestrutura de fork, ADRs iniciais e scripts em `positronic/scripts/`; [validação histórica](../plans/closed/POSITRONIC_F0_VALIDATION.md). | A afirmação de "zero drift" é um registro da F0, não descreve o fork atual. |
| F1 | Packages de Projects, Journal, Goal, Schedule, Policy e Global Agent; rotas em `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`. O loop de schedules é montado no servidor (`server.ts`) e chama `dispatcher.tick` em `schedule/runtime.ts`. | O [plano F1](../plans/closed/POSITRONIC_F1_EXECUTION_PLAN.md) (arquivado em 2026-10-17 com pendências delegadas) ainda marcava loop e TUI como pendentes no texto histórico. `wake_session` funciona no adaptador; `notify_only` e `run_skill` retornam `skipped` por falta de adaptadores de runtime. |
| F2 | Packages MCP, Skills Workshop, Memory Graphify e Memory Explorer; Global Agent expandido; Dream, rotas Positronic em `packages/tui/src/feature-plugins/positronic/` e rebranding. | O [DoD F2](../plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md#definition-of-done-f2) (arquivado em 2026-10-17 com pendências delegadas) mantém desmarcados smokes com MCPs reais, skill aprovada, contexto de memória populado, Dream demo, audit abrangente e check global. O [índice](../plans/README.md) agora diz "pendências delegadas". |
| F3 | Runtime de paths, templates, criação/clone de projetos, seed de skills no launcher dev, tokens com rate limit e auditoria. | O [plano F3](../plans/POSITRONIC_F3_EXECUTION_PLAN.md) continua esboço: não há instalador Positronic distribuível, unit systemd do produto, release assinado, marketplace público, site próprio nem `doctor`/backup-restauração do produto. |

## Trabalhos paralelos já executados

### Projects e experiência local

- [`@positronic/projects`](../../../source/opencode/packages/positronic-projects/src/registry.ts) oferece criação, abertura, clone, análise e exclusão; o CLI em [`positronic-projects.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-projects.ts) expõe `projects clone`, `projects delete`, `--skip-bootstrap` e `--bootstrap-only`. O [plano de clone](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) ainda diz *planning* e o [de delete](../plans/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) ainda diz *proposta*: **esses status não refletem a implementação atual**.
- Exclusão tem endpoint HTTP e confirmação por nome digitado na [TUI Projects](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/confirm.tsx). É mais restritiva que o desenho inicial de confirmação `y/n` do plano antigo. Não propor sua implementação novamente sem conferir o contrato atual e seus testes.
- O scaffold de cápsula, o caminho padrão `$HOME/Projects/<nome>`, o `git init` e o bootstrap interativo constam nos [planos Projects](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md), [path](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md), [Git](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md) e [interativo](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md). Templates de identidade, projeto e skills (`skill-creator`, `project-bootstrap`) já estão em `positronic/share/templates/`.
- O [plano geral de Projects](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md#definition-of-done) (atualizado em 2026-10-17) tinha quatro itens; auditoria cruzada confirmou que **dois já estão entregues** (duplicidade `/projects` resolvida em 2026-09-23, persistência do active set em `state.json` desde F1.x) e **dois foram delegados** para o [PROJECTS_RESIDUAL_PLAN](../plans/POSITRONIC_CAPABILITY_PROJECTS_RESIDUAL_PLAN.md) (reconciliação com upstream como item R1, detecção de órfãos como item R2). A [TUI de Projects](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) registra v1 estável, com wireframes em `TUIs/`.

### Skills, Goals e Schedules

- F4 entregou hierarquia de Skills Global/Local, workshop e proteção de mutações globais; o [plano de execução](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) documenta saneamentos posteriores. O [refinamento visual](../plans/closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md) e o [Goal Workshop](../plans/closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) constam como executados.
- O [plano Skills Navigator v2](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md) (arquivado em 2026-10-17 como superado pelo F4 entregue em `/skill-workshop`) permanecia como rascunho sem aceite formal. Parte de suas lacunas antigas **já aparece no código atual**: `skills/layout.tsx` chama `$EDITOR` e implementa ações de conflito `reload`/`keep draft`; `skills/edit.tsx` mostra as duas versões. Não tratar "falta editor" como fato atual sem nova verificação comportamental.
- O [Schedule Workshop](../plans/closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md) foi implementado e ganhou aba Heartbeats. A [remoção de criação/autorização na TUI](../plans/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) também está no código: [`schedules/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts) usa `a` para visualizar grants e não oferece `n` para criar. CLI, slash e HTTP conservam criação. O smoke manual desse ajuste permanece pendente.
- [Pré-aprovação de schedules](../plans/closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) e [sessão global com `projectPath`](../plans/closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) foram implementadas; falta validação operacional real com permissões, execução e histórico. A verificação de sessão global está em [`schedule/runtime.ts`](../../../source/opencode/packages/opencode/src/schedule/runtime.ts).

### MCP, memória, agente e heartbeat

- O MCP vigente é o **broker local Positronic** da [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md): inventário v2, imagem Docker local, escopos Global/Local, configuração, gates de tools e gestão por CLI/HTTP/TUI. O [plano MCP](../plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e o [de transição de escopo](../plans/closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) registram implementação concluída, mas ainda pedem smoke real no bench para instalação, transição, reconexão e descoberta de tools. O [editor guiado](../plans/closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) registra testes e smoke isolado com Notes. O [bench Percival](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md) atesta execuções anteriores, não substitui o aceite da instalação v2.
- O [F5 Docker MCP Catalog/Gateway](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md), sua [migração](../plans/closed/POSITRONIC_F5_MIGRATION.md), o [contrato de substrato](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md) e a [TUI histórica](../plans/closed/POSITRONIC_MCP_TUI_SURFACE.md) devem ser lidos como histórico/experimentos, não como caminho de invocação a concluir automaticamente. A [revisão de estratégia](./POSITRONIC_MCP_STRATEGY_REVIEW_2026-10-01.md) é análise, não decisão vinculante.
- O [`GraphifyAdapter`](../../../source/opencode/packages/positronic-memory-graphify/src/graphify-adapter.ts) implementa CRUD local sobre `graph.json` no formato compatível com Graphify; [`sqlite-adapter.ts`](../../../source/opencode/packages/positronic-memory-graphify/src/sqlite-adapter.ts) é a alternativa SQLite. A [ADR 0014](../decisions/0014-memory-graphify.md) explica por que o CRUD **não usa API externa do Graphify**. Portanto "Graphify rodando" no DoD F2 exige explicitar se significa grafo compatível populado, serviço MCP externo ou ambos; não há prova de um daemon Graphify nesta auditoria.
- Identidade global, contexto e tokens estão em [`@positronic/global-agent`](../../../source/opencode/packages/positronic-global-agent/src/). O [plano de HOME](../plans/closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) registra runtime e launcher dev concluídos, com aceite do instalador adiado. O servidor possui auth HTTP/bearer e rotas WebSocket upstream; isso **não comprova** um cliente TUI remoto Positronic dedicado nem Web/PWA com todas as capabilities.
- O [heartbeat v1 por sessão](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md) foi substituído pelo [global v2](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md), com definição única por `POSITRONIC_HOME` (`GLOBAL_ID = "hb_global"` em `positronic-heartbeat/src/schema.ts`), loop no servidor e presets adaptados. O plano registra smoke em HOME temporário, mas não smoke num host remoto distinto. Dados v1 são preservados, não promovidos automaticamente.

## F3: o que falta entregar como produto

1. **Instalação e distribuição:** adaptar o [`install` upstream](../../../source/opencode/install) (ainda anuncia `APP=opencode` e `opencode.ai/install`) para artefatos Positronic, XDG sob `POSITRONIC_HOME`, scaffold idempotente de identidade e skills, ownership/permissões e testes pós-instalação. O [`positronic-dev.sh`](../../scripts/positronic-dev.sh) já isola XDG e semeia skills ausentes, mas é launcher de checkout, não instalador distribuível. Validar também o scaffold de projetos em HOME temporário e seus overrides.
2. **Operação headless:** criar/validar integração `systemd --user`, start/stop/status e logs operacionais previstos em F3.2. Não há unit Positronic versionada nesta árvore.
3. **Release e cadeia de confiança:** pipeline Positronic multi-arquitetura, tags próprias, assinatura, SBOM, publicação e atualização. O upstream possui workflow de publicação próprio; no superprojeto há apenas `.github/workflows/check.yml`.
4. **Ecossistema:** marketplace opt-in de skills e MCPs, catálogo público e imagens próprias assinadas. O inventário MCP **local** atual não é um catálogo público. A exigência de artefato OCI F5 no DoD F3 precisa ser revista à luz da ADR 0004-ter antes de assumir que permanece obrigatória.
5. **Clientes remotos:** demonstrar cliente TUI remoto autenticado e superfície Web/Mobile Positronic. Reusar e auditar auth/WS já disponíveis antes de projetar uma bridge nova; distinguir mecanismo de transporte existente de UX remota validada.
6. **Documentação e manutenção:** site público, `doctor`, export/import e migrações/restore com teste que cubra sessões, journals e grafos. Avaliar retenção/rotação do audit log.

## Aceites prioritários antes de declarar F2 encerrada

1. Executar o smoke MCP v2 na TUI e com imagens reais, incluindo instalação desativada, allowlist, transição Global/Local, revogação e reconexão; registrar evidência.
2. Executar schedule `wake_session` via `opencode serve`, com preapproval, `deny` explícito, retry/histórico e sessão global vinculada a `projectPath`. Não prometer execução de `notify_only`/`run_skill` até existirem adaptadores.
3. Reconciliar o DoD F2 com a arquitetura atual de memória e revalidar Dream, Skill Workshop, Memory Explorer, audit e testes focados; marcar somente cenários de fato demonstrados.
4. Exercitar em TUI real os fluxos de Skills, Projects, Goals, Schedule Workshop e Heartbeat, sobretudo ações destrutivas e editor externo; registrar ambientes e resultados.

## Dívida de documentação e cautelas

- [F1](../plans/closed/POSITRONIC_F1_EXECUTION_PLAN.md) e [F2](../plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md) (ambos arquivados em 2026-10-17 com pendências delegadas) misturavam estado de implementação atual com pendências e DoD antigos. O [índice de planos](../plans/README.md) foi atualizado para refletir a delegação.
- [Projects Clone](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) preserva status anteriores ao código (faltam endpoints HTTP `cloneProject`/`cloneProjectAnalyze`); [Projects Delete](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) (arquivado em 2026-10-17, **100% implementado** no audit cruzado) e [Skills Navigator v2](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md) (arquivado em 2026-10-17 como superseded) descrevem baseline de checkout anterior. Revisar diffs de requisitos e implementação antes de atribuir trabalho.
- O [índice de ADRs](../decisions/README.md) aponta `0020` como próximo número livre embora a [ADR 0020](../decisions/0020-schedule-run-authorization.md) exista; o próximo número sequencial seria `0021`. A [arquitetura](../ARCHITECTURE.md) ainda descreve status de 2026-09-19 e algumas rotas históricas.
- Os documentos em [`capabilities/`](../capabilities/README.md) descrevem principalmente contratos TSDoc, não evidência de roteamento ou execução. Não inferir tool invocável, endpoint ou teste E2E apenas pela presença de uma tag `@capability`.
- As [issues 0001–0010](../issues/) registram correções e decisões, mas 0007 ainda ressalva triggers alternativos, 0008 carece de smoke operacional e 0009 não conclui a causa exata de um run histórico. Os documentos de `reference/` e `research/` são contexto de projeto, não entregas executáveis.

**Critério de leitura:** "implementado" significa presença de código e integração identificável; "verificado" exige teste ou smoke registrado; "produto distribuível" exige installer/release/operação testados. Este relatório não substitui esses aceites.


## Atualização após execução Memory + Dream (2026-10-12)

As lacunas Memory/Dream/Explorer descritas nesta auditoria foram tratadas no
[fechamento MD0–MD7](POSITRONIC_MEMORY_DREAM_EXECUTION_2026-10-12.md), com 238 testes
na matriz focada, smokes Graphify/SQLite, TUI via HTTP em HOME distinto e capturas
120×40/80×24. O relatório registra os contratos da ADR 0021 e as limitações
remanescentes, incluindo cross-host não disponível e legado sem revisão.
O restante desta auditoria conserva o baseline anterior à implementação.
