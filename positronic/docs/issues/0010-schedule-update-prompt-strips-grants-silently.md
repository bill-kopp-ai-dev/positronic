# Issue 0010 — `updatePrompt` apaga grants+approval_fingerprint do Markdown silenciosamente; CLI mostra `Authorization: current` e a próxima execução é `blocked: grants-absent`

| Campo | Valor |
| --- | --- |
| Status | Resolvido |
| Severidade | Alta — quebra o caso "operador cria agenda com grants via `schedule add --grant`, edita o prompt por qualquer caminho (HTTP, edição manual, TUI), espera o disparo, descobre que foi bloqueado sem aviso nem rastro"; é o mesmo sintoma externo da issue 0009, mas com causa diferente |
| Projeto em que estamos trabalhando | `cevap-unesp` (`trust=minimal`, sessão ativa `ses_ef6aea18effe3qt2Kg6kH7aAbA`) |
| Projeto a que esta issue é atribuída | `alternative-positronic` (fork tracking — submódulo `source/opencode`); bug em `packages/positronic-schedule/src/store.ts:140-162` + UX do CLI/runtime que não detecta a mudança |
| Componente | `packages/positronic-schedule/src/store.ts:140-162` (`updatePrompt`, especialmente `delete updated.grants` / `delete updated.approvalFingerprint`); `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts:652-660` (`updateSchedulePrompt` chama `updatePrompt` sem reaprovar grants); `packages/opencode/src/cli/cmd/positronic-schedule.ts:42` (`Authorization: <state> at last read`); `packages/positronic-schedule/src/authorization.ts` (`hasCurrentAuthorization`); `packages/opencode/src/schedule/runtime.ts:55-74` (`approved` + `gateTrigger`) |
| Comportamento reproduzido em | agenda `teste-4-willkopp` (`id 8345f89d-70e7-4743-9fe7-87b72e59f531`), criada em 2026-10-04T23:49:26Z no projeto `cevap-unesp` (sessão ativa `ses_ef6aea18effe3qt2Kg6kH7aAbA`) com `--once 2026-10-05T00:03:28Z --trigger wake_session --session ses_ef6aea18effe3qt2Kg6kH7aAbA --project-path /home/bill/Projects/cevap-unesp --prompt "Enviar email para willkopp@gmail.com com assunto 'mais um email' e corpo 'email padrão original'. Reportar message_id no chat e no journal." --grant agentmail_mail_send_email=to=willkopp@gmail.com --approve-automation`. CLI imprimiu `Authorization: current at last read (rechecked at run)` e `Grants: agentmail_mail_send_email=to=willkopp@gmail.com`. Disparo em 2026-10-05T00:03:32Z registrado em `schedules.sqlite` como `blocked` com `reason_code: grants-absent` e `detail: policy requires operator approval: project/minimal`. Email **não** foi enviado. |
| Aberto em | 2026-10-05 |
| Origem | operador invocou `/schedule-add "Agende o envio de um email para <willkopp@gmail.com> para daqui a 15 minutos. O título do email deve ser 'mais um email' e o corpo do email 'email padrão original'."`. Após o disparo não enviar o email, operador pediu investigação (`Porque o email não foi enviado novamente?`). |

## TL;DR

A agenda foi criada com `--grant --approve-automation`; a CLI imprimiu `Authorization: current at last read` e listou o grant; o disparo aconteceu no horário (`2026-10-05T00:03:32Z`, 4 s após `run_at`); o run foi `blocked` com `grants-absent`. O Markdown em disco no instante da auditoria (`~/home/bill/.positronic/schedules/teste-4-willkopp.md`) **não contém `grants:` nem `approval_fingerprint:`**. O inode do arquivo foi recriado em 2026-10-04T23:51:15Z (`Birth == mtime == 23:51:15Z`), enquanto `created_at = 23:49:26Z`. Há um intervalo de 1 min 49 s entre a criação e a regravação, no qual algum caminho reescreveu o arquivo removendo os grants e alterando o prompt.

