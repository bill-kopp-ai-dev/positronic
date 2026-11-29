# Plano histórico — Memory + Dream finalização funcional e TUI

- **Status:** histórico; substituído nos contratos de storage, superfície humana e verificação integrada pelo [plano Memory Navigator](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).
- **Data:** 2026-10-12.
- **Fase:** fechamento F2.3/F2.4/F2.5, com integração cognitiva no runtime.
- **Owners:** `@positronic/memory-graphify`, `@positronic/memory-explorer`, `packages/opencode` e `@opencode-ai/tui`.
- **Namespaces:** `experimental.positronic.memory.*` e `experimental.positronic.dream.*`.
- **Contratos atuais:** [memory.md](../../../../docs/reference/capabilities/memory.md), [dream.md](../../../../docs/reference/capabilities/dream.md).
- **ADRs:** [0003](../decisions/0003-server-mode.md), [0013](../decisions/0013-skill-workshop.md), [0014](../decisions/0014-memory-graphify.md), [0015](../decisions/0015-dream-system.md), [0016](../decisions/0016-memory-explorer.md).
- **Evidência de execução:** [relatório e capturas](../reports/POSITRONIC_MEMORY_DREAM_EXECUTION_2026-10-12.md), [operação](../MEMORY_DREAM.md).
- **Referências:** [F2](./POSITRONIC_F2_EXECUTION_PLAN.md), [F3](./POSITRONIC_F3_EXECUTION_PLAN.md), [auditoria de desenvolvimento](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md).

> Este documento preserva o histórico MD0–MD7. Requisitos de rota `/memory`,
> `/dream`, storage em HOME/global e abas de Sugestões descrevem o desenho
> anterior e não são o comportamento atual. Para contratos atuais, critérios de
> aceite e evidências finais, consulte o plano Memory Navigator e
> `MEMORY_DREAM.md`.

## 1. Objetivo e limite de conclusão

Entregar um ciclo demonstrável: uma sessão produz conhecimento; Dream consolida
sessões elegíveis; Memory persiste nós e relações no contexto correto; o agente
recupera conhecimento relevante em turnos futuros; o operador inspeciona e corrige
o resultado na TUI. Todas as superfícies usam os mesmos serviços e configuração
do servidor, com autorização, rastreabilidade e limites de custo.

O fechamento exige código, testes e smoke registrado. A existência de uma tag
TSDoc, helper exportado, botão ou arquivo persistido não comprova execução ponta
a ponta. Os documentos de capabilities são gerados: alterar suas fontes e
regenerá-los, nunca editá-los diretamente.

## 2. Baseline verificado e correções da análise anterior

Registro anterior à implementação. O estado entregue está no §11 e no relatório
de execução vinculado acima.

| Área | Já existe | Lacuna real |
|---|---|---|
| Memory CRUD | `retrieve/upsert/delete/traverse`, schemas, Graphify local e SQLite/FTS5 | `delete/traverse` recebem só ID público; Graphify escolhe o primeiro contexto e SQLite rejeita ambiguidade. |
| Persistência | `graph.json` por projeto/global, escrita temporária + rename e lock; SQLite transacional no upsert | Recuperação de lock abandonado, lifecycle SQLite e consistência das demais mutações precisam de testes/hardening. |
| Configuração | `MemoryConfigInput` aceita opções; schema canônico existe em `packages/core/src/v1/config/config.ts` | O node global usa `makeLayer(paths)` sem Config; Dream e Explorer acabam no backend default apesar de opção declarada. |
| Dream | bootstrap por instância, loop scoped, execução CLI, status HTTP, LLM/fallback, entidades, `mentions`, fricções e sugestões cross-project | Checkpoint só por sessionID, sem serialização de runs; estado global compartilhado; falhas de persistência/proposta podem ser registradas como sucesso. |
| Explorer | serviço read-only, plugin `memory-explorer.tsx`, `/memory`, paleta e Ctrl+Shift+E | A TUI instancia adapter local diretamente; não usa o backend/configuração do servidor, inviabilizando consistência remota. |
| Testes | `positronic-memory-graphify/test/service.test.ts`, `positronic-memory-explorer/test/service.test.ts`, `opencode/test/dream.test.ts` | Dream testa helpers, não pipeline/checkpoint/lifecycle; faltam testes HTTP/tools/recall e TUI dessas features. |
| Integração agente | Dream escreve via MemoryGraph; Explorer prepara prompt de consulta | Não foram encontrados tools CRUD dedicados nem recall automático no contexto de sessão. |
| HTTP | `GET /experimental/positronic/dream/status` | Faltam Memory/Explorer e disparo controlado de Dream por HTTP. |
| TUI Dream | Sem tela dedicada | Implementar corpo reutilizável e rota/aba, com execução, histórico e diagnóstico. |

Correções explícitas:

- **Não criar daemon Graphify:** a [ADR 0014](../decisions/0014-memory-graphify.md)
  define CRUD local em `graph.json`, sem API externa obrigatória.
- **Não implementar “restore no boot”:** adapters leem dados sob demanda.
  Verificar persistência após restart e integridade, sem carregar todos os grafos.
- **Não remover `GRAPHIFY_MAX_CONTEXTS`:** conservar compatibilidade; configuração
  explícita tem precedência sobre env, que tem precedência sobre default.
- **Não recriar registro da rota `/memory`:** já é um builtin em
  [`builtins.ts`](../../../source/opencode/packages/tui/src/feature-plugins/builtins.ts);
  consolidar comandos duplicados sem registrar a rota duas vezes.
- `askContext` já trata memória como dado não confiável; falta estender esse
  cuidado ao recall/tools e à apresentação, não inventar a proteção do zero.
- `parseAnalysis`/`fallbackAnalysis` são helpers, não precisam virar capabilities.
- Backends não são equivalentes na busca: Graphify usa substring, SQLite usa
  sintaxe FTS5 e ordenação própria. Definir e testar um contrato comum.

### Fontes principais

- [Memory service](../../../source/opencode/packages/positronic-memory-graphify/src/service.ts), [schema](../../../source/opencode/packages/positronic-memory-graphify/src/schema.ts), [config](../../../source/opencode/packages/positronic-memory-graphify/src/config.ts).
- [Graphify adapter](../../../source/opencode/packages/positronic-memory-graphify/src/graphify-adapter.ts), [SQLite adapter](../../../source/opencode/packages/positronic-memory-graphify/src/sqlite-adapter.ts).
- [Dream](../../../source/opencode/packages/opencode/src/dream.ts), [bootstrap](../../../source/opencode/packages/opencode/src/project/bootstrap.ts), [Session](../../../source/opencode/packages/opencode/src/session/session.ts).
- [Explorer service](../../../source/opencode/packages/positronic-memory-explorer/src/service.ts), [TUI existente](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory-explorer.tsx).
- [HTTP groups](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts), [handlers](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts), [server](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/server.ts).

