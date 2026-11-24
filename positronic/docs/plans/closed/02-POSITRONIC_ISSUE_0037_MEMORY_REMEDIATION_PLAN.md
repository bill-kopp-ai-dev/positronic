# Plano 2 — Diagnóstico de memória do servidor nativo (0037)

> **Encerramento administrativo — 2026-11-24:** encerrado por decisão explícita do operador Bill Kopp. Este registro arquivado preserva resultados, critérios não atendidos e limites; o encerramento não afirma conclusão técnica nem qualificação que não tenha sido demonstrada.

Este plano preserva o diagnóstico e as medições. A execução da refatoração
está no [Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

**Status** — Candidata funcional disponível no checkout. M0 concluído em
2026-11-18: artefato nativo `0.1.0-native.173d68728c14.4c2af80a291d` (fonte
limpa) e fixture privada em execução direta com provider determinístico
(resultado em §2, M0). M1 concluído em 2026-11-18: baseline, busca FFF ×
ripgrep, runners V1/V2, ciclos repetidos, decaimento e TUI medidos na
fixture (resultado em §2, M1) — sem crescimento ilimitado por ciclo na
escala sintética; fatores de escala real permanecem como hipóteses abertas.
M2 concluído em 2026-11-18 sem alteração de código: carga nativa estável na
escala da fixture; alcance dos ensaios, hipóteses abertas e justificativa
registrados (resultado em §2, M2). M3 concluído em 2026-11-18: qualificação
por endurance (Q1) e pressão controlada (Q2) no artefato M0 com cgroup,
perfil efetivo definido e **orçamento de memória fixado pelo owner em
`MemoryMax=5G` sem swap** (crescimento futuro e interface gráfica;
resultado em §2, M3); evidência a
reutilizar no Plano 3. **Observação instalada em 2026-11-19/20 (resultado em
§8):** linha de base da máquina com o agente parado, coleta contínua de 10 s
com o release nativo instalado e **a abertura da TUI tocou o limite de 5 GiB
do cgroup** (`memory.peak` = limite + 4 KiB, `memory.events.max` = 1.582,
`oom`=0, `oom_kill`=0, turno de prompt concluído com sucesso). `file` foi a
maior parcela do aumento; a origem desse cache não foi isolada. As leituras
de SQLite e as varreduras da Location do HOME são hipóteses distintas.
**Essa evidência não explica o OOM de 17/11**, cujo
perfil é anônimo (4,45–4,74 GiB de RSS anônimo na vítima). Remediação
proposta mas **não testada**; a origem da memória acumulada nos OOMs
históricos segue indeterminada.
[Issue 0037](../../issues/closed/0037-server-oom-leaves-launcher-connection-refused.md)

## 1. Base da investigação

O Plano 1 concluiu E0–E4 e E6 em fixtures com Bun 1.4.4. A revisão
`7392cde2d0` contém as correções funcionais e `82f88e1446` consolida o
registro, os ADRs e o catálogo. Os dois commits têm as mesmas fontes em
`packages/`, scripts, testes de release e lockfile. Reutilizar os resultados
funcionais nos cenários cobertos em E6 e verificar os fluxos afetados por
qualquer correção de memória. E5 e E7 foram transferidas ao Plano 3, que
cobre launcher, supervisão, recuperação e qualificação instalada.
[Plano 1, E6](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md#e6--consolidar-regressões-e-preparar-candidata) ·
[Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md)

Os OOMs Docker ocorreram sob limite de 5 GiB e sem swap no cgroup, com
memória anônima dominante no processo servidor. `docker-buildx` e
`fff-scan` encontraram o limite em ocorrências distintas. A série também
capturou um OOM após sair da TUI, com atividade de CPU ainda presente no
servidor. Os gatilhos e a persistência V1 observada orientam a escolha das
cargas. O limite histórico pode ser usado em um ensaio controlado de
pressão e o orçamento do alvo nativo será definido com medições próprias.
[Observação operacional, §7](#7-observação-operacional-de-0037--2026-11-17) ·
[Relatório consolidado](../../reports/POSITRONIC_ISSUE_0037_MEMORY_OBSERVATION_2026-11-17.md) ·
[ADR 0057](../../decisions/0057-native-agent-runtime.md)

### Caminhos confirmados no checkout

- **Busca e Locations.** O FFF está fixado em 0.9.4. A busca usa a raiz da
  Location, desativa cache mmap e indexação de conteúdo e registra
  `destroy()` no finalizador. O mapa tem TTL ocioso de 60 minutos e há
  caminhos que instanciam mapas de serviços distintos. Correlacionar mapa,
  Location e indexador antes de interpretar inicializações repetidas.
  `OPENCODE_DISABLE_FFF=1` seleciona ripgrep, que também mantém uma lista
  em memória e usa limites diferentes conforme a Location.
  [Busca](../../../../packages/core/src/filesystem/search.ts) ·
  [Mapa](../../../../packages/core/src/location-services.ts) ·
  [Composição HTTP](../../../../packages/opencode/src/server/routes/instance/httpapi/server.ts)
- **Runner e diffs V1.** `filterCompactedEffect` carrega todas as páginas
  legadas com suas partes antes do filtro. O resumo também lê o histórico
  antes de selecionar o turno. O snapshot lê blobs e monta patches com
  contexto integral. A amplificação em disco de §7.10 dá escala ao ensaio.
  [Prompt](../../../../packages/opencode/src/session/prompt.ts) ·
  [Histórico legado](../../../../packages/opencode/src/session/message-v2.ts) ·
  [Resumo](../../../../packages/opencode/src/session/summary.ts) ·
  [Snapshot](../../../../packages/opencode/src/snapshot/index.ts)
- **Carga V2 e TUI após o Plano 1.** O envio de prompt da Home usa a admissão
  durável V2, e o título local dispensa uma chamada adicional de modelo. Na
  hidratação inicial do Chat, o sync solicita até 100 mensagens por
  superfície HTTP e mantém as 100 mais recentes após reconciliá-las. Confirmar
  no ensaio que a resposta V2 contém as mensagens esperadas, pois o sync
  pode marcar a sessão sincronizada mesmo com falha nessa consulta. Medir
  reabertura e execução de turnos separadamente. O runner V2 materializa
  sua própria janela de contexto, com regras de compactação e época.
  [Envio](../../../../packages/tui/src/component/prompt/index.tsx) ·
  [Sync](../../../../packages/tui/src/context/sync.tsx) ·
  [Histórico V2](../../../../packages/core/src/session/history.ts) ·
  [Runner V2](../../../../packages/core/src/session/runner/llm.ts)
- **SSE e estado de instância.** O handler por Location usa fila ilimitada,
  filtra após enfileirar e registra um finalizador de unsubscribe.
  `InstanceState` usa cache de capacidade ilimitada com invalidação
  explícita por diretório. Investigar profundidade da fila, listeners e
  escopos vivos se o crescimento acompanhar attach, cliente lento ou
  alternância de projetos.
  [SSE](../../../../packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts) ·
  [InstanceState](../../../../packages/opencode/src/effect/instance-state.ts)

## 2. Medição e isolamento

### M0 — Preparar o processo nativo

- [x] Usar a preparação antecipada do Plano 3 para produzir um artefato
  Linux x64 com `positronic-native-build.py`, fonte limpa, lockfile e Bun 1.4.2
  fixado pelo script. Registrar commit, digest das fontes e do binário, versão,
  Bun, host e dependências. Conferir o canal efetivo e o banco usado pela fixture,
  pois o build atual passa `OPENCODE_CHANNEL=positronic-oci`. Se uma sondagem
  usar código-fonte ou build instrumentado, registrar sua identidade e confirmar
  o resultado relevante no artefato compilado.
  [Build nativo](../../../scripts/positronic-native-build.py) ·
  [Seleção do banco](../../../../packages/core/src/database/database.ts)
- [x] Executar o binário diretamente com `opencode serve` autenticado em
  loopback, porta própria e HOME do usuário, `POSITRONIC_HOME`, projetos,
  XDG, temporários, configuração e banco exclusivos da fixture. Começar com
  provider local determinístico, credencial de teste e repositórios
  sintéticos, sem MCP Docker configurado ou registros de execução pendentes.
  Confirmar versão servida, PID, lock e paths efetivos. Esse caminho permite
  iniciar a medição enquanto o Plano 3 trata o preflight obrigatório de Engine
  no wrapper atual. O smoke histórico `native-smoke.py` verifica configuração
  da capability Memory em um artefato OCI extraído. O smoke de attach exercita
  PTY e MCP Docker e oferece referência para a etapa de integração.
  [Servidor](../../../../packages/opencode/src/cli/cmd/serve.ts) ·
  [Wrapper](../../../scripts/positronic-serve-native.py) ·
  [Smoke de configuração](../../../tests/native-smoke.py) ·
  [Smoke de attach](../../../tests/native-attach-smoke.py) ·
  [Provider HTTP de fixture](../../../../packages/opencode/test/session/llm.test.ts)

**Resultado M0 — 2026-11-18.** Artefato
`/tmp/opencode/positronic-native-20261118T190931Z` (registro completo em
`release/build.json` e `build-record.json`): commit `173d68728c14db0e2411b1723fd77fff871235ad`,
árvore `4c2af80a291d…`, fonte limpa (`dirty: false`), versão
`0.1.0-native.173d68728c14.4c2af80a291d`, Bun 1.4.2
(`~/.bun/install/cache/bun-linux-x64-baseline-v1.4.2`), binário
`sha256 e0fcfa442cfb…`, host `omarchy-main` (kernel 7.2.15-1-omarchy, x86_64,
git 2.56.0, Python 3.14.8). Canal efetivo conferido: `positronic-oci` embutido
em compile-time pelo script; banco efetivo da fixture
`home/runtime/data/opencode/opencode-positronic-oci.db` (nome derivado do canal,
XDG exclusivo da fixture). Sem sondagem instrumentada — resultados confirmados
no artefato compilado.

Servidor executado e confirmado em execução direta (`bin/serve.sh` da
fixture, wrapper com preflight de Engine não usado nesta etapa): PID 1312099,
cwd `/home/bill`, saúde
`{"healthy":true,"version":"0.1.0-native.173d68728c14.4c2af80a291d"}`,
autenticação exigida (401 sem credencial), lock
`home/runtime/serve.lock/owner.json` com PID/boot correspondentes, porta
14741. Encerrado após a verificação: M1 relança com `bin/serve.sh` e coleta
desde o início, conforme exigido para o baseline. Fixture privada
`~/.local/state/positronic-m0-fixture` (0700): `POSITRONIC_HOME`,
`POSITRONIC_PROJECTS` (repos sintéticos `alpha`/`beta`), XDG, `TMPDIR`,
`OPENCODE_CONFIG` e banco exclusivos; provider determinístico local
`bin/llm-stub.py` (OpenAI-compatível, 127.0.0.1:14742, modelo `fixture-mini`,
credencial de teste); sem MCP Docker configurado e sem `mcp/executions`.
Identidade e evidência agregadas em `records/identity.json` (sem credenciais).
Limites: `/tmp` não garante o artefato após reboot — o build é reproduzível a
partir do commit limpo; a fixture sobrevive em `~/.local/state`.

### M1 — Medir baseline e distinguir mecanismos

- [x] Coletar desde o lançamento e anotar readiness, repouso inicial,
  attach, abertura/troca de projeto, turnos, compactação, saída da TUI e
  repouso posterior. Confirmar fim dos turnos e acompanhar atividade de
  fundo. Usar processo novo e o mesmo estado inicial de fixture por
  comparação. Registrar escala da árvore, volume do histórico, ordem de
  aquecimento dos caches, configuração e limites. Repetir ciclos equivalentes
  para distinguir aquecimento, pico
  transitório e aumento sustentado do patamar após a carga.
- [x] Medir RSS, RSS anônimo, PSS quando útil, CPU, threads e FDs do servidor,
  filhos e TUI. Quando houver cgroup dedicado, registrar `memory.current`,
  pico, anônima, arquivo, slab, swap, PSI e deltas de `memory.events`.
  Registrar limites efetivos, memória disponível no host e o consumo de
  auxiliares em cgroups próprios quando o perfil os incluir. Medir heap JS
  com amostragem leve se houver crescimento e correlacionar com o RSS.
  Reservar perfis pesados e snapshots de heap para fixture sintética com
  margem, em ensaio separado da comparação de picos. Manter os artefatos da
  coleta privados e registrar no plano medidas agregadas, sem payloads ou
  credenciais.
- [x] Começar com busca sem inferência, na mesma árvore e com a mesma
  sequência de attach, busca, alterações de arquivos e desconexão. Comparar
  FFF padrão com `OPENCODE_DISABLE_FFF=1` em processos novos, confirmando
  o backend efetivo e que ambos exercitaram a carga. Variar separadamente a
  cardinalidade das Locations e observar scans, threads e descarte por
  mapa/Location. Amostrar depois do detach e, se a hipótese exigir,
  até a expiração ociosa ou o descarte explícito do escopo.
- [x] Em um cenário separado e com poucas Locations, executar o runner V1
  pelo endpoint legado e confirmar a persistência V1. Variar tamanho do
  histórico e, em pares distintos, tamanho dos diffs ou snapshots
  habilitados/desabilitados. Marcar compactação e medir linhas/bytes
  hidratados, bytes de tools e diffs serializados, tempo e memória por
  turno. Executar uma carga V2 pelo endpoint de admissão durável, confirmar
  `session_input` e `session_message` e medir também a reabertura na TUI.
  Usar o mesmo provider local e trabalho equivalente quando comparar
  os runners, registrando as diferenças de histórico e projeção.
  [Prompt legado](../../../../packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts) ·
  [Prompt V2](../../../../packages/protocol/src/groups/session.ts)
- [x] Se os sinais apontarem para SSE, comparar um leitor normal com
  cliente lento e verificar a liberação da fila e do listener no detach.
  Se apontarem para MCP, introduzir MCP descartável em ensaio separado, com
  Engine identificado. Observar reconexão limitada e devolução de recursos
  nos escopos global e de projeto, medindo clientes Docker e containers
  MCP separadamente. *(Não disparados: attach/detach SSE sem retenção
  e ausência de MCP na fixture — ver Resultado M1.)*
- [x] Se uma hipótese histórica material pedir um contraste OCI, usar
  artefato identificado e HOME sintético. Registrar a equivalência
  efetivamente demonstrada com a imagem histórica, cujo build record
  exato faltou em §7.10. *(Não disparado: nenhuma hipótese histórica se
  materializou na escala da fixture nativa — ver Resultado M1.)*

**Resultado M1 — 2026-11-18.** Artefato do M0, executado direto sem cgroup
dedicado (coleta por `/proc`; host com ~11 GiB disponíveis; sem
`memory.current`/PSI de cgroup). Harness privado da fixture:
`bin/m1-collect.py` (RSS, anônima via `smaps_rollup`, PSS, threads, FDs,
ticks de CPU, filhos; este kernel não emite `RssAnon` no rollup — usa-se
`Anonymous:`), `bin/m1-driver.py` (cenários), `bin/m1-report.py`
(agregação). Evidência bruta em `records/m1/{A1,A2,B1,B2,C1,D1,E1}/`
(amostras 2–5 s, eventos por fase, logs; sem payloads nem credenciais).
Banco imaculado snapshotado em `records/m1/db-pristine/` e restaurado antes
de cada corrida A/B. Correções de fixture durante M1 (sem instrumentação do
artefato): stub estendido para `/v1/responses` (stream e não-stream — o
provider `openai` embutido sempre usa a Responses API) e para respostas com
padding determinístico `PAD:N`; `config/opencode.json` ajustado para
`openai/fixture-mini` (prefixo de provider obrigatório); descoberta: o
endpoint `/api/session/:id/wait` é stub não implementado nesta build
(sempre 503 — dreno V2 confirmado via `/api/session/active` + `/history`).

- **Baseline e repouso.** Sete processos novos, readiness ~1,5 s em todos.
  Repouso inicial reproduzível: RSS 397–406 MiB, anônima 288–292 MiB,
  14–18 threads, 17–31 FDs. CPU de fundo em repouso ~0,019 núcleo.
- **Busca FFF × ripgrep (A1/B1/A2/B2, duplicata com mesmo estado inicial).**
  Sequência idêntica: attach SSE, abertura de projeto, 5 buscas com churn de
  150 arquivos (criar/modificar/apagar entre buscas), segundo projeto,
  attach TUI 45 s, detach, busca final. Sem diferença mensurável de RSS,
  latência (7–11 ms) ou threads entre FFF e `OPENCODE_DISABLE_FFF=1` na
  escala da árvore sintética; ambos exercitaram a carga (resultados 0/10
  conforme fase). Nenhum crescimento retido pelo caminho de busca.
- **Cardinalidade de Locations (D1).** Abertura sequencial de 8 Locations
  extras (10 no total): pico transitório ~+90 MiB, liberado; sem degrau
  retido por mapa/Location.
- **Runner V1 (C1).** Persistência V1 confirmada (`message` 26 / `part` 52,
  banco ~364 KiB). Primeiro turno com provider: salto único de
  ~400→827 MiB (anônima +~420 MiB) — aquecimento one-time (SDK de provider,
  agentes, system prompt). Turnos 2–12 (incl. 4× padding de 120 KiB,
  histórico variado 12→24 mensagens): sem crescimento por turno (~0,1 s cada);
  hidratação integral do histórico 3–6 ms. Compactação (`/summarize`):
  sem efeito mensurável (0,06 s). Patamar pós-turnos ~+230 MiB sobre o
  idle, sustentado ≥60 s.
- **Runner V2 (C1/D1).** Admissão durável confirmada (`session_input` 3 /
  `session_message` 3 na fixture); drenos concluídos (histórico 3→5→7
  entradas). Inicialização do runner V2 soma-se ao mesmo patamar (~+217 MiB
  transitório), sem degrau retido separado.
- **Ciclos repetidos (D1).** Segundo ciclo equivalente (novas sessões V1 e
  V2, padding 80 KiB) após 10 Locations: pico 726 MiB, patamar final
  ~672 MiB — **sem trava adicional**; o degrau dominante é o primeiro
  aquecimento de atividade de provider, reutilizado pelos ciclos seguintes.
- **Decaimento (E1).** Após 2 turnos, 8 min de repouso: 521→510 MiB e
  estável nos últimos 5 min; sem retorno ao idle (~400 MiB), sem crescimento,
  CPU de fundo constante (~0,019 núcleo). O patamar é sustentado, mas
  limitado.
- **TUI (A/B).** Attach via `opencode attach` (tmux) eleva o servidor
  +80–180 MiB (sync/hidratação) e retorna ao degrau parcialmente retido
  após detach — consistente com a observação histórica. Processo TUI medido
  pequeno (~16 MiB no PID casado, subárvore ~48 MiB; ressalva de árvore de
  processos). FDs e threads do servidor normalizam após detach.
- **Não disparados.** SSE (attach/detach sem retenção — leitor lento não se
  justificou), MCP (ausente na fixture; sem sinal), contraste OCI (nenhuma
  hipótese histórica se materializou), heap JS (sem crescimento
  ilimitado; perfil pesado reservado ao M2 conforme o plano).

**Leitura para a 0037.** Na escala da fixture, os mecanismos se separam em:
(a) aquecimento one-time grande no primeiro uso de provider; (b) patamar
sustentado porém limitado (~+110–280 MiB) após atividade, com decaimento
parcial; (c) picos transitórios que liberam (busca, Locations, hidratação).
Nenhum crescimento ilimitado por ciclo foi reproduzido — os GiB anônimos do
histórico exigem fatores ausentes aqui (árvores reais indexadas pelo FFF,
clientes MCP Docker, streams de provider reais, volumes de eventos de MBs,
uptime longo). Hipóteses que permanecem abertas para M2/M3: retenção por
escala real de indexação/busca, retenção com MCP Docker ativo, e
acúmulo por uptime prolongado com churn real.

### M2 — Corrigir o comportamento demonstrado

- [x] Quando a medição demonstrar crescimento ou pressão relevante, confirmar
  a operação e o mecanismo com uma reprodução ou perfil dirigido. Aplicar
  a menor correção que explique a melhora sob carga equivalente, preservando
  dados, compactação, ordem/paginação, isolamento por Location e efeitos
  duráveis conforme o caminho afetado. Só promover mudança de backend,
  limites ou configuração se os dados sustentarem sua eficácia. Se a carga
  nativa ficar estável, registrar o alcance dos ensaios, as hipóteses ainda
  abertas e a justificativa para avançar à qualificação sem alteração de código.

**Resultado M2 — 2026-11-18.** A medição M1 não demonstrou crescimento
ilimitado nem pressão relevante na escala da fixture; aplicou-se o ramo do
próprio item para carga nativa estável, sem alteração de código. A decisão
de não escalar a carga sintética nesta etapa é do próprio plano: o item
condiciona correção a crescimento demonstrado, e nenhum ensaio M1 o
reproduziu.

- **Alcance dos ensaios.** Artefato M0 em processos novos, coleta desde o
  lançamento e mesmo estado inicial de banco por comparação: baseline idle
  (7 processos, RSS 397–406 MiB), busca FFF × `OPENCODE_DISABLE_FFF=1`
  (2 pares A/B, churn de 150 arquivos, latências 7–11 ms), cardinalidade
  de Locations (10), runner V1 (12 turnos, padding 120 KiB, hidratação de
  24 mensagens, `/summarize`), runner V2 (admissão e drenos confirmados),
  ciclos repetidos (2º ciclo reusa o patamar) e decaimento de 8 min.
  Comportamentos demonstrados: (a) aquecimento one-time no primeiro uso de
  provider (+~420 MiB anônima), (b) patamar sustentado porém limitado
  (~+110–280 MiB) com decaimento parcial, (c) picos transitórios que
  liberam (busca, Locations, hidratação) e (d) degrau de attach TUI
  (+80–180 MiB) parcialmente retido após detach.
- **Candidatos de código (§7.10) não materializados.** Indexação FFF por
  Location, materialização/amplificação do histórico V1, fila SSE e cache
  `InstanceState` seguem sem retenção mensurável na escala exercida; os
  gatilhos SSE lento, MCP Docker e contraste OCI do M1 não foram disparados
  (sem sinal na fixture). Nenhum dado sustenta troca de backend, limites
  ou configuração — o item veda promovê-los sem eficácia demonstrada, e
  uma correção sem retentor reproduzido seria especulativa, com risco aos
  contratos preservados (dados, compactação, ordem/paginação, isolamento
  por Location, efeitos duráveis).
- **Hipóteses abertas (fatores ausentes na escala sintética).** Árvores
  reais indexadas pelo FFF (volume e overlap de scans), clientes MCP Docker
  ativos (12 clientes e reconexões), streams reais de provider, volumes de
  eventos de MBs (histórico: 36,6 MB de `message.updated.1` em uma sessão)
  e uptime longo com churn real.
- **Justificativa e gatilhos de retorno.** Avança-se ao M3 sem alteração de
  código: a qualificação e a verificação instalada expõem o perfil real com
  melhor custo/benefício que escalar a síntese (árvore FFF de milhares de
  arquivos, histórico V1 de MBs), considerada e postergada. Com a pressão
  registrada na §8, o seguimento nativo de M2/M3 em escala representativa
  foi transferido ao [Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md):
  nova referência sem MCP, refatoração e investigação pontual se a carga
  ainda exceder as metas ou mostrar crescimento sustentado. M2/M3 ficam
  preservadas como evidência histórica, sem nova execução neste plano.

### M3 — Qualificar memória e entregar a evidência ao Plano 3

- [x] Repetir a carga relevante com estado inicial, limites e coleta
  equivalentes. Registrar pico, patamar após repouso, tendência entre ciclos,
  pressão, OOMs e consumo agregado dos processos e auxiliares. Definir a
  margem necessária para o host e o perfil efetivo em função do observado,
  incluindo TUI e MCPs quando previstos. Dimensionar a observação pela
  duração da carga, comportamento após detach, tendência e risco residual.
  Repetir em janela maior quando os dados ainda deixarem crescimento em
  aberto. Verificar as regressões pertinentes ao delta, reutilizando E6.
- [x] Registrar neste plano ambiente, identidade, configuração, marcações da
  carga, medidas, reprodução, correções, testes e limites do diagnóstico.
  Reutilizar no Plano 3 a evidência do mesmo artefato e perfil. Se a
  configuração de serviço, cgroup ou integração MCP mudar materialmente,
  medir o efeito desse delta no perfil final. A qualificação de memória em
  fixture pode preceder a verificação instalada da issue.

**Resultado M3 — 2026-11-18.** Dois ensaios no artefato M0
(`0.1.0-native.173d68728c14.4c2af80a291d`), processos novos, banco
imaculado restaurado antes de cada um, coleta desde o lançamento. Harness:
`bin/m3-driver.py` (cenários `qualify`/`pressure`, servidor em scope
systemd com `MemoryMax`/`MemorySwapMax=0`, stub e coletor gerenciados pelo
driver), `bin/m3-collect.py` (medidas do M1 + cgroup v2 —
`memory.current`, `memory.stat`, `memory.events`, PSI — + TUI e stub),
`bin/m3-report.py`. Correção de harness (sem instrumentação do artefato): o
primeiro request ao servidor recém-iniciado pode bloquear além do timeout
do cliente; o `wait_health` do M3 trata qualquer exceção como retryável.
Evidência bruta em `records/m3/{Q1,Q2}/` (amostras 5 s, eventos, logs).

- **Q1 — endurance, 60 min, `MemoryMax=4G` sem swap.** Baseline idle médio
  308 MiB RSS (média de 9 min; M1 media 397–406 MiB em janelas de 45–60 s —
  faixa reproduzível de baseline 0,3–0,4 GiB). Três ciclos combinados
  (turnos V1 com PAD 120 KiB, drenos V2, churn FFF de 150 arquivos,
  attach TUI 60 s, repouso 5 min; ciclo 2 com 8 Locations extras, 10 no
  total). Picos de RSS por ciclo: 606 / **884** / 575 MiB — ciclo 3 abaixo
  do ciclo 1, sem trava entre ciclos. Cgroup: `memory.current` pico 805 MiB;
  `memory.events` zerado (`max`/`oom`/`oom_kill`) e PSI zero em todo o
  ensaio; decaimento de 30 min estabilizou em ~510 MiB (524→512, CPU de
  fundo 0,011 núcleo). Persistência consistente (`session_input` 6 /
  `session_message` 6 / `message` 38 / `part` 76; banco 524 KiB).
- **Correção da medida de TUI.** O processo de attach (`opencode attach`)
  atinge **~370 MiB em ~5 s e se sustenta enquanto anexado** (o casamento do
  M1 pegava apenas wrappers, ~16–48 MiB — a ressalva da árvore se
  confirmou). O degrau de servidor durante attach (+80–180 MiB) é aditivo a
  esse ~0,4 GiB do cliente TUI.
- **Q2 — pressão controlada, 14 min, `MemoryMax=2G` sem swap.** Um ciclo
  combinado completo (turnos, drenos, churn, attach TUI) executado normal
  sob o limite: `memory.current` pico 537 MiB carregados, `memory.events`
  zerado, patamar final ~455–493 MiB. O orçamento de 2 GiB passou com folga
  ≥2,2× sobre o pior pico medido do servidor.
- **Perfil efetivo e margem para o alvo nativo.** Servidor: idle 0,3–0,4
  GiB, patamar de atividade 0,5–0,9 GiB, envelope medido 0,9 GiB (pico RSS
  884 / carregado 805 MiB). TUI: ~0,4 GiB anexada (orçamento separado).
  MCP Docker: ausente na fixture; referência histórica de 12 clientes ≈
  84 MiB anônimos, containers em cgroups próprios. Pior envelope combinado
  medido ≈ 1,4 GiB. Base de medição: 2 GiB se qualificaram no Q2 e 2,5 GiB
  dariam folga ≥1,8× sobre o envelope. **Decisão do owner (2026-11-18):
  fixar `MemoryMax=5G` sem swap para o serviço do servidor** — folga ampla
  por decisão, para crescimento da aplicação e interface gráfica futura;
  TUI com orçamento próprio (referência 1 GiB); MCPs em cgroups próprios.
  Uplift se a verificação instalada (Plano 3) materializar as hipóteses
  abertas (escala real FFF, clientes MCP, uptime longo).
- **Regressões e limites.** Sem delta de código no M2, a reutilização de E6
  não se aplica; os próprios ensaios revalidaram ponta a ponta os caminhos
  funcionais (turnos V1/V2, busca, compactação, attach/detach). Limites da
  qualificação: escala sintética, MCP ausente, streams de provider reais
  ausentes e janela de ~60 min — o fechamento da 0037 continua a exigir a
  verificação instalada e a observação do Plano 3 sobre o deployment real.

O fechamento da 0037 exige estabilidade sem OOM e com margem demonstrada sob
carga representativa, evidência das regressões afetadas e os resultados do
[Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) para a refatoração
nativa, além do Plano 3 para launcher, recuperação segura e verificação
instalada. Caso o mecanismo do OOM histórico permaneça inconclusivo,
registrar as hipóteses testadas e o que as medições permitem concluir
para a release nativa. Cada
critério da issue que ainda depender de evidência permanece aberto.
[Critérios da issue 0037](../../issues/closed/0037-server-oom-leaves-launcher-connection-refused.md#critérios-de-resolução)

## 7. Observação operacional de 0037 — 2026-11-17

**Registro histórico:** as propostas, coletas e durações descritas nesta seção refletem a investigação Docker daquele momento; a execução vigente está na seção 2.

### 7.1. Escopo e identidade

Bill solicitou analisar o agente e a TUI enquanto executa uma task e comparar
com eventual encerramento por memória. Inspeção no host com Docker explícito
`unix:///var/run/docker.sock`, `/proc`, cgroup v2, journal do kernel, GETs
autenticados e SQLite `mode=ro`/`query_only`. Sem restart, alteração de limites,
configuração, sessão, aquisição MCP, chamada de ferramenta/provider ou envio de
input. A coleta grava somente artefatos próprios fora do container e este registro.

- Janela inicial: **18:15–18:23 UTC / 15:15–15:23 America/Sao_Paulo**.
- Engine confirmado: `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, host `omarchy-main`.
- Launcher instalado: `/home/bill/.local/bin/positronic`, delegando para
  `docker-candidate/real-93f40474252a/positronic-docker-launch.py`.
- Servidor: `a1f23e33d6b7eb9cd056cac7b107d091cea9a8d93faa09584edc2d53f4c4ae24`,
  `positronic-agent-server-1`; mesma identidade de container da issue, agora
  iniciado em **16:52:26.836335069 UTC**. PID init host `3074`, `opencode` `3159`.
  O `FinishedAt=12:49:37` retido em inspect pertence à execução anterior;
  o estado desta execução é `running`, `OOMKilled=false`.
- Imagem servidor/TUI/reconciliador:
  `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`.
  Labels da imagem e metadata instalada indicam commit
  `bd0fc500bba673b81e7a6c3ae2f9fec691523078`, tree
  `25be27d2fa832592c9d5301a572360a74e8af344774cdf02f81842034046e8dc`;
  `/global/health` confirmou `0.1.0-dev.bd0fc500bba6`, healthy, em ~18 ms.
  Isto correlaciona os artefatos observados; não foi repetido o build/proveniência.
- TUI: `b45faa9663d3aa9c44db93e6b9c1f029efa696b7f4684520ffcacc1820aaaa34`,
  `positronic-tui-run-726faa480bca`, iniciada **17:19:24 UTC**, init host `104873`,
  `opencode` `104922`. Inspeção do processo/conexões, sem captura ou interação
  com a tela; não comprova fidelidade de renderização do Chat.
- Reconciliador: `7af68148474893c63c80e62674fa9bfeac7196cc734fd2922f953c5be22b974b`.
  Unit `positronic-docker.service` `active/exited`, consistente com oneshot;
  isto não substitui o estado dos containers.
- Servidor e TUI: limite **5 GiB**, memória+swap **5 GiB**;
  `memory.swap.max=0`. Servidor continua com restart **`no`**. A configuração
  de recuperação identificada na issue ainda está presente nesta observação.

### 7.2. Memória e atividade observadas

| Medida | Observação | Interpretação limitada |
| --- | --- | --- |
| Docker stats inicial, ~18:15 | Servidor 4,689 GiB/5 GiB, CPU 166,75%; TUI 512,6 MiB; reconciliador 17,91 MiB | Stats desconta cache inativo; não equivale a `memory.current` bruto |
| Cgroup servidor, 18:19:21 | 5.368.561.664 bytes, praticamente 5 GiB; anônima 3.851,92 MiB, arquivo 328,32 MiB, kernel 938,66 MiB | Pressão real do limite já durante a execução, sem novo OOM confirmado |
| Slab servidor na mesma amostra | 897,72 MiB reclaimable e 25,90 MiB unreclaimable | Parte relevante é contabilização de kernel/cache recuperável; não chamar todo esse consumo de heap ou vazamento |
| Processo `opencode` servidor | RSS 3.901.968 KiB na primeira amostra; HWM previamente observado 4.166.088 KiB | Processo principal domina o RSS dos processos; RSS anônimo não distingue objetos JS de alocações nativas |
| Mapas privados sujos, ~18:22 | ~2.924.548 KiB sem nome; `WKFastMalloc` 847.128 KiB; `JSGigacage` 58.284 KiB; outros menores | Nomes do allocator/runtime orientam próximo perfil, mas não identificam retentores nem causa |
| Eventos cgroup 18:19:21 → 18:23:01 | `max` 7.663.881 → 8.294.627; `oom=0`, `oom_kill=0` | Muitos encontros com o limite/reclaim; contador `max` não é número de crashes nem bytes |
| PSI servidor na primeira amostra | `some avg10=1.07`, `full avg10=0.92`, ambos não zero | Há stalls por memória; não apenas grande reserva virtual |
| Última amostra desta janela, 18:23:01 | Servidor 5.099,8 MiB; TUI 738,7 MiB; reconciliador 58,5 MiB, valores brutos de cgroup | Valores oscilam; janela curta e carga variável não provam tendência de vazamento |
| FDs primeira amostra detalhada | Servidor 114 (44 sockets); TUI 32 (5 sockets) | Linha de base para verificar retenção posterior, sem evidência aqui de milhares de FDs |
| Memória host inicial | ~9,5 GiB disponíveis e ~38 GiB de swap livre | Disponibilidade global não remove limite do cgroup nem habilita seu swap |

O GET `/session/status` no projeto confirmou **busy** para
`ses_e15793fffffeSxFTREhqwhr3Ot`, em `/home/bill/Projects/percival-osm`.
O processo tinha `pytest` e um filho Python no instante inicial; posteriormente
restavam init, `opencode` e 12 clientes Docker. Seis desses clientes datavam do
start global e seis do contexto posterior do projeto. Há dois conjuntos de MCPs
no inventário do Engine, situação compatível com Locations global/projeto;
não estabelece duplicação indevida e não autoriza cleanup. O GET de installed
retornou os seis MCPs globais ativados como `ready` em ~755 ms. Não houve
handshake/tool call novo para repetir conformance.

SQLite efetivo correlacionado com `XDG_DATA_HOME` do processo e bind do HOME:
`/home/bill/.positronic/runtime/data/opencode/opencode-positronic-oci.db`,
2.969.300.992 bytes no instante consultado. Consultas indexadas da sessão busy
encontraram **106 mensagens legadas** (101 assistentes, cinco usuários),
**zero `session_input` e zero `session_message`**, 126 partes de ferramenta
somando 983.310 caracteres e eventos legados somando ~17,5 milhões de caracteres.
Não foram lidos prompts/outputs para este registro. `length(TEXT)` mede
caracteres, não memória ocupada nem necessariamente bytes UTF-8.

Logo, **a task observada usa persistência/eventos V1**. A hipótese de que apenas
o runner/histórico V2 cause este consumo não é suficiente. Isso não elimina
retenções em serviços compartilhados, trabalho de outras sessões ou código
comum aos dois fluxos. O tamanho do banco em disco também não demonstra sua
retenção integral em RAM. As partes duráveis desta sessão, isoladamente, não
explicam os vários GiB anônimos; cópias, caches, fibers/streams, buffers e
allocators exigem perfil próprio.

Nenhum OOM novo apareceu no journal do kernel desde 16:52:26 até esta coleta;
os contadores cgroup também estavam zerados para OOM nesta execução. Os GETs
continuam saudáveis apesar do limite pressionado. Não foi anexado debugger,
forçado GC, enviado sinal ou produzido heap dump perto do limite. Não há nesta
linha de base medição do heap JS vivo nem atribuição causal das alocações.

### 7.3. Coleta preservada e comparação após a queda

Coletor externo ao container iniciado no host, usuário operador, PID **593140**
após ajuste exclusivo do próprio coletor para tolerar remoção automática da TUI.
Diretório privado, modo 0700:
`/tmp/positronic-0037-observation-20261117T181920Z`.
Script: `/tmp/positronic-0037-observe.py`. A identidade inicial permanece
registrada; o ajuste não alterou processos/configuração do agente.

- Amostras a cada **10 s**, por até **12 h** da inicialização do coletor atual
  (~06:21 UTC de 18/11), sem depender de manter esta conversa aberta.
- `identity.json`: Engine, endpoint, CID, image, versão, início, limites/restart.
- `samples.jsonl`: métricas cgroup, PSI, CPU, processos com PID/start ticks,
  RSS/anônima/threads e memória host; FDs e `smaps_rollup` a cada minuto.
  Até quatro segmentos de ~16 MiB (rotação), além de metadados pequenos.
- `session-status-baseline.json`, `kernel-baseline.json` e resumo quantitativo
  limitado do tail de log; nenhum conteúdo de conversa/credencial anexado.
- Na saída observada ou troca da identidade/início do servidor, salva
  `terminal.json`, tenta capturar linhas OOM do kernel nos últimos dez minutos
  e termina. Fechar/remover a TUI não encerra a observação do servidor.
- `collector.pid`, `collector.log`, `errors.jsonl` se houver erro, e
  `finished.json` ao terminar normalmente. Para encerrar apenas a coleta:
  criar `STOP` dentro desse diretório. A evidência está no host, mas `/tmp`
  não oferece garantia de retenção após reboot/limpeza; não depende do HOME
  do agente nem sobrevive necessariamente a reinicialização do host.

Após aviso de nova queda: ler estes arquivos e reidentificar Engine/CID/start;
comparar memória anônima e arquivo/slab, PSI, CPU, processos, FDs e eventos
antes da saída; confirmar `OOMKilled`, exit code e kernel. Correlacionar o
último estado durável da mesma sessão sem replay de input/tool. Se houver
restart manual antes da análise, preservar os horários de cada execução e não
misturar contadores. Se o kernel matar apenas subprocesso e o servidor
permanecer vivo, a coleta continua e `memory.events` registra o evento.

**Resultado parcial:** pressão no limite reproduzida sob uso real e baseline
preservada. Causa interna, correção, estabilidade prolongada e recovery seguem
pendentes; 0037 permanece aberta.

### 7.4. Após conclusão da task — 17/11, 18:32 UTC

Bill informou que a task terminou e o agente está sem tarefa. Comparação das
amostras de 18:19:21 e 18:32:11 UTC, com o mesmo CID e mesmo start do servidor:

| Medida | Durante a task | Após conclusão informada |
| --- | ---: | ---: |
| Cgroup servidor | 5.119,9 MiB | 5.120,0 MiB |
| Anônima do cgroup servidor | 3.851,9 MiB | 4.214,4 MiB |
| Arquivo do cgroup servidor | 328,3 MiB | 151,5 MiB |
| Slab recuperável | 897,7 MiB | 710,1 MiB |
| RSS do processo principal | 3.901.968 KiB | 4.273.920 KiB |
| Cgroup TUI | 626,1 MiB | 612,6 MiB |
| Cgroup reconciliador | 58,2 MiB | 58,3 MiB |

O crescimento anônimo de 362,5 MiB ocorreu ao longo de toda a janela,
que inclui execução da task; sem horário exato da conclusão e sem janela de
repouso estabelecida não é possível afirmar crescimento em idle. A redução
de arquivo/slab acompanhou maior memória anônima sob o mesmo limite. O contador
`memory.events max` passou de 7.663.881 para 10.015.569, enquanto `oom` e
`oom_kill` permaneceram zero. PSI `full avg60=1.46` na amostra final indica
pressão recente. O servidor permanecia running, `OOMKilled=false`; Docker
stats marcou 4,893 GiB e 21,19% CPU em sua própria janela de amostragem.
O coletor segue ativo; sua série permitirá avaliar cooldown sem inferir causa
ou estabilidade a partir desta comparação curta.

### 7.5. Compactação da sessão — 17/11, 18:35–18:36 UTC

Bill executou `/compact` e informou conclusão. A parte de compactação da sessão
`ses_e15793fffffeSxFTREhqwhr3Ot` foi criada às 18:35:49,565 UTC e atualizada
às 18:36:10,683 UTC; `time_compacting` estava vazio na consulta posterior.
Durante a operação, o servidor permaneceu próximo de 5.120 MiB de cgroup.
Na amostra de 18:35:41, a memória anônima era 4.362,3 MiB; subiu até
4.436,9 MiB às 18:36:31 e caiu para 4.084,5 MiB às 18:36:41. Na última
amostra, arquivo era 435,3 MiB e slab recuperável 555,9 MiB; o cgroup ainda
marcava 5.119,8 MiB. A TUI oscilou entre ~618 e 654 MiB nessa janela.

O servidor permaneceu em execução e os contadores `oom`/`oom_kill` zerados.
A queda da memória anônima foi acompanhada por aumento de arquivo/slab: não
é evidência de redução duradoura da memória total nem prova de causalidade
ou de GC. A coleta continua para observar o repouso e eventual queda.

### 7.6. Novo OOM durante task — 17/11, 18:43 UTC

Bill iniciou outra task e informou a queda. No mesmo Engine, imagem e execução
identificados em 7.1, o kernel registrou `CONSTRAINT_MEMCG` às **18:43:49 UTC**
e matou `opencode` PID 3159 com **4.666.508 KiB de RSS anônimo** e 43.664 KiB
de RSS de arquivo. Docker registrou término às 18:43:50.386 UTC,
`OOMKilled=true`, exit 137 e zero restarts. Reconciliador e TUI continuavam
em execução na última inspeção; o servidor não foi reiniciado.

Na série, às 18:43:31 o cgroup tinha 4.316,6 MiB anônimos; às 18:43:41 tinha
4.701,5 MiB anônimos, 12,1 MiB de arquivo e 355,9 MiB de slab recuperável,
com 5 GiB de uso total e `full` PSI avg10 15,75%. O salto inclui todos os
processos do cgroup e não identifica a origem da alocação. O kernel registrou
`docker-buildx` como processo que acionou o OOM ao tentar alocar; escolheu
`opencode` como vítima. Vários processos Docker/Compose/Buildx transitórios
aparecem nas amostras, além de 12 clientes Docker de longa duração. Não há
prova de que Buildx tenha causado o acúmulo anterior, nem de sua ligação com
a task; rastrear origem e frequência desses processos em investigação futura.

Consulta SQLite somente leitura mostrou atividade recente da mesma sessão
legada `ses_e15793fffffeSxFTREhqwhr3Ot`: último `step-finish` às
18:43:30,376 UTC e último `read` registrado como concluído às 18:43:30,201 UTC.
Isso não prova que não houvesse provider ou outro efeito em andamento quando
o processo morreu; reconciliar antes de qualquer continuação, sem replay.

Coletor finalizou às 18:43:51 UTC, preservando amostras, identidade, terminal e
linhas do kernel em `/tmp/positronic-0037-observation-20261117T181920Z`.
Esta ocorrência estabelece a sequência de pressão e o gatilho imediato, mas
não identifica o retentor da memória anônima nem prova a causa interna da
issue 0037. Não reiniciar ou repetir a task como parte desta análise.

**Preservação antes do reboot:** cópia privada dos artefatos e do script em
`/home/bill/.local/state/positronic-diagnostics/0037-20261117T181920Z`.
SHA-256 de `samples.jsonl`:
`480fe55077cc199f811f02e36c7bceb723a3c23f68f4c6be5c8798aa0adac94e`;
`kernel-oom.txt`:
`eb8a078f3f2bef35aa49b08350aae69fc4d6d27dee1a598d7b70e01456bd02c6`;
`observer.py`:
`2f46cfe79883d4be3f757b593fa2761cc040bbfe7d30d6b3fea0dfeb292c55ab`.
Os arquivos contêm metadados operacionais e permanecem privados, fora do Git.

### 7.7. Próxima observação controlada após reboot

Bill reiniciará o computador e pretende repetir o teste com medições desde o
início. Ao retornar, confirmar boot ID, Engine/endpoint, imagem e nova execução,
limite, saúde, processos e estado das sessões antes de iniciar trabalho. Validar
se serviços iniciaram automaticamente e preservar efeitos incertos do crash.
Iniciar coleta externa privada imediatamente após a identificação, com horário
UTC, cgroup/RSS/PSI, processos e eventos; registrar explicitamente eventual
intervalo entre start do servidor e primeira amostra. Observar baseline idle e
marcar horários de abertura da TUI, início e fim de cada task e compactação.
Comparar somente períodos/cargas conhecidos; não repetir operações incertas
automaticamente nem assumir que o último prompt terminou. Perfis de heap devem
ser avaliados com margem e em fixture, pois a série atual não identifica objetos.
Preservar evidência de eventual OOM e manter a investigação aberta até demonstrar
a operação, a retenção e o efeito da correção sob condições comparáveis.

### 7.8. Baseline após reboot, antes da TUI — 17/11, 18:55 UTC

Bill informou reboot e que ainda não abriu a TUI. Boot ID
`4cc0cef3-5b51-4942-a731-b26cc5ba1903`; Engine explícito
`unix:///var/run/docker.sock`, ID `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`.
As units Docker e executor iniciaram automaticamente e estão, respectivamente,
`active/exited` com sucesso e `active/running`. Servidor healthy, mesmo CID
`a1f23e33d6b7eb9cd056cac7b107d091cea9a8d93faa09584edc2d53f4c4ae24` e
imagem `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`,
versão `0.1.0-dev.bd0fc500bba6`, porém nova execução iniciada às
18:51:26.625 UTC, PID init 2915 e `opencode` 3111. `FinishedAt` ainda reflete
a execução anterior; `OOMKilled=false` nesta execução. Limite de 5 GiB, sem
swap no cgroup, restart Docker `no`. Reconciliador e seis MCPs globais estão
em execução. Nenhum container TUI estava presente na inspeção.

Primeira amostra às 18:55:53.706 UTC, **4 min 27 s após o start**, portanto
não cobre o boot inicial: cgroup 5.005,0 MiB, anônima 998,0 MiB, arquivo
2.816,0 MiB, slab recuperável 1.170,4 MiB; RSS do `opencode` 1.065.364 KiB.
`memory.events`: max 29.797, oom 0, oom_kill 0; PSI avg10/60/300 zero na
amostra. O pico de cgroup alcançou o limite antes da coleta. Esse total inclui
cache e slab recuperáveis e não mede heap vivo; o contador max não conta OOMs.
Seis clientes Docker eram filhos do servidor. A atividade e o estado atual das
sessões não foram confirmados; não inferir idle somente pela ausência da TUI.
O efeito da task interrompida permanece incerto, sem replay automático.

Coletor externo somente leitura ativo no host, PID 32863, amostragem a cada
10 s por até 12 h, com descoberta dinâmica de TUIs, observação do mesmo
CID/start e parada ao término ou troca da execução. Artefatos privados em
`/tmp/positronic-0037-observation-20261117T185553Z`; script
`/tmp/positronic-0037-reboot-observer.py`. `/tmp` não garante persistência
após reboot. Registrar horários de abertura da TUI e início/fim de tarefas;
preservar os artefatos antes de novo reboot. A coleta não identifica retentores
do heap nem demonstra causalidade ou estabilidade prolongada.

**Capturas fornecidas por Bill:** às 15:55:33 e 15:55:44 locais, o painel
mostra servidor healthy, seis containers MCP Positronic e reconciliador em
execução. No painel de logs do reconciliador aparecem mensagens repetidas
`reconciliation incomplete; retrying`. A consulta de logs com timestamps
mostrou que as últimas dessas linhas são de 18:50:10 UTC, anteriores ao início
da nova execução do reconciliador às 18:51:37 UTC; o painel inclui logs
retidos de execuções anteriores. Elas não demonstram falha de reconciliação
após o reboot. Containers em execução também não comprovam handshake MCP.

**Abertura da TUI:** Bill informou sua abertura; container
`f6d2f057b11b6629e5dcd08940fd8d76f1bf8f9637708da59292fa04302d6702`,
mesma imagem do servidor, iniciou às 18:59:02.499 UTC (15:59:02 local), com
limite 5 GiB e sem swap no cgroup. Às 18:59:13, TUI tinha 438,7 MiB de
cgroup e RSS 482.020 KiB; servidor, 5.119,9 MiB de cgroup e RSS 1.441.016
KiB, ante 1.052.344 KiB na amostra de 18:59:03. A janela curta coincide com
a abertura, mas não atribui causa nem estabelece tendência. Coletor segue ativo.

**Projeto aberto via `/projects-navigator`:** informado por Bill antes de
19:00:55 UTC (16:00:55 local); horário exato e identidade do projeto não
foram medidos. Na amostra 19:00:53, cgroup servidor 5.120 MiB, anônima
1.526,9 MiB, arquivo 2.408,8 MiB e slab recuperável 1.151,9 MiB; RSS
`opencode` 1.543.524 KiB, `max` 148.807 e `oom`/`oom_kill` zero; PSI full
avg10 0,40%. TUI 448,7 MiB de cgroup. A série mostra crescimento da parcela
anônima e pressão no limite após a abertura da TUI; sem tempos precisos das
interações não se atribui a variação a uma ação específica.

**Nova task:** Bill informou início antes de 19:03:10 UTC (16:03:10 local);
horário exato não foi medido. Às 19:03:03, servidor estava em 5.119,9 MiB
de cgroup, 2.007,8 MiB anônimos, 1.895,4 MiB de arquivo e 1.181,4 MiB de
slab recuperável; RSS `opencode` 1.997.308 KiB. `max=435305`, `oom=0`,
`oom_kill=0`, PSI full avg10 0,68%; TUI 480,7 MiB. Anônima aumentou e
arquivo diminuiu nas amostras imediatamente anteriores; sem instante exato
de admissão não se atribui esse crescimento à task. Coleta continua.

**Dois conjuntos MCP nas capturas de 16:04–16:05:** inspeção somente leitura
no mesmo Engine confirmou 12 containers gerenciados: dois para cada um de
agentmail, deep-research, khan-calendar, notes, osm e weather, com a mesma
imagem em cada par. Os seis iniciais começaram às 18:51:38 UTC e têm contexto
`5c9e98ce905e76e915d3d5e28ec0c3f30b2f6550dc1eb36aa911588bf92f4ea1`,
igual ao hash do HOME; os seis novos começaram às 19:02:51 UTC e têm contexto
`83aa9274d48674cf6730a0a053e00802e7a29f012d360c89203123f3cd149b08`.
Compartilham owner `cf24dad3-c8b6-483c-9968-5c82bffc917b` e instância do
servidor. Isso é consistente com Locations global e projeto distintas, sem
provar qual operação exata disparou a aquisição nem defeito de duplicação.
Capturas mostram discovery MCP; não provam chamada de ferramenta nem uso efetivo.
Às 19:06:53 o servidor tinha 12 clientes Docker filhos, cgroup 5.120 MiB,
anônima 2.181,2 MiB, RSS 2.185.904 KiB, `oom=0`, `oom_kill=0` e PSI full
avg60 1,30%. Os MCPs possuem cgroups próprios; não atribuir diretamente sua
memória ao cgroup do servidor ou afirmar causalidade no crescimento. Nenhum
container foi alterado; continua a observação.

**Task em execução, 19:18:43 UTC:** Bill informou que continua ativa.
Servidor running, cgroup 5.119,9 MiB, anônima 2.736,9 MiB, arquivo
1.221,7 MiB, slab recuperável 1.123,5 MiB e RSS `opencode` 2.760.260 KiB.
Na amostra de 19:03:03 a anônima era 2.007,8 MiB: aumento líquido de
729,1 MiB em cerca de 15 min 40 s, acompanhado de redução de arquivo.
`max=2160849`, `oom=0`, `oom_kill=0`, PSI full avg60 0,92%; TUI 578,9 MiB.
O contador max mede encontros com o limite, não OOMs. Os valores oscilam e
não identificam retentores, taxa futura nem causa; a coleta prossegue.

**Conclusão informada da task:** Bill informou antes de 19:29:05 UTC
(16:29:05 local); o instante exato de conclusão não foi medido. Na amostra
19:29:03, servidor running, cgroup 5.119,8 MiB, anônima 3.012,3 MiB,
arquivo 882,5 MiB, slab recuperável 1.185,6 MiB, RSS `opencode` 3.042.516
KiB, `max=3598611`, `oom=0`, `oom_kill=0` e PSI full avg60 1,02%; TUI
562,6 MiB. A anônima era 2.007,8 MiB às 19:03:03, aumento líquido de
1.004,5 MiB numa janela que inclui a task. A informação de conclusão não
estabelece ociosidade de todas as sessões; observar a série posterior antes
de concluir se a memória reduz ou permanece retida. Coletor continua ativo.

**Compactação concluída:** Bill informou `/compact` finalizado antes de
19:30:50 UTC (16:30:50 local); os horários exatos de início e conclusão não
foram determinados. Às 19:30:43, cgroup servidor 5.116,1 MiB, anônima
3.019,9 MiB, arquivo 873,8 MiB, slab recuperável 1.183,1 MiB e RSS
`opencode` 3.050.956 KiB; `oom=0`, `oom_kill=0` e PSI full avg60 0,62%.
TUI 577,8 MiB. A anônima na amostra de 19:29:03 era 3.012,3 MiB; não se
observa redução líquida relevante entre esses pontos, mas os horários
imprecisos não isolam o efeito da compactação nem estabelecem retenção
duradoura. Coletor continua para acompanhar o repouso.

**Nova task após compactação:** Bill informou início antes de 19:32:29 UTC
(16:32:29 local); instante exato não medido. Na amostra 19:32:23, servidor
running, cgroup 5.077,4 MiB, anônima 3.113,2 MiB, arquivo 855,2 MiB,
slab recuperável 1.067,8 MiB e RSS `opencode` 3.146.368 KiB; `oom=0`,
`oom_kill=0`, PSI full avg10 1,64%. TUI 588,6 MiB. Esses valores servem de
referência próxima, não necessariamente anterior à admissão; coleta continua.

**Task após compactação em execução, 20:17:53 UTC:** Bill informou que segue
ativa. Servidor running, cgroup 5.117,2 MiB, anônima 4.028,4 MiB, arquivo
186,2 MiB, slab recuperável 860,1 MiB e RSS `opencode` 4.079.548 KiB;
`max=11518089`, `oom=0`, `oom_kill=0`, PSI full avg60 2,17%. TUI 643,9 MiB.
Em relação à amostra de 19:32:23, anônima aumentou 915,2 MiB enquanto
arquivo e slab diminuíram. A proximidade do limite e a pressão não permitem
prever instante de queda nem identificar retentores. Coleta segue ativa.

**Conclusão da segunda task:** Bill informou conclusão sem crash antes de
20:36:21 UTC (17:36:21 local); instante exato não medido. Às 20:36:13 o
servidor seguia running, `OOMKilled=false`, cgroup 5.119,9 MiB, anônima
4.310,8 MiB, arquivo 177,1 MiB, slab recuperável 586,1 MiB, RSS `opencode`
4.333.260 KiB, `oom=0`, `oom_kill=0`, PSI full avg60 0,68%; TUI 608,5 MiB.
A anônima aumentou 1.197,6 MiB desde a amostra próxima do início da task às
19:32:23; a janela inclui possíveis atividades adjacentes. A conclusão sem
crash não demonstra estabilidade prolongada nem recuperação de memória.
Coleta segue ativa para acompanhar o período posterior.

**Saída da TUI:** Bill informou `exit` antes de 20:37:52 UTC (17:37:52
local). A TUI ainda aparecia na amostra de 20:37:03 e deixou de aparecer na
descoberta de containers em execução às 20:37:13; o instante exato não foi
medido. Na amostra 20:37:43, servidor running, `OOMKilled=false`, cgroup
5.119,8 MiB, anônima 4.422,8 MiB, arquivo 201,5 MiB, slab recuperável
452,5 MiB, RSS `opencode` 4.486.960 KiB, `oom=0`, `oom_kill=0`, PSI full
avg60 2,96%. A amostra transitória de 20:37:23 registrou 4.578,2 MiB de
anônima, sem OOM. O fechamento da TUI não implica redução imediata da memória
do servidor, que tem cgroup separado; a janela não estabelece causalidade nem
repouso completo. Coleta segue ativa.

### 7.9. Consolidação e acompanhamento posterior

O [relatório consolidado de 17/11](../../reports/POSITRONIC_ISSUE_0037_MEMORY_OBSERVATION_2026-11-17.md)
reúne o OOM anterior, identidade, metodologia, marcos pós-reboot, MCPs e
limites da evidência. Na amostra 20:41:53 UTC o servidor continuava running,
sem OOM nesta execução, com 5.120,0 MiB no cgroup, 4.303,9 MiB anônimos,
142,4 MiB de arquivo, 629,2 MiB de slab recuperável e RSS 4.364.764 KiB;
PSI full avg60 1,32%. Isto não estabelece repouso completo ou estabilidade.

O coletor ainda estava ativo às 20:41:53. Houve timeout isolado de
`docker ps` às 19:53:11 UTC, documentado em `errors.jsonl`, com lacuna
nessa amostra. A seção seguinte registra o término da coleta e a
preservação da série.

### 7.10. OOM pós-TUI e análise de código — 17/11, 20:47 UTC

Às **20:47:27 UTC (17:47:27 local)**, cerca de dez minutos após sair da TUI,
o kernel registrou `CONSTRAINT_MEMCG` e matou `opencode` PID 3111. O
container terminou às 20:47:28.079, exit 137, `OOMKilled=true`, zero restarts.
Inspeção posterior no Engine confirmou a mesma imagem e execução encerrada.
A primeira ocorrência teve `docker-buildx` como alocador no gatilho. Nesta,
`fff-scan` encontrou o limite em um page fault de arquivo, com 5 GiB cobrados
e apenas 40 KiB de cache de arquivo no cgroup. O processo vítima tinha
4.973.548 KiB de RSS anônimo (4,74 GiB). O nome da thread identifica a
alocação que encontrou o limite. A origem da memória acumulada segue aberta.

Entre a primeira amostra sem TUI (20:37:13) e a última em execução
(20:47:23), a anônima oscilou de 4.180 a 4.656 MiB, e o processo principal
consumiu em média 1,91 núcleo, calculado por ticks de CPU do mesmo PID.
Nos últimos dez segundos amostrados, a anônima subiu de 4.333 para
4.656 MiB e o cache de arquivo caiu de 152 para 19,5 MiB. Houve picos de
pressão e reclaim mesmo após o fechamento. FDs do processo ficaram na faixa
104–114 nas amostras detalhadas desse intervalo, abaixo dos picos das tasks.
Isso enfraquece a hipótese de acúmulo de descritores e indica trabalho de
fundo ou atividade dos serviços. A série não atribui a CPU a uma thread.

No SQLite em `mode=ro`/`query_only`, as duas tasks correspondem à mesma
sessão V1, com zero linhas em `session_input` e `session_message`.
O marcador de compactação foi criado e atualizado entre 19:29:46.899 e
19:30:05.014. Nas amostras adjacentes de 19:29:43 e 19:30:13, a anônima
passou de 3.054,2 a 3.082,6 MiB. A última atualização de mensagem dessa
sessão foi às 20:31:48.514, cerca de 15 min 39 s antes do OOM. Outra
sessão V1 teve atividade durante as tarefas. Nenhuma das duas registrou
novas mensagens após a conclusão informada da segunda task até a consulta.
Esse recorte de persistência não comprova ociosidade ou ausência de
trabalho que não atualize mensagens.

O checkout analisado é `6830faf8b9`. O commit da imagem
`bd0fc500bba6` não está disponível como objeto neste checkout e seu build
record exato não foi localizado. O catálogo local tem o digest publicado na
imagem. Os hashes do lock e dos principais arquivos analisados conferem com
o build record vizinho de Q3 (`326e8b87c3c3`), e o diff entre Q3 e Q4
versionado, em `packages/` e `positronic/runtime/`, só altera o
reconciliador. Essa correlação fornece base para hipóteses sobre o código.
O kernel confirma a execução de `fff-scan` na imagem observada.

1. **Prioridade alta: indexação FFF por Location.** O código inicializa
   [o indexador](../../../../packages/core/src/filesystem/search.ts#L120) com
   `Location.directory`, desativa cache mmap e indexação de conteúdo e
   chama `destroy()` no finalizador. [O mapa de Locations](../../../../packages/core/src/location-services.ts#L86)
   inclui o serviço de busca e usa TTL ocioso de 60 min. O runtime registrou
   seis inicializações para dois diretórios: HOME às 18:52:44, 18:59:05 e
   20:03:01, e projeto às 19:03:00, 19:03:01 e 20:03:12. O log não contém
   identidade do mapa ou do indexador, causa do scan ou hora de descarte.
   A versão 0.9.4 do FFF usa `fff-scan` para scan inicial e rescans. O
   watcher pode solicitar revarredura por overflow, inclusive por contagem
   de paths antes de descontar eventos ignorados. Ver
   [criação da thread](https://github.com/dmtrKovalenko/fff/blob/v0.9.4/crates/fff-core/src/scan.rs#L127-L180)
   e [tratamento do lote](https://github.com/dmtrKovalenko/fff/blob/v0.9.4/crates/fff-core/src/background_watcher.rs#L443-L481).
   Verificar raízes, volume de arquivos, scans por instância e sobreposição
   entre criação e descarte. O número de inicializações não mede quantos
   índices estavam vivos no pico.
2. **Prioridade alta: materialização de histórico e amplificação de diffs
   no V1.** O [loop](../../../../packages/opencode/src/session/prompt.ts#L1206)
   chama `filterCompactedEffect` por passo. [O filtro](../../../../packages/opencode/src/session/message-v2.ts#L574)
   recebe um array que `stream()` já preencheu com todas as páginas e
   partes. Compactar o contexto não evita esse carregamento. O
   [resumo](../../../../packages/opencode/src/session/summary.ts#L102) também lê
   todo o histórico antes de selecionar o turno. [O diff](../../../../packages/opencode/src/snapshot/index.ts#L546)
   carrega blobs completos e monta patches com contexto integral. Na sessão
   observada, 784 partes somavam 2,10 MB de JSON e os 673 eventos
   `message.updated.1` somavam 36,56 MB, dos quais 36,25 MB (~99%) eram
   `info.summary.diffs`. O total dos diffs na projeção atual era 0,69 MB.
   É amplificação medida de serialização/persistência. Medir alocações por
   turno e sua duração antes de atribuir a ela os GiB do processo.
3. **Prioridade secundária: fila SSE e estado MCP por diretório.** A
   [fila SSE por conexão](../../../../packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts#L27)
   é ilimitada e filtra por Location após enfileirar. Há finalizador de
   unsubscribe. Medir profundidade/bytes, listeners e fechamento após
   desconexão antes de inferir backlog ou vazamento. O
   [cache de InstanceState](../../../../packages/opencode/src/effect/instance-state.ts#L26)
   tem capacidade ilimitada e invalidação explícita. Medir cardinalidade e
   descarte de clientes, catálogos e watchers por diretório. Os 12 MCPs
   observados se dividem em dois contextos e estão em cgroups separados.
   Os 12 clientes Docker somaram cerca de 84 MiB de RSS anônimo na tabela
   do OOM, contra 4,74 GiB do processo principal.

**Primeiro ensaio proposto para M1:** na mesma imagem e com HOME sintético,
comparar FFF normal e `OPENCODE_DISABLE_FFF=1` no servidor, com a mesma
árvore e a mesma sequência de attach, abertura de projeto, mudanças de
arquivos e desconexão. A flag seleciona um backend ripgrep que também
materializa uma lista de arquivos. Medir RSS anônimo, heap Bun, CPU por
thread, contagem/duração de scans, raízes e ciclo de vida por Location.
Se o efeito persistir com FFF desativado, repetir com poucas Locations e
variar o tamanho do histórico e dos diffs com provider sintético. Medir
bytes hidratados e serializados por passo, comparar com/sem snapshots e
incluir repouso entre ciclos. Se o índice for o fator dominante, testar
inicialização sob demanda, redução do escopo ou descarte correto antes de
trocar a versão. Para SSE, a prova separada é um cliente lento com contagem
de filas e verificação do cleanup. Nenhum desses ensaios foi executado aqui.

**Evidência preservada:** 670 linhas JSONL, incluindo 669 amostras do servidor
em execução e uma observação terminal. A marca de 671 em `finished.json`
inclui o intervalo perdido por timeout. Cópia privada em
`/home/bill/.local/state/positronic-diagnostics/0037-20261117T185553Z`,
com arquivos modo 0600. SHA-256 de `samples.jsonl`
`c0f057ac41655eaa0872dc5e1d155bd96b5779c06fa1a433a253a26445f41ca3`,
`kernel-oom.txt` `a6f81d8aa6781147589263294e3b361eeb600a579e366e8c7eae470e5a67b0a7`
e `terminal.json` `b6dd097d4304e0005b540ad86040f0d516b38bd2912bc27a54899e9821999851`.
O recorte do journal com a pilha e as estatísticas do cgroup está em
`kernel-oom-detail.txt`, SHA-256
`8c92bd1e9eac03cdfd5b0aba604f3c3b1fe60f42c8bf82be0cc957183b455cd7`.
A coleta terminou às 20:47:34. O servidor ficou parado e a análise não
reexecutou tasks. A reprodução causal, a correção e a qualificação de memória
continuam pendentes.

## 8. Observação instalada — 2026-11-19/20

Observação do consumo de memória no release nativo **instalado**, distinta da
fixture de M0–M3. Complementa a §7, que documenta o ambiente Docker histórico.
Coleta contínua de 10 s e evidência bruta em
`/home/bill/.local/state/positronic-diagnostics/0037-20261120T0151Z/`
(`snapshot.py`, `report.py`, `trend.py`, `collector.sh`, `samples.jsonl`),
privada e fora do Git. O coletor é controlado por `collector.sh start|stop|status`
e lê `/proc` diretamente, sem `pgrep -f`, para não confundir o próprio shell
com o processo do agente.

### 8.1 Identidade e condição de partida

| Item | Valor |
| --- | --- |
| Host | `omarchy-main`, kernel 7.2.15-1-omarchy, x86_64 |
| Boot | `4183deb9-24c8-405e-bca3-089ad9e7a852`, iniciado 22:37:35 -03 |
| Release | `0.1.0-native.6cfc7456f150.def18ca19587`, pacote `b58485fc7afc…` |
| Unit | `positronic-broker-native.service`, `MemoryMax=5G`, `MemorySwapMax=0` |
| HOME | `/home/bill/.positronic` (0700, UID 1000) |
| Banco | `runtime/data/opencode/opencode-positronic-oci.db`, 3.022.413.824 bytes |
| Engine | `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, Docker 29.9.2 |
| Coleta | `samples.jsonl`, 10 s por amostra, `snapshot.py` |

Antes da coleta, a unit nativa estava `failed` com `status=78` desde o
boot; voltou ao estado ativo após reinício explícito. A provável corrida
de prontidão do executor e sua correção são tratadas no
[Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md).

### 8.2 Linha de base — agente e MCPs do Positronic parados

Medida às 22:59–23:10 -03, com a unit nativa `failed` e sem TUI anexada.
Os containers `percival-mcp-*` e `nanobot-*` visíveis na imagem pertencem ao
**Percival**, não ao Positronic: o rótulo `percival.mcp-docker.owner` é
`percival` e o broker é `percival-broker`. O agente nativo gerencia seus
próprios MCPs por acquisition própria, ausente enquanto a unit não roda.

| Medida | Valor |
| --- | --- |
| `MemTotal` | 20.233.584 kB (19,3 GiB) |
| `MemAvailable` | 14.905.472 kB (14,2 GiB) |
| `MemFree` | 9.425.832 kB (9,0 GiB) |
| `Cached` | 6.388.508 kB (6,1 GiB) |
| `AnonPages` | 3.144.780 kB (3,0 GiB) |
| `SwapTotal` / `SwapFree` | 40.471.988 kB / 40.471.988 kB (38,6 GiB, sem uso) |
| `user.slice` `memory.current` | 7.165–7.476 MiB (`anon` 2.320–2.590 MiB, `file` 4.481–4.503 MiB) |
| `user.slice` `memory.peak` | 7.601 MiB |
| PSI `memory` | `some`/`full` avg10, avg60 e avg300 = 0,00 |
| `memory.events` (user.slice) | `max`=0, `oom`=0, `oom_kill`=0 |

Consumo por container do Percival (cgroup v2, `memory.current`): broker 75 MiB
(peak 139), gateway 289 MiB (peak 304, `max` 1 GiB), deep-research 421 MiB
(peak 424), khan-calendar 91 MiB, osm 98 MiB, agentmail 90 MiB, weather
79 MiB. Total ≈ 1,14 GiB, todos com `oom`/`oom_kill` zerados.

Processos do usuário por RSS: `trae` 795 MiB (PID 42540), `quickshell` 604 MiB,
`trae` 298 MiB, `nanobot-gateway` 195 MiB, `Hyprland` 192 MiB, `voxtype`
171 MiB, `percival-deep-r` 180 MiB, `dockerd` 129 MiB. Nenhum processo do
agente Positronic presente.

### 8.3 Após subir a autoridade — sem TUI

`systemctl --user restart` às 23:10:57: unit `active`, `MainPID` 64008,
`NRestarts`=0, health autenticado `healthy: true` com a versão esperada.
Readiness MCP `degraded` — agentmail, deep-research, weather e osm `ready`;
`notes` e `khan-calendar` `not-started` — igual à baseline do Plano 7.

| Medida do cgroup do agente | Valor |
| --- | --- |
| `memory.current` | 4.242–4.254 MiB |
| `memory.peak` | 4.313 MiB |
| `anon` | 628–644 MiB (`active_anon`) |
| `file` | 3.235–3.239 MiB, **integralmente `inactive_file`** |
| `kernel` / `slab` | 392 MiB / 387 MiB (`slab_reclaimable` 383 MiB) |
| `memory.max` / `swap.max` | 5.368.709.120 / 0 |
| `memory.events` | `max`=0, `oom`=0, `oom_kill`=0 |
| Processo | RSS 732.292 kB, `anon` 593.052 kB, `pss` 727.274 kB, 30 threads, 55 FDs |

**Achado de porção file cache — cerca de 3.240 MiB no startup, sem TUI.** O cgroup
carrega cerca de 3,16 GiB de `file` inativo antes de qualquer interação, com o
processo mapeando apenas ~60 MiB do binário. O SQLite de 2,9 GiB é uma
hipótese pela escala e pelo acesso na partida. Leituras sem `mmap` podem
aquecer o page cache sem aparecer em `smaps`; a ausência de mapeamento não
atribui o `file` ao banco, ao WAL ou à tabela `event`.

Composição do banco (leitura somente, `mode=ro`, `query_only=1`): 21 tabelas,
`event` 450.562 linhas somando **2.227,1 MiB** de caracteres, `part` 94.214
linhas com 348,2 MiB, `message` 22.288 linhas com 13,9 MiB, `session` 166
linhas, `session_input` 39, `session_message` 105. Em `event`, o tipo
`message.part.updated.1` responde por 341.377 linhas e **1.998,4 MiB**, e
`message.updated.1` por 84.937 linhas e 177,8 MiB.

O inventário dimensiona a carga de dados ausente da fixture M1–M3 (banco
de 524 KiB). A parcela `file` conta contra `memory.max` mesmo quando
reclamável; o inventário não demonstra que o log durável tenha gerado o pico.

### 8.4 Reclaim observado — a file cache não é retenção

Entre 23:14:52 e 23:15:03 o cgroup do agente passou de 4.237 para 3.249 MiB,
com `file` caindo de 3.241 para 2.263 MiB, e estabilizou em ~3.135 MiB com
`file` = 2.158 MiB. O `anon` praticamente não variou no mesmo intervalo
(620 → 613 MiB) e `memory.events` permaneceu com `max`=0, `oom`=0 e
`oom_kill`=0. A queda espontânea de ~1,08 GiB de `inactive_file` é reclaim do
kernel sob pressão de page cache, e demonstra que **esta parcela é
reclaimável**, não memória retida pelo processo.

A candidata instalada do Plano 7 (E5) registrou 4,03 GiB de `file` e
~740 MiB de `anon` perto do teto; essa decomposição não é medição do corte
de 18/11. A queda observada em 20/11 não demonstra ausência de retenção
anônima em outras cargas ou com maior tempo de execução.

### 8.5 Coleta contínua e acompanhamento da TUI

O coletor permanece ativo durante a interação com a TUI, com amostras de 10 s
em `samples.jsonl`. `trend.py` resume a evolução por amostra: `memory.current`,
`anon`, `file`, `kernel` do cgroup do agente, `MemAvailable` do host, presença
de TUI e contadores de OOM. Critérios de leitura da evolução: growth sustentado
de `anon` após repouso (retentor de processo), crescimento de `file` linked à
atividade de eventos, `memory.events.max` e `oom_kill` não nulos, e PSI de
memória acima de zero. Margem do serviço permanece 5 GiB sem swap, conforme a
decisão de M3.

### 8.6 Abertura da TUI — o cgroup tocou o limite

Bill abriu a TUI às 23:23:38 e enviou um prompt turno completo, com sucesso,
usando `kimi-code-plan-global/kimi-for-coding`. A TUI anexou com
`opencode attach https://127.0.0.1:4096 --dir /home/bill/.positronic`.

| Momento | `current` | `anon` | `file` | `kernel` | `memory.events.max` |
| --- | ---: | ---: | ---: | ---: | ---: |
| 23:23:28 — antes da TUI | 3.136 MiB | 611 MiB | 2.158 MiB | 362 MiB | 0 |
| 23:23:38 — TUI anexada | 4.394 MiB | 918 MiB | 3.092 MiB | 379 MiB | 0 |
| 23:23:49 — pico | **5.120 MiB** | 936 MiB | **3.802 MiB** | 378 MiB | 451 |
| 23:23:59 | 4.878 MiB | 848 MiB | 3.649 MiB | 376 MiB | 1.582 |
| 23:24:30 — estabilizado | 4.835 MiB | 806 MiB | 3.649 MiB | 376 MiB | 1.582 |
| 23:25:42 — após reclaim | 3.863 MiB | 801 MiB | 2.692 MiB | 366 MiB | 1.582 |
| 23:26:55 — final da janela | 3.852 MiB | 790 MiB | 2.692 MiB | 366 MiB | 1.582 |

`memory.peak` do cgroup atingiu 5.368.713.216 bytes, 4.096 bytes acima de
`memory.max` (5.368.709.120). `oom`=0 e `oom_kill`=0: houve **contato com o
limite e reclaim forçado**, sem morte do processo. `NRestarts`=0 e a unit
permaneceu `active`. O turno do prompt foi concluído com sucesso.

**Principal parcela do pico: `file`.** O `file` do cgroup cresceu
1.644 MiB em ~20 s. A origem ainda não foi isolada.
A Location do attach é `/home/bill/.positronic`, e essa árvore contém
**243.641 arquivos e 18,7 GB**, dos quais 243.119 arquivos (99,79%) e 17,96 GB
(96,1%) estão em `runtime/` — incluindo o próprio banco de 2,9 GB, o
`opencode-local.db` de 6,5 GB, caches de `uv` (5,3 GB) e do Trivy (1,6 GB).
Para comparação, a Location de um projeto real
(`/home/bill/Projects/alternative-positronic`) tem 158.819 arquivos e 4,5 GB.

Contadores cumulativos de I/O por thread do processo 64008:

| Thread | `rchar` | `read_bytes` |
| --- | ---: | ---: |
| `notify-rs debou` (tid 78230) | **10.964.840.407** | 197.144.576 |
| `notify-rs debou` (tid 100084) | 6.640.749.138 | 20.926.464 |
| `opencode` (tid 64008) | 2.128.233.672 | 44.158.976 |
| `fff-watcher-own` / `fff-bg-0..5` | 0 | 0 |

Os contadores não identificam os arquivos ou descritores lidos nem o delta
da janela do pico. `rchar` alto não distingue metadados de conteúdo em cache
ou de outros descritores; o nome da thread não identifica o caminho de
código. Não há atribuição confirmada ao FFF ou ao Parcel.

**Por que a Location do HOME é um problema específico.** O `Location.Service`
para a sessão abstrata do agente resolve para `/home/bill/.positronic`, e é
esse diretório que o `attach` recebe via `--dir`. O watcher do parcel
ignora as pastas listadas em `Ignore.PATTERNS`, mas essa lista **não inclui
`runtime`**, `cache`, `data`, `config` nem `state` — `Ignore.match` cobre
apenas nomes de pasta genéricos (`node_modules`, `dist`, `build`, `target`,
`.cache`, …) e globs como `**/tmp/**` e `**/logs/**`. Como a HOME do agente
não tem `.gitignore`, o FFF em `aiMode` também não tem o que respeitar.
Excluir `runtime/` e `logs/` da árvore reduziria a Location de **243.641
arquivos / 18,69 GB para 521 arquivos / 0,02 GB** — 99,79% dos arquivos e
99,88% dos bytes. São reduções do inventário, não estimativas de economia
de memória. O watcher geral do Parcel exige VCS e flag experimental.

**Reclaim e pressão.** `workingset_refault_file` chegou a 356.033, com
`pgscan` 670.926 e `pgsteal` 670.860 — o kernel escaneou e recuperou páginas
repetidamente para sustentar o cgroup perto do limite. O PSI do cgroup
registrou `some` total 9.478 e `full` total 8.288, ainda com avg10/60/300 em
zero no fim da janela. O `anon` do cgroup subiu de 611 para 936 MiB no
pico e estabilizou em ~790–807 MiB; a TUI anexada consumiu 295.374.848 bytes
no seu próprio cgroup, fora do limite histórico do servidor.

**Leitura para a 0037.** `file` dominou a subida, mas a origem ainda é
indeterminada. O banco histórico e os caches em `runtime/` são candidatos a
exclusão da busca genérica, não fontes de cache já confirmadas.

**Distinção entre os eventos de memória.** As medições não estabelecem
um mecanismo causal comum:

| Evento | `anon` | `file` | Outcome |
| --- | ---: | ---: | --- |
| OOM Docker 17/11 §7 (18:43 e 20:47) | 3.851 MiB no cgroup; vítima com 4,45 e 4,74 GiB de RSS anônimo | 328 MiB; 40 KiB no segundo | **OOM real**, `oom_kill`, processo morto |
| Corte nativo 18/11 §6 (Plano 3) | não atribuído | não atribuído | limite tocado, sem OOM, retorno preventivo |
| Observação nativa 20/11 §8.6 | 790–936 MiB | 3.802 MiB no pico | limite tocado, sem OOM |

O OOM histórico é **dominado por memória anônima**: a vítima tinha 4,45 e
4,74 GiB de RSS anônimo e o cgroup tinha apenas 40 KiB de cache de arquivo
no segundo evento. A medição nativa **não explica o OOM de 17/11**. O
gatilho imediato de §7 (`docker-buildx` no primeiro, `fff-scan` no segundo)
continua sem atribuição causal, e a hipótese de amplificação de histórico e
diffs do V1 (§7.10, prioridade 2) permanece a candidata para o crescimento
anônimo. **A origem da memória acumulada nos OOMs históricos segue
indeterminada.** Sua reprodução fica fora da prioridade de refatoração
nativa definida no [Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

**Hipótese de remediação a validar** (não aplicada nesta observação): excluir
`runtime/`, `logs/` e bancos de `~/.positronic` da varredura da Location, ou
restringir a raiz de busca sem alterar a Location lógica do attach. A
[fase 1 do Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-1--podar-árvores-internas-antes-da-varredura)
compara a poda sob carga equivalente, mantendo a qualificação instalada
no Plano 3.

### 8.7 Limites desta observação

Uma abertura de TUI com um turno de prompt, em uma Location que é o HOME do
agente, sem MCP ativo para o projeto e sem carga representativa de indexação
por projeto. Não houve repetição de turnos, nem crescimento sustentado além do
pico único, nem OOM. A contribuição da varredura não foi isolada e a
remediação proposta não foi testada.
