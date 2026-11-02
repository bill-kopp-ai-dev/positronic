# POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN

- **Status:** arquivado (2026-10-17; revisão R11 em 2026-10-17); bridge ponta-a-ponta mínima + outbox/recovery/inventário/reconciliação dry-run implementados em fixture. O contrato restore/evidência de R11.1 foi alinhado à ADR 0024: sem mudança material, restore preserva a identidade da fonte. Permanecem recovery retract após archive, `Reconciliation.apply` via HTTP e pipeline integrado, acompanhados em [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r11-smoke-técnico-mecânico-da-pipeline-stage-ii-do-journal).
- **Data:** 2026-10-14 (criação) → 2026-10-17 (arquivamento)
- **Modo:** execução privada autorizada em 2026-10-14; fixture acceptance parcial, G2 não liberado. A autorização cobre runtime e fixtures; a conversão de dados existentes continua exigindo inventário revisado e aceite G2, conforme [`positronic/AGENTS.md`](../../AGENTS.md) e ADRs vigentes.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada (§10 do plano) confirma as entregas parciais:
>
> - **Bloco A** entregue: `JournalAccess` chama `MemoryAccess.journalCommit` após ACL da nota; revalida sessão/revisão e filtra links para destinos existentes autorizados.
> - **Bloco C/D parcial** entregue: `JournalOutbox` (`outbox.ts`) persiste intents, leases, tentativas, retry, dead-letter, supressão e publicação; worker server-scoped agenda recovery a cada 60 s enquanto houver pendências recuperáveis; outbox ausente é vazia, sem log de erro só por ausência. **Recovery de retract em falha após archive permanece aberto** (delegado como R11).
> - **Bloco E parcial** entregue: archive oculta imediatamente revisões publicadas, tenta retrair evidências próprias, preserva supressão na barreira de rebuild. O contrato de restore foi reavaliado em R11.1 contra a ADR 0024: a identidade da fonte é `(bundleId, noteId)` e a evidência é versionada pela revisão material; restore sem alteração do documento não cria revisão material nem exige `evidenceID` novo. A regressão de identidade está em `packages/positronic-journal/test/restore-recovery.test.ts`. Recovery de retract após archive permanece aberto.
> - **Bloco F/G dry-run** entregue: `Inventory.scan` aceita markers de `MarkdownJournalStore`, rejeita symlinks/UTF-8 inválido, escreve backup gzip+SHA-256 sem sobrescrever; `replayFromInventory` pula notas idênticas e falha em drift; **só dry-run**; `Reconciliation.apply` rodando fora de dry-run delegado como R11.
> - **Bloco H parcial** entregue: teste fixture compõe inventário → backup → conversão staged → verificação → replay idempotente; integração server-side prova append→outbox→Graphify→publication marker; Graphify/SQLite têm testes da mesma barreira. **Pipeline integrado (Inventário→backup→convertido→reconciliação dry-run→replay→bridge→`Memory` final) em SQLite, em ordem 3→1→5→2→4 com mesmo `evidenceID` final delegado como R11**.
>
> Inventário real read-only: 4 arquivos legados (117 entradas entre 91, 1, 14, 11) lidos sem drift; relatório sanitizado em `/tmp/positronic-journal-inventory-review-20261014.json`; writers não foram pausados. **117 entradas aguardam revisão humana** (delegada como R13.3 do plano agregador).
>
> Tipo de autorização se mantém como **gate G2**; nenhum HOME real foi convertido.

> **Gate G2 aplicado.** Toda escrita acontece em diretório temporário sob
> `bun:test`/`os.tmpdir()`. Nenhum teste grava em `$POSITRONIC_HOME`,
> `$POSITRONIC_PROJECTS`, `~/.positronic`, `~/.opencode` ou similar. Toda
> migração roda contra fixture revisada, não contra inventário real.

## 1. Propósito

