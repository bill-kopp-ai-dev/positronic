# Issue 0009 — `Approved:` no CLI não descrevia a autorização no disparo; bloqueios precisavam de diagnóstico persistido

| Campo | Valor |
| --- | --- |
| Status | Corrigido em código; causa exata do run histórico permanece inconclusiva |
| Severidade | Alta — quebra o contrato prometido por [ADR 0020](../decisions/0020-schedule-run-authorization.md) ("grants pré-aprovados autorizam o trigger e os tool checks"); operador confia em `Approved:` e descobre, só depois do disparo, que a execução não aconteceu |
| Projeto em que estamos trabalhando | `cevap-unesp` (`trust=minimal`, sessão ativa `<session-b>`) |
| Projeto a que esta issue é atribuída | `alternative-positronic` (fork tracking — submódulo `source/opencode`); bug está em código do runtime de schedule + na UX do CLI |
| Componente | `packages/opencode/src/schedule/runtime.ts:55-74` (`trigger` callback, especialmente `Schedule.Authorization.hasCurrentAuthorization` + `gateTrigger`); `packages/opencode/src/cli/cmd/positronic-schedule.ts:34-43` (`formatSchedule` que imprime `Approved:`); `packages/positronic-schedule/src/authorization.ts` (`hasCurrentAuthorization` + `authorizationFingerprint`); `packages/positronic-schedule/src/store.ts:643-668` (`buildSchedule`); `packages/positronic-policy-hierarchy/src/store.ts:181-205` (`resolve`) |
| Comportamento reproduzido em | agenda `mail-test-3` (`id <schedule-3-id>`), criada em 2026-10-04T22:33:00Z no projeto `cevap-unesp` (sessão ativa `<session-b>`) com `--once 2026-10-04T22:42:12Z --trigger wake_session --session <session-b> --project-key cevap-unesp --project-path $PROJECTS/cevap-unesp --prompt "Enviar email de teste para recipient@example.invalid com assunto 'teste' e corpo 'mais um teste'. Reportar message_id no chat e no journal." --grant agentmail_mail_send_email=to=recipient@example.invalid --approve-automation`. CLI imprimiu `Approved: agentmail_mail_send_email=to=recipient@example.invalid`. Disparo às 22:42:15Z registrado em `schedules.sqlite` como `blocked` com detalhe `policy requires operator approval: project/minimal`. Email **não** foi enviado. |
| Aberto em | 2026-10-04 |
| Origem | operador invocou `/schedule-add "Crie uma Cron Task de execussão única envolvendo o envio de um email de teste para <recipient@example.invalid>. O título do email deve ser 'teste' e o corpo do email 'mais um teste'"` e, após o disparo não enviar o email, pediu diagnóstico aprofundado. |

## Resolução e correções da análise inicial

O fato comprovado é que o trigger recebeu uma decisão `ask` e o run foi registrado como `blocked` às 22:42:15Z. A definição Markdown disponível para inspeção foi regravada às 22:44:57Z, **depois** desse bloqueio. Ela não prova quais grants ou fingerprint estavam no arquivo às 22:42, nem quem o alterou. Os trechos abaixo são preservados como investigação inicial; onde atribuem causa à edição manual, perda silenciosa de escrita ou falta de grants no instante do disparo, tratam-se de hipóteses não demonstradas.

A leitura do código também corrigiu quatro premissas do relato:

- `ScheduleStore.list()` lê os arquivos `.md` e atualiza o índice SQLite; a tabela do CLI antes não mostrava `Approved:`. O rótulo enganoso vinha de `schedule add` e `schedule authorize`, que formatavam o objeto retornado após a gravação.
- `create()` só retorna sucesso após `write()` concluir. Não há evidência de que o write original tenha omitido grants silenciosamente; edições internas da mesma definição usam um lock por nome.
- Um `deny` explícito resulta em `skipped` com detalhe `policy denied: ...`. O detalhe `policy requires operator approval: ...` corresponde a `ask`, não a `deny`.
- O `definition_hash` é recalculado por `upsert()` em `list()` e `get()`. O hash visto após 22:44 não prova qual era o conteúdo do índice nem do Markdown durante o disparo.

