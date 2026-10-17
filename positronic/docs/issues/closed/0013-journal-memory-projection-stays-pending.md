# Issue 0013 — Journal: pendências de Memory podem ficar sem recuperação e a TUI conserva `Sync: pending`

| Campo | Valor |
| --- | --- |
| Status | Resolvida: runtime corrigido; 115 revisões atuais projetadas e publicadas; duas supressões preservadas. Uma divergência histórica do manifesto numa nota `cold` ficou registrada para auditoria separada. |
| Severidade | Alta para descarte indevido de intenções de projeção; média para inconsistência dos indicadores. Não foi demonstrada perda do documento canônico. |
| Projeto | `alternative-positronic`; runtime no submódulo `source/opencode` |
| Componentes | `@positronic/journal`: outbox, sync, bundle-store e contratos; `JournalAccess`/`MemoryAccess` no servidor; Journal Navigator na TUI |
| Aberto em | 2026-10-16 |
| Origem | Operador abriu uma nota no Journal Navigator e perguntou: “Todas as notas estão marcadas como `Sync: pending`. O que isso significa?” |

## Sintoma relatado e limite da investigação

O relato original registra o Journal Navigator em HOME isolado, rota
`/journal-navigator`, com escopo inicial `global`. Nas notas identificadas pelos
títulos `Percival — 2026-10-06T16:52:53.197Z — 18` e
`cevap-unesp — 2026-10-04T23:49:33.848Z — 12`, o cabeçalho mostrava
`Sync: pending` e o painel técnico mostrava `index current · memory pending`.

Isso demonstra o indicador observado, mas não identifica o estado da outbox,
a revisão projetada ou a disponibilidade da Memory. As datas dos títulos não
provam quando a projeção entrou em fila nem há quanto tempo está pendente.
Esta análise não inspecionou o HOME nem as entradas dessas notas.
**A causa específica do relato permanece em aberto.**

## Correção do diagnóstico anterior

**A ponte Journal → Memory já existe e `synced` é atingível no produto.**
A hipótese inicial de ausência de reconciliador foi refutada pela leitura do
código e pelo teste integrado de processo.

O caminho implementado é:

1. A mutação confirma o documento canônico pelo `BundleJournalStore`.
2. [`JournalAccess.syncSource`](../../../source/opencode/packages/opencode/src/positronic/journal/access.ts)
   obtém a fonte autorizada, enfileira a intenção durável e chama `JournalSync.drain`.
3. O adaptador chama [`MemoryAccess.journalCommit`](../../../source/opencode/packages/opencode/src/positronic/memory/access.ts).
4. Após acknowledgement da Memory, o dreno persiste `sent` e o marcador
   `published`. A recuperação existente revalida fonte, sessão e autorização
   no startup e agenda novas tentativas quando há trabalho recuperável.
5. [`JournalAccess.noteRead`](../../../source/opencode/packages/opencode/src/positronic/journal/access.ts)
   consulta o status da fonte e substitui o estado provisório do store na resposta.

O `BundleJournalStore` não depende do runtime Memory e retorna estados
provisórios. A ausência de uma atribuição literal `memory: "synced"` nessa
camada não demonstra ausência de integração: o servidor compõe o valor
obtido dinamicamente da outbox.

Também é incorreto concluir que os contadores HTTP estão sempre neutralizados
pelo fallback do store. [`JournalAccess.storageStats`](../../../source/opencode/packages/opencode/src/positronic/journal/access.ts)
já substitui `graphSync` por contadores calculados nas notas autorizadas quando
`sourceStatus` está disponível. Nesse caminho, `coverage` fica fixado em
`partial`; o fallback inferior usa `unavailable`.

O contrato vigente usa memória global por HOME, conforme as ADRs
[0022](../decisions/0022-global-memory-evidence.md),
[0024](../decisions/0024-journal-memory-source.md) e
[0028](../decisions/0028-journal-operational-contract.md). “Projeto sem cápsula”
não é o critério de disponibilidade do storage atual. Não criar outro
reconciliador nem ligar o pacote Journal diretamente ao runtime Memory.

## Achados anteriores à correção

### 1. O dreno de uma mutação pode invalidar pendências de outras notas

[`syncSource`](../../../source/opencode/packages/opencode/src/positronic/journal/access.ts)
drena a outbox compartilhada. Seu callback `current(entry)` ignora a entrada
recebida e consulta sempre `target`, `noteId` e `principal` da mutação atual.

[`JournalSync.drain`](../../../source/opencode/packages/positronic-journal/src/sync.ts)
pode reclamar um lote de fontes distintas. Quando o callback retorna B para uma
entrada de A, a verificação de identidade/revisão interpreta a diferença como
obsolescência e chama `markDead` com `source-or-authorization-changed`.
A fonte A pode continuar válida.

