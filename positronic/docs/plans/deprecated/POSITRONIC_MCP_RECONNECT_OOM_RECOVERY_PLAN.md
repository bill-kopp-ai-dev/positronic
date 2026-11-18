# Recuperação do agente e reconexão MCP limitada

> **Consolidado em 2026-11-17:** este registro foi substituído pelo [plano ativo](../05-POSITRONIC_F6_0_EXECUTION_PLAN.md); suas pendências não foram consideradas resolvidas e as evidências históricas permanecem abaixo.


> **Revisão 2026-11-17 — [ADR 0057](../../decisions/0057-native-agent-runtime.md):** Correções de reconexão e identidade do Engine têm evidências históricas; P5/P6 não qualificam o runtime nativo. Restam validar falhas persistentes em fixtures isoladas, limites de recursos e recuperação na integração nativa; a investigação causal segue no plano 0037. P5.1 é histórico e não autoriza nova limpeza de imagens.


**Status revisado em 2026-11-16, após Q1–Q6:** recuperação Docker first local
concluída na release Q4 `0.1.0-dev.bd0fc500bba6`. P0 concluída no limite das
interfaces disponíveis; P0.1, P1, P2,
P3 e P4 concluídas nos limites registrados. P5 tem instalação, reintegração,
tools V2, integração, restart/TUI e inspeção da sessão histórica comprovados;
permanece parcial pelos limites das medições de recursos sob falha. O outcome
de uma chamada de provider interrompida continua incerto e não foi repetido.
P5.1 parcial: a limpeza Docker posterior foi autorizada e executada, mas não
produziu o inventário individual exigido originalmente nem preservou as imagens
históricas de rollback. P6 e a investigação causal do OOM permanecem abertas.
DR-BATCH-01 continua sem correção e com causa desconhecida. Os snapshots de
2026-11-15 abaixo são históricos; o estado consolidado está em P3–P6.

## Execução vigente para o alvo nativo

- [ ] Revalidar em fixture a reconexão limitada, ownership por Location/Engine e leituras sem aquisição; preservar owners ativos e recibos.
- [ ] Medir recursos e reconexão no runtime nativo, registrar limites de P5 e P6, e encaminhar causa de OOM ao plano 0037. Não repetir limpeza P5.1.

As seções anteriores ao redirecionamento arquitetural, inclusive checklists de implantação OCI, são mantidas abaixo como evidência histórica; somente requisitos compartilhados compatíveis com as etapas acima permanecem aplicáveis.

## Contrato vigente e entregas incorporadas