Correção entregue: `schedule add` e `schedule authorize` relêem o Markdown e mostram `Authorization: <state> at last read (rechecked at run)`; `schedule list` mostra `current`, `approval-stale` ou `grants-absent`. `schedule audit <name>` compara o Markdown e o índice sem reindexar. O runtime registra um `reasonCode` (`grants-absent`, `approval-stale`, `policy-ask` ou `policy-deny`) no run e no evento, preservando o texto antigo em `detail`, e emite um warning sem prompt ou payload. O dispatcher passa ao trigger a mesma definição lida no claim. Runs anteriores à correção não recebem código retroativamente.

O caminho de recuperação para um run `blocked` por grants ausentes ou aprovação desatualizada é auditar a definição, executar `positronic schedule authorize <name> --grant permission=pattern --approve-automation` com os grants revisados e então `positronic schedule retry <run-id>`. Retry isolado repete o bloqueio se a autorização continuar inválida.

O schedule `mail-test-1` (`id <schedule-1-id>`) e `mail-test-2` (`id <schedule-2-id>`), criados em 2026-10-04T17:39:58Z com os mesmos parâmetros e grant, **executaram** com sucesso — `message_id` reportado em journal pelo agente acordador e ambos os runs `succeeded`. A diferença observável entre as campanhas inclui a sessão ativa (a campanha 17:44 rodou em `<session-a>`; a campanha 22:42 rodou em `<session-b>`). O estado do arquivo Markdown durante os disparos não foi preservado. Esta issue cobre a discrepância e a falta de diagnóstico no CLI e no histórico.

## TL;DR

A CLI imprimia `Approved: <permission>=<pattern>` calculado sobre o objeto `Schedule` retornado após a criação. Isso confirmava o fingerprint daquela revisão, mas não prometia que uma execução futura seria autorizada. O runtime verifica a definição lida do Markdown no dispatcher; se grants ou fingerprint estiverem ausentes ou inválidos, não fornece as regras de aprovação ao gate. O detalhe antigo do run não distinguia ausência de grants, fingerprint desatualizado e uma decisão `ask` por outros motivos. Um `deny` explícito já tinha status e detalhe diferentes (`skipped` / `policy denied`).

Resultado concreto: o operador viu `Approved: agentmail_mail_send_email=to=recipient@example.invalid` na criação da agenda `mail-test-3` (22:33:00Z), esperou 9 minutos e descobriu (via `schedule history`) que o run foi `blocked` às 22:42:15Z com a mensagem genérica de uma decisão `ask`. O email de teste não foi enviado. Na versão anterior, o histórico não informava o estado dos grants no disparo; os novos runs incluem um código de motivo.

## Sintomas observados

### 1 — CLI imprime `Approved:` na criação

```bash
$ positronic-dev schedule add mail-test-3 \
    --once 2026-10-04T22:42:12Z \
    --trigger wake_session \
    --session "$SESSION_ID" \
    --project-key cevap-unesp \
    --project-path $PROJECTS/cevap-unesp \
    --prompt "Enviar email de teste para recipient@example.invalid com assunto 'teste' e corpo 'mais um teste'. Reportar message_id no chat e no journal." \
    --grant agentmail_mail_send_email=to=recipient@example.invalid \
    --approve-automation
created schedule mail-test-3
Name:     mail-test-3
ID:       <schedule-3-id>
Enabled:  true
Schedule: 2026-10-04T22:42:12.000Z
Trigger:  wake_session
Approved: agentmail_mail_send_email=to=recipient@example.invalid
Next run: 2026-10-04T22:42:12.000Z
Dispatcher: active
```

A linha `Approved: agentmail_mail_send_email=to=recipient@example.invalid` vem de `formatSchedule` (`packages/opencode/src/cli/cmd/positronic-schedule.ts:41`):

```ts
`Approved: ${Schedule.Authorization.hasCurrentAuthorization(item.schedule) ? item.schedule.grants!.map((grant) => `${grant.permission}=${grant.pattern}`).join(", ") : item.schedule.grants?.length ? "stale; will not auto-authorize" : "none"}`,
```

O objeto `item.schedule` aqui é o Schedule recém-criado e retornado pelo serviço. `create()` gravou o Markdown antes de retornar; a verificação é feita no objeto retornado, sem uma segunda leitura do arquivo. Isso descreve aquele instante, não o estado em um disparo futuro.

