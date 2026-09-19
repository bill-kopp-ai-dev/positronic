# Plano F1 — Projects + Journal + Goals + Schedules + Permissive Mode

- **Status:** em andamento — F1.1--F1.7 implementadas; F1.8 é bloqueadora antes de F2
- **Date:** 2026-09-18
- **Phase:** F1
- **Depends:** F0 completa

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

**Estado:** service e CLI implementados. Persistência de projeto ativo, route TUI e actions HTTP/V2 permanecem pendentes.

- Service: `Project.Service` (Effect Context)
- Scan `$POSITRONIC_PROJECTS/Projects/`
- InstanceState keyed por projectPath
- Capabilities: `experimental.positronic.project.list`, `project.info`, `project.open`, `project.close`, `project.create`, `project.coordinate`
- TUI route `/projects` — ProjectBrowser
- Slash: `/projects`, `/project <name>`, `/project-close`

### F1.2 — Journal (`@positronic/journal`)

**Estado:** store Markdown, índice SQLite, service e CLI implementados. Route TUI, slash funcional e action V2 permanecem pendentes.

- `Journal.Service` com `append/read/list`
- Path: `$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md` (positronic-dev ADR 0010)
- Index em `.positronic/state.sqlite` (positronic-dev ADR 0015)
- Capabilities: `experimental.positronic.project.journal.read`, `project.journal.append`
- TUI route `/journal` — JournalViewer markdown
- Slash: `/journal` (lê mais recente), `/journal-add <texto>` (append)

### F1.3 — Goals (`@positronic/goal`)

**Estado:** store por sessão, lifecycle, evidence gating, limites e CLI implementados. Auto-injeção e contabilização de uso pelo runtime V2 permanecem pendentes.

- `Goal.Service` com lifecycle `active|paused|blocked|budget_limited|complete`
- Slash `/goal <objective>`, `/goal status`, `/goal pause`, `/goal resume`, `/goal clear`
- Auto-injection do goal ativo no system context (estilo positronic-dev §7)
- Capabilities: `experimental.positronic.goal.*` (operator-only create/edit/pause/resume/clear; agent-only complete/block)
- Persistência: per-session shards + atomic writes (patterns de `william-ricchiuti/OpenCode-goal-plugin`)
- Evidence-gated completion (`[goal:complete]` requer `[goal:evidence]`)
- Safety limits: max turns, duration, tokens, no-progress

### F1.4 — Schedules (`@positronic/schedule`)

**Estado:** store, cron/interval/once, histórico e CLI implementados. O dispatcher que executa triggers no `opencode serve` permanece pendente.

- `Schedule.Service` com `cron`, `interval`, `once`
- Markdown task files em `$POSITRONIC_HOME/schedules/*.md` (frontmatter)
- Bun:sqlite para task DB e run history
- Trigger kinds: `wake_session`, `run_skill`, `notify_only`
- Capabilities: `experimental.positronic.schedule.*` (operator-only; trigger passa por policy normal)
- Slash: `/schedule-add`, `/schedule-list`, `/schedule-pause`

### F1.5 — Policy Hierarchy (`@positronic/policy-hierarchy`)

**Estado:** resolução, audit e dispatcher `PermissionV1` implementados. O runtime V2 de `opencode serve` ainda não consulta essa camada.

- Estende `Permission` do upstream com scope chain
- Precedência: `deny > allow > ask > inherit`
- Per-project `policy.json` com `trust: "full" | "minimal" | "default"`
- 4 níveis: global < project < workspace < session
- Audit log append-only em `$POSITRONIC_HOME/logs/audit.jsonl`

### F1.6 — Global Agent skeleton (`@positronic/global-agent`)

**Estado:** o builder de contexto, leitura de identidade e limites de tamanho estão implementados. O builder ainda não é um context source do runtime V2.

- Agent central com metadata compacto de todos os projetos
- SOUL.md + USER.md carregados em toda conversa
- Ativação de projeto injeta contexto completo
- Slash globais: `/projects`, `/journal`, `/goal`, `/schedule`, `/agent`

### F1.7 — Capability documentation (`docs/capabilities/`)

**Estado:** documentação gerada e atualizada. As tags TSDoc descrevem contratos de service; não registram tools ou rotas V2 por si só.

- Cria diretório `docs/capabilities/`
- Para cada capability registrada, gera/atualiza `<capability-name>.md`:
  - Descrição
  - Quem invoca (operator vs agent)
  - Schema de input/output
  - Exemplos
- Source: extraído automaticamente do código (JSDoc/TSDoc) + gerado por ADR

### F1.8 — V2 Runtime Integration (`opencode serve`) [pendente]

- Integrar `@positronic/policy-hierarchy` ao `PermissionV2`/grafo de locations usado por `opencode serve`; o dispatcher V1 atual não cobre o servidor headless.
- Registrar os context sources de `@positronic/global-agent` e do goal ativo no system context V2 de cada provider turn.
- Expor ações Positronic pelo caminho de tools/HTTP V2, com autorização e audit normais; os nomes em `docs/capabilities/` são contratos documentados, não tools V2 já registradas.
- Criar dispatcher de schedules no processo `opencode serve`, usando `due`/`claimDue`/`completeRun` e a policy V2.
- Cobrir deny, `trust: "full"`, audit, contexto de goal/global-agent e execução de schedule com testes end-to-end do servidor.

## Definition of Done (F1)

- [x] 6 packages `@positronic/*` funcionando: projects, journal, goal, schedule, policy-hierarchy, global-agent (skeleton)
- [ ] TUI routes operacionais: `/projects`, `/journal`, `/goal`, `/schedule`, `/agent`
- [ ] `opencode serve` com rotas `/experimental/positronic/*` operacionais
- [ ] Policy hierarchy funciona no runtime V2 com pelo menos 1 project "trusted" (o dispatcher V1 está implementado)
- [ ] Audit log registra todas as capabilities executadas no runtime V2 (o dispatcher V1 registra auditoria)
- [ ] Pelo menos 1 schedule demo rodando (cron 5min)
- [ ] Pelo menos 1 goal demo completado com evidence
- [x] `bun typecheck` e testes focados passam nos seis packages F1
- [x] `docs/capabilities/` populado para todas as capabilities F1
- [x] ADRs publicados para cada package novo (0007--0012)

## Riscos / Pendências

- **R-Alt-08** — `prevalentWare/opencode-goal-plugin` é OpenCode 2 beta; validar compat com V1 atual do fork
- **R-Alt-09** — `jdormit/opencode-tasks` usa bun:sqlite, não partilhado com SQLite do upstream (cria DB separado em `~/.config/`)
- **R-Alt-10** — Capability auto-injection de goal ativo pode aumentar muito o system prompt em goals longos; mitigação: truncamento
- **R-Alt-11** — Audit log cresce indefinidamente; avaliar rotation strategy em F3
- **R-Alt-15** — O V2 server graph não consome os serviços adicionados ao `AppLayer` legado. Mitigação: F1.8, bloqueadora de F2, com testes end-to-end do `opencode serve`.
