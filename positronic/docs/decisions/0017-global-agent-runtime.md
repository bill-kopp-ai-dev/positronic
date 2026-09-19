# ADR 0017 — Global Agent runtime remoto (`@positronic/global-agent`)

- **Status:** Accepted
- **Date:** 2026-09-19
- **Phase:** F2.6
- **Deciders:** operador + agente
- **Companions:** ADR 0003, ADR 0006, ADR 0012

## Context

O skeleton do Global Agent ja injeta SOUL.md, USER.md e metadados de projetos a
cada turno. F2.6 precisa tornar essa mesma identidade acessivel para clientes
remotos sem introduzir um segundo daemon ou expor a instancia `opencode serve`
sem controle de acesso.

## Decision

`opencode serve` continua a autoridade unica para TUI, Web e clientes mobile.
Os clientes usam as rotas HTTP/SSE e o ticket de PTY existentes; o ticket e
emitido por uma requisicao autenticada e nenhum bearer token reutilizavel entra
na URL de WebSocket.

Tokens sao criados, listados e revogados localmente por `opencode token`. O
segredo e mostrado apenas na criacao. O registro em
`$POSITRONIC_HOME/identity/tokens.json` guarda apenas SHA-256, metadados e
revogacao. Uma janela fixa limita cada token a 120 requisicoes por minuto.
Cada tentativa bearer registra somente metadados em
`$POSITRONIC_HOME/logs/audit.jsonl`.

`SOUL.md` continua sendo relido a cada provider turn, portanto uma modificacao
no arquivo e aplicada na proxima interacao sem reiniciar o servidor. A edicao
pela superficie de operador salva a versao anterior em
`$POSITRONIC_HOME/identity/versions/` antes da substituicao atomica.
Uma extensao location-scoped do System Context V2 registra esse payload no
`opencode serve`; uma mudanca vira update duravel antes do proximo turno do
provider, sem repetir os outros contextos de sistema.

As capabilities `agent.identity.read` e `agent.identity.edit` pertencem ao
namespace `experimental.positronic.agent.*`; a segunda permanece operator-only.

## Consequences

- Nao ha daemon paralelo, sincronizacao de estado ou credenciais duplicadas.
- Um token ativo torna a superficie remota autenticada mesmo sem Basic auth.
- Rate limits sao deliberadamente locais ao processo e reiniciam com o servidor.
- O Web UI herdado permanece utilizavel e PWA-ready quando servido por HTTPS;
  F2.7 adiciona a rota TUI `/agent`.

## Alternatives Considered

- JWT autoassinado: rejeitado por exigir rotacao, expiracao e revogacao mais
  complexas que o deployment single-operator precisa.
- Armazenar tokens em texto: rejeitado; um backup de estado nao deve conceder
  acesso remoto.
- Watcher como fonte de contexto: rejeitado; releitura em cada turno ja oferece
  hot reload deterministico sem um segundo loop ou estado stale.
- Daemon `positronicd`: rejeitado por ADR 0003.

## References

- ADR 0003
- ADR 0006
- ADR 0012
- Plano F2, secao F2.6
