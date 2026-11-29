# POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN

> **Status:** rascunho revisado (v2; aguardando aprovação para execução).
> **Date:** 2026-09-24
> **Owner:** `@positronic/skill-workshop` + `@opencode-ai/tui`
> **Capability namespace:** `experimental.positronic.skill.*` (sem mudança) + sub-namespace preservado `experimental.positronic.skill.workshop.*`
> **ADRs vigentes:**
> [0013 — Skills Workshop](../decisions/0013-skill-workshop.md),
> [0018 — Skills management](../decisions/0018-skill-management.md),
> [0005 — Project organization](../decisions/0005-project-organization.md),
> [0006 — Permissive default](../decisions/0006-permissive-default.md)
> **Capability documents:**
> [`skill-workshop.md`](../../../../docs/reference/capabilities/skill-workshop.md) e
> [`skill-manage.md`](../../../../docs/reference/capabilities/skill-manage.md) (preservados; regenerar
> somente se o contrato de capability mudar).
> **Planos irmãos:**
> [`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md`](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) (F4 concluído — base do split global/local, slash commands `/skill-*`, e classe `SkillPlugin`). O rascunho original `POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md` foi deletado em 2026-10-17 como duplicado.
> - [`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) (referência obrigatória; v1 stable; épicos 3–10).
> - [`POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md`](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) (concluído em 2026-09-21 — base da renomeação e do split global/local).
> **Entry point TUI:** `/skills-navigator` (slash canônico + palette `Open Skills Navigator` + keybind `Ctrl+Shift+K`).

Plano formal para evoluir a TUI `/skills-navigator`, que já possui três
tabs e split-pane, para um **gestor estruturado de skills globais e
locais** alinhado ao `/projects-navigator`. O plano reutiliza apenas os
padrões aplicáveis, descarta tree walker, journal e capsule trust, e
preserva a assimetria do domínio: Local Skills são mutadas diretamente;
Global Skills geram proposals e exigem confirmação textual tanto ao
staging quanto à aprovação.

---

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Refatorar o `SkillsLayout` em [`layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx), hoje um split-pane funcional porém com estado duplicado e chrome mínimo, para oferecer **gestão segura de skills instaladas**, **edição via `$EDITOR`**, **confirmação por escopo**, resolução real de conflito e navegação contextual. |
| **Entry point da TUI** | **`/skills-navigator`** (slash canônico registrado em [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)); keybind `positronic.skills-navigator.open` (`Ctrl+Shift+K`). Normalizar o título da palette para "Open Skills Navigator"; hoje ele é gerado como `Open skills-navigator`. A entrada duplicada `/skill-workshop` já foi removida. |
| **Escopo v1 (skills-navigator)** | Chrome contextual + tabs primárias (`staging`/`global`/`local`) + sub-tabs de detalhe (`SKILL.md`/`FRONTMATTER`/`META`) + edição direta de Local Skills + staging de updates/deletes globais + confirmação textual para mutações globais e delete local + `ConflictView` com conteúdo atual real + footer contextual. |
| **Fora do v1 (skills-navigator)** | Fuzzy filter, command palette `:`, auto-refresh polling, drag&drop, edição inline (`<textarea>`), navegação dos arquivos auxiliares de uma skill, journal e trust × sensitive gate. A ausência de tree é um limite das capabilities atuais, que expõem somente `SKILL.md`, não uma afirmação de que diretórios de skills nunca tenham assets/scripts. |
| **Capabilities HTTP** | **0 nova**. Reutiliza as capabilities `experimental.positronic.skill.{list,show,edit,delete}` e `experimental.positronic.skill.workshop.{list,inspect,approve,reject}`. `show` retorna `content` e `mtime`; `edit` recebe `expectedMtime`; requests globais recebem `acknowledgeGlobal`. |
| **Capabilities CLI** | **0 nova**. A TUI **nunca** invoca uma CLI filha: `/skill-edit`, `/skill-delete` e `/skill-create` continuam disponíveis via slash commands, mas a TUI faz round-trip HTTP direto. |
| **Pacotes tocados** | `packages/tui` + documentação. `packages/opencode` e `packages/positronic-skill-workshop` ficam somente como referências enquanto a premissa de zero mudança HTTP/schema for mantida. |
| **Riscos principais** | (1) `$EDITOR` ausente ou renderer mal retomado (mitigado pelo [`openEditor`](../../../source/opencode/packages/tui/src/editor.ts)), (2) `activeTab` e `mode=tab-*` divergirem, (3) 409 mostrar a versão antiga em vez do conteúdo atual, (4) `reload` e `keep-draft` executarem o mesmo fluxo, (5) falha ao listar Local Skills ser mascarada como lista vazia, (6) aprovação global sobrescrever uma alteração posterior porque proposals não carregam `baseMtime`. |
| **Linhas estimadas** | ~600 (TUI) + ~200 (tests) + ~100 (docs) — aproximadamente 60 % do projects-navigator porque não há tree walker, journal nem trust. |
| **ADR requerida?** | **Não** — extensão de escopo da ADR 0013 (gestão pós-aprovação) e ADR 0018 (skill management). Nenhum contrato HTTP novo, nenhum schema novo, nenhum endpoint novo. |

### §0.1 Resultado da revisão (baseline confirmado)

Esta revisão foi feita contra o superproject em `426d1f0bf`, cujo
gitlink aponta `source/opencode` para `9ba1df740` (2026-09-23). Antes de
iniciar qualquer story, as seguintes correções já estão entregues:

1. A rota TUI foi renomeada de `/skill-workshop` para
   `/skills-navigator` em `b76821b61`; a entrada slash duplicada foi
   removida em `ba19966e7`. O `RequestError` por status HTTP (409/403)
   substituiu a detecção por substring em `9ba1df740`.
2. O `ConflictView` em `edit.tsx` já tem bindings
   (`conflictReload` / `conflictKeepDraft`) e a action `phraseInput`
   redundante foi removida. Porém, ambos os bindings chamam o mesmo
   comportamento: o parâmetro `strategy` é ignorado, e o `current`
   exibido no 409 ainda é o snapshot anterior. Corrigir isso faz parte
   obrigatória dos Épicos 7 e 8.
3. O `closeRoute` já usa `navigateToReturnRoute(api)` em vez de
   `navigate("home")` (commit `9ba1df740`), alinhado com
   projects-navigator.
4. O `<InstalledSkill>` em `detail.tsx` já usa `TextAttributes.BOLD`
   em vez do literal `1` (commit `9ba1df740`).
5. O `onMount(() => void refresh())` substituiu o
   `createResource(() => true, refresh)` inerte (commit
   `9ba1df740`).

Também são débitos obrigatórios desta refatoração: remover a duplicação
`activeTab` × `mode=tab-*`, não converter qualquer erro de listagem local
em lista vazia e manter os índices de seleção válidos após filtro,
refresh ou mutation.

### §0.2 Diferenças estruturais entre projects-navigator e skills-navigator

| Projects | Skills | Por que difere |
|---|---|---|
| 1 classe (`ProjectSummary`) × 3 estados (open/closed/broken) | **2 classes** (`global` × `local`) × sem estados | Skills não têm "aberto/fechado"; a única dimensão de classe é Global vs Local. |
| Sub-artefatos por projeto: `PROJECT.md` + `policy.json` + `journal` | **1 artefato gerenciado nesta capability**: `SKILL.md` + frontmatter YAML inline | Diretórios de skill podem conter arquivos auxiliares, mas as capabilities v1 só expõem `SKILL.md`. |
| Trust dimension (`full`/`default`/`minimal`) × sensitive dimension | **Gate por escopo**: Global requer typed-phrase; Local só exige confirmação para delete | Global é user-scoped no host (`$POSITRONIC_HOME`); Local é project-scoped. |
| File tree do `projectRoot` (depth-bounded, gitignore) | **Sem tree na v1** | A API de skills não lista assets/scripts auxiliares. |
| Editor sobre qualquer arquivo da tree (`EditArbitrary`) | Editor apenas sobre o `SKILL.md` da skill selecionada (`EditInstalledSkill`) | Análogo direto, escopo reduzido. |
| Journal por projeto (`JournalResponse`) | **Não há journal** | Skills são declarativas; o "audit trail" é o `staging` (proposals). |
| Confirm-delete com digitação do nome (rm -I) | Confirm-typed-phrase (`update global skill <name>`) + rm -I para delete local | Substitui a frase global por uma classe de typed-phrase genérica. |

---

## §1. Pré-requisitos

Verificar antes de começar a implementar:

- [ ] Bun >= 1.2 instalado (`bun --version`)
- [ ] Submódulo `source/opencode/` em dia: `git submodule update --init --recursive`
- [ ] Working tree limpo: `git status --short` vazio no submódulo
- [ ] Typecheck focado verde: `./positronic/scripts/positronic-typecheck.sh`
- [ ] Testes TUI relevantes verdes, executados de `source/opencode/packages/tui/`
- [ ] Testes de `@positronic/skill-workshop` verdes, executados de `source/opencode/packages/positronic-skill-workshop/` caso o pacote seja alterado
- [ ] Branch `main` sincronizada com `origin/fork-tracking-main` (push alvo do submódulo)
- [ ] Cópia local de `vim`/`nvim` (LazyVim) e/ou `nano` para testar `EDITOR` (vide §9)
- [ ] Leitura completa de [`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) (referência de processo), [`projects-TUI-layout.md`](../TUIs/projects-TUI-layout.md) (wireframes) e [`projects/README.md`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/README.md) (entry point de código).

---

## §2. Arquitetura proposta

### §2.1 Estrutura de arquivos (após implementação)

```
source/opencode/packages/
├── tui/
│   └── src/feature-plugins/positronic/
│       ├── routes.tsx                              [edit]  título explícito da palette
│       ├── skills/
│       │   ├── README.md                           [edit]  visão geral v1 + keymap/limits
│       │   ├── actions.ts                          [new]   decisões puras de confirmação por escopo
│       │   ├── bindings.ts                         [edit]  activeTab/pane + confirm-typed-phrase
│       │   ├── browse.tsx                          [edit]  agrupamento de proposals + ícone de escopo
│       │   ├── confirm.tsx                         [edit]  ConfirmTypedPhrase unificado, ConfirmReject mantido, rm-I-style delete
│       │   ├── detail.tsx                          [edit]  sub-tabs SKILL.md/FRONTMATTER/META + parser de seções
│       │   ├── edit.tsx                            [edit]  EditInstalledSkill + ConflictView com versão atual
│       │   ├── filter.tsx                          [edit]  filtro aplicável às três tabs
│       │   ├── layout.tsx                          [edit]  estado canônico + fetch/mutations + chrome contextual
│       │   ├── loading.tsx                         [edit]  Loading/ErrorView (sem mudança de contrato)
│       │   ├── tabs.tsx                            [edit]  tabs primárias + detail tabs
│       │   └── types.ts                            [edit]  Mode, Pane, DetailTab, ConfirmationIntent
│       └── projects/
│           ├── frame.tsx                           [reuse, sem cópia]
│           └── chrome.tsx                          [reuse, sem cópia]
└── positronic-skill-workshop/
    └── src/protect.ts                              [reference, sem mudança]
```

### §2.2 Estado da máquina

A máquina v2 elimina a duplicação atual entre `activeTab()` e
`mode() === "tab-*"`. A tab ativa, o foco de pane e o modo transitório
são estados ortogonais:

```text
activeTab: staging ─────────── global ─────────── local
                │                 │                  │
                │ enter          │ e/d              │ e/d
                ▼                 ▼                  ▼
mode: browse ── confirm-typed-phrase ── edit ── confirm-reject
       │
       ├── filter
       └── help

pane: list ⇄ detail             (somente em mode=browse)
detailTab: skill-md | frontmatter | meta
```

**Mudanças concretas** em `types.ts:Mode`:

```ts
export type Mode =
  | "browse"           // default; activeTab decide a coleção
  | "filter"           // live filter input
  | "confirm-typed-phrase" // global mutation ou rm-I delete-local
  | "confirm-reject"   // reason prompt para rejection
  | "edit"             // $EDITOR owns terminal
  | "help"             // keymap overlay

export type Pane = "list" | "detail"
export type DetailTab = "skill-md" | "frontmatter" | "meta"
```

Loading/error pertencem aos `AsyncState` de cada recurso, não ao modo
global. Trocar tab não deve apagar um erro de outra tab nem bloquear as
coleções que carregaram com sucesso. Após filtro/refresh/mutation, cada
índice é limitado a `0..length - 1`; coleção vazia usa índice `0`, nunca
`-1`.

### §2.3 Confirmação typed-phrase: contrato

O componente de confirmação passa a receber uma intenção completa. A
frase global continua exatamente a definida na ADR 0018; aprovação não
introduz uma quarta frase `approve ...`.

```ts
// actions.ts
export type GlobalMutationOp = "create" | "update" | "delete"

export type ConfirmationIntent =
  | {
      readonly kind: "global"
      readonly operation: GlobalMutationOp
      readonly name: string
      readonly source: "installed" | "proposal"
    }
  | { readonly kind: "delete-local"; readonly name: string }

export type ActionResult =
  | { readonly kind: "direct" }
  | { readonly kind: "confirm"; readonly intent: ConfirmationIntent; readonly phrase: string }

export function actionForInstalled(
  scope: SkillScope,
  operation: "view" | "edit" | "delete",
  name: string,
): ActionResult {
  if (operation === "view") return { kind: "direct" }
  if (scope === "local") {
    if (operation === "edit") return { kind: "direct" }
    return { kind: "confirm", intent: { kind: "delete-local", name }, phrase: name }
  }
  const globalOperation = operation === "edit" ? "update" : "delete"
  return {
    kind: "confirm",
    intent: { kind: "global", operation: globalOperation, name, source: "installed" },
    phrase: `${globalOperation} global skill ${name}`,
  }
}
```

Para proposal global, a intenção usa `proposal.operation` e
`proposal.name`; assim, a frase é `create|update|delete global skill
<name>`, como exige a ADR. Proposal local é aprovada diretamente. O
`ConfirmTypedPhrase` valida igualdade case-sensitive no cliente e só
então envia `acknowledgeGlobal: true`. O servidor valida o booleano, não
recebe nem valida a frase. Delete local também é validado apenas no
cliente e não envia `acknowledgeGlobal` nem `expectedMtime`.

### §2.4 Estrutura visual

A composição visual após v1:

```
┌────────────────────────────────────────────────────────────┐
│ ❮ Skills Navigator › Global › release-mvp     [? help · esc]│  ← header
├─────────────────────────────┬──────────────────────────────┤
│ [staging (3)] [global (5)]  │ SKILL.md · [FRONTMATTER] · META│ ← sub-tabs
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

São dez épicos obrigatórios (1–9 e 11) e uma extensão opcional
(Épico 10). Cada épico obrigatório deve ser isolável em um commit; a
extensão não bloqueia o DoD da v1.

### Épico 1 — `Frame` com chrome contextual

O layout já usa `projects/frame.tsx`; não criar um wrapper nem copiar o
componente. Passar `title`, `hint`, `status`, `keymap` e `headerHint`
derivados de `activeTab`, `pane`, seleção e modo. No mesmo passo,
consolidar o estado canônico descrito em §2.2 e separar os estados
assíncronos de staging/global/local.

**Arquivos:**
- `skills/layout.tsx` — remover `mode=tab-*`, compor as props do
  `<Frame>` já importado e carregar as três coleções sem mascarar erro.
- `skills/types.ts` / `skills/bindings.ts` — adotar `Mode`, `Pane` e
  `activeTab` ortogonais.

**DoD:**
- Header mostra `❮ Skills Navigator › <tab>` e acrescenta `› <item>`
  quando houver seleção válida.
- Footer muda em tempo real para browse/filter/confirm/reject/edit/help.
- Falha da lista local aparece como erro/unavailable na tab local; não
  vira `[]`. As outras tabs continuam utilizáveis.
- A tab e o badge `staging` incluem somente proposals com
  `status === "staged"`; approved/rejected não recebem ações de review.
- Índices são normalizados depois de filter/refresh/mutation e nunca
  assumem `-1` em lista vazia.
- Em overlays, `escape` cancela o overlay e não fecha a rota. Para isso,
  skills deixa de registrar o `escape` global de `useCloseRoute` e usa
  bindings condicionais; `navigateToReturnRoute` continua sendo a única
  função de navegação de saída.
- Test: `bun test test/feature-plugins/positronic/skills-frame.test.tsx`
  a partir de `packages/tui`.

### Épico 2 — Reuso do chrome visual

Reusar diretamente os componentes genéricos já existentes em
`projects/chrome.tsx`. Duplicá-los em `skills/chrome.tsx` criaria dois
design systems que poderiam divergir.

**Arquivos:**
- `skills/detail.tsx`, `skills/edit.tsx`, `skills/confirm.tsx` — importar
  `Card`, `StatusBadge`, `KeyChip`, `SectionHeader` conforme necessário.

**DoD:**
- Usar a API real: `CardTone = info|warn|danger|muted` e
  `StatusKind = saved|loading|error|warn|info`.
- Usar `KeyChip`; não planejar um `KeyHint` inexistente.
- Snapshots comprovam que skills e projects continuam usando os mesmos
  primitives sem alterar os snapshots de projects.

### Épico 3 — `actions.ts` com decisões de confirmação

Tabela pura, sem side effects. O nome `trust.ts` é evitado porque skills
não usam `policy.trust`; o conceito aqui é confirmação por escopo.

**Arquivos:**
- `skills/actions.ts` (novo).
- `skills/types.ts` — adicionar `ActionResult` e `ConfirmationIntent`.

**DoD:**
- `actionForInstalled(scope, op, name)` cobre as 6 combinações de
  `scope × {view,edit,delete}`.
- `confirmationForProposal(proposal)` cobre create/update/delete global
  e aprovação direta local.
- Testar nomes válidos com hífen e o casing exato das frases. Nome vazio,
  espaços e unicode não são inputs válidos do wire contract e pertencem
  aos testes do service layer.
- Test: `bun test test/feature-plugins/positronic/skills-actions.test.ts`.

### Épico 4 — `ConfirmTypedPhrase` unificado

Substitui `ConfirmGlobal` + adiciona `delete-local` rm-I. Renderiza
o prompt correto para cada `op`.

**Arquivos:**
- `skills/confirm.tsx` — remover `ConfirmGlobal`, adicionar
  `ConfirmTypedPhrase` com discriminator.
- `skills/bindings.ts` — remover `confirmGlobal`/`cancelGlobal`
  separados; manter `confirmTypedPhrase` / `cancelTypedPhrase` /
  `confirmReject` / `cancelReject`.
- `skills/layout.tsx` — manter uma única `ConfirmationIntent`; a action
  `phraseInput` já foi removida em `9ba1df740`.

**DoD:**
- `ConfirmTypedPhrase` aceita `ConfirmationIntent` e renderiza o prompt
  certo para global create/update/delete e delete local.
- Global só envia `acknowledgeGlobal: true` após match exato; mismatch
  fica no cliente. Local delete envia somente `name`, `scope` e, se
  necessário, `projectPath`.
- No rm-I local, a frase é somente `<name>`, não `delete local skill
  <name>`.
- Test cobre as quatro apresentações, submit válido/inválido e cancel.

### Épico 5 — `<InstalledSkill>` com sub-tabs `SKILL.md` / `FRONTMATTER` / `META`

Reorganizar `<InstalledSkill>` em 3 sub-tabs (espelhado de
`<ProjectTabs>`):
- **SKILL.md** — documento completo renderizado (igual à v1).
- **FRONTMATTER** — trecho YAML cru extraído dos delimitadores e
  renderizado como `<code filetype="yaml">`; não alegar parsing
  estruturado sem um parser YAML.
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
  vide Épico 6).
