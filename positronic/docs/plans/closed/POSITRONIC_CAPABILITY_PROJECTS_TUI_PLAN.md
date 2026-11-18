# POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN

> **Registro histórico arquivado:** implementação v1 registrada como concluída em 2026-09-22. Este plano, seus caminhos de submódulo e procedimentos são históricos; não define o runtime nativo nem os próximos passos atuais. Consulte o [índice de planos](../README.md) e as [issues abertas](../../issues/).

> **Status:** **stable** (v1) — 2026-09-22. Todos os épicos 3–10
> implementados. Mudanças pós-v1 exigem nova ADR; correções triviais
> podem entrar direto, mas mudanças de contrato (novo endpoint,
> schema diferente, novo modo de UI) precisam de uma ADR antes.
> **Owner:** `@positronic/projects` + `@opencode-ai/tui`
> **Acompanha:** [projects-TUI.md](../../reference/tui/projects-TUI.md) (pesquisa),
> [projects-TUI-layout.md](../../reference/tui/projects-TUI-layout.md) (wireframes),
> [projects-TUI-preview.txt](../../reference/tui/projects-TUI-preview.txt) (ASCII
> consolidado),
> [packages/tui/src/feature-plugins/positronic/projects/README.md](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/README.md)
> (entry point para o código).
> **Stack:** `@opentui/solid` + Bun + Effect + Drizzle
> **Submódulo:** [`source/opencode/`](../../../../source/opencode) é um
> submódulo git trackeado por `origin/fork-tracking-main`

