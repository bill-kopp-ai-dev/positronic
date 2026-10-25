# Relatório — Análise da duplicação de MCP entre Positronic e Percival

- **Data:** 2026-10-22.
- **Base:** `a2a8ad3652` (`fix(positronic): close F4.0 proof and preserve build file modes`), branch `main`.
- **Estado:** análise concluída; **nenhuma ação de partilha foi executada** — decisão do operador foi não implementar.
- **Autorização:** operador pediu diagnóstico dos containers e, depois de restaurado o host, avaliou a partilha de MCP entre os agentes Percival e Positronic.
- **Escopo:** apenas análise. Não houve alteração de código, registry, containers ou configuração na sequência desta avaliação.

## Conclusão

**A partilha de um servidor MCP entre os dois agentes não é possível na arquitetura atual, e o custo de a tornar possível é desproporcionado ao benefício medido.**

O bloqueio é de **transporte**, não de configuração. Ambos os brokers estão construídos sobre stdio, que é um canal ponto-a-ponto por definição: dois clientes não podem partilhar o mesmo stream. O ganho total da de-duplicação é de ~404 MiB, medido. O custo seria uma reescrita do modelo de ownership introduzido pela [Issue 0015](../issues/0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) — precisamente o que aquela issue corrigiu.

O operador decidiu **não executar** esta implementação. Este relatório regista a fundamentação para que a decisão possa ser reavaliada sem refazer a análise.

## Diagnóstico do estado observado

### Dois conjuntos, mesmas imagens

Às 2026-10-22T11:32-03:00 havia 14 containers em execução:

| Conjunto | Containers | Transporte | Mecanismo |
| --- | --- | --- | --- |
| **Positronic** | `positronic-mcp-{agentmail,deep-research,khan-calendar,notes,osm,weather}-<run>` | stdio efémero | `docker run --rm` por execução |
| **Percival** | `percival-mcp-{agentmail,deep-research,khan-calendar,notes,osm,weather}` | stdio persistente | `docker attach` por chamada |

Os seis **IDs lógicos** (`agentmail`, `deep-research`, `khan-calendar`, `notes`, `osm`, `weather`) existem nos dois conjuntos, e ambos servem as **mesmas imagens** — verificado por `imageId` no registry Positronic (`sha256:e104ac754951…` para agentmail, `sha256:e75fdd4abc8a…` para weather, etc.) e por `source.reference` no registry Percival (`revision: 18`, mesma lista de `imageId`).

Os containers Positronic **não** são os "avulsos sem nome" que a Issue 0015 documentou: têm nome determinístico
(`positronic-mcp-<server>-<run12>`), as labels `io.positronic.managed=mcp`, `io.positronic.server-name` e ownership em
`~/.positronic/mcp/executions/<run>/owner.json`. São criação legítima do broker atual.

### Custo medido

`docker stats --no-stream`, 2026-10-22:

| Conjunto | Total | Nota |
| --- | --- | --- |
| Percival MCPs (6) | 403,7 MiB | `deep-research` sozinho = 137,5 MiB |
| Positronic MCPs (6) | 411,8 MiB | `deep-research` sozinho = 140,1 MiB |
| Stack Nanobot (gateway + broker) | 251,4 MiB | gateway com limite de 1 GiB |
| **Total** | **1.066,9 MiB** | |

Eliminar a duplicação de MCPs poupa ~404 MiB — cerca de 38% da pegada total do stack. O `deep-research`, o maior
consumidor, é o que mais contribui para a diferença.

### Estado funcional dos dois conjuntos

O conjunto Positronic foi validado com **handshake stdio real** via `positronic-server-cli mcp server discover <id>`,
não apenas por estado de container:

| ID | Tools | ID | Tools |
| --- | --- | --- | --- |
| `osm` | 37 | `khan-calendar` | 12 |
| `agentmail` | 24 | `notes` | 12 |
| `weather` | 9 | `deep-research` | 5 |

**99 tools** no total. O gateway Percival reconectou os seus seis MCPs e reportou 99 capabilities.

## Por que a partilha não é possível hoje

### 1. Transporte: stdio não se reparte

