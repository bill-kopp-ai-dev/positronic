# Plano 19 — Delegação V2 e subagentes em segundo plano

**PRIORITÁRIO.** Implementar a delegação que falta no catálogo V2 e pilotar uma sessão filha em segundo plano. O pai recebe um handle cedo e tem como consultar, aguardar e cancelar. O legado já implementa `task`, derivação de permissões e limite de profundidade. O upstream separou o retorno imediato do reporte ao ficar ocioso e corrigiu a classificação pelo trabalho que ainda estava em andamento. [OpenCode PR #63382](https://github.com/anomalyco/opencode/pull/63382) · [SHA 66e2fb94b148](https://github.com/anomalyco/opencode/commit/66e2fb94b1481bae3884df36e590cb2f3edef86b) · [Correção 46b7916ab7b5](https://github.com/anomalyco/opencode/commit/46b7916ab7b5820e97dfb7b8bfe7a6ed94962b50)

O piloto cria uma filha a partir de uma sessão V2 e a executa pelo coordenador por Session ID. A agenda consome o vínculo depois de qualificado. O supervisor de shell pode servir de referência para consulta e status. A sessão filha tem ciclo de vida próprio, administrado pelo coordenador V2. [Plano 15 — Agenda](15-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) · [Plano 17 — Shell](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md)

## Análise de relevância e prioridade

A delegação em segundo plano dá paralelismo a tarefas independentes. Uma sessão filha pode explorar, revisar ou executar trabalho enquanto a sessão pai avança em outra frente. O pai recebe um handle para consultar, aguardar ou cancelar e pode consumir o resultado durável no momento adequado.

O legado já oferece `task`, permissões derivadas e limite de profundidade, mas a delegação ainda falta no catálogo V2. `BackgroundJob` sozinho não fornece o vínculo durável entre pai, intenção e filha nem a recuperação necessária. A implementação é, portanto, uma capacidade nova no runtime V2, não apenas a exposição de uma opção existente.

O custo inclui persistência idempotente do vínculo, coordenação das sessões, controle de concorrência e profundidade, derivação e interseção de permissões, entrega pelo inbox e lifecycle após interrupção ou restart. A filha não pode receber autoridade maior que a delegada pelo pai e a política atual; progresso frequente não deve iniciar turnos em cascata. No modo optante, a filha pode continuar após a interrupção do pai, mas deve permanecer observável e cancelável. Trabalho de resultado incerto após restart não pode ser reiniciado automaticamente.

**Prioridade recomendada:** prioritário pelo ganho de paralelismo e eficiência do agente. Começar com um piloto limitado, identidade estável por intenção, limites conservadores de profundidade e concorrência, permissões derivadas e entrega terminal única ao pai. Reutilizar do Plano 17 somente os contratos de observação e conclusão que se ajustem ao lifecycle próprio das sessões filhas.

## Contrato

- Persistir relação entre parent Session ID, operação de delegação e child Session ID, com Location, proveniência e permissões derivadas. A mesma intenção cria ou adota a mesma filha. Conflito de payload, agente ou placement exige nova intenção.
- Restringir agentes elegíveis, limitar profundidade e concorrência e aplicar a interseção entre autoridade delegável do pai e política atual da filha. Determinar a cada ação quais permissões ainda valem, inclusive após revogação. Autorizações do pai para operações específicas só passam quando o contrato de delegação as inclui explicitamente. Para o destino agendado, o Plano 15 fornece a revisão e o escopo de origem.
- Diferenciar progresso, ociosidade com trabalho pendente, conclusão, cancelamento e incerteza com estado estruturado. Publicar o resultado terminal com identidade durável e entregar uma vez ao pai como resultado de delegação com proveniência. No piloto, o reporte fica consultável e pode ser consumido pelo pai no próximo turno. A entrega por inbox usa uma origem interna e `resume: false` quando a superfície admitir sem acordar a sessão. Se o inbox ainda não representar essa origem, usar consulta ao registro até existir um contrato adequado. Progresso e conclusão ficam disponíveis sem iniciar automaticamente outro turno.
- No modo optante, interromper o pai preserva a execução da filha até stop explícito ou parada do serviço. Cancelamento por filha verifica vínculo. Definir espera com prazo para consumidores que dependem do resultado. A espera observa o registro ou a execução da filha, que deve poder concluir mesmo enquanto o drain do pai espera para receber o resultado.
- Após restart, reconciliar relação, resultado e entrega já admitida sem reiniciar execução de resultado incerto. Tratar encerramento da filha, exclusão e desligamento do pai no contrato de lifecycle e retenção.

## Implementação

1. Especificar e testar o vínculo durável e os modos aguardar e retornar handle. Revisar o mecanismo legado de grants, aplicar a fronteira de permissões V2 e documentar a decisão de ownership no domínio de sessão.
2. Implementar a ferramenta e o serviço de delegação com criação ou adoção idempotente da filha e admissão do primeiro prompt. Executar pelo coordenador por Session ID e conservar os escopos Location e processo do V2.
3. Publicar progresso e registro terminal com ID de entrega próprio. Reconciliar relatório gravado e consumo pelo pai após interrupções. Quando houver admissão no inbox, reconciliá-la pelo ID original. Tratar texto da saída da filha como conteúdo de ferramenta com proveniência. O modo síncrono e o assíncrono referenciam o mesmo resultado.
4. Ligar observação e cancelamento à superfície V2 escolhida e qualificar o vínculo independentemente da agenda. Registrar política de modo optante e critérios para avaliar o padrão. A integração e a prova do destino agendado entram na segunda entrega do Plano 15.

[Task legado](../../../packages/opencode/src/tool/task.ts) · [Permissões delegadas](../../../packages/opencode/src/agent/subagent-permissions.ts) · [Registry V2](../../../packages/core/src/tool/builtins.ts) · [Coordenador V2](../../../packages/core/src/session/run-coordinator.ts)

## Verificação e recuperação

- Exercitar pai ocupado, interrupção do pai, cancelamento individual, filha ociosa com pendências, resultado que cita texto de progresso e espera explícita enquanto o pai está ocupado. Conferir profundidade, concorrência, isolamento, grants negados e revogação após criação da filha.
- Interromper após criar a filha e após gravar o resultado ou admitir seu relatório. Verificar uma única filha por intenção, uma conclusão por identidade, observação sem turnos extras e status coerente de trabalho incerto. Qualificar o vínculo por intenção de delegação antes de o Plano 15 utilizá-lo nas agendas.
- Rodar testes de sessão, inbox, coordenador e tool registry afetados. Desativar novas delegações em segundo plano com inspeção e cancelamento preservados. Avaliar retorno antecipado por padrão após regressões dos fluxos que aguardam resposta.

## Registro de execução

Pendente. Registrar semântica de espera, cancelamento, wake, estado após restart e rotas de produto verificadas.