A causa mais provável é `ScheduleStore.updatePrompt` (`packages/positronic-schedule/src/store.ts:140-162`), que **delibera e remove `grants` e `approvalFingerprint`** quando o prompt é atualizado:

```ts
const updated = { ...current, prompt: prompt.trim(), updatedAt: Math.max(self.now(), current.updatedAt + 1) }
delete updated.grants
delete updated.approvalFingerprint
yield* self.write(path, updated)
```

Esse caminho era exposto pelo endpoint `updateSchedulePrompt` (`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts:652-660`), que aceita `{ prompt, expected }` e chama `schedule.updatePrompt(name, prompt, expected)`. A implementação corrigida mantém os grants e o fingerprint antigo: a alteração do prompt deixa a aprovação `approval-stale`, sem autorizar execução, e a resposta HTTP informa `authorizationInvalidated`. Também era possível que um editor rodasse `schedule authorize ... --revoke` ou que o operador editasse o `.md` manualmente.

A CLI mostra `Authorization: current at last read` no instante da criação. Esse rótulo descreve o que lida do arquivo depois de gravar — está correto naquele instante. **Não há um mecanismo que avise quando a definição em disco diverge do que a CLI mostrou na criação**, nem que `updatePrompt` invalidou a autorização. A issue 0009 atacou o rótulo enganoso da CLI; esta issue ataca a remoção silenciosa de grants quando qualquer caminho altera o prompt.

Resultado concreto: o operador criou a agenda `teste-4-willkopp` com grant explícito, viu `current` na criação, esperou 15 min e descobriu (via `schedule history`) que o run foi `blocked` às 00:03:32Z com `grants-absent`. O email de teste não foi enviado. Em uma campanha paralela (`teste-3-willkopp`, id `9e5ae622-ed99-415e-864e-b582488ea0c7`, journal 2026-10-04T22:33:09Z) o mesmo padrão de comando foi usado e o run **também** terminou em `blocked: grants-absent` (issue 0009 ainda em apuração). A diferença observável é o intervalo entre criação e inspeção: ambas as agendas foram modificadas após `created_at` e antes do disparo, com `updated_at > created_at` e inode recriado.

## Resolução implementada

`updatePrompt` agora preserva os grants e o fingerprint da aprovação anterior.
Como o fingerprint inclui o prompt, uma alteração efetiva deixa o estado como
`approval-stale`: os grants continuam visíveis para revisão, mas não autorizam
a execução até que o operador os aprove novamente. A resposta HTTP sinaliza
`authorizationInvalidated: true` quando uma aprovação antes atual se torna
obsoleta. `schedule audit` mostra o horário da última modificação da definição
e informa que a aprovação não corresponde mais a ela. Esse horário não é
apresentado como horário de aprovação, pois o sistema não mantém esse histórico.

Incluída cobertura para a atualização via store e HTTP. Edição manual que apaga
ambos os campos ainda não deixa histórico recuperável; a auditoria reportará
`grants-absent`, sem afirmar que houve uma aprovação anterior.

## Sintomas observados

### 1 — CLI imprimiu `current` e listou o grant na criação

```bash
$ positronic-dev schedule add teste-4-willkopp \
    --once 2026-10-05T00:03:28Z \
    --trigger wake_session \
    --session ses_ef6aea18effe3qt2Kg6kH7aAbA \
    --project-path /home/bill/Projects/cevap-unesp \
    --prompt "Enviar email para willkopp@gmail.com com assunto 'mais um email' e corpo 'email padrão original'. Reportar message_id no chat e no journal." \
    --grant agentmail_mail_send_email=to=willkopp@gmail.com \
    --approve-automation
created schedule teste-4-willkopp
Name:     teste-4-willkopp
ID:       8345f89d-70e7-4743-9fe7-87b72e59f531
Enabled:  true
Schedule: 2026-10-05T00:03:28.000Z
Trigger:  wake_session
Authorization: current at last read (rechecked at run)
Grants:   agentmail_mail_send_email=to=willkopp@gmail.com
Next run: 2026-10-05T00:03:28.000Z
Dispatcher: active
```

