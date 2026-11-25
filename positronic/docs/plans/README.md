# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa como direção do agente; MCPs gerenciados e Percival continuam em Docker. A [ADR 0001](../decisions/0001-fork-strategy.md) rege a incorporação seletiva de mudanças OpenCode. Resultados em checkout, fixture e release instalada têm escopos distintos; identifique a implantação antes de operá-la.

## Trabalho ativo

| Plano | Escopo e estado |
|---|---|
| [5 — F6 catálogo e gestão MCP](05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Catálogo local pinado e gestão MCP. A qualificação nativa e as lacunas de integração têm evidências e limites nos planos arquivados. |
| [6 — Skill Docker/MCP](06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir orientação operacional depois da qualificação dos fluxos que ela descreve. |

A numeração expressa precedência recomendada quando há dependência; trabalho independente pode avançar. O escopo e as dependências efetivas estão em cada plano. A existência de uma build ou instalador não prova qualificação geral ou estado de um deployment.

## Encerramentos e limites

- [Plano 14 — Organização do repositório](14-POSITRONIC_REPOSITORY_ORGANIZATION_PLAN.md): concluído em 2026-11-25 no checkout. A triagem e o mapa de consumidores permanecem como referência; decisões de suporte, traduções, publicação e remoções adiadas estão registradas no plano. O arquivo permanece no caminho original para preservar links existentes.
- [Plano 13 — issues 0029 e 0048](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução): encerrado por Bill em 2026-11-25, junto com as issues. O diagnóstico e a recuperação do registry e os fluxos de colagem têm evidência no registro. A limitação de renderização de mensagens históricas sem `time.completed` foi aceita; não é declarada corrigida ou qualificada. A release nativa e os resultados da TUI são identificados nesse registro.
- [Planos 1](closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md), [2](closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md), [3](closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md), [4](closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md) e [8](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md): encerrados administrativamente em 2026-11-24 por Bill. Preservam lacunas de estabilização, memória, qualificação nativa, distribuição e IaC; encerramento não comprova conclusão técnica. A issue 0037 e seus limites são identificados no Plano 2. A integração nativa e a continuidade da ponte, relevantes aos Planos 5 e 6, devem usar essas evidências sem presumir qualificação geral.
- [Plano 10 — Agent Stats](closed/10-POSITRONIC_AGENT_STATS_TUI_PLAN.md): encerrado administrativamente em 2026-11-24; uso prolongado e custo permanecem sem qualificação conclusiva.
- [Plano 11 — issues 0043 e 0044](closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md) e [Plano 12 — issues 0045–0047](closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md): encerrados com evidência no checkout, fixture e release nativa identificada nos registros. O Plano 12 preserva limites do compositor e do heartbeat.
- [Plano 7 — issue 0041](closed/07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) e [Plano 9 — issue 0042](closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md): encerrados com resultados e limites próprios registrados.

## Arquivo e operação

- [closed/](closed/): planos concluídos ou encerrados no escopo documentado. [deprecated/](deprecated/): planos substituídos; consultar o destino indicado no registro.
- [Runbook P6](../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md): recuperação de instalação Docker P6 quando aplicável. Para escolher procedimentos, identifique primeiro a instalação e use o [índice de operação](../README.md#operar-e-recuperar).
- [Planos e evidências em `docs/` da raiz](../../../docs/): registros adicionais, incluindo Stage-2 e a migração OCI de 2026-11-05.

## Princípio de execução

Bill é o único responsável pelas decisões. Uma instrução explícita autoriza seu escopo sem aceite adicional por etapa. Registre resultados e limitações no plano ativo, reusando evidência válida e executando checks proporcionais. Preserve dados, credenciais, ownership e recuperação; instalação, publicação e mutações operacionais exigem autorização no seu escopo.
