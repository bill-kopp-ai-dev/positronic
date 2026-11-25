# Contrato de manutenção do Journal — J-17

> Documento histórico recuperado do commit `d63d22c515ca` em 2026-11-02.
> Os resultados abaixo conservam suas datas e não qualificam o código atual.
> Registro de execução concluída: [Stage-2](../../positronic/docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> A [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md) define o agente nativo
> como alvo. Os contratos de Journal e as condições de recuperação aqui
> descritos continuam relevantes; a qualificação na nova instalação está pendente.


Contrato privado conferido em 2026-10-15, sob a [ADR 0028](../../positronic/docs/decisions/0028-journal-operational-contract.md).
Consolida as ADRs 0023–0027 e descreve o código entregue até J-16. Não libera
produção ou conversão do HOME. O [plano Journal arquivado](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md)
preserva os gates históricos; a [ADR 0030](../../positronic/docs/decisions/0030-journal-retention-and-purge-policy.md)
registra a decisão posterior de retenção. A qualificação da transição nativa
é acompanhada em [F5](../../positronic/docs/plans/closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md).

## Fonte e autoridade

Notas OKF e estado privado aceito (identidade, ACL, revisões e intenções) são
canônicos. O índice e a Memory são projeções. `Origin.file` usa
`(bundleId, noteId)` estável; Evidence versiona a revisão material e Support
conserva as restrições da origem. Mover arquivo não cria identidade nem grants.
Rebuild só reconhece fontes registradas e preserva suportes independentes.

| Ação | Autoridade necessária e efeito |
|---|---|
| Append/update factual | Agente autorizado pela sessão e policy; operador solicita composição ao agente |
| Snapshot Dream | Delegação runtime específica `journalize-dream`, fonte/destino autorizados, snapshot estruturado; não permite update/archive |
| Proteção, restore, resolução de review, repo-maintenance | Operador autorizado pelas permissões correspondentes; proteção não pode ser removida por skill |
| Lifecycle/review | Papéis e permissões específicos em JournalAccess; delegação runtime diária só permite `cool`/`archive` fixados no plano |
| Reforço útil | Agente autorizado e evidência deduplicada de uso; contador operacional, sem alterar importance, decay, confiança ou revisão material |
| Compactação | Agente autorizado; síntese durável e semanticamente revisada antes de substituir/arquivar fontes, preservando proveniência e ACL |
| Inventário global de disco | Operador local com `journal_maintenance` global permitido; leitura de projeto não concede estatísticas de outros projetos |

HTTP autenticado representa operador. Skills `memory-maintenance`, `memory-care`
e `/memory-care` orientam o agente; não concedem autoridade. Edição externa do
YAML, inclusive proteção, é divergência e exige resolução autorizada.

`cold`, archive, `deprecated` e revisão bloqueadora excluem a nota do contexto
padrão imediatamente. Reforço não aquece nota nem fecha revisão automaticamente.
Scans de busca/renderização/manutenção não contam como uso útil. Grau zero só
vale com cobertura completa autorizada; ACL insuficiente ou indisponibilidade
resultam em `unknown`. Grau positivo não tem limiar automático de descarte.

## Outbox e resultado de operações

Intenção durável precede publicação canônica. A outbox servidor revalida grants
e ordena revisões materiais/de autorização; retry conserva a identidade do
request e não cria outra nota. Supressão/retração afeta só a origem Journal e
impede que versão antiga volte ao recall durante atraso, archive ou rebuild.

`committed: true` confirma a publicação local. `projectionStatus`/`syncStatus`
informam separadamente índice e Memory; `synced` exige acknowledgement Memory
e marcador durável. Falha depois do commit não autoriza repetir append com nova
chave. Consultar a operação com o mesmo handle, sob autorização atual. Handles
normais expiram em 30 dias; o retry expirado é recusado. O snapshot Dream usa a
identidade durável própria da ADR 0025.

## Tarefas e estados

Não há outro scheduler. As tarefas são verificadas na oportunidade admitida do
Heartbeat global após `nextDueAt`. Intervalos default: Journal 30m, manutenção
1d, revisão de compactação 7d. Manutenção deve ter intervalo maior que Journal;
compactação maior que manutenção. Mínimo absoluto de 60s; Heartbeat de 6h não
executa a tarefa de 30m a cada 30m. Busy/atrasos prolongam a espera.

Configuração de manutenção persiste em `$POSITRONIC_HOME/heartbeats/tasks.sqlite`,
com revisão CAS, `policyVersion: journal-maintenance-v1`, sessões fonte,
delegações, budgets e relatórios por fonte. Inspeção → candidatos → dry-run
durável → ações permitidas → reconciliação → relatório. Revisões do plano ficam
fixas antes da primeira ação; falha e budget esgotado mantêm trabalho devido.

| Camada | Valores reais | Interpretação |
|---|---|---|
| Settings | `enabled`, `revision`, `nextDueAt` | Pause desabilita e incrementa revisão; tarefa ausente não foi configurada |
| Dispatch | `skipped`, `succeeded`, `pending`, `failed` | `skipped` inclui não devida/claim ocupado; `pending` conserva vencimento; sucesso avança a próxima oportunidade |
| Relatório por fonte | `dry-run`, `reconciled`, `failed` | Plano persistido, reconciliação canônica ou falha; não certifica sync Memory |
| Candidato | `planned`, `committed`, `pending-agent`, `denied`, `failed` | Revisão fixada, commit local, síntese aguardando agente, ação não delegada ou falha; falhas retomáveis voltam a `planned` |

`reconciled`/`succeeded` podem incluir candidatos `denied` ou `pending-agent`.
A tarefa semanal não sintetiza texto nem arquiva fontes por conta própria.
Relatórios são substituídos pelo resultado mais recente por destino, até 128
destinos e 256 KiB por relatório; retirar sessão remove seu relatório, sem
apagar notas/outbox/intenções/backups.

## Comandos disponíveis

O servidor OKF precisa de `POSITRONIC_JOURNAL_OKF=1`. Os comandos `heartbeat`
abaixo são administrativos locais no mesmo HOME. Os comandos `journal note`
usam servidor autenticado (`--server` ou `POSITRONIC_SERVER_URL`, token via
`POSITRONIC_TOKEN`). `<../target>` é nome/key registrado ou `global`, nunca path.

Inspecionar antes de configurar:

```sh
positronic heartbeat status
positronic heartbeat journalize-dream status
positronic heartbeat memory-maintenance status
positronic heartbeat memory-maintenance disk
positronic journal note storage-stats <../target>
positronic journal note aging-candidates <../target>
positronic journal note repo-maintenance <../target> --rebuild-index
```

`status` de manutenção retorna as duas tarefas; `--task` seleciona qual
configurar/pausar. Leia a revisão da tarefa desejada. Exemplo para HOME isolado
aprovado, tarefa ainda ausente (`revision: 0`), Heartbeat já configurado e fonte
autorizada; sem `--delegate`, a execução é inspeção/dry-run:

```sh
positronic heartbeat memory-maintenance enable --session ses_SOURCE \
  --expected-revision 0 --every 1d --acknowledge 'MEMORY MAINTENANCE'
positronic heartbeat memory-maintenance enable --task memory-compaction \
  --session ses_SOURCE --expected-revision 0 --every 7d \
  --delegate compact --acknowledge 'MEMORY MAINTENANCE'
```

Na diária, `--delegate cool` e `--delegate archive` são escolhas separadas;
`compact` só cabe na semanal. Os exemplos não habilitam delegações por padrão.
Cada `enable` envia a configuração completa, preenchendo flags omitidas com
defaults; não é PATCH. Ao reconfigurar, informe todas as sessões e settings que
quer conservar, usando a revisão atual e o acknowledgement.

| Flag | Campo persistido | Default / limites |
|---|---|---|
| `--session` | `sessionIDs` | Obrigatório; 1–128 sessões distintas |
| `--every` | `everyMs` | 1d diária / 7d semanal; 60s–30d, respeitando a ordem entre tarefas |
| `--delegate` | `delegation` | Vazio; ações distintas permitidas para a tarefa |
| `--cold-days` | `coldDays` | 90; inteiro 1–3650 |
| `--archive-days` | `archiveDays` | 180; inteiro 1–3650, maior que cold |
| `--max-sources` | `maxSources` | 4; 1–128 |
| `--max-notes` | `maxNotes` | 20 por fonte; 1–100 |
| `--max-actions` | `maxActions` | 5 por dispatch; 1–20 |
| `--max-bytes` | `maxBytes` | 131072; 8192–262144 |
| `--max-duration-ms` | `maxDurationMs` | 30000; 1–60000; limita admissão de trabalho, sem interromper commit |
| `--expected-revision` | CAS da tarefa | Obrigatório para enable/pause; inteiro não negativo |
| `--acknowledge` | Consentimento validado ao habilitar | `MEMORY MAINTENANCE` |

Idade usa timestamp material canônico, não mtime; compactação exige também mais
de seis meses de calendário, mesmo com threshold menor. `everyMs` é campo de
settings; a flag CLI é `--every`. Não existem flags `--preset` ou `--everyMs`.

Journal Dream tem CLI própria:

```sh
positronic heartbeat journalize-dream enable --session ses_SOURCE \
  --every 30m --batch-size 20 --backfill none --acknowledge 'JOURNALIZE DREAM'
positronic heartbeat journalize-dream pause
```

`--backfill none|available` é obrigatório no enable. Essa CLI obtém a revisão
atual internamente; não aceita `--expected-revision` como a de manutenção.
Ela também preserva prompt/cadência do Heartbeat existente.

## Pause e revogação

Use a revisão retornada pelo status para cada tarefa (exemplos com placeholders):

```sh
positronic heartbeat memory-maintenance pause --expected-revision <../revision-diaria>
positronic heartbeat memory-maintenance pause --task memory-compaction \
  --expected-revision <../revision-semanal>
```

Pause invalida workers da revisão anterior. Para revogar apenas uma ação,
reenvie a configuração completa via `enable`, omitindo essa ação de `--delegate`;
para retirar uma fonte, omita sua sessão. Releia status em conflito CAS e revise
o plano. Claim, policy, fonte, revisão, proteção e grau são revalidados antes
das mutações. Não há transferência por timeout de claim pertencente a processo
vivo. Revogação não desfaz um commit já publicado; confira operação e revisões.

`positronic heartbeat pause` suspende o Heartbeat inteiro e afeta todas as suas
tarefas. É um controle global explícito; para interromper só manutenção use as
pausas específicas. Retomar manutenção usa `enable` completo e nova revisão.

## Capacidade e retenção

Tetos aprovados: 8 KiB por documento, 512 notas/4096 operações por bundle,
16 MiB por bundle/estado e 64 MiB nas raízes Journal. Reserva mínima de recovery
64 KiB; avisos locais 12/14 MiB. `JournalDisk.policy` aceita overrides
programáticos que só reduzem tetos e não reduzem reserva, com
`warn < critical <= hard`; não há flag CLI para elevar a quota.

Admissão gerenciada de Journal/outbox/backups/exportações compartilha lock por
HOME e contabiliza intenções, temporários e projeções. Inventário mostra bytes
aparentes/alocados, livre, categorias e pressão, deduplicando inodes. Memory,
Heartbeats e SQLite compartilhado são observados separadamente:
`coverage: partial`, `memoryQuotaEnforced: false`. Não é quota da VPS nem cobre
writes externos, snapshots do filesystem ou todos os writers Memory/Dream.

Saturação, inclusive por dados protegidos, bloqueia crescimento e expõe o
diagnóstico. Preserve veto de proteção, fontes e recovery; revise exportação,
retenção ou expansão com o operador. Exportações e backups também consomem
espaço. Archive e compactação preservam originais e podem aumentar o uso.

Retenção física é `retain-all-until-policy`: não há purge de notas/archives,
backups, tombstones ou gerações Memory. Coleta futura de gerações pertence à
Memory e respeita leases. A coleta limitada de resultados terminais expirados
de requestId e a substituição de relatórios operacionais não autorizam descarte
de intenções incertas, outbox ou conteúdo. Rebuild explícito de índice requer
orçamento temporário; housekeeping não cria `.git`, executa VACUUM ou git gc.

## Falhas e recuperação

| Situação | Conduta operacional |
|---|---|
| ACL perdida/revogação | Suspender ação; reautorizar por servidor. `unknown` não prova isolamento. Não reconstruir ACL a partir do Markdown/grafo |
| Commit com resposta incerta | Consultar `journal note operation <../target> --request-id <../handle>` antes de qualquer nova escrita |
| Índice atrasado/divergente | Preservar notas/estado; inspeção `repo-maintenance --rebuild-index` é dry-run. Rebuild aprovado usa também `--execute`, com capacidade temporária e autoridade administrativa |
| Memory indisponível/pending | Preservar outbox, revisão e marcador; retry/replay autorizado. Não declarar sync nem inserir cópia manual |
| Síntese ruim ou LLM indisponível | Manter proposta pendente e fontes; não arquivar sem síntese durável validada. Custos/qualidade/latência LLM não são garantidos pelo budget determinístico |
| Restore de nota arquivada | Usar `journal note request <../target>` e `journal note restore <../target> <../noteId> --request-id <../handle> --expected-revision <../revision> --reason <../motivo>`; nunca mover arquivo manualmente |
| Disco crítico | Pausar tarefas com crescimento, preservar recovery, inspecionar pressão e planejar capacidade. Não iniciar VACUUM/backup sem espaço temporário |

Restore de nota é operação autorizada, com CAS, colisões recusadas e replay; não
equivale à restauração de um HOME inteiro. Para backup consistente do HOME,
pause todos os writers pertinentes, aguarde operações em curso e preserve
documentos/archives, identidade, ACL/revisões aceitas, intenções/resultados,
outbox/publication markers e manifestos das gerações pertinentes. Copiar SQLite
ativo sem protocolo consistente não constitui backup validado. Guarde a cópia
privada fora do bundle e verifique hashes.

Ensaie recuperação em HOME isolado, com writers pausados: confira hashes,
identidades/colisões, autorização atual, reconciliação de índice e replay Memory
sem duplicação/ressurreição antes de retomar. Não substitua ACL atual por grant
antigo do backup. Migração/rollback legado segue o playbook J-8 no README do
pacote. Destino, durações, janela de purge e ensaio completo de recuperação
continuam pendentes em G6; este contrato não inventa comando de restore de HOME.

## Journal Navigator

`/journal-navigator` e `/journal` abrem a mesma rota;
`/journal-read` e `/journal-add` continuam conversacionais. O alvo inicial é o
projeto fornecido pela rota de origem ou `global`, sem fallback para outro
journal quando houver recusa. `Esc` preserva o retorno à sessão de origem.

| Tecla | Contexto e operação |
|---|---|
| `t` | Selecionar global ou projeto registrado; substitui o antigo `p` de J-18 |
| `1..4`, `5` | Lista: Active, Cold, Protected, Needs review, Archived |
| `/`, `j/k`, setas, `Enter` | Busca no servidor, seleção e detalhe |
| `Tab`, `Shift+Tab` | Alternar lista/detalhe |
| `[`, `]`, `i`, `o` | Content (Markdown), Activity (ciclo/revisões/auditoria), Technical (IDs/revisões/sync), documento OKF |
| `Ctrl+U` | Limpar busca aplicada ou o campo de busca |
| `n`, `b`, `Home` | Próxima página, anterior, primeira |
| `c`, `a` | Esfriar, reativar |
| `m` | Abrir seletor de destino: Active, Cold, Protected, Pending Review ou Archived |
| `r`, `R` | Sinalizar, resolver/reconhecer/reabrir uma revisão |
| `p`, `P` | Proteger, desproteger |
| `X`, `U` | Arquivar, restaurar nota arquivada |
| `s` | Estatísticas/candidatos autorizados; `s`/Esc retorna |
| `h`, `H` | Primeira/próxima página da auditoria no detalhe de ciclo |
| `F5` | Atualizar, reautorizar e consultar commits incertos |
| `?`, `Esc` | Ajuda, voltar |

Em terminais a partir de 120 colunas, a lista ocupa aproximadamente 35% da
área (36–60 colunas); em 80×24, Enter abre o detalhe e Esc retorna à lista,
preservando busca e seleção. O título completo fica no detalhe e o corpo tem
largura de leitura de até 96 colunas. Markdown é renderizado com links inertes,
inclusive em tabelas; OKF continua disponível como documento literal. As datas
`Generated` identificam geração/importação do documento, sem atribuí-las ao
evento legado. Metadados completos ficam em Technical.

O escopo permanece visível no cabeçalho; `t` aceita `global` ou nome/chave de
projeto registrado. A busca é incremental no servidor; Enter **e Esc** ao sair
da edição preservam a consulta. `Ctrl+U` limpa a consulta. A lista distingue
janela visível, itens carregados e total autorizado da consulta, sem estimar
totais das demais categorias. Filtros vazios, busca vazia, carregamento e falha
apresentam orientações distintas. Esc fecha primeiro um painel temporário,
depois volta à lista e finalmente à rota de origem.

Saúde (`s`) separa Notes, Storage, Synchronization e Review candidates, com
blocos empilhados em telas menores. Barras numéricas distinguem uso do escopo
e total Journal; Memory é apenas observada. Cobertura, amostra/cache e política
aparecem separadamente. Candidatos usam títulos já carregados por leitura
autorizada, quando disponíveis; os demais usam noteId. Os diagnósticos não
atestam validade factual. `?` organiza navegação, leitura, ações e recuperação.

O seletor `m` usa `j/k` ou setas e Enter apenas abre a revisão. As categorias
são sobrepostas: Active/Cold representam ciclo de vida; Protected e Pending
Review podem coexistir com ambos. O menu não desprotege nem resolve revisões.
Cada efeito mutante exige motivo e a frase `MOVE <../Destination> <../noteId>`.
O filtro `Needs review` usa o destino canônico `Pending Review` na confirmação.
Pending Review exige kind explícito e confiança inicial 0.5. `Tab`/`Shift+Tab`
alternam o foco entre motivo, tipo e confiança; as setas escolhem os valores.
O seletor mostra efeito, destino já satisfeito e bloqueios calculados com o
planner e os direitos atuais, sem inferir autorização da categoria. Ao mover
uma nota arquivada, Restore é confirmado primeiro; depois a nota é relida diretamente e qualquer efeito
restante exige nova revisão e confirmação. Se não autorizado, permanece
restaurada e o resultado parcial é informado.

Os formulários capturam letras/números no campo de texto. `Tab`/`Shift+Tab`
alternam campos com foco visível; `←`/`→` (ou `↑`/`↓`) escolhem tipo/revisão
e confiança/estado. Motivo é obrigatório. `PageUp`/`PageDown` rolam a revisão
sem sair do formulário. A etapa de identidade mostra a frase integral, com
destino canônico e noteId completo, sem abreviação. Para proteção, desproteção,
arquivo e restore individuais, Enter avança para uma confirmação como `ARCHIVE <../noteId>`, fixando alvo/revisão. Troca de
seleção/projeto ou revisão/direitos atualizados cancela a confirmação. O
servidor revalida permissões e CAS. Notas protegidas continuam legíveis e
revisáveis, conforme os grants; esfriar e arquivar ficam bloqueados.

Após commit, a TUI invalida lista, detalhe e métricas e informa o estado real
da sincronização. `committed` com sync pending não é falha. Em timeout ou
resposta incerta, consulta `/operations?requestId=...`, sem reenviar mutação
ou criar outra intenção. F5 repete a consulta; a nota fica bloqueada para
nova mutação enquanto o resultado for desconhecido. Até oito operações ficam
em memória por conexão, inclusive ao reabrir a rota. A aba Activity mostra
requestId/operationId para consulta pela CLI; após encerrar o processo, use o
handle já registrado para inspecionar o resultado. Abortar HTTP não desfaz
um commit. Revogação que impede consulta mantém o resultado como desconhecido.

A auditoria pertence ao Journal: `GET .../notes/:noteId/history`, páginas de
até 20 eventos com cursor vinculado a nota, geração e autorização. Eventos
agregados indicam sua contagem; revisões aparecem quando a intenção durável
ainda está retida. Nenhuma ação humana é inserida em Heartbeat history.
`related_actions` são sugestões textuais filtradas por permissões, sem
execução automática. Ações reconhecidas: inspect/read, protect/unprotect,
cool/activate, review/resolve, archive/restore. Não há editor, `$EDITOR`,
purge, compactação textual nem botão de repoMaintenance.

Estatísticas são carregadas por `s`, mantidas por até 30 segundos e invalidadas
após mutação; F5 força uma nova autorização. As contagens e a cobertura de
índice são do alvo autorizado; active/cold excluem arquivo, protected/review
podem incluir histórico e se sobrepor. Pending review conta também flags que
não bloqueiam recall. O grafo distingue synced/pending/unavailable. Bytes
globais exigem administração global; leitura de projeto não a concede.
A cobertura de disco é parcial e a quota de Memory não é imposta. A amostra
traz data, pressão textual e caminhos de revisão, sem depender de cor.
Em critical/hard: "limite/espaco exigem revisao de retencao ou capacidade";
revisar um dry-run ou solicitar `/memory-care` na sessão. Arquivar e VACUUM
não garantem ganho físico. A abertura da TUI não chama LLM nem reforça notas.

Importância é prioridade operacional, `verified.at` é confirmação factual,
`last_reinforced_at` é reforço com evidência e `last_used_at` é uso significativo.
Campos ausentes aparecem como não registrados; nenhum deles é score de
verdade. O conteúdo/documento fica inerte, com controles ANSI/OSC removidos.
O layout usa duas panes a partir de 120 colunas e pane alternável abaixo disso.
São mantidos até 50 summaries, um detalhe, 20 eventos e até 512 candidatos;
a janela renderizada depende da altura. Cada resposta tem teto de 256 KiB e
prazo de 15 segundos; um servidor antigo sem metadados de manutenção permite
leitura, mas não habilita ações.

## Evidência e pendências

O [relatório J-16](../../positronic/docs/plans/closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md) registra
testes privados de restart, claims/fencing, quotas, retenção, Graphify/SQLite e
smoke do Heartbeat real com provider fake em HOME temporário. O teste não mede
qualidade semântica de síntese nem economia física. J-17 foi conferida por leitura
dos contratos/CLI/dispatcher e revisão de links/diff; não reexecuta esse piloto.

O plano histórico registra os resultados obtidos em fixtures para bridge,
writers e gestão, bem como pendências da época relativas a G2 e G6. A
ADR 0030 posterior define retenção sem purge físico; não interprete a lista
histórica como autorização para apagar dados ou como uma decisão pendente.
Navigator J-18–J-21/G5 foi validado em HOME isolado com
renderer OpenTUI e servidor HTTP autenticado por tokens de fixture; ver
[relatório](../../positronic/docs/reports/POSITRONIC_JOURNAL_J19_J21_EXECUTION_2026-10-15.md).
Atualizar decisões e evidências antes de ativar cada gate. Nenhuma automação,
conversão ou coleta física foi habilitada no HOME real nesta ratificação.

Fontes de implementação: [CLI Heartbeat](../../packages/opencode/src/cli/cmd/positronic-heartbeat.ts),
[CLI notas](../../packages/opencode/src/cli/cmd/positronic-journal-note.ts),
[TaskStore](../../packages/opencode/src/heartbeat/task-store.ts),
[dispatcher](../../packages/opencode/src/positronic/journal/maintenance-dispatcher.ts),
[runtime](../../packages/opencode/src/positronic/journal/maintenance-runtime.ts),
[JournalAccess](../../packages/opencode/src/positronic/journal/access.ts),
[disco](../../packages/positronic-journal/src/disk.ts).

## Diagnóstico de projeção Memory — issue 0013

Commit canônico e publicação Memory têm confirmações distintas. No Navigator,
`projectionStatus.memoryDiagnostic` diferencia fila (`queued`), retry após falha
(`retrying`), publicação confirmada (`synced`), ausência de intenção (`not-enqueued`),
falha terminal (`failed`), indisponibilidade global (`unavailable`), fonte não elegível
(`ineligible`) e revisão divergente (`stale`). `retryable` informa se existe trabalho
recuperável; disponibilidade global pode ser falsa mesmo com retry agendado.

A tela aberta acompanha trabalho recuperável por consultas autorizadas e limitadas;
conclusão da publicação não exige F5. Mudança de revisão ou falha de reautorização
invalida a leitura exibida; F5 obtém novamente o contexto atual. Uma atualização
apenas da projeção preserva seleção, scroll e texto de confirmação.

Sem intenção ou com falha terminal, revisar a fonte e o diagnóstico operacional.
Não repetir um append já committed nem alterar diretamente status/publication markers.
Memory ausente requer revisão do status e da criação administrativa existente;
abrir Journal não cria geração. Notas cold, arquivadas, deprecated, com revisão
bloqueadora ou suprimidas não participam do recall padrão.

Saúde agrega notas autorizadas ativas e arquivadas, expõe retry/falha/ausência de
intenção e mostra sua cobertura. Página e índice agregam apenas os itens devolvidos,
portanto seus indicadores não certificam o bundle inteiro. Diagnósticos não contêm
corpos nem mensagens arbitrárias do backend.

Detalhes e resultados estão no [plano de correção arquivado](../../positronic/docs/plans/closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md).