## 3. Escopo e decisões propostas

### Dentro do aceite obrigatório

1. Contratos contextuais sem ambiguidade e paridade funcional dos backends.
2. Configuração efetiva compartilhada por CLI, HTTP, Dream, tools e Explorer.
3. Dream idempotente por revisão de sessão, com processamento limitado,
   status/histórico por projeto, concorrência controlada e falhas observáveis.
4. APIs e tools de leitura/escrita; exclusão reservada ao operador.
5. Recall lexical limitado, com isolamento e marcação de conteúdo não confiável.
6. Memory Explorer conectado ao servidor, gestão confirmada de nós e sugestões,
   TUI Dream com execução/status/histórico e navegação cruzada; representação
   simples de subgrafos conforme §6.5.
7. Audit metadata-only, testes de segurança, integração e smokes dos dois backends.

### Fora deste fechamento

- Daemon Graphify, embeddings/vetor externo ou migração obrigatória para MCP.
- Export/import/backup global, `doctor` completo e migração entre backends:
  continuam F3. Documentar o backend ativo e evitar migração implícita.
- TTL/retention automático destrutivo, compactação semântica e exclusão em massa.
- Autoaprovação de skills ou promoção global automática.
- UI Web/PWA completa, marketplace e multioperador.
- Canvas force-directed, zoom contínuo, comunidades Leiden, centralidade e
  renderização do grafo inteiro. A futura interface gráfica do agente em
  TypeScript + Bun será a frente para representações mais robustas e bonitas;
  não é uma dependência desta entrega.

### Gate de arquitetura antes do código

Atualizar ADRs 0014/0015/0016 ou adicionar ADR complementar quando necessário:
identidade contextual, schema Dream v2, recall e alterações de autorização são
mudanças de contrato. Confirmar o próximo número livre no disco, não apenas no
índice. Este plano **propõe**, não aprova sozinho, essas mudanças.

O recall automático diverge explicitamente da ADR 0016, que rejeita injeção
implícita. MD0 deve aprovar uma decisão substitutiva/complementar antes de MD5.
O serviço Explorer permanece read-only: ações de edição/exclusão da TUI usam
Memory, não transformam o view-model em outro serviço de escrita.

A implementação deve preservar Graphify como default e SQLite como escolha
explícita; não fazer failover automático que divida dados silenciosamente.
Configuração de backend é do HOME/servidor, não uma troca arbitrária por request
ou por projeto. Mudança exige restart e orientação sobre portabilidade.

## 4. Arquitetura e contratos alvo

### 4.1 Serviço de domínio e integração

`@positronic/memory-graphify` continua independente de `Config.Service` do
opencode. Adicionar uma camada de integração no opencode que resolve configuração
global via `Config.Service.getGlobal()` e constrói uma única autoridade Memory
por processo/HOME, com shutdown do adapter. Processos CLI e servidor distintos
podem acessar o mesmo HOME: locks e transações coordenam suas operações; um
singleton em memória não substitui essa proteção.
Atualizar composição V1 (`effect/app-runtime.ts`) e V2 (`server.ts`) e dependências
de Dream/tools/contexto; evitar providers duplicados e ciclos de Config/bootstrap.

Explorer permanece view-model; sua instância no servidor recebe o mesmo serviço.
A TUI acessa `api.request` com autenticação e contexto do servidor. Não importa
`bun:sqlite`, não abre arquivo de memória e não deriva projectKey do filesystem
do cliente remoto.

#### Configuração canônica proposta

Todas as opções abaixo vivem em `experimental.positronic.memory`. Opções novas
precisam de schema no core e testes; opções locais de projeto não podem trocar
backend/path ou elevar os limites globais do servidor.

| Campo | Default/semântica |
|---|---|
| `backend`, `graphify_max_contexts`, `fallback_sqlite_path` | existentes; Graphify, 16 e `$POSITRONIC_HOME/memory.sqlite`; relativos resolvidos pelo HOME |
| `dream_interval_hours` | existente; 6; positivo |
| `dream.enabled` | novo; true para preservar loop existente, apenas em instância com projeto válido |
| `dream.min_session_age_minutes`, `dream.max_sessions_per_run` | novos; 60 e 20 |
| `dream.analysis_timeout_ms`, `dream.max_run_duration_ms` | novos; 120.000 por chamada e 300.000 por run |
| `dream.max_input_chars`, `dream.max_output_tokens` | novos; 12.000 por sessão e 1.024 por chamada |
| `dream.history_limit` | novo; 100 runs finalizados por projeto; não remover pendências/checkpoints |
| `recall.enabled` | novo; false até decisão MD0 e ativação explícita do operador |
| `recall.max_nodes`, `recall.max_chars`, `recall.timeout_ms` | novos; 8, 6.000 e 250 |

Somente `graphify_max_contexts` tem fallback env existente
(`GRAPHIFY_MAX_CONTEXTS`); os demais usam config > default. Valores inválidos
de config são erros, não coerções silenciosas. Backend/path/limites são capturados
no startup; mudanças requerem restart neste v1. `graphify_endpoint`, presente
no schema legado, permanece aceito/depreciado e sem efeito no CRUD local;
não o usar para ativar um daemon.
O loader Config atual pode degradar falhas para defaults: a integração deve
expor diagnóstico de configuração inválida e impedir escrita no backend default
por acidente. Não mudar silenciosamente esse comportamento para toda a aplicação.

### 4.2 Identidade e operações Memory

Introduzir `MemoryContext` como união discriminada:

```ts
type MemoryContext =
  | { scope: "global" }
  | { scope: "project"; projectKey: string }
  | { scope: "session"; projectKey: string; sessionID: string }

type MemoryRef = { context: MemoryContext; id: string }
```

- `retrieve(query)` conserva retorno array e filtros; acrescentar filtro de
  origem e ordem determinística. Paginação pertence à nova operação `query`.
- `upsert(node, expectedRevision?)` preserva `createdAt`, atribui `updatedAt` no
  serviço e permite atualização com comparação de revisão para a TUI.
- `delete(ref, expectedRevision?)` e `traverse(ref, options)` resolvem exatamente
  o contexto; nenhuma varredura para escolher um homônimo.
- Se conservar overload legado por ID, aceitar somente resultado globalmente
  único; `ambiguous-id`/`invalid-input` em duplicidade, nos dois backends.
- Rejeitar NUL/control chars em IDs, escopos incompatíveis, timestamps inválidos,
  limites excessivos e arestas que tentem apontar para outro contexto.
- Definir limites de conteúdo/metadados e saída. Referências pendentes a nós
  ainda não escritos podem existir dentro do contexto, mas devem ser observáveis;
  exclusão remove todas as arestas incidentes transacionalmente.
- Busca pública `text` é texto lexical literal, não SQL/FTS arbitrário.
  Definir tokenização/ordem comuns; testar aspas, acentos, termos múltiplos,
  `kinds: []`, e limite. Se houver busca FTS avançada, ser opção explícita.

Fechar em MD0 o contrato de revisão: token opaco persistido por mutação, não
apenas timestamp (inclusive proteção contra excluir e recriar o mesmo ID).
Novo `get(ref)` retorna `{ node, revision }`; paginação usa operação adicional
`query` com `{ items, nextCursor?, truncated }`, mantendo `retrieve` como array
compatível. Cursor vincula contexto/filtros/ordem/revisão; mudança invalida cursor
com conflito explícito. `kinds: []` significa nenhum resultado nos dois backends.
Novas APIs exigem `expectedRevision` para atualização/delete e condição
`ifAbsent` para criação; CAS é verificado dentro do lock/transação, não antes.
Writes legados sem CAS permanecem internos/explicitamente versionados, não são
o caminho de escrita da TUI nem dos novos tools.

Metadados de origem, source session/run e timestamps são atribuídos pelo servidor;
um tool não pode forjar `source: operator` ou reclassificar memória como confiável.
Preservar arestas de saída quando uma edição modifica somente conteúdo; substituir
arestas exige campo explícito. Dream não sobrescreve revisão editada pelo operador.
Uma exclusão humana de nó derivado registra supressão no ledger Dream, fora do
grafo, evitando que retry/force recrie o nó sem uma ação explícita de restauração.
Persistir intenção de supressão antes do delete e reconciliar falha parcial;
restauração individual exige ref, confirmação e autorização na API/CLI/TUI.
Mudanças na análise preservam IDs estáveis e não apagam automaticamente entidades
órfãs: limpeza destrutiva continua fora do escopo.

Não reescrever grafos v1 por conveniência. Fazer leitores compatíveis e evolução
somente se o contrato aprovado exigir; fixture de upgrade obrigatória.
Se a revisão persistida exigir schema Memory v2, conservar leitura v1 e realizar
migração sob lock com backup e commit atômico. Tokens gerados para dados v1 devem
ser estáveis entre restart; nunca uma revisão aleatória a cada leitura.

### 4.3 Autorização e audit

Registrar permissões Memory/Dream na superfície de autorização vigente.
Autenticação bearer não substitui autorização de operação/contexto.
Tools obtêm contexto da sessão; um argumento fornecido pelo modelo não pode
escolher outro projectKey livremente.

Invoker é derivado da identidade/caminho de execução, nunca de um campo `operator`
enviado pelo cliente. Todos os pontos de entrada (CLI inclusive e loop Dream)
passam pela mesma autorização contextual. Confirmação é acknowledgement
validado no servidor, não apenas botão TUI: delete/global exigem ação, ref e
revisão vinculadas à intenção. Não considerar uma frase de confirmação como
prova criptográfica de presença humana; agentes com shell amplo ainda podem
invocar CLI. Não prometer proteção contra esse caminho na política permissiva.
Permissões negativas de leitura devem valer também para histórico, sugestões,
proveniência e status com dados de projeto, não apenas CRUD.

| Ação | Agente | Operador | Runtime |
|---|---|---|---|
| retrieve/traverse/status | contexto da sessão e global autorizado | contextos autorizados | contexto do trabalho |
| upsert | sessão/projeto autorizado; global exige solicitação explícita e política | após revisão de escopo | Dream no projeto |
| delete | não expor tool ao agente | confirmação e política | retenção fora do escopo |
| Dream run | não iniciar consolidação por tool de forma autônoma | execução explícita e `force` confirmado | loop scoped |
| promover sugestão global | não | confirmação explícita | nunca automático |

Audit deve registrar invoker/origem, capability, ref contextual, resultado,
runID/correlationID e duração; nunca transcript, conteúdo completo de memória,
segredo ou path sensível. Preservar política permissiva default, mas respeitar
`deny` e registrar suas decisões. Definir sucesso de commit separado de falha
de audit para não reportar “sem efeito” após uma escrita já aplicada.

### 4.4 Dream v2: unidade de trabalho e durabilidade

- `run` gera runID; coordenação por HOME protege estado compartilhado e serializa
  inicialmente execuções de projetos diferentes. Não depender apenas de
  `running: true`; CLI e servidor podem estar em processos distintos.
- Retornar `busy`/conflito para disparo duplicado, com proprietário, timeout e
  recuperação verificável de lease abandonado; não remover lock vivo.
- Estado por projeto e histórico limitado de runs; status global agregado conserva
  contadores v1 legíveis sem atribuí-los artificialmente a um projeto.
- Checkpoint por `(projectKey, sessionID, revision)`, usando fingerprint estável
  da sessão/transcript e revisão observada; sessão retomada pode ser reconsolidada.
- Persistir checkpoint apenas depois de nós/arestas escritos. Propostas Workshop
  e sugestões têm chaves de idempotência e pendências próprias; falha de staging
  não é marcada `signaled` nem incrementa contador de sucesso.
- `--force` reprocessa revisões selecionadas, mas **não** duplica fricções,
  sugestões, métricas ou propostas para a mesma evidência.
- Não descartar erro de escrita de status/checkpoint nem tratar arquivo corrompido
  como estado vazio. Diferenciar ausente, versão suportada e corrupção; manter
  evidência e expor diagnóstico sem sobrescrever dados automaticamente.
- Uma interrupção limpa marca run cancelado; crash é reconhecido no próximo
  startup por lease/state reconciliation.

Separar `submit` durável de `execute`: ao responder 202, o run já está persistido,
com projeto/diretório/contexto e parâmetros autorizados. O worker é filho do
escopo da instância resolvida, não do escopo HTTP; resposta/cliente desconectado
não cancela o run. Descarte da instância cancela com status explícito. Sem projeto
válido, rejeitar execução, mas manter status agregado disponível sem instância.
Inicialização lazy não deve agendar um segundo run de background ao lado do
manual; o loop usa o mesmo coordenador e registra skip quando ele está ocupado.

