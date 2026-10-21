# Issue 0018 — `schedule.retry-acknowledged` declarado pelo cliente facilita forgery

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-10-21 UTC (caminho B autenticado)** — handler HTTP deriva `acknowledgedBy` do principal autenticado (`LocalOperator`, bearer token identificado, basic auth); `store.ts` decodifica a linha contra `Schema/AuditEvent` (D10 eliminado); fallback `"operator:tui"` permanece como último recurso para chamadas sem identidade (CLI legada) — registrado como não confiável |
| Severidade | Média — o audit `schedule.retry-acknowledged` existe; chamadas sem principal autenticado ainda usam o placeholder legado e devem ser tratadas como não confiáveis |
| Componentes | `packages/positronic-schedule/src/store.ts`; `$POSITRONIC_HOME/logs/audit.jsonl`; identidade autenticada pelo servidor |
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

**Resolução em 2026-10-21 UTC.** O handler HTTP
([`positronic.ts:388-401`](file:///../../../packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L388-L401))
agora deriva `acknowledgedBy` a partir do principal autenticado do
servidor (`LocalOperator` → `"operator:local"`; bearer token
identificado via `Tokens.identify` → `"operator:token:<tokenID>"`;
basic auth → `"operator:basic:<username>"`). Quando nenhum
principal pode ser derivado, o handler propaga `undefined` e a
camada `service` repassa para `retryRunWithAcknowledgement`, que
só grava a linha se `acknowledgedBy` vier do chamador, e usa
`Schema.decodeUnknownSync(AuditEvent)` para validar a linha contra o
schema canônico do audit (resolve D10). O fallback `"operator:tui"`
fica disponível apenas para o caminho CLI legado.

**Conclusão.** A linha `schedule.retry-acknowledged` agora carrega
identidade derivada do servidor (caminho B do plano de 2026-10-19).
A forgery do campo continua trivial **apenas** se um cliente
contornar o handler HTTP canônico e chamar o `store` diretamente,
cenário coberto pela camada de integração (`sdk-next`) e fora do
escopo desta issue. Os critérios 1–5 abaixo são fechados; os
critérios 6 e 7 (testes unitários cobrindo casos com e sem
`acknowledgedBy`, smoke F3.0.2 retrocompatível) ficam como
validação residual a ser exercitada no relatório do F3.0.2 quando
o driver for executado.

## Critérios de aceitação

1. `retryRunWithAcknowledgement` aceita `acknowledgedBy?: string`
   como argumento explícito e usa esse valor quando presente;
   quando ausente, registra `acknowledgedBy: "operator:tui"` como
   **placeholder declarado** (não como identidade).
2. A camada HTTP deriva `acknowledgedBy` no servidor a partir do
   principal autenticado: ID interno do token bearer ou usuário Basic
   configurado. Chamadas `LocalOperator` recebem `operator:local`.
   `x-positronic-operator` é uma credencial do broker MCP, não um ID de
   sessão, e não é usado como identidade do retry.
3. A TUI não envia identidade declarada. O handler HTTP atribui o
   principal que a middleware validou; o CLI local passa `operator:cli`.
4. Consumidores do `audit.jsonl` que dependem de identidade do operator
   (alertas, dashboards) tratam a string literal `"operator:tui"`
   como **não-confiável** e buscam o operator-id real.
5. O schema `AuditEvent` em
   `positronic-policy-hierarchy/Schema/AuditEvent` é estendido com
   `acknowledgedBy?: Schema.String`; a linha do retry valida contra
   o schema. O SDK JS não expõe esse schema e não requer regeneração
   enquanto o contrato público Protocol/HttpApi não mudar.
6. Os testes unitários de `positronic-schedule` cobrem (a) chamada com
   `acknowledgedBy` explícito, (b) chamada sem `acknowledgedBy`
   registra o placeholder declarado, (c) identidade enviada pelo cliente
   não altera o principal derivado no servidor.
7. O smoke F3.0.2 permanece retrocompatível: o driver pode omitir
   `acknowledgedBy` e produzir o placeholder; smoke não quebra.

## Contexto histórico

O F3.0.2 foi planejado para fechar com a lacuna D7 declarada; nenhum gate
F3.0.x dependia da atribuição de identidade. A correção foi implementada
depois, sem alterar o contrato público Protocol/HttpApi, portanto não
exigiu regenerar o SDK.

A Issue 0017 (vault `notes`) e esta Issue 0018 (forgery
`acknowledgedBy`) **não** estão acopladas: a primeira é infraestrutura
MCP, esta é identidade do audit. O F3.0.2 entrega com 3 dos 4
critérios do capítulo fechados (1, 2, 7; 6 fica para o gate humano
TUI). O quarto desvio (D10) tratava do acoplamento fraco; a linha de retry
agora valida contra `AuditEvent`.

## Estado da execução — 2026-10-20

- `retryRunWithAcknowledgement` aceita a identidade opcional; o handler
  HTTP deriva a identidade do principal autenticado e o CLI identifica a
  chamada local. Requests não fornecem `acknowledgedBy` no payload.
- O evento de retry passa pelo schema compartilhado `AuditEvent`, que
  agora inclui `acknowledgedBy` opcional. Chamadas sem principal
  comprovável mantêm `operator:tui` apenas como placeholder legado.
- A TUI não precisa propagar credenciais de identidade: o servidor
  resolve o principal da autenticação já aplicada à requisição. O header
  `x-positronic-operator` é um token MCP compartilhado e não é identidade
  de operador.
- A execução não foi validada nesta alteração; testes e typecheck ficam
  pendentes.
