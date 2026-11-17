# Plano 2 — Diagnóstico e correção de memória do servidor Docker (0037)

| Campo | Valor |
| --- | --- |
| Data | 2026-11-17 |
| Status | Evidência operacional preservada. Execução depende da conclusão do Plano 1. |
| Owner e único decisor | Bill Kopp |
| Pré-requisito | [Plano 1 — Estabilização funcional das issues 0037 a 0040](./POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) |
| Escopo | Crescimento de memória no servidor Docker, desde o startup até o período após tarefas e desconexão da TUI. |

## 1. Objetivo e sequência

Identificar quais operações e alocações levam o servidor ao limite do cgroup,
corrigir o mecanismo demonstrado e medir o efeito em carga comparável. Iniciar
M0 após concluir a correção e a qualificação funcional de 0038–0040 e de
launcher/recuperação da 0037 no Plano 1. Usar a imagem e configuração
qualificadas como referência. A série de 17/11 é evidência histórica, com
outra imagem e carga de uso real.

Ordem de execução: M0 (baseline e instrumentação), M1 (startup e FFF),
M2 (execução, histórico e serviços), M3 (correção), M4 (carga prolongada) e
M5 (qualificação instalada). Ajustar a ordem dos experimentos conforme a
medição. Reusar a validação funcional do Plano 1 para superfícies sem delta.

## 2. Evidências e hipóteses

O cgroup de 5 GiB já atingiu o limite antes da primeira amostra pré-TUI.
Essa amostra, aos 4 min 27 s de execução, tinha 2,75 GiB de cache de arquivos,
1,14 GiB de slab recuperável e 998 MiB anônimos. A memória anônima ficou entre
958 e 1.009 MiB nas amostras pré-TUI. No OOM pós-reboot, o kernel registrou
somente 40 KiB de cache de arquivos e 4,74 GiB de RSS anônimo em `opencode`.
Os perfis de startup e de OOM precisam de medidas próprias.

| Hipótese | Evidência disponível | Como distinguir |
| --- | --- | --- |
| FFF por Location, raiz ampla, rescans e descarte tardio | Inicialização global antes da TUI, seis inicializações para dois diretórios e `fff-scan` como alocador no gatilho do segundo OOM observado | Comparar FFF e ripgrep na mesma imagem. Medir raízes, arquivos, leituras, scans, CPU por thread e vida dos índices. |
| I/O de SQLite e outros arquivos no startup | Cache de arquivos alto na primeira amostra e banco de aproximadamente 2,8 GiB. A série não identifica os arquivos lidos. | Medir leituras por arquivo desde o start e comparar bancos sintéticos de tamanhos distintos com a mesma árvore e perfil de busca. |
| Histórico, diffs e serialização V1 por passo | O runner hidrata o histórico antes de filtrar a compactação. Diffs repetidos ocupam cerca de 36,25 MB nos eventos da sessão observada. | Variar tamanho de histórico e diffs com provider determinístico e perfilar alocações por turno e após a conclusão. |
| SSE, escopos por Location e MCP | Há filas SSE sem limite e cache por diretório. Houve dois conjuntos MCP e crescimento após a TUI sair. | Separar cliente lento/desconectado, cardinalidade de Locations, MCP saudável e falha isolada. Contar filas, listeners, clientes, processos e finalizadores. |

Os gatilhos imediatos dos OOMs observados foram diferentes. A causa do
acúmulo anônimo ainda precisa ser demonstrada. Os detalhes, inclusive
limites de atribuição, estão no §7 e no
[relatório consolidado](../reports/POSITRONIC_ISSUE_0037_MEMORY_OBSERVATION_2026-11-17.md).

## 3. Medição e isolamento

### M0 — Fixar baseline funcional e observar desde o primeiro segundo

- [ ] Registrar commit, tree, build record, imagem, versão servida, Engine,
  CID/start, Bun, FFF, limites, HOME sintético, fixture e árvore montada.
  Fixar tamanho do banco e da árvore, concorrência, payload e sequência.
  Registrar regime de cache frio/aquecido de cada execução.
