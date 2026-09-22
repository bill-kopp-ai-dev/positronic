# POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN

> **Status:** em execução (v1; aprovado em 2026-09-22) — 2026-09-22.
> **Owner:** `@positronic/skill-workshop` + `@positronic/projects` (TUI)
> **Acompanha:**
> [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md)
> (decisões e diretrizes propostas),
> [POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md)
> (F2.2 já entregue),
> [POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
> (referência estrutural da TUI robusta),
> [projects-TUI-layout.md](../TUIs/projects-TUI-layout.md) (referência
> para wireframes),
> [ADR 0013](../decisions/0013-skill-workshop.md).
> **Stack:** `@opentui/solid` + Bun + Effect + Drizzle + HTTP API
> (`HttpApiGroup`).
> **Submódulo:** `source/opencode/` em `origin/fork-tracking-main`.
> **Fase:** F4 (planejada após o aceite das dependências de F3).

Plano de execução formal da F4. Cobre a hierarquia `/skill-*`, a
proteção assimétrica de Global Skills, a TUI robusta estilo `/projects`
anexada à rota `/skill-workshop` e o gerador de capability
documentation. **As decisões já estão tomadas no plan-irmão**; este
documento descreve **como** executar em épicos, stories, ordem, DoD e
critérios de aceitação.

---

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Refatorar a superfície de skills do projeto para uma hierarquia `/skill-*` clara, com proteção assimétrica entre Global Skills e Local Skills, e uma TUI robusta anexada à rota `/skill-workshop` existente. |
| **Entry point TUI** | `positronic.skill-workshop.open` (já existe, mantém-se). Rota `skill-workshop` ganha três abas: `Staging` / `Global` / `Local`. |
| **Slash commands** | `/skill-list`, `/skill-show`, `/skill-create`, `/skill-edit`, `/skill-delete` (novos). `/skill-workshop` continua canônico para revisão; `/skill-workshop:request` é alias deprecado de `/skill-create` por uma versão. |
| **CLI** | `positronic skill {list,show,create,edit,delete}` (novo grupo). O `positronic skill-workshop {list,inspect,approve,reject}` permanece. |
| **Proteção assimétrica** | A aprovação de toda criação, revisão ou remoção Global exige `--i-understand-this-is-global` (CLI) ou confirmação textual (TUI); Local Skills não exigem confirmação extra. |
| **Escopo F4** | Hierarquia `/skill-*`, flag de proteção, capability doc unificado (skills), TUI robusta, ADR 0018, README do package, TEST-GUIDE. |
| **Fora do F4** | Marketplace público, auto-aprovação, file-watcher, sinônimos de legacy além dos já aceitos em ADR 0013. |
| **Pacotes tocados** | `packages/tui`, `packages/opencode` (HTTP API + handler + CLI + command), `packages/positronic-skill-workshop` (workshop, gestão e meta-skill). |
| **Riscos principais** | (1) Flag de proteção não ser aplicada uniformemente em todos os pontos de entrada (slash, CLI, TUI), (2) TUI usar caminho global de forma diferente do slash (drift de validação), (3) snapshot de teste da TUI depender do tempo, (4) renomeação quebrar aliases de slash já documentados no TEST-GUIDE. |
| **ADRs novos/estendidos** | ADR 0018 (proteção, hierarquia e evolução compatível do schema); ADR 0013 recebe referência a 0018. |

---

## §1. Pré-requisitos

Verificar antes de iniciar o épico 1:

- [ ] Bun >= 1.2 instalado (`bun --version`)
- [ ] Submódulo `source/opencode/` em dia: `git submodule update --init --recursive`
- [ ] Registrar ou isolar mudanças não relacionadas antes de iniciar; os arquivos do escopo de cada merge precisam estar limpos no superprojeto e no submódulo.
- [ ] `cd source/opencode && bun turbo typecheck --filter='./packages/*'` verde (ignorar erros preexistentes em `@opencode-ai/console-support/console-core`, ver §14)
- [ ] `cd source/opencode && bun turbo test --filter='@positronic/skill-workshop'` verde
- [ ] `cd source/opencode && bun turbo test --filter='@opencode-ai/tui'` sem quebras novas (alguns falham preexistentes; ver §14)
- [ ] Branch `main` do superprojeto sincronizada com `origin/main`
- [ ] Cópia local de `vim`/`nvim` para testar fluxo de edição via `$EDITOR` (TUI)
- [ ] Leitura completa do [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md) e do [POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)

---

## §2. Arquitetura proposta

### §2.1 Estrutura de arquivos (após F4)

```text
positronic/
├── docs/
│   ├── TUIs/
│   │   └── SKILLS_TUI_PLAN.md         [novo] — wireframes e decisões por estado
│   ├── capabilities/
│   │   ├── workshop.md                [regen] — agora agrupado
│   │   └── skill.md                   [novo] — contrato unificado, gerado pelo `generate-capabilities-docs.ts`
│   ├── decisions/
│   │   └── 0018-skill-management.md            [novo]
│   └── plans/
│       └── POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md  [novo, este arquivo]
├── share/
│   └── templates/
│       └── global-skills/             [mantém `skill-creator`, `project-bootstrap`]
└── AGENTS.md                          [edit] — adiciona índice do ADR 0018 e do plano de execução

source/opencode/
├── packages/
│   ├── opencode/
│   │   ├── src/
│   │   │   ├── cli/cmd/
│   │   │   │   ├── positronic-workshop.ts  [mantém]
│   │   │   │   ├── positronic-skill.ts     [novo] — grupo `skill {list,show,create,edit,delete}`
│   │   │   │   └── ...                     [mantém]
│   │   │   ├── command/
│   │   │   │   ├── index.ts                 [edit] — registra `Positronic.SKILL_*`
│   │   │   │   └── template/positronic/
│   │   │   │       ├── skill-list.txt       [novo]
│   │   │   │       ├── skill-show.txt       [novo]
│   │   │   │       ├── skill-create.txt     [novo] — reaproveita `SKILL_CREATOR_CONTENT`
│   │   │   │       ├── skill-edit.txt       [novo]
│   │   │   │       ├── skill-delete.txt     [novo]
│   │   │   │       ├── skill-workshop.txt   [mantém]
│   │   │   │       └── skill-workshop-request.txt  [alias deprecado]
│   │   │   └── server/routes/instance/httpapi/
│   │   │       ├── groups/positronic.ts      [edit] — 4 novos endpoints
│   │   │       └── handlers/positronic.ts    [edit] — 4 novos handlers
│   └── tui/
│       └── src/feature-plugins/positronic/
│           ├── routes.tsx                    [edit] — `WorkshopView` → `SkillsLayout`
│           ├── skills/                       [novo] — espelha `projects/`
│           │   ├── README.md                 [novo]
│           │   ├── frame.tsx                 [novo] — reusa pattern de `projects/frame.tsx`
│           │   ├── layout.tsx                [novo] — split-pane + mode machine
│           │   ├── tabs.tsx                  [novo] — `Staging`/`Global`/`Local`
│           │   ├── browse.tsx                [novo] — lista filtrada pela aba ativa
│           │   ├── filter.tsx                [novo] — `<input>` + filtro live
│           │   ├── detail.tsx                [novo] — `<SkillDetail>` com `SKILL.md`
│           │   ├── confirm.tsx               [novo] — `<ConfirmDeleteGlobal>` (frase textual)
│           │   ├── edit.tsx                  [novo] — `<EditSkill>` Local (direto) e Global (gera proposta)
│           │   ├── bindings.ts               [novo] — `useSkillsBindings`
│           │   ├── loading.tsx               [novo] — reusa pattern de `projects/loading.tsx`
│           │   ├── trust.ts                  [novo] — `actionFor(scope, kind)` — pure UX rule
│           │   ├── types.ts                  [novo] — wire types
│           │   └── __tests__-snapshots/      [novo] — `__snapshots__/skills-*.test.tsx.snap`
│           └── projects/                     [mantém — referência]
└── scripts/
    └── generate-capabilities-docs.ts        [edit] — adiciona slug `skills`

TEST-GUIDE.md                                 [edit] — seção "Gestão de Skills (F4)"
```

### §2.2 Hierarquia de comandos (superfície visível)

| Comando | Tipo | Invocador | Espera Global | Referência |
|---|---|---|---|---|
| `/skill-list [global\|local]` | slash | operador | não | CLI `positronic skill list [--scope global\|local]` |
| `/skill-show <name> [global\|local]` | slash | operador | não | CLI `positronic skill show <name> [--scope global\|local]` |
| `/skill-create [global\|local] [name]` | slash | operador | somente na aprovação | CLI `positronic skill create <name> --scope … --file <SKILL.md>` |
| `/skill-edit <name> [global\|local]` | slash | operador | somente na aprovação | CLI `positronic skill edit <name> --scope … [--file <SKILL.md>]` |
| `/skill-delete <name> [global\|local]` | slash | operador | somente na aprovação | CLI `positronic skill delete <name> --scope …` |
| `/skill-workshop` | slash | operador | n/a (revisão de staging) | já existe |
| `/skill-workshop:request [global\|local] [name]` | slash | operador | n/a (alias deprecado de criação de proposta) | compatibilidade F2.2 |

### §2.3 Flag de proteção `--i-understand-this-is-global`

Mecanismo único, aplicado no serviço que **aprova** qualquer mutação
global e encaminhado por todos os pontos de entrada (CLI, TUI e HTTP):

- Slash: para mutações globais, o agente cria uma proposta; a tela de
  workshop pede a confirmação na aprovação.
- CLI: `skill-workshop approve` recebe a flag
  `--i-understand-this-is-global` quando a proposta é Global.
- TUI: `<SkillConfirm>` exige a frase correspondente à operação, por
  exemplo `delete global skill <name>` (case-sensitive).
- Service layer: helper `assertGlobalMutationAcknowledged({ scope,
  acknowledgement })` em `@positronic/skill-workshop/src/protect.ts`
  retorna `WorkshopError({ reason: "forbidden-global-action" })` se a
  aprovação muta uma Global Skill sem confirmação. É o último portão.

A nova razão `forbidden-global-action` é adicionada ao `WorkshopError`
em `source/opencode/packages/positronic-skill-workshop/src/schema.ts`
e mapeada para HTTP `403` em `withCliError` e nos handlers.

---

## §3. Capability doc unificado (skills)

### §3.1 Estado atual

`source/opencode/scripts/generate-capabilities-docs.ts` aponta para
`packages/positronic-skill-workshop/src/service.ts` com slug `workshop`.
O arquivo gerado vive em `positronic/docs/capabilities/workshop.md`.

### §3.2 Mudança (F4)

O gerador atual aceita uma fonte por documento e trata
`skill.workshop.*` como um caso especial no índice; isso não produz o
contrato unificado planejado. Alterá-lo para aceitar várias fontes por
documento e agrupar `service.ts` e `manage.ts` sob o slug `skill`. O
índice deve resolver tanto `experimental.positronic.skill.workshop.*`
quanto `experimental.positronic.skill.{list,show,edit,delete}` para
`skill.md`. `workshop.md` passa a ser um stub gerado de compatibilidade,
não uma segunda fonte de verdade.

O novo `manage.ts` declara os quatro contratos adicionais:

```ts
{
  files: [
    "packages/positronic-skill-workshop/src/service.ts",
    "packages/positronic-skill-workshop/src/manage.ts",
  ],
  slug: "skill",
  owner: "@positronic/skill-workshop",
  title: "Skills capabilities",
}
```

Os contratos devem estar em `manage.ts`, junto do Effect service, com TSDoc
`@capability experimental.positronic.skill.{list,show,edit,delete}`,
`@invoker operator-only`, `@input ...`, `@output ...`, `@example ...`,
`@adr 0018`. A regra de agrupamento do `renderIndex` é ajustada para
apontar ambas as famílias de `skill.*` para o documento unificado,
em vez de derivar um arquivo por operação.

ADR slug map é estendido para `"0018": "skill-management"`.

---

## §4. Hierarquia `/skill-*` — slash + CLI

### Épico 1 — Slash commands (Story 1.1–1.4)

#### Story 1.1 — Registrador `Positronic.SKILL_*`

**Arquivo:** `source/opencode/packages/opencode/src/command/index.ts`.

Cinco novos blocos seguem o padrão existente (`SKILL_WORKSHOPS`):

```ts
const SKILL_LIST = command({
  name: "skill-list",
  group: "Positronic",
  description: "List installed Global and Local Skills",
  template: loadTemplate("skill-list.txt"),
  category: "Positronic",
})
```

Mesma forma para `SKILL_SHOW`, `SKILL_CREATE`, `SKILL_EDIT`,
`SKILL_DELETE`. `SKILL_CREATE` reaproveita `SKILL_CREATOR_CONTENT`
embutido em `packages/positronic-skill-workshop/src/meta-skill.ts`
(mesma estratégia de `SKILL_WORKSHOP_REQUEST`).

**DoD:**

- [ ] `bun turbo typecheck --filter='./packages/opencode'` verde
- [ ] Cinco novos comandos aparecem no popup de slash (`/skill-...` lista 5 itens)
- [ ] Cada template `.txt` existe em `packages/opencode/src/command/template/positronic/`
- [ ] Snapshot do popup atualizado

#### Story 1.2 — Templates `.txt`

Para cada um dos cinco novos comandos, criar `skill-{list,show,create,edit,delete}.txt`:

| Template | Conteúdo |
|---|---|
| `skill-list.txt` | "List Global Skills and Local Skills (when in a project). For each, show name, scope, path, description, and last modified." |
| `skill-show.txt` | "Show SKILL.md of `<scope> <name>` using `experimental.positronic.skill.show`. Include frontmatter and full body." |
| `skill-create.txt` | "Use the bundled `skill-creator` meta-skill to draft a new `<scope>` skill named `<name>`. Stage via `skill.workshop.propose`. Operator review is mandatory." |
| `skill-edit.txt` | "Edit `<scope> <name>`. Local Skills are edited in place via `experimental.positronic.skill.edit`. Global Skills create an `update` proposal through the workshop; direct edits are forbidden." |
| `skill-delete.txt` | "Delete `<scope> <name>`. Local Skills are removed in place. Global Skills create a `delete` proposal; its approval requires explicit confirmation." |

**DoD:** todos os templates existem; os quatro comandos de gestão
referenciam `experimental.positronic.skill.{list,show,edit,delete}` e
`skill-create` referencia corretamente `skill.workshop.propose`.

#### Story 1.3 — CLI `positronic skill …`

**Arquivo novo:**
`source/opencode/packages/opencode/src/cli/cmd/positronic-skill.ts`.

Estrutura:

```ts
export const PositronicSkillCommand = cmd({
  command: "skill",
  builder: (yargs) => yargs
    .command(PositronicSkillListCommand)
    .command(PositronicSkillShowCommand)
    .command(PositronicSkillCreateCommand)
    .command(PositronicSkillEditCommand)
    .command(PositronicSkillDeleteCommand)
    .demandCommand(),
})
```

Cada subcomando invoca o `SkillWorkshop.Service` ou um novo
`SkillManage.Service` (ver Épico 2). `withCliError` é estendido para
mapear `forbidden-global-action` em `CliError` com mensagem:
`"Refusing global approval: pass --i-understand-this-is-global"`.
`create` recebe `<name>`, `--scope` e `--file`; o slash correspondente
continua carregando a meta-skill em uma sessão, algo que a CLI não pode
fazer.

**DoD:** `positronic skill --help` mostra os cinco subcomandos;
`positronic skill-workshop approve --help` documenta a flag; testes de
aprovação Global falham sem flag e passam com flag.

#### Story 1.4 — Popup do slash em `prompt/index.tsx`

Atualizar a lista de descrições de `/skill-*` no popup de
`prompt/index.tsx` (autocomplete). Manter `/skill-workshop` como entrada
canônica de revisão e marcar `/skill-workshop:request` como alias
deprecado de criação.

**DoD:** o popup lista `/skill-list` antes de `/skill-show`, ordem
alfabética; snapshots existentes de `prompt.test.tsx` permanecem
verdes; cinco novos itens registrados.

---

## §5. Capability layer (service + flag de proteção)

### Épico 2 — Services de gestão (Story 2.1–2.3)

#### Story 2.1 — `SkillManage.Service` no workshop

**Arquivo novo:**
`source/opencode/packages/positronic-skill-workshop/src/manage.ts`.

```ts
export interface Interface {
  /** @capability experimental.positronic.skill.list */
  readonly list: (input: ListInput) => Effect.Effect<readonly SkillSummary[], WorkshopError>
  /** @capability experimental.positronic.skill.show */
  readonly show: (input: ShowInput) => Effect.Effect<SkillFile, WorkshopError>
  /** @capability experimental.positronic.skill.edit */
  readonly edit: (input: EditInput) => Effect.Effect<SkillFile, WorkshopError>
  /** @capability experimental.positronic.skill.delete */
  readonly delete: (input: DeleteInput) => Effect.Effect<DeletedSkill, WorkshopError>
}
```

- `list` lê `$POSITRONIC_HOME/global-skills/` + `<projectRoot>/.positronic/skills/`.
  A UX aceita `global`/`local`; o schema persistido do workshop conserva
  `global`/`project`. Quando `scope === "global"`, lê só global; quando
  `scope === "local"`, lê só local. Nunca escreve.
- `show` retorna `{ scope, name, path, content, size, mtime, description }`.
- `edit`: Local grava diretamente com `expectedMtime`; Global cria uma
  proposta `update`, atribuída ao ator `operator`, sem sobrescrever o
  destino.
- `delete`: Local remove o diretório da skill; Global cria uma proposta
  `delete` com snapshot auditável, sem remover o destino.
- O workshop evolui `proposal.json` para v2 com
  `operation: "create" | "update" | "delete"`. O decoder interpreta
  propostas v1 como `create`. `approve` publica, substitui ou remove
  atomicamente conforme a operação; uma aprovação Global exige
  `acknowledgeGlobal`.
- Exportar e fornecer `SkillManage.node` no runtime da aplicação e no
  servidor HTTP, compartilhando o mesmo `PositronicPaths`/home do
  `SkillWorkshop.Service`; CLI, handlers e TUI não devem instanciar o
  store diretamente.

**DoD:**

- [ ] `bun turbo test --filter='@positronic/skill-workshop'` cobre
      `list/show/edit/delete` com snapshots
- [ ] TSDoc de cada capability preenche o gerador de docs

#### Story 2.2 — Guard de aprovação global e nova razão de erro

**Arquivo:**
`source/opencode/packages/positronic-skill-workshop/src/protect.ts`.

```ts
export const assertGlobalMutationAcknowledged = (
  scope: Scope,
  acknowledgement: boolean,
): Effect.Effect<void, WorkshopError> =>
  Effect.fail(new WorkshopError({ reason: "forbidden-global-action" })).pipe(
    Effect.when(() => scope === "global" && !acknowledgement),
    Effect.zipRight(Effect.void),
  )
```

`ApproveInput` recebe `acknowledgeGlobal?: boolean`; `schema.ts` recebe
`reason: Schema.Literals([..., "forbidden-global-action"])` e o decoder
compatível v1/v2.

**DoD:** tipo `WorkshopError.reason` cobre o novo literal; testes em
`protect.test.ts` cobrem proposta Global sem e com confirmação e proposta
Local sem confirmação. Testes do store cobrem leitura de v1 e aprovação
atômica de create, update e delete.

#### Story 2.3 — Integração com `SkillV2`

Após `edit`/`delete` local ou aprovação de uma proposta, invalidar a
descoberta chamando `SkillV2.Service.reload()` no ponto de integração.
`SkillV2.Directory` não existe; o cache atual pertence ao service e só é
reconstruído por `reload`. Documentar a política de recarregamento em ADR
0018 e testar que a lista pós-mutação não usa o cache anterior.

---

## §6. TUI robusta estilo `/projects`

### Épico 3 — Estrutura da nova TUI (Story 3.1–3.3)

#### Story 3.1 — Substituir `WorkshopView` por `SkillsLayout`

**Arquivo:** `source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx`.

```tsx
<Match when={props.route === "skill-workshop"}>
  <SkillsLayout api={props.api} />
</Match>
```

`WorkshopView` (linear) é substituído sem perder as operações de staging:
a aba `Staging` deve continuar permitindo inspecionar, aprovar e rejeitar
propostas. A rota `workshop` (deprecada) aponta para uma view simples de
aviso "Use /skill-workshop".

**DoD:** `bun turbo typecheck --filter='./packages/tui'` verde.

#### Story 3.2 — Diretório `skills/` espelhando `projects/`

Criar `packages/tui/src/feature-plugins/positronic/skills/` com os
mesmos 12 arquivos do `projects/` (README, frame, layout, tabs, browse,
filter, detail, confirm, edit, bindings, loading, trust, types).
Wireframes em [SKILLS_TUI_PLAN.md](../TUIs/SKILLS_TUI_PLAN.md).

**DoD:** arquivos existem; `Layout` ainda sem fetch (apenas esqueleto)
compila; snapshot vazio passa.

#### Story 3.3 — Bindings e modos

`bindings.ts` define `Mode` com union:

```ts
export type Mode =
  | "browse"
  | "filter"
  | "tabs"
  | "confirm-global-approval"
  | "edit-skill"
  | "loading"
  | "error"
```

Keymap segue o padrão do `projects/bindings.ts` (ver §3.2 do plan-irmão):

| Mode | Key | Action |
|------|-----|--------|
| `browse` | `↑`/`↓` | mover cursor |
| `browse` | `enter` | abrir skill (vai para `tabs`) |
| `browse` | `/` | filter |
| `browse` | `e` | editar (Local: direto; Global: cria proposta `update`) |
| `browse` | `d` | deletar (Local: direto; Global: cria proposta `delete`) |
| `browse` | `1`/`2`/`3` | alternar aba `Staging`/`Global`/`Local` |
| `browse` | `r` | refetch |
| `browse` | `q` | sair |
| `filter` | `enter`/`esc` | aplicar / limpar |
| `confirm-global-approval` | exige frase conforme a operação, como `delete global skill <name>` (case-sensitive) |
| `tabs` | `1`/`2`/`3` | alternar sub-tab (skill body / metadata / proposta) |

---

### Épico 4 — Rotas HTTP `experimental.positronic.skill.*`

#### Story 4.1 — Endpoints no `positronic.ts` group

**Arquivo:** `source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`.

Quatro endpoints de gestão e três de revisão de staging são necessários:

```ts
HttpApiEndpoint.get("skillList", "/experimental/positronic/skill/list", {
  success: described(SkillListResponse, "..."),
  error: HttpApiError.InternalServerError,
}),
HttpApiEndpoint.get("skillShow", "/experimental/positronic/skill/show", {
  success: described(SkillShowResponse, "..."),
  error: HttpApiError.NotFound,
}),
HttpApiEndpoint.post("skillEdit", "/experimental/positronic/skill/edit", {
  success: described(SkillEditResponse, "..."),
  error: ...,
}),
HttpApiEndpoint.post("skillDelete", "/experimental/positronic/skill/delete", {
  success: described(SkillDeleteResponse, "..."),
  error: ...,
}),
HttpApiEndpoint.get("workshopInspect", "/experimental/positronic/workshop/:agentID/:proposalID", { ... }),
HttpApiEndpoint.post("workshopApprove", "/experimental/positronic/workshop/:agentID/:proposalID/approve", { ... }),
HttpApiEndpoint.post("workshopReject", "/experimental/positronic/workshop/:agentID/:proposalID/reject", { ... }),
```

`WorkspaceRoutingMiddleware` aplicado em todos.

**DoD:** typecheck verde; `bun test` em
`packages/opencode/test/server/routes/positronic-skill.test.ts` verde.

#### Story 4.2 — Handlers

**Arquivo:** `source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`.

Quatro `Effect.fn` mapeiam para `SkillManage.Service`; três mapeiam para
`SkillWorkshop.Service` (`inspect`, `approve`, `reject`). Erro
`forbidden-global-action` mapeia para HTTP 403 com mensagem em PT-BR.
O payload de aprovação contém `acknowledgeGlobal`; o handler não pode
confiar somente no diálogo TUI.

**DoD:** sete handlers registrados em `handlers.handle(...)`;
snapshots HTTP atualizados.

---

### Épico 5 — Componentes TUI (Story 5.1–5.5)

#### Story 5.1 — `<SkillsBrowse>` e `<SkillsFilter>`

Espelha `ProjectsBrowse`/`ProjectsFilter`. Lista filtrada pela aba
ativa (`Staging` / `Global` / `Local`). Para `Staging`, consome
`/experimental/positronic/workshop`; para `Global`,
`/experimental/positronic/skill/list?scope=global`; para `Local`,
`?scope=local`.

**DoD:** snapshots `skills-browse.test.tsx.snap`,
`skills-filter.test.tsx.snap` verde.

#### Story 5.2 — `<SkillDetail>`

Right pane. Mostra:
- Cabeçalho: nome, descrição, label `Global Skill`/`Local Skill`.
- Metadados: path absoluto, agentID (se conhecida), data de aprovação e,
  quando aplicável, operação da proposta.
- Corpo: `<markdown>` renderizando `SKILL.md` (syntax style NEUTRAL).
- Ações: `Edit`, `Delete` (com guard de scope), `Back`.

**DoD:** snapshot `skills-detail.test.tsx.snap` verde.

#### Story 5.3 — `<ConfirmGlobalApproval>`

`<ConfirmGlobalApproval>` exige em uma `<input>` a frase exata associada
à operação: `create global skill <name>`, `update global skill <name>` ou
`delete global skill <name>`. A ação padrão é `cancel`; `enter` apenas
submete quando a frase bate e envia `acknowledgeGlobal: true`.

**DoD:** snapshots `skills-confirm.test.tsx.snap` cobrem 80x24 com
3 estados: idle, error (frase errada), ready.

#### Story 5.4 — `<EditSkill>`

Dois modos:
- `local`: spawn do `$EDITOR` em tmp file (reusa
  `packages/tui/src/editor.ts`) + `POST /experimental/positronic/skill/edit`
  com `expectedMtime`.
- `global`: cria proposta `update` via `skill.workshop.propose` e mostra
  ao operador o ID da proposta no rodapé. Nunca grava diretamente; a
  confirmação ocorre na aprovação da proposta.

**DoD:** snapshot `skills-edit.test.tsx.snap` verde; testa ambos os
modos; testa `no-editor`, `exit` e `spawn-error`.

#### Story 5.5 — `<SkillsTabs>` e integração com `<Layout>`

Três abas no tab-bar horizontal: `Staging` / `Global` / `Local`.
Cada aba tem seu próprio `SkillDetail` no right pane quando um item
está selecionado. A aba `Staging` também oferece `Inspect`, `Approve` e
`Reject`; `Approve` abre a confirmação global quando pertinente. Switch
entre abas faz refetch.

**DoD:** snapshot `skills-tabs.test.tsx.snap` + smoke test
integração cobre a sequência "abrir `/skill-workshop` → 1 (Staging) →
3 (Local) → selecionar → enter → ver detalhe".

---

## §7. Capability documentation, ADR e TEST-GUIDE

### Épico 6 — Documentação (Story 6.1–6.3)

#### Story 6.1 — ADR 0018

**Arquivo novo:**
`positronic/docs/decisions/0018-skill-management.md`.

Estrutura:

- **Status:** Proposed while this plan is a draft; Accepted only with the
  operator's approval of the decision.
- **Date:** 2026-09-22
- **Deciders:** operador + agente
- **Companions:** ADR 0013
- **Context:** as três lacunas (hierarquia `/skill-*`, proteção assimétrica, TUI robusta)
- **Decision:** quatro decisões:
  1. Hierarquia `/skill-*` (cinco comandos + `skill-workshop` canônico)
  2. Confirmação `--i-understand-this-is-global` na aprovação de cada
     mutação Global
  3. TUI anexada à rota `/skill-workshop`
  4. Reuso da confirmação no service layer
     (`assertGlobalMutationAcknowledged`) e schema v2 compatível
- **Alternatives Considered:** manter `/skill-workshop` como única entrada (rejeitada: não cobre diretriz 4); criar rota paralela `/skills` (rejeitada: duplica atalho); allowlist de global skills editáveis (rejeitada: complexidade de manutenção).

**DoD:** ADR aprovada pelo operador e indexada em
`positronic/AGENTS.md`.

#### Story 6.2 — Capability doc unificado

Atualizar `generate-capabilities-docs.ts` para emitir `skill.md`
unificado a partir de `service.ts` e `manage.ts`, além do stub
compatível `workshop.md`. Atualizar `adrSlug` com `0018`.

**DoD:** `bun run docs:capabilities` regenera; `bun run docs:capabilities:check` verde no CI.

#### Story 6.3 — TEST-GUIDE

**Arquivo:** `TEST-GUIDE.md` (raiz do repositório).

Nova seção "Gestão de Skills (F4)" (após a seção de Skill Workshop):

```
## Gestão de Skills (F4)
### Hierarquia /skill-*
### TUI robusta (rota /skill-workshop)
### Flag de proteção --i-understand-this-is-global
### Comandos: list, show, create, edit, delete
```

Cada subseção traz exemplos de invocação (slash e CLI) e o resultado
esperado.

**DoD:** o operador consegue, lendo apenas TEST-GUIDE, executar todos os
fluxos F4 sem consultar ADR.

---

## §8. Capability README e índice

### Épico 7 — README e índice (Story 7.1)

#### Story 7.1 — `packages/positronic-skill-workshop/README.md`

Documenta:
- Estrutura de arquivos do package.
- Como criar uma nova capability no pacote (TDD pattern: TSDoc
  `@capability` → `generate-capabilities-docs.ts`).
- Tabela de capabilities atuais (`skill.workshop.*` + `skill.{list,show,edit,delete}`).
- Como `assertGlobalMutationAcknowledged` é aplicado na aprovação.

**DoD:** o operador consegue descobrir todas as capabilities do pacote
sem ler `service.ts`.

---

## §9. Plano de execução em ordem (ordem de merge)

### Merge 1 — ADR 0018 + fundação do Épico 2 (schema + services + proteção)

PR único. Branch: `positronic/skill-workshop-v2`. Introduz o decoder
compatível v1/v2, `operation`, `acknowledgeGlobal`, `SkillManage.Service`
e testes. Nenhuma superfície pode chamar capacidades de gestão antes de
esta fundação existir.

### Merge 2 — Épico 1 (slash + CLI + templates + popup)

PR único. Branch: `positronic/skill-hierarchy`. Registra o grupo
`positronic skill …`, os cinco slash commands e seus testes, sobre a
fundação do Merge 1.

### Merge 3 — Épico 4 (rotas HTTP + handlers)

PR único. Branch: `positronic/skill-http`. Adiciona os quatro endpoints
de gestão e os três endpoints de staging necessários à TUI.

### Merge 4 — Épicos 3 e 5 (TUI)

PR único. Branch: `positronic/skill-tui`. Entregue em sub-PRs de
estrutura/bindings, componentes e integração, conforme revisão.

### Merge 5 — Épicos 6.2, 6.3 e 7 (docs + README)

PR único. Atualiza gerador, `skill.md`, stub `workshop.md`, TEST-GUIDE,
README e índices depois de a interface estar estável.

---

## §10. Definição de Pronto por épico

| Épico | DoD |
|---|---|
| 1 | Slash e o grupo CLI listam, mostram, criam, editam e removem; popup mostra 5 itens e marca o alias legado como deprecado. |
| 2 | `SkillManage.Service` cobre 4 capacidades; schema v2 lê v1; `assertGlobalMutationAcknowledged` auditável; a nova razão mapeia para HTTP 403 e CLI exit code 4. |
| 3 | TUI renderiza com 3 abas, frame, breadcrumb, footer contextual e mantém `inspect`/`approve`/`reject` em Staging. |
| 4 | Sete endpoints HTTP testados com `bun test`; OpenAPI regenerado. |
| 5 | Componentes TUI com snapshots 80x24; smoke test cobre Local e aprovação de revisão Global com confirmação. |
| 6 | ADR 0018 aprovada; `skill.md` e o stub `workshop.md` são regenerados e verificados por `bun run docs:capabilities:check`; TEST-GUIDE cobre F4. |
| 7 | `positronic-skill-workshop/README.md` cobre todas as capabilities. |

---

## §11. Definição de Pronto global (CI gates)

Antes de marcar a F4 como completa:

- [ ] `cd source/opencode && bun turbo typecheck --filter='./packages/positronic-skill-workshop' --filter='./packages/opencode' --filter='./packages/tui'` verde
- [ ] `cd source/opencode && bun turbo test --filter='@positronic/skill-workshop'` verde
- [ ] `cd source/opencode && bun turbo test --filter='@opencode-ai/tui'` sem regressões
- [ ] `cd source/opencode && bun run docs:capabilities:check` verde
- [ ] Superprojeto: `git status --short` limpo
- [ ] Todos os sub-PRs merged em `main`
- [ ] Submódulo `source/opencode` bumpado para o SHA final da F4
- [ ] TEST-GUIDE atualizado e revisado

---

## §12. Plano B / Rollback

Se algum merge travar:

1. Reverter merge em `main` via `git revert <merge-commit>`.
2. Sub-PRs subsequentes devem ser baseados em `main` após o revert.
3. A ADR 0018 permanece como referência para re-trabalho.

Cada sub-PR é isolado por contrato de capability, mas a fundação de
schema/service/proteção é pré-requisito para a CLI, HTTP e TUI. A
proteção não é enhancement opcional: a aprovação global nunca pode ser
exposta antes do guard do serviço.

---

## §13. Status atual e histórico

- **2026-09-22** — Plano de execução criado (v1, rascunho), alinhado ao
  plan de decisões ainda pendente de aprovação.
- **Próxima etapa:** aprovar ADR 0018 e o plan; então iniciar a fundação
  de schema/service/proteção do Merge 1.

---

## §14. Referências

- [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md) — decisões propostas
- [POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) — F2.2 (concluído)
- [ADR 0013](../decisions/0013-skill-workshop.md) — workshop base
- [POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) — referência TUI
- [projects-TUI-layout.md](../TUIs/projects-TUI-layout.md) — wireframes referência
- [TEST-GUIDE.md](../../../TEST-GUIDE.md) — guia operacional
- [AGENTS.md](../../AGENTS.md) — convenções do projeto
