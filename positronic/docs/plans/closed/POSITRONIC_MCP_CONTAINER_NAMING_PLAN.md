# Plano — nomes legíveis para containers MCP do Positronic

- **Status:** concluído em 2026-10-20.
- **Data:** 2026-10-20.
- **Capability:** `experimental.positronic.mcp.*`, pacote `@positronic/mcp-docker`.
- **Fase:** manutenção da capability MCP entregue em F2; não antecipa o executor host restrito planejado para F5.
- **Fontes:** [`execution.ts`](../../../packages/positronic-mcp-docker/src/execution.ts), [`managed.ts`](../../../packages/positronic-mcp-docker/src/managed.ts), [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md) e [ADR 0046](../decisions/0046-mcp-execution-ownership.md).

## 1. Contexto e motivação

As execuções MCP controladas pelo Positronic aparecem no Docker com nomes
`positronic-mcp-<UUID>`. O UUID é útil para distinguir execuções, mas não
mostra qual servidor está rodando. Em contraste, o broker do Percival usa
nomes legíveis de serviço, como `percival-mcp-weather-1`.

O nome atual é criado em `Executions.acquire()` a partir do UUID completo da
execução. O comando gerado por `ManagedServers.command()` já conhece o ID
estável do servidor (por exemplo `agentmail`, `deep-research`, `notes` e
`weather`), mas só transmite uma label `io.positronic.server` com hash. A
identidade completa de ownership também é guardada em labels e em
`owner.json`.

**Resultado esperado:** novos containers gerenciados ficam imediatamente
identificáveis por serviço no `docker ps`, mantendo nomes únicos para
execuções simultâneas e sem alterar a identidade usada para recuperação e
cleanup.

## 2. Decisão proposta

Usar o formato:

```text
positronic-mcp-<server-id>-<run-suffix>
```

Exemplos:

```text
positronic-mcp-agentmail-43e036fb
positronic-mcp-deep-research-26b073bd
positronic-mcp-notes-eec8e6b0
positronic-mcp-weather-e6786fd8
```

O trecho de serviço vem de `server.id`, que já é validado pelo padrão
`^[a-z0-9][a-z0-9_-]{0,62}$` e é mais estável que `displayName`. Para o nome
Docker, normalizar `_` para `-`. O sufixo é uma parte hexadecimal curta do
UUID aleatório `run`; o UUID integral continua sendo a identidade oficial.
O comprimento exato do sufixo deve ser fixado durante a implementação,
preferencialmente 12 caracteres hexadecimais para reduzir colisões sem
prejudicar a leitura.

Adicionar ao comando gerenciado uma label com o ID validado do servidor,
por exemplo `io.positronic.server-name=<server-id>`. `Executions.acquire()`
usa essa label somente para formar o nome Docker. A label hash atual
`io.positronic.server`, `io.positronic.run`, os hashes de HOME/contexto, o
CID e o registro por execução continuam semântica e operacionalmente
inalterados.

Comandos gerenciados antigos ou fixtures sem a nova label mantêm o nome
compatível `positronic-mcp-<UUID>`. Containers que já estão rodando não são
renomeados: a mudança se aplica às novas aquisições após a atualização do
broker.

## 3. Escopo

### Incluído

- Propagar o ID validado do servidor por uma label Docker própria.
- Montar nomes legíveis e únicos para containers MCP criados por
  `Executions.acquire()`.
- Cobrir normalização, fallback, comprimento e execução concorrente nos
  testes dos pacotes afetados.
- Confirmar que recuperação, encerramento e ownership continuam usando o
  UUID completo, CID, labels existentes, Engine e HOME/contexto.

### Fora de escopo

- Alterar o formato dos nomes criados pelo Percival ou por outros brokers.
- Renomear containers existentes, recriar serviços ou mudar imagens,
  mounts, redes e políticas de restart.
- Usar `displayName` como fonte do nome ou introduzir um campo persistido
  novo no registry/configuração MCP.
- Mudar o schema dos registros de execução, o contrato MCP, a API HTTP/TUI
  ou a política de cleanup da ADR 0046.
- Introduzir dependência, migração de HOME, Compose adicional ou processo
  daemon.

## 4. Mudanças propostas

### MCPN.0 — Confirmar contrato e compatibilidade

1. Verificar consumidores de nomes de container no repositório e nos
   scripts de diagnóstico/recuperação; confirmar que ownership não depende
   de parse do nome.
2. Preservar `io.positronic.run=<UUID>` e todos os filtros de cleanup por
   label. O nome Docker é identificador visual, não chave de ownership.
3. Tratar falta de `io.positronic.server-name` como caminho legado e gerar
   o nome antigo com UUID completo.

### MCPN.1 — Propagar identidade legível do servidor

1. Em `ManagedServers.command()`, adicionar label do `server.id` já validado.
2. Manter distinta essa label de `io.positronic.server`, cujo hash está
   ligado à identidade/configuração do servidor e pode ser usado por
   ownership existente.
3. Não colocar `displayName`, caminhos locais, variáveis de ambiente,
   mounts ou dados de configuração no nome nem em novas labels.

### MCPN.2 — Gerar o nome na aquisição

1. Extrair a label de nome no comando recebido por `Executions.acquire()`.
2. Normalizar `_` para `-` e validar o valor antes de usá-lo como parte do
   nome; valor ausente ou inválido usa o fallback UUID completo.
3. Gerar `positronic-mcp-<slug>-<run-suffix>` com sufixo derivado do UUID
   aleatório, sem truncar nem substituir o UUID persistido em `owner.json`.
4. Garantir que erro do Docker preserve o comportamento atual de
   `cleanup-pending` e que retry/recovery continuem localizando a execução
   por labels/CID, nunca pelo nome.

### MCPN.3 — Testes de regressão e verificação

1. Testar comando MCP com label de ID legível e preservação das labels
   existentes.
2. Testar nomes para IDs comuns, underscore, input inválido/ausente e
   fallback legado.
3. Testar duas aquisições do mesmo servidor e confirmar nomes distintos,
   mas label de servidor igual e UUIDs de execução diferentes.
4. Confirmar que cleanup/recovery selecionam execução por labels e Engine
   sem depender da nova convenção do nome.

## 5. Plano de testes

Executar a partir do diretório do pacote, conforme as instruções do
monorepo:

```bash
cd packages/positronic-mcp-docker
bun test test/managed.test.ts test/execution.test.ts
bun typecheck
```

Se a implementação tocar qualquer outro pacote, executar também seus testes
e typecheck localmente a partir do respectivo diretório; não executar testes
da raiz.

**Cenário manual após implementação:** em uma HOME de teste e Engine
controlado, adquirir dois containers do mesmo servidor; observar com
`docker ps --no-trunc` que ambos mostram o slug com sufixos diferentes;
verificar que labels `io.positronic.run`, `io.positronic.home`,
`io.positronic.context` e `io.positronic.server` continuam presentes; fechar
as duas execuções e confirmar que cleanup remove apenas seus CIDs. Repetir
uma vez com comando sem label legível para conferir o fallback. Não usar a
HOME real nem remover containers do Percival/Nanobot.

## 6. Definition of Done

- Novas instâncias gerenciadas aparecem com nomes que identificam o
  `server.id` e preservam unicidade entre execuções concorrentes.
- O ID incluído no nome passa pela validação/sanitização documentada.
- UUID completo, CID e labels atuais permanecem como identidade autoritativa
  para ownership, cleanup e recovery.
- Comandos antigos sem label legível continuam adquiríveis pelo caminho de
  fallback.
- Testes focados e typecheck do pacote passam; smoke manual confirma
  criação e cleanup sem afetar containers alheios.
- O índice de planos aponta para este plano e seu status reflete a etapa
  real de execução.

## 7. Rollback / plano B

Se a nova label ou o nome causar incompatibilidade com Engines, scripts ou
ferramentas, restaurar a construção `positronic-mcp-<run>` em
`Executions.acquire()` e retirar a label nova de `ManagedServers.command()`.
Os registros e ownership existentes não exigem migração, então o rollback
afeta apenas novas aquisições. Containers já criados mantêm seus nomes e
continuam sujeitos ao cleanup normal.

## 8. Status e histórico

- **2026-10-20 — rascunho criado:** proposta derivada da inspeção de
  `execution.ts`/`managed.ts`; nenhum código ou container foi alterado.
- **2026-10-20 — execução concluída:** MCPN.0–MCPN.3 implementados; testes
  focados (33) e typecheck passaram. Smoke Docker em HOME temporária criou
  duas execuções do mesmo servidor com nomes distintos e confirmou cleanup
  dos dois containers. Sem commit nesta execução.

### Checklist de execução

- [x] MCPN.0 — Confirmar contrato e compatibilidade; ownership continua
  baseado em Engine, CID, UUID e labels, sem consumidores que interpretem o nome.
- [x] MCPN.1 — Propagar `io.positronic.server-name` mantendo a label hash.
- [x] MCPN.2 — Gerar nome amigável validado, com sufixo de 12 hex e fallback
  para o UUID integral.
- [x] MCPN.3 — Testes focados, typecheck e smoke Docker concluídos.
