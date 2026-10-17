# Plan — Capability residuals: `project.*` + `skill.*` + `mcp.*` + `schedule.*` + `journal.*` + `agent.*` (F1.x / F4.x / F5.x / J-1..J-21)

- **Status:** em execução — R1 e R8 concluídas em 2026-10-17; demais entregas abertas
- **Date:** 2026-10-17
- **Owner:** `@positronic/projects` + `@positronic/skill-workshop` + `@positronic/mcp-docker` + `@positronic/schedule` + `@positronic/journal` + `@positronic/memory-graphify` + `@positronic/global-agent` + colaboradores por item
- **Capability namespaces:**
  - `experimental.positronic.project.*`
  - `experimental.positronic.skill.*` (`workshop.*` + `manage.*`)
  - `experimental.positronic.mcp.*`
  - `experimental.positronic.schedule.*`
  - `experimental.positronic.project.journal.note.*`
  - `experimental.positronic.project.journal.source.{commit,retract}`
  - `experimental.positronic.project.journal.reconcile` (já existente no serviço; identificador OpenAPI atual sem `project`, a alinhar em R11.3)
  - `experimental.positronic.agent.identity.{read,edit}`
  - `experimental.positronic.agent.harness.{read,write}`
- **ADRs vigentes:**
  [0004-ter — MCP local broker](../decisions/0004-ter-mcp-local-broker.md),
  [0007 — Projects registry](../decisions/0007-projects-registry.md),
  [0010 — Schedules](../decisions/0010-schedules.md),
  [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
  [0013 — Skill workshop](../decisions/0013-skill-workshop.md),
  [0017 — Global Agent runtime](../decisions/0017-global-agent-runtime.md),
  [0018 — Skill management](../decisions/0018-skill-management.md),
  [0019 — Heartbeat global](../decisions/0019-heartbeat.md),
  [0020 — Schedule run authorization](../decisions/0020-schedule-run-authorization.md),
  [0022 — Global memory evidence](../decisions/0022-global-memory-evidence.md),
  [0023 — Journal OKF foundation](../decisions/0023-journal-okf-foundation.md),
  [0024 — Journal memory source](../decisions/0024-journal-memory-source.md),
  [0026 — Journal maintenance policy](../decisions/0026-journal-maintenance-policy.md),
  [0027 — Journal cadence / disk](../decisions/0027-journal-cadence-disk.md),
  [0028 — Journal operational contract](../decisions/0028-journal-operational-contract.md),
  [0029 — CLI exit code preservation](../decisions/0029-process-exitcode-preservation.md)
- **Capability documents:**
  [`../capabilities/agent.md`](../capabilities/agent.md),
  [`../capabilities/mcp-docker.md`](../capabilities/mcp-docker.md),
  [`../capabilities/project.md`](../capabilities/project.md),
  [`../capabilities/schedule.md`](../capabilities/schedule.md),
  [`../capabilities/skill-workshop.md`](../capabilities/skill-workshop.md),
  [`../capabilities/skill-manage.md`](../capabilities/skill-manage.md),
  [`../capabilities/skills.md`](../capabilities/skills.md),
  [`../capabilities/journal.md`](../capabilities/journal.md)
- **Planos de origem (arquivados em `closed/`):**
  - [PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) — itens 3 e 4
  - [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) — HTTP gaps (R3' = antigos R3-R6 consolidados)
  - [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) — smoke F3 (F3A = antigo R7)
  - [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) — arquivado sem delegação (100% implementado)
  - [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — ADR 0029 aceita + regressão de exit code em R8
  - [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — aceite operacional (R9)
  - [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) — `tools/list` 3 servidores + reconexão (R9)
  - [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) — smoke externo (R10)
  - [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) — smoke TUI (R10)
  - [SCHEDULE_PREAPPROVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) — smoke holístico grants (R10)
  - [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) — restore/apply/piloto (R11)
  - [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) — arquivado sem delegação (issue 0013; 100% implementado; limit documentado refere-se a HOME real isolado do operador)
  - [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) — SW3.1 agente-evaluation (R12)
  - [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — gates G2/purge/retenção (R13); importação e integridade das 117 resolvidas localmente, sem atestar revisão semântica humana
  - [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) — D.6 + regressão completa + verificações globais concluídos em R14
  - [GLOBAL_AGENT_HOME_PLAN](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) — smoke pós-instalador F3 (F3B = antigo R15)

## Contexto e motivação

Auditoria cruzada realizada em 2026-10-17 contra o código real do submódulo
(`positronic-projects/` com 125 testes verdes, `positronic-global-agent/`,
`positronic-mcp-docker/`, `positronic-skill-workshop/` com 40 testes
verdes, `packages/opencode/test/server/positronic-skill.test.ts` com 25
pass / 59 expect, `packages/tui/test/.../skills-wireframes.test.tsx` com
17 pass / 17 snapshots) consolidou inicialmente seis planos.
As contagens deste contexto são registros das auditorias anteriores, não
resultados de uma nova execução integral. A tabela foi ampliada posteriormente:

| Plano de origem | Estado pós-auditoria |
|---|---|
| [PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) | 3 de 4 itens resolvidos (duplicata `/projects`, persistência `state.json` e reconciliação upstream R1); item 4 (`orphans`) permanece delegado a R2 |
| [PROJECTS_DELETE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) | 100% implementado; arquivado em 2026-10-17 |
| [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) | ~85% implementado; gaps HTTP documentados → **delegados aqui** |
| [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) | Runtime concluído; smoke pós-instalador delegado ao F3 → **delegado aqui** |
| [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | 100% implementado; smoke de descoberta coberto por `test/cli/acp/skills.test.ts`. Arquivado em 2026-10-17 **sem delegação**. |
| [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) | F4 concluído; ADR 0029 aceita e teste de regressão entregues em R8. |
| [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | v2 concluída; E0-E4 entregues (managed/HTTP/TUI 28+14+2 testes verdes, 4 endpoints `preview-apply` tipados); 1 item genuíno (aceite operacional ponta a ponta dos 4 servidores pela TUI real) → **delegado aqui** |
| [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) | implementação concluída; mecanismo `refreshKey` de atualização sem reinício implementado; 1 item genuíno (`tools/list` para AgentMail/Deep Research/Notes + reconexão em sessão ativa) → **delegado aqui** |
| [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) | Implementação 100% entregue (`runtime.ts:42` libera sessão global, log estruturado, 3 testes de regressão cobrindo global-aceita / outro-rejeita / deny-projeto); 1 item genuíno (smoke com ferramenta externa real em vez de `bash/pwd` local) → **delegado aqui** |
| [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Implementação 100% entregue (`bindings.ts` sem `n`, `a → grants`, modo `grants-view` + painel `grants-view.tsx`, `editSchedulePrompt` preservado, empty-state/footer/help alinhados); 1 item genuíno (smoke manual UX do fluxo `a` + edição + retry + delete na TUI real) → **delegado aqui** |
| [SCHEDULE_PREAPPROVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) | 5 épicos 100% entregues (fingerprint de grants, contexto Effect por run, `blocked` recuperável, retry explícito por `runID`, audit sem payload); 1 item genuíno (smoke holístico dos 6 cenários encadeados de grants/bloqueio/retry/audit com provider real) → **delegado aqui** |
| [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) | Restore e apply não-dry-run implementados/testados. R11 mantém alinhamento da identidade material, recovery Memory, aceite HTTP aplicado e pipeline integrada. Importação local autorizada já ocorreu; G2 completo continua aberto. |
| [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | Issue 0013 totalmente implementada (P1-P6 [x]); 263 testes verdes, 1.488 expectativas, 37 snapshots. Único limite documentado (correlação das notas Percival e cevap-unesp) refere-se ao **caminho do HOME isolado original**, não fornecido pelo relato — limit registrado, **não há pendência técnica a delegar**. Plano arquivado sem item R (paralelo a ISSUE_0011) |
| [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) | SW0-SW2 e SW4 concluídos; SW3 parcialmente (seed, descoberta, AUTOCOMPLETE, slash ausente); **item genuíno**: SW3.1 avaliação supervisionada de uso pelo agente (LLM real + projeto temp com nó/relação/Dream/journal/arquivo contraditório) → **delegado aqui** |
| [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) | Épicos implementados em fixtures; R13.2/R13.4 decididos pela ADR 0030. G2 completo permanece aberto em R13.1; R13.3 resolvido para importação/revisão local das 117. |
| [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | Runtime do menu `m`/confirm `MOVE` e Restore-first aceito em fixture HOME temporária; regressão TUI, matriz adversarial, snapshots e verificações globais concluídos em R14. Relatório: [POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17](../reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md). **R14 concluído; sem operação em HOME de produção.** |
| [GLOBAL_AGENT_HOME_PLAN](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) | Runtime final + identity + harness + templates + `positronic-dev.sh` + HOME real + cap doc implementados. 42 testes verdes / 234 expect / 0 fail no package `positronic-global-agent`; consumido em 3 lugares (`system.ts:85`, `system-context/positronic.ts:20`, `positronic.ts:347`). **Item genuíno**: smoke pós-instalador F3 do agente global em HOME real com 10 pontos de aceite (presença de `~/.positronic/{AGENTS.md, identity/{SOUL,USER}.md, policy.json, global-skills/<12 templates>}`, runtime isolado, prompt legado + V2 recebendo injeção `<positronic_global_agent>` em cada turno, HTTP rejeitando `writeSoul` sem `LocalOperator`, preservação de `~/.local/share/positronic`, `POSITRONIC_HOME=$HOME/.local/share/positronic` revertendo) → **delegado aqui** |

Os três planos com pendências remanescentes (`schedule.*`) foram
agrupados em **um único item R10** porque compartilham a mesma
fixture-base (sessão global + projectPath + grant aprovado) e porque
um único ensaio encadeado na mesma fixture exerce todos os caminhos
de uma vez. A auditoria anterior registrou 34 testes do package, 7 HTTP
e 13 da TUI. Essa cobertura não prova toda a composição; o histórico também
preserva falhas da execução HTTP conjunta que R10 precisa diagnosticar.

A consolidação de **`journal.*`** resultou em **2 itens remanescentes**
(R11/R13); o aceite do Navigator foi concluído em R14. Somam-se 1 item
**`skill.*`** (R12) e 1 plano arquivado sem delegação (issue 0013). Os 3 planos com
pendências remanescentes (`journal.*` ×2 + `memory-navigation` ×1) foram
agrupados porque compartilham a mesma fixture-base (HOME temporário,
renderer OpenTUI autenticado, Graphify + SQLite), LLM provider real
quando aplicável, e relatórios consolidados em `reports/`.

A consolidação de **`agent.*`** (R15) foi feita por último porque o
único item genuíno (smoke pós-instalador F3) só pode ser fechado
quando o instalador F3 existir. Toda a implementação runtime,
identity, harness, templates, cap doc e HOME real já está 100%
entregue e coberta por 42 testes verdes do package
`positronic-global-agent`.

**Atualização normativa da revisão final (2026-10-17):** as afirmações
históricas acima sobre ausência de conversão em HOME real e revisão pendente
das 117 entradas foram superadas pela autorização local da ADR 0023 e pelo
[relatório de importação](../reports/POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md).
As 117 entradas foram importadas e conferidas; isso não libera G2 completo,
não confirma replay Memory nem comprova revisão semântica humana individual.
O template atual de `memory-navigation-workflow` também já usa o grafo global
da ADR 0022, superando as expectativas de grafos locais do plano de origem.
Os critérios atuais dos itens abaixo prevalecem sobre os resumos históricos
e os planos arquivados, inclusive referências a `JOURNAL.md` e `memory.sqlite`
legados; a revisão atual não inspecionou nem alterou HOME real.

Os planos com pendências remanescentes foram arquivados em
`closed/` para reduzir ruído na raiz de `plans/`. Este plano concentra
as **11 entregas consolidadas neste plano**, equivalentes a **14 unidades de
acompanhamento** quando R13 é desdobrado em quatro. R1 está concluída e R13.3
já foi resolvido para a importação local documentada: restam **11 unidades
abertas**. F3A foi movida para o DoD do plano F3; F3B permanece neste plano
como aceite residual pós-instalador.

## Escopo

### Dentro

1. Reconciliação com `Project.Service` upstream (PROJECTS_PLAN item 3)
2. Capability `experimental.positronic.project.list.orphans` (PROJECTS_PLAN item 4)
3. Parity HTTP de `clone` e `clone/analyze` (**R3'** = antigos R3+R4+R5+R6 consolidados num único PR; PROJECTS_CLONE_PLAN gaps 1-4)
4. ADR 0029 aceita para preservação de `process.exitCode` + regressão subprocesso (R8 concluída)
5. Smoke E2E MCP dos 4 servidores do Percival Bench sob broker v2 em sessão Positronic ativa (consolidado de MCP_PLAN §8 e MCP_SCOPE_TRANSITION_PLAN §7; bench F2.1 anterior preservado como evidência histórica)
6. Smoke operacional ponta-a-ponta dos 3 planos de schedule (ISSUE_0008, SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL, SCHEDULE_PREAPPROVAL) num único ensaio encadeado em fixture com grant `bash`-externo observável
7. Aceite integrado da pipeline Stage II do Journal: semântica de restore/evidência, recovery da retração Memory, HTTP aplicado e pipeline/replay fora de ordem. `apply` e restore já existem; fixtures sintéticas não dependem do inventário das 117 entradas.
8. Avaliação supervisionada (LLM real + projeto temp com nó/relação/Dream/journal/arquivo contraditório) da skill `memory-navigation-workflow` deployada em HOME (SW3.1 do plano original)
9. Gates remanescentes do Journal: G2 completo por HOME e decisões de purge/retenção. R13.3 registra a importação local já autorizada e conferida; quota individual já é aprovada nas ADRs 0023/0027, sem hard limit conjunto.
10. Aceite completo do menu `m`/`MOVE` do Navigator (D.6 + regressão completa da TUI + verificações globais typecheck/capabilities/diff + cobertura adversarial completa §6.2 + cobertura visual completa §6.3) num único ensaio encadeado em fixture
11. Smoke pós-instalador F3 do agente global em HOME real (**F3B** = antigo R15; 10 pontos de aceite: AGENTS/SOUL/USER/policy.json; templates da release, 12 no baseline; runtime isolado; contexto global nos prompts legado e V2; autenticação e `LocalOperator`; preservação do estado antigo e limites do override de HOME)

### Fora

- Itens já concluídos nos planos de origem (itens 1 e 2 do PROJECTS_PLAN, todos os itens do PROJECTS_DELETE_PLAN, todos os componentes já entregues do PROJECTS_CLONE_PLAN, ISSUE_0011 inteiro, 8 gaps saneados do SKILLS_REFACTOR_EXECUTION_PLAN, todos os 6 P-items da issue 0013 com 263 testes verdes, **todos os 5 itens de implementação do GLOBAL_AGENT_HOME_PLAN com 42 testes verdes do package `positronic-global-agent`**).
- Implementação do instalador F3 em si (pertence ao [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)).
- Smoke de "carga via LLM stub" do ISSUE_0011 (P3 backlog, não genuinamente em aberto — teste determinístico já cobre).
- Smoke de `tools/list` para Khan Calendar do SCOPE_TRANSITION_PLAN §6 (já executado em 2026-10-02).
- Reimplementação dos mecanismos de schedule: sessão global, `a → grants` e `authorizationFingerprint` já existem, com baseline anterior de 54 testes (`34 + 7 + 13`). R10 mantém aceite operacional e diagnóstico da execução HTTP conjunta; a contagem histórica não dispensa esse diagnóstico.
- Implementação da skill `memory-navigation-workflow`: SKILL.md deployada em `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md` (0600, 100 linhas, `cmp` confirmou igualdade com template); discovery testada em 2 projetos; `available_skills` e tool `skill` expõem; sem slash automático (issue 0011 fechou). R12 é puramente o gap de avaliação supervisionada, não código.
- Reimplementação da pipeline Stage II (J-7.x, J-8.x, J-5.5) e do menu `m`/category-move: `JournalAccess`, `JournalSource.describeSource`, `JournalOutbox`, `MemoryJournalAdapter`, `Reconciliation`, `transitions.ts`, `move-panel.tsx` já existem. A auditoria anterior registrou **64 testes selecionados do package `positronic-journal` + 58 da TUI + 24 HTTP + 25 snapshots em 5 resoluções**. R11 e R14 preservam lacunas de contrato, integração e cobertura; correções identificadas no aceite devem ter escopo e evidências próprios.
- 21 épicos J-1..J-21 do plano Journal principal: 100% entregues conforme registros 8.1.1..8.1.14 do plano principal, validados por auditoria cruzada (seções 8.1.15..8.1.17). R13 é puramente gate humano, sem código novo.
- Correlação das notas Percival e cevap-unesp (issue 0013 §"Limite remanescente"): depende de caminho do HOME isolado original que não foi fornecido — limit documentado no plano arquivado, **não há item R correspondente**.

## Itens em aberto

### R1. Reconciliação com `Project.Service` upstream

**Origem:** PROJECTS_PLAN §"Mudanças propostas" item 3.
**Status:** concluída em 2026-10-17, após ratificação explícita do operador.
**Owner:** `@positronic/projects` + integração de contexto em `opencode`.

**Contrato ratificado:** seleção efetiva por execução Effect, com ordem
`sessão > OPENCODE_PROJECT válido > state.json válido > nada`.
Sessão no HOME global e escopo global explícito selecionam nenhum projeto.
Env inválido gera aviso sem expor o valor e permite tentar o estado.
A revisão normativa da
[ADR 0007 §6](../decisions/0007-projects-registry.md#6-active-project-tracking)
**supersede** a precedência anterior `estado > env > nada` para contexto;
a seleção persistida do operador permanece separada dos snapshots de sessão.

**Entregas:**

- [x] Hook V2 identificado e integrado em
      `opencode/src/system-context/positronic.ts`, no callback
      `registerTurn().load(input)` que recebe `session.location.directory`.
- [x] Precedência e isolamento ratificados pelo operador nesta execução e
      registrados formalmente na ADR 0007 §6.
- [x] `RegistryImpl.withSession(placement, effect)` implementado com
      `Context.Reference` Effect, indexada pela instância do registry.
      `opened()`/`restore()` e os indicadores `open` de `info()`/`isOpen()`/
      `list()` refletem a seleção do turno, sem sobrescrever outra sessão.
- [x] Mapeamento de capsule/subdiretório mantém o confinamento a filhos
      diretos de `Projects/`; valida caminho real, capsule e symlinks de raiz.
      Capsules aninhadas não viram projetos registrados.
- [x] Worktree externo mapeado somente pelo `commonDirectory` Git
      (`vcs.store`) fornecido pelo resolver upstream e correspondente ao
      `.git` de uma capsule validada. Clones com o mesmo projectID continuam
      distintos; layouts sem vínculo inequívoco usam os fallbacks.
- [x] Integração compartilhada em `opencode/src/positronic/project-context.ts`
      reusa `ProjectV2.Service.resolve()`, o mesmo resolver de `Location`
      e do bridge `Project.Service.fromDirectory()`.
- [x] Prompt legado (`SystemPrompt.environment()`/`globalAgent()`) e
      `GlobalAgent.context()` alinhados com V2; capsule, flags `active` e
      target enviado ao provider de Journal usam a mesma seleção efetiva.
- [x] Seleções transitórias não escrevem `state.json`; `open()`/`close()`
      explícitos continuam persistindo a seleção do operador. `restore()`
      fora de um contexto de sessão conserva a reidratação/limpeza anteriores.
- [x] Testes com sessões V2 persistidas, worktree Git real, clone com mesmo ID,
      fallback de env/estado, sessão global, caminhos inválidos e snapshots
      concorrentes com restauração/troca explícita intercaladas.
- [x] ADR, README do package, plano de origem e evidências atualizados.

**Aceite:** `positronic-projects` passou 142 testes (17 novos), Global Agent
passou 42 e a seleção de regressão/integração de `opencode` passou 61
(4 novos): **245 testes, zero falhas**. Typechecks dos três packages,
capability drift check e `git diff --check` passaram. Resultados e comandos
estão no [relatório R1](../reports/POSITRONIC_PROJECT_RECONCILIATION_R1_2026-10-17.md).

**Limite:** a seleção do target não concede leitura de Journal. Os testes
compõem o provider sem autoridade e observam seu target; a autorização de
notas permanece independente. Não houve execução de LLM nem alteração de
HOME real. Estado do operador permanece preservado nos testes de contexto.

---

### R2. Capability `experimental.positronic.project.list.orphans`

**Origem:** PROJECTS_PLAN §"Mudanças propostas" item 4.
**Prioridade:** P2. Trabalho pequeno (~50 linhas + testes).

**Problema:** capsules ilegíveis já são visíveis na listagem, mas não
há superfície dedicada. Hoje o `list()` reporta-as inline via
`issue` no `ProjectListItem` (vide `positronic-projects/src/registry.ts`
linhas 373-380), mas não há um comando dedicado para varrer e listar.

**Pendências atuais:**

- [x] Decidir: implementar método dedicado `orphans()` ou apenas
      documentar o uso do `list().filter(item => item.issue)` na
      capability doc?
- [x] Se decidido implementar método: adicionar
      `orphans(): Effect<readonly {projectRoot, issue}[]>` à
      `Interface` e `RegistryImpl`.
- [x] Adicionar CLI `opencode projects orphans`.
- [ ] (Opcional) slash command `/projects-orphans` com sugestão de
      `projects delete <name>` para limpeza.
- [x] Atualizar `@example` no TSDoc e regenerar
      `docs/capabilities/project.md`.
- [x] Testes em `registry.test.ts`.

**Critério de aceite:**

- Se escolhido o método dedicado, `opencode projects orphans` retorna diretórios existentes em
  `$POSITRONIC_PROJECTS/Projects/` que não têm capsule válida.
- Saída inclui `{ projectRoot, issue }` por item.
- Cap doc `experimental.positronic.project.list.orphans` regenerada.

Se escolhido apenas o filtro documentado, registrar redução explícita de
escopo, sem declarar CLI/capability implementadas. Paths removidos não são
descobertos por `list()`; falhas de I/O não autorizam limpeza automática.

**O que precisamos para fechar:**

1. Decisão sobre escopo (método dedicado vs filtro).
2. Implementação do método (se decidido).
3. CLI + (opcional) slash.
4. Regeneração da cap doc.
5. Testes.

**Recomendação:** implementar método dedicado. O custo é pequeno e
habilita uso futuro em `projects delete` para bulk cleanup.

---

### R3'. Parity HTTP de `clone` e `clone/analyze` (PR único)

> **Nota editorial (2026-10-17 — nona janela — revisão profunda):**
> Esta entrega **consolida** os antigos R3, R4, R5 e R6 num único
> item porque formam **uma única entrega indivisível** ("parity
> HTTP para clone"): os endpoints (R3+R4) precisam dos handlers
> (R5), os handlers precisam dos schemas dos endpoints, e os
> smoke tests (R6) precisam dos handlers. O próprio R3 declarava
> *"executar junto com R4-R6 num PR único"*. R3, R4, R5 e R6 são
> preservados no
> [§"Índice remissivo R-original"](#índice-remissivo-r-original-r1-r15)
> como referência histórica (numeração antiga).

**Origem:** PROJECTS_CLONE_PLAN §"API contract" + §"New read-only
capability" + §"Status atual e gaps em aberto" itens 1-4.
**Prioridade:** P1. Parity HTTP — bloqueia clients remotos.

**Problema:** o CLI chama `RegistryImpl.clone()` e
`RegistryImpl.analyzeClone()` diretamente, mas clients remotos (TUI
server-mode, integrações externas) não têm como invocar essas
operações por HTTP. O grupo `positronic.ts` já tem parity
para `delete`, `tree`, `file`, `open`, `close`, mas falta `clone` e
`clone/analyze`.

**Base dos paths desta entrega:** `source/opencode/packages/opencode/src/server/routes/instance/`.
Assim, `httpapi/groups/positronic.ts` e `httpapi/handlers/positronic.ts`
abaixo apontam para os arquivos atuais do servidor.

**Pendências atuais:**

- [x] **R3'.a — Endpoint `cloneProject`:** adicionar schema
      `CloneProjectInput = CloneInput` (já existe em
      `positronic-projects/src/clone.ts`) e `CloneProjectResponse =
      ProjectSummary` ao
      `httpapi/groups/positronic.ts`; adicionar
      `PositronicPaths.cloneProject: "/experimental/positronic/projects/clone"`;
      adicionar `HttpApiEndpoint.post("cloneProject", ...)`; mapear
      errors (`invalid-url` → 400, `git-missing` → 503,
      `already-exists` → 409, `clone-failed`/`checkout-failed` →
      500, `io` → 500); anotação OpenAPI com `identifier:
      experimental.positronic.project.clone`.
- [x] **R3'.b — Endpoint `cloneProjectAnalyze`:** adicionar schema
      `CloneAnalyzeInput = { projectRoot: string }` e
      `CloneAnalyzeResponse` como schema dos campos de `CloneAnalysis` (hoje uma interface TypeScript, não um schema) ao
      `httpapi/groups/positronic.ts`; adicionar
      `PositronicPaths.cloneProjectAnalyze: "/experimental/positronic/projects/clone/analyze"`;
      adicionar `HttpApiEndpoint.post("cloneProjectAnalyze", ...)`;
      anotação OpenAPI com `identifier:
      experimental.positronic.project.clone.analyze`.
- [x] **R3'.c — Handlers em `httpapi/handlers/positronic.ts`:**
      adicionar handler `cloneProject(input: CloneInput)` que
      invoca `Projects.Service` → `registry.clone(input)`, mapeia
      `CloneError`, `RegistryError` e falhas de filesystem para HTTP status conforme R3'.a (`already-exists` vem também de `RegistryError`), retorna
      `ProjectSummary`; adicionar handler `cloneProjectAnalyze(input:
      CloneAnalyzeInput)` análogo.
- [x] **R3'.d — Smoke test HTTP:** criar
      `packages/opencode/test/server/httpapi-positronic-projects-clone.test.ts`
      com 5 casos (`clone` URL válida → 200; `already-exists` → 409;
      URL inválida → 400; `clone/analyze` path existente → 200;
      `clone/analyze` path inexistente → 200 com fallback atual).
- [x] Confinar `clone/analyze` a filhos diretos do registry configurado;
      rejeitar symlinks e paths externos, mantendo o fallback para filho
      inexistente. O grupo Positronic mantém o middleware `Authorization`
      existente. Testes HTTP cobrem acesso negado, path externo e symlink.
- [x] Regenerar cap doc
      `experimental.positronic.project.clone[.analyze]`.

**Contrato remoto decidido:** `clone/analyze` só inspeciona filhos diretos de
`$POSITRONIC_PROJECTS/Projects/`. Path externo ou symlink retorna 400; filho
inexistente mantém o fallback total do analyzer. A regra também se aplica ao
serviço registry para manter todas as superfícies no mesmo limite.

**Critério de aceite:**

- `POST /experimental/positronic/projects/clone` com body
  `CloneInput` retorna `ProjectSummary` em sucesso; `already-exists`
  → 409; URL inválida → 400.
- `POST /experimental/positronic/projects/clone/analyze` com body
  `{ projectRoot }` retorna `CloneAnalysis`.
- Preservar o fallback total para filho direto ausente/corrompido. A
  autorização HTTP usa o middleware comum do grupo Positronic; confinamento
  rejeita paths externos e symlinks.
- Os casos básicos e os casos de confinamento passam em
  `bun test test/server/httpapi-positronic-projects-clone.test.ts`, com cwd
  `source/opencode/packages/opencode`.
- Cap docs `experimental.positronic.project.clone` e
  `experimental.positronic.project.clone.analyze` regeneradas.
- `bun run docs:capabilities:check` continua verde.

**O que precisamos para fechar:**

1. Schemas e endpoints no grupo positronic (R3'.a, R3'.b).
2. Handlers em
   `httpapi/handlers/positronic.ts` (R3'.c).
3. Testes HTTP de clone, erros e confinamento (R3'.d).
4. Cap docs regeneradas; `bun run docs:capabilities:check` passou.

**Recomendação:** PR único com os 4 sub-itens. Estimativa: ~280
linhas (80 schemas/endpoint + 50 handlers + 150 testes).

---

### F3A. F3 Acceptance Gate — sub-item `project.*` (antigo R7) — movido para F3

> **Movido para** [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md),
> seção F3.1 (**Aceite F3A**) e Definition of Done do installer. O contrato
> integral, critério de aceite e efeitos/controles estão registrados lá.
> F3A deixa de ser uma entrega deste plano residual; R7 continua no índice
> remissivo histórico apontando para o aceite F3A em F3.

---

### R8. ADR — `process.exitCode` preservation como efeito da `FormatError` global (concluída; ADR aceita)

**Origem:** SKILLS_REFACTOR_EXECUTION_PLAN §"Próximas etapas" item 2
(2026-09-22 saneamento). Bug latente descoberto e corrigido durante o
saneamento da F4: o catch global em `packages/opencode/src/index.ts`
sobrescrevia `process.exitCode = 1` sempre, perdendo o `exitCode`
específico do `CliError` (incluindo o `4` para
`forbidden-global-action`). A correção foi aplicada localmente ao
index.ts, mas não foi formalizada como decisão de design
cross-cutting.

> **Nota editorial (2026-10-17):** a numeração anterior "ADR 0019"
> foi inicialmente corrigida para "ADR 0029" — o slot `0019` está ocupado pela
> [ADR 0019 — Heartbeat global](../decisions/0019-heartbeat.md)
> (aceita em 2026-10-03). O ID `0029` foi alocado à decisão R8;
> `decisions/README.md` aponta agora `0030` como próximo livre. A proposta
> purge R13.2 não deve presumir `0029-bis` e deve alocar seu ID próprio após
> nova conferência do catálogo.

**Status:** concluída após aprovação da ADR 0029. Decisão arquitetural,
sem alteração de runtime.

**Risco original:** o catch global preserva o exit code definido por
`FormatError`/`CliError`, usando 1 apenas quando ausente ou zero. Sem uma ADR que
formalizasse o contrato, mudanças no CLI poderiam reintroduzir o bug. `CliError`
carrega um número opcional; não há mapeamento global de reasons como
`invalid-input` ou `not-found` para exit codes.

**Entregas concluídas:**

- [x] Redigir a ADR com número único no formato canônico do projeto
      (Status, Date, Deciders, Context, Decision, Alternatives
      Considered, Consequences). Proposta em
      [`ADR 0029`](../decisions/0029-process-exitcode-preservation.md), no
      formato vigente do catálogo.
- [x] Documentar o contrato: "toda chamada que produza um erro via
      `FormatError` deve preservar `process.exitCode` em vez de
      sobrescrever para `1`".
- [x] Validar a proposta com o histórico do bug: commit
      `f446e9acd55952ce74e56bc5c7bed50e17b7b206` de 2026-09-22 registra a
      alteração de `process.exitCode = 1` para fallback que preserva o valor
      não-zero; a árvore atual mantém essa lógica.
- [x] Indexar a ADR aceita no catálogo de decisões e em
      `positronic/AGENTS.md`.
- [x] Adicionar regressão automatizada em
      `packages/opencode/test/cli/exit-code-preservation.test.ts`
      cobrindo o caminho real do catch: recusa global de skill → exit 4,
      validação explícita via `fail(..., 2)` → exit 2, e erro genérico ou
      `CliError` sem código → exit 1. Testes subprocesso: 3 pass, 0 fail.
      Testes que chamam somente `FormatError` não comprovam preservação pelo
      catch global.

**Critérios de aceite atendidos:**

- ADR criada em `positronic/docs/decisions/<NNNN>-process-exitcode-preservation.md`, com ID livre confirmado no catálogo.
- ADR referenciada no `AGENTS.md`.
- Teste automatizado cobrindo os códigos 4, 2 e o fallback 1,
  sem inventar uma tabela global de reasons para códigos.

**Execução em 2026-10-17:** ADR 0029 foi criada e indexada;
regressão via subprocesso cobre 4, 2 e fallback 1 (3 pass). O commit de
origem foi confirmado como
`f446e9acd55952ce74e56bc5c7bed50e17b7b206`. A política já está implementada;
nenhuma alteração de runtime foi necessária. Após aprovação dos mantenedores,
a ADR foi marcada como aceita e adicionada ao `positronic/AGENTS.md`. R8 está
concluída.

---

### R9. Smoke E2E MCP dos 4 servidores do Percival Bench em sessão Positronic ativa

**Origem:** MCP_PLAN §8 ("Pendente para aceite operacional") +
MCP_SCOPE_TRANSITION_PLAN §7 (item `[ ]`: "Confirmar `tools/list`
para os quatro servidores e atualização da sessão MCP ativa sem
reinício").

**Consolidação:** este item unifica dois itens em aberto que tratam
do mesmo gap operacional sob ângulos complementares (TUI ponta a
ponta + `tools/list` para 3 servidores restantes + reconexão em
sessão Positronic ativa). Khan Calendar já foi validado em 2026-10-02
(vide [SCOPE_TRANSITION_PLAN §6](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md#execução-em-2026-10-02)).

**Prioridade:** P3. Depende de credenciais privadas, mounts reais
e operador humano em sessão Positronic.

**Estado da implementação (auditoria 2026-10-17):**

- ✅ Mecanismo de "atualização sem reinício" implementado via
  `LocalMcpConfig.refreshKey` (derivado de
  `revision:configurationId:config.revision`), consumido pelo
  upstream para invalidação de cache. Verificado em
  `positronic-mcp-docker/src/service.ts:17` e
  `positronic-mcp-docker/src/managed.ts:554`.
- ✅ Testes automatizados cobrem 28 cenários em `managed.test.ts`
  (incluindo perfis divergentes, mounts, fingerprint obsoleto,
  idempotência, recovery), 14 cenários HTTP em
  `httpapi-positronic-mcp.test.ts` (read-only contract) e 2 cenários
  TUI em `mcp-{managed-api,route}.test.ts`.
- ✅ `tools/list` para Khan Calendar validado em smoke isolado de
  2026-10-02 (vide [SCOPE_TRANSITION_PLAN §6](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md)).
- ✅ Smoke v2 atual executou `initialize`, `tools/list` e chamada segura
  para AgentMail, Khan Calendar, Deep Research e Notes; Khan também conserva
  a evidência isolada de 2026-10-02.
- ✅ Instância Positronic `serve` descartável permaneceu ativa durante as
  chamadas. Para os quatro servidores, o status MCP ficou `connected` e a
  mudança Global → Local → Global trocou `refreshKey` duas vezes sem reiniciar
  o servidor; a chamada segura passou nos três estados.
- ❌ Smoke ponta a ponta via TUI real (instalação → ativação →
  edição → Global/Local → exclusão) para os 4 servidores não foi
  registrado.
- ✅ Driver parametrizável v2 criado em
  `tests/integration/mcp-local-image-smoke/percival-v2.ts`; usa allowlist
  mínima, HOME/projeto isolados e deleta as instalações de teste ao final.
- ⚠️ Fixture CI sem credenciais para AgentMail/Deep Research e Notes ainda
  não existe; a execução abaixo é o aceite operacional com as imagens locais
  e referências privadas do operador.

**Smoke operacional v2 (2026-10-17):** foi executado o driver documentado em
[`TEST-GUIDE.md`](../../../TEST-GUIDE.md#smoke-operacional-mcp-v2-do-percival-r9)
contra as quatro imagens já presentes no Docker Engine default. O HOME e o
projeto Positronic foram descartáveis; AgentMail e Deep Research usaram as
referências privadas configuradas, com mounts somente leitura. Khan Calendar
também usou mount somente leitura. Notes usou vault vazio e temporário com
permissão de escrita, removido no fim. Para cada servidor, `tools/list` anunciou
a tool segura esperada e houve três chamadas (Global inicial, Local e Global
final), com duas mudanças de `refreshKey`, conexão MCP `connected` na instância
Positronic viva e exclusão tipada da instalação temporária. Nenhum arquivo de
estado do operador foi alterado. Os containers Percival existentes continuaram
ativos sem reinício ou reconfiguração.

**Entregas concluídas:**

- [x] Criar driver v2 parametrizável pelo registry/config do operador, com
      allowlist mínima e estado temporário isolado.
- [ ] Adicionar fixture CI sem credenciais para AgentMail, Deep Research e
      Notes; distinguir essa fixture do smoke operacional com imagens reais.
- [x] Registrar comando, imagens e resultados do smoke em `TEST-GUIDE.md`.
- [x] Executar `initialize`, `tools/list` e chamada segura nos quatro
      servidores; comprovar duas transições de escopo e reconexão em instância
      Positronic `serve` ativa.
- [ ] Percorrer TUI real para cada servidor: instalação, edição de mounts e
      tools, atribuição Global/Local e exclusão tipada. Revisar as allowlists
      antes da ativação.

**Critério de aceite:**

- Smoke operacional registrado em `TEST-GUIDE.md` com data, revisões e IDs de
  imagem utilizados.
- Driver v2 documentado e executado nos quatro servidores. Fixture CI sem
  credenciais permanece aberta e deve ser identificada separadamente do smoke
  operacional com serviços reais.
- TUI real exercitada para os 4 servidores; allowlists revisadas
  antes da ativação.
- Mudança de escopo em sessão ativa (sem reinício) comprovada para
  os quatro servidores, com visibilidade e chamadas verificadas após cada mudança.

**O que falta para fechar:**

1. **Criar fixtures de vault/rede** que evitem credenciais reais
   em CI. Para AgentMail, conferir o cliente/API da imagem auditada e
   substituir esse transporte, sem pressupor IMAP. Para Deep Research,
   conferir providers/retriever HTTP. Para Notes, usar vault fictício.
2. **Executar manualmente pela TUI real** (operador + Docker Engine ativo):
   - Para cada servidor: `install-local`, `configure`,
     `discover-tools`, revisar allowlist, `activate`.
   - Em sessão Positronic ativa: trocar escopo Global↔Local e
     observar mudança de `refreshKey` e re-disponibilidade de
     tools sem reinício.
   - Para cada servidor: `delete` com confirmação tipada.

**Recomendação:** concluir o aceite restante na TUI com o mesmo HOME/projeto
descartável e allowlists seguras. O smoke operacional v2 já comprova o broker,
as imagens reais e a reconexão em processo Positronic ativo. Depois, criar a
fixture CI sem credenciais em alteração separada. R9 permanece aberta até o
percurso TUI ser exercitado.

Dependências que ainda restam:

- fixture de CI que não use credenciais ou dados reais;
- percurso TUI com operador e Docker Engine ativo.

As quatro imagens atuais são `local-image` e foram validadas pelo driver v2;
as imagens antigas do bench OCI não são necessárias para esta execução.

---

### R10. Smoke operacional ponta-a-ponta dos 3 planos de schedule

**Origem (consolidação multi-plano):**
- [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) — "Validação operacional pendente" (smoke com ferramenta externa em sessão global + `projectPath`).
- [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) — "Smoke manual confirma os fluxos operacionais acima" (TUI `/schedule-workshop` sem `n`, `a` read-only, retry `Shift+R`, edição com confirmação de invalidação).
- [SCHEDULE_PREAPPROVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) — "Smoke manual operacional da seção 5 passa" (6 cenários encadeados: trust minimal, grants aprovados, isolamento entre schedules, deny explícito, edição de prompt, audit sem payload).

**Consolidação:** este item unifica três pendências reais que tratam
do mesmo gap operacional sob ângulos complementares (sessão global
+ TUI + grants audit). Um único ensaio encadeado na mesma fixture
exerce os três caminhos de uma vez, sem precisar rodar 3 sessões
separadas de smoke.

**Prioridade:** P3 (backlog operacional). Exige operador, provider para
conduzir o turno, ferramenta com efeito observável e TUI funcional.
As falhas históricas da execução conjunta do teste HTTP foram diagnosticadas
e corrigidas; a suíte composta está verde. O aceite operacional integrado
continua pendente.

**Estado da implementação (auditoria 2026-10-17):**

- ✅ `runtime.ts:42` libera disparo quando `target.projectID === ProjectV2.ID.global`, sem renunciar à checagem de outro projeto (ver `runtime.ts:42-54`).
- ✅ Log estruturado em rejeições de escopo inclui `scheduleID`, `runID`, `sessionProjectID`, `relativePath` (`runtime.ts:45-51`).
- ✅ TUI `/schedule-workshop`: `bindings.ts` sem `n`, `a → grants`, modo `grants-view` apenas com `escape`/`ctrl+c`/`q` (`bindings.ts:15-20`); `grants-view.tsx` implementado (`layout.tsx:105-120, 379-391`); `editSchedulePrompt` preservado em `edit.ts` e referenciado por `layout.tsx:158`.
- ✅ Grants revision-bound via `authorizationFingerprint` em `authorization.ts:4-22`; contexto Effect por run via `ScheduleAuthorization` service em `authorization-context.ts`; run `blocked` recuperável (teste `removed Markdown grants produce a diagnosed blocked run…` em `httpapi-positronic-schedule.test.ts:363`); retry explícito preservando `runID` (`retry` em `schedulesApi` + `shift+r → retryBlocked` em `bindings.ts:35` + `layout.tsx:122-148`).
- ✅ Audit sem payload: log de `policy-deny`, `policy-ask`, `grants-absent`, `approval-stale` em `runtime.ts:76-85`; cobertura automatizada em `test "project deny blocks a scheduled tool in a global session"` (linha 308 do HTTP test).
- ✅ Testes automatizados: 34 pass / 106 expect em `positronic-schedule` (plano PREAPPROVAL declarava 31), 7 pass / 55 expect em `httpapi-positronic-schedule.test.ts` (cobre os 3 cenários do ISSUE_0008 + 4 do PREAPPROVAL), 13 pass / 80 expect em `schedule-workshop.test.tsx` (cobre fluxos do CREATE_REMOVAL).
- ✅ Reprodução, correção e regressão do isolamento em 2026-10-17: execução combinada
  `bun test test/server/httpapi-positronic-harness.test.ts test/server/httpapi-positronic-schedule.test.ts test/journal-bridge-g2.test.ts test/cli/error.test.ts`
  reproduziu 24 pass / 2 fail (wake_session esperado `succeeded`, observado
  `blocked`; o cenário deny não encontrou `logs/audit.jsonl`). Execução isolada
  `bun test test/server/httpapi-positronic-schedule.test.ts` passou 7 pass /
  0 fail / 55 expect. `--max-concurrency=1` reproduziu as mesmas duas falhas; o
  par `journal-bridge-g2` + schedule também falhou 2/12, enquanto schedule
  isolado passou. Causa identificada: `Policy.layer` em
  `packages/positronic-policy-hierarchy/src/service.ts` resolve
  `POSITRONIC_HOME` ao importar o módulo; `journal-bridge-g2.test.ts` importa
  `Policy` antes de o teste HTTP de schedule trocar o env. O singleton retém o
  path anterior, afetando policy e audit. `Policy.layer` agora resolve os
  paths ao construir a camada. A suíte combinada passou com e sem
  `--max-concurrency=1`: 26 pass / 0 fail / 177 expect; pacote
  `positronic-policy-hierarchy`: 10 pass / 0 fail / 21 expect.
- ✅ Smoke operacional parcial em 2026-10-17: servidor `opencode serve` real,
  provider local determinístico e `bash` real produziram efeito observável em
  sessão global com `projectPath`; schedule sem grants bloqueou e retry HTTP
  preservou `runID`; edição invalidou autorização; controle de outra sessão
  foi `skipped`; schedule sem `projectPath` foi `blocked`. A TUI real confirmou
  `a` read-only, edição com `invalidate <name>`, exclusão com confirmação
  tipada, retry de `blocked` por `Shift+R` e confirmação TUI
  `retry-possible-duplicate`. Run `uncertain` após efeito externo e retry
  terminaram com o mesmo `runID`. O `deny` do projeto foi observado como
  `skipped`, `action: deny`, `scope: project`, sem efeito no marcador. Uma
  chamada manual na mesma sessão global foi auditada como `scope: inherited`,
  sem `scheduleID`/`scheduleRunID`; ela executou porque a policy própria da
  sessão já permitia Bash, então a evidência confirma ausência do contexto de
  grant da schedule, mas não testa um turno manual que seria bloqueado pela
  policy própria. Um grant para pattern diferente bloqueou depois da correção
  de isolamento. Relatório:
  [POSITRONIC_SCHEDULE_SMOKE_2026-10-17.md](../reports/POSITRONIC_SCHEDULE_SMOKE_2026-10-17.md).
- ❌ Smoke holístico dos cenários A/B do PREAPPROVAL em uma única corrida encadeada com `trust: minimal` e grants mínimos; os cenários individuais foram exercitados em schedules/execuções distintas.

**Pendências atuais:**

- [x] Fixture temporária com HOME isolado, sessão `global`, projeto local,
      provider configurado e ferramenta observável. `TestLLMServer` pode
      conduzir o turno desde que a tool atravesse o host real e execute seu
      efeito, por exemplo marcador exclusivo no diretório temporário.
      Mock da tool não comprova esse efeito; registrar o tipo de provider e
      exercer a TUI real com operador, sem inferir avaliação semântica do LLM.
- [ ] Encadear 6 cenários do PREAPPROVAL + 3 do ISSUE_0008 +
      fluxo UX do CREATE_REMOVAL numa única corrida:
      1. Criar schedules A e B recorrentes com `trust: minimal`,
         sessão global e `projectPath` explícito. Controlar as ocorrências
         com pausa entre etapas; fixar comandos/patterns e usar apenas
         destinatário ou diretório de fixture.
      2. Disparar A sem grant → confirmar `blocked` visível em
         TUI (`runs` → "blocked, awaiting approval"), audit
         registra `action: ask`, `scheduleID` e `scheduleRunID`.
         O run sem grants tem `reasonCode: grants-absent`; reason codes
         de runtime não são campos do audit de policy.
      3. Aprovar grant mínimo de A; confirmar que B **não** herda.
         Fazer chamada manual na mesma sessão sob policy própria restritiva e
         confirmar que ela não usa o grant de schedule (a execução observada
         até agora foi autorizada independentemente por `scope: inherited`).
         Outra ferramenta/pattern também não herda. Retomar A por retry
         explícito do run bloqueado, conservando
         `runID`, e verificar efeito e `succeeded` antes de editar a definição.
      4. Aprovar grants próprios de B para passar pelo trigger. Adicionar
         regra explícita `deny` da ferramenta/pattern na policy do projeto;
         disparar B → confirmar `skipped` terminal e audit da ferramenta
         com `action: deny`, `scope: project`, `scheduleID` e `scheduleRunID`.
         Sem aprovação do trigger, B poderia bloquear antes de testar a tool.
      5. Editar prompt de A com grant aprovado → exigir
         `invalidate <name>`; gravar e revalidar que A fica
         `approval-stale` (fingerprint desatualizado).
      6. Remover o deny de fixture. Retomar A para a próxima ocorrência
         recorrente, mantendo aprovação obsoleta, e confirmar
         `blocked`/`approval-stale`. Reapresentar/aprovar grants mínimos para
         a definição atual e conferir fingerprint `current`; guardar o novo
         run bloqueado para o retry do passo 8; pausar novas ocorrências.
         O teste de `once` bloqueada/retry deve usar agenda separada: não
         presumir nova ocorrência automática de uma `once` consumida.
      7. Abrir TUI `/schedule-workshop` na mesma fixture:
         navegar, `a` em schedule A → confirmar painel de
         grants read-only com texto "stored grants" + aviso
         de fingerprint; `Esc` fecha.
      8. `Shift+R` no novo run `blocked` de A após reaprovação, preservando
         `runID`; confirmar `succeeded` e o segundo efeito observável em sessão
         global com `projectPath`, sem alterar diretório da sessão.
         B `skipped` não é elegível para retry. Criar separadamente
         uma interrupção após efeito autorizado para obter `uncertain`;
         inspecionar o efeito antes de confirmar `retry-possible-duplicate`.
      9. `x` em schedule A → exigir digitação `delete <name>`
         antes de remover.
      10. Inspecionar `audit.jsonl` e validar ausência de
          prompt/email/cred (apenas IDs, permission, pattern,
          action, scope, scheduleID, scheduleRunID e campos de auditoria definidos
          no schema). Logs de runtime e histórico têm contratos próprios.
- [x] Cobrir também sessão vinculada a outro projeto → `skipped` sem
      entrega de prompt e schedule sem `projectPath` → comportamento atual,
      como controles do ISSUE_0008. Registrar esses controles no relatório.
- [x] Investigar e corrigir os resultados divergentes da suíte HTTP
      conjunta/isolada registrados no histórico: causa foi captura import-time
      da camada singleton de `Policy`; os paths agora são resolvidos ao montar
      a camada, e a suíte combinada passou 26/26 com e sem concorrência serial.
- [x] Registrar smoke parcial em
      `reports/POSITRONIC_SCHEDULE_SMOKE_2026-10-17.md` com revisão-base,
      IDs de schedule/run e estado de cada observação. O relatório não declara
      aceite integral.
- [x] Atualizar os registros de origem comprovados: substituir a pendência
      em "Resultado da verificação" do ISSUE_0008 por evidência e marcar
      somente as caixas correspondentes de
      `SCHEDULE_PREAPPROVAL_PLAN.md` §6 e
      `SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md` §4. As caixas do smoke
      operacional nesses dois planos permanecem abertas até o smoke integrado.

**Critério de aceite:**

- Relatório publicado em `positronic/docs/reports/` com data e
  commit hash descrevendo as observações operacionais, controles de escopo,
  diagnóstico da suíte HTTP e transcrição do
  `audit.jsonl` final (redigido).
- Pendências correspondentes dos três planos arquivados resolvidas com
  referência ao relatório; o ISSUE_0008 registra a pendência em prosa.
- `bun test test/` em `source/opencode/packages/positronic-schedule`
  sem regressões; registrar a contagem atual (baseline anterior: 34).

**O que precisamos para fechar:**

1. **Fixture única** (`packages/opencode/test/fixture/schedule-smoke.ts` ou
   equivalente ad-hoc) com sessão `global`, projeto local git,
   provider configurado, ferramenta com efeito real observável e política
   `trust: minimal`. Se usar `TestLLMServer`, manter host, ferramenta e
   TUI reais no aceite e registrar esse limite; stub de ferramenta é apenas
   verificação determinística complementar.
2. **Driver de smoke** que execute os 10 passos em
   `packages/opencode/scripts/schedule-smoke.ts` (reutilizável
   como `bun scripts/schedule-smoke.ts` no package `opencode`, caso seja necessário).
3. **Relatório** registrado em `positronic/docs/reports/` com data
   e commit hash.
4. **Atualização dos planos arquivados** marcando as checkboxes
   comprovadas como `[x]` e atualizando pendências em prosa com referência ao relatório.

**Recomendação:** P3 genuíno, sem owner atual. Executar quando
houver demanda de schedule em produção (operador quiser validar
cadeia completa) ou como parte do gate operacional do F3.
Os mecanismos já existem; fixture/driver e diagnóstico das falhas podem
exigir correções com escopo próprio. Testes determinísticos não encerram
automaticamente o aceite operacional/UX.

Vincular a um subprojeto de "schedule acceptance testing" ou ao gate
do F3. Estimativa inicial: ~1h para fixture + driver + relatório;
diagnóstico das falhas HTTP e uso de serviços externos precisam ser reestimados.

---

### R11. Smoke técnico-mecânico da pipeline Stage II do Journal

**Origem:** [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md),
com estado reavaliado contra código, ADRs 0023/0024 e testes atuais.
**Prioridade:** P2. Aceite integrado privado; não libera G2 de produção.

**Estado confirmado:**

- `Journal.Service.restore` delega ao store; `JournalAccess.restore` sincroniza
  a fonte após a mutação. Restore conserva identidade lógica e documento,
  incrementando revisão operacional. `JournalSource.describeSource` deriva
  `sourceRevision` do documento; o adaptador Memory deriva a evidência dessa
  revisão. A ADR 0024 determina identidade por revisão material, não por replay.
- `Reconciliation.apply({ dryRun: false })` já publica via `noteAppend`;
  há teste aplicado e de reaplicação. `replay`/`replayFromInventory`, por outro
  lado, permanecem projeções dry-run. Não confundir essas superfícies.
- HTTP encaminha `dryRun` em
  `POST /experimental/positronic/journal/:keyOrName/reconcile`. Em R11, o
  identificador OpenAPI foi alinhado com o serviço para
  `experimental.positronic.project.journal.reconcile`.
- Os cinco testes de `restore-recovery` incluem recuperação do rename de
  restore, mas isso não comprova a retração Memory interrompida após archive.
- Revisão final: `restore-recovery` + `reconciliation-apply` + `transitions`:
  **13 pass / 0 fail / 46 expectativas** após incluir regressão de identidade
  do restore. A suíte completa de `positronic-journal`: **147 pass / 0 fail /
  571 expectativas**. Não equivale a smoke HTTP/Memory.

**Pendências atuais e critérios de aceite:**

- [x] **R11.1 — Resolver o conflito semântico de restore/evidência:** alinhado
      à ADR 0024; archive/restore conserva `sourceId` e `sourceRevision` quando
      o documento material não muda. Regressão em
      `packages/positronic-journal/test/restore-recovery.test.ts` passou dentro
      da suíte focada (13 pass / 46 expectativas). ACL revogada continua sendo
      recusada. A antiga exigência de `evidenceID` nova apenas por restore foi
      removida do plano Stage II arquivado.
- [x] **R11.2 — Recovery de retração Memory (smoke mecânico):** fault injection após archive
      e antes de confirmação da retração; restart/replay sem duplicação nem
      ressurreição de suportes proibidos. Testar no host/outbox/Memory, não
      somente o rename local. Smoke SQLite em
      `test/journal-bridge-g2.test.ts` reabre a outbox após retract sem ACK,
      reexecuta o helper de confirmação usado pelo recovery e preserva suporte
      independente. O tick completo de recovery e sua reautorização não foram
      dirigidos pelo harness; isso permanece limite do aceite.
- [x] **R11.3 — Aceite HTTP aplicado:** exercer a rota real nos dois modos,
      com ACL/identidade persistidas e `journal_reconcile` além dos direitos
      de manutenção/conteúdo requeridos pelo host. Alinhamento de identificador
      serviço/OpenAPI concluído em 2026-10-17 (`experimental.positronic.project.journal.reconcile`).
      O teste TCP usa o path/schema de produção e o mesmo handler de domínio;
      exercita ACL negada, dry-run, apply, reaplicação e hash divergente.
      `dryRun: false` já existia; o smoke validou sua composição.
- [ ] **R11.4 — Pipeline integrado:** inventário → backup → conversão →
      verificação/dry-run → apply → bridge/replay em SQLite, com cinco entradas
      e replay em ordem 3→1→5→2→4. Registrar a identidade por entrada e comprovar
      que reorder/replay da mesma revisão não cria observação nova. Repetir
      os contratos relevantes em Graphify para o aceite G2 completo.
- [ ] Registrar relatório sanitizado em
      `reports/POSITRONIC_STAGE_II_RECONCILE_2026-MM-DD.md`, com data, commit,
      comandos, resultados reais e limites. Fechar somente os marcos de origem
      comprovados; rodar capabilities e testes sem regressão.

**Dependências:** fixtures sintéticas revisadas são independentes de R13.3
e de autorização para HOME real. Qualquer operação sobre corpus real exige
autorização específica por alvo/ação em R13.1; a importação local das 117
não concede automaticamente replay Memory nem novos grants históricos.

**Execução:** reusar fixtures e testes existentes antes de criar driver;
se necessário, executar `bun scripts/journal-stage-ii.ts` a partir de
`packages/opencode`. Esforço reestimado: 6-8h para aceite/cobertura,
sem promessa de patch trivial nem mudanças de runtime pré-aprovadas.

**Execução em 2026-10-17:** R11.1–R11.3 foram fechados no smoke privado. O
relatório [POSITRONIC_STAGE_II_RECONCILE_2026-10-17](../reports/POSITRONIC_STAGE_II_RECONCILE_2026-10-17.md)
registra recovery mecânico SQLite após retract sem ACK, rota HTTP autenticada,
ACLs, dry-run, apply, reaplicação, bridge dispatch e drift. O pipeline HTTP de
cinco entradas em ordem 3→1→5→2→4 passou com adapters SQLite e Graphify e
preservou IDs/evidências na reaplicação. R11.4 continua aberto: o harness injeta
o adapter de bridge e não executa a composição de produção `MemoryAccess` e o
recovery worker de ponta a ponta. Nenhum HOME real foi lido ou alterado.

---

### R12. Avaliação supervisionada da skill `memory-navigation-workflow` (SW3.1)

**Origem:**
- [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) — SW3.1, único item `[ ]` do plano.

**Prioridade:** P3 (operacional-avaliativo; bloqueia o teste de
uso real da skill deployada, mas a skill já está funcional
mecanicamente via SW0/SW1/SW2/SW4).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ SW0 — contratos e dependências revisados na execução original; expectativas locais do plano arquivado devem ser reinterpretadas conforme ADR 0022.
- ✅ SW1 — SKILL.md versionado em `positronic/share/templates/global-skills/memory-navigation-workflow/SKILL.md`; o template atual ensina um grafo global com proveniência e autorização por evidência. Contagens de linhas/bytes anteriores são históricas.
- ✅ SW2 — template AGENTS global atualizado; `project-bootstrap` consome `AGENTS.template.md`; sem registro humano de slash (issue 0011 fechou).
- ✅ SW3 parcial — seed em HOME executado; SKILL.md deployada em `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md` (0600, 5.9KB, `cmp` confirmou igualdade); descoberta testada em 2 projetos; `available_skills` e tool `skill` expõem; `m` em browse confirmado nas duas vistas.
- ✅ SW4 — documentos existentes de Memory/Dream, skills e testes atualizados; plano J-18 + relatório + capabilities alinhados.
- ❌ SW3.1 (linha 351 do plano): "Executar avaliação supervisionada de uso pelo agente."

**Tentativa de execução 2026-10-17:** R12 não iniciou os cenários do agente.
Não havia provider/modelo LLM utilizável no ambiente: nenhuma variável de
credencial de provider estava disponível, o `auth.json` local estava vazio,
`~/.config/opencode/opencode.json` não declarava providers, e não foi encontrado
executável local `ollama`, `llama-server` ou `lmstudio`. A consulta de portas
locais foi bloqueada por permissões do sandbox, portanto não comprova ausência
de um serviço local. O launcher global `/home/bill/.local/bin/positronic`
resolveu para o launcher de desenvolvimento e, ao receber `--help`, tentou
executar o seed em `~/.positronic`; falhou ao alterar permissões de
`global-skills/docker-desktop` (`Read-only file system`) antes de iniciar o
runtime. A avaliação foi interrompida sem sessão LLM. A verificação posterior
de metadados mostrou que os diretórios relevantes do HOME mantinham datas de
modificação anteriores à tentativa; nenhum conteúdo do operador foi usado na
fixture. Ver [relatório da tentativa R12](../reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_2026-10-17.md).

**Pendências atuais:**

- [ ] Setup: HOME temporário com Memory global e projetos A/B; criar nó factual,
      relação, consolidação Dream, journal e arquivo atual contraditório com
      proveniência e grants controlados. Compartilhar o mesmo HOME/grafo entre
      os projetos, sem iniciar grafos locais nem consultar dados do operador.
- [ ] Provider LLM real (não apenas `TestLLMServer`).
- [ ] Executar 8 cenários do §7.2 do plano original:
      1. Retomada com justificativa de decisão anterior.
      2. Disponibilidade e carregamento efetivo da skill.
      3. Leitura limitada, navegação e consulta ao journal quando pertinente.
      4. Resposta distingue evidência histórica de estado atual.
      5. Tarefa simples não dispara consulta compulsória.
      6. Skill/memória negadas → falha explícita sem bypass.
      7. Zero rebuild/delete; nenhuma escrita durante consulta.
      8. Repetir em B no mesmo grafo global. Evidências de A negadas a B não
         aparecem por busca, ID, contagem, travessia ou proveniência; evidências
         globais/compartilhadas autorizadas podem aparecer. Repetir com filtro
         de A e demonstrar que o filtro não concede acesso. Trocar projeto ou
         diretório sozinho não revoga grants nem muda o storage.
- [ ] Registrar resultados em `positronic/docs/reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_2026-MM-DD.md` com provedor/modelo identificados e transcripts sanitizados.
- [ ] Atualizar SW3.1 e somente os critérios comprovados do DoD §8, registrando
      a substituição da antiga expectativa de isolamento por grafo local pelo
      contrato de autorização da ADR 0022.

**Critério de aceite:**

- Relatório publicado com 8 cenários testados, todos com
  resultado descrito e transcripts sanitizados.
- Provider/modelo identificados explicitamente.
- SW3.1 e critérios comprovados do DoD §8 marcados como `[x]`, com
  semântica global e limites documentados no plano arquivado.
- Skill descoberta e efetivamente carregada a partir de
  `$POSITRONIC_HOME/global-skills/` da fixture, com conteúdo/revisão identificados;
  existência do arquivo ou `stat` sozinho não comprova uso nem igualdade com template.

**O que precisamos para fechar:**

1. Provider LLM real na configuração efetiva do launcher; o dev script
   isola `XDG_CONFIG_HOME` em `$POSITRONIC_HOME/runtime/config`, portanto
   não pressupor leitura de `~/.config/opencode/`. A tentativa de 2026-10-17
   confirmou que não há provider ou credencial disponível no ambiente; escolher
   e configurar um provider autorizado antes de retomar.
2. Projeto temporário com fixture sintética (sem dependência de HOME real).
3. Reusar harness existente ou driver de avaliação em `packages/opencode/scripts/memory-navigator-smoke.ts` (`bun scripts/memory-navigator-smoke.ts` no package `opencode`).
4. Relatório em `reports/` com data, commit hash, provider/modelo.

**Recomendação:** P3 genuíno, executar quando houver demanda real
de uso da skill ou como parte do gate operacional do F4. Estimativa:
~1-2h para setup + driver + 8 cenários + relatório, sujeita à configuração
do provider e dos grants da fixture.

---

### R13. Decisões humanas + autorização operacional dos gates do plano Journal principal

**Origem:**
- [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — pendentes explícitos do §11 (v30/v31) e §9 (DoD).

**Consolidação:** quatro unidades históricas de acompanhamento.
R13.2/R13.4 foram decididos pela ADR 0030 em 2026-10-17; R13.3 foi resolvido
no caso local documentado. R13.1 permanece como gate operacional em HOME real.

**Prioridade:** P2. R13.1 condiciona ações em HOME real. R13.2/R13.4 têm
decisões aceitas; fixtures técnicas podem avançar sob as políticas aprovadas.

**Estado da implementação (auditoria 2026-10-17):**

- ✅ J-1..J-21 entregues conforme registros 8.1.1..8.1.14; cobertura em 263 testes verdes (146 do `@positronic/journal` + 45 do host + 70 da TUI + 2 do processo de integração); 1.488 expectativas, 37 snapshots.
- ✅ ADR 0023 (OKF foundation) + ADR 0024 (Journal memory source) + ADR 0025 (Dream dispatch) + ADR 0026 (maintenance policy) + ADR 0027 (cadence/disk) + ADR 0028 (operational contract) registradas e vigentes.
- ✅ Validação G5 em HOME isolado (renderer OpenTUI + servidor HttpApi TCP autenticado por tokens de fixture).
- Situação das quatro unidades de acompanhamento (uma aberta e três resolvidas):

  **R13.1 — G2 (gate operacional em HOME real):** autorização
  específica por HOME/alvo/ação para corte coordenado, replay e rollback
  completo. HOME temporário de fixture não equivale a HOME real do operador.
  A importação local autorizada não concluiu G2 nem confirmou Memory.

  **Preflight de metadados 2026-10-17:** o relatório R13 registra que
  `/home/bill/.positronic` já recebeu as 117 notas, que os quatro arquivos
  legados foram removidos e que nenhum backup foi criado. O inventário somente
  de metadados encontrou `journals` com 118 arquivos/4 diretórios/213.797 bytes;
  `journal_global` com 118/3/213.797; `journal_state` com 10/1/1.274.542;
  `journal_state_global` com 3/0/650.820; `journal_backups` ausente; raiz
  Memory e SQLite presentes; e `pause_lock` presente, sem ler seu conteúdo.
  O estado de pausa, a projeção Memory atual e backups/snapshots externos não
  foram verificados. O playbook J-8 exige backup verificável e rollback que
  preserve as notas posteriores ao corte; portanto, o aceite G2 completo não
  pode ser demonstrado pelo procedimento original nesse alvo. Reexecutar
  conversão ou simular rollback sem fonte/backup seria inseguro. Recomendação:
  não repetir a operação; manter R13.1 aberto até haver plano de recuperação
  revisado e autorização explícita para alvo/ação.

  **R13.2 — J-15.6 (purge administrativo):** a [ADR 0030](../decisions/0030-journal-retention-and-purge-policy.md)
  rejeita purge físico nesta revisão; não define idade mínima porque nenhum
  purge fica autorizado. ADRs 0026–0028 seguem vigentes com essa extensão.

  > **Nota editorial (2026-10-17):** a proposta de R13.2 **altera
  > a política vigente** das
  > [ADR 0026 §"J-P2 — Retenção e expurgo"](../decisions/0026-journal-maintenance-policy.md#j-p2--retenção-e-expurgo),
  > [ADR 0027 §"Disco e retenção"](../decisions/0027-journal-cadence-disk.md#disco-e-retenção)
  > ("retain-all-until-policy" / "Não há coleta automática de
  > archive, backups, tombstones ou gerações") e
  > [ADR 0028 §"Capacidade, retenção e recuperação"](../decisions/0028-journal-operational-contract.md#capacidade-retenção-e-recuperação)
  > ("sem purge, coleta de gerações, VACUUM ou gc implícitos").
  > Implementar purge alteraria a política atual; especificar sua
  > retenção futura não revoga automaticamente as ADRs. O
  > proponente deve justificar o trade-off (risco de perda de
  > evidência vs. necessidade operacional) e obter ratificação
  > explícita dos ADRs 0026/0027/0028 com nota de supersedência.
  > Caso a reversão não seja aprovada, R13.2 pode fechar como
  > **rejeitado**, com decisão registrada; adiamento com consentimento
  > mantém a unidade aberta ou explicitamente fora do escopo de fechamento.
  > A proposta conservadora foi ratificada na [ADR 0030](../decisions/0030-journal-retention-and-purge-policy.md);
  > purge físico foi rejeitado nesta revisão, sem autorização de implementação. Ver [registro R13](../reports/POSITRONIC_JOURNAL_R13_2026-10-17.md).
  > J-15.6 já está marcado
  > como especificação entregue no plano de origem; execução de purge
  > continua desabilitada, coerente com a política vigente.

  **R13.3 — Importação/revisão local das 117 entradas (resolvido):**
  autorização posterior registrada na ADR 0023, importação integral e
  conferência/revisão documentadas no relatório GLOBAL_IMPORT de 2026-10-15,
  com revisão posterior em 2026-10-16 UTC. Não repetir a importação nem
  depender de um artefato efêmero em `/tmp`. O relato não atesta revisão
  semântica humana individual: se esta for exigida para um novo rollout,
  definir escopo próprio e autorização, não reabrir a conversão já executada.

  **R13.4 — Políticas finais de retenção + quota individual:** a ADR 0030 define
  retenção indefinida para notas, backups, manifests, tombstones e estado de
  recovery, sem TTL cego. Quota individual já está ratificada: 16 MiB por bundle
  incluindo seu estado e 64 MiB nas raízes Journal, com reserva mínima de
  64 KiB, sem quota conjunta.

  > **Nota editorial (2026-10-17):** a formulação anterior
  > mencionava "quota conjunta Memory" como objetivo, mas a
  > [ADR 0022 §"Revisão Journal — J-17"](../decisions/0022-global-memory-evidence.md#revisão-journal--j-17-2026-10-15)
  > e a
  > [ADR 0027 §"Disco e retenção"](../decisions/0027-journal-cadence-disk.md)
  > explicitamente estabelecem que **Journal aplica sua quota;
  > Memory/gerações/SQLite compartilhado são observados
  > separadamente, sem hard limit conjunto** ("Quota conjunta
  > Memory e política operacional de purge continuam fora da
  > implementação efetiva e exigem as decisões/gates
  > correspondentes"). R13.4 foi reescrito para refletir que
  > quota conjunta **não é um objetivo aprovado** — o que está
  > em aberto é a política final de retenção; qualquer mudança dos tetos
  > individuais exige decisão explícita, não nova ratificação do já aprovado.
  > A ADR 0030 aceita retenção indefinida por classe e mantém os tetos atuais.
  > Ver [registro R13](../reports/POSITRONIC_JOURNAL_R13_2026-10-17.md).

**Pendências atuais:**

- [ ] R13.1: autorização específica por HOME real/alvo/ação e relatório de corte coordenado/replay/rollback, sem ampliar a exceção local das 117. O alvo já convertido não tem backup legado segundo o relatório; plano e autorização ainda necessários.
- [x] R13.2: purge físico rejeitado nesta revisão pela [ADR 0030](../decisions/0030-journal-retention-and-purge-policy.md); qualquer nova proposta/implementação exige decisão e plano próprios.
- [x] R13.3: importação/revisão local registrada na [ADR 0023](../decisions/0023-journal-okf-foundation.md) e no [relatório GLOBAL_IMPORT](../reports/POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md); sem liberação geral de G2 ou Memory.
- [x] R13.4: retenção por classe/tombstones definida pela [ADR 0030](../decisions/0030-journal-retention-and-purge-policy.md). Quota individual vigente permanece; quota conjunta não aprovada.
- [x] Atualizar os registros de origem com evidências, marcando apenas caixas realmente atendidas; ver [registro R13](../reports/POSITRONIC_JOURNAL_R13_2026-10-17.md).

**Critério de aceite:**

- R13.1: autorização específica registrada e aceite G2 executado/documentado
  para o alvo autorizado, incluindo corte coordenado, integração Memory nos
  backends pertinentes e rollback demonstrado. Autorização sozinha não fecha o gate.
- R13.2/R13.4: decisão aprovada ou rejeitada e registrada nas ADRs pertinentes;
  redigir proposta ou adiar a decisão não equivale a resolvê-la.
- R13.3: ADR 0023 e relatório GLOBAL_IMPORT são os artefatos de fechamento
  local; não exigir novo YAML efêmero nem inferir revisão semântica humana.
  A revisão humana exigida por um rollout futuro deve integrar seu aceite G2.
- Plano de origem atualizado na próxima revisão disponível, com remissão
  aos artefatos e distinção entre exceção local e rollout geral.
- §9 do plano principal contém 11 caixas. Marcar somente critérios
  demonstrados por evidência; decisões humanas não fecham automaticamente
  contratos, storage, recovery, Memory ou writers.
- `bun run docs:capabilities:check` continua verde.

**O que precisamos para fechar:**

1. Cada sub-item tem fluxo próprio já documentado no plano principal.
2. R13.1 requer plano de recuperação revisado e autorização específica do
   operador para qualquer ação mutável; R13.3 tem evidência local e R13.2/R13.4
   foram resolvidos pela ADR 0030.
3. Sem código novo a entregar.

**Recomendação:** P2 genuíno, executar quando o operador quiser
avançar G2 para produção ou quando revisão editorial planejar
uma proposta de política. R13.3 não exige nova importação; R13.2 e
R13.4 podem ser decididos juntos. Estimativa: ~4-8h
distribuída (não técnica).

---

### R14. Aceite completo do menu `m`/`MOVE` do Navigator — concluído em 2026-10-17

**Origem:**
- [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) — §9 (Pendencias apos v3) lista 5 itens genuínos.

**Consolidação:** os 5 itens do §9 do plano foram agrupados em
**um único item R14** porque compartilham a mesma fixture (HOME
temporário, renderer OpenTUI autenticado) e o mesmo ensaio
encadeado pode cobrir D.6 + regressão completa + verificações
globais. Os 58 testes TUI + 24 HTTP testes + 25 snapshots em 5
resoluções eram evidências anteriores de cobertura parcial; o smoke autenticado,
a matriz adversarial/visual e o aceite do operador foram concluídos e registrados
no [relatório R14](../reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md).

**Prioridade:** P3 (operacional; bloqueia o aceite do menu mas
não a implementação — feature já é funcional via testes).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ P.1 — `Transitions.planTransition` (`transitions.ts:22-51`) e tipos derivados dos schemas reais.
- ✅ P.2 — `grantsFor()` (`transitions.ts:53-78`) com archive no campo correto, metadata ausente e direitos dependentes de estado.
- ✅ P.3 — sete testes em `transitions.test.ts`; 40 combinações (5 destinos × 8 estados), cenários de reviews, grants e metadata ausente.
- ✅ P.4 — imports da TUI sem entrada raiz servidor; typecheck dos dois pacotes passa.
- ✅ T.1..T.10 — estado de menu separado, fases picker/param/confirmação/envio/resultado parcial, `m` em browse, Restore-first com revalidação, etc.
- ✅ D.1..D.5 — ADR 0028 atualizada; `JOURNAL_MAINTENANCE.md` sincronizado; plano principal e índice coerentes; capabilities verificadas.
- ✅ D.6 — operador aceitou o fluxo no HOME temporário via renderer OpenTUI autenticado; evidência no relatório.
- ✅ Regressão completa TUI: 676 passou, 1 skipped, 0 falhas; o HOME/state de teste foi isolado sob `/tmp`.
- ✅ Verificações globais: typecheck 13/13, capabilities e `git diff --check` nos dois repositórios.
- ✅ Cobertura adversarial §6.2: 40 estados, reviews bloqueadoras/não bloqueadoras e statuses históricos, grants parciais e metadata ausente.
- ✅ Cobertura visual/concorrente §6.3: 25 snapshots focados em 5 resoluções, limite de oito operações e rejeição de um nono handle, seleção/revisão e Restore-first.

**Pendências atuais:**

- [x] Smoke no HOME temporário autenticado; cinco destinos exercitados, Restore-first confirmado novamente e estados persistidos verificados por leitura autorizada. Matriz 5×8 executada como fixture sintética; archived+protected identificado como estado sintético defensivo.
- [x] Regressão completa da TUI: 676 passou, 1 skipped, 0 falhas; sem regressões novas reproduzidas.
- [x] Verificações globais: `positronic-typecheck.sh` 13/13, capabilities verde, diffs limpos no superprojeto e submódulo.
- [x] Cobertura adversarial §6.2: 40 combinações, variantes de reviews e grants documentadas no relatório.
- [x] Cobertura visual/concorrente §6.3: 25 snapshots focados em cinco resoluções; oito movimentos incertos simultâneos preservados e nono handle bloqueado.
- [x] Relatório `reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md` registra SHAs-base, smoke, eventos de audit e contagens reais.
- [x] D.6 e os nove critérios DoD do plano original marcados como aceitos em fixture.

**Critério de aceite:**

- Relatório em `reports/` com data, commit hash, 5 destinos ×
  8 estados executados, snapshots dos cenários/resoluções necessários com contagem real, audit
  inspecionado.
- §6.2: 40 combinações e 5 cenários de reviews, com estados sintéticos identificados.
- §6.3: cobrir os cenários da fonte e registrar a contagem real, sem mínimo inventado.
- Regressão completa TUI sem regressões novas; registrar falhas históricas
  apenas se reproduzidas no ambiente atual.
- `./positronic/scripts/positronic-typecheck.sh` 13/13 verde.
- `git diff --check` superprojeto + submódulo sem erros de whitespace.
- `bun run docs:capabilities:check` verde (já está).
- Os nove critérios do DoD §7 do plano de origem demonstrados e marcados
  `[x]`, incluindo aceite do operador em fixture; 8/9 não encerra R14.

**O que precisamos para fechar:**

Nenhuma pendência técnica de R14 permanece. O runner reutilizável é o teste
integrado `packages/tui/test/fixture/journal-remote.tsx`, invocado pela suíte
HTTP de `packages/opencode`; o relatório registra os SHAs-base e as evidências.

**Estado:** concluído para fixture isolada. O uso em HOME real e gates de
produção continua sujeito à autorização e aos gates da fase F3.

---

### F3B. F3 Acceptance Gate — sub-item `agent.*` (antigo R15)

> **Nota editorial (2026-10-17 — nona janela — revisão profunda; atualizado
> em 2026-10-17):** este item rastreia o antigo R15 ("smoke pós-instalador
> F3 do agente global em HOME real"). F3B compartilha com o aceite F3A,
> agora no plano F3, o pré-requisito externo (installer F3), mas permanece
> uma entrega residual independente. R15 é preservado no
> [§"Índice remissivo R-original"](#índice-remissivo-r-original-r1-r15).

**Origem:**
- [CAPABILITY_GLOBAL_AGENT_HOME_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) — §"Compatibilidade" declara: *"O instalador F3 ainda nao existe: seu smoke test fica como aceite pendente."*

**Prioridade:** P3 (operacional; bloqueia o rollout para produção
do instalador F3 mas não a implementação subjacente — toda a
infraestrutura runtime, identity, AGENTS, journals, capability
document e templates já está 100% entregue e testada).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ `GlobalAgent.Service` (`@positronic/global-agent/src/service.ts:14-217`) implementa `context()`, `identity()`, `writeSoul`, `readHarnessDocument` e `writeHarnessDocument` com capacidade de identity leitura + edição trust-bound (CAS, SHA-256, symlink-safe, surrogate-safe). TSDoc anota `@capability experimental.positronic.agent.identity.read`.
- ✅ Capability document [`agent.md`](../capabilities/agent.md) gerada e indexada em [`capabilities/README.md`](../capabilities/README.md). `bun run docs:capabilities:check` passa verde.
- ✅ Templates deployados em `positronic/share/templates/identity/`: `AGENTS.md` (120 linhas, 6.5KB), `SOUL.md` (3.9KB), `USER.md` (3.1KB). Versões em `share/templates/global-skills/` (12 skills).
- ✅ `positronic/scripts/positronic-dev.sh:5,10,26-29,39,59-79` exporta `POSITRONIC_HOME`, isola runtime em `runtime/{data,config,state,cache,tmp}`, semeia skills globais via `seed_global_skills` (instalação com `install -m 600`, sem overwrite).
- ✅ HOME real existe desde 2026-09-23: `~/.positronic/AGENTS.md` (5.7KB), `~/.positronic/identity/SOUL.md` (3.9KB), `~/.positronic/identity/USER.md` (3.8KB), `~/.positronic/policy.json` (80B), `~/.positronic/state.json` (94B), `~/.positronic/memory.sqlite` (57KB) — todos 0600.
- ✅ Consumido em 3 lugares: `system.ts:85` (prompt legado), `system-context/positronic.ts:20` (System Context V2), `positronic.ts:347` (handler HTTP).
- ✅ READMEs atualizados (`positronic/docs/MEMORY_DREAM.md`, `JOURNAL_MAINTENANCE.md`, `ARCHITECTURE.md` lista 0001-0017), ADR 0017 vigente.
- ✅ Testes: **42 pass / 234 expect / 0 fail** em `bun test` no package `positronic-global-agent` (`service.test.ts` + `harness.test.ts`).
- ❌ Smoke pós-instalador F3 (item genuíno): exige **HOME de usuário alvo** (não HOME temporário isolado), versão **instalada** do launcher (não dev script), e TUI real para confirmar `~/.positronic/` final com os 12 templates de skill + AGENTS/SOUL/USER + policy.json.

**Pendências atuais:**

- [ ] Entrega de uma versão candidata do [instalador F3](./POSITRONIC_F3_EXECUTION_PLAN.md) — **pré-requisito externo**; o aceite ocorre antes de declarar F3 concluída.
- [ ] Reusar harness ou driver de smoke em `packages/opencode/scripts/global-agent-home-post-install.ts` (`bun scripts/global-agent-home-post-install.ts` no package `opencode`) para instalação autorizada, TUI real, contexto, estrutura final, identidade e preservação de arquivos preexistentes.
- [ ] Pontos de aceite do smoke pós-instalador:
  1. `~/.positronic/AGENTS.md` semeado do template em destino novo; arquivo preexistente preservado byte a byte.
  2. `~/.positronic/identity/SOUL.md` + `USER.md` semeados quando ausentes; personalizações existentes preservadas.
  3. `~/.positronic/policy.json` instalado com `noclobber` (sem sobrescrever policy do operador).
  4. Skills do conjunto de templates da release (12 no baseline auditado), sem overwrite, novos arquivos 0600 e diretórios 0700.
  5. `~/.positronic/runtime/{data,config,state,cache,tmp}/` criados e isolados.
  6. TUI abre, prompt legado recebe `<positronic_global_agent>...</positronic_global_agent>` injetado em cada turno.
  7. System Context V2 também recebe a injeção; observar payload/provider na fixture, sem pressupor endpoint de debug inexistente.
  8. HTTP sem autenticação → 401; HTTP autenticado sem `LocalOperator` → 403 na escrita SOUL/harness. Apenas canal local confiável in-process recebe `LocalOperator`; localhost/bearer não o concedem.
  9. Estado antigo em `~/.local/share/positronic` permanece intocado.
  10. Override `POSITRONIC_HOME=$HOME/.local/share/positronic` seleciona o
      estado antigo; verificar compatibilidade antes do uso e documentar
      rollback. O override não desfaz seed, migra dados nem garante leitura
      de layouts Journal/Memory legados pela build atual.
- [ ] Relatório em `positronic/docs/reports/POSITRONIC_GLOBAL_AGENT_HOME_SMOKE_2026-MM-DD.md` com data, commit hash, cópia das 10 observações + estrutura de `~/.positronic/` final (redigida/sanitizada).
- [ ] Atualizar a pendência em prosa de §"Compatibilidade" do plano original,
      com nota "Smoke pós-instalador F3 verificado" e referência ao relatório.

**Critério de aceite:**

- Relatório em `reports/` com data, commit hash do instalador F3,
  10 pontos de aceite confirmados.
- Pendência de §"Compatibilidade" resolvida em prosa, com referência ao relatório.
- §"Validação" do plano original (testes V2 + `docs:capabilities:check`)
  permanece verde.
- Typecheck escopado de `positronic-global-agent` e `positronic-projects`
  continua passando.

**O que precisamos para fechar:**

1. Conclusão do instalador F3 (pré-requisito).
2. Driver de smoke reutilizável (~100 linhas, baseado em
   `Runtime/Driver` ou `E2ETestRuntime` se existir).
3. Relatório com 10 pontos de aceite.

**Recomendação:** P3 genuíno, sem owner atual. Executar como
gate após a entrega de uma versão candidata do instalador, antes do fechamento F3.
F3A já está integrado ao DoD do
[`POSITRONIC_F3_EXECUTION_PLAN.md`](./POSITRONIC_F3_EXECUTION_PLAN.md).
Manter F3B aberto neste plano enquanto a versão candidata não estiver
disponível.
Estimativa inicial de smoke + relatório: ~1-2h, sujeita ao ambiente alvo.

---

## Macro: "Fechamento de plano arquivado"

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Os itens R10, R11, R12, R14, F3B (antigo R15) seguem o mesmo
> padrão operacional de fechamento:

1. Reusar fixtures existentes; criar driver de smoke apenas se necessário em
   `packages/opencode/scripts/<nome>.ts` (executável via
   `bun scripts/<nome>.ts` no package `opencode`; aliases `scripts:*`
   exigem registro prévio em `package.json`).
2. Execução do smoke no ambiente exigido pelo item: fixtures em HOME
   temporário para R10/R11/R12/R14; instalação autorizada em HOME alvo para F3B.
3. Relatório em `positronic/docs/reports/POSITRONIC_<NOME>_2026-MM-DD.md`
   com data, commit hash, observações e transcrições sanitizadas.
4. Atualizar os critérios comprovados e as pendências em prosa no plano
   arquivado de origem, com remissão ao relatório; fechar o item agregado
   somente quando todos os seus critérios forem satisfeitos.

A próxima execução deve seguir os critérios aplicáveis, sem criar drivers
redundantes nem marcar caixas sem evidência. Estimativas e bloqueios
específicos continuam em cada item individual.

## Sequência lógica de execução (por fase)

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Revisão final: 12 entregas consolidadas, 15 unidades de acompanhamento
> e 14 abertas (R13.3 resolvido localmente). As seis frentes abaixo
> são agrupamentos, não bloqueios sequenciais. R9/R10/R12/R14 e fixtures
> R11 podem avançar sem aguardar o installer F3.

### Fase 0 — Formalização do contrato CLI e regressão (sem ordem)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| E1 | **R8** ADR 0029 + regressão subprocesso | Editorial + teste | concluído em 2026-10-17 | nenhum |

**Justificativa:** formalização editorial com regressão de exit codes
para aceite. Não bloqueia outras frentes; alocar número de ADR somente
ao redigir, sem disputar o mesmo slot com R13.2/R13.4.

### Fase 1 — Quick wins `project.*` (P1+P2, código novo, sem dependências externas)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| P1.1 | **R2** `project.list.orphans` (CLI + slash opcional + cap doc) | Código + teste | ~4h | decisão de escopo |
| P1.2 | **R3'** Parity HTTP `clone` + `clone/analyze` (PR único com R3'.a-d) | Código + teste | ~6-8h | decisão de autorização/confinamento remoto |

**Justificativa:** R2 e R3' não dependem de nada externo e são
os itens de melhor relação custo/benefício. Devem ser os
**primeiros PRs** a abrir depois das correções editoriais.

### Fase 2 — Gates humanos `journal.*` (P2, dependentes de operador)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| J2.1 | **R13.3** Importação/revisão local das 117 entradas | Resolvido | concluído | ADR 0023 + relatório GLOBAL_IMPORT |
| J2.2 | **R13.2** Purge rejeitado nesta revisão | Resolvido | concluído | ADR 0030 aceita |
| J2.3 | **R13.4** Retenção por classe | Resolvido | concluído | ADR 0030 aceita; quotas vigentes |
| J2.4 | **R13.1** Gate G2 (preflight read-only autorizado) | Operacional | em execução | plano de recuperação + autorização específica para qualquer escrita |

**Justificativa:** R13.3 tem fechamento local documentado, sem
dependência de fixtures R11. R13.2/R13.4 foram decididos em uma ADR para
evitar políticas de retenção redundantes. R13.1 autoriza apenas ações reais
explícitas; a autorização atual cobre somente o preflight read-only.

### Fase 3 — Smoke técnico-mecânico `journal.*` (P2, código)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| J3.1 | **R11** Pipeline Stage II integrado e HTTP aplicado | Aceite + cobertura | ~6-8h | fixture revisada; decisão se alterar evidência |

**Justificativa:** todos os sub-itens podem ser exercitados em fixtures
sintéticas revisadas. Modificar a identidade material em R11.1 exige
decisão prévia; operações em HOME real exigem R13.1 e escopo autorizado.

### Fase 4 — Aceite residual F3B (P3, dependente do installer F3)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| F4.1 | **F3B** Smoke pós-instalador F3 do agente global (`agent.*`) | Operacional | 1-2h | **F3 installer** |

O F3A foi movido para o Definition of Done do
[`POSITRONIC_F3_EXECUTION_PLAN.md`](./POSITRONIC_F3_EXECUTION_PLAN.md).
F3B continua neste plano como aceite operacional separado, com o mesmo
pré-requisito de uma versão candidata do installer F3. Executá-lo antes do
fechamento F3 e registrar o relatório especificado em F3B.

### Fase 5 — Smokes independentes do installer F3

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| S5.1 | **R10** Smoke schedule (3 planos consolidados) | Operacional + diagnóstico | ~1h + diagnóstico HTTP a estimar | operador + provider + efeito observável |
| S5.2 | **R12** Skill memory-navigator (SW3.1) | Operacional | 1-2h | provider LLM |
| S5.3 | **R14** Aceite menu `m` Navigator | Concluído em 2026-10-17 | — | HOME temp + renderer autenticado |
| S5.4 | **R9** Smoke E2E MCP 4 servidores | Operacional + fixtures | 4-8h | imagens locais + Docker + credenciais/fixtures |

**Justificativa:** não exigem entrega nova de runtime, mas podem exigir
drivers e testes adicionais. Dependem dos recursos listados, não de F3
nem das fases anteriores. Podem avançar em paralelo, conforme disponibilidade.

### Item de backlog standalone (sem fase)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| B1 | **R1** Reconciliação `Project.Service` upstream | Código + ADR | concluída em 2026-10-17 | nenhum |

**Atualização:** R1 concluída com seleção local à execução Effect e
resolver upstream compartilhado. Não depende do installer F3 nem é
pré-requisito das demais frentes; B1 permanece como referência histórica.

## Mapa de dependências R-original

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Mapa explícito das dependências cruzadas entre os itens
> originalmente numerados R1-R15. A dependência R11.3 → R13.3 da
> revisão anterior foi retirada: vale revisão da própria fixture, não
> daquele inventário histórico. F3A pertence ao DoD F3; F3B exige installer;
> ações de R11 em HOME real exigem autorização específica R13.1.

```
            ┌── R8 (Fase 0 — sem ordem)
            │
   Fase 1 ──┼── R2 (autocontido)
            ├── R3' (autocontido — PR único com 4 sub-itens)
            │
   Fase 2 ──┼── R13.3 (resolvido: importação local)
            ├── R13.2 (autocontido)
            ├── R13.4 (autocontido)
            ├── R13.1 ──────► autoriza ações específicas em HOME real
            │
   Fase 3 ──┼── R11.1 (resolvido: ADR 0024 + regressão)
            ├── R11.2 (recovery retract após archive)
            ├── R11.3 (fixture sintética revisada; independente de R13.3)
            └── R11.4 (pipeline integrada; R11.1 resolvido)
   Fase 4 ──┼── F3B (pré-requisito: F3 installer; F3A está no DoD F3)
            │
   Fase 5 ──┼── R10, R14, R12, R9 (todos independentes)
            │
   Backlog ─┼── R1 (concluída em 2026-10-17; sem dependência F3)
```

## Índice remissivo R-original (R1-R15)

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Tabela de remissão entre a numeração **antiga** (R1-R15, usada
> nas janelas anteriores de auditoria) e a **nova** numeração
> por fase. Preserva a rastreabilidade histórica das decisões.

| Antigo | Novo | Capability | Tipo | Fase |
|---|---|---|---|---|
| R1 | **R1** (concluído) | `project.*` | Código + ADR | Backlog (B1), encerrado |
| R2 | **R2** (mantido) | `project.*` | Código | Fase 1 (P1.1) |
| R3 | **R3'.a** (mesclado) | `project.*` | Código | Fase 1 (P1.2) |
| R4 | **R3'.b** (mesclado) | `project.*` | Código | Fase 1 (P1.2) |
| R5 | **R3'.c** (mesclado) | `project.*` | Código | Fase 1 (P1.2) |
| R6 | **R3'.d** (mesclado) | `project.*` | Teste | Fase 1 (P1.2) |
| R7 | **F3A** (movido para F3) | `project.*` | Operacional | F3.1 / DoD do installer |
| R8 | **R8** (mantido) | cross-cutting | ADR + teste de CLI | Fase 0 (E1) |
| R9 | **R9** (mantido) | `mcp.*` | Operacional | Fase 5 (S5.4) |
| R10 | **R10** (mantido) | `schedule.*` | Operacional | Fase 5 (S5.1) |
| R11 | **R11** (mantido) | `journal.*` | Código + operacional | Fase 3 (J3.1) |
| R12 | **R12** (mantido) | `memory-navigation-workflow` | Operacional | Fase 5 (S5.2) |
| R13.1 | **R13.1** (mantido) | `journal.*` | Humano | Fase 2 (J2.4) |
| R13.2 | **R13.2** (decidido: purge rejeitado) | `journal.*` | ADR 0030 | concluído |
| R13.3 | **R13.3** (resolvido localmente) | `journal.*` | Evidência de importação | Fase 2 (J2.1) |
| R13.4 | **R13.4** (decidido: retenção indefinida) | `journal.*` | ADR 0030 | concluído |
| R14 | **R14** (concluído em 2026-10-17) | `journal.*` | Aceite em fixture | Fase 5 (S5.3) |
| R15 | **F3B** (mantido) | `agent.*` | Operacional | Fase 4 (F4.1) |

**Total:** 15 itens antigos → 12 entregas após R3-R6 → R3', das quais 11
permanecem neste plano após mover F3A para F3. F3A e F3B compartilham o
pré-requisito do installer, mas são aceites em planos distintos. Expandindo
R13: 14 unidades neste plano, das quais R13.3 resolvida localmente e 12
abertas. Os quatro sub-itens
R11 são critérios internos, não novas unidades desse total.

## Definition of Done

> **Reorganizado em 2026-10-17 (nona janela — revisão profunda) por
> fase de execução.** Itens listados na mesma ordem da
> [§"Sequência lógica de execução (por fase)"](#sequência-lógica-de-execução-por-fase).

### Fase 0 — Editorial

- [x] **R8** ADR 0029 aceita e indexada em `AGENTS.md`, com regressão
      subprocesso dos códigos 4/2/fallback 1.

### Fase 1 — Quick wins `project.*`

- [ ] **R2** resolvido conforme decisão de escopo: método/CLI/testes e
      cap doc `experimental.positronic.project.list.orphans` se implementado;
      ou filtro documentado com redução explícita de escopo, sem anunciar
      CLI/capability inexistentes.
- [ ] **R3'** Parity HTTP `clone` + `clone/analyze` entregue num
      PR único: R3'.a (endpoint `cloneProject`),
      R3'.b (endpoint `cloneProjectAnalyze`), R3'.c (handlers),
      R3'.d (cinco casos básicos HTTP + autorização/confinamento). Cap docs
      `experimental.positronic.project.clone[.analyze]` regeneradas.

### Fase 2 — Gates humanos `journal.*`

- [x] **R13.3** Importação/revisão local das 117 entradas registrada
      na ADR 0023 e no relatório GLOBAL_IMPORT; G2 geral preservado.
- [x] **R13.2** Purge físico rejeitado nesta revisão na ADR 0030; continua
      desativado até nova ADR e autorização própria.
- [x] **R13.4** Retenção por classe indefinida registrada na ADR 0030; quota
      individual vigente preservada, sem quota conjunta.
- [ ] **R13.1** Preflight de metadados read-only concluído; aceite G2 em HOME
      real permanece pendente de plano de recuperação e autorização específica,
      com corte/replay/rollback demonstrados para o alvo autorizado.

### Fase 3 — Smoke técnico-mecânico `journal.*`

- [x] **R11.1** Contrato restore/evidência alinhado à ADR 0024 e testado;
      fonte preserva identidade quando o documento não muda.
- [x] **R11.2** Fault injection em SQLite após retract e antes do ACK da
      outbox; recovery helper confirma sem duplicar e preserva suporte
      independente. O tick e a reautorização do worker seguem como limite
      explicitado no relatório.
- [x] **R11.3** HTTP aplicado exercitado com grants, manifesto, identidade
      estável, dry-run/apply/reapply e drift; schema SDK/documentação alinhados.
- [ ] **R11.4** Pipeline integrado (inventário → backup → conversão →
      verificação/dry-run → apply → bridge/replay → Memory final), com cinco
      entradas e replay 3→1→5→2→4. O harness já compõe rota HTTP, IDs estáveis e
      adapters SQLite/Graphify, mas injeta o adapter de bridge; falta executar
      `MemoryAccess`/recovery de produção no mesmo ensaio, conforme
      `reports/POSITRONIC_STAGE_II_RECONCILE_2026-10-17.md`.
- [ ] **R11** consolidado: fechar somente os marcos Stage II comprovados.

### Fase 4 — Aceite residual F3B (P3, dependente de F3 installer)

- [ ] **F3B** Smoke pós-instalador F3 do agente global (`agent.*`)
      registrado em
      `reports/POSITRONIC_GLOBAL_AGENT_HOME_SMOKE_2026-MM-DD.md`
      com 10 pontos de aceite confirmados; pendência em prosa de
      §"Compatibilidade" do plano original resolvida com remissão ao relatório.

### Fase 5 — Smokes independentes do installer F3

- [ ] **R10** (smoke operacional ponta-a-ponta dos 3 planos de
      schedule) registrado em `positronic/docs/reports/` com data,
      commit hash, efeitos observados, controles de escopo, diagnóstico da
      suíte HTTP e transcrição sanitizada do `audit.jsonl`; pendências
      correspondentes dos três planos de origem atualizadas com evidências.
- [ ] **R12** (avaliação supervisionada da skill
      `memory-navigation-workflow`) registrado em
      `reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_2026-MM-DD.md`;
      SW3.1 e critérios comprovados do DoD §8 atualizados, com isolamento
      por evidência autorizada no mesmo grafo global.
- [x] **R14** (aceite completo do Navigator category-move)
      registrado em
      `reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md`;
      D.6 + DoD §7 marcados `[x]`.
- [ ] **R9** (smoke E2E MCP 4 servidores) registrado em
      `TEST-GUIDE.md` com data, commit hash e IDs de imagem;
      `tools/list` validado para os 4; reconexão em sessão ativa
      comprovada para os quatro servidores no broker v2.

### Backlog standalone

- [x] **R1** Reconciliação `Project.Service` upstream implementada
      com testes e ADR 0007 §6 atualizada com nova precedência +
      nota de supersedência.

### Marcos globais (transversais a todas as fases)

- [ ] **R13** consolidado: registrar decisões e limites na próxima
      versão do plano de origem, sem fechamento automático das 11 caixas do DoD.
- [ ] `./positronic/scripts/positronic-typecheck.sh` passa.
- [ ] `bun run docs:capabilities:check` passa sem drift.
- [ ] Cap doc regenerada com os novos capabilities
      (`experimental.positronic.project.list.orphans` quando R2
      implementar, sem novas tags para R3'/R3'.a-d porque já
      existem; reconcile já existe, alinhar seus identificadores em R11.3).
- [ ] Aceites operacionais de cada item registrados nos respectivos
      relatórios/guia, com data, commits e remissão neste plano; não exigir
      um cenário único que misture fixtures temporárias e HOMEs reais.

> Itens continuam `[ ]` aguardando owner + data alvo. Promover para
> `[x]` somente com evidências do critério e decisões aplicáveis; commit/push
> não substituem aceite e só são feitos quando solicitados.
> R13.3 já tem evidência versionada de execução local.
> Última auditoria: 2026-10-17 (revisão adicional de consistência documental).

## Priorização sugerida

> **Reorganizada em 2026-10-17 (nona janela — revisão profunda) por
> fase de execução.** Itens na mesma ordem da
> [§"Sequência lógica de execução (por fase)"](#sequência-lógica-de-execução-por-fase).

| Fase | Item | Esforço | Risco | Bloqueio | Recomendação |
|---|---|---|---|---|---|
| 0 | R8 (ADR exit code + teste) | concluído | baixo | nenhum | Aceita e documentada |
| 1 | R2 (`orphans()`) | ~4h | baixo | decisão de escopo | Em paralelo com R3' |
| 1 | R3' (parity HTTP clone + analyze) | ~6-8h | médio | autorização/confinamento remoto | **Próximo PR** |
| 2 | R13.3 (importação/revisão local 117) | concluído | baixo | nenhum | Não repetir importação |
| 2 | R13.2 (ADR purge — proposta reversão) | ~2-4h | baixo | decisão editorial | Em paralelo com R13.4 |
| 2 | R13.4 (ADR política retenção/quota individual) | ~2-4h | baixo | nenhum | Em paralelo com R13.2 |
| 2 | R13.1 (G2 autorização + aceite) | autorização ~30min; execução a estimar | médio | operador + alvo/ação definidos | Autorizar e demonstrar corte/replay/rollback específicos |
| 3 | R11 (aceite Stage II reconcile) | ~6-8h | médio | fixture revisada; decisão se mudar contrato | Independente de R13.3 em fixture |
| 4 | F3B (smoke F3 — global-agent) | ~1-2h | baixo | instalador F3 + HOME real | P3 backlog; bloqueador DoD F3 |
| 5 | R10 (smoke operacional schedule) | ~1h + diagnóstico HTTP a estimar | médio | operador + TUI + provider + efeito observável | Backlog operacional; gate do F3 ou demanda real |
| 5 | R12 (avaliação supervisionada skill navigation) | ~1-2h | baixo | LLM real + projeto temp | P3 operacional; gate F4 |
| 5 | R14 (aceite Navigator category-move) | Concluído | baixo | HOME temp + renderer | Aceite de fixture concluído; gates de produção seguem em F3 |
| 5 | R9 (smoke E2E MCP v2, 4 servidores) | ~4-8h + Docker | médio | imagens/configuração v2 + credenciais/fixtures + sessão | Aceite do broker v2 / demanda real |
| B1 | R1 (reconciliação upstream) | concluído | médio | nenhum | Entregue em 2026-10-17; ver relatório R1 |

## Rollback / plano B

- R3' (HTTP clone + clone/analyze): retirar endpoints/handlers adicionados
  em alteração revisada. Clones já criados e efeitos de chamadas HTTP não
  são desfeitos pela retirada da API; preservar diretórios até decisão de cleanup.
- R2 (`orphans()`): retirar método/CLI aditivos em alteração revisada,
  sem remover diretórios que tenham sido apenas diagnosticados pela listagem.
- R1 (reconciliação): reverter em conjunto a composição `withSession()`
  nos hosts V2/legado e em `GlobalAgent.context()` para retomar seleção
  somente por `restore()`/estado do operador; registrar reversão normativa
  da ADR 0007. Não requer migração de dados: schema de `state.json` e
  identidades das capsules foram preservados.
- R8 (ADR exit code): contrato já implementado; ADR e testes não alteram runtime
  não exigem rollback de dados.
- R9: registrar inventário/configuração antes do ensaio, usar dados de
  fixture e definir cleanup de containers, instalações e mounts criados.
  Chamadas externas podem ter efeitos próprios; retirar o driver não os desfaz.
- R10: isolar HOME e diretórios de efeitos, controlar ocorrências para evitar
  disparos extras e preservar IDs/histórico antes do cleanup. Um retry pode
  duplicar efeito externo; falhas exigem diagnóstico mesmo com testes focados verdes.
- R11: em fixture, descartar apenas o estado sintético criado pelo ensaio.
  Em HOME real, pausa, manifesto e plano de rollback devem preservar notas,
  estado/outbox e suportes; não tratar importação/replay como rollback trivial.
  Mudança de identidade de evidência requer decisão e estratégia própria.
- R12: criar dados/grants apenas na fixture e registrar chamadas do agente;
  consultas não devem escrever nem iniciar Dream/rebuild. Preservar evidência
  de qualquer escrita indevida antes de descartar o estado sintético.
- R13: decisões não desfazem operações já executadas. Revogar autorização
  interrompe novas ações de G2; aplicar o rollback previamente demonstrado
  se necessário, preservando evidências e estado. R13.2
  (proposta purge) é texto, não permissão implícita de execução. R13.3
  é importação local concluída: não desfazer/repetir dados automaticamente.
  R13.4 (retenção) é decisão de política.
- R14: o ensaio move, arquiva e restaura notas sintéticas; não é somente
  leitura. Preservar handles de operações incertas e seus resultados antes
  do cleanup da fixture, sem mutações compensatórias automáticas.
- F3B: instalação/seed e teste de escrita local podem alterar HOME.
  Preservar bytes/revisões preexistentes, definir cleanup explícito e usar
  identidade de fixture para escrita. Override `POSITRONIC_HOME` seleciona
  outro estado, não migra nem desfaz alterações; validar compatibilidade
  antes de usar HOME antigo. Falhas podem estar no launcher ou no runtime.

## Status atual e histórico

**Precedência:** os registros das janelas anteriores são históricos.
Números de ADR, contagens, dependências e afirmações de pendência daqueles
registros não substituem os critérios atualizados na revisão final abaixo.

- **2026-10-17** — Plano criado. Consolida os 7 itens em aberto
  remanescentes da auditoria dos 4 planos da capability `project.*`.
  Os planos de origem
  ([PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md),
  [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md),
  [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md))
  foram arquivados em `closed/`. Os 2 itens já resolvidos do
  PROJECTS_PLAN (duplicata `/projects`, persistência `state.json`)
  foram marcados `[x]` no plano arquivado.
- **2026-10-17 (segunda janela)** — Expansão do plano para agregar
  Skills. Arquivados:
  [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md)
  (100% implementado) e
  [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)
  (F4 concluído, único gap genuíno: ADR 0029 — `process.exitCode`
  preservation — agora item R8).
- **2026-10-17 (terceira janela)** — Expansão do plano para agregar
  MCP. Arquivados:
  [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md)
  (v2 concluída; aceite operacional pendente) e
  [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md)
  (implementação concluída; `tools/list` AgentMail/Deep
  Research/Notes + reconexão em sessão ativa pendente).
  Itens consolidados como **R9** (smoke E2E MCP dos 4 servidores do
  Percival Bench em sessão Positronic ativa). Plano agregador agora
  cobre **9 itens em aberto** distribuídos por 3 capabilities
  (`project.*` R1-R7, `skill.*` R8, `mcp.*` R9).
- **2026-10-17 (quarta janela)** — Expansão do plano para agregar
  Schedule. Arquivados:
  [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md)
  (implementação 100% entregue; smoke externo delegado aqui),
  [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md)
  (TUI sem `n` + `grants-view` implementado; smoke UX delegado aqui)
  e
  [SCHEDULE_PREAPPROVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md)
  (5 épicos 100% entregues; smoke holístico delegado aqui). Os
  três itens foram consolidados em **R10** porque compartilham
  fixture-base (sessão global + projectPath + grant aprovado) e
  podem ser exercitados em um único ensaio encadeado. Plano
  agregador agora cobre **10 itens em aberto** distribuídos por
  4 capabilities (`project.*` R1-R7, `skill.*` R8, `mcp.*` R9,
  `schedule.*` R10). Cobertura automatizada conferida: 34 testes
  do package `positronic-schedule`, 7 do HTTP schedule test e 13
  da TUI `schedule-workshop.test.tsx` — todos verdes.
- **2026-10-17 (quinta janela)** — Expansão do plano para agregar
  Journal / Memory navigation. Arquivados 5 planos:
  [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md)
  (Bridge/outbox/inventário implementados sob gate G2; restore
  com nova `evidenceID` + recovery retract + Reconciliation.apply
  + pipeline integrado delegados como **R11**),
  [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md)
  (issue 0013 totalmente implementada — 263 testes verdes; **0
  itens genuínos em aberto**, análogo a ISSUE_0011 — arquivado
  sem item R; único limite documentado é correlação de HOME real
  fornecido pelo operador),
  [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md)
  (SW0-SW2/SW4 entregues; SW3.1 avaliação supervisionada
  delegada como **R12**),
  [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md)
  (J-1..J-21 entregues; 4 gates humanos [G2 + ADR 0029 purge +
  revisão humana 117 entradas + quota/retensão Memory]
  delegados como **R13**),
  [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md)
  (planejador puro + menu `m`/`MOVE` + Restore-first
  implementados; D.6 + regressão completa + verificações globais
  + cobertura adversarial/visual integral delegados como
  **R14**). Plano agregador agora cobre **14 itens em aberto**
  distribuídos por 5 capabilities (`project.*` R1-R7, `skill.*`
  R8+R12, `mcp.*` R9, `schedule.*` R10, `journal.*` R11+R13+R14).
  Cobertura automatizada conferida: 64 testes do package
  `positronic-journal` (transitions, restore-recovery,
  reconciliation-apply, inventory, source, outbox, sync,
  bridge-adversarial, navigator), 24 do HTTP
  `httpapi-positronic-journal.test.ts` +
  `journal-maintenance.test.ts` + `journal-bridge-g2.test.ts`,
  58 da TUI (journal-actions, navigation, workspace, maintenance,
  route, inspection) com 25 snapshots em 5 resoluções — todos
  verdes; `bun run docs:capabilities:check` passa; SKILL
  `memory-navigation-workflow` deployada em
  `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md`
  (0600, 100 linhas, `cmp` confirmou igualdade com template).
- **2026-10-17 (sexta janela)** — Expansão do plano com o último
  plano da capability `agent.*`. Arquivado:
  [GLOBAL_AGENT_HOME_PLAN](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md)
  (100% implementado: `GlobalAgent.Service` com 5 métodos CAS/symlink/surragate-safe; templates `AGENTS.md`/`SOUL.md`/`USER.md` deployados em `positronic/share/templates/identity/`; HOME real existe desde 2026-09-23 com AGENTS/SOUL/USER/policy/state/memory.sqlite todos 0600; 42 testes verdes / 234 expect / 0 fail; consumido em 3 lugares — prompt legado, System Context V2 e HTTP handler). Único item genuíno (smoke pós-instalador F3 do agente global em HOME real, §"Compatibilidade") consolidado como **R15**.
  Plano agregador agora cobre **15 itens em aberto** distribuídos
  por **6 capabilities** (`project.*` R1-R7, `skill.*` R8+R12,
  `mcp.*` R9, `schedule.*` R10, `journal.*` R11+R13+R14,
  `agent.*` R15). O R15 é o **último bloqueador externo
  conhecido** antes do instalador F3 fechar — toda a infraestrutura
  runtime, identity, AGENTS, journals e capability document já está
  entrega e validada em `bun run docs:capabilities:check` + 42
  testes verdes do package `positronic-global-agent`.
- **2026-10-17 (sétima janela — auditoria cruzada de ADRs):**
  Verificação dos 15 itens em aberto contra o catálogo de 29 ADRs
  vigentes em `positronic/docs/decisions/`. Identificadas **6
  inconsistências** (2 críticas, 2 moderadas, 2 menores) entre o
  conteúdo do plano e as decisões ratificadas:

  | # | Severidade | Item | Correção aplicada |
  |---|---|---|---|
  | 1 | 🔴 Crítica | R8 | Renomeado "ADR 0019" → "ADR 0029" (slot 0019 ocupado pela [ADR Heartbeat global](../decisions/0019-heartbeat.md)) |
  | 2 | 🔴 Crítica | R13.4 | Reescrito para refletir que **quota conjunta Journal/Memory não é objetivo aprovado** (ADRs 0022/0027); passou a falar em quota individual + retenção por classe |
  | 3 | 🟡 Moderada | R1 | Declarado explicitamente que a precedência proposta **altera** a ADR 0007 §6 vigente (não apenas "documenta") |
| 4 | 🟡 Moderada | R13.2 | A auditoria identificou mudança de política; a decisão foi formalizada e ratificada na ADR 0030, que rejeita purge físico e fixa retenção indefinida |
  | 5 | 🟢 Menor | R11 | Notado que capability `journal.reconcile` precisa ser adicionada como extensão formal da ADR 0023 (não listada entre as ratificadas) |
  | 6 | 🟢 Menor | Front-matter | ADRs 0019 (Heartbeat) e 0020 (Schedule authorization) adicionadas à lista de vigentes (lista passou de 13 → 15 ADRs; ordenação numérica corrigida) |

  Nenhuma entrega de código foi revertida; as correções são
  **editoriais** e ajustam a **contratualidade** dos itens em
  aberto para alinhá-la ao estado real das decisões ratificadas.
- **2026-10-17 (nona janela — revisão profunda):** revisão
  estrutural dos 15 itens em aberto para identificar conflitos,
  redundâncias e oportunidades de merge. Ações aplicadas:

  1. **Merge R3 + R4 + R5 + R6 → R3'** (Parity HTTP `clone` +
     `clone/analyze` num único PR). Os 4 itens antigos formam
     **uma única entrega indivisível** (endpoints precisam de
     handlers, handlers precisam de endpoints, smoke tests
     precisam dos dois). R3' mantém 4 sub-itens R3'.a-d para
     preservar a granularidade interna.
  2. **R7 → F3A em F3; R15 → F3B neste plano.** Ambos compartilham o
     pré-requisito do installer, mas são aceites distintos: F3A integra o
     DoD F3 e F3B permanece como gate residual do agente global.
  3. **Dependência R11.3 → R13.3 declarada.** R11.3
     (`Reconciliation.apply` em modo não-dry-run) não pode ser
     exercitado sem as entradas humanas aprovadas em R13.3
     (revisão das 117 entradas).
  4. **Macro "Fechamento de plano arquivado"** documentada. Os 5
     itens com smoke + relatório (R10, R11, R12, R14, F3B)
     seguem o mesmo padrão operacional de 4 passos (driver +
     smoke + relatório + `[x]` plano de origem).
  5. **Sequência lógica de execução por fases.** Plano
     reorganizado em **6 fases** (0-5 + backlog standalone)
     segundo dependências cruzadas. Reduz ambiguidade sobre qual
     item atacar primeiro.
  6. **Índice remissivo R-original (R1-R15)** adicionado.
     Preserva a rastreabilidade histórica da numeração antiga
     contra a nova numeração por fase.
  7. **DoD e §"Priorização sugerida"** reorganizadas por fase
     (na mesma ordem da §"Sequência lógica de execução").

  Total efetivo: **14 itens em aberto** (redução de 15 → 14 via
  merge e agrupamento). Nenhum item foi perdido: cada item
  antigo tem mapeamento explícito no
  [§"Índice remissivo R-original (R1-R15)"](#índice-remissivo-r-original-r1-r15)
  com nota editorial indicando a mescla ou agrupamento.

- **2026-10-17 (revisão final contra código e decisões):**
  dez grupos de inconsistências confirmados por duas validações independentes
  e corrigidos neste agregado: contagem/IDs de ADR; importação das 117 já
  executada; apply/restore existentes e identidade material; contrato de
  clone/analyze; ordem grants/retry de schedule; HTTP 401/403 e seed não
  destrutivo; dependências artificiais de F3; matriz/DoD/snapshots; links,
  comandos e nomes de capabilities. R13.3 resolvido localmente, sem liberar
  G2 completo nem replay Memory. R11 mantém aceite integrado e decisões
  necessárias, não implementações presumidas ou flag inexistente.

  Verificação executada nesta janela:

  | Comando / cwd | Resultado |
  |---|---|
  | `./positronic/scripts/positronic-typecheck.sh` na raiz | 13/13 pacotes aprovados |
  | `bun run docs:capabilities:check` em `source/opencode` | aprovado, sem drift |
  | `bun test test/` em `packages/positronic-projects` | 125 pass, 0 fail, 323 expectativas |
  | `bun test test/restore-recovery.test.ts test/reconciliation-apply.test.ts test/transitions.test.ts` em `packages/positronic-journal` | 12 pass, 0 fail, 43 expectativas |
  | `bun test test/feature-plugins/positronic/schedule-workshop.test.tsx` em `packages/tui` | 13 pass, 0 fail, 80 expectativas |
  | `bun test test/server/httpapi-positronic-harness.test.ts test/server/httpapi-positronic-schedule.test.ts test/journal-bridge-g2.test.ts test/cli/error.test.ts` em `packages/opencode` | 24 pass, 2 fail: wake_session esperado succeeded retornou blocked; cenário deny não encontrou audit.jsonl |
  | `bun test test/server/httpapi-positronic-schedule.test.ts` isoladamente no mesmo package | 7 pass, 0 fail, 55 expectativas |

  Os dois resultados de schedule devem ser preservados: execução conjunta
  não ficou verde, isolada ficou. Investigar isolamento/ordem de suíte antes
  do aceite R10; causa ainda não demonstrada, sem declarar regressão de runtime.
  Não houve execução integral TUI/opencode, LLM real, Docker/MCP, instalador,
  conversão ou mutação em HOME real nesta revisão. Gates continuam abertos.

- **2026-10-17 (revisão adicional de consistência documental):**
  conferência estática do plano contra código, templates, ADRs e planos de
  origem. Corrigidos: pressuposto de leitor de `OPENCODE_PROJECT`, retorno
  de `opened()` e mapeamento de worktrees; paths HTTP e cobertura do clone;
  contrato numérico de `CliError`; distinção entre bench MCP F2.1 e aceite
  v2, origem do script Notes e transporte AgentMail; sequência de grants,
  ocorrências/retry e campos de auditoria de schedule; avaliação de R12 no
  mesmo grafo global com grants distintos; critérios de G2, decisões adiadas,
  artefatos de R13.3 e aceite integral 9/9 de R14; versão candidata do
  instalador como pré-requisito de F3A/F3B e limites do rollback de HOME.
  DoD, fases, prioridades e rollback foram alinhados aos itens detalhados.

  Verificação desta revisão: links locais e âncoras do documento conferidos,
  e `git diff --check` do arquivo sem erros. Nenhuma suíte de runtime foi
  executada; os resultados da janela anterior acima são históricos.
  Somente este plano foi alterado, sem fechar gates operacionais ou ratificar
  novas decisões. Permanecem 12 entregas, 15 unidades de acompanhamento e
  14 unidades abertas, com R13.3 resolvida apenas no escopo local documentado.

### 2026-10-17 — execução e fechamento de R1

Contrato aprovado explicitamente pelo operador; ADR 0007 §6 revisada com
supersedência da ordem anterior. Implementados snapshots de seleção Effect,
resolução upstream compartilhada e contexto V2/legado; 21 testes novos
(17 do registry e 4 de integração), 245 testes selecionados verdes.
O harness legado foi atualizado para `AppNodeBuilder.build()` após falha
preexistente por `LocationServiceMap` não vinculado. R1 encerrada; restam
13 unidades abertas, sem alterar o fechamento local e limitado de R13.3.
Evidências: [relatório R1](../reports/POSITRONIC_PROJECT_RECONCILIATION_R1_2026-10-17.md).

## Referências cruzadas

- [PROJECTS_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) — plano guarda-chuva original (itens 1 e 2 concluídos; itens 3 e 4 delegados aqui).
- [PROJECTS_DELETE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) — 100% implementado.
- [PROJECTS_CLONE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) — ~85% implementado; gaps HTTP e de tooling delegados aqui.
- [PROJECTS_DEFAULT_PATH_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) — runtime concluído; smoke F3 delegado aqui.
- [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN (arquivado)](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) — 100% implementado, sem delegação.
- [SKILLS_REFACTOR_EXECUTION_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — F4 concluído; ADR 0029 aceita + regressão entregues em R8.
- [MCP_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — v2 concluída (managed/HTTP/TUI); aceite operacional delegado aqui.
- [MCP_SCOPE_TRANSITION_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) — implementação concluída (`refreshKey` mechanism); `tools/list` 3 servidores + reconexão delegados aqui.
- [POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION (arquivado)](./closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md) — baseline histórica do smoke oficial dos 4 servidores (registry OCI local); base para restaurar `tests/smoke_stdio.py` (R9).
- [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md) — dependência de F3A/F3B (antigos R7/R15).
- [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN (arquivado)](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) — implementação 100% entregue; smoke externo delegado aqui (R10).
- [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) — TUI sem `n` + `grants-view`; smoke UX delegado aqui (R10).
- [SCHEDULE_PREAPPROVAL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) — 5 épicos entregues; smoke holístico delegado aqui (R10).
- [JOURNAL_STAGE_II_DETAILED_PLAN (arquivado)](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) — R11 reavalia seus registros contra restore/apply já existentes e ADR 0024; aceite integrado preservado.
- [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN (arquivado)](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) — issue 0013 totalmente implementada (P1-P6 [x]); 0 itens genuínos em aberto; análogo a ISSUE_0011 arquivado sem item R.
- [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) — SW0-SW2/SW4 entregues; SW3.1 avaliação supervisionada delegada aqui (R12).
- [CAPABILITY_JOURNAL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — R13.2/R13.4 decididos na ADR 0030; G2 segue aberto em R13.1; R13.3 resolvido na importação local documentada.
- [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) — planejador puro + menu `m`/`MOVE`; D.6 + regressão + verificações + cobertura integral concluídos em R14.
- **2026-10-17 — R14 concluído:** aceite em HOME temporário autenticado; defeito Restore-first encontrado no smoke corrigido; 40 combinações adversariais, TUI completa, concorrência e gates globais verdes. Ver [relatório R14](../reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md). Restam 12 unidades abertas após o fechamento de R14.
- [GLOBAL_AGENT_HOME_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) — runtime entregue; smoke pós-instalador F3 delegado a F3B (antigo R15).
- [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md) — ADR vigente (MCP v2 broker local).
- [ADR 0007](../decisions/0007-projects-registry.md) — ADR vigente (atualizada em 2026-10-17 com persistência `state.json`).
- [ADR 0010](../decisions/0010-schedules.md) — ADR vigente (schedules base; atualizada em 2026-10-04 com semântica de sessão global).
- [ADR 0011](../decisions/0011-policy-hierarchy.md) — ADR vigente (policy hierarchy).
- [ADR 0018](../decisions/0018-skill-management.md) — ADR vigente (skills F4).
- [ADR 0013](../decisions/0013-skill-workshop.md) — ADR vigente (skill workshop base).
- [ADR 0020](../decisions/0020-schedule-run-authorization.md) — ADR vigente (grants revision-bound + contexto Effect por run).
- [ADR 0017](../decisions/0017-global-agent-runtime.md) — ADR vigente (runtime do agente global + identity + harness).
- [capabilities/mcp-docker.md](../capabilities/mcp-docker.md) — capability document regenerável (MCP v2).
- [capabilities/project.md](../capabilities/project.md) — capability document regenerável.
- [capabilities/schedule.md](../capabilities/schedule.md) — capability document regenerável (`experimental.positronic.schedule.*` + autorizações de tools).
- [capabilities/skill-workshop.md](../capabilities/skill-workshop.md) e [capabilities/skill-manage.md](../capabilities/skill-manage.md) — capability documents regeneráveis (F4).
- [capabilities/agent.md](../capabilities/agent.md) — capabilities `experimental.positronic.agent.identity.{read,edit}` e `experimental.positronic.agent.harness.{read,write}`.
- [capabilities/skills.md](../capabilities/skills.md) — visão geral manual (F4).
