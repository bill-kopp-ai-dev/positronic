# Memoria global — superficies e recall MG4 (2026-10-13)

MG4 do [plano de refatoracao global](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md)
implementada. O gate de autorizacao por principal e ausencia de fallback local
foi verificado em fixtures Graphify e SQLite. O refinamento do Navigator segue
na MG5; a matriz de coleta/recovery/Docker e o corte do runtime seguem na MG6.

## Contratos e superficies

Arquivos relativos a `source/opencode/`:

| Area | Alteracao |
| --- | --- |
| `packages/opencode/src/positronic/memory/contracts.ts` | Contratos publicos globais para query/get, contribuicoes/evidencias, escrita manual, retracao/restore e Explorer. Schemas recusam campos excedentes nas entradas principais. |
| `packages/positronic-projects/src/registry.ts` | Inventario leve de owners canonicos para autorizacao, sem varrer arvores nem ler estatisticas de journals/grafos experimentais. |
| `.../memory/access.ts` | Fronteira unica HTTP/CLI/tools/recall. Grants calculados por Policy e origens canonicas de Projects, independentemente do filtro. Permissoes distintas de leitura, escrita, travessia e proveniencia; principal e ator nunca vem do request. |
| `.../httpapi/groups/memory.ts`, `groups/positronic.ts`, `handlers/positronic.ts` | Status global, operacoes duraveis em HOME, settings Dream globais por CAS, erros publicos com reason/code/message e progresso sem inventario ou identidade do worker. A rota antiga de settings rejeita explicitamente com 400, evitando o fallback web. |
| `.../cli/cmd/positronic-{memory,dream}.ts` | Leituras globais e `--project-key` como filtro. Mutacoes exigem `--target global`; operacoes fixam revisao, fingerprint das fontes e budget. Force e confirmacoes por projeto antigas sao recusadas. |
| `.../memory/tools-v2.ts`, `.../tool/memory.ts` | Tools V1/V2 consultam o grafo global e carregam contexto/permissoes do agente no servidor. Escrita global manual mantem exigencia de pedido explicito do usuario. Nenhuma tool destrutiva foi adicionada. |
| `.../memory/recall.ts`, `packages/positronic-memory-graphify/src/presentation.ts` | Recall prioriza sessao atual, projeto ativo, fontes sem projeto e complemento externo autorizado; deduplica IDs e respeita limites totais de nos/caracteres/tempo. Contexto efemero inclui proveniencia autorizada, escapa tags/controles e trata memoria como referencia nao confiavel. |
| `packages/sdk/js/src/v2/gen/` | OpenAPI/SDK regenerados pelo script oficial; nenhuma edicao manual dos arquivos gerados. O gerador de `packages/client` tambem foi executado e nao produziu diff. |
| `packages/tui/src/feature-plugins/positronic/memory/` | Consumidor atualizado junto do SDK: abertura global sem discovery, contexto global, filtro de projeto na view, settings globais e confirmacoes exatas. Snapshot confirmado e revalidado antes do submit. |

### Formas publicas

- Query: `{ scope: "global", filter?: ViewFilter }`; projetos e sessoes sao filtros
  de evidencias, nunca bancos nem grants.
- Get/traverse/Explorer: contexto `{ scope: "global" }`, IDs e filtros/limites.
  Query/Explorer distinguem total autorizado, total filtrado e subgrafo visivel;
  Explorer inclui cobertura quando disponivel. Cobertura informa fontes
  pendentes, recentes, ativas, sem transcript, consolidadas, indisponiveis e limite.
- Upsert: `{ version: 3, target: "global", key, originScope, kind, content,
  ifAbsent? / expectedRevision?, nodeID?, ... }`. Origem e identificadores sao
  atribuídos pelo servidor. Identidades manuais incluem origem para evitar fusao
  por igualdade lexical; `nodeID` permite suporte humano independente a um
  conceito autorizado existente. CAS de evidencia e revisao da projecao sao
  tokens distintos, retornados como `evidenceRevision` e `revision`.
- Delete/restore individuais retratam/restauram uma evidencia autorizada com
  confirmacao de ID/revisao. Suportes independentes continuam publicados.
- Graph operate: `{ version: 3, target: "global", action, idempotencyKey,
  expectedRevision, sourceFingerprint, budget, confirmation?, resumeOperationID? }`.
  Delete exige `DELETE GLOBAL MEMORY`; recreate exige `RECREATE GLOBAL MEMORY`.
- Dream toggle: `POST /experimental/positronic/dream/global/settings`, com
  `{ version: 3, target: "global", dreamEnabled, expectedRevision }`.
- Requests antigos de mutacao e autoridade enviada no body sao recusados.
  Status/filtro nao escolhem storage; HOME permanece o do servidor.

## Correcões necessarias ao conectar o runtime