Detalhar e sequenciar a execução das **etapas pendentes** registradas em
[`POSITRONIC_CAPABILITY_JOURNAL_PLAN.md`](./POSITRONIC_CAPABILITY_JOURNAL_PLAN.md)
v15 §§ J-5, J-7 e J-8, a saber:

- **J-5.5** — aceite G2: bridge Memory em Graphify/SQLite, indisponibilidade
  real da bridge, provider Global Agent com budget e preview integrado.
- **J-7.1**, **J-7.2**, **J-7.3**, **J-7.4**, **J-7.6**, **J-7.7** — fonte
  Journal no grafo global.
- **J-8.1**, **J-8.3**, **J-8.4** — conversão manual e reconciliação.

J-7.5 já está fechado (vide §8.1.5 do plano §1); J-8.2, J-8.5 e J-8.6 já
estão fechados na mesma seção. Este plano cobre apenas o que falta.

## 2. Diagnóstico do estado atual

O diagnóstico abaixo foi registrado antes da execução dos blocos em
`8.1.8`. O estado atualizado está em §10 e no registro 8.1.11 do plano
principal.

### 2.1 Implementado

| Componente | Localização | Cobertura |
|---|---|---|
| `JournalSource.describeSource` (descritor neutro bounded, rejeição de archived/cold/deprecated/review, extração de links Markdown) | `packages/positronic-journal/src/source.ts` | `test/source.test.ts` |
| `JournalMigration.convertLegacyEntries` + `validateManifest` (conversão determinística, validação de hashes/contagens) | `packages/positronic-journal/src/migration.ts` | `test/migration.test.ts` |
| `JournalService` com 8 operações anotadas por `@capability` | `packages/positronic-journal/src/service.ts` | `test/service.test.ts` |
| Provider neutro do Global Agent com budget e grants | § J-6 (vide §8.1.4) | 13 testes |
| ADR 0024 — fonte Journal na Memory | `docs/decisions/0024-journal-memory-source.md` | — |

### 2.2 Estado atual / a terminar

Implementados desde o diagnóstico: fonte e adapter server-only; outbox SQLite
durável, replay/retry/publication marker; barreira de visibilidade em Graphify e
SQLite; status nas respostas Journal; scanner do Markdown legado real, backup
gzip/checksum e verificação/replay dry-run de manifests. A execução integrada
HTTP→Journal→Memory passa em fixture com Graphify.

Continuam por fechar: reabertura de notas arquivadas com nova evidência; fila de
retract recuperável se Memory cair durante archive; testes adversariais de
interleaving/rebuild/revogação; endpoint de reconciliação com uma entrada de
manifest revisada e ACL/identidade persistida; aplicação de conversão; piloto
convertido e preview integrado. Esses itens requerem contratos J-15/G2 ou
inventário real revisado, não são satisfeitos pelo dry-run puro.

## 3. Restrições inegociáveis

1. **Gate G2 confirmado.** Sem escrita em HOME real, em diretório de projetos,
   no SQLite global unificado (`$POSITRONIC_HOME/memory/`) ou no índice
   legacy `journals/<key>/.positronic/state.sqlite` antes de autorização.
2. **ACL preservada.** Toda leitura/replay/outbox deriva acesso do mesmo
   `Note.Principal` que produz a nota.
3. **Identidade estável.** `Origin.file.id` continua igual diante de mudança
   de projeto/sessão, conforme ADR 0024.
4. **Sem auto-feedback.** Journal não vira fonte de Dream automaticamente
   (regra já estabelecida em ADR 0025).
5. **Sem migração automática.** J-8 nunca substitui dados reais; pipeline é
   manual + dry-run + revisão.
6. **Trilha de revisão.** Toda reconciliação e replay produzem relatório em
   fixture, nunca em casa real.

## 4. Sequência de execução proposta

A ordem abaixo reflete **dependências técnicas**, não a ordem numérica das
caixas no plano. Cada bloco finaliza com commit local (sem push), e o push
fica para após a verificação de fim-de-bloco.

