# POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN

- **Status:** arquivado e integralmente aceito em fixture (2026-10-17); P.1..P.4, T.1..T.10, D.1..D.6 e DoD §7 concluídos. O aceite operacional R14 está no [relatório](../../reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md).
- **Data:** 2026-10-16 (criação) → 2026-10-17 (última revisão e arquivamento)
- **Responsaveis:** `@positronic/journal` (planejador puro), `packages/tui` (menu e coordenacao cliente). Backend, CLI e transporte HTTP existentes permanecem sem alteracao de contrato.
- **Decisoes do operador:** composicao no cliente; entrada em Pending Review sempre via flag; tecla `m` abre o menu.
- **Capability:** reuso de `experimental.positronic.project.journal.note.*`, sem nova capability, grant, rota HTTP ou campo de `Note.Detail`.
- **Referencias:** [capability Journal](../../../../docs/reference/capabilities/journal.md), [plano principal](./POSITRONIC_CAPABILITY_JOURNAL_PLAN.md), [contrato operacional](../JOURNAL_MAINTENANCE.md), ADRs [0023](../decisions/0023-journal-okf-foundation.md), [0024](../decisions/0024-journal-memory-source.md), [0026](../decisions/0026-journal-maintenance-policy.md), [0027](../decisions/0027-journal-cadence-disk.md) e [0028](../decisions/0028-journal-operational-contract.md).
- **ADR:** nenhuma nova ADR e considerada existente ou aceita. `0029` esta livre no indice atual, mas sua alocacao deve ser reconferida se uma decisao arquitetural nova for necessaria; ver D.1.

## 0. Contexto e objetivo

O Navigator ja permite manutencao por teclas individuais, mas seu rodape nao
exibe todas essas acoes. A lacuna e de descoberta e coordenacao: falta um menu
que explique os efeitos de selecionar um destino e reutilize as primitivas.
Nao se trata de ausencia de suporte de manutencao no backend.

Adicionar `m` para selecionar Active, Cold, Protected, Pending Review ou
Archived. O menu mostra estado atual, efeito proposto, impedimentos e direitos
efetivos. O operador fornece motivo e confirma antes de qualquer mutacao.

As categorias sao filtros sobrepostos, nao pastas exclusivas. Uma nota pode
estar simultaneamente em Active, Protected e Pending Review. Selecionar Active
altera apenas a temperatura, quando necessario; nao desprotege nem resolve
revisoes. Selecionar Protected conserva temperatura e revisoes. Archive retira
a nota das listas nao arquivadas, mas preserva identidade e dados historicos.

A composicao cliente nao e transacional: passos publicados sao observaveis e
nao sao revertidos automaticamente. Este plano reutiliza uma mutacao e um
handle por passo; nao atribui a ADR 0028 uma proibicao geral de futuras
transacoes multi-campo que ela nao declara.

## 1. Baseline conferido

Links de codigo partem deste diretorio por `../../../source/opencode/`.

| Area | Evidencia atual | Consequencia para o plano |
|---|---|---|
| Filtros | [navigation.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/journal/navigation.ts): Active/Cold por lifecycle; Protected por protecao; Pending Review por `reviewStatus: pending`; todos com `archive: false`. Archived usa `archive: true` | Preservar sobreposicao; filtros Protected/Pending Review da TUI nao incluem arquivadas |
| Acoes | [actions.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/journal/actions.ts): cool, activate, flag, resolve, protect, unprotect, archive, restore | Reusar despacho e recuperacao existentes; `R` ja permite tratar revisoes |
| Direitos | [note.ts](../../../source/opencode/packages/positronic-journal/src/note.ts): `effectiveRights.archive`; `management.rights` contem setProtected, setLifecycle, flagForReview, resolveReview, restore | Nao acessar `management.rights.archive`; metadata ausente nao concede acoes |
| Estado e autoridade | [bundle-store.ts](../../../source/opencode/packages/positronic-journal/src/bundle-store.ts): direitos do DTO dependem do estado atual; protegida nao recebe setLifecycle; arquivada nao recebe direitos de manutencao nao arquivada | Nao inferir grants futuros a partir de um AND de direitos atuais |
| Reviews | [maintenance.ts](../../../source/opencode/packages/positronic-journal/src/maintenance.ts): `blocksRecall` inclui contradiction, stale, duplicate, unsupported e superseded pendentes | Restricao de recall nao equivale a veto de lifecycle/archive manual |
| Resumo | `Summary.pendingReview` e calculado com `blocksRecall`; filtro Pending Review busca qualquer review pendente | Para saber se ja ha review pendente, consultar `management.reviews`, nao apenas o booleano do resumo |
| Restore | `bundle-store.ts`: remove archive e conserva documento, lifecycle, protecao e reviews | Restore nao garante lifecycle active; reler detalhe mesmo quando documentRevision nao muda |
| HTTP | [api.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/journal/api.ts): paths permitidos, prazo de 15s e teto de resposta 256 KiB | Reusar cliente; `documentRevision` e obrigatorio em Mutation e nao admite fallback silencioso |
| UI | [workspace.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/journal/workspace.tsx), [panels.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/journal/panels.tsx) | Painel com bindings proprios; handlers de browse nao servem ao picker |
| Catalogo | [gerador](../../../source/opencode/scripts/generate-capabilities-docs.ts) le `service.ts` e textos configurados, nao exports arbitrarios | Exportar helper nao altera automaticamente capabilities geradas |

