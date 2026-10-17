# Memoria global — execucao MG2 (2026-10-13)

MG2 do [plano global](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md)
executada por solicitacao do operador, conforme a
[ADR 0022](../decisions/0022-global-memory-evidence.md). Inicializacao global sem
importacao entregue e validada em Graphify/SQLite. Fontes, operacoes globais e
superficies completas continuam nas MG3–MG5; corte/restart de producao pertence
a MG6. Nenhum dado real foi convertido, excluido ou reinicializado.

## Entrega

Caminhos de codigo relativos a `source/opencode/`.

| Arquivo | Mudanca |
| --- | --- |
| `packages/opencode/src/positronic/memory/runtime.ts` | Captura HOME/backend na inicializacao e valida manifest/settings/coordinator e artifact publicado em leitura. Ausencia nao cria diretorios. Falhas geram diagnostico bloqueante; nao existe fallback local nem troca automatica de backend. |
| `.../memory/runtime.ts` | `Authority.project/context` e `MemoryGraph.Service` contextual recusam chamadas antes de resolver owner/abrir ProjectStorage. A camada de runtime deixa de depender de Projects/FSUtil para selecionar storage. |
| `.../memory/global-storage.ts` | `createEmpty(expectedRevision)` publica uma unica geracao vazia com lock global, CAS, validacao, seal/fsync e manifest atomico. Recusa uma base substituida ou um grafo existente. Locks de escrita/settings validam tambem o artifact publicado antes de criar arquivos de coordenacao. |
| `.../memory/storage.ts` / `project-storage.ts` | StorageID/error compartilhados sem carregar o modulo de storage local no caminho global. ProjectStorage permanece como implementacao historica para testes isolados, sem construcao pela autoridade operacional. |
| `packages/opencode/src/dream.ts` | Retira o loop e o coordenador automatico por projeto. `init()` valida somente a autoridade global; nao cria worker por instancia nem descobre checkpoints antigos. O coordenador global automatico sera conectado na MG3. |
| `packages/opencode/test/fixture/memory-legacy.ts` | Gera grafos locais reais nos dois backends, settings locais habilitados, coordenador vencido e checkpoint antigo corrupto. Captura bytes, modos, tipos e mtimes para comprovar preservacao. |
| `packages/opencode/test/memory-clean-initialization.test.ts` | Valida runtime independente de registry/Instance, ausencia em leitura, create vazio, CAS/concorrencia, restart, isolamento de HOME e bloqueio de artifacts incompatíveis. |
| `packages/opencode/test/{dream-runtime,server/httpapi-positronic-memory,cli/positronic-memory-cli}.test.ts` | Atualiza as expectativas operacionais antigas para recusa explicita e preservacao dos arquivos; conserva sessoes reais, autenticacao/Policy, roteamento worker/remoto, ferramentas e recall. |
| `scripts/generate-capabilities-docs.ts` | Registra ADR 0022 e o estado intermediario de Memory/Dream; documentos de capabilities regenerados pelo script. |

## Inicializacao e preservacao

- Leitura inicial retorna ausencia e Dream global desligado, mesmo com
  `dream.enabled` na config antiga ou settings locais habilitados. Nao importa
  settings, cadencia, checkpoint, ledger ou grafo experimental.
- Create inicial e uma primitiva interna nesta fase. Publica zero nos/evidencias/
  suportes; nao acessa inventario de fontes e nao chama LLM. A conexao com a
  operacao global publica pertence a MG3/MG4.
- Dois creates concorrentes com a mesma base produzem exatamente uma publicacao;
  o outro recebe conflito/busy. Create sobre grafo existente nao abre nova geracao.
- Uma nova camada de runtime no mesmo HOME conserva manifest, evidencias, settings
  e coordinator novos. Alterar POSITRONIC_HOME depois do startup nao muda a
  autoridade existente. Leases/CAS da MG1 permanecem cobertos pelas suites.
- Manifest/settings/coordinator antigos, graph/schema incompatível, artifact
  publicado perdido e dados antigos no caminho global bloqueiam startup/escrita.
  Os bytes/modos/mtimes das fixtures permanecem iguais; nao ha reparo nem reset
  automatico. A limpeza/reset explicita fica restrita a memoria experimental.
- Grafos locais, antigo HOME/memory.sqlite, HOME/dream, identidade, journals e
  banco de sessoes sintetico permanecem preservados. O teste Dream cria sessoes
  e mensagens reais, disposa/reabre a instancia e verifica IDs/historico intactos.