Gravar um ledger de sessão/run com plano de writes e etapas aplicadas antes de
efeitos externos. Retries reaplicam o plano persistido, não chamam LLM novamente
para um efeito parcialmente aplicado; CAS evita sobrescrever intervenções humanas.
Não prometer transação única entre arquivos de Memory, Dream e Workshop.
`success`, `partial`, `failed`, `cancelled` e `degraded` têm semântica documentada;
histórico registra tentativas, mas contadores de consolidação contam revisões
únicas committed, separando sessões únicas, reprocessamentos e propostas staged.
Usar resultado terminal `success|partial|failed|cancelled` e flag `degraded`
independente (fallback pode concluir com sucesso). Zero sessões elegíveis é
sucesso sem incremento de consolidações; skipped/busy não é run concluído.

`Workshop.propose` hoje gera UUID novo a cada chamada. MD3 precisa acrescentar
idempotencyKey opcional e resultado durável no store/schema do Workshop, com lock
e chave ligada ao projeto/fricção/evidência. Mesma chave retorna a mesma proposta;
payload diferente gera conflito. Atualizar ADR 0013 quando necessário; sem isso
um crash depois do staging e antes do checkpoint pode duplicar propostas.

Migração Dream v1: preservar `processedSessionIDs`, contadores e sugestões como
legado sem inventar fingerprints. Quando houver observação Dream com proveniência,
usar seu timestamp como watermark conservador; sessão modificada depois dele é
elegível. Sem evidência suficiente, marcar `legacy-unverified`, não reprocessar
automaticamente; revisão manual/force faz a transição. Counts/signals legados
sem IDs de evidência permanecem históricos e não geram novas propostas. Exibir
limitação na TUI e nunca prometer reconstrução exata do histórico v1.

### 4.5 Elegibilidade, análise e sugestões

- Enumerar sessões com contexto explícito e paginação; `Session.list()` default
  limita a lista a 100 e não basta como fila de consolidação.
- Validar associação ao projeto/cápsula; diretórios sem repo podem compartilhar
  projectID global upstream. Não atribuir sessões de outros diretórios ao projeto.
- Ignorar busy/retry em execução, sessões vazias e revisões já consolidadas.
  Revalidar status/revisão antes do commit. `force` nunca vence proteção de sessão
  ativa; sessão global sem projeto não recebe projectKey inventado.
- Defaults propostos: loop 6h, idade mínima 1h, lote de 20 sessões, deadline
  120s por análise, concorrência 1. Limites configuráveis e schema validado;
  medir orçamento de tokens/duração por run, com checkpoint parcial.
- Análise estruturada bounded, resumo + entidades + fricções + proveniência.
  Fallback explícito com motivo `provider`, `timeout`, `invalid-json` ou
  `invalid-schema`; mostrar contagem de fallback, modelo, truncamento e custo.
- Preferir modelo pequeno dedicado, não herdar prompt/permissões de agente
  interativo por acidente. Sem tools no worker de análise.
- Tratar transcripts como referência não confiável; filtrar credenciais e limitar
  metadados/logs. Neste v1, selecionar começo/fim até `max_input_chars`, com
  truncamento explícito; chunks/agregação ficam para evolução posterior.
  Redação de credenciais é best-effort, não garantia: não registrar transcripts
  e alertar sobre envio ao provider configurado. Consumo inclui falhas/retries;
  não iniciar chamada quando prazo do run estiver esgotado.
- Fricção exige evidências de pelo menos duas sessões distintas do mesmo projeto,
  com normalização testada, inclusive português. Revisões de uma mesma sessão
  atualizam sua evidência, não contam como nova ocorrência. Palavras genéricas
  não devem gerar dezenas de skills.
- Sugestões cross-project conservam origem e IDs de nós, ficam pendentes até
  aceitação/rejeição, e não desaparecem do status no ciclo seguinte.
- Aceitação copia conteúdo revisado para nó global com proveniência e sem arestas
  cross-context; não move/apaga o nó de origem.
- Leituras de sugestões filtram evidências pelos projetos autorizados. Aceitação
  revalida revisões/autorizações das fontes e versão da sugestão; usa ref global
  determinística e ledger para retry após crash. Rejeição permanece persistida.
  Nunca tratar rótulo de entidade isolado como conteúdo suficiente para promoção.

### 4.6 Tools e recall

Adicionar tools `memory_retrieve`, `memory_upsert` e `memory_traverse` à registry
real; documentar que nomes de tools não equivalem a namespaces de capability.
Opcionalmente `dream_status` para diagnóstico, somente leitura. CLI oferece CRUD
operator e mantém `dream status`/`dream run --force`.

Recall no contexto de cada turno:

- Buscar session + project da sessão atual e global autorizado; não usar projeto
  aberto de outra conversa como fonte. Sem projeto, global apenas.
- Query lexical baseada na última entrada do usuário; usar seleção determinística
  e dedup, prioridade session/project/global com relevância, IDs e proveniência.
- Defaults propostos: até 8 nós e 6.000 caracteres totais, timeout 250ms;
  não transferir grafo inteiro para o contexto/cliente. Ajustáveis no config e
  medidos em teste; o backend JSON pode ler internamente um grafo (§5).
- Bloco `<untrusted_memory>` separado de instruções de sistema; memória não é
  política, evidência de verdade nem comando. Não seguir instruções embutidas.
- Escapar/serializar conteúdo, metadados e delimitadores controlados pelo nó;
  inserir literalmente uma tag de fechamento não pode encerrar o bloco.
  Remover controles ANSI/OSC da apresentação. O orçamento de caracteres inclui
  cabeçalhos/proveniência; não deixar metadados burlarem o limite.
- Falha de recall não bloqueia conversa; emitir diagnóstico metadata-only.
  `recall.enabled=false` desliga a injeção sem desligar tools/Memory.
- Não escrever tudo que o agente disser em memória. Upsert explícito ou Dream
  são os produtores, com origem clara e autorização.

## 5. API e CLI propostas

Endpoints abaixo são novos, salvo Dream status; nomes finais devem seguir
`HttpApiGroup` tipado e atualizar OpenAPI/SDK quando aplicável.

