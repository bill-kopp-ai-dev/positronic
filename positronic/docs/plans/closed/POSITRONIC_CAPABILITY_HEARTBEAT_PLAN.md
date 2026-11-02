# POSITRONIC_CAPABILITY_HEARTBEAT_PLAN

> **Status:** Histórico da v1 por sessão; substituído pelo [plano global](./POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md). Dados v1 preservados, runtime v1 desativado.
> **Data:** 2026-10-03
> **Owner:** `@positronic/heartbeat` (novo) + `packages/opencode` + `@opencode-ai/tui`
> **Escopo v1:** heartbeat opt-in por sessão
> **Capability namespace:** `experimental.positronic.heartbeat.session.*`
> **ADR:** [0019-heartbeat.md](../decisions/0019-heartbeat.md) — decisão v1 substituída pela v2 global
> **ADRs relacionadas:**
> [0003 — Server mode](../decisions/0003-server-mode.md),
> [0006 — Permissive default](../decisions/0006-permissive-default.md),
> [0010 — Schedules](../decisions/0010-schedules.md),
> [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
> [0017 — Global Agent runtime](../decisions/0017-global-agent-runtime.md).

---

## 0. Decisão executiva

A primeira entrega implementa somente o heartbeat ligado a uma sessão, com o
núcleo da semântica do Hermes que cabe no runtime atual:

- uma definição por `sessionID`;
- intervalo mínimo de 60 segundos;
- execução apenas quando a sessão estiver ociosa;
- ticks perdidos coalescem em uma execução;
- `set`, `status`, `pause`, `resume`, `clear` e `history`;
- estado durável no host que executa a sessão;
- loop de polling dentro de `opencode serve`, sem daemon paralelo;
- turno injetado como mensagem normal de usuário, na mesma sessão e sob as
  permissões normais da sessão.

O heartbeat por agente inspirado no OpenClaw fica como extensão futura. O fork
atual não possui roster/configuração `agents.entries`, sessão principal por
agente, roteador de canais, `commands.ownerAllowFrom`, registro de última
conversa externa, contexto leve ou criação de sessão efêmera. Esses elementos
não pertencem à ADR 0017 existente, que trata identidade global e autenticação
HTTP remota. Definir agora `.agent.*`, `target`, `to`, `lightContext`,
`isolatedSession`, `activeHours`, scratch ou doctor criaria contratos sem
substrato de execução.

O v1 é desativado por padrão: nenhuma sessão recebe heartbeat até o operador
executar `set`. Pausa é explícita; `every = 0` é inválido no contrato de sessão.

### 0.1 Superfícies finais do v1

| Superfície | Entrada |
|---|---|
| Slash conversacional | `/heartbeat [every <interval> <prompt> | status | pause | resume | clear]` e alias `/hb` |
| CLI local | `opencode heartbeat {set,status,pause,resume,clear,history}` |
| HTTP | `/experimental/positronic/heartbeat/session/:sessionID...` |
| TUI | rota `/heartbeat-monitor`, palette e keybind configurável `Ctrl+Shift+H` |

`/heartbeat-monitor` é deliberadamente diferente de `/heartbeat`: o primeiro
abre a interface de gestão; o segundo preserva a sintaxe conversacional com
argumentos. Não registrar duas ações com o mesmo `slashName`.

### 0.2 Correções aplicadas nesta revisão

Esta versão substitui as seguintes premissas incorretas do rascunho inicial:

1. **Numeração da ADR.** A ADR 0018 já é
   [`0018-skill-management.md`](../decisions/0018-skill-management.md). Heartbeat
   usa a próxima posição, 0019. O índice de decisões também precisa receber a
   ADR 0018 existente e passar a indicar 0020 como próximo número livre.
2. **Faseamento.** F2.7 já corresponde à rota `/agent` na ADR 0017 e F4 já foi
   entregue. Este plano usa incrementos `HB0` a `HB4`, sem reaproveitar números
   históricos de fase.
3. **Runtime atual.** Não existe `MessageSession`, `MessageSession.isBusy`,
   `injectUserRoleMessage`, `AgentConfig.list`, `commands.ownerAllowFrom` nem
   `MessageSession.fork({ ephemeral: true })`. A integração real usa
   `SessionStatus.Service`, `SessionRunState.Service`, `SessionPrompt.Service` e
   `InstanceStore.Service` em `packages/opencode`.
4. **Schedules como referência, não como runtime pronto.**
   `@positronic/schedule` fornece um bom padrão de Markdown, SQLite e claim,
   mas seu dispatcher atual é um stub de trigger e não há ticker de schedules
   ligado ao servidor. Heartbeat não deve afirmar que esse loop já existe nem
   depender dele.
5. **Storage único.** Runs de sessão e índice vivem no mesmo
   `heartbeats.sqlite`. A proposta anterior mostrava duas bases e um único DDL
   compartilhado, sem definir em qual base cada tabela seria criada.
6. **CLI.** O CLI deste checkout usa `yargs`, `cmd` e `effectCmd`, não
   `@effect/cli`. Por padrão ele chama o service local por `AppRuntime`; suporte
   a servidor remoto não deve ser prometido.
7. **Capabilities e tools.** Tags `@capability` geram documentação; elas não
   registram automaticamente HTTP endpoints, tools ou permissões. Cada
   superfície é implementada e testada separadamente.
8. **Policy.** Um turno normal já passa por `Permission.Service`, que consulta
   `@positronic/policy-hierarchy`. Não criar um segundo gate
   `policyAwareHeartbeat` antes do turno.
9. **Quiet/delivery.** Classificar `NO_REPLY` depois de `SessionPrompt.prompt`
   não impede que partes já tenham sido persistidas e transmitidas. O v1 não
   promete supressão, `HB_ALERT`, `heartbeat_respond` nem entrega externa.
10. **TUI e keybinds.** `Ctrl+Shift+A` já abre `/agent`, e `Ctrl+Shift+D` já é
    usado pelo editor de entrada. O heartbeat recebe somente
    `Ctrl+Shift+H`.
11. **Observabilidade.** Usar os logs estruturados do Effect e o histórico
    SQLite. Não criar um segundo `heartbeat.jsonl` nem um endpoint de métricas
    sem infraestrutura de métricas no servidor.

---

## 1. Baseline confirmado no checkout

| Área | Estado real | Implicação |
|---|---|---|
| Sessão ociosa | `SessionStatus.Service.get(sessionID)` retorna `idle`, `busy` ou `retry` | Serve para descoberta rápida, mas não elimina corrida de admissão |
| Exclusão de execução | `SessionRunState.Service` mantém um runner por sessão e já possui `assertNotBusy` | O adapter de heartbeat precisa de uma operação atômica que adquira o runner ou retorne busy antes de criar a mensagem |
| Injeção de turno | `SessionPrompt.Service.prompt(PromptInput)` cria a mensagem e roda o loop | O heartbeat deve chamar esse service, não inventar outro runtime de sessão |
| Contexto por diretório | Serviços de sessão usam `InstanceState`; `InstanceStore.Service.provide` carrega o contexto correto | A definição durável precisa guardar o `directory` da sessão |
| Política | `Permission.Service.ask` consulta `Policy.Service.authorize` | Tools usadas no heartbeat herdam allow/deny/ask da sessão |
| Global Agent | Relê `AGENTS.md`, `SOUL.md`, `USER.md` e journal a cada turno | Heartbeat de sessão herda o mesmo contexto sem código especial |
| HTTP | `groups/positronic.ts` + `handlers/positronic.ts`, protegidos pela autenticação do servidor | Schemas e handlers devem seguir esse padrão; não existe `Authn.requireOperator` |
| CLI | `yargs` + `cmd`/`effectCmd` + services do `AppRuntime` | A implementação deve espelhar `positronic-schedule.ts` |
| TUI | `TuiPluginApi.request`, rotas e keymaps declarativos | Mutações da TUI passam pelo servidor conectado |
| Docs | `generate-capabilities-docs.ts` possui uma lista estática de fontes | O novo package precisa ser adicionado ao gerador |

Antes de implementar, ler também:

- [`positronic-schedule/src/store.ts`](../../../source/opencode/packages/positronic-schedule/src/store.ts)
  e [`service.ts`](../../../source/opencode/packages/positronic-schedule/src/service.ts);
- [`session/status.ts`](../../../source/opencode/packages/opencode/src/session/status.ts),
  [`session/run-state.ts`](../../../source/opencode/packages/opencode/src/session/run-state.ts)
  e [`session/prompt.ts`](../../../source/opencode/packages/opencode/src/session/prompt.ts);
- [`project/instance-store.ts`](../../../source/opencode/packages/opencode/src/project/instance-store.ts);
- [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
  e [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts);
- [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
  e [`keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts).

---

## 2. Arquitetura do v1

### 2.1 Limites entre packages

```text
@positronic/heartbeat
  schema, paths, Markdown, SQLite, lifecycle, claim/refund/history
  não importa módulos internos de packages/opencode

packages/opencode/src/heartbeat/
  adapter entre Heartbeat.Service e InstanceStore/SessionStatus/
  SessionRunState/SessionPrompt
  runner scoped iniciado somente pelo servidor

packages/opencode HTTP + CLI + command templates
  contratos e entradas do operador

packages/tui
  rota /heartbeat-monitor e chamadas autenticadas por TuiPluginApi.request
```

O service durável pode ser carregado pelo CLI sem iniciar polling. A fibra do
runner deve ser construída somente na layer do servidor. Incluir um node com
loop no `AppLayer` genérico faria comandos curtos de CLI iniciarem o scheduler,
o que é comportamento incorreto.

### 2.2 Fluxo de execução

```text
set(sessionID, directory, everyMs, prompt)
  ├─ valida entrada e existência da sessão no boundary opencode
  ├─ grava Markdown por temp + rename
  └─ materializa/atualiza índice SQLite; next_run_at = now + everyMs

runner do opencode serve (poll curto e scoped)
  ├─ recupera índice e runs órfãos no startup
  ├─ lista sessões vencidas
  └─ para cada item, com concorrência limitada:
       ├─ tenta InstanceStore.provide({ directory }, ...)
       │    └─ diretório inválido: skipAndPauseDue idempotente
       ├─ valida Session.Service.get, archive e igualdade de directory
       │    └─ alvo inválido: skipAndPauseDue idempotente
       ├─ verifica SessionStatus === idle; busy/retry permanece due
       ├─ claimDue transacional reserva o slot e avança next_run_at
       ├─ adapter tenta adquirir o runner da sessão atomicamente
       │    ├─ busy: refundClaim condicional; permanece due
       │    └─ admitido: markEntered valida revision antes da mensagem
       │         ├─ stale/paused/cleared: finaliza skipped e aborta
       │         └─ válido: marca running
       ├─ SessionPrompt executa turno normal com provenance heartbeat
       └─ completeRun(succeeded | failed | skipped)
```

O polling pode usar cinco segundos como valor inicial. O intervalo do
heartbeat continua sendo no mínimo 60 segundos; o poll curto limita apenas a
latência entre a sessão ficar idle e a tentativa seguinte. Falha ao consultar
o store deve ser logada e não convertida silenciosamente em lista vazia.

### 2.3 Semântica de cadência

- `set` cria ou substitui a definição e ancora `nextRunAt` em
  `now + everyMs`.
- `pause` preserva a definição e grava `nextRunAt = NULL`.
- `resume` ancora uma nova janela em `now + everyMs`; não dispara um tick
  antigo imediatamente.
- Ao ficar due enquanto a sessão está busy, o item permanece due. Ele não é
  movido para `now + everyMs`, pois isso perderia a execução que deveria ocorrer
  no próximo poll idle.
- O claim bem-sucedido avança `nextRunAt` para `now + everyMs` na mesma
  transação em que cria o run. Cinco janelas perdidas produzem um único run.
- `claimDue` usa compare-and-swap sobre `enabled`, `revision` e
  `next_run_at <= now`; guarda o valor antigo em `scheduled_for`. Isso impede
  que dois processos consumam a mesma janela.
- `refundClaim` finaliza o run como `skipped` e só restaura
  `next_run_at = scheduled_for` quando a definição ainda está habilitada, na
  mesma revision e com o valor avançado pelo claim. Update, pause e clear
  jamais são desfeitos por um refund atrasado.
- `markEntered` só muda `reserved -> running` se a definição ainda existir,
  estiver habilitada e conservar a revision do claim. Caso contrário, finaliza
  `skipped/stale-definition` e o callback aborta antes de criar a mensagem.
- `lastRunAt` significa última execução admitida e é preenchido por
  `markEntered` com `enteredAt`; prechecks e runs devolvidos antes da mensagem
  não alteram esse campo.
- `completeRun` não avança o timer novamente.
- `clear` remove definição e índice, mas preserva histórico.
- Um run já admitido não é cancelado por `clear`; clear impede claims futuros.

O servidor atual não possui uma fila compartilhada de mensagens humanas. A TUI
mantém prompts enfileirados no cliente. Portanto o v1 garante que nunca inicia
sobre um runner já ocupado e que não perde prompts do usuário, mas uma corrida
exata entre um novo prompt e a admissão do heartbeat é decidida por quem
adquirir primeiro o runner. Uma garantia forte de “mensagem humana sempre
vence” exige mover a fila para o servidor e pertence a um plano próprio.

### 2.4 Admissão e janela de crash

Checar `idle` e depois chamar `prompt` não é suficiente: outro request pode
entrar entre as duas operações. Adicionar ao boundary de sessão uma operação
interna semelhante a `startShell`, por exemplo `SessionPrompt.promptIfIdle`,
que:

1. tenta adquirir o runner sem esperar;
2. retorna `Session.BusyError` sem criar mensagem quando ocupado;
3. executa um callback `onAdmitted` ainda sob a admissão, antes de persistir a
   mensagem de usuário;
4. então cria a mensagem e executa o loop normal.

O callback muda o run de `reserved` para `running`. Isso define recuperação
determinística:

| Estado após crash | Recuperação |
|---|---|
| `reserved`, sem entrada no runner | marcar `skipped` e devolver o slot somente se a revisão da definição ainda for a mesma |
| `running` | marcar `failed` com `detail = "interrupted"`; não reinjetar, pois a mensagem pode já ter sido persistida |
| final | nenhuma alteração |

Essa escolha oferece admissão **at most once** por janela. Um crash no limite
pode perder uma execução, mas não duplica uma instrução na conversa.

### 2.5 Provenance do turno

A mensagem injetada continua sendo user-role e usa o mesmo histórico, agent,
modelo, system context e permission path da sessão. O primeiro `TextPartInput`
deve carregar:

```ts
{
  type: "text",
  synthetic: true,
  text: `[Heartbeat — recurring instruction, every ${interval}]\n${prompt}`,
  metadata: {
    positronicSource: "heartbeat",
    heartbeatRunID: runID,
  },
}
```

Não mutar o system prompt e não trocar o toolset. A provenance permite que UI,
auditoria e uma futura camada de delivery distingam o turno sem depender de
regex no texto.

---

## 3. Persistência

### 3.1 Layout

```text
$POSITRONIC_HOME/heartbeats/
├── sessions/
│   └── <sessionID>.md
└── heartbeats.sqlite
```

O diretório e os arquivos devem ser privados (`0700` e `0600`). Validar
`sessionID` no boundary com o schema oficial e, no package de storage, aceitar
somente letras, números, `_` e `-` antes de formar o caminho. Nunca interpolar
um identificador arbitrário em path.

### 3.2 Markdown canônico

O prompt fica somente no corpo. Duplicá-lo no frontmatter e no corpo criaria
duas fontes de verdade, sobretudo para prompts multilinha.

```markdown
---
schema_version: 1
id: "9fd6a18d-..."
session_id: "ses_..."
directory: "/absolute/project/path"
every_ms: 900000
enabled: true
revision: 3
created_at: 1791014400000
updated_at: 1791018000000
---
Check CI for PR #1234 and report only meaningful changes.
```

`id` é estável entre updates; `revision` cresce a cada mutação. O formatter de
frontmatter segue o padrão de `@positronic/schedule`: uma chave por linha com
valor serializado por `JSON.stringify`, seguida do corpo.

### 3.3 SQLite

```sql
CREATE TABLE IF NOT EXISTS heartbeat_sessions (
  session_id      TEXT PRIMARY KEY,
  heartbeat_id    TEXT NOT NULL UNIQUE,
  directory       TEXT NOT NULL,
  definition_hash TEXT NOT NULL,
  revision        INTEGER NOT NULL,
  enabled         INTEGER NOT NULL,
  every_ms        INTEGER NOT NULL,
  next_run_at     INTEGER,
  last_run_at     INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_heartbeat_sessions_due
  ON heartbeat_sessions(enabled, next_run_at);

CREATE TABLE IF NOT EXISTS heartbeat_runs (
  id              TEXT PRIMARY KEY,
  heartbeat_id    TEXT NOT NULL,
  session_id      TEXT NOT NULL,
  revision        INTEGER NOT NULL,
  scheduled_for   INTEGER NOT NULL,
  reserved_at     INTEGER NOT NULL,
  entered_at      INTEGER,
  finished_at     INTEGER,
  status          TEXT NOT NULL,
  detail          TEXT
);

CREATE INDEX IF NOT EXISTS idx_heartbeat_runs_session
  ON heartbeat_runs(session_id, reserved_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_heartbeat_runs_inflight
  ON heartbeat_runs(session_id)
  WHERE status IN ('reserved', 'running');
```

Estados de run válidos: `reserved`, `running`, `succeeded`, `failed` e
`skipped`. “Alert” é uma decisão futura de delivery, não um status de execução.

### 3.4 Consistência e recovery

- Serializar mutações da mesma sessão com semaphore por chave.
- Abrir SQLite em WAL, configurar `busy_timeout` e manter as transações curtas;
  nenhum provider turn ocorre com transação aberta.
- Claims usam transação imediata. Conflito no índice parcial ou CAS sem mudança
  retorna “não reclamado”, em vez de virar erro 500.
- Escrever Markdown em arquivo temporário no mesmo diretório e fazer rename.
- Como o Markdown é canônico, gravá-lo antes do índice. Se o upsert do índice
  falhar, o recovery reconstrói a materialização.
- No startup, reler todos os `.md`, validar schema e fingerprint e sincronizar
  o índice.
- Para definição sem mudança de fingerprint, preservar `next_run_at`; não
  recalcular a partir de `created_at`.
- Para definição nova ou alterada fora do processo, ancorar em
  `recoveryNow + everyMs` e emitir warning de drift.
- Remover do índice definições cujo Markdown não existe, mantendo runs.
- Recuperar `reserved` e `running` conforme a tabela da seção 2.4.
- Após completar um run, remover somente runs finais com mais de 30 dias e
  manter no máximo os 50.000 finais mais recentes por sessão. Nunca remover um
  run `reserved` ou `running`; `clear` continua preservando o histórico dentro
  dessa política explícita de retenção.
- Um arquivo corrompido não derruba o runner inteiro: registrar erro com path,
  excluir o item da lista due e expor o erro em `status`/logs até correção.

---

## 4. Contratos

### 4.1 Schema e erros

Usar as APIs Effect presentes no checkout (`Schema.TaggedErrorClass`,
`Schema.Literals`, `Schema.String.check(...)`). Não copiar o pseudocódigo do
rascunho anterior, escrito contra outra versão da biblioteca.

```text
SessionHeartbeat
  schemaVersion: 1
  id: string
  sessionID: string
  directory: absolute path
  everyMs: integer >= 60_000
  prompt: trimmed string, 1..8_000 chars
  enabled: boolean
  revision: positive integer
  createdAt/updatedAt: non-negative integer epoch ms

HeartbeatError.reason
  invalid-input       -> HTTP 400
  corrupt-definition  -> HTTP 500
  missing             -> HTTP 404
  busy                -> HTTP 409
  io                  -> HTTP 500
```

Não incluir `invalid-cron`, `outside-active-hours` ou `already-exists`: sessão
usa intervalo, não possui active hours no v1 e `set` é upsert.

### 4.2 Service

```text
experimental.positronic.heartbeat.session.set
  set({ sessionID, directory, everyMs, prompt }) -> HeartbeatWithNextRun

experimental.positronic.heartbeat.session.get
  get(sessionID) -> HeartbeatWithNextRun | undefined

experimental.positronic.heartbeat.session.pause
  pause(sessionID) -> HeartbeatWithNextRun

experimental.positronic.heartbeat.session.resume
  resume(sessionID) -> HeartbeatWithNextRun

experimental.positronic.heartbeat.session.clear
  clear(sessionID) -> boolean

experimental.positronic.heartbeat.session.history
  history({ sessionID, limit? }) -> readonly HeartbeatRun[]

runtime-only
  due(now), claimDue(sessionID, now), markEntered(runID) -> boolean,
  refundClaim(runID), skipAndPauseDue(sessionID, now, detail),
  completeRun(runID, status, detail?), recover(now)
```

`history.limit` tem default 50 e máximo 100. A retenção descrita na seção 3.4
é aplicada após a finalização de runs, inclusive quando a definição já foi
removida por `clear`.

Cada método público recebe TSDoc completo com `@capability`, `@invoker`,
`@input`, `@output`, `@example` e `@adr 0019`. Métodos do scheduler só recebem
tag de capability se devem aparecer como contrato documentado; helpers privados
não recebem tags.

### 4.3 HTTP

| Método e path | Identifier | Resultado |
|---|---|---|
| `PUT /experimental/positronic/heartbeat/session/:sessionID` | `.session.set` | cria/substitui; payload `{ everyMs, prompt }` |
| `GET /experimental/positronic/heartbeat/session/:sessionID` | `.session.get` | `{ heartbeat: HeartbeatWithNextRun | null }`; ausência é 200 |
| `POST .../:sessionID/pause` | `.session.pause` | definição pausada |
| `POST .../:sessionID/resume` | `.session.resume` | definição reancorada |
| `DELETE .../:sessionID` | `.session.clear` | `{ cleared: boolean }` |
| `GET .../:sessionID/history?limit=N` | `.session.history` | `{ runs: HeartbeatRun[] }`, inclusive depois de clear |

Os endpoints entram em `PositronicPaths`, no `HttpApiGroup` e nos handlers
existentes. O handler de `set`:

1. recebe `sessionID` do path;
2. confirma a sessão no `Session.Service` do contexto roteado e exige que o
   `session.directory` normalizado seja o diretório da instância;
3. deriva `directory` de `InstanceState.context` em vez de aceitar path do
   cliente;
4. chama `Heartbeat.Service`;
5. mapeia `HeartbeatError` sem `any`.

O grupo continua sob autenticação e workspace routing já usados pelo HttpApi.
Cada endpoint heartbeat inclui `WorkspaceRoutingQueryFields` em seu query
schema; `history` combina esses campos com `limit`. Também é necessário ensinar
`getWorkspaceRouteSessionID` a extrair o ID de
`/experimental/positronic/heartbeat/session/:sessionID` e cobrir o matcher com
teste. Assim, o middleware consegue encaminhar a chamada ao servidor dono por
sessão ou pelo parâmetro `workspace`; estado e runner permanecem juntos naquele
host. Confiar apenas no middleware existente não funciona, porque seu matcher
atual reconhece `/session/:sessionID`, mas não a nova rota Positronic.

Depois de mudar o HttpApi, executar `bun run generate` em `packages/client`.
O `ClientApi` gerado neste checkout cobre apenas o protocolo V2; as rotas
Positronic usam o `InstanceHttpApi` V1. A geração foi executada e não produziu
diff em `src/generated` ou `src/generated-effect`. A TUI usa
`TuiPluginApi.request` para essas rotas.

`missing -> 404` aplica-se a `pause` e `resume`. `get`, `clear` e `history` são
idempotentes: retornam, respectivamente, heartbeat ausente, `cleared: false` e
lista vazia quando nunca houve definição ou run.

### 4.4 CLI

```text
opencode heartbeat set     --session <id> --every <90s|10m|2h|1d> --prompt <text>
opencode heartbeat status  --session <id> [--format table|json]
opencode heartbeat pause   --session <id>
opencode heartbeat resume  --session <id>
opencode heartbeat clear   --session <id>
opencode heartbeat history --session <id> [--limit <N>] [--format table|json]
```

Implementar em `packages/opencode/src/cli/cmd/positronic-heartbeat.ts` com
`yargs`, `cmd` e `effectCmd`. Esses comandos operam o host local, como o CLI de
schedules. O comando `set` usa o contexto do diretório atual, valida que a
sessão existe nesse contexto e passa o path absoluto resolvido ao service.
`status` sem definição imprime `no heartbeat` em table e
`{ "heartbeat": null }` em JSON; isso não é erro de processo.

Não descrever o CLI local como cliente HTTP remoto. Gestão remota pertence ao
HTTP autenticado e à TUI conectada.

### 4.5 Slash conversacional

Registrar somente dois command templates equivalentes:

- `heartbeat.txt` para `/heartbeat`;
- `hb.txt` para `/hb`, já que `Command.Info` não possui campo de aliases.

Formas aceitas:

```text
/heartbeat every 15m Check CI for PR #1234
/heartbeat
/heartbeat status
/heartbeat pause
/heartbeat resume
/heartbeat clear
```

O template resolve a sessão atual e chama o subcomando CLI correspondente. Ele
não deve alegar que tags `@capability` são tools invocáveis. Não criar os
comandos redundantes `/heartbeat-add` e `/heartbeat-pause`.

### 4.6 TUI

Adicionar uma única rota `heartbeat-monitor` à feature plugin Positronic:

- lê a sessão atual dos params da rota;
- carrega status e history por `api.request`;
- oferece set/edit, pause, resume e clear por HTTP;
- atualiza o estado local somente depois de resposta 2xx;
- mostra loading, erro, vazio e estado sem sessão;
- usa os componentes e padrões de `goals/` e `skills/` existentes.

Registrar:

- palette command `positronic.heartbeat-monitor.open`;
- `slashName: "heartbeat-monitor"`;
- config key `positronic_heartbeat` com default `ctrl+shift+h`;
- binding na layer `positronic.routes`.

---

## 5. Runner e comportamento operacional

### 5.1 Inicialização e ownership

Criar `packages/opencode/src/heartbeat/runtime.ts` como layer scoped do servidor.
Ela deve:

1. rodar `recover(now)` uma vez;
2. iniciar um único fiber supervisionado;
3. executar tick imediatamente após recovery e depois em schedule espaçado;
4. interromper o fiber no fechamento do scope;
5. impedir duas fibras no mesmo processo;
6. depender de `InstanceStore.Service` para entrar no diretório gravado.

O claim SQLite protege contra dois processos apontados ao mesmo
`POSITRONIC_HOME`. Cada tick usa concorrência limitada (inicialmente 2), nunca
`"unbounded"`, porque cada item pode abrir um provider turn caro.

### 5.2 Falhas

| Caso | Resultado |
|---|---|
| Sessão busy/retry no precheck | não cria nem reserva run; definição permanece due |
| Corrida busy depois do claim | refund condicional; finaliza `skipped`; tenta no próximo poll |
| Sessão ausente ou arquivada | `skipAndPauseDue`; pausa definição e registra run `skipped` com motivo |
| Diretório não pode ser carregado | `skipAndPauseDue`; pausa definição e registra run `skipped` com motivo |
| Provider/tool falha | `failed`; a próxima janela permanece ancorada pelo claim |
| Policy `deny` | falha normal do turno; nunca converte em allow |
| Policy `ask` | approval continua visível; aplicar timeout e cancelar o turno sem responder pelo operador |
| Clear durante run | run admitido termina; nenhum claim futuro |
| Update durante run | run termina com sua revision; refund antigo nunca altera a definição nova |
| Clear/pause/update durante `reserved` | `markEntered` detecta revision inválida e aborta antes da mensagem |
| Dois ticks concorrentes | partial unique index permite um único run inflight por sessão |
| Restart com run reservado | refund seguro conforme revision |
| Restart com run iniciado | marca `failed/interrupted`, sem reinjeção imediata |

O timeout do turno deve ser explícito e menor que ou igual a dez minutos no v1.
Ao implementar cancelamento de um `ask`, corrigir/confirmar que
`Permission.Service` remove requests pendentes quando a espera é interrompida;
um heartbeat não pode deixar approvals órfãos.

### 5.3 Quiet contract e delivery

O v1 grava a resposta normalmente na conversa. Pode registrar no histórico que
o texto final foi `NO_REPLY`, mas não deve prometer que a resposta foi ocultada.
Partes são emitidas durante o turno e uma classificação posterior não desfaz o
stream.

Supressão real requer uma decisão de runtime anterior à geração, por exemplo um
modo bufferizado source-aware que só publique o resultado final. Entrega para
Telegram/Slack/etc. requer ainda um roteador durável de canais. Ambos ficam nos
critérios de entrada do heartbeat por agente, na seção 9.

---

## 6. Estrutura de arquivos

```text
source/opencode/packages/positronic-heartbeat/
├── package.json
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts
│   ├── schema.ts
│   ├── paths.ts
│   ├── store.ts
│   └── service.ts
└── test/
    ├── schema.test.ts
    ├── store.test.ts
    └── service.test.ts

source/opencode/packages/opencode/
├── src/heartbeat/
│   ├── session-adapter.ts
│   └── runtime.ts
├── src/cli/cmd/positronic-heartbeat.ts
├── src/command/index.ts
├── src/command/template/positronic/heartbeat.txt
├── src/command/template/positronic/hb.txt
├── src/server/routes/instance/httpapi/groups/positronic.ts
├── src/server/routes/instance/httpapi/handlers/positronic.ts
├── src/server/shared/workspace-routing.ts
├── test/heartbeat-integration.test.ts
└── test/server/workspace-routing.test.ts

source/opencode/packages/tui/
├── src/config/keybind.ts
├── src/feature-plugins/positronic/routes.tsx
├── src/feature-plugins/positronic/heartbeat/
│   ├── layout.tsx
│   ├── api.ts
│   ├── types.ts
│   └── bindings.tsx
└── test/feature-plugins/positronic/heartbeat-*.test.tsx
```

Arquivos auxiliares a atualizar:

- `source/opencode/package.json`/workspace lockfile conforme o padrão dos
  packages locais;
- `packages/opencode/package.json` para a dependência workspace;
- `packages/opencode/src/effect/app-runtime.ts` para o service sem ticker;
- graph/layer do servidor para o runtime scoped;
- `positronic/scripts/positronic-typecheck.sh` para incluir o novo package
  também no fallback direto;
- `source/opencode/scripts/generate-capabilities-docs.ts` para gerar
  `positronic/docs/capabilities/heartbeat.md`;
- `positronic/docs/decisions/README.md` e a nova ADR 0019;
- verificação de geração de `packages/client` após o HttpApi; sem alteração nos
  artefatos porque o contrato gerado cobre apenas V2.

`packages/positronic-schedule` permanece inalterado. Reusar suas ideias não
significa criar dependência de runtime entre os packages.

---

## 7. Plano incremental

### HB0 — Decisão e baseline

- Criar e aceitar ADR 0019 com o escopo session-only, opt-in e at-most-once.
- Corrigir o índice de ADRs para incluir a ADR 0018 existente.
- Capturar status do superprojeto e do submódulo sem absorver mudanças alheias.
- Registrar baseline das suítes que serão tocadas, executadas nos respectivos
  package cwd.

**Saída:** decisão arquitetural aceita e nenhuma ambiguidade de numeração.

### HB1 — Package durável

- Criar schema, paths, parser/formatter, store e service.
- Implementar set/get/pause/resume/clear/history.
- Implementar due/claim/mark-entered/refund/complete/recover.
- Cobrir concorrência, drift, crash states, coalescência, retenção e path
  traversal.
- Adicionar o package ao typecheck e ao gerador de capability docs.

**Saída:** lifecycle completamente testável com clock injetado, sem provider.

### HB2 — Admissão e runner do servidor

- Adicionar `promptIfIdle` ou primitive equivalente ao boundary de sessão.
- Implementar provenance no `TextPartInput`.
- Implementar adapter com `InstanceStore.provide`.
- Montar fiber scoped somente no servidor, com recovery e concorrência 2.
- Confirmar cleanup de permission requests quando um turno é interrompido.

**Saída:** um heartbeat due produz exatamente um turno na sessão correta e não
inicia sobre sessão ocupada.

### HB3 — HTTP, CLI e slash

- Adicionar schemas, paths, handlers e error mapping HTTP.
- Regenerar os dois clientes de `packages/client`.
- Adicionar CLI yargs local e registrá-lo em `src/index.ts`.
- Adicionar `/heartbeat` e `/hb` apontando para o CLI real.
- Cobrir autenticação, workspace routing e sessão inexistente.

**Saída:** todas as operações funcionam por CLI local e HTTP autenticado.

### HB4 — TUI e documentação

- Implementar `/heartbeat-monitor`, estados de UI e mutações via
  `TuiPluginApi.request`.
- Adicionar `positronic_heartbeat`/`Ctrl+Shift+H` sem alterar keybinds atuais.
- Gerar capability docs e atualizar READMEs.
- Fazer smoke manual local e por conexão remota autenticada.

**Saída:** gestão completa da sessão atual na TUI, sem colisão de slash.

---

## 8. Matriz mínima de verificação

Não fixar uma quantidade arbitrária de testes. A entrega precisa provar os
comportamentos abaixo.

| Camada | Evidência |
|---|---|
| Schema | intervalo mínimo, prompt vazio/maior que 8 KiB, sessionID/path inválido |
| Store | round trip Markdown, multiline, atomic write, pause/resume, retenção e clear preserva history dentro da política definida |
| Claim | dois claimers concorrentes geram um run; timer avança uma vez |
| Busy | definição permanece due e nenhum user message é criado |
| Coalescência | várias janelas perdidas produzem um run |
| Revision | refund de run antigo não altera definição atualizada |
| Recovery | reserved é devolvido com segurança; running vira failed/interrupted |
| Instance | runner usa o directory persistido e encontra a sessão correta |
| Routing | matcher extrai sessionID da rota heartbeat e encaminha workspace remoto |
| Session | provenance está presente; contexto e policy normais são usados |
| Permission | deny continua deny; timeout de ask não deixa request órfão |
| HTTP | auth herdada do grupo, status codes, payloads, workspace routing |
| CLI | todas as ações, duração humana, saída JSON e erro de sessão ausente |
| TUI | loading/error/empty, set/pause/resume/clear, keybind e rota |
| Lifecycle | fechar o server interrompe o fiber; CLI não inicia ticker |

Comandos de revisão previstos:

```bash
cd source/opencode/packages/positronic-heartbeat
bun test

cd ../opencode
bun test test/cli/positronic-heartbeat.test.ts
bun test test/server/httpapi-positronic-heartbeat.test.ts test/server/workspace-routing.test.ts
bun test test/effect/runner.test.ts test/session/prompt.test.ts

cd ../tui
bun test test/feature-plugins/positronic/heartbeat-route.test.ts

cd ../client
bun run generate
bun run check:generated

cd ../..
bun run docs:capabilities
bun run docs:capabilities:check

cd ../../..
./positronic/scripts/positronic-typecheck.sh
```

Os testes nunca são executados da raiz de `source/opencode`.

---

## 9. Extensão futura: heartbeat por agente

Abrir um plano e ADR próprios somente quando todos os itens abaixo existirem no
fork:

1. schema canônico de agentes com defaults e overrides por agent ID;
2. ownership estável entre agente e sessão principal;
3. fila server-side para trabalho humano, automations e events;
4. roteador de delivery com canal, conta, recipient e última conversa;
5. conceito Positronic de owner, separado dos bearer tokens da ADR 0017;
6. entrypoints reais para contexto leve e sessão isolada;
7. modo de execução bufferizado/source-aware para silêncio antes da publicação;
8. decisão sobre integração ou extração do scheduler de
   `@positronic/schedule`.

Somente então definir:

- `experimental.positronic.heartbeat.agent.*`;
- `target: owner | last | none | <channel>` e `to`;
- `activeHours` e timezone;
- `lightContext`, `isolatedSession` e model override;
- monitor scratch, `heartbeat_respond` e quiet contract;
- rate limit por agente e event wakes;
- doctor de desired state versus monitor materializado.

O default deve continuar desabilitado até uma decisão explícita baseada em
custo, delivery e operação 24/7. O default de 30 minutos do OpenClaw é uma
referência externa, não um default automaticamente apropriado ao Positronic.

---

## 10. Critérios de aceite

- [x] ADR 0019 aceita antes de integrar o runner.
- [x] Uma sessão só passa a ter heartbeat após `set` explícito.
- [x] Nenhum daemon ou processo adicional é criado.
- [x] CLI curto não inicia polling.
- [x] O runner executa no host/diretório que possui a sessão.
- [x] Busy não consome a janela; restart não duplica run admitido.
- [x] Claim e avanço de `next_run_at` são uma única transação.
- [x] `resume` reancora; `completeRun` não reancora novamente.
- [x] Clear preserva history e bloqueia novos claims.
- [x] Clear, pause ou update entre claim e admissão impede a mensagem antiga.
- [x] Alvo ausente, arquivado ou com diretório inválido é pausado sem hot loop.
- [x] Retenção limita o crescimento do banco sem remover runs inflight.
- [x] Toda tool do turno passa pelo permission/policy path normal.
- [x] HTTP permanece no grupo autenticado e respeita workspace routing.
- [x] `/heartbeat` e `/heartbeat-monitor` não colidem.
- [x] `Ctrl+Shift+A` e `Ctrl+Shift+D` permanecem com seus usos atuais.
- [x] Capability docs foram geradas e verificadas; os clients gerados permanecem
      sem diff porque este checkout só gera o protocolo V2.
- [x] Testes focados e typecheck passam nos package cwd documentados.
- [x] Nenhuma API `.agent.*`, delivery externo ou silêncio é anunciada como
      pronta no v1.

Verificações executadas: testes do store (8), CLI, HTTP/workspace routing,
runner/prompt, TUI, suíte de listen do servidor (11), `check:generated`,
`docs:capabilities:check` e `positronic-typecheck.sh` (13 packages), todos
aprovados. O smoke manual local e por conexão remota autenticada permanece
pendente; a autenticação HTTP segue o middleware existente e os testes cobrem
handlers e seleção de workspace.

---

## 11. Riscos restantes

| Risco | Mitigação no v1 |
|---|---|
| Corrida entre usuário e heartbeat no instante idle | admissão atômica no runner; documentar que não há prioridade forte sem fila server-side |
| Crash entre claim e prompt | estados reserved/running + callback onAdmitted + recovery por revision |
| Provider turn caro ou preso em approval | concorrência 2, timeout e cancelamento sem autoaprovar |
| Estado de outra instância/diretório | persistir directory e executar por `InstanceStore.provide` |
| Dois servidores no mesmo home | claim SQLite e índice parcial de run inflight |
| Arquivo canônico e índice divergirem | Markdown canônico + fingerprint + recovery no startup |
| Prompt malicioso | mutação autenticada; tools continuam sob policy normal |
| Crescimento de history | retenção de 30 dias, teto de 50.000 runs finais por sessão e limit de leitura |

---

## 12. Referências

- [Hermes Session Heartbeats](https://hermes-agent.nousresearch.com/docs/user-guide/features/heartbeat)
- [OpenClaw Heartbeat](https://docs.openclaw.ai/gateway/heartbeat)
- [ADR 0003](../decisions/0003-server-mode.md)
- [ADR 0010](../decisions/0010-schedules.md)
- [ADR 0011](../decisions/0011-policy-hierarchy.md)
- [ADR 0017](../decisions/0017-global-agent-runtime.md)
- [`@positronic/schedule`](../../../source/opencode/packages/positronic-schedule/src/service.ts)
- [`SessionRunState`](../../../source/opencode/packages/opencode/src/session/run-state.ts)
- [`SessionPrompt`](../../../source/opencode/packages/opencode/src/session/prompt.ts)
- [`InstanceStore`](../../../source/opencode/packages/opencode/src/project/instance-store.ts)
