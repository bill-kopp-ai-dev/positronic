# Planos do Positronic

A [ADR 0057](../decisions/0057-native-agent-runtime.md) estabelece execução nativa do agente como direção; a instalação local em testes usa o agente nativo e a qualificação continua aberta. MCPs e Percival continuam em Docker; a estratégia IaC específica do agente será revista após a refatoração.

## Planos ativos

| Ordem | Plano | Escopo e estado |
|---:|---|---|
| 12 | [Issues 0045–0047 — lista no projeto, streaming e MCP global](./12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md) | Aberto em 2026-11-23. A lista `/sessions` segue o diretório do destino visível, o corpo ao vivo deixa de passar pelo markdown em streaming, e um servidor MCP `scope: "global"` passa a uma execução viva compartilhada por holders. A etapa 7 passa o heartbeat global de 30 minutos para seis horas. Correção no checkout e em fixture; a release instalada espera autorização. |
| 11 | [Issue 0043 — turno de ferramenta e lista V2](./11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md) | Etapas 1–5 registradas em 2026-11-22. A release `0.1.0-native.d0d48727a0fd.b8c641b36edc` qualificou o `read` e a reabertura no fixture. As etapas 6–8 publicam o spinner, preenchem a linha do assistente e qualificaram esse padrão num fixture. A release `0.1.0-native.fc28a14c09b5.2dcf5b2f17ec` está instalada para testes da TUI. A release anterior `0.1.0-native.9ed9e1cbef36.b530090b22e8` fechou a instalação operacional da etapa 8. A etapa 9 traduz `permission.v2.asked` para a tela de permissão que a TUI já desenha e responde no endpoint da sessão. O turno preso de 2026-11-22 não foi reenviado. |
| 10 | [Agent Stats — painel `/agent-stats`](./10-POSITRONIC_AGENT_STATS_TUI_PLAN.md) | E0–E6 executados em 2026-11-22. As três abas estão no checkout e na fixture, com dado atribuível ou limitação explícita. Apresentação e ciclo de vida aprovados. O pico pareado ficou inconclusivo (`memory.current` pré-tratamento acima de 16 MiB) e não é custo aprovado; a varredura de 50.000 arquivos foi parcial em 3,029 s. E6 recompôs a apresentação no checkout, sem contrato novo e sem publicar a release instalada. A qualificação instalada e o uso prolongado permanecem no Plano 3. |
| 9 | [Issue 0042 — restaurar o primeiro turno da TUI nativa](./09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md) | Correção confirmada em fixture nativo e na release local instalada. |
| 7 | [Issue 0041 — restaurar o chat da TUI nativa](./07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md) | Chat corrigido e qualificado na release nativa instalada, nos limites do registro de E1–E8. |
| 1 | [Issues 0037–0040 — estabilização funcional](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) | Candidata E6 em fixture, incluindo a base dos comandos de projeto. E5 e E7 seguem no Plano 3; a paginação legada e mista de E2 segue na fase 5 do Plano 8. |
| 2 | [Issue 0037 — diagnóstico de memória](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | Evidências de M0–M3 e da observação instalada (§8). `file` dominou o aumento em 20/11, mas sua origem não foi isolada. O seguimento nativo em escala representativa está no Plano 8. |
| 3 | [Refatoração do runtime nativo](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) | Etapas 1–5 concluídas. O agente nativo está ativo em testes. A qualificação local segue aberta, com evidência de chat no Plano 7 e metas de memória no Plano 8. A ordem de boot da unit nativa em relação ao executor foi coberta em 2026-11-22: `serve` espera o socket privado por até 25 s e só então desiste com `status=75`. A regressão de chat na release `0.1.0-native.cb95b292f2cb.cfd80a298154` motivou o rollback para `0.1.0-native.35115026bcf3.d07e68e02eff`. O Plano 9 cobre a correção. |
| 4 | [F5 — release e operação nativa](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md) | Distribuição geral, suporte, operação e plataformas além da qualificação local do plano 3. |
| 5 | [F6 — catálogo e gestão MCP](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md) | Reavaliar e implementar catálogo e capacidades novas de gestão MCP; integração nativa pertence ao plano 3. |
| 6 | [Skill Docker/MCP](./06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualizar e distribuir a orientação operacional depois que os fluxos nativos de Docker/MCP estiverem comprovados. |
| 8 | [Refatoração de memória do agente nativo](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) | Fases 0–15 executadas no escopo registrado; a Fase 15 está encerrada. Na comparação curta de 2026-11-21, a mediana de `memory.peak` caiu de 1.094,5 para 924,2 MiB; o maior pico da candidata foi 989,6 MiB. A 15.3 foi executada em 2026-11-21: Home, lista e retomada com conteúdo legado e projetado reconhecíveis, chamada de diff ausente na hidratação e presente ao abrir a sidebar, e dois turnos curtos com resposta, persistência e retorno a ocioso; a lacuna de catálogo ficou fechada e a paginação mista longa, o conteúdo de “Modified Files” e o streaming parcial seguem como evidência ausente. A 15.4 foi executada em 2026-11-21: seis ciclos com o mesmo servidor e pai, sem restauração, com platô de repouso nos seis (124,2 s a 123,6 s, mínimo de 120 s) e ausência de crescimento detectável em `memory.current` e `anon` (ciclos 1–2 contra 5–6, crescimento negativo dentro de `max(16 MiB, 5%)`); swap zero, nenhum evento `max`/`oom`. A 15.5 foi executada em 2026-11-21 e encerra a fase: TUI **aprovada**, retenção **aprovada**, tetos **falhos no teto normal** de 1.024 MiB e **aprovados no teto global** de 1.536 MiB (pico global 1.044,9 MiB). A lacuna do pico exato por janela foi resolvida sem refazer a série: o reset de `memory.peak` por janela não surte efeito neste kernel, mas o contador é monotônico e exato, o que permite reconstruir o pico de cada janela dos artefatos preservados — três janelas normais de TUI anexada excedem o teto normal (1.037,7 / 1.040,9 / 1.044,9 MiB) e as demais ficam inconclusivas por limite herdado acima do teto. Limites: ciclos em uma Location não reproduzem uso instalado prolongado. Restam a validação prolongada na instalação, a origem do excesso de 1,3–2,0 % no teto normal e o chat curto aquecido não executado, todos no Plano 3. A release `0.1.0-native.cb95b292f2cb.cfd80a298154` inclui as correções `dda1a91432` e `377db37e5e` e foi revertida após a regressão da issue 0042. A re-medição com essas correções permanece pendente no Plano 3. |

## Sequência recomendada

O Plano 12 cobre as issues 0045, 0046 e 0047: `/sessions` preso na instância
global, repetição visual do markdown em streaming e um container MCP global
por diretório de cliente. A etapa 7 reduz o heartbeat global de 30 minutos
para seis horas, sem reescrever a sessão interna. A ordenação da lista no
Plano 11 permanece. A
issue 0043 está aberta no Plano 11: turno preso em ferramenta, lista de
sessões que não acompanha a atividade V2. As etapas 6–8 publicam o spinner,
preenchem a linha do assistente e qualificaram esse padrão num fixture.
A release `0.1.0-native.fc28a14c09b5.2dcf5b2f17ec` está instalada para testes da TUI. A etapa 9 do Plano 11 cobre a issue 0044: a tela de permissão V2 responde no endpoint da sessão. A correção da issue 0042 passou em
fixture no Plano 9. A Fase 15 do
Plano 8 foi encerrada em 2026-11-21 com TUI e retenção aprovadas e o
teto normal falhado (três janelas normais de TUI anexada acima de 1.024 MiB,
pico global de 1.044,9 MiB dentro do teto de 1.536 MiB). Não reconstruir o
harness nem repetir a comparação com o controle. A qualificação instalada
segue no Plano 3, com a origem do excesso de 1,3–2,0 % sobre o teto normal
como próxima ação concreta.

1. **Estabilização funcional.** Reusar a candidata E6 e suas regressões para os caminhos cobertos. A verificação instalada usa a evidência do Plano 3.
2. **Memória.** Executar somente a rodada delimitada da Fase 15 e entregar ao Plano 3 os resultados e as limitações. Reusar M2/M3 só se houver sinal de memória que exija seguimento.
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
