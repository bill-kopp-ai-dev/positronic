# Architecture — alternative-positronic

- **Version:** 0.2 (F1 implementation status)
- **Date:** 2026-09-18
- **Status:** F1.1--F1.7 implemented; F1.8 is pending V2 runtime integration
- **Companions:** All ADRs in `docs/decisions/`

## 1. Topologia

```text
                        Operator (humano)
                             │
                             ▼  (TUI / Web / Slack)
                   ┌─────────────────────┐
                    │ OpenCode TUI / CLI  │
                    │ (Positronic CLI)    │
                   └──────────┬──────────┘
                              │  HTTP/SSE
                              ▼
                   ┌─────────────────────┐
                    │   opencode serve    │
                    │   (V2; F1.8 pend.)  │
                   └──────────┬──────────┘
                              │
            ┌─────────────────┼─────────────────┐
            │                 │                 │
            ▼                 ▼                 ▼
      @positronic/*    @opencode-ai/*    F2 packages
      (V1 AppLayer)    (preservado)      (a implementar)
            │                 │                 │
            └─────────────────┼─────────────────┘
                              │
                              ▼
                   ┌─────────────────────┐
                   │   Storage           │
                   │   $POSITRONIC_HOME/ │
                    │   <project>/.posit/ │
                    │   F2: Graphify       │
                   └─────────────────────┘
```

Estado da topologia:
- **Sem daemon próprio** (`positronicd`) — extendemos `opencode serve` existente
- **TUI overlay e rotas HTTP Positronic ainda não existem** — actions HTTP/tools V2 são F1.8; painéis TUI são pendência explícita do DoD F1 e consolidação F2
- Os seis packages F1 estão no `AppLayer` legado e expostos pelos subcomandos CLI.
- `opencode serve` usa o grafo V2 e ainda não consome policy, global-agent, goals ou dispatcher de schedules. F1.8 elimina essa separação.

## 2. Ownership matrix

| Concern | Owner | Status |
|---|---|---|
| Agent runtime | `opencode serve` V2 | upstream; Positronic integration pending F1.8 |
| Projects registry | `@positronic/projects` | service + CLI implemented |
| Journal | `@positronic/journal` | service + CLI implemented |
| Goals | `@positronic/goal` | store + CLI implemented; context/usage V2 pending |
| Schedules | `@positronic/schedule` | store + CLI implemented; dispatcher pending F1.8 |
| Capabilities/policy | `@positronic/policy-hierarchy` | legacy `PermissionV1` dispatcher implemented; V2 pending |
| Global identity | `@positronic/global-agent` | context builder implemented; V2 source pending |
| MCP lifecycle, memory, skills, TUI | F2 packages | not implemented |

## 3. Storage map

### Global (`$POSITRONIC_HOME`)

```text
$POSITRONIC_HOME/
├── identity/
│   ├── SOUL.md                      # agent persona
│   └── USER.md                      # operator preferences
├── goals/<sessionID>.json             # durable goal shards
├── journals/
│   └── <projectKey>/JOURNAL.md       # daemon-managed markdown
├── schedules/
│   ├── <schedule-name>.md            # canonical definition
│   └── schedules.sqlite              # index and run history
├── logs/
│   └── audit.jsonl                   # authorization audit (V1 dispatcher)
└── policy.json                        # optional global policy
```

### Per-project (`<projectPath>/.positronic/`)

```text
<projectPath>/.positronic/
├── project.json                      # schemaVersion + displayName
├── PROJECT.md                        # durable project instructions
├── policy.json                       # per-project permission override
└── state.sqlite                      # journal index (`journal_entries`, `journal_metadata`)
```

### Paths resolvers

```ts
$POSITRONIC_HOME     → $HOME/.positronic                 (default)
$POSITRONIC_PROJECTS → $HOME/Projects                    (default)
$POSITRONIC_PROJECTS/Projects/<name>/ → project capsule
$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md → journal (positronic-dev ADR 0010)
```

