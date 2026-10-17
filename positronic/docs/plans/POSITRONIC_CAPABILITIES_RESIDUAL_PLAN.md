# Plan — Capability residuals: `project.*` + `skill.*` + `mcp.*` + `schedule.*` + `journal.*` + `agent.*` (F1.x / F4.x / F5.x / J-1..J-21)

- **Status:** rascunho (consolidação pós-auditoria 2026-10-17)
- **Date:** 2026-10-17
- **Owner:** `@positronic/projects` + `@positronic/skill-workshop` + `@positronic/mcp-docker` + `@positronic/schedule` + `@positronic/journal` + `@positronic/memory` + colaboradores por item
- **Capability namespaces:**
  - `experimental.positronic.project.*`
  - `experimental.positronic.skill.*` (`workshop.*` + `manage.*`)
  - `experimental.positronic.mcp.*`
  - `experimental.positronic.schedule.*`
  - `experimental.positronic.journal.note.*` (e auxiliares `Memory.source.*`, `journal.reconcile`)
  - `experimental.positronic.agent.identity.{read,edit}.harness.read.write`
- **ADRs vigentes:**
  [0004-ter — MCP local broker](../decisions/0004-ter-mcp-local-broker.md),
  [0007 — Projects registry](../decisions/0007-projects-registry.md),
  [0010 — Schedules](../decisions/0010-schedules.md),
  [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
  [0013 — Skill workshop](../decisions/0013-skill-workshop.md),
  [0018 — Skill management](../decisions/0018-skill-management.md),
  [0020 — Schedule run authorization](../decisions/0020-schedule-run-authorization.md),
  [0022 — Global memory evidence](../decisions/0022-global-memory-evidence.md),
  [0017 — Global Agent runtime](../decisions/0017-global-agent-runtime.md),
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
  - [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) — HTTP gaps (R3-R6)
  - [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) — smoke F3 (R7)
  - [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) — arquivado sem delegação (100% implementado)
  - [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — ADR 0019 (R8)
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
17 pass / 17 snapshots) consolidou o status de **6 planos**:

| Plano de origem | Estado pós-auditoria |
|---|---|
| [PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) | 2 de 4 itens resolvidos (duplicata `/projects`, persistência `state.json`); itens 3 e 4 ainda em aberto → **delegados aqui** |
| [PROJECTS_DELETE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) | 100% implementado; arquivado em 2026-10-17 |
| [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) | ~85% implementado; gaps HTTP documentados → **delegados aqui** |
| [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) | Runtime concluído; smoke pós-instalador delegado ao F3 → **delegado aqui** |
| [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | 100% implementado; smoke de descoberta coberto por `test/cli/acp/skills.test.ts`. Arquivado em 2026-10-17 **sem delegação**. |
| [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) | F4 concluído; 8 gaps saneados em 2026-09-22; 4 "Próximas etapas" revisadas: 3 resolvidas, 1 backlog (ADR 0019 — `process.exitCode` preservation) → **delegado aqui** |
| [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | v2 concluída; E0-E4 entregues (managed/HTTP/TUI 28+14+2 testes verdes, 4 endpoints `preview-apply` tipados); 1 item genuíno (aceite operacional ponta a ponta dos 4 servidores pela TUI real) → **delegado aqui** |
| [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) | implementação concluída; mecanismo `refreshKey` de atualização sem reinício implementado; 1 item genuíno (`tools/list` para AgentMail/Deep Research/Notes + reconexão em sessão ativa) → **delegado aqui** |
| [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) | Implementação 100% entregue (`runtime.ts:42` libera sessão global, log estruturado, 3 testes de regressão cobrindo global-aceita / outro-rejeita / deny-projeto); 1 item genuíno (smoke com ferramenta externa real em vez de `bash/pwd` local) → **delegado aqui** |
| [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Implementação 100% entregue (`bindings.ts` sem `n`, `a → grants`, modo `grants-view` + painel `grants-view.tsx`, `editSchedulePrompt` preservado, empty-state/footer/help alinhados); 1 item genuíno (smoke manual UX do fluxo `a` + edição + retry + delete na TUI real) → **delegado aqui** |
| [SCHEDULE_PREAPPROVAL_PLAN](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) | 5 épicos 100% entregues (fingerprint de grants, contexto Effect por run, `blocked` recuperável, retry explícito por `runID`, audit sem payload); 1 item genuíno (smoke holístico dos 6 cenários encadeados de grants/bloqueio/retry/audit com provider real) → **delegado aqui** |
| [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) | Implementação geral em andamento sob gate G2 (apenas diretórios temporários, sem HOME real). Blocos A/C/D/E parciais; **itens genuínos restantes**: restore que republica com nova `evidenceID` (§10.E), recovery de retract após archive-failure (§10.C), `Reconciliation.apply` rodando fora de dry-run contra fixture revisada (§10.F/G), e execução do pipeline integrado (Inventário → backup → convertido → dry-run → replay → bridge em SQLite) em ordem 3→1→5→2→4 → **delegado aqui** |
| [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | Issue 0013 totalmente implementada (P1-P6 [x]); 263 testes verdes, 1.488 expectativas, 37 snapshots. Único limite documentado (correlação das notas Percival e cevap-unesp) refere-se ao **caminho do HOME isolado original**, não fornecido pelo relato — limit registrado, **não há pendência técnica a delegar**. Plano arquivado sem item R (paralelo a ISSUE_0011) |
| [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) | SW0-SW2 e SW4 concluídos; SW3 parcialmente (seed, descoberta, AUTOCOMPLETE, slash ausente); **item genuíno**: SW3.1 avaliação supervisionada de uso pelo agente (LLM real + projeto temp com nó/relação/Dream/journal/arquivo contraditório) → **delegado aqui** |
| [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) | 21 épicos entregues (J-1..J-21); J-19–J-21/G5 validados em HOME isolado; 263 testes verdes. **Itens genuínos fora do escopo automatizado**: gate G2 (HOME isolado real com autorização), J-15.6 (purge — política ainda pendente por ADR 0026), revisão humana das 117 entradas (relatório sanitizado em `/tmp`), políticas finais de retenção + quota conjunta Memory → **delegado aqui** |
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

Os planos com pendências remanescentes foram arquivados em
`closed/` para reduzir ruído na raiz de `plans/`. Este plano concentra
os **15 itens em aberto** que sobraram da auditoria, com priorização
sugerida.

## Escopo

### Dentro

1. Reconciliação com `Project.Service` upstream (PROJECTS_PLAN item 3)
2. Capability `experimental.positronic.project.list.orphans` (PROJECTS_PLAN item 4)
3. Endpoint HTTP `POST /experimental/positronic/projects/clone` (PROJECTS_CLONE_PLAN gap 1)
4. Endpoint HTTP `POST /experimental/positronic/projects/clone/analyze` (PROJECTS_CLONE_PLAN gap 2)
5. Handler HTTP para `clone` em `httpapi/handlers/positronic.ts` (PROJECTS_CLONE_PLAN gap 3)
6. Smoke test HTTP de `clone` (PROJECTS_CLONE_PLAN gap 4)
7. Smoke pós-instalador do resolver padrão (PROJECTS_DEFAULT_PATH, delegado ao F3)
8. ADR 0019 — `process.exitCode` preservation como efeito da `FormatError` global (SKILLS_REFACTOR_EXECUTION_PLAN §"Próximas etapas" item 2)
9. Smoke E2E MCP dos 4 servidores do Percival Bench em sessão Positronic ativa (consolidado dos itens em aberto de MCP_PLAN §8 e MCP_SCOPE_TRANSITION_PLAN §7)
10. Smoke operacional ponta-a-ponta dos 3 planos de schedule (ISSUE_0008, SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL, SCHEDULE_PREAPPROVAL) num único ensaio encadeado em fixture com grant `bash`-externo observável
11. Smoke técnico-mecânico da pipeline Stage II do Journal (restaurar com nova `evidenceID` no serviço J-6 + recovery retract após archive + `Reconciliation.apply` fora de dry-run contra fixture revisada + pipeline integrado Inventário→backup→convertido→replay→bridge em SQLite exercitado em ordem 3→1→5→2→4 com mesmo `evidenceID` final)
12. Avaliação supervisionada (LLM real + projeto temp com nó/relação/Dream/journal/arquivo contraditório) da skill `memory-navigation-workflow` deployada em HOME (SW3.1 do plano original)
13. Decisões humanas + autorização operacional dos 4 gates remanescentes do plano Journal principal: **G2** (HOME isolado real), **J-15.6** (purge — ADR nova `0029` com política explícita de dependências/backups/tombstones), revisão humana das **117 entradas** do inventário sanitizado em `/tmp/positronic-journal-inventory-review-20261014.json`, e ratificação final das **políticas de retenção + quota conjunta Memory** (separadas da ADR 0026)
14. Aceite completo do menu `m`/`MOVE` do Navigator (D.6 + regressão completa da TUI + verificações globais typecheck/capabilities/diff + cobertura adversarial completa §6.2 + cobertura visual completa §6.3) num único ensaio encadeado em fixture
15. Smoke pós-instalador F3 do agente global em HOME real (10 pontos de aceite: presence de AGENTS/SOUL/USER/policy.json; 12 templates de skill; runtime isolado; TUI abrindo com injeção `globalAgent.context()` em prompt legado e V2; HTTP rejeitando `writeSoul` sem `LocalOperator`; preservação do estado antigo; `POSITRONIC_HOME=$HOME/.local/share/positronic` revertendo)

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

- [ ] Identificar o hook upstream correto (`SessionV2.start`,
      `Project.bootstrap`, ou outro) — código upstream vive em
      `source/opencode/packages/opencode/src/project/project.ts` e
      `source/opencode/packages/opencode/src/session/prompt.ts`.
- [ ] Decidir a precedência final (sessão V2 > `OPENCODE_PROJECT` >
      estado persistido > nada) e documentar na ADR 0007 §6.
- [ ] Implementar reconciliação no `RegistryImpl` (novo método ou
      extensão de `restore()`) ou num hook de eventos do Global Agent.
- [ ] Atualizar ADR 0007 §6 com a precedência final.
- [ ] Testes de integração: abrir worktree via sessão V2, validar que
      `RegistryImpl.opened()` reflete a escolha upstream.

**Critério de aceite:**

- Sessão V2 abre worktree → `RegistryImpl.opened()` retorna
  `[<worktree>]`.
- `OPENCODE_PROJECT` apontando para path diferente do estado
  persistido → `RegistryImpl.opened()` retorna `[<OPENCODE_PROJECT>]`.
- Estado persistido sozinho → `RegistryImpl.opened()` retorna
  `[<state.json.activeProjectPath>]`.

**O que precisamos para fechar:**

1. Investigar `SessionV2.start` e `Project.bootstrap` para identificar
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

**Problema:** capsules inválidas (path órfão, JSON corrompido) ficam
invisíveis para o operador. Hoje o `list()` reporta-as inline via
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

- `opencode projects orphans` retorna lista de paths em
  `$POSITRONIC_PROJECTS/Projects/` que não têm capsule válida.
- Saída inclui `{ projectRoot, issue }` por item.
- Cap doc `experimental.positronic.project.list.orphans` regenerada.

**O que precisamos para fechar:**

1. Decisão sobre escopo (método dedicado vs filtro).
2. Implementação do método (se decidido).
3. CLI + (opcional) slash.
4. Regeneração da cap doc.
5. Testes.

**Recomendação:** implementar método dedicado. O custo é pequeno e
habilita uso futuro em `projects delete` para bulk cleanup.

---

### R3. Endpoint HTTP `POST /experimental/positronic/projects/clone`

**Origem:** PROJECTS_CLONE_PLAN §"API contract" + §"Status atual e gaps em aberto" item 1.
**Prioridade:** P1. Parity HTTP — bloqueia clients remotos.

**Problema:** o CLI chama `RegistryImpl.clone()` diretamente, mas
clients remotos (TUI server-mode, integrações externas) não têm como
invocar `clone` por HTTP. O `httpapi/groups/positronic.ts` já tem
parity para `delete`, `tree`, `file`, `open`, `close`, mas falta
`clone`.

**Pendências atuais:**

- [ ] Adicionar schema `CloneProjectInput = CloneInput` (já existe em
      `positronic-projects/src/clone.ts`) e `CloneProjectResponse =
      ProjectSummary` ao
      `httpapi/groups/positronic.ts`.
- [ ] Adicionar `PositronicPaths.cloneProject: "/experimental/positronic/projects/clone"`.
- [ ] Adicionar `HttpApiEndpoint.post("cloneProject", ...)` ao grupo
      positronic.
- [ ] Mapear errors: `invalid-url` → 400, `git-missing` → 503,
      `already-exists` → 409, `clone-failed`/`checkout-failed` →
      500, `io` → 500.
- [ ] Anotação OpenAPI com `identifier:
      experimental.positronic.project.clone`.

**Critério de aceite:**

- `POST /experimental/positronic/projects/clone` com body
  `CloneInput` retorna `ProjectSummary` em sucesso.
- Erro `already-exists` retorna 409.
- Cap doc `experimental.positronic.project.clone` regenerada.

**O que precisamos para fechar:**

1. Adicionar schema e endpoint no grupo positronic.
2. Mirror do handler em `httpapi/handlers/positronic.ts`
   (item R5).
3. Smoke test HTTP (item R6).

**Recomendação:** executar junto com R4-R6 num PR único. Estimativa:
~80 linhas + handler + teste.

---

### R4. Endpoint HTTP `POST /experimental/positronic/projects/clone/analyze`

**Origem:** PROJECTS_CLONE_PLAN §"New read-only capability" + §"Status atual e gaps em aberto" item 2.
**Prioridade:** P1. Parity HTTP.

**Problema:** mesma lacuna de R3, mas para o método read-only
`analyzeClone`. Usado pela skill `project-bootstrap` para pre-fill de
questions 5-6.

**Pendências atuais:**

- [ ] Adicionar schema `CloneAnalyzeInput = { projectRoot: string }` e
      `CloneAnalyzeResponse = CloneAnalysis` ao
      `httpapi/groups/positronic.ts`.
- [ ] Adicionar `PositronicPaths.cloneProjectAnalyze: "/experimental/positronic/projects/clone/analyze"`.
- [ ] Adicionar `HttpApiEndpoint.post("cloneProjectAnalyze", ...)`.
- [ ] Anotação OpenAPI com `identifier:
      experimental.positronic.project.clone.analyze`.

**Critério de aceite:**

- `POST /experimental/positronic/projects/clone/analyze` com body
  `{ projectRoot }` retorna `CloneAnalysis`.
- Erro de I/O retorna 500.

**O que precisamos para fechar:** análogo a R3, mas trivial (sem
network, sem mutação).

---

### R5. Handler HTTP em `httpapi/handlers/positronic.ts`

**Origem:** PROJECTS_CLONE_PLAN §"Status atual e gaps em aberto" item 3.
**Prioridade:** P1. Mirror do handler.

**Problema:** os endpoints R3 e R4 precisam de handlers que invoquem
`RegistryImpl.clone()` e `RegistryImpl.analyzeClone()`. Hoje não há
handler correspondente em
`source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`.

**Pendências atuais:**

- [ ] Adicionar handler `cloneProject(input: CloneInput)` que:
      1. `yield* Projects.Service` para obter o registry.
      2. `yield* registry.clone(input)`.
      3. Mapear `CloneError` para HTTP status conforme R3.
      4. Retornar `ProjectSummary`.
- [ ] Adicionar handler `cloneProjectAnalyze(input:
      CloneAnalyzeInput)` análogo.

**Critério de aceite:** handlers compilam e respondem corretamente
(vide smoke test R6).

**O que precisamos para fechar:** implementar conforme schema dos
endpoints R3 e R4.

---

### R6. Smoke test HTTP de `clone` e `clone.analyze`

**Origem:** PROJECTS_CLONE_PLAN §"Status atual e gaps em aberto" item 4.
**Prioridade:** P1. Cobertura de teste.

**Problema:** não há teste HTTP para os novos endpoints. Outros
endpoints positronic têm cobertura em
`packages/opencode/test/server/httpapi-positronic-*.test.ts` (ex.:
`httpapi-positronic-schedule.test.ts`).

**Pendências atuais:**

- [ ] Criar
      `packages/opencode/test/server/httpapi-positronic-projects-clone.test.ts`.
- [ ] Casos de teste:
      - `POST /clone` com URL válida → 200 + `ProjectSummary`.
      - `POST /clone` com `already-exists` → 409.
      - `POST /clone` com URL inválida → 400.
      - `POST /clone/analyze` em path existente → 200 + `CloneAnalysis`.
      - `POST /clone/analyze` em path inexistente → 404 ou 500.

**Critério de aceite:** 5 casos passam em `bun test`.

**O que precisamos para fechar:** arquivo de teste + casos. Estimativa:
~150 linhas.

---

### R7. Smoke pós-instalador do resolver padrão (delegado ao F3)

**Origem:** PROJECTS_DEFAULT_PATH_PLAN §"Histórico" — última linha
pendente.
**Prioridade:** P3. Depende do installer F3.

**Problema:** o runtime do resolver padrão (`$HOME/Projects` em dev e
prod) foi validado em HOME real (vide histórico do plano), mas o
installer F3 que cria HOME de usuário alvo e invoca `paths.projects`
em produção ainda não foi implementado.

**Pendências atuais:**

- [ ] Aguardar entrega do installer F3
      ([POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)).
- [ ] Rodar smoke pós-install em HOME de usuário alvo:
      - `paths.projects` retorna `$HOME` (sem `Projects/Projects`).
      - `projects create` cria capsula em `$HOME/Projects/<name>/`.
      - `projects list` descobre capsula criada.
- [ ] Atualizar histórico do `POSITRONIC_DEFAULT_PATH_PLAN.md`
      (arquivado em `closed/`) marcando como concluído.

**Critério de aceite:** smoke pós-instalador documentado com data e
commit hash, em HOME de usuário real (não isolado).

**O que precisamos para fechar:**

1. F3 entregar installer (escopo fora deste plano).
2. Smoke executado contra HOME real.
3. Histórico atualizado.

**Recomendação:** nenhuma ação aqui agora. Depende exclusivamente do
F3.

---

### R8. ADR 0019 — `process.exitCode` preservation como efeito da `FormatError` global

**Origem:** SKILLS_REFACTOR_EXECUTION_PLAN §"Próximas etapas" item 2
(2026-09-22 saneamento). Bug latente descoberto e corrigido durante o
saneamento da F4: o catch global em `packages/opencode/src/index.ts`
sobrescrevia `process.exitCode = 1` sempre, perdendo o `exitCode`
específico do `CliError` (incluindo o `4` para
`forbidden-global-action`). A correção foi aplicada localmente ao
index.ts, mas não foi formalizada como decisão de design
cross-cutting.

**Prioridade:** P3 (backlog editorial). Decisão arquitetural,
sem bloqueio.

**Problema:** cada handler CLI precisa agora lembrar de preservar o
exit code produzido por `FormatError`/`CliError`. Sem uma ADR que
formalize o contrato, novos endpoints podem reintroduzir o bug.

**Pendências atuais:**

- [ ] Redigir proposta de ADR 0019 no formato canônico do projeto
      (Status, Date, Deciders, Context, Decision, Alternatives
      Considered, Consequences). Estrutura conforme
      `positronic/docs/decisions/0018-skill-management.md`.
- [ ] Documentar o contrato: "toda chamada que produza um erro via
      `FormatError` deve preservar `process.exitCode` em vez de
      sobrescrever para `1`".
- [ ] Validar a proposta com o histórico do bug (commit do saneamento
      2026-09-22 + antes/depois do catch em `index.ts`).
- [ ] Indexar ADR 0019 em `positronic/AGENTS.md` (se aprovada).
- [ ] Considerar smoke test automatizado em
      `packages/opencode/test/cli/exit-code-preservation.test.ts`
      que valide que `forbidden-global-action` → `exit 4`,
      `invalid-input` → `exit 2`, etc.

**Critério de aceite:**

- ADR 0019 criada em `positronic/docs/decisions/0019-process-exitcode-preservation.md`.
- ADR referenciada no AGENTS.md (se aprovada).
- Teste automatizado cobrindo pelo menos 3 exit codes específicos
  (`forbidden-global-action`, `invalid-input`, `not-found`).

**O que precisamos para fechar:**

1. Investigar `FormatError` em `packages/opencode/src/cli/format-error.ts`
   (ou equivalente) para entender o contrato atual.
2. Investigar o catch global em `packages/opencode/src/index.ts`
   linhas que hoje preservam o exit code (a correção do saneamento).
3. Redigir ADR 0019.
4. (Opcional) adicionar teste automatizado.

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
      6. Disparar A em sessão `global` com `--project-path
         /tmp/foo` (escopo de projeto, não da sessão) →
         confirmar `succeeded` (teste 214 do HTTP já valida
         isolado).
      7. Abrir TUI `/schedule-workshop` na mesma fixture:
         navegar, `a` em schedule A → confirmar painel de
         grants read-only com texto "stored grants" + aviso
         de fingerprint; `Esc` fecha.
      8. `Shift+R` em schedule B → se houver run `uncertain`,
         exigir digitação `retry-possible-duplicate`.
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
   como `bun run scripts:schedule-smoke`).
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

**Origem (consolidação multi-bloco do mesmo plano):**
- [JOURNAL_STAGE_II_DETAILED_PLAN](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) — §10 atualizações de execução que listam os 4 itens genuínos remanescentes: Bloco E parcial (§10.E), Bloco C/D parcial (§10.C), Bloco F/G parcial (§10.F/G), Bloco H parcial (§10.H).

**Consolidação:** os 4 itens do §10 do plano Stage II foram
agrupados em **um único item R11** porque compartilham a fixture
revisada (`journal-bridge-g2` + `JournalOutbox` + `Inventory` +
`Reconciliation`) e o mesmo ensaio ponta a ponta exercita todos os
caminhos de uma vez. Os 64 testes do package `positronic-journal`
+ 24 do HTTP + 58 da TUI cobrem mecanicamente cada comportamento;
o smoke de R11 confirma a composição mecânica.

**Prioridade:** P2 (técnico-mecânico; bloqueia o aceite integrado
de G2 em fixture). Sem código novo além de pequenas extensões
localizadas em `service.ts:97` para o novo contrato `restore`.

**Estado da implementação (auditoria 2026-10-17):**

- ✅ `JournalAccess` chama `MemoryAccess.journalCommit` após ACL da nota (`Stage II §10.A`).
- ✅ `JournalOutbox` persiste intents, leases, tentativas, retry, dead-letter, supressão e publicação; `pending | sent | dead` implementados em `outbox.ts` (`outbox.test.ts` 9/9 verde).
- ✅ Archive oculta imediatamente revisões publicadas, tenta retrair evidências próprias, preserva supressão na barreira de rebuild (`Stage II §10.E` parcial).
- ✅ Inventário aceita markers de `MarkdownJournalStore`, rejeita symlinks/UTF-8 inválido, escreve backup gzip+SHA-256 sem sobrescrever; `replayFromInventory` pula notas idênticas e falha em drift (somente dry-run).
- ✅ Teste fixture compõe inventário → backup → conversão staged → verificação → replay idempotente (Stage II §10.H parcial).
- ❌ Restore com **nova `evidenceID`** no `Journal.Service` (Bloco E.2 + §10.E — "contrato de restore ainda não existe no serviço J-6"). `service.ts:97` tem `readonly restore: BundleJournalStore["restore"]`, mas a evidência atual reativa evidência antiga em vez de criar nova.
- ❌ Recovery de retract em falha após archive (Bloco E.1 cenário 3 — "revogação entre `enqueue` e `replay` cancela o item, não duplica").
- ❌ `Reconciliation.apply` rodando fora de dry-run contra fixture revisada com ACL/identidade persistida (Bloco G).
- ❌ Pipeline integrado Exercício H.1 (Inventário → backup → convertido → reconciliação dry-run → replay → bridge → `Memory` final) em SQLite, em ordem 3→1→5→2→4 com mesmo `evidenceID` final.

**Pendências atuais:**

- [ ] Implementar `restore` que cria **nova `evidenceID`** em `Journal.Service` (não reativa evidência antiga, mesmo após retract); ajustar `service.ts:97` para propagar o fingerprint renovado; atualizar `restore-recovery.test.ts` para validar a nova evidência distinta.
- [ ] Adicionar teste "retract interrompido após archive → recovery empilha em pending sem duplicar" em `restore-recovery.test.ts` (Bloco E.1 cenário 3 — atual suíte 5/5 não cobre esse caso).
- [ ] Marcar `Reconciliation.apply` como não-dry-run no endpoint `POST /positronic/journal/:key/reconcile` (existente no plano §G.5 mas só exercitado em dry-run) com capability `journal.reconcile` e ACL/identidade persistidas.
- [ ] Executar pipeline integrado em fixture SQLite: 5 entries em ordem 1→5, `commit` em ordem 3→1→5→2→4, confirmar mesmo `evidenceID` final por entrada e audit registrado.
- [ ] Documentar smoke em `positronic/docs/reports/POSITRONIC_STAGE_II_RECONCILE_2026-MM-DD.md` com data, commit hash e transcrição do `Memory.final` e do audit.

**Critério de aceite:**

- `restore-recovery.test.ts` ≥ 6/6 (acrescentando caso de nova
  `evidenceID`) verde.
- `reconciliation-apply.test.ts` ≥ 5/5 (acrescentando caso não-dry-run)
  verde.
- Endpoint `POST /positronic/journal/:key/reconcile` exercitado em
  ambos os modos (`dryRun=true` e `dryRun=false`) sem regressão.
- Relatório em `reports/` com data, commit hash, 5 entries iniciais
  + 1 commit final por entrada (mesmo `evidenceID`).
- Marcar [x] `Stage II §9 e §10 tarefas restantes` com referência ao
  relatório.
- `bun run docs:capabilities:check` continua verde (acabei de rodar
  e está verde).

**O que precisamos para fechar:**

1. Patch pontual em `service.ts:97` para `restore` que cria nova
   `evidenceID` (delegate para `BundleJournalStore.restore` com flag
   `newEvidence: true`); revisar fingerprint da revisão.
2. Mais 1-2 cenários em `restore-recovery.test.ts` e
   `reconciliation-apply.test.ts` (custo: ~50 linhas de teste).
3. Ajustar endpoint `Reconciliation.apply` para aceitar `dryRun: false`
   quando capability `journal.reconcile` e ACL autorizarem.
4. Driver de smoke reutilizável em
   `packages/opencode/scripts/journal-stage-ii.ts` que orquestra
   pipeline + ordem 3→1→5→2→4 + relatório.

**Recomendação:** P2 genuíno, pode vincular ao gate G2 do plano
principal (R13) ou ser executado independentemente quando
disponibilidade de fixture/operador permitir. Estimativa: ~4-6h
para patch + testes + driver + relatório. Acima disso já é smoke
em produção.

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

1. Provider LLM real (configurável em `~/.config/opencode/`).
2. Projeto temporário com fixture sintética (sem dependência de HOME real).
3. Driver de avaliação em `packages/opencode/scripts/memory-navigator-smoke.ts` (reutilizável como `bun run scripts:memory-navigator-smoke`).
4. Relatório em `reports/` com data, commit hash, provider/modelo.

**Recomendação:** P3 genuíno, executar quando houver demanda real
de uso da skill ou como parte do gate operacional do F4. Estimativa:
~1-2h para setup + driver + 8 cenários + relatório. Acima disso já
é smoke em produção.

---

### R13. Decisões humanas + autorização operacional dos gates do plano Journal principal

**Origem:**
- [CAPABILITY_JOURNAL_PLAN](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — pendentes explícitos do §11 (v30/v31) e §9 (DoD).

**Consolidação:** 4 sub-itens genuínos do plano Journal principal,
nenhum deles código novo, todos bloqueados por decisão humana ou
autorização operacional do operador. Cada sub-item tem seu ADR ou
relatório correspondente.

**Prioridade:** P2 (gate humano; nenhum dos 4 sub-itens bloqueia
nenhuma entrega técnica — apenas o rollout para HOME real).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ J-1..J-21 entregues conforme registros 8.1.1..8.1.14; cobertura em 263 testes verdes (146 do `@positronic/journal` + 45 do host + 70 da TUI + 2 do processo de integração); 1.488 expectativas, 37 snapshots.
- ✅ ADR 0023 (OKF foundation) + ADR 0024 (Journal memory source) + ADR 0025 (Dream dispatch) + ADR 0026 (maintenance policy) + ADR 0027 (cadence/disk) + ADR 0028 (operational contract) registradas e vigentes.
- ✅ Validação G5 em HOME isolado (renderer OpenTUI + servidor HttpApi TCP autenticado por tokens de fixture).
- ❌ 4 sub-itens explicitamente fora do escopo automatizado:

  **R13.1 — G2 (gate operacional em HOME real):** autorização
  do operador para executar contra HOME real isolado (fixture).
  Bloco A/C/D/E parciais (§10 da Stage II) protegidos por gate
  G2 desde v10.

  **R13.2 — J-15.6 (purge administrativo):** ADR 0029 nova com
  política explícita de dependências/backups/tombstones + idade
  mínima; ADR 0026 proíbe execução automática até a decisão.

  **R13.3 — Revisão humana das 117 entradas:** humano lê
  `/tmp/positronic-journal-inventory-review-20261014.json`,
  marca quais são convertíveis; sem isso, `Reconciliation.apply`
  (R11) não tem entradas aprovadas para mover.

  **R13.4 — Políticas finais de retenção + quota conjunta
  Memory:** ADR-nova ou revisão da 0026 com: (a) quota Memory
  conjunta coordenada entre writers, (b) política de retenção
  por classe, (c) revisão de tombstone (sem TTL cego), (d)
  precedência sobre quota global.

**Pendências atuais:**

- [ ] R13.1: autorização expressa do operador para executar contra HOME real isolado; relatório de execução.
- [ ] R13.2: redigir ADR 0029 (`purge administrativo`) com idade mínima, dependências, backups, tombstones; revisar ADR 0026.
- [ ] R13.3: humano lê o relatório sanitizado de 117 entradas e marca entrada-aprovada; entregue como `YAML` ou `JSON` em `reports/POSITRONIC_INVENTORY_HUMAN_REVIEW_2026-MM-DD.md`.
- [ ] R13.4: ratificar ADR (sugere `0029-bis` ou revisão da 0026) com quota conjunta + retenção por classe.
- [ ] Marcar [x] §9 DoD caixas restantes + §11 v32 do plano principal com referência aos ADRs.

**Critério de aceite:**

- 4 sub-itens resolvidos (cada um com seu artefato: autorização
  registrada, ADR redigida, YAML de revisão, ADR de política).
- Plano Journal principal §11 incrementado para v32 com referência
  cruzada a todos os artefatos.
- §9 DoD ≥ 9/10 (somente TUI [x] hoje); pelo menos 4 novas [x]
  após R13.
- `bun run docs:capabilities:check` continua verde.

**O que precisamos para fechar:**

1. Cada sub-item tem fluxo próprio já documentado no plano principal.
2. R13.1 e R13.3 requerem operador humano; R13.2 e R13.4 são
   puramente textuais (ADRs).
3. Sem código novo a entregar.

**Recomendação:** P2 genuíno, executar quando o operador quiser
avançar G2 para produção ou quando revisão editorial planejar
ADR 0029. R13.1+R13.3 podem ser feitos em uma sessão; R13.2 e
R13.4 são redigíveis independentemente. Estimativa: ~4-8h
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
- ❌ Regressão completa da TUI (`bun run test` em todos os pacotes TUI e opencode com tratamento do único `schedule-workshop.test.tsx` falhando preexistente).
- ❌ Verificações globais typecheck/capabilities/diff (`positronic/scripts/positronic-typecheck.sh`, `git diff --check` superprojeto + submódulo).
- ❌ Cobertura adversarial completa §6.2 (combinações cold+unprotected → Active → no-change, etc.).
- ❌ Cobertura visual completa §6.3 (8 registros, operações simultâneas, lista filtrada troca seleção).

**Pendências atuais:**

- [ ] Smoke em HOME temporário com servidor autenticado e renderer OpenTUI; 5 destinos × 6 condições da §6.2 (active/cold + protected/unprotected + archived/live).
- [ ] Regressão completa da TUI: `bun run test` em `packages/tui` + `packages/opencode` com nota explícita do único `schedule-workshop.test.tsx` falhando preexistente.
- [ ] Verificações globais: `./positronic/scripts/positronic-typecheck.sh`, `git diff --check` em superprojeto + submódulo. `bun run docs:capabilities:check` já está verde (rodei na auditoria).
- [ ] Cobertura adversarial §6.2: 6×5 = 30 combinações + 5 cenários de reviews (ausentes, pending bloqueadora, pending não bloqueadora, acknowledged, resolved) + lifecycle diferente sob proteção.
- [ ] Cobertura visual §6.3: limite de 8 registros, operações simultâneas em notas diferentes, descarte de handles incertos, lista filtrada troca seleção.
- [ ] Documentar smoke em `positronic/docs/reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-MM-DD.md` com data, commit hash, 25 snapshots e transcrição do audit.
- [ ] Marcar [x] D.6 + DoD caixas restantes no plano original.

**Critério de aceite:**

- Relatório em `reports/` com data, commit hash, 5 destinos ×
  6 condições executadas, 25 snapshots adicionais, audit
  inspecionado.
- §6.2 ≥ 30 combinações cobertas + 5 cenários de reviews.
- §6.3 ≥ 12 cenários listados cobertos.
- Regressão completa TUI sem regressões novas; única falha
  preexistente de `schedule-workshop.test.tsx` registrada
  separadamente.
- `./positronic/scripts/positronic-typecheck.sh` 13/13 verde.
- `git diff --check` superprojeto + submódulo sem diffs.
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

### R15. Smoke pós-instalador F3 do agente global em HOME real

**Origem:**
- [CAPABILITY_GLOBAL_AGENT_HOME_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) — §"Compatibilidade" declara: *"O instalador F3 ainda nao existe: seu smoke test fica como aceite pendente."*

**Prioridade:** P3 (operacional; bloqueia o rollout para produção
do instalador F3 mas não a implementação subjacente — toda a
infraestrutura runtime, identity, AGENTS, journals, capability
document e templates já está 100% entregue e testada).

**Estado da implementação (auditoria 2026-10-17):**

- ✅ `GlobalAgent.Service` (`@positronic/global-agent/src/service.ts:14-217`) implementa `context()`, `identity()`, `writeSoul`, `readHarnessDocument` e `writeHarnessDocument` com capacidade de identity leitura + edição trust-bound (CAS, SHA-256, symlink-safe, surlrogate-safe). TSDoc anota `@capability experimental.positronic.agent.identity.read`.
- ✅ Capability document [`agent.md`](../capabilities/agent.md) gerada e indexada em [`capabilities/README.md`](../capabilities/README.md:109). `bun run docs:capabilities:check` passa verde.
- ✅ Templates deployados em `positronic/share/templates/identity/`: `AGENTS.md` (120 linhas, 6.5KB), `SOUL.md` (3.9KB), `USER.md` (3.1KB). Versões em `share/templates/global-skills/` (12 skills).
- ✅ `positronic/scripts/positronic-dev.sh:5,10,26-29,39,59-79` exporta `POSITRONIC_HOME`, isola runtime em `runtime/{data,config,state,cache,tmp}`, semeia skills globais via `seed_global_skills` (instalação com `install -m 600`, sem overwrite).
- ✅ HOME real existe desde 2026-09-23: `~/.positronic/AGENTS.md` (5.7KB), `~/.positronic/identity/SOUL.md` (3.9KB), `~/.positronic/identity/USER.md` (3.8KB), `~/.positronic/policy.json` (80B), `~/.positronic/state.json` (94B), `~/.positronic/memory.sqlite` (57KB) — todos 0600.
- ✅ Consumido em 3 lugares: `system.ts:85` (prompt legado), `system-context/positronic.ts:20` (System Context V2), `positronic.ts:347` (handler HTTP).
- ✅ READMEs atualizados (`positronic/docs/MEMORY_DREAM.md`, `JOURNAL_MAINTENANCE.md`, `ARCHITECTURE.md` lista 0001-0017), ADR 0017 vigente.
- ✅ Testes: **42 pass / 234 expect / 0 fail** em `bun test` no package `positronic-global-agent` (`service.test.ts` + `harness.test.ts`).
- ❌ Smoke pós-instalador F3 (item genuíno): exige **HOME de usuário alvo** (não HOME temporário isolado), versão **instalada** do launcher (não dev script), e TUI real para confirmar `~/.positronic/` final com os 12 templates de skill + AGENTS/SOUL/USER + policy.json.

**Pendências atuais:**

- [ ] Entrega do instalador F3 (`[POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)`) — **pré-requisito externo**.
- [ ] Driver de smoke reutilizável em `packages/opencode/scripts/global-agent-home-post-install.ts` (executável como `bun run scripts:global-agent-home-post-install`) que: (a) invoca o instalador F3; (b) abre uma TUI real em HOME do usuário alvo (configurável); (c) executa um comando mínimo que dispare `globalAgent.context()`; (d) captura `~/.positronic/` final via `tree` ou similar; (e) compara estrutura esperada vs. atual; (f) executa uma chamada de identidade via HTTP para confirmar contratos.
- [ ] Pontos de aceite do smoke pós-instalador:
  1. `~/.positronic/AGENTS.md` presente e corresponde ao template vigente.
  2. `~/.positronic/identity/SOUL.md` + `USER.md` presentes, vazios ou com fixtures.
  3. `~/.positronic/policy.json` instalado com `noclobber` (sem sobrescrever policy do operador).
  4. 12 templates em `~/.positronic/global-skills/` (`install -m 600`, chmod 700 nos diretórios).
  5. `~/.positronic/runtime/{data,config,state,cache,tmp}/` criados e isolados.
  6. TUI abre, prompt legado recebe `<positronic_global_agent>...</positronic_global_agent>` injetado em cada turno.
  7. System Context V2 também recebe a injeção (verificar via endpoint de debug).
  8. Mudar SOUL via HTTP requer `LocalOperator` (rejeitar 401 sem privilégio).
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

## Definition of Done

- [ ] R1 implementado com testes e ADR 0007 §6 atualizada.
- [ ] R2 implementado com CLI + (opcional) slash + testes.
- [ ] R3 implementado (endpoint HTTP `cloneProject`).
- [ ] R4 implementado (endpoint HTTP `cloneProjectAnalyze`).
- [ ] R5 implementado (handlers).
- [ ] R6 implementado (smoke tests HTTP).
- [ ] R7 marcado como concluído no histórico do plano de origem após
      smoke pós-instalador do F3.
- [ ] R8 (ADR 0019) redigida, referenciada no AGENTS.md e (se
      aprovada) com teste de exit codes.
- [ ] R9 (smoke E2E MCP 4 servidores) registrado em `TEST-GUIDE.md`
      com data, commit hash e IDs de imagem; `tools/list` validado
      para os 4; reconexão em sessão ativa comprovada para pelo
      menos Khan Calendar e Notes.
- [ ] R10 (smoke operacional ponta-a-ponta dos 3 planos de schedule)
      registrado em `positronic/docs/reports/` com data, commit hash
      e transcrição redigida do `audit.jsonl`; últimas checkboxes
      `[ ]` dos 3 planos de schedule arquivados marcadas como `[x]`
      com referência ao relatório.
- [ ] R11 (smoke técnico-mecânico da pipeline Stage II) registrado
      em `positronic/docs/reports/POSITRONIC_STAGE_II_RECONCILE_2026-MM-DD.md`
      com data, commit hash e transcrição de `Memory.final` +
      audit; §9 DoD e §10 do plano Stage II marcados `[x]`.
- [ ] R12 (avaliação supervisionada da skill `memory-navigation-workflow`)
      registrado em `positronic/docs/reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_2026-MM-DD.md`
      com data, commit hash, provider/modelo identificados e
      transcripts sanitizados dos 8 cenários; SW3.1 e DoD §8 do
      plano de navegação marcados `[x]`.
- [ ] R13 (4 sub-itens: G2 + ADR 0029 purge + revisão humana 117 +
      política retenção/quota conjunta) — cada sub-item com seu
      artefato (autorização/ADR/YAML) e §11 v32 + §9 DoD do plano
      Journal principal marcados `[x]`.
- [ ] R14 (aceite completo do Navigator category-move) registrado em
      `positronic/docs/reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-MM-DD.md`
      com data, commit hash, 5 destinos × 6 condições executadas,
      25 snapshots adicionais e transcrição do audit; D.6 + DoD §7
      do plano category-move marcados `[x]`.
- [ ] R15 (smoke pós-instalador F3 do agente global) registrado em
      `positronic/docs/reports/POSITRONIC_GLOBAL_AGENT_HOME_SMOKE_2026-MM-DD.md`
      com data, commit hash do instalador F3 e 10 pontos de aceite
      confirmados (§"Compatibilidade" do plano original marcado
      `[x]`).
- [ ] `./positronic/scripts/positronic-typecheck.sh` passa.
- [ ] `bun run docs:capabilities:check` passa sem drift.
- [ ] Cap doc regenerada com os novos capabilities
      (`experimental.positronic.project.list.orphans` quando R2
      implementar, sem novas tags para R3/R4 porque já existem;
      `journal.reconcile` quando R11 implementar).
- [ ] Smoke manual do cenário end-to-end concluído e registrado
      como comentário neste plan (com data e commit hash).

> Itens R1-R15 continuam `[ ]` aguardando owner + data alvo. Promover
> para `[x]` somente após commit de entrega específico.
> Última auditoria: 2026-10-17.

## Priorização sugerida

| Item | Esforço | Risco | Bloco | Recomendação |
|---|---|---|---|---|
| R3-R6 (parity HTTP clone) | ~3h | baixo | clients remotos | **Próximo PR** |
| R2 (`orphans()`) | ~1h | baixo | nenhum | Em paralelo |
| R1 (reconciliação upstream) | ~1-2 dias | médio | depende de upstream | Backlog F1.x |
| R7 (smoke F3) | ~30min | baixo | installer F3 | Aguardar F3 |
| R8 (ADR 0019) | ~2-4h | baixo | nenhum | Backlog editorial |
| R9 (smoke E2E MCP 4) | ~4-8h + docker daemon | médio | credenciais + sessão | Backlog F5.5 / demanda real |
| R10 (smoke operacional schedule) | ~1h (acima do qual já está em produção) | baixo | operador + TUI + provider | Backlog operacional; gate do F3 ou demanda real |
| R11 (smoke Stage II reconcile) | ~4-6h (com patch em `service.ts:97`) | baixo | fixture revisada + provider | P2 genuíno; pode vincular a R13.1 |
| R12 (avaliação supervisionada skill navigation) | ~1-2h | baixo | LLM real + projeto temp | P3 operacional; gate F4 |
| R13 (4 gates Journal: G2 + ADR 0029 + 117 entradas + quota) | ~4-8h distribuídos (não técnico) | baixo | operador humano + revisor | P2 humano; gating do HOME real |
| R14 (aceite Navigator category-move) | ~4-6h (driver + testes adicionais) | baixo | HOME temp + renderer | P3 operacional; gate F3 ou demanda |
| R15 (smoke pós-instalador F3 global-agent) | ~1-2h (acima do qual já em produção) | baixo | instalador F3 + HOME real | P3 backlog; bloqueador DoD F3 |

## Rollback / plano B

- R3-R6 (HTTP clone): revert do PR. Não há impacto em runtime
  porque o CLI continua funcional independente do HTTP.
- R2 (`orphans()`): idem — método aditivo, sem breaking change.
- R1 (reconciliação): fallback para o estado atual (registry lê
  `state.json` no boot, ignora sessão V2). Rollback = não chamar o
  hook de sessão.
- R8 (ADR 0019): nenhuma mudança de código; rollback trivial.
- R9 (smoke E2E MCP): rollback trivial; smoke não introduz
  código novo, apenas exercita fluxos existentes. Se algum smoke
  revelar regressão, a regressão já existia e o smoke atuou como
  detector.
- R10 (smoke operacional schedule): rollback trivial; smoke é
  puramente operacional/UX (fixture + driver + relatório). Se
  revelar regressão, o código subjacente (54 testes automatizados)
  deveria ter pego; smoke atua como detector de gaps de UX não
  cobertos por teste de render.
- R11 (smoke Stage II): rollback trivial; patch em `service.ts:97`
  é localizado e tem cobertura ampliada em `restore-recovery.test.ts`.
  Se falhar, revert a 1-2 arquivos alterados. Driver + relatório
  ficam para iteração seguinte.
- R12 (smoke agente-evaluation): sem código a reverter; relatório
  é leitura. Se houver regressão no uso real, o relatório aponta
  para o scenario# que falhou; `bun run test` continua verde.
- R13 (gates humanos): sem código a reverter. R13.1 (G2) é
  autorização operacional — revogável a qualquer momento. R13.2
  (ADR 0029) é texto. R13.3 (revisão humana) é arquivo YAML/JSON.
  R13.4 (política retenção/quota) é ADR.
- R14 (smoke Navigator category-move): rollback trivial; driver +
  relatório são leitura; novos cenários de teste em `transitions.test.ts`
  e arquivos TUI focados são cobertura complementar, não código
  de produto.
- R15 (smoke pós-instalador F3): rollback trivial; smoke é leitura
  do HOME real pós-instalação, sem código novo. Se revelar regressão,
  ela está no instalador F3 (pré-requisito) e não neste agregado.
  `POSITRONIC_HOME=$HOME/.local/share/positronic` reverte para o
  estado antigo (já documentado no plano original §"Compatibilidade").

## Status atual e histórico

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
  (F4 concluído, único gap genuíno: ADR 0019 — `process.exitCode`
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
  entregue e validada em `bun run docs:capabilities:check` + 42
  testes verdes do package `positronic-global-agent`.

## Referências cruzadas

- [PROJECTS_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) — plano guarda-chuva original (itens 1 e 2 concluídos; itens 3 e 4 delegados aqui).
- [PROJECTS_DELETE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) — 100% implementado.
- [PROJECTS_CLONE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) — ~85% implementado; gaps HTTP e de tooling delegados aqui.
- [PROJECTS_DEFAULT_PATH_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) — runtime concluído; smoke F3 delegado aqui.
- [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN (arquivado)](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) — 100% implementado, sem delegação.
- [SKILLS_REFACTOR_EXECUTION_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — F4 concluído; ADR 0019 delegado aqui.
- [MCP_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — v2 concluída (managed/HTTP/TUI); aceite operacional delegado aqui.
- [MCP_SCOPE_TRANSITION_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) — implementação concluída (`refreshKey` mechanism); `tools/list` 3 servidores + reconexão delegados aqui.
- [POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION (arquivado)](./closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md) — baseline histórica do smoke oficial dos 4 servidores (registry OCI local); base para restaurar `tests/smoke_stdio.py` (R9).
- [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md) — dependência do item R7.
- [ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN (arquivado)](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) — implementação 100% entregue; smoke externo delegado aqui (R10).
- [SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) — TUI sem `n` + `grants-view`; smoke UX delegado aqui (R10).
- [SCHEDULE_PREAPPROVAL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) — 5 épicos entregues; smoke holístico delegado aqui (R10).
- [JOURNAL_STAGE_II_DETAILED_PLAN (arquivado)](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) — Bridge/outbox/inventário sob G2; restore nova `evidenceID` + recovery retract + Reconciliation.apply + pipeline integrado delegados aqui (R11).
- [JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN (arquivado)](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) — issue 0013 totalmente implementada (P1-P6 [x]); 0 itens genuínos em aberto; análogo a ISSUE_0011 arquivado sem item R.
- [MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) — SW0-SW2/SW4 entregues; SW3.1 avaliação supervisionada delegada aqui (R12).
- [CAPABILITY_JOURNAL_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — J-1..J-21 entregues; 4 gates humanos delegados aqui (R13).
- [JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) — planejador puro + menu `m`/`MOVE`; D.6 + regressão + verificações + cobertura integral delegados aqui (R14).
- [GLOBAL_AGENT_HOME_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) — runtime + identity + harness + templates + HOME real + cap doc entregues; smoke pós-instalador F3 delegado aqui (R15).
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
- [capabilities/agent.md](../capabilities/agent.md) — capability document regenerável (`experimental.positronic.agent.identity.{read,edit}.harness.{read,write}`).
- [capabilities/skills.md](../capabilities/skills.md) — visão geral manual (F4).