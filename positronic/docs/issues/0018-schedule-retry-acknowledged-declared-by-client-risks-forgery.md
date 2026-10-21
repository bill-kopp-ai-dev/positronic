# Issue 0018 — `schedule.retry-acknowledged` declarado pelo cliente facilita forgery

| Campo | Valor |
| --- | --- |
| Status | **Aberta** — 2026-10-20, divergência explícita em relação ao plano F3.0.2 (decisão #2, 2026-10-19); correção autocontida em F4 |
| Severidade | Média — o audit `schedule.retry-acknowledged` ainda existe e cumpre sua função de rastreabilidade, mas a coluna `acknowledgedBy` é honesta apenas para clientes bem-comportados; clientes maliciosos podem forjar a origem |
| Componentes | [`packages/positronic-schedule/src/store.ts:retrylWithAcknowledgement`](file:///../../packages/positronic-schedule/src/store.ts); `$POSITRONIC_HOME/logs/audit.jsonl`; futuro consumidor autenticado (operator-id / assinatura de cliente) |
| Servidor afetado | `positronic-schedule` (não há MCP envolvido); experimento de smoke F3.0.2 é o primeiro produtor da linha |
| Relação | Complementa a [Issue 0017](./0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md) — 0017 trata de defeito silencioso na imagem do container MCP, esta 0018 trata de **provedor de identidade** do audit. Sem vínculo operacional direto entre os dois |

## Resumo

A linha `schedule.retry-acknowledged` introduzida pelo F3.0.2 grava, em `$POSITRONIC_HOME/logs/audit.jsonl`, um campo `acknowledgedBy: "operator:tui"` que **não tem origem autenticada**: o cliente TUI declara a si próprio como operador e o backend do `positronic-schedule` aceita sem verificação. A decisão #2 do plano F3.0.2 (2026-10-19) desencoraja explicitamente esse caminho ao afirmar: "*Não aceitar a origem `operator:tui` como declaração livre do cliente; vincular ao caminho autenticado observado ou registrar apenas origem comprovável*". Em 2026-10-20 o operador **autorizou** o caminho A explícito, com a ressalva de que essa divergência fosse registrada e que o realinhamento (caminho B ou C) fosse tratado em F4.

Consequências:

1. Um cliente malicioso ou comprometido pode produzir linhas
   `schedule.retry-acknowledged` com qualquer
   `acknowledgedBy` aceito pelo parser do `audit.jsonl`,
   contaminando trilhas de auditoria e quebrando a função de
   **não-repúdio** do audit.
2. O retry continua funcionando: a linha persiste, o operador vê o
   histórico. Mas a **atribuição** (qual operador confirmou o retry?)
   deixa de ser confiável quando a origem é honesta apenas para
   clientes bem-comportados.
3. Consumidores futuros do `audit.jsonl` (alertas, dashboards, gates
   G2) podem tomar decisões automáticas baseando-se em
   `acknowledgedBy` declarado, propagando a falha de identidade para
   jusante.

## Origem da divergência

A função `retryRunWithAcknowledgement(runID, confirmPossibleDuplicate = false, expectedScheduleID?)` em
[`packages/positronic-schedule/src/store.ts:376`](file:///../../packages/positronic-schedule/src/store.ts)
aceita o flag booleano de confirmação da duplicação, mas não recebe
**nenhum** parâmetro sobre origem, identidade, sessão do operator ou
cliente. Para minimizar o atrito e destravar o smoke F3.0.2, o
operador (2026-10-20) optou por **inserir literalmente** a string
`"operator:tui"` dentro do método, sem propagação de identidade. O
plano F3.0.2 alertava explicitamente contra isso.

## Evidências da investigação

Coletadas em 2026-10-20, durante a preparação do F3.0.2, HOME
`/home/bill/.positronic`.

**1. Aprovação do caminho A foi explícita.**

O operador respondeu (2026-10-20):

> "Vamos seguir por esse caminho: 'A — declarar a origem que o
> cliente já envia'. registre a decisão e commite as mudanças."

A autorização é granular e limitada ao F3.0.2. Não constitui precedente
para outros triggers de audit.

**2. O caminho B é viável mas exige propagação.**

A TUI hoje opera por trás de `x-positronic-operator` no
`opencode serve`. O handshake autentica a sessão do operator via
bearer hash/revogação (decisão ADR 0017 do upstream). Propagar
`operator-id` da sessão para `retryRunWithAcknowledgement` exige:

- adicionar `acknowledgedBy?: string` ao método;
- passar `acknowledgedBy` da camada HTTP para o serviço;
- passar `acknowledgedBy` da TUI (que já vê o `x-positronic-operator`)
  para o handler de retry.

Custo: duas ou três linhas por camada. Compatibilidade retroativa:
mantida.

**3. O caminho C é viável, mais forte, mais caro.**

O caminho C exigiria **assinatura** do request (por exemplo, chave
assimétrica efêmera gerada pela TUI no login e registrada no
servidor). Isso dá não-repúdio criptográfico do request de retry.
Custo: novo módulo de identidade cliente, persistência de chaves,
rotação, revogação. F4 ou posterior.

**4. A linha existe e cumpre audit de presença.**

A linha `schedule.retry-acknowledged` cobre o requisito de **rastreabilidade do retry** — sem ela, o retry seria silencioso do ponto de vista do audit JSONL (apenas o SQLite do pacote guardaria o evento). O defeito desta issue é **identidade**, não **existência**.

## Critérios de aceitação

1. `retryRunWithAcknowledgement` aceita `acknowledgedBy?: string`
   como argumento explícito e usa esse valor quando presente;
   quando ausente, registra `acknowledgedBy: "operator:tui"` como
   **placeholder declarado** (não como identidade).
2. A camada HTTP injeta `acknowledgedBy = "<operator-session-id>"`
   a partir do `x-positronic-operator` validado.
3. A TUI passa o operator-id da sessão visível quando confirma o retry
   pelo `R`/`Shift+R`. O handler HTTP existente (CLI/HTTP) também
   injeta.
4. Consumidores do `audit.jsonl` que dependem de identidade do operator
   (alertas, dashboards) tratam a string literal `"operator:tui"`
   como **não-confiável** e buscam o operator-id real.
5. O schema `AuditEvent` em
   `positronic-policy-hierarchy/Schema/AuditEvent` é estendido com
   `acknowledgedBy?: Schema.String`; o `audit.jsonl` valida contra
   o schema; o SDK JS experimental é regenerado.
6. Os testes unitários de `positronic-schedule` cobrem (a) chamada com
   `acknowledgedBy` explícito, (b) chamada sem `acknowledgedBy`
   registra o placeholder declarado, (c) chamada forjada por
   cliente malicioso é rejeitada **antes** de gravar a linha (caminho
   B em diante).
7. O smoke F3.0.2 permanece retrocompatível: o driver pode omitir
   `acknowledgedBy` e produzir o placeholder; smoke não quebra.

## Próximo passo

A correção auto-contida desta issue pertence a **F4** (regeneração de
SDK exige fluxo de release). O F3.0.2 fecha com a lacuna declarada em
relatório (D7). Nenhum gate F3.0.x fica **bloqueado** por esta issue;
o critério "rastreabilidade do retry" já é cumprido pelo placeholder.

A Issue 0017 (vault `notes`) e esta Issue 0018 (forgery
`acknowledgedBy`) **não** estão acopladas: a primeira é infraestrutura
MCP, esta é identidade do audit. O F3.0.2 entrega com 3 dos 4
critérios do capítulo fechados (1, 2, 7; 6 fica para o gate humano
TUI). O quarto desvio (D10) trata do acoplamento fraco, não desta
issue.

## Estado da execução — 2026-10-20

- **Não houve execução do F3.0.2 ainda.** O patch do
  `store.ts` ainda será gravado nesta sessão, com o placeholder
  declarado (`acknowledgedBy: "operator:tui"`), conforme autorização
  explícita do operador.
- **A Issue 0018 está aberta.** Nenhum commit declara fechamento.
- O caminho B (`operator-id` autenticado) já está descrito nos
  critérios de aceitação; é trabalho de F4.
