# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa como direção do agente; MCPs gerenciados e Percival continuam em Docker. A [ADR 0001](../decisions/0001-fork-strategy.md) rege a incorporação seletiva de mudanças OpenCode. Resultados em checkout, fixture e release instalada têm escopos distintos; identifique a implantação antes de operá-la.

## Trabalho ativo

| Plano | Escopo e estado |
|---|---|
| [5 — F6 catálogo e gestão MCP](05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Catálogo local pinado e gestão MCP. A qualificação nativa e as lacunas de integração têm evidências e limites nos planos arquivados. |
| [6 — Skill Docker/MCP](06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir orientação operacional depois da qualificação dos fluxos que ela descreve. |

A numeração expressa precedência recomendada quando há dependência; trabalho independente pode avançar. O escopo e as dependências efetivas estão em cada plano. A existência de uma build ou instalador não prova qualificação geral ou estado de um deployment.

## Implementações planejadas a partir da avaliação OpenCode

Os planos 15–25 detalham o recorte Positronic do [relatório de 25 de novembro](../reports/POSITRONIC_OPENCODE_FEATURE_EVALUATION_2026-11-25.md), incluindo a avaliação complementar da TUI. A coluna de dependências indica o que precisa estar demonstrado antes da integração. Cada plano mantém seu próprio registro de execução.

| Plano | Primeira entrega | Dependência |
| --- | --- | --- |
| [15 — Instruções persistentes](15-POSITRONIC_PLUGIN_SESSION_INSTRUCTIONS_PLAN.md) | Um plugin atualiza instruções para a próxima chamada V2 | Contexto V2 existente |
| [16 — Agenda e destinos V2](16-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) | Um horário entrega a uma sessão V2 do mesmo projeto | Admissão V2 existente. O destino em sessão filha usa o Plano 22 |
| [17 — Negociação MCP](17-POSITRONIC_MCP_PROTOCOL_NEGOTIATION_PLAN.md) | Negociação optante por servidor e fallback legado | Pode avançar em paralelo com 16. Reusa evidência aplicável do Plano 5 |
| [18 — Eventos MCP push](18-POSITRONIC_MCP_PUSH_EVENTS_PLAN.md) | Um produtor e um evento entregam a uma sessão V2 | 16 para entrega e autorização, 17 para a conexão usada pelo produtor |
| [19 — Continuação de goals](19-POSITRONIC_V2_GOAL_CONTINUATION_PLAN.md) | Um goal optante continua após revisão com orçamento | Integração do goal existente ao V2. O piloto roda sem jobs |
| [20 — Shell após a espera interativa](20-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md) | Um build ou teste longo continua sob supervisão | Processo e permissões V2 existentes |
| [21 — Comandos fixos agendados](21-POSITRONIC_SCHEDULE_FIXED_SHELL_PLAN.md) | Um comando aprovado roda no horário sem chamada ao modelo | 20 para supervisão e 16 para o contrato de recibos |
| [22 — Subagentes V2 em segundo plano](22-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md) | Uma filha reporta ao pai com vínculo e cancelamento | Inbox V2 existente. O piloto de delegação disponibiliza o vínculo para a etapa final de 16 |
| [23 — Ações restritas em Code Mode](23-POSITRONIC_SCHEDULE_CODE_MODE_PLAN.md) | Um script aprovado filtra eventos com execução limitada | 18 fornece o caso de uso e o caminho de entrega |
| [24 — Compactação antecipada](24-POSITRONIC_V2_BACKGROUND_COMPACTION_PLAN.md) | Sumarização antecipada optante com comparação sob carga | Baseline desde o início, em paralelo. Verificar interação com 15 e carga representativa das demais features |
| [25 — Melhorias da TUI](25-POSITRONIC_TUI_IMPROVEMENTS_PLAN.md) | Rascunho, rolagem e permissões na sessão filha. Depois, histórico expansível optante | Primeiras entregas independentes. O painel usa 16, 20 e 22, com Code Mode condicionado a 23. Abas dependem de medição da retenção |

### Contratos e verificações em comum

- Usar `opencode serve` como autoridade. Em cada piloto V2, demonstrar o fluxo pelo endpoint ou consumidor de produto selecionado e identificar o runner que realmente executou. Planejar a ligação ao cliente quando a superfície atual usar a sessão legada.
- Seguir a [ADR 0001](../decisions/0001-fork-strategy.md) na incorporação por SHA. Registrar origem, ensaio isolado e adaptação. Para fontes incorporadas, regenerar e verificar o catálogo e associar a ADR da família. Preservar identidade Effect e domínio do lockfile.
- Usar Bun 1.4.2. Rodar testes e `bun typecheck` dos packages afetados a partir dos diretórios respectivos. Rodar a verificação de arquitetura quando o delta afetar fontes incorporadas, catálogo ou fronteiras. Após mudança pública de Protocol ou Server HttpApi, executar `bun run generate` em `packages/client`. Para mudança na API legada, regenerar pelo `./packages/sdk/js/script/build.ts`.
- Usar fixtures isoladas e efeitos observáveis inofensivos para testar falhas, retries e concorrência. Registrar o que foi comprovado no checkout, em fixture e, quando a instalação estiver no escopo, na release nativa identificada. Aplicar o procedimento do AGENTS.md para substituir uma release e reabrir a TUI nos fluxos afetados.
- Nos planos abaixo, os estados e nomes de interfaces ainda em desenho descrevem comportamento esperado. Fechar seus schemas e ADRs no plano que possui o contrato, mantendo compatibilidade com dados existentes.

## Encerramentos e limites

- [Plano 14 — Organização do repositório](closed/14-POSITRONIC_REPOSITORY_ORGANIZATION_PLAN.md): concluído em 2026-11-25 no checkout. A triagem e o mapa de consumidores permanecem como referência; decisões de suporte, traduções, publicação e remoções adiadas estão registradas no plano. O arquivo está arquivado em closed.
- [Plano 13 — issues 0029 e 0048](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução): encerrado por Bill em 2026-11-25, junto com as issues. O diagnóstico e a recuperação do registry e os fluxos de colagem têm evidência no registro. A limitação de renderização de mensagens históricas sem `time.completed` foi aceita; não é declarada corrigida ou qualificada. A release nativa e os resultados da TUI são identificados nesse registro.
- [Planos 1](closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md), [2](closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md), [3](closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md), [4](closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md) e [8](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md): encerrados administrativamente em 2026-11-24 por Bill. Preservam lacunas de estabilização, memória, qualificação nativa, distribuição e IaC; encerramento não comprova conclusão técnica. A issue 0037 e seus limites são identificados no Plano 2. A integração nativa e a continuidade da ponte, relevantes aos Planos 5 e 6, devem usar essas evidências sem presumir qualificação geral.
- [Plano 10 — Agent Stats](closed/10-POSITRONIC_AGENT_STATS_TUI_PLAN.md): encerrado administrativamente em 2026-11-24; uso prolongado e custo permanecem sem qualificação conclusiva.
- [Plano 11 — issues 0043 e 0044](closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md) e [Plano 12 — issues 0045–0047](closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md): encerrados com evidência no checkout, fixture e release nativa identificada nos registros. O Plano 12 preserva limites do compositor e do heartbeat.
- [Plano 7 — issue 0041](closed/07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) e [Plano 9 — issue 0042](closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md): encerrados com resultados e limites próprios registrados.

## Arquivo e operação

- [closed/](closed/): planos concluídos ou encerrados no escopo documentado. [deprecated/](deprecated/): planos substituídos; consultar o destino indicado no registro.
- [Runbook P6](../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md): recuperação de instalação Docker P6 quando aplicável. Para escolher procedimentos, identifique primeiro a instalação e use o [índice de operação](../README.md#operar-e-recuperar).
- [Planos e evidências em `docs/` da raiz](../../../docs/): registros adicionais, incluindo Stage-2 e a migração OCI de 2026-11-05.

## Princípio de execução

Bill é o único responsável pelas decisões. Uma instrução explícita autoriza seu escopo sem aceite adicional por etapa. Registre resultados e limitações no plano ativo, reusando evidência válida e executando checks proporcionais. Preserve dados, credenciais, ownership e recuperação; instalação, publicação e mutações operacionais exigem autorização no seu escopo.
