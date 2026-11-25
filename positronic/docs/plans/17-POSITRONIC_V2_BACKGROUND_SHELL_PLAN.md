# Plano 17 — Shell V2 após a espera interativa

**PRIORITÁRIO.** Pilotar um build ou teste longo que continua após o limite de espera interativa e pode ser consultado ou cancelado pelo dono. O `bash` V2 já resolve a Location, verifica permissões e limita execução e saída. O Core tem um `BackgroundJob` process-local. A observação persistente, ownership por comando e recuperação precisam de um contrato próprio. [OpenCode PR #63699](https://github.com/anomalyco/opencode/pull/63699) · [SHA b80a3891a471](https://github.com/anomalyco/opencode/commit/b80a3891a471f3e67ed35b4530a0a0ca1cadf194)

Este plano qualifica o supervisor de processos e o primeiro consumidor, o `bash` V2. O contrato deve comportar a identificação de processos iniciados por uma sessão ou por uma ocorrência de agenda. Cada consumidor verifica sua própria autorização. A delegação V2 pode reusar as distinções de estado e entrega adequadas a sessões. [Plano 18 — Comandos fixos](18-POSITRONIC_SCHEDULE_FIXED_SHELL_PLAN.md) · [Plano 19 — Subagentes](19-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md)

## Análise de relevância e prioridade

O benefício concreto é permitir que builds, testes e outras tarefas longas continuem após o limite de espera interativa, com consulta e cancelamento controlados pelo dono. Hoje o `bash` V2 limita a duração; ao expirar, encerra o processo e devolve a saída capturada até então, sem um handle para acompanhar aquela execução.

O Core já possui `BackgroundJob` e outros fluxos o utilizam, mas a observação persistente, a recuperação após restart e as ferramentas de consulta vinculadas ao dono estão explicitamente pendentes no shell V2. A feature exige, portanto, mais do que conectar o shell ao job existente: precisa definir ownership, autorização, entrega recuperável do resultado e ciclo de vida do processo.

O custo é significativo por atravessar execução de processos, estado durável, sessão e operação do serviço. Os riscos centrais são processos órfãos ou descendentes após cancelamento/shutdown e incerteza sobre efeitos quando o serviço cai. A recuperação não deve relançar comandos nem sinalizar PIDs cuja identidade possa ter sido reutilizada; quando o desfecho não puder ser provado, deve registrar incerteza. O piloto deve entregar o resultado à sessão sem iniciar automaticamente outro turno.

**Prioridade recomendada:** prioritário como habilitador de builds e testes longos, sobretudo se esses comandos excedem com frequência os limites atuais. O valor é concreto, mas mais específico que a integração central de goals V2 do Plano 16; implementar com o piloto estreito e os limites explícitos de duração, autorização, cancelamento e recuperação já previstos neste plano.

## Contrato

- Separar espera interativa de prazo máximo absoluto, ambos explícitos no piloto. Preservar o contrato de `timeout` como limite de execução para chamadas V2 existentes. Habilitar continuação apenas para o novo caminho optante. A corrida entre saída natural e expiração da espera produz apenas uma classificação coerente e um resultado terminal.
- Vincular o job de `bash` a Session ID, Location, tool-call ID e autorização original, com ID estável e reservado antes de fazer spawn. O contrato de supervisão recebe a identidade do dono e da execução. Para agenda, o Plano 18 fornecerá a identidade de agenda e run. Consulta, espera e cancelamento verificam o vínculo e a política do consumidor. Guardar status e saída limitada, excluindo dados de ambiente e material secreto de logs e recibos.
- Reter processo, streams e finalização no escopo do servidor, com política explícita para stop da sessão, cancelamento de job, duração total e shutdown. A conclusão chega à sessão dona por registro durável idempotente. O piloto mostra resultado sem disparar turno automaticamente.
- Distinguir pedido de cancelamento de término confirmado. Em parada controlada, encerrar e coletar descendentes dentro do prazo de shutdown. Em queda, reconciliar pelo estado durável e marcar incerteza quando o desfecho não puder ser provado. Uma nova execução exige nova intenção. Antes de sinalizar um processo, verificar a identidade sob supervisão.

## Implementação

1. Medir o comportamento de `BashTool`, `AppProcess` e `BackgroundJob` com processos reais de fixture, inclusive filhos. A unit versionada usa `KillMode=mixed` e `TimeoutStopSec=60`. Ler a unit efetiva do alvo nativo e documentar o comportamento de encerramento, limites e autoridade do usuário do serviço. [Unit nativa](../../systemd/positronic-broker-native.service) · [ADR 0057](../decisions/0057-native-agent-runtime.md) · [systemd.kill](https://www.freedesktop.org/software/systemd/man/latest/systemd.kill.html)
2. Definir registro durável de intenção, ownership, início e término, com transições condicionais, retenção e identificadores observáveis. Reusar `BackgroundJob` onde sua semântica se encaixar e manter o ownership dos recursos processuais no supervisor. Reusar capture e truncamento do shell.
3. Integrar opção de espera limitada ao `bash` V2. A execução rápida devolve o resultado inline. A execução longa devolve um handle e conserva a autorização de lançamento. Timeout rígido ou cancelamento interrompe a execução supervisionada e coleta a saída final que estiver disponível.
4. Entregar visualização e cancelamento pelo consumidor de produto V2 do piloto. Ligar o resultado terminal à sessão e persistir a entrega de forma recuperável. Documentar os estados, a autoridade nativa e o comportamento do operador após resultado incerto. Qualificar a consulta por ID e a reconciliação do lançamento e do término antes de integrar o Plano 18. O painel geral da TUI consumirá essas operações depois. [Plano 20 — TUI](20-POSITRONIC_TUI_IMPROVEMENTS_PLAN.md)

[Bash V2](../../../packages/core/src/tool/bash.ts) · [AppProcess](../../../packages/core/src/process.ts) · [BackgroundJob](../../../packages/core/src/background-job.ts)

## Verificação e recuperação

- Testar saída rápida, transição durante espera, exit não zero, truncamento, timeout rígido, cancelamento concorrente, consulta por outro owner e concorrência com uma nova entrada da sessão.
- Testar stop de sessão, queda antes e depois de spawn, reconexão da interface, shutdown real da fixture nativa e restart. Provar identidade dos jobs, ausência de processos descendentes restantes nos casos de parada cobertos e terminalização única. Verificar que recuperação registra incerteza quando a prova de término falta.
- Rodar regressões `tool-bash.test.ts`, `background-job.test.ts` e testes de processo relevantes. Desativar novas continuações, permitir inspeção e cancelamento de jobs existentes e provar o retorno ao comportamento anterior de novas chamadas.

## Registro de execução

Pendente. Registrar desenho de ownership, limites, casos de corrida, comportamento da unidade nativa e desfechos observados depois de reiniciar.