Reprodução determinista com a outbox real e a mesma lógica de callback fixo,
sem subir o serviço completo:

| Etapa | Resultado |
| --- | --- |
| Consultar uma fonte sem entrada | `sourceStatus = pending`; `hasRecoverable = false` |
| Enfileirar A e B; drenar com `current` fixado em B | `committed = 1`, `skipped = 1` |
| Inspecionar a outbox | A em `dead`; B em `sent` com publicação confirmada |
| Consultar os estados públicos | A em `pending`; B em `synced` |
| Consultar recuperação após o lote | `hasRecoverable = false` |

Isso confirma o mecanismo de descarte indevido. Falta uma regressão pelo caminho
real de `JournalAccess.syncSource` com backlog de múltiplas fontes. A reprodução
não prova que esse mecanismo afetou as notas do relato.

### 2. `pending` reúne fila, ausência de intenção e falha definitiva

[`Outbox.sourceStatus`](../../../source/opencode/packages/positronic-journal/src/outbox.ts)
retorna `synced` para uma entrada da revisão consultada em `sent` e
`published = 1`. Os demais casos retornam `pending`, inclusive banco ausente,
nenhuma entrada para a revisão e entrada `dead`.

Já [`hasRecoverable`](../../../source/opencode/packages/positronic-journal/src/outbox.ts)
não considera entradas `dead` nem fontes nunca enfileiradas. O indicador pode
sugerir espera sem trabalho agendável. A outbox conserva tentativas, erro e
próximo retry, mas esses diagnósticos não chegam ao contrato de saúde da TUI.
O wrapper de status também converte falhas ao obter a fonte em `unavailable`,
sem distinguir inelegibilidade de indisponibilidade.

### 3. As superfícies não compõem o mesmo estado

O detalhe e parte das mutações usam o status da outbox.
[`noteList`, `noteSearch` e `noteIndex`](../../../source/opencode/packages/opencode/src/positronic/journal/access.ts)
delegam ao store sem composição equivalente; a página conserva `memory: pending`.
`operation` também delega ao store, permitindo divergência entre resultado
recuperado e leitura atual.

O rodapé pode permanecer em `Memory pending` mesmo quando a nota aberta está
sincronizada. O agregado de página precisa explicitar seu universo; não deve
ser confundido com o estado de uma nota ou de todo o bundle.

Além disso, `noteRead` e `mutationStatus` atribuem `syncStatus` diretamente ao
estado Memory. A descrição anterior desse resumo como combinação de índice e
Memory não corresponde a essa implementação. A correção deve definir sua
precedência, inclusive para índice pendente com Memory sincronizada.

### 4. Uma nota aberta não acompanha a conclusão em segundo plano

[`createJournalNavigation.select`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/journal/navigation.ts)
faz uma requisição de detalhe ao selecionar a nota. Não há polling nem assinatura
da conclusão da projeção. Uma resposta `pending` permanece até nova consulta,
mesmo que o servidor termine a publicação depois.

O painel de saúde tem cache, mas não atualização periódica própria. A renderização
dos valores recebidos funciona; sua aquisição e invalidação são parte da lacuna.

## Remediação executada no bundle importado

A auditoria somente leitura confirmou que o bundle atual tem 117 registros,
nenhuma intenção em `journal_outbox`, duas supressões e uma geração Graphify
disponível. As duas amostras da issue estão ativas e elegíveis pelos metadados;
seus estados ACL precisam ser revalidados durante a aplicação. O relatório de
integridade anterior já conferiu hashes e documentos canônicos.

O comando local `positronic journal projection-repair` foi implementado com
simulação por padrão, aplicação explícita, autorização/revisão revalidadas por
fonte, exclusão de supressões e grupos sequenciais limitados. A simulação
encontrou 115 notas ativas elegíveis e nenhuma supressão entre elas. O piloto
terminou `synced`; o lote terminou com **115/115 `sent` e `published = 1`**.
As duas supressões seguem registradas, e a nota arquivada e a nota `cold` não
foram enfileiradas. As 115 revisões antes/depois são idênticas; os 117 arquivos
canônicos atuais correspondem às revisões do estado Journal. Os detalhes da
execução estão no [plano de auditoria e projeção](../plans/closed/POSITRONIC_JOURNAL_IMPORT_MEMORY_REPAIR_PLAN.md).

Os nós, evidências e supports das duas amostras estão na geração Graphify ativa,
com visibilidade `session` preservada. A consulta de Memory do operador não as
retorna por esse filtro; isso não contradiz o acknowledgement da projeção nem
autoriza ampliar seus grants.

