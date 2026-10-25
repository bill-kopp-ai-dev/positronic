# Issue 0025 — `FileLock` trata PID reciclado como dono vivo e bloqueia a autoridade da HOME após reboot

> **Arquivada em 2026-10-25:** correção e instalação concluídas em 23/10;
> diagnóstico e propostas abaixo preservam a cronologia. A release corrigida
> é pré-requisito a conferir no [plano consolidado](../../plans/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md).
> O diagnóstico de lock órfão em `doctor` permanece em F5.F5 e não é requisito
> para reabrir ou concluir esta issue.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida** — correção compartilhada e installer sob ADR 0051; release nativa instalada e validada em 2026-10-23 |
| Severidade | Alta — a autoridade da HOME fica indisponível após qualquer reboot que mate o `opencode serve` sem liberar o lock; o serviço entra em loop de falha e o operador fica sem agente |
| Componentes | [packages/core/src/file-lock.ts](../../../../packages/core/src/file-lock.ts) (`withLock`, validação de dono por PID); [packages/platform/src/file-lock.ts](../../../../packages/platform/src/file-lock.ts) (reexporta o mesmo protocolo); [packages/opencode/src/cli/cmd/serve.ts](../../../../packages/opencode/src/cli/cmd/serve.ts#L19-L22) (consome `runtime/serve.lock`); [positronic/scripts/positronic-native-install.py](../../../scripts/positronic-native-install.py#L64-L72) (mesma checagem por PID) |
| Origem | [packages/positronic-mcp-docker/src/execution.ts](../../../../packages/positronic-mcp-docker/src/execution.ts#L251-L266) já resolve o problema idêntico de identidade de processo com `machine` + `boot` + `pid` + `start`; o `FileLock` nunca recebeu o mesmo tratamento |
| Comportamento reproduzido em | Host Omarchy do operador, 2026-10-23; reboot às 16:18:38; `positronic` falhando com `TypeError: Unable to connect. Is the computer able to access the url?`; `positronic-broker-native.service` com `NRestarts=13` e `Result=exit-code` |
| Aberto em | 2026-10-23 |
| Relação | [0015](../0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) (ponte nativa e boot da autoridade), [ADR 0043](../../decisions/0043-core-boundary.md) (família que governa o arquivo), [ADR 0046](../../decisions/0046-mcp-execution-ownership.md) (ownership MCP já usa identidade por boot) |

## TL;DR

O `FileLock` decide se um lock é recuperável apenas perguntando ao kernel se o
PID registrado ainda existe (`process.kill(pid, 0)`). Essa pergunta não
identifica o processo: ela responde apenas se **algum** processo ocupa aquele
número. Depois de um reboot, o PID do antigo `opencode serve` é reciclado pelo
sistema, o dono aparece vivo, e o lock nunca é liberado.

O efeito prático é que a autoridade da HOME (`opencode serve`) fica
permanentemente bloqueada, sem nenhum caminho de recuperação automática, e o
operador fica sem agente até remover o lock na mão.

## Resolução em 2026-10-23

Implementação, testes e implantação documentados no [relatório da issue](../../reports/POSITRONIC_ISSUE_0025_2026-10-23.md). Contrato compartilhado registrado na [ADR 0051](../../decisions/0051-file-lock-process-identity.md). Recuperação por identidade cobre boot anterior e PID reciclado no mesmo boot; registros desconhecidos continuam bloqueados. Nenhum reboot real foi executado nesta correção.

## Diagnóstico

### Cadeia causal do incidente de 2026-10-23

1. O `opencode serve` antigo (PID `1052`) rodava desde 07:41 e segurava
   `~/.positronic/runtime/serve.lock`.
2. O reboot de 2026-10-23 16:18:38 matou esse processo **sem** chance de
   executar o `release` do lock.
3. Dezoito segundos após o boot, o kernel entregou o PID `1052` ao
   `/usr/bin/wireplumber`.
4. A validação de dono em [file-lock.ts:51-L61](../../../../packages/core/src/file-lock.ts#L51-L61) viu `process.kill(1052, 0)` sem erro e concluiu que o dono estava vivo.
5. O `withLock` esgotou as 100 tentativas e lançou
   `Error({ reason: "busy", message: "storage has a live or unverifiable lock owner" })`.
6. [serve.ts:51-L57](../../../../packages/opencode/src/cli/cmd/serve.ts#L51-L57) traduziu isso para `Another server owns this HOME, or its ownership cannot be verified`.
7. O `positronic-broker-native.service` reiniciou 13 vezes, sempre falhando
   pelo mesmo motivo.
8. A TUI `positronic` (attach) tentou conectar ao endpoint inexistente e
   reportou `TypeError: Unable to connect. Is the computer able to access the url?`.

O erro reportado pelo operador era o sintoma final. As falhas reais
aconteceram nas etapas 5 a 7.

### Prova de que o lock é de um boot anterior

O `owner.json` do lock órfão é anterior ao boot atual, e o PID registrado
pertence a outro processo:

```json
{"token":"f0927f13-e662-46d2-afd6-6a61d00cf820","pid":1052,"host":"omarchy-main","startedAt":"2026-10-23T10:41:11.250Z"}
```

| Verificação | Valor |
| --- | --- |
| `startedAt` do lock | `2026-10-23T10:41:11.250Z` (07:41 local) — **anterior** ao boot |
| Início do boot atual | `2026-10-23 16:18:38` (`uptime -s`) |
| `boot_id` atual | `09e3c814-c06b-486b-88ab-6bf1fe7e70d0` |
| Processo no PID `1052` | `/usr/bin/wireplumber`, iniciado `Fri Oct 23 16:18:56 2026` |

O lock foi criado às 07:41 e o processo que o segurava foi morto pelo reboot
das 16:18. O PID `1052` pertence hoje ao PipeWire. Nenhum processo
`opencode` já rodou neste boot.

### A validação atual não distingue processos

[file-lock.ts:51-L61](../../../../packages/core/src/file-lock.ts#L51-L61):

```ts
if (owner && owner.host === hostname() && Number.isInteger(owner.pid) && owner.pid > 0) {
  const dead = Effect.runSync(
    Effect.try({
      try: () => {
        process.kill(owner.pid, 0)
        return false
      },
      catch: (cause) => !!cause && typeof cause === "object" && "code" in cause && cause.code === "ESRCH",
    }).pipe(Effect.catch((dead) => Effect.succeed(dead))),
  )
  if (dead) { /* recupera o lock */ }
}
```

`ESRCH` significa "nenhum processo com esse PID". O código trata a ausência
de processo como prova de morte e, por implicação, a presença de processo
como prova de que **o dono original** está vivo. Essa implicação é inválida:
o kernel reutiliza PIDs livremente, e o intervalo entre o boot e o próximo
lançamento de serviço é exatamente a janela em que o número é reciclado.

O comentário no topo do arquivo registra a intenção original:

> The owner record is evidence, not a timeout: only a dead PID on this host
> permits recovery. Unknown owners (including legacy locks) remain blocked.

A regra "dono desconhecido permanece bloqueado" é correta e deve ser
preservada. O defeito é que a checagem torna um PID reciclado indistinguível
de um dono vivo.

### O padrão correto já existe no próprio repositório

O ownership de execuções MCP, introduzido pela [ADR 0046](../../decisions/0046-mcp-execution-ownership.md),
resolve exatamente esta classe de problema em
[execution.ts:251-L266](../../../../packages/positronic-mcp-docker/src/execution.ts#L251-L266):

```ts
async function processStart(pid: number) {
  return readFile(`/proc/${pid}/stat`, "utf8")
    .then((text) => text.slice(text.lastIndexOf(")") + 2).split(" ")[19] ?? "unknown")
    .catch((cause: NodeJS.ErrnoException) =>
      cause.code === "ENOENT" || cause.code === "ESRCH" ? undefined : "unknown",
    )
}

async function identity() {
  return {
    machine: (await readFile("/etc/machine-id", "utf8").catch(() => "")).trim(),
    boot: (await readFile("/proc/sys/kernel/random/boot_id", "utf8").catch(() => "")).trim(),
    pid: process.pid,
    start: (await processStart(process.pid)) ?? "",
  }
}
```

`boot` distingue boots diferentes e o recycle de PID; `start` distingue
processos diferentes dentro do mesmo boot. O `FileLock` nunca recebeu o mesmo
tratamento, e é o único consumidor que ainda decide exclusividade por PID
puro.

### A fragilidade não é exclusiva do `serve.lock`

`withLock` é a primitiva de exclusividade de todo o storage do produto. Cada
lock abaixo usa o mesmo protocolo `owner.json` e o mesmo recovery por PID:

| Lock | Consumidor |
| --- | --- |
| `runtime/serve.lock` | [packages/opencode/src/cli/cmd/serve.ts:19](../../../../packages/opencode/src/cli/cmd/serve.ts#L19) |
| `journal-state/.write-lock` | [packages/positronic-journal/src/disk.ts:157](../../../../packages/positronic-journal/src/disk.ts#L157) |
| `.write-lock` (outbox) | [packages/positronic-journal/src/outbox.ts:122](../../../../packages/positronic-journal/src/outbox.ts#L122) |
| bundle store | [packages/positronic-journal/src/bundle-store.ts:241](../../../../packages/positronic-journal/src/bundle-store.ts#L241) |
| `agents.lock` (Global Agent) | [packages/positronic-global-agent/src/harness.ts:192](../../../../packages/positronic-global-agent/src/harness.ts#L192) |
| tokens do Global Agent | [packages/positronic-global-agent/src/tokens.ts:156](../../../../packages/positronic-global-agent/src/tokens.ts#L156) |
| `.lock` (Memory Graphify) | [packages/positronic-memory-graphify/src/lock.ts:5](../../../../packages/positronic-memory-graphify/src/lock.ts#L5) |
| perfis e ativações MCP | [packages/positronic-mcp-docker/src/store.ts:10](../../../../packages/positronic-mcp-docker/src/store.ts#L10) |
| store do Skill Workshop | [packages/positronic-skill-workshop/src/store.ts:441](../../../../packages/positronic-skill-workshop/src/store.ts#L441) |

O mesmo `owner.json` é lido pelo installer nativo
[positronic-native-install.py:64-L72](../../../scripts/positronic-native-install.py#L64-L72),
que aborta com `Stop the existing HOME authority before install` quando o PID
registrado responde — mesmo que por recycle.

## Impacto

1. **A autoridade da HOME não se recupera sozinha.** Depois de qualquer
   reboot que mate o `opencode serve`, o serviço não volta sozinho, e a
   causa não é óbvia: o log reporta "outro servidor possui esta HOME", o
   que sugere um processo legítimo, não um lock órfão.
2. **A falha se manifesta como erro de conectividade.** O operador vê
   `Unable to connect` na TUI e conclui que a rede ou o endpoint estão
   quebrados, o que desvia o diagnóstico para a área errada.
3. **A recuperação exige conhecimento específico.** Sem saber que o lock
   precisa ser movido para fora, o operador pode concluir que o serviço
   está corrompido e recorrer a reinstalações.
4. **A classe de falha se repete a cada reboot.** Enquanto a validação for por
   PID puro, o incidente reaparece sempre que o PID for reciclado.
5. **O `serve.lock` é apenas o caso visível.** Os locks de Journal, Memory,
   Goals e Schedules falham do mesmo modo, em silêncio: eles não têm TUI
   própria que reporte a conexão recusada.

## Remediação aplicada em 2026-10-23

A recuperação foi feita manualmente e **não** corrige a causa:

```sh
systemctl --user stop positronic-broker-native.service
# lock movido, não apagado, para preservar a evidência
mv ~/.positronic/runtime/serve.lock ~/.positronic/runtime/serve.lock.stale-20261023T192758Z
systemctl --user reset-failed positronic-broker-native.service
systemctl --user start positronic-broker-native.service
```

| Verificação | Resultado |
| --- | --- |
| `systemctl --user show` | `ActiveState=active`, `NRestarts=0` |
| `ss -ltnp` | `127.0.0.1:4096` em escuta (PID `30387`) |
| `GET /global/health` autenticado | `200`, `healthy: true` |
| `positronic` em PTY | renderiza, sem `TypeError` |
| Containers MCP | 6 `positronic-mcp-*` ativos; 6 `percival-mcp-*` do nanobot preservados |
| `owner.json` do lock vigente | `pid: 30387`, `startedAt: 2026-10-23T19:28:04.276Z` |

O lock órfão permanece em `~/.positronic/runtime/serve.lock.stale-20261023T192758Z`
para inspeção. Ele **não** será removido por rotina: a remoção é segura apenas
depois de confirmado que nenhum processo legítimo depende dele.

## Solução proposta

### Correção estrutural

Estender o registro de dono com a mesma identidade usada pelo ownership MCP,
e recuperar o lock quando o dono não puder mais ser o processo original:

1. Gravar no `owner.json`, além de `token`, `pid`, `host` e `startedAt`:
   - `boot`: conteúdo de `/proc/sys/kernel/random/boot_id`;
   - `start`: ticks de início de `/proc/<pid>/stat` (campo 22), conforme o
     parse já adotado em [execution.ts:251-L257](../../../../packages/positronic-mcp-docker/src/execution.ts#L251-L257).
2. Ao avaliar um lock existente, tratar como recuperável quando:
   - `boot` registrado difere do `boot_id` atual — o processo é de um boot
     anterior e o PID não significa nada; **ou**
   - `boot` coincide e `start` difere do `start` observado para o PID — o
     PID foi reciclado dentro do mesmo boot.
3. Preservar a regra existente: registro sem `boot`/`start` (lock legado)
   com PID vivo, `host` divergente ou JSON inválido **permanece bloqueado**.
   ESRCH para PID local segue autorizando recuperação de registros legados.
4. Manter `process.kill(pid, 0)` como confirmação de que o PID não existe
   quando `boot` e `start` não puderem ser comparados — ou seja, não
   substituir a checagem atual, e sim **acrescentar** a evidência de
   identidade antes de concluir que o dono está vivo.

A semântica de exclusividade não muda: o que muda é a qualidade da evidência
usada para decidir que o dono morreu.

### Decisões de escopo originais (resolvidas pela ADR 0051)

A solicitação de solucionar a issue foi executada com escopo compartilhado: todos os consumidores de FileLock e o installer Python, conforme a [ADR 0051](../../decisions/0051-file-lock-process-identity.md). As alternativas registradas originalmente eram:

1. **Amplitude.** Corrigir apenas `serve.lock` (desbloqueio da autoridade) ou
   todo o `FileLock` (Journal, Memory, Goals, Schedules, MCP, Skill
   Workshop)? Corrigir apenas o `serve.lock` deixa a classe de falha aberta
   nos locks silenciosos.
2. **Installer.** O [positronic-native-install.py:64-L72](../../../scripts/positronic-native-install.py#L64-L72) repete a checagem por PID puro. Ele deve adotar a mesma identidade, ou passar a delegar a validação ao `FileLock` do runtime?

### Ferramenta de diagnóstico

Enquanto a correção estrutural não existe, um comando de inspeção do lock
explicitaria a causa no incidente. O plano [F5.F5 — Operações](../../plans/POSITRONIC_F5_0_EXECUTION_PLAN.md) já prevê `doctor` read-only; o diagnóstico de lock órfão pertence a essa superfície e **não** deve ser antecipado aqui.

### Fora de escopo

- Não alterar a semântica de "dono desconhecido permanece bloqueado".
- Não migrar registros de `owner.json` existentes; eles seguem legíveis e
  bloqueantes.
- Não criar um segundo daemon ou um `positronicd` ([ADR 0003](../../decisions/0003-server-mode.md)).
- Não antecipar a superfície `doctor` da F5.0.
- Não mexer no mecanismo de release nativa; a release instalada é um binário
  congelado e **não** conterá esta correção sem um novo build e reinstalação.

## Critérios de aceitação

- [x] ADR nova na família `core-boundary` (próximo número livre: `0051`)
      registrando o contrato estendido do registro de dono e a regra de
      recuperação ampliada.
- [x] `owner.json` passa a gravar `boot` e `start` junto de `token`, `pid`,
      `host` e `startedAt`.
- [x] Lock cujo `boot` diverge do `boot_id` atual é recuperado.
- [x] Lock de mesmo boot cujo `start` diverge do `start` do PID é recuperado.
- [x] Lock com `boot` e `start` coincidentes e PID vivo **permanece
      bloqueado**.
- [x] Lock legado sem `boot`/`start` e PID vivo **permanece bloqueado**; ESRCH continua recuperável.
- [x] Lock com `host` divergente **permanece bloqueado**.
- [x] Teste de regressão: `owner.json` sintético com `boot` de um boot
      anterior e PID hoje vivo é recuperado.
- [x] `bun test` em `packages/platform` e `packages/positronic-memory-graphify`
      continua verde.
- [x] `bun test` em `packages/positronic-global-agent` continua verde
      (o caso de dono morto em [harness.test.ts:260-L274](../../../../packages/positronic-global-agent/test/harness.test.ts#L260-L274) precisa ser preservado).
- [x] `bun typecheck` em `packages/core`, `packages/platform` e
      `packages/opencode` sai zero.
- [x] `python3 positronic/scripts/positronic-fork.py catalog` regenera o
      catálogo com o novo hash de `packages/core/src/file-lock.ts`.
- [x] `python3 positronic/scripts/positronic-fork.py verify` sai zero.
- [x] `positronic/docs/decisions/README.md` recebe a linha da ADR nova.
- [x] Build nativo novo e reinstalação pelo installer, com o procedimento de
      [AGENTS.md](../../../../AGENTS.md) (release nativa), preservando HOME,
      projetos, config do OpenCode e opt-in de Journal.

## Comandos de validação

```bash
# Estado da autoridade
systemctl --user show positronic-broker-native.service \
  -p ActiveState -p SubState -p NRestarts -p Result
ss -ltnp | grep 4096

# Health autenticado
python3 - <<'PY'
import base64, json, urllib.request
cfg = json.load(open("/home/bill/.config/positronic/native.json"))
pw = open(cfg["passwordFile"]).read().strip()
req = urllib.request.Request(
    f"http://127.0.0.1:{cfg['port']}/global/health",
    headers={"Authorization": "Basic " + base64.b64encode(f"opencode:{pw}".encode()).decode()},
)
with urllib.request.urlopen(req, timeout=5) as r:
    print(r.status, json.loads(r.read()).get("healthy"))
PY

# Identidade de boot e do PID (a evidência que a correção precisa registrar)
cat /proc/sys/kernel/random/boot_id
uptime -s
awk '{print "start ticks =", $22}' /proc/<pid>/stat

# Registro de dono vigente
cat ~/.positronic/runtime/serve.lock/owner.json

# Locks órfãos presentes na HOME
find ~/.positronic -name "owner.json" -path "*lock*" 2>/dev/null

# Reciclagem de PID em ação
ps -p <pid> -o pid,lstart,cmd=
```

## Riscos

**Baixo a médio.** A mudança é restrita ao protocolo do registro de dono e à
decisão de recuperação; não altera exclusividade, nem ordem, nem atomicidade.

| Risco | Mitigação |
| --- | --- |
| Falso positivo de recuperação — recuperar um lock cujo dono real está vivo | Exigir `boot` **ou** `start` divergente; nunca recuperar quando ambos coincidem com o processo observado |
| Lock legado lido com campo ausente | Preservar a regra de bloqueio para registros sem `boot`/`start`; testar explicitamente |
| Leitura de `/proc` indisponível em outro host | Tratar leitura falha como "não verificável" e manter o bloqueio, como já ocorre com `host` divergente |
| Rastreabilidade do fork | `packages/core/src/file-lock.ts` é arquivo **owned** da família `core-boundary`; exige ADR e regeneração de catálogo ([patches.json](../../../upstream/patches.json), entrada `0043-core-boundary-owned.patch`) |

## Referências

- [packages/core/src/file-lock.ts](../../../../packages/core/src/file-lock.ts) —
  `withLock`, registro de dono e recovery.
- [packages/platform/src/file-lock.ts](../../../../packages/platform/src/file-lock.ts) —
  reexporta o mesmo protocolo, caminho e domínio de exclusão.
- [packages/opencode/src/cli/cmd/serve.ts](../../../../packages/opencode/src/cli/cmd/serve.ts) —
  consome `runtime/serve.lock`.
- [packages/positronic-mcp-docker/src/execution.ts](../../../../packages/positronic-mcp-docker/src/execution.ts) —
  identidade `machine` + `boot` + `pid` + `start` já adotada no ownership MCP.
- [positronic/scripts/positronic-native-install.py](../../../scripts/positronic-native-install.py) —
  checagem de dono por PID puro antes da instalação.
- [ADR 0043 — Fachada, adapters e locks](../../decisions/0043-core-boundary.md) —
  governa o arquivo e a família do patch.
- [ADR 0046 — Ownership MCP e ponte nativa temporária de boot](../../decisions/0046-mcp-execution-ownership.md) —
  precedente de identidade de processo com `boot_id`.
- [ADR 0003 — Server mode](../../decisions/0003-server-mode.md) —
  `opencode serve` permanece a autoridade.
- [Issue 0015 — Broker não inicializa junto com a máquina](../0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) —
  mesma ponte nativa; o reboot real desta issue continua como gate próprio.
- [Plano F5.0 — execução](../../plans/POSITRONIC_F5_0_EXECUTION_PLAN.md) —
  F5.F5 comporta a superfície `doctor` read-only.

## Histórico

| Data | Evento |
| --- | --- |
| 2026-10-23 | Operador reportou `TypeError: Unable to connect` ao abrir o agente `<positronic>`. |
| 2026-10-23 | Diagnóstico: `positronic-broker-native.service` em loop de falha (`NRestarts=13`) por lock `serve.lock` órfão cujo PID `1052` foi reciclado por `/usr/bin/wireplumber`. |
| 2026-10-23 | Remediação manual: serviço parado, lock movido para `serve.lock.stale-20261023T192758Z`, serviço reiniciado e verificado (health `200`, porta `4096`, TUI renderizando, MCPs preservados). |
| 2026-10-23 | Operador pediu registro da correção durável; esta issue foi aberta com a causa raiz, a remediação e o escopo proposto. |

| 2026-10-23 | Correção de FileLock e installer, ADR 0051, regressões e catálogo validados; release nativa reconstruída com Bun 1.4.2 e instalada com preservação de configuração. |
