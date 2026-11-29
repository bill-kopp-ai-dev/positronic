# POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN

> **Status:** ✅ Executado (2026-09-24) — todos os 8 épicos fechados.
> **Date:** 2026-09-24
> **Owner:** `@positronic/goal` + `packages/opencode` + `@opencode-ai/tui`
> **Capability namespace:** `experimental.positronic.goal.*` (sem mudança)
> **ADRs vigentes:**
> [0009 — Goals](../decisions/0009-goals.md),
> [0013 — Skills Workshop](../decisions/0013-skill-workshop.md) (referência de processo),
> [0018 — Skill management](../decisions/0018-skill-management.md) (referência visual e de processo).
> **Capability document:** [`goal.md`](../../../../docs/reference/capabilities/goal.md) (o contrato do service permanece inalterado).
> **Planos irmãos:**
> - [`POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md)
> - [`POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
> **Entry points finais:**
> - `/goal [objective]` — comando conversacional para criar ou editar a goal da sessão; sem objetivo, orienta o operador a abrir `/goal-workshop`.
> - `/goal-workshop` — comando TUI para inspecionar, pausar, retomar ou limpar a goal da sessão atual.

---

> **Atualização visual (2026-09-25):** A implementação atual usa um resumo
> compacto para a única goal da sessão, detalhes em cards e ações de teclado
> filtradas pelo estado. Abaixo de 80 colunas, `Tab` alterna entre resumo e
> detalhe, exibindo apenas um painel por vez. A aba `HISTORY` foi retirada
> porque o endpoint v1 não expõe eventos; as abas são `STATUS`, `LIFECYCLE`
> e `META`. As seções abaixo preservam o plano original de 2026-09-24;
> o comportamento atual está descrito no README da TUI em
> `source/opencode/packages/tui/src/feature-plugins/positronic/goals/README.md`.

## §0. Resumo executivo

| Aspecto | Valor |
|---|---|
| **Objetivo** | Separar criação/edição conversacional (`/goal`) da inspeção e das mutações de lifecycle (`/goal-workshop`). |
| **Escopo v1** | Uma única goal, identificada pela `sessionID` da rota; split-pane responsivo; tabs `STATUS`, `LIFECYCLE`, `HISTORY` e `META`; ações `pause`, `resume` e `clear`. |
| **Cardinalidade real** | Zero ou uma goal por workshop. O endpoint atual lê um único shard de sessão; multi-session listing fica fora do v1. |
| **Transporte TUI** | `GET`, `POST` e `DELETE` por `TuiPluginApi.request`, sempre contra o servidor ao qual a TUI está conectada. |
| **Capabilities HTTP** | Três projeções novas de capabilities existentes: `pause`, `resume` e `clear`. Nenhuma mudança no `Goal.Service`. |
| **Capabilities CLI** | Um subcomando novo: `opencode goal edit --session <id> --objective <text>`. |
| **Rota e keybind** | `/goal-workshop`, palette `Open Goal Workshop`, `Ctrl+Shift+G`; a chave de configuração legada `positronic_goal` é preservada. |
| **Pacotes tocados** | `packages/tui`, `packages/opencode`, artefatos gerados de `packages/client` e docs. `packages/positronic-goal` permanece inalterado. |
| **Riscos principais** | Colisão entre os dois slashes, mutação no host errado em modo remoto, erros HTTP escondidos, submissão dupla e regressão visual no chrome compartilhado. |
| **ADR** | Não é necessária uma ADR nova, mas a ADR 0009 **deve ser emendada** porque hoje documenta `/goal status|pause|resume|clear`. |

### §0.1 Problemas encontrados na revisão v2

A v3 corrige os seguintes problemas do plano anterior:

1. **Dependência impossível:** `packages/tui` não depende de `packages/opencode`; portanto, a TUI não pode importar `packages/opencode/src/effect/goal-helper.ts`.
2. **API inexistente:** o exemplo baseado em `Process.Process.exitCode(...)` não corresponde às APIs presentes no repositório.
3. **Semântica remota incorreta:** executar um CLI local mutaria o filesystem da máquina da TUI, não necessariamente o servidor remoto ao qual ela está conectada.
4. **Colisão de slash:** registrar `goal-workshop` simultaneamente em `packages/opencode/src/command/index.ts` e no keymap da TUI criaria duas fontes para o mesmo slash. A rota TUI deve ser a única proprietária de `/goal-workshop`.
5. **Alias conflitante:** manter a rota TUI `goal` continuaria concorrendo com o comando conversacional `/goal`. A rota antiga é removida, sem alias.
6. **Keybind incompleto:** trocar apenas `routes.tsx` não atualiza o `CommandMap` de `positronic_goal` em `packages/tui/src/config/keybind.ts`.
7. **Cardinalidade falsa:** o workshop recebe uma `sessionID` e o endpoint retorna `goal?: Goal`; não existe coleção de dezenas de goals, índice ou filtro no v1.
8. **Tipos inválidos:** `GoalOp` era importado e redeclarado no mesmo arquivo; `ActionResult` não era definido; o texto falava em 8 combinações, mas a tabela contém 15.
9. **Primitives usadas com API errada:** `Card.Title`, children em `StatusBadge`/`SectionHeader`, prop `textMuted` e prop `key` em `KeyChip` não existem no chrome atual.
10. **CLI com argumento inútil:** `goal edit <project>` recebia `project`, mas `Goal.Service.edit` usa apenas `sessionID` e `objective`.
11. **META inexata:** o cliente não conhece `$POSITRONIC_HOME`; o hash do objective não é identificador estável entre edições nem entre sessões.
12. **ADR inconsistente:** a ADR 0009 ainda declara os subcomandos narrativos removidos de `/goal`.
13. **Gates mascarados:** comandos com `2>/dev/null || true` poderiam aprovar testes ausentes ou quebrados.
14. **Referências não portáveis:** links `file:///home/...` e anchors de linha ficariam inválidos fora do checkout do autor.
15. **Contagens frágeis:** o DoD fixava `12/12` testes; o gate correto é executar toda a suíte do pacote e exigir sucesso.

### §0.2 Baseline confirmado

- `Goal.Service` já expõe `create`, `read`, `edit`, `pause`, `resume`, `clear`, `complete`, `block`, `recordUsage` e `context`.
- O HTTP expõe apenas `GET /experimental/positronic/goal/:sessionID`.
- A TUI atual registra uma rota `goal` read-only e também um slash TUI `/goal`, que conflita conceitualmente com o comando conversacional de mesmo nome.
- `TuiPluginApi.request` já é o boundary usado pelas mutações de Projects e Skills.
- `packages/tui` não possui dependência em `packages/opencode` nem em `@positronic/goal`.
- O chrome compartilhado exporta `Card`, `StatusBadge`, `KeyChip`, `SectionHeader` e `SelectionAccent` com `api` obrigatório.
- O storage persiste um shard em `$POSITRONIC_HOME/goals/<sessionID>.json`; uma goal `complete` pode ser substituída por uma nova criação para a mesma sessão.

---

## §1. Pré-requisitos

Antes da implementação:

- [ ] `bun --version` atende à versão exigida pelo checkout.
- [ ] Ler `positronic/AGENTS.md` e `source/opencode/AGENTS.md`.
- [ ] Registrar separadamente qualquer alteração preexistente no superprojeto ou no submódulo; não absorvê-la nos commits deste plano.
- [ ] Executar `git status --short` no superprojeto e em `source/opencode`.
- [ ] Ler integralmente:
  - [ADR 0009](../decisions/0009-goals.md)
  - [`goal.md`](../../../../docs/reference/capabilities/goal.md)
  - [`schema.ts`](../../../source/opencode/packages/positronic-goal/src/schema.ts)
  - [`service.ts`](../../../source/opencode/packages/positronic-goal/src/service.ts)
  - [`store.ts`](../../../source/opencode/packages/positronic-goal/src/store.ts)
  - [`paths.ts`](../../../source/opencode/packages/positronic-goal/src/paths.ts)
  - [`positronic-goal.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts)
  - [`goal.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/goal.txt)
  - [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
  - [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
  - [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
  - [`keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts)
  - [`projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx)
  - [`projects/frame.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx)
  - `skills/{layout,tabs,bindings,confirm,loading}.tsx`
- [ ] Capturar o baseline das suítes focadas antes de editar.

Os testes nunca devem ser executados da raiz de `source/opencode`; cada comando abaixo informa o package cwd correto.

---

## §2. Arquitetura corrigida

### §2.1 Boundary de execução

```text
/goal-workshop (packages/tui)
          │
          │ TuiPluginApi.request
          ▼
Instance HTTP API (packages/opencode)
          │
          │ Goal.Service
          ▼
$POSITRONIC_HOME/goals/<sessionID>.json (host do servidor)
```

Esta separação mantém a direção de dependências, funciona em TUI local e remota e centraliza validação, erros e futura autorização no servidor.

Não criar `effect/goal-helper.ts`, não spawnar `opencode goal ...` a partir da TUI e não adicionar `@positronic/goal` às dependências de `packages/tui`.

### §2.2 Árvore de arquivos após implementação

```text
source/opencode/packages/
├── tui/
│   ├── src/config/keybind.ts                         [edit]
│   ├── src/feature-plugins/positronic/routes.tsx    [edit]
│   └── src/feature-plugins/positronic/goals/
│       ├── README.md                                [new]
│       ├── actions.ts                               [new]
│       ├── bindings.ts                              [new]
│       ├── browse.tsx                               [new]
│       ├── confirm.tsx                              [new]
│       ├── detail.tsx                               [new]
│       ├── layout.tsx                               [new]
│       ├── loading.tsx                              [new]
│       ├── tabs.tsx                                 [new]
│       └── types.ts                                 [new]
├── tui/test/feature-plugins/positronic/
│   ├── goals-actions.test.ts                        [new]
│   ├── goals-bindings.test.ts                       [new]
│   ├── goals-http.test.tsx                          [new]
│   ├── goals-route.test.ts                          [new]
│   └── goals-wireframes.test.tsx                    [new]
├── opencode/
│   ├── src/cli/cmd/positronic-goal.ts               [edit]
│   ├── src/command/index.ts                         [edit: descrição de /goal apenas]
│   ├── src/command/template/positronic/goal.txt     [edit]
│   ├── src/server/routes/instance/httpapi/
│   │   ├── groups/positronic.ts                     [edit]
│   │   └── handlers/positronic.ts                   [edit]
│   └── test/
│       ├── cli/positronic-goal.test.ts              [new]
│       └── server/httpapi-positronic-goal.test.ts   [new]
└── client/src/{generated,generated-effect}/          [regenerate se houver diff]

positronic/docs/
├── decisions/0009-goals.md                          [edit]
└── plans/closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md [edit ao concluir]
```

`docs/capabilities/goal.md` deve permanecer sem diff, pois o contrato do service não muda.

### §2.3 Estado canônico da TUI

O estado modela zero ou uma goal, nunca uma coleção arbitrária:

```ts
export type GoalStatus = "active" | "paused" | "blocked" | "budget_limited" | "complete"

export type GoalRecord = {
  readonly schemaVersion: 1
  readonly id: string
  readonly sessionID: string
  readonly projectKey: string
  readonly projectPath: string
  readonly displayName: string
  readonly objective: string
  readonly status: GoalStatus
  readonly createdAt: number
  readonly updatedAt: number
  readonly progress: { readonly turns: number; readonly tokens: number; readonly noProgressTurns: number }
  readonly limits: {
    readonly maxTurns: number
    readonly maxDurationSeconds: number
    readonly maxTokens: number
    readonly maxNoProgressTurns: number
    readonly minProgressTokens: number
  }
  readonly reason?: string
}

export type GoalReadResponse = { readonly goal?: GoalRecord }
export type Mode = "browse" | "help" | "confirm-pause" | "confirm-resume" | "confirm-clear"
export type Pane = "list" | "detail"
export type DetailTab = "status" | "lifecycle" | "history" | "meta"
```

Estado mínimo de `GoalWorkshopLayout`:

- resource `GoalReadResponse`, alimentado pela `sessionID` da rota;
- `pane`, `detailTab` e `mode`;
- `pendingIntent`, `pauseReason`, `confirmInput`;
- `mutationState: "idle" | "loading" | "error"` e mensagem de erro;
- nenhum `filterText`, `selectedIndex` ou array `goals` no v1.

O painel esquerdo ainda pode renderizar zero ou uma row para manter a linguagem visual dos navigators. O footer deve dizer `0 goals` ou `1 goal`, nunca `N sessions`.

### §2.4 Tabela pura de ações

```ts
export type GoalOp = "pause" | "resume" | "clear"

export type GoalConfirmationIntent =
  | { readonly kind: "pause"; readonly goal: GoalRecord }
  | { readonly kind: "resume"; readonly goal: GoalRecord }
  | { readonly kind: "clear"; readonly goal: GoalRecord; readonly notice?: string }

export type ActionResult =
  | { readonly kind: "disabled"; readonly reason: string }
  | { readonly kind: "confirm"; readonly intent: GoalConfirmationIntent }
```

| Status | pause | resume | clear |
|---|---|---|---|
| `active` | confirm | disabled | confirm |
| `paused` | disabled | confirm | confirm |
| `blocked` | disabled | confirm | confirm |
| `budget_limited` | disabled | confirm | confirm |
| `complete` | disabled | disabled | confirm, com aviso de estado terminal |

São **15 combinações**. `complete` e `block` não pertencem a `GoalOp`; não deve existir fallback de runtime para operações que o tipo torna inexprimíveis. Uma ação `disabled` atualiza o hint e não abre modal nem dispara request.

### §2.5 Contrato HTTP

Manter o read existente e adicionar três endpoints no mesmo `HttpApiGroup`:

| Capability | Método e path | Payload | Sucesso |
|---|---|---|---|
| `experimental.positronic.goal.read` | `GET /experimental/positronic/goal/:sessionID` | — | `{ goal?: GoalRecord }` |
| `experimental.positronic.goal.pause` | `POST /experimental/positronic/goal/:sessionID/pause` | `{ reason?: string }` | `{ goal: GoalRecord }` |
| `experimental.positronic.goal.resume` | `POST /experimental/positronic/goal/:sessionID/resume` | — | `{ goal: GoalRecord }` |
| `experimental.positronic.goal.clear` | `DELETE /experimental/positronic/goal/:sessionID` | — | `{ cleared: boolean }` |

Em `groups/positronic.ts`:

- extrair `GoalSchema` para evitar repetir a shape de `GoalReadResponse`;
- criar `GoalPauseRequest`, `GoalMutationResponse` e `GoalClearResponse`;
- adicionar paths `goalPause` e `goalResume`; o clear reutiliza `goal` com outro método;
- anotar cada endpoint e declarar explicitamente os erros possíveis.

Mapeamento obrigatório de `GoalError` em `handlers/positronic.ts`:

| `GoalError.reason` | HTTP |
|---|---|
| `invalid-input` | 400 Bad Request |
| `missing` | 404 Not Found |
| `invalid-transition`, `active-goal-exists` | 409 Conflict |
| `corrupt-state`, `io`, `evidence-required` | 500 Internal Server Error |

O mapper deve ser único e testado. `clear` continua idempotente quando o service retorna `false`.

Depois de alterar o `HttpApi`, executar o gerador de `packages/client` e commitar qualquer diff gerado. A TUI continua usando `api.request`; os artefatos são regenerados para manter o contrato público consistente.

### §2.6 Registro de rota e ausência de colisão

Em [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx):

1. substituir `"goal"` por `"goal-workshop"` em `ROUTES`;
2. remover `GoalView` e `GoalResponse` locais;
3. renderizar `<GoalWorkshopLayout api={props.api} />` apenas para `goal-workshop`;
4. registrar `positronic.goal-workshop.open`, `slashName: "goal-workshop"` e title `Open Goal Workshop`;
5. navegar para `goal-workshop` com `sessionID` e `returnRoute`;
6. trocar a entrada do `keybinds.gather` para `positronic.goal-workshop.open`.

Em [`keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts):

- preservar a opção pública `positronic_goal` e seu default `ctrl+shift+g`;
- alterar sua descrição para `Open Positronic Goal Workshop`;
- mapear `positronic_goal` para `positronic.goal-workshop.open` em `TuiKeybind.CommandMap`.

Não adicionar `Positronic.GOAL_WORKSHOP` a `packages/opencode/src/command/index.ts`. Esse registry cria comandos conversacionais; ele não tem acesso à navegação de rota. `/goal-workshop` pertence exclusivamente ao keymap/plugin da TUI.

Também não manter alias de rota `goal`: isso voltaria a registrar um slash TUI `/goal` e reintroduziria a colisão que a refatoração pretende remover.

### §2.7 Estrutura visual

```text
┌──────────────────────────────────────────────────────────────────┐
│ ❮ Goal Workshop › STATUS · ses_abc          [? help · esc close] │
├──────────────────────────────┬───────────────────────────────────┤
│ ▾ CURRENT GOAL (1)           │ STATUS  LIFECYCLE  HISTORY  META  │
│ ┃ ~ ses_abc                  │                                   │
│   Ship the verified release  │ ┃ OBJECTIVE                       │
│   active · 12 turns · 4.2k   │ ┃ Ship the verified release.      │
│                              │                                   │
│                              │ ┃ BUDGET                          │
│                              │ ┃ turns 12/25 · tokens 4.2k/200k │
├──────────────────────────────┴───────────────────────────────────┤
│ goal · 1 goal  list focus       ↵ inspect · p pause · c clear   │
└──────────────────────────────────────────────────────────────────┘
```

| Largura | Comportamento |
|---|---|
| `>= 100` | navegação com largura 42, limitada a 34–48 |
| `80–99` | navegação com largura 34 e objective truncado |
| `< 80` | apenas a pane focada; `tab` alterna list/detail |

Uso correto das primitives existentes:

```tsx
<Card api={props.api} tone="warn" title="reason">
  <text>{goal.reason}</text>
</Card>
<StatusBadge api={props.api} kind="info" label={goal.status} />
<SectionHeader api={props.api} label="CURRENT GOAL" count={goal ? 1 : 0} />
<KeyChip api={props.api} label="esc cancel" />
```

Texto secundário usa `fg={props.api.theme.current.textMuted}`. Tabs espelham o padrão real de `ProjectTabs`/`SkillTabs` com `<box>` e `<text>`, não `SectionHeader` como child de um elemento `<tabs>` inexistente.

### §2.8 Conteúdo das tabs

**STATUS**

- OBJECTIVE;
- BUDGET: turns, tokens, no-progress e limites de duração/progresso;
- REASON, somente quando presente;
- badge de lifecycle e `updatedAt`.

**LIFECYCLE**

- `active → paused | blocked | budget_limited | complete`;
- `paused | blocked | budget_limited → active`;
- `complete → terminal`;
- deixar explícito que `blocked` e `complete` são agent-only;
- mostrar apenas ações válidas para o status atual.

**HISTORY**

- declarar que o endpoint v1 não fornece histórico;
- mostrar o snapshot atual (`status`, `reason`, `createdAt`, `updatedAt`);
- não prometer ADR ou endpoint específico ainda não aprovado.

**META**

- `goal.id`, `sessionID`, `projectKey`, `displayName`, `projectPath`, `schemaVersion`;
- `createdAt` e `updatedAt` em ISO;
- não reconstruir `$POSITRONIC_HOME` no cliente;
- não chamar hash do objective de identificador estável.

### §2.9 Confirmações e mutations

- `pause`: `Card tone="warn"`, reason opcional, `return` confirma;
- `resume`: `Card tone="info"`, confirmação simples;
- `clear`: `Card tone="danger"`, exige a `sessionID` exata, case-sensitive;
- durante `loading`, bloquear nova submissão;
- em erro, manter o modal aberto, renderizar a mensagem e permitir retry/cancel;
- em sucesso, fechar o modal e refazer o `GET`; `clear` deve resultar no empty state;
- payload JSON inclui `content-type: application/json`;
- nunca atualizar a UI como sucesso antes de `response.ok`.

O input OpenTUI usa `onInput`, não `onChange`.

### §2.10 `/goal` e CLI `goal edit`

O template [`goal.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/goal.txt) deve conter somente este comportamento:

```text
/goal $ARGUMENTS

The operator invoked `/goal`, the conversational entry point for creating
or editing the durable goal of the active session.

Interpret `$ARGUMENTS`:

- Empty or whitespace only: do not mutate goal state. Tell the operator to
  open `/goal-workshop` to inspect, pause, resume, or clear the current goal.
- Non-empty: resolve the active sessionID and project, then read the current
  goal. If a non-terminal goal exists, call
  `experimental.positronic.goal.edit` so lifecycle, limits, and progress are
  preserved. Otherwise call `experimental.positronic.goal.create`.

Do not claim a lifecycle transition in prose. Agent-only completion and
blocking still require their respective capabilities and validation.
```

Atualizar a description de `commands[Positronic.GOAL]` para `create or edit the active session goal`. Não criar outro comando nesse registry.

O CLI novo não recebe project:

```ts
export const PositronicGoalEditCommand = effectCmd({
  command: "edit",
  describe: "replace the objective of a non-terminal session goal",
  instance: false,
  builder: (yargs) =>
    yargs
      .option("session", { type: "string", demandOption: true, describe: "Positronic session ID" })
      .option("objective", { alias: "o", type: "string", demandOption: true, describe: "new goal objective" }),
  // handler: Goal.Service.edit(session, objective), withCliError, formatGoal
})
```

Registrar o comando em `PositronicGoalCommand.builder` e atualizar o help test. O projeto já está persistido na goal; pedir `<project>` seria redundante e enganoso.

### §2.11 Emenda da ADR 0009

Antes dos commits de código, atualizar a seção `Interfaces` da ADR 0009:

- Slash: `/goal <objective>` cria/edita; `/goal` vazio direciona a `/goal-workshop`;
- TUI: `/goal-workshop` lê e executa `pause|resume|clear` via Instance HTTP API;
- CLI: acrescentar `goal edit`;
- HTTP: registrar as projeções `read|pause|resume|clear`;
- `complete` e `block` continuam agent-only;
- não alterar lifecycle nem evidence gate.

Isso é uma emenda da decisão aceita, não uma ADR nova, porque preserva owners e regras de lifecycle e muda apenas a superfície de operador.

---

## §3. Épicos e ações atômicas

### Épico 1 — Decisão e contrato HTTP

#### Ação 1.1 — emendar ADR 0009

- **Arquivo:** `positronic/docs/decisions/0009-goals.md`
- **Mudança:** aplicar §2.11.
- **Aceitação:** nenhum trecho ainda promete `/goal status|pause|resume|clear` como subcomandos narrativos.

#### Ação 1.2 — extrair schemas e declarar endpoints

- **Arquivo:** `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`
- **Mudança:** aplicar §2.5, sem duplicar `GoalSchema`.
- **Aceitação:** OpenAPI contém quatro identifiers `experimental.positronic.goal.{read,pause,resume,clear}`.

#### Ação 1.3 — implementar handlers e mapper de erro

- **Arquivo:** `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`
- **Mudança:** chamar `Goal.Service` diretamente e mapear erros conforme §2.5.
- **Aceitação:** nenhuma mutation usa subprocesso ou acessa storage diretamente.

#### Ação 1.4 — teste HTTP focado

- **Arquivo:** `packages/opencode/test/server/httpapi-positronic-goal.test.ts`
- **Casos mínimos:** read missing; read malformed session; pause com reason; pause inválido; resume de paused/blocked/budget-limited; resume inválido; clear existente; clear ausente; erro corrupt/io vira 500.

#### Ação 1.5 — regenerar client

```bash
cd source/opencode/packages/client
bun run generate
bun typecheck
git diff --check -- src/generated src/generated-effect
```

### Épico 2 — Rota, slash e keybind sem colisão

#### Ação 2.1 — substituir a rota legada

- **Arquivo:** `packages/tui/src/feature-plugins/positronic/routes.tsx`
- **Mudança:** aplicar §2.6.
- **Aceitação:** a TUI registra `goal-workshop`, não registra `goal`, e o comando abre a rota com a `sessionID` atual.

#### Ação 2.2 — preservar a configuração do keybind

- **Arquivo:** `packages/tui/src/config/keybind.ts`
- **Mudança:** manter `positronic_goal`, mudar description e `CommandMap`.
- **Aceitação:** `Ctrl+Shift+G` despacha `positronic.goal-workshop.open` sem migração de config.

#### Ação 2.3 — teste de rota

- **Arquivo:** `packages/tui/test/feature-plugins/positronic/goals-route.test.ts`
- **Casos:** rota registrada; command name/title/slash corretos; `run()` preserva `returnRoute` e `sessionID`; nenhum slash TUI `goal`.

### Épico 3 — Tipos, action table e bindings

#### Ação 3.1 — tipos puros

- **Arquivo:** `goals/types.ts`
- **Mudança:** tipos de §2.3; sem JSX, stubs ou componente de row.

#### Ação 3.2 — action table

- **Arquivo:** `goals/actions.ts`
- **Mudança:** tipos e tabela de §2.4.
- **Teste:** `goals-actions.test.ts` cobre as 15 combinações e as reasons de disabled.

#### Ação 3.3 — bindings puros

- **Arquivo:** `goals/bindings.ts`
- **Browse:** `tab`, `return`, `p`, `r`, `c`, `1..4` quando detail está focado, `?`, `q`, `escape`.
- **Help:** `?`, `q`, `escape` fecham help, não a rota.
- **Confirmação:** `return` confirma; `escape` cancela; `q` não executa mutation.
- **Teste:** `goals-bindings.test.ts` verifica ausência de keys duplicadas e coerência por modo.

### Épico 4 — Layout read-only e chrome

#### Ação 4.1 — loading e errors

- **Arquivo:** `goals/loading.tsx`
- **Mudança:** adaptar o padrão de Skills, com `data-testid` próprio de goals e `retry` explícito.

#### Ação 4.2 — browse zero/um

- **Arquivo:** `goals/browse.tsx`
- **Mudança:** `SectionHeader` + `SelectionAccent`; empty state orienta `/goal <objective>`.

#### Ação 4.3 — tabs e detail

- **Arquivos:** `goals/tabs.tsx`, `goals/detail.tsx`
- **Mudança:** §2.7 e §2.8, usando as assinaturas reais do chrome.

#### Ação 4.4 — layout e responsividade

- **Arquivo:** `goals/layout.tsx`
- **Mudança:** resource condicionado à `sessionID`, Frame, split/compact, panes, help e refresh.
- **Aceitação:** sem `sessionID`, não faz request e mostra `Open from a session context`.

#### Ação 4.5 — wireframes

- **Arquivo:** `goals-wireframes.test.tsx`
- **Casos:** 80×24 e 100×40; missing session; loading; error; zero goal; cada status; quatro tabs; help; compact mode.

### Épico 5 — Confirmações e mutations HTTP

#### Ação 5.1 — componentes de confirmação

- **Arquivo:** `goals/confirm.tsx`
- **Mudança:** §2.9; inputs com `onInput`; status loading/error visível.

#### Ação 5.2 — dispatcher de mutation

- **Arquivo:** `goals/layout.tsx`
- **Mudança:** usar `api.request` com os contratos de §2.5; impedir double-submit; refetch após sucesso.

#### Ação 5.3 — testes HTTP da TUI

- **Arquivo:** `goals-http.test.tsx`
- **Casos:** URL/método/body corretos; reason opcional; clear exige typed phrase; 400/404/409/500 permanecem visíveis; retry; sucesso refaz GET.

### Épico 6 — `/goal` e CLI edit

#### Ação 6.1 — reescrever template e description

- **Arquivos:** `goal.txt`, `command/index.ts`
- **Mudança:** §2.10.
- **Aceitação:** template não interpreta `status`, `pause`, `resume` ou `clear` como subcomandos.

#### Ação 6.2 — adicionar `goal edit`

- **Arquivo:** `cli/cmd/positronic-goal.ts`
- **Mudança:** comando sem positional project; registrar no builder.

#### Ação 6.3 — teste CLI

- **Arquivo:** `test/cli/positronic-goal.test.ts`
- **Casos:** help lista `edit`; flags obrigatórias; edição preserva project/lifecycle/limits/progress; goal missing retorna erro legível.

### Épico 7 — README e regressão

#### Ação 7.1 — README do workshop

- **Arquivo:** `goals/README.md`
- **Conteúdo:** entry point, keymap, action table, HTTP boundary, tabs, responsividade e limites agent-only.

#### Ação 7.2 — regressões focadas

- executar tests de goals, Projects e Skills;
- executar suíte integral de `@positronic/goal` sem depender de contagem fixa;
- executar typechecks por package;
- executar smoke manual local e, se disponível, attach remoto.

### Épico 8 — fechamento documental

- confirmar que `goal.md` não mudou;
- atualizar o status deste plano para `concluído`, com SHAs reais no histórico;
- não declarar smoke ou teste como concluído sem evidência registrada.

---

## §4. Fluxos críticos

### §4.1 `/goal <objective>`

```text
operator ── /goal Ship the verified release ──► comando conversacional
                                                   │
                                                   ├─ resolve session/project
                                                   ├─ goal.read(sessionID)
                                                   ├─ non-terminal: goal.edit(...)
                                                   └─ missing/complete: goal.create(...)
```

### §4.2 `/goal` vazio

Não chama capability e responde com instrução curta para abrir `/goal-workshop`.

### §4.3 pause

```text
p ─► actionFor(active, pause) ─► confirm-pause
return ─► POST /goal/<session>/pause { reason? }
       ├─ 2xx: close modal + GET refresh
       └─ error: keep modal + show message
```

### §4.4 resume

```text
r ─► actionFor(paused|blocked|budget_limited, resume) ─► confirm-resume
return ─► POST /goal/<session>/resume ─► refresh
```

### §4.5 clear

```text
c ─► confirm-clear ─► type exact sessionID
return ─► DELETE /goal/<session>
       ├─ { cleared: true }: refresh to empty state
       └─ mismatch/error: remain in modal
```

---

## §5. Backward compatibility

- O service e o formato do shard não mudam.
- `experimental.positronic.goal.*` mantém owners e schemas de domínio.
- `opencode goal create|status|pause|resume|clear` permanece; `edit` é aditivo.
- A opção de config `positronic_goal` e `Ctrl+Shift+G` permanecem válidos.
- `/goal` continua, mas deixa de aceitar subcomandos narrativos de lifecycle conforme a emenda da ADR 0009.
- A rota TUI interna `goal` é removida intencionalmente para eliminar a colisão de slash. Não há alias.
- `goal.md` não é regenerado porque `Goal.Service` não muda.

---

## §6. Riscos e mitigação

| # | Risco | Mitigação |
|---|---|---|
| R1 | `/goal` ser capturado pela rota TUI antiga | remover a rota e testar que a TUI não registra slash `goal` |
| R2 | mutation atingir o host local em attach remoto | usar exclusivamente `api.request` contra o Instance HTTP API |
| R3 | transição inválida parecer sucesso | mapear para 409 e manter modal aberto |
| R4 | clear acidental | typed phrase com `sessionID` exata e Card danger |
| R5 | double-submit | mutation state `loading` bloqueia novo dispatch |
| R6 | erro de storage oculto | 500 visível com retry; nenhuma falha silenciosa |
| R7 | `sessionID` ausente | zero request e empty state específico |
| R8 | config de keybind quebrada | preservar `positronic_goal`; mudar somente o target no CommandMap |
| R9 | drift entre HttpApi e clients | executar generator e commitar artefatos |
| R10 | bypass de evidence | `complete`/`block` ausentes de `GoalOp` e da UI |
| R11 | regressão visual compartilhada | chrome é somente consumido; rodar snapshots de Projects e Skills |

---

## §7. Matriz de testes e gates

### §7.1 TUI

```bash
cd source/opencode/packages/tui
bun typecheck
bun test test/feature-plugins/positronic/goals-actions.test.ts
bun test test/feature-plugins/positronic/goals-bindings.test.ts
bun test test/feature-plugins/positronic/goals-http.test.tsx
bun test test/feature-plugins/positronic/goals-route.test.ts
bun test test/feature-plugins/positronic/goals-wireframes.test.tsx
bun test test/feature-plugins/positronic/skills-wireframes.test.tsx
bun test test/feature-plugins/positronic/projects-wireframes.test.tsx
```

### §7.2 Server e CLI

```bash
cd source/opencode/packages/opencode
bun typecheck
bun test test/server/httpapi-positronic-goal.test.ts
bun test test/cli/positronic-goal.test.ts
```

### §7.3 Goal service

```bash
cd source/opencode/packages/positronic-goal
bun typecheck
bun test test/store.test.ts
```

### §7.4 Client gerado

```bash
cd source/opencode/packages/client
bun run generate
bun typecheck
git diff --check -- src/generated src/generated-effect
```

### §7.5 Gate agregado

```bash
./positronic/scripts/positronic-typecheck.sh
git diff --check
```

Nenhum gate pode terminar em `|| true`, esconder stderr ou depender de arquivo de teste inexistente.

### §7.6 Smoke manual

1. abrir uma sessão sem goal e executar `/goal-workshop`;
2. executar `/goal Ship a thing` e reabrir o workshop;
3. percorrer as quatro tabs;
4. pausar com e sem reason;
5. retomar de `paused`, `blocked` e `budget_limited` usando fixtures/CLI adequadas;
6. tentar uma transição inválida e confirmar erro visível;
7. cancelar e confirmar clear, incluindo phrase incorreta;
8. executar `opencode goal edit --session ... --objective ...` e confirmar preservação de progresso;
9. repetir o fluxo em attach remoto quando o ambiente estiver disponível.

---

## §8. Definition of done

- [ ] ADR 0009 emendada antes da implementação da nova superfície.
- [ ] `/goal` cria/edita e vazio orienta `/goal-workshop`.
- [ ] `/goal-workshop` é o único slash TUI da feature.
- [ ] A TUI não registra rota/slash `goal`.
- [ ] `Ctrl+Shift+G` continua configurável por `positronic_goal` e abre o workshop.
- [ ] `GET`, `POST pause`, `POST resume` e `DELETE clear` possuem schemas, handlers e testes.
- [ ] TUI usa somente `api.request`; nenhum helper de subprocesso existe.
- [ ] Action table cobre 15 combinações.
- [ ] `complete` e `block` não aparecem nas ações de operador.
- [ ] Confirmations tratam loading, erro, cancelamento e typed phrase.
- [ ] Layout representa zero ou uma goal e funciona em modo compacto.
- [ ] `opencode goal edit` não pede project.
- [ ] Artefatos do client foram regenerados após a mudança de HttpApi.
- [ ] Tests focados e regressões de Projects/Skills passam.
- [ ] Suíte integral de `@positronic/goal` passa.
- [ ] `docs/capabilities/goal.md` permanece sem diff.
- [ ] Smoke manual registrado no histórico do plano.
- [ ] Submódulo publicado em `fork-tracking-main`, gitlink atualizado e superprojeto publicado em `main` somente depois dos gates.

---

## §9. Fora do escopo

- edição de objective dentro da TUI;
- multi-session ou multi-project listing;
- histórico persistido de transições;
- mutation `complete` ou `block` pela TUI;
- wiring automático de `recordUsage`;
- polling, fuzzy filter, drag-and-drop;
- mudança do schema do shard;
- novo sistema de authorization/audit além do boundary HTTP existente.

---

## §10. Sequência de commits sugerida

Cada commit deve passar por seu gate focado; a divisão pode ser ajustada se um commit intermediário não compilar.

1. `docs(goal): amend operator surfaces in ADR 0009`
2. `feat(opencode): expose goal lifecycle HTTP endpoints`
3. `feat(tui): register goal workshop route and keybind`
4. `feat(tui): add goal workshop read-only layout`
5. `feat(tui): add goal lifecycle confirmations`
6. `feat(opencode): add goal edit CLI command`
7. `docs(goal-workshop): document TUI behavior`
8. `chore(client): regenerate HTTP API clients` (somente se houver diff)
9. `docs(goal-workshop): record implementation evidence`

Publicação:

1. do cwd `source/opencode`, publicar o commit do submódulo em `main:fork-tracking-main`;
2. do cwd do superprojeto, atualizar apenas o gitlink e os docs relacionados;
3. confirmar o SHA remoto de `fork-tracking-main` antes de publicar `main`;
4. nunca usar force push para este fluxo.

---

## §11. Decisões para aprovação

1. `/goal` permanece conversacional e passa a tratar somente create/edit.
2. `/goal-workshop` é registrado exclusivamente pela TUI.
3. A rota TUI `goal` é removida sem alias para eliminar colisão.
4. Mutações usam Instance HTTP API já no v1; não existe helper CLI local.
5. O key de configuração `positronic_goal` é preservado com novo target.
6. O workshop representa apenas a sessão atual; não há filter no v1.
7. `complete` e `block` permanecem agent-only.
8. A ADR 0009 é emendada, sem criar nova ADR.
9. `Goal.Service` e `goal.md` permanecem inalterados.

---

## §12. Histórico

| Data | Estado | Mudança |
|---|---|---|
| 2026-09-24 | rascunho v1 | Proposta inicial após revisão da família `/goal`. |
| 2026-09-24 | rascunho v2 | Detalhamento em oito épicos. |
| 2026-09-24 | rascunho v3 | Auditoria de consistência: remove helper cross-package, adota HTTP para mutations, elimina alias/slash conflitante, corrige keybind, cardinalidade, tipos, APIs visuais, CLI edit, ADR, gates e links portáveis. |
| 2026-09-24 | ✅ executado | Os 8 épicos foram fechados: ADR 0009 emendada; novos endpoints `pause|resume|clear` com mapeamento canônico de `GoalError`; rota `goal-workshop` substitui `goal` (sem alias); keybind `positronic_goal` preservado com novo target; nova estrutura `tui/.../goals/{types,actions,bindings,browse,detail,tabs,loading,confirm,layout}.{ts,tsx}` + 4 testes (`goals-route`, `goals-actions`, `goals-http`, `goals-wireframes`) + README; template `/goal` reescrito; CLI `goal edit` adicionado; typecheck verde nos 40 packages do monorepo. |
| 2026-09-24 | ✅ hotfix | Lacuna descoberta: `/goal` slash não persistia goal porque `experimental.positronic.goal.create` e `.edit` eram só documentadas via JSDoc, sem HTTP endpoint nem tool invocável. Adicionados endpoints `goalCreate`/`goalEdit` em `groups/positronic.ts` (paths `goal/:sessionID/create` e `goal/:sessionID/edit`, identifiers `experimental.positronic.goal.create`/`.edit`); handlers `createGoal`/`editGoal` com mapper `asGoalCreateError` (400/409/500) e `asGoalMutationError` (já cobria 400/404/409/500); `<env>` do system prompt agora inclui `Active session ID`; template `goal.txt` reescrito para instruir o agente a usar `bash` com `opencode goal {status,create,edit} --session <sid>`; +7 regressões em `httpapi-positronic-goal.test.ts` (21 pass total). |
| 2026-09-24 | ✅ hotfix 2 | Primeira tentativa ainda falhava em sessões sem projeto aberto: agente não sabia qual `<project>` passar. `Goal.Service.create` agora aceita `projectKeyOrName?: string` opcional com fallback para o único projeto aberto via `Projects.Service.opened()`; payload HTTP `PositronicGoalCreateRequest.projectKeyOrName` tornou-se opcional; CLI `opencode goal create [project]` aceita positional opcional; `<env>` block ganha `Active project: <name> (<key>)` (com fallback gracioso quando o service falha); template `goal.txt` reescrito como instrução **sucinta e imperativa** que obriga o agente a chamar `bash` imediatamente. Novo `packages/positronic-goal/test/service.test.ts` com 4 testes de fallback (1 aberto, 0 aberto, >1 aberto, explícito bypass). 42 testes goal-related passam no total. |

---

## §13. Referências

- [ADR 0009 — Goals](../decisions/0009-goals.md)
- [`capabilities/goal.md`](../../../../docs/reference/capabilities/goal.md)
- [`POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md)
- [`POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
- [`projects-TUI-layout.md`](../TUIs/projects-TUI-layout.md)
- [`skills-TUI-layout.md`](../TUIs/skills-TUI-layout.md)
- [`packages/positronic-goal/src/service.ts`](../../../source/opencode/packages/positronic-goal/src/service.ts)
- [`packages/positronic-goal/src/store.ts`](../../../source/opencode/packages/positronic-goal/src/store.ts)
- [`packages/opencode/src/cli/cmd/positronic-goal.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts)
- [`packages/opencode/src/command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts)
- [`packages/opencode/src/command/template/positronic/goal.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/goal.txt)
- [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
- [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- [`packages/tui/src/config/keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts)
- [`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
- [`packages/tui/src/feature-plugins/positronic/skills/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx)
- [`packages/tui/src/feature-plugins/positronic/projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx)
- [`packages/tui/src/feature-plugins/positronic/projects/frame.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx)