A linha `Authorization: current at last read (rechecked at run)` vem de `formatSchedule` em `packages/opencode/src/cli/cmd/positronic-schedule.ts:42`:

```ts
`Authorization: ${Schedule.Authorization.authorizationState(item.schedule)} at last read (rechecked at run)`,
```

sobre `item.schedule`, que é o objeto retornado por `schedules.get(created.schedule.name)` na linha 93 do mesmo arquivo (o `get` relê o `.md` depois do `create`). O rótulo descreve o que estava no arquivo imediatamente após a gravação. **Não há nenhuma garantia** de que isso valha para o instante do disparo se a definição for alterada depois.

### 2 — Disparo foi registrado, mas bloqueado

```bash
$ positronic-dev schedule history 8345f89d-70e7-4743-9fe7-87b72e59f531
[
  {
    "id": "8012a752-f1d4-54e1-973c-42141b2db0db",
    "scheduleID": "8345f89d-70e7-4743-9fe7-87b72e59f531",
    "startedAt": 1791158612957,
    "finishedAt": 1791158612980,
    "status": "blocked",
    "attempts": 1,
    "detail": "policy requires operator approval: project/minimal",
    "reasonCode": "grants-absent",
    "events": [
      { "at": 1791158612957, "status": "running", "attempt": 1 },
      { "at": 1791158612980, "status": "blocked", "attempt": 1, "detail": "policy requires operator approval: project/minimal", "reasonCode": "grants-absent" }
    ]
  }
]
```

`startedAt = 1791158612957` → `2026-10-05T00:03:32.957Z`, 4 s após `run_at = 1791158608000` (`2026-10-05T00:03:28Z`). A transição `running → blocked` durou 23 ms. Nenhum tool call foi feito; nenhum email foi enviado.

### 3 — O Markdown em disco na inspeção não contém `grants` nem `approval_fingerprint`

```bash
$ cat ~/.positronic/schedules/teste-4-willkopp.md
---
schema_version: 1
id: "8345f89d-70e7-4743-9fe7-87b72e59f531"
name: "teste-4-willkopp"
enabled: true
kind: "once"
trigger: "wake_session"
run_at: 1791158608000
project_path: "/home/bill/Projects/cevap-unesp"
session_id: "ses_ef6aea18effe3qt2Kg6kH7aAbA"
created_at: 1791157766123
updated_at: 1791157875215
---
Enviar email para willkopp@gmail.com com assunto 'esse é o novo corpo do email' e corpo 'email padrão original'. Reportar message_id no chat e no journal.

$ stat ~/.positronic/schedules/teste-4-willkopp.md
  File: ~/.positronic/schedules/teste-4-willkopp.md
  Size: 469         Blocks: 8          IO-Block: 4096   regular file
Device: 0,58        Inode: 2272525      Links: 1
Access: (0600/-rw-------)
Access: 2026-10-04 20:51:15.220205384 -0300
Modify: 2026-10-04 20:51:15.215205119 -0300
Change: 2026-10-04 20:51:15.215205119 -0300
 Birth: 2026-10-04 20:51:15.215205119 -0300
```

Pontos críticos:

| Observação | Implicação |
| --- | --- |
| Sem `grants: [...]` no front-matter | `hasCurrentAuthorization` falha em (i): `schedule.grants?.length` é falsy → `approved = false`. |
| Sem `approval_fingerprint: "..."` | Falha em (ii). A condição (iii) também falharia porque o fingerprint é derivado de (grants + demais campos). |
| `created_at: 1791157766123` (`23:49:26Z`) | A CLI escreveu o arquivo pela primeira vez neste timestamp; a essa hora, o `create()` ainda teria incluído grants+approvalFingerprint. |
| `updated_at: 1791157875215` (`23:51:15Z`) | O arquivo foi regravado 1 min 49 s depois. |
| `Birth == mtime == ctime == 23:51:15Z` | O inode foi recriado em `23:51:15Z`. A gravação atômica (`writeFile` em temp + `rename`, `store.ts:644-647`) sempre cria um novo inode, então isso é compatível com uma regravação legítima via `ScheduleStore.write`. |
| Prompt atual: `'esse é o novo corpo do email'` | Diferente do prompt que o agente passou na criação (`'mais um email'`). A divergência **coincide** com a remoção de grants: `updatePrompt` reescreve o arquivo sem grants. |

