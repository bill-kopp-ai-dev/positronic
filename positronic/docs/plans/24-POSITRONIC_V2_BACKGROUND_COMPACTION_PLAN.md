# Plano 24 — Compactação antecipada no V2

**Planejado.** Medir a compactação V2 atual desde o início da série e pilotar, em paralelo, a pré-geração optante de um resumo antes do limite. O runner atual também tem recuperação por overflow. A aplicação do resumo precisa preservar os pontos de corte e a época de contexto. O [Plano 15](15-POSITRONIC_PLUGIN_SESSION_INSTRUCTIONS_PLAN.md) fornece os casos de mudança de instruções durante a sumarização. [OpenCode PR #64290](https://github.com/anomalyco/opencode/pull/64290) · [SHA edd88bd3fe57](https://github.com/anomalyco/opencode/commit/edd88bd3fe5719d4c49cbeca266ae87efb565b01)

A Fase 15 do Plano 8 mediu três janelas normais acima de 1.024 MiB e pico global abaixo de 1.536 MiB naquela fixture. Reusar as métricas e condições comparáveis. Medir o baseline do checkout candidato e identificar os níveis de concorrência antes de decidir se o padrão pode mudar. [Evidência da Fase 15](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção)

## Contrato

- Um resumo antecipado pendente por sessão e concorrência global limitada. A sumarização usa o modelo elegível, o recorte e o construtor de prompt da compactação V2 onde possível. Respeitar as configurações atuais de desligamento de compactação. Evitar reabrir trabalho descartado repetidamente sob demanda contínua.
- Registrar as referências mínimas à leitura de histórico que produziu a candidata, incluindo âncora e limites da janela, revisão do resumo anterior e identidade de contexto relevante. Mudanças que afetem esse recorte invalidam a candidata. Uma entrada nova fora do recorte só permite reutilização se a verificação provar a preservação do prefixo.
- Validar a candidata sob a mesma autoridade que publica a compactação existente, imediatamente antes de aplicá-la. A aplicação publica um único resumo, mantém o rastro original e reconstrói o request no caminho normal. Ao ficar obsoleta ou indisponível, usar a compactação atual e a recuperação por overflow.
- A candidata é transitória no piloto. Cancelar ou liberar recursos na invalidade, interrupção, exclusão, shutdown e desativação. Após restart, a sessão recupera somente resumos aplicados. Medir uso de provider da candidata inclusive quando ela for descartada.

## Implementação

1. Instrumentar o caminho atual e reproduzir histórias longas representativas em fixture, com uma sessão e carga concorrente. Fixar cenário, modelo, limiar, métrica de latência, orçamento de tokens e limite de memória antes das comparações. Incluir casos em que a compactação é evitada.
2. Separar cálculo de uma candidata e publicação do evento no serviço de compactação existente. Implementar trigger perto do limiar, slot por sessão e limite global. Manter a geração confinada ao escopo apropriado do servidor e liberar histórico e saída assim que possível.
3. Integrar validação e aplicação ao runner em fronteira segura. Cobrir mudança de contexto, revert, novo prompt, compactação concorrente e overflow. Contar candidata iniciada, aplicada, descartada e cancelada, com motivo, tempo e tokens. Usar chaves que não exponham texto de sessão.
4. Expor configuração optante e comparar as versões ligadas e desligadas com os mesmos casos. Registrar p50 e p95 de latência até o primeiro token nos turnos afetados, custo das candidatas, pico de memória da fixture e taxa de reaproveitamento. Documentar o que foi medido com provider de teste e com provider real quando a medição fizer parte do escopo.

[Compactação V2](../../../packages/core/src/session/compaction.ts) · [Runner V2](../../../packages/core/src/session/runner/llm.ts) · [Histórico V2](../../../packages/core/src/session/history.ts) · [Época de contexto](../../../packages/core/src/session/context-epoch.ts)

## Verificação e recuperação

- Exercitar aplicação bem-sucedida, resultado tardio, mudança de âncora, revert, alteração de instruções, overflow e falha ou cancelamento do provider. Conferir o request após a aplicação e que houve no máximo um resumo publicado por fronteira.
- Rodar regressões de compactação, histórico e contexto. Medir pressão e retenção em sessões concorrentes. Seguir optante enquanto a latência, o custo de resumos descartados e o pico de memória não sustentarem a adoção como padrão. Registrar qualquer dependência da remediação de memória separadamente.
- Desativar novas candidatas, cancelar as pendentes e confirmar continuidade com a compactação normal e os resumos já aplicados.

## Registro de execução

Pendente. Registrar workload, baseline, versão, parâmetros, distribuição de latência, tokens, memória e decisão sobre o padrão.
