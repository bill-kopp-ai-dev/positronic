# OpenCode Forks — Deep Research

- **Date:** 2026-09-18
- **Scope:** Identificar forks/plugins do OpenCode que já implementam features do plano `alternative-positronic`
- **Method:** GitHub search (`fork:true`) + webfetch de READMEs e páginas de release
- **Use case:** Reuso de código maduro em vez de reinventar

> **Contexto atual.** Esta pesquisa registra as avaliações e propostas de
> 18/09/2026; estrelas, licenças, compatibilidade, caminhos e características
> externas não foram revalidados nesta revisão. As seções chamadas “Decisão”
> são propostas históricas e não substituem as ADRs nem comprovam a implementação.
> A política vigente para incorporar mudanças do OpenCode está na
> [ADR 0001](../decisions/0001-fork-strategy.md).
> A [ADR 0057](../decisions/0057-native-agent-runtime.md) define execução
> nativa do agente em máquina local ou VPS, com refatoração e transição ainda
> pendentes. MCPs e Percival continuam em Docker; a IaC do agente será revista
> após a refatoração. `opencode serve` continua a autoridade do agente.

---

## Sumário executivo

| Feature desejada | Melhor reuso encontrado | Status |
|---|---|---|
| `/goal` persistente | `prevalentWare/opencode-goal-plugin` (385 ⭐) ou `william-ricchiuti/OpenCode-goal-plugin` (261 ⭐) | maduro |
| Cron / scheduler | `EmilioEsposito/opencode-routines` ou `jdormit/opencode-tasks` | maduro |
| Memory / project memory | `code3hr/cyxcode` (fork completo) ou `susomejias/rembric` | maduro |
| Resident daemon + multi-interface | `ai-joe-git/GateClaw` | maduro |
| Async subagents / multi-agent | `Clouder0/overcode` (npm: `overcode-ai`) | maduro |
| MCP Docker | `sachitv/opencode-omo-sandbox-docker` | exemplo simples |
| Multi-agent mission control | `dork-labs/dorkos` | maduro |
| Beads workflow board | `bernaferrari/agent-board` | maduro |
| Dynamic context pruning | `Opencode-DCP/opencode-dynamic-context-pruning` (4.2k ⭐) | maduro |
| Neovim integration | `nickjvandyke/opencode.nvim` (3.8k ⭐) | maduro |

Nenhum fork único cobre 100% das nossas features — **a estratégia é cherry-pick modular**.

---

## 1. `/goal` — long-running agent objectives

### 1.1 `prevalentWare/opencode-goal-plugin` (385 ⭐, MIT)

- Repo: <https://github.com/prevalentWare/opencode-goal-plugin>
- npm: `@prevalentware/opencode-goal-plugin`
- **Licença:** MIT
- **Compat OpenCode:** V1 stable + V2 beta
- **Features:**
  - Slash `/goal <../reports/objective>`, `/pause_goal`, `/resume_goal`
  - Sidebar com status, elapsed time, objective
  - Agent tools: `get_goal`, `set_goal`, `update_goal`, `clear_goal` + canonical `goal_status/goal_set/goal_pause/goal_resume/goal_block/goal_complete`
  - Evidence-gated completion (`[goal:complete]` requer `[goal:evidence]` adjacente)
  - Auto-continue on `session.idle` / `session.status` com safety limits (max turns, duration, tokens, no-progress, no-tool-call)
  - Plan-mode safety: goals do `plan` agent ficam paused
  - Compaction context injection: goal survives compaction
  - Persistência por sessão em `$XDG_DATA_HOME/opencode-goal-plugin/goals.json`
  - Write atômico (temp file + rename + parent fsync), permissões `0600`, recovery de corruption

**Por que serve:** Mais maduro e amplamente usado. Tem todas as safety limits que positronic-dev documentou (ADR para `goal.complete` com evidence).

### 1.2 `william-ricchiuti/OpenCode-goal-plugin` (261 ⭐, MIT)

- Repo: <https://github.com/william-ricchiuti/OpenCode-goal-plugin>
- npm: `opencode-goal-plugin`
- **Licença:** MIT
- **Compat OpenCode:** V1.17.15+ (1.18.29 testado), não suporta V2
- **Features:**
  - 11 agent tools + canonical narrow operations
  - Multiple goals (focused + backgrounded) + ordered sequences (`/goal sequence`)
  - Per-session shards em `<../reports/stateFilePath>.sessions/<../reports/sha256(sessionID)>/state.json`
  - Lease ownership com claim files imutáveis (anti-stale-lock)
  - Cost budget (`maxCostUsd`)
  - Provider-tested em matriz 1.17.15 + 1.18.25 + 1.18.29