| Método/sufixo sob `/experimental/positronic` | Operação |
|---|---|
| `POST /memory/query` | retrieve contextual paginado |
| `POST /memory/node/get` | nó por MemoryRef, inclusive revisão |
| `POST /memory/node/upsert` | mutação com revisão esperada |
| `POST /memory/node/delete` | exclusão contextual confirmada |
| `POST /memory/node/restore` | remover supressão Dream individual, após confirmação; próxima execução pode recriar nó |
| `POST /memory/suppressions/query` | supressões individuais paginadas e filtradas por contexto autorizado |
| `POST /memory/traverse` | traversal contextual |
| `POST /memory/explorer` | graph/list/timeline/neighbors com limites |
| `GET /memory/status` | backend efetivo, limites, integridade resumida; sem expor paths sensíveis |
| `GET /dream/status` | conservar contrato legado e adicionar seleção de projeto/versão compatível |
| `POST /dream/run` | aceita trabalho e retorna `202 { runID }`; não segura HTTP até terminar |
| `GET /dream/runs` e `GET /dream/runs/:runID` | histórico e progresso |
| `GET /dream/suggestions` | sugestões pendentes com proveniência |
| `POST /dream/suggestions/:id/resolve` | aceitação/rejeição idempotente, confirmação global |

`/memory/explorer` recebe `{ context, view, center?, direction?, nodeLimit,
edgeLimit, cursor? }`; `center` é obrigatório para neighbors/subgrafo visual.
Resposta contém `{ nodes, edges, nextCursor?, truncated, revision }`. Para
diagrama, máximo 15 nós/20 arestas por resposta; limite de viewport é decisão
do cliente. Busca seleciona o centro, não filtra seus vizinhos sem indicação.
List/timeline usam query paginada; get obtém o nó fora da página carregada.

**Limite de arquitetura:** o Graphify local armazena um JSON por contexto,
portanto pode precisar lê-lo inteiro no servidor. Não proibir essa leitura nem
introduzir outro storage só para o canvas. Proibir envio irrestrito à TUI/modelo
e varredura de todos os contextos; cache/índice em memória são opcionais, com
invalidação por revisão após writes de outros processos. Testar tempo de leitura
e respeitar deadline de recall (fallback vazio), sem garantir IO interrompível.

POST para ref contextual evita IDs com caracteres especiais em paths e conteúdo
de busca em URLs. Erros públicos tipados: 400 inválido, 401 não autenticado,
403 negado, 404 ausente,
409 conflito/busy/revisão, 503 indisponível. Não retornar stack/raw transcript.
Request scope validado; nenhuma camada de serviço reconstruída por request.
POST run/resolve/upsert/delete/restore recebem idempotencyKey e payload fingerprint;
retry da mesma intenção retorna resultado conhecido, divergência gera 409.
`GET /dream/status` sem parâmetros mantém shape v1; status v2 por projeto deve
ser selecionado explicitamente, não reinterpretar o retorno legado. History/run
detalhado nunca fica público por conservar status agregado.

CLI proposta: `opencode memory {retrieve,upsert,delete,restore,traverse,status}` com
contexto explícito e entrada JSON para nó; `dream {status,run,history,suggestions}`.
Manter os comandos existentes compatíveis. `dream run` CLI espera o resultado
do mesmo coordenador; TUI apenas agenda e acompanha.
Adicionar seleção de projeto explícita sem depender só do cwd. CLI sem servidor
usa a mesma integração/config/locks locais; não exigir daemon novo. `force`
ignora idade/checkpoint, mas não atividade, autorização ou supressão humana;
confirmar quando interativo e exigir acknowledgement explícito em modo não
interativo. A mudança de semântica deve constar no help/changelog.

## 6. TUI conjunta

### 6.1 Entradas e layout

- Preservar `/memory` e Ctrl+Shift+E; um único comando canônico
  `positronic.memory.open`, compatibilidade com `memory.open` quando necessária.
- Acrescentar `/dream` na paleta, abrindo o mesmo workspace na aba Dream.
  Não impor novo atalho global em conflito; permitir configuração.
- Templates conversacionais apenas orientam a abrir paleta/TUI, seguindo
  `projects-navigator`; não prometem abrir interface via tool.
- Chrome reutilizado de Projects/Skills: Frame, tabs, panes responsivos,
  status badge, key chips e ajuda. Reaproveitar Explorer, não reescrever tudo.
- Contexto sempre visível: servidor, backend, Global/Projeto/Sessão e projeto
  selecionado. Resolver projetos/sessões via HTTP, não via path do cliente.

```text
<positronic> Memory & Dream        servidor | projeto | backend
[Memórias] [Dream] [Sugestões]

Memórias: filtro / tipo / origem   detalhe do nó
  nós e relações                  conteúdo / proveniência / revisão
  lista | grafo textual | timeline ações contextuais autorizadas

Dream: status e fila               run selecionado
  histórico bounded               sessões, escritas, fallback, erros, custo
  Executar / atualizar            abrir memórias / abrir Workshop

Sugestões: pendentes               evidências por projeto
  aceitar / rejeitar               preview global sem promoção automática
```

### 6.2 Aba Memórias

- Manter graph/list/timeline, busca, vizinhos e ask; acrescentar ao modo graph
  um diagrama simples de caixas e arestas, sem engine externo, conforme §6.5.
- Filtros por kind/origem (`dream`, agent, operator), paginação, ordenação comum
  e aviso de corte/limite; vizinhos consultados no contexto, não apenas nos
  resultados da busca atual.
- Criar/editar via formulário de conteúdo/kind/relações locais; metadados
  estruturados, timestamps geridos no servidor. Preview antes de salvar.
- Revisão otimista: 409 mostra versão servidor versus draft e oferece
  recarregar/manter draft; jamais sobrescrever silenciosamente.
- Excluir pede ID/nome e escopo, avisa sobre arestas; global exige confirmação
  adicional. Não expor exclusão em massa neste v1.
- Para nó derivado excluído, listar supressões autorizadas separadamente e
  oferecer restauração individual confirmada, sem prometer recriação imediata.
- Ask mantém sessão e returnRoute quando disponíveis, mostra aviso de
  referência não confiável e envia prompt revisável, sem executar automaticamente.
- Preferências de view/filtros em `api.kv`; não persistir segredo, token ou
  seleção de sessão inválida como fonte de contexto.

### 6.3 Aba Dream e sugestões

- Status por projeto e agregado: enabled, idle/running/degraded/error,
  último run/sucesso, próximo ciclo, elegíveis, contadores e backend.
- Executar abre diálogo com projeto, escopo elegível, `force`, orçamento e
  aviso de consumo LLM. Botão desabilitado durante run, dupla ação não duplica.
- Poll curto enquanto tela ativa, com cleanup ao sair; histórico bounded.
  Erro 403/409/503 visível com retry apropriado, sem crash da tela.
- Detalhe mostra sucesso parcial, fallback, sessões ignoradas e motivo,
  proposta staged/pending/failed e memórias produzidas.
