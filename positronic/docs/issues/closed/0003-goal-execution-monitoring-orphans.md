# Issue 0003 — Goal é criada mas nunca é executada, monitorada ou finalizada pelo agente

| Campo | Valor |
| --- | --- |
| Status | **Resolvido em 2026-09-25** — execução, medição, limites configuráveis, interrupção ao atingir orçamento, transições e atualização do workshop implementadas; auditoria independente e auto-continuação seguem como evolução opt-in |
| Severidade | Alta — quebra a promessa central do recurso `experimental.positronic.goal.*` |
| Componente | `packages/positronic-goal/src/{store,service,schema}.ts`; `packages/opencode/src/session/{prompt,processor,system,summary}.ts`; `packages/opencode/src/tool/registry.ts`; `packages/opencode/src/cli/cmd/positronic-goal.ts`; `packages/opencode/src/server/routes/instance/httpapi/{groups,handlers}/positronic.ts`; `packages/opencode/src/command/template/positronic/goal.txt` |
| Aberto em | 2026-09-24 |
| Reproduzido em | `bun packages/opencode/src/index.ts` (TUI/dev), qualquer sessão com `/goal <objetivo>` ativo |

## Resolução implementada

O diagnóstico e o roadmap abaixo registram o estado **anterior** à correção. A implementação final usa estas decisões:

1. `/goal` persiste a meta e **inicia o trabalho no mesmo turno**. O contexto persistente da meta orienta os turnos seguintes.
2. Cada `step-finish` do processador contabiliza um turno e os tokens no `Goal.Service.recordUsage`. Metas ausentes são ignoradas; demais falhas são registradas em log sem interromper a sessão.
3. `goal_complete` e `goal_block` são tools nativas do agente, vinculadas ao `sessionID` da chamada. A conclusão exige `GoalEvidence` estruturada e persistida. HTTP e CLI oferecem as mesmas transições ao operador; o CLI lê a evidência de um arquivo privado (0600 ou mais restritivo).
4. `<env>` revela o CLI e os comandos disponíveis. `/goal-workshop` consulta o estado enquanto está aberto, exibe transições externas em até dois segundos e apresenta a evidência de conclusão, mantendo os limites consumidos visíveis.
5. A aba **Limits** do `/goal-workshop` mostra o consumo de tokens e turnos, permite editar ambos os tetos com validação e mantém o uso já registrado. Ao alcançar qualquer teto, a execução atual termina depois do passo de modelo em curso; uma meta limitada só pode ser retomada depois de elevar os tetos alcançados.

Escolhemos tools tipadas em vez de marcadores textuais: o modelo de evidência existente requer critérios, verificações e arquivos estruturados, e a tool preserva a validação do schema e o isolamento por sessão. A atualização do workshop usa polling limitado à tela aberta em vez de criar um segundo canal de eventos somente para esta capability. Auditoria independente da evidência e auto-continuação ao ficar ocioso continuam fora do fluxo essencial e exigem opt-in e política próprios; uma meta ativa não dispara trabalho ilimitado em segundo plano.

Validação automatizada: testes de tool, CLI em subprocesso, servidor HTTP real, contabilidade de uso e renderização da TUI; para o painel de limites e parada no teto, os testes focados de store (17), TUI (57) e processador/API (40), além do typecheck dos pacotes `positronic-goal`, `tui` e `opencode`, passaram. O hook de pre-push do submódulo também tentou o typecheck de todos os workspaces, mas falhou por uma alteração local não relacionada em `packages/opencode/src/session/system.ts`; essa alteração não foi incluída no commit desta resolução. O smoke com um provedor LLM externo e a execução manual de 30 turnos não foram automatizados.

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

## Pesquisa em fontes upstream — soluções inspiradoras

Antes de fechar o leque de alternativas internas (A–E), vale mapear o que já foi construído por forks e bibliotecas de referência que tratam o mesmo problema de "goal persistida que precisa ser executada, monitorada e finalizada pelo agente". Os itens abaixo foram inspecionados entre 2026-09-24 e 2026-09-25 a partir do [`packages/web/src/content/docs/ecosystem.mdx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/web/src/content/docs/ecosystem.mdx#L56) e da literatura adjacente. Não há cópia literal; cada padrão é mapeado para uma decisão concreta do Positronic.

### Fonte 1 — [`william-ricchiuti/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin) (ex-`willytop8`, v0.10.0)

Plugin npm (`opencode-goal-plugin@0.10.0`) que implementa um workflow `/goal` session-scoped para OpenCode 1.x. É a única referência externa que ataca **literalmente** o mesmo problema descrito neste issue.

**Padrões transferíveis:**

