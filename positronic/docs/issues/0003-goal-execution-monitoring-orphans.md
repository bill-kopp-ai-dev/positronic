# Issue 0003 — Goal é criada mas nunca é executada, monitorada ou finalizada pelo agente

| Campo | Valor |
| --- | --- |
| Status | **Aberto** — raiz reproduzida; plano de remediação em revisão |
| Severidade | Alta — quebra a promessa central do recurso `experimental.positronic.goal.*` |
| Componente | `packages/positronic-goal/src/{store,service,schema}.ts`; `packages/opencode/src/session/{prompt,processor,system,summary}.ts`; `packages/opencode/src/tool/registry.ts`; `packages/opencode/src/cli/cmd/positronic-goal.ts`; `packages/opencode/src/server/routes/instance/httpapi/{groups,handlers}/positronic.ts`; `packages/opencode/src/command/template/positronic/goal.txt` |
| Aberto em | 2026-09-24 |
| Reproduzido em | `bun packages/opencode/src/index.ts` (TUI/dev), qualquer sessão com `/goal <objetivo>` ativo |

## TL;DR

O shard do `Goal` foi ativado pelos commits `1d5e91deb` + `75683cea4` + `e36dffaa5`, e o `/goal-workshop` mostra o goal persistido corretamente. Mas a partir daí **nada acontece**:

