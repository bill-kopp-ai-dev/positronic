# positronic-dev — Notas de reuso

`positronic-dev` é um projeto irmão do `alternative-positronic` que constrói um
OS agent do zero (Bun + Solid + OpenTUI customizado). Na pesquisa original,
estava em F2 e localizado em `/home/positronic/Projects/positronic-dev/`; esse
caminho e esse estágio são referências históricas, não requisitos da instalação.

Este fork **NÃO** importa código do positronic-dev. Apenas reusa **conceitos** via ADRs.

Este documento registra ideias para consulta, não substitui as ADRs vigentes.
A [ADR 0057](../decisions/0057-native-agent-runtime.md) define o agente
Positronic nativo na máquina local ou VPS como alvo; a refatoração, a
qualificação e a transição ainda estão pendentes. O deployment Docker existente
permanece em operação até o corte. Os servidores MCP continuam em Docker,
Percival mantém sua própria infraestrutura Docker, e a estratégia IaC do
Positronic será revista após a refatoração.

## O que vale reusar (conceitos, não código)

### Conceitos sólidos (copiar)

- **Project = Context Capsule** — identidade do projeto = path canônico (positronic-dev ADR 0007). Reusado em nosso ADR 0005.
- **Journal fora do project capsule** — separação entre journal e projeto (positronic-dev ADR 0010). O contrato atual de Journal é definido pelas ADRs [0008](../decisions/0008-journal.md) e [0023](../decisions/0023-journal-okf-foundation.md), conforme a implantação.
- **Storage partition** — separação de estado global e por projeto e controle de writers (positronic-dev ADR 0008). Consultar os contratos vigentes de [organização](../decisions/0005-project-organization.md) e [memória global](../decisions/0022-global-memory-evidence.md), sem presumir o layout histórico.
- **Policy precedence** — `deny > allow > ask > inherit` (positronic-dev ADR 0017). Reusado.
- **Three capability levels** — Native Tools, MCP Servers, Workflow Skills (positronic-dev §9). Reusado.
- **Goals persistence without authority** — `/goal` é intent, não authority (positronic-dev §7). Reusado.
- **Memory model** — declarative/episodic/programmatic + journal (positronic-dev §13). Reusado parcialmente.

### Conceitos divergentes (NÃO reusar)

- **Daemon próprio (`positronicd`)** — divergimos: usamos `opencode serve` extendido (nosso ADR 0003).
- **Docker MCP Gateway** — divergimos: o Positronic mantém seu gestor e broker de MCPs, com servidores em containers e imagens locais fixadas conforme a [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md). A [ADR 0004 original](../decisions/deprecated/0004-mcp-docker-direct.md) é histórica; a integração do gestor ao agente nativo ainda será qualificada.
- **Graphify DEFER (positronic-dev ADR 0030)** — divergemos: Graphify desde F0 (nosso ADR 0002).
- **TUI construída do zero** — divergimos: estendemos OpenCode TUI com overlays.

### Conceitos ainda em aberto (analisar caso a caso)

- **Workspace model** — positronic-dev tem workspaces explícitas com layout JSON. Ainda não decidimos.
- **Capabilities 52+ registradas** — positronic-dev catalogou tudo. Vamos catalogar incrementalmente.
- **Approval lifecycle com receipts single-use** — positronic-dev tem. Avaliar se necessário em F1.
- **Audit log estruturado** — positronic-dev tem correlation fields. Reusar parcialmente.

## Files referenciados (read-only)

Na pesquisa original, estes caminhos eram relativos a
`/home/positronic/Projects/positronic-dev/positronic/`. Sua disponibilidade e
atualidade devem ser verificadas antes do uso:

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
