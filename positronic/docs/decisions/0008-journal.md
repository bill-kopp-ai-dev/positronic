# ADR 0008 — Journal (`@positronic/journal`)

- **Status:** Accepted para o legado F1; parcialmente superseded pela [ADR 0023](./0023-journal-okf-foundation.md) na fundação privada OKF. Corte de produção depende de G2.
- **Date:** 2026-09-18
- **Phase:** F1.2
- **Deciders:** operador + agente
- **Companions:** positronic-dev [ADR 0010](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0010-journal-location.md), [ADR 0015](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0015-journal-index-ownership.md); ADR 0005 (próprio, layout do capsule), ADR 0007 (próprio, projects registry)

## Context

**Leitura histórica:** as seções F1 abaixo documentam o contrato legado.
A [ADR 0023](./0023-journal-okf-foundation.md) substitui, no opt-in privado,
formato monolítico, API de conteúdo, autoria arbitrária, lock por idade e
reconciliação que aceita edição externa. OKF usa notas individuais, conteúdo
agent-only através de `JournalAccess`, ACL/revisão aceita server-owned, lock
sem roubar owner vivo e divergência externa bloqueada. Os cinco métodos v1
foram removidos do código em J-6; HOMEs legados ficam na release anterior até G2. O composto HTTP
antigo é um adaptador de leitura autorizado e limitado, não um wrapper do
serviço v1. `/journal-add` solicita composição ao agente, conforme J-2; a
descrição F1 de append humano abaixo não é o contrato final.

A [ADR 0028](./0028-journal-operational-contract.md) consolida o contrato
operacional privado atual: fonte Journal no grafo, edição agêntica, outbox,
delegação revogável e retenção conservadora. Não libera produção ou purge.

F1.1 entregou `@positronic/projects` com o capsule de cada projeto
(`<projectRoot>/.positronic/{project.json,PROJECT.md,policy.json}`) e a
identidade = canonical path. Falta a peça central do OS agent: um
**journal per-project** que persista observações, decisões, e
acontecimentos entre sessões — legível por humanos com `cat`, e
indexado para queries rápidas pelo agente.

O plano F1.2 fixa:

- `Journal.Service` com `append/read/list`
- Markdown em `$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md`
- Index SQLite em `<projectRoot>/.positronic/state.sqlite`
- Capabilities `experimental.positronic.project.journal.{read,append}`
- Slash commands `/journal`, `/journal-add <texto>`

positronic-dev já resolveu o problema em ADR 0010 + ADR 0015. Esta ADR
reusa o desenho (format do markdown, fingerprint do index, journal
header em HTML comment, serialização por projeto) mas diverge em
**um detalhe de path** (registrado abaixo) e em **stack** (usamos
`@opencode-ai/core/fs-util` + `bun:sqlite` direto; positronic-dev usa
`MarkdownJournalStore` próprio com `fs/promises`).

## Decision

### 1. Pacote novo `@positronic/journal`

Vive em `source/opencode/packages/positronic-journal/` como package
privado do monorepo.

```text
packages/positronic-journal/
├── package.json                # @positronic/journal, workspace:*
├── tsconfig.json               # extends @tsconfig/bun
├── bunfig.toml
├── README.md
├── src/
│   ├── paths.ts                # journalPathForProject, journalIndexPathForProject
│   ├── schema.ts               # JournalHeader, JournalEntry, JournalFilter, AppendInput, JournalError
│   ├── markdown-store.ts       # MarkdownJournalStore (atomic writes, tails, fingerprint reconciliation)
│   ├── index-sqlite.ts         # rebuildIndex + indexFingerprint via bun:sqlite
│   ├── service.ts              # Journal.Service (Effect Context) + layer + node
│   └── index.ts                # namespace exports
└── test/
    ├── paths.test.ts
    ├── schema.test.ts
    ├── markdown-store.test.ts
    ├── index-sqlite.test.ts
    └── service.test.ts
```

### 2. Layout de storage

```text
$POSITRONIC_HOME/
└── journals/
    └── <projectKey>/             # base64url(sha256(canonical path)), 43 chars
        └── JOURNAL.md            # canonical, append-only daemon-managed markdown

<projectRoot>/.positronic/
├── project.json                  # existing (F1.1)
├── PROJECT.md                    # existing (F1.1)
├── policy.json                   # existing (F1.1)
└── state.sqlite                  # NEW in F1.2 — shared with journal index
                                  # (will later hold sessions + goals tables)
```

**Divergência vs positronic-dev ADR 0010:**

positronic-dev usa `$POSITRONIC_HOME/state/journals/<projectKey>/`
(anário intermediário `state/`). Usamos
`$POSITRONIC_HOME/journals/<projectKey>/` (sem `state/`). Justificativa:

