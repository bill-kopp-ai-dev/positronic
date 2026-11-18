# ADR 0007 — Projects registry (`@positronic/projects`)

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) define o agente nativo como alvo. Referências ao agente OCI descrevem a implantação anterior. Os contratos de registro, grants e identidade continuam aplicáveis.

## Grants de capabilities por cadastro — 2026-11-06

Um projeto válido no registry compartilhado pelo `/projects-navigator` é
elegível automaticamente aos grants host suportados para seu repositório.
Abrir ou fechar o projeto é estado de navegação e não concede nem revoga o
grant. Remover ou invalidar a cápsula impede novas operações; recibos e
histórico existentes permanecem auditáveis. A elegibilidade não configura
remotes, autenticação, branches, checks ou receitas de build: esses são
parâmetros do perfil host e continuam sujeitos à policy efetiva da sessão.
Associação a servidor MCP exige prova própria e não deriva da coincidência de
nomes. Implementação e qualificação: [plano de grants](../plans/closed/POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md).

## Configuração operacional no ciclo de vida — 2026-11-07

Criação e clone mantêm suas fases determinísticas e bootstrap adaptativo. Após
o cadastro, os fluxos consultam `runtime_capabilities` para apresentar grants
e permissões efetivas do projeto; um resultado indisponível ou negado significa
estado desconhecido, não ausência de grant. Git remoto/owner e Dockerfile são
observações do repositório, enquanto autenticação, limites host e associação a
servidores MCP permanecem sob autoridade host. A cápsula e seu trust não podem
alterar essas policies. Diagnóstico não executa push, build, scan, promoção ou
remoção. Bootstrap interrompido retoma na cápsula existente sem repetir
criação, clone ou efeitos concluídos.

O Projects Navigator é a superfície aprovada para consultar e manter a
configuração durante a vida do projeto, incluindo diagnóstico direcionado e
retomada, sem exigir nova aprovação de grant por projeto. Exceções de perfil
podem mudar somente por canal local confiável que valide owner e revisão; não
há escrita genérica de policy host por cápsula ou rota de arquivos. Projetos
existentes não exigem rebootstrap nem mudança de identidade. A implementação e
qualificação progressivas estão registradas no [plano de grants](../plans/closed/POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md).

- **Status:** Accepted (F1)
- **Date:** 2026-09-18
- **Phase:** F1.1
- **Deciders:** operador + agente
- **Companions:** positronic-dev [ADR 0007](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0007-project-identity.md) (referência), [ADR 0008](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0008-storage-partition.md), [ADR 0010](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0010-journal-location.md); ADR 0005 (próprio, projeto + storage partition)

## Adapter de metadados descritivos — 2026-11-07

`projects read-metadata` retorna conteúdo e mtime; `projects update-metadata`
aceita patch estrito de `displayName`, `description` e `operations` com
`expectedMtime`. `description: null` e `operations: null` removem somente o
campo indicado. O adapter preserva os demais campos. A rota dedicada de
metadados aplica o mesmo contrato CAS no Navigator (aba `project.json`, tecla
4), e a rota genérica valida `project.json` contra alterações de identidade,
versão, timestamp e campos autorais. O schema v1 da cápsula aceita o campo
opcional `operations`; a API HTTP foi ampliada para atualização validada e
diagnóstico de capacidades. Escritas CAS são serializadas entre instâncias do
registry no mesmo processo; editores externos e outros processos não
participam do semáforo.

### Contrato técnico de capacidades — P0, 2026-11-07

`project.json` schema v1 pode receber opcionalmente `operations` schema v1,
restrito a Dockerfile/contexto relativos, plataforma suportada e uma indicação
de servidor managed. Criação, clone e o adapter de metadados validam paths,
containment e symlinks. A indicação não prova ownership. O executor verifica
associação antes de qualquer uso. Remote Git, identidade, checks,
build args, limites, rede, mounts, secrets e comandos continuam fora da cápsula;
ausência de metadados usa defaults da policy host. Campos/versões desconhecidos
falham fechados, sem invalidar cápsulas v1 existentes.

