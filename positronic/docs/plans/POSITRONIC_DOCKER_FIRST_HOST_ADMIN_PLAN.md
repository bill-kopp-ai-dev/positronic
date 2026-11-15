# Plano — Positronic Docker first e administração ampla do Engine host

| Campo                 | Valor                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status                | D0 executada; D1 parcialmente executada. Prova de tools V2 e leitura suportada da policy do executor seguem bloqueadas pelas interfaces da release, conforme §8. D2–D6 não iniciadas |
| Data                  | 2026-11-15                                                                                                                                        |
| Owner e único decisor | Bill Kopp                                                                                                                                         |
| Decisão               | Acesso administrativo amplo ao Docker do host; funcionalidade tem prioridade sobre restrições que inviabilizam operações autorizadas              |
| Base                  | [ADR 0055](../decisions/0055-trusted-host-docker-access.md)                                                                                       |
| Fase                  | Runtime OCI/F5.0 e gestão MCP/F6.0, sem depender da App Store                                                                                     |
| Registro técnico      | Este plano para o novo ciclo; evidências históricas permanecem nos planos vinculados                                                              |

## 1. Decisão e resultado exigido

Bill autorizou expressamente em 2026-11-15 o escopo ampliado: o agente deve ter
acesso amplo ao Docker do host e priorizar funcionalidade sobre segurança nas
decisões deste domínio. O modelo é de administrador confiável do Engine,
incluindo os poderes equivalentes a root que um socket rootful permite.
Essa decisão é reutilizada durante a execução, sem nova aprovação por operação
Docker ordinária, receita ou pacote. A criação deste plano registra o desenho;
a implementação e o corte serão executados nas etapas abaixo quando solicitados.

O resultado é uma sessão real do Positronic que consegue inspecionar, construir,
executar, depurar, atualizar e remover recursos Docker autorizados pelo usuário,
incluindo imagens MCP próprias, pelo Engine correto. Um anúncio de capacidade,
um teste no host pelo Codex ou uma imagem com CLI instalada não concluem a entrega.

O agente terá Docker CLI, Buildx e Compose completos, acesso direto ao socket e
shell funcional para argumentos gerais. Recipes por projeto não serão condição
para builds ou execução gerais. Tools administrativas complementam esse acesso
para inventário MCP, recibos e recuperação, sem se tornarem gargalo obrigatório.

O acesso amplo abrange todos os recursos e operações disponibilizados pelo
Engine configurado, conforme a tarefa do owner: containers, imagens, redes,
volumes, logs, exec, copy, build/cache, Compose, pull/tag/push e diagnóstico.
Publicação, remoção de dados e mudanças em stacks alheias continuam exigindo
intenção correspondente na tarefa; disponibilidade técnica não é ordem para
executá-las. Não acrescentar confirmações repetidas para o mesmo escopo.

## 2. Relação com os planos existentes

- [Refatoração Docker anterior](./POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md):
  conservar P0–P8 como evidência histórica; reaproveitar endpoint, toolchain,
  ownership, controller e testes válidos. Este ciclo corrige disponibilidade
  efetiva e regressões, sem reabrir provas equivalentes já válidas.
- [Recuperação MCP/OOM](./POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md):
  continua sendo o registro do incidente, sessão interrompida, reconexão e P3.
  Este plano fornece o caminho operacional que desbloqueia sua reintegração.
- [Workflow Docker/MCP](./POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md):
  incorporar aqui as tarefas necessárias de empacotamento/distribuição,
  referenciando a evidência naquele plano, sem duas implementações concorrentes.
- Atualização autônoma e rollback usam o controller existente; socket Docker
  não concede acesso direto ao systemd do host. VCS/SSH conservam seus contratos.

## 3. Evidência e correções de diagnóstico

| Observação | Consequência para o desenho |
|---|---|
| ADR 0055 declara acesso direto qualificado; incidente ainda falha em `execution-acquire-failed (acquire)` | Comparar checkout, release instalada e backend escolhido no processo que falha |
| Host `default` alcançou `omarchy-main`, enquanto `desktop-linux` não continha a candidata | Resolver endpoint por deployment e conferir Engine ID em todos os consumidores |
| Binário `positronic-server-cli` expõe gestão MCP, mas não `maintenance` | Inventariar versão/identidade de cada executável; entregar CLI compatível na release |
| Sessão anuncia submit/scan, mas não oferece interface invocável | Separar operação backend, tool exposta, permissão e saúde observada na descoberta |
| Checkout inicializa `image_scan` em `tool/registry.ts`, mas a omite da lista builtin; registro V2 a inclui | Corrigir paridade dos runners e testar o catálogo efetivamente enviado ao modelo |
| `image_build` foi retirada deliberadamente no plano anterior | Não reintroduzir por reflexo; build geral usa shell e pipeline gerenciado precisa de entrada realmente acessível |
| `MaintenanceJobs.authorizeImage` rejeita scan-only e termina em `managed.authorizeLocalImage` | `image_scan` não produz autorização de build; `image_authorize` não prova atualização da allowlist estática do executor |

A recomendação anterior de que gerar um recibo e chamar `image_authorize`
resolveria necessariamente a aquisição não está demonstrada pelo contrato.
Antes de pedir novo build/scan, rastrear `allows`, associação `recipe.serverId`,
perfil aprovado, backend direto/ponte e versão carregada. Um rebuild pode gerar
outra identidade OCI; não prometer recibo de build para um digest pré-existente.

Os IDs e revisões no plano do incidente são históricos. D0 deve relê-los.
Também reconciliar seu smoke: houve chamada anterior com resposta perdida por
fechamento do stdin e nova chamada posterior; não registrar ambas como uma
única execução comprovada nem repetir pesquisa para corrigir documentação.

## 4. Contrato operacional alvo

### 4.1 Engine único e Docker completo

Uma configuração de deployment resolve socket, Engine ID, contexto/builder e
área compartilhada. Shell, gestor MCP, reconciliador, launcher, bootcheck e
helpers usam esse alvo. O contexto global do operador pode continuar em
`desktop-linux`; isso não muda o alvo do Positronic. Conflito explícito tem
diagnóstico acionável, sem fallback silencioso para outro daemon.

CLI/Buildx/Compose são entregues na imagem com versões/procedência fixadas.
O UID/GID do operador e o grupo do socket são preservados. O socket dá acesso
administrativo real: não haverá proxy enumerando comandos, recipe obrigatória
para Docker geral ou nova aprovação por argv. MCP comum não recebe o socket
automaticamente. Execução não-root e rootfs read-only podem permanecer desde que
tmp, caches, configuração CLI, credenciais e plugins funcionem normalmente.

### 4.2 Sessão e superfícies administrativas utilizáveis

O shell deve estar disponível no agente administrativo padrão e seu ambiente
deve permitir Docker geral dentro do escopo pedido. Rastrear regras globais,
por projeto/agente, filtros de modelo, code mode e runners legado/V2: uma regra
restritiva herdada não pode anular silenciosamente o perfil administrativo.
Perfis deliberadamente restritos devem indicar o motivo e caminho de ajuste.

`runtime_capabilities` distingue: backend suporta, interface disponível nesta
sessão, permissão efetiva, configuração presente e última saúde observada.
Fornece operação invocável/CLI real ou motivo de indisponibilidade. Não chamar
operação de disponível ao agente só porque o executor a anuncia; probes caros
ficam sob demanda e informações não verificadas são marcadas como tal.

Entregar as tools úteis `image_scan`, `image_job`, `image_authorize` e gestão
MCP nos caminhos utilizados. Submissão gerenciada pode usar CLI sobre o mesmo
backend, sem recriar `image_build` apenas para compensar CLI ausente. Histórico
mantém request IDs, sessão, escopo, status terminal e reconciliação após falha.

### 4.3 Gestor MCP e aquisição direta

O gestor MCP é autoridade de instalação, imagem/configuração, scope e tools.
Seu fluxo suportado de autorização local + pin + configuração deve ser suficiente
para adquirir a imagem pelo backend Docker direto qualificado. Uma allowlist
estática legada não deve impor uma segunda aprovação opaca para essa rota.
Usar a infraestrutura direta já implementada; corrigir seleção/provisionamento
antes de criar mais um executor ou protocolo.

Manutenção tipada pode continuar para evidência e contratos próprios. Se um
consumidor ainda usa a ponte, ela precisa de reconciliação suportada, explícita,
atômica e testada de autorização efetiva. Não manter dois donos da mesma execução.
Não retirar a unit compartilhada enquanto servir VCS, policy ou jobs históricos.

Preservar pins, revisões/CAS, backup e ownership como mecanismos de consistência.
Esses controles não devem exigir cerimônia adicional para um pedido autorizado.
Não editar registry/owner/policy privada à mão como forma de operação normal.

### 4.4 Projetos, fixtures e rede

Paths destinados a bind mounts devem existir no host e no agente no mesmo path;
fornecer staging compartilhado para fixtures, sem depender do `/tmp` privado.
Qualificar fontes fora do projeto ativo por entrada suportada e path resolvido.
Preservar dados e UID/GID; não migrar HOME implicitamente.

Documentar e testar localhost do agente, host e MCP; fornecer resolução do host
e redes necessárias ao harness. Qualificar DNS/HTTPS, registries, build com rede
e cache vazio. `network=none` não deve ser imposto por default a Docker geral
que precisa baixar dependências; recipes offline continuam uma escolha explícita.
Scanners e dependências de harness precisam de instalação declarada e caminho
operacional reproduzível, sem pressupor módulos Python do host no container.

## 5. Etapas de execução

### D0 — Baseline real e localização das regressões

- [x] Registrar imagem/commit/tree da release instalada, checkout, CLI host/OCI,
  executor, units, endpoint/Engine ID, builder, UID/GIDs e mounts relevantes.
- [x] Consultar health, sessões ativas, registry/revisões, runtime, audit e jobs
  pendentes pelos caminhos suportados; não retomar provider após crash.
- [x] Na própria sessão Positronic executar `docker version`, `info`,
  `buildx version`, `compose version` e inspeção da candidata por ID completo.
- [ ] Comparar tools realmente oferecidas nos runners, shell/permissões e
  conteúdo da skill instalada com fonte/asset. Registrar motivos dos filtros.
  **Parcial:** catálogo legado, chamadas reais, permissões legado/V2 e skill
  conferidos; source/asset e skill instalada comparados por hash e diff.
  Prompt V2 foi repetido com o mesmo ID e `resume=true`, mas permaneceu sem
  drain; a release não publica rota de resume independente. O catálogo recebido
  pelo provider segue sem observação, conforme §8.3.
- [ ] Rastrear uma aquisição falha até a decisão do backend e razão concreta
  do executor. Ler policy carregada/persistida por interface; não inferir
  autorização pelo digest encontrado em arquivo que pode estar obsoleto.
  **Parcial:** backend e resposta concreta `policy-denied` comprovados;
  `runtime_policy_get` retorna `policy-unavailable`; não há projeção suportada
  da policy carregada do executor. Nenhuma nova aquisição foi feita, conforme
  §8.4.
- [x] Mapear consumidores da ponte e jobs ambíguos antes de qualquer corte.

**Saída:** mapa de divergências com causa, arquivo/artefato afetado e correção
mínima; separar infraestrutura, exposição de tools e contrato de autorização.

### D1 — Endpoint persistente e toolchain funcional

- [~] Corrigir geradores, install/upgrade, launcher e units para usar configuração
  única do Engine; integrar com P4 do plano do incidente, sem patch manual isolado.
  O launcher e o instalador de placement agora fixam `DOCKER_HOST` do Compose nas
  chamadas Docker, inclusive `--version` e nas linhas Docker da unit gerada.
  **Pendente:** a unit live ainda usa `docker info` e `docker compose` sem endpoint;
  localizar/integrar o gerador autoritativo do deployment e promover pelo caminho
  de upgrade versionado.
