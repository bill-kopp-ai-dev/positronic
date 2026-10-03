# POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN

> **Status:** Plano aprovado; implementação pendente (HP0–HP3).
> **Data:** 2026-10-03
> **Owner:** `@opencode-ai/tui` (feature plugin `positronic/heartbeat`)
> **Escopo:** seleção de presets **OpenClaw** e **Hermes Agent** na aba Heartbeats do Schedule Workshop e na rota dedicada `/heartbeat-monitor`.
> **ADRs vigentes:**
> [0003 — Server mode](../decisions/0003-server-mode.md),
> [0006 — Permissive default](../decisions/0006-permissive-default.md),
> [0010 — Schedules](../decisions/0010-schedules.md),
> [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
> [0019 — Heartbeat](../decisions/0019-heartbeat.md).
> **Planos irmãos:**
> [`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md),
> [`POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md`](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md).

---

## 0. Decisão executiva

Não criar heartbeats persistidos automaticamente. A TUI oferece dois
**presets nomeados no seletor** (`OpenClaw` e `Hermes Agent`) que
pré-preenchem `everyMs` + `prompt` no diálogo de criação, deixando o
operador revisar antes de salvar. Os presets ficam em código (não em
disco) e a tela de vazio passa a sugerir `1`/`2` além de `s`.

A entrega cobre duas superfícies idênticas, sem novo HTTP, novo schema
ou novo endpoint:

| Superfície | Local do preset |
|---|---|
| `/schedule-workshop` → tab `Heartbeats` | lista os dois presets no estado vazio |
| `/heartbeat-monitor` (rota dedicada) | lista os dois presets no estado vazio |

A seleção **pré-preenche** os dois `DialogPrompt` atuais
(`Heartbeat interval` + `Recurring instruction`); o operador confirma
ou edita antes do `enter submit`. Nada é gravado até o `PUT` final.

### 0.1 Mudanças no fluxo atual

| Estado | Antes | Depois |
|---|---|---|
| Vazio (sem heartbeat) | `Press s to set one.` | `Press s to set one, or pick a preset: 1 OpenClaw (every 30m) · 2 Hermes Agent (every 15m)` |
| `s` (set manual) | dialogs vazios | dialogs vazios (inalterado) |
| `1` no estado vazio | (sem efeito) | pré-preenche `everyMs=1800000`, prompt `OpenClaw`, abre os dois dialogs |
| `2` no estado vazio | (sem efeito) | pré-preenche `everyMs=900000`, prompt `Hermes Agent`, abre os dois dialogs |
| Edição (`s` com heartbeat existente) | pré-preenche com o atual | inalterado (edições preservam o conteúdo do usuário) |
| `1`/`2` com heartbeat existente | (sem efeito) | inalterado (atalho só age no estado vazio) |

### 0.2 Conteúdo dos presets

| Preset | `everyMs` | `prompt` |
|---|---|---|
| **OpenClaw** | `1800000` (30 min) | `Read ~/.positronic/HEARTBEAT.md (if present) and MEMORY.md. If there is pending work, address the most urgent item. If everything is on track, reply only with HEARTBEAT_OK.` |
| **Hermes Agent** | `900000` (15 min) | `Review pending subagent runs and queued cron schedules for this session. Surface any stalled tasks, rate-limit sleeps, or subagents without output in the last 30 minutes. If everything is healthy, reply with HEARTBEAT_OK.` |

A escolha de 30m e 15m segue a literatura: o OpenClaw documenta 30m como
default; o Hermes Agent opera entre 15m e 60m para triage sem queimar
tokens. O contrato `HEARTBEAT_OK` é o ack silencioso usado pelos dois.

### 0.3 Correções aplicadas nesta revisão

1. **Atalhos durante digitação.** `1` e `2` só disam presets quando o
   modo é `browse` e não há heartbeat ativo. Enquanto um `DialogPrompt`
   recebe texto (`mode === "dialog"`), os atalhos ficam mudos.
2. **Preset vs. edição.** Quando já existe heartbeat, `1`/`2` não
   substituem o conteúdo; editar a `set` (`s`) continua usando o prompt
   atual como valor inicial do segundo dialog.
3. **Texto de descrição.** O parágrafo descritivo dos presets só
   aparece na própria tela de presets (estado vazio + diálogo de
   criação); não vira campo no Markdown canônico nem no SQLite.
4. **Sem schema migration.** O Markdown canônico e a tabela SQLite
   permanecem idênticos. Presets são apenas defaults no cliente.
5. **Sem nova rota, sem nova command.** As duas superfícies usam o
   mesmo preset list; a tecla `1`/`2` existe em ambos.
6. **Origem do preset não persistida.** O operador pode salvar o prompt
   exatamente como o preset ofereceu; o arquivo `.md` no disco não
   carrega nenhum selo `preset: "openclaw"` para evitar schema
   migration. Isso é decisão consciente, não omissão.

### 0.4 Resolução do conflito de binding `1`/`2`

Em [`schedules/bindings.ts#L12-13`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts#L12-L13)
as teclas `1` e `2` já estão associadas a `tabSchedules` e
`tabHeartbeats` no workshop. Sem regra explícita, o keymap do
`HeartbeatContent` e o do workshop competiriam pela mesma tecla quando
a aba Heartbeats estivesse ativa e vazia. A solução escolhida é
**deslocar os presets para `o` (OpenClaw) e `e` (Hermes) apenas
quando o heartbeat está vazio** e deixar `1`/`2` dedicados à troca de
aba. Isso evita colisão sem introduzir um estado implícito.

| Tecla | Quando vazio (Heartbeats ativa) | Quando há heartbeat | Outros modos |
|---|---|---|---|
| `1` | `tabSchedules` | `tabSchedules` | igual |
| `2` | `tabHeartbeats` | `tabHeartbeats` | igual |
| `o` | **preset OpenClaw** | (sem efeito) | (sem efeito) |
| `e` | **preset Hermes** | (sem efeito) | `edit prompt` na aba Schedules |

`o` e `e` são letras não usadas em `HeartbeatContent` (que usa
`s/p/r/c/F5`). Na aba Schedules, `e` significa `edit prompt`; o
binding `positronic.heartbeat.preset.hermes` precisa ser registrado em
uma camada do `HeartbeatContent` que **só emite comandos quando
`active === true`**, então não colide com `edit prompt` da aba
Schedules (que está em `scheduleBindings`, registrada por outra camada).

Para preservar o discovery, o help da aba Heartbeats cita `o` e `e`
no estado vazio; com heartbeat ativo, o help volta a ser `s/p/r/c/F5`.

---

## 1. Baseline antes da implementação

| Área | Estado real | Implicação |
|---|---|---|
| `HeartbeatLayout` | [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx) monta `Frame`, `useCloseRoute` e `HeartbeatContent` | O texto de estado vazio vive em `<text>No heartbeat configured. Press s to set one.</text>` na linha 107 |
| `HeartbeatContent` | exporta `props.active?: boolean` e `props.onDialogChange?`; renderiza o bloco `No heartbeat configured` em `data.heartbeat == null` | É o ponto onde os presets aparecem para as duas rotas |
| Diálogo `set` | função `set()` chama `ask("Heartbeat interval (90s, 10m, 2h, 1d)", ...)` seguido de `ask("Recurring instruction", ...)` | Os valores default são `current ? ${current.everyMs/60000}m : "15m"` e `current?.prompt ?? ""` |
| Tab Heartbeats no workshop | `<HeartbeatContent api={props.api} active={tab()==="heartbeats"} onDialogChange={...} />` já recebe a prop `active` | Reuso direto; nenhum wrapper adicional |
| Keymap do workshop | [`schedules/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts) já silencia os atalhos de Schedules quando `tab() === "heartbeats"` e modo não é `browse` | Os atalhos `1`/`2` devem ser registrados em uma camada que vê o estado vazio do heartbeat, não o estado do workshop |
| Keymap do heartbeat | `useBindings` no `HeartbeatContent` registra comandos `positronic.heartbeat.{set,pause,resume,clear,refresh}` | Os presets viram comandos `positronic.heartbeat.preset.{openclaw,hermes}` |
| Output | `useTerminalDimensions` no workshop já existe; o heartbeat dedicado não usa `compact` | Layout idêntico entre as duas superfícies; texto cabe em qualquer largura ≥ 60 colunas |
| Tema | `theme.current.{primary, textMuted, borderSubtle}` | Cores dos presets seguem o mesmo padrão de `ScheduleTabs` |

Antes de implementar, ler também:

- [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx)
  (função `set`, função `interval`, keymap e bloco de estado vazio);
- [`schedules/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx)
  (uso de `HeartbeatContent` na aba `heartbeats`);
- [`schedules/tabs.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/tabs.tsx)
  (padrão visual de header com duas opções);
- [`schedules/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts)
  (regra de silenciar atalhos durante `mode === "dialog"`);
- [`projects/frame.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx)
  (`Frame`, `useCloseRoute`);
- [`projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx)
  (`Card`, `StatusBadge`, `KeyChip`).

---

## 2. Arquitetura

### 2.1 Limites entre módulos

```text
@opencode-ai/tui
  feature-plugins/positronic/heartbeat/
    layout.tsx               HeartbeatLayout e HeartbeatContent ganham presets
    presets.ts               (novo) constants + funções auxiliares
    heartbeat-presets.tsx    (novo) componente visual dos presets
  feature-plugins/positronic/schedules/
    bindings.ts              registra 1/2 quando aba Heartbeats está vazia
    layout.tsx               (sem mudança funcional além do tab keymap)

@positronic/heartbeat              (sem mudança)
  schema, paths, store, service, runner

packages/opencode                  (sem mudança)
  HTTP, CLI, slash

positronic-schedule                (sem mudança)
```

A constante pode viver em `heartbeat/presets.ts` (exportada e reusada
pelas duas rotas) ou inline em `HeartbeatContent`. O plano prefere um
arquivo próprio para evitar reescrita quando aparecer um terceiro preset.

### 2.2 Fluxo do preset

```text
HeartbeatContent monta com data().heartbeat == null
  ├─ mostra o bloco "No heartbeat configured" + lista de presets
  └─ registra keymap quando active === true

operador pressiona 1
  ├─ usePresetBinding executa openClaw()
  │    ├─ ask("Heartbeat interval (90s, 10m, 2h, 1d)", "30m")
  │    │    └─ ESC ou vazio: cancela sem mutação
  │    ├─ everyMs = interval("30m") === 1_800_000
  │    ├─ ask("Recurring instruction", promptOpenClaw)
  │    │    └─ ESC ou vazio: cancela sem mutação
  │    └─ mutate("PUT", "", { everyMs, prompt })
  └─ refetch() busca "Local / Pocket"

operador pressiona 2
  └─ idem, com "15m" e promptHermesAgent

operador pressiona s (sem mudança)
  └─ diálogo atual, defaults vazios ou atuais

operador pressiona s durante DialogPrompt
  └─ sem efeito: o keymap silencia quando onDialogChange(true)
```

### 2.3 Forma do componente

```text
┌─ Frame: Heartbeat ───────────────────────────────────── [? help · esc close] ─┐
│ No heartbeat configured. Press s to set one, or pick a preset:                │
│  1 OpenClaw (every 30m)                                                      │
│    Periodic wake driven by HEARTBEAT.md; replies HEARTBEAT_OK when idle.    │
│  2 Hermes Agent (every 15m)                                                  │
│    Triage of pending subagents and queued schedules.                        │
│  s set manually                                                              │
├──────────────────────────────────────────────────────────────────────────────┤
│ Recent runs                                                                  │
│ No runs recorded.                                                            │
└──────────────────────────────────────────────────────────────────────────────┘
```

`KeyChip` indica a tecla; o nome e a descrição usam `textMuted` quando
não selecionados. Os presets não ficam clicáveis (mouse) no v1; apenas
teclado. Essa decisão evita mexer no event handler de mouse e mantém
consistência com o resto do `HeartbeatContent` (que também não usa
`onMouseUp`).

### 2.4 Estado vazio vs. heartbeat existente

| Estado | Comportamento |
|---|---|
| `data.loading === true` | mostra `Loading heartbeat...` (sem presets) |
| `data.error` | mostra `String(data.error)` em vermelho (sem presets) |
| `data() == null` | erro de fetch (sem presets) |
| `data()?.heartbeat == null` | **mostra presets** + fallback atual |
| `data()?.heartbeat != null` | sem presets; UI normal do heartbeat |

O `Show` que decide isso fica dentro de `HeartbeatContent`, não no
`HeartbeatLayout`, para que a aba `Heartbeats` do workshop receba o
mesmo componente com o mesmo comportamento.

### 2.5 Keymap

| Comando | Tecla | Disponível quando |
|---|---|---|
| `positronic.heartbeat.preset.openclaw` | `o` | `active === true` e `data()?.heartbeat == null` e modo `browse` |
| `positronic.heartbeat.preset.hermes` | `e` | idem |
| `positronic.heartbeat.set` | `s` | (existente; sem mudança) |
| `positronic.heartbeat.pause` | `p` | (existente) |
| `positronic.heartbeat.resume` | `r` | (existente) |
| `positronic.heartbeat.clear` | `c` | (existente) |
| `positronic.heartbeat.refresh` | `f5` | (existente) |

A escolha de `o`/`e` evita colisão com `1`/`2` do workshop, que
permanecem dedicadas a `tabSchedules`/`tabHeartbeats`. Ver §0.4 para
a justificativa completa.

`useBindings` no `HeartbeatContent` recebe um signal interno
`dialogOpen` (estado inicial `false`, alternado por `onDialogChange`)
e um signal `empty` derivado de `data()?.heartbeat == null`. Quando
`active === false`, **o componente inteiro registra `commands: []`**,
igual ao comportamento atual. Quando `dialogOpen === true`, os
bindings de preset também ficam mudos. Somente `s/p/r/c/F5` ficam
registrados em todos os estados `browse`, com presets acrescidos
quando `empty === true`.

`HeartbeatLayout` e o layout da aba Heartbeats no workshop passam a
montar a `keymap` reativamente: `"s set · p pause · r resume · c clear · F5 refresh"`
no estado normal e `"s set · o OpenClaw · e Hermes · p pause · r resume · c clear · F5 refresh"`
quando `empty === true`.

---

## 3. Contratos

### 3.1 Tipos e constantes

```ts
// feature-plugins/positronic/heartbeat/presets.ts

export interface HeartbeatPreset {
  readonly id: "openclaw" | "hermes-agent"
  readonly title: string
  readonly everyMs: number
  readonly prompt: string
  readonly description: string
}

export const HEARTBEAT_PRESETS: readonly HeartbeatPreset[] = [
  {
    id: "openclaw",
    title: "OpenClaw",
    everyMs: 30 * 60 * 1000,
    description: "Periodic wake driven by HEARTBEAT.md; replies HEARTBEAT_OK when idle.",
    prompt:
      "Read ~/.positronic/HEARTBEAT.md (if present) and MEMORY.md. " +
      "If there is pending work, address the most urgent item. " +
      "If everything is on track, reply only with HEARTBEAT_OK.",
  },
  {
    id: "hermes-agent",
    title: "Hermes Agent",
    everyMs: 15 * 60 * 1000,
    description: "Triage of pending subagents and queued schedules; surfaces stalled work.",
    prompt:
      "Review pending subagent runs and queued cron schedules for this session. " +
      "Surface any stalled tasks, rate-limit sleeps, or subagents without output in the last 30 minutes. " +
      "If everything is healthy, reply with HEARTBEAT_OK.",
  },
] as const
```

O intervalo é tipado em ms (`number`) e a função `interval(value)`
existente já trata `30m`/`15m` no parsing de input do dialog. A constante
passa o **valor humano** para o dialog e o `everyMs` ao `mutate`.

### 3.2 API de presets no componente

```ts
// feature-plugins/positronic/heartbeat/heartbeat-presets.tsx

export function HeartbeatPresets(props: {
  api: TuiPluginApi
  onSelect: (preset: HeartbeatPreset) => void
}) {
  // mostra lista com KeyChip "1" e "2", título, everyMs e description
  // cada item tem onMouseUp opcional para simetria futura, mas no v1 só teclado
}

export function presetHumanInterval(preset: HeartbeatPreset): string {
  // devolve "30m" para 1_800_000 e "15m" para 900_000
  // se o valor não casar, devolve `${preset.everyMs} ms`
}
```

`onSelect` é fornecido por `HeartbeatContent` e executa o mesmo
algoritmo da função `set()` atual, mas com defaults do preset.

### 3.3 Comportamento de `onSelect`

```ts
function applyPreset(preset: HeartbeatPreset) {
  props.onDialogChange?.(true)
  const every = await ask(
    props.api,
    "Heartbeat interval (90s, 10m, 2h, 1d)",
    presetHumanInterval(preset),
  )
  if (every === undefined) { props.onDialogChange?.(false); return }
  const everyMs = interval(every)
  if (everyMs === undefined) {
    props.onDialogChange?.(false)
    return setNotice("Interval must be at least 60 seconds (for example 15m).")
  }
  const prompt = await ask(props.api, "Recurring instruction", preset.prompt)
  props.onDialogChange?.(false)
  if (prompt === undefined) return
  if (!prompt || prompt.length > 8000) return setNotice("Prompt must contain 1–8000 characters.")
  await mutate("PUT", "", { everyMs, prompt })
}
```

A função difere de `set()` apenas nos defaults; o resto é idêntico para
não duplicar validação.

### 3.4 Mudanças no help

A linha de ajuda do `HeartbeatLayout` passa a incluir
`1/2 presets` quando o heartbeat está vazio. A `keymap` da aba
Heartbeats no workshop também. Texto atual:

```text
s set · p pause · r resume · c clear · F5 refresh
```

Texto novo (no estado vazio):

```text
s set · 1 OpenClaw · 2 Hermes · p pause · r resume · c clear · F5 refresh
```

Quando o heartbeat já existe, a `keymap` permanece inalterada para
evitar polui a barra de status com atalhos sem função.

---

## 4. Estrutura de arquivos

```text
source/opencode/packages/tui/src/feature-plugins/positronic/
├── heartbeat/
│   ├── layout.tsx               (adiciona presets no estado vazio + 2 comandos)
│   ├── presets.ts               (novo) constantes e helper
│   └── heartbeat-presets.tsx     (novo) componente visual
└── schedules/
    ├── bindings.ts              (atalhos 1/2 quando aba Heartbeats e estado vazio)
    └── layout.tsx               (keymap da aba Heartbeats mostra os presets)

source/opencode/packages/tui/test/feature-plugins/positronic/
├── heartbeat-presets.test.tsx     (novo) seleção, defaults e validação
└── heartbeat-route.test.tsx      (estende: presets no estado vazio)
```

Nada muda em:

- `@positronic/heartbeat` (schema, store, service, runtime);
- `packages/opencode` (HTTP, CLI, command templates);
- `@positronic/schedule`;
- `positronic-schedule` e `positronic-heartbeat`;
- `packages/client` (sem novo endpoint, sem nova geração);
- ADRs.

---

## 5. Plano incremental

### HP0 — Constantes e tipos

- Criar `heartbeat/presets.ts` com `HEARTBEAT_PRESETS` e `presetHumanInterval`.
- Cobrir com teste unitário focado: valores em ms e parsing de string.
- Verificar `bun typecheck` no pacote `tui`.

**Saída:** constantes tipadas e testáveis sem tocar JSX.

### HP1 — Componente visual

- Criar `heartbeat-presets.tsx` com layout idêntico ao esboço da seção 2.3.
- Usar `KeyChip` para as teclas `1`/`2`; texto principal usa `primary`
  para o título e `textMuted` para a descrição.
- Testar renderização: dois itens, ordem `openclaw` → `hermes-agent`,
  descrições presentes, keymap visível.

**Saída:** o componente é reusado por ambas as rotas.

### HP2 — Integração em `HeartbeatContent`

- Importar `HEARTBEAT_PRESETS` e `applyPreset` em `heartbeat/layout.tsx`.
- Substituir o `<text>No heartbeat configured. Press s to set one.</text>`
  por um bloco que mostra a mensagem atual **mais** a lista de presets.
- Refatorar `set()` para extrair a lógica comum em `applyPreset(preset?)`
  ou inline a duplicação consciente (escolha do plano: inline,
  porque a duplicação cabe em 6 linhas e evita abstração prematura).
- Registrar dois comandos novos em `useBindings`:
  `positronic.heartbeat.preset.openclaw` e `…preset.hermes`.
- Os comandos viram `bindings` com chaves `1` e `2`. Eles ficam ativos
  somente quando `props.active !== false` **e** `data()?.heartbeat == null`
  **e** `onDialogChange` reportou `false`. A função `useBindings` já
  ouve `props.active`; a condição do heartbeat vazio precisa de um
  signal interno ou de uma prop nova (`props.empty?: boolean`).
- A `keymap` da aba Heartbeats no workshop também precisa refletir os
  presets no estado vazio. `schedules/bindings.ts` recebe uma prop
  extra `heartbeatEmpty` ou lê via prop drilling. A escolha do plano é
  **prop drilling**, porque a UI do workshop já passa `active` adiante.
- Atualizar o help do `HeartbeatLayout` para listar `1 OpenClaw · 2 Hermes`
  no estado vazio.
- Estender `heartbeat-route.test.tsx` para cobrir:
  - presets aparecem no estado vazio;
  - `1` pré-preenche `30m` e o prompt OpenClaw no primeiro dialog;
  - `2` idem para `15m` e Hermes;
  - `1` e `2` não fazem nada com heartbeat existente;
  - `1` e `2` não fazem nada com `active === false`;
  - cancelar o primeiro dialog não muta nada.

**Saída:** ambas as rotas mostram os presets e respondem aos atalhos.

### HP3 — Verificação final

- `bun typecheck` no pacote `tui`.
- `bun test test/feature-plugins/positronic/heartbeat-presets.test.tsx test/feature-plugins/positronic/heartbeat-route.test.tsx test/feature-plugins/positronic/schedule-workshop.test.tsx`.
- `./positronic/scripts/positronic-typecheck.sh` na raiz do projeto.
- Smoke manual: abrir `/schedule-workshop` → aba `Heartbeats`, confirmar
  presets no estado vazio, pressionar `1`, revisar dialogs, salvar.
- Smoke manual: abrir `/heartbeat-monitor` (sem heartbeat), confirmar
  presets, pressionar `2`, salvar, conferir `Enabled · every 15m` e o
  prompt Hermes na listagem.
- Confirmar `Ctrl+Shift+H` ainda abre `/heartbeat-monitor` com os
  presets visíveis, e `Ctrl+Shift+S` ainda abre `/schedule-workshop`.

**Saída:** fluxo completo de presets funciona ponta a ponta em ambas
as superfícies.

---

## 6. Matriz mínima de verificação

| Camada | Evidência |
|---|---|
| Constantes | `HEARTBEAT_PRESETS[0].everyMs === 1_800_000`; `presetHumanInterval` devolve `"30m"` e `"15m"`; ordem dos itens |
| Renderização | Lista mostra `1 OpenClaw` e `2 Hermes Agent` no estado vazio de ambas as rotas |
| Atalhos | `1` e `2` disparam `applyPreset` apenas com `active === true`, `data.heartbeat == null` e modo `browse` |
| Diálogos | Defaults dos dialogs usam `presetHumanInterval` e `preset.prompt`; cancelamento não muta |
| Mutação | `mutate("PUT", "", { everyMs, prompt })` usa o `everyMs` do preset, não o valor de `Date.now()` |
| Keymap | `keymap` da aba Heartbeats inclui `1 OpenClaw · 2 Hermes` apenas no estado vazio |
| Inalterado | `Ctrl+Shift+H` continua abrindo `/heartbeat-monitor`; `Ctrl+Shift+S` continua abrindo `/schedule-workshop`; `/heartbeat` e `/hb` slashes inalterados; HTTP/CLI/schema/service do `@positronic/heartbeat` inalterados |

Comandos de revisão previstos:

```bash
cd source/opencode/packages/tui
bun test test/feature-plugins/positronic/heartbeat-presets.test.tsx \
          test/feature-plugins/positronic/heartbeat-route.test.tsx \
          test/feature-plugins/positronic/schedule-workshop.test.tsx

cd ../..
./positronic/scripts/positronic-typecheck.sh
```

Os testes nunca são executados da raiz de `source/opencode`.

---

## 7. Critérios de aceite

- [ ] `/heartbeat-monitor` no estado vazio mostra os presets OpenClaw e
      Hermes Agent com teclas `o` e `e`, descrição e intervalo.
- [ ] `/schedule-workshop` → aba `Heartbeats` no estado vazio mostra os
      mesmos presets.
- [ ] `o` pré-preenche `Heartbeat interval` com `30m` e `Recurring
      instruction` com o prompt OpenClaw.
- [ ] `e` pré-preenche `Heartbeat interval` com `15m` e `Recurring
      instruction` com o prompt Hermes Agent.
- [ ] Editar os dialogs após o preset não impede salvar; validações
      atuais (`everyMs >= 60000`, prompt 1–8000 chars) continuam
      valendo.
- [ ] Cancelar qualquer um dos dois dialogs descarta a seleção sem
      mutação e sem erro visível.
- [ ] Com heartbeat existente, `o` e `e` não fazem nada; `s` continua
      editando o atual.
- [ ] Com `active === false` (aba Schedules), `o` e `e` não fazem nada.
- [ ] `1` e `2` continuam dedicadas a `tabSchedules`/`tabHeartbeats` no
      workshop; `e` continua `edit prompt` na aba Schedules; nenhum
      preset é acionado por engano.
- [ ] `Ctrl+Shift+H` e `Ctrl+Shift+S` permanecem com seus usos atuais.
- [ ] Nenhuma rota, endpoint HTTP, schema, ADR, capability doc ou
      cliente gerado mudou.
- [ ] Testes focados passam e typecheck do pacote `tui` e do
      superprojeto passam.

---

## 8. Riscos restantes

| Risco | Mitigação |
|---|---|
| Colisão das teclas `o`/`e` com futuros atalhos globais | `useBindings` é scoped ao `HeartbeatContent`; presets só vivem dentro dele e só com `active === true`. Documentar a escolha na revisão do keybind |
| Operador aceita o prompt do preset sem ler | O segundo dialog ainda recebe `enter submit` explícito; nada é gravado no `ask`. O help da `keymap` cita o nome do preset |
| Prompt do OpenClaw referencia `~/.positronic/HEARTBEAT.md` e `MEMORY.md` que podem não existir | Os presets são defaults no cliente; o agente é quem lê durante o turno. A TUI mostra a descrição literal; a criação de `MEMORY.md` é responsabilidade da feature `agent/identity`, fora do escopo deste plano |
| Prompt longo em terminal estreito | Largura mínima estimada: 60 colunas. Abaixo disso, o `Frame` já quebra; a `description` permanece visível por ser curta |
| Lista de presets crescer e poluir a tela | v1 tem 2 itens; novo preset é edição simples em `presets.ts`. Se passar de 4, mover para sub-modal |
| Tecla `o` ou `e` colidir com comandos do terminal | Mesmo padrão dos atalhos `s/p/r/c` existentes; se o terminal interceptar, comportamento atual permanece |
| Operador interpretar preset como default global | Texto da `description` é literal e fica visível na tela; nenhum campo `preset` é gravado no `.md` |

---

## 9. Referências

- [`POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md`](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md)
- [`POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md`](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md)
- [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx)
- [`schedules/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx)
- [`schedules/tabs.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/tabs.tsx)
- [`schedules/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts)
- [`projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx)
- [OpenClaw Heartbeat — defaults](https://openclaw-docs.beaverslab.xyz/en/gateway/heartbeat)
- [Hermes Agent — Scheduled Tasks (Cron)](https://hermesagent.org.cn/en/docs/user-guide/features/cron)
- [Hermes Agent cron automation — context_from e gating](https://xiangyugongzuoliu.com/hermes-agent-cron-automation/)