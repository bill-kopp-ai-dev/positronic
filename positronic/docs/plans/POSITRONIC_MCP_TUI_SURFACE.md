# Plano MCP TUI Surface — dividir comandos slash entre paleta global e rota dedicada

- **Status:** rascunho, escopo aprovado em conversa em 2026-09-30
- **Fase alvo:** F5 (em execução)
- **ADR relacionado:** [`0004-bis`](../decisions/0004-bis-mcp-docker-catalog.md) — substitui a navegação ad-hoc por uma separação clara entre inspeção (paleta global) e workflow (rota dedicada).
- **Skill relacionada:** [`mcp-docker-workflow`](../../share/templates/global-skills/mcp-docker-workflow/SKILL.md) — provê a taxonomia "operator-only vs runtime" e a cadeia de comandos que esta UI vai espelhar.

## Contexto e motivação

A capability `@positronic/mcp-docker` expõe **22 comandos** declarados em [`Interface`](../../../../source/opencode/packages/positronic-mcp-docker/src/service.ts#L20-L232) e materializados como 11 subcomandos yargs em [`positronic-mcp-docker.ts`](../../../../source/opencode/packages/opencode/src/cli/cmd/positronic-mcp-docker.ts#L9-L247) e 1 endpoint HTTP read-only em [`positronic.ts`](../../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts#L730-L739). A TUI principal hoje só registra `/mcp` (`positronic.mcp.open` em [`routes.tsx`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L196-L207)), que renderiza a `McpView` read-only com manifests e containers.

Levantar 22 slashes no autocomplete principal polui a paleta (`/agents`, `/variants`, `/models`, `/mcps` já disputam atenção) e expõe comandos destrutivos (`pull`, `up`, `down`, `reconcile`) a contextos onde o operador pode estar editando código — fora do "modo MCP". Por outro lado, recolher tudo no shell yargs quebra o ciclo "operador dentro do TUI quer inspecionar/operar sem sair da sessão".

A solução é **dividir a superfície em duas camadas com policies diferentes**:

1. **Paleta global** — 4 slashes read-only, idempotentes, sem parâmetros posicionais.
2. **Rota `/mcp` dedicada** — view navegável com 18 comandos restantes, prompts para argumentos, `DialogConfirm` para mutações.

## Decisão de design (resumo)

| Critério | Paleta global | Rota `/mcp` |
|---|---|---|
| Mutatividade | Nunca | Permitida, com `DialogConfirm` |
| Parâmetros | Nenhum obrigatório | Coletados via `DialogPrompt.show` |
| Risco | Zero side-effect | Pode parar container / criar Docker profile |
| Frequência | "Inspect antes de mexer" | "Executar workflow completo" |
| Categoria no comando | `category: "Positronic"` | mesma; fica agrupada por `route === "mcp"` |

A categoria única ("Positronic") no autocomplete evita que o operador se perca entre namespaces. A diferença de comportamento vem do contexto (rota aberta vs sessão livre), não de nomenclatura.

## Mapeamento dos 22 comandos

### ✅ 4 slashes na paleta global (read-only, sem parâmetros)

| Slash | Capability | Service method | Por que merece a paleta |
|---|---|---|---|
| `/mcp-list` | `experimental.positronic.mcp.catalog.list` | `docker.catalogList()` | Visão geral de catálogos instalados (Docker MCP). Espelha `/agents`, `/variants`. |
| `/mcp-status` | `experimental.positronic.docker.list` | `docker.containers()` | Containers broker-owned ativos na sessão. |
| `/mcp-registry` | `experimental.positronic.mcp.list` | `docker.list()` | Manifests do `$POSITRONIC_HOME/mcp/registry.json` (F2.1). |
| `/mcp-profiles` | `experimental.positronic.mcp.profile.list` | `docker.profileList()` | Perfis Docker conhecidos. |

> Todos os quatro são idempotentes e nenhum escreve — exatamente o perfil dos slashes que já vivem na paleta.

### 🔒 18 comandos ficam exclusivamente na rota `/mcp`

| Categoria | Comandos | Justificativa |
|---|---|---|
| **Catálogo** (4) | `catalog.show`, `catalog.servers`, `catalog.verify`, `server.inspect` | Exigem `<reference>` (e `verify` exige `<digest>`); debug profundo. |
| **Perfil — leitura** (3) | `profile.show`, `profile.preview`, `profile.validate` | Exigem `<profile>` ou `<projectPath>` absoluto. |
| **Perfil — mutação** (1) | `profile.reconcile` | **Mutativo** — cria/verifica Docker profile + audit log + marker. `DialogConfirm` obrigatório. |
| **Registry search** (1) | `searchCapabilities` | Filtra por `<query>`; é busca, não overview. |
| **Activate / Deactivate** (2) | `activate`, `deactivate` | Mutativos + exigem `<projectKeyOrName>` + `<manifestID>`; F2.1 legacy. |
| **Ciclo de vida container** (5) | `pull`, `up`, `down`, `logs`, `containers` | Mutativos (Docker daemon). `pull`/`up` criam container; `down` remove. Logs exigem container ID. |
| **Helper interno** (1) | `activeConfigs` | Helper de spawn do upstream MCP — nunca deve ser slash. |
| **Catalog.list (duplicado)** (1) | `catalog.list` | Aparece também na paleta como `/mcp-list`. |

## Layout da rota `/mcp` (substitui a `McpView` atual)

A rota `/mcp` deixa de ser uma única `McpView` read-only e vira um **plugin TUI completo** seguindo o padrão estabelecido por [`projects`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/) e [`skills`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/): split-pane, modos de operação finitos, máquina de estados, help overlay, prompt inline e confirmações. Mantemos `Frame` do projeto (sem reinventar chrome) e reusamos os primitivos compartilhados (`Loading`, `ErrorView`, `Card`, `SectionHeader`, `KeyChip`, `StatusBadge`).

### Wireframe (split layout, `browse` mode)

```
❮ MCP Docker › Catalogs · ghcr.io/docker/mcp/catalog:v1           [? help · esc close]
─────────────────────────────────────────────────────────────────────────────────
 CATALOGS (2)                              ╱ DETAIL — CATALOG METADATA
 ▸ docker/mcp/catalog:v1        ●         ╱ ref        docker/mcp/catalog:v1
   ghcr.io/docker/mcp/catalog:…           ╱ digest     sha256:aaaa…
 ▸ my-corp/internal:v2          ○        ╱ title      "Docker MCP official"
                                          ╱ servers    12
 CATALOG SERVERS (12)                     ╱ source     /opt/.../catalog.json
 ▸ filesystem                             ╱ created    2026-09-15
 ▸ github                                 ╱
 ▸ git                                    ╱
   …                                      ╱
─────────────────────────────────────────────────────────────────────────────────
 catalog: docker/mcp/catalog:v1            [2] catalogs  · list focus
                                          ↑↓ move · ↵ detail · 1/2/3 sections · / filter · ? help · q close
```

### Wireframe (single-pane `<80 col`, `browse` mode)

```
❮ MCP Docker › Catalog: docker/mcp/catalog:v1                       [esc close]
──────────────────────────────────────────────────────────────────────────
▼ CATALOGS (2)
  ▸ docker/mcp/catalog:v1   ●
  ▸ my-corp/internal:v2     ○
                                                                  2 catalogs
                                                          ↑↓ move · ↵ open · esc back · q close
```

### Source map (espelha o padrão dos plugins Projects/Skills)

| Arquivo | Responsabilidade | Inspirado em |
|---|---|---|
| `feature-plugins/positronic/mcp/README.md` | Entry point + wireframes + keymap | `projects/README.md`, `skills/README.md` |
| `feature-plugins/positronic/mcp/frame.tsx` | Re-exporta `Frame` de `projects/frame.tsx` (zero duplicação) | já existe |
| `feature-plugins/positronic/mcp/chrome.tsx` | `McpStatusBadge` (color-coded por container status), `CatalogRow`, `ProfileRow`, `ContainerRow` | `projects/chrome.tsx`, `skills/chrome.tsx` |
| `feature-plugins/positronic/mcp/types.ts` | Wire types + `Mode`, `Pane`, `Section` | `projects/types.ts`, `skills/types.ts` |
| `feature-plugins/positronic/mcp/bindings.ts` | `mcpBindings(mode, context)` + `useMcpBindings` | `projects/bindings.ts`, `skills/bindings.ts` |
| `feature-plugins/positronic/mcp/browse.tsx` | `<McpBrowse>` — virtual list com seções lazygit-style | `projects/browse.tsx`, `skills/browse.tsx` |
| `feature-plugins/positronic/mcp/tabs.tsx` | `<McpTabs>` — Catalogs / Servers / Profiles / Legacy tabs com indicator `▸` | `projects/tabs.tsx` |
| `feature-plugins/positronic/mcp/filter.tsx` | `<McpFilter>` — `<input>` live filter | `projects/filter.tsx`, `skills/filter.tsx` |
| `feature-plugins/positronic/mcp/detail.tsx` | `<McpDetail>` — JSON viewer + status badges para o item selecionado | `projects/detail.tsx`, `skills/detail.tsx` |
| `feature-plugins/positronic/mcp/confirm.tsx` | `<McpConfirm>` — `<DialogConfirm>` inline com diff do que vai mudar; `<McpConfirmTyped>` — `rm -I` style para `down`/`reconcile` (digit `<profile id>` antes de aceitar) | `projects/confirm.tsx`, `skills/confirm.tsx` |
| `feature-plugins/positronic/mcp/prompt.tsx` | `<McpPrompt>` — wrapper sobre `DialogPrompt.show` que conhece a aridade de cada comando (`reference`, `digest`, `projectPath`, `containerID`, `tail`) e empilha prompts até completar | `dialog-prompt.tsx` (reuso) |
| `feature-plugins/positronic/mcp/loading.tsx` | Re-exporta `Loading`/`ErrorView` de `projects/loading.tsx` | já existe |
| `feature-plugins/positronic/mcp/layout.tsx` | Root: `<Frame>` + split-pane + state machine + bindings | `projects/layout.tsx`, `skills/layout.tsx` |
| `feature-plugins/positronic/mcp/help.tsx` | `<McpHelp>` overlay — lista keymaps por seção (`?` toggle) | `skills/layout.tsx` `renderHelpOverlay` |
| `test/feature-plugins/positronic/mcp-wireframes.test.tsx` | Snapshots 80×24 e 120×40 dos 8 estados (4 seções × `{browse, filter, confirm, prompt}`) | `projects-wireframes.test.tsx` |
| `test/feature-plugins/positronic/mcp-bindings.test.ts` | Tabela de bindings por `(mode, section, pane)` | `projects-bindings.test.ts` |
| `test/feature-plugins/positronic/mcp-confirm.test.tsx` | Diff preview em cada mutação | `projects-confirm.test.tsx` |

### Layout strategy (decisões explícitas)

1. **Split-pane em ≥ 80 col, single-pane em < 80 col.** Igual a `skills/layout.tsx` (`skillsLayoutForWidth(width): "compact" | "split"`). O `compact` mode esconde o painel esquerdo e mostra `tabs` + `browse` + `detail` em sequência (igual a `skills`).
2. **Quatro seções (tabs primárias)**: `Catalogs` (lê `docker mcp catalog *`), `Servers` (`docker mcp server inspect`), `Profiles` (`docker mcp profile *`), `Legacy` (registry F2.1 + activate/deactivate/pull/up/down/logs/containers). Atalho: `1/2/3/4`.
3. **Modo machine** (state finito, igual a `skills`):

   | Mode | Quando entra | Sai para |
   |---|---|---|
   | `browse` | default | `filter`, `detail`, `confirm-*`, `prompt`, `help`, `close` |
   | `filter` | `/` | `browse` (esc), `detail` (↵) |
   | `detail` | ↵ em browse | `browse` (h), `prompt` (executar comando) |
   | `prompt` | ↵ em item que exige args | `confirm-*` (recolhido args) ou `browse` (cancel) |
   | `confirm-readonly` | comandos read-only com args (`catalog.show`) | `browse` após mostrar JSON inline |
   | `confirm-mutate` | `pull`, `up`, `down`, `activate`, `deactivate` (diff preview) | `browse` após HTTP OK |
   | `confirm-typed` | `reconcile` (digita `<profile id>`) | `browse` após HTTP OK |
   | `help` | `?` | `browse` |
   | `loading` | qualquer HTTP em voo | estado de origem após resolver |
   | `error` | última HTTP falhou + retry manual | `browse` |

4. **Pane focus**: `list` ↔ `detail` via `tab`. `list` é o default; `detail` exibe `<McpDetail>` com o JSON ou tabela do item selecionado. **Cross-pane**: `r` (refresh) e `esc` funcionam em qualquer pane.
5. **Confirm gate**: o componente `<McpConfirm>` é mountado no slot `detail` quando `mode ∈ {confirm-readonly, confirm-mutate, confirm-typed}`. Não usa `dialog.replace` (mantém contexto). Reusa `KeyChip`, `Card`, `StatusBadge` de `projects/chrome.tsx`.
6. **Prompt inline**: `<McpPrompt>` empilha `DialogPrompt.show` para cobrir aridade 2/3 sem aninhar modais. Implementação: `let queue: ArgSpec[] = pendingCommand.args; while (queue.length) { const value = await DialogPrompt.show(…); args.push(value); queue = queue.shift()!.next ?? []; }`. Cancel = return ao `browse`.
7. **Status row no footer**: `"<n> catalogs · <n> profiles · <n> containers running"` em browse; status do comando em voo durante `loading`. Espelha `frameStatus()` em `skills/layout.tsx`.
8. **Help overlay** (`?` toggle): lista `KEYMAPS_BY_SECTION` em 3 grupos (`NAVIGATION`, `ACTIONS`, `VIEW`) — reusa o padrão de `HELP_GROUPS` em `skills/layout.tsx:1210`.

### Confirm gate — diff preview por comando mutativo

| Comando | Diff mostrado em `<McpConfirm>` | Tipo de confirm |
|---|---|---|
| `pull <manifest>` | `Will pull <image>@<sha256>` + estimated size (se disponível) | `confirm-mutate` — `y/n` |
| `up <manifest>` | `Will run container <id> on network <net>, mounts: <…>` | `confirm-mutate` — `y/n` |
| `down <container>` | `Will rm -f container <id> (manifest <id>, status <status>)` | `confirm-typed` — digita `<container-id>` |
| `activate <project> <manifest>` | `Will add <manifest> to <project>/.positronic/mcp.json` | `confirm-mutate` — `y/n` |
| `deactivate <project> <manifest>` | `Will remove <manifest> from <project>/.positronic/mcp.json` | `confirm-mutate` — `y/n` |
| `reconcile <projectPath>` | `Will create Docker profile <name>-<hash12> for <servers.length> servers, <tools.total> tools allowed` | `confirm-typed` — digita `<projectPath>` (rm -I style) |
| `registry.search`, `catalog.show/servers/verify`, `server.inspect`, `profile.show/preview/validate` | `Read-only — no changes` | `confirm-readonly` — só exibe JSON |

`reconcile` e `down` ganham o `confirm-typed` (mais forte) por dois motivos: `reconcile` cria um profile Docker novo no host e `down` remove container irreversivelmente. Mesma motivação de `ConfirmDelete` em `projects/confirm.tsx:179`.

### Bindings (keymap por seção)

Reusa `mcpBindings(mode, context): readonly McpBinding[]` no padrão de `skillsBindings`. Tabela consolidada:

| Mode | Key | Action | Disponível em |
|---|---|---|---|
| `browse` | `up`/`down` | move seleção | list pane |
| `browse` | `return` | abrir detail / iniciar comando | list pane |
| `browse` | `tab` | focar detail pane | sempre |
| `browse` | `1`/`2`/`3`/`4` | trocar section | list pane |
| `browse` | `e` | executar comando (abre prompt) | list pane |
| `browse` | `/` | filter mode | list pane |
| `browse` | `r` | refresh seção atual | sempre |
| `browse` | `?` | help overlay | sempre |
| `browse` | `q` / `esc` | fechar rota | sempre |
| `filter` | `esc` | sair filter | list pane |
| `filter` | `return` | abrir match | list pane |
| `detail` | `h` / `esc` | voltar para list | detail pane |
| `detail` | `e` | executar comando selecionado | detail pane |
| `confirm-readonly` | `esc` / `q` | voltar para browse | detail pane |
| `confirm-mutate` | `y` | confirmar | detail pane |
| `confirm-mutate` | `n` / `esc` | cancelar | detail pane |
| `confirm-typed` | `return` | submeter texto | detail pane |
| `confirm-typed` | `esc` / `ctrl+c` | cancelar | detail pane |
| `prompt` | `enter` (submit) | enviar valor | prompt overlay |
| `prompt` | `esc` | cancelar e voltar | prompt overlay |
| `help` | `?` / `esc` / `q` | fechar overlay | overlay |

`confirm-typed` rejeita submissão enquanto `input !== phrase` (igual a `ConfirmDelete` em `projects/confirm.tsx:179`). Footer keymap string é gerada por `mcpKeymapFooter(mode, section, pane)` — espelha `footer()` em `projects/layout.tsx:1057`.

### HTTP surface (consumido pela TUI via `api.request`)

Mesma tabela da versão anterior do plano; mantida por completude aqui com o tipo de body:

| Path | Method | Body | Mutativo? |
|---|---|---|---|
| `/experimental/positronic/mcp` | GET | — | não (existente) |
| `/experimental/positronic/mcp/catalogs/:ref/show` | POST | `{}` | não |
| `/experimental/positronic/mcp/catalogs/:ref/servers` | POST | `{}` | não |
| `/experimental/positronic/mcp/catalogs/:ref/verify` | POST | `{ digest }` | não |
| `/experimental/positronic/mcp/catalogs/:ref/servers/:server` | POST | `{}` | não |
| `/experimental/positronic/mcp/profiles` | GET | — | não |
| `/experimental/positronic/mcp/profiles/:id/show` | POST | `{}` | não |
| `/experimental/positronic/mcp/profiles/preview` | POST | `{ projectPath }` | não |
| `/experimental/positronic/mcp/profiles/validate` | POST | `{ projectPath }` | não |
| `/experimental/positronic/mcp/profiles/reconcile` | POST | `{ projectPath, confirm: true }` | sim |
| `/experimental/positronic/mcp/registry/search` | POST | `{ query }` | não |
| `/experimental/positronic/mcp/activate` | POST | `{ project, manifest, confirm: true }` | sim |
| `/experimental/positronic/mcp/deactivate` | POST | `{ project, manifest, confirm: true }` | sim |
| `/experimental/positronic/mcp/docker/pull` | POST | `{ manifest, confirm: true }` | sim |
| `/experimental/positronic/mcp/docker/up` | POST | `{ manifest, confirm: true }` | sim |
| `/experimental/positronic/mcp/docker/down` | POST | `{ containerID, confirm: true }` | sim |
| `/experimental/positronic/mcp/docker/logs` | POST | `{ containerID, tail }` | não |

### Endpoint guards (handler wrapper)

Helper único `mcpMutation(api, body, fn)`:

```ts
const mcpMutation = <A>(body: { confirm?: boolean } | undefined, capability: string, fn: () => Effect.Effect<A, McpDockerError, R>) =>
  Effect.gen(function* () {
    if (!body?.confirm) {
      return yield* new HttpApiError.BadRequest({ message: `${capability} requires confirm: true` })
    }
    const result = yield* fn().pipe(Effect.catchTag("McpDockerError", (cause) => {
      switch (cause.reason) {
        case "not-found":       return new HttpApiError.NotFound({ message: cause.message })
        case "invalid-manifest":
        case "invalid-profile":
        case "invalid-activation":
        case "io":              return new HttpApiError.BadRequest({ message: cause.message })
        case "docker":          return new HttpApiError.InternalServerError({ message: cause.message })
      }
    }))
    // audit log entry written by fn() before the mutation
    return result
  })
```

Garantias:

1. `confirm: true` é obrigatório em **qualquer** endpoint mutativo; ausente → 400 Bad Request sem side-effect.
2. `McpDockerError.reason` mapeado 1-para-1 para `HttpApiError` apropriado.
3. Cada mutação grava uma linha em `$POSITRONIC_HOME/logs/audit.jsonl` **antes** de chamar `docker`/`reconcile`, exatamente como o `reconcile` atual já faz em `service.ts:370-373`.

### Testes (replicar o padrão de projects/skills)

`bun test packages/tui/test/feature-plugins/positronic/`:

- `mcp-wireframes.test.tsx` — snapshots 80×24 dos 8 estados (4 sections × `{browse, filter, confirm-mutate, confirm-typed}`) + snapshots 120×40 do split-pane.
- `mcp-bindings.test.ts` — tabela de bindings para cada `(mode, section, pane)`; checa que `e` em `detail` com item de `Servers` aciona `prompt` com aridade correta.
- `mcp-confirm.test.tsx` — `<McpConfirm>` para `pull`, `up`, `down`, `reconcile`; verifica que o diff string contém image/container/profile e que `confirm-typed` rejeita submit com input vazio.
- `mcp-loading.test.tsx` — `<Loading>`/`<ErrorView>` reusados; verifica que `r` retry refaz a última HTTP.
- `mcp-help.test.tsx` — overlay mostra `KEYMAPS_BY_SECTION` em três grupos; `?` fecha.
- `mcp-prompt.test.tsx` — `pull` (1 arg) → 1 prompt; `verify` (2 args) → 2 prompts sequenciais; `cancel` no primeiro → não chama HTTP.

`bun test packages/opencode/test/server/positronic-mcp.test.ts`:

- Cada endpoint mutativo sem `confirm: true` → 400 Bad Request.
- `McpDockerError.reason === "not-found"` → 404 NotFound.
- `McpDockerError.reason === "docker"` → 500 InternalServerError.
- Audit log escrito em ordem: `started` → `committed`/`failed`.

## Fases de implementação

### Fase A — Esqueleto do plugin (apenas arquivos vazios + entry)

**Arquivos novos (zero lógica):**

```
packages/tui/src/feature-plugins/positronic/mcp/
├── README.md             # entry point com wireframes + keymap
├── types.ts              # types vazios exportando McpBindingAction
├── bindings.ts           # mcpBindings(mode) → [] por enquanto
├── loading.tsx           # re-export de projects/loading
├── frame.tsx             # re-export de projects/frame
├── layout.tsx            # placeholder <box>test</box>
├── browse.tsx            # placeholder
├── tabs.tsx              # placeholder
├── detail.tsx            # placeholder
├── filter.tsx            # placeholder
├── confirm.tsx           # placeholder
├── prompt.tsx            # placeholder
└── help.tsx              # placeholder
```

`routes.tsx` continua importando `McpView` de `./routes` mas `McpView` agora faz `return <McpLayout api={api} />` chamando o novo módulo.

**Verificação:** `bun run check` passa; `/mcp` ainda abre mas mostra o placeholder. Smoke: `positronic mcp-docker ...` (CLI) continua funcionando — nenhuma regressão.

### Fase B — Slashes read-only na paleta global

**Arquivo:** `packages/tui/src/feature-plugins/positronic/routes.tsx`

1. Adicionar 4 entradas no array de `commands` do `registerLayer` (linha 196):
   - `{ name: "positronic.mcp.catalog.list", slashName: "mcp-list", title: "List MCP catalogs", category: "Positronic", run() { openMcpSection(props.api, "catalogs", { query: "" }) } }`
   - idem para `mcp-status` (`"containers"` section), `mcp-registry` (`"legacy"` section com filtro vazio), `mcp-profiles` (`"profiles"` section).
2. `openMcpSection` é um helper que faz `api.route.navigate("mcp", { section, returnRoute: api.route.current })` — abre a rota dedicada já com a seção selecionada. Reusa o `params` pattern de `memory-explorer.tsx:31`.
3. `bindings`: `api.tuiConfig.keybinds.gather("positronic.mcp-slashes", [...])` para que `tab agents` e `ctrl+p commands` capturem os atalhos.

**Verificação:** TUI sobe, `ctrl+p` lista os 4 novos slashes no namespace `Positronic`. Cada um abre `/mcp` com a seção pré-selecionada. Wireframe snapshot atualizado.

### Fase C — Endpoints HTTP para mutações + read-only

**Arquivos:**
- `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts` (adiciona `Paths` + 16 endpoints)
- `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts` (handlers + `mcpMutation` wrapper)

Tabela completa de endpoints está acima. Schemas `HttpApiError` declarados: `BadRequest`, `NotFound`, `Conflict`, `InternalServerError`. Cada endpoint de leitura retorna o JSON do service method. Cada endpoint mutativo chama `auditMutation(capability, payload)` (helper) antes do dispatch.

**Verificação:** `bun test packages/opencode/test/server/positronic-mcp.test.ts` cobre os 6 cenários do helper. CLI continua funcional.

### Fase D — Layout + Browse + Tabs + Loading + Filter + Help

**Arquivos:** `mcp/layout.tsx`, `mcp/browse.tsx`, `mcp/tabs.tsx`, `mcp/filter.tsx`, `mcp/help.tsx`.

Implementação segue literalmente o padrão de `skills/layout.tsx:74-1208`:

1. `McpLayout` é a root; usa `useTerminalDimensions` para decidir `compact`/`split`.
2. Sinais primários: `mode`, `section`, `pane`, `selectedIndex` (por seção), `filterText`, `proposals/browse/legacy state` (substitui por seção atual).
3. `McpBrowse` lista itens da seção ativa (read-only), agrupados por `SectionHeader`.
4. `McpTabs` renderiza `1/2/3/4` no topo do split-pane (ou no single-pane); indicador `▸` na ativa.
5. `McpFilter` é `<input>` + lista filtrada (igual `SkillFilter`).
6. `McpHelp` é overlay `position="absolute"` no centro, idêntico a `skills/layout.tsx:1089`.
7. Frame title: `MCP Docker › <Section>` (espelha `Skills Navigator › <Tab>`).

**Verificação:** snapshots 80×24 + 120×40 dos 4 estados de `browse` (1 por seção). Navegação com `tab` alterna pane. `/` entra em filter; `esc` sai. `?` abre help.

### Fase E — Detail + Confirm + Prompt (fluxos de execução)

**Arquivos:** `mcp/detail.tsx`, `mcp/confirm.tsx`, `mcp/prompt.tsx`.

1. `McpDetail` renderiza o JSON do item selecionado (read-only) ou, se o item for um comando, mostra `<KeyChip>e execute</KeyChip>`.
2. `<McpPrompt>` empilha `DialogPrompt.show` por argumento do comando (usa `ARGS_SPEC` table).
3. `<McpConfirm>` cobre os três tipos:
   - `confirm-readonly`: badge `info`, mostra JSON inline após HTTP OK.
   - `confirm-mutate`: `Card tone="warn"`, diff + `[y] confirm · [n/esc] cancel`.
   - `confirm-typed`: reusa exatamente o pattern de `ConfirmDelete` (typed `<profile id>` antes de submit virar `error` color).
4. Após commit, `layout.tsx` volta para `browse`, refetcha a seção afetada e mostra `<StatusBadge kind="saved">.

**Verificação:**
- `mcp-confirm.test.tsx`: 4 mutações com diff; `confirm-typed` rejeita input parcial.
- `mcp-prompt.test.tsx`: 1, 2, 3 prompts sequenciais; cancel não chama HTTP.
- Smoke E2E manual: `opencode mcp-docker profile reconcile /home/bill/Projects/percival-deep-research` (CLI) vs `/mcp → Profiles → reconcile` (TUI) devem produzir o mesmo profile ID.

### Fase F — Skill, AGENTS.md, commit, push

1. Atualizar skill [`mcp-docker-workflow`](../../share/templates/global-skills/mcp-docker-workflow/SKILL.md) com a seção "Slash surface" referenciando `/mcp` (rota dedicada) e os 4 slashes globais.
2. Atualizar `positronic/AGENTS.md` (linha 32) marcando F5.13 = "MCP TUI surface".
3. Conventional commits (escopo por pacote):
   - `feat(positronic-tui): mcp plugin layout split (frame + browse + tabs + filter + help)`
   - `feat(positronic-tui): mcp confirm gate + prompt queue + audit indicator`
   - `feat(positronic-tui): expose 4 mcp read-only slashes in global palette`
   - `feat(positronic-mcp-docker): 16 mutation/inspection endpoints under /experimental/positronic/mcp/...`
   - `docs(positronic): mcp-docker-workflow skill — slash surface + /mcp route`
4. Push conforme [`AGENTS.md` §"Receita canônica de push"](../../AGENTS.md): superproject → `main`, submódulo → `fork-tracking-main`, bump do gitlink.

## Critérios de aceitação

- [ ] `ctrl+p` na paleta principal lista apenas 4 novos slashes (`/mcp-list`, `/mcp-status`, `/mcp-registry`, `/mcp-profiles`) no namespace `Positronic`.
- [ ] `/mcp` (já existente) abre uma view navegável com 4 seções (Catalogs, Servers, Profiles, Legacy F2.1) totalizando 18 comandos acessíveis.
- [ ] Comandos que exigem argumentos (ex: `catalog.show`) abrem `DialogPrompt` em sequência até a aridade estar completa; cancel volta ao menu.
- [ ] Comandos mutativos (`reconcile`, `pull`, `up`, `down`, `activate`, `deactivate`) só executam após `DialogConfirm` com `confirm: true` no body.
- [ ] Endpoint `POST .../mcp/profiles/reconcile` rejeita body sem `confirm: true` com 400 Bad Request.
- [ ] Audit log (`$POSITRONIC_HOME/logs/audit.jsonl`) registra uma linha por operação mutativa com `capability`, `invoker`, `project`, `decision`, `result`.
- [ ] Typecheck passa (`./positronic/scripts/positronic-typecheck.sh`).
- [ ] Smoke manual: `positronic mcp-docker profile preview /home/bill/Projects/percival-deep-research` (CLI legada) e `/mcp → Profiles → preview` (TUI) retornam o mesmo JSON.

## Riscos e mitigações

| Risco | Mitigação |
|---|---|
| `DialogConfirm` esquecer de mandar `confirm: true` em alguma mutação | Handler genérico `mcpOperation` aplica um guard `if (!body.confirm) yield* new HttpApiError.BadRequest(...)` antes de despachar. |
| Sub-comandos sobreporem o mesmo `slashName` (`/mcp`) | Bindings usam `name` único (`positronic.mcp.catalog.list`); `slashName` é apenas cosmético para autocomplete. |
| `up`/`pull` travarem o TUI enquanto Docker roda | `DialogPrompt` com `busy: true` + `Spinner` durante a chamada HTTP; reusa o padrão de `plugins.tsx:48`. |
| Refatorar `routes.tsx` quebrar `positronic.memory.open` que está no mesmo bloco | Manter o array existente e adicionar 2 `commands` novos (slashes + bindings). Não remover nada. |
| Auditoria esquecer uma mutação | Helper único `auditMutation(capability, payload)` chamado de todos os handlers mutativos. |

## Não-objetivos

- Não criar CLI nova: os 11 subcomandos yargs existentes em `positronic-mcp-docker.ts` permanecem como fonte de verdade para operadores no shell.
- Não expor mutações como slash da paleta global. A divisão é intencional.
- Não implementar `mcp.catalog.list` em duplicidade na rota `/mcp` se já estiver na paleta — permanece apenas na paleta como `/mcp-list`.
- Não criar TUI separada; a `McpView` da rota `/mcp` é a única superfície TUI dedicada.
- Não tocar em capabilities fora de `experimental.positronic.mcp.*` e `experimental.positronic.docker.*`.

## Compatibilidade

- A skill `mcp-docker-workflow` continua autoritativa para uso via CLI; este plano adiciona a superfície TUI sem alterar os comandos.
- O endpoint `GET /experimental/positronic/mcp` (atual `mcpStatus`) permanece read-only e estável; novos endpoints são aditivos sob `/experimental/positronic/mcp/...`.
- O submódulo `source/opencode` ganha feature-plugin e handlers HTTP; o superproject ganha plano + skill atualizada. Nenhum arquivo de capability (`@positronic/mcp-docker`) precisa de mudança além dos comentários JSDoc já presentes na `Interface`.
- A rota `positronic.memory.open` e os slashes de outros feature-plugins (`agents`, `goals`, `projects`, `skills`) **permanecem inalterados**. A Fase B adiciona 4 entradas ao array `commands` em `routes.tsx:196` sem remover nenhum dos existentes (verificado manualmente em revisão).

## Referências cruzadas

- **Continuação de** [`POSITRONIC_F5_MCP_CATALOG_REFACTOR.md`](./POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) — entrega F5.1-F5.12 (catálogo + profiles + audit + skills). Este plano é a entrega F5.13 (TUI surface).
- **Aplicado a** [`POSITRONIC_MCP_PERCIVAL_BENCH.md`](./POSITRONIC_MCP_PERCIVAL_BENCH.md) — o plano de bench dos 4 servers Percival será executado via TUI `/mcp → Profiles → reconcile` em vez da CLI yargs pura, uma vez que Fase D/E esteja pronta.
- **Mover para F3** (Futuro, fora deste plano): quando o F3 (positronic-mcp-catalog marketplace) for implementado, a section `Catalogs` ganha um `▸ install <ref>` mutativo que segue exatamente o mesmo padrão `confirm-mutate` documentado em "Confirm gate".
- **Substitui** [`mcp-docker.md` capability](../capabilities/mcp-docker.md) — TUI surface vira a superfície canônica do agente, complementando a CLI.

## Fluxos end-to-end (referência para testes de aceitação)

### Cenário 1 — Inspeção read-only via paleta global

Operador em qualquer projeto executa `/mcp-profiles`. A paleta despacha:

```ts
// routes.tsx:comando slash
{
  name: "positronic.mcp.profile.list",
  slashName: "mcp-profiles",
  title: "List MCP profiles",
  category: "Positronic",
  run: () => openMcpSection(api, "profiles", { query: "" })
}
```

`openMcpSection` faz `api.route.navigate("mcp", { section: "profiles", query: "" })`. O `McpLayout` lê `params.section` na primeira renderização e seleciona a tab `Profiles` automaticamente. Resultado: a view abre já na seção certa, sem navegação extra.

### Cenário 2 — Execução mutativa via rota `/mcp`

Operador dentro de `/mcp → Profiles` seleciona `reconcile /home/bill/Projects/percival-deep-research` e aperta `e`.

```
┌─ MCP Docker › Profiles                                          [? help]
──────────────────────────────────────────────────────────────────────
▼ PROFILES (4)
  ▸ percival-deep-research-a1b2c3d4e5f6   ●  (in sync)
  ▸ percival-agentmail-mcp-7g8h9i0j1k2l    ●  (in sync)
  ▸ percival-khan-calendar-3m4n5o6p7q8r    ⚠  (drift detected)
  ▸ percival-notes-mcp-9s0t1u2v3w4x        ●  (in sync)

                                            4 profiles · e execute · / filter
```

Sequência:

1. `mode: browse` → `mode: prompt` (primeiro argumento: `projectPath`).
2. `DialogPrompt.show(dialog, "Project path", { placeholder: "/path/to/project" })` exibe input com valor sugerido `cwd` se for Positronic project.
3. Usuário confirma; como `reconcile` exige `confirm-typed`, o prompt é seguido de `McpConfirmTyped` pedindo para digitar `/home/bill/Projects/percival-deep-research` antes de aceitar.
4. TUI chama `POST /experimental/positronic/mcp/profiles/reconcile` com `{ projectPath, confirm: true }`.
5. Endpoint: `mcpMutation(...)` valida `confirm`, executa `docker.profileReconcile(projectPath)`, grava audit `started` → `committed`.
6. TUI exibe `<StatusBadge kind="saved"> Profile reconciled: percival-deep-research-a1b2c3d4e5f6</StatusBadge>` no rodapé e refaz `GET /experimental/positronic/mcp/profiles` para atualizar a lista.

### Cenário 3 — E2E agent (integrado com `POSITRONIC_MCP_PERCIVAL_BENCH.md`)

Operador roda `positronic` e pede "suba os 4 servers Percival via MCP". O agente:

1. Lê a skill `mcp-docker-workflow` (já diz: usar TUI `/mcp` ou CLI yargs).
2. Decide usar TUI porque é mais seguro para o operador ver os diffs.
3. Executa `/mcp-registry` (palette) para ver os 4 manifests já pinados.
4. Navega `/mcp → Profiles → reconcile /home/bill/Projects/percival-deep-research`.
5. Após sucesso, replica o fluxo para os outros 3 projects.

> Importante: o agente não deve chamar `docker pull`/`up` diretamente — deve passar pelo reconcile. Esta regra é codificada na skill `mcp-docker-workflow` (Decision tree).

## Diagrama de sequência — fluxo confirm-typed

```
Operador       McpLayout          McpPrompt         McpConfirm       HTTP API           service.reconcile     audit.log
  │                │                  │                  │                │                       │                 │
  │  e (em reconcile)                  │                  │                │                       │                 │
  ├───────────────►│                  │                  │                │                       │                 │
  │                │ mode: prompt     │                  │                │                       │                 │
  │                ├─────────────────►│                  │                │                       │                 │
  │  type path + ↵  │                  │                  │                │                       │                 │
  ├───────────────►│                  │                  │                │                       │                 │
  │                │                  │   args collected │                │                       │                 │
  │                │ mode: confirm-typed                  │                │                       │                 │
  │                ├─────────────────────────────────────►│                │                       │                 │
  │  type phrase + ↵                  │                  │                │                       │                 │
  ├───────────────►│                  │                  │                │                       │                 │
  │                │                  │       submit ─────►                │                       │                 │
  │                │                  │                  │ POST /reconcile │                       │                 │
  │                │                  │                  ├───────────────►│                       │                 │
  │                │                  │                  │                │ audit started ──────────────────────►   │
  │                │                  │                  │                │ profileReconcile()    │                 │
  │                │                  │                  │                ├──────────────────────►│                 │
  │                │                  │                  │                │                       │ flock + Docker  │
  │                │                  │                  │                │                       │ profile create  │
  │                │                  │                  │                │◄─────────────────────┤                 │
  │                │                  │                  │                │ audit committed ──────────────────────►  │
  │                │                  │                  │◄───────────────┤                       │                 │
  │                │                  │                  │ { profileID }  │                       │                 │
  │                │ mode: browse      │                  │                │                       │                 │
  │                │   + refetch      │                  │                │                       │                 │
  │                │◄─────────────────┼──────────────────┤                │                       │                 │
  │  StatusBadge "saved"               │                  │                │                       │                 │
  │◄───────────────┤                  │                  │                │                       │                 │
```

## State machine detalhada (pseudocódigo)

```ts
// mcp/layout.tsx — root state machine
import { signal, computed, batch } from "@opentui/solid"
import { useTerminalDimensions } from "@opentui/solid"

type McpSection = "catalogs" | "servers" | "profiles" | "legacy"
type McpMode =
  | "browse" | "filter" | "detail" | "prompt"
  | "confirm-readonly" | "confirm-mutate" | "confirm-typed"
  | "help" | "loading" | "error"

export function McpLayout(props: { api: Api }) {
  const dim = useTerminalDimensions()
  const layout = computed(() => dim().width >= 80 ? "split" : "compact")

  const [mode, setMode]         = signal<McpMode>("browse")
  const [section, setSection]   = signal<McpSection>("catalogs")
  const [pane, setPane]         = signal<"list" | "detail">("list")
  const [selectedIdx, setIdx]   = signal(0)
  const [filterText, setFilter] = signal("")
  const [pendingArgs, setArgs]  = signal<string[]>([])
  const [lastError, setError]   = signal<string | null>(null)

  // Cross-pane bindings: r refresh, esc back, ? help
  const crossBindings = [
    { key: "r", action: () => refetchSection(section()) },
    { key: "?", action: () => setMode("help") },
    { key: "escape", action: () => back() },
    { key: "q",     action: () => props.api.route.pop() },
  ]

  // Per-section browse bindings
  function browseBindings(): readonly McpBinding[] {
    return [
      { key: "up",       action: () => setIdx(i => Math.max(0, i - 1)) },
      { key: "down",     action: () => setIdx(i => i + 1) },
      { key: "return",   action: () => openItem() },
      { key: "tab",      action: () => setPane(p => p === "list" ? "detail" : "list") },
      { key: "1",        action: () => setSection("catalogs") },
      { key: "2",        action: () => setSection("servers") },
      { key: "3",        action: () => setSection("profiles") },
      { key: "4",        action: () => setSection("legacy") },
      { key: "e",        action: () => setMode("prompt") },
      { key: "/",        action: () => setMode("filter") },
      ...crossBindings,
    ]
  }

  function back() {
    setMode(prev => {
      if (prev === "detail")        return "browse"
      if (prev.startsWith("confirm")) return "browse"
      if (prev === "filter")         return "browse"
      if (prev === "prompt")         return "browse"
      if (prev === "help")           return "browse"
      if (prev === "error")          return "browse"
      if (prev === "browse")         return props.api.route.pop()
      return prev
    })
  }

  // ...
  return (
    <Frame title={`MCP Docker › ${sectionTitle(section())}`}>
      {mode() === "help" ? <McpHelp /> : null}
      <Switch>
        <Match when={mode() === "browse" || mode() === "filter"}>
          {layout() === "split" ? <McpSplitBrowse /> : <McpCompactBrowse />}
        </Match>
        <Match when={mode() === "detail"}><McpDetail /></Match>
        <Match when={mode().startsWith("confirm-")}><McpConfirm mode={mode()} args={pendingArgs()} /></Match>
        <Match when={mode() === "prompt"}><McpPrompt command={currentCommand()} onComplete={onPromptDone} /></Match>
        <Match when={mode() === "loading"}><Loading label={loadingLabel()} /></Match>
        <Match when={mode() === "error"}><ErrorView error={lastError()} onRetry={() => refetchSection(section())} /></Match>
      </Switch>
    </Frame>
  )
}
```

## Tipos centrais

```ts
// mcp/types.ts
export type McpSection = "catalogs" | "servers" | "profiles" | "legacy"
export type McpMode =
  | "browse" | "filter" | "detail" | "prompt"
  | "confirm-readonly" | "confirm-mutate" | "confirm-typed"
  | "help" | "loading" | "error"

export type McpConfirmKind = "readonly" | "mutate" | "typed"

export interface McpBindingAction {
  key: string
  description: string
  action: () => void
  availableIn: readonly McpMode[]
}

export type McpBinding = {
  readonly [K in keyof McpBindingAction as McpBindingAction[K] extends never ? never : K]: McpBindingAction[K]
}

// Argumentos por comando — usado por McpPrompt para empilhar prompts
export interface ArgSpec {
  name: string                  // "reference" | "digest" | "projectPath" | "containerID" | "tail" | "project" | "manifest"
  placeholder: string
  defaultValue?: string         // sugestão (ex: cwd se Positronic project)
  validate?: (v: string) => true | string  // true ou mensagem de erro
}

export interface CommandSpec {
  id: string                    // "catalog.show"
  capability: string            // "experimental.positronic.mcp.catalog.show"
  section: McpSection
  label: string                 // "show <ref>"
  mutative: boolean
  confirmKind: McpConfirmKind
  args: readonly ArgSpec[]
  endpoint: { method: "GET" | "POST"; path: (args: string[]) => string; body?: (args: string[]) => Record<string, unknown> }
  diffPreview?: (args: string[]) => readonly string[]  // linhas de diff para McpConfirm
}

// ARGS_SPEC table — completa, 18 comandos
export const COMMANDS: readonly CommandSpec[] = [
  // Catalogs
  { id: "catalog.list", capability: "experimental.positronic.mcp.catalog.list", section: "catalogs", label: "list",
    mutative: false, confirmKind: "readonly", args: [], endpoint: { method: "GET", path: () => "/experimental/positronic/mcp/catalogs" } },
  { id: "catalog.show", capability: "experimental.positronic.mcp.catalog.show", section: "catalogs", label: "show <ref>",
    mutative: false, confirmKind: "readonly", args: [{ name: "reference", placeholder: "ghcr.io/.../catalog:v1", validate: nonEmpty }], endpoint: { method: "POST", path: a => `/experimental/positronic/mcp/catalogs/${encodeURIComponent(a[0])}/show` } },
  { id: "catalog.servers", capability: "experimental.positronic.mcp.catalog.servers", section: "servers", label: "servers <ref>",
    mutative: false, confirmKind: "readonly", args: [{ name: "reference", placeholder: "ghcr.io/.../catalog:v1", validate: nonEmpty }], endpoint: { method: "POST", path: a => `/experimental/positronic/mcp/catalogs/${encodeURIComponent(a[0])}/servers` } },
  { id: "catalog.verify", capability: "experimental.positronic.mcp.catalog.verify", section: "catalogs", label: "verify <ref> <sha256:...>",
    mutative: false, confirmKind: "readonly", args: [
      { name: "reference", placeholder: "ghcr.io/.../catalog:v1", validate: nonEmpty },
      { name: "digest", placeholder: "sha256:abc...", validate: v => v.startsWith("sha256:") ? true : "must start with sha256:" }
    ], endpoint: { method: "POST", path: a => `/experimental/positronic/mcp/catalogs/${encodeURIComponent(a[0])}/verify`, body: a => ({ digest: a[1] }) } },
  { id: "server.inspect", capability: "experimental.positronic.mcp.server.inspect", section: "servers", label: "inspect <ref> <server>",
    mutative: false, confirmKind: "readonly", args: [
      { name: "reference", placeholder: "ghcr.io/.../catalog:v1", validate: nonEmpty },
      { name: "server", placeholder: "filesystem", validate: nonEmpty }
    ], endpoint: { method: "POST", path: a => `/experimental/positronic/mcp/catalogs/${encodeURIComponent(a[0])}/servers/${encodeURIComponent(a[1])}` } },

  // Profiles
  { id: "profile.list", capability: "experimental.positronic.mcp.profile.list", section: "profiles", label: "list",
    mutative: false, confirmKind: "readonly", args: [], endpoint: { method: "GET", path: () => "/experimental/positronic/mcp/profiles" } },
  { id: "profile.show", capability: "experimental.positronic.mcp.profile.show", section: "profiles", label: "show <id>",
    mutative: false, confirmKind: "readonly", args: [{ name: "profileID", placeholder: "percival-deep-research-a1b2c3d4e5f6", validate: nonEmpty }], endpoint: { method: "POST", path: a => `/experimental/positronic/mcp/profiles/${encodeURIComponent(a[0])}/show` } },
  { id: "profile.preview", capability: "experimental.positronic.mcp.profile.preview", section: "profiles", label: "preview <projectPath>",
    mutative: false, confirmKind: "readonly", args: [{ name: "projectPath", placeholder: "/path/to/project", defaultValue: () => process.cwd(), validate: isDir }], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/profiles/preview", body: a => ({ projectPath: a[0] }) } },
  { id: "profile.validate", capability: "experimental.positronic.mcp.profile.validate", section: "profiles", label: "validate <projectPath>",
    mutative: false, confirmKind: "readonly", args: [{ name: "projectPath", placeholder: "/path/to/project", defaultValue: () => process.cwd(), validate: isDir }], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/profiles/validate", body: a => ({ projectPath: a[0] }) } },
  { id: "profile.reconcile", capability: "experimental.positronic.mcp.profile.reconcile", section: "profiles", label: "reconcile <projectPath>",
    mutative: true, confirmKind: "typed", args: [{ name: "projectPath", placeholder: "/path/to/project", defaultValue: () => process.cwd(), validate: isDir }],
    endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/profiles/reconcile", body: a => ({ projectPath: a[0], confirm: true }) },
    diffPreview: a => [`Will create Docker profile for ${a[0]}`, `Servers: 1 (deep-research)`, `Tools: 5`]
  },

  // Legacy F2.1
  { id: "registry.search", capability: "experimental.positronic.mcp.searchCapabilities", section: "legacy", label: "registry [query]",
    mutative: false, confirmKind: "readonly", args: [{ name: "query", placeholder: "research", validate: () => true }], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/registry/search", body: a => ({ query: a[0] ?? "" }) } },
  { id: "activate", capability: "experimental.positronic.mcp.activate", section: "legacy", label: "activate <project> <manifest>",
    mutative: true, confirmKind: "mutate", args: [
      { name: "project", placeholder: "percival-deep-research", validate: nonEmpty },
      { name: "manifest", placeholder: "deep-research@sha256:...", validate: v => v.includes("@") ? true : "must include @sha256:" }
    ], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/activate", body: a => ({ project: a[0], manifest: a[1], confirm: true }) },
    diffPreview: a => [`Will add ${a[1]} to ${a[0]}/.positronic/mcp.json`]
  },
  { id: "deactivate", capability: "experimental.positronic.mcp.deactivate", section: "legacy", label: "deactivate <project> <manifest>",
    mutative: true, confirmKind: "mutate", args: [
      { name: "project", placeholder: "percival-deep-research", validate: nonEmpty },
      { name: "manifest", placeholder: "deep-research@sha256:...", validate: v => v.includes("@") ? true : "must include @sha256:" }
    ], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/deactivate", body: a => ({ project: a[0], manifest: a[1], confirm: true }) },
    diffPreview: a => [`Will remove ${a[1]} from ${a[0]}/.positronic/mcp.json`]
  },
  { id: "docker.pull", capability: "experimental.positronic.docker.pull", section: "legacy", label: "pull <manifest>",
    mutative: true, confirmKind: "mutate", args: [{ name: "manifest", placeholder: "deep-research@sha256:...", validate: nonEmpty }], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/docker/pull", body: a => ({ manifest: a[0], confirm: true }) },
    diffPreview: a => [`Will pull image for ${a[0]}`]
  },
  { id: "docker.up", capability: "experimental.positronic.docker.up", section: "legacy", label: "up <manifest>",
    mutative: true, confirmKind: "mutate", args: [{ name: "manifest", placeholder: "deep-research@sha256:...", validate: nonEmpty }], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/docker/up", body: a => ({ manifest: a[0], confirm: true }) },
    diffPreview: a => [`Will run container for ${a[0]}`, `Network: bridge`, `Mounts: /vault, /data (if configured)`]
  },
  { id: "docker.down", capability: "experimental.positronic.docker.down", section: "legacy", label: "down <containerID>",
    mutative: true, confirmKind: "typed", args: [{ name: "containerID", placeholder: "positronic-mcp-deep-research-a1b2c3", validate: nonEmpty }], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/docker/down", body: a => ({ containerID: a[0], confirm: true }) },
    diffPreview: a => [`Will rm -f container ${a[0]}`, `Status: running`]
  },
  { id: "docker.logs", capability: "experimental.positronic.docker.logs", section: "legacy", label: "logs <containerID> [--tail N]",
    mutative: false, confirmKind: "readonly", args: [
      { name: "containerID", placeholder: "positronic-mcp-deep-research-a1b2c3", validate: nonEmpty },
      { name: "tail", placeholder: "200", validate: v => /^\d+$/.test(v) ? true : "must be integer" }
    ], endpoint: { method: "POST", path: () => "/experimental/positronic/mcp/docker/logs", body: a => ({ containerID: a[0], tail: Number(a[1]) }) }
  },
  { id: "docker.containers", capability: "experimental.positronic.docker.list", section: "legacy", label: "containers",
    mutative: false, confirmKind: "readonly", args: [], endpoint: { method: "GET", path: () => "/experimental/positronic/mcp/docker/containers" } },
] as const
```

## DoD por fase (granular)

### Fase A — Esqueleto ✅

- [ ] 14 arquivos vazios em `packages/tui/src/feature-plugins/positronic/mcp/` criados (placeholders retornam `null`).
- [ ] `routes.tsx` importa `McpLayout` de `./mcp/layout` e mantém `McpView` como alias de compatibilidade.
- [ ] `bun run check` passa.
- [ ] `/mcp` ainda abre (mostra placeholder "🚧 MCP plugin em construção") sem regressão na CLI.
- [ ] Wireframe snapshot do placeholder commitado em `test/feature-plugins/positronic/mcp-wireframes.test.tsx`.

### Fase B — Slashes paleta global ✅

- [ ] 4 entradas adicionadas em `routes.tsx:commands` com `slashName`, `category: "Positronic"`, `title`.
- [ ] `openMcpSection(api, section, params)` helper exportado de `mcp/layout.tsx`.
- [ ] `keybinds.gather("positronic.mcp-slashes", [...])` registra os 4 atalhos em `tab agents` e `ctrl+p commands`.
- [ ] `mcp-bindings.test.ts`: tabela cobre as 4 chaves + dispatch correto.
- [ ] Wireframe snapshot do `/mcp` aberto a partir de `/mcp-profiles` mostra `Profiles` pré-selecionada.

### Fase C — Endpoints HTTP ✅

- [ ] 16 endpoints novos em `positronic.ts` (group + handlers) sob `/experimental/positronic/mcp/...`.
- [ ] `mcpMutation` wrapper único aplicado a todos os 6 endpoints mutativos.
- [ ] `auditMutation` chamado antes do dispatch (verificado em teste que lê `audit.jsonl`).
- [ ] `positronic-mcp.test.ts` cobre: `confirm: true` ausente → 400; `not-found` → 404; `invalid-manifest` → 400; `docker` → 500; audit log escrito em ordem `started` → `committed`.
- [ ] CLI `positronic mcp-docker ...` continua funcional (sem regressão).

### Fase D — Layout + Browse + Tabs + Loading + Filter + Help ✅

- [ ] `McpLayout` decide `split`/`compact` por `useTerminalDimensions` (igual `skills`).
- [ ] `McpTabs` renderiza `1/2/3/4` com indicador `▸` na seção ativa.
- [ ] `McpBrowse` lista itens com `SectionHeader` (▼) + items (`▸`).
- [ ] `McpFilter` é `<input>` reativo (igual `SkillFilter`); `esc` volta para `browse`.
- [ ] `McpHelp` overlay em `position="absolute"` com 3 grupos (`NAVIGATION`, `ACTIONS`, `VIEW`).
- [ ] `Loading` re-exporta `projects/loading`; `r` em `loading` faz retry.
- [ ] Wireframe snapshots: 4 sections × `{browse, filter, help}` em 80×24 e 120×40.

### Fase E — Detail + Confirm + Prompt ✅

- [ ] `McpDetail` mostra JSON do item selecionado OU `<KeyChip>e execute</KeyChip>` quando item é comando.
- [ ] `<McpPrompt>` empilha `DialogPrompt.show` por argumento (cancel = back to browse).
- [ ] `<McpConfirm>` cobre 3 tipos: `readonly` (JSON inline), `mutate` (Card warn + diff + `y/n`), `typed` (input rejects until phrase matches).
- [ ] `diffPreview` por comando (não vazio em todos os 6 mutativos).
- [ ] Após commit, `<StatusBadge kind="saved">` no rodapé + refetch da seção afetada.
- [ ] `mcp-confirm.test.tsx`: 6 mutações testadas + typed rejeita input parcial.
- [ ] `mcp-prompt.test.tsx`: 1, 2, 3 prompts sequenciais; cancel não chama HTTP.
- [ ] Smoke E2E: CLI `positronic mcp-docker profile reconcile /path` e TUI `/mcp → Profiles → reconcile /path` produzem mesmo `profileID` em `docker profile ls`.

### Fase F — Skill + AGENTS.md + commit + push ✅

- [ ] `share/templates/global-skills/mcp-docker-workflow/SKILL.md` ganha seção "Slash surface" + sub-seção "Rota `/mcp` dedicada".
- [ ] `positronic/AGENTS.md` linha 32 atualizada com F5.13.
- [ ] Conventional commits criados (escopo por pacote, ordem abaixo).
- [ ] Push conforme `AGENTS.md` §Receita canônica: submódulo primeiro → `fork-tracking-main`, depois superproject → `main` com bump do gitlink.
- [ ] Hook pre-push do superproject passa (`turbo typecheck` 12/12).

## Ordem de commits (escopo por pacote)

1. `feat(positronic-mcp-docker): expose 16 mutation/inspection commands via HTTP API`
   - Adiciona endpoints + handler wrapper `mcpMutation` em `opencode/packages/opencode/src/server/routes/...`.
   - Testes em `opencode/packages/opencode/test/server/positronic-mcp.test.ts`.
   - Push no submódulo `source/opencode` → `fork-tracking-main`.
2. `feat(positronic-tui): mcp plugin layout split (frame + browse + tabs + filter + help)`
   - Esqueleto + Fase A + Fase D.
   - Snapshots dos wireframes.
   - Push no submódulo `source/opencode` → `fork-tracking-main`.
3. `feat(positronic-tui): mcp confirm gate + prompt queue + audit indicator`
   - Fase E.
   - Push no submódulo `source/opencode` → `fork-tracking-main`.
4. `feat(positronic-tui): expose 4 mcp read-only slashes in global palette`
   - Fase B.
   - Push no submódulo `source/opencode` → `fork-tracking-main`.
5. `docs(positronic): mcp-docker-workflow skill — slash surface + /mcp route`
   - Atualiza skill + `AGENTS.md` (linha 32 → "Planejada: F5 + F5.13").
   - Commit no superproject → `main`.
6. `docs(positronic): plano MCP-TUI-SURFACE (F5.13)`
   - Este plano (arquivo único).
   - Commit no superproject → `main`.
7. Bump do gitlink: `git add source/opencode && git commit -m "chore(superproject): bump source/opencode gitlink after F5.13"`.

> A ordem é importante: cada commit do submódulo deve ser pushed **antes** do commit correspondente no superproject, para que o gitlink aponte para um SHA que existe no `fork-tracking-main`.

## Plano de rollback

Cada commit pode ser revertido individualmente sem efeito colateral:

| Commit | Rollback | Risco |
|---|---|---|
| #1 endpoints | `git revert` no submódulo → gitlink aponta para versão pré-endpoints | baixo (CLI não muda) |
| #2 esqueleto + Fase D | `git revert` remove feature-plugin `mcp/` | baixo (apenas UI) |
| #3 confirm + prompt | `git revert` remove Fase E | baixo |
| #4 slashes globais | `git revert` remove 4 entries de `routes.tsx` | baixo (paleta volta ao estado atual) |
| #5/#6 docs | `git revert` simples | zero (docs) |
| #7 gitlink bump | `git revert` mantém código, só reverte ponteiro | zero |

> Importante: o **commit #5 (skill)** referencia comandos que só existem após o commit #1 (endpoints). Se o leitor do `SKILL.md` rodar os comandos antes do push do #1, recebe 404. Mitigação: a skill é versionada com o plano e só é ativada após todos os pushes.

## Métricas de sucesso

| Métrica | Target | Como medir |
|---|---|---|
| Slashes globais adicionados | exatamente 4 | `grep "slashName.*mcp-" routes.tsx \| wc -l` |
| Comandos da rota `/mcp` | exatamente 18 | `grep -c '"id":' mcp/types.ts` |
| Endpoints HTTP novos | 16 (além do `mcpStatus` existente) | `grep -c "Path.*experimental.positronic.mcp" positronic.ts` |
| Wireframes snapshot | ≥ 24 (8 estados × 3 layouts) | `ls test/feature-plugins/positronic/__snapshots__/mcp-* \| wc -l` |
| Cobertura de testes | ≥ 80% em `mcp/` | `bun test --coverage` |
| Latência de transição entre modes | < 16ms (1 frame) | `performance.now()` em teste de smoke |
| Audit log entries por mutação | exatamente 2 (`started` + `committed`/`failed`) | `tail -f $POSITRONIC_HOME/logs/audit.jsonl` durante teste E2E |
