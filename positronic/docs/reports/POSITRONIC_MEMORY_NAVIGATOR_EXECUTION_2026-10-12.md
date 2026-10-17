# Execução Memory Navigator — 2026-10-12

- **Plano:** [Memory Navigator](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).
- **Decisão:** [ADR 0021](../decisions/0021-memory-dream-runtime.md), com revisão MN5–MN6; ADRs 0014–0016 também atualizadas.
- **Operação:** [MEMORY_DREAM.md](../MEMORY_DREAM.md).
- **Base observada:** superproject `021e092cd5f3c0919dc56b5ccdebcc5fc4d5759d`; submódulo `db9aadc7c30247237b6c673e962fe7721a61ecb6`.
- **Estado:** MN0–MN6 concluídas; alterações MN5–MN6 permanecem no workspace, sem commit ou push.
- **Dados:** smokes usaram diretórios temporários e conteúdo sintético; nenhuma migração, remoção de dados do operador ou chamada a provider pago.

## Evidência integrada

| Requisito | Evidência desta execução |
|---|---|
| MN-R01 — uma única entrada humana | `packages/tui`: typecheck e testes do workspace/fluxos/API; smoke percorre `/memory-navigator` e valida que abrir a tela não inicia operação nem chama LLM. |
| MN-R02 — criar a partir de sessões do projeto | Suites runtime, operações, HTTP e CLI; smoke de Graphify e SQLite valida contexto local e operação durável. |
| MN-R03 — atualização manual | Suites runtime/pipeline/operações e endpoints HTTP; cobertura de no-op, CAS, retry/replay e sessões elegíveis. |
| MN-R04 — exclusão contextual | Suites de operações e HTTP: confirmação, revisão stale, isolamento do projeto e preservação de arquivos alheios. |
| MN-R05 — reconstrução publicada após sucesso | Pipeline/operações: staging, troca do manifest, falhas antes/depois da publicação e retomada. |
| MN-R06 — navegação e detalhe somente leitura | `positronic-memory-graphify` e TUI; smokes capturam o grafo e validam tamanhos 120×40 e 80×24. |
| MN-R07 — toggle persistente por projeto | HTTP/runtime + smoke nos dois backends; toggle é relido do servidor e sobrevive a restart. |
| MN-R08 — storage em `.positronic` do projeto | Suites de isolamento/storage e smokes: IDs iguais em projetos distintos, HOME do cliente separado e auditoria local da cápsula. |
| MN-R09 — default ligado e ciclo vinculado às instâncias | Suites Dream/runtime/candidatos/pipeline cobrem default, agenda, gate, reserva compartilhada e lifecycle. |
| MN-R10 — sem novidades não chama LLM nem reconstrói | Suites de candidatos/pipeline/runtime cobrem pré-filtro, no-op e falha sem avançar watermark. |
| MN-R11 — CLI e tools técnicas contextuais | Suites CLI, tools V2, recall, operações e HTTP cobrem isolamento, permissões e leitura de destino com autorização. |
| MN-R12 — sem migração nem agendador externo | Auditoria do código/config e smokes locais; nenhuma infraestrutura externa ou leitura de fallback global foi usada. |

## Comandos e resultados

Executados no submódulo `source/opencode`:

```text
bun run typecheck
  passou

bun test test/memory-runtime.test.ts test/dream-runtime.test.ts test/dream-candidates.test.ts test/dream-pipeline.test.ts test/dream-analysis.test.ts test/memory-recall.test.ts test/memory-tools-v2.test.ts test/memory-graph-operations.test.ts test/server/httpapi-positronic-memory.test.ts test/cli/positronic-memory-cli.test.ts
  passou: 65 testes, 575 assertions

cd packages/positronic-memory-graphify && bun test && bun run typecheck
  passou: 19 testes, 79 expectativas; typecheck passou

cd packages/positronic-memory-explorer && bun test && bun run typecheck
  passou: 2 testes, 8 expectativas; typecheck passou

cd packages/positronic-skill-workshop && bun test
  passou: 28 testes, 62 expectativas

cd packages/tui && bun run typecheck
bun test test/feature-plugins/positronic/memory-workspace.test.ts test/feature-plugins/positronic/memory-flows.test.ts test/feature-plugins/positronic/memory-api.test.ts
  passou: 11 testes, 35 assertions; typecheck passou

POSITRONIC_MEMORY_TEST_BACKEND=sqlite bun test test/server/httpapi-positronic-memory.test.ts
  passou: 13 testes, 169 assertions
```

Executados no superproject:

```text
./positronic/scripts/positronic-typecheck.sh
  passou: 13/13 pacotes

bun tests/integration/memory-dream-smoke/run.ts
  passou com Graphify

bun tests/integration/memory-dream-smoke/run.ts --sqlite
  passou com SQLite

git diff --check
  passou
```

No diretório `source/opencode`:

```text
bun run docs:capabilities
bun run docs:capabilities:check
  regeneração e verificação passaram
```

As capturas e o JSON completos de cada smoke estão em [`memory-navigator-2026-10-12`](./memory-navigator-2026-10-12/). Para ambos os backends, o JSON marca como verdadeiros: restart, IDs contextuais, concorrência CLI/HTTP com um vencedor CAS, HOME de cliente diferente, renderizações 120×40 e 80×24, abertura sem mutação, toggle persistente, resposta 202 durável e auditoria contendo apenas metadados. O smoke inicia TUI real contra o servidor e usa o renderer de teste para interação automatizada; não substitui uma sessão manual de operador.

## Auditoria e documentação

A segunda auditoria integrada foi feita sobre concorrência, falhas e lifecycle por meio das suites de runtime, candidatos, pipeline, operações, HTTP, CLI e dos dois smokes. Ela reexercita locks/reservas compartilhados, CAS, replay idempotente, publicação de geração com falha, recuperação após restart, owner recovery, cancelamento no dispose e persistência do toggle. As fixtures usam providers simulados.

Foram atualizados `MEMORY_DREAM.md`, `TEST-GUIDE.md`, índice e planos, ADRs 0014–0016 e 0021, arquitetura, README e template de bootstrap. O plano Memory + Dream anterior está marcado histórico/supersedido nos conflitos de rota/storage. Fontes TSDoc foram corrigidas e `docs:capabilities` regenerou `capabilities/memory.md` e `capabilities/dream.md`; o check de geração passou.

Limites restantes: não houve validação cross-host, consumo de LLM real/pago, teste com dados pessoais, migração de dados antigos ou sessão manual interativa de operador. Referências a `/memory`, `/dream` e HOME que sobrevivem em planos, relatórios e pesquisa arquivados descrevem o desenho histórico; os documentos operacionais atuais apontam para `/memory-navigator` e storage do projeto. Esta evidência demonstra os cenários listados, sem declarar ausência total de bugs.
