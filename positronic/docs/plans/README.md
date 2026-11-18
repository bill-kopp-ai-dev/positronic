# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa do agente como direção; implementação, instalação e qualificação ainda estão pendentes. MCPs e Percival continuam em Docker. A instalação Docker existente permanece operacional até uma transição autorizada; a estratégia IaC específica do agente será revista após a refatoração.

## Planos ativos

| Ordem | Plano | Escopo e estado |
|---:|---|---|
| 1 | [Issues 0037–0040 — estabilização funcional](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) | Corrigir contratos funcionais e comandos de projeto em fixtures; estabelece baseline para memória. |
| 2 | [Issue 0037 — diagnóstico de memória](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | Medir e corrigir memória no processo nativo após estabilização funcional; OOM histórico ainda não tem causa atribuída. |
| 3 | [Refatoração do runtime nativo](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) | Build, instalação, supervisão, integração MCP/VCS e ensaio de transição. Prepara a fixture nativa para o plano 2; qualificação final depende dos planos 1–2. |
| 4 | [F5 — release e operação nativa](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md) | Distribuição geral, suporte, operação e plataformas além da qualificação local do plano 3. |
| 5 | [F6 — catálogo e gestão MCP](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Reavaliar e implementar catálogo e capacidades novas de gestão MCP; integração nativa pertence ao plano 3. |
| 6 | [Skill Docker/MCP](./06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir a orientação operacional depois que os fluxos nativos de Docker/MCP estiverem comprovados. |

## Sequência recomendada

1. **Estabilização funcional.** Corrigir as issues funcionais e estabelecer uma candidata reproduzível em fixture; o fechamento instalado usa a evidência do plano 3.
2. **Memória.** Com a candidata funcional e a fixture nativa preparadas, investigar mecanismos, corrigir e qualificar memória. A causa histórica pode permanecer inconclusiva.
3. **Runtime nativo.** Preparar processo nativo para o plano 2; consolidar build, instalação, supervisão, MCP/VCS e retorno em ambiente isolado. A qualificação final aguarda os planos 1–2.
4. **F5.0.** Completar requisitos de distribuição e operação além da qualificação local do plano 3, reutilizando suas evidências.
5. **F6.0.** Completar catálogo e capacidades novas de gestão MCP; a integração nativa é executada no plano 3.
6. **Skill Docker/MCP.** Distribuir instruções alinhadas aos fluxos efetivamente qualificados.

Os números nos nomes indicam a precedência recomendada, não bloqueiam trabalho independente nem substituem os critérios de cada plano. O plano 3 concentra release local e integração MCP; F5 e F6 tratam suas entregas adicionais. A existência de build ou instalador nativo no checkout não comprova que a transição esteja pronta.

## Arquivo e operação

- [closed](./closed/): planos concluídos ou encerrados no escopo e ambiente documentados; os planos 0035/0036 e VCS foram encerrados administrativamente com pendências transferidas aos planos 1 e 3. A conclusão histórica não comprova qualificação nativa.
- [deprecated](./deprecated/): planos substituídos, com histórico preservado. O plano 0035 foi consolidado no de 0036; suas issues continuam abertas. As pendências MCP do plano de reconexão foram incorporadas ao plano 3 e o diagnóstico causal ao plano de memória.
- [Runbook de recuperação P6](../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md): procedimento para a instalação Docker P6 existente, quando aplicável; não é um plano ativo nem um procedimento de rollback nativo.

Ao criar ou atualizar um plano, identifique escopo, evidência, pendências, critérios de conclusão e dependências. Registre os resultados técnicos no plano ativo, mantenha os caminhos de testes aplicáveis e diferencie fixtures, código no checkout e release efetivamente instalada. Não reabra decisões já tomadas pelo owner nem trate evidência histórica como prova de implantação atual.

## Princípio de execução

Bill é o único responsável pelas decisões. Uma instrução explícita autoriza seu escopo sem aceite ou assinatura adicional por etapa. Executar testes proporcionais ao delta e reutilizar resultados válidos; não exigir matrizes exaustivas, observações de duração fixa ou relatórios duplicados por rotina. Registrar no plano ativo apenas resultados, limitações e pendências úteis. Preservar controles de dados, credenciais, ownership e recuperação; instalação, publicação e mudanças operacionais continuam dependentes de autorização em seu escopo.
