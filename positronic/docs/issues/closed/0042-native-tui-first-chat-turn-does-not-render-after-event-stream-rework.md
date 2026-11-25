# Issue 0042 — TUI nativa não renderiza o primeiro turno de chat após a reescrita do stream de eventos global

| Campo | Valor |
| --- | --- |
| Status | **Resolvida — correção confirmada em fixture e na release instalada** |
| Prioridade | Máxima — a release candidata com a regressão não qualifica o chat e foi revertida |
| Severidade | Alta — o chat da TUI nativa não renderiza o turno; a sessão só aparece ao reabrir |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-21 |
| Componentes | Store e hidratação de sessões da TUI, handler global SSE do servidor OpenCode, fixture de chat da TUI |
| Execução | [Plano 9 — correção e confirmação](../../plans/closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md) |
| Relações | [Issue 0041 — chat da TUI nativa sem resposta](./0041-native-tui-chat-provider-requests-fail.md); [Issue 0037 — memória e indisponibilidade do servidor](./0037-server-oom-leaves-launcher-connection-refused.md); [Plano 7 — chat da TUI nativa](../../plans/closed/07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md); [ADR 0057 — runtime nativo](../decisions/0057-native-agent-runtime.md) |

## Relato

Depois de instalada a release nativa `0.1.0-native.cb95b292f2cb.cfd80a298154`
(commit `cb95b292f2`), a TUI aberta pelo comando `positronic` fica com a tela
preta ao iniciar um chat: o prompt é aceito e a sessão é criada, mas o turno do
assistente não é renderizado. Bill registrou o sintoma nas capturas de
`/home/bill/Pictures/Screenshots` (21:11:00, 21:11:09, 21:11:18).

A captura de 2026-11-21 22:46:11 mostra a TUI funcional (`ping` → `pong ✅`,
quatro MCPs conectados, modelo `kimi-for-coding`) — essa execução corresponde
à release **anterior**, restaurada por rollback, e não a uma correção nova.

## Ambiente observado

- Release que funciona (em uso no deployment após rollback):
  `0.1.0-native.35115026bcf3.d07e68e02eff`, package
  `dd4b87587e544a1f3f2d77cf6699d3314f35493a0df705259ca12d9f87313fa0`, commit
  `35115026bc`.
- Release candidata com a regressão:
  `0.1.0-native.cb95b292f2cb.cfd80a298154`, package
  `3e6b6f2cb40910ff8b825939c0644b16af94a25fcf81edf79cb0c8007f209c4b`, commit
  `cb95b292f2`, `dirty: false`, sha256 `a10c4f20…`, construída com Bun 1.4.2
  pinado em `~/.local/state/positronic/builds/native-20261121T234001Z`.
- Deployment: `positronic-broker-native.service` ativo, `127.0.0.1:4096`
  (HTTPS com pin), HOME `/home/bill/.positronic`, projetos `/home/bill`,
  Engine Docker `3ff6ad9a…` inalterado, readiness MCP `degraded`
  (pré-existente: `khan-calendar` e `notes` `not-started`, quatro `ready`).
- Instalação da candidata: backup `~/.local/state/positronic/backups/native-6hkjh64c`;
  rollback: backup `~/.local/state/positronic/backups/native-rwf1laq2`.
- A release antiga e a candidata coexistem em disco; a candidata não está em uso.

## Linha do tempo do incidente

1. A release candidata foi construída de fontes limpas e instalada pelo
   instalador suportado, preservando HOME, banco, porta, perfil Docker,
   ponte, chave de política e o opt-in de Journal (`--journal-okf`).
2. A verificação pós-instalação passou: health `healthy` com a nova versão,
   MCP readiness idêntico à baseline, Engine inalterado, TUI aberta em PTY
   renderizou a nova versão e o indicador de quatro MCPs.
3. O chat falhou: a TUI aceitou o prompt e a tela ficou preta.
4. O diagnóstico isolou a regressão no commit `377db37e5e`
   ("fix(opencode): bound legacy event streams and recover V1 state"), que
   reescreveu o handler global de eventos do servidor.
5. A candidata foi revertida e a release anterior reinstalada; o deployment
   está saudável e o chat funciona.

## Reprodução

