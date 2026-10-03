# POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN

> **Status:** Proposto — aguarda aprovação.
> **Date:** 2026-10-03
> **Owner:** `@positronic/schedule` + `@positronic/heartbeat` + `packages/opencode` + `@opencode-ai/tui`
> **Capability namespaces:**
> `experimental.positronic.schedule.*` (estende),
> `experimental.positronic.heartbeat.session.*` (inalterado).
> **ADRs vigentes:**
> [0003 — Server mode](../decisions/0003-server-mode.md),
> [0010 — Schedules](../decisions/0010-schedules.md),
> [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
> [0019 — Heartbeat](../decisions/0019-heartbeat.md).
> **Capability documents:**
> [`schedule.md`](../capabilities/schedule.md),
> [`heartbeat.md`](../capabilities/heartbeat.md).
> **Planos irmãos:**
> [`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md),
> [`POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md),
> [`POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md).

---

## §0. Decisão executiva

A rota TUI atual `schedule-workshop` é um `Frame` mínimo: apenas lê
`GET /experimental/positronic/schedule` e imprime uma linha por schedule.
Não existe HTTP para `create`/`get`/`pause`/`resume`/`delete`/`history` — a
gestão só é possível por CLI local —, não há UI de criação, edição ou
exclusão, e a rota dedicada de heartbeat (`heartbeat-monitor`) está isolada
em uma paleta separada mesmo sendo uma capability irmã.

Este plano entrega uma única TUI `/schedule-workshop` com **duas abas**
(`Schedules` e `Heartbeats`) que cobre CRUD completo de schedules e a gestão
do heartbeat da sessão atual, reaproveitando o esqueleto visual do
`skill-workshop` (split-pane responsivo, modo transitório para confirmações
e editor externo).

### §0.1 Superfícies finais

| Superfície | Entrada |
|---|---|
| Slash conversacional | `/schedule` permanece como alias de `/schedule-list` (sem mudança). **Novo**: `/schedule-workshop` é o slash conversacional que **orienta** o operador a abrir a TUI (mesmo padrão de `/projects-navigator` em `projects-navigator.txt`). `/schedule-add`, `/schedule-list`, `/schedule-pause` permanecem inalterados. |
| TUI | rota `/schedule-workshop`, palette `Open Schedule Workshop`, keybind `Ctrl+Shift+S`. Abas internas: `Schedules` (lista global) e `Heartbeats` (sessão ativa). |
| HTTP (novo) | `POST/GET/DELETE` em `/experimental/positronic/schedule[/:name[/pause\|/resume\|/runs]]`. |
| CLI | inalterado (`schedule {add,list,pause,resume,delete,history}`); continua sendo a única forma de criar/editar a partir de automações. |
| Heartbeat | inalterado. `/heartbeat-monitor` continua sendo a forma dedicada e a única porta do slash conversacional `/heartbeat`. |

### §0.2 Correções aplicadas nesta revisão

Esta revisão endereça as seguintes premissas incorretas do rascunho inicial:

1. **Slash "abre TUI"**: a primeira versão propunha alterar `schedule.txt`
   para abrir a TUI. O padrão do repositório (ver
   [`projects-navigator.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/projects-navigator.txt))
   é **não**: slash conversacionais só orientam o operador a abrir a TUI
   via keybind/palette. O correto é **adicionar** um novo template
   `schedule-workshop.txt` e **manter** `schedule.txt` como alias
   conversacional.
2. **Binding quebrado**:
   [`routes.tsx#L206`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L206)
   referencia `positronic.schedule.open`, mas o command name gerado em
   [`L170`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L170)
   é `positronic.schedule-workshop.open`. `Ctrl+Shift+S` está silenciosamente
   sem binding. SW0 corrige sem esperar o restante do plano.
3. **TUI minimalista**: o `Frame` em
   [`routes.tsx#L86-103`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L86-L103)
   não tem tabs, pane, modo, bindings, help, filter ou ações. A aba
   `Schedules` deve herdar todos esses blocos do `skill-workshop`.
4. **Heartbeat órfão**: o heartbeat tem UI mínima e dedicada, mas convém
   mantê-la **dentro** da mesma TUI como segundo tab. Não remover a rota
   `heartbeat-monitor` nem o keybind `Ctrl+Shift+H`.
