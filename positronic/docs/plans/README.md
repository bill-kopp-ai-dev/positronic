# Plans — alternative-positronic

| Plano | Status | Fase |
|---|---|---|
| [POSITRONIC_F0_EXECUTION_PLAN.md](./POSITRONIC_F0_EXECUTION_PLAN.md) | entregue | F0 — Skeleton + Sync Infra |
| [POSITRONIC_F1_EXECUTION_PLAN.md](./POSITRONIC_F1_EXECUTION_PLAN.md) | concluído (F1.1--F1.8) | F1 — Projects + Journal + Goals + Schedules + Permissive |
| [POSITRONIC_F2_EXECUTION_PLAN.md](./POSITRONIC_F2_EXECUTION_PLAN.md) | implementação concluída; aceite operacional pendente | F2 — MCP Docker + Skills Workshop + Memory Graphify + TUI |
| [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md) | esboço | F3 — Installer + Release + Marketplace + Remote Clients |

## Cobertura completa

As quatro fases juntas cobrem o projeto todo:

```
F0 → F1 → F2 → F3
 │
 │     └─ Features funcionais (Projects, Journal, Goals, Schedules, Policy,
 │        MCP Docker, Skills Workshop, Memory Graphify, TUI Routes)
 │
 └── Release & distribuição (Installer, systemd, CI release, marketplace,
     remote access, documentation, operations)
```

| F0 | F1 | F2 | F3 |
|---|---|---|---|
| Fork config | Functional | Robust | Distributable |
| Sync scripts | Working | Hardened | Public |
| ADRs | +TUI working | +Memory full | +Marketplace |
| Docs fundacionais | +User manual | +Operator manual | +Public site |

## Convenções

- Cada plan tem **Definition of Done** explícita
- **Cherry-pick map** aponta para forks maduros a reusar
- Status atualizado pelo agente ao final de cada etapa
- ADRs criados durante o plan ganham numeração sequencial em `docs/decisions/`