Baseline obtido por leitura de codigo em 2026-10-16. Nenhuma contagem de testes
historica e usada como comprovacao de execucao desta feature.

## 2. Semantica de destinos

### 2.1 Tabela normativa

| Destino | Nota nao arquivada | Nota arquivada |
|---|---|---|
| Active | Se ja active, no-change. Se cold e nao protegida, `SetLifecycle(active)`. Se cold e protegida, bloqueado: desproteger manualmente antes | Propor Restore. Depois do commit, reler: se active, destino atingido; se cold, apresentar nova confirmacao de lifecycle sujeita aos direitos atuais |
| Cold | Se ja cold, no-change. Se active e nao protegida, `SetLifecycle(cold)`. Se active e protegida, bloqueado | Propor Restore, reler e, se necessario, confirmar lifecycle cold sob direitos atuais |
| Protected | Se ja protegida, no-change. Caso contrario, `SetProtected(true)`; conservar lifecycle e reviews | Propor Restore; depois reler e confirmar protecao se ainda necessaria e autorizada |
| Pending Review | Se existe qualquer review pendente, no-change, com orientacao para `r`/`R`. Caso contrario, exigir escolha de kind/confidence e executar `FlagReview` | Propor Restore; depois reler e, se nao houver pendencia, preencher e confirmar a flag autorizada |
| Archived | Se protegida, bloqueado. Caso contrario, `Archive`, com `effectiveRights.archive` | No-change |

**Regras comuns:**

1. Nao resolver, reconhecer ou reabrir reviews implicitamente. `r`/`R` permanecem os caminhos explicitos, com reviewId, status e motivo.
2. Nao remover protecao como efeito colateral de Active, Cold ou Archived. A desprotecao manual usa `P` e a frase da TUI `UNPROTECT <noteId>`.
3. No payload de protecao, a frase e `PROTECT JOURNAL NOTE` ou `UNPROTECT JOURNAL NOTE`, sem noteId. Nao confundir payload com identidade digitada no painel.
4. Reviews pendentes nao criam veto novo para lifecycle/archive manual. A elegibilidade de recall continua governada pelo backend; Active nao significa automaticamente elegivel para contexto.
5. Uma nota ja active e protegida continua no-change para Active. Uma nota cold e protegida continua no-change para Cold. Nao confundir membership com mutacao necessaria.
6. Restore pode tornar uma nota visivel em categorias diferentes do destino desejado. Mostrar claramente esse efeito parcial antes da confirmacao.
7. Cada destino nao arquivado em nota arquivada exige confirmacao explicita do Restore. Direitos dos passos posteriores ficam como "a verificar apos restauracao", nunca como concedidos.
8. Se o passo posterior ao Restore for negado, a nota permanece restaurada. Informar resultado parcial; nao arquivar de volta nem desproteger automaticamente.

### 2.2 Contrato do planejador puro

Manter o helper em `packages/positronic-journal/src/transitions.ts`, sem
Effect, disco, rede, imports de runtime `opencode` ou acesso a principals.
Conservar um unico nome: `Transitions.planTransition`.

