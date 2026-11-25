# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa do agente como direção; a instalação local em testes usa o agente nativo e a qualificação continua aberta. MCPs e Percival continuam em Docker; a estratégia IaC específica do agente será revista após a refatoração.

## Planos ativos

| Ordem | Plano | Escopo e estado |
|---:|---|---|
| — | [Issues 0029 e 0048 — diagnóstico do registry e contrato de colagem](./13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md) | Aberto em 2026-11-24. Plano de execução para encerrar as duas issues que sobraram abertas: diagnóstico nomeado e caminho suportado de recuperação do registry de MCPs gerenciados, snapshot antes de cada mutação, e na TUI a regra de submit que não ressuscita conteúdo colado apagado, o contrato compartilhado de colagem de imagem e a compatibilidade das mensagens antigas sem `time.completed`. Altera código de produto; a qualificação na release instalada depende de autorização. |
| — | [Issues 0045–0047 — lista no projeto, streaming e MCP global](./closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md) | Encerrado em 2026-11-24. A lista `/sessions` segue o diretório do destino visível, o corpo ao vivo deixa de passar pelo markdown em streaming, e um servidor MCP `scope: "global"` passa a uma execução viva compartilhada por holders. O heartbeat global passou de 30 minutos para seis horas. Correção no checkout, em fixture e na release instalada `0.1.0-native.2740b3136177.aa9cb39e1b95`; o contrato de posse do container global está no adendo da ADR 0046. |
| 11 | [Issue 0043 — turno de ferramenta e lista V2](./closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md) | Encerrado em 2026-11-24. Condição inicial reproduzida em fixture, com a ferramenta que não retorna separada da perda de conclusão; correção da ligação de submit da colagem; release `0.1.0-native.2740b3136177.aa9cb39e1b95` instalada na máquina operacional e qualificada com turno real, prompt seguinte admitido, lista de sessões com a sessão V2 acima da atividade mais antiga, reabertura com a parte de ferramenta e permissão V2 respondida na tela. Issue 0043 e issue 0044 encerradas. |
| — | [Issue 0041 — restaurar o chat da TUI nativa](./closed/07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) | E8 concluída; providers do relato e resposta visível qualificados na release instalada. Plano arquivado; a issue mantém os limites registrados sobre a causa histórica de transporte. |
| — | [Issue 0042 — primeiro turno da TUI nativa](./closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md) | Resolvida em fixture e release instalada; arquivada. |
| 1 | [Issues 0037–0040 — estabilização funcional](./closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) | Encerrado administrativamente em 2026-11-24 por decisão de Bill Kopp; critérios e qualificações incompletos permanecem explicitados no plano e nas issues relacionadas. |
| 2 | [Issue 0037 — diagnóstico de memória](./closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | Encerrado administrativamente em 2026-11-24 por decisão de Bill Kopp; causa histórica não determinada e remediação não testada. Issue 0037 continua aberta. |
| 3 | [Refatoração do runtime nativo](./closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) | Encerrado administrativamente em 2026-11-24 por decisão de Bill Kopp; a qualificação e a transição operacional não foram concluídas. ADR 0057 e as instruções de deployment continuam vigentes. |
| 4 | [F5 — release e operação nativa](./closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md) | Encerrado administrativamente em 2026-11-24 por decisão de Bill Kopp; requisitos, lacunas e IaC pendentes estão registrados no plano arquivado. |
| 5 | [F6 — catálogo e gestão MCP](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Reescrito em 2026-11-24 com o DoD reconciliado às ADR 0052/0055/0057: catálogo local pinado por SHA-256, sem endpoint HTTP; gestor no agente nativo, sem executor novo; invariante de que MCPs não recebem o socket do Engine. O índice `pblabs-mcp-index` é público mas tem zero entradas elegíveis e nenhum app declara `positronic`; a superfície de verificação e pedido de atualização ainda não existe. Integração nativa pertence ao plano 3. |
| 6 | [Skill Docker/MCP](./06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir a orientação operacional depois que os fluxos nativos de Docker/MCP estiverem comprovados. |
| 8 | [Refatoração de memória do agente nativo](./closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) | Encerrado administrativamente em 2026-11-24 por decisão de Bill Kopp. A Fase 15 falhou no teto normal; validação prolongada, investigação do excesso e re-medição não foram concluídas. As evidências e limites permanecem no plano arquivado. |
| 10 | [Agent Stats — painel `/agent-stats`](./closed/10-POSITRONIC_AGENT_STATS_TUI_PLAN.md) | Encerrado administrativamente em 2026-11-24 por decisão de Bill Kopp; apresentação instalada, uso prolongado e custo seguem sem qualificação conclusiva. |

## Sequência recomendada

O Plano 13 é o plano de execução das duas issues que sobraram abertas: em
2026-11-24 a auditoria confrontou a 0029, a 0035, a 0036 e a 0048 com o
checkout e com a release nativa instalada
`0.1.0-native.2740b3136177.aa9cb39e1b95`. As issues 0035 e 0036 foram
encerradas com a qualificação dos fluxos de Projects na TUI real. A 0029
continua aberta porque o diagnóstico nomeado e a recuperação suportada de
registry ilegível não existem no código, e a 0048 porque ainda faltam os
fixtures de exclusão de marcador e de colagem de imagem. O Plano 13 trata
dessas duas lacunas em nove etapas: diagnóstico por campo e por servidor,
operação de reparo do registry com backup, snapshot antes de cada mutação, a
regra de submit que não ressuscita o conteúdo colado apagado, o contrato
compartilhado de submit da colagem de imagem, a compatibilidade das mensagens
antigas sem `time.completed`, as fixtures e os checks, a reconciliação
documental com adendo de ADR e catálogo do fork, e a qualificação na release
instalada, que depende de autorização.

O Plano 12 cobre as issues 0045, 0046 e 0047: `/sessions` preso na instância
global, repetição visual do markdown em streaming e um container MCP global
por diretório de cliente. Está encerrado em 2026-11-24: os três defeitos foram
corrigidos no checkout e qualificados na release instalada
`0.1.0-native.2740b3136177.aa9cb39e1b95`, e o heartbeat global passou para
seis horas sem reescrever a sessão interna. A ordenação da lista V2 foi
corrigida e qualificada no Plano 11, encerrado em 2026-11-24: a issue 0043
cumpre os critérios em fixture e na release instalada
`0.1.0-native.2740b3136177.aa9cb39e1b95`, e a issue 0044 encerra com a
permissão V2 apresentada e respondida na tela da máquina. Restam duas
limitações registradas no Plano 12: a coluna do compositor desenha o texto sem
espaços, e o intervalo do heartbeat pode ficar abaixo de seis horas quando o
servidor não está no ar o dia inteiro. A sessão nova da implantação abre sem
provedor selecionado, o que exige escolher um modelo em `/models` antes do
primeiro prompt. As issues 0041 e 0042 têm correções qualificadas na release
e planos arquivados (7 e 9). A Fase 15 do Plano 8 foi encerrada em 2026-11-21
com TUI e retenção aprovadas e o teto normal falhado (três janelas normais de
TUI anexada acima de 1.024 MiB, pico global de 1.044,9 MiB dentro do teto de
1.536 MiB). Não reconstruir o harness nem repetir a comparação com o controle.
A qualificação instalada segue no Plano 3, com a origem do excesso de
1,3–2,0 % sobre o teto normal como próxima ação concreta.

1. **Estabilização funcional.** Reusar a candidata E6 e suas regressões para os caminhos cobertos. A verificação instalada usa a evidência do Plano 3.
2. **Memória.** Executar somente a rodada delimitada da Fase 15 e entregar ao Plano 3 os resultados e as limitações. Reusar M2/M3 só se houver sinal de memória que exija seguimento.
3. **Runtime nativo.** Consolidar release, instalação, supervisão, MCP/ponte host e retorno em ambiente isolado. Verificar o deployment após o corte autorizado.
4. **F5.0.** Completar requisitos de distribuição e operação além da qualificação local do plano 3, reutilizando suas evidências.
5. **F6.0.** Completar catálogo e capacidades novas de gestão MCP; a integração nativa é executada no plano 3.
6. **Skill Docker/MCP.** Distribuir instruções alinhadas aos fluxos efetivamente qualificados.

Os números nos nomes indicam a precedência recomendada, não bloqueiam trabalho independente nem substituem os critérios de cada plano. O plano 3 concentra release local e integração MCP; F5 e F6 tratam suas entregas adicionais. A existência de build ou instalador nativo no checkout não comprova que a transição esteja pronta.

## Arquivo e operação

- [Plano 13 — issues 0029 e 0048](./13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md): diagnóstico e recuperação do registry MCP e contratos de colagem/renderização da TUI.

- [closed](./closed/): planos concluídos ou encerrados no escopo e ambiente documentados; os planos 0035/0036 e VCS foram encerrados administrativamente com pendências transferidas aos planos 1 e 3. A conclusão histórica não comprova qualificação nativa.
- [deprecated](./deprecated/): planos substituídos, com histórico preservado. O plano 0035 foi consolidado no de 0036; as issues 0035 e 0036 foram encerradas em 2026-11-24 pelo ciclo de auditoria. As pendências MCP do plano de reconexão foram incorporadas ao plano 3 e o diagnóstico causal ao plano de memória.
- [Runbook de recuperação P6](../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md): procedimento para a instalação Docker P6 existente, quando aplicável; não é um plano ativo nem um procedimento de rollback nativo.

Ao criar ou atualizar um plano, identifique escopo, evidência, pendências, critérios de conclusão e dependências. Registre os resultados técnicos no plano ativo, mantenha os caminhos de testes aplicáveis e diferencie fixtures, código no checkout e release efetivamente instalada. Não reabra decisões já tomadas pelo owner nem trate evidência histórica como prova de implantação atual.

## Princípio de execução

Bill é o único responsável pelas decisões. Uma instrução explícita autoriza seu escopo sem aceite ou assinatura adicional por etapa. Executar testes proporcionais ao delta e reutilizar resultados válidos; não exigir matrizes exaustivas, observações de duração fixa ou relatórios duplicados por rotina. Registrar no plano ativo apenas resultados, limitações e pendências úteis. Preservar controles de dados, credenciais, ownership e recuperação; instalação, publicação e mudanças operacionais continuam dependentes de autorização em seu escopo.
