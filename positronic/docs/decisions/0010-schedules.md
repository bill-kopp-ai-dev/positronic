# ADR 0010 — Schedules (`@positronic/schedule`)

- **Status:** Accepted (F1)
- **Date:** 2026-09-18
- **Phase:** F1.4
- **Deciders:** operador + agente
- **Companions:** ADR 0003 (server mode), ADR 0005 (project organization), ADR 0006 (permissive default), ADR 0009 (goals)

## Context

O agente precisa de automações duráveis legíveis pelo operador: prompts em
horários cron, por intervalo e one-shot. F1.4 exige arquivos Markdown em
`$POSITRONIC_HOME/schedules/`, banco SQLite para metadados/histórico e três
tipos de trigger: `wake_session`, `run_skill` e `notify_only`.

O desenho foi informado conceitualmente pelo projeto MIT
[`jdormit/opencode-tasks`](https://github.com/jdormit/opencode-tasks): Markdown
com frontmatter como fonte humana de verdade e `bun:sqlite` para o estado de
execução. Nenhum código é copiado. Não adotamos seu daemon standalone, pois
isso conflita com ADR 0003.

## Decision

### Package and storage

`@positronic/schedule` vive em
`source/opencode/packages/positronic-schedule/`.

```text
$POSITRONIC_HOME/schedules/
├── <schedule-name>.md        # definição canônica, editável pelo operador
└── schedules.sqlite           # índice, próximo run e run history
```

O nome é um slug minúsculo de até 63 caracteres. O arquivo usa frontmatter
YAML emitido de forma determinística (valores JSON válidos), seguido do prompt:

```markdown
---
schema_version: 1
id: "<uuid>"
name: "deploy-poll"
enabled: true
kind: "interval"
trigger: "wake_session"
interval_ms: 300000
session_id: "ses_123"
created_at: 1760000000000
updated_at: 1760000000000
---
Check the deployment status.
```

Leituras fazem ressincronização do Markdown para SQLite. O banco contém a
definição fingerprint, `next_run_at`, `last_run_at` e `schedule_runs`; não é a
fonte de verdade da configuração. Deletar uma definição remove seu índice, mas
preserva o histórico de runs para auditoria futura.

### Timing and lifecycle

- `cron` aceita cinco campos locais: minuto, hora, dia do mês, mês e dia da
  semana. Suporta `*`, listas, ranges e steps; precisão é de um minuto.
  Em transições de fuso, horários locais repetidos são ocorrências distintas;
  horários locais inexistentes não produzem ocorrência.
- `interval` exige no mínimo 60 segundos.
- `once` roda no máximo uma vez, no timestamp Unix `run_at` em milissegundos.
- `enabled: false` pausa a definição sem remover arquivo nem histórico.

`due()` apenas descobre definições vencidas. `claimDue()` abre uma entrada de
histórico `running` e avança a próxima ocorrência transacionalmente; chamadas
concorrentes não podem obter o mesmo run. `completeRun()` registra
`succeeded`, `failed`, `skipped`, `blocked` ou `uncertain`. `blocked` representa
uma policy `ask` que aguarda ajuste/aprovação e pode ser retomada explicitamente
com o mesmo run ID. `uncertain` representa uma falha ou reinício durante a
execução em que um efeito externo pode ter ocorrido; retry exige reconhecimento
explícito de possível duplicação.

### Trigger dispatch

F1.4 **não** cria daemon nem subprocesso `opencode run`. O serviço modela e
persiste o trigger, mas a execução é responsabilidade do dispatcher de
`opencode serve`. Este deverá chamar `due`/`claimDue`, resolver a capability e
aplicar a policy normal antes de acordar sessão, rodar skill ou notificar.
Assim não existe um caminho de execução que contorne F1.5 policy/audit, e não
há um segundo daemon em desacordo com ADR 0003.

Para `wake_session`, uma sessão cujo `projectID` é `global` pode ser acordada
mesmo que seu diretório esteja fora do `projectPath` da agenda. Sessões de
projeto continuam sujeitas à checagem de diretório. Quando a agenda declara
`projectPath`, a policy desse projeto é consultada tanto no gate do trigger
quanto nas permissões das ferramentas do run; o diretório de trabalho da
sessão não é alterado. Um `deny` explícito nessa policy prevalece sobre grants
pré-aprovados, conforme ADR 0011 e ADR 0020.

### V2 session destinations

Definitions without `target` retain the original v1 `session_id` contract and
its authorization fingerprint byte-for-byte. A V2 destination is an explicit
`target` discriminator containing the stable Session ID, registered project
key, and canonical project root. V2 targets cannot be combined with legacy
session/project fields. The server resolver accepts only active V2 sessions
whose canonical directory remains inside that registered root, with implicit
local placement and no workspace placement. Explicit placement is unsupported
for the pilot. An interface stores the selected session's stable ID rather
than a dynamic “current session” pointer.

V2 delivery records an additive per-run receipt in SQLite before inbox
admission. The receipt binds the run, definition revision, authorization scope,
session and project Location, stable message ID, `queue` delivery, and payload
hash. The original payload is retained in the receipt store for exact recovery;
history and audit projections expose no prompt body. Receipt transitions use
expected-stage compare-and-set and append-only transition rows. V2 authorization
uses a versioned fingerprint and a persisted invalidation marker: pausing a V2
schedule requires reapproval after resume. Existing v1 definitions and their
fingerprints are unchanged.

Desativação de uma agenda V2 é em duas etapas: o operador pausa a definição,
que permanece legível e conserva a próxima ocorrência, e a runtime que entende
a origem reconcilia cada run aberto pelo `run.id` original. `cancelV2Run` fecha
atomicamente o recibo como `cancelled` e o run como `skipped`, preservando a
definição, o histórico e os eventos append-only. Uma runtime de versão anterior
deve primeiro ler uma cópia coerente da HOME de agendas e do estado de sessão;
se não reconhecer o contrato V2, não pode promover a entrada. O fallback é
restaurar conjuntamente os dois domínios e registrar a janela de dados afetada.

### Interfaces

- Service: `Schedule.Service` expõe `create`, `get`, `list`, `pause`,
  `resume`, `delete`, `due`, `claimDue`, `completeRun`, `history` e
  `updatePrompt` e `updateTarget`; ambas as edições usam a definição esperada
  como snapshot e mudanças de destino invalidam a aprovação vigente. V2 also exposes internal receipt intent, lookup and
  compare-and-set transition operations and operator-scoped `cancelV2Run` for
  identity-based deactivation. A edição do prompt compara a definição canônica completa
  com o snapshot informado; conflito retorna `stale-definition`. O ID, o
  histórico e o próximo horário já agendado permanecem estáveis. Mutações da
  mesma definição são serializadas no processo do serviço.
- CLI: `opencode schedule add`, `list`, `pause`, `resume`, `delete`, `history`.
- HTTP: listagem, criação, leitura, edição de prompt/destino, pausa, retomada,
  exclusão idempotente e histórico limitado a 200 entradas por consulta.
- TUI: `/schedule-workshop`, com seleção de destino V2 via resolução do servidor,
  runs e recibos consultados sem wake ou dispatch; abas Schedules e Heartbeats; a rota dedicada
  `/heartbeat-monitor` continua disponível.
- Slash: `/schedule-add`, `/schedule-list`, `/schedule-pause` e
  `/schedule-workshop` (orienta a abrir a TUI); `/schedule` permanece alias
  de `/schedule-list`.
- Capabilities: `experimental.positronic.schedule.*`; criação e mutação são
  operator-only. O enforcement centralizado será conectado em F1.5.

## Consequences

- O operador consegue inspecionar e editar automações sem depender de uma UI.
- O histórico e o claim atômico permitem que o dispatcher recupere runs pendentes.
- Grants opcionais e explícitos são vinculados ao fingerprint da definição e
  herdados apenas no contexto do run. `deny` continua tendo precedência.
- Bloqueios `ask` permanecem visíveis; efeitos ambíguos não são repetidos
  automaticamente e exigem decisão explícita do operador.
- O dispatcher de `opencode serve` verifica agendas a cada cinco segundos e
  recupera runs interrompidos. `wake_session` consulta a policy e entrega o
  prompt à sessão alvo; o histórico marca sucesso quando o turno da sessão
  termina, sem afirmar que uma ação externa solicitada pelo prompt ocorreu.
- A execução depende de um servidor ativo. `run_skill` e `notify_only` ainda
  não têm adaptador de runtime e seus runs são registrados como `skipped`.

## Alternatives Considered

- Daemon próprio ou systemd user unit agora: rejeitado pelo ADR 0003 e adiado
   para a integração do `opencode serve` em F1.8.
- SQLite como única fonte de definição: rejeitado, pois perde a revisão humana
  e a portabilidade de Markdown.
- Dependência de um parser YAML/cron externo: rejeitada para manter F1 pequena;
  o parser cobre o subconjunto documentado e valida estritamente.
