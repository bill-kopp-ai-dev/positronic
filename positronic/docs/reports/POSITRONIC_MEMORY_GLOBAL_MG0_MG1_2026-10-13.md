# Memoria global — execucao MG0/MG1 (2026-10-13)

O operador autorizou MG0/MG1 do plano em 2026-10-13. Contratos aprovados pela
[ADR 0022](../decisions/0022-global-memory-evidence.md), registrada antes de
alterar runtime. As primitivas globais estao entregues. O runtime dos consumidores
continua no contrato local ate MG2–MG6; este relatorio nao declara o corte global.
Nenhum commit, push, restart de producao, importacao ou exclusao de dados existentes.

## Inventario de autoridade, sessoes e principal — MG0

Caminhos de codigo abaixo relativos a `source/opencode/`.

| Area | Evidencia no codigo | Decisao para as proximas fases |
| --- | --- | --- |
| HOME | `packages/positronic-projects/src/paths.ts`: `resolvePositronicPaths()`, POSITRONIC_HOME ou HOME/.positronic; HOME e obrigatorio; registry tem autoridade independente | Capturar Paths e backend no startup do servidor; validar componentes existentes, inclusive quando HOME ainda nao existe |
| Session V1 | `packages/opencode/src/session/session.ts`: fromRow/createNext persistem projectID/directory/path; `list()` chama listByProject com InstanceState.project.id | Nao usar list() scoped como inventario global |
| Session V1 global | Mesmo arquivo: `listGlobal()` consulta SessionTable sem project_id obrigatorio; ordena updatedAt/id, mas cursor filtra apenas updatedAt | Adaptar paginacao para desempate por ID antes de anunciar inventario completo; nao reutilizar offset scoped |
| Session V2 | `packages/core/src/session/{sql,info,projector}.ts`: a mesma tabela de sessao e projetada; Info.location tem directory/workspaceID; execution/local.ts resolve LocationServiceMap pela sessao; runner/llm.ts valida location | Deduplicar V1/V2 pelo ID persistido; nao enumerar dois inventarios e contar a mesma sessao duas vezes |
| Troca de projeto | `packages/positronic-projects/src/registry.ts`: open limpa openedProjects e persiste active-project; `packages/tui/src/feature-plugins/positronic/projects/layout.tsx`: POST /projects/.../open e refetch, sem criar sessao ou mudar cwd | Registry aberto e contexto ativo, nao origem retroativa da sessao |
| Contexto no turno | `packages/positronic-global-agent/src/service.ts`: context() relê registry aberto, capsula e journal; `packages/opencode/src/system-context/positronic.ts` instala contexto global e recall por turno | Uma sessao pode observar varios projetos enquanto sua location permanece fixa |
| Historico contextual | `packages/core/src/session/context-epoch.ts` e sql.ts: baseline/snapshot atual por sessao; ContextUpdated persiste texto de reconciliacao; compaction pode substituir baseline | Nao ha contrato universal de projectKey por mensagem. Reconstruir segmentos apenas com evidencia verificavel; manter historico ambiguo como unresolved. Texto livre/titulo nao concede grants |
| Dream atual | `packages/opencode/src/dream.ts` usa sessions.list scoped; `memory/candidates.ts` usa owns(directory), idade, atividade e fingerprint | Globalizar inventario/coordenador na MG3 mantendo elegibilidade e revisoes de origem |
| Principal HTTP | `httpapi/middleware/authorization.ts`: valida Basic/Bearer com ServerAuth/Tokens; `handlers/positronic.ts`: Actor operador e construido pelo servidor, nao payload | Autenticacao atual nao fornece conjunto de projetos por principal. MG4 deve construir grants via Policy/MemoryAccess, nunca do filtro/body |
| Principal agente | `memory/access.ts`: Actor interno, sessionID, inheritedRules; authorize restringe contexto e usa Policy | Preservar fronteira MemoryAccess; separar read/write/traverse/provenance por suporte |
| Policy | Access usa memory_retrieve/upsert/traverse/delete e projeto canonico; shell permissivo continua autorizado pelos contratos existentes | Nenhuma permission adicionada na MG1; delete/recreate exigem grant administrative do servidor, Policy memory_delete para alvo global e cobertura integral da base, conectados na MG3/MG4 |

