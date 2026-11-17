# Issue 0037 — Servidor volta a cair por OOM após correções e qualificação

| Campo | Valor |
| --- | --- |
| Status | Aberta |
| Severidade | Alta — agente indisponível |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-17 |
| Componentes | Servidor Docker, consumo de memória, lifecycle e launcher |
| Relação | [Plano de recuperação MCP/OOM](../plans/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md); [plano Docker first](../plans/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md) |

## Ocorrência e diagnóstico

O servidor voltou a cair durante o uso, após as correções e a qualificação local realizadas em resposta ao incidente anterior. A disponibilidade observada em janelas curtas não resolveu o problema recorrente de esgotamento de memória. Esta issue acompanha a investigação e a correção da queda; a mensagem do launcher é uma consequência adicional.

Ao executar `positronic`, o launcher Python falha em `/global/health` com `ConnectionRefusedError` e exibe traceback. A inspeção em 2026-11-17 encontrou o container `positronic-agent-server-1` parado: `ExitCode=137`, `OOMKilled=true`, encerrado às 12:49:37 UTC. Assim, a indisponibilidade do servidor explica a conexão recusada. O reconciliador continuava em execução. O container tem limite de memória e memória+swap de 5 GiB, política de restart `no` e `RestartCount=0`; não houve recuperação automática observada.

O launcher instalado aponta para `docker-candidate/real-93f40474252a`. No Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, o servidor inspecionado tinha CID `a1f23e33d6b7eb9cd056cac7b107d091cea9a8d93faa09584edc2d53f4c4ae24` e imagem `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`. O journal da unit registra inicialização saudável às 07:08 locais e versão servida `0.1.0-dev.bd0fc500bba6`. Os últimos logs do container não identificam a origem do crescimento de memória.

O journal do kernel identifica a causa imediata da queda: às 09:49:35 locais, o cgroup do CID acima atingiu exatamente seu limite de 5.242.880 KiB, sem swap disponível para o cgroup. O kernel acionou `CONSTRAINT_MEMCG` e matou `opencode`, PID 3150, com 4.976.924 KiB de RSS anônimo e 42.596 KiB de RSS de arquivo. A falha ocorreu após cerca de 2h41 de execução desde o start das 07:08 locais. O registro mostra também muitos processos `docker` pequenos no mesmo cgroup; sua presença, por si só, não identifica a origem do crescimento do processo principal. O container terminou dois segundos depois. Não se trata apenas de falha do launcher: ele encontra o servidor já morto.

Ainda não há série temporal de memória nem evidência da operação ou mecanismo dentro de `opencode` que levou ao consumo; não é possível afirmar vazamento ou atribuir o evento ao MCP. Os logs do container na janela imediatamente anterior não trazem atividade útil para essa correlação. O incidente anterior também matou `opencode` no limite de 5 GiB, antes da correção do ciclo de reconexão; aquela correção não demonstrou a causa da memória. A recorrência nesta release posterior exige investigar outras causas e eventual persistência do problema, sem presumir que todos os episódios tenham causa idêntica. O incidente anterior e sua investigação causal continuam abertos no plano de recuperação; Q1–Q6 não encerraram essa investigação.

## Critérios de resolução

- [ ] Correlacionar histórico de sessões e atividade, eventos, limites e métricas com esta ocorrência; instrumentar RSS, heap e memória nativa ao longo do tempo e identificar a operação e o mecanismo de crescimento, preservando evidências e efeitos incertos.
- [ ] Corrigir e testar a causa identificada com uma reprodução ou carga representativa e observação proporcional.
- [ ] Demonstrar estabilidade de memória durante execução prolongada representativa, inclusive após as correções anteriores de reconexão, registrando carga, duração, limites e tendência; ausência de OOM em janela curta não encerra a investigação.
- [ ] Definir e testar recuperação segura após saída inesperada, preservando ownership, sessões, inputs e efeitos incertos, sem replay automático de chamadas.
- [ ] Fazer o launcher apresentar diagnóstico acionável quando o servidor estiver indisponível, sem traceback cru, e testar essa condição.
- [ ] Qualificar a correção na instalação apropriada, incluindo saúde, MCP e TUI, seguindo o procedimento de deployment e reconciliação existente.

Esta investigação foi somente de leitura; não houve restart, alteração da instalação ou repetição de trabalho pendente.
