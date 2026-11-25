# Plano 16 — Agenda e destinos de prompt no V2

**Planejado.** Preservar `/schedule`, definições Markdown, histórico SQLite e agendamentos existentes. Adicionar entrega optante para uma sessão V2 existente do mesmo projeto. A sessão criadora pode ser escolhida quando elegível. O destino em nova sessão filha usa o vínculo do [Plano 22](22-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md). Este plano fornece entrega e autorização ao [Plano 18](18-POSITRONIC_MCP_PUSH_EVENTS_PLAN.md).

O adapter atual usa `SessionPrompt.promptIfIdle` com autorização no turno legado. A operação V2 persiste antes de solicitar um wake ao coordenador local. A referência upstream é a evolução de horários, destinos e ações para automações até a v2.4.0. [Dispatcher legado](../../../packages/opencode/src/schedule/runtime.ts) · [Admissão V2](../../../packages/core/src/session.ts) · [Origem OpenCode 62d06fab2233](https://github.com/anomalyco/opencode/commit/62d06fab2233855cc32d7c304f638fd6ea8e301f) · [Release v2.4.0](https://github.com/anomalyco/opencode/releases/tag/v2.4.0)

## Contrato

- Identificar explicitamente o destino por geração de sessão, Session ID e placement verificado. Para o primeiro piloto, usar `queue` e a política existente de promoção V2. Agenda disparada durante um turno fica pendente até a fronteira de ociosidade. Preservar o comportamento do caminho legado para registros anteriores.
- Persistir intenção antes da admissão com run ID, revisão autorizada, sessão e Location, identidade de mensagem estável e referência imutável ao payload e à política. Uma tentativa idêntica pode reconciliar o inbox existente. Uma discrepância de sessão, revisão, texto ou modo de entrega é conflito.
- Registrar admissão e desfecho da execução separadamente. O recibo de admissão identifica a linha durável. Estados de execução devem permitir distinguir conclusão, bloqueio, cancelamento e incerteza, inclusive quando uma ferramenta autorizada possa ter produzido efeito.
- Vincular proveniência à entrada pelo servidor com campos fora do controle do prompt. Na promoção e em cada autorização de ferramenta do trabalho automático, verificar revisão, revogação, Location e política efetiva. Definir o ciclo de vida da autoridade pelas continuações do turno. Provar que uma entrada humana concorrente jamais amplia o grant da agenda e que o grant da agenda jamais se transmite à entrada humana. Se uma combinação for ambígua, adiar ou recusar a execução até haver separação verificável.

## Implementação

1. Mapear seleção de sessão e histórico no CLI, TUI e HTTP. Documentar o significado dos recibos e as transições após queda e revogação. Atualizar as ADRs de agenda e autorização para persistir a proveniência e a validade da definição.
2. Evoluir schema Markdown e SQLite de forma aditiva, incluindo compatibilidade de leitura e do fingerprint anterior. Resolver o alvo no servidor com o store V2 e validar vínculo de projeto, placement e autorização. Reusar os gatilhos por horário, lease de dispatcher e identificação de run.
3. Ligar a admissão a `SessionV2.prompt` sob o guard e a barreira existentes. Projetar origem e vínculo de autorização até a execução em Core, com o adapter Positronic no servidor. Reconciliar queda entre intenção, admissão e recibo consultando o estado original. Pedir wake somente para trabalho ainda admissível pela semântica do V2. Desfecho incerto de execução segue a política de reconciliação existente.
4. Ligar CLI e TUI ao seletor de destino e aos estados de histórico. Expor o rastro entre agenda, run, Session ID e mensagem. Manter um alvo V2 descartável para fixture ponta a ponta no servidor.
5. Integrar a sessão filha quando o Plano 22 prover a relação durável. Criar ou reconciliar uma única filha por execução, herdando apenas a autoridade permitida e usando identidade estável para criação e entrega.

[ADR 0010](../decisions/0010-schedules.md) · [ADR 0020](../decisions/0020-schedule-run-authorization.md) · [ADR 0036](../decisions/0036-scheduled-dispatch.md) · [Schema de agenda](../../../packages/positronic-schedule/src/schema.ts) · [Inbox V2](../../../packages/core/src/session/input.ts)

## Verificação e recuperação

- Exercitar uma ocorrência no caminho real de `opencode serve` com sessão ociosa e ocupada, entrada humana concorrente, projeto divergente, grant insuficiente, revisão alterada, placement alterado, alvo removido e conflito de retry.
- Interromper após gravar a intenção, após admitir e após autorizar uma ferramenta de fixture. Demonstrar um único prompt, revogação respeitada antes da próxima operação e efeito incerto visível sem reexecução automática. Testar preempção do lease e barreira de admissão.
- Rodar as suítes de agenda e os testes V2 de prompt, execução e autorização afetados. Conferir formato legado, edição e leitura histórica no CLI/TUI. Na desativação, impedir novas entregas V2, reconciliar as pendentes com a identidade original e preservar recibos.

## Registro de execução

Pendente. Registrar a matriz de autorização por origem, os pontos de interrupção e a prova do caminho legítimo de cada destino.
