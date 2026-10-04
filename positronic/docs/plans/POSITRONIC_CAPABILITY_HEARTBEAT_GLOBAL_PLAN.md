# POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN

> **Status:** Plano revisado; implementação pendente (GH0–GH6).
> **Data da revisão:** 2026-10-03
> **Owner:** `@positronic/heartbeat` + `@opencode-ai/tui` (feature plugin `positronic/heartbeat`)
> **Escopo:** mover o heartbeat do escopo **sessão** para o escopo **`POSITRONIC_HOME`** (agente global).
> **ADRs vigentes:**
> [0003 — Server mode](../decisions/0003-server-mode.md),
> [0006 — Permissive default](../decisions/0006-permissive-default.md),
> [0010 — Schedules](../decisions/0010-schedules.md),
> [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
> [0019 — Heartbeat](../decisions/0019-heartbeat.md).
> **Planos irmãos:**
> [`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md),
> [`POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md),
> [`POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md`](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md).

---

## 0. Decisão executiva

O `<positronic>` é um agente persistente, multi-sessão, sempre ligado. O
heartbeat é o **refresh do daemon** que acorda o agente para avaliar
estado global e agir em trabalho pendente. O modelo atual
`heartbeat = 1 por sessão` não serve para esse caso — o heartbeat morre
junto com a sessão e o agente fica sem refresh.

Este plano move o heartbeat para o escopo **global do agente**:
1 heartbeat por `POSITRONIC_HOME`. O turno do heartbeat consulta
sessões ativas via tools em vez de carregar snapshot injetado. Os
arquivos legados (v1) ficam órfãos no disco (não lidos, não
reescritos). Schema bumpa para v2.

### 0.1 Mudanças de modelo (resumo executivo)

| Conceito | Antes (v1) | Depois (v2) |
|---|---|---|
| Escopo | Por `sessionID` | Por `POSITRONIC_HOME` |
| Path HTTP | `/experimental/positronic/heartbeat/session/{id}` | `/experimental/positronic/heartbeat` |
| Arquivo de definição | `$HOME/heartbeats/sessions/{sessionID}.md` (frontmatter + prompt) | `$HOME/heartbeats/heartbeat.md` (frontmatter + prompt) |
| Índice SQLite | `$HOME/heartbeats/heartbeats.sqlite` (tabela `heartbeat_sessions`) | mesma tabela, **uma única linha** com `session_id = "global"` (ou coluna nova `scope`) |
| TUI exige sessão | Sim (`sessionID` na rota) | Não |
| `o`/`e` (preset) | Só com sessão ativa | Sempre em `browse` |
| Turno do heartbeat | Usa sessão como contexto | Lista sessões via tool calls |
| Validação de cross-instance | Compara `session.directory` com `instance.directory` | Não se aplica |
| Schema version | `1` | `2` |
| Schema v1 (legado) | Lido normalmente | Renomeado para `*.v1.bak` no primeiro start |

> **Nota de revisão:** a tabela inicial deste plano afirmava
> "`~/.positronic/heartbeats.md`" como destino do v2. O `paths.ts`
> real deriva de `root(home) = $HOME/heartbeats` (sem o prefixo
> `~/.positronic/`), e o arquivo histórico é
> `$HOME/heartbeats/sessions/{sessionID}.md` (não subdiretório).
> Tabela corrigida acima para refletir a estrutura real.

### 0.2 Mudanças no fluxo do usuário

| Cenário | Antes (v1) | Depois (v2) |
|---|---|---|
| Abre `/schedule-workshop` sem selecionar sessão | `No active session. Open a session first.` | Presets visíveis imediatamente |
| Pressiona `o` no estado vazio | Bloqueado | Pré-preenche `everyMs=1800000`, prompt OpenClaw |
| Cria sessão e abre nova aba | Heartbeat precisa ser reconfigurado | Continua existindo (global) |
| Fecha sessão em uso | Heartbeat morre | Heartbeat continua rodando |
| 2 sessões abertas, ambas com cron pendente | 2 heartbeats independentes | 1 wake global vê ambas |
| Configura preset no `/heartbeat-monitor` | Erro 400 (sem sessão) | Funciona direto |

### 0.3 Correções aplicadas nesta revisão

As correções abaixo foram aplicadas após auditoria do código real do
submódulo (`source/opencode/packages/positronic-heartbeat/`,
`source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`,
`source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx`).

1. **Schema v2 não tenta ler v1**. Sem upcaster, sem dois caminhos. v1 fica órfão e renomeado para `.v1.bak` no primeiro start, para que o usuário saiba que existia.
2. **Path do v2 corrigido**: o nome é `$HOME/heartbeats/heartbeat.md` (singular), derivado de `root(home)`, não `cards.sqlite`. O nome do **diretório raiz** é que é plural (`heartbeats/`).
3. **`runContext` via tools, não via snapshot injetado**. Mais flexível, escala com N sessões, e casa com o padrão Paperclip/Hermes de "sub-agent reporta o que precisa".
4. **TUI `/heartbeat-monitor` e aba Heartbeats do workshop passam a não exigir `sessionID` na rota**. A rota dedicada já é aberta por `Ctrl+Shift+H` (keybind `positronic_heartbeat` em `keybind.ts:233`). O componente interno `HeartbeatContent` deixa de ler `api.route.current.params.sessionID`.
5. **Presets permanecem idênticos** (`o` = OpenClaw 30m, `e` = Hermes Agent 15m). Só mudam os defaults pré-preenchidos nos dialogs para refletir escopo global.
6. **Cross-instance validation removida do handler**. Sem `sessionID`, não há `session.directory` para validar. O `InstanceState.context.directory` continua sendo usado como `directory` quando o handler precisar do path do workspace, mas a checagem `resolve(session.directory) !== resolve(instance.directory)` deixa de existir para o heartbeat.
7. **ADR 0019 é atualizado** com a mudança de escopo. Sem ADR novo: a mudança cabe como "escopo global" dentro do ADR existente.
8. **6 endpoints HTTP, não 7**. O `Interface` real expõe `set/get/pause/resume/clear/history`. O `POST /refresh` que aparecia no rascunho inicial **não existe** no runtime nem deve existir (a TUI chama `refetch()` localmente). Removido.
9. **`asHeartbeatError` mantém o contrato** (`invalid-input → 400`, `missing → 404`, `busy → 409`, outros → 500`). Não se reutiliza `asScheduleError` — o plano inicial misturava os dois por engano.
10. **`migrateLegacyFiles` precisa varrer dois locais**: (a) `$HOME/heartbeats/sessions/*.md` (definições por sessão) e (b) `$HOME/heartbeats/heartbeats.sqlite` (índice SQLite com linhas de `heartbeat_sessions`). A migração **renomeia** os `.md` para `.v1.bak` e **trunca as linhas** de `heartbeat_sessions` com `scope != 'global'` (ou equivalente). Sem upcast.
11. **`schema_version` no frontmatter** é snake_case, enquanto o nome do campo no TS é `schemaVersion` (camelCase). O grep de detecção na migração precisa procurar `"schema_version": 1` no YAML, não `schemaVersion`.
12. **`runner.ts` não existe**. Só há `service.ts`. Referências a "atualizar `runner.ts` (se existir)" foram removidas; todo o trabalho de runtime cabe em `service.ts`.

---

## 1. Baseline antes da implementação

| Área | Estado real | Implicação |
|---|---|---|
| `Definition` | [`positronic-heartbeat/src/schema.ts`](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts#L6-L17) tem `VERSION = 1`, `sessionID` e `directory` obrigatórios | Bump `VERSION = 2`, remover `sessionID`/`directory`, fixar `id` como literal `"hb_global"` |
| `paths.ts` | [`paths.ts`](../../../source/opencode/packages/positronic-heartbeat/src/paths.ts#L8-L23) tem `root(home) = $HOME/heartbeats/`, `database(home) = heartbeats.sqlite`, `sessions(home)`, `definition(home, sessionID) = sessions/{sessionID}.md` | Acrescentar `definitionGlobal(home) = root(home)/heartbeat.md`; `definition(home, sessionID)` vira só usado pela migração |
| `store.ts` | [`store.ts`](../../../source/opencode/packages/positronic-heartbeat/src/store.ts#L95-L413) tem `HeartbeatStore` keyed por `sessionID` | Trocar para singleton por `directory`; a tabela `heartbeat_sessions` ganha coluna `scope` ou o ID fixo `"global"` |
| `service.ts` | [`service.ts`](../../../source/opencode/packages/positronic-heartbeat/src/service.ts#L79-L88) tem `make()` que apenas monta o service e expõe `Interface` (sem tick próprio) | Manter; o scheduler é responsabilidade do **opencode host**, não deste pacote. `set/get/pause/resume/clear/history` continuam idênticos no shape, mas perdem `sessionID` |
| `index.ts` | [`index.ts`](../../../source/opencode/packages/positronic-heartbeat/src/index.ts#L1-L5) reexporta Paths/Schema/Store/service | Sem mudança |
| HTTP handlers | [`positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L686-L720) tem 6 endpoints `/heartbeat/session/{id}/...` | Reescrever como `/heartbeat` único (6 endpoints) |
| `asHeartbeatError` | [`positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L29-L35) mapeia `invalid-input → 400`, `missing → 404`, `busy → 409`, outros → 500 | Manter; remover `asScheduleError` da conversa (pertence ao Schedule, não ao Heartbeat) |
| `HeartbeatLayout` | [`layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx#L39-L47) envolve `HeartbeatContent` num `Frame` e computa `keymap` por `empty()` | Manter; `HeartbeatContent` deixa de depender de `id()` |
| `HeartbeatContent` | [`layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx#L49-L173) lê `id()` para construir o path | Reescrever `createResource` para chamar `/experimental/positronic/heartbeat` direto; `presetAvailable()` perde o `id()` |
| `HeartbeatLayout` keymap | Linha 42-44 alterna por `empty()` | Igual em v2, mas `empty()` agora é só `data()?.heartbeat === null` |
| `presets.ts` | Constantes + helper `presetHumanInterval` | Preservar verbatim |
| Routes | [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L154-L162) já passa `sessionID: sessionID(api)` em `api.route.navigate` | Manter como está; o componente interno da rota passa a ignorar |
| Keybind | [`keybind.ts:233`](../../../source/opencode/packages/tui/src/config/keybind.ts#L233) já define `positronic_heartbeat: "ctrl+shift+h" → "positronic.heartbeat-monitor.open"` | Sem mudança |
| Tests | `positronic-heartbeat/test/store.test.ts` + `opencode/test/cli/positronic-heartbeat.test.ts` + `tui/test/feature-plugins/positronic/heartbeat-presets.test.tsx` | Atualizar para a nova forma |

Antes de implementar, ler também:

- [`positronic-heartbeat/src/schema.ts`](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts)
- [`positronic-heartbeat/src/paths.ts`](../../../source/opencode/packages/positronic-heartbeat/src/paths.ts)
- [`positronic-heartbeat/src/store.ts`](../../../source/opencode/packages/positronic-heartbeat/src/store.ts)
- [`positronic-heartbeat/src/service.ts`](../../../source/opencode/packages/positronic-heartbeat/src/service.ts)
- [`positronic-heartbeat/src/index.ts`](../../../source/opencode/packages/positronic-heartbeat/src/index.ts)
- [`positronic-heartbeat/test/store.test.ts`](../../../source/opencode/packages/positronic-heartbeat/test/store.test.ts)
- [`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- [`packages/opencode/test/cli/positronic-heartbeat.test.ts`](../../../source/opencode/packages/opencode/test/cli/positronic-heartbeat.test.ts)
- [`packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx)
- [`packages/tui/src/feature-plugins/positronic/heartbeat/presets.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/presets.ts)
- [`packages/tui/src/feature-plugins/positronic/schedules/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx)
- [`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
- [`packages/tui/src/config/keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts#L233)
- [ADR 0019](../decisions/0019-heartbeat.md)
- [`POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md)
  (para alinhar UX dos presets)

---

## 2. Arquitetura

### 2.1 Modelo de dados

```text
@positronic/heartbeat/src/schema.ts

v1 (legado, será renomeado para .v1.bak):
  Definition { schemaVersion: 1, id, sessionID, directory, everyMs, prompt,
                enabled, revision, createdAt, updatedAt }

v2:
  Definition { schemaVersion: 2, id: "hb_global", everyMs, prompt, enabled,
                revision, createdAt, updatedAt }
  SetInput { readonly everyMs: number; readonly prompt: string }
  HeartbeatError.reason mantém a union atual: invalid-input |
    corrupt-definition | missing | busy | io
```

- `id` passa a ser um literal `"hb_global"`, único por
  `POSITRONIC_HOME`.
- `sessionID`/`directory` saem. O `Definition` global vive em
  `POSITRONIC_HOME`, que já é conhecido pelo runtime.
- `SetInput` perde `sessionID` e `directory`. Recebe só `everyMs` e
  `prompt`.
- `HeartbeatError.reason` **não ganha** `stale-definition` (isso é do
  `@positronic/schedule`, não deste pacote).

### 2.2 Persistência

```text
$POSITRONIC_HOME/heartbeats/
├── heartbeat.md              # ativo (v2); frontmatter YAML + prompt
├── heartbeat.md.v1.bak       # legado, renomeado no primeiro start
├── heartbeats.sqlite         # índice SQLite (existente; mesma tabela)
├── sessions/                 # legado (v1); renomeado para *.v1.bak
│   ├── {sessionID}.md
│   └── {sessionID}.md.v1.bak
└── ...
```

`paths.ts` ganha um helper novo e mantém o legado só para a migração:

```ts
// packages/positronic-heartbeat/src/paths.ts
export const assertHome = (h: string) => /* inalterado */
export const root = (h: string) => /* inalterado */
export const database = (h: string) => /* inalterado */
export const sessions = (h: string) => /* inalterado */
export const definitionGlobal = (h: string) => resolve(root(h), "heartbeat.md")
export const definition = (h: string, sessionID: string) => /* inalterado; só usado pela migração */
```

### 2.3 Schema migration (no-op)

No primeiro start do v2, o service verifica e **renomeia** os arquivos
v1 para `.v1.bak` (sem tentar ler/converter). Loga aviso único no
stdout do daemon.

```ts
// packages/positronic-heartbeat/src/service.ts (trecho)
function migrateLegacyFiles(home: string): void {
  // 1) definição por sessão (v1)
  const sessionsDir = Paths.sessions(home)
  if (existsSync(sessionsDir)) {
    for (const name of readdirSync(sessionsDir)) {
      if (!name.endsWith(".md") || name.endsWith(".v1.bak")) continue
      const p = join(sessionsDir, name)
      const raw = readFileSync(p, "utf8")
      if (/^---\n[\s\S]*?"schema_version":\s*1\b/.test(raw)) {
        renameSync(p, `${p}.v1.bak`)
        console.warn(`[heartbeat] migrated sessions/${name} -> ${name}.v1.bak (v1 not supported)`)
      }
    }
  }
  // 2) definição global (caso já exista um heartbeat.md com v1 — improvável
  //    porque v1 sempre usou sessions/, mas defensivo)
  const globalPath = Paths.definitionGlobal(home)
  if (existsSync(globalPath)) {
    const raw = readFileSync(globalPath, "utf8")
    if (/^---\n[\s\S]*?"schema_version":\s*1\b/.test(raw)) {
      renameSync(globalPath, `${globalPath}.v1.bak`)
      console.warn(`[heartbeat] migrated heartbeat.md -> heartbeat.md.v1.bak (v1 not supported)`)
    }
  }
  // 3) SQLite: truncar linhas de heartbeat_sessions cujo definition não é v2
  //    (a tabela ganha coluna `scope`; linhas antigas têm scope='sessession' e
  //    são descartadas)
  const db = new Database(Paths.database(home), { create: true })
  try {
    db.exec("DELETE FROM heartbeat_sessions WHERE scope != 'global'")
  } finally { db.close() }
}
```

> **Nota de revisão:** o grep usa `"schema_version":\s*1` em snake
> case porque o frontmatter YAML é serializado com nomes snake
> (ver `store.ts:79-83`). O plano original procurava
> `"schemaVersion": 1`, que não existe no arquivo real.

Chamada uma vez em `service.make()` antes de criar o singleton, e
também em `HeartbeatStore` ao abrir o banco pela primeira vez
(idempotente: rodar de novo não causa efeito).

### 2.4 Runtime

O runtime do heartbeat no v2 é **idêntico ao v1 em superfície**. A
única mudança é que não há mais `sessionID` no `SetInput`, e o
`HeartbeatStore` opera sobre uma linha fixa da tabela
`heartbeat_sessions` (chave `"global"`) em vez de múltiplas linhas
por sessão.

```text
@positronic/heartbeat/src/service.ts (v2)

class HeartbeatService {
  private directory: string
  private store: HeartbeatStore

  constructor(input: { home: string; now?: () => number }) {
    this.directory = input.home
    this.store = new HeartbeatStore({ home: input.home, ...(input.now ? { now: input.now } : {}) })
    migrateLegacyFiles(input.home)   // idempotente
  }

  set(input: SetInput): Effect.Effect<WithNextRun, HeartbeatError>
  get(): Effect.Effect<WithNextRun | undefined, HeartbeatError>
  pause(): Effect.Effect<WithNextRun, HeartbeatError>
  resume(): Effect.Effect<WithNextRun, HeartbeatError>
  clear(): Effect.Effect<boolean, HeartbeatError>
  history(input: { limit?: number }): Effect.Effect<readonly Run[], HeartbeatError>
}
```

A scheduler (quem dispara o `tick()`) **fica fora deste pacote** — é
responsabilidade do `opencode serve` que já chama `due()` /
`claimDue()` periodicamente via `recover()` (ver
`store.ts:369-413`). Em v2, `due()` simplesmente retorna a definição
global (no máximo 1 entrada).

### 2.5 Tools disponíveis para o turn global

```ts
// fora deste pacote — reuso do que o runtime do agente já expõe
function buildGlobalTools(directory: string): Tool[] {
  return [
    listActiveSessionsTool(),        // retorna [{ sessionID, status, lastActivityAt }]
    listPendingSchedulesTool(),      // retorna schedules do workspace
    readMemoryTool(directory),       // lê $POSITRONIC_HOME/MEMORY.md
    readHeartbeatMdTool(directory),  // lê $POSITRONIC_HOME/HEARTBEAT.md (manual do operador)
    listPositronicProjectsTool(),    // awareness de projetos abertos
  ]
}
```

> **Nota de revisão:** os nomes `listActiveSessionsTool` etc. acima
> são **fictícios** — o plano original os apresentou como se
> existissem. A lista concreta de tools que o `global-agent`
> expõe está em
> [`packages/positronic-global-agent/src/`](../../../source/opencode/packages/positronic-global-agent/src/).
> O turn global do heartbeat é construído pelo **mesmo runtime do
> agente** e recebe as tools que ele já oferece; este plano **não**
> cria tools novas. A integração concreta acontece em GH2, lendo o
> código do `global-agent` para identificar as tools reais.

### 2.6 HTTP

```text
GET    /experimental/positronic/heartbeat
GET    /experimental/positronic/heartbeat/history?limit=N
PUT    /experimental/positronic/heartbeat           { everyMs, prompt }
POST   /experimental/positronic/heartbeat/pause
POST   /experimental/positronic/heartbeat/resume
DELETE /experimental/positronic/heartbeat
```

- **Total: 6 endpoints** (não 7 — o `POST /refresh` do rascunho
  inicial foi removido, porque a TUI já chama `refetch()` local).
- `PUT` body: `{ everyMs: number, prompt: string }`. Sem sessão.
- `GET` response: `{ heartbeat: WithNextRun | null }` (envolver o
  `WithNextRun` para alinhar com o `set/get` handler existente).
- `asHeartbeatError` continua mapeando `invalid-input → 400`,
  `missing → 404`, `busy → 409`, demais → 500.

### 2.7 Frontend TUI

```text
packages/tui/src/feature-plugins/positronic/
├── heartbeat/
│   ├── layout.tsx               HeartbeatLayout e HeartbeatContent sem id()
│   ├── presets.ts               (sem mudança)
│   └── heartbeat-presets.tsx    (sem mudança)
└── schedules/
    ├── bindings.ts              (sem mudança)
    └── layout.tsx               HeartbeatContent sem `active=...mode===...`
                                                              ^^ gates only on
                                                                 tab()
```

- `HeartbeatContent` perde o `id()` signal e a leitura de
  `api.route.current.params.sessionID`. Toda a UI lê do
  `/experimental/positronic/heartbeat` direto.
- `presetAvailable()` vira `!data.loading && !data.error && data()?.heartbeat === null`.
- `available()` vira `props.active !== false && !dialogOpen() && !pending()`
  (igual ao v1, sem `id()`).
- `HeartbeatLayout` keymap reativo permanece. `HeartbeatContent`
  sempre presente dentro do `Frame`.
- A aba `Heartbeats` do workshop continua chamando
  `<HeartbeatContent api={...} active={tab() === "heartbeats"} onDialogChange={...} onEmptyChange={...} />`
  mas `active` deixa de depender de `mode() === "browse"` (não há mais
  race entre dialog e active).
- A rota `/heartbeat-monitor` continua sendo registrada em
  [`routes.tsx:154`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx#L154)
  com o `name: "positronic.heartbeat-monitor.open"`, mas o componente
  interno ignora o `sessionID` que vem em `api.route.current.params`.
- `Ctrl+Shift+H` continua abrindo `/heartbeat-monitor`; o componente
  não exige `sessionID` no path.

---

## 3. Contratos

### 3.1 Tipos públicos (v2)

```ts
// packages/positronic-heartbeat/src/schema.ts
export const VERSION = 2
export const Definition = Schema.Struct({
  schemaVersion: Schema.Literal(VERSION),
  id: Schema.Literal("hb_global"),
  everyMs: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(60_000)),
  prompt: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(8_000)),
  enabled: Schema.Boolean,
  revision: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
  createdAt: Timestamp,
  updatedAt: Timestamp,
})