### 4 — A auditoria confirma o estado de pós-bloqueio

```bash
$ positronic-dev schedule audit teste-4-willkopp
Name:          teste-4-willkopp
ID:            8345f89d-70e7-4743-9fe7-87b72e59f531
Authorization: grants-absent (from Markdown)
Grants:        0
Fingerprint:   absent
SQLite index:  matches
Markdown hash: a3061c3fbc54b131e04190ae6ef3797d1114e1860adbde30bdd1e53991526c37
Indexed hash:  a3061c3fbc54b131e04190ae6ef3797d1114e1860adbde30bdd1e53991526c37
Trigger rules: 0 would be passed if this schedule reaches the gate
Recovery: positronic schedule authorize <name> --grant permission=pattern --approve-automation
Then retry a blocked run with: positronic schedule retry <run-id>
```

`Authorization: grants-absent` é calculado sobre o `Schedule` lido do `.md` no instante da auditoria (`Schedule.Authorization.authorizationState(item.schedule)` em `positronic-schedule.ts:132`). `Grants: 0`, `Fingerprint: absent` confirmam que a definição em disco não tem grants.

### 5 — O `list` mostra `AUTHORIZATION: grants-absent`

```bash
$ positronic-dev schedule list
Dispatcher: active
NAME  ENABLED  KIND      TRIGGER        AUTHORIZATION   NEXT RUN
─────────────────────────────────────────────────────────────────────────
teste-4-willkopp     true     once      wake_session   grants-absent   -
```

`AUTHORIZATION: grants-absent` é o estado da definição **agora**, não o que foi mostrado na criação.

### 6 — Um novo agendamento criado depois desta issue persiste os grants corretamente

Repro mínimo feito em 2026-10-05T00:26:25Z com `--once 2026-10-05T01:00:00Z --grant agentmail_mail_send_email=to=willkopp@gmail.com --approve-automation`:

```
$ cat ~/.positronic/schedules/dummy-test-repro.md
---
schema_version: 1
id: "7879296f-96a5-4023-b4d0-192ef335df7b"
name: "dummy-test-repro"
enabled: true
kind: "once"
trigger: "wake_session"
run_at: 1791162000000
project_path: "/home/bill/Projects/cevap-unesp"
session_id: "ses_ef6aea18effe3qt2Kg6kH7aAbA"
grants: [{"permission":"agentmail_mail_send_email","pattern":"to=willkopp@gmail.com"}]
approval_fingerprint: "c4a549e8bddf15a717b9e094cf461ea0c49bcfbc8c3f7eb925a6a9e324fd5c1e"
created_at: 1791160135538
updated_at: 1791160135538
---
Repro dummy

$ positronic-dev schedule audit dummy-test-repro
Authorization: current (from Markdown)
Grants:        1
  agentmail_mail_send_email=to=willkopp@gmail.com
Fingerprint:   matches
```

A escrita primária (`schedule create`) **persiste grants** quando o operador passa `--grant`. A divergência entre esta agenda e `teste-4-willkopp` é o que foi feito **entre** `created_at` e `updated_at`. Isso reforça que o problema não é a CLI nem o `create`: é a remoção silenciosa que aconteceu em alguma operação subsequente.

## Causas raízes

### R1 — comportamento encontrado antes da correção: `updatePrompt` removia grants e approvalFingerprint

`packages/positronic-schedule/src/store.ts:140-162`:

```ts
updatePrompt(name: string, prompt: string, expected: Schedule): Effect.Effect<ScheduleWithNextRun, ScheduleError> {
  …
  const updated = { ...current, prompt: prompt.trim(), updatedAt: Math.max(self.now(), current.updatedAt + 1) }
  delete updated.grants
  delete updated.approvalFingerprint
  yield* self.write(path, updated)
  return yield* self.upsert(updated, true)
}
```

