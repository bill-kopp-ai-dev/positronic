# Issue 0017 — execução técnica (2026-10-20)

> **Atualização:** issue resolvida e release implantada. As seções iniciais
> preservam os resultados da candidata anterior; ver [resolução final](#resolução-final).

## Resultado inicial

A divergência entre setup e runtime foi corrigida no contrato da API e na
TUI. O registry v2 continua como configuração desejada; a API expõe uma
observação efêmera da instância MCP com geração opaca. `Ready` exige cliente
conectado, catálogo carregado, execução `ManagedStdioTransport` adquirida e
geração igual à configuração efetiva do contexto. A ausência de observação,
falha de conexão, fechamento ou divergência de geração não aparece como
`Ready`.

O apply da transição reconcilia depois do commit e retorna o runtime separado.
Falha na reconciliação não transforma o commit em erro HTTP nem reverte o
escopo. Ativação, imagem, perfil, recuperação e exclusão HTTP também pedem
reconciliação; `Reconnect` exige o token administrativo. A leitura do
inventário não inicia conexões. A TUI distingue setup de operação e atualiza
o snapshot a cada 15 segundos enquanto a tela está montada.

O handler aceita retry idempotente de apply depois que o escopo já chegou ao
destino. A TUI preserva o retry existente e mostra o resultado operacional.
Os comandos CLI continuam reportando commit de configuração; a autoridade
runtime continua sendo `opencode serve`.

## Causa histórica

O gatilho original continua indeterminado. A coleta feita no incidente não
capturou a criação antes do cleanup. A inspeção confirmou que a UI derivava
`Ready` do setup e que o apply não coordenava o runtime, mas não confirmou
que `configurationId` mudava em toda gravação, que não houve tentativa de
create, ou que somente restart recuperava. O cleanup da ADR 0046 pode remover
container e registro depois de uma falha, e `refreshManaged()` já retentava
cliente ausente/falho.

A fixture F3.0.1 valida aquisição e cleanup do broker em Engine real, mas não
reproduz causalmente a sequência Global → Local → Global pelo handler HTTP.
Esse teste de integração permanece pendente; não se atribui causa ao
incidente sem evidência por tentativa/CID.

## Arquivos e decisões

- `packages/opencode/src/mcp/index.ts`: observação sem refresh e reconciliação
  serializada; diagnóstico em memória distingue falha e fechamento.
- `packages/opencode/src/mcp/managed-stdio.ts`: readiness depende de execução
  adquirida pelo transporte gerenciado.
- `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`
  e `groups/positronic.ts`: inventário contextual, apply e ação `reconnect`.
- `packages/tui/src/feature-plugins/positronic/mcp/`: estados de runtime,
  geração, reconexão e polling com descarte no unmount.
- `packages/client`: código regenerado com `bun run generate`.
- Adendos: ADRs 0004-ter, 0037, 0038, 0042 e 0046; runbook F3.0.1.

O status efêmero não é gravado no registry. A observação é própria do
contexto `serve`; ela não prova o estado de outros contextos concorrentes.
O identificador da geração é um hash opaco do `refreshKey`, sem argv, env,
credenciais ou paths.

## Verificação

| Verificação | Resultado |
| --- | --- |
| `bun typecheck` em `packages/opencode` | passou |
| `bun typecheck` em `packages/tui` | passou |
| `bun typecheck` em `packages/positronic-mcp-docker` | passou |
| `bun test test/mcp/lifecycle.test.ts` em `packages/opencode` | 21 passaram |
| `bun test test/feature-plugins/positronic/mcp-managed-api.test.ts` em `packages/tui` | 2 passaram |
| `bun test test/managed.test.ts` em `packages/positronic-mcp-docker` | 28 passaram |
| `bun run generate` em `packages/client` | passou |
| `bun run check:arch` e `bun run docs:capabilities:check` | passaram |
| catálogo, `verify` e replay isolado | 26 patches verificados; replay sem conflitos |
| `tests/integration/mcp-local-image-smoke/run-f3-0-1.ts` | sucesso; 4 tools chamadas; 0 containers e 0 execuções pendentes |
| build candidato OCI com `--allow-dirty` | passou; proveniência em `/tmp/positronic-i17-candidate-final` |
| `positronic/tests/docker-smoke.py` na candidata | passou; health, seed, isolamento, lifecycle do processo e recuperação |
| instalação nativa aprovada | passou; versão `0.1.0-native.16d5405bcb16.dirty.36c300d8af89`, health autenticado saudável; release anterior preservado no backup da instalação |
| inventário MCP após restart | 5 conectados; `notes` falhou com `MCP error -32000: Connection closed`; configuração v2 continua `ready` |
| endpoint de inventário administrativo | configuração/status Docker em `ready`; a primeira leitura trouxe `runtime` vazio, sem observação da instância MCP |
| `Reconnect` administrativo de `notes` | retornou `degraded`, causa `connection-failed`; o Engine não mostra container `io.positronic` para `notes` |
| logs do serviço nativo após restart | sem detalhe de falha de `notes`; apenas parada/início e health check |

As duas fixtures Docker usaram HOME/diretórios descartáveis. A imagem temporária
do smoke MCP foi removida. A candidata OCI final permanece disponível
localmente para revisão; a release nativa está instalada e seu backup foi
preservado.

## Pendências para fechar a issue

- Teste HTTP/instância que reproduz Global → Local → Global com `notes` por
  último, falhas concorrentes e prova de cardinalidade por contexto.
- Auditoria durável `result: failed` com códigos de etapa create/start/
  initialize/tools-list; o estado atual diferencia falha/close na observação,
  mas ainda não implementa toda a matriz auditável prevista no plano.
- Diagnóstico administrativo read-only de labels `percival.mcp-docker.*`.
- Investigar a falha corrente de criação/conexão de `notes`: configuração e
  status do registry dizem `ready`, mas o cliente MCP fecha; `Reconnect` também
  não criou container gerenciado e os logs não registram a causa.
- Executar a chamada segura `notes_get_status` e o gate humano W.b somente
  depois que `notes` estiver conectado e sua observação runtime estiver `ready`.

A candidata foi instalada com backup e validação de health; a falha observada
após o restart impede aprovar W.b. Nenhuma chamada de ferramenta ou modelo foi
feita. A issue permanece aberta. Os resultados não transformam as três
chamadas seguras históricas em quatro nem fecham W.b/F3.0.1.

## Resolução final

Em 2026-10-20, com instalação concluída em 2026-10-21 UTC, a issue foi
resolvida no código e no host. O UID/GID efetivo declarado pela imagem real
Notes é `65532:65532`. O diretório do vault pertencia a `1000:1000`, modo
`0700`. A falha inicial foi reproduzida com a imagem real e, depois, com a
própria candidata instalada antes da remediação de ACL.

### Implementação

- Transporte gerenciado drena stderr desde antes do spawn, conserva cauda de
  até 8 KiB e publica somente a frase reconhecida de recusa de vault. Stderr
  arbitrário é descartado; audit conserva quantidade de bytes e código seguro.
- Eventos `experimental.positronic.mcp.server.lifecycle` têm tentativa UUID,
  etapa, resultado e execução quando adquirida. Falhas de acquire/create,
  start, initialize, tools/list e close são distintas. Create inconclusivo
  conserva ownership e `container-create-unknown`. Falha de resolução também
  gera audit. Cancelamento/close intencional não simula queda inesperada.
- Diagnóstico permanece disponível depois do cleanup; erro de audit impede
  anunciar sucesso e não impede o transporte de tentar cleanup.
- A leitura de disponibilidade confirma Engine fixado, CID e labels em
  execução, com prazo de três segundos por execução. Engine indisponível
  degrada a observação. Leitura administrativa não reconecta clientes.
- Inventário e TUI mostram mensagem sanitizada e avisos de labels Percival.
  A inspeção é somente leitura; não adota, renomeia ou remove containers antigos.
- Setup explica o contrato de acesso por UID/GID da imagem. O [guia de mounts](../guides/MCP_BIND_MOUNTS.md)
  documenta preparo explícito e rollback de ACL. Nenhuma permissão é alterada
  automaticamente pelo broker. Registry v2 continua sendo configuração desejada.
- `bun run generate` foi executado em `packages/client`; sem diff gerado,
  pois o contrato ClientApi atual não inclui estas rotas administrativas.
  Os novos campos pertencem ao HttpApi da aplicação e ao consumidor TUI.

### Verificações finais

| Verificação | Resultado |
| --- | --- |
| `bun typecheck` em opencode, tui e positronic-mcp-docker | passou |
| lifecycle + contrato HTTP MCP em opencode, Bun 1.3.14 | 23 passaram |
| managed + adapter em positronic-mcp-docker, Bun 1.3.14 | 37 passaram |
| consumidor TUI MCP, Bun 1.3.14 | 2 passaram |
| integração `run-issue-0017.ts`, executada de packages/opencode | passou com Docker Engine real e imagem Notes fixada |
| recusa 0700, ACL restrita e chamada real Notes | falha observável antes; `notes_get_status` bem-sucedida depois |
| HTTP Global → Local → Global, Notes por último | geração/ID novos, apply idempotente, 2 CIDs = 2 registros após cada etapa |
| reconexões concorrentes e falha tools/list | serializadas; degradação com etapa correta |
| stderr acima de 64 KiB com segredo sintético | drenado sem bloqueio; segredo ausente da API e do audit |
| parada inesperada após handshake | `transport-closed (close)`, distinto de initialize; inventário não reinicia |
| container com labels Percival | aviso de incompatibilidade, sem mutação |
| cleanup da integração final | zero containers/execuções da fixture |
| smoke nativo de attach na candidata preliminar | passou: 7 contextos, seis MCPs sintéticos, detach/timeout/dispose concorrente, zero sobras e zero chamadas a providers |
| build final nativo isolado | passou em Bun 1.3.14; base 2546acbe5ea7 |
| catálogo e verify | 26 patches verificados |
| documentação e diff de fontes | passaram; patches gerados preservam espaços de contexto do formato Git |
| replay isolado | 26 patches aplicados, zero conflitos ou ajustes manuais |

A primeira execução da integração detectou que a fixture checava cleanup antes
de o finalizer assíncrono terminar. O driver agora aguarda a confirmação por
contexto e recupera registros de dono morto em falha. A HOME da primeira
execução foi recuperada e confirmada sem containers/execuções pendentes.
As execuções finais passaram. Não foi atribuído esse erro de sincronização
à falha original do Notes.

Evidências da integração final: `/tmp/positronic-issue17-dpoRSG/result.json`.
Smoke de attach preliminar: `/tmp/positronic-attach-context-0q0onom1/result.json`.
O smoke completo de attach antecede o ajuste final de prazo da observação e
ordenação da gravação inicial; a integração de escopo foi repetida depois
desses ajustes. A instalação confirmou a candidata compilada final.

Replay final: `/tmp/positronic-i17-replay-final-replay.json`, catálogo
`9e452a4f42b4b1eb897f42b2fa6c31ff6b4843f8807579c7b133198872527a26`.
A regeneração também reconciliou o patch de Schedule com o commit concorrente
2546acbe5e já presente em HEAD; os fontes dessa outra tarefa foram preservados.

### Implantação e remediação

- Versão instalada: `0.1.0-native.2546acbe5ea7.dirty.dbc585d12abf`.
- SHA-256 do binário: `10464a7ffdc949bbef1ba94b252e676c6f27e4791d8039227e84b2a7806ca068`.
- Release: `/home/bill/.local/share/positronic/native/10464a7ffdc949bb`.
- Backup do instalador: `/home/bill/.local/state/positronic/backups/issue-0015-20261021T000955Z-933808`.
- Rollback complementar e ACL anterior: `/tmp/positronic-i17-rollout-bn7ga8qs/`.
- Registro do build: `/tmp/positronic-i17-candidate-final/build-record.json`.

O instalador existente preservou HOME e opt-in Journal. O serviço foi parado
para backup/instalação e reiniciado; não houve reboot. Antes de alterar o
vault, a candidata retornou `degraded` e registrou a frase real do entrypoint
como `container-vault-access-denied`, etapa `initialize`. Isso valida a captura
no binário implantado, e não somente na fixture.

O vault e seus três itens preexistentes receberam ACL de leitura/escrita
(travessia apenas em diretórios) para UID 65532, com owner e conteúdo
preservados. As ACLs de herança conservam acesso dos UIDs 1000 e 65532 em
arquivos futuros. ACL anterior foi copiada para rollback. Não se usou
`chmod 0777`, não se alterou o usuário da imagem e não houve adoção de
container Percival.

Após `Reconnect`, API `/mcp` confirmou **6 conectados** e o inventário mostrou
Notes **ready**, com aviso de labels antigas. A comparação contextual no
Engine confirmou **6 containers e 6 registros acquired**. Uma probe gerenciada
separada, com autorização/allowlist e audit de chamada, executou
`notes_get_status` com sucesso; seu container/registro foi encerrado ao final.
O resultado bruto da tool não foi publicado. Os **8 containers alheios**
permaneceram presentes.

O registro dessa implantação está em `/tmp/positronic-i17-rollout-bn7ga8qs/result.json`.
A candidata foi construída em checkout isolado depois do commit de Schedule
2546acbe5e, preservando as mudanças concorrentes do workspace.

### Limites restantes

A issue 0017 está resolvida pelos critérios refinados do plano. W.b continua
sendo um gate humano de TUI: a chamada direta segura não reescreve o smoke
histórico de 3/4 nem representa um novo aceite W.b. Nenhum reboot foi feito.
O comportamento secundário de preflight/`RestartPreventExitStatus=78` continua
sendo follow-up operacional de boot e não foi modificado neste patch.
