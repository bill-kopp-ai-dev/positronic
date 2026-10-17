# Issue 0008 — `wake_session` é pulado quando o `projectPath` da agenda difere do diretório de uma sessão "global"

| Campo | Valor |
| --- | --- |
| Status | Resolvido no código; validação operacional pendente |
| Severidade | Alta — quebra o caso "operador cria agenda via CLI, quer que ela dispare contra a sessão ativa atual, mesmo que a sessão seja `global`" |
| Projeto em que estamos trabalhando | `cevap-unesp` (`trust=minimal`, política mínima, sessão ativa `ses_ef85fe539ffeg4JRIsCrb5UffE`) |
| Projeto a que esta issue é atribuída | `alternative-positronic` (fork tracking — submódulo `source/opencode`); o bug está em código do runtime de schedule |
| Componente | `packages/opencode/src/schedule/runtime.ts:41-46`; transitivamente `packages/positronic-schedule/src/dispatcher.ts` (não verifica `projectPath`, apenas encaminha o run ao trigger) |
| Comportamento reproduzido em | sessão ativa `ses_ef85fe539ffeg4JRIsCrb5UffE` (opencode), projeto `global` (`directory=/home/bill`, `project_id=global` no `opencode-local.db`), agendas `teste-1-willkopp` (`id 82e7bcb3-75e1-4fa8-a704-d7889a8962e2`) e `teste-2-willkopp` (`id 5f885358-35e5-41e7-a7da-4ecba39e6d95`), criadas em 2026-10-04T16:00Z com `--project-path /home/bill/Projects/cevap-unesp --session ses_ef85fe539ffeg4JRIsCrb5UffE --trigger wake_session` e grant `agentmail_mail_send_email=to=willkopp@gmail.com` aprovado via `--approve-automation` |
| Aberto em | 2026-10-04 |
| Origem | operador invocou `/schedule-add "Vamos fazer um teste, crie duas tasks para enviar emails de teste para <willkopp@gmail.com>. O primeiro email 'teste 1' deve ser enviado daqui a cinco minutos e o segundo email 'teste 2' deve ser enviado daqui a 15 minutos"` |

## TL;DR

As agendas foram persistidas com sucesso, o dispatcher reconheceu o `run_at` e tentou disparar `wake_session`, e o gate de policy passou (graças ao grant pré-aprovado). **Mas o trigger é pulado com `target session belongs to another project`** porque:

- a agenda tem `projectPath = /home/bill/Projects/cevap-unesp` (veio do `--project-path` que o agente passou);
- a sessão alvo (`ses_ef85fe539ffeg4JRIsCrb5UffE`) pertence ao projeto `global` do opencode, com `directory = /home/bill`;
- `relative("/home/bill/Projects/cevap-unesp", "/home/bill") === "../../"`, que começa com `..` e dispara o `return { status: "skipped", detail: "target session belongs to another project" }` em `runtime.ts:44`.

O operador pediu que esse comportamento fosse revisado: "as tasks são atribuídas globalmente, isso está certo, o problema é que tudo que é global deveria ser executado independentemente do projeto". Isto é, **uma sessão `global` (não associada a um projeto) deveria poder ser acordada por agendas que tenham `projectPath`, porque a sessão não está acoplada a nenhum projeto específico**. Hoje, a checagem assume implicitamente "se há `projectPath`, então a sessão também está vinculada ao mesmo projeto", o que é falso para sessões globais.

## Sintomas observados

### 1 — Agendas criadas, grants OK, mas `skipped`

```bash
$ positronic schedule add teste-1-willkopp \
    --once '2026-10-04T16:04:52Z' \
    --trigger wake_session \
    --session ses_ef85fe539ffeg4JRIsCrb5UffE \
    --project-path /home/bill/Projects/cevap-unesp \
    --grant 'agentmail_mail_send_email=to=willkopp@gmail.com' \
    --approve-automation
created schedule teste-1-willkopp
ID:       82e7bcb3-75e1-4fa8-a704-d7889a8962e2
Enabled:  true
Schedule: 2026-10-04T16:04:52.000Z
Trigger:  wake_session
Approved: agentmail_mail_send_email=to=willkopp@gmail.com
Next run: 2026-10-04T16:04:52.000Z
Dispatcher: active
```

