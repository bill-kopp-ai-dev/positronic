# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa do agente como direção; implementação, instalação e qualificação ainda estão pendentes. MCPs e Percival continuam em Docker. A instalação Docker existente permanece operacional até uma transição autorizada; a estratégia IaC específica do agente será revista após a refatoração.

## Planos ativos

| Plano | Escopo e estado |
|---|---|
| [F5 — release e operação nativa](./POSITRONIC_F5_0_EXECUTION_PLAN.md) | Planejamento da instalação, distribuição, transição, operação e recuperação nativas. |
| [F6 — catálogo e gestão MCP](./POSITRONIC_F6_0_EXECUTION_PLAN.md) | Planejamento da integração nativa com MCPs Docker, incluindo reconexão e recuperação. |
| [Issues 0037–0040 — estabilização funcional](./POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) | Correções funcionais e qualificação pendentes; antecede o plano de memória. |
| [Issue 0037 — diagnóstico de memória](./POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | Diagnóstico causal e correção pendentes; OOM histórico não foi atribuído a uma causa. |
| [Skill Docker/MCP](./POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualização e distribuição da skill para o agente nativo pendentes. |

F5 coordena a release e a transição; F6 trata da integração MCP. Os planos por issue e capability preservam escopos próprios e alimentam essas fases. A existência de build ou instalador nativo no checkout não comprova que a transição esteja pronta.

## Arquivo e operação

- [closed](./closed/): planos concluídos ou encerrados no escopo e ambiente documentados; os planos 0035/0036 e VCS foram encerrados administrativamente com pendências transferidas a F5. A conclusão histórica não comprova qualificação nativa.
- [deprecated](./deprecated/): planos substituídos, com histórico preservado. O plano 0035 foi consolidado no de 0036; suas issues continuam abertas. As pendências MCP do plano de reconexão foram incorporadas a F6 e o diagnóstico causal ao plano de memória.
- [Runbook de recuperação P6](../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md): procedimento para a instalação Docker P6 existente, quando aplicável; não é um plano ativo nem um procedimento de rollback nativo.

Ao criar ou atualizar um plano, identifique escopo, evidência, pendências, critérios de conclusão e dependências. Registre os resultados técnicos no plano ativo, mantenha os caminhos de testes aplicáveis e diferencie fixtures, código no checkout e release efetivamente instalada. Não reabra decisões já tomadas pelo owner nem trate evidência histórica como prova de implantação atual.