1. **Marcadores textuais de completion** — citação do README, seção *Completion markers*:
   > The plugin stops when it sees one of these at the end of an assistant response:
   > ```
   > [goal:evidence] ran npm test (83 passing), verified the build output
   >
   > [goal:complete]
   > ```
   > or
   > ```
   > The deploy step needs a production API token I don't have.
   > [goal:blocked]
   > ```
   > ([README.md, william-ricchiuti/OpenCode-goal-plugin](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/README.md#completion-markers))

   **Convergência observada:** o nosso `GoalStore.complete` em [`store.ts:170`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L170) já carrega a mensagem `"[goal:complete] requires [goal:evidence]"` — sintoma de que o padrão textual é **uma alternativa natural** ao wiring de tool/endpoint que estamos tentando fazer. A diferença é que o plugin upstream deixa o parser no hook de mensagem; o Positronic delega ao agente via capability. Os dois caminhos convergem no mesmo invariante: "evidence precede complete".

2. **Auto-continuation gated by budget** — citação do README, seção *How it works*:
   > Each time the session goes idle, the plugin sends a continuation prompt containing the remaining budget and completion audit while the original goal remains in conversation history.
   > ([README.md, william-ricchiuti/OpenCode-goal-plugin](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/README.md#how-it-works))

   O nosso [`processor.ts:485-490`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/processor.ts#L485-L490) (ponto de injeção do `recordUsage`) é o equivalente server-side: a cada turn ele toca o budget, mas **não dispara continuation prompt**. Para fechar o loop, basta um hook `experimental.session.idle` (ou escutar o `step-finish` antes do `summarize`) que injete `<positronic_active_goal>` como continuation. Detalhes em alternativa H abaixo.

3. **Completion audit independente e fail-closed** — citação do README, seção *What it provides*:
   > Evidence-gated completion with an optional independent, fail-closed verifier.
   > ([README.md, william-ricchiuti/OpenCode-goal-plugin](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/README.md))

   E, de `docs/providers.md`:
   > Since the completion-evidence requirement was added, a bare `[goal:complete]` with no evidence line is **rejected** and the plugin re-prompts with an explicit `<evidence_required>` block — this is a real safety net, not just documentation.
   > ([docs/providers.md, william-ricchiuti/OpenCode-goal-plugin](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/docs/providers.md))

   Já temos o gate de evidence (`Schema.decodeUnknownOption(GoalEvidence)` em [`store.ts:169`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L169)). Falta o **verifier independente** — uma segunda sessão que lê o `evidence` proposto e o workspace, e devolve `{ approved: bool, reason?: string }`. Padrão transferível como alternativa G.

4. **Restricted agents (planning-only restriction)** — citação do `index.d.ts`:
   > `restrictedAgents?: string[]` — Agent names treated as planning-only. A goal created while one of these agents is active is recorded but held paused instead of starting, and auto-continue stays suppressed while one is active. Matching is case-insensitive. Pass `[]` to release the restriction entirely.
   > ([index.d.ts, william-ricchiuti/OpenCode-goal-plugin](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/index.d.ts))

   O nosso `<env>` block em [`system.ts:90-98`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/system.ts#L90-L98) não expõe o agente ativo. Se a goal foi criada pelo `Plan agent`, hoje ela fica `active` e o agente entra em auto-continue — comportamento divergente do upstream que segura como `paused`. Vale alinhar (issue separada; não bloqueia este).

5. **Compatibilidade testada contra OpenCode real** — citação de `docs/providers.md`:
   > All rows below were verified against real OpenCode processes with live provider credentials and no mocked plugin hooks on OpenCode 1.17.15 before the in-place command-parts change. They drove the plugin through `/goal status`, `/goal <condition> --max-turns N`, and inspected the persisted state file to confirm state mutations (limit parsing, turn/stop accounting, evidence-gated completion detection) independent of what was rendered in the terminal.
   > ([docs/providers.md, william-ricchiuti/OpenCode-goal-plugin](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/docs/providers.md))

   **Lição para nós:** nosso `tests/` precisa fazer o mesmo — rodar `bun packages/opencode/src/index.ts` real e inspecionar `state.json` no disco após N turns, não apenas asserções unitárias sobre `GoalStore.transition`. Está alinhado com a "Validação proposta" abaixo.

### Fonte 2 — [`derekbar90/opencode-conductor`](https://github.com/derekbar90/opencode-conductor) (v1.32.0, 129 ⭐)

Plugin que implementa um lifecycle **Context → Spec → Plan → Implement** via sub-agente dedicado. Não é goal-driven no sentido que precisamos, mas três decisões de design transferem:

1. **Slash commands com sub-agente dedicado** — citação do README:
   > A dedicated subagent that acts as your Project Architect and Technical Lead.
   > Native Slash Commands: Integrated shortcuts like `/conductor:setup`, `/conductor:newTrack`, and `/conductor:implement`.
   > ([README.md, derekbar90/opencode-conductor](https://github.com/derekbar90/opencode-conductor/blob/main/README.md))

   **Implicação:** o nosso `/goal` poderia delegar a parte de "explorar + propor critérios" para um sub-agente `goal-planner` registrado em `~/.config/opencode/positronic/agents/goal-planner.md`. Reduz a carga cognitiva do agente principal (não precisa inventar `criteria`).

2. **Spec/Plan como artefatos persistidos** — citação:
   > Specification (`spec.md`): Conductor asks 3-5 targeted questions to clarify the "What" and "Why".
   > Implementation Plan (`plan.md`): Once the spec is approved, Conductor generates a step-by-step checklist adhering to your project's workflow rules.
   > ([README.md, derekbar90/opencode-conductor](https://github.com/derekbar90/opencode-conductor/blob/main/README.md))

   **Implicação:** o nosso `GoalSchema` poderia carregar um `plan.md` opcional junto com `objective`. A `GoalEvidence.criteria` já é praticamente isso (cada `criterion` é um item verificável). Vale considerar aceitar `goal create --plan <path>` que importa um plan pré-existente.

3. **Smart revert** — citação:
   > A Git-aware revert system that understands logical units of work (Tracks, Phases, Tasks) instead of just raw commit hashes.
   > ([README.md, derekbar90/opencode-conductor](https://github.com/derekbar90/opencode-conductor/blob/main/README.md))

   **Implicação (fora do escopo deste issue):** quando o agente transita `active → blocked`, o operador pode querer reverter todas as mudanças feitas durante a goal. Vale anotar como follow-up do issue 0003.

### Fonte 3 — [`vtemian/micode`](https://github.com/vtemian/micode) (Brainstorm → Plan → Implement, 414 ⭐)

Plugin de workflow estruturado com **session continuity via ledgers**. Decisões transferíveis:

1. **Auto-compaction no system prompt** — citação:
   > Auto-Compact: At 50% context usage, automatically summarizes session to reduce context
   > ([README.md, vtemian/micode](https://github.com/vtemian/micode/blob/main/README.md))

   **Implicação:** quando o OpenCode dispara compaction (`experimental.session.compacting` hook), o nosso `<positronic_active_goal>` é injetado do state file, **não** do histórico de conversa (já garantido pelo `Goal.Service.context()` em [`schema.ts:93-109`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/schema.ts#L93-L109)). Mas hoje não há hook ativo — vale adicionar (issue separada).

2. **File Ops Tracker para logging determinístico** — citação:
   > File Ops Tracker: Tracks read/write/edit for deterministic logging
   > ([README.md, vtemian/micode](https://github.com/vtemian/micode/blob/main/README.md))

   **Implicação:** o nosso `GoalStore.recordUsage` poderia ser cross-checked com um `FileOpsTracker` (conta arquivos modificados na sessão durante a goal ativa) e expor isso na `GoalEvidence.changedFiles` como sugestão. Hoje esse campo é livre (o agente tem que lembrar).

### Fonte 4 — [`spoons-and-mirrors/subtask2`](https://github.com/spoons-and-mirrors/subtask2) v0.3.5 (`@spoons-and-mirrors/subtask2`)

Plugin que estende `/commands` em um sistema de orquestração com `return`, `loop`, `parallel`, `$RESULT[name]`. Padrão transferível:

1. **`loop` com condição avaliada pelo orquestrador** — citação:
   > Run a command repeatedly, either a fixed number of times or until a condition is satisfied.
   > How it works (orchestrator-decides pattern):
   > 1. Subtask runs and completes
   > 2. Main session receives evaluation prompt with the condition
   > 3. Main LLM evaluates: reads files, checks git, runs tests if needed
   > 4. Responds with `<subtask2 loop="break"/>` (satisfied) or `<subtask2 loop="continue"/>` (more work needed)
   > ([README.md, spoons-and-mirrors/subtask2](https://github.com/spoons-and-mirrors/subtask2/blob/main/README.md))

   **Implicação:** poderíamos aceitar `/goal <objetivo> --until "tests pass" --max-turns 10` que usa o orquestrador principal para avaliar a cada turn se a condition foi satisfeita. Compatível com nossa infra (cada turn já é um novo prompt).

### Fonte 5 — [`code-yeongyu/oh-my-openagent`](https://github.com/code-yeongyu/oh-my-openagent) (ex-`oh-my-opencode`)

Plugin "discipline agents" com `ultrawork`, `Ralph Loop`, `Todo Enforcer`, `Prometheus Planner`. Padrão transferível:

1. **Ralph Loop / `ulw-loop`** — citação:
   > Self-referential loop. Doesn't stop until 100% done.
   > ([README.md, code-yeongyu/oh-my-openagent](https://github.com/code-yeongyu/oh-my-openagent/blob/main/dev/README.md))

   **Implicação:** equivalente direto ao "auto-continuation" do `willytop8/OpenCode-goal-plugin`. Esse padrão está bem documentado em dois forks independentes — convergência forte de que vale a pena. Detalhes em alternativa H.

2. **Todo Enforcer** — citação:
   > Agent goes idle? System yanks it back. Your task gets done, period.
   > ([README.md, code-yeongyu/oh-my-openagent](https://github.com/code-yeongyu/oh-my-openagent/blob/main/dev/README.md))

   **Implicação:** nosso `processor.ts` tem `step-finish` mas não tem hook de idle explícito. O `experimental.session.idle` hook (citado em `docs/compatibility.md` do `willytop8/OpenCode-goal-plugin`) é a interface canônica. Vale explorar.

### Fonte 6 — Princípios de design ([HumanLayer 12-Factor Agents](https://github.com/humanlayer/12-factor-agents))

Os 5 primeiros fatores da metodologia 12-Factor Agents têm aplicação direta:

- **Fator 1 (Natural Language to Tool Calls)** — citação do README: "Define clear, structured tool boundaries." Reforça alternativa B (tools nativas no registry).
- **Fator 3 (Own your context window)** — citação: "Explicit token budgeting and pruning." Reforça o nosso `GoalStore.recordUsage` com budget explícito (já implementado).
- **Fator 5 (Unify execution state and business state)** — citação: "Single source of truth in the Thread." Reforça o nosso design atual de `GoalStore` (estado persistido é fonte única de verdade). Não precisa adaptação.
- **Fator 6 (Launch/Pause/Resume with simple APIs)** — citação:
  > Because state is unified in the Thread, persistence becomes a trivial serialization task. This is the foundation for Factor 6: Launch/Pause/Resume.
  > ([DeepWiki, Factor 5](https://deepwiki.com/humanlayer/12-factor-agents/3.5-factor-5:-unify-execution-state-and-business-state))

  Reforça o nosso padrão `create/pause/resume/clear`. Falta análogo: `complete/block` precisam ser "Launch/Pause/Resume" no ciclo terminal — são os próximos passos.
- **Fator 8 (Own your control flow)** — citação: "Don't let the LLM drive everything — drive it." Reforça que o auto-continuation (alternativa H) deve ser determinístico, não uma heurística fraca.

Discussão adicional sobre **harness engineering** em [Addy Osmani — Agent Harness Engineering](https://addyosmani.com/blog/agent-harness-engineering/) reforça a lição "the harness is the product", que é exatamente a tese deste issue: o wiring do `Goal` (não o LLM) é o que falta.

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

### Solução F — Marcadores textuais como canal agent-friendly de completion (importado de [`william-ricchiuti/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin))

> Inspirado por **Fonte 1.1** da pesquisa externa. Esta alternativa resolve R2 sem exigir tool registry nem CLI sub-comando.

Em vez de esperar que o agente invoque `experimental.positronic.goal.complete` (capability inalcançável hoje), o `processor.ts` registra um **parser textual** que observa o output do assistant:

1. Em [`processor.ts:485-490`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/session/processor.ts#L485-L490), após gravar `ctx.assistantMessage.text`, faz `matchAll(/^\[goal:(evidence|complete|blocked)\] ?(.*)$/gm)` e, se encontrar:
   - `[goal:evidence] <texto>` → acumula em `goal.provisionalEvidence` (não persiste).
   - `[goal:complete]` (somente se houver `provisionalEvidence` não-vazio) → chama `GoalStore.complete(sessionID, parsedEvidence)`.
   - `[goal:blocked] <reason>` (somente se `reason.trim()` não-vazio) → chama `GoalStore.block(sessionID, reason)`.
2. Substitui (ou complementa) a instrução literal `<positronic_active_goal>` em [`schema.ts:93-109`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/schema.ts#L93-L109) por:
   > To complete: end your response with `[goal:evidence] <what you verified>` followed by `[goal:complete]` on its own line. To block: end with `[goal:blocked] <concrete external blocker>`.

Resolve R2 **sem** A nem B. Convergência forte com o design (já temos a mensagem de erro `"[goal:complete] requires [goal:evidence]"` em [`store.ts:170`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L170)).

**Prós:** zero novo endpoint, zero nova tool, zero CLI sub-comando. O agente já produz texto; basta o harness observar. Padrão testado contra 4 provedores reais no fork upstream ([`docs/providers.md`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/docs/providers.md)).

**Contras:** o agente tem que lembrar de emitir os marcadores. Se não emitir, R2 não é resolvido. O LLM pode "alucinar" um `[goal:complete]` sem ter verificado — daí a necessidade de G.

### Solução G — Completion audit independente e fail-closed (importado de [`william-ricchiuti/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin))

> Inspirado por **Fonte 1.3** da pesquisa externa. Reforça qualquer das alternativas A/B/F.

Adiciona uma segunda camada antes de `GoalStore.complete` persistir: uma **sessão filha** (sub-session com `permission=read-only`) lê o `evidence` proposto + workspace, e devolve `{ approved, reason }`:

1. Novo método `GoalStore.completeWithAudit(sessionID, evidence, auditOptions)` em [`store.ts:166-174`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L166-L174): chama `complete` apenas se a auditoria aprovar.
2. Novo módulo `packages/positronic-goal/src/audit.ts` com `auditCompletion(goal, evidence): Effect.Effect<CompletionAuditVerdict>` que spawna uma `promptAsync` em uma sub-session com `agent: "goal-verify"` e timeout 120s default.
3. Em [`groups/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts), adicionar `goalCompleteWithAudit` (POST `/goal/:sessionID/complete-with-audit`).
4. CLI opcional: `opencode goal complete <sid> --evidence-file <path> [--audit-mode child-session|skip]`.

**Prós:** fail-closed por default — um `[goal:complete]` não verificado é rejeitado pelo `goal-verify` agent. Convergência com o 12-Factor Fator 5 (unified state) e Fator 8 (own your control flow).

**Contras:** adiciona latência (mais um round-trip). Custo extra de tokens. Em modelos fracos, o verifier pode aprovar ou rejeitar inadequadamente.

### Solução H — Auto-continuation via hook `experimental.session.idle` (importado de [`william-ricchiuti/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin) e [`code-yeongyu/oh-my-openagent`](https://github.com/code-yeongyu/oh-my-openagent))

> Inspirado por **Fontes 1.2 e 5.1** da pesquisa externa. Resolve o problema de "goal fica abandonada depois que o agente responde".

Adiciona um hook que, ao detectar idle com goal ativa e budget restante, injeta uma continuation prompt determinística:

1. Em [`packages/opencode/src/plugin/positronic/index.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/plugin/positronic/index.ts) (a criar), registrar hook `experimental.session.idle`:
   ```ts
   "experimental.session.idle": async (input, output) => {
     const goal = yield* Goal.Service.read(input.sessionID)
     if (goal?.status === "active" && remainingBudget(goal) > 0) {
       output.inject = [{
         role: "user",
         content: `<positronic_continuation>${activeGoalContext(goal)}</positronic_continuation>`,
       }]
     }
   }
   ```
2. Adicionar um cooldown mínimo (ex.: 1500ms, alinhado com [`index.d.ts`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/index.d.ts) do upstream).
3. Re-checar antes de injetar: se o usuário enviou mensagem ou se o agente está em plan mode, abortar.
4. Quando o budget esgotar ou goal for `complete`/`blocked`, **desabilitar** o auto-continue nativo do OpenCode durante a goal ativa (análogo ao que o upstream faz em `experimental.compaction.autocontinue`).

**Prós:** fecha o loop. Goal vira "agent-driven até o fim" sem intervenção do operador. Padrão testado em 4 provedores (citados em [`docs/providers.md`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/docs/providers.md)).

**Contras:** introduz latência e custo. Pode incomodar usuário que está pensando. Requer opt-in (`positronic.goal.autoContinue: true` na config). Pode mascarar bugs do agente que nunca termina sozinho.

### Solução I — Multi-goal support + ordered sequences (importado de [`william-ricchiuti/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin))

> Inspirado por **Fonte 1** seção *Multiple goals* / *Ordered sequences*. **Fora do escopo deste issue** — vale abrir issue separada.

Substitui o modelo "1 goal ativa por sessão" por "N goals focadas + backgrounded" e "ordered sequence":

1. `GoalStore` ganha campo `goals: Goal[]` em vez de 1 goal por sessão. Cada goal tem `focused: boolean`.
2. `Goal.Service.addGoal`, `Goal.Service.focusGoal(n)`, `Goal.Service.listGoals`.
4. Auto-continuation (alternativa H) só age sobre a `focused`.
5. `goal sequence a; b; c` cria 3 goals e foca a primeira; quando ela vai para `complete`, promove a próxima.

**Prós:** workflow mais rico para casos de uso complexos.

**Contras:** adiciona muita complexidade de modelo de dados. O objetivo deste issue é "uma goal funciona"; multi-goal é problema de issue dedicada.

## Recomendação (revisada com pesquisa externa)

### Roadmap de remediação (revisado)

Adotar **F + A + C + D + G + H** em uma fase curta (3-5 commits), e **B + E + I** numa segunda fase opcional:

**Fase 1 — "Goal funciona end-to-end" (essencial, sem fork externo pesado):**

1. **F primeiro** (commit `feat(positronic): wire [goal:evidence]+[goal:complete] marker parser`):
   - Substituir `<positronic_active_goal>` para instruir o agente a emitir os marcadores.
   - Adicionar parser textual em `processor.ts:485` que invoca `GoalStore.complete`/`block` quando os marcadores aparecem corretamente.
   - **Resolve R2 sem** tool/endpoint/CLI. Convergência com [`willytop8/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin). Custo: ~80 LOC + testes.

2. **A em paralelo** (commit `fix(positronic): wire recordUsage + add goalComplete|goalBlock HTTP/CLI`):
   - Wiring de `recordUsage` em `processor.ts:485` (resolve R1).
   - Endpoints HTTP `goalComplete`/`goalBlock` (resolve R2 para clientes remotos).
   - CLI `opencode goal complete|block` (resolve R2 para invocação via shell). Reuso do padrão estabelecido em `e36dffaa5`.
   - Testes: 2 unit + 2 CLI por capability.

3. **C no mesmo PR** (commit `feat(opencode): expose positronic CLI in <env> block`):
   - Linhas `Positronic CLI:` + `Positronic capabilities (goal):` em `<env>` block.
   - **Resolve R3 + R4**.

4. **D na mesma fase** (commit `feat(positronic): emit Goal.Transitioned event + TUI subscribe`):
   - `Goal.Transitioned` event + subscribe no TUI workshop.
   - **Resolve R6**.

**Fase 2 — "Goal é confiável e contínua" (qualidade de produção):**

5. **G como opt-in** (commit `feat(positronic): opt-in completion audit via goal-verify sub-session`):
   - `GoalStore.completeWithAudit` + módulo `audit.ts` + agent `goal-verify` + endpoint `goalCompleteWithAudit`.
   - Convergência com **Fonte 1.3** (verifier fail-closed) e **12-Factor Fator 8** (own your control flow).

6. **H como opt-in** (commit `feat(positronic): opt-in auto-continuation via experimental.session.idle`):
   - Hook `experimental.session.idle` com cooldown + re-check + disable do auto-continue nativo durante goal ativa.
   - Convergência com **Fontes 1.2 + 5.1** (auto-continuation testado em 4 provedores).

**Fase 3 — "Goal é rica" (follow-ups):**

7. **B (tools nativas `goal_complete`/`goal_block`)** — só se A + F não forem suficientes. O parser textual (F) deve dar conta para a maioria dos LLMs. B vale a pena para LLMs que não seguem bem instruções textuais (modelos fracos).
8. **E (TUI interativa de complete)** — após A-C-D-F-G-H estáveis.
9. **I (multi-goal + sequences)** — issue dedicada, fora do escopo deste issue.

### Tabela de transferibilidade por fonte

| Fonte | Padrão | Alternativa Positronic | Risco de transferência |
|---|---|---|---|
| [`willytop8/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin) | Marcadores textuais `[goal:evidence]+[goal:complete]` | F | Baixo — convergência parcial já existe em [`store.ts:170`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-goal/src/store.ts#L170) |
| [`willytop8/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin) | Auto-continuation gated by budget | H | Médio — depende de hook `experimental.session.idle` que não temos exercitado |
| [`willytop8/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin) | Completion audit fail-closed | G | Médio — exige sub-session + agent `goal-verify` |
| [`willytop8/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin) | Multi-goal + sequences | I | Alto — exige refactor do `GoalStore` (issue separada) |
| [`derekbar90/opencode-conductor`](https://github.com/derekbar90/opencode-conductor) | Slash + sub-agente dedicado | follow-up | Baixo — `goal-planner` agent é adição isolada |
| [`vtemian/micode`](https://github.com/vtemian/micode) | Auto-compaction no system prompt | follow-up | Baixo — alinhado com `Goal.Service.context()` |
| [`spoons-and-mirrors/subtask2`](https://github.com/spoons-and-mirrors/subtask2) | `loop` com condition avaliada | follow-up | Baixo — já temos `recordUsage` que computa no-progress |
| [`code-yeongyu/oh-my-openagent`](https://github.com/code-yeongyu/oh-my-openagent) | Ralph Loop / auto-continue | H (idem acima) | Médio |
| [HumanLayer 12-Factor Agents](https://github.com/humanlayer/12-factor-agents) | Fator 5/6/8 — unified state + Launch/Pause/Resume | confirma o design atual | Zero — só validação |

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

## Validação proposta (revisada para F + A + C + D, com G/H como Fase 2)

### Fase 1 — F + A + C + D

1. **Testes de unidade**:
   - `httpapi-positronic-goal.test.ts`: +2 testes para `goalComplete` (success com evidence válido, failure com evidence vazio retornando 400 `evidence-required`); +2 testes para `goalBlock` (success com reason não-vazio, failure com whitespace retornando 400 `invalid-input`).
   - `positronic-goal-cli.test.ts`: +2 testes para `opencode goal complete --evidence-file <path>` (subprocess real, lê arquivo 0600, persiste evidence); +2 testes para `opencode goal block --reason <reason>` (subprocess real, persiste blocked).
   - **F (parser de marcadores)**: +1 teste para `[goal:evidence] foo\n\n[goal:complete]` em output válido → `GoalStore.complete` invocado; +1 teste para `[goal:complete]` sem evidence prévia → `evidence-required` rejeitado; +1 teste para `[goal:blocked] waiting on X` válido → `GoalStore.block` invocado; +1 teste para `[goal:blocked]` com reason whitespace → `invalid-input`.
2. **Testes de integração** (inspirado por [`docs/providers.md`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/docs/providers.md) que testa contra `opencode serve` real):
   - `processor.test.ts` ou similar: hook de `recordUsage` em `case "step-finish"` — usar `Layer` com `Goal.Service` mock para capturar invocações e verificar que `usage.tokens.output` é o argumento correto.
   - **`end-to-end.test.ts`** (NOVO, inspirado em Fonte 1.5): subir `bun packages/opencode/src/index.ts` em subprocess, abrir sessão via SDK, criar goal via CLI, gerar output com marcadores, ler `state.json` no disco e asserir transição. Equivalente ao `deepseek-v4-flash-free` canary do upstream.
3. **Smoke manual**:
   - Criar goal via `/goal objetivo de teste`.
   - Pedir 30 turns (acima do `maxTurns: 25` default) em uma sessão real.
   - Confirmar que `goal.status` transitou para `budget_limited` antes do turno 26.
   - Confirmar que `<budget>` no system prompt do próximo turno reflete `25/25`.
4. **Smoke de complete via marker (F)**:
   - Criar goal via `/goal objetivo simples`.
   - Em um prompt: "verifique X e finalize".
   - Confirmar no log que o agente emitiu `[goal:evidence] … [goal:complete]` na ordem correta.
   - Confirmar que `state.json` mostra `status: "complete"`, `evidence.criteria` populado.
5. **Smoke de complete via CLI (A)**:
   - Criar goal via `/goal`.
   - Em outro shell: `opencode goal complete <sid> --evidence-file /tmp/evidence.json` (com payload válido).
   - Confirmar que `/goal-workshop` mostra `STATUS complete` + `BUDGET turns N/M · tokens X/Y` (valores pré-complete).
6. **Smoke de block**:
   - Criar goal via `/goal`.
   - `opencode goal block <sid> --reason "waiting for credentials"`.
   - Confirmar `/goal-workshop` mostra `STATUS blocked`, `BUDGET` preservado, `REASON: waiting for credentials`.

### Fase 2 — G + H (opt-in)

7. **G (completion audit)**:
   - Teste: `goal_complete` com `goal-verify` agent ratificando → persiste.
   - Teste: `goal_complete` com `goal-verify` rejeitando → `audit rejected`, goal volta para `paused`.
   - Teste de timeout: `goal-verify` não responde em 120s → `failurePolicy: reject` (default).
8. **H (auto-continuation)**:
   - Teste: goal `active` com budget restante → continuation prompt injetado em idle.
   - Teste: usuário envia texto durante continuation → continuation abortada.
   - Teste: budget esgotado → auto-continue desabilitado.

## Próximos passos (revisados)

1. Abrir PR-1 com **F + A + C + D** (4 commits ou 1 monorepo commit):
   - `feat(positronic): wire [goal:evidence]+[goal:complete] marker parser`
   - `fix(positronic): wire recordUsage + add goalComplete|goalBlock HTTP/CLI`
   - `feat(opencode): expose positronic CLI in <env> block`
   - `feat(positronic): emit Goal.Transitioned event + TUI subscribe`
2. Validar suíte completa: `bun typecheck` em todos os 40 packages, `bun test` em `positronic-goal` + `opencode/server` + `opencode/cli` + `tui`. Adicionar teste e2e contra `opencode serve` real (alinhado com Fonte 1.5).
3. Smoke manual conforme acima.
4. Abrir PR-2 com **G** (completion audit) e **H** (auto-continuation) — ambos opt-in via `positronic.goal.{audit,autoContinue}` config.
5. Após merge de PR-2, abrir issues separadas para **B**, **E**, **I**.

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
  - [`positronic/docs/plans/closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`](file:///home/bill/Projects/alternative-positronic/positronic/docs/plans/closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) — plano de refatoração
- Issue anterior relacionada:
  - [Issue 0002 — `/project-create` falhava sem runtime HTTP](file:///home/bill/Projects/alternative-positronic/positronic/docs/issues/0002-project-create-server-unreachable.md) — formato de issue seguido nesta entrada; mesma classe de problema (Fase A do projeto, Fase B órfã)
- Fontes externas (pesquisa 2026-09-24/25 — citada em "Pesquisa em fontes upstream"):
  - [`william-ricchiuti/OpenCode-goal-plugin`](https://github.com/william-ricchiuti/OpenCode-goal-plugin) (v0.10.0) — plugin npm que implementa `/goal` session-scoped; **fonte primária** das alternativas F, G, H e I. Ver:
    - [`README.md`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/README.md) — visão geral, completion markers, How it works
    - [`docs/compatibility.md`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/docs/compatibility.md) — política de compatibilidade, formato de hooks experimentais
    - [`docs/providers.md`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/docs/providers.md) — matriz de provedores (deepseek-v4-flash-free, qwen3.7-plus, glm-5.2, deepseek-chat, nemotron-3.5-lightning-free) e lifecycle canary em OpenCode 1.17.15/1.18.25
    - [`index.d.ts`](https://github.com/william-ricchiuti/OpenCode-goal-plugin/blob/main/index.d.ts) — `GoalPluginOptions` (40+ opções de tuning), `CompletionAuditVerdict`, `GoalAuditSnapshot`
  - [`derekbar90/opencode-conductor`](https://github.com/derekbar90/opencode-conductor) (v1.32.0, 129⭐) — plugin Context→Spec→Plan→Implement; inspiração para `goal-planner` agent e `Goal.Schema.planPath`
  - [`vtemian/micode`](https://github.com/vtemian/micode) (414⭐) — workflow Brainstorm→Plan→Implement; inspiração para File Ops Tracker (auto-popular `GoalEvidence.changedFiles`)
  - [`spoons-and-mirrors/subtask2`](https://github.com/spoons-and-mirrors/subtask2) (v0.3.5) — orquestração de /commands com `loop`+`until`; inspiração para `--until "<condition>"` em `goal create`
  - [`code-yeongyu/oh-my-openagent`](https://github.com/code-yeongyu/oh-my-openagent) — Ralph Loop / `ulw-loop` / Todo Enforcer; convergência com alternativa H (auto-continuation)
  - [`kdcokenny/opencode-background-agents`](https://github.com/kdcokenny/opencode-background-agents) — async delegation + persistence; inspiração para o `goal-verify` sub-session em G
  - [`kdcokenny/opencode-workspace`](https://github.com/kdcokenny/opencode-workspace) — multi-agent orchestration harness; inspiração de longo prazo para multi-goal (alternativa I)
  - [HumanLayer 12-Factor Agents](https://github.com/humanlayer/12-factor-agents) — metodologia de design para production-grade agents; Fatores 5/6/8 validam o design atual do Goal
  - [Addy Osmani — Agent Harness Engineering](https://addyosmani.com/blog/agent-harness-engineering/) — "the model is one input into a running agent. The rest is the harness"; tese central deste issue
- Documentação upstream OpenCode (referenciada nas fontes):
  - [`packages/web/src/content/docs/ecosystem.mdx`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/web/src/content/docs/ecosystem.mdx) — tabela de forks/plugins (linha 56: `opencode-goal-plugin`)
- ADR relacionado:
  - [ADR 0003 — server mode](file:///home/bill/Projects/alternative-positronic/positronic/docs/decisions/0003-server-mode.md) — `opencode serve` estendido, padrão de adapter local (Issue 0002)
- Skeleton do template de issue:
  - [Issue 0001 — Editor suspend alt-screen](file:///home/bill/Projects/alternative-positronic/positronic/docs/issues/0001-editor-suspend-alt-screen.md) — formato estrutural (TL;DR, Sintoma, Causas raízes, Investigação, Teorias descartadas, Alternativas, Recomendação, Validação, Referências)
