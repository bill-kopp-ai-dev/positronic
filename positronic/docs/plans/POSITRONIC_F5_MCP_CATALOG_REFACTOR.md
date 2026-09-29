# Plano F5 — Refatoração da capability MCP para Docker MCP Catalog & Toolkit

- **Status:** draft
- **Date:** 2026-09-29
- **Phase:** F5 (pós-F3, pré-F6)
- **Depends:** F2 (completa), F3 (esboço), F4 (skills refactor — completa)
- **Supersedes:** [ADR 0004](../decisions/0004-mcp-docker-direct.md) (ver [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md))
- **Modifies:** [ADR 0006](../decisions/0006-permissive-default.md) §5 (operator-only list)
- **Related:** [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md) — entrega Custom Catalog marketplace (F5.2 delega)

## Context

A capability `@positronic/mcp-docker` foi construída em F2.1 com broker próprio (`ContainerBroker` em `packages/positronic-mcp-docker/src/broker.ts`), manifest registry (`registry.json`), ativação per-project via `flock` e surface de 10 capabilities expostas via CLI/TUI/HTTP. O [ADR 0004](../decisions/0004-mcp-docker-direct.md) justificou a abordagem "escrevemos do zero" com argumentos de:

1. Tamanho mínimo de código auditável
2. Não dependência de Docker Desktop
3. Controle total sobre digest pinning e secrets

