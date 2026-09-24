# POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN

> **Status:** rascunho v2 — detalhamento granular das ações (aguardando aprovação).
> **Date:** 2026-09-24
> **Owner:** `@positronic/goal` + `@opencode-ai/tui`
> **Capability namespace:** `experimental.positronic.goal.*` (sem mudança) + novo slash command `/goal-workshop` + entrada TUI `/goal-workshop`.
> **ADRs vigentes:**
> [0009 — Goals](../decisions/0009-goals.md),
> [0013 — Skills Workshop](../decisions/0013-skill-workshop.md) (referência de processo),
> [0018 — Skill management](../decisions/0018-skill-management.md) (referência de processo).
> **Capability documents:**
> [`goal.md`](../capabilities/goal.md) (preservado; regenerar somente se o contrato de capability mudar).
> **Planos irmãos:**
> - [`POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md) (concluído em 2026-09-24; referência visual obrigatória para `Frame`, `chrome`, `Card`, `SectionHeader`, `KeyChip`, paleta, responsividade).
> - [`POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md) (referência de processo).
> **Entry points propostos:**
> - `/goal` — slash canônico da **Positronic** para **criar** (ou editar) a tarefa persistente da sessão atual; aceita `<objective>` cru; sem argumentos instrui o operador a abrir `/goal-workshop`.
> - `/goal-workshop` — slash canônico que abre a TUI navegável de goals (STATUS, LIFECYCLE, HISTORY, META).

---

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Refatorar a família `/goal` separando dois papéis: (1) **criar/editar** objetivo via conversa; (2) **gerenciar** lifecycle/inspect via TUI `/goal-workshop`, análoga a `/skill-workshop`. |
| **Mudança do `/goal`** | Template encolhe; só fala de criar/editar. Texto vazio redireciona explicitamente para `/goal-workshop`. |
| **Nova entry point da TUI** | **`/goal-workshop`** registrada em [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx); keybind `Ctrl+Shift+G`; título da palette `Open Goal Workshop`. |
| **Escopo v1** | Layout split-pane (skills-style): lista de goals escopadas pela `sessionID` recebida como `route.params.sessionID`; detail com 4 sub-tabs (`STATUS`/`LIFECYCLE`/`HISTORY`/`META`). |
| **Fora do v1** | Edição inline do objective na TUI; multi-session/multi-project listing; endpoints HTTP de lifecycle (F3.2); `recordUsage` (F1.8). |
| **Capabilities HTTP** | **0 nova** em v1. TUI faz apenas `GET`. Mutações (`pause/resume/clear`) via helper local que executa `opencode goal …` (helper reutilizável). |
| **Capabilities CLI** | **+1** sub-comando: `opencode goal edit`. |
| **Pacotes tocados** | `packages/tui` (novo `feature-plugins/positronic/goals/`); `packages/opencode` (template `/goal`, namespace `Positronic`, nova rota TUI, novo sub-comando CLI `goal edit`, helper local). `packages/positronic-goal` inalterado. |
| **Riscos principais** | (1) colisão `/goal` ↔ `/goal-workshop`; (2) `sessionID` ausente; (3) regressão visual em `/projects-navigator`; (4) bypass acidental de `complete`/`block`; (5) helper local falhar silenciosamente. |
| **ADR requerida?** | **Não** — extensão semântica da ADR 0009. |

### §0.1 Baseline confirmado (auditoria anterior)

1. Template `/goal` tem **5 sub-comandos narrativos** sem fio determinístico até `Goal.Service`. Mantemos apenas **2** (`<objective>` para criar/editar; vazio → redireciona).
2. CLI `opencode goal` tem `create|status|pause|resume|clear`; **falta `edit`** (capability existe).
3. HTTP só tem `GET /experimental/positronic/goal/:sessionID`. TUI consome esse endpoint e delega mutações para o helper local.
4. `<GoalView>` em [`routes.tsx#L95-L133`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L95-L133) — read-only flat. **Removido** e substituído por `<GoalWorkshopLayout>`.
5. Pequena inconsistência do `block reason` (validação atrás da checagem de status) já foi corrigida em commit anterior — não retocada aqui.

### §0.2 Diferenças estruturais vs Skills Navigator

| Skills Navigator | Goal Workshop | Por que difere |
|---|---|---|
| 3 coleções (staging, global, local) | **1 coleção** (goals, escopadas por `sessionID`) | Goals são session-scoped. |
| `SKILL.md` + YAML frontmatter | Apenas `objective` + `progress` + `lifecycle` | Goals são tuplas de estado, sem documento. |
| Edição via `$EDITOR` | Edição via `/goal <objective>` (não na TUI) | Edição de goal é conversacional. |
| Aprovação typed-phrase por escopo | Confirmação `Card tone` por lifecycle; `clear` com rm-I | Goals não são "globais do host". |
| Filter live + 3 tabs primárias | Sem filter; 4 sub-tabs | Cardinalidade baixa (≤ dezenas). |

---

## §1. Pré-requisitos

Verificar antes de começar a implementar:

- [ ] Bun >= 1.2 (`bun --version`)
- [ ] Submódulo `source/opencode/` em dia: `git submodule update --init --recursive`
- [ ] Working tree limpo no submódulo (`git status --short`)
- [ ] `./positronic/scripts/positronic-typecheck.sh` verde (gate por épico)
- [ ] `bun test source/opencode/packages/positronic-goal` verde
- [ ] Leitura completa de:
  - `POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md`
  - `POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`
  - `ADR-0009-goals.md`
  - `packages/positronic-goal/src/{service,store,schema,paths}.ts`
  - `packages/opencode/src/command/template/positronic/goal.txt`
  - `packages/opencode/src/cli/cmd/positronic-goal.ts`
  - `packages/tui/src/feature-plugins/positronic/{routes.tsx, projects/frame.tsx, projects/chrome.tsx, skills/layout.tsx, skills/tabs.tsx, skills/browse.tsx}`

---

## §2. Arquitetura proposta

### §2.1 Árvore de arquivos (após implementação)

```text
source/opencode/packages/
├── tui/
│   └── src/feature-plugins/positronic/
│       ├── routes.tsx                              [edit]  remover GoalView; adicionar "goal-workshop"
│       ├── goals/                                  [new]   espelha skills/ em forma reduzida
│       │   ├── README.md                           [new]
│       │   ├── actions.ts                          [new]   actionFor(goal, op) → ActionResult
│       │   ├── bindings.ts                         [new]   keymap + GoalBindingActions
│       │   ├── browse.tsx                          [new]   lista de goals (uma row por goal)
│       │   ├── chrome.tsx                          [new]   GoalLifecycleBadge (reusa Card do projects/chrome)
│       │   ├── confirm.tsx                         [new]   ConfirmPause / ConfirmResume / ConfirmClear
│       │   ├── detail.tsx                          [new]   <GoalDetail> com 4 sub-tabs
│       │   ├── layout.tsx                          [new]   estado canônico + fetch + ações
│       │   ├── loading.tsx                         [new]   Loading + ErrorView
│       │   ├── tabs.tsx                            [new]   <GoalDetailTabs> STATUS/LIFECYCLE/HISTORY/META
│       │   ├── types.ts                            [new]   Mode, Pane, DetailTab, ConfirmationIntent
│       │   └── tests/                              [new]   goals-{wireframes,actions,keymap,http}.test.tsx
│       ├── projects/frame.tsx                      [reuse, sem cópia]
│       └── projects/chrome.tsx                     [reuse, sem cópia]
└── opencode/
    └── src/
        ├── cli/cmd/positronic-goal.ts              [edit]  +PositronicGoalEditCommand
        ├── effect/goal-helper.ts                   [new]   runGoal(action, ...) via shell exec
        ├── command/
        │   ├── index.ts                            [edit]  +Positronic.GOAL_WORKSHOP no namespace
        │   └── template/positronic/goal.txt        [edit]  encolher; redirecionar vazio → /goal-workshop
        └── tui/feature-plugins/positronic/routes.tsx     [edit]  ver packages/tui acima (mesmo arquivo)
```

