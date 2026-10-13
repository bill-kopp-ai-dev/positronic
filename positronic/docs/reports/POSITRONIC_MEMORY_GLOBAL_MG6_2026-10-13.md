# Relatório MG6 — Validação e corte da memória global

## Resultado

O contrato global da ADR 0022 foi validado em Graphify e SQLite. As fixtures
confirmam que startup não descobre, importa ou altera grafos/checkpoints locais
experimentais; criação vazia, CAS, leases, publicação, restart, autorização,
coleta Dream e superfícies HTTP/CLI/TUI exercitam o storage do HOME do servidor.
O contrato e os documentos foram sincronizados. A validação Docker com volume
permanece adiada até depois da primeira versão estável, conforme o escopo
revisado pelo operador.

Os testes foram executados com Bun 1.4.2, embora `source/opencode/package.json`
declare `bun@1.3.14`. A suíte ampla TUI teve uma falha conhecida de Schedule,
reproduzida no HEAD anterior e registrada no [relatório MG5](./POSITRONIC_MEMORY_GLOBAL_MG5_2026-10-13.md).
O smoke integrado `tests/integration/memory-dream-smoke/run.ts` não concluiu:
no cwd temporário do projeto, Bun 1.4.2 aborta um subprocesso CLI com
`Internal error: directory mismatch ... tsconfig.json, fd 3`. Rodar sem o
override de tsconfig também retorna exit 1 sem diagnóstico. A tentativa foi
revertida e o driver permaneceu inalterado. As suítes CLI/HTTP reais e os testes
de restart/publish passaram; portanto, este limite é restrito ao driver desse
smoke nesta versão local do Bun. O smoke deve ser repetido com Bun 1.3.14.

Nenhum HOME operacional foi reiniciado ou modificado. Os testes e smokes HTTP
usaram projetos, storage e tokens temporários; não houve importação ou exclusão
de dados do operador.

## Revisões verificadas

| Repositório | Revisão testada |
| --- | --- |
| Superprojeto | `8c83bb99c23a1d51be71f336fa1ef7d5cadda895` |
| `source/opencode` | `b866c6712cad16c07df15da160ce2dba00fe2626` |

O plano tinha uma alteração documental não commitada para remover Docker da
MG6; essa alteração foi preservada e incorporada ao fechamento abaixo.

## Matriz executada

| Área/comando | Resultado |
| --- | --- |
| `packages/positronic-memory-graphify`: `bun test test/` | 33 pass, 0 fail, 185 assertions; cobertura Graphify/SQLite, autorização, evidências, paginação, CAS, corrupção, symlinks e restart. |
| `packages/positronic-memory-explorer`: `bun test test/` | 2 pass, 0 fail, 8 assertions; Graphify e SQLite. |
| `packages/opencode`: Memory runtime/operations/tools/recall | 39 pass, 0 fail, 289 assertions; Graphify e SQLite, create vazio, CAS, recuperação e recall. |
| `packages/opencode`: Dream runtime/candidates/analysis/pipeline | 18 pass, 0 fail, 116 assertions; coleta, limites, checkpoints, restart, replay e publicação nos dois backends. |
| `packages/opencode`: clean initialization/global storage/global operations | 28 pass, 0 fail, 235 assertions; HOME ausente, fixtures locais legadas preservadas, artifacts incompatíveis, concorrência de create, CAS e recreate nos dois backends. |
| `packages/opencode`: `bun test test/server/httpapi-positronic-memory.test.ts test/cli/positronic-memory-cli.test.ts` | 8 pass, 0 fail, 84 assertions; backend Graphify, cliente HTTP autenticado e smoke Navigator 80x24. CLI percorre Graphify e SQLite. |
| Mesmo comando com `POSITRONIC_MEMORY_TEST_BACKEND=sqlite` | 8 pass, 0 fail, 84 assertions; backend HTTP SQLite, cliente remoto autenticado e Navigator 80x24; CLI Graphify e SQLite. |
| `packages/tui`: `bun test test/feature-plugins/positronic/` | 323 pass, 1 fail, 44 snapshots, 1.090 assertions. Única falha: `schedule detail shows stale approval and the reauthorization step`. As suítes Memory globais passaram. |
| `packages/tui`: `bun test` | 537 pass, 1 skipped, 1 fail, 52 snapshots, 1.644 assertions. Mesma falha preexistente Schedule. |
| Typecheck dos packages Graphify, Explorer, opencode e TUI | `bun run typecheck` passou nos quatro packages. |
| `./positronic/scripts/positronic-typecheck.sh` | 13/13 packages passaram. |
| `bun run docs:capabilities` e `bun run docs:capabilities:check` | Regeneração executada; check final passou. |
| `bun tests/integration/memory-dream-smoke/run.ts` | Bloqueado pelo erro interno do Bun 1.4.2 descrito acima, antes de completar o ciclo. |

As tentativas HTTP/CLI SQLite dentro do sandbox falharam por `EPERM: operation
not permitted, listen`. Reexecutadas fora do sandbox após aprovação, ambas as
suítes passaram. A matriz TUI não requer backend ativo; os testes do cliente
remoto cobrem o contrato de transporte autenticado.

## Corte documental e operacional

- A workflow skill agora descreve Memory global, ferramentas `scope: global`,
  provenance e grants geridos pelo servidor, filtros read-only e confirmação
  global para operações destrutivas.
- `TEST-GUIDE.md`, `MEMORY_DREAM.md`, ADRs 0014/0015/0016/0021/0022 e o índice de
  ADRs refletem o contrato e as limitações atuais.
- Capabilities Memory/Dream foram regeneradas com runtime status MG6. Memory
  agora descreve a interface ativa MemoryAccess; tags dos adapters de baixo
  nível e operações antigas por projeto deixaram de ser publicadas como
  contratos operacionais.
- Não houve mudança de comportamento runtime; os testes validaram o corte
  implementado nas revisões registradas acima. As alterações em `source/opencode`
  nesta etapa são TSDoc e geração de documentação.
- Graphify continua default; SQLite requer configuração explícita. Trocar
  backend não importa nem migra storage. Storage incompatível bloqueia startup
  sem reparo/reset automático.
- Docker/volume persistente e smoke integrado com Bun 1.3.14 permanecem fora da
  validação concluída nesta máquina.