O `delete` é intencional pelo desenho da ADR 0020 ("Any change invalidates the approval"). O ADR exige **re-aprovação explícita** após edição. O problema é que **essa re-aprovação nunca é pedida nem sugerida** automaticamente: o operador edita e, sem aviso, a próxima execução será `blocked`.

### R2 — O endpoint HTTP `updateSchedulePrompt` não sinaliza a invalidação

`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts:652-660`:

```ts
const updateSchedulePrompt = Effect.fn("PositronicHttpApi.updateSchedulePrompt")(function* (ctx: {
  params: { name: string }
  payload: { prompt: string; expected: Schedule.Schema.Schedule }
}) {
  if (ctx.payload.expected.name !== ctx.params.name) return yield* new HttpApiError.BadRequest({})
  return yield* schedule
    .updatePrompt(ctx.params.name, ctx.payload.prompt, ctx.payload.expected)
    .pipe(Effect.mapError(asScheduleError))
})
```

A resposta devolve o `Schedule` recarregado (sem grants, sem fingerprint), mas o operador HTTP só vê isso se inspecionar a fundo. A CLI e o `list` mostrariam `grants-absent` em uma próxima leitura — não em tempo de UI.

### R3 — A CLI não mostra histórico de mudanças de autorização

`schedule list` (`positronic-schedule.ts:128-134`) imprime `AUTHORIZATION` por linha, calculada da definição presente. Não há coluna de "aprovado em", "alterado em", "fingerprint válido desde". O operador não consegue distinguir:

- agenda criada há 5s, ainda não autorizada (`grants-absent`),
- agenda criada há 1 ano, com grants, depois editada (`grants-absent` agora),
- agenda criada há 5s, com grants, ainda não modificada (`current`).

Os dois últimos são o que a CLI não consegue diferenciar de uma única olhada.

### R4 — `setGrants` exige `expected` (proteção contra edição concorrente) mas `updatePrompt` apaga sem ressalva

`setGrants` (`store.ts:167-190`) verifica o fingerprint esperado e emite `stale-definition` se a definição mudou desde que o operador viu a agenda. `updatePrompt` aceita `{ prompt, expected }` no mesmo formato, mas não exige que o operador reconheça que está invalidando os grants — o `delete` é silencioso. A proteção por `expected` evita conflito de versão, mas não evita a perda.

### R5 — Edição manual do `.md` tem o mesmo efeito, sem detecção

A store não observa o filesystem (`grep -rn "fs.watch\|inotify" source/opencode/packages` retorna vazio). Edições externas são percebidas no próximo `list()`/`get()`. Sem proteção contra edição direta, a remoção manual de grants pelo operador produz o mesmo `grants-absent` em silêncio.

## Investigação empírica

### Verificação 1 — `schedule add --grant` persiste grants corretamente hoje

```bash
$ positronic-dev schedule add dummy-test-repro \
    --once 2026-10-05T01:00:00Z --trigger wake_session \
    --session ses_ef6aea18effe3qt2Kg6kH7aAbA \
    --project-path /home/bill/Projects/cevap-unesp \
    --prompt "Repro dummy" \
    --grant agentmail_mail_send_email=to=willkopp@gmail.com \
    --approve-automation
…
$ cat ~/.positronic/schedules/dummy-test-repro.md
…
grants: [{"permission":"agentmail_mail_send_email","pattern":"to=willkopp@gmail.com"}]
approval_fingerprint: "c4a549e8bddf15a717b9e094cf461ea0c49bcfbc8c3f7eb925a6a9e324fd5c1e"
…
```

CLI imprimiu `current` e o arquivo gravado tem grants+fingerprint. O problema não está no caminho `create`.

### Verificação 2 — `updatePrompt` apaga grants via HTTP

