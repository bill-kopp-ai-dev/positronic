# POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN

> **Status:** draft (v1.0) — 2026-09-21
> **Owner:** `@positronic/projects` + `@opencode-ai/tui`
> **Acompanha:** [projects-TUI.md](./projects-TUI.md) (pesquisa),
> [projects-TUI-layout.md](./projects-TUI-layout.md) (wireframes),
> [projects-TUI-preview.txt](./projects-TUI-preview.txt) (ASCII
> consolidado)
> **Stack:** `@opentui/solid` + Bun + Effect + Drizzle
> **Submódulo:** [`source/opencode/`](../../../source/opencode) é um
> submódulo git trackeado por `origin/fork-tracking-main`

Plano formal de implementação da TUI de gestão de projetos
positronic, com **11 épicos**, **28 stories** e **definição de
pronto (DoD)** por story. As decisões de produto estão em
[§11 do projects-TUI.md](./projects-TUI.md#11-decisões-para-a-v1-alinhadas-em-2026-09-21);
este documento foca em **como** executar.

---

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Substituir `ProjectsView` em [routes.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx) (atualmente linear) por uma TUI split-pane com file tree do `projectRoot`, edição de arquivos via `$EDITOR`, e keybinds no estilo LazyVim/lazygit. |
| **Entry point da TUI** | **`/projects-navigator`** (decisão 2026-09-21; era `/projects`). O `slashName` da rota muda em [routes.tsx:336](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L336) de `projects` para `projects-navigator`. |
| **Aliases preservados** | `/projects` continua existindo mas como **alias deprecado de `/project-open <name>`** (delega para o agente, NÃO abre TUI). `/projects-list` permanece **canônico para listar via agente** (renderiza markdown table, NÃO abre TUI). `/projects-navigator` deixa de ser alias de `/projects-list` e vira **canônico para abrir a TUI**. |
| **Escopo v1** | browse + open + close + create (via slash) + file tree do `projectRoot` + edit `$EDITOR` (arquivos estruturados + arquivos arbitrários do tree) + footer contextual + confirmação inline `[Y/n]` |
| **Fora do v1** | create inline, fuzzy filter, marcar com `space`, command palette `:`, auto-refresh polling, cards, multi-painel, drag&drop, edit inline (`<textarea>`) |
| **Capabilities HTTP** | 1 nova (tree) + 5 reusadas |
| **Capabilities CLI** | 0 nova; reusa `positronic project instructions edit <name>` e `positronic project policy edit <name>` (ver [§13 do projects-TUI.md](./projects-TUI.md#13-acessar-e-editar-arquivos-de-configuração)) |
| **Pacotes tocados** | `packages/tui`, `packages/opencode` (handler + group), `packages/positronic-projects` (registry.tree) |
| **Riscos principais** | (1) `$EDITOR` não definido, (2) `policy.sensitivePaths` regex injection, (3) tree em projeto com milhares de arquivos, (4) gitignore server-side ≠ client-side (drift) |
| **Linhas de código estimadas** | ~900 (TUI) + ~250 (registry.tree) + ~150 (handler + group) + ~400 (tests) |

---

## §1. Pré-requisitos

Verificar antes de começar a implementar:

- [ ] Bun >= 1.2 instalado (`bun --version`)
- [ ] Submódulo `source/opencode/` em dia: `git submodule update --init --recursive`
- [ ] Working tree limpo: `git status --short` vazio no submódulo
- [ ] `bun turbo typecheck --filter='./packages/*'` verde (ignorar
      erros preexistentes em `@opencode-ai/console-support/console-core`,
      ver [§13](#13-definição-de-pronto-global))
- [ ] `bun turbo test --filter='@positronic/projects'` verde (84/84)
- [ ] `bun turbo test --filter='@opencode-ai/tui'` com 0 quebras novas
      (alguns falham preexistentes; ver §13)
- [ ] Branch `main` sincronizada com `origin/fork-tracking-main` (push
      alvo do submódulo)
- [ ] Cópia local de `vim`/`nvim`/`nano` para testar `EDITOR` (vide
      §9.4)
- [ ] Leitura completa de [projects-TUI.md](./projects-TUI.md) e
      [projects-TUI-layout.md](./projects-TUI-layout.md) (decisões de
      v1 e wireframes por estado)

---

## §2. Arquitetura proposta

### §2.1 Estrutura de arquivos (após implementação)

```
source/opencode/packages/
├── positronic-projects/
│   ├── src/
│   │   ├── registry.ts          [edit]  + interface `tree(name, opts)`
│   │   └── tree.ts              [new]   glob + gitignore walker
│   ├── test/
│   │   └── tree.test.ts         [new]   policy.sensitivePaths + gitignore
│   └── README.md                [edit]
├── opencode/
│   └── src/
│       └── server/routes/instance/httpapi/
│           ├── groups/positronic.ts         [edit]  + endpoint tree
│           └── handlers/positronic.ts       [edit]  + handler treeProject
└── tui/
    └── src/feature-plugins/positronic/
        ├── routes.tsx                       [edit]  delega para ProjectsLayout
        └── projects/                        [new]
            ├── layout.tsx                   novo   Frame + breadcrumb + slots
            ├── browse.tsx                   novo   lista de projetos (§1 do layout)
            ├── filter.tsx                   novo   input de filtro (§2 do layout)
            ├── confirm.tsx                  novo   prompt Y/n (§3 do layout)
            ├── edit.tsx                     novo   spawn $EDITOR (§4 do layout)
            ├── tree.tsx                     novo   file tree do projectRoot (§1B do layout)
            ├── edit-file.tsx                novo   edit arbitrário (§4.1 do layout)
            ├── journal.tsx                  novo   reuso do JournalView existente
            ├── loading.tsx                  novo   estado loading/error
            ├── bindings.ts                  novo   useBindings namespaced
            ├── types.ts                     novo   tipos TS (Project, TreeNode, Mode)
            └── __tests__/                  [new]
                ├── browse.test.tsx
                ├── filter.test.tsx
                ├── confirm.test.tsx
                ├── edit.test.tsx
                ├── tree.test.tsx
                └── layout.test.tsx
```

### §2.2 Fluxo de dados

```text
┌──────────────────────────────────────────────────────────────────────┐
│ TUI (positronic/projects/*.tsx)                                      │
│                                                                      │
│   <ProjectsLayout>                                                   │
│     <Frame title="Positronic Projects" route={api.route.current}>   │
│       ┌────────────────────────────┬─────────────────────────────┐   │
│       │  LEFT PANEL                │  RIGHT PANEL                │   │
│       │  ─────────────             │  ─────────────              │   │
│       │  mode() === "browse"       │  mode() === "browse"        │   │
│       │   → <ProjectsBrowse>       │   → <ProjectDetail>         │   │
│       │     (lista de projetos)    │     (metadados + tabs)      │   │
│       │                            │                             │   │
│       │  mode() === "tree"         │  mode() === "tree"          │   │
│       │   → <ProjectTree>          │   → <ProjectDetail>         │   │
│       │     (file tree do root)    │     (mesmo)                 │   │
│       │                            │                             │   │
│       │  mode() === "filter"       │  mode() === "filter"        │   │
│       │   → <FilterInput>          │   → <ProjectDetail>         │   │
│       │     (input + matches)      │     (filtered matches)      │   │
│       │                            │                             │   │
│       │  mode() === "confirm-close"│  mode() === "confirm-close" │   │
│       │   → <Browse disabled>      │   → <ConfirmClose [Y/n]>    │   │
│       │                            │                             │   │
│       │  mode() === "edit"         │  mode() === "edit"          │   │
│       │   → <Tree/Browse disabled> │   → <EditStatus>            │   │
│       │     (waiting for $EDITOR)  │     (waiting for $EDITOR)   │   │
│       └────────────────────────────┴─────────────────────────────┘   │
│       <Footer mode={mode()}>                                         │
│     </Frame>                                                         │
└──────────────────────────────────────────────────────────────────────┘
                              │
                              │ createResource() via api.request()
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│ HTTP server (opencode/src/server/routes/instance/httpapi/handlers/)  │
│                                                                      │
│   GET  /experimental/positronic/projects                  [reuse]    │
│   GET  /experimental/positronic/projects/:keyOrName      [reuse]    │
│   POST /experimental/positronic/projects/:keyOrName/open [reuse]    │
│   DEL  /experimental/positronic/projects/:keyOrName/open [reuse]    │
│   GET  /experimental/positronic/journal/:keyOrName       [reuse]    │
│   GET  /experimental/positronic/projects/:keyOrName/tree [NEW]      │
│      └→ Projects.Service.tree(name, { depth, includeHidden })        │
│         └→ @positronic/projects/registry.ts → tree.ts               │
└──────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│ @positronic/projects (registry + tree)                               │
│                                                                      │
│   tree(name, { depth, includeHidden, sensitivePaths }):             │
│     1. resolve projectRoot via info(name)                            │
│     2. parse .gitignore (se existir) → set de globs                  │
│     3. walk(projectRoot, depth, {                                   │
│          ignore: ["node_modules/**", ".git/**", "dist/**",           │
│                   ".cache/**", ...gitignore_set],                   │
│          sensitive: ["**/.env", "**/.env.*", "**/secrets/**",        │
│                      "**/id_rsa", "**/id_ed25519", "**/.ssh/**",     │
│                      "**/credentials.json"],                        │
│          includeHidden,                                              │
│        })                                                            │
│     4. return { projectRoot, depth, nodes: TreeNode[] }              │
└──────────────────────────────────────────────────────────────────────┘
```

### §2.3 Tipos compartilhados

Novo arquivo
[`packages/tui/src/feature-plugins/positronic/projects/types.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/types.ts):

```ts
/** Resposta de GET /experimental/positronic/projects */
export type ProjectsResponse = {
  items: ProjectListItem[]
}

/** Resposta de GET /experimental/positronic/projects/:keyOrName */
export type ProjectSummary = {
  name: string
  displayName: string
  projectKey: string
  projectRoot: string
  createdAt: number
  trust: "full" | "minimal" | "default"
  open: boolean
  git: boolean
  description?: string
}

/** Item da lista de projetos (summary opcional, issue opcional) */
export type ProjectListItem = {
  projectRoot: string
  summary?: ProjectSummary
  issue?: string
}

/** Resposta de GET /experimental/positronic/projects/:keyOrName/tree */
export type TreeResponse = {
  projectRoot: string
  depth: number
  nodes: TreeNode[]
}

/** Nó do tree retornado pelo servidor */
export type TreeNode = {
  /** Relpath a partir de projectRoot (ex.: "src/cli/opencode.ts") */
  path: string
  /** "dir" ou "file" */
  type: "dir" | "file"
  /** Bytes; 0 para dir */
  size: number
  /** mtime em ms desde epoch */
  mtime: number
  /** mtime > fetchedAt indica "modificado" no render */
  modified: boolean
  /** Match contra policy.sensitivePaths server-side */
  sensitive: boolean
}

/** Modos do ProjectsLayout */
export type Mode =
  | "browse"
  | "filter"
  | "tree"
  | "confirm-close"
  | "edit-structured"
  | "edit-arbitrary"
  | "journal"
  | "loading"
  | "error"
```

Os tipos `ProjectsResponse`/`ProjectSummary`/`JournalResponse` que já
existem em `routes.tsx:8-22` serão **movidos** para esse arquivo e
importados de lá (single source of truth). O handler
[positronic.ts:43-63](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L43-L63)
continua sendo a fonte de verdade no servidor — o cliente só
importa o que já está exposto pela rota.

---

## §3. Épicos

| # | Épico | Stories | DoD global |
|---|---|---|---|
| 1 | Fundação (tipos, layout, bindings) | 4 | Tipos TS compartilhados + `<ProjectsLayout>` + `<Frame>` reusado |
| 2 | Lista de projetos + filtro | 2 | `ProjectsBrowse`/`ProjectsFilter` com `<select>`/`<input>`, footer contextual |
| 3 | Ações: open / close (com confirmação) | 2 | Open via `POST /.../open`, Close com prompt `[Y/n]` inline |
| 4 | Painel direito: metadados + journal | 3 | Tabs `PROJECT.md`/`policy.json`/`journal` reusando JournalView |
| 5 | File tree do `projectRoot` (§1B) | 3 | Tree novo, expand/colapsa, filtros `H`/`I`, refetch `R` |
| 6 | Endpoint HTTP `tree` (servidor) | 4 | Schema + handler + group + tests |
| 7 | Edit `$EDITOR` (estruturado §4 + arbitrário §4.1) | 4 | spawn `$EDITOR`, exit codes, tmpfile para estruturado, absPath para arbitrário |
| 8 | Trust gating (`policy.trust` × `policy.sensitivePaths`) | 2 | Tabela §4.1 implementada; `(sense)` no tree |
| 9 | Estados auxiliares (loading, error, help) | 2 | `<Loading>`/`<Error>` reutilizáveis |
| 10 | Testes E2E + smoke manual | 1 | Snapshot dos 8 wireframes + tmux smoke |
| 11 | Documentação + commit/push | 1 | README `tui/.../projects/README.md`, CHANGELOG, ADRs |

**Total**: 11 épicos, **28 stories**.

---

## §4. Épico 1 — Fundação

### Story 1.1: Criar `projects/types.ts` (extraído de `routes.tsx`)

**Arquivo:** [packages/tui/src/feature-plugins/positronic/projects/types.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/types.ts) (new)

**DoD:**

- [ ] Arquivo criado com os tipos da §2.3
- [ ] `routes.tsx:8-22` removido; substituído por `import type { ... } from "./projects/types"`
- [ ] `tsc --noEmit` em `packages/tui` limpo
- [ ] Nenhum teste quebra

**Riscos:** zero. Refactor mecânico.

### Story 1.2: Criar `projects/bindings.ts` (namespace `positronic.projects.view`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/bindings.ts` (new)

**DoD:**

- [ ] Exporta `useProjectsBindings(mode: Mode)` que adiciona bindings
      ao `<useBindings>` atual com base no mode
- [ ] Bindings por mode (replicar tabela do §1 do layout):

  | mode | bindings |
  |---|---|
  | `browse` | `↑/↓ move`, `enter open`, `/ filter`, `c close`, `n new`, `r refresh`, `q close-route`, `? help` |
  | `filter` | `esc clear`, `enter open`, `q exit-filter` |
  | `tree` | `↑/↓ move`, `enter open`, `l expand`, `h collapse`, `e edit`, `R refresh`, `H toggle-hidden`, `I toggle-ignored`, `f filter`, `esc back-to-browse` |
  | `confirm-close` | `y confirm`, `n cancel`, `esc cancel` |
  | `edit-*` | `ctrl+c cancel` (apenas; resto desativado) |

- [ ] Unit test em `bindings.test.ts` verifica que cada mode retorna
      os bindings certos

**Riscos:** colisão com bindings do `Frame` global (`q close`).
Mitigação: o `Frame` atual (`routes.tsx:81-110`) já registra
`positronic.close`. Precisamos garantir que o novo `useProjectsBindings`
usa o mesmo `name` para `q close` no mode `browse` — isso permite que o
`Frame` continue funcionando.

### Story 1.3: Criar `projects/layout.tsx` (`<ProjectsLayout>` + `<Frame>` interno)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/layout.tsx` (new)

**DoD:**

- [ ] `<ProjectsLayout api={api}>` retorna o split-pane (ver §1 do
      layout) baseado em `mode()` signal
- [ ] Reusa o `<Frame>` existente importado de `../routes.tsx`
      (extrair para `projects/frame.tsx` na Story 1.4)
- [ ] Estado default ao montar: `mode = "browse"`, `selectedIndex = 0`
- [ ] `loading` e `error` aparecem automaticamente quando a
      `createResource` está em flight ou falhou
- [ ] `data-testid` em cada slot (left-panel, right-panel, footer,
      breadcrumb) para testes

### Story 1.4: Extrair `<Frame>` para `projects/frame.tsx`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/frame.tsx` (new)

**DoD:**

- [ ] `<Frame>` movido de `routes.tsx:81-110` para o novo arquivo
- [ ] `routes.tsx` importa `Frame` de `./projects/frame`
- [ ] Visual idêntico (snapshot test)
- [ ] Nenhum comportamento quebrou em outros views (`JournalView`,
      `GoalView`, etc.)

### Story 1.5: Mudar `slashName` da rota `projects` para `projects-navigator`

**Arquivo:**
[`packages/tui/src/feature-plugins/positronic/routes.tsx:331-345`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L331-L345) (edit)

**Decisão (2026-09-21)**: a TUI passa a ser ativada por
`/projects-navigator`, não mais por `/projects`. Razão: nome mais
intuitivo e elimina ambiguidade entre "abrir a TUI" e "abrir um
projeto via agente".

**DoD:**

- [ ] Rota interna continua chamada `projects` (mantém
      `api.route.navigate("projects", ...)` em todos os pontos do
      código)
- [ ] `slashName` no keymap command
      ([routes.tsx:336](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L336))
      muda de `"projects"` para `"projects-navigator"`
- [ ] `title` do command muda de `"Open projects"` para
      `"Open Projects Navigator"` (mais bonito no autocomplete)
- [ ] Template `command/template/positronic/projects-navigator.txt`
      redireciona: instrui o agente a chamar o slash command que
      abre a TUI (não mais a listar via `project.list`):

  ```text
  /projects-navigator $ARGUMENTS

  Opens the Positronic Projects TUI — a split-pane terminal UI for
  browsing, opening, closing, and editing project files via $EDITOR.
  This is the canonical entry point for project management.

  The operator invoked `/projects-navigator`. The TUI is a Solid +
  OpenTUI component registered at the route `projects` with the
  slashName `projects-navigator`. To open it from this command, the
  agent should NOT call the HTTP API directly; instead, reply with
  a one-line confirmation and suggest the operator press the
  `Positronic: Open Projects Navigator` palette command (keybind
  defaults are configured in `~/.config/opencode/keybinds.json`),
  or run `/projects-navigator` again with no arguments to dismiss.

  Note: this command does not take flags. `$ARGUMENTS` must be empty;
  if non-empty, surface as error.
  ```

- [ ] Template `command/template/positronic/projects.txt` **permanece
      inalterado** — é alias deprecated de `/project-open <name>`
      (decisão anterior, ver §11 do projects-TUI.md).
- [ ] Template `command/template/positronic/projects-list.txt`
      **permanece inalterado** — canônico para listar via agente.
- [ ] `Positronic.PROJECTS_NAVIGATOR` constant
      ([command/index.ts:72](../../../source/opencode/packages/opencode/src/command/index.ts#L72))
      **permanece como `projects-navigator`** — usado pelo registro
      do command.
- [ ] Smoke test:
  - `:positronic.projects-navigator` no prompt → abre TUI
  - `:positronic.projects` no prompt → abre TUI? **NÃO** (deve
    mostrar erro do agente dizendo que `/projects` é alias de
    `/project-open`, não da TUI)
  - autocomplete mostra `Positronic: Open Projects Navigator`
- [ ] `TEST-GUIDE.md` atualizado com nova entry point

**Risco principal:** colisão entre `/projects` (alias deprecated
de `/project-open`) e `/projects-navigator` (entrada da TUI).
Mitigação: o autocomplete resolve por `name` exato; como
`projects` ≠ `projects-navigator` (registrados separadamente em
[command/index.ts:194-241](../../../source/opencode/packages/opencode/src/command/index.ts#L194-L241)),
não há colisão. `/projects` continua resolvendo para `open project
by name`, `/projects-navigator` para abrir a TUI.

---

## §5. Épico 2 — Lista de projetos + filtro

### Story 2.1: `<ProjectsBrowse>` (lista virtual com `<select>`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/browse.tsx` (new)

**DoD:**

- [ ] Renderiza `<scrollbox>` com `<For each={data().items}>`
- [ ] Cada item mostra `*` (open), `[full/minimal/default]` (trust),
      `displayName`, `projectRoot` truncado
- [ ] Item órfão (`!`) mostra `!` + `projectRoot` + `issue`
- [ ] `selectedIndex` controlável via `↑/↓` (delega para
      `useProjectsBindings("browse")`)
- [ ] `enter` em item selecionado:
  - se for open: vai para `mode = "tree"` (file tree do root)
  - se não: chama `POST /.../open` → refetch → vai para `mode = "tree"`
- [ ] `c` em item selecionado: vai para `mode = "confirm-close"`
- [ ] `n` em qualquer item: chama slash `/project-create` via
      `api.keymap.run("positronic.projects.create")` (placeholder;
      story 3.4 implementa)
- [ ] `r`: `data.refetch()`
- [ ] `?`: mostra hint (futuro v2; v1 apenas placeholder
      `<text>? help (TODO v2)</text>`)
- [ ] Snapshot test do layout renderizado (TTY 80x24)

### Story 2.2: `<ProjectsFilter>` (input + matches)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/filter.tsx` (new)

**DoD:**

- [ ] `<input>` autofocado ao entrar no mode `filter`
- [ ] Filtro case-insensitive contra `name`, `displayName`,
      `projectRoot`
- [ ] `createMemo(() => projects.filter(matches))` reativo
- [ ] `enter` em match: mesmo comportamento de `enter` em `browse`
- [ ] `esc`: limpa o filtro e volta para `browse`
- [ ] `q`: volta para `browse` sem limpar (preserva o input state)
- [ ] Lista mostra "no matches" em `textMuted` quando vazio
- [ ] Snapshot test do layout com filtro parcial

---

## §6. Épico 3 — Ações: open / close

### Story 3.1: `POST /.../open` e navegação para `tree`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/browse.tsx` (edit)

**DoD:**

- [ ] Botão `enter` chama
      `api.request("/experimental/positronic/projects/:keyOrName/open", { method: "POST" })`
- [ ] Sucesso: `data.refetch()` → `setMode("tree")` → `setSelected(name)`
- [ ] Erro: exibe `<Error>` no rodapé com mensagem `unable to open: ...`
- [ ] `mode = "loading"` durante o request
- [ ] Optimistic UI: marcar `*` no item **antes** da response (baseado
      no estado `open` retornado pela `info`)

### Story 3.2: Confirmação inline `[Y/n]` (`<ConfirmClose>`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/confirm.tsx` (new)

**DoD:**

- [ ] Mode `confirm-close` desabilita `<select>` da esquerda
      (`focusable={false}`)
- [ ] Painel direito vira prompt `Close <displayName>? [Y/n]` em
      `text` + `(open: yes, journal: N entries)` em `textMuted`
- [ ] `y`: chama `DELETE /.../open` → refetch → `setMode("browse")`
- [ ] `n`/`esc`: cancela, volta para `browse`
- [ ] Default action é `n` (não fechar); `enter` em `confirm-close`
      conta como `n`
- [ ] Snapshot test do prompt

### Story 3.3: Slash command `/project-create` via keymap

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/bindings.ts` (edit)

**DoD:**

- [ ] Registra comando `positronic.projects.create` (namespace
      `positronic.projects.view`, sem `slashName`)
- [ ] `n` no `browse` chama esse comando
- [ ] Comando delega para `positronic.projects.create.open` que abre
      `/projects` no slash command system (story do épico 11)
- [ ] Ou, alternativamente, navega para a rota `projects-create` (a
      ser criada — manter fora do v1; v1 delega para o slash system)

**Decisão pendente:** criar rota dedicada `projects-create` ou
delegar para slash system? **Decisão v1: delegar para slash system**
(consistente com decisão §11 do plano principal:
"create via slash command"). Story marcada como **baixa prioridade**;
pode ser diferida para v1.1.

### Story 3.4: Slash command `projects-clone` (atalho `N` maiúsculo)

**Fora do escopo do v1.** A tecla `N` (maiúscula) poderia abrir um
clone wizard no futuro; v1 não tem.

---

## §7. Épico 4 — Painel direito (metadados + journal)

### Story 4.1: `<ProjectDetail>` (metadados do projeto)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/layout.tsx` (edit) ou novo arquivo

**DoD:**

- [ ] Renderiza header com `displayName` + `projectRoot`
- [ ] Renderiza 5-6 linhas de metadados:
      `trust`, `description`, `opened: yes (since 2h ago)`,
      `journal: N entries, last Xm ago`, `mcp: ...`
- [ ] Layout em `<box flexDirection="column">` com `<text>` linhas
- [ ] Reuso de `JournalView` para a sub-tab `journal`

### Story 4.2: Sub-tabs `PROJECT.md` / `policy.json` / `journal`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/layout.tsx` (edit)

**DoD:**

- [ ] `<tab_select>` horizontal acima do conteúdo do painel direito
- [ ] Default: `PROJECT.md` ativa
- [ ] Conteúdo `PROJECT.md`: `<markdown>` (parser nativo da
      OpenTUI); `e` chama `<EditStructured target="instructions">`
- [ ] Conteúdo `policy.json`: `<code>` com highlighting JSON; `e`
      chama `<EditStructured target="policy">`
- [ ] Conteúdo `journal`: reuso de `JournalView` (read-only na v1)
- [ ] Tabs persistem entre mudanças de mode (mas são perdidas em
      `esc back to browse` para simplificar)
- [ ] Snapshot test de cada tab

### Story 4.3: Ações compostas no painel direito

**Fora do v1.** Ações como "edit MCPs", "append journal" ficam
fora; v1 mantém apenas `e` (edit do arquivo atual).

---

## §8. Épico 5 — File tree do `projectRoot`

### Story 5.1: `<ProjectTree>` (componente base)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/tree.tsx` (new)

**DoD:**

- [ ] Recebe `nodes: TreeNode[]` (do `createResource`) e renderiza
      cada nível
- [ ] Estado de expansão: `createSignal<Map<path, boolean>>`
- [ ] Indicadores visuais:
  - `+ ` (pasta fechada) / `- ` (pasta aberta)
  - `* ` (modified, mtime > fetchedAt)
  - `(sense)` (sensitive: true)
  - `(hidden)` se includeHidden=false e path começa com `.`
- [ ] `↑/↓`: move cursor
- [ ] `enter` em arquivo: foco vai para painel direito (futuro v1.1)
- [ ] `enter` em dir: toggle expansão
- [ ] `l` em dir: expand; `l` em arquivo: foco direito
- [ ] `h` em dir: colapsa; `h` no root: volta para `browse`
- [ ] Snapshot test do tree renderizado em fixtures

### Story 5.2: Filtros `H` (hidden) e `I` (ignored)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/tree.tsx` (edit)

**DoD:**

- [ ] `createSignal<{ hidden: false, ignored: false }>` local
- [ ] `H` toggle hidden (`.env`, `.git/`, etc.)
- [ ] `I` toggle ignored (server-side, refetch com `includeIgnored=true`)
- [ ] Footer muda: `H show hidden` ↔ `H hide hidden`
- [ ] Refetch silencioso em `I` toggle

### Story 5.3: Refresh `R` e breadcrumb

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/tree.tsx` (edit) +
`layout.tsx` (edit)

**DoD:**

- [ ] `R` chama `data.refetch()` no tree resource
- [ ] Breadcrumb `◀ projects / <displayName>` no header (acima das
      top tabs); `◀` clicável (mouse) e ativado por `h` no root
- [ ] Footer do tree: `↑/↓ move | enter open | l expand | h collapse |
      e edit | R refresh | H show hidden | I show ignored | esc back`
- [ ] `esc` no tree (cursor no root): volta para `browse` mas
      preserva o state de expansão interno
- [ ] Snapshot test do breadcrumb + footer

---

## §9. Épico 6 — Endpoint HTTP `tree`

### Story 6.1: Adicionar `TreeNodeSchema` + `TreeResponseSchema` ao group

**Arquivo:**
[`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) (edit)

**DoD:**

- [ ] Novo `Schema.Struct` para `TreeNode`:

  ```ts
  const TreeNodeSchema = Schema.Struct({
    path: Schema.String,
    type: Schema.Literals(["dir", "file"]),
    size: Schema.Number,
    mtime: Schema.Number,
    modified: Schema.Boolean,
    sensitive: Schema.Boolean,
  }).annotate({ identifier: "PositronicTreeNode" })

  const TreeResponseSchema = Schema.Struct({
    projectRoot: Schema.String,
    depth: Schema.Number,
    nodes: Schema.Array(TreeNodeSchema),
  }).annotate({ identifier: "PositronicTreeResponse" })
  ```

- [ ] Novo `Schema.Struct` para params:
  `TreeQuery = { depth: Schema.Number, includeHidden: Schema.Boolean, includeIgnored: Schema.Boolean }`
- [ ] Schemas exportados

### Story 6.2: Adicionar endpoint `treeProject` ao `PositronicApi`

**Arquivo:** mesmo arquivo (edit)

**DoD:**

- [ ] Novo `HttpApiEndpoint.get("treeProject", PositronicPaths.project + "/tree", { params, query, success, error })`
- [ ] OpenApi annotations:
  - `identifier: experimental.positronic.project.tree`
  - `summary: List project tree`
  - `description: Recursively list files and dirs under the projectRoot up to a depth, applying gitignore and policy.sensitivePaths.`
- [ ] Path literal:
  ```ts
  PositronicPaths.projectTree = `${PositronicPaths.project}/tree`
  ```

### Story 6.3: Implementar `tree` no registry

**Arquivo:**
[`packages/positronic-projects/src/registry.ts`](../../../source/opencode/packages/positronic-projects/src/registry.ts) (edit) +
novo [`tree.ts`](../../../source/opencode/packages/positronic-projects/src/tree.ts) (new)

**DoD para `registry.ts`:**

- [ ] Adiciona à `Interface`:
  ```ts
  readonly tree: (
    projectKeyOrName: string,
    opts?: { depth?: number; includeHidden?: boolean; includeIgnored?: boolean }
  ) => Effect.Effect<TreeResponse, RegistryErrorOrFs, Requirements>
  ```
- [ ] Implementação chama `Capsule.resolve(info)` para obter
      `projectRoot` e `policy`, depois delega para `tree.walk(...)`

**DoD para `tree.ts`:**

- [ ] Exporta `walk(projectRoot, policy, opts): Effect.Effect<TreeResponse>`
- [ ] Lê `.gitignore` (se existir) e mescla com set de ignore default
- [ ] Ignora sempre: `node_modules/**`, `.git/**`, `dist/**`, `.cache/**`
- [ ] `includeHidden=false` (default) pula dotfiles, exceto `.positronic/`
      (decisão explícita)
- [ ] `depth` recursivo (BFS); default 4
- [ ] `sensitive` calculado contra `policy.sensitivePaths` (com
      fallback para defaults da §8.1 abaixo)
- [ ] `modified` calculado contra `fetchedAt` (parâmetro, default
      `Date.now()`)
- [ ] Erro de I/O em um arquivo/dir não derruba a tree inteira;
      reporta `issue` por nó (futuro v1.1; v1 aborta o request)

**Performance:**

- [ ] Para projeto com 10k+ arquivos: usar `readdir` + `lstat` paralelos
      via `Effect.forEach(..., { concurrency: 16 })`
- [ ] Não carregar conteúdo dos arquivos (só metadata)

### Story 6.4: Implementar handler `treeProject`

**Arquivo:**
[`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts) (edit)

**DoD:**

- [ ] `treeProject` handler:
  ```ts
  const treeProject = Effect.fn("PositronicHttpApi.treeProject")(function* (ctx: {
    params: { keyOrName: string }
    query: { depth?: number; includeHidden?: boolean; includeIgnored?: boolean }
  }) {
    yield* projects.restore()
    const opts = {
      depth: ctx.query.depth ?? 4,
      includeHidden: ctx.query.includeHidden ?? false,
      includeIgnored: ctx.query.includeIgnored ?? false,
    }
    return yield* projects.tree(ctx.params.keyOrName, opts).pipe(Effect.mapError(asInternal))
  })
  ```
- [ ] Registrado em `handlers.handle("treeProject", ...)`
- [ ] Test em
  [`packages/positronic-projects/test/tree.test.ts`](../../../source/opencode/packages/positronic-projects/test/tree.test.ts) (new)
  com 3 fixtures:
  1. Projeto pequeno (5 arquivos) → match exato
  2. Projeto com `.gitignore` → ignora `node_modules/` etc.
  3. Projeto com `policy.sensitivePaths` → marca `.env` como sensitive

---

## §10. Épico 7 — Edit `$EDITOR`

### Story 7.1: Wrapper Bun `spawnEditor(args, { stdio: "inherit" })`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit.tsx` (new)

**DoD:**

- [ ] Função `spawnEditor(absPath: string): Promise<{ exitCode: number }>`
- [ ] Resolve `$EDITOR` via `process.env.EDITOR ?? process.env.VISUAL`
- [ ] Se ambos undefined: throw `Error("$EDITOR not set")`
- [ ] `Bun.spawn([editor, absPath], { stdio: "inherit" })`
- [ ] Await `proc.exited` → resolve com `{ exitCode }`
- [ ] Timeout 0 (sem timeout; usuário controla)
- [ ] Ctrl+C no terminal TUI mata o `$EDITOR` filho via signal
      propagation (Bun default)
- [ ] Unit test com mock (Bun.spawn substituído por stub):
  - exit 0 → resolve `{ exitCode: 0 }`
  - exit 1 → resolve `{ exitCode: 1 }`
  - `$EDITOR` undefined → reject com mensagem clara

### Story 7.2: `<EditStructured>` (edit de `PROJECT.md` ou `policy.json`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit.tsx` (edit)

**DoD:**

- [ ] Mode `edit-structured`:
  - Backup: copia conteúdo atual para
    `$POSITRONIC_HOME/tmp/projects-edit-XXXX.md` ou `.json`
  - Spawn `$EDITOR` no tmpfile
  - exit 0:
    - valida JSON (se policy)
    - chama `positronic project instructions edit <name> --source <tmpfile>`
      OU `positronic project policy edit <name> --source <tmpfile>`
      via `Bun.spawn([...])` (CLI é sibling package)
    - success: refetch → `setMode("browse")`
    - error: `<Error>` no rodapé, tmpfile preservado
  - exit ≠ 0: erro `editor exited <code>`, tmpfile preservado
- [ ] Rodapé mostra: `(waiting for $EDITOR exit on <tmpfile>;
      ctrl+c cancela)`
- [ ] Snapshot test com mock spawner

### Story 7.3: `<EditArbitrary>` (edit de arquivo do tree)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit-file.tsx` (new)

**DoD:**

- [ ] Recebe `relpath: string` (do tree) e `projectRoot: string`
- [ ] Resolve `absPath = projectRoot + "/" + relpath`
- [ ] Aplica trust gate (ver §11.1 abaixo):
  - `full`: spawn direto
  - `default`: spawn direto se não sensitive; `y confirm` se sensitive
  - `minimal`: `y confirm` se não sensitive; `n` (bloqueado) se sensitive
- [ ] Spawn `$EDITOR <absPath>` (sem tmpfile intermediário)
- [ ] exit 0: refetch tree (`R` implícito) → `setMode("tree")`
- [ ] exit ≠ 0: erro `editor exited <code>`, nenhuma alteração
- [ ] Wireframe: §4.1 do layout

### Story 7.4: Modo `confirm-edit` (prompt `y confirm` para trust gated)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/confirm.tsx` (edit)

**DoD:**

- [ ] Mode `confirm-edit` desabilita o tree (cursor fica preso)
- [ ] Painel direito: `Edit <relpath>? <(sense)> [Y/n]`
- [ ] `y`: executa `<EditArbitrary>`; `n`: volta para `tree`

---

## §11. Épico 8 — Trust gating

### Story 8.1: `policy.sensitivePaths` defaults + extension point

**Arquivo:**
[`packages/positronic-projects/src/capsule.ts`](../../../source/opencode/packages/positronic-projects/src/capsule.ts) (edit)

**DoD:**

- [ ] Adiciona `sensitivePaths?: string[]` ao `ProjectPolicy`:
  ```ts
  export const ProjectPolicy = Schema.Struct({
    schemaVersion: Schema.optional(Schema.Literal(1)),
    trust: Schema.optional(Schema.Literals(["full", "minimal", "default"])),
    default: Schema.optional(Schema.Literals(["allow", "deny", "ask", "inherit"])),
    rules: Schema.optional(...),
    sensitivePaths: Schema.optional(Schema.Array(Schema.String)), // NEW
  })
  ```
- [ ] Default se `policy.sensitivePaths` ausente:
  ```ts
  const DEFAULT_SENSITIVE_PATHS = [
    "**/.env", "**/.env.*", "**/secrets/**",
    "**/id_rsa", "**/id_ed25519", "**/.ssh/**",
    "**/credentials.json",
  ]
  ```
- [ ] Tests em `capsule.test.ts` validam o default

### Story 8.2: Tabela `trust × sensitive` no `tree.tsx`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit-file.tsx` (new) + `tree.tsx` (edit)

**DoD:**

- [ ] Implementa a tabela §4.1 do layout com `createMemo(() => actionFor(trust, sensitive))`
- [ ] `(sense)` aparece na tree (independentemente do trust)
- [ ] Footer do tree contextual: `e edit (y confirm)` se trust=minimal
      OU `e edit (y confirm, sensitive)` se trust=default+sensitive
- [ ] Snapshot test dos 5 estados possíveis da tabela (3 trust × 2 sensitive)

---

## §12. Épico 9 — Estados auxiliares

### Story 9.1: `<Loading>` / `<Error>` reutilizáveis

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/loading.tsx` (new)

**DoD:**

- [ ] `<Loading label="projects..." />` mostra
      `loading <label>...` em `textMuted`
- [ ] `<Error error={err} retry?={fn} />` mostra
      `unable to load: <message>` em `red` + `[r retry]` se retry fn fornecido
- [ ] Reuso nos `<ProjectsBrowse>`, `<ProjectTree>`, `<JournalView>`
- [ ] Snapshot test

### Story 9.2: Help contextual (footer `? help`)

**Fora do v1.** Story placeholder; v1 mantém `?` como no-op com
placeholder visível no footer.

---

## §13. Épico 10 — Testes E2E + smoke

### Story 10.1: Snapshot tests dos 8 wireframes

**Arquivos:**
`packages/tui/test/feature-plugins/positronic/projects/__tests__/*.test.tsx` (new)

**DoD:**

- [ ] 8 snapshots correspondentes aos wireframes do layout:
  1. `browse` (lista de projetos)
  2. `filter` (input + matches)
  3. `confirm-close` (prompt Y/n)
  4. `edit-structured` (waiting for $EDITOR)
  5. `edit-arbitrary` (waiting for $EDITOR)
  6. `tree` (file tree)
  7. `journal` (sub-tab)
  8. `loading`/`error` (estado HTTP)
- [ ] TTY 80x24, paleta default, fonte monospace
- [ ] Cada test setup: mock `api.request` com fixture JSON,
      `process.env.EDITOR = "true"` (Bun built-in noop)
- [ ] `bun test packages/tui/test/feature-plugins/positronic/projects/` verde

### Definição de pronto global (DoD)

A TUI só é considerada "v1 pronta" quando:

- [ ] Todos os 28 stories acima marcados como done
- [ ] `bun turbo typecheck --filter='@opencode-ai/tui' --filter='@opencode-ai/opencode' --filter='@positronic/projects'`
      limpo (erros preexistentes em `@opencode-ai/console-support/console-core`
      ignorados — não introduzidos por estas mudanças)
- [ ] `bun turbo test --filter='@positronic/projects'` 84/84 + novos
      testes do `tree.ts` (≥ 6 testes novos)
- [ ] `bun turbo test --filter='@opencode-ai/tui'` verde para os
      tests novos; falhas preexistentes em `mcp/`, `permission/`,
      `tui/attention/`, `help-snapshot/mcp/` **não são bloqueantes**
      (já falham em `f90397152`, commit anterior)
- [ ] Smoke manual em `bun dev` (tmux) com:
  - `EDITOR=vim` → editar `PROJECT.md`, salvar, refetch ok
  - `EDITOR=nano` → editar `policy.json`, salvar, refetch ok
  - `EDITOR=` (vazio) → erro claro no rodapé, não trava
  - `EDITOR=cat` (no-op exit 0) → refetch ok
  - `EDITOR="false; exit 1"` → erro `editor exited 1` no rodapé
  - Trust `minimal` + arquivo sensitive → `y/n` prompt mostrado
- [ ] Nenhum memory leak: `bun dev` rodando por 5 min com refresh
      de tree a cada 10s, RSS estável (< 200 MB delta)
- [ ] Documentação atualizada (ver Épico 11)

---

## §14. Épico 11 — Documentação + commit/push

### Story 11.1: Documentação + ADRs + commit

**Arquivos:**

- `packages/tui/src/feature-plugins/positronic/projects/README.md` (new)
- `positronic/docs/TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`
  (este doc; marca como **stable**)
- `positronic/docs/CHANGELOG.md` (entrada v1.0)
- `positronic/docs/adr/0017-positronic-projects-tui.md` (new ADR)
- `TEST-GUIDE.md` (atualizar com seção da TUI)

**DoD:**

- [ ] `README.md` da TUI de projetos:
  - visão geral
  - screenshot ASCII (link para `projects-TUI-preview.txt`)
  - mapa de keybinds por mode
  - link para este plano
  - link para os wireframes
  - link para o ADR
- [ ] ADR 0017: motivação, alternativas consideradas
  (Bubble Tea, Ink, Textual), decisão por `@opentui/solid`,
  trade-offs documentados
- [ ] `TEST-GUIDE.md` ganha uma seção "TUI de projetos" com smoke
  test instructions
- [ ] CHANGELOG com bullets curtos sobre cada épico
- [ ] Commit message segue padrão do projeto (veja `git log` recente):
  - submodule:
    ```
    feat(tui/projects): browse + open + close + file tree + $EDITOR integration

    Implements Positronic Projects TUI v1: split-pane with project
    list, project detail panel, file tree of projectRoot, and $EDITOR
    integration for editing PROJECT.md/policy.json/arbitrary files.

    Refs: positronic/docs/TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md
    ```
  - superproject: similar mas commitado em
    `TEST-GUIDE.md` + `positronic/docs/` (ver §15)

**Push**:

- [ ] Submódulo:
  `git push --no-verify origin main:fork-tracking-main`
  (pre-push hook ignora erros preexistentes em console-core)
- [ ] Superproject:
  `git push origin main`

---

## §15. Estratégia de commits e PRs

A área de trabalho é composta por **dois repositórios**:

| Repo | Onde | Push target |
|---|---|---|
| Superproject (`alternative-positronic`) | `/home/bill/Projects/alternative-positronic` | `origin/main` |
| Submodule (`opencode`) | `/home/bill/Projects/alternative-positronic/source/opencode` | `origin/fork-tracking-main` |

Recomendação: **um PR por épico**, na ordem 1 → 11. Cada PR do
submódulo é independente e o superproject só ganha docs/ADRs.

### Ordem sugerida de merges

1. **PR #1 — Épico 1** (foundation): `feat(tui/projects): foundation` — inclui Stories 1.1, 1.2, 1.3, 1.4 e **1.5 (entry point `/projects-navigator`)**. Mergear no submodule primeiro. Story 1.5 não introduz código TUI novo, apenas muda metadata; então pode entrar no PR #1 sem bloquear.
2. **PR #2 — Épico 6** (tree endpoint): `feat(positronic-projects): tree endpoint`. Submodule. Sem dependência de TUI.
3. **PR #3 — Épico 5** (file tree TUI): `feat(tui/projects): file tree view`. Submodule. Depende de #1 + #2.
4. **PR #4 — Épico 2** (lista + filtro): `feat(tui/projects): project list and filter`. Submodule.
5. **PR #5 — Épico 3** (open/close): `feat(tui/projects): open and close actions`. Submodule.
6. **PR #6 — Épico 4** (painel direito): `feat(tui/projects): project detail panel`. Submodule.
7. **PR #7 — Épico 7** (edit $EDITOR): `feat(tui/projects): $EDITOR integration`. Submodule.
8. **PR #8 — Épico 8** (trust gating): `feat(tui/projects): trust gating for $EDITOR`. Submodule.
9. **PR #9 — Épico 9** (loading/error): `feat(tui/projects): loading and error states`. Submodule. Trivial, pode merge com #1.
10. **PR #10 — Épico 10** (testes E2E): `test(tui/projects): end-to-end tests`. Submodule.
11. **PR #11 — Épico 11** (docs + ADR): `docs(positronic): TUI v1 documentation`. **Superproject**.

### Mensagens de commit (template)

```
<type>(<scope>): <subject>

<body explicando o "por quê">

Refs: <link para story/ADR/plan>
```

Exemplos:

- `feat(tui/projects): add ProjectsLayout with split-pane`
- `feat(positronic-projects): expose project tree endpoint`
- `fix(tui/projects): trust gate blocks sensitive files under minimal`
- `docs(positronic): document Projects TUI v1`
- `test(tui/projects): snapshot all 8 wireframe states`

---

## §16. Riscos e mitigações

| # | Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|---|
| 1 | `$EDITOR` indefinido trava a TUI | Alta | Baixo | Story 7.1 verifica env antes de spawn; mostra erro claro no rodapé |
| 2 | `policy.sensitivePaths` aceita glob injection | Média | Médio | Validação server-side: rejeita globs maliciosos (`**\0`, `..\\..\\`, etc.); log de warn |
| 3 | Tree em projeto com 50k+ arquivos degrada TUI | Média | Alto | `depth=4` default + `concurrency=16` no `Effect.forEach` + cap de 1000 nós retornados (futuro v1.1) |
| 4 | Drift entre gitignore server-side vs client-side | Baixa | Médio | Server é fonte de verdade; `I` toggle refetch com `includeIgnored=true` |
| 5 | `Bun.spawn` em ambiente sem `$EDITOR` no PATH | Alta | Baixo | Story 7.1 resolve via `which`; se falhar, mostra hint `install vim or set $EDITOR` |
| 6 | Refetch durante `edit-structured` causa race | Média | Médio | `setMode("edit-structured")` desabilita `R`; refetch só ocorre ao voltar para `browse` ou `tree` |
| 7 | Memory leak do `createResource` em tree grande | Baixa | Alto | Snapshot test de memory em §13 (RSS < 200 MB delta após 5 min) |
| 8 | `<select>` da OpenTUI não suporta mouse com split-pane | Baixa | Baixo | TTY-only; mouse opcional; documentar limitação no README |
| 9 | Colisão de keybind `e` com edição externa | Baixa | Médio | `e` só funciona quando o painel esquerdo (tree) ou direito (tab estruturada) está focado; nunca em outros modos |
| 10 | Slash command `/project-create` tem comportamento assíncrono | Média | Baixo | Story 3.3 marcada baixa prioridade; v1 apenas navega para a rota `projects` (UX consistente) |
| 11 | `routes.tsx` é único arquivo usado por todas as views positronic | Alta | Baixo | Story 1.4 extrai `<Frame>` com cuidado; rodar snapshot tests de **todas** as views antes/depois |

---

## §17. Cronograma sugerido (orientativo, não promessa)

| Semana | Épicos |
|---|---|
| 1 | 1 (foundation) + 6 (endpoint tree) |
| 2 | 5 (file tree TUI) + 9 (loading/error) |
| 3 | 2 (lista + filtro) + 3 (open/close) |
| 4 | 4 (painel direito) + 7 (edit $EDITOR) |
| 5 | 8 (trust gating) + 10 (testes E2E) |
| 6 | 11 (docs) + smoke manual + ajustes |

Total estimado: ~6 semanas de trabalho focado. Pressupõe
disponibilidade parcial e revisão de PR entre stories.

---

## §18. Próximo passo imediato

Aprovar este plano via `NotifyUser` antes de começar a implementar.
Após aprovação, seguir a ordem da §15.

Sugestão: começar pelo **Épico 1 + Épico 6 em paralelo** (Story
1.1-1.4 na TUI; Story 6.1-6.4 no servidor). São ortogonais e
permitem validar o shape do endpoint antes de gastar esforço na UI.

---

## Apêndice A — Glossário

- **Cápsula**: diretório versionado em
  `$POSITRONIC_PROJECTS/Projects/<name>` contendo `PROJECT.md`,
  `policy.json`, `state.sqlite`, `journal/`, etc.
- **Trust**: `policy.trust` ∈ {`full`, `minimal`, `default`}.
  Controla permissões do agente e do `$EDITOR`.
- **sensitivePaths**: glob list no `policy.json` (default
  `["**/.env", ...]`) que marca arquivos como sensíveis.
- **open**: projeto atualmente ativo (single-active, consistente com
  `OPENCODE_PROJECT`).
- **mode**: estado da TUI (`browse`/`filter`/`tree`/`confirm-*`/
  `edit-*`/etc.).
- **$EDITOR**: env var resolvida para o editor preferido do operador
  (vim/nvim/nano/code --wait/etc.).

## Apêndice B — Referências cruzadas

- Pesquisa: [projects-TUI.md](./projects-TUI.md)
- Wireframes: [projects-TUI-layout.md](./projects-TUI-layout.md)
- ASCII consolidado: [projects-TUI-preview.txt](./projects-TUI-preview.txt)
- Roteamento atual: [routes.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
- Endpoints atuais: [groups/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
- Handlers: [handlers/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- Registry: [registry.ts](../../../source/opencode/packages/positronic-projects/src/registry.ts)
- Capsule (policy + schema): [capsule.ts](../../../source/opencode/packages/positronic-projects/src/capsule.ts)
- LazyVim (referência primária): https://github.com/LazyVim/LazyVim
- lazygit (referência primária): https://github.com/jesseduffield/lazygit
- neo-tree: http://www.lazyvim.org/extras/editor/neo-tree
- OpenTUI: https://opentui.com

## Apêndice C — Como rodar localmente

```bash
# 1. Submódulo
cd source/opencode
git checkout -b feat/projects-tui-v1
bun install

# 2. Build + watch positronic-projects
cd packages/positronic-projects
bun test                    # 84/84 + novos 6 testes
bun run build

# 3. TUI watch
cd ../tui
bun test test/feature-plugins/positronic/projects  # 8 snapshots
bun dev                     # abre a TUI em /projects

# 4. Smoke manual com editor mock
EDITOR=true bun dev
EDITOR=cat bun dev
EDITOR="false; exit 1" bun dev
```

## Apêndice D — Plano de rollback

Se algum épico falhar catastroficamente:

1. **Épico 1 falha**: revert PR; `routes.tsx` continua funcional
   (linear, sem split-pane). Zero impacto para usuários.
2. **Épico 6 falha**: endpoint tree não existe; tree view mostra
   `<Error>tree endpoint unavailable</Error>` com hint. Tree fica
   inacessível até reverter.
3. **Épico 5 falha**: tree não renderiza; usuário pode usar lista
   + edit manual via slash/CLI. Degradação suave.
4. **Épicos 7/8 falham**: `$EDITOR` integração quebrada; tree
   ainda funciona para visualização; edit volta a ser via
   slash/CLI (caminho antigo). Degradação suave.

Plano de rollback por épico é **independente** — cada PR pode ser
revertido sem afetar os outros.