# Issue 0010 — `Create` no Memory Navigator exige sessões locais; o grafo nunca é publicado em projetos exógenos

| Campo | Valor |
| --- | --- |
| Status | **Resolvido no checkout** — implementação e validação concluídas em 2026-10-13; imagem Docker não reconstruída nesta execução |
| Severidade | Alta — quebra o fluxo "primeiro grafo" para qualquer projeto cuja cápsula foi registrada mas onde o agente Positronic nunca rodou interativamente (cenário padrão do deploy Docker) |
| Componente | `packages/opencode/src/positronic/memory/graph-operations.ts:350-374` (caminho `inventory` → `no-sources` em `create`); indireto: `packages/opencode/src/positronic/memory/candidates.ts:78-129` (`DreamCandidates.collect` filtra por `owns`); UI: `packages/tui/src/feature-plugins/positronic/memory/projects.tsx:147-159` (texto "Use Create to start one." exibido quando `graphState === "absent"`) |
| Comportamento reproduzido em | Navigator em Docker, projeto `percival-deep-research` (`id 6dcf38ae9379aca8944b7ec7bc461eb1cec9fabe`, registrado em `2026-10-13T12:05:27.090Z` em `/home/bill/Projects/percival-deep-research/.positronic/project.json`); nenhum `session` no DB com `project_id = 6dcf38ae…` (`SELECT COUNT(*) FROM session WHERE project_id = '6dcf38ae…';` → `0`); primeiro `c` retorna `success` mas `graphState` continua `"absent"`; `u` subsequente retorna `409 graph action precondition changed` |
| Aberto em | 2026-10-13 |
| Origem | operador abriu o Memory Navigator com o projeto `percival-deep-research` selecionado, pressionou `c` (Create), viu `create · success · complete · 0 sources · 0 batches · no-sources` no rodapé e `graph absent` no header, depois pressionou `u` (Update) e viu `409: graph action precondition changed` |

## TL;DR

O diagnóstico e os sintomas abaixo registram o comportamento anterior à
correção. A implementação e as evidências estão na seção "Resolução".