- [~] Qualificar socket/grupo, builder/plugins, caches e paths compartilhados.
  Socket `/var/run/docker.sock`, GID 966 e builder `default` no Engine `omarchy-main`
  foram observados; o contexto e builder `desktop-linux` são distintos. Não se
  aplicou alteração no daemon alternativo. Plugins e o caminho de cache/staging
  ainda precisam de prova na sessão/container.
- [~] Verificar start/stop/attach/`--version`, HTTPS/CA/porta e contexto externo
  conflitante; o outro Engine deve permanecer intacto. Fixture verifica que
  `--version` força o Engine configurado mesmo com `DOCKER_CONTEXT=desktop-linux`;
  TLS/CA/4196 e status do serviço foram evidenciados no D0. Start/stop/attach reais
  permanecem pendentes até a unit ser corrigida pelo deployment e testada.
- [ ] Provar build com acesso à rede, bind mount do staging e Compose pela sessão.

**Registro parcial D1 — 2026-11-15.** A unit instalada em
`~/.config/systemd/user/positronic-docker.service` chama `docker info` e
`docker compose up/down` sem `--host`; o contexto global permanece
`desktop-linux`, enquanto o deployment configura `unix:///var/run/docker.sock`.
Isto reproduz a divergência de Engine prevista em P4. A correção do launcher
versionado fixa o endpoint do serviço para `positronic --version`; o instalador
de placement aplica o endpoint único às chamadas de validação Compose e às linhas
Docker da unit e falha se não encontra os três comandos esperados. A fixture
`positronic/tests/docker-launch-engine-test.py` passou com contexto externo
conflitante; `positronic/tests/docker-access-config-test.py` também passou.

O Engine configurado respondeu Docker 29.9.2, Engine ID
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, storage `overlayfs`; builder `default`
estava ativo. `desktop-linux` aparece como Engine/builder separado. O sandbox não
consegue abrir o socket para consulta de containers nem conectar ao user bus
systemd, portanto não foi possível promover unit ou verificar start/stop/attach
no serviço live. Não houve build, criação de recursos, mudança de contexto global,
restart ou alteração do Engine `desktop-linux`. A prova de rede, staging e Compose
pela sessão Positronic permanece em aberto; host CLI não substitui essa evidência.

**Saída:** Docker geral funcional sem recipes por projeto.

### D2 — Ferramentas e administração acessíveis

- [ ] Corrigir paridade legado/V2, filtros de tools e perfil administrativo;
  preservar identidade da sessão e permissões de outros domínios.
- [ ] Entregar CLI de manutenção compatível na imagem e caminho host suportado,
  com help, submit/scan/status/cancel/authorize e consulta de pedidos anteriores.
- [ ] Provar scan da imagem exata sem rebuild e submissão gerenciada separada,
  com provenance real; scan-only não se apresenta como build autorizável.
- [ ] Atualizar descoberta para refletir interface efetivamente oferecida e
  distinguir recuperação limitada à sessão de inventário administrativo do owner.
- [ ] Manter IDs estáveis, reconciliar resposta perdida e não reenviar efeitos
  incertos; não fabricar sessões/recibos para satisfazer schemas.

**Saída:** agente executa o fluxo anunciado sem intervenção externa do Codex.

### D3 — Aquisição MCP e eliminação da dupla autorização opaca

- [ ] Usar backend direto existente para gestor/reconciliador no Engine alvo;
  documentar seleção e compatibilidade com a ponte restante.
- [ ] Provar autorização local + pin + reaplicação de configuração + discovery
  + aquisição na mesma identidade, sem precisar de build gerenciado redundante.
- [ ] Se a ponte permanecer nesse caminho, implementar reconciliação suportada
  do comando efetivo e provar carregamento; não presumir efeito de `image_authorize`.
- [ ] Cobrir revisão obsoleta, imagem ausente, mudança de perfil, processo dono
  vivo/morto/ambíguo, cancelamento e isolamento de Location/namespace OCI.
- [ ] Usar as correções P1/P2 de reconexão para manter tentativas/audit limitados
  durante falha e recovery; ausência de tempestade exige prova na release instalada.

**Saída:** MCP próprio inicia e recupera com um único owner e diagnóstico claro.

### D4 — Instruções, distribuição e prevenção de regressões

- [ ] Atualizar template/asset/seed de `mcp-docker-workflow` e instruções do
  agente para priorizar shell Docker direto; explicar manutenção opcional.
- [ ] Oferecer upgrade suportado da skill instalada, com diff e preservação de
  customizações; não confundir arquivo fonte atualizado com conteúdo carregado.
- [ ] Remover afirmações obsoletas que escondem shell/socket ou tratam toda
  operação como recipe; atualizar docs de runtime e ADRs conforme contrato final.
- [ ] Adicionar checks de contrato para catalogação real de tools, help da CLI,
  configuração de Engine e impossibilidade de anunciar interfaces inexistentes.

**Saída:** sessão nova e retomada recebem orientação compatível com sua release.

### D5 — Qualificação e implantação rastreável

- [ ] Rodar testes afetados nos diretórios de pacote e `bun typecheck` onde
  houve código. Para fonte incorporada, usar `positronic-fork.py`, catálogo,
  ADR da família e verify/arquitetura; gerar client se mudar HttpApi público.
- [ ] Construir release OCI pelo script versionado com Bun fixado, output
  exclusivo e build record; conferir commit/tree/dirty state e identidade.
- [ ] Antes do corte reler sessões/jobs, preservar configuração, baseline,
  imagens e backup; aplicar pelo fluxo de deployment/controller existente.
- [ ] Reiniciar somente componentes afetados, mantendo rollback independente.
  Validar release executada, tools no provider e CLI, não só HEAD do checkout.
- [ ] Rodar matriz abaixo em recursos exclusivos descartáveis; não testar
  remoção global nem alterar stacks alheias para provar acesso administrativo.

### D6 — Fechar o caso Deep Research e o novo ciclo

- [ ] Reler candidata, baseline, configuração e estado de P3; reusar conformance
  válida da mesma imagem sem novo build/scan ou chamada paga por mera aceitação.