### 2 — Disparo foi registrado, mas bloqueado

```bash
$ positronic-dev schedule history <schedule-3-id>
[
  {
    "id": "<run-id>",
    "scheduleID": "<schedule-3-id>",
    "startedAt": 1791153735296,
    "finishedAt": 1791153735317,
    "status": "blocked",
    "attempts": 1,
    "detail": "policy requires operator approval: project/minimal",
    "events": [
      { "at": 1791153735296, "status": "running", "attempt": 1 },
      { "at": 1791153735317, "status": "blocked", "attempt": 1, "detail": "policy requires operator approval: project/minimal" }
    ]
  }
]
```

`startedAt = 1791153735296` → `2026-10-04T22:42:15.296Z`, ~3 segundos após `run_at = 1791153732000` (22:42:12Z). A transição `running → blocked` durou 21 ms. Nenhum tool call foi feito; nenhum email foi enviado; nenhum session wake foi entregue.

### 3 — A policy do projeto é `trust: minimal`

```bash
$ cat $PROJECTS/cevap-unesp/.positronic/policy.json
{
  "trust": "minimal"
}
```

Em `packages/positronic-policy-hierarchy/src/store.ts:188-203`, a função `resolve` calcula a `Decision` para uma autorização de permission `schedule.trigger.wake_session` com pattern `mail-test-3`:

```ts
const trust = workspace?.trust ?? project?.trust ?? global?.trust ?? "default"
const candidates = [
  candidateForDocument(global,  "global",    input),
  candidateForDocument(project, "project",   input),
  candidateForDocument(workspace,"workspace", input),
  candidateForRules(input.inheritedRules ?? [], "inherited", input),
  candidateForRules(session,                                  "session", input),
  candidateForRules(input.scheduleRules ?? [],                "schedule", input),
].filter((candidate): candidate is Candidate => candidate !== undefined)
const selected = candidates.toSorted(compareCandidates)[0]
if (selected?.action === "deny") return { action: "deny", ... }
if (selected?.action === "allow") return { action: "allow", ... }
if (trust === "full") return { action: "allow", ... }
if (selected?.action === "ask") return { action: "ask", ... }
if (trust === "minimal") return { action: "ask", scope: trustScope, trust }
return { action: "ask", scope: "inherited", trust }
```

Para `project.trust = "minimal"`, sem regra `allow`/`deny` no documento do projeto, workspace, sessão, regras herdadas e (crucialmente) sem `scheduleRules` com `permission: "schedule.trigger.wake_session"` + `pattern: "mail-test-3"` casando, `selected` é `undefined` e o fallback retorna `{ action: "ask", scope: "project", trust: "minimal" }`. `classifyTrigger` (em `packages/positronic-schedule/src/policy-decision.ts:31-33`) então marca como `blocked`:

```ts
return decision.action === "allow"
  ? { allowed: true, reason: undefined }
  : { allowed: false, status: "blocked", reason: `policy requires operator approval: ${decision.scope}/${decision.trust}` }
```

A mensagem resultante — `policy requires operator approval: project/minimal` — indica `ask` e não revela se faltavam grants, se o fingerprint estava desatualizado ou se outra regra levou ao pedido de aprovação.

### 4 — O arquivo Markdown da agenda não contém `grants` nem `approval_fingerprint` no estado pós-bloqueio

```bash
$ cat -A $POSITRONIC_HOME/schedules/mail-test-3.md
---$
schema_version: 1$
id: "<schedule-3-id>"$
name: "mail-test-3"$
enabled: true$
kind: "once"$
trigger: "wake_session"$
run_at: 1791153732000$
project_key: "cevap-unesp"$
project_path: "$PROJECTS/cevap-unesp"$
session_id: "<session-b>"$
created_at: 1791153180783$
updated_at: 1791153897176$
---$
Enviar email de teste para recipient@example.invalid com assunto 'teste modificado' e corpo 'esse teste foi modificado'. Reportar message_id no chat e no journal.$
```

Pontos críticos:

