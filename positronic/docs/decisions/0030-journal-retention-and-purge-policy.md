# ADR 0030: Retenção Journal sem purge físico

- **Status:** Accepted — ratificada pelo operador em 2026-10-17
- **Date:** 2026-10-17
- **Phase:** Journal R13.2 / R13.4
- **Deciders:** operador
- **Companions:** [ADRs 0026](./0026-journal-maintenance-policy.md), [0027](./0027-journal-cadence-disk.md), [0028](./0028-journal-operational-contract.md)

## Contexto

R13.2 acompanha J-15.6 (purge administrativo) e R13.4 pede uma política final
de retenção por classe. As decisões vigentes adotam `retain-all-until-policy`,
desativam purge físico e aplicam quota ao Journal sem quota conjunta de Memory.
Não há requisito de negócio ou evidência de operação que justifique um prazo
de descarte. A remoção dos journals legados na importação local de 2026-10-15
também mostrou que um backup não pode ser dispensado em um procedimento futuro
que prometa rollback.

Esta decisão consolida a política conservadora. Ela não habilita purge,
migração, coleta de dados ou escrita em HOME algum.

## Decisão

1. **J-15.6 — purge físico:** rejeitar a implementação/ativação do purge físico
   administrativo nesta revisão. Não existe idade mínima que torne uma nota
   elegível enquanto purge estiver rejeitado. Qualquer proposta futura de purge
   deve voltar com ADR própria, prazo por classe, dependências, backups e
   restauração verificados, tombstone durável, leases, auditoria e plano de
   rollback. Esta proposta não autoriza operação destrutiva.
2. **Notas Journal:** reter indefinidamente notas ativas, protegidas, arquivadas
   e fontes preservadas por compactação. `archive` altera disponibilidade no
   recall; não permite exclusão física.
3. **Estado Journal e recuperação:** reter indefinidamente manifests, revisões,
   tombstones, outbox e estado de operações enquanto não houver uma política
   aprovada de coleta. Não aplicar TTL, GC, `VACUUM` ou pruning implícito.
4. **Backups e inventários:** não coletar automaticamente backups de conversão,
   exports ou relatórios de inventário. A remoção manual futura deve ser uma
   decisão explícita com cópia restaurável e dependências verificadas; esta ADR
   não define essa autorização.
5. **Memory e SQLite compartilhado:** continuam sob a política do dono do
   storage Memory, observados separadamente. Não ficam sob a quota Journal e
   não recebem hard limit conjunto nesta decisão. Não presumir que remover uma
   nota Journal autoriza apagar evidências Memory.
6. **Quotas:** preservar os tetos vigentes da ADR 0027: 16 MiB por bundle
   incluindo estado, 64 MiB nas raízes Journal e reserva mínima de 64 KiB.
   Saturação recusa crescimento e solicita revisão de capacidade/exportação;
   não dispara descarte automático.

## Consequências

- R13.2 é fechado como rejeitado: purge permanece desativado.
- R13.4 é fechado com retenção indefinida por classe e quotas atuais.
- Nenhuma mudança de código ou default é autorizada. Implementação futura,
  alteração de quotas ou descarte continuam exigindo decisão e gate próprios.
- Crescimento de dados pode exigir expansão ou exportação manual; não haverá
  economia de espaço por exclusão automática.

## Alternativas consideradas

- **Purge automático baseado em idade:** rejeitado porque idade
  sozinha não prova que notas, backups, leases, tombstones e evidências
  derivadas podem ser removidos com segurança.
- **Quota conjunta Journal + Memory:** rejeitada porque os armazenamentos têm
  donos, writers e cobertura de medição distintos; requer decisão de capacidade
  coordenada própria.
- **Manter classes com TTLs diferentes:** rejeitada porque não há
  requisitos de retenção, janela de recuperação ou política de backup que
  fundamentem prazos numéricos.

## Referências

- [Plano Journal principal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md), §11.
- [Plano residual, R13](../plans/closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r13-decisões-humanas--autorização-operacional-dos-gates-do-plano-journal-principal).
- [Importação local das 117 entradas](../reports/POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md).
