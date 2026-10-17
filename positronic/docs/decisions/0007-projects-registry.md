# ADR 0007 — Projects registry (`@positronic/projects`)

- **Status:** Accepted (F1)
- **Date:** 2026-09-18
- **Phase:** F1.1
- **Deciders:** operador + agente
- **Companions:** positronic-dev [ADR 0007](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0007-project-identity.md) (referência), [ADR 0008](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0008-storage-partition.md), [ADR 0010](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0010-journal-location.md); ADR 0005 (próprio, projeto + storage partition)

## Context

O OS agent precisa manter uma noção de "projeto ativo" e permitir que o
operador navegue, abra, feche e crie projetos. ADR 0005 já fixou o layout do
project capsule em `$POSITRONIC_PROJECTS/Projects/<name>/.positronic/` e a
identidade do projeto = canonical path.

Falta o **service** que materializa essas decisões num runtime Effect-friendly
no fork do OpenCode, exposto como:

- `Projects.Service` (Effect Context tag) para uso programático
- CLI subcommand `opencode projects list|info|open|close|create`
- Slash commands `/projects`, `/project <name>`, `/project-close`,
  `/project-create`
- (futuro F1.x) rotas HTTP em `/experimental/positronic/projects/*`
- (futuro F1.x) rota TUI `/projects` (ProjectBrowser)

## Decision

### 1. Pacote novo `@positronic/projects`

Vive em `source/opencode/packages/positronic-projects/` como package privado
do monorepo. Convenção: nome `@positronic/<feature>` para todos os pacotes
positronic.

```text
packages/positronic-projects/
├── package.json                # @positronic/projects, workspace:*
├── tsconfig.json               # extends @tsconfig/bun
├── bunfig.toml
├── README.md
├── src/
│   ├── paths.ts                # resolvePositronicPaths, projectKeyForPath, isDirectChild
│   ├── capsule.ts              # read/create capsule (project.json + PROJECT.md + policy.json)
│   ├── registry.ts             # scan + list + info + open + close + create
│   ├── service.ts              # Service tag + Layer + node (LayerNode)
│   └── index.ts                # namespace exports
└── test/
    ├── paths.test.ts
    ├── capsule.test.ts
    └── registry.test.ts
```

### 2. API do service

```ts
// src/registry.ts
export const ProjectSummary = Schema.Struct({
  name: Schema.String,
  displayName: Schema.String,
  projectKey: Schema.String,            // base64url(sha256(canonical path))
  projectRoot: Schema.String,
  createdAt: Schema.Number,
  description: Schema.optional(Schema.String),
  trust: Schema.Literals(["full", "minimal", "default"]),
  open: Schema.Boolean,
})

export interface Interface {
  readonly list: () => Effect<readonly ProjectListItem[], RegistryErrorOrFs, Requirements>
  readonly info: (projectKeyOrName: string) => Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  readonly create: (input: CreateInput) => Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  readonly open: (projectKeyOrName: string) => Effect<ProjectSummary, RegistryErrorOrFs, Requirements>
  readonly close: (projectKeyOrName: string) => Effect<boolean, RegistryErrorOrFs, Requirements>
  readonly isOpen: (projectKeyOrName: string) => Effect<boolean, RegistryErrorOrFs, Requirements>
  readonly opened: () => Effect<readonly ProjectSummary[]>
  readonly resolveKey: (projectKeyOrName: string) => Effect<string, RegistryErrorOrFs, Requirements>
}
```

`resolveKey` aceita (em ordem):
- `global` — rejeitado
- path absoluto começando com `/` — validado contra `Projects/`
- base64url sha256 (43 chars) — procurado no scan
- nome simples — resolvido via scan + name lookup

### 3. Capsule schema (v1)

