# Preparação D4 / G2 — inventário e proposta de recuperação

Data: 2026-10-19. Alvo observado: `/home/bill/.positronic`. Revisões de
referência: superprojeto `965f96a7b193611cd341754bc61052820c0fa0a8`, fork
`83ac953e4599944b195feb43cb4f57d80467eb8f`. **G2 permanece aberto.**

## Inventário sem escrita

Entre `2026-10-19T15:16:48.407765Z` e `15:16:48.413611Z`, consulta direta
por `lstat`/`scandir`, sem seguir symlinks, ler corpos, conectar SQLite ou
importar o runtime. Só o relatório em `/tmp` e esta evidência no repositório
foram gravados. Não se chamou seed, locks, índices ou repair/dry-run.

| Árvore relativa ao alvo | Arquivos regulares | Diretórios descendentes | Bytes lógicos de arquivos | Arquivos `.sqlite`/`.db` |
|---|---:|---:|---:|---:|
| `journals/global` | 118 | 3 | 213797 | 0 |
| `journal-state` | 10 | 1 | 1274542 | 2 |
| `journal-backups` | Ausente | — | — | — |
| `memory` | 5 | 6 | 400421 | 0 |

Nas três raízes presentes: modo 0700, UID/GID 1000:1000; zero symlinks
observados e zero erros de leitura de metadados. Contagens incluem arquivos
auxiliares; **118 arquivos não significam 118 notas**. Bytes são tamanhos
lógicos, não ocupação de disco nem cobertura integral de quota.

Não houve pausa de writers, snapshot coerente, validação de schema/ACL,
revisões, projeção Memory ou conteúdo dos bancos. Ausência da árvore local
`journal-backups` não prova ausência de backup externo. Não se verificou
nenhum backup externo. Metadados originais estão em
[`f3p-2026-10-19/g2-metadata.json`](./f3p-2026-10-19/g2-metadata.json).

O histórico registra 117 entradas importadas, repair de 115 e duas
supressões; esta leitura não revalida essas contagens semânticas. O backup
dos quatro arquivos legados removidos em 15/10 continua sem evidência,
assim como a resolução da divergência histórica da nota cold. Não inferir
autorização para reativar, converter ou fazer backfill.

## Proposta para revisão antes da operação

Nenhuma ação abaixo está autorizada por F3.P. O plano executável final deve
identificar cada processo, destino, comando e revisão depois de C10/C11 e
do ensaio em cópia isolada. Proposta de destinos, ainda não criados:
`/srv/positronic/backups/g2-<corte-UTC>/` para backup externo ao alvo e
`/tmp/positronic-g2-rehearsal-<id>/` para ensaio privado.

1. **Preflight:** atualizar inventário, identificar todos os writers do HOME
   (servidor, Heartbeat, Dream, workers/outbox e CLIs), backends e bancos
   reais; localizar backups externos/restauráveis e resolver a divergência
   cold com o operador. Concluir revisão editorial humana do alvo.
2. **Autorização por alvo/ação:** apresentar paths exatos, bytes/capacidade,
   pausas, cópia, replay, validação, rollback e cleanup. Obter decisão do
   operador antes de pausar processo, criar backup/cópia do estado, modificar
   HOME ou invocar comandos que escrevam auditoria. G2 não é autorização
   herdada da antiga importação.
3. **Corte coordenado:** pausar todos os writers autorizados; confirmar
   quiescência, sem considerar arquivo de lock isolado prova suficiente.
   Capturar epoch/corte, revisões e todas as dependências em uma unidade
   consistente. Se houver writers ou incoerência, abortar sem replay.
4. **Backup verificável:** copiar bundle, manifests, ACL/revisões/operações,
   outbox/SQLite e sidecars pertinentes, Memory/settings/coordenador/
   gerações, identidade/policy e demais dependências inventariadas; preservar
   modos/ownership e produzir manifesto/hash privado. Não tratar export de
   sessão nem backup de legado como backup integral. Abrir/restaurar apenas
   em cópia e comprovar correspondência antes de liberar escrita no alvo.
5. **Ensaio isolado:** usar HOME e portas próprios, offline por default,
   schedulers/LLM/MCP desativados; conferir que nenhum path/token aponta ao
   HOME real. Exercitar recuperação/replay e validação Memory conforme
   backend pertinente, sem converter Graphify para SQLite por inferência.
   Testar duas supressões e preservação da nota cold, sem reativá-las.
6. **Replay autorizado:** revalidar o corte e executar somente o lote
   identificado. Comparar commit canônico, outbox e publicação Memory por
   bundle/note/revisão, com reautorização atual; não repetir importação ou
   backfill concluído. `pending`, `unavailable` e `synced` são estados distintos.
7. **Rollback demonstrado:** enquanto o corte permanecer fechado, restaurar
   em cópia o backup e provar invariantes. Se writers tiverem sido retomados,
   pausar novamente e capturar um segundo corte/backup; preservar todas as
   notas/revisões posteriores ao primeiro corte em ramo/cópia separada.
   Não sobrescrever o HOME inteiro com snapshot antigo. Reconciliar deltas
   com CAS e revisão humana antes de restaurar no alvo; conflito ou fonte
   sem backup interrompe a operação, mantendo originais e evidências.
8. **Retomada/cleanup:** somente após validação e decisão do operador;
   sem purge/GC, remoção automática de backups ou cleanup do HOME legado.
   Relatório final registra limites e resultados reais, incluindo notas
   posteriores preservadas e teste de restore.

Um backup novo pode sustentar rollback ao novo corte, mas não reconstrói os
arquivos legados ausentes. Sem fonte verificável, não alegar rollback da
importação de 15/10 nem fechar G2 por equivalência. O plano final deve
explicitar essa limitação e manter o gate aberto se não demonstrar recuperação
segura. Ensaio em cópia também não fecha o aceite no alvo real.