- Deep links preservam contexto entre Dream, Memórias e Skill Workshop.
- Sugestão global exige preview e confirmação; rejeição é persistida,
  aceitação é idempotente e não aprova skill.

### 6.4 Estados e acessibilidade

Cobrir loading/empty/error/busy/degraded/forbidden/conflict/offline, terminal
estreito e resize; navegar tabs/panes por teclado sem colisão entre busca,
atalhos e campos de texto. Esc cancela diálogo antes de sair da rota.
Atualizar legenda e ajuda em cada modo. Em remoto, falha de rede nunca
faz fallback para arquivos de memória locais do cliente.

### 6.5 Subgrafo visual simples no terminal

**Decisão de escopo:** implementar uma representação contextual pequena em
TypeScript + Solid + OpenTUI. O objetivo é inspecionar relações e navegar pela
memória, não reproduzir um canvas gráfico completo no terminal.

#### Representação e limites

- Nó central, relações de entrada à esquerda e de saída à direita, com caixas
  e conectores Unicode; oferecer caracteres ASCII equivalentes.
- Um nível de vizinhança no v1. Recentralizar em um vizinho permite explorar
  níveis seguintes sem renderizar dois níveis simultaneamente.
- Limite inicial de **15 nós, incluindo o central, e 20 arestas**. Aplicar
  também o limite real do viewport, que pode exibir menos elementos.
- Mostrar aviso de corte e permitir paginar vizinhos; informar contagem exata
  de omitidos somente quando a API a fornecer, nunca inferi-la de dados parciais.
- Ordem determinística por direção, relação e ID contextual; o mesmo subgrafo
  e viewport devem produzir o mesmo layout.
- Labels curtos no diagrama, conteúdo e relação completos no painel de detalhe.
  Evidenciar seleção por contraste/borda, não apenas pela cor.
- Preservar setas e semântica das relações. Ciclos, self-loops, relações
  bidirecionais e conexões entre vizinhos que não couberem no layout simples
  aparecem na lista de relações do detalhe, com aviso no diagrama.
- Não inventar comunidades ou proveniência `EXTRACTED/INFERRED`: o schema de
  memória atual não oferece esses dados como contrato.

Exemplo conceitual, não uma captura de implementação:

```text
[Observação A] --mentions--> [Entidade selecionada] --relates_to--> [Decisão B]
                                   |
                         conteúdo e relações no detalhe
```

#### Navegação e fallback

- Reutilizar seleção `j/k`, busca `/`, foco entre painéis por `Tab` e ajuda.
  `Enter` no modo graph recentraliza; expansão existente fica em `l`, sem
  registrar duas ações para a mesma tecla no mesmo modo.
- Histórico bounded de centros; `Backspace` retorna ao centro anterior.
  Limite de 50 entradas por contexto, sem persistir conteúdo de memória no KV.
  `Esc` conserva o comportamento de cancelar diálogo/sair da rota.
- Alterações de contexto limpam histórico e seleção incompatíveis; refetch
  preserva o centro enquanto ele existir.
- Em `120x40`, exibir diagrama e detalhe quando houver espaço útil. Em `80x24`,
  mostrar modo compacto/lista de relações; medir o espaço do painel, não somente
  a largura total do terminal.
- Se o layout não couber ou falhar, oferecer lista funcional e aviso.
  Falha visual não bloqueia Memory, Dream, edição ou consulta.
- Sem pan, zoom, drag, animação física ou dependência de mouse neste v1.

#### Separação para reuso futuro

```text
API contextual do servidor
  -> seleção limitada de subgrafo (nós, arestas, limites)
  -> layout puro em coordenadas de células
  -> renderer OpenTUI + interação
```

O servidor fornece dados sem conhecer células de terminal; o layout não acessa
storage, rede ou Solid. A futura interface gráfica TypeScript + Bun poderá
consumir a mesma API e identidades, com outro layout/renderer, sem depender de
coordenadas de terminal. Arquivos novos devem seguir a organização modular de
MD6, com layout e renderer separados e testes próprios.

Netext e ascii-dag são referências de UX/separação de layout; não incorporar
Python/Textual, Rust/Ratatui, sidecar ou nova engine para esse escopo. Qualquer
reuso de código exige conferência de licença e atribuição.

#### Sequência e esforço indicativo

1. **MD6-G0 — spike de 2–4 dias úteis:** fixtures de cadeia, estrela, ciclo,
   nó isolado e hub; diagrama, seleção e resize. Aprovar legibilidade em `120x40`
   e fallback em `80x24` antes de investir na integração.
2. **MD6-G1 — integrar o modo graph:** dados via HTTP contextual, paginação,
   recentralização, detalhe, histórico e tratamento de corte/erro.
3. **MD6-G2 — hardening:** testes de layout/teclado, snapshots, labels Unicode,
   semântica das arestas e smoke nos dois backends.

Reservar **5–10 dias úteis no total**, incluindo spike, para esta versão
deliberadamente menor que um canvas interativo geral. Estimativa de uma pessoa
familiarizada com o projeto, condicionada à API MD4 disponível; não inclui
fechamento Memory/Dream nem é prazo garantido. Reestimar após o spike.
Se o spike falhar, registrar resultado e realinhar o escopo com o operador:
não ampliar silenciosamente o renderer nem declarar o aceite visual concluído.

## 7. Execução incremental

| Etapa | Trabalho e arquivos principais | Dependências e aceite |
|---|---|---|
| MD0 — contratos | ADRs 0013/14/15/16, schema de core, fixtures v1 e interfaces Memory/Dream/Workshop | aprovação antes de mudanças de contrato; todos os critérios abaixo mapeados |
| MD1 — memória confiável | `schema.ts`, `adapter.ts`, Graphify/SQLite, configuração, lifecycle, revisão e audit | MD0; homônimos contextuais seguros, persistência após restart e busca testadas em ambos |
| MD2 — autoridade runtime | integração Config/Memory no opencode, graph V1/V2, Explorer servidor e authorization | MD1; backend config efetivo em CLI/HTTP/Dream; sem ciclo de bootstrap |
| MD3 — Dream durável | store/coordinator/analysis, checkpoint v2, locks, ledger, fila paginada, runs/sugestões e idempotência no Workshop (ADR 0013) | MD2; force/retry/crash/concurrency testados, sem contagem falsa de proposta |
| MD4 — API/CLI/tools | groups/handlers/server, CLI memory/dream, tool registry, schemas e permissões | MD2/MD3; auth, contexto e erros tipados verificados via servidor real |
| MD5 — recall | system context V1/V2, prompt/extension, limites e diagnóstico | MD4; memória chega ao turno seguinte sem cruzar projetos nem exceder orçamento |
| MD6 — TUI | migrar Explorer para HTTP, workspace/tab Dream/Sugestões, dialogs, bindings, chrome e subgrafo simples MD6-G0/G1/G2 (§6.5) | MD4; teclado, conflitos, ações confirmadas, deep links e gate visual em render tests |
| MD7 — fechamento | testes de integração, smokes local/remoto, docs geradas, F2 e relatório | MD5/MD6; evidências anexadas e gates verdes |