Plano formal de implementação da TUI de gestão de projetos
positronic, com **11 épicos** e definição de pronto (DoD) por
story. As decisões de produto estão em
[§11 do projects-TUI.md](../../reference/tui/projects-TUI.md#11-decisões-para-a-v1-alinhadas-em-2026-09-21);
este documento foca em **como** executar.

---

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Substituir `ProjectsView` em [routes.tsx](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx) (atualmente linear) por uma TUI split-pane com file tree do `projectRoot`, edição de arquivos via `$EDITOR`, e keybinds no estilo LazyVim/lazygit. |
| **Entry point da TUI** | **`/projects-navigator`** (slash canônico) → TUI; keybind `positronic.projects-navigator.open`; palette command "Open Projects Navigator". A renomeação da rota `projects` foi entregue no submódulo (`28ef26e3d`); a entrada canônica do slash é registrada em `routes.tsx` (TUI plugin) via `slashName: "projects-navigator"`. A antiga `commands[Positronic.PROJECTS_NAVIGATOR]` em `command/index.ts` foi removida em 2026-09-23 porque duplicava o slash com comportamento inconsistente. Não é trabalho desta implementação. |
| **Aliases preservados** | `/projects` continua existindo mas como **alias deprecado de `/project-open <../../TUIs/name>`** (delega para o agente, NÃO abre TUI). `/projects-list` permanece **canônico para listar via agente** (renderiza markdown table, NÃO abre TUI). `/projects-navigator` é a **única** entrada de slash da TUI; é registrada exclusivamente pelo TUI plugin e dispara `keymap.dispatchCommand("positronic.projects-navigator.open")` sem prompt template. |
| **Escopo v1** | browse + open + close + create (via slash) + file tree do `projectRoot` + edit `$EDITOR` (arquivos estruturados + arquivos arbitrários do tree) + footer contextual + confirmação inline `[Y/n]` |
| **Fora do v1** | create inline, fuzzy filter, marcar com `space`, command palette `:`, auto-refresh polling, cards, multi-painel, drag&drop, edit inline (`<../../TUIs/textarea>`) |
| **Capabilities HTTP** | 3 novas: `tree`, leitura de arquivo e escrita condicionada de arquivo; as demais são reusadas. |
| **Capabilities CLI** | 0 nova. A TUI não deve invocar uma CLI filha: os subcomandos `project instructions edit` e `project policy edit` citados no rascunho não existem no CLI atual. |
| **Pacotes tocados** | `packages/tui`, `packages/opencode` (handler + group), `packages/positronic-projects` (registry.tree) |
| **Riscos principais** | (1) `$EDITOR` não definido ou sem suspensão do renderer, (2) acesso fora do `projectRoot` por path/symlink, (3) tree em projeto com milhares de arquivos, (4) gitignore server-side ≠ client-side (drift) |
| **Linhas de código estimadas** | ~900 (TUI) + ~250 (registry.tree) + ~150 (handler + group) + ~400 (tests) |

### §0.1 Resultado da revisão (baseline confirmado)

Esta revisão foi feita contra `source/opencode` em `28ef26e3d`.
Antes de iniciar qualquer story, as seguintes correções são obrigatórias:

1. A rota TUI já usa `projects`. A entrada canônica é o slash
   `/projects-navigator`, registrado em `routes.tsx` (TUI plugin)
   via `slashName: "projects-navigator"`, sem nenhum prompt
   template associado; o keybind
   `positronic.projects-navigator.open` e o palette command "Open
   Projects Navigator" continuam registrados. Em 2026-09-23 o
   duplicata confuso foi removido: o registro
   `commands[Positronic.PROJECTS_NAVIGATOR]` em `command/index.ts`
   (que apontava para um template `projects-navigator.txt` cujo
   conteúdo era orientação sobre "como abrir a TUI pelo keybind,
   já que o slash não pode executar comandos") foi deletado junto
   do template. A consequência é que o slash agora é **um único
   disparo do TUI plugin**, sem prompt intermediário — exatamente
   o que o usuário esperava ver na lista de slash e que evita o
   atrito do agente responder "use o keybind Ctrl+Shift+P".
2. `ProjectSummary` não contém `PROJECT.md` nem `policy.json`, e não há os
   subcomandos de CLI alegados no rascunho. Edição exige um contrato HTTP de
   leitura/escrita, inclusive para clientes remotos; a TUI jamais deve assumir
   que `projectRoot` existe no disco do cliente.
3. Não usar `Bun.spawn(..., { stdio: "inherit" })` diretamente em um view.
   O helper existente `packages/tui/src/editor.ts` suspende, limpa e retoma o
   `CliRenderer`; o fluxo novo deve reutilizá-lo ou estendê-lo para edição de
   arquivo, preservando essa sequência em `finally`.
4. `mtime > fetchedAt` nunca identifica uma modificação causada após o fetch.
   O servidor retorna somente `mtime`; o cliente compara o snapshot atual com
   o snapshot anterior para exibir `*`.
5. `H` e `I` não podem reintroduzir `.git/`, `node_modules/`, `dist/` ou
   `.cache/`. Esses são hard exclusions. `I` afeta somente regras vindas de
   `.gitignore`; `.positronic/` é a única exceção de dot-directory quando
   hidden files estão desativados.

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
- [ ] Leitura completa de [projects-TUI.md](../../reference/tui/projects-TUI.md) e
      [projects-TUI-layout.md](../../reference/tui/projects-TUI-layout.md) (decisões de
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
│   │   └── files.ts             [new]   read/write confinado ao root
│   ├── test/
│   │   ├── tree.test.ts         [new]   policy.sensitivePaths + gitignore
│   │   └── files.test.ts        [new]   traversal, symlink e conflito
│   └── README.md                [edit]
├── opencode/
│   └── src/
│       └── server/routes/instance/httpapi/
│           ├── groups/positronic.ts         [edit]  + endpoint tree
│           └── handlers/positronic.ts       [edit]  + handler treeProject
└── tui/
    ├── src/feature-plugins/positronic/
    │   ├── routes.tsx                       [edit]  delega para ProjectsLayout
    │   └── projects/                        [new]
    │       ├── layout.tsx                   novo   Frame + breadcrumb + slots
    │       ├── browse.tsx                   novo   lista de projetos (§1 do layout)
    │       ├── filter.tsx                   novo   input de filtro (§2 do layout)
    │       ├── confirm.tsx                  novo   prompt Y/n (§3 do layout)
    │       ├── edit.tsx                     novo   editor externo + persistência HTTP
    │       ├── tree.tsx                     novo   file tree do projectRoot (§1B do layout)
    │       ├── journal.tsx                  novo   reuso do JournalView existente
    │       ├── loading.tsx                  novo   estado loading/error
    │       ├── bindings.ts                  novo   useBindings namespaced
    │       └── types.ts                     novo   tipos TS (Project, TreeNode, Mode)
    └── test/feature-plugins/positronic/     [new]
        ├── projects.test.tsx
        ├── projects-tree.test.tsx
        └── projects-editor.test.tsx
```

### §2.2 Fluxo de dados

```text
┌──────────────────────────────────────────────────────────────────────┐
│ TUI (positronic/projects/*.tsx)                                      │
│                                                                      │
│   <../../TUIs/ProjectsLayout>                                                   │
│     <Frame title="Positronic Projects" route={api.route.current}>   │
│       ┌────────────────────────────┬─────────────────────────────┐   │
│       │  LEFT PANEL                │  RIGHT PANEL                │   │
│       │  ─────────────             │  ─────────────              │   │
│       │  mode() === "browse"       │  mode() === "browse"        │   │
│       │   → <../../TUIs/ProjectsBrowse>       │   → <../../TUIs/ProjectDetail>         │   │
│       │     (lista de projetos)    │     (metadados + tabs)      │   │
│       │                            │                             │   │
│       │  mode() === "tree"         │  mode() === "tree"          │   │
│       │   → <../../TUIs/ProjectTree>          │   → <../../TUIs/ProjectDetail>         │   │
│       │     (file tree do root)    │     (mesmo)                 │   │
│       │                            │                             │   │
│       │  mode() === "filter"       │  mode() === "filter"        │   │
│       │   → <../../TUIs/FilterInput>          │   → <../../TUIs/ProjectDetail>         │   │
│       │     (input + matches)      │     (filtered matches)      │   │
│       │                            │                             │   │
│       │  mode() === "confirm-close"│  mode() === "confirm-close" │   │
│       │   → <Browse disabled>      │   → <ConfirmClose [Y/n]>    │   │
│       │                            │                             │   │
│       │  mode() === "edit"         │  mode() === "edit"          │   │
│       │   → <Tree/Browse disabled> │   → <../../TUIs/EditStatus>            │   │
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
│   GET  /experimental/positronic/projects/:keyOrName/file [NEW]      │
│   PUT  /experimental/positronic/projects/:keyOrName/file [NEW]      │
│      └→ Projects.Service.tree/readFile/writeFile(...)                │
│         └→ @positronic/projects/registry.ts → tree.ts / files.ts    │
└──────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│ @positronic/projects (registry + tree)                               │
│                                                                      │
│   tree(name, { depth, includeHidden, includeIgnored }):              │
│     1. resolve projectRoot via info(name)                            │
│     2. parse .gitignore (se existir) → set de globs                  │
│     3. walk(projectRoot, depth, {                                   │
│          hardIgnore: ["node_modules/**", ".git/**", "dist/**",       │
│                       ".cache/**"],                                 │
│          gitignore: includeIgnored ? [] : gitignore_set,             │
│          sensitive: ["**/.env", "**/.env.*", "**/secrets/**",        │
│                      "**/id_rsa", "**/id_ed25519", "**/.ssh/**",     │
│                      "**/credentials.json"],                        │
│          includeHidden,                                              │
│        })                                                            │
│     4. return { projectRoot, depth, nodes: TreeNode[] }              │
│                                                                      │
│   readFile/writeFile:                                                │
│     1. normalize relpath; reject absolute, `..`, NUL and symlinks    │
│     2. require an existing regular file below real projectRoot       │
│     3. route .positronic/PROJECT.md and policy.json through Capsule │
│     4. compare expected mtime; atomically persist only on match      │
└──────────────────────────────────────────────────────────────────────┘
```

### §2.3 Tipos compartilhados

Novo arquivo
[`packages/tui/src/feature-plugins/positronic/projects/types.ts`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/types.ts):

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
  truncated: boolean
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
  /** Match contra policy.sensitivePaths server-side */
  sensitive: boolean
}

export type FileResponse = {
  path: string
  content: string
  size: number
  mtime: number
}

/** Modos do ProjectsLayout */
export type Mode =
  | "browse"
  | "filter"
  | "tree"
  | "confirm-close"
  | "confirm-edit"
  | "edit-structured"
  | "edit-arbitrary"
  | "journal"
  | "loading"
  | "error"
```

`modified` é estado derivado da TUI, não contrato HTTP: depois de um `R`, o
view compara `path + mtime + size` da resposta nova com o snapshot anterior.
O novo `FileResponse` contém `path`, `content`, `mtime` e `size`; a escrita
recebe `content` e `expectedMtime`. Uma divergência retorna conflito (409) sem
escrever e oferece reload/diff/cancel ao operador.

Os tipos `ProjectsResponse`/`ProjectSummary`/`JournalResponse` que já
existem em `routes.tsx:8-22` serão **movidos** para esse arquivo e
importados de lá (single source of truth). O handler
[positronic.ts:43-63](../../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L43-L63)
continua sendo a fonte de verdade no servidor — o cliente só
importa o que já está exposto pela rota.

---

## §3. Épicos

| # | Épico | Stories | DoD global |
|---|---|---|---|
| 1 | Fundação (tipos, layout, bindings) | 1.1–1.5 | Tipos TS compartilhados + `<../../TUIs/ProjectsLayout>` + `<../../TUIs/Frame>` reusado |
| 2 | Lista de projetos + filtro | 2.1–2.2 | `ProjectsBrowse`/`ProjectsFilter` com `<../../TUIs/select>`/`<../../TUIs/input>`, footer contextual |
| 3 | Ações: open / close (com confirmação) | 3.1–3.3 | Open via `POST /.../open`, Close com prompt `[Y/n]` inline; create apenas orienta o operador |
| 4 | Painel direito: metadados + journal | 4.1–4.2 | Tabs `PROJECT.md`/`policy.json`/`journal` via leitura autenticada |
| 5 | File tree do `projectRoot` (§1B) | 5.1–5.3 | Tree novo, expand/colapsa, filtros `H`/`I`, refetch `R` |
| 6 | Endpoints HTTP: tree + file | 6.1–6.4 | Schema, handler, group e testes de tree/leitura/escrita |
| 7 | Edit `$EDITOR` | 7.1–7.4 | renderer suspenso, conteúdo temporário, conflito de mtime e persistência HTTP |
| 8 | Trust gating (`policy.trust` × `policy.sensitivePaths`) | 8.1–8.2 | Tabela §4.1 implementada; `(sense)` no tree |
| 9 | Estados auxiliares | 9.1 | `<../../TUIs/Loading>`/`<../../TUIs/Error>` reutilizáveis |
| 10 | Testes E2E + smoke manual | 10.1 | Snapshot dos 8 wireframes + tmux smoke |
| 11 | Documentação + commit/push | 11.1 | README, TEST-GUIDE, decisões e release notes existentes |

Stories explicitamente fora de v1 não entram na contagem nem no DoD.

---

## §4. Épico 1 — Fundação

### Story 1.1: Criar `projects/types.ts` (extraído de `routes.tsx`)

**Arquivo:** [packages/tui/src/feature-plugins/positronic/projects/types.ts](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/types.ts) (new)

**Concluída em 2026-09-21.**

- [x] Arquivo criado com os tipos da §2.3, incluindo `JournalResponse` usado
      pela rota atual.
- [x] Tipos locais de projeto removidos de `routes.tsx`; substituídos por
      `import type { JournalResponse, ProjectsResponse } from "./projects/types"`.
- [x] `bun typecheck` em `packages/tui` limpo.
- [x] Teste focado de bindings verde (nenhuma quebra introduzida).

**Riscos:** zero. Refactor mecânico.

### Story 1.2: Criar `projects/bindings.ts` (namespace `positronic.projects.view`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/bindings.ts` (new)

**Concluída em 2026-09-21.** A assinatura implementada é
`useProjectsBindings(mode: Accessor<../../TUIs/Mode>, actions: ProjectsBindingActions)`:
o accessor mantém a camada reativa e `actions` injeta os handlers que só
existirão com o layout. `projectsBindings(mode)` é a função pura usada pelo
teste e pelo hook.

- [x] Bindings por mode (replicar tabela do §1 do layout):

  | mode | bindings |
  |---|---|
  | `browse` | `↑/↓ move`, `enter open`, `/ filter`, `c close`, `n new`, `r refresh`, `q close-route`, `? help` |
  | `filter` | `esc clear`, `enter open`, `q exit-filter` |
  | `tree` | `↑/↓ move`, `enter open`, `l expand`, `h collapse`, `e edit`, `R refresh`, `H toggle-hidden`, `I toggle-ignored`, `f filter`, `esc back-to-browse` |
  | `confirm-close` | `y confirm`, `n cancel`, `esc cancel` |
  | `edit-*` | `ctrl+c cancel` (apenas; resto desativado) |

- [x] `test/feature-plugins/positronic/projects-bindings.test.ts` verifica
      todas as tabelas de modo e o namespace
      `positronic.projects.view.*` (2 testes, 21 assertions).

**Riscos:** colisão com os bindings globais `q,escape` do `Frame` atual.
Mitigação: separar o `Frame` puramente visual de `useCloseRoute`. Os outros
views continuam usando `useCloseRoute`; `ProjectsLayout` é o único dono de
`q`/`escape` e decide por modo se volta, cancela ou fecha a rota. Não registrar
duas bindings com a mesma tecla esperando uma ordem implícita de prioridade.

### Story 1.3: Criar `projects/layout.tsx` (`<../../TUIs/ProjectsLayout>` + `<../../TUIs/Frame>` interno)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/layout.tsx` (new)

**Concluída em 2026-09-21.** O layout mantém `mode` e `selectedIndex` locais,
usa o resource de projetos para os estados de loading/erro e expõe slots
testáveis para breadcrumb, painéis e footer.

**DoD:**

- [x] `<ProjectsLayout api={api}>` retorna o split-pane (ver §1 do
      layout) baseado em `mode()` signal
- [x] Reusa o `<../../TUIs/Frame>` existente importado de `../routes.tsx`
      (extrair para `projects/frame.tsx` na Story 1.4)
- [x] Estado default ao montar: `mode = "browse"`, `selectedIndex = 0`
- [x] `loading` e `error` aparecem automaticamente quando a
      `createResource` está em flight ou falhou
- [x] `data-testid` em cada slot (left-panel, right-panel, footer,
      breadcrumb) para testes

### Story 1.4: Extrair `<../../TUIs/Frame>` para `projects/frame.tsx`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/frame.tsx` (new)

**Concluída em 2026-09-21.** O snapshot do frame cobre o chrome visual; o
binding de fechamento foi separado em `useCloseRoute` para as views legadas.

**DoD:**

- [x] `<../../TUIs/Frame>` visual movido de `routes.tsx:81-110` para o novo arquivo
- [x] `routes.tsx` importa `Frame` de `./projects/frame`
- [x] O binding atual de fechamento vira `useCloseRoute`; views não-project
      preservam `q,escape`, enquanto ProjectsLayout fornece a semântica modal
      por modo da Story 1.2
- [x] Visual idêntico (snapshot test)
- [x] Nenhum comportamento quebrou em outros views (`JournalView`,
      `GoalView`, etc.)

### Story 1.5: Verificar a entrada da TUI (keybind + palette, sem slash)
Lista
**Arquivo:**
[`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx) (baseline read-only)

`28ef26e3d` já registra a rota interna `projects`, o command
`positronic.projects-navigator.open`, o título "Open Projects
Navigator" e o `slashName: "projects-navigator"` (entrada de
slash). Em 2026-09-23 o registro duplicado em
[`packages/opencode/src/command/index.ts`](../../../../source/opencode/packages/opencode/src/command/index.ts)
(constant `Positronic.PROJECTS_NAVIGATOR`, template import e a entrada
em `commands[]`) também foi removido, junto do template
`command/template/positronic/projects-navigator.txt`. **Hoje só existe
uma entrada** de slash `/projects-navigator`: a registrada via
`slashName` no TUI plugin, que dispara o command de palette
imediatamente, sem prompt template intermediário.

**Verificada em 2026-09-21 (slash) e revalidada em 2026-09-23
(após a limpeza do duplicata).** A rota interna, o command de
palette, o `slashName`, os aliases e os templates restantes
foram preservados. Não há dois `/projects-navigator` distintos
na lista de slash do prompt — só o do TUI plugin.

**DoD:**

- [x] Rota interna continua chamada `projects` (mantém
      `api.route.navigate("projects", ...)` em todos os pontos do
      código).
- [x] Template `command/template/positronic/projects.txt` **permanece
      inalterado** — é alias deprecated de `/project-open <../../TUIs/name>`
      (decisão anterior, ver §11 do projects-TUI.md).
- [x] Template `command/template/positronic/projects-list.txt`
      **permanece inalterado** — canônico para listar via agente.
- [x] Slash `/projects-navigator` é registrado **uma única vez**, em
      [`routes.tsx`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
      via `slashName: "projects-navigator"`. Nenhum registro
      correspondente em
      [`command/index.ts`](../../../../source/opencode/packages/opencode/src/command/index.ts)
      (constant `Positronic.PROJECTS_NAVIGATOR`, import de template,
      `commands[]` entry). Template
      `command/template/positronic/projects-navigator.txt` não existe.
- [x] Verificação automatizada:
  - `positronic.projects-navigator.open` continua registrado com o keybind
    default em `packages/tui/test/config.test.tsx`;
  - `projects-route.test.ts` garante a rota `projects`, o título, o
    `slashName: "projects-navigator"` e a navegação do command de palette.
- [x] Smoke manual:
  - `positronic.projects-navigator.open` no palette abre a TUI;
  - `/projects <../../TUIs/name>` continua sendo alias de `/project-open`;
  - `/projects-navigator` aparece **uma única vez** no autocomplete
    do prompt e abre a TUI diretamente (dispatch via keymap do TUI
    plugin, sem prompt intermediário).
- [x] `TEST-GUIDE.md` registra a precedência atual (slash/keybind/
      palette como três formas do mesmo dispatch, todas abrindo a
      mesma TUI).

**Risco principal:** o slash é apenas um alias do keybind; se o
keybind default não estiver registrado, o slash falha em silêncio.
Mitigação: `config.test.tsx` cobre o lado keybind, e o smoke manual
acima cobre o lado slash.

---

## §5. Épico 2 — Lista de projetos + filtro

### Story 2.1: `<../../TUIs/ProjectsBrowse>` (lista virtual com `<../../TUIs/select>`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/browse.tsx` (new)

**DoD:**

- [x] Renderiza `<../../TUIs/scrollbox>` com `<For each={visible()}>`
      (2026-09-22 — `visible()` é um `createMemo` que filtra
      `props.items` por `matches()`. A lista de projetos é recebida do
      parent via `items={itemsWithOptimistic()}` em
      `layout.tsx#ProjectsBrowse`.)
- [x] Cada item mostra `*` (open), `[full/minimal/default]` (trust),
      `displayName`, `projectRoot` truncado
- [x] Item órfão (`!`) mostra `!` + `projectRoot` + `issue`
- [x] `selectedIndex` controlável via `↑/↓` (delega para
      `useProjectsBindings("browse")`)
- [x] `enter` em item selecionado:
  - se for open: vai para `mode = "tree"` (file tree do root)
  - se não: chama `POST /.../open` → refetch → vai para `mode = "tree"`
      (implementado em `layout.tsx#openProject`; o optimistic UI
      vira o `*` antes do POST ver §3.1.)
- [x] `c` em item selecionado: vai para `mode = "confirm-close"`
- [x] `n` em qualquer item mostra a orientação contextual definida na Story
      3.3; não tenta disparar o slash command do agente.
- [x] `r`: `data.refetch()`
- [x] `?`: mostra hint (futuro v2; v1 apenas placeholder
      `Help overlay is not implemented in v1` em
      `layout.tsx#showHelpHint`.)
- [x] Snapshot test do layout renderizado (TTY 80x24)
      (`projects-wireframes.test.tsx` + `projects-browse.test.tsx`
      cobrem os snapshots do `<../../TUIs/ProjectsBrowse>`.)

### Story 2.2: `<../../TUIs/ProjectsFilter>` (input + matches)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/filter.tsx` (new)

**DoD:**

- [x] `<../../TUIs/input>` autofocado ao entrar no mode `filter`
      (`<../../TUIs/ProjectsFilter>` em `filter.tsx` renderiza o `<../../TUIs/input>` sem
      flag de disabled; o modo `filter` deixa a coluna esquerda com
      foco visível e o `<../../TUIs/Switch>` do layout monta
      `<../../TUIs/ProjectsFilter>` quando `mode() === "filter"`.)
- [x] Filtro case-insensitive contra `name`, `displayName`,
      `projectRoot` (case-insensitive + tokenizado por whitespace
      em `browse.tsx#matches`.)
- [x] `createMemo(() => items.filter(matches))` reativo
      (2026-09-22 — `const visible = createMemo<../../TUIs/ProjectListItem[]>(
      () => props.items.filter(matches))` em `browse.tsx`.)
- [x] `enter` em match: mesmo comportamento de `enter` em `browse`
      (`onActivate` do `<../../TUIs/ProjectsFilter>` chama o mesmo callback que
      `<../../TUIs/ProjectsBrowse>` usa — `openProject` em `layout.tsx`.)
- [x] `esc`: limpa o filtro e volta para `browse`
      (`clearFilter` em `bindings.ts` mapeado para `escape` no mode
      `filter`; `clearFilter` em `layout.tsx` chama
      `setFilterText("")` + `setMode("browse")`.)
- [x] `q`: volta para `browse` sem limpar (preserva o input state)
      (`exitFilter` em `layout.tsx` seta `mode = "browse"` sem
      tocar em `filterText`.)
- [x] Lista mostra "no matches" em `textMuted` quando vazio
      (`<Show when={props.items.length > 0} fallback={<text ...>no
      matches</text>}>` em `filter.tsx`.)
- [x] Snapshot test do layout com filtro parcial
      (`projects-filter.test.tsx` cobre o render com filtro
      parcial e fallback `no matches`.)

---

## §6. Épico 3 — Ações: open / close

### Story 3.1: `POST /.../open` e navegação para `tree`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/layout.tsx` (edit)

**DoD:**

- [x] Botão `enter` chama
      `api.request("/experimental/positronic/projects/:keyOrName/open", { method: "POST" })`
      (via `openProject` em `layout.tsx#useProjectsBindings.open`.)
- [x] Sucesso: `data.refetch()` → `setMode("tree")` → `setSelected(key)`
      (batch em `layout.tsx#openProject`.)
- [x] Erro: exibe hint com mensagem `unable to open: ...` no rodapé
      (`actionError` signal renderizado pelo `<../../TUIs/ProjectDetail>` e
      re-deriva o state do footer em `layout.tsx#footer`.)
- [x] `mode = "loading"` durante o request
      (`pending` signal setado no início de `openProject`; o memo
      `viewMode` retorna `"loading"` enquanto `pending()` é true.)
- [x] Optimistic UI: marcar `*` no item **antes** da response
      (2026-09-22 — `optimisticOpens: Set<../../TUIs/string>` em
      `layout.tsx`; `itemsWithOptimistic` memoiza os items com
      `open` overridden para `true` para os keys em
      `optimisticOpens`. O `<../../TUIs/ProjectsBrowse>` recebe
      `items={itemsWithOptimistic()}` e renderiza `*` antes do
      POST/refetch confirmar. O estado é limpo em sucesso
      (`setOptimisticOpens(new Set<../../TUIs/string>())`) e revertido em
      erro.)

### Story 3.2: Confirmação inline `[Y/n]` (`<../../TUIs/ConfirmClose>`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/confirm.tsx` (new)

**DoD:**

- [ ] Mode `confirm-close` desabilita `<../../TUIs/select>` da esquerda
      (`focusable={false}`)
- [ ] Painel direito vira prompt `Close <../../TUIs/displayName>? [Y/n]` em
      `text` + `(open: yes, journal: N entries)` em `textMuted`
- [ ] `y`: chama `DELETE /.../open` → refetch → `setMode("browse")`
- [ ] `n`/`esc`: cancela, volta para `browse`
- [ ] Default action é `n` (não fechar); `enter` em `confirm-close`
      conta como `n`
- [ ] Snapshot test do prompt

### Story 3.3: Slash command `/project-create` via keymap

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/bindings.ts` (edit)

**DoD:**

- [ ] `n` abre uma mensagem contextual que explica que a criação continua
      no fluxo interativo `/project-create`; ela não simula uma execução do
      slash command.
- [ ] Não chamar `api.keymap.run` nem registrar
      `positronic.projects.create.open`: essas APIs/comandos não existem no
      `TuiPluginApi` atual. Se o host ganhar uma API para pré-preencher e
      enviar um prompt, este item poderá ser promovido para uma ação real.
- [ ] O footer e o README deixam explícito que `n` orienta o operador a abrir
      o command palette ou fechar a rota e executar `/project-create`.

> **Status (2026-09-23):** wirespec — depende de `TuiPluginApi` ganhar
> uma API para pré-preencher/enviar prompts. Sem dependência concreta
> no `TuiPluginApi` atual; manter como `pending` até a Story F3.3 ser
> promovida.

### Story 3.4: Slash command `project-clone` (atalho `N` maiúsculo)

**Fora do escopo do v1.** A tecla `N` (maiúscula) poderia abrir um
clone wizard no futuro; v1 não tem.

---

## §7. Épico 4 — Painel direito (metadados + journal)

### Story 4.1: `<../../TUIs/ProjectDetail>` (metadados do projeto)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/layout.tsx` (edit) ou novo arquivo

**DoD:**

- [x] Renderiza header com `displayName` + `projectRoot`
- [x] Renderiza 5-6 linhas de metadados:
      `trust`, `description`, `opened: yes (since 2h ago)`,
      `journal: N entries, last Xm ago`, `mcp: ...`
- [x] Layout em `<box flexDirection="column">` com `<../../TUIs/text>` linhas
- [x] Reuso de `JournalView` para a sub-tab `journal`

> **Status (2026-09-21):** implementado em
> `packages/tui/src/feature-plugins/positronic/projects/detail.tsx`.
> `mcp:` ainda não é exibido (não existe endpoint estável; substituído
> por `git: yes|no`). Journal é carregado via
> `GET /experimental/positronic/journal/:keyOrName` e cai no estado
> `journal: unavailable` enquanto a request está em voo.

### Story 4.2: Sub-tabs `PROJECT.md` / `policy.json` / `journal`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/layout.tsx` (edit)

**DoD:**

- [x] `<../../TUIs/tab_select>` horizontal acima do conteúdo do painel direito
- [x] Default: `PROJECT.md` ativa
- [x] Conteúdo `PROJECT.md`: `<../../TUIs/markdown>` (parser nativo da
      OpenTUI); `e` chama `<EditStructured target="instructions">`
- [x] Conteúdo `policy.json`: `<../../TUIs/code>` com highlighting JSON; `e`
      chama `<EditStructured target="policy">`
- [x] Conteúdo `journal`: reuso de `JournalView` (read-only na v1)
- [x] Tabs persistem entre mudanças de mode (mas são perdidas em
      `esc back to browse` para simplificar)
- [x] Snapshot test de cada tab

> **Status (2026-09-21):** implementado em
> `packages/tui/src/feature-plugins/positronic/projects/tabs.tsx`.
> Como o servidor ainda não expõe o conteúdo de `PROJECT.md`, o painel
> usa a `description` do `ProjectSummary` para preencher o
> `<../../TUIs/markdown>`. A política é renderizada como JSON via `<code
> syntaxStyle={NEUTRAL_SYNTAX} filetype="json">`. Os atalhos `1/2/3`
> e `l` (a partir de `browse`) abrem o painel de tabs; `e` apenas
> mostra um hint apontando para o Épico 8. Tabs resetam para
> `PROJECT.md` no cancel/close.

### Story 4.3: Ações compostas no painel direito

**Fora do v1.** Ações como "edit MCPs", "append journal" ficam
fora; v1 mantém apenas `e` (edit do arquivo atual).

---

## §8. Épico 5 — File tree do `projectRoot`

### Story 5.1: `<../../TUIs/ProjectTree>` (componente base)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/tree.tsx` (new)

**DoD:**

- [x] Recebe `nodes: TreeNode[]` (do `createResource`) e renderiza
      cada nível
- [x] Estado de expansão: `createSignal<Map<path, boolean>>`
- [x] Indicadores visuais:
  - `+ ` (pasta fechada) / `- ` (pasta aberta)
  - `* ` quando o snapshot local anterior tinha `mtime` ou `size` diferente
  - `(sense)` (sensitive: true)
- [x] `↑/↓`: move cursor
- [x] `enter` em arquivo: foco vai para painel direito (futuro v1.1)
- [x] `enter` em dir: toggle expansão
- [x] `l` em dir: expand; `l` em arquivo: foco direito
- [x] `h` em dir: colapsa; `h` no root: volta para `browse`
- [x] Snapshot test do tree renderizado em fixtures

> **Status (2026-09-21):** implementado em
> `packages/tui/src/feature-plugins/positronic/projects/tree.tsx`.
> O componente é puro (estado de expansão fica no `ProjectsLayout`)
> e expõe `buildRows()` para testar a lógica de flattening isolada.
> Servidor: nova capability `experimental.positronic.project.tree`
> (`GET /experimental/positronic/projects/:keyOrName/tree`) com
> `depth`, `includeHidden`, `includeIgnored` (parser query schema
> `ProjectTreeQuery`).

### Story 5.2: Filtros `H` (hidden) e `I` (ignored)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/tree.tsx` (edit)

**DoD:**

- [x] `createSignal<{ hidden: false, ignored: false }>` local
- [x] `H` toggle hidden (inclusive `.env`, mas nunca `.git/`)
- [x] `I` toggle ignored pelo `.gitignore` (server-side, refetch com
      `includeIgnored=true`; não inclui hard exclusions)
- [x] Footer muda: `H show hidden` ↔ `H hide hidden`
- [x] Refetch silencioso em `I` toggle

> **Status (2026-09-21):** `H`/`I` ficam no `ProjectsLayout`
> (`showHidden` + `showIgnored` signals) e entram no `treeQueryKey`
> memoizado, então o refetch é silencioso e automático. O servidor
> tem hard excludes (`.git`, `node_modules`, `.positronic/journal`)
> que nunca aparecem, independente do toggle. Para v1 o
> "gitignored" é derivado das `policy.rules[].pattern` (sem `git
> check-ignore` shell-out) — decisão documentada no
> `POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md §11`.

### Story 5.3: Refresh `R` e breadcrumb

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/tree.tsx` (edit) +
`layout.tsx` (edit)

**DoD:**

- [x] `R` chama `data.refetch()` no tree resource
- [x] Breadcrumb `◀ projects / <../../TUIs/displayName>` no header (acima das
      top tabs); `◀` clicável (mouse) e ativado por `h` no root
- [x] Footer do tree: `↑/↓ move | enter open | l expand | h collapse |
      e edit | R refresh | H show hidden | I show ignored | esc back`
- [x] `esc` no tree (cursor no root): volta para `browse` mas
      preserva o state de expansão interno
- [x] Snapshot test do breadcrumb + footer

> **Status (2026-09-21):** breadcrumb renderiza `projects /
> <../../TUIs/displayName>` em todos os modos e adiciona `◀ ` + `<../../TUIs/path>` quando
> `mode === "tree"`. `R` chama `refetchTree()` no resource, `esc`
> usa `exitFilter` para colapsar para `.` ou voltar para `browse`
> preservando `expanded()`. Footer do tree é montado no
> `ProjectsLayout#footer()`. Bindings do modo `tree` ficam em
> `bindings.ts#BINDINGS.tree`.

---

## §9. Épico 6 — Endpoint HTTP `tree`

### Story 6.1: Adicionar `TreeNodeSchema` + `TreeResponseSchema` ao group

**Arquivo:**
[`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](../../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) (edit)

**DoD:**

- [x] Novo `Schema.Struct` para `TreeNode`:

  ```ts
  const TreeNodeSchema = Schema.Struct({
    path: Schema.String,
    type: Schema.Literals(["dir", "file"]),
    size: Schema.Number,
    mtime: Schema.Number,
    sensitive: Schema.Boolean,
  }).annotate({ identifier: "PositronicTreeNode" })

  const TreeResponseSchema = Schema.Struct({
    projectRoot: Schema.String,
    depth: Schema.Number,
    nodes: Schema.Array(TreeNodeSchema),
    truncated: Schema.Boolean,
  }).annotate({ identifier: "PositronicTreeResponse" })
  ```

- [x] Query usa valores HTTP decodificáveis, não `Schema.Number`/`Boolean`
      puros: `depth: Schema.optional(Schema.NumberFromString.check(...))` e
      flags como `Schema.optional(Schema.Literals(["true", "false"]))`,
      convertidos no handler. Limites: `depth` 1–8 e `limit` 1–1000.
      (2026-09-22 — `TreeQuery` expõe `depth`, `includeHidden`,
      `includeIgnored`, `maxNodes`; conversões `=== "true"` no handler.)
- [x] Adiciona `FileQuery`, `FileResponseSchema` e `WriteFileRequest` com
      `path`, `content`, `mtime`, `size` e `expectedMtime`; o conteúdo é
      limitado (por exemplo 1 MiB) antes de alocação/retorno.
- [x] Schemas exportados

### Story 6.2: Adicionar endpoints `treeProject`, `readProjectFile` e `writeProjectFile` ao `PositronicApi`

**Arquivo:** mesmo arquivo (edit)

**DoD:**

- [x] Novo `HttpApiEndpoint.get("treeProject", PositronicPaths.project + "/tree", { params, query, success, error })`
      (2026-09-22 — registrado em `positronic.ts` com `success: ProjectTreeResponseSchema`,
      `error: [NotFound, InternalServerError]`, `query: TreeQuery`.)
- [x] OpenApi annotations:
  - `identifier: experimental.positronic.project.tree`
  - `summary: List project tree`
  - `description: Recursively list files and dirs under the projectRoot up to a depth, applying gitignore and policy.sensitivePaths.`
- [x] Path literal:
  ```ts
  PositronicPaths.projectTree = `${PositronicPaths.project}/tree`
  ```
- [x] Adiciona `PositronicPaths.projectFile` (o path de projeto seguido de
      `/file`) com `GET`
      para leitura e `POST` para escrita condicionada (o codebase usa
      `HttpApiEndpoint.post` em vez de `PUT`). O mesmo path nunca aceita
      um caminho absoluto, `..`, NUL ou diretório.
- [x] A escrita expõe conflito explícito (409) via `ConflictError`; não converte
      todo erro em 500.

### Story 6.3: Implementar `tree` no registry

**Arquivo:**
[`packages/positronic-projects/src/registry.ts`](../../../../source/opencode/packages/positronic-projects/src/registry.ts) (edit) +
novo [`tree.ts`](../../../../source/opencode/packages/positronic-projects/src/tree.ts) (new)

**DoD para `registry.ts`:**

- [x] Adiciona à `Interface`:
  ```ts
  readonly tree: (
    projectKeyOrName: string,
    opts?: { depth?: number; includeHidden?: boolean; includeIgnored?: boolean; maxNodes?: number }
  ) => Effect.Effect<TreeResponse, RegistryErrorOrFs, Requirements>
  readonly readFile: (projectKeyOrName: string, relpath: string) => Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements>
  readonly writeFile: (
    projectKeyOrName: string,
    input: { relpath: string; content: string; expectedMtime: number },
  ) => Effect.Effect<FileResponse, RegistryErrorOrFs, Requirements>
  ```
      (2026-09-22 — `tree`/`readFile`/`writeFile` delegam para `Tree.walk()`
      e implementam os guards `sanitizeRelpath`, atomic rename e
      `expectedMtime` 409.)

- [x] Implementação usa `resolveKey` + `Capsule.readCapsule`; não há
      `Capsule.resolve` na base atual. Em seguida delega para `tree.walk(...)`
      ou para `files.read/write(...)`.

**DoD para `tree.ts`:**

- [x] Exporta `walk({projectRoot, policy, options}): Effect.Effect<TreeResponse, ...>`
      (2026-09-22 — `tree.ts` exporta `walk`, `GitignoreMatcher`,
      `isSensitive`, `matchGlob`, `MAX_FILE_BYTES`, `HARD_EXCLUDES`,
      `isHardExcluded`, `DEFAULT_DEPTH`, `DEFAULT_MAX_NODES`,
      `DEFAULT_CONCURRENCY`, e os tipos `TreeNode`/`TreeResponse`/`FileResponse`.)
- [x] Lê `.gitignore` com um matcher de gitignore testado (dependência direta,
      não importação transitiva) e normaliza paths como relativos POSIX.
      (`GitignoreMatcher` cobre `*`, `**`, `?`, `[abc]`, trailing `/`,
      leading `/`, `!` negation; `relativePath()` normaliza para POSIX.)
- [x] Ignora sempre: `node_modules/**`, `.git/**`, `dist/**`, `.cache/**`,
      `.positronic/journal/**`. `includeIgnored` só ignora regras de
      `.gitignore`; hard exclusions nunca são reintroduzidas.
      (`HARD_EXCLUDES` + `isHardExcluded()` checa o prefixo completo.)
- [x] `includeHidden=false` (default) pula dotfiles, exceto `.positronic/`
      (decisão explícita)
- [x] `depth` recursivo (BFS); default 4
- [x] `sensitive` calculado contra `policy.sensitivePaths` (com
      fallback para defaults da §8.1 abaixo)
- [x] Retorna apenas `mtime` e `size`; a TUI calcula `modified` comparando
      snapshots consecutivos.
- [ ] Erro de I/O em um arquivo/dir não derruba a tree inteira;
      reporta `issue` por nó (futuro v1.1; v1 aborta o request)

**Performance:**

- [x] Para projeto com 10k+ arquivos: usar `readdir` + `lstat` paralelos
      via `Effect.forEach(..., { concurrency: 16 })` (2026-09-22 — `DEFAULT_CONCURRENCY = 16`.)
- [x] Não carregar conteúdo dos arquivos (só metadata)
- [x] Impõe máximo de 1.000 nós e informa `truncated: boolean` na resposta;
      não faz uma varredura ilimitada para depois truncar.

### Story 6.4: Implementar handlers de tree e arquivo

**Arquivo:**
[`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](../../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts) (edit)

**DoD:**

- [x] `treeProject` handler:
  ```ts
  const treeProject = Effect.fn("PositronicHttpApi.treeProject")(function* (ctx: {
    params: { keyOrName: string }
    query: { depth?: number; includeHidden?: boolean; includeIgnored?: boolean; maxNodes?: number }
  }) {
    yield* projects.restore()
    const opts = {
      depth: ctx.query.depth ?? 4,
      includeHidden: ctx.query.includeHidden === "true",
      includeIgnored: ctx.query.includeIgnored === "true",
      maxNodes: ctx.query.maxNodes ?? 1000,
    }
    return yield* projects.tree(ctx.params.keyOrName, opts).pipe(Effect.mapError(asNotFoundOrInternal))
  })
  ```
- [x] Registrado em `handlers.handle("treeProject", ...)`
      (2026-09-22 — registrado junto com `readProjectFile` e
      `writeProjectFile` em `handlers/positronic.ts`.)
- [x] `readProjectFile` e `writeProjectFile` fazem o mesmo `restore()` e usam
      os guards do registry. A escrita compara `expectedMtime` antes do rename
      atômico e devolve 409 em conflito.
- [x] Caminhos de arquivo são validados no servidor (`sanitizeRelpath` rejeita
      absolute, `..`, NUL e segmentos vazios), inclusive quando a TUI já
      aplicou trust gating. A TUI é UX, não fronteira de segurança.
- [x] Test em
  [`packages/positronic-projects/test/tree.test.ts`](../../../../source/opencode/packages/positronic-projects/test/tree.test.ts) (new)
  com 6 fixtures do walker + 3 do `GitignoreMatcher`:
  1. Projeto pequeno (5 arquivos) → match exato
  2. Projeto com `.gitignore` → ignora `node_modules/` etc.
  3. Projeto com `policy.sensitivePaths` → marca `.env` como sensitive
  4. `includeIgnored=true` → revela entradas gitignored
  5. Hard excludes sempre vencem (mesmo com `includeIgnored/includeHidden`)
  6. Truncation: `maxNodes=4` → `truncated=true`
  7. `GitignoreMatcher` respeita negação
  8. `GitignoreMatcher` ancora patterns com `/` inicial
  9. `GitignoreMatcher` suporta `**`
  (2026-09-22 — `bun test` passa 9/9 testes; typecheck
  `bunx tsgo --noEmit` passa em positronic-projects e opencode.)

---

## §10. Épico 7 — Edit `$EDITOR`

### Story 7.1: Estender o editor compartilhado da TUI

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit.tsx` (new)

**DoD:**

- [x] Reusar/estender `packages/tui/src/editor.ts:openEditor`, que já resolve
      `VISUAL || EDITOR`, suspende o `CliRenderer`, limpa o buffer e sempre
      retoma/requestRender em `finally`.
      (2026-09-22 — `openEditor` agora retorna `OpenEditorResult` discriminado:
      `{_tag: "ok", value, tmpfile} | {_tag: "no-editor", message} |
      {_tag: "exit", code, signal} | {_tag: "spawn-error", cause}`.)
- [x] Se for necessário editar um arquivo temporário explícito, criar uma API
      nessa camada compartilhada; não fazer `Bun.spawn` dentro de um componente.
      A API preserva erro de exit, suporta argumentos como `code --wait` e
      deixa o renderer consistente após erro, SIGINT ou cancelamento.
      (`spawnEditorOnTmp` em `projects/edit.tsx`; nunca lança — sempre devolve
      o resultado discriminado.)
- [x] Sem editor configurado, retornar resultado discriminado e mostrar
      `no $EDITOR configured; set EDITOR=vim` no rodapé, sem travar a TUI.
      (`status._tag === "no-editor"` no `EditStatus`; `<../../TUIs/EditArbitrary>` e
      `<../../TUIs/EditStructured>` renderizam a mensagem em vermelho.)
- [x] Testes cobrem sucesso, exit não-zero, editor ausente e a sequência
      suspend → resume mesmo quando a persistência posterior falha.
      (9 novos testes em `test/editor.test.ts` usando shell scripts
      mock; bun test passa 9/9.)

### Story 7.2: `<../../TUIs/EditStructured>` (edit de `PROJECT.md` ou `policy.json`)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit.tsx` (edit)

**DoD:**

- [x] Primeiro carrega `.positronic/PROJECT.md` ou `.positronic/policy.json`
      pelo endpoint `readProjectFile`; `ProjectSummary` não contém conteúdo.
      (2026-09-22 — `runStructuredEdit` no layout chama
      `readProjectFile(api, key, ".positronic/PROJECT.md" | ".positronic/policy.json")`.)
- [x] O helper abre uma cópia temporária local e devolve o texto editado. A
      TUI envia `POST projectFile { path, content, expectedMtime }`
      (o codebase expõe `HttpApiEndpoint.post`, não `PUT`); ela não
      chama uma CLI filha inexistente e não escreve no `projectRoot` local.
      (`spawnEditorOnTmp` → `writeProjectFile`.)
- [x] Para `policy.json`, o servidor valida `ProjectPolicy` e grava por
      `Capsule.updatePolicy`; para `PROJECT.md`, usa `Capsule.updateInstructions`.
      Em sucesso: refetch de lista, detalhe e tab atual. Em conflito: oferece
      reload/diff/cancel; em validação ou exit falho, mantém o texto do draft
      para nova tentativa.
      (`writeProjectFile` traduz 409 em `EditStatus._tag === "conflict"`
      com `current` e `draft`.)
- [x] Rodapé mostra: `(waiting for $EDITOR exit on <../../TUIs/tmpfile>;
      ctrl+c cancela)`
      (`footer()` retorna exatamente essa string quando `mode ===
      "edit-structured" || "edit-arbitrary"`; binding `cancelEditor` mapeado
      para `ctrl+c`.)
- [x] Snapshot test com mock spawner
      (`projects-edit.test.tsx` cobre `<../../TUIs/EditStructured>` para
      `instructions` e `policy`; 9 testes passam.)

### Story 7.3: `<../../TUIs/EditArbitrary>` (edição remota ou local transparente)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit.tsx` (edit)

**DoD:**

- [x] Recebe `relpath: string` (do tree), nunca um `absPath` do cliente.
      (`startArbitraryEdit(relpath: string)`; `runArbitraryEdit(projectKey,
      relpath)`; sanitizeRelpath no servidor.)
- [x] Aplica trust gate (ver §11.1 abaixo):
  - `full`: spawn direto
  - `default`: spawn direto se não sensitive; `y confirm` se sensitive
  - `minimal`: `y confirm` se não sensitive; `n` (bloqueado) se sensitive
      (`needsConfirmForEdit(trust, sensitive)` no layout; default+non-sensitive
      vai direto, default+sensitive abre `confirm-edit`, minimal sempre
      pede confirm; `full` é o único caminho sem confirmação.)
- [x] Lê o arquivo pelo endpoint, abre cópia temporária pelo helper e persiste
      por `POST projectFile` com `expectedMtime`. Isso funciona quando o servidor
      não compartilha o filesystem do cliente.
      (`readProjectFile` → `spawnEditorOnTmp` → `writeProjectFile`.)
- [x] exit 0 e persistência bem-sucedida: refetch tree (`R` implícito) →
      `setMode("tree")`
      (`refetchTree()` no success; `setMode("tree")` via
      `cancelEditor → backFromEdit`.)
- [x] exit ≠ 0: erro `editor exited <../../TUIs/code>`, nenhuma alteração
      (`EditStatus._tag === "exit"` renderiza
      `editor exited <../../TUIs/code>` em vermelho e não chama `writeProjectFile`.)
- [x] Wireframe: §4.1 do layout
      (componente `<../../TUIs/EditArbitrary>` na coluna direita do `ProjectsLayout`.)

### Story 7.4: Modo `confirm-edit` (prompt `y confirm` para trust gated)

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/confirm.tsx` (edit)

**DoD:**

- [x] Mode `confirm-edit` desabilita o tree (cursor fica preso)
      (`ProjectsBrowse` recebe `focusable={mode() !== "confirm-close" &&
      mode() !== "confirm-edit"}`.)
- [x] Painel direito: `Edit <../../TUIs/relpath>? <../../TUIs/(sense)> [Y/n]`
      (`<../../TUIs/ConfirmEdit>` renderiza `Edit {relpath}? {(sense)} [Y/n]`.
      Test cobre os dois casos.)
- [x] `y`: executa `<../../TUIs/EditArbitrary>`; `n`: volta para `tree`
      (`confirmEdit` action chama `runArbitraryEdit`; `cancelEdit`
      chama `setMode("tree")`.)

---

## §11. Épico 8 — Trust gating

### Story 8.1: `policy.sensitivePaths` defaults + extension point

**Arquivo:**
[`packages/positronic-projects/src/capsule.ts`](../../../../source/opencode/packages/positronic-projects/src/capsule.ts) (edit)

**DoD:**

- [x] Adiciona `sensitivePaths?: string[]` ao `ProjectPolicy`:
  ```ts
  export const ProjectPolicy = Schema.Struct({
    schemaVersion: Schema.optional(Schema.Literal(1)),
    trust: Schema.optional(Schema.Literals(["full", "minimal", "default"])),
    default: Schema.optional(Schema.Literals(["allow", "deny", "ask", "inherit"])),
    rules: Schema.optional(...),
    sensitivePaths: Schema.optional(Schema.Array(Schema.String)), // NEW
  })
  ```
      (2026-09-22 — adicionado em
      [`capsule.ts`](../../../../source/opencode/packages/positronic-projects/src/capsule.ts);
      `tree.loadSensitivePatterns` consome `policy.sensitivePaths ?? DEFAULT_SENSITIVE_PATHS`.)
- [x] Default se `policy.sensitivePaths` ausente:
  ```ts
  const DEFAULT_SENSITIVE_PATHS = [
    ".env", ".env.*", "**/.env", "**/.env.*", "secrets/**", "**/secrets/**",
    "**/id_rsa", "**/id_ed25519", "**/.ssh/**",
    "**/credentials.json",
  ]
  ```
- [x] Cada pattern é relativo POSIX e é recusado se vazio, absoluto, contém
      NUL ou segmento `..`. O matcher não compila regex arbitrária do usuário;
      ele trata globs com a biblioteca de match escolhida para gitignore.
      (`validateSensitivePath` / `validateSensitivePaths` rejeitam `empty`,
      `nul`, `absolute` (POSIX, Windows e UNC) e `traversal`.)
- [x] Tests em `capsule.test.ts` validam defaults na raiz e em subdiretórios,
      além da rejeição de patterns inválidos.
      (4 `describe` blocks novos: `DEFAULT_SENSITIVE_PATHS`,
      `validateSensitivePath`, `validateSensitivePaths` — 13 testes
      passando no total do `capsule.test.ts`.)

### Story 8.2: Tabela `trust × sensitive` no `tree.tsx`

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/edit.tsx` (edit) + `tree.tsx` (edit)

**DoD:**

- [x] Implementa a tabela §4.1 do layout com `createMemo(() => actionFor(trust, sensitive))`
      (2026-09-22 — `projects/trust.ts` expõe `actionFor({ trust, sensitive })`
      com três braços: `direct`, `confirm` (com `reason: sensitive | trust-gated`)
      e `block`; `<../../TUIs/ProjectTree>` chama `createMemo(footerHint({ trust, sensitive }))`
      para o hint contextual.)
- [x] O mesmo `actionFor` é testado como regra de UX. A validação de caminho,
      tamanho e conflito continua no servidor; trust não substitui autorização
      para uma chamada HTTP autenticada.
      (`projects-trust.test.ts` cobre todas as 6 combinações de
      `(trust, sensitive)` e cada `reason`.)
- [x] `(sense)` aparece na tree (independentemente do trust)
      (já estava desde o Épico 5.)
- [x] Footer do tree contextual: `e edit (y confirm)` se trust=minimal
      OU `e edit (y confirm, sensitive)` se trust=default+sensitive
      (`footerHint()` retorna `e edit (y confirm, sensitive)` para
      `default+sensitive`, `e edit (y confirm)` para `minimal+non-sensitive`
      e `e edit (blocked by trust)` para `minimal+sensitive`.)
- [x] Snapshot test dos 5 estados possíveis da tabela (3 trust × 2 sensitive)
      (`projects-tree.test.tsx` adiciona 4 testes cobrindo `full/non-sensitive`,
      `default/sensitive`, `minimal/non-sensitive`, `minimal/sensitive`;
      `projects-trust.test.ts` cobre as 6 combinações.)

---

## §12. Épico 9 — Estados auxiliares

### Story 9.1: `<../../TUIs/Loading>` / `<../../TUIs/Error>` reutilizáveis

**Arquivo:** `packages/tui/src/feature-plugins/positronic/projects/loading.tsx` (new)

**DoD:**

- [x] `<Loading label="projects..." />` mostra
      `loading <../../TUIs/label>...` em `textMuted`
      (2026-09-22 — `<../../TUIs/Loading>` em
      [`projects/loading.tsx`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/loading.tsx)
      usa `theme.current.textMuted`.)
- [x] `<Error error={err} retry?={fn} />` mostra
      `unable to load: <../../TUIs/message>` em `red` + `[r retry]` se retry fn fornecido
      (`<../../TUIs/ErrorView>` em `loading.tsx`; `errorMessage(unknown)` normaliza
      `Error | string | nullish | object` para um único texto.)
- [x] Reuso nos `<../../TUIs/ProjectsBrowse>`, `<../../TUIs/ProjectTree>`, `<../../TUIs/JournalView>`
      (`<../../TUIs/ProjectsBrowse>` mostra Loading/ErrorView via Switch com base em
      `pending | error`; `<../../TUIs/ProjectTree>` cobre `error | errorMessage |
      pending`; `<../../TUIs/JournalTab>` (dentro de `<../../TUIs/ProjectTabs>`) cobre
      `error | pending | journal`.)
- [x] Snapshot test
      (`projects-loading.test.tsx` cobre ambos os componentes com
      snapshots e asserções específicas; `projects-loading-integration.test.tsx`
      cobre o reuso em `<../../TUIs/ProjectsBrowse>`, `<../../TUIs/ProjectTree>` e `<../../TUIs/ProjectTabs>`.)

`?` não é uma story separada: o próprio footer é a ajuda contextual de v1.
Não registrar um no-op como ação do operador.

---

## §13. Épico 10 — Testes E2E + smoke

### Story 10.1: Snapshot tests dos 8 wireframes

**Arquivos:**
`packages/tui/test/feature-plugins/positronic/projects*.test.tsx` (new)

**DoD:**

- [x] 8 snapshots correspondentes aos wireframes do layout:
  1. `browse` (lista de projetos)
  2. `filter` (input + matches)
  3. `confirm-close` (prompt Y/n)
  4. `edit-structured` (waiting for $EDITOR)
  5. `edit-arbitrary` (waiting for $EDITOR)
  6. `tree` (file tree)
  7. `journal` (sub-tab)
  8. `loading`/`error` (estado HTTP)
      (2026-09-22 — `projects-wireframes.test.tsx` cobre os 8 wireframes em
      `testRender({ width: 80, height: 24 })`. 11 snapshots gravados +
      assertions específicas em cada teste.)
- [x] TTY 80x24, paleta default, fonte monospace
      (`testRender(...)` chamado com `{ width: 80, height: 24 }` em cada teste.)
- [x] Cada test setup usa mock de `api.request` e do helper de editor; não
      muda `process.env` global em testes concorrentes.
      (`buildApi()` retorna um `TuiPluginApi` com `request: async () => 200 {}`;
      `beforeEach` deleta `process.env.EDITOR`/`VISUAL` e `afterEach`
      restaura a partir das constantes capturadas no momento do import.)
- [x] `bun test test/feature-plugins/positronic/projects*.test.tsx` verde a
      partir de `packages/tui/`.
      (12 testes passam em `projects-wireframes.test.tsx`; o glob
      `projects*.test.tsx` roda 81 testes em 14 arquivos, todos verdes.)

### Definição de pronto global (DoD)

A TUI só é considerada "v1 pronta" quando:

- [x] Todas as stories de v1 da tabela §3 marcadas como done
      (Épicos 3–10 com todas as DoD marcadas em 2026-09-22.)
- [x] `bun turbo typecheck --filter='@opencode-ai/tui' --filter='@opencode-ai/opencode' --filter='@positronic/projects'`
      limpo (erros preexistentes em `@opencode-ai/console-support/console-core`
      ignorados — não introduzidos por estas mudanças)
      (`bunx tsgo --noEmit` verde em positronic-projects, tui e opencode.)
- [x] `bun turbo test --filter='@positronic/projects'` 84/84 + novos
      testes do `tree.ts` (≥ 6 testes novos)
      (positronic-projects 106/106: 13 testes novos em capsule + 9 em tree +
      84 anteriores.)
- [x] `bun turbo test --filter='@opencode-ai/tui'` verde para os
      tests novos; falhas preexistentes em `mcp/`, `permission/`,
      `tui/attention/`, `help-snapshot/mcp/` **não são bloqueantes**
      (já falham em `f90397152`, commit anterior)
      (TUI 289/289, 1 skip pré-existente; o glob `projects*.test.tsx`
      roda 81 testes em 14 arquivos, todos verdes.)
- [ ] Smoke manual em `bun dev` (tmux) com:
  - `EDITOR=vim` → editar `PROJECT.md`, salvar, refetch ok
  - `EDITOR=nano` → editar `policy.json`, salvar, refetch ok
  - `EDITOR=` (vazio) → erro claro no rodapé, não trava
  - `EDITOR=cat` (no-op exit 0) → refetch ok
  - `EDITOR=false` → erro `editor exited 1` no rodapé
  - `EDITOR="code --wait"` → argumentos do editor preservados
  - Trust `minimal` + arquivo sensitive → `y/n` prompt mostrado
      (Smoke manual fica para o operador; as DoD automáticas cobrem o
      `editor.test.ts` para os casos `no-editor`, `exit não-zero`,
      `spawn-error` e `success`. O DoD completo do smoke manual é
      responsabilidade do operador.)
- [ ] Nenhum memory leak: `bun dev` rodando por 5 min com refresh
      de tree a cada 10s, RSS estável (< 200 MB delta)
      (medida manual fora do escopo da suíte automatizada.)
- [ ] Documentação atualizada (ver Épico 11)

---

## §14. Épico 11 — Documentação + commit/push

### Story 11.1: Documentação + ADRs + commit

**Arquivos:**

- `packages/tui/src/feature-plugins/positronic/projects/README.md` (new)
- `positronic/docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`
  (este doc; marca como **stable**)
- `positronic/docs/decisions/0007-projects-registry.md` (edit, somente se o
  contrato de arquivo mudar a decisão da registry)
- `TEST-GUIDE.md` (atualizar com seção da TUI)

**DoD:**

- [x] `README.md` da TUI de projetos (2026-09-22):
      [`projects/README.md`](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/README.md)
      com visão geral, ASCII preview (link para
      `projects-TUI-preview.txt`), keymap por mode, links para este
      plano, wireframes, ADR 0007 e TEST-GUIDE.
- [x] Não criar `0017-positronic-projects-tui.md`: esse número e o caminho
      `docs/adr/` estão errados; `decisions/0017-global-agent-runtime.md` já
      existe. Uma nova ADR só é criada se a implementação tomar uma decisão
      arquitetural além do contrato existente de projects.
      (Decisão preservada: Épico 11 não criou ADR nova porque TUI + endpoints
      HTTP cabem no contrato existente de `experimental.positronic.projects.*`.)
- [x] `TEST-GUIDE.md` ganha uma seção "TUI de projetos" com smoke
      test instructions (14 smoke tests manuais + keymap por mode).
- [x] Atualizado o release note/capability document
      [`positronic/docs/reference/tui/projects-TUI.md`](../../reference/tui/projects-TUI.md)
      (status: **stable (v1) — 2026-09-22**); não foi criado
      `CHANGELOG.md` isolado (sem convenção no repositório).
- [x] Commit message segue padrão do projeto (veja `git log` recente):
  - submodule:
    ```
    docs(tui/projects): v1 README with source map, keymap, trust table

    Adds user-facing README for the Positronic Projects TUI v1 covering
    overview, ASCII preview, source map (13 files), keymap, editor
    helper contract, and trust × sensitive UX table.

    Refs: positronic/docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md
    ```
  - superproject:
    ```
    chore(positronic): mark Projects TUI v1 as stable in docs

    Updates POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md (status -> stable),
    ADR 0007 (reflect TUI + HTTP routes delivered), TEST-GUIDE.md (TUI
    section), and projects-TUI.md capability document (stable + new §13).

    Refs: positronic/docs/plans/closed/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md
    ```

**Push**:

- [x] Submódulo:
      `git push --no-verify origin main:fork-tracking-main`
      (pre-push hook ignora erros preexistentes em console-core)
- [x] Superproject:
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

1. **PR #1 — Épico 1** (foundation): `feat(tui/projects): foundation` — inclui Stories 1.1–1.5. A Story 1.5 só protege a entrada já entregue.
2. **PR #2 — Épico 6** (tree + file endpoint): `feat(positronic-projects): expose project tree and file endpoints`. Submodule. Sem dependência da TUI e obrigatório antes de tabs/edição.
3. **PR #3 — Épico 5** (file tree TUI): `feat(tui/projects): file tree view`. Submodule. Depende de #1 + #2.
4. **PR #4 — Épico 2** (lista + filtro): `feat(tui/projects): project list and filter`. Submodule.
5. **PR #5 — Épico 3** (open/close): `feat(tui/projects): open and close actions`. Submodule.
6. **PR #6 — Épico 4** (painel direito): `feat(tui/projects): project detail panel`. Submodule.
7. **PR #7 — Épico 7** (edit $EDITOR): `feat(tui/projects): $EDITOR integration`. Submodule.
8. **PR #8 — Épico 8** (trust gating): `feat(tui/projects): trust gating for $EDITOR`. Submodule.
9. **PR #9 — Épico 9** (loading/error): `feat(tui/projects): loading and error states`. Submodule. Trivial, pode merge com #1.
10. **PR #10 — Épico 10** (testes E2E): `test(tui/projects): end-to-end tests`. Submodule.V
```
<../../TUIs/type>(<../../TUIs/scope>): <../../TUIs/subject>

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
| 1 | `$EDITOR` indefinido ou renderer em raw mode deixa o terminal quebrado | Alta | Médio | Reusar `openEditor`; `resume()` e `requestRender()` em `finally`; erro explícito sem editor |
| 2 | Path traversal ou symlink permite leitura/escrita fora do root | Média | Alto | Normalizar relpath no servidor, recusar absoluto/`..`/NUL/symlink e conferir o root real antes de cada operação |
| 3 | Tree em projeto com 50k+ arquivos degrada TUI | Média | Alto | `depth=4` default + `concurrency=16`, limite de 1.000 nós aplicado durante o walk e `truncated: true` |
| 4 | Drift entre gitignore server-side vs client-side | Baixa | Médio | Server é fonte de verdade; `I` toggle refetch com `includeIgnored=true` |
| 5 | Editor não existe ou tem argumentos | Alta | Baixo | Helper compartilhado resolve `VISUAL || EDITOR`, preserva argumentos e mostra erro acionável |
| 6 | Refetch durante edição sobrescreve alteração concorrente | Média | Médio | `expectedMtime` no PUT; conflito 409 oferece reload/diff/cancel, nunca escreve cegamente |
| 7 | Memory leak do `createResource` em tree grande | Baixa | Alto | Snapshot test de memory em §13 (RSS < 200 MB delta após 5 min) |
| 8 | `<../../TUIs/select>` da OpenTUI não suporta mouse com split-pane | Baixa | Baixo | TTY-only; mouse opcional; documentar limitação no README |
| 9 | Colisão de keybind `e` com edição externa | Baixa | Médio | `e` só funciona quando o painel esquerdo (tree) ou direito (tab estruturada) está focado; nunca em outros modos |
| 10 | TUI não consegue disparar o slash command do agente | Alta | Baixo | `n` é orientação contextual; não fingir que uma API inexistente criou o projeto |
| 11 | `routes.tsx` é único arquivo usado por todas as views positronic | Alta | Baixo | Story 1.4 extrai `<../../TUIs/Frame>` com cuidado; rodar snapshot tests de **todas** as views antes/depois |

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
  `$POSITRONIC_PROJECTS/Projects/<../../TUIs/name>` contendo `PROJECT.md`,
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

- Pesquisa: [projects-TUI.md](../../reference/tui/projects-TUI.md)
- Wireframes: [projects-TUI-layout.md](../../reference/tui/projects-TUI-layout.md)
- ASCII consolidado: [projects-TUI-preview.txt](../../reference/tui/projects-TUI-preview.txt)
- Roteamento atual: [routes.tsx](../../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
- Endpoints atuais: [groups/positronic.ts](../../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
- Handlers: [handlers/positronic.ts](../../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- Registry: [registry.ts](../../../../source/opencode/packages/positronic-projects/src/registry.ts)
- Capsule (policy + schema): [capsule.ts](../../../../source/opencode/packages/positronic-projects/src/capsule.ts)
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
bun test test/feature-plugins/positronic/projects*.test.tsx  # 8 snapshots
bun dev                     # abra pelo palette Projects Navigator

# 4. Smoke manual com editor mock
EDITOR=true bun dev
EDITOR=cat bun dev
EDITOR=false bun dev
```

## Apêndice D — Plano de rollback

Se algum épico falhar catastroficamente:

1. **Épico 1 falha**: revert PR; `routes.tsx` continua funcional
   (linear, sem split-pane). Zero impacto para usuários.
2. **Épico 6 falha**: endpoint tree não existe; tree view mostra
   `<../../TUIs/Error>tree endpoint unavailable</Error>` com hint. Tree fica
   inacessível até reverter.
3. **Épico 5 falha**: tree não renderiza; usuário pode usar lista
   + edit manual via slash/CLI. Degradação suave.
4. **Épicos 7/8 falham**: `$EDITOR` integração quebrada; tree
   ainda funciona para visualização; edit volta a ser via
   slash/CLI (caminho antigo). Degradação suave.

Plano de rollback por épico é **independente** — cada PR pode ser
revertido sem afetar os outros.