| Observação | Implicação |
| --- | --- |
| Sem `grants: [...]` no front-matter | `hasCurrentAuthorization` retorna `false` na primeira condição (`schedule.grants?.length` é falsy). |
| Sem `approval_fingerprint: "..."` | Segunda condição de `hasCurrentAuthorization` falha. |
| `created_at: 1791153180783` (`22:33:00Z`) | A CLI escreveu o arquivo pela primeira vez neste timestamp — esse é o `now()` passado a `buildSchedule`. |
| `updated_at: 1791153897176` (`22:44:57Z`) | O arquivo foi modificado depois do disparo bloqueado (22:42:15Z). |
| `birth == mtime == ctime == 22:44:57Z` no `stat` | O inode foi recriado às 22:44:57Z. |
| Prompt atual: `'teste modificado' / 'esse teste foi modificado'` | Diferente do prompt que o operador passou no CLI (`'teste' / 'mais um teste'`). |

Não há no `opencode.log` chamadas `evaluated permission=edit` ou `evaluated permission=write` para o path `~/.positronic/schedules/mail-test-3.md` no intervalo 22:33–22:45 que pudessem ter reescrito o arquivo via runtime. As únicas atividades logadas do agente `run=<agent-run-id>` no intervalo foram:

```
22:32:59 — evaluated permission=bash pattern="positronic-dev schedule add mail-test-3 ..."
22:33:07 — evaluated permission=bash pattern="positronic-dev journal append cevap-unesp ..."
22:47:51 — evaluated permission=bash pattern="find $HOME -name mail-test-3*"
```

Os logs examinados não registram uma escrita pelo runtime nesse intervalo. O inode recriado às 22:44:57Z prova uma regravação posterior ao bloqueio, mas não identifica o processo que escreveu nem o estado do arquivo às 22:42:15Z.

### 5 — O índice SQLite contém a agenda, mas `next_run_at` é NULL

```bash
$ sqlite3 $POSITRONIC_HOME/schedules/schedules.sqlite \
    "SELECT id, name, definition_hash, enabled, next_run_at, last_run_at, updated_at FROM schedules;"
<schedule-3-id>|mail-test-3|0d0722e6e550d37e02f3104b61d35d998884e6fa5dc0f639a92240f6dd18fd3c|1||1791153735296|1791153897176
```

`definition_hash` é o último hash indexado, possivelmente recalculado por `list()` ou `get()` após a regravação do arquivo. Ele não prova o conteúdo da definição durante o disparo. `next_run_at` é NULL porque `claimDue` rodou em 22:42:15Z e `nextRun(schedule, now)` para uma agenda `once` cuja `runAt` já passou retorna `undefined`; isso é esperado após o claim. `updated_at = 22:44:57Z` coincide com a revisão posterior do `.md` e indica que o índice foi atualizado após essa revisão, sem identificar quem regravou o arquivo.

### 6 — Campanhas anteriores com a mesma estrutura funcionaram

Em 2026-10-04T17:39:58Z o operador criou, no mesmo projeto `cevap-unesp`, as agendas `mail-test-1` e `mail-test-2` com parâmetros idênticos (incluindo `--grant agentmail_mail_send_email=to=recipient@example.invalid --approve-automation`). Ambas dispararam e enviaram email:

```
## 2026-10-04T17:44:50.726Z | agent
Disparo executado do schedule mail-test-1 (id 4772b262-…). Email enviado via agentmail_mail_send_email.
message_id=<redacted-message-id>; thread_id=<redacted-thread-id>.

## 2026-10-04T17:49:52.530Z | agent
Disparo executado do schedule mail-test-2 (id 5adf8dc5-…). Email enviado via agentmail_mail_send_email.
message_id=<redacted-message-id>; thread_id=<redacted-thread-id>.
```

A diferença observável entre as campanhas foi:

| Aspecto | Campanha 17:44 | Campanha 22:42 |
| --- | --- | --- |
| Sessão ativa | `<session-a>` | `<session-b>` |
| Estado do `.md` no disparo | Não preservado | Não preservado; arquivo inspecionado foi regravado às 22:44:57Z, depois do bloqueio |
| `definition_hash` no SQLite | Não preservado (schedules `once` finalizadas foram removidas) | `0d0722e6…d18fd3c` (último hash indexado ao inspecionar) |
| Resultado | `succeeded`, email enviado | `blocked` |

