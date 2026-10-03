# POSITRONIC_CAPABILITY_HEARTBEAT_PLAN

> **Status:** 🟡 Proposto (F2.7 → F2.11)
> **Date:** 2026-10-03 (atualizadamente detalhado em 2026-10-03)
> **Owner:** `@positronic/heartbeat` (novo) + `packages/opencode` + `@opencode-ai/tui`
> **Capability namespace:** `experimental.positronic.heartbeat.{session,agent}.*` (novo)
> **ADRs vigentes:**
> [0003 — Server mode over separate daemon](../decisions/0003-server-mode.md),
> [0005 — Project organization](../decisions/0005-project-organization.md),
> [0006 — Permissive default mode](../decisions/0006-permissive-default.md),
> [0010 — Schedules](../decisions/0010-schedules.md) (paradigma de armazenamento reusado),
> [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
> [0012 — Global Agent skeleton](../decisions/0012-global-agent.md),
> [0017 — Global Agent runtime remoto](../decisions/0017-global-agent-runtime.md).
> **Capability document (a criar):** [`heartbeat.md`](../capabilities/heartbeat.md) — gerado por `bun scripts/generate-capabilities-docs.ts`.
> **Planos irmãos:**
> - [`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md) (referência de processo para criação de package).
> **Entry points finais:**
> - `/heartbeat [every <interval> <prompt>]` — slash conversacional; set, status, pause, resume, clear.
> - `/heartbeat-agent` — slash TUI para inspeção e edição do heartbeat do agente ativo.
> - `/heartbeat-doctor` — slash TUI que materializa divergências monitor ↔ desired-state.

---

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Trazer ao Positronic o equivalente ao `</heartbeat>` do Hermes e ao *Heartbeat Engine* do OpenClaw, sem introduzir daemon paralelo e sem fundir com `@positronic/schedule`. |
| **Escopo v1** | Dois escopos independentes: **session-heartbeat** (Hermes-style) e **agent-heartbeat** (OpenClaw-style). Mesma infraestrutura de armazenamento (Markdown + SQLite) e mesmo padrão de `claim` transacional do ADR 0010. |
| **Storage** | `$POSITRONIC_HOME/heartbeats/{session/<sessionID>.md,session.sqlite,agent.sqlite}` |
| **Cadência** | Default agent: `30m`. Sessão: opt-in (comando explícito). Mínimo: `60s`. `every: "0m"` desliga só a cadência recorrente. |
| **Transporte TUI** | `TuiPluginApi.request` para mutações (mesmo padrão de Projects/Goals/Skills). |
| **Capabilities HTTP** | `experimental.positronic.heartbeat.session.{set,get,clear}` e `.agent.{upsert,get,enable,disable}` + `.scratch.{get,set}` + `.history`. Erros mapeados segundo o padrão `asScheduleError` corrigido neste ciclo. |
| **Capabilities CLI** | `opencode heartbeat session {set,get,clear}` e `.agent {upsert,get,enable,disable}`, `.scratch {get,set}`, `.history`, `.doctor --fix`. |
| **Pacotes tocados** | Novo `packages/positronic-heartbeat`; alterações em `packages/opencode` (server, CLI, slash commands), `packages/tui` (rotas `/heartbeat*`), artefatos gerados de `packages/client` e docs. **Nada** em `packages/positronic-schedule`. |
| **Riscos principais** | Injeção duplicada após restart; backlog após offline longo; bypass de policy; custo (heartbeat 24/7); timezone bug em `activeHours`; colisão entre slash session e slash agent. |
| **ADR** | Necessária uma nova ADR 0018 — Heartbeat (proposta aceita antes da F2.8). |

### §0.1 Relação com ADR 0010 (Schedules)

**Decisão de não fusão.** Schedules disparam triggers (`wake_session` / `run_skill` / `notify_only`) e são ilimitados por projeto. Heartbeat injeta um turno no escopo (sessão ou agente) e é limitado (1 por sessão, 1 por agente). Mesma regra do Hermes:

| Use heartbeat quando | Use schedule quando |
|---|---|
| A diretriz precisa do **contexto** da conversa ou do agente global | A tarefa é auto-contida |
| "Keep an eye on X *while we work*" | "Relatório diário de X" |
| Cardinalidade 1 por sessão/agente | Cardinalidade ilimitada |

**Reuso de infraestrutura.** Adotamos o mesmo padrão de armazenamento e claim do ADR 0010:

- Definição como Markdown com frontmatter determinístico (JSON válido).
- SQLite como índice + `runs` + `scratch` (apenas para sessão; agent herda config).
- `claim` transacional para evitar injeção duplicada após restart.
- `validateSchedule` evoluído para `validateHeartbeat` (mesmo parser de frontmatter, sem reescrita).

### §0.2 Baseline confirmado

- `@positronic/schedule` expõe `create`, `get`, `list`, `pause`, `resume`, `delete`, `due`, `claimDue`, `completeRun` e `history` ([`schedule.ts`](../../../source/opencode/packages/positronic-schedule/src/service.ts)).
- `MessageSession` no `opencode serve` já emite eventos `idle`/`busy` ao encerrar turno.
- `PolicyDecision` (ADR 0011) é o gate único; turno de heartbeat não faz bypass.
- `SOUL.md`/`USER.md` são relidos a cada provider turn (ADR 0017 §"Persistência unificada"); o heartbeat herda esse comportamento.
- TUI hoje registra `/schedule-add`, `/schedule-list`, `/schedule-pause` em [`command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts). `/heartbeat` ainda não existe.
- `commands.ownerAllowFrom` é o mesmo registro usado por ADR 0017 para tokens; pode ser reusado para resolver `target: "owner"` em agent-heartbeat.

---

## §1. Pré-requisitos

Antes da implementação:

- [ ] `bun --version` atende à versão exigida pelo checkout.
- [ ] Ler `positronic/AGENTS.md` e `source/opencode/AGENTS.md`.
- [ ] Registrar separadamente qualquer alteração preexistente no superprojeto ou no submódulo; não absorvê-la nos commits deste plano.
- [ ] Executar `git status --short` no superprojeto e em `source/opencode`.
- [ ] Ler integralmente:
  - [ADR 0003](../decisions/0003-server-mode.md), [ADR 0006](../decisions/0006-permissive-default.md), [ADR 0010](../decisions/0010-schedules.md), [ADR 0011](../decisions/0011-policy-hierarchy.md), [ADR 0012](../decisions/0012-global-agent.md), [ADR 0017](../decisions/0017-global-agent-runtime.md).
  - [`schedule.ts`](../../../source/opencode/packages/positronic-schedule/src/service.ts), [`store.ts`](../../../source/opencode/packages/positronic-schedule/src/store.ts), [`schema.ts`](../../../source/opencode/packages/positronic-schedule/src/schema.ts), [`paths.ts`](../../../source/opencode/packages/positronic-schedule/src/paths.ts), [`dispatcher.ts`](../../../source/opencode/packages/positronic-schedule/src/dispatcher.ts).
  - [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts), [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts).
  - [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx), [`keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts).
  - `command/template/positronic/schedule{,-add,-pause,-list}.txt`.
  - [`positronic-schedule.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-schedule.ts).
  - `positronic/scripts/positronic-typecheck.sh`.
- [ ] Capturar o baseline das suítes focadas antes de editar.
  - `cd source/opencode/packages/positronic-schedule && bun test` (24 testes)
  - `cd source/opencode/packages/opencode && bun test test/f1-v2-integration.test.ts`
  - `./positronic/scripts/positronic-typecheck.sh`

Os testes nunca devem ser executados da raiz de `source/opencode`; cada comando abaixo informa o package cwd correto.

---

## §2. Arquitetura proposta

### §2.1 Boundary de execução

```text
/heartbeat [every <interval> <prompt>]    (packages/tui → slash conversacional)
            │ TuiPluginApi.request
            ▼
Instance HTTP API (packages/opencode)
            │ Heartbeat.Service
            ▼
$POSITRONIC_HOME/heartbeats/session/<sessionID>.md
$POSITRONIC_HOME/heartbeats/session.sqlite
$POSITRONIC_HOME/heartbeats/agent.sqlite   (host do servidor)
            │
            │ tick (opencode serve fiber)
            ▼
MessageSession (idle inject)  ou  Agent runtime (target: owner | last | none)
```

Nada de daemon `positronic-heartbeatd`: a fibra do tick vive no `opencode serve`, em conformidade com ADR 0003.

### §2.2 Diagrama de sequência — `set` + `tick` + `record`

```text
Operador ──► /heartbeat every 10m Check CI
                │
                ▼
         TuiPluginApi.request(POST /heartbeat/session/set)
                │
                ▼
       handlers/positronic.ts::sessionSet
                │ (valida, mapeia ScheduleError → HTTP)
                ▼
       Heartbeat.Service.setSession
                │
                ├─► validateHeartbeat (everyMs ≥ 60_000, prompt.trim())
                ├─► write($POSITRONIC_HOME/heartbeats/session/<sessionID>.md)
                ├─► upsert(session.sqlite, row)
                └─► return SessionHeartbeat
                │
                ▼
         200 OK { sessionID, state: "active", everyMs, nextRunAt }


═══════════════════════════════════════════════════════════════════

opencode serve (fibra tick, every 60s)
                │
                ▼
       Heartbeat.Runner.tick(now)
                │
                ├─► discover_due(now)  ─── SELECT WHERE next_run_at <= now AND state='active'
                │
                ├─► For each (session_heartbeat, next_run_at):
                │      if MessageSession.isBusy(sessionID):  defer; continue
                │      if activeHours violated (agent-only): reschedule(next_within_window); continue
                │      tx { INSERT INTO heartbeat_runs (run_id, status='running', started_at=now) }
                │      MessageSession.injectUserRoleMessage(hb.prompt)
                │      await run.result  (turn completes, idle fires)
                │      parse outcome (NO_REPLY|HB_QUIET|HB_ALERT|heartbeat_respond)
                │      route(delivery.target)
                │      tx { UPDATE heartbeat_runs SET status=..., finished_at=now, delivery=... }
                │      UPDATE heartbeat_session SET next_run_at = now + everyMs
                │
                └─► return tick summary (count + outcomes)
```

### §2.3 Diagrama de estado — `SessionHeartbeat`

```text
                    ┌──────────────┐
                    │   (cleared)  │ ◄────────────────────────────┐
                    └──────────────┘                              │
                                                                clear
                    ┌──────────────┐                              │
   set ───────────► │   active     │ ───────pause─────────────┐   │
                    └──────────────┘                          │   │
                          ▲    │                             ▼   │
                          │    └──tick(now)─┐    ┌────────────────┐
                          │                │    │   paused       │
                          │                ▼    └────────────────┘
                          │  ┌──────────────────┐  resume  ▲
                          └──┤   claiming       ├──────────┘
                             │   (transient)    │
                             └──────────────────┘
                                    │
                                    ▼
                            MessageSession injected
                                    │
                                    ▼
                            outcome recorded
                                    │
                                    ▼
                            ┌──────────────────┐
                            │   succeeded      │
                            │   failed          │
                            │   skipped         │
                            │   silent          │
                            └──────────────────┘
```

### §2.4 Storage — Markdown + SQLite (mesmo padrão ADR 0010)

```text
$POSITRONIC_HOME/heartbeats/
├── session/
│   └── <sessionID>.md       # definição canonical do heartbeat da sessão
├── session.sqlite            # índice + runs + scratch da sessão
├── agent.sqlite              # monitor row por agente (desired-state materializado)
└── doctor.json               # último snapshot de `opencode heartbeat doctor --fix`
```

#### §2.4.1 Frontmatter determinístico para `session/<sessionID>.md`

```markdown
---
schema_version: 1
id: "<uuid>"
scope: "session"
id_ref: "<sessionID>"
every_ms: 600000
prompt: "Check CI run for PR #1234 and report when it finishes"
state: "active"
created_at: 1760000000000
updated_at: 1760000000000
scratch_ref: null            # path lógico para SQLite scratch.body
---
[opcional: corpo do prompt multiline]
```

#### §2.4.2 DDL SQLite

```sql
-- heartbeat_runs: histórico de turns disparados
CREATE TABLE IF NOT EXISTS heartbeat_runs (
  run_id          TEXT PRIMARY KEY,
  scope           TEXT NOT NULL,         -- 'session' | 'agent'
  ref_id          TEXT NOT NULL,         -- sessionID | agentID
  scheduled_for   INTEGER NOT NULL,      -- ms epoch
  started_at      INTEGER,
  finished_at     INTEGER,
  status          TEXT NOT NULL,         -- 'running' | 'succeeded' | 'failed' | 'skipped' | 'silent'
  delivery        TEXT,                  -- 'idle' | 'owner' | 'last' | 'none' | '<channel:id>'
  detail          TEXT
);
CREATE INDEX IF NOT EXISTS idx_heartbeat_runs_ref ON heartbeat_runs(ref_id, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_heartbeat_runs_status ON heartbeat_runs(status, finished_at);

-- heartbeat_sessions: índice SQLite espelhado do heartbeat de sessão
-- (a definição canonical vive no .md; SQLite é materialização para query rápida)
CREATE TABLE IF NOT EXISTS heartbeat_sessions (
  session_id      TEXT PRIMARY KEY,
  fingerprint     TEXT NOT NULL,         -- hash do frontmatter, detecta drift
  every_ms        INTEGER NOT NULL,
  state           TEXT NOT NULL,         -- 'active' | 'paused' | 'cleared'
  next_run_at     INTEGER NOT NULL,      -- ms epoch (next eligible)
  last_run_at     INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_heartbeat_sessions_due ON heartbeat_sessions(state, next_run_at);

-- heartbeat_agents: monitor row materializado por agente
-- (a definição canonical vive em agents.entries.<id>.heartbeat config)
CREATE TABLE IF NOT EXISTS heartbeat_agents (
  agent_id             TEXT PRIMARY KEY,
  fingerprint          TEXT NOT NULL,
  every_ms             INTEGER NOT NULL,
  state                TEXT NOT NULL,    -- 'active' | 'disabled'
  light_context        INTEGER NOT NULL, -- boolean
  isolated_session     INTEGER NOT NULL, -- boolean
  target               TEXT NOT NULL,    -- 'owner' | 'last' | 'none' | '<channel>'
  to_recipient         TEXT,
  active_hours_start   TEXT,             -- 'HH:MM' ou NULL
  active_hours_end     TEXT,             -- 'HH:MM' ou NULL
  active_hours_tz      TEXT,             -- IANA timezone
  next_run_at          INTEGER NOT NULL,
  last_run_at           INTEGER,
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_heartbeat_agents_due ON heartbeat_agents(state, next_run_at);

-- heartbeat_scratch: scratch body editável por agente/sessão
CREATE TABLE IF NOT EXISTS heartbeat_scratch (
  scope          TEXT NOT NULL,
  ref_id         TEXT NOT NULL,
  body           TEXT NOT NULL,
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (scope, ref_id)
);

-- heartbeat_doctor_snapshot: snapshot da última reconciliação
CREATE TABLE IF NOT EXISTS heartbeat_doctor_snapshot (
  snapshot_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  taken_at       INTEGER NOT NULL,
  report         TEXT NOT NULL  -- JSON serializado
);
```

Agent-heartbeats não têm arquivo Markdown dedicado; a definição canônica vive em `agents.entries.<id>.heartbeat` (config Positronic), e o `agent.sqlite` materializa o monitor row.

### §2.5 Modelo conceitual (Effect Schema)

```ts
// Schema de erro (paralelo a ScheduleError)
export class HeartbeatError extends Schema.TaggedError<HeartbeatError>()(
  "HeartbeatError",
  {
    reason: Schema.Literal(
      "invalid-input",       // 400
      "invalid-marker",      // 400 (parsing NO_REPLY/HB_QUIET/HB_ALERT)
      "corrupt-definition",   // 400 (frontmatter inválido)
      "invalid-cron",        // 400 (herdado)
      "missing",             // 404
      "not-due",             // 409
      "busy",                // 409 (target session busy)
      "outside-active-hours",// 409 (agent-level)
      "already-exists",      // 409
      "io",                  // 500
    ),
    path: Schema.optional(Schema.String),
    detail: Schema.optional(Schema.String),
  }
) {}

// Marcadores de quiet/contract
export const QuietMarker = Schema.Literal("NO_REPLY", "HB_QUIET", "HB_ALERT")
export type QuietMarker = Schema.Schema.Type<typeof QuietMarker>

export const HeartbeatRespondInput = Schema.Struct({
  notify: Schema.Boolean,
  text: Schema.optional(Schema.String),
})

// Session heartbeat
export const SessionHeartbeatShape = Schema.Struct({
  scope: Schema.Literal("session"),
  sessionID: Schema.String.pipe(Schema.pattern(/^ses_[A-Za-z0-9]+$/)),
  everyMs: Schema.Number.pipe(Schema.greaterThanOrEqualTo(60_000)),
  prompt: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(8_000)),
  state: Schema.Literal("active", "paused"),
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
})

// Agent heartbeat
export const AgentHeartbeatShape = Schema.Struct({
  scope: Schema.Literal("agent"),
  agentID: Schema.String.pipe(Schema.pattern(/^[a-z][a-z0-9-]{0,62}$/)),
  everyMs: Schema.Number.pipe(Schema.greaterThanOrEqualTo(0)), // 0 desliga cadência
  prompt: Schema.String.pipe(Schema.minLength(0), Schema.maxLength(8_000)),
  state: Schema.Literal("active", "disabled"),
  lightContext: Schema.Boolean,
  isolatedSession: Schema.Boolean,
  target: Schema.Union(
    Schema.Literal("owner"),
    Schema.Literal("last"),
    Schema.Literal("none"),
    Schema.String, // canal: <channel-id>
  ),
  to: Schema.optional(Schema.String),
  activeHours: Schema.optional(Schema.Struct({
    start: Schema.String.pipe(Schema.pattern(/^([01]\d|2[0-3]):[0-5]\d$/)),
    end: Schema.String.pipe(Schema.pattern(/^([01]\d|2[0-3]):[0-5]\d$/)),
    timezone: Schema.String, // IANA
  })),
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
})

// Heartbeat run
export const HeartbeatRunShape = Schema.Struct({
  runID: Schema.String,
  scope: Schema.Literal("session", "agent"),
  refID: Schema.String,
  scheduledFor: Schema.Number,
  startedAt: Schema.optional(Schema.Number),
  finishedAt: Schema.optional(Schema.Number),
  status: Schema.Literal("running", "succeeded", "failed", "skipped", "silent"),
  delivery: Schema.optional(Schema.String),
  detail: Schema.optional(Schema.String),
})
```

### §2.6 Service contract (`Heartbeat.Service`)

```ts
export class Service extends Effect.Service<Service>()("@positronic/heartbeat/Service", {
  effect: Effect.gen(function* () {
    const store = yield* Store.Store
    const paths = yield* Paths.Paths
    const now = yield* Clock.Clock
    return {
      // session-heartbeat
      sessionSet:    (input) => /* set or update heartbeat for sessionID */,
      sessionGet:    (input) => /* read current heartbeat for sessionID */,
      sessionClear:  (input) => /* remove heartbeat for sessionID */,
      sessionPause:  (input) => /* set state='paused' without removing */,
      sessionResume: (input) => /* set state='active', recalc next_run_at */,
      // agent-heartbeat
      agentUpsert:   (input) => /* upsert monitor row from agents.entries.<id>.heartbeat */,
      agentGet:      (input) => /* read current monitor row */,
      agentEnable:   (input) => /* set state='active' */,
      agentDisable:  (input) => /* set state='disabled' */,
      // shared
      scratchGet:    (input) => /* read scratch body */,
      scratchSet:    (input) => /* write scratch body (policy gated) */,
      // observability
      history:       (input) => /* list last N heartbeat_runs for refID */,
      doctor:        (input) => /* reconcile desired-state ↔ monitor row */,
      // scheduler entry (called by opencode serve fiber)
      due:           (now)   => /* return [SessionHeartbeat, ...] eligible for tick */,
      claim:         (input) => /* atomic claim of one tick */,
      completeRun:   (input) => /* record outcome */,
    }
  }),
  accessors: true,
}) {}
```

### §2.7 Fluxo do tick (`tick(now)`)

```text
tick(now):
  for each session_heartbeat where state="active" AND next_run_at <= now:
    if MessageSession[sessionID] is busy OR target session queue > 0:
      defer(session_heartbeat, next_tick_window); continue
    if activeHours (apenas agent) violated:
      reschedule(next_within_window); continue
    claim(run_id, now)   # transacional
    run = inject(user-role: hb.prompt)  # idle-only inject
    outcome = await run.result
    if outcome contains NO_REPLY | HB_QUIET:
      record(run_id, "silent"); no delivery
    else if outcome contains HB_ALERT or heartbeat_respond(notify:true):
      route(delivery.target)
      record(run_id, "succeeded", delivery)
    else:
      normal delivery (mesma thread/sessão)
      record(run_id, "succeeded")
    reschedule(hb, now + everyMs)  # re-anchor
```

Pseudocódigo detalhado do `tick` em TypeScript:

```ts
const tick: HeartbeatRunner["tick"] = Effect.fn("Heartbeat.tick")(function* (at) {
  const now = at ?? yield* Clock.currentTimeMillis
  const due = yield* store.due(now).pipe(Effect.orElseSucceed(() => [] as HeartbeatDue[]))
  return yield* Effect.forEach(due, (entry) => dispatchOne(entry, now), {
    concurrency: "unbounded",
    discard: false,
  })
})

const dispatchOne = Effect.fn("Heartbeat.dispatchOne")(function* (entry, now) {
  // 1. Idle check
  const session = yield* MessageSession.get(entry.refID).pipe(
    Effect.orElseFail(new HeartbeatError({ reason: "missing" })),
  )
  if (session.state !== "idle" || session.queueDepth > 0) {
    yield* store.reschedule(entry.refID, now + entry.everyMs).pipe(Effect.orElseSucceed(() => {}))
    return { kind: "deferred" as const, refID: entry.refID, reason: "busy" }
  }

  // 2. Active hours (apenas agent)
  if (entry.scope === "agent" && !isWithinActiveHours(entry.activeHours, now)) {
    const next = nextWithinWindow(entry.activeHours, now)
    yield* store.reschedule(entry.refID, next).pipe(Effect.orElseSucceed(() => {}))
    return { kind: "deferred" as const, refID: entry.refID, reason: "outside-active-hours" }
  }

  // 3. Claim transacional
  const runID = yield* Random.nextUUID
  const claimed = yield* store.claim({ runID, scope: entry.scope, refID: entry.refID, now }).pipe(
    Effect.tapError((e) => Effect.logWarning(`heartbeat.claim failed ${entry.refID}`, e)),
    Effect.orElseSucceed(() => null),
  )
  if (!claimed) {
    return { kind: "skipped" as const, refID: entry.refID, reason: "already-claimed" }
  }

  // 4. Inject (idle-only inject)
  const result = yield* MessageSession.injectUserRoleMessage(entry.refID, {
    body: entry.prompt,
    source: `heartbeat:${entry.scope}`,
    runID,
  }).pipe(Effect.orElseSucceed(() => null))

  // 5. Resolve outcome
  const outcome = result ? classifyOutcome(result) : { status: "failed" as const, detail: "inject returned null" }

  // 6. Route delivery
  if (outcome.status === "alert") {
    yield* Delivery.route(entry.target, entry.to, result.text ?? "").pipe(
      Effect.tapError((e) => Effect.logWarning(`heartbeat.delivery failed ${entry.refID}`, e)),
      Effect.orElseSucceed(() => {}),
    )
  }

  // 7. Record outcome
  yield* store.completeRun({ runID, status: outcome.status, detail: outcome.detail, finishedAt: now })

  // 8. Re-anchor timer
  yield* store.reschedule(entry.refID, now + entry.everyMs)

  return { kind: "fired" as const, refID: entry.refID, runID, status: outcome.status }
})
```

### §2.8 `recoverHeartbeats()` — restart resilience

```ts
const recoverHeartbeats: HeartbeatRunner["recover"] = Effect.fn("Heartbeat.recover")(function* () {
  const now = yield* Clock.currentTimeMillis
  // 1. Session heartbeats: reler cada .md e ressincronizar para SQLite
  const sessionFiles = yield* fs.readdir(paths.heartbeatsSessionDir)
  for (const file of sessionFiles) {
    const raw = yield* fs.readFile(path.join(paths.heartbeatsSessionDir, file))
    const hb = parseHeartbeatFrontmatter(raw)
    yield* store.upsertSession({
      sessionID: hb.id_ref,
      everyMs: hb.every_ms,
      state: hb.state,
      nextRunAt: Math.max(hb.created_at + hb.every_ms, now),
      fingerprint: hashFrontmatter(raw),
      createdAt: hb.created_at,
      updatedAt: hb.updated_at,
    })
  }
  // 2. Agent heartbeats: ler agents.entries.<id>.heartbeat config Positronic
  const agents = yield* AgentConfig.list()
  for (const agent of agents) {
    if (!agent.heartbeat) continue
    yield* store.upsertAgent({
      agentID: agent.id,
      fingerprint: hashAgentHeartbeat(agent.heartbeat),
      everyMs: parseInterval(agent.heartbeat.every),
      state: agent.heartbeat.every === "0m" ? "disabled" : "active",
      lightContext: agent.heartbeat.lightContext ?? false,
      isolatedSession: agent.heartbeat.isolatedSession ?? false,
      target: agent.heartbeat.target ?? "owner",
      to: agent.heartbeat.to,
      activeHours: agent.heartbeat.activeHours,
      nextRunAt: now + parseInterval(agent.heartbeat.every),
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
    })
  }
  // 3. Runs em status='running' sem finishedAt → marcar como 'failed' (interrupted)
  yield* store.markOrphanedRunsFailed(now)
})
```

### §2.9 Idle-only e coalescência

- Sessão-busy → `defer` (sem injetar turno); mensagem do usuário na fila **ganha prioridade** sobre o heartbeat.
- Tick perdido (perdeu N janelas por offline longo) **coalesce** em 1 turno, não N. O timer re-anchora no fire.
- Agent target-session-busy → `defer` (mesma regra do OpenClaw).
- Agent sibling-agents **não** se bloqueiam entre si.

**Implementação do defer/re-anchor.** Cada `tick(now)` faz:

```ts
// pseudo-código: coalescência via re-anchor
if (due.length === 0) return
for (const hb of due) {
  if (busy(hb.refID)) {
    // re-anchora para a próxima janela inteira (não acumula backlog)
    reschedule(hb.refID, now + hb.everyMs)
    continue
  }
  // ...claim + inject...
}
```

### §2.10 Quiet contract

| Marker | Significado |
|---|---|
| `NO_REPLY` (string puro no início/fim) | Silêncio; nada é roteado |
| `HB_QUIET` | Alias interno Positronic; mesmo efeito |
| `HB_ALERT` (string puro) | Alert; rota para `target` |
| `heartbeat_respond({notify:false})` | Silêncio estruturado |
| `heartbeat_respond({notify:true, text})` | Alert estruturado; `text` é a mensagem |
| Texto puro sem marker | Normal delivery (padrão Hermes) |

`HEARTBEAT_OK` (legacy OpenClaw) é aceito no início/fim e suprimido se o reply ≤ 300 chars, mesmo comportamento que o OpenClaw documenta.

Pseudocódigo do parsing (`quiet.ts`):

```ts
const classifyOutcome = (reply: Reply): Outcome => {
  const trimmed = reply.text.trim()
  // Legacy HEARTBEAT_OK suppression
  if (/^(HEARTBEAT_OK)?\s*(no[-_ ]?reply|hb[-_ ]?quiet)\s*$/i.test(trimmed) && trimmed.length <= 300) {
    return { status: "silent", detail: "NO_REPLY" }
  }
  if (/^hb[-_ ]?alert\b/i.test(trimmed)) {
    return { status: "alert", text: trimmed.replace(/^hb[-_ ]?alert[:\s]*/i, "") }
  }
  // Structured tool response (precedência sobre texto puro)
  if (reply.toolCall?.name === "heartbeat_respond") {
    const input = reply.toolCall.input as HeartbeatRespondInput
    if (input.notify === false) return { status: "silent", detail: "heartbeat_respond(notify:false)" }
    return { status: "alert", text: input.text ?? "" }
  }
  return { status: "succeeded", text: trimmed }
}
```

### §2.11 Rate limit

- Mínimo entre event turns do mesmo agente: `30s` (default; configurável via `agentHeartbeat.minIntervalMs`).
- Flood guard: 5 starts em 60s dispara skip.
- Sessão heartbeats não compartilham rate-limit global — limite é por sessão.

```ts
const checkRateLimit = (agentID: string, now: number, state: RateLimitState): Result => {
  const recent = state.lastFiveStarts.filter((t) => t > now - 60_000)
  if (recent.length >= 5) {
    return { ok: false, reason: "flood-guard" }
  }
  const last = state.lastEventTurnAt
  if (last !== undefined && now - last < 30_000) {
    return { ok: false, reason: "min-interval-30s" }
  }
  return { ok: true }
}
```

### §2.12 Delivery resolution

Pseudocódigo para resolver `target` em agent-heartbeat:

```ts
const resolveDeliveryTarget = (
  target: AgentHeartbeat["target"],
  to: string | undefined,
  context: { agents: AgentConfig[], ownerAllowFrom: string[], lastConversation?: ConversationRef },
): DeliveryRoute => {
  switch (target) {
    case "owner":
      const owner = context.ownerAllowFrom[0]
      if (!owner) return { kind: "none", reason: "no-owner-allow-from" }
      return { kind: "channel", channel: parseChannel(owner), recipient: parseRecipient(owner) }
    case "last":
      if (!context.lastConversation) return { kind: "none", reason: "no-last-conversation" }
      return { kind: "channel", channel: context.lastConversation.channel, recipient: context.lastConversation.recipient }
    case "none":
      return { kind: "none", reason: "target-none" }
    default:
      // target é um channel-id explícito (ex: "telegram")
      return { kind: "channel", channel: target, recipient: to ?? "" }
  }
}
```

### §2.13 Relação com ADR 0011 (Policy)

- Turno de heartbeat passa pelo mesmo `PolicyDecision` que turno normal.
- `Policy.heartbeat-only` (opcional, fora do v1): permite isolar permissões para `notify_*` tools durante heartbeat.

```ts
// Integração com policy decision (paralelo a @positronic/schedule/src/policy-decision.ts)
const policyAwareHeartbeat = (hb: Heartbeat, decision: PolicyDecision | undefined) => {
  if (!decision) return { allowed: true }  // permissive default (ADR 0006)
  if (decision.kind === "allow") return { allowed: true }
  if (decision.kind === "deny") return { allowed: false, reason: decision.reason }
  // ask: enfileira prompt ao operador; se não responder dentro de N segundos, defer
  return { allowed: false, reason: "needs-operator-approval", defer: true }
}
```

### §2.14 Relação com ADR 0017 (Global Agent runtime)

- `SOUL.md`, `USER.md`, `journals/<active>/JOURNAL.md` são lidos normalmente a cada provider turn.
- Quando `lightContext: true`, esses arquivos são pulados para economizar tokens.
- Quando `isolatedSession: true`, `MessageSession.fork({ephemeral: true})` produz uma `sessionID` efêmera sem histórico.
- `target: "owner"` resolve via `commands.ownerAllowFrom` (já existe).

```ts
// Resolvedor de contexto (paralelo a @positronic/global-agent)
const resolveProviderContext = (hb: AgentHeartbeat): ProviderContext => {
  if (hb.lightContext) {
    return { mode: "minimal", bootstrap: false, journals: false }
  }
  return { mode: "full", bootstrap: false, journals: true }
}
```

### §2.15 Edge cases e tratamento explícito

| Edge case | Comportamento esperado | Cobertura de teste |
|---|---|---|
| Restart mid-tick (já claim mas não completou) | `recoverHeartbeats()` marca como `failed` com `detail="interrupted"` | `dispatcher.test.ts::recover-marks-orphans-as-failed` |
| Session que foi `cleared` enquanto tick estava em vôo | Skip na próxima iteração; `run.status='skipped'` | `dispatcher.test.ts::cleared-session-skips` |
| Heartbeat prompt vazio após trim | `HeartbeatError.invalid-input` retornado por `sessionSet` | `schema.test.ts::empty-prompt-rejected` |
| Frontmatter sem `schema_version: 1` | `HeartbeatError.corrupt-definition` | `store.test.ts::legacy-frontmatter-rejected` |
| Agent sem `commands.ownerAllowFrom` configurado e `target: "owner"` | Silencioso: `record(status='silent', detail='no-owner-allow-from')` | `dispatcher.test.ts::owner-without-allowlist-skips` |
| Heartbeat que tenta enviar `email` tool sem policy | `PolicyDecision.deny` → turno não roda; `record(status='skipped', detail='policy-denied')` | `policy-decision.test.ts::denied-heartbeat-skips` |
| Scratch > 64KB | `HeartbeatError.invalid-input` com `detail="scratch too large"` | `service.test.ts::scratch-max-size` |
| Clock skew entre servidor e `Date.now()` em outro lugar | Injetado `Clock` (não `Date.now()` direto); nenhum bug | `dispatcher.test.ts::clock-injection-respected` |
| Heartbeat cria heartbeat filho (skill card) | Loop detection: `parent_run_id` no `run`; max depth = 1; profundidade > 1 → `HeartbeatError.busy` | `dispatcher.test.ts::nested-heartbeat-rejected` |
| `everyMs === 0` (desliga cadência) | State permanece `active` mas `due()` não retorna; run.history continua gravando | `store.test.ts::zero-every-skips-due` |
| `everyMs < 60_000` | `HeartbeatError.invalid-input` retornado por `sessionSet`/`agentUpsert` | `schema.test.ts::min-interval-enforced` |
| Provider offline durante tick | `MessageSession.inject` retorna `null`; `outcome.status='failed'` | `dispatcher.test.ts::provider-offline-fails-gracefully` |
| Concurrent `sessionSet` na mesma sessão | Segundo call substitui (last-write-wins); fingerprint detecta drift | `store.test.ts::concurrent-set-last-write-wins` |
| Heartbeat em sessão de gateway (remote) | Mesmo tick age na sessão do servidor; TUI apenas exibe via `api.request` | `f2-heartbeat-integration.test.ts::remote-heartbeat-mutates-server` |
| Timezone inválido em `activeHours` | `HeartbeatError.invalid-input` (validation upfront) | `schema.test.ts::invalid-timezone-rejected` |
| 24h window `start: "00:00", end: "24:00"` | Aceito como 24/7 (mesma regra do OpenClaw) | `schema.test.ts::24h-window-accepted` |
| Zero-width window `start: "08:00", end: "08:00"` | `HeartbeatError.invalid-input` (mesma regra do OpenClaw) | `schema.test.ts::zero-width-rejected` |

---

## §3. Estrutura de arquivos

### §3.1 Novo package: `packages/positronic-heartbeat`

```text
source/opencode/packages/positronic-heartbeat/
├── package.json
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts                  # barrel
│   ├── schema.ts                  # Effect Schema + HeartbeatError
│   ├── store.ts                  # SQLite + Markdown I/O
│   ├── paths.ts                  # resolveHeartbeatPaths
│   ├── dispatcher.ts             # tick(now) — idle-only, defer, coalesce
│   ├── runner.ts                 # recoverHeartbeats() + tick() fiber
│   ├── quiet.ts                  # NO_REPLY/HB_QUIET/HB_ALERT/heartbeat_respond parsing
│   ├── delivery.ts               # target resolution + routing
│   ├── rate-limit.ts             # flood guard + min interval
│   ├── policy-decision.ts        # gate de policy (paralelo a @positronic/schedule)
│   └── service.ts                # Heartbeat.Service = set/get/clear/upsert/enable/disable/scratch/history/doctor
└── test/
    ├── schema.test.ts
    ├── store.test.ts
    ├── dispatcher.test.ts
    ├── runner.test.ts
    ├── quiet.test.ts
    ├── delivery.test.ts
    ├── rate-limit.test.ts
    ├── policy-decision.test.ts
    └── service.test.ts
```

### §3.2 Mudanças em packages existentes

```text
source/opencode/packages/opencode/
├── src/
│   ├── cli/cmd/positronic-heartbeat.ts        # nova
│   ├── command/
│   │   ├── index.ts                            # +HEARTBEAT, HEARTBEAT_ADD, HEARTBEAT_PAUSE, HEARTBEAT_AGENT, HEARTBEAT_DOCTOR
│   │   └── template/positronic/
│   │       ├── heartbeat.txt                   # novo
│   │       ├── heartbeat-add.txt               # novo
│   │       ├── heartbeat-pause.txt             # novo
│   │       ├── heartbeat-agent.txt             # novo
│   │       └── heartbeat-doctor.txt            # novo
│   ├── server/routes/instance/httpapi/
│   │   ├── groups/positronic.ts                # +endpoints heartbeat
│   │   └── handlers/positronic.ts              # +handlers heartbeat (reusa asScheduleError)
│   └── server/runtime/heartbeat-runner.ts      # nova fibra tick(now)
└── test/f2-heartbeat-integration.test.ts        # novo

source/opencode/packages/tui/
└── src/feature-plugins/positronic/
    ├── routes.tsx                              # +routes /heartbeat, /heartbeat-agent, /heartbeat-doctor
    ├── keybind.ts                              # +Ctrl+Shift+H para /heartbeat
    └── heartbeat/
        ├── README.md
        ├── layout.tsx                          # split-pane responsivo
        ├── tabs.tsx                            # STATUS, LIFECYCLE, META
        ├── scratch.tsx                         # editor de scratch (agent pode chamar)
        └── bindings.tsx                        # keymap local
```

### §3.3 Documentação

- `positronic/docs/capabilities/heartbeat.md` (gerado por `bun scripts/generate-capabilities-docs.ts`).
- `positronic/docs/decisions/0018-heartbeat.md` (proposta aceita antes da F2.8).
- `positronic/docs/plans/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md` (este documento).
- `packages/positronic-heartbeat/README.md` (uso e exemplos).
- `packages/tui/src/feature-plugins/positronic/heartbeat/README.md` (chave/UX).

---

## §4. Contrato de capabilities (estável)

```text
experimental.positronic.heartbeat.session.set     { sessionID, everyMs, prompt }
experimental.positronic.heartbeat.session.get     { sessionID }
experimental.positronic.heartbeat.session.clear   { sessionID }
experimental.positronic.heartbeat.session.pause   { sessionID }
experimental.positronic.heartbeat.session.resume  { sessionID }
experimental.positronic.heartbeat.agent.upsert    { agentID, everyMs, prompt?, lightContext?, isolatedSession?, activeHours?, target?, to? }
experimental.positronic.heartbeat.agent.get       { agentID }
experimental.positronic.heartbeat.agent.enable    { agentID }
experimental.positronic.heartbeat.agent.disable   { agentID }
experimental.positronic.heartbeat.scratch.set     { scope: "session"|"agent", refID, body }
experimental.positronic.heartbeat.scratch.get     { scope, refID }
experimental.positronic.heartbeat.history         { scope, refID, limit? }
experimental.positronic.heartbeat.doctor          { fix?: boolean }   # report ou apply
```

Mapeamento de `HeartbeatError.reason` para HTTP status — reusando `asScheduleError` (após o fix do ciclo anterior):

| `HeartbeatError.reason`   | HTTP status                                  |
|---|---|
| `invalid-input`               | 400 Bad Request                       |
| `invalid-cron`                | 400 Bad Request                       |
| `corrupt-definition`          | 400 Bad Request                       |
| `invalid-marker`              | 400 Bad Request (parsing de `NO_REPLY`/`HB_QUIET`/`HB_ALERT`) |
| `missing`                     | 404 Not Found                         |
| `not-due`                     | 409 Conflict                          |
| `busy`                        | 409 Conflict (target session busy)    |
| `outside-active-hours`        | 409 Conflict (agent-level)            |
| `already-exists`              | 409 Conflict                          |
| `io`                          | 500 Internal Server Error             |

### §4.1 Mock dos handlers HTTP

```ts
// groups/positronic.ts (mock)
const sessionSet = HttpApiEndpoint.post("heartbeatSessionSet", "/experimental/positronic/heartbeat/session/set", {
  body: SessionSetRequest,
  success: SessionHeartbeatResponse,
  error: [
    HttpApiError.BadRequest,
    HttpApiError.NotFound,
    HttpApiError.Conflict,
    HttpApiError.InternalServerError,
  ],
}).annotateMerge(
  OpenApi.annotations({
    identifier: "experimental.positronic.heartbeat.session.set",
    summary: "Set or update a session heartbeat",
    description: "Create or replace the heartbeat bound to a sessionID.",
  }),
)

const sessionGet = HttpApiEndpoint.get("heartbeatSessionGet", "/experimental/positronic/heartbeat/session/:sessionID", {
  success: SessionHeartbeatResponse,
  error: [HttpApiError.NotFound, HttpApiError.BadRequest, HttpApiError.InternalServerError],
}).annotateMerge(
  OpenApi.annotations({
    identifier: "experimental.positronic.heartbeat.session.get",
    summary: "Read a session heartbeat",
  }),
)

// …sessionClear, sessionPause, sessionResume, agentUpsert, agentGet, agentEnable, agentDisable,
// scratchGet, scratchSet, history, doctor…

// handlers/positronic.ts (mock)
const sessionSet = Effect.fn("PositronicHttpApi.heartbeatSessionSet")(function* (req) {
  yield* Authn.requireOperator  // operator-only
  const result = yield* heartbeat.sessionSet(req.body).pipe(Effect.mapError(asHeartbeatError))
  return result
})

const asHeartbeatError = (cause: unknown) => {
  if (cause && typeof cause === "object" && "_tag" in cause && (cause as any)._tag === "HeartbeatError") {
    const reason = (cause as { reason?: string }).reason
    switch (reason) {
      case "invalid-input":
      case "invalid-cron":
      case "corrupt-definition":
      case "invalid-marker":
        return new HttpApiError.BadRequest({})
      case "missing":
        return new HttpApiError.NotFound({})
      case "busy":
      case "outside-active-hours":
      case "already-exists":
      case "not-due":
        return new HttpApiError.Conflict({})
    }
  }
  return new HttpApiError.InternalServerError({})
}
```

---

## §5. Slashes, CLI, TUI e Keybinds

### §5.1 Slash commands

| Slash | Template | Comportamento |
|---|---|---|
| `/heartbeat` | [`heartbeat.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/heartbeat.txt) | Status por padrão; com argumentos, parse `set\|status\|pause\|resume\|clear` |
| `/heartbeat-add every <interval> <prompt>` | [`heartbeat-add.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/heartbeat-add.txt) | Cria/atualiza heartbeat da sessão |
| `/heartbeat-pause` | [`heartbeat-pause.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/heartbeat-pause.txt) | Pausa sem remover definição |
| `/heartbeat-agent [show\|edit\|enable\|disable]` | [`heartbeat-agent.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/heartbeat-agent.txt) | Inspector + mutate |
| `/heartbeat-doctor [--fix]` | [`heartbeat-doctor.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/heartbeat-doctor.txt) | Reconcilia monitor ↔ desired-state |

Aliases: `/hb` ↔ `/heartbeat`. Mensagens em gateway usam `/positronic heartbeat …` (mesma regra do Hermes).

### §5.2 Mock de template `heartbeat-add.txt`

```text
/heartbeat-add

The operator invoked `/heartbeat-add [every <interval> <prompt>]`. Parse the
arguments:

1. Required form: `/heartbeat every <interval> <prompt>`.
2. Interval format: `90s` / `10m` / `2h` / `1d`. Minimum 60 seconds.
3. Prompt: the recurring user-role message that will be injected into this
   session on each fire. Keep it short (< 8 KB) and concrete. Do not include
   inline `$ARGUMENTS`; quote verbatim what the operator typed.

Workflow:

1. Resolve the current `sessionID` (this slash always targets the active
   session). If no session is active, ask the operator for one before
   proceeding.
2. Call `experimental.positronic.heartbeat.session.set` with
   `{ sessionID, everyMs: parseInterval(interval), prompt }`.
3. Confirm by reading back via `session.get` and showing `state`, `everyMs`
   and the projected `nextRunAt`.
4. Remind the operator that:
   - The heartbeat fires only while idle and the queue is empty; user messages
     in flight win priority.
   - Missed ticks coalesce: a busy gap produces a single heartbeat, not a
     backlog.
   - The same effect for an entire agent (24/7, etc.) lives under
     `/heartbeat-agent`, not here.
   - Long-running prompts are better expressed as `/schedule-add` (different
     trigger model); this slash is for in-thread watchfulness.

If the operator typed `/heartbeat-add` without `every`, ask for the cadence
before proceeding. Do not guess defaults.
```

### §5.3 CLI

```text
opencode heartbeat session set    <sessionID> every <interval> "<prompt>"
opencode heartbeat session get    <sessionID>
opencode heartbeat session pause  <sessionID>
opencode heartbeat session resume <sessionID>
opencode heartbeat session clear  <sessionID>

opencode heartbeat agent upsert   <agentID> [--every <interval>] [--prompt <p>]
                                  [--light-context] [--isolated-session]
                                  [--active-hours <start>..<end>] [--tz <iana>]
                                  [--target <owner|last|none|<channel>>]
                                  [--to <recipient>]
opencode heartbeat agent get      <agentID>
opencode heartbeat agent enable   <agentID>
opencode heartbeat agent disable  <agentID>

opencode heartbeat scratch get    <scope> <refID>
opencode heartbeat scratch set    <scope> <refID> --body <text>

opencode heartbeat history        <scope> <refID> [--limit <N>]
opencode heartbeat doctor         [--fix]
```

Implementação em [`positronic-heartbeat.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-heartbeat.ts) usando o mesmo estilo do `positronic-schedule.ts` (sem I/O fora do host do servidor — apenas chamando o serviço via boundary HTTP quando em modo remoto).

### §5.4 Mock do CLI

```ts
// positronic-heartbeat.ts (mock)
import { Args, Command } from "@effect/cli"

const sessionSet = Command.make("session-set", {
  sessionID: Args.text({ name: "sessionID" }),
  everyMs: Args.integer({ name: "every-ms" }),
  prompt: Args.text({ name: "prompt" }),
}, (config) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    const response = yield* HttpClientRequest.post("/experimental/positronic/heartbeat/session/set").pipe(
      HttpClientRequest.jsonBody({ sessionID: config.sessionID, everyMs: config.everyMs, prompt: config.prompt }),
      Effect.flatMap(client),
    )
    // …
  }),
)

// …sessionGet, sessionPause, sessionResume, sessionClear, agentUpsert, agentGet,
// agentEnable, agentDisable, scratchGet, scratchSet, history, doctor…

export const heartbeat = Command.make("heartbeat", {
  // subcommand dispatch via Command.withSubcommands ou similar
}).pipe(Command.withSubcommands([sessionSet, sessionGet, /* … */]))
```

### §5.5 TUI

Rotas TUI em [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx):

- `/heartbeat` — split-pane responsivo; tabs `STATUS`, `LIFECYCLE`, `META`.
- `/heartbeat-agent` — inspector do agente ativo + edição de prompt/flags.
- `/heartbeat-doctor` — diff desired-state ↔ monitor row + ação `--fix`.

Keybinds em [`keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts):

- `Ctrl+Shift+H` → `/heartbeat` (paralelo ao `Ctrl+Shift+G` para `/goal-workshop`).
- `Ctrl+Shift+A` → `/heartbeat-agent`.
- `Ctrl+Shift+D` → `/heartbeat-doctor`.

### §5.6 Mock da rota TUI `/heartbeat`

```tsx
// heartbeat/layout.tsx (mock)
import { Card, StatusBadge, SectionHeader } from "../chrome"

export const HeartbeatRoute = ({ sessionID }: { sessionID: string }) => {
  const state = useHeartbeatState(sessionID)
  const tabs = useTabs(["STATUS", "LIFECYCLE", "META"])
  return (
    <SplitPane fallback={<CompactSummary {...state} />}>
      <Header>
        <SectionHeader title="Heartbeat" subtitle={state.summary} />
        <StatusBadge kind={state.state} />
      </Header>
      <Tabs value={tabs.value}>
        <TabPanel value="STATUS">
          <KeyValue rows={[
            ["Every", formatInterval(state.everyMs)],
            ["Next run", formatRelative(state.nextRunAt)],
            ["Last run", formatRelative(state.lastRunAt)],
            ["Last outcome", state.lastOutcome ?? "—"],
          ]} />
        </TabPanel>
        <TabPanel value="LIFECYCLE">
          <ActionList actions={[
            { key: "P", label: "Pause", disabled: state.state === "paused", run: () => heartbeat.sessionPause(sessionID) },
            { key: "R", label: "Resume", disabled: state.state === "active", run: () => heartbeat.sessionResume(sessionID) },
            { key: "C", label: "Clear", destructive: true, run: () => heartbeat.sessionClear(sessionID) },
          ]} />
        </TabPanel>
        <TabPanel value="META">
          <KeyValue rows={[
            ["Session", sessionID],
            ["Created", formatTimestamp(state.createdAt)],
            ["Updated", formatTimestamp(state.updatedAt)],
            ["Prompt", state.prompt],
          ]} />
        </TabPanel>
      </Tabs>
    </SplitPane>
  )
}
```

---

## §6. Plano faseado

### §6.1 F2.7 — `@positronic/heartbeat` skeleton

- Criar `packages/positronic-heartbeat/` com `schema.ts`, `paths.ts`, `store.ts`, `service.ts`.
- Capabilities `experimental.positronic.heartbeat.session.{set,get,clear,pause,resume}` e `.agent.{upsert,get,enable,disable}`.
- Slash `/heartbeat`, `/heartbeat-add`, `/heartbeat-pause` (apenas set / status / pause / resume / clear).
- CLI `opencode heartbeat {session,agent} {set,get,clear,pause,resume,upsert,enable,disable}`.
- Tabela SQLite `heartbeat_runs` com `status` (`succeeded`/`failed`/`skipped`/`silent`).
- ADR 0018 — Heartbeat aceita.
- Capability document gerado pelo `bun scripts/generate-capabilities-docs.ts`.

**Definition of Done:**
- 24+ testes unitários (mesmo padrão de `@positronic/schedule`).
- 1 integration test com `tick` determinístico.
- `positronic-typecheck.sh` 13/13 successful.
- Slash commands registrados em [`command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts).
- HTTP endpoints expostos em [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts).
- Handler HTTP com mapeamento `asHeartbeatError` para `HeartbeatError`.

### §6.2 F2.8 — Tick + idle detection + quiet contract

- Fibra `tick(now)` no `opencode serve` (em `runtime/heartbeat-runner.ts`).
- Sessão-busy check (Hermes pattern) e target-session-busy check (OpenClaw pattern).
- `NO_REPLY`/`HB_QUIET`/`HB_ALERT` parsing em [`quiet.ts`](../../../source/opencode/packages/positronic-heartbeat/src/quiet.ts).
- Config reload hot path (`recoverHeartbeats()`).
- `recoverHeartbeats()` reidrata monitores no startup.

**Definition of Done:**
- 2 integration tests: busy-defer, restart-resume (coalescência).
- `HEARTBEAT_OK` legacy aceito no início/fim (suprimido se reply ≤ 300 chars).
- Tick idempotente sob restart: simulação de kill mid-tick sem re-inject.

### §6.3 F2.9 — Agent-level polish

- `activeHours` com timezone (default = `America/Sao_Paulo`).
- `lightContext` / `isolatedSession` flags (lê ADR 0017).
- `target`/`to` resolution (usa `commands.ownerAllowFrom` do ADR 0017).
- Rate limit `30s` entre event turns + flood guard `5/60s`.

**Definition of Done:**
- 1 integration test por flag (`activeHours`, `lightContext`, `isolatedSession`, `target=owner`/`last`/`none`).
- Teste timezone explícito (resolver 09:00 America/Sao_Paulo).

### §6.4 F2.10 — Doctor + History + Scratch

- `opencode heartbeat doctor --fix` reconcilia desired-state ↔ monitor row.
- `opencode heartbeat history <scope> <refID> [--limit N]`.
- `opencode heartbeat scratch {get,set}` — scratch editável pelo agente via tool `heartbeat_scratch_set`.

**Definition of Done:**
- 1 integration test de doctor `--fix`.
- 1 integration test de scratch edit-then-read.
- Tool `heartbeat_scratch_set` disponível para o agente quando há heartbeat ativo no escopo.

### §6.5 F2.11 — TUI surface

- Rotas `/heartbeat`, `/heartbeat-agent`, `/heartbeat-doctor`.
- Visualização, edição, status e history.
- Wizard de criação (passo a passo para `every`, `prompt`, `target`, `activeHours`).
- Keybinds `Ctrl+Shift+H`/`Ctrl+Shift+A`/`Ctrl+Shift+D`.

**Definition of Done:**
- Smoke test TUI manual via `positronic/scripts/positronic-tui-smoke.sh` (a criar).
- Smoke test com sessão remota via `opencode token` (reuso do token flow ADR 0017).

---

## §7. Critérios de aceite transversais

| Critério | Como medir |
|---|---|
| Cobertura de testes | 24+ testes no package, todos passando |
| Typecheck | `bun typecheck` clean em todos os 13 pacotes Positronic + opencode + tui |
| Documentação regenerada | `bun scripts/generate-capabilities-docs.ts` sem diffs manuais |
| ADR aceita | ADR 0018 — Heartbeat publicada antes da F2.8 |
| Plano canônico | `POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md` versionado e linkado em ADR 0018 |
| Sem daemon paralelo | Nenhum processo novo além de `opencode serve` (ADR 0003) |
| Policy honored | `PolicyDecision` aplicado em todo turno de heartbeat (ADR 0011) |
| Sem fusão com `@positronic/schedule` | Storage e capabilities distintos; reuso só de padrão de I/O |

### §7.1 Matriz de cobertura de testes

| Componente | Teste | Cenário |
|---|---|---|
| `schema.test.ts` | `validateSessionHeartbeat` | happy path, prompt vazio, everyMs < 60_000, sessionID inválido |
| `schema.test.ts` | `validateAgentHeartbeat` | happy path, zero-window rejected, 24h accepted, timezone IANA |
| `store.test.ts` | `sessionSet + get` | round-trip, drift detection, concurrent set last-write-wins |
| `store.test.ts` | `agentUpsert + enable` | materialização a partir da config |
| `store.test.ts` | `history` | ordenação por `finished_at desc`, limite respeitado |
| `store.test.ts` | `markOrphanedRunsFailed` | restart mid-tick vira `failed` |
| `dispatcher.test.ts` | `tick - due` | empty due list, due sort |
| `dispatcher.test.ts` | `tick - busy-defer` | sessão busy → tick skipped + reschedule |
| `dispatcher.test.ts` | `tick - claim` | atomic, segundo caller recebe `null` |
| `dispatcher.test.ts` | `tick - inject` | injeta user-role com source marker |
| `dispatcher.test.ts` | `tick - record` | outcome → row em heartbeat_runs |
| `dispatcher.test.ts` | `tick - coalescência` | 5 janelas perdidas → 1 turno, não 5 |
| `dispatcher.test.ts` | `tick - nested-heartbeat-rejected` | depth > 1 → skip |
| `dispatcher.test.ts` | `tick - clock-injection-respected` | `Clock` injetado, não `Date.now()` |
| `dispatcher.test.ts` | `tick - provider-offline` | inject null → `failed` gracioso |
| `runner.test.ts` | `recoverHeartbeats` | ressincroniza sessões + agente, marca órfãos |
| `quiet.test.ts` | `classifyOutcome` | NO_REPLY, HB_QUIET, HB_ALERT, heartbeat_respond tool, texto puro, HEARTBEAT_OK legacy |
| `delivery.test.ts` | `resolveDeliveryTarget` | owner/last/none/<channel>; sem allow-from vira silent |
| `rate-limit.test.ts` | `checkRateLimit` | min-interval 30s, flood guard 5/60s |
| `policy-decision.test.ts` | `policyAwareHeartbeat` | allow/deny/ask-needs-approval |
| `service.test.ts` | `scratchSet` | size limit, scope validate, refID exists |
| `service.test.ts` | `doctor` | desired vs actual diff, fix aplica mudanças |
| `f2-heartbeat-integration.test.ts` | `e2e set-tick-record` | opencode serve real, run row finalizada |
| `f2-heartbeat-integration.test.ts` | `e2e restart-resume` | kill mid-tick → recover → continua |

**Total:** ≥ 24 testes unitários + 4 integration tests.

### §7.2 Plano de observabilidade

Logs estruturados em JSON (`$POSITRONIC_HOME/logs/heartbeat.jsonl`):

```jsonl
{"ts":1760000000000,"level":"info","event":"heartbeat.set","scope":"session","refID":"ses_123","everyMs":600000}
{"ts":1760000001000,"level":"info","event":"heartbeat.tick","scope":"session","refID":"ses_123","runID":"hb-uuid"}
{"ts":1760000002000,"level":"info","event":"heartbeat.outcome","runID":"hb-uuid","status":"silent","detail":"NO_REPLY"}
{"ts":1760000003000,"level":"info","event":"heartbeat.defer","scope":"session","refID":"ses_123","reason":"busy"}
{"ts":1760000004000,"level":"warn","event":"heartbeat.policy.deny","refID":"ses_123","reason":"forbidden"}
{"ts":1760000005000,"level":"warn","event":"heartbeat.rate-limit","scope":"agent","refID":"ops","reason":"flood-guard"}
{"ts":1760000006000,"level":"info","event":"heartbeat.doctor.applied","fixes":3}
```

Métricas in-memory (expostas via `experimental.positronic.heartbeat.metrics`):

- `ticks_total{scope,outcome}` (counter)
- `due_deferred_total{scope,reason}` (counter)
- `last_run_at_ms{scope,refID}` (gauge)
- `next_run_at_ms{scope,refID}` (gauge)

---

## §8. Riscos e alternativas rejeitadas

### §8.1 Riscos reais e mitigação

| Risco | Mitigação |
|---|---|
| Injeção duplicada após restart | `claim` transacional (mesma técnica de `claimDue`) |
| Backlog após offline longo | Coalescência: 1 turno por oco, sem backlog (já documentado em ADR 0010 §"Running") |
| Bypass de policy | Turno passa por `PolicyDecision` normal; ADR 0011 aplica |
| Custo (heartbeat 24/7 com LLM caro) | `lightContext` / `isolatedSession` / `prompt cache`; `every: "0m"` desliga cadência |
| Timezone bug em `activeHours` | Timezone explícito (default `America/Sao_Paulo`); resolvedor testado |
| Colisão entre slash session e slash agent | Namespace dedicado `/heartbeat-agent` evita ambiguidade |
| Scratch vira backdoor de prompt injection | `scratch` é read-only para o agente; escrita via `heartbeat_scratch_set` tool com policy gate |
| Heartbeat dispara skill `wake_session` que por sua vez cria outro heartbeat | Loop detection: `run.parent_run_id` referencia o originador; max depth = 1 |
| Doctor pode sobrescrever desired state legítimo | `doctor --fix` requer confirmação TUI; modo `report` é default |
| Tool `heartbeat_scratch_set` vira exfiltração | Tamanho máximo 64 KB; rate limit por agente; policy gate obrigatório |

### §8.2 Modelo de ameaça (threat model)

| Ameaça | Vetor | Mitigação |
|---|---|---|
| Heartbeat prompt injection (operador malicioso) | Slash prompt malicioso vira diretriz recorrente | Slash `session-set` é operator-only (gate `Authn.requireOperator`); auditoria em `audit.jsonl` |
| Heartbeat scratch injection (agente) | Agente escreve scratch que vira instrução em próximo tick | Tool `heartbeat_scratch_set` passa por `PolicyDecision`; tamanho max 64 KB; auditoria |
| Rate-limit bypass | Heartbeat spawna múltiplos turnos via skill | Loop detection (`parent_run_id`); max depth 1; rate limit global por agente |
| Restart exhaustion | Restart mid-tick repetido causa infinite re-injects | `markOrphanedRunsFailed(now)` após 30 min sem `finished_at`; cooldown |
| Config drift | `agents.entries.<id>.heartbeat` editado sem reload | `doctor` detecta drift; auto-reload no startup |
| Clock injection | Skill avança clock fake para "pular" cooldown | `Clock` é injetado via `Clock.Clock`; testes verificam injection |

### §8.3 Alternativas rejeitadas

- **Daemon próprio `positronic-heartbeatd`** — rejeitado por ADR 0003. Toda a fibra vive no `opencode serve`.
- **Reusar `@positronic/schedule` para heartbeat** — rejeitado. Semântica diverge (turno injetado vs trigger externo); armazenamento e `claim` são reusados, mas o service é distinto.
- **Sistema global de `cron` no `opencode serve`** — rejeitado. Schedules já modelam essa intenção com triggers; heartbeat é complemento, não substituto.
- **Watcher baseado em `fs.watch`** — rejeitado. Releitura a cada turno (já padrão ADR 0017) é hot-reload determinístico sem loop.
- **Hermes-only ou OpenClaw-only** — rejeitado. Perderíamos um dos dois casos. Vamos ter ambos os escopos (session + agent).
- **Heartbeat como capability do `@positronic/schedule`** — rejeitado. Namespace separado `experimental.positronic.heartbeat.*` isola responsabilidade e evita acoplamento conceitual entre "prompt recorrente" e "trigger externo".
- **Heartbeat como daemon externo (cron do sistema)** — rejeitado. ADR 0003 veda daemon paralelo; crontab do sistema operacional contorna o controle Positronic.

---

## §9. Consequências

### §9.1 Positivas

- Operador consegue manter vigilância proativa em sessões de longa duração sem polling humano constante.
- Status importa progresso de CI/PRs/deploys/etc sem criar threads adicionais.
- `@positronic/heartbeat` reusa infraestrutura de `@positronic/schedule` (claim, store, schema) sem fundir semânticas.
- Hot-reload determinístico compatível com ADR 0017 (sem watcher paralelo).
- Surface TUI integra com chrome compartilhado (mesmo padrão de Goals/Skills).

### §9.2 Trade-offs aceitos

- Default agent-heartbeat é `30m`; operador que prefira silêncio deve setar `every: "0m"` (mesmo padrão OpenClaw).
- Sessão-heartbeat é opt-in (comando explícito); default silencioso para não poluir conversas.
- Doctor só reconcilia monitor row ↔ desired-state; não toca na config Positronic.
- `scratch` é editável pelo agente via tool; policy gate aplica, mas operador deve revisar periodicamente.

### §9.3 Abertos para ADR 0018

- `HeartbeatError.reason` deve incluir `outside-active-hours`? **Resposta aceita** antes da F2.7 — **sim** (já incluído).
- `target: "last"` segue a última conversa (incluindo grupos)? **Resposta aceita** antes da F2.9 — segue a última conversa incluindo grupos, com mesmo gate de policy.
- `scratch` tem rate limit? **Resposta aceita** antes da F2.10 — **sim**, 1 write por minuto por `(scope, refID)`; escritura adicional vira `HeartbeatError.busy`.

---

## §10. Critérios de revisão

| Verificação | Comando |
|---|---|
| Typecheck full | `./positronic/scripts/positronic-typecheck.sh` |
| Tests do package | `cd source/opencode/packages/positronic-heartbeat && bun test` |
| Integration tests | `cd source/opencode/packages/opencode && bun test test/f2-heartbeat-integration.test.ts` |
| Capability doc regenerado | `cd source/opencode && bun scripts/generate-capabilities-docs.ts` |
| ADR linkada | `positronic/docs/decisions/README.md` atualizado com linha de ADR 0018 |
| Push submódulo + superproject | seguir AGENTS.md (push em submódulo `main:fork-tracking-main`, depois bump gitlink no superproject `main`) |

### §10.1 Checklist de revisão pré-merge

- [ ] `bun --version` no checkout alvo é compatível com a versão exigida pelo projeto.
- [ ] `./positronic/scripts/positronic-typecheck.sh` retorna `13/13 successful`.
- [ ] `bun test` em `packages/positronic-heartbeat` retorna **≥ 24 testes passing** e 0 failing.
- [ ] `bun test` em `packages/positronic-schedule` (smoke test de regressão) continua passando — **sem mudanças** neste pacote.
- [ ] `bun test test/f2-heartbeat-integration.test.ts` retorna 4/4 passing.
- [ ] ADR 0018 — Heartbeat publicada em `positronic/docs/decisions/` e linkada em `README.md`.
- [ ] Capability document `heartbeat.md` regenerado sem diffs manuais.
- [ ] Nenhum import cruzado entre `packages/positronic-heartbeat` e `packages/positronic-schedule` (verificado com `Grep "positronic-schedule" source/opencode/packages/positronic-heartbeat/`).
- [ ] Slash commands `/heartbeat*` aparecem no completer `/` da TUI (smoke test manual).
- [ ] Doctor detecta drift quando `agents.entries.<id>.heartbeat` é editado à mão sem reload.
- [ ] Restart mid-tick vira row com `status='failed'` e `detail='interrupted'` (verificado em integration test).
- [ ] `audit.jsonl` registra toda mutação operator-only (verificado com `tail` da fixture).
- [ ] Nenhum daemon novo em `ps aux | grep positronic` (verificado via smoke test).

---

## §11. Próximos passos

1. **Aprovar** esta proposta como **ADR 0018 — Heartbeat** (`positronic/docs/decisions/0018-heartbeat.md`).
2. **Criar** o skeleton `@positronic/heartbeat` (F2.7).
3. **Atualizar** [`schedule.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/schedule.txt) e variantes para mencionar `/heartbeat` como caminho "keep an eye on X while we work" (companion, não substituto).
4. **Implementar** F2.7 → F2.11 incrementalmente, com smoke test TUI em cada fase.
5. **Abrir** o PR para `main` apenas após F2.11 green (mesma convenção do `POSITRONIC_F0_EXECUTION_PLAN`).

### §11.1 Estratégia de rollout

**Fase 0 — validação interna (F2.7 → F2.8).**
- Implementação isolada; não ativa cadence para usuários finais.
- Default agent-heartbeat desabilitado (`every: "0m"`) até F2.9.
- Operador que quiser experimentar usa `/heartbeat-add` em sessão específica.

**Fase 1 — opt-in controlado (F2.9 → F2.10).**
- Ativação por flag de feature: `experimental.positronic.heartbeat.enabled`.
- Doctor expõe divergências como warnings, não como erro bloqueante.
- Logs detalhados em `$POSITRONIC_HOME/logs/heartbeat.jsonl` para auditoria.

**Fase 2 — TUI + defaults (F2.11).**
- Wizard TUI facilita criação; keybinds adicionados.
- Default agent-heartbeat **permanece desabilitado** até decisão explícita em ADR 0019 (que pode ou não ativar `every: "30m"` global).

**Fase 3 — default opcional.**
- ADR 0019 (a criar pós-F2.11) decide se ativa default `30m` ou exige opt-in permanente.
- Default OpenClaw é `30m` (mas só com autenticação não-Anthropic); replicamos essa escolha por default só se ADR 0019 aceitar.

### §11.2 Dependências externas

- **Nenhuma.** Heartbeat não depende de nenhum package Positronic externo além de `@effect/*` e `@opencode-ai/*` (já no monorepo).
- **Integração opcional** com `@positronic/dream` (ADR 0015) pode ser adicionada em ADR futuro para que o agente use o scratch de heartbeat para sugerir skill candidates ao Workshop — fora do escopo desta entrega.

---

## §12. Referências

- [Hermes `/heartbeat` (Session Heartbeats)](https://hermes-agent.nousresearch.com/docs/user-guide/features/heartbeat)
- [OpenClaw Heartbeat (Automation)](https://docs.openclaw.ai/gateway/heartbeat)
- [OpenClaw Personal Assistant setup (cadence default, scratch, isolatedSession)](https://docs.openclaw.ai/start/openclaw.md)
- [OpenClaw `HEARTBEAT.md` guide](https://launchmyopenclaw.com/openclaw-heartbeat-guide/)
- ADR 0003, 0005, 0006, 0010, 0011, 0012, 0017 (listados no §0)
- `packages/positronic-schedule/src/{store,dispatcher,service}.ts` (paradigma de claim/storage reusado)
- `packages/tui/src/feature-plugins/positronic/goals/` (paralelo de UI)
- `positronic/docs/plans/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md` (referência de formato)

---

## §13. Apêndice: exemplos completos

### §13.1 Sessão típica — operador cria heartbeat

```bash
# Operador em conversa TUI, slash /heartbeat-add every 15m "Check CI for PR #1234"
# Slash parsed → TuiPluginApi.request → POST /experimental/positronic/heartbeat/session/set

$ opencode heartbeat session set ses_abc123 every 15m "Check CI for PR #1234"
{
  "scope": "session",
  "sessionID": "ses_abc123",
  "everyMs": 900000,
  "prompt": "Check CI for PR #1234",
  "state": "active",
  "createdAt": 1760000000000,
  "updatedAt": 1760000000000,
  "nextRunAt": 1760000900000
}
```

### §13.2 Sessão típica — operator pausa heartbeat

```bash
$ opencode heartbeat session pause ses_abc123
{
  "scope": "session",
  "sessionID": "ses_abc123",
  "everyMs": 900000,
  "state": "paused",
  "nextRunAt": 1760000900000   # preservado; tick não vai rodar enquanto paused
}
```

### §13.3 Sessão típica — agent com activeHours e target=owner

```bash
$ opencode heartbeat agent upsert ops \
    --every 30m \
    --prompt "Review overnight alerts" \
    --target owner \
    --active-hours "08:00".."22:00" \
    --tz "America/Sao_Paulo"
{
  "scope": "agent",
  "agentID": "ops",
  "everyMs": 1800000,
  "prompt": "Review overnight alerts",
  "state": "active",
  "lightContext": false,
  "isolatedSession": false,
  "target": "owner",
  "to": null,
  "activeHours": {
    "start": "08:00",
    "end": "22:00",
    "timezone": "America/Sao_Paulo"
  },
  "nextRunAt": 1760001800000
}
```

### §13.4 Sessão típica — heartbeat dispara e agente responde NO_REPLY

```text
[Heartbeat — recurring instruction, fires every 15m]
Heartbeat: Check CI for PR #1234

[model output]
NO_REPLY

[record]
{
  "runID": "hb-7f3a",
  "scope": "session",
  "refID": "ses_abc123",
  "status": "silent",
  "delivery": "idle",
  "detail": "NO_REPLY"
}
```

### §13.5 Sessão típica — heartbeat dispara e agente envia alerta

```text
[Heartbeat — recurring instruction, fires every 30m]
Heartbeat: Review overnight alerts

[model output]
[tool_call] heartbeat_respond({ notify: true, text: "Alert: 3 critical deploys failed overnight" })

[record + delivery]
{
  "runID": "hb-8b1c",
  "scope": "agent",
  "refID": "ops",
  "status": "alert",
  "delivery": "telegram:123456789",
  "detail": "heartbeat_respond(notify:true)"
}
```

### §13.6 Sessão típica — agent faz doctor

```bash
$ opencode heartbeat doctor
{
  "divergences": [
    {
      "refID": "ops",
      "field": "everyMs",
      "desired": 1800000,
      "actual": 3600000,
      "severity": "warn"
    }
  ],
  "fixesAvailable": 1
}

$ opencode heartbeat doctor --fix
{
  "applied": 1,
  "details": [
    { "refID": "ops", "field": "everyMs", "oldValue": 3600000, "newValue": 1800000 }
  ]
}
```

### §13.7 Sessão típica — restart mid-tick

```text
[tick at t=1000]
  due = [{ refID: "ses_abc123", everyMs: 900000, prompt: "..." }]
  dispatchOne:
    idle check → OK
    claim (tx) → INSERT heartbeat_runs (run_id='hb-9c2d', status='running', started_at=1000)
    inject user-role prompt
    ⏰ PROCESS KILLED at t=1001 (before run completes)

[restart at t=2000]
  recoverHeartbeats:
      SELECT WHERE status='running' AND finished_at IS NULL
      UPDATE heartbeat_runs SET status='failed', finished_at=2000, detail='interrupted'
      Heartbeat-sessions.last_run_at = 1000 (preserved)

[tick at t=2100]
  due = [{ refID: "ses_abc123", everyMs: 900000, prompt: "..." }]
  → fire normally
```

---

## §14. Glossário

| Termo | Definição |
|---|---|
| **Heartbeat** | Diretriz recorrente de prompt ligada a um escopo (sessão ou agente) |
| **Session heartbeat** | Heartbeat ligado a uma `sessionID` específica (Hermes-style) |
| **Agent heartbeat** | Heartbeat ligado a uma instância de agente (OpenClaw-style) |
| **Tick** | Uma iteração da fibra `Heartbeat.tick(now)` que descobre e processa heartbeats vencidos |
| **Coalescência** | Comportamento em que múltiplos ticks perdidos viram **um** único turno |
| **Idle-only inject** | Injeta turno user-role **apenas** se a sessão está idle e fila vazia |
| **Quiet marker** | Token (`NO_REPLY`/`HB_QUIET`/`HB_ALERT`) que controla delivery |
| **Scratch** | Bloco editável pelo agente que serve de contexto leve para o heartbeat |
| **Doctor** | Reconciliador desired-state ↔ monitor row |
| **Monitor row** | Linha materializada em `heartbeat_agents` que persiste desired-state |
| **Desired state** | Configuração do agente em `agents.entries.<id>.heartbeat` |
| **Loop detection** | Mecanismo que impede heartbeat criar heartbeat filho via skill |
| **`parent_run_id`** | Referência ao run originador, habilita loop detection |
| **Restart resilience** | Capacidade de sobreviver a kill mid-tick sem re-inject duplicado |