# POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN

> **Status:** Histórico da entrega de presets por sessão; presets mantidos e adaptados ao heartbeat global. Ver [plano global](./POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md).
> **Data:** 2026-10-03
> **Owner:** `@opencode-ai/tui` (feature plugin `positronic/heartbeat`)
> **Escopo:** presets inspirados em OpenClaw e Hermes Agent na aba Heartbeats do
> `/schedule-workshop` e na rota dedicada `/heartbeat-monitor`.
> **ADRs vigentes:**
> [0003 — Server mode](../decisions/0003-server-mode.md),
> [0006 — Permissive default](../decisions/0006-permissive-default.md),
> [0010 — Schedules](../decisions/0010-schedules.md),
> [0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md),
> [0019 — Heartbeat](../decisions/0019-heartbeat.md).
> **Planos irmãos:**
> [Heartbeat](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md) e
> [Schedule Workshop](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md).

---

## 0. Decisão

Oferecer dois modelos de preenchimento no **estado vazio de uma sessão ativa**.
Selecionar um modelo abre os mesmos diálogos de `s set`, com intervalo e
instrução inicial editáveis. O operador confirma os dois campos; somente
depois a TUI envia o `PUT` já existente. Não há criação automática,
persistência da origem do preset, endpoint, schema ou capability novos.

As duas superfícies reutilizam `HeartbeatContent`. A rota dedicada e a aba
Heartbeats do workshop devem mostrar a mesma lista e executar a mesma ação.
No workshop, `1` e `2` continuam reservados para trocar de aba; os
atalhos dos presets são **`o` para OpenClaw** e **`e` para Hermes Agent**
nas duas superfícies. Na aba Schedules, `e` continua sendo `edit prompt`
e `o` continua abrindo a visualização do prompt.

| Situação | `o` / `e` | `s` | `1` / `2` no workshop |
|---|---|---|---|
| Sessão ativa, definição carregada e ausente | abre diálogo com defaults do preset | abre diálogo com `15m` e prompt vazio | troca de aba |
| Heartbeat existente | sem efeito | edita usando valores atuais | troca de aba |
| Sem sessão, carregando ou com erro | sem efeito | preservar comportamento atual de `set`, sem criar preset | troca de aba |
| Diálogo aberto | sem efeito | sem efeito | sem efeito |
| Mutação de heartbeat em andamento | sem efeito | sem efeito | troca de aba |
| Ajuda do workshop aberta | sem efeito | sem efeito | sem efeito até fechar a ajuda |
| Aba Schedules ativa | comandos de Schedules | sem efeito | troca de aba |

### 0.1 Significado dos nomes

Estes são **modelos locais de instrução**, inspirados na cadência e no estilo
de acompanhamento dos produtos citados. Não importam o runtime, o formato de
arquivos, o roteamento, a supressão de respostas ou os defaults globais deles.
O Positronic v1 executa um turno comum na **mesma sessão**, sujeito às
permissões e ferramentas disponíveis nessa sessão.

| Modelo | Intervalo sugerido | Instrução inicial (texto exato) |
|---|---:|---|
| OpenClaw | `30m` (`1_800_000` ms) | `Review the current session for explicitly pending work. If ~/.positronic/HEARTBEAT.md exists and is accessible, use it as an optional checklist. Verify any relevant status before acting. Report meaningful progress or a concrete blocker; otherwise reply "No action needed." Do not invent tasks from old conversation.` |
| Hermes Agent | `15m` (`900_000` ms) | `Review work explicitly pending in this session. If active subagent runs or scheduled tasks are visible through available tools, check their status and report confirmed stalls, failures, or meaningful changes. Do not assume a queue or create new work. If there is no update, reply "No updates."` |

O arquivo `~/.positronic/HEARTBEAT.md` é **opcional**, lido pelo agente
somente se existir e estiver acessível. O preset não cria esse arquivo; ele
não presume `MEMORY.md` nem uma pasta de memória canônica. O modelo Hermes
também não presume que exista fila de cron ou vínculo entre schedules e a
sessão. O operador pode adaptar ambos os prompts antes de salvar.

