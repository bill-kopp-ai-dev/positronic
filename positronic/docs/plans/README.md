# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa do agente como direção; a instalação local em testes usa o agente nativo e a qualificação continua aberta. MCPs e Percival continuam em Docker; a estratégia IaC específica do agente será revista após a refatoração.

## Planos ativos

| Ordem | Plano | Escopo e estado |
|---:|---|---|
| 7 | [Issue 0041 — restaurar o chat da TUI nativa](./07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) | Chat corrigido e qualificado na release nativa instalada, nos limites do registro de E1–E8. |
| 1 | [Issues 0037–0040 — estabilização funcional](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) | Candidata E6 em fixture, incluindo a base dos comandos de projeto. E5 e E7 seguem no Plano 3; a paginação legada e mista de E2 segue na fase 5 do Plano 8. |
| 2 | [Issue 0037 — diagnóstico de memória](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | Evidências de M0–M3 e da observação instalada (§8). `file` dominou o aumento em 20/11, mas sua origem não foi isolada. O seguimento nativo em escala representativa está no Plano 8. |
| 3 | [Refatoração do runtime nativo](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) | Etapas 1–5 concluídas. O agente nativo está ativo em testes. A qualificação local segue aberta, com evidência de chat no Plano 7 e metas de memória no Plano 8. A ordem de boot da unit nativa em relação ao executor permanece pendente. |
| 4 | [F5 — release e operação nativa](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md) | Distribuição geral, suporte, operação e plataformas além da qualificação local do plano 3. |
| 5 | [F6 — catálogo e gestão MCP](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Reavaliar e implementar catálogo e capacidades novas de gestão MCP; integração nativa pertence ao plano 3. |
| 6 | [Skill Docker/MCP](./06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir a orientação operacional depois que os fluxos nativos de Docker/MCP estiverem comprovados. |
| 8 · Prioridade atual | [Refatoração de memória do agente nativo](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) | Fases 0–14 executadas no escopo registrado. Na comparação curta em fixture de 2026-11-21, as medianas caíram de 1.094,5 para 924,2 MiB em `memory.peak` e de 861,6 para 791,2 MiB no pico amostrado. Um ensaio separado isolou a indexação da árvore interna do HOME como fonte de `file`. Na [Fase 15](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção), a Etapa 15.1 foi executada em 2026-11-21 (identidades conferidas, cópias congeladas e validadas dos dois lados, perímetro com pai e subgrupos verificados por unidade, preflight de atribuição aprovado); a qualificação integrada da TUI, a retenção e a meta de uso prolongado seguem em aberto nas Etapas 15.2–15.5. |

## Sequência recomendada

A prioridade atual é executar as Etapas 15.2 a 15.5 do Plano 8 em fixture. A
Etapa 15.1 já preparou os artefatos e provou o perímetro isolado; o Plano 8
reúne os controles de comparação e os limites da evidência; a qualificação
instalada segue no Plano 3.

1. **Estabilização funcional.** Reusar a candidata E6 e suas regressões para os caminhos cobertos. A verificação instalada usa a evidência do Plano 3.
2. **Memória.** Executar as fases restantes do Plano 8, reusar referências equivalentes e a infraestrutura M0–M3 do Plano 2, e entregar a candidata ao Plano 3.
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
