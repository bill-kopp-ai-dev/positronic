# Plano F2 — MCP Docker + Skills Workshop + Memory Graphify + Global Agent completo + TUI Routes

- **Status:** concluída — F2.1--F2.7 concluídas
- **Date:** 2026-09-18
- **Phase:** F2
- **Depends:** F1 completa

## Goal

Robustez e features "agent-resident": MCP Docker gerenciado, Skills Workshop, memory declarativa via Graphify, Global Agent completo (daemon unificado), TUI estendido com Memory Explorer.

## Quick start

```bash
# Em ~/.bashrc ou ~/.zshrc, adicione o alias:
alias positronic='opencode'

# Após F2.7, isto vira o entry point canônico:
positronic projects list
positronic journal append demo -b "ship it"
positronic goal create demo --session ses_001 --objective "..."
positronic schedule add poll --cron "*/5 * * * *" --trigger notify_only --prompt "ping"
# (sem subcomando = sobe a TUI com painéis /projects, /journal, /goal, /schedule, /mcp, /workshop, /memory, /agent)
positronic
```

O binário continua sendo `opencode` (build do fork `anomalyco/opencode`); o alias é apenas conveniência para destacar a voz Positronic no shell do operador. Não há plano para um binário `<positronic>` separado — toda integração passa pelo `opencode serve` estendido (ADR 0003).

## Filosofia

- **MCP Docker-first** — toda integração nova roda em container (ADR 0004)
- **Skills com gate humano** — workshop staging area; nunca auto-promove a registry
- **Graphify como memória declarativa** — divergimos de positronic-dev (ADR 0002); SQLite + FTS5 apenas como fallback
- **Dream system é background loop** — consolidação periódica, não intervenção
- **Multi-interface unificada** — TUI, Web, Mobile compartilham mesmo daemon (F2.6)

## Cherry-pick map