- A projecao agora omite metadata e timestamps de evidencia quando falta
  `memory_provenance`, registrada em `Permission.V1.Rule`. Busca, contagens,
  rotulos e revisoes usam apenas a projecao autorizada; cursores invalidam
  quando grants, filtro, projecao ou geracao mudam.
- Autorizacao e preflight ocorrem antes de iniciar a mutacao do manifest.
  Escritas tecnicas respeitam a reserva de operacoes globais e os locks existentes.
- Operacoes publicas exigem operador autorizado globalmente e acesso suficiente
  para preservar/validar a base inteira. Grants sao reavaliados na execucao e
  na exposicao do progresso; nenhum inventario privado aparece na resposta.
- O registro interno de operacoes foi versionado para 2, com budget completo e
  fingerprint das fontes. O protocolo publico usa versao 3. Registros antigos
  incompatíveis nao sao reinterpretados nem importados automaticamente.
- Recreate copia a geracao publicada, preserva suportes manuais e retrata somente
  evidencias de sessao antes da nova consolidacao. Sem fontes, retorna
  `no-sources` e conserva o manifest publicado. Checkpoints nao impedem a
  coleta revisada de recreate.
- Supressoes explicitas sao duraveis por evidencia/origem; o Dream respeita-as
  em update/recreate e restore usa CAS. Retracoes automaticas de revisoes antigas
  nao sao listadas como supressoes humanas.
- Retry idempotente conserva o resultado anterior. Uma execucao repetida que
  encontra o lock do worker ativo nao reescreve seu progresso. Falhas de fonte,
  revisao ou autorizacao deixam motivo explicito e nao anunciam resume generico.
- Cobertura indisponivel e omitida, com estado explicativo, em vez de contadores
  apresentados como zero. Componentes da TUI sao rotulados como componentes do
  subgrafo visivel.

## Validacao

Comandos executados nos diretorios dos respectivos pacotes:

| Comando / escopo | Resultado |
| --- | --- |
| `./packages/sdk/js/script/build.ts` no fork | exit 0; SDK regenerado e build concluido. |
| `bun run generate` em `packages/client` | exit 0; sem diff gerado. |
| `bun test test/global-memory.test.ts test/service.test.ts test/durability.test.ts` em `packages/positronic-memory-graphify` | 33 pass, 0 fail; ambos os backends. Suites contextuais sao testes isolados da biblioteca, nao fallback do runtime. |
| `bun test test/memory-recall.test.ts test/memory-tools-v2.test.ts test/dream-runtime.test.ts test/memory-global-operations.test.ts test/dream-candidates.test.ts test/dream-analysis.test.ts test/dream-pipeline.test.ts` em `packages/opencode` | 25 pass, 0 fail. |
| `bun test test/server/httpapi-positronic-memory.test.ts --timeout 30000` em `packages/opencode` | 5 pass, 0 fail; Graphify. |
| Mesmo comando com `POSITRONIC_MEMORY_TEST_BACKEND=sqlite` | 5 pass, 0 fail; SQLite. |
| `bun test test/cli/positronic-memory-cli.test.ts` em `packages/opencode` | 2 pass, 0 fail; processos reais nos dois backends, cwd externo/subdiretorio e CAS manual. |
| `bun test test/feature-plugins/positronic/memory-api.test.ts test/feature-plugins/positronic/memory-workspace.test.tsx test/feature-plugins/positronic/memory-context.test.tsx` em `packages/tui` | 16 pass, 0 fail; contrato, confirmacoes, snapshot obsoleto, filtro, resposta tardia, cancelamento e layout estreito. |
| `bun test test/registry.test.ts` em `packages/positronic-projects` | 29 pass, 0 fail; inventario de owners ignora capsulas invalidas e nao percorre arvores de projetos. |
| `POSITRONIC_TYPECHECK_PACKAGES='packages/core packages/client packages/sdk/js packages/positronic-projects packages/positronic-memory-graphify packages/opencode packages/tui' ./positronic/scripts/positronic-typecheck.sh` na raiz | 16 pacotes passaram; escopo inclui todos os pacotes modificados e dependencias do workspace. |
| `git diff --check` na raiz e no fork | exit 0. |

HTTP verificou principal forjado recusado, B negado antes de conteudo/busca/
contagem/recall, invalidacao de cursor ao mudar Policy, CAS manual e de settings,
retracao/restore, tokens revogados, SDK remoto e transporte worker. Fixtures
com grafos experimentais locais conservaram bytes, modos e mtimes.

## Trabalho posterior

A conexao minima da TUI nesta etapa permite consumir o contrato novo. Picker
com origens autorizadas, busca, paginacao/expansao, detalhe completo de
proveniencia, apresentacao de cobertura e polling/refresh com single-flight
continuam no checklist MG5. Capabilities/guia/workflow, matriz completa de
coleta/recovery/Docker e reinicio/corte do runtime pertencem a MG6.

O runtime em uso nao foi reiniciado, e nenhum storage do operador foi removido.
