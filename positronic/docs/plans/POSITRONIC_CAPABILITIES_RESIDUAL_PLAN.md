# Plan — Capability residuals: `project.*` + `skill.*` + `mcp.*` + `schedule.*` + `journal.*` + `agent.*` (F1.x / F4.x / F5.x / J-1..J-21)

- **Status:** rascunho (consolidação pós-auditoria 2026-10-17)
- **Date:** 2026-10-17
- **Owner:** `@positronic/projects` + `@positronic/skill-workshop` + `@positronic/mcp-docker` + `@positronic/schedule` + `@positronic/journal` + `@positronic/memory-graphify` + colaboradores por item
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
  [0028 — Journal operational contract](../decisions/0028-journal-operational-contract.md)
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
  - [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — proposta de ADR de exit code, número a alocar (R8)
  - [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — aceite operacional (R9)
  - [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) — `tools/list` 3 servidores + reconexão (R9)
  - [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) — smoke externo (R10)
  - [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) — smoke TUI (R10)
  - [SCHEDULE_PREAPPROVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) — smoke holístico grants (R10)
  - [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) — restore/apply/piloto (R11)
  - [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) — arquivado sem delegação (issue 0013; 100% implementado; limit documentado refere-se a HOME real isolado do operador)
  - [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) — SW3.1 agente-evaluation (R12)
  - [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — gates G2/J-15.6/revisão 117/quota+retensão (R13)
  - [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) — D.6 + regressão completa + verificações globais (R14)
  - [GLOBAL_AGENT_HOME_PLAN](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) — smoke pós-instalador F3 (R15)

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
| [PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) | 2 de 4 itens resolvidos (duplicata `/projects`, persistência `state.json`); itens 3 e 4 ainda em aberto → **delegados aqui** |
| [PROJECTS_DELETE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) | 100% implementado; arquivado em 2026-10-17 |
| [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) | ~85% implementado; gaps HTTP documentados → **delegados aqui** |
| [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) | Runtime concluído; smoke pós-instalador delegado ao F3 → **delegado aqui** |
| [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | 100% implementado; smoke de descoberta coberto por `test/cli/acp/skills.test.ts`. Arquivado em 2026-10-17 **sem delegação**. |
| [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) | F4 concluído; proposta de ADR exit code + teste de regressão em R8, número único a alocar ao redigir. |
| [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | v2 concluída; E0-E4 entregues (managed/HTTP/TUI 28+14+2 testes verdes, 4 endpoints `preview-apply` tipados); 1 item genuíno (aceite operacional ponta a ponta dos 4 servidores pela TUI real) → **delegado aqui** |
| [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) | implementação concluída; mecanismo `refreshKey` de atualização sem reinício implementado; 1 item genuíno (`tools/list` para AgentMail/Deep Research/Notes + reconexão em sessão ativa) → **delegado aqui** |
| [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) | Implementação 100% entregue (`runtime.ts:42` libera sessão global, log estruturado, 3 testes de regressão cobrindo global-aceita / outro-rejeita / deny-projeto); 1 item genuíno (smoke com ferramenta externa real em vez de `bash/pwd` local) → **delegado aqui** |
| [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Implementação 100% entregue (`bindings.ts` sem `n`, `a → grants`, modo `grants-view` + painel `grants-view.tsx`, `editSchedulePrompt` preservado, empty-state/footer/help alinhados); 1 item genuíno (smoke manual UX do fluxo `a` + edição + retry + delete na TUI real) → **delegado aqui** |
| [SCHEDULE_PREAPPROVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) | 5 épicos 100% entregues (fingerprint de grants, contexto Effect por run, `blocked` recuperável, retry explícito por `runID`, audit sem payload); 1 item genuíno (smoke holístico dos 6 cenários encadeados de grants/bloqueio/retry/audit com provider real) → **delegado aqui** |
| [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) | Restore e apply não-dry-run implementados/testados. R11 mantém alinhamento da identidade material, recovery Memory, aceite HTTP aplicado e pipeline integrada. Importação local autorizada já ocorreu; G2 completo continua aberto. |
| [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | Issue 0013 totalmente implementada (P1-P6 [x]); 263 testes verdes, 1.488 expectativas, 37 snapshots. Único limite documentado (correlação das notas Percival e cevap-unesp) refere-se ao **caminho do HOME isolado original**, não fornecido pelo relato — limit registrado, **não há pendência técnica a delegar**. Plano arquivado sem item R (paralelo a ISSUE_0011) |
| [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) | SW0-SW2 e SW4 concluídos; SW3 parcialmente (seed, descoberta, AUTOCOMPLETE, slash ausente); **item genuíno**: SW3.1 avaliação supervisionada de uso pelo agente (LLM real + projeto temp com nó/relação/Dream/journal/arquivo contraditório) → **delegado aqui** |
| [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) | Épicos implementados em fixtures; G2 completo e políticas purge/retenção continuam abertos. R13.3 resolvido para importação/revisão local autorizada das 117; quota individual já ratificada, sem hard limit conjunto. |
| [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | Planejador puro (`transitions.ts:22-79`), `grantsFor()` (53-78), TUI menu `m`/confirm `MOVE`, dispatcher por primitivas existentes, revalidação, Restore-first implementados. 58 testes TUI verdes (25 snapshots em 5 resoluções) + 24 HTTP testes verdes. **Itens genuínos**: D.6 aceite manual em HOME temporário + regressão completa da TUI + verificações globais (typecheck/capabilities/diff) + cobertura adversarial completa §6.2 + cobertura visual completa §6.3 → **delegado aqui** |
| [GLOBAL_AGENT_HOME_PLAN](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) | Runtime final + identity + harness + templates + `positronic-dev.sh` + HOME real + cap doc implementados. 42 testes verdes / 234 expect / 0 fail no package `positronic-global-agent`; consumido em 3 lugares (`system.ts:85`, `system-context/positronic.ts:20`, `positronic.ts:347`). **Item genuíno**: smoke pós-instalador F3 do agente global em HOME real com 10 pontos de aceite (presença de `~/.positronic/{AGENTS.md, identity/{SOUL,USER}.md, policy.json, global-skills/<12 templates>}`, runtime isolado, prompt legado + V2 recebendo injeção `<positronic_global_agent>` em cada turno, HTTP rejeitando `writeSoul` sem `LocalOperator`, preservação de `~/.local/share/positronic`, `POSITRONIC_HOME=$HOME/.local/share/positronic` revertendo) → **delegado aqui** |

Os três planos com pendências remanescentes (`schedule.*`) foram
agrupados em **um único item R10** porque compartilham a mesma
fixture-base (sessão global + projectPath + grant aprovado) e porque
um único ensaio encadeado na mesma fixture exerce todos os caminhos
de uma vez. Os testes automatizados (34 do package + 7 do HTTP + 13
da TUI) já cobrem mecanicamente cada comportamento; o smoke agregador
de R10 confirma apenas a composição UX/operacional.

A consolidação de **`journal.*`** resultou em **3 itens
delegados** (R11/R13/R14) + 1 item **`skill.*`** (R12) + 1 plano
arquivado sem delegação (issue 0013). Os 4 planos com pendências
remanescentes (`journal.*` ×3 + `memory-navigation` ×1) foram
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
As 117 entradas foram importadas e conferidas; isso não libera G2 completo
nem confirma replay Memory. Os critérios atuais de R11/R13 abaixo prevalecem
sobre os resumos históricos e os planos arquivados.

Os planos com pendências remanescentes foram arquivados em
`closed/` para reduzir ruído na raiz de `plans/`. Este plano concentra
as **12 entregas consolidadas**, equivalentes a **15 unidades de acompanhamento**
quando R13 é desdobrado em quatro. R13.3 já foi resolvido para a importação
local documentada: restam **14 unidades abertas**. F3A/F3B compartilham um gate,
mas continuam sendo duas entregas.

## Escopo

### Dentro

1. Reconciliação com `Project.Service` upstream (PROJECTS_PLAN item 3)
2. Capability `experimental.positronic.project.list.orphans` (PROJECTS_PLAN item 4)
3. Parity HTTP de `clone` e `clone/analyze` (**R3'** = antigos R3+R4+R5+R6 consolidados num único PR; PROJECTS_CLONE_PLAN gaps 1-4)
4. Smoke pós-instalador do resolver padrão (**F3A** = antigo R7; PROJECTS_DEFAULT_PATH, delegado ao F3)
5. Proposta de ADR de `process.exitCode` preservation, número a alocar ao redigir (SKILLS_REFACTOR_EXECUTION_PLAN §"Próximas etapas" item 2)
6. Smoke E2E MCP dos 4 servidores do Percival Bench em sessão Positronic ativa (consolidado dos itens em aberto de MCP_PLAN §8 e MCP_SCOPE_TRANSITION_PLAN §7)
7. Smoke operacional ponta-a-ponta dos 3 planos de schedule (ISSUE_0008, SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL, SCHEDULE_PREAPPROVAL) num único ensaio encadeado em fixture com grant `bash`-externo observável
8. Aceite integrado da pipeline Stage II do Journal: semântica de restore/evidência, recovery da retração Memory, HTTP aplicado e pipeline/replay fora de ordem. `apply` e restore já existem; fixtures sintéticas não dependem do inventário das 117 entradas.
9. Avaliação supervisionada (LLM real + projeto temp com nó/relação/Dream/journal/arquivo contraditório) da skill `memory-navigation-workflow` deployada em HOME (SW3.1 do plano original)
10. Gates remanescentes do Journal: G2 completo por HOME e decisões de purge/retenção. R13.3 registra a importação local já autorizada e conferida; quota individual já é aprovada nas ADRs 0023/0027, sem hard limit conjunto.
11. Aceite completo do menu `m`/`MOVE` do Navigator (D.6 + regressão completa da TUI + verificações globais typecheck/capabilities/diff + cobertura adversarial completa §6.2 + cobertura visual completa §6.3) num único ensaio encadeado em fixture
12. Smoke pós-instalador F3 do agente global em HOME real (**F3B** = antigo R15; 10 pontos de aceite: presence de AGENTS/SOUL/USER/policy.json; 12 templates de skill; runtime isolado; TUI abrindo com injeção `globalAgent.context()` em prompt legado e V2; HTTP rejeitando `writeSoul` sem `LocalOperator`; preservação do estado antigo; `POSITRONIC_HOME=$HOME/.local/share/positronic` revertendo)

### Fora

- Itens já concluídos nos planos de origem (itens 1 e 2 do PROJECTS_PLAN, todos os itens do PROJECTS_DELETE_PLAN, todos os componentes já entregues do PROJECTS_CLONE_PLAN, ISSUE_0011 inteiro, 8 gaps saneados do SKILLS_REFACTOR_EXECUTION_PLAN, todos os 6 P-items da issue 0013 com 263 testes verdes, **todos os 5 itens de implementação do GLOBAL_AGENT_HOME_PLAN com 42 testes verdes do package `positronic-global-agent`**).
- Implementação do instalador F3 em si (pertence ao [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)).
- Smoke de "carga via LLM stub" do ISSUE_0011 (P3 backlog, não genuinamente em aberto — teste determinístico já cobre).
- Smoke de `tools/list` para Khan Calendar do SCOPE_TRANSITION_PLAN §6 (já executado em 2026-10-02).
- Implementação dos 3 cenários dos planos de schedule: `runtime.ts:42` libera sessão global, `bindings.ts` mapeia `a → grants`, fingerprint `authorizationFingerprint` em `authorization.ts:4-22` — todos já entregues e cobertos por 54 testes automatizados (`34 + 7 + 13`). R10 é o gap UX/operacional, não técnico.
- Implementação da skill `memory-navigation-workflow`: SKILL.md deployada em `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md` (0600, 100 linhas, `cmp` confirmou igualdade com template); discovery testada em 2 projetos; `available_skills` e tool `skill` expõem; sem slash automático (issue 0011 fechou). R12 é puramente o gap de avaliação supervisionada, não código.
- Implementação da pipeline Stage II (J-7.x, J-8.x, J-5.5) e do menu `m`/category-move: `JournalAccess`, `JournalSource.describeSource`, `JournalOutbox`, `MemoryJournalAdapter`, `Reconciliation`, `transitions.ts`, `move-panel.tsx` — todos entregues e cobertos por **64 testes do package `positronic-journal` + 58 da TUI + 24 HTTP + 25 snapshots em 5 resoluções** confirmados na auditoria de 2026-10-17. R11 e R14 são gaps mecânicos/operacionais, não técnicos.
- 21 épicos J-1..J-21 do plano Journal principal: 100% entregues conforme registros 8.1.1..8.1.14 do plano principal, validados por auditoria cruzada (seções 8.1.15..8.1.17). R13 é puramente gate humano, sem código novo.
- Correlação das notas Percival e cevap-unesp (issue 0013 §"Limite remanescente"): depende de caminho do HOME isolado original que não foi fornecido — limit documentado no plano arquivado, **não há item R correspondente**.

## Itens em aberto

### R1. Reconciliação com `Project.Service` upstream

**Origem:** PROJECTS_PLAN §"Mudanças propostas" item 3.
**Prioridade:** P3 (backlog). Complexidade média-alta, depende de upstream.

**Problema:** quando uma sessão V2 abre um worktree, o `Project.Service`
upstream marca um projeto diferente do que o registry positronic tem como
ativo. Hoje não há reconciliação: estado persistido (`state.json`) e
`OPENCODE_PROJECT` podem divergir.

**Pendências atuais:**

- [ ] Identificar o hook upstream correto em `Session.Service`,
      `Project.Service` ou `InstanceStore` — não pressupor métodos
      `SessionV2.start`/`Project.bootstrap`. Código upstream vive em
      `source/opencode/packages/opencode/src/project/project.ts` e
      `source/opencode/packages/opencode/src/session/prompt.ts`.
- [ ] **Decidir e ratificar nova precedência** (sessão V2 >
      `OPENCODE_PROJECT` > estado persistido > nada) — esta
      proposta **altera** a
      [ADR 0007 §6](../decisions/0007-projects-registry.md#L141-L177),
      que hoje documenta a ordem inversa
      (`active state persistido > OPENCODE_PROJECT > nada`,
      "documentada; hoje só a primeira está implementada").
      A ratificação da nova ordem exige uma revisão formal da ADR
      0007 (não apenas atualização de redação), com nota de
      supersedência da ordem vigente.
- [ ] Implementar reconciliação no `RegistryImpl` (novo método ou
      extensão de `restore()`) ou num hook de eventos do Global Agent.
- [ ] Atualizar ADR 0007 §6 com a precedência final + nota de
      supersedência.
- [ ] Testes de integração: abrir worktree via sessão V2, validar que
      `RegistryImpl.opened()` reflete a escolha upstream.

**Critério de aceite (condicionado à ratificação da precedência proposta):**

- Sessão V2 abre worktree → `RegistryImpl.opened()` retorna
  `[<worktree>]`.
- `OPENCODE_PROJECT` apontando para path diferente do estado
  persistido → `RegistryImpl.opened()` retorna `[<OPENCODE_PROJECT>]`.
- Estado persistido sozinho → `RegistryImpl.opened()` retorna
  `[<state.json.activeProjectPath>]`.

**O que precisamos para fechar:**

1. Investigar criação de sessões e resolução de projeto/instance para identificar
   o hook correto.
2. Decidir local da reconciliação: `RegistryImpl` (mais coeso) ou
   `GlobalAgent.context()` (já invoca `restore()`).
3. Implementar conforme a decisão, com testes de integração.
4. Atualizar ADR 0007 §6 (precedência documentada).

**Recomendação:** abrir item de backlog em F1.x. Sem bloqueios novos,
mas sem owner. Vincular ao trabalho de F3 (installer) ou a um
subprojeto de "session/positronic integration".

---

### R2. Capability `experimental.positronic.project.list.orphans`

**Origem:** PROJECTS_PLAN §"Mudanças propostas" item 4.
**Prioridade:** P2. Trabalho pequeno (~50 linhas + testes).

**Problema:** capsules ilegíveis já são visíveis na listagem, mas não
há superfície dedicada. Hoje o `list()` reporta-as inline via
`issue` no `ProjectListItem` (vide `positronic-projects/src/registry.ts`
linhas 373-380), mas não há um comando dedicado para varrer e listar.

**Pendências atuais:**

- [ ] Decidir: implementar método dedicado `orphans()` ou apenas
      documentar o uso do `list().filter(item => item.issue)` na
      capability doc?
- [ ] Se decidido implementar método: adicionar
      `orphans(): Effect<readonly {projectRoot, issue}[]>` à
      `Interface` e `RegistryImpl`.
- [ ] Adicionar CLI `opencode projects orphans`.
- [ ] (Opcional) slash command `/projects-orphans` com sugestão de
      `projects delete <name>` para limpeza.
- [ ] Atualizar `@example` no TSDoc e regenerar
      `docs/capabilities/project.md`.
- [ ] Testes em `registry.test.ts`.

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
operações por HTTP. O `httpapi/groups/positronic.ts` já tem parity
para `delete`, `tree`, `file`, `open`, `close`, mas falta `clone` e
`clone/analyze`.

**Pendências atuais:**

- [ ] **R3'.a — Endpoint `cloneProject`:** adicionar schema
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
- [ ] **R3'.b — Endpoint `cloneProjectAnalyze`:** adicionar schema
      `CloneAnalyzeInput = { projectRoot: string }` e
      `CloneAnalyzeResponse` como schema dos campos de `CloneAnalysis` (hoje uma interface TypeScript, não um schema) ao
      `httpapi/groups/positronic.ts`; adicionar
      `PositronicPaths.cloneProjectAnalyze: "/experimental/positronic/projects/clone/analyze"`;
      adicionar `HttpApiEndpoint.post("cloneProjectAnalyze", ...)`;
      anotação OpenAPI com `identifier:
      experimental.positronic.project.clone.analyze`.
- [ ] **R3'.c — Handlers em `httpapi/handlers/positronic.ts`:**
      adicionar handler `cloneProject(input: CloneInput)` que
      invoca `Projects.Service` → `registry.clone(input)`, mapeia
      `CloneError`, `RegistryError` e falhas de filesystem para HTTP status conforme R3'.a (`already-exists` vem também de `RegistryError`), retorna
      `ProjectSummary`; adicionar handler `cloneProjectAnalyze(input:
      CloneAnalyzeInput)` análogo.
- [ ] **R3'.d — Smoke test HTTP:** criar
      `packages/opencode/test/server/httpapi-positronic-projects-clone.test.ts`
      com 5 casos (`clone` URL válida → 200; `already-exists` → 409;
      URL inválida → 400; `clone/analyze` path existente → 200;
      `clone/analyze` path inexistente → 200 com fallback atual).
- [ ] Regenerar cap doc
      `experimental.positronic.project.clone[.analyze]`.

**Critério de aceite:**

- `POST /experimental/positronic/projects/clone` com body
  `CloneInput` retorna `ProjectSummary` em sucesso; `already-exists`
  → 409; URL inválida → 400.
- `POST /experimental/positronic/projects/clone/analyze` com body
  `{ projectRoot }` retorna `CloneAnalysis`.
- Preservar a análise total do registry para árvore ausente/corrompida.
  Antes da exposição remota, definir confinamento e autorização de paths
  e cobri-los em testes; restringir o contrato exige decisão explícita.
- 5 casos de teste passam em `bun test
  packages/opencode/test/server/httpapi-positronic-projects-clone.test.ts`.
- Cap docs `experimental.positronic.project.clone` e
  `experimental.positronic.project.clone.analyze` regeneradas.
- `bun run docs:capabilities:check` continua verde.

**O que precisamos para fechar:**

1. Adicionar schemas e endpoints no grupo positronic (R3'.a, R3'.b).
2. Mirror dos handlers em
   `httpapi/handlers/positronic.ts` (R3'.c).
3. Criar arquivo de teste com 5 casos (R3'.d).
4. Regenerar cap docs e rodar `bun run docs:capabilities:check`.

**Recomendação:** PR único com os 4 sub-itens. Estimativa: ~250
linhas (80 schemas/endpoint + 50 handlers + 150 testes).

---

### F3A. F3 Acceptance Gate — sub-item `project.*` (antigo R7)

> **Nota editorial (2026-10-17 — nona janela — revisão profunda):**
> Este item **agrupa** o antigo R7 ("smoke pós-instalador do
> resolver padrão") sob o gate comum
> [F3 Acceptance Gate](#fase-4--f3-acceptance-gate-p3-pré-requisito-externo-único) com o antigo R15.
> Os dois compartilham o mesmo pré-requisito externo (installer F3)
> e formam operacionalmente um único gate de aceitação pós-F3. R7 é
> preservado no
> [§"Índice remissivo R-original"](#índice-remissivo-r-original-r1-r15).

**Origem:** PROJECTS_DEFAULT_PATH_PLAN §"Histórico" — última linha
pendente.
**Prioridade:** P3. Depende exclusivamente do installer F3.

**Problema:** o runtime do resolver padrão (`$HOME/Projects` em dev e
prod) foi validado em HOME real (vide histórico do plano), mas o
installer F3 que cria HOME de usuário alvo e invoca `paths.projects`
em produção ainda não foi implementado.

**Pendências atuais:**

- [ ] Aguardar entrega do installer F3
      ([POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md))
      — pré-requisito **compartilhado** com F3B.
- [ ] Rodar smoke pós-install em HOME de usuário alvo:
      - `paths.projects` retorna `$HOME` (sem `Projects/Projects`).
      - `projects create` cria capsula em `$HOME/Projects/<name>/`.
      - `projects list` descobre capsula criada.
- [ ] Atualizar histórico do `POSITRONIC_DEFAULT_PATH_PLAN.md`
      (nome correto: `POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md`,
      arquivado em `closed/`) marcando apenas o aceite correspondente.

**Critério de aceite:** smoke pós-instalador documentado com data e
commit hash, em HOME de usuário real (não isolado).

**O que precisamos para fechar:**

1. F3 entregar installer (escopo fora deste plano).
2. Smoke executado contra HOME real.
3. Histórico atualizado.

**Recomendação:** nenhuma ação aqui agora. Depende exclusivamente do
F3.

---

### R8. Proposta de ADR — `process.exitCode` preservation como efeito da `FormatError` global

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
> (aceita em 2026-10-03), e o próximo slot livre segundo
> `decisions/README.md` é `0029`. Revisão final: esse número não está
> reservado para R8 nem para purge. Confirmar catálogo e alocar um ID
> único ao redigir cada proposta; não presumir `0029-bis`.

**Prioridade:** P3 (backlog editorial). Decisão arquitetural,
sem bloqueio.

**Problema:** o catch global preserva o exit code definido por
`FormatError`/`CliError`, usando 1 apenas quando ausente ou zero. Sem uma ADR que
formalize o contrato, novos endpoints podem reintroduzir o bug.

**Pendências atuais:**

- [ ] Redigir proposta de ADR com número único a alocar no formato canônico do projeto
      (Status, Date, Deciders, Context, Decision, Alternatives
      Considered, Consequences). Estrutura conforme
      `positronic/docs/decisions/0018-skill-management.md`.
- [ ] Documentar o contrato: "toda chamada que produza um erro via
      `FormatError` deve preservar `process.exitCode` em vez de
      sobrescrever para `1`".
- [ ] Validar a proposta com o histórico do bug (commit do saneamento
      2026-09-22 + antes/depois do catch em `index.ts`).
- [ ] Indexar a ADR no catálogo de decisões e em `positronic/AGENTS.md` (se aprovada).
- [ ] Adicionar regressão automatizada em
      `packages/opencode/test/cli/exit-code-preservation.test.ts`
      que valide que `forbidden-global-action` → `exit 4`,
      `invalid-input` → `exit 2`, etc.

**Critério de aceite:**

- ADR criada em `positronic/docs/decisions/<NNNN>-process-exitcode-preservation.md`, com ID livre confirmado no catálogo.
- ADR referenciada no AGENTS.md (se aprovada).
- Teste automatizado cobrindo pelo menos 3 exit codes específicos
  (`forbidden-global-action`, `invalid-input`, `not-found`).

**O que precisamos para fechar:**

1. Investigar `FormatError` em `packages/opencode/src/cli/format-error.ts`
   (ou equivalente) para entender o contrato atual.
2. Investigar o catch global em `packages/opencode/src/index.ts`
   linhas que hoje preservam o exit code (a correção do saneamento).
3. Redigir a ADR e indexá-la.
4. Adicionar teste automatizado de exit codes do CLI, incluindo catch global.

**Recomendação:** backlog. Vincular ao trabalho de F3 (release
pipeline) ou a um subprojeto de "polish & robustness". Não bloqueia
nenhuma capability.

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
- ❌ `tools/list` para AgentMail, Deep Research e Notes não foi
  executado (requerem credenciais privadas e mount de dados,
  respectivamente).
- ❌ Reconexão em sessão Positronic ativa não foi exercitada com
  os 4 servidores do bench.
- ❌ Smoke ponta a ponta via TUI real (instalação → ativação →
  edição → Global/Local → exclusão) para os 4 servidores não foi
  registrado.
- ❌ `tests/smoke_stdio.py` (script usado no Percival Bench
  original) foi removido do repositório.

**Pendências atuais:**

- [ ] Restaurar `tests/smoke_stdio.py` (ou equivalente Bun/Effet)
      em `tests/integration/mcp-bench/` parametrizável por imagem.
- [ ] Adicionar fixture Docker que constrói AgentMail, Deep
      Research e Notes sem credenciais reais (ex.: stubs de vault e
      fixtures de rede).
- [ ] Registrar no `TEST-GUIDE.md` seção `MCP F5.4 E2E (4
      servidores)`, conforme padrão do `TEST-GUIDE.md §Gestão de Skills
      (F4)`.
- [ ] Executar smoke completo (initialize, `tools/list`, chamada
      real) para os 4 servidores.
- [ ] Exercitar sessão Positronic ativa: abrir sessão, instalar
      servidor, chamar tool, mudar escopo, validar que tool fica
      disponível/inacessível sem reinício (validar mudança de
      `refreshKey` no `LocalMcpConfig` retornado).
- [ ] Percorrer TUI real para cada servidor: instalação, edição
      de mounts/tools, atribuição Global/Local, exclusão.

**Critério de aceite:**

- Smoke completo registrado em `TEST-GUIDE.md` com data, commit
  hash e IDs de imagem utilizados.
- `tests/smoke_stdio.py` (ou equivalente) restaurado e rodando
  verde para os 4 servidores.
- TUI real exercitada para os 4 servidores; allowlists revisadas
  antes da ativação.
- Mudança de escopo em sessão ativa (sem reinício) comprovada para
  pelo menos Khan Calendar e Notes.

**O que precisamos para fechar:**

1. **Restaurar script de smoke** (Bun/Effet) parametrizável por
   imagem. Reusar o script do Percival original
   ([POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md §"Smoke
   oficial"](./closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md))
   como ponto de partida.
2. **Criar fixtures de vault/rede** que evitem credenciais reais
   em CI. Para AgentMail, stub de IMAP. Para Deep Research, stub
   de provider HTTP. Para Notes, diretório de vault com conteúdo
   fictício.
3. **Documentar em `TEST-GUIDE.md`** a seção `MCP F5.4 E2E (4
   servidores)` com referência ao plano pai e ao item R9.
4. **Executar manualmente** (operador + docker daemon ativo):
   - Para cada servidor: `install-local`, `configure`,
     `discover-tools`, revisar allowlist, `activate`.
   - Em sessão Positronic ativa: trocar escopo Global↔Local e
     observar mudança de `refreshKey` e re-disponibilidade de
     tools sem reinício.
   - Para cada servidor: `delete` com confirmação tipada.

**Recomendação:** P3 genuíno, sem owner atual. Depende de:

- disponibilidade de imagens locais v2 dos 4 servidores (o
  Percival Bench original usava registry OCI local;
  re-publicação ou migração para `local-image` precisa ser
  validada);
- fixtures que permitam automação sem credenciais reais;
- tempo de operador + docker daemon ativo.

Vincular a um subprojeto de "MCP acceptance testing" ou ao gate
operacional do F3 (se algum). Pode também aguardar demanda real:
se nenhum operador usar MCP antes do F3 fechar, R9 pode ficar em
backlog por mais tempo.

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

**Prioridade:** P3 (backlog operacional). Sem bloqueio técnico — só
exige operador + provider real (ou ferramenta observável como
`touch`/`echo` em arquivo) + TUI funcional.

**Estado da implementação (auditoria 2026-10-17):**

- ✅ `runtime.ts:42` libera disparo quando `target.projectID === ProjectV2.ID.global`, sem renunciar à checagem de outro projeto (ver `runtime.ts:42-54`).
- ✅ Log estruturado em rejeições de escopo inclui `scheduleID`, `runID`, `sessionProjectID`, `relativePath` (`runtime.ts:45-51`).
- ✅ TUI `/schedule-workshop`: `bindings.ts` sem `n`, `a → grants`, modo `grants-view` apenas com `escape`/`ctrl+c`/`q` (`bindings.ts:15-20`); `grants-view.tsx` implementado (`layout.tsx:105-120, 379-391`); `editSchedulePrompt` preservado em `edit.ts` e referenciado por `layout.tsx:158`.
- ✅ Grants revision-bound via `authorizationFingerprint` em `authorization.ts:4-22`; contexto Effect por run via `ScheduleAuthorization` service em `authorization-context.ts`; run `blocked` recuperável (teste `removed Markdown grants produce a diagnosed blocked run…` em `httpapi-positronic-schedule.test.ts:363`); retry explícito preservando `runID` (`retry` em `schedulesApi` + `shift+r → retryBlocked` em `bindings.ts:35` + `layout.tsx:122-148`).
- ✅ Audit sem payload: log de `policy-deny`, `policy-ask`, `grants-absent`, `approval-stale` em `runtime.ts:76-85`; cobertura automatizada em `test "project deny blocks a scheduled tool in a global session"` (linha 308 do HTTP test).
- ✅ Testes automatizados: 34 pass / 106 expect em `positronic-schedule` (plano PREAPPROVAL declarava 31), 7 pass / 55 expect em `httpapi-positronic-schedule.test.ts` (cobre os 3 cenários do ISSUE_0008 + 4 do PREAPPROVAL), 13 pass / 80 expect em `schedule-workshop.test.tsx` (cobre fluxos do CREATE_REMOVAL).
- ❌ Smoke operacional real (operador + provider externo ou `touch` observável): disparou uma agenda com `--project-path` + grant externo e observou o efeito real.
- ❌ Smoke UX manual da TUI: abriu `/schedule-workshop` numa sessão Positronic e validou a sequência `a` (read-only) → `e` (com `invalidate <name>`) → `Shift+R` (retry com `retry-possible-duplicate`) → `x` (delete).
- ❌ Smoke holístico dos 6 cenários do PREAPPROVAL encadeados numa única fixture com `trust: minimal` e grants minimais.

**Pendências atuais:**

- [ ] Fixture única com sessão `global` + projeto local + provider
      stub (ou `touch /tmp/positronic-marker` via `bash` como
      side-effect observável, conforme teste 308 do HTTP suite já
      cobre o `deny` com `bash`).
- [ ] Encadear 6 cenários do PREAPPROVAL + 3 do ISSUE_0008 +
      fluxo UX do CREATE_REMOVAL numa única corrida:
      1. Criar schedule A (email/Bash externo) e B (bash) com
         `trust: minimal`.
      2. Disparar A sem grant → confirmar `blocked` visível em
         TUI (`runs` → "blocked, awaiting approval"), audit
         inclui `policy-ask` + `scheduleID` + `runID`.
      3. Aprovar grant mínimo de A; confirmar que B **não**
         herda e que chamada manual na mesma sessão **não**
         herda (teste de isolamento).
      4. Adicionar `deny = bash` na policy do projeto; disparar
         B → confirmar `skipped` terminal com `policy-deny` +
         audit com `scope: project`.
      5. Editar prompt de A com grant aprovado → exigir
         `invalidate <name>`; gravar e revalidar que A fica
         `approval-stale` (fingerprint desatualizado).
      6. Remover qualquer deny usado exclusivamente no cenário anterior,
         reapresentar/aprovar os grants mínimos de A para a nova revisão
         e confirmar fingerprint `current`. Disparar A em sessão `global` com `--project-path
         /tmp/foo` (escopo de projeto, não da sessão) →
         confirmar `succeeded` (teste 214 do HTTP já valida
         isolado).
      7. Abrir TUI `/schedule-workshop` na mesma fixture:
         navegar, `a` em schedule A → confirmar painel de
         grants read-only com texto "stored grants" + aviso
         de fingerprint; `Esc` fecha.
      8. `Shift+R` no run `blocked` de A após reaprovação, preservando
         `runID`. B `skipped` não é elegível para retry. Criar separadamente
         uma interrupção após efeito autorizado para obter `uncertain`;
         inspecionar o efeito antes de confirmar `retry-possible-duplicate`.
      9. `x` em schedule A → exigir digitação `delete <name>`
         antes de remover.
      10. Inspecionar `audit.jsonl` e validar ausência de
          prompt/email/cred (apenas IDs, permission, pattern,
          action, scope, scheduleID, runID).
- [ ] Documentar smoke em `TEST-GUIDE.md` (quando aplicável) ou em
      `reports/POSITRONIC_SCHEDULE_SMOKE_2026-MM-DD.md` com data,
      commit hash, IDs de schedule/run e transcrição das 10
      observações.
- [ ] Marcar `[x]` as últimas checkboxes `[ ]` nos planos de
      origem: `ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md`
      "Resultado da verificação" + "Próximas passos", e
      `SCHEDULE_PREAPPROVAL_PLAN.md` §6 e
      `SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md` §4.

**Critério de aceite:**

- Relatório publicado em `positronic/docs/reports/` com data e
  commit hash descrevendo as 10 observações + transcrição do
  `audit.jsonl` final (redigido).
- As 3 últimas checkboxes `[ ]` dos planos arquivados marcados
  `[x]` com referência ao relatório.
- `bun test packages/positronic-schedule/test/` continua 34/34
  verde (sanity check pós-smoke).

**O que precisamos para fechar:**

1. **Fixture única** (`packages/opencode/test/fixture/schedule-smoke.ts` ou
   equivalente ad-hoc) com sessão `global`, projeto local git,
   provider stub (`TestLLMServer` + ferramenta `touch`) e
   política `trust: minimal`.
2. **Driver de smoke** que execute os 10 passos em
   `packages/opencode/scripts/schedule-smoke.ts` (reutilizável
   como `bun scripts/schedule-smoke.ts` no package `opencode`, caso seja necessário).
3. **Relatório** registrado em `positronic/docs/reports/` com data
   e commit hash.
4. **Atualização dos planos arquivados** marcando as checkboxes
   finais como `[x]` e referenciando o relatório.

**Recomendação:** P3 genuíno, sem owner atual. Executar quando
houver demanda de schedule em produção (operador quiser validar
cadeia completa) ou como parte do gate operacional do F3.
**Não há código novo a entregar** — todos os mecanismos já foram
implementados e cobertos por testes automatizados. O gap é puramente
operacional/UX.

Vincular a um subprojeto de "schedule acceptance testing" ou ao gate
do F3. Estimativa: ~1h para fixture + driver + relatório (acima do
qual já estaria em produção).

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
- HTTP já encaminha `dryRun` em
  `POST /experimental/positronic/journal/:keyOrName/reconcile`.
  O serviço documenta `experimental.positronic.project.journal.reconcile`,
  enquanto o identificador OpenAPI é `experimental.positronic.journal.reconcile`.
- Os cinco testes de `restore-recovery` incluem recuperação do rename de
  restore, mas isso não comprova a retração Memory interrompida após archive.
- Revisão final: `restore-recovery` + `reconciliation-apply` + `transitions`:
  **12 pass / 0 fail / 43 expectativas**. Não equivale a smoke HTTP/Memory.

**Pendências atuais e critérios de aceite:**

- [ ] **R11.1 — Resolver o conflito semântico de restore/evidência:** alinhar
      o plano Stage II à ADR 0024 e testar archive → restore → replay com
      identidade estável e grants atuais. Nova `evidenceID` não é requisito
      automático de restore; se for desejada sem mudança material, exige
      proposta e ratificação do contrato antes de implementação. Não existe
      flag `newEvidence` no schema `Note.Restore`.
- [ ] **R11.2 — Recovery de retração Memory:** fault injection após archive
      e antes de confirmação da retração; restart/replay sem duplicação nem
      ressurreição de suportes proibidos. Testar no host/outbox/Memory, não
      somente o rename local. Preservar supressão e suportes independentes.
- [ ] **R11.3 — Aceite HTTP aplicado:** exercer a rota real nos dois modos,
      com ACL/identidade persistidas e `journal_reconcile` além dos direitos
      de manutenção/conteúdo requeridos pelo host. Alinhar identificadores
      serviço/OpenAPI e documentação normativa da reconciliação nas ADRs
      pertinentes. Não anunciar implementação nova de `dryRun: false`.
      Validar correspondência scan/manifesto/revisão, destino publicado,
      reaplicação realmente sem duplicação e falhas/rejeições explícitas;
      o teste unitário atual isolado não prova toda a composição.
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

---

### R12. Avaliação supervisionada da skill `memory-navigation-workflow` (SW3.1)

**Origem:**
- [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) — SW3.1, único item `[ ]` do plano.

**Prioridade:** P3 (operacional-avaliativo; bloqueia o teste de
uso real da skill deployada, mas a skill já está funcional
mecanicamente via SW0/SW1/SW2/SW4).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ SW0 — contratos e dependências validados; nenhum comando inventado, path presumido ou funcionalidade global incompatível.
- ✅ SW1 — SKILL.md redigido em `positronic/share/templates/global-skills/memory-navigation-workflow/SKILL.md` (100 linhas, 5.9KB); frontmatter válido, exemplos reais, sem global graph.
- ✅ SW2 — template AGENTS global atualizado; `project-bootstrap` consome `AGENTS.template.md`; sem registro humano de slash (issue 0011 fechou).
- ✅ SW3 parcial — seed em HOME executado; SKILL.md deployada em `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md` (0600, 5.9KB, `cmp` confirmou igualdade); descoberta testada em 2 projetos; `available_skills` e tool `skill` expõem; `m` em browse confirmado nas duas vistas.
- ✅ SW4 — documentos existentes de Memory/Dream, skills e testes atualizados; plano J-18 + relatório + capabilities alinhados.
- ❌ SW3.1 (linha 351 do plano): "Executar avaliação supervisionada de uso pelo agente."

**Pendências atuais:**

- [ ] Setup: projeto temporário com nó factual, 1 relação, 1 consolidação Dream, 1 entrada de journal, 1 arquivo de código contradizendo registro antigo.
- [ ] Provider LLM real (não apenas `TestLLMServer`).
- [ ] Executar 8 cenários do §7.2 do plano original:
      1. Retomada com justificativa de decisão anterior.
      2. Disponibilidade e carregamento efetivo da skill.
      3. Leitura limitada, navegação e consulta ao journal quando pertinente.
      4. Resposta distingue evidência histórica de estado atual.
      5. Tarefa simples não dispara consulta compulsória.
      6. Skill/memória negadas → falha explícita sem bypass.
      7. Zero rebuild/delete; nenhuma escrita durante consulta.
      8. Repetir em projeto B; resultados de A não aparecem.
- [ ] Registrar resultados em `positronic/docs/reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_2026-MM-DD.md` com provedor/modelo identificados e transcripts sanitizados.
- [ ] Marcar [x] SW3.1 e DoD §8.

**Critério de aceite:**

- Relatório publicado com 8 cenários testados, todos com
  resultado descrito e transcripts sanitizados.
- Provider/modelo identificados explicitamente.
- SW3.1 + DoD §8 marcadas como `[x]` no plano arquivado.
- Skill deployada permanece em `~/.positronic/global-skills/`
  (verificar com `stat` pós-smoke).

**O que precisamos para fechar:**

1. Provider LLM real na configuração efetiva do launcher; o dev script
   isola `XDG_CONFIG_HOME` em `$POSITRONIC_HOME/runtime/config`, portanto
   não pressupor leitura de `~/.config/opencode/`.
2. Projeto temporário com fixture sintética (sem dependência de HOME real).
3. Reusar harness existente ou driver de avaliação em `packages/opencode/scripts/memory-navigator-smoke.ts` (`bun scripts/memory-navigator-smoke.ts` no package `opencode`).
4. Relatório em `reports/` com data, commit hash, provider/modelo.

**Recomendação:** P3 genuíno, executar quando houver demanda real
de uso da skill ou como parte do gate operacional do F4. Estimativa:
~1-2h para setup + driver + 8 cenários + relatório. Acima disso já
é smoke em produção.

---

### R13. Decisões humanas + autorização operacional dos gates do plano Journal principal

**Origem:**
- [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — pendentes explícitos do §11 (v30/v31) e §9 (DoD).

**Consolidação:** quatro unidades históricas de acompanhamento.
R13.3 já foi resolvido no caso local documentado; R13.1/R13.2/R13.4
permanecem gates operacionais ou decisões de política, sem aprovação
automática de implementação destrutiva.

**Prioridade:** P2 (gate humano; nenhum dos 4 sub-itens bloqueia
nenhuma entrega técnica — apenas o rollout para HOME real).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ J-1..J-21 entregues conforme registros 8.1.1..8.1.14; cobertura em 263 testes verdes (146 do `@positronic/journal` + 45 do host + 70 da TUI + 2 do processo de integração); 1.488 expectativas, 37 snapshots.
- ✅ ADR 0023 (OKF foundation) + ADR 0024 (Journal memory source) + ADR 0025 (Dream dispatch) + ADR 0026 (maintenance policy) + ADR 0027 (cadence/disk) + ADR 0028 (operational contract) registradas e vigentes.
- ✅ Validação G5 em HOME isolado (renderer OpenTUI + servidor HttpApi TCP autenticado por tokens de fixture).
- ❌ 4 sub-itens explicitamente fora do escopo automatizado:

  **R13.1 — G2 (gate operacional em HOME real):** autorização
  específica por HOME/alvo/ação para corte coordenado, replay e rollback
  completo. HOME temporário de fixture não equivale a HOME real do operador.
  A importação local autorizada não concluiu G2 nem confirmou Memory.

  **R13.2 — J-15.6 (purge administrativo):** proposta de ADR, número a alocar, com
  política explícita de dependências/backups/tombstones + idade
  mínima; ADR 0026 proíbe execução automática até a decisão.

  > **Nota editorial (2026-10-17):** a proposta de R13.2 **altera
  > a política vigente** das
  > [ADR 0026 §"J-P2 — Retenção e expurgo"](../decisions/0026-journal-maintenance-policy.md#L17-L27),
  > [ADR 0027 §"Retenção física"](../decisions/0027-journal-cadence-disk.md#L94-L99)
  > ("retain-all-until-policy" / "Não há coleta automática de
  > archive, backups, tombstones ou gerações") e
  > [ADR 0028 §"Capacidade, retenção e recuperação"](../decisions/0028-journal-operational-contract.md#L67-L85)
  > ("sem purge, coleta de gerações, VACUUM ou gc implícitos").
  > Implementar purge alteraria a política atual; especificar sua
  > retenção futura não revoga automaticamente as ADRs. O
  > proponente deve justificar o trade-off (risco de perda de
  > evidência vs. necessidade operacional) e obter ratificação
  > explícita dos ADRs 0026/0027/0028 com nota de supersedência.
  > Caso a reversão não seja aprovada, R13.2 fecha-se como
  > **rejeitado** ou adiado com consentimento. J-15.6 já está marcado
  > como especificação entregue no plano de origem; execução de purge
  > continua desabilitada, coerente com a política vigente.

  **R13.3 — Importação/revisão local das 117 entradas (resolvido):**
  autorização posterior registrada na ADR 0023, importação integral e
  conferência/revisão documentadas no relatório GLOBAL_IMPORT de 2026-10-15,
  com revisão posterior em 2026-10-16 UTC. Não repetir a importação nem
  depender de um artefato efêmero em `/tmp`. O relato não atesta revisão
  semântica humana individual: se esta for exigida para um novo rollout,
  definir escopo próprio e autorização, não reabrir a conversão já executada.

  **R13.4 — Políticas finais de retenção + quota
  individual:** revisar ADR 0026 ou propor ADR com número a alocar
  com: (a) política de retenção por classe (Journal/Memory/backup),
  (b) revisão de tombstone (sem TTL cego). Quota individual já está
  ratificada: 16 MiB por bundle/estado e 64 MiB nas raízes Journal,
  com reserva mínima de 64 KiB, sem quota conjunta.

  > **Nota editorial (2026-10-17):** a formulação anterior
  > mencionava "quota conjunta Memory" como objetivo, mas a
  > [ADR 0022 §"Revisão Journal — J-17"](../decisions/0022-global-memory-evidence.md#L82)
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

**Pendências atuais:**

- [ ] R13.1: autorização específica por HOME real/alvo/ação e relatório de corte coordenado/replay/rollback, sem ampliar a exceção local das 117.
- [ ] R13.2: propor política de purge com ID único a alocar, idade mínima, dependências, backups e tombstones. Registrar aprovação/rejeição; implementação destrutiva exige decisão e plano próprios. Não superseder todas as ADRs integralmente por uma mudança parcial.
- [x] R13.3: importação/revisão local registrada na [ADR 0023](../decisions/0023-journal-okf-foundation.md) e no [relatório GLOBAL_IMPORT](../reports/POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md); sem liberação geral de G2 ou Memory.
- [ ] R13.4: decidir retenção por classe e tombstones, revisando ADR 0026 ou com ID único a alocar; pode compor a mesma proposta de R13.2. Quota individual vigente permanece; quota conjunta não aprovada.
- [ ] Atualizar os registros de origem com evidências, marcando apenas caixas realmente atendidas.

**Critério de aceite:**

- 4 sub-itens resolvidos (cada um com seu artefato: autorização
  registrada, ADR redigida, YAML de revisão, ADR de política).
- Plano de origem atualizado na próxima revisão disponível, com remissão
  aos artefatos e distinção entre exceção local e rollout geral.
- §9 do plano principal contém 11 caixas. Marcar somente critérios
  demonstrados por evidência; decisões humanas não fecham automaticamente
  contratos, storage, recovery, Memory ou writers.
- `bun run docs:capabilities:check` continua verde.

**O que precisamos para fechar:**

1. Cada sub-item tem fluxo próprio já documentado no plano principal.
2. R13.1 requer operador; R13.3 já tem evidência local; R13.2/R13.4
   podem compartilhar uma proposta de política, com critérios distintos.
3. Sem código novo a entregar.

**Recomendação:** P2 genuíno, executar quando o operador quiser
avançar G2 para produção ou quando revisão editorial planejar
uma proposta de política. R13.3 não exige nova importação; R13.2 e
R13.4 podem ser decididos juntos. Estimativa: ~4-8h
distribuída (não técnica).

---

### R14. Aceite completo do menu `m`/`MOVE` do Navigator

**Origem:**
- [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) — §9 (Pendencias apos v3) lista 5 itens genuínos.

**Consolidação:** os 5 itens do §9 do plano foram agrupados em
**um único item R14** porque compartilham a mesma fixture (HOME
temporário, renderer OpenTUI autenticado) e o mesmo ensaio
encadeado pode cobrir D.6 + regressão completa + verificações
globais. Os 58 testes TUI + 24 HTTP testes + 25 snapshots em 5
resoluções já cobrem mecanicamente cada comportamento; o smoke
agregador de R14 confirma a composição UX + cobertura integral.

**Prioridade:** P3 (operacional; bloqueia o aceite do menu mas
não a implementação — feature já é funcional via testes).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ P.1 — `Transitions.planTransition` (`transitions.ts:22-51`) e tipos derivados dos schemas reais.
- ✅ P.2 — `grantsFor()` (`transitions.ts:53-78`) com archive no campo correto, metadata ausente e direitos dependentes de estado.
- ✅ P.3 — 3/3 testes em `transitions.test.ts` verde (combinações-base; combinações completas §6.2 continuam pendentes do aceite em fixture).
- ✅ P.4 — imports da TUI sem entrada raiz servidor; typecheck dos dois pacotes passa.
- ✅ T.1..T.10 — estado de menu separado, fases picker/param/confirmação/envio/resultado parcial, `m` em browse, Restore-first com revalidação, etc.
- ✅ D.1..D.5 — ADR 0028 atualizada; `JOURNAL_MAINTENANCE.md` sincronizado; plano principal e índice coerentes; capabilities verificadas.
- ❌ D.6 — aceite manual em HOME temporário.
- ❌ Regressão completa TUI/opencode ainda não comprovada nesta revisão; falhas históricas não são presumidas atuais.
- ❌ Verificações globais typecheck/capabilities/diff (`positronic/scripts/positronic-typecheck.sh`, `git diff --check` superprojeto + submódulo).
- ❌ Cobertura adversarial completa §6.2 (combinações cold+unprotected → Active → no-change, etc.).
- ❌ Cobertura visual completa §6.3 (8 registros, operações simultâneas, lista filtrada troca seleção).

**Pendências atuais:**

- [ ] Smoke em HOME temporário com servidor autenticado e renderer OpenTUI; 5 destinos × 8 estados da §6.2 (active/cold × protected/unprotected × archived/live); identificar estados sintéticos não alcançáveis pelas operações atuais.
- [ ] Regressão completa da TUI: `bun run test` em `packages/tui` + `packages/opencode`, registrando falhas efetivamente reproduzidas. A falha histórica de `schedule-workshop` não ocorreu no teste focado final (13 pass / 0 fail / 80 expectativas); isso não prova a suíte completa.
- [ ] Verificações globais: `./positronic/scripts/positronic-typecheck.sh`, `git diff --check` em superprojeto + submódulo. `bun run docs:capabilities:check` já está verde (rodei na auditoria).
- [ ] Cobertura adversarial §6.2: 8×5 = 40 combinações + 5 cenários de reviews (ausentes, pending bloqueadora, pending não bloqueadora, acknowledged, resolved) + lifecycle diferente sob proteção.
- [ ] Cobertura visual §6.3: limite de 8 registros, operações simultâneas em notas diferentes, descarte de handles incertos, lista filtrada troca seleção.
- [ ] Documentar smoke em `positronic/docs/reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-MM-DD.md` com data, commit hash, contagem real de snapshots e transcrição sanitizada do audit.
- [ ] Marcar [x] D.6 + DoD caixas restantes no plano original.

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
- §7 DoD ≥ 8/9 caixas marcadas [x].

**O que precisamos para fechar:**

1. Driver de smoke em `packages/opencode/scripts/navigator-category-move.ts` reutilizável.
2. 60-100 linhas adicionais em `transitions.test.ts` e nos 6 arquivos TUI focados para cobertura adversarial/visual completa.
3. Relatório em `reports/` com data e commit hash.

**Recomendação:** P3 genuíno, executar quando houver demanda do
operador de usar o menu `m` em produção ou como parte do gate
operacional do F3 (testes globais). Estimativa: ~4-6h para driver
+ testes adicionais + relatório. Acima disso já é smoke em produção.

---

### F3B. F3 Acceptance Gate — sub-item `agent.*` (antigo R15)

> **Nota editorial (2026-10-17 — nona janela — revisão profunda):**
> Este item **agrupa** o antigo R15 ("smoke pós-instalador F3 do
> agente global em HOME real") sob o gate comum
> [F3 Acceptance Gate](#fase-4--f3-acceptance-gate-p3-pré-requisito-externo-único) com o antigo R7.
> Os dois compartilham o mesmo pré-requisito externo (installer F3)
> e formam operacionalmente um único gate de aceitação pós-F3. R15
> é preservado no
> [§"Índice remissivo R-original"](#índice-remissivo-r-original-r1-r15).

**Origem:**
- [CAPABILITY_GLOBAL_AGENT_HOME_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) — §"Compatibilidade" declara: *"O instalador F3 ainda nao existe: seu smoke test fica como aceite pendente."*

**Prioridade:** P3 (operacional; bloqueia o rollout para produção
do instalador F3 mas não a implementação subjacente — toda a
infraestrutura runtime, identity, AGENTS, journals, capability
document e templates já está 100% entregue e testada).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ `GlobalAgent.Service` (`@positronic/global-agent/src/service.ts:14-217`) implementa `context()`, `identity()`, `writeSoul`, `readHarnessDocument` e `writeHarnessDocument` com capacidade de identity leitura + edição trust-bound (CAS, SHA-256, symlink-safe, surlrogate-safe). TSDoc anota `@capability experimental.positronic.agent.identity.read`.
- ✅ Capability document [`agent.md`](../capabilities/agent.md) gerada e indexada em [`capabilities/README.md`](../capabilities/README.md). `bun run docs:capabilities:check` passa verde.
- ✅ Templates deployados em `positronic/share/templates/identity/`: `AGENTS.md` (120 linhas, 6.5KB), `SOUL.md` (3.9KB), `USER.md` (3.1KB). Versões em `share/templates/global-skills/` (12 skills).
- ✅ `positronic/scripts/positronic-dev.sh:5,10,26-29,39,59-79` exporta `POSITRONIC_HOME`, isola runtime em `runtime/{data,config,state,cache,tmp}`, semeia skills globais via `seed_global_skills` (instalação com `install -m 600`, sem overwrite).
- ✅ HOME real existe desde 2026-09-23: `~/.positronic/AGENTS.md` (5.7KB), `~/.positronic/identity/SOUL.md` (3.9KB), `~/.positronic/identity/USER.md` (3.8KB), `~/.positronic/policy.json` (80B), `~/.positronic/state.json` (94B), `~/.positronic/memory.sqlite` (57KB) — todos 0600.
- ✅ Consumido em 3 lugares: `system.ts:85` (prompt legado), `system-context/positronic.ts:20` (System Context V2), `positronic.ts:347` (handler HTTP).
- ✅ READMEs atualizados (`positronic/docs/MEMORY_DREAM.md`, `JOURNAL_MAINTENANCE.md`, `ARCHITECTURE.md` lista 0001-0017), ADR 0017 vigente.
- ✅ Testes: **42 pass / 234 expect / 0 fail** em `bun test` no package `positronic-global-agent` (`service.test.ts` + `harness.test.ts`).
- ❌ Smoke pós-instalador F3 (item genuíno): exige **HOME de usuário alvo** (não HOME temporário isolado), versão **instalada** do launcher (não dev script), e TUI real para confirmar `~/.positronic/` final com os 12 templates de skill + AGENTS/SOUL/USER + policy.json.

**Pendências atuais:**

- [ ] Entrega do instalador F3 (`[POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)`) — **pré-requisito externo**.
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
  10. `POSITRONIC_HOME=$HOME/.local/share/positronic` reverte comportamento (rollback documentado).
- [ ] Relatório em `positronic/docs/reports/POSITRONIC_GLOBAL_AGENT_HOME_SMOKE_2026-MM-DD.md` com data, commit hash, cópia das 10 observações + estrutura de `~/.positronic/` final (redigida/sanitizada).
- [ ] Marcar [x] §"Compatibilidade" do plano original + nota "Smoke pós-instalador F3 verificado" registrada com referência ao relatório.

**Critério de aceite:**

- Relatório em `reports/` com data, commit hash do instalador F3,
  10 pontos de aceite confirmados.
- §"Compatibilidade" do plano original marcada `[x]` com
  referência ao relatório.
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
último gate após o instalador F3 fechar — uma vez que F3 existir,
este item é só um smoke de 1-2h. Pode ficar como **bloqueador do
"DoD F3 concluído"** no `POSITRONIC_F3_EXECUTION_PLAN.md`, ou
permanecer aqui como P3 backlog. Estimativa: ~1-2h (acima do qual
já estaria em produção — basta smoke + relatório).

---

## Macro: "Fechamento de plano arquivado"

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Os itens R10, R11, R12, R14, F3B (antigo R15) seguem o mesmo
> padrão operacional de fechamento:

1. Reusar fixtures existentes; criar driver de smoke apenas se necessário em
   `packages/opencode/scripts/<nome>.ts` (executável via
   `bun scripts/<nome>.ts` no package `opencode`; aliases `scripts:*`
   exigem registro prévio em `package.json`).
2. Execução do smoke em fixture (HOME temporário, isolado ou real,
   conforme o caso).
3. Relatório em `positronic/docs/reports/POSITRONIC_<NOME>_2026-MM-DD.md`
   com data, commit hash, observações e transcrições sanitizadas.
4. Marcar `[x]` as últimas checkboxes `[ ]` no plano arquivado de
   origem + nota de remissão ao relatório.

A próxima execução deve seguir os critérios aplicáveis, sem criar drivers
redundantes nem marcar caixas sem evidência. Estimativas e bloqueios
específicos continuam em cada item individual.

## Sequência lógica de execução (por fase)

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Revisão final: 12 entregas consolidadas, 15 unidades de acompanhamento
> e 14 abertas (R13.3 resolvido localmente). As seis frentes abaixo
> são agrupamentos, não bloqueios sequenciais. R9/R10/R12/R14 e fixtures
> R11 podem avançar sem aguardar o installer F3.

### Fase 0 — Editorial (não-técnico, sem ordem)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| E1 | **R8** Proposta ADR exit code, ID a alocar + regressão | Editorial + teste | 2-4h | nenhum |

**Justificativa:** formalização editorial com regressão de exit codes
para aceite. Não bloqueia outras frentes; alocar número de ADR somente
ao redigir, sem disputar o mesmo slot com R13.2/R13.4.

### Fase 1 — Quick wins `project.*` (P1+P2, código novo, sem dependências externas)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| P1.1 | **R2** `project.list.orphans` (CLI + slash opcional + cap doc) | Código + teste | ~4h | decisão de escopo |
| P1.2 | **R3'** Parity HTTP `clone` + `clone/analyze` (PR único com R3'.a-d) | Código + teste | ~6-8h | nenhum |

**Justificativa:** R2 e R3' não dependem de nada externo e são
os itens de melhor relação custo/benefício. Devem ser os
**primeiros PRs** a abrir depois das correções editoriais.

### Fase 2 — Gates humanos `journal.*` (P2, dependentes de operador)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| J2.1 | **R13.3** Importação/revisão local das 117 entradas | Resolvido | concluído | ADR 0023 + relatório GLOBAL_IMPORT |
| J2.2 | **R13.2** Proposta purge, ID a alocar | ADR editorial | 2-4h | decisão de política |
| J2.3 | **R13.4** Política final de retenção (quota individual já aprovada) | ADR editorial | 2-4h | decisão de política |
| J2.4 | **R13.1** Gate G2 (autorização HOME real) | Humano | 30min | operador |

**Justificativa:** R13.3 tem fechamento local documentado, sem
dependência de fixtures R11. R13.2/R13.4 podem compartilhar a mesma
proposta para evitar políticas de retenção redundantes; aprovação ou
rejeição continua por critério. R13.1 autoriza apenas ações reais explícitas.

### Fase 3 — Smoke técnico-mecânico `journal.*` (P2, código)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| J3.1 | **R11** Pipeline Stage II integrado e HTTP aplicado | Aceite + cobertura | ~6-8h | fixture revisada; decisão se alterar evidência |

**Justificativa:** todos os sub-itens podem ser exercitados em fixtures
sintéticas revisadas. Modificar a identidade material em R11.1 exige
decisão prévia; operações em HOME real exigem R13.1 e escopo autorizado.

### Fase 4 — F3 Acceptance Gate (P3, pré-requisito externo único)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| F4.1 | **F3A** Smoke pós-instalador do resolver padrão (`project.*`) | Operacional | ~30min | **F3 installer** |
| F4.2 | **F3B** Smoke pós-instalador F3 do agente global (`agent.*`) | Operacional | 1-2h | **F3 installer** |

**Justificativa:** F3A e F3B compartilham o mesmo pré-requisito
externo (installer F3) e formam operacionalmente um único gate
de aceitação. Quando F3 fechar, ambos disparam em uma única
sessão operacional (~2h total). Documentar como **último gate**
do `POSITRONIC_F3_EXECUTION_PLAN.md`.

### Fase 5 — Smokes independentes do installer F3

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| S5.1 | **R10** Smoke schedule (3 planos consolidados) | Operacional | ~1h | operador + provider |
| S5.2 | **R14** Aceite menu `m` Navigator | Operacional | 4-6h | TUI real |
| S5.3 | **R12** Skill memory-navigator (SW3.1) | Operacional | 1-2h | provider LLM |
| S5.4 | **R9** Smoke E2E MCP 4 servidores | Operacional + fixtures | 4-8h | imagens locais + Docker + credenciais/fixtures |

**Justificativa:** não exigem entrega nova de runtime, mas podem exigir
drivers e testes adicionais. Dependem dos recursos listados, não de F3
nem das fases anteriores. Podem avançar em paralelo, conforme disponibilidade.

### Item de backlog standalone (sem fase)

| # | Item | Tipo | Esforço | Bloqueio |
|---|---|---|---|---|
| B1 | **R1** Reconciliação `Project.Service` upstream | Código + ADR | ~1-2 dias | investigação do hook + precedência ratificada |

**Justificativa:** sessão V2 e integração de contexto já existem.
Investigar `Session.Service`, `Project.Service` e `InstanceStore`, sem
presumir métodos `SessionV2.start`/`Project.bootstrap` inexistentes.
R1 não depende do installer F3 nem é pré-requisito das demais frentes.

## Mapa de dependências R-original

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Mapa explícito das dependências cruzadas entre os itens
> originalmente numerados R1-R15. A dependência R11.3 → R13.3 da
> revisão anterior foi retirada: vale revisão da própria fixture, não
> daquele inventário histórico. F3A/F3B exigem installer; ações de R11
> em HOME real exigem autorização específica R13.1.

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
   Fase 3 ──┼── R11.1, R11.2, R11.4 (autocontidos)
            └── R11.3 (fixture sintética revisada; independente de R13.3)
   Fase 4 ──┼── F3A, F3B (pré-requisito: F3 installer)
            │
   Fase 5 ──┼── R10, R14, R12, R9 (todos independentes)
            │
   Backlog ─┼── R1 (hook upstream + decisão; sem dependência F3)
```

## Índice remissivo R-original (R1-R15)

> **Adicionado em 2026-10-17 (nona janela — revisão profunda).**
> Tabela de remissão entre a numeração **antiga** (R1-R15, usada
> nas janelas anteriores de auditoria) e a **nova** numeração
> por fase. Preserva a rastreabilidade histórica das decisões.

| Antigo | Novo | Capability | Tipo | Fase |
|---|---|---|---|---|
| R1 | **R1** (mantido) | `project.*` | Código + ADR | Backlog (B1) |
| R2 | **R2** (mantido) | `project.*` | Código | Fase 1 (P1.1) |
| R3 | **R3'.a** (mesclado) | `project.*` | Código | Fase 1 (P1.2) |
| R4 | **R3'.b** (mesclado) | `project.*` | Código | Fase 1 (P1.2) |
| R5 | **R3'.c** (mesclado) | `project.*` | Código | Fase 1 (P1.2) |
| R6 | **R3'.d** (mesclado) | `project.*` | Teste | Fase 1 (P1.2) |
| R7 | **F3A** (agrupado) | `project.*` | Operacional | Fase 4 (F4.1) |
| R8 | **R8** (mantido) | cross-cutting | ADR editorial | Fase 0 (E1) |
| R9 | **R9** (mantido) | `mcp.*` | Operacional | Fase 5 (S5.4) |
| R10 | **R10** (mantido) | `schedule.*` | Operacional | Fase 5 (S5.1) |
| R11 | **R11** (mantido) | `journal.*` | Código + operacional | Fase 3 (J3.1) |
| R12 | **R12** (mantido) | `memory-navigation-workflow` | Operacional | Fase 5 (S5.3) |
| R13.1 | **R13.1** (mantido) | `journal.*` | Humano | Fase 2 (J2.4) |
| R13.2 | **R13.2** (mantido) | `journal.*` | ADR editorial | Fase 2 (J2.2) |
| R13.3 | **R13.3** (resolvido localmente) | `journal.*` | Evidência de importação | Fase 2 (J2.1) |
| R13.4 | **R13.4** (mantido) | `journal.*` | ADR editorial | Fase 2 (J2.3) |
| R14 | **R14** (mantido) | `journal.*` | Operacional | Fase 5 (S5.2) |
| R15 | **F3B** (agrupado) | `agent.*` | Operacional | Fase 4 (F4.2) |

**Total:** 15 itens antigos → 12 entregas após R3-R6 → R3'.
F3A/F3B são duas entregas sob um gate. Expandindo R13: 15 unidades,
das quais R13.3 resolvida localmente e 14 abertas. Os quatro sub-itens
R11 são critérios internos, não novas unidades desse total.

## Definition of Done

> **Reorganizado em 2026-10-17 (nona janela — revisão profunda) por
> fase de execução.** Itens listados na mesma ordem da
> [§"Sequência lógica de execução (por fase)"](#sequência-lógica-de-execução-por-fase).

### Fase 0 — Editorial

- [ ] **R8** (proposta ADR exit code, ID único a alocar) redigida,
      referenciada no AGENTS.md e (se aprovada) com teste de exit
      codes.

### Fase 1 — Quick wins `project.*`

- [ ] **R2** implementado (CLI + (opcional) slash + testes +
      cap doc `experimental.positronic.project.list.orphans`
      regenerada).
- [ ] **R3'** Parity HTTP `clone` + `clone/analyze` entregue num
      PR único: R3'.a (endpoint `cloneProject`),
      R3'.b (endpoint `cloneProjectAnalyze`), R3'.c (handlers),
      R3'.d (smoke test HTTP com 5 casos). Cap docs
      `experimental.positronic.project.clone[.analyze]` regeneradas.

### Fase 2 — Gates humanos `journal.*`

- [x] **R13.3** Importação/revisão local das 117 entradas registrada
      na ADR 0023 e no relatório GLOBAL_IMPORT; G2 geral preservado.
- [ ] **R13.2** Proposta purge decidida, com ID único se nova ADR,
      alteração parcial das decisões pertinentes ou rejeição/adiamento registrado.
- [ ] **R13.4** Política final de retenção decidida; quota individual
      vigente preservada, sem quota conjunta nem ID `0029-bis` presumido.
- [ ] **R13.1** Autorização G2 (HOME real isolado) registrada.

### Fase 3 — Smoke técnico-mecânico `journal.*`

- [ ] **R11.1** Contrato restore/evidência alinhado à ADR 0024 e testado;
      mudanças de identidade material somente após decisão ratificada.
- [ ] **R11.2** Teste "retract interrompido após archive → recovery
      empilha pending sem duplicar".
- [ ] **R11.3** HTTP aplicado exercitado com grants, manifesto e
      idempotência reais; identificadores serviço/OpenAPI e ADRs alinhados.
- [ ] **R11.4** Pipeline integrado Exercício H.1 (Inventário →
      backup → convertido → reconciliação dry-run → replay → bridge
      → `Memory` final) registrado em
      `reports/POSITRONIC_STAGE_II_RECONCILE_2026-MM-DD.md`.
- [ ] **R11** consolidado: fechar somente os marcos Stage II comprovados.

### Fase 4 — F3 Acceptance Gate (P3, dependente de F3 installer)

- [ ] **F3A** Smoke pós-instalador do resolver padrão
      (`project.*`) registrado; plano de origem marcado `[x]`.
- [ ] **F3B** Smoke pós-instalador F3 do agente global (`agent.*`)
      registrado em
      `reports/POSITRONIC_GLOBAL_AGENT_HOME_SMOKE_2026-MM-DD.md`
      com 10 pontos de aceite confirmados; §"Compatibilidade" do
      plano original marcado `[x]`.

### Fase 5 — Smokes independentes do installer F3

- [ ] **R10** (smoke operacional ponta-a-ponta dos 3 planos de
      schedule) registrado em `positronic/docs/reports/` com data,
      commit hash e transcrição redigida do `audit.jsonl`; últimas
      checkboxes `[ ]` dos 3 planos de schedule arquivados marcadas
      como `[x]`.
- [ ] **R12** (avaliação supervisionada da skill
      `memory-navigation-workflow`) registrado em
      `reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_2026-MM-DD.md`;
      SW3.1 e DoD §8 do plano de navegação marcados `[x]`.
- [ ] **R14** (aceite completo do Navigator category-move)
      registrado em
      `reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-MM-DD.md`;
      D.6 + DoD §7 marcados `[x]`.
- [ ] **R9** (smoke E2E MCP 4 servidores) registrado em
      `TEST-GUIDE.md` com data, commit hash e IDs de imagem;
      `tools/list` validado para os 4; reconexão em sessão ativa
      comprovada para pelo menos Khan Calendar e Notes.

### Backlog standalone

- [ ] **R1** Reconciliação `Project.Service` upstream implementada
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
- [ ] Smoke manual do cenário end-to-end concluído e registrado
      como comentário neste plan (com data e commit hash).

> Itens continuam `[ ]` aguardando owner + data alvo. Promover para
> `[x]` somente após commit de entrega específico.
> Exceção: R13.3 já tem evidência versionada de execução local.
> Última auditoria: 2026-10-17 (revisão final contra código e ADRs).

## Priorização sugerida

> **Reorganizada em 2026-10-17 (nona janela — revisão profunda) por
> fase de execução.** Itens na mesma ordem da
> [§"Sequência lógica de execução (por fase)"](#sequência-lógica-de-execução-por-fase).

| Fase | Item | Esforço | Risco | Bloqueio | Recomendação |
|---|---|---|---|---|---|
| 0 | R8 (proposta ADR exit code + teste) | ~2-4h | baixo | nenhum | Backlog editorial (sem ordem) |
| 1 | R2 (`orphans()`) | ~4h | baixo | decisão de escopo | Em paralelo com R3' |
| 1 | R3' (parity HTTP clone + analyze) | ~6-8h | médio | autorização/confinamento remoto | **Próximo PR** |
| 2 | R13.3 (importação/revisão local 117) | concluído | baixo | nenhum | Não repetir importação |
| 2 | R13.2 (ADR purge — proposta reversão) | ~2-4h | baixo | decisão editorial | Em paralelo com R13.4 |
| 2 | R13.4 (ADR política retenção/quota individual) | ~2-4h | baixo | nenhum | Em paralelo com R13.2 |
| 2 | R13.1 (G2 autorização) | ~30min | médio | operador + alvo/ação definidos | Autorizar rollout específico |
| 3 | R11 (aceite Stage II reconcile) | ~6-8h | médio | fixture revisada; decisão se mudar contrato | Independente de R13.3 em fixture |
| 4 | F3A (smoke F3 — resolver padrão) | ~30min | baixo | installer F3 | Aguardar F3 |
| 4 | F3B (smoke F3 — global-agent) | ~1-2h | baixo | instalador F3 + HOME real | P3 backlog; bloqueador DoD F3 |
| 5 | R10 (smoke operacional schedule) | ~1h (acima do qual já em produção) | baixo | operador + TUI + provider | Backlog operacional; gate do F3 ou demanda real |
| 5 | R12 (avaliação supervisionada skill navigation) | ~1-2h | baixo | LLM real + projeto temp | P3 operacional; gate F4 |
| 5 | R14 (aceite Navigator category-move) | ~4-6h (driver + testes adicionais) | baixo | HOME temp + renderer | P3 operacional; gate F3 ou demanda |
| 5 | R9 (smoke E2E MCP 4) | ~4-8h + docker daemon | médio | credenciais + sessão | Backlog F5.5 / demanda real |
| B1 | R1 (reconciliação upstream) | ~1-2 dias | médio | hook + precedência ratificada | Backlog F1.x, independente de F3 |

## Rollback / plano B

- R3' (HTTP clone + clone/analyze): revert do PR. Não há impacto
  em runtime porque o CLI continua funcional independente do HTTP.
- R2 (`orphans()`): idem — método aditivo, sem breaking change.
- R1 (reconciliação): fallback para o estado atual (registry lê
  `state.json` no boot, ignora sessão V2). Rollback = não chamar o
  hook de sessão.
- R8 (proposta ADR exit code): não altera runtime; testes adicionados
  não exigem rollback de dados.
- R9 (smoke E2E MCP): rollback trivial; smoke não introduz
  código novo, apenas exercita fluxos existentes. Se algum smoke
  revelar regressão, a regressão já existia e o smoke atuou como
  detector.
- R10 (smoke operacional schedule): rollback trivial; smoke é
  puramente operacional/UX (fixture + driver + relatório). Se
  revelar regressão, o código subjacente (54 testes automatizados)
  deveria ter pego; smoke atua como detector de gaps de UX não
  cobertos por teste de render.
- R11: em fixture, descartar apenas o estado sintético criado pelo ensaio.
  Em HOME real, pausa, manifesto e plano de rollback devem preservar notas,
  estado/outbox e suportes; não tratar importação/replay como rollback trivial.
  Mudança de identidade de evidência requer decisão e estratégia própria.
- R12 (smoke agente-evaluation): sem código a reverter; relatório
  é leitura. Se houver regressão no uso real, o relatório aponta
  para o scenario# que falhou; `bun run test` continua verde.
- R13 (gates humanos): sem código a reverter. R13.1 (G2) é
  autorização operacional — revogável a qualquer momento. R13.2
  (proposta purge) é texto, não permissão implícita de execução. R13.3
  é importação local concluída: não desfazer/repetir dados automaticamente.
  R13.4 (retenção) é decisão de política.
- R14 (smoke Navigator category-move): rollback trivial; driver +
  relatório são leitura; novos cenários de teste em `transitions.test.ts`
  e arquivos TUI focados são cobertura complementar, não código
  de produto.
- F3A (smoke F3 — resolver padrão): rollback trivial; smoke
  apenas confirma o runtime isolado; se revelar regressão, ela
  está no instalador F3 (pré-requisito) e não neste agregado.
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
  | 4 | 🟡 Moderada | R13.2 | Declarado que a ADR 0029 de purge **propõe reverter** a política vigente das ADRs 0026/0027/0028 (não apenas "detalha"); inclui cláusula de fechamento como rejeitado se a reversão não for aprovada |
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
  2. **Agrupamento R7 + R15 → F3A + F3B** (F3 Acceptance Gate).
     Os dois itens compartilham o **mesmo pré-requisito externo**
     (installer F3) e formam operacionalmente um único gate de
     aceitação pós-F3. Quando F3 fechar, ambos disparam numa
     única sessão operacional (~2h total).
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

## Referências cruzadas

- [PROJECTS_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) — plano guarda-chuva original (itens 1 e 2 concluídos; itens 3 e 4 delegados aqui).
- [PROJECTS_DELETE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) — 100% implementado.
- [PROJECTS_CLONE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) — ~85% implementado; gaps HTTP e de tooling delegados aqui.
- [PROJECTS_DEFAULT_PATH_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) — runtime concluído; smoke F3 delegado aqui.
- [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN (arquivado)](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) — 100% implementado, sem delegação.
- [SKILLS_REFACTOR_EXECUTION_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — F4 concluído; proposta ADR exit code delegada a R8, ID a alocar.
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
- [CAPABILITY_JOURNAL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — gates R13.1/R13.2/R13.4 abertos; R13.3 resolvido na importação local documentada.
- [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) — planejador puro + menu `m`/`MOVE`; D.6 + regressão + verificações + cobertura integral delegados aqui (R14).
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