(equivalente para `teste-2-willkopp`, `id 5f885358-35e5-41e7-a7da-4ecba39e6d95`, `run_at 2026-10-04T16:14:55Z`.)

### 2 — Disparo foi registrado, mas pulado

```bash
$ positronic schedule history 82e7bcb3-75e1-4fa8-a704-d7889a8962e2
[
  {
    "id": "c92d5945-5f49-47d4-99e3-e3128f18bbb3",
    "scheduleID": "82e7bcb3-75e1-4fa8-a704-d7889a8962e2",
    "startedAt": 1791129896036,
    "finishedAt": 1791129896065,
    "status": "skipped",
    "attempts": 1,
    "detail": "target session belongs to another project",
    …
  }
]
```

(mesma história para `5f885358-35e5-41e7-a7da-4ecba39e6d95`.)

### 3 — A sessão é `global`, não um projeto de usuário

```bash
$ sqlite3 /home/bill/.positronic/runtime/data/opencode/opencode-local.db \
    "SELECT id, project_id, title, directory FROM session WHERE id='ses_ef85fe539ffeg4JRIsCrb5UffE';"
ses_ef85fe539ffeg4JRIsCrb5UffE|global|Scheduling test email tasks|/home/bill
```

`project_id = "global"`, `directory = "/home/bill"`. Nenhum outro projeto do opencode contém essa sessão. O `project.json` do projeto `cevap-unesp` existe em `/home/bill/Projects/cevap-unesp/.positronic/project.json`, mas a sessão ativa do operador não foi aberta naquele diretório — ela vive em `$HOME`, no projeto global.

### 4 — Estado da agenda em arquivo

```yaml
# /home/bill/.positronic/schedules/teste-1-willkopp.md
---
schema_version: 1
id: "82e7bcb3-75e1-4fa8-a704-d7889a8962e2"
name: "teste-1-willkopp"
enabled: true
kind: "once"
trigger: "wake_session"
run_at: 1791129892000
project_path: "/home/bill/Projects/cevap-unesp"   # <— campo herdado de --project-path
session_id: "ses_ef85fe539ffeg4JRIsCrb5UffE"
grants: [{"permission":"agentmail_mail_send_email","pattern":"to=willkopp@gmail.com"}]
…
```

## Causa raiz

`packages/opencode/src/schedule/runtime.ts:40-46`:

```ts
const directory = target.value.directory
if (schedule.projectPath) {
  const path = relative(schedule.projectPath, directory)
  if (path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path)) {
    return { status: "skipped" as const, detail: "target session belongs to another project" }
  }
}
```

A intenção declarada é "se a agenda está vinculada a um projeto (`projectPath` definido), então a sessão precisa estar dentro daquele projeto para disparar". A condição `path === ".." || path.startsWith("..") || isAbsolute(path)` testa exatamente isso.

O problema é que essa condição trata qualquer "fora do `projectPath`" como falha, inclusive a relação "global contém o `projectPath`":

- `projectPath = /home/bill/Projects/cevap-unesp`
- `directory  = /home/bill` (sessão global, pai do `projectPath`)
- `relative(projectPath, directory) = "../../"` → começa com `..` → `skipped`

Mas a sessão é **global** (`project_id = "global"` no `opencode-local.db`). Por construção, sessões globais não pertencem a nenhum projeto de usuário e devem poder ser acordadas por agendas independentemente do `projectPath`. A checagem assume incorretamente que "qualquer sessão com diretório fora do `projectPath` pertence a outro projeto"; para sessões globais isso é falso — ela está *acima* do `projectPath`, não em outro.

## Investigação empírica

### Verificação 1 — A sessão é global e foi aberta em `$HOME`

```bash
$ sqlite3 /home/bill/.positronic/runtime/data/opencode/opencode-local.db \
    "SELECT id, project_id, directory FROM session ORDER BY time_updated DESC LIMIT 3;"
ses_ef85fe539ffeg4JRIsCrb5UffE|global|/home/bill
ses_ef9431c07ffePPJYOshfDysxwf|global|/home/bill/.positronic
ses_ef8e109d6ffecVl7OM2EQFSKfR|global|/home/bill
```

