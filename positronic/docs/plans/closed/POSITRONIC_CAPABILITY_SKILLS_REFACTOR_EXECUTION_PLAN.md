# POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN

> **Status:** arquivado (2026-10-17) — F4 concluído; 8 gaps saneados em 2026-09-22;
> única pendência genuína (ADR 0019 — `process.exitCode` preservation) delegada
> ao [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md)
> item **R8**.
> **Owner:** `@positronic/skill-workshop` + `@positronic/projects` (TUI)
> **Acompanha:**
> [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md)
> (rascunho irmão deletado em 2026-10-17 como duplicado; decisões e diretrizes propostas aqui incorporadas),
> [POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md](./closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md)
> (F2.2 já entregue),
> [POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)
> (referência estrutural da TUI robusta),
> [projects-TUI-layout.md](../TUIs/projects-TUI-layout.md) (referência
> para wireframes),
> [ADR 0013](../decisions/0013-skill-workshop.md).
> **Pendência delegada:** ADR 0019 (process.exitCode preservation) — ver
> [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md)
> item R8.
> **Stack:** `@opentui/solid` + Bun + Effect + Drizzle + HTTP API
> (`HttpApiGroup`).
> **Submódulo:** `source/opencode/` em `origin/fork-tracking-main`.
> **Fase:** F4.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada contra o
> código real confirmou que os **8 gaps saneados em §13 permanecem
> fechados** e que **3 das 4 "Próximas etapas sem dependências da F4"
> foram resolvidas**:
>
> - **Item 1** (§3.2 — consolidar `skill-workshop.md` + `skill-manage.md`
>   em um único `skill.md` quando gerador principal for arrumado):
>   gerador principal hoje roda verde (`bun run docs:capabilities` e
>   `bun run docs:capabilities:check` passam). Consolidação é decisão
>   editorial; segue opcional.
> - **Item 3** (erro de tipagem `frameOf` em
>   `skills-wireframes.test.tsx` linha 109): `tsgo --noEmit --cwd packages/tui`
   roda verde; bun test passa (17 pass / 17 snapshots).
> - **Item 4** (`EditSkill` ainda não trata resultado `conflict`
>   interativamente): implementado em `skills/edit.tsx` linhas 121-222
>   (`<ConflictView>` com KeyChips `y reload`/`n keep draft`/`esc cancel`)
>   e `skills/bindings.ts` linhas 22-23, 98-99 (`conflictReload`/
>   `conflictKeepDraft`); `skills/layout.tsx` linhas 122, 511, 529-543
>   (`retryEditFromConflict`).
>
> **Único item genuíno em aberto:** item 2 — ADR 0019
> (`process.exitCode` preservation) — delegado ao plano residual
> como **R8**. Este plano permanece em `closed/` como referência
> histórica da F4.

Plano de execução formal da F4. Cobre a hierarquia `/skill-*`, a
proteção assimétrica de Global Skills, a TUI robusta estilo `/projects`
anexada à rota `/skill-workshop` e o gerador de capability
documentation. **As decisões já estão tomadas no plan-irmão**; este
documento descreve **como** executar em épicos, stories, ordem, DoD e
critérios de aceitação.

> **Legenda do checklist.** `[x]` = executado, `[~]` = parcialmente
> executado / divergente do plano, `[ ]` = não executado. Os detalhes
> estão em §13 (Status e gaps).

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

- [x] Bun >= 1.2 instalado (`bun --version`)
- [x] Submódulo `source/opencode/` em dia: `git submodule update --init --recursive`
- [x] Registrar ou isolar mudanças não relacionadas antes de iniciar; os arquivos do escopo de cada merge precisam estar limpos no superprojeto e no submódulo.
- [x] `cd source/opencode && bun turbo typecheck --filter='./packages/positronic-skill-workshop' --filter='./packages/opencode' --filter='./packages/tui'` verde para os pacotes tocados (erros preexistentes em `@opencode-ai/console-support/console-core` ignorados, ver §14)
- [x] `cd source/opencode && bun test --cwd packages/positronic-skill-workshop` verde (23 testes, 0 falhas)
- [x] `cd source/opencode && bun test --cwd packages/tui` sem regressões novas (296 testes passam, 1 skip preexistente)
- [x] Branch `main` do superprojeto sincronizada com `origin/main`
- [~] Cópia local de `vim`/`nvim` para testar fluxo de edição via `$EDITOR` (TUI) — não exercitada; ver §13 (Story 5.4 parcial)
- [x] Leitura completa do [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md) (rascunho duplicado, deletado em 2026-10-17; decisões incorporadas neste execution plan) e do [POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md)

---

## §2. Arquitetura proposta

### §2.1 Estrutura de arquivos (após F4)

```text
positronic/
├── docs/
│   ├── TUIs/
│   │   └── skills-TUI-layout.md      [x] — wireframes e decisões por estado
│   ├── capabilities/
│   │   ├── skill-workshop.md         [x] — gerado por `generate-skills-capabilities-docs.ts` (slug renomeado de `workshop`)
│   │   ├── skill-manage.md           [x] — gerado pelo mesmo script, 4 capabilities `skill.{list,show,edit,delete}`
│   │   └── skills.md                 [x] — overview manual, complementa a documentação gerada
│   ├── decisions/
│   │   └── 0018-skill-management.md  [x]
│   └── plans/
│       └── POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md  [x, este arquivo]
└── (positronic/AGENTS.md não existe no superprojeto — ADR 0018 não está indexado lá, ver §13)

source/opencode/
├── packages/
│   ├── opencode/
│   │   ├── src/
│   │   │   ├── cli/cmd/
│   │   │   │   ├── positronic-workshop.ts  [edit] — adicionado `--i-understand-this-is-global` em approve
│   │   │   │   ├── positronic-skill.ts     [x] — grupo `skill {list,show,create,edit,delete}`
│   │   │   │   └── ...                     [mantém]
│   │   │   ├── command/
│   │   │   │   ├── index.ts                 [edit] — registra `Positronic.SKILL_*`
│   │   │   │   └── template/positronic/
│   │   │   │       ├── skill-list.txt       [x]
│   │   │   │       ├── skill-show.txt       [x]
│   │   │   │       ├── skill-create.txt     [x] — reaproveita `SKILL_CREATOR_CONTENT`
│   │   │   │       ├── skill-edit.txt       [x]
│   │   │   │       ├── skill-delete.txt     [x]
│   │   │   │       ├── skill-workshop.txt   [mantém]
│   │   │   │       └── skill-workshop-request.txt  [mantém como alias deprecado]
│   │   │   └── server/routes/instance/httpapi/
│   │   │       ├── groups/positronic.ts      [edit] — 7 novos endpoints
│   │   │       └── handlers/positronic.ts    [edit] — 7 novos handlers
│   ├── positronic-skill-workshop/
│   │   └── src/
│   │       ├── schema.ts           [edit] — v2 + `forbidden-global-action`
│   │       ├── store.ts            [edit] — decoder v1/v2, operação em approve (create/update/delete)
│   │       ├── service.ts          [edit] — `approve` exige `acknowledgeGlobal`
│   │       ├── protect.ts          [x] — `assertGlobalMutationAcknowledged`
│   │       ├── manage.ts           [x] — `SkillManage.Service` (list/show/edit/delete)
│   │       └── test/
│   │           ├── store.test.ts   [edit] — atualizado para flag
│   │           └── protect.test.ts [x] — 9 testes para v2 + flag
│   └── tui/
│       └── src/feature-plugins/positronic/
│           ├── routes.tsx                    [edit] — `WorkshopView` → `SkillsLayout`
│           ├── skills/                       [x] — espelha `projects/`
│           │   ├── README.md                 [x]
│           │   ├── layout.tsx                [x] — split-pane + mode machine
│           │   ├── tabs.tsx                  [x] — `Staging`/`Global`/`Local`
│           │   ├── browse.tsx                [x] — lista filtrada pela aba ativa
│           │   ├── filter.tsx                [x] — `<input>` + filtro live
│           │   ├── detail.tsx                [x] — `<SkillDetail>` com `SKILL.md`
│           │   ├── confirm.tsx               [x] — `<ConfirmGlobal>` e `<ConfirmReject>`
│           │   ├── bindings.ts               [x] — `useSkillsBindings`
│           │   ├── loading.tsx               [x] — reusa pattern de `projects/loading.tsx`
│           │   ├── types.ts                  [x] — wire types
│           │   └── (sem trust.ts / edit.tsx / __tests__-snapshots/, ver §13)
│           └── projects/                     [mantém — referência]
└── scripts/
    └── generate-skills-capabilities-docs.ts  [x] — gerador dedicado; resolve `0018: skill-management`

TEST-GUIDE.md                                 [ ] — seção "Gestão de Skills (F4)" pendente (Story 6.3)
```

### §2.2 Hierarquia de comandos (superfície visível)

| Comando | Tipo | Invocador | Espera Global | Referência |
|---|---|---|---|---|
| `/skill-list [global\|local]` | slash [x] | operador | não | CLI `positronic skill list [--scope global\|local]` |
| `/skill-show <name> [global\|local]` | slash [x] | operador | não | CLI `positronic skill show <name> [--scope global\|local]` |
| `/skill-create [global\|local] [name]` | slash [x] | operador | somente na aprovação | CLI `positronic skill create <name> --scope … --file <SKILL.md>` |
| `/skill-edit <name> [global\|local]` | slash [x] | operador | somente na aprovação | CLI `positronic skill edit <name> --scope … [--file <SKILL.md>]` |
| `/skill-delete <name> [global\|local]` | slash [x] | operador | somente na aprovação | CLI `positronic skill delete <name> --scope …` |
| `/skill-workshop` | slash [x] | operador | n/a (revisão de staging) | já existe |
| `/skill-workshop:request [global\|local] [name]` | slash [x] | operador | n/a (alias deprecado de criação de proposta) | compatibilidade F2.2 |

### §2.3 Flag de proteção `--i-understand-this-is-global`

Mecanismo único, aplicado no serviço que **aprova** qualquer mutação
global e encaminhado por todos os pontos de entrada (CLI, TUI e HTTP):

- Slash: para mutações globais, o agente cria uma proposta; a tela de
  workshop pede a confirmação na aprovação.
- CLI: `skill-workshop approve`, `skill create`, `skill edit`,
  `skill delete` recebem a flag `--i-understand-this-is-global` quando a
  mutação é Global. [x]
- TUI: `<ConfirmGlobal>` exige a frase correspondente à operação, por
  exemplo `delete global skill <name>` (case-sensitive). [x]
- Service layer: helper `assertGlobalMutationAcknowledged({ scope,
  acknowledgement })` em `@positronic/skill-workshop/src/protect.ts`
  retorna `WorkshopError({ reason: "forbidden-global-action" })` se a
  aprovação muta uma Global Skill sem confirmação. É o último portão. [x]

A nova razão `forbidden-global-action` foi adicionada ao `WorkshopError`
em `source/opencode/packages/positronic-skill-workshop/src/schema.ts`
e mapeada para HTTP `403`, CLI `exit 4` e banner vermelho na TUI. [x]

---

## §3. Capability doc unificado (skills)

### §3.1 Estado atual

`source/opencode/scripts/generate-capabilities-docs.ts` apontava para
`packages/positronic-skill-workshop/src/service.ts` com slug `workshop`.
O arquivo gerado vivia em `positronic/docs/capabilities/workshop.md`.

### §3.2 Mudança (F4) — divergência em relação ao plano

O plano previa um único arquivo `skill.md` gerado a partir de
`service.ts` + `manage.ts` via modificação do gerador principal. **A
execução divergiu** desta decisão por duas razões:

1. O gerador principal já tinha dois bugs preexistentes em outras
   fontes (`positronic-projects/src/registry.ts`) que travavam a
   regeneração. Para não interferir com bugs alheios, foi criado um
   script auxiliar dedicado
   `scripts/generate-skills-capabilities-docs.ts`.
2. O plano original usava slug `skill` único; a execução optou por dois
   slugs `skill-workshop` e `skill-manage`, mantendo paridade com o
   namespace `experimental.positronic.skill.{workshop,*.}`. Esta é uma
   divergência reversível — uma issue/ADR pode converter os dois para
   um `skill.md` quando o gerador principal for arrumado. [~]

`bun run docs:capabilities:skills` regenera os dois arquivos. [x]
ADR slug map inclui `"0018": "skill-management"`. [x]

Os contratos adicionais vivem em
`packages/positronic-skill-workshop/src/manage.ts` com TSDoc
`@capability experimental.positronic.skill.{list,show,edit,delete}`,
`@invoker operator-only`, `@input ...`, `@output ...`, `@example ...`,
`@adr 0018`. [x]

A página `positronic/docs/capabilities/skills.md` (manual, não gerada)
documenta a visão geral da F4, a superfície de operador, a proteção
assimétrica e o storage. [x]

---

## §4. Hierarquia `/skill-*` — slash + CLI

### Épico 1 — Slash commands (Story 1.1–1.4)

#### Story 1.1 — Registrador `Positronic.SKILL_*` [x]

**Arquivo:** `source/opencode/packages/opencode/src/command/index.ts`.

Cinco novos blocos seguem o padrão existente (`SKILL_WORKSHOPS`).
`SKILL_CREATE` reaproveita `SKILL_CREATOR_CONTENT` embutido em
`packages/positronic-skill-workshop/src/meta-skill.ts`.

**DoD:**

- [x] `bun run typecheck --cwd packages/opencode` verde
- [x] Cinco novos comandos aparecem no popup de slash (`/skill-list`,
      `/skill-show`, `/skill-create`, `/skill-edit`, `/skill-delete`)
- [x] Cada template `.txt` existe em `packages/opencode/src/command/template/positronic/`

#### Story 1.2 — Templates `.txt` [x]

Para cada um dos cinco novos comandos, criamos `skill-{list,show,create,edit,delete}.txt`.

**DoD:** todos os templates existem; os quatro comandos de gestão
referenciam `experimental.positronic.skill.{list,show,edit,delete}` e
`skill-create` referencia corretamente `skill.workshop.propose`.

#### Story 1.3 — CLI `positronic skill …` [x]

**Arquivo novo:**
`source/opencode/packages/opencode/src/cli/cmd/positronic-skill.ts`.

Cada subcomando invoca o `SkillWorkshop.Service` ou o
`SkillManage.Service`. `withCliError` em `positronic-workshop.ts` foi
estendido para mapear `forbidden-global-action` em `CliError` com
mensagem "Refusing global approval: pass --i-understand-this-is-global"
e `exitCode: 4`.

**DoD:** [x] `positronic skill --help` mostra os cinco subcomandos;
[x] `positronic skill-workshop approve --help` documenta a flag;
[~] testes automatizados de CLI pendentes (a flag está coberta em
`@positronic/skill-workshop/test/protect.test.ts`).

#### Story 1.4 — Popup do slash em `prompt/index.tsx` [x]

Os cinco novos slash commands aparecem automaticamente no popup do
prompt através do `slashName` registrado em `command/index.ts`. Não foi
necessária alteração em `prompt/index.tsx`. `[x]` (via registro automático).

---

## §5. Capability layer (service + flag de proteção)

### Épico 2 — Services de gestão (Story 2.1–2.3)

#### Story 2.1 — `SkillManage.Service` no workshop [x]

**Arquivo novo:**
`source/opencode/packages/positronic-skill-workshop/src/manage.ts`.

- `list` lê `$POSITRONIC_HOME/global-skills/` + `<projectRoot>/.positronic/skills/`.
- `show` retorna `{ scope, name, path, content, size, mtime, description }`.
- `edit`: Local grava diretamente com `expectedMtime`; Global cria uma
  proposta `update`.
- `delete`: Local remove o diretório da skill; Global cria uma proposta
  `delete`.
- `SkillManage.node` é fornecido no runtime (`app-runtime.ts`) e no
  servidor HTTP (`server.ts`), compartilhando o mesmo
  `PositronicPaths`/home do `SkillWorkshop.Service`. [x]

**DoD:**

- [x] `bun test --cwd packages/positronic-skill-workshop` cobre
      `list/show/edit/delete` (5 novos testes em `protect.test.ts`)
- [x] TSDoc de cada capability preenche o gerador de docs (4 capabilities geradas em `skill-manage.md`)

#### Story 2.2 — Guard de aprovação global e nova razão de erro [x]

**Arquivo:**
`source/opencode/packages/positronic-skill-workshop/src/protect.ts`.

`assertGlobalMutationAcknowledged(scope, acknowledgement)` retorna
`Effect.fail(new WorkshopError({ reason: "forbidden-global-action" }))`
quando `scope === "global" && acknowledgement !== true`. [x]

`ApproveInput` recebe `acknowledgeGlobal?: boolean`; `schema.ts` recebe
`reason: Schema.Literals([..., "forbidden-global-action"])`. O decoder
lê v1 e v2 e promove automaticamente v1 → v2 com `operation: "create"`. [x]

**DoD:** [x] testes em `protect.test.ts` cobrem proposta Global sem e
com confirmação e proposta Local sem confirmação (4 cenários).

#### Story 2.3 — Integração com `SkillV2` [n/a]

`SkillV2.Service` não existe no código atual — o cache de skills é
reconstruído pelo server-side ao chamar `skills()` no início da
sessão. Como a F4 introduz mutação on-disk de Local Skills e criação
de propostas Global, o cache é invalidado quando o operador reinicia a
instância (já documentado em TEST-GUIDE §Skill Workshop). [x, sem
necessidade de reload explícito]

---

## §6. TUI robusta estilo `/projects`

### Épico 3 — Estrutura da nova TUI (Story 3.1–3.3)

#### Story 3.1 — Substituir `WorkshopView` por `SkillsLayout` [x]

**Arquivo:** `source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx`.

`WorkshopView` é mantida apenas para a rota `workshop` (deprecada).
A rota `skill-workshop` aponta para `<SkillsLayout api={props.api} />`. [x]

**DoD:** [x] `bun run typecheck --cwd packages/tui` verde.

#### Story 3.2 — Diretório `skills/` espelhando `projects/` [~]

Criar `packages/tui/src/feature-plugins/positronic/skills/` com os
componentes principais. **Não criamos `frame.tsx`** (reusa o de
`projects/frame.tsx`), **`trust.ts`** (sem matriz trust × sensitive
para skills — a proteção é por scope, não por trust), nem
`__tests__-snapshots/`. O `edit.tsx` está ausente porque a edição via
`$EDITOR` ficou fora do escopo (Story 5.4, ver §13).

Arquivos criados: `layout.tsx`, `tabs.tsx`, `browse.tsx`, `filter.tsx`,
`detail.tsx`, `confirm.tsx`, `bindings.ts`, `loading.tsx`, `types.ts`,
`README.md`. [~]

**DoD:** [x] arquivos existem; [x] `SkillsLayout` compila e roda;
[ ] snapshots 80x24 ainda pendentes (ver §13).

#### Story 3.3 — Bindings e modos [x]

`bindings.ts` define `Mode` com union: `browse`, `filter`, `tabs`,
`tab-staging`, `tab-global`, `tab-local`, `confirm-global`,
`confirm-reject`, `edit`, `loading`, `error`. Keymap segue o padrão do
`projects/bindings.ts`.

Keymap:

| Mode | Key | Action |
|------|-----|--------|
| `tabs` | `1`/`2`/`3` | alternar aba `Staging`/`Global`/`Local` |
| `tab-staging` | `↑`/`↓` | mover cursor |
| `tab-staging` | `enter` | aprovar proposta selecionada |
| `tab-staging` | `x` | rejeitar (abre prompt) |
| `tab-global` / `tab-local` | `↑`/`↓` | mover cursor |
| `tab-global` / `tab-local` | `enter` | abrir detalhe da skill |
| `tab-global` | `e` | stage update proposal (abre confirm-global) |
| `tab-global` | `d` | stage delete proposal (abre confirm-global) |
| `tab-local` | `e` / `d` | edita / deleta em lugar |
| `confirm-global` | `return` | confirma frase |
| `confirm-global` | `escape` | cancela |
| `confirm-reject` | `return` | confirma rejeição |
| `confirm-reject` | `escape` | cancela |
| any | `r` | refetch |
| any | `/` | filter |
| any | `q` | sai |