Nao consultamos conteudo de sessoes reais para fabricar corpus. Fixtures A/B/global
sao sinteticas e isoladas em diretorios temporarios. A e B usam mesmo ID de origem
e mesma sessionID, possuem suportes distintos para uma entidade qualificada; a
fonte global e manual. Testes adicionais cobrem fontes session/principal/unresolved,
arestas privadas e revisoes de geracao.

### Contratos fechados

- GraphContext global separado de Origin e ViewFilter; schema global 3 em
  `positronic-memory-graphify/src/evidence.ts`. Schema contextual 2 permanece
  exclusivamente para os consumidores anteriores ao corte.
- Origin/Evidence/Support versionados; observacoes identificam origem/dominio/chave;
  entidades identificam dominio/kind/semanticKey qualificada. Validacao de IDs
  impede colisao/atribuicao arbitraria. Labels nao sao chave semantica.
- Suportes carregam conteudo/rotulo/metadata e restricoes adicionais. O no
  estrutural nao carrega descricao de um projeto privado. Retracao conserva
  outros suportes, inclusive manuais; nao existe coleta automatica de nos orfaos.
- Principal interno tem grants distintos de read/write/traverse/provenance,
  projetos/sessoes e acesso global. Unresolved exige principal explicito.
  ViewFilter nao amplia grants; counts/busca/pagina/travessia sao projetados
  antes de aplicar limites. Revogacao/filtro/principal/geracao invalidam cursor.
- Settings/coordinator/manifest globais usam versao 2 e target global; manifest
  declara backend e schema 3. Dream desligado inicialmente, intervalo seis horas, budgets de 10 lotes/200
  analises/30 minutos e selecao de fontes versionada (todas as origens autorizadas
  por default, com include/exclude sem ampliar grants);
  recall permanece opt-in. Arquivos reservados ao Marco B sao recusados na escrita.
- Inicializacao sem importacao e sem fallback; dados antigos permanecem em disco.
  Delete/recreate exigirao permissao administrativa e textos DELETE GLOBAL MEMORY /
  RECREATE GLOBAL MEMORY, base revision e inclusoes fixadas. A implementacao dessas
  operacoes/public requests esta reservada a MG3/MG4.

## Schema e storage — MG1

| Arquivo | Entrega |
| --- | --- |
| `packages/positronic-memory-graphify/src/evidence.ts` | Schemas, validacao semantica, IDs deterministas e restricoes por suporte |
| `.../global-operations.ts` | Projecao autorizada, counts total/filtrado, busca lexical, paginas e travessia; revisoes publicas vinculadas a geracao |
| `.../global-adapter.ts` | Graphify/SQLite globais, commit atomico de evidencia+suportes+nos, CAS, retracao independente e leases SQLite sem handles abertos entre chamadas |
| `.../durability.ts` | Guarda reutilizavel para HOME ausente, confinamento, symlinks, owner e modos privados; escrita atomica existente preservada |
| `packages/opencode/src/positronic/memory/global-storage.ts` | HOME authority, geracoes, manifest CAS, seals/fsync, lock mutante global, settings CAS e reserva duravel do coordinator |
| `.../runtime.ts` | Authority.global() usa snapshot de Paths/backend do startup e diagnostico bloqueante; consumidores anteriores ao corte continuam scoped |
| `packages/positronic-memory-graphify/test/{global-memory.test.ts,fixture/global-corpus.ts}` | Corpus comum e testes dos dois backends |
| `packages/opencode/test/{memory-global-storage,memory-runtime}.test.ts` | HOME, lease, restart, CAS, conflitos, coordinator, formatos/modes e snapshot de configuracao |

Representacao escolhida: Graphify possui um unico documento schema 3 em
`generations/<uuid>/graphify/global/graph.json`, com arrays independentes de
nodes/evidence/supports, comprometidos por rename atomico. SQLite possui
`memory.sqlite` com tabelas global_state/origin/node/evidence/support, FK e indice
por evidence_id; a transacao inclui todos os registros. O indice de evidencias
integra o artifact do backend; nao usamos sidecar `evidence/` sujeito a divergir
na publicacao. Ambos retornam o mesmo contrato. Dream tera sua area `dream/`
por geracao; checkpoints globais e protocolo de operacao sao trabalho da MG3.