### §2.2 Diagrama de estado

```text
                      /goal <objective>
                              │
                              ▼
                 ┌─── sub-agent (LLM) ───┐
                 │ resolve sessionID     │
                 │ resolve project       │
                 │ goals.read(sessionID) │
                 └────────────┬──────────┘
                              │
              ┌─ non-terminal? ┤
              ▼                ▼
        goals.edit     goals.create
              │                │
              └────────┬───────┘
                       ▼
                  report to operator

                   /goal-workshop
                       │
                       ▼
              GoalWorkshopLayout
                       │
        ┌──────────────┴──────────────┐
        │                             │
     pane=list                    pane=detail
        │                             │
   GoalBrowse                  GoalDetail (STATUS|LIFECYCLE|HISTORY|META)
        │
   mode overlay:
   ├─ confirm-pause
   ├─ confirm-resume
   ├─ confirm-clear
   ├─ filter
   └─ help
```

Tipos concretos (em `goals/types.ts`):

```ts
export type Mode =
  | "browse"
  | "filter"
  | "confirm-pause"
  | "confirm-resume"
  | "confirm-clear"
  | "help"

export type Pane = "list" | "detail"
export type DetailTab = "status" | "lifecycle" | "history" | "meta"

export type GoalConfirmationIntent =
  | { readonly kind: "pause"; readonly goal: GoalSummary; readonly reason?: string }
  | { readonly kind: "resume"; readonly goal: GoalSummary }
  | { readonly kind: "clear"; readonly goal: GoalSummary }
```

> **Decisão explícita:** `complete` e `block` permanecem **agent-only**. A TUI **não** expõe essas ações. Isto impede bypass acidental do mecanismo de evidence (ADR 0009 §"Completion evidence"). Se uma goal aparece como `blocked`, a única ação disponível é `Resume` → `active`.

### §2.3 Action table (seção §3.3 do Épico 3 detalha)

```ts
export function actionFor(goal: GoalSummary, op: GoalOp): ActionResult
```

Cobertura obrigatória:

| Status      | pause | resume | clear |
|-------------|:-----:|:------:|:-----:|
| `active`    | confirm | direct (no-op) | confirm |
| `paused`    | direct (no-op) | confirm | confirm |
| `blocked`   | direct (no-op) | confirm | confirm |
| `budget_limited` | direct (no-op) | confirm | confirm |
| `complete`  | direct (no-op) | direct (no-op) | confirm (com aviso "goal already complete") |

`complete`/`block` não aparecem na enum `GoalOp`. Se chamados via binding desconhecido, `actionFor` retorna `{ kind: "direct" }` (no-op silencioso).

### §2.4 Helper local (`packages/opencode/src/effect/goal-helper.ts`)

A TUI **não** fala HTTP direto com servidor inexistente. Cria-se um helper:

```ts
// packages/opencode/src/effect/goal-helper.ts
import { Effect } from "effect"
import { Process } from "@effect/platform"

export const runGoalCli = Effect.fn("Opencode.runGoalCli")(function* (action: "pause" | "resume" | "clear", args: { session: string; reason?: string }) {
  const process = yield* Process.Process
  const argv = (() => {
    switch (action) {
      case "pause": return ["goal", "pause", "--session", args.session, ...(args.reason ? ["--reason", args.reason] : [])]
      case "resume": return ["goal", "resume", "--session", args.session]
      case "clear": return ["goal", "clear", "--session", args.session]
    }
  })()
  const exit = yield* process.exitCode(argv, { cwd: process.cwd })
  if (exit !== 0) return yield* Effect.fail(new Error(`opencode goal ${action} exited ${exit}`))
})
```

A TUI importa este helper e o invoca em modo confirm-pause/resume/clear. Quando F3.2 introduzir endpoints HTTP, **basta substituir o helper por uma chamada HTTP** — o contrato `Effect.fn` se mantém.

### §2.5 Estrutura visual (proposta)

```text
┌──────────────────────────────────────────────────────────────────┐
│ ❮ Goal Workshop › STATUS · ses_abc          [? help · esc close] │
├──────────────────────────────┬───────────────────────────────────┤
│ ▸ SESSIONS (1)               │ STATUS  LIFECYCLE  HISTORY  META  │
│ ────────────────────────────│ ─────────────────────────────────  │
│ ┃ ~ ses_abc                  │ ┃ OBJECTIVE                        │
│    Ship the verified release │ ┃   Ship the verified release.     │
│    active · 12 turns · 4.2k  │ │                                   │
│                              │ ┃ BUDGET                           │
│                              │ ┃   turns 12/25  · tokens 4.2k/200k│
│                              │ ┃   no-progress 0                  │
│                              │ │                                   │
│                              │ ┃ LIFECYCLE                         │
│                              │ ┃   active (since 12 min ago)      │
├──────────────────────────────┴───────────────────────────────────┤
│ goal · 1 session   list focus   ↵ inspect · p pause · r resume · c clear · ? help│
└──────────────────────────────────────────────────────────────────┘
```

- Largura de navegação idêntica ao Skills Navigator (§2.6).
- Footer contextual (§2.7).

### §2.6 Largura de navegação

| Largura terminal | Coluna esquerda |
|---|---|
| `>= 100` | 42 (limites 34–48) |
| `80–99` | 34 (descrições truncadas) |
| `< 80` | modo compacto: pane focada |

### §2.7 Footer contextual

| Modo/pane | Conteúdo |
|---|---|
| `list` | `goal · 1 session   list focus   ↵ inspect · p pause · r resume · c clear · ? help` |
| `detail` | `status · ses_abc   detail focus   esc back · p pause · r resume · c clear` |
| `confirm-pause` | `return confirm · esc cancel` |
| `confirm-resume` | `return confirm · esc cancel` |
| `confirm-clear` | `type sessionID · return clear · esc cancel` |
| `filter` | `type to filter · esc clear` |
| `help` | `esc/? close help` |

### §2.8 `/goal` reescrito (template encolhido)

Substituir conteúdo de [`packages/opencode/src/command/template/positronic/goal.txt`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/command/template/positronic/goal.txt) por:

```text
/goal $ARGUMENTS

The operator invoked `/goal`. This is the operator-directed entry point
for **creating or editing** the durable session goal. The active goal is
injected into the system context whenever it exists.

Lifecycle, inspection, and clearing are operator-facing actions in the
`/goal-workshop` TUI and through `opencode goal {pause,resume,clear,status}`.

Interpret `$ARGUMENTS`:

- Empty / whitespace only: acknowledge the no-op, recommend the operator
  open `/goal-workshop` (or run `opencode goal status --session <id>`).
  Do NOT silently leave the message unanswered.
- Non-empty text: this is the next objective for the active session.
  Resolve the active sessionID and project first. Then:
  - If a non-terminal goal already exists for the session, call
    `experimental.positronic.goal.edit` to replace the objective while
    preserving lifecycle, budget, and progress.
  - Otherwise call `experimental.positronic.goal.create`.

Only creation and edit are exposed through `/goal`. The agent must
never complete or block a goal in prose: call
`experimental.positronic.goal.complete` with `[goal:evidence]` containing
a non-empty summary, criterion evidence, checks, and changed files.
If external work prevents progress, use `experimental.positronic.goal.block`
with a concrete blocker.
```

### §2.9 CLI `opencode goal edit`

Adicionar em [`positronic-goal.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts):

```ts
export const PositronicGoalEditCommand = effectCmd({
  command: "edit <project>",
  describe: "replace the objective of the active session goal",
  instance: false,
  builder: (yargs) =>
    yargs
      .positional("project", { type: "string", demandOption: true })
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("objective", { alias: "o", type: "string", demandOption: true, describe: "new goal objective" }),
  handler: Effect.fn("Cli.positronic.goal.edit")(function* (args) {
    const goal = yield* withCliError(
      Effect.gen(function* () {
        const service = yield* Goal.Service
        return yield* service.edit(args.session as string, args.objective as string)
      }),
    )
    UI.println(UI.Style.TEXT_SUCCESS_BOLD + `edited goal for ${goal.sessionID}` + UI.Style.TEXT_NORMAL)
    console.log(formatGoal(goal))
  }),
})
```

E adicionar `.command(PositronicGoalEditCommand)` em `PositronicGoalCommand.builder`.

### §2.10 Positronic namespace

Em [`packages/opencode/src/command/index.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/command/index.ts):

```ts
export const Positronic = {
  PROJECTS: "projects",
  PROJECTS_NAVIGATOR: "projects-navigator",
  PROJECTS_LIST: "projects-list",
  PROJECT_OPEN: "project-open",
  PROJECT_CLOSE: "project-close",
  PROJECT_CREATE: "project-create",
  PROJECT_DELETE: "project-delete",
  PROJECT_CLONE: "projects-clone",
  JOURNAL: "journal",
  JOURNAL_ADD: "journal-add",
  GOAL: "goal",
  GOAL_WORKSHOP: "goal-workshop",        // [new]
  SCHEDULE_ADD: "schedule-add",
  SCHEDULE_LIST: "schedule-list",
  SCHEDULE_PAUSE: "schedule-pause",
  SCHEDULE: "schedule",
  AGENT: "agent",
  SKILL_LIST: "skill-list",
  SKILL_SHOW: "skill-show",
  SKILL_CREATE: "skill-create",
  SKILL_EDIT: "skill-edit",
  SKILL_DELETE: "skill-delete",
}
```

E o registro:

```ts
commands[Positronic.GOAL_WORKSHOP] = {
  name: Positronic.GOAL_WORKSHOP,
  description: "open the goal workshop to inspect, pause, resume, or clear goals",
  source: "command",
  template: "/goal-workshop is a TUI route. The command dispatcher opens the route directly; no agent context is invoked.",
  hints: ["open", "inspect"],
}
```

### §2.11 Routes TUI