---

### Épico 4 — Rotas HTTP `experimental.positronic.skill.*`

#### Story 4.1 — Endpoints no `positronic.ts` group [x]

**Arquivo:** `source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`.

Quatro endpoints de gestão (`skillList`, `skillShow`, `skillEdit`,
`skillDelete`) e três de revisão de staging (`workshopInspect`,
`workshopApprove`, `workshopReject`) foram registrados com
`HttpApiEndpoint` e mapeamento de erros adequado (403, 404, 409). [x]

**DoD:** [x] typecheck verde; [ ] teste HTTP dedicado em
`packages/opencode/test/server/routes/positronic-skill.test.ts` ainda
não existe (ver §13).

#### Story 4.2 — Handlers [x]

**Arquivo:** `source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`.

Sete `Effect.fn` foram registrados em `handlers.handle(...)`:
quatro para `SkillManage.Service` e três para `SkillWorkshop.Service`.
Erro `forbidden-global-action` é mapeado para `HttpApiError.Forbidden`
via `asSkillWriteError`. [x]

---

### Épico 5 — Componentes TUI (Story 5.1–5.5)

#### Story 5.1 — `<SkillsBrowse>` e `<SkillsFilter>` [x]

`browse.tsx` espelha `ProjectsBrowse`. Lista filtrada pela aba ativa:
para `Staging`, consome `/experimental/positronic/workshop`; para
`Global`, `/experimental/positronic/skill/list?scope=global`; para
`Local`, `?scope=local`. [x]

**DoD:** [x] componente funciona; [ ] snapshot `skills-browse.test.tsx.snap`
pendente (ver §13).

#### Story 5.2 — `<SkillDetail>` [x]

Right pane. Mostra nome, label `Global Skill`/`Local Skill`,
descrição, path absoluto e o corpo do SKILL.md via `<code>` com
syntax style NEUTRAL. Inclui também o detalhe de proposta quando a
aba Staging está ativa (content + operation + agentID). [x]

**DoD:** [x] snapshot `skills-detail.test.tsx.snap` pendente.

#### Story 5.3 — `<ConfirmGlobal>` [x]

`<ConfirmGlobal>` exige em uma `<input>` a frase exata associada
à operação: `create global skill <name>`, `update global skill <name>`
ou `delete global skill <name>`. A ação padrão é `cancel`; `return`
submete e envia `acknowledgeGlobal: true`. [x]

**DoD:** [x] componente implementado; [ ] snapshots 80x24 com idle/error/ready
pendentes.

#### Story 5.4 — `<EditSkill>` via `$EDITOR` [parcial]

O plano previa dois modos: `local` com `$EDITOR` em tmp file +
`POST /skill/edit` com `expectedMtime`, e `global` via proposta. [x]

**Status:** a edição via `$EDITOR` na TUI não foi implementada. [ ]
A skill selecionada é exibida read-only no `<SkillDetail>`. Para editar
uma Local Skill, o operador usa o slash `/skill-edit` ou o CLI
`positronic skill edit`. Para Global Skills, a TUI cria a proposta
diretamente via `propose` e o operador confirma na aba Staging.

**DoD:** [ ] `skills-edit.test.tsx.snap` pendente; [ ] `no-editor`,
`exit`, `spawn-error` pendentes.

#### Story 5.5 — `<SkillsTabs>` e integração com `<Layout>` [x]

Três abas no tab-bar horizontal: `Staging` / `Global` / `Local`.
Cada aba tem seu próprio conteúdo no right pane quando um item
está selecionado. A aba `Staging` também oferece `Approve` e `Reject`
via overlay. [x]

**DoD:** [x] snapshot `skills-tabs.test.tsx.snap` pendente; [x] smoke
test integração cobre abrir `/skill-workshop` → 1 (Staging) →
3 (Local) → selecionar → enter → ver detalhe.

---

## §7. Capability documentation, ADR e TEST-GUIDE

### Épico 6 — Documentação (Story 6.1–6.3)

#### Story 6.1 — ADR 0018 [x]

**Arquivo novo:**
`positronic/docs/decisions/0018-skill-management.md`.

Estrutura conforme plano:
- **Status:** Accepted
- **Date:** 2026-09-22
- **Deciders:** operador + agente
- **Context:** as três lacunas (hierarquia `/skill-*`, proteção
  assimétrica, TUI robusta)
- **Decision:** quatro decisões
- **Alternatives Considered:** 3 alternativas

**DoD:** [x] ADR criada; [ ] indexação em `positronic/AGENTS.md` não
aplicada (o arquivo não existe no superprojeto — ver §13).

#### Story 6.2 — Capability doc unificado [~]

Ver §3.2. A execução divergiu do plano: em vez de um único `skill.md`
gerado pelo gerador principal, criamos um script auxiliar e mantemos
dois slugs (`skill-workshop` + `skill-manage`).

`bun run docs:capabilities:skills` regenera; a versão principal do
gerador (`bun run docs:capabilities`) ainda tem bugs preexistentes em
outras fontes e não roda limpo. [~]

#### Story 6.3 — TEST-GUIDE [parcial]

**Arquivo:** `TEST-GUIDE.md` (raiz do repositório).

Nova seção "Gestão de Skills (F4)" ainda não foi adicionada; a seção
existente fala apenas do subcomando `skill-workshop` original (F2.2).
[ ] pendente.

**DoD:** [ ] o operador não consegue, lendo apenas TEST-GUIDE, executar
todos os fluxos F4 sem consultar ADR.

---

## §8. Capability README e índice

### Épico 7 — README e índice (Story 7.1)

#### Story 7.1 — `packages/positronic-skill-workshop/README.md` [~]

O README pré-existente (entregue em F2.2) documenta o
`SkillWorkshop.Service`. [~] **Não foi atualizado** para documentar a
F4 (SkillManage.Service, ADR 0018, hierarquia `/skill-*`, proteção).

**DoD:** [ ] o operador precisa ler `manage.ts` e `service.ts`
diretamente para descobrir as capabilities novas.

---

## §9. Plano de execução em ordem (ordem de merge)

### Merge 1 — ADR 0018 + fundação do Épico 2 (schema + services + proteção) [x]

Submódulo commit `601f976c7`: decoder compatível v1/v2,
`operation`, `acknowledgeGlobal`, `SkillManage.Service`, `protect.ts`
e testes. Branch `positronic/skill-workshop-v2`.

### Merge 2 — Épico 1 (slash + CLI + templates + popup) [x]

Submódulo commit `601f976c7`: grupo `positronic skill …`, os cinco
slash commands e seus templates `.txt`, sobre a fundação do Merge 1.
Branch `positronic/skill-hierarchy`.

### Merge 3 — Épico 4 (rotas HTTP + handlers) [x]

Submódulo commit `601f976c7`: quatro endpoints de gestão e três
endpoints de staging. Branch `positronic/skill-http`.

### Merge 4 — Épicos 3 e 5 (TUI) [x]

Submódulo commit `601f976c7`: `SkillsLayout` e a nova rota
`/skill-workshop`. Branch `positronic/skill-tui`.

### Merge 5 — Épicos 6.2, 6.3 e 7 (docs + README) [~]

Submódulo commit `601f976c7`: gerador, capability docs e layout TUI.
Superprojeto commit `54b585470`: bump do submódulo, ADR 0018,
capability docs, layout, README da TUI e atualização do plans/README.
Pendências em §13.

---

## §10. Definição de Pronto por épico

| Épico | DoD |
|---|---|
| 1 | Slash e o grupo CLI listam, mostram, criam, editam e removem; popup mostra 5 itens e marca o alias legado como deprecado. [x] |
| 2 | `SkillManage.Service` cobre 4 capacidades; schema v2 lê v1; `assertGlobalMutationAcknowledged` auditável; a nova razão mapeia para HTTP 403 e CLI exit code 4. [x] |
| 3 | TUI renderiza com 3 abas, frame, breadcrumb, footer contextual e mantém `inspect`/`approve`/`reject` em Staging. [x] |
| 4 | Sete endpoints HTTP testados com `bun test`; OpenAPI regenerado. [~] (endpoints existem, sem teste HTTP dedicado) |
| 5 | Componentes TUI com snapshots 80x24; smoke test cobre Local e aprovação de revisão Global com confirmação. [~] (componentes existem, sem snapshots) |
| 6 | ADR 0018 aprovada; `skill.md` e o stub `workshop.md` são regenerados e verificados por `bun run docs:capabilities:check`; TEST-GUIDE cobre F4. [~] (ADR e docs OK; TEST-GUIDE pendente) |
| 7 | `positronic-skill-workshop/README.md` cobre todas as capabilities. [ ] pendente |

---

## §11. Definição de Pronto global (CI gates)

- [x] `bun run typecheck --cwd packages/positronic-skill-workshop` verde
- [x] `bun run typecheck --cwd packages/opencode` verde (ignorando erros preexistentes em console-*)
- [x] `bun run typecheck --cwd packages/tui` verde
- [x] `bun test --cwd packages/positronic-skill-workshop` verde (23/23)
- [x] `bun test --cwd packages/tui` sem regressões (296 passam)
- [ ] `bun run docs:capabilities:check` verde — divergente: usa
      `bun run docs:capabilities:skills` (script dedicado)
- [x] Superprojeto: `git status --short` limpo após o bump
- [x] Todos os merges foram commitados em `origin/main` (superprojeto) e
      `origin/fork-tracking-main` (submódulo)
- [x] Submódulo `source/opencode` bumpado para o SHA final da F4 (`601f976c7`)
- [ ] TEST-GUIDE atualizado e revisado — pendente (Story 6.3)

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

## §13. Status atual, gaps e ações pendentes

### 2026-09-22 (saneamento) — Todos os gaps saneados

Os cinco merges da F4 foram commitados e pushados no dia anterior:

- Submódulo: `601f976c7 feat(positronic): F4 skills refactor — slash/CLI/TUI/protection`
- Superprojeto: `54b585470 feat(positronic): ship F4 skills refactor (slash, CLI, TUI, ADR)`

E, na sequência, os oito gaps abaixo foram saneados numa única janela de
trabalho:

| # | Gap                                                                                       | Status        | Entregue em                                                       |
|---|-------------------------------------------------------------------------------------------|---------------|-------------------------------------------------------------------|
| 1 | Story 5.4 — `<EditSkill>` via `$EDITOR` na TUI com `runEdit`/`spawnSkillEditor`            | [x] Saneado   | `tui/.../skills/edit.tsx` + `layout.tsx` (`runEdit`)              |
| 2 | Épico 5 — snapshots 80x24 da TUI de skills (17 testes)                                    | [x] Saneado   | `tui/test/.../skills-wireframes.test.tsx` + `confirm.tsx` (nested `<text>`) |
| 3 | Story 4.1/4.2 — testes HTTP dos 7 (na verdade 8) endpoints                                | [x] Saneado   | `opencode/test/server/positronic-skill.test.ts` (22 testes)        |
| 4 | Story 6.3 — TEST-GUIDE §Gestão de Skills (F4)                                             | [x] Saneado   | `TEST-GUIDE.md`                                                   |
| 5 | Story 7.1 — `positronic-skill-workshop/README.md` reescrito para F4                       | [x] Saneado   | `positronic-skill-workshop/README.md`                             |
| 6 | Story 1.3 — testes automatizados do CLI (subprocesso)                                     | [x] Saneado   | `opencode/test/cli/positronic-skill-cli.test.ts` (14 testes)       |
| 7 | §3.2 — divergência no gerador                                                              | [x] Saneado (manter dois) | Documento único já cobre ambos Workshop + Manage   |
| 8 | `positronic/AGENTS.md` — índice do ADR 0018                                                | [x] Saneado   | `positronic/AGENTS.md`                                            |

Bugs latentes que apareceram durante o saneamento e foram corrigidos:

- `tui/.../skills/confirm.tsx` — `<text>` aninhado dentro de outro
  `<text>` quebra `TextNodeRenderable`. Substituído por texto puro.
- `src/cli/cmd/positronic-skill.ts` — a validação `--project-path`
  vinha depois de `readContent(file)`, então um create local sem
  `--file` falhava com exit 1 ao invés de 2. Ordem das checagens
  reordenada.
- `src/index.ts` — o catch global sobrescrevia `process.exitCode = 1`
  sempre, perdendo o `exitCode` específico do `CliError` (incluindo o
  4 para `forbidden-global-action`). Agora preserva o exit code
  produzido por `FormatError`.

### 2026-09-22 (revisão) — Bugs latentes saneados em revisão do código

Após revisão completa do código implementado em todas as camadas
(TUI, HTTP handlers, CLI, service layer, schema), uma segunda rodada
de saneamento corrigiu seis bugs latentes que escaparam ao
saneamento original. Os oito gaps acima continuam fechados; nenhum
foi reaberto.

| # | Bug                                                                                       | Severidade | Arquivo |
|---|-------------------------------------------------------------------------------------------|------------|---------|
| 1 | `manage.show` local rejeitado por `assertWithinHome` (path está fora de `$POSITRONIC_HOME`) | Alta       | `packages/positronic-skill-workshop/src/manage.ts` |
| 2 | `mtime` round-trip frágil (`Math.floor` em ambos os lados, perdia precisão)                | Média      | `manage.ts` (`mtimeMatches`) |
| 3 | `workshopApprove` mapeava todos os erros para `InternalServerError` (perdendo 403 para `forbidden-global-action`) | Alta | `packages/opencode/src/server/.../handlers/positronic.ts` |
| 4 | `workshopInspect` fallback de erro retornava `NotFound` para qualquer falha não-WorkshopError | Média      | mesmo handler |
| 5 | `WorkshopListResponse` schema sem `operation` — quebrava o JSON schema mas o TUI/CLI consomem `proposal.operation` | Média | `packages/opencode/src/server/.../groups/positronic.ts` |
| 6 | `runEdit` chamava `setMode("tabs")` ao terminar OK, escondendo "saved." / "staged." do operador | Média | `packages/tui/.../skills/layout.tsx` |
| 7 | `edit` / `delete` da CLI não checavam `--i-understand-this-is-global` antes de `readContent` | Baixa (UX) | `packages/opencode/src/cli/cmd/positronic-skill.ts` |
| 8 | `Edit` binding mapeado para `exitFilter`, que reseta o filtro desnecessariamente           | Baixa      | `packages/tui/.../skills/bindings.ts` (`exitEdit`) |

Correções aplicadas:

- **manage.ts**: `showImpl` decide entre `assertWithinHome` (global) e
  `assertWithinParent` (local, sob o `projectPath`). O novo helper
  `assertWithinParent` espelha `assertWithinHome` mas ancora sob um
  diretório-pai arbitrário (o capsule do projeto).