O endpoint HTTP `updateSchedulePrompt` (`positronic.ts:697-702`) registra `schedule/{name}/prompt`:

```ts
HttpApiBuilder.post(InstanceHttpApi, "/positronic/schedule/{name}/prompt", "/schema", updateSchedulePrompt)
```

(verificar path exato no `routes/instance/httpapi/handlers/positronic.ts` e no `routes/positronic.ts`). O handler chama `schedule.updatePrompt(name, prompt, expected)` que, em `store.ts:140-162`, executa `delete updated.grants` e `delete updated.approvalFingerprint`. Sem reaprovação.

### Verificação 3 — A divergência temporal no `teste-4-willkopp.md` é compatível com `updatePrompt`

| Timestamp (UTC) | Evento |
|---|---|
| `23:48:28Z` | Bash `date -u` no terminal da sessão ativa (`ses_ef6aea18effe3qt2Kg6kH7aAbA`) confirma o instante antes da criação. |
| `23:49:26Z` | `created_at = 1791157766123`. CLI escreveu o `.md` pela primeira vez com grants + fingerprint + prompt original. |
| `23:49:33Z` | `positronic journal append cevap-unesp` registra a criação (journal `J82WGC4caNY0q762KCbsl7tLpgGec-tDDKoCEq1DWZY`). |
| `23:49:33Z–23:51:15Z` | Janela em que nenhum tool call do agente aparece nos logs examinados. Possível edição via HTTP, manual ou pelo operador. |
| `23:51:15Z` | `updated_at = 1791157875215`. Inode recriado. `.md` regravado sem grants, com prompt alterado para `'esse é o novo corpo do email'`. |
| `00:03:32Z` | Disparo: `blocked` com `grants-absent`. |

O intervalo `created_at → updated_at = 109s` é compatível com `updatePrompt` (apaga grants, altera prompt, escreve com novo inode). Também é compatível com edição manual ou `schedule setGrants --revoke` (que deleta grants — ver `store.ts:186-188`), mas a alteração simultânea do prompt aponta mais fortemente para `updatePrompt`.

### Verificação 4 — O `definition_hash` SQLite corresponde ao `.md` pós-regravação

```bash
$ sqlite3 ~/.positronic/schedules/schedules.sqlite \
    "SELECT id, name, definition_hash, enabled, next_run_at, last_run_at, updated_at FROM schedules WHERE id='8345f89d-70e7-4743-9fe7-87b72e59f531';"
8345f89d-70e7-4743-9fe7-87b72e59f531|teste-4-willkopp|a3061c3fbc54b131e04190ae6ef3797d1114e1860adbde30bdd1e53991526c37|1||1791158612957|1791157875215
```

`definition_hash = a3061c3f…26c37` corresponde ao hash do `.md` pós-regravação. O índice foi atualizado quando o dispatcher ou algum `list()`/`get()` releu o `.md`. O hash **não** é evidência do conteúdo em `23:49:26Z`; é o estado atual.

### Verificação 5 — `schedule list` reflete o estado atual, não o histórico

```bash
$ positronic-dev schedule list
Dispatcher: active
NAME  ENABLED  KIND      TRIGGER        AUTHORIZATION   NEXT RUN
─────────────────────────────────────────────────────────────────────────
teste-4-willkopp     true     once      wake_session   grants-absent   -
```

A coluna `AUTHORIZATION` é `grants-absent`. O operador que voltar à CLI depois do disparo vê isso; o que viu `current` na criação não tem como correlacionar.

### Verificação 6 — A campanha `teste-3-willkopp` mostrou o mesmo padrão

A agenda `teste-3-willkopp` (id `9e5ae622-ed99-415e-864e-b582488ea0c7`, criada em 2026-10-04T22:33:00Z) também terminou em `blocked: grants-absent`. O journal registra criação com `--approve-automation` e grant. A issue 0009 documentou esse incidente. O padrão recorrente (`create` → `Authorization: current` → `blocked: grants-absent`) sugere que **uma edição posterior** entre `created_at` e o disparo removeu os grants em ambas as agendas. A campanha de 2026-10-04T17:39:58Z (`teste-1-willkopp` e `teste-2-willkopp`, issue 0008) **executou** com sucesso — a diferença observável é que essas agendas não tinham `updated_at > created_at` antes do disparo.