O critério de regressão é o fixture oficial
`positronic/tests/native-tui-chat-fixture.py`, executado contra uma release
construída fora do checkout, com `TMPDIR` em
`~/.local/state/positronic/tui-smoke`:

```sh
TMPDIR=$HOME/.local/state/positronic/tui-smoke \
  python3 positronic/tests/native-tui-chat-fixture.py --release <release-dir>
```

- Release candidata: **falha** em `alpha-turn` — o marcador parcial
  `alpha-chunk-…`, o marcador final `alpha-final-…` e o texto entre os
  marcadores não renderizam no PTY.
- Release anterior: **passa** (exit 0).

Execuções com evidência completa: falha
`positronic-native-tui-chat-jk36us4u` (release candidata) e
`positronic-native-tui-chat-st7fw0dn` (release anterior), ambas em
`~/.local/state/positronic/tui-smoke/`, com `sse.raw`, `pty.log`,
`api_calls.json`, `tui.ansi` e `result.json`.

Todos os demais critérios do fixture passaram na candidata: admissão e promoção
durável do input, `step.started`/`step.ended` duráveis, texto completo durável,
turnos seguintes (Beta), falha de transporte e HTTP 401. **A regressão afeta
apenas a renderização na TUI**, não a execução no servidor.

## Evidência

### Bisect

Worktrees e builds em `~/.local/state/positronic/bisect/`:

| Variante | Resultado do fixture |
| --- | --- |
| `377db37e5e` revertido (`build-revert-legacy`) | **passa** (exit 0) |
| `dda1a91432` (core) revertido (`build-revert-core`) | falha |
| candidata sem a tag `directory: "global"` (`build-no-dir`) | **falha** |

Conclusões: o culpado é `377db37e5e`; a tag `directory: "global"` **não** é a
causa; o commit de core não é o culpado.

`git diff --stat 35115026bc cb95b292f2 -- packages/tui packages/sdk packages/ui`
é vazio. A mudança no servidor expôs uma corrida já presente no código da TUI.

O upstream `anomalyco/opencode`, no pin base
`3dd1b3053979971d8eb03ef37b29de07b892d95c`, contém a implementação original
(`Stream.callback` com `Effect.acquireRelease`), idêntica ao código
pré-regressão; upstream removeu `packages/opencode` em 2026-07-21
(`44b6938b2ad2895bdd89d5d5cf753fb01ca8e3dd`). **Não há correção upstream para
portar**: a reescrita é local e a correção precisa ser escrita neste repositório.

### Captura de fio (SSE)

Comparação frame a frame entre as duas execuções:

- As sequências de tipos do turno `alpha` são **idênticas**
  (`session.created` → `prompt.admitted` → `prompted` → `title.updated` →
  `step.started` → `text.started` → `text.delta` → `text.ended` →
  `step.ended`).
- Os **payloads são estruturalmente idênticos**: só diferem IDs de evento,
  IDs de sessão/mensagem, timestamps e o diretório da fixture.
- Única diferença de wire no conjunto: na release nova, `server.connected` e
  `server.heartbeat` carregam `directory: "global"`; na antiga não carregavam
  `directory`. A variante sem a tag continua falhando.

Timeline do turno `alpha` (segundos do relógio do proxy):

| Evento | Release nova (falha) | Release anterior (passa) |
| --- | --- | --- |
| `text.delta` (1º) | 22043.273 | 22744.082 |
| `text.delta` (2º) / `text.ended` / `step.ended` | 22073.153 | 22744.187–22744.188 |
| intervalo do turno | **~29,9 s** | **~0,1 s** |

Durante a lacuna de ~30 s da release nova só circularam `server.heartbeat`
(22051.869, 22061.870, 22071.871).

### Timeline de render no PTY

- Release anterior: o texto do turno `alpha` é pintado em **22744.177**
  (marcador final em 22744.200), ~95–120 ms após os eventos.
- Release nova: o texto do turno `alpha` **não é pintado** entre 22043.3 e
  22098.9. A primeira ocorrência no PTY é o chunk de **22098.923** — o
  instante em que a sessão foi reaberta com `--session` (segunda instância da
  TUI, segundo `/global/event` às 22098.952). Nesse momento o texto aparece
  completo, em layout estático com posicionamento por palavra
  (`begin`, ` `, `alpha-chunk-…`), e não como escrita contínua em streaming.
