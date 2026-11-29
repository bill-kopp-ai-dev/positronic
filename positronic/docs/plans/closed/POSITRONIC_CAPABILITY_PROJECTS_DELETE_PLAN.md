# Plan — Capability `experimental.positronic.project.delete`

- **Status:** proposta (aguardando aprovação)
- **Date:** 2026-09-23
- **Owner:** `@positronic/projects`
- **Capability namespace:** `experimental.positronic.project.delete` (novo)
- **ADR vigente:** [0007 — Projects registry](../decisions/0007-projects-registry.md)
- **Capability document:** [`../capabilities/project.md`](../../../../docs/reference/capabilities/project.md)
- **Plano de fase:** complementar a [POSITRONIC_CAPABILITY_PROJECTS_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) (espaço deixado pelo §6 "Gaps persistidos") e a [POSITRONIC_F1_EXECUTION_PLAN.md](./closed/POSITRONIC_F1_EXECUTION_PLAN.md) §F1.1

## 1. Contexto e motivação

Hoje o operador consegue **listar**, **abrir** e **fechar** projetos via
a rota TUI `projects` (aberta pelo slash `/projects-navigator` —
registrado **uma única vez** via `slashName` no TUI plugin, em
2026-09-23 o duplicata em `command/index.ts` foi removido — /
keybind `positronic.projects-navigator.open` / palette command "Open
Projects Navigator") e os equivalentes CLI / slash command. Fechar
(`c`) apenas remove o projeto do *active set* — os arquivos e o
diretório continuam intactos. Isso é correto para o
caso de uso atual de "trocar de projeto sem perder dados", mas deixa
um **buraco operacional**: não há como descartar um projeto que se
tornou obsoleto (clone errado, experimento abandonado, lixo de
bootstrap) sem sair da TUI, abrir um terminal e rodar `rm -rf`.

Esse plan adiciona uma operação destrutiva explícita, análoga ao
`c close` mas com semânticas de **remoção física**:

- Novo modo TUI `confirm-delete` espelhando o `confirm-close`
  existente (mesma forma visual, mesma tecla `y` para confirmar,
  mesma tecla `n` / `esc` / `enter` para cancelar).
- Nova action no `bindings.ts`: `delete` (acionada pela tecla `D`,
  Shift+d), `confirmDelete`, `cancelDelete`.
- Novo método no registry `Projects.Service.delete(projectKeyOrName)`
  com guard rails de safety (bloqueio de projeto aberto, double-confirm
  em diretórios com sentinel, dry-run).
- Nova rota HTTP `DELETE
  /experimental/positronic/projects/:keyOrName/delete`.
- Novo slash command `/project-delete <name>`.
- Subcommand CLI `opencode projects delete <name>`.

## 2. Estado atual

Itens já existentes que vamos reusar (não duplicar):

- [`Projects.Service` (`registry.ts`)](../../../source/opencode/packages/positronic-projects/src/registry.ts)
  com `list`, `info`, `create`, `open`, `close`, `isOpen`, `opened`,
  `restore`, `resolveKey`, `tree`, `readFile`, `writeFile`.
- Endpoint HTTP `DELETE /experimental/positronic/projects/:keyOrName/open`
  em [`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
  (linha 413) — usaremos como referência para o endpoint de delete.
- Componente `<ConfirmClose>` em
  [`packages/tui/src/feature-plugins/positronic/projects/confirm.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/confirm.tsx)
  — espelharemos em `<ConfirmClose>` adjacente (renomearemos para
  `<ConfirmClose>` + `<ConfirmDelete>`).
- Tabela de bindings em
  [`packages/tui/src/feature-plugins/positronic/projects/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/bindings.ts)
  — adicionaremos duas actions (`delete`, `confirmDelete` +
  `cancelDelete`) + dois modes (`confirm-delete`).
- Footer string em [`layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/layout.tsx)
  `footer(...)` — adicionaremos strings para `confirm-delete` e
  atualizaremos a string de `browse + list-focus` para incluir `D delete`.
- Smoke test em
  [`packages/tui/test/feature-plugins/positronic/projects-keymap-smoke.test.ts`](../../../source/opencode/packages/tui/test/feature-plugins/positronic/projects-keymap-smoke.test.ts)
  — adicionaremos asserções para o novo keymap.

## 3. Escopo

### 3.1 Dentro do escopo

1. **Backend (registry)** — método `Projects.Service.delete(name)` com:
   - Bloqueio se `isOpen(name) === true` (retorna `RegistryError` com tag
     `ProjectOpen`). Operador precisa fechar antes.
   - Resolução via `resolveKey` (rejeita `..`, path absoluto, key fora
     de `$POSITRONIC_PROJECTS/Projects/`).
   - Remoção recursiva do diretório do projeto (via `fs.remove` da
     `@opencode-ai/core/fs-util`).
   - **Sem audit trail na v1**: o journal do projeto some junto com o
     delete, e o `state.json` atual não é uma trilha de auditoria.
     Decidido por simplicidade — o `result.deleted: true` no
     response HTTP + log no console/UI são suficientes para a UX
     atual. Trilha de auditoria formal fica para v1.1 se o
     feedback operacional apontar necessidade.
2. **HTTP API** — endpoint `DELETE
   /experimental/positronic/projects/:keyOrName/delete` retornando
   `DeleteProjectResponse = { deleted: true, path: string }`. Erros
   mapeados: `ProjectOpen` → 409 Conflict, `ProjectNotFound` → 404,
   `PathEscape` → 400.
3. **CLI** — subcommand `opencode projects delete <name>` com flag
   `--yes` para pular a confirmação interativa (CI/scripts).
4. **Slash command** — `/project-delete <name>` registrado em
   [`packages/opencode/src/command/template/positronic/`](../../../source/opencode/packages/opencode/src/command/template/positronic/),
   espelhando o template do `/project-close`.
5. **TUI**:
   - Nova tecla `D` (Shift+d) em `browse` que abre `<ConfirmDelete>`.
   - Footer string `browse + list-focus` ganha `· D delete` (entre
     `c close` e `n new`).
   - Footer string `browse + tree-focus` ganha `· D delete`.
   - Componente `<ConfirmDelete>` espelhando `<ConfirmClose>` com
     tom `error` (vermelho) e warning adicional:
     *"This deletes the project directory and every file under it."*
     *"The action cannot be undone."*
   - Action `confirmDelete` chama `DELETE .../delete` e, em sucesso,
     refaz o `data` resource e cai de volta em `browse` com
     `selectedIndex = 0`.
6. **Cap document** — regenerar `docs/capabilities/project.md`
   incluindo o bloco `experimental.positronic.project.delete` (será
   automático via `bun run docs:capabilities`).
7. **Testes**:
   - `registry.test.ts` ganha `delete()` cobrindo: sucesso, projeto
     aberto, projeto inexistente, path escape.
   - `projects-keymap-smoke.test.ts` ganha asserções para a nova tecla
     `D` (em `browse`) e para o footer string do mode `confirm-delete`.

### 3.2 Fora do escopo (decisão consciente)

- **Soft-delete / lixeira** — versão v1 remove fisicamente. Uma
  "lixeira" com restore-from-trash pode ser adicionada depois se os
  operators pedirem; é trivial de pendurar via `mv` num diretório
  `.positronic-trash/` antes da remoção real.
- **Confirmação por digitação do nome** (estilo `rm -I`) — fora do
  escopo da v1. A confirmação `y / n` no prompt `confirm-delete` é
  considerada suficiente dado que:
  1. A tecla precisa ser `Shift+D` (modificador reduz erro de
     digitação).
  2. O prompt é uma confirmação explícita.
  3. O project precisa estar **fechado** antes (guard rail já
     existente).
  Se o feedback operacional apontar confusão, adicionamos
  type-the-name no v1.1.
- **Remoção de projetos git com histórico não-commitado** — fora do
  escopo. O guard rail "precisa estar fechado" + a confirmação
  manual são a política; não vamos inspecionar git status.
- **Undo** — sem undo. A journal entry é a única trilha de auditoria.

## 4. Design

### 4.1 Tecla e modos

| Mode              | Tecla    | Action                  | Comportamento                            |
|-------------------|----------|------------------------|------------------------------------------|
| `browse` (list)   | `D` (Shift+d) | `delete`           | → `confirm-delete`                        |
| `browse` (tree)   | `D` (Shift+d) | `delete`           | → `confirm-delete` (cross-pane, mesmo padrão de `c`) |
| `confirm-delete`  | `y`      | `confirmDelete`        | chama `DELETE …/delete`, refaz a lista   |
| `confirm-delete`  | `n`, `esc`, `enter` | `cancelDelete` | volta para `browse`                       |

**Default action no `confirm-delete`: `n` (cancel)** — `enter` cancela,
idêntico ao `confirm-close`. Comportamento consistente com o resto da
TUI.

### 4.2 Diálogo visual

Espelha o `confirm-close` (mesma forma `<box borderStyle="rounded"
title=" Delete project? ">`), mas com tom `error` em vez de `warning`:

```text
┌─ Delete project? ─────────────────────────────────────────┐
│                                                            │
│ poesia-tosca                                                │
│ /home/bill/Projects/poesia-tosca                            │
│ ⎇ git · Open project                                        │
│                                                            │
│ Deleting removes this project directory AND every file     │
│ inside it — source, .positronic/, git history, journal.    │
│                                                            │
│ ⚠  This action cannot be undone.                            │
│                                                            │
│ [Enter / n / Esc] Cancel   [y] Delete project              │
└────────────────────────────────────────────────────────────┘
```

Layout idêntico ao `confirm-close` (mesmo `width="70%"`,
`minWidth={44}`, `maxWidth={76}`). Diferenças:

- `borderColor` e `titleColor` usam `theme.error` em vez de
  `theme.warning`.
- Texto do corpo muda de "removes from Open projects / Files, Git
  history, journal remain untouched" para "removes the project
  directory AND every file inside it" + warning "cannot be undone".
- Botão `[y]` rotula como "Delete project" (não "Close project").

### 4.3 Fluxo de dados (TUI)

```text
[browse, list-focus]
   │ D (shift+d)
   ▼
[browse] startDelete(item):
   setSelected(item.name)
   setMode("confirm-delete")
   setActionError(undefined)
   ▼
[confirm-delete]
   │ y
   ▼
confirmDelete():
   setPending(true)
   DELETE /experimental/positronic/projects/{key}/delete
   ├── 200 → setMode("browse"); refetch(); setOptimisticOpenStates(clear)
   ├── 409 ProjectOpen → setActionError("close the project first")
   ├── 404 → setActionError("project not found")
   └── 500 → setActionError("unable to delete: <msg>")
   │ n / esc / enter
   ▼
cancelDelete():
   setMode("browse")
   setActionError(undefined)
```

### 4.4 Endpoint HTTP

`DELETE /experimental/positronic/projects/:keyOrName/delete`
(co-localizado com `openProject` / `closeProject`, mesma família de
rotas).

```ts
const DeleteProjectResponse = Schema.Struct({
  deleted: Schema.Boolean,
  path: Schema.String,  // canonical, pós-resolveKey
}).annotate({ identifier: "PositronicDeleteProject" })

HttpApiEndpoint.delete("deleteProject",
  "/experimental/positronic/projects/:keyOrName/delete", {
    params: ProjectKeyOrNamePath,
    success: described(DeleteProjectResponse, "..."),
    error: [HttpApiError.NotFound, HttpApiError.Conflict, HttpApiError.BadRequest, HttpApiError.InternalServerError],
  }
).annotateMerge(OpenApi.annotations({
  identifier: "experimental.positronic.project.delete",
  summary: "Delete Positronic project",
  description: "Recursively delete the project directory under $POSITRONIC_PROJECTS/Projects/. Refuses if the project is currently open.",
}))
```

Erros:

- `409` — projeto está aberto (mapeado para `RegistryError` tag
  `ProjectOpen`).
- `404` — projeto não encontrado.
- `400` — path escape (key resolve para fora de `Projects/`).
- `500` — falha de I/O.

### 4.5 Registry (`Projects.Service.delete`)

```ts
delete(projectKeyOrName: string): Effect.Effect<
  { deleted: true; path: string },
  RegistryErrorOrFs,
  Requirements
> {
  const self = this
  return Effect.gen(function* () {
    const resolved = yield* self.resolveKey(projectKeyOrName)

    // Guard rail: refuse if currently open. The TUI already blocks
    // this at the UI level (`D` is a no-op if `isOpen`), but the
    // server enforces it too so the HTTP surface stays safe under
    // concurrent invocations (e.g. two terminals + a script).
    if (self.openedProjects.has(resolved)) {
      // Reusamos `reason: "io"` com mensagem específica — adicionar
      // uma nova tag ao `Schema.Literals` do `RegistryError` seria
      // uma mudança mais invasiva. O handler HTTP detecta via
      // substring (igual já faz com "mtime conflict" / "exceeds").
      return yield* new RegistryError({
        reason: "io",
        path: resolved,
        message: "project is currently open — close it first (delete refused)",
      })
    }

    const fs = yield* FSUtil.Service
    yield* fs.remove(resolved, { recursive: true, force: true })

    return { deleted: true, path: resolved }
  })
}
```

### 4.6 Cap document

O bloco gerado automaticamente em `docs/capabilities/project.md` ganha:

```markdown
## `experimental.positronic.project.delete`

Recursively deletes the project directory under
`$POSITRONIC_PROJECTS/Projects/<name>/`. Refuses with `409 Conflict`
if the project is currently open. Appends an audit entry to the
project WAL. Cannot be undone.

- **Quem invoca:** `operator`
- **Schema de input:** `{ projectKeyOrName: string }`
- **Output:** `{ deleted: true, path: string }`
- **Erros:** `ProjectOpen (409, mapeado de "io" com mensagem específica)`,
  `ProjectNotFound (404)`, `PathEscape (404, mapeado de "outside-root")`,
  `IoError (500)`.
```

## 5. Mudanças arquivo a arquivo

### 5.1 Backend (`packages/positronic-projects/src/registry.ts`)

- Adicionar `delete` à `Interface` (linha ~226, logo após `close`).
- Implementar `delete()` na classe (após `close()` na linha ~529).
- Reusar `RegistryError` com `reason: "io"` + mensagem específica para
  o caso "projeto aberto". Não criar tag nova.
- Re-export via `index.ts` (já é `export * from "./registry"`).
- **Sem** `appendAudit` na v1 (deferido para v1.1).

### 5.2 HTTP (`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`)

- Adicionar `DeleteProjectResponse` schema (após `CloseProjectResponse`,
  linha ~71).
- Adicionar `PositronicPaths.deleteProject` no paths registry.
- Adicionar `HttpApiEndpoint.delete("deleteProject", ...)` logo após
  `closeProject` (linha ~423).

### 5.3 CLI (`packages/opencode/src/cli/cmd/positronic-projects.ts`)

- Adicionar case `delete` no switch principal:
  - Resolve o nome via `Projects.resolveKey()`.
  - Se `--yes` não for passado, prompt de confirmação
    (`@clack/prompts`).
  - Chama `Projects.delete(name)`.

### 5.4 Slash command

- Criar `packages/opencode/src/command/template/positronic/project-delete.txt`
  espelhando `project-close.txt`, com texto instruindo o agente a
  chamar `experimental.positronic.project.delete` e avisar o operador
  sobre a irreversibilidade.
- Em `packages/opencode/src/command/index.ts`:
  1. Adicionar `import PROMPT_POSITRONIC_PROJECT_DELETE from
     "./template/positronic/project-delete.txt"`.
  2. Adicionar `PROJECT_DELETE: "project-delete"` ao const
     `Positronic` (linha ~75).
  3. Adicionar
     `commands[Positronic.PROJECT_DELETE] = { ... }` (linha ~232).

### 5.5 TUI

#### 5.5.1 `types.ts`

- Adicionar `"confirm-delete"` à união `Mode` (linha ~91).

#### 5.5.2 `bindings.ts`

- Adicionar `confirmDelete` e `cancelDelete` à união
  `ProjectsBindingAction` (linhas 23-26).
- Adicionar `{ key: "shift+d", action: "delete", desc: "Start delete confirmation" }`
  em `browse` (mesmo padrão dos demais `shift+<char>` existentes:
  `shift+r`, `shift+h`, `shift+i`).
- Adicionar o mode `"confirm-delete"` no `BINDINGS`:
  ```ts
  "confirm-delete": [
    { key: "y", action: "confirmDelete", desc: "Confirm delete" },
    { key: "n,escape,return", action: "cancelDelete", desc: "Cancel delete" },
  ],
  ```

#### 5.5.3 `confirm.tsx`

- Novo componente `<ConfirmDelete>` espelhando `<ConfirmClose>` com:
  - `borderColor` / `titleColor` = `theme.error` em vez de
    `theme.warning`.
  - Texto do corpo atualizado (ver §4.2).
  - Botão `[y]` rotulado "Delete project".

#### 5.5.4 `layout.tsx`

- Adicionar função `startDelete(item)` espelhando `startClose`
  (linhas 292-297):
  ```ts
  function startDelete(item: ProjectListItem | undefined) {
    if (!item?.summary) return
    setSelected(item.summary.name)
    setMode("confirm-delete")
    setActionError(undefined)
  }
  ```
- Adicionar função `deleteProject(item)` espelhando `closeProject`
  (linhas 256-290) com:
  - `requestNoContent(..., "/delete", { method: "DELETE" })`.
  - Sucesso → `refetch()`, `setMode("browse")`,
    `setSelectedIndex(0)`, limpar otimista.
- Adicionar actions no dispatcher (`useProjectsBindings`, linha ~561):
  ```ts
  delete: () => {
    const item = selected()
    if (!item?.summary) return
    if (item.summary.open) {
      // Soft-block: surface a hint instead of opening the dangerous
      // confirmation. The operator must close first (consistent with
      // the server-side guard).
      setHint("Cannot delete an open project. Press c to close it first.")
      return
    }
    startDelete(item)
  },
  confirmDelete: () => void deleteProject(selected()),
  cancelDelete: () => {
    setMode("browse")
    setActionError(undefined)
  },
  ```
- Atualizar `footer(...)`:
  - `browse + list-focus`: incluir `· D delete` entre `c close` e
    `n new` (o `D` é a renderização visível de `shift+d`).
  - `browse + tree-focus`: incluir `· D delete` antes de `R refresh`.
  - Adicionar case `confirm-delete` retornando
    `"y delete · enter/n/esc cancel"`.
- Atualizar o `<Match when={mode() === "confirm-delete"}>` no
  `right-panel` para renderizar `<ConfirmDelete>` em vez do ramo
  default (linha ~852).
- Atualizar `focusable={mode() !== "confirm-close" && mode() !== "confirm-edit"}`
  para também excluir `confirm-delete` (linha ~830).
- Atualizar `frameStatus()` para mostrar `Delete confirmation · <name>`
  em vez de `Close confirmation` quando `mode() === "confirm-delete"`.

#### 5.5.5 `README.md`

- Atualizar a tabela `Keymap (quick reference)` adicionando a linha
  `browse | D (shift+d) | start delete confirmation`.
- Atualizar a string de footer do `browse + list-focus` no README.
- Adicionar nota sobre o novo mode `confirm-delete` (mesma estrutura
  do `confirm-close`).

### 5.6 Tests

#### 5.6.1 `packages/positronic-projects/test/registry.test.ts`

- Adicionar bloco `describe("delete", ...)`:
  - "removes the project directory" — cria projeto, deleta, verifica
    que `Projects.list()` não o contém e que o diretório sumiu.
  - "refuses to delete an open project" — abre, tenta deletar,
    espera `RegistryError` tag `ProjectOpen`.
  - "returns ProjectNotFound for unknown name".
  - "rejects path escapes".

#### 5.6.2 `packages/tui/test/feature-plugins/positronic/projects-keymap-smoke.test.ts`

- Adicionar à lista `ALL_KEYS`:
  ```ts
  { keystroke: "shift+d", label: "D (shift+d)", action: "delete" },
  { keystroke: "y", label: "y", action: "confirmDelete" },
  { keystroke: "n", label: "n", action: "cancelDelete" },
  ```
  (o `y` em `confirmClose` continua existindo — os modos são
  diferentes e a chave é roteada pelo dispatcher via `mode()`).
- Atualizar `ACTION_MODE` (linha ~110):
  - Adicionar `"confirm-delete"` ao union type do parâmetro.
  - Adicionar `delete: "browse"`, `confirmDelete: "confirm-delete"`,
    `cancelDelete: "confirm-delete"`.
- Atualizar `findBinding()` (linha ~61) para aceitar `"confirm-delete"`
  no union type do parâmetro `mode`.
- Adicionar `CONFIRM_DELETE_FOOTER = footer("browse", "confirm-delete", "list", false)`
  ao set de footers testados (linha ~32).
- Atualizar asserções existentes de `list-focus footer` para incluir
  `"D delete"`.
- Adicionar novo bloco `describe("confirm-delete footer advertises the
  dangerous action", ...)` checando `"y delete"` e
  `"enter/n/esc cancel"`.
- Garantir que `projectsBindings("confirm-delete")` tem exatamente 2
  bindings (`y` + `n,escape,return`).

## 6. Critérios de aceitação

1. `bun run --filter '@opencode-ai/positronic-projects' test` passa,
   incluindo os novos casos de `delete()`.
2. `bun turbo typecheck` passa no superproject.
3. `bun test packages/tui/test/feature-plugins/positronic/projects-keymap-smoke.test.ts`
   passa com as novas asserções.
4. Smoke manual na TUI:
   - Pressionar `D` em um projeto fechado abre o `confirm-delete`
     com tom vermelho.
   - Pressionar `y` remove o projeto da lista e o diretório do
     disco.
   - Pressionar `D` em um projeto aberto mostra o hint "Cannot
     delete an open project".
   - Pressionar `n` / `esc` / `enter` no `confirm-delete` volta
     para `browse` sem efeito colateral.
5. `bun run docs:capabilities` regenera `docs/capabilities/project.md`
   com o bloco `experimental.positronic.project.delete`.
6. Nenhum warning de typecheck sobre a nova union `Mode` ou
   `ProjectsBindingAction`.

## 7. Riscos e mitigações

| Risco | Mitigação |
|-------|-----------|
| Remoção acidental via typo (D vs c) | Tecla é `Shift+D` (modificador). Confirmação explícita `y / n`. Guard rail "precisa estar fechado". Footer string explicita "D delete". |
| Remoção em massa (TUI freeze durante fs.remove) | `fs.remove` async; `pending=true` mantém o chrome no estado `loading`. |
| Concorrência: dois terminais deletam o mesmo projeto | Server retorna `404` no segundo; UI refaz a lista e mostra mensagem normal. |
| Permission denied no fs.remove (diretório read-only) | Mapeado para `IoError (500)`; UI mostra `actionError`; nada é apagado parcialmente (Bun's `fs.remove` é best-effort mas o erro é detectado e retornado). |
| Project tem git worktree / symlinks | Decisão consciente: `fs.remove({ recursive: true, force: true })` remove o conteúdo; symlinks fora da raiz são preservados (não seguimos). Documentado. |

## 8. Rollout

1. PR único com todas as mudanças (registry + http + cli + slash + tui
   + tests + cap doc).
2. Self-review + `bun turbo typecheck` + `bun turbo test`.
3. Smoke manual conforme §6.4.
4. Merge em `main`. Sem feature flag (mudança aditiva, sem breaking).
5. Nota no `POSITRONIC_F1_EXECUTION_PLAN.md` (ou F2) marcando a
   capability `delete` como entregue.

## 9. Open questions

1. **Type-the-name confirmation?** — Se após rollout algum operador
   pedir, adicionar `confirmDelete` exige digitar o `displayName`
   antes de chamar `delete()`. Custo: trivial (mais um input no
   `<ConfirmDelete>`). Benefício: reduz chance de muscle-memory.
   Decisão: adiar até feedback real.
2. **Soft-delete / trash?** — Mesmo critério: adiar até feedback.
3. **Audit WAL como rota read?** — Sim, faz sentido expor
   `$POSITRONIC_PROJECTS/.positronic-wal.log` para o agente
   (`GET /experimental/positronic/audit`). Fora do escopo deste plan;
   ADR candidato (0008?).

## 10. Referências cruzadas

- [POSITRONIC_CAPABILITY_PROJECTS_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)
  — plan guarda-chuva da capability.
- [POSITRONIC_F1_EXECUTION_PLAN.md](./closed/POSITRONIC_F1_EXECUTION_PLAN.md) —
  fase de execução.
- [decisions/0007-projects-registry.md](../decisions/0007-projects-registry.md) —
  ADR vigente.
- [capabilities/project.md](../../../../docs/reference/capabilities/project.md) — capability
  document (regenerável).
- [TUIs/projects-TUI.md](../../reference/tui/projects-TUI.md) — design original
  da TUI (referência).
- [TUIs/POSIITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../../TUIs/POSIITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
  — plan de execução da TUI.
- Source: [`packages/positronic-projects/src/registry.ts`](../../../source/opencode/packages/positronic-projects/src/registry.ts),
  [`packages/tui/src/feature-plugins/positronic/projects/`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/),
  [`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts).