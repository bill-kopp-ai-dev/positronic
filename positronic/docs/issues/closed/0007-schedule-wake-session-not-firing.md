# Issue 0007 — `wake_session` em agenda `once` não dispara no horário exato; o dispatcher é código morto em produção

| Campo | Valor |
| --- | --- |
| Status | **Corrigido para `wake_session`** (2026-10-04); outros triggers pendentes |
| Severidade | Alta — quebra o caso de uso primário de `once` ("enviar email em 5 min"); também afeta `cron` e `interval` |
| Componente | `packages/positronic-schedule/src/dispatcher.ts`, `packages/opencode/src/schedule/runtime.ts`, `packages/opencode/src/cli/cmd/positronic-schedule.ts`; ADR 0010 §"Trigger dispatch" |
| Comportamento reproduzido em | CLI `positronic-dev.sh` (submódulo), sessão `ses_ef915920bffeiipF7IvZk3wBi9`, projeto `cevap-unesp`, agenda `email-resumo-billkopp` (`id 98708b5b-6e70-4c2f-96c2-91faab68409a`), criada em 2026-10-04T12:45:01Z com `--once 2026-10-04T09:49:42-03:00` e `--trigger wake_session --session ses_ef915920bffeiipF7IvZk3wBi9` |
| Aberto em | 2026-10-04 |
| Origem | operador invocou `/schedule-add "Envie um email para <bill.kopp.dev@gmail.com> contendo o resumo do projeto para daqui a 5 minutos. Envio único."` |

## Resolução

O `opencode serve` agora inicia um dispatcher com varredura imediata e cadência
de cinco segundos. Uma lease SQLite evita dois dispatchers ativos para o mesmo
`POSITRONIC_HOME`. `wake_session` consulta a policy com o contexto da sessão,
entrega o prompt e registra o ID do run na mensagem. Runs interrompidos
permanecem `running` e são retomados com o mesmo ID; falhas transitórias são
repetidas após 30 segundos. A CLI mostra se o dispatcher anunciou atividade
recente.

O teste HTTP cria uma agenda `once` e confirma a mensagem na sessão e o run
`succeeded`. Esse status significa que o turno terminou, não que a tarefa
externa descrita no prompt (como enviar email) foi concluída. `run_skill` e
`notify_only` continuam sem adaptador e são registrados como `skipped`.

O restante deste documento preserva a investigação e as propostas originais.

## TL;DR

A agenda foi persistida corretamente (arquivo Markdown em `$POSITRONIC_HOME/schedules/email-resumo-billkopp.md` e linha em `schedules.sqlite` com `next_run_at = 1791118182000`), porém o disparo **não ocorreu** no horário agendado nem nos minutos seguintes. Após ~5 min de espera o `positronic schedule list` ainda mostra `Next run: 2026-10-04T12:49:42.000Z` (no passado) e `positronic schedule history 98708b5b...` devolve `no recorded runs`.

A causa raíz é que `Schedule.Dispatcher.tick()` (`packages/positronic-schedule/src/dispatcher.ts:42`) é a única função capaz de detectar uma agenda em hora, fazer claim e acionar `wake_session`/`run_skill`/`notify_only`. Os únicos chamadores de `makeDispatcher` no repositório inteiro são dois arquivos de teste (`packages/positronic-schedule/test/dispatcher.test.ts:14` e `packages/opencode/test/f1-v2-integration.test.ts:212`). Nenhum caminho de produção chama `tick()`. ADR 0010 §"Trigger dispatch" previa que a execução seria responsabilidade do dispatcher de `opencode serve` em F1.8, mas essa fiação nunca foi implementada.

Consequência direta: a CLI `schedule add` parece funcionar (define horário, persiste, devolve `Next run`), mas **a agenda não executa**. Para o operador, é indistinguível de "criei uma agenda que nunca dispara". Para `once`, quebra a promessa semântica ("rodar uma única vez no timestamp X"); para `cron` e `interval`, significa que **nenhuma execução ocorre** até alguma integração futura.

## Sintomas observados

### 1 — Agenda criada e índice SQLite populado, mas nenhum run

```bash
$ TZ=America/Sao_Paulo date +"%Y-%m-%dT%H:%M:%S%z"; date -u +"%Y-%m-%dT%H:%M:%SZ"
2026-10-04T09:44:42-0300
2026-10-04T12:44:42Z
```