Leituras sem manifest nao inicializam storage. Artefato publicado ausente/corrupto,
backend divergente, arquivos com permissao ampla, symlink ou formatos anteriores
bloqueiam uso. Gerações anteriores sao retidas; publicar outra geracao conserva
leases antigos e invalida revisoes/cursores da view nova. Escritas tecnicas
avancam conservadoramente a revisao global antes de efeitos; CAS de evidencia
ocorre no lock/transacao. FileLock e MemoryDurability existentes sao reutilizados.

Consultas nesta etapa carregam o documento da geracao para projetar acesso;
SQLite regrava suas tabelas na mesma transacao de commit. Isso prioriza paridade
semantica; nao e evidencia de desempenho para inventarios grandes. Otimizacao
incremental de indices pode preservar este contrato.

## Evidencias de validacao

Bun instalado: 1.4.2. Suites executadas dentro dos respectivos packages.

| Execucao | Resultado | Duracao reportada |
| --- | --- | --- |
| Baseline memory-graphify: `bun test test/` | 19 pass, 0 fail | 347 ms |
| Baseline opencode: `bun test test/memory-runtime.test.ts test/memory-graph-operations.test.ts` | 36 pass, 0 fail | 3,72 s |
| memory-graphify: `bun test test/ --only-failures` | 33 pass, 0 fail | 487 ms |
| opencode: Memory global-storage/runtime/graph-operations/tools-v2/recall + Dream runtime/candidates/analysis/pipeline, `--only-failures` | 65 pass, 0 fail | 4,46 s |
| memory-explorer: `bun test test/ --only-failures` | 2 pass, 0 fail | 335 ms |
| opencode: HTTP Graphify + CLI: `bun test test/server/httpapi-positronic-memory.test.ts test/cli/positronic-memory-cli.test.ts --only-failures` | 16 pass, 0 fail | 70,49 s |
| opencode: HTTP SQLite: `POSITRONIC_MEMORY_TEST_BACKEND=sqlite bun test test/server/httpapi-positronic-memory.test.ts --only-failures` | 14 pass, 0 fail | 5,34 s |
| opencode: HTTP Graphify isolado: `bun test test/server/httpapi-positronic-memory.test.ts --only-failures` | 14 pass, 0 fail | 5,01 s |
| Revalidacao opencode: `bun test test/memory-global-storage.test.ts test/memory-runtime.test.ts --only-failures` | 10 pass, 0 fail | 1,295 s |
| Typechecks `bun typecheck` em memory-graphify, memory-explorer e opencode | Exit 0 | Conforme execucoes locais |

A primeira tentativa da suite HTTP SQLite dentro do sandbox falhou com EPERM
em listen (0 pass, 1 fail no beforeAll); a repeticao autorizada fora do sandbox
passou. As primeiras iteracoes dos novos testes detectaram flags de abertura
SQLite e composicao Effect incorretas; foram corrigidas antes dos resultados
verdes. Nao havia falhas nas duas baselines executadas. O aviso de recall
indisponivel na fixture de falha e esperado; sua suite passou.

### Comandos de geracao e fixtures HTTP

- A fixture HTTP realmente le `POSITRONIC_MEMORY_TEST_BACKEND`; `sqlite`
  seleciona SQLite, qualquer outro valor usa Graphify. Nao ha flag CLI inventada.
  O teste grava config global no HOME temporario e sobe o servidor loopback.
- SDK JS legado: `./packages/sdk/js/script/build.ts`, a partir de source/opencode.
- Protocol/HttpApi novo: `bun run generate`, cwd packages/client; nao editar generated.
- Capabilities: `bun run docs:capabilities`, cwd source/opencode (nao superproject).
- `check:arch` nao existe nos scripts vigentes. Nao declarar execucao desse comando.
- MG1 nao altera rotas/protocol publico dos consumidores nem anota novas
  capabilities; SDK e capabilities serao regenerados na MG4/MG6.

## Limites e continuidade

MG2 conecta a inicializacao limpa ao caminho operacional; MG3 conecta fontes,
checkpoints e operacoes/recovery ao grafo global; MG4 constroi principal/grants
via Policy e conecta HTTP/CLI/tools/recall; MG5 conecta Navigator; MG6 valida
Docker/remoto e realiza o corte/restart. Os testes HTTP/CLI acima sao regressao
do contrato atual, nao smokes de Navigator global. Nenhum smoke Docker/remoto,
benchmark, reset de storage ou reinicio de runtime real e declarado.
