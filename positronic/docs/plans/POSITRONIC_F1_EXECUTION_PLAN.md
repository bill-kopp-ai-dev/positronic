# Plano F1 — Projects + Journal + Goals + Schedules + Permissive Mode

- **Status:** concluído — F1.1--F1.8 entregues; F2 liberada
- **Date:** 2026-09-19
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
positronic schedule add poll --cron "*/5 * * * *" --trigger notify_only --prompt "ping"

# Servidor V2 com rotas Positronic:
POSITRONIC_HOME=~/.positronic POSITRONIC_PROJECTS=~/Projects \
  positronic serve --port 4096
curl http://127.0.0.1:4096/experimental/positronic/projects
```

O binário continua sendo `opencode` (fork de `anomalyco/opencode`); o alias é conveniência. Não há plano para um binário `<positronic>` separado. Após F2.7 a TUI completa fica acessível via `positronic` (sem subcomando) com painéis `/projects`, `/journal`, `/goal`, `/schedule`, `/mcp`, `/workshop`, `/memory`, `/agent`.

## Goal

Entregar o **fluxo vertical mínimo** do OS agent: o agente central conhece múltiplos projetos, cada projeto tem Journal, Goal ativo, schedules, e permission policy per-project.

## Filosofia

- **Persistência first-class** — todo estado que sobrevive entre sessões vai para SQLite (global + per-project), não em memória
- **Permissive-by-default** — operator já decidiu confiar no agente (ADR 0006); friction mínima
- **Slugs first** — slash commands (`/project`, `/goal`, `/schedule-workshop`, `/journal`) precedem UI panels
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

**Estado:** service, persistência de projeto ativo, CLI e actions HTTP/V2 implementados. Route TUI permanece pendente.

- Service: `Project.Service` (Effect Context)
- Scan `$POSITRONIC_PROJECTS/Projects/`
- InstanceState keyed por projectPath
- Persistência de projeto ativo em `$POSITRONIC_HOME/state.json` (ADR 0007) — sobrevive entre processos
- `restore()` recarrega o projeto ativo do disco
- Capabilities: `experimental.positronic.project.list`, `project.info`, `project.open`, `project.close`, `project.create`, `project.coordinate`
- Slash: `/projects`, `/project <name>`, `/project-close`
- HTTP V2: `GET /experimental/positronic/projects`, `GET /experimental/positronic/projects/:keyOrName`

### F1.2 — Journal (`@positronic/journal`)

**Estado:** store Markdown, índice SQLite, service, CLI e action V2 implementados. Route TUI permanece pendente.

- `Journal.Service` com `append/read/list/header/markdown`
- Path: `$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md` (positronic-dev ADR 0010)
- Index em `.positronic/state.sqlite` (positronic-dev ADR 0015)
- Capabilities: `experimental.positronic.project.journal.read`, `project.journal.append`, `project.journal.header`, `project.journal.markdown`, `project.journal.list`
- Slash: `/journal` (lê mais recente), `/journal-add <texto>` (append)
- HTTP V2: `GET /experimental/positronic/journal/:keyOrName`

### F1.3 — Goals (`@positronic/goal`)

**Estado:** store por sessão, lifecycle, evidence gating, limites, CLI, action V2 e auto-injeção no system context V2 implementados.

- `Goal.Service` com lifecycle `active|paused|blocked|budget_limited|complete`
- Slash `/goal <objective>`, `/goal status`, `/goal pause`, `/goal resume`, `/goal clear`
- Auto-injection do goal ativo no system context V2 (`session/system.ts:61`, `session/prompt.ts:1262`)
- Capabilities: `experimental.positronic.goal.*` (operator-only create/edit/pause/resume/clear; agent-only complete/block)
- Persistência: per-session shards + atomic writes (patterns de `william-ricchiuti/OpenCode-goal-plugin`)
- Evidence-gated completion (`[goal:complete]` requer `[goal:evidence]`)
- Safety limits: max turns, duration, tokens, no-progress
- HTTP V2: `GET /experimental/positronic/goal/:sessionID`

### F1.4 — Schedules (`@positronic/schedule`)

**Estado:** store, cron/interval/once, histórico, CLI, action V2 e dispatcher standalone implementados. A integração no processo `opencode serve` (chamar `dispatcher.tick` em loop) permanece pendente.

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
- Slash globais: `/projects`, `/journal`, `/goal`, `/schedule-workshop`, `/agent`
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

**Estado:** integração parcial — V2 permission, goal/global-agent system context e HTTP routes implementados; dispatcher de schedules e TUI routes exigem wiring adicional no servidor. Cobertura E2E via unit tests em `opencode/test/f1-v2-integration.test.ts`.

- ✅ `@positronic/policy-hierarchy` consultado pelo `PermissionV2` em `opencode/src/permission/index.ts:76`
- ✅ `@positronic/global-agent.context()` e `Goal.context(sessionID)` injetados em `opencode/src/session/system.ts:153`/`149`, consumidos por `session/prompt.ts:1261`/`1262`
- ✅ HTTP routes `/experimental/positronic/*` (projects list/info, journal, goal, schedule list, policy authorize, global context) em `opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
- ✅ Schedule dispatcher standalone em `@positronic/schedule/dispatcher.ts` com `tick()` e `runOne()`, integrado com `Policy.classifyTrigger` antes de finalizar cada run
- ✅ Tests E2E em `opencode/test/f1-v2-integration.test.ts` (5 tests): deny + trust:full + audit, goal.context, global-agent.context, journal round-trip, schedule dispatcher tick → succeeded
- ⚠️ Pendente: dispatcher tick loop no processo `opencode serve` (F2/F3 pode wire-up em `src/background/job`)
- ⚠️ Pendente: TUI routes `/projects`, `/journal`, `/goal`, `/schedule-workshop`, `/agent` (estão em F2.7 do plano F2)

## Definition of Done (F1)

- [x] 6 packages `@positronic/*` funcionando: projects, journal, goal, schedule, policy-hierarchy, global-agent (skeleton)
- [ ] TUI routes operacionais: `/projects`, `/journal`, `/goal`, `/schedule-workshop`, `/agent` (pendente — F2.7)
- [x] `opencode serve` com rotas `/experimental/positronic/*` operacionais
- [x] Policy hierarchy funciona no runtime V2 com pelo menos 1 project "trusted"
- [x] Audit log registra todas as capabilities executadas no runtime V2 (policy authorize via HTTP route e PermissionV2)
- [x] Pelo menos 1 schedule demo rodando — via dispatcher standalone test
- [x] Pelo menos 1 goal demo completado com evidence — via store tests existentes
- [x] `bun typecheck` e testes focados passam nos seis packages F1
- [x] `docs/capabilities/` populado para todas as capabilities F1
- [x] ADRs publicados para cada package novo (0007--0012)

## Riscos / Pendências

- **R-Alt-08** — `prevalentWare/opencode-goal-plugin` é OpenCode 2 beta; validar compat com V1 atual do fork
- **R-Alt-09** — `jdormit/opencode-tasks` usa bun:sqlite, não partilhado com SQLite do upstream (cria DB separado em `~/.config/`)
- **R-Alt-10** — Capability auto-injection de goal ativo pode aumentar muito o system prompt em goals longos; mitigação: truncamento
- **R-Alt-11** — Audit log cresce indefinidamente; avaliar rotation strategy em F3
- **R-Alt-15** — O V2 server graph não consome os serviços adicionados ao `AppLayer` legado. Mitigação: F1.8, bloqueadora de F2, com testes end-to-end do `opencode serve`.