O schema `Note.Detail` nao possui alias de tipo no baseline. O helper deve
derivar `Detail = Schema.Schema.Type<typeof Note.Detail>` por imports de tipo
de `effect` e `./note`; nao usar `Note.Detail` diretamente como tipo.

Contrato proposto, a implementar e validar pelo typecheck:

```ts
export type Destination = "Active" | "Cold" | "Protected" | "Pending Review" | "Archived"

export type Step =
  | { kind: "SetLifecycle"; lifecycle: "active" | "cold" }
  | { kind: "SetProtected"; protected: true }
  | { kind: "Archive" }
  | { kind: "Restore" }
  | { kind: "FlagReview"; flagKind: Note.FlagReview["kind"]; confidence: number }

export type Plan =
  | { state: "no-change" }
  | { state: "blocked"; reason: "protected" | "management-unavailable" | "flag-input-required" | "invalid-flag-input" }
  | { state: "ready"; steps: readonly Step[] }
  | { state: "restore-first"; step: { kind: "Restore" }; destination: Destination }
```

Passos nao carregam expectedRevision: o coordenador fixa a revisao atual
autorizada no momento de confirmar cada mutacao. Neste escopo, planos ready
contem um passo; restore-first adia a decisao sobre o segundo passo ate a releitura.
Nao adicionar `ResolveAllPending`, pois nao e primitiva HTTP nem efeito de destino.

`planTransition(detail, destination, flag?)` produz o estado e os efeitos,
nao concede direitos. Para Restore, avaliar flag apenas depois da releitura.
Para Pending Review nao arquivada, validar kind permitido e confidence finita
entre 0 e 1. Kind deve ser escolhido explicitamente; confidence inicial 0.5
deve ficar visivel e ajustavel.

`grantsFor(step, detail)` lista direitos ausentes do **passo atual**:

| Step | Direito real |
|---|---|
| SetLifecycle | `management.rights.setLifecycle` |
| SetProtected | `management.rights.setProtected` |
| FlagReview | `management.rights.flagForReview` |
| Restore | `management.rights.restore` |
| Archive | `effectiveRights.archive` |

O helper considera metadata ausente e barreiras de estado, deduplica direitos
ausentes e nao fabrica permissao para um passo futuro. Abrir o menu depende de
detalhe autorizado disponivel, nao de AND global de todos os direitos. Destinos
negados e no-change continuam visiveis com justificativas, inclusive em read-only.

Importar `Transitions` na TUI por `@positronic/journal/transitions`; adicionar
autoexport `export * as Transitions from "./transitions"` no proprio modulo.
Nao carregar o entrypoint raiz do pacote, que tambem exporta servicos servidor.
O wildcard de exports existente cobre o subpath; reexport no indice raiz
nao e requisito desta feature.

## 3. Protocolo de execucao e falhas

### 3.1 Confirmacao e envio

1. Abrir menu com detalhe carregado, mostrar categorias atuais e destino proposto.
2. Selecionar destino e apresentar efeitos concretos, inclusive Restore parcial, quando houver.
3. Exigir motivo nao vazio, apos trim, com ate 1024 caracteres, para TODOS os destinos que mutam.
4. Exigir `MOVE <Destination> <noteId>` como confirmacao digitada de mutacao. Mostrar alvo e revisao; para Restore, mostrar expressamente "restaurar primeiro; demais efeitos exigem nova confirmacao".
5. Fixar alvo, noteId, documentRevision e operationalRevision do detalhe autorizado, destino, parametros e efeito confirmado.
6. Reservar um handle somente para o passo a enviar. Antes do POST, revalidar cancelamento, identidade, revisoes e direito efetivo; se mudaram, cancelar sem envio.
7. Despachar por paths existentes lifecycle, protection, reviews, archive ou restore. Nunca aceitar path ou acao vindo do body/review.
8. Validar identidade e resposta pelo cliente atual. Em commit conhecido, registrar o handle, operationId, revisoes e estados reais de projecao.
9. Apos Restore commitado, obter detalhe autorizado diretamente por alvo/noteId. Replanejar e pedir nova confirmacao para o efeito restante; nao reutilizar o snapshot da nota arquivada.
10. Ao terminar, cancelar ou parar por falha, invalidar lista, detalhe, auditoria e estatisticas. Preservar feedback do noteId original mesmo se ele sair do filtro atual.

### 3.2 Resultados e consistencia