### Verificação 7 — `setGrants` apaga quando `--revoke` é passado

`packages/positronic-schedule/src/store.ts:186-188`:

```ts
delete updated.grants
delete updated.approvalFingerprint
```

No caminho `setGrants`, `delete` ocorre quando `grants.length === 0` (revoke). Isso é simétrico a `updatePrompt`: ambos removem autorização silenciosamente. A CLI `schedule authorize --revoke` documenta explicitamente que está revogando; `updatePrompt` não tem contraparte.

### Verificação 8 — Não há guardrail que bloqueie edição posterior sem nova aprovação

A ADR 0020 documenta que **"Any change invalidates the approval"**. Isso é a regra. O que falta é o lado da UX: o operador que faz a mudança (HTTP, TUI, manual) não recebe sinal visível de que invalidou a autorização. Não há `warn`, não há mudança de estado observável em tempo de criação.

## Correções propostas e decisão

| # | Correção | Custo | Benefício |
|---|---|---|---|
| 1 | **Devolver um sinal de "autorização invalidada"** em `updatePrompt`. A resposta tem `authorizationInvalidated: true` quando uma aprovação atual se torna obsoleta. Grants e fingerprint antigos são preservados para revisão e permanecem inválidos para execução. | Implementado | O operador recebe sinal em tempo real após editar e pode reaprovar os grants revisados. |
| 2 | **Forçar `reapprove` em `updatePrompt`** quando há grants: exigir `expected.reauth: true` no payload. Sem `reauth`, `updatePrompt` recusa com erro `grants-present-reauth-required` e mantém o prompt antigo. | ~10 LOC + migração do schema do payload HTTP | Impede a remoção acidental de grants sem decisão consciente. |
| 3 | Mostrar `APPROVED_AT` e `MODIFIED_AT` em `schedule list`. | Não implementado: não existe timestamp de aprovação persistido; não inferir esse dado. A coluna atual já mostra `approval-stale`. |
| 4 | **Audit emite aviso para aprovação obsoleta** usando `updatedAt` da definição. | Implementado com ressalva: informa quando a definição foi modificada pela última vez; não afirma quando a aprovação ocorreu. |
| 5 | **Endpoint HTTP `schedule/{name}/update-and-reapprove`** atômico: prompt + grants + `expected` em um único request, sem janela onde a autorização fica inválida. | ~20–30 LOC + schema | Operador que quer editar prompt **e** manter grants tem fluxo único e auditável. |
| 6 | Teste de regressão: criar com grants, chamar `updatePrompt`, verificar grants e fingerprint preservados, estado `approval-stale` e sinal de invalidação. | Implementado em testes do store e HTTP. |
| 7 | Documentar em ADR 0020 a invalidação, preservação dos grants, resposta HTTP e limites de auditoria. | Implementado. |

## Recomendação original

Implementar sinal explícito na resposta da edição e preservar o estado antigo como obsoleto, junto com auditoria e cobertura de regressão. `APPROVED_AT` não deve ser exibido até que o storage tenha histórico de aprovações.

Caso o operador queira editar prompts e manter grants com frequência, **5** vira a melhor opção — fluxo único, atômico, sem janela de invalidação.

## Próximos passos

- [x] `updatePrompt` sinaliza `authorizationInvalidated` quando deixa obsoleta uma aprovação atual e preserva os grants para revisão.
- [x] `schedule list` expõe `approval-stale` pela coluna `AUTHORIZATION`; `schedule audit` mostra o horário da última modificação, sem tratá-lo como `APPROVED_AT`.
- [x] Testes de store e HTTP cobrem `create → updatePrompt → approval-stale`.
- [x] ADR 0020 descreve a invalidação e a reaprovação explícita.
- [ ] Opcional: endpoint HTTP atômico `update-and-reapprove`.