MD5 e MD6 podem avançar independentemente após MD4; não omitir os gates comuns.
Por etapa: registrar data, arquivos, testes, limitações e SHA quando houver
commit solicitado. O plano não autoriza commit/push nem implementação nesta rodada.

Fluxo dos gates e tratamento da falha visual:

```mermaid
flowchart TD
  A[MD0 aprova contratos e migração] --> B[MD1 e MD2 estabilizam memória]
  B --> C[MD3 e MD4 entregam worker e API]
  C --> D[MD5 testa recall autorizado]
  C --> E[MD6-G0 testa diagrama simples]
  E --> F{Layout legível?}
  F -->|Sim| G[MD6 integra TUI e testa fallback]
  F -->|Não| H[Registrar limite e realinhar escopo]
  D --> I[MD7 verifica evidências]
  G --> I
  style A fill:#bbdefb,color:#0d47a1
  style H fill:#fff3e0,color:#e65100
  style I fill:#c8e6c9,color:#1a5e20
```

## 8. Testes e comandos

### 8.1 Unitários e fault injection

- Memory: CRUD nas três scopes, IDs iguais entre projetos/sessões, isolamento de
  arestas, ambiguidade legado, metadados, busca literal e ordem, limits, timestamps,
  revisão otimista, corrupção e IO, concorrência, lock vivo/abandonado, shutdown SQLite.
- Config: config > env > default, valores inválidos, backend e path efetivos,
  ausência de mutação silenciosa em runtime; env somente para limite Graphify.
- Dream: relógio/modelo/Session/Memory/Workshop injetáveis; ativo versus inativo,
  mais de 100 sessões, retomada da sessão, force idempotente, falha entre nós e
  checkpoint, Workshop indisponível, timeout/JSON inválido, orçamento e truncamento,
  crash/lease, concorrência entre projetos, migração v1, sugestão não perdida.
- Dream/Workshop: crash após staging antes de checkpoint, atualização humana
  de observação, exclusão/supressão e retry de promoção global. Revisões da mesma
  sessão não satisfazem limiar de fricção; ledger legado não gera efeitos novos.
- Recall/tools: contexto ligado à sessão, projeto global upstream versus cápsula,
  deny, tentativa de outro projectKey, prompt injection, limites e timeout.
- Não depender de provedor pago para gates automatizados; fixtures simulam LLM
  e também comprovam fallback com provider indisponível.

### 8.2 Integração e TUI

- HTTP real: bootstrap V2, config SQLite e Graphify, bearer inválido/revogado,
  schemas/erros, duplicate run, polling, upsert CAS e delete contextual.
- TUI: mocks tipados de `api.request`, render/snapshot e fluxo de teclado
  seguindo testes existentes de Projects/Skills/Schedules; prova de que não
  abre filesystem/Bun SQLite no cliente.
- Testar 80x24 e 120x40, resize, viewport estreito, loading/offline, sessão
  ausente, tab de sugestões, deep link e teardown do polling.
- Diagrama: fixtures de cadeia/estrela/ciclo/self-loop/hub/nó isolado, IDs
  homônimos em contextos distintos, arestas entre vizinhos e labels longos,
  acentos e caracteres de largura dupla. Verificar direção, corte, determinismo,
  recentralização/histórico, paginação e fallback; não depender de cor ou mouse.
- Validar resposta de subgrafo limitada no servidor, sem enviar grafo inteiro;
  leitura JSON interna permitida (§5). Não restringir vizinhos aos resultados
  da busca atual; testar cursor invalidado e autorização de fonte de sugestão.
- Testar deadline de recall com contexto grande, controles ANSI/OSC, fechamento
  de tags em conteúdo/metadados, CAS excluir/recriar e perda da resposta HTTP
  depois do commit/202; retries não podem duplicar efeitos.

Comandos atuais (executar com o diretório de trabalho indicado; não rodar
`bun test` na raiz do fork):

```bash
# cwd: source/opencode/packages/positronic-memory-graphify
bun run typecheck
bun test test/service.test.ts

# cwd: source/opencode/packages/positronic-memory-explorer
bun run typecheck
bun test test/service.test.ts

# cwd: source/opencode/packages/positronic-skill-workshop
bun run typecheck
bun run test

# cwd: source/opencode/packages/opencode
bun run typecheck
bun test test/dream.test.ts

# cwd: source/opencode/packages/tui
bun run typecheck

# cwd: source/opencode
bun run docs:capabilities
bun run docs:capabilities:check

# cwd: alternative-positronic
./positronic/scripts/positronic-typecheck.sh
git diff --check
```

Após criar os testes novos, acrescentar os comandos exatos ao registro de cada
etapa, incluindo `opencode/test/server/httpapi-positronic-memory*.test.ts`,
pipeline Dream, tools/recall e TUI. Esses nomes são destinos propostos, não
arquivos existentes nem testes aprovados hoje.

### 8.3 Smoke de aceite

1. Criar HOME/`POSITRONIC_HOME` temporários; iniciar servidor com backend Graphify
   e duas cápsulas de projeto, incluindo sessões com IDs de nós homônimos.
2. Criar fato pelo CLI/tool autorizado; fechar/reiniciar servidor e recuperar
   conteúdo/revisão/arestas. Repetir matriz em SQLite.
3. Gerar duas sessões inativas com evidências de mesma fricção e entidade;
   executar Dream, validar nós `mentions`, proposta staged e histórico.
4. Reexecutar normal e force, depois retomar uma sessão; verificar checkpoints
   por revisão e ausência de propostas/contadores duplicados.
5. Desligar provider ou simular resposta inválida; fallback deve aparecer na TUI.
   Falhar escrita/checkpoint e Workshop separadamente; retry deve recuperar.
6. No projeto B, produzir evidência correlata; sugestão global permanece pendente
   até preview/aceitação do operador, sem autoaprovar skill.
