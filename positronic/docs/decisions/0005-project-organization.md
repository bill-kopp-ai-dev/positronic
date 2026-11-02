# ADR 0005 — Project organization (directory convention)

- **Status:** Accepted (F0); layout Memory superseded pela ADR 0022, formato/estado Journal parcialmente superseded pela ADR 0023 em ambiente privado. Corte OKF depende de G2.
- **Date:** 2026-09-18
- **Phase:** F0
- **Deciders:** operador + agente
- **Companions:** positronic-dev [ADR 0007](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0007-project-identity.md) (referência), [ADR 0008](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0008-storage-partition.md), [ADR 0010](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0010-journal-location.md)

## Context

`alternative-positronic` é um OS agent que gerencia múltiplos projetos. Cada projeto tem:
- Identidade durável
- Configuração individual
- Histórico de sessões
- Journal markdown
- MCPs ativos
- Memory graph próprio

Precisamos definir:
1. Onde os projetos vivem no filesystem
2. Onde o estado por projeto é persistido
3. Onde o estado global vive
4. Onde o Journal markdown vive
5. Como identificamos um projeto de forma única

## Decision

### Atualização de contratos — J-4 (2026-10-14)

As árvores e tabelas F0 abaixo são históricas nos pontos substituídos:

- [ADR 0022](./0022-global-memory-evidence.md): Memory tem um único storage em
  `$POSITRONIC_HOME/memory`; não há grafo operacional por capsule.
- [ADR 0023](./0023-journal-okf-foundation.md): no opt-in OKF, conteúdo canônico
  fica em `journals/<projectKey|global>/notes/` e `_archive/YYYYMM/`. O arquivo
  `JOURNAL.md` permanece apenas como dado legado para inventário/conversão manual G2 pela release anterior; J-6 remove seu leitor/escritor. `ProjectLayout.journalBundlePath` aponta explicitamente ao bundle.
- ACL, identidade lógica, revisão aceita, intenções e resultados pertencem ao
  servidor em `journal-state/<key>/state.json`, fora do bundle. Backups ficam
  em `journal-backups/`, também fora dele. Não reconstruir autoridade de YAML
  nem de índice descartável.
- O índice de projeto permanece em `.positronic/state.sqlite`, com tabela
  exclusiva `journal_notes_v1`; o global fica em
  `journal-state/global/state.sqlite`. Tabelas preexistentes são preservadas.
  O pacote Journal usa `bun:sqlite` para sua projeção; não reivindica ownership
  das migrações de outros domínios.

Autoridade de transição: operador suspende writers, preserva backup e converte
manualmente; J-8 ainda deve validar cada entrada e registrar a revisão aceita e
ACL pelo servidor. Não há conversão automática nem concessão por descoberta de
arquivo. A remoção das tabelas/API legadas aguarda G2. Mudanças no formato do
estado operacional exigem revisão da ADR 0023 e testes de recovery.

### 1. Project identity — path canônico (reusa positronic-dev ADR 0007)

A identidade de um projeto é **o path canônico** sob `$POSITRONIC_PROJECTS/Projects/<name>/`.

```text
POSITRONIC_PROJECTS = $HOME                         # default (dev e prod)
POSITRONIC_PROJECTS/Projects/<name>/                # parent folder literalmente "Projects"
```