- META mostra `path`, `mtime`, `size` formatados.
- FRONTMATTER mostra o YAML cru em fonte monoespaçada.
- Um helper puro separa frontmatter/body e tem fallback explícito para
  conteúdo malformado, embora o service layer normalmente o rejeite.
- Proposal global mostra também a versão instalada atual (ou
  `not installed` em create) para revisão antes da aprovação.
- Test: `bun test test/feature-plugins/positronic/skills-detail.test.tsx`
  cobre 3 sub-tabs × 2 scopes.

### Épico 6 — Tabs principais com badge de classe e keymap sem colisão

Os tabs principais (`staging` / `global` / `local`) usam `1` / `2` /
`3`. Os sub-tabs do detalhe (`SKILL.md` / `FRONTMATTER` / `META`)
também querem usar `1` / `2` / `3`. Resolução:

- `pane === "list"` → `1`/`2`/`3` troca a tab primária.
- `pane === "detail"`, tab global/local e skill carregada →
  `1`/`2`/`3` troca a detail tab.
- Em staging, `1`/`2`/`3` sempre troca a tab primária, pois proposal não
  usa as detail tabs de skill.

O dispatcher decide por `activeTab` e `pane`; `Mode` representa apenas
overlays/fluxos transitórios.

**Arquivos:**
- `skills/layout.tsx` — adicionar `pane` e `detailTab` signals.
- `skills/bindings.ts` — keymap condicional por pane.

**DoD:**
- `tab` move foco entre list e detail.
- `1`/`2`/`3` em `list-focus` = tab principal; em `detail-focus` =
  sub-tab quando aplicável.
- Footer indica `[pane: list]` ou `[pane: detail]`.
- `/` entra em filter a partir de qualquer tab em browse; `esc` volta à
  mesma tab e pane.
- `escape` em confirmação/filter/help cancela o estado transitório; só
  em browse ele fecha a rota. `q` fecha a rota somente fora de inputs.
- Test: `bun test test/feature-plugins/positronic/skills-keymap.test.ts`.

### Épico 7 — `<EditInstalledSkill>` (análogo a `<EditStructured>`)

