# POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN

- **Status:** em aprovação
- **Date:** 2026-10-04
- **Owner:** `@positronic/schedule` + `packages/opencode` + `@opencode-ai/tui`
- **Capability namespace:** `experimental.positronic.schedule.*` (inalterado)
- **Plano pai:** [`POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md`](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md) — vide §0.1 e §3.4 sobre a criação pela TUI.
- **ADRs vigentes:** [0010 — Schedules](../decisions/0010-schedules.md), [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md).
- **Capability document:** [`../capabilities/schedule.md`](../capabilities/schedule.md).
- **Planos irmãos:**
  [`POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md),
  [`POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md`](./POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md),
  [`POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md).

---

## §0. Decisão executiva

A TUI `</schedule-workshop>` (`Ctrl+Shift+S`, palette "Open Schedule Workshop", rota `schedule-workshop`) oferece hoje, na aba **Schedules**, uma action **`n` → create** que abre um wizard modal de 9 passos (nome, kind, timing, trigger, destination, project, editor `$EDITOR`, loop `collectGrants` com até 41 prompts, revisão final `Type create-schedule`). O fluxo atrai os seguintes problemas, observados no uso operacional entre 2026-10-03 e 2026-10-04:

1. **UX ruim** — quebra de contexto a cada `DialogPrompt`, sem preview do draft, sem persistência visível entre passos.
2. **Trigger `notify_only` (default) é silenciosamente skipado** — o runtime em [`packages/opencode/src/schedule/runtime.ts#L27-L30`](../../../source/opencode/packages/opencode/src/schedule/runtime.ts#L27-L30) só despacha esse trigger, retornando `status: "skipped"` com `detail: "<trigger> has no runtime adapter"`. O README do pacote admite o gap ([`packages/positronic-schedule/README.md#L8-L10`](../../../source/opencode/packages/positronic-schedule/README.md#L8-L10)). O TUI, porém, oferece os três triggers como equivalentes.
3. **Drift permanente com o CLI** — `positronic schedule add` tem `--approve-automation` explícito, mensagens de erro tipadas e validação robusta. Cada melhoria no CLI exigiria replicação na TUI.

O CLI `positronic schedule add` cobre o caminho feliz de criação. Este plano **remove a action `create` da TUI** e substitui a action `authorize` (que sofre do mesmo problema do loop `collectGrants`) por um **stub read-only** que apenas lista os grants atuais e instrui o uso do CLI.

### §0.1 Superfícies finais

| Superfície | Mudança |
|---|---|
| TUI `/schedule-workshop` (aba Schedules) | **Removida** action `n → create`. **Substituída** action `a → grants (read-only)` por painel inline que lista os grants atuais e orienta o CLI. Keymap, help, empty state do browse e footer string refletem a remoção. |
| Slash conversacional | Inalterado. `/schedule-add` continua sendo o caminho conversacional para criar; `/schedule-workshop` apenas orienta a abrir a TUI (sem mudança no template). |
| HTTP `POST /experimental/positronic/schedule` | **Inalterado**. Continua disponível para o CLI e para integrações externas. A TUI para de oferecer, mas a API é preservada. |
| CLI `positronic schedule add` | **Inalterado**. Continua sendo a forma de criar schedules. |
| CLI `positronic schedule authorize` | **Inalterado**. Continua sendo a forma de editar grants. |
| Runtime (`runtime.ts`) | **Inalterado**. O bug `notify_only` / `run_skill` skipped permanece documentado; este plano não implementa adapters (fica para um plano de médio prazo). |

### §0.2 Correções aplicadas nesta revisão

1. **Criação pela TUI**: a primeira versão do plano pai ([§3.4 SW2 do plan pai](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md)) assumia criação pela TUI como caminho primário. A experiência operacional mostrou que o caminho primário é o CLI. Removemos a action `create` sem reintroduzir a UI.
2. **Grants pela TUI**: a primeira versão previa edição de grants pelo wizard de criação. Sem criação pela TUI, o único ponto de entrada de grants pela TUI é a action `a` (authorize), que rodava o mesmo loop `collectGrants`. Substituímos por stub read-only — a edição de grants fica 100% no CLI.
3. **`notify_only` como default**: o `create()` antigo usava `previous?.trigger ?? "notify_only"`. Com a remoção da criação, o default deixa de existir. Schedules criadas anteriormente com `notify_only` permanecem; nenhuma regressão de dados.

---

## §1. Baseline antes da implementação

| Área | Estado real | Implicação |
|---|---|---|
| Action `create` em `layout.tsx` | função `create()` em [`packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L128-L234`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L128-L234) | 107 linhas de wizard modal; alvo da remoção. |
| Binding `n` em `bindings.ts` | `[{ key: "n", cmd: command("create"), desc: "Create" }]` em [`packages/tui/src/feature-plugins/positronic/schedules/bindings.ts#L25`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts#L25) | Deve sair junto com a action. |
| Estado `createDraft` | `createSignal<CreateInput>()` em [`layout.tsx#L61`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L61) | Some junto. |
| `collectGrants` em `layout.tsx` | função `collectGrants(api, initial)` em [`layout.tsx#L21-L39`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L21-L39) — chamada por `create()` (L209) e por `authorize()` (L242) | **Morta após este plano** — ambas as funções saem. Remover. |
| Action `authorize` em `layout.tsx` | função `authorize()` em [`layout.tsx#L235-L260`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L235-L260) — chama `collectGrants` e POST em `/authorization` | Substituída por stub read-only que lista grants atuais. |
| `ask` em `confirm.tsx` | `ask(api, title, value)` em [`packages/tui/src/feature-plugins/positronic/schedules/confirm.tsx#L4-L24`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/confirm.tsx#L4-L24) | **Permanece** — ainda usado por `filterList()` (L373) e `retryBlocked()` (L276). Não remover. |
| `CreateInput` em `types.ts` | tipo `CreateInput = Pick<...>` em [`packages/tui/src/feature-plugins/positronic/schedules/types.ts#L39-L40`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/types.ts#L39-L40) | Dead type após a remoção de `create()`. Remover. |
| `Mode` em `types.ts` | `"browse" | "dialog" | "edit" | "help" | "confirm-delete"` em [`types.ts#L38`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/types.ts#L38) | `"dialog"` **permanece** — ainda usado como flag para desativar bindings enquanto `filterList()`/`retryBlocked()` rodam o `DialogPrompt` modal. `"grants-view"` é adicionado para o novo stub. |
| Help panel em `layout.tsx` | `<Card title="Keyboard shortcuts">` em [`layout.tsx#L438-L444`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L438-L444) | Atualizar para refletir novo keymap. |
| Empty state em `browse.tsx` | `Press n to create one.` em [`packages/tui/src/feature-plugins/positronic/schedules/browse.tsx#L53`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/browse.tsx#L53) | Substituir por instrução do CLI. |
| Footer `Keymap` em `layout.tsx` | `"1/2 tabs · n create · e edit · a grants · ..."` em [`layout.tsx#L431`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L431) | Remover `n create`. |
| Footer `Keymap` em `layout.tsx` para heartbeat | chave `p/preserve` etc. em [`layout.tsx#L432-L434`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx#L432-L434) | Inalterado. |
| Testes em `schedule-workshop.test.tsx` | asserções sobre keymap + render em [`packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx`](../../../source/opencode/packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx) | Atualizar asserções de keymap (sem `n`); adicionar teste do stub `a`; manter testes de delete/edit/pause. |
| HTTP `POST /experimental/positronic/schedule` | handler em [`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts) | **Inalterado**. |
| CLI `positronic schedule add` | comando em [`packages/opencode/src/cli/cmd/positronic-schedule.ts#L45-L98`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-schedule.ts#L45-L98) | **Inalterado**. |

Antes de implementar, ler também:

- [`packages/tui/src/feature-plugins/positronic/schedules/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx)
- [`packages/tui/src/feature-plugins/positronic/schedules/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts)
- [`packages/tui/src/feature-plugins/positronic/schedules/browse.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/browse.tsx)
- [`packages/tui/src/feature-plugins/positronic/schedules/types.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/types.ts)
- [`packages/tui/src/feature-plugins/positronic/schedules/confirm.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/confirm.tsx)
- [`packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx`](../../../source/opencode/packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx)
- [`packages/tui/src/feature-plugins/positronic/schedules/confirm-delete.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/confirm-delete.tsx) — referência para o padrão de painel inline do stub de `a` grants.

---

## §2. Arquitetura do refactor

### §2.1 Limites entre packages

```text
@positronic/schedule         inalterado
@positronic/heartbeat        inalterado

packages/opencode
  cli/cmd/positronic-schedule.ts            inalterado
  server/.../handlers/positronic.ts         inalterado (POST /schedule continua)
  command/template/positronic/schedule-workshop.txt
    adicionar parágrafo orientando o operador a usar 'positronic schedule add'
    quando quiser criar uma schedule pela CLI

packages/tui
  feature-plugins/positronic/schedules/
    layout.tsx                               remove create(), createDraft, collectGrants, autorização antiga; adiciona openGrantsView + cancelGrantsView; Switch <Match> em grants-view
    bindings.ts                              remove 'n' create; 'a' aponta para 'grants' (stub); adiciona branch 'grants-view' com cancelGrantsView; mantém branch 'dialog'/'edit' para filterList()/retryBlocked()
    browse.tsx                               atualiza empty state
    types.ts                                 Mode: adiciona 'grants-view'; mantém 'dialog'; CreateInput removido (dead)
    confirm.tsx                              inalterado (ask() segue usado por filterList()/retryBlocked())
    confirm-delete.tsx                       inalterado (já é o painel de delete)
    grants-view.tsx                          novo (stub read-only, painel inline)
  test/feature-plugins/positronic/schedule-workshop.test.tsx
    remove asserções de create; adiciona teste do stub grants-view
```

### §2.2 Layout geral da TUI após o refactor

```text
┌─ < Frame: Schedule Workshop › Schedules > ───────────── [? help · esc close] ─┐
│  1 SCHEDULES    2 HEARTBEATS                                                 │
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   <Pane list>                │   <Pane detail>                               │
│   - lista filtrada           │   - sub-tabs (definition / prompt / runs)     │
│   - selectedIndex            │   - status badge                              │
│   - groupBy: kind            │   - actions (e edit / p pause / r resume /    │
│                              │              R retry / x delete / a grants*)   │
│                              │                                              │
│                              │   * 'a' é o stub read-only, abre grants-view  │
├──────────────────────────────────────────────────────────────────────────────┤
│ status │ hint │ keymap: 1/2 tabs · e edit · p pause · r resume ·              │
│                   R retry blocked · x delete · a grants (read-only)          │
└──────────────────────────────────────────────────────────────────────────────┘
```

### §2.3 Máquina de estados

```text
activeTab    = "schedules" | "heartbeats"
pane         = "list" | "detail"          (apenas em Schedules)
mode         = "browse" | "dialog" | "grants-view" | "edit" | "help" | "confirm-delete"
detailTab    = "definition" | "prompt" | "runs"   (apenas Schedules)
```

`mode` permanece com `dialog` como flag para desativar bindings enquanto
`filterList()` (prompt de filtro) e `retryBlocked()` (acknowledge
`retry-possible-duplicate` no caso `uncertain`) rodam o `DialogPrompt`
modal via `api.ui.dialog.replace`. `dialog` não tem renderização
específica no JSX (`<Switch>` da feature não inclui um `Match` para
ele) — é apenas um sinalizador para `scheduleBindings` retornar `[]`
e impedir que teclas da aba Schedules capturem input enquanto o
dialog do TUI está aberto.

A action `a` (anteriormente `authorize`) deixa de apontar para
`collectGrants` + POST `/authorization`. Aponta para o stub
read-only `grants-view` (descrito em §2.4).

### §2.4 Stub `grants-view` (painel inline)

Espelha o padrão do `ConfirmDeleteSchedule` (`confirm-delete.tsx`):

```text
┌─ Preapproved actions ──────────────────────────────────────┐
│                                                             │
│ <schedule name>                                              │
│                                                             │
│ If approved, every run may invoke:                           │
│   permission-1 → pattern-1                                   │
│   permission-2 → pattern-2                                   │
│   ...                                                        │
│                                                             │
│ Editing requires the CLI:                                    │
│   positronic schedule authorize <name> \                     │
│     --grant permission=pattern --approve-automation          │
│                                                             │
│ [Esc / Ctrl+C / q] Close                                     │
└─────────────────────────────────────────────────────────────┘
```

- Sem input focado (não há digitação). Bindings: `escape,ctrl+c,q` → `cancelGrantsView` → volta para `browse`.
- Reusa `<Card>` de `projects/chrome.tsx` e `<KeyChip>` para a tecla de fechar.
- Se a schedule não tem grants: texto `No preapproved actions. To allow automation, use 'positronic schedule authorize <name> --grant ...' from the CLI.`
- Footer `Keymap` mostra `grants-view` como `esc/ctrl+c/q close`.
- `Frame.status` mostra `Viewing grants for <name>` (read-only, sem loading).

### §2.5 Provenance e segurança

- Toda mutação ainda passa por `TuiPluginApi.request` (POST/PUT/DELETE).
- Após este plano, a única mutação que **não** pode ser feita pela TUI é **criar** uma schedule. Edit, pause, resume, delete, retry continuam disponíveis.
- O CLI `positronic schedule add` permanece a única porta de criação. Operadores continuam podendo usar `/schedule-add` (slash conversacional) ou `positronic schedule add` diretamente.
- Não há regressão de segurança — estamos removendo código, não introduzindo nova superfície.

---

## §3. Contratos

### §3.1 HTTP

Inalterado. `POST /experimental/positronic/schedule` continua disponível; apenas a TUI para de oferecer o atalho.

### §3.2 CLI

Inalterado. `positronic schedule add` continua sendo a forma canônica de criar schedules.

### §3.3 Slash conversacional

**Alteração mínima** em [`packages/opencode/src/command/template/positronic/schedule-workshop.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/schedule-workshop.txt): adicionar ao final do template um parágrafo orientando:

> For mutations from the agent loop, prefer `/schedule-add`. The TUI does not offer schedule creation — use the CLI command `positronic schedule add <name> ...` for that.

Sem mudança no `command/index.ts` (o slash já é registrado).

### §3.4 TUI

`ScheduleWorkshopLayout` (em `packages/tui/src/feature-plugins/positronic/schedules/layout.tsx`):

- **Removido**: função `create()` (L128-L234), signal `createDraft` (L61), função `collectGrants` (L21-L39), função `authorize()` (L235-L260).
- **Removido**: import de `CreateInput` em `types.ts` (dead type).
- **Removido**: action `create: () => void create()` em `actions` (L391). Action `authorize: () => void authorize()` (L393) **substituída** por `grants: () => void openGrantsView()` (mesma key `a`).
- **Adicionado**: action `grants: () => void openGrantsView()` que troca `mode` para `"grants-view"`.
- **Adicionado**: action `cancelGrantsView: () => setMode("browse")`.
- **Mantido**: `remove()` (delete), `commitDelete()` (delete commit), `resetConfirmDelete()`, edit prompt via `$EDITOR`, `mutate("pause"/"resume")`, `retryBlocked()`, `filterList()`, e todos os `setMode("dialog")` em `filterList()` (L372) e `retryBlocked()` (L275).
- **Footer `Keymap`**: substituir `"1/2 tabs · n create · e edit · a grants · p pause · r resume · R retry blocked · x delete"` (L431) por `"1/2 tabs · e edit · p pause · r resume · R retry blocked · x delete · a grants (read-only)"`.
- **Footer `Keymap`** para `mode() === "grants-view"`: `"esc/ctrl+c/q close"`.
- **Footer `Keymap`** para `mode() === "confirm-delete"`: inalterado.
- **Frame.status** para `mode() === "grants-view"`: `Viewing grants for <name>`.
- **Frame.status** para `mode() === "confirm-delete"`: inalterado.
- **`<Switch>`** dentro do painel direito ganha um novo `<Match when={mode() === "grants-view" && selected()}>` que renderiza `<GrantsView>` (não substitui `<Match when={mode() === "confirm-delete" && selected()}>` — são modos disjuntos).
- **Help panel** (`<Card title="Keyboard shortcuts">` em L438-L444): remove a linha `n create`; ajusta a linha `Schedules:` para `e edit prompt · a view preapproved actions · p pause · r resume · R retry blocked · x delete · d/o/h detail tabs`.

`ScheduleBrowse` (`browse.tsx`): empty state em L53 muda de `Press n to create one.` para `No schedules match this filter. Create one with 'positronic schedule add <name>' from the CLI.`.

`scheduleBindings` (`bindings.ts`):

- Remove `[{ key: "n", cmd: command("create"), desc: "Create" }]` (L25).
- Substitui `{ key: "a", cmd: command("authorize"), desc: "Review preapproved actions" }` (L27) por `{ key: "a", cmd: command("grants"), desc: "View preapproved actions (read-only)" }`.
- Adiciona branch para `mode === "grants-view"`:
  ```ts
  if (mode === "grants-view")
    return [{ key: "escape,ctrl+c,q", cmd: command("cancelGrantsView"), desc: "Close" }]
  ```
  Inserir **antes** do branch `if (mode === "confirm-delete")` (ordem em `bindings.ts#L10-L14`).
- Mantém `if (mode === "dialog" || mode === "edit") return []` (L9) **inalterado** — `dialog` continua sendo o sinalizador para desativar bindings enquanto `filterList`/`retryBlocked` rodam o modal.

`Mode` (`types.ts`): substituir `"browse" | "dialog" | "edit" | "help" | "confirm-delete"` por `"browse" | "dialog" | "grants-view" | "edit" | "help" | "confirm-delete"`. `"dialog"` permanece (vide §2.3); `"grants-view"` é o novo stub.

`CreateInput` (`types.ts`): remover o tipo (dead após a remoção de `create()`).

`confirm.tsx`: **inalterado**. O módulo continua exportando `ask()` que é usado por `filterList()` (L373) e `retryBlocked()` (L276). Nenhuma modificação no arquivo.

`edit.ts` (`editSchedulePrompt`): **inalterado**. Continua sendo usado por `edit()` em L298.

### §3.5 Stub `GrantsView` (novo componente)

Arquivo novo: `packages/tui/src/feature-plugins/positronic/schedules/grants-view.tsx`.

```tsx
/** @jsxImportSource @opentui/solid */
import { For, Show, type JSX } from "solid-js"
import { TextAttributes } from "@opentui/core"
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import { KeyChip } from "../projects/chrome"
import type { ScheduleRead } from "./types"

export type GrantsViewProps = {
  api: TuiPluginApi
  name: string
  read?: ScheduleRead
  readLoading: boolean
  readError?: unknown
}

export function GrantsView(props: GrantsViewProps): JSX.Element {
  return (
    <box data-testid="schedules-grants-view" flexDirection="column" flexGrow={1} minHeight={0}
         alignItems="center" justifyContent="center" paddingLeft={2} paddingRight={2}>
      <box data-testid="schedules-grants-view-dialog" width="70%" minWidth={56} maxWidth={88}
           flexDirection="column" border borderStyle="rounded"
           borderColor={props.api.theme.current.borderSubtle}
           title=" Preapproved actions "
           titleColor={props.api.theme.current.primary}
           paddingTop={1} paddingBottom={1} paddingLeft={3} paddingRight={3}
           backgroundColor={props.api.theme.current.backgroundPanel}>
        <Show when={!props.readLoading} fallback={<text>Loading schedule...</text>}>
          <Show when={!props.readError} fallback={
            <text fg={props.api.theme.current.error ?? props.api.theme.current.text}>
              {`Unable to load: ${props.readError instanceof Error ? props.readError.message : String(props.readError ?? "unknown error")}`}
            </text>
          }>
            <text attributes={TextAttributes.BOLD} fg={props.api.theme.current.text}>{props.name}</text>
            <Show when={props.read?.schedule.grants?.length} fallback={
              <text fg={props.api.theme.current.text}>No preapproved actions.</text>
            }>
              <text fg={props.api.theme.current.text}>If approved, every run may invoke:</text>
              <For each={props.read!.schedule.grants ?? []}>
                {(grant) => <text fg={props.api.theme.current.text}>{`  ${grant.permission} → ${grant.pattern}`}</text>}
              </For>
            </Show>
            <text fg={props.api.theme.current.text}>Editing requires the CLI:</text>
            <text fg={props.api.theme.current.textMuted}>
              {`positronic schedule authorize ${props.name} --grant permission=pattern --approve-automation`}
            </text>
            <text fg={props.api.theme.current.textMuted}>
              {"Pass --revoke to remove all grants; --grant without --approve-automation is rejected."}
            </text>
            <box flexDirection="row" gap={2} paddingTop={1}>
              <KeyChip api={props.api} label="Esc / Ctrl+C / q close" />
            </box>
          </Show>
        </Show>
      </box>
    </box>
  )
}
```

- Não há input focado — bindings `escape,ctrl+c,q` ficam disponíveis sem precisar desviar do keymap padrão.
- O componente usa o resource `read` que já existe no `layout.tsx` (`createResource(selectedName, ...)`). Reaproveita — zero chamada HTTP nova.

---

## §4. Estrutura de arquivos

```text
source/opencode/packages/tui/src/feature-plugins/positronic/
├── routes.tsx                              (inalterado)
├── schedules/
│   ├── api.ts                              (inalterado)
│   ├── types.ts                            (Mode: mantém 'dialog', adiciona 'grants-view'; remove CreateInput dead)
│   ├── tabs.tsx                            (inalterado)
│   ├── browse.tsx                          (atualiza empty state em L53)
│   ├── detail.tsx                          (inalterado)
│   ├── edit.ts                             (inalterado — editSchedulePrompt continua usado por edit())
│   ├── confirm.tsx                         (inalterado — ask() continua usado por filterList()/retryBlocked())
│   ├── confirm-delete.tsx                  (inalterado)
│   ├── grants-view.tsx                     (novo — stub read-only, padrão inline como confirm-delete)
│   ├── bindings.ts                         (remove 'n'; 'a' aponta para 'grants'; branch 'grants-view' novo; branch 'dialog'/'edit' mantido)
│   ├── reconcile.ts                        (inalterado)
│   ├── actions.ts                          (inalterado)
│   ├── presentation.ts                     (inalterado)
│   └── layout.tsx                          (remove create/createDraft/collectGrants/authorize antigo;
│                                            adiciona openGrantsView + cancelGrantsView;
│                                            Switch <Match> em grants-view;
│                                            Footer/Keymap/Help atualizados)
└── ...

source/opencode/packages/opencode/src/
└── command/template/positronic/schedule-workshop.txt  (parágrafo extra orientando o CLI)

source/opencode/packages/tui/test/feature-plugins/positronic/
└── schedule-workshop.test.tsx              (atualiza asserção de 'a' → '.grants' em vez de '.authorize';
                                             mantém asserção de 'dialog' retornando [];
                                             novo teste do stub grants-view)
```

---

## §5. Plano incremental

### SC0 — Remover `create` da TUI

1. Em `layout.tsx`:
   - Remover signal `createDraft` e `setCreateDraft` (linha 61).
   - Remover import de `CreateInput` em `types.ts` (linha 19).
   - Remover função `create()` inteira (linhas 128-234).
   - Remover função `collectGrants()` (linhas 21-39). Confirmação pelo `Grep`: `collectGrants` é definido em L21 e chamado apenas em L209 (`create`) e L242 (`authorize`); ambos saem. **Morto — remover.**
   - Remover action `create: () => void create()` (linha 391).
2. Em `bindings.ts`:
   - Remover `[{ key: "n", cmd: command("create"), desc: "Create" }]` (linha 25).
3. Em `browse.tsx`:
   - Substituir `Press n to create one.` por `Create one with 'positronic schedule add <name>' from the CLI.` (linha 53).
4. Em `types.ts`:
   - Adicionar `"grants-view"` ao `Mode` (mantendo `"dialog"` que continua usado por `filterList()`/`retryBlocked()`). Linha 38 vira: `"browse" | "dialog" | "grants-view" | "edit" | "help" | "confirm-delete"`.
   - Remover tipo `CreateInput` (linhas 39-40).
5. Em `confirm.tsx`:
   - **Não modificar.** `ask()` permanece sendo usado por `filterList()` (L373) e `retryBlocked()` (L276). O arquivo continua exportando `ask` e nada sai dele.

**Saída**: TUI sem action `create`; `Mode` continua com `"dialog"` (sinalizador para `filterList`/`retryBlocked`) e ganha `"grants-view"`.

### SC1 — Stub `grants-view`

1. Criar `packages/tui/src/feature-plugins/positronic/schedules/grants-view.tsx` com o componente `<GrantsView>` descrito em §3.5.
2. Em `layout.tsx`:
   - Importar `GrantsView` e `grantsViewError` (novo signal opcional).
   - Adicionar função `openGrantsView()` que troca `mode` para `"grants-view"`.
   - Adicionar action `grants: () => void openGrantsView()`.
   - Adicionar action `cancelGrantsView: () => setMode("browse")`.
   - Adicionar `<Match when={mode() === "grants-view" && selected()}>` no `<Switch>` do painel direito, renderizando `<GrantsView api={...} name={...} read={read()} readLoading={read.loading} readError={read.error} />`.
3. Em `bindings.ts`:
   - Atualizar `desc` de `a` para `"View preapproved actions (read-only)"`.
   - Adicionar branch para `mode === "grants-view"` (inserir **antes** do branch `confirm-delete`):
     ```ts
     if (mode === "grants-view")
       return [{ key: "escape,ctrl+c,q", cmd: command("cancelGrantsView"), desc: "Close" }]
     ```
   - **Manter** `if (mode === "dialog" || mode === "edit") return []` **inalterado** — `dialog` continua sendo usado por `filterList()` e `retryBlocked()` para desativar bindings da aba enquanto o `DialogPrompt` modal está aberto.

**Saída**: Action `a` abre o stub read-only; tecla `Esc`/`Ctrl+C`/`q` fecha.

### SC2 — Footer, help e slash

1. Em `layout.tsx`:
   - Atualizar `Frame.keymap` para `browse` em `tab === "schedules"`: remover `n create`, ajustar `a grants` para `a grants (read-only)`.
   - Adicionar case `mode() === "grants-view"` no `Frame.keymap`: `esc/ctrl+c/q close`.
   - Atualizar `Frame.status` para `mode() === "grants-view"`: `Viewing grants for <name>`.
   - Atualizar help panel (`<Card title="Keyboard shortcuts">`): remover `n create`; ajustar linha de Schedules para `e edit prompt · a view preapproved actions · p pause · ...`.
2. Em `packages/opencode/src/command/template/positronic/schedule-workshop.txt`:
   - Adicionar parágrafo final: `For mutations from the agent loop, prefer /schedule-add. The TUI does not offer schedule creation — use the CLI command 'positronic schedule add <name> ...' for that.`

**Saída**: Footer, help e slash alinhados com o novo estado.

### SC3 — Testes

1. Em `packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx`:
   - Atualizar asserção `"schedule keys are inactive in heartbeat and dialog modes"` (L125-L142):
     - Substituir a linha 127 (que checava `entry.cmd.endsWith(".authorize")`) por uma que cheque `entry.cmd.endsWith(".grants")` — após o refactor, `a` aponta para `command("grants")`, não `command("authorize")`.
     - **Manter** a linha 132 (`expect(scheduleBindings("dialog", "schedules")).toEqual([])`) — `dialog` permanece no `Mode` e continua retornando bindings vazios enquanto o `DialogPrompt` está aberto.
     - Adicionar `expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "n")).toBeFalse()` — garante que `n` não está mais mapeado.
     - Adicionar `expect(scheduleBindings("browse", "schedules").some((entry) => entry.key === "a" && entry.cmd.endsWith(".grants"))).toBeTrue()` — confirma o novo mapeamento `a → grants`.
     - Adicionar `expect(scheduleBindings("grants-view", "schedules").find((entry) => entry.cmd.endsWith(".cancelGrantsView"))?.key.split(",").map((k) => k.trim())).toEqual(["escape", "ctrl+c", "q"])`.
   - Novo teste: `"grants-view renders preapproved actions read-only and points at the CLI"`:
     - Mock que retorna uma schedule com 2 grants.
     - `app.mockInput.pressKey("a")` → modo `grants-view`.
     - Verifica `Preapproved actions` no frame, os 2 grants formatados (`permission → pattern`).
     - Verifica `positronic schedule authorize <name> --grant permission=pattern --approve-automation` no frame.
     - Verifica `Esc / Ctrl+C / q close` no frame.
     - Garante que nenhum `POST /authorization` foi feito.
   - Novo teste: `"grants-view shows fallback when the schedule has no grants"`:
     - Mock que retorna schedule sem `grants`.
     - `pressKey("a")` → `No preapproved actions.` no frame.
     - Verifica comando CLI no frame.
2. Manter testes existentes (`schedule keys are inactive in heartbeat and dialog modes`, `confirm-delete renders...`, `workshop renders schedules...`, etc.). Ajustar os que dependem do modo `dialog`.

**Saída**: testes refletem o novo contrato; coverage de `n` removido e `a` agora read-only.

### SC4 — Typecheck e revisão final

1. Rodar `bun typecheck` em `packages/tui`, `packages/opencode`, `packages/positronic-schedule`, `packages/positronic-heartbeat` (pre-push hook já cobre os packages via `positronic/scripts/positronic-typecheck.sh`).
2. Rodar `bun test` focado:
   - `packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx`
   - `packages/tui/test/feature-plugins/positronic/heartbeat-route.test.ts` (inalterado, sanity)
4. Revisar e commitar via submódulo:
   - Branch `fork-tracking-main` no `source/opencode`.
   - Mensagem convencional:
     `tui(schedules): remove 'n create' action; add read-only grants-view panel`
5. Bump do gitlink no superprojeto `alternative-positronic`.
6. Push em `origin/fork-tracking-main` (submódulo) e `origin/main` (super).

**Saída**: Mudança entregue.

---

## §6. Matriz mínima de verificação

| Camada | Evidência |
|---|---|
| Keymap | `scheduleBindings("browse", "schedules")` não inclui `n`; inclui `a` mapeado para `grants`. `scheduleBindings("grants-view", "schedules")` tem binding `escape,ctrl+c,q` para `cancelGrantsView`. |
| Render | `browse.tsx` empty state diz `Create one with 'positronic schedule add <name>' from the CLI.`. |
| Stub | `GrantsView` renderiza grants formatados quando existem; fallback `No preapproved actions.` quando não. Comando CLI visível no frame. |
| Footer | `Frame.keymap` em `browse` + `tab === "schedules"` lista `e edit · p pause · r resume · R retry blocked · x delete · a grants (read-only)`. |
| Help | `<Card title="Keyboard shortcuts">` não menciona `n create`; menciona `a view preapproved actions`. |
| Slash | `schedule-workshop.txt` orienta o operador a usar `positronic schedule add`. |
| HTTP | `POST /experimental/positronic/schedule` continua disponível (sem mudança). |
| CLI | `positronic schedule add` continua funcionando (sem mudança). Smoke: `positronic schedule add test --cron='*/5 * * * *' --trigger=notify_only --prompt='test' --approve-automation` cria uma schedule. |
| Runtime | Inalterado. Schedules com `trigger=notify_only` continuam sendo skipadas — documentado. |
| Typecheck | `bun typecheck` nos packages alterados passam. |
| Testes | `bun test packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx` passa com asserções atualizadas e novos testes do stub. |
| Pre-push | Hook `positronic-typecheck.sh` (13 typechecks no super + 41 typechecks no submódulo) passa. |

Comandos de revisão previstos:

```bash
cd source/opencode/packages/tui
bun test test/feature-plugins/positronic/schedule-workshop.test.tsx

cd ../opencode
bun test test/server/httpapi-positronic-schedule.test.ts

cd ../../..
./positronic/scripts/positronic-typecheck.sh

# Smoke manual:
# 1. bun dev
# 2. Ctrl+Shift+S → abre /schedule-workshop
# 3. Verificar que 'n' não faz nada; keymap não menciona 'n create'
# 4. Empty state menciona o CLI
# 5. Criar schedule via CLI: positronic schedule add foo --interval=60 --trigger=notify_only --prompt='x' --approve-automation
# 6. Voltar à TUI, selecionar a schedule, pressionar 'a' → grants-view abre
# 7. Pressionar 'esc' → volta para 'browse'
# 8. Pressionar 'x' → confirm-delete (já existia, smoke para garantir que ainda funciona)
# 9. Pressionar 'e' → editor $EDITOR abre (já existia, smoke)
```

Os testes nunca são executados da raiz de `source/opencode`.

---

## §7. Critérios de aceite

- [ ] `create()` removido de `layout.tsx` (L128-L234); signal `createDraft` removido; import `CreateInput` removido.
- [ ] `collectGrants` removido de `layout.tsx` (era dead após remoção de `create()` e `authorize()` antigo).
- [ ] `authorize()` antigo removido de `layout.tsx` (L235-L260); substituído por `openGrantsView()`.
- [ ] `Mode` em `types.ts` ganha `"grants-view"`; **mantém** `"dialog"`; `CreateInput` removido.
- [ ] `bindings.ts` remove binding `n`; `a` aponta para `grants`; novo branch para `mode === "grants-view"` com `cancelGrantsView`; branch `if (mode === "dialog" || mode === "edit") return []` **inalterado**.
- [ ] `browse.tsx` empty state atualizado (L53).
- [ ] `GrantsView` componente criado e renderizado no `<Switch>` quando `mode() === "grants-view"`.
- [ ] `confirm.tsx` (`ask()`) **inalterado**.
- [ ] `edit.ts` (`editSchedulePrompt`) **inalterado**.
- [ ] Footer `Keymap` em `browse` (Schedules) não menciona `n create`; menciona `a grants (read-only)`.
- [ ] Help panel atualizado.
- [ ] Slash `schedule-workshop.txt` orientado ao CLI.
- [ ] Testes atualizados; novos testes de `grants-view` passam.
- [ ] `bun typecheck` em todos os packages alterados passa.
- [ ] `bun test` focado passa.
- [ ] Smoke manual na TUI confirma que `n` é no-op, `a` abre o stub, `Esc`/`Ctrl+C`/`q` fecha o stub, `filterList()` (`/`) e `retryBlocked()` (`R` em run `uncertain`) continuam funcionando (DialogPrompt + `setMode("dialog")`).
- [ ] HTTP `POST /experimental/positronic/schedule` continua funcionando (smoke via CLI ou curl).
- [ ] CLI `positronic schedule add` continua funcionando.
- [ ] Schedules com `trigger=notify_only` ou `run_skill` continuam no banco (sem regressão de dados).

---

## §8. Riscos restantes

| Risco | Mitigação |
|---|---|
| Operador acostumado a usar `n` na TUI fica sem caminho | Empty state do browse, footer, help panel e slash `schedule-workshop.txt` orientam explicitamente o CLI. Slash `/schedule-add` também funciona. |
| Stub `grants-view` parece "incompleto" | Footer `Keymap` diz `a grants (read-only)`; texto do painel diz "Editing requires the CLI". |
| Quebrar `filterList()` ou `retryBlocked()` ao tocar em `bindings.ts` | Plano explicita manter `if (mode === "dialog" || mode === "edit") return []` **inalterado**. `setMode("dialog")` continua usado em L275 e L372. Smoke manual valida `/` (filter) e `R` (retry com acknowledge). |
| Regressão em `confirm-delete` (smoke) | Mantemos o teste existente `confirm-delete renders the typed-phrase dialog...`. Adicionar smoke manual no fluxo SC4. |
| Typecheck do submódulo após mudanças | `positronic-typecheck.sh` no pre-push hook; rodar antes do push. |
| Submódulo workflow: bump do gitlink não bate | Workflow padrão (submódulo commit → bump no super → pre-push hook dispara typechecks → push dos dois). |
| `GrantsView` recebe `read.error` sem `Error` instance | Plano usa `props.readError instanceof Error ? props.readError.message : String(props.readError ?? "unknown error")` — cobre o caso `Error` e `unknown`. Smoke com `read()` retornando 404 ou 500 confirma fallback amigável. |

---

## §9. Open questions

1. **`ask` em `confirm.tsx` é preservado** — confirmado pelo `Grep` da revisão: usado por `filterList()` (L373) e `retryBlocked()` (L276). Não remover.
2. **`collectGrants` é morto** — confirmado pelo `Grep`: definido em L21 e chamado apenas em L209 (create, sai) e L242 (authorize, sai). Remover.
3. **`CreateInput` em `types.ts` é morto** — confirmado pelo `Grep`: referenciado apenas em L61 (signal que sai) e na própria definição. Remover.
4. **Futuro: action `a` editor de grants?** — fora do escopo deste plano. Médio prazo: substituir o stub por um mini key-value editor (mesmo padrão de `ConfirmDeleteSchedule`). Custo: ~1-2 dias.
5. **Banner no detail panel para `trigger ≠ wake_session`?** — fora do escopo deste plano. Curto prazo (vide o diagnóstico original): banner `<Card tone="warn">` no detail panel. Custo: ~30 min, sem dependência do refactor atual.

---

## §10. Referências cruzadas

- [POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md) — plan pai (criação da TUI).
- [POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md](./POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) — capability de grants pré-aprovados.
- [POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md](./POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md) — aba Heartbeats (não muda neste plano).
- [POSITRONIC_F1_EXECUTION_PLAN.md](./POSITRONIC_F1_EXECUTION_PLAN.md) — fase F1 (Schedules entregue).
- [decisions/0010-schedules.md](../decisions/0010-schedules.md) — ADR vigente.
- [decisions/0011-policy-hierarchy.md](../decisions/0011-policy-hierarchy.md) — ADR vigente.
- [`packages/tui/src/feature-plugins/positronic/schedules/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx) — alvo do refactor.
- [`packages/tui/src/feature-plugins/positronic/schedules/confirm-delete.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/confirm-delete.tsx) — referência para o painel inline `grants-view`.
- [`packages/tui/src/feature-plugins/positronic/schedules/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts) — alvo do refactor.
- [`packages/tui/src/feature-plugins/positronic/schedules/browse.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/browse.tsx) — alvo do refactor.
- [`packages/tui/src/feature-plugins/positronic/schedules/types.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/types.ts) — alvo do refactor.
- [`packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx`](../../../source/opencode/packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx) — alvo do refactor.
- [`packages/opencode/src/command/template/positronic/schedule-workshop.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/schedule-workshop.txt) — alvo do refactor.
- [`packages/opencode/src/cli/cmd/positronic-schedule.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-schedule.ts) — referência do CLI que cobre a criação.
- [`packages/opencode/src/schedule/runtime.ts`](../../../source/opencode/packages/opencode/src/schedule/runtime.ts) — runtime que skipa `notify_only`/`run_skill` (inalterado neste plano).
- [`packages/positronic-schedule/README.md`](../../../source/opencode/packages/positronic-schedule/README.md) — admite o gap de dispatch (inalterado).