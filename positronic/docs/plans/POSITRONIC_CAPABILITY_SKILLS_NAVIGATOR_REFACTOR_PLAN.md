# POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN

> **Status:** rascunho (v1; aguardando aprovação para execução).
> **Date:** 2026-09-24
> **Owner:** `@positronic/skill-workshop` + `@positronic/skill-kit` + `@opencode-ai/tui`
> **Capability namespace:** `experimental.positronic.skill.*` (sem mudança) + sub-namespace preservado `experimental.positronic.skill.workshop.*`
> **ADRs vigentes:**
> [0013 — Skills Workshop](../decisions/0013-skill-workshop.md),
> [0018 — Skills management](../decisions/0018-skill-management.md),
> [0005 — Project organization](../decisions/0005-project-organization.md),
> [0006 — Permissive default](../decisions/0006-permissive-default.md)
> **Capability documents:**
> [`../capabilities/workshop.md`](../capabilities/workshop.md) (preservado),
> [`../capabilities/skill.md`](../capabilities/skill.md) (a criar/atualizar).
> **Planos irmãos:**
> - [`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md) (concluído em F4 — base do split global/local, slash commands `/skill-*`, e classe `SkillPlugin`).
> - [`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](./POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) (referência obrigatória; v1 stable; épicos 3–10).
> - [`POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md`](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) (concluído em 2026-09-21 — base da renomeação e do split global/local).
> **Entry point TUI:** `/skills-navigator` (slash canônico + palette `Open Skills Navigator` + keybind `Ctrl+Shift+K`).

Plano formal para refatorar a TUI `/skills-navigator` de **lista plana de
revisão de proposals** para **gestor estruturado de skills globais e
locais** espelhando o `/projects-navigator`. Cobre os 11 épicos do
projects-TUI que têm análogo em skills, **descarta** os que não têm
(tree walker, journal, capsule trust), e adiciona **três épicos
específicos** que o projects-navigator não tem (typed-phrase gate,
class asymmetry visual, e editing in place).

---

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Substituir o `SkillsLayout` em [`source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx`](../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx) (atualmente uma lista plana de proposals + dois tabs read-only de skills instaladas) por uma TUI split-pane com **gestão in-place de skills instaladas**, **edição via `$EDITOR` (LazyVim/lazygit-style)**, **gate de confirmação por classe** e **chrome contextual** (footer dinâmico + breadcrumb). |
| **Entry point da TUI** | **`/skills-navigator`** (slash canônico registrado pelo TUI plugin em [`routes.tsx`](../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)); keybind `positronic.skills-navigator.open` (`Ctrl+Shift+K`); palette command "Open Skills Navigator". Entrada duplicada `/skill-workshop` já foi removida (commit `9ba1df740`, 2026-09-23). |
| **Escopo v1 (skills-navigator)** | Frame com chrome contextual + tabs (staging/global/local) com sub-tabs (SKILL.md/FRONTMATTER/META) + edição in-place via `$EDITOR` para Local Skills + edição staged para Global Skills + typed-phrase gate para mutations globais + deleta RM-I-style para Local Skills + ConflictView + footer contextual. |
| **Fora do v1 (skills-navigator)** | Fuzzy filter, command palette `:`, auto-refresh polling, cards, drag&drop, edit inline (`<textarea>`), tree walker (skills são arquivos isolados, não há tree), journal (skills não têm journal), trust × sensitive gate (skills não têm trust — Global vs Local é a única dimensão). |
| **Capabilities HTTP** | **0 nova**. Reutiliza os endpoints `experimental.positronic.skill.list/show/edit/delete` e `experimental.positronic.skill.workshop.list/propose/inspect/approve/reject`. Os handlers existentes já retornam `SkillFile.content`, `expectedMtime`, `acknowledgeGlobal`. |
| **Capabilities CLI** | **0 nova**. A TUI **nunca** invoca uma CLI filha: `/skill-edit`, `/skill-delete` e `/skill-create` continuam disponíveis via slash commands, mas a TUI faz round-trip HTTP direto. |
| **Pacotes tocados** | `packages/tui`, `packages/opencode` (apenas se houver ajuste no handler HTTP — improvável), `packages/positronic-skill-workshop` (apenas tipos). Sem mudanças no servidor de capability. |
| **Riscos principais** | (1) `$EDITOR` não definido ou sem suspensão do renderer (mitigado por reuso de [`openEditor`](../../source/opencode/packages/tui/src/editor.ts)), (2) edição direta de Global Skill sem staged update (mitigado por gate `acknowledgeGlobal`), (3) `expectedMtime` race entre fetch e save (mitigado por `ConflictView` + reload/keep-draft, já implementado em 2026-09-23), (4) tab fragmentada quando Local Skills está vazio (mitigado por empty state explícito), (5) breadcrumb stale ao mudar de classe sem refresh (mitigado por signal derivado). |
| **Linhas estimadas** | ~600 (TUI) + ~200 (tests) + ~100 (docs) — aproximadamente 60 % do projects-navigator porque não há tree walker, journal nem trust. |
| **ADR requerida?** | **Não** — extensão de escopo da ADR 0013 (gestão pós-aprovação) e ADR 0018 (skill management). Nenhum contrato HTTP novo, nenhum schema novo, nenhum endpoint novo. |

### §0.1 Resultado da revisão (baseline confirmado)

Esta revisão foi feita contra `source/opencode` em `a02a9cacf`
(2026-09-23). Antes de iniciar qualquer story, as seguintes correções
já foram entregues e estão em produção:

1. A rota TUI já foi renomeada de `/skill-workshop` para
   `/skills-navigator` (commits `b76821b61` e `9ba1df740`), e a
   entrada duplicada slash `/skill-workshop` foi removida em
   `9ba1df740`. O `RequestError` por status HTTP (409/403) já
   substituiu a detecção por substring (commit `9ba1df740`).
2. O `ConflictView` em `edit.tsx` já tem handlers reais
   (`conflictReload` / `conflictKeepDraft`) registrados em
   `bindings.ts` (commit `9ba1df740`). A action `phraseInput`
   redundante foi removida.
3. O `closeRoute` já usa `navigateToReturnRoute(api)` em vez de
   `navigate("home")` (commit `9ba1df740`), alinhado com
   projects-navigator.
4. O `<InstalledSkill>` em `detail.tsx` já usa `TextAttributes.BOLD`
   em vez do literal `1` (commit `9ba1df740`).
5. O `onMount(() => void refresh())` substituiu o
   `createResource(() => true, refresh)` inerte (commit
   `9ba1df740`).

**Nenhuma revisão adicional de pré-condição é obrigatória.** O ponto
de partida é o layout atual de 3 tabs com proposals/skills em lista
plana.

### §0.2 Diferenças estruturais entre projects-navigator e skills-navigator

| Projects | Skills | Por que difere |
|---|---|---|
| 1 classe (`ProjectSummary`) × 3 estados (open/closed/broken) | **2 classes** (`global` × `local`) × sem estados | Skills não têm "aberto/fechado"; a única dimensão de classe é Global vs Local. |
| Sub-artefatos por projeto: `PROJECT.md` + `policy.json` + `journal` | **1 artefato por skill**: `SKILL.md` + frontmatter YAML inline | Skills têm um único arquivo por entry; o "conteúdo" é markdown com frontmatter. |
| Trust dimension (`full`/`default`/`minimal`) × sensitive dimension | **Gate por classe**: Global requer typed-phrase, Local não | Global = cross-machine, Local = projeto. O gate explícito é a protection. |
| File tree do `projectRoot` (depth-bounded, gitignore) | **Não há tree** — uma skill = um arquivo isolado | Skills não formam hierarquia navegável. |
| Editor sobre qualquer arquivo da tree (`EditArbitrary`) | Editor apenas sobre o `SKILL.md` da skill selecionada (`EditInstalledSkill`) | Análogo direto, escopo reduzido. |
| Journal por projeto (`JournalResponse`) | **Não há journal** | Skills são declarativas; o "audit trail" é o `staging` (proposals). |
| Confirm-delete com digitação do nome (rm -I) | Confirm-typed-phrase (`update global skill <name>`) + rm -I para delete local | Substitui a frase global por uma classe de typed-phrase genérica. |

---

## §1. Pré-requisitos

Verificar antes de começar a implementar:

- [ ] Bun >= 1.2 instalado (`bun --version`)
- [ ] Submódulo `source/opencode/` em dia: `git submodule update --init --recursive`
- [ ] Working tree limpo: `git status --short` vazio no submódulo
- [ ] `bun turbo typecheck` verde (40/40 pacotes) — baseline confirmado em `a02a9cacf`
- [ ] `bun turbo test --filter='@opencode-ai/tui'` com 0 quebras novas (alguns falham preexistentes; ver §13)
- [ ] `bun turbo test --filter='@positronic/skill-workshop'` verde
- [ ] Branch `main` sincronizada com `origin/fork-tracking-main` (push alvo do submódulo)
- [ ] Cópia local de `vim`/`nvim` (LazyVim) e/ou `nano` para testar `EDITOR` (vide §9)
- [ ] Leitura completa de [`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](./POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) (referência de processo), [`projects-TUI-layout.md`](./projects-TUI-layout.md) (wireframes) e [`projects/README.md`](../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/README.md) (entry point de código).

---

## §2. Arquitetura proposta

### §2.1 Estrutura de arquivos (após implementação)

```
source/opencode/packages/
├── tui/
│   └── src/feature-plugins/positronic/
│       ├── routes.tsx                              [edit]  título "Skills Navigator"
│       ├── skills/
│       │   ├── README.md                           [edit]  visão geral v1 + keymap/limits
│       │   ├── bindings.ts                         [edit]  + tab-*, + confirm-typed-phrase, + edit-local-in-place
│       │   ├── browse.tsx                          [edit]  suporta list-mode (proposals vs installed) + ícone de classe
│       │   ├── chrome.tsx                          [new]   Card/StatusBadge/KeyHint (espelhado de projects/chrome.tsx)
│       │   ├── confirm.tsx                         [edit]  ConfirmTypedPhrase unificado, ConfirmReject mantido, rm-I-style delete
│       │   ├── detail.tsx                          [edit]  InstalledSkill com sub-tabs (SKILL.md/FRONTMATTER/META) + painéis IDENTITY/META
│       │   ├── edit.tsx                            [edit]  EditInstalledSkill (análogo a EditStructured) + ConflictView diff
│       │   ├── filter.tsx                          [edit]  skill-agent badge (filtro por agente no staging)
│       │   ├── layout.tsx                          [edit]  compose Frame + tabs + panels + state machine
│       │   ├── loading.tsx                         [edit]  Loading/ErrorView (sem mudança de contrato)
│       │   ├── tabs.tsx                            [edit]  SkillTabs com badge de classe
│       │   ├── trust.ts                            [new]   actionFor(scope, operation) — typed-phrase vs direct vs blocked
│       │   └── types.ts                            [edit]  Mode com tab-staging/tab-global/tab-local, EditStatus, ClassFilter
│       └── projects/                                [reference, sem mudança]
└── positronic-skill-workshop/                       [reference, sem mudança]
    └── src/protect.ts                              [reference, sem mudança]
```

### §2.2 Estado da máquina

A máquina de estados v2 preserva os 5 modos atuais e adiciona 3
modos derivados do escopo da operação:

```text
                     ┌────────────────┐
                     │  tabs (idle)   │ ← default após refresh
                     └───────┬────────┘
        ┌────────────────────┼─────────────────────┐
        │                    │                     │
┌───────▼──────┐    ┌────────▼────────┐   ┌────────▼────────┐
│ tab-staging  │    │   tab-global    │   │   tab-local     │
│  (review)    │    │ (Global Skills) │   │ (Local Skills)  │
└──────┬───────┘    └────────┬────────┘   └────────┬────────┘
       │                    │                     │
       │ enter→approve      │ enter→open detail   │ enter→open detail
       │ x→reject           │ e→confirm-typed-phrase(update) → edit staged
       │                    │ d→confirm-typed-phrase(delete) → rm-I
       │                    │ e→(no edit in place for Global)
       │                    │                     │ e→edit in place (no gate)
       │                    │                     │ d→confirm-typed-phrase(delete-local) → rm-I
       ▼                    ▼                     ▼
┌────────────────┐  ┌───────────────────┐  ┌──────────────────┐
│confirm-reject  │  │confirm-typed-     │  │confirm-typed-    │
│                │  │phrase(update-     │  │phrase(delete-    │
│                │  │global)            │  │local) — rm-I     │
└────────────────┘  └───────────────────┘  └──────────────────┘
```

**Mudanças concretas** em `types.ts:Mode`:

```ts
export type Mode =
  | "tabs"             // id, default
  | "tab-staging"      // review queue
  | "tab-global"       // installed Global Skills
  | "tab-local"        // installed Local Skills
  | "filter"           // live filter input
  | "confirm-typed-phrase" // unifica confirm-global + rm-I delete-local
  | "confirm-reject"   // reason prompt para rejection
  | "edit"             // $EDITOR owns terminal
  | "help"             // keymap overlay
  | "loading"
  | "error"
```

Os modos `confirm-global` e `confirm-local` são **unificados** em
`confirm-typed-phrase` com discriminator `op: "update" | "delete" | "delete-local"`.

### §2.3 Confirmação typed-phrase: contrato

A nova frase gate substitui a frase hardcoded atual
(`update global skill <name>`) por um discriminador tipado:

```ts
// trust.ts
export type TypedPhraseOp = "update-global" | "delete-global" | "delete-local"

export type ActionResult =
  | { readonly kind: "direct" }                                  // edit-local, view
  | { readonly kind: "phrase"; readonly phrase: string; readonly op: TypedPhraseOp }
  | { readonly kind: "blocked"; readonly reason: string }        // futuro: policies, trust

export function actionFor(
  scope: SkillScope,             // "global" | "local"
  operation: "view" | "edit" | "delete",
  name: string,
): ActionResult {
  if (operation === "view") return { kind: "direct" }
  if (scope === "local") {
    if (operation === "delete") {
      // rm-I: o operador digita o nome da skill
      return { kind: "phrase", op: "delete-local", phrase: name }
    }
    return { kind: "direct" } // edit-local: direto
  }
  // scope === "global"
  if (operation === "edit") return { kind: "phrase", op: "update-global", phrase: `update global skill ${name}` }
  if (operation === "delete") return { kind: "phrase", op: "delete-global", phrase: `delete global skill ${name}` }
  return { kind: "blocked", reason: "unknown global operation" }
}
```

O `ConfirmTypedPhrase` (substitui `ConfirmGlobal`) renderiza o
prompt correto para cada op, e o servidor já trata o gate
uniformemente via `acknowledgeGlobal: true` (Global) ou diretamente
(Local com nome digitado).

### §2.4 Estrutura visual

A composição visual após v1:

```
┌────────────────────────────────────────────────────────────┐
│ ❮ Skills Navigator › Global › release-mvp     [? help · esc]│  ← header
├─────────────────────────────┬──────────────────────────────┤
│ [staging (3)] [global (5)]  │ FRONTMATTER · META           │  ← sub-tabs
│ [local (2)]                 │ ─────────────────────────────│
│                             │ ┌─ IDENTITY ────┬─ META ─────┐│
│ G release-mvp     *         │ │ Global Skill   │ path: ~/.c…││
│ G agent-of-the-week         │ │ release-mvp   │ mtime: 2h  ││
│ G weekly-digest             │ │ description:… │ size: 4.2kB││
│ G skill-creator             │ └───────────────┴─────────────┘│
│ G positronic-runbook        │ ┌─ BODY ────────────────────┐ │
│                             │ │ # release-mvp             │ │
│                             │ │ ## Verify                  │ │
│                             │ │ bun test                   │ │
│                             │ └────────────────────────────┘ │
├─────────────────────────────┴──────────────────────────────┤
│ Skills: 5 · scope: global    e edit · d delete · ? help · ⏎ view│  ← footer
└────────────────────────────────────────────────────────────┘
```

---

## §3. Épicos

Onze épicos, cada um isolável em um commit. Os seis primeiros são
**portados de projects-TUI**; os três seguintes são **específicos de
skills**; os dois últimos são **polimento**.

### Épico 1 — `Frame` com chrome contextual

Portar o chrome do projects/frame.tsx para skills. Não há mudança de
comportamento — só visual. Header com breadcrumb (`Skills › <tab> ›
<item>`), footer contextual por mode (`enter approve · x reject · …
em staging`; `e edit · d delete · ⏎ view · esc back em global`).

**Arquivos:**
- `skills/layout.tsx` — usar `<Frame>` em vez de `<box>` raw.
- `skills/frame.tsx` — re-exporta o `Frame` de `../projects/frame`
  (sem fork) ou copia inline (~60 linhas).

**DoD:**
- Header mostra `❮ Skills Navigator › <tab>` quando em `tabs`; `› <item>` quando item selecionado.
- Footer muda em tempo real com base em `mode()` (5 strings diferentes: tabs/tab-*/confirm-typed-phrase/confirm-reject/edit).
- Test: `bun test …/skills-frame.test.tsx` cobre 5 wireframes 80×24.

### Épico 2 — `chrome.tsx` com `Card`, `StatusBadge`, `KeyHint`

Portar o chrome de `projects/chrome.tsx`. Componentes puros (sem
lógica de negócio). Reduz duplicação visual entre `<InstalledSkill>`,
`<ProposalDetail>` e os painéis `<EditInstalledSkill>`.

**Arquivos:**
- `skills/chrome.tsx` (novo).

**DoD:**
- `<Card tone="info" | "muted" | "danger" | "warn" title="...">`.
- `<StatusBadge kind="saved" | "error" | "warn" | "info" label="...">`.
- `<KeyHint keys={["y reload", "n keep draft", "esc cancel"]}>`.

### Épico 3 — `trust.ts` com `actionFor(scope, operation, name)`

Tabela pura (sem side effects). Análoga a `projects/trust.ts` mas
sem a dimensão `sensitive`.

**Arquivos:**
- `skills/trust.ts` (novo).
- `skills/types.ts` — adicionar `ActionResult`, `TypedPhraseOp`.

**DoD:**
- Função pura `actionFor(scope, op, name)` retornando `ActionResult`.
- Tabela de testes cobrindo 8 combinações: `local × {view,edit,delete}`, `global × {view,edit,delete}`, mais edge cases (`name` com espaços, `name` vazio).
- Test: `bun test …/skills-trust.test.ts`.

### Épico 4 — `ConfirmTypedPhrase` unificado

Substitui `ConfirmGlobal` + adiciona `delete-local` rm-I. Renderiza
o prompt correto para cada `op`.

**Arquivos:**
- `skills/confirm.tsx` — remover `ConfirmGlobal`, adicionar
  `ConfirmTypedPhrase` com discriminator.
- `skills/bindings.ts` — remover `confirmGlobal`/`cancelGlobal`
  separados; manter `confirmTypedPhrase` / `cancelTypedPhrase` /
  `confirmReject` / `cancelReject`.
- `skills/layout.tsx` — actions renomeadas; `phraseInput` redundante
  removido (já entregue em `9ba1df740`).

**DoD:**
- `ConfirmTypedPhrase` aceita `op: TypedPhraseOp` e renderiza o
  prompt certo.
- Server-side já trata `acknowledgeGlobal: true` para Global; Local
  com nome digitado = `expectedMtime: 0` direto (sem guard).
- A frase `delete local skill <name>` substitui a ausência atual de
  guard para delete local.
- Test: `bun test …/skills-confirm.test.tsx` cobre 3 op + cancel +
  typing mismatch.

### Épico 5 — `<InstalledSkill>` com sub-tabs `SKILL.md` / `FRONTMATTER` / `META`

Reorganizar `<InstalledSkill>` em 3 sub-tabs (espelhado de
`<ProjectTabs>`):
- **SKILL.md** — markdown renderizado (igual a v1).
- **FRONTMATTER** — YAML estruturado (sem mudar o parser; apenas
  renderizar como `<code filetype="yaml">`).
- **META** — painéis `IDENTITY` (nome, scope, description) +
  `META` (path, mtime, size).

A skill detail ainda mostra o conteúdo principal; os sub-tabs são
dentro do painel direito.

**Arquivos:**
- `skills/tabs.tsx` — adicionar `<SkillDetailTabs>` (SKILL.md /
  FRONTMATTER / META).
- `skills/detail.tsx` — refatorar `<InstalledSkill>` para usar
  `<SkillDetailTabs>`.

**DoD:**
- `1` / `2` / `3` switch entre sub-tabs (em adição aos `1` / `2` /
  `3` dos tabs principais, há de se resolver o conflito de keybind;
  vide §3.6 épico 6).
- META mostra `path`, `mtime`, `size` formatados.
- FRONTMATTER mostra o YAML cru em fonte monoespaçada.
- Test: `bun test …/skills-detail.test.tsx` cobre 3 sub-tabs × 2
  scopes.

### Épico 6 — Tabs principais com badge de classe e keymap sem colisão

Os tabs principais (`staging` / `global` / `local`) usam `1` / `2` /
`3`. Os sub-tabs do detalhe (`SKILL.md` / `FRONTMATTER` / `META`)
também querem usar `1` / `2` / `3`. Resolução:

- `tab-XXX` mode → `1`/`2`/`3` = switch tab principal.
- Quando uma skill está selecionada e o painel direito tem foco
  (estado `detail-focus`), `1`/`2`/`3` = switch sub-tab. Caso
  contrário, switch tab principal.

Implementação: split focus state em `Pane = "list" | "detail"` (já
existe em projects) e o keymap decide por `pane` antes de decidir por
`mode`.

**Arquivos:**
- `skills/layout.tsx` — adicionar `pane` signal, propaga ao
  `useSkillsBindings`.
- `skills/bindings.ts` — keymap condicional por pane.

**DoD:**
- `tab` move foco entre list e detail.
- `1`/`2`/`3` em `list-focus` = tab principal; em `detail-focus` =
  sub-tab.
- Footer indica `[pane: list]` ou `[pane: detail]`.
- Test: `bun test …/skills-keymap.test.tsx`.

### Épico 7 — `<EditInstalledSkill>` (análogo a `<EditStructured>`)

Componente próprio para o estado de edição. Renderiza `Card` "Edit
SKILL.md", `<StatusPanel>` com `loading` / `ok` / `conflict` /
`error`, e o `ConflictView` com diff side-by-side entre
`status.current.content` e `status.draft`.

A função `runEdit(scope, name)` em `layout.tsx` (já refatorada em
`9ba1df740` para detectar 409/403) é portada para
`skills/edit.tsx` como `runEditInstalledSkill`.

**Arquivos:**
- `skills/edit.tsx` — adicionar `<EditInstalledSkill>`,
  `spawnEditorOnSkill`, `runEditInstalledSkill` (extração da lógica
  de layout.tsx).
- `skills/layout.tsx` — remover `runEdit`, chamar
  `runEditInstalledSkill` direto.

**DoD:**
- `e` em `tab-local` → editor abre tmp `/tmp/opencode-editor-XXXX/release-mvp.md`
  com `SKILL.md` carregado; `vim`/`nvim`/`nano` funcionam.
- 409 → `<ConflictView>` com diff side-by-side. `y` reload, `n` keep
  draft, `esc` cancel. (Handlers já entregues em `9ba1df740`).
- 403 → red banner "Refusing global mutation: phrase mismatch"
  (já implementado em `9ba1df740`).
- Test: `bun test …/skills-edit.test.tsx` cobre 4 status (loading,
  ok, conflict com diff, error) + 2 modos de editor (vim e no-editor
  via env override).

### Épico 8 — Diff visual em `<ConflictView>`

A v1 mostra `y reload · n keep my draft · esc cancel` sem diff
visual. Acrescentar `<code>` lado a lado com `current.content` e
`draft`. Não há merge; o operador decide qual manter.

**Arquivos:**
- `skills/edit.tsx` — `<ConflictView>` com dois `<code>`.

**DoD:**
- Renderiza dois painéis: `current.content` (servidor) e `draft`
  (do `$EDITOR`).
- Não há highlight de diff linha-a-linha na v1 (espaço; decisão
  conscious). Apenas mostra os dois lados.
- Test: snapshot 80×24 do `<ConflictView>`.

### Épico 9 — Class asymmetry visual em `<Tab.Staging>`

A aba `staging` mostra `ProposalSummary[]` misturadas (Global +
Local). Separar visualmente em dois grupos:

```
▼ Global Skill (3)              ← header agrupado
  staged create skill-creator by agent-1
  staged update release-mvp by agent-1
  staged delete release-mvp by agent-1
▼ Local Skill (2)               ← header agrupado
  staged create project-bootstrap by agent-2
  staged update project-bootstrap by agent-2
```

Implementação: filtro na própria `browse.tsx`, dividindo
`items` por `scope` antes de renderizar. Mantém cursor único
(`selectedIndex` é índice na lista concatenada).

**Arquivos:**
- `skills/browse.tsx` — adicionar prop `groupByScope?: boolean` (default
  false para tabs `global` / `local`, true para `staging`).
- `skills/layout.tsx` — passar `groupByScope={mode() === "tab-staging"}`.

**DoD:**
- `tab-staging` mostra headers `▼ Global Skill (N)` e
  `▼ Local Skill (N)` quando há items.
- Cursor move entre os dois grupos como se fosse uma lista única.
- Filtro (`/`) opera sobre ambos os grupos.
- Test: snapshot `tab-staging` com 5 proposals (3 Global + 2 Local).

### Épico 10 — Filtro por agente (`/agent <id>` ou `g` para agrupar)

Adicional opcional: tecla `g` em `tab-staging` entra em
`filter-mode` pré-preenchido com `/agent <id>` do item selecionado,
ou toggle "agrupar por agente". Decidir na execução se vale o
esforço.

**Escopo reduzido:** este épico pode ser descartado se a v1
priorizar breadth. Implementação opcional; DoD abaixo é
condicional.

**DoD (se implementado):**
- `g` em `tab-staging` agrupa proposals por `agentID` em vez de
  por `scope` (toggle).
- Footer indica `[group: scope]` ou `[group: agent]`.

### Épico 11 — Polimento

- Empty states explícitos (`no proposals`, `no Global Skills`, `no
  Local Skills`) com `[ ! ]` ícone (de `projects/browse.tsx`).
- Keybind `H` toggle `help` overlay (de `projects/help.tsx` se
  existir).
- Keybind `R` refetch (já existe em `bindings.ts`).
- Padronização de cores usando `theme.current.primary` /
  `textMuted` (já consistente).

---

## §4. Reuso de código

### §4.1 Reuso de projects/

- [`Frame`](../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx) — re-exportar em `skills/frame.tsx`. Zero mudança.
- [`openEditor`](../../source/opencode/packages/tui/src/editor.ts) — reusar tal qual; extensão `md` (default) casa com `SKILL.md`.
- Padrão `RequestError` de [`projects/layout.tsx:31-37`](../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/layout.tsx#L31-L37) — já portado para `skills/layout.tsx:31-50` em `9ba1df740`.

### §4.2 Não reusar de projects/

- `<ProjectsBrowse>`, `<ProjectsFilter>`, `<ProjectTree>` — cada um tem semântica específica de projetos.
- `<ProjectTabs>` (3 sub-tabs) — reescrito com nomes específicos de skills (SKILL.md / FRONTMATTER / META).
- `<ProjectDetail>` (IDENTITY / META / FILES / JOURNAL / ACTIVITY) — skills têm 2 painéis (IDENTITY / META) + BODY; sem JOURNAL, sem FILES.
- `<ConfirmClose>`, `<ConfirmEdit>`, `<ConfirmDelete>` — substituídos por `ConfirmTypedPhrase` único.
- `actionFor(trust, sensitive)` em [`projects/trust.ts`](../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/trust.ts) — substituído por `actionFor(scope, op, name)` (sem dimensão `sensitive`).

---

## §5. HTTP: zero mudança

| Capability | Status |
|---|---|
| `GET /experimental/positronic/skill/list` | já retorna `{ skills: SkillSummary[] }` (sumário sem conteúdo) |
| `GET /experimental/positronic/skill/show` | já retorna `{ ...SkillSummary, content }` |
| `POST /experimental/positronic/skill/edit` | já aceita `expectedMtime`, `acknowledgeGlobal`, retorna 409 em mtime mismatch, 403 em falta de acknowledge |
| `POST /experimental/positronic/skill/delete` | já aceita `acknowledgeGlobal` |
| `POST /experimental/positronic/skill.workshop/propose` | preservado (criação de proposals) |
| `POST /experimental/positronic/skill.workshop/approve` | preservado |
| `POST /experimental/positronic/skill.workshop/reject` | preservado |

Nenhum schema muda. Nenhum endpoint novo. Nenhum header novo.

---

## §6. Fluxos críticos (storyboards ASCII)

### §6.1 Edit Local Skill com LazyVim

```
OPERATOR                       TUI                                $EDITOR
─────────────────────────────────────────────────────────────────────────
<l:navigator>
<tab-local>
<e>
                               [Card "Edit SKILL.md"]
                               [Card "$EDITOR · waiting"]
                                                              nvim /tmp/opencode-editor-XXXX/project-guide.md
                                                              Space-e → edit mode
                                                              :w → save (sem fechar)
                                                              :wq → save & quit
                                                              ─── $EDITOR exits 0 ───
                               [StatusBadge "saved."]
                               refresh → setFileState
                               show "saved. (mtime updated)"
<esc> back to tab-local
```

### §6.2 Conflict em edit Local

```
<l:navigator>
<tab-local>
<e>                            [Card "$EDITOR"]
                                                              nvim SKILL.md (mtime: T0)
                                                              ─── $EDITOR exits 0 ───
                                                              ─── meanwhile, agent writes SKILL.md (mtime: T1 > T0) ───
                               POST /skill/edit (expectedMtime: T0)
                               → 409 + { current: { content, mtime: T1 } }
                               [ConflictView]
                                 [code current.content]
                                 [code draft]
                                 [y reload · n keep draft · esc cancel]
<y>                              reload + reopen editor with fresh.content
<n>                              reopen editor with draft
<esc>                            [Card "canceled."]
```

### §6.3 Delete Global Skill (typed-phrase gate)

```
<l:navigator>
<tab-global>
<d>                            actionFor(global, delete, release-mvp)
                                 → { kind: "phrase", op: "delete-global",
                                     phrase: "delete global skill release-mvp" }
                               [ConfirmTypedPhrase]
                                 Type exactly:
                                 delete global skill release-mvp
                                 [_____________________]
<delete global skill release-mvp> + <return>
                                     [StatusBadge "staging..."]
                                     POST /skill.workshop/propose { op: delete, scope: global }
                                     → 201 { id, scopeLabel, status: staged }
                                     [Card "staged. approve in /skill-workshop."]
```

### §6.4 Delete Local Skill (rm-I-style)

```
<l:navigator>
<tab-local>
<d>                            actionFor(local, delete, project-guide)
                                 → { kind: "phrase", op: "delete-local",
                                     phrase: "project-guide" }
                               [ConfirmTypedPhrase]
                                 Type exactly:
                                 project-guide
                                 [_____________________]
<project-guide> + <return>
                                     POST /skill/delete { scope: local }
                                     → 200 { deletedAt }
                                     [StatusBadge "deleted."]
                                     refresh → list update
```

### §6.5 Approve Global proposal (rejeitado, retorna erro)

```
<l:navigator>
<tab-staging>
<enter>                         POST /skill.workshop/approve { id, acknowledgeGlobal: false }
                                  → 403 forbidden-global-action
                                  [StatusBadge "refusing: ack required"]
<esc>                            back to staging
<enter> again (sem phrase gate para approve)
                                  → mesmo 403 — mas UX precisa melhorar:
                                  abrir ConfirmTypedPhrase { op: "approve-global" }
                                  frase: "approve global proposal <id>"
```

**Ponto de fricção identificado:** a approval de Global proposal
**também** precisa de typed-phrase gate, mas o código atual trata
approve como "enter direto". Solução: aplicar
`actionFor(global, "approve", proposal.name)` no keymap, abrindo o
`ConfirmTypedPhrase` com `op: "approve-global"`.

---

## §7. Backward compatibility

- O slash `/skills-navigator` permanece; o keybind `Ctrl+Shift+K`
  permanece; a palette permanece.
- Os slash commands `/skill-list`, `/skill-show`, `/skill-edit`,
  `/skill-delete`, `/skill-create` permanecem inalterados.
- Os endpoints HTTP permanecem inalterados.
- O package `@positronic/skill-workshop` permanece com mesmo nome
  (`@positronic/skill-workshop`); o capability namespace
  `experimental.positronic.skill.*` permanece.

**Quebra intencional:** o componente `<ConfirmGlobal>` em
`skills/confirm.tsx` é removido em favor de `<ConfirmTypedPhrase>`.
Se algum teste externo (em outro package) importar
`<ConfirmGlobal>`, ajustar para `<ConfirmTypedPhrase op="update-global">`.
**Ação:** grep `ConfirmGlobal` em todos os pacotes antes de remover.

---

## §8. Risks and mitigations

| Risco | Mitigação |
|---|---|
| `$EDITOR` não definido | Já tratado em [`editor.ts:64-69`](../../source/opencode/packages/tui/src/editor.ts#L64-L69): retorna `_tag: "no-editor"` com mensagem clara. TUI mostra banner vermelho "no $EDITOR configured; set EDITOR=vim". |
| `$EDITOR` não suspende renderer | Já tratado em [`editor.ts:95-141`](../../source/opencode/packages/tui/src/editor.ts#L95-L141): `suspend` + `clear` antes; `resume` + `requestRender` em `finally`. |
| `expectedMtime` race entre fetch e save | Já tratado em `skills/edit.tsx` com `<ConflictView>` + handlers `conflictReload` / `conflictKeepDraft` (entregue em `9ba1df740`). |
| Editor abre arquivo grande (>1MB) | Skill files são markdown humano-escrito; tamanho típico <50KB. Sem preocupação. |
| Tab fragmentada quando Local Skills vazio | Empty state explícito `[ ! ] no Local Skills registered` (Épico 11). |
| Breadcrumb stale ao mudar de classe | Signal derivado de `mode()` + `selectedIndex()`; recomputa em `createMemo`. |
| Keymap collision `1`/`2`/`3` (tab vs sub-tab) | Resolvido por `Pane` (Épico 6): `list-focus` → tab principal, `detail-focus` → sub-tab. Footer indica foco. |
| Sub-tab FRONTMATTER parsing falha | Fallback: renderizar conteúdo bruto sem parse YAML (v1 não exige parser novo; só `<code filetype="yaml">`). |
| Confirm-delete local sem `acknowledgeGlobal` mas sem guard forte | Typed-phrase `delete local skill <name>` é rm-I-style: o operador digita o nome da skill (case-sensitive). Server trata `scope: "local"` sem guard. **Atenção:** se o operador digitar errado, o servidor recusa (futuro); na v1, **client-side validation** (`typedBuffer === name`) já bloqueia. |
| Approve Global proposal sem ack | Aplicar `actionFor(global, "approve", name)` (Épico 6 com §6.5): typed-phrase `approve global proposal <id>`. |

---

## §9. Tests

### §9.1 Wireframes

`bun test …/skills-wireframes.test.tsx` (estende o atual). Cobre:

- 8 wireframes 80×24: `tabs` (3 modos: idle / proposal / skill
  selected), `tab-staging` (com e sem grouping), `tab-global`,
  `tab-local`, `confirm-typed-phrase` (3 op: update-global,
  delete-global, delete-local), `confirm-reject`, `edit`
  (loading / ok / conflict), `help` overlay.
- 4 wireframes 100×40: `tab-global` com sub-tab FRONTMATTER ativa;
  `tab-local` com sub-tab META ativa; `<ConflictView>` com diff;
  `<InstalledSkill>` com 2 sub-tabs side-by-side.

### §9.2 Trust table

`bun test …/skills-trust.test.ts` (novo). Cobre as 8 combinações de
`scope × operation` retornando o `ActionResult` correto, com
property-based tests para `name` com caracteres especiais (espaço,
hífen, underscore, unicode).

### §9.3 Keymap smoke

`bun test …/skills-keymap.test.tsx` (novo). Cobre:

- `tab-staging` + `enter` → approve (sem phrase se Local; com phrase se Global).
- `tab-local` + `e` → edit (sem phrase).
- `tab-local` + `d` → confirm-typed-phrase(delete-local).
- `pane === "detail"` + `1`/`2`/`3` → switch sub-tab.
- `pane === "list"` + `1`/`2`/`3` → switch tab principal.
- `confirm-typed-phrase` + `esc` → cancel e volta ao `tab-XXX`.

### §9.4 Editor integration

`bun test …/skills-edit.test.tsx` (novo, skip se `EDITOR` ausente).

- Mock `editor.ts` para retornar `_tag: "ok"` com `value` alterado;
  verifica que o POST é feito com `expectedMtime` correto.
- Mock `editor.ts` para retornar `_tag: "no-editor"`; verifica que
  o banner vermelho aparece.
- Mock `editor.ts` para retornar `_tag: "exit", code: 1`; verifica
  que `StatusBadge "editor exited non-zero"` aparece e nenhum POST
  é feito.
- Mock `api.request` para retornar 409; verifica que
  `<ConflictView>` renderiza com o diff.

### §9.5 Server-side contract

Os endpoints não mudam; testes existentes em
`packages/positronic-skill-workshop/test/` permanecem verdes.

---

## §10. Definition of done (global)

- [ ] 11 épicos entregues em PRs separados (ou agrupados por afinidade: Épicos 1+2+3+4+5+6 num PR, Épicos 7+8+9+10 num segundo, Épico 11 num terceiro).
- [ ] `bun turbo typecheck` verde (40/40 pacotes).
- [ ] `bun turbo test` sem regressões (alguns falham preexistentes; ver §13).
- [ ] `bun test …/skills-wireframes.test.tsx` passa.
- [ ] `bun test …/skills-trust.test.ts` passa.
- [ ] `bun test …/skills-keymap.test.tsx` passa.
- [ ] `bun test …/skills-edit.test.tsx` passa (skip se `EDITOR` ausente).
- [ ] `skills/README.md` atualizado com a v1 (4 modos + 3 sub-tabs + chrome + keymap + trust table + editor helper).
- [ ] `positronic/docs/TUIs/skills-TUI-layout.md` atualizado com novos wireframes.
- [ ] Push do submódulo em `main:fork-tracking-main`.
- [ ] Bump do gitlink no superproject.
- [ ] Smoke test manual: `bun dev` em `packages/tui`, abrir `/skills-navigator`, navegar entre tabs, editar uma Local Skill com LazyVim, aprovar uma Global proposal com phrase gate, deletar uma Local Skill com rm-I.

---

## §11. Out of scope (consciente)

- **Tree walker**: skills são arquivos isolados; não há tree. Replicar `projects/tree.tsx` aqui seria over-engineering.
- **Journal**: skills são declarativas; o "audit trail" é o `staging`. Sem `journal.tsx`.
- **Trust × sensitive**: skills têm uma única dimensão de classe (Global vs Local). Sem trust gate adicional.
- **Diff merge 3-way**: o `<ConflictView>` mostra os dois lados; merge é responsabilidade do operador no `$EDITOR`. Não há merge automático.
- **Multi-agent filter na v1**: épico 10 é opcional. Se descartado, adiar para v2 com base em uso real.
- **Fuzzy filter**: o filter atual usa substring + tokens (igual a projects). Não há fuzzy matching na v1.
- **Cards arrastáveis / drag&drop**: irrelevante para o domínio.
- **Auto-refresh polling**: o operador aciona `R` manualmente. Sem WS subscribe.

---

## §12. Decisões diferidas (para v2+)

1. **Cache de `SkillFile` por mtime**: a v1 refaz fetch a cada `R`. Cache client-side com invalidação por mtime economiza HTTP, mas adiciona complexidade. Diferir.
2. **Aprovação em lote**: a v1 aprova 1 proposal por vez. Batch approve (com typed-phrase única) economiza cliques quando há >10 proposals. Diferir.
3. **Diff merge visual**: ferramentas como `git merge-file` poderiam automatizar partes do conflict. Diferir — depende do editor (alguns editores têm merge UI built-in).
4. **Schema de proposal extendida** (campos `summary`, `riskScore`, `dependencies`): o schema atual é mínimo. Diferir para plano de capability.
5. **Undo de delete local**: a v1 não tem soft-delete. Diferir.

---

## §13. Erros preexistentes tolerados

Verificados em `a02a9cacf`:

- `@opencode-ai/console-support/console-core`: 6 testes falham por mudança de schema remoto (não relacionado). Tolerar.
- `packages/opencode/test/tool/php.test.ts`: falha em ambiente sem `php` instalado. Tolerar.
- 1 teste em `packages/tui/test/feature-plugins/positronic/projects-keymap.test.ts` (snapshots desatualizados pelo Épico 6 do projects-TUI). Tolerar até estabilização.

Se algum desses mudar durante a execução, tratar como regressão real.

---

## §14. Cronograma sugerido (não-estimativa em horas)

Ordem de execução sugerida (cada item = 1 commit + 1 push):

1. **Épico 1** — Frame com chrome contextual. Sem mudança de comportamento; visual imediato.
2. **Épicos 2 + 3** — `chrome.tsx` + `trust.ts`. Pré-requisitos para 4 e 5.
3. **Épico 4** — `ConfirmTypedPhrase`. Pré-requisito para 7 (delete local com gate).
4. **Épicos 5 + 6** — `<InstalledSkill>` com sub-tabs + resolução de keymap. Maior entrega visual.
5. **Épicos 7 + 8** — `<EditInstalledSkill>` + ConflictView com diff. Maior entrega de fluxo.
6. **Épicos 9 + 10 + 11** — Class asymmetry + filtro por agente (opcional) + polimento.

Cada commit passa por typecheck + test local + push canônico
(`main:fork-tracking-main` no submódulo + bump do gitlink no
superproject).

---

## §15. Related documents

- [`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](./POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) — referência obrigatória.
- [`projects-TUI-layout.md`](./projects-TUI-layout.md) — wireframes de referência.
- [`projects-TUI-preview.txt`](./projects-TUI-preview.txt) — ASCII consolidado de referência.
- [`projects/README.md`](../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/README.md) — entry point de código de referência.
- [`POSIITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](./POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) — nota: o documento original no repo tem typo (`POSIITRONIC`); este plano usa a grafia correta.
- [`skills-TUI-layout.md`](./skills-TUI-layout.md) — wireframes atuais (v1 obsoleta após esta refatoração; atualizar).
- [`skills/README.md`](../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/README.md) — entry point de código atual.
- [`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md) — capacidade irmã (split global/local).
- [`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — execução da capacidade irmã.
- [`POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md`](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) — base da nomenclatura.
- [ADR 0013 — Skills Workshop](../decisions/0013-skill-workshop.md)
- [ADR 0018 — Skills management](../decisions/0018-skill-management.md)
- [ADR 0007 — Projects registry](../decisions/0007-projects-registry.md) — referência (não vigente para skills).
- [TEST-GUIDE §TUI de skills](../../TEST-GUIDE.md#tui-de-skills) — guia de testes (atualizar).