**Atualização após Q1–Q6:** o
[plano Docker first, §13](../closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#13-revisão-dos-achados-e-sequência-de-fechamento--2026-11-15)
é o registro canônico de implementação e qualificação local. Q2 concluiu o build
gerenciado com `--directory` correto; Q3 corrigiu a seleção de modelos deprecated,
instalou a candidata corrigida e comprovou Notes pelo runner V2; Q4 qualificou
integração e retries limitados; Q5 comprovou restart, bootcheck, observação e TUI
nova, incluindo conferência visual de Bill. Q6 encerrou esse escopo local sem
encerrar automaticamente o incidente, F5/F6 ou a qualificação geral do controller.

Os registros antigos preservam o diagnóstico. A aquisição vigente é direta,
sob a ADR 0055, sem exigir alteração da allowlist legada do executor. As provas
abaixo pertencem à instalação e às fixtures identificadas no plano principal.

| Entrega | Uso neste incidente | Evidência consolidada e limite |
| --- | --- | --- |
| D1: renderer, socket/GID/staging, endpoint e Engine ID | P4 preserva placement/TLS/HOME; TUI sem socket | Q1/Q5 confirmam units, Engine e bootcheck; Q4 cobre integração isolada e recusa de divergência |
| D2: tools legado/V2 e dispatcher OCI | Distinguir interface, permissão, autoridade e saúde | Q2: build gerenciado; Q3: Notes pelo runner V2 corrigido. HTTP 410 anterior é histórico |
| D2: policy por entrega one-shot | Consumir autoridade sem montar chave privada de policy | Loaded=persisted comprovado; não repetir entrega inalterada |
| D3: aquisição direta e recovery por Engine/CID/owner | Adquirir imagem fixada preservando CAS/perfil | Deep Research adquirido; cinco tools, seis MCPs ready e bootcheck. Q4 cobre recovery isolado; Q5 confirma restart operacional |
| D4: atualização de instruções/skill | Preservar customizações locais | Fonte/asset/instalada coincidentes na qualificação |
| D5: fixtures e procedimento de deployment | Reusar identidades e resultados Q1–Q6 | Ambas as fixtures oficiais passaram em Q4; Q5 retornou à mesma Q4. Rollback geral/controller não foi qualificado por esse aceite |

Docker geral usa shell, CLI, Buildx e Compose pelo socket do Engine autorizado.
Manutenção tipada continua responsável por recibos, scan/SBOM e autorização;
scan de imagem exata é distinto de build e scan-only não autoriza promoção.
`image_build`/`image_remove` não são recriados. A ponte host permanece para
VCS, policy e manutenção; autorização local de imagem não altera a allowlist
legada nem promove um servidor. IDs de fixture não são evidência operacional.

## Objetivo e alcance

Eliminar a realimentação de reconexões MCP, reconciliar a autorização do Deep
Research e assegurar que os comandos operacionais usem o Engine correto. Depois,
qualificar uma imagem e recuperar a instalação Docker, preservando sessões,
dados, permissões e recursos das demais stacks. Bill autorizou P0 e, depois,
restaurar a disponibilidade e corrigir persistentemente launcher/Engine e a
autorização pelo fluxo suportado. Esta revisão incorpora a sequência pragmática
discutida em seguida; a edição do plano não executa remoção de imagens.

O agente tratado neste plano é o **Positronic**. O container
`percival-mcp-deep-research` da stack Percival/Nanobot é independente e deve ser
preservado. Identificar o MCP gerenciado pelo ID do registry (historicamente
`deep-research`), deployment e Engine, sem usar apenas o nome do projeto.

O [diagnóstico e suas evidências](../closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md#incidente-operacional--diagnóstico-de-2026-11-15) são o ponto de partida. Este plano é o registro técnico da correção: anotar resultados, identidades, decisões e desvios nas etapas abaixo, sem duplicar relatórios.

O fechamento de implementação e a qualificação Docker local estão registrados
em [Q1–Q6 do plano Docker first](../closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#133-etapas-restantes-q1q6).
Este plano incorpora as provas pertinentes em P3–P5, preservando P0, investigação
causal, reconciliação da limpeza e os demais critérios ainda não satisfeitos.

## Ordem de execução revisada

Preservar os identificadores P0–P6. A sequência de isolamento, correção,
instalação e reintegração foi executada e qualificada por Q1–Q6; reusar essas
provas sem novo build, restart, scan ou chamada paga apenas para aceite.

1. Concluir P0 e a parte de P5 referente à sessão histórica: identificar inputs,
   chamadas e efeitos incertos por IDs duráveis, sem replay automático.
2. Reconciliar P5.1 com a limpeza Docker já executada e com a ausência atual das
   imagens antigas; não repetir remoção para completar documentação.
3. Manter a investigação causal de memória com critérios próprios. As medições
   curtas P2/Q4/Q5 demonstram seus workloads e intervalos, sem explicar o OOM.
4. Consolidar P6 quando esses itens tiverem resultado ou encaminhamento explícito.

P0.1 contém o gatilho histórico. A correção P1/P2 e a fixture Q4 sob falha
persistente sustentam a contenção; a janela saudável Q5 sustenta a recuperação
operacional. Nenhuma delas autoriza retomar trabalho interrompido pelo crash.

## Evidência e hipóteses históricas

Os valores e o backend desta seção descrevem o diagnóstico anterior. Revalidar
a instalação antes de usá-los para decisões operacionais; a correção local de
reconexão não demonstra a causa do crescimento de memória.

- O processo `opencode` foi morto pelo limite de 5 GiB do container às 08:36; o mecanismo exato do crescimento de memória ainda não foi medido.
- Entre 08:02 e a queda, houve 5.948 falhas de aquisição de Deep Research. A falha publica evento que provoca snapshot e nova aquisição; o código instalado permite esse ciclo.
- O registry seleciona `b0a9fd2…`; a política carregada pelo executor aprova `55e0cec…`, e não há receita Deep Research na política de manutenção. Isso explica a recusa da configuração atual, sem explicar necessariamente falhas anteriores.
- O serviço tenta reiniciar no Engine Docker Desktop, enquanto a imagem e o container estão no Engine host. O container Percival da outra stack tem identidade e ciclo de vida independentes.
- O histórico mostra trabalho interrompido. A persistência não autoriza repetir automaticamente chamadas de provider, tools ou efeitos externos.

## P0 — Baseline e desenho verificável

- [x] Antes de qualquer alteração operacional, registrar horários, estado das units, Engine e contexto efetivos, IDs dos containers e imagens, configuração de deployment, versão, saúde, MCPs, sessões ativas e estado dos registros de execução. Revalidar o estado atual: os valores do diagnóstico são históricos.
- [x] Inspecionar audit, registros e recibos usando interfaces suportadas, sem expor secrets, prompts ou respostas. O grupo de sessão não contém tool call MCP nem receipt/request de efeito externo; preservar logs e dados, sem editar registry, policy privada ou registros de execução diretamente.
- [x] Comparar código do commit instalado com checkout e catálogo; identificar testes e fixtures relevantes, inclusive os limites de `InstanceState` e eventos por Location. Registrar regressão existente e custo por tentativa antes da mudança.
- [x] Definir recuperação de sessão a partir de estado durável: inputs, chamadas e partes incompletas foram identificados em 2026-11-16; o outcome do provider permanece incerto, sem retomada automática ou reenvio de efeito.

### Registro P0 — revalidação operacional, 2026-11-15, 12:07 UTC

**Deployment e disponibilidade.** A unit `positronic-docker.service` permanece
em `activating (start-post)` desde 12:07:45 UTC, com resultado do Compose
`success`; seu `bootcheck` ainda não terminou. No Engine host
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, o agente
`545a399002148f8701fd122071b2c8d971d45157b04df5d28f2085f94ef54922` está
`running`, `healthy`, `OOMKilled=false`, na versão e imagem já registradas,
com limite e MemorySwap de 5 GiB. HTTPS local em `127.0.0.1:4196`, usando CA
e Basic auth da deployment, respondeu `/global/health` como saudável. As seis
entradas globais continuam ativadas: agentmail, khan-calendar, notes, weather
e osm estão `ready`; `deep-research`, revisão 24, está `degraded` com
`connection-failed`. O reconciliador está ativo. A stack Percival/Nanobot
permanece independente; o container `percival-mcp-deep-research` não foi
alterado.

**Sessões e execução.** `/session/status` retornou mapa vazio. As listagens
padrão e consolidada retornaram 105 e 132 sessões, respectivamente. A sessão
recente `ses_e211d519ffferRi5xK86LiKFDJ`, no projeto
`/home/bill/Projects/percival-deep-research`, contém 17 parts de tool
concluídos, dois com erro e um `task` ainda marcado `running`; não há status
ocupado no servidor. Não há evidência suficiente para identificá-la como a
sessão do crash, então seu subagent não foi retomado nem interrompido. Os
cinco registros `mcp/executions/*/owner.json` correspondem aos containers dos
cinco MCPs prontos; não há execução registrada para Deep Research. Essa
observação não substitui a reconciliação dos parts da sessão original do crash.

O canal autenticado do executor respondeu `capabilities`; a política de
manutenção expõe `status` por ID, mas não oferece listagem de receipts. A
leitura local somente leitura encontrou 46 receipts e uma única receipt do
projeto Deep Research: build `failed` em `phase=build`, encerrada em
2026-11-15 01:19:36 UTC, associada a `ses_e2343746bffe4054vyfcheIXII`, não
à sessão do incidente. Nenhuma receipt de maintenance está pendente. O audit
`logs/audit.jsonl` registra, após a restauração, 6.010 lifecycle `started` e
6.008 `failed` entre 11:00 e 12:59 UTC, todos na etapa `acquire`; a falha
persistente continua gerando novas tentativas. Os dados de audit não incluem
sessionID/callID, portanto não permitem correlação por sessão. Nenhum registro,
receipt ou histórico foi editado e nenhum efeito externo foi reenviado.

**Limite e critério.** A indisponibilidade anterior era parcialmente uma
limitação do caminho de coleta: o endpoint correto com CA e autenticação
respondeu nesta revalidação. Contudo, a consulta não revelou a sessão exata
interrompida pelo OOM nem uma interface suportada para enumerar receipts de
executor. Para fechar P0, ainda é preciso localizar a sessão pelo evento
durável/audit sem inferir pelo título e estabelecer a relação entre seus
parts incompletos e qualquer efeito externo. P0.1 não deve começar enquanto
essa conferência não separar estados incertos de atividade corrente.

### Registro P0 — 2026-11-15, 09:03–09:05 UTC−03

**Estado operacional observado.** No Engine host `default`
(`unix:///var/run/docker.sock`), o agente continua encerrado, container
`545a399002148f8701fd122071b2c8d971d45157b04df5d28f2085f94ef54922`, imagem
`sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd`,
deployment `real-93f40474252a`, versão anteriormente identificada como
`0.1.0-dev.2818c8529be0`. `OOMKilled=true`, exit 137, limite e MemorySwap
de 5 GiB; último health check indisponível. O reconciliador
`88072041ff1af075417bdaa292519be680104fc2b7efc490f8eaae68c6cf7ded`
continua rodando na mesma imagem e registra reconciliação incompleta.
O contexto selecionado continua `desktop-linux`; sua listagem não mostrou
containers. `positronic-docker.service` está em auto-restart por falha do
Compose; o executor está ativo em `real-c97b2ffa6d3a`, com seu lock de
processo. A bridge entre deployments diferentes foi confirmada no diagnóstico
anterior e não é, por si, indício de falha.

**Limites da observação.** A tentativa de consultar a interface instalada
`positronic mcp server --help` terminou em conexão recusada ao endpoint de
health: o launcher depende do servidor parado. Assim, saúde atual dos seis MCPs,
sessões ativas, estado atualizado do registry e recibos/execuções pendentes não
puderam ser estabelecidos por essa interface. O executor ativo ou um lock de
VCS não demonstram, isoladamente, trabalho de sessão em andamento nem ausência
de efeitos pendentes. Não foram feitas mutações, reinício ou replay; os logs e
dados existentes permanecem no lugar. O diagnóstico vinculado contém as
evidências históricas de audit, revisão 24 e configuração Deep Research; esses
valores não são confirmação atual. Reconsultar interfaces suportadas e recibos
antes de qualquer reconciliação ou recuperação; não presumir estado vazio.

**Código e custo observável.** HEAD do checkout é
`1608f0020df2363fbcec9c509a43ccf78d5e63a8`; `git diff 2818c8529be0 HEAD`
dos dois arquivos MCP do ciclo não mostrou diferenças. Ambos constam de
`positronic/upstream/patches.json`, com patches da família 0042: alterações
exigem o fluxo auditado e catálogo previstos em P2. O estado MCP é por
`InstanceState`/diretório; `location-tools.ts` filtra eventos pelo diretório,
serializa refresh por mutex, mas cria uma fiber por evento. `refreshManaged`
serializa mutações, porém tenta novamente configuração idêntica falha;
`closeClient` publica evento mesmo sem cliente. Essa combinação explica a
realimentação, não prova a retenção de memória.

O audit histórico registrou 5.950 inícios em aproximadamente 2.067 segundos,
ou cerca de 2,88 tentativas/s e 0,35 s por início em média; são taxas
agregadas, não latência individual. Há também 5.948 falhas e 5.953 mensagens
de cada tipo no log, com filtros distintos. Não há medição anterior de CPU,
bytes de audit ou memória por tentativa; P2 deve medi-los em fixture equivalente,
sem inferi-los da taxa agregada. As fixtures reais em
`packages/opencode/test/mcp/location-tools-managed.test.ts`,
`location-tools-regressions.test.ts` e `test/fixture/mcp-v2*` oferecem ponto de
partida para o teste limitado de P1; distinguir isolamento de Location, geração,
concorrência e cleanup de transporte.

**Desenho verificável para P1/P2.** Sob falha persistente, após uma tentativa
inicial, leituras repetidas e eventos sem mudança efetiva devem manter a
contagem constante; reconnect explícito ou mudança de configuração/geração
permite uma tentativa adicional. Uma tentativa por servidor/Location por vez;
falha deve permanecer visível, e sucesso/remoção real deve atualizar tools.
Teste pré-patch com timeout e contador deve falhar de forma limitada. A medição
de P2 deve registrar duração, taxa de tentativas/eventos, bytes de audit, CPU
e amostras de memória antes/depois sob carga equivalente; crescimento não
explicado mantém investigação de OOM aberta.

**Recuperação de sessão.** O diagnóstico anterior examinou a sessão atingida e
três filhos diretos, sem chamadas Deep Research nos parts consultados; isso não
exclui outras operações externas nem resolve os inputs e chamadas em trânsito.
Após acesso suportado ao estado durável, identificar sessão e filhos, inputs
admitidos/promovidos/pendentes e parts de tool incompletos; correlacionar cada
operação externa com request ID, recibo e ownership pelo fluxo aplicável. Um
efeito sem resultado conclusivo permanece ambíguo e requer reconciliação, nunca
reenvio automático. Somente depois apresentar o estado ao operador para decidir
continuação; crash não autoriza nova chamada ao provider. P0 permanece aberta
para a inspeção suportada dos registros e recibos que o servidor indisponível
impediu, a ser concluída quando acesso seguro estiver disponível.

### Reconciliação da sessão OOM — 2026-11-16

Consulta autenticada somente de leitura à API da release instalada:
`GET /api/session?limit=1000&start=0`,
`GET /session/{sessionID}/message?limit=0`, `GET /session/status` e
`GET /api/session/active`. A listagem retornou 144 sessões. A sessão de trabalho
ativa no intervalo do crash é `ses_e211d519ffferRi5xK86LiKFDJ`, criada às
11:06:00Z; seu único input persistido é
`msg_1dee2b33c001TDFFCW3kFgH1xY`, às 11:06:01Z. Três sessões filhas foram
correlacionadas aos `task` parts do pai pelo session ID persistido em metadata
e pela ordem/horário de criação:

| Sessão filha | Input | `task` part no pai | Resultado persistido |
| --- | --- | --- | --- |
| `ses_e21140142ffepjvJ47XXqyYtqd` | `msg_1deebfef0001Rop5GMDFmimh09` | `tool_M2piPdYdi9qIMQkm2wtx04ym` | `running`, sem horário final; filho contém a mensagem incompleta `msg_1defe462d001TuZVQFZI3J69kc`, iniciada às 11:36:08.493Z, apenas com `step-start` e `reasoning` |
| `ses_e2113e96fffePpiTzRpRRtJqzW` | `msg_1deec16a3001qXsuuNHBiBEBXa` | `tool_tJKogQRxvaBIoiZLC08ArskZ` | `completed` às 11:35:36Z |
| `ses_e2113e7d6ffeSQL5dC0w77xzaG` | `msg_1deec183f001JzpKr4aR0m5csX` | `tool_HGESUoLJUp9eVejyTPJIRTXb` | `error` às 11:31:58Z |

O pai também conserva a mensagem assistente incompleta
`msg_1dee9f033001gT6kjTTsXZK9Zw`, contendo o `task` ainda `running`; não há
mensagens de usuário adicionais no pai ou nos filhos além dos quatro IDs acima.
O filho ligado ao `task` pendente tem 71 parts `read`, 17 `grep`, 7 `glob`, um
`bash`/`git status` e três `task` parts que terminaram em erro. Os outros filhos
também contêm somente ferramentas locais de leitura/busca, comandos `git`,
`uv` ou Python; seus parts de shell têm estado terminal. Nenhum dos quatro
históricos contém tool call MCP/Deep Research, ID de request de manutenção ou
recibo de efeito externo associado. Assim, os 46 receipts e o audit de aquisição
já inventariados não ganham uma operação atribuível a esta sessão.

Às 11:36:51Z o servidor foi morto por OOM; o filho ligado ao `task` pendente
teve atividade persistida 43 segundos antes. Essa proximidade, a relação de
parent/child e o part `running` identificam este grupo como a sessão interrompida
com alta confiança, embora não haja um evento de sessão que a vincule diretamente
ao registro do kernel. Na consulta atual, `/session/status` e
`/api/session/active` retornaram mapas vazios, mas isso não finaliza o part
`running` persistido nem comprova a saída do provider. A mensagem iniciada no
filho sem conclusão pode corresponder a uma chamada de modelo já enviada; a API
não informa se o provider a aceitou ou cobrou. Esse resultado permanece incerto.

Nenhum prompt, tool, provider, subagent ou request foi repetido ou retomado.
Não há efeito MCP identificado para reconciliar. Preservar a mensagem/part
incompletos e não reenviar a chamada de modelo: o outcome/cobrança não pode ser
reconstruído pela interface disponível. A inspeção da sessão e apresentação
das incertezas P0/P5 ficam concluídas; a causalidade do OOM e esse outcome de
provider continuam limites explícitos, sem impedir a classificação de que não
houve efeito Deep Research registrado.

### Tentativa posterior de restauração — 2026-11-15

Foi aplicado `systemctl --user set-environment DOCKER_CONTEXT=default` e
solicitado o início de `positronic-docker.service`. Compose iniciou o container
existente, observado como healthy; cinco containers MCP gerenciados iniciaram.
A unit permaneceu em `start-post`, aguardando o bootcheck dos MCPs ativados.
Não houve confirmação final de estabilidade ou prontidão do Deep Research.
O ambiente do manager systemd é uma medida transitória e ampla, a substituir
pela seleção de Engine explícita e restrita ao deployment em P4.

As consultas iniciais usaram incorretamente a porta host 4096; o deployment
declara **HTTPS em 127.0.0.1:4196**, mapeado para 4096 no container. O launcher
já lê `metadata.port`; portanto não há evidência de porta errada no launcher.
A consulta posterior a HTTPS/4196 também não confirmou acesso no contexto da
coleta. Revalidar no host com CA e autenticação do deployment, distinguindo
restrição do ambiente de coleta, indisponibilidade e erro de protocolo.
`positronic --version` tentou usar imagem no Engine selecionado pelo usuário,
confirmando que esse ramo do launcher ainda depende do contexto externo.
Não assumir que `positronic mcp server ...` é CLI de gestão nesta instalação:
o launcher atual encaminha argumentos ao attach da TUI. Identificar a interface
administrativa suportada antes da próxima operação.

## P0.1 — Isolamento do Deep Research

- [x] Identificar ID/revisão atual do servidor no registry, configuração efetiva, Engine, deployment, containers e operações/recibos pendentes. Preservar snapshot redigido da configuração e dados; registrar identidades das stacks alheias para comparação.
- [x] Desativar o servidor pelo gestor Positronic suportado (TUI, CLI administrativa real ou API autenticada), usando revisões atuais quando exigidas. Preservar instalação, mounts, secrets por referência e dados. Não editar registry ou arquivos privados diretamente.
- [x] Gestão pelo servidor disponível; caminho alternativo de recuperação não necessário. Não tratar remoção de imagem como desativação; não repetir reinícios sem limite enquanto a falha realimentar aquisições.
- [x] Confirmar que a configuração efetiva deixa de desejar o Deep Research em todos os contextos aplicáveis, que o reconciliador não o readquire e que o encerramento/recovery do seu transporte respeitou ownership. Medir tentativas e eventos em intervalo registrado; investigar pendências pelo fluxo suportado.
- [x] Preservar a stack Percival/Nanobot e as imagens em uso por ela. Manter imagem/configuração de rollback até a nova integração ser qualificada. Nesta etapa nenhuma imagem é eliminada.

### Registro P0.1 — isolamento aplicado, 2026-11-15

O agente Positronic está no Engine host `omarchy-main` (Engine ID
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`), container
`545a399002148f8701fd122071b2c8d971d45157b04df5d28f2085f94ef54922`, imagem
`sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd`,
healthy. O endpoint local HTTPS em `agent-server:4196` respondeu health com a
versão `0.1.0-dev.2818c8529be0`. A listagem autenticada de sessões retornou
132 registros históricos/consolidados e `/session/status` retornou `{}`; não
havia sessão ativa. Não há owner file de execução gerenciada para Deep Research.
Os 46 receipts examinados na revalidação P0 não continham operação pendente;
a receipt Deep Research encontrada era build falho, já encerrado. A sessão
antiga ainda não foi correlacionada ao crash, por isso P0 continua aberta.

Antes da mudança, a rota suportada `mcp/managed/inspect` retornou
`deep-research`, escopo global, revisão 24, configurationId
`444dc8b6-2736-4ed5-bb7a-1c83fb4ee297`, ativado, apontando para a imagem
local `sha256:b0a9fd2e48a34050d49b34fbc89a73a867aa5446092161218005da4ee6c6affc`.
O snapshot redigido preservou o perfil: rede bridge, bind read-only de
`/home/bill/.positronic/mcp/secrets/deep-research.env` em `/app/.env`, cinco
tools permitidas; os valores das três variáveis secretas não foram lidos nem
registrados. A stack independente Percival/Nanobot estava no mesmo Engine:
`percival-mcp-deep-research`, container
`1c9c4e7f084fc0f7cbdee527e9af5e5f3bde23fbfa1eb64bf6f070e4716fcc8b`, imagem
`sha256:52dc1bed7a890c04a188eb5f82ca0fa945479c22030a7b615cc7f0c019e83652`.

A mutação ocorreu pela rota administrativa autenticada
`POST /experimental/positronic/mcp/managed/command`, com
`{"action":"activate","id":"deep-research","activated":false,"revision":24}`.
O gestor confirmou revisão 25 e `activated=false`; não houve edição direta de
registry, policy, recibo ou arquivo privado. Imagem, configurationId, profile,
mount e secrets por referência foram preservados. A consulta seguinte mostrou
status `disabled`, runtime `not-started`, sem projetos retidos ou configurados
para esse MCP. Os outros cinco MCPs (agentmail, khan-calendar, notes, weather e
osm) estavam `ready`. Não havia container Positronic de Deep Research a parar;
nenhum recurso da stack independente foi encerrado.

O `positronic-docker.service` concluiu o bootcheck às 09:29:56 UTC−03,
exit 0, declarando somente os cinco MCPs restantes como ativados; a unit ficou
`active (exited)`. O endpoint de health permaneceu saudável após a reconciliação.

Entre o recibo de ativação comprometida às 12:29:55.107Z e a amostra cerca de
20 segundos depois, o audit não registrou eventos de lifecycle para
`deep-research` (zero tentativas novas). Isso confirma contenção no intervalo
observado, não qualifica a correção do ciclo, que permanece em P1/P2. Nenhuma
imagem foi removida; a imagem atualmente selecionada foi preservada como opção
de rollback. O container Percival/Nanobot manteve o mesmo ID, imagem e estado
`running` na verificação posterior.

## P1 — Regressão do ciclo e comportamento desejado

- [x] Criar teste com implementação real e servidor gerenciado de fixture que falhe na aquisição; reproduzir o ciclo evento → snapshot → aquisição. Demonstrar falha do teste antes do patch, com limite de tempo e contagem de tentativas para evitar teste infinito.
- [x] Definir e testar que leitura repetida de status, tools e snapshot não cria novas tentativas para a mesma configuração falha. Publicar mudança de ferramentas apenas quando o conjunto ou estado relevante realmente mudar; ausência de cliente anterior não é por si só uma mudança.
- [x] Preservar recuperação: reconnect explícito faz uma tentativa; alteração efetiva de configuração ou geração permite nova tentativa; sucesso divulga as tools; fechamento real remove as tools e sinaliza a mudança. Definir comportamento concorrente e garantir uma tentativa por servidor e Location por vez.
- [x] Exercitar erro inicial, erro após conexão, reconnect repetido, mudança de geração durante tentativa, desativação, múltiplos consumidores e cancelamento. Verificar que servidores saudáveis continuam utilizáveis e que falhas permanecem visíveis na TUI/API.

### Registro P1 — regressão de aquisição MCP, 2026-11-15

O teste novo em `packages/opencode/test/mcp/location-tools-managed.test.ts`
usa o serviço MCP real, inventário gerenciado real e servidor stdio fixture; a
aquisição e o lifecycle são substituídos por uma fixture contável e determinística.
Uma falha persistente evita qualquer acesso a Docker e limita o caso a uma
aquisição inicial e três ciclos de `status()`, `tools()` e `snapshot()`.

**Reprodução antes do patch.** Restaurando temporariamente a condição anterior
de `refreshManaged`, a verificação falhou: eram duas aquisições durante a
construção do consumidor, embora a primeira tivesse falhado. Essa falha foi
observada e a condição corrigida foi restaurada antes da verificação final.

**Comportamento corrigido e checks.** Com a mesma configuração e geração, os
três consumidores mantêm uma única tentativa, mantêm a falha visível no status
e não anunciam tools. Reconnect explícito faz uma tentativa, recupera o servidor
e publica uma mudança; disconnect com tools ativas remove-as e publica a
mudança. O teste passou após o patch. A suíte completa do arquivo afetado passou
(12 testes, 0 falhas); `bun typecheck` em `packages/opencode` passou.

A comparação de definições agora evita publicar `ToolsChanged` em notificações
com o mesmo conjunto, e fechamento sem tools ativas não publica evento. Os
Os casos complementares confirmam que reconnect repetido após sucesso não cria
outra aquisição; desativar/reativar altera a geração efetiva, remove tools
enquanto desativado e permite nova aquisição ao reativar. Os testes existentes
do mesmo arquivo mantêm os servidores saudáveis utilizáveis, verificam escopos
global/local em Locations distintas, erros de ferramenta e interrupção/cancelamento
de chamadas após conexão. A serialização de reconciliação permanece por
Location via semaphore do estado MCP. O teste de falha persistente é limitado a
leituras finitas; métricas prolongadas de recursos pertencem a P2.

## P2 — Implementação e limites de recursos

- [x] Corrigir o ciclo em `packages/opencode/src/mcp/index.ts` e, se necessário, `location-tools.ts`, mantendo isolamento por Location e o contrato de lifecycle/ownership MCP. Evitar disparo ilimitado de fibers; qualquer retry automático deve ser limitado, coalescido e testado. Não mascarar falhas nem ampliar autorizações.
- [x] Verificar cleanup de transporte com aquisição rejeitada, inclusive rejeição durante `close`, sem confundir falha de aquisição com cleanup pendente real. Preservar auditoria relevante e não inundá-la com leituras.
- [x] Em fixture isolada, manter falha persistente por intervalo definido, medir tentativas, eventos, crescimento do audit, CPU e memória, e comparar com baseline equivalente. Investigar retenção se o crescimento continuar; registrar método, duração, amostras e limites, sem afirmar que ausência de crescimento curto prova ausência de vazamento.
- [x] Rodar testes afetados e `bun typecheck` nos respectivos diretórios de pacote. Para fontes incorporadas, usar `positronic/scripts/positronic-fork.py`, regenerar catálogo e atualizar ADR da família aplicável conforme instruções do repositório; executar verificação de catálogo e arquitetura quando pertinentes.

### Registro P2 — ciclo e medição limitada, 2026-11-15

`location-tools.ts` agora mantém, por Location, no máximo um worker de refresh
para eventos `ToolsChanged`: eventos recebidos durante o refresh marcam trabalho
pendente, e o worker repete uma única vez sobre o snapshot atual. A falha de
refresh continua visível em log; nenhuma permissão ou retry automático foi
adicionado. `ManagedStdioTransport.close()` absorve somente a rejeição da
aquisição sem handle, mantendo rejeições do `stdio.close()` e do fechamento de
uma execução adquirida como falhas reais de cleanup. Falhas de aquisição seguem
no lifecycle audit como `started`/`failed`, incluindo código e etapa.

**Método e resultado.** A fixture usa inventário/manager MCP e transporte stdio
reais do teste; a aquisição OCI é substituída por sucesso ou falha sintética.
Cada janela executa 20 ciclos de `status`, `tools` e `snapshot`, publica 100
eventos `ToolsChanged`, e amostra `process.cpuUsage()` e
`process.memoryUsage()` antes, pico e depois. Na execução focada: janela falha
de 1.673 ms, zero aquisições adicionais, 0 bytes novos no `logs/audit.jsonl`,
CPU do processo Bun de teste 2.050 ms; RSS 631.169.024 / 722.014.208 /
603.852.800 bytes e heap 309.781.147 / 309.781.147 / 147.818.319 bytes.
Baseline saudável equivalente: 1.255 ms, mesmos 100 eventos, zero aquisições e
0 bytes novos no audit; CPU 1.072 ms; RSS 594.907.136 / 611.422.208 /
501.555.200 bytes e heap 147.818.319 / 173.577.831 / 173.577.831 bytes. A
tentativa única de reconexão entre janelas foi auditada e divulgou a tool.

São amostras curtas do processo Bun de teste, não da memória do container
Positronic. A queda do heap após a primeira janela é compatível com GC; picos e
RSS variam entre janelas. Os dados demonstram contagens e bytes de audit
estáveis neste workload, mas não excluem retenção de longa duração nem explicam
sozinhos o OOM operacional.

**Verificações.** Os quatro cenários P2 focados passaram. A suíte completa
passou uma vez com 15 testes e 0 falhas; outras execuções sob carga paralela
apresentaram falhas transitórias de conexão das fixtures, e uma execução falhou
somente por um limite de duração de relógio posteriormente removido. `bun
typecheck` passou em `packages/opencode`. `positronic-fork.py catalog` regenerou
o catálogo (27 patches; 1.414 caminhos alterados; 7.361 fontes gerenciadas) e
`positronic-fork.py verify` passou, cobrindo replay, ADR/testes, fontes e
fronteira de dependências.

## P3 — Revisão, reconstrução e autorização Deep Research

**Concluída localmente; registros de 2026-11-15 preservados abaixo.** A execução
partiu do Positronic recuperado e Deep Research desativado. Manter as
evidências desta integração neste plano e referenciar o plano do servidor
`/home/bill/Projects/percival-deep-research/docs/plans/2026-11-14-tools-batch-remediation.md`
para os contratos e checks próprios da aplicação.

### Registro P3 — revisão e limite operacional, 2026-11-15

**Revisão do servidor.** O checkout Percival está limpo em
`64e005491f63a907005276726a9fe64635023264`, árvore
`7bd9680edb6cea7b004fdaa511a64f294e7a0062`. O plano E5 associado registra que
o runtime corrige apenas DR-BATCH-02: toda resposta normal de
`research_quick_search`, inclusive vazia, recebe exatamente um
`UNTRUSTED_CONTENT_HEADER`; erros locais mantêm `Error:`. DR-BATCH-01 continua
sem causa demonstrada e sem patch. O candidato E5 foi construído localmente
como `sha256:b0a9fd2e48a34050d49b34fbc89a73a867aa5446092161218005da4ee6c6affc`
com labels version `3.0.1`, revision
`2159fe1ced4bfc7345ab489bf6a9d03b55324bc8`, plataforma `linux/amd64`;
conformance stdio e probe integrado de sucesso passaram em fixture. O probe
usa inferência simulada e não prova disponibilidade de provider. O build
gerenciado anterior falhou sem produzir imagem. Estes resultados qualificam
somente o candidato local e não autorizam sua seleção no Positronic.

**Estado desta sessão.** `positronic-docker.service` e
`positronic-docker-executor.service` estão ativos, e há listener local em
`127.0.0.1:4196`. O shell está no contexto Docker `desktop-linux`; esse Engine
não contém o candidato E5 nem a imagem baseline `sha256:55e0cec2…`. Portanto,
não foi presumido que ele seja o Engine host do deployment `omarchy-main`, nem
que as imagens do registro E5 estejam disponíveis para rollback. A chamada ao
launcher `positronic --help` tentou consultar health, mas o sandbox bloqueou a
conexão local; não foi obtido estado atual autenticado do registry, recibos,
policy/autorização ou configuração efetiva. O plano E6 de Percival também
registra que seleção, autorização e smoke real não ocorreram. Nenhuma imagem,
policy, registry, perfil ou runtime foi alterado nesta execução.

**Resultado e gates.** A revisão documental e de identidade disponível foi
realizada, mas P3 permanece aberta: não houve inspeção atual pela interface
suportada, reconstrução no caminho/Engine pretendido, verificação de
importações/runtime no Engine correto, handshake e descoberta de cinco tools
no deployment, prova de autorização para o comando efetivo, fixação por
identidade imutável, teste de recusa/CAS/ownership, nem quick search real. A
qualificação local E5 é reaproveitada sem repetir build ou testes; ela não
substitui esses gates. O próximo passo operacional é disponibilizar a sessão
Positronic autenticada e o Engine host `omarchy-main` no contexto autorizado,
então reler revisões e recibos antes de qualquer mutação. Não repetir pesquisa
paga `research_deep`; DR-BATCH-01 continua sem causa demonstrada.

### Registro P3 — candidata reconstruída e autorização, 2026-11-15

O Engine correto foi disponibilizado por `DOCKER_CONTEXT=default`, identificado
como `omarchy-main` (Docker 29.9.2). O build foi reproduzido no commit
`64e005491f63a907005276726a9fe64635023264`, árvore
`7bd9680edb6cea7b004fdaa511a64f294e7a0062`, em `linux/amd64`, com
`VERSION=3.0.1`, `GIT_SHA` explícito e `SOURCE_DATE_EPOCH=1794706976`. A
imagem resultante é
`sha256:3c8f1c6956158b6cb1069eb8994abbebde276dddb45eafd8b3523ceed50e24c2`;
labels OCI registram versão, commit, nome do servidor e patch de
query-processing. Imports necessários passaram dentro da imagem; stdout do MCP
permaneceu JSON-RPC e os logs foram para stderr.

O conformance stdio passou com `initialize`, `tools/list`, UID 1000 e as cinco
tools esperadas. `discover` pelo gestor retornou exatamente as cinco tools. O
probe integrado `pipeline_probe.py` não iniciou porque o checkout Nanobot desta
sessão não tinha `tzlocal`; nenhum segundo smoke pago foi feito.

A inspeção suportada confirmou a instalação anterior na revisão 25, baseline
`sha256:55e0cec2…` autorizado e disponível no mesmo Engine, configuração
original com rede bridge, mount RO de
`/home/bill/.positronic/mcp/secrets/deep-research.env` em `/app/.env`, três
variáveis por referência e cinco tools. Uma tentativa de `update-image` com
digest falso foi recusada. A candidata foi autorizada na revisão de imagens 26
e fixada por CAS; a configuração foi reaplicada pelo fluxo suportado após a
troca de imagem, preservando o perfil. O estado final é revisão 27, candidata
ativada e baseline preservado para rollback.

O smoke controlado executou uma única chamada real de `research_quick_search`
sobre `OpenAI`, com o mount de segredo existente e sem chamar `research_deep`:
`initialize` passou, a chamada não foi erro, retornou cinco resultados e o
envelope de conteúdo não confiável apareceu uma única vez no início. O texto
foi sanitizado; nenhum segredo foi registrado. A chamada usou o transporte
stdio da imagem aprovada, pois o CLI administrativo não expõe `tools/call`.

**Gate aberto naquela coleta, resolvido posteriormente.** A unit `positronic-docker.service` permanece em
`activating (start-post)` aguardando o bootcheck, e não apareceu um container
Positronic persistente de Deep Research no Engine; somente a stack Percival
independente continua em execução. Assim, qualificação da imagem,
autorização, CAS, perfil, descoberta e smoke estão concluídos, mas a
reconciliação durável do executor do agente ainda não está comprovada. Não
declarar P3 completa nem prosseguir para limpeza de imagens até o bootcheck
concluir com Deep Research pronto, ou até o diagnóstico suportado explicar e
corrigir essa divergência.

- [x] Revisar fonte, commit, Dockerfile, dependências fixadas, entrypoint, transporte stdio, ferramentas e envelopes, incluindo a remediação de batch. Distinguir defeito do servidor, recusa de aquisição pelo executor e defeito de reconexão do agente; DR-BATCH-01 requer evidência própria.
- [x] Construir candidata pelo caminho versionado do projeto, com commit/tree/dirty state, build record e identidade OCI registrados. Validar runtime, importações e dependências necessárias dentro da imagem; manter stdout exclusivo do protocolo e logs em stderr.
- [x] Em fixture isolada, verificar inicialização, handshake MCP, descoberta das cinco ferramentas esperadas e schemas/envelopes. Fazer uma chamada controlada compatível com o escopo e custos autorizados; registrar resultado sanitizado. Não usar health de container de outra stack como prova do stdio desta candidata.
- [x] Exigir êxito dos checks afetados e evidência funcional antes da seleção no agente. Se falhar, manter desativado, preservar diagnóstico e corrigir a candidata; não promover apenas porque o build terminou.

- [x] Inspecionar registry, revisão, configuração, autorização da imagem, política/receitas e recibos atuais pela interface suportada. Confirmar imagem candidata, baseline e disponibilidade para rollback no mesmo Engine; não presumir que autorização local de imagem altera a política do executor.
- [x] Confirmar o backend direto entregue em D3 na instalação e a aquisição pelo gestor/reconciliador com a imagem selecionada. Preservar rede, mounts, ambiente, tools e fronteira de segurança; diagnosticar divergência de backend sem editar registros privados.
- [x] Reler a identidade imutável da candidata fixada pelo gestor: ID completo para `local-image` ou digest suportado para imagem de registry. Preservar CAS, backup e configuração; no backend direto, comprovar seleção/autorização e aquisição sem exigir atualização da allowlist legada. Não ativar antes da qualificação aplicável.
- [x] Em fixture, provar que imagem aprovada e perfil idêntico são aceitos, alterações não autorizadas continuam recusadas e uma troca autorizada preserva CAS/ownership. Reconciliar quaisquer resultados ambíguos antes de reenviar operações.
- [x] Após recuperação operacional, verificar handshake e cinco tools; uma única quick search pública pode verificar o envelope se estiver no escopo autorizado, registrando resultado sanitizado. Handshake não prova execução do pipeline. Não repetir erros ambíguos nem executar pesquisa profunda paga como teste implícito; DR-BATCH-01 continua sem causa demonstrada.

**Conclusão P3 — 2026-11-16.** Os itens acima reutilizam a qualificação da
imagem Deep Research `sha256:3c8f1c69…` e sua aquisição direta comprovada em
[§12.4 do plano principal](../closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#124-v3--deep-research-e-retries).
O bootcheck host de Q1 e o restart/bootcheck Q5 satisfazem o último critério:
seis MCPs prontos, inclusive Deep Research, no mesmo Engine. P3 concluída;
DR-BATCH-02 implantada localmente. O smoke funcional foi via stdio da mesma
imagem, não uma nova chamada mediada pelo agente; essa evidência foi reutilizada.
As revisões e owners de §12.4 são os observados naquela coleta, não valores a
reaplicar. A baseline disponível em P3 deixou de existir após a limpeza
posterior (P5.1); isso não desfaz a prova histórica nem oferece rollback atual.
DR-BATCH-01 e a causa do OOM continuam sem correção demonstrada.

### Registro P3 — autorização do executor bloqueada, 2026-11-15

Após a ativação da candidata, a consulta autenticada a
`/experimental/positronic/mcp/installed` mostrou `deep-research` em
`status=degraded`, com `cause=connection-failed` e
`message=execution-acquire-failed (acquire)`. O reconciliador não criou um
container Positronic persistente; a stack Percival independente permaneceu
inalterada. O bootcheck continua em `activating (start-post)` porque exige
`ready` para todos os MCPs ativados.

A autorização local da imagem nova e o `update-image` do gestor foram
concluídos, mas não atualizaram a autorização do comando efetivo do executor.
O snapshot do executor ainda contém o comando de `deep-research` com a imagem
baseline `sha256:55e0cec2…`, demonstrando a separação entre autorização local
da imagem e autorização gerenciada do executor.

Foi tentada uma submissão pelo comando documentado
`positronic mcp maintenance submit` com request-id estável, mas o binário
administrativo instalado não expõe `maintenance`, `image_job` ou
`image_authorize`; ele oferece somente `opencode mcp server`. Nenhum recibo foi
criado, nenhum retry cego foi enviado e nenhum arquivo privado de executor,
registry ou policy foi editado. O caminho suportado restante é executar
`image_scan`/`image_job`/`image_authorize` em uma sessão Positronic que tenha o
runtime toolset habilitado, ou instalar/expor a CLI administrativa compatível.

**Impedimento histórico, substituído pelo critério vigente abaixo.** P3 não podia ser encerrada até que esse fluxo
produza um recibo `succeeded` para `percival-deep-research`/`canonical`, a
autorização do executor seja aplicada pelo mesmo request-id, o reconciliador
gere o comando com o digest novo e o bootcheck confirme os seis MCPs em
`ready`. A imagem, o perfil, o baseline de rollback e a evidência funcional
permanecem preservados enquanto o impedimento é resolvido.

**Revisão de encaminhamento — 2026-11-15.** O
[plano Docker first](../closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md) registra a
decisão ampliada de Bill e assume a investigação/correção das superfícies de
acesso. A exigência acima de novo recibo `succeeded` como solução obrigatória
para aquisição fica condicionada à revisão do contrato real: no checkout,
`MaintenanceJobs.authorizeImage` chama `managed.authorizeLocalImage` e rejeita
scan-only; isso não comprova atualização da allowlist do executor. Priorizar a
rota direta qualificada já prevista na ADR 0055 e identificar o backend e a
razão concreta da recusa antes de construir ou escanear novamente. P3 permanece
aberta para aquisição efetiva, runtime ready e bootcheck dos seis MCPs.

**Critério de P3, satisfeito pela conclusão acima.** Reusar a candidata e o smoke registrados quando a
identidade e os inputs forem os mesmos. Reler registry, perfil, revisão e
autorização pelo gestor; comprovar backend direto tanto no servidor quanto no
reconciliador, Engine/CID/owner corretos e aquisição da imagem fixada. Não exigir
novo build ou recibo de manutenção para atualizar a allowlist do backend antigo.
Se a instalação ainda usar esse backend, registrar a divergência e aplicar o
deployment qualificado em V1. P3 operacional fecha com handshake, cinco tools,
prontidão dos seis MCPs pretendidos e bootcheck; observação e reintegração seguem
em P5/V3. DR-BATCH-01 e a causa do OOM conservam critérios próprios.

### Registro P0/P3 — preparação local de recuperação, 2026-11-15

A revisão do checkout confirmou que `MaintenanceJobs` conserva a identidade do
request e reabre o mesmo recibo após restart; payload divergente com o mesmo ID
é conflito. A prova de scan mantém imagem, SBOM e gate no recibo, mas recusa
`authorize` e `remove`; portanto scan não pode promover a candidata.
`UpdateLedger` confirma que um processo que perde a resposta relê o estado
durável e que um estado ambíguo bloqueia novas admissões até reconciliação
manual. Essas garantias foram executadas em diretórios temporários, sem Engine,
registry, policy privada ou sessão instalados.

Para a recuperação operacional, o identificador da sessão deve vir da consulta
durável suportada. Para cada part de tool incompleto, registrar somente IDs de
sessão, mensagem, chamada, request, recibo e owner quando existirem; consultar
o mesmo request antes de nova submissão. Resultado ausente permanece ambíguo e
encerra a recuperação sem reenviar provider, tool ou aquisição. A candidata
Deep Research já qualificada em isolamento, seu baseline e a imagem fixada
permanecem como evidências; não foi feito novo build, scan ou quick search. A
causa do OOM continua sem medição causal e a reconciliação da sessão instalada
continua pendente.

## P4 — Identidade do Engine no ciclo de vida

**Concluída no recorte local — 2026-11-16.** D1 e seus checks, Q1, Q4 e Q5
cobrem configuração, Engine explícito, integração systemd, attach e restart.
O label Compose `sha256:cf3a0cdd…` continua sem explicação; a imagem efetiva
inspecionada e o Compose selecionado correspondiam à Q4. Esse limite não foi
tratado como falha operacional nem como prova do significado do label.

- [x] Gerador/launcher selecionam o Engine do deployment e verificam identidade;
  runtime observado usa o Engine correto mesmo com contexto externo divergente.
- [x] Fixtures D1 cobrem contexto alternativo, conflito e indisponibilidade;
  Q4 executou as fixtures oficiais com recusa de divergência no Engine real.
- [x] Renderer, units e launcher versionados foram verificados; Q1 conferiu os
  arquivos host-owned e Q5 confirmou restart/bootcheck da release final.
- [x] Ramo `--version`, porta host, HTTPS/CA, autenticação e placement do attach
  foram verificados pelos checks D1/Q4 e pela TUI Q5. A operação qualificada
  seleciona o Engine pelo deployment, sem depender do override global transitório.
- [x] P0.1 comprovou bootcheck com Deep Research desativado e cinco MCPs prontos;
  Q1/Q5 comprovaram os seis após reintegração, sem relaxar readiness.

## P5 — Qualificação e recuperação operacional

**Decisão posterior do owner:** a sequência vigente para fechar a qualificação
Docker first é Q1–Q6 de [§13 do plano principal](../closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#13-revisão-dos-achados-e-sequência-de-fechamento--2026-11-15).
A imagem atual é a única base viável informada por Bill. Requisitos históricos
abaixo de voltar a uma release anterior defeituosa não são gates desse
fechamento local. Preservar imagem/configuração atuais e provar retorno à mesma
base após restart. A qualificação geral do controller P6 mantém seus próprios
contratos; dispensar rollback anterior não comprova esse mecanismo nem autoriza
ignorar pedido/barreira ativa. Reconciliação da sessão OOM continua separada.

A recuperação já executada está em Q1–Q6 do plano principal. A instalação Q3.c
pelo controller teve pedido terminal `succeeded`; a promoção Q4 posterior foi
registrada separadamente em Q5 e não qualifica genericamente controller/rollback.
A sessão V2 Notes passou; as duas fixtures oficiais foram executadas em Q4;
o restart Q5 e a TUI nova passaram. Os ensaios históricos com HTTP 410 e os
requests rolled-back não foram reenviados.

A imagem Q4 instalada e sua configuração são a base local aceita. Antes de
qualquer mutação futura, reler seleção, ledger/barreira e disponibilidade de
recuperação: a limpeza posterior removeu as baselines antigas (P5.1).

- [x] Revisar os deltas e construir candidata Docker pelo pipeline versionado, com commit, source tree, dirty state, build record, versão e digest registrados. Executar smoke e fixtures pertinentes em deployment isolada, incluindo MCP falho e Engine alternativo. Reutilizar checks anteriores não invalidados.
- [x] Imediatamente antes do corte, inspecionar estado e sessões novamente; conferir backups consistentes, rollback de imagem/configuração e compatibilidade de eventos/migrações. Preservar HOME, projetos, TLS, bridge, Journal, perfis e recursos Nanobot/Percival. Não parar serviços ou sobrescrever estado enquanto houver trabalho ativo sem coordenar sua interrupção.
- [x] Aplicar o procedimento suportado de deployment e reconciliação do executor/autorizações, com revisões atuais e ownership. Se houver registros órfãos, usar somente recovery suportado após verificar identidade e ausência de execução viva. Registrar cada comando operacional, recibo, resultado e identidade sem secrets.
- [x] Confirmar Engine, versão/digest, health, todas as conexões pretendidas e TUI recém-aberta. Acompanhar intervalo registrado de observação sob falha MCP controlada e uso normal: tentativas/eventos limitados, memória e CPU estáveis no período, audit sem tempestade e ferramentas saudáveis funcionais. Comparar com baseline; não declarar resolvida a causa de memória se os dados não sustentarem. Conclusão instrumentada em 2026-11-16 abaixo; a causa do OOM permanece aberta.
- [x] Depois de P3, reler revisões e ativar Deep Research pelo gestor suportado; confirmar que a identidade executada coincide com a candidata autorizada, handshake e cinco tools. Validar a chamada controlada e observar tentativas, eventos, audit, CPU e memória pelo intervalo registrado. Se houver falha, desativar pelo gestor e reconciliar operações incertas antes de rollback.
- [x] Inspecionar sessão interrompida e apresentar seu estado e operações incertas. A reconciliação de 2026-11-16 identificou a sessão/filhos e um turno de provider sem outcome consultável; nenhum efeito MCP foi registrado e nada foi reenviado. Qualquer continuação permanece separada e não ocorre automaticamente.
- [x] Se falhar, interromper a promoção, reconciliar operações e restaurar a deployment anterior pelo procedimento suportado, preservando dados novos. Registrar limites do rollback, versão, health e estado MCP; não restaurar histórico de sessão automaticamente. Não houve falha da deployment instalada nem gatilho de rollback; a falha sintética foi recuperada dentro da fixture. Nenhum rollback de produção/controller foi executado ou qualificado.

### Conclusão P5 instrumentada — 2026-11-16

A identidade operacional foi confirmada no Engine `omarchy-main`,
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`: servidor, reconciliador e TUI usam a
release `0.1.0-dev.bd0fc500bba6`, imagem
`sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`,
build record `sha256:8d86a5bccdb036338567dd9a2c26c7c0b7539cf843ba1c3cb76ed862e05d2a08`.
O `positronic --version` no container e o `bootcheck` host-only concordaram; o
bootcheck retornou os seis MCPs ativados como prontos: AgentMail, Khan Calendar,
Deep Research, Notes, Weather e OSM. O servidor permaneceu healthy, sem OOM ou
restart. Engine, digest e seis MCPs também foram conferidos depois da fixture.
Q5 já contém a validação visual de Bill na TUI recém-aberta e a sessão Notes
funcional; a fixture abaixo repetiu a navegação `/mcp-navigator` em container
isolado com o mesmo digest. Não foi necessário novo prompt ou chamada paga.

Para medir CPU/memória/audit sob falha sem interromper os MCPs instalados, foi
executada uma cópia temporária instrumentada da lógica de
`docker-deployment-fixture.py`, sem alterar o arquivo versionado. Como o bundle
Q4 presente no deployment apontava metadados de outra imagem, a cópia aceitou
somente a identidade imutável do digest Q4 confirmado por Compose e Docker; essa
execução comprova comportamento no runtime isolado, não repete a validação do
build record nem é declarada como execução oficial do script. A unit, HOME,
rede, containers, imagem MCP sintética e IDs foram exclusivos desta execução no
Engine acima.

No cenário `list-error`, a fixture permaneceu `degraded` por 51 s. Nove leituras
somente de status/inventário observaram uma reconexão explícita e três retries
automáticos, totalizando quatro eventos `create`. O container do servidor teve
uma amostra normal de 489,1 MiB e 16,45% CPU; durante a falha, a memória variou
de 484,8 a 507,8 MiB e CPU de 1,12% a 18,54%. O audit isolado cresceu 2.340
bytes no período. Depois, configuração foi restaurada, o MCP voltou a `ready`,
a TUI `/mcp-navigator` passou, Global→Local e restart/reconciliação passaram, e
a fixture confirmou ownership novo. Unit, containers, rede e imagem sintética
foram removidos; nenhuma sobra `positronic-p2-*` foi encontrada. A base Alpine
baixada exclusivamente para a fixture também foi removida após confirmar zero
containers que a referenciavam.

Em uso normal após a fixture, duas amostras separadas por 30 s mostraram o
servidor entre 2,196 e 2,23 GiB de 5 GiB, CPU entre 1,31% e 5,77%, e o
reconciliador em aproximadamente 13 MiB de 256 MiB. O `audit.jsonl` instalado
permaneceu em 633.257.658 bytes, com mtime `2026-11-16T17:00:58.153Z`, sem
crescimento no intervalo observado. A janela Q5 anterior mediu o mesmo servidor
entre 1,86 e 1,89 GiB por três snapshots de 60 s. A memória atual ficou cerca
de 0,3 GiB acima daquela janela, mas estável nesta observação curta e abaixo do
limite; a diferença e a causa do OOM continuam sem explicação causal. Não se
atribui esse delta a leak, cache ou retry sem medição adicional.

Não houve falha operacional que exigisse interromper promoção ou restaurar a
deployment. A falha deliberada ocorreu somente no MCP sintético e foi recuperada
antes da limpeza. A release Q4 e a configuração instaladas permaneceram no
Engine correto; o resultado não qualifica rollback genérico nem controller P6.

### Registro operacional histórico V1–V3 — 2026-11-15, 20:56–21:18 UTC

Este registro resume somente o recorte deste incidente. Identidades completas,
call IDs, request IDs, comandos e limites estão em §12 do
[plano Docker first](../closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md), que é o
registro técnico único da qualificação. A candidata instalada é
`0.1.0-dev.87e97929d4c1`, imagem
`sha256:3f52aeb02c362c472b8ecf63ec02d158ea834efb2e7013f02e5e7f1400ec168e`,
no Engine `omarchy-main`/`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`.
Não houve build da release, corte, restart, rollback, alteração de policy,
quick search adicional ou efeito na stack Percival.

| Critério | Estado na coleta histórica | Evidência/limite |
| --- | --- | --- |
| P3: imagem, autorização e perfil | Satisfeito | Revisão 27, imagem `sha256:3c8f1c69…`, revisão `64e00549…`, baseline `55e0cec2…` preservado; bridge, mount RO e cinco tools inalterados |
| P3: aquisição direta | Satisfeito | Servidor/reconciliador com backend `direct`; owners `9b001004…` e `d4bf271d…` adquiridos no Engine correto, com CIDs `5ebc9134…` e `4a32a9c7…` e nonce comum do servidor atual |
| P3: handshake/tools/readiness | Satisfeito | Seis MCPs `ready`, cinco tools Deep Research na sessão e discovery/conformance históricos da mesma imagem; quick search anterior reutilizada |
| P3: bootcheck host | **Concluído** | Bill executou o launcher no host; retornou versão `0.1.0-dev.87e97929d4c1` e os seis MCPs habilitados. Código de saída não foi informado separadamente; detalhes em §13.4 do plano principal |
| P4: Engine explícito | Satisfeito no runtime observado | Socket Unix e Engine ID conferidos mesmo com `DOCKER_CONTEXT=desktop-linux` divergente; nenhum mount de socket nos MCPs |
| P4: units/launcher/restart | **Parcial** | Units/drop-ins, bootcheck e restart da versão atual executados; health preservado e seis leases MCP readquiridas pelo novo processo. Configuração host-owned do controller aponta para a Compose atual; controller `inactive` é normal sob demanda. Restart final da candidata Q3.c/TUI nova continua pendente |
| P5: policy/skill | Satisfeito | `authorityConfigured=true`, revisão policy loaded=persisted `09845563…`; skill fonte/asset/instalada `14729fa9…`, anterior preservada em backup |
| P5: Docker/maintenance | **Parcial** | Build/staging/inspect/logs/exec/copy/bind/rede/Compose/stop/start diretos concluídos e recursos removidos; scan Notes `succeeded`, sem HIGH/CRITICAL; build separado `policy-denied`, sem job |
| P5: sessão V2 | **Parcial/bloqueado** | Sessão/mensagem persistidas e provider iniciado, mas `provider-step-failed`, zero tool calls; nenhum retry/wake |
| P5: observação | Parcial | 32,027 s sem novos eventos/tentativas Deep Research ou crescimento do audit; memória/PIDs estáveis na janela, todos OOM=false |
| P5: recovery/sessão histórica | **Aberto no incidente** | Sessão OOM e operações ambíguas não foram retomadas. A ausência de `93f40474…` e a qualificação de rollback/controller deixam de bloquear o fechamento Docker first por decisão de Bill (§13); não são marcadas como prova realizada |

**Atualização P5 — 2026-11-16.** O snapshot acima foi supersedido para o
recorte Docker first por Q1–Q6. Build, aplicação e preflight estão comprovados
nos três primeiros itens; a dispensa de rollback anterior defeituoso é decisão
de Bill, não teste realizado. O item composto de recursos permanece parcial:
Q4 comprovou limite de retries na fixture OCI por 51 s; Q5 observou saúde,
memória e ausência de churn/OOM em uso normal. P2 contém CPU/memória da fixture
Bun; não há medição de CPU operacional equivalente sob falha na Q4/Q5 nem
explicação causal do OOM. A reconciliação da sessão histórica continua aberta.
Rollback condicional não foi necessário em Q5 e não é declarado executado.

**Contenção instalada em Q4 e contrato confirmado no checkout.** Há dois
controles diferentes. No serviço MCP da aplicação,
`packages/opencode/src/mcp/index.ts` serializa refresh por Location e não
repete uma aquisição que falhou enquanto comando/geração permanecem iguais;
reconnect explícito ou mudança efetiva do comando permite uma tentativa nova.
`packages/opencode/src/mcp/location-tools.ts` coalesce eventos `ToolsChanged`
para no máximo um worker de refresh por Location. Esses controles são cobertos
pelos testes MCP do pacote.

No companion OCI, `positronic/runtime/mcp-reconcile.ts` envia no máximo três
ações `reconnect` por chave `[directory, server.id]` enquanto o runtime não
observa `ready`. O contador é somente memória do processo: reiniciar o
companion o zera; observar `ready` também o zera. A implementação não inclui
geração/configuração na chave nem zera o contador quando elas mudam. Assim,
depois de esgotadas as três ações, uma mudança de configuração, sozinha, não
restabelece tentativas do companion até ele observar `ready` ou reiniciar.
Isso não impede a tentativa disparada internamente pelo MCP quando ele observa
uma nova geração, mas significa que o limite OCI não é uma garantia durável nem
uma política de retry sensível à geração.

Na fixture OCI `list-error`, dez leituras em 51 s observaram quatro eventos
`create`: a reconexão inicial e no máximo três ações adicionais do companion.
Essa prova confirma o limite naquele processo e workload; não induziu falha no
Deep Research operacional, não testa o reset por mudança de geração e não
demonstrou a causa do OOM.

## P5.1 — Limpeza das imagens obsoletas

- [ ] Somente após a reintegração qualificada, inventariar imagens Deep Research por ID/digest no Engine pretendido e cruzar referências com containers ativos/parados, configurações Positronic, stack Percival/Nanobot e opção de rollback. Registrar lista exata e motivo de elegibilidade de cada remoção.
- [ ] Remover apenas as imagens identificadas como obsoletas e sem referências necessárias, pelo fluxo suportado aplicável. Preservar a candidata em uso e uma opção de rollback identificada; se uma imagem estiver compartilhada ou em uso, registrar e mantê-la. Não usar prune global ou remoção forçada para vencer referências.
- [x] Registrar recibos/resultados e confirmar que a imagem fixada, a saúde do Positronic, os MCPs pretendidos e as stacks independentes permanecem coerentes. Não remover volumes, secrets, configurações, dados ou histórico de sessão como parte da limpeza de imagens.

### Limpeza posterior autorizada — 2026-11-16

Após o fechamento Q6, Bill solicitou auditoria e remoção de imagens antigas e
cache Docker no PC. Essa instrução ampliou o escopo para limpeza geral do Engine;
a operação executou `docker image prune --all --force`, `docker buildx prune
--all --force` e `docker builder prune --all --force`. Não foi a limpeza seletiva
original de P5.1, e não há lista individual prévia de elegibilidade/remoção para
marcar seus três itens integralmente concluídos.

No Engine `omarchy-main`, imagens passaram de 74 para 13, de 21,22 GB para
6,726 GB; o build cache reportado passou de 80,24 GB para 0 B. Os 21 containers
e seis volumes foram preservados; a limpeza de cache libera disco e não prova
liberação de RAM. Docker Desktop não foi auditado: seu socket estava ausente.

A consulta somente leitura desta revisão confirmou servidor Q4 healthy,
reconciliador Q4, Deep Research gerenciado `sha256:3c8f1c69…` nas duas Locations
e serviços Percival/Nanobot em execução. `docker image inspect` confirmou a
**ausência** da baseline Deep Research `55e0cec2…`, do candidato E5 `b0a9fd2…`
e da antiga base Positronic `3f52aeb0…`. Portanto, afirmações anteriores de
baseline preservada descrevem apenas o momento da coleta. Não existe rollback
local comprovado para essas imagens após a limpeza; nenhuma restauração futura
pode pressupor sua disponibilidade.

**P5.1 reconciliada com desvio — 2026-11-16.** A limpeza global já executada
foi confrontada com o contrato original e com o estado atual do Engine. A
operação preservou containers, volumes e imagens em uso, mas não produziu uma
lista por imagem com elegibilidade, referências e resultado de remoção. As
imagens antigas identificadas acima estão ausentes; a base Q4 e os MCPs em uso
continuam presentes e saudáveis. Não é possível reconstruir retrospectivamente
quais imagens foram removidas nem afirmar que a opção de rollback foi
preservada. Assim, os dois critérios de limpeza seletiva não foram satisfeitos;
P5.1 fica encerrada por reconciliação documental do desvio, sem nova remoção ou
reconstrução de imagens históricas. Uma recuperação futura exige obter e
qualificar uma imagem compatível por procedimento próprio.

## P6 — Encerramento

**Registro histórico da revisão — 2026-11-15.** Incorporadas as entregas do checkout
até `45ae4c3437`, seus limites e o encaminhamento V0–V3. Reusadas as evidências
locais registradas no plano Docker first; esta alteração é documental, sem
build, instalação, provider, scan ou operação no agente. P0, P3/P4 operacionais,
P5/P5.1/P6, investigação OOM e DR-BATCH-01 permanecem abertos nos critérios
aplicáveis. Verificação desta edição: revisão do diff e `git diff --check`.

- [x] Registrar neste plano resultados efetivos, contagens, métricas, versões, testes, limitações e riscos residuais; atualizar contratos/ADR/capabilities apenas se mudarem. Referenciar este plano no diagnóstico anterior.
- [x] Encerrar o escopo local quando a regressão falhar antes e passar depois, a recuperação estiver qualificada, autorização e Engine estiverem coerentes, não houver tempestade nas janelas observadas e o estado da sessão estiver esclarecido. A causa interna do OOM não foi identificada e permanece risco histórico documentado; isso não invalida a contenção qualificada nem é declarado resolvido.
- [x] Consolidar a sequência de isolamento, recuperação, revisão/build, reintegração e reconciliação da limpeza em P0–P5.1 e Q1–Q6. Registrar que a limpeza foi global, sem inventário individual, e removeu imagens que serviriam de rollback; a imagem Q4 em uso está preservada. Enumerar explicitamente os limites residuais, sem inferir qualificação de controller/rollback.

### Consolidação desta revisão — 2026-11-16

Q1–Q6 estão encerradas no
[plano principal](../closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#133-etapas-restantes-q1q6),
que conserva as evidências completas. A base aceita é a release Q4
`0.1.0-dev.bd0fc500bba6`, imagem
`sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`,
Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`. P3/P4 foram reconciliadas com
essas provas; não exigem novo ciclo operacional. Os 12 MCPs de Q5 são os seis
servidores em duas Locations legítimas, não duplicação nem órfãos.

P6 está encerrado para o escopo local deste plano, com os limites abaixo aceitos e
registrados. O fechamento não declara que a causa do OOM foi identificada, que
o outcome/cobrança do provider foi recuperado, nem que rollback genérico ou
controller foi qualificado.

- [x] identificar a sessão histórica atingida pelo OOM e esclarecer inputs,
  parts incompletos e efeitos incertos sem replay automático (P0/P5). A chamada
  de provider sem outcome confirmado está documentada acima e não será repetida;
- [x] investigar a evidência causal disponível para o OOM; causa interna do
  crescimento de memória não identificada, conforme registro abaixo;
- [x] reconciliar P5.1: limpeza ampla preservou os recursos em uso, mas removeu
  imagens históricas de rollback sem inventário individual. O desvio foi
  documentado; não se infere qualificação de controller/rollback.

**Pendências e limites residuais:** causa interna do OOM não identificada; o
turno de provider interrompido permanece sem outcome consultável e não será
repetido; inventário imagem a imagem da limpeza não pode ser reconstruído; não
há rollback local comprovado para as imagens removidas; controller/rollback
genérico não foi qualificado. A release Q4 e o estado operacional saudável
observado permanecem a base local aceita. Qualquer recuperação que dependa de
uma imagem removida requer obtenção e qualificação explícitas antes do uso.

DR-BATCH-02 foi entregue no Positronic; o
[plano da aplicação](../../../../../percival-deep-research/docs/plans/2026-11-14-tools-batch-remediation.md)
reutiliza P3 e Q1–Q6 para concluir E6. DR-BATCH-01 permanece encerrada sem patch
naquele escopo, com critérios próprios de reabertura. OOM, label Compose sem
explicação e F5/F6 não são declarados resolvidos.

Esta revisão altera somente documentação e reutiliza as provas existentes.
Verificação: revisão de escopo, referências locais e `git diff --check`.

### Investigação causal do OOM — 2026-11-16

Consulta somente de leitura ao journal persistente do kernel no boot `-3`, em
`2026-11-15 08:36:50` America/Sao_Paulo, recuperou o evento completo do incidente.
O `memory cgroup` do container
`545a399002148f8701fd122071b2c8d971d45157b04df5d28f2085f94ef54922` estava em
`usage=limit=5.242.880 kB`, sem swap (`usage=limit=0 kB`) e `failcnt=2.957.943`.
O kernel registrou `CONSTRAINT_MEMCG` e matou `opencode` PID 3612 com
`anon-rss=4.958.744 kB`. As estatísticas do cgroup atribuem aproximadamente
4,83 GiB a páginas anônimas, 176 MiB a memória de kernel e apenas 196 KiB a
cache de arquivos; os processos Bun auxiliares tinham cerca de 5–8 MiB de RSS
cada. Isso localiza o consumo dominante no processo `opencode` e exclui pressão
de memória global do host como mecanismo imediato deste evento.

O mesmo intervalo contém 5.950 inícios de aquisição Deep Research e 5.948
falhas em cerca de 34 min, além dos ciclos de evento/snapshot documentados na
análise do incidente. Essa tempestade e a execução de tarefas no processo são
condições observadas compatíveis com carga elevada. Não existe amostra temporal
de RSS/heap, perfil de alocação, heap snapshot nem atribuição de memória por
fiber/evento/tool antes da morte. O RSS anônimo prova a classe de memória que
ocupou o limite, mas não separa heap de JavaScript/runtime, stacks, buffers ou
outras alocações anônimas. Portanto, não há evidência suficiente para afirmar
que retries, snapshots, audit/fsync ou uma retenção/leak específica causaram o
crescimento; também não foi possível identificar uma causa interna única.

Os experimentos P2/Q4 sob falha controlada e a janela Q5 saudável qualificam
contenção/recuperação e mostram o comportamento dos workloads medidos; não
reproduziram nem explicaram o crescimento histórico até 5 GiB. Não foi feita
nova injeção de falha na produção, perfilamento invasivo ou repetição da sessão.
Conclusão: causa do OOM **não identificada**; a hipótese de contribuição da
tempestade permanece plausível, mas não demonstrada. O processo está operacional
na release Q4 e saudável nas observações P5, sem novo OOM observado; isso não
equivale a prova causal nem encerra o risco histórico.

As consultas `journalctl -k` do boot atual não mostraram outro OOM; os coredumps
retidos não continham dump do `opencode` referente ao evento (OOM kill não gerou
core). Esta investigação não altera deployment, limites, MCPs, sessão ou
configuração.

### Revisão contra o checkout — 2026-11-16

Conferidos `packages/opencode/src/mcp/index.ts`,
`packages/opencode/src/mcp/location-tools.ts`, os testes MCP gerenciados e
`positronic/runtime/mcp-reconcile.ts`. O serviço MCP mantém falhas estáveis
entre leituras de status/tools/snapshot para a mesma configuração e serializa
as mutações por Location; o companion OCI tem o limite adicional descrito em
“Contenção instalada em Q4”. A evidência dos testes P1/P2 permanece válida para
o serviço MCP e a fixture Q4 permanece válida para a execução isolada do
companion, dentro dos respectivos limites. Não foi feita mudança de código nem
operação no runtime nesta revisão. O arquivo `.positronic/state.sqlite` já
estava não rastreado e foi deixado intacto.