| Pacote novo | Fork/plugin fonte | Fase |
|---|---|---|
| `@positronic/mcp-docker` | próprio (Container Broker + manifests JSON, ADR 0004) | F2 |
| `@positronic/skill-workshop` | próprio (estende `skill` discovery do OpenCode) | F2 |
| `@positronic/memory-graphify` | embed patterns de [`code3hr/cyxcode`](https://github.com/code3hr/cyxcode) (19⭐ MIT) — `/remember`, `/dream`, recall, drift detection | F2 |
| `@positronic/memory-explorer` | próprio (TUI route) | F2 |
| `@positronic/global-agent` (completo) | mesma inspiração de F1.6 + WebSocket bridge + bearer tokens | F2 |

(Continuações de F1: skeleton do global-agent é completado em F2.6.)

## Entregas F2

### F2.1 — MCP Docker (`@positronic/mcp-docker`)

**Estado:** concluída. Registry JSON com imagens pinned por digest, ativações por
projeto, broker com argumentos Docker estruturados, CLI `mcp-docker` e injeção
de MCPs ativos no contexto upstream.

- `ContainerBroker` (Drizzle-style service, único caller de Docker CLI)
- Manifest registry em `$POSITRONIC_HOME/mcp/registry.json`
- Per-project activation em `<projectPath>/.positronic/mcp.json`
- Capabilities: `mcp.*`, `docker.*` (todas operator-only)
- Tool descriptions filtradas por projeto ativo
- Capabilities `docker.pull/up/down/logs`

### F2.2 — Skills Workshop (`@positronic/skill-workshop`)

**Estado:** concluída. Propostas ficam em staging por agente, passam por
aprovação/rejeição atômica e apenas skills aprovadas participam do discovery.

- Estende `Skill.Service` upstream
- Staging area: `$POSITRONIC_HOME/agents/<id>/workshop/`
- Capabilities:
  - `skill.workshop.propose` (agent)
  - `skill.workshop.list/inspect/approve/reject` (operator-only)
- Approval workflow: agent → staging → operator → registry
- Approved skills em `$POSITRONIC_HOME/skills/` ou `<projectPath>/.positronic/skills/`

### F2.3 — Memory Graphify (`@positronic/memory-graphify`)

**Estado:** concluída. Memory graph declarativa com grafos `graph.json`
compatíveis com Graphify por contexto, isolamento global/projeto/sessão,
limite de contextos e fallback SQLite+FTS5.

- Interface `MemoryGraph` (retrieve/upsert/delete/traverse)
- `GraphifyAdapter` (backend primário)
- `SqliteAdapter` (fallback)
- Config: `experimental.positronic.memory.backend = "graphify" | "sqlite"`
- Multi-context: 1 graph por projeto + 1 global
- `GRAPHIFY_MAX_CONTEXTS=16` default

### F2.4 — Dream System

**Estado:** concluida. Loop scoped por instancia, consolidacao LLM com fallback
local, escrita declarativa em MemoryGraph, sinais staged para o Workshop,
sugestoes cross-project e status duravel em CLI/HTTP para a superficie TUI.

- Background loop (a cada N horas)
- Pipeline: sessions antigas → LLM summary → entity extraction → graph write
- Detecção de fricção repetida → sinaliza skill workshop
- Detecção de padrões cross-project → sugere promoção a global
- Status surface em TUI (`/dream status`)

### F2.5 — Memory Explorer (`@positronic/memory-explorer`)

**Estado:** concluida. View-model read-only sobre `MemoryGraph` com grafo,
lista, timeline, busca, expansao de vizinhos no contexto isolado e prompt
explicito para discutir o no selecionado. A rota TUI `/memory` abre no projeto
atual e alterna os scopes global/projeto/sessao.

- TUI route `/memory/<scope>` — Graph view, List view, Timeline
- Neighbor expansion
- Search
- "Ask agent about this node"

### F2.6 — Global Agent completo (`@positronic/global-agent`)

**Estado:** concluida. `opencode serve` permanece a autoridade unica para TUI,
Web e clientes remotos; SOUL e relido a cada turno, edicoes autenticadas geram
snapshot versionado e o acesso remoto usa bearer tokens com hash persistido,
rate limit por token e auditoria metadata-only.

Complementa o skeleton de F1.6 com:
- **Daemon TUI/Web/Mobile unificado**:
  - TUI cliente conecta via WebSocket ao `opencode serve`
  - Web UI herdada do upstream com features positronic expostas
  - Mobile-friendly (PWA-ready)
- **Authorization surface**:
  - `alternative-positronic token create` / `revoke` / `list`
  - Bearer tokens com rate limiting
  - Audit log de acessos remotos
- **SOUL.md runtime**:
  - Carregado em toda conversa (não só setup)
  - Watch para hot-reload (mudou SOUL.md → reativa sem restart)
  - Versionamento básico em `$POSITRONIC_HOME/identity/`
- Capabilities:
  - `agent.identity.read` (auto-injected, exibe SOUL)
  - `agent.identity.edit` (operator-only)

### F2.7 — TUI routes consolidadas

**Estado:** concluída. As superfícies operacionais foram consolidadas nas rotas
`/projects`, `/journal`, `/goal`, `/schedule`, `/mcp`, `/workshop`, `/memory`
e `/agent`, com atalhos globais Ctrl+Shift+P/J/G/S/M/K/E/A.

- `/projects` (F1)
- `/journal` (F1)
- `/goal` (F1)
- `/schedule` (F1)
- `/mcp` (F2.1)
- `/workshop` (F2.2)
- `/memory` (F2.5)
- `/agent` (F2.6)
- Keybindings finais: Ctrl+Shift+P/J/G/S/M/K/E/A

## Definition of Done (F2)

- [ ] 5 packages novos operacionais: mcp-docker, skill-workshop, memory-graphify, memory-explorer, global-agent (completo)
- [ ] Container Broker funcionando com pelo menos 2 MCPs reais (github + filesystem)
- [ ] Skill Workshop com pelo menos 1 skill aprovada end-to-end
- [ ] Graphify rodando com pelo menos 1 context populado
- [ ] Dream System detectando pelo menos 1 padrão em projeto demo
- [ ] TUI Memory Explorer navegável
- [ ] Global Agent daemon TUI/Web unificado funcional
- [ ] Audit log captura capabilities `docker.*`, `mcp.*`, `memory.*` (continuação de F1.5)
- [ ] `bun run check` verde em todos packages
- [ ] ADRs publicados para cada package/conceito principal (numeração contínua)

## Riscos / Pendências

- **R-Alt-05** — Graphify deployment: single-host vs container. Avaliar em F2.3.
- **R-Alt-06** — Dream System roda como background process. Validar que não bloqueia shutdown.
- **R-Alt-07** — WebSocket bridge pode introduzir nova attack surface. Mitigação: bearer tokens + audit.