### Bloco A — bridge ponta a ponta mínima (J-7.1, J-7.4)

Objetivo: tornar o servidor capaz de chamar `describeSource` a partir do
request HTTP/CLI, sem outbox e sem revalidação ainda. Apenas o caminho
**feliz** mais o caminho de erro básico.

1. **A.1** Definir `MemoryJournalAdapter`
   (`packages/positronic-journal/src/memory-adapter.ts`):
   - Aceita `describeSource(input)` + principal.
   - Chama `Memory.commit(...)` com `JournalSource.describeSource(input)`.
   - Retorna `Mutation`: `{ memoryNodeID, evidenceID, supportID }`.
2. **A.2** Conectar adaptador no servidor
   (`packages/opencode/src/positronic/journal/`):
   - `JournalAccess.resolve` retorna um `adapter` passado injetado pelo
     Runtime (camada servidor). Global Agent ainda não recebe o adaptador.
3. **A.3** Adicionar capability `journal.source.commit`
   (`@capability experimental.positronic.project.journal.source.commit`).
4. **A.4** Testes:
   - Sucesso para nota ativa (não archived/cold/deprecated/review).
   - Falha `forbidden` para cada uma das categorias bloqueantes.
   - Falha de overload/limite (rejeitada antes de tocar Memory).
   - Caminho via Layer do Runtime (substitui o atual `Memory.fromContext`).
5. **Critério de saída:** `bun test packages/positronic-journal/test/` verde.
   Documento de capability regenerado.

### Bloco B — links Markdown e edges (J-7.4)

Já implementado em `source.ts:62-67`; este bloco só **adiciona testes** e
**doc**.

1. **B.1** Casos de teste em `source.test.ts`:
   - Link `[x](notes/foo.md)`, fragmento `#anchor` preservado.
   - Links para URL absoluta, caminho relativo ou outros diretórios
     (`./`, `../`) são descartados.
   - Links repetidos viram 1 entrada (Set).
   - Links para notas inexistentes em fixtures não quebram; result é uma
     aresta candidata, decidindo em J-7.6.
2. **B.2** Documentar a política no README do pacote (parágrafo curto,
   sem novo capítulo).

### Bloco C — outbox, recovery e status (J-7.2, J-7.7)

Implementação **local-only**, em arquivo SQLite separado da fixture do
pacote (não reusa `Memory pending` no global).

1. **C.1** Schema `JournalOutbox` em
   `packages/positronic-journal/src/outbox.ts`:
   - `id` (string server-owned), `noteId`, `bundleId`,
     `sourceRevision`, `payloadDigest`, `status` ∈
     `pending|sent|dead`, `attempts`, `lastError`, `createdAt`,
     `sentAt`, `nextRetryAt`.
2. **C.2** Adapter emite `pending` antes de `Memory.commit`;
   transita para `sent` quando recebe `Mutation` válido; transição para
   `dead` requer classificação de erro (idempotência já é garantida por
   `Memory.pending`).
3. **C.3** Recovery periódico abre a outbox em `pending` ou com `attempts
   > 0`, respeitando quota. Cada reenvio **incrementa** `attempts`.
4. **C.4** `journalSyncStatus` retorna contadores por status e o último
   erro resumido.
5. **C.5** Testes:
   - Crash após `pending` antes de `commit` → reabrir recomeça sem duplicar.
   - Crash após `commit` mas antes de `sent` → reabrir detecta o commit e
     marca `sent` (idempotente).
   - Reprocessamento do mesmo `payloadDigest` não duplica evidências.
   - Categoria de erro permanente (e.g. ACL violada) leva a `dead` na
     primeira tentativa, sem retry infinito.
6. **C.6** `bundle-store` ganha `JournalSyncStatusProvider` opcional; sem
   ele, a TUI mostra "no bridge".