**Por que serve:** Mais rigoroso em concurrency e recovery. Bom modelo para nosso `goal.package`.

**Decisão:** Para o fork, usar `prevalentWare` como base (V1+V2), referenciar `william-ricchiuti` para padrões de lease/atomicity.

---

## 2. Cron Tasks / Scheduler

### 2.1 `EmilioEsposito/opencode-routines` (0 ⭐ mas ativo, MIT)

- Repo: <https://github.com/EmilioEsposito/opencode-routines>
- **Hard fork/successor** de `opencode-scheduler` (Benjamin Shafii)
- **Compat:** OpenCode `>=1.17.3`
- **Features (3 camadas):**
  - **Loop** (same-session, fixed/dynamic interval)
  - **Cron prompt** (same-session, 5-field cron)
  - **Standalone schedule** (fresh `opencode run` subprocess via launchd/systemd/cron/Task Scheduler)
- Tools Claude-aligned: `LoopCreate`, `CronCreate`, `ScheduleCreate`, `ScheduleList`, `ScheduleDelete`, `ScheduleRun`, `ScheduleLogs`
- Slash commands TUI: `/loop`, `/loops`, `/stop-loop`, `/schedule-standalone-session`
- Storage compatível com `opencode-scheduler`: `~/.config/opencode/scheduler/scopes/<../reports/scopeId>/jobs/*.json`

**Por que serve:** Resolve todos os 3 tipos (cron/interval/once) com backend host-appropriate. Compat com opencode-scheduler.

### 2.2 `jdormit/opencode-tasks` (6 ⭐, MIT)

- Repo: <https://github.com/jdormit/opencode-tasks>
- **Features:**
  - Markdown task files em `~/.config/opencode/tasks/*.md` com YAML frontmatter
  - 5-field cron, working dir, model, agent, timeout, permission, session_name
  - `bunx opencode-tasks --install` instala daemon standalone via launchd/systemd
  - One-off tasks via SQLite + agent tools
  - Session loops `/loop` com expiry de 3 dias
  - **bun:sqlite** para DB

**Por que serve:** Markdown files = human-friendly. `session_name` permite tasks stateful. Mais simples que EmilioEsposito.

### 2.3 `dork-labs/dorkos` (9 ⭐, MIT)

- Repo: <https://github.com/dork-labs/dorkos>
- **Features:**
  - Mission control: Claude Code + Codex + OpenCode numa dashboard
  - Tasks: schedule de agents + skip se anterior running
  - Relay: Telegram/webhook para mensagens
  - Mesh: descobre projetos de agentes automaticamente
  - Console browser-based
  - MCP server próprio (port 4242)

**Por que serve:** Boa referência para orchestration multi-agent + scheduling. Mais UI-centric.

**Decisão:** Para nosso `@positronic/schedule`, começar com modelo do `jdormit/opencode-tasks` (mais simples, bun:sqlite, markdown files) + patterns do `EmilioEsposito` (loops + cron prompts + cross-platform backends).

---

## 3. Project Memory + Dream Consolidation

### 3.1 `code3hr/cyxcode` (19 ⭐, MIT) — **MAIS RELEVANTE**

- Repo: <https://github.com/code3hr/cyxcode>
- Fork ativo do OpenCode (10.832 commits) com rebranding pesado
- **Features (todas já mencionadas no positronic-dev):**
  - `/cyxinit` cria `.cyxcode/` (memory, patterns, wiki, codegraph, agent, command)
  - `/remember <../reports/info>` salva memórias com tags, dedup automático
  - `/dream` consolida memórias, patterns, stats
  - **Auto-dream no startup** (sem tokens): dedup patterns, merge memories, validate, persist stats
  - **Manual `/dream`** (AI-powered): update AGENTS.md com learnings
  - **Semantic recall**: local MiniLM embeddings via WASM (zero API cost), `.cyxcode/recall.db`
  - Pattern learning: 136 built-in regex patterns + learned patterns
  - Behavior versioning: snapshots antes de compaction, corrections tracking, drift detection
  - Audit system: `cyxcode audit` + `cyxcode report` com token savings