5. **HTTP incompleto**: [`groups/positronic.ts#L30`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts#L30)
   e [`handlers/positronic.ts#L593-615`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L593-L615)
   declaram apenas `GET /experimental/positronic/schedule`. CRUD completo
   exige `POST`, `GET :name`, `POST .../pause`, `POST .../resume`,
   `DELETE :name`, `GET .../runs`. Os métodos do `Schedule.Service` já
   existem; este plano adiciona apenas o transporte HTTP.
6. **Telemetry fantasma**: o `create` no service já passa pela policy
   (`policy-decision.ts` da ADR 0010), mas a TUI atual ignora esse caminho
   ao não oferecer mutação. A TUI nova deve continuar usando HTTP e nunca
   spawnar o CLI local — mesmo motivo já documentado no plano de Goal
   Workshop.
7. **Sub-tab `frontmatter` sem dados**: o rascunho propunha `frontmatter`
   como sub-tab de detalhe. O HTTP não expõe o Markdown bruto e o
   `ScheduleSummarySchema` carrega apenas os campos do `Schedule`. A
   estrutura correta é `definition | prompt | runs` (sem frontmatter).

---

## §1. Baseline confirmado no checkout

| Área | Estado real | Implicação |
|---|---|---|
| Schedule.Service | expõe `create`, `get`, `list`, `pause`, `resume`, `delete`, `due`, `claimDue`, `completeRun`, `history` em [`service.ts`](../../../source/opencode/packages/positronic-schedule/src/service.ts#L8-L141) | Toda mutação e leitura possíveis; a UI só precisa de HTTP. |
| Schedule.Store | Markdown em `$POSITRONIC_HOME/schedules/<name>.md` + `schedules.sqlite`; frontmatter YAML + body com prompt | Idempotência, paths e slug validation já cobertos pelos testes existentes. |
| HTTP atual | apenas `GET /experimental/positronic/schedule` em [`groups/positronic.ts#L30`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts#L30) e [`handlers/positronic.ts#L593-615`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L593-L615) | CRUD UI exige 6 endpoints novos. |
| TUI atual | `Frame` minimalista em [`routes.tsx#L86-103`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L86-L103) | Precisa de reescrita completa seguindo o template `skill-workshop`. |
| Heartbeat layout | já existe em [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx) com 5 ações (set/pause/resume/clear/refresh) | Reaproveitar como segundo tab sem duplicar a implementação. |
| Slash conversacional | `/schedule`, `/schedule-add`, `/schedule-list`, `/schedule-pause` registrados em [`command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts#L23-L26,L87-L90) | Manter como estão. **Adicionar** `/schedule-workshop` no enum + template. |
| Keybind | `positronic_schedule: "positronic.schedule-workshop.open"` em [`keybind.ts#L232`](../../../source/opencode/packages/tui/src/config/keybind.ts#L232) | Já mapeia para o command name correto; corrigir binding em `routes.tsx` (SW0). |
| Padrão de slash→TUI | [`projects-navigator.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/projects-navigator.txt) | Slash apenas **orienta** o operador; não invoca rota. Usar este modelo para `schedule-workshop.txt`. |
| Chrome compartilhado | `Card`, `StatusBadge`, `KeyChip`, `SectionHeader`, `SelectionAccent` em [`projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx) | Reusar sem estender. |
| Rota dedicada heartbeat | `/heartbeat-monitor`, palette `Open Heartbeat Monitor`, `Ctrl+Shift+H` | Preservar; apenas linkar pelo tab novo. |
| `params.sessionID` | vem de `api.route.current.params` | Tab Heartbeats lê o mesmo `sessionID` que a rota dedicada. |

Antes de implementar, ler também:

- [`positronic-schedule/src/schema.ts`](../../../source/opencode/packages/positronic-schedule/src/schema.ts)
  e [`store.ts`](../../../source/opencode/packages/positronic-schedule/src/store.ts);
- [`positronic-heartbeat/src/schema.ts`](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts)
  e [`positronic-heartbeat/src/service.ts`](../../../source/opencode/packages/positronic-heartbeat/src/service.ts);
- [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
  e [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts);
- [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx),
  [`keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts)
  e [`projects/frame.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx);
- `skills/{layout,tabs,bindings,confirm,loading,browse,detail,edit,actions,reconcile,filter}.tsx`
  para o template visual e de estado;
- [`positronic-schedule/policy-decision.ts`](../../../source/opencode/packages/positronic-schedule/src/policy-decision.ts)
  para a autorização do `create`.

---

## §2. Arquitetura do v1

### §2.1 Limites entre packages

```text
@positronic/schedule               (inalterado)
  schema, paths, store, service, policy-decision
  não importa módulos de packages/opencode

@positronic/heartbeat              (inalterado)
  schema, paths, store, service, runner

packages/opencode
  groups/positronic.ts             adiciona 6 endpoints
  handlers/positronic.ts           implementa create/get/pause/resume/delete/runs
  command/index.ts                 registra Positronic.SCHEDULE_WORKSHOP
  command/template/positronic/schedule-workshop.txt   novo (orienta abrir TUI)

packages/tui
  feature-plugins/positronic/schedules/   nova feature
  feature-plugins/positronic/heartbeat/   reuso como tab interno
  feature-plugins/positronic/routes.tsx   SW0 corrige binding; SW2 pluga layout
  feature-plugins/positronic/keybind.ts   sem mudança
```

### §2.2 Layout geral da TUI

```text
┌─ < Frame: Schedule Workshop › <tab> > ──────────── [? help · esc close] ─┐
│  1 SCHEDULES    2 HEARTBEATS                                          │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│   <Pane list>          │   <Pane detail>                              │
│   - lista filtrada     │   - sub-tabs (definition / prompt / runs)    │
│   - selectedIndex      │   - actions (pause/resume/edit/delete)       │
│   - groupBy: kind      │   - status badge                             │
│                        │                                              │
├───────────────────────────────────────────────────────────────────────┤
│ status │ hint │ keymap                                                │
└───────────────────────────────────────────────────────────────────────┘
```

A aba `Heartbeats` substitui o painel direito pelo `<HeartbeatLayout>`
existente, recebendo `api` e o `sessionID` da rota. A navegação por pane
(list/detail) só faz sentido em `Schedules`.

### §2.3 Máquina de estados

```text
activeTab    = "schedules" | "heartbeats"
pane         = "list" | "detail"          (apenas em Schedules)
mode         = "browse" | "filter" | "help" | "confirm-typed-phrase"
             | "confirm-delete"
             | "edit"
detailTab    = "definition" | "prompt" | "runs"   (apenas Schedules)
```

`mode` é exclusivo: nunca descreve tab ou pane. Reaproveita exatamente o
shape de [`skills/types.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/types.ts).

### §2.4 Provenance e segurança

- Toda mutação passa por `TuiPluginApi.request`, atingindo o servidor ao
  qual a TUI está conectada. **Nunca** executar `opencode schedule ...` via
  `Bun.spawn` na TUI; isso seria o erro documentado em §0.2 ponto 6.
- O token de confirmação de delete é tipado (`type "delete <SCHEDULE_NAME>"`),
  mesmo formato do Goal Workshop.
- O `$EDITOR` segue o helper `spawnSkillEditor` em
  [`skills/edit.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/edit.tsx);
  o conteúdo editado é persistido como `content` em um payload
  `{ name, kind, trigger, prompt, cron?, intervalMs?, runAt?, projectKey?, projectPath?, sessionID?, skill? }` enviado
  via `POST /experimental/positronic/schedule`.
- A política de autorização do `create` continua sendo a do
  `policy-decision.ts` (ADR 0010). A TUI apenas delega.

---

## §3. Contratos

### §3.1 HTTP

| Método | Path | Identifier | Payload | Resposta |
|---|---|---|---|---|
| `POST` | `/experimental/positronic/schedule` | `.create` | `ScheduleCreateRequest` | `ScheduleWithNextRun` |
| `GET` | `/experimental/positronic/schedule/:name` | `.get` | — | `ScheduleWithNextRun` |
| `POST` | `/experimental/positronic/schedule/:name/pause` | `.pause` | — | `ScheduleWithNextRun` |
| `POST` | `/experimental/positronic/schedule/:name/resume` | `.resume` | — | `ScheduleWithNextRun` |
| `DELETE` | `/experimental/positronic/schedule/:name` | `.delete` | — | `ScheduleDeleteResponse` |
| `GET` | `/experimental/positronic/schedule/:name/runs` | `.history` | query `?limit=N` | `ScheduleHistoryResponse` |

`ScheduleCreateRequest` aceita o mesmo `CreateInput` de
[`schema.ts`](../../../source/opencode/packages/positronic-schedule/src/schema.ts#L44-L56),
incluindo `projectKey`, `projectPath` e `sessionID` opcionais. Quando
`sessionID` for fornecido, o handler valida com `Session.Service`. Quando
`projectKey` for fornecido, valida com `Projects.Service`. O servidor
retorna `400 Bad Request` para combinações inválidas (ex.: mais de um
modo de timing, `cron` malformado).

`ScheduleDeleteResponse` retorna `{ name, deletedAt: string }`, mesmo
shape dos `SkillDeleteResponse` já existentes.

`ScheduleHistoryResponse` retorna `{ runs: ScheduleRun[] }`, derivado do
`readonly ScheduleRun[]` retornado por `Schedule.Service.history`.

### §3.2 Mapeamento de erros

`asScheduleError` em
[`handlers/positronic.ts#L228`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L228-L246)
já cobre todas as `reason`s de `ScheduleError` (`invalid-input`,
`invalid-cron`, `corrupt-definition`, `missing`, `not-due`,
`already-exists`, `io`). Reaproveitar sem criar novo.

### §3.3 Slash conversacional

**Manter** `schedule.txt` (alias de `schedule-list`) **sem mudança**.
**Criar** `schedule-workshop.txt` no padrão de
[`projects-navigator.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/projects-navigator.txt):

```text
/schedule-workshop

Canonical entry point to the Positronic Schedule Workshop TUI — a split-pane
terminal UI that combines schedule CRUD with the session's heartbeat monitor.
Implemented in Solid + OpenTUI and registered at the route
`schedule-workshop` with slashName `schedule-workshop`.

The operator invoked the `/schedule-workshop` slash command. This command
does NOT take arguments; if `$ARGUMENTS` is non-empty, surface it as an
error and explain that `/schedule-workshop` accepts no flags.

Because slash commands in this agent cannot directly invoke a TUI route,
the agent should reply with a one-line confirmation and suggest the
operator open the TUI through one of:

- the keybind bound to `positronic.schedule-workshop.open` (default is
  Ctrl+Shift+S, configurable in `~/.config/opencode/keybinds.json` under
  the `positronic.routes` group),
- or the slash command palette entry "Positronic: Open Schedule Workshop".

For in-agent markdown listing, prefer `/schedule-list`. For mutations
from the agent loop, prefer `/schedule-add` or `/schedule-pause`.
```

Registrar no enum e no command registry:

```ts
// command/index.ts
SCHEDULE_WORKSHOP: "schedule-workshop",

// command/template imports
import PROMPT_POSITRONIC_SCHEDULE_WORKSHOP from "./template/positronic/schedule-workshop.txt"

// registration
commands[Positronic.SCHEDULE_WORKSHOP] = {
  name: Positronic.SCHEDULE_WORKSHOP,
  description: "open schedule workshop TUI",
  source: "command",
  template: PROMPT_POSITRONIC_SCHEDULE_WORKSHOP,
  hints: hints(PROMPT_POSITRONIC_SCHEDULE_WORKSHOP),
}
```

`schedule-list.txt`, `schedule-add.txt` e `schedule-pause.txt` permanecem
inalterados.

### §3.4 TUI

`ScheduleWorkshopLayout` (em `packages/tui/src/feature-plugins/positronic/schedules/layout.tsx`)
recebe `api: TuiPluginApi`, lê `sessionID` do `params` da rota para a aba
`Heartbeats` e expõe:

- listagem `GET /experimental/positronic/schedule`;
- criação via dialog `$EDITOR` → `POST /experimental/positronic/schedule`;
- edição de prompt via `$EDITOR` → `POST /experimental/positronic/schedule`
  com `name` + campos alterados (substitui a definition existente);
- `POST .../pause` e `POST .../resume` para mutações leves;
- `DELETE /experimental/positronic/schedule/:name` após typed-phrase;
- `GET /experimental/positronic/schedule/:name/runs` para a sub-tab `runs`;
- aba `Heartbeats` delega para `<HeartbeatLayout api={api} />`.

---

## §4. Estrutura de arquivos

```text
source/opencode/packages/tui/src/feature-plugins/positronic/
├── routes.tsx                       (corrige binding + pluga ScheduleWorkshopLayout)
├── schedules/                       (novo)
│   ├── api.ts
│   ├── types.ts
│   ├── tabs.tsx
│   ├── browse.tsx
│   ├── detail.tsx
│   ├── edit.tsx
│   ├── confirm.tsx
│   ├── bindings.tsx
│   ├── loading.tsx
│   ├── reconcile.ts
│   ├── actions.ts
│   ├── presentation.ts
│   └── layout.tsx
├── heartbeat/                       (inalterado; exporta HeartbeatLayout)
└── ...

source/opencode/packages/opencode/src/
├── command/index.ts                 (adiciona SCHEDULE_WORKSHOP enum + registro)
├── command/template/positronic/schedule-workshop.txt   novo
└── server/routes/instance/httpapi/
    ├── groups/positronic.ts                   (6 endpoints novos)
    └── handlers/positronic.ts                 (6 handlers novos)

source/opencode/packages/opencode/test/
└── server/httpapi-positronic-schedule.test.ts (novo)
```

---

## §5. Plano incremental

### SW0 — Bug fix imediato (binding)

- Corrigir `routes.tsx#L206`: `positronic.schedule.open` → `positronic.schedule-workshop.open`.
- Rodar `tsgo --noEmit` no pacote `tui`.
- Não fazer commit até SW4 (juntamos com os outros ajustes).

**Saída:** `Ctrl+Shift+S` realmente abre a TUI.

### SW1 — HTTP de schedules

- 6 endpoints novos em `groups/positronic.ts` com schemas
  `ScheduleCreateRequest`, `ScheduleGetResponse` (`ScheduleWithNextRun`),
  `ScheduleDeleteResponse`, `ScheduleHistoryResponse`.
- 6 handlers novos em `handlers/positronic.ts` chamando `Schedule.Service`
  com mapeamento `asScheduleError`.
- Cobertura em `test/server/httpapi-positronic-schedule.test.ts`:
  - `POST /schedule` 400 (kind ausente, cron inválido), 201 (cron), 409 (already-exists);
  - `GET /schedule/:name` 200, 404;
  - `POST /schedule/:name/pause` 200, 404;
  - `POST /schedule/:name/resume` 200, 404;
  - `DELETE /schedule/:name` 200 idempotente, 404;
  - `GET /schedule/:name/runs` 200 vazio, 200 com runs.
- Reexecutar `./positronic/scripts/positronic-typecheck.sh`.

**Saída:** toda mutação e leitura possíveis pelo HTTP autenticado.

### SW2 — Feature plugin Schedules

- Criar `schedules/{api,types,tabs,browse,detail,edit,confirm,bindings,loading,reconcile,actions,presentation,layout}.tsx`.
- Reusar chrome compartilhado de `projects/chrome.tsx`.
- Implementar `ScheduleTabs` com `["schedules", "heartbeats"] as const`.
- Implementar `useScheduleBindings` análogo a `useSkillsBindings`.
- Sub-tabs de detalhe: `definition` (campos do `Schedule`) | `prompt`
  (corpo Markdown) | `runs` (`GET /schedule/:name/runs`).
- Substituir `ScheduleView` em `routes.tsx#L86-103` por
  `<ScheduleWorkshopLayout api={api} />`.

**Saída:** aba `Schedules` totalmente funcional.

### SW3 — Heartbeat embutido

- No `ScheduleWorkshopLayout`, ramo `activeTab === "heartbeats"` renderiza
  `<HeartbeatLayout api={api} />`.
- A rota dedicada `/heartbeat-monitor` permanece inalterada.
- Garantir fallback "Open from a session context" quando `params.sessionID`
  for ausente (mesmo padrão do Goal Workshop).

**Saída:** a TUI única cobre os dois domínios sem colidir com rotas dedicadas.

### SW4 — Slash, docs e validação final

- Registrar `Positronic.SCHEDULE_WORKSHOP` no `command/index.ts`.
- Criar `schedule-workshop.txt` no padrão de `projects-navigator.txt`.
- Atualizar `positronic/README.md` para listar `/schedule-workshop` como
  novo slash.
- Commitar SW0..SW4 como uma única série no submódulo, bump no superprojeto.
- Reexecutar `./positronic/scripts/positronic-typecheck.sh`.

**Saída:** fluxo documentado e validado.

---

## §6. Matriz mínima de verificação

| Camada | Evidência |
|---|---|
| HTTP schedules | 6 endpoints com 200/201/400/404/409 cobertos em `httpapi-positronic-schedule.test.ts` |
| Authn/Authz | Handlers herdam middleware `InstanceContextMiddleware` + `WorkspaceRoutingMiddleware`; mesmos testes de autorização do grupo Positronic |
| TUI Schedules | Lista carrega, filtro funciona, edit abre `$EDITOR`, delete exige typed-phrase, pause/resume reflete no servidor após 2xx |
| TUI Heartbeats | Tab renderiza `HeartbeatLayout`; set/pause/resume/clear refletem na sessão; fallback sem sessão mostra "Open from a session context" |
| Navegação | `1/2` alterna entre `Schedules` e `Heartbeats`; `Tab` alterna `list/detail` em Schedules; `?` toggle help; `esc` fecha rota |
| Keybinds | `Ctrl+Shift+S` abre `/schedule-workshop`; `Ctrl+Shift+H` continua abrindo `/heartbeat-monitor` |
| Slash | `/schedule-workshop` é registrado e orienta o operador a abrir TUI; `/schedule-add`, `/schedule-list`, `/schedule-pause` continuam funcionando; `/schedule` permanece como alias de `/schedule-list` |
| Retention | Nenhuma mudança em `@positronic/schedule` ou `@positronic/heartbeat` |
| Typecheck | `positronic-typecheck.sh` passa nos 13 packages |
| Capability docs | `bun run docs:capabilities:check` passa |

Comandos de revisão previstos:

```bash
cd source/opencode/packages/opencode
bun test test/server/httpapi-positronic-schedule.test.ts

cd ../tui
bun test test/feature-plugins/positronic/schedule-workshop.test.tsx

cd ../..
bun run docs:capabilities
bun run docs:capabilities:check

cd ../../..
./positronic/scripts/positronic-typecheck.sh
```

Os testes nunca são executados da raiz de `source/opencode`.

---

## §7. Critérios de aceite

- [ ] `Ctrl+Shift+S` realmente abre a TUI (binding corrigido em SW0).
- [ ] `/schedule-workshop` é registrado como slash conversacional e
      apenas orienta o operador a abrir TUI via keybind/palette.
- [ ] `/schedule` permanece como alias conversacional de `/schedule-list`.
- [ ] Aba `Schedules` lista, edita (via `$EDITOR`), pausa, retoma, deleta
      schedules e mostra runs por HTTP.
- [ ] Delete exige typed-phrase e respeita o shape do Goal Workshop.
- [ ] Aba `Heartbeats` renderiza a UI atual do heartbeat para a sessão
      ativa e exibe fallback quando não há `sessionID`.
- [ ] `/heartbeat-monitor` permanece inalterado, com seu próprio slash e
      keybind.
- [ ] Nenhum endpoint novo expõe mutação sem autenticação; o grupo Positronic
      permanece sob `InstanceContextMiddleware` + `WorkspaceRoutingMiddleware`.
- [ ] Nenhuma mudança em `@positronic/schedule` ou `@positronic/heartbeat`.
- [ ] Capability docs geradas e verificadas; clients gerados sem diff.
- [ ] Testes focados passam nos package cwd documentados.
- [ ] Nenhuma tool nova é prometida; nenhuma feature de agent ou delivery
      é anunciada como pronta.

---

## §8. Riscos restantes

| Risco | Mitigação |
|---|---|
| Colisão de slash entre `/schedule` (conversacional) e `/schedule-workshop` (orienta TUI) | Ambos têm templates distintos com descrições claras; `schedule.txt` continua alias de `schedule-list`, `schedule-workshop.txt` é novo |
| Edição via `$EDITOR` em TUI sem `$EDITOR` configurado | Reaproveitar `spawnSkillEditor` que já retorna `no-editor` e exibe estado sem travar o painel |
| Mutação em servidor errado (modo remoto) | Toda chamada passa por `TuiPluginApi.request`; nada via CLI local |
| ADR 0010 desatualizada em relação à UI | A ADR 0010 descreve **entradas**; este plano adiciona a TUI como **superfície primária** sem alterar ADR. Documentar em `CHANGELOG` se houver |
| Regressão visual no split-pane abaixo de 80 colunas | Usar `goalsLayoutForWidth`/`skillsLayoutForWidth` como referência; modo compact mostra ou lista ou detalhe |
| Corrupção de schedule por edição concorrente | O service já usa compare-and-swap por `id` (não `revision` para schedules, mas o path é sobrescrito); UI deve exibir 409 sem loop e voltar a `browse` |
| Regressão do `Ctrl+Shift+S` por binding incorreto | SW0 corrige antes de qualquer outra mudança; typecheck local cobre |

---

## §9. Referências

- [ADR 0010 — Schedules](../decisions/0010-schedules.md)
- [ADR 0019 — Heartbeat](../decisions/0019-heartbeat.md)
- [`@positronic/schedule`](../../../source/opencode/packages/positronic-schedule/src/service.ts)
- [`@positronic/heartbeat`](../../../source/opencode/packages/positronic-heartbeat/src/service.ts)
- [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
- [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx)
- [`skills/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/layout.tsx)
- [`projects-navigator.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/projects-navigator.txt)
- [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
- [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- [POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md)
- [POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md)
- [POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)