# Plano 22 — Delegação V2 e subagentes em segundo plano

**Planejado.** Implementar a delegação que falta no catálogo V2 e pilotar uma sessão filha em segundo plano. O pai recebe um handle cedo e tem como consultar, aguardar e cancelar. O legado já implementa `task`, derivação de permissões e limite de profundidade. O upstream separou o retorno imediato do reporte ao ficar ocioso e corrigiu a classificação pelo trabalho que ainda estava em andamento. [OpenCode PR #63382](https://github.com/anomalyco/opencode/pull/63382) · [SHA 66e2fb94b148](https://github.com/anomalyco/opencode/commit/66e2fb94b1481bae3884df36e590cb2f3edef86b) · [Correção 46b7916ab7b5](https://github.com/anomalyco/opencode/commit/46b7916ab7b5820e97dfb7b8bfe7a6ed94962b50)

O [Plano 16](16-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) integra a opção de destino filho quando este vínculo estiver disponível. O [Plano 20](20-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md) oferece contratos de observação e conclusão que podem ser reusados quando compatíveis. A filha executa pelo coordenador V2 de sessões.

## Contrato

- Persistir relação entre parent Session ID, operação de delegação e child Session ID, com Location, proveniência e permissões derivadas. A mesma intenção cria ou adota a mesma filha. Conflito de payload, agente ou placement exige nova intenção.
- Restringir agentes elegíveis, limitar profundidade e concorrência e aplicar a interseção entre autoridade do pai e política atual da filha. Autorizações do pai para operações específicas só passam quando o contrato de delegação as inclui. O destino agendado aplica também a revisão autorizada pelo Plano 16.
- Diferenciar progresso, ociosidade com trabalho pendente, conclusão, cancelamento e incerteza com estado estruturado. Cada atualização tem identidade estável. Entregar conclusão ao pai por inbox conforme a política de wake do piloto. Progresso frequente fica observável sem abrir turnos em cascata.
- No modo optante, interromper o pai preserva a execução da filha até stop explícito ou parada do serviço. Cancelamento por filha verifica vínculo. A espera por resultado precisa ter semântica definida para consumidores que usam a resposta antes de continuar.
- Após restart, reconciliar relação, resultado e entrega já admitida sem reiniciar execução de resultado incerto. Tratar encerramento da filha, exclusão e desligamento do pai no contrato de lifecycle e retenção.

## Implementação

1. Especificar e testar o vínculo durável e os modos aguardar e retornar handle. Revisar o mecanismo legado de grants, aplicar a fronteira de permissões V2 e documentar a decisão de ownership no domínio de sessão.
2. Implementar a ferramenta e o serviço de delegação com criação ou adoção idempotente da filha e admissão do primeiro prompt. Executar pelo coordenador por Session ID e conservar os escopos Location e processo do V2.
3. Publicar estado de progresso e registro terminal com ID de entrega próprio. Consumir pelo inbox do pai sob regras explícitas de fila e wake. Reconciliar relatório gravado, admissão e recibo após interrupções. Tratar texto da saída da filha como conteúdo de ferramenta com proveniência.
4. Ligar observação e cancelamento à superfície V2 escolhida. Integrar o destino de agenda do Plano 16 com o mesmo vínculo e lifecycle. Registrar política de modo optante e critérios para avaliar o padrão.

[Task legado](../../../packages/opencode/src/tool/task.ts) · [Permissões delegadas](../../../packages/opencode/src/agent/subagent-permissions.ts) · [Registry V2](../../../packages/core/src/tool/builtins.ts) · [Coordenador V2](../../../packages/core/src/session/run-coordinator.ts)

## Verificação e recuperação

- Exercitar pai ocupado, interrupção do pai, cancelamento individual, filha ociosa com pendências, resultado que cita texto de progresso, e chamadas que precisam aguardar. Conferir profundidade, concorrência, isolamento e grants negados.
- Interromper após criar a filha e após gravar o resultado ou admitir seu relatório. Verificar uma única filha por intenção, uma conclusão por identidade, ausência de cascatas e status coerente de trabalho incerto. Exercitar vínculo do destino de agenda e retry.
- Rodar testes de sessão, inbox, coordenador e tool registry afetados. Desativar novas delegações em segundo plano com inspeção e cancelamento preservados. Avaliar retorno antecipado por padrão após regressões dos fluxos que aguardam resposta.

## Registro de execução

Pendente. Registrar semântica de espera, cancelamento, wake, estado após restart e rotas de produto verificadas.