Clone autenticado resolve o perfil host pelo owner da URL antes de acessar o
remote; se o placement não oferece esse adapter ou não há perfil compatível,
recusa antes da rede com ação local acionável. Não herda implicitamente a
identidade Git do ambiente do executor.

O diagnóstico é calculado, versionado e por operação; indisponibilidade do
executor resulta em estado desconhecido, não em grant ausente. Adapters de
configuração usam CAS pelo hash do conteúdo, lock entre processos e substituição
atômica. O adapter atual baseado em mtime segue compatível durante migração,
mas não é qualificação multiprocesso. Exceção de perfil só pode ser ajustada
por comando administrativo local no host com identidade/revisão conferidas e
CAS da policy privada. Navigator apenas encaminha para esse canal enquanto não
houver transporte local confiável; HTTP, bearer e cápsula não podem alterar
policy host.

## Slash commands autoritativos — 2026-11-13

O contrato definido para `/projects-list` e `/project-open` não usa prompts que
dependam de o modelo descobrir uma tool. A implementação adapta os dois
comandos de forma determinística para a mesma instância de `Projects.Service`
que possui o registry: `restore() → list()` para a lista, e `restore() →
info() → open(projectKey)` para abertura. A resolução de `info()` fixa o
identificador estável da mutação; desaparecimento ou mudança entre as duas
chamadas falha em vez de confirmar abertura antecipadamente.

O adaptador roda antes do template/provider. Ele recebe e apresenta somente o
resultado estruturado do registry: cada item ilegível mantém `projectRoot` e
`issue`; summaries mantêm seus campos reais. Contexto global injetado nunca é
fallback de listagem. `/projects-list` aceita apenas vazio/whitespace;
`/project-open` exige um identificador não vazio. Essas validações precedem
qualquer consulta.

Abrir altera a seleção persistida do operador. Por isso requer
`ServerAuth.LocalOperator`, contexto atribuído exclusivamente pelo transporte
em processo `Server.fetchLocal()` e nunca por payload, header ou texto do
modelo. O attach HTTP autenticado não recebe esse contexto e falha fechado sem
chamar o registry mutante. Não expor `open` como tool nem aceitar
`session.command` genérico como prova de intenção do operador. Esta fronteira
evita delegação acidental no fluxo normal de modelo/tools; não é uma promessa
de contenção contra o agente OCI que a ADR 0055 autoriza como administrador do
host. A P2 da issue 0035 implementa este contrato; os templates não são a
superfície autoritativa.

O resultado de abertura declara a seleção persistida e não promete alterar a
seleção efetiva do turno: ela continua sob a precedência capsule → env → estado
desta ADR. Journal é uma operação de leitura posterior, autorizada
separadamente; sua falha não altera o sucesso ou falha de `open`. Um cliente
remoto que precise abrir projeto requer um canal de operador confiável próprio;
não se reutiliza o token privado do gestor MCP como identidade de interface.

### Seleção por sessão no attach local — 2026-11-14