Os intervalos são escolhas do Positronic para os modelos, não defaults
universais dos produtos. A [documentação do OpenClaw](https://docs.openclaw.ai/gateway/heartbeat)
cita `30m` como default geral, sujeito a configuração e modo de
autenticação. A [documentação do Hermes](https://hermes-agent.nousresearch.com/docs/user-guide/features/heartbeat)
mostra `15m` em um exemplo de heartbeat de sessão; não o estabelece como
default. Nenhum `HEARTBEAT_OK`, `NO_REPLY` ou outra palavra de confirmação
será tratada como silenciosa: a ADR 0019 não implementa essa supressão e a
resposta normal pode aparecer no histórico da sessão.

### 0.2 Correções desta revisão

- Unificar a escolha de `o`/`e` em fluxos, desenho, contratos, tarefas,
  testes e critérios de aceite. `1`/`2` pertencem à navegação do workshop.
- Descrever os prompts como adaptações locais, remover dependências não
  garantidas de `MEMORY.md`, fila de cron e `HEARTBEAT_OK` silencioso.
- Usar a extensão real `heartbeat-route.test.ts`; o arquivo existente
  não é `.tsx`.
- Manter os atalhos do heartbeat dentro de `HeartbeatContent`, sem mudar
  `schedules/bindings.ts` nem introduzir `heartbeatEmpty` nele.
- Fazer o footer refletir o estado carregado do componente, sem tratar
  `undefined`, loading ou erro como heartbeat vazio.
- Reaproveitar um só fluxo de diálogos e validação para `s` e presets;
  bloquear reentrância enquanto o diálogo estiver aberto ou houver mutação.

---

## 1. Baseline confirmado no checkout

| Área | Estado atual | Consequência para a implementação |
|---|---|---|
| `heartbeat/layout.tsx` | `HeartbeatLayout` monta `Frame` e `HeartbeatContent`; o estado vazio é uma linha de texto | Inserir a lista no fallback de definição ausente do componente compartilhado |
| Dados | `createResource(id, ...)` consulta status e histórico; sem `sessionID`, não busca | Exibir presets somente após resposta válida `{ heartbeat: null }` para uma sessão ativa |
| `set()` | pergunta intervalo e prompt via `DialogPrompt`; valida `>= 60s` e prompt de 1–8000 caracteres; faz `PUT` | Compartilhar a validação e a mutação com a ação de preset |
| `HeartbeatContent` | `active?: boolean` desativa toda a camada quando `false`; `onDialogChange?` informa o workshop | Manter essas props e adicionar aviso de estado vazio para o footer, se necessário |
| Workshop | monta `HeartbeatContent` apenas na aba Heartbeats e informa o modo de diálogo | O componente pode registrar `o`/`e` sem alterar o keymap de Schedules |
| Ajuda do workshop | o painel de ajuda aparece, mas `HeartbeatContent` continua montado atrás dele | Desativar bindings do heartbeat enquanto `mode() !== "browse"` |
| `schedules/bindings.ts` | `1`/`2` trocam abas; bindings de Schedules somem na aba Heartbeats e em `dialog` | Preservar essa regra |
| `Frame` | `keymap` é texto recebido por prop, não lê comandos de componentes filhos | Propagar o estado vazio carregado até os dois layouts para mostrar ajuda contextual |
| Heartbeat v1 | turno de usuário normal por sessão, sem confirmação silenciosa ou delivery externo | Descrições e prompts não podem prometer comportamento do OpenClaw/Hermes |

Arquivos de leitura antes da implementação:

- [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx)
- [`schedules/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx)
- [`schedules/bindings.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts)
- [`projects/frame.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/frame.tsx)
- [`projects/chrome.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/projects/chrome.tsx)
- [ADR 0019](../decisions/0019-heartbeat.md)

---

## 2. Contrato da TUI

### 2.1 Presets

`heartbeat/presets.ts` exporta uma lista `readonly` de duas entradas:
`id`, `title`, `shortcut`, `everyMs`, `prompt` e `description`.
Os IDs são `openclaw` e `hermes-agent`; os atalhos são `o` e `e`.
`presetHumanInterval` produz `30m` e `15m` para os valores atuais.
Mantenha o texto da seção 0.1 como fonte única para as constantes e o teste
das constantes; não duplique strings no JSX.

`heartbeat/presets-view.tsx` renderiza a lista com `KeyChip`, nome,
intervalo e uma descrição curta. Use `primary` para o título e
`textMuted` para a descrição. O componente recebe os dados e não registra
atalhos nem inicia diálogos. Se a lista ficar legível sem componente
separado, pode ficar no `HeartbeatContent`; o contrato das teclas e o
reuso entre superfícies permanecem os mesmos. O v1 é operado por teclado.

Exemplo do estado vazio:

```text
No heartbeat configured. Press s to set one, or choose a preset:
  o OpenClaw (every 30m)    Review explicit work and an optional checklist.
  e Hermes Agent (every 15m)    Check visible pending work in this session.
Recent runs
No runs recorded.
```

O texto deve poder quebrar em terminais estreitos, sem assumir largura
mínima de 60 colunas. Histórico continua visível mesmo sem definição.

### 2.2 Disponibilidade e keymap

Definir `presetAvailable` como:

```ts
Boolean(id() && !data.loading && !data.error && data()?.heartbeat === null)
```

A condição é falsa quando a rota não tem sessão, a requisição ainda não
terminou ou houve erro. `empty` não deve ser calculado com
`data()?.heartbeat == null`, pois isso também corresponde a `undefined`.
O mesmo sinal decide a lista visual, os comandos e a ajuda no footer.

`HeartbeatContent` guarda `dialogOpen` localmente; `onDialogChange`
continua informando o pai. Uma única função altera ambos, inclusive em
cancelamento e erro. Enquanto `dialogOpen` ou `pending` forem verdadeiros,
desabilitar as ações de heartbeat para impedir outro diálogo ou mutação
concorrente. Se `active === false`, a camada continua vazia. Os comandos
de preset são registrados somente com `presetAvailable` e `active !==
false`; o handler também reavalia essas condições imediatamente antes de
abrir o primeiro diálogo, pois o status pode mudar após registrar a tecla.

No workshop, passar `active={tab() === "heartbeats" && mode() === "browse"}`
ao `HeartbeatContent`. O componente continua renderizado no modo `help`,
mas não recebe teclas por trás do painel. `onDialogChange(true)` muda o
modo para `dialog` e também desativa os bindings do pai.

| Comando | Tecla | Condição |
|---|---|---|
| `positronic.heartbeat.preset.openclaw` | `o` | preset disponível, componente ativo, sem diálogo ou mutação |
| `positronic.heartbeat.preset.hermes` | `e` | idem |
| `positronic.heartbeat.set` | `s` | componente ativo, sem diálogo ou mutação |
| `positronic.heartbeat.pause` / `resume` / `clear` | `p` / `r` / `c` | preservar semântica atual, sem diálogo ou mutação |
| `positronic.heartbeat.refresh` | `f5` | preservar semântica atual, sem diálogo ou mutação |

No workshop, `scheduleBindings` continua responsável por `1`/`2`
apenas no modo `browse`. Enquanto `HeartbeatContent` estiver em diálogo,
`onDialogChange(true)` coloca o workshop em `dialog`; isso também desliga
as teclas de abas. Na rota dedicada, verificar que o diálogo captura suas
próprias teclas e que o atalho de fechar a rota não consome caracteres de
entrada.

### 2.3 Diálogos e mutação

Refatorar `set()` para chamar o mesmo fluxo usado pelos presets, com
defaults opcionais. Para `s`, preservar `15m` + prompt vazio quando não
existe heartbeat e os valores atuais durante edição. Para `o`/`e`, usar
intervalo e prompt da lista. O fluxo:

1. Confere `active`, `dialogOpen`, `pending` e, para presets,
   `presetAvailable`; marca o diálogo aberto.
2. Abre `Heartbeat interval (90s, 10m, 2h, 1d)` com o valor humano.
   Cancelamento encerra sem mutação.
3. Analisa o valor digitado com `interval()`; erro mostra o aviso atual
   de intervalo mínimo e encerra sem mutação.
4. Abre `Recurring instruction` com o prompt inicial. Cancelamento
   encerra sem mutação; valor vazio ou acima de 8000 caracteres mostra
   o aviso atual.
5. Fecha o estado de diálogo em todos os caminhos e envia exatamente
   `mutate("PUT", "", { everyMs, prompt })` quando ambos os campos forem
   válidos. `everyMs` vem do **valor confirmado pelo operador** após
   `interval()`, não do valor original do preset.
6. O `refetch` atualiza o estado e retira os presets após sucesso. Em
   falha de `PUT`, o aviso atual permanece e o estado do servidor decide
   se a lista ainda aparece.

O `PUT` substitui a definição da sessão e não oferece precondição de
versão. Se outro cliente criar um heartbeat enquanto os diálogos estiverem
abertos, o resultado pode substituir essa definição. Não prometer detecção
atômica de conflito neste plano; mostrar que o preset está sujeito à mesma
semântica de `set` e cobrir o fluxo normal.

### 2.4 Ajuda contextual

Adicionar `onEmptyChange?: (empty: boolean) => void` a
`HeartbeatContent`, informando `presetAvailable` por `createEffect`.
O valor inicial do pai é `false`. Quando não há sessão, está carregando
ou há erro, o footer não anuncia presets. Ao trocar de aba, o workshop
limpa o estado recebido ou o condiciona à aba ativa. Em unmount, evitar
deixar um estado antigo aparecer em uma nova montagem. No workshop, mostrar
a ajuda de presets no footer somente com `tab() === "heartbeats"` e
`mode() === "browse"`; no modo `help` ou `dialog`, a ação está desativada.

Texto de ajuda quando os presets estão disponíveis:

```text
s set · o OpenClaw · e Hermes · p pause · r resume · c clear · F5 refresh
```

Com heartbeat existente, manter o texto atual. No workshop, incluir
`1/2 tabs` na ajuda local existente, sem anunciar `o`/`e` na aba
Schedules. O footer deve representar as ações disponíveis no estado
mostrado, sem precisar duplicar a requisição HTTP no layout.

---

## 3. Arquivos

```text
source/opencode/packages/tui/src/feature-plugins/positronic/
├── heartbeat/
│   ├── layout.tsx              lista no estado vazio, diálogos, bindings e footer dedicado
│   ├── presets.ts              constantes tipadas e intervalo humano
│   └── presets-view.tsx        visual, se o JSX compartilhado justificar extração
└── schedules/
    └── layout.tsx              recebe estado vazio e atualiza o footer da aba

source/opencode/packages/tui/test/feature-plugins/positronic/
├── heartbeat-presets.test.tsx  constantes e fluxos de UI
├── heartbeat-route.test.ts     registro da rota/keybind dedicado
└── schedule-workshop.test.tsx  integração da aba e ausência de colisões
```

`schedules/bindings.ts` é somente referência para proteger a navegação
`1`/`2`; não precisa mudar. `@positronic/heartbeat`, HTTP, CLI, slash,
`@positronic/schedule`, cliente gerado e ADRs não recebem alterações.

---

## 4. Execução incremental

Implementação em `@opencode-ai/tui` concluída em 2026-10-03. Os testes
focados passaram (13 casos), assim como `bun typecheck` do pacote TUI e
`positronic-typecheck.sh` (13 pacotes). A verificação com uma sessão real
continua pendente; os fluxos de teclado e HTTP foram exercitados com o
renderer de teste e respostas simuladas. A formatação do intervalo também
foi ajustada para preservar valores existentes como `90s` e milissegundos
inteiros ao reabrir `s set`.

### HP0 — Dados do preset

- Criar `presets.ts` com os valores exatos da seção 0.1.
- Incluir descrições curtas que dizem o que cada modelo sugere, sem
  prometer comportamento silencioso ou integração automática.
- Cobrir IDs, ordem, atalhos, intervalos e textos principais.

**Saída:** dados tipados e estáveis para UI e testes.

### HP1 — Estado vazio compartilhado

- Renderizar os dois modelos no fallback de definição ausente do
  `HeartbeatContent`, com `KeyChip` `o`/`e`.
- Manter loading, erro, ausência de sessão, heartbeat existente e histórico.
- Propagar `presetAvailable` aos footers das duas superfícies.

**Saída:** as duas rotas apresentam a mesma lista somente quando a
consulta confirmou `heartbeat: null`.

### HP2 — Ações e diálogos

- Registrar comandos de preset somente no componente ativo e no estado
  vazio confirmado; manter `1`/`2` com o workshop.
- Compartilhar diálogos e validação com `set`; preservar os defaults da
  edição e o valor digitado pelo operador.
- Bloquear reentrância e restaurar os bindings após cancelamento,
  validação ou conclusão da mutação.
- Adicionar testes que simulem teclas e inspecionem valores iniciais dos
  dois `DialogPrompt` e o corpo do `PUT`.

**Saída:** criação assistida funciona nas duas superfícies sem alterar
o contrato de heartbeat.

### HP3 — Verificação prevista para a implementação

- `bun typecheck` em `source/opencode/packages/tui`.
- Rodar os testes focados abaixo a partir do pacote `tui`.
- Rodar `./positronic/scripts/positronic-typecheck.sh` na raiz do
  superprojeto.
- Smoke manual em uma sessão sem heartbeat: abrir `/heartbeat-monitor`,
  usar `o`, editar um campo e confirmar o `PUT`; repetir com `e`
  pela aba Heartbeats do `/schedule-workshop`.
- Conferir que `1`/`2` trocam abas; `e` na aba Schedules edita o
  prompt; `o` abre a visualização do prompt; `s` edita um heartbeat
  existente; `Ctrl+Shift+H` e `Ctrl+Shift+S` abrem suas rotas.
- Conferir cancelamento de cada diálogo, ausência de sessão, loading,
  erro HTTP e janela estreita.

```bash
cd source/opencode/packages/tui
bun test test/feature-plugins/positronic/heartbeat-presets.test.tsx \
         test/feature-plugins/positronic/heartbeat-route.test.ts \
         test/feature-plugins/positronic/schedule-workshop.test.tsx

cd ../../../..
./positronic/scripts/positronic-typecheck.sh
```

O `cd ../../../..` acima retorna do pacote `tui` à raiz do
superprojeto. Testes não são executados da raiz de `source/opencode`.

---

## 5. Matriz de verificação

| Caso | Evidência esperada |
|---|---|
| Dados | `openclaw/o/1_800_000` e `hermes-agent/e/900_000`; prompts da seção 0.1 |
| Estado vazio | Ambos os modelos aparecem após `{ heartbeat: null }` em sessão ativa, com intervalo e descrição |
| Estados indisponíveis | Sem sessão, loading, erro e heartbeat existente não mostram modelos nem registram comandos `o`/`e` |
| Diálogos | `o` inicia com `30m` e prompt OpenClaw; `e` inicia com `15m` e prompt Hermes |
| Edição | O valor editado no primeiro diálogo determina `everyMs`; o segundo determina `prompt` |
| Cancelamento/validação | Cada cancelamento e cada valor inválido encerram sem `PUT`; bindings são restaurados |
| Concorrência local | Teclas de heartbeat não abrem um segundo diálogo nem disparam mutação durante diálogo/`pending` |
| Workshop | `1`/`2` trocam abas; `o`/`e` só acionam presets na aba Heartbeats vazia e em `browse`; ajuda e ações homônimas de Schedules seguem funcionando |
| Ajuda | Footer anuncia presets apenas quando o estado vazio foi confirmado; volta ao texto normal após `PUT` |
| Rotas | `/heartbeat-monitor` e `/schedule-workshop` mantêm abertura e keybinds atuais |

---

## 6. Critérios de aceite

- [x] Ambas as superfícies exibem os mesmos modelos no estado vazio
      confirmado de uma sessão ativa, com teclas `o`/`e`, intervalo
      e descrição.
- [x] `o` e `e` preenchem os dois diálogos com os valores da seção 0.1;
      o operador pode alterá-los antes de salvar.
- [x] `s` conserva o fluxo manual e a edição de heartbeat existente.
- [x] Cancelar qualquer diálogo, inserir intervalo inválido ou deixar
      prompt vazio impede o `PUT` e devolve os atalhos ao estado normal.
- [x] Apenas um fluxo de diálogo/mutação de heartbeat pode estar ativo
      por vez no componente.
- [x] Loading, erro, falta de sessão e heartbeat existente não oferecem
      presets.
- [x] `1`/`2` continuam navegando no workshop; `o` e `e` mantêm
      as ações atuais na aba Schedules e não atuam sob o painel de ajuda.
- [x] Ajuda e tela concordam sobre a disponibilidade dos presets nas
      duas superfícies.
- [x] As respostas de heartbeat são tratadas como respostas normais,
      sem promessa de `HEARTBEAT_OK` silencioso.
- [x] Nenhum contrato HTTP, schema, CLI, slash, ADR ou cliente gerado muda.
- [x] Testes focados e typechecks previstos em HP3 passam durante a
      implementação.

---

## 7. Riscos e limites

| Risco ou limite | Tratamento |
|---|---|
| `PUT` pode substituir definição criada por outro cliente durante o diálogo | Sem versionamento no endpoint atual; explicitar a semântica de `set` e não prometer proteção atômica |
| Consumo periódico de tokens com resposta visível mesmo sem novidade | Operador vê e edita intervalo/prompt antes do `PUT`; nenhum preset é criado automaticamente |
| Checklist opcional ou ferramentas de subagentes/schedules ausentes | Prompts condicionais; a instrução não exige arquivo, fila nem ferramenta inexistente |
| Atalho `e` compartilhado com Schedules | `HeartbeatContent` só registra a tecla quando montado, ativo e vazio; testar as duas abas |
| Estado remoto muda entre fetch e tecla | Reavaliar disponibilidade no handler; o endpoint continua com a semântica atual de substituição |
| Tela estreita | Deixar descrições quebrarem linha e testar uma largura menor que 60 colunas |

---

## 8. Referências

- [Plano de heartbeat de sessão](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md)
- [Plano do Schedule Workshop](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md)
- [ADR 0019 — Heartbeat de sessão](../decisions/0019-heartbeat.md)
- [OpenClaw — Heartbeat](https://docs.openclaw.ai/gateway/heartbeat)
- [Hermes Agent — Session Heartbeats](https://hermes-agent.nousresearch.com/docs/user-guide/features/heartbeat)
