# Plano 10: Agent Stats (`/agent-stats`)

> **Encerramento administrativo — 2026-11-24:** encerrado por decisão explícita do operador Bill Kopp. Este registro arquivado preserva resultados, critérios não atendidos e limites; o encerramento não afirma conclusão técnica nem qualificação que não tenha sido demonstrada.

**Status:** E0–E6 executados em 2026-11-22. Entrega de fixture; a qualificação instalada permanece no Plano 3. A apresentação E6 está no checkout e não foi publicada no `positronic` instalado.
**Escopo autorizado neste registro:** elaboração do plano e as etapas E0–E6.
O registro não inclui build, instalação, mudança de configuração ou alteração
do runtime em operação.
**Enquadramento:** observabilidade operacional, alinhada ao Plano 3 (runtime
nativo) e ao Plano 4 (F5, operação). Não depende do catálogo ou do gerenciador
MCP do Plano 5.

## 1. Objetivo e evidência

Criar um painel de leitura para responder, sem sair da TUI: **quanto o agente
usa agora, como esse consumo mudou, quais MCPs têm consumo atribuível e quanto
espaço os projetos ocupam?** A primeira entrega cobre memória, pressão de
memória e inventário de arquivos. CPU, rede, histórico persistente, exportação
e alertas automáticos ficam fora da primeira entrega, assim como gestão de
MCPs, projetos e limites de memória.

O [Plano 08](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) dá a referência:

| Evidência | Implicação para o painel |
|---|---|
| No percurso curto pareado em fixture, a mediana de `memory.peak` caiu de 1.094,5 para 924,2 MiB (−15,6%). Na série 15.4/15.5, o pico global foi 1.044,9 MiB; três janelas normais com TUI ultrapassaram 1.024 MiB. | Exibir valor atual, pico do kernel e máximo observado com rótulos diferentes. As referências de 1.024/1.536 MiB não são limites do sistema nem um veredito automático. |
| Seis ciclos não mostraram crescimento detectável nos platôs de `memory.current` e `anon`, no perímetro da fixture. | Uma tendência curta ajuda a investigar. Não comprova ausência de retenção nem qualifica uso prolongado instalado. |
| A poda da árvore interna evitou crescimento de `file` e `kernel` na busca reproduzida; o Plano 2 havia observado `file` dominante na instalação, sem isolar sua origem total. | Mostrar composição separada e manter page cache no total. A coleta de projetos deve podar antes de descer e medir seu próprio efeito em `file` e `kernel`. |
| O kernel da fixture não reiniciou `memory.peak` por janela, mesmo aceitando a escrita. | Só ler o contador. O gráfico começa ao abrir o painel; seu máximo amostrado pode perder picos entre amostras. |

O Plano 08 mediu um pai exclusivo com servidor, TUI e subprocessos,
sem MCPs ou Percival. O [Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md)
continua responsável pela qualificação instalada, pelo perfil prolongado e
pela investigação do teto normal. O painel pode gerar novas observações,
mas não substitui o harness nem reabre a Fase 15.

## 2. Experiência e desenho visual

`/agent-stats` abre uma rota de tela cheia a partir da Home ou do chat, na
categoria `Positronic` da paleta. Fechar volta à rota de origem com os mesmos
parâmetros da sessão; invocar novamente com o painel aberto não empilha rotas.
Nenhuma ação do painel envia prompt ou troca o projeto da sessão.

| Aba | Conteúdo | Interação |
|---|---|---|
| `1 Agent` | Consumo atual em destaque, perímetro e fonte junto do número, minigráfico de `memory.current`, pico do cgroup e máximo observado. Em detalhe: `anon`, `file`, `kernel`, swap, pressão e eventos quando disponíveis. | Pausar para inspecionar; retomar sem interpolar a lacuna. |
| `2 MCP` | Lista de instâncias observadas, nome, escopo Global/Local, estado da conexão e memória atual quando atribuível. A lista identifica a Location Local sem mostrar seu path absoluto. | Selecionar uma instância para ver origem, horário, estado e motivo de ausência da métrica. |
| `3 Projects` | Lista leve de projetos registrados, com destaque para o projeto efetivo da sessão quando conhecido. Detalhe com bytes lógicos, arquivos regulares, diretórios e estado da medição. | `Enter` mede só o projeto selecionado. Seleção inicial ou mudança de aba não inicia varredura. |

Referências: moldura, cabeçalho e rodapé de
[`/projects`](../../../../packages/tui/src/feature-plugins/positronic/projects/frame.tsx);
abas, leitura sob demanda e descarte de respostas antigas de
[`/agent-harness`](../../../../packages/tui/src/feature-plugins/positronic/agent-harness/layout.tsx);
lista/detalhe, rótulos de estado e cores semânticas do
[Navigator MCP](../../../../packages/tui/src/feature-plugins/positronic/mcp/manage.tsx).
Usar Solid/OpenTUI, cores do tema atual, bordas discretas e números alinhados
à direita. Cor reforça o texto, nunca é a única indicação. Manter os
rótulos curtos em inglês como nas telas de referência.

Wireframes propostos (valores ilustrativos):

```text
<positronic>  Agent Stats                         LIVE · sample 2s ago
 [1 Agent]   2 MCP   3 Projects
┌─ Agent service ───────────────────────────────────────────────────┐
│  742 MiB  Memory now             scope: service only · cgroup v2   │
│  ▁▁▂▂▅▄▃▃▂▂▃▃  Since open       kernel peak            918 MiB    │
│                                  observed max           781 MiB    │
├─ Composition ────────────────────┬─ Pressure & events ────────────┤
│  anon  612 MiB    file  96 MiB    │  swap 0 B    PSI some 0.00%    │
│  kernel 29 MiB                   │  +0 max    +0 OOM since open   │
└──────────────────────────────────┴─────────────────────────────────┘
 1–3 tabs · Space pause · r refresh · ? help · Esc back
```

```text
 2 MCP                       │ Percival Notes · Global
 ▸ Percival Notes   82 MiB   │ Connected · Docker cgroup · 4s ago
   Weather          41 MiB   │ Charged memory: 82 MiB
   Remote Search        —    │
                             │ Remote servers do not expose memory here.

 3 Projects                  │ alternative-positronic · Complete
 ▸ alternative-positronic   │ 1.42 GiB · 31,203 files · 8,021 directories
   demo                      │ Logical size · exclusions applied
                             │ Enter measure again · last measured 34s ago
```

`1`–`3` e clique trocam de aba; `↑`/`↓` escolhem uma linha; `Space` pausa
apenas o acompanhamento automático; `r` atualiza a aba (na de projetos,
apenas o inventário); `?` explica fontes, unidades, exclusões e teclas.
`Esc` fecha a ajuda ou o detalhe compacto antes de voltar. Em largura compacta, lista e
detalhe alternam em vez de truncar números; nos testes, cobrir 100×30
e 60×20, com nomes longos. Nos estados vazios, antigos, parciais,
incompatíveis ou indisponíveis, mostrar texto e horário da última leitura
válida, nunca preencher ausência com zero.

Os wireframes acima são o arranjo da entrega E1–E5. A etapa E6 substitui a
disposição, os indicadores e o texto do rodapé. Os dados, as teclas e os
limites de medida permanecem os desta seção e da seção 3.

## 3. Contrato de medição

### Agente

- Resolver o cgroup v2 efetivo do `opencode serve` no host da autoridade.
  Expor `memory.current` bruto, `memory.peak`, `memory.stat` (`anon`, `file`,
  `kernel`), `memory.swap.current`, `memory.events` (`high`, `max`, `oom`,
  `oom_kill`) e PSI de memória quando legíveis. PSI `some`/`full` com
  `avg10` em porcentagem; deltas de eventos desde a primeira leitura válida do
  painel na mesma geração. As leituras não são um snapshot atômico.
- Usar rótulos explícitos: **Agent total** somente para pai exclusivo
  comprovado que inclua a TUI e os subprocessos do agente sem outros serviços;
  **Agent service** para o grupo verificado do serviço, sem prometer incluir
  a TUI; em OCI, **Agent container** apenas se o cgroup visível for atribuível
  ao agente. O caminho da unit ou do mount sozinho não prova o perímetro.
  Não usar a slice inteira como substituto, somar picos independentes
  ou subtrair `inactive_file`.
- Mostrar a memória da **TUI local** separadamente, como RSS do processo
  cliente e sem somá-lo ao cgroup. Se não houver cgroup confiável, oferecer
  RSS do servidor explicitamente como medida só do processo, sem simular
  total nem decomposição. Em attach remoto, rotular servidor e TUI como
  origens distintas. Troca de servidor, cgroup ou geração reinicia a série e a
  referência de eventos; pausas/desconexões deixam lacunas visíveis.
- `Kernel peak` é o contador lido do cgroup, que pode anteceder a abertura.
  `Observed max` é o maior `memory.current` amostrado na janela atual do
  gráfico e só constitui um limite inferior do pico real. Mostrar metas do
  Plano 08 apenas como referências no escopo equivalente, sem equipará-las
  a `memory.high`/`memory.max` ou classificar a carga por conta própria.
  Sem escopo equivalente, o painel continua útil e não emite comparação.

### MCPs

- Reusar a observação passiva do broker e a identidade dos containers em
  execução: Engine, CID completo, owner/instância, geração e Location.
  Nome, imagem e estado configurado não provam conexão ou ownership.
  Não chamar discovery, handshake, reconnect, acquire ou operações de gestão.
  Ler apenas as instâncias observadas pela autoridade e autorizadas no
  inventário. Mesmo servidor pode ter instâncias distintas por Location;
  agrupar visualmente, sem duplicar a mesma medida de Engine + CID.
- Preferir leitura bruta identificável do cgroup do container quando
  acessível e confiável; caso contrário, usar snapshot sem stream da API do
  Engine já autorizado (`memory_stats.usage` quando presente e validado
  nesse backend). Rotular a fonte e não usar a coluna de `docker stats`
  como equivalente do total bruto: ela pode descontar cache.
  Validar a atribuição antes de publicar a amostra; troca de CID/geração
  encerra a série anterior. Sem novo acesso ao socket nem fallback silencioso
  para outro Engine. Não somar MCPs ao agente.
- Para MCP externo/remoto, stdio sem métrica isolável, conexão parada,
  runtime sem Docker ou informação não atribuível, apresentar o estado
  conhecido e `Unavailable`/`Not applicable` com o motivo. Em falha do
  Engine, preservar a última leitura como antiga, sem apresentá-la como
  atual nem interromper as outras abas.

### Projetos

- Resolver a raiz no registry pelo `projectKey` permitido; nunca aceitar
  path livre da TUI ou montar uma Location para medir. Preservar a seleção
  efetiva da sessão segundo `/projects`; a Home usa a seleção conhecida,
  sem mudar o projeto global. Caminhar no host do servidor e retornar
  agregados, nunca lista de nomes, conteúdo de arquivos ou paths internos.