- Na mesma execução com falha, os turnos seguintes (Beta, na segunda
  instância da TUI) renderizam em streaming (22105.002).

**Leitura**: na release nova, a primeira instância da TUI recebeu o turno mas
não o pintou; a segunda instância, aberta sobre a mesma sessão, mostra o turno
completo a partir do estado durável.

### O intervalo de 30 s não é stall do servidor

O mock provider do fixture (`classe Llm` em
`positronic/tests/native-tui-chat-fixture.py`) escreve a metade inicial do
texto — que contém o marcador parcial — e **bloqueia** em
`scenario["gate"].wait(timeout=PARTIAL_TIMEOUT)` até o fixture confirmar o
marcador parcial no PTY. A lacuna de ~30 s observada é esse timeout do gate:
o fixture não achou o marcador no PTY e o provider liberou o restante por
timeout. A lacuna é **consequência**, não causa.

### Comparação das chamadas HTTP

Perfis normalizados idênticos entre as duas execuções (72 chamadas na nova,
69 na antiga), com uma única diferença: `GET
/experimental/positronic/sessions/{id}/project` responde **403** — 6× na nova,
3× na antiga. Esse 403 ocorre **também na release anterior que passa** no
fixture, portanto é pré-existente e não explica a regressão. Nenhuma requisição
ficou sem resposta em nenhuma das execuções.

### Replay pelo cliente real

Os frames da release nova foram reproduzidos pelo cliente real do SDK v2
(`bun run replay_client.ts`): **156 eventos lidos, sem erro**. O parser do
cliente aceita os frames novos.

### O que foi descartado

| Hipótese | Resultado |
| --- | --- |
| `403` em `/experimental/positronic/sessions/{id}/project` | **Descartada** — presente também na release que passa |
| Tag `directory: "global"` nos eventos de controle | **Descartada** — variante sem a tag continua falhando |
| `dda1a91432` (core / `EventV2.allBounded`) | **Descartada** — reverter apenas `377db37e5e` já corrige |
| Parser do cliente rejeitando frames novos | **Descartada** — replay leu 156 eventos sem erro |
| Falha do provider / modelo | **Descartada** — turno concluído, texto durável e idêntico |
| Ordem ou conteúdo dos eventos no fio | **Descartada** — sequências e payloads estruturalmente idênticos |

## Diagnóstico atual

A TUI hidrata a sessão recém-criada e, logo depois, reaplica a lista de sessões
em cache, obtida antes da criação. Essa lista remove a sessão do store.
O conteúdo da rota depende de `session()`, então o chat fica oculto mesmo
enquanto o cliente continua recebendo e aplicando os eventos de texto.
O [Plano 3 registra a sequência, o controle com a release anterior e a
contraprova](../../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#diagnóstico-da-issue-0042).

O servidor da candidata manteve o stream aberto durante o turno observado.
A recuperação após desconexão e os testes de overflow ficam para trabalho posterior.
O loop da TUI tenta reconectar se o iterador termina, e a saída por exceção
é silenciada pelo `.catch(() => {})` externo. A reconexão por si só não
reidrata a sessão ativa.

## Reprodução segura e critérios de resolução

- [x] Instrumentar a TUI e confirmar o recebimento e a aplicação dos eventos
      na primeira instância.
- [x] Verificar a continuidade da conexão SSE entre o evento de título e os
      eventos de texto.
- [x] Explicar o primeiro turno oculto e a renderização ao reabrir a sessão.
- [x] Registrar o incidente, o rollback e o diagnóstico no Plano 3.
- [x] Corrigir a sincronização e confirmar o primeiro turno em streaming
      conforme o [Plano 9](../../plans/closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md).

## Estado do deployment e limites desta issue

O deployment usou a release anterior `0.1.0-native.35115026bcf3.d07e68e02eff`
após o rollback. A release corrigida `0.1.0-native.8302bcd1704c.34eae2253b1c`
está ativa e renderizou o primeiro turno em uma TUI nova.
[Registro da implantação](../../plans/closed/09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md#implantação-local)

A comparação de chamadas HTTP da release anterior usa a execução
`positronic-native-tui-chat-st7fw0dn`. A evidência deste incidente cobre
a renderização do primeiro turno. Overflow e comportamento com múltiplos
assinantes simultâneos permanecem sem qualificação nesta issue.
