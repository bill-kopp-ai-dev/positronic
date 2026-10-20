# Issue 0017 — Transição de escopo deixa container MCP ausente enquanto a TUI reporta `Ready`

| Campo | Valor |
| --- | --- |
| Status | **Aberta** — 2026-10-20, diagnosticada durante o smoke W.b/F3.0.1 |
| Severidade | Alta — o servidor MCP some do runtime sem erro visível, a TUI continua reportando `Ready`, e a ferramenta fica ausente para o agente sem que nenhuma auditoria registre a falha |
| Componentes | `packages/positronic-mcp-docker/src/managed.ts` (labels e ciclo de vida do container); `packages/opencode/src/mcp/index.ts:457-470` (`onclose` → `Connection closed`); `packages/tui/src/feature-plugins/positronic/mcp/manage.tsx:384-397` (derivação de `Ready` a partir do registry); `packages/positronic-mcp-docker/src/registry.json` |
| Servidor afetado | `notes` (imagem `sha256:ef4082ef1390…`), durante o percurso F3.0.1 §5.3 |
| Relação | Complementa a [Issue 0015](./0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) — a 0015 cobre ownership e recuperação de containers; esta cobre a **lacuna entre o commit da configuração e a criação efetiva do container** |

## Resumo

Após uma transição de escopo concluída com sucesso, o registro e o
arquivo de configuração do servidor `notes` apontam para uma configuração
válida (`activated: true`, `network: none`, mount gravável, vault acessível),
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

## Impacto

- **Gate humano comprometido.** O §4 do roteiro assume `Ready` como
  confirmação operacional. Um operador que confie no painel aprova um
  servidor inexistente.
- **Evidência de §6 incompleta sem sinal.** `call_succeeded` esperado de 4
  cai para 3 sem nenhuma linha de falha no audit, e a causa não é
  distinguível de uma configuração errada.
- **Recuperação exige restart.** O serviço não recria o container ausente
  em runtime; só um ciclo completo de startup o faz, o que encerra a
  sessão TUI do operador.

## Critérios de aceitação

1. Falha ao criar container após commit de configuração deve producir
   **reversão ou estado degradado explícito** no registry — nunca
   `Ready` com container ausente.
2. O audit deve gravar `result: "failed"` com causa específica
   (por exemplo `container-not-created`) quando a criação falhar, para
   distinguir de queda posterior.
3. A TUI deve refletir o status real do container MCP; `Ready` exige
   container correspondente, não apenas configuração válida.
4. `onclose` deve propagar um erro que distinga ausência de container
   de término inesperado.
5. Container de geração anterior (`percival.mcp-docker.*`) não deve ser
   aceito silenciosamente como provedor de um servidor cujo
   `io.positronic.server` não corresponde — deve haver detecção e
   relatório de divergência de esquema.
6. Teste de integração: transição de escopo que altera `configurationId`
   deve resultar em exatamente um container gerenciado por servidor, com
   contagem `executions/` igual ao número de servidores ativados.

## Evidência de contorno

Um container `percival-mcp-notes` de 2026-10-10 permanece ativo com as
labels da geração anterior e responde `tools/list`. Ele **não** é
aproveitado pelo broker vigente e sua presença mascara o defeito: uma
verificação por nome (`percival-mcp-notes`) pareceria saudável, enquanto o
lookup por identidade `io.positronic.server` falha. A issue 0016 registra
esse mesmo tipo de divergência de contexto; aqui a divergência é de esquema
de labels.

## Próximo passo

Diagnosticar o ponto exato de falha na criação do container antes de
corrigir. O serviço precisa ser instrumentado ou a criação repetida em
ambiente controlado para capturar o erro suprimido. Enquanto isso, o smoke
W.b/F3.0.1 fica **aprovado com ressalvas**: 3 de 4 chamadas seguras
concluídas (`mail_get_status`, `khan_get_status`, `research_quick_search`),
`notes_get_status` bloqueada por esta issue.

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