- Definir `Logical size` como soma de `st_size` dos arquivos regulares
  visitados; contar entradas de arquivos regulares (hard links distintos
  contam por entrada) e subdiretórios visitados (sem a raiz). Não equivale a
  blocos alocados, tamanho de Git ou consumo de memória. Não seguir
  symlinks nem cruzar mounts aninhados, inclusive bind mounts quando
  detectáveis; se não for possível garantir o recorte, marcar parcial.
- Reusar as barreiras de visibilidade do walker de `/projects`, incluindo
  política de paths sensíveis, gitignore e exclusões rígidas. Podar antes
  de descer em `.git`, `node_modules`, caches e ramos internos protegidos
  do Positronic; não varrer HOME/runtime/logs do agente por acidente se
  a raiz coincidir com um ancestral. Expor o perfil de exclusão na ajuda.
  Aplicar o confinamento da raiz também sob troca concorrente de diretórios
  ou symlinks. Raiz inválida, erro de permissão, alteração detectada ou limite
  atingido não produzem `Complete`; um resultado parcial descreve o
  subconjunto visitado, nunca uma estimativa automática do total.

## 4. Arquitetura e orçamento propostos

- `opencode serve` permanece a autoridade. Usar o grupo Positronic do
  `HttpApi` existente com operações tipadas e autenticadas, sob
  `experimental.positronic.agentStats.*`. Na topologia atual, partir dos
  [schemas](../../../../packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts)
  e [handlers](../../../../packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts)
  Positronic. Encaixar coletores nos donos do domínio (runtime Linux, broker
  MCP e projects). Não criar daemon, watcher, assinatura de eventos,
  dependência externa ou armazenamento novo.
- Separar snapshots `Agent` e `MCP` da medição explícita de projeto.
  Preservar autenticação e o escopo de visibilidade na fronteira HTTP;
  não devolver argumentos de processos, env, sockets, paths privados ou
  credenciais. Respostas pequenas e paginadas quando houver listas; cada
  amostra traz fonte, perímetro, identidade opaca de geração, instante,
  valor em bytes e disponibilidade. O projeto traz contagens, duração,
  cobertura e motivo sanitizado de interrupção. Reusar o transporte e
  tratamento de incompatibilidade da TUI; não introduzir importações de
  Core ou Server no cliente.
- No frontend, registrar a rota em
  [`routes.tsx`](../../../../packages/tui/src/feature-plugins/positronic/routes.tsx)
  e criar `agent-stats/` com controlador, apresentação e keymap próprios.
  Registrar a ação da paleta como navegação local, não como comando de
  prompt. A abertura da Home e o primeiro turno não devem consultar
  métricas nem inicializar os coletores.

| Controle | Valor inicial para validar em fixture |
|---|---|
| Amostragem | `Agent` a cada 2 s; `MCP` a cada 5 s, só na aba ativa. `Projects` não tem polling. No máximo uma requisição pendente por painel; coalescer leituras simultâneas de escopo equivalente no servidor. Timeout, recuo até 30 s em falha e sem fila de ticks atrasados. |
| Retenção | Até 150 amostras numéricas na série exibida do agente (cerca de 5 min em ritmo normal, expirar por tempo também); descartar ao sair. MCP mantém só o último snapshot válido por linha visível, com paginação limitada, sem histórico por container na v1. |
| Docker | Consultar só CIDs verificados da página ativa, até 16 por página e concorrência máxima 2, com prazo total inferior ao intervalo nominal. Se o prazo estourar, publicar estados parciais; nunca iniciar outro ciclo enquanto houver trabalho ativo. |
| Varredura | Uma medição em andamento por autoridade, até 50.000 entradas visitadas ou 3 s por solicitação, o que vier primeiro; profundidade máxima de 64. Contar no orçamento também entradas filtradas já lidas. Iterar incrementalmente, sem carregar todas as entradas de um diretório ou produzir índice. Outros pedidos recebem estado ocupado, sem fila. |
| Custo incremental | Meta inicial: aumento de até 16 MiB no pico do pai exclusivo na janela pareada do painel, sem pressão adicional distinguível da variação de controle. Reportar também `anon`, `file`, `kernel`, CPU e duração da coleta; medir a varredura separadamente e ajustar os limites se o painel perturbar o que mede. |

Pausar cancela a coleta automática; trocar de aba ou sair cancela os
trabalhos daquela visualização.
Medição explícita segue o prazo mesmo com cliente interrompido e deve liberar
descritores e slot no cancelamento; uma operação de SO ainda bloqueada não
pode liberar o slot antes de terminar. Rejeitar respostas atrasadas de
outra geração de rota, projeto ou servidor. Ajustar os defaults com
evidência, sem multiplicar configurações nem elevar limites do sistema.

## 5. Etapas e verificação

### Ordem e registro

| Etapa | Entrada | Entrega |
|---|---|---|
| E0 | Planos 03 e 08, fixtures reaproveitáveis | Matriz de atribuição e fixture pronta |
| E1 | Perímetro e permissões de E0 | Rota, aba Agent e ciclo de vida comum |
| E2 | Fonte MCP de E0 e moldura de E1 | Aba MCP com leitura passiva e atribuição verificada |
| E3 | Registry e visibilidade de E0; moldura de E1 | Aba Projects com inventário leve e medida explícita |
| E4 | Três abas integradas | Evidência visual, funcional e de custo em fixture |
| E5 | Delta final e resultados de E1–E4 | Contrato gerado, documentação e conclusão |
| E6 | Revisão visual na release de teste | Apresentação densa das três abas, com indicadores, sem contrato novo |

Depois de E0, E2 e E3 avançam em paralelo; a moldura de E1 as habilita. Falta
de Engine ou de fixture bloqueia só a prova que depende dela, e o caminho
degradado não vale como prova do caminho completo. Cada etapa fecha com uma
linha: `cenário | esperado → observado | decisão | limite`. Resultado
inconclusivo fica registrado como inconclusivo, sem rodada exploratória nova.
Capturas e logs vão para um diretório de resultados isolado, sem segredos. As
etapas E0, E1, E2, E3, E4, E5 e E6 foram executadas em 2026-11-22. E6 fecha
no checkout; a release instalada não foi publicada.

### E0 — Identificar fontes, permissões e fixture

**Objetivo.** Definir o que a autoridade pode medir com os privilégios atuais
e preparar os controles antes de escrever coletores.

