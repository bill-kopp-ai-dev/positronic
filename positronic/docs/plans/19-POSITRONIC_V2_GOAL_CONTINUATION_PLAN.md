# Plano 19 — Revisão e continuação automática de goals no V2

**Planejado.** Integrar o `/goal` existente ao runner V2 e pilotar continuação optante para um objetivo sem trabalho em segundo plano. Contexto e contabilidade de goal no legado já existem. O upstream fornece a referência de revisão ao ficar ocioso e proteção contra estagnação. [OpenCode PR #59437](https://github.com/anomalyco/opencode/pull/59437) · [SHA 8de03239754b](https://github.com/anomalyco/opencode/commit/8de03239754b44d2c7f3ffd6b689020edef9f8b3) · [ADR 0009](../decisions/0009-goals.md)

## Contrato

- Reusar o armazenamento por sessão, estados, limites e evidência estruturada do `Goal.Service`. Definir uma revisão ou token de geração que muda em edição, pausa e troca de goal. Uma decisão obtida para outra revisão perde validade.
- Rodar o revisor em uma fronteira de ociosidade serializada. Dar prioridade a `steer` e `queue` humanos já admitidos. Reavaliar inbox e revisão antes de aplicar a decisão. Se chegar entrada humana durante a revisão, ceder o próximo turno e invalidar a decisão obsoleta.
- Limitar modelo elegível, recorte de histórico, duração, tokens de revisão, iterações e estagnação. Reservar e contabilizar uso de revisão e execução no saldo do mesmo goal, com identidade por operação para contabilizar uma vez. Contabilizar a revisão que foi iniciada mesmo se sua decisão for descartada, conforme uso observado e política para uso incerto.
- Validar resposta estruturada do revisor. Continuar com uma entrada interna identificada, pausar, aguardar ou propor conclusão. Conclusão segue a validação de evidência existente. O revisor não recebe ferramentas. A sessão segue a política efetiva de ferramentas quando executar a continuação.
- O piloto pausa ou aguarda quando houver trabalho em segundo plano e a conclusão depender dele. Após queda, reconciliar a revisão e a intenção já admitida. O trabalho que poderia ter efetuado uma operação exige a política explícita de recuperação do V2. Uma continuação automática do processo anterior só volta a valer pela política definida e observável para esse estado.

## Implementação

1. Definir o contrato de revisão com o adapter Positronic no servidor. Mapear configuração, estado exibido no `/goal`, integração de Context Source e contabilidade legada. Exercitar contexto e consumo no runner V2 antes da revisão.
2. Adicionar o ponto de integração V2 ao coordenador ou runner respeitando a propriedade do drain e a ordem de promoção do inbox. Manter a implementação Positronic atrás da fronteira de serviços do Core. Definir decisão atômica ou condicionada à revisão entre checar prioridade, persistir intenção e admitir continuação.
3. Implementar revisor estruturado com orçamento, histórico delimitado e cancelamento. Registrar revisão, geração, motivo e uso. Se a continuação for aceita, admitir pelo inbox com ID estável por decisão. Usar uma transação quando houver um mesmo store e reconciliar por identidade persistida quando os stores forem distintos.
4. Ligar o opt-in à superfície do goal existente. Exibir revisando, aguardando, pausado ou limitado com motivo. Aplicar interrupção e revogação de forma previsível. Documentar limites, isolamento, recuperação e relação com jobs futuros.

[Serviço do goal](../../../packages/positronic-goal/src/service.ts) · [Store de goal](../../../packages/positronic-goal/src/store.ts) · [Contexto legado](../../../packages/opencode/src/session/system.ts) · [Runner V2](../../../packages/core/src/session/runner/llm.ts) · [Coordenador](../../../packages/core/src/session/run-coordinator.ts)

## Verificação e recuperação

- Cobrir cada decisão, evidência inválida, orçamento esgotado, resposta inválida, repetição sem progresso e modelo indisponível. Provar que o contexto atualizado e o uso chegam à sessão certa e que revisão descartada tem contabilidade coerente.
- Exercitar steer e queue antes e durante revisão, edição, pausa, interrupção e chamadas concorrentes de retomada. Simular queda entre decisão e admissão e durante um turno com ferramenta. Contar entradas e efeitos na fixture para comprovar reconciliação e ausência de replay cego.
- Rodar testes focados de goals, runner, histórico e inbox. Medir custo e latência com histórico longo. Desativar a continuação, preservar objetivo, saldo e recibos e confirmar que a retomada manual volta a operar.

## Registro de execução

Pendente. Registrar política de revisão e reinício, consumo de fixture, competição com entrada humana e fluxo do operador.