Após seis meses de evolução, a Docker publicou o **MCP Catalog and Toolkit** (Beta em Docker Desktop 4.40+, GA em 4.62+) com CLI `docker mcp` em [`github.com/docker/mcp-gateway`](https://github.com/docker/mcp-gateway) (1.6k stars, 72 tags, releases Feb 2026 → hoje). O conjunto entrega o que construímos à mão **mais**:

- 300+ servidores MCP verificados no catálogo público ([hub.docker.com/mcp](https://hub.docker.com/mcp))
- Custom Catalogs via OCI registry (criar/push/pull/curate/tag/remove servers)
- Profiles nomeados, compartilháveis via OCI (`docker mcp profile push/pull`)
- OAuth flow integrado, secrets armazenados no keyring do Desktop VM (4.43+)
- Build provenance + SBOM assinados para todos os servers Docker-built
- CLI `--verify-signatures` para o gateway
- `--port`/`--transport streaming` para modes SSE e HTTP
- Tool allowlist por profile (`docker mcp profile tools --enable/--disable`)

**Trade-off aceito:** o refactor exige Docker Desktop 4.62+ como dependência hard. Linux headless (homelab do operador) continua suportado instalando o binário `docker-mcp` manualmente em `~/.docker/cli-plugins/docker-mcp` (documentado em [MCP Gateway / Install manually](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/#install-the-mcp-gateway-manually)).

**Substrate preservado:** o wrapper Positronic continua existindo — validamos manifest, gravamos audit log, mantemos digest pinning, label de ownership no container e lock de ativação. O que muda é quem decide o catálogo: Docker CLI passa a ser o broker.

## Decisions locked

1. **ADR 0004 Superseded** — `0004-bis-mcp-docker-catalog.md` documenta a mudança de contexto. A justificativa "escrevemos do zero" deixa de ser válida agora que a Docker publicou um gateway oficial, mantido, com verificação de assinaturas.
2. **ADR 0006 §5 modificado** — `mcp.activate`/`mcp.deactivate` continuam operator-only. `docker.run` permanece operator-only. **Adiciona** `mcp.invoke` como agent-allowed quando origem do servidor é catálogo confiável configurado em `<projectPath>/.positronic/policy.json` (`policy.mcp.trustedCatalogs`). Default = vazio (zero agent-allowed servers).
3. **Custom Catalog marketplace é F3, não F5** — a parte de criação, push, distribuição de Custom Catalog do operador (positronic-mcp-catalog como repo OCI público) vive em F3 (`POSITRONIC_F3_EXECUTION_PLAN.md`). F5 inclui apenas o **consumo** local do Custom Catalog (F5.2 read-side) e integração com o marketplace já entregue por F3.
4. **Wrapper de segurança mantido** — `validateManifest`, digest pin, label Docker `positronic.mcp`, lock de ativação, audit log. Apenas delegamos o ciclo de container ao `docker mcp`.
5. **TUI Positronic própria** — não usamos MCP Inspector TUI nem cc-switch-tui como dependência. Construímos sobre o feature-plugin TUI já existente.
6. **Docker Desktop CLI é agent-allowed tudo** — operador decidiu expor toda a CLI `docker desktop` ao agente (decisão registrada neste plano). Read-only capabilities (`status`, `version`, `logs`, `feature.ls`, `engine.ls`, `kubernetes.status`) podem ser invocadas em loop de health-check autonomous. Mutating (`start`, `stop`, `restart`, `update`, `feature.enable`, `feature.disable`, `engine.use`, `kubernetes.restart`, `diagnose --upload`) **exigem confirmação verbal do operador** (ensinado pelas skills `mcp-docker-workflow` e `docker-desktop`, instaladas em F3 como templates globais).

## Goal

Reescrever `@positronic/mcp-docker` para que o agente tenha acesso ao Docker MCP Catalog completo (300+ servers verificados + Custom Catalog distribuído via F3), com segregação **Global vs Local** já prevista no ADR 0005, sem perder as garantias de segurança e auditabilidade que construímos em F2, e expondo a CLI `docker desktop` para diagnóstico e manutenção do host.

## Filosofia

- **Substrate da Docker, policy nossa** — `docker mcp` cuida do ciclo de container, rede, recursos, OAuth, build provenance. Positronic cuida de quem pode ativar o quê, em qual projeto, com qual audit trail.
- **Marketplace vem de F3, F5 só consome** — `positronic-mcp-catalog` (e equivalentes) é responsabilidade do F3. F5 implementa o que o agente faz **com** o catálogo já instalado.
- **Operador no controle da superfície agent-allowed** — `policy.mcp.trustedCatalogs` controla quais catálogos habilitam invocação pelo LLM. Sem entrada, agent invocation = 0.
- **Backward-compatible na CLI** — subcomandos `opencode mcp-docker …` migram de `pull/up/down/logs/list/activate/deactivate` para `profile/catalog/server/connect`, mas expostos sob o mesmo nome de comando raiz.
- **Read-only por default** — capabilities read-only (`status`, `version`, `logs`, `ls`) são autonomous-safe. Mutating exigem skill training (`mcp-docker-workflow`) ou TUI action.

## Arquitetura proposta

```text
                    ┌──────────────────────────────────────────────┐
                    │  Alternative-Positronic (this fork)            │
                    │                                              │
   Operator         │   opencode mcp-docker <subcommand>           │
     ───────────────►   CLI thin wrapper                          │
                      │      │                                     │
                      │      ▼                                     │
                      │   McpDockerService (Effect service)         │
                      │      │                                     │
   Agent (LLM)       │   ┌──┴───────────────────────────────┐      │
     ───────────────►   │  Wrapper de segurança             │      │
     (só allowed)  │   │  • validateManifest (digest pin)   │      │
                      │  │  • label ownership                │      │
                      │  │  • flock activation               │      │
                      │  │  • audit log                      │      │
                      │  │  • policy.mcp.trustedCatalogs     │      │
                      │  └───┬───────────────────────────────┘      │
                      │      │                                     │
                      └──────┼─────────────────────────────────────┘
                             │
                             ▼  BUN.spawn(["docker", "mcp", …])  /  ["docker", "desktop", …]
                       ┌─────────────────────────────────────┐
                       │   docker mcp + docker desktop       │
                       │   (Docker CLI plugins)              │
                       └──────────────┬──────────────────────┘
                                      │
                                      ▼
                          Docker Engine / Docker Desktop
                          ┌─────────────────────────────┐
                          │  Container per MCP server   │
                          │  + Desktop process state   │
                          └─────────────────────────────┘
```

## Capability surface (33 capabilities)

### `experimental.positronic.mcp.*` — 17 capabilities

**Operador-only (10):**

| Capability | Substrato CLI | Função |
|---|---|---|
| `mcp.catalog.list` | `docker mcp catalog ls` | Lista catálogos (público + custom) disponíveis |
| `mcp.catalog.pull` | `docker mcp catalog pull <oci-ref>` | Pull de Custom Catalog do registry OCI (F3 entregou o marketplace) |
| `mcp.catalog.create` | `docker mcp catalog create <oci>` | Cria Custom Catalog a partir de profile |
| `mcp.catalog.push` | `docker mcp catalog push <oci>` | Push de Custom Catalog (F3) |
| `mcp.profile.activate` | `docker mcp profile create --name <p>` + `add` | Ativa profile (atomic via flock) |
| `mcp.profile.deactivate` | `docker mcp profile remove` ou `server remove` | Desativa |
| `mcp.profile.tools` | `docker mcp profile tools --enable/--disable` | Allowlist per-server |
| `mcp.server.inspect` | `docker mcp server inspect` + `profile show` | Detalha server |
| `mcp.containers.down` | `docker rm -f <container>` filtrando `label=positronic.mcp` | Stop + remove |
| `mcp.policy.trusted.add` / `remove` / `list` | wrapper sobre policy.json | Gerencia `policy.mcp.trustedCatalogs` |

**Read-only — operator or agent allowed (6):**

| Capability | Substrato CLI | Função |
|---|---|---|
| `mcp.profile.list` | `docker mcp profile ls` | Lista profiles (global+local marcados) |
| `mcp.profile.show` | `docker mcp profile show <name>` | Detalha profile |
| `mcp.tools.list` | `docker mcp tools ls` + `profile tools --list` | Lista tools expostas |
| `mcp.containers.list` | `docker ps --filter label=positronic.mcp` | Lista running |
| `mcp.containers.logs` | `docker logs <id>` filtrando label | Tail (read-only) |
| `mcp.catalog.search` | `docker mcp catalog server ls <oci>` + filter client-side | Filtra servers do catalog |

**Agent-allowed condicional (1):**

| Capability | Gate | Função |
|---|---|---|
| `mcp.invoke` | origem do server em `policy.mcp.trustedCatalogs` resolvido + tool no allowlist do profile | Invoca tool via gateway |

### `experimental.positronic.docker.desktop.*` — 16 capabilities (agent-allowed tudo)

`docker desktop` CLI (oficial, [Docker Desktop 4.44+](https://docs.docker.com/desktop/features/desktop-cli/)). Executadas via `Bun.spawn(["docker", "desktop", ...])`. Audit log com `{ts, capability, invoker, args_hash, exit_code, duration_ms}`.

**Read-only (6):**

| Capability | Substrato CLI | Função |
|---|---|---|
| `docker.desktop.status` | `docker desktop status` | Running/stopped |
| `docker.desktop.version` | `docker desktop version` | Versão do CLI |
| `docker.desktop.logs` | `docker desktop logs [--tail N] [--since ts]` | Tail de logs do Desktop |
| `docker.desktop.engine.ls` | `docker desktop engine ls` | Engines (Windows-only) |
| `docker.desktop.feature.ls` | wrapper | Lista features ativas/available |
| `docker.desktop.kubernetes.status` | `docker desktop kubernetes` | Cluster K8s bundled (4.44+) |

**Mutating — skill-gated (10):** skill `mcp-docker-workflow` exige confirmação verbal antes de invocar.

| Capability | Substrato CLI | Função |
|---|---|---|
| `docker.desktop.start` / `stop` / `restart` | `docker desktop {start,stop,restart}` | Ciclo de vida |
| `docker.desktop.update.check` | `docker desktop update check` | Check update disponível |
| `docker.desktop.update.apply` | `docker desktop update` (`--yes` se !isTTY) | Aplica update |
| `docker.desktop.feature.enable` / `disable` | `docker desktop {enable,disable} <feature>` | Beta features |
| `docker.desktop.engine.use` | `docker desktop engine use <name>` | Switch engine (Windows-only) |
| `docker.desktop.kubernetes.restart` | `docker desktop kubernetes restart` | Restart cluster |
| `docker.desktop.diagnose` | `docker desktop diagnose` (`--no-upload` por default) | Diagnostics bundle |

**Plataforma gating:** `docker.desktop.engine.ls` e `docker.desktop.engine.use` retornam `capability-not-applicable` em `process.platform !== "win32"`.

**Timeouts:** 10s read, 60s update, 30s diagnose. `isTTY=false` injeta `--yes` em `update.apply`. Wrapper envia `--no-upload` em `diagnose` por default; `--upload` exige operador.

## Estrutura de arquivos

```text
packages/positronic-mcp-docker/
├── package.json             # versão 0.1 → 0.2
├── src/
│   ├── index.ts             # re-exports
│   ├── service.ts           # Effect service — 33 capabilities
│   ├── schema.ts            # mantemos + TrustedCatalogRef
│   ├── paths.ts             # registry/activation paths
│   ├── store.ts             # activation store com TrustedCatalogs
│   ├── catalog.ts           # NEW — wrapper docker mcp catalog *
│   ├── profile.ts           # NEW — wrapper docker mcp profile *
│   ├── server.ts            # NEW — wrapper docker mcp server *
│   ├── gateway.ts           # NEW — wrapper docker mcp gateway run
│   ├── tools.ts             # NEW — wrapper docker mcp tools *
│   ├── policy.ts            # NEW — merge policy.mcp.trustedCatalogs
│   ├── invoker.ts           # NEW — capability mcp.invoke
│   ├── audit.ts             # NEW — wrapper audit log + rotation
│   ├── desktop.ts           # NEW — wrapper docker desktop * (16 caps)
│   ├── docker.ts            # NEW — Bun.spawn helper com retry/timeout
│   └── docker-cli.ts        # NEW — check docker mcp --version + docker desktop --version na boot
├── test/
│   ├── service.test.ts      # atualizado para 33 caps
│   ├── catalog.test.ts
│   ├── profile.test.ts
│   ├── policy.test.ts
│   ├── invoker.test.ts      # trustedCatalogs gate
│   └── desktop.test.ts      # 16 caps desktop + platform gating
└── resources/
    └── custom-catalog.example.json   # exemplo de Custom Catalog
```

## Cherry-pick / reuso

| Componente | Fonte | Status |
|---|---|---|
| `validateManifest` (digest pin) | próprio F2.1 | reusar verbatim, ampliar com `trustedDigest` opcional |
| `flock`-based activation | próprio F2.1 | reusar verbatim |
| Active injection em `packages/opencode/src/mcp/index.ts` | próprio F2.1 | reusar — única mudança é chamar `gateway.ts` em vez de `broker.ts` |
| Container label `positronic.mcp` | próprio F2.1 | reusar — gateway CLI aceita labels via `--label` |
| Audit log append-only | ADR 0006 §6 | **estender** — capability-level (mcp.activate, mcp.invoke) |
| TUI `/mcp` (read-only hoje) | próprio F2.1 | **estender** — listagem de profiles, tools, allowlist, tab Desktop |
| CLI command `opencode mcp-docker.ts` | próprio F2.1 | **reescrever** subcomandos |
| HTTP route `/experimental/positronic/mcp` | próprio F2.1 | **estender** com write actions |
| Skills `mcp-docker-workflow` + `docker-desktop` | **F3 entrega templates em `share/templates/global-skills/`** | F5 referencia via skill-workshop approve |

## Entregas F5

### F5.1 — Adapter sobre `docker mcp` (foundation)

- `src/docker-cli.ts`: detecta `docker mcp --version` e `docker desktop --version` na boot, falha gracefully se ausentes (log warning + capability degradada)
- `src/docker.ts`: helper `Bun.spawn(["docker", "mcp", ...])` com timeout (30s padrão, 120s para `gateway run`), retry em exit code 125, capture de stderr
- Tabelas de tradução: capability ↔ argumentos CLI
- **Test:** mock Docker CLI com `Bun.spawn` fake
- **DoD:** `service.ts` reescrito, 17 capabilities `mcp.*` implementadas, testes passando, CLI thin wrapper para `catalog`, `profile`, `server`, `tools`

### F5.2 — Integração com Custom Catalog (F3)

- Wrapper CLI: `opencode mcp-docker catalog pull <oci-ref>` delega ao binário distribuído por F3
- `positronic-mcp-catalog` (definido em F3) é a fonte primária; F5 só consome via registry pull
- **`server-mcp.feature-mcp`** do catálogo é identificado pelo origin e ativado automaticamente em todos os projetos que tenham o catalog em `trustedCatalogs`
- **DoD:** catalog F3 pullável, schema validado, 3-5 servers expostos via `docker mcp catalog server ls`, `mcp.profile.activate` aceita servers do catalog

### F5.3 — Wrapper de segurança (mantém garantias F2)

- `audit.ts` — extend `$POSITRONIC_HOME/logs/audit.jsonl` para incluir:
  - `{ts, capability, invoker, server?, profile?, projectKey, sessionID, args_hash, result}`
  - `args_hash = sha256(JSON(args))` — não loga args em clear (10 MB rotation, 30 dias retention como ADR 0006 §6)
- `policy.ts` — adiciona `policy.mcp.trustedCatalogs: string[]` ao schema de `<projectPath>/.positronic/policy.json` (extensão retrocompatível — default `[]`)
- `policy.ts` — merge precedence conforme ADR 0006 §4 (global < project < workspace < session); entrada em trustedCatalogs **necessária em TODOS os níveis** para agent invocation (deny > allow)
- `invoker.ts` — antes de chamar `mcp.invoke`, verifica:
  1. Capability origem é `agent` (não `operator`)
  2. Profile ativo do projeto tem catálogo origem em `trustedCatalogs` resolvido
  3. Tool sendo invocada está no allowlist do profile (`docker mcp profile tools <p> --list`)
  4. Caso qualquer check falhe: log deny no audit, retorna 403, **NÃO** chama gateway
- **DoD:** testes em `policy.test.ts` cobrem: catalog confiável vazio, matched, mismatch, deny precedence. Testes em `invoker.test.ts` cobrem: agent invoke allowed, agent invoke denied (3 motivos), operator invoke sempre allowed

### F5.4 — Global vs Local (ADR 0005 §3 refinado)

- Layout (sobrescreve F2.1):
  - **Global profiles**: `$POSITRONIC_HOME/mcp/profiles/<name>.json` — aplicado a TODOS os projetos
  - **Local profiles**: `<projectPath>/.positronic/mcp/profiles/<name>.json` — aplicado só ao projeto
  - **Activation**: `<projectPath>/.positronic/mcp.json` aponta para `[{scope: "global", name: "github"}, {scope: "local", name: "backend-tools"}]`
- Carregamento (em `packages/opencode/src/mcp/index.ts`):
  - Server config global = `docker mcp profile show <name>` expandido em todos os `cfg.mcp` **antes** do merge per-project
  - Server config local = merge por cima (local ganha em colisão)
  - **Não** duplica container — mesma gateway processa ambos via `--catalog` ou `--profile`
- Capability `mcp.profile.activate` recebe `{scope, name}`:
  - `scope: "global"` → grava em `$POSITRONIC_HOME/mcp/profiles/`
  - `scope: "local"` → grava em `<projectPath>/.positronic/mcp/profiles/`
  - Lock: flock em ambos os paths durante escrita
- **DoD:** testes mostram que global profile é visto por projeto sem config local; local override ganha; remove de global remove de todos os projetos

### F5.5 — TUI `/mcp` interativa

- Estende `packages/tui/src/feature-plugins/positronic/routes.tsx` (route já existente em `McpView`):
  - **Tab 1: Servers** — lista de catálogos pullados + servers em cada (read)
  - **Tab 2: Profiles** — global vs local, lista de servers em cada, **ação:** activate/deactivate, add server, allowlist tools
  - **Tab 3: Containers** — running, logs (read), down (action)
  - **Tab 4: Catalog config** — pull custom catalog, set trusted catalogs
  - **Tab 5: Desktop** — status (running/stopped), version, features ativas, K8s cluster status, **ação:** restart/update/diagnose
- Keybindings (não usar `j/k` puro — OpenCode TUI reserva):
  - `Tab` cycle entre tabs
  - `Enter` ação default do item focado
  - `Space` toggle allowlist
  - `Ctrl+R` pull catalog
  - `Ctrl+L` deactivate
  - `Ctrl+D` Desktop restart (confirmação obrigatória)
  - `?` help
- Render via Solid (já é o framework) — **não** trazer dependência de Ink/React
- **Decisão: não usar MCP Inspector TUI.** Razões: (a) focado em debugging single-MCP, não em gestão de catálogos; (b) React/Ink — mistura framework; (c) o que precisamos cabe em ~250 linhas Solid
- **Decisão: não usar cc-switch-tui.** Razões: (a) focado em provider switching Claude/Codex/etc, não em Docker MCP; (b) dependeria do nosso formato de config
- **DoD:** `/mcp` mostra 5 tabs, pull de catalog funciona, activate/deactivate funciona, allowlist edit funciona, tab Desktop permite restart/update/diagnose com confirmação, footer mostra `trust: full|minimal|default`

### F5.6 — CLI thin wrapper `opencode mcp-docker`

| Subcomando | Substrato | Mutating |
|---|---|---|
| `registry ls` | `docker mcp catalog ls` | no |
| `registry pull <oci>` | `docker mcp catalog pull` | yes |
| `registry create <oci>` | `docker mcp catalog create` | yes |
| `registry push <oci>` | `docker mcp catalog push` | yes |
| `registry search <query>` | `docker mcp catalog server ls` | no |
| `profile ls` | `docker mcp profile ls` | no |
| `profile show <name>` | `docker mcp profile show` | no |
| `profile activate <name> --scope=global\|local` | `docker mcp profile create/add` | yes |
| `profile deactivate <name>` | `docker mcp profile remove/server remove` | yes |
| `profile tools <name> --enable/--disable <server.tool>` | `docker mcp profile tools` | yes |
| `server inspect <name>` | `docker mcp server inspect` + `profile show` | no |
| `tools ls --profile=<p>` | `docker mcp tools ls` | no |
| `containers ls` | `docker ps --filter label=positronic.mcp` | no |
| `containers logs <id>` | `docker logs` | no |
| `containers down <id>` | `docker rm -f` | yes |
| `policy trusted add\|rm\|ls <oci>` | wrapper sobre policy.json | yes (add/rm) |
| `desktop start\|stop\|restart` | `docker desktop` | yes |
| `desktop status\|version\|logs` | `docker desktop` | no |
| `desktop update check\|apply` | `docker desktop update` | yes (apply) |
| `desktop feature ls\|enable\|disable` | `docker desktop` | yes (enable/disable) |
| `desktop engine ls\|use` | `docker desktop engine` | yes (use) |
| `desktop kubernetes` | `docker desktop kubernetes` | no |
| `desktop kubernetes restart` | `docker desktop kubernetes restart` | yes |
| `desktop diagnose [--upload]` | `docker desktop diagnose` | yes (--upload) |

**Backcompat:** deprecate F2.1 com warning, mantemos por 1 release:
- `opencode mcp-docker pull <manifest>` → redireciona para `registry pull`
- `opencode mcp-docker up <manifest>` → erro explicando migração
- `opencode mcp-docker activate <project> <manifest>` → redireciona para `profile activate --scope=local`

### F5.7 — HTTP write actions

- Estende `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`:
  - `POST /experimental/positronic/mcp/profile` `{name, scope}` → `mcp.profile.activate`
  - `DELETE /experimental/positronic/mcp/profile/{name}` → `mcp.profile.deactivate`
  - `PATCH /experimental/positronic/mcp/profile/{name}/tools` `{enable|disable, server, tool}` → `mcp.profile.tools`
  - `POST /experimental/positronic/mcp/catalog/pull` `{oci}` → `mcp.catalog.pull`
  - `POST /experimental/positronic/mcp/policy/trusted` `{oci, action: add|rm}` → trusted catalog mgmt
  - `GET /experimental/positronic/mcp/desktop/<status|version|feature|kubernetes.status>` — read-only, sem auth
  - `POST /experimental/positronic/mcp/desktop/{start|stop|restart|update.apply|kubernetes.restart}` — mutating, exige `permission: "admin"`
- Todas as write actions exigem bearer token com `permission: "admin"` na sessão HTTP
- `mcp.invoke` (agent-allowed condicional) **NÃO** expõe via HTTP — HTTP é sempre operator-only

### F5.8 — Migração F2.1 → F5

- Script `scripts/migrate-mcp-docker.ts`:
  - Lê `$POSITRONIC_HOME/mcp/registry.json` (formato F2.1)
  - Para cada manifest, cria Custom Catalog local com tag `imported-from-f2-1:latest`
  - Push (opcional, `--push <oci>`) para registry do operador (depende de F3 marketplace estar pronto)
  - Lê `<projectPath>/.positronic/mcp.json` (formato F2.1), converte para `{scope: "local", name: <profile>}` apontando para profile criado
- **Backcompat:** mantemos leitor de `mcp.json` formato antigo por 1 release — se projeto tem só formato antigo, log warning, oferece migrate
- `packages/positronic-mcp-docker/src/store.ts` aceita ambos formatos, marca `legacy: true` em activation records novos
- **DoD:** rodar migrate em 3 projetos reais, garantir que activate post-migrate reativa os mesmos servers

### F5.9 — Telemetria mínima

- Contadores em `$POSITRONIC_HOME/state.sqlite` (reusa engine F2):
  - `mcp_invocations_total{project, profile, server, tool}` (Prometheus exposition)
  - `mcp_activate_total{project, scope}`
  - `mcp_deny_total{project, reason}`
  - `desktop_invocations_total{capability, mutating}`
- Endpoint `GET /experimental/positronic/metrics/mcp` retorna Prometheus exposition
- Endpoint `GET /experimental/positronic/metrics/desktop` retorna Prometheus exposition
- **Não** envia telemetria para fora — leitura local apenas
- **DoD:** curl ao endpoint retorna série temporal após 5 invocações de teste

### F5.10 — Auditoria: removendo o que não é mais necessário

- `broker.ts` (F2.1) **inteiro** deletado — substituído por `gateway.ts` que delega ao `docker mcp gateway run`
- Schema F2.1 `Manifest` **mantido** como tipo histórico (read-only) para o script de migrate
- `pull/up` capabilities removidas — equivalentes são `catalog pull` e `gateway run`
- HTTP `mcpStatus` simplificado — só `summary`, demais métricas vão para F5.9
- **DoD:** nenhum import referencia `broker.ts`, testes passam, docs auto-geradas (`bun scripts/generate-capabilities-docs.ts`) listam 33 capabilities novas

### F5.11 — Docker Desktop CLI surface (16 capabilities)

- **`src/desktop.ts`** — wrapper sobre `docker desktop <subcommand>` com:
  - 16 capabilities (F5.11 tabela acima), todas agent-allowed
  - `isTTY` detection — envia `--yes` automaticamente para `update` quando não-TTY
  - Platform gating para `engine.ls`/`engine.use` (Windows-only)
  - Audit log estendido com `{ts, capability, invoker, args_hash, exit_code, duration_ms}`
  - Timeout: 10s read (status, version, logs), 60s update, 30s diagnose
- **`test/desktop.test.ts`** — mock Docker Desktop CLI, valida shape de chamadas, platform gating, audit log entries
- **CLI integration:** adiciona `opencode mcp-docker desktop <subcommand>` (read + mutating)
- **HTTP integration:** endpoints read-only sem auth; mutating exigem bearer token `admin`
- **TUI integration:** adiciona tab "Desktop" em `/mcp` (F5.5)
- **Skill gating:** skill `mcp-docker-workflow` (F3) ensina o agente a pedir confirmação verbal antes de chamar capabilities mutating (`start`/`stop`/`restart`/`update.apply`/`kubernetes.restart`/`feature.enable`/`feature.disable`/`engine.use`/`diagnose --upload`)
- **DoD:** 16 capabilities funcionando, plataforma gating correto, audit log gravando para todas, TUI mostra tab Desktop, agente autônomo em `/goal` consegue diagnosticar mas pede confirmação antes de mutar

### F5.12 — Skills globais (instaladas via F3 marketplace)

Skills não são entregues em F5 — F3 é responsável pelos templates em `share/templates/global-skills/`, publicação como entries `skill-loader` no Custom Catalog privado (`positronic-mcp-catalog`) e auto-install via `registry pull`. F5 referencia e consome:

- **`mcp-docker-workflow`** (entregue em F3) — workflow: pull → inspect → profile add → restart. Mutating exige confirmação verbal. Mapa de erros comuns (digest mismatch, OAuth required, port collision) → próximos passos.
- **`docker-desktop`** (entregue em F3) — guia de referência completo do `docker desktop` CLI com decision tree, padrões de manutenção, troubleshooting.
- **DoD:** ambas as skills existem (F3), aparecem em `/skill-workshop` após pull do Custom Catalog, operador pode aprovar. Agente autônomo respeita o treinamento das skills antes de chamar capabilities F5.11 mutating.

## Plano de teste

| Camada | Ferramenta | Cobre |
|---|---|---|
| Unit | `bun test` | docker.ts, policy.ts, store.ts, schema.ts, desktop.ts |
| Integration | `bun test` com Docker CLI mock | service.ts (33 caps), invoker.ts, desktop.ts |
| E2E | docker compose com `docker-mcp` real | registry pull, profile activate, tool invoke, desktop status |
| Smoke | script bash | CLI commands funcionam, audit log gravado |
| Property | fast-check | policy merge é comutativa, idempotente |

**Cobertura mínima por capability:**
- Operator-only: 1 happy-path test
- Agent-allowed read-only: 1 happy-path + 1 deny test (gate não aplicável)
- Agent-allowed condicional (`mcp.invoke`): 3 testes (allowed, denied-trustedCatalogs-empty, denied-trustedCatalogs-mismatch)
- Mutating `docker.desktop.*`: 1 happy-path + 1 platform-gating test (Windows-only)

## Migration path (operador)

```bash
# 1. Update para versão F5 do fork (após F3)
$ cd alternative-positronic && git pull

# 2. Instalar Docker Desktop 4.62+ OU docker-mcp standalone
$ docker mcp --version        # confirmar substrate MCP
$ docker desktop --version    # confirmar substrate Desktop (4.44+)

# 3. Migrar F2.1 → F5
$ bun scripts/migrate-mcp-docker.ts --push ghcr.io/bill-kopp-ai-dev/positronic-mcp-catalog

# 4. Configurar trusted catalogs (policy.mcp.trustedCatalogs)
$ opencode mcp-docker policy trusted add ghcr.io/bill-kopp-ai-dev/positronic-mcp-catalog

# 5. Pull Custom Catalog privado (entregue em F3)
$ opencode mcp-docker registry pull ghcr.io/.../positronic-mcp-catalog:latest

# 6. Ativar profile per-project (operator-only)
$ opencode mcp-docker profile activate web-dev --scope=local

# 7. Validar tools disponíveis
$ opencode mcp-docker tools ls --profile=web-dev

# 8. Confirmar Desktop CLI disponível
$ opencode mcp-docker desktop status

# 9. (Opcional) Audit log
$ tail -f ~/.positronic/logs/audit.jsonl | jq 'select(.capability | startswith("mcp.") or startswith("docker.desktop."))'
```

## Riscos e mitigações

| Risco | Mitigação |
|---|---|
| `docker mcp` é Beta — API pode quebrar | Pin em versão 0.40.x; camada `catalog.ts` isola forma de CLI; CI roda contra tag fixa |
| Custom Catalog privado (F3) vira ponto único de falha | Workflow CI F3 valida YAML + digest em cada PR; mirror para Docker Hub como fallback opcional |
| Agent invocation habilitada vaza surface de ataque | `policy.mcp.trustedCatalogs` é opt-in por projeto, default vazio; allowlist por server/tool; audit log de toda invocação |
| Wrapper de segurança próprio adiciona latência | Audit log é fire-and-forget (não bloqueia resposta); wrapper só inspeciona manifest, não fluxo stdio |
| `docker.desktop.*` mutating chamado por agent autônomo sem confirmação | Skills `mcp-docker-workflow` + `docker-desktop` ensinam confirmação verbal; TUI exige Enter para confirmar |
| Operador perde familiaridade com F2.1 | Backcompat 1 release, warning logs, script migrate, tabela de mapeamento na doc |
| Homelab sem Docker Desktop | Documenta install standalone do `docker-mcp` em `~/.docker/cli-plugins/`; CI matrix inclui esse caso |
| F3 marketplace não entregue antes de F5 começar | Bloqueador; F5.2 não pode ser testado E2E sem F3 done. F5.1 pode ser desenvolvido isoladamente. |

## Open questions (resolver durante execução)

1. **Quem assina o Custom Catalog?** — operador mesmo (cosign self-signed) ou GitHub OIDC? Default: OIDC do GHCR (built-in)
2. **`policy.mcp.trustedCatalogs` aceita globs?** — começar literal, evoluir para glob se preciso
3. **Allowlist granular por tool ou por server?** — começar por server (1 toggle), evoluir para per-tool
4. **`mcp.invoke` retorna erro em deny ou passa silent?** — erro explícito (audit log entry já deixa rastro)
5. **Profiles expostos ao agent têm que estar em trustedCatalogs ou o server dentro do profile?** — começar pelo server (origem do OCI), evoluir para profile se perfil virar risco
6. **`docker.desktop.diagnose --upload` fica em capability agent-allowed?** — operador decidiu tudo agent-allowed, então sim; mas skill gating exige confirmação verbal. Reconsiderar se ocorrer abuso.
7. **Auto-start do Docker Desktop quando `status` retorna stopped?** — não implementar. Auto-start é decisão de operador, não do agente.

## DoD

- [ ] ADR 0004-bis (Superseded) aceito
- [ ] ADR 0006 §5 atualizado (mcp.invoke agent-allowed condicional)
- [ ] 33 capabilities implementadas e testadas
- [ ] `positronic-mcp-catalog` repo criado (F3, não bloqueia F5.1)
- [ ] TUI `/mcp` interativa (5 tabs)
- [ ] CLI `opencode mcp-docker` com 24 subcomandos
- [ ] HTTP write actions para activate/deactivate/policy + read-only Desktop
- [ ] Script migrate F2.1 → F5 funcional
- [ ] Audit log estendido, telemetria mínima exposta
- [ ] `broker.ts` deletado, sem imports pendentes
- [ ] Docs auto-geradas (`docs/capabilities/mcp-docker.md`) refletem 33 caps novas
- [ ] CHANGELOG documenta breaking change F2.1 → F5
- [ ] Migration guide em `docs/guides/mcp-docker-migration.md`
- [ ] Skills `mcp-docker-workflow` + `docker-desktop` instaladas (F3 dependencia, F5 referencia)

## References

- [Docker MCP Catalog and Toolkit](https://docs.docker.com/ai/mcp-catalog-and-toolkit/)
- [Docker MCP Gateway](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/)
- [Docker MCP Gateway CLI](https://docs.docker.com/ai/mcp-catalog-and-toolkit/cli/)
- [MCP Catalog](https://docs.docker.com/ai/mcp-catalog-and-toolkit/catalog/)
- [MCP Profiles](https://docs.docker.com/ai/mcp-catalog-and-toolkit/profiles/)
- [MCP Toolkit FAQs (security)](https://docs.docker.com/ai/mcp-catalog-and-toolkit/faqs/)
- [Docker Desktop CLI](https://docs.docker.com/desktop/features/desktop-cli/)
- [docker/mcp-gateway](https://github.com/docker/mcp-gateway) — CLI Go plugin
- [docker/mcp-registry](https://github.com/docker/mcp-registry) — community server registry
- [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md) — entrega marketplace (Custom Catalog + Skills)
- [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — F4 (skills refactor)
- ADR 0004 (Superseded) — broker próprio
- ADR 0005 — project organization (path = identity, mcp.json per-project)
- ADR 0006 — permissive default mode (operator-only list)
- F2.1 — capability `mcp-docker` original