## Acompanhamento relacionado

- [Issue 0009](../issues/0009-schedule-approved-cli-misleading-and-block-diagnostic.md) atacou o **rótulo enganoso** `Approved:` e entregou `Authorization: <state> at last read (rechecked at run)`. Esta issue assume essa correção ativa: o `current` mostrado na criação da `teste-4-willkopp` foi **correto** naquele instante. O problema novo é que **a definição mudou em seguida** e o sistema não tem rastro disso.
- [Issue 0007](../issues/0007-schedule-wake-session-not-firing.md) fechou a ausência do dispatcher. O dispatcher está ativo nesta issue (`Dispatcher: active`); o `gateTrigger` é executado e bloqueia.
- [Issue 0008](../issues/0008-schedule-global-session-project-check.md) cobriu a relação `projectPath` × sessão global. Não relacionada a esta issue.
- [ADR 0020](../decisions/0020-schedule-run-authorization.md) define o modelo de grants, inclusive "Any change invalidates the approval". A regra está sendo seguida literalmente; o problema é a UX que não expõe a invalidação.
- O operador registrou no journal a criação da agenda e o run bloqueado (entradas 2026-10-04T23:49:33Z e a inspeção posterior). Nenhum `message_id` foi reportado porque o email nunca foi enviado.

## Quando reabrir / investigar caso similar

- Qualquer agenda criada com `--grant --approve-automation` que termine em `blocked: grants-absent` apesar do operador não ter editado manualmente nem chamado `schedule authorize --revoke`. Significa que outro caminho (HTTP, TUI, integração) está removendo grants sem aparecer no audit log.
- `schedule list` mostrar `current` para uma agenda e o `history` da mesma mostrar `grants-absent`. Significa divergência entre o que `list` indexou e o que `runtime` releu no claim.
- Operador editar prompt via HTTP e descobrir, no próximo disparo, que os grants sumiram sem nenhum `warn` na resposta HTTP. Cobertura direta desta issue.

## Anexo — sequência do incidente `teste-4-willkopp`

```
23:48:28 — operador invoca "/schedule-add Agende o envio de um email para willkopp@gmail.com para daqui a 15 minutos. O título do email deve ser 'mais um email' e o corpo do email 'email padrão original'."
23:48:28 — agente calcula target 2026-10-05T00:03:28Z (now + 15min)
23:48:42 — agente confirma slug (teste-4-willkopp), trigger (wake_session), grant (agentmail_mail_send_email=to=willkopp@gmail.com)
23:49:26 — positronic-dev schedule add teste-4-willkopp …  (created_at = 1791157766123)
23:49:26 — CLI imprime "created schedule teste-4-willkopp / Authorization: current at last read (rechecked at run) / Grants: agentmail_mail_send_email=to=willkopp@gmail.com"
23:49:33 — positronic-dev journal append cevap-unesp registra criação
23:49:33 — agente aguarda resposta do operador
23:49:33–23:51:15 — janela sem tool calls do agente nos logs. Possível HTTP updatePrompt, edição manual, ou schedule setGrants --revoke.
23:51:15 — inode do .md é recriado (updated_at = 1791157875215). Front-matter perde grants + approval_fingerprint; prompt vira 'esse é o novo corpo do email'.
00:03:28 — run_at alcançado
00:03:32 — dispatcher tick → claimDue → gateTrigger → blocked (23 ms) com reason_code=grants-absent
00:03:32 — schedule_runs registra run id 8012a752-… com status blocked
00:08:33 — operador pergunta "Porque o email não foi enviado novamente?"
00:11–00:13 — agente investiga: encontra audit com grants-absent, divergência de updated_at vs created_at, e a coincidência com delete updated.grants em store.ts:159
```

A causa precisa da regravação em 23:51:15Z não é identificável só pelos artefatos: foi HTTP, manual ou `--revoke`. O ponto da issue é que **qualquer um desses caminhos remove grants em silêncio** e o sistema não oferece nem sinal em tempo real nem diagnóstico em tempo de inspeção.