- [ ] Reconciliar aquisição pelo backend qualificado e confirmar CID/Engine,
  imagem, owner, cinco tools e `runtime=ready` no servidor, além de discovery.
- [ ] Bootcheck precisa concluir com os seis MCPs ativados prontos, sem ignorar
  falha ou reduzir o conjunto esperado. Health geral sozinho não fecha esse item.
- [ ] Se execução funcional pelo caminho real ainda faltar, fazer uma quick
  search autorizada com sessão/call ID, aguardando resposta antes de fechar stdin;
  registrar envelope real uma vez. Resultado ambíguo é reconciliado antes de retry.
- [ ] Observar tentativas/audit/recursos após recovery e um restart controlado;
  provar continuidade/rollback e preservar stack Percival independente.
- [ ] Atualizar o plano do incidente com links e resultados; este ciclo não
  encerra automaticamente P0, investigação de OOM, DR-BATCH-01 ou F5/F6 gerais.

## 6. Matriz mínima de aceite na sessão Positronic

| Caso | Resultado exigido |
|---|---|
| Engine e ferramentas | CLI/Buildx/Compose respondem e Engine ID coincide com deployment |
| Contexto global diferente | Operações do agente permanecem no Engine configurado |
| Docker geral | Inspecionar/logs/exec/copy, criar/parar/remover container de fixture |
| Build e imagens | Build com rede/cache vazio, inspect por ID, tag/save/load/pull de fixture |
| Compose e recursos | Up/down de projeto exclusivo, rede e volume com dados preservados no restart |
| Mount e harness | Staging resolvido pelo daemon, UID correto e conexão de rede comprovada |
| Catálogo legado/V2 | Tools invocáveis coincidem com descoberta e perfil da sessão |
| Manutenção tipada | Submit separado de scan exato, status/cancel/recuperação e semântica de authorize comprovados |
| Promoção MCP | Imagem local qualificada adquire pelo gestor com CAS e owner corretos |
| Falha persistente | Retry/eventos/audit limitados; sem readquirir em cada leitura |
| Crash/restart | Preserva dono vivo/ambíguo, reconcilia morto e não reexecuta efeito incerto |
| Release/deployment | Processo instalado corresponde à candidata e rollback funciona |
| Deep Research | Seis MCPs ready, bootcheck completo e chamada real rastreável quando necessária |

Push/publicação e remoção material são provados em fixture/local ou reutilizando
evidência válida; publicar artefatos reais exige pedido correspondente. Sem
duplicar uma suíte inteira quando o delta só afeta uma superfície.

## 7. Critérios de fechamento e registro de execução

Concluir quando o agente executar a matriz aplicável em sua sessão real, após
instalação e restart, e o caso Deep Research passar pelo gestor/executor efetivo.
Nenhuma operação Docker ordinária pode ficar bloqueada só por recipe ausente,
allowlist legada ou tool anunciada e inacessível no perfil administrativo.

Registrar por etapa: commit/tree, artefatos/imagens, versão do processo, Engine,
interface e sessão utilizadas, request IDs quando existirem, comandos sem
secrets, resultado, limites e rollback. Evitar logs brutos com conteúdo privado.
O acesso administrativo e seu risco permanecem aceitos; os checks servem para
demonstrar funcionalidade, consistência e preservação dos dados do owner.

| Data | Etapa | Resultado |
|---|---|---|
| 2026-11-15 | Planejamento | Bill confirmou escopo ampliado e prioridade funcional; plano e adendo da ADR 0055 criados, sem implantação |
| 2026-11-15 | D0 | Baseline live, sessão diagnóstica, recusa concreta e mapa de correções em §8; duas verificações parciais preservadas, sem corte |
| 2026-11-15 | D1 | Correções versionadas para fixar Engine no launcher/instalador e fixtures aprovadas; instalação live e prova via sessão permanecem abertas conforme §5, D1 |

## 8. Registro D0 — baseline real de 2026-11-15

Bill solicitou executar D0 e fazer commit das alterações. Essa instrução
autoriza o diagnóstico deste registro, incluindo as consultas na sessão real;
não houve implementação de D1–D6, build, scan, promoção, restart ou alteração de
policy/configuração. Os quatro documentos de planejamento já estavam
modificados/criados ao início e integram o mesmo commit. Não foi solicitado push.

### 8.1. Identidade e infraestrutura observadas

O checkout iniciou em `main`, dois commits à frente de `origin/main`, HEAD
`351e173382ec43a402950c4be5f02b0100fabe65`, Git tree
`39cdf1f84b06d2dff1da4393e970ac4bdd0a2b24`, com alterações apenas nos quatro
documentos deste ciclo. A release executada **não é HEAD**:

| Artefato | Identidade observada |
| --- | --- |
| Deployment ativo | `/home/bill/.local/share/positronic/docker-candidate/real-93f40474252a` |
| Imagem de servidor, reconciliador e TUI | `sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd` |
| Versão HTTP e CLI OCI | `0.1.0-dev.2818c8529be0` |
| Commit da release | `2818c8529be0daf718cb01933a3892270613444b` |
| Source tree da release | `6be506eef84bbb229bd9cffb25cc141723462436ddb88335675d62ab1987aaa7` (identificador do build; não confundir com Git tree de HEAD) |
| Build record referido por `deployment.json` | `sha256:37ff7bcd0484186babb48f1de91347e508014732b78523f60bd2663ed9ae2921` |
| `/opt/positronic/build.json` | SHA-256 `f26e69cfc8c2ab6855c82a98efb425358eef98fa9a0ee6da88b9e189c6a756a8`; Bun `1.3.14`, `linux/amd64`, mesmo commit/source tree |
| `/opt/positronic/bin/opencode` | SHA-256 `3f9f0f2058f8c2ae98b379e89a1d52aba4c93ec7f340337390ee1287dc049c08` |
| Executor host configurado e cópia OCI | SHA-256 `f0fb49116e05b49e82e27d4c4400676af8f032b7f9fbdd4178caf5daae51f525` |
| Diretório da ponte host | `/home/bill/.local/share/positronic/docker-candidate/real-c97b2ffa6d3a` (distinto do deployment atual) |
| Launcher host `~/.local/bin/positronic` | Wrapper Python para o deployment atual; SHA-256 `f5252210dd5f7ce98e8edc8494cda77ba458a4eb19a03857b254ddd25b3eb0ed` |
| `positronic-server-cli` host | Wrapper da instalação **nativa** `native/7f787351fe8db107`; versão `0.1.0-native.fa1da06fd1a7.dirty.61e2d07ff646`; wrapper SHA-256 `23f7ad61ae3f8422b17f388326070fe56c0f021da7c2535e8a9a03c2dbed646c` |