Todas as sessões recentes do operador que disparam `wake_session` são `project_id=global`. O `$POSITRONIC_HOME/journals/.../JOURNAL.md` confirma a sessão ativa atual.

### Verificação 2 — O grant do `agentmail` está aplicado na agenda

```yaml
# /home/bill/.positronic/schedules/teste-1-willkopp.md
grants: [{"permission":"agentmail_mail_send_email","pattern":"to=willkopp@gmail.com"}]
```

E `positronic schedule add` imprimiu `Approved: agentmail_mail_send_email=to=willkopp@gmail.com` na criação. O grant está OK; o gate de policy não é o bloqueio aqui.

### Verificação 3 — A checagem está concentrada num único `if`

```bash
$ grep -n "target session belongs to another project" /home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/schedule/runtime.ts
44:          return { status: "skipped" as const, detail: "target session belongs to another project" }
```

Uma única ocorrência no monorepo. A correção é uma única condição de guarda adicional.

### Verificação 4 — A agenda anterior sem `projectPath` teve falha diferente

A agenda `email-resumo-billkopp-retry` (`id b4264a88-1c24-4375-a7b2-9cd11de351ac`, criada em 2026-10-04T13:35:21Z) **não** tinha `projectPath` no arquivo (foi criada sem `--project-path`). O run foi pulado com `policy did not allow trigger` (issue 0007, ADR 0020). Esse é um caminho de falha separado — sem `projectPath`, a checagem nem é executada. O bug atual surge **especificamente** quando o operador adiciona `--project-path` e a sessão é global.

### Verificação 5 — O dispatcher em si não conhece `projectPath`

`packages/positronic-schedule/src/dispatcher.ts` não lê `schedule.projectPath`; apenas chama `options.trigger(schedule, run)`. A lógica está toda no adapter do `opencode serve` em `runtime.ts`. Corrigir em `runtime.ts` é o caminho natural.

### Verificação 6 — O `projectPath` herdado do `--project-path` é o que criou a discrepância

Quando o agente chamou `positronic schedule add … --project-path /home/bill/Projects/cevap-unesp`, o CLI herdou `projectPath` daquele flag. Sem o flag (caso `email-resumo-billkopp-retry`), `projectPath` fica vazio e o `if` é pulado. A correção pode estar em qualquer um dos lados:

- **Lado runtime** (`runtime.ts`): não exigir containment quando a sessão é global.
- **Lado CLI** (`packages/opencode/src/cli/cmd/positronic-schedule.ts`): não aceitar `--project-path` quando a sessão alvo for global, ou gravá-lo vazio.
- **Lado schema** (`packages/positronic-schedule/src/schema.ts`): separar `projectPath` (vinculação a projeto) de `globalScope` (aplicável a qualquer sessão).

A primeira é a menos invasiva e o operador pediu explicitamente a semântica "global = independente do projeto".

## Correções propostas

| # | Correção | Custo | Benefício |
|---|---|---|---|
| 1 | **Permitir disparo quando a sessão é `global`** mesmo com `projectPath` definido. Em `runtime.ts:41`, adicionar `&& target.value.projectID !== "global"` (ou comparar `target.value.parentID` / diretório) à condição do `if`. Sessões com `projectID` definido continuam restritas ao `projectPath` (preserva a checagem original). | ~2 LOC | Corrige a semântica "global = independente do projeto". Não muda comportamento para agendas com sessão de projeto. |
| 2 | **Não exigir `projectPath` para sessões `global` no CLI**. Em `packages/opencode/src/cli/cmd/positronic-schedule.ts`, quando o agente passa `--session <id-global>` (verificado via opencode DB), o CLI grava `projectPath` vazio no Markdown mesmo que o usuário tenha passado `--project-path`. | ~10 LOC + um lookup ao opencode DB no caminho de add | Torna a CLI honesta: se o destino é global, o flag não tem função. |
| 3 | **Distinção `projectPath` vs `globalScope` no `Schedule` schema (`packages/positronic-schedule/src/schema.ts`)**. `projectPath` mantém semântica "vinculado a este projeto"; `globalScope: true` é mutuamente exclusivo e significa "aplicável a qualquer sessão, inclusive global". CLI oferece `--global` em vez de `--project-path` quando apropriado. | ~20 LOC + migração | Modelo mais limpo; alinha com a intuição do operador ("tasks globais"). |
| 4 | **Telemetria**: quando o `runtime.ts` pula com `target session belongs to another project`, registrar também `project_id` da sessão e a relação `relative(...)` no log estruturado, para facilitar diagnóstico futuro. | ~3 LOC | Observabilidade; detecta esse mesmo bug em outros formatos. |
| 5 | **Teste de regressão em `packages/opencode/test/`**: criar sessão `global`, criar agenda com `--project-path` apontando para um subdiretório de `$HOME`, esperar o `run_at`, verificar que `schedule history <id>` tem 1 run `succeeded` (não `skipped`). | ~30 LOC + um helper de boot | Bloqueia regressão. Complementa o teste HTTP da issue 0007. |