- O plano F1 já fixou `$POSITRONIC_HOME/journals/` (não `state/journals/`)
- `$POSITRONIC_HOME/state.sqlite` global é gerenciado pelo OpenCode upstream
  via `@opencode-ai/core/database` — não queremos misturar com nosso diretório
- Manter `journals/` como filho direto de `$POSITRONIC_HOME` é mais curto
  para o operador ler (`ls ~/.positronic/journals/`)

O **index do journal** segue positronic-dev ADR 0015 ao pé da letra:
`state.sqlite` é por-projeto (`<projectRoot>/.positronic/state.sqlite`),
compartilhado com sessions/goals quando eles chegarem. Apenas tabelas de
journal são criadas em F1.2; as outras vêm com F1.3/F1.4.

### 3. Format do markdown

Compatível com positronic-dev (reutilizamos o mesmo encoding):

```markdown
# <displayName> Journal

<!-- positronic-journal: <base64url(JSON.stringify(header))> -->

<!-- positronic-entry: <base64url(JSON.stringify(entry))> -->
## 2026-09-18T10:00:00.000Z | operator

Body of entry

References: ref1, ref2

---

<!-- positronic-entry: <base64url(JSON.stringify(entry))> -->
## 2026-09-18T11:00:00.000Z | agent

Another entry
```

- `<!-- positronic-journal: ... -->` é a primeira linha depois do título
  e carrega `JournalHeader` (`schemaVersion`, `projectKey`, `journalPointer`,
  `projectPath`, `displayName`, `createdAt`, `lastEntryAt`).
- Entradas separadas por `\n---\n`. Cada entry começa com
  `<!-- positronic-entry: ... -->` e tem um `## <ISO timestamp> | <author>`
  antes do body.
- Encoding base64url (não base64) para sobreviver URIs e shells.

### 4. Schema `v1`

```ts
// src/schema.ts
export const JOURNAL_SCHEMA_VERSION = 1

export const JournalHeader = Schema.Struct({
  schemaVersion: Schema.Literal(JOURNAL_SCHEMA_VERSION),
  projectKey: Schema.String,
  journalPointer: Schema.String,
  projectPath: Schema.String,
  displayName: Schema.String,
  createdAt: Schema.Number,
  lastEntryAt: Schema.Number,
})

export const JournalEntry = Schema.Struct({
  timestamp: Schema.Number,
  author: Schema.String,
  body: Schema.String,
  references: Schema.optional(Schema.Array(Schema.String)),
})

export const JournalFilter = Schema.Struct({
  since: Schema.optional(Schema.Number),
  until: Schema.optional(Schema.Number),
  author: Schema.optional(Schema.String),
  topic: Schema.optional(Schema.String),  // substring match (case-insensitive) in body+references
})

export const AppendInput = Schema.Struct({
  author: Schema.String,                     // "operator" | "agent" | other
  body: Schema.String.check(Schema.isMinLength(1)),
  references: Schema.optional(Schema.Array(Schema.String)),
  timestamp: Schema.optional(Schema.Number), // default: Date.now()
})

export const JournalSummary = Schema.Struct({
  timestamp: Schema.Number,
  author: Schema.String,
  preview: Schema.String,                     // first 120 chars of body (newline→space)
})

export class JournalError extends Schema.TaggedErrorClass<JournalError>()("JournalError", {
  reason: Schema.Literals([
    "missing-header",         // header marker absent or unreadable
    "corrupt-header",         // header JSON invalid
    "wrong-project",          // header doesn't match project
    "corrupt-entry",          // an entry JSON is invalid
    "entry-too-large",        // entry > maxEntryBytes
    "journal-full",           // journal > maxJournalBytes
    "io",                     // disk failure
    "invalid-input",          // schema validation
  ]),
  path: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
}) {}
```

### 5. Limits

- `MAX_ENTRY_BYTES` = 8 KiB (default; entry serializado < 8 KiB)
- `MAX_JOURNAL_BYTES` = 16 MiB (default; markdown file < 16 MiB)
- Exceder `MAX_ENTRY_BYTES` → `JournalError reason: "entry-too-large"`
- Exceder `MAX_JOURNAL_BYTES` → `JournalError reason: "journal-full"`

Operator pode ajustar via opções do construtor da store. Rotation policy
fica para F2 (positronic-dev também não tem).

### 6. Atomic write + per-project serialization

`MarkdownJournalStore` mantém um semáforo por projeto no processo e também um
lockfile `.append.lock` criado exclusivamente ao lado do journal. O lockfile
serializa writers de instâncias e processos diferentes; locks com mais de 60
segundos são recuperados. Cada `append(projectKey)` lê, atualiza e publica o
arquivo enquanto possui ambos os locks.

```ts
await writeFile(lockPath, `${process.pid}\n`, { flag: "wx", mode: 0o600 })
return result
```

