# Avaliação da release nativa refatorada — eficiência de memória

> **Direção atual.** A [ADR 0057](../decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo. Este relatório avalia a eficiência
> obtida pelo ciclo de refatoração de memória do
> [Plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) e não
> substitui a qualificação instalada do
> [Plano 3](../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md).

- Data: 2026-11-21.
- Objeto avaliado: release nativa `0.1.0-native.35115026bcf3.d07e68e02eff`
  (commit `35115026bcf35c4f460d82e8ab7d929c34ce7ba9`, pacote
  `dd4b87587e544a1f3f2d77cf6699d3314f35493a0df705259ca12d9f87313fa0`),
  instalada em `/home/bill/.local/share/positronic/native/` e em teste pelo
  owner desde 2026-11-21 11:38.
- Controle: release `0.1.0-native.6cfc7456f150.def18ca19587` (pacote
  `b58485fc7afcdaea10e328d642537d99abe1ab52ffe115a7915ba1d48ab28452`),
  anterior ao ciclo de refatoração e ainda instalada no host. É a mesma
  artefato da observação instalada do
  [Plano 2 §8.1](../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md),
  o que torna a comparação instalada de artefato idêntico em vez de
  aproximada.
- Metas do owner: **≤ 1.024 MiB** em uso normal e **≤ 1.536 MiB** em pico,
  sobre `memory.current` total do cgroup do agente, sem descontar
  `inactive_file`.
- Escopo: leitura e medição. Nenhuma instalação, migração, poda do banco
  operacional ou alteração de serviço foi executada; o único serviço tocado
  foi reiniciado após uma falha de boot (§5).

## 1. Resultado principal — instalação real

Medição no cgroup do serviço nativo instalado
(`positronic-broker-native.service`, perfil operacional **com MCPs**, sem
TUI anexada), após ~20 min de execução. Coletor próprio, leitura por
`/sys/fs/cgroup`, cgroup resolvido pela unidade.

| Medida do cgroup | Antes (6cfc7456f150, [Plano 2 §8.3](../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)) | Depois (35115026bcf3) | Δ |
|---|---:|---:|---:|
| `memory.current` | 4.242–4.254 GiB | **436,4–441,7 MiB** | −3,81 GiB (−89,7 %) |
| `anon` | 628–644 MiB | **328,3–331,4 MiB** | −306 MiB (−48 %) |
| `file` | 3.235–3.239 GiB | **99,3 MiB** | −3,14 GiB (−97 %) |
| `kernel` | 392 MiB | **6,1 MiB** | −386 MiB |
| `memory.peak` | 4,313 GiB | **964,7 MiB** | −3,37 GiB (−78,2 %) |
| `memory.events` | `max`=0, `oom`=0, `oom_kill`=0 | `max`=0, `oom`=0, `oom_kill`=0 | — |

Processo servidor na mesma janela: RSS 328,7 MiB (anônimo 268,2 MiB,
arquivo 60,5 MiB), 18 threads, 40 FDs.

Com TUI anexada, a candidata registra
`MemoryCurrent` de 1.005.436.928 B (958,6 MiB) e `MemoryPeak` de
1.322.795.008 B (1,262 GiB) — contra 5,120 MiB de pico e `memory.peak` de
5,368 GiB da pré-refatoração, que **tocou o `memory.max` de 5 GiB** e
registrou 1.582 eventos `max`.

Leitura: a candidata fica abaixo do teto normal (1.024 MiB) no repouso e
abaixo do teto de pico (1.536 MiB) com TUI. O caso de OOM observado em
20/11 — contato com o limite, reclaim forçado de ~1,08 GiB de
`inactive_file` e pico de 5,12 GiB — não se reproduz.

## 2. Comparação pareada em fixture

As medições da §1 são observações de dois instantes distintos (20/11 e
21/11), com
estado de page cache diferente. Para separar o ganho estrutural do ruído,
as duas releases foram executadas em pares, no mesmo harness da fase 0
(`~/.local/state/positronic-f0-ref/bin/`), com cgroup dedicado de 2 GiB e
`memory.max` verificado pela unidade, provider determinístico fora do
cgroup, HOME de fixture isolado, sandbox sem o HOME operacional e banco
representativo (168 sessões, 22.368 mensagens, 94.366 partes, 451.168
eventos; 3.023.077.376 bytes, `quick_check` `ok`).

### 2.1 Resultado

| Medida (mediana de 3 pares) | Controle | Candidata | Δ |
|---|---:|---:|---:|
| `memory.peak` do cgroup | 1.094,5 MiB | **924,2 MiB** | −170,3 MiB (−15,6 %) |
| pico amostrado do percurso | 861,6 MiB | **791,2 MiB** | −70,4 MiB (−8,2 %) |
| maior janela normal | 861,6 MiB | **791,2 MiB** | −70,4 MiB |
| `anon` no pico | 832,3 MiB | **762,6 MiB** | −69,7 MiB |
| `file` no pico | 22,7 MiB | 22,9 MiB | +0,2 MiB (sem diferença) |

Por janela, em `memory.current` máximo (mediana de 3 rodadas, valores em MiB):

| Janela | Controle | Candidata | Δ |
|---|---:|---:|---:|
| repouso ocioso, sem TUI | 296,7 | 315,4 | +18,7 |
| repouso aquecido | 581,3 | 578,4 | −2,9 |
| primeiro turno | 548,6 | 641,3 | +92,7 |
| repouso após cargas de pico | 552,8 | 556,4 | +3,6 |
| TUI anexada | 861,6 | 791,2 | −70,4 |
| repouso pós-detach | 534,1 | 533,5 | −0,6 |

Leitura: o ganho do ciclo **não é uniforme por janela**. Ele se concentra no
pico global e na janela com TUI anexada (−70,4 MiB), enquanto o primeiro turno
aparece 92,7 MiB mais alto na candidata. Essa janela é justamente onde a
variância entre rodadas é maior (a candidata registrou 542,7–667,8 MiB), e o
delta do primeiro turno acompanha o delta de `anon` da mesma forma. O sinal
robusto do conjunto é o `memory.peak` (−15,6 %) e o pico com TUI; o primeiro
turno **não** pode ser declarado como regressão a partir de três rodadas com
variância dessa ordem, mas também **não** pode ser declarado como ganho.

Os tetos do owner (1.024 MiB normal, 1.536 MiB pico) são cumpridos pelos
dois lados neste perímetro; a candidata cumpre com folga maior.

## 3. Atribuição medida do ganho de `file` na instalação

A parcela que dominava a instalação era `file` (3,24 GiB), não `anon`. A
[Plano 2 §8.6](../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
registrou a origem provável: a Location do attach é `/home/bill/.positronic`,
que contém 243.641 arquivos e 18,7 GB, dos quais 99,79 % das entradas e
96,1 % dos bytes estão em `runtime/` — inclusive o próprio banco de 2,9 GB.
O plano deixava a origem **sem isolamento**.

**Experimento de atribuição (2026-11-21).** As duas releases foram executadas
contra um HOME de fixture idêntico, contendo uma cópia real de 3 GB do banco
operacional com as páginas evictadas do cache do host por
`POSIX_FADV_DONTNEED` (evicção por arquivo, sem manipulação global de cache) e
uma árvore interna sintética de 120.000 arquivos sob `runtime/cache/tree`.
O cenário monta a raiz do HOME como Location e faz uma busca nessa raiz — o
que a tela Home da instalação faz. Cgroup dedicado de 5 GiB (igual ao da
unidade instalada), sem MCPs, provider determinístico fora do cgroup.

| Janela | Controle `file` | Candidata `file` | Controle `current` | Candidata `current` |
|---|---:|---:|---:|---:|
| repouso após a partida | 0,4 MiB | 0,4 MiB | 315,9 MiB | 297,4 MiB |
| após montar a raiz do HOME | 0,3 MiB | 0,4 MiB | 312,1 MiB | 292,3 MiB |
| **após buscar na raiz do HOME** | **484,9 MiB** | **0,4 MiB** | **827,1 MiB** | **306,3 MiB** |

`kernel` (slab) na terceira janela: 17,4 MiB no controle contra 2,0 MiB na
candidata. `memory.peak`: 836,2 MiB contra 341,6 MiB. Zero erros de
instrumentação nas duas execuções. As duas releases devolveram **o mesmo
resultado** para a busca (`http` 200, 1 resultado), e a poda não esconde o
arquivo visível da raiz.

**Mecanismo.** A release anterior indexa a árvore interna inteira do HOME
quando ele é uma Location: a leitura dos 120.000 arquivos internos entra no
page cache do cgroup (**+484,9 MiB**), e o slab do kernel acompanha
(+15,4 MiB). A candidata aplica a fase 1 do Plano 8 — poda de `runtime/` e
`logs/` **apenas na raiz do HOME do agente**, antes da descida
([`packages/core/src/filesystem/positronic-home.ts`](../../../packages/core/src/filesystem/positronic-home.ts)),
e desliga o índice FFF nessa raiz em favor do ripgrep com exclusão
([`packages/core/src/filesystem/search.ts:281`](../../../packages/core/src/filesystem/search.ts))
— e por isso **não indexa a árvore interna**: o delta na terceira janela é de
**−484,5 MiB de `file` e −520,8 MiB de total**.

Esse é o mecanismo que explica a queda de `file` de 3,24 GiB para 99,3 MiB
observada na instalação: a árvore real do HOME instalado tem 243.641 arquivos
e 18,7 GB (≈ 2× a árvore da fixture), e a pré-refatoração a indexava por
inteiro. A relação exata entre volume indexado e page cache carregado não foi
quantificada — o que está demonstrado é a **existência e a direção** do
efeito, e ele é suficiente para explicar a ordem de grandeza observada.

O que este experimento **não** demonstra: que toda a diferença de 3,14 GiB
seja atribuível a essa mecanismo. A observação instalada de 20/11 é de outro
dia e de outro estado de cache, e o próprio [Plano 2 §8.4](../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
registrou que ~1,08 GiB dessa parcela saiu por reclaim espontâneo.

## 4. Ledger de eficiência por fase

Indicadores determinísticos medidos por fase, conforme registrados no
[Plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md). São
indicadores de **trabalho evitado e materialização**, não parcelas
somáveis da meta global.

| Fase | Indicador | Antes → depois |
|---|---|---|
| 1 — Poda das árvores internas | indexação da raiz do HOME | `runtime/` e `logs/` dentro do índice → podados antes da descida |
| 2 — Aquisição sob demanda | construções de índice para 3 Locations | 3 → 1 |
| 3 — Listagem leve de sessões | bytes da página de listagem | 12.629.137 → 52.597 B (−99,6 %) |
| | latência da listagem | 311,6 → 211,0 ms |
| | pico da janela da listagem | 407,1 → 328,4 MiB |
| 5 — Bootstrap da TUI | — | sem medição; nenhum ganho demonstrado |
| 6 — Recall do grafo | leituras integrais do grafo por operação | 192 → 1 (documento), 192 → 0 (SQLite) |
| | latência de três recalls | 16.476 → 809 ms |
| | pico de RSS do processo | 395,3 → 249,6 MiB |
| 7 — Fluxo durável paginado | bytes simultâneos no maior lote | 31,5 MiB → 242,3 KiB (−99,3 %) |
| | pico do processo | −30 MB (custo: replay frio 70 → 230 ms) |
| 8 — Leitura V1 na fronteira de compactação | páginas lidas / partes hidratadas (400 mensagens) | 9 → 3 / 401 → 101 |
| | pico / latência da construção | −13 MiB / 22 → 9 ms |
| 9 — Contexto V2 em lotes | coexistência de linhas brutas e mensagens decodificadas (1.000 mensagens) | +48,9 → +0,9 MiB |
| | pico do processo | −38,6 MiB |
| 10 — Diff por arquivo com orçamento | patch materializado (40 e 200 arquivos) | 468× e 98× menor |
| | pico da geração (200 arquivos) | 35,4 → 9,6 MiB |
| 11 — Saída de tools limitada | bytes da prévia devolvida ao modelo | 51.200 → 25.556 B |
| | latência da tool `bash` | 75–84 → 22–27 ms (~3×) |
| 12 — Assinantes de eventos limitados | fila por assinante | 256 eventos / 1 MiB, com overflow explícito |
| 13 — Recursos ociosos | índices e watchers vivos | sem limite → 16 recursos / 2 min |
| 14 — Log durável | volume persistido | 450.629 linhas / 2.301.997.438 B — mantido, sem mudança |

## 5. Achado operacional: corrida de boot da unit nativa

A unit `positronic-broker-native.service` estava **`failed` (`status=78`)** ao
início desta sessão, depois de um reboot do host às 12:01. Diagnóstico: o
preflight em [`positronic/scripts/positronic-serve-native.py`](../../scripts/positronic-serve-native.py)
faz `os.lstat` do socket do executor Docker
(`bridge.socket`) e não espera por ele. O executor criou o socket às 12:01:42;
o preflight da unit o verificou às 12:01:40 e falhou. Com
`RestartPreventExitStatus=78`, a unit **não** é reiniciada automaticamente:
o agente fica fora até um `start` manual.

O serviço foi restaurado com `systemctl --user start` e opera saudável na
release candidata (`{"healthy":true,"version":"0.1.0-native.35115026bcf3.d07e68e02eff"}`).

Este não é um regresso do ciclo de refatoração: a mesma falha ocorreu em
20/11 21:29 com a release anterior, e já é registrada como pendência do
[Plano 3](../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) ("a ordem
de boot da unit nativa em relação ao executor permanece pendente"). A
correção mínima é esperar pelo socket do executor no preflight ou declarar
dependência de ordenação na unit.

## 6. Revisão de código

Revisão por leitura dos 17 commits de implementação do ciclo (de
`df7415ef45` a `09b0074c10`), contra o estado do código no `HEAD`. **Nenhum
bloqueador foi encontrado.** Em particular, não foi encontrada regressão de
correção no cursor/ordem do evento durável (o cursor avança com o evento
entregue, o sinal é registrado antes da primeira leitura, sem lacuna nem
duplicata), na equivalência da fronteira de compactação da fase 8, nem na
projeção leve da fase 3.

### Achados maiores

1. **O feed SSE global não tem limite de bytes.**
   [`packages/server/src/handlers/event.ts:10,35`](../../../packages/server/src/handlers/event.ts)
   usa `EventV2.allBounded(events, 256)`, que é `Queue.dropping(256)` — uma
   contagem, sem orçamento de bytes
   ([`packages/core/src/event.ts:240-252`](../../../packages/core/src/event.ts)).
   A afirmação da fase 12 ("256 eventos e 1 MiB por assinante") vale para o
   feed por Location
   ([`packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts:19-20`](../../../packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts)),
   não para o global, que pode acumular 256 eventos de tamanho arbitrário.
   *Correção mínima:* orçamento de bytes em `allBounded` ou reuso de
   `makeSubscriberQueue`.

2. **Retenção não limitada no caminho de `run` da CLI.**
   [`packages/opencode/src/cli/cmd/run/event-stream.ts:14-15`](../../../packages/opencode/src/cli/cmd/run/event-stream.ts)
   mantém `seen` e `snapshot` durante toda a execução, com uma entrada por
   evento distinto e valor `JSON.stringify` completo do payload em cada uma.
   É retenção sem limite introduzida na cabeça sem cabeça do agente, na
   direção oposta ao objetivo do ciclo.
   *Correção mínima:* guardar id + hash, ou limitar por LRU.

### Achados menores

3. `Preview` retém o bloco inteiro: o recorte da cauda é uma *view* sobre uma
   cópia de tamanho total
   ([`packages/core/src/tool-output-store.ts:153-158`](../../../packages/core/src/tool-output-store.ts));
   o pico é 2× o bloco.
4. Falha silenciosa na leitura de blob: o erro de `git cat-file --batch` é
   engolido e o blob ausente vira `""`, o que faz o patch mostrar o arquivo
   inteiro como adicionado/removido
   ([`packages/opencode/src/snapshot/index.ts:796`](../../../packages/opencode/src/snapshot/index.ts)).
5. A exceção de evento oversized é registrada só em parte: quando o evento
   grande segue outro não-grande, o `break` do orçamento o descarta antes de
   chegar a `selected` e nenhum aviso é emitido
   ([`packages/core/src/event.ts:117-120`](../../../packages/core/src/event.ts)).
6. `MessageV2.children` widen the filter and adds an unindexed scan
   ([`packages/opencode/src/session/message-v2.ts:552-563`](../../../packages/opencode/src/session/message-v2.ts)):
   a consulta passa a usar `json_extract(data, '$.parentID')` sobre uma coluna
   JSON sem índice.
7. `diffFull` não tem limite no resultado: o orçamento de 4 MiB limita o lote
   de leitura, mas todos os patches por arquivo permanecem em `results`
   ([`packages/opencode/src/snapshot/index.ts:879-897`](../../../packages/opencode/src/snapshot/index.ts)).
8. O fechamento do watcher pode bloquear: um `subscribe()` que nunca resolve
   segura o `Scope.close`
   ([`packages/core/src/filesystem/watcher.ts:102`](../../../packages/core/src/filesystem/watcher.ts)).
9. Comentário divergente: a coluna `revert` continua na projeção e é lida por
   `fromRow`
   ([`packages/core/src/session/info.ts:14-18`](../../../packages/core/src/session/info.ts)).
10. A TUI passou a carregar 15 mensagens por fonte em vez de 100
    ([`packages/tui/src/context/sync.tsx:1174-1223`](../../../packages/tui/src/context/sync.tsx)).

### Afirmações verificadas no código

| Afirmação do plano | Onde |
|---|---|
| 256 linhas / 256 KiB por página de agregado | `packages/core/src/event.ts:64,67` |
| 256 eventos / 1 MiB por assinante (feed por Location) | `packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts:19-20` |
| 50 KiB texto / 64 KiB estruturado / 5 MiB anexo / 8 MiB guardado | `packages/core/src/tool-output-store.ts:14-17` |
| 16 recursos ociosos / TTL de 2 minutos | `packages/core/src/filesystem/idle-resources.ts:107` |
| 4 MiB por lote / 1 MiB por arquivo / 8 MiB no detalhe | `packages/opencode/src/snapshot/index.ts:36-45` |
| Filtro de tipos de evento na origem | `packages/core/src/session.ts:489-493` |

### Correções dos achados maiores (2026-11-21)

Os achados 1 e 2 foram corrigidos depois desta avaliação. O registro
técnico é a seção "Achados da revisão e correções — 2026-11-21" do
[Plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md); aqui
registra-se apenas o efeito sobre a leitura deste relatório.

A correção do achado 1 não altera nenhum número das §1 e §2: o feed
global só acumula quando o assinante para de ler, e a medição é do cgroup
do agente. A correção do achado 2 vive no processo do `run` da CLI, fora
do cgroup medido.

A verificação por leitura do código corrigiu a atribuição de consumidores
que circulou na discussão: o `run` da CLI e o Slack consomem o feed por
Location (`/event`), que já tinha teto de eventos e de bytes desde a fase
12; o aplicativo desktop consome o feed global do servidor V2 (`/api/event`)
no modo V2. O barramento global legado (`/global/event`) permanece sem
teto de eventos nem de bytes e está registrado como pendência aberta no
Plano 8.

## 7. Limites desta avaliação

- A §1 compara dois dias e dois estados de cache. A parcela `file` é page
  cache reclamável; a diferença de `anon` (≈ −306 MiB) é o sinal do
  processo, e a diferença de `file` é estrutural — o mecanismo está medido
  na §3 —, mas a decomposição exata por fase na instalação **não** foi
  isolada.
- A §2 é medida de fixture, sem MCPs, com HOME e banco próprios. Ela não
  substitui a qualificação da instalação nem estende o percurso a
  execução prolongada.
- O item de fechamento "estender a referência ao perfil de retenção antes de
  declarar a meta" **continua aberto**: as janelas observadas aqui cobrem
  minutos, não horas de operação contínua. A observação de patamar
  pós-repouso entre ciclos não foi reproduzida nesta avaliação.
- Na §2, a janela do primeiro turno aparece 92,7 MiB mais alta na candidata,
  dentro da variação observada (542,7–667,8 MiB). Com três rodadas isso não
  separa sinal de ruído, em nenhuma das direções.
- A atribuição causal do OOM instalado e a identificação de retentores JS
  vivos permanecem sem explicação (fase 4 do Plano 8). O mecanismo medido na
  §3 explica a parcela `file`; ele não explica o `anon` de 3,85 GiB do caso
  Docker histórico nem o caso de 20/11 completo.
- A fase 14 manteve o log durável: os 2,3 GB de payload persistido
  continuam no banco, e a parcela `file` da instalação (99,3 MiB agora)
  pode voltar a crescer com o tempo de execução.
- Nenhum ganho foi atribuído à fase 11 com base em RSS: a escala de 512 KiB
  não separa o sinal do ruído do runtime.
- A revisão de código foi feita por leitura. Nenhuma suíte, build ou smoke
  foi executado nesta avaliação, para não interferir na instalação em uso.

## 8. Rastreabilidade

| Item | Resultado / evidência | Encaminhamento |
|---|---|---|
| Medição instalada da candidata | `~/.local/state/positronic-eval/records/installed-candidate.jsonl` (71 amostras, 141 s) | — |
| Comparação pareada em fixture (3 pares) | `~/.local/state/positronic-eval/records/pair-*/` (`report.json`, `samples.jsonl`, `events.jsonl`, `scope.json`, `server.log`) | — |
| Experimento de atribuição de `file` | `~/.local/state/positronic-eval/records/attr2-{control,candidate}/` | — |
| Snapshot congelado do banco | `~/.local/state/positronic-eval/source/opencode-positronic-oci.db` | — |
| Harness reutilizado | `~/.local/state/positronic-f0-ref/bin/` (fase 0), copiado para `~/.local/state/positronic-eval/bin/` | — |
| Base da observação anterior | [Plano 2 §8.3](../plans/closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | — |
| Ganho por fase | [Plano 8](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) | — |
| Correção da corrida de boot | [Plano 3](../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) | ordem de boot da unit nativa |
| Achados da revisão de código | §6 | correção dos dois achados maiores antes da qualificação final |

Nenhuma mensagem, token ou conteúdo privado foi gravado nas evidências.