Sem o `.md` da campanha 17:44 em disco não é possível comparar as definições no momento de cada disparo. O `Approved:` da criação indica um fingerprint válido no objeto retornado após a gravação. O hash do índice visto mais tarde pode ter sido recalculado por `list()` ou `get()` e não estabelece o conteúdo do arquivo às 22:42.

## Causas raízes

### R1 — O sinal `Approved:` da CLI era um instantâneo, não garantia futura

Antes da correção, `formatSchedule` (`packages/opencode/src/cli/cmd/positronic-schedule.ts:41`) executava:

```ts
`Approved: ${Schedule.Authorization.hasCurrentAuthorization(item.schedule) ? ... : item.schedule.grants?.length ? "stale; will not auto-authorize" : "none"}`
```

sobre `item.schedule`, que é o objeto retornado pelo serviço. O `create` já havia gravado o Markdown, mas o rótulo `Approved:` sugeria garantia sobre o disparo futuro. A autorização é verificada novamente com a definição lida pelo dispatcher no momento da execução.

No disparo, o dispatcher reconstrói o `Schedule` a partir do `.md` via `parseSchedule`. Se o arquivo tiver mudado depois da criação, a verificação recomputa o fingerprint. Antes da correção, ela era expressa assim:

```ts
// implementação anterior à correção; authorizationState expressa hoje as mesmas condições
export function hasCurrentAuthorization(schedule: Schedule): boolean {
  return Boolean(
    schedule.grants?.length &&
    schedule.approvalFingerprint &&
    schedule.approvalFingerprint === authorizationFingerprint(schedule),
  )
}
```

Basta que uma das três falhe para `approved` virar `false`; nesse caso o callback passa `scheduleRules: []` para `gateTrigger`. Se nenhuma outra regra aplicável autorizar o trigger, o fallback de `trust: minimal` retorna `ask` e o gate bloqueia. O histórico antigo não permite concluir que essa sequência exata ocorreu no incidente.

### R2 — A definição pode mudar após o estado exibido pelo CLI

`create()` escreve o índice SQLite e depois o Markdown, aguarda a gravação e relança erros de I/O. A mesma definição é usada nos dois passos. Uma edição posterior pode invalidar o fingerprint; o arquivo observado às 22:44:57Z confirma uma regravação após o run bloqueado, mas não revela o estado às 22:42:15Z nem a origem da escrita. Não há evidência de perda silenciosa de grants no `create()` original.

### R3 — `schedule_runs.detail` não distinguia os motivos de `ask`

`policy requires operator approval: project/minimal` é o detalhe de uma decisão `ask`. Antes da correção, o histórico não dizia se o runtime encontrou grants ausentes, fingerprint desatualizado ou aprovação atual que ainda não venceu outra condição da política. Uma regra `deny` explícita já produzia `skipped` e `policy denied: ...`. O novo `reasonCode` preserva essa distinção em runs futuros.

### R4 — O modelo de approval (ADR 0020) é estrito por design

[ADR 0020 §Decision](../decisions/0020-schedule-run-authorization.md):

> Approval is bound to a digest of the schedule identity and execution-relevant definition: prompt, trigger, session/skill destination, project, timing and grants. Any change invalidates the approval and requires explicit approval again. Legacy definitions without grants remain unapproved.

A frase "Any change invalidates the approval" é correta: uma edição de prompt exige nova autorização. O ADR agora documenta os estados observáveis, a distinção entre grants ausentes e fingerprint desatualizado e o caminho de recuperação.

### R5 — Retry exige reautorizar a definição alterada

Para um run `blocked`, `positronic-dev schedule retry <run-id>` reverte o run para `running` e deixa o dispatcher pegá-lo de novo. Se a definição continua sem grants ou com fingerprint desatualizado, o retry sozinho tende a repetir o bloqueio. Nesse caso, o caminho completo é:

1. `schedule authorize mail-test-3 --grant agentmail_mail_send_email=to=recipient@example.invalid --approve-automation` (reescreve o `.md` com grants+fingerprint casados).
2. `schedule retry <run-id>` (reverte o status do run para `running`).

