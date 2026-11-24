# Issue 0037 — Servidor volta a cair por OOM após correções e qualificação

> **Encerramento administrativo — 2026-11-24:** Issue arquivada em `closed` por decisão do operador, Bill Kopp, junto dos planos relacionados. Este arquivamento não declara os critérios técnicos abaixo cumpridos; preserve o status e as pendências descritos neste registro.

> **Revisão de 2026-11-17 — direção nativa ([ADR 0057](../../decisions/0057-native-agent-runtime.md)):** O OOM foi observado na implantação Docker histórica; o mecanismo de crescimento continua desconhecido e pode envolver código compartilhado. Investigar e qualificar o processo nativo, seus limites e supervisão, sem presumir que a mudança de runtime resolva o OOM. O traceback do launcher Docker é evidência histórica; verificar o diagnóstico equivalente no launcher nativo.

| Campo | Valor |
| --- | --- |
| Status | Aberta |
| Severidade | Alta — agente indisponível |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-17 |
| Componentes | Servidor Docker, consumo de memória, lifecycle e launcher |
| Relação | [Plano 2 — diagnóstico de memória, encerrado administrativamente](../../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md); [Plano 3 — runtime e MCP, encerrado administrativamente](../../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md); [Plano 8 — memória nativa, encerrado administrativamente](../../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md); [registro histórico de recuperação](../../plans/deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md) |
| Execução | [Plano 1 — launcher e recuperação segura, encerrado administrativamente](../../plans/closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md); [Plano 2 — diagnóstico e correção de memória, encerrado administrativamente](../../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) |

## Ocorrência e diagnóstico

O servidor voltou a cair durante o uso, após as correções e a qualificação local realizadas em resposta ao incidente anterior. A disponibilidade observada em janelas curtas não resolveu o problema recorrente de esgotamento de memória. Esta issue acompanha a investigação e a correção da queda; a mensagem do launcher é uma consequência adicional.

Ao executar `positronic`, o launcher Python falha em `/global/health` com `ConnectionRefusedError` e exibe traceback. A inspeção em 2026-11-17 encontrou o container `positronic-agent-server-1` parado: `ExitCode=137`, `OOMKilled=true`, encerrado às 12:49:37 UTC. Assim, a indisponibilidade do servidor explica a conexão recusada. O reconciliador continuava em execução. O container tem limite de memória e memória+swap de 5 GiB, política de restart `no` e `RestartCount=0`; não houve recuperação automática observada.

O launcher instalado aponta para `docker-candidate/real-93f40474252a`. No Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, o servidor inspecionado tinha CID `a1f23e33d6b7eb9cd056cac7b107d091cea9a8d93faa09584edc2d53f4c4ae24` e imagem `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`. O journal da unit registra inicialização saudável às 07:08 locais e versão servida `0.1.0-dev.bd0fc500bba6`. Os últimos logs do container não identificam a origem do crescimento de memória.

O journal do kernel identifica a causa imediata da queda: às 09:49:35 locais, o cgroup do CID acima atingiu exatamente seu limite de 5.242.880 KiB, sem swap disponível para o cgroup. O kernel acionou `CONSTRAINT_MEMCG` e matou `opencode`, PID 3150, com 4.976.924 KiB de RSS anônimo e 42.596 KiB de RSS de arquivo. A falha ocorreu após cerca de 2h41 de execução desde o start das 07:08 locais. O registro mostra também muitos processos `docker` pequenos no mesmo cgroup; sua presença, por si só, não identifica a origem do crescimento do processo principal. O container terminou dois segundos depois. Não se trata apenas de falha do launcher: ele encontra o servidor já morto.

O incidente das 12:49 UTC não tinha série temporal. A coleta posterior de 17/11
registrou outros dois OOMs, incluindo um cerca de dez minutos após a saída da
TUI. Os dados mostram crescimento de memória anônima no processo principal. O
retentor e a operação que causou o acúmulo ainda precisam ser demonstrados.
O Plano 1 cobre o diagnóstico do launcher e a recuperação segura. A issue
permanece aberta até concluir o Plano 2. [Relatório de 17/11](../../reports/POSITRONIC_ISSUE_0037_MEMORY_OBSERVATION_2026-11-17.md)

Na janela operacional do Plano 3 em 2026-11-18, a candidata nativa iniciou
saudável, recuperou 153 sessões e seis MCPs e abriu uma TUI em PTY. Após o
attach, seu cgroup atingiu pico de 5 GiB e permaneceu em 5.183.217.664 bytes,
contra `MemoryMax=5G`. Não houve OOM nem erro de journal, mas a pressão
persistente acionou retorno preventivo ao OCI. O retorno preservou as duas
mensagens gravadas no corte e a integridade SQLite. Isso demonstra que a
estabilidade da fixture não se transfere ao uso instalado; não identifica ainda
o retentor ou a operação causal. [Evidência da etapa 6](../../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#6-executar-a-transição-autorizada-e-documentar-operação)

Um novo reteste após a limpeza de `runtime/tmp` também atingiu o teto de 5 GiB
durante o uso nativo e foi revertido preventivamente. O log registra execução
do heartbeat global no intervalo, sem prompt digitado pelo operador; portanto
o attach, sozinho, não está demonstrado como causa. A imagem OCI foi mantida
como retorno e os detalhes, incluindo os limites da observação, estão no
[registro do reteste no Plano 3](../../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#reteste-após-limpeza-do-temporário--2026-11-18).

## Critérios de resolução

- [ ] Correlacionar histórico de sessões e atividade, eventos, limites e métricas com esta ocorrência; instrumentar RSS, heap e memória nativa ao longo do tempo e identificar a operação e o mecanismo de crescimento, preservando evidências e efeitos incertos.
- [ ] Corrigir e testar a causa identificada com uma reprodução ou carga representativa e observação proporcional.
- [ ] Demonstrar estabilidade de memória durante execução prolongada representativa, inclusive após as correções anteriores de reconexão, registrando carga, duração, limites e tendência; ausência de OOM em janela curta não encerra a investigação.
- [ ] Definir e testar recuperação segura após saída inesperada, preservando ownership, sessões, inputs e efeitos incertos, sem replay automático de chamadas.
- [ ] Fazer o launcher nativo apresentar diagnóstico acionável quando o servidor estiver indisponível, sem traceback cru, e testar essa condição; manter o defeito do launcher Docker como evidência histórica.
- [ ] Qualificar a correção na instalação apropriada, incluindo saúde, MCP e TUI, seguindo o procedimento de deployment e reconciliação existente.

Esta investigação foi somente de leitura; não houve restart, alteração da instalação ou repetição de trabalho pendente.

## Decisão de encerramento dos planos — 2026-11-24

Por decisão explícita do operador Bill Kopp, os Planos 1, 2 e 3 foram
encerrados administrativamente e movidos para `plans/closed/`. Isso encerra
seu acompanhamento como planos, não esta issue nem seus critérios técnicos:
a causa dos OOMs históricos segue indeterminada, a remediação não foi testada
e a qualificação instalada permanece incompleta. O status da issue continua
aberto.