**Por que serve:** Implementa EXATAMENTE o que positronic-dev quer de dream/memory/recall. Documentado no positronic-dev reference sources.

**Decisão:** Usar como referência primária para `@positronic/memory-graphify`. Estudar pattern de auto-dream (no startup), recall (WASM embeddings local), e audit/report.

### 3.2 `susomejias/rembric` (12 ⭐, MIT)

- Repo: <https://github.com/susomejias/rembric>
- **Features:**
  - Persistent memory MCP server (não fork)
  - Self-hosted, append-only
  - One Docker image + one SQLite file
  - MCP-native

**Por que serve:** Modelo simples de memory MCP. Pode ser plugado no nosso MCP catalog.

---

## 4. Resident AI Daemon / Multi-Interface

### 4.1 `ai-joe-git/GateClaw` (11 ⭐, MIT) — **MAIS RELEVANTE**

- Repo: <https://github.com/ai-joe-git/GateClaw>
- **Features:**
  - **SOUL.md**: personalidade persistente do agente via markdown
  - **Daemon** em HTTP API (port 7371)
  - **Multi-interface**: Telegram (primary), TUI, CLI, Web — todas iguais, mesma entidade
  - **Persistent memory**: SQLite facts (`~/.local/share/gateclaw/gateclaw.db`)
  - **Soul identity** carregado em toda conversa
  - **Provider agnostic** (qualquer OpenAI-compatible: llama-swap, Ollama, LM Studio)
  - **Browser automation** via Chrome/Edge/Brave (Twitter bots, scraping)
  - 30+ CLI commands
  - Dashboard web com 13 tabs

**Por que serve:** É exatamente o "OS agent" que queremos. Tem daemon, SOUL, multi-interface, memory. Único que mostra arquitetura completa resident.

**Proposta histórica:** Usar GateClaw como referência para identidade e
interfaces do `@positronic/global-agent`. A autoridade do Positronic permanece
em `opencode serve`, sem daemon próprio, conforme a [ADR 0003](../decisions/0003-server-mode.md).

---

## 5. Async Subagents / Multi-Agent

### 5.1 `Clouder0/overcode` (26 ⭐, MIT)

- Repo: <https://github.com/Clouder0/overcode>
- npm: `overcode-ai` (latest + canary)
- **Features:**
  - Async subagents (parallel workers)
  - Inter-agent messaging (send/wait primitives)
  - TUI enhancements para nested sessions
  - Fork com cherry-pick strategy do upstream

**Por que serve:** Padrão de subagents paralelos + communication. Modelo para futuras extensões.

### 5.2 `dork-labs/dorkos` (já listado)

Multi-agent mission control + scheduling. Boa referência para fan-out de tasks.

---

## 6. MCP Docker / Sandbox

### 6.1 `sachitv/opencode-omo-sandbox-docker` (3 ⭐, MIT)

- Repo: <https://github.com/sachitv/opencode-omo-sandbox-docker>
- **Features:**
  - Exemplo que sandboxes opencode + outros MCPs em Docker
  - Template de setup

**Limitação:** Apenas exemplo, não sistema completo.

Esse exemplo também coloca o agente em container; essa parte não corresponde à
direção nativa da ADR 0057. A containerização dos servidores MCP permanece.

**Proposta histórica:** Para `@positronic/mcp-docker`, considerou-se:
- ADR 0032 positronic-dev (Container Broker) como referência arquitetural
- Sem Docker MCP Gateway, com execução direta via broker
- API Docker via `@opencode-ai/containers` ou Dockerode

O contrato vigente é a [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md),
com acesso administrativo ao Engine sob a [ADR 0055](../decisions/0055-trusted-host-docker-access.md).
A integração do gestor e dos contratos da ponte ao agente nativo ainda deve ser
qualificada; as alternativas de biblioteca acima não são requisitos atuais.

---

## 7. Workflow Board / Beads

### 7.1 `bernaferrari/agent-board` (13 ⭐, MIT)

- Repo: <https://github.com/bernaferrari/agent-board>
- **Features:**
  - Kanban + List + Graph view sobre Beads issues
  - Local-first (Beads = source of truth)
  - Issue drawer com dependencies, timeline, artifacts
  - One-click handoff to OpenCode chat
  - Reusa styling do OpenCode desktop

**Por que serve:** Boa referência para TUI dashboard multi-painel. Pode inspirar nosso `ProjectBrowser`.