```bash
$ positronic schedule add email-resumo-billkopp \
    --once '2026-10-04T09:49:42-0300' \
    --trigger wake_session \
    --session ses_ef915920bffeiipF7IvZk3wBi9 \
    --prompt '…'
created schedule email-resumo-billkopp
ID:       98708b5b-6e70-4c2f-96c2-91faab68409a
Enabled:  true
Schedule: 2026-10-04T12:49:42.000Z
Trigger:  wake_session
Next run: 2026-10-04T12:49:42.000Z
```

Estado em disco após a criação:

```bash
$ ls -la /home/bill/.positronic/schedules/
-rw-------  email-resumo-billkopp.md
-rw-r--r--  schedules.sqlite

$ sqlite3 /home/bill/.positronic/schedules/schedules.sqlite \
    "SELECT id, name, enabled, next_run_at, last_run_at FROM schedules;"
98708b5b-6e70-4c2f-96c2-91faab68409a|email-resumo-billkopp|1|1791118182000|
```

`next_run_at = 1791118182000` é exatamente `2026-10-04T12:49:42Z`. `last_run_at` é `NULL`: o `claim` nunca foi feito.

### 3 — Cinco minutos depois, nada aconteceu

```bash
$ TZ=America/Sao_Paulo date +"%Y-%m-%dT%H:%M:%S%z"; date -u +"%Y-%m-%dT%H:%M:%SZ"
2026-10-04T09:54:24-0300
2026-10-04T12:54:24Z
```

```bash
$ positronic schedule list
NAME                       ENABLED  KIND   TRIGGER          NEXT RUN
─────────────────────────────────────────────────────────────────────────
email-resumo-billkopp      true     once   wake_session     2026-10-04T12:49:42.000Z

$ positronic schedule history 98708b5b-6e70-4c2f-96c2-91faab68409a
no recorded runs
```

`Next run` ainda está no passado: a agenda continua "due" mas ninguém percebeu. Não há entrada em `schedule_runs` (a tabela de histórico) porque `claimDue` nunca foi chamado.

### 2 — O único mecanismo plausível (heartbeat) também não despacha agendas

O global heartbeat (`@positronic/heartbeat`) é um candidato natural a "verificador periódico". Configuração: `every: 1800000ms` (30 min). Última execução `2026-10-04T12:31:41Z succeeded`; próxima `2026-10-04T13:01:41Z` (≈7 min após o horário da agenda).

O heartbeat pode, em tese, ler agendas via `heartbeat_inspect` (`packages/opencode/src/tool/heartbeat_inspect.ts:42`):

```ts
const items = yield* schedules.list()
return items.map((item) => ({
  name: item.schedule.name, enabled: item.schedule.enabled,
  nextRunAt: item.nextRunAt, projectKey: item.schedule.projectKey ?? null,
}))
```

Mas o tool é **read-only** e o prompt do heartbeat termina com a instrução literal `…address only explicitly pending global work. If there is no action, reply HEARTBEAT_OK…`. Não há obrigação formal nem lógica automatizada de detectar agendas `due` e despachá-las. Mesmo que o agente decida agir, ele só é despertado a cada 30 min — `09:49:42 - 12:31:41 = -3h21m59s`, ou seja, a agenda ficaria até **~30 min atrasada** se o heartbeat acidentalmente a pegasse, e **para sempre atrasada** se o operador não estiver com o runtime aberto.

## Causas raízes

### R1 — `Schedule.Dispatcher.tick()` é código morto

A função existe e está correta, mas nenhum caminho runtime a invoca.

```ts
// packages/positronic-schedule/src/dispatcher.ts:38-48
export const makeDispatcher = (options: DispatcherOptions): Dispatcher => {
  const store = new ScheduleStore({ home: options.home, ...(options.now ? { now: options.now } : {}) })
  const now = options.now ?? (() => Date.now())

  const tick: Dispatcher["tick"] = Effect.fn("ScheduleDispatcher.tick")(function* (at) {
    const timestamp = at ?? now()
    const due = yield* store.due(timestamp).pipe(Effect.orElseSucceed(() => [] as Schedule[]))
    return yield* Effect.forEach(due, (schedule) => dispatchSchedule(schedule, store, timestamp), {
      concurrency: "unbounded",
    })
  })
  …
}
```