## 4. Capabilities F1

As capabilities são contratos TSDoc gerados em [`docs/capabilities/`](./capabilities/). Elas ainda não são tools nem rotas HTTP V2 registradas. F1.8 deve conectá-las ao runtime de `opencode serve` com o enforcement de policy correspondente.

Exemplo:
- Registry: `experimental.positronic.project.list`
- Slash: `/projects` (TUI prompt)
- Doc: "the `project.list` capability"

### `project.*`

- `project.list` — enumera registry
- `project.info` — lê PROJECT.md + metadata
- `project.open` — bind active context
- `project.close` — detach context
- `project.create` — cria nova Context Capsule

### `project.journal.*`

- `project.journal.read` — lê JOURNAL.md (filtrado)
- `project.journal.append` — append entry

### `goal.*`

- `goal.create` / `goal.edit` / `goal.pause` / `goal.resume` / `goal.clear` (operator-only)
- `goal.complete` / `goal.block` (agent-only, via policy)
- `goal.read` (disponível ao service; auto-injeção V2 pendente)

### `schedule.*`

- `schedule.create` / `schedule.list` / `schedule.get` (operator-only)
- `schedule.pause` / `schedule.resume` / `schedule.delete` (operator-only)
- `schedule.history` (operator-only)

## 5. Server routes

Nenhuma rota `/experimental/positronic/*` está implementada. A tabela acima era arquitetura alvo e foi removida para não representar contratos inexistentes. F1.8 define e testa as rotas/actions V2 necessárias para projects, journal, goals e schedules; MCP e memory continuam F2.

## 6. TUI e slash commands

Os templates slash F1 existem, mas dependem de capabilities que ainda não são tools V2. Os subcomandos `opencode projects`, `journal`, `goal` e `schedule` são a interface funcional atual. ProjectBrowser, JournalViewer, GoalPanel e ScheduleManager não foram implementados.

## 7. Authority path

```text
agent / human UI / Skill-orchestrated request / MCP request
                          │
                          ▼
                capability interface
                          │
                          ▼
              @positronic/policy-hierarchy
                          │
                          ▼
                  broker / service
                          │
                          ▼
         Linux / Docker / external service
```

No `PermissionV1`, `@positronic/policy-hierarchy` aplica a chain `deny > allow > ask > inherit`. F1.8 deve preservar essa propriedade no `PermissionV2`; até então, o caminho V2 não a consulta.

## 8. Bootstrapping

```bash
# 1. Setup local (idempotente)
./positronic/scripts/positronic-setup-fork.sh

# 2. Validar fork idêntico
cd source/opencode && bun install && bun run check

# 3. Sync sob demanda
./positronic/scripts/positronic-sync-upstream.sh

# 4. Usar os serviços F1 implementados
opencode projects list
opencode journal read <project>
opencode goal status --session <session-id>
opencode schedule list
```

## 9. Status: F1

| Componente | Status |
|---|---|
| Fork synced | ✅ clone upstream existe |
| ADRs assinados | ✅ 12 ADRs (0001-0012) |
| Sync infra | ✅ 4 scripts |
| Docs fundacionais | ✅ AGENTS.md, ARCHITECTURE.md, plans e capabilities F1 |
| Config | ✅ opencode.jsonc com bloco experimental.positronic |
| CI sanity | ✅ check.yml com drift alert |
| Pacotes F1 | ✅ projects, journal, goal, schedule, policy-hierarchy e global-agent |
| Runtime V2 / `opencode serve` | ⏳ F1.8 bloqueadora |
| HTTP e TUI Positronic | ⏳ não implementados |
| Reuso de forks maduros | ✅ referência conceitual em goal/schedule; F2 (memory) pendente |
| Distribution / installer | ⏸️ F3 |
| Marketplace / registry | ⏸️ F3 |

Para o quadro completo das fases e features, ver `docs/plans/README.md`.