Componente próprio para o estado de edição. Renderiza `Card` "Edit
SKILL.md", `StatusBadge` para `loading` / `ok` / `error` e o
`ConflictView` responsivo entre `status.current.content` e
`status.draft`.

A orquestração `runEdit(scope, name)` sai do componente de layout para
uma fronteira testável que recebe `request` e `spawnEditor`. Detecção
por status HTTP já existe; o refactor preserva `RequestError`.

**Arquivos:**
- `skills/edit.tsx` — adicionar `<EditInstalledSkill>`,
  `spawnEditorOnSkill`, `runEditInstalledSkill` (extração da lógica
  de layout.tsx).
- `skills/layout.tsx` — remover `runEdit`, chamar
  `runEditInstalledSkill` direto.

**DoD:**
- `e` em Local → editor abre `/tmp/opencode-editor-XXXX/SKILL.md` com o
  documento carregado; `filename: "SKILL.md"` é passado ao helper.
- `e` em Global só abre o editor após confirmação; o POST de edit cria
  proposal, nunca sobrescreve a skill publicada.
- 403 após confirmação correta é tratado como falha de acknowledgement
  no servidor, não como "phrase mismatch" (a frase não atravessa HTTP).
- Testes de orquestração usam dependências controladas e cobrem
  `ok`, `no-editor`, `exit`, `spawn-error`, 403, 409 e erro genérico;
  não dependem de Vim nem de `EDITOR` real.

### Épico 8 — Diff visual em `<ConflictView>`

A v1 mostra `y reload · n keep my draft · esc cancel`, mas o parâmetro
`strategy` é ignorado e `current` aponta para o snapshot anterior. Ao
receber 409, fazer `GET skill/show` imediatamente e só então abrir o
`ConflictView` com o conteúdo realmente atual.

**Arquivos:**
- `skills/edit.tsx` — `<ConflictView>` com dois `<code>`.

**DoD:**
- Renderiza dois painéis: `current.content` refetched do servidor e
  `draft` do `$EDITOR` (lado a lado quando houver largura; empilhados em
  80 colunas).
- `y reload` reabre o editor com `current.content`, descartando o draft.
- `n keep draft` reabre com o draft e tenta persistir usando o mtime do
  refetch; um novo 409 retorna ao mesmo estado com outra versão atual.
- Se o refetch pós-409 falhar, mostrar erro e não rotular o snapshot
  antigo como current.
- Não há highlight de diff linha-a-linha na v1 (espaço; decisão
  consciente). Apenas mostra os dois lados.
- Test: snapshots 80×24 e 100×40 + testes comportamentais das duas
  estratégias (que devem produzir seeds diferentes).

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
- `skills/layout.tsx` — passar `groupByScope={activeTab() === "staging"}`.

**DoD:**
- A tab staging mostra headers `▼ Global Skill (N)` e
  `▼ Local Skill (N)` quando há items.
- Cursor move entre os dois grupos como se fosse uma lista única.
- Filtro (`/`) opera sobre ambos os grupos.
- Global update/delete exibe proposal e conteúdo instalado atual; create
  explicita que ainda não há destino. O refetch ocorre antes de aprovar.
- Test: snapshot da tab staging com 5 proposals (3 Global + 2 Local).

### Épico 10 — Extensão opcional: agrupamento por agente

Se houver orçamento após o DoD obrigatório, `g` em staging alterna o
agrupamento entre escopo e `agentID`. Não sobrecarregar o filtro textual
com uma sintaxe `/agent` que ele não implementa.

**Escopo reduzido:** este épico pode ser descartado se a v1
priorizar breadth. Implementação opcional; DoD abaixo é
condicional.

**DoD (se implementado):**
- `g` na tab staging agrupa proposals por `agentID` em vez de
  por `scope` (toggle).
- Footer indica `[group: scope]` ou `[group: agent]`.

### Épico 11 — Polimento

- Empty states explícitos (`no proposals`, `no Global Skills`, `no
  Local Skills`) com `[ ! ]` ícone.
- Keybind `?` alterna help; não existe `projects/help.tsx` para reusar.
- Keybind `r` refaz o fetch contextual (o binding existente é minúsculo).
- `/` funciona nas três tabs e erros parciais não apagam dados válidos.
- Seleção permanece válida após filtro/refresh/mutation; limpar detail
  stale quando o item selecionado muda ou desaparece.
- Padronização de cores usando `theme.current.primary` /
  `textMuted` (já consistente).

---

## §4. Reuso de código

### §4.1 Reuso de projects/

- [`Frame`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx) — importar diretamente; sem wrapper ou cópia.
- [`Card`, `StatusBadge`, `KeyChip` e `SectionHeader`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx) — reusar as APIs existentes.
- [`openEditor`](../../../source/opencode/packages/tui/src/editor.ts) — reusar tal qual, com `filename: "SKILL.md"`.
- Padrão `RequestError` de [`projects/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/layout.tsx) — já portado para `skills/layout.tsx` em `9ba1df740`.

### §4.2 Não reusar de projects/

- `<ProjectsBrowse>`, `<ProjectsFilter>`, `<ProjectTree>` — cada um tem semântica específica de projetos.
- `<ProjectTabs>` (3 sub-tabs) — reescrito com nomes específicos de skills (SKILL.md / FRONTMATTER / META).
- `<ProjectDetail>` (IDENTITY / META / FILES / JOURNAL / ACTIVITY) — skills têm 2 painéis (IDENTITY / META) + BODY; sem JOURNAL, sem FILES.
- `<ConfirmClose>`, `<ConfirmEdit>`, `<ConfirmDelete>` — substituídos por `ConfirmTypedPhrase` único.
- `actionFor(trust, sensitive)` em [`projects/trust.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/trust.ts) — sem relação semântica com confirmação por escopo; não importar nem copiar.

