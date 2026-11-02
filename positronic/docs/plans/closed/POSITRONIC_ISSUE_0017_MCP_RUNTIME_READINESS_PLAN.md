# Plano da issue 0017 — Disponibilidade MCP após transições de escopo

- **Status:** concluído tecnicamente e implantado em 2026-10-20 (2026-10-21 UTC). Seis MCPs conectados; `notes_get_status` validada em probe gerenciada. W.b continua sendo aceite humano separado. Ver [resolução final](../reports/POSITRONIC_ISSUE_0017_2026-10-20.md#resolução-final).
- **Data:** 2026-10-20.
- **Issue:** [0017 — container MCP ausente e TUI Ready](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md).
- **Base inspecionada:** `16d5405bcb1655a4c06293d79a48ea333df99ca2`, branch `main`.
- **Estado inicial:** somente a issue 0017 estava não rastreada; seu conteúdo foi preservado.
- **Fase:** correção de runtime e aceite F3.0.1; distribuição na ponte nativa existente sob a ADR 0046. Sem dependência de F5.
- **Execução:** observação runtime contextual, reconciliação HTTP, ação autenticada de reconnect, TUI e adendos documentais implementados. Testes e checks ficam no relatório da issue. A candidata nativa foi instalada com aprovação, backup e health check; a instância `notes` falhou após o restart, e a reconciliação dirigida não a recuperou. Não executar W.b sem disponibilidade observada.

## 1. Diagnóstico e recomendação

A divergência entre configuração e disponibilidade está confirmada no
código. `ManagedServers.status()` termina em `ready` após validar perfil,
mounts, imagem e allowlist, sem observar uma execução. O endpoint
`/experimental/positronic/mcp/installed` publica esse resultado, e a TUI
o apresenta como `Ready`. O apply HTTP da transição persiste a configuração
e retorna sem coordenar a reconexão do runtime. O refresh dessa tela
consulta novamente o inventário administrativo.

Isso explica o falso sinal de saúde e a ausência de garantia operacional
após o apply. **Ainda não identifica a etapa que falhou para `notes`.**
O relato contém hipóteses que precisam ser ajustadas à implementação atual:

| Afirmação ou indício da issue | Constatação no checkout | Implicação |
| --- | --- | --- |
| A configuração regenera `configurationId` a cada gravação | `applyTransition()` troca o ID quando muda o escopo; `image()` também troca; `saveConfig()` conserva o ID e incrementa a revisão do perfil | Reproduzir a sequência real e comparar também `refreshKey`, que inclui as revisões do servidor e do perfil |
| A aplicação executa diretamente `docker run` | O comando desejado mantém esse formato, mas `ManagedStdioTransport` adquire a execução e `Executions.acquire()` faz `docker create`, seguido de `docker start --attach --interactive` | Instrumentar aquisição, criação, attach, protocolo e cleanup separadamente |
| Não existir container nem registro prova que nunca houve criação | Falha após criação pode executar cleanup e remover tanto CID quanto registro; `docker ps -a` não é histórico de containers removidos | Capturar eventos e resultado por tentativa antes de concluir `container-not-created` |
| Só um restart pode recuperar | `MCP.refreshManaged()` já tenta criar novamente quando o cliente está ausente ou com falha, mesmo sem mudança no comando | Identificar por que o caminho existente não recuperou; não criar um segundo supervisor |
| `Connection closed` identifica a falha de criação | O `watch()` é instalado depois da conexão/listagem inicial; falhas anteriores passam por `connectLocal()`/`create()` | Tratar falhas iniciais e fechamento posterior em caminhos distintos |
| Todo servidor ativado deve ter exatamente um container na HOME | A ADR 0046 permite execuções independentes em contextos concorrentes; ativação também depende dos gates de configuração e acesso | Medir a cardinalidade por instância/contexto elegível, após convergência |

Há ainda um caminho concreto de perda de diagnóstico:
`ManagedServers.effective()` usa `Promise.allSettled()` e descarta os
resultados rejeitados. Uma falha na inspeção da imagem, nos mounts ou no
perfil pode retirar um servidor do conjunto desejado sem produzir uma
falha operacional específica. No refresh, ausência no conjunto desejado
pode acabar apresentada como `disabled`. Essa possibilidade precisa de
teste, sem atribuí-la antecipadamente ao incidente.

**Solução recomendada:** manter o commit transacional dos arquivos e
coordenar a aplicação ao runtime como etapa posterior, com resultado
observável. Uma falha operacional conserva a configuração desejada,
expõe degradação no inventário administrativo e permite reconexão dirigida.
`Ready` passa a exigir evidência da geração atual no contexto apresentado.

Não propor rollback automático do escopo por falha Docker: isso poderia
restaurar acesso revogado ou ampliar novamente o alcance do servidor.
O snapshot e a recuperação administrativa explícita existentes continuam
disponíveis para reversão de configuração.

## 2. Fontes e contratos que serão afetados

| Fonte | Papel na correção |
| --- | --- |
| `packages/positronic-mcp-docker/src/managed.ts` | Elegibilidade, perfil, `refreshKey`, transição, auditoria e resultados de resolução hoje descartados |
| `packages/positronic-mcp-docker/src/execution.ts` | Ownership, Engine/contexto, UUID/CID, criação, inspeção e cleanup |
| `packages/positronic-mcp-docker/src/service.ts` e `schema.ts` | Contratos da capability e diagnóstico sem dependência da aplicação |
| `packages/opencode/src/mcp/managed-stdio.ts` | Etapas do transporte, causa de encerramento e cancelamento |
| `packages/opencode/src/mcp/index.ts` | Estado por instância, refresh serializado, publicação de clientes/tools e fechamento |
| `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts` e `groups/positronic.ts` | Apply, projeção administrativa e reconexão autenticada |
| `packages/tui/src/feature-plugins/positronic/mcp/managed-api.ts` e `manage.tsx` | Tipos consumidos, estado operacional, refresh e ações de recuperação |
| `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts` | Preservar a semântica de commit dos comandos diretos e distinguir configuração de operação |
| `tests/integration/mcp-local-image-smoke/` | Reutilizar fixtures, servidor stdio e verificação de cleanup das issues 0015/0016 |

Reutilizar `MCP.refreshManaged()`, seu semáforo, os transportes do SDK,
`Executions`, eventos e finalizers existentes. A pesquisa local de forks
em `OPENCODE_FORKS_RESEARCH.md` §6 oferece um exemplo de sandbox, sem
solução equivalente de reconciliação/saúde; não há motivo identificado
para nova dependência. As sugestões históricas desse documento não
substituem o broker vigente da ADR 0004-ter.

Antes de implementar, registrar o contrato em adendos às ADRs
[0004-ter](../decisions/0004-ter-mcp-local-broker.md),
[0042](../decisions/0042-mcp-skills.md) e
[0046](../decisions/0046-mcp-execution-ownership.md), além das famílias
HTTP/TUI/CLI efetivamente alteradas no catálogo. Preservar a autoridade
de `opencode serve`, uma identidade Effect e um domínio de lockfile.

## 3. Contrato de disponibilidade proposto

### 3.1 Configuração desejada e observação operacional

Preservar o registry/perfis v2 como configuração desejada. A disponibilidade
efêmera pertence ao runtime da instância; o audit conserva as falhas depois
do cleanup. Evitar gravar um booleano de saúde no registry: ele pode ficar
obsoleto em crash e misturar contextos com resultados diferentes.

Manter os estados de setup usados pelas prévias e por `projectStatuses`,
inclusive `ready` como completude interna. Acrescentar uma projeção
operacional explícita ao inventário administrativo, com estado, código
de causa, geração opaca e instante de observação. Na interface, setup
completo deve aparecer como `Setup complete`; o rótulo operacional
`Ready` depende da composição abaixo.

| Situação observada no contexto corrente | Apresentação operacional |
| --- | --- |
| Desativado, não atribuído ou perfil incompleto | Estado do gate correspondente, sem afirmar disponibilidade |
| Perfil válido, sem conexão iniciada | `Not started` |
| Reconciliação em andamento | `Starting` |
| Cliente MCP conectado, catálogo carregado, container correto em execução e geração atual | `Ready` |
| Resolução, criação, attach, handshake ou listagem falhou | `Degraded`, com causa e ação dirigida |
| Conexão fechou inesperadamente após estar disponível | `Disconnected`, com diagnóstico preservado |
| Engine indisponível ou identidade/observação inconclusiva | `Unavailable` ou `Unknown`; não afirmar ausência nem saúde |
| Projeto permitido diferente do contexto consultado, sem observação correspondente | Mostrar setup desse projeto e runtime não observado nesse contexto |

Identificar a observação por HOME, diretório canônico da instância,
Engine/contexto Docker, servidor, geração desejada e execução UUID/CID.
`io.positronic.server` sozinho não cobre toda mudança de perfil:
`saveConfig()` conserva `configurationId`. Vincular a geração ao
`refreshKey`/descrição efetiva sem expor argv, env ou credenciais.

`Ready` é uma observação datada, não uma garantia contra falha posterior.
No painel aberto, atualizar por evento e/ou polling limitado com cleanup
ao desmontar, invalidar snapshots antigos e sinalizar falha de atualização.
Uma consulta ao Engine com erro não pode conservar indefinidamente um
`Ready` verde. Inspeções devem ter prazo e concorrência limitados.

### 3.2 Aplicação ao runtime

Após o commit, reconciliar o servidor no contexto corrente pelo mecanismo
existente, fora do lock de arquivos. Publicar o resultado da configuração
e o da aplicação ao runtime separadamente. A resposta pode dizer
`configuration committed` e `runtime failed`; não deve transformar uma
falha posterior em conflito/rollback de um commit já realizado.

O retry exato da operação deve reutilizar o resultado persistido do commit,
sem refazer a transição. A reconexão tem tentativa própria. Revisar também
o handler que hoje rejeita uma transição de escopo quando o servidor já
está no escopo de destino, antes de chegar à deduplicação do service.

Descrever o comportamento quando o contexto corrente perde acesso:
desconectar e retirar tools, sem criar um contexto de destino para provar
saúde. Outros contextos já vivos devem ser invalidados para observar a
mudança pelo mecanismo da aplicação; projetos apenas cadastrados não
devem ser instanciados por uma listagem administrativa. Revalidar os
gates existentes antes de anunciar/invocar tools durante a convergência.

Leituras de saúde não devem disparar tentativas Docker repetidas. O método
`MCP.status()` atual chama refresh; portanto não basta usá-lo em polling.
Separar a observação da reconciliação interna e manter o contrato dos
consumidores existentes. Após falha, reter o diagnóstico por geração,
limitar tentativas automáticas e oferecer `Reconnect` explícito, sob a
autorização administrativa vigente. Mudança de geração permite nova tentativa.

### 3.3 Causas e auditoria

Registrar tentativas desde antes da aquisição, inclusive falhas anteriores
à gravação de `owner.json`. Usar operação/tentativa opacas para correlacionar
commit, resolução, aquisição, create, attach, initialize, tools/list e close.

| Código proposto | Evidência necessária |
| --- | --- |
| `configuration-resolution-failed` | Gate que impediu resolver a descrição efetiva, distinguível de desativação/revogação |
| `container-not-created` | Falha conclusiva de criação e ausência confirmada no Engine correto |
| `container-create-unknown` | Timeout/cancelamento ou resultado inconclusivo que admite criação tardia |
| `container-start-failed` | CID adquirido, mas attach/start não concluiu |
| `mcp-initialize-failed` / `mcp-tools-list-failed` | Transporte adquirido, falha na respectiva etapa do protocolo |
| `container-exited` / `transport-closed` | Fechamento inesperado após conexão, com evidência disponível antes do cleanup |
| `engine-unavailable` / `identity-mismatch` | Consulta falhou ou identidade divergiu; ausência não comprovada |
| `cleanup-pending` | Remoção não confirmada; ownership preservado |
| `legacy-label-schema` | Container candidato com labels antigas; aviso de incompatibilidade, sem atribuir ownership |

Adicionar eventos `experimental.positronic.mcp.server.*` de lifecycle com
`result: "failed"`, código controlado, etapa e correlação. `transition/committed`
continua correto para o commit dos arquivos; a tentativa operacional recebe
resultado próprio. Não criar evento de chamada de tool que nunca ocorreu.

Conservar a causa inicial se o cleanup também falhar. Capturar saída/código
de processo de forma limitada e sanitizada na origem; o helper Docker hoje
descarta stderr. Mensagens públicas e audit usam allowlist de campos/códigos,
sem stderr bruto, env, argv ou paths privados. Falha do audit deve ser
observável e impedir anunciar sucesso operacional sem a evidência exigida.

O `onclose` managed usa a causa capturada pelo transporte e a etapa já
alcançada; não tenta reconstruir tudo após `close()`, quando o container
pode ter sido removido. Fechamentos intencionais por troca, desativação,
revogação ou dispose não são falhas inesperadas. Preservar o comportamento
genérico dos MCPs não gerenciados.

### 3.4 Labels antigas e cardinalidade

Detectar candidatos com `percival.mcp-docker.*` em inspeção administrativa
limitada, somente leitura. Exibir divergência de esquema e indicar que
eles não atendem à identidade vigente. Um candidato legado não prova ser
órfão nem pertencer à HOME Positronic; não adotar, renomear ou remover.

No estado estável da fixture, exigir um cliente/container e um registro
`acquired` por servidor elegível **por contexto ativo**, todos correspondentes.
Durante substituição podem coexistir gerações brevemente; não publicar
tools da geração obsoleta nem aceitar duplicação persistente. Descobertas
temporárias devem terminar antes da contagem. Dois contextos independentes
podem ter dois containers legítimos do mesmo servidor.

**Ajustes propostos aos critérios da issue:** o critério 1 será atendido
com degradação explícita na resposta do inventário administrativo, mantendo
o registry persistido como intenção; o critério 6 será medido por contexto
e elegibilidade. Registrar essa precisão na issue/ADR ao implementar,
sem declarar que o texto atual já estabelece esses contratos.

## 4. Etapas de execução

### I17.0 — Baseline e reprodução discriminante

1. Fixar revisão do checkout, catálogo e binário candidato; ao consultar a
   instalação futuramente, distinguir seu SHA/build do código inspecionado.
2. Reproduzir em HOME e projetos descartáveis Global → Local → Global,
   mantendo `notes` por último; cobrir `network: none`, mount gravável
   sintético, allowlist e perfil equivalente ao relato sem copiar segredos.
3. Registrar revisões, geração, contexto, eventos Docker filtrados pela
   fixture e etapas do transporte. Conferir colisão com `cfg.mcp[id]`,
   que tem precedência sobre o managed, e erros descartados em `effective()`.
4. Se o defeito não surgir naturalmente, instrumentar os limites existentes
   e injetar falhas determinísticas de create/start/protocolo. Testes de
   robustez não devem ser descritos como reprodução causal do incidente.
5. Registrar a causa demonstrada, ou a ausência de prova histórica, em
   relatório próprio. A captura deve mostrar se houve tentativa, CID,
   handshake e cleanup. A falta atual de registros não encerra o diagnóstico.

**Saída:** cronologia sanitizada e um teste que reproduza a falha demonstrada;
se o gatilho histórico continuar indeterminado, registrar essa limitação e
cobrir separadamente as lacunas confirmadas, sem inventar uma causa.

### I17.1 — Contratos e diagnóstico de lifecycle

1. Registrar os adendos de decisão da seção 2 e os ajustes de aceite.
2. Implementar causas estruturadas e correlação nos limites da capability
   e do transporte; manter as causas acessíveis após cleanup bem-sucedido.
3. Substituir a omissão silenciosa de resoluções rejeitadas por resultado
   diagnosticável, preservando o isolamento entre servidores saudáveis e
   defeituosos e a distinção entre falha e desativação.
4. Preservar os registros ambíguos e a recuperação da ADR 0046. Não ampliar
   remoções por nome, imagem, prefixo ou suposto dono legado.

**Saída:** create, start e protocolo produzem falhas distinguíveis e auditáveis.

### I17.2 — Reconciliação após commit e reconexão dirigida

1. Coordenar apply HTTP com o refresh managed do servidor afetado no contexto
   corrente; cobrir também activate/save-config/image/recovery para que não
   repitam a divergência. Comandos CLI diretos reportam commit de configuração;
   saúde operacional vem da autoridade `serve`.
2. Separar observação de execução e adicionar reconexão dirigida. Reusar o
   semáforo por instância; evitar reentrância durante inicialização do estado.
3. Revalidar geração/gates ao terminar um connect demorado. Se outro apply
   venceu, fechar o candidato obsoleto sem publicá-lo nem sobrescrever a falha
   ou o cliente da geração atual. Proteger callbacks tardios da mesma forma.
4. Invalidar contextos vivos afetados sem abrir novos projetos; conferir
   revogação e drenagem de clientes antigos. Manter operação das outras MCPs.
5. Tornar retries de configuração idempotentes também no handler; definir
   deadline de reconciliação e resultado explícito `starting` quando excedido,
   com tarefa vinculada ao lifecycle da instância e conclusão observável.

**Saída:** falhas ficam visíveis e uma reconexão recupera a geração atual
sem restart do serviço ou perda da sessão TUI.

### I17.3 — Inventário, TUI e divergência de labels

1. Expor observação operacional contextual junto ao setup, com erros
   sanitizados e verificação limitada no Engine da execução.
2. Atualizar `managed-api.ts` e a TUI: `Setup complete` para configuração;
   `Ready` somente conforme seção 3; causa e `Reconnect` quando aplicável.
3. Atualizar o painel após apply, falha, fechamento e reconexão; cobrir
   snapshot vencido, indisponibilidade HTTP e resposta fora de ordem.
   Preservar navegação sem reintroduzir o loop reativo documentado na tela.
4. Acrescentar diagnóstico de labels legadas sem alterar containers alheios.
5. Atualizar o runbook F3.0.1 para conferir estado observado, tools anunciadas
   e chamada segura; manter sucesso parcial explicitamente registrado.

**Saída:** a tela de gestão e o painel MCP da sessão concordam quanto ao
servidor/contexto/geração observados.

### I17.4 — Validação técnica e auditoria do fork

Executar os testes planejados na seção 5 apenas durante a implementação.
Como o contrato `HttpApi` muda, regenerar os clientes com `bun run generate`
em `packages/client`; não editar `src/generated`/`src/generated-effect`.
Se a superfície da SDK JavaScript legada for afetada, usar
`./packages/sdk/js/script/build.ts`. Conferir os consumidores alcançados.

Rodar `bun typecheck` nos diretórios dos pacotes alterados e dos consumidores
afetados; não usar `tsc` diretamente. Regenerar o catálogo com
`python3 positronic/scripts/positronic-fork.py catalog`, verificar com `verify`
e executar replay em diretório isolado, além de checks de arquitetura e
documentação aplicáveis antes do commit. Associar as alterações incorporadas
às ADRs das famílias efetivamente modificadas.

**Saída:** resultados registrados com revisões, comandos, falhas e limites;
nenhum aceite inferido apenas da regeneração ou da passagem de tipos.

### I17.5 — Candidata, instalação e retorno ao gate humano

Preparar candidata nativa rastreável e smoke isolado antes de operar a
instalação. A atualização do host usa o fluxo existente de release/backup
e exige autorização aplicável à nova candidata e sua interrupção. Não
interpretar as autorizações históricas das issues 0015/0016 como autorização
automática desta elaboração para modificar HOME ou serviço.

Após atualização autorizada, comparar a geração do `notes`, container,
execução, estado exibido e tools; repetir a chamada segura `notes_get_status`
e a regressão dos demais servidores sem ampliar efeitos externos. O percurso
humano W.b permanece um gate próprio de F3.0.1. Registrar nova evidência;
o resultado anterior com três chamadas não se converte em quatro por
fechamento documental da issue.

## 5. Matriz de verificação planejada

| Cenário | Prova exigida |
| --- | --- |
| Global → Local → Global, `notes` por último, repetições | Geração muda como esperado; um cliente/container/registro correspondente por servidor elegível no contexto; tools e chamada segura disponíveis |
| `docker create` rejeitado conclusivamente | Degradação e audit `failed` com etapa/código específico; nenhum `Ready` |
| Timeout de criação com aceitação tardia | Resultado inconclusivo preserva ownership; nenhuma declaração falsa de ausência nem execução sem rastreio |
| Start/attach falha; processo sai antes/depois de initialize | Causa distingue aquisição de protocolo; cleanup verificado; diagnóstico sobrevive à remoção |
| initialize ou tools/list falha | Falha inicial visível, sem depender do `watch()` pós-conexão |
| Perfil/mount/imagem falha em `effective()` | Falha não some do inventário nem vira apenas `disabled`; servidores válidos continuam funcionando |
| Container ou Docker CLI morre depois de Ready | Atualização do painel, retirada das tools e causa de encerramento; ausência confirmada separada de Engine indisponível |
| Apply concorrente com refresh e onclose tardio | Nenhum cliente obsoleto publicado ou falha nova sobrescrita; ownership e ferramentas da geração atual coerentes |
| Retry do mesmo apply e reconexão após falha | Um commit/snapshot lógico; reconexão com tentativa própria; sem duplicação estável |
| Dois contextos; escopo local revogado em um | Contagens por contexto, fechamento dirigido e continuidade dos MCPs permitidos; nenhum projeto novo aberto pelo painel |
| Colisão `cfg.mcp[id]` com managed | Precedência explícita, sem atribuir ao managed a saúde de outro provedor |
| Container somente com labels `percival.mcp-docker.*` | Aviso de esquema divergente; nunca adotado/removido; não satisfaz Ready managed |
| Falha e posterior reconexão | Recuperação sem restart, sessão TUI preservada e evento de sucesso posterior à falha |
| Falha de observação, audit ou cleanup | Resultado observável e não saudável; registros/artefatos necessários preservados |
| Desativação, troca, cancelamento e dispose | Fechamento intencional não gera falsa queda; zero recursos próprios após teardown confirmado |
| Sentinelas em env, paths e stderr | Nenhuma credencial/sentinela em JSON público, TUI, logs ou audit |

Reutilizar/ampliar `packages/positronic-mcp-docker/test/managed.test.ts`,
`execution.test.ts`, `packages/opencode/test/mcp/lifecycle.test.ts`, testes
HTTP das rotas e os testes MCP em `packages/tui/test/feature-plugins/positronic/`.
Exercitar comportamento real; evitar mocks globais ou testes que apenas
repitam a lógica de seleção de estados.

Os smokes Docker estendem `run-f3-0-1.ts`, `adversarial.ts` e os helpers de
`lifecycle.ts`/`attach-context.ts` conforme necessário. Rodar de diretório de
pacote, por exemplo `packages/opencode`, com caminhos relativos para os
drivers. Usar Engine real para comprovar create/start, labels, CID e cleanup;
falhas determinísticas de transporte não substituem essa prova.

Cada fixture possui HOME/contexto exclusivos e manifesto de recursos.
Descarte de instância usa o fluxo da issue 0016; verificar containers ativos
e parados e registros correspondentes, sem consultar rotas que recriem a
instância descartada. Erro de leitura/Engine não é contagem zero. Em falha,
preservar evidência sanitizada e recursos ambíguos para recovery dirigido.

## 6. Critérios de conclusão e rollback

- [ ] Diagnóstico histórico classificado corretamente, com reprodução causal
      ou limitação explícita; lacunas confirmadas têm regressão própria.
- [ ] Configuração válida com runtime ausente/falho nunca aparece como Ready.
- [ ] Falhas de resolução, criação, start, protocolo e fechamento têm causa
      controlada, correlação e audit `failed`, mesmo após cleanup.
- [ ] Reconciliação após apply e reconexão dirigida funcionam sem restart;
      revogação, idempotência e concorrência preservadas.
- [ ] Labels antigas geram diagnóstico e não recebem ownership implícito.
- [ ] Cardinalidade e cleanup comprovados por contexto, incluindo concorrência.
- [ ] HTTP, clientes, CLI e TUI usam semânticas coerentes; geração, catálogo,
      ADRs e checks afetados atualizados.
- [ ] Relatório da issue contém resultados técnicos e distingue instalação,
      smoke operacional e gate humano ainda pendentes.

Durante desenvolvimento, rollback é reversão dos patches da correção. Em
operação, restaurar a release anterior pelo procedimento existente, com
autoridade parada e backup validado; a candidata deve preservar o formato
v2 e a leitura dos registros de execução existentes. Não apagar o inventário,
os mounts ou registros `cleanup-pending` para fazer a contagem passar.

Reversão de escopo usa os snapshots e confirmações existentes, escolhida
explicitamente pelo operador. Falha de reconexão não autoriza restaurar
automaticamente permissões anteriores. Fechar esta issue exige as provas
técnicas acima; fechar W.b/F3.0.1 exige também o aceite humano correspondente.

## Referências

- [Plano F3](./POSITRONIC_F3_EXECUTION_PLAN.md), F3.0.1 e gates do operador.
- [Plano F4](./POSITRONIC_F4_EXECUTION_PLAN.md), distribuição e operação.
- [Plano da issue 0015](./POSITRONIC_ISSUE_0015_BROKER_BOOT_AND_MCP_LIFECYCLE_PLAN.md).
- [Plano da issue 0016](./POSITRONIC_ISSUE_0016_ATTACH_CONTEXT_AND_MCP_TEARDOWN_PLAN.md).
- [Transições MCP](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md).
- [Runbook F3.0.1](./POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md).
- [Redação de dados MCP](../mcp-redaction.md).

## Encerramento técnico

A resolução final confirma a recusa de vault pelo UID/GID `65532:65532`,
implementa diagnóstico e audit de lifecycle com stderr limitado/sanitizado,
consulta o Engine ao observar disponibilidade e reporta labels Percival.
A preparação explícita por UID/GID atende ao critério 8 pela alternativa
contratual/documental, sem fingir uma validação genérica de ACL no host para
usuários arbitrários dos entrypoints.

Integração HTTP com Engine real cobriu transições nos dois sentidos com
Notes por último, mudança de configuração, retries idempotentes, cardinalidade,
falhas concorrentes, tools/list, encerramento posterior e cleanup sem sobras.
A release final foi instalada com backup; a recusa foi comprovada antes da
ACL e a recuperação confirmou seis clientes/containers/execuções. A chamada
segura direta ao Notes teve sucesso e audit próprio. Isso conclui a correção;
não transforma o smoke humano anterior em 4/4 nem executa W.b ou reboot.