Busca dos chamadores de `makeDispatcher` no monorepo (excluding `node_modules`):

```bash
$ grep -rln "Dispatcher\.makeDispatcher\|Dispatcher\.DispatcherLive\|Schedule\.Dispatcher" \
    /home/bill/Projects/alternative-positronic/source/opencode/packages
/…/packages/opencode/test/f1-v2-integration.test.ts
```

Apenas um arquivo de teste. Nenhum `import { Schedule } from "@positronic/schedule"` seguido de `Schedule.Dispatcher.makeDispatcher` em produção; nenhum `setInterval`/worker/`Effect.repeat`/`Effect.forkScoped` que invoque `tick()`.

### R2 — `opencode serve` foi previsto como dispatcher e nunca recebeu a fiação

ADR 0010 §"Trigger dispatch" explicita o desenho:

> F1.4 **não** cria daemon nem subprocesso `opencode run`. O serviço modela e persiste o trigger, mas a execução é responsabilidade do dispatcher de `opencode serve`. Este deverá chamar `due`/`claimDue`, resolver a capability e aplicar a policy normal antes de acordar sessão, rodar skill ou notificar. Assim não existe um caminho de execução que contorne F1.5 policy/audit, e não há um segundo daemon em desacordo com ADR 0003.

E em [§Consequences](../decisions/0010-schedules.md#consequences):

> Schedules não executam até o dispatcher policy-aware ser integrado; isso é intencional e evita executar permissões fora da cadeia normal.

Ou seja, o adiamento é documentado como "intencional" mas o trabalho prometido (integrar `opencode serve` como dispatcher) **não foi entregue** nem marcado como TODO visível. O resultado é uma capability que parece utilizável (`schedule add` retorna `Next run` com confiança) e nunca dispara.

### R3 — Não há segundo caminho de execução

Procurei caminhos alternativos em todo o monorepo:

```bash
$ grep -rn "Scheduler\|periodic\|background.*Schedule\|Schedule\.node" \
    /home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src \
    | grep -v "node_modules"
packages/opencode/src/effect/app-runtime.ts:123:    Schedule.node,
packages/opencode/src/server/routes/instance/httpapi/server.ts:288:  Schedule.node,
packages/opencode/src/tool/registry.ts:452:    Schedule.node,
```

`Schedule.node` aqui é o `node` exportado por `@positronic/schedule` (`service.ts:162-166`), que é a **camada** do service para integração Effect — não um tick. As três ocorrências em produção são wiring estático de DI; nenhuma chama `tick()`. Em outras palavras: o service está **injetável**, mas ninguém **injeta para chamar**.

### R4 — `Schedule.Service.due()` está exposto mas não é consumido em loop

```ts
// packages/positronic-schedule/src/service.ts:99
readonly due: (now?: number) => Effect.Effect<readonly Schedule[], ScheduleError>
```

Único consumidor fora da própria store é o tool read-only `heartbeat_inspect.ts:42` (R1 acima). Sem `do()` × `trigger()` (R1 acima). Sem `for → await` (R1 acima). Cobre os 9 capabilities documentados com capability, mas nenhum código de produção as implementa, expõe ou invoca.

### R5 — UX da CLI mente para o operador

`positronic schedule add … --once <ts>` imprime `Next run: <ts>` com confiança, como se a execução estivesse garantida. Combinado com R1–R4, isso é uma armadilha: o operador cria a agenda, espera o `email#4729` e descobre que nunca foi enviado. Para `once`, isso invalida a feature. Para `cron`, o operador só percebe o problema se monitorar `last_run_at` manualmente.

## Investigação empírica

### Verificação 1 — Único chamador do dispatcher é teste

```bash
$ grep -rn "Dispatcher\.\(makeDispatcher\|DispatcherLive\)" /home/bill/Projects/alternative-positronic/source/opencode/packages \
    --include="*.ts" | grep -v node_modules
/…/packages/positronic-schedule/test/dispatcher.test.ts:11:  return { home, dispatcher: makeDispatcher({ home, now: () => now }), store/… }
/…/packages/opencode/test/f1-v2-integration.test.ts:212:          const dispatcher = Schedule.Dispatcher.makeDispatcher({ home: fixture.home, now: () => tick + 1_000 })
```

### Verificação 2 — Nenhum loop/setInterval chama `tick()` em produção

```bash
$ grep -rn "tick()\|dispatcher\.tick\|Schedule\.Dispatcher" \
    /home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src \
    --include="*.ts" | grep -v "test/\|\.test\." | grep -v node_modules
# (vazio)
```

### Verificação 3 — Nenhum `setInterval`/`setTimeout` no service de agenda

```bash
$ grep -rn "setInterval\|setTimeout\|Effect\.repeat\|Effect\.schedule" \
    /home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-schedule/src
# (vazio)
```

`packages/positronic-schedule/src/cron.ts` apenas computa o próximo timestamp (`nextCronAt`); não agenda execução.

### Verificação 4 — TUI workshop não tem fluxo de "due now"

```bash
$ grep -rn "due\|tick\|claimDue" \
    /home/bill/Projects/alternative-positronic/source/opencode/packages/tui/src \
    | grep -i "positronic.*schedule\|schedule.*positronic"
# (vazio)
```

A TUI mostra a lista de agendas mas não tem ação "disparar agora" nem "processar pendentes". O workshop é somente-leitura no que tange a execução.

### Verificação 5 — Heartbeat não tem obrigação de despachar agendas

`packages/positronic-heartbeat/src/service.ts:81-91` lista `due`, `claimDue`, `completeRun` etc. para **o seu próprio** conceito de "global heartbeat" (que é diferente das agendas de usuário). O serviço não chama `Schedule.Service.due()`. O tool `heartbeat_inspect.ts` é read-only e devolve JSON para inspeção do prompt do heartbeat, sem efeito colateral.

### Verificação 6 — ADR 0010 explicita o adiamento

[§"Trigger dispatch"](../decisions/0010-schedules.md#trigger-dispatch) repete o desenho (dispatcher em `opencode serve`) e [§Consequences](../decisions/0010-schedules.md#consequences) reconhece: "Schedules não executam até o dispatcher policy-aware ser integrado; isso é intencional". O desenho é coerente com ADR 0003 (sem daemon paralelo), mas a implementação ficou faltando.

## Correções propostas

| # | Correção | Custo | Benefício |
|---|---|---|---|
| 1 | **Marcar `Next run` como `pending dispatch` na CLI** quando o dispatcher não estiver rodando, em vez de fingir garantia. Detectar via presença de um arquivo sentinel (`$POSITRONIC_HOME/runtime/scheduler.pid`) ou via status do `opencode serve`. | Trivial | Elimina o "CLI mente". Operador vê imediatamente que não há executor. |
| 2a | **Wirear `tick()` no `opencode serve` runtime**. Em `packages/opencode/src/server/routes/instance/httpapi/server.ts` (ou próximo entrypoint equivalente), após o layer de bootstrap, fork `Effect.repeat(Schedule.spaced("5 seconds"), () => Schedule.Dispatcher.makeDispatcher({ home, now: () => Date.now() }).tick())`. Usar `Effect.forkScoped` (regra de runtime vs InstanceState) para que o fiber morra com o servidor. | ~10–20 LOC | Despacha agendas com precisão ≤ 5s; cobre `cron`, `interval` e `once`; integra com a policy hierarchy sem bypass. |
| 2b | Alternativa mínima: **chamar `tick()` uma vez por turn do heartbeat global**. No service do heartbeat, dentro do `markEntered` ou similar, fork `Schedule.Dispatcher.makeDispatcher(...).tick()`. | ~5 LOC | Despacha com cadência do heartbeat (≤30 min). Suficiente para `cron` `*/5+` e `interval` ≥ 30 min; **insuficiente para `once` com precisão**. |
| 3 | **Plumbing de `wake_session` no server**. O `dispatcher.ts:policyAwareTrigger` hoje devolve apenas `{ status: "succeeded", detail: "wake_session dispatched for <name>" }` (linhas 109-119). O ADR 0010 diz "resolver a capability e aplicar a policy normal antes de acordar sessão". O step de fato-wake (HTTP para um API com `sessionID` + prompt; ou `tools/session/prompt_async`) precisa ser conectado. | ~30–50 LOC | Faz a resposta entregue ao agente; sem isso, 2a/2b só marcam `last_run_at`. |
| 4 | **Telemetria no heartbeat inspect**. Devolver, junto com a lista de agendas, `dueSchedules: Schedule[]` (resultado de `Schedule.Service.due()`). Aí o prompt do heartbeat tem visibilidade automática e não depende de memória. | ~3 LOC | Observabilidade; base para 2b. |
| 5 | **Mover este cenário para `test/integration`**. Criar um teste de subprocessos que sobe `opencode serve`, adiciona agenda `once` para T+2s, espera `≥ T+5s`, e verifica `schedule history <id>` tem 1 run `succeeded` com `last_run_at ≠ NULL`. | ~30 LOC + infra | Bloqueia regressão da 2a. |

## Recomendação original

Implementar 1 (comunica sobreviva pelo time) + 2a + 3 em um único PR focado em "triga cron de verdade". A 2b é aceitável como **workaround de curto prazo** se 2a exigir refactor estrutural, com a ressalva explícita de que `once` com timestamp futuro fica até 30 min atrasada. A 5 cobre regressão.

Caso o PR fique grande demais, registrar o trabalho no backlog da F3 (plano [POSITRONIC_F3_EXECUTION_PLAN.md](../plans/POSITRONIC_F3_EXECUTION_PLAN.md)) e abrir este issue como bloqueador de qualquer feature que dependa de agenda `once`.

## Próximos passos

- [x] Mostrar status recente do dispatcher na CLI; status usa heartbeat com expiração em vez de PID.
- [x] Iniciar o dispatcher no runtime do servidor e proteger a execução com lease SQLite.
- [x] Entregar `wake_session` pela sessão alvo, consultar a policy e recuperar runs interrompidos com IDs estáveis.
- [x] Adicionar teste HTTP de integração que agenda `once` e confirma a mensagem entregue à sessão e o histórico concluído.
- [x] Atualizar ADR 0010 para descrever o runtime atual e o significado de `succeeded`.
- [ ] Implementar adaptadores de runtime para `run_skill` e `notify_only`.

## Acompanhamento — policy e retomada de runs (2026-10-04)

Depois que o dispatcher passou a executar `wake_session`, uma execução real
foi registrada como `skipped`: a policy do projeto tinha `trust: "minimal"` e
não autorizava `schedule.trigger.wake_session` sem operador presente. O email
foi enviado manualmente pelo operador (`message_id:
<010001a10736a53c-bc7a5559-f217-46c2-a5f3-ac17e3cdffe3-000000@email.amazonses.com>`;
`thread_id: a218768d-12e3-4ec9-802e-c8f391a3cd2f`).

Esse é um acompanhamento de autorização/recuperação, separado da ausência
original do dispatcher. [ADR 0020](../decisions/0020-schedule-run-authorization.md)
define grants explícitos por schedule revision, contexto de policy limitado ao
run, `blocked` recuperável para `ask`, `uncertain` para efeitos ambíguos e
retry explícito. O plano de implementação está em
[POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md](../plans/closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md).

## Quando reabrir / quando reabrir similar

- Algum outro namespace (`@positronic/goal`, `@positronic/dream`) tiver um "auto-trigger" prometido por ADR mas sem executor em runtime.
- A CLI de qualquer namespace devolver `Next run` / `Next check` com confiança sem ter o executor provido.
- `opencode serve` ganhar um heartbeat interno que **deveria** também despachar agendas mas não estiver fazendo isso por bug.

## Anexo — logs da sessão `ses_ef915920bffeiipF7IvZk3wBi9`

Journal do projeto `cevap-unesp` registra a criação da agenda:

```
2026-10-04T12:45:01.238Z | operator
Criado agendamento one-shot email-resumo-billkopp (id 98708b5b-6e70-4c2f-96c2-91faab68409a)
com trigger wake_session para a sessão ativa ses_ef915920bffeiipF7IvZk3wBi9,
disparo em 2026-10-04T09:49:42-03:00 (5 minutos após criação).
Payload: enviar email de resumo do projeto cevap-unesp para bill.kopp.dev@gmail.com
via MCP agentmail_mail_send_email, com mesmo conteúdo do email enviado anteriormente
para willkopp@gmail.com (ver entrada anterior do journal). Após envio, o agente deve
registrar o message_id neste journal.
```

A próxima entrada esperada no journal ("enviado email … message_id …") **não existe**, porque o payload nunca foi entregue à sessão.
