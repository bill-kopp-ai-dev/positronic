# Plano 20 — Shell V2 após a espera interativa

**Planejado.** Pilotar um build ou teste longo que continua após o limite de espera interativa e pode ser consultado ou cancelado pelo dono. O `bash` V2 já resolve a Location, verifica permissões e limita execução e saída. O Core tem um `BackgroundJob` process-local. A observação persistente, ownership por comando e recuperação precisam de um contrato próprio. [OpenCode PR #63699](https://github.com/anomalyco/opencode/pull/63699) · [SHA b80a3891a471](https://github.com/anomalyco/opencode/commit/b80a3891a471f3e67ed35b4530a0a0ca1cadf194)

O [Plano 21](21-POSITRONIC_SCHEDULE_FIXED_SHELL_PLAN.md) reusa supervisão de processos. O [Plano 22](22-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md) reusa os princípios aplicáveis de identificação, observação e conclusão, com lifecycle próprio de sessões.

## Contrato

- Separar espera interativa de prazo máximo absoluto, ambos explícitos no piloto. Preservar o contrato de `timeout` como limite de execução para chamadas V2 existentes. Habilitar continuação apenas para o novo caminho optante. A corrida entre saída natural e expiração da espera produz apenas uma classificação coerente e um resultado terminal.
- Vincular job a Session ID, Location, tool-call ID e autorização original, com ID estável e reservado antes de fazer spawn. Consulta, espera e cancelamento verificam ownership e policy. Guardar o mínimo de status e saída limitada. Logs e recibos não devem conter ambiente nem material secreto.
- Reter processo, streams e finalização no escopo do servidor, com política explícita para stop da sessão, cancelamento de job, duração total e shutdown. A conclusão chega à sessão dona por registro durável idempotente. O piloto mostra resultado sem disparar turno automaticamente.
- Em parada controlada, encerrar e coletar descendentes dentro do prazo de shutdown e registrar desfecho confirmado. Em queda, reconciliar pelo estado durável e marcar incerteza quando o desfecho não puder ser provado. Jamais relançar o comando automaticamente ou sinalizar um PID cuja identidade possa ter sido reutilizada.

## Implementação

1. Medir o comportamento de `BashTool`, `AppProcess` e `BackgroundJob` com processos reais de fixture, inclusive filhos. A unit versionada usa `KillMode=mixed` e `TimeoutStopSec=60`. Ler a unit efetiva do alvo nativo e documentar o comportamento de encerramento, limites e autoridade do usuário do serviço. [Unit nativa](../../systemd/positronic-broker-native.service) · [ADR 0057](../decisions/0057-native-agent-runtime.md) · [systemd.kill](https://www.freedesktop.org/software/systemd/man/latest/systemd.kill.html)
2. Definir registro durável de intenção, ownership, início e término, com transições condicionais, retenção e identificadores observáveis. Reusar `BackgroundJob` onde sua semântica se encaixar e manter o ownership dos recursos processuais no supervisor. Reusar capture e truncamento do shell.
3. Integrar opção de espera limitada ao `bash` V2. A execução rápida devolve o resultado inline. A execução longa devolve um handle e conserva a autorização de lançamento. Timeout rígido ou cancelamento interrompe a execução supervisionada e coleta a saída final que estiver disponível.
4. Entregar visualização e cancelamento pelo consumidor de produto V2 do piloto. Ligar o resultado terminal à sessão e persistir a entrega de forma recuperável. Documentar os estados, a autoridade nativa e o comportamento do operador após resultado incerto.

[Bash V2](../../../packages/core/src/tool/bash.ts) · [AppProcess](../../../packages/core/src/process.ts) · [BackgroundJob](../../../packages/core/src/background-job.ts)

## Verificação e recuperação

- Testar saída rápida, transição durante espera, exit não zero, truncamento, timeout rígido, cancelamento concorrente, consulta por outro owner e concorrência com uma nova entrada da sessão.
- Testar stop de sessão, queda antes e depois de spawn, reconexão da interface, shutdown real da fixture nativa e restart. Provar identidade dos jobs, ausência de processos descendentes restantes nos casos de parada cobertos e terminalização única. Verificar que recuperação registra incerteza quando a prova de término falta.
- Rodar regressões `tool-bash.test.ts`, `background-job.test.ts` e testes de processo relevantes. Desativar novas continuações, permitir inspeção e cancelamento de jobs existentes e provar o retorno ao comportamento anterior de novas chamadas.

## Registro de execução

Pendente. Registrar desenho de ownership, limites, casos de corrida, comportamento da unidade nativa e desfechos observados depois de reiniciar.