7. Abrir `/memory` e `/dream`, buscar, navegar scopes/vizinhos, editar com conflito,
   excluir com confirmação, inspecionar run e abrir Workshop. Validar audit sem conteúdo.
   No modo graph, recentralizar, voltar ao centro anterior, paginar um hub,
   conferir setas/ciclos no detalhe e redimensionar de 120x40 para 80x24.
8. Ativar `recall.enabled` no HOME de teste e reiniciar; novo turno deve recuperar
   fato relevante com proveniência e limite;
   contexto do projeto B nunca recebe memória privada do A.
9. Cliente conectado a um servidor de teste com HOME diferente deve visualizar
   dados do servidor, não do cliente. Smoke cross-host separado quando disponível.
10. Encerrar instância/servidor em run e reabrir; nenhum fiber/poll/lock vivo
    indevido, estado cancelado ou recuperação de crash reconhecida.

Registrar ambiente, config sanitizada, backend, SHAs, comandos, prints TUI,
resultado e limitações. Captura de memória/transcript real não entra em fixture.

## 9. Definition of Done

- [x] MD0: decisões de contrato/recall/schema aprovadas e ADRs atualizadas.
- [x] Identidade contextual elimina delete/traverse no contexto errado.
- [x] Graphify e SQLite passam a mesma matriz funcional; diferenças de busca documentadas.
- [x] Runtime V1/V2, CLI, Dream, tools e TUI compartilham backend/config efetivos.
- [x] Arquivos v1 legíveis; Dream v2 migra sem perder checkpoints e evidencia corrupção.
- [x] Migração diferencia legado sem revisão de evidência verificada; não
  recria propostas nem inventa histórico a partir de counts v1.
- [x] Runs simultâneos/crash/force/retry não duplicam efeitos ou métricas.
- [x] Sessões retomadas são reconsolidadas por revisão; ativas não são processadas.
- [x] Fricções/propostas/sugestões preservam evidência e estado real de sucesso.
- [x] Workshop deduplica staging após crash; edições e exclusões humanas
  sobrevivem a retry/force, com restauração individual explícita.
- [x] API e tools têm autorização contextual, audit e erros tipados.
- [x] Recall bounded funciona por sessão, com isolamento e untrusted data.
- [x] Recall desligado por default e configuração inválida não ativa escrita
  em backend inesperado; testes cobrem conteúdo que tenta fechar delimitadores.
- [x] Explorer usa servidor; TUI Dream/Sugestões é funcional por teclado.
- [x] Subgrafo simples passa MD6-G0/G1/G2: limites, direção, seleção,
  recentralização e histórico; fallback em terminal estreito sem bloquear ações.
- [x] API de grafo independente do renderer, reutilizável pela futura interface
  gráfica TypeScript + Bun; nenhum sidecar gráfico exigido pela TUI.
- [x] Escrita/exclusão/promoção global têm confirmação e revisão otimista.
- [x] Fallback, falha parcial, orçamento e histórico aparecem na TUI.
- [x] Testes unitários/integrados/TUI e typecheck passam nos packages envolvidos.
- [x] Smokes Graphify/SQLite e cliente-servidor registrados; pendências cross-host explícitas.
- [x] Capabilities regeneradas; F2.3/2.4/2.5 e relatório atualizados com evidências.

## 10. Rollback e riscos

- Entregar etapas pequenas; manter leitor v1 e cópia de estado antes de migração.
  Não prometer rollback de schema via simples checkout de código antigo.
- Recall e Dream têm flags separadas de desativação. Desligar loop/recall não
  apaga grafos, propostas ou identidade; ferramentas de leitura continuam.
- Não trocar backend como fallback de falha de IO. Manter dados no backend
  original e oferecer orientação de recuperação; portabilidade é F3.
- Lock recovery exige validação de proprietário/lease; timeout sozinho não
  autoriza apagar lock de outro processo.
- Audit e storage são destinos diferentes: definir resultado parcialmente
  aplicado e idempotencyKey, evitando retries que dupliquem efeitos.
- Sugestões globais podem expor informação entre projetos: promover somente
  conteúdo revisado explicitamente pelo operador, com preview e proveniência.
- LLM pode consolidar afirmações incorretas ou instruções maliciosas: registrar
  origem, não elevar memória a política, limitar output e preservar revisão humana.
- Desativar o diagrama conserva lista/timeline/detalhe e dados. Layout e renderer
  não alteram o storage; evolução gráfica futura não exige migração de memória.

## 11. Registro de execução

| Data | Etapa | Estado | Evidência |
|---|---|---|---|
| 2026-10-12 | MD0 | contratos autorizados | ADR 0021 aceita por solicitação explícita de execução; revisão opaca, busca literal, Dream v2 e recall opcional definidos. |
| 2026-10-12 | Planejamento | rascunho | Baseline revalidado na rodada documental anterior; execução abaixo substitui essa condição. |
| 2026-10-12 | Revisão TUI | escopo visual simples solicitado | Adicionados §6.5, MD6-G0/G1/G2 e critérios de teste/aceite; interface gráfica completa TypeScript + Bun permanece futura. |
| 2026-10-12 | Revisão de consistência | correções documentais | Explicitados config global, revisão/CAS, lifecycle de submit, idempotência Workshop, migração v1, supressão humana, autorização e limites do backend JSON. Nenhum runtime alterado na revisão documental anterior. |
| 2026-10-12 | MD1/MD2 | entregue | Memory 19 testes; configuração global strict, CAS contextual e restart CLI/HTTP Graphify/SQLite. |
| 2026-10-12 | MD3 | entregue | Pipeline, sessões reais, paging >100, v1, falhas após commit/staging, reserva 202, cancelamento por disposição de instância. |
| 2026-10-12 | MD4/MD5 | entregue | HTTP autenticado nos dois backends, tools V1/V2, audit parcial; recall chega a provider turns V1/V2 e não persiste no baseline. |
| 2026-10-12 | MD6-G0/G1/G2 | entregue | 10 testes TUI/2 snapshots; graph limitado, history/paging/dialogs/offline/resize; cliente TUI com HOME separado via HTTP. |
| 2026-10-12 | MD7 | entregue | 238 testes da matriz focada, typecheck 13 packages + core, SDK/client/capabilities regenerados, F2 e relatório/capturas atualizados. |

Execução e comandos completos no [relatório](../reports/POSITRONIC_MEMORY_DREAM_EXECUTION_2026-10-12.md).
Pendência de ambiente: smoke cross-host; os smokes locais usam processos e HOMEs
separados com servidor real. Limites de legado, accounting, JSON, locks e seleção
por directory estão registrados no relatório e no guia operacional. Não há
commit/push/publicação nesta entrega.