export interface SetInput {
  readonly everyMs: number
  readonly prompt: string
}
```

### 3.2 API de presets no componente (preservada)

```ts
// packages/tui/src/feature-plugins/positronic/heartbeat/presets.ts
// (sem mudança do POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md)
export const heartbeatPresets: readonly HeartbeatPreset[]
export function presetHumanInterval(everyMs: number): string
```

### 3.3 Comportamento de `set`

```ts
// packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx
const set = async (defaults?: { everyMs: number; prompt: string }, preset = false) => {
  if (!available() || (preset && !presetAvailable())) return
  setDialog(true)
  const every = await ask(props.api, "Heartbeat interval (90s, 10m, 2h, 1d)",
    defaults ? presetHumanInterval(defaults.everyMs) : current ? presetHumanInterval(current.everyMs) : "15m")
  if (every === undefined) { setDialog(false); return }
  const everyMs = interval(every)
  if (everyMs === undefined) { setDialog(false); return setNotice("Interval must be at least 60 seconds (for example 15m).") }
  const prompt = await ask(props.api, "Recurring instruction", defaults?.prompt ?? current?.prompt ?? "")
  setDialog(false)
  if (prompt === undefined) return
  if (!prompt || prompt.length > 8000) return setNotice("Prompt must contain 1–8000 characters.")
  await mutate("PUT", "", { everyMs, prompt })
}
```

A única diferença funcional do v1 é que `mutate` envia para
`/experimental/positronic/heartbeat` (sem sessionID).

### 3.4 Comportamento de `mutate`

```ts
const mutate = async (method: string, suffix = "", body?: object) => {
  if (pending()) return
  setPending(true)
  setNotice("")
  try {
    await request(props.api, `/experimental/positronic/heartbeat${suffix}`, {
      method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
    })
    await refetch()
  } catch (cause) {
    setNotice(cause instanceof Error ? cause.message : String(cause))
  } finally { setPending(false) }
}
```

---

## 4. Estrutura de arquivos

```text
source/opencode/packages/positronic-heartbeat/src/
├── index.ts                (atualizar exports se Definition mudou)
├── paths.ts                (acrescentar definitionGlobal; definition só usado na migração)
├── schema.ts               (VERSION=2, remover sessionID/directory; SetInput sem sessão)
├── store.ts                (acrescentar coluna `scope`; singleton por "global")
└── service.ts              (migrateLegacyFiles na criação; set/get/pause/resume/clear/history sem sessão)

