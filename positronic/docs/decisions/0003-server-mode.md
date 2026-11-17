# ADR 0003 — Server mode over separate daemon

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) estabelece a execução nativa do servidor e da TUI em máquina local ou VPS. A autoridade de `opencode serve` definida aqui permanece.

- **Status:** Accepted (F0)
- **Date:** 2026-09-18
- **Phase:** F0
- **Deciders:** operador + agente
- **Companions:** [ADR 0001](./0001-fork-strategy.md), positronic-dev architecture §6

## Context

O OpenCode já expõe um servidor HTTP completo via `opencode serve` (porta 4096 default) com:
- Hono router + Hono OpenAPI
- SSE event streams
- x-opencode-directory header para multi-instance
- Web UI opcional (`opencode web`)
- TUI conecta via in-memory worker OU HTTP

**positronic-dev optou por daemon próprio (`positronicd`)** com Unix socket, IPC próprio, autoridade explícita. Argumentos:
- Ownership claro de runtime state
- Reconnect robusto via cursor/snapshot
- Separação entre TUI client e autoridade

**Alternativa-positronic decide diferente**: estender `opencode serve` em vez de criar daemon paralelo.

## Decision

### 1. ADOPT `opencode serve` extended como daemon authority

`alternative-positronic` **NÃO cria** um daemon separado. Em vez disso:

- Adiciona rotas REST/WS ao Hono router existente em `packages/server/`
- Adiciona Effect services em `packages/core/` que ficam expostas via `experimental.positronic`
- TUI conecta via HTTP/SSE (igual ao OpenCode padrão)
- Cliente web consome as mesmas rotas

### 2. Rotas novas adicionadas ao Hono router

```
GET  /experimental/positronic/projects                    # project.list
GET  /experimental/positronic/projects/:key              # project.info
POST /experimental/positronic/projects                    # project.create
GET  /experimental/positronic/projects/:key/journal       # journal.read
POST /experimental/positronic/projects/:key/journal       # journal.append

GET  /experimental/positronic/projects/:key/goals         # goal.list
POST /experimental/positronic/projects/:key/goals         # goal.create
PATCH /experimental/positronic/projects/:key/goals/:id    # goal.update/edit/pause/resume/clear

GET  /experimental/positronic/projects/:key/schedules     # schedule.list
POST /experimental/positronic/projects/:key/schedules     # schedule.create
DELETE /experimental/positronic/projects/:key/schedules/:id  # schedule.delete

GET  /experimental/positronic/mcp                         # mcp.list
POST /experimental/positronic/mcp/:name/activate          # mcp.activate
POST /experimental/positronic/mcp/:name/deactivate        # mcp.deactivate

GET  /experimental/positronic/memory/query               # memory.retrieve
POST /experimental/positronic/memory/upsert               # memory.upsert
```

Todas sob prefix `/experimental/positronic/` para clareza e eventual promoção a `/positronic/` quando maduro.

### 3. Storage — extende o que já existe

OpenCode já usa:
- `<cwd>/.opencode/` SQLite local (per-project)
- `~/.local/share/opencode/` SQLite global

**Reuso:** adicionar tabelas aos mesmos DBs:
- Global DB: `goal` (cross-project), `schedule_run` history, `memory_node` (global scope), `memory_edge` (global scope)
- Local DB: `goal_session_link`, `schedule`, `journal_index`, `memory_node` (project scope), `memory_edge` (project scope)

Sem DB novo — apenas `CREATE TABLE` migrations adicionais.

### 4. Por que NÃO criar daemon separado

**Razões:**
1. **Zero overhead operacional** — sem processo extra, sem supervisord, sem systemd unit
2. **Compatibilidade total** com plugins, web UI, Slack integration, ACP do OpenCode
3. **Effect nativo** — `opencode serve` já é Effect-based, podemos reusar `LayerNode`, `InstanceState`, etc.
4. **Reconnect já existe** — SSE events + cursor replay já implementado no upstream
5. **Menos código para manter** — não reinventamos HTTP routing, JSON serialization, error handling

**Custo:** autoridade compartilhada com OpenCode core (não somos donos exclusivos). Mitigação: nossas capabilities (`project.*`, `journal.*`, `goal.*`, `schedule.*`, `mcp.*`, `memory.*`) são registradas com namespace prefix e ficam isoladas.

### 5. Headless mode

`opencode serve --headless` (flag nova) — nosso fork pode adicionar:
- TUI conecta via HTTP ao invés de in-memory worker
- Permite TUI remota (TUI em uma máquina, server em outra)
- Necessário para deployment em VPS/NAS sem GUI

Já temos isso parcialmente no upstream (`--port`, `--hostname`). Vamos estender com `--positronic-headless` que:
- Desabilita TUI auto-launch
- Habilita HTTP only
- Carrega flag `experimental.positronic` automaticamente

## Consequences

**Positivas**
- Zero processo extra
- Compatibilidade com ecossistema OpenCode preservada
- TUI remota possível (VPS/NAS)
- Effect services reusados diretamente
- Storage reusa SQLite existente

**Negativas**
- Sem autoridade exclusiva — nossos capabilities convivem com OpenCode core
- Web UI padrão do OpenCode pode mostrar features conflitantes — mitigação: tema/feature flag
- Reconnect de SSE já funciona mas pode ter quirks para nosso modelo de projeto

**Risco operacional**
- Se OpenCode upstream mudar significativamente o Hono router ou SSE handling, quebramos
- Mitigação: API surface isolada em `/experimental/positronic/` permite reescrita se necessário

## Alternatives Considered

- **Daemon próprio `positronicd`** (positronic-dev) — rejeitado: 6+ meses de trabalho em daemon/Socket/IPC já existe no OpenCode
- **Sidecar process** (binário separado que fala HTTP) — rejeitado: complexidade operacional
- **Plugin mode puro** (npm plugin carregado pelo OpenCode) — parcialmente considerado: usaríamos para features opt-in mas core nosso fica no server

## References

- OpenCode upstream `packages/opencode/src/server/` — Hono router existente
- OpenCode upstream `packages/opencode/src/cli/cmd/serve.ts` — entry point do serve
- positronic-dev `docs/architecture/POSITRONIC_PROJECT_REFERENCE_v2.0.md` §6 Daemon Protocol — contraste
- positronic-dev `docs/decisions/0009-pty-backend.md` — exemplo de como positronic-dev fechou decisão similar