---

## §5. HTTP: zero mudança

| Capability | Status |
|---|---|
| `GET /experimental/positronic/skill/list?scope=...` | retorna `{ skills: SkillSummary[] }`; para `scope=local`, `projectPath` omitido é resolvido para o diretório da instância |
| `GET /experimental/positronic/skill/show?name=...&scope=...` | retorna `SkillFile` com `content`, `size` e `mtime` |
| `POST /experimental/positronic/skill/edit` | Local usa `expectedMtime` e pode retornar 409; Global exige `acknowledgeGlobal: true` e cria proposal de update |
| `POST /experimental/positronic/skill/delete` | Local remove diretamente e não tem mtime guard; Global exige acknowledgement e cria proposal de delete |
| `GET /experimental/positronic/workshop` | retorna proposals de todos os status; a tab `staging` deve mostrar somente `status === "staged"` |
| `GET /experimental/positronic/workshop/:agentID/:proposalID` | inspeciona conteúdo e metadados de uma proposal |
| `POST /experimental/positronic/workshop/:agentID/:proposalID/approve` | Global exige `acknowledgeGlobal: true`; Local não |
| `POST /experimental/positronic/workshop/:agentID/:proposalID/reject` | preservado |
| `POST /experimental/positronic/workshop/propose` | preservado, mas não é chamado diretamente pelo navigator nos fluxos edit/delete |

Nenhum schema muda. Nenhum endpoint novo. Nenhum header novo. Os nomes
`experimental.positronic.skill.workshop.*` são identifiers de
capability/OpenAPI; não são os paths HTTP do workshop.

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
                                                              nvim /tmp/opencode-editor-XXXX/SKILL.md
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
                               POST /experimental/positronic/skill/edit
                                 { expectedMtime: T0 }
                               → 409 (sem current no body)
                               GET /experimental/positronic/skill/show
                               → { content, mtime: T1 }
                               [ConflictView]
                                 [code current.content]
                                 [code draft]
                                 [y reload · n keep draft · esc cancel]
<y>                              reopen editor with current.content
<n>                              reopen editor with draft; save uses mtime T1
<esc>                            [Card "canceled."]
```

### §6.3 Delete Global Skill (typed-phrase gate)

```
<l:navigator>
<tab-global>
<d>                            actionForInstalled(global, delete, release-mvp)
                                 → { kind: "confirm", intent: { kind: "global",
                                     operation: "delete", source: "installed" },
                                     phrase: "delete global skill release-mvp" }
                               [ConfirmTypedPhrase]
                                 Type exactly:
                                 delete global skill release-mvp
                                 [_____________________]
<delete global skill release-mvp> + <return>
                                     [StatusBadge "staging..."]
                                     POST /experimental/positronic/skill/delete
                                       { name, scope: global, acknowledgeGlobal: true }
                                     → 200 SkillDeleteResponse
                                     refresh workshop
                                     [Card "delete proposal staged; review in staging."]
```

O response de `skill/delete` não expõe o proposal ID e mantém o campo
legado `deletedAt`, embora a Global Skill ainda não tenha sido removida.
A UI não deve dizer “deleted”; deve confirmar “proposal staged” e
refazer a lista do workshop. A remoção só ocorre após uma segunda
confirmação ao aprovar a proposal.

### §6.4 Delete Local Skill (rm-I-style)

```
<l:navigator>
<tab-local>
<d>                            actionForInstalled(local, delete, project-guide)
                                 → { kind: "confirm", intent: { kind: "delete-local" },
                                     phrase: "project-guide" }
                               [ConfirmTypedPhrase]
                                 Type exactly:
                                 project-guide
                                 [_____________________]
<project-guide> + <return>
                                     POST /experimental/positronic/skill/delete
                                       { name: project-guide, scope: local }
                                     → 200 { deletedAt }
                                     [StatusBadge "deleted."]
                                     refresh → list update
```

### §6.5 Approve Global proposal

```
<l:navigator>
<tab-staging>
<enter>                         confirmationForProposal(proposal)
                                  → operation: proposal.operation
                                  → phrase: "<operation> global skill <name>"
                               [ConfirmTypedPhrase]
<frase exata> + <return>
                               POST /experimental/positronic/workshop/
                                    :agentID/:proposalID/approve
                                    { acknowledgeGlobal: true }
                               → 200 { proposals: [...] }
                               refresh staging + installed skills
