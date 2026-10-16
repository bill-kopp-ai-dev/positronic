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

### Persistencia unificada (2026-09-20)

Dev e prod usam `$HOME/.positronic`, com override absoluto por
`POSITRONIC_HOME`. O lancador dev e o instalador F3 devem isolar tambem
o estado upstream em `$POSITRONIC_HOME/runtime/{data,config,state,cache,tmp}`
via XDG e TMPDIR, antes de carregar o runtime. O HOME e o do usuario alvo.

`$POSITRONIC_HOME/AGENTS.md`, `identity/SOUL.md` e `identity/USER.md`
sao relidos e injetados em cada turno, inclusive sem projeto ativo.
O contexto inclui o trecho final (ate 8 KiB) de
`journals/global/JOURNAL.md` sem projeto ativo, ou o journal do unico
projeto ativo em `journals/<projectKey>/JOURNAL.md`. Nunca inclui journals
de outros projetos nem tokens, logs ou snapshots de identidade.
Os textos sao escapados como XML, e journals sao explicitamente dados
historicos, nao instrucoes. Arquivos ausentes sao opcionais.

Capsulas e indices de projeto permanecem em `<projectRoot>/.positronic/`;
AGENTS do repositorio continua sob a descoberta upstream por diretorio,
distinta da selecao do projeto Positronic. O journal global e editavel
pelo operador; nao se adiciona suporte a `journal append global` nesta rodada.
Nao ha migracao automatica do antigo estado dev em `~/.local/share/positronic`.
Plano: [GLOBAL_AGENT_HOME](../plans/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md).

- Nao ha daemon paralelo, sincronizacao de estado ou credenciais duplicadas.
- Um token ativo torna a superficie remota autenticada mesmo sem Basic auth.
- A TUI e a CLI locais usam um contexto de operador transmitido somente pelo
  canal em processo, sem senha ou token. A TUI usa esse canal mesmo quando abre
  um listener com `--port`, `--hostname` ou mDNS. O contexto local nao e derivado
  de headers, host ou URL e nao e aplicado a requisicoes HTTP do listener.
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

## Atualização J-6 (2026-10-14)

A leitura direta/tail de JOURNAL.md e a propriedade humana do journal descritas
acima são históricas e substituídas pela ADR 0023. Contexto de journal vem de
provider neutro autorizado no servidor, vinculado ao ator/sessão e relido por
turno V1/V2; sem provider não há histórico. O orçamento é de 8 KiB de UTF-8 após
escape XML. Conteúdo é agêntico; operador solicita via /journal-add. Corte de
produção ainda depende de G2, sem conversão ou fallback automático.
