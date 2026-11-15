# @positronic/skill-workshop

`@positronic/skill-workshop` is the home of the **Skill Workshop**
(staging area for agent-authored skills, gated by operator approval) and
the **Skill Management** capabilities (list / show / edit / delete of
installed skills). Both layers share the same Effect-based service
contract, the same storage roots, and the same asymmetric protection
policy.

The package exposes two Effect services and a few helpers. A CLI, HTTP
adapter or TUI must enforce the documented invokers and the asymmetric
`--i-understand-this-is-global` policy for Global Skills — neither
operator nor agent can bypass `assertGlobalMutationAcknowledged` once a
proposal targets a Global destination.

> **Decision record.** Hierarquia `/skill-*`, flag de proteção e
> evolução compatível do schema v2 estão formalizadas em
> [ADR 0018](../../positronic/docs/decisions/0018-skill-management.md)
> e no plano de execução
> [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md).
> A renomeação para `Global Skill` / `Local Skill` e a separação de
> staging foi formalizada em [ADR 0013](../../positronic/docs/decisions/0013-skill-workshop.md).

## Source map

| File | Responsibility |
|------|----------------|
| [`src/schema.ts`](./src/schema.ts) | `ProposalMetadata` (v2), `SkillScope`, `SkillSummary`, `SkillFile`, `DeletedSkill`, `WorkshopError` (incl. `forbidden-global-action`). |
| [`src/store.ts`](./src/store.ts) | `WorkshopStore` — propose/list/inspect/approve/reject com decoder v1→v2 e locks atômicos. |
| [`src/service.ts`](./src/service.ts) | `SkillWorkshop.Service` — superfície pública do staging. |
| [`src/manage.ts`](./src/manage.ts) | `SkillManage.Service` — list/show/edit/delete de skills instaladas. |
| [`src/protect.ts`](./src/protect.ts) | `assertGlobalMutationAcknowledged` — guard único de mutações Global. |
| [`src/meta-skill.ts`](./src/meta-skill.ts) | Conteúdo embarcado da meta-skill `skill-creator` (reusado por `/skill-create`). |
| [`src/paths.ts`](./src/paths.ts) | Helpers de path (`globalSkillsRoot`, `projectSkillDirectory`, validadores). |
| [`src/index.ts`](./src/index.ts) | Barrel de exports (`Schema`, `Store`, `Protect`, `Manage`, `Paths`, services). |
| [`test/store.test.ts`](./test/store.test.ts) | Lifecycle v2: create, update, delete, conflict, mtime, drafts. |
| [`test/protect.test.ts`](./test/protect.test.ts) | Guard de proteção: global sem/com acknowledgement, local sempre passa, mapeamento HTTP/CLI. |

## Bundled skill seeds and upgrades

`positronic/share/templates/global-skills/<name>/SKILL.md` is the reviewed
source. Skills distributed by this package are mirrored in `assets/` and
loaded through `SeedTemplates.bundledContent`; the installed copy lives at
`$POSITRONIC_HOME/global-skills/<name>/SKILL.md`. Initial seed only creates a
missing file and preserves existing content. For updates, `upgradeDiff`
returns a diff and SHA-256 of the installed snapshot. Pass that exact
`currentHash` to `upgradeSkill(..., { confirm: true, expectedCurrentHash })`;
the apply refuses stale previews and saves the previous file beside it as a
private `.backup-<timestamp>-<uuid>` copy. Repreview after a conflict. This
helper does not imply that a running service's installed HOME copy was updated.

The `mcp-docker-workflow` template and package asset are kept byte-identical;
its seed, historical-content upgrade, custom-content conflict and reapply
fixtures are covered by `test/seed-templates.test.ts`.

## Capabilities

Capabilities são declaradas via TSDoc `@capability` nas interfaces Effect
e geradas pelos scripts:

- `bun run docs:capabilities:skills` regenera
  `positronic/docs/capabilities/skill-workshop.md` e
  `positronic/docs/capabilities/skill-manage.md`.
- `bun run docs:capabilities` (gerador principal, alvo do plano F4 §3.2)
  ainda tem bugs preexistentes em outras fontes e não roda limpo.

| Capability | Invocador | Service | ADR |
|------------|-----------|---------|-----|
| `experimental.positronic.skill.workshop.propose` | agent-only | `SkillWorkshop.Service.propose` | [0013](../../positronic/docs/decisions/0013-skill-workshop.md) |
| `experimental.positronic.skill.workshop.list` | operator-only | `SkillWorkshop.Service.list` | 0013 |
| `experimental.positronic.skill.workshop.inspect` | operator-only | `SkillWorkshop.Service.inspect` | 0013 |
| `experimental.positronic.skill.workshop.approve` | operator-only | `SkillWorkshop.Service.approve` | 0013 |
| `experimental.positronic.skill.workshop.reject` | operator-only | `SkillWorkshop.Service.reject` | 0013 |
| `experimental.positronic.skill.list` | operator-only | `SkillManage.Service.list` | [0018](../../positronic/docs/decisions/0018-skill-management.md) |
| `experimental.positronic.skill.show` | operator-only | `SkillManage.Service.show` | 0018 |
| `experimental.positronic.skill.edit` | operator-only | `SkillManage.Service.edit` | 0018 |
| `experimental.positronic.skill.delete` | operator-only | `SkillManage.Service.delete` | 0018 |

## Lifecycle

`propose` creates an immutable proposal directory at
`$POSITRONIC_HOME/agents/<agentID>/workshop/<proposalID>/`. The directory
contains `SKILL.md` (the untrusted content the agent wrote) and
`proposal.json` (the metadata, `schemaVersion: 2`).

A proposal is `staged`, then transitions exactly once to `approved` or
`rejected`. The schema is forward-compatible: `v1` proposals
(`schemaVersion: 1`) are auto-promoted on first read with
`operation: "create"`.

### Approval writes atomicamente

`approve` é o único ponto de escrita em destinos finais. Em aprovação:

- **`create`** — publica se o destino estiver ausente; se já existir
  com conteúdo idêntico, o status é apenas atualizado (recuperação de
  falha parcial); se o conteúdo diferir, retorna
  `WorkshopError({ reason: "already-exists" })`.
- **`update`** — substitui o destino atomicamente; se o destino não
  existir, retorna `WorkshopError({ reason: "missing" })`; se o
  conteúdo for idêntico, é no-op.
- **`delete`** — remove o destino atomicamente.

`update` e `delete` são introduzidos em F4. Operadores os disparam via
slash (`/skill-edit`, `/skill-delete`), via CLI
(`positronic skill edit`, `positronic skill delete`) ou via TUI
(aba `Global` da rota `/skill-workshop`).

### Destinos

- **Global Skills** — `$POSITRONIC_HOME/global-skills/<name>/SKILL.md`
  (criado pelo runtime em bootstrap, modo `0o700`). Legado
  `$POSITRONIC_HOME/skills/<name>/SKILL.md` continua sendo lido mas
  nunca escrito: `SkillManage.Service.list` faz merge com a raiz
  canônica ganhando em colisão.
- **Local Skills** — `<projectPath>/.positronic/skills/<name>/SKILL.md`.

## Asymmetric protection

`assertGlobalMutationAcknowledged(scope, acknowledgement)` (em
`src/protect.ts`) é o último portão de qualquer mutação Global. Retorna
`Effect.fail(new WorkshopError({ reason: "forbidden-global-action" }))`
quando `scope === "global" && acknowledgement !== true`.

| Ponto de entrada | Forma de acknowledgement |
|------------------|--------------------------|
| Slash (`/skill-edit`, `/skill-delete`) | O agente cria uma proposta; a confirmação é pedida na aprovação, nunca na criação. |
| CLI `positronic skill-workshop approve` | `--i-understand-this-is-global` |
| CLI `positronic skill {create,edit,delete}` | `--i-understand-this-is-global` |
| TUI (aba `Global`, `e` ou `d`) | Frase exata em `ConfirmGlobal`: `create global skill <name>`, `update global skill <name>` ou `delete global skill <name>` (case-sensitive). |
| HTTP `POST /experimental/positronic/workshop/:agentID/:proposalID/approve` | Campo `acknowledgeGlobal: true` no payload. |
| HTTP `POST /experimental/positronic/skill/{edit,delete}` | Campo `acknowledgeGlobal: true` no payload. |

Mapeamento de erro:

- HTTP — `403 Forbidden` (handler `asSkillWriteError`).
- CLI — `exitCode: 4` com mensagem `Refusing global approval: pass
  --i-understand-this-is-global` (`withCliError` em
  `positronic-workshop.ts` e `positronic-skill.ts`).
- TUI — banner vermelho em `ConfirmGlobal` quando a frase não bate.

A flag nunca é exigida em escopo `local`: o guard tem curto-circuito
para `scope === "local"`.

## Como adicionar uma nova capability

1. Declare a assinatura na interface `Interface` do service apropriado
   (`SkillWorkshop.Service` ou `SkillManage.Service`) em `src/service.ts`
   ou `src/manage.ts`.
2. Adicione TSDoc com tags obrigatórias:
   `@capability experimental.positronic.skill.<name>`,
   `@invoker …`, `@input …`, `@output …`, `@example …`, `@adr 0018`
   (ou 0013). Sem uma dessas tags, o gerador falha.
3. Implemente a função usando `WorkshopStore` (staging) ou
   `scanGlobalSkills` / `scanLocalSkills` (manage).
4. Adicione testes em `test/store.test.ts` ou `test/protect.test.ts`.
5. Re-exporte do `src/index.ts` se for um novo schema ou helper.
6. Atualize a tabela `Capabilities` acima.
7. Regenere a doc: `bun run docs:capabilities:skills`.
8. Se a capability for HTTP: adicione o endpoint em
   `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
   e o handler em
   `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`,
   mapeando `forbidden-global-action` para `HttpApiError.Forbidden`
   (helper `asSkillWriteError`).
9. Se a capability for slash: adicione um template `.txt` em
   `packages/opencode/src/command/template/positronic/` e registre em
   `packages/opencode/src/command/index.ts`.
10. Se a capability for CLI: adicione um subcomando em
    `packages/opencode/src/cli/cmd/positronic-skill.ts`.

## Operator surface

Slash commands (canônicos da F4):

```text
/skill-list   <global|local>             listar skills instaladas
/skill-show   <global|local> <name>      mostrar SKILL.md de uma skill
/skill-create <global|local> <name>      carregar meta-skill skill-creator
/skill-edit   <global|local> <name>      editar Local direto, stage update Global
/skill-delete <global|local> <name>      deletar Local direto, stage delete Global
/skill-workshop                          abre TUI de três abas (canônico)
/skill-workshop:request                  alias deprecado de /skill-create
```

CLI paralelo:

```text
positronic skill list    --scope <global|local> [--project-path <path>] [--format table|json]
positronic skill show    <name> --scope <global|local> [--project-path <path>]
positronic skill create  <name> --scope <global|local> [--project-path <path>] --file <SKILL.md>
                                                 [--i-understand-this-is-global]
positronic skill edit    <name> --scope <global|local> [--project-path <path>] --file <SKILL.md>
                                                 [--expected-mtime <ms>] [--i-understand-this-is-global]
positronic skill delete  <name> --scope <global|local> [--project-path <path>]
                                                 [--i-understand-this-is-global]

positronic skill-workshop list    [--agent <id>] [--status <status>] [--format table|json]
positronic skill-workshop inspect <agent> <proposal>
positronic skill-workshop approve <agent> <proposal> [--note <text>] [--i-understand-this-is-global]
positronic skill-workshop reject  <agent> <proposal> --reason <text>
```

TUI (`/skill-workshop` ou `Ctrl+Shift+K`): três abas (`Staging` /
`Global` / `Local`) com overlays `ConfirmGlobal` e `ConfirmReject`. Veja
a documentação operacional na seção "Gestão de Skills (F4)" do
[`TEST-GUIDE.md`](../../../TEST-GUIDE.md).

## Testes

`bun test` em `packages/positronic-skill-workshop/` cobre:

- **Lifecycle v2** (`store.test.ts`) — propose/list/approve/reject com
  v1, v2, criação, atualização, deleção, conflitos de mtime, drafts.
- **Proteção** (`protect.test.ts`) — `assertGlobalMutationAcknowledged`
  em todas as combinações de `scope`/`acknowledgement`; propostas
  Global sem/com `acknowledgeGlobal`; decoder v1→v2.

Resultados típicos: 23 testes passam, 0 falhas.