A capacidade de placement específica planejada na [ADR 0038](./0038-http-sdk.md)
permitirá à TUI local mudar o vínculo de uma sessão sem chamar `open` global.
Ela não concede `LocalOperator`, não autoriza o adaptador global descrito
acima e não reutiliza o token MCP. O transporte, suas dependências de isolamento
e seu estado de implementação constam no [plano P7.1](../plans/closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md#p71--inventário-e-decisão-de-transporte--2026-11-14).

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

**Revisão normativa R1 — ratificada pelo operador em 2026-10-17.**
Esta revisão **supersede** a ordem anterior
`state.json > OPENCODE_PROJECT > nada` para a seleção efetiva de contexto.
A investigação confirmou que `OPENCODE_PROJECT` não possuía leitor de
runtime upstream; seu suporte passa a ser implementado no registry
Positronic, sem pressupor comportamento prévio de `Project.Service`.

Há duas seleções distintas:

- **Do operador:** no máximo um projeto no `Map` global ao processo,
  persistido por `open()`/`close()` em `$POSITRONIC_HOME/state.json`
  (schema v1, mode 0600, escrita atômica). `restore()` fora de um contexto
  de sessão reidrata esse Map; descarta e limpa paths persistidos inválidos,
  ausentes, symlinks de raiz ou capsules inválidas. CLI/HTTP de Projects
  chamam `restore()` antes de apresentar essa seleção.
- **Efetiva do contexto:** snapshot local à execução Effect, aplicado por
  `RegistryImpl.withSession(placement, effect)`. Não substitui o Map global
  nem escreve a seleção de sessão/env em `state.json`.

A seleção efetiva usa esta precedência:

1. Capsule registrada correspondente ao diretório da sessão upstream.
2. `OPENCODE_PROJECT` válido: nome, projectKey ou caminho absoluto,
   validado por `resolveKey()` e leitura da capsule.
3. Seleção válida em `state.json.activeProjectPath` (caminho absoluto).
4. Nenhum projeto ativo.

Sessão cujo diretório é `POSITRONIC_HOME` (inclusive alias para seu caminho
real), ou contexto explicitamente `{ scope: "global" }`, seleciona nenhum
projeto e não usa os fallbacks de env/estado. Uma sessão sem capsule usa os
fallbacks acima. ID upstream `global` sozinho não caracteriza sessão global:
também ocorre em diretórios sem Git e repositórios sem commits.

**Mapeamento ratificado:**

- Capsule raiz e seus subdiretórios mapeiam ao filho direto validado de
  `Projects/`. A verificação do caminho real impede que subdiretórios
  escapando por symlink sejam atribuídos à capsule; symlink usado como
  raiz do registry continua recusado.
- Worktree externo só mapeia quando a resolução upstream fornece o mesmo
  diretório Git compartilhado da capsule registrada. Reusa-se
  `ProjectV2.Service.resolve()` (`packages/core/src/project.ts`), usado por
  `Location` V2 e pelo bridge `Project.Service.fromDirectory()`. Seu
  `vcs.store` contém o `commonDirectory` descoberto pelo serviço Git.
  No layout suportado, `<capsule>/.git` identifica a capsule candidata,
  que ainda passa pela validação normal do registry. Layouts Git sem
  vínculo inequívoco não recebem mapeamento de sessão e usam os fallbacks.
- ProjectID, remote URL e branch não são prova suficiente: clones
  independentes podem compartilhar o mesmo ID upstream.
- Worktrees externos e capsules aninhadas não viram projetos registrados
  implicitamente. Uma capsule aninhada continua pertencendo ao filho
  direto registrado que a contém. Env inválido gera aviso sem valor bruto
  e permite tentar o estado persistido.

**Isolamento:** `withSession()` usa uma `Context.Reference` Effect com
seleções indexadas pela instância do registry. Durante sua execução,
`opened()`/`restore()` e os indicadores `open` de `info()`/`isOpen()`/`list()`
refletem o snapshot da sessão. Duas sessões simultâneas e uma restauração
ou troca explícita de projeto pelo operador não substituem o snapshot
umas das outras. Chamadas aninhadas sem novo placement preservam o snapshot;
um escopo global explícito pode substituí-lo localmente. Ao terminar a
execução, a seleção do caller permanece intacta.

Leituras de contexto não limpam nem reescrevem estado inválido: tratam-no
como ausência de seleção. A limpeza persistida continua pertencendo ao
`restore()` do operador. `open()`/`close()` explícitos atualizam a seleção
do operador, sem alterar snapshots de turnos já em execução; o próximo
turno resolve novamente a precedência.

**Revisão normativa R2 — seleção explícita por sessão (2026-11-14).** Para
uma sessão que possua vínculo durável de placement, esse vínculo é a única
seleção efetiva. Ele contém `project` (key e raiz canônica) ou `global`, a
`Location` confirmada, `projectID`, subpath e uma revisão monotônica. A
seleção é escrita somente pela transição autenticada da sessão; não é derivada
de texto do modelo, headers, metadata copiada ou do Map do operador. Uma
sessão legada sem vínculo continua sob R1 até sua primeira transição
confirmada.

O vínculo `global` é explícito: fechar um projeto na sessão fixa o contexto
global e não permite que `OPENCODE_PROJECT`, `state.json` ou a seleção do
operador reabram o projeto. Se a capsule, raiz canônica ou identidade Git de
um vínculo de projeto deixar de validar, a sessão fica **indisponível** com o
vínculo preservado; ela não troca silenciosamente para outro projeto nem para
o fallback global. O operador pode continuar a abrir/fechar seu Map global
para CLI, compatibilidade e destino da Home, mas isso não modifica sessões já
vinculadas.

As regras de confinamento permanecem as de R1: raiz registrada sem symlink,
filho direto de `Projects/`, validação por caminho real e worktree somente
quando `ProjectV2.resolve()` prova o mesmo `commonDirectory` da capsule.
`projectID`, branch, remote, nome e metadata isolados não são prova de
identidade. A transição revalida essas condições imediatamente antes do
commit; falha de registry/capsule não apaga dados duráveis nem amplia grants.

O estado do operador e o destino da Home são superfícies próprias. A Home
pode apresentar o destino para a próxima criação, mas não representa uma
sessão até que a criação a persista com sua localização e vínculo. A consulta
de uma sessão apresenta exclusivamente seu placement efetivo, sua origem,
revisão, localização e disponibilidade.

**Integração:**

- V2: `packages/opencode/src/system-context/positronic.ts`, callback
  `registerTurn().load(input)`, chamado por `SessionRunnerLLM` com
  `session.location.directory` a cada turno.
- Legado: `packages/opencode/src/session/system.ts`, métodos
  `environment()` e `globalAgent()`, usando `InstanceState.context`.
- Ambos usam `positronic/project-context.ts` para resolver placement pelo
  upstream e aplicar a política de `@positronic/projects`. Core, identidade
  de projeto upstream e execução do modelo não dependem da política nova.
- `GlobalAgent.context()` consome a seleção efetiva para escolher capsule,
  indicadores `active` e target do provider de Journal. Sem placement,
  aplica env/estado; dentro de uma seleção existente, preserva-a. Seleção
  de contexto não concede permissões nem substitui a autorização do Journal.

**Verificação:** `positronic-projects/test/selection.test.ts` cobre
precedência, fallbacks, confinamento, snapshots concorrentes e persistência;
`opencode/test/system-context/positronic-project.test.ts` cria sessões V2
reais, resolve worktree/clone com Git real e verifica contexto V2/legado,
`opened()`, capsule e target enviado ao provider de Journal. A prova de
composição do Journal usa um provider sem autoridade; não equivale a
conceder leitura de notas ao worktree. Ver resultados consolidados no
[relatório R1](../reports/POSITRONIC_PROJECT_RECONCILIATION_R1_2026-10-17.md).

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
- Reconciliação R1 entregue sob o contrato revisado do §6: seleção por
  sessão e vínculo Git sem alterar a identidade path-based das capsules.
  Layouts Git sem vínculo inequívoco usam env/estado como fallback.
  A seleção efetiva não concede autoridade sobre Journal ou outras capabilities.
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
# Atualização de implementação — seleção em conversa

O comando `/project-open` em uma conversa e as ações do Navigator originado
de sessão usam o placement da própria sessão sem abrir ou fechar o projeto no
estado global. Na Home, o comando consulta o projeto sem escrita global. A autoridade
assinada para o attach e os demais ajustes de interface permanecem pendentes no
[plano de seleção por sessão](../plans/closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md).

**Revisão de 2026-11-17:** a exceção deliberada é Enter no Navigator. No
Chat, o placement confirmado precede a abertura global do mesmo projeto; na
Home, a abertura global confirmada precede o destino local. Cursor, filtro,
cancelar e os comandos slash do prompt continuam sem escrita global.