O Engine consultado explicitamente com `docker --context default` é
`omarchy-main`, ID `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, Docker `29.9.2`,
API `1.56` (mínima `1.40`), `linux/amd64`, driver `overlayfs` sobre
`io.containerd.snapshotter.v1`. `buildx ls` observou builder `default`, driver
`docker`, nó `default` em execução; o builder `desktop-linux` estava inativo.
O contexto global continua `desktop-linux`, socket
`unix:///home/bill/.docker/desktop/docker.sock`; ele não foi alterado.
O socket do Engine pretendido é `/var/run/docker.sock`, UID `0`, GID `966`,
modo `0660`, conferidos fora do namespace do sandbox do Codex. O operador tem
UID/GID `1000:1000` e grupos `966`/`998`; os processos OCI têm somente `1000`.

| Unit | Estado observado e configuração relevante |
| --- | --- |
| `positronic-docker.service` | `activating/start-post`; Compose do deployment atual; `ExecStartPre=docker info` e Compose sem seleção explícita de Engine; bootcheck aguarda os seis MCPs |
| `positronic-docker-executor.service` | `active/running`; `flock` → executor no diretório `real-c97b2ffa6d3a`; `DOCKER_CONTEXT=default`; drop-ins VCS, policy e deployment preservados |
| `positronic-broker-native.service` | `inactive/dead` |
| `positronic-update-controller.service` | `inactive/dead`, último `ExecMainStatus=0`; não foi disparada |

Os três serviços Compose usam `1000:1000`; servidor e TUI têm `group_add=[]`.
Servidor e reconciliador têm rootfs read-only, HOME de processo em
`<deployment>/process-home` montado em `/home/bill`, e os binds existentes de
`/home/bill/.positronic`, `/home/bill/Projects` e vault Notes de fixture no
mesmo path absoluto. A ponte é montada RO em `/run/positronic-executor`.
`TMPDIR=/home/bill/.positronic/runtime/tmp` é compartilhado pelo bind de HOME;
o `/tmp` privado não foi usado como origem de bind Docker. TLS e senha ficam
em mounts de arquivos RO, sem valores neste registro. A porta é
`127.0.0.1:4196:4096`, com HTTPS e CA do placement verificadas pela consulta.

**Ausentes no Compose e container atuais:** bind do socket Docker,
`DOCKER_HOST`, `DOCKER_CONTEXT`, `POSITRONIC_MCP_DOCKER_BACKEND`, grupo `966`,
barreira de atualização e mount da autoridade de deployment. O
`compose-source.json` também não contém socket/backend direto. O launcher
instalado usa `--placement-only`; esse modo do renderer preserva o backend
existente e pula a adição de endpoint, socket e grupo. Ele não recupera a
configuração direta perdida. Não foi atribuída a perda a um commit específico
sem evidência do procedimento que produziu esse Compose.

### 8.2. Health, inventário e prova na sessão

Consultas autenticadas com a CA do deployment: `/global/health`,
`/api/session/active`, `/session/status`, `/experimental/positronic/mcp/installed`,
`/config`, `/agent`, `/api/agent` e catálogos `/experimental/tool`.
Health retornou `healthy=true` na versão acima. Não havia drain V2 ativo.
O status legado inicialmente mostrou `ses_ea6b920d8ffevhkZXO1qigyp20` em
retry de provider, tentativa 5, por limite do plano de tokens; na releitura
retornou `{}`. Não foi interrompida, retomada ou reenviada nenhuma sessão
existente. A ausência de entradas V2 não foi tratada como prova de ausência de
trabalho legado.

| MCP global ativado | Revisão do servidor | Runtime observado |
| --- | --- | --- |
| `agentmail` | 20 | ready |
| `khan-calendar` | 15 | ready |
| `deep-research` | 27 | degraded; `connection-failed`, `execution-acquire-failed (acquire)` |
| `notes` | 26 | ready |
| `weather` | 9 | ready |
| `osm` | 6 | ready |

O campo de configuração `statuses.deep-research=ready` indica elegibilidade
do perfil; **não** substitui `runtime.deep-research=degraded`. Existem cinco
containers MCP Positronic persistentes e nenhum de Deep Research. Containers
Percival/Nanobot independentes permaneceram em execução e não foram operados.

`opencode mcp server show deep-research` releu configuração revisão `1`,
configuration ID `19ade361-1b7b-4c68-8fc3-bcdfb92b7811`, rede `bridge`, um
mount RO do arquivo de segredo já existente em `/app/.env`, três nomes de
variáveis por referência e as cinco tools esperadas. `server local-images`
retornou revisão `26`, com candidata e baseline autorizadas. A candidata é
`sha256:3c8f1c6956158b6cb1069eb8994abbebde276dddb45eafd8b3523ceed50e24c2`;
o baseline preservado é
`sha256:55e0cec23cf185fd753e2023d7f608eb381107d97458eb4294a7c68d9dec8990`.
Ambos existem no Engine `default`, confirmados por ID completo. As labels da
candidata indicam versão `3.0.1` e commit
`64e005491f63a907005276726a9fe64635023264`. Nenhum rebuild ou smoke pago foi
repetido. A conformance histórica continua com seus limites, inclusive a
resposta perdida por fechamento de stdin; D0 não a transforma em duas chamadas
funcionais comprovadas.

Foi criada somente a sessão diagnóstica
`ses_e20723101ffeL2rVpj5p6cNPMp`, agente `build`, no HOME Positronic. Pelo
endpoint suportado `/session/:id/shell`, os comandos foram persistidos como
chamadas `bash` reais, sem provider nessa primeira sequência:

| Comando na sessão | Resultado |
| --- | --- |
| `id` | UID/GID `1000:1000`, somente grupo `1000` |
| `docker version` | Cliente `29.9.2`, API `1.56`; falha de conexão: socket inexistente |
| `docker info` | Lista cliente/plugins; Engine inacessível pelo mesmo socket |
| `docker buildx version` | `v0.39.0`, commit `360040a78d6113dc84e5d4dcdf0f438e1be7a41f` |
| `docker compose version` | `v5.7.1` |
| `docker image inspect <ID completo da candidata> --format '{{.Id}}'` | Falha de conexão, não ausência da imagem no Engine host |

O `docker version` está no message ID `msg_1df8dd024001vbKdXML4eBrNgB`, call ID
`01M7FRVM1609N1V4M59755BA5W`; a inspeção está em
`msg_1df8dd387001sMknb02pms2YnX`, call ID `01M7FRVMWDE79H46F9RFWC1W12`.
O estado `completed` desses shell parts indica término da chamada; a saída
mostra a falha Docker. A API não forneceu exit code nesses parts, portanto
não foi inventado um código.

### 8.3. Tools, permissões, CLI e instruções

No provider legado da mesma sessão, duas leituras reais foram executadas em
`msg_1df8f20bd001brpy6wDfPXNClN`:

- `runtime_capabilities`, call ID `call_765f58a5d370445889c4b6041e61c051`,
  com projeto explícito e refresh, observado em `2026-11-15T14:14:47.682Z`:
  `dockerDirect.state=unconfigured`, `client=present`, `endpoint=unset`,
  `bridgeConfigured=true`, manutenção/VCS anunciadas disponíveis e
  `policy.authorityConfigured=false`.
- `runtime_policy_get`, call ID `call_5b0072d366fe430296cccc8e5f1c36a0`,
  selection `maintenance/project/percival-deep-research/canonical`:
  retornou `policy-unavailable`, sem visão de revisões loaded/persisted.

| Superfície | Evidência e filtro |
| --- | --- |
| Legado, catálogo instalado para `openai/gpt-6-luna` | `bash`, `image_job`, `image_authorize`, runtime/policy/VCS e deployment presentes; `image_scan`, `image_build`, `image_remove` ausentes |
| Causa de `image_scan` no legado | `packages/opencode/src/tool/registry.ts` inicializa a tool, mas omite `tool.image_scan` de `builtin`; mesmo código no commit da release e em HEAD |
| Filtro de modelo legado | `gpt-*` seleciona `apply_patch` e retira `edit`/`write`; websearch depende de provider/flags e não apareceu no catálogo materializado. Nenhum desses filtros explica `image_scan` |
| Perfil administrativo observado | `/config`, `/agent` e `/api/agent` permitem `bash` para `build`; não há deny de imagem nesse perfil. `external_directory=ask` permanece. Não foi encontrada regra de shell que explique o socket ausente |
| Code mode | Não habilitado na configuração observada; `execute` ausente. Não explica as tools administrativas omitidas |
| V2 em fonte | `packages/opencode/src/positronic/runtime/tools-v2.ts` registra `image_scan`, `image_job`, `image_authorize`; `packages/core/src/tool/builtins.ts` inclui Bash. Materialização em `tool/registry.ts` do Core remove tools com deny total por ação; não aplica o filtro GPT do legado |
| Deployment tools V2 em fonte | Não registradas em `RuntimeToolsV2`, apesar de existirem no catálogo legado; verificar paridade em D2 conforme o contrato necessário |
| CLI host nativa antiga | `positronic-server-cli mcp --help` não contém `maintenance`, `vcs` ou `policy` |
| CLI OCI atual | `/opt/positronic/bin/opencode mcp --help` contém `maintenance`, `vcs`, `policy`; `mcp maintenance capabilities` funciona na ponte. Não existe executável chamado `positronic-server-cli` na imagem |

**Limite V2:** OpenAPI da release anuncia `POST /api/session/{sessionID}/prompt`
como admissão durável com agendamento automático, exceto quando `resume=false`;
o payload aceita `resume`. Não há endpoint público `resume`/`wake` para sessão.
A execução inicial foi admitida como message ID
`msg_1df94567f001cvb3INMPLdykEg`, admittedSeq `76`, e promovida no seq `77`.
O histórico após 77 permaneceu vazio e `/api/session/active` permaneceu vazio.
Uma repetição idempotente com o mesmo ID/conteúdo retornou o mesmo seq 76; uma
segunda reconciliação com `resume=true` também retornou a mesma admissão, sem
atividade ou eventos posteriores. Assim, não houve execução V2 observável nem
catálogo recebido pelo provider. O endpoint OpenAPI `POST .../wait` retornou
503; a implementação correspondente em HEAD declara `wait` indisponível. A
causa da falha de agendamento na release permanece sem diagnóstico pela API.
Não se enviou outro prompt com novo ID, pois isso poderia drenar tanto a entrada
original quanto uma duplicata. D2 deve resolver/expor resume observável antes
de repetir esse ensaio; a fonte de `RuntimeToolsV2` não é prova live.

| Skill `mcp-docker-workflow` | SHA-256 |
| --- | --- |
| Fonte versionada e asset da imagem | `6f976b05a67453733c95848caf7ea08f25bf97f738a3d365947e89e63cac91a2` |
| Instalada em `$POSITRONIC_HOME/global-skills/mcp-docker-workflow/SKILL.md` | `532fa90dda0afcc87ea422b7176847a01b307b01526130e99f189b1d19e311ed` |

