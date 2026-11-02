# Plano F1 — Projects + Journal + Goals + Schedules + Permissive Mode

- **Status:** implementação F1.1--F1.8 entregue; aceites originais e extensões posteriores discriminados abaixo
- **Date:** 2026-09-19
- **Revisão:** 2026-10-12 — [auditoria de desenvolvimento](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md)
- **Phase:** F1
- **Depends:** F0 completa

## Quick start

```bash
# Em ~/.bashrc ou ~/.zshrc:
alias positronic='opencode'

# Subcomandos Positronic:
positronic projects create demo --display-name "Demo"
positronic projects open demo
positronic journal append demo -b "first entry" --author operator
positronic goal create demo --session ses_001 --objective "Ship F1"
positronic schedule add poll --cron "*/5 * * * *" --trigger wake_session --session ses_001 --prompt "ping"

# Servidor V2 com rotas Positronic:
POSITRONIC_HOME="$HOME/.positronic" POSITRONIC_PROJECTS="$HOME" \
  positronic serve --port 4096
curl http://127.0.0.1:4096/experimental/positronic/projects
```

O binário de desenvolvimento continua sendo `opencode` (fork de
`anomalyco/opencode`); o alias é conveniência. `POSITRONIC_PROJECTS`
representa o **pai** de `Projects/`, portanto não deve apontar para
`$HOME/Projects`. A TUI atual registra `/projects-navigator`,
`/journal`, `/goal-workshop`, `/schedule-workshop`, `/heartbeat-monitor`,
`/mcp`, `/skill-workshop`, `/memory` e `/agent-harness`; confirme os aliases em
[`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
antes de automatizar comandos.

## Goal

Entregar o **fluxo vertical mínimo** do OS agent: o agente central conhece múltiplos projetos, cada projeto tem Journal, Goal ativo, schedules, e permission policy per-project.

## Filosofia

- **Persistência first-class** — todo estado que sobrevive entre sessões vai para SQLite (global + per-project), não em memória
- **Permissive-by-default** — operator já decidiu confiar no agente (ADR 0006); friction mínima
- **Slugs first** — slash commands (`/project`, `/goal`, `/schedule`, `/journal`) precedem UI panels
- **Auto-injection** — goal ativo vai no system context sem o agente precisar "lembrar"
- **Reuso de forks maduros** — embed do trabalho existente em vez de reinventar

## Cherry-pick map

| Pacote novo | Fork/plugin fonte | Fase |
|---|---|---|
| `@positronic/projects` | próprio (reusa `Project` types do upstream) | F1 |
| `@positronic/journal` | próprio (markdown append, reusa pattern positronic-dev ADR 0010) | F1 |
| `@positronic/goal` | embed de [`prevalentWare/opencode-goal-plugin`](https://github.com/prevalentWare/opencode-goal-plugin) (385⭐ MIT) — adapta evidence-gated completion, Plan-mode safety | F1 |
| `@positronic/schedule` | embed de [`jdormit/opencode-tasks`](https://github.com/jdormit/opencode-tasks) (6⭐ MIT) — markdown task files + bun:sqlite | F1 |
| `@positronic/policy-hierarchy` | próprio (estende `Permission` upstream) | F1 |
| `@positronic/global-agent` (skeleton) | inspiração [`ai-joe-git/GateClaw`](https://github.com/ai-joe-git/GateClaw) — SOUL.md + global metadata | F1 |

## Entregas F1

### F1.1 — Projects registry (`@positronic/projects`)

**Estado atual:** service, persistência de um projeto ativo, CLI, HTTP e
TUI Projects implementados. A persistência do **conjunto** de projetos
abertos e outros itens do [plano geral](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)
não devem ser inferidos da persistência de um projeto ativo.

- Service: `Project.Service` (Effect Context)
- Scan `$POSITRONIC_PROJECTS/Projects/`
- InstanceState keyed por projectPath
- Persistência de projeto ativo em `$POSITRONIC_HOME/state.json` (ADR 0007) — sobrevive entre processos
- `restore()` recarrega o projeto ativo do disco
- Capabilities: `experimental.positronic.project.list`, `project.info`, `project.open`, `project.close`, `project.create`, `project.coordinate`
- Slash: `/projects`, `/project <name>`, `/project-close`
- HTTP V2: `GET /experimental/positronic/projects`, `GET /experimental/positronic/projects/:keyOrName`

### F1.2 — Journal (`@positronic/journal`)

**Estado atual:** store Markdown, índice SQLite, service, CLI, HTTP e TUI
Journal implementados.

- `Journal.Service` com `append/read/list/header/markdown`
- Path: `$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md` (positronic-dev ADR 0010)
- Index em `.positronic/state.sqlite` (positronic-dev ADR 0015)
- Capabilities: `experimental.positronic.project.journal.read`, `project.journal.append`, `project.journal.header`, `project.journal.markdown`, `project.journal.list`
- Slash: `/journal` (lê mais recente), `/journal-add <texto>` (append)
- HTTP V2: `GET /experimental/positronic/journal/:keyOrName`

### F1.3 — Goals (`@positronic/goal`)

**Estado:** store por sessão, lifecycle, evidence gating, limites, CLI, action V2 e auto-injeção no system context V2 implementados.

- `Goal.Service` com lifecycle `active|paused|blocked|budget_limited|complete`
- Slash `/goal <objective>` para criação/edição conversacional;
  `/goal-workshop` gerencia o ciclo de vida na TUI
- Auto-injection do goal ativo no system context V2 (`session/system.ts:61`, `session/prompt.ts:1262`)
- Capabilities: `experimental.positronic.goal.*` (operator-only create/edit/pause/resume/clear; agent-only complete/block)
- Persistência: per-session shards + atomic writes (patterns de `william-ricchiuti/OpenCode-goal-plugin`)
- Conclusão com evidência estruturada via tool `goal_complete`; bloqueio via
  `goal_block` (os antigos marcadores textuais não são o contrato vigente)
- Safety limits: max turns, duration, tokens, no-progress
- HTTP V2: `GET /experimental/positronic/goal/:sessionID`

### F1.4 — Schedules (`@positronic/schedule`)

**Estado atual:** store, cron/interval/once, histórico, CLI, HTTP e
dispatcher integrados ao `opencode serve`. O loop em
[`schedule/runtime.ts`](../../../source/opencode/packages/opencode/src/schedule/runtime.ts)
é montado pelo servidor e implementa `wake_session`; `notify_only` e
`run_skill` são reconhecidos no schema, mas não têm adaptador de runtime e
resultam em `skipped`.

- `Schedule.Service` com `cron`, `interval`, `once`
- Markdown task files em `$POSITRONIC_HOME/schedules/*.md` (frontmatter)
- Bun:sqlite para task DB e run history
- Trigger kinds: `wake_session`, `run_skill`, `notify_only`
- Dispatcher (`Schedule.Dispatcher.makeDispatcher`) com `tick()` e `runOne()`; consulta `Policy.classifyTrigger` antes de finalizar o run
- Capabilities: `experimental.positronic.schedule.*` (operator-only; trigger passa por policy normal)
- Slash: `/schedule-add`, `/schedule-list`, `/schedule-pause`
- HTTP V2: `GET /experimental/positronic/schedule`

### F1.5 — Policy Hierarchy (`@positronic/policy-hierarchy`)

**Estado:** resolução, audit, dispatcher `PermissionV1` e integração no runtime V2 implementados.

- Estende `Permission` do upstream com scope chain
- Precedência: `deny > allow > ask > inherit`
- Per-project `policy.json` com `trust: "full" | "minimal" | "default"`
- 4 níveis: global < project < workspace < session
- Audit log append-only em `$POSITRONIC_HOME/logs/audit.jsonl`
- V2 permission dispatcher (`opencode/src/permission/index.ts:76`) chama `policy.authorize(...)` antes de qualquer ask
- HTTP V2: `POST /experimental/positronic/policy/authorize`

### F1.6 — Global Agent skeleton (`@positronic/global-agent`)

**Estado:** builder de contexto, leitura de identidade, limites de tamanho e integração no system context V2 implementados.

- Agent central com metadata compacto de todos os projetos
- SOUL.md + USER.md carregados em toda conversa
- Ativação de projeto injeta contexto completo
- Slash globais: `/projects`, `/journal`, `/goal`, `/schedule`, `/agent`
- V2 system prompt (`session/system.ts:153`, `session/prompt.ts:1261`) injeta `<positronic_global_agent>` em todo provider turn
- HTTP V2: `GET /experimental/positronic/context`

### F1.7 — Capability documentation (`docs/capabilities/`)

**Estado:** documentação gerada e atualizada. As tags TSDoc descrevem contratos de service; não registram tools ou rotas V2 por si só.

- Cria diretório `docs/capabilities/`
- Para cada capability registrada, gera/atualiza `<capability-name>.md`:
  - Descrição
  - Quem invoca (operator vs agent)
  - Schema de input/output
  - Exemplos
- Source: extraído automaticamente do código (JSDoc/TSDoc) + gerado por ADR

### F1.8 — V2 Runtime Integration (`opencode serve`)

**Estado atual:** V2 permission, goal/global-agent system context, HTTP,
loop de schedules no servidor e rotas TUI integrados. O teste histórico
`opencode/test/f1-v2-integration.test.ts` não substitui o smoke de
`wake_session` real.

- ✅ `@positronic/policy-hierarchy` consultado pelo `PermissionV2` em `opencode/src/permission/index.ts:76`
- ✅ `@positronic/global-agent.context()` e `Goal.context(sessionID)` injetados em `opencode/src/session/system.ts:153`/`149`, consumidos por `session/prompt.ts:1261`/`1262`
- ✅ HTTP routes `/experimental/positronic/*` (projects list/info, journal, goal, schedule list, policy authorize, global context) em `opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
- ✅ Schedule dispatcher standalone em `@positronic/schedule/dispatcher.ts` com `tick()` e `runOne()`, integrado com `Policy.classifyTrigger` antes de finalizar cada run
- ✅ Tests E2E em `opencode/test/f1-v2-integration.test.ts` (5 tests): deny + trust:full + audit, goal.context, global-agent.context, journal round-trip, schedule dispatcher tick → succeeded
- ✅ `scheduleRuntimeLayer` montado em
  `opencode/src/server/routes/instance/httpapi/server.ts` e disparo
  de `wake_session` em `opencode/src/schedule/runtime.ts`
- ✅ TUI Positronic integrada em `tui/src/feature-plugins/positronic/routes.tsx`;
  nomes e semânticas atuais diferem dos slugs inicialmente propostos
- ⚠️ Aceite operacional pendente: autorizações pré-aprovadas, `deny`,
  retry/histórico e sessão global com `projectPath` em processo real
  ([plano de preapproval](./POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md),
  [issue 0008](./POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md))

## Definition of Done (F1)

- [x] 6 packages `@positronic/*` funcionando: projects, journal, goal, schedule, policy-hierarchy, global-agent (skeleton)
- [x] Rotas TUI equivalentes operacionais via feature plugin Positronic;
      slugs atuais incluem `/goal-workshop` e `/schedule-workshop`
- [x] `opencode serve` com rotas `/experimental/positronic/*` operacionais
- [x] Policy hierarchy funciona no runtime V2 com pelo menos 1 project "trusted"
- [x] Policy autoriza permissões V2 e grava trilha de suas decisões;
      a cobertura de **todas** as capabilities executadas requer
      auditoria adicional e permanece no DoD F2
- [x] Dispatcher de schedule exercitado em teste standalone; o aceite
      operacional com `opencode serve` e grants continua pendente
- [x] Pelo menos 1 goal demo completado com evidence — via store tests existentes
- [x] `bun typecheck` e testes focados passam nos seis packages F1
- [x] `docs/capabilities/` populado para todas as capabilities F1
- [x] ADRs publicados para cada package novo (0007--0012)

## Extensões posteriores à F1

- [Projects create/clone/delete](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md):
  criação com cápsula, Git e bootstrap interativo; clone e delete também
  estão no código, embora seus planos específicos conservem status antigos.
- [Goal Workshop](./POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md):
  gestão por sessão e tools `goal_complete`/`goal_block`; contagem de uso
  conectada ao processador de sessões.
- [Schedule Workshop](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md),
  [preapproval](./POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) e
  [ADR 0020](../decisions/0020-schedule-run-authorization.md):
  novas superfícies e autorização limitada ao run, ainda aguardando
  smoke operacional nos cenários descritos acima.

## Riscos / Pendências

- **R-Alt-08** — `prevalentWare/opencode-goal-plugin` é OpenCode 2 beta; validar compat com V1 atual do fork
- **R-Alt-09** — `jdormit/opencode-tasks` usa bun:sqlite, não partilhado com SQLite do upstream (cria DB separado em `~/.config/`)
- **R-Alt-10** — Capability auto-injection de goal ativo pode aumentar muito o system prompt em goals longos; mitigação: truncamento
- **R-Alt-11** — Audit log cresce indefinidamente; avaliar rotation strategy em F3
- **R-Alt-15** — O V2 server graph não consome os serviços adicionados ao `AppLayer` legado. Mitigação: F1.8, bloqueadora de F2, com testes end-to-end do `opencode serve`.

> As descrições acima preservam o escopo F1 original; os caminhos de
> integração e os slugs atuais refletem entregas posteriores. Esta revisão
> não executou novamente testes ou smokes.