Isso serializa **todos os appends por projeto** (não-globais), inclusive entre
CLI e processo servidor. Writes atômicos via `.tmp` + `rename`, mode `0o600`.
Diretórios criados com mode `0o700`.

### 7. Fingerprint reconciliation

Cada write grava o fingerprint SHA-256 do markdown final em
`state.sqlite` (`journal_metadata.fingerprint`). No read:

- Calcula fingerprint do markdown on-disk
- Compara com o gravado
- Se diferente (edição manual do operador) OU se
  `<dir>/.index.pending` existe (write interrompido), rebuild do index

positronic-dev §"Writer rules": *"Manual edit by the Linux owner is
detected on read (size guard, parse fingerprint, mtime guard) and
reconciled. POSIX permissions are not a sandbox."* — mesma postura
nossa.

### 8. API do service

```ts
// src/service.ts
export interface Interface {
  readonly read: (
    projectKeyOrName: string,
    filter?: JournalFilter,
  ) => Effect.Effect<readonly JournalEntry[], JournalError, FSUtil.Service | Projects.Service>

  readonly append: (
    projectKeyOrName: string,
    input: AppendInput,
  ) => Effect.Effect<JournalHeader, JournalError, FSUtil.Service | Projects.Service>

  readonly header: (
    projectKeyOrName: string,
  ) => Effect.Effect<JournalHeader, JournalError, FSUtil.Service | Projects.Service>

  readonly markdown: (
    projectKeyOrName: string,
  ) => Effect.Effect<string, JournalError, FSUtil.Service | Projects.Service>

  readonly list: (
    projectKeyOrName: string,
  ) => Effect.Effect<readonly JournalSummary[], JournalError, FSUtil.Service | Projects.Service>
}

export class Service extends Context.Service<Service, Interface>()("@positronic/Journal") {}

export const layer: Layer.Layer<Service, never, FSUtil.Service | Projects.Service> = ...
export const node = makeGlobalNode({ service: Service, layer: layer, deps: [FSUtil.node, Projects.node] })
```

`append` aceita `author` arbitrário. Em F1.2 não há gating por policy —
toda chamada vem do registry permissivo (`trust: full`). Autorização
fina vem com F1.5 (policy-hierarchy).

### 9. Wiring

```ts
// packages/opencode/src/effect/app-runtime.ts
import { Journal } from "@positronic/journal"
// ...
LayerNode.group([
  // ...
  Projects.node,
  Journal.node,
])
```

CLI subcommand:

```ts
// packages/opencode/src/cli/cmd/positronic-journal.ts
yargs.command(PositronicJournalCommand)
  .command(PositronicJournalReadCommand)
  .command(PositronicJournalAppendCommand)
  .command(PositronicJournalHeaderCommand)
  .command(PositronicJournalMarkdownCommand)
```

Slash commands (templates em `command/template/positronic/`):

- `/journal <name?>` — ler o journal (mais recentes primeiro)
- `/journal-add <texto>` — append com `author: "operator"`

### 10. Capabilities registradas

Namespace `experimental.positronic.project.journal.*` (ADR 0006
convention + plano F1.2). Formas curtas usadas em slash e CLI:

| Capability | Quem invoca | Descrição |
|---|---|---|
| `project.journal.read` | operator (slash `/journal`); agent (auto-inject no system context) | Lê entries do journal com filtro opcional |
| `project.journal.append` | operator only (slash `/journal-add`) | Append entry com `author`, `body`, `references` |
| `project.journal.markdown` | operator (CLI); agent (debug) | Retorna markdown bruto |
| `project.journal.header` | operator (CLI); agent (debug) | Lê só o header |
| `project.journal.list` | operator (CLI); agent (debug) | Lista summaries `{timestamp, author, preview}` |
| `project.journal.coordinate` | (futuro F1.6) | Fan-out entre projetos |

F1.2 não implementa autorização separada (mesmo modelo do F1.1).
Integração com `Permission.Service` para gating fino vem em F1.5.

### 11. Testes

Targets: 25–30 testes em `test/`:

- `paths.test.ts` (5 casos) — `journalRootForHome`, `journalPathForProject`,
  `journalIndexPathForProject`, paths absolutos, encoding do projectKey
- `schema.test.ts` (4 casos) — round-trip header/entry via base64url,
  filter parsing, error variants
- `markdown-store.test.ts` (10 casos) — first append cria header + entry;
  segundo append mantém header; reconcile on missing file; reconcile on
  manual edit (fingerprint mismatch); serialize appends per project
  (sequential ordering); entry-too-large; journal-full; corrupt-header
  surfaces as `JournalError`; wrong-project (header de outro projeto);
  pending marker detection
- `index-sqlite.test.ts` (5 casos) — rebuildIndex for new state.sqlite;
  rebuild idempotente; rebuild sobre SQLite existente; fingerprint
  read/write round-trip; missing tables created via migrations
