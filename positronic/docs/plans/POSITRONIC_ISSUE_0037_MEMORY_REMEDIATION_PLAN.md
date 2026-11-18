# Plano 2 — Diagnóstico e correção de memória do servidor nativo (0037)

> **Revisão 2026-11-17 — [ADR 0057](../decisions/0057-native-agent-runtime.md):** Investigar o processo nativo após a estabilização funcional: medir startup, repouso, tarefas e desconexão; separar RSS, memória compartilhada/cache, filhos e cgroup quando aplicável. Fixar baseline e orçamento reproduzíveis, identificar causa e comparar antes/depois. As medições OCI abaixo são evidência histórica, não baseline nativo nem prova causal.


| Campo | Valor |
| --- | --- |
| Data do registro inicial | 2026-11-17 |
| Status | Diagnóstico planejado. Refatoração em aberto até a conclusão do diagnóstico. |
| Owner e único decisor | Bill Kopp |
| Pré-requisito de execução | [Plano 1 — Estabilização funcional das issues 0037 a 0040](./POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) |
| Escopo | Consumo de memória do servidor nativo no startup, em repouso, durante tarefas e após a desconexão da TUI. |

O [registro histórico de reconexão e OOM](./deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md) preserva evidências e limitações; a qualificação de reconexão MCP está em [F6](./POSITRONIC_F6_0_EXECUTION_PLAN.md).

## Execução vigente para o alvo nativo

- [ ] Após o plano funcional, medir baseline nativo reproduzível com versões, HOME/DB de fixture, processo, filhos, cgroup e carga identificados.
- [ ] Isolar hipóteses de startup, banco, busca, histórico, MCP e SSE; fixar orçamento e comparar antes/depois com cenários repetíveis.
- [ ] Registrar causa e limites de evidência; testar launcher/serviço, recuperação e regressões sem alegar que mudança para nativo resolve OOM.

As seções anteriores ao redirecionamento arquitetural, inclusive checklists de implantação OCI, são mantidas abaixo como evidência histórica; somente requisitos compartilhados compatíveis com as etapas acima permanecem aplicáveis.

## Parte 1 — Diagnóstico aprofundado

### 1. Objetivo e evidência inicial

Identificar o que torna o startup caro e o que mantém a memória alta ou a
faz crescer ao longo da execução. A refatoração terá de reduzir o consumo
nas fases afetadas e manter o agente dentro de um orçamento verificável,
mesmo que o diagnóstico encontre mecanismos distintos ou um único gatilho
para os OOMs. Iniciar M0 após a correção e a qualificação funcional do
Plano 1. A release nativa e a configuração qualificadas serão o novo baseline. A
série de 17/11 preserva a evidência de outra imagem em uso real.

A primeira amostra pré-TUI, 4 min 27 s após o start, registrou **4,89 GiB**
no cgroup de 5 GiB, com **998 MiB anônimos**, 2,75 GiB de memória de arquivo
e 1,14 GiB de slab recuperável. Nas amostras pré-TUI, a anônima variou de
958 a 1.009 MiB. No OOM após a saída da TUI, o kernel registrou **4,74 GiB
de RSS anônimo** em `opencode` e 40 KiB de memória de arquivo no cgroup.
O baseline novo precisa explicar a composição, o pico e a pressão no
startup, além das alocações que persistem ou se repetem depois das tasks.
O §7 preserva a série e os limites da evidência. Veja também o
[relatório consolidado](../reports/POSITRONIC_ISSUE_0037_MEMORY_OBSERVATION_2026-11-17.md).

| Linha de investigação | Evidência ou caminho no código | Controle para distinguir |
| --- | --- | --- |
| Seed, bundle e inicialização de serviços | O entrypoint lê todos os assets do manifesto em paralelo antes de `execve`. O binário OCI agrega CLI, servidor e workers da TUI. A primeira amostra histórica chegou 4 min 27 s após o start. [Entrypoint](../../runtime/entrypoint.ts#L75) · [Build](../../../packages/opencode/script/build.ts#L159) | Separar preflight, seed, carregamento do binário, listener e primeira inicialização de cada serviço. Medir bytes efetivamente lidos e pico de cada trecho. |
| Banco, WAL e cache de arquivos | A instância observada tinha banco de aproximadamente 2,8 GiB. O código abre o SQLite em WAL, configura o cache da conexão, roda checkpoint passivo e aplica migrações. [Banco](../../../packages/core/src/database/database.ts#L22) | Preservar a árvore e variar tamanho do banco, tamanho do WAL e estado de migração em fixtures distintas. Atribuir I/O por arquivo, serviço e fase. |
| Busca, watchers e Location | Houve seis inicializações para dois diretórios e `fff-scan` no gatilho de um OOM. FFF cria o índice a partir de `Location.directory`. O backend ripgrep também mantém listas de paths. [Busca](../../../packages/core/src/filesystem/search.ts#L23) · [Locations](../../../packages/core/src/location-services.ts#L86) | Comparar FFF, ripgrep atual e um controle de fixture sem indexação permanente. Medir cardinalidade, IDs, raízes, scans, sobreposição, descarte e primeira busca. |
| Histórico, snapshot e diffs | O V1 hidrata histórico antes do filtro da compactação. Diffs repetidos representaram cerca de 36,25 MB nos eventos da sessão observada. [Análise do V1 no §7.10](#710-oom-pós-tui-e-análise-de-código--1711-2047-utc) | Variar histórico e volume de diffs separadamente com provider determinístico. Medir pico, cópias, bytes retidos e custo por turno. |
| Temporários, saídas e processos filhos | Existem armazenamento local de saída e caminhos que ainda materializam o texto ou blobs inteiros antes de gravar. Buildx encontrou o limite em outro OOM. [Truncamento](../../../packages/opencode/src/tool/truncate.ts#L85) · [Snapshots](../../../packages/opencode/src/snapshot/index.ts#L588) | Variar volume e taxa de saída, perfil de armazenamento e concorrência. Separar memória do processo principal, filhos e serviços externos. |
| SSE, MCP e trabalho após a task | A fila SSE por conexão é ilimitada. Houve MCPs em Locations global e de projeto, e trabalho no servidor após a saída da TUI. [Fila SSE](../../../packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts#L25) · [OOM pós-TUI no §7.10](#710-oom-pós-tui-e-análise-de-código--1711-2047-utc) | Variar clientes lentos, anexação e desconexão, cardinalidade de Locations, MCP saudável e falha persistente em fixture. Contar as filas, clientes e finalizações. |

### 2. Medição e isolamento

#### M0 — Fixar baseline funcional e preparar a coleta

- [ ] Registrar commit, árvore, build record, imagem, versão servida, Engine,
  CID e início da execução, Bun, FFF, limites e swap. Registrar Compose
  efetivo, raízes vistas pelo container, mounts, tipo de filesystem, XDG,
  `TMPDIR`, versões de schema, HOME sintético, tamanho da árvore e do banco,
  concorrência e sequência de ações. Usar dados sintéticos com volumes e
  distribuição comparáveis aos do histórico.
- [ ] Iniciar o observador externo antes do container. Marcar início e fim
  de preflight, seed, `execve`, listener, health, primeira Location e
  primeira requisição normal. Coletar amostras leves a cada 0,5–1 s no
  startup, a cada 10 s no regime estável, e marcar transições e término.
  Guardar `memory.peak` quando disponível para detectar picos entre
  amostras. Usar o mesmo relógio para correlacionar a série.
- [ ] Coletar `memory.current`, `memory.stat`, deltas de
  `memory.events{,.local}`, swap e PSI. Separar anônima, arquivo,
  `shmem`, páginas sujas/writeback, slab e refaults. `shmem` já está
  incluído em `file`. Comparar cgroups do servidor, TUI, reconciliador e
  MCPs, além do Engine e builder se participarem da operação. Medir PSS/RSS
  por processo, regiões de memória mapeadas, CPU por thread, I/O e FDs.
  Usar PSS para atribuir páginas compartilhadas entre processos.
  [Contabilidade do cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html#memory-interface-files)
- [ ] Registrar heap Bun vivo, memória externa/ArrayBuffers e indícios de
  alocação nativa e retenção do allocator. Correlacionar heap e RSS nos
  mesmos pontos de carga e repouso. Instrumentar tamanhos/idades de buffers,
  filas, índices e escopos sem guardar payloads. Comparar com uma execução
  instrumentada apenas pelo observador para estimar o custo dos perfis.
- [ ] Registrar os critérios de corte e o protocolo de comparação antes
  dos ensaios. Usar repetições pareadas, uma variável por comparação e
  condições frias e aquecidas documentadas. Repetir os contrastes usados
  para atribuição causal pelo menos três vezes, registrando dispersão e
  exceções. Usar isolamento de fixture para cache frio e manter o cache
  global do host intacto. Guardar traços, hashes e perfis com acesso restrito
  e rotação. Levar para o plano apenas agregados e classes de retentores.

#### M1 — Atribuir o custo desde o primeiro segundo

- [ ] Medir separadamente preflight/seed inicial e recorrente, assets e
  bibliotecas do produto, inicialização do core, banco/WAL, Locations e
  prontidão dos MCPs. Comparar HOME novo com HOME sintético já semeado e
  esquema corrente com migração pendente em cópias descartáveis. Separar
  bytes lidos e escritos por caminho de páginas que passaram a ser
  residentes, incluindo SQLite, snapshots, audit, arquivos da imagem,
  diretórios temporários e árvore dos projetos. Correlacionar `io.stat`,
  mapeamentos e traços breves de I/O por arquivo em fixture. Conferir
  também a enumeração de diretórios, que pode aquecer o slab com pouco I/O
  de conteúdo.
- [ ] Manter TUI fechada e controlar health checks, primeira requisição e
  rotinas de fundo. Variar banco/WAL com a árvore fixa, depois variar
  arquivos/Locations com o banco fixo. Comparar FFF e
  `OPENCODE_DISABLE_FFF=1` na mesma imagem. Se ambos enumerarem a árvore,
  usar um controle de diagnóstico sem índice residente e registrar seu
  delta de instrumentação. Medir raiz efetiva, diretórios ignorados,
  cardinalidade, scans e identidade do mapa e de cada índice. Após o idle
  sem cliente, medir também o custo da primeira busca e do primeiro attach.
- [ ] Inventariar as áreas graváveis e os caminhos quentes com categoria,
  bytes acumulados e escritos por ciclo, inodes, cache de páginas,
  proprietários, leitores e tempo de vida. Examinar o mount efetivo de
  cada caminho, inclusive o temporário da TUI. Onde uma área for de fato
  `tmpfs`, comparar com bind em disco em fixture mantendo bytes,
  consumidor e sequência. Onde já for disco, comparar leitura/gravação
  integral com fluxo em blocos, em protótipo de diagnóstico, e medir
  anônima, `shmem`, cache, I/O e latência.

#### M2 — Isolar o crescimento durante e depois das tasks

- [ ] Comparar idle confirmado, attach/reopen, abertura de projeto, uma
  tarefa curta, uma sessão longa, sessões concorrentes e ciclos de
  `/compact`, saída e retorno. Incluir subtarefas e tools com provider
  sintético pelos runners reais. Repetir V1 e V2 como cenários separados
  e manter o V1 como reprodução do caso histórico. Variar histórico,
  output, anexos e diffs separadamente, com e sem snapshots onde houver
  configuração suportada.
- [ ] Medir bytes consultados, hidratados, serializados e retidos por
  turno, incluindo projeções, compactação, context epochs e buffers do
  provider. Medir a memória após estabilização em janelas equivalentes.
  Distinguir aumento do heap vivo, crescimento de buffers externos ou
  alocações nativas e páginas que o allocator mantém após a liberação.
  Rastrear pai, finalidade e vida dos processos Docker, Compose, Buildx e
  outros filhos e correlacionar com a memória dos respectivos cgroups.
- [ ] Isolar SSE lento/reconexão, MCP saudável/falha persistente e mudanças
  de Location. Contar eventos por conexão e bytes pendentes, listeners,
  fibers, watchers, retries, clientes MCP, processos e finalizadores.
  Medir em torno do TTL de Location e dos timers relevantes. Confirmar
  drains, pendências, leases e jobs antes de classificar o período após
  a TUI como repouso. Verificar se cada recurso volta à faixa de referência
  e qual operação o recria.
- [ ] Se o perfil apontar para Bun ou uma dependência nativa, registrar
  versão, stack quando disponível, menor reprodução e comportamento
  com o componente habilitado e isolado. Se fatores individuais forem
  insuficientes, cruzar os dois de maior efeito com carga, duração e
  sequência iguais. Preservar resultados negativos e inconclusivos.

### 3. Entrega do diagnóstico

- [ ] Entregar uma série com o custo de startup, idle, pico em task e
  repouso após desconexão. Atribuir as parcelas dominantes a componentes e
  operações, com magnitude, fase, evidência e lacunas.
- [ ] Demonstrar os mecanismos que explicam a saturação reproduzindo o
  sintoma, acompanhando a alocação ou retenção e reduzindo o efeito ao
  isolar o fator em carga comparável. Registrar causas distintas quando
  houver. Separar causa, amplificadores e alocador que encontrou o limite.
  Se um efeito continuar sem explicação, registrar o próximo contraste
  necessário e manter a implementação da Parte 2 em aberto.
- [ ] Propor o orçamento para o perfil suportado de carga, com números
  absolutos de consumo, melhora em relação ao baseline e limites para
  CPU, disco e latência. Fixar a carga e os critérios antes de avaliar a
  candidata. Documentar qual opção da Parte 2 corrige cada mecanismo e
  quais mudanças são necessárias para atingir o orçamento, mesmo que
  tenham impacto fora do caminho que disparou o OOM.

## Parte 2 — Refatoração do agente (execução em aberto)

### 4. Opções de refatoração

Selecionar as opções após a Parte 1. O diagnóstico decide a correção
causal e a ordem dos lotes. A entrega exige reduzir a memória residente
e a pressão no startup e no uso prolongado. Se a correção causal deixar
o consumo acima do orçamento, aplicar também as opções que reduzam o
custo das operações relevantes.

#### 4.1. Usar a persistência com leitura e escrita em fluxo

`/home/bill/.positronic` e `/home/bill/Projects` são áreas de trabalho do
agente. Na configuração local de referência, o Compose monta esses
diretórios no mesmo caminho absoluto. O entrypoint já resolve XDG em
`$POSITRONIC_HOME/runtime/{data,config,state,cache}` e usa
`runtime/tmp` como temporário por padrão. O renderer de acesso direto
usa esse caminho como bind compartilhado com o Engine e renderiza para a
TUI um `/tmp` privado em `tmpfs`, de até 256 MiB. M0 confirma essa
topologia na implantação escolhida e mede o filesystem sob cada mount.
[Contrato OCI](../guides/docker-runtime.md#home-seed-e-assets) ·
[Compose local registrado](./closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#L651) ·
[Renderer](../../scripts/positronic-docker-access.py#L249)

| Conteúdo | Destino e proposta | Condição de adoção |
| --- | --- | --- |
| Estado autoritativo global | Reusar `/home/bill/.positronic` para bancos, journals, Memory, skills e config. Manter os paths canônicos. Ler por índice, cursor ou janela. Escrever referências quando um formato revisado separar metadados e dados grandes. | Preservar semântica, dados, permissões e backup. Qualquer migração de dados existentes exige um procedimento explícito, compatível com rollback. |
| Cache e índices derivados | Usar subdiretórios de `/home/bill/.positronic/runtime/cache`, por finalidade, fora das raízes de busca ou explicitamente excluídos. Chavear por Location canônica, versão e opções efetivas. Abrir sob demanda, consultar trechos e reconstruir em lotes. | Medir custo de reabertura e invalidação, RAM limitada, escrita, bytes e inodes em disco. Cache ausente ou incompatível permite reconstrução ou busca sob demanda. |
| Saída de ferramentas, diffs e anexos | Reusar o armazenamento existente de saída quando compatível. Gravar em disco desde a origem, em blocos e no ritmo que o destino suporta. Manter em memória uma prévia limitada e uma referência com escopo de sessão/Location. Ler o restante por intervalo, paginação ou stream. [Armazenamento de saída](../../../packages/opencode/src/tool/truncation-dir.ts#L4) | Aplicar limites por item e globais, retenção e consulta privada. Preservar referências de conteúdo durável. Expiração vale para itens descartáveis e precisa ter resposta explícita para a TUI e tools. |
| Temporários grandes e interoperabilidade Docker | Segregar temporários em áreas privadas por operação sob `/home/bill/.positronic/runtime/tmp` no disco do host. Usar caminhos absolutos compartilhados para os binds que o Engine precisa resolver. Se a medição encontrar dados grandes no `tmpfs` da TUI, separar esses dados em uma área privada em disco, preservando a extração e a carga de bibliotecas pelo UID da TUI. | Qualificar limpeza por dono e ciclo de vida, interrupção, concorrência e falta de espaço. Separar temporários exigidos por jobs ativos de resíduos que podem ser removidos após falha. |
| Dados do projeto | Usar `/home/bill/Projects/<projeto>` para artefatos e estado que pertencem ao projeto. Usar cache de trabalho local quando o consumidor depender da proximidade com o checkout. Excluir artefatos gerados das buscas, watchers, snapshots e contextos de build onde aplicável. | Usar o mecanismo de ignore de cada consumidor e verificar o efeito. Manter conteúdo sensível e estado global no HOME privado. Evitar que artefatos derivados entrem em commits por padrão. |
| Imagem OCI | Manter binários, bibliotecas, helpers auditados, manifestos e defaults da release na imagem imutável. Usar as cópias já instaladas no HOME para skills/config. Inventariar catálogos, recursos da UI e outros assets opcionais que o servidor de fato carrega. Avaliar leitura sob demanda e verificação em fluxo com concorrência limitada. | Medir bytes lidos, páginas residentes e tempo de boot. Preservar proveniência, verificação de hashes e seed de arquivos ausentes. Considerar separar os entrypoints de servidor e TUI se o perfil confirmar custo carregado pelo servidor. |

Na revisão `752421467c`, os 20 arquivos versionados de templates e config
de exemplo que alimentam o manifesto somam **89.613 bytes**. É o tamanho dos
arquivos de origem, anterior ao empacotamento. Mover esses arquivos isoladamente
tem potencial pequeno diante dos GiB observados. O perfil deve abranger
também páginas do executável, inicialização dos módulos e leituras de dados
persistentes. [Empacotamento dos assets](../../build/package.ts#L6)

Mover bytes entre diretórios que já estão em disco ou reduzir o tamanho
da imagem altera sobretudo armazenamento. Para reduzir RAM de forma
mensurável, é preciso evitar materializações inteiras, limitar o número
de operações simultâneas ou retirar dados grandes de um `tmpfs` efetivamente
em uso. Um bind em disco também usa cache de páginas e pode gerar pressão
por escrita ou reabertura. Medir RAM, `shmem`, arquivo, I/O, disco e latência
no mesmo ensaio. [Contabilidade do cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html#memory-interface-files)

Para arquivos gerados, prever gravação temporária seguida de publicação
atômica, cotas em bytes e inodes, retenção por classe, limpeza limitada e
comportamento explícito quando faltar espaço. Validar ownership e permissões
privadas, conservar arquivos referenciados e excluir caches reconstruíveis
do backup. Verificar que arquivo parcial, cache incompatível ou interrupção
durante uma escrita têm recuperação definida. O uso dessas duas áreas não
exige montar o HOME pessoal inteiro ou alterar os mounts de credenciais.

#### 4.2. Reduzir o conjunto de trabalho residente

| Opção de refatoração | Desenho candidato | Prova e contrapartida |
| --- | --- | --- |
| Startup menor | Adiar imports pesados de comandos, workers e recursos de TUI no caminho `serve`. Inicializar serviços opcionais no primeiro uso e dividir a build apenas se imports tardios forem insuficientes. Distinguir saúde do listener de prontidão de cada recurso que o contrato exige. [Imports do CLI](../../../packages/opencode/src/index.ts#L1) · [Build OCI](../../../packages/opencode/script/build.ts#L159) | Reduzir pico antes e depois do listener. Medir primeira ação e health, mantendo compatibilidade de launcher, CLI, autoridade de startup e TUI. |
| Busca sob demanda e índices com teto | Começar por buscas pontuais com limites de saída, streaming e cancelamento. Indexar só raízes úteis ao caso de uso. Compartilhar índice compatível para a mesma raiz e política com contagem de usuários, limite de instâncias/bytes, TTL e descarte. Consolidar pedidos simultâneos de scan. Avaliar índice paginado em disco somente se a busca pontual ou o cache pequeno falharem nas metas de latência. | A memória deve estabilizar à medida que mais projetos forem visitados e o tamanho da árvore crescer dentro do perfil declarado. Medir latência, cobertura, invalidação e sobreposição de scans. Preservar isolamento de Location e ignorar temporários, caches e diretórios gerados conforme o contrato de busca. |
| Histórico e diffs proporcionais ao turno | No V1, achar o corte da compactação antes de hidratar as partes, buscar apenas a janela necessária e montar resumos por turno. No V2, aplicar a mesma disciplina às projeções onde M2 comprovar custo, preservando a preparação de cada turno. Paginar histórico para a TUI, limitar previews e gerar diffs por arquivo ou em fluxo. Avaliar referências versionadas a blobs de diff para evitar cópia integral a cada evento quando o diagnóstico justificar mudança de contrato. | Comparar bytes por turno, alocações, replay, paginação e recuperação de sessões antigas. Preservar `/compact`, contexto visível ao provider, snapshots e a integridade dos eventos e blobs. |
| Buffers, filas e concorrência limitados | Aplicar teto por item e teto agregado ao capturar saídas, preparar requests, serializar eventos e iniciar trabalhos pesados. Filtrar por Location antes de enfileirar SSE. Limitar por bytes e contagem. Ao saturar, sinalizar e resincronizar clientes lentos a partir da fonte suportada de estado/eventos, com contrato explícito de cursor e reconexão. Aplicar admissão e cancelamento nas operações caras com o mecanismo já existente quando possível. | Sob saída grande, rajadas, clientes lentos e sessões concorrentes, provar teto, retomada e cancelamento. Preservar ordem e entrega das operações duráveis e manter a pressão de um cliente fora da execução do runner. |
| Vida útil de escopos e MCP | Colocar orçamento nos serviços mantidos por Location e fechar watchers, fibers, buffers e clientes quando o último usuário liberar o escopo e o TTL vencer. Evitar dupla inicialização compatível. Validar rotas de erro e retries prolongados. | Confirmar que recursos liberados não se acumulam entre ciclos. Preservar drains, leases e distinção entre MCP global e MCP de projeto. Aplicar as regras de ownership antes de qualquer descarte. |
| SQLite e manutenção proporcionais à operação | Ajustar índices, selects por coluna, paginação e momentos de checkpoint/manutenção conforme I/O e planos de consulta medidos. Avaliar tamanho do cache por conexão e concorrência. Separar abertura normal de migrações que precisem percorrer dados quando o contrato permitir. | Medir tempo de startup, páginas tocadas, tamanho de WAL, latência e escrita. Preservar durabilidade, WAL e recuperação. Registrar custo de migração e cold start. |
| Isolar trabalhos pesados quando houver evidência | Se alocações nativas ou picos de trabalho impedirem o servidor de ficar no orçamento, avaliar subprocessos de vida curta ou workers em cgroup próprio para busca/diff/build aptos à separação. Usar fila, prazo, limite de recursos e cancelamento. `opencode serve` continua sendo a autoridade de sessão, estado e API. | Medir o total de memória do agente no host, com worker, dupla serialização, IPC e I/O. Exigir melhora do conjunto e isolamento de falha do trabalho, além do ganho no cgroup do servidor. |

A sequência inicial a considerar é corrigir o mecanismo demonstrado,
limitar materializações e paralelismo, e adiar trabalho que a medição
mostrar desnecessário no boot. Mudanças de schema, novos processos e
divisão de artefatos ficam para os casos em que os ganhos medidos
justifiquem o custo de compatibilidade e operação.

### 5. Execução e qualificação da refatoração

#### M3 — Selecionar lotes após o diagnóstico

- [ ] Registrar para cada lote o mecanismo, o orçamento que atende, os
  caminhos e contratos afetados, o teste pareado esperado e o procedimento
  de reversão. Começar pela menor mudança que corrige o mecanismo medido.
  Adicionar mudanças para cumprir o orçamento de startup, idle e carga
  definido no §3. Comparar tanto os lotes quanto a candidata
  combinada, incluindo custo da primeira ação após inicialização tardia.
- [ ] Preservar layout, integridade e acesso aos dados existentes. Para
  schema, protocolo, defaults ou artefatos alterados, aplicar as regras
  vigentes de ADR, catálogo e geração de clientes quando cabíveis.
  Exercitar acesso a dados legados e falhas de disco, se afetados.
  Verificar o delta nos pacotes envolvidos e versionar artefatos
  e configuração para repetir a comparação.

#### M4 — Demonstrar consumo menor e estável sob carga

- [ ] Comparar baseline e candidata na mesma máquina e Engine, com teto
  de 5 GiB no cgroup do servidor e o mesmo regime de swap. Usar as
  mesmas fixtures e operações de M1/M2. Após aquecimento, manter fluxo
  combinado por **pelo menos 12 h**, com repouso entre ciclos. Registrar
  picos, p95, faixas de repouso, tendência, pressão, latência, CPU, bytes
  lidos/escritos e ocupação dos diretórios. Incluir cgroups auxiliares no
  total do agente e discriminar o que o Engine/builder consumiu em seu nome.
- [ ] Fixar no §3 metas para startup frio/aquecido, idle confirmado,
  tarefa típica, saturação controlada e retorno ao repouso. Para o perfil
  local de 5 GiB, avaliar anônima em idle de até **768 MiB** e p95 da
  anônima durante a carga típica de até **1,5 GiB**. Avaliar um
  teto de **4 GiB** para o pico bruto no startup controlado e para o p95
  bruto na carga normal aquecida. São propostas para calibrar no
  diagnóstico, com ganho material sobre o baseline e metas de PSI,
  latência de primeira ação, I/O e disco registradas antes de comparar.
- [ ] Exigir zero OOM/oom_kill, ausência de pressão sustentada no limite
  e retorno a uma faixa de repouso estável a cada ciclo, dentro da margem
  de variação fixada no baseline. Publicar o pico bruto junto da
  composição. Sustentar o ganho sem GC forçado, restart periódico,
  aumento de limite ou transferência da mesma RAM a outro processo.
  Validar corte seguro na fixture antes de rodar a carga. Atingi-lo
  constitui falha do cenário.
- [ ] Validar regressões nas superfícies afetadas, inclusive primeiro
  attach, busca, alterações de projeto, histórico, compactação, SSE e
  MCP conforme os lotes escolhidos. Exercitar em fixture o caminho de
  recuperação se o contrato de saída medido no Plano 1 mudar.

#### M5 — Qualificar instalação autorizada

- [ ] Construir candidata OCI limpa e conferir identidade e build record.
  Seguir os procedimentos vigentes de drain, backup, rollback e update.
  Reusar a qualificação do Plano 1 onde artefatos e fluxos forem
  equivalentes. Se houver novos mounts ou caches, verificar filesystem,
  UID/GID, montagem, reconstrução e restauração antes do corte.
- [ ] Confirmar Engine, imagem, versão servida, saúde, MCP e fluxo na TUI
  recém-aberta. Medir startup e uso normal com coleta apropriada e
  registrar desvios. Reservar cenários de saturação para fixtures.

### 6. Critério de encerramento

O Plano 1 registra a entrega funcional da 0037. A entrega de memória
registra os mecanismos demonstrados, os lotes aplicados, a redução
absoluta e relativa sob carga equivalente, estabilidade, margem de
memória, custo em disco/CPU/latência e qualificação da instalação.
Completar 12 h sem OOM é parte da evidência. O fechamento também exige
cumprir o orçamento de consumo e preservar os fluxos afetados.

O §7 preserva a observação de 17/11. Seus estados, horários e autorizações
descrevem o momento do registro.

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