O asset foi conferido em
`/opt/positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md`
e no manifesto `assets.json`. A instalada ainda orienta `image_build` e
`image_remove`, removidas, e afirma que CLI/socket não precisam existir.
`sha256sum` e diff reproduzidos em 2026-11-15 confirmam que fonte e asset têm
hash `6f976b05…`, enquanto a instalada tem `532fa90d…`. As diferenças efetivas
na instalada são: recomenda `image_build` para build/scan/SBOM tipado; trata
`image_remove` como remoção administrativa; condiciona build genérico a
projeto/receita host e afirma que o container do agente não precisa de CLI nem
socket. A fonte orienta Docker direto via shell para candidatos locais, separa
isso do pipeline gerenciado e da autorização de imagens, e exige verificar o
Engine/Buildx quando necessário. Portanto a cópia instalada direciona o agente
para tools ausentes e oculta a via direta autorizada; ela não explica, por si,
os filtros do catálogo.
O seed preserva arquivos existentes (`positronic/runtime/seed.c`), portanto
trocar a imagem não atualiza essa cópia. O próprio template atual conserva no
fim o parágrafo legado “Somente receitas host anunciadas podem construir”,
em conflito com sua introdução Docker direto. D4 deve corrigir o texto e
oferecer upgrade com diff, preservando customizações. D0 não sobrescreveu a skill.

### 8.4. Aquisição: decisão concreta e limite da policy

`opencode mcp server preview deep-research percival-deep-research` retornou
`available=true`, refresh key `27:19ade361-1b7b-4c68-8fc3-bcdfb92b7811:1`,
comando Docker com candidata pinada, rede/mount/env por referência preservados
e cinco tools. `bridge.dockerEnabled()` escolhe ponte quando há socket de
executor e `POSITRONIC_MCP_DOCKER_BACKEND` não é `direct`; esse é o ambiente
efetivamente observado. A presença do Docker CLI não muda essa seleção.

Uma única aquisição diagnóstica adicional usou esse comando exato, retornado
pelo gestor, e o projeto registrado, pelo protocolo autenticado `acquire` da
ponte existente. O token foi lido por referência sem aparecer em argv/saída.
Resposta: **`{"ok":false,"code":"policy-denied"}`**. Não foi criado lease/CID
ou container nessa chamada. A API de runtime reduz essa causa a
`execution-acquire-failed (acquire)`.

No dispatcher de `packages/positronic-mcp-docker/src/executor.ts`, essa recusa
vem depois de encontrar o comando no perfil efetivo: exige correspondência
exata em `options.commands` ou `maintenance.allows(...)`. A descoberta live
de `percival-deep-research/canonical` mostrou `association=not-configured`,
sem `serverId`; o fallback `allows` procura uma receita associada ao ID
`deep-research`. Logo esse fallback não atende o perfil atual. A receita
anunciada é genérica, `network=none`, report-only, timeout `120000`, hash
`6d280a491c59a6659270cd88650a2dfcf6f69077e14b0b6b8a1ac8c28745dab2`.

O arquivo **persistido** `executor-policy.json` indicado pela unit contém
o template Deep Research com baseline `sha256:55e0cec2…`, não a candidata.
Isso é evidência de configuração persistida, **não** prova independente do
array carregado em memória: o executor carrega `commands` no startup e não
expõe sua projeção/revisão no endpoint `capabilities`. A resposta efetiva
`policy-denied` prova que o comando atual não passou naquele processo.

A leitura suportada de policy foi tentada pela tool real e ficou indisponível
por falta de autoridade no servidor. O Compose não entrega a autoridade de
policy ao processo atual; `policy-authority.ts` requer o descritor vinculado ao
PID do launcher. Os drop-ins host anunciam a autoridade, mas não substituem
sua entrega ao servidor. Não foi usado bootstrap manual, assinatura fabricada,
edição de arquivo privado ou inferência pelo digest persistido. Permanecem
abertas as revisões loaded/persisted por interface e, para o array estático de
aquisição, sua observabilidade administrativa. Essa é uma lacuna de
observabilidade/autoridade do deployment, não uma policy cujo conteúdo possa
ser inferido do arquivo persistido. A falha anterior em acquire continua sem
lease/CID; não foi feita nova aquisição porque não há leitura suportada da
policy efetiva e o audit D0 já registrara 208 tentativas em um minuto.

`MaintenanceJobs.authorizeImage` exige build concluído, hashes scan/SBOM e
associação de servidor; rejeita scan-only e termina em
`managed.authorizeLocalImage`. Não reescreve `options.commands`. `allows`
aceita saída de build elegível somente sob receita/perfil associados. Portanto
um novo scan ou uma autorização local repetida não corrige o diagnóstico
observado. D3 deve qualificar a seleção direta já existente; se a ponte
continuar adquirindo MCPs, precisa de reconciliação suportada própria.

### 8.5. Ponte remanescente, audit e pedidos

| Consumidor atual | Backend observado | Implicação para o corte futuro |
| --- | --- | --- |
| Servidor MCP, reconciliador e CLI de gestão | Ponte host para acquire/attach/close, recuperação e consultas Docker | Migrar juntos ao direto em D3, com exclusão e ownership; não deixar dois donos |
| Shell da sessão | Docker CLI OCI, socket ausente | D1 deve entregar endpoint/grupo/bind a partir de configuração única |
| `runtime_capabilities`, `image_job`, `image_authorize`, CLI maintenance e futuro `image_scan` legado | Ponte de manutenção | Preservar recibos e reconciliação, mesmo após migração de aquisição |
| VCS, preflight/publicação, status/reconciliação | Ponte host com grants e SSH host-side | Manter a unit e contratos VCS; nenhum push foi feito |
| Policy get/update/status | Ponte anuncia suporte; servidor sem autoridade | D2 deve restaurar entrega suportada da autoridade e visão loaded/persisted |
| Deployment submit/status/reconcile | Transporte host e controller existentes; servidor sem bindings de autoridade/barreira | Revalidar integração antes de atualização, sem disparar controller em D0 |

Não há interface administrativa global de listagem de jobs nesse CLI; a
descoberta recupera chamadas da própria sessão. `requests=[]` na sessão D0
não significa ausência de jobs de outras sessões. Foi feito inventário somente
de metadados nos diretórios de recibos apontados pelas configurações host:

- Imagens: `~/.local/share/positronic/docker-maintenance`, 46 recibos,
  27 `succeeded`, 19 `failed`; nenhum `queued`, `running` ou `interrupted`.