Em [`packages/tui/src/feature-plugins/positronic/routes.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx):

1. `ROUTES`: adicionar `"goal-workshop"`.
2. Remover `function GoalView(props)` e o tipo `GoalResponse`.
3. Adicionar `<Match when={props.route === "goal-workshop"}><GoalWorkshopLayout api={props.api} /></Match>`.
4. Keybind layer: incluir `"positronic.goal-workshop.open"`; default `Ctrl+Shift+G` (configurável via `tuiConfig.keybinds.gather("positronic.routes", [...])`).
5. `slashName: "goal-workshop"` e `title: "Open Goal Workshop"`.
6. `run()` navega para `"goal-workshop"` passando `sessionID`, **não** mais para `"goal"`.
7. Substituir a entrada `"goal"` por `"goal-workshop"` na `keybinds.gather` para que `Ctrl+Shift+G` não colida com a keybind do `goal` legado (se ela ainda existir).
8. (Opcional, dec.) Manter `"goal"` em `ROUTES` re-roteando para `goal-workshop`: `<Match when={props.route === "goal"}><GoalWorkshopLayout api={props.api} /></Match>`. **Recomendação:** manter `"goal"` em `ROUTES` apenas como alias de `"goal-workshop"` no V1, removendo-o na v2.

---

## §3. Épicos — ações atômicas

Cada épico é uma sequência de **ações atômicas** numeradas. Cada ação lista:

- **Arquivo** exato a alterar/criar
- **Antes** (snippet atual, quando aplicável)
- **Depois** (snippet do que substituir/criar)
- **Verificação** comando exato a executar
- **Critério de aceitação** esperado

### Épico 1 — Fundação (rota + estado canônico + Frame)

> Entrega: a TUI `/goal-workshop` abre, faz fetch, mostra split-pane vazio ou lista mínima, e responde ao `esc`/`q`/`r`. Sem chrome visual rico ainda.

#### Ação 1.1 — registrar `GOAL_WORKSHOP` no namespace

- **Arquivo:** `packages/opencode/src/command/index.ts`
- **Antes:** (não existe)
- **Depois:** adicionar `GOAL_WORKSHOP: "goal-workshop"` no objeto `Positronic` (após `GOAL: "goal"`).
- **Verificação:**
  ```bash
  cd source/opencode/packages/opencode && bun typecheck
  ```
- **Critério:** typecheck verde; `Positronic.GOAL_WORKSHOP === "goal-workshop"`.

#### Ação 1.2 — registrar o comando `goal-workshop` em `commands`

- **Arquivo:** `packages/opencode/src/command/index.ts`
- **Antes:** (não existe)
- **Depois:** adicionar o bloco descrito em §2.10 na seção de registros de comandos.
- **Verificação:**
  ```bash
  cd source/opencode/packages/opencode && bun test src/command/index.test.ts 2>/dev/null || true
  bun typecheck
  ```
- **Critério:** typecheck verde; `commands["goal-workshop"]` definido.

#### Ação 1.3 — criar `goals/types.ts`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/types.ts` (novo)
- **Depois:**
  ```ts
  import type { JSX } from "solid-js"

  export type GoalStatus = "active" | "paused" | "blocked" | "budget_limited" | "complete"

  export type GoalSummary = {
    readonly sessionID: string
    readonly projectKey: string
    readonly projectPath: string
    readonly displayName: string
    readonly objective: string
    readonly status: GoalStatus
    readonly progress: { turns: number; tokens: number; noProgressTurns: number }
    readonly limits: { maxTurns: number; maxTokens: number; maxNoProgressTurns: number }
    readonly updatedAt: number
    readonly reason?: string
  }

  export type Mode =
    | "browse"
    | "filter"
    | "confirm-pause"
    | "confirm-resume"
    | "confirm-clear"
    | "help"

  export type Pane = "list" | "detail"
  export type DetailTab = "status" | "lifecycle" | "history" | "meta"

  export type GoalConfirmationIntent =
    | { readonly kind: "pause"; readonly goal: GoalSummary; readonly reason?: string }
    | { readonly kind: "resume"; readonly goal: GoalSummary }
    | { readonly kind: "clear"; readonly goal: GoalSummary }

  export type GoalSummaryRowProps = {
    readonly api: import("@opencode-ai/plugin/tui").TuiPluginApi
    readonly goal: GoalSummary
    readonly selected: boolean
    readonly focused: boolean
  }

  export const GoalSummaryRow = (props: GoalSummaryRowProps): JSX.Element => null  // stub
  ```
- **Verificação:**
  ```bash
  cd source/opencode/packages/tui && bun typecheck
  ```
- **Critério:** typecheck verde; arquivo exporta `Mode`, `Pane`, `DetailTab`, `GoalConfirmationIntent`, `GoalSummary`.

#### Ação 1.4 — criar `goals/loading.tsx`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/loading.tsx` (novo)
- **Depois:** espelhar [`skills/loading.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/skills/loading.tsx) trocando `"skills"` por `"goal"`.
- **Verificação:** typecheck TUI.
- **Critério:** exporta `Loading`, `ErrorView`, `errorMessage`.

#### Ação 1.5 — criar `goals/layout.tsx` (esqueleto)

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/layout.tsx` (novo)
- **Depois:** importar `Frame` de `../projects/frame`; declarar `GoalsLayout(props)` com:
  - `useTerminalDimensions()`
  - signals: `goals`, `state`, `index`, `pane`, `mode`, `helpOverlay`
  - `onMount(() => void refresh())`
  - render `<Frame>` com split vazio + `Loading` + help overlay stub
  - **sem** confirmar ações ainda; bindings só para `closeRoute`, `help`, `refresh`
- **Verificação:**
  ```bash
  cd source/opencode/packages/tui && bun test test/feature-plugins/positronic/goals-frame.test.tsx
  ```
- **Critério de teste:** snapshot 80×24 mostra frame com breadcrumb `Goal Workshop › STATUS · <sessionID>`; footer `goal · 0 sessions   list focus   r refresh · ? help`.

#### Ação 1.6 — adicionar rota TUI e keybind

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/routes.tsx`
- **Antes:** `const ROUTES = ["projects", "journal", "goal", "schedule", "mcp", "skill-workshop", "agent"] as const`
- **Depois:** `const ROUTES = ["projects", "journal", "goal", "goal-workshop", "schedule", "mcp", "skill-workshop", "agent"] as const` (manter `goal` como alias nesta v1)
- **Antes:** há `function GoalView(props)` que renderiza read-only flat
- **Depois:**
  - remover o corpo de `GoalView`
  - adicionar `<Match when={props.route === "goal-workshop"}><GoalWorkshopLayout api={props.api} /></Match>`
  - adicionar `<Match when={props.route === "goal"}><GoalWorkshopLayout api={props.api} /></Match>` (alias)
- **Antes:** `keybinds.gather("positronic.routes", ["positronic.projects-navigator.open", ..., "positronic.goal.open", ...])`
- **Depois:** adicionar `"positronic.goal-workshop.open"` na lista.
- **Antes:** mapeamento de ROUTES → keybinds com `name: \`positronic.${route}.open\``
- **Depois:** para `"goal-workshop"` manter convenção `positronic.goal-workshop.open`; `slashName: "goal-workshop"`; `title: "Open Goal Workshop"`. Para a entrada `"goal"` (legado), **remover** o registro de slash command dedicado e deixar apenas o alias TUI — a v2 remove a rota `goal` por completo.
- **Verificação:**
  ```bash
  cd source/opencode/packages/tui && bun typecheck
  bun test test/feature-plugins/positronic/routes.test.tsx 2>/dev/null || true
  ```
- **Critério:** typecheck verde; `/goal-workshop` aparece em `useRouteNames()` quando registrado.

#### Ação 1.7 — adicionar helper `runGoalCli` (esqueleto)

- **Arquivo:** `packages/opencode/src/effect/goal-helper.ts` (novo)
- **Depois:** stub descrito em §2.4 com implementação real via `Process.Process`.
- **Verificação:**
  ```bash
  cd source/opencode/packages/opencode && bun typecheck
  bun test src/effect/goal-helper.test.ts  # novo teste
  ```
- **Critério:** typecheck verde; teste unitário mockando `Process` valida argv por `action`.

#### DoD do Épico 1 (testável)

```bash
cd source/opencode/packages/tui && bun typecheck && \
  bun test test/feature-plugins/positronic/goals-frame.test.tsx
cd source/opencode/packages/opencode && bun typecheck && \
  bun test src/command/index.test.ts
```

E o smoke manual mínimo:

```bash
cd source/opencode && bun run dev -- tui
# dentro da TUI:
#  1. Ctrl+Shift+G → abre Goal Workshop
#  2. ? → help overlay aparece, esc fecha
#  3. r → refaz fetch
#  4. q → fecha rota de volta
```

### Épico 2 — Reuso do chrome visual

> Entrega: a TUI usa primitives do `projects/chrome.tsx` (Card/StatusBadge/KeyChip/SectionHeader) sem duplicar.

#### Ação 2.1 — espelhar `HELP_GROUPS` em `goals/layout.tsx`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/layout.tsx`
- **Depois:** declarar `const HELP_GROUPS = [...]` próprio para goals (copiar estrutura de [`skills/layout.tsx#L1210-L1223`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx#L1210-L1223) e ajustar títulos/linhas).
- **Critério:** linhas refletem **apenas** as ações Pause/Resume/Clear; `complete`/`block` **não** aparecem.

#### Ação 2.2 — usar `Card`/`StatusBadge`/`KeyChip` em `goals/detail.tsx`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/detail.tsx` (novo)
- **Depois:** importar de `../projects/chrome`:
  ```ts
  import { Card, StatusBadge, KeyChip, SectionHeader } from "../projects/chrome"
  ```
  Renderizar o estado STATUS inicial com `<Card>` agrupando `OBJECTIVE` + `BUDGET` + `LIFECYCLE`.
- **Verificação:** typecheck + snapshot test.

#### Ação 2.3 — usar `SelectionAccent` em `goals/browse.tsx`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/browse.tsx` (novo)
- **Depois:** importar `SelectionAccent` de `../projects/chrome`; usar em cada row de goal.
- **Critério:** snapshot comprova uso consistente.

#### DoD do Épico 2

```bash
bun test test/feature-plugins/positronic/goals-wireframes.test.tsx
bun test test/feature-plugins/positronic/skills-wireframes.test.tsx   # regressão: deve passar idêntico
bun test test/feature-plugins/positronic/projects-wireframes.test.tsx # regressão
```

### Épico 3 — `actions.ts` (tabela pura)

> Entrega: action table testada, com cobertura 100% das 8 combinações `status × op`.

#### Ação 3.1 — criar `goals/actions.ts`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/actions.ts` (novo)
- **Depois:**
  ```ts
  import type { GoalOp, GoalSummary, GoalConfirmationIntent, ActionResult } from "./types"

  export type GoalOp = "pause" | "resume" | "clear"
  export type { GoalConfirmationIntent, ActionResult }

  export function actionFor(goal: GoalSummary, op: GoalOp): ActionResult {
    switch (op) {
      case "pause":
        return goal.status === "active"
          ? { kind: "confirm", intent: { kind: "pause", goal } }
          : { kind: "direct" }
      case "resume":
        return goal.status === "paused" || goal.status === "blocked" || goal.status === "budget_limited"
          ? { kind: "confirm", intent: { kind: "resume", goal } }
          : { kind: "direct" }
      case "clear":
        return { kind: "confirm", intent: { kind: "clear", goal } }
    }
  }
  ```
  Restringir `GoalOp` ao literal union `pause|resume|clear` para que `complete`/`block` **não compilem**.
- **Verificação:**
  ```bash
  cd source/opencode/packages/tui && bun test test/feature-plugins/positronic/goals-actions.test.ts
  ```

#### Ação 3.2 — tabela de testes obrigatória

- **Arquivo:** `packages/tui/test/feature-plugins/positronic/goals-actions.test.ts` (novo)
- **Após:** casos:
  ```
  status=active × pause      → confirm
  status=active × resume     → direct
  status=active × clear      → confirm
  status=paused × pause      → direct
  status=paused × resume     → confirm
  status=paused × clear      → confirm
  status=blocked × pause     → direct
  status=blocked × resume    → confirm
  status=blocked × clear     → confirm
  status=budget_limited × pause   → direct
  status=budget_limited × resume  → confirm
  status=budget_limited × clear   → confirm
  status=complete × pause    → direct
  status=complete × resume   → direct
  status=complete × clear    → confirm (com flag meta "goal already complete" no intent)
  ```
- **Critério:** todos os 15 casos verdes; sem `ts-expect-error`; typecheck verde.

#### DoD do Épico 3

```bash
cd source/opencode/packages/tui && bun test test/feature-plugins/positronic/goals-actions.test.ts
```

### Épico 4 — Confirmações Pause/Resume/Clear

> Entrega: cada intenção vira um overlay semântico; `clear` com rm-I; cancelamentos nunca fecham a rota.

#### Ação 4.1 — criar `goals/confirm.tsx`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/confirm.tsx` (novo)
- **Depois:** três componentes, cada um usando `<Card>` com tom:
  ```tsx
  export function ConfirmPause(props: { api; goal; reason; onReasonChange; onConfirm; onCancel }) {
    return (
      <Card tone="warn" title={`Pausing ${props.goal.sessionID}`}>
        <text>Pause will hide the goal from active planning until resumed.</text>
        <input value={props.reason} onChange={...} placeholder="optional reason" />
        <KeyChip key="return" label="confirm" /> <KeyChip key="esc" label="cancel" />
      </Card>
    )
  }
  export function ConfirmResume(props: ...) { /* Card tone=info */ }
  export function ConfirmClear(props: ...) { /* Card tone=danger, typed-phrase */ }
  ```
  `ConfirmClear` renderiza texto `Type exactly: <sessionID>` e exige match case-sensitive no `onConfirm`.
- **Critério:** typecheck verde; `ConfirmClear` rejeita input com casing diferente.

#### Ação 4.2 — bindings `confirmX/cancelX`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/bindings.ts` (novo)
- **Depois:** declarar `GoalBindingActions` com `pause()`, `resume()`, `clear()`, `confirmPause()`, `cancelPause()`, `confirmResume()`, `cancelResume()`, `confirmClear()`, `cancelClear()`. `useGoalBindings` decide o que registrar conforme `mode` (overlay).
- **Detalhe:** em `mode === "browse"`, registrar `p → pause()`, `r → resume()`, `c → clear()`. Em overlay, registrar `return → confirmX()` e `esc → cancelX()`.
- **Verificação:** cobertura de keymap no teste abaixo.

#### Ação 4.3 — `confirmations` lifecycle no layout

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/layout.tsx`
- **Depois:** dispatcher central:
  ```ts
  async function runAction(op: GoalOp, goal: GoalSummary, reason?: string) {
    const result = actionFor(goal, op)
    if (result.kind === "direct") return
    setPendingIntent(result.intent)
    setPendingReason(reason ?? "")
    setConfirmInput("")
    setMode(result.intent.kind === "pause" ? "confirm-pause" : result.intent.kind === "resume" ? "confirm-resume" : "confirm-clear")
  }
  ```
  E `commitConfirmed()` que resolve `helper.runGoalCli(action, { session: goal.sessionID, reason })`, atualiza `goals()`, e chama `refresh()`.

#### Ação 4.4 — testes de keymap

- **Arquivo:** `packages/tui/test/feature-plugins/positronic/goals-keymap.test.ts` (novo)
- **Após:** casos mínimo:
  - `p` em status=active → mode=confirm-pause
  - `r` em status=paused → mode=confirm-resume
  - `r` em status=active → mode permanece browse (actionFor=direct)
  - `c` em qualquer status → mode=confirm-clear (clear é sempre confirmável)
  - `return` em confirm-clear com input≠sessionID → mode permanece
  - `return` em confirm-clear com input=sessionID → helper chamado com argv correto
  - `esc` em qualquer overlay → mode=browse
  - `esc` em browse → closeRoute()
- **Critério:** todos os casos verdes.

#### DoD do Épico 4

```bash
cd source/opencode/packages/tui && \
  bun test test/feature-plugins/positronic/goals-keymap.test.ts && \
  bun test test/feature-plugins/positronic/goals-actions.test.ts
```

### Épico 5 — `<GoalDetail>` com sub-tabs STATUS/LIFECYCLE/HISTORY/META

> Entrega: detail com 4 sub-tabs; `1`/`2`/`3`/`4` em detail-focus alternam; HISTORY tem placeholder honesto quando a capability não retorna histórico.

#### Ação 5.1 — criar `goals/tabs.tsx`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/tabs.tsx` (novo)
- **Depois:** exportar `<GoalDetailTabs api activeTab onSelect />` com 4 tabs:
  ```tsx
  <tabs>
    <SectionHeader>STATUS</SectionHeader>
    <SectionHeader>LIFECYCLE</SectionHeader>
    <SectionHeader>HISTORY</SectionHeader>
    <SectionHeader>META</SectionHeader>
  </tabs>
  ```
  Comportamento visual idêntico ao de `<ProjectDetailTabs>` em [`projects/`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/projects/) (referência).
- **Critério:** typecheck verde; snapshot.

#### Ação 5.2 — STATUS tab

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/detail.tsx`
- **Renderização:**
  ```tsx
  <Card>
    <Card.Title>OBJECTIVE</Card.Title>
    <text>{goal.objective}</text>
  </Card>
  <Card>
    <Card.Title>BUDGET</Card.Title>
    <text>turns {progress.turns}/{limits.maxTurns}</text>
    <text>tokens {progress.tokens.toLocaleString()}/{limits.maxTokens.toLocaleString()}</text>
    <text>no-progress {progress.noProgressTurns}/{limits.maxNoProgressTurns}</text>
  </Card>
  {goal.reason && (
    <Card tone="warn">
      <Card.Title>REASON</Card.Title>
      <text>{goal.reason}</text>
    </Card>
  )}
  <Card>
    <Card.Title>LIFECYCLE</Card.Title>
    <StatusBadge kind={lifecycleBadgeKind(goal.status)}>{goal.status}</StatusBadge>
    <text>since {humanTime(goal.updatedAt)}</text>
  </Card>
  ```
- **Critério:** snapshot 100×40 mostra as 4 subzonas com hierarquia clara.

#### Ação 5.3 — LIFECYCLE tab

- **Renderização:**
  ```tsx
  <Card>
    <Card.Title>VALID TRANSITIONS</Card.Title>
    <text>active  → paused | blocked | budget_limited | complete</text>
    <text>paused  → active (resume)</text>
    <text>blocked → active (resume)</text>
    <text>budget_limited → active (resume)</text>
    <text>complete → terminal</text>
  </Card>
  <Card tone="info" title="pause / resume / clear from this session (this TUI)">
    <text>p pause · r resume · c clear</text>
  </Card>
  ```
- **Critério:** diagrama legível em 80×24.

#### Ação 5.4 — HISTORY tab (placeholder honesto v1)

- **Renderização:**
  ```tsx
  <Card title="HISTORY">
    <text>Capability `experimental.positronic.goal.read` does not yet return history.</text>
    <text>Showing only the current state below:</text>
    <text>  status    {goal.status}</text>
    <text>  reason    {goal.reason ?? "—"}</text>
    <text>  updatedAt {new Date(goal.updatedAt).toISOString()}</text>
    <text textMuted>Rich history will be wired in the v2 ADR alongside HTTP history endpoints.</text>
  </Card>
  ```
- **Critério:** o placeholder **não mente** dizendo "no history" — declara explicitamente a limitação.

#### Ação 5.5 — META tab

- **Renderização:**
  ```tsx
  <Card title="IDENTITY">
    <text>sessionID    {goal.sessionID}</text>
    <text>project      {goal.displayName} ({goal.projectKey})</text>
  </Card>
  <Card title="LOCATION">
    <text>path         {shardPath(goal.sessionID, home)}</text>
    <text>projectPath  {goal.projectPath}</text>
  </Card>
  <Card title="OBJECTIVE HASH">
    <text>sha256 {sha256Short(goal.objective)}</text>
    <text textMuted>Stable identifier for cross-session references.</text>
  </Card>
  ```
- **Helper** `shardPath(sessionID, home)`: retorna `${home}/goals/${sessionID}.json`. `home` é resolvido do env (`process.env.POSITRONIC_HOME ?? "${POSITRONIC_HOME}"`) e injetado via prop para teste.

#### Ação 5.6 — bindings detail-tab

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/bindings.ts`
- **Depois:** registrar `detailStatus()`, `detailLifecycle()`, `detailHistory()`, `detailMeta()` invocados quando `pane === "detail"`.
- **Verificação:** snapshot + keymap test.

#### DoD do Épico 5

```bash
cd source/opencode/packages/tui && \
  bun test test/feature-plugins/positronic/goals-detail.test.tsx && \
  bun test test/feature-plugins/positronic/goals-wireframes.test.tsx
```

### Épico 6 — Polimento

> Entrega: empty states, help overlay funcional, refresh, `esc`/`q` corretos, sem trap de modos, footer cabe em 80×24.

#### Ação 6.1 — empty states explícitos

- **Arquivos:** `goals/layout.tsx`, `goals/browse.tsx`
- **Renderização:**
  ```
  ┌──────────────────────────────────────────┐
  │  ! No goal                              │
  │    This session has no non-terminal goal.│
  │    /goal <objective> to set one.         │
  └──────────────────────────────────────────┘
  ```
- **Critério:** empty state aparece quando `goals().length === 0`; clique/enter em `[ set goal ]` é no-op (a UI não cria goal — `/goal` faz isso).

#### Ação 6.2 — help overlay completo

- **Arquivo:** `goals/layout.tsx`
- **Verificação:** snapshot 80×24 mostra modal com 3 grupos (NAVIGATION, ACTIONS, VIEW).
- **Critério:** `?` abre, `esc`/`?` fecha; modal centralizado em `Math.max(1, floor((width-72)/2))` × `Math.max(1, floor((height-22)/2))`.

#### Ação 6.3 — refresh contextual

- **Arquivo:** `goals/bindings.ts`
- **Depois:** registrar `refresh()` que chama `refresh()` (refetch do GET). Não dispara enquanto overlay aberto.

#### Ação 6.4 — `esc` e `q` corretos

- **Arquivo:** `goals/bindings.ts`
- **Depois:** registrar `esc` e `q` conforme modo:
  - `mode === "browse"` → `navigateToReturnRoute(props.api)`
  - overlay → `cancelX()`

#### Ação 6.5 — verifica 80×24

- **Verificação:**
  ```bash
  bun test test/feature-plugins/positronic/goals-wireframes.test.tsx -t "80"
  ```
- **Critério:** footer cabe sem truncamento destrutivo (sem cortar ação primária).

#### DoD do Épico 6

Todos os testes de wireframe + smoke manual (`? help →  esc cancel → q close`).

### Épico 7 — CLI `goal edit` + template `/goal` encolhido

> Entrega: `opencode goal edit` funciona; `/goal` reescrito; capabilities doc inalterado.

#### Ação 7.1 — `PositronicGoalEditCommand`

- **Arquivo:** `packages/opencode/src/cli/cmd/positronic-goal.ts`
- **Depois:** adicionar o comando descrito em §2.9 e registrá-lo em `PositronicGoalCommand.builder`.
- **Verificação:**
  ```bash
  cd source/opencode/packages/opencode && bun typecheck
  bun run opencode goal --help
  ```
- **Critério:** `goal edit` aparece na lista de sub-comandos; `goal edit <project> --session <id> --objective <text>` chama `Goal.Service.edit` e imprime `formatGoal(goal)`.

#### Ação 7.2 — reescrever `goal.txt`

- **Arquivo:** `packages/opencode/src/command/template/positronic/goal.txt`
- **Depois:** substituir pelo conteúdo de §2.8.
- **Verificação:** tipo `grep -F "experimental.positronic.goal.pause" packages/opencode/src/command/template/positronic/goal.txt` deve **retornar vazio** (template não cita mais pause/resume/clear diretamente).
- **Critério:** template fala apenas de `create`/`edit`; `pause`/`resume`/`clear` apenas como recomendação para `/goal-workshop`.

#### Ação 7.3 — capabilities doc

- **Arquivo:** `positronic/docs/capabilities/goal.md`
- **Status:** **inalterado**. Capability contract não muda.
- **Verificação:** `git diff positronic/docs/capabilities/goal.md` retorna vazio.

#### DoD do Épico 7

```bash
cd source/opencode && bun test packages/opencode/src/cli/cmd/positronic-goal.test.ts 2>/dev/null || true
bun run opencode goal --help | grep -E "edit"
grep -F "experimental.positronic.goal.pause" packages/opencode/src/command/template/positronic/goal.txt || echo "OK"
```

### Épico 8 — README + Capacidades (docs)

> Entrega: documentação pública reflete o novo estado.

#### Ação 8.1 — `goals/README.md`

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/goals/README.md`
- **Conteúdo mínimo:**
  - Entry point (`/goal-workshop`)
  - Keymap (tabela)
  - Action table
  - Limites: edição de objective é via `/goal`; `complete`/`block` são agent-only
  - Status sub-tabs e responsabilidade de cada uma
  - Links cruzados para `skill-workshop` (referência visual), ADR 0009 e capability doc

#### Ação 8.2 — atualizar plano com data de execução

- **Arquivo:** `positronic/docs/plans/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`
- **Ação:** quando épicos forem entregues, atualizar §16 Histórico e §0 status (`concluído`).
- **Critério:** plano permanece fonte canônica de verdade.

#### DoD do Épico 8

```bash
ls packages/tui/src/feature-plugins/positronic/goals/README.md
```

---

## §4. Reuso de código

### §4.1 Reuso `projects/` (sem cópia)

- `Frame` ([`projects/frame.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx)) — importar.
- `Card`, `StatusBadge`, `KeyChip`, `SectionHeader`, `SelectionAccent` ([`projects/chrome.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx)) — reusar APIs existentes.
- Padrão `RequestError` ([`projects/layout.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/projects/layout.tsx)) — espelhar a classe local em `goals/layout.tsx`.

### §4.2 Reuso `skills/` (espelho de padrões)

- `HELP_GROUPS` — estrutura de overlay (não o componente) copiada para `goals/layout.tsx`.
- `async function request()` com `safeBody` — copiar literalmente em `goals/layout.tsx`.
- Ortogonalidade `Mode × Pane × DetailTab` — espelhar em `goals/types.ts`.

### §4.3 Não reusar

- `<ProjectsBrowse>`, `<SkillBrowse>`, `<SkillTabs>`, `<SkillDetail>` — semântica específica.
- `actions.ts` de skills (`actionForInstalled`, `confirmationForProposal`, `phraseFor`) — confusão semântica; goals tem action table própria.
- `EditInstalledSkill`, `<ConflictView>` — irrelevante para goals.

---

## §5. HTTP: zero mudança (v1)

| Capability | Status |
|---|---|
| `GET /experimental/positronic/goal/:sessionID` | já existe; TUI consome |
| `POST /experimental/positronic/goal/:sessionID/pause` (proposta) | **fora do v1**; helper local CLI cobre |
| `POST /experimental/positronic/goal/:sessionID/resume` (proposta) | **fora do v1**; helper local CLI cobre |
| `POST /experimental/positronic/goal/:sessionID/clear` (proposta) | **fora do v1**; helper local CLI cobre |

Quando F3.2 introduzir endpoints, a v2 deste plano substitui o helper local por uma camada HTTP fina. **A UI não muda** — apenas o adapter.

---

## §6. Fluxos críticos (storyboards ASCII)

### §6.1 `/goal <objective>` cria nova goal

```
OPERATOR                                  sub-agent (LLM)
──────────────────────────────────────────────────────────
<l:build>
/goal Ship the verified release.
                                          resolve sessionID  ← context
                                          resolve project    ← context
                                          goal = goals.read(sessionID)
                                          ┌── non-terminal? ──┐
                                          ▼                    │
                                          goals.edit           │
                                          └── else:             ▼
                                              goals.create({sessionID, projectKeyOrName, objective})
                                          report to operator
```

### §6.2 `/goal <objective>` edita goal ativa

Idêntico ao §6.1 — ramo `edit`. Preserva budget/progress/lifecycle.

### §6.3 `/goal <empty>` instrui a abrir TUI

```
OPERATOR                                  sub-agent
──────────────────────────────────────────────────────────
/goal
                                          "The /goal slash creates or edits
                                           the session goal. To inspect,
                                           pause, resume, or clear, open
                                           /goal-workshop or run
                                           opencode goal status --session <id>."
```

### §6.4 `/goal-workshop` (abrir e navegar)

```
OPERATOR                                          TUI
───────────────────────────────────────────────────────────
/goal-workshop   ─────────► GoalWorkshopLayout
                                onMount → refresh()
                                  GET /experimental/positronic/goal/<session>
                                [STATUS  LIFECYCLE  HISTORY  META]
                                [objective · budget · reason · lifecycle]
↵ on row selected ─► refresh detail
p on active         ─► actionFor → confirm-pause (Card warn)
r on paused         ─► actionFor → confirm-resume (Card info)
c on any            ─► actionFor → confirm-clear (Card danger)
1/2/3/4 in detail   ─► switch sub-tab
?                    ─► help overlay
⌫                    ─► cancel overlay | close (browse)
q                    ─► close
```

### §6.5 `pause` confirmado

```
selected: ses_abc status=active
p                  actionFor(goal, "pause") → { kind: "confirm", intent: { kind: "pause", goal } }
                   [Card tone=warn "Pausing ses_abc"]
                   [Optional reason input]
return             helper.runGoalCli("pause", { session: "ses_abc", reason })
                   → opencode goal pause --session ses_abc --reason "..."
                   → refresh() list + detail
                   show "paused ses_abc"
```

### §6.6 `resume` confirmado

```
selected: ses_abc status=paused
r                  actionFor(goal, "resume") → { kind: "confirm", intent: { kind: "resume", goal } }
                   [Card tone=info "Resuming ses_abc"]
return             helper.runGoalCli("resume", { session: "ses_abc" })
                   → opencode goal resume --session ses_abc
                   → refresh()
                   show "resumed ses_abc"
```

### §6.7 `clear` confirmado (rm-I)

```
selected: ses_abc status=active
c                  actionFor(goal, "clear") → { kind: "confirm", intent: { kind: "clear", goal } }
                   [Card tone=danger "Clearing ses_abc"]
                   Type exactly: ses_abc
                   [_________________]
ses_abc + return   helper.runGoalCli("clear", { session: "ses_abc" })
                   → opencode goal clear --session ses_abc
                   → remove from list
                   show "cleared ses_abc"
ses_ABC + return   reject "must match exactly ses_abc"
```

---

## §7. Backward compatibility

- `/goal` permanece como slash conversacional (criar/editar). Sub-argumentos narrativos `status/pause/resume/clear` foram **removidos** do template.
- Endpoints HTTP permanecem inalterados.
- Capability namespace `experimental.positronic.goal.*` inalterado.
- Pacote `@positronic/goal` inalterado (12 testes verdes, sem mudanças).
- Slashs `/skill-*` permanecem inalterados.
- **Quebra intencional:** `<GoalView>` read-only flat é removido. Rota `goal` permanece como alias de `goal-workshop` por enquanto; removida em v2.

---

## §8. Risks and mitigations

| # | Risco | Mitigação |
|---|---|---|
| R1 | Operador digitar `/goal` esperando TUI e cair em sub-agent de edit | Template do `/goal` instrui explicitamente "vazio → abra `/goal-workshop`"; LLM redireciona. |
| R2 | `sessionID` ausente na rota TUI | Layout exibe empty state "Open from a session context". |
| R3 | Reuso de `Frame` introduzir regressão visual em `/projects-navigator` | Mudanças aditivas; rodar `projects-frame.test.tsx` em CI. |
| R4 | Mutações destrutivas sem typed-phrase | `clear` sempre rm-I; `pause`/`resume` confirmadas por `Card`. |
| R5 | `complete`/`block` acionados acidentalmente via bindings | A enum `GoalOp` é literal-union `pause\|resume\|clear`; tentar invocar `complete` resulta em erro de tipo e em no-op no runtime (`actionFor` desconhecido nem é exportado). |
| R6 | `recordUsage` ainda não wired (F1.8) | TUI exibe progresso sem cobrança visual especial. |
| R7 | Colisão de slash `/goal` vs `/goal-workshop` | `/goal-workshop` é o único TUI handler; `/goal` é o único narrador; coexistem no dispatcher. |
| R8 | TUI esquece `/goal` se operador esquecer TUI | Keybind `Ctrl+Shift+G` documentado em `routes.tsx` e em help. |
| R9 | Helper `runGoalCli` falhar silenciosamente | Mostrar erro inline no footer + indicator; `ErrorView` recupera retry. |
| R10 | Listagem > 1 goal (multi-session) | Empty state cobre 0; v1 não implementa multi-session listing. Filtro trivial vira relevante em v2+. |

---

## §9. Tests

### §9.1 Wireframes

`bun test test/feature-plugins/positronic/goals-wireframes.test.tsx`. Cobre:

- 80×24: empty/error/loading + confirm-pause/resume/clear + help + status com goal ativa
- 100×40: HISTORY, META, LIFECYCLE lado a lado
- 80×24: status truncado e reason multilinha

### §9.2 Action table

`bun test test/feature-plugins/positronic/goals-actions.test.ts`. 15 casos (§Ação 3.2).

### §9.3 Keymap smoke

`bun test test/feature-plugins/positronic/goals-keymap.test.ts`. Casos listados em §Ação 4.4.

### §9.4 HTTP integration

`bun test test/feature-plugins/positronic/goals-http.test.ts`. Mock `api.request`:

- 200 `{ goal: undefined }` → empty state
- 404 (futuro) → empty state com aviso
- 500 → `ErrorView` com retry

### §9.5 Regressão

```bash
bun test test/feature-plugins/positronic/skills-*.test.tsx
bun test test/feature-plugins/positronic/projects-*.test.tsx
bun test source/opencode/packages/positronic-goal
```

---

## §10. Definition of done (global)

- [ ] Épicos 1–8 entregues, cada um em commit isolado, todos verdes
- [ ] `/goal` reescrito (apenas criar/editar; redireciona `/goal-workshop`)
- [ ] `/goal-workshop` registrado (slash + keybind + palette)
- [ ] `opencode goal edit` adicionado
- [ ] `<GoalView>` read-only flat removido; rota `goal` agora é alias de `goal-workshop`
- [ ] `./positronic/scripts/positronic-typecheck.sh` verde
- [ ] Testes `goals-*` verdes; `skills-*` e `projects-*` permanecem verdes
- [ ] `positronic-goal/test/store.test.ts` continua verde (12/12)
- [ ] `goals/README.md` redigido
- [ ] Capability `goal.md` inalterado (verificar com `git diff`)
- [ ] Plano atualizado em §16 com datas de execução
- [ ] Push submódulo `main:fork-tracking-main`; bump do gitlink; push do superproject
- [ ] Smoke manual:
  - `opencode run`, executar `/goal Ship a thing`
  - executar `/goal-workshop`
  - navegar nas 4 sub-tabs
  - fazer `pause → resume → clear`
  - repetir tudo via CLI `opencode goal …`

---

## §11. Out of scope (consciente)

- Edição do objective via TUI (continua conversacional em `/goal`)
- Endpoints HTTP de lifecycle (F3.2)
- `recordUsage` automático (F1.8)
- Multi-session listing
- Journal real de goal
- Drag&drop, fuzzy filter, polling
- Typed-phrase global para pause/resume

---

## §12. Decisões diferidas (v2+)

1. Endpoints HTTP `pause|resume|clear`
2. Action `{edit,complete,block}` na TUI
3. Multi-session listing
4. Journal real de goal
5. Typed-phrase global para pause/resume
6. HISTORY rich (diff de objective + transições)
7. Remoção definitiva da rota `/goal` alias

---

## §13. Política de baseline e regressão

Gate obrigatório:

- Suíte focada `goals-*` + regressão `skills-*` + regressão `projects-*`.
- `bun test` em `source/opencode/packages/positronic-goal` (12/12).

Falhas pré-existentes em outros workspaces **não** pertencem ao DoD.

---

## §14. Cronograma sugerido (não-estimativa em horas)

Sequência de commits, cada commit passa por gate local:

1. **Ação 1.1 + 1.2** — namespace `Positronic.GOAL_WORKSHOP` + comando registrado
2. **Ação 1.3 + 1.4 + 1.5** — esqueleto `goals/{types,loading,layout}.ts` retornando frame vazio
3. **Ação 1.6** — rota TUI + keybind
4. **Ação 1.7** — helper local `runGoalCli`
5. **ÉPICO 1 gate** — typecheck + smoke
6. **Épico 2** — chrome reusado + visual
7. **Épico 3** — `actions.ts` puro + 15 testes
8. **Épico 4** — confirmações + keymap
9. **Épico 5** — `<GoalDetail>` com sub-tabs
10. **Épico 6** — polimento
11. **Épico 7** — CLI `goal edit` + template `/goal`
12. **Épico 8** — `goals/README.md`
13. **Push submódulo** → bump gitlink → push superproject

---

## §15. Decisões para aprovação

1. Manter `/goal` como slash conversacional (criar/editar); introduzir `/goal-workshop` como TUI navegável.
2. Keybind default `Ctrl+Shift+G`, configurável.
3. v1 sem endpoints HTTP novos; helper local CLI persiste.
4. Edição de objective **não** entra na TUI.
5. `complete`/`block` permanecem **agent-only**; TUI não as expõe. Adicionalmente, a `GoalOp` enum é literal-union `pause|resume|clear` para tornar isso **inacessível por tipo**.
6. Reusar Frame e chrome do Projects; criar `goals/` espelhando `skills/`.
7. Helper `runGoalCli` em `packages/opencode/src/effect/goal-helper.ts` é o adapter local; v2 substitui por HTTP sem mudança de UI.

Nenhuma nova ADR é necessária: trata-se de clarificação operacional dentro da ADR 0009.

---

## §16. Histórico

| Data | Estado | Mudança |
|---|---|---|
| 2026-09-24 | rascunho v1 | Proposta inicial redigida após revisão da família `/goal`. |
| 2026-09-24 | rascunho v2 | Detalhamento atômico: 8 épicos em ações numeradas com arquivo exato, snippet antes/depois, comando de verificação e critério de aceitação por ação. |

---

## §17. Referências

- [ADR 0009 — Goals](../decisions/0009-goals.md)
- [`capabilities/goal.md`](../capabilities/goal.md)
- [`POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md)
- [`POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
- [`projects-TUI-layout.md`](../TUIs/projects-TUI-layout.md)
- [`skills-TUI-layout.md`](../TUIs/skills-TUI-layout.md)
- [`packages/positronic-goal/src/service.ts`](../../../source/opencode/packages/positronic-goal/src/service.ts)
- [`packages/positronic-goal/src/store.ts`](../../../source/opencode/packages/positronic-goal/src/store.ts)
- [`packages/opencode/src/cli/cmd/positronic-goal.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts)
- [`packages/opencode/src/command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts)
- [`packages/opencode/src/command/template/positronic/goal.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/goal.txt)
- [`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
- [`packages/tui/src/feature-plugins/positronic/skills/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx)
- [`packages/tui/src/feature-plugins/positronic/skills/loading.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/loading.tsx)
- [`packages/tui/src/feature-plugins/positronic/projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx)
- [`packages/tui/src/feature-plugins/positronic/projects/frame.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx)