- [ ] Preparar observador externo antes de iniciar a fixture. Registrar eventos
  de criação/start, primeiras amostras com resolução suficiente para o startup,
  depois série a cada 10 s e finalização mesmo após morte. Incluir
  `memory.current/stat/events`, swap, PSI, CPU, PIDs e threads, RSS/PSS,
  descritores e eventos de lifecycle.
- [ ] Medir heap Bun, memória externa/ArrayBuffers, buffers e alocações nativas
  quando disponíveis. Registrar CPU por thread, leituras por processo/arquivo
  com nomes sanitizados, bytes de audit, identidade do componente e custo da
  instrumentação. Medir também o baseline com a instrumentação ativa.
- [ ] Capturar perfis com margem em fixture. Manter dados brutos, perfis e
  snapshots em armazenamento privado com rotação limitada e hashes.
  Publicar só agregados e classes de retentores, sem conteúdos de sessão.

### M1 — Separar startup, trabalho do indexador e aquecimento do cache

- [ ] Iniciar a mesma imagem com TUI fechada e FFF normal, depois com
  `OPENCODE_DISABLE_FFF=1` no servidor. Usar a mesma árvore, banco, limite
  e sequência. O backend ripgrep também enumera arquivos. Comparar cache,
  slab e memória anônima separadamente.
- [ ] Registrar início/fim e motivo de cada scan, Location, raiz efetiva,
  contagem de arquivos, índices ativos e descarte. Repetir attach, abertura de
  projeto, rajadas controladas de mudanças de arquivos e desconexão. Comparar
  raiz global e escopo de projeto em fixtures verificáveis. Isolar acessos ao
  SQLite da varredura de arquivos.
- [ ] Se a hipótese se confirmar, testar uma mudança por vez, como limitar
  raízes, adiar a inicialização até a busca ou corrigir o ciclo de vida de
  índices. Qualificar troca de versão somente com reprodução e evidência de
  que altera o mecanismo observado.

### M2 — Separar histórico, tarefas, SSE e serviços de fundo

- [ ] Comparar idle confirmado, attach/reopen, muitas sessões novas e uma
  sessão longa com outputs e diffs grandes. Executar histórico/paginação,
  ferramentas locais e subtarefas, com provider sintético passando pelos
  runners reais. Controlar V1/V2, snapshots e quantidade de Locations.
- [ ] Medir bytes hidratados, serializados e retidos por passo, incluindo
  compactação, context epochs, eventos, projeções e buffers da chamada.
  Capturar CPU e perfis no período após conclusão/desconexão. Verificar
  drains, pendências e serviços de fundo antes de classificar o período como idle.
- [ ] Isolar SSE lento e desconexão, MCP saudável e falha persistente, e
  transições de Location. Correlacionar filas, listeners, fibers, clientes,
  tentativas, cache e finalização. Rastrear pai, finalidade e duração de
  processos Docker/Compose/Buildx. Comparar sua memória com a do servidor.

## 4. Correção e verificação causal

### M3 — Aplicar uma correção focada

- [ ] Reproduzir o crescimento de forma repetível e associá-lo à operação e
  às alocações medidas. Se o perfil apontar para Bun ou dependência, fixar a
  versão e obter a menor reprodução representativa.
- [ ] Corrigir a causa demonstrada e comparar antes/depois com a mesma carga.
  Verificar pico, memória após estabilização, duração e inclinação do
  crescimento em ciclos repetidos. Cobrir regressões funcionais afetadas,
  preservando histórico, compactação, limites de Location e lifecycle de MCP.
- [ ] Aplicar as regras de catálogo/ADR para fontes incorporadas e regenerar
  SDK somente se o contrato afetado exigir. Rodar testes e typecheck nos
  pacotes alterados. Registrar imagem exata do ensaio e eventual delta de
  configuração. Alterar limite, swap ou política de restart é contenção
  operacional e não serve como evidência de correção.

## 5. Qualificação

### M4 — Carga representativa e prolongada

