# positronic-dev — Notas de reuso

`positronic-dev` é um projeto irmão do `alternative-positronic` que constrói um OS agent do zero (Bun + Solid + OpenTUI customizado, F2 em andamento). Está em `/home/positronic/Projects/positronic-dev/`.

Este fork **NÃO** importa código do positronic-dev. Apenas reusa **conceitos** via ADRs.

## O que vale reusar (conceitos, não código)

### Conceitos sólidos (copiar)

- **Project = Context Capsule** — identidade do projeto = path canônico (positronic-dev ADR 0007). Reusado em nosso ADR 0005.
- **Journal fora do project capsule** — `$POSITRONIC_HOME/journals/<key>/JOURNAL.md` (positronic-dev ADR 0010). Reusado.
- **Storage partition** — global SQLite + per-project SQLite + single-writer JSON files (positronic-dev ADR 0008). Reusado.
- **Policy precedence** — `deny > allow > ask > inherit` (positronic-dev ADR 0017). Reusado.
- **Three capability levels** — Native Tools, MCP Servers, Workflow Skills (positronic-dev §9). Reusado.
- **Goals persistence without authority** — `/goal` é intent, não authority (positronic-dev §7). Reusado.
- **Memory model** — declarative/episodic/programmatic + journal (positronic-dev §13). Reusado parcialmente.

### Conceitos divergentes (NÃO reusar)

- **Daemon próprio (`positronicd`)** — divergimos: usamos `opencode serve` extendido (nosso ADR 0003).
- **Docker MCP Gateway** — divergimos: usamos wrapper + `docker run` direto (nosso ADR 0004).
- **Graphify DEFER (positronic-dev ADR 0030)** — divergemos: Graphify desde F0 (nosso ADR 0002).
- **TUI construída do zero** — divergimos: estendemos OpenCode TUI com overlays.

### Conceitos ainda em aberto (analisar caso a caso)

- **Workspace model** — positronic-dev tem workspaces explícitas com layout JSON. Ainda não decidimos.
- **Capabilities 52+ registradas** — positronic-dev catalogou tudo. Vamos catalogar incrementalmente.
- **Approval lifecycle com receipts single-use** — positronic-dev tem. Avaliar se necessário em F1.
- **Audit log estruturado** — positronic-dev tem correlation fields. Reusar parcialmente.

## Files referenciados (read-only)

positronic-dev está em `/home/positronic/Projects/positronic-dev/positronic/`. Pontos de leitura úteis:

- `docs/architecture/POSITRONIC_PROJECT_REFERENCE_v2.0.md` — referência arquitetural mais completa
- `docs/decisions/` — 24 ADRs já assinadas (0001-0024)
- `docs/plans/POSITRONIC_F0-F3_EXECUTION_PLAN.md` — planos de fase
- `docs/research/deep-research-report.md` — pesquisa de ecossistema
- `docs/reference-sources.md` — catálogo de fontes upstream
- `packages/core/src/capability/registry.ts` — 52 capabilities catalogadas
- `packages/daemon/src/services/intent.ts` — handlers das capabilities

## Quando consultar positronic-dev

- Antes de criar nova capability (verificar se já existe lá)
- Antes de divergir de uma decisão existente (registrar override no nosso ADR)
- Quando estivermos definindo schemas (positronic-dev já validou formatos)
- Quando enfrentarmos problema similar ao que positronic-dev resolveu