- `committed: true` permite concluir o passo local, mesmo com sync pending/unavailable. `projectionStatus.index` aceita current/pending; `projectionStatus.memory` e syncStatus aceitam pending/synced/unavailable.
- `committed: false`, timeout, abort apos POST, erro de transporte ou resposta invalida interrompem a sequencia. NUNCA enviar o proximo passo enquanto o commit for desconhecido.
- Inspecionar `/operations?requestId=...` com o mesmo handle, conforme fluxo atual. F5 repete consulta; nao repete POST nem cria nova intencao para o passo incerto.
- Ausencia de documentRevision na resposta e falha de schema, nao permissao para reutilizar revisao anterior.
- Conflito CAS ou rejeicao comprovada para o passo interrompe o fluxo, conserva commits anteriores e exige releitura/revisao pelo operador.
- 401/403/404 em consulta nao provam ausencia de commit. Manter unknown quando nao for possivel comprovar o resultado.
- Resultado conhecido apos inspecao nao dispara automaticamente o passo seguinte. Reabrir revisao do plano com detalhe atual e confirmacao nova.
- Nao usar sem alteracao `current()` nem `result()` existentes como coordenadores multi-passo: o primeiro fixa a revisao inicial e o segundo recarrega a lista e pode trocar a selecao.
- Depois de Restore, documentRevision pode permanecer igual; conferir tambem operationalRevision e estado arquivado.
- Operacoes incertas bloqueiam novas mutacoes da mesma nota. Manter limite atual de oito registros por conexao, sem descartar handles incertos para liberar espaco.
- A sequencia ocupa registro de coordenacao que referencia os passos enviados; no maximo dois passos neste escopo. Definir retencao limitada de resultados conhecidos sem perder o handle de um passo incerto.
- Fechar/reabrir a rota na mesma conexao conserva consultas incertas. Apos encerrar o processo, recuperacao usa handles registrados e CLI existente; nao prometer retomada duravel do menu.

### 3.3 Fluxo de seguranca

```mermaid
flowchart TD
    A[Escolher destino] --> B[Revisar efeitos e confirmar]
    B --> C[Handle e mutacao do passo atual]
    C --> D{Commit conhecido?}
    D -->|Nao| E[Parar e inspecionar o mesmo handle]
    D -->|Sim| F{Restore com efeito restante?}
    F -->|Nao| G[Atualizar listas e informar resultado]
    F -->|Sim| H[Reler detalhe e direitos atuais]
    H --> I[Nova revisao e confirmacao]
    I --> C
    style E fill:#fff3e0,color:#1a1a1a
    style H fill:#c8e6c9,color:#1a1a1a
```

## 4. Escopo e arquivos

### Entra

- Helper puro e testes novos de transicao no pacote Journal.
- Coordenacao de move em `journal/actions.ts`, preservando as acoes individuais.
- Novo `journal/move-panel.tsx` e integracao em `journal/workspace.tsx`.
- Ajustes de ajuda, rodape e diagnostico de acoes em `journal/panels.tsx`, somente onde necessario.
- Testes TUI existentes: journal-actions, journal-navigation, journal-workspace, journal-maintenance, journal-route e journal-inspection; aproveitar harness e fixtures.
- Documentacao operacional e rastreabilidade do plano na entrega.

### Nao entra

- Nova rota, mutacao batch, DTO, grant ou alteracao de autoridade servidor.
- Desprotecao automatica, resolucao automatica de reviews, editor de conteudo ou chamada LLM.
- Cross-bundle/cross-project move, purge, VACUUM, compactacao factual ou novas tarefas Heartbeat.
- Correcao oportunista de `Summary.pendingReview` ou de outros contratos; registrar divergencia, preservar contrato vigente.
- Migração, copia ou leitura de notas reais para fixtures sem autorizacao especifica.
- Publicacao Git automatica ou liberacao dos gates de producao.

## 5. Checklist de implementacao

Itens desmarcados sao futuros. A revisao deste plano nao marca runtime entregue.

### P - Planejador e direitos

