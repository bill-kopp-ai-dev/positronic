# alternative-positronic

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente operacional cognitivo.

`alternative-positronic` é um **fork do OpenCode** (`anomalyco/opencode`) que adiciona features para um OS agent dedicado, headless, permissivo. Inspirado pelo `positronic-dev` (projeto irmão construído do zero) mas implementado como fork real para reuso de updates upstream.

## Status

- **Fase:** **F1 em andamento** — F1.1--F1.7 implementadas; F1.8 integra os serviços Positronic ao runtime V2 de `opencode serve`.
- **Próxima etapa:** F1.8 (V2 Runtime Integration), antes de F2
- **Estratégia de fork:** [ADR 0001](./docs/decisions/0001-fork-strategy.md) — cherry-pick modular sob demanda
- **Plano atual:** [`docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md`](./docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md)
- **Desenvolvimento:** local-only por enquanto (sem remote GitHub). Branch `positronic/dev` tracking `upstream/dev`. Ver [AGENTS.md](./AGENTS.md) §"Sync com upstream" para fluxo.

## Features e status

Herdadas do `positronic-dev` mas implementadas como extensões do OpenCode:

| Feature | Pacote | Fase | Fork maduro para reuso |
|---|---|---|---|
| Projects registry (multi-projeto) | `@positronic/projects` | F1.1 | service + CLI implementados |
| Journal markdown por projeto | `@positronic/journal` | F1.2 | service + CLI implementados |
| `/goal` long-running objectives | `@positronic/goal` | F1.3 | store + CLI implementados; injeção V2 pendente |
| Cron tasks / scheduler | `@positronic/schedule` | F1.4 | store + CLI implementados; dispatcher pendente |
| Permissive mode (trust-by-default) | `@positronic/policy-hierarchy` | F1.5 | dispatcher V1 implementado; integração V2 pendente |
| Global agent skeleton | `@positronic/global-agent` | F1.6 | service implementado; injeção V2 pendente |
| Capability documentation | `docs/capabilities/` | F1.7 | gerada a partir de TSDoc |
| MCP Docker (per-project activation) | `@positronic/mcp-docker` | F2 | planejado |
| Skill workshop (propose/approve) | `@positronic/skill-workshop` | F2 | planejado |
| Memory + dream system (Graphify) | `@positronic/memory-graphify` | F2 | planejado |

Veja [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md) para o survey completo de forks maduros.

## Filosofia

**Reusa, não reinventa.** Para cada feature:

1. Existe no OpenCode upstream? → reusa via `@opencode-ai/*`
2. Existe em fork/plugin maduro? → embed com atribuição
3. Existe em positronic-dev? → adapta conceito (não código)
4. Não existe em nenhum lugar? → implementa com ADR assinado

## Stack herdado do OpenCode (não reinventar)

- Effect runtime + Schema
- Drizzle ORM + SQLite (com WAL)
- MCP SDK (`@modelcontextprotocol/sdk`)
- PTY (`bun-pty` + `@lydell/node-pty`)
- OpenTUI (`@opentui/core`/`solid`/`keymap`)
- Permission engine
- Skill discovery + `SKILL.md` format
- Session history + snapshot + reconnect
- Server (`opencode serve`) + HTTP API via Hono

## Estrutura

```
alternative-positronic/
├── .github/workflows/               # CI sanity (root)
├── LICENSE                          # MIT
├── package.json                     # workspaces apontam para source/opencode/packages/*
├── source/opencode/                 # fork tracking (anomalyco/opencode) — git isolado
│   ├── AGENTS.md                    # convenções upstream
│   ├── packages/positronic-*        # seis packages F1 + upstream
│   ├── packages/opencode/           # CLI + servidor V2
│   └── ...
└── positronic/                      # voz Positronic (este repo)
    ├── AGENTS.md                    # convenções de engenharia
    ├── README.md
    ├── opencode.example.jsonc       # template de config permissivo
    ├── docs/
    │   ├── ARCHITECTURE.md          # topologia (v0.2)
    │   ├── decisions/               # ADRs 0001–0012
    │   ├── plans/                   # planos F0–F3
    │   ├── capabilities/            # contratos de capability F1
    │   ├── reference/               # positronic-dev-notes
    │   └── research/                # OPENCODE_FORKS_RESEARCH
    └── scripts/                     # positronic-setup-fork.sh, -sync-upstream.sh, etc.
```

## Como começar

```bash
# 1. Setup local do fork
./positronic/scripts/positronic-setup-fork.sh

# 2. Validar
cd source/opencode
bun install
bun run check

# 3. (Opcional) Gerenciar os serviços F1 pelo CLI
opencode projects list
opencode journal read <project>
opencode goal status --session <session-id>
opencode schedule list

# 4. (Opcional) Sync com upstream sob demanda
./positronic/scripts/positronic-sync-upstream.sh
```

## Documentos de leitura obrigatória

1. [`AGENTS.md`](./AGENTS.md) — convenções de engenharia
2. [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — topologia e ownership (v0.2)
3. [`docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md`](./docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md) — fase atual e pendência F1.8
4. [`docs/decisions/0001-fork-strategy.md`](./docs/decisions/0001-fork-strategy.md) — como sincronizamos com upstream
5. [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md) — forks maduros para reuso

## Licença

MIT — ver [`LICENSE`](./LICENSE).