```jsonc
// <projectRoot>/.positronic/project.json
{
  "schemaVersion": 1,
  "displayName": "alternative-positronic",
  "createdAt": 1700000000000,
  "description": "optional"
}

// <projectRoot>/.positronic/policy.json
{ "trust": "full" }

// <projectRoot>/.positronic/PROJECT.md
"# <displayName>\n\nProject instructions for alternative-positronic.\n..."
```

`CAPSULE_SCHEMA_VERSION = 1`. Escritas atômicas (`.tmp` + rename, mode 0o600).

### 4. Path resolution

Reusa ADR 0005 §5 + positronic-dev `paths.ts` (algoritmo):

```
$POSITRONIC_HOME     = $POSITRONIC_HOME ?? $HOME/.positronic
$POSITRONIC_PROJECTS = $POSITRONIC_PROJECTS ?? $HOME
$projectsRoot        = $POSITRONIC_PROJECTS/Projects
projectKey           = base64url(sha256(canonical project path))   // "global" para / ou vazio
```

**Atualizacao de 2026-09-20:** dev e prod usam `$HOME/Projects/<name>` por
padrao, inclusive sem lancador. O fallback antigo `$HOME/Projects` para o
diretorio pai causava `Projects/Projects` e foi substituido por `$HOME`.
Overrides explicitos mantem a semantica de diretorio pai. O instalador F3
deve usar o HOME do usuario alvo, sem acrescentar outro `Projects` nem
redirecionar projetos para o diretorio de instalacao ou estado XDG.

Nao ha migracao automatica: quem usa o registry antigo pode manter
`POSITRONIC_PROJECTS=$HOME/Projects`. Mover projetos altera suas projectKeys;
capsulas existentes e journals nao sao movidos por esta correcao.
`create` continua recusando diretorios existentes, sem sobrescrever repositorios.
Plano: [diretorio padrao](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md).

Rejeita paths relativos, escapes `..`, diretórios que existem mas não são
diretórios e links simbólicos usados como raiz de projeto. A validação compara
`realpath` contra o `projectsRoot` para impedir escrita fora de `Projects/`.

### 5. Storage

- Reusa `FSUtil.Service` (`@opencode-ai/core/fs-util`) — não cria camada de FS nova
- Reusa `Database` upstream para SQLite (futuro, quando journals/memoria
  entrarem em cena) — ADR 0005 §6 já fixou isso
- Per-project `state.sqlite` ainda não é criado em F1.1 — virá com F1.2 (Journal)
- Global `projects.json` registry index é mantido in-memory pelo registry; um
  arquivo materializado fica para F1.x (opcional, cache)

### 6. Active project tracking

**Atualização 2026-10-17:** desde F1.x, o active set é **persistido** em
`$POSITRONIC_HOME/state.json` (schema v1, mode 0o600, escrita atômica via
`.tmp + rename` em `packages/positronic-projects/src/state.ts`). O registry
mantém o `Map<projectRoot, ProjectSummary>` em memória como cache, mas:

- `open()`/`close()` chamam `persistActiveProject` (`registry.ts`) que
  escreve `{ schemaVersion: 1, activeProjectPath: string | undefined }`
  em `state.json`.
- `RegistryImpl.restore()` (`registry.ts` linhas 684-724) rehidrata o
  `Map` a partir de `state.json` no boot: valida que o path ainda é
  filho direto de `$POSITRONIC_PROJECTS/Projects/`, que o diretório
  existe e que a capsule é válida; caso contrário, limpa o estado
  persistido e retorna lista vazia (fail-safe).
- `restore()` é invocado em
  `packages/positronic-global-agent/src/service.ts` `context()`
  (linha 104), então o active set sobrevive a restart do `opencode serve`.

Convenção de precedência (documentada; hoje só a primeira está
implementada):

1. **active state persistido** (`state.json.activeProjectPath`) — restaurado
   no boot via `restore()`.
