# ADR 0025 — Handoff Dream e dispatcher Journal no Heartbeat

- **Status:** Accepted para implementação privada opt-in de J-10.
- **Date:** 2026-10-14
- **Deciders:** operador + agente (execução completa de J-10 autorizada)
- **Companions:** ADRs [0019](./0019-heartbeat.md), [0022](./0022-global-memory-evidence.md), [0023](./0023-journal-okf-foundation.md) e [plano Journal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md)

## Contexto

Resume substitui o resultado da operação global. O histórico público não é uma
fila. A sessão Heartbeat é global e não possui a classe de acesso das fontes.
Handles de escrita humana expiram; um retry tardio de automação não pode criar
outra nota nem ampliar sua visibilidade.

## Decisão

Uma inbox privada SQLite em `heartbeats/tasks.sqlite` armazena reservas,
conclusões ordenadas, configuração da tarefa, claims e checkpoints. A primitiva
de tarefas é compartilhável com J-16, sem implementar manutenção nesta etapa.
Ativar `journalize-dream` exige seleção explícita das sessões de origem,
acknowledgement e escolha de backfill. Não altera prompt/cadência/enabled do
Heartbeat nem habilita Dream. Pausar a tarefa preserva captura e backlog.

Cada nova tentativa admitida após ativação reserva uma conclusão de até 16 MiB;
o backlog admite até 2048 conclusões e 64 MiB entre payloads e reservas. Fila
cheia recusa nova admissão antes de iniciar trabalho. A conclusão é identificada
por operação/tentativa, independentemente de sessão Heartbeat ou versão da skill.
O terminal canônico é persistido antes da publicação idempotente; recovery e
resume publicam terminais ainda pendentes antes de substituí-los. Ack só ocorre
depois de todos os destinos terem checkpoint terminal. Backfill inclui somente
os terminais ainda disponíveis; tentativas antigas sobrescritas não são inferidas.

O dispatcher roda no Heartbeat existente e reutiliza sua sessão interna. A
conversão do resultado é determinística e limitada; não precisa de uma nova
chamada LLM. A skill descreve esse contrato, sem receber controles de Heartbeat.
Claims transacionais usam tokens; um processo vivo não perde ownership apenas
pela idade. Revalidação antes da publicação verifica claim, tarefa, sessão
Heartbeat, origem atual da fonte e políticas de conteúdo/proveniência/escrita.

Há uma projeção por sessão de origem verificada. A nota conserva essa classe de
acesso, mesmo quando seu produtor é o processo interno. Projeções parciais não
incluem títulos de outras fontes, totais globais, contadores agregados ou erros
livres. Métricas sem cobertura por fonte são declaradas indisponíveis. Não há
fallback global; fontes ausentes, movidas ou revogadas ficam suspensas com motivo.
Delete e conclusões sem fonte geram skip operacional, sem nota.

O principal runtime recebe apenas delegação interna `journalize-dream` para
append de `JournalEntry:DreamSystem`. O requestId é assinado e derivado de
conclusão/destino; não expira para essa delegação e sua intenção permanece
deduplicável na store limitada. Não é um handle transferível para ferramentas
de agentes. As notas passam pela mesma primitiva `noteAppend`, lock, quota e
recovery do Journal. O produtor é `process:positronic-dream-journal`; fontes e
metadados são definidos pelo servidor. Troca de policy/skill não muda a chave.

## Consequências

O dispatcher consulta o commit antes de recompor, persiste o draft e avança o
checkpoint somente após commit confirmado ou skip durável. Falha após append
repete a consulta com o mesmo requestId. Itens suspensos têm retry próprio e não
bloqueiam outros destinos. O processamento é ao menos uma vez com commit
idempotente. SQLite e arquivos de operação não formam uma transação única; a
reserva e a identidade estável fecham a janela de recovery.

O opt-in OKF e G2 continuam separados. Esta ADR não autoriza migração do HOME,
ativação em produção, bridge Journal/Memory ou retenção destrutiva. Snapshots
não são adicionados ao prompt Heartbeat nem ao inventário de sessões do Dream.