O [command()](file:///home/bill/Projects/alternative-positronic/packages/positronic-mcp-docker/src/managed.ts#L634-L649)
constrói `docker run --rm` por execução; o [broker Percival](file:///home/bill/Projects/nanobot/nanobot/mcp_docker/broker.py#L288-L290)
faz `docker attach --sig-proxy=false` por chamada. Ambos falam JSON-RPC sobre stdio. Um segundo `attach` ao mesmo
container consome o stdin que o primeiro detém — não há multiplexing.

### 2. Schema sem variante HTTP

[schema.ts](file:///home/bill/Projects/alternative-positronic/packages/positronic-mcp-docker/src/schema.ts#L22)
declara `transport: Schema.Literal("stdio")`. Não há união, não há campo `url`. O registry inteiro é Validado contra
esta forma.

### 3. Rede: os conjuntos não se alcançam

Os MCPs de ambos os conjuntos estão na rede `bridge` default (`172.17.0.x`); o gateway Nanobot está em
`nanobot_default` (`172.21.0.2`). **Não partilham rede** — o gateway não alcança os seus próprios MCPs por nome, e o
broker Positronic (nativo, no host) falaria para os reachability por hostname. Isto não é hoje um obstáculo
principal — stdio dispensa rede — mas invalida qualquer tentativa de reaproveitar containers existentes em vez de os
criar.

## Custo de uma implementação real

Partilhar exige **transport HTTP** (streamable HTTP), onde N clientes se ligam a um mesmo servidor. As superfícies
afetadas, por ordem de custo:

| Superfície | Natureza do custo |
| --- | --- |
| `execution.ts` | **Reescrita.** Todo o ownership foi construído para containers efémeros por execução: `cidfile`, tombstone, `cleanup()` que faz `stop`/`rm`, `observe()` que verifica `container-not-running` por `run`, e `recover()` que reconcilia donos mortos por `boot_id`/`pid`. Um container partilhado e persistente **inverte a hipótese**: `cleanup()` passaria a terminar um servidor em uso por outros clientes. |
| `managed.ts` | `command()` passa a devolver `{url, tools}` em vez de `{command, tools}`; `authorize()` mantém-se, mas o gate deixa de ser "comando gerado" e passa a ser "endpoint vivo". Afeta `effective()` e o `refreshKey`. |
| `schema.ts` | `Literal("stdio")` → união com `http`. Pequeno na escrita, mas é o gate de validação de todo o registry. |
| Auditoria | `audit("call", id, …)` é por execução. Partilhar introduz a dimensão "qual cliente fez a chamada". `audit.jsonl` e os schemas de gate teriam de acompanhar. |
| ADR | Nova ADR a rever a 0046 (ownership MCP), cuja exclusividade de writers é a base do modelo atual. |
| Lado Nanobot | **Pré-requisito não verificado.** `~/.nanobot/config.json` tem `tools.mcpServers = {}` (vazio) e `tools.mcpDocker.servers` com 6 entradas via registry próprio. Se o Nanobot só aceitar `command` (não `url`), a partilha morre do lado dele. |

## Por que a recomendação foi "não fazer"

1. **Risco de regressão desproporcionado.** A reescrita de `execution.ts` toca no mecanismo que a Issue 0015
   construiu e validou com fixtures, runs concorrentes e recuperação de donos mortos. O ganho é RAM.
2. **Inversão de resiliência.** Hoje os dois stacks são independentes: `nanobot` tem `restart: unless-stopped` e
   sobrevive à queda do `opencode serve`. Partilhar torna o Nanobot dependente da disponibilidade do broker
   Positronic — o oposto do que o compose lhe dá hoje.
3. **404 MiB num host de 19,3 GiB** (limite efetivo dos containers). A duplicação não está a causar pressão.
4. **Alternativa de minutos.** Se a RAM apertar, parar o stack Percival (gateway + broker = 251 MiB, mais os 404 dos
   MCPs) e ficar com o Positronic como autoridade única é uma operação sem código. Não foi executada — o operador
   decidiu manter os dois.

## Decisão registrada

O operador optou por **não implementar a partilha**. O estado do host mantém os dois conjuntos em execução, cada um
independente, com 99 tools Positronic e 99 capabilities Percival disponíveis.

Se a decisão for reavaliada, o caminho de menor custo continua a ser parar um dos stacks, não partilhar containers.

## Estado do host ao fim desta sessão

- **Autoridade Positronic:** `positronic-broker-native.service` `enabled`+`active`, release
  `f7b755da46bd7bfd`, `/global/health` → `{"healthy":true}`.
- **14 containers em execução:** 6 Positronic MCPs + 6 Percival MCPs + gateway e broker Nanobot.
- **Working tree:** duas correções não commitadas (`positronic/scripts/positronic-serve-native.py`,
  `positronic/systemd/positronic-broker-native.service`) e a
  [Issue 0023](../issues/closed/0023-f402-cancelled-by-input-drift-and-reboot.md) não rastreada. As correções não
  commitadas são a ordem de arranque da ponte nativa (`Wants`/`After=docker.service` e tratamento de
  `TimeoutExpired` no preflight), aplicadas em 2026-10-22 e validadas por fixture sintético antes da release
  `f7b755da46bd7bfd`.