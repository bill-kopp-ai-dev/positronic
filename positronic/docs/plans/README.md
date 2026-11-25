# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa como direção do agente; MCPs gerenciados e Percival continuam em Docker. A [ADR 0001](../decisions/0001-fork-strategy.md) rege a incorporação seletiva de mudanças OpenCode. Resultados em checkout, fixture e release instalada têm escopos distintos; identifique a implantação antes de operá-la.

## Trabalho ativo

| Plano | Escopo e estado |
|---|---|
| [5 — F6 catálogo e gestão MCP](05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Catálogo local pinado e gestão MCP. A qualificação nativa e as lacunas de integração têm evidências e limites nos planos arquivados. |
| [6 — Skill Docker/MCP](06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir orientação operacional depois da qualificação dos fluxos que ela descreve. |

A numeração expressa precedência recomendada quando há dependência; trabalho independente pode avançar. O escopo e as dependências efetivas estão em cada plano. A existência de uma build ou instalador não prova qualificação geral ou estado de um deployment.

## Implementações planejadas a partir da avaliação OpenCode

Os seis planos selecionados a partir do [relatório de 25 de novembro](../reports/POSITRONIC_OPENCODE_FEATURE_EVALUATION_2026-11-25.md) seguem do 15 ao 20, após o Plano 14. A coluna de número anterior permite localizar decisões registradas antes da revisão conjunta.

| Plano atual | Número anterior | Primeira entrega e dependências |
| --- | --- | --- |
| [15 — Agenda e destinos V2](15-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) | 16 | Entrega a sessão V2 existente do mesmo projeto e recibos de agenda. A etapa de destino em sessão filha aguarda o vínculo do Plano 19. |
| [16 — Continuação de goals](16-POSITRONIC_V2_GOAL_CONTINUATION_PLAN.md) | 19 | Contexto e contabilidade do goal no V2, seguidos de revisão optante com orçamento. O piloto usa sessão sem trabalho pendente em segundo plano. |
| [17 — Shell após a espera interativa](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md) | 20 | Um build ou teste longo continua sob supervisão, com consulta, cancelamento e resultado durável. |
| [18 — Comandos fixos agendados](18-POSITRONIC_SCHEDULE_FIXED_SHELL_PLAN.md) | 21 | Um comando aprovado roda no horário sem chamada ao modelo. Depende do contrato de recibos do Plano 15 e do supervisor qualificado no Plano 17. |
| [19 — Subagentes V2 em segundo plano](19-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md) | 22 | Uma filha reporta ao pai com vínculo durável e cancelamento. Depende da base de sessões V2 e pode avançar em paralelo com a fase inicial do Plano 15. |
| [20 — Melhorias da TUI](20-POSITRONIC_TUI_IMPROVEMENTS_PLAN.md) | 25 | Iniciar após a implementação dos Planos 15–19, incluindo o destino em filha. Dentro do plano, começar pelas correções de uso diário. Painel consome APIs existentes e abas dependem de medição de retenção. |

### Ordem de execução e integração

1. Iniciar pelo Plano 15 até entrega à sessão existente. Os Planos 16, 17 e 19 podem progredir em paralelo com essa etapa. Coordenar mudanças na promoção do inbox em 15 e 16 antes de integrar seus pilotos.
2. Implementar o Plano 18 depois dos recibos do Plano 15 e da qualificação do supervisor do Plano 17. Concluir o destino em sessão filha no Plano 15 assim que o Plano 19 entregar e verificar o vínculo durável. Essas duas entregas podem avançar em paralelo.
3. Iniciar o Plano 20 após os cinco anteriores. Qualificar separadamente as correções de interação, o agrupamento, o painel e as abas.

### Contratos e verificações em comum

- Usar `opencode serve` como autoridade. Em cada piloto V2, demonstrar o fluxo pelo endpoint ou consumidor de produto selecionado e identificar o runner que realmente executou. Planejar a ligação ao cliente quando a superfície atual usar a sessão legada.
- Preservar a origem das entradas na admissão, na promoção do inbox e na autorização de ferramentas. O Plano 15 define os recibos de agenda e vincula ocorrências a entradas de sessão. O Plano 16 controla a decisão e o orçamento do goal. O Plano 17 supervisiona o processo e registra seu resultado. O Plano 18 vincula a ocorrência de comando fixo à aprovação e ao processo. O Plano 19 mantém o vínculo entre sessões e a entrega ao pai. A TUI consulta cada fonte pela identidade emitida pelo servidor.
- Distinguir intenção registrada, admissão ou lançamento, término da operação e entrega do resultado. Reconciliar pela identidade original após resposta perdida. A mesma identidade com payload diferente é conflito. Efeitos de resultado incerto ficam disponíveis para revisão e exigem uma base explícita para qualquer nova execução.
- Seguir a [ADR 0001](../decisions/0001-fork-strategy.md) na incorporação por SHA. Registrar origem, ensaio isolado e adaptação. Para fontes incorporadas, regenerar e verificar o catálogo e associar a ADR da família. Preservar identidade Effect e domínio do lockfile.
- Usar Bun 1.4.2. Rodar testes e `bun typecheck` dos packages afetados a partir dos diretórios respectivos. Rodar a verificação de arquitetura quando o delta afetar fontes incorporadas, catálogo ou fronteiras. Após mudança pública de Protocol ou Server HttpApi, executar `bun run generate` em `packages/client`. Para mudança na API legada, regenerar pelo `./packages/sdk/js/script/build.ts`.
- Usar fixtures isoladas e efeitos observáveis inofensivos para testar falhas, retries e concorrência. Registrar o que foi comprovado no checkout, em fixture e, quando a instalação estiver no escopo, na release nativa identificada. Aplicar o procedimento do AGENTS.md para substituir uma release e reabrir a TUI nos fluxos afetados.
- Nos planos abaixo, os estados e nomes de interfaces ainda em desenho descrevem comportamento esperado. Fechar seus schemas e ADRs no plano que possui o contrato, mantendo compatibilidade com dados existentes.

## Encerramentos e limites

- Os candidatos a [instruções persistentes](deprecated/15-POSITRONIC_PLUGIN_SESSION_INSTRUCTIONS_PLAN.md), [negociação MCP](deprecated/17-POSITRONIC_MCP_PROTOCOL_NEGOTIATION_PLAN.md), [eventos MCP push](deprecated/18-POSITRONIC_MCP_PUSH_EVENTS_PLAN.md), [ações agendadas em Code Mode](deprecated/23-POSITRONIC_SCHEDULE_CODE_MODE_PLAN.md) e [compactação antecipada](deprecated/24-POSITRONIC_V2_BACKGROUND_COMPACTION_PLAN.md) foram encerrados por decisão em 2026-11-25. Os arquivos em `deprecated/` mantêm os números históricos da avaliação. Use o título e o diretório para distinguir referências antigas dos planos atuais.
- [Plano 14 — Organização do repositório](closed/14-POSITRONIC_REPOSITORY_ORGANIZATION_PLAN.md): concluído em 2026-11-25 no checkout. A triagem e o mapa de consumidores permanecem como referência; decisões de suporte, traduções, publicação e remoções adiadas estão registradas no plano. O arquivo está arquivado em closed.
- [Plano 13 — issues 0029 e 0048](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução): encerrado por Bill em 2026-11-25, junto com as issues. O diagnóstico e a recuperação do registry e os fluxos de colagem têm evidência no registro. A limitação de renderização de mensagens históricas sem `time.completed` foi aceita; não é declarada corrigida ou qualificada. A release nativa e os resultados da TUI são identificados nesse registro.
- [Planos 1](closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md), [2](closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md), [3](closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md), [4](closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md) e [8](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md): encerrados administrativamente em 2026-11-24 por Bill. Preservam lacunas de estabilização, memória, qualificação nativa, distribuição e IaC; encerramento não comprova conclusão técnica. A issue 0037 e seus limites são identificados no Plano 2. A integração nativa e a continuidade da ponte, relevantes aos Planos 5 e 6, devem usar essas evidências sem presumir qualificação geral.
- [Plano 10 — Agent Stats](closed/10-POSITRONIC_AGENT_STATS_TUI_PLAN.md): encerrado administrativamente em 2026-11-24; uso prolongado e custo permanecem sem qualificação conclusiva.
- [Plano 11 — issues 0043 e 0044](closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md) e [Plano 12 — issues 0045–0047](closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md): encerrados com evidência no checkout, fixture e release nativa identificada nos registros. O Plano 12 preserva limites do compositor e do heartbeat.
- [Plano 7 — issue 0041](closed/07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) e [Plano 9 — issue 0042](closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md): encerrados com resultados e limites próprios registrados.

## Arquivo e operação

- [closed/](closed/) reúne planos concluídos ou encerrados no escopo documentado. [deprecated/](deprecated/) reúne planos substituídos ou descartados por decisão.
- [Runbook P6](../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md): recuperação de instalação Docker P6 quando aplicável. Para escolher procedimentos, identifique primeiro a instalação e use o [índice de operação](../README.md#operar-e-recuperar).
- [Planos e evidências em `docs/` da raiz](../../../docs/): registros adicionais, incluindo Stage-2 e a migração OCI de 2026-11-05.

## Princípio de execução

Bill é o único responsável pelas decisões. Uma instrução explícita autoriza seu escopo sem aceite adicional por etapa. Registre resultados e limitações no plano ativo, reusando evidência válida e executando checks proporcionais. Preserve dados, credenciais, ownership e recuperação; instalação, publicação e mutações operacionais exigem autorização no seu escopo.
