# ADR 0028 — Contrato operacional de manutenção do Journal

- **Status:** Accepted para J-17 privado; não libera gates de produção ou purge
- **Date:** 2026-10-15
- **Phase:** Journal J-17
- **Deciders:** operador, ao solicitar a execução de J-17
- **Companions:** [0022](./0022-global-memory-evidence.md), [0023](./0023-journal-okf-foundation.md), [0024](./0024-journal-memory-source.md), [0025](./0025-dream-journal-dispatch.md), [0026](./0026-journal-maintenance-policy.md), [0027](./0027-journal-cadence-disk.md)

## Contexto

As decisões de fonte, escrita e manutenção foram implementadas em etapas
privadas distintas. O operador precisa distinguir commit canônico, publicação
Memory, resultado de tarefa e retenção física. Uma proposta reconciliada não
prova síntese executada, e uma nota arquivada ainda ocupa disco.

## Decisão

O [contrato de manutenção](../../../docs/guides/JOURNAL_MAINTENANCE.md) consolida a operação
implementada e seus limites. Mudanças futuras de autoridade, quota ou retenção
exigem atualização das decisões e dos gates pertinentes antes de ativação.

O Navigator pode compor no cliente as primitivas existentes de ciclo de vida,
proteção, revisão, archive e restore para apresentar destinos de categoria.
Cada mutação permanece uma intenção autorizada independente, com motivo,
revisões e handle próprios. Restore de nota arquivada requer releitura e nova
confirmação antes de qualquer efeito restante; nenhum passo publicado é
desfeito automaticamente. Essa regra operacional não introduz grant, endpoint,
transação batch ou mudança de política.

### Fonte, edição e publicação

O documento OKF e o estado privado aceito são canônicos. `Origin.file` identifica
`(bundleId, noteId)`; revisão material versiona Evidence e cada Support conserva
autorização da origem. Índice, Concept ID físico e grafo não concedem direitos.
O adaptador servidor e a outbox durável são o único caminho de projeção Journal;
não fazer upsert manual seguido de append. Replay reautoriza a origem, ordena
revisões e conserva retratação/supressão seletiva em ambos os backends.

Conteúdo factual é criado/atualizado por agente autorizado. A exceção runtime
é o snapshot Dream estruturado e limitado da ADR 0025. Compactação factual exige
agente, síntese durável, revisão semântica e fontes preservadas; o dispatcher
semanal só produz propostas. Operador administra proteção, resolução de revisão,
restore e manutenção administrativa pelos caminhos próprios. HTTP autenticado,
skills e texto de comandos não se tornam sessão de agente nem criam grants.

`reinforce` mantém contagem/evidência deduplicada e estado operacional separado
da revisão material. Não aquece notas nem altera importance/confiança/decay.
Reads, scans e a manutenção não representam uso útil. `cold`, archive,
`deprecated` e revisão bloqueadora retiram elegibilidade do contexto padrão;
isso não apaga suportes independentes da mesma entidade.

### Controle e retomada

Cada tarefa é opt-in no Heartbeat existente. Pause/configuração incrementa a
revisão e invalida a autoridade anterior; nenhuma pausa desfaz commit publicado.
Revogar ação usa reconfiguração completa sem essa delegação ou pause da tarefa;
remover uma sessão retira seu escopo. Revalidam-se claim, policy, origem, revisão,
proteção e cobertura do grafo antes das ações. Nenhum grant é ampliado pela skill.

O plano persiste revisões antes das ações. Estados de tarefa, relatório e
candidato são distintos, conforme o contrato operacional. `reconciled` pode
conter `denied` ou `pending-agent`; não significa que todos os candidatos foram
executados nem que Memory está `synced`. Falha/budget mantém a tarefa devida;
retry conserva identidade da operação. Revogação posterior ao ponto de
publicação não desfaz um commit já autorizado.

### Capacidade, retenção e recuperação

Dados protegidos, intenções incertas, backups e fontes de síntese não são
descartados para aparentar cumprimento de quota. Ao saturar, recusar crescimento,
expor pressão/diagnóstico e solicitar revisão de capacidade/exportação/retenção.
Exportar ou restaurar também pode exigir capacidade adicional. Arquivar e
compactar podem aumentar bytes e não garantem economia física.

Mantêm-se os tetos e a reserva da ADR 0027. Quota aplicada cobre Journal;
Memory/SQLite compartilhado são observados com cobertura parcial. Retenção
física segue a política `retain-all` indefinida por classe da [ADR 0030](./0030-journal-retention-and-purge-policy.md): sem purge, coleta de gerações,
VACUUM ou gc implícitos. A coleta futura pertence ao dono do storage e respeita
leases.

Backup precisa preservar documentos, identidade, ACL/revisões aceitas, intenções,
outbox e manifestos pertinentes em cópia consistente e privada. Copiar apenas
Markdown não restaura autorização nem publication markers. Recuperação deve
verificar hashes, colisões, ACL atual, replay e ausência de duplicação antes de
retomar writers. O ensaio completo de restauração/retenção final permanece no
gate G6; não se declara esse aceite com base nos testes privados de J-16.

## Evidência e limites de ratificação

O [relatório J-16](../plans/closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md) registra
testes de restart, fencing, quotas, ACL, retenção e smoke real isolado com
Heartbeat de seis horas. O smoke usou provider LLM fake e antecipou apenas o
vencimento da fixture; não prova qualidade semântica de síntese ou economia
física. J-15 mantém pendências semânticas/adversariais registradas no plano.

J-17 confere documentação contra implementação e esses resultados existentes.
G2 (conversão/aceite), G3/G4 (writers/gestão em produção) e G6 (retenção final)
permanecem sujeitos aos seus critérios. Não há ativação no HOME real nem garantia
sobre writes externos, espaço total da VPS, disponibilidade/custo/qualidade LLM
ou restauração automática. Novos resultados de piloto devem atualizar este
contrato antes da liberação dos gates correspondentes.

## Consequências

O operador dispõe de comandos reais, estados e procedimentos de pausa/recovery
em um único contrato. Índices atrasados não mudam a fonte de verdade e perda de
ACL bloqueia operação. Dados preservados podem saturar a capacidade, exigindo
intervenção; essa é uma consequência deliberada da política sem purge aprovado.

## Alternativas consideradas

- Considerar `reconciled` como execução completa ou Memory sincronizada: rejeitado
  porque proposta, commit e projeção são resultados independentes.
- Autorizar edição/retenção pela skill ou por metadados do cliente: rejeitado
  porque autoridade pertence ao servidor e às políticas atuais.
- Apagar fontes protegidas/backups ao atingir hard limit: rejeitado por destruir
  evidência e recuperação sem política aprovada.
