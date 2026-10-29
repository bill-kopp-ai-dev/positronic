# alternative-positronic

Positronic é um projeto da Positronic Bean Labs (PBLabs), de Bill Kopp. A
aprovação final de decisões que exijam autoridade da empresa cabe a Bill; isso
não substitui o modelo de acesso técnico descrito no
[modelo de operadores](./docs/operator-model.md).

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente
> operacional cognitivo: um fork `<positronic>` baseado em `anomalyco/opencode` para um agente persistente,
> permissivo e multi-projeto.

O projeto estende a base upstream com a identidade `<positronic>`, projetos, journal, goals,
schedules, MCPs Docker-first, Skills Workshop, memória declarativa, Dream
System e rotas TUI Positronic. F3.8 consolidou o fork no monorepo; o gate F4.0
foi aprovado. Distribuição e operação seguem no escopo F5.0, enquanto catálogo
aberto e executor host restrito pertencem a F6.0.

O runtime vive em um monorepo: aplicação e workspaces upstream incorporados
em `packages/`, capabilities em `packages/positronic-*`, fachada em
`packages/opencode-core` e adapters em `packages/runtime`/`packages/platform`.
`positronic/` contém documentação, assets, empacotamento e o catálogo de patches.
O layout e o fluxo auditado por SHA estão em [positronic/AGENTS.md](./positronic/AGENTS.md).
O trabalho stage-2 está em [seu plano](./docs/plans/2026-10-27-stage-2-remediation-plan.md).

## Quickstart

Estado global do agente em `$HOME/.positronic` no dev e em prod, com override
por `POSITRONIC_HOME`. O lancador dev isola sessoes/configuracoes upstream
em `runtime/` nessa raiz. AGENTS, SOUL e USER globais sao carregados mesmo
sem projeto; journals e capsulas mantem separacao por projeto. Detalhes e
compatibilidade com o estado antigo no [guia](./TEST-GUIDE.md#persistencia-global-e-por-projeto).

```bash
git clone git@github.com:bill-kopp-ai-dev/alternative-positronic.git
cd alternative-positronic

./positronic/scripts/positronic-setup-fork.sh
bun install --frozen-lockfile --ignore-scripts
bun --cwd packages/opencode typecheck

# Para instalar o lançador de desenvolvimento `positronic`, com estado isolado,
# siga TEST-GUIDE.md. Não use um alias para um `opencode` global durante a
# validação do checkout.

bun packages/opencode/src/index.ts projects list
bun packages/opencode/src/index.ts journal append <project> -b "ship it"
bun packages/opencode/src/index.ts goal status --session <session-id>
bun packages/opencode/src/index.ts schedule list
bun packages/opencode/src/index.ts mcp server list
bun packages/opencode/src/index.ts skill-workshop list
bun packages/opencode/src/index.ts dream status
bun packages/opencode/src/index.ts token list
```

Sem subcomando, o lançador `positronic` abre a TUI. As rotas Positronic são
`/projects`, `/journal`, `/goal`, `/schedule`, `/mcp`, `/skill-workshop`, `/memory-navigator`
e `/agent-harness`.

Projetos novos sao criados em `$HOME/Projects/<nome>` por padrao, tanto no
dev quanto no runtime usado pela futura distribuicao. `POSITRONIC_PROJECTS`
opcional substitui o **pai** de `Projects/`; nao e necessario configura-lo
para usar `~/Projects`. Pastas existentes nao sao sobrescritas por `create`.

## F2 Atual

| Área            | Implementação                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| MCP Docker      | `@positronic/mcp-docker`: registry com imagens por digest, ativação por projeto e broker único do Docker CLI.             |
| Skills Workshop | `@positronic/skill-workshop`: staging por agente, aprovação/rejeição atômica e discovery apenas de skills aprovadas.      |
| Memória         | `@positronic/memory-graphify`: Graphify JSON por contexto, isolamento global/projeto/sessão e fallback SQLite FTS5.       |
| Dream           | Consolida sessões antigas em memória, gera sinais staged para o Workshop e mantém status durável.                         |
| Memory Explorer | `@positronic/memory-explorer`: grafo, lista, timeline, busca, vizinhos e prompt explícito para discutir um nó.            |
| Global Agent    | Identidade SOUL/USER por turno, snapshots de SOUL, bearer tokens com hash, rate limit e auditoria metadata-only.          |
| Daemon e TUI    | `opencode serve` continua a autoridade única; rotas HTTP experimentais e painéis TUI compartilham os serviços Positronic. |

O modelo de acesso é de operadores cooperantes por instalação. Tokens não
isolam pessoas entre si; projetos têm separação lógica por escopo, sem ACL por
usuário. Consulte [modelo de acesso](./docs/operator-model.md).

## Limitações Conhecidas

- Alterar a ativação MCP ou aprovar uma skill enquanto uma instância já está
  aberta exige recarregar a instância para renovar caches de MCP/skills.
- O `Memory Explorer` na TUI lê o armazenamento local do cliente; não é uma
  visualização remota do servidor conectado.
- A proposta genérica de skills é um contrato de serviço; a superfície CLI
  atual cobre revisão, aprovação e rejeição. O Dream System é o proponente de
  produção integrado.
- Segredos MCP ficam no armazenamento privado; inspect e previews expõem nomes
  e referências, nunca valores. A instalação não oferece isolamento por operador.

## Estrutura

```text
alternative-positronic/
├── packages/                       # upstream + capabilities, sem submódulo
│   ├── opencode/                   # aplicação CLI/servidor
│   ├── opencode-core/              # fachada @positronic/opencode-core
│   ├── platform/                   # locks interoperáveis
│   ├── runtime/                    # fábricas e tags upstream
│   ├── positronic-*/               # capabilities
│   └── tui/                        # interface e plugins
├── positronic/
│   ├── upstream/                   # base, inventário e patches
│   ├── scripts/                    # sync isolado, build e checks
│   └── docs/                       # planos, ADRs e relatórios
└── vendor/opencode/                # atribuição/metadados originais
```

## Leitura

1. [`positronic/AGENTS.md`](./positronic/AGENTS.md)
2. [`TEST-GUIDE.md`](./TEST-GUIDE.md)
3. [`positronic/docs/ARCHITECTURE.md`](./positronic/docs/ARCHITECTURE.md)
4. [Stage-2 remediation plan](./docs/plans/2026-10-27-stage-2-remediation-plan.md)
5. [Operator access model](./docs/operator-model.md)

## Licença

MIT. Ver [`LICENSE`](./LICENSE).