### Bloco D — bridge com indisponibilidade real (J-7.6, parte)

Foco na **observação**, não na cobertura total:

1. **D.1** Mock de `Memory` que falha deterministicamente em `commit`
   (`controllable rejection`). Faz 2 cenários:
   - Falha total do backend → entrada fica em `pending`.
   - Falha transiente (timeout eventual) → recuperação após `attempts` se
     recupera.
2. **D.2** Crash + restart pela fixture: declarar `pending` antes de
   `commit`, encerrar processo (via `os.tmpdir` recriado), reabrir e
   confirmar a retomada.
3. **D.3** Replay fora de ordem: gerar 5 entries em ordem 1→5 e
   `commit` em ordem 3→1→5→2→4. `noteId` deve permanecer estável; ordem de
   publicação é **definida pelo `Memory.pending` semantics**, não pela
   ordem de chamada.
4. **D.4** Lock de bundle: usar `~` falso; testar que abrir `BundleJournalStore`
   duas vezes em processos diferentes serializa o boot da outbox.

### Bloco E — arquivar/restaurar e revogação (J-7.3, J-7.7 continuação)

1. **E.1** Operação `archive` chama `Memory.retract(evidenceID, reason)` e
   marca nota em `journal-store`. Testes:
   - Replay de `archive` é idempotente.
   - Rebuild externo da Memory sem journal-store ainda considera o
     `supportID` revogado, mas aceita nova publicação com `evidenceID`
     distinto.
   - Revogação entre `enqueue` e `replay` cancela o item, não duplica.
2. **E.2 — contrato substituído pela ADR 0024 (R11.1):** `restore` reativa a
   mesma fonte lógica. `sourceId` permanece estável por `(bundleId, noteId)`;
   `sourceRevision` muda somente quando o documento material muda. Não exigir
   nova `evidenceID` para restore sem mudança do documento. Uma política de
   republicação diferente exige decisão arquitetural ratificada antes de
   implementação.
3. **E.3** Busca local em SQLite (`noteSearch`) continua disponível com
   grafo pending; navegação em Memory mostra apenas contribuições
   autorizadas (sem nota em `pending` aparecendo como nó de fato).

### Bloco F — inventário/backup do legado (J-8.1)

1. **F.1** Novo módulo `LegacyJournalScanner`
   (`packages/positronic-journal/src/legacy-scanner.ts`):
   - Lê `$POS_HOME/journals/<key>/JOURNAL.md` no formato antigo.
   - Suporta `LegacyEntry[]` (já previsto).
   - Lança em caso de formato não reconhecido; nunca escreve.
2. **F.2** Pipeline de inventário (efetivo só sob fixture):
   - `Inventory.scan(home)` retorna `{entries, sourceHash}` e nunca toca o
     disco de destino.
   - `Inventory.export(home, dest)` copia `JOURNAL.md` para `dest`
     (diretório temporário gerado por `os.tmpdir`); `dest` é parametrizado
     e nunca defaulta a `journal-backups/`.
3. **F.3** Backup externo: arquivo compactado para `dest` é gerado via
   `node:zlib`; checksum SHA-256 é gravado ao lado. Não usa nenhum path
   codificado.
4. **F.4** Proteção de file tools (`positronic/AGENTS.md` § Tools) já lista
   `journal-backups` como diretório protegido; nenhum export pode escrever
   fora do `dest` parametrizado.
5. **F.5** README do pacote ganha §"Inventory and backup" com comando
   `Inventory.scan`/`Inventory.export` e exemplo `--dest <path>`.

### Bloco G — validação e reconciliação (J-8.3, J-8.4)

1. **G.1** `Reconciliation.verifyBundle(bundlePath)` usa
   `Conformance.validate` + `JournalMigration.validateManifest` para
   recusar bundles com contagens divergentes ou hashes quebrados.