O resultado padrao e `$HOME/Projects/<name>`, sem `Projects/Projects`.
Atualizado em 2026-09-20 conforme [ADR 0007, secao 4](./0007-projects-registry.md#4-path-resolution).
Overrides explicitos continuam apontando para o pai de `Projects/`.

`<name>` é o projectId. Path canônico = base64url(sha256(canonical path)) usado como chave de storage.

**Não** permitimos projetos fora do parent folder `Projects/` por default. Configuração adicional em `experimental.positronic.projects_root` permite paths customizados.

### 2. Layout do project capsule

```text
$POSITRONIC_PROJECTS/Projects/<name>/
├── README.md                  # description (human-readable)
├── src/                       # project files (structure livre)
└── .positronic/
    ├── project.json           # schemaVersion + displayName + createdAt
    ├── PROJECT.md             # durable project instructions (positronic-dev style)
    ├── policy.json            # permission policy per-project
    ├── mcp.json               # MCPs ativos (per-project activation)
    ├── state.sqlite           # sessions, goals, schedules, journal index, memory_node, memory_edge
    ├── sessions/              # session metadata + snapshots
    ├── workspaces/            # workspace layouts
    ├── skills/                # project-local skills (aprovadas)
    └── goals/                 # goal artifacts (opcional)
```

`state.sqlite` reusa o `<cwd>/.opencode/` SQLite pattern do OpenCode — extensão natural.

### 3. Layout global (POSITRONIC_HOME)

```text
$POSITRONIC_HOME/                                # default $HOME/.positronic
├── config.json                                  # global config
├── identity/
│   ├── SOUL.md                                 # agente identity (GateClaw-inspired)
│   └── USER.md                                 # operator identity
├── policy.json                                  # global permission policy
├── mcp/
│   └── registry.json                            # catálogo de manifests MCP
├── projects.json                                # registry index (lightweight)
├── state.sqlite                                 # global SQLite (goals cross-project, schedule runs, memory global)
├── journals/
│   └── <projectKey>/
│       └── JOURNAL.md                           # daemon-managed, human-readable
├── skills/                                      # global skills (aprovadas)
├── logs/
└── cache/
```

### 4. Journal — fora do project capsule (reusa positronic-dev ADR 0010)

Journal **NÃO** vive em `<projectPath>/.positronic/`. Vive em:

```text
$POSITRONIC_HOME/journals/<projectKey>/JOURNAL.md
```

Onde `<projectKey> = base64url(sha256(canonical_project_path))`.

Index do journal fica em `<projectPath>/.positronic/state.sqlite` (positronic-dev ADR 0015).

**Por que fora:**
- Humano pode ler journal sem abrir o projeto
- Mover/copiar projeto não leva o journal junto (faz sentido — journal é histórico de interações, não do código)
- Backup do journal é separado do backup do projeto

### 5. Paths resolvers

```ts
// $POSITRONIC_HOME
POSITRONIC_HOME: string
// resolve: $POSITRONIC_HOME > $XDG_DATA_HOME/positronic > $HOME/.positronic

// $POSITRONIC_PROJECTS
POSITRONIC_PROJECTS: string
// resolve: $POSITRONIC_PROJECTS > $HOME; registry = resolve(parent, "Projects")

// Override per-invocation (e.g., for tests)
// POSITRONIC_HOME_OVERRIDE, POSITRONIC_PROJECTS_OVERRIDE
```

Nunca hardcoded `/home/positronic` em código de produção.

### 6. Storage ADR — reuso do que já existe

| Storage | Já existe | Adicionamos |
|---|---|---|
| Global SQLite | n/a (OpenCode não tem) | `$POSITRONIC_HOME/state.sqlite` |
| Per-project SQLite | `<cwd>/.opencode/*.sqlite` | `.positronic/state.sqlite` (mesma engine) |
| Single-writer JSON | não | `policy.json`, `mcp.json`, `registry.json`, `projects.json` |
| Markdown | `<cwd>/.opencode/AGENTS.md` (do upstream) | `JOURNAL.md` (novo) |
| Memory graph | n/a | Graphify context por projeto (ADR 0002) |

**Decisão:** adicionamos tabelas ao SQLite que o OpenCode já cria. Reusa `packages/core/src/database/`.

### 7. Discovery — scan de projetos

`@positronic/projects` registra um Effect service que:

1. Na startup, escaneia `$POSITRONIC_PROJECTS/Projects/`
2. Para cada `<name>/`, valida:
   - Existe `.positronic/project.json`
   - Lê `displayName` + `schemaVersion`
3. Constrói registry em `$POSITRONIC_HOME/projects.json`
4. Watch via `chokidar` ou `@parcel/watcher` para updates

**Não bloqueante** — startup do `opencode serve` não espera scan completo.

### 8. Active project

- Em qualquer momento, o agente central tem **um projeto ativo** (ou nenhum — global mode)
- Active project definido por:
  - `OPENCODE_PROJECT` env var (override)
  - Header `x-opencode-project` (HTTP request)
  - Comando `/project <name>` (TUI slash)
  - CLI flag `--project <name>`
- Persistido em `$POSITRONIC_HOME/state.sqlite` (session-bound)

## Consequences

**Positivas**
- Identidade = path = simples e estável
- Journal separado, human-readable
- Storage reusa OpenCode engine (SQLite já tem WAL, migrations)
- Discovery via filesystem scan + watch

**Negativas**
- Project key (sha256) é opaco — humanos não conseguem ler
- Mover projeto = nova identidade (journal "perdido" mas recoverable via scan)
- Não suporta projetos em múltiplos paths (single `$POSITRONIC_PROJECTS`)

**Risco operacional**
- Scan inicial em `$POSITRONIC_PROJECTS` com muitos projetos = lento (mitigação: async + cache)
- Watch pode perder eventos em FS exótico (mitigação: scan periódico)

## Alternatives Considered

- **Database registry central** (positronic-dev rejeitou, ADR 0007 §3) — reusa path-as-identity
- **UUIDs como projectId** — rejeitado: complica backup/restore
- **Journal dentro do project capsule** — rejeitado: diverge de positronic-dev ADR 0010; humano teria que abrir projeto
- **Git worktrees como projetos** — futuro F3, não F0

## References

- positronic-dev [ADR 0007](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0007-project-identity.md) — reusa identidade = path
- positronic-dev [ADR 0008](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0008-storage-partition.md) — reusa storage partition
- positronic-dev [ADR 0010](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0010-journal-location.md) — reusa journal location
- positronic-dev [ADR 0015](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0015-journal-index-ownership.md) — reusa journal index ownership
- OpenCode upstream `packages/core/src/project/` — reusa `Project` types
