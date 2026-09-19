# alternative-positronic

> Linux é o sistema operacional técnico. alternative-positronic é o ambiente
> operacional cognitivo: um fork do OpenCode com identidade, projetos,
> journal, goals, cron e policy permissiva para um OS agent dedicado.

Este repositório contém duas camadas:

- **`positronic/`** — voz do projeto: ADRs, planos, arquitetura, capabilities,
  scripts de fork e configuração permissiva. Tudo aqui é Positronic; toda
  alteração vive aqui.
- **`source/opencode/`** — clone de `anomalyco/opencode` usado como fork
  tracking (ADR 0001). É um repositório git independente dentro deste repo;
  Positronic nunca edita direto aqui fora de um `cherry-pick` ou `sync`. Os
  seis packages `@positronic/*` vivem em
  `source/opencode/packages/positronic-*/`.

## Quickstart

```bash
# 1. Bootstrap do fork (configura remote upstream + branches positronic/dev e positronic/main)
./positronic/scripts/positronic-setup-fork.sh

# 2. Validar e instalar
cd source/opencode
bun install
bun run check

# 3. Usar os services F1 pelo CLI
cd source/opencode
opencode projects list
opencode journal read <project>
opencode goal status --session <session-id>
opencode schedule list
```

## Estrutura

```
alternative-positronic/
├── .github/workflows/               # CI sanity (root)
├── LICENSE                          # MIT
├── package.json                     # workspaces → source/opencode/packages/*
├── source/opencode/                 # fork tracking (anomalyco/opencode)
└── positronic/                      # voz Positronic (ADRs, planos, scripts)
    ├── AGENTS.md                    # convenções de engenharia
    ├── README.md                    # visão geral do projeto
    ├── opencode.example.jsonc       # template de config permissiva
    ├── docs/
    │   ├── ARCHITECTURE.md
    │   ├── decisions/               # ADRs 0001–0012
    │   ├── plans/                   # planos F0–F3
    │   ├── capabilities/            # contratos de capability F1
    │   ├── reference/               # positronic-dev-notes
    │   └── research/                # OPENCODE_FORKS_RESEARCH
    └── scripts/                     # positronic-setup-fork.sh, etc.
```

## Leitura obrigatória

1. [`positronic/AGENTS.md`](./positronic/AGENTS.md) — convenções
2. [`positronic/docs/ARCHITECTURE.md`](./positronic/docs/ARCHITECTURE.md) — topologia
3. [`positronic/docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md`](./positronic/docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md) — fase atual
4. [`positronic/docs/decisions/0001-fork-strategy.md`](./positronic/docs/decisions/0001-fork-strategy.md) — estratégia fork
5. [`positronic/docs/research/OPENCODE_FORKS_RESEARCH.md`](./positronic/docs/research/OPENCODE_FORKS_RESEARCH.md) — forks maduros

## Status

- **Fase:** F1 em andamento — F1.1--F1.7 implementadas; F1.8 (integração V2) é a
  pendência bloqueadora antes de F2. Detalhes em
  [`positronic/docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md`](./positronic/docs/plans/POSITRONIC_F1_EXECUTION_PLAN.md).

## Licença

MIT — ver [`LICENSE`](./LICENSE).