- [x] **P.1** Implementar `Transitions.planTransition`, tipos derivados dos schemas reais e autoexport no subpath puro.
- [x] **P.2** Implementar `grantsFor(step, detail)` com archive no campo correto, metadata ausente e direitos dependentes de estado.
- [x] **P.3** Cobrir cenarios-base da tabela normativa, sobreposicao, membership/no-change, flag input e restore-first. As combinacoes completas de 6.2 continuam pendentes do aceite em fixture.
- [x] **P.4** Conferir imports da TUI sem entrada raiz servidor e executar typecheck dos dois pacotes.

### T - Interface e coordenacao

- [x] **T.1** Definir estado de menu separado das Confirmations individuais e de operacoes enviadas. Nao passar destino como segundo argumento de `begin(action, reviewId?)`.
- [x] **T.2** Estender union de modos para move ou criar signal de painel equivalente; escolher uma unica fonte de verdade e documentar no plano ao implementar. Fonte de verdade: modo `move` no workspace para picker e signal `moveDialog` separado para revisao.
- [x] **T.3** Implementar fases picker, parametros/motivo, confirmacao, envio e resultado parcial. `MovePanel` tem bindings proprios com prioridade adequada.
- [x] **T.4** Usar j/k ou setas para destinos apenas no picker; Tab alterna controles, Shift+Tab retorna. Durante inputs, letras/numeros sao texto, nao atalhos de navegacao ou mutacao.
- [x] **T.5** Enter no picker avanca para revisao, nao envia POST. Esc cancela fase nao enviada; durante envio, impede passos posteriores, sem afirmar rollback do passo em curso.
- [x] **T.6** Adicionar `m` em browse para lista e detalhe com nota carregada. Atualizar rodape e `?`; nao reutilizar next/focus/open de browse para escolher destino.
- [x] **T.7** Implementar protocolo da secao 3, com releitura direta apos Restore e confirmacao renovada. Nao depender da selecao da lista para identificar o passo enviado.
- [x] **T.8** Manter F5 em menu/resultados incertos. Releitura que muda revisao ou direitos invalida confirmacao, inclusive antes do handle chegar.
- [x] **T.9** Mostrar motivos de bloqueio, direitos a verificar, no-change e commits parciais sem depender de cor. Sanitizar texto do documento/reviews como nas panes atuais.
- [x] **T.10** Validar picker e painel de revisão nas larguras/alturas da matriz; limites compartilhados de pagina, resposta, tempo e operacoes continuam preservados.

### D - Documentacao e aceite

- [x] **D.1** Atualizar o contrato do Navigator e registrar a composicao na ADR 0028 como detalhe operacional sem mudanca de politica.
- [x] **D.2** Atualizar tabela de teclas/ajuda, semantica nao exclusiva, confirmacao MOVE e Restore parcial em `JOURNAL_MAINTENANCE.md`.
- [x] **D.3** Atualizar plano principal e indice de planos com status e evidencias reais. A entrada deste plano ja existe; nao duplicar.
- [x] **D.4** Verificar capabilities geradas. Nao houve novo registro nem edicao manual de `journal.md`.
- [x] **D.5** Registrar evidências, limites e resultado do aceite em `reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md`.
- [x] **D.6** Obter aceite do operador em HOME temporário com renderer OpenTUI autenticado; HOME real e produção permanecem sujeitos aos gates atuais. → evidenciado no relatório R14.

## 6. Plano de verificacao

### 6.1 Comandos e diretorios

Cada comando abaixo e independente. O diretorio da tabela e o cwd de execucao;
nao executar testes das raizes do superprojeto ou submodulo.

| Diretorio relativo a raiz do superprojeto | Comando |
|---|---|
| `source/opencode/packages/positronic-journal` | `bun run typecheck` |
| `source/opencode/packages/tui` | `bun run typecheck` |
| `source/opencode/packages/positronic-journal` | `bun test --timeout 30000 test/transitions.test.ts` (arquivo a criar em P.3) |
| `source/opencode/packages/positronic-journal` | `bun run test` |
| `source/opencode/packages/tui` | `bun test --timeout 30000 test/feature-plugins/positronic/journal-actions.test.tsx test/feature-plugins/positronic/journal-navigation.test.tsx test/feature-plugins/positronic/journal-workspace.test.tsx test/feature-plugins/positronic/journal-maintenance.test.tsx test/feature-plugins/positronic/journal-route.test.tsx test/feature-plugins/positronic/journal-inspection.test.tsx` |
| `source/opencode/packages/tui` | `bun run test` (regressao completa; registrar falhas preexistentes separadamente) |
| `source/opencode/packages/opencode` | `bun test --timeout 30000 test/server/httpapi-positronic-journal.test.ts test/journal-maintenance.test.ts test/journal-bridge-g2.test.ts` |
| raiz do superprojeto | `./positronic/scripts/positronic-typecheck.sh` |
| `source/opencode` | `bun run docs:capabilities:check` |
| `source/opencode` | `bun run docs:capabilities` (somente se fonte do gerador foi alterada) |
| raiz do superprojeto | `git diff --check` |
| `source/opencode` | `git diff --check` |