1. **`Goal.Service.recordUsage` é órfão** — declarada em [`packages/positronic-goal/src/service.ts:111`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L111) e implementada em [`store.ts:195-228`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L195-L228), mas **nenhum chamador de produção** (só testes). O bloco `<budget turns="0/25" tokens="0/200000" />` no system prompt permanece em `0/0` para sempre; o status `budget_limited` nunca é atingido por tokens/duração/no-progress.
2. **`complete` e `block` são capabilities fantasma** — assinadas com `@capability experimental.positronic.goal.complete|block` no service, mas **sem endpoint HTTP, sem tool no registry, sem sub-comando CLI**. Não há como o agente invocar a transição `active → complete` ou `active → blocked`. As únicas transições que o agente pode dirigir hoje (via shell + CLI) são `pause`, `resume` e `clear` — `complete` é a única transição terminal e o agente não consegue disparar ela.
3. **System prompt não ensina o agente a usar `opencode goal ...`** — [`packages/opencode/src/session/prompt/default.txt`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/prompt/default.txt) é o template padrão carregado em cada turno e **não menciona positronic nem capabilities** (verificado por grep). O agente só aprende sobre o CLI via o slash template `goal.txt` (carregado uma vez no turno do `/goal`) e via `<env>` block. Não há instrução persistente de como invocar `opencode goal complete` ou `opencode goal block`.
4. **`<env>` block não revela que o CLI `opencode` está disponível** — apenas `Active session ID` e `Active project`. O agente não tem como descobrir de forma persistente que existe `opencode goal {status,create,edit,pause,resume,clear}` — descobre porque o slash template **acidentalmente** cita os comandos.
5. **`<positronic_active_goal>` no system prompt é um monólogo** — [`schema.ts:93-109`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/schema.ts#L93-L109) diz ao agente "Complete only through experimental.positronic.goal.complete with non-empty evidence" e "Block only through experimental.positronic.goal.block with a concrete external blocker", mas **nenhuma das duas capabilities é invocável na prática**. O agente recebe uma instrução impossível de seguir.

Consequência direta: hoje o `Goal` é um **durable state object** que o operador cria, vê no `/goal-workshop`, e pode mutar manualmente via keybinds (p/r/c). Mas a **promessa de "durable goal que o agente persegue ativamente até completar, bloquear ou estourar budget"** está quebrada.

## Sintoma (observado)

Operador invocou `/goal revise as últimas melhorias realizadas no projeto, em especial as melhorias relacionadas com a implementação do docker.` em uma sessão nova (`ses_f27d4ff77ffeHmtetrVG4zSa1D`):

- ✓ `/goal` cria o goal corretamente (commit `e36dffaa5`): `goal create percyval-weather-mcp --session <sid> --objective ...` retorna `created active goal for <sid>`.
- ✓ `/goal-workshop` mostra `CURRENT GOAL (1)` com `STATUS active`, `BUDGET turns 0/25 · tokens 0/200000`, `OBJECTIVE revise as últimas melhorias...`.
- ✗ Após 8 turns de execução do agente (cada `assistantMessage.finish`), `<budget>` permanece em `0/25 · 0/200000` no system prompt do próximo turn.
- ✗ Tentativa do agente de "completar a goal" (explícita ou implicitamente) não tem mecanismo: `experimental.positronic.goal.complete` não tem endpoint, `opencode goal complete` não existe como sub-comando.
- ✗ `goal.status` permanece em `active` para sempre (até `pause`/`clear` manual ou morte do processo).

Análise do código confirma a lacuna. Tabela de cobertura das 9 capabilities:

| Capability | `Goal.Service` | HTTP endpoint | Tool registry | CLI sub-comando | Chamada de produção |
| --- | --- | --- | --- | --- | --- |
| `experimental.positronic.goal.create` | ✓ ([`service.ts:26`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L26)) | ✓ (`POST /goal/:sid/create`, commit `e36dffaa5`) | ✗ | ✓ (`opencode goal create`) | slash template + operador |
| `experimental.positronic.goal.read` | ✓ ([`service.ts:37`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L37)) | ✓ (`GET /goal/:sid`) | ✗ | ✓ (`opencode goal status`) | workshop + agente via shell |
| `experimental.positronic.goal.edit` | ✓ ([`service.ts:48`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L48)) | ✓ (`POST /goal/:sid/edit`) | ✗ | ✓ (`opencode goal edit`) | slash template + operador |
| `experimental.positronic.goal.pause` | ✓ ([`service.ts:59`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L59)) | ✓ (`POST /goal/:sid/pause`) | ✗ | ✓ (`opencode goal pause`) | workshop (keymap `p`) + agente via shell |
| `experimental.positronic.goal.resume` | ✓ ([`service.ts:70`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L70)) | ✓ (`POST /goal/:sid/resume`) | ✗ | ✓ (`opencode goal resume`) | workshop (keymap `r`) + agente via shell |
| `experimental.positronic.goal.clear` | ✓ ([`service.ts:81`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L81)) | ✓ (`DELETE /goal/:sid`) | ✗ | ✓ (`opencode goal clear`) | workshop (keymap `c` + frase) + agente via shell |
| `experimental.positronic.goal.complete` | ✓ ([`service.ts:92`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L92)) | **✗** | **✗** | **✗** | **nenhum** |
| `experimental.positronic.goal.block` | ✓ ([`service.ts:103`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L103)) | **✗** | **✗** | **✗** | **nenhum** |
| `recordUsage` (interno, sem capability) | ✓ ([`service.ts:111`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L111)) | n/a | n/a | n/a | **nenhum** (só testes) |

## Causas raízes

### R1 — `recordUsage` é código morto

A infraestrutura para tracking de budget existe ([`store.ts:195-228`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L195-L228)): ela soma `turns`, `tokens`, `outputTokens`, computa `noProgressTurns` quando `outputTokens < minProgressTokens`, e transita automaticamente para `budget_limited` quando qualquer um dos 4 limites é excedido (`maxTurns`, `maxTokens`, `maxDurationSeconds`, `maxNoProgressTurns`).

A função está **diretamente acessível** (`Goal.Service.recordUsage(sessionID, usage)`) e tem **assinatura correta** (`usage: GoalUsage = { turns, tokens, outputTokens }`). O único chamador no repositório inteiro é [`packages/positronic-goal/test/store.test.ts:140-149`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/test/store.test.ts#L140-L149), nos testes de unidade.

`grep -rn 'recordUsage' /home/bill/Projects/alternative-positronic/source/opencode/packages/ --include='*.ts'` retorna 6 matches: 3 na implementação (`service.ts`, `store.ts`), 1 nos testes, e 2 declarações em comentários. Nenhuma chamada em `processor.ts`, `prompt.ts`, `summary.ts`, ou em qualquer tool/handler.

**Ponto de injeção natural** que está sendo perdido: [`packages/opencode/src/session/processor.ts:485-490`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/processor.ts#L485-L490), dentro do `case "step-finish"`. Nesse exato local:

```ts
const usage = Session.getUsage({
  model: ctx.model,
  usage: value.usage ?? new Usage({}),
  metadata: value.providerMetadata,
})
ctx.assistantMessage.finish = value.reason
ctx.assistantMessage.cost += usage.cost
ctx.assistantMessage.tokens = usage.tokens
```

`usage.tokens.output` (já normalizado, com `output = max(0, outputTokens - reasoningTokens)`, [`session.ts:371`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/session.ts#L371)) é exatamente o `outputTokens` que `recordUsage` espera. O ponto de chamada está ao lado do `summary.summarize({...})` que já é disparado por fork — `recordUsage` poderia ser disparado na mesma linha, ou como um fork separado, ou via hook antes do `summarize`.

### R2 — `complete` e `block` não são invocáveis

O `GoalStore.complete` ([`store.ts:166-174`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L166-L174)) valida `GoalEvidence` (`Schema.decodeUnknownOption(GoalEvidence)`) e transita `active → complete`, gravando `evidence` e limpando `reason`. O `GoalStore.block` ([`store.ts:176-193`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L176-L193)) valida reason não-vazia e transita `active → blocked`.

Ambos estão **declarados como capabilities do agente** (`@invoker agent` nos JSDoc de [`service.ts:94`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L94) e `:104`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts#L104)) e o `<positronic_active_goal>` no system prompt **instrui o agente a usá-los** ([`schema.ts:105-106`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/schema.ts#L105-L106)):

> Complete only through experimental.positronic.goal.complete with non-empty evidence for every criterion.
> Block only through experimental.positronic.goal.block with a concrete external blocker.

Mas nenhum dos três caminhos de invocação está conectado:

1. **HTTP endpoint ausente** — [`groups/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) define `goalRead`, `goalCreate`, `goalEdit`, `goalPause`, `goalResume`, `clearGoal`, mas **não há `goalComplete` nem `goalBlock`**. Sem endpoint, o agente não consegue chamar via HTTP.
2. **Tool registry ausente** — [`packages/opencode/src/tool/registry.ts:208-226`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/tool/registry.ts#L208-L226) lista tools built-in: `invalid, shell, read, glob, grep, edit, write, task, fetch, todo, search, skill, patch, [question], [execute], [lsp], [plan]`. Não há `goal_complete` ou `goal_block`. Tools customizadas vêm de plugins ou `<config>/tool/*.{js,ts}` (escaneado por `Glob.scanSync` em [`registry.ts:184-197`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/tool/registry.ts#L184-L197)), mas nenhum está configurado por padrão.
3. **CLI ausente** — [`packages/opencode/src/cli/cmd/positronic-goal.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts) expõe `create`, `status`, `edit`, `pause`, `resume`, `clear` (e `edit`, `list`); `complete` e `block` não existem.

### R3 — Agente não é ensinado a usar `opencode goal ...` no system prompt default

[`packages/opencode/src/session/prompt/default.txt`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/prompt/default.txt) é o template carregado em cada turno como system prompt. **Nenhuma menção a positronic** (`grep -n 'positronic\|opencode goal\|experimental\.positronic' default.txt` → 0 matches). Consequência: o agente recebe o bloco `<positronic_active_goal>` no turno em que o goal está ativo, com instruções sobre `experimental.positronic.goal.complete` e `.block`, mas **não tem como descobrir** que existe um CLI `opencode goal ...` que poderia invocar.

O único canal de descoberta é o **slash template** [`goal.txt`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/command/template/positronic/goal.txt), que instrui `bash` com `opencode goal {status,create,edit}`. Esse template:
- só é carregado quando o operador invoca `/goal` (uma única vez);
- **não é carregado em turns subsequentes** mesmo se a goal estiver ativa;
- **omite `pause`/`resume`/`clear`/`complete`/`block`** dos comandos sugeridos.

Ou seja: o agente tem ciência do CLI no turno do `/goal` (e pode criar), mas **perde essa memória** a partir do próximo turno. Tem o bloco `<positronic_active_goal>` que menciona `.complete` e `.block`, mas não tem a receita de como invocá-los.

### R4 — `<env>` block é incompleto

[`packages/opencode/src/session/system.ts:90-98`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/system.ts#L90-L98) emite no `<env>`:

```
Active session ID: <sid>
Active project: <name> (<key>) | (none open) | (N open; disambiguate...)
```

Mas **não emite**:
- O caminho do CLI `$POSITRONIC_CLI` (definido em [`positronic/scripts/positronic-dev.sh`](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-dev.sh), exportado pelo launcher, mas invisível ao agente).
- A lista das capabilities `experimental.positronic.goal.*` que estão disponíveis.
- Um link para o manifesto de capabilities da sessão (ex.: `positronic capabilities list --filter goal.*` ou equivalente).

Sem essas informações, o agente tem que **adivinhar** que o CLI existe e onde está.

### R5 — Não há tool dedicada para `complete` com template de evidence

Mesmo que `complete` tenha endpoint HTTP, o agente precisa **construir um payload `GoalEvidence` válido** (`{ summary, criteria: [{criterion, evidence}], checks, changedFiles, limitations? }`). Sem template/UI/schema-guide, o agente vai errar a forma:

- O `<positronic_active_goal>` menciona "non-empty evidence for every criterion" mas não diz ao agente **o que é uma criterion**.
- O `Goal.Schema.GoalEvidence` exige `criteria.length >= 1` com `criterion` e `evidence` não-vazios. Sem instrução explícita, o agente pode mandar `criteria: []` e tomar `evidence-required`.

A TUI `/goal-workshop` poderia oferecer um modo `complete` (análogo ao `confirm-pause`/`confirm-clear`) onde o operador insere summary + critérios interativamente, mas **essa UX não existe**.

### R6 — Sem hooks de auditoria / notification quando goal transita

`GoalStore.transition` é puramente file-locked + atomic-write. Não há:

- `EventBus.publish(Goal.Event.Transitioned, { from, to, evidence?, reason? })` que outros componentes (TUI, journal, schedule) possam consumir.
- Logs estruturados para auditoria (vai para stderr apenas via `[system.goal] skipping goal context` em `system.ts:177`, que é o caminho de falha, não o caminho de sucesso).
- Feedback ao operador quando o agente sozinho transita a goal (ex.: banner TUI, summary line, prompt para `/goal-workshop`).

Isso significa que mesmo que R1-R5 sejam resolvidos, **o operador não fica sabendo** que a goal mudou de status a menos que ele mesmo abra `/goal-workshop` ou leia logs.

## Investigação empírica

### Verificação 1 — `recordUsage` não tem chamadores de produção

```bash
$ grep -rn 'recordUsage' /home/bill/Projects/alternative-positronic/source/opencode/packages/ \
    --include='*.ts' \
    | grep -v test
/.../packages/positronic-goal/src/service.ts:111:  readonly recordUsage: ...
/.../packages/positronic-goal/src/service.ts:145:    recordUsage: store.recordUsage.bind(store),
/.../packages/positronic-goal/src/store.ts:195:  recordUsage(sessionID: string, usage: GoalUsage): Effect.Effect<Goal, GoalError> {
```

Confirma R1: 3 ocorrências, todas de declaração/ligação. Zero invocações.

### Verificação 2 — `complete` e `block` são capacidades documentadas, não operacionais

```bash
$ grep -n 'goalComplete\|goalBlock\|goal\.complete\|goal\.block' /.../packages/opencode/src \
    -r --include='*.ts'
# (vazio)

$ grep -n 'experimental\.positronic\.goal\.complete\|experimental\.positronic\.goal\.block' /.../packages/opencode/src -r
/.../packages/opencode/src/session/prompt/default.txt:    # (zero)
/.../packages/positronic-goal/src/service.ts:92:    @capability experimental.positronic.goal.complete
/.../packages/positronic-goal/src/service.ts:103:    @capability experimental.positronic.goal.block
/.../packages/positronic-goal/src/schema.ts:105:    "  Complete only through experimental.positronic.goal.complete ..."
/.../packages/positronic-goal/src/schema.ts:106:    "  Block only through experimental.positronic.goal.block ..."
```

Confirma R2: as duas capabilities são mencionadas **só** em comentários JSDoc e no prompt template `<positronic_active_goal>`. Nenhum código de produção as implementa, expõe ou invoca.

### Verificação 3 — System prompt default não ensina o agente

```bash
$ grep -n 'positronic\|opencode goal\|experimental\.positronic' \
    /.../packages/opencode/src/session/prompt/default.txt
# (vazio)
```

Confirma R3: o system prompt default não dá pistas sobre o CLI positronic ou as capabilities.

### Verificação 4 — `<env>` block é mínimo

Lendo [`packages/opencode/src/session/system.ts:90-98`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/system.ts#L90-L98), o bloco `<env>` emite:

```
Working directory: ...
Workspace root folder: ...
Is directory a git repo: ...
Platform: ...
Today's date: ...
Active session ID: <sid>
Active project: <name> (<key>) | (none open) | (N open; ...)
```

Não há linha sobre `$POSITRONIC_CLI` (definido em [`positronic/scripts/positronic-dev.sh`](file:///home/bill/Projects/alternative-positronic/positronic/scripts/positronic-dev.sh)) nem sobre capabilities disponíveis.

Confirma R4: o agente não tem um "índice" persistente do CLI positronic.

### Verificação 5 — `summary.ts` não toca Goal

```bash
$ grep -n 'Goal\|goal' /.../packages/opencode/src/session/summary.ts
# (zero)
```

`SessionSummary.summarize` ([`summary.ts:102-127`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/summary.ts#L102-L127)) só cuida de diff/snapshot da mensagem. Não há acoplamento com `Goal.Service.recordUsage` ou similar.

### Verificação 6 — TUI workshop não tem fluxo de `complete`

```bash
$ grep -n 'complete\|block\|goalComplete\|goalBlock' \
    /.../packages/tui/src/feature-plugins/positronic/goals/*.tsx \
    /.../packages/tui/src/feature-plugins/positronic/goals/*.ts
# (zero)
```

[`actions.ts:15`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/actions.ts#L15) define `type GoalOp = "pause" | "resume" | "clear"` — `complete` e `block` nem estão na enumeração. A TUI só permite ações manuais do operador; nunca delega ao agente nem conduz o agente a transições terminais.

## Teorias descartadas

> Esta lista registra hipóteses que foram consideradas para explicar o sintoma mas que não são necessárias.

1. **O `<env>` block deveria injetar `Active goal: <objective>` em vez de `<positronic_active_goal>` no system prompt.** Considerado mas incorreto: o `<positronic_active_goal>` ([`schema.ts:93-109`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/schema.ts#L93-L109)) já carrega o objetivo + budget + instruções de complete/block. O problema é que essas instruções referenciam capabilities não-existentes, não que o objetivo não aparece.
2. **`recordUsage` deveria ser chamado por um scheduler externo (não pelo processor).** Considerado mas adiciona complexidade sem ganho: o `processor.ts:485` (dentro de `case "step-finish"`) é o único ponto natural porque tem `usage.tokens.output` já normalizado. Qualquer outro ponto exigiria recomputar usage.
3. **`complete` deveria ser disparado automaticamente quando o agente responde sem tool calls.** Considerado mas é uma heurística fraca: nem todo "fim natural" do agente é um `complete` válido (pode ser interrupção do operador, pedido de clarificação, etc.). Manter `complete` como capability agent-driven com evidence explícita é o design correto.
4. **O `<positronic_active_goal>` deveria ser removido até que `complete`/`block` estejam wired.** Considerado mas esconde o sintoma: hoje o operador já vê o goal persistido e tem a UX de workshop funcionando. O issue não é a UI, é a incompletude do backend.
5. **A solução é mover tudo para HTTP e ignorar o CLI local.** Considerado mas inconsistente com o padrão adotado por `projects create` (Issue 0002) que prefere adapter local via CLI para evitar dependência de servidor HTTP. O caminho natural é adicionar `opencode goal complete` e `opencode goal block` como adapters locais e usar HTTP como caminho para clientes remotos.

## Alternativas consideradas

### Solução A — Wiring mínimo: `recordUsage` + `goalComplete` + `goalBlock` + CLI (mínima viável)

Conecta os três caminhos órfãos com o mínimo de código novo:

1. Em [`processor.ts:485`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/processor.ts#L485), dentro de `case "step-finish"`, após o `summary.summarize(...)`, fork `goal.recordUsage(sessionID, { turns: 1, tokens: usage.tokens.total ?? 0, outputTokens: usage.tokens.output })` (uso de `output` para o `noProgressTurns`).
2. Em [`groups/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts), adicionar `goalComplete` e `goalBlock` (paths `POST /goal/:sessionID/complete` e `POST /goal/:sessionID/block`), com schemas `PositronicGoalCompleteRequest` (`evidence: GoalEvidence`) e `PositronicGoalBlockRequest` (`reason: string`). Error list: `BadRequest | NotFound | Conflict | InternalServerError`.
3. Em [`handlers/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts), adicionar handlers `completeGoal` e `blockGoal` que delegam para `goal.complete(sessionID, evidence)` e `goal.block(sessionID, reason)` com `asGoalMutationError`.
4. Em [`positronic-goal.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts), adicionar `PositronicGoalCompleteCommand` (`opencode goal complete --session <sid> --evidence-file <path>`) e `PositronicGoalBlockCommand` (`opencode goal block --session <sid> --reason <reason>`). Lê evidence de arquivo (0600) para evitar quoting de payloads grandes.

Resolve R1, R2. Não resolve R3 (system prompt ainda não ensina), R5 (TUI sem fluxo de complete).

**Prós**: mínimo, baixa chance de regressão, mantém o padrão established pelo commit `e36dffaa5` (que adicionou `goalCreate`/`goalEdit` da mesma forma). Cobre os 3 capabilities documentados com capability, HTTP endpoint, CLI sub-comando e wiring de produção.

**Contras**: depende de o agente descobrir o CLI (R3) ouvia shell — funciona porque o agente já invoca `bash` por outros motivos, mas não é determinístico. TUI continua sem fluxo de complete.

### Solução B — Tools dedicados `goal_complete` e `goal_block` no registry

Adiciona tools nativos ao opencode (análogas a `skill`, `todo`, `task`):

1. Novo arquivo `packages/opencode/src/tool/goal_complete.ts` e `goal_block.ts` seguindo o padrão de [`skill.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/tool/skill.ts).
2. Registrar no `registry.ts` (linhas 208-226) como `complete: Tool.init(goalCompleteTool)` e `block: Tool.init(goalBlockTool)`.
3. Tool `goal_complete` recebe `evidence` via `Schema.Struct({ summary, criteria, checks, changedFiles, limitations })`, valida contra `Goal.Schema.GoalEvidence` antes de chamar o handler, e propaga o resultado.
4. Tool `goal_block` recebe `reason: string`, valida não-vazio, propaga.

Resolve R1, R2, R3 (parcialmente: tools são descritas no system prompt via `tools.mdx` docs, e o tool description aparece no system prompt do agente automaticamente).

**Prós**: tools nativas aparecem no system prompt do agente como `complete` e `block` (sem exigir shell). Permissões granulares (`Permission.complete`, `Permission.block`). Pode ser `ask`-only por default (precisa de aprovação).

**Contras**: dois arquivos novos, testes novos, e dois novos "nomes" no namespace de tools. Aumenta superfície de ataque (tool permissivo). Não resolve R5 (TUI) sozinho.

### Solução C — System prompt persistente sobre positronic capabilities

Adiciona um bloco persistente no `<env>` (ou adjacente) que ensina o agente sobre o CLI positronic e as capabilities disponíveis:

```diff
--- a/packages/opencode/src/session/system.ts
+++ b/packages/opencode/src/session/system.ts
@@
+    const positronicCli = yield* Goal.Service.pipe(
+      Effect.flatMap((svc) => svc.pathFor(ctx.directory)).pipe(Effect.orElseSucceed(() => undefined)),
+    )
@@
+        positronicCli
+          ? `  Positronic CLI: ${positronicCli}`
+          : `  Positronic CLI: <unavailable in this environment>`,
+        `  Positronic capabilities (goal): create, read, edit, pause, resume, clear (via CLI), complete, block (via CLI)`,
+        `  Positronic capabilities (project): open, close, list, info, create (CLI), update-instructions (CLI), update-policy (CLI), git-init (CLI)`,
+        `  Use the CLI via the \`bash\` tool with single-quoted arguments; the CLI delegates to the same HTTP endpoints exposed by \`opencode serve\`.`,
```

Resolve R3 completamente. Combinada com A ou B, elimina a dependência de descoberta via slash template.

**Prós**: baixo código, alto efeito. Sem mudanças no runtime — apenas emite texto no system prompt. Compatível com todas as soluções anteriores.

**Contras**: adiciona ruído visual ao `<env>` (especialmente a lista de capabilities). Pode exigir paginação ou colapso (`positronic capabilities --filter goal` pode ser melhor que dump total). Não substitui A ou B.

### Solução D — Hook `EventBus.publish(Goal.Event.Transitioned, ...)`

Conecta o `GoalStore.transition` a um canal de eventos que a TUI workshop e o journal podem consumir:

1. Em [`store.ts:234-252`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L234-L252), após `writeUnsafe`, fork `events.publish("Goal.Transitioned", { sessionID, from: current.status, to: next.status, evidence?, reason? })`.
2. Em [`packages/tui/src/feature-plugins/positronic/goals/layout.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/layout.tsx), adicionar `events.subscribe("Goal.Transitioned", () => refetch())` para que a UI atualize automaticamente quando o agente transita a goal.
3. Adicionar uma linha opcional em [`session/prompt.ts:1270`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/prompt.ts#L1270) (onde o `<positronic_active_goal>` é injetado) que mostra o status anterior quando ocorre uma transição mid-session, permitindo ao agente "lembrar" que algo mudou.

Resolve R6 (notificação) e parcialmente R3 (o agente vê feedback quando transita).

**Prós**: melhora a UX de forma transversal. Torna visível ao operador quando o agente sozinho age. Alavanca a infraestrutura de `EventV2Bridge` já existente em [`summary.ts:79`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/summary.ts#L79).

**Contras**: requer hook de events no `GoalStore` (mudança na boundary do registry). Pode introduzir race se o TUI workshop faz `refetch` concorrente com a edição. Aumenta a complexidade do estado reativo.

### Solução E — TUI workshop com modo `complete` interativo

Adiciona fluxo de confirmação para o operador guiar o agente a completar a goal:

1. Em [`actions.ts:15`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/actions.ts#L15), estender `GoalOp` para incluir `"complete"` e `"block"`.
2. Em [`actions.ts:44-70`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/actions.ts#L44-L70), adicionar linhas em `ACTION_TABLE` para `complete`/`block` (só habilitado em `active`).
3. Em [`layout.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/layout.tsx), adicionar modos `confirm-complete` (textarea para summary, editor de critérios) e `confirm-block` (input + textarea para reason).
4. Em [`bindings.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/bindings.ts), adicionar keymap `m` (mark complete) e `b` (block) ao BROWSE mode.
5. Em [`detail.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/detail.tsx), adicionar tab `evidence` que mostra os critérios preenchidos quando `status === "complete"`.

Resolve R5 (UX TUI para complete/block).

**Prós**: dá ao operador uma forma visual de completar a goal (não só pelo CLI). Pode até ser usado pelo agente se a TUI for remotamente controlada.

**Contras**: implementação significativa. Pode ser protelada para depois que A/B estão prontos.

## Recomendação

Adotar **A + C + D** em uma fase curta (2-3 commits), e **E como follow-up** numa segunda fase:

1. **A imediato:** adicionar `recordUsage` wiring, `goalComplete`/`goalBlock` HTTP endpoints, e CLI `opencode goal complete|block`. Sem isso, o agente não consegue perseguir a goal até o fim.
2. **C em paralelo:** emitir `$POSITRONIC_CLI` e a lista de capabilities no `<env>` block. Isso destrava o agente sem depender do slash template.
3. **D na mesma fase:** adicionar `Goal.Transitioned` event + subscribe no TUI workshop. Torna a transição visível ao operador.
4. **E como follow-up (issue separada):** TUI workshop com modo `complete` interativo. Pode esperar até que A-C-D estejam estáveis.

B (tools dedicadas) é **exploratória e opcional** — pode ser adicionada depois se A + shell não forem suficientes. As tools nativas têm o benefício de aparecer no system prompt automaticamente, mas adicionam nova superfície. Vale prototipar primeiro A e medir se o agente realmente consegue invocar `bash` consistentemente para chegar a `complete`.

## Estado atual do código

A infraestrutura está pronta:

- `GoalStore.recordUsage` ([`store.ts:195-228`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L195-L228)) — implementada, testada em `test/store.test.ts:140-149`, mas sem chamador.
- `GoalStore.complete` ([`store.ts:166-174`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L166-L174)) — implementada, testada, **sem endpoint HTTP**.
- `GoalStore.block` ([`store.ts:176-193`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L176-L193)) — implementada, testada, **sem endpoint HTTP**.
- `<positronic_active_goal>` ([`schema.ts:93-109`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/schema.ts#L93-L109)) — emite no system prompt, mas referencia capabilities inexistentes.
- `<env>` block ([`system.ts:90-98`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/system.ts#L90-L98)) — não menciona positronic CLI nem capabilities.

O que falta:

- Wiring de `recordUsage` no `processor.ts:485`.
- Endpoints `goalComplete`/`goalBlock` em `groups/positronic.ts` e handlers em `handlers/positronic.ts`.
- Sub-comandos CLI `opencode goal complete`/`opencode goal block` em `positronic-goal.ts`.
- Linhas `Positronic CLI:` e `Positronic capabilities (goal):` no `<env>` block.
- `Goal.Transitioned` event em `GoalStore.transition`.
- TUI subscribe a `Goal.Transitioned` no `layout.tsx`.

## Validação proposta para a Fase 1 (A + C + D)

1. **Testes de unidade**:
   - `httpapi-positronic-goal.test.ts`: +2 testes para `goalComplete` (success com evidence válido, failure com evidence vazio retornando 400 `evidence-required`); +2 testes para `goalBlock` (success com reason não-vazio, failure com whitespace retornando 400 `invalid-input`).
   - `positronic-goal-cli.test.ts`: +2 testes para `opencode goal complete --evidence-file <path>` (subprocess real, lê arquivo 0600, persiste evidence); +2 testes para `opencode goal block --reason <reason>` (subprocess real, persiste blocked).
2. **Testes de integração**:
   - `processor.test.ts` ou similar: hook de `recordUsage` em `case "step-finish"` — usar `Layer` com `Goal.Service` mock para capturar invocações e verificar que `usage.tokens.output` é o argumento correto.
3. **Smoke manual**:
   - Criar goal via `/goal objetivo de teste`.
   - Pedir 30 turns (acima do `maxTurns: 25` default) em uma sessão real.
   - Confirmar que `goal.status` transitou para `budget_limited` antes do turno 26.
   - Confirmar que `<budget>` no system prompt do próximo turno reflete `25/25`.
4. **Smoke de complete**:
   - Criar goal via `/goal`.
   - Em outro shell: `opencode goal complete <sid> --evidence-file /tmp/evidence.json` (com payload válido).
   - Confirmar que `/goal-workshop` mostra `STATUS complete` + `BUDGET turns N/M · tokens X/Y` (valores pré-complete).
5. **Smoke de block**:
   - Criar goal via `/goal`.
   - `opencode goal block <sid> --reason "waiting for credentials"`.
   - Confirmar `/goal-workshop` mostra `STATUS blocked`, `BUDGET` preservado, `REASON: waiting for credentials`.

## Próximos passos

1. Abrir PR com a Solução A (commit único `fix(positronic): wire recordUsage + add goalComplete|goalBlock HTTP/CLI`).
2. Adicionar Solução C no mesmo PR (commit `feat(opencode): expose positronic CLI in <env> block`).
3. Adicionar Solução D no mesmo PR (commit `feat(positronic): emit Goal.Transitioned event + TUI subscribe`).
4. Validar suíte completa: `bun typecheck` em todos os 40 packages, `bun test` em `positronic-goal` + `opencode/server` + `opencode/cli` + `tui`.
5. Smoke manual conforme acima.
6. Após merge, abrir issue separada para Solução E (TUI interativa de complete).

## Follow-up provável (não escopado neste issue)

- Análise equivalente para outros namespaces de capabilities positronic (project, schedule, memory, skill, journal) que podem ter o mesmo problema de "declare-and-forget". Provavelmente uma rodada de auditoria vale a pena.
- **Persistência de métricas cross-session**: hoje `recordUsage` só atualiza o shard da goal. Um observador externo (positronic-journal? positronic-memory?) poderia agregar turns/tokens/no-progress por projeto para gerar relatórios de "qual projeto consome mais tokens". Vale planejar uma capability `experimental.positronic.usage.read` ou similar.
- **Auto-archival de goals `complete`**: hoje a goal fica em `complete` indefinidamente até `clear` manual. Um policy de auto-archival (mover para `$POSITRONIC_HOME/goals/archive/`) com TTL configurável seria desejável.

## Referências

- Goal service:
  - [`packages/positronic-goal/src/service.ts:1-200`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/service.ts) — interface completa + JSDoc capabilities
  - [`packages/positronic-goal/src/store.ts:1-336`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts) — store com transição, recordUsage, complete, block
  - [`packages/positronic-goal/src/schema.ts:1-111`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/schema.ts) — schemas + `activeGoalContext`
  - [`packages/positronic-goal/test/store.test.ts:140-149`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/test/store.test.ts#L140-L149) — único chamador de `recordUsage` (teste)
- HTTP surface:
  - [`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) — endpoints definidos (faltam `goalComplete`/`goalBlock`)
  - [`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts) — handlers existentes
- CLI:
  - [`packages/opencode/src/cli/cmd/positronic-goal.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts) — sub-comandos existentes (faltam `complete`/`block`)
- Tool registry:
  - [`packages/opencode/src/tool/registry.ts:208-226`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/tool/registry.ts#L208-L226) — built-in tools (faltam `goal_complete`/`goal_block`)
  - [`packages/opencode/src/tool/skill.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/tool/skill.ts) — exemplo de tool especializada
- System prompt:
  - [`packages/opencode/src/session/system.ts:90-98`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/system.ts#L90-L98) — `<env>` block
  - [`packages/opencode/src/session/system.ts:160-182`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/system.ts#L160-L182) — `system.goal()` (injeta `<positronic_active_goal>`)
  - [`packages/opencode/src/session/prompt.ts:1257-1273`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/prompt.ts#L1257-L1273) — composição do system prompt
  - [`packages/opencode/src/session/prompt/default.txt`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/prompt/default.txt) — template default (sem menção a positronic)
- Processing loop:
  - [`packages/opencode/src/session/processor.ts:485-490`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/processor.ts#L485-L490) — ponto de injeção natural para `recordUsage`
  - [`packages/opencode/src/session/summary.ts:102-127`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/summary.ts#L102-L127) — summary fork (não toca Goal)
- TUI workshop:
  - [`packages/tui/src/feature-plugins/positronic/goals/actions.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/actions.ts) — action table (faltam `complete`/`block`)
  - [`packages/tui/src/feature-plugins/positronic/goals/layout.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/layout.tsx) — entry point
  - [`packages/tui/src/feature-plugins/positronic/goals/bindings.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/bindings.ts) — keymap
  - [`packages/tui/src/feature-plugins/positronic/goals/confirm.tsx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src/feature-plugins/positronic/goals/confirm.tsx) — dialog genérico
- Slash command template:
  - [`packages/opencode/src/command/template/positronic/goal.txt`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/command/template/positronic/goal.txt) — template imperativo reescrito em `e36dffaa5`
- Documentação:
  - [`positronic/docs/decisions/0009-goals.md`](file:///home/bill/Projects/alternative-positronic/positronic/docs/decisions/0009-goals.md) — ADR 0009 com Amendments 1 e 2
  - [`positronic/docs/plans/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`](file:///home/bill/Projects/alternative-positronic/positronic/docs/plans/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) — plano de refatoração
- Issue anterior relacionada:
  - [Issue 0002 — `/project-create` falhava sem runtime HTTP](file:///home/bill/Projects/alternative-positronic/positronic/docs/issues/0002-project-create-server-unreachable.md) — formato de issue seguido nesta entrada; mesma classe de problema (Fase A do projeto, Fase B órfã)
- ADR relacionado:
  - [ADR 0003 — server mode](file:///home/bill/Projects/alternative-positronic/positronic/docs/decisions/0003-server-mode.md) — `opencode serve` estendido, padrão de adapter local (Issue 0002)
- Skeleton do template de issue:
  - [Issue 0001 — Editor suspend alt-screen](file:///home/bill/Projects/alternative-positronic/positronic/docs/issues/0001-editor-suspend-alt-screen.md) — formato estrutural (TL;DR, Sintoma, Causas raízes, Investigação, Teorias descartadas, Alternativas, Recomendação, Validação, Referências)