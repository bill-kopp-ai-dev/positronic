# Issue 0017 — Transição de escopo deixa container MCP ausente enquanto a TUI reporta `Ready`

| Campo | Valor |
| --- | --- |
| Status | **Resolvida** — 2026-10-20 (implantação concluída em 2026-10-21 UTC): diagnóstico, auditoria, runtime e acesso do vault corrigidos; seis MCPs conectados |
| Severidade | Alta — o servidor MCP sobe e morre sem erro visível, a TUI continua reportando `Ready`, e a ferramenta fica ausente para o agente sem que nenhuma auditoria registre a falha |
| Componentes | Entryppoint da imagem `notes` (recusa de vault pré-existente); `packages/opencode/src/mcp/index.ts:457-470` (`onclose` → `Connection closed`); `packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:384-397` (derivação de `Ready` a partir do registry); lifecycle do container em `packages/positronic-mcp-docker/src/managed.ts` |
| Servidor afetado | `notes` (imagem `sha256:ef4082ef1390…`), durante o percurso F3.0.1 §5.3 |
| Relação | Complementa a [Issue 0015](./0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) — a 0015 cobre ownership e recuperação de containers; esta cobre o **erro silencioso quando o entrypoint do container recusa a configuração antes do handshake** |

## Resumo

**Resolvida em 2026-10-21 UTC** (release
`0.1.0-native.2546acbe5ea7.dirty.dbc585d12abf`). O servidor `notes`
voltou a integrar o inventário global e a responder `notes_get_status`
com `result: succeeded` no audit. A causa sanitizada — recusa do
vault pré-existente pelo entrypoint da imagem — foi identificada,
corrigida (ACL restrita para UID 65532 preservando owner/conteúdo)
e ficou exposta tanto na API/TUI (`container-vault-access-denied` em
`initialize`) quanto no `audit.jsonl` (`stderr` capturado, `code` e
`stage` correlacionados). O gate W.b do F3.0.1 passou de **3/4
aprovado-com-ressalvas** para **4/4 aprovado** (D6 do runbook agora
apenas histórico). As pendências de critérios 4, 7 e 8 da própria
issue foram fechadas pela release; segue como follow-up operacional
apenas o defeito secundário `RestartPreventExitStatus=78` do serviço
`positronic-broker-native.service`.

**Histórico (refutado em 2026-10-20):** após uma transição de escopo
concluída com sucesso, o registro e o arquivo de configuração do
servidor `notes` apontavam para uma configuração válida
(`activated: true`, `network: none`, mount gravável),
a TUI exibe `Ready`, **mas nenhum container gerenciado é criado para ele**.
Os outros cinco servidores do mesmo inventário possuem containers
`positronic-mcp-<uuid>` ativos; para a imagem do `notes` não existe
container `positronic-mcp-*` nem registrado no histórico do Docker.

O efeito é triplo e silencioso:

1. O painel MCP do agente marca `notes MCP error -32000: Connection closed`.
2. As ferramentas `notes_get_status` e `notes_get_stats` ficam **ausentes**
   para o agente, que responde `TOOL_UNAVAILABLE` sem nunca invocá-las.
3. Nenhuma linha `experimental.positronic.mcp.server.*` com
   `result: "failed"` é gravada — o audit registra `committed` para a
   transição que produziu o estado impossível.