source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/
└── positronic.ts           (REESCRITO) 6 endpoints /heartbeat (sem /session/{id})

source/opencode/packages/opencode/test/cli/
└── positronic-heartbeat.test.ts  (atualizar paths e payloads)

source/opencode/packages/positronic-heartbeat/test/
└── store.test.ts           (atualizar para singleton)

source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/
├── layout.tsx              (REESCRITO) HeartbeatContent sem id(); fetch global
├── presets.ts              (sem mudança)
└── heartbeat-presets.tsx   (sem mudança)

source/opencode/packages/tui/test/feature-plugins/positronic/
├── heartbeat-presets.test.tsx  (atualizar paths esperados)
├── heartbeat-route.test.tsx    (atualizar para nova forma)
└── schedule-workshop.test.tsx  (verificar que heartbeat tab não exige sessão)
```

**Removidos** (v1, órfãos no disco dos usuários):

- `$HOME/heartbeats/sessions/{sessionID}.md` → renomeado para
  `*.v1.bak` no primeiro start v2.
- Linhas em `heartbeats.sqlite` com `scope != 'global'` → `DELETE`
  na migração.

---

## 5. Plano incremental

### GH0 — Schema v2

- Atualizar `VERSION = 2` em `schema.ts`.
- Remover `sessionID` e `directory` de `Definition`.
- Atualizar `SetInput`.
- Adicionar teste unitário confirmando que v1 não valida (decode
  falha com `schemaVersion: 1`).
- Verificar `bun test packages/positronic-heartbeat/test/`.

**Saída:** schema v2 validando e bloqueando v1.

### GH1 — Paths, store e migração

- Acrescentar `definitionGlobal(home)` em `paths.ts`.
- Atualizar `store.ts` para singleton com `id = "hb_global"`; a tabela
  `heartbeat_sessions` ganha coluna `scope` (default `"global"`);
  queries filtram `WHERE scope = 'global'`.
- Implementar `migrateLegacyFiles(home)` em `service.ts` (ou em um
  novo `migration.ts`): renomeia `.md` v1 e trunca SQLite.
- Adicionar testes:
  - migração: criar arquivo com `schema_version: 1`, chamar
    `migrateLegacyFiles`, verificar que vira `.v1.bak`.
  - idempotência: rodar `migrateLegacyFiles` duas vezes, verificar
    que não duplica logs nem falha.
- Verificar `bun test packages/positronic-heartbeat/test/`.

**Saída:** paths e store alinhados ao escopo global; v1 órfão vira
backup e nunca quebra o start.

### GH2 — Service e runtime

- Atualizar `service.ts`:
  - `make(paths)` chama `migrateLegacyFiles(paths.home)` antes de
    criar o singleton.
  - `set(input)`, `get()`, `pause()`, `resume()`, `clear()`,
    `history({ limit })` perdem o `sessionID` da assinatura.
- Manter `due()`, `claimDue()`, `markEntered()`, `refundClaim()`,
  `skipAndPauseDue()`, `completeRun()`, `recover()` no shape atual;
  eles continuam operando sobre a tabela `heartbeat_sessions` (que
  agora tem no máximo 1 linha).
- Atualizar `index.ts` exports se necessário.
- Adicionar teste de ciclo: set + tick + cancel.

**Saída:** service global funcional, scheduler externo continua
funcionando porque opera na mesma estrutura SQLite.

### GH3 — HTTP handlers

- Reescrever os 6 endpoints em `positronic.ts`:
  - `GET /experimental/positronic/heartbeat`
  - `GET /experimental/positronic/heartbeat/history?limit=N`
  - `PUT /experimental/positronic/heartbeat` body `{ everyMs, prompt }`
  - `POST /experimental/positronic/heartbeat/pause`
  - `POST /experimental/positronic/heartbeat/resume`
  - `DELETE /experimental/positronic/heartbeat`
- `asHeartbeatError` mantém o mapeamento atual. Não reusar
  `asScheduleError`.
- O handler chama `heartbeat.set(input)` etc. **sem** passar
  `sessionID`/`directory`.
- O `directory` que vinha de `InstanceState.context` deixa de ser
  usado no path do heartbeat (o service já sabe o seu `home`).
- Atualizar `opencode/test/cli/positronic-heartbeat.test.ts` para a
  nova forma.

**Saída:** 6 endpoints HTTP prontos, sem sessões.

### GH4 — TUI

- Reescrever `HeartbeatContent` em `layout.tsx`:
  - Remover `id()` signal.
  - `createResource(async () => { ... })` fetcha
    `/experimental/positronic/heartbeat` e `/history` em paralelo.
  - `presetAvailable()` vira `!data.loading && !data.error && data()?.heartbeat === null`.
  - `mutate` usa path global (`/experimental/positronic/heartbeat`).
  - Remover o `fallback="No active session. Open a session first."`
    que envolvia o `<Show when={id()}>`.
- `HeartbeatLayout` continua idêntico, mas o keymap agora reage só a
  `data()?.heartbeat === null` (sem necessidade de sessão).
- `schedules/layout.tsx`:
  - `HeartbeatContent` chamado com `active={tab() === "heartbeats"}`
    (sem dependência de `mode()`).
  - `keymap` reativo permanece igual ao v1.
- `routes.tsx`: sem mudança.
- Atualizar `tui/test/feature-plugins/positronic/heartbeat-route.test.tsx`
  para a nova forma (sem mock de `sessionID` na rota).
- Atualizar `tui/test/feature-plugins/positronic/heartbeat-presets.test.tsx`
  para validar que os presets funcionam sem selecionar sessão.

**Saída:** TUI não exige sessão, presets disponíveis em qualquer
momento, sem regressão visual.

### GH5 — ADR 0019

- Atualizar [0019-heartbeat.md](../decisions/0019-heartbeat.md):
  - Renomear título para "Heartbeat do agente Positronic".
  - Adicionar seção "Escopo global" registrando a mudança para v2.
  - Marcar `1 por sessão` como histórico.
- Sem ADR novo (a mudança cabe como evolução do mesmo).

**Saída:** ADR coerente com o novo modelo.

### GH6 — Verificação final

- `bun test` em todos os pacotes modificados (positronic-heartbeat,
  opencode, tui).
- `npx tsgo --noEmit` no pacote `tui` e em `positronic-heartbeat`.
- `./positronic/scripts/positronic-typecheck.sh`.
- Smoke: criar heartbeat via TUI; verificar arquivo
  `$HOME/heartbeats/heartbeat.md` no disco; abrir em admin via TUI;
  confirmar presets `o`/`e` aparecem sem selecionar sessão.
- Smoke: criar sessão nova, abrir `/schedule-workshop` aba
  `Heartbeats`, confirmar que **o heartbeat global continua visível**
  sem reconfigurar.
- Smoke: deixar heartbeat em `enabled` por 1 ciclo curto (60s),
  confirmar `Run` gravado em `heartbeats.sqlite` (coluna
  `heartbeat_runs`).

**Saída:** heartbeat global funcional ponta a ponta.

---

## 6. Matriz mínima de verificação

| Camada | Evidência |
|---|---|
| Schema | `VERSION === 2`; v1 falha decode; `SetInput` sem `sessionID`/`directory` |
| Paths | `definitionGlobal(home) === $POSITRONIC_HOME/heartbeats/heartbeat.md`; `definition(home, ...)` mantido só para migração |
| Migração | Arquivos v1 renomeados para `.v1.bak` no primeiro start; linhas SQLite antigas removidas; idempotente |
| Store | Singleton com `id = "hb_global"`; duas chamadas simultâneas serializam |
| HTTP | **6** endpoints respondem 200/404/409/500 corretamente; `PUT` aceita `{ everyMs, prompt }` sem `sessionID`; `GET` sem definição retorna `{ heartbeat: null }` |
| TUI | `/heartbeat-monitor` abre sem `sessionID` na rota; `o`/`e` disponíveis em `browse` |
| TUI | `/schedule-workshop` aba Heartbeats mostra o mesmo heartbeat global |
| Cross-instance | Sem validação `session.directory === instance.directory` para heartbeat |
| Compat | v1 órfão no disco: usuário vê `.v1.bak` em `$POSITRONIC_HOME/heartbeats/sessions/` |
| ADRs | 0019 atualizado com escopo global |
| Inalterado | `@positronic/schedule`; `presets.ts`; `routes.tsx` (passa sessionID, mas componente ignora); `bindings.ts`; `keybind.ts` |

Comandos de revisão previstos:

```bash
cd source/opencode
bun test packages/positronic-heartbeat/test/
bun test packages/opencode/test/cli/positronic-heartbeat.test.ts
bun test packages/tui/test/feature-plugins/positronic/heartbeat-presets.test.tsx \
          packages/tui/test/feature-plugins/positronic/heartbeat-route.test.tsx \
          packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx
cd packages/tui && npx tsgo --noEmit && cd ../..
cd ../..
./positronic/scripts/positronic-typecheck.sh
```

Os testes nunca são executados da raiz de `source/opencode`.

---

## 7. Critérios de aceite

- [ ] `VERSION === 2` no schema; v1 falha decode.
- [ ] `$HOME/heartbeats/heartbeat.md` é o único path de persistência do v2.
- [ ] v1 legada vira `.v1.bak` no primeiro start; nenhum log de erro; idempotente.
- [ ] TUI abre `/heartbeat-monitor` e `/schedule-workshop` aba
      `Heartbeats` sem selecionar sessão.
- [ ] `o` e `e` pré-preenchem dialogs com presets e gravam heartbeat
      global.
- [ ] Heartbeat configurado persiste além do ciclo de vida de qualquer
      sessão individual.
- [ ] 6 endpoints HTTP funcionam (`GET`, `GET history`, `PUT`,
      `POST /pause`, `POST /resume`, `DELETE`).
- [ ] ADR 0019 atualizado com escopo global.
- [ ] Testes focados passam e typecheck passa em todos os pacotes
      modificados.

---

## 8. Riscos restantes

| Risco | Mitigação |
|---|---|
| Usuários com v1 ativa perdem configuração | Backup automático para `.v1.bak`; mensagem no log do daemon; doc no plano |
| Runtime tools pesadas (ex: `listActiveSessions`) podem falhar | Service loga warning mas não derruba o heartbeat; run marca como `failed` com detail |
| Sem `sessionID` na rota `/heartbeat-monitor`, fica ambíguo qual sessão mostrar como "ativa" | TUI não mostra nenhuma sessão específica; mostra snapshot global do agente |
| Build com TS errors em caminhos que ainda importam `sessionID` | Gate explícito: `bun typecheck` em todos os pacotes modificados antes de commit |
| Cross-instance validation removida pode abrir brecha de segurança | Validação continua em outro nível (auth do HTTP handler); sem regressão |
| `everyMs` mínimo 60s é muito agressivo para "24/7" | Decisão consciente; `OpenClaw` também limita a 5min como mínimo |
| Sub-agente pesado se N sessões > 50 | Tools filtram top-K por `lastActivityAt`; fora do escopo deste plano definir o K |
| Presets OpenClaw/Hermes foram pensados para escopo de sessão | Decisão consciente: manter prompts idênticos; o "agente global" é semanticamente equivalente |
| `routes.tsx` continua passando `sessionID` mesmo sem uso | Decisão consciente: mantém compat com handlers existentes; o componente da rota ignora |

---

## 9. Referências

- [`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md)
- [`POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md)
- [`POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md`](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md)
- [ADR 0019 — Heartbeat](../decisions/0019-heartbeat.md)
- [`positronic-heartbeat/src/schema.ts`](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts)
- [`positronic-heartbeat/src/paths.ts`](../../../source/opencode/packages/positronic-heartbeat/src/paths.ts)
- [`positronic-heartbeat/src/store.ts`](../../../source/opencode/packages/positronic-heartbeat/src/store.ts)
- [`positronic-heartbeat/src/service.ts`](../../../source/opencode/packages/positronic-heartbeat/src/service.ts)
- [`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
- [`packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx)
- [`packages/tui/src/feature-plugins/positronic/heartbeat/presets.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/presets.ts)
- [`packages/tui/src/feature-plugins/positronic/routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx)
- [`packages/tui/src/config/keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts#L233)
- [OpenClaw Gateway Heartbeat](https://openclaw-docs.beaverslab.xyz/en/gateway/heartbeat) — default 30m, workspace-level, sem sessão
- [Paperclip Agent Architecture](https://martianlee.github.io/kb/2026-04-15-paperclip-architecture) — heartbeat por agent, sessão curta
- [Hermes Agent always-on](https://zackproser.com/blog/building-always-on-ai-assistant) — daemon global com `SOUL.md` + `USER.md`
- [Proactive AI Agents](https://zylos.ai/research/2026-05-28-proactive-ai-agents-autonomous-monitors/) — pattern de "wake, observe, reason, act"
- [OpenClaw cron vs heartbeat](https://chenguangliang.com/en/posts/blog081_openclaw-cron-heartbeat-automation/) — heartbeat para checks batched/contextuais; cron para precisão
- [Pydantic schema evolution](https://theneuralbase.com/structured-outputs/learn/advanced/backward-compatible-schema-changes/) — version marker para evitar ambiguity