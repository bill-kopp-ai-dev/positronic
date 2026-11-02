# ADR 0019 — Heartbeat global

- **Status:** Accepted (v2, supersedes the session-scoped v1 decision)
- **Date:** 2026-10-03
- **Phase:** GH0–GH6
- **Deciders:** maintainers do alternative-positronic
- **Companions:** ADRs 0003, 0006, 0010, 0011 e 0017

## Context

A implementação v1 configurava um heartbeat por sessão. O agente persistente
precisa de uma única instrução periódica por `POSITRONIC_HOME`, independente de
conversas abertas. O servidor já oferece polling e admissão serializada de
turnos; o scheduler de `@positronic/schedule` não despacha turnos.

## Decision

Implementar `experimental.positronic.heartbeat.*` conforme o
[plano global](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md).
Uma definição opt-in, em `heartbeats/heartbeat.md`, roda em uma sessão interna
durável do agente no servidor local. O intervalo mínimo é 60 segundos. O CLI,
HTTP, slash commands e TUI gerenciam a mesma definição.

As definições Markdown e tabelas SQLite v1 permanecem intactas, mas não são
executadas nem convertidas automaticamente. O operador deve configurar a v2
explicitamente. O armazenamento v2 usa tabelas separadas no mesmo SQLite.

Claims avançam a janela atomicamente. Uma reserva ainda não admitida pode ser
reembolsada após crash; um turno admitido nunca é reinjetado automaticamente.
`pause` conserva a definição, `clear` conserva o histórico segundo a retenção.
As respostas ficam apenas na sessão interna; não há entrega automática a
outras conversas ou canais externos. O turno usa contexto global explícito e
permissões normais da sessão interna.

## Consequences

O servidor pode consumir tokens e recursos após configuração explícita.
Um crash entre admissão e registro pode perder uma janela para evitar duplicar
o prompt. Clientes da API e CLI por sessão precisam adotar a sintaxe global.

## Alternatives Considered

- Daemon separado: contraria a ADR 0003 e duplica o runtime.
- Dispatcher de schedules: ainda não executa turnos.
- Conversão automática da v1: poderia executar globalmente prompts criados para
  uma conversa específica.

## References

- [Plano global](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md)
- [Plano v1, histórico](../plans/closed/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md)
- [ADR 0017](./0017-global-agent-runtime.md)
