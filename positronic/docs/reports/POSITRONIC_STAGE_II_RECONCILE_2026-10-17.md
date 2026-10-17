# Journal Stage II reconcile smoke — 2026-10-17

## Escopo e segurança

Smoke privado com fixtures temporárias. Nenhum corpus ou estado em
`$POSITRONIC_HOME` real foi lido ou alterado. Base observada antes das
alterações: superproject `aef79c86cb8d05b8bce1397a9d6a4ed96fe8e5c9`, submodule
`source/opencode` `4bd08c257b56626afeacb67b61de119e3dfd9ce1`.

## Defeitos corrigidos

- `Reconciliation.apply` comparava `entry.documentHash` consigo mesmo e não
  rejeitava drift entre o `sourceHash` superior e o scan.
- O apply ignorava o `noteId` determinístico do manifesto e gerava IDs novos a
  cada execução. A reaplicação podia duplicar notas. Foi adicionado um método
  interno de importação por ID, limitado a operador com `journal_reconcile` e
  `journal_append`; o append HTTP comum continua agent-only.
- O caminho de operador nunca recebia o grant `append`, embora reconcile
  exigisse esse grant, e o store recusava a sessão ausente do operador. O
  privilégio agora existe só na combinação reconcile + manutenção + append e
  só é usado pelo importador interno.
- O schema HTTP de reconciliação descrevia campos da entrada legada
  (`timestamp`, `author`, `body`, `references`) que não existem em
  `InventoryScan` convertido. Foi alinhado aos campos reais da entrada
  convertida e à enumeração real de formatos. O handler de produção e o teste
  compartilham o mesmo schema, path e handler de domínio.
- Apply bem-sucedido agora encaminha cada nota criada ao callback de sync do
  bridge; dry-run e reaplicação sem criação não disparam sync.
- A retração Memory e o ACK da outbox foram centralizados em um helper usado
  pelo caminho direto e pelo recovery. Falha antes do ACK mantém a supressão
  recuperável. Fontes importadas pelo operador não fingem pertencer a uma
  sessão inexistente; o recovery usa a revisão de autorização persistida para
  tentar o caminho de operador quando apropriado.

## Evidências

- `packages/positronic-journal`: `bun test test/` — **149 pass / 0 fail / 586
  expectativas**.
- `packages/opencode`: `bun test test/server/httpapi-positronic-journal.test.ts`
  — **16 pass / 0 fail / 106 expectativas**. R11.3 validou grants ausentes,
  `dryRun: true`, apply, reaplicação sem duplicatas, sync de notas recém-criadas
  e rejeição HTTP de hash divergente. Dois ensaios de cinco notas compõem a
  rota, a ordem 3→1→5→2→4, o replay e adapters SQLite/Graphify.
- `packages/opencode`: `bun test test/journal-bridge-g2.test.ts` — **6 pass / 0
  fail / 33 expectativas**. O teste SQLite simula falha depois da retração da
  evidência e antes do ACK, reabre a outbox, repete a confirmação de forma
  idempotente e verifica que suporte independente permanece.
- Os cinco itens sintéticos foram inventariados, respaldados, convertidos,
  verificados e aplicados pela rota HTTP em ordem 3→1→5→2→4 com adapters
  SQLite e Graphify. Reapply publicou zero notas e zero evidências. O callback
  de bridge injeta a persistência no adapter real; não chama o `MemoryAccess`
  de produção.
- `bun run typecheck` em `packages/positronic-journal`, `packages/opencode` e
  `packages/sdk/js` — passou.
- `bun run build` em `packages/sdk/js` regenerou tipos/cliente a partir do
  OpenAPI atualizado — passou. A ferramenta emitiu apenas o aviso deprecado do
  gerador sobre `instance`.
- `bun run docs:capabilities:check` — passou.
- `git diff --check` no superproject e em `source/opencode` — passou.

## Estado do aceite

- **R11.2 — smoke mecânico concluído com limite:** exercita outbox SQLite,
  estado de Memory SQLite e o helper de ACK compartilhado pelo recovery. O
  harness não inicia o tick de 60 s nem percorre a reautorização completa do
  worker após restart; essa cobertura permanece necessária antes de declarar a
  recuperação operacional completa.
- **R11.3 — concluído em fixture HTTP autenticada:** path e schemas usados são
  os de produção; a API de produção delega ao mesmo handler de domínio. Grants,
  ACL, modos dry-run/apply e drift foram exercitados.
- **R11.4 — parcial e aberto:** a cadeia HTTP de cinco notas, replay e
  identidade `evidenceID` passou nos adapters SQLite e Graphify com bridge
  injetado. Falta rodar a mesma cadeia pelo `MemoryAccess` e pelo recovery
  worker de produção, sem substituir esse adapter.
