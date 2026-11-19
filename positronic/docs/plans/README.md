# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa do agente como direção; a instalação local em testes usa o agente nativo e a qualificação continua aberta. MCPs e Percival continuam em Docker; a estratégia IaC específica do agente será revista após a refatoração.

## Planos ativos

| Ordem | Plano | Escopo e estado |
|---:|---|---|
| Prioridade máxima | [Issue 0041 — restaurar o chat da TUI nativa](./07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) | Diagnóstico, correção e validação na release instalada. Começar por este plano. |
| 1 | [Issues 0037–0040 — estabilização funcional](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) | Candidata E6 em fixture, incluindo a base dos comandos de projeto. E5, E7 e a lacuna de histórico V2 identificada na revisão seguem no Plano 3. |
| 2 | [Issue 0037 — diagnóstico de memória](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | M0–M3 concluídas em fixture nativa sem alteração de código. Causa histórica indeterminada e verificação instalada pendente. |
| 3 | [Refatoração do runtime nativo](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) | Etapas 1–5 concluídas. O agente nativo está ativo em testes. A qualificação local segue aberta, com chat no Plano 7 e memória no Plano 2. |
| 4 | [F5 — release e operação nativa](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md) | Distribuição geral, suporte, operação e plataformas além da qualificação local do plano 3. |
| 5 | [F6 — catálogo e gestão MCP](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Reavaliar e implementar catálogo e capacidades novas de gestão MCP; integração nativa pertence ao plano 3. |
| 6 | [Skill Docker/MCP](./06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir a orientação operacional depois que os fluxos nativos de Docker/MCP estiverem comprovados. |

## Sequência recomendada

Executar primeiro o [Plano 7](./07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md), prioridade máxima por decisão de Bill. A sequência abaixo organiza os demais planos.

1. **Estabilização funcional.** Reusar a candidata E6 e suas regressões para os caminhos cobertos. A verificação instalada usa a evidência do Plano 3.
2. **Memória.** Reusar M0–M3 como referência para medir o delta do perfil final. A investigação volta aos mecanismos relevantes se o deployment nativo apresentar pressão ou crescimento sustentado.
3. **Runtime nativo.** Consolidar release, instalação, supervisão, MCP/ponte host e retorno em ambiente isolado. Verificar o deployment após o corte autorizado.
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
