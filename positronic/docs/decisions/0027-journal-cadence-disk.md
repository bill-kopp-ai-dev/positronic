# ADR 0027 — Cadências, delegação e disco do Journal

- **Status:** Accepted para J-16 privado opt-in; ativação em produção depende dos gates do plano
- **Date:** 2026-10-15
- **Phase:** Journal J-16
- **Deciders:** operador, ao solicitar a execução de J-16
- **Companions:** [0023](./0023-journal-okf-foundation.md), [0025](./0025-dream-journal-dispatch.md), [0026](./0026-journal-maintenance-policy.md)

## Contexto

O dispatcher Dream já possui inbox, claims e checkpoints duráveis. Manutenção
precisa de cadência própria, delegação limitada e admissão de disco sem criar
outro Heartbeat, alterar a definição vigente ou antecipar a política de purge.

## Decisão

### Cadências e retomada

`journalize-dream` mantém 30 minutos como default. `memory-maintenance` usa um
dia e `memory-compaction` sete dias. As duas novas tarefas começam desativadas,
sem ações delegadas. A configuração exige revisão CAS, sessões fonte explícitas
e `MEMORY MAINTENANCE`. A revisão de compactação só aceita delegação `compact`;
a tarefa diária aceita `cool` e `archive` separadamente.

Os intervalos são validados na mesma transação do TaskStore: manutenção maior
que journal, compactação maior que manutenção, mínimo absoluto de 60 segundos.
Os defaults dos predecessores são usados quando eles ainda não existem. O
status apresenta `nextDueAt`, intervalo do Heartbeat e frequência efetiva
mínima; busy/atrasos podem prolongá-la. A primeira oportunidade do Heartbeat
após o vencimento é o único ponto de despacho. Não há timer ou sessão novos.

Claims são vinculados ao processo/host e revisão; um processo vivo não perde o
claim por idade. Configuração/pause revogam a autoridade de workers anteriores.
Cada fonte persiste um plano com revisões antes de executar ações; falhas e
orçamento esgotado mantêm a tarefa devida. Fontes com falha vão para o fim da
fila por último relatório, sem bloquear fontes ou tarefas independentes.

Relatórios operacionais são limitados a 128 destinos por tarefa e 256 KiB por
relatório, substituídos pelo resultado mais recente daquele destino. Retirar
uma sessão da configuração remove seu relatório operacional. Isso não remove
notas, intenções canônicas, outbox, auditoria, backups ou gerações Memory.

### Autoridade e candidatos

O worker percorre estatísticas autorizadas da fonte, candidatos, dry-run
durável, ações delegadas, reconciliação e relatório. Budgets limitam fontes,
notas, ações, bytes e admissão de trabalho por duração. Não interromper um
commit de filesystem para aparentar cumprimento de um deadline.

Os thresholds diagnósticos 90/180 dias são configuráveis, inteiros positivos,
com archive maior que cold. Proteção, revisão pendente e grafo desconhecido
vetam a seleção automática. Grau positivo não possui limiar automático aprovado.
O grau zero exige cobertura completa autorizada do corpus consultado; uma
projeção filtrada não prova isolamento. Os mesmos critérios são usados nos
backends Graphify e SQLite, sem revelar contagens de suportes negados.

Uma delegação runtime de manutenção fixa ação, nota, revisão e chave de tarefa;
grants e claim são revalidados antes de publicar. Nenhuma skill ou payload HTTP
cria essa delegação. Proteção, restore e manutenção administrativa continuam
operator-only. A delegação não autoriza escrita factual. Resfriar/arquivar
suprime a contribuição no recall antes da mutação e conserva recuperação da
retração; falha da mutação permite rollback dessa supressão.

Compactação semanal produz planos `pending-agent`: compor e validar a síntese
continua exigindo agente autorizado e o protocolo reversível de J-15. Além do
threshold configurável, vale o mínimo de mais de seis meses de calendário da
ADR 0026. O relatório não afirma que uma proposta foi executada.

### Disco e retenção

Mantêm-se os tetos aprovados: 16 MiB por bundle/estado, 64 MiB nas raízes Journal
e reserva mínima de recovery de 64 KiB. Os avisos locais são 12/14 MiB, com
`warn < critical <= hard`. Overrides programáticos só podem reduzir os tetos
aprovados e não podem reduzir a reserva mínima. Não se introduz teto de 750 MiB.

Admissão de notas, outbox e exportações/backups gerenciados usa o lock por HOME
do Journal. Conta intenções pendentes, crescimento, temporários/projeções e
reserva; hard limit recusa crescimento. Updates de recuperação/status da outbox
continuam transacionais em SQLite, usando o espaço reservado. A consulta de um
intento já existente permanece possível na capacidade máxima.

O inventário administrativo informa bytes aparentes/alocados e espaço livre,
separa archive, backups, estado/outbox, Memory/gerações e Heartbeat e deduplica
inodes compartilhados. O SQLite de projeto é observado uma vez, incluindo
sidecars. Estatísticas que incluem outros projetos exigem grants administrativos
globais; leitura de um projeto não os concede.

A cobertura é explicitamente parcial. O hard limit aplicado é o do Journal;
Memory, Dream, rebuilds/gerações Memory, estado Heartbeat e SQLite compartilhado
são observados separadamente, sem promessa de quota conjunta. Não há garantia
sobre toda a VPS, snapshots do filesystem ou writes externos. O inventário
rejeita symlinks e excesso de entradas em vez de declarar cobertura completa.

Retenção física permanece **retain-all indefinidamente**, conforme a política
por classe da [ADR 0030](./0030-journal-retention-and-purge-policy.md), que
expande a ADR 0026. Não há coleta automática de archive, backups, tombstones ou gerações, portanto
nenhum lease Memory é ignorado. Coleta futura pertence ao dono da geração.
`VACUUM`, `git gc`, prune/reflog e criação automática de `.git` não são ações de
housekeeping. Rebuild explícito do índice verifica orçamento temporário; arquivo
e rebuild não prometem economia física.

## Consequências

Operação consolidada em J-17 na [ADR 0028](./0028-journal-operational-contract.md)
e no [contrato de manutenção](../../../docs/guides/JOURNAL_MAINTENANCE.md), com CLI/settings,
estados e procedimento de pausa/revogação conferidos contra esta implementação.

As automações são inspecionáveis pela CLI e pelo workflow conversacional
`/memory-care`. As skills globais são distribuídas pelo seed não destrutivo
existente. Falta de dados, autorização ou capacidade deixa trabalho pendente e
preserva os originais. Saturação por dados protegidos requer revisão de
retenção/exportação/capacidade, sem descarte automático.

Quota conjunta Memory e política operacional de purge continuam fora da
implementação efetiva e exigem as decisões/gates correspondentes; a execução
privada de J-16 não ativa automação no HOME real.

## Alternativas consideradas

- Outro scheduler ou substituir o Heartbeat: rejeitado pelo contrato J-16.
- Usar grau filtrado como zero completo: rejeitado por ACL e isolamento falso.
- Sintetizar conteúdo factual no runtime determinístico: rejeitado pelo papel
  agêntico e pela necessidade de revisão semântica de J-15.
- Coletar gerações/backups por idade ou executar VACUUM/gc implicitamente:
  rejeitado enquanto retenção, leases e capacidade temporária não estão resolvidos.