2. **`OPENCODE_PROJECT` env var** — continua sendo respeitado pelo upstream
   `Project.Service`. **Integração ainda pendente** entre as duas trilhas
   (ver §"Consequences" abaixo e o item 3 do plano
   `POSITRONIC_CAPABILITY_PROJECTS_PLAN.md`).
3. **Nada** — active set vazio.

O agent central (`@positronic/global-agent` em F1.6) é o caller de
`restore()` e o ponto natural para a reconciliação com upstream
(plan trackeado em `POSITRONIC_CAPABILITY_PROJECTS_PLAN.md` item 3).

### 7. Wiring

```ts
// packages/opencode/src/effect/app-runtime.ts
import { Projects } from "@positronic/projects"
// ...
LayerNode.group([
  // ...
  Projects.node,
])
```

CLI subcommand:

```ts
// packages/opencode/src/cli/cmd/positronic-projects.ts
yargs.command(PositronicProjectsCommand)  // list | info | open | close | create
```

Slash commands (templates em `command/template/positronic/`):
- `/projects` — listar
- `/project <name>` — info + open
- `/project-close <name>` — close
- `/project-create <name>` — create

### 8. Capabilities registradas

Namespace `experimental.positronic.project.*` (ADR 0006 convention):

| Capability | Quem invoca | Descrição |
|---|---|---|
| `project.list` | operator (slash) + agent (auto-inject) | Enumerate registry |
| `project.info` | operator + agent | Read capsule |
| `project.open` | operator only (F1.1) | Mark active |
| `project.close` | operator only (F1.1) | Unmark active |
| `project.create` | operator only | Init capsule |
| `project.coordinate` | (futuro F1.6) | Fan-out |

F1.1 não implementa autorização separada — toda chamada vem do
`PositronicProjectsService` que vive no AppRuntime permissivo. A integração com
`Permission.Service` para gating fino fica para F1.5 (policy-hierarchy).

### 9. Testes

31 testes em `test/`:

- `paths.test.ts` (12 casos) — resolução de paths, projectKey, isDirectChild
- `capsule.test.ts` (5 casos) — round-trip, atomic writes, missing config
- `registry.test.ts` (12 casos) — list, create, info (name/key/path),
  open/close, corrupt capsule handling, rejects
- **2026-09-22 — suíte ampliada** para os épicos 6–8 do plano
  `POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`:
  - `tree.test.ts` (9 casos) — walker BFS, `GitignoreMatcher`
    (`*`/`**`/`?`/`[..]`/`!`/anchored/), hard excludes, truncamento,
    `sensitivePaths` flag, 1 MiB cap
  - `capsule.test.ts` ganha 13 casos cobrindo `DEFAULT_SENSITIVE_PATHS`,
    `validateSensitivePath` (empty/nul/absolute/traversal),
    `validateSensitivePaths` (first failing pattern)
  - `positronic-projects`: 106/106 verde (`bun test --timeout 30000` em
    `packages/positronic-projects/`)

## Consequences