- `service.test.ts` (6 casos) — read/append/header/markdown/list com
  Projects.Service mock; resolve by name vs key vs path; project not
  found propaga RegistryError envelopado; reads/append delegate to
  MarkdownJournalStore

`bun test --timeout 30000` em `packages/positronic-journal/`.

## Consequences

**Positivas**

- API coerente com `@positronic/projects` (`Service` + `node` +
  `LayerNode`)
- Markdown legível por humanos com `cat`/`less`; backup trivial
  (`cp -r ~/.positronic/journals`)
- Index reconcilia em edições manuais (operator-friendly)
- Per-project `state.sqlite` é o mesmo arquivo que vai abrigar sessions
  + goals nas próximas fases — uma migração cobre tudo
- Atomic writes + serialization por projeto elimina corrupção mesmo
  com `opencode serve` rodando + CLI rodando em paralelo

**Negativas**

- Operator pode esquecer de rotacionar antes de bater 16 MiB; em F1.2
  o erro é hard fail (`journal-full`), rotation tooling só vem em F2
- Index usa `bun:sqlite` direto (não passa por `@opencode-ai/core/database`);
  não há WAL coordination com a DB global do upstream — mas é uma DB
  diferente (per-project), então não conflita
- Em projetos com journals enormes, `read()` retorna tudo (sem
  pagination) — aceitável para F1.2, fica para F2 (cursor-based)
- Pending marker (`.index.pending`) é criado por write; tem cleanup
  automático no read mas em crash duplo pode ficar órfão

**Riscos operacionais**

- **R-Alt-12** — `bun:sqlite` em runtime não-Effect torna impossível
  tracear via `Effect.fn`. Mitigação: as operações que tocam SQLite
  (`rebuildIndex`, `indexFingerprint`) são curtas e encapsuladas; o
  trace vem da store wrapper.
- **R-Alt-13** — F1.2 não cria índice de全文 search (FTS5). Apenas
  substring no body. Mitigação: filtro `topic` é case-insensitive
  substring em body+references; suficiente para "/journal abc" básico.
  FTS5 vem em F2.
- **R-Alt-14** — Operator-driven manual edit pode introduzir entries
  com `author` arbitrário. Mitigação: o agente detecta mudanças no
  fingerprint e reconstrói o índice; o body só é confiável se a entry
  parsear.

## Alternatives Considered

- **SQLite puro, sem markdown** — rejeitado: perde legibilidade
  humana e quebra F1.x plans que dependem de `cat JOURNAL.md`
- **Markdown puro, sem índice SQLite** — rejeitado: queries ficam
  lentas com journals grandes; reconciliation é trivial sem índice
- **Co-locar index com markdown** (positronic-dev ADR 0010 original) —
  rejeitado: quebra a regra "project-local SQLite em
  `<projectRoot>/.positronic/state.sqlite`" (ADR 0005) e força
  `cp -r Projects/<name>` a perder o index do journal
- **Reuso direto de `MarkdownJournalStore` positronic-dev** —
  rejeitado: a versão deles usa `fs/promises` direto (não
  `@opencode-ai/core/fs-util`) e Zod schemas (não Effect Schema); custo
  de adaptação maior que reescrever; o desenho (formato, fingerprint,
  tails, atomic write) é reusado conceitualmente
- **WAL journal (`PRAGMA journal_mode = WAL`)** — rejeitado: state.sqlite
  é per-project e só recebe writes curtos (rebuild); WAL adiciona
  complexidade sem ganho

## References

- ADR 0005 (próprio) — project organization, layout
- ADR 0007 (próprio) — projects registry (`@positronic/projects`)
- positronic-dev [ADR 0010](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0010-journal-location.md) — journal location (reused concept, adapted path)
- positronic-dev [ADR 0015](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0015-journal-index-ownership.md) — index ownership (reused verbatim)
- positronic-dev [`MarkdownJournalStore`](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/packages/core/src/journal/markdown-store.ts) — reference design (reimplemented, not imported)
- OpenCode upstream `packages/core/src/database/sqlite.bun.ts` — `bun:sqlite` pattern
- OpenCode upstream `packages/core/src/fs-util.ts` — `FSUtil.Service` reusado
- OpenCode upstream `packages/opencode/src/effect/layer-node.ts` — `LayerNode.make` pattern

## Atualização J-6 (2026-10-14)

A implementação v1 documentada acima é histórica. J-6 remove MarkdownJournalStore,
seu índice/schema e os cinco métodos públicos do serviço, junto aos comandos CLI
locais. BundleJournalStore e JournalAccess são o único caminho operacional;
apenas o composto HTTP de leitura continua como adapter autorizado. O código
permanece opt-in e recusa legado não convertido; G2 ainda bloqueia release de
produção. Ver ADR 0023 para layout, versões, quotas e provider Global Agent.