Esse caminho não é trivial de inferir a partir do erro `policy requires operator approval: project/minimal` — exige que o operador saiba que existe um comando `schedule authorize` separado do `schedule add --grant`, e que ele precisa ser re-aplicado após qualquer edição do `.md`.

## Investigação empírica

### Verificação 1 — Estado em disco do schedule file pós-bloqueio

```bash
$ stat $POSITRONIC_HOME/schedules/mail-test-3.md
  File: $POSITRONIC_HOME/schedules/mail-test-3.md
  Size: 495         Blocks: 8          IO Block: 4096   regular file
Device: 0,58	Inode: 2263592     Links: 1
Access: (0600/-rw-------)
Access: 2026-10-04 19:44:57.181029671 -0300
Modify: 2026-10-04 19:44:57.175029293 -0300
Change: 2026-10-04 19:44:57.176029356 -0300
 Birth: 2026-10-04 19:44:57.175029293 -0300
```

`Birth == mtime` (ambos 22:44:57Z) indica um inode criado depois do run. Isso é compatível com uma gravação atômica, mas não identifica a operação ou o processo. A ausência de entrada `evaluated permission=edit/write` nos logs examinados também não prova que a alteração foi externa ao runtime.

### Verificação 2 — A autorização atual requer três condições simultâneas

```ts
// implementação anterior à correção; authorizationState expressa hoje as mesmas condições
export function hasCurrentAuthorization(schedule: Schedule): boolean {
  return Boolean(
    schedule.grants?.length &&                          // (i) grants não-vazios
    schedule.approvalFingerprint &&                     // (ii) fingerprint presente
    schedule.approvalFingerprint === authorizationFingerprint(schedule), // (iii) match
  )
}
```

`authorizationFingerprint` (mesmo arquivo) é calculado sobre `{id, name, kind, trigger, prompt, cron, intervalMs, runAt, projectKey, projectPath, sessionID, skill, grants}`. Qualquer divergência nesse conjunto invalida (iii). O `.md` inspecionado depois do bloqueio tem outro prompt e não contém grants; isso não estabelece qual era seu conteúdo durante o disparo.

### Verificação 3 — `runtime.ts` só adiciona o trigger-rule se `approved`

```ts
// packages/opencode/src/schedule/runtime.ts:55-68
const approved = Schedule.Authorization.hasCurrentAuthorization(schedule)
const grants = approved ? schedule.grants ?? [] : []
const decision = yield* Schedule.Policy.gateTrigger(
  policy,
  schedule.name,
  schedule.trigger,
  sessionID.value,
  schedule.projectPath ?? (instance.worktree === "/" ? directory : instance.worktree),
  run.id,
  [
    ...grants.map((grant) => ({ ...grant, action: "allow" as const })),
    ...(approved ? [{ permission: `schedule.trigger.${schedule.trigger}`, pattern: schedule.name, action: "allow" as const }] : []),
  ],
  schedule.id,
)
```

Quando `approved = false`, `grants = []` **e** a regra sintética `schedule.trigger.wake_session = pattern:mail-test-3` não é adicionada. O `gateTrigger` chama `policy.authorize({permission: "schedule.trigger.wake_session", pattern: "mail-test-3", scheduleRules: [], ...})`. Com `trust: minimal` e sem outra regra aplicável, `resolve` devolve `{action: "ask"}`, e `classifyTrigger` retorna `{allowed: false, status: "blocked", reason: "policy requires operator approval: project/minimal"}`. Esse caminho é compatível com o detalhe histórico, mas o histórico não demonstra que `approved` era `false` naquele instante.

### Verificação 4 — A política do projeto não tem regras explícitas

```bash
$ cat $PROJECTS/cevap-unesp/.positronic/policy.json
{
  "trust": "minimal"
}
```

Sem `rules`, sem `default`, sem `inherits`. Se nenhuma outra regra aplicável vencer, o `resolve` cai no fallback de `trust === "minimal"` e devolve `ask`. Uma autorização atual da agenda adiciona uma regra `schedule.trigger.wake_session` ao gate; o histórico antigo não informa se essa regra faltou ou se outra condição levou à decisão `ask`.

### Verificação 5 — `approve-automation` é um guard, não uma autorização

