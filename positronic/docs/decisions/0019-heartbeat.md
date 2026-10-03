# ADR 0019 — Heartbeat de sessão

- **Status:** Accepted
- **Date:** 2026-10-03
- **Phase:** HB0–HB4
- **Deciders:** maintainers do alternative-positronic
- **Companions:** ADRs 0003, 0006, 0010, 0011 e 0017

## Context

O runtime já executa turnos duráveis por sessão e hospeda o servidor HTTP no
`opencode serve`. Falta um mecanismo opt-in para repetir uma instrução quando
uma sessão estiver ociosa. O scheduler de `@positronic/schedule` não despacha
turnos e não possui loop de servidor.

## Decision

Implementar `experimental.positronic.heartbeat.session.*` conforme o
[plano de implementação](../plans/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md).
Cada sessão pode ter uma definição com intervalo de pelo menos 60 segundos.
Definição e histórico persistem sob `$POSITRONIC_HOME/heartbeats/`; o servidor
faz polling no mesmo processo, limita a concorrência e injeta o turno pelo
`SessionPrompt` sob as permissões normais da sessão. O CLI opera o host local;
HTTP e TUI usam autenticação e workspace routing existentes.

O claim e o avanço do próximo horário são atômicos. Uma execução reservada é
devolvida após crash somente se ainda não entrou no runner. Uma execução
admitida é marcada como interrompida após crash e nunca reinjetada
automaticamente. A semântica por janela é *at most once*.

Heartbeat é desativado por padrão. `pause` preserva a definição; `clear`
preserva o histórico sujeito à retenção. Turnos podem gerar respostas visíveis
na sessão. A v1 não oferece entrega externa nem supressão de respostas.

## Consequences

O servidor executa trabalho periódico e pode consumir tokens, recursos e
aprovações apenas para sessões explicitamente configuradas. O operador pode
pausar ou remover a definição. Um crash na janela entre admissão e persistência
da mensagem pode perder uma execução; a escolha impede duplicação do prompt.
Não há prioridade forte de mensagens humanas durante corrida exata pela
admissão do runner.

## Alternatives Considered

- Daemon separado: rejeitado; contrariaria ADR 0003 e duplicaria o runtime.
- Reuso direto do dispatcher de schedules: rejeitado; ainda é um stub.
- Heartbeat por agente com delivery: adiado até existirem fila de servidor,
  roteador de canais e identidade de owner.

## References

- [Plano heartbeat](../plans/POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md)
- [ADR 0010](./0010-schedules.md)
- [ADR 0017](./0017-global-agent-runtime.md)