## Recomendação

Implementar **1 + 4 + 5** em um único PR focado em "agendas devem disparar contra sessões globais". 1 corrige o bug, 4 instrumenta, 5 blinda. 2 e 3 são melhorias ergonômicas que podem esperar uma issue separada.

Caso 1 exija refactor estrutural (e.g., porque a leitura de `projectID` da sessão não está disponível no adapter), abrir como fast-follow e aplicar **3** que elimina a ambiguidade na origem.

## Próximos passos

- [x] Aplicar a guarda `target.value.projectID !== ProjectV2.ID.global` no runtime.
- [x] Adicionar log estruturado com `sessionProjectID` e `relativePath` na rejeição de escopo.
- [x] Criar teste de regressão com sessão global, `projectPath` e run `succeeded`.
- [x] Preservar a rejeição de sessão de outro projeto e testar `deny` da policy do projeto nas ferramentas do run global.
- [x] Atualizar ADR 0010 com a semântica de sessão global e `projectPath`.
- [x] Esclarecer na CLI que `--project-path` define o escopo da policy e restringe apenas sessões vinculadas a projeto.

## Resolução implementada

O [plano de execução](../plans/closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md)
detalha o contrato e a verificação. O runtime identifica uma sessão global pelo
`projectID`, sem inferir seu escopo pelo diretório. O `projectPath` aprovado da
agenda é propagado ao contexto transitório do run para que trigger e ferramentas
consultem a mesma policy de projeto. Grants e `deny` mantêm a precedência da
ADR 0020. O diretório de trabalho da sessão não muda.

A suíte HTTP de schedule passou com 7 testes; o typecheck de `packages/opencode`
também passou. O teste de `deny` usa uma ferramenta local e confere o audit com
IDs da agenda e do run. Ainda não foi feito um disparo operacional com envio de
email. As duas ocorrências `skipped` documentadas acima são terminais e precisam
ser recriadas se o operador desejar repeti-las.

## Acompanhamento relacionado

- Issue 0007 fechou a ausência do dispatcher de `wake_session`. A presente issue cobre o segundo blocker percebido em produção após aquela correção.
- ADR 0020 cobre grants e autorização. Não é tocado aqui — o gate de policy não é o gargalo (passou, com `--approve-automation`).
- O operador registrou a sessão de teste como projeto `cevap-unesp` na **state** (`/home/bill/.positronic/state.json: {"activeProjectPath":"/home/bill/Projects/cevap-unesp"}`), mas a sessão ativa está em projeto `global` do opencode. Esse descolamento entre "projeto ativo no estado Positronic" e "projeto da sessão no opencode" é o sintoma de raiz: ao criar agenda sem perceber o descolamento, o agente passou `--project-path` e a checagem quebrou.

## Quando reabrir / quando reabrir similar

- Qualquer capability que tenha um campo de "escopo por projeto" mas não diferencie entre "sessão de projeto" e "sessão global".
- Quando a CLI ganhar um novo flag tipo `--workspace`, `--scope`, `--target-project` que aceite diretórios arbitrários — auditar o adapter correspondente para o mesmo bug.
- Se aparecer um erro `skipped` com detail `target session belongs to another project` mesmo sem `--project-path` ter sido passado pelo operador — significa que algum caminho está gravando `projectPath` no Markdown por conta própria.