---

## 8. Inspiração upstream — OpenClaw

### `openclaw/openclaw` (390k ⭐, MIT)

- Repo: <https://github.com/openclaw/openclaw>
- **Features (não é fork do OpenCode, é projeto separado):**
  - Gateway = local control plane (sessions, tools, events, channels)
  - Control UI + CLI + TUI conectam ao Gateway
  - Channels: Discord, iMessage, Slack, Teams, Telegram, WhatsApp
  - Companion apps + nodes (voice, Canvas, camera, screen)
  - Skills, tools, plugins
  - **Soul**: `soul.md` (similar ao GateClaw)
  - Sandbox: tools rodam no host por default; sandboxing opcional
  - Foundation 501(c)(3) — sem paid tier

**Por que serve:** É a maior inspiração do positronic-dev (já citado no plano). Vale estudar Gateway architecture + skill format + sandboxing.

---

## 9. Plugins maduros já publicados

| Plugin | Stars | Função |
|---|---|---|
| `Opencode-DCP/opencode-dynamic-context-pruning` | 4.2k | Dynamic context pruning |
| `nickjvandyke/opencode.nvim` | 3.8k | Neovim integration |
| `awesome-opencode/awesome-opencode` | 10.3k | Curated list |
| `different-ai/openwork` | 23.6k | Claude Cowork alternative |
| `lidge-jun/opencodex` | 15.3k | Provider proxy |

**Por que serve:** Ecossistema ativo confirma que a abordagem plugin do OpenCode funciona. Nosso fork terá `experimental.positronic` flag + novos pacotes `@positronic/*` sem quebrar compat com plugins externos.

---

## Estratégia de Reuso

### Cherry-pick modular (não fork único)

Cada feature do nosso roadmap pega o melhor de um fork existente:

| Nosso pacote | Fonte primária | Fonte secundária |
|---|---|---|
| `@positronic/goal` | `prevalentWare/opencode-goal-plugin` | `william-ricchiuti/OpenCode-goal-plugin` |
| `@positronic/schedule` | `jdormit/opencode-tasks` | `EmilioEsposito/opencode-routines` |
| `@positronic/memory-graphify` | `code3hr/cyxcode` | `susomejias/rembric` |
| `@positronic/global-agent` | `ai-joe-git/GateClaw` | `openclaw/openclaw` |
| `@positronic/mcp-docker` | próprio (proposta histórica; contrato atual na ADR 0004-ter) | positronic-dev ADR 0032 |
| `@positronic/skill-workshop` | próprio (reusa skill discovery do OpenCode) | positronic-dev §15 |
| `@positronic/projects` | próprio | positronic-dev ADR 0007 |
| `@positronic/journal` | próprio | positronic-dev ADR 0010 |
| `@positronic/policy-hierarchy` | próprio (estende `Permission` do upstream) | positronic-dev §9 |

### Compatibilidade com plugins externos

Esta era a hipótese da pesquisa original. Os projetos listados incluem forks,
plugins e aplicações independentes; compatibilidade com a versão atual do
Positronic deve ser verificada caso a caso antes de qualquer integração.

---

## Pendências Externas Atualizadas

- **R-Alt-01** — Licença/runtime exato do `Graphify-Labs/graphify` (já documentado como Apache-2.0/MIT no positronic-dev)
- **R-Alt-02** — Versão OpenCode exata: `dev` branch como base (já temos clone em `source/opencode/`)
- **R-Alt-03** — Manter compatibilidade com `prevalentWare/opencode-goal-plugin` (mais maduro) → reusar via `experimental.positronic.goal.embed = true` flag
- **R-Alt-04** — `code3hr/cyxcode` tem `.cyxcode/` próprio; vamos usar `.positronic/` separado para evitar colisão

---

## Conclusão

O ecossistema OpenCode é **extremamente ativo** (208k stars upstream, 27.4k forks). Não falta código maduro para reusar — falta **integração e governança**. Nosso fork deve:

1. Manter compat com `opencode serve` + TUI + plugin ecosystem
2. Adicionar `experimental.positronic` flag que ativa pacotes novos
3. Cherry-pick modular dos melhores forks/plugins por feature
4. Construir apenas o que não tem equivalente maduro (`projects`, `journal`, `mcp-docker` wrapper, `policy-hierarchy`)

A F0 não precisa implementar tudo — só a infra para viabilizar o cherry-pick modular.
