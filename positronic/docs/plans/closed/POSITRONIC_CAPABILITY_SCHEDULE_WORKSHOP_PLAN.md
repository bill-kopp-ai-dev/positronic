# POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN

> **Status:** Implementado em 2026-10-03; aba Heartbeats posteriormente adaptada ao heartbeat global. Ver [plano global](./POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md).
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
> [`schedule.md`](../../../../docs/reference/capabilities/schedule.md),
> [`heartbeat.md`](../../../../docs/reference/capabilities/heartbeat.md).
> **Planos irmãos:**
> [`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md),
> [`POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md),
> [`POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md`](./POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md).

---

## §0. Decisão executiva

A rota TUI atual `schedule-workshop` é um `Frame` mínimo: apenas lê
`GET /experimental/positronic/schedule` e imprime uma linha por schedule.
Não existe HTTP para `create`/`get`/`update`/`pause`/`resume`/`delete`/`history`.
A gestão pelas superfícies existentes depende do CLI local ou da edição do
arquivo no servidor. Não há UI de criação, edição ou exclusão, e a rota
dedicada de heartbeat (`heartbeat-monitor`) aparece separadamente na paleta.

Este plano entrega a TUI `/schedule-workshop` com **duas abas**
(`Schedules` e `Heartbeats`). A primeira cobre criação, leitura, edição do
prompt, pausa, retomada, exclusão e histórico de schedules. A segunda mostra
e gerencia o heartbeat da sessão atual. O layout segue o `skill-workshop`
(dois painéis responsivos, confirmações e editor externo). A edição dos
demais campos da definição fica fora do v1; o operador ainda pode editar o
Markdown canônico no servidor.

### §0.1 Superfícies finais

| Superfície | Entrada |
|---|---|
| Slash conversacional | `/schedule` permanece como alias de `/schedule-list` (sem mudança). **Novo**: `/schedule-workshop` é o slash conversacional que **orienta** o operador a abrir a TUI (mesmo padrão de `/projects-navigator` em `projects-navigator.txt`). `/schedule-add`, `/schedule-list`, `/schedule-pause` permanecem inalterados. |
| TUI | rota `/schedule-workshop`, palette `Open Schedule Workshop`, keybind `Ctrl+Shift+S`. Abas internas: `Schedules` (lista global) e `Heartbeats` (sessão ativa). |
| HTTP (novo) | `POST /schedule`, `GET/PUT/DELETE /schedule/:name`, `POST /schedule/:name/{pause,resume}` e `GET /schedule/:name/runs`, todos sob `/experimental/positronic`. |
| CLI | inalterado (`schedule {add,list,pause,resume,delete,history}`); o CLI não tem comando de edição. |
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
5. **HTTP incompleto**: [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
   e [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
   declaram apenas `GET /experimental/positronic/schedule`. Além de seis
   operações HTTP novas, edição exige `Schedule.Service.updatePrompt` e um
   `PUT /schedule/:name`; `create` rejeita nomes existentes.
6. **Política de trigger**: `policy-decision.ts` só autoriza o trigger no
   dispatcher, quando o schedule dispara. `Schedule.Service.create` não
   consulta essa política. A TUI usa HTTP e não executa CLI local; o plano
   não atribui ao `create` uma autorização que ele não implementa.
7. **Sub-tab `frontmatter` sem dados**: o rascunho propunha `frontmatter`
   como sub-tab de detalhe. O HTTP não expõe o Markdown bruto e o
   `ScheduleSummarySchema` carrega apenas parte dos campos do `Schedule`. A
   estrutura correta é `definition | prompt | runs` (sem frontmatter).
8. **Edição inexistente**: um segundo `POST /schedule` retornaria 409, não
   substituiria a definição. O v1 acrescenta atualização explícita apenas
   para o prompt, com comparação da definição lida antes de salvar.
9. **Heartbeat embutido**: `HeartbeatLayout` já monta seu próprio `Frame`,
   `useCloseRoute` e bindings. Renderizá-lo dentro do `Frame` do workshop
   criaria frames e atalhos duplicados; SW3 separa corpo reutilizável e
   contêiner da rota dedicada.

---

## §1. Baseline antes da implementação

| Área | Estado real | Implicação |
|---|---|---|
| Schedule.Service | expõe `create`, `get`, `list`, `pause`, `resume`, `delete`, `due`, `claimDue`, `completeRun`, `history` em [`service.ts`](../../../source/opencode/packages/positronic-schedule/src/service.ts) | Falta `updatePrompt`; `history` recebe ID, sem limite. |
| Schedule.Store | Markdown em `$POSITRONIC_HOME/schedules/<name>.md` + `schedules.sqlite`; frontmatter YAML + body com prompt | `create` rejeita duplicatas; `delete` é idempotente. Ainda falta atualização por API. |
| HTTP atual | apenas `GET /experimental/positronic/schedule` em [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) e [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts) | UI exige 7 endpoints novos; a listagem atual omite `createdAt` e `updatedAt`. |
| TUI atual | `Frame` minimalista em [`routes.tsx#L86-103`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L86-L103) | Precisa de reescrita completa seguindo o template `skill-workshop`. |
| Heartbeat layout | já existe em [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx) com 5 ações (set/pause/resume/clear/refresh), `Frame` e `useCloseRoute` próprios | Extrair corpo reutilizável sem aninhar `Frame` nem registrar `Esc` duas vezes. |
| Slash conversacional | `/schedule`, `/schedule-add`, `/schedule-list`, `/schedule-pause` registrados em [`command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts#L23-L26,L87-L90) | Manter como estão. **Adicionar** `/schedule-workshop` no enum + template. |
| Keybind | default `Ctrl+Shift+S` e mapeamento `positronic_schedule: "positronic.schedule-workshop.open"` em [`keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts) | Já mapeia para o command name correto; corrigir binding em `routes.tsx` (SW0). |
| Padrão de slash→TUI | [`projects-navigator.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/projects-navigator.txt) | Slash apenas **orienta** o operador; não invoca rota. Usar este modelo para `schedule-workshop.txt`. |
| Chrome compartilhado | `Card`, `StatusBadge`, `KeyChip`, `SectionHeader`, `SelectionAccent` em [`projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx) | Reusar sem estender. |
| Rota dedicada heartbeat | `/heartbeat-monitor`, palette `Open Heartbeat Monitor`, `Ctrl+Shift+H` | Preservar; apenas linkar pelo tab novo. |
| `params.sessionID` | vem de `api.route.current.params` | Tab Heartbeats lê o mesmo `sessionID` que a rota dedicada. |
| Autenticação HTTP | `InstanceHttpApi` recebe `authorizationLayer` em `server.ts`; `InstanceContextMiddleware` e `WorkspaceRoutingMiddleware` cuidam do contexto e roteamento | Testar credencial válida/inválida; não chamar os dois middlewares de autenticação. |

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
  para a autorização do trigger no dispatcher.

---

## §2. Arquitetura do v1

### §2.1 Limites entre packages

```text
@positronic/schedule
  store/service: updatePrompt com comparação de snapshot e limite de history
  schema: adiciona reason de erro; formato persistido sem alteração
  paths, policy-decision: sem mudança
  não importa módulos de packages/opencode

@positronic/heartbeat              (inalterado)
  schema, paths, store, service, runner

packages/opencode
  groups/positronic.ts             adiciona 7 endpoints
  handlers/positronic.ts           implementa create/get/updatePrompt/pause/resume/delete/runs
  command/index.ts                 registra Positronic.SCHEDULE_WORKSHOP
  command/template/positronic/schedule-workshop.txt   novo (orienta abrir TUI)

packages/tui
  feature-plugins/positronic/schedules/   nova feature
  feature-plugins/positronic/heartbeat/   extrai corpo para tab interno
  feature-plugins/positronic/routes.tsx   SW0 corrige binding; SW2 pluga layout
  config/keybind.ts                 sem mudança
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

A aba `Heartbeats` ocupa o corpo inteiro do mesmo `Frame` com um componente
extraído do layout atual. Ele recebe `api` e o `sessionID` da rota. A
navegação por pane (list/detail) só faz sentido em `Schedules`. O
`HeartbeatLayout` da rota dedicada continua fornecendo seu próprio `Frame`.

### §2.3 Máquina de estados

```text
activeTab    = "schedules" | "heartbeats"
pane         = "list" | "detail"          (apenas em Schedules)
mode         = "browse" | "filter" | "help" | "confirm-delete" | "edit"
detailTab    = "definition" | "prompt" | "runs"   (apenas Schedules)
```

`mode` é exclusivo: nunca descreve tab ou pane. Usar as convenções de
[`skills/types.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/skills/types.ts),
sem copiar modos que a UI de schedules não usa. Na aba Heartbeats, os
bindings de Schedules ficam inativos; os atalhos `s/p/r/c/F5` do heartbeat
ficam ativos apenas nessa aba. `1/2` não troca de aba enquanto um campo ou
diálogo recebe texto. `Esc` fecha primeiro o modo transitório e só fecha a
rota a partir do modo `browse`; pertence a um único handler do workshop.

### §2.4 Provenance e segurança

- Toda mutação passa por `TuiPluginApi.request`, atingindo o servidor ao
  qual a TUI está conectada. **Nunca** executar `opencode schedule ...` via
  `Bun.spawn` na TUI; isso seria o erro documentado em §0.2 ponto 6.
- A confirmação de delete exige digitar `delete <SCHEDULE_NAME>` no mesmo
  padrão do Goal Workshop.
- A criação coleta `name`, `kind`, timing, `trigger` e destino em campos
  guiados; o prompt é escrito em um arquivo temporário por `$EDITOR` via
  `openEditor` (ou wrapper compartilhado). O payload `POST` usa `prompt`,
  sem campo `content`. A edição abre somente o prompt atual e usa `PUT`
  com o snapshot obtido em `GET`; resultados `no-editor`, cancelamento e
  erro preservam o rascunho na TUI quando possível.
- A política da ADR 0010 é consultada no disparo pelo dispatcher. As
  novas rotas seguem a autenticação HTTP existente; não há gate de criação
  implícito no `Schedule.Service`.

---

## §3. Contratos

### §3.1 HTTP

| Método | Path | Identifier | Payload | Resposta |
|---|---|---|---|---|
| `POST` | `/experimental/positronic/schedule` | `experimental.positronic.schedule.create` | `ScheduleCreateRequest` | `ScheduleReadResponse` |
| `GET` | `/experimental/positronic/schedule/:name` | `experimental.positronic.schedule.get` | — | `ScheduleReadResponse` |
| `PUT` | `/experimental/positronic/schedule/:name` | `experimental.positronic.schedule.update-prompt` | `{ prompt, expected }` | `ScheduleReadResponse` |
| `POST` | `/experimental/positronic/schedule/:name/pause` | `experimental.positronic.schedule.pause` | — | `ScheduleReadResponse` |
| `POST` | `/experimental/positronic/schedule/:name/resume` | `experimental.positronic.schedule.resume` | — | `ScheduleReadResponse` |
| `DELETE` | `/experimental/positronic/schedule/:name` | `experimental.positronic.schedule.delete` | — | `ScheduleDeleteResponse` |
| `GET` | `/experimental/positronic/schedule/:name/runs` | `experimental.positronic.schedule.history` | query `?limit=N` | `ScheduleHistoryResponse` |

Preservar o contrato do `GET /schedule` atual (`{ schedules:
ScheduleSummary[] }`). `ScheduleReadResponse` novo usa `{ schedule:
Schedule.Schema.Schedule, nextRunAt?: number }`; a definição completa inclui
`createdAt` e `updatedAt`, que a lista atual omite. Usar o schema do package
para esse campo, evitando outro clone manual que perde atributos.

`ScheduleCreateRequest` aceita os campos de `CreateInput` de
[`schema.ts`](../../../source/opencode/packages/positronic-schedule/src/schema.ts),
com exatamente um timing correspondente a `kind`; `wake_session` requer
`sessionID` e `run_skill` requer `skill`. O serviço atual valida os campos
obrigatórios, mas aceita campos de timing extras: acrescentar a checagem de
exclusividade e fazer `create` transformar falhas síncronas de
`buildSchedule` em `ScheduleError` tipado antes de chegar ao handler. Validar
`sessionID` contra a sessão e a directory da instância, como no heartbeat;
resolver cada `projectKey`/`projectPath` fornecido no registro e rejeitar
um par que aponte para projetos diferentes.
Não resolver destinos a partir do filesystem da máquina que roda a TUI.

`PUT` altera **apenas** o prompt. `expected` é a definição completa retornada
pelo `GET` (`Schedule.Schema.Schedule`); o handler rejeita com 400 se
`expected.name` diferir de `:name`. O serviço relê o Markdown canônico e
compara todos os campos
antes de escrever. Se a definição mudou, retorna `ScheduleError` com nova
reason `stale-definition` → HTTP 409, preservando o rascunho para recarga
e decisão do operador. A atualização conserva `id`, `name`, `enabled`,
`createdAt`, timing e associação dos runs, e avança `updatedAt`. Atualizar
o hash da definição no índice sem deslocar o `nextRunAt` já agendado:
`upsert` hoje recalcula esse horário quando o hash muda, inclusive por
alteração de prompt. Se ainda não houver próxima execução, manter essa
ausência. As mutações de uma mesma definição (update, pause,
resume e delete) precisam usar a mesma exclusão no store; a escrita do
Markdown continua atômica. Edições manuais externas ao serviço não usam
essa exclusão, então a comparação detecta mudanças já persistidas, mas não
promete serialização com um editor externo simultâneo.

`ScheduleDeleteResponse` é `{ name: string, deleted: boolean }`. O serviço
retorna `false` para nome ausente; HTTP responde 200 com `deleted: false`,
preservando a idempotência. O histórico é retido por `scheduleID`, mas a
rota por nome só o consulta enquanto a definição existe. A UI mostra os
runs antes da exclusão; consulta por ID após exclusão fica fora do v1.

`ScheduleHistoryResponse` é `{ runs: Schedule.Schema.ScheduleRun[] }`.
`GET .../runs?limit=N` aceita inteiro de 1 a 200, default 50. Estender
`Schedule.Service.history`/store com limite opcional aplicado no SQL, sem
alterar as chamadas CLI existentes; o handler faz `get(name)` para obter
o ID e depois `history(id, limit)`.

Os novos `POST`, `PUT`, `DELETE` e `GET` retornam 200 no contrato v1, conforme
o padrão dos endpoints vizinhos.

### §3.2 Mapeamento de erros

`asScheduleError` em
[`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
já cobre todas as `reason`s de `ScheduleError` (`invalid-input`,
`invalid-cron`, `corrupt-definition`, `missing`, `not-due`,
`already-exists`, `io`). Adicionar `stale-definition` → 409 e reaproveitar
o restante. O erro de schema de payload inválido também deve produzir 400.

### §3.3 Slash conversacional

**Manter** `schedule.txt` (alias de `schedule-list`) **sem mudança**.
**Criar** `schedule-workshop.txt` no padrão de
[`projects-navigator.txt`](../../../source/opencode/packages/opencode/src/command/template/positronic/projects-navigator.txt):

```text
/schedule-workshop $ARGUMENTS

Canonical entry point to the Positronic Schedule Workshop TUI — a split-pane
terminal UI that manages schedules and the session's heartbeat monitor.
Implemented in Solid + OpenTUI and registered at the route
`schedule-workshop` with slashName `schedule-workshop`.

The operator invoked the `/schedule-workshop` slash command. This command
does NOT take arguments; if `$ARGUMENTS` is non-empty, surface it as an
error and explain that `/schedule-workshop` accepts no flags.

Because slash commands in this agent cannot directly invoke a TUI route,
the agent should reply with a one-line confirmation and suggest the
operator open the TUI through one of:

- the keybind bound to `positronic.schedule-workshop.open` (default is
  Ctrl+Shift+S; check the active TUI keybind configuration),
- or the command palette entry "Open Schedule Workshop" in Positronic.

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
- criação por campos guiados + `$EDITOR` para prompt → `POST /experimental/positronic/schedule`;
- edição de prompt via `$EDITOR` → `GET /experimental/positronic/schedule/:name`
  seguido de `PUT` com `{ prompt, expected }`;
- `POST .../pause` e `POST .../resume` para mutações leves;
- `DELETE /experimental/positronic/schedule/:name` após typed-phrase;
- `GET /experimental/positronic/schedule/:name/runs?limit=50` para a sub-tab `runs`;
- aba `Heartbeats` renderiza o corpo compartilhado do heartbeat, sem
  envolver um segundo `Frame`.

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
├── heartbeat/                       (extrai HeartbeatContent; mantém HeartbeatLayout)
└── ...

source/opencode/packages/opencode/src/
├── command/index.ts                 (adiciona SCHEDULE_WORKSHOP enum + registro)
├── command/template/positronic/schedule-workshop.txt   novo
└── server/routes/instance/httpapi/
    ├── groups/positronic.ts                   (7 endpoints novos)
    └── handlers/positronic.ts                 (7 handlers novos)

source/opencode/packages/positronic-schedule/src/
├── schema.ts                         (reason stale-definition)
├── service.ts                        (updatePrompt e history limitado)
└── store.ts                          (comparação, serialização e SQL LIMIT)

source/opencode/packages/positronic-schedule/test/
└── store.test.ts                      (casos de update e history limitado)

source/opencode/packages/opencode/test/
└── server/httpapi-positronic-schedule.test.ts (novo)

source/opencode/packages/tui/test/feature-plugins/positronic/
└── schedule-workshop.test.tsx         (novo)
```

---

## §5. Plano incremental

### SW0 — Bug fix imediato (binding)

- Corrigir `routes.tsx#L206`: `positronic.schedule.open` → `positronic.schedule-workshop.open`.
- Verificar o binding com o comando registrado e `bun typecheck` no pacote `tui`.

**Saída:** `Ctrl+Shift+S` realmente abre a TUI.

### SW1 — Serviço e HTTP de schedules

- Corrigir `create` para rejeitar campos de timing incompatíveis e devolver
  `ScheduleError` tipado para validações síncronas. Implementar
  `updatePrompt` com comparação do
  snapshot, serialização das mutações da mesma definição e preservação de
  `id`/histórico. Adicionar `stale-definition` ao schema de erro.
- Estender `history` com limite opcional no SQL (default ilimitado para
  chamadas existentes no CLI; HTTP aplica 50 por padrão, máximo 200).
- Cobrir no `positronic-schedule/test/store.test.ts` o ID, os runs e o
  `nextRunAt` preservados após editar o prompt, snapshot obsoleto,
  validação tipada, mutações concorrentes e a consulta SQL com limite.
- 7 endpoints novos em `groups/positronic.ts` e 7 handlers em
  `handlers/positronic.ts`, com os schemas e os status de §3.1.
- Ligar o novo `updatePrompt` à geração de docs de capabilities; verificar
  o contrato de API gerado conforme `source/opencode/AGENTS.md`.
- Cobertura em `test/server/httpapi-positronic-schedule.test.ts`:
  - `POST /schedule` 400 (kind ausente, cron inválido, destino inválido), 200 (cron), 409 (already-exists);
  - `GET /schedule/:name` 200, 404;
  - `PUT /schedule/:name` 200 com ID e runs preservados, 400 com prompt vazio, 404 e 409 com snapshot obsoleto;
  - `POST /schedule/:name/pause` 200, 404;
  - `POST /schedule/:name/resume` 200, 404;
  - `DELETE /schedule/:name` 200 com `deleted: true`, repetição 200 com `deleted: false`;
  - `GET /schedule/:name/runs` 200 vazio, 200 com runs e limite aplicado no SQL, 404 após exclusão;
  - 401 sem credencial quando auth estiver ativa e sucesso com credencial;
  - conflito quando arquivo foi editado após o `GET`.
- Rodar testes focados e `bun typecheck` nos packages alterados.

**Saída:** toda mutação e leitura possíveis pelo HTTP autenticado.

### SW2 — Feature plugin Schedules

- Criar os módulos `schedules/` necessários, com `api.ts`, `types.ts`,
  `reconcile.ts` e componentes `.tsx` conforme a estrutura de §4.
- Reusar chrome compartilhado de `projects/chrome.tsx`.
- Implementar `ScheduleTabs` com `["schedules", "heartbeats"] as const`.
- Implementar `useScheduleBindings` análogo a `useSkillsBindings`.
- Sub-tabs de detalhe: `definition` (campos do `Schedule`) | `prompt`
  (corpo Markdown) | `runs` (`GET /schedule/:name/runs`).
- `GET :name` fornece o snapshot de edição; em 409 manter o rascunho,
  mostrar que a definição mudou e exigir recarga explícita antes de
  novo save. Reconciliar seleção pelo `id`/`name` após refresh.
- Testar renderização, filtros, bindings, criação, edição, conflito,
  exclusão e estados de erro em `schedule-workshop.test.tsx`.
- Substituir `ScheduleView` em `routes.tsx#L86-103` por
  `<ScheduleWorkshopLayout api={api} />`.

**Saída:** aba `Schedules` totalmente funcional.

### SW3 — Heartbeat embutido

- Extrair de `HeartbeatLayout` um `HeartbeatContent` com leitura, mutações e
  bindings do heartbeat. `HeartbeatLayout` mantém `Frame` e `useCloseRoute`
  para a rota dedicada. No workshop, renderizar só `HeartbeatContent` no
  `Frame` externo e desativar bindings de Schedules enquanto essa aba estiver
  ativa. `Esc` fecha o workshop por um único handler.
- A rota dedicada `/heartbeat-monitor` permanece inalterada.
- Ampliar `heartbeat-route.test.ts` para verificar a rota dedicada e a aba
  embutida, inclusive bindings e fechamento com `Esc`.
- Garantir fallback "No active session. Open a session first." quando
  `params.sessionID` for ausente; trocar de aba não faz requests com ID vazio.

**Saída:** a TUI única cobre os dois domínios sem colidir com rotas dedicadas.

### SW4 — Slash, docs e validação final

- Registrar `Positronic.SCHEDULE_WORKSHOP` no `command/index.ts`.
- Criar `schedule-workshop.txt` no padrão de `projects-navigator.txt`.
- Atualizar `positronic/README.md` para listar `/schedule-workshop` como
  novo slash e corrigir a tabela de rotas TUI (`/schedule-workshop` já é a
  rota real; `/schedule` é o slash conversacional).
- Atualizar a ADR 0010 para registrar a edição de prompt com comparação de
  snapshot e a nova superfície HTTP; regenerar `schedule.md` a partir do
  contrato do serviço.
- Gerar/verificar docs de capabilities e clientes HTTP segundo o workflow
  do fork, incluindo alterações geradas quando o contrato mudar.
- Rodar typecheck focado e revisar os diffs do submódulo e superprojeto;
  commits ficam a cargo do fluxo de entrega da implementação.

**Saída:** fluxo documentado e validado.

---

## §6. Matriz mínima de verificação

| Camada | Evidência |
|---|---|
| Schedule service | `create` devolve erro tipado para input inválido; `updatePrompt` preserva ID, histórico e `nextRunAt`, detecta snapshot obsoleto e serializa mutações; histórico limita no SQL |
| HTTP schedules | 7 endpoints novos com 200/400/404/409 e contrato de delete idempotente cobertos em `httpapi-positronic-schedule.test.ts` |
| Authn e roteamento | `authorizationLayer` do `InstanceHttpApi` exige credencial conforme configuração; `InstanceContextMiddleware` e `WorkspaceRoutingMiddleware` preservam a instância correta |
| TUI Schedules | Lista carrega, filtro funciona, criação e edição abrem `$EDITOR`, conflito mantém rascunho, delete exige frase digitada, pause/resume reflete no servidor após 2xx |
| TUI Heartbeats | Tab renderiza `HeartbeatContent` sem frame aninhado; set/pause/resume/clear refletem na sessão; fallback sem sessão mostra "No active session. Open a session first." |
| Navegação | `1/2` alterna entre `Schedules` e `Heartbeats`; `Tab` alterna `list/detail` em Schedules; `?` toggle help; `esc` fecha rota |
| Keybinds | `Ctrl+Shift+S` abre `/schedule-workshop`; `Ctrl+Shift+H` continua abrindo `/heartbeat-monitor` |
| Slash | `/schedule-workshop` é registrado e orienta o operador a abrir TUI; `/schedule-add`, `/schedule-list`, `/schedule-pause` continuam funcionando; `/schedule` permanece como alias de `/schedule-list` |
| Retention | Runs permanecem no banco após delete; `@positronic/heartbeat` não muda |
| Typecheck | `bun typecheck` nos packages alterados e `positronic-typecheck.sh` passam |
| Docs e clientes | `docs:capabilities:check` e geração do `packages/client` refletem o novo contrato, sem editar arquivos gerados manualmente |

Comandos de revisão previstos:

```bash
cd source/opencode/packages/opencode
bun test test/server/httpapi-positronic-schedule.test.ts

cd ../positronic-schedule
bun test test/store.test.ts

cd ../tui
bun test test/feature-plugins/positronic/schedule-workshop.test.tsx
bun test test/feature-plugins/positronic/heartbeat-route.test.ts

cd ../..
bun run docs:capabilities
bun run docs:capabilities:check

cd packages/client
bun run generate

cd ../../..
./positronic/scripts/positronic-typecheck.sh
```

Os testes nunca são executados da raiz de `source/opencode`.

**Resultado da execução:** os testes focados de `positronic-schedule`, HTTP
de schedules, rota de heartbeat e TUI de schedules passaram nos respectivos
pacotes. O teste existente de autorização passou com acesso à porta local
exigida pelo harness. `bun typecheck` passou em `positronic-schedule`,
`opencode` e `tui`; `docs:capabilities:check` passou. `packages/client`
foi regenerado sem diff: seu `ClientApi` usa `makeDefaultApi` do protocolo e
não inclui as rotas experimentais de `InstanceHttpApi`. Os contratos HTTP
novos estão declarados em `groups/positronic.ts` e usados pela TUI via
`TuiPluginApi.request`. O script `check:arch` citado em `positronic/AGENTS.md`
não existe neste checkout.

---

## §7. Critérios de aceite

- [x] `Ctrl+Shift+S` realmente abre a TUI (binding corrigido em SW0).
- [x] `/schedule-workshop` é registrado como slash conversacional e
      apenas orienta o operador a abrir TUI via keybind/palette.
- [x] `/schedule` permanece como alias conversacional de `/schedule-list`.
- [x] Aba `Schedules` cria, lista, edita o prompt (via `$EDITOR`), pausa,
      retoma, deleta schedules e mostra runs por HTTP.
- [x] Edição usa `PUT` com snapshot e informa 409 sem descartar o rascunho;
      ID, estado de pausa e histórico são preservados.
- [x] Delete exige typed-phrase e respeita o shape do Goal Workshop.
- [x] Aba `Heartbeats` renderiza o corpo da UI atual do heartbeat para a
      sessão ativa, sem frame/atalhos duplicados, e exibe fallback sem `sessionID`.
- [x] `/heartbeat-monitor` permanece inalterado, com seu próprio slash e
      keybind.
- [x] Nenhum endpoint novo contorna o `authorizationLayer` aplicado ao
      `InstanceHttpApi`; o grupo permanece com os middlewares de instância
      e workspace.
- [x] `@positronic/schedule` inclui `updatePrompt` e histórico limitado;
      `@positronic/heartbeat` permanece sem mudança.
- [x] Capability docs e clientes regenerados, com os diffs de contrato
      revisados e incluídos na implementação.
- [x] Testes focados passam nos package cwd documentados.
- [x] Nenhuma tool nova é prometida; nenhuma feature de agent ou delivery
      é anunciada como pronta.

---

## §8. Riscos restantes

| Risco | Mitigação |
|---|---|
| Colisão de slash entre `/schedule` (conversacional) e `/schedule-workshop` (orienta TUI) | Ambos têm templates distintos com descrições claras; `schedule.txt` continua alias de `schedule-list`, `schedule-workshop.txt` é novo |
| Edição via `$EDITOR` em TUI sem `$EDITOR` configurado | Reaproveitar `spawnSkillEditor` que já retorna `no-editor` e exibe estado sem travar o painel |
| Mutação em servidor errado (modo remoto) | Toda chamada passa por `TuiPluginApi.request`; nada via CLI local |
| Contrato de edição novo na ADR 0010 | Atualizar a ADR 0010 e a capability `schedule.md` junto à implementação de `updatePrompt`, sem afirmar que o serviço já edita |
| Regressão visual no split-pane abaixo de 80 colunas | Usar `goalsLayoutForWidth`/`skillsLayoutForWidth` como referência; modo compact mostra ou lista ou detalhe |
| Edição concorrente | Novo `updatePrompt` compara o snapshot e serializa mutações do serviço; em 409 a UI conserva o rascunho e pede recarga. Edição direta do arquivo fora do serviço ainda exige cuidado operacional |
| Histórico muito grande | `history` aplica `LIMIT` no SQL para a rota HTTP; a UI mostra os runs mais recentes sem ler o banco inteiro |
| Histórico após delete | O banco retém runs pelo ID, mas a rota por nome retorna 404 depois da exclusão; documentar esse limite no detalhe e na API |
| Regressão do `Ctrl+Shift+S` por binding incorreto | SW0 corrige antes de qualquer outra mudança; teste de binding verifica o command name |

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