```

O código atual já abre `ConfirmGlobal` para proposal global. O refactor
deve preservar essa proteção e a frase da ADR 0018; `approve global
proposal <id>` seria incompatível. Proposal local continua com aprovação
direta. Somente proposals `staged` aparecem nesta fila.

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
`<ConfirmGlobal>`, ajustar para `<ConfirmTypedPhrase intent={...}>`.
**Ação:** grep `ConfirmGlobal` em todos os pacotes antes de remover.

---

## §8. Risks and mitigations

| Risco | Mitigação |
|---|---|
| `$EDITOR` não definido | Já tratado em [`editor.ts`](../../../source/opencode/packages/tui/src/editor.ts): retorna `_tag: "no-editor"`; a TUI mostra a mensagem recebida. |
| `$EDITOR` não suspende/retoma renderer | `openEditor` já chama `idle`, `suspend`, `clear`, `resume` e `requestRender` em `finally`; manter testes existentes de `editor.test.ts`. |
| 409 usa snapshot antigo como `current` | Refetch obrigatório de `skill/show` antes de construir `ConflictView` (Épico 8). |
| `reload` e `keep-draft` hoje são equivalentes | Seeds diferentes e testes comportamentais obrigatórios (Épico 8). |
| Global proposal não carrega `baseMtime` | A TUI mostra proposal e skill publicada atual antes da aprovação e refaz fetch imediatamente antes do submit, mas isso não elimina TOCTOU. Mudança de schema fica diferida e deve ser registrada como limitação. |
| Arquivo grande | Definir limite visual: truncar preview/diff com aviso; o contrato HTTP atual não impõe 1 MiB para skills, portanto não assumir tamanho típico como mitigação. |
| Tab fragmentada quando Local Skills vazio | Empty state explícito `[ ! ] no Local Skills registered` (Épico 11). |
| Erro de listagem local parece lista vazia | Remover o `catch` abrangente de `loadAll`; estado de erro é por coleção. |
| Breadcrumb/detail stale ao mudar de tab | Derivar de `activeTab` + seleção normalizada e limpar detail ao trocar/desaparecer item. |
| `escape` fecha a rota em vez de cancelar modal | Não registrar `useCloseRoute` para skills; bindings por modo chamam `navigateToReturnRoute` somente em browse. Cobrir confirm/filter/help em keymap tests. |
| Keymap collision `1`/`2`/`3` (tab vs sub-tab) | Resolvido por `Pane` (Épico 6): `list-focus` → tab principal, `detail-focus` → sub-tab. Footer indica foco. |
| Sub-tab FRONTMATTER sem parser YAML | Extrair somente o trecho delimitado e rotulá-lo como YAML cru; fallback explícito para conteúdo inválido. |
| Delete local sem guard server-side | O operador digita somente o nome case-sensitive; a validação é um affordance client-side, não autorização nem proteção contra outro cliente HTTP. |
| Lista workshop inclui approved/rejected | Filtrar `status === "staged"` antes de contar, renderizar ou habilitar approve/reject. |

---

## §9. Tests

### §9.1 Wireframes

`bun test test/feature-plugins/positronic/skills-wireframes.test.tsx`
(estende o atual). Cobre uma matriz nomeada, sem prometer uma contagem
incompatível com os estados listados:

- 80×24: empty/error/loading por tab, staging agrupado, global, local,
  quatro confirmações (global create/update/delete + delete local),
  reject, edit e help.
- 100×40: FRONTMATTER, META e ConflictView lado a lado.
- 80×24: ConflictView empilhado e conteúdo truncado com aviso.

### §9.2 Action table

`bun test test/feature-plugins/positronic/skills-actions.test.ts` (novo).
Cobre as 6 combinações de `scope × operation`, as três operações de
proposal global e proposal local. Testa apenas nomes válidos pelo
contrato (`[a-z0-9][a-z0-9-]{0,62}`).

### §9.3 Keymap smoke

`bun test test/feature-plugins/positronic/skills-keymap.test.ts` (novo). Cobre:

- `activeTab === "staging"` + `enter` → approve (sem phrase se Local;
  com phrase da operação se Global).
- `activeTab === "local"` + `e` → edit (sem phrase).
- `activeTab === "local"` + `d` → confirm-typed-phrase(delete-local).
- `pane === "detail"` + global/local + `1`/`2`/`3` → switch sub-tab.
- staging + detail + `1`/`2`/`3` → switch tab principal.
- `pane === "list"` + `1`/`2`/`3` → switch tab principal.
- `confirm-typed-phrase` + `esc` → cancel e volta a browse preservando
  `activeTab`.
- `esc` em confirm/filter/help não chama `navigateToReturnRoute`.
- lista vazia/filtro sem matches não gera índice `-1` nem ação stale.

### §9.4 Editor integration

`bun test test/feature-plugins/positronic/skills-edit.test.tsx` (novo;
sem skip baseado no ambiente).

- Mock `editor.ts` para retornar `_tag: "ok"` com `value` alterado;
  verifica que o POST é feito com `expectedMtime` correto.
- Mock `editor.ts` para retornar `_tag: "no-editor"`; verifica que
  o banner vermelho aparece.
- Mock `editor.ts` para retornar `_tag: "exit", code: 1`; verifica
  que `StatusBadge "editor exited non-zero"` aparece e nenhum POST
  é feito.
- Request controlada retorna 409; uma segunda `show` fornece o current.
- `reload` e `keep-draft` alimentam o editor com valores distintos e um
  segundo 409 atualiza novamente o current.

### §9.5 Server-side contract

Os endpoints não mudam. Se nenhum arquivo de server/workshop for
alterado, os testes TUI são o gate obrigatório e o smoke HTTP existente
é suficiente. Se esses pacotes forem tocados, rodar seus testes locais;
não executar `bun test` na raiz de `source/opencode`.

---

## §10. Definition of done (global)

- [ ] Épicos obrigatórios 1–9 e 11 entregues; Épico 10 explicitamente
  implementado ou marcado como diferido.
- [ ] `./positronic/scripts/positronic-typecheck.sh` verde.
- [ ] Testes TUI focados executados de `packages/tui` e verdes.
- [ ] `skills-wireframes.test.tsx`, `skills-actions.test.ts`,
  `skills-keymap.test.ts` e `skills-edit.test.tsx` passam sem skip por
  ausência de editor.
- [ ] `skills/README.md` atualizado com estado canônico, 3 sub-tabs,
  chrome, keymap, action table e contrato do editor.
- [ ] `positronic/docs/reference/tui/skills-TUI-layout.md` atualizado com novos wireframes.
- [ ] Push do submódulo em `main:fork-tracking-main`.
- [ ] Bump do gitlink no superproject.
- [ ] Smoke test manual: iniciar a TUI pelo fluxo de desenvolvimento
  documentado, abrir `/skills-navigator`, navegar entre tabs, editar uma
  Local Skill, resolver conflito pelos dois caminhos, aprovar uma Global
  proposal com a frase da operação e deletar uma Local Skill com rm-I.

---

## §11. Out of scope (consciente)

- **Tree walker**: as capabilities atuais gerenciam somente `SKILL.md`.
  Navegar assets/scripts auxiliares exigiria contrato novo.
- **Journal**: skills são declarativas; o "audit trail" é o `staging`. Sem `journal.tsx`.
- **Trust × sensitive**: skills têm uma única dimensão de classe (Global vs Local). Sem trust gate adicional.
- **Diff merge 3-way**: o `<ConflictView>` mostra os dois lados; merge é responsabilidade do operador no `$EDITOR`. Não há merge automático.
- **Multi-agent filter na v1**: épico 10 é opcional. Se descartado, adiar para v2 com base em uso real.
- **Fuzzy filter**: o filter atual usa substring + tokens (igual a projects). Não há fuzzy matching na v1.
- **Cards arrastáveis / drag&drop**: irrelevante para o domínio.
- **Auto-refresh polling**: o operador aciona `r` manualmente. Sem WS subscribe.

---

## §12. Decisões diferidas (para v2+)

1. **Cache de `SkillFile` por mtime**: a v1 refaz fetch a cada `r`. Cache client-side com invalidação por mtime economiza HTTP, mas adiciona complexidade. Diferir.
2. **Aprovação em lote**: a v1 aprova 1 proposal por vez. O desenho de
   confirmação para batch precisa preservar operação/nome por item; não
   presumir uma typed-phrase única. Diferir.
3. **Diff merge visual**: ferramentas como `git merge-file` poderiam automatizar partes do conflict. Diferir — depende do editor (alguns editores têm merge UI built-in).
4. **Controle otimista de Global proposal**: adicionar `baseMtime` ou
   digest ao schema para impedir lost update na aprovação. A v1 apenas
   refaz fetch e torna a limitação visível; não consegue fechar o TOCTOU
   sem mudança de contrato.
5. **Schema de proposal extendida** (campos `summary`, `riskScore`,
   `dependencies`): o schema atual é mínimo. Diferir para plano de capability.
6. **Undo de delete local**: a v1 não tem soft-delete. Diferir.

---

## §13. Política de baseline e regressão

Não manter uma allowlist ampla de falhas de outros workspaces neste
plano. Ela envelhece rápido e pode ocultar regressões. O gate é a suíte
focada da TUI e, apenas se tocados, os testes de opencode/workshop.

Se um teste focado falhar antes da primeira alteração, registrar comando,
SHA, nome do teste e saída mínima em uma issue específica. Só essa falha
exata pode ser considerada baseline; mudança de mensagem, contagem ou
arquivo continua sendo regressão. Falhas de `console`, dependência de PHP
ou workspaces não executados não pertencem ao DoD desta refatoração.

---

## §14. Cronograma sugerido (não-estimativa em horas)

Ordem de execução sugerida (cada item pode ser um commit; fazer push
canônico ao concluir um conjunto verde):

1. **Épico 1** — estado canônico, async state por coleção e Frame contextual.
2. **Épicos 2 + 3** — reuso de chrome + `actions.ts`. Pré-requisitos para 4 e 5.
3. **Épico 4** — `ConfirmTypedPhrase`. Pré-requisito para 7 (delete local com gate).
4. **Épicos 5 + 6** — `<InstalledSkill>` com sub-tabs + resolução de keymap. Maior entrega visual.
5. **Épicos 7 + 8** — `<EditInstalledSkill>` + resolução correta de 409. Maior entrega de fluxo.
6. **Épicos 9 + 11** — assimetria visual + resiliência/polimento.
7. **Épico 10** — somente se a extensão opcional for escolhida.

Cada commit passa por typecheck + teste local. Ao concluir um conjunto
verde, fazer o push canônico (`main:fork-tracking-main` no submódulo),
bump do gitlink e push do superproject.

---

## §15. Related documents

- [`POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) — referência obrigatória.
- [`projects-TUI-layout.md`](../TUIs/projects-TUI-layout.md) — wireframes de referência.
- [`projects-TUI-preview.txt`](../TUIs/projects-TUI-preview.txt) — ASCII consolidado de referência.
- [`projects/README.md`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/README.md) — entry point de código de referência.
- [`skills-TUI-layout.md`](../TUIs/skills-TUI-layout.md) — wireframes atuais (v1 obsoleta após esta refatoração; atualizar).
- [`skills/README.md`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/README.md) — entry point de código atual.
- [`POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md`](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — execução da capacidade irmã F4 (concluída). O rascunho original `POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md` foi deletado em 2026-10-17 como duplicado.
- [`POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md`](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) — base da nomenclatura.
- [ADR 0013 — Skills Workshop](../decisions/0013-skill-workshop.md)
- [ADR 0018 — Skills management](../decisions/0018-skill-management.md)
- [ADR 0007 — Projects registry](../decisions/0007-projects-registry.md) — referência (não vigente para skills).
- [TEST-GUIDE §Gestão de Skills](../../../TEST-GUIDE.md#gestão-de-skills-f4) — guia de testes (atualizar).
