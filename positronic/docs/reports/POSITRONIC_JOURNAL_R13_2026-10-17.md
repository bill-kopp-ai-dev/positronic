# R13 — decisões e gate operacional do Journal — 2026-10-17

## Escopo desta revisão

Revisão documental de R13 e dos artefatos Journal, seguida de preflight somente
de metadados autorizado pelo operador. Não foram lidos conteúdos de notas,
SQLite, grafo ou lock; não houve pausa de writers, replay Memory, backup,
conversão ou alteração de HOME.

## R13.1 — G2 em HOME real

O relatório da [importação local](POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md)
registra que, em 2026-10-15, a autorização local permitiu publicar 117 notas em
`/home/bill/.positronic/journals/global`, remover os quatro `JOURNAL.md` legados
e dispensar backups por se tratar de ambiente de testes. O mesmo relatório diz
que a projeção Memory ficou `pending` e que a operação não concluiu G2.

O playbook de conversão exige backup verificável fora do bundle e um rollback
que preserve notas criadas após o corte. Como as fontes legadas foram removidas
sem backup, não há evidência documentada para demonstrar esse rollback original.
Reexecutar a conversão seria incorreto: as notas OKF já foram publicadas e o
relatório não fornece uma fonte legada recuperável.

### Preflight de metadados autorizado — 2026-10-17

O inventário abaixo registra apenas existência, modo e contagens/tamanho
agregados. Os diretórios examinados estavam sob `/home/bill/.positronic`; nenhum
conteúdo dos arquivos foi aberto.

| Caminho/escopo | Resultado |
|---|---|
| `journals` | existe, modo `0700`; 118 arquivos, 4 diretórios, 0 links; 213.797 bytes |
| `journal_global` | existe, modo `0700`; 118 arquivos, 3 diretórios, 0 links; 213.797 bytes |
| `journal_state` | existe, modo `0700`; 10 arquivos, 1 diretório, 0 links; 1.274.542 bytes |
| `journal_state_global` | existe, modo `0700`; 3 arquivos, 0 diretórios, 0 links; 650.820 bytes |
| `journal_backups` | ausente no HOME |
| `memory_root` | existe, modo `0700` |
| `memory_sqlite` | existe, modo `0644`; conteúdo não lido |
| `pause_lock` | existe, modo `0600`; conteúdo não lido, estado de pausa desconhecido |

O preflight não confirma snapshots ou backups fora do HOME, não verifica a
projeção Memory atual e não demonstra que writers estejam pausados. A ausência
de `journal_backups` no HOME, somada ao relato da importação, impede tratar o
rollback legado como comprovado. Nenhum dado foi alterado.

**Recomendação:** manter R13.1 aberto, não repetir conversão e não declarar G2
aceito. Antes de qualquer ação que escreva no HOME atual, preparar um plano de
recuperação compatível com o estado já convertido, identificar backup restaurável
do bundle e da projeção Memory, e obter autorização específica para alvo e ação.
Uma cópia/fixture pode provar recovery do código, mas não substitui aceite no
HOME real.

## R13.2 e R13.4 — política ratificada

A [ADR 0030](../decisions/0030-journal-retention-and-purge-policy.md) foi
ratificada pelo operador em 2026-10-17. Ela decide:

- rejeitar J-15.6 (purge físico) nesta revisão; sem purge aprovado, idade mínima
  não se aplica;
- retenção indefinida para notas, backups, manifests, tombstones e estado de
  recovery, sem TTL/GC/VACUUM implícitos;
- manter as quotas individuais atuais e continuar observando Memory
  separadamente, sem quota conjunta.

R13.2 fecha como purge rejeitado nesta revisão e R13.4 fecha com retenção
indefinida por classe. Nenhum purge, migração, coleta ou alteração de quota foi
autorizado.

## R13.3 — importação e revisão local

R13.3 permanece concluído para o caso local: ADR 0023 e o relatório GLOBAL_IMPORT
registram autorização, conversão e conferência de integridade das 117 notas.
Isso não equivale a revisão semântica humana individual, não libera G2 geral e
não autoriza Memory.

## Registros atualizados

- Plano residual: R13.1 registra o bloqueio de rollback e os resultados do
  preflight autorizado;
  R13.2/R13.4 estão decididos pela ADR 0030.
- Plano principal arquivado: remove referências obsoletas a ADR 0029,
  atualiza o estado de R13.3 e documenta que a importação alterou o HOME real,
  mantendo o aceite G2 aberto.
- Índice de ADRs: registra 0030 como Accepted; próximo número livre 0031.