**Positivas**
- API coerente com upstream (`Service` + `node` + `LayerNode`)
- Zero duplicação de FS layer — reusa `@opencode-ai/core/fs-util`
- Slash commands alinhados com a convenção `/projects`, `/project`
- Testes cobrem happy path + corruption + boundary errors
- Path resolution rejeita configurações inválidas cedo (no startup)
- **2026-09-22 — TUI v1 entregue**:
  `packages/tui/src/feature-plugins/positronic/projects/` substitui a
  antiga `ProjectsView` em `routes.tsx` por um split-pane persistente
  (lista + tabs + tree + footer contextual) construído sobre
  `@opentui/solid`. Entry point atual: slash `/projects-navigator`
  (canônico, registrado pelo `slashName: "projects-navigator"` do
  TUI plugin — **única** entrada com esse nome) + keybind
  `positronic.projects-navigator.open` + palette command "Open
  Projects Navigator". Em 2026-09-23 o registro duplicado em
  `command/index.ts` (`commands[Positronic.PROJECTS_NAVIGATOR]` e
  template `projects-navigator.txt`, com descrição "list projects
  (alias for /projects-list)") foi removido, eliminando as duas
  entradas idênticas no autocomplete do prompt. Endpoint surface HTTP
  `experimental.positronic.project.{tree,file}` consumida pela TUI via
  `api.request(...)`. Trust gate (`actionFor(trust, sensitive)` em
  `projects/trust.ts`) é UX; validação de path/tamanho/conflict fica
  no servidor. Detalhes no plano
  `POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md` (stable desde
  2026-09-22) e no `projects/README.md` no módulo da TUI.

**Negativas**
- ~~Active project é process-local — não sobrevive a restart do `opencode serve`~~
  (resolvido em 2026-10-17: persistência em `$POSITRONIC_HOME/state.json`
  via `RegistryImpl.restore()` no boot do Global Agent; ver §6)
- Sem reconciliação com o upstream `Project.Service` ainda — pode haver
  divergência entre "upstream project" e "positronic project" (trackeado
  no item R1 do
  [PROJECTS_RESIDUAL_PLAN](../plans/POSITRONIC_CAPABILITY_PROJECTS_RESIDUAL_PLAN.md);
  plano original
  [PROJECTS_PLAN](../plans/closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md)
  arquivado em 2026-10-17)
- ~~Sem TUI route ainda (F1.x)~~ — entregue em v1, ver Épicos 3–10 do
  plano `POSITRONIC_CAPABILITY_PROJECTS_TUI_PLAN.md`.
- ~~Sem HTTP routes ainda (F1.x)~~ — entregues em v1:
  `GET /experimental/positronic/projects/:keyOrName/tree`,
  `GET /experimental/positronic/projects/:keyOrName/file`,
  `POST /experimental/positronic/projects/:keyOrName/file` (a v1 troca
  `PUT` por `POST` porque o `HttpApiBuilder` exposto no fork não
  inclui `HttpApiEndpoint.put`; a semântica 409 de conflito de mtime
  está preservada).

**Riscos operacionais**
- Scan em `$POSITRONIC_PROJECTS` com muitos projetos pode ficar lento —
  mitigação: cache em memória + lazy scan (atual)
- File watcher não é usado em F1.1 — projects novos precisam de `list()`
  explícito ou restart — aceitável para F1.1 (operador é quem cria)

## Alternatives Considered

- **Singleton em vez de Context Service** — rejeitado: quebra testabilidade
  e o contrato upstream
- **Reuso direto de `Project.Service` upstream** — rejeitado: conflita com
  a decisão de identidade = path (ADR 0005); upstream usa SHA-1 do worktree,
  nós usamos SHA-256 do canonical path
- **Persistir `opened` em SQLite global desde já** — rejeitado para F1.1
  (adiar para F1.x quando journal/goal também precisarem de SQLite)
- **Usar chokidar para watch do Projects dir** — rejeitado para F1.1
  (complexidade sem ganho imediato; scan sob demanda é suficiente)

## References

- ADR 0005 (próprio) — project organization, layout, journal location
- ADR 0006 (próprio) — permissive default mode
- positronic-dev [ADR 0007](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0007-project-identity.md) — identity = path
- positronic-dev [ADR 0008](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0008-storage-partition.md) — storage partition
- positronic-dev [ADR 0010](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0010-journal-location.md) — journal location
- positronic-dev [`registry.ts`](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/packages/core/src/project/registry.ts) — referência de design (reimplementado, não importado)
- positronic-dev [`paths.ts`](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/packages/core/src/paths.ts) — algoritmo de resolução
- OpenCode upstream `packages/opencode/src/project/project.ts` — efeito service pattern
- OpenCode upstream `packages/core/src/fs-util.ts` — `FSUtil.Service` reusado
- OpenCode upstream `packages/opencode/src/effect/layer-node.ts` — `LayerNode.make` pattern