- [ ] Comparar baseline e candidata em fixture no mesmo Engine/runtime e
  limite de 5 GiB. Medir cenários isolados e um fluxo combinado por pelo menos
  **12 h após aquecimento**, com janelas de repouso entre ciclos. Registrar
  picos, tendência, ciclos de GC observáveis, pressão, cache e RSS/heap.
- [ ] Definir um corte seguro antes de rodar carga sintética. Considerar
  memória anônima, margem efetiva, reclaim e PSI além de `memory.current`,
  pois o baseline bruto já ultrapassava 90% com cache recuperável. Atingir o
  corte durante a carga conta como falha do ensaio. Preservar a série.
- [ ] Demonstrar estabilização ou retorno a faixa comparável entre ciclos,
  sem crescimento sustentado inexplicado nem OOM na carga registrada.
  Exercitar em fixture a recuperação segura em caso de OOM se o tipo de saída
  mudar o contrato de recuperação medido no Plano 1.

### M5 — Qualificar instalação autorizada

- [ ] Construir candidata OCI limpa e conferir identidade e build record.
  Seguir os procedimentos de identidade, drain, backup, rollback e update
  existentes. Reusar a qualificação do Plano 1 onde artefatos e fluxos forem
  equivalentes.
- [ ] Confirmar Engine, imagem, versão servida, saúde, MCP e fluxo na TUI
  recém-aberta. Observar startup e uso normal com coleta apropriada.
  Registrar desvios e resultados, sem provocar OOM na instalação operacional.

## 6. Registro e critério de encerramento

Registrar por etapa o artefato, ambiente, comandos, duração, cenários,
resultados e limites da evidência. O Plano 1 registra a entrega funcional
da 0037. Para encerrar a issue, este plano deve registrar operação que causa
o crescimento, mecanismo de alocação, efeito da correção sob carga
equivalente e qualificação da instalação. A janela de 12 h sem OOM é uma
parte da evidência operacional.

O §7 preserva a observação de 17/11. Seus estados de execução, horários e
autorizações descrevem o momento do registro. Os experimentos propostos
seguem pendentes após o desmembramento documental.

## 7. Observação operacional de 0037 — 2026-11-17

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

O [relatório consolidado de 17/11](../reports/POSITRONIC_ISSUE_0037_MEMORY_OBSERVATION_2026-11-17.md)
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
   [o indexador](../../../packages/core/src/filesystem/search.ts#L120) com
   `Location.directory`, desativa cache mmap e indexação de conteúdo e
   chama `destroy()` no finalizador. [O mapa de Locations](../../../packages/core/src/location-services.ts#L86)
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
   no V1.** O [loop](../../../packages/opencode/src/session/prompt.ts#L1206)
   chama `filterCompactedEffect` por passo. [O filtro](../../../packages/opencode/src/session/message-v2.ts#L574)
   recebe um array que `stream()` já preencheu com todas as páginas e
   partes. Compactar o contexto não evita esse carregamento. O
   [resumo](../../../packages/opencode/src/session/summary.ts#L102) também lê
   todo o histórico antes de selecionar o turno. [O diff](../../../packages/opencode/src/snapshot/index.ts#L546)
   carrega blobs completos e monta patches com contexto integral. Na sessão
   observada, 784 partes somavam 2,10 MB de JSON e os 673 eventos
   `message.updated.1` somavam 36,56 MB, dos quais 36,25 MB (~99%) eram
   `info.summary.diffs`. O total dos diffs na projeção atual era 0,69 MB.
   É amplificação medida de serialização/persistência. Medir alocações por
   turno e sua duração antes de atribuir a ela os GiB do processo.
3. **Prioridade secundária: fila SSE e estado MCP por diretório.** A
   [fila SSE por conexão](../../../packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts#L27)
   é ilimitada e filtra por Location após enfileirar. Há finalizador de
   unsubscribe. Medir profundidade/bytes, listeners e fechamento após
   desconexão antes de inferir backlog ou vazamento. O
   [cache de InstanceState](../../../packages/opencode/src/effect/instance-state.ts#L26)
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