- VCS: `.../real-fa4c69797ff0/vcs-state`, 94 recibos, 84 `succeeded`,
  10 `failed`; nenhum estado não terminal encontrado.
- Deployment: ledger configurado `.../real-c97b2ffa6d3a/update-controller/ledger`
  sem pedidos JSON encontrados. A unit controller não foi iniciada.

Essas contagens são um snapshot de arquivos de recibo, não uma nova API nem
garantia de quiescência para um corte posterior. O único recibo de imagem do
projeto Deep Research encontrado foi relido também pela CLI suportada
`mcp maintenance status`:
`9a2d2c8808dc531ec4a3d0062264d9b16c91123c61a74d03290c8d6b24a7f107`,
sessão origem `ses_e2343746bffe4054vyfcheIXII`, estado `failed`, fase `build`,
`phase-failed`, exit code `1`, terminado `2026-11-15T01:19:36.623Z`, sem
image ID e `imageResolution=unverified`. Não é recibo da candidata atual;
nenhum submit, scan, cancel, authorize ou retry foi enviado em D0.

O audit documentado em `$POSITRONIC_HOME/logs/audit.jsonl` foi apenas lido,
sem copiar seu conteúdo bruto. Às `14:16:36Z`, tinha `597510484` bytes e
40958 eventos lifecycle de Deep Research acumulados. Uma amostra limitada ao
último MiB registrou, de `14:15:56.881Z` a `14:16:56.750Z`, **415 eventos**
de Deep Research: 208 `started`, 207 `failed`, 208 attempt IDs distintos.
As falhas repetem `stage=acquire`, `code=execution-acquire-failed`.
Isso comprova tempestade de aquisição naquele intervalo, não sua causa de OOM.

O delta entre commit instalado e HEAD contém as correções de
`packages/opencode/src/mcp/index.ts`, `location-tools.ts` e
`managed-stdio.ts` (coalescência de refresh, eventos por mudança real, bloqueio
de retry por leitura e cleanup de aquisição rejeitada). Elas **não estão na
imagem instalada**. D5 deve implantar e observar as correções do plano do
incidente; a evidência de testes do checkout não prova contenção no runtime atual.

### 8.6. Mapa de divergências e próximo delta mínimo

| Domínio / causa localizada | Arquivo ou artefato afetado | Correção mínima a executar na etapa própria |
| --- | --- | --- |
| Infraestrutura: Compose atual perdeu acesso direto; placement-only conserva a ponte | `compose-source.json`/`compose.json` do deployment; `positronic-docker-access.py`, instalador e launcher | D1: gerar deployment com socket, GID `966`, endpoint e backend explícitos para servidor/reconciliador, preservando placement, HOME e overrides |
| Infraestrutura: comandos host dependem do contexto global | Unit Docker e `positronic-docker-launch.py` (`--version`, up/down/bootcheck/attach) | D1/P4 do incidente: resolver Engine pelo deployment e verificar ID, sem alterar contexto global |
| Exposição: `image_scan` inicializada mas omitida do catálogo legado | `packages/opencode/src/tool/registry.ts` | D2: incluir no catálogo real e cobrir paridade; não recriar `image_build` |
| Exposição: CLI host é nativa antiga; CLI OCI já tem maintenance | Wrapper `~/.local/bin/positronic-server-cli`, entrada OCI `positronic cli`/`bin/opencode` | D2: fornecer caminho host compatível com a release Docker e qualificar help/operações; não diagnosticar toda a imagem como sem CLI |
| Exposição: anúncio de permissões/receita não garante tool/interface disponível | `positronic/runtime/access.ts`, catálogos e CLI | D2: distinguir suporte, interface, permissão, autoridade e saúde; completar a prova V2 sem reenviar o prompt admitido |
| Autorização: ponte recusa candidata; receita genérica sem associação não atende `allows` | Deployment/backend, `bridge.ts`, `executor.ts`, `maintenance.ts` | D3: gestor e reconciliador pelo direto já implementado; se necessário manter aquisição na ponte, reconciliar política por interface e provar carregamento |
| Autorização/observabilidade: servidor sem signer; array estático sem projeção administrativa | Bindings do launcher de policy, `policy-authority.ts`, `runtime-policy.ts`/executor | D2/D3: restaurar autoridade pelo fluxo suportado e ler revisões; não usar arquivo persistido como prova de memória |
| Distribuição: skill instalada antiga e parágrafo contraditório no template | `global-skills/mcp-docker-workflow`, template e `seed.c` | D4: corrigir instruções e oferecer upgrade com diff, preservando customizações |
| Runtime: tempestade de retries; correções recentes fora da imagem | Imagem `93f40474252a…` vs HEAD, três arquivos MCP acima | D5: build/corte do delta autorizado posteriormente e observação; não atribuir ausência de storm ao checkout |
| Atualização: controller existe, servidor sem bindings atuais | Compose e configuração de autoridade/barreira do controller | D5: reler snapshot/configuração e integrar fluxo existente antes do corte, preservando rollback independente |

**Verificações e limites:** consultas Docker/HTTP/CLI e chamadas reais acima;
comparação do commit instalado com HEAD, hashes da skill e metadados de
recibos/audit. Alterações desta tarefa são documentais; não exigem rebuild,
typecheck ou testes de pacotes. `git diff --check` e resolução dos links locais
novos são os checks do commit. A varredura dos quatro documentos encontrou um
link histórico externo já ausente no plano anterior, para
`percival-notes-mcp/docs/issues/2026-11-09-notes-nfb-remediation-image-cycle.md`;
isso não foi tratado como falha introduzida por D0. Nenhuma fonte incorporada foi
editada; não se regenerou catálogo/SDK nem se criou ADR adicional. Continuam
abertos os dois itens parciais de D0: catálogo efetivamente entregue no runner
V2 e leitura de policy loaded/persisted pela interface. O mapa de causas está
entregue; essas ausências devem orientar D2/D3, sem apresentá-las como provas
concluídas. Não houve mudança de deployment a reverter; as imagens, os dados,
as configurações e as opções de rollback existentes foram preservados.