- Inspecao do codigo operacional confirma ausencia de `new ProjectStorage` em
  `packages/opencode/src/`; sua construcao aparece apenas nas fixtures/testes.
  Os helpers de owner usados para autorizacao de contexto continuam disponiveis,
  sem selecionar storage de memoria.

## Validacao

Bun 1.4.2. Tests executados dentro de cada package; nenhum test da raiz.

| Suite / comando | Resultado | Duracao |
| --- | --- | --- |
| opencode: `bun test test/memory-clean-initialization.test.ts test/memory-global-storage.test.ts test/memory-runtime.test.ts test/memory-graph-operations.test.ts test/memory-tools-v2.test.ts test/memory-recall.test.ts test/dream-runtime.test.ts test/dream-candidates.test.ts test/dream-analysis.test.ts test/dream-pipeline.test.ts --only-failures` | 81 pass, 0 fail | 8,12 s |
| opencode HTTP Graphify: `bun test test/server/httpapi-positronic-memory.test.ts --only-failures` | 5 pass, 0 fail | 6,06 s |
| opencode HTTP SQLite: `POSITRONIC_MEMORY_TEST_BACKEND=sqlite bun test test/server/httpapi-positronic-memory.test.ts --only-failures` | 5 pass, 0 fail | 6,18 s |
| opencode CLI: `bun test test/cli/positronic-memory-cli.test.ts --only-failures` | 2 pass, 0 fail | 27,02 s |
| memory-graphify: `bun test test/ --only-failures` | 33 pass, 0 fail | 748 ms |
| memory-explorer: `bun test test/ --only-failures` | 2 pass, 0 fail | 292 ms |
| opencode: `bun typecheck` | Exit 0 | Execucao local |
| superproject: `./positronic/scripts/positronic-typecheck.sh` | 13/13 pacotes, exit 0; 12 em cache | 14,67 s |
| fork: `bun run docs:capabilities` e `bun run docs:capabilities:check` | Exit 0 | Execucao local |
| `git diff --check` no superproject e fork | Exit 0 | Execucao local |

Total das suites acima: 128 testes aprovados. O conjunto de inicializacao/storage/
runtime contem 26 testes; a suite nova de inicializacao contem 16. HTTP cobre
requests antigos contra grafo ausente/publicado, ferramentas registradas e recall
habilitado omitindo conteudo antigo. CLI executa processos reais em projetos e
subdiretorios; nenhum comando antigo altera a publicacao global.

A primeira regressao Dream detectou as duas expectativas anteriores de
consolidacao local, substituidas pelo novo contrato de recusa/preservacao. A
iteracao HTTP detectou que DreamReview recusa a autoridade aposentada antes da
Policy; sua resposta continua sendo 400 generico, enquanto Memory query com
deny retorna 403. Ambos preservam a base. Typecheck detectou tipos heterogeneos
nos arrays de chamadas dos testes; anotacoes corrigidas. A primeira regeneracao
de capabilities falhou porque o script desconhecia ADR 0022; registro corrigido.
O aviso da fixture de recall indisponivel e esperado. Nenhuma falha final foi
omitida ou marcada como teste ignorado.

As suites HTTP/CLI/Dream operacionais foram reescritas porque seu comportamento
local anterior foi retirado. Suites unitarias de adapters, ProjectStorage,
GraphOperations, candidatos, analise, pipeline e tools/recall isolados continuam
executadas. O verde destas suites nao declara implementacao do Dream global.

## Limites e continuidade

As interfaces antigas de leitura/escrita/operacao de Memory, Dream e Navigator
retornam erro de storage aposentado; nao recebem grants globais implicitos.
Status tecnico de configuracao continua disponivel pelo servico de runtime.
Nenhum schema HTTP/SDK foi alterado nesta fase; regeneracao SDK e contratos
globais completos ficam na MG4. `check:arch` nao existe nos scripts vigentes.

MG3 conectara fontes/checkpoints/pipeline e operacoes globais; MG4 conectara
principal/Policy, HTTP/CLI/tools/recall; MG5 conectara Navigator. MG6 validara
Docker/volume e realizara o restart/corte. Esta execucao nao inclui smoke Docker,
benchmark, terminal Navigator global ou restart de servico real. As mudancas
permanecem no workspace para revisao; commit/push desta etapa nao foi realizado.