Na verificação de integridade, 116 dos 117 hashes atuais coincidiram com o
manifesto original de importação. A única divergência é de uma nota `cold`, fora
do lote: o arquivo atual confere com sua revisão atual no Journal, a divergência
já constava do snapshot anterior à aplicação e não foi causada pela projeção.
Essa proveniência histórica fica como auditoria separada; não reativar nem
projetar essa fonte como parte desta issue.

## Escopo de correção

1. **Corrigir o processamento compartilhado.** Resolver cada entrada reclamada
   com sua própria fonte, projeto, sessão, revisão e autoridade. Reusar a lógica
   de recuperação existente ou restringir explicitamente o claim à intenção atual.
   Não ampliar grants nem invalidar outra fonte por divergência com a nota atual.
2. **Definir status e diagnóstico.** Separar pendência recuperável, ausência de
   intenção, falha definitiva, indisponibilidade da Memory global e inelegibilidade.
   Se os enums públicos forem preservados, acrescentar diagnóstico tipado suficiente
   para distingui-los. Definir orientação/recuperação sem retry de falhas permanentes
   nem `synced` automático.
3. **Uniformizar respostas.** Compor o estado por identidade/revisão autorizada
   em detalhe, mutações, operação recuperada, página/busca/índice e saúde. Definir
   precedência de `syncStatus`, universo dos agregados e significado de `coverage`.
   Contadores devem corresponder às fontes autorizadas amostradas; erro de consulta
   não pode aparentar ausência de pendências.
4. **Atualizar a nota aberta e a saúde visível.** Usar evento autorizado ou polling
   limitado enquanto houver trabalho recuperável. Cancelar ao sair da rota/trocar
   alvo ou nota; respeitar backoff e evitar requisições sobrepostas. Reautorizar
   consultas e descartar respostas de contexto/revisão obsoletos. Preservar seleção,
   scroll e formulários em andamento.
5. **Expor falhas e ação possível.** Diferenciar espera por retry, Memory indisponível,
   fonte inelegível e falha terminal/ausência de intenção. Não sugerir sincronização
   interminável para fontes que não têm trabalho recuperável.
6. **Documentar a correção da ponte existente.** Registrar plano de execução antes
   de implementar e atualizar o plano Journal/contrato operacional. Mudança de schema
   ou decisão arquitetural exige atualização das ADRs afetadas. Alterações HTTP
   exigem regeneração dos clientes pelo fluxo do projeto.

A correção do runtime não exige migração de schema nem reescrita do documento
canônico. O follow-up de projeção usa o plano de reparo acima. `synced` exige
acknowledgement e publicação durável da revisão pertinente.

## Critérios de aceite

- [x] Confirmar que ponte, outbox, recovery e emissão de `synced` já existem.
- [x] Validar o caminho feliz integrado com SQLite, HTTP/CLI e restart.
- [x] Reproduzir com a outbox real o descarte de A ao usar callback fixado em B.
- [x] Confirmar `pending` sem entrada/recuperação e ausência de atualização automática na TUI.
- [x] Correlacionar as duas amostras com revisões atuais, ausência de intents e geração Memory; a autorização será revalidada na execução do lote.
- [x] Regressão pelo caminho real de `JournalAccess`: backlog de A seguido de mutação
      de B não invalida A; cobrir múltiplos projetos/sessões e revogação.
- [x] Testes deterministas distinguem ausência de intenção, retry transitório,
      falha terminal, indisponibilidade global, inelegibilidade e revisão obsoleta.
- [x] Após falha transitória, a revisão autorizada chega a `synced` com uma única
      projeção lógica; restart/replay conserva idempotência e supressões.
- [x] Detalhe, mutação, operação recuperada e agregados seguem o contrato definido,
      incluindo índice pendente com Memory sincronizada e revogação durante amostragem.
- [x] Saúde expõe diagnóstico/cobertura corretos; falha terminal e ausência de intenção
      não aparentam uma fila ativa sem recuperação.
- [x] Teste TUI demonstra atualização sem F5, preservando seleção/scroll/formulário;
      resposta atrasada não contamina outra nota/alvo.
- [x] Smoke com servidor real e HOME isolado verifica publicação após retry,
      atualização da TUI e diagnóstico de Memory ausente. Validar Graphify e SQLite,
      sem declarar que os resultados de um backend provam o outro.
- [x] Plano/contrato atualizados; implementação não ativa gates de produção.

## Verificação já realizada na análise de 2026-10-16

| Execução | Resultado e alcance |
| --- | --- |
| Journal: `outbox.test.ts` e `sync.test.ts` | 6 testes, 32 expectativas; persistência, retry, idempotência e rejeição de revisão/autorização obsoleta |
| Host: `cli/positronic-journal-integration.test.ts` | 1 teste, 22 expectativas; ponte real com backend padrão Graphify e provider local de teste, commit `synced`, HTTP/CLI, restart e revogação |
| Host: `server/httpapi-positronic-journal.test.ts`, filtro `graph statistics` | 1 teste, 2 expectativas; agregação dinâmica e invalidação por revogação, com `sourceStatus` controlado pela fixture |
| Reprodução ad hoc da outbox compartilhada | A em `dead`/status público `pending`; B em `synced`; sem trabalho recuperável. Não é teste integrado do serviço nem regressão versionada. |

