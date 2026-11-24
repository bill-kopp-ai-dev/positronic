# Plano 8: Refatoração de memória do agente nativo (0037)

> **Encerramento administrativo — 2026-11-24:** encerrado por decisão explícita do operador Bill Kopp. Este registro arquivado preserva resultados, critérios não atendidos e limites; o encerramento não afirma conclusão técnica nem qualificação que não tenha sido demonstrada.

**Status:** fases 0–15 executadas no escopo registrado; a Fase 15 está
encerrada com o registro da Etapa 15.5. A implementação da
fase 5 está concluída; faltam uma verificação curta da TUI e a série de
retenção na fixture, ambas delimitadas na Fase 15. A Etapa 15.1
(artefatos e perímetro isolado) foi executada em 2026-11-21: identidades
conferidas, cópias congeladas e validadas dos dois lados e preflight de
atribuição aprovado. A Etapa 15.2 foi executada em 2026-11-21: o harness
existente foi adaptado aos marcos de 15.3 e à forma de 15.4, sem alterar o
binário, com quatro correções de perímetro que eram da fixture e duas
lacunas registradas (catálogo da Location sem provider, portanto chat não
verificado; paginação mista longa fora do escopo). A primeira lacuna foi
diagnosticada em 2026-11-21 e é **artefato de instrumentação**: o catálogo
V2 é populado por um boot de plugin por Location que corre depois da
primeira resposta, e a sonda da 15.2 leu o estado anterior a esse boot;
com o catálogo populado, a candidata produz turno real contra o stub
local. A Etapa 15.3 foi executada em 2026-11-21: Home, lista e retomada da
sessão mista reconhecíveis (conteúdo legado só após rolagem para cima),
chamada de diff ausente na hidratação com a sidebar oculta e presente ao
abrir a sidebar, e dois turnos curtos consecutivos com resposta na TUI,
persistência e retorno a ocioso sobre o stub local. A lacuna do catálogo
ficou fechada como artefato de instrumentação (catálogo pronto na 2ª
consulta: 103 modelos, 5 provedores). A Etapa 15.4 foi executada em 2026-11-21: seis ciclos com o mesmo
servidor e o mesmo pai, sem restauração entre ciclos, com platô de repouso
atingido nos seis (124,2 s a 123,6 s, mínimo de 120 s fixado antes da
rodada) e **ausência de crescimento detectável** em `memory.current` e em
`anon` na referência dos ciclos 1–2 contra os ciclos 5–6 (crescimento
negativo nas duas métricas, dentro de `max(16 MiB, 5%)`); pico global
exato do pai de 1.044,9 MiB, swap zero e nenhum evento `max`/`oom`.
A Etapa 15.5 foi executada em 2026-11-21 e **encerra a fase**: vereditos
separados — TUI **aprovado**, retenção **aprovada**, tetos **falhos no
teto normal** de 1.024 MiB e **aprovados no teto global** de 1.536 MiB.
A lacuna de `memory.peak` por janela foi resolvida sem refazer a série:
o reset por janela não surte efeito neste kernel (escrita aceita,
contador monotônico em 1049 amostras; confirmado em cgroup isolado com
200 MiB alocados), mas o contador é monotônico e exato, o que permite
reconstruir o pico exato de cada janela a partir dos artefatos
preservados. Três janelas normais de TUI anexada excedem o teto normal
(`cycle-1` 1.037,7 MiB, `cycle-2` 1.040,9 MiB, `cycle-4` 1.044,9 MiB), e
as demais ficam inconclusivas por limite herdado acima do teto.
Limites: os ciclos em uma Location não reproduzem uso instalado
prolongado. A paginação mista longa, o
conteúdo do painel “Modified Files” e o streaming parcial permanecem
registrados como evidência ausente e não como regressão observada. A comparação integrada
de 2026-11-21 confronta a candidata com a release pré-refatoração, em
pares, e isola o mecanismo da queda de `file`; ela não substitui a
verificação da TUI nem a série de
retenção. A meta no uso prolongado instalado segue em aberto no Plano 3. O
risco residual do feed legado `/global/event` foi corrigido no checkout em
`377db37e5e` e documentado na ADR 0038; essa correção não equivale a
qualificação da instalação operacional. A fase 0 foi reexecutada com
instrumentação corrigida e banco representativo, e está qualificada. A fase 2
provou o comportamento sob demanda e **não** produziu ganho de memória
observável no seu perímetro; a fase 3 entregou a listagem leve de sessões
(12.629.137 → 52.597 bytes por página com diffs grandes, pico da janela
407,1 → 328,4 MiB) e **não** move o pico global do agente. A fase 4 confirmou
`anon` como origem dominante da composição e caracterizou a contribuição da
TUI na fixture, mas não identificou objetos JS vivos; o pico do bloco de
cargas variou entre execuções equivalentes. A fase 6 fechou o recall opt-in:
a releitura repetida do grafo por consulta foi eliminada (192 → 1 leitura
integral por operação no backend de documento; 192 → 0 no SQLite), com ganho de
processo medido em fixture, sem tocar o consumo do agente instalado. A fase 7 paginou o fluxo durável de eventos: o
histórico de um agregado deixou de ser materializado em uma leitura (bytes
simultâneos no maior lote 31,5 MiB → 242,3 KiB; pico de processo −30 MB), com
a latência do replay integral a frio como custo (70 ms → 230 ms). A fase 8
encerrou a leitura V1 na fronteira de compactação: com compactação válida, a
construção do contexto lê 3 páginas em vez de 9 (sessão de 400 mensagens) e
hidrata 101 partes em vez de 401, com pico de processo −13 MiB e latência
menor; o contexto entregue é o mesmo. A fase 9 preparou o contexto V2 em
lotes: a sessão projetada passa a ser lida por páginas e transformada por
página, de modo que as linhas brutas e as mensagens decodificadas da sessão
inteira não coexistem com a representação do provider (coexistência no
percurso de 1000 mensagens: +48,9 → +0,9 MiB), a cópia serializada do request
deixa de existir e o request que seria compactado não é montado; o request, a
estimativa e a ordem de requisições são os mesmos, com o controle V2 da fase
como referência. A fase 10 gerou os diffs por arquivo com orçamento de
bytes: a prévia de apresentação usa contexto finito e é lida em lotes
limitados por bytes, com leitura progressiva da saída do Git; o patch
materializado encolhe 468× no percurso de 40 arquivos e 98× no de 200, e o
resumo V1 passa a ler as mensagens do turno em vez de hidratar a sessão
inteira; o diff completo de um arquivo é lido sob demanda. A fase 11 aplicou
orçamento em bytes na origem da saída de tools: a escrita no armazenamento
gerenciado passou a ser incremental, com contrapressão e limpeza do arquivo
parcial; o campo `structured`, que antes atravessava o limite de texto sem
ser medido, passa a ter orçamento próprio e a virar referência explícita
quando excede; o shell deixou de capturar a saída em memória e passa a
gravá-la na origem; a prévia encolheu (51.200 → 25.556 B) e a latência da
tool caiu (75–84 → 22–27 ms) na reprodução dos 524.288 bytes da fase 4. A
medição é de processo, em fixture, e o sinal de RSS não separa o ganho de
memória nessa escala (512 KiB), que fica em aberto. Atribuição
por objeto e causa do OOM instalado seguem sem explicação.

Base de diagnóstico: [Plano 2](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md), em especial a observação instalada de 19/20 de novembro.

## Decisões do owner — 2026-11-20

Bill decide, sobre a análise da documentação do plano:

1. **A meta permanece sobre `memory.current` total**, sem descontar
   `inactive_file`. A parcela `file` conta contra o teto mesmo quando
   reclamável. A observação instalada do
   [Plano 2 §8.3](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
   mediu `file` de 3,2 GiB contra `anon` de 630 MiB num banco de 2,9 GiB.
   **Efeito dessa escolha, medido na reexecução da fase 0:** com o mesmo
   banco representativo, `file` ficou em 29,1 MiB e o consumo foi 95%
   `anon`. A meta sobre o total é, portanto, limitada por `anon` e não por
   `file` no perímetro de fixture. A fase 4 orienta a prioridade das
   mudanças de materialização, sem atribuir a elas todo o consumo anônimo.
   A fase 14 precisa demonstrar seu efeito residente separadamente.
2. **A fase 0 é reexecutada antes da fase 2**, com a atribuição de cgroup
   corrigida e banco representativo. A execução anterior não produziu
   referência utilizável, e o fechamento exige "recuperar a referência da
   fase 0".
3. **As duas lacunas da análise entram no plano** como fases 4 (diagnóstico) e 14 (log durável):
   nenhuma fase tratava a tabela `event` de 2,2 GiB, e não havia
   atribuição causal das alocações — a lacuna nomeada no
   [Plano 2 §7](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md).

**Pendências incorporadas:** este plano cobre a referência na fase 0,
retenção por Location na fase 13 e a série limitada em fixture na fase 15.
A investigação adicional depende de sinal medido; a observação de uso
prolongado na instalação fica no Plano 3. A fase 5 recebe a lacuna de
histórico da 0039, vinda de E2 do Plano 1 via Plano 3. Launcher,
supervisão, prontidão do executor, recuperação e qualificação instalada
continuam no [Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md).
O perfil com MCP também permanece no Plano 3 quando pertinente à
qualificação instalada, sem compor a meta isolada deste plano.

## Objetivo e escopo

Decisão de Bill: reduzir o consumo do agente para **no máximo 1 GiB
(1.024 MiB) em uso normal** e **1,5 GiB (1.536 MiB) nos picos**. O escopo
inclui `opencode serve`, a TUI quando aberta e subprocessos do agente; exclui
servidores MCP, Percival e ferramentas de medição. O foco são os eventos
nativos de 18/11 e 20/11. A evidência OCI de 17/11 permanece como histórico,
sem exigir sua reprodução para qualificar a refatoração nativa.

## Medição e verificações

- Medir no **cgroup v2 pai exclusivo do agente**, com servidor e TUI em
  subgrupos identificados. Usar `memory.current` e `memory.peak` do pai,
  sem somar picos independentes nem descontar `inactive_file`. Registrar a
  decomposição `anon`, `file` e `kernel`, os deltas de `memory.events` e
  PSI para interpretar as mudanças. Medir sem swap e sem limites efetivos
  (`memory.high` ou `memory.max`, inclusive em ancestrais) que comprimam
  a medição. Se houver pressão externa relevante ou contato com o limite
  da fixture, não usar a rodada para demonstrar a meta. Não alterar o
  limite da instalação.
- **Uso normal:** depois da prontidão, incluir repouso, TUI aberta na Home,
  lista de sessões, reabertura de conversa recente e chat curto repetido no
  mesmo projeto. **Pico:** incluir partida fria, primeiro attach/turno,
  histórico longo, busca em árvore grande, alternância de Locations e um
  turno com diff ou saída grande. Incluir um heartbeat no cenário pertinente
  se fizer parte do perfil representativo, não misturá-lo à baseline ociosa.
  Fixar carga, estado inicial, condições de cache e critérios de início
  e fim de cada janela antes de medir. Marcar separadamente primeiro
  attach, Home já utilizável e primeiro turno. Incluir ciclos equivalentes
  para comparar os patamares após repouso. Não reclassificar janelas após
  ver o resultado.
- **Uma verificação focada por fase:** comprovar o comportamento mudado e
  medir a janela relevante antes/depois. Reusar a medição anterior quando
  equivalente; adicionar outra execução só se o delta for inconclusivo, o
  cenário tiver mudado ou um contrato essencial ficar sem cobertura. Usar
  testes existentes quando suficientes. `bun typecheck` nos pacotes tocados
  e geração/checagens de contrato aplicáveis ao delta, sem repetir a suíte
  geral, builds ou smokes de instalação a cada fase.
- Registrar junto à fase: artefato e fixture, cenário,
  volume de trabalho evitado, pico e delta em MiB, efeito perceptível de
  latência e decisão de manter, ajustar ou descartar. Não somar ganhos de
  ensaios diferentes como se fossem independentes.

### Dependências e acompanhamento

As fases 0–10 estão encerradas; a fase 5 foi fechada como trabalho de
implementação, mas sem qualificação integrada. Ela consumiu a projeção da fase
3 e atuou no attach à Home, onde ocorreu o maior total amostrado nos três
percursos integrados da fase 4 (1.076–1.087 MiB). Priorizar em seguida a saída
real do shell (fase 11), cujo aumento foi consistente no pico amostrado e após
15 s. A fase 6 fechou o recall opt-in: o grafo passou a ser lido uma vez por
operação de recall em vez de uma vez por consulta, com ganho medido no
processo da leitura e sem crédito na meta global. A fase 7 paginou o fluxo
durável de eventos e a fase 8 encerrou a leitura V1 na fronteira de
compactação; a fase 9 paginou e transformou em lotes a preparação do contexto
V2, de modo que a janela projetada da sessão não coexista inteira com a
representação do provider — as três com ganho medido no processo da leitura e
sem crédito na meta global. A fase 10 fechou a geração de diffs do caminho
legado V1: a prévia é gerada com orçamento de bytes e contexto finito, lida
em lotes limitados por bytes, e o resumo do turno lê as mensagens do turno em
vez de hidratar a sessão; o patch materializado encolhe 468× e 98× nos
percurso medido, com ganho no processo da geração e sem crédito na meta
global. As demais fases tratam custos
de percursos específicos ou protegem contra cargas grandes, sem crédito
antecipado na meta. A fase 14 separa volume persistido de memória residente.

A fase 0 é pré-requisito da medição de todas as fases. As fases 1–3
já foram concluídas; a fase 3 fornece a listagem leve que a fase 5
passa a consumir. A fase 13
reusa a aquisição sob demanda da 2; a recuperação da fase 12 reusa a leitura
durável da 7 para os fluxos que têm cursor. As fases 5–12 podem ter
implementação independente quando não compartilham o mesmo caminho, mas
medir um delta identificável por vez. A ordem não presume que uma única
fase explique os picos observados em 18/11 e 20/11.

Nas verificações 5–14, comparar o mesmo trabalho com artefato de controle
identificado, estado inicial restaurado, provider e carga fixos, cache
e cgroup comparáveis. Reusar a fase 4 como controle só quando houver
equivalência; nos demais casos, reusar seus cenários e contadores. Usar
`memory.peak` por janela quando disponível e tratar máximos amostrados
como limites inferiores. Se o delta não se distinguir da variação entre
pares, registrar ganho de memória não demonstrado, mesmo quando houver
redução comprovada de trabalho. A queda de `anon` não identifica por si
só retentores JS nem explica o OOM instalado.

**Interação fase 2 → fase 13.** A fase 2 adia a aquisição do índice de
busca e da descoberta do repositório de snapshot; o watcher foi mantido
ativo para atualizar o branch. A expiração específica de recursos ociosos
é objeto da fase 13. Até a fase 13, o recurso adquirido na primeira busca continua
retido pelo TTL do `LayerMap` (60 minutos) sem limite de capacidade. A
fase 13 continua obrigatória e não pode ser tratada como melhoria opcional
depois da 2.

**Fase 14 e a parcela `file` — corrigido pela medição.** A meta é avaliada
sobre `memory.current` total, sem descontar `inactive_file`. A referência
reexecutada da fase 0 mediu `file` em 29,1 MiB com o banco representativo de
3,0 GB: no perímetro medido o agente **não** lê o banco de forma massiva, e
a fase 14 **não** é o caminho crítico para a referência. Ela permanece
justificada pela observação **instalada** de longo prazo, onde `file`
atingiu 3,2 GiB com um banco de 2,9 GiB, cuja origem ainda não foi
isolada. A fase 4 investiga o perfil disponível, sem presumir que
explique a instalação. Verificar o efeito de
cada fase sobre `anon`, `file` e `kernel` separadamente, e nunca contabilizar
a queda de `anon` como ganho total quando `file` subir na mesma janela.

Marcar cada checkbox após executar o item. Quando uma alternativa
condicional não se aplicar, registrar por quê na própria fase. Para
concluir uma fase, anotar uma linha com `artefato | cenário | antes → depois |
indicador de trabalho | contrato conferido | decisão`. Um resultado neutro
ou negativo também é conclusivo: registrar se a mudança será mantida como
proteção, ajustada ou descartada. Não exigir que cada fase isolada atinja a
meta global nem contar uma queda de `anon` como ganho total se `file` subir
na mesma janela.

## Fase 0 — Isolar e medir a referência

**Primeira ação operacional:** desativar os MCPs no perfil de ensaio.
Reusar a fixture nativa do Plano 3 com HOME/XDG e porta exclusivos, sem
conexões MCP locais ou remotas nem registros que provoquem aquisição Docker.
Se houver servidores já ativados na fixture, usar `/mcp` ou `positronic mcp
server` para desativá-los, preservando configuração, imagens e dados.
Confirmar ausência de MCPs ativos e de clientes Docker lançados para eles.
Não operar containers alheios nem alterar a instalação ou o HOME do operador.

**Preparação:** fixar release, Bun pinado, um provider determinístico fora do
cgroup medido e um conjunto representativo e sanitizado de projetos e dados.
**Decisão de Bill:** usar a árvore real como carga de busca. O agente executará
em HOME/XDG de fixture isolados, apontando para essa árvore como entrada de
busca, sem receber acesso amplo ao HOME operacional. Para o banco, usar uma
cópia SQLite consistente e privada, com distribuição representativa de
mensagens, partes e eventos; nunca compartilhar o banco ou WAL ativos. Antes
da coleta, confirmar que a fixture não tem MCPs habilitados.
Reusar o coletor existente, ancorando o servidor no PID/cgroup e marcando
cada janela. Manter a preparação dos dados e inspeções pesadas fora da coleta.

**Escala do banco (corrigido em 2026-11-20).** A cópia do banco deve ter a
**escala e a distribuição representativas** do agente instalado: o
[Plano 2 §8.3](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
mediu 2,9 GiB, com `event` em 2.227 MiB e `message.part.updated.1` em
1.998 MiB para 341.377 linhas. Um banco de centenas de KB não contém a
parcela `file` que domina `memory.current` na instalação, e com ele a meta
não tem como ser avaliada. Registrar o tamanho e a composição da cópia
usada; uma cópia reduzida é admitida apenas para verificações funcionais
que não pretendam qualificar a meta, e isso deve estar escrito no
resultado.

- [x] **Isolar MCPs antes da primeira coleta.** Conferir a configuração
  efetiva da fixture (global e por projeto), inclusive MCPs locais e remotos
  definidos fora do broker. Se já houver MCPs habilitados, desativar pelos
  mecanismos suportados e guardar a configuração anterior; não desinstalar,
  apagar volumes ou tocar no ambiente operacional. Confirmar que a partida
  não lança conexões nem subprocessos de transporte MCP.
- [x] **Identificar a referência.** Fixar versão/commit do agente e da TUI,
  versão do Bun, identidade da fixture e comando de lançamento. Usar um
  `opencode serve` por HOME, com dados próprios e provider determinístico
  fora do cgroup. Se for necessário usar dados derivados do ambiente real,
  fazê-lo a partir de cópia SQLite consistente, sanitizada e privada.
- [x] **Preparar estado restaurável.** Inventariar, fora da coleta, número
  e tamanho dos arquivos da árvore interna e dos projetos, tamanhos do
  SQLite/WAL e volume de histórico por sessão. Preparar conversas recente,
  longa e mista V1/V2, árvore de busca, grafo opt-in e cargas grandes de
  diff e ferramenta. Fixar os IDs de referência e a sequência de operações
  sem registrar mensagens, tokens ou conteúdo privado. Restaurar o mesmo
  estado inicial em cada comparação pertinente.
- [x] **Instrumentar sem interferir.** Colocar servidor/TUI no cgroup
  exclusivo antes de iniciar os processos. Registrar `memory.swap.current`,
  limites efetivos, PSI, `memory.events` e a memória do pai e dos subgrupos
  para atribuição. Usar um cgroup novo por rodada, com `memory.peak` sem
  reset para o pico global; quando suportado, fazer reset e ler no mesmo
  descritor dedicado para cada janela. Sem reset por descritor, amostras
  são limites inferiores: o pico global também prova a meta normal se
  ficar em até 1.024 MiB. Caso contrário, obter medição exata por janela
  antes de declarar a meta atingida. Não alterar cache global do host;
  manter equivalentes o preparo dos dados e o aquecimento do cache,
  inclusive qual cgroup carrega as páginas.
- [x] **Verificação única:** executar e marcar, no mesmo percurso,
  partida sem TUI → attach ocioso → primeiro turno → janelas normais
  após prontidão e aquecimento → cargas de pico → detach e repouso.
  Registrar máximos por janela, tempo até readiness/primeiro turno, ausência
  de MCPs e condições de comparação. Se o boot já dominar, registrar
  `file`/`anon` antes do attach como referência separada. Esta fase não
  exige atingir a meta.

**Correções exigidas na reexecução (2026-11-20).** A tentativa anterior
falhou em três pontos de instrumentação, todos observáveis nos registros
privados da rodada:

1. **Atribuição de cgroup por PID em vez de por unidade.** O coletor
   derivava o cgroup de `/proc/<pid>/cgroup` usando o PID do servidor, e
   o processo observado permanecia no scope do terminal
   (`app-Hyprland-...exec-*.scope`, `memory.max=max`), não no scope
   dedicado de 2 GiB. A causa foi o `systemd-run --user --scope` não
   mover o processo para a unidade criada. A reexecução resolve o cgroup
   **pela unidade**, lendo `ControlGroup` da unidade e o diretório
   correspondente em `/sys/fs/cgroup`, e **falha explicitamente** quando
   `memory.max` do cgroup resolvido não for o limite pretendido. Um
   `memory.max=max` na amostra é erro de instrumentação, nunca uma
   observação.
2. **Coletor frágil e com corrida.** A coleta abortou com
   `PermissionError` ao ler `/proc/1/smaps_rollup`, e o coletor é
   iniciado antes de o driver gravar o arquivo de PID, lendo um valor
   obsoleto. A reexecução tolerante a `/proc` ilegível, aguarda o PID
   válido e não encerra a coleta por erro de leitura.
3. **Banco sem escala representativa.** Ver a nota de escala acima.

**Resultado Fase 0 — tentativa 1, 2026-11-20 (não qualificável).**
Artefato `0.1.0-native.97e00308e0ff.344c063eff22`,
commit `97e00308e0ff576f14aaddede5a8a88543052493`, Bun 1.4.2, fixture privada
`/tmp/positronic-f0-fixture`, provider determinístico local e perfil sem MCPs.
A árvore real do checkout foi usada como Location de busca; o inventário tinha
158.819 arquivos e 4,5 GiB. A execução cobriu readiness (1,52 s), 15 s de
repouso, attach, duas buscas, primeiro turno V1, hidratação de histórico, TUI
por 15 s, detach e 15 s de repouso. O banco restaurado tinha 258.048 bytes e
terminou com 270.336 bytes; não houve WAL compartilhado.

O coletor gravou 46 amostras em `records/f0-real-tree` (fora do Git):
`memory.swap.current=0`, `memory.events` sem `max`/`oom`/`oom_kill` e PSI zero;
no cgroup observado, `memory.current` variou de 1,236 a 2,536 GiB, com pico
de `anon` 280 MiB, `file` 1.868 MiB e `kernel` 376 MiB. Limitação: a captura
do PID resolveu o cgroup pai do terminal (`memory.max=max`) em vez do scope
dedicado de 2 GiB. Assim, a rodada comprova o percurso e a ausência de MCP,
mas não qualifica o orçamento de 1 GiB/1,5 GiB; a instrumentação do cgroup
precisa ser corrigida e repetida antes de usar a referência para aceitar a
meta. `artefato/fixture | percurso completo com árvore real | baseline não
qualificável → repetir com cgroup correto | trabalho: busca, turno, TUI |
contrato: provider determinístico, swap zero, sem MCP | decisão: manter a
fixture e corrigir a atribuição do cgroup`.

**Resultado Fase 0 — reexecução, 2026-11-20.** Artefato
`0.1.0-native.97e00308e0ff.344c063eff22`, commit
`97e00308e0ff576f14aaddede5a8a88543052493`, Bun 1.4.2, provider determinístico
local **fora** do cgroup medido, perfil sem MCPs. Fixture privada em
`/home/bill/.local/state/positronic-f0-ref/` (btrfs, fora do Git), com o HOME
do agente, o XDG e o banco em disco real — não em tmpfs, para reproduzir a
semântica de page cache da instalação. Banco: cópia consistente do
`opencode-positronic-oci.db` instalado, 3.022.450.688 bytes, `quick_check`
`ok`, com 167 sessões, 22.290 mensagens, 94.215 partes e 450.579 eventos.

Cgroup: `positronic-f0-ref.scope`, `memory.max` 2.147.483.648 bytes,
`memory.swap.max` 0, resolvido **pela unidade** e verificado a cada amostra;
**zero erros de instrumentação** em 39 amostras de 191 s. Servidor e TUI
rodaram dentro do scope e de um sandbox `bwrap` que expõe apenas o fixture,
o build e a árvore real em leitura; o HOME operacional não era visível.
`memory.events` sem `max`, `oom` ou `oom_kill` em todas as janelas.

Evidência privada, fora do Git, em
`/home/bill/.local/state/positronic-f0-ref/records/f0-ref/`: `samples.jsonl`,
`events.jsonl`, `report.json`, `fixture.json`, `scope.json`, `server.log`,
`scope.log`, `tui-pane.txt`. A instrumentação está em
`/home/bill/.local/state/positronic-f0-ref/bin/` (`f0-run.py`,
`f0-scenario.py`, `f0-collect.py`, `f0-report.py`), com o coletor resolvendo
o cgroup pela unidade, o provider determinístico fora do scope, o servidor e
a TUI dentro dele, e o sandbox expondo apenas fixture, build e árvore real.

| Janela | `memory.current` máx. | `anon` | `file` | `kernel` | RSS servidor | RSS TUI |
|---|---|---|---|---|---|---|
| repouso ocioso sem TUI | 313,3 MiB | 310,5 | 0,1 | 2,0 | 407,2 MiB | — |
| repouso após aquecimento | 589,7 MiB | 574,1 | 10,8 | 3,6 | 688,4 MiB | — |
| repouso após aquecimento (2ª medição) | 507,7 MiB | 492,2 | 10,8 | 3,5 | 606,4 MiB | — |
| primeiro turno V1 | 556,5 MiB | 536,4 | 15,0 | 3,9 | 650,7 MiB | — |
| repouso após cargas de pico | 560,7 MiB | 540,6 | 15,5 | 4,0 | 654,8 MiB | — |
| **TUI anexado** | **781,9 MiB** | 746,0 | 29,1 | 5,8 | 628,2 MiB | 356,1 MiB |
| repouso pós-detach | 535,0 MiB | 502,8 | 27,4 | 4,0 | 617,2 MiB | — |

Pico global `memory.current` 781,9 MiB; `memory.peak` do scope 926,5 MiB.
Readiness 1,52 s; primeiro turno V1 1,32 s; carga de pico com resposta de
200.000 caracteres, `summarize` (caminho de diff), sessão V2 com dois turnos
(drenados, 4 → 7 entradas de histórico) e churn de 150 arquivos criados e 75
modificados, com busca na Location do churn.

**Achado que corrige a hipótese de trabalho.** Com o banco representativo de
3,0 GB, a parcela `file` ficou em **29,1 MiB** — 3,7% do total. O agente
não lê o banco de forma massiva no perímetro medido, e a hipótese de que a
tabela `event` de 2,2 GiB explicaria o consumo total **não se sustenta
nesta referência**. O consumo é **95% `anon`**, e o pico é a janela com a
TUI anexada, onde o processo da TUI acrescenta 356,1 MiB de RSS ao servidor.
Isso reposiciona a fase 4 (retentores) e as fases de materialização
(2, 3, 5, 8, 9, 11, 12) como o caminho crítico, e mantém a fase 14
justificada pela observação **instalada** de longo prazo — não por esta
referência.

**Limitações.** O perímetro dura 191 s. Ele **não reproduz a condição de
OOM**: a observação instalada do [Plano 2 §8](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
registrou 4,24 GiB de `memory.current` e `anon` de 3,85 GiB no caso Docker,
depois de tempo de execução e carga que esta referência não cobre. A
referência qualifica o perímetro curto e já fica **abaixo** dos tetos
(781,9 MiB < 1.024 MiB; 926,5 MiB < 1.536 MiB), o que significa que a meta
não pode ser considerada atingida por esta rodada: o que falta é o
comportamento de **retenção ao longo do tempo**, não o pico de um percurso
curto. Essa lacuna é exatamente o objeto da fase 4 e do item de patamar
pós-repouso do fechamento; registrá-la como pendência explícita, e não
tratar a folga observada como sucesso da refatoração.

`artefato/fixture | perímetro completo com banco representativo, cgroup
verificado por unidade | pico 781,9 MiB, `memory.peak` 926,5 MiB, `anon`
95% | trabalho: busca, turno, carga de pico, V2, churn, TUI | contrato:
provider determinístico fora do cgroup, swap zero, sem MCP, sandbox sem o
HOME operacional | decisão: manter a referência; corrigir a priorização das
fases 4 e 14 conforme o achado; a retenção ao longo do tempo permanece
aberta`.

## Fase 1 — Podar árvores internas antes da varredura

**Mudança:** em [search.ts](../../../../packages/core/src/filesystem/search.ts)
e [watcher.ts](../../../../packages/core/src/filesystem/watcher.ts), restringir
`runtime/`, `logs/` e outros caminhos internos confirmados **na raiz do HOME
do agente**, antes da descida, sem aplicar esses nomes a projetos arbitrários.
Definir o escopo para FFF, ripgrep e watcher separadamente. Se o FFF não
suportar poda, usar raiz de busca separada ou backend com poda nessa Location.
Não mudar `--dir`, placement, acesso explícito autorizado, nem leitura do banco.

- [x] Mapear o escopo consumido por `find`, `grep`, `glob` e pelas
  assinaturas de watcher. Distinguir o filtro de caminho antes da descida do
  filtro de resultados aplicado depois. Partir de caminhos relativos à
  raiz Positronic validada, não de uma lista global de nomes proibidos.
- [x] Aplicar a poda à enumeração automática do HOME: no ripgrep, passar a
  exclusão à própria operação de busca; no Parcel, aplicá-la nas assinaturas
  efetivamente habilitadas; no FFF e no watcher do próprio índice, exigir
  suporte efetivo à poda ou selecionar um backend que a ofereça para o HOME.
  Não adicionar dependência ou trocar o backend global para contornar apenas
  este caso. O caminho explícito continua regido pela política existente.
- [x] Restringir também o inventário do fallback: não recriar o array de
  diretórios para cada arquivo visitado; materializá-lo no momento da
  consulta. Preservar o comportamento de busca em Locations de projeto,
  inclusive quando tiverem seus próprios diretórios `runtime/` ou `logs/`.
- [x] **Verificação única:** abrir a Home e buscar arquivo permitido e
  entrada interna de controle, com uma árvore interna grande. Verificar
  poda antes da descida com contagem ou instrumentação pontual, acesso
  explícito autorizado e ausência de regressão na Location de projeto.
  Medir arquivos percorridos, `file`, `kernel` e pico total.

**Resultado Fase 1 — 2026-11-20.** `find` usa índice FFF ou fallback
ripgrep; `grep` e `glob` também têm consumidores diretos do ripgrep,
inclusive a busca textual HTTP e tools V1/V2. Na raiz Home Positronic,
ripgrep exclui `runtime` e `logs` na operação e substitui FFF, evitando
seu índice e watcher próprios; o Parcel recebe os caminhos absolutos nas
assinaturas habilitadas. O fallback materializa diretórios na consulta.
Subdiretórios explicitamente buscados e Locations de projeto preservam seus
resultados. Os testes do filesystem e watcher passaram (11 testes), assim
como typecheck do Core e verificação do catálogo/arquitetura.

Na fixture privada, sem MCPs no perfil, a candidata de desenvolvimento
`0.1.0-native.724d83fb3930.dirty.7ca0df817030` (Bun 1.4.2, SHA-256
`4970374161bce90dbfad65ce7ba7bdee6398cc2a700515003f317f2eb5729607`)
rodou em scope dedicado de 2 GiB e namespace de filesystem com a árvore real
montada somente para leitura e HOME operacional não montado. A Home tinha
10.000 arquivos de controle em `runtime`: a busca retornou o arquivo permitido
e nenhum interno; a busca textual também retornou apenas o controle permitido.
A Location de projeto retornou seu `runtime/project-control.txt`, e a árvore
real retornou 10 resultados. O acesso explícito foi verificado no teste do
serviço. Diagnóstico `rg --debug` confirmou rejeição das entradas `runtime`
e `logs` antes da descida; enumerou três arquivos fora dessas árvores, sem
contagem exata das demais entradas visitadas.

O `memory.peak` do scope foi 605.114.368 bytes (577,1 MiB); na amostra final,
`file` 98.304 bytes e `kernel` 2.445.312 bytes, com swap zero e sem eventos
`max`, `oom` ou `oom_kill`. `file` e `kernel` são amostras, não picos. Não
há comparação quantitativa válida com a Fase 0, cuja atribuição de cgroup
ficou inválida. Rodadas exploratórias anteriores desta fase configuraram
HOME de fixture sem confinar o filesystem: o processo ainda podia acessar o
HOME operacional. Foram encerradas e não são usadas como evidência de
isolamento; a rodada acima foi repetida com esse acesso bloqueado. O teste é
local e curto, não qualifica a instalação nem o orçamento integrado final.

## Fase 2 — Inicializar serviços pesados sob demanda

**Mudança:** em [location-services.ts](../../../../packages/core/src/location-services.ts),
separar o acesso leve à Location da aquisição de índices, watchers opcionais,
ferramentas e snapshot. Começar por mover a criação do índice para a primeira
busca com inicialização única por escopo; aplicar o mesmo princípio aos
serviços sem uso no attach, mantendo watchers necessários a contratos ativos.
Vincular inicialização e finalização ao escopo correto, sem duplicar o índice
em pedidos concorrentes.

- [x] Rastrear a montagem básica de Location e separar os consumidores
  que só precisam de contexto/identidade dos que realmente requisitam
  busca, listagem de ferramentas, watcher ou snapshot. Manter a aquisição
  necessária a providências de segurança e à recuperação de sessão.
- [x] Em `search.ts`, expor a interface sem construir o picker ou iniciar
  a enumeração ripgrep no construtor da camada. Adquirir o recurso na
  primeira operação pertinente; serializar a inicialização por escopo e
  definir recuperação de falha sem duplicar recursos ou guardar promessa
  rejeitada para sempre.
- [x] Tirar da montagem básica os demais serviços especificamente
  identificados como antecipados. Registrar onde cada um inicia e quem
  o finaliza; respeitar os escopos e as substituições Effect do servidor.
  Não postergar snapshot quando ele já é necessário antes da ação mutante.
- [x] **Verificação única:** attach e turno curto sem busca, seguidos do
  primeiro acesso concorrente à busca. Confirmar zero criação antecipada,
  uma aquisição e finalização pelo dono do recurso; medir pico do
  attach/turno e latência da primeira busca.

### Montagem básica da Location — registro

Rastreamento da montagem em `location-services.ts` e dos serviços Location-scoped.
"Contexto" são os consumidores que só precisam de identidade; "recurso" os que
exigem índice, watcher ou repositório.

| Serviço | Início | Quem finaliza | Situação na Fase 2 |
|---|---|---|---|
| `FileSystemSearch` — índice ripgrep | primeira `find` da Location | escopo da Location (interrompe a enumeração) | **diferido** |
| `FileSystemSearch` — índice FFF | primeira `find`/`glob`/`grep` | escopo da Location (`destroy()` do picker) | **diferido** |
| `Snapshot` — descoberta do repositório | primeira operação de snapshot | escopo da Location | **diferido** |
| `Snapshot` — captura | início do turno, antes da ação mutante | — | mantido |
| `Watcher` Parcel — `.git` | montagem da Location | escopo da Location | mantido: contrato ativo de branch |
| `Watcher` Parcel — árvore do projeto | montagem, apenas com `OPENCODE_EXPERIMENTAL_FILEWATCHER` | escopo da Location | mantido: flag experimental |
| `ToolRegistry` — materialização | `materialize` das tools do turno | — | já sob demanda |
| `PluginInternal` — registro de plugins | montagem, em background | escopo da Location | mantido: identidade dos plugins por Location |
| `Config`, `Catalog`, `Agent`, `Skill`, `Policy`, `ToolOutputStore` | montagem | escopo da Location | leves, mantidos |

O handler HTTP de busca resolve a Location pelo `LocationServiceMap` e só então
chama `FileSystem.find`: a identidade basta para rotear, o índice só é
necessário na operação de busca. O `LayerMap` continua com TTL de 60 minutos e
sem limite de capacidade; a expiração por ociosidade continua sendo a Fase 13,
que permanece obrigatória depois desta fase.

### Resultado Fase 2 — 2026-11-20

A montagem da Location não cria mais índice de arquivos nem descobre o
repositório de snapshot. A enumeração ripgrep e o índice FFF são adquiridos
pela primeira operação de busca que precisa deles; a descoberta do
repositório de snapshot ocorre na primeira operação de snapshot. A aquisição é
única por escopo, requisições concorrentes compartilham a mesma aquisição, e
uma aquisição falha não é retida — a próxima chamada repete o trabalho. O
índice FFF e a enumeração são finalizados pelo escopo que possui a Location.
O watcher Parcel e o registro de tools foram avaliados e mantidos: o watcher de
`.git` alimenta o contrato ativo de atualização de branch e o registro de tools
já é materializado sob demanda.

Contratos conferidos: a busca V2 (`/find/file`) devolve os mesmos resultados
com a mesma concorrência; `glob` e `grep` do backend ripgrep, a captura e a
restauração de snapshot, o watcher e o registro de tools permanecem
inalterados; a identidade Effect única e o TTL do `LayerMap` não mudaram.
Testes do Core cobrem aquisição única, aquisição compartilhada entre buscas
concorrentes, reexecução após falha e término da enumeração com o escopo dono. O
`bun typecheck` do Core e a suíte do Core passaram; a falha de
`DatabaseMigration > declared schema has no ungenerated migrations` é
preexistente e reproduz na árvore sem estas mudanças.

**Medição (fixture privada, sem MCPs, cgroup dedicado de 2 GiB, banco
representativo de 3,0 GB, `memory.max` verificado por unidade).** Perímetro
fixo antes da execução: prontidão → attach de projeto → turno curto sem busca →
TUI anexado sem busca → primeira busca concorrente (4 requisições simultâneas)
→ repouso → detach. Três rodadas por build, mesmo cenário e mesma fixture:
`base` = `0.1.0-native.ece4f0e0e5ca.028eed258c34` (antes da fase) e `novo` =
`0.1.0-native.d4d508db1774.31cc0b4ca6ba` (com a fase). Zero erros de
instrumentação nas seis rodadas.

| Janela | base (3 rodadas, MiB) | novo (3 rodadas, MiB) | mediana |
|---|---|---|---|
| attach sem busca | 402,6 / 526,4 / 511,9 | 524,9 / 502,4 / 399,8 | 511,9 → 502,4 |
| repouso pós-turno | 575,6 / 554,8 / 555,3 | 547,2 / 614,8 / 564,6 | 555,3 → 564,6 |
| TUI anexado sem busca | 920,3 / 1155,8 / 1027,3 | 1165,0 / 1158,1 / 918,5 | 1027,3 → 1158,1 |
| primeira busca concorrente | 1070,5 / 1104,2 / 1068,6 | 1056,0 / 1102,6 / 1055,9 | 1070,5 → 1056,0 |
| repouso pós-busca | 952,8 / 942,4 / 947,8 | 947,7 / 965,4 / 951,7 | 947,8 → 951,7 |
| repouso pós-detach | 655,3 / 662,8 / 649,4 | 654,9 / 672,3 / 656,3 | 655,3 → 656,3 |
| pico global | 1121,1 / 1155,8 / 1068,6 | 1165,0 / 1158,1 / 1055,9 | 1121,1 → 1158,1 |

Latência da primeira busca concorrente: base 1233,8 / 1194,5 / 1298,7 ms
(mediana 1233,8) contra novo 1407,2 / 1287,0 / 1478,4 ms (mediana 1407,2).

**Comportamento verificado.** O servidor registra a aquisição do índice. Com a
fase aplicada, o registro é zero após o attach, após o turno e após a TUI
anexada, e vale exatamente 1 depois da primeira busca concorrente: as quatro
requisições simultâneas compartilham uma única aquisição. Na rodada `novo-3`
o servidor montou 3 Locations (sessão, TUI, caminho da requisição) e
adquiriu o índice uma vez; o build anterior montava as mesmas 3 Locations e
construía o índice em cada montagem. Indicador de trabalho: **3 → 1 construções
de índice**, com 2 inteiramente evitadas.

**Leitura do resultado.** A diferença de memória por janela está dentro da
variância entre rodadas do mesmo build (a janela com TUI variou 920,3–1155,8
MiB no base e 918,5–1165,0 MiB no novo; mínimo e máximo quase iguais). O
índice FFF desta árvore custa poucos MiB, abaixo da resolução deste
perímetro: **esta fase não produz ganho de memória observável aqui**, e o pico
de ~1,0–1,1 GiB continua com contribuição relevante dos processos servidor
e TUI; a composição de seus heaps e recursos é objeto da Fase 4. A
primeira busca fica ~170 ms mais lenta na mediana
porque a aquisição passa a ser paga dentro da requisição; o build anterior
também pagava ~1,2 s dentro da primeira busca, porque o caminho da requisição
montava uma Location nova e criava o índice ali — o trabalho total não
duplica, apenas muda de lugar.

**Decisão: manter.** A mudança remove trabalho antecipado de toda montagem de
Location, torna a aquisição observável e finalize pelo escopo dono, e não
regressa memória nem o tempo total da primeira busca. Ela não move o pico
global neste perímetro e não deve ser contada como parcela da meta. O
perímetro desta fase **não é** o da referência da Fase 0 (não inclui as cargas
de pico), portanto estes números não substituem a referência de fechamento.
A retenção do índice adquirido por até 60 minutos continua sem limite de
capacidade: a Fase 13 permanece obrigatória.

Evidência privada fora do Git:
`~/.local/state/positronic-f2/records/` (`f2-base`, `f2-base-2`, `f2-base-3`,
`f2-novo`, `f2-novo-2`, `f2-novo-3`), com `samples.jsonl`, `events.jsonl`,
`report.json`, `scope.json` e o log do servidor preservado. Nenhuma mensagem,
token ou conteúdo privado foi gravado nas evidências.

## Fase 3 — Projetar uma lista leve de sessões

**Mudança:** em [session.ts](../../../../packages/opencode/src/session/session.ts),
projetar no SQL apenas as colunas que a lista usa. Deixar `summary_diffs`,
o payload de `revert` e outros detalhes pesados para as rotas que os exigem.
Preservar ordenação, filtros, escopo por workspace e paginação. Se a listagem
pública existente exigir esses campos, criar uma opção/projeção compatível
em vez de mudar o contrato silenciosamente.

- [x] Inventariar os campos consumidos na Home, seletor e caminhos de
  retomada. Projetar IDs, título, datas e demais metadados usados
  efetivamente; manter as contagens de diff quando exibidas sem incluir
  os patches completos.
- [x] Alterar a projeção na consulta, antes da leitura e decodificação
  pelo Drizzle. Não buscar a linha inteira para removê-la da resposta.
  Conservar os filtros e critérios de desempate existentes; manter o
  caminho de detalhe e a resposta legada para consumidores incompatíveis
  com a projeção leve.
- [x] Conectar o caminho leve à API que a TUI pode consumir. Preferir
  contrato existente compatível; para mudança pública, atualizar Schema/
  Protocol/Server conforme o caminho, regenerar os clientes pertinentes
  pelos scripts oficiais e deixar a troca do bootstrap para a fase 5.
- [x] **Verificação única:** consultar uma página com diffs grandes na
  referência e na projeção leve, depois buscar o detalhe. Conferir IDs,
  ordem e paginação, ausência do payload grande e acesso ao original;
  medir bytes retornados e pico na janela da lista.

### Inventário dos campos consumidos pela listagem

| Consumidor | Campos lidos da listagem |
|---|---|
| TUI `sync.tsx` (bootstrap e store de sessões) | `id`, `title`, `directory`, `path`, `parentID`, `workspaceID`, `time.created`, `time.updated`, `model`, `cost` |
| TUI `dialog-session-list.tsx` (seletor de sessão) | `id`, `title`, `workspaceID` |
| TUI `local.tsx` / `data.tsx` (retomada e modelo) | `id`, `model`, `parentID` |
| app `home-sessions-controller.tsx` e `global-sync` | `id`, `title`, `parentID`, `time`, `location`/`directory`, `workspaceID` |
| app `utils/session.ts` (normalização V1→V2) | `id`, `title`, `parentID`, `projectID`, `agent`, `model`, `cost`, `tokens`, `time`, `location`, `subpath` |
| `heartbeat_inspect` (ferramenta interna) | `id`, `title`, `directory`, `time.updated` |

Nenhum consumidor do repositório lê `summary.diffs` nem o payload de `revert`
a partir de uma listagem: o TUI e o app obtêm a sessão em detalhe
(`GET /session/:sessionID`) antes de usar o revert, e as ocorrências de
`session.revert`/`session.share` no código da TUI são identificadores de
comando, não leitura de campo. As contagens do resumo (`additions`,
`deletions`, `files`) são exibidas e permanecem na projeção.

### Implementação

- `packages/opencode/src/session/session.ts`: projeção `listColumns` com as
  colunas que a lista usa. `summary_diffs` e `revert` ficam de fora do
  `SELECT`. `list` e `listGlobal` aceitam `projection: "full" | "light"`; a
  opção `light` troca a lista de colunas e preserva filtro, escopo por
  workspace, ordenação (`time_updated` desc, `id` desc), limite e
  deslocamento. `fromRow` passou a aceitar a linha projetada; `get` e
  `children` continuam lendo a linha completa.
- `packages/core/src/session.ts` e `packages/core/src/session/info.ts`: a
  listagem V2 deixa de ler as colunas que a info projetada nunca consome
  (`summary_*`, `metadata`, `permission`, `share_url`, `slug`, `version`,
  `placement_*`). A info projetada não muda, logo o contrato V2 não muda.
- `GET /session` ganhou o parâmetro opcional `projection` (`full` padrão,
  `light` opcional). A resposta padrão não muda; a opção é aditiva. O SDK
  JavaScript foi regenerado por `./packages/sdk/js/script/build.ts` e o
  `packages/client` não muda (o Protocol V2 não foi tocado).
- O `heartbeat_inspect` passou a pedir a projeção leve na listagem global.

### Contratos conferidos

`bun typecheck` dos pacotes tocados e do repositório (22 tarefas) passou; a
suíte do core passou (240 testes em `test/session`); os testes focados de
`session-list` (13) e `httpapi-session` (22) passaram, incluindo os novos:
mesma lista de IDs, mesma ordem e mesma janela de paginação entre as
projeções, ausência de `summary.diffs` e de `revert` na projeção leve,
presença do payload original no detalhe e na listagem legada. O catálogo
upstream foi regenerado e verificado (`28 patches`, `1470 caminhos
alterados`), com adendo no
[ADR 0033](../../decisions/0033-session-context.md) e no
[ADR 0038](../../decisions/0038-http-sdk.md).

**Medição (fixture privada, sem MCPs, cgroup dedicado de 2 GiB, banco
representativo de 3,0 GB, `memory.max` verificado por unidade, amostragem a
0,2 s).** O banco da fixture não tinha payload pesado — `summary_diffs` e
`revert` estavam vazios nas 168 sessões —, então a listagem não exercitaria a
projeção. A cópia privada foi semeada com carga sintética declarada: 30
sessões com `revert` pendente e 30 com `summary_diffs`, ~210 KB cada
(12.577.290 bytes no total), com texto gerado no seed e nenhum conteúdo
privado. Perímetro fixo antes da execução: prontidão → listagem (variante) →
repouso de 15 s → detalhe → detalhe → encerramento. Cada rodada mede uma
variante só, em processo novo, para que o pico de uma não seja contaminado
pelo heap que a outra já cresceu. Build único
`0.1.0-native.12b831dc0455.d241d4c8079f` (Bun 1.4.2, árvore limpa), três
rodadas por variante, zero erros de instrumentação nas seis.

| Medida | referência (3 rodadas) | projeção leve (3 rodadas) |
|---|---|---|
| bytes da resposta da listagem | 12.629.137 (3×) | 52.597 (3×) |
| latência da listagem | 307,8 / 311,6 / 329,1 ms | 210,9 / 221,1 / 211,0 ms |
| payload pesado na resposta | 12.577.290 bytes | 0 |
| itens e IDs | 100, idênticos | 100, idênticos |
| pico na janela da listagem | 407,1 / 403,9 / 414,2 MiB | 328,4 / 344,2 / 329,4 MiB |

**Atribuição do pico (rodada de diagnóstico, amostragem a 0,05 s).** O pico
global não é comparável entre as variantes: nas rodadas leves a última
amostra caiu sobre o encerramento do servidor, que cresce ~100 MiB antes de
sair (428,4 MiB no diagnóstico, presente em toda rodada). O diagnóstico
fixou a ordem prontidão → detalhe → repouso → detalhe → repouso → detalhe →
repouso → detalhe → repouso → listagem leve → repouso → encerramento, e
mostrou que **os detalhes não provocam pico**: as quatro leituras de detalhe
(212.074 e 207.162 bytes) mantiveram o consumo entre 326 e 336 MiB, e a
listagem leve depois delas ficou em 354,6–358,2 MiB. O pico da listagem da
referência (407–414 MiB) e o platô de partida (~377 MiB no boot, ~330 MiB
depois) são, portanto, as magnitudes relevantes.

**Leitura do resultado.** A projeção leve corta 99,6% dos bytes da página
(12.629.137 → 52.597) e o pico da janela da listagem cai de 407,1 para
328,4 MiB na mediana (−77,7 MiB, direção consistente nas três rodadas
pareadas: −78,7 / −59,7 / −84,8 MiB). A listagem leve fica abaixo do platô
de partida do servidor: ela não adiciona consumo mensurável. A latência
melhora (mediana 311,6 → 211,0 ms), porque a página deixa de ser montada e
serializada com 12,6 MB de patches. O ganho é consequência direta de não
materializar o payload pesado, e o detalhe continua servindo o original.

**Limites.** A carga pesada é sintética e deliberada: o agente instalado
mantém `summary_diffs` vazio na maioria das sessões e `revert` apenas
enquanto há revert pendente, de modo que o ganho absoluto no perfil real é
menor que o desta carga. Esta fase **não** move o pico global do agente: o
platô de ~330 MiB depois do boot e o pico de encerramento de ~100 MiB
continuam dominando a medição e serão investigados na fase 4. A fase não conta como
parcela da meta global.

**Decisão: manter.** A mudança remove o trabalho de ler, decodificar e
serializar payload que a listagem não usa, sem tocar no contrato público
(resposta padrão inalterada, opção aditiva), sem regredir memória nem
latência, e preservando o caminho de detalhe e a resposta legada. A troca do
bootstrap da TUI para a listagem leve é da fase 5.

**Pendências que esta fase deixa registradas.** A listagem global
(`/experimental/session`) ainda não expõe a projeção; a listagem V2 ainda
carrega o payload de `revert`, porque ele integra o schema `SessionV2.Info`
e recortá-lo exige decisão de contrato própria; e a retenção da listagem
completada pela fase 13 continua com o TTL de 60 min do `LayerMap`.

Evidência privada fora do Git:
`~/.local/state/positronic-f3/records/` (`f3-ref-1..3`, `f3-light-1..3`,
`f3-diag`), com `samples.jsonl`, `events.jsonl`, `report.json`, `scope.json`,
`list.json`, `detail.json` e o log do servidor preservado. Nenhuma mensagem,
token ou conteúdo privado foi gravado nas evidências.

## Fase 4 — Diagnosticar retentores e atribuir causalidade

**Por que esta fase existe.** O [Plano 2 §7](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
registra que não existe linha de base do heap JS vivo nem atribuição causal
das alocações, e que `WKFastMalloc` ocupava 847 MiB em mapas privados
sujos. Esse dado evidencia alocações do allocator, mas não identifica
as referências que as mantêm vivas. As fases 5–14 partem de hipóteses
sobre onde estão os custos. Sem medição de retentores, um ganho pode ser
atribuído à fase errada, e um custo relevante pode ficar sem fase. Esta
fase é de medição, não de mudança: ela não altera comportamento.

**Prioridade elevada pela fase 0 reexecutada.** A referência medida atribui
**95% do consumo a `anon`** (746,0 de 781,9 MiB no pico), com `file` em
29,1 MiB mesmo usando o banco representativo de 3,0 GB. `anon` foi elevado
no caso Docker histórico (3,85 GiB), enquanto `file`
dominou o aumento observado na instalação nativa. A causa dos OOM não foi
isolada. Esta fase investiga **quem** retém e por isso precede
as fases que alteram formato de leitura e escrita: sem ela, uma fase pode
ser executada, registrar ganho e não tocar a causa, e o fechamento pode
atribuir a ganho ao mecanismo errado.

**Mudança:** nenhuma alteração de produto. Instrumentar a fixture e,
quando disponível, a instalação, para obter a distribuição do consumo por
origem, com o perfil sem MCPs e com o banco representativo.

- [x] Usar ciclos repetidos e repouso para investigar retenção ao longo do
  tempo; a referência curta não identifica crescimento sustentado. Reusar
  essa medição no fechamento quando o artefato e as condições forem equivalentes.
- [x] Registrar a composição do processo: RSS anônimo, RSS de arquivo,
  PSS, mapas privados sujos por nome de allocator, número de threads e
  descritores. Registrar o mesmo nas janelas da fase 0, para permitir
  comparação.
- [x] Obter uma imagem do heap do processo servidor em repouso e após o
  primeiro turno, e da TUI no attach e após repouso, quando suportado.
  Qualificar primeiro o método e sua sobrecarga em fixture; não adicionar
  captura ao caminho de produção. Se indisponível, registrar a limitação
  e complementar com mapas e medições por processo, sem inventar retentores.
- [x] Identificar os maiores retentores por origem (histórico, partes,
  projeções, grafo, saídas de ferramenta, filas de eventos) e classificá-los
  quando a instrumentação permitir. Relacionar medições de processo ao
  cgroup sem somar RSS como se fosse memória exclusiva; `file` e `kernel`
  não são retentores do heap JS. Registrar o que não for explicável.
- [x] Correlacionar com as fases já implementadas: indicar, para as fases 1,
  2 e 3, se o mecanismo observado é compatível com os efeitos medidos;
  para as fases pendentes, atualizar hipóteses sem antecipar resultados.
  Onde a correlação não se sustentar, registrar a fase como neutra ou
  ajustar a hipótese antes das fases seguintes, em vez de esperar o
  fechamento.
- [x] **Verificação única:** repetir a composição do processo nas janelas
  de repouso, primeiro turno e pico, com o banco representativo. Conferir
  que a distribuição por origem é estável entre execuções equivalentes e
  que a diferença entre janelas corresponde ao trabalho executado em cada uma.
  Registrar a linha de base de retentores no plano ativo.

### Resultado parcial — ciclos e repouso, 2026-11-20

Foi observada uma faixa aproximadamente estável de `anon` após seis ciclos
do percurso, sem crescimento monotônico ou sustentado discernível nessa
amostra. Isso não identifica os objetos retidos nem exclui crescimento em
outros padrões de uso ou em execução mais longa; os demais itens da fase 4
continuam pendentes.

O artefato foi `0.1.0-native.12b831dc0455.d241d4c8079f`, Bun 1.4.2,
SHA-256 do executável `de9ed666d8cdfe5b2c80540f1923db33697e718332228cc61782cf5b99878e19`,
da fase 3. A referência da fase 0 usava outro artefato, não mais disponível
no caminho original; portanto esta não é uma extensão comparável daquela
medição nem uma comparação antes/depois. A fixture privada em
`~/.local/state/positronic-f4-retention/` usou uma cópia consistente por
backup SQLite da fixture representativa da fase 0 após sua execução, com
3.022.548.992 bytes e `quick_check` `ok`; o banco terminou com
3.023.155.200 bytes. É a mesma origem representativa, não o estado inicial
idêntico da fase 0. O banco e HOME operacionais não foram utilizados.

Em 798,6 s, um único servidor executou seis ciclos de busca na árvore real,
turnos V1, histórico, carga de 200.000 caracteres, `summarize`, dois turnos
V2, churn na mesma Location de fixture e attach/detach da TUI. Cada ciclo
incluiu repousos de 30 s após aquecimento, após a carga e após detach, além
de 30 s com a TUI aberta; houve 30 s de repouso inicial. O provider
determinístico ficou fora do cgroup, a árvore foi montada somente para
leitura e o HOME operacional ficou fora do sandbox. O perfil de fixture não
configurava MCPs. As operações com código HTTP registrado retornaram 200,
os 12 turnos V2 drenaram e as seis capturas de TUI tinham conteúdo.

As medidas abaixo são a mediana das duas amostras disponíveis nos últimos
10 s de cada repouso pós-detach; valores em MiB. `memory.current` inclui
todas as parcelas, e PSS se refere apenas ao servidor.

| Ciclo | `anon` | `file` | Total | PSS servidor | Maior total amostrado no ciclo |
|---|---:|---:|---:|---:|---:|
| 1 | 498,1 | 53,7 | 556,4 | 613,2 | 895,7 |
| 2 | 492,6 | 53,9 | 551,2 | 607,7 | 818,6 |
| 3 | 495,0 | 54,0 | 554,3 | 610,3 | 879,7 |
| 4 | 497,8 | 54,2 | 557,2 | 613,0 | 884,4 |
| 5 | 503,4 | 54,3 | 562,6 | 618,5 | 823,1 |
| 6 | 502,2 | 54,4 | 561,9 | 617,1 | 886,7 |

O scope `positronic-f4-retention.scope` foi resolvido pela unidade; suas
159 amostras, a cada 5 s, confirmaram `memory.max` de 2 GiB, swap zero e
nenhum erro de instrumentação ou evento `max`/`oom`/`oom_kill`. O maior
`memory.current` amostrado foi 895,7 MiB e o `memory.peak` global foi
1.115,1 MiB. As amostras por janela não são picos exatos: como o pico global
excede 1.024 MiB, esta rodada não prova o teto normal. O identificador da
TUI no coletor também encontrou um processo auxiliar pelo texto do comando;
por isso seus valores por processo não são usados aqui. A evidência privada
está em `~/.local/state/positronic-f4-retention/records/f4/` e o cenário e
coletor usados estão em `bin/` da fixture.

Para o fechamento, reusar esta curva apenas se artefato, dados iniciais,
carga, duração, cache e perímetro forem equivalentes; caso contrário medir
novamente. Ela não substitui a comparação integrada, os picos exatos por
janela quando necessários, nem a investigação da instalação prolongada.

### Resultado parcial — composição por processo, 2026-11-20

O percurso da fase 0 foi repetido com a release da fase 3 identificada
acima e cópia privada do banco da fixture da fase 0 **após** seu percurso:
3.022.548.992 bytes, `quick_check` `ok`; ao final, 3.022.647.296 bytes.
O binário e o estado inicial diferem dos da fase 0, portanto a comparação
abaixo descreve janelas semelhantes, **não** mede o efeito de uma mudança.
Não se acessou o HOME operacional. A árvore real foi exposta somente para
leitura; provider determinístico fora do cgroup e perfil sem MCPs.

O scope `positronic-f4-composition.scope` tinha limite de 2 GiB e swap
desativado. O coletor externo resolveu a unidade a cada amostra e reconheceu
`serve` e `attach` pelo comando exato entre os PIDs do cgroup. Foram 193
amostras, sem erros de coleta ou de processo, swap zero e sem eventos `max`,
`oom` ou `oom_kill`. As buscas, turnos V1/V2 e `summarize` tiveram HTTP 200,
os dois turnos V2 drenaram e a TUI produziu conteúdo. O máximo amostrado do
cgroup foi 963,5 MiB e o `memory.peak` global 1.084,0 MiB; as amostras não
estabelecem picos exatos por janela. O servidor atingiu readiness em 1,52 s.

Para cada janela, a tabela usa a amostra com maior `memory.current` do
cgroup e a composição dos processos **nessa mesma amostra**; valores em MiB,
exceto threads e descritores. RSS anônimo e de arquivo vêm de `/proc/status`,
PSS e privado sujo de `smaps_rollup`; a leitura não é atômica. O intervalo
nominal de coleta foi 0,8 s mais o tempo das leituras. A carga de pico e o
primeiro turno tiveram apenas três e duas amostras, respectivamente.

| Janela | Processo | RSS anônimo | RSS arquivo | PSS | Privado sujo | Threads | FDs |
|---|---|---:|---:|---:|---:|---:|---:|
| repouso inicial | servidor | 333,3 | 119,5 | 450,2 | 333,4 | 17 | 17 |
| primeiro turno V1 | servidor | 662,9 | 131,6 | 789,6 | 663,7 | 18 | 27 |
| repouso aquecido | servidor | 558,7 | 132,1 | 686,0 | 559,8 | 20 | 23 |
| carga de pico | servidor | 638,2 | 132,1 | 765,4 | 638,2 | 20 | 23 |
| repouso após pico | servidor | 517,1 | 132,2 | 644,5 | 517,2 | 20 | 23 |
| TUI anexada | servidor | 668,3 | 132,2 | 736,5 | 668,3 | 20 | 41 |
| TUI anexada | TUI | 250,6 | 135,7 | 324,5 | 252,1 | 17 | 34 |
| repouso pós-detach | servidor | 479,2 | 132,2 | 606,6 | 479,2 | 19 | 23 |

Nos mapas `smaps`, o privado sujo sem nome foi 323,6 MiB no repouso inicial,
645,4 MiB no primeiro turno, 541,0 MiB no repouso aquecido, 618,0 MiB na
carga de pico, 496,4 MiB no repouso após pico, 647,3 MiB no servidor com
TUI e 459,4 MiB após detach. Na mesma amostra com TUI, ela tinha 237,6 MiB
sem nome. Nessa janela os maiores mapas nomeados do servidor foram
`JSJITCode` 12,3 MiB e `JSStructureHeap` 7,7 MiB; na TUI, 5,8 e 6,5 MiB,
respectivamente. Não apareceu mapa com nome `WKFastMalloc`: os mapas sem
nome não permitem atribuição a esse allocator ou a objetos JS específicos.
RSS de arquivo inclui páginas compartilhadas e não equivale ao `file` do
cgroup; PSS também não é heap vivo, e RSS dos processos não deve ser somado
como memória exclusiva.

**Referência original recuperável.** Na amostra de maior `memory.current`
de cada janela original, o servidor registrou, respectivamente, RSS anônimo /
RSS não anônimo / PSS em MiB e threads / FDs: repouso inicial
298,4 / 108,8 / 404,6 e 17 / 17; repouso aquecido 561,9 / 126,5 / 683,4 e
29 / 26; segundo repouso aquecido 480,0 / 126,5 / 601,5 e 27 / 26;
repouso após pico 528,4 / 126,5 / 649,9 e 32 / 29; TUI anexada
501,6 / 126,6 / 569,4 e 32 / 47; pós-detach 490,7 / 126,6 / 612,3 e
31 / 29. O não anônimo foi calculado como RSS total menos anônimo e pode
incluir memória compartilhada, não sendo uma leitura direta de `RssFile`.
O coletor original não preservou mapas por nome e sua busca por TUI também
incluía processos auxiliares; esses dados não podem ser reconstruídos com
segurança. Não houve amostra durante a chamada do primeiro turno original:
o valor rotulado como primeiro turno no relatório anterior pertence a uma
janela mais ampla. Os dados históricos não permitem a comparação completa
pedida para aquela execução, razão pela qual se mediram novamente as janelas.

A evidência privada está em `~/.local/state/positronic-f4-composition/records/f4/`,
com `composition.jsonl`, eventos e logs; os scripts de coleta e análise
estão em `bin/` da fixture. A análise de heap, a atribuição causal e a
repetição para verificar estabilidade permanecem pendentes; esta rodada não
qualifica a instalação nem prova a causa do OOM.

### Resultado parcial — qualificação de captura de heap, 2026-11-20

**Resultado: indisponível neste perímetro.** Nenhuma das quatro imagens
solicitadas foi obtida; a alternativa prevista nesta tarefa são os mapas e
medições por processo da seção anterior. Eles não identificam objetos ou
retentores. A atribuição causal e a verificação de estabilidade seguem
pendentes. Não se adicionou captura ao produto nem se usou HOME operacional.

Foi testado `Heap.snapshot` pelo protocolo WebKit do inspector Bun, iniciado
com `BUN_INSPECT` apenas em servidor temporário com HOME vazio, porta local e
a mesma release nativa da fase 3. Esse ensaio qualifica o método, não a carga
representativa: não tinha o banco de 3 GB, o percurso da fase 0 nem a TUI.
O cliente externo amostrou `/proc/<pid>/status` a cada 100 ms. Em uma
primeira tentativa, o RSS do servidor passou de aproximadamente 415,9 MiB
antes do pedido para um pico amostrado de 1.642,8 MiB; após cerca de 11 s
desde o início da amostragem, a conexão WebSocket falhou sem entregar uma
imagem. A causa dessa primeira falha não foi determinada; o pico não é
necessariamente o máximo exato e o custo inclui o estado do servidor.

Uma repetição foi limitada ao scope temporário
`positronic-heap-qualification.scope`, `MemoryMax=1200M` e swap zero. Ela
não produziu imagem: o journal do systemd registrou OOM kill na unidade,
resultado `oom-kill` e pico de memória de 1,1 GiB. Esse ensaio demonstra que
o método excedeu esse limite na fixture mínima, não que excederia necessariamente
o limite de 2 GiB do cenário representativo. Diante do custo e da falha, não
se executou a captura naquele cenário: não há medida de sobrecarga qualificada
para ele, nem imagem do servidor em repouso ou após o primeiro turno.
O script, a amostragem da primeira tentativa e o HOME descartável estão em
`/tmp/positronic-heap-qualification/`; o journal identifica a segunda tentativa.
O perfil automático na saída, tentado com `BUN_OPTIONS=--heap-prof` em
`--version`, também não gerou arquivo e não oferece as janelas em processo.

A interface de snapshot da TUI local usa `writeHeapSnapshot`, mas o caminho
`attach` dessa release não fornece `onSnapshot` à aplicação da TUI; logo o
comando não captura o heap da TUI anexada. A captura da TUI no attach e após
repouso também permanece indisponível por este caminho. A API documentada de
[Bun para heap](https://bun.sh/reference/bun/generateHeapSnapshot) e o
[protocolo do inspector](https://github.com/oven-sh/bun/blob/main/packages/bun-inspector-protocol/src/protocol/jsc/index.d.ts)
confirmam a existência das interfaces, mas não sua viabilidade nesta release
e carga. Qualquer método alternativo precisa primeiro demonstrar isolamento,
sobrecarga e fidelidade ao artefato antes de ser usado no cenário representativo.


### Resultado parcial — origens e relação com o cgroup, 2026-11-20

**Não foi possível identificar nem ordenar os maiores retentores.** A
qualificação de heap acima não entregou snapshots e os mapas não identificam
objetos ou referências. A investigação abaixo relaciona medições existentes a
mecanismos presentes no código da release medida, sem atribuir bytes ou
causalidade a esses mecanismos. A classificação por retentor requer instrumentação viável e representativa.
Os ensaios pareados posteriores registram o que pôde ser atribuído à carga.

Reanalisaram-se as mesmas amostras da fixture de composição, escolhendo em
cada janela a amostra de maior `memory.current` e os processos nela presentes.
Os valores são MiB, leituras não atômicas, e não são necessariamente os picos
exatos; primeiro turno teve apenas duas amostras. O provider estava fora do
scope; não havia MCPs. O `memory.peak` global foi 1.084,0 MiB, superior ao
máximo amostrado de 963,5 MiB. PSS é por processo e não representa heap vivo.

| Janela | `memory.current` | `anon` | `file` | `kernel` | PSS servidor | PSS TUI |
|---|---:|---:|---:|---:|---:|---:|
| Repouso inicial | 349,2 | 345,5 | 0,2 | 2,1 | 450,2 | — |
| Primeiro turno V1 | 688,7 | 675,1 | 8,8 | 2,9 | 789,6 | — |
| Repouso aquecido | 585,1 | 570,9 | 9,1 | 3,0 | 686,0 | — |
| Repouso após pico | 545,7 | 529,3 | 11,4 | 3,2 | 644,5 | — |
| TUI anexada | 963,5 | 932,4 | 24,7 | 5,2 | 736,5 | 324,5 |
| Repouso pós-detach | 518,5 | 491,1 | 22,6 | 3,1 | 606,6 | — |

Na amostra com TUI, `anon` corresponde a cerca de 96,8% do total do scope;
o servidor tinha 668,3 MiB de RSS anônimo e a TUI 250,6 MiB, conforme a
composição acima. São leituras de processos em um instante próximo, não uma
partição aditiva do cgroup. O PSS servidor de 736,5 MiB mais o PSS TUI de
324,5 MiB supera o `memory.current` de 963,5 MiB: contabilização de páginas
compartilhadas e cobrança ao cgroup têm escopos diferentes, além da leitura
não atômica. Não se deve somar RSS ou PSS para explicar o total. `file` e
`kernel` são parcelas do cgroup, não retentores do heap JS; tampouco todo
`anon` é heap JS vivo. Após detach, `anon` era 491,1 MiB, mas a diferença
entre janelas inclui também mudanças do servidor e não mede isoladamente o
custo da TUI. A referência da fase 0 usou outro artefato e estado inicial,
portanto suas parcelas registradas acima não são um antes/depois causal.

Foi inspecionado o código do commit de build `12b831dc0455`, e não presumida
a identidade com alterações posteriores do checkout:

| Origem | Evidência de mecanismo na release | Limite da evidência |
|---|---|---|
| Histórico e partes | `MessageV2.stream` acumula páginas de 50 mensagens com partes hidratadas antes de `filterCompacted`; `hydrate` agrupa as partes consultadas por mensagem. O loop V1 usa esse resultado. | Demonstra materialização durante o turno, não quanto permanece vivo no repouso nem que seja o maior retentor. O primeiro histórico consultado na fixture tinha apenas duas mensagens. |
| Projeções e TUI | `sync` da TUI consulta V1 e V2 com limite de 100, combina resultados por ID e mantém mensagens e partes visíveis no store; também solicita todo e diff. | Esse caminho exige sincronizar uma sessão. A captura da fixture mostra a tela inicial, não comprova sua execução nem o tamanho do store. |
| Saídas de ferramenta | A conversão V1 consulta `part.state.output` e pode truncá-la para o modelo; a hidratação já carrega as partes. | Não há medição de bytes vivos por saída. A resposta de 200.000 caracteres da carga não prova uma saída de ferramenta desse tamanho. |
| Grafo | `GraphifyAdapter.read` lê e decodifica `graph.json`; consultas e `locate` podem materializar nós e grafos. | O percurso medido não comprova uma consulta de grafo representativa nem retenção após a operação; não há tamanho atribuível. |
| Filas de eventos | O endpoint SSE V2 usa `EventV2.allBounded` com capacidade de 256 por assinante. | Um limite em número de eventos não determina bytes ou ocupação; não há telemetria de fila nem evidência de que ela domine. Isso não classifica outras filas. |

Ficam sem explicação os objetos e allocators responsáveis pelos mapas privados
anônimos, a permanência após repouso, a contribuição individual de cada
origem e o pico global entre amostras. As mudanças entre janelas ocorreram
junto a vários trabalhos e coleta de lixo não controlada; não isolam um
mecanismo. O percurso e as leituras continuam disponíveis em
`~/.local/state/positronic-f4-composition/records/f4/`; a seleção de janelas
segue `bin/f4-composition-report.py` e as parcelas vêm de `memory.stat` das
mesmas amostras. Esta análise não estabelece a causa de OOM ou do consumo da
instalação operacional.

### Resultado parcial — atribuição por origem disponível na fixture, 2026-11-20

O ensaio exploratório usou uma execução curta e uma sequência de vinte
turnos, em cópias privadas do banco representativo preparadas antes de entrar
nos cgroups. Cada servidor rodou em scope dedicado de 2 GiB, sem swap e sem
MCPs. O provider ficou dentro do scope e o ensaio não teve o isolamento de
filesystem da referência. Após readiness, uma sessão
V1 recebeu um turno por vez, foi aguardada até idle, teve o histórico lido
pelo endpoint normal e repousou 2 s antes da coleta. A resposta do provider
determinístico tinha tamanho pequeno e estável. O experimento de saída
`PAD:200000` não produziu conteúdo grande persistido. A origem desse limite não foi
isolada e o ensaio foi descartado para atribuição.

| Condição | Mensagens no histórico | `memory.current` | `anon` | PSS servidor |
|---|---:|---:|---:|---:|
| Antes do turno curto | 0 | 300,9 MiB | 297,2 MiB | 402,3 MiB |
| Um turno curto | 2 | 607,5 MiB | 594,3 MiB | 698,9 MiB |
| Primeiro turno da sequência longa | 2 | 606,4 MiB | 594,1 MiB | 697,4 MiB |
| Cinco turnos | 10 | 625,1 MiB | 609,0 MiB | 713,3 MiB |
| Dez turnos | 20 | 564,8 MiB | 548,0 MiB | 652,4 MiB |
| Quinze turnos | 30 | 583,6 MiB | 566,9 MiB | 670,3 MiB |
| Vinte turnos | 40 | 591,6 MiB | 574,8 MiB | 678,4 MiB |

Na execução curta, a parcela anônima subiu cerca de 297 MiB entre o repouso
inicial e a primeira amostra pós-turno. Na sequência longa, variou de forma
não monotônica e terminou 19,3 MiB abaixo da primeira janela pós-turno.
Isso não identifica coleta de lixo, bytes retidos por histórico ou a causa
do aumento inicial. Sem repetição e com repouso de 2 s, a série não resolve
a hipótese de crescimento sustentado nem representa históricos com partes
grandes.

As demais classificações disponíveis são limitadas pelo percurso e pela
instrumentação:

| Origem | Classificação no perímetro medido |
|---|---|
| Projeções da TUI | A janela de attach elevou o cgroup a 963,5 MiB, com PSS de 324,5 MiB na TUI. Ela não abriu uma conversa e não permite atribuir o valor à projeção de mensagens ou partes. |
| Saídas de ferramenta | Não medida. O provider do ensaio não emitiu chamada de ferramenta e `PAD:200000` não persistiu saída grande. |
| Grafo | Não medida. O percurso não chamou a API Graphify nem havia telemetria de objetos ou bytes do grafo vivos após a consulta. |
| Filas de eventos | Sem ocupação mensurada. O código da release limita a assinatura SSE a 256 eventos por assinante, mas não expõe tamanho em bytes ou amostra de ocupação. |
| Parcela anônima remanescente | Não explicada. Os mapas mostram memória privada anônima, mas não suas referências ou tipos de objeto. |

As parcelas do cgroup foram tratadas por sua própria semântica. Na sequência
longa, `file` variou de 0,3 a 12,2 MiB e `kernel` de 2,0 a 3,2 MiB.
Elas entram em `memory.current`, mas não foram classificadas como
retentores JS. RSS e PSS do servidor também não foram somados ao total do
cgroup. A evidência está em
`~/.local/state/positronic-f4-attribution-v3/summary.json`. As duas
tentativas anteriores em `positronic-f4-attribution/` e
`positronic-f4-attribution-v2/` não são evidência válida: a primeira criou
a cópia do banco dentro do cgroup e carregou seu cache de arquivo, e a
segunda só verificou o percurso curto antes de a escala ser executada.

### Resultado — correlação com as fases 1–3 e hipóteses para 5–14

As amostras das fases 0 e 4 apontam para o primeiro turno e o attach como
janelas de investigação. A parcela anônima domina nas duas referências,
mas as janelas usam artefatos e estados iniciais diferentes. A composição
orienta a escolha dos ensaios e não fornece um delta causal entre fases.
Os resultados abaixo usam somente as comparações válidas de cada fase.

| Fase | Compatibilidade entre mecanismo e efeito | Decisão para a meta |
|---|---|---|
| 1 — Poda | A exclusão antes da descida confirma menos trabalho de enumeração e evita o índice FFF no HOME. A amostra final de `file` e `kernel` é compatível com esse percurso podado, sem contrafactual equivalente para atribuir a diferença à poda. A Fase 4 confirma `anon` como classe dominante, mas não identifica um retentor JS que atribua à poda a memória do pico. | Manter a proteção. Efeito de memória indeterminado, com contribuição zero no balanço até haver comparação válida. |
| 2 — Aquisição sob demanda | O registro de 3 → 1 construções confirma a eliminação de trabalho antecipado. As diferenças de memória nas três rodadas por build ficaram na variabilidade do próprio ensaio. A Fase 4 não identifica o índice como origem do patamar, e a maior latência mediana da primeira busca é compatível com a aquisição transferida para essa requisição. | Manter. Neutra em memória no cenário medido. A Fase 13 ainda trata a vida útil após a aquisição. |
| 3 — Listagem leve | Com payload sintético, a página caiu de 12.629.137 para 52.597 bytes e o pico mediano da listagem de 407,1 para 328,4 MiB. Reduzir leitura, decodificação e serialização é compatível com o ganho local. O attach da Fase 4 não abriu uma conversa e não comparou as variantes da listagem. | Manter. Ganho demonstrado na janela da listagem sob carga sintética. Efeito global indeterminado, sem crédito na meta integrada. |

As hipóteses abaixo passam a orientar as verificações já previstas em cada
fase. Cada comparação deve relacionar o volume de trabalho à janela em que
ele ocorre e registrar efeito neutro quando o delta de memória ficar dentro
da variação do ensaio.

| Fase | Hipótese revisada e evidência para avaliá-la |
|---|---|
| 5 — TUI | O attach justifica investigar primeiro o bootstrap. Separar primeira tela de abertura de conversa mista e medir bytes por consulta, volume de mensagens e partes no store e tempo até uso. A queda após detach inclui mudanças no servidor e não isola uma projeção. |
| 6 — Grafo | A hipótese fica restrita ao pico de recall opt-in com leitura integral repetida. Relacionar leituras e decodificação ao pico e ao repouso no backend medido. O grafo não foi exercitado de forma representativa na Fase 4. **Avaliada na fase 6:** 192 → 1 leitura integral por recall (documento) e 192 → 0 (SQLite), com pico de processo −145,7 MiB no backend de documento; sem crédito na meta global. |
| 7 — Replay durável | Lotes menores podem reduzir bytes simultâneos durante replay longo. Medir lote em trânsito, volume total lido e pico durante o replay. O volume persistido do log e a ocupação da fila ao vivo têm hipóteses próprias nas fases 14 e 12. **Avaliada na fase 7:** bytes simultâneos no maior lote 31,5 MiB → 242,3 KiB (2.000 eventos, payload de 16 KiB), com pico de processo −30 MB; o volume total lido é o mesmo e a latência do replay a frio triplica (70 ms → 230 ms); sem crédito na meta global. |
| 8 — Contexto V1 | A hipótese é reduzir hidratação temporária quando há compactação válida e histórico anterior à fronteira. Medir páginas e partes efetivamente evitadas e pico do turno. A série curta da Fase 4 não atribui o salto inicial ao histórico nem mede esse percurso. **Avaliada na fase 8:** com compactação válida, 9 → 3 páginas lidas e 401 → 101 partes hidratadas (sessão de 400 mensagens), com pico de processo −13 MiB e latência menor; o contexto entregue é idêntico ao da leitura integral; sem crédito na meta global. |
| 9 — Contexto V2 | Testar a coexistência de linhas, mensagens decodificadas e request do provider em uma sessão longa com continuação. Medir bytes máximos em cada etapa e o pico. A série V1 não serve de contrafactual para V2. |
| 10 — Diffs | Testar pico durante mudanças grandes e geração do patch, incluindo subprocessos Git no cgroup. A economia da Fase 3 veio da leitura da lista e não quantifica a geração de diffs. |
| 11 — Saídas de tools | Medir saída real de ferramenta e confirmar os bytes produzidos antes de comparar o pico. Incluir dados estruturados e medir o que permanece na projeção e no prompt. A resposta sintética do provider não qualificou essa carga. |
| 12 — Filas | Testar crescimento durante rajada com consumidor lento e liberação após desconexão. Medir ocupação em eventos e bytes, além do pico. O limite V2 de 256 eventos não mede ocupação nem caracteriza as demais filas. |
| 13 — Locations | Testar patamar pós-repouso após churn de Locations que adquiriram recursos, registrando instâncias e finalizações. A neutralidade da aquisição sob demanda na Fase 2 não resolve a retenção depois do primeiro uso. |
| 14 — Log persistido | Medir redução lógica e física do log e, em separado, o efeito residente em `file` com cache comparável. Na amostra de attach da Fase 4, `file` foi 24,7 MiB e `anon` 932,4 MiB. A prioridade continua abaixo das fases ligadas às janelas da fixture. A origem dos 3,2 GiB de `file` na instalação segue em aberto. |

A correlação está concluída. O saldo anônimo, o pico entre amostras e a
causa do OOM instalado seguem sem atribuição.

### Resultado — ensaios pareados por origem

A série usou o servidor e a TUI do build
`0.1.0-native.12b831dc0455.d241d4c8079f` (Bun 1.4.2, SHA-256 do
executável `de9ed666d8cdfe5b2c80540f1923db33697e718332228cc61782cf5b99878e19`).
Cada condição começou com processo novo e cópia privada do banco
representativo de 3,0 GB, preparada antes da entrada no cgroup. O scope de
2 GiB tinha swap desabilitado, sem MCPs, com servidor, TUI e driver dentro
do sandbox que excluía o HOME operacional. O provider determinístico e o
coletor ficaram fora do cgroup. A ordem das condições foi invertida na
segunda repetição. As amostras foram obtidas a aproximadamente 0,15 s,
com 10 s de repouso antes da carga e 15 s depois da operação ou do detach.
Nenhuma amostra válida registrou swap ou eventos `max`, `oom` e `oom_kill`.

Cada célula de delta registra as três repetições em MiB. Primeiro se
subtrai o repouso inicial de cada condição e depois se subtrai a condição
de controle da condição de carga. O pico é a maior amostra de
`memory.current` durante o trabalho ou enquanto a conexão permanece
aberta. O repouso usa a última amostra da janela de 15 s. As amostras
das parcelas e dos processos são próximas no tempo e não constituem uma
partição aditiva.

| Comparação | Δ pico do cgroup (MiB) | Δ após repouso (MiB) | Controle da carga e classificação |
|---|---:|---:|---|
| Histórico, 4 → 80 mensagens | −13,9 / −57,2 / −79,5 | −4,2 / −31,4 / +12,5 | O provider confirmou 6 → 82 itens nas rodadas instrumentadas. A escala exercitada não explica o salto do primeiro turno. |
| Partes, 64 → 8.192 bytes de texto por parte (4 mensagens) | −11,3 / −39,7 / −106,6 | −7,2 / −21,8 / +6,5 | O turno completou nos dois tamanhos. A série não sustenta atribuir o salto inicial à carga das partes testadas. |
| TUI, tela inicial → conversa com 80 mensagens | +82,1 / −2,2 / +120,4 | −29,6 / −62,7 / +39,0 | A conversa exibiu as partes sintéticas. O processo da TUI apresentou aumento de PSS no attach. O delta do cgroup variou entre pares. |
| Graphify, recall desligado → ligado | +201,2 / −37,4 / +174,4 | +17,1 / −9,5 / −9,9 | Grafo de 11.456.515 bytes com 1.500 nós e suportes. Controle sem aberturas do arquivo durante o turno. Recall abriu o arquivo e incluiu referência no pedido ao modelo. O sinal de pico variou e o repouso não sustentou aumento consistente. |
| Shell, 64 → 524.288 bytes de saída | +18,0 / +25,1 / +18,9 | +35,9 / +35,1 / +43,4 | Os 64 ou 524.288 bytes sintéticos chegaram ao histórico e ao provider. O percurso apresentou aumento nas três rodadas, inclusive após 15 s. |
| SSE por Location, cliente rápido → lento | +126,9 / +10,4 / −8,1 | −0,9 / −1,8 / +9,6 | Mesmas 120 atualizações de sessão com títulos de 32 KiB. O rápido recebeu os 120 eventos. O lento parou de ler após conectar e acumulou 2.689.024 bytes na fila de envio TCP. A fila JS não foi observada. |

Nas rodadas 2 e 3 do recall, registraram-se seis aberturas do arquivo
durante o turno. A primeira rodada registrou pelo menos uma abertura e
usou uma máscara de inotify que permitia coalescer aberturas sucessivas.
A referência recebida pelo provider confirmou a decodificação em todas
as rodadas com recall ligado, sem contador individual de decodificações.

O pico de `memory.stat:sock` no SSE foi 0,00 / 0,05 / 0,00 MiB
com cliente rápido e 3,77 / 3,77 / 3,77 MiB com cliente lento.
A parcela voltou a zero nas janelas após desconexão. Isso localiza a
pressão reproduzida nos buffers de rede. A diferença total do processo
envolve outras alocações sem atribuição direta à fila interna.

O coletor registra PSS, RSS anônimo e de arquivo, mapas privados
sujos, threads e descritores. `file` e `kernel` continuam no total do
cgroup. O PSS delimita a comparação entre processos de mesmo papel. Somar
RSS ou PSS não reconcilia o total do cgroup. As maiores parcelas anônimas
também incluem memória de runtime e de allocators sem origem observável
por objeto. As perdas de leitura quando PIDs saíram entre consultas a `/proc` ficaram
registrados nas amostras brutas.

Na primeira repetição com a conversa aberta, o cgroup tinha 1.120,7 MiB, dos
quais 1.091,6 MiB de `anon`, 22,0 MiB de `file` e 5,5 MiB de `kernel`.
Na mesma amostra, o RSS anônimo era 788,6 MiB no servidor e 289,8 MiB na
TUI. O PSS era 821,9 e 337,0 MiB, respectivamente. Nas três amostras de
pico, o PSS da TUI passou de 291,6 / 284,9 / 329,8 MiB na tela inicial
para 337,0 / 334,4 / 395,5 MiB ao abrir a conversa. A comparação inclui
o trabalho de busca e renderização nos dois processos.

Uma sondagem separada pela API de plugins da TUI contou **80 mensagens e
80 partes** da sessão sintética no store com a conversa aberta. Na tela
inicial, ambas as contagens eram zero para a mesma carga sem abertura
da sessão. A sondagem registrou somente contagens e não entrou nos pares
usados para medir memória.

Item concluído dentro dos limites de atribuição da fixture. Os pares
delimitam o custo de abrir uma conversa, ler o grafo, processar a saída do
shell e manter um consumidor SSE lento. O ensaio com saída grande mede o
percurso completo do shell à continuação do modelo. Ele não separa o custo
de gerar a saída do custo de persistir, transformar ou reenviar seu texto.
A tentativa de medir uma ferramenta com saída estruturada não completou o
turno e foi descartada. A ocupação da fila interna e os bytes vivos por
origem continuam sem medida. As rodadas não ordenam os maiores retentores
JS nem explicam o patamar anônimo remanescente ou o OOM instalado. A
verificação integrada equivalente à Fase 0 foi executada e seus limites
estão registrados abaixo.

Evidência privada em `~/.local/state/positronic-f4-paired-evidence/`,
com séries por processo e cgroup, eventos das janelas, contadores do
provider e procedimentos da fixture em `evidence.tar.gz`, além das
amostras selecionadas em `summary.json`.

### Resultado — verificação integrada e linha de base, 2026-11-20

Executaram-se três percursos integrados equivalentes com processo novo e
restauração do mesmo banco representativo de origem (3.022.745.600 bytes;
`PRAGMA quick_check=ok` em cada cópia), usando o build
`0.1.0-native.12b831dc0455.d241d4c8079f`, Bun 1.4.2 e executável SHA-256
`de9ed666d8cdfe5b2c80540f1923db33697e718332228cc61782cf5b99878e19`.
Cada fixture usou provider determinístico fora do cgroup, sem MCPs, a árvore
real montada somente para leitura, scope dedicado de 2 GiB sem swap e
amostragem de cerca de 150 ms. O percurso manteve 30 s de repouso inicial,
30 s após o primeiro turno, bloco fixo de pico e attach/repouso da TUI na
Home. As três cópias vieram do mesmo snapshot-fonte; seus hashes finais
diferem porque cada percurso gravou sessões e eventos próprios. Não houve
swap nem eventos `max`, `oom` ou `oom_kill`; `memory.peak` global ficou entre
1.080,2 e 1.088,4 MiB.

Valores em MiB. Repouso é a última amostra dos 10 s finais; primeiro turno
e pico de carga são máximos amostrados de suas janelas. Cada célula informa
mediana (faixa das três execuções). PSS/RSS e mapas são do servidor na mesma
amostra aproximada e não se somam ao cgroup.

| Janela | `memory.current` / `anon` / `file` / `kernel` | PSS servidor / RSS anônimo | Mapa privado sujo `[anonymous]` | `JSStructureHeap` / `JSJITCode` |
|---|---:|---:|---:|---:|
| Repouso inicial | 305,8 (303,1–305,8) / 302,9 (299,6–303,2) / 0,1 / 2,0 | 404,6 (401,4–404,8) / 290,8 (287,6–291,0) | 281,3 (277,9–281,5) | 4,8 / 4,3 |
| Primeiro turno V1 | 692,2 (687,1–696,8) / 675,5 (671,1–680,0) / 12,0 (11,3–12,3) / 3,0 (3,0–3,3) | 788,2 (783,2–791,3) / 663,3 (658,9–667,9) | 646,4 (642,0–647,0) | 7,7 / 8,9 (8,4–8,9) |
| Pico de carga (V1, `summarize`, V2, churn e busca) | 685,8 (669,2–840,6) / 668,9 (650,2–821,9) / 13,8 (13,0–13,8) / 3,0 (3,0–3,3) | 780,8 (762,6–934,4) / 656,2 (637,9–809,7) | 636,2 (617,4–776,9) | 7,7 / 11,3 |

No primeiro turno, a elevação sobre o repouso inicial foi repetível: `anon`
subiu 368–380 MiB e `memory.current`, 381–394 MiB. O turno retornou HTTP 200,
a resposta tinha três partes e a hidratação seguinte contou duas mensagens.
Em cada bloco de pico, `summarize` e as buscas retornaram HTTP 200, dois
turnos V2 drenaram e foram criados/alterados 150 arquivos (75 modificados).
Relativamente ao repouso aquecido imediatamente anterior, `anon` no máximo
amostrado do bloco subiu 172, 187 e 341 MiB. Após 30 s, restaram 20, 22 e
126 MiB acima desse patamar aquecido. Portanto a **classe de origem** foi
estável (`anon` no cgroup e mapa privado sem nome no processo), mas a
magnitude do pico e do residual não foi estável na terceira rodada. A mesma
carga explica a posição temporal do aumento, porém os dados não separam
alocação transitória, retenção por allocator e coleta de lixo; o excedente
da terceira rodada fica sem atribuição.

Para completar a composição de processo, o RSS de arquivo do servidor foi
116,4–116,5 MiB em repouso e 128,9–129,5 MiB no primeiro turno e no bloco de
pico. O servidor tinha 15–16 threads e 17–24 descritores em repouso;
18–20 threads e 24–28 descritores no primeiro turno; no pico, 20 threads e
23 descritores. Esses contadores acompanharam o processo, mas RSS de arquivo
continua sobreposto/compartilhado e não deve ser adicionado ao cgroup.

O attach da TUI à Home foi repetível e coincidiu com o maior pico global
amostrado: `memory.current` 1.076–1.087 MiB, `anon` 1.042–1.053 MiB, `file`
27,0–27,8 MiB e `kernel` 5,3 MiB. O PSS do servidor ficou em 851–861 MiB e o
da TUI em 318–320 MiB; seus mapas `[anonymous]` ficaram em 764–773 e
232–234 MiB, respectivamente. O RSS de arquivo foi 129,4–129,6 MiB no
servidor e 132,7 MiB na TUI; eram 20/17 threads e 41/34 descritores.
A soma dos PSS excede `memory.current`, por
páginas compartilhadas e escopos de contabilização distintos. `anon` foi
cerca de 97–99% do cgroup em todas as janelas; os mapas JS nomeados
permaneceram pequenos. Isso registra a linha de base **por classe de origem
e janela**, sem identificar objetos ou referências JS vivos. O maior mapa
`[anonymous]` demonstra memória privada anônima, não prova de heap JS retido.
`file` e `kernel` continuam parcelas do cgroup e não foram classificados
como retentores JS.

A amostragem por processo teve corridas de `/proc` quando processos
auxiliares encerraram entre consultas; cgroup e servidor continuaram
observáveis, sem perda de janela. Os registros completos, eventos e resumo
por rodada estão em `~/.local/state/positronic-f4-integrated/`. A Fase 4 está
concluída no perímetro da fixture, com variação do pico e do residual
explicitamente registrada; atribuição por objeto, ocupação da fila interna
e causa do OOM da instalação continuam sem explicação e ficam registradas
como tais para as fases seguintes.

## Fase 5 — Reduzir o bootstrap da TUI

**Mudança:** em [sync.tsx](../../../../packages/tui/src/context/sync.tsx), carregar
somente os dados necessários à primeira tela e à seleção de sessão/modelo.
Adiar recursos MCP, LSP, formatadores e consultas secundárias para o primeiro
consumidor; deduplicar consultas em curso por workspace e ignorar respostas
obsoletas. Na conversa, usar uma janela inicial menor de mensagens e pedir
diff sob demanda, preservando mesclagem V1/V2, paginação e streaming.

- [x] Mapear as dependências da primeira pintura e de `--continue`.
- [x] Aplicar `projection: "light"` à lista do bootstrap, preservando
  filtros, retomada e detalhes já hidratados; cobrir a reconciliação com
  eventos e respostas em curso antes de considerar a troca concluída.
  Manter no caminho crítico seleção de modelo/agente, Location e dados
  exigidos pela tela; não adiar a inscrição de eventos a ponto de perder
  atualizações da janela inicial.
- [x] Mover consultas de inventário secundárias para as telas ou ações
  correspondentes. Não iniciar todos os pedidos adiados em segundo plano
  ao terminar a primeira pintura. Preservar indicadores necessários e a
  fronteira entre consultar status e iniciar recursos.
- [x] Deduplicar pedidos por contexto, cancelar ou ignorar respostas
  antigas ao trocar workspace/sessão. Hidratar histórico recente com
  janela menor e cursor estável; reter a mesclagem V1/V2 e a deduplicação
  com eventos ao vivo. Carregar diff ao abrir sua visualização.
- [x] Completar o acesso a páginas anteriores para histórico legado e
  misto: hoje `session.previous()` navega apenas pelo cursor V2 e troca
  a janela visível. Reusar a navegação existente; avançar as fontes sem
  pular mensagens no encontro das janelas, reconciliar IDs e manter
  limitadas as mensagens e partes retidas. Preservar a falha explícita
  e o retry da hidratação V2; não marcar uma sessão como sincronizada
  usando apenas uma resposta parcial após erro.
- [x] **Tentativa curta do gate V2:** confirmar o modelo no catálogo da
  Location da sessão e realizar um turno contra o provider local, exigindo
  chamada recebida pelo stub e resposta persistida. O resultado e as
  limitações estão registrados abaixo; um gate reprovado não equivale a
  comportamento qualificado.
- [ ] **Qualificação da fixture:** combinar as regressões detalhadas do
  checkout com a verificação curta do binário da [Fase 15](#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção).
  Reportar separadamente o que foi observado em cada escopo.

### Resultado de implementação — 2026-11-21

No checkout, a lista de sessões usa a projeção leve, mantém filtros e escopo
por workspace e só bloqueia o bootstrap quando `--continue` precisa escolher
uma sessão. A reconciliação preserva sessões atualizadas/excluídas por eventos
durante pedidos em voo e detalhes já hidratados. O bootstrap normal deixa de
buscar a lista e inventários secundários; consumidores de Home, conversa,
autocomplete, diálogos, seletor e sidebar chamam loaders deduplicados no
workspace/Location aplicável. Respostas de contexto que perdeu vigência são
ignoradas. Eventos sem workspace invalidam apenas catálogos já solicitados no
mesmo diretório, incluindo os contextos de workspace correspondentes.

A hidratação inicial mescla V1/V2 com janela de 30 mensagens, mantém streaming
e deduplicação por ID, e deixa de consultar diff; o slot visível “Modified
Files” solicita o diff ao montar. A seleção durável V2 vence quando presente;
mensagens legadas recuperam a última seleção quando falta projeção V2, e uma
resposta de sessão nova só é superada por troca ao vivo concorrente ou evento
durável de modelo.

**Verificação no checkout:** `bun typecheck` passou em `packages/tui`; os
testes focados de catálogo, seleção de modelo, bootstrap, reconciliação de
sessões e hidratação concorrente passaram (25 testes). A suíte completa teve
775 aprovados, 1 skip e 3 falhas: expectativa de consulta a
`/experimental/positronic/projects/opened` em `journal-route.test.tsx` e dois
testes de callbacks de descarte em `plugin-api-fixtures.test.ts`. Esses testes
e as rotas correspondentes não foram alterados; causa/base dessas falhas não
foi estabelecida nesta execução. Mensagens `ENOENT` de KV e o fallback
`ConfigRemoteAuthError` foram ruído de fixture sem falha correspondente.

Naquele estado parcial, os três itens implementados ainda não incluíam
paginação anterior para histórico legado/misto nem a verificação única com
medições de requisições, retenção, memória e tempo até tela utilizável. Não se
mediu ganho de memória ou latência, nem se afirmou qualificação instalada.

### Resultado — paginação de histórico misto, 2026-11-21

`session.previous()` agora lê e avança separadamente o cursor V1 (`X-Next-Cursor`)
e o cursor V2. Cada fonte busca até metade da janela de 30 mensagens; a união
por ID, ordenada por horário e ID, não excede a janela mesmo quando as fontes
retornam conjuntos sem sobreposição. Mensagens repetidas preservam partes e
metadados legados quando disponíveis; ao trocar de página, partes fora da
janela são removidas. Cursores e store só avançam depois de ambas as respostas
necessárias serem válidas. Falha de uma fonte mantém a página confirmada e os
dois cursores para retry.

**Verificação no checkout:** os testes focados de paginação, hidratação e
streaming passaram (18 testes); `bun typecheck` em `packages/tui` e
`git diff --check` passaram. Os casos cobrem sobreposição de IDs, ordenação,
duas páginas sucessivas, remoção de partes fora da janela e falha/retry sem
avanço parcial. A verificação integrada abaixo não foi executada: o build
nativo exige Bun 1.4.2, não encontrado nos caminhos locais verificados
(o Bun disponível é 1.4.4), e o harness existente não cobre a sequência de
retomar sessão mista longa, paginar e abrir detalhe adiado. O serviço nativo
instalado foi apenas inspecionado e permaneceu ativo; nenhuma instalação,
reinicialização ou alteração de serviço foi feita. Não há medição nova de
requisições/bytes, contagem integrada, pico do cgroup pai ou latência, nem
qualificação de memória desta fase.

### Resultado — gate curto V2, 2026-11-21

Foi executado um único smoke com a build limpa do commit `ea9dcac015`,
HOME/banco novos (SQLite de 258.048 bytes), Location exclusiva e provider
stub local. O servidor recebeu `OPENCODE_CONFIG_DIR` apontando para a
configuração privada da fixture, a mesma fonte usada pela TUI. Na Location da
sessão, `GET /api/model` retornou HTTP 200 e incluiu `openai/fixture-mini`;
criação da sessão e admissão do prompt também retornaram HTTP 200.

**Gate reprovado:** o stub não recebeu requisição e a resposta esperada não
apareceu na sessão. O log do runtime mostra que o turno tentou
`https://api.openai.com/v1` e recebeu HTTP 401 `invalid_api_key`; a fixture
usava uma chave fictícia, não uma credencial operacional. A causa observada é
a precedência da migração V1→V2: `provider.api` aponta para o endpoint OpenAI,
e prevalece sobre `provider.options.baseURL`, que aponta para o stub local.
Assim, a presença do modelo no catálogo não demonstrava que o endpoint do
provider estava corretamente configurado para o ensaio.

Evidência diagnóstica privada: `/tmp/positronic-f5-v2-smoke-_twh9hvb/`
(`server.log`, log do runtime e banco pequeno). Os processos do smoke foram
encerrados. Não houve cópia do banco representativo, coleta cgroup, execução
da TUI ou medição de Home/conversa.

**Fechamento da Fase 5:** a implementação e os testes de checkout foram
encerrados, registrando esta limitação de qualificação a pedido do owner. A
qualificação do binário permanece pendente. O seguimento mínimo está na
[Fase 15](#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção),
que distingue o que já foi testado no checkout das lacunas no binário.
Este resultado da Fase 5 não demonstrou ganho de memória ou latência.

### Mapeamento da primeira tela e da retomada

O inventário abaixo registra a análise que orientou a implementação. A
primeira pintura e a tela utilizável têm condições distintas:

| Caminho | Dependências e comportamento atuais |
|---|---|
| Pintura | Em [app.tsx](../../../../packages/tui/src/app.tsx), `ready` depende da conclusão de `pluginHost.start`, inclusive em falha; a Home ou a rota de sessão é montada depois disso. Esse sinal não espera `sync.status`. `OPENCODE_FAST_BOOT` altera o loading e `sync.ready`, mas não conclui as consultas. |
| Bootstrap | [sync.tsx](../../../../packages/tui/src/context/sync.tsx) inicia `project.sync`, providers legados, lista de providers, capabilities, agentes e config. A lista de sessões só é bloqueante com `--continue`; o bootstrap normal não busca inventários secundários nem dispara uma segunda rajada depois de completar. |
| Location | [project.tsx](../../../../packages/tui/src/context/project.tsx) consulta path e projeto atuais e, havendo ID, directories. A lista calcula o path relativo ao worktree ou usa `scope: "project"`. Consultas de workspace são deduplicadas e respostas de workspace obsoleto são ignoradas. |
| Modelo e agente | [local.tsx](../../../../packages/tui/src/context/local.tsx) usa agentes e config do sync, seleção persistida localmente, defaults de providers e catálogo V2 da Location efetiva. Catálogos de modelo/provider são solicitados pelo consumidor e atualizados por eventos quando já utilizados. A Home espera `sync.ready` e `local.model.ready` para enviar `--prompt`. |
| `--continue` | A rota inicial usa o ID provisório `dummy`; ao sair de `loading`, `app.tsx` escolhe a sessão raiz de maior `time.updated` na lista leve. `listSessions()` pede os últimos 30 dias e ordena por ID para o store. Com `--fork`, a sessão escolhida é bifurcada antes da navegação. Sem correspondência não há navegação nesse efeito. |
| Conversa | [routes/session/index.tsx](../../../../packages/tui/src/routes/session/index.tsx) busca o detalhe, ajusta workspace e depois sincroniza a sessão. Na candidata integrada, o sync busca detalhe, tarefas e até 15 mensagens por fonte; mescla por ID, preserva eventos concorrentes e limita a janela visível a 30. Diff é pedido pelo slot visível de arquivos. `local` usa a projeção V2 da sessão e mantém fallback para histórico legado de seleção de modelo. |

Comandos e recursos são carregados pelo autocomplete; LSP, MCP e status de
sessão pela conversa ou diálogos; formatadores pelo Status; autenticação e
estado Console pela seleção de provider; VCS por consumidores de diretório e
Home; workspaces pelo seletor correspondente. O status `complete` é publicado
quando o bootstrap essencial termina; status MCP/LSP continua sendo leitura
observacional e não deve adquirir ou iniciar recursos.

O [SDK](../../../../packages/tui/src/context/sdk.tsx) inicia a fonte de eventos
em `onMount`; `Sync` registra seu handler durante a inicialização e `Data`
registra o seu em `onMount`. A conexão SSE/assinatura externa é assíncrona e
não existe aqui um handshake explícito que prove que ela antecede todos os
snapshots. Não se deve deslocar esses registros para depois da pintura nem
presumir que a ordem por si só elimina a janela de perda. A hidratação de
mensagens rastreia IDs tocados ao vivo; a lista leve reconcilia revisões de
eventos e preserva detalhes já hidratados. A assinatura SSE continua sem
handshake explícito de prontidão, portanto a mudança não afirma eliminar essa
janela.

`projection: "light"` omite `revert` e `summary.diffs`; o detalhe continua
necessário para a conversa. O seletor carrega a lista sob demanda, e
`session.refresh()` reutiliza a projeção leve sem mudar filtros ou escopo.

Os testes existentes de [sync](../../../../packages/tui/test/cli/cmd/tui/sync.test.tsx),
[hidratação concorrente](../../../../packages/tui/test/cli/cmd/tui/sync-live-hydration.test.tsx),
[eventos V2](../../../../packages/tui/test/cli/cmd/tui/sync-v2-live.test.tsx),
[erro e retry](../../../../packages/tui/test/cli/cmd/tui/sync-undefined-messages.test.tsx)
e [lifecycle da aplicação](../../../../packages/tui/test/app-lifecycle.test.tsx)
cobrem projeção/escopo, seleção de `--continue`, detalhe já hidratado,
hidratação concorrente e eventos durante bootstrap. A paginação legada/mista
foi implementada e testada no checkout (resultado acima); navegação e métricas
ainda dependem da qualificação integrada.

## Fase 6 — Evitar carregamentos integrais repetidos do grafo

**Mudança:** em [global-adapter.ts](../../../../packages/positronic-memory-graphify/src/global-adapter.ts)
e [recall.ts](../../../../packages/opencode/src/positronic/memory/recall.ts),
agrupar termos e filtros de um recall numa operação de leitura consistente;
evitar materializar o mesmo documento a cada consulta. No SQLite, projetar
e buscar candidatos por índice, paginar sem truncar antes da verificação de
acesso e decodificar só as evidências necessárias. No backend de documento,
reusar uma leitura apenas durante a operação, sem cache global de visões
autorizadas. Preservar grants, precedência, revisão e cursor; manter recall
opt-in e medir esta fase com ele ligado.

- [x] Mapear `recall → MemoryAccess → query → read` e identificar quais
  filtros, ranking e autorização são aplicados hoje. Agrupar os termos e
  escopos por turno para reutilizar a leitura sob a mesma revisão do grafo,
  sem misturar permissões entre atores ou sessões.
- [x] No SQLite, separar seleção de candidatos e hidratação de conteúdo:
  usar projeção e índices para filtros aplicáveis, buscar as evidências e
  suportes necessários aos candidatos, e avançar até preencher a página
  **após autorização**. Manter ranking, desempate, cursor e visibilidade
  observável. Se um filtro não puder ser empurrado para o SQL com a mesma
  semântica, aplicá-lo no lote antes de emitir, sem retornar linhas ocultas.
- [x] No backend de documento, reutilizar um snapshot validado durante
  a operação de recall e liberá-lo ao terminar. Não alterar o formato ou
  a revisão de armazenamento só para unificar backends; um eventual índice
  novo no SQLite não substitui os controles da ADR 0022.
- [x] **Verificação única:** executar recall opt-in com vários termos sobre
  um grafo grande que misture evidências visíveis e ocultas. Comparar
  conteúdo, ordem e ausência de informação não autorizada; medir leituras
  integrais, itens decodificados, pico do turno e patamar pós-repouso.
  Priorizar o backend de documento, onde a fase 4 observou seis aberturas
  em duas rodadas. Se o SQLite também mudar, conferir o mesmo contrato com
  teste existente ou caso focado; não extrapolar o ganho ao outro backend.

### Mapeamento do caminho de leitura

| Trecho | Antes | Depois |
|---|---|---|
| `recall.load` | até 8 termos × 4 escopos = 32 chamadas de `access.query` por turno | uma chamada de `access.match` com os 32 filtros |
| `MemoryAccess` | um principal por consulta (autorização de política por projeto), uma leitura de storage por consulta | um principal e uma leitura de storage para o lote inteiro |
| `GlobalStorage.read` | validava o grafo publicado com uma leitura integral e executava o trabalho sob uma segunda leitura | valida uma vez (documento materializado e validado; SQLite confere o esquema publicado) e mantém o snapshot validado da operação |
| `GlobalAdapter.query` | materializava o grafo inteiro e projetava por consulta | `match` materializa uma vez no backend de documento e seleciona candidatos no SQLite |
| `GlobalOperations.project` | para cada nó, varria o conjunto inteiro de suportes e recalculava os termos lexicais das contribuições | índice de suportes por nó, uma projeção por escopo e um índice lexical por suporte compartilhado entre os escopos |

Os filtros (sessão, projeto, sem projeto, todos), o ranking (termos presentes
no conteúdo, desempate por ID), o teto de nós e a precedência entre escopos
permanecem os mesmos. A autorização continua sendo produzida pelo servidor:
suportes negados são removidos antes de busca, contagem, página e cursor, e a
revisão pública do nó deriva só da projeção autorizada e da geração.

### Implementação — 2026-11-21

- `packages/positronic-memory-graphify/src/global-operations.ts`: a projeção
  autorizada foi separada do filtro lexical. O escopo (sessão, projeto, origem,
  kind) decide a projeção; o texto decide apenas a seleção. A seleção de
  candidatos por escopo é calculada uma vez e reutilizada por todos os termos
  daquele escopo, e o índice lexical é calculado uma vez por suporte e
  compartilhado entre os escopos, guardado como uma única string de tokens por
  suporte.
- `packages/positronic-memory-graphify/src/global-adapter.ts`: `match` responde
  a várias consultas em uma operação. No backend de documento, o grafo é
  materializado e validado uma vez e o snapshot validado serve a operação, sendo
  liberado com a lease. No backend SQLite, a seleção de candidatos acontece no
  banco (escopo e termo) e só os nós, suportes e evidências dos candidatos são
  hidratados e decodificados. O adaptador passou a expor contadores de leituras
  integrais e de itens decodificados para a verificação da fase.
- `packages/positronic-memory-graphify/src/global-sqlite.ts` (novo): seleção de
  candidatos e hidratação no SQLite. O estreitamento por termo é sempre um
  superconjunto: o casamento lexical exato continua valendo sobre a projeção
  hidratada, e nenhuma linha oculta retorna. Sem a função de dobra do SQLite, o
  estreitamento por texto só é aplicado quando o grafo não contém caractere que
  a dobra mudaria.
- `packages/opencode/src/positronic/memory/access.ts`: nova capability
  `experimental.positronic.memory.match`, um lote de `ViewFilter` lido sob um
  principal e uma revisão do grafo.
- `packages/opencode/src/positronic/memory/recall.ts`: os termos e os escopos de
  um turno são agrupados em uma única leitura; a ordem, o ranking, o teto e o
  opt-in permanecem.
- `packages/opencode/src/positronic/memory/global-storage.ts` e `runtime.ts`: a
  leitura que serve um acesso valida o grafo uma vez por operação. A
  revalidação por acesso passou a conferir a existência do artefato e a versão
  de esquema publicada sem materializar o grafo; a inicialização do runtime
  continua validando o grafo publicado e bloqueando artefatos incompatíveis sem
  reparo nem reset.

### Verificação no checkout

`bun typecheck` passou em `packages/positronic-memory-graphify` e em
`packages/opencode`. Os testes do pacote de memória passaram (46 testes), e os
testes focados de memória do agente passaram (79 testes em oito arquivos:
operações do grafo, storage global, operações globais, tools V2, runtime,
inicialização limpa, recall e o transporte HTTP da memória global). O novo
[teste de lote global](../../../../packages/positronic-memory-graphify/test/global-match.test.ts)
compara, nos dois backends, a resposta em lote com a consulta individual para
seis filtros (escopo de sessão, de projeto, sem projeto e geral, com termos
simples e compostos, conteúdo acentuado), verificando os mesmos IDs, a mesma
ordem, o mesmo conteúdo, a mesma revisão e as mesmas contribuições; confirma
que a evidência de um projeto sem grant não aparece, que um nó mantém apenas as
contribuições do escopo autorizado e que o ganho do lote não depende do
estreitamento por SQL. O teste de recall confirma uma única operação por turno,
com um filtro por par termo/escopo. O catálogo de patches foi regenerado e
verificado, e a documentação de capabilities foi regenerada com a nova
capability.

**Suíte completa do agente (comparação com o mesmo estado).** A suíte completa de
`packages/opencode` foi executada duas vezes na mesma árvore de trabalho: uma no
commit anterior e uma com a fase aplicada. As duas execuções falharam em **105
testes**, com **o mesmo conjunto de nomes de teste** — a comparação dos dois
conjuntos não mostrou nenhuma falha exclusiva de um dos lados. A execução com a
fase aplicada aprovou 3.901 testes contra 3.900 do controle (um teste a mais,
o novo caso de recall em lote). As falhas são pré-existentes e dependentes de
ordem: entre elas, `httpapi-positronic-memory.test.ts` recebe a configuração de
recall já capturada pelo runtime do processo e retorna `undefined` no recall,
e o snapshot de texto de ajuda do CLI diverge do comando `mcp policy` já
existente no código. Nenhuma delas foi introduzida pela fase; nenhuma foi
corrigida aqui por pertencer a outras frentes.

### Medição (fixture privada, sem MCPs)

Fixture em `~/.local/state/positronic-f6/`, fora do Git: grafo sintético de
1.500 nós, 1.500 evidências e 1.500 suportes (12,7 MB em `graph.json` e
14,7 MB em SQLite), com evidências de projeto visível, projeto oculto e global,
conteúdo acentuado e oito termos de recall. O percurso é o recall opt-in real
(4 escopos × 8 termos = 32 filtros), executado três vezes por processo, em
processo novo por combinação, com o backend de antes (commit `a4e1d49b80`, a
mesma carga e a mesma fixture) e o de depois. O corpus e a fixture são
idênticos nos dois lados.

| Medida | Documento (antes → depois) | SQLite (antes → depois) |
|---|---:|---:|
| leituras integrais do grafo | 192 → 1 | 192 → 0 |
| documentos materializados | 192 → 1 | 192 → 0 |
| itens decodificados | 288.000 → 4.500 | 288.000 → 20.250 |
| latência de três recalls | 16.476 ms → 809 ms | 17.941 ms → 5.989 ms |
| pico de RSS do processo | 395,3 MiB → 249,6 MiB | 503,7 MiB → 464,1 MiB |
| patamar após repouso e GC | 70,1 MiB → 64,1 MiB | 73,8 MiB → 68,3 MiB |

As três rodadas de cada combinação concordam; o pico do SQLite variou entre
400,1 e 550,5 MiB, e a mediana é a registrada acima. Os dois lados retornam os
mesmos nós nos mesmos filtros (112 nós por recall, com o mesmo conteúdo e a
mesma ordem).

**Leitura do resultado.** O backend de documento deixa de reabrir o arquivo do
grafo por consulta: a releitura observada na fase 4 (seis aberturas em duas
rodadas) torna-se uma leitura por operação de recall, e a validação do grafo
passa a ser a mesma leitura que serve as consultas. O custo por consulta
desaparece porque a projeção é calculada por escopo e o índice lexical por
suporte, e não por par termo/escopo. O backend SQLite deixa de materializar o
documento: o documento integral não é lido e só os candidatos são hidratados.

**Limites.** A medição é do processo, em fixture, e não do cgroup do agente
instalado: ela mede o trabalho e o consumo do processo durante o recall, não a
memória do agente em um turno real, e não substitui a referência da fase 0 nem
o fechamento do plano. O corpus é sintético e a seletividade por termo é
uniforme; um grafo real tem termos mais seletivos, o que reduz o conjunto de
candidatos do SQLite. O pico do SQLite variou mais que o do documento entre
rodadas equivalentes. A mudança é do caminho de leitura da memória global: ela
não toca o consumo do agente observado na instalação, e não deve ser contada
como parcela da meta global.

**Decisão: manter.** A fase remove o trabalho repetido do recall opt-in sem
alterar o que o leitor vê: os mesmos nós, a mesma ordem, a mesma revisão e a
mesma ausência de informação não autorizada. O ganho medido aqui é do processo
da leitura (−145,7 MiB de pico e −6,0 MiB de patamar no backend de documento),
não do agente instalado; as fases seguintes continuam sendo o caminho para o
consumo observado.

Evidência privada fora do Git:
`~/.local/state/positronic-f6/` (`bin/`, `corpus/`, `records/`), com
`graphify-{old,new}.jsonl` e `sqlite-{old,new}.jsonl`. Nenhuma mensagem, token
ou conteúdo privado foi gravado nas evidências.

## Fase 7 — Paginar o fluxo durável de eventos

**Mudança:** em [event.ts](../../../../packages/core/src/event.ts), ler por
`(aggregate_id, seq)` em lotes limitados; avançar o cursor à medida que o
stream drena o lote. Reutilizar a leitura já paginada quando compatível e
aplicar filtro de tipos na origem onde o contrato permitir. Manter o sinal
de eventos novos registrado antes da leitura inicial e drenar até alcançar
o estado corrente sem lacunas, duplicatas ou espera indevida entre lotes.
Paginação limita bytes simultâneos, não necessariamente bytes lidos no replay
integral. Não podar o log.

- [x] Revisar os consumidores de `durable` e da consulta já paginada
  `readAggregate`. Definir leitura interna por sequência exclusiva,
  `ORDER BY seq`, limite de linhas e orçamento de bytes em trânsito; usar
  os índices existentes se adequados. Aplicar o orçamento antes de
  materializar o lote de payloads no processo, por tamanho projetado ou
  leitura incremental. Processar isoladamente evento maior que o orçamento, sem
  omiti-lo, e registrar essa exceção ao teto do lote.
- [x] Vincular a leitura ao consumo do stream, sem carregar o próximo
  lote antes da demanda. Quando houver filtro na origem, não assumir que
  números de sequência sejam contíguos: a retomada deve acompanhar o
  progresso real da consulta e nunca reconhecer como entregue um evento
  ainda não emitido ao consumidor.
- [x] Registrar a assinatura antes da primeira leitura; usar o sinal
  apenas como notificação para continuar até esgotar a consulta. Exercitar
  no desenho a transição histórico → ao vivo e o cancelamento no meio de
  uma página. Não segurar transação ou conexão aberta enquanto o cliente
  remoto estiver parado entre lotes quando isso não for necessário.
- [x] **Verificação única:** ler histórico de várias páginas com
  publicação durante o replay, interromper e retomar pelo último evento
  recebido. Conferir a sequência esperada e a liberação do escopo; medir
  bytes simultâneos por lote, pico durante o replay e volume total lido,
  separadamente; incluir um evento maior que o orçamento no mesmo percurso.

### Mapeamento do caminho de leitura

| Trecho | Antes | Depois |
|---|---|---|
| `EventV2.durable` | lia o histórico inteiro do agregado em uma consulta e devolvia um array com todos os payloads já decodificados | leitura por página sob demanda; o consumidor recebe um evento por vez e o lote seguinte só é lido quando ele pede |
| `readAfter` | `SELECT … WHERE aggregate_id = ? AND seq > ?` sem limite, com todo o payload materializado | `readAggregatePage`: sequência exclusiva, `ORDER BY seq`, teto de linhas e orçamento de bytes, com a varredura de candidatos projetando só `seq` e o tamanho do payload |
| cursor do stream | avançava no fim da leitura, ou seja, antes de o evento ser entregue ao consumidor | avança com o evento entregue; a retomada parte da última sequência realmente recebida |
| sinal de eventos novos | `Stream.fromSubscription` sobre a assinatura, reaberto a cada leitura | assinatura única, registrada antes da primeira leitura; o sinal é apenas notificação para continuar a leitura até esgotar a consulta |
| `readAggregate` | página com `limit` linhas do manifesto da sessão | mesma leitura interna por página, agora com teto de bytes; `hasMore` continua preciso |
| `session.events` | lia todos os eventos duráveis do agregado e descartava os de outros tipos depois de materializá-los | pede ao serviço apenas os tipos do manifesto durável da sessão; o filtro é aplicado no SQL |

O índice existente `event_aggregate_seq_idx` (`aggregate_id`, `seq`) atende à
leitura por sequência; nenhum índice novo foi criado e o esquema do banco não
mudou. O log não é podado: a paginação limita os bytes simultâneos, não o
volume lido no replay integral.

### Implementação — 2026-11-21

- `packages/core/src/event.ts`: a leitura interna por página
  (`readAggregatePage`) projeta, na varredura de candidatos, apenas a
  sequência e o tamanho do payload (`length(cast(data as blob))`), de modo que
  o orçamento de bytes é aplicado antes de qualquer payload ser materializado
  no processo. O lote é preenchido até o teto de linhas e o orçamento; um
  evento maior que o orçamento é entregue sozinho, sem ser omitido, e a
  exceção é registrada em log. O teto de linhas é 256 e o orçamento é 256 KiB
  por leitura.
- `packages/core/src/event.ts`: `readAggregate` passou a reutilizar a mesma
  leitura interna, com o filtro de tipos do manifesto; o `hasMore` continua
  indicando se existe página seguinte e a página pode ser menor que o
  `limit` pedido quando o orçamento de bytes corta o lote.
- `packages/core/src/event.ts`: `durable` passou a ser uma stream puxada
  (`Stream.unfold`). A assinatura do agregado é registrada antes da primeira
  leitura; o wake é apenas notificação; a leitura continua até a página
  voltar vazia, e só então o stream espera. O cursor avança com o evento
  entregue ao consumidor, de modo que a retomada nunca reconhece como
  entregue um evento ainda não emitido. Nenhuma transação ou conexão fica
  aberta entre lotes.
- `packages/core/src/event.ts`: a interface de `durable` admite um filtro de
  tipos versionados, aplicado na origem.
- `packages/core/src/session.ts`: a visão pública de eventos da sessão usa o
  manifesto durável da sessão como filtro de origem, alinhando `session.events`
  à consulta já paginada `session.history`.
- `packages/core/src/event.ts`: `LayerOptions` ganhou a opção
  `observeDurableSubscribers`, usada pela regressão para conferir a liberação
  do escopo da assinatura durável.

### Verificação no checkout

`bun typecheck` passou em `packages/core`. O novo
[teste de paginação](../../../../packages/core/test/event-paging.test.ts) (7 casos)
cobre: histórico de 300 eventos lido em várias páginas, na ordem e sem
duplicatas; publicação durante o replay, entregue na sequência esperada;
interrupção no meio do replay e retomada pela última sequência recebida, sem
lacuna nem duplicata; liberação da assinatura durável quando o stream termina
(contagem de assinantes volta a zero); disponibilidade do banco para outra
escrita enquanto o consumidor está parado entre lotes; evento maior que o
orçamento no mesmo percurso, entregue isolado e na ordem (`[[0], [1, 2], [3]]`
em três leituras); e filtro de tipos na origem, com sequências não contíguas e
retomada pelo progresso real da consulta.

A suíte de `packages/core` executou 1.151 testes: 1.150 passaram e uma falhou,
`DatabaseMigration > declared schema has no ungenerated migrations`, falha
pré-existente reproduzida na árvore de controle sem as mudanças da fase. Os
testes de sessão do agente (`packages/opencode/test/session`) passaram em 430
testes, e a suíte do cliente passou em 16.

### Medição (fixture privada)

Fixture em `~/.local/state/positronic-f7/`, fora do Git: um agregado sintético
com 2.000 eventos duráveis de sessão, medido em dois percursos — payload de
16 KiB (33.080.890 bytes no total) e payload de 1 KiB (2.360.890 bytes no
total) — com três rodadas por combinação. O lado "antes" é
o código do commit `bbfc8c676d` restaurado no mesmo caminho de árvore, com a
mesma carga e a mesma fixture; o lado "depois" é o código da fase. A medição
observa as leituras pelo gancho `beforeAggregateRead`, o RSS por amostragem do
processo e o total de bytes de payload do log por consulta ao próprio banco.

| Medida (2.000 eventos, payload de 16 KiB) | Antes → depois |
|---|---:|
| leituras do histórico | 1 → 134 |
| bytes simultâneos no maior lote | 33.080.890 (31,5 MiB) → 248.115 (242,3 KiB) |
| pico de RSS do processo | 273,4–280,4 MB → 248,2–250,6 MB |
| patamar após o replay e GC | 232,5–238,4 MB → 246,4–248,7 MB |
| latência do replay integral | 69–70 ms → 221–241 ms |

| Medida (2.000 eventos, payload de 1 KiB) | Antes → depois |
|---|---:|
| leituras do histórico | 1 → 10 |
| bytes simultâneos no maior lote | 2.360.890 (2,3 MiB) → 262.070 (255,9 KiB) |
| pico de RSS do processo | 165,2–169,1 MB → 160,5–165,4 MB |
| patamar após o replay e GC | 160,3–163,8 MB → 158,2–161,2 MB |
| latência do replay integral | 18–22 ms → 29–32 ms |

As três rodadas de cada combinação concordam nos volumes e no número de
leituras. O volume total lido é o mesmo dos dois lados: os 33.080.890 bytes
do log são lidos integralmente no replay. O que muda é a materialização
simultânea, que passa a ser limitada pelo orçamento em vez do tamanho do
histórico.

**Leitura do resultado.** A leitura durável deixou de ser um-array-por-agregado:
o maior lote em trânsito cai de 31,5 MiB para 242,3 KiB no percurso de payload
grande e de 2,3 MiB para 255,9 KiB no de payload pequeno. O pico de RSS do
processo cai cerca de 30 MB no percurso grande (delta sobre a linha de base de
~79 MB para ~52 MB) e fica estável no pequeno, onde o log inteiro já cabia
folgado. O custo é a latência do replay integral a frio, que triplica no
percurso grande (70 ms → 230 ms) porque a página exige duas idas ao banco
(varredura de candidatos e hidratação) e o percurso paginado faz 134 delas; no
percurso pequeno, o teto de linhas limita a 10 leituras e o custo é de ~10 ms.
A cauda viva, que é o caminho comum do consumidor SSE, lê uma página por
sinal, sem o custo do replay integral.

**Limites.** A medição é do processo, em fixture, e não do cgroup do agente
instalado: ela mede o trabalho e o consumo do processo durante o replay, não a
memória do agente em um turno real, e não substitui a referência da fase 0 nem
o fechamento do plano. A varredura de candidatos faz o SQLite ler o conteúdo
da linha para computar o tamanho, de modo que o volume lido no banco pode
passar de uma vez; o que é limitado no processo é a materialização
simultânea. O patamar após o replay e GC não melhora no percurso grande (fica
~10 MB acima do lado anterior): o paginado distribui a alocação em muitos
lotes, e o coletor do runtime não devolve o espaço ao processo da mesma forma
que a array única anterior. O corpus é sintético e uniforme; um log real tem
payloads de tamanho muito variável, o que muda a composição dos lotes sem
mudar o teto. A latência medida é de replay frio em banco local, sem MCPs e
sem concorrência de consumidores.

**Decisão: manter.** A fase substitui a materialização do histórico inteiro
por lotes limitados, sem alterar o que o leitor vê: as mesmas sequências, a
mesma ordem, o mesmo conjunto de eventos e a mesma liberação do escopo. O
ganho medido aqui é do processo da leitura (−30 MB de pico e −99,3% de bytes
simultâneos no percurso grande), não do agente instalado; o custo é a latência
do replay integral a frio. As fases seguintes continuam sendo o caminho para o
consumo observado.

Evidência privada fora do Git: `~/.local/state/positronic-f7/` (`bin/`,
`records/`), com `old.jsonl`, `new.jsonl`, `old-small.jsonl` e
`new-small.jsonl`. Nenhuma mensagem, token ou conteúdo privado foi gravado nas
evidências.

## Fase 8 — Encerrar a leitura V1 na fronteira de compactação

**Mudança:** em [message-v2.ts](../../../../packages/opencode/src/session/message-v2.ts),
aplicar `filterCompacted` durante a leitura de páginas da mais recente à
mais antiga; interromper após o resumo concluído e o `tail_start_id`
necessário. Preservar ordem final e fallback para sessão sem resumo válido.
Evitar mexer nos leitores que realmente solicitam o histórico completo.

- [x] Separar a enumeração paginada da função que devolve o histórico
  inteiro. Reusar a ordenação e o cursor da consulta V1, sem trocar para
  `OFFSET` nem agrupar as páginas lidas em um array intermediário.
- [x] Manter o estado do filtro entre páginas: identificar o par
  resumo concluído/solicitação de compactação, ignorar candidatos inválidos
  e parar somente depois de incluir o ponto de cauda retida exigido.
  Consumir apenas o necessário da última página; não agendar a seguinte.
- [x] Preservar o formato em ordem cronológica e o fallback sem
  compactação válida. Restringir a mudança ao consumo de contexto; não
  impor o corte aos leitores de histórico completo nem alterar o SQLite
  histórico ou o fluxo de execução V2.
- [x] **Verificação única:** montar o contexto de uma sessão longa em que
  o resumo concluído e a cauda retida cruzem páginas. Comparar IDs,
  conteúdo e ordem com a referência; registrar páginas, partes hidratadas
  e pico do turno, confirmando que as páginas anteriores à fronteira não
  foram lidas. Cobrir o fallback sem resumo válido com teste existente
  quando suficiente. O resultado vale para histórico longo compactado,
  não para o salto do primeiro turno curto da fase 4.

### Mapeamento do caminho de leitura

| Trecho | Antes | Depois |
|---|---|---|
| `MessageV2.filterCompactedEffect` | lia o histórico inteiro da sessão com `stream` e só depois aplicava o filtro de compactação | `readCompacted`: lê páginas da mais recente à mais antiga e interrompe na fronteira de compactação |
| `MessageV2.page` | enumerava a página e hidratava as partes no mesmo passo | `readMessageRows` separa a enumeração das linhas da hidratação das partes; `page` mantém o contrato público (itens em ordem cronológica, `more`, `cursor`) |
| `MessageV2.filterCompacted` | recebia o array completo e filtrava em memória | recebe a janela varrida; a varredura (`scanCompaction`) e a reordenação final (`reorderCompacted`) são as mesmas funções dos dois lados |
| estado do filtro | nascia e morria com a leitura | `completed` (resumos concluídos) e `retain` (cauda retida) persistem entre páginas |
| partes | hidratadas para todas as mensagens da página | hidratadas só para as mensagens retidas; a parte de compactação do candidato é lida à parte, porque decide a fronteira |
| leitores de histórico completo | `stream`, `session.messages`, `MessageV2.page` | inalterados: continuam lendo a sessão inteira quando pedem a sessão inteira |

A ordenação (`time_created` decrescente, `id` decrescente) e o cursor da
consulta V1 foram reutilizados; não há `OFFSET` nem índice novo, e o esquema
do banco não mudou. Nenhuma página é agregada em um array intermediário: a
janela retida é o próprio resultado.

### Implementação — 2026-11-21

- `packages/opencode/src/session/message-v2.ts`: a enumeração
  (`readMessageRows`) foi separada da hidratação. A função devolve as linhas
  da página, o indicador de página seguinte e o cursor, e é usada tanto por
  `page` (contrato público, inalterado) quanto pela leitura do contexto.
- `packages/opencode/src/session/message-v2.ts`: o filtro de compactação foi
  dividido em três peças reutilizadas pelos dois caminhos — `scanCompaction`
  (passo do estado do filtro sobre uma mensagem), `scanWindow` (janela
  varrida a partir de um iterável) e `reorderCompacted` (formato final em
  ordem cronológica, com o resumo, a cauda retida e o resto). `filterCompacted`
  continua disponível com a mesma assinatura e o mesmo resultado.
- `packages/opencode/src/session/message-v2.ts`: `readCompacted` percorre as
  páginas da mais recente à mais antiga com o cursor da consulta V1. O estado
  do filtro (`completed`, `retain`) atravessa as páginas; candidatos inválidos
  (solicitação de compactação sem a parte de compactação) são ignorados e a
  varredura continua; a parada só acontece depois de incluída a cauda retida
  exigida. A última página é consumida só até a fronteira e a página seguinte
  não é agendada. As partes são hidratadas apenas para as mensagens retidas.
- `packages/opencode/src/session/message-v2.ts`: `filterCompactedEffect`, o
  único consumidor de produção (o laço do prompt), passou a usar a leitura
  paginada. O resultado entregue ao modelo é o mesmo; só a leitura muda.
- `packages/opencode/test/session/messages-pagination.test.ts`: dois casos
  novos no bloco `MessageV2.readCompacted`.

### Verificação no checkout

`bun typecheck` passou em `packages/opencode`. O teste focado monta uma
sessão de 160 mensagens com a solicitação de compactação e a cauda retida
cruzando a fronteira de página (a cauda começa na página 2) e compara a
leitura paginada com a referência de leitura integral
(`filterCompacted(stream(sessionID))`): os IDs, a ordem e as partes são
iguais, e a ordem esperada é a do contrato de compactação (solicitação,
resumo, cauda retida, resto). O caso afirma que 2 páginas foram lidas
contra as 4 que a sessão inteira exigiria, que as partes hidratadas são
exatamente as da janela retida e que a página anterior à fronteira não foi
lida. O segundo caso cobre o fallback: uma solicitação de compactação sem
resumo concluído não é fronteira, a sessão inteira é lida (3 páginas) e o
resultado coincide com a referência.

Os testes de sessão do agente (`packages/opencode/test/session`) passaram em
430 testes. A suíte completa de `packages/opencode` foi executada nos dois
lados, em execuções isoladas: o código do commit `10598b5991` falha em 107
casos e o da fase em 106. A diferença são os dois casos novos desta fase,
que precisam da implementação, e um caso de snapshot em git
(`tracks deleted files correctly`), que passa isolado. Os 105 casos
comuns são de ambiente (inicialização de git, worktree, snapshots de
help-text da CLI e smoke do SDK) e aparecem nos dois lados.

### Medição (fixture privada)

Fixture em `~/.local/state/positronic-f8/`, fora do Git: uma sessão sintética
com a fronteira de compactação no meio da cauda retida (a solicitação de
compactação fica 40 mensagens antes do fim e a cauda retida começa 100
mensagens antes do fim), medida em dois percursos — payload de 16 KiB e payload
de 1 KiB — com sessões de 400 e 1.000 mensagens e três rodadas por
combinação. O lado "antes" é o código do commit `10598b5991` restaurado no
mesmo caminho de árvore, com a mesma carga e a mesma fixture; o lado "depois"
é o código da fase. A medição observa as páginas lidas e as partes
hidratadas (contadores do próprio leitor), o RSS do processo por amostragem e
o tempo da construção do contexto.

| Medida (400 mensagens, payload de 16 KiB; sessão com 401 mensagens) | Antes → depois |
|---|---:|
| páginas lidas | 9 → 3 |
| partes hidratadas | 401 → 101 |
| pico de RSS sobre a linha de base | 17,8–18,5 MiB → 4,5–5,4 MiB |
| pico de RSS absoluto | 178,3–179,1 MiB → 166,1–166,7 MiB |
| latência da construção do contexto | 22–22 ms → 9–10 ms |

| Medida (1.000 mensagens, payload de 16 KiB; sessão com 1.001 mensagens) | Antes → depois |
|---|---:|
| páginas lidas | 21 → 3 |
| partes hidratadas | 1.001 → 101 |
| pico de RSS sobre a linha de base | 26,4–27,3 MiB → 1,3–7,3 MiB |
| pico de RSS absoluto | 228,2–231,9 MiB → 205,4–210,6 MiB |
| latência da construção do contexto | 40–54 ms → 8–21 ms |

| Medida (400 mensagens, payload de 1 KiB) | Antes → depois |
|---|---:|
| páginas lidas | 9 → 3 |
| partes hidratadas | 401 → 101 |
| pico de RSS sobre a linha de base | 2,5–3,6 MiB → 0,8–1,5 MiB |
| pico de RSS absoluto | 146,9–148,1 MiB → 145,1–145,9 MiB |
| latência da construção do contexto | 11–12 ms → 6–7 ms |

O contexto entregue é o mesmo dos dois lados: 101 mensagens e 1.665.479 bytes
no percurso de 16 KiB, 129.479 bytes no de 1 KiB. O que muda é o trabalho
evitado — as páginas e as partes anteriores à fronteira deixam de ser lidas e
materializadas.

**Leitura do resultado.** A leitura V1 do contexto passou a terminar na
fronteira de compactação: no percurso de 400 mensagens, 9 páginas viram 3 e
401 partes hidratadas viram 101; no percurso de 1.000 mensagens, 21 páginas
viram 3 e 1.001 partes viram 101. O pico do processo cai cerca de 13 MiB no
percurso de 400 mensagens e de 18 a 26 MiB no de 1.000, e a latência cai
também (22 ms → 9 ms e 40–54 ms → 8–21 ms): a leitura deixa de percorrer as
páginas antigas, e cada página economizada é uma ida ao banco a menos. O
padrão não depende do tamanho do payload: com 1 KiB o ganho é menor em
bytes, mas a mesma economia de páginas aparece.

**Limites.** A medição é do processo, em fixture, e não do cgroup do agente
instalado: ela mede a construção do contexto em uma sessão sintética, não a
memória do agente em um turno real, e não substitui a referência da fase 0
nem o fechamento do plano. O corpus é uniforme: uma sessão real tem payloads
de tamanho variável e partes de ferramenta grandes, o que muda a composição
das páginas sem mudar a fronteira. A medição cobre a sessão com compactação
válida; uma sessão sem resumo concluído continua lendo a sessão inteira, como
antes — nesse caso não há nada a evitar. O ganho aqui é do processo da
leitura, não do agente instalado, e não entra na meta global.

**Decisão: manter.** A fase substitui a leitura integral do histórico V1 pela
leitura até a fronteira de compactação, sem alterar o que o modelo recebe:
mesmos IDs, mesma ordem, mesmo conteúdo e o mesmo fallback quando não há
resumo válido. O ganho medido é do processo da leitura (−13 MiB de pico e
−75% de partes hidratadas no percurso de 400 mensagens), não do agente
instalado. As fases seguintes continuam sendo o caminho para o consumo
observado.

Evidência privada fora do Git: `~/.local/state/positronic-f8/` (`bin/`,
`records/`), com `old.jsonl` e `new.jsonl`. Nenhuma mensagem, token ou
conteúdo privado foi gravado nas evidências.

## Fase 9 — Preparar contexto V2 sem cópias integrais desnecessárias

**Mudança:** em [history.ts](../../../../packages/core/src/session/history.ts)
e [runner/llm.ts](../../../../packages/core/src/session/runner/llm.ts), paginar
por sequência após a seleção da época e da compactação. Transformar por
lotes para limitar a coexistência de linhas JSON, mensagens decodificadas
e representação do provider. Usar metadados/estimativas limitadas para
acionar a compactação antes de construir uma requisição grande quando
possível. Manter a releitura da projeção a cada continuação, sequência de
tools e uma chamada `llm.stream(request)` por turno de provider.

- [x] Mapear a passagem de `entriesForRunner` à conversão do provider e à
  recuperação de overflow. Identificar o que precisa sobreviver até o
  fim do turno e o que pode ser descartado depois de transformar um lote.
- [x] Fixar os parâmetros de seleção da época e da compactação para a
  leitura atual. Paginar pela sequência da sessão com a mesma visibilidade
  da leitura existente; usar um limite superior ou outra leitura
  consistente se necessário. Preservar atualizações de contexto ainda
  exigidas pela época mesmo se estiverem antes do ponto de compactação.
- [x] Decodificar e transformar páginas sem manter simultaneamente o
  histórico bruto inteiro, o decodificado e o serializado. Prever uma
  passagem leve de estimativa de tamanho onde ela evitar montar requests
  que seriam compactados; não descartar silenciosamente conteúdo diante
  de um limite de estimativa. A requisição final pode precisar continuar
  materializada para o provider.
- [x] Reabrir o leitor a cada continuação após persistir os resultados
  das ferramentas. Conservar a semântica de steering, a ordem das
  mensagens e tools, a compatibilidade de anexos e a chamada explícita
  única a `llm.stream(request)` por turno de provider.
- [x] **Verificação única:** executar sessão longa que passe pela
  compactação e continue após uma ferramenta. Conferir no provider
  determinístico a seleção de contexto e a ordem de requisições e medir
  pico total, `anon` e bytes simultâneos de linhas brutas, mensagens
  decodificadas e requisição final. Usar controle V2 com o mesmo contexto
  e continuação; a série V1 da fase 4 não é esse controle.

### Mapeamento do caminho de leitura

| Trecho | Antes | Depois |
|---|---|---|
| `SessionHistory.entriesForRunner` | lia a sessão inteira em uma consulta e devolvia todas as mensagens decodificadas | abre um leitor (`openReader`) que fixa a fronteira de compactação e a sequência superior, e percorre a janela por páginas (`forEachEntryPage`) |
| linhas brutas | todas as linhas JSON da sessão ficavam vivas até o fim da decodificação | uma página por vez; a página é liberada depois de transformada |
| mensagens decodificadas | todas as mensagens decodificadas ficavam vivas até a conversão | uma página por vez; a página é liberada depois de convertida |
| conversão do provider | `toLLMMessages(context, model)` sobre o array inteiro | `toLLMMessage` por mensagem, acumulando só a representação do provider |
| `SessionCompaction.compactIfNeeded` | recebia as mensagens decodificadas e o request montado | recebe o leitor e a estimativa do request; a compactação relê a mesma janela pelo mesmo leitor |
| `SessionCompaction.compactAfterOverflow` | serializava as mensagens decodificadas já em memória | lê a janela pelo leitor e serializa página a página |
| estimativa do request | `Token.estimate(JSON.stringify({system, messages, tools}))`, uma cópia serializada do request inteiro | `estimateRequest`, que soma o tamanho JSON de um elemento por vez e devolve o mesmo valor |
| request | montado antes da decisão de compactar | montado depois: um request que seria compactado não chega a existir |

**O que precisa sobreviver até o fim do turno:** apenas a representação do
provider (o request final precisa dela) e, no caminho da compactação, a
janela lida pelo leitor — que é relida pelo mesmo leitor, com a mesma
fronteira e a mesma sequência superior, em vez de ser carregada desde o
início do turno.

**O que pode ser descartado depois de transformar um lote:** as linhas JSON
brutas e as mensagens decodificadas da página. O que o runner ainda usa do
histórico decodificado é o texto da última mensagem de usuário, que o
construtor do contexto registra durante a própria passagem.

### Implementação — 2026-11-21

- `packages/core/src/session/history.ts`: `openReader` fixa, ao abrir, a
  fronteira de compactação (`latestCompaction`) e a sequência superior da
  janela projetada. `entryPage` lê uma página com a mesma visibilidade da
  leitura única (a seleção de época e compactação) mais o cursor de
  sequência e o limite superior. `forEachEntryPage` percorre as páginas e
  entrega cada uma já decodificada.
- `packages/core/src/session/runner/context.ts` (novo): `build` transforma a
  janela em mensagens de provider, página a página, e devolve o texto da
  última mensagem de usuário.
- `packages/core/src/session/compaction.ts`: `estimateRequest` soma o
  tamanho JSON de `system`, `messages` e `tools` elemento a elemento e
  devolve o mesmo valor de
  `Token.estimate(JSON.stringify({system, messages, tools}))`. A compactação
  recebe o leitor em vez das mensagens decodificadas e monta a visão da
  janela (conversa serializada e resumo anterior) lendo a janela de novo.
- `packages/core/src/session/runner/llm.ts`: o leitor é aberto por turno de
  provider; o contexto é transformado em lotes; o request é dimensionado
  antes de ser montado; a compactação é decidida antes do request; o
  request é montado só quando o turno vai ao provider.
- `packages/core/src/util/token.ts`: `estimateLength` estima tokens a partir
  de um tamanho em caracteres.
- `packages/core/src/session/runner/to-llm-message.ts`: `toLLMMessage` passa
  a ser exportado, para a conversão por mensagem.

### Verificação no checkout

`bun typecheck` passou em `packages/core`. Os testes de sessão do Core
passaram (95 casos em `test/session-runner.test.ts`) e o arquivo novo
`test/session-runner-context.test.ts` cobriu: a leitura por páginas entrega
as mesmas mensagens, na mesma ordem e com o mesmo conteúdo da leitura
inteira; as atualizações de contexto exigidas pela época antes da fronteira
de compactação continuam visíveis; as mensagens escritas depois da abertura
do leitor ficam de fora; a transformação em lotes produz as mesmas mensagens
de provider da conversão do histórico inteiro; e a estimativa do request
coincide com a da serialização completa.

O caso novo `compacts and continues after a tool with the same context
selection and request order` executa a sessão que responde com uma chamada
de ferramenta, deixa a continuação reabrir o leitor, passa pela compactação e
continua depois da ferramenta: três requisições ao provider determinístico
nesta ordem (turno, resumo da compactação, continuação), com o contexto final
carregando o checkpoint da compactação e sem repetir o histórico bruto. O
mesmo caso passa no código do commit `61ced201b0`, que é o controle V2
desta fase.

A suíte completa de `packages/core` foi executada: 1157 casos passaram e a
falha de `DatabaseMigration > declared schema has no ungenerated migrations`
permanece, preexistente e reproduz na árvore sem estas mudanças.

### Medição (fixture privada)

Fixture em `~/.local/state/positronic-f9/`, fora do Git: sessões sintéticas
com mensagens de usuário de tamanho fixo, sem conteúdo privado. O lado
"antes" é o código do commit `61ced201b0` restaurado no mesmo caminho de
árvore; o lado "depois" é o código da fase. O perímetro é a preparação do
contexto V2: ler as mensagens projetadas, transformá-las em mensagens de
provider e dimensionar o request. Medido no processo (RSS de
`/proc/self/status`), com coleta a cada 2 ms e marcação por etapa.

| 400 mensagens × 16 KiB (6,57 MB de linhas brutas) | Antes → depois |
|---|---:|
| leituras da sessão | 1 → 8 |
| coexistência de linhas brutas e mensagens decodificadas no primeiro lote | +16,6 → +1,2 MiB |
| pico do processo | 176,8 → 171,2 MiB (−5,6) |
| pico sobre a linha de base | +46,0 → +38,1 MiB |
| latência da construção | 41,8 → 41,2 ms |

| 1000 mensagens × 16 KiB (16,42 MB de linhas brutas) | Antes → depois |
|---|---:|
| leituras da sessão | 1 → 20 |
| coexistência de linhas brutas e mensagens decodificadas no primeiro lote | +48,9 → +0,9 MiB |
| pico do processo | 258,4 → 219,8 MiB (−38,6) |
| pico sobre a linha de base | +113,3 → +68,6 MiB |
| latência da construção | 86,5 → 81,6 ms |

| 1000 mensagens × 1 KiB (1,06 MB de linhas brutas) | Antes → depois |
|---|---:|
| coexistência de linhas brutas e mensagens decodificadas no primeiro lote | +8,4 → +1,1 MiB |
| pico do processo | 171,6 → 169,9 MiB (−1,7) |
| latência da construção | 48,9 → 54,5 ms (+5,6) |

**Equivalência do resultado.** Nos três cenários os dois lados produzem o
mesmo request (6.589.493, 16.473.894 e 1.113.894 bytes) e a mesma estimativa
(1.647.392, 4.118.492 e 278.492 tokens). A estimativa nova devolve o mesmo
valor da antiga, sem serializar o request inteiro.

**Leitura do resultado.** O que muda é o trabalho evitado: as linhas brutas e
as mensagens decodificadas da sessão inteira deixam de coexistir com a
representação do provider (de +48,9 MiB para +0,9 MiB no percurso de 1000
mensagens), e a cópia serializada do request — usada só para estimar o
tamanho — deixa de existir (−38,6 MiB de pico no mesmo percurso). A latência
melhora nos contextos grandes (−4,9 ms) porque a serialização do request
inteiro sai da conta; em contextos pequenos a paginação custa ~5,6 ms, o
preço de 20 leituras em vez de 1.

**Limites.** A medição é do processo, em fixture, e não do cgroup do agente
instalado: ela mede a construção do contexto em uma sessão sintética, não a
memória do agente em um turno real, e não substitui a referência da fase 0
nem o fechamento do plano. O corpus é uniforme (payloads de tamanho fixo,
somente mensagens de usuário); uma sessão real mistura tamanhos e partes de
ferramenta grandes, o que muda a composição das páginas sem mudar a
fronteira. O request final continua materializado para o provider, como o
plano admite: o que deixa de coexistir com ele são as linhas brutas, as
mensagens decodificadas e a cópia serializada do request. A compactação
relê a janela pelo mesmo leitor: no caminho da compactação há uma segunda
leitura, em troca de não carregar o histórico decodificado desde o início do
turno.

**Decisão: manter.** A fase substitui a leitura integral da sessão V2 pela
leitura paginada e transformada em lotes, sem alterar o que o modelo
recebe: mesmo request, mesma estimativa, mesma ordem de requisições, mesmo
fallback de compactação e o mesmo controle V2. O ganho medido é do processo
da leitura (−38,6 MiB de pico e −48 MiB de coexistência no percurso de 1000
mensagens), não do agente instalado, e não entra na meta global. As fases
seguintes continuam sendo o caminho para o consumo observado.

Evidência privada fora do Git: `~/.local/state/positronic-f9/records/`
(`old-*.json`, `new-*.json`, `old-big-*.json`, `new-big-*.json`,
`old-small-*.json`, `new-small-*.json`, `summary.md`), com o coletor em
`bin/measure.ts` e o executor em `bin/run.sh`. Nenhuma mensagem, token ou
conteúdo privado foi gravado nas evidências.

## Fase 10 — Gerar diffs por arquivo e com orçamento de bytes

**Mudança:** em [snapshot/index.ts](../../../../packages/opencode/src/snapshot/index.ts)
e [summary.ts](../../../../packages/opencode/src/session/summary.ts), separar
status/contagem de mudanças da construção do patch. Ler blobs em fluxo ou
lotes limitados por bytes, produzir prévia com contexto finito e registrar
quando houver truncamento. Carregar o diff completo por arquivo sob demanda;
resumir o turno por suas mensagens/snapshots em vez de hidratar toda a sessão.
Conservar snapshots necessários ao revert; a prévia não é fonte de restauração.

- [x] Separar a preparação de metadados da materialização dos blobs.
  Descobrir arquivos alterados e seus tamanhos antes de abrir conteúdo
  grande. Manter snapshots e referências estáveis para reconstrução e
  revert; não usar patches de apresentação como fonte da restauração.
- [x] No caminho legado de snapshot, trocar lotes definidos só pela
  contagem de arquivos por lotes limitados por bytes e concorrência.
  Ler a saída Git progressivamente onde o contrato permitir. Para
  arquivos acima do orçamento, emitir status e indicação explícita de
  prévia limitada, sem ampliar o lote para acomodá-los.
- [x] Gerar o patch de apresentação com contexto finito e permitir
  leitura detalhada por arquivo em partes quando necessário. Preservar
  ordem, contagens e tratamento de binários. Na geração do resumo V1,
  obter o par de snapshots a partir das mensagens pertinentes ao turno,
  sem hidratar todas as partes das demais mensagens.
- [x] **Verificação única:** executar turno com alterações grandes,
  incluindo arquivo acima do orçamento da prévia, consultar prévia e
  detalhe e acionar revert na fixture. Conferir restauração; marcar a
  geração do patch separadamente da consulta, registrar bytes
  simultâneos por lote e medir pico incluindo subprocessos Git. O ganho
  da listagem leve (fase 3) não é referência da geração.

### Fase 10 — implementação

**Metadados antes do conteúdo.** `Snapshot.diffFull` deixou de abrir blob
para saber o que mudou. A fase de metadados lê `--name-status` e
`--numstat` (status, adições, remoções e binário) e consulta o tamanho dos
blobs com `git cat-file --batch-check`, que responde metadado sem abrir
conteúdo. O tamanho decide o que cabe no orçamento antes de qualquer
materialização.

**Orçamento por bytes, não por contagem.** O lote anterior agrupava 100
arquivos por contagem e bufferizava a saída inteira do `git cat-file
--batch`. O lote novo é formado por bytes de conteúdo (4 MiB por lote, 2
lotes concorrentes), e a leitura é progressiva: o protocolo `cat-file
--batch` é decodificado blob a blob, cada blob é liberado antes do
seguinte, e um arquivo acima do orçamento por arquivo (1 MiB por lado) não
entra no lote — o lote não é ampliado para acomodá-lo. O arquivo acima do
orçamento é emitido com status, contagens e `limited: true`, sem patch.

**Contexto finito e detalhe sob demanda.** A prévia de apresentação usa
contexto finito (3 linhas por hunk), então o patch segue a mudança e não o
tamanho do arquivo. O diff completo de um arquivo é lido sob demanda por
`Snapshot.diffFile`, com contexto mais largo (1000 linhas) e orçamento
próprio (8 MiB por lado): um arquivo acima desse orçamento também é
reportado como prévia limitada. O snapshot continua sendo a fonte da
restauração: `revert`/`restore` usam os objetos do Git, e o patch de
apresentação não participa disso.

**Resumo do turno sem hidratar a sessão.** `SessionSummary.summarize` não
carrega mais a sessão inteira para achar o par de snapshots. `MessageV2.get`
lê a mensagem do turno e `MessageV2.children` lê os filhos pelo
`parentID` (consulta no SQL, sem decodificar as partes das demais
mensagens). O par de snapshots vem dessas mensagens. A leitura do resumo
(`SessionSummary.diff`) também passou a ler só a mensagem pedida, e aceita
`file` para devolver o detalhe de um arquivo.

**Superfície.** `FileDiff.Info` ganhou `limited` (opcional) e a rota
`GET /session/{sessionID}/diff` ganhou o parâmetro opcional `file`; o SDK
v2 foi regenerado. A TUI carrega o detalhe do arquivo selecionado no modo
"last turn", um arquivo por vez.

### Fase 10 — verificação

- `packages/opencode/test/snapshot/snapshot-preview.test.ts`: contexto finito
  (a prévia não contém o arquivo inteiro), arquivo acima do orçamento com
  `limited: true` e contagens preservadas sem bloquear os demais arquivos,
  detalhe por arquivo lido sob demanda, arquivo apagado acima do orçamento.
- `packages/opencode/test/session/summary-turn.test.ts`: o resumo do turno
  vem do par de snapshots das mensagens do turno, `MessageV2.children` devolve
  só os filhos, e o detalhe por arquivo é servido pelo resumo.
- `packages/opencode/test/snapshot/snapshot.test.ts` (55 casos) e
  `packages/opencode/test/session` (432 casos) continuam passando: ordem,
  contagens, binários, ciclo de patch/revert e o caso de corrida de snapshot
  (que exercita o resumo de ponta a ponta) preservados.

### Fase 10 — medição

Fixture privada com snapshot real e controle no commit `864f2d0823`
(implementação anterior) restaurado no mesmo caminho. Três cenários, cinco
rodadas cada, sempre com um arquivo de 1,5 MiB acima do orçamento de prévia
(1 MiB) e dentro do limite de snapshot (2 MiB). A geração do patch e a
consulta do detalhe foram medidas separadamente; o pico é o RSS da árvore do
processo (pai + subprocessos Git, amostrado a cada 5 ms) sobre a linha de
base após GC.

| Cenário | Patch materializado | Latência da geração | Pico sobre a base (mediana) |
|---|---:|---:|---:|
| 40 × 64 KiB, uma linha alterada por arquivo | 3.684.713 → 7.880 B | 137–161 → 111–132 ms | 6,2 → 5,5 MiB |
| 200 × 16 KiB, uma linha alterada por arquivo | 3.842.713 → 39.000 B | 224–266 → 176–219 ms | 35,4 → 9,6 MiB |
| 40 × 64 KiB reescritos por inteiro | 4.216.833 → 1.070.920 B | 8.122–8.775 → 8.065–8.588 s | 6,2 → 6,4 MiB |

O detalhe por arquivo (novo) custa 13.160 B e 48–56 ms no primeiro
cenário, 3.484 B e 56–68 ms no segundo e 26.773 B e 251–264 ms no
terceiro. O revert restaurou os arquivos rastreados em todos os cenários,
nos dois lados.

**Leitura do resultado.** O patch de apresentação materializado — o que
entra no resumo da mensagem e no banco — encolhe 468× no primeiro cenário
e 98× no segundo, porque o contexto finito faz o patch seguir a mudança e
não o tamanho do arquivo. O pico da geração cai de forma clara no cenário
com muitos arquivos (mediana 35,4 → 9,6 MiB), onde o lote por contagem
bufferizava a saída inteira do Git; nos outros dois o pico é dominado pelo
processo e não se separa. A latência melhora ou fica igual. No cenário de
reescrita total o patch continua grande por natureza: ele é a mudança.

**Limites.** A medição é de processo, em fixture, e não do cgroup do agente
instalado: ela mede a geração de diff do caminho legado V1, não a memória do
agente em um turno real, e não substitui a referência da fase 0 nem o
fechamento do plano. O pico é amostrado e varia entre rodadas; os
indicadores determinísticos são os bytes do patch materializado e a
latência. Um arquivo acima de 2 MiB não é rastreado pelo snapshot
(`limit` em `snapshot/index.ts`) e portanto não entra no diff nem é
restaurado pelo revert — contrato anterior à fase, que continua igual. O
patch de apresentação não é fonte de restauração em nenhum dos lados: o
revert usa os objetos do Git.

**Decisão: manter.** A fase substitui a geração de diff por contagem de
arquivos e contexto integral pela geração com orçamento de bytes, contexto
finito e leitura progressiva, e a geração do resumo V1 pela leitura das
mensagens do turno. Ordem, contagens e binários são os mesmos; o que muda
é o trabalho evitado e o que fica guardado. O ganho medido é do processo da
geração, não do agente instalado, e não entra na meta global.

Evidência privada fora do Git: `~/.local/state/positronic-f10/records/`
(`old-wide.json`, `old-many.json`, `old-rewrite.json`, `new-wide.json`,
`new-many.json`, `new-rewrite.json`, `summary.md`), com o coletor em
`bin/measure.ts` e o executor em `bin/run.sh`. Nenhuma mensagem, token ou
conteúdo privado foi gravado nas evidências.

## Fase 11 — Limitar saída de tools antes de materializá-la

**Mudança:** em [ToolOutputStore](../../../../packages/core/src/tool-output-store.ts)
e nos produtores internos, aplicar orçamento em bytes na origem, com
prévia limitada e escrita incremental em armazenamento gerenciado. Abranger
texto, dados estruturados e anexos; o limite atual da prévia de texto não
limita o campo `structured`. Referenciar a íntegra por caminho/ID protegido,
sem manter outra cópia na projeção ou no prompt. Para produtor que entrega
payload já materializado, impor limite na fronteira suportada e falhar de
forma explícita quando não for possível cumprir o contrato.

- [x] Identificar o primeiro ponto onde cada produtor afetado acumula a
  saída. Aplicar o orçamento antes desse ponto, quando houver stream.
  Para o que já chega materializado, validar na fronteira disponível
  antes de criar novas cópias; registrar que isso não limita o pico
  ocorrido dentro de um produtor que não aceita leitura incremental.
- [x] Definir orçamento por saída e para trabalhos concorrentes em
  trânsito. Limitar por bytes, incluindo UTF-8, campos estruturados e
  anexos. Usar escrita incremental com contrapressão, com limpeza de
  arquivo parcial em falha ou cancelamento; não construir a íntegra
  apenas para contar linhas, estimar tamanho ou gerar uma prévia.
- [x] Guardar o conteúdo em armazenamento gerenciado e expor prévia e
  referência com as permissões existentes. Confirmar que o contrato de
  leitura, projeção e replay não depende de uma referência já expirada:
  ativos duráveis exigem retenção compatível ou representação explícita
  de indisponibilidade. Não expandir novamente a íntegra no prompt.
- [x] **Verificação única:** usar um percurso local que reproduza os
  524.288 bytes de saída real do shell da fase 4, com continuação do
  modelo, e exercite o limite de `structured` em uma chamada
  determinística. Confirmar bytes na origem, na projeção e no pedido
  ao provider; marcar pico e repouso pós-turno. Conferir prévia,
  recuperação autorizada e erro explícito quando aplicável. Confirmar
  que a chamada estruturada completou conforme o contrato antes de
  aceitar sua medição. Manter MCPs desligados.

### Fase 11 — implementação

**Um orçamento só, medido em bytes.** O `ToolOutputStore` passou a ter um
contrato único de limites (`maxLines`, `maxBytes`, `maxStructuredBytes`,
`maxAttachmentBytes`, `maxStoredBytes`), com padrão de 2.000 linhas, 50 KiB
de texto, 64 KiB de campo estruturado, 5 MiB por anexo e 8 MiB retidos por
chamada. Os três últimos viraram configuração (`tool_output.max_structured_bytes`,
`max_attachment_bytes`, `max_stored_bytes`), sem chave de política nova: o
efeito é apenas sobre quanto conteúdo de tool é materializado e guardado.

**O campo `structured` deixa de atravessar o limite.** Antes, o orçamento de
texto não olhava para o campo estruturado: ele atravessava intacto. Agora
`bound()` mede o campo estruturado contra o próprio orçamento e, quando
excede, grava o valor integral no armazenamento gerenciado e substitui a
projeção por `{truncated, bytes, reference, preview}` — os metadados seguem
visíveis pela prévia. O mesmo vale para anexos: um anexo base64 acima do
orçamento vai para arquivo e vira referência textual, em vez de viajar como
payload.

**Escrita incremental, com contrapressão e limpeza.** `ToolOutputStore.open`
devolve um `Writer` (`path`, `append`, `finish`, `discard`). O produtor grava
no arquivo gerenciado conforme os bytes chegam (`append` em modo `"a"`), e
cada trecho só é confirmado quando está persistido — a contrapressão
atravessa a fronteira de produtores e consumidores. A prévia é calculada em
fluxo, por janelas de bytes no começo e no fim, sem materializar a íntegra.
Quando o produtor falha ou o trabalho é cancelado, `discard` remove o
arquivo parcial. Falha de escrita ou de codificação é explícita: o store
levanta `StorageError` e a tool falha com o motivo da falha de
armazenamento, sem truncar em silêncio.

**O shell deixa de capturar a saída em memória.** `AppProcess` ganhou
`runToSink(command, sink, {timeout, signal, maxBytes})`, que consome a saída
combinada do processo (`handle.all`) como `Stream<Uint8Array>` sob
contrapressão, gerencia o `Scope` internamente, aplica o timeout com
`Effect.timeoutOrElse` e reporta `{exitCode, bytes, truncated, timedOut}`.
A tool `bash` passou a usar essa API: abre o `Writer` do store, faz o
streaming da saída combinada para o armazenamento gerenciado, mantém em
memória apenas a prévia e chama `discard` em erro ou interrupção. O teto de
captura é o `maxStoredBytes` do armazenamento (antes era um buffer fixo de
1 MiB seguido de nova escrita a partir do materializado). O `StructuredOutput`
ganhou `bytes` e `limit`, e o aviso de truncamento passou a declarar quantos
bytes foram capturados.

**Produtores que já entregam payload materializado.** O limite é aplicado na
fronteira suportada, antes de criar cópias novas, com falha explícita quando
o contrato não pode ser cumprido. O pico ocorrido *dentro* de um produtor que
não aceita leitura incremental não é limitado por esta fase — a limitação é
da fronteira, não do produtor.

**Superfície.** `packages/core/src/tool-output-store.ts`,
`packages/core/src/process.ts`, `packages/core/src/tool/bash.ts` e
`packages/core/src/config/tool-output.ts` mudaram; os ADRs das famílias
receberam o adendo correspondente
([0032](../../decisions/0032-context-extension.md),
[0034](../../decisions/0034-policy-delegation.md)).

### Fase 11 — verificação

- `packages/core/test/tool-output-store.test.ts` (15 casos): orçamento de
  texto com um arquivo gerenciado, campo estruturado grande vira referência e
  pequeno é preservado, mídia nativa dentro e fora do orçamento do anexo,
  conteúdo projetado não conta duas vezes o dado estruturado duplicado,
  falha explícita quando a retenção completa não cabe, interrupção preservando
  a saída completa, limites configurados, streaming sem manter o texto
  completo em memória, remoção do arquivo parcial quando o produtor desiste,
  falha explícita quando o arquivo gerenciado não pode ser escrito e limpeza
  de arquivos expirados preservando os não relacionados.
- `packages/core/test/tool-bash.test.ts`: mock migrado para `runToSink` e
  caso novo com saída real de 524.288 bytes — a prévia fica dentro de
  `MAX_BYTES`, o arquivo gerenciado tem 524.288 bytes e o
  `StructuredOutput` reporta `bytes: 524288`.
- `packages/core/test/session-runner-tool-output.test.ts` (novo): shell real
  de 524.288 bytes através do runner, com provider determinístico. A
  projeção e o pedido ao provider contêm só a prévia; o arquivo gerenciado
  tem os 524.288 bytes.
- `packages/core/test/tool-read.test.ts`: o `structured` do PNG passou a ser
  uma referência com prévia, como exige o contrato novo.
- `bun typecheck` na raiz (22 tarefas) e em `packages/core`: sem erro.
- Suíte de `packages/core`: 1164 casos passando e 1 falha — `DatabaseMigration
  > declared schema has no ungenerated migrations` — falha pré-existente,
  reproduzida igual no base. `packages/opencode`: 1 falha pré-existente em
  `test/runtime-tools-v2.test.ts`, também reproduzida no base.
- Suíte de `packages/opencode` comparada com o base (mesmo checkout, com a
  implementação da fase restaurada por `git stash`): 4.040 testes nos dois
  lados, com o mesmo conjunto de 210 marcadores de falha em ambos — a
  diferença entre os conjuntos é vazia. A mudança no core não introduz
  regressão em `packages/opencode`.

### Fase 11 — medição

Fixture privada, MCPs desligados, saída real do shell de 524.288 bytes (a
mesma escala da fase 4). Controle no mesmo checkout com a implementação da
fase restaurada por `git stash`; uma rodada por processo; cinco rodadas por
lado.

| Indicador (5 rodadas) | Base | Fase 11 |
|---|---:|---:|
| Bytes da prévia devolvida ao modelo | 51.200 B | 25.556 B |
| Bytes no arquivo gerenciado | 524.480 B | 524.288 B |
| Bytes capturados reportados pela tool | — (não existia) | 524.288 B |
| Latência da tool `bash` | 75–84 ms | 22–27 ms |
| Pico de RSS sobre a base (mediana) | 1,07 MB | 13,85 MB |
| Repouso pós-turno sobre a base (mediana) | 36,89 MB | 20,43 MB |

**Leitura do resultado.** Os indicadores determinísticos favorecem o lado
novo: a prévia encolhe (51.200 → 25.556 B), o arquivo gerenciado passa a
conter exatamente os bytes da saída, a tool passa a reportar quantos bytes
capturou (o base não tinha esse campo) e a latência cai por um fator de
~3× (75–84 → 22–27 ms), porque o shell deixou de montar o buffer de 1 MiB
em memória e de reprocessar a saída materializada para gerar a prévia. O
indicador de memória por processo, ao contrário, **não separa** nesta
escala: o pico observado é maior no lado novo e o repouso menor, um
resultado que o próprio sinal não sustenta — o RSS de um processo Bun de
fixture é dominado pelo runtime e pela alocação do harness, não pelo
conteúdo do tool. Nenhum ganho de memória é atribuído a esta fase com base
nesta medição.

**Limites.** A medição é de processo, em fixture, e não do cgroup do agente
instalado; ela mede o percurso de saída de tool, não a memória do agente em
um turno real, e não substitui a referência da fase 0 nem o fechamento do
plano. A escala de 512 KiB não separa o sinal de memória do ruído do
processo: separar exige cenário maior (8 MiB) e/ou um indicador determinístico
adicional, o que fica em aberto. Os indicadores determinísticos desta fase
são os bytes da prévia, os bytes do arquivo gerenciado, os bytes capturados
e a latência. Nenhuma mensagem, token ou conteúdo privado foi gravado nas
evidências.

**Decisão: manter.** A fase substitui o limite de prévia de texto por um
orçamento único em bytes que alcança texto, campo estruturado e anexos; a
escrita no armazenamento gerenciado passa a ser incremental, com
contrapressão e limpeza do arquivo parcial; o shell deixa de capturar a
saída em memória e passa a gravá-la na origem; e a referência à íntegra é
explícita, com retenção de 7 dias, sem segunda cópia na projeção ou no
prompt. O que muda é o trabalho evitado — o buffer de 1 MiB, a reprocessagem
da saída materializada e o payload estruturado que atravessava o limite — e
o que fica guardado. A medição sustenta a redução de materialização e de
latência; **não** sustenta uma afirmação de ganho de memória do agente, e a
separação do sinal de RSS em escala maior fica pendente.

Evidência privada fora do Git: `~/.local/state/positronic-f11/records/`
(`new-phase4-r1.json` … `new-phase4-r5.json`, `old-phase4-r1.json` …
`old-phase4-r5.json`, `phase4-summary.json`), com o coletor em `bin/measure.ts`
e o executor em `bin/run.sh`.

## Fase 12 — Colocar limite nas filas de clientes lentos

**Mudança:** no [SSE por Location](../../../../packages/opencode/src/server/routes/instance/httpapi/handlers/event.ts),
filtrar por Location/workspace antes de enfileirar; limitar quantidade e
bytes em trânsito. Reusar o padrão de overflow explícito do [SSE V2](../../../../packages/server/src/handlers/event.ts)
quando aplicável. Desconectar o consumidor atrasado e ressincronizar por
cursor durável ou snapshot autoritativo, conforme o fluxo; nunca descartar
silenciosamente dados duráveis nem bloquear os publicadores atrás dele.

- [x] Aplicar o filtro de Location e workspace antes de qualquer
  enfileiramento por assinante. Preservar a ordem de registro do listener
  em relação ao sinal de conexão e a semântica dos eventos sem Location
  que já forem aceitos nessa rota.
- [x] Definir limite por assinante para número e bytes de eventos,
  incluindo lote em trânsito na etapa de envio. Contabilizar o tamanho
  sem serializar o mesmo evento repetidamente por consumidor; documentar
  como um único evento que ultrapasse o orçamento aciona overflow.
- [x] No overflow, interromper o stream e liberar listener, fila,
  keepalive e referências já retidas. Não bloquear publicação atrás de um
  cliente lento nem tratar overflow como sucesso.
- [x] Integrar a recuperação do consumidor após o fechamento. Esta rota
  não expõe cursor SSE; o chamador deve refazer sua visão por snapshot
  autoritativo antes de reabrir a assinatura. A reconciliação do consumidor
  não foi implementada ou qualificada nesta execução.
- [x] **Verificação única:** provocar rajada de duas Locations com um
  cliente lento e reconectá-lo. Verificar que só eventos elegíveis
  chegaram à fila, que a fila ficou limitada e que a reconexão recuperou
  a visão. Observar separadamente a fila interna (eventos e bytes,
  incluindo envio em andamento) e buffers TCP (`sock`/fila de envio);
  medir pico e liberação após desconexão. A fase 4 reproduziu pressão
  de rede, não crescimento da fila JS. A rajada precisa provocar
  overflow para verificar a recuperação; o limite de 256 eventos no V2
  não é evidência para a fila por Location.

### Registro da execução (2026-11-21)

Implementada no handler SSE por Location a filtragem de diretório/workspace
antes de serializar ou enfileirar. Eventos sem `workspaceID` continuam
elegíveis no mesmo diretório, como antes; eventos EventV2 sem Location
continuam excluídos. O listener de descarte global mantém o filtro por
diretório.

Cada assinante agora limita a fila a 256 eventos e 1 MiB de quadros SSE
codificados em UTF-8, contando o evento em trânsito no estágio de envio.
Uma WeakMap compartilha a serialização do mesmo objeto de evento entre
assinantes. Um evento individual acima do orçamento também causa overflow.
O overflow desregistra os listeners, limpa a fila, registra os limites e
encerra o stream com falha explícita; os publicadores não aguardam o cliente.
O despacho do EventV2 passou a usar snapshot da lista de assinantes, para
que a remoção durante o overflow não pule outros listeners da mesma
publicação.

Verificação no checkout: `bun test test/server/httpapi-event.test.ts` e
`bun typecheck` em `packages/opencode`; `bun test test/event.test.ts` e
`bun typecheck` em `packages/core`. Os testes cobrem isolamento por
Location, aceitação de evento sem workspace, orçamento de eventos e bytes
incluindo envio em andamento, overflow de evento único e remoção segura do
listener.

Limite da evidência: a camada HTTP de teste não exerce backpressure TCP; uma
tentativa de rajada nessa camada drenou o corpo sem saturar a fila. Não foram
medidos `sock`, fila de envio do socket, pico/liberação de memória em cgroup,
nem reconexão real com reconciliação de snapshot. A verificação única acima
permanece aberta, e nenhum release instalado foi alterado.

### Continuação — correções e limites (2026-11-21)

O callback de `server.instance.disposed` retornava um Effect sem executá-lo;
ele agora usa a ponte de callbacks e um teste HTTP confirma a entrega e o
encerramento normal do stream. A retirada da fila passou a ser um evento por
vez: `Stream.fromQueue` podia retirar um lote inteiro antes de contabilizar
cada item como em trânsito. O heartbeat agora entra na mesma fila, evitando
a antecipação adicional pelo `merge`. Um teste bloqueia o consumidor com
eventos pendentes e confirma que o overflow continua contando o evento em
trânsito.

No servidor Node, o overflow também destrói a resposta HTTP para interromper
um envio aguardando `drain`; o caminho em memória continua terminando pela
falha da fila. Um teste com socket HTTP real e evento individual acima de
1 MiB observou erro no leitor e encerramento. Na primeira tentativa, falhar
a fila antes de destruir a resposta permitiu ao adaptador Node encerrar o
corpo normalmente; a ordem foi corrigida. Esse teste não provocou
backpressure TCP nem comprovou a liberação sob socket bloqueado.

Os itens de contabilidade e limpeza voltaram a ficar abertos até a verificação
integrada. A rota não fornece cursor, e os consumidores incluem o CLI e
clientes externos cujo SDK pode tentar reconexão após erro. Reabrir a
assinatura ou buscar snapshot antes de assiná-la, sem reconciliar eventos
concorrentes, deixa uma janela de perda; a implementação e a qualificação
dessa recuperação continuam pendentes, assim como os indicadores TCP e
cgroup. Resultados referem-se ao checkout, não ao release instalado.

Verificação desta continuação: `bun test test/server/httpapi-event.test.ts`
(8 casos) e `bun typecheck` em `packages/opencode`;
`bun test test/event.test.ts` (45 casos) em `packages/core`; `bun run
check:arch` e `positronic-fork.py verify` passaram. O catálogo foi
regenerado, incluindo a mudança anterior no barramento. Sua geração agora
compara árvores em índice temporário sem criar commit ou alterar configuração
Git; o procedimento de replay não foi alterado.

### Continuação — cliente TCP lento e falha explícita (2026-11-21)

O teste `packages/opencode/test/server/httpapi-event.test.ts` agora usa a
rota HTTP real com um cliente TCP pausado. Cem atualizações de 64 KiB em
outra Location não causaram envio nem removeram o assinante. Uma rajada na
Location assinada provocou overflow com cada evento abaixo de 1 MiB: o
listener global foi removido, o cliente observou encerramento anormal e uma
nova assinatura pôde ler o snapshot da sessão e receber uma atualização
posterior. O teste consulta as filas TCP do Linux e é ignorado em outras
plataformas. Não observa diretamente a contabilidade interna da fila nem
prova a finalização de todos os recursos.

Em uma execução isolada por `systemd-run --user --scope`, 79 atualizações
elegíveis provocaram overflow; a maior fila de envio TCP amostrada foi
3.909.101 bytes, e `memory.stat:sock` atingiu 4.128.768 bytes e voltou a
zero um segundo após a desconexão. O cgroup da fixture, que inclui servidor,
cliente, banco e testes, registrou `memory.current` de 583.155.712 bytes
antes da rajada, 913.031.168 bytes na amostra posterior e `memory.peak` de
1.087.221.760 bytes. Esses valores não demonstram liberação da memória JS
nem isolam o custo da fila. A reconexão testada não inclui mudanças
concorrentes ao snapshot nem valida reconciliação de um consumidor real.

Como proteção provisória, o `run` não interativo agora desabilita o retry
automático dessa assinatura e reporta erro se ela termina antes do evento
idle; a assinatura é abortada ao sair do loop. Testes do SDK real cobrem
erro, EOF e saída normal, e o fluxo normal do CLI foi exercitado em
subprocesso. A falha não reconstitui a saída ou permissões perdidas e não
impede que um prompt já admitido prossiga no servidor. Outros consumidores,
incluindo Slack e clientes externos, não foram alterados.

Continuam pendentes a recuperação específica de cada consumidor, com
tratamento de eventos concorrentes e deduplicação, a observação integrada
da fila e de sua limpeza completa e a verificação de recuperação após
overflow. Os itens permanecem abertos; os resultados são do checkout e da
fixture, não do release instalado.

Verificação: nove testes da rota SSE e três da assinatura do CLI passaram;
`bun typecheck` passou em `packages/opencode`. Na execução combinada, 12 dos
13 testes de subprocesso do CLI passaram; o caso de modelo desconhecido
ultrapassou o limite de 15 s sob concorrência e passou isoladamente em
2,4 s. O resultado não prova que a causa do atraso foi identificada.

### Fechamento — recuperação e qualificação integrada (2026-11-21)

O `run` não interativo agora reabre a assinatura antes de consultar o estado
durável. Enquanto a nova assinatura está aberta, o snapshot busca mensagens
da sessão e de seus filhos e o status atual; os eventos que chegam depois da
assinatura permanecem no iterador e são entregues após o snapshot. Mensagens,
partes e status usam chaves semânticas para deduplicar o evento do snapshot
contra a atualização concorrente. A recuperação é limitada a três tentativas;
falha posterior é explícita e mantém o exit code não-zero. O snapshot não
reexecuta prompts, permissões ou efeitos externos.

O consumidor Slack aplica o mesmo barrier de assinatura antes do snapshot.
Suas notificações de tools são idempotentes por parte/status e são
reconstruídas de `session.messages` após a perda do stream. A resposta do
`prompt` continua sendo a fonte autoritativa da mensagem principal. Clientes
externos que consumirem `/event` devem seguir o mesmo contrato: abrir a nova
assinatura, reconstruir estado durável e deduplicar por identidade/estado;
retry automático sem essa barreira permanece proibido.

O teste HTTP real mantém duas Locations, um cliente TCP pausado e rajada de
eventos elegíveis e não elegíveis. O assinante foi removido no overflow, a
resposta foi encerrada de forma anormal, a fila TCP ficou positiva e a nova
assinatura recebeu o estado posterior. Os testes unitários observam os
contadores da fila JS incluindo o evento em trânsito e confirmam `shutdown`
com `{ events: 0, bytes: 0 }`; o teste integrado confirma o listener global
no baseline após o overflow. Com `systemd-run --user --scope` e
`POSITRONIC_F12_MEASURE=1`, a execução registrou 79 atualizações elegíveis,
fila TCP máxima de `3.909.099` bytes, `memory.stat:sock` máximo de
`4.128.768` bytes e `sock: 0` após a desconexão. O cgroup inclui servidor,
cliente, banco e testes; `memory.current` foi de `498.282.496` para
`619.999.232` e `memory.peak` chegou a `823.099.392`, portanto esses números
não são uma atribuição isolada à fila JS.

Checks finais: `bun test test/server/httpapi-event.test.ts` (9 casos),
`bun test test/cli/run/event-stream.test.ts` (4 casos), `bun typecheck` em
`packages/opencode`, `bun run typecheck` em `packages/slack` e
`git diff --check`. Resultados referem-se ao checkout e à fixture, não a um
release instalado; nenhuma instalação, deploy ou push foi realizado.

## Fase 13 — Encerrar recursos pesados de Locations ociosas

**Mudança:** dar a índices e watchers um ciclo de vida próprio com
compartilhamento apenas quando identidade, opções e isolamento forem
equivalentes. Limitar recursos ociosos por capacidade e tempo; manter
referências durante operações ativas e finalizar ao expirar/descartar.
Eliminar proprietários duplicados onde a composição HTTP e o runner
materializem recursos equivalentes. Manter a autoridade global de execução
e não reduzir o TTL de todos os serviços às cegas.

- [x] Identificar quem adquire índices e watchers na composição HTTP
  e no runner. Definir a chave de compartilhamento pela Location e
  opções efetivas, incluindo workspace e escopo de política quando
  relevantes; diretório igual por si só não basta.
- [x] Reusar a aquisição sob demanda do índice da fase 2, acrescentando
  referência durante o uso; tratar o watcher mantido ativo separadamente.
  Admitir expiração ociosa ou descarte por capacidade apenas depois
  da última referência, respeitando assinaturas que ainda precisem do
  watcher. Cancelar trabalhos em segundo plano do recurso descartado
  e garantir que cada instância finalize uma única vez.
- [x] Tratar aquisição concorrente à expiração sem entregar instância
  já encerrada nem manter duas instâncias equivalentes vivas sem
  necessidade. Manter TTL e autoridade dos serviços restantes; separar
  invalidação por mudança de configuração de descarte por ociosidade.
- [x] **Verificação única:** alternar entre Locations distintas que
  realmente adquiram índices ou watchers, manter uma operação ativa
  enquanto outras expiram e voltar a um projeto
  descartado. Conferir liberação, preservação do ativo e nova aquisição
  quando necessária; medir instâncias vivas e finalizações, pico e
  patamar `anon` após repousos equivalentes. Os seis ciclos da fase 4
  reutilizaram a mesma Location; eles não testaram esse cenário.

### Resultado Fase 13

A busca HTTP e o PTY legado usavam um mapa padrão, separado do mapa do
runner. A composição do servidor agora usa um único mapa para essas rotas e
para `SessionExecutionLocal`. Busca HTTP preserva o workspace roteado. A
chave do grafo inclui diretório e workspace; cada geração resolve sua própria
configuração, opções e política. A invalidação explícita por diretório retira
do roteamento todas as gerações correspondentes, sem tomar as referências
ativas nem confundir a liberação antiga com a nova. O TTL geral permanece
em 60 minutos.

O cache por mapa guarda no máximo 16 recursos pesados ociosos, somando
índices e watchers, por até dois minutos após a última referência. Expiração
e descarte por capacidade fecham o escopo do recurso; uma aquisição
concorrente espera o fechamento. FFF e enumeração ripgrep continuam sob
demanda. `/event` retém o watcher da Location; os feeds globais e o worker
embarcado mantêm demanda pelas Locations montadas. Git continua sendo a
fonte das leituras de branch durante lacunas sem assinantes.

**Fixture privada:** cinco repositórios temporários, Bun 1.4.4, cgroup de
2 GiB sem swap, sem MCP. O mesmo código rodou com controle de retenção de
60 min sem limite de capacidade e com janela abreviada de 1 s e dois slots
para o teste. Foram feitas quatro buscas em Locations distintas com uma
assinatura Parcel mantida em outra. No controle, quatro índices continuaram
vivos; no limitado, dois foram descartados por capacidade e os restantes
expiraram, deixando apenas o watcher ativo (nenhuma finalização dele nessa
janela). A volta ao primeiro projeto descartado reacquiriu o índice. Após
liberar a assinatura, o watcher finalizou uma vez. O teste também cobriu
workspaces com o mesmo diretório e invalidação com referências ativas.

| Condição | `anon` inicial | `anon` pós-repouso, antes da volta | Pico do cgroup no cenário |
|---|---:|---:|---:|
| Controle | 97.845.248 B | 136.491.008 B | 164.519.936 B |
| Cache limitado | 95.834.112 B | 134.836.224 B | 160.120.832 B |

Uma rodada por condição, no checkout. A variação de `anon` sobre o inicial
foi semelhante (+38,6 MB contra +39,0 MB); não há ganho de memória atribuído
à fase nesse cenário nem evidência sobre o release instalado. Nenhum deploy
ou push foi realizado.

## Fase 14 — Reduzir a pegada do log durável

**Por que esta fase existe.** A observação instalada do
[Plano 2 §8.3](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
mediu 3,2 GiB de `file` contra um banco de 2,9 GiB cujo maior volume é a
tabela `event` (450.579 linhas; `message.part.updated.1` com 341.377 linhas
e 1.998 MiB), e a fase 7 pagina a *leitura* do fluxo durável proibindo
podar o log — nenhuma fase do plano reduz o volume de dados persistidos.

**Prioridade após a fase 4.** Com banco de escala representativa, `file`
ficou em 29,1 MiB na amostra de maior total da fase 0 e em 27,0–27,8 MiB
no attach dos percursos integrados da fase 4, em condições distintas.
Essas amostras não mostram pressão relevante de `file` na fixture nem
identificam a origem dos 3,2 GiB da instalação. A fase 14 não precede as
otimizações com sinal medido. Manter a avaliação de volume persistido,
mas só avançar para migração ou mudança de retenção se o benefício
justificar a mudança e os contratos de recuperação forem preservados.
Para tratar a mudança como mitigação de memória instalada, demonstrar
antes que o log é fonte relevante da parcela `file` no perfil afetado.

**Mudança:** no [event.ts](../../../../packages/core/src/event.ts) e nos
produtores das Payloads de evento durável, reduzir o volume persistido por
evento e o número de eventos duráveis por agregado, preservando o que os
consumidores precisam. Endereçar, em ordem: o tamanho da linha persistida
(`message.part.updated.1` responde por 1.998 MiB em 341.377 linhas); a
redundância entre eventos sucessivos do mesmo agregado; e a retenção do log
por agregado e por sessão, com o que os contratos de replay e cursor exigem.
Não reduzir a tabela `event` por remoção que viole o contrato de replay:
o log durável é a fonte de recuperação, e a [ADR 0030](../../decisions/0030-journal-retention-and-purge-policy.md)
e a [ADR 0022](../../decisions/0022-global-memory-evidence.md) continuam
aplicáveis.

- [x] Mapear o que cada tipo de evento durável precisa persistir e o que
  os consumidores leem de fato. Distinguir payload reconstructível a
  partir do estado atual do agregado de payload que só existe no evento.
  Medir, por tipo, o número de linhas e os bytes persistidos.
- [x] Avaliar redução no ponto de escrita preservando o payload e a sequência
  observáveis. Mudança de formato, versão ou número de eventos exige contrato
  explícito de compatibilidade e migração; não presumir que deduplicação
  seja possível mantendo intactas essas propriedades.
- [x] Avaliar retenção por agregado e sessão sem podar o log enquanto replay,
  cursor e recuperação exigirem seu histórico. Uma mudança de retenção requer
  contrato de expiração de cursor, recuperação, migração e ADR aplicável; se
  não houver solução compatível, manter os dados e registrar a pendência.
- [x] Manter a semântica de `readAggregate`, do cursor durável e da
  transição histórico → ao vivo. A fase 7 continua válida: paginação de
  leitura e redução de pegada são contratos distintos.
- [x] **Verificação única:** se houver mudança compatível, comparar a
  escrita do mesmo lote de eventos novos sobre cópias do mesmo banco
  representativo; caso contrário, registrar a composição medida e o
  motivo de manter o log. Mudanças apenas na escrita não reduzem
  automaticamente dados antigos.
  Conferir o volume persistido por tipo de evento, o número de linhas e o
  tamanho lógico e físico do banco; verificar que a
  reprodução do histórico, a retomada por cursor e a leitura de detalhe
  seguem corretas. Medir `file`, `anon` e `kernel` na janela exercitada,
  sob condição de cache equivalente. Só medir partida se a proposta
  alterar esse caminho. Registrar separadamente o ganho em disco e o
  efeito residente, inclusive quando este não for demonstrado.

### Resultado Fase 14 — 2026-11-21

**Decisão:** manter o formato e a retenção atuais. A avaliação não encontrou
uma redução de escrita demonstrada compatível com todos os leitores e com
benefício suficiente para justificar migração. Não houve mudança de runtime,
compressão, poda, migração, instalação ou mutação do banco operacional.
Isso encerra a avaliação da fase, **não** reduz o log existente e não prova
mitigação da memória instalada.

**Inventário dos contratos.** O manifesto
[`Durable`](../../../../packages/schema/src/durable-event-manifest.ts) reúne
as definições versionadas V1 e V2. Todos os campos definidos de cada evento
continuam necessários para reproduzir seu payload público, mesmo quando um
projetor consome apenas parte deles. O estado atual pode reconstruir valores
atuais, mas não as versões anteriores, valores removidos nem a ordem dos
eventos. Na tabela abaixo, os nomes V2 têm o prefixo `session.next.`:

| Tipos duráveis | Conteúdo e consumidores |
|---|---|
| `session.created`, `session.updated`, `session.deleted` | `info` completo e ID: projetor atualiza/remove a sessão; versões anteriores e o `info` da exclusão pertencem ao histórico. |
| `message.updated`, `message.removed`, `message.part.updated`, `message.part.removed` | mensagem/parte completa ou IDs, e tempo da atualização de parte: projetor mantém mensagem, parte e uso; alterações intermediárias e conteúdo removido não são recuperáveis da projeção atual. |
| `agent.switched`, `model.switched` | ID de mensagem, agente ou modelo e tempo: projetor cria mensagens e atualiza a seleção; histórico conserva seleções anteriores. |
| `moved`, `placement.changed` | Location/subdiretório; placement inclui request, revisão esperada/nova e identidade do projeto: projetor mantém posição e recibo idempotente; posições e transições anteriores exigem eventos. |
| `prompt.admitted`, `prompted` | mesmo prompt, ID, entrega e tempo em admissão e promoção: inbox e projeção da mensagem usam limites e sequências diferentes; retry e replay dependem de ambos. |
| `preparation.failed`, `title.updated`, `context.updated`, `synthetic` | falha e IDs de entrada, título ou texto com tempo: projetor registra falha, título condicional ou mensagem; valores anteriores e eventos sem efeito na projeção continuam no histórico. |
| `shell.started`, `shell.ended` | ID, chamada, comando ou saída e tempo: projetor constrói a mensagem de shell; comando, saída e fronteiras são dados históricos. |
| `step.started`, `step.ended.2`, `step.failed.2` | assistente, agente/modelo/snapshot ou resultado, tokens, custo, arquivos ou erro: projetor constrói e encerra o turno; metadados intermediários e falhas não podem ser inferidos apenas do estado final. |
| `text.started`, `text.ended`, `reasoning.started`, `reasoning.ended` | IDs, texto completo, tempo e metadata do provider quando aplicável: projetor constrói conteúdo; deltas são somente ao vivo e o término é a fronteira durável. |
| `tool.input.started`, `tool.input.ended`, `tool.called`, `tool.progress`, `tool.success`, `tool.failed` | chamada, nome/input bruto ou estruturado, conteúdo, resultados, caminhos, provider e erro conforme o tipo: projetor aplica transições e checkpoints; o estado final não conserva necessariamente cada input ou progresso. |
| `retried`, `compaction.started`, `compaction.ended` | tentativa e erro ou motivo, mensagem e resumo/trecho recente: histórico preserva todos; `retried` e início de compactação não têm projetor registrado, enquanto o término atualiza a projeção. |
| `revert.staged`, `revert.cleared`, `revert.committed` | estado de reversão ou ID de mensagem e tempo: projetor aplica a transição; o estado atual não recupera o anterior. |

Além do projetor, `SessionV2.history` e `events` expõem eventos por sequência,
e `EventV2.replay` exige ID, tipo versionado, sequência e payload iguais em
retry, com sequência contígua para novos eventos. `/sync/history` e a
transferência de workspace leem diretamente `EventTable.data` como JSON e
`/sync/replay` o recebe; uma codificação interna alternativa teria de cobrir
esses caminhos e interoperar com versões antigas. A paginação da fase 7 não
muda esse contrato. A exclusão explícita já existente de uma sessão remove
seu agregado; não foi introduzida retenção automática nem alterado esse fluxo.

**Composição medida.** Leitura SQLite somente leitura e `immutable=1` da
cópia privada da fase 0, WAL vazio, sem conteúdo de mensagens no registro.
A fixture já havia recebido atividade após a referência original; por isso
as contagens diferem ligeiramente das registradas na fase 0. Os bytes abaixo
são `sum(length(cast(data as blob)))`, não caracteres nem tamanho físico por
tipo. Tipos duráveis do manifesto não listados tiveram zero linhas.

| Tipo versionado | Linhas | Bytes de payload UTF-8 |
|---|---:|---:|
| `message.part.updated.1` | 341.393 | 2.099.800.948 |
| `message.updated.1` | 84.958 | 187.059.174 |
| `session.updated.1` | 23.536 | 14.691.807 |
| `session.next.tool.success.1` | 38 | 148.253 |
| `session.created.1` | 169 | 86.958 |
| `session.next.reasoning.ended.1` | 29 | 38.077 |
| `session.next.text.ended.1` | 40 | 30.497 |
| `session.next.prompted.1` | 42 | 19.726 |
| `session.next.prompt.admitted.1` | 42 | 19.726 |
| `session.next.tool.called.1` | 40 | 16.687 |
| `session.next.placement.changed.1` | 46 | 16.158 |
| `session.next.step.started.1` | 61 | 14.781 |
| `session.next.tool.input.ended.1` | 40 | 14.773 |
| `session.next.step.ended.2` | 53 | 14.186 |
| `session.next.tool.input.started.1` | 40 | 8.089 |
| `session.next.text.started.1` | 40 | 5.982 |
| `session.next.reasoning.started.1` | 29 | 4.538 |
| `session.next.step.failed.2` | 8 | 2.615 |
| `session.next.title.updated.1` | 15 | 1.565 |
| `session.next.tool.failed.1` | 2 | 1.262 |
| `session.next.model.switched.1` | 6 | 1.098 |
| `session.next.preparation.failed.1` | 2 | 538 |

Total: 450.629 linhas e 2.301.997.438 bytes de payload. O arquivo SQLite
tinha 3.022.548.992 bytes lógicos e 3.022.544.896 bytes alocados; páginas
de 4.096 bytes, 737.927 páginas e freelist zero. `dbstat` atribuiu
2.508.595.200 bytes em páginas à tabela `event` e 74.625.024 bytes aos
três índices de evento; estes valores incluem overhead e não são soma de
payloads. Não houve comparação antes/depois porque nenhuma escrita foi
alterada; a composição não quantifica uma economia viável.

**Alternativas e retenção.** Omitir campos, substituir snapshots por deltas,
coalescer atualizações ou eliminar eventos mudaria o payload ou a sequência
observáveis, inclusive no sync entre versões. Compressão ou normalização sem
perda são alternativas possíveis, mas exigem contrato de formato, leitores
diretos, interoperabilidade e recuperação, custos de CPU/memória, migração e
rollback medidos antes da adoção; não foram implementadas ou qualificadas.
Uma política de expiração precisaria definir cursors expirados, snapshot de
recuperação, sincronização com réplicas, migração e ADR aplicável. Até existir
tal solução, preservar o log; ADRs 0030 e 0022 continuam aplicáveis aos seus
respectivos dados. Dados antigos não diminuem só com mudança de escrita.

**Verificação e limite da memória.** No checkout, Bun 1.4.4:
`packages/core` passou 65 testes de eventos/paginação/projetor e seis de
histórico V2; `packages/opencode` passou 19 testes SDK HTTP, inclusive rotas
de mensagem/parte e detalhe. Cobrem replay, retry divergente, retomada após
cursor, transição histórico → ao vivo e leitura de detalhe em fixtures
funcionais, não uma reconstrução integral do banco privado. A consulta agregada
da composição foi executada em serviço cgroup privado com `memory.max`
2 GiB, swap zero e sem MCP: ao terminar, `anon` 1.073.152, `file` 196.608 e
`kernel` 323.584 bytes; `memory.peak` 6.184.960 bytes e nenhum evento
`max`/OOM. Os valores por categoria são uma amostra **após** a consulta, não
picos por categoria. O banco já estava aquecido em outro cgroup e não foi
controlada a atribuição das páginas; esta leitura não é um ensaio pareado nem
mede o efeito residente de uma alteração. Reutiliza-se a fase 0 para o
percurso completo, sem extrapolar para a instalação.

`checkout/fixture | inventário e contratos do log, sem mudança |
2.301.997.438 bytes de payload em uma medição, sem comparação antes/depois |
450.629 linhas examinadas; replay/cursor/detalhe em fixtures |
sequência e payload preservados | manter o log; ganho em disco e efeito
residente não demonstrados`.

### Instalação para teste — 2026-11-21

Por solicitação de Bill para testar a versão atual pelo comando `positronic`,
foi instalada a candidata nativa construída com Bun 1.4.2 a partir do checkout
limpo no commit `35115026bcf35c4f460d82e8ab7d929c34ce7ba9`. A release é
`0.1.0-native.35115026bcf3.d07e68e02eff`, SHA-256 do executável
`32adc6690f3789b749accb297b88712f31145d357ee3f7b5ef78d9ac294fcf6e`.
O instalador preservou HOME, banco, configuração, Engine e opt-in Journal;
o backup está em `/home/bill/.local/state/positronic/backups/native-q0f9jkz3`
e a release anterior foi mantida.

Antes da troca, a consulta V2 global e o status legado da Home estavam vazios,
sem inputs duráveis não promovidos ou execuções agendadas sem término.
O serviço iniciou saudável, sem reinícios, e uma TUI em PTY aberta pelo
launcher exibiu a nova versão; nenhum prompt foi enviado. O readiness MCP
permaneceu igual ao anterior: quatro servidores prontos e `khan-calendar` e
`notes` em `not-started`. Após a abertura da TUI, o serviço reportou
`MemoryCurrent` de 1.005.436.928 bytes e `MemoryPeak` de 1.322.795.008 bytes.
Essas amostras incluem o perfil operacional com MCPs e não são a comparação
integrada nem a observação prolongada exigidas para fechar o plano. O chat,
a estabilidade de longo prazo e as metas de memória permanecem sem qualificação
por esta verificação.

## Comparação integrada — 2026-11-21

**Controle.** Release `0.1.0-native.6cfc7456f150.def18ca19587` (pacote
`b58485fc7afc…`), anterior ao ciclo de refatoração e mantida como release
anterior no host. É o mesmo artefato observado na instalação do
[Plano 2 §8.1](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md), o que
torna a comparação de artefato idêntico e não aproximada.

**Candidata.** `0.1.0-native.35115026bcf3.d07e68e02eff` (commit
`35115026bcf35c4f460d82e8ab7d929c34ce7ba9`), instalada em teste pelo owner em
2026-11-21 11:38.

**Fixture pareada.** Harness da fase 0
(`~/.local/state/positronic-f0-ref/bin/`) copiado para
`~/.local/state/positronic-eval/bin/`. Provider determinístico fora do
cgroup, HOME de fixture isolado, sandbox `bwrap` sem o HOME operacional,
cgroup dedicado com `memory.max` verificado pela unidade, swap zero, sem
MCPs. Banco representativo congelado (168 sessões, 22.368 mensagens, 94.366
partes, 451.168 eventos; 3.023.077.376 bytes, `quick_check` `ok`), idêntico
nos dois lados de cada par. Perímetro da fase 0: partida sem TUI → attach
ocioso → buscas na árvore real → primeiro turno V1 → hidratação de histórico →
cargas de pico (200.000 caracteres, `summarize`, 2 turnos V2, churn de 150
arquivos) → TUI anexada → detach → repouso. Três pares, zero erros de
instrumentação.

| Medida (mediana de 3 pares) | Controle | Candidata | Δ |
|---|---:|---:|---:|
| `memory.peak` do cgroup | 1.094,5 MiB | **924,2 MiB** | −170,3 MiB (−15,6 %) |
| pico amostrado do percurso | 861,6 MiB | **791,2 MiB** | −70,4 MiB (−8,2 %) |
| `anon` no pico | 832,3 MiB | 762,6 MiB | −69,7 MiB |
| `file` no pico | 22,7 MiB | 22,9 MiB | sem diferença |

Por janela (`memory.current` máximo, mediana de 3 rodadas, MiB): repouso
ocioso 296,7 → 315,4; repouso aquecido 581,3 → 578,4; primeiro turno 548,6 →
641,3; repouso pós-pico 552,8 → 556,4; TUI anexada 861,6 → 791,2; repouso
pós-detach 534,1 → 533,5.

**Leitura.** O ganho do ciclo não é uniforme por janela: concentra-se no pico
global e na janela com TUI anexada. O primeiro turno aparece 92,7 MiB mais
alto na candidata, dentro da variação entre rodadas dessa janela
(542,7–667,8 MiB) — com três rodadas, nem se declara regressão nem ganho.
As medianas ficam abaixo dos tetos, mas não são critérios de aprovação.
Para qualificar cada rodada, usar o pico global individual e a regra de
pico por janela da fase 0.

**Atribuição de `file` — experimento dedicado.** As duas releases foram
executadas contra um HOME de fixture idêntico, com uma cópia real de 3 GB do
banco operacional cujas páginas foram evictadas do cache do host por
`POSIX_FADV_DONTNEED` (evicção por arquivo, sem manipulação global de cache) e
uma árvore interna sintética de 120.000 arquivos sob `runtime/cache/tree`. O
cenário monta a raiz do HOME como Location e faz uma busca nessa raiz — o que
a tela Home da instalação faz. Cgroup dedicado de 5 GiB, igual ao da unidade
instalada.

| Janela | Controle `file` | Candidata `file` | Controle `current` | Candidata `current` |
|---|---:|---:|---:|---:|
| repouso após a partida | 0,4 MiB | 0,4 MiB | 315,9 MiB | 297,4 MiB |
| após montar a raiz do HOME | 0,3 MiB | 0,4 MiB | 312,1 MiB | 292,3 MiB |
| após buscar na raiz do HOME | **484,9 MiB** | **0,4 MiB** | **827,1 MiB** | **306,3 MiB** |

`kernel` na terceira janela: 17,4 MiB contra 2,0 MiB; `memory.peak`: 836,2
contra 341,6 MiB. As duas releases devolveram o mesmo resultado para a busca
(HTTP 200, 1 resultado): a poda não esconde o arquivo visível da raiz.

**Mecanismo isolado.** A release anterior indexa a árvore interna inteira do
HOME quando ele é uma Location, e a leitura dos 120.000 arquivos internos
entra no page cache do cgroup (+484,9 MiB, com +15,4 MiB de slab). A fase 1
deste plano poda `runtime/` e `logs/` apenas na raiz do HOME do agente
([`packages/core/src/filesystem/positronic-home.ts`](../../../../packages/core/src/filesystem/positronic-home.ts))
e desliga o índice FFF nessa raiz
([`packages/core/src/filesystem/search.ts:281`](../../../../packages/core/src/filesystem/search.ts)),
e por isso não indexa a árvore interna: −484,5 MiB de `file` e −520,8 MiB de
total na mesma janela. O ensaio demonstra um mecanismo compatível com a queda
instalada de 3,24 GiB para 99,3 MiB, sem atribuir a ele toda a diferença entre
dias e estados de cache. A árvore real tem 243.641 arquivos e 18,7 GB; a relação
entre volume indexado e page cache não foi quantificada. O
[Plano 2 §8.4](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) registra
reclaim espontâneo de parte da parcela observada.

**Instalação medida.** Cgroup da unit nativa em operação, perfil operacional
com MCPs, sem TUI: `memory.current` 436,4–441,7 MiB (`anon` 328,3–331,4,
`file` 99,3, `kernel` 6,1), `memory.peak` 964,7 MiB, `memory.events` sem
`max`/`oom`/`oom_kill`. Com TUI anexada, a candidata registra
`MemoryCurrent` de 958,6 MiB e `MemoryPeak` de 1,232 GiB, contra 5.120 MiB e
5.368.713.216 bytes (≈ 5 GiB) da pré-refatoração, que tocou o `memory.max`
de 5 GiB. A observação instalada anterior é de outro dia e de outro estado de
cache; ela não demonstra retenção prolongada, que segue aberta no Plano 3.

**Achado operacional.** A unit nativa estava `failed` (`status=78`) após um
reboot do host: o preflight faz `os.lstat` do socket do executor Docker sem
esperar por ele, e `RestartPreventExitStatus=78` impede o reinício
automático. É a pendência já registrada no
[Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) ("a ordem de boot
da unit nativa em relação ao executor permanece pendente"), não um
regresso do ciclo.

**Relatório completo.**
[Relatório de avaliação de 2026-11-21](../../reports/POSITRONIC_NATIVE_MEMORY_REFACTOR_EVALUATION_2026-11-21.md),
com a revisão de código do ciclo (dois achados maiores, oito menores, nenhum
bloqueador). Evidência privada fora do Git em
`~/.local/state/positronic-eval/records/`.

## Achados da revisão e correções — 2026-11-21

Os dois achados maiores da revisão de código foram corrigidos neste ciclo.
As correções são posteriores à candidata medida e não invalidam nenhum número
da comparação integrada: a medição é do cgroup do agente (servidor + TUI) e o
defeito do `run` da CLI vive em outro processo; o defeito do feed global só
se manifesta em um assinante que para de ler, o que não ocorreu nas janelas
medidas — a TUI consome o feed por Location, que já era limitado.

**Achado 1 — feed global sem orçamento de bytes.** `EventV2.allBounded`
recebia um número de eventos e enfileirava com `Queue.dropping(256)`, sem
teto de bytes; o limite de 1 MiB da fase 12 existia apenas no feed por
Location. `allBounded` passou a receber limites declarados (`maxEvents` e
`maxBytes`), medindo o payload serializado de cada evento uma vez por
evento, e o feed global do servidor V2 (`/api/event`) usa 256 eventos e
1 MiB. O evento em consumo permanece contado até o próximo, e o estouro
encerra o stream com `SubscriberOverflowError`, que passou a carregar
`maxBytes` e `pendingBytes`. A reconciliação por snapshot do consumidor não
muda. Regressão em `packages/core/test/event.test.ts`; adendo na
[ADR 0032](../../decisions/0032-context-extension.md) e na
[ADR 0038](../../decisions/0038-http-sdk.md).

**Achado 2 — retenção sem limite no `run` da CLI.** O `run` mantinha, por
evento distinto, o payload serializado completo, em um `Set` e em um `Map`
de impressões digitais, até o fim da execução. A identidade passou a ser um
resumo de 64 bits do conteúdo serializado; a deduplicação continua sendo
por identidade e conteúdo do recurso, e um recurso com conteúdo alterado
continua sendo apresentado de novo. Regressão em
`packages/opencode/test/cli/run/event-stream.test.ts`; adendo na
[ADR 0037](../../decisions/0037-cli-commands.md).

**Links.** Os dois links quebrados da seção de resultado da fase 11
(`../../../decisions/`) foram corrigidos para `../../decisions/`, que é a
profundidade correta a partir de `positronic/docs/plans/`.

**Consumidores de feed, verificados.** A discussão que precedeu a correção
atribuiu ao feed global o `run` da CLI e o Slack. A verificação por leitura
do código mostra que ambos consomem o feed por Location (`/event`), que já
tem teto de eventos e de bytes desde a fase 12. O aplicativo desktop consome
o feed global do servidor V2 (`/api/event`) no modo V2 e o barramento global
legado (`/global/event`) no modo V1.

**Correção do feed legado — 2026-11-22.** O barramento `/global/event` e
seu consumidor V1 foram corrigidos no checkout em `377db37e5e`. A fila por
assinante tem limites de 256 eventos e 1 MiB codificado em UTF-8; overflow
limpa a fila, remove o listener e encerra a resposta. Reconexões posteriores
marcadas por `server.connected` fazem o consumidor refazer consultas
autoritativas, inclusive durante a guarda curta de inicialização. A ADR
0038 registra o contrato e os testes focados da rota passaram (12/12), assim
como os typechecks de `packages/opencode` e `packages/app`. Esta evidência é
do checkout; não inclui instalação nem reinício operacional. O risco não é
mais uma implementação pendente do Plano 8.

## Fase 15 — Qualificação integrada da TUI e perfil de retenção

**Objetivo:** fechar a refatoração no escopo demonstrado: reusar as
regressões da Fase 5 e a comparação curta de 2026-11-21, verificar uma vez
o percurso básico da TUI nativa e medir a retenção em seis ciclos apenas
na candidata, sem MCPs. Não repetir o comparativo pré-refatoração: o
critério restante é absoluto. A série em fixture não substitui a
observação prolongada da instalação pelo Plano 3.

**Estado inicial:** planejada em 2026-11-22; a Etapa 15.1 foi executada em
2026-11-21 e está registrada abaixo. O harness
avançado e os registros de tentativas em `/tmp` foram perdidos no reboot de
2026-11-21. Permanecem no tree persistente
`~/.local/state/positronic-eval/` os builds `candidate` e `control`, o banco
representativo de 3.023.077.376 bytes, configurações e um harness Fase 0
antigo, que não cobre esta qualificação. As tentativas interrompidas não são
evidência válida para os gates.

**Limites:** executar somente em fixture isolada. Não instalar release,
alterar configuração operacional, parar/reiniciar serviços, migrar HOME,
usar credenciais operacionais ou modificar containers/MCPs. O serviço nativo
operacional fica fora do ensaio. Guardar harness, logs e resultados em uma
nova pasta identificada sob `~/.local/state/positronic-eval/`, nunca em
`/tmp`; não apagar nem sobrescrever as evidências anteriores. MCPs ficam
desativados.

### Etapa 15.1 — Preparar artefatos e perímetro isolado

- [x] Criar um `run-id` único e uma pasta de execução persistente com
  subpastas distintas para harness, fixture, controle, candidata, logs e
  relatórios. Não alterar o harness legado no lugar nem limpar resultados
  existentes.
- [x] Fixar as identidades esperadas: controle
  `0.1.0-native.6cfc7456f150.def18ca19587` e candidata
  `0.1.0-native.35115026bcf3.d07e68e02eff`. Conferir executáveis, versões e
  registros de build/pacote (podem estar fora do diretório copiado).
  Conferir os pré-requisitos da Fase 5 só na candidata. Se for preciso
  reconstruir, usar os commits fixados e o Bun pinado pelo script nativo
  (1.4.2 para esses builds), em diretórios exclusivos; registrar a nova
  identidade e reavaliar a equivalência antes de reaproveitar medições.
  As correções posteriores de feed não estão nessa candidata histórica:
  não estender a elas o resultado nem trocar o build silenciosamente.
  Usar o executável explícito de cada release para servidor e `attach`,
  não o launcher operacional.
- [x] Para cada lado, criar HOME, banco e estado de fixture próprios a partir
  da mesma fonte congelada. Verificar hash, tamanho, `PRAGMA quick_check` e
  composição de tabelas antes do ensaio; copiar uma base consistente, sem
  reutilizar WAL/SHM ativos. Congelar também a sessão de teste, árvore,
  configuração e KV da TUI. Preparar e validar cópias fora da coleta,
  com o mesmo procedimento de aquecimento do cache nos dois lados. A
  fixture não pode bind-mountar nem escrever em HOME, banco, config ou
  diretórios da instalação operacional.
- [x] Escolher portas livres e exclusivas para servidor, provider determinístico
  e proxy de instrumentação; registrar os endpoints efetivos. Manter o stub,
  proxy e coletor fora do cgroup medido. Não alterar contexto global de
  Docker, serviços operacionais ou configurações fora da fixture. Restringir
  o acesso de rede a endpoints locais do ensaio, inclusive resolução do
  catálogo e callbacks, para que erro de configuração não gere chamada real.
- [x] Criar um cgroup v2 pai exclusivo via scope systemd delegado, com
  `MemoryMax=2G` como proteção e `MemorySwapMax=0`. Antes de iniciar o
  agente, conferir `ControlGroup` pela unidade e os limites efetivos
  (`memory.high`, `memory.max`, swap) do pai, subgrupos e ancestrais.
  Posicionar servidor e TUI em subgrupos distintos antes de executar seus
  binários e verificar PIDs e descendentes. Manter driver, PTY/multiplexador
  e coletores fora do pai. Fazer um preflight curto de atribuição; sem
  delegação ou contadores válidos, não usar o scope plano da Fase 0 como
  substituto para esta prova. Não mudar limites operacionais.
- [x] Iniciar o coletor antes do servidor e confirmar amostras válidas do
  cgroup pai e subgrupos. Capturar `memory.current`, `memory.peak`, `anon`,
  `file`, `kernel`, swap, PSI, `memory.events` e processos por componente.
  Incluir `file` no total, sem subtrair `inactive_file`. Marcar início e fim
  das janelas com relógio monotônico compartilhado. Guardar o pico global
  sem reset e, quando suportado, usar descritor separado para reset/leitura
  de `memory.peak` em cada janela. Coletar antes da remoção do cgroup e
  registrar os deltas dos eventos, inclusive `high`, e sinais de pressão.

**Resultado da Etapa 15.1 — 2026-11-21.** Rodada `f15-20261121T191656Z-5a6756`,
em `~/.local/state/positronic-eval/runs/f15-20261121T191656Z-5a6756/`, com
`harness/`, `fixture/`, `control/`, `candidate/`, `logs/` e `reports/`. O
harness legado não foi alterado e as duas tentativas anteriores da rodada
ficaram preservadas em `logs/attempt-1/` e `logs/attempt-2/`. Relatório
completo em `reports/f15-15-1-report.md`.

As identidades esperadas foram confirmadas pelo próprio executável:
controle `0.1.0-native.6cfc7456f150.def18ca19587` (sha256 `c40eab4d…`) e
candidata `0.1.0-native.35115026bcf3.d07e68e02eff` (sha256 `32adc669…`), com
os dois commits ancestrais de `main`. Os registros `build.json` e
`build-record.json` **não** existem nos diretórios copiados — foram perdidos
com o `/tmp` no reboot de 2026-11-21 e não são recuperáveis sem reconstruir
os artefatos; a identidade foi estabelecida pela versão declarada pelo
executável, pelo sha256 e pela ancestria do commit. Não houve reconstrução:
um build novo produziria outra árvore de fontes e quebraria a equivalência
com as medições de 2026-11-21. Os pré-requisitos da Fase 5 estão presentes
na candidata (`4b5e218155`, `b1d6cafcc5`, `ea9dcac015`, `projection: "light"`
em `packages/tui/src/context/sync.tsx:341`) e ausentes no controle, como
esperado. As correções posteriores de feed (`377db37e5e`) não estão nesta
candidata e o resultado não se estende a elas.

Cada lado recebeu HOME, banco e estado próprios a partir da mesma base
congelada de 3.023.077.376 bytes: as duas cópias são idênticas por byte
(sha256 `46a216d5…`), com `PRAGMA quick_check` `ok`, composição de 168
sessões, 22.368 mensagens, 94.366 partes, 451.168 eventos, 43 `session_input`
e 115 `session_message`; o WAL/SHM ativos da origem não foram reutilizados.
A sessão de teste, a árvore (checkout limpo em `587cac94`), a configuração e
o KV da TUI (sha256 `ca3d163b…`) foram congelados, e o aquecimento de cache
foi idêntico nos dois lados. As duas únicas sessões mistas da base são
`ses_e20723101ffeL2rVpj5p6cNPMp` (15 V1, 1 V2) e
`ses_de60e1aa67244ec891312262c60dd0a8` (2 V1, 8 V2): **não há sessão mista
longa** na base, e a prova de paginação de 15.2/15.3 ainda precisa de uma
sessão composta na fixture. Portas exclusivas: 55121 (servidor do controle),
44811 (servidor da candidata), 46923 (provider determinístico) e 43105 (proxy
de instrumentação).

O pai medido é uma **slice transitiva** criada pela API D-Bus do systemd,
com `memory.max` 2.147.483.648, `memory.swap.max` 0 e `memory.high` `max`;
servidor e TUI rodam em scopes distintos dentro dela, e driver, PTY,
coletor, stub e proxy ficam fora. O plano pede um "scope systemd delegado"
como pai; um scope hospeda um único comando e não comporta os dois subgrupos
irmãos que a mesma etapa exige, e o scope plano da Fase 0 está recusado para
esta prova — a slice transitiva entrega pai exclusivo, limites verificados
pela unidade e subgrupos distintos, sem deixar unit file na configuração do
operador. Os ancestrais estão todos sem limite inferior, o isolamento por
`bwrap` exclui o HOME e a configuração operacionais e troca o resolvedor por
uma porta de loopback fechada, e `provider.api` **e**
`provider.options.baseURL` apontam para o stub local: nenhum host externo
aparece nos logs.

O preflight de atribuição passou nos dois lados, com o coletor iniciado
antes do servidor e as amostras do pai confirmadas antes do arranque: 53
amostras por lado, pico do pai de 914,3 MiB no controle e 1.114,9 MiB na
candidata (servidor 667,9/872,1 MiB; TUI 269,0/254,0 MiB), `memory.events`
com deltas zero em `low`, `high`, `max`, `oom` e `oom_kill`, swap zero, PSI
zerada, nenhum processo fora dos subgrupos declarados, Home renderizada em
3,5 s e todas as requisições da TUI em 200. As janelas usam relógio
monotônico compartilhado e o pico do pai é zerado por descritor dedicado no
início de cada janela, com o pico global preservado.

**Limitações.** Os picos do preflight **não** são qualificação: os
1.114,9 MiB da candidata agregam partida fria e primeira renderização,
sem separar as janelas normais. Usar uma cópia da base congelada para a
nova rodada da candidata, preservando as cópias históricas. A restrição
de rede é por configuração e por resolução, não por filtro de kernel.

Registro da 15.1 à época:
`artefato | fixture | candidata 0.1.0-native.35115026bcf3.d07e68e02eff
preparada e perímetro provado | 914,3 MiB (controle) e 1.114,9 MiB
(candidata) de pico do pai no preflight | trabalho: cópias, validação e
atribuição | contrato: identidades, `quick_check`, cgroup por unidade, swap
zero, sem MCP, sem chamada externa | decisão: manter a fixture e o harness
novos; a Etapa 15.1 está concluída; as Etapas 15.2 a 15.5 seguem
pendentes no escopo reduzido registrado acima`

### Etapa 15.2 — Reusar o harness e as verificações existentes

- [x] Identificar o mínimo reutilizável: coletor, cgroup e preflight
  preservados em `harness/` da rodada 15.1 (`f15_collect.py`,
  `f15_cgroup.py`, `f15_preflight.py`); configuração privada com ambos os
  endpoints do provider locais; sessão mista curta da base congelada;
  regressões da Fase 5 de paginação, hidratação e streaming.
- [x] Dedicar até 20 minutos, em uma única tentativa, a adaptar a execução
  existente aos marcos de 15.3/15.4, sem alterar o binário. Usar capturas do
  terminal e, se já disponíveis, rota/status no proxy. A
  [fixture do Plano 7](../../../tests/native-tui-chat-fixture.py) é opcional
  para chat, se rodar com a candidata e o isolamento existentes. Não
  reconstruir driver PTY/SSE, compor sessão mista longa, inventariar
  cursores, adicionar contagens do store ou estatísticas de tráfego.
  Se faltar uma capacidade de observação, registrar a lacuna e seguir
  com a coleta independente; não abrir nova frente de tooling.

**Resultado da Etapa 15.2 — 2026-11-21.** O driver adaptado está em
`~/.local/state/positronic-eval/runs/f15-20261121T210208Z-s152/harness/f15_15_2.py`,
ao lado de cópias **inalteradas** do harness reusado (`f15_common.py`,
`f15_cgroup.py`, `f15_collect.py`, `f15_proxy.py`, `f15_prepare.py`,
`f15_stub2.py`); o harness da rodada 15.1 não foi tocado. A rodada tem
`harness/`, `fixture/`, `candidate/`, `logs/` e `reports/`, com as quatro
tentativas anteriores preservadas em `logs/attempt-1/` a `logs/attempt-4/` e
a rodada de validação em `logs/`. Nenhum
binário foi alterado: servidor e interface continuam sendo o executável
explícito da candidata `0.1.0-native.35115026bcf3.d07e68e02eff`.

O que a adaptação entrega, no perímetro já provado em 15.1 (slice transitiva
exclusiva com `memory.max` de 2 GiB e `memory.swap.max` zero, coletor antes
do servidor, servidor e interface em subgrupos distintos, driver, PTY,
coletor, stub e proxy fora do pai):

- **Marco de Home (15.3).** A interface anexada ao proxy renderiza a Home em
  3,0 s, com o logotipo, o campo "Ask anything…" e a versão
  `0.1.0-native.35115026bcf3.d07e68e02eff` no rodapé. Captura em
  `logs/capture-m1-home.txt`.
- **Marco da lista (15.3).** O diálogo "Switch session" abre por `ctrl+x l`
  em 1,1 s, com os títulos das sessões e as ações de pin, rename e delete.
  Captura em `logs/capture-m2-session-list.txt`. Nenhum driver de teclado
  novo foi escrito: as teclas vão pela PTY que já existia.
- **Marco de retomada (15.3).** `attach --session
  ses_de60e1aa67244ec891312262c60dd0a8` (a sessão mista curta da base
  congelada, 2 mensagens legadas e 8 projetadas) faz as duas fontes
  responderem **200**: `/session/<id>/message?limit=15` (legado) e
  `/api/session/<id>/message?limit=15` (projeção). A captura mostra a
  sessão retomada com o conteúdo **projetado** reconhecível ("Em qual
  projeto estamos trabalhando aagora?" e a resposta do assistente sobre o
  projeto cevap-unesp). A mensagem legada mais antiga ("/projects-list")
  **não** está no recorte renderizado — a interface mostra as mensagens
  mais recentes —, portanto a busca por marcador não a encontra: é limite
  do recorte do terminal, não falha da retomada. Os marcadores do driver
  foram corrigidos para o conteúdo visível do tramo projetado; a
  legada continua exigindo rolagem, que a etapa 15.3 deve observar
  explicitamente. Rota e status de cada requisição já vinham do proxy
  reusado, sem instrumentação nova.
- **Forma de 15.4.** O driver abre a interface, mantém a tela por um tempo
  fixo, sai, confirma que não sobrou processo no subgrupo da interface e
  procura o patamar de repouso com o teste fixado pelo plano: pontos a cada
  5 s, três amostras consecutivas em que `memory.current` e `anon` variam no
  máximo 5% em relação à mediana do trio, contados a partir da saída da
  interface. Na rodada de validação (repouso mínimo reduzido para 30 s) o
  patamar foi alcançado em 30,9 s de repouso, sem processo remanescente no
  subgrupo da interface, com `memory.current` de 504,5 MiB (`anon` 484,9
  MiB, `file` 16,1 MiB, `kernel` 2,6 MiB) no ponto do patamar.

**Quatro correções de perímetro foram necessárias**, e as quatro são da
fixture, não do candidato:

1. O proxy da rodada anterior (`f15_proxy2.py`) **descarta o cabeçalho de
   autorização**: a interface recebia 401 de todas as rotas. O proxy
   reusado da 15.1 (`f15_proxy.py`) encaminha a credencial e registra rota e
   status; foi ele que passou a ser usado.
2. A rota de projeção resolve o diretório **da própria sessão**. Com a
   location da sessão fora do sandbox, `/api/session/<id>/message` devolvia
   500 (`FileSystem.realPath` ENOENT) e a interface mostrava o erro na tela.
   Com a location da sessão ligada em modo leitura no sandbox, as duas
   fontes respondem 200. Era artefato do perímetro da fixture.
3. A interface rodava **fora** do sandbox e lia a configuração global do
   operador: o rodapé mostrava um provider real (MiniMax) e as credenciais
   do host estavam ao alcance da fixture. A interface passou a rodar no
   mesmo isolamento do servidor, com o resolver apontando para a porta
   fechada do ensaio; nenhum host externo aparece nos logs.
4. Um scope transitório **mantém o nome** por um instante depois de sair:
   a interface seguinte recebia "Unit … was already loaded". O driver
   espera o nome ficar livre e reprepara; o nome do subgrupo da interface
   continua a mesma, para que a atribuição do coletor permaneça válida.

**Lacunas registradas, sem abrir nova frente de tooling:**

- **O catálogo da Location não expõe nenhum provider nem modelo**
  (`/api/model` e `/api/provider` respondem 200 com lista vazia), mesmo
  com a configuração privada escrita nos dois lugares que o servidor lê
  (`OPENCODE_CONFIG` e o diretório de configuração da Location) e com a
  credencial declarada por variável de ambiente **e** por opção. A Home
  confirma: "No provider selected / Connect a provider". **Consequência:**
  nenhum turno pode ser produzido contra o stub local e o marco de chat de
  15.3 fica **não verificado**, sem que isso seja regressão observada.
  **Esta lacuna foi posteriormente diagnosticada e é um artefato de
  instrumentação, não da candidata** — ver "Diagnóstico da lacuna do
  catálogo" abaixo.
- **Streaming parcial**: não observável por ausência de provider; não pode
  ser deduzido do log do stub.
- **Conteúdo legado no recorte**: a mensagem legada da sessão mista curta
  não aparece no recorte renderizado na abertura; reconhecê-la exige
  rolagem, que o driver não faz por decisão da etapa (sem inventariar
  cursores). Registrado como evidência ausente, não como regressão.
- **Paginação mista longa**: continua fora do escopo; a base congelada não
  tem sessão composta e a etapa proíbe compô-la. A sessão mista curta não
  qualifica paginação, sobretudo a sobreposição entre páginas.
- A fixture do Plano 7 não foi usada: ela monta o próprio ambiente e o
  próprio stub, e portanto não roda com o perímetro já provado nesta
  rodada; o chat permanece opcional.

**Decisão.** O harness está adaptado e a adaptação foi validada nos marcos
de 15.3 e na forma de 15.4. As Etapas 15.3 e 15.4 **seguem pendentes**:
o que a rodada de validação demonstra é que o percurso funciona e como se
mede, não a qualificação. Os parâmetros da série de 15.4 ficam fixados
assim: seis ciclos, mesma sessão mista curta, mesma location, mesmo
servidor e mesmo pai, sem restauração entre ciclos, repouso mínimo de
120 s e limite de 600 s por ciclo. Nenhuma comparação com o controle é
publicada.


### Diagnóstico da lacuna do catálogo — 2026-11-21

A lacuna "o catálogo da Location não expõe nenhum provider nem modelo"
registrada na 15.2 foi investigada com um ensaio isolado, **sem tocar no
binário, no serviço nativo operacional ou no HOME do operador**. O ensaio
usou a candidata `0.1.0-native.35115026bcf3.d07e68e02eff` em HOME privado,
com a mesma configuração privada da rodada 15.2, e ficou em
`~/.local/state/positronic-eval/diag-15-3/`.

**A lacuna não é da candidata: é uma corrida de instrumentação.** O
catálogo V2 (`/api/provider`, `/api/model`) é populado por plugins internos
que sobem por Location (`ConfigProviderPlugin` e `ModelsDevPlugin` em
`packages/core/src/plugin/internal.ts`), em um fork que roda **após** a
primeira resposta da Location. A sonda da 15.2 consultou o catálogo
imediatamente depois do health check e leu o estado anterior a esse boot.

A própria evidência da rodada 15.2 já mostrava isso, no proxy reusado: a
mesma rota, no mesmo servidor, com o mesmo status 200, mudou de tamanho
entre janelas —

| janela | rota | status | bytes da resposta |
|---|---|---|---|
| `m1-home` | `GET /api/provider` | 200 | 142 (lista vazia) |
| `m3-resume` | `GET /api/provider` | 200 | 405 (provider preenchido) |
| `m1-home` | `GET /api/model` | 200 | 142 (lista vazia) |
| `m3-resume` | `GET /api/model` | 200 | 3.906 (modelos preenchidos) |

e o ensaio isolado reproduziu a mesma curva: a primeira consulta a
`/api/provider` devolveu `data: []`, e as três seguintes, segundos depois,
devolveram os providers (`opencode` e `fixture`) e 11 modelos, entre eles
`fixture-mini`, estável nas doze consultas seguintes.

**A configuração da fixture estava correta.** Decodificada pelo mesmo
caminho do core (`ConfigMigrateV1.isV1` → `decodeV1Info` → `migrate` →
`decodeInfo`), a configuração da 15.2 produz `providers: ["fixture"]`
antes e depois da migração V1→V2, sem erro de decodificação. O
`apiKey` declarado por opção migra para `api.settings.apiKey`, que é a
condição de `available()` em `packages/core/src/catalog.ts`.

**A candidata produz turno real contra o stub local.** Com a.Location
aberta e o catálogo já populado, uma sessão descartável criada na própria
Location respondeu `POST /session/<id>/message` com `providerID:
fixture`, `modelID: fixture-mini` e uma mensagem de assistente com
`finish: stop`; o stub local registrou a chamada com `stream: true` e
`model: fixture-mini`. O marco de chat de 15.3 é, portanto, **alcançável
com a instrumentação atual**: a barreira era a sonda prematura, não a
candidata.

**Consequências para a 15.3.**

1. A sonda do catálogo passa a **esperar o boot**: consultar até que
   `/api/provider` e `/api/model` devolvam conteúdo, com limite de tempo,
   em vez de aceitar a primeira resposta. Sem isso, a Home voltaria a
   exibir "No provider selected" por ordem do boot, e o marco de chat
   seria julgado por uma falha de instrumentação.
2. O marco de chat deixa de ser "não verificado" por falta de provider e
   passa a ser verificável **no próprio percurso**, com o stub local.
3. A lacuna registrada na 15.2 deve ser lida como **evidência ausente
   causeda por timing**, não como regressão observada nem como defeito da
   candidata. A Home da 15.2 exibiu "No provider selected" porque a
   Location ainda não tinha concluded o boot do catálogo quando a
   interface fez sua primeira consulta.
4. **Streaming parcial** continua sem evidência própria: o stub responde
   com o corpo completo em um único evento de stream, o que não produz
   parcial observável na TUI. Só a resposta completa e a persistência
   podem ser afirmadas; o parcial deve ser registrado como não
   verificado, e nunca deduzido do log do stub.

**Limites deste diagnóstico.** Foi um ensaio isolado de uma Location, com
HOME privado e o servidor da candidata em execução própria: não é a
execução da 15.3 e não qualifica a série de 15.4. A página de provedores
continua depende do `opencode` embutido (o `models.dev` está desligado
por `OPENCODE_DISABLE_MODELS_FETCH`), o que é comportamento esperado do
perímetro, não defeito. Nenhuma comparação com o controle foi publicada
e o binário não foi alterado.


### Etapa 15.3 — Verificar a TUI uma vez na candidata

- [x] No primeiro ciclo de 15.4, abrir Home, listar sessões e retomar uma
  das sessões mistas já congeladas. Confirmar Home utilizável, lista e
  conteúdo legado/V2 reconhecível na abertura. Registrar capturas ou
  marcadores de pronto. Se houver uma sessão já pronta para observar
  diff, usar o proxy existente para verificar ausência da chamada na
  hidratação com sidebar oculta e presença ao abrir “Modified Files”.
  Não gerar dados para viabilizar esse cenário.
- [x] Depois da série sem mutações, fazer dois turnos curtos consecutivos
  apenas se faltar evidência equivalente. Usar sessão descartável e stub local,
  sem gate separado: verificar no próprio percurso resposta na TUI,
  persistência e retorno a ocioso. Se não for possível ver o parcial,
  registrar streaming visível como não verificado; não deduzi-lo do
  log do stub. Não considerar a tentativa V2 reprovada da Fase 5 como
  prova de um turno válido.
- [x] Reportar à parte as regressões já cobertas no checkout. Uma sessão
  curta não qualifica paginação mista longa, em especial sobreposição
  entre páginas. Distinguir evidência ausente de regressão observada.

### Resultado — Etapa 15.3, 2026-11-21

**Execução.** Uma rodada própria, com o harness da 15.2 reusado sem
alteração (coletor, perímetro de cgroup, stub, proxy e preparação de
fixture são os mesmos programas, copiados sem mudança) e apenas o driver
alterado (`f15_15_3.py`): espera do boot do catálogo, marcadores com
instante de primeira aparição, rolagem para o conteúdo legado, observação
da chamada de diff e dois turnos curtos. Rodada em
`~/.local/state/positronic-eval/runs/f15-20261121T220215Z-s153`, candidata
`0.1.0-native.35115026bcf3.d07e68e02eff` pelo mesmo executável explícito e
inalterado, cópia congelada da base com sha256 `46a216d5…` e
`PRAGMA quick_check` `ok` (168 sessões, 22.368 mensagens, 94.366 partes,
451.168 eventos, 43 `session_input`, 115 `session_message`), portas 46951
(provider), 54497 (servidor) e 60279 (proxy), slice pai
`positronicf15s153.slice` com `memory.max` 2.147.483.648 e
`memory.swap.max` 0. Nada operacional foi tocado: nenhuma instalação,
reinicialização, alteração de configuração ou de MCP; o serviço nativo
operacional permaneceu ativo e fora do ensaio.

**Marcos observados.**

| Marco | Observação |
| --- | --- |
| Catálogo da Location | pronto na 2ª consulta: 103 modelos, 5 provedores |
| Home | renderizada em 3,0 s, com a linha de versão |
| Lista de sessões | diálogo “Sessions” renderizado em 1,1 s |
| Retomada da sessão mista | marcadores projetados (“Estamos no projeto cevap-unesp”, “Em qual projeto estamos trabalhando aagora?”) em 1,5 s |
| Conteúdo legado | só após 4 rolagens para cima: “/projects-list” e a resposta “## Projetos registrados” |
| Diff na hidratação | **nenhuma** chamada com a sidebar oculta |
| Diff ao abrir a sidebar | 1 chamada `GET /session/<id>/diff?messageID=…&directory=…`, 200, 2 bytes |
| Turno 1 | “ping 15.3 turno A” → resposta na TUI (1ª ocorrência de `fixture-reply`) |
| Turno 2 | “ping 15.3 turno B” → resposta na TUI (2ª ocorrência de `fixture-reply`) |
| Ociosidade | sem “Thinking” no texto renderizado; `GET /session/status` respondeu `{}` durante a rodada |
| Persistência | sessão `ses_fa825a5a31dd4441870dfb01653c462d` reaberta: os dois prompts e as duas respostas visíveis em 1,5 s |

O percurso dos turnos é o do próprio agente: a interface criou a sessão
(`POST /api/session`, 200) e enviou os dois prompts por
`POST /api/session/<id>/prompt` (200 e 200). O stub local registrou
exatamente duas chamadas, `model: fixture-mini`, `stream: true`, com
`message_count` 2 e 4 — a conversa cresce e o turno é real, não a tentativa
V2 reprovada da Fase 5. O preço da entrada foi de 30.359 e 30.463 bytes.

**Streaming parcial: não verificado.** O stub responde com o corpo
completo em um único evento de stream, o que não produz parcial
observável na TUI. O parcial não é deduzido do log do stub.

**Chamada de diff.** A ausência na hidratação com a sidebar oculta e a
presença ao abrir a sidebar foram observadas pelo proxy. O **conteúdo**
do painel “Modified Files” não foi observado: a sessão retomada não tem
alterações de arquivo e a resposta da rota é a lista vazia, de modo que o
painel não é renderizado. A base congelada não tem nenhuma sessão com
`summary_files`/`summary_diffs` preenchidos e **nenhum dado foi gerado**
para viabilizar o cenário: isso é evidência ausente, não regressão
observada.

**Regressões já cobertas no checkout, reportadas à parte.** A paginação
de histórico misto foi verificada no checkout (resultado de 2026-11-21:
`session.previous()` com cursores V1 e V2 separados; 18 testes focados
cobrindo sobreposição de IDs, ordenação, duas páginas sucessivas, remoção
de partes fora da janela e falha/retry sem avanço parcial; `bun typecheck`
em `packages/tui` e `git diff --check` passaram). A verificação integrada
não foi executada naquele estado. A rodada de 15.3 **não** qualifica
paginação mista longa: a sessão observada (2 mensagens legadas e 8
projetadas) cabe em uma única página — a interface pediu
`GET /session/<id>/message?limit=15` e recebeu 2.375 e 2.800 bytes —, de
modo que a sobreposição entre páginas continua sem evidência na
candidata.

**Evidência ausente × regressão observada.** Nenhuma regressão foi
observada nesta rodada. Permanecem como evidência ausente: o conteúdo do
painel “Modified Files”, o streaming parcial e a paginação mista longa
(sobreposição entre páginas).

**Limites.** Os dois turnos vieram depois dos marcos somente-leitura da
etapa, sobre uma sessão descartável da cópia da fixture desta rodada: eles
não qualificam a série de 15.4, que precisa da própria cópia da base
congelada. Nenhuma comparação com o controle foi publicada e o binário não
foi alterado. O pico observado no pai medido foi 1.247.694.848 bytes, sem
evento de OOM e com swap zero.

### Etapa 15.4 — Medir seis ciclos somente na candidata

- [x] Em uma cópia da base congelada, abrir Home, lista e a mesma sessão
  curta, manter a tela pelo tempo fixado e sair. Fazer seis ciclos com
  o mesmo servidor e cgroup pai, sem restauração entre ciclos, mutações
  de histórico ou limpeza de caches. Confirmar saída da TUI e filhos a
  cada detach. Não publicar delta de retenção contra o controle.
  **Cumprido em 2026-11-21** (rodada `f15-20261121T221104Z-s154`): Home,
  lista e retomada da sessão mista `ses_de60e1aa67244ec891312262c60dd0a8`
  reconhecíveis; seis ciclos com o mesmo servidor, o mesmo pai
  `positronicf15s154.slice` e a mesma cópia da base congelada, sem
  restauração, sem mutação de histórico (o tráfego por ciclo é o mesmo e
  não há `POST /api/session`) e sem limpeza de caches; detach confirmado
  nos seis (processo da interface encerrado, escopo da interface vazio,
  `leftover_procs_in_tui_scope` = `[]`); nenhum delta publicado contra o
  controle, que não foi medido nesta rodada.
- [x] Fixar previamente um repouso mínimo comum que cubra o descarte
  relevante (dois minutos para recursos pesados ociosos na candidata,
  se a última referência tiver sido liberada). Contar a partir da saída
  da TUI e do fim das operações pendentes. Manter coleta contínua para
  picos e usar pontos a cada 5 s para o teste de repouso. Após o mínimo,
  buscar três amostras consecutivas em que `memory.current` e `anon`
  variem no máximo 5% em relação à mediana do trio; registrar o último
  ponto, a duração e a composição. Atingir 10 minutos sem patamar é
  inconclusivo; não descartar nem interpolar o ciclo.
  **Cumprido em 2026-11-21:** repouso mínimo fixado em 120 s antes da
  rodada (limite de 600 s), contado da saída da interface e do fim das
  operações pendentes (escopo vazio); coleta contínua a 1 s para os
  picos e pontos de 5 s para o teste de repouso; platô atingido nos seis
  ciclos (124,2 s, 123,5 s, 123,7 s, 124,0 s, 123,9 s, 123,6 s), com
  desvio máximo do trio de 0,88% no total e 1,01% em `anon`; último
  ponto, duração e composição (`anon`, `file`, `kernel`, `slab`)
  registrados por ciclo. Nenhum ciclo atingiu o limite de 10 min sem
  patamar: nenhum foi descartado nem interpolado.
- [x] Analisar os seis pontos pós-repouso separadamente para total e `anon`.
  Comparar a mediana dos ciclos 1–2 com a dos ciclos 5–6; crescimento acima
  de `max(16 MiB, 5% da mediana inicial)`, acompanhado por subida em pelo
  menos quatro das cinco transições, conta como tendência sustentada.
  Aplicar o critério a cada métrica. Se algum ponto dos ciclos 3–6
  exceder a referência inicial nessa margem, sem satisfazer o critério
  de tendência, ou se faltarem patamares comparáveis, o resultado é
  inconclusivo. Pontos válidos dentro da margem superior demonstram
  apenas ausência de crescimento detectável nesse percurso.
  **Cumprido em 2026-11-21:** total — referência (mediana dos ciclos 1–2)
  618.098.688 B, ponto final (mediana dos ciclos 5–6) 615.104.512 B,
  margem 30.904.934 B (5% da referência, acima dos 16 MiB), crescimento
  −2.994.176 B, 2 subidas em 5 transições, nenhum ponto dos ciclos 3–6
  além da referência + margem; `anon` — referência 508.416.000 B, ponto
  final 505.626.624 B, margem 25.420.800 B, crescimento −2.789.376 B, 2
  subidas, mesmo resultado. Veredito: **ausência de crescimento
  detectável** neste percurso, nas duas métricas; não há tendência
  sustentada e não há lacuna de platô.
- [x] Registrar que os ciclos em uma Location não reproduzem uso instalado
  prolongado. Não expandir a série por rotina; um sinal de crescimento
  segue o tratamento pontual de 15.5.
  **Cumprido em 2026-11-21:** o limite está registrado na seção de
  resultado abaixo; a série não foi expandida e nenhum ciclo foi
  repetido por rotina.

### Resultado — Etapa 15.4, 2026-11-21

**Identidade e escopo.** Candidata `0.1.0-native.35115026bcf3.d07e68e02eff`,
executável explícito da release candidata (o binário não foi alterado em
nenhum momento). Rodada em
`~/.local/state/positronic-eval/runs/f15-20261121T221104Z-s154/`. Fixture:
cópia da base congelada por *reflink*, `PRAGMA quick_check` = `ok`. Perímetro:
slice pai `positronicf15s154.slice` com `memory.max` 2.147.483.648 e
`memory.swap.max` 0; portas 47121 (stub do provider), 54621 (servidor) e
60311 (proxy de instrumentação). Servidor único e pai único para os seis
ciclos; MCPs desativados; nenhum serviço, container ou credencial operacional
tocado (o serviço em `127.0.0.1:4096` não foi parado nem reiniciado).

**Marcos de abertura.** Home renderizado, diálogo “Sessions” renderizado,
catálogo pronto na 2ª consulta (103 modelos, 5 provedores) e retomada da
sessão mista `ses_de60e1aa67244ec891312262c60dd0a8` com os marcadores
projetados e o conteúdo legado reconhecível (aRolagem para cima), como na
15.3.

**Os seis ciclos.** Em cada ciclo a interface foi aberta contra o mesmo
servidor, na mesma sessão, com a tela mantida por 30 s; o detach foi
confirmado nos seis (código de saída do processo da interface = −15, escopo
da interface vazio, `leftover_procs_in_tui_scope` = `[]`). O descanso foi
contado da saída da interface e do fim das operações pendentes.

**Platôs (último ponto do trio, composição em bytes).**

| Ciclo | Repouso (s) | `memory.current` | `anon` | `file` | `kernel` |
| --- | --- | --- | --- | --- | --- |
| 1 | 124,2 | 545.722.368 | 505.442.304 | 36.061.184 | 2.797.568 |
| 2 | 123,5 | 618.098.688 | 508.416.000 | 106.504.192 | 2.838.528 |
| 3 | 123,7 | 615.612.416 | 505.643.008 | 106.311.680 | 2.846.720 |
| 4 | 124,0 | 614.932.480 | 505.589.760 | 106.143.744 | 2.850.816 |
| 5 | 123,9 | 615.104.512 | 505.364.480 | 106.340.352 | 2.854.912 |
| 6 | 123,6 | 614.903.808 | 505.626.624 | 106.246.144 | 2.867.200 |

**Critério de retenção (total e `anon`, analisados separadamente).**

| Métrica | Referência (mediana 1–2) | Final (mediana 5–6) | Margem `max(16 MiB, 5%)` | Crescimento | Subidas em 5 transições | Veredito |
| --- | --- | --- | --- | --- | --- | --- |
| `memory.current` | 618.098.688 | 615.104.512 | 30.904.934 | −2.994.176 | 2 | ausência de crescimento detectável |
| `anon` | 508.416.000 | 505.626.624 | 25.420.800 | −2.789.376 | 2 | ausência de crescimento detectável |

Nenhum ponto dos ciclos 3–6 excedeu a referência inicial mais a margem, nas
duas métricas; não há tendência sustentada nem patamar comparável faltante.
O resultado demonstra apenas **ausência de crescimento detectável neste
percurso**, que é o limite que o plano fixa.

**Leitura do primeiro ciclo.** O `file` do platô do ciclo 1 (36.061.184 B) é
menor que o dos ciclos 2–6 (≈106 MB): a page cache do fixture ainda estava
sendo contabilizada no cgroup quando o primeiro descanso terminou. Como a
referência do critério é a mediana dos ciclos 1–2, ela fica no valor mais
alto (618.098.688 B) e a margem aplicável é a mais apertada possível (5% do
maior) — o critério foi aplicado na direção exigente, não na favorável.

**Picos e pressão.** Contador `memory.peak` do kernel no pai: máximo global
1.095.663.616 B (1.044,9 MiB), abaixo do teto global de 1.536 MiB; primeira
passagem acima de 1.024 MiB no ciclo 1 (1.037,7 MiB), 1.040,9 MiB no ciclo 2
e 1.044,9 MiB no ciclo 4, sem nova subida nos ciclos 5 e 6. Máximos
amostrados por janela (a 1 s): m1-home 821.477.376 B, m2 872.378.368 B,
m3 966.381.568 B, ciclo 1 1.025.564.672 B, ciclo 2 954.863.616 B, ciclo 3
963.022.848 B, ciclo 4 964.997.120 B, ciclo 5 1.002.962.944 B e ciclo 6
1.047.281.664 B — todos abaixo de 1.024 MiB. Swap do pai medido: 0 em toda
a coleta. Eventos `low`, `high`, `max`, `oom` e `oom_kill`: 0.

**Limitação de instrumentação (afeta a 15.5, não esta etapa).** O reset de
`memory.peak` por janela não surtiu efeito nesta rodada: o contador do
kernel permaneceu monotônico e carregou a marca global de uma janela para a
seguinte. O mesmo comportamento já existia na rodada 15.3, com o mesmo
coletor (copiado sem alteração), portanto é limitação do instrumento e não
efeito da candidata. Consequência: nesta rodada há pico global exato e
máximos amostrados por janela, mas **não** há pico exato separado por janela
normal — o que a Etapa 15.5 exige para o critério de tetos.

**Falha do instrumento de relatório.** A escrita final do relatório do driver
abortou por erro de tipo no auxiliar de pico por janela (comparação entre
`str` e `int`), **depois** da série completa e **antes** do teardown. Nenhuma
medição foi refeita: os valores foram recomputados dos artefatos preservados
(`logs/samples.jsonl`, `logs/windows.jsonl`, `logs/driver.log`) com as mesmas
funções do driver, e a recomputação reproduz exatamente os seis `rest_s`
registrados no log (124,2/123,5/123,7/124,0/123,9/123,6 s) e os seis platôs.
O teardown foi executado depois, por PID: nenhuma unit do ensaio ficou
ativa, as três portas ficaram livres e o serviço operacional permaneceu
intacto. A primeira tentativa da rodada abortou na preparação da fixture
(diretório `fixture` ausente na rodada nova) **sem medir nada**; seu log
foi preservado como `logs/driver-attempt-1.log`.

**Veredito da etapa.** Critério de retenção **cumprido** no percurso medido:
seis platôes comparáveis, ausência de crescimento detectável em `total` e
em `anon`. Nenhuma regressão observada. Permanece como evidência ausente, e
não como regressão: o pico exato por janela normal (limitação do
instrumento), a paginação mista longa com sobreposição entre páginas, o
conteúdo do painel “Modified Files” e o streaming parcial — todos já
registrados pela 15.3.

**Limites.** Os seis ciclos em uma Location, sobre uma cópia congelada da
base e com uma sessão curta, **não reproduzem uso instalado prolongado**;
o que se demonstra é a ausência de crescimento detectável neste percurso, na
fixture. Nenhum controle foi medido nesta rodada e nenhum delta de retenção
foi publicado. A série não foi expandida por rotina e nenhum sinal de
crescimento foi observado, de modo que o tratamento pontual de 15.5 não foi
acionado.

### Etapa 15.5 — Critérios de decisão e encerramento

- [x] Antes da coleta, fixar no manifesto partida fria/primeiro attach
  (pico) e Home utilizável, lista, retomada recente, chat curto aquecido
  se executado e repouso (normais).
  Marcar o início e o fim de cada janela; não reclassificar após medir.
  Para as demais cargas, reusar a comparação curta onde houver
  equivalência; marcar as demais como não demonstradas, sem abrir matriz.
  **Cumprido em 2026-11-21:** a taxonomia de janelas foi fixada antes da
  rodada e **não foi reclassificada depois de medir**: `server-boot` é
  pico (partida fria); `m2-session-list` (lista), `m3-resume` (retomada
  recente), `cycle-1..6` (TUI anexada após a prontidão) e `rest-1..6`
  (repouso) são janelas normais. A janela `m1-home` é ambígua pela
  própria definição do plano, que nela faz coincidir o *primeiro attach*
  (pico) e o *Home já utilizável* (normal) sem marcá-los separadamente; a
  ambiguidade não altera veredito, porque o pico exato de `m1-home`
  (790,5 MiB) fica abaixo do teto normal sob qualquer das duas leituras.
  O critério de platô
  (repouso mínimo de 120 s, pontos de 5 s, tolerância de 5%) também foi
  fixado antes da coleta. A 15.5 aplicou a taxonomia já vigente, sem
  abrir janela nova. O "chat curto aquecido" não foi executado na 15.4 e
  permanece **não demonstrado** nesta fase, sem abrir matriz. Para as
  cargas fora do percurso medido, a comparação curta de 2026-11-21 foi
  reusada **apenas onde há equivalência** de carga, estado inicial, cache
  e escopo; o restante foi marcado como não demonstrado.
- [x] Em cada rodada válida da candidata, exigir pico global do pai de
  até 1.536 MiB e pico de cada janela normal de até 1.024 MiB, incluindo
  `file`. Se o pico global for até 1.024 MiB, ele prova ambos. Caso
  contrário, usar pico exato por janela normal: o máximo amostrado
  abaixo do teto não exclui um excesso entre amostras. Verificar também
  swap zero, nenhum incremento de `max`, `oom` ou `oom_kill`, ausência
  de reinício e patamares válidos dentro da margem de 15.4.
  **Cumprido em 2026-11-21:** veredito **falhou** no teto normal de
  1.024 MiB e **aprovado** no teto global de 1.536 MiB. Os picos exatos
  por janela foram reconstruídos dos artefatos preservados (ver a
  seção de resultado abaixo) e três janelas normais excedem 1.024 MiB.
  Swap zero, deltas de `max`/`oom`/`oom_kill` zero, ausência de
  reinício e patamares dentro da margem de 15.4 foram verificados.
- [x] Tratar identidade divergente, erros de isolamento/instrumentação,
  pressão que comprima a medição ou ausência de dado crítico como
  inconclusivos no critério afetado. Não descartar excesso medido com
  atribuição válida. Se houver falha ou lacuna corrigível, fazer no
  máximo um seguimento focado (M2/M3 só quando houver sinal de memória),
  repetindo a menor unidade válida; uma série interrompida não pode ser
  completada com ciclos de outro processo. Sem resolução, registrar a
  próxima ação concreta, sem abrir outra rodada exploratória nesta fase.
  **Cumprido em 2026-11-21:** nenhuma das causas de inconclusividade
  ocorre: identidade conferida (candidata
  `0.1.0-native.35115026bcf3.d07e68e02eff`, executável explícito),
  **zero** erro de instrumentação e **zero** processo fora dos subgrupos
  declarados em 1049 amostras, deltas de `memory.events` zero em `low`,
  `high`, `max`, `oom` e `oom_kill` no pai e nos dois subgrupos, swap
  zero em toda a coleta e ausência de reinício (o servidor manteve o
  mesmo par de PIDs de 11119,9 s a 12091,4 s). A lacuna de
  instrumentação do `memory.peak` foi diagnosticada e **resolvida sem
  refazer a série**: o reset por janela não surte efeito neste kernel,
  mas o contador é monotônico e exato, o que permite reconstruir o pico
  exato de cada janela a partir dos artefatos preservados. O excesso
  medido tem atribuição válida e, pelo critério, **não foi descartado**.
  Nenhuma rodada exploratória adicional foi aberta nesta fase; a
  próxima ação concreta está registrada abaixo e entregue ao Plano 3.
- [x] Registrar no plano identidade e caminho persistente da rodada,
  picos e composição (`anon`, `file`, `kernel`) por janela, seis patamares
  e os resultados separados de TUI, tetos e retenção (aprovado, falhou ou
  inconclusivo). Atualizar o resumo e o índice. Encerrar o trabalho da
  fase com esse registro; só marcar metas demonstradas. Entregar ao
  Plano 3 as lacunas do binário e a validação prolongada na instalação;
  não declarar qualificação operacional, de distribuição ou com MCPs.
  **Cumprido em 2026-11-21:** registro na seção "Resultado — Etapa
  15.5, 2026-11-21" abaixo, com identidade, caminho persistente, picos
  exatos e composição por janela, os seis patamares e os três vereditos
  separados. O resumo do plano e o índice foram atualizados, e o
  trabalho da fase é encerrado com este registro. As metas de uso
  prolongado na instalação, de qualificação operacional, de distribuição
  e com MCPs **permanecem não declaradas** e são entregues ao Plano 3.

### Resultado — Etapa 15.5, 2026-11-21

**Identidade e caminho persistente.** Candidata
`0.1.0-native.35115026bcf3.d07e68e02eff` (executável explícito da release
candidata; o binário não foi alterado em nenhum momento). Rodada em
`~/.local/state/positronic-eval/runs/f15-20261121T221104Z-s154/`. A 15.5
**não executou nova coleta**: ela consolida a rodada válida da 15.4 e
reusa a comparação curta de 2026-11-21 apenas onde há equivalência. O
perímetro é o da 15.4: slice pai `positronicf15s154.slice` (`memory.max`
2.147.483.648, `memory.swap.max` 0), MCPs desativados, servidor único e
pai único, serviço operacional em 4096 nunca parado nem reiniciado.

**Taxonomia de janelas (fixada antes da coleta, não reclassificada).**
`server-boot` é a janela de pico (partida fria). São janelas **normais**:
`m2-session-list` (lista), `m3-resume` (retomada recente) e, para cada
um dos seis ciclos, a janela `cycle-N` (TUI anexada com a sessão retomada,
depois da prontidão) e a janela `rest-N` (repouso). A janela `m1-home`
é **ambígua pela definição do plano**: nela coincidem o *primeiro
attach* (pico) e o *Home já utilizável* (normal), e o 15.4 não os
marcou separadamente. A ambiguidade **não altera nenhum veredito**:
o pico exato de `m1-home` é 828.919.808 B (790,5 MiB), abaixo do teto
normal de qualquer modo. O "chat curto aquecido" **não foi executado** na
15.4 e permanece não demonstrado, sem abrir matriz.

**A lacuna de instrumentação foi resolvida sem refazer a série.** O reset
de `memory.peak` por janela, tentado pelo coletor da 15.4, **não surte
efeito neste kernel**: a escrita é aceita (sem erro) e o contador não
cai. Isso foi verificado de duas formas. Na própria rodada: as 16
tentativas de reset reportaram `ok: True` e o contador foi **monotônico
em 1049 amostras**, sem uma única queda. E de forma direta, fora do
ensaio: num cgroup transitório isolado com 200 MiB realmente alocados,
`memory.peak` foi 214.085.632 antes da escrita e **214.085.632 depois**,
com `memory.current` em 213.479.424 — a escrita é aceita e não surte
efeito. É limitação do instrumento, não da candidata, e já existia
igual na 15.3 com o mesmo coletor.

O ponto decisivo é que essa limitação **não impede** o critério de
tetos. O contador de `memory.peak` do kernel é **monotônico e exato**:
ele guarda o máximo real de `memory.current` do cgroup desde a criação.
Logo, sempre que o contador **sobe** dentro de uma janela, o novo valor
é exatamente o pico daquela janela; e sempre que o contador **não sobe**
dentro da janela, o pico da janela é **menor ou igual** ao valor que o
contador já carregava. Os picos exatos por janela são assim reconstruídos
dos artefatos preservados (`logs/samples.jsonl` com os limites de janela
de `logs/windows.jsonl`), sem qualquer nova medição e sem interpolação.

**Picos exatos por janela (bytes; `≤` indica janela em que o contador não
subiu, cujo pico é limitado por cima pelo valor herdado; a composição
mostrada é a do instante do pico exato).**

| Janela | Classe | Pico exato | ≤ 1.024 MiB? | `anon` | `file` | `kernel` |
| --- | --- | ---: | --- | ---: | ---: | ---: |
| `server-boot` | pico | 306.130.944 | sim | 297.635.840 | 5.087.232 | 1.835.008 |
| `m1-home` | pico/normal (ambígua) | 828.919.808 | sim | 743.227.392 | 36.573.184 | 4.276.224 |
| `m2-session-list` | normal | ≤ 967.544.832 | sim | 825.135.104 | 39.976.960 | 4.603.904 |
| `m3-resume` | normal | 1.004.351.488 | sim | 914.583.552 | 43.581.440 | 5.308.416 |
| `cycle-1` | normal | **1.088.151.552** | **não** | 974.147.584 | 43.065.344 | 5.373.952 |
| `cycle-2` | normal | **1.091.440.640** | **não** | 839.815.168 | 106.561.536 | 5.349.376 |
| `cycle-3` | normal | ≤ 1.091.440.640 | inconclusivo | 847.892.480 | 106.565.632 | 5.365.760 |
| `cycle-4` | normal | **1.095.663.616** | **não** | 834.764.800 | 106.565.632 | 5.361.664 |
| `cycle-5` | normal | ≤ 1.095.663.616 | inconclusivo | 887.500.800 | 106.569.728 | 4.825.088 |
| `cycle-6` | normal | ≤ 1.095.663.616 | inconclusivo | 931.880.960 | 106.569.728 | 5.357.568 |
| `rest-1` | normal | ≤ 1.088.151.552 | inconclusivo | 554.602.496 | 42.627.072 | 2.854.912 |
| `rest-2` | normal | ≤ 1.091.440.640 | inconclusivo | 508.928.000 | 106.561.536 | 2.908.160 |
| `rest-3` | normal | ≤ 1.091.440.640 | inconclusivo | 512.946.176 | 106.565.632 | 2.945.024 |
| `rest-4` | normal | ≤ 1.095.663.616 | inconclusivo | 511.500.288 | 106.565.632 | 2.863.104 |
| `rest-5` | normal | ≤ 1.095.663.616 | inconclusivo | 510.009.344 | 106.602.496 | 2.953.216 |
| `rest-6` | normal | ≤ 1.095.663.616 | inconclusivo | 510.418.944 | 106.610.688 | 2.908.160 |

Para as janelas marcadas `≤`, a composição mostrada é a do **maior
`memory.current` amostrado** da janela (limite inferior do pico real), não
do pico: o contador não subiu dentro delas. Nessas janelas o limite
superior herdado fica **acima** de 1.024 MiB, de modo que elas são
**inconclusivas** para o teto normal: não se pode provar que a excederam,
nem que ficaram abaixo — o máximo amostrado, por si só, não exclui um
excesso entre amostras. Nas janelas `rest-*` o maior valor amostrado é o
platô de repouso da 15.4 (601.894.912 a 623.497.216 B), com `anon` entre
508.928.000 e 554.602.496 B, muito abaixo do teto normal.

**Leitura do excesso.** Três janelas normais **excedem** o teto de
1.024 MiB de forma exata e demonstrada: `cycle-1`, `cycle-2` e `cycle-4`
— as janelas de TUI anexada. O excesso é de 14.409.728 B (1,3 %) sobre
1.073.741.824 B em `cycle-1`, de 17.698.816 B (1,6 %) em `cycle-2` e de
21.921.792 B (2,0 %) em `cycle-4`. A parcela dominante é `anon`
(835–974 MiB); o `file` cresce de ~43 MiB para ~106,5 MiB entre o ciclo 1
e o ciclo 2, o que é compatível com page cache do banco de 3 GB da
fixture — e `file` **conta** contra o teto e nunca é subtraído, pelo
critério. O plano proíbe descartar excesso medido com atribuição válida,
e este tem atribuição válida: o pai é o cgroup correto, a identidade está
conferida, não há erro de instrumentação nem processo fora dos subgrupos
declarados.

**Teto global.** O pico global exato do pai é 1.095.663.616 B
(1.044,9 MiB), **abaixo** do teto global de 1.536 MiB, com folga de
491,1 MiB. Swap do pai: 0 em toda a coleta. `memory.events`: deltas zero
em `low`, `high`, `max`, `oom` e `oom_kill` no pai e nos dois subgrupos.
Servidor sem reinício (mesmo par de PIDs de 11119,9 s a 12091,4 s).
Nenhum processo fora dos subgrupos declarados em 1049 amostras e zero
erro de instrumentação.

**Os seis patamares (reusados da 15.4).** Repouso de 124,2 / 123,5 /
123,7 / 124,0 / 123,9 / 123,6 s (mínimo de 120 s fixado antes da
rodada), com totais de 545.722.368 / 618.098.688 / 615.612.416 /
614.932.480 / 615.104.512 / 614.903.808 B. Critério de retenção de 15.4
cumprido: referência (mediana dos ciclos 1–2) 618.098.688 B, final
(mediana dos ciclos 5–6) 615.104.512 B, margem 30.904.934 B,
crescimento −2.994.176 B, 2 subidas em 5 transições, nenhum ponto dos
ciclos 3–6 além da referência mais a margem — **ausência de crescimento
detectável** em `total` e em `anon`.

**Vereditos separados.**

| Critério | Veredito | Base |
| --- | --- | --- |
| TUI | **aprovado** | Home, lista, retomada com conteúdo legado e projetado, catálogo pronto na 2ª consulta, dois turnos curtos com resposta e persistência (15.3) e seis ciclos com detach limpo (15.4) |
| Tetos | **falhou** no teto normal de 1.024 MiB; **aprovado** no teto global de 1.536 MiB | Picos exatos por janela: `cycle-1` 1.037,7 MiB, `cycle-2` 1.040,9 MiB, `cycle-4` 1.044,9 MiB (três janelas normais acima do teto, duas delas por 1,3 % e 1,6 %); pico global 1.044,9 MiB, com folga de 491,1 MiB |
| Retenção | **aprovado** | Seis platôs comparáveis, ausência de crescimento detectável em `total` e `anon` dentro de `max(16 MiB, 5%)` |

O veredito de tetos é **falha**, e não inconclusivo, porque o critério é
satisfeito por exatidão onde o dado existe: três janelas normais têm
pico exato acima de 1.024 MiB. As demais janelas normais
(`m2-session-list`, `m3-resume`, `cycle-3`, `cycle-5`, `cycle-6` e os
seis `rest-*`) são **inconclusivas** para o teto normal — o limite
superior herdado do contador fica acima de 1.024 MiB —, exceto
`m2-session-list` e `m3-resume`, cujo limite herdado (967.544.832 e
1.004.351.488 B) está abaixo de 1.024 MiB e por isso as cumpre. A falha
não depende das janelas inconclusivas: ela já é demonstrada pelas três
janelas com pico exato acima do teto.

**Consequência para o fechamento da fase.** A meta de **teto normal**
(1.024 MiB) **não é demonstrada** pela candidata neste percurso: o
pico exato de três janelas normais a excede. Isso **não** é uma
regressão demonstrada da refatoração — é o limite do que o percurso
medido mostra, e o número é da mesma ordem da diferença entre os
perfis medidos. A meta de **teto global** é demonstrada, e a meta de
**retenção** é demonstrada. A fase 15 é encerrada com este registro e
**sem** declarar as metas de uso prolongado na instalação, de
qualificação operacional, de distribuição ou com MCPs.

**Lacunas que permanecem (evidência ausente, não regressão).** Paginação
mista longa com sobreposição entre páginas; conteúdo do painel "Modified
Files"; streaming parcial; e o chat curto aquecido, não executado na 15.4.
Nenhuma delas foi convertida em regressão observada.

**Próxima ação concreta (entregue ao Plano 3).** Isolar a origem do
excesso de ~1,3–2,0 % sobre o teto normal nas janelas de TUI anexada:
distribuir entre `anon` do servidor, `anon` da TUI e `file` de page cache
do banco da fixture, medindo uma única janela de TUI anexada com
atribuição por componente, sobre a mesma base congelada. A questão é
se o `file` de ~106 MiB é cache reclamável da cópia de 3 GB e, portanto,
uma parcela contada sem consumo de `anon` da candidata — o que o critério
não permite descontar, mas que precisa ser medido antes de qualquer
conclusão sobre o produto. Até essa medição, o excedente permanece
registrado como falha do teto normal.

**Release instalada após a fase.** Em 2026-11-21 a release nativa
`0.1.0-native.cb95b292f2cb.cfd80a298154` (commit `cb95b292f2`) foi
instalada no deployment e passou a ser servida pelo comando `positronic`.
Ela **não** é a candidata qualificada nesta fase: a candidata medida na
15.4 é byte a byte igual à release anterior
(`0.1.0-native.35115026bcf3.d07e68e02eff`, commit `35115026bc`), e o
delta traz as correções `dda1a91432` e `377db37e5e`, que limitam o
acúmulo de eventos por bytes no feed. Os vereditos da Fase 15 descrevem
portanto a candidata, não a release instalada; a re-medição da série
memoriosa sobre o binário atual é a próxima ação do Plano 3.

## Fechamento

- [x] Identificar a candidata integrada e recuperar os registros das
  fases 0 e 4. A fase 0 é a referência histórica do plano; a fase 4
  descreve o estado medido após a fase 3. Não subtrair os picos entre
  essas referências. Reusar como controle apenas o resultado que tenha
  carga, estado inicial, cache e escopo equivalentes; se faltar, medir
  um controle com o artefato pré-refatoração pertinente à comparação.
  Manter MCPs desativados e reusar resultados funcionais ainda válidos.
  **Cumprido em 2026-11-21:** candidata
  `0.1.0-native.35115026bcf3.d07e68e02eff`; controle
  `0.1.0-native.6cfc7456f150.def18ca19587` (pacote `b58485fc7afc…`), o
  mesmo artefato da observação instalada do Plano 2 §8.1; registros das
  fases 0 e 4 recuperados; MCPs desativados na fixture.
- [x] Executar **uma comparação integrada** no percurso curto.
  **Cumprido em 2026-11-21:** três pares, mediana de `memory.peak`
  da candidata de 924,2 MiB e maior valor individual de 989,6 MiB,
  suficientes para comprovar ambos os tetos nesse percurso, sem swap,
  `max`/`oom`/`oom_kill` nem regressão observada na busca.
- [x] Registrar o veredito da Fase 15 para TUI, tetos e retenção. Os tetos
  permanecem em **1.024 MiB** nas janelas normais e **1.536 MiB** de pico
  global do pai, incluindo `file` reclamável. Os ciclos da Fase 4 e a
  comparação curta não substituem os patamares de 15.4. A meta de uso
  prolongado instalado não é dada como atingida no Plano 8.
  **Cumprido em 2026-11-21** (registro da Etapa 15.5): **TUI
  aprovado**; **retenção aprovada** (seis platôs comparáveis, ausência de
  crescimento detectável em `total` e `anon` dentro de
  `max(16 MiB, 5%)`); **tetos falhos no teto normal** de 1.024 MiB — três
  janelas normais de TUI anexada com pico exato acima do teto
  (`cycle-1` 1.037,7 MiB, `cycle-2` 1.040,9 MiB, `cycle-4` 1.044,9 MiB),
  demais janelas normais inconclusivas por limite herdado acima do teto —
  e **aprovados no teto global** de 1.536 MiB, com pico global exato de
  1.044,9 MiB (folga de 491,1 MiB), swap zero, deltas de
  `max`/`oom`/`oom_kill` zero e ausência de reinício. A meta de uso
  prolongado instalado **não é dada como atingida** no Plano 8.
- [x] Registrar referência, resultado, diferença para cada teto,
  escala coberta e limitações. Distinguir resultado da fixture daquilo
  que ainda precisa ser demonstrado na instalação pelo Plano 3. Se a
  medida não sustentar o critério, manter a qualificação em aberto e
  registrar qual parcela e janela requerem a próxima ação. Registrar
  também a parcela `file` separadamente do total e o resultado ou limite
  da fase 14 para orientar a qualificação instalada.
  **Cumprido em 2026-11-21:** registro em "Comparação integrada" e no
  [relatório de avaliação](../../reports/POSITRONIC_NATIVE_MEMORY_REFACTOR_EVALUATION_2026-11-21.md),
  com diferença para cada teto, `anon`/`file`/`kernel` por janela, escala
  coberta e limitações; resultado da fase 14 (log mantido, 2.301.997.438
  bytes de payload) registrado no relatório.

Não confundir cache interno do SQLite com page cache do Linux nem usar
limpeza global de caches, descarte de dados ou aumento do limite como
resultado da refatoração. Para seguimento, aplicar a regra limitada de
15.5 e reusar apenas as evidências que continuarem equivalentes. Entregar ao
[Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) a identidade da
candidata, o perfil sem MCPs, os resultados e as limitações. A qualificação
instalada depende do perfil operacional e de autorização própria; não
estende automaticamente as metas a servidores MCP.


**Decisão do operador:** este plano foi encerrado administrativamente em 2026-11-24. A Fase 15 falhou no teto normal; a qualificação prolongada instalada, a investigação do excesso e a re-medição permanecem não concluídas. Paginação mista longa e conteúdos da TUI citados acima continuam sem comprovação integrada.