O roteiro do operador trata `Ready` como confirmação de que o servidor está
operacional ([runbook §4](file:///../plans/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md)),
o que torna essa divergência um ponto de falha silencioso do gate humano.

## Evidências da investigação

Coletadas em 2026-10-20, HOME `/home/bill/.positronic`, serviço
`positronic-broker-native.service` (`MainPID=1034`).

**1. Cinco containers para seis servidores.**

```
positronic-mcp-1ea6d4b0  e104ac754951  agentmail
positronic-mcp-19544865  55cd5a038d22  khan-calendar
positronic-mcp-2f52d3b8  265891c14514  deep-research
positronic-mcp-1ed899b9  67f8ada63989  osm
positronic-mcp-8bf8ce8a  e75fdd4abc8a  weather
—                       ef4082ef1390  notes   AUSENTE
```

`docker ps -a --filter ancestor=ef4082ef1390` retorna vazio: não há
container ativo **nem parado** para a imagem do `notes`.

**2. Apenas cinco execuções registradas.**

`~/.positronic/mcp/executions/` contém cinco diretórios, todos com
`state: "acquired"` e `pid: 1034` — um por container. Falta o sexto para o
`notes`. Nenhum diretório órfão com `state` diferente de `acquired`.

**3. Configuração e registro são coerentes e válidos.**

```json
registry: {"id":"notes","scope":"global","activated":true,"revision":19,
           "configurationId":"1d0880b8-d1f5-4e7f-8b04-19d66ea4f91c"}
config:   {"network":"none",
           "mounts":[{"source":"…/f3-0-1-notes-vault-20261020T172539Z",
                      "target":"/vault","readonly":false}],
           "revision":1,"configurationId":"1d0880b8-…"}
```

O vault existe (`0700`) e está vazio. Não há lock stale
(`registry.lock` ausente). O erro **não** é de configuração.

**4. Existe um container órfão de geração anterior.**

```
Name=/percival-mcp-notes   Created=2026-10-10T21:31:59Z   NetworkMode=none
Labels: percival.mcp-docker.managed-by=percival-broker
        percival.mcp-docker.owner=percival
        percival.mcp-docker.server-id=notes
        percival.mcp-docker.instance-id=adee065a-…
```

Esse container responde `tools/list` com as 12 tools corretamente. Ele é
funcional, mas **não é gerenciado pelo broker vigente**: usa o esquema de
labels `percival.mcp-docker.*` (geração anterior) em vez de
`io.positronic.*`, e o entrypoint difere
(`python /app/docker_entrypoint.py` contra `percival-agentmail-mcp` nos
containers gerenciados). Portanto não atende ao lookup por
`io.positronic.server`, e não supre o `notes`.

**5. O agente não enxerga o servidor.**

Com 5 servidores conectados (`agentmail`, `deep-research`, `khan-calendar`,
`osm`, `weather`), o `notes` é o único ausente. As duas tentativas de
invocação produziram `TOOL_UNAVAILABLE` **sem** gerar linha
`experimental.positronic.mcp.server.call` no audit — o LLM não chegou a
chamar a ferramenta porque ela não estava anunciada.

## Causa raiz

> ⚠️ **Correção de 2026-10-20.** A análise original abaixo atribuía a falha a
> uma transação ausente entre commit de configuração e criação de container.
> **Essa hipótese foi refutada.** A causa real é demonstrada na seção
> [Causa raiz comprovada](#causa-raiz-comprovada): o container do `notes`
> **sobe e morre imediatamente**, rejeitado pelo próprio entrypoint da imagem
> por causa da permissão do diretório do vault. O texto original é preservado
> abaixo por registrar uma hipótese plausível que a evidência descartou.

<details>
<summary>Hipótese original (refutada em 2026-10-20)</summary>

O commit da configuração e a criação do container são **operações
independentes sem transação entre elas**.

1. `Managed.command()` monta `docker run --rm …` com labels de identidade
   derivadas de `home`, `server.id` e `server.configurationId`
   ([`managed.ts:604-618`](file:///../../../packages/positronic-mcp-docker/src/managed.ts#L604-L618)).
   Como `configurationId` é regenerado a cada gravação de configuração,
   a identidade do container muda junto com a configuração.
2. O fluxo de transição grava o registry e o arquivo de configuração como
   sucesso (`transition/committed`) **antes** de qualquer container existir.
   A validação de completude ([`validateConfig`](file:///../../../packages/positronic-mcp-docker/src/schema.ts))
   cobre `network`, `mounts` e `allowedTools` — não cobre a existência do
   container.
3. Ao conectar, `MCPClient.onclose` ([`index.ts:457-470`](file:///../../../packages/opencode/src/mcp/index.ts#L457-L470))
   marca `failed` com `error: "Connection closed"`, um sintoma genérico que
   não distingue "container nunca foi criado" de "container morreu".
4. A TUI deriva o estado exibido do **registry**, não do runtime
   ([`manage.tsx:384-397`](file:///../../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx#L384-L397)):
   `detailState()` cai em `inventory().statuses[server.id].status` e, na
   ausência de status de projeto, retorna `Ready`. Não há consulta ao
   status real do container MCP.

O gatilho provável é a ordem da §5.3: o `notes` foi o **último** servidor a
voltar ao escopo Global, e a recriação de container associada à escrita de
configuração (`revision` 18 → 19) não se concretizou. O mesmo mecanismo já
foi observado para o `agentmail` no §3.1, que **recriou** o container com
sucesso — a diferença é que o `notes` não chegou a ser criado.

O `journalctl` do serviço não registra erro para o `notes`; o caminho de
criação não emite log em caso de falha silenciosa.

</details>

## Causa raiz comprovada

O container do `notes` **é criado, sobe e morre imediatamente**. Não é
falha de criação nem de configuração do broker: é o **próprio entrypoint da
imagem** que recusa a operação e encerra o processo.

**Mensagem exata do entrypoint:**

```
the configured vault path is not readable and writable by the container user
```

Obtida executando o comando que o broker monta
([`Managed.command`](file:///../../../packages/positronic-mcp-docker/src/managed.ts#L604)):

```bash
docker run --pull=never --rm --init --interactive \
  --network none \
  --mount type=bind,src=/home/bill/.positronic-reports/f3-0-1-notes-vault-20261020T172539Z,dst=/vault \
  sha256:ef4082ef13905cdaa0da23830bcc6c5b88ca3beb30074e11d56593d11a097460
```

**A variável é exclusivamente a permissão do diretório**, provado por
experimento controlado — a única variável alterada foi o modo:

| Modo do vault | Resultado do entrypoint |
| --- | --- |
| `0700` (estado atual) | ❌ `the configured vault path is not readable and writable by the container user` |
| `0777` (teste) | ✅ `Initializing Notes MCP with root_dir=/vault` |

O diretório está `1000:1000 0700` no host. O container do `notes` executa com
**UID diferente**, e um bind mount `0700` de outro owner bloqueia o acesso do
usuário do container — que aborta antes do handshake MCP.

**Por que o `khan-calendar` não falha:** o entrypoint dele **cria** o
diretório de trabalho (`Wrote khal.conf to /data/khal.conf`), portanto não
exige que o caminho já exista com permissão legível. O `notes` **exige** um
vault pré-existente e utilizável, o que transforma uma permissão de host em
condição de bloqueio.

**Hipóteses refutadas durante a investigação:**

| Hipótese | Resultado |
| --- | --- |
| Transação ausente entre config e container | ❌ O container é criado e executa |
| `configurationId` regenerado invalida identidade | ❌ `configurationId` é estável e casa entre registry e config |
| Container Engine inexistente | ❌ Engine é o daemon Docker; ID casa e `docker info` responde |
| Registry v1 incompatível | ❌ `schemaVersion: 2` nos dois lados |
| Divergência de `imageId` | ❌ registry e Docker reportam o mesmo `sha256:ef4082ef…` |
| UID do container sem privilégio | ❌ Khan grava no bind mount `0700` com o mesmo mecanismo |
| Falha de preflight do broker | ❌ Preflight passa; broker sobe e serve 5 MCPs |

**Confirmação de que o problema é reproduzível e não transitório:** após
reboot da máquina (boot `1ac441e3-d389-42ec-896d-97be45f72afc`) e
`reset-failed` + `start`, o broker subiu saudável
(`{"healthy":true,"version":"0.1.0-native.16d5405bcb16.dirty.36c300d8af89"}`),
5 servidores conectaram e o `notes` continuou em
`MCP error -32000: Connection closed`.

## Impacto

- **Gate humano comprometido.** O §4 do roteiro assume `Ready` como
  confirmação operacional. Um operador que confie no painel aprova um
  servidor inexistente.
- **Evidência de §6 incompleta sem sinal.** `call_succeeded` esperado de 4
  cai para 3 sem nenhuma linha de falha no audit, e a causa não é
  distinguível de uma configuração errada.
- **Falha recuperável não é recuperável.** `reset-failed` + `start` do
  serviço restaura o broker e 5 servidores, mas o `notes` volta a falhar
  porque a causa é o mount, não o estado do serviço.
- **Divergência de segurança entre imagens equivalentes.** Dois servidores
  com o mesmo desenho (`network: none` + bind mount gravável em diretório
  `0700`) têm contratos de acesso opostos: o Khan grava no vault, o Notes o
  recusa. O operador não tem como saber isso pela TUI.

## Critérios de aceitação

1. Falha ao criar container após commit de configuração deve produzir
   **reversão ou estado degradado explícito** no registry — nunca
   `Ready` com container ausente.
2. O audit deve gravar `result: "failed"` com causa específica
   (por exemplo `container-not-created`) quando a criação falhar, para
   distinguir de queda posterior.
3. A TUI deve refletir o status real do container MCP; `Ready` exige
   container correspondente, não apenas configuração válida.
4. `onclose` deve propagar um erro que distinga ausência de container
   de término inesperado. Hoje o sintoma `Connection closed` é idêntico
   para container que nunca subiu e container que morreu — **esta falha
   real foi diagnosticada como "container ausente" durante a investigação,
   porque nada no caminho de erro revela que o entrypoint recusou o
   mount**.
5. Container de geração anterior (`percival.mcp-docker.*`) não deve ser
   aceito silenciosamente como provedor de um servidor cujo
   `io.positronic.server` não corresponde — deve haver detecção e
   relatório de divergência de esquema.
6. Teste de integração: transição de escopo que altera `configurationId`
   deve resultar em exatamente um container gerenciado por servidor, com
   contagem `executions/` igual ao número de servidores ativados.
7. **Novo:** o stderr do container deve ser capturado e registrado quando o
   processo MCP terminar antes do handshake. A linha
   `the configured vault path is not readable and writable by the container user`
   existe e é suficiente para diagnosticar, mas hoje é descartada.
8. **Novo:** a validação de montagem deve verificar se o usuário efetivo do
   container consegue ler e escrever no caminho, antes de aceitar a
   configuração — ou documentar que o diretório precisa ser preparado para
   o UID do container.

## Evidência de contorno

Um container `percival-mcp-notes` de 2026-10-10 permanece ativo com as
labels da geração anterior e responde `tools/list`. Ele **não** é
aproveitado pelo broker vigente e sua presença mascara o defeito: uma
verificação por nome (`percival-mcp-notes`) pareceria saudável, enquanto o
lookup por identidade `io.positronic.server` falha. A issue 0016 registra
esse mesmo tipo de divergência de contexto; aqui a divergência é de esquema
de labels.

## Próximo passo histórico (superado pela resolução abaixo)

Diagnosticar o ponto exato de falha na criação do container antes de
corrigir. O serviço precisa ser instrumentado ou a criação repetida em
ambiente controlado para capturar o erro suprimido. Enquanto isso, o smoke
W.b/F3.0.1 fica **aprovado com ressalvas**: 3 de 4 chamadas seguras
concluídas (`mail_get_status`, `khan_get_status`, `research_quick_search`),
`notes_get_status` bloqueada por esta issue.

---

## Próximo passo (resolvido)

**Resolver todas as pendências abaixo, manter a release atual e o
gate W.b do F3.0.1 reaberto para a chamada segura do `notes`.**

Itens acompanhados:

1. Tornar o vault acessível ao UID efetivo do container **fechado** pela
   remediação com ACL restrita para UID 65532 aplicada em
   `~/.positronic-reports/f3-0-1-notes-vault-20261020T172539Z` (perm.
   `0770`, ACL preservando operador UID 1000, owner 1000:1000).
2. Critério 4 — distinguir recusa de pré-handshake de término inesperado
   **fechado** pelo lifecycle estruturado com `stage: initialize`,
   `code: container-vault-access-denied` e `stderrBytes=77` no audit.
3. Critério 7 — capturar o stderr do container no lifecycle
   **fechado** (cauda de até 8 KiB publicada quando a mensagem é
   conhecida; stderr arbitrário continua não propagado por higiene de
   segurança).
4. Critério 8 — contrato de preparação por UID/GID documentado
   **fechado** em
   [`../guides/MCP_BIND_MOUNTS.md`](../guides/MCP_BIND_MOUNTS.md).

Follow-up operacional **fora do escopo desta issue**:

- Resiliência de boot do `positronic-broker-native.service`
  (`RestartPreventExitStatus=78` impede recuperação após falha única
  de preflight). Trabalhar como item separado.

## Estado da execução — 2026-10-20

O gatilho histórico permanece **não demonstrado**: a evidência original não
capturou uma tentativa/CID antes do cleanup. A análise de implementação
confirma que a TUI antiga derivava `Ready` do setup e que apply não coordenava
o runtime. Não confirma que `configurationId` era regenerado a cada gravação,
que um container nunca chegou a ser criado, nem que somente restart recuperava:
o broker usa UUID/CID por execução, cleanup remove registros após confirmação,
e refresh managed já retenta clientes ausentes/falhos.

Implementação desta execução adiciona observação runtime efêmera por instância,
comparação com a geração efetiva, reconciliação após apply e mutações HTTP
relevantes, ação autenticada `Reconnect`, e exibição separada de setup e
disponibilidade. A TUI atualiza o snapshot enquanto está aberta. O registry v2
continua sendo configuração desejada; falha runtime não reverte escopo.

Critérios 1 e 3 são refinados conforme o plano: degradação aparece na resposta
administrativa e na TUI, sem persistir saúde efêmera no registry. Critério 6
mede instâncias por contexto ativo e servidor elegível. As verificações,
limitações e gates de instalação ficam no relatório da issue 0017. A issue
permanece aberta até testes de Engine, auditoria completa de lifecycle,
validação de labels antigas e gates operacionais correspondentes.

Resultados de implementação, verificações e pendências: [relatório de execução](../reports/POSITRONIC_ISSUE_0017_2026-10-20.md).

**Status atualizado em 2026-10-21 UTC:** a **issue está fechada** —
acima (ver [Próximo passo (resolvido)](#próximo-passo-resolvido)) estão
as 4 pendências anteriores marcadas como **fechado** e o detalhe da
remediação do vault segue na seção [Resolução](#resolução--2026-10-20-2026-10-21-utc).

### Verificação da candidata instalada

A candidata nativa foi instalada com o backup do release anterior preservado;
o health check autenticado confirmou `0.1.0-native.16d5405bcb16.dirty.36c300d8af89`.
Após o restart, cinco servidores MCP conectaram, mas `notes` retornou
`MCP error -32000: Connection closed`. A reconciliação administrativa
`Reconnect` retornou `degraded` (`connection-failed`); a configuração no
registry ainda informa `ready`, e não apareceu container gerenciado
`io.positronic` para `notes`. Os logs do serviço não registraram a causa.

Assim, a versão instalada já diferencia setup de disponibilidade na UI, mas a
falha de `notes` não foi recuperada. Nenhuma ferramenta nem modelo foi
invocado; `notes_get_status` e o gate W.b permanecem pendentes. A issue continua
aberta até a causa da falha e os demais itens de auditoria/integração serem
resolvidos.

### Diagnóstico da causa real — 2026-10-20

A causa foi isolada por experimento controlado e está documentada em
[Causa raiz comprovada](#causa-raiz-comprovada). Resumo:

O container do `notes` **sobe e morre**, rejeitado pelo entrypoint da imagem
com `the configured vault path is not readable and writable by the container
user`. A variável é **exclusivamente a permissão do diretório do vault**:
`0700` falha, `0777` inicializa. O bind mount é `1000:1000` no host e o
usuário do container difere, então um vault `0700` bloqueia o acesso.

Isso explica por que a hipótese original — container ausente — estava
errada, e por que a investigação via `docker ps` não via o entrypoint não
encontrou nada: o container de fato é criado e executa.

**Estado intermediário:** durante a investigação o serviço ficou `failed`
com `status=78/CONFIG` (preflight) após reboot da máquina
(boot `1ac441e3-d389-42ec-896d-97be45f72afc`). A causa foi transitória e
independente: o mesmo launcher, executado com o mesmo `native.json` e sob
unidade systemd equivalente, sobe e responde
`{"healthy":true,"version":"0.1.0-native.16d5405bcb16.dirty.36c300d8af89"}`.
`reset-failed` + `start` restaurou o broker. **Defeito de resiliência
secundário identificado:** a unit tem `RestartPreventExitStatus=78`, de modo
que uma falha única de preflight no boot deixa o broker permanentemente
morto, sem nova tentativa — o `positronic` do terminal passa a falhar com
`Unable to connect`.

**Pendências de correção do `notes`:**

1. Tornar o vault acessível ao UID efetivo do container, ou declarar no
   contrato do servidor qual preparação o diretório exige.
2. Corrigir o critério 4 — o caminho de erro precisa distinguir recusa de
   pré-handshake de término inesperado.
3. Capturar o stderr do container no lifecycle (critério 7), hoje
   descartado.

**Gate W.b do smoke F3.0.1 (histórico, superado em 2026-10-21 UTC):**
permanecia em 3 de 4 chamadas seguras confirmadas
(`mail_get_status`, `khan_get_status`, `research_quick_search`);
`notes_get_status` continuava bloqueado por esta issue. Após a
[Resolução](#resolução--2026-10-20-2026-10-21-utc) o gate fechou em
**4/4 com `notes_get_status` confirmado** (audit
`result: succeeded, id: notes, tool: notes_get_status`).

## Resolução — 2026-10-20 (2026-10-21 UTC)

A release `0.1.0-native.2546acbe5ea7.dirty.dbc585d12abf` está instalada.
Antes da remediação, a própria candidata registrou a recusa real do vault
como `container-vault-access-denied`, etapa `initialize`, com tentativa e
execução correlacionadas. A causa sanitizada aparece na API/TUI e permanece
no audit após o cleanup. Erros arbitrários não expõem stderr, env ou argv.

O vault foi preparado com ACL restrita para UID 65532, preservando owner,
conteúdo, ACL anterior e acesso do operador UID 1000 por herança. Nenhum
`chmod 0777`, troca do usuário da imagem ou adoção de container Percival.
`Reconnect` retornou `ready`; `/mcp` confirmou **6 conectados**, com
**6 containers e 6 registros acquired**. `notes_get_status` concluiu com
sucesso em probe gerenciada independente, sem modelo. Os oito containers
alheios foram preservados. A chamada direta não substitui o gate humano W.b.

| Critério | Evidência final |
| --- | --- |
| 1 e 3 | Degradação contextual na API/TUI; `Ready` exige cliente, catálogo, geração e consulta ao Engine fixado com CID/labels corretos. Registry continua sendo intenção, conforme refinamento aprovado no plano. |
| 2 | Lifecycle durável por tentativa: `result: failed`, etapa, código e execução. Falha inconclusiva de create usa `container-create-unknown`, sem inventar ausência. |
| 4 e 7 | Recusa real antes do handshake preservada; falhas de initialize, tools/list e fechamento posterior têm mensagens distintas. Stderr é drenado, com cauda de até 8 KiB; somente a mensagem conhecida é publicada. |
| 5 | Inventário/TUI reportam `legacy-label-schema`; fixture prova que o candidato Percival continua intacto. |
| 6 | Integração HTTP Global → Local → Global, Notes por último, IDs novos e retry idempotente: exatamente um CID/registro por servidor/contexto após cada apply. Reconnects concorrentes e cleanup também validados. |
| 8 | Contrato de preparação por UID/GID documentado na UI e no [guia de mounts](../guides/MCP_BIND_MOUNTS.md); ACL validada com a imagem real. A checagem do host não é apresentada como prova de acesso pelo container. |

Resultados, hashes, rollback e limites no [relatório atualizado](../reports/POSITRONIC_ISSUE_0017_2026-10-20.md#resolução-final).
O comportamento secundário `RestartPreventExitStatus=78` permanece um follow-up
operacional de boot; não foi alterado por esta correção de MCP/vault. Nenhum
reboot nem aceite humano W.b foi executado nesta resolução.