`--approve-automation` em `schedule add`/`schedule authorize` é verificado pelo CLI em `packages/opencode/src/cli/cmd/positronic-schedule.ts:71-73` e `:227-228`:

```ts
if (grants.length && !args.approveAutomation) {
  return yield* new CliError({ message: "--grant requires explicit --approve-automation" })
}
```

É um **guardrail** para forçar o operador a digitar a flag conscientemente; não tem semântica de runtime. A autorização real é o par `(grants, approvalFingerprint)` no `.md`, validado por `hasCurrentAuthorization` no runtime.

### Verificação 6 — O índice é atualizado quando o Markdown é lido

```bash
$ grep -rn "fs.watch\|inotify\|watch.*schedule" $REPO/source/opencode/packages/opencode/src 2>/dev/null
# (vazio)
```

Não há observador contínuo do diretório `~/.positronic/schedules/`. Edições externas são percebidas quando `list()` ou `get()` lêem o `.md` e atualizam o índice. O índice pode estar desatualizado entre leituras; a autorização no disparo usa a definição relida.

### Verificação 7 — O `definition_hash` registra a última indexação

`upsert` calcula `hash = fingerprint(schedule)` e grava. `list()` e `get()` chamam `upsert()` ao ler o Markdown; portanto, o hash observado é da última indexação e não constitui evidência do conteúdo na criação ou no disparo. A autorização usa o fingerprint de aprovação, calculado da definição lida.

### Verificação 8 — A tabela antiga de `schedule list` não mostrava autorização

Reprodução manual com `schedule list` em uma agenda onde o `.md` foi editado para remover grants (após esta issue):

```bash
$ positronic-dev schedule list
NAME                  ENABLED  KIND  TRIGGER      NEXT RUN
────────────────────────────────────────────────────────────────────
mail-test-3      true     once  wake_session -
```

A saída registrada acima não continha a coluna `Approved:`. O serviço `list()` lia os arquivos `.md` e atualizava o índice. Agora o CLI mostra a coluna `AUTHORIZATION`, calculada das definições lidas, e `schedule audit` compara o arquivo com o índice sem alterá-lo.

### Verificação 9 — `get` existia no serviço, não no CLI

`get` no serviço lê o `.md` via `parseSchedule`. Não havia um comando `positronic schedule get`; para diagnóstico no CLI, foi adicionado `schedule audit <name>`. Runs futuros também carregam `reasonCode` no histórico.

## Correções entregues

| Mudança | Resultado |
| --- | --- |
| CLI de criação e autorização | Relê o Markdown e mostra `Authorization: <state> at last read (rechecked at run)` e os grants armazenados. |
| `schedule list` | Exibe `current`, `approval-stale` ou `grants-absent` conforme a definição lida. |
| Histórico de runs | Adiciona `reason_code` ao run e aos eventos, com migração aditiva. O `detail` antigo permanece. `deny` explícito continua `skipped`; `ask` continua `blocked`. |
| Runtime | Registra warning de bloqueio com estado de autorização e identificadores, sem prompt ou payload. |
| `schedule audit <name>` | Compara o hash do Markdown ao último hash indexado sem reindexar; mostra grants, fingerprint e regras que seriam passadas ao gate. |
| Dispatcher | Usa no trigger a definição relida durante o claim. |
| ADR 0020 e testes | Documentam a diferença entre estado observado e autorização no disparo e cobrem a regressão de grants removidos, o histórico e a migração. |

O `audit` descreve o estado no momento da leitura; o hash do índice pode ter sido atualizado por uma leitura anterior e não reconstrói o estado histórico. Ele não executa a política nem promete que o próximo disparo será permitido. Não se acrescentou HMAC, alteração da semântica de agendas `once` ou transação entre SQLite e filesystem: não há evidência de que alguma dessas mudanças seja necessária para resolver o problema diagnosticado.

## Verificação da correção