- [x] **E0.1 — Fixar a fixture e o perímetro.** Reusar a instalação de
  teste do [Plano 03](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#sequência-de-execução)
  ou preparar uma equivalente: HOME, projetos, porta, credenciais fictícias
  e cgroups exclusivos; nenhum restart, mudança de unit ou leitura de
  credenciais do deployment operacional. Registrar apenas o que diverge do
  registro do Plano 03 (build, binário, kernel, autoridade, endpoint do
  attach). Correlacionar `/proc/self/cgroup` e `/proc/self/mountinfo` no
  namespace do servidor com a associação observada externamente, com e sem
  TUI anexada, para identificar quais arquivos `memory.*` são legíveis e qual
  recorte é exclusivo. Distinguir pai exclusivo de fixture, grupo da unit e
  container; não deduzir exclusividade pela ausência momentânea de processos
  alheios. Para attach remoto, registrar a separação de origens; para OCI,
  registrar o ramo como não qualificado.
- [x] **E0.2 — Traçar a leitura MCP.** Seguir
  [`managedObservation`](../../../../packages/opencode/src/mcp/index.ts)
  até o transporte e o backend efetivo. Localizar onde o broker compara
  Engine, CID, owner e geração; confirmar se é possível ler o estado já
  materializado sem instanciar Location nem observar todos os transportes.
  Diferenciar isso de `MCP.status()`/`reconcileManaged()` e do inventário
  HTTP completo, que não são o caminho do polling.
- [x] **E0.3 — Traçar inventário e autorização.** Inspecionar
  [`Registry`](../../../../packages/positronic-projects/src/registry.ts),
  [`summarizeTree`](../../../../packages/positronic-projects/src/stats.ts),
  [`tree.walk`](../../../../packages/positronic-projects/src/tree.ts) e os
  handlers Positronic. O `list()` atual chama o sumarizador, e o walker de
  navegação acumula entradas; delimitar a projeção de metadados e as regras
  reutilizáveis sem acionar esses trabalhos. Confirmar que ator pode ler
  cada métrica, como a sessão resolve o projeto efetivo e como distinguir
  acesso negado de incompatibilidade de versão sem revelar recursos fora
  do escopo do ator.
- [x] **E0.4 — Preparar os cenários.** Reusar o preflight, o coletor externo
  e os marcos da Fase 15 do Plano 08 quando disponíveis. Preparar: sessão
  curta com provider determinístico (a
  [fixture de chat nativo](../../../tests/native-tui-chat-fixture.py) é ponto
  de partida), projeto pequeno com contagens conhecidas, árvore de grande
  fan-out, fixture MCP com instâncias Global e Local, um container alheio e
  um cenário sem Docker. Identificar os recursos da fixture antes de usá-los
  ou removê-los; não operar os MCPs reais.

**Fechamento de E0.** Matriz `fonte | acessível? | perímetro verificável |
fallback | prova pendente` e a fixture pronta. Se uma fonte exigir ampliar
privilégios, adotar o estado degradado com o motivo em vez de conceder
acesso novo.

**Resultado E0 — 2026-11-22.** Fixture persistente em
`~/.local/state/positronic-eval/runs/e0-20261122-agent-stats-r2/`; checkout
`bc291fc8b2f551fb987933d34ce66ef98951b8ba`, kernel `7.2.15-1-omarchy` e
binário explícito da candidata histórica
`0.1.0-native.35115026bcf3.d07e68e02eff`. Esta identidade diverge da
release operacional, cuja qualificação está fora deste ensaio. HOME, banco, projetos,
senha fictícia e portas são privados da fixture. As duas cópias reflink da
base congelada passaram `PRAGMA quick_check`; não houve leitura de segredo,
restart ou alteração de unit operacional.

O preflight reutilizado da Fase 15 iniciou o coletor antes do servidor, pôs
servidor e TUI em scopes irmãos sob a slice transitiva exclusiva
`e0-agent-stats-probe-20261122.slice`, com `memory.max=2147483648` e
`memory.swap.max=0`. A Home anexada renderizou; a correlação externa registrou
o servidor nos PIDs `135555,135556`, a TUI no PID `135602`, os respectivos
`/proc/<pid>/cgroup` sob scopes irmãos e nenhum processo diretamente no pai.
`memory.current`, `memory.peak`, `memory.stat`, `memory.events` e
`memory.pressure` foram legíveis no pai. O relatório é
`reports/preflight-candidate.json`; `logs/candidate-cgroup-scopes.json`
preserva a associação enquanto os scopes existiam. Uma sonda no mesmo namespace de montagem e scope do servidor registrou `/proc/self/cgroup` e `/proc/self/mountinfo` antes e durante o attach (`logs/before-*` e `logs/attached-*`): a associação coincide com o scope externo, mas não há montagem de cgroup em `/sys/fs/cgroup`, logo nenhum `memory.*` é legível nesse ambiente. O relatório e os logs foram substituídos pela nova execução; a evidência anterior fica descrita neste registro. O attach é local via proxy
da fixture; attach remoto continua com origens separadas e OCI permanece não
qualificado para a prova do Agent.

| fonte | acessível? | perímetro verificável | fallback | prova pendente |
|---|---|---|---|---|
| cgroup v2 do Agent | Sim no coletor externo; não no namespace da fixture | pai exclusivo e scopes server/TUI correlacionados com a sonda interna | RSS do servidor nesta fixture; grupo de serviço apenas se verificado e legível | verificar a visibilidade em outros deployments sem ampliar privilégios |
| execução MCP | Sim na fixture gerenciada e no coletor externo | Engine e labels de HOME, owner, instância, Location, run e servidor; PIDs de containers → scopes Docker | `Not observed` | filtro, geração e coleta passiva no handler E2 |
| container alheio | Controle existente e ativo | CID `cf6de97a902…`, label exclusivo `positronic.fixture.foreign`, sem labels de ownership MCP | omitido | provar o filtro pelo handler E2 |
| Docker ausente | Socket fictício inacessível na fixture | HOME isolado e `DOCKER_HOST` explícito para socket inexistente | estado degradado `Engine unavailable` | smoke do handler E2 |
| inventário de projetos | Metadados e stats atuais, sim | raiz direta `$POSITRONIC_PROJECTS/Projects` | lista vazia/indisponível | projeção E3.1 e recorte seguro E3.2 implementados; admissão e apresentação seguem E3.3–E3.4 |

`managedObservation()` não instancia `InstanceState` quando ela inexiste, mas
itera todos os `managedCommands` já materializados e chama
`ManagedStdioTransport.observe()` para cada um. Este transporte delega ao run
adquirido; com bridge ativa, `Executions.acquire()` chama `observe` pelo
executor. Portanto ele não pode ser o polling paginado de E2: exigir uma
projeção passiva, filtrada pela visibilidade antes de qualquer observação.
No backend direto, `observe` compara o ID do Engine e busca o CID exato
com filtros de HOME, run e servidor. Isso não substitui a revalidação de
owner, instância e geração da coleta de E2. A geração da configuração vem
do `refreshKey`, comparado com a configuração efetiva em `mcpInstalled`.
`reconcileManaged()` e `MCP.clients()` chamam `refreshManaged()` e ficam fora
desse caminho. O endpoint atual `mcpInstalled` também lê registry, legado,
configuração efetiva e status de todos os servidores; não é fonte de polling.

`Registry.list()` percorre cada diretório e chama `summaryFor()`, que por sua
vez chama `summarizeTree()` e resolve Git; `tree.walk()` também acumula uma
fila de entradas. Ambos ficam fora do inventário leve de E3. A rota atual
lista sob a autenticação do grupo e expõe `projectRoot` e stats.
Para E1–E3, autorizar o operador na fronteira HTTP antes da coleta e
aplicar visibilidade antes de resolver instâncias ou raízes. Derivar o
projeto efetivo da seleção persistida de sessão V2 e validar o
`projectKey` pelo registry, seguindo o handler `sessionProject` e sua
verificação de operador de placement. Seleção global ou ausência de
placement não autoriza inferir projeto pelo cwd nem pelo último projeto
aberto. Preservar 401/403 para falhas de autenticação/autorização e
distinguir endpoint ausente de recurso fora da visibilidade por uma
verificação de compatibilidade independente do identificador do recurso.

Os cenários preparados incluem provider determinístico, TUI em PTY, o projeto
pequeno `e0-small` (cinco arquivos, incluindo ramo sensível) e `e0-fanout`
(50.000 arquivos vazios em `files/`, mais o manifesto do projeto). O preflight
comprovou a Home em PTY. A fixture de chat nativo passou em HOME separado,
com a mesma candidata histórica: sessão `ses_88000484a1ed4a03b5165ef3da031a52`,
provider fictício e chunks renderizados; `result.json`, log da autoridade e
transcrição estão em `/tmp/positronic-native-tui-chat-rv5m552l/`. Esse ensaio
não mediu o perímetro da Fase 15 e usa um diretório temporário.

**E0.4 — MCP e ausência de Docker.** No Engine `default`, ID
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, foi construída a imagem sintética
`sha256:b9a32808b85aec2b6debe266fef1b04c1117c7448485db3e1a13a8cda45686a5`
(`e0-agent-stats-mcp:20261122`, label `positronic.e0=managed-fixture`). O
servidor stdio mínimo e o Dockerfile estão em `/tmp/e0-mcp-image/`; a imagem foi
autorizada no HOME isolado `/tmp/e0-mcp-home` e instalada pela TUI
`/mcp-navigator`, pois `install-local` da candidata histórica retorna a versão
em vez de instalar. `e0-global` e `e0-local` estão ativados, com rede `none`,
configuração revisão 1 e ferramenta `echo` permitida. O Local foi associado
por preview/apply ao projeto registrado
`psd_0uj-B79I_i2Bxgly8jsphaD9zHA-ouw_9SM5qtg`, em
`/tmp/e0-mcp-projects/Projects/e0-project`; a TUI reportou ambos prontos nas
Locations correspondentes. As revisões dos servidores são respectivamente
2 e 3. Os containers materializados no momento da prova eram:

- Global na Location HOME: `a4696cb219d3954e0a8311a76f759e97b1fdf41c05cfdf7471cb532a129ad60f`.
- Global na Location projeto: `ca889faf726ed782487421db60d88637785dfabe8e7abbc7d9753bc172994b56`.
- Local na Location projeto: `b0580d370f58df42456dd7c422e3d7647292569c13e07a24a3abce285e7cf3d4`.

Os três compartilham o HOME e owner da fixture; os labels `context` distinguem
as duas Locations. O container alheio de controle
`cf6de97a902c9bd985784006cca827ae6b4ae1eb80abc36e58213f68926e9d7e`
foi identificado pelo label `positronic.fixture.foreign=e0-20261122` e
reiniciado. A imagem respondeu a `initialize`, `tools/list` e `tools/call`
para `echo` em container descartável sem rede. Essa chamada segura qualificou
a imagem, não o caminho de ferramenta do runner. A descoberta CLI do Global
listou `echo`; a descoberta CLI adicional do Local retornou
`execution-acquire-failed`, embora a instância Local materializada pela TUI
estivesse pronta. Investigar essa diferença em E2 se o cenário depender da
CLI; não considerar a descoberta Local como aprovada.

O braço sem Docker usa cópia isolada em `/tmp/e0-no-docker-home` e o comando
`/tmp/e0-no-docker.sh`, que aponta deliberadamente para o socket inexistente
`/tmp/e0-no-docker-absent.sock`. Fora do sandbox, a descoberta falhou com
`no such file or directory`, sem alterar o contexto Docker do operador. Isso
prepara o controle de indisponibilidade; o comportamento da futura rota
continua para E2. O server, as TUIs e os containers gerenciados pertencem à
execução temporária atual. Os caminhos em `/tmp`, CIDs e PIDs não são uma
instalação persistente: antes de E2, conferir Engine, labels, owner, instância,
Location e estado, e recriar os recursos se o processo dono tiver encerrado.
Os controles antigos Global/Local `bc8e5aaa5690…` e `47a9da0e364…` estão
parados e não são as instâncias gerenciadas.

Registro: `fixture E0 | cgroup e attach + MCP Global/Local + alheio + socket
inexistente → perímetros correlacionados e controles preparados | implementar
E1–E3 com fallback e revalidar ownership antes de uso | build histórica,
cgroup indisponível no namespace isolado, fixture temporária e ferramenta
segura verificada no controle da imagem`.

### E1 — Implementar a rota e a aba Agent

**Objetivo.** Entregar a primeira leitura ponta a ponta e estabelecer as
regras comuns de navegação, atualização e descarte.

- [x] **E1.1 — Implementar resolução e leitura.** Resolver fonte e identidade
  com as regras de E0, sem aceitar PID, path de cgroup ou escopo imposto pelo
  cliente. Ler os poucos arquivos de §3 com limites de entrada e tempo;
  validar números seguros e não negativos, distinguir zero de ausência e
  tolerar campos opcionais ausentes. Confirmar a identidade antes de publicar
  a amostra e descartar coletas atravessadas por troca de grupo. Não habilitar
  heap profiling nem escrever no cgroup.
  No início de E1, registrar `/proc/self/cgroup` e o mount cgroup2 de
  `/proc/self/mountinfo` no mesmo namespace do servidor, antes e durante
  o attach. Correlacionar raiz do mount, grupo efetivo e leituras com o
  coletor externo. Habilitar `Agent total` só com pai exclusivo comprovado
  e acessível à autoridade. Se faltar essa evidência, seguir com o menor
  recorte verificável, sem novo mount nem grant.
- [x] **E1.2 — Fechar o contrato e montar a rota.** Definir uma operação GET
  de snapshot no grupo de §4, tipando recorte, fonte, geração opaca, bytes,
  horário e disponibilidade por métrica; sem composição inventada, paths ou
  detalhes de falha do SO. Testar ator permitido e negado pelo handler real.
  Registrar `/agent-stats` na paleta e na rota nativa da TUI, preservando a
  origem durante a visita. Capturar contexto sem recriar sessão, alterar
  projeto ou enviar mensagem; iniciar a coleta só após o mount e cancelar
  temporizador e requisição no cleanup. Reinvocação preserva a origem
  inicial. Reusar transporte autenticado e convenções de frame/keymap de §2.
- [x] **E1.3 — Implementar a leitura temporal.** Agendar o próximo snapshot
  após a conclusão do anterior, sem empilhar ticks. Aplicar cadência,
  recuo e retenção de §4. Calcular o máximo observado só sobre pontos
  retidos e os deltas de eventos desde a primeira leitura válida de cada
  contador na geração. Pausa, erro, expiração ou reinício não recebem
  pontos inventados. Troca de geração limpa série, máximos e referências;
  erro sem troca retém a última leitura marcada como antiga. Usar o
  monotônico do cliente para intervalos; não assumir relógios sincronizados
  em attach remoto. Renderizar o RSS da TUI em linha separada.
- [x] **E1.4 — Provar medição e navegação.** Teste do coletor cobrindo
  campos ausentes/malformados, identidade concorrente, RSS e valores zero.
  Na fixture cgroup v2, confrontar a amostra HTTP com a leitura direta do
  mesmo cgroup em patamar estável e, sob carga, confirmar que o pico do
  kernel pode anteceder o painel. Na TUI, abrir da Home e do chat, fechar
  para a mesma rota, pausar/retomar e simular resposta atrasada após a
  saída; nenhuma chamada de métricas antes da abertura e nenhum pedido de
  admissão de prompt pela rota.

**Resultado E1 — 2026-11-22.** A autoridade ganhou o coletor
`packages/opencode/src/positronic/agent-stats/` (parsers de cgroup v2 e de
`/proc` em `cgroup.ts`, serviço em `collector.ts`), registrado como nó global
no grafo do servidor. O endpoint é `GET /experimental/positronic/agent/stats`
(`experimental.positronic.agentStats.snapshot`), no grupo Positronic, sob a
autenticação do grupo; a TUI ganhou a rota `/agent-stats` e a aba `1 Agent`
em `packages/tui/src/feature-plugins/positronic/agent-stats/`.

A resolução usa `/proc/self/cgroup` para o grupo efetivo e
`/proc/self/mountinfo` para a montagem cgroup2, de modo que um namespace de
cgroup é distinguido de uma hierarquia do host pela raiz do mount. O grupo só
é declarado do agente quando `cgroup.procs` mostra apenas a árvore de
processos da própria autoridade: um scope de terminal com processos alheios
não é atribuível e a leitura degrada para o RSS do processo do servidor, com
o motivo `cgroup-not-exclusive`. Não há `Agent total`: um pai exclusivo que
inclua a TUI não é comprovável a partir do namespace da autoridade, e o rótulo
menor é usado com o perímetro declarado.

O perímetro da prova foi um scope systemd dedicado no host
(`positronic-stats-evidence.scope`), criado e encerrado no ensaio e sem tocar
a unit operacional. A leitura direta do mesmo cgroup e a amostra publicada
conferem: `memory.current` direto 53.223.424 B contra 52.961.280 B
publicados (Δ 262.144 B, 0,49 %), `memory.peak` 53.223.424 B contra
53.223.424 B, `anon` 48.988.160 B, `file` 4.096 B, `kernel` 901.120 B e
`swap.current` 0 B nos dois lados. A diferença é compatível com o processo
alocar entre as duas leituras, que não são atômicas; o `memory.peak` do
kernel é monotônico e pode anteceder a abertura do painel. A captura do
terminal e a amostra pareada estão em
`~/.local/state/positronic-eval/runs/e1-20261122-agent-stats/`
(`agent-tab-capture.txt` e `cgroup-sample.json`), sem segredos.

Registros: `scope dedicado | leitura direta do cgroup → amostra publicada |
aceito: leituras não atômicas | o máximo amostrado é limite inferior do
pico real`; `scope com processos alheios | grupo não atribuível → RSS do
servidor com motivo | degradação declarada | nenhum grupo do agente
provado`; `ator autenticado | 200 com snapshot tipado, sem path nem
argumento de processo | aprovado | não qualifica a release instalada`;
`ator sem credencial com senha exigida | 401 | aprovado | —`; `painel antes
de abrir | nenhuma requisição de métricas | aprovado | —`; `resposta tardia
após a saída | descartada, sem publicar | aprovado | —`.

Verificações: `bun typecheck` e `bun test` em `packages/opencode` e
`packages/tui`; 23 casos de parser, 4 casos do endpoint com a matriz de
atores, 8 casos do controlador, 4 de apresentação, 1 de rota e 4 de
wireframe em 100×30 e 60×20. O SDK legado foi regenerado e o exerciser do
`HttpApi` cobre a rota nova. A suíte completa de `packages/opencode` falha
em 106 casos e a de TUI em 3, e a mesma contagem aparece na árvore sem as
mudanças de E1: são falhas pré-existentes, fora do escopo deste registro.

Limites de E1: as abas `MCP` e `Projects` são E2 e E3; a fixture de E0, sem
montagem cgroup2 no namespace do servidor, continua degradando para o RSS do
processo; a release operacional não foi construida, instalada nem
reconfigurada, e a qualificação instalada continua no Plano 3; o custo do
painel sobre a carga medida é E4.

**Fechamento de E1.** Captura do terminal pareada com a amostra externa, com
fonte, intervalo e geração conferidos. Divergência entre valores se resolve
por perímetro, fonte e horário, não por aumentar tolerância. Sem pai
exclusivo, a aba fecha com o recorte menor claramente rotulado.

### E2 — Implementar a aba MCP

**Objetivo.** Mostrar conexão e memória por instância, sem transformar
observação em lifecycle ou acesso geral ao Engine.

- [x] **E2.1 — Projetar inventário passivo.** Reusar registro, estado
  já aberto e evidência de ownership do broker; extrair a projeção mínima
  se a superfície atual não oferecer paginação e leitura sem side effects.
  Filtrar por visibilidade antes de resolver amostras. Paginar por ordem
  estável e emitir chave de linha opaca, label, Global/Local, Location de
  apresentação e estado conhecido. Sem observação válida, informar
  `Not observed`, não presumir que um servidor ativado está conectado.
  Não percorrer todas as Locations para montar a página.
- [x] **E2.2 — Leitura, revalidação e apresentação.** Selecionar a fonte
  de §3 para cada CID verificado da página. Comparar Engine, owner,
  geração e identidade de execução antes/depois da leitura; se trocar,
  descartar o valor com motivo sanitizado. Reusar a amostra de um mesmo
  CID para linhas que representem a mesma execução, sem confundir Location.
  Aplicar teto de concorrência e prazo total de §4 também entre clientes;
  ao estourar o prazo, devolver o subconjunto válido e marcar as linhas
  sem leitura. Falha de um servidor não invalida as demais linhas. Na TUI,
  consultar só a página visível da aba ativa, preservar a seleção por
  chave e não por posição, e mostrar `Connected`/degradado
  independentemente da disponibilidade de memória. Mostrar fonte e idade
  do dado; preservar valor antigo só com a mesma identidade, removê-lo ao
  trocar CID ou perder atribuição. Nenhuma tecla reconecta, adquire ou
  ativa MCP.
- [x] **E2.3 — Executar prova de isolamento.** Em Engine autorizado,
  medir duas Locations independentes com instâncias distinguíveis,
  uma instância Global e um container alheio. Comparar a medida publicada
  a `memory.current` ou à resposta bruta do mesmo Engine em patamar
  estável, anotando a fonte. Trocar CID só na fixture e verificar que o
  valor antigo não é entregue como se fosse do novo. Contar operações
  do backend ao abrir/rolar/fechar: só leituras de instâncias elegíveis,
  nenhuma chamada de gestão, aquisição, handshake ou reconnect. Provar
  separadamente o fluxo com Docker ausente e o isolamento de erro entre
  abas. Validar descarte de respostas atrasadas em troca de aba/página.

**Resultado E2.1 — 2026-11-22.** O broker MCP ganhou a projeção passiva em
`packages/opencode/src/mcp/inventory.ts`, exposta como `MCP.managedInventory()`
em `packages/opencode/src/mcp/index.ts`. A linha carrega chave de linha opaca,
label, escopo Global/Local, label de apresentação da Location e estado
conhecido (`connected`, `degraded`, `not-observed`) com motivo sanitizado
(`not-started`, `connection-failed`, `transport-closed`, `identity-mismatch`,
`observation-unavailable`, `needs-auth`, `needs-client-registration`). A página
traz `location`, `rows`, `offset`, `limit` e `total`, com 16 linhas por página e
teto de 64, e `registry-unavailable` quando o registro não pôde ser lido.

As fontes reusadas são o registro instalado, lido como arquivo, o estado já
aberto do broker e a evidência de ownership da execução, exposta de forma
passiva pelo transporte gerenciado como run e CID. `activeConfigs`,
`mcpInstalled` e `reconcileManaged` foram rejeitados como fonte de polling:
`activeConfigs` inspeciona a imagem no Engine e `recoverExecutions` consulta a
identidade do Engine, `mcpInstalled` lê o estado de todos os servidores e das
suas Locations, e `reconcileManaged` reconecta.

A visibilidade é aplicada antes de qualquer resolução de amostra: um Global
ativado aparece em toda Location, um Local apenas nos projetos atribuídos e um
servidor desativado fica fora do inventário. Um servidor ativado sem
observação válida é `not-observed`, nunca "conectado", e um cliente conectado
sem ownership da execução é `degraded` por `identity-mismatch`. A Location
aparece pelo nome do projeto ou como `Home`, sem path absoluto, e a chave de
linha deriva do servidor e da Location: permanece estável quando a execução
troca e não revela path, CID, argv ou credencial.

Registros: `Global ativado em Location de projeto | visível com escopo global |
aceito | visibilidade por alcance`; `Local ativado de outro projeto | ausente da
página | aceito | filtro antes de amostra`; `servidor ativado sem execução
aberta | not-observed / not-started | aceito | ativado não prova conexão`;
`cliente conectado sem ownership | degraded / identity-mismatch | aceito |
degradação declarada`; `leitura repetida do inventário | nenhuma aquisição e
nenhuma observação do Engine | aprovado | leitura passiva`; `linha publicada |
sem path, CID, argv ou run | aprovado | —`; `registro ilegível |
registry-unavailable | aceito | ausência declarada, nunca lista vazia`.

Verificações: `bun typecheck` em `packages/opencode`; 22 casos da projeção e 6
casos do broker com registro real, estado real e MCP stdio real, contando as
aquisições e as observações do Engine. O catálogo do fork foi regenerado e
verificado (28 patches) e a família `mcp-skills` recebeu as duas regressões.

Limites de E2.1: a projeção ainda não é exposta por HTTP — a operação
autenticada, a leitura de memória por instância, a revalidação de Engine, owner
e geração e a aba MCP na TUI são E2.2; MCPs configurados fora do registro
gerenciado não têm escopo Global/Local gerenciado e ficam fora do inventário; a
identidade de Engine e owner da execução ainda não é lida de forma passiva, o
que condiciona a revalidação de E2.2.

**Resultado E2.2 — 2026-11-22.** A rota autenticada
`GET /experimental/positronic/mcp/inventory` consulta somente a página da
Location atual, depois de `requireMcpOperator()`, e devolve estado e amostra por
linha. A fonte preferencial de memória é `memory.current` bruto do cgroup v2,
resolvido no mount namespace da autoridade ou no namespace do container. Se
esse caminho não estiver legível, usa `memory_stats.usage` da API sem stream do
Engine Unix já registrado na aquisição; não usa `docker stats`, não troca de
Engine e não soma memória MCP ao Agent. A leitura compara Engine, CID, labels
de managed/HOME/run/owner/instance/context/server, estado e PID antes e depois;
também confirma que o processo permaneceu no mesmo cgroup. As duas fontes
publicam o rótulo correspondente e, sem valor bruto validado ou com qualquer
discrepância, a memória fica indisponível com motivo sanitizado.

A TUI consulta apenas na aba `2 MCP`, com uma requisição por controlador e
cadência de 5 s após a resposta; sair da aba aborta a requisição e invalida a
sequência. A seleção é preservada pela chave opaca entre amostras; `↑`/`↓`
selecionam, `n`/`p` paginam, `r` atualiza e clique ou `1`/`2` troca a aba. A
amostragem Agent pausa enquanto MCP está ativo. Lista e detalhe mostram conexão
separada da disponibilidade de memória, fonte, idade e motivo. A amostra não
identifica CID/run no payload.

Registros: `ator MCP autorizado | inventário paginado da Location atual →
200 tipado | aceito | sem descoberta ou gestão`; `ator sem permissão | acesso
negado antes da leitura | aceito | sem amostra`; `container gerenciado com
cgroup acessível e identidade estável | memory.current bruto → valor em bytes |
aceito | leitura não atômica`; `cgroup não legível | memory_stats.usage bruto
do mesmo Engine → valor em bytes | aceito | fonte rotulada`; `Engine/container/
owner/PID/cgroup mudou ou nenhuma fonte bruta validou | memória indisponível
com motivo | aceito | sem fallback para outro Engine ou docker stats`;
`aba MCP ativa | polling da página a cada 5 s, concorrência máxima 2 |
implementado | ensaiado em fixture em E2.3`.

Verificações de implementação e geração do cliente ocorreram em E2.2. A prova
focada de leituras, CID e descarte tardio está registrada em E2.3; não houve
chamada aos MCPs operacionais.

O endpoint cliente não persiste amostras antigas entre respostas; cada
resposta inválida conserva estado/conexão, mas mostra a memória como
indisponível, sem reutilizar um valor cuja identidade não possa ser reaprovada.

**Resultado E2.3 — 2026-11-22.** Prova em fixture E0, Engine Docker
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, sem acessar os MCPs operacionais.
Foram amostradas duas Locations (`Home` e `e0-project`), com Global em ambas
e Local no projeto, além de um container alheio marcado como controle:

| Location / escopo | Fonte | `memory.current` direto → publicado | Segunda amostra |
|---|---|---:|---:|
| Home / Global | cgroup v2 | 9.564.160 → 9.564.160 bytes | 9.564.160 bytes (diferença 0) |
| e0-project / Global | cgroup v2 | 9.555.968 → 9.555.968 bytes | 9.555.968 bytes (diferença 0) |
| e0-project / Local | cgroup v2 | 9.547.776 → 9.547.776 bytes | 9.551.872 bytes (variação de 4.096 bytes) |

A comparação direta foi feita pelo cgroup do host associado ao PID; nenhuma
amostra usou `docker exec`. Em execução adicional do fallback da API bruta,
as três instâncias retornaram valores iguais à leitura direta dos mesmos
cgroups. O ciclo de identidade substituiu, somente na fixture, o CID
`b0da0c71b573` por `7f7abc2cc6d5`; a closure antiga respondeu
`unavailable/container-unavailable`, sem entregar os bytes do CID antigo como
se fossem do novo. O controle alheio não apareceu nas linhas e voltou ao estado
`exited` ao fim do harness.

Durante as leituras, o backend registrou 26 operações Docker, todas de leitura
(11 `info`, 15 `inspect`), sem create/start/stop/rm. O fallback de Engine API
foi verificado separadamente como leitura bruta sem stream do endpoint já
registrado. A página com três linhas levou 1.231 ms. O teste de Engine ausente
mantém a linha `connected`, marca a memória indisponível e não readquire nem
observa; os testes TUI cobrem somente GET, isolamento do snapshot Agent e
descarte de respostas atrasadas ao sair e trocar página.

Registro: `Global Home e Global/Local de projeto | fonte cgroup v2 | valor
direto igual ao publicado nas três leituras | aprovado | segunda leitura Local
variou 4 KiB`; `mesma fixture com fonte cgroup inacessível | API bruta do mesmo
Engine | valor direto igual ao publicado nas três instâncias | aprovado |
sem docker stats`; `CID substituído | closure antiga | container-unavailable |
aprovado | nenhuma reaquisição`; `controle alheio | ausente do inventário e
restaurado como exited | aprovado | fixture isolada`; `Engine indisponível |
conectividade preservada, memória indisponível e zero novas aquisições |
aprovado | teste focal`; `troca de aba/página com resposta atrasada | resposta
antiga descartada | aprovado | teste focal`.

Verificações: `bun typecheck` nos pacotes `opencode`, `positronic-mcp-docker` e
`tui`; testes focados do inventário/broker, execução Docker e controller/API
TUI. O limite temporal observado é para 3 linhas, não para o máximo de 16. A
prova exercita o coletor com Engine real e regressões do broker/controller,
mas não sobe o servidor HTTP completo nem captura a tela de uma TUI ligada à
fixture; essa integração visual permanece em E4. O ramo de API foi exercitado
no mesmo Engine e digest de fixture, não representa uma qualificação instalada.

**Fechamento de E2.** Evidência e limites por cenário estão em Resultado E2.3.
Identidade ambígua ou perda do Engine não autoriza nova aquisição nem consulta
a outro Engine. A captura visual da TUI conectada à fixture permanece para E4.

### E3 — Implementar a aba Projects

**Objetivo.** Entregar inventário sem varredura e medida sob demanda
com recorte verificável.

- [x] **E3.1 — Criar a projeção leve.** Resolver metadados autorizados
  do registry com paginação e projeto efetivo da sessão quando conhecido.
  Não chamar a listagem que calcula `stats`, o walker de árvore, Git ou
  montagem de Location. No contrato, retornar só identificador, label e
  contexto necessário para seleção; exigir `projectKey` autorizado na
  operação explícita de medida. Revalidar identidade da raiz e versão da
  política; troca durante a coleta invalida o resultado afetado.
- [x] **E3.2 — Definir e executar o recorte.** Reusar matcher e exclusões
  aplicáveis, não os arrays/filas do walker atual. Onde `/projects` apenas
  sinaliza paths sensíveis, a medição deve podar esses ramos e omitir
  seus agregados. Usar percurso incremental com memória proporcional à
  profundidade; aplicar exclusões antes de abrir filhos e ler só metadados
  dos arquivos contados. Validar confinamento e fronteira de mounts com
  primitivas verificadas na fixture de E3; comparação textual de paths, `lstat`
  isolado ou comparação apenas de dispositivo não bastam para provar
  confinamento sob troca concorrente ou bind mount. Onde não for possível
  garantir a passagem, não descer e marcar cobertura parcial.
- [x] **E3.3 — Controlar admissão, término e gestos.** Aplicar slot único e
  orçamentos de §4 incluindo entradas lidas e filtradas. Diferenciar
  `complete` (esgotou o recorte), `partial` (subconjunto medido) e
  `unavailable` (sem raiz/resultado utilizável); concorrência retorna
  `busy`, sem fila. Medir duração com relógio monotônico, encerrar
  descritores ao terminar/cancelar e não liberar o slot enquanto houver
  I/O pendente. Reportar razões estáveis para prazo, profundidade, cap,
  permissão e identidade alterada, sem devolver paths; se a raiz ou a
  política perder a validade, não apresentar contagens do escopo anterior.
  Na TUI, exibir primeiro a lista e `Not measured`; só `Enter` dispara a
  medida, em largura compacta o mesmo gesto abre o detalhe e dispara um
  único pedido, e `r` relê metadados sem medir. Ao selecionar outro
  projeto, cancelar e ignorar a resposta anterior; manter no máximo o
  resultado da seleção atual e seu horário, sem histórico nem retry
  automático.
- [x] **E3.4 — Provar contagem, cobertura e custo de trabalho.** Teste de
  tabela sobre diretórios temporários com tamanhos e contagens fixados
  antes do teste, cobrindo em conjunto: vazio, regular, esparso
  (`st_size`), hard link, link simbólico, ignorado, sensível, árvore
  interna proibida, mount aninhado (quando o runtime da fixture permitir),
  raiz substituída, falha de I/O, prazo, profundidade, fan-out e
  concorrência. Instrumentar a entrada do coletor e as visitas na fixture
  para verificar que a lista não o chama, que ramos podados não são
  abertos e que o cap não depende de materializar todo um diretório.
  Exercitar `Enter`, saída e mudança de seleção em OpenTUI.

**Resultado E3.3–E3.4 — 2026-11-22.** `Registry.measureInventory` admite no
máximo uma medição por processo via `withPermitsIfAvailable`; concorrentes
recebem `busy` sem fila. A admissão engloba resolução da chave, walker e
revalidação final. O permit só é liberado quando a Promise termina e todos os
descritores são fechados. O walker aplica 50.000 entradas lidas (inclusive
filtradas), 64 níveis e 3 s com relógio monotônico; limites de tempo, entrada,
profundidade, permissão, I/O, mount e confinamento têm motivos estáveis e
produzem `partial`. Mudança de raiz, policy ou gitignore invalida os agregados.

A rota autenticada `POST
/experimental/positronic/agent/projects/:projectKey/measure` exige chave
registrada e responde `busy` ou resultado sem paths, com duração, cobertura e
contagens. A TUI apresenta primeiro apenas a lista; abrir, selecionar e `r`
fazem somente GET de metadados. `Enter` dispara uma medida; em tela compacta
abre também o detalhe. `↑`/`↓` mudam seleção, `n`/`p` paginam e a TUI invalida
respostas antigas de lista ou medida após troca de chave e saída. Uma medida
admitida termina no servidor dentro do orçamento mesmo se o cliente sair; o
slot fica retido até o fim do I/O. Não há polling ou retry automático de
Projects, e só o resultado da seleção atual permanece.

Provas em diretórios temporários: conjunto com hard link, symlink, `.gitignore`,
paths sensíveis e ramo interno protegido confirmou apenas arquivos regulares
visíveis; raiz trocada não publicou contagens; caps de entrada, profundidade e
prazo retornaram cobertura parcial; duas chamadas concorrentes produziram uma
medida e `busy`. Testes TUI confirmaram GET sem POST ao abrir, exatamente um
POST no `Enter`, descarte de resposta ao mudar projeto/sair e layout em 100×30
e 60×20. Verificações: `bun test test/inventory.test.ts` em
`packages/positronic-projects` (5 casos); testes Projects e wireframes em
`packages/tui` (8 casos); `bun typecheck` em `packages/positronic-projects`,
`packages/opencode` e `packages/tui`; `bun run generate` em `packages/client`.

Registros: `fan-out | cap 1 → parcial com uma entrada | incremental | aceito`;
`profundidade | limite 1 → parcial/depth-limit | sem descer | aceito`;
`prazo vencido antes da visita | zero entradas → parcial/time-limit | aceito`;
`duas medidas | medida + busy | sem fila | aceito`; `abrir/selecionar/atualizar
Projects | só GET → sem varredura | aceito`; `Enter | POST único → resultado
associado à seleção | aceito`; `troca de seleção/saída | resposta antiga
ignorada; operação admitida termina no servidor | slot até fim do I/O | aceito`.

Limites: o ambiente não forneceu mount descartável para testar mount aninhado
ou bind mount; o limite de 3 s foi exercitado por relógio injetado, sem perfil
quantitativo de custo em cgroup. Essas medições de custo e integração visual
ponta a ponta continuam em E4.

**Resultado E3.1 — 2026-11-22.** O Registry agora fornece `projection()` com
ordem estável, paginação limitada a 64 e apenas `projectKey` e label lidos do
manifesto validado da cápsula. A operação não chama `list()`, `summaryFor()`,
Git, stats da árvore, walker ou construção de Location; projetos inválidos e
symlinks rejeitados não entram no total. A nova rota autenticada
`GET /experimental/positronic/agent/projects` entrega a página e aceita um
`sessionID` opcional. Com sessão, exige a autorização de placement já usada
pelas rotas de sessão, lê a seleção persistida, valida a chave efetiva pelo
Registry e só então a inclui. Sem sessão, placement global, projeto removido
ou placement ilegível, a página permanece válida sem destaque. Nenhum path é
retornado. A rota não inicia medição; a operação futura deverá exigir uma
`projectKey` autorizada e revalidar raiz e política.

Registro: `registry com duas cápsulas válidas e uma inválida | página offset 1,
limit 1 → segunda identidade válida, total 2, sem raiz | aprovado | teste
instrumentado observou leitura somente do diretório raiz`; `projeção | payload
limitado a projectKey e label | aprovado | não prova coleta nem presentation da
TUI`.

Verificações: `bun test test/registry.test.ts` em
`packages/positronic-projects` (33 casos); `bun typecheck` em
`packages/positronic-projects` e `packages/opencode`; `bun run generate` em
`packages/client`. Sem varredura, chamadas Git, leitura de stats ou Location
foram observadas no caminho testado.

**Resultado E3.2 — 2026-11-22.** `Registry.measureInventory(projectKey)` resolve
somente uma chave de projeto registrada e captura identidade do inode raiz e
hash da policy validada antes da leitura; após o percurso, relê a identidade e
a policy e descarta todo o resultado se mudaram. A coleta em
`packages/positronic-projects/src/inventory.ts` mantém diretórios abertos por
profundidade, itera `opendir` sem acumular nomes, abre filhos pelo descritor do
pai, não segue symlinks, usa `O_PATH` para obter apenas metadados dos arquivos
regulares e compara inode/dispositivo antes/depois. A `mnt_id` do
`/proc/self/fdinfo` é comparada à raiz em cada diretório; a identidade do mount
é revalidada ao retornar e no fim. Se `/proc` não provar o recorte, o ramo fica
indisponível/parcial. O `.gitignore` é lido apenas pela raiz ancorada, limitado
a 64 KiB, exige o mesmo `mnt_id` e é revalidado; alteração o invalida. O
manifesto e `policy.json` são lidos por descritores ancorados em `.positronic`,
sem symlink ou mount cruzado, com limite de 1 MiB e validação de schema. A
coleta reutiliza o matcher e o
filtro oculto do walker, poda regras sensíveis e hard excludes em qualquer
profundidade, incluindo caches e ramos `.positronic/runtime`, `logs`, `memory`
e `cache`; protege também `$HOME` e `$POSITRONIC_HOME` quando ficam dentro da
raiz. Hard links distintos contam por entrada (`st_size`), symlinks e arquivos
especiais não são seguidos nem contados. O limite técnico atual é 50.000
entradas/64 níveis; prazo e slot único são E3.3.

Registros: `árvore de fixture com README, hard link, arquivo regular, `.env`,
`secrets/**`, diretório sensível `private/`, `.gitignore`, `node_modules`, `.positronic/runtime` e symlink
externo | 3 arquivos regulares e 8 bytes → 3/8, ramos excluídos ausentes |
visitas incrementais | completo`; `raiz substituída antes da abertura | zero
contagens → unavailable/root-changed | — | aprovado`; `medida via Registry |
projectKey registrada → resultado; path livre e policy symlink → rejeitados |
leitura só de metadados | aprovado`. A fixture atravessou diretórios no mesmo mount e leu
`mnt_id` dos descritores. Não havia montagem aninhada descartável para testar
um ID de mount diferente; o detector compara IDs (não `st_dev`) e o ensaio de
bind mount permanece condicional para E3.4.

Verificações: suíte completa `bun test test/` em
`packages/positronic-projects` (149 casos, 0 falhas) e `bun typecheck` no mesmo
pacote. A rota HTTP, orçamento temporal, slot único e comportamento visual
continuam para E3.3; esta etapa não mediu o custo em árvores grandes.

**Fechamento de E3.** Uma linha por árvore `perfil | esperado → medido |
visitas | estado`. Se uma árvore real ultrapassar o orçamento, parcial é
resultado válido; não aumentar limite nem exibir como tamanho completo
para ocultar a limitação. A diferença entre custo do inventário e custo da
medição explícita vai para E4.

### E4 — Qualificar apresentação, ciclo de vida e custo

**Objetivo.** Provar que o painel é utilizável e que seu custo não afeta de
forma material as leituras que apresenta.

- [x] **E4.1 — Validar composição visual.** Usar o renderer de testes
  OpenTUI e capturas a 100×30 e 60×20. Percorrer `Agent → MCP → Projects`
  por teclado e mouse, verificando foco, abreviação de nomes, números com
  unidades visíveis, hierarquia de títulos, contraste do tema e orientação
  do rodapé. Capturar um estado normal e um degradado de cada aba, mais
  ajuda, pausa, lista vazia, loading e erro, sem depender só de cor. Uma
  sessão PTY na fixture cobre abertura, navegação e retorno ao chat.
- [x] **E4.2 — Verificar compatibilidade e encerramento.** Contra uma
  autoridade sem os novos endpoints, manter Home/chat utilizáveis e
  indicar incompatibilidade sem retry infinito. Diferenciar 401/403,
  erro transitório, indisponibilidade parcial e endpoint ausente.
  Verificar que não há requisição fora da aba ativa, durante a pausa e
  depois de sair, e que nenhuma requisição anterior sobrevive à reabertura
  da rota.
- [x] **E4.3 — Fixar os pares de medição.** Usar a mesma build e o mesmo
  estado inicial por braço, cgroups pais novos e equivalentes, TUI anexada
  dos dois lados, coletor/driver/provider fora do pai e, para o ensaio
  MCP, containers fora do perímetro do agente. Comparar Home sem painel
  com a aba Agent ativa e a mesma carga determinística no servidor, sem
  enviar inputs extras pelo painel. Identificar abertura, regime estável e
  repouso; colher `memory.current`, `memory.peak`, `anon`, `file`, `kernel`,
  swap, eventos, PSI, CPU, latências e contagem de chamadas. Medir a
  varredura de árvore grande em janela separada, contra o inventário
  aberto sem varrer, e registrar o custo no Engine quando observável.
- [x] **E4.4 — Aplicar a decisão de custo.** Comparar o delta pareado
  do pico atribuível ao orçamento de 16 MiB de §4; reportar também
  composição, pressão e latência. Se só o máximo amostrado couber no
  orçamento, não declarar aprovação do pico. Identidade divergente,
  carga não equivalente, pressão externa ou falta de medida crítica
  tornam o critério afetado inconclusivo. Um excesso atribuível pede
  ajuste localizado (cadência, página ou orçamento de varredura), seguido
  só da menor repetição que confine o delta. Não mudar tetos do Plano 08
  nem reclassificar uma janela depois de ver os valores.

**Resultado E4.1–E4.4 — 2026-11-22.** A qualificação ficou na fixture
`~/.local/state/positronic-eval/runs/e4-20261122-agent-stats/`, sobre a árvore
de trabalho cujo pai é `b411ebf91f55`. O Bun do ensaio foi 1.4.4; o pin do
build nativo continua 1.4.2. Servidor e TUI saíram de `packages/opencode`, com
`--dir` vazio. O coletor, o driver e o provider ficaram fora do pai. Cada pai
exclusivo teve `memory.max` de 2 GiB e swap corrente zero. Nenhum container
novo apareceu no Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7` (Docker 29.9.2);
o custo de Engine desta fixture é não observável.

O renderer OpenTUI gravou, em 100×30 e 60×20, os estados live, pausa,
degradado, loading, erro e ausência de endpoint da aba Agent; live, degradado,
vazio e parcial da aba MCP; e live, vazio e loading de Projects, mais a ajuda.
O teste percorre Agent → MCP → Projects por tecla e mouse, confirma que a aba
inativa não continua o pedido anterior, que a pausa não emite outra leitura,
que Projects não mede ao abrir e que `q` volta à sessão. `Esc` fecha a ajuda e,
na sequência, a rota. Um servidor que responde 404 nas três leituras mantém uma
chamada por rota e fecha para a Home. As capturas estão no diretório
`captures/` da fixture.

Uma sessão PTY, no pai `p10e4-present`, abriu a paleta, mostrou `Memory now` na
aba Agent, `No visible MCP instances` na aba MCP, `Not measured` na aba
Projects e voltou ao prompt `Ask anything…` com `Esc`. O stderr dos servidores
de custo ficou vazio, então a contagem de chamadas não foi observada no
processo; a cadência continua provada nos testes de cliente (Agent 2 s, MCP
5 s só na aba, Projects sem polling, 401/403/404 sem novo agendamento).

A primeira medida ao vivo da árvore de 50.000 arquivos recebeu 403: o attach
HTTP não é o operador local do processo, e a assinatura de placement não está
habilitada sem TLS. A TUI já enviava `x-positronic-operator`. A admissão da
medida agora aceita esse token do HOME; sem o header, a verificação de
placement permanece. O par de varredura foi repetido só depois dessa admissão.
O par Home/Agent permanece o da passagem anterior, com as mesmas janelas.

Janelas declaradas antes da leitura: 2 s de assentamento, 8 s de abertura,
24 s estáveis, 12 s de repouso, amostra a cada 0,5 s.

| Cenário | Controle → painel | Delta | Decisão |
|---|---|---|---|
| Apresentação, 100×30 e 60×20 | texto e foco em cada estado pedido → capturas e uma sessão PTY até o prompt | — | aprovado |
| Ciclo de vida | aba ativa, pausa, saída e endpoint ausente sem retry → testes de cliente e PTY | — | aprovado |
| Pico Home → Agent | `memory.peak` 1.090,9 → 970,8 MiB | −120,1 MiB | inconclusivo |
| Pico inventário → varredura | `memory.peak` 959,8 → 964,8 MiB | +5,0 MiB | inconclusivo |

O pico Home → Agent é inconclusivo porque, antes do tratamento,
`memory.current` diferiu 158,1 MiB e `memory.peak` diferiu 120,1 MiB. O pico
inventário → varredura é inconclusivo porque `memory.current` pré-tratamento
diferiu 49,2 MiB. Os dois pais eram exclusivos, sem swap e sem eventos
`low`/`high`/`max`/`oom`/`oom_kill`. A pressão `some` e `full` ficou em zero.
O máximo amostrado não aprova o pico. Na varredura, o `memory.peak` do kernel
não subiu durante a janela; o `memory.current` amostrado subiu 46,9 MiB em
relação ao próprio pré-tratamento, contra 0 MiB no inventário aberto. A
varredura exibiu `Partial` em 3,029 s. A CPU da janela foi 1,75 s na Home,
1,87 s na aba Agent, 1,83 s no inventário e 5,05 s na varredura. Não houve
ajuste de cadência, página ou orçamento, nem rodada extra para estreitar o
pré-tratamento. Os tetos do Plano 08 não foram alterados. A qualificação
instalada continua no Plano 3.

Verificações: `bun test` dos cinco arquivos de Agent Stats em `packages/tui`
(30 casos, 0 falhas) e `bun typecheck` no mesmo pacote; `bun test
test/server/httpapi-authorization.test.ts` em `packages/opencode` (13 casos) e
`bun typecheck` no mesmo pacote.

**Fechamento de E4.** Imagens ou texto de terminal por largura e uma tabela
`cenário | controle → painel | delta | decisão`, com vereditos separados
para apresentação, ciclo de vida e custo. Usar os resultados do Plano 08
como metodologia, não como controle numérico de outra build.

### E5 — Fechar o contrato e documentar a entrega

**Objetivo.** Consolidar o que foi verificado, manter coerência entre
contrato, cliente e documentação, e separar entrega em fixture de instalação.

- [x] **E5.1 — Fechar a superfície pública.** Rever o delta final das
  operações tipadas, autenticação e ausência de campos privados. Após
  mudança no `HttpApi`, rodar `bun run generate` em `packages/client`,
  revisar o delta dos gerados sem editá-los à mão e conferir que as
  dependências de cliente não alcançam Core ou Server. Reusar os checks de
  incompatibilidade e autorização das etapas anteriores quando o contrato
  final não os invalidar; não aceitar um corpo de erro como snapshot vazio.
- [x] **E5.2 — Rodar verificações proporcionais.** Identificar no diff
  os pacotes tocados. Executar `bun typecheck` e `bun test` de cada um
  deles, com os caminhos finais fixados no registro. Para fontes
  incorporadas, regenerar o catálogo pelo `positronic-fork.py catalog`,
  registrar o ADR da família apropriada e rodar `bun run check:arch`.
  Não repetir build ou smoke que já prove o mesmo artefato e contrato.
- [x] **E5.3 — Documentar e registrar a entrega.** Documentar comando,
  telas e teclas, fontes de medida, a diferença entre pico e máximo
  amostrado, escopos não comparáveis, falhas de atribuição MCP e cobertura
  parcial de projetos, na fonte da capability e sem duplicar evidência.
  Atualizar o índice de planos com a entrega e as pendências. Vincular
  resultados e hashes do checkout e da fixture a este plano. A release
  operacional fica `não instalada/não qualificada` até autorização própria;
  quando houver instalação autorizada, seguir o Plano 03, preservar HOME,
  backup e retorno, e conferir `/agent-stats` na nova TUI contra a
  autoridade instalada, sem repetir a série de E4 apenas pela instalação.

**Resultado E5 — 2026-11-22.** O fechamento parte do checkout `e842e8af81`.
A fixture aplicável continua `~/.local/state/positronic-eval/runs/e4-20261122-agent-stats/`,
medida sobre o pai `b411ebf91f55`. Não houve nova série de custo.

O contrato público passa a declarar 401 nas operações que o recusam: o
inventário MCP e a medição de projeto, quando o header
`x-positronic-operator` não confere com o token do HOME. A listagem de
projetos sem `sessionID` permanece na autenticação do grupo; com `sessionID`,
e a medição sem esse header, seguem na assinatura de placement (403). Os
corpos não incluem path absoluto, CID, socket nem credencial. Uma resposta de
erro não é tratada como inventário vazio; os testes de E1–E4 dessa distinção
continuam válidos e foram reexecutados. `bun run generate` em `packages/client`
não alterou `src/generated` nem `src/generated-effect`. O runtime desse pacote
depende de Schema e Protocol. O SDK JavaScript legado foi regenerado e passou
a expor `mcp/inventory`, `agent/projects` e `projects/{projectKey}/measure`.

Verificações desta etapa: `bun test` de
`test/server/httpapi-authorization.test.ts` e
`test/server/httpapi-positronic-agent-stats.test.ts` em `packages/opencode`
(17 casos, 0 falhas) e `bun typecheck` no mesmo pacote; `bun typecheck` e
`bun test` em `packages/sdk/js` (1 caso). O catálogo foi regenerado
(28 patches, 1552 paths alterados, 7412 fontes) e `bun run check:arch`
verificou os 28 patches, a cobertura de ADR e a fronteira de dependência.
As famílias já registradas são `0038-http-sdk`, `0040-tui-capabilities` e
`0045-documentation-assets`; os ADRs correspondentes descrevem o contrato
fechado. Comando, teclas, fontes, pico contra máximo amostrado, escopos não
somáveis, falha de atribuição e cobertura parcial ficam no README da feature
e em `/agent-stats` no guia de comandos. O orçamento de 16 MiB permanece o de
E4 e o pico pareado continua inconclusivo, portanto sem custo aprovado. A
release operacional permanece não instalada/não qualificada. A qualificação
instalada e o uso prolongado continuam no Plano 3.

**Fechamento de E5.** Três abas comprovadas no checkout e na fixture
aplicável, com dado atribuível ou limitação explícita, sem consultas fora
da rota, ações mutantes ou regressão na Home/chat. O orçamento final deve
estar documentado e sustentado por medição; resultado inconclusivo não
equivale a custo aprovado. A qualificação instalada e as metas de uso
prolongado do Plano 03 não fazem parte desse fechamento.

### E6 — Recompor a apresentação das três abas

**Objetivo.** A revisão de 2026-11-22 no comando `positronic`, release
`0.1.0-native.a8243442f2aa.557ecb9cf47b`, confirmou as três abas funcionais.
Nas capturas Foot de `~/Pictures/Screenshots` (16:41–16:42, cerca de 190
colunas) o conteúdo fica no canto superior esquerdo. A faixa de composição e
pressão cresce com a janela e empurra a nota da TUI para o rodapé. O
minigráfico ocupa 32 colunas e some quando a série é curta. MCP e Projects
repetem a mesma frase na lista e no detalhe. O rodapé oferece `Enter Measure`
nas abas em que Enter não mede, e repete `Agent service · cgroup v2` fora da
aba Agent.

E6 recompõe a apresentação em
`packages/tui/src/feature-plugins/positronic/agent-stats/`. As três abas
permanecem seções separadas: cada uma tem o seu bloco, o seu rodapé e o seu
indicador. Lista e detalhe continuam lado a lado em largura ≥ 90 e alternam
abaixo disso. Números ficam alinhados e inteiros; o nome é que cede, com a
reticências já usada por `clipLabel`.

**Permanece como está.** Contrato HTTP, autenticação, cadência, retenção,
paginação, orçamentos de varredura e de Docker, teclas, rótulos em inglês e a
série de custo de E4. Ausência continua `—`. Zero medido continua zero. Pico
do kernel, máximo observado, RSS da TUI e memória de container continuam
rótulos diferentes e não se somam. Os tetos de 1.024/1.536 MiB do Plano 08 não
viram medidor. CPU, rede, alerta, exportação, histórico persistente e gestão
de MCP, projeto ou limite continuam fora. A execução de E6 não publica a
release: o `positronic` instalado mostra o arranjo novo só depois de uma
release nativa autorizada, construída com Bun 1.4.2, sem repetir E4.

Os valores dos wireframes são ilustrativos.

#### E6.1 — Moldura, abas e rodapé

- [x] **E6.1 — Separar a moldura do miolo.** A aba ativa usa fundo
  `backgroundElement`, texto `primary`, negrito e `▸`. As inativas ficam só
  com o texto do tema, sem cápsula e sem `▸`. `1`–`3` e o clique permanecem.
- O corpo empilha a partir do topo, com uma linha em branco entre grupos. A
  faixa de composição deixa de usar `flexGrow` para abrir vazio vertical. Não
  centralizar o miolo nem inserir espaçadores.
- O escopo (`Agent service`, `Agent container` ou `Server process`, mais a
  fonte) aparece uma vez, na aba Agent, debaixo dos três números. O rodapé
  das abas MCP e Projects não repete esse escopo. O canto do título mantém
  `LIVE`, `PAUSED`, `ON DEMAND` ou `ERROR`, com a idade da amostra na aba
  Agent.
- O rodapé de teclas segue a aba, nas duas larguras. Se não couber, quebra a
  linha; não troca o texto pelo de outra aba.
  - Agent: `1–3 Tabs · Space Pause · r Refresh · ? Help · Esc Back`
  - MCP: `1–3 Tabs · ↑↓ Select · n/p Page · Space Pause · r Refresh · ? Help · Esc Back`
  - Projects: `1–3 Tabs · ↑↓ Select · Enter Measure · n/p Page · r Refresh · ? Help · Esc Back`
  - Ajuda: `?/q/Esc Close help`
- As frases de estado já existentes permanecem à esquerda do rodapé
  (`Automatic sampling running`, `Automatic sampling paused`,
  `Automatic sampling stopped`, `MCP inventory ready`,
  `Reading visible MCP page`, `Projects are measured on demand`,
  `Reading project inventory` e o erro da aba).

#### E6.2 — Aba Agent

- [x] **E6.2 — Dar escala ao número, ao gráfico e à composição.** A primeira
  linha é a comparação. `Memory now`, `kernel peak` e `observed max` ficam
  na mesma unidade, a do maior valor definido entre os três, para que
  `715 MiB` e `1.22 GiB` se leiam na mesma escala. Ausência de um deles
  continua `—` e não entra na escolha da unidade. As outras linhas seguem
  `formatBytes`. O marcador `stale` permanece ao lado de `Memory now`.

```text
<positronic>  Agent Stats                         LIVE · sample 0s ago
 [1 Agent]   2 MCP   3 Projects

 0.70 GiB  Memory now     kernel peak  1.22 GiB     observed max  0.70 GiB
 Agent service · cgroup v2
 TUI local 373 MiB · measured on this client, not part of the group above

 ▁▁▁▂▃▅▇▇▆▅▃▂▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁  Since open

 COMPOSITION
 anon     669 MiB  ████████████████████████
 file      83 MiB  ███░░░░░░░░░░░░░░░░░░░░░
 kernel    20 MiB  █░░░░░░░░░░░░░░░░░░░░░░░
 swap       0 B    ░░░░░░░░░░░░░░░░░░░░░░░░

 Pressure quiet · PSI some 0.00% · full 0.00% · no high, max, oom, or kills since open
```

- A trilha do gráfico reserva largura: metade da área útil, entre 32 e 80
  colunas, sem passar das 150 amostras retidas. Antes da primeira amostra, e
  no trecho ainda não preenchido, a trilha usa `▁` em `textMuted`. Esse
  preenchimento não é amostra e não entra no mínimo nem no máximo da escala.
  Pausa, falha ou intervalo maior que o já usado por `sparkline` continuam
  uma coluna em branco, sem interpolar. Série plana usa o bloco do meio sobre
  a trilha. O rótulo permanece `Since open`.
- A barra de composição é relativa ao maior componente definido na mesma
  amostra (`anon`, `file`, `kernel`, `swap`). Não é percentual de
  `memory.current` e não afirma que os quatro contadores particionam o total.
  Não subtrair `inactive_file` e não somar a TUI. Largura de 24 células em
  tela larga e 12 na compacta, com `█` e `░`. Zero medido desenha a barra
  vazia e o texto do byte. Componente ausente mostra `—` e não desenha barra.
  Os rótulos `anon`, `file`, `kernel` e `swap` permanecem, com o número
  alinhado.
- Pressão quieta só quando `high`, `max`, `oom` e `oom_kill` são zero medido
  e PSI `some`/`full` também são zero medido. A linha é a do wireframe. Se
  algum delta é positivo, voltam as linhas `high +N since open`, `max`,
  `oom` e `OOM kills`, com o valor positivo em `warning`, mais a linha de PSI
  e o título `PRESSURE & EVENTS`. Campo ausente fica `—` na própria linha e
  impede o resumo quieto. A frase de fronteira do snapshot (`boundary`) fica
  com o escopo e a TUI, em `textMuted`, não no fim da janela.
- A ajuda ganha uma frase: a barra é relativa ao maior componente, e Enter
  mede só na aba Projects. O restante do texto `Measured` permanece.

#### E6.3 — Aba MCP

- [x] **E6.3 — Alinhar a lista e deixar o detalhe para o que a linha não diz.**
  A lista vira colunas `Name`, `Scope`, `State` e `Memory`. A memória alinha
  à direita e não é cortada. O estado escreve `Connected`, `Degraded` ou
  `Not observed`; a cor reforça a palavra (`success` para conectado,
  `warning` para degradado e não observado) e não a substitui. A linha
  selecionada marca o nome com `primary` e negrito. A ordem continua a da
  página servida.

```text
 1 Agent  [2 MCP]  3 Projects                    LIVE · MCP

 Home · 6 instances
 Remote, stdio-only, stopped, or unowned instances have no isolated container cgroup.

 Name                      Scope    State           Memory
 ▸ Percival AgentMail      Global   Connected        72 MiB
   Percival Deep Research  Global   Connected       424 MiB
   Percival Khan Calendar  Global   Not observed         —
   Percival Notes          Global   Not observed         —

 Percival Notes
 Status: not-started
 Memory unavailable · No running owned container was observed
 Memory sample 4s ago
```

- A ressalva do cgroup fica uma vez, sob o cabeçalho da lista, em
  `textMuted`. O detalhe não repete estado, escopo, Location nem o byte que
  a linha já mostra. Mostra o motivo sanitizado quando existe, a origem da
  amostra (`Container cgroup v2` ou `Docker Engine API raw usage`) e a idade.
  Memória indisponível mostra a frase de motivo já usada; a linha fica com
  `—`. Location continua rótulo, nunca path absoluto. Se a largura não couber
  as quatro colunas, sai primeiro `Scope`, depois encolhe `Name`. `State` e
  `Memory` permanecem por extenso.
- Paginação, página vazia, registry indisponível e seleção por `↑`/`↓` ou
  clique permanecem.

**Resultado E6.3 — 2026-11-22.** A lista MCP passa a colunas `Name`, `Scope`,
`State` e `Memory`. `Scope` sai antes de o nome encolher; `State` e `Memory`
ficam por extenso, com a memória à direita. O detalhe deixa de repetir estado,
escopo, Location e o byte da linha. A ressalva do cgroup fica uma vez sob o
cabeçalho. Registro: `lista MCP | quatro colunas, Scope omitido quando o nome
não cabe, detalhe sem repetir a linha → testes de apresentação e wireframe
E4 | aceito | a release instalada continua sem este arranjo`.

#### E6.4 — Aba Projects

- [x] **E6.4 — Mostrar a cobertura na lista e o resultado no cartão.** A lista
  tem colunas `Name`, `Session` e `Coverage`. `Session` marca só o projeto
  efetivo da página. `Coverage` lê o último resultado daquela `projectKey`
  enquanto o painel está aberto: `—`, `Busy`, `Complete`, `Partial` ou
  `Unavailable`. Trocar de seleção ou de página não apaga os resultados das
  outras chaves. Sair do painel descarta o mapa. Nada disso é persistido nem
  volta ao servidor.

```text
 1 Agent   2 MCP  [3 Projects]                   ON DEMAND

 14 registered projects
 Name                      Session   Coverage
 ▸ alternative-positronic      ·     —
   okf-bundle-core                   —

 alternative-positronic
 Not measured
 Enter measures logical size for this project.
 Logical size sums regular file st_size values.
 Exclusions apply; partial results cover only visited entries.
```

```text
 alternative-positronic
 1.42 GiB  logical size · Partial
 31,203 files · 8,021 directories · 50,000 entries · 3,029 ms
 Coverage: entry budget
 Measured 34s ago
```

- O controlador hoje guarda uma medição e a limpa em `select`. Passa a guardar
  o último valor por `projectKey` durante a visita. A resposta entra no mapa
  da chave pedida quando a geração da rota ainda é a mesma e o painel segue
  aberto, mesmo que a seleção já tenha mudado. Não pinta esse resultado no
  cartão de outra chave. `measurement()` visível continua o da chave
  selecionada.
- Sem resultado, o cartão explica o Enter e a definição de logical size, uma
  vez. Com resultado, o tamanho lógico é o número em destaque, seguido de
  arquivos, diretórios, entradas, duração e, quando houver, o motivo
  sanitizado. `Busy` continua no cartão da chave em medição. Enter mede só o
  projeto selecionado. Seleção e troca de aba não iniciam varredura. Na
  largura compacta, Enter continua abrindo o detalhe e medindo.

**Resultado E6.4 — 2026-11-22.** A lista Projects tem `Name`, `Session` e
`Coverage`. O mapa de resultados vive só na visita: a resposta grava a chave
pedida mesmo depois da seleção mudar, o cartão mostra só a chave selecionada, e
sair descarta o mapa. Registro: `Projects | cobertura por chave na lista e
cartão só da seleção → teste do controlador e wireframes | aceito | nada
persiste nem volta ao servidor`.

#### E6.5 — Verificar a apresentação

- [x] **E6.5 — Fixar o arranjo em teste e na documentação da capability.**
  A lógica de trilha, unidade comparada, barra e resumo de pressão fica em
  funções puras de `presentation.ts`, cobertas sem repetir a fórmula no
  teste. Atualizar as asserções que prendem o arranjo E1–E5, em especial
  `packages/tui/test/feature-plugins/positronic/agent-stats-wireframes.test.tsx`
  e `agent-stats-e4.test.tsx`: `Enter Measure` só na aba Projects, trilha
  visível com série curta, coluna em branco na pausa, barra ausente quando o
  componente é `—`, pressão quieta com zeros medidos e linhas expandidas
  quando um delta é positivo. Manter as asserções de `kernel peak`,
  `observed max`, TUI fora do grupo, `—` para métrica ausente e amostragem
  interrompida.
- Cobrir 100×30 e 60×20, com nome longo. O número não é truncado. Em 60×20,
  lista e detalhe alternam.
- Rodar, a partir de `packages/tui`, `bun test` dos arquivos de Agent Stats e
  `bun typecheck`. Não há mudança de `HttpApi`: não rodar `generate` nem
  regenerar o SDK por causa desta etapa. Não repetir os pares de custo de E4.
- Atualizar o README da capability com o arranjo, a trilha, a barra relativa,
  a pressão quieta, as colunas e o rodapé por aba. O contrato de medida desse
  README permanece. O guia de comandos já descreve teclas e `—`; só muda se
  alguma frase deixar de bater com o rodapé por aba. O ADR 0040 permanece. O
  README é fonte incorporada da família `0045-documentation-assets`: regenerar
  o catálogo com `positronic-fork.py catalog` e rodar `bun run check:arch`.
- E6 fecha no checkout. Publicar no `positronic` é autorização à parte e
  segue o procedimento de release nativa com Bun 1.4.2, preservando HOME,
  projetos, configuração do OpenCode e o opt-in de Journal já concedido. A
  conferência visual na TUI recém-aberta não repete a série de E4 nem qualifica
  o Plano 3.

**Resultado E6.5 — 2026-11-22.** Os testes de Agent Stats em `packages/tui`
cobrem 100×30 e 60×20: trilha com série curta, coluna em branco na pausa,
barra ausente quando o componente é `—`, pressão quieta e linhas expandidas,
`Enter Measure` só em Projects, número inteiro e alternância de lista/detalhe
abaixo de 90 colunas. O README da feature descreve o arranjo. O guia de
comandos permanece, porque teclas e `—` continuam válidos. O ADR 0040
permanece.

| Aba | Esperado → observado em 100×30 e 60×20 | Decisão | Limite |
| --- | --- | --- | --- |
| Agent | comparação, trilha, barra e pressão → texto e indicadores nos dois tamanhos | aceito | release instalada sem este arranjo |
| MCP | colunas e detalhe ao lado; em 60×20 um de cada vez → fonte só no detalhe compacto | aceito | idem |
| Projects | colunas e cartão; em 60×20 a lista some depois do Enter → `4.00 KiB` no detalhe | aceito | idem |

**Fechamento de E6.** Uma linha por aba
`aba | arranjo esperado → observado em 100×30 e 60×20 | decisão | limite`,
mais a linha do catálogo quando o README mudar. Indicador desenhado para
ausência, pausa ou perímetro diferente fica explícito no teste. A release
instalada anterior não é evidência do arranjo novo.