2. **G.2** `Reconciliation.replay(sourceHash)` lê a outbox da bridge
   (`JournalOutbox`) e gera projeções idempotentes para `Memory.commit`.
   Não re-acrescenta arquivos convertidos; não gera segunda nota para o
   mesmo `sourceRevision`.
3. **G.3** Modo `--dry-run` retorna o relatório completo (manifest,
   conflitos, projeção) sem publicar nada.
4. **G.4** Modo `--review` requer `inventoryReport` válido; sem ele,
   recusa com `inventory-first`.
5. **G.5** Endpoint server-owned `POST /positronic/journal/reconcile` com
   `dryRun=true` default; sem `journal.reconcile` capability na policy,
   recusa. Não toca `~/.positronic` (só `dest` parametrizado).
6. **G.6** Testes:
   - Dry-run não chama `commit`.
   - Replay após reexecução não duplica.
   - `review` sem inventário falha com `inventory-first`.
   - Quando `Memory` está indisponível, replay empilha em `pending` e
     marca claramente; bridge já entrega para o próximo ciclo.

### Bloco H — aceite G2 (J-5.5)

Aceitação **somente em fixture**. Nenhum dado real é movido.

1. **H.1** Suite de fixture ponta a ponta:
   - Inventário → backup → convertido (validado por manifest) →
     reconciliação dry-run → replay habilitado → `Memory.pending`
     preenchida → bridge sincroniza → `Memory` final contém nós.
   - Repetir do início em ordem 3→1→5→2→4 (mesma entrada ainda produz 1
     `evidenceID` final).
2. **H.2** Provider Global Agent com budget: o adapter é injetado; busca
   inclui `search()` filtrando por grants. Teste em `runtime.test.ts`:
   `search()` retorna subset autorizado, com 8 KiB incluindo XML
   escaping, sem cortar codepoints.
3. **H.3** Indisponibilidade real:
   - Sem `JournalOutbox` ativa, bridge responde vazio e TUI mostra "no
     bridge". Caso contrário: status real com contadores.
4. **H.4** Provider `preview integrado`: mesma view que `JournalView`
   (TUI), alimentada por `journalSyncStatus`. Smoke isolado.
5. **H.5** Aceitação: 0 testes falhando, typecheck do pacote verde,
   relatório final anotando fixtures utilizadas. Nenhuma execução em
   casa real. Nenhum push subsequente se algum teste falhar.

## 5. Tabela cruzada (caixa × bloco × entrega)

| Caixa do plano §1 | Bloco | Saída |
|---|---|---|
| J-5.5 | H | Fixture ponta a ponta |
| J-7.1 | A | `MemoryJournalAdapter` |
| J-7.2 | C | `JournalOutbox` com recovery |
| J-7.3 | E | `archive`/`restore` simétricos |
| J-7.4 | B | Testes de link e política |
| J-7.6 | D | Indisponibilidade, replay fora de ordem |
| J-7.7 | C + E | Status sync + navegação |
| J-8.1 | F | `LegacyJournalScanner` + `Inventory` |
| J-8.3 | G | `Reconciliation.verifyBundle` |
| J-8.4 | G | `Reconciliation.replay` idempotente |

## 6. Pontos onde uma ADR provavelmente é necessária

Não há mudança de contrato que já exija ADR nova no escopo destes blocos
porque:

- Identidade e ACL continuam conforme ADR 0024.
- Capacidade nova `journal.source.commit`/`journal.reconcile` é puramente
  aditiva (mesmo prefixo `experimental.positronic.project.journal.*`).
- Outbox é interna; o cliente continua recebendo `JournalSyncStatus`.

Contudo, **se** algum bloco exigir mudança em forma de identificação,
rota HTTP ou cycle de mutação, abrir ADR antes de tocar no código
(conforme § Workflow do agente de `positronic/AGENTS.md`).

## 7. Marcos e fim-de-bloco

Cada bloco termina com:

1. `bun test packages/<pkg>/test/` verde.
2. `bun run check:typecheck` (quando aplicável) verde.
3. Regenerar `docs/capabilities/journal.md` se houver mudança de capability.
4. Atualizar `POSITRONIC_CAPABILITY_JOURNAL_PLAN.md` §8.1 com o registro de
   execução do bloco (efeito análogo aos registros §8.1.1 a §8.1.7).
5. Commit local, **sem push**, até a verificação global de H.5.
6. Push único, no fim do Bloco H, com `git ls-remote` de confirmação.

## 8. Cancelamento e rollback

- Nenhum estado persistido fora de fixture; rollback não é necessário.
- Se algum teste falhar, parar o bloco, anotar o problema em
  `POSITRONIC_CAPABILITY_JOURNAL_PLAN.md` §8.1 (novo registro) e pedir
  revisão ao operador antes de continuar.

## 9. Próximo passo

1. A bridge/outbox e o inventário/backup fixture-safe estão implementados;
   confira o registro 8.1.11 no plano principal.
2. Não rodar apply de reconciliação em HOME existente: o endpoint/serviço de
   apply e o registro de ACL ainda não existem, e o inventário real ainda
   precisa ser revisado pelo operador.
3. Restore do serviço permanece parte de J-15; J-7.3 não fecha até existir
   operação autorizada que publique uma revisão nova e evidência nova.
4. G2 permanece pendente até conversão piloto revisada, teste dos dois
   backends e preview integrado concluídos em fixture e aceitos.

## 10. Atualização de execução (2026-10-14)

- **A — bridge mínima:** `JournalAccess` chama `MemoryAccess.journalCommit`
  após ACL da nota; revalida sessão/revisão e filtra links para destinos
  existentes autorizados. Tags commit/retract regeneram o catálogo de
  capabilities.
- **C/D parcial — outbox/recovery:** `JournalOutbox` persiste intents, leases,
  tentativas, retry, dead-letter, supressão e publicação. Worker server scoped
  agenda recuperação a cada 60 s somente enquanto houver pendências recuperáveis.
  A outbox ausente é vazia; não há log de erro
  no startup só por ausência. Recovery de retract em falha após archive segue
  aberto.
- **E parcial — lifecycle:** archive oculta imediatamente revisões publicadas,
  tenta retrair evidências próprias e preserva a supressão na barreira de
  rebuild. O contrato de restore ainda não existe no serviço J-6; restaurar
  exige nota com nova revisão e evidência nova.
- **F/G dry-run:** inventário aceita os markers de `MarkdownJournalStore` do
  release anterior, rejeita symlinks/UTF-8 inválido/path traversal, escreve
  backup gzip+SHA-256 sem sobrescrever e verifica bytes OKF contra manifest.
  `replayFromInventory` pula notas idênticas e falha em drift; só dry-run.
- **H parcial:** teste fixture compõe inventário, backup, conversão staged,
  verificação e replay idempotente. Integração server-side prova append→outbox→
  Graphify→publication marker; Graphify/SQLite têm testes da mesma barreira.
  Conversão dessas notas para o bridge, SQLite em processo e preview convertido
  ainda não foram integrados num único aceite.
- **Inventário real read-only:** quatro arquivos legados foram encontrados sob
  `/home/bill/.positronic/journals/`; o scanner os leu duas vezes sem drift,
  totalizando 117 entradas (91, 1, 14 e 11). Não foram gravados relatórios,
  backups ou bundles reais; writers não foram pausados. O relatório sanitizado
  está em `/tmp/positronic-journal-inventory-review-20261014.json` e ainda requer
  revisão humana antes de conversão.

Verificação privada nesta execução: pacote Journal, 91 testes/355 asserts antes
da extensão do scanner de markers; testes de Memory Graphify/SQLite, 18/118;
HTTP/CLI de Journal e bridge real Graphify, 10+1 testes; typecheck Journal e
opencode aprovados. Reexecutar a suíte completa após o último ajuste do parser.
