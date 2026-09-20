# alternative-positronic

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente
> operacional cognitivo: um fork `<positronic>` baseado em `anomalyco/opencode` para um agente persistente,
> permissivo e multi-projeto.

O projeto estende a base upstream com a identidade `<positronic>`, projetos, journal, goals,
schedules, MCPs Docker-first, Skills Workshop, memória declarativa, Dream
System e rotas TUI Positronic. F1 e F2 estão implementadas; F3 cobre
distribuição e operação pública.

Este repositório contém duas camadas:

- **`positronic/`**: documentação, ADRs, planos, scripts e configuração da
  camada Positronic.
- **`source/opencode/`**: submódulo do fork tracking de `anomalyco/opencode`.
  Os 11 pacotes `@positronic/*`, CLI, servidor e TUI vivem aqui.

## Quickstart

```bash
git clone git@github.com:bill-kopp-ai-dev/alternative-positronic.git
cd alternative-positronic
git submodule update --init --recursive

./positronic/scripts/positronic-setup-fork.sh
cd source/opencode
bun install
bun --cwd packages/opencode typecheck

# Alias opcional para destacar a interface Positronic.
alias positronic='opencode'

positronic projects list
positronic journal append <project> -b "ship it"
positronic goal status --session <session-id>
positronic schedule list
positronic mcp-docker registry
positronic workshop list
positronic dream status
positronic token list
```

Sem subcomando, `opencode` abre a TUI. As rotas Positronic são `/projects`,
`/journal`, `/goal`, `/schedule`, `/mcp`, `/workshop`, `/memory` e `/agent`.

## F2 Atual

| Área | Implementação |
|---|---|
| MCP Docker | `@positronic/mcp-docker`: registry com imagens por digest, ativação por projeto e broker único do Docker CLI. |
| Skills Workshop | `@positronic/skill-workshop`: staging por agente, aprovação/rejeição atômica e discovery apenas de skills aprovadas. |
| Memória | `@positronic/memory-graphify`: Graphify JSON por contexto, isolamento global/projeto/sessão e fallback SQLite FTS5. |
| Dream | Consolida sessões antigas em memória, gera sinais staged para o Workshop e mantém status durável. |
| Memory Explorer | `@positronic/memory-explorer`: grafo, lista, timeline, busca, vizinhos e prompt explícito para discutir um nó. |
| Global Agent | Identidade SOUL/USER por turno, snapshots de SOUL, bearer tokens com hash, rate limit e auditoria metadata-only. |
| Daemon e TUI | `opencode serve` continua a autoridade única; rotas HTTP experimentais e painéis TUI compartilham os serviços Positronic. |

## Limitações Conhecidas

- Alterar a ativação MCP ou aprovar uma skill enquanto uma instância já está
  aberta exige recarregar a instância para renovar caches de MCP/skills.
- O `Memory Explorer` na TUI lê o armazenamento local do cliente; não é uma
  visualização remota do servidor conectado.
- A proposta genérica de skills é um contrato de serviço; a superfície CLI
  atual cobre revisão, aprovação e rejeição. O Dream System é o proponente de
  produção integrado.
- Referências de segredo e perfis em manifests MCP são rejeitados até existir
  um resolvedor de segredos explícito.

## Estrutura

```text
alternative-positronic/
├── README.md
├── source/opencode/                 # submódulo: fork tracking + runtime
│   ├── packages/positronic-*/       # 11 pacotes Positronic
│   ├── packages/opencode/           # CLI, servidor V2 e Dream System
│   └── packages/tui/                # rotas TUI Positronic
└── positronic/                      # documentação e automação do fork
    ├── AGENTS.md
    ├── README.md
    ├── docs/
    │   ├── ARCHITECTURE.md
    │   ├── capabilities/
    │   ├── decisions/               # ADRs 0001-0017
    │   └── plans/
    └── scripts/
```

## Leitura

1. [`positronic/AGENTS.md`](./positronic/AGENTS.md)
2. [`positronic/docs/ARCHITECTURE.md`](./positronic/docs/ARCHITECTURE.md)
3. [`positronic/docs/plans/POSITRONIC_F2_EXECUTION_PLAN.md`](./positronic/docs/plans/POSITRONIC_F2_EXECUTION_PLAN.md)
4. [`positronic/docs/decisions/README.md`](./positronic/docs/decisions/README.md)

## Licença

MIT. Ver [`LICENSE`](./LICENSE).
