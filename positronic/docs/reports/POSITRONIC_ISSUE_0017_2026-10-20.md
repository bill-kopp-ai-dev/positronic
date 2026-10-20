# Issue 0017 — execução técnica (2026-10-20)

## Resultado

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
