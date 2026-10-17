# Revisão de F3 contra os planos arquivados

- Data: 2026-10-17.
- Escopo: 50 documentos em `positronic/docs/plans/closed/`, incluindo planos,
  validações e relatórios, comparados com o [plano F3](../plans/POSITRONIC_F3_EXECUTION_PLAN.md).
- Método: leitura de status, contratos, registros de execução, aceites e
  fechamento residual; confronto com a precedência dos ADRs já registrada em F3.
- Evidência: resultados citados são das execuções anteriores. Esta revisão é
  documental, sem nova execução de runtime, acesso ao HOME real ou liberação de gates.

## Critério de leitura

Estar em `closed/` não significa que todos os checkboxes são aceites de produto.
O diretório inclui contratos substituídos, registros parciais e um rascunho
funcional do Skills Navigator. As revisões normativas prevalecem nos contratos;
para entregas/pendências, o fechamento posterior explícito prevalece sobre o
cabeçalho e a lista de tarefas antigos. Resultado em fixture, resultado em HOME
real, publicação Git e distribuição de release são evidências distintas.

F3 incorpora código e assets já entregues, preserva seus contratos e executa
os aceites restantes da versão candidata. O residual arquivado transferiu
cinco unidades: R9, R10, R11.4, R12 e R13.1. F3A/F3B são gates adicionais
pós-instalação. R1/R2/R3′/R8/R14 e R13.2–R13.4 não retornam ao backlog.

## Matriz dos 50 documentos

| Registro de origem | Resultado documentado | Consequência para F3 |
|---|---|---|
| [Residual de capabilities](../plans/closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) | R1, R2, R3′, R8 e R14 fechados; R13.2–R13.4 resolvidos nos respectivos limites | Cinco unidades abertas transferidas para F3.0; F3A/F3B separados. Usar fechamento final, não totais das janelas anteriores. |
| [Agent Harness funcional](../plans/closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) | Implementado, validado em fixture e publicado; editor, CAS, lock, snapshots, HTTP e contexto V1/V2 | Empacotar fluxo existente e preservar configuração do editor. Loopback com cliente separado não fecha cross-host ou F3B. |
| [Agent Harness visual](../plans/closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_VISUAL_REFACTOR_PLAN.md) | Leitura/Fonte, índice, busca, navegação e responsividade entregues no workspace | Preservar UX; renderização e testes não certificam todos os temas/emuladores nem uma release instalada. |
| [HOME global](../plans/closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) | Runtime, templates, identidade e launcher entregues; histórico contém layouts já substituídos | F3B é o aceite restante pós-instalação; seguir provider Journal OKF e Memory global dos ADRs atuais. |
| [Goal Workshop](../plans/closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) | Oito épicos e hotfixes de criação/edição HTTP, CLI e fallback de projeto executados | Reusar Workshop por sessão; não recriar lifecycle, wiring ou listar goals de múltiplas sessões por inferência. |
| [Heartbeat global](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md) | GH0–GH6 entregues; disparo/restart em HOME temporário | Distribuir definição v2 e presets; isolamento por query foi simulado, sem host remoto separado. |
| [Heartbeat v1](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md) | Histórico substituído pela v2 global | Preservar dados v1 sem executar/converter; não restaurar API ou escopo por sessão. |
| [Presets Heartbeat](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md) | Presets entregues e adaptados à v2 global | OpenClaw 30m/Hermes 15m são escolhas editáveis, sem criação automática; restrições antigas por sessão são históricas. |
| [Movimentação de categorias Journal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | R14/DoD aceitos em fixture; Restore-first corrigido; regressão TUI completa verde no registro final | Não reabrir implementação/menu/aceite R14. Produção e G2 continuam separados. |
| [Journal Navigator UX](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_UX_PLAN.md) | UX1–UX6 implementados; evidência no relatório de execução | Documentar categorias sobrepostas, leitura, ações e saúde existentes; não criar editor factual humano. |
| [Journal principal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) | J-1–J-21 técnicos entregues; G5 em HOME isolado; exceção J-15.6 decidida como purge rejeitado | G2 em F3.0.5. G3/G4/G6 conservam condições de rollout/recuperação; não equivalem a 21 épicos por reimplementar. |
| [Broker MCP v2](../plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | E0–E4 entregues; v1/migrador/promoção/rollback Legacy removidos após reinstalação limpa | F3.0.1 cobre TUI real/fixture CI. Não distribuir migrador v1 nem ativar Gateway/Discover por repositório. |
| [Transições MCP](../plans/closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) | Preview/apply, backup/journal, idempotência/recovery e refreshKey entregues; smoke v2 dos quatro servidores registrado | Reusar serviços e UI; resta percurso TUI/fixture de F3.0.1, sem reabrir tools/list já comprovado. |
| [Memory + Dream inicial](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md) | MD0–MD7 executados; storage/superfície substituídos por MN e MG | Reusar mecanismos compatíveis; não reintroduzir migração experimental, Dream por projeto ou abas removidas. |
| [Memory global](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md) | MG0–MG6 concluídas; Graphify/SQLite, inicialização limpa e projeções autorizadas | Distribuir runtime atual; smoke integrado deve ser repetido com Bun fixado. Marco B de arquivos gerais continua separado; Docker/volume após estável. |
| [Workflow de navegação](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) | SW0–SW2/SW4 e seed/discovery entregues; template/deploy alinhados após MG6 | F3.0.4 cobre somente avaliação supervisionada real; não recriar skill ou correção de comandos. |
| [Memory Navigator MN](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md) | MN0–MN6 e correções de contexto/seleção executadas; contrato por projeto substituído por MG | Preservar transporte/lifecycle, com storage/autorização globais. Não importar grafos locais ou restaurar seleção como grant. |
| [Memory Navigator UX](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md) | Etapas 1–6 executadas; List/Graph, inspeção progressiva, ajuda, capturas e smoke HTTP/SQLite | Reusar UX e evidências isoladas; não prometer host remoto ou paridade Web. |
| [Clone de projetos](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) | Registry/CLI/análise/scaffold entregues; cabeçalho ~85% precede fechamento HTTP em R3′ | Considerar endpoints e confinamento entregues conforme residual; validação da candidata permanece própria. |
| [Paths padrão de projetos](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) | Resolver corrigido/testado; consulta read-only em HOME real registrada | F3A valida binário instalado; não repetir implementação ou mover projetos antigos. |
| [Delete de projetos](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) | Cabeçalho proposta antigo; implementação integral confirmada pelo residual e F1 | Empacotar delete existente. Não transformar o cabeçalho em backlog; preservação Journal segue contratos independentes. |
| [Git init em create](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md) | Implementado; Git fail-open, .gitignore, flags e testes | Git init default ligado, commit inicial opt-in; não modificar ~/.gitconfig. Reusar no scaffold F3. |
| [Bootstrap interativo](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md) | Skill/asset/template do slash e flags implementados; seed dev entregue | Empacotar templates/assets e validar /project-create instalado; não converter discovery em comando automático. |
| [Projetos geral](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) | Scaffold/persistência entregues; R1/R2 fecharam reconciliação e orphans posteriores | Reusar quatro itens concluídos; checkboxes antigas sem owner não reabrem R1/R2. |
| [Preapproval schedules](../plans/closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) | Cinco épicos entregues; grants/fingerprint/run context/retry/audit | F3.0.2 é ensaio integrado restante, com efeito real confinado e provider identificado. |
| [Schedule Workshop](../plans/closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md) | Workshop HTTP, edição por snapshot, histórico e Heartbeats entregues | Aplicar refinamentos posteriores: sem criação/edição de grants na TUI, Heartbeat global. |
| [Schedules: remoção de criação TUI](../plans/closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | SC0–SC3 entregues; a mostra grants salvos em leitura; n removido | Não restaurar wizard antigo. Smoke UX compõe F3.0.2; CLI/HTTP continuam responsáveis por criação/autorizações. |
| [Skills Navigator funcional](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md) | Rascunho v2 arquivado sem fechamento integral; registra baseline de rota e melhorias propostas | Não declarar todos os épicos executados nem promovê-los automaticamente a F3. Rota/conflitos requerem distinguir baseline e proposta. |
| [Skills F4](../plans/closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) | F4 entregue; oito gaps e bugs saneados; R8 fecha ADR/exit codes | Reusar service/CLI/HTTP/TUI. Dívidas de polimento e consolidação documental não são marketplace público implementado. |
| [Skills visual](../plans/closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md) | Refatoração visual concluída; rail, tabs, detalhe, confirmações e snapshots | Preservar visual entregue; não usar seu fechamento como prova de todos os épicos do rascunho funcional Navigator. |
| [Renomeação Workshop](../plans/closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) | CLI/vocabulário/global-skills/meta-skill e smoke de aprovação global/local concluídos | Leitura legada não exige migrador automático. Script de migração e flag experimental no plano B são hipóteses, não entregas F3 aceitas. |
| [F0 fundação](../plans/closed/POSITRONIC_F0_EXECUTION_PLAN.md) | Skeleton, ADRs, scripts e CI sanity entregues | Reusar engenharia; não repetir bootstrap de branches nem exigir igualdade atual com upstream. |
| [Validação F0](../plans/closed/POSITRONIC_F0_VALIDATION.md) | Aceite local do snapshot inicial; bun install/check não executados naquele relatório | Não usar como comprovação do build/runtime da candidata F3. |
| [F1 execução](../plans/closed/POSITRONIC_F1_EXECUTION_PLAN.md) | F1.1–F1.8 entregues; contexto/policy V2, goals, HTTP e schedules integrados | Substituir exemplos legados pelos follow-ups. Integração V2 já existe, sem nova camada a construir em F3. |
| [F2 execução](../plans/closed/POSITRONIC_F2_EXECUTION_PLAN.md) | F2.1–F2.8 entregues; DoD contém aceites de 12/10 anteriores a planos posteriores | Aprovação Workshop e Graphify/SQLite já têm evidência posterior; remoto/cobertura audit e validação da candidata conservam aceite próprio. |
| [F5 Catalog/Gateway](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) | Histórico parcialmente executado e substituído pela ADR 0004-ter | Dependência de catálogo F3, Gateway gate e migração F5 não integram caminho vigente. |
| [Migração F5](../plans/closed/POSITRONIC_F5_MIGRATION.md) | Preflight histórico, sem migração integral aceita; até comando migrate citado foi removido depois | Não publicar esse procedimento como upgrade atual. |
| [Substrato F5](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md) | Comandos/plugins locais verificados no host em 29/09 | Versões/plugins verificados não são dependências do broker v2 nem comprovam distribuição pública. |
| [Issue 0008 schedules globais](../plans/closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) | Guarda de sessão global/escopo e regressões entregues; smoke parcial posterior registrado | Aceite consolidado em F3.0.2, sem recriar runtime ou conceder permissões por projectID global. |
| [Issue 0011 skills/comandos](../plans/closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | Separação registry/ACP/HTTP/tool implementada e arquivada sem residual | Checkbox antigo de LLM controlado não gera novo gate; avaliação de workflow é F3.0.4. |
| [Projeção das notas importadas](../plans/closed/POSITRONIC_JOURNAL_IMPORT_MEMORY_REPAIR_PLAN.md) | Execução local em 16/10: 115/115 revisões synced, duas supressões; 117 documentos consistentes com estado atual | Não presumir Memory ainda toda pending nem repetir backfill. Sem backup legado/rollback demonstrado; G2 aberto e estado atual sujeito a nova inspeção autorizada. |
| [Journal J-16](../plans/closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md) | Tarefas/delegação/cadências, inventário/quota/skills e dispatcher privados entregues | Doctor/backup integral reusam primitivas. Automação opt-in e pending-agent não são síntese factual executada. |
| [Recovery Journal/Memory](../plans/closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | P1–P6 concluídos; diagnósticos, claim por ID, worker/reautorização e refresh TUI | Não reimplementar recovery ou reenfileirar por leitura; limite de correlação do HOME original não cria novo residual técnico. |
| [Execução UX Journal](../plans/closed/POSITRONIC_JOURNAL_NAVIGATOR_UX_EXECUTION_REPORT.md) | 62 testes, 37 snapshots; renderer real/HTTP sintético | Evidência visual existente; não equivale a operação sobre HOME de produção. |
| [Journal Stage II](../plans/closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) | Implementação privada; R11.1–R11.3 posteriores fecham restore/retract mecânico/HTTP apply | F3.0.3 exige composição MemoryAccess/worker de produção. Replay dry-run não é Reconciliation.apply. |
| [Percival Bench plano](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md) | Bench F2.1 executado; contratos v1/F5 no texto são históricos | Referência de ferramentas/imagens, sem restaurar registry v1 ou exigir registry OCI de localhost. |
| [Percival Bench execução](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md) | Quatro servidores chamados em sessão real em 30/09 sob F2.1 | Baseline histórico; usar smoke v2 posterior em R9 para runtime atual, sem confundir registry privado com catálogo público. |
| [Editor de setup MCP](../plans/closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) | Executado em 02/10; rede/mounts/discovery sobre rascunho/browser e smoke Notes | Reusar editor; tools inicialmente não marcadas, nenhuma tool salva é pending-tools, paths pertencem ao host broker. |
| [TUI MCP F5](../plans/closed/POSITRONIC_MCP_TUI_SURFACE.md) | Superfície read-only histórica substituída por gestão MCP v2 | Não restaurar Legacy/Catalogs/Profiles como caminho primário ou reconcile Gateway como requisito. |
| [Memory create vazio](../plans/closed/POSITRONIC_MEMORY_EMPTY_CREATE_FIX_PLAN.md) | Correção executada: grafo vazio publicado sem LLM; update no-op/recreate sem fontes preserva dados | Preservar semântica no storage global atual e validar pós-install sem exigir sessões prévias. |

## Divergências reconciliadas

1. **Projetos:** os cabeçalhos de clone (~85%) e delete (proposta), assim como
   checkboxes de reconciliação/orphans, precedem os fechamentos R1/R2/R3′ do
   residual. F3 reconhece a implementação e mantém regressão da candidata.
2. **Skills:** F4, renomeação, visual e separação skill/comando têm execução
   registrada. O rascunho funcional do Navigator não tem fechamento integral;
   citações a esse rascunho em planos executados não demonstram todos os seus
   épicos. Nenhum épico é promovido automaticamente a requisito de F3.
3. **Memory/Dream:** os contratos locais de MD/MN foram substituídos por MG.
   O Marco B de indexação geral de arquivos não foi entregue; `Origin.file`
   Journal é integração específica. Não anunciar indexação geral ou importar
   grafos experimentais por causa de exemplos antigos.
4. **Journal:** R11.1–R11.3 e R14 têm aceite posterior; restam composição de
   produção R11.4 e recuperação G2. A execução de 16/10 publicou 115 revisões
   importadas e manteve duas suprimidas, sem recriar documentos. Isso supera a
   afirmação histórica de que toda a importação continuava sem projeção, sem
   demonstrar rollback nem certificar o estado do HOME hoje. Os snapshots
   técnicos do repair não contêm corpos e não repõem o backup legado removido.
5. **Regressões:** a falha de asserção Schedule registrada em MN/MG e em
   etapas iniciais do Journal foi corrigida no Agent Harness; R14 registra
   posteriormente a TUI completa com 676 pass, 1 skip e 0 fail. O isolamento
   HTTP de policy/schedule foi corrigido em R10. Não carregar nenhuma dessas
   falhas como exceção permanente no gate F3.
6. **MG6/Bun:** permanece documentado o smoke integrado
   `tests/integration/memory-dream-smoke/run.ts` interrompido com Bun 1.4.2,
   quando o projeto fixava 1.3.14. Repetir na validação da candidata com a
   versão fixada, identificando revisão/versão/resultados. MG6 continua
   concluída nos limites registrados; Docker/volume segue pós-estável.
7. **MCP:** F5/migração/TUI do Gateway e o bench v1 não definem o runtime
   atual. O editor de setup, broker v2, transições e smoke v2 já existem;
   faltam fixture CI sem credenciais e percurso TUI real de F3.0.1.
8. **Operações:** existem inventário, export/backup Journal, reconcile,
   projection-repair e inspeção de tarefas. F3 ainda deve entregar doctor e
   recuperação integral coordenada; não basta renomear primitivas de um domínio
   ou copiar Markdown. Retenção/purge seguem a ADR 0030.

## Rastreabilidade dos aceites restantes

| Aceite em F3 | Origem e limite |
|---|---|
| F3.0.1 / R9 | MCP v2 + transições + smoke Percival v2; falta TUI completa/fixture CI |
| F3.0.2 / R10 | Issue 0008 + preapproval + remoção de criação/grants TUI; falta corrida A/B única |
| F3.0.3 / R11.4 | Stage II; cinco entradas/replay já exercitados com adapter injetado, falta MemoryAccess/worker de produção |
| F3.0.4 / R12 | Workflow skill SW3.1; seed/discovery não comprovam uso semântico por LLM real |
| F3.0.5 / R13.1 | Journal/G2; importação e repair locais não demonstram backup/rollback completo |
| F3A | Paths/projetos; depende de installer candidato e HOME real autorizado |
| F3B | HOME/Agent Harness; depende de launcher instalado, preservação e dez observações |
| Validação da candidata | Versão Bun fixada, smoke integrado pendente e regressão dos contratos distribuídos |
| Rollout/operações | Gates aplicáveis Journal e restauração integral G6, sem reabrir purge ou épicos implementados |

A revisão alterou F3 e registrou esta matriz. Os arquivos históricos conservam
seus registros; nenhum status de execução foi alterado apenas por inferência.