A operação `create` em `GraphOperations.execute`
([graph-operations.ts:350-374](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/positronic/memory/graph-operations.ts#L350-L374))
termina com `state: "success"` e `result: "no-sources"` quando o inventário de candidatos (sessões) vem vazio. **A publicação é pulada**: o caminho `processing` → `publishing` (linhas 395-584) nunca executa, então `manifest.generation` permanece `undefined` e o `graphState` fica `"absent"`. O Navigator, por sua vez, continua exibindo `Use Create to start one.` no header mesmo após o "success", porque o `status` re-lido reporta o grafo como ausente.

Esse é o comportamento que o usuário espera que seja diferente: o agente Positronic roda em Docker, pode alternar entre projetos sem nunca executar uma sessão interativa no diretório do projeto (`/home/bill/Projects/percival-deep-research`); mesmo assim, `c` deve criar um **grafo inicial** (vazio) para que o estado do projeto avance de `absent` para `published`. Hoje, `c` em um projeto sem sessões termina "sem erro" mas sem efeito observável, e o único caminho para sair desse impasse é gerar sessões manualmente — o que contradiz o modelo "agente exógeno".

A causa é estrutural: o inventário trata sessões como **pré-condição** para criar o grafo, não como **insumo** de uma etapa posterior do mesmo fluxo. Isso força que o primeiro `c` em qualquer projeto novo falhe em produzir um `manifest.generation` válido até que alguém rode uma sessão interativa no diretório do projeto.

## Sintomas observados

### 1 — Navigator exibe `0 pending · 0 recent · 0 active sources` antes do `c`

Header do Navigator para o projeto `percival-deep-research`:

```
Project CqZJKKxdLR4sYyWzXgnrLLbJ96QFrEpAN0bLfhtJ7nA · Dream enabled · next check 2026-10-13T12:06:27.107Z
/home/bill/Projects/percival-deep-research
0 pending changes · 0 recent · 0 active sources · graph absent
Last checked never · last successful update never
No published graph for this project. Use Create to start one.
```

Todos os contadores são zero. A query SQL no `opencode-local.db` confirma a causa:

```sql
sqlite> SELECT COUNT(*) FROM session WHERE project_id = '6dcf38ae9379aca8944b7ec7bc461eb1cec9fabe';
0
```

Não há sessões registradas para esse `project_id`. O `inspect` em [candidates.ts:21-75](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/positronic/memory/candidates.ts#L21-L75) percorre o `list` paginado, chama `owns(projectKey, session.directory)` (linha 50) e descarta sessões que não pertencem à cápsula do projeto. Como **nenhuma** sessão do DB pertence à cápsula, todos os ramos do laço caem em `continue` e o retorno é `{ pending: 0, recent: 0, active: 0, limited: false }`.

### 2 — `c` retorna `success` mas o header continua `graph absent`

Ao pressionar `c`, o diálogo de confirmação aparece e a operação é submetida. Após o `confirm`, o header do Navigator muda **apenas** no rodapé (linha "create · success · complete · 0 sources · 0 batches · no-sources"); o header continua:

```
0 pending changes · 0 recent · 0 active sources · graph absent
No published graph for this project. Use Create to start one.
```

A operação termina no `execute()` com `result: "no-sources"` e nunca entra no `processing`. Concretamente, no código anterior em [graph-operations.ts](../../../source/opencode/packages/opencode/src/positronic/memory/graph-operations.ts):

```ts
if (!candidates.length) {
  op = {
    ...op,
    state: "success",
    phase: "complete",
    result: op.action === "update" ? "no-op" : "no-sources",
    finishedAt: new Date().toISOString(),
  }
  yield* save()
  return op
}
```

Nenhum `self.storage.publish` é chamado. `manifest.generation` permanece `undefined`, então `dream.ts:573` resolve `graphState` para `"absent"`.

### 3 — `u` subsequente retorna `409 graph action precondition changed`

Quando o operador tenta novamente com `u` (Update) para "forçar" a criação, a checagem de pré-condição em [graph-operations.ts:222-223](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/positronic/memory/graph-operations.ts#L222-L223) recusa a ação:

```ts
if ((input.action === "create") === !!base.generation)
  return yield* error("conflict", "graph action precondition changed")
```

`base.generation === undefined` (grafo ausente) e `action === "update"` ⇒ `(false) === false` ⇒ `true` ⇒ `409`. O Navigator exibe o erro no header: `409: graph action precondition changed · Shift+R to retry`.

A tentativa de `u` é semanticamente incorreta (Update exige grafo existente), mas o usuário é empurrado para ela porque o `c` "passou" sem criar nada.

## Causa raiz

O `execute` de `graph-operations.ts` modela o fluxo como:

1. **inventory** → coleta de sources (sessões)
2. **processing** → análise de cada source via LLM
3. **publishing** → `self.storage.publish({ version: 1, generation, revision })`

Quando o **inventory** falha por falta de sources, o fluxo termina em "success/no-sources" **antes** de tentar criar uma generation. Isso confunde dois conceitos:

- **inventory vazio** = "não há insumos para analisar via LLM" (verdade, dado o modelo atual)
- **grafo vazio** = "estado válido e publicável: `manifest.generation` definido, 0 nodes" (possível, conforme [project-storage.ts:370-387](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/positronic/memory/project-storage.ts#L370-L387) e [project-storage.ts:341-367](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/positronic/memory/project-storage.ts#L341-L367))

O storage distingue ausência de geração de uma geração publicada vazia.
`emptyMemory` atende leituras sem grafo, mas não inicializa artifacts. Ambos
os adapters são lazy: instanciar uma geração com `Effect.void` não cria
`graphify/` nem `memory.sqlite`. A correção precisa materializá-los antes
de selar e publicar a geração.

## Por que o "success" é pior do que uma falha

A combinação `state: "success"` + `result: "no-sources"` + Navigator mostrando `Use Create to start one.` cria uma **ilusão de que o usuário precisa fazer mais alguma coisa** ("tente de novo", "espere mais", "mude para `u`"). Nenhuma das ações seguintes resolve o problema sem sessões locais. O resultado prático é que o operador descobre a restrição **só** depois do erro 409, e o erro 409 não é nem mesmo uma resposta a `c` — é a tentativa subsequente de `u` revelando o estado `absent` que o `c` deveria ter alterado.

## Cenário adjacente: `update` com `no-op`

A mesma linha também afeta `update` quando não há sources novos. Em [graph-operations.ts:370](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/positronic/memory/graph-operations.ts#L370), `update` com `candidates.length === 0` termina com `result: "no-op"`. Esse caso é semanticamente coerente: o `update` não encontrou nada para fazer, então não há o que publicar. **Só `create` com inventário vazio é o caso patológico.**

## Comportamento esperado

Quando o operador pressiona `c` em um projeto sem grafo publicado, a operação `create` deve:

1. Coletar candidates via `DreamCandidates.collect`.
2. Se `candidates.length === 0` e a action for `create`: **publicar uma generation vazia** (`manifest.generation` definido, 0 nodes, `phase: "complete"`, `result: "published"`). O grafo nasce vazio; ele será populado em `update` subsequentes quando as sessions aparecerem.
3. Se `candidates.length > 0`: seguir o caminho atual (processing → publishing).
4. O `graphState` no `status` deve mudar de `"absent"` para `"published"` em ambos os casos; o header do Navigator deve refletir isso.

Quando o operador pressiona `u` em um projeto sem grafo, o erro `409` atual deve continuar (Update não pode ser aplicado a um grafo inexistente). Esse é o comportamento desejado: o `u` é uma continuação, não uma inicialização.

## Proposta de correção

Executar `create` vazio pelo caminho comum de staging e publicação.
O retorno antecipado fica restrito a `update` e `recreate` sem fontes:

```ts
if (!candidates.length && op.action !== "create") {
  op = {
    ...op,
    state: "success",
    phase: "complete",
    result: op.action === "update" ? "no-op" : "no-sources",
    finishedAt: new Date().toISOString(),
  }
  yield* save()
  return op
}
```

Antes de entrar em `processing`, o create vazio chama
`ProjectStorage.initializeGeneration`. Esse método cria o diretório do
Graphify ou inicializa o SQLite por uma consulta no adapter, fechando o lease.
Zero fontes implica zero lotes e zero chamadas de análise.

A finalização existente valida CAS, executa `seal` (fsync da geração e
diretórios), persiste `phase: "publishing"`, troca o manifesto e audita o
resultado. A fase durável permite recuperar uma publicação já concluída
mesmo que haja falha antes de gravar o sucesso da operação.

A TUI em `memory/workspace.tsx` já reage ao status publicado. O teste de
regressão verifica que `c` remove a instrução `Use Create to start one.`
e exibe o estado publicado vazio.

## Resolução

Plano executado: [criação de grafo sem sessões](../plans/closed/POSITRONIC_MEMORY_EMPTY_CREATE_FIX_PLAN.md).
ADR 0021, contrato da capability e plano do Navigator foram atualizados.
A proteção de `recreate` vazio mantém o grafo existente; `update` sem fontes
continua `no-op` e sem grafo continua conflito.

Validação em 2026-10-13, a partir dos diretórios dos packages:

| Verificação | Resultado |
| --- | --- |
| `opencode`: `bun test test/memory-graph-operations.test.ts --timeout 30000` | 34 passaram; ambos os backends, criação vazia, restart/replay, update com fontes posteriores e falhas antes/depois da publicação |
| `opencode`: `bun test test/server/httpapi-positronic-memory.test.ts --timeout 30000` | 14 passaram com Graphify |
| Mesma suíte HTTP com `POSITRONIC_MEMORY_TEST_BACKEND=sqlite` | 14 passaram com SQLite; execução fora do sandbox após bloqueio de `listen` |
| `opencode`: `bun test test/cli/positronic-memory-cli.test.ts --timeout 60000` | 2 passaram; CLI real com Graphify e SQLite |
| `tui`: `bun test test/feature-plugins/positronic/memory-workspace.test.tsx --timeout 30000` | 11 passaram; transição absent → published vazio |
| `bun typecheck` em `packages/opencode` e `packages/tui` | passaram |
| `git diff --check` nos dois repositórios | passou |

Total: 75 testes aprovados. Validação com fixtures temporárias; o deploy
Docker e o projeto operacional citado na reprodução não foram alterados.

## Cobertura por testes

- O `no-op` em `update` com sources vazios já é coberto pelos testes de regressão do submódulo.
- O caminho `create` vazio é coberto nos dois backends: `result: "published"`, `state: "success"`, manifesto válido e consulta sem nós; há verificações de replay/restart e update com fontes posteriores.
- Falhas antes/depois da publicação são cobertas nos dois backends, com retomada explícita antes do commit e recuperação após o commit.
- HTTP e CLI verificam status publicado e consulta vazia sem sessões no projeto.
- A TUI verifica que após `c` em projeto com 0 sources, o header muda de `graph absent` para `graph published` e a copy `Use Create to start one.` desaparece.

## Anexos

- Tabela `session` no `opencode-local.db` antes do `c`:
  ```sql
  SELECT COUNT(*) FROM session WHERE project_id = '6dcf38ae9379aca8944b7ec7bc461eb1cec9fabe';
  -- 0
  ```
- Tabela `project` (confirma que a cápsula está registrada):
  ```sql
  SELECT id, worktree FROM project WHERE worktree LIKE '%percival-deep-research%';
  -- 6dcf38ae9379aca8944b7ec7bc461eb1cec9fabe|/home/bill/Projects/percival-deep-research
  ```
- Arquivo da cápsula:
  ```bash
  $ cat /home/bill/Projects/percival-deep-research/.positronic/project.json
  { ... "worktree": "/home/bill/Projects/percival-deep-research", "kind": "generic" }
  ```