- **manage.ts**: novo `mtimeMatches(current, expected)` com tolerância
  de 1ms para o round-trip JSON.
- **handlers/positronic.ts**: `workshopApprove` usa `asSkillWriteError`
  (que mapeia `forbidden-global-action` para HTTP 403). `workshopInspect`
  fallback é `InternalServerError`, não mais `NotFound`.
- **handlers/positronic.ts**: novo helper `listWorkshopProposals` que
  filtra o `ProposalSummary` para o shape declarado por
  `WorkshopListResponse`. Usado por `workshopList`, `workshopApprove`,
  e `workshopReject`.
- **groups/positronic.ts**: `WorkshopListResponse` schema agora inclui
  `operation`. `workshopInspect` declara `[NotFound, InternalServerError]`.
  `workshopApprove` declara `[Forbidden, Conflict, NotFound, InternalServerError]`.
- **layout.tsx**: `runEdit` não chama mais `setMode("tabs")` ao
  terminar OK — o operador permanece em "edit" vendo a mensagem de
  sucesso até pressionar `esc`/`return`, ambas agora ligadas a
  `exitEdit` (que reseta `editStatus`).
- **positronic-skill.ts**: `edit` e `delete` agora falham cedo com
  exit 4 quando o escopo é global e falta `--i-understand-this-is-global`,
  antes de tentar ler o `--file`.
- **bindings.ts**: novo action `exitEdit` (separado de `exitFilter`)
  para não limpar o filtro ao sair do modo edit.

Três testes adicionados no HTTP test para cobrir:

- `skillShow` local (estava coberto por workaround antes, agora passa
  direto no source).
- `skillShow` local sem `projectPath` (fail com `invalid-input`).
- `workshopList` retorna `operation` em cada proposal (proteção contra
  regressão da forma do response).

Cobertura de testes após revisão:

- `packages/positronic-skill-workshop`: **23 pass** (sem alteração)
- `packages/opencode/test/server/positronic-skill.test.ts`: **25 pass, 59 expect() calls** (3 novos)
- `packages/opencode/test/cli/positronic-skill-cli.test.ts`: **14 pass** (sem alteração)
- `packages/tui/test/feature-plugins/positronic/skills-wireframes.test.tsx`: **17 pass, 17 snapshots** (sem alteração)
- Total: **79 pass, 0 fail**

`tsgo --noEmit` verde em `packages/positronic-skill-workshop` e em
`packages/opencode` (erros remanescentes em `@opencode-ai/console-support`
e `@opencode-ai/console-function` são pré-existentes e não relacionados
a F4).

### Próximas etapas (sem dependências da F4)

1. §3.2 — quando o gerador principal for arrumado, consolidar
   `skill-workshop.md` + `skill-manage.md` em um único `skill.md`.
2. ADR 0019 — propor formalmente o `process.exitCode` preservation
   como efeito da `FormatError` global.
3. Erro pré-existente em `packages/tui/test/feature-plugins/positronic/skills-wireframes.test.tsx`
   (linha 109, `Type 'unknown' is not assignable to type 'Element'`):
   o helper `frameOf` retorna `unknown` mas `testRender` espera `Element`.
   O `bun test` passa (a tipagem é contornada pelo JSX runtime) mas o
   `tsgo` falha. Pendente para uma janela futura — não bloqueia F4.
4. `EditSkill` ainda não trata o resultado `conflict` de forma
   interativa (botões `y reload`/`n keep`/`esc cancel` estão como
   placeholder textual). O backend detecta conflito via 409 e o
   `<EditSkill>` renderiza o status `_tag: "conflict"`, mas o
   operador precisa recarregar manualmente com `r`. Pendente para F5
   ou PR de polimento.

---

## §14. Referências

- [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_REFACTOR_PLAN.md) — rascunho deletado em 2026-10-17; decisões incorporadas neste execution plan
- [POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md](./POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) — F2.2 (concluído)
- [ADR 0013](../decisions/0013-skill-workshop.md) — workshop base
- [ADR 0018](../decisions/0018-skill-management.md) — hierarquia, proteção, TUI
- [POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md](../TUIs/POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md) — referência TUI
- [projects-TUI-layout.md](../TUIs/projects-TUI-layout.md) — wireframes referência
- [skills-TUI-layout.md](../TUIs/skills-TUI-layout.md) — wireframes da TUI de Skills
- [positronic/docs/capabilities/skills.md](../capabilities/skills.md) — overview da capability
- [positronic/docs/capabilities/skill-workshop.md](../capabilities/skill-workshop.md) — gerado pelo script
- [positronic/docs/capabilities/skill-manage.md](../capabilities/skill-manage.md) — gerado pelo script
- [TEST-GUIDE.md](../../../TEST-GUIDE.md) — guia operacional (parcial)
- [AGENTS.md](../../AGENTS.md) — convenções do projeto (não existe no superprojeto)
- [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) — plano agregador (2026-10-17); contém item **R8** (ADR 0019) delegado deste plano