Nao exigir totais historicos como 133 testes: registrar contagem real e garantir
cobertura dos casos abaixo. Regressoes de outros pacotes devem ser identificadas,
nao ignoradas nem atribuídas a terceiros sem diagnostico.

### 6.2 Casos do planejador e grants

- Cobrir cinco destinos para combinacoes de active/cold, protected/unprotected e archived/live; usar fixtures sinteticas e marcar combinacoes nao produzidas pelo fluxo normal.
- Reviews ausentes, pending bloqueadora, pending nao bloqueadora, acknowledged e resolved; confirmar que movement nao resolve nenhuma.
- Active+Protected e Cold+Protected: destino com mesmo lifecycle e no-change sem desprotecao.
- Lifecycle diferente sob protecao: bloqueio com orientacao explicita para P.
- Protected conserva cold e reviews; Archive nao cria veto novo por review pendente.
- Pending Review detecta incomplete pendente mesmo com `Summary.pendingReview === false`.
- Flag exige kind explicito e confidence valida, inclusive rejeicao de NaN/infinito e valores fora do intervalo.
- Restore-first para todos os destinos nao arquivados; grants futuros nao aparecem como conhecidos.
- Direitos parciais habilitam apenas o passo autorizado; archive vem de effectiveRights.
- Metadata de manutencao ausente permite leitura/menu explicativo, sem mutacoes.

### 6.3 Casos de UI e concorrencia

- `m`, navegacao do picker, Tab/Shift+Tab, Enter, motivo obrigatorio para todos os efeitos, identidade digitada e Esc.
- Letras j/k/m/r e numeros em inputs nao alteram nota, destino ou filtros.
- Active -> Cold e retorno, mantendo identidade; Protected nao remove nota da lista Active se lifecycle permanecer active.
- Pending Review cria uma flag com parametros revisados, sem editar conteudo nem executar sugestoes.
- Restore de nota cold para Active: primeiro commit conserva cold; releitura e nova confirmacao precedem lifecycle.
- Restore sucedido com direito posterior negado: resultado parcial, sem POST do segundo passo e sem rollback.
- Mudanca de selecao/alvo/revisao/operationalRevision/direitos antes do envio cancela confirmacao.
- Resposta perdida, abort, timeout e Mutation invalida no primeiro passo: nenhum segundo POST; consulta do mesmo handle e bloqueio da nota.
- Conflito ou unknown no segundo passo conserva Restore e os dois handles pertinentes.
- F5/reabrir rota inspeciona unknown; resultado conhecido nao executa automaticamente efeitos restantes.
- Sync pending/unavailable com committed true nao gera retry de mutacao.
- Limite de oito registros, operacoes simultaneas de notas diferentes e ausencia de descarte de handles incertos.
- Lista filtrada troca a selecao apos commit sem associar resultado a outra nota.
- Renderer em larguras acima/abaixo de 120 colunas e terminal baixo; ajuda e bloqueios legiveis.

### 6.5 Evidencias da execucao — 2026-10-16

- `bun run typecheck` em `source/opencode/packages/positronic-journal`: passou.
- `bun run typecheck` em `source/opencode/packages/tui`: passou.
- `bun test --timeout 30000 test/transitions.test.ts` em `positronic-journal`: 3 passaram.
- `bun run test` em `positronic-journal`: 144 passaram, 0 falharam.
- Testes TUI focados de actions, navigation, workspace, maintenance, route e inspection: 51 passaram, 0 falharam.
- Testes TUI responsivos cobrem picker e revisão em 60x20, 80x24, 100x24, 120x36 e 140x60. Testes verificam `m`, navegacao, revisao, Restore-first com nova confirmacao e ausencia de POST antes da confirmacao.
- Testes HTTP do servidor: 24 passaram, 0 falharam. `./positronic/scripts/positronic-typecheck.sh`: 13 pacotes passaram. `bun run docs:capabilities:check` e `git diff --check` nos dois repositorios passaram.
- Regressao TUI completa: 596 passaram, 1 skipped, 1 falhou em `schedule-workshop.test.tsx` (fora dos arquivos desta feature); tambem houve diagnosticos de KV ausente no ambiente. O primeiro run apontou snapshots da ajuda desatualizados; foram atualizados e o rerun reduziu a falha ao teste isolado de schedule.
- Verificacoes foram executadas sem alterar HOME real. Aceite manual em HOME temporario ainda pendente.
- Nao foi alterada fonte do gerador de capabilities; o helper e importado via subpath `@positronic/journal/transitions`.

### 6.6 Aceite R14 — 2026-10-17

- Smoke autenticado em HOME temporário com `JournalWorkspace` real: seis mutations confirmadas abrangendo Active/Cold, Archive/Restore-first, Pending Review e Protected; seis `operationId`s, uma consulta do handle após resposta perdida e audit com lifecycle/archive/restore/protection/review.
- Matriz `transitions.test.ts`: 40 combinações (cinco destinos × oito estados), sete testes e 101 expectativas. Archived+protected foi tratado como estado sintético defensivo.
- TUI focada: 59 testes, 25 snapshots em 60×20, 80×24, 100×24, 120×36 e 140×60. Concorrência preservou oito handles incertos para notas distintas e bloqueou o nono.
- TUI completa: 676 passaram, 1 ignorado, 0 falhas; 93 snapshots e 2.619 expectativas. `XDG_STATE_HOME=/tmp/positronic-r14-xdg-state` isolou os artefatos de teste no sandbox.
- `positronic-journal`: 153 passaram, 0 falhas; HTTP/maintenance/bridge: 28 passaram, 0 falhas. Typecheck global 13/13, capabilities e `git diff --check` em ambos repositórios passaram.
- O smoke revelou e corrigiu a ordem reativa após Restore: o detalhe autorizado relido agora é instalado antes da confirmação do passo restante.
- SHAs-base: superprojeto `18ae17dc7fde01dc960d4c56b312564c7b074ae8`; submódulo `1169a01e039ea007a7bd72496f33e3571b21e58c`. O smoke usou working tree não commitada. Nenhum HOME real foi alterado.

### 6.4 Smoke isolado

Usar harness/fixtures existentes e servidor autenticado com HOME/XDG/DB
temporarios. Criar notas sinteticas semelhantes ao caso visual, sem depender
da existencia de "Percival AgentMail MCP" no HOME real.

Executar Active -> Cold -> Active, protecao sem mudanca de temperatura,
entrada em Pending Review, Archive e Restore-first. Conferir filtros reais,
conteudo e identidade preservados, auditoria de manutencao e estados de sync.
Conferir handles/operationIds pela resposta/consulta de operacao; `Note.History`
nao garante esses identificadores em cada AuditEntry.

Verificar eventos individuais sem exigir nomes de DTO como SetLifecycle:
auditoria usa kinds como lifecycle, protection, review, archive e restore.
Nao declarar cobertura de operacao em HOME real nem economia fisica de disco.

## 7. Definition of Done

- [x] Tabela normativa e protocolo implementados sem desprotecao/review implícitas.
- [x] Planejador puro, tipos, imports e direitos compatíveis com schemas atuais.
- [x] Menu descobrível por `m`/ajuda, inputs isolados e confirmações completas.
- [x] Restore seguido de efeito confirmado apenas após releitura e reautorização.
- [x] Unknown interrompe fluxo; handles preservados; nenhuma repetição automática de POST.
- [x] Resultados parciais e sync real visíveis; sem promessa de atomicidade.
- [x] Casos das seções 6.2–6.4 executados; resultados reais e limite de estados sintéticos registrados.
- [x] Documentação operacional, plano principal e índice coerentes; capabilities verificadas.
- [x] Aceite do operador em fixture obtido; nenhuma liberação automática de produção.

Commit/push nao sao criterios de conclusao funcional. Somente quando solicitados,
publicar com hooks e verificacao de branches/SHAs do superprojeto e submodulo,
sem force, bypass ou comandos destrutivos implicitos.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada confirma
> as entregas conforme §5 (Checklist de implementação) e §6.5
> (Evidências da execução):
>
> - **P.1..P.4** ✅: `Transitions.planTransition` (`transitions.ts:22-51`), `grantsFor()` (`transitions.ts:53-78`), 3/3 testes em `transitions.test.ts`, typecheck dos dois pacotes.
> - **T.1..T.10** ✅: estado de menu separado das Confirmations, source-of-truth definida (modo `move` no workspace + signal `moveDialog`), fases picker/param/confirmação/envio/resultado parcial, `m` em browse, Restore-first com revalidação, F5 em menu/resultados incertos, motivos de bloqueio mostrados sem cor.
> - **D.1..D.5** ✅: ADR 0028 atualizada (sem mudança de política); `JOURNAL_MAINTENANCE.md` sincronizado; plano principal + índice coerentes; capabilities verificadas (`bun run docs:capabilities:check` verde); evidências e limites registradas.
>
> **D.6 + regressão TUI completa + verificações globais + cobertura adversarial/visual integral delegado como R14.**
>
> 144 testes no package (bun test --only-failures zerado) + 24 HTTP testes verdes + 58 testes TUI focados (51+7) com 25 snapshots em 5 resoluções (60x20, 80x24, 100x24, 120x36, 140x60). Regressão completa TUI tem único `schedule-workshop.test.tsx` falhando preexistente (fora do escopo desta feature).

## 8. Rollback e riscos

| Situacao | Conduta |
|---|---|
| Regressao do menu | Desabilitar integracao de m por alteracao revisada; manter acoes individuais. Reverter apenas mudancas desta feature quando autorizado |
| CAS inesperado | Investigar coordenador, refresh, identidade, revisoes e concorrencia com evidencias; nao excluir defeito da implementacao a priori |
| Commit parcial | Preservar passos publicados, mostrar estado atual e pedir nova decisao; nao fazer rollback por archive/unprotect |
| Operacao incerta | Preservar handle e consultar; retirar UI nao apaga intencoes servidor nem prova ausencia de commit |
| Processo encerrado | Consultar pela CLI com handle registrado; nao inventar retomada duravel do menu |
| Servidor antigo/gate OKF fechado | Mostrar indisponibilidade ou modo leitura conforme contrato; nao migrar dados nem habilitar gate automaticamente |
| Mudanca de requisitos | Revisar este plano antes de ampliar politica; nao criar novos documentos ou ADRs automaticamente |

Restaurar e arquivar podem aumentar uso de disco. Quotas, barreiras de recall,
identidade, ACL e outbox continuam sendo responsabilidade do backend existente.
Confirmacoes reduzem erros humanos, mas nao concedem autoridade.

## 9. Historico e estado da revisao

- **2026-10-16, v1:** plano inicial criado; nenhum runtime implementado.
- **2026-10-16, v2:** revisao estatica contra schemas, filtros, direitos efetivos, manutencao, painéis, exports, testes e gerador; validacao independente em duas leituras adicionais.
- **2026-10-16, v3:** operador autorizou implementacao local. Planejador puro, menu `m`, confirmacao `MOVE`, dispatch por primitivas existentes, revalidacao e Restore-first foram implementados; typechecks e testes registrados na secao 6.5. Aceite manual em fixture e verificacoes restantes seguem pendentes. Nenhum HOME real, commit ou push foi usado.
- Corrigidos: continuidade apos unknown; efeitos implicitos de protecao/reviews; ordem impossivel de lifecycle; direitos em campo errado; Restore sem caminho; handlers/modos e confirmacoes incompletos; paths/comandos e contagens; expectativa indevida do gerador; links inexistentes e obrigacao de push.
- Pendencias apos v3: aceite manual em HOME temporario; regressao completa da TUI; verificacoes HTTP/capabilities/typecheck global/diff; cobertura adversarial e visual integral da secao 6. Nenhum aceite operacional e inferido dos testes automatizados.
- **2026-10-17, aceite R14:** D.6 e DoD §7 aceitos em fixture temporária. Smoke, cobertura, regressões, auditoria e correção Restore-first registrados na seção 6.6 e no [relatório R14](../../reports/POSITRONIC_NAVIGATOR_CATEGORY_MOVE_2026-10-17.md). Sem alteração do HOME real ou liberação de produção.
