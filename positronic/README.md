# alternative-positronic

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente operacional cognitivo.

`alternative-positronic` é um **fork do OpenCode** (`anomalyco/opencode`) que adiciona features para um OS agent dedicado, headless, permissivo. Inspirado pelo `positronic-dev` (projeto irmão construído do zero) mas implementado como fork real para reuso de updates upstream.

## Status

- **Fase:** **F1 em andamento** — F1.1--F1.7 implementadas; F1.8 integra os serviços Positronic ao runtime V2 de `opencode serve`.
- **Próxima etapa:** F1.8 (V2 Runtime Integration), antes de F2
- **Estratégia de fork:** [ADR 0001](./docs/decisions/0001-fork-strategy.md) — cherry-pick modular sob demanda, com `source/opencode/` versionado como **submódulo git** deste repo.
- **Plano atual:** [`docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md`](./docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md)
- **Repositório:** [`bill-kopp-ai-dev/alternative-positronic`](https://github.com/bill-kopp-ai-dev/alternative-positronic) — branch `main` contém a voz Positronic + `.gitmodules` apontando para `fork-tracking-main`, que carrega os packages F1. Ver [AGENTS.md](./AGENTS.md) §"Sync com upstream" para fluxo.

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

Este repo tem **duas camadas**:

- **`positronic/`** — voz do projeto: ADRs, planos, capabilities, scripts de
  fork, config permissiva, AGENTS.md, este README. Tudo aqui é Positronic;
  toda alteração Positronic vive aqui.
- **`source/opencode/`** — submódulo git que carrega o fork tracking do
  OpenCode upstream com os seis packages F1. Esse submódulo segue a branch
  `fork-tracking-main` no próprio repo (não no upstream direto), e adiciona
  uma camada de sync para puxar o que o `anomalyco/opencode` evoluir.

```
alternative-positronic/                      (origin/main)
├── .gitmodules                              # source/opencode → fork-tracking-main
├── .github/workflows/                       # CI sanity (root)
├── LICENSE                                  # MIT
├── README.md                                # visão geral do fork
├── package.json                             # workspaces → source/opencode/packages/*
├── opencode.jsonc                           # config permissivo
├── source/opencode/                         # SUBMÓDULO @ fork-tracking-main
│   ├── .git/                                # (gerado) metadados do submódulo
│   ├── packages/positronic-*                # seis packages F1 (código Positronic)
│   ├── packages/opencode/                   # CLI + servidor V2 do upstream
│   └── ...                                  # restante do fork tracking
└── positronic/                              # voz Positronic (este repo)
    ├── AGENTS.md                            # convenções de engenharia
    ├── README.md                            # este arquivo
    ├── opencode.example.jsonc               # template de config permissivo
    ├── docs/
    │   ├── ARCHITECTURE.md                  # topologia (v0.2)
    │   ├── decisions/                       # ADRs 0001–0012
    │   ├── plans/                           # planos F0–F3
    │   ├── capabilities/                    # contratos de capability F1
    │   ├── reference/                       # positronic-dev-notes
    │   └── research/                        # OPENCODE_FORKS_RESEARCH
    └── scripts/                             # positronic-setup-fork.sh, -sync-upstream.sh, etc.
```

## Como começar

```bash
# 1. Clonar este repo E o submódulo (uma linha por vez)
git clone git@github.com:bill-kopp-ai-dev/alternative-positronic.git
cd alternative-positronic
git submodule update --init --recursive

# 2. Configurar remotes e branches do fork tracking
./positronic/scripts/positronic-setup-fork.sh

# 3. Instalar dependências e validar
cd source/opencode
bun install
bun test packages/positronic-projects packages/positronic-journal \
          packages/positronic-goal packages/positronic-schedule \
          packages/positronic-policy-hierarchy packages/positronic-global-agent

# 4. (Opcional) Gerenciar os serviços F1 pelo CLI (a partir de source/opencode/)
opencode projects list
opencode journal read <project>
opencode goal status --session <session-id>
opencode schedule list

# 5. (Opcional) Sync com upstream sob demanda (do fork tracking)
./positronic/scripts/positronic-sync-upstream.sh
```

## Atualizando o submódulo

Quando alguém empurra novos commits para `origin/fork-tracking-main`:

```bash
# da raiz deste repo
git submodule update --remote source/opencode
git add source/opencode
git commit -m "chore(repo): bump source/opencode submodule"
```

Para validar alterações locais no fork tracking antes de propagar:

```bash
cd source/opencode
# edite normalmente
git add -p && git commit
git push origin main:fork-tracking-main
# depois atualize a referência do submódulo do repo raiz
cd ../.. && git submodule update --remote source/opencode && git commit -am "chore(repo): bump submodule"
```

## Documentos de leitura obrigatória

1. [`AGENTS.md`](./AGENTS.md) — convenções de engenharia
2. [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — topologia e ownership (v0.2)
3. [`docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md`](./docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md) — fase atual e pendência F1.8
4. [`docs/decisions/0001-fork-strategy.md`](./docs/decisions/0001-fork-strategy.md) — como sincronizamos com upstream (via submódulo)
5. [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md) — forks maduros para reuso

## Licença

MIT — ver [`LICENSE`](./LICENSE).