Total: **8 testes existentes aprovados, 56 expectativas**, além da reprodução ad hoc.
Esses resultados históricos não certificam o HOME do relato. A execução da correção está registrada no plano abaixo.

## Comandos de validação da futura implementação

Rodar de dentro de cada package, conforme as instruções do projeto:

```bash
# cwd: source/opencode/packages/positronic-journal
bun typecheck
bun test test --timeout 30000

# cwd: source/opencode/packages/opencode
bun typecheck
bun test test/journal-bridge-g2.test.ts test/server/httpapi-positronic-journal.test.ts --timeout 30000
bun test test/cli/positronic-journal-integration.test.ts --timeout 120000

# cwd: source/opencode/packages/tui
bun typecheck
bun test test/feature-plugins/positronic --timeout 30000
```

Acrescentar regressões e suites Memory afetadas pela implementação. As regressões da correção agora incluem o claim restrito, o backlog real e a atualização automática.

## Execução da correção

Plano: [Journal Memory — recuperação e observabilidade](../plans/closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md).
A execução preserva os enums públicos com diagnóstico aditivo, restringe o claim
imediato, recompõe a autoridade atual pelo fingerprint persistido (agente V1/V2 ou
operador), uniformiza as respostas e atualiza o Navigator sem F5. Não há migração
física, backfill automático ou alteração no HOME real.

A fixture de processo passou a fixar o backend em configuração global e compartilhar
um banco de sessões persistente. A antiga variável `POSITRONIC_MEMORY_TEST_BACKEND`
não selecionava o backend nesse caminho; por isso o resultado histórico acima foi
corrigido para Graphify. A nova matriz testa Graphify e SQLite explicitamente.

A auditoria somente leitura do HOME local encontrou as duas amostras no bundle
global de 117 notas. Ambas seguem ativas e elegíveis pelos metadados atuais, mas
`journal_outbox` não tem intenções; o bundle possui ainda duas supressões que
correspondem a uma nota `cold` e uma arquivada. A geração Graphify global está
disponível. Isso confirma ausência de enqueue para as revisões atuais e explica
o estado pendente observado após a importação, sem atribuí-lo ao defeito do claim
compartilhado.

A integridade dos 117 documentos foi conferida contra o estado atual antes do
encerramento; os arquivos canônicos não mudaram durante a projeção. O relatório
versionado não reproduz corpos. A diferença de um hash contra o manifesto
original está documentada no plano de execução para investigação independente.

## Referências

- [Capability Journal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md), especialmente
  o registro da ponte J-7 e da recuperação da outbox; integração já implementada.
- [Contrato de manutenção](../JOURNAL_MAINTENANCE.md).
- [ADR 0022 — Memória global](../decisions/0022-global-memory-evidence.md).
- [ADR 0024 — Journal como fonte Memory](../decisions/0024-journal-memory-source.md).
- [ADR 0028 — Contrato operacional](../decisions/0028-journal-operational-contract.md).
- [Plano UX do Journal Navigator](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_UX_PLAN.md)
  e [plano de categorias/movimentação](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md).

## Histórico

| Data | Evento |
| --- | --- |
| 2026-10-16 | Sintoma relatado; issue aberta com hipótese inicial de ausência de reconciliador. |
| 2026-10-16 | Código e testes refutam a hipótese inicial. Identificados defeito do lote compartilhado, estados indistintos e falta de atualização automática. |
| 2026-10-16 | Issue reformulada a pedido do operador; runtime e dados das notas relatadas permanecem sem alteração nesta revisão. |
| 2026-10-16 | Plano criado e correção implementada; matriz de processo agora fixa os backends e a persistência da sessão. Validação concluída: 263 testes e 37 snapshots; limites registrados no plano. |
| 2026-10-16 | HOME global auditado em modo somente leitura: 117 registros, outbox vazia, duas supressões preservadas e geração Graphify disponível; criado plano para projetar apenas fontes ativas revalidadas. |
| 2026-10-16 | Comando local de reparo adicionado; simulação encontrou 115 fontes ativas. Piloto e lote concluíram com 115 revisões `synced`, `sent` e `published`; duas supressões preservadas. Os documentos canônicos não foram alterados. |
| 2026-10-16 | Auditoria final registrou 1 divergência preexistente entre o hash de importação e uma nota `cold`; o arquivo confere com a revisão atual e ficou fora da projeção. Investigar a proveniência separadamente. |