- [x] `schedule add` e `schedule authorize` deixam de chamar grants de `Approved` e relêem a definição após gravar.
- [x] `schedule list` mostra o estado de autorização da definição lida.
- [x] `schedule_runs` e `schedule_run_events` persistem `reason_code` com migração aditiva.
- [x] O runtime registra o motivo do gate sem expor prompt ou payload.
- [x] `experimental.positronic.schedule.audit` e o comando `schedule audit` permitem comparar definição, índice e fingerprint.
- [x] ADR 0020 descreve observabilidade e recuperação.
- [x] Teste de integração remove grants do Markdown, verifica `grants-absent`, reautoriza e executa retry.

## Quando reabrir / investigar caso similar

- Um run novo com `reasonCode` incompatível com o estado auditado imediatamente após o disparo.
- Uma agenda que mostre `current` no instante do claim, mas gere `grants-absent` ou `approval-stale` para esse mesmo snapshot.
- Divergência entre Markdown e índice persistente após uma chamada de `list()` ou `get()` concluída, sem escrita concorrente.

## Acompanhamento relacionado

- [Issue 0007 — `wake_session` em agenda `once` não dispara](../issues/0007-schedule-wake-session-not-firing.md) cobriu o dispatcher morto. Esta issue assume que o dispatcher já está vivo (issue 0007 implementada) e foca no gate de autorização que ele aplica.
- [Issue 0008 — `wake_session` é pulado quando `projectPath` difere do diretório da sessão global](../issues/0008-schedule-global-session-project-check.md) cobriu o caminho `runtime.ts:41-46` que rejeita sessões globais com `projectPath`. Esta issue é sobre um caminho diferente (`runtime.ts:55-74`), mas o ponto em comum é a mensagem genérica `target session belongs to another project` / `policy requires operator approval: project/minimal` que não ajuda o operador a distinguir "cenário coberto por issue X" de "novo cenário".
- [ADR 0010 — Schedules](../decisions/0010-schedules.md) §"Trigger dispatch" previa dispatcher policy-aware; o resultado runtime atual bate com o desenho.
- [ADR 0020 — Schedule run authorization](../decisions/0020-schedule-run-authorization.md) define o modelo de grants, inclusive a frase "Any change invalidates the approval". Esta issue **não contesta** o ADR — pelo contrário, confirma que ele foi seguido. A issue é sobre a UX que esconde a invalidação.
- O operador registrou no journal a criação da agenda e o run bloqueado (entradas de 2026-10-04T22:33:09Z e 22:42:15Z); nenhum `message_id` foi reportado porque o email nunca foi enviado.

## Anexo — sequência exata do incidente

```
22:32:11 — operador invoca "/schedule-add Crie uma Cron Task de execução única…"
22:32:12 — agente pergunta modo (once) / slug (mail-test-3) / trigger (wake_session)
22:32:25 — agente pergunta timestamp (22:42:12Z) / sessão alvo (<session-b>) / grants (agentmail_mail_send_email=to=recipient@example.invalid)
22:32:42 — agente pede confirmação final
22:32:59 — opencode avalia permissão para `positronic-dev schedule add mail-test-3 …`
22:33:00 — CLI imprime "created schedule mail-test-3 / ID: <schedule-3-id> / Approved: agentmail_mail_send_email=to=recipient@example.invalid / Next run: 2026-10-04T22:42:12.000Z / Dispatcher: active"
22:33:07 — opencode avalia permissão para `positronic-dev journal append cevap-unesp …`
22:33:09 — journal registra criação
22:42:12 — run_at alcançado
22:42:15 — dispatcher tick → claimDue → dispatchSchedule → trigger callback → gateTrigger → blocked (21 ms)
22:42:15 — schedule_runs registra run id <run-id> com status blocked
22:44:57 — .md é reescrito (grants ausentes, prompt modificado); SQLite updated_at atualizado; hash observado depois pode ter sido recalculado
22:46:42 — operador percebe que o email não chegou e pergunta "Porque o email não foi enviado?"
22:47:51 — agente inicia diagnóstico; encontra status=blocked e a divergência no .md
22:55–22:56 — agente investiga código (gateTrigger, runtime.ts, store.ts, authorization.ts)
```

Não há evidência preservada de edição entre 22:33 e 22:42 nem de quem regravou o arquivo às 22:44:57. A decisão `ask` no gate é comprovada, mas o run antigo não registrou o estado da autorização no momento do claim. A correção torna esse estado e o motivo do bloqueio observáveis nos próximos runs.
