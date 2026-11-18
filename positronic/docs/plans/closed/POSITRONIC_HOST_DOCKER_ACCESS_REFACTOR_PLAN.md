# Plano — Refatoração do acesso administrativo ao Docker do host

> **Arquivo histórico:** conclusão registrada no escopo e ambiente da época. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define execução nativa como alvo; este registro não comprova qualificação nativa nem encerra pendências de outras issues.


| Campo              | Valor                                                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status             | P0–P7 concluídas localmente; P8 consolidação documental concluída. Distribuição geral F5.0/F6.0 e atualização autônoma continuam em seus planos próprios |
| Data               | 2026-11-09                                                                                                                                                  |
| Última atualização | 2026-11-11                                                                                                                                                  |
| Owner e decisor    | Bill Kopp                                                                                                                                                   |
| Decisão vigente    | [ADR 0055](../../decisions/0055-trusted-host-docker-access.md)                                                                                                 |
| Fase               | Runtime OCI/operação F5.0 e integração MCP F6.0, sem depender da App Store                                                                                  |
| Origem             | Discussão de Bill sobre as limitações Docker recorrentes e [issue 0034](../../issues/closed/0034-agent-cannot-run-approved-docker-operations-through-native-tools.md) |
| Registro técnico   | Este plano; registrar aqui implementação, comandos relevantes, artefatos, resultados e pendências                                                           |

## 1. Objetivo, autorização e precedência

**Continuação de 2026-11-15:** Bill reafirmou acesso amplo ao Engine do host e
prioridade à funcionalidade. O novo ciclo de correção da disponibilidade real
de Docker, tools e aquisição MCP está no
[plano Docker first](./POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md).
P0–P8 deste documento preservam suas evidências históricas; o novo plano é o
registro técnico das regressões e mudanças posteriores.

Entregar Docker CLI, Buildx e Compose na imagem do Positronic, conectados ao
Engine do host pelo socket Unix. O agente deve executar scripts e operações
Docker gerais pelo shell, sem exigir uma nova operação tipada para cada tarefa.
O ciclo deve cobrir desenvolvimento, build, scan/SBOM quando exigidos, execução
de harnesses, promoção gerenciada, diagnóstico, atualização e rollback.

Bill aceitou expressamente o Positronic como administrador confiável do Docker
do host, incluindo as consequências do acesso a um Engine rootful. Essa decisão
não exige nova aceitação por pacote, comando ordinário ou etapa. A solicitação
inicial autorizou criar o plano, atualizar decisões/documentação relacionada e
fazer commit/push em `main`. Posteriormente, Bill autorizou a execução de P0,
P1 e P2, e solicitou o registro e commit das alterações realizadas. Em seguida,
autorizou executar P3 e concluir P2. O escopo
atual de P2 é a preparação e prova em fixture; o corte no deployment real
permanece nas etapas posteriores, reutilizando a decisão arquitetural já tomada.

A ADR 0055 substitui a exclusividade do executor Docker na ADR 0054, a proibição
de socket no Compose da ADR 0046 e os trechos conflitantes de F5.0/F6.0 e das
issues 0030/0034. Registros antigos continuam como evidência do que foi entregue,
sem transformar restrições históricas em bloqueios para esta arquitetura.

## 2. Diagnóstico e evidências de partida

| Fonte | Resultado observado no código ou registro | Ação neste ciclo |
| --- | --- | --- |
| `positronic/Dockerfile` | Runtime não incorpora Docker CLI/Buildx/Compose; build compila executor host | Incorporar ferramentas fixadas, sem copiar binários do host |
| [ADR 0054](../../decisions/0054-oci-mcp-executor.md) | Engine atrás de socket privado autenticado e operações enumeradas | Retirar essa exclusividade; preservar capacidades e evidências úteis |
| `packages/positronic-mcp-docker/src/executor.ts` | Dispatcher permite maintenance-submit/scan/status/cancel/authorize/remove | Não expandir o dispatcher para toda operação Docker nova |
| [0028](../../issues/closed/0028-oci-agent-cannot-maintain-container-image-lifecycle.md) | Pipeline de manutenção implantado, autonomia geral incompleta | Preservar scan/SBOM, snapshots, resultados recuperáveis e autorização gerenciada |
| [0030](../../issues/closed/0030-host-executor-cannot-verify-the-built-container-runtime.md) | Harness de runtime fora do pipeline | Rodar harness real pela via direta e associar evidência à imagem |
| [0032](./POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md) | Diagnóstico/policy implementados | Reusar evidência válida; manter erros acionáveis e proteção de secrets |
| [0033](./POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md) | Nome, manifesto e referência local verificada entregues | Preservar distinção image ID/manifesto e interoperabilidade de bases |
| [0034](../../issues/closed/0034-agent-cannot-run-approved-docker-operations-through-native-tools.md) | Conformance e atualização do executor continuam manuais | Provar os dois fluxos, sem novo catálogo obrigatório de comandos |
| `execution.ts` / [ADR 0046](../../decisions/0046-mcp-execution-ownership.md) | Recovery usa machine/boot/PID/start e `/proc` | Adaptar namespaces antes de migrar ownership para OCI |
| [Migração local](../../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md) | Stack Docker + executor host, HOME existente e nativo preservado | Descobrir deployment efetivo; não confundir Compose de referência com instalação |

Esta tabela é levantamento documental, não inspeção live nesta rodada. P0 deve
confirmar versões, pendências e consumidores na instalação real.

## 3. Escopo e contratos de implementação

### 3.1. Endpoint, identidade e ferramentas

- Distribuir cliente, Buildx e Compose com versões, hashes/origens e licenças
  registrados no build; verificar arquitetura, bibliotecas e descoberta dos
  plugins sob o UID/HOME efetivo. Não adicionar daemon Docker ao runtime.
- Derivar o endpoint efetivo da instalação. Suportar inicialmente socket Unix
  local rootful Linux; usar uma única configuração autoritativa, projetada para
  shell, gestor e jobs. Validar precedência de `DOCKER_HOST`, `DOCKER_CONTEXT`,
  flags e configuração Buildx; conflito deve ser explícito, sem fallback mudo.
- Confirmar Engine ID, API negociada, plataforma, driver/store e builder. Um
  builder remoto/isolado não deve ser presumido equivalente ao store do host.
- Resolver GID numérico do socket no deployment e usar grupo suplementar.
  Preservar UID/GID e não exigir conta/grupo com nome igual dentro da imagem.
- Não usar `--privileged`, `pid: host`, chmod amplo, socket TCP aberto, mount de
  `/` ou `/var/lib/docker`. Não distribuir o socket aos MCPs por omissão.
- Tratar socket ausente, inacessível, endpoint errado e plugin ausente como
  diagnósticos distintos. Recriação do socket após restart do daemon pode exigir
  recriar o agente; provar e documentar o comportamento suportado.

### 3.2. Filesystem, ferramentas de projeto e rede

- Conservar paths absolutos dos projetos, estado e referências de secrets já
  autorizados. Não migrar HOME, copiar credenciais ou mudar donos recursivamente.
- Criar diretório privado de trabalho temporário compartilhado no mesmo path
  absoluto no host/agente, com subdiretório por execução, ownership e cleanup
  dirigido. Não compartilhar `/tmp` inteiro nem presumir que o `/tmp` privado
  do agente possa ser bind-mounted pelo daemon.
- Revisar harnesses que usam `mktemp`, `tempfile`, mounts relativos, `PWD` e
  Compose interpolation. Builds enviam contexto pelo cliente; bind mounts de
  runtime são resolvidos no host. Não tratar os dois casos como equivalentes.
- Levantar Python, shell, scanners, credential helpers e demais dependências
  reais de Notes, Weather e build do core. Definir quais entram na imagem e
  quais rodam em containers de ferramentas fixados; não montar toolchain host.
- Fixar redes e endereços de testes. Preferir rede de fixture com nomes DNS
  explícitos ou acesso suportado ao host para portas publicadas. Não mudar MCPs
  para `network: host` como correção genérica. Tratar proxy/DNS separadamente.
- Declarar limites de recursos nos workloads lançados: limites do container do
  agente não limitam automaticamente containers irmãos criados no Engine.

### 3.3. MCP, ownership e recuperação

- Manter `opencode serve`, inventário/perfis v2, Global/Local, revisões/CAS,
  pins imutáveis, instalação desativada e gates de tools. CLI não promove pin.
- A via direta deve preservar create antes de attach, cancelamento, drenagem de
  streams, cleanup por CID/labels e resultado incerto sem retry automático.
- Introduzir identidade suficiente para distinguir processo/namespace OCI de
  dono host legado. Escolher schema compatível em P0/P3 e testar sua migração;
  não usar PID visto no container como prova de morte de um processo host.
- Identificar instância OCI por identidade verificável no Engine e geração de
  processo/execução; falha de inspeção ou namespace desconhecido é ambígua.
  Não adotar recursos apenas por nome/imagem. Não usar `pid: host` para evitar
  implementar identidade. Não expor machine-id artificial como equivalência.
- Garantir exclusão entre donos antigos e novos por HOME/Engine; impedir
  reconciliação concorrente da mesma execução durante o corte e rollback.
- Auditar também locks compartilhados, incluindo `managed.ts` e seu
  `registry.lock`, que hoje decide liveness por PID no namespace local. Adotar
  exclusão e recovery seguros entre host e OCI, inclusive para locks legados,
  PID coincidente/reutilizado, crash e dono ambíguo; não apagar lock de dono
  possivelmente vivo nem admitir dois escritores do inventário.
- Administração direta pode causar drift; o gestor detecta CID ausente, geração
  divergente e configuração inconsistente e reconcilia apenas recursos próprios.
  Não criar um segundo inventário nem editar registros MCP à mão.

### 3.4. Tools tipadas, evidências e executor remanescente

- Shell com Docker completo é o caminho geral. Tools tipadas existentes são
  conveniência e evidência, não requisito para cada nova operação Docker.
- Preservar leitura dos recibos já produzidos e os contratos ainda consumidos.
  Reusar o pipeline necessário, evitando duplicar build/scan em dois backends
  novos. Mudanças de backend devem declarar proveniência, capacidades e versão.
- Retirar as tools nativas `image_build` e `image_remove` após qualificar seus
  substitutos: build geral pelo shell e remoção explícita pelo Docker, mantendo
  para o fluxo gerenciado as verificações de identidade, referências, leases e
  rollback. Docker direto não produz automaticamente scan, SBOM ou recibo.
- Manter `image_scan` enquanto for necessário para qualificar imagem exata com
  evidência e gate gerenciados; `image_authorize` enquanto for a operação de
  autorização gerenciada; e `image_job` para status, cancelamento e recuperação
  dos jobs ainda existentes, inclusive históricos. Sua eventual retirada exige
  substituto comprovado para cada contrato e não decorre só do acesso ao socket.
  Manter `runtime_capabilities` e tools VCS/policy enquanto servirem esses domínios.
- Antes da retirada, mapear consumidores, sessões e jobs pendentes, CLI/API,
  permissões, schedules, schemas, instruções e histórico legado/V2. Concluir ou
  reconciliar efeitos pendentes sem retry; preservar leitura de recibos e acesso
  recuperável. Atualizar descoberta e consumidores, sem anunciar tools removidas.
- `runtime_capabilities` deve distinguir acesso Docker direto, plugins, Engine
  observado, pipeline tipado e ponte VCS. Não anunciar execução qualificada
  somente porque há socket/CLI. Usar projeções sem secrets e sem probes caros
  a cada turno; seguir a arquitetura de System Context já vigente.
- Preservar diagnóstico, image ID versus manifesto, contexto de fonte, scan/SBOM,
  remoção seletiva, operações recuperáveis e reconciliação de resultados incertos.
  Build direto não recebe recibo de job tipado inventado.
- Registrar conformance com commit/hash do harness, imagem exata, invocação
  sem secrets, ambiente relevante, exit code e saída limitada/redigida. Gate
  reprovado impede qualificação gerenciada; passar um harness não promove MCP.
- Ponte VCS, SSH e seus grants continuam host-side. Não copiar chaves para
  permitir Docker. Desativar somente as responsabilidades Docker sem consumidores;
  se a mesma unit ainda serve VCS, conservar ou separar esse papel explicitamente.

### 3.5. Atualização, reinício e rollback

- Atualização deve continuar após parar o agente que a solicitou. Reusar o fluxo
  host-owned existente ou um helper de escopo estreito, disparável pelo agente,
  sem shell host genérico, novo daemon de agente ou acesso privilegiado improvisado.
- O mecanismo deve construir/receber artefato explícito do core usando
  `positronic/Dockerfile` e build record, verificar identidade e versão, obter
  lock, drenar sessões/jobs, preservar configuração e guardar release anterior.
- A interface precisa de ID durável/status consultável após reconexão, proteção
  contra retry de efeito incerto, validação de alvo e rollback independente do
  agente novo. Definir transporte e integração systemd em P6; Docker socket
  sozinho não chama `systemctl --user` nem substitui essa integração.
- Definir em P0 a máquina de estados e os pontos duráveis: admitir pedido com ID
  antes de bloquear novas admissões; devolver o ID e liberar a sessão solicitante
  para que seu próprio drain não bloqueie a troca; drenar o restante, executar a
  troca fora do agente e consultar o mesmo pedido após reconexão. Definir como
  lidar com trabalho já admitido, concorrência, crash em cada transição e pedido
  de efeito incerto, sem repetir efeitos nem perder entradas duráveis.
- Manter startup policy, units e HOME configurados; não ativar linger ou serviço
  nativo. Não permitir que restart policy ou reconciliador antigos revertam o
  corte. Não atualizar enquanto houver sessão/job ativo sem drenagem suportada.

## 4. Fora do corte inicial

Não inclui DinD, migração para rootless, Docker Desktop, Engines remotos,
provisionamento de VPS/VM, App Store, publicação em registry, alteração de
credenciais VCS, daemon próprio ou reescrita de Session V2. Sem prune global,
adoção de containers Percival, acesso ao vault Notes real em testes, migração de
HOME ou relaxamento automático do perfil dos MCPs. Nenhuma promessa de isolamento
do host contra um administrador com acesso pleno ao Engine.

## 5. Etapas e entregáveis

Ordem: P0 define os inputs de P1/P2/P3; P2 depende da candidata P1; P4 depende
da migração de ownership P3. P5 e a prova integrada de P6 usam a candidata que
incorpora P1–P4. Antes do corte P7, concluir P6 e as provas pré-corte de P5 e
C1–C11 aplicáveis à candidata; a prova do backend efetivamente instalado e os
critérios operacionais dependentes do corte são verificados durante P7, antes de
declará-lo concluído. Falha nessa verificação exige o rollback da §8. P8 consolida
o artefato final. Implementar código de etapas independentes não dispensa essa
ordem de provas.

### P0 — Baseline e desenho de transição

- [x] Inspecionar deployment efetivo e scripts de operação; registrar imagem,
  versão, Engine/API, socket/GID, builder/store, UID/GID, paths e redes sem secrets.
- [x] Mapear consumidores Docker/VCS/policy da ponte, units/reconciliadores,
  sessões/jobs ativos e baseline de saúde e MCPs habilitados.
- [x] Mapear dependências dos harnesses e do build canônico; reler pendências
  0030/0034 e correção `dirty` em código e binário efetivamente instalado.
- [x] Definir configuração única de endpoint/builder, esquema de identidade OCI,
  compatibilidade de registros e mecanismo de atualização que será usado em P6.
- [x] Mapear locks e escritores host/OCI, inclusive `registry.lock`, e definir
  migração, exclusão e tratamento de registros legados/ambíguos.
- [x] Definir máquina de estados do pedido de atualização, incluindo liberação da
  sessão solicitante, barreira de admissão, drain, concorrência e recuperação.
- [x] Registrar mapa consumidor → backend anterior → backend alvo → teste →
  rollback, com arquivos/pacotes realmente afetados e ordem de migração.

**Saída:** baseline e decisões técnicas concretas neste plano. Não reabrir a
aceitação de confiança; levar a Bill apenas nova mudança material de escopo.

### P1 — Imagem com ferramentas Docker.

- [x] Alterar Dockerfile/build inputs para incluir CLI, Buildx e Compose fixados;
  manter o Bun pinado pelo build OCI, sem adotar pin nativo por analogia.
- [x] Definir dependências dos fluxos de P0 e verificar plugins com HOME
  personalizado, rootfs read-only e usuário não-root. Python, curl e util-linux
  deixaram de ser instalados diretamente no runtime na revisão posterior de P5;
  os harnesses que os exigem precisam de ambiente de ferramentas apropriado.
- [x] Registrar versões, hashes/procedência, bibliotecas e SBOM/scan afetados.
  Não reutilizar aprovação de segurança de outra imagem como aprovação da nova.

**Saída:** candidata identificada por image ID/digest e build record, ainda sem
corte no deployment real; `docker --version`, `buildx version` e `compose version`.

### P2 — Deployment, paths e rede em fixture

- [x] Atualizar Compose/deployment autoritativo e launcher para socket/GID,
  endpoint, paths compartilhados e área temporária; parametrizar sem duplicação.
  Integração versionada e ensaiada com unit systemd exclusiva, start/stop e
  attach; instalação na unit operacional permanece na P7, conforme §9/P2/P3.
- [x] Validar socket como socket existente; impedir criação acidental de diretório
  por bind source ausente. Provar erro de permissão sem chmod amplo.
- [x] Provar build, run, inspect, logs, exec, stop, remoção seletiva, rede, volume,
  Buildx com base local e Compose em projeto de fixture isolado.
- [x] Provar escrita/leitura da fixture nos dois namespaces e teste HTTP/stdin;
  verificar rootfs, UID/GID e comportamento de recriação do socket/daemon.
  Leitura/escrita, HTTP/stdin, rootfs, UID/GID e recriação comprovados; restart
  real do daemon/socket qualificado em VM QEMU isolada, conforme §9/P2/P3.

**Saída:** acesso completo funcional e infraestrutura de testes correta. Todos os
recursos de fixture recebem identidade exclusiva e cleanup verifica o Engine.

### P3 — Lifecycle MCP e ownership OCI

- [x] Implementar identidade, leitura de registros legados e recovery compatíveis.
- [x] Migrar locks compartilhados com exclusão entre namespaces e testar dois
  escritores, crash, PID coincidente e owner legado vivo ou ambíguo.
- [x] Migrar aquisição/attach/observe/close/recovery para via direta, inicialmente
  em fixture; garantir um dono por execução e sem concorrência com executor host.
- [x] Exercitar EOF, cancelamento, timeout/create incerto, SIGKILL, PID reutilizado,
  namespace diferente, Engine indisponível e restart/recreate do agente.
- [x] Preservar dono vivo/ambíguo, outro HOME/Engine e containers Percival; detectar
  drift causado por stop/rm direto de uma fixture pertencente ao próprio gestor.
- [x] Testar reconexão de contextos habilitados sem TUI e `/mcp-navigator` (tela MCP) com geração atual.

**Saída:** lifecycle qualificado antes de retirar a mediação Docker operacional.

### P4 — Descoberta, ferramentas e redução da ponte

- [x] Projetar capacidades Docker diretas em legado/V2 e contexto dinâmico;
  remover instruções que tratam ausência de recipes como ausência de capacidade.
- [x] Preservar APIs/recibos e escolher reuso dos jobs tipados para execução local
  quando aplicável; testar erro, cancelamento, status e reconciliação.
- [x] Retirar `image_build` e `image_remove` dos runners legado/V2 no código;
  atualizar contratos, permissões, descoberta, testes e consumidores. A
  qualificação operacional dos substitutos e dos jobs pendentes segue em P5/P7,
  conforme §3.4, antes da retirada da mediação implantada.
  Registrar a decisão para `image_scan`, `image_job` e `image_authorize` e manter
  os contratos ainda necessários, sem excluir jobs ou recibos históricos.
- [x] Preservar pipeline VCS host e seus testes; confirmar que desligar mediação
  Docker não interrompe publicação e consulta autorizadas.
- [x] Marcar/remover código e configuração obsoletos somente após mapear todos os
  consumidores. Registrar prazo/condição de retirada do fallback temporário.

**Saída:** operação geral pelo shell sem recipes obrigatórias e sem regressão dos
contratos úteis da ponte. Não exigir tools novas para espelhar todo Docker CLI.

### P5 — Conformance e cadeia real de imagens

- [x] Em fixture Notes F3, executar o harness real contra image ID exato, incluindo
  UID e stdio `initialize`/`tools/list`, e chamada MCP segura pelo gestor.
- [x] Executar harness Weather com stdio, HTTP, HTTP-loopback, UID, manifesto e
  metadata efetivamente embutidos, conforme os critérios atuais do projeto.
- [x] Provar cadeia base local → imagem consumidora com o builder selecionado;
  preservar distinção entre config digest, manifesto e referência consumível.
- [x] Vincular resultados à fonte/harness/imagem e manter scan/SBOM e gates que
  o projeto requer; saída direta não é autorização implícita de pin.
- [x] Qualificar antes do corte o executável host da candidata testada com
  recibos reais, distinguindo exclusão esperada de alteração/deleção real;
  repetir se o código ou os inputs relevantes da candidata final mudarem.
- [x] Após a troca do executor host, confirmar os mesmos casos no executável efetivamente instalado; revalidar em P7 se o backend mudar.

**Saída:** provas que faltavam às issues 0030/0034. Atualizar critérios obsoletos
de recipe obrigatória para evidência equivalente na arquitetura direta; manter
abertas as pendências sem resultado, sem encerrar issues por disponibilidade de CLI.

### P6 — Atualização autônoma com rollback

P6.0–P6.7 estão concluídos no escopo das provas registradas no
[plano P6](POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md#13-status-e-histórico).
As caixas abaixo registram as entregas e provas no escopo indicado em cada
item. O encerramento global de C11 e a identidade dos artefatos finais seguem
as ações de [§8.1 do plano P6](POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md#81-pendências-para-encerrar-p6).

- [x] Implementar/reusar a interface de atualização definida em P0, com alvo
  explícito, IDs duráveis, status, lock, drain e preservação de settings,
  no escopo do runtime e da configuração exercitados em fixture.
  - [x] Registrar pedidos, transições condicionais e histórico duráveis no
    ledger, com exclusão de pedidos concorrentes e consulta do pedido ativo.
  - [x] Implementar núcleo experimental de reconciliação com lock independente
    e contrato de driver; a integração subsequente está documentada no plano P6.
  - [x] Manter a exclusão de pedidos até confirmar a liberação da barreira,
    recuperando a finalização após falha ou reinício do controlador experimental.
  - [x] Implementar e testar primitivas isoladas de barreira durável e leases
    entre processos; a integração subsequente está documentada no plano P6.
- [x] Exercitar build canônico do core e atualização do componente host que ainda
  existir; verificar hashes/versões efetivamente em execução após reinício.
  O build limpo comprovado é anterior a P6.6–P6.7; a avaliação da identidade
  final permanece aberta em §8.1 do plano P6.
- [x] Provar em fixture sucesso, falha de preflight, sessão/job ativo, queda de
  conexão, candidato sem saúde e rollback concluído pelo controlador independente.
  - [x] Exercitar o núcleo isolado com arquivos temporários para sucesso,
    preflight recusado, drain ocupado, resposta perdida, candidata sem saúde,
    rollback e falha de restauração; não comprova sessão, job ou controlador host reais.
- [x] Provar pedido feito por sessão ativa: ID durável, liberação da solicitante,
  bloqueio de novas admissões, drain e consulta após reconexão. Testar pedidos
  concorrentes e falha em cada transição durável, sem duplicar efeitos ou perder
  trabalho já admitido.
- [x] Exercitar em fixture o retry e a reconciliação do pedido anterior e a
  coordenação das units enumeradas durante o corte. Documentar recuperação
  manual para falha do controlador, sem torná-la requisito de cada atualização
  normal. A configuração efetiva do deployment será verificada em P7.

**Saída:** agente consegue solicitar e acompanhar atualização sem copiar comandos
para Bill, mesmo sendo interrompido durante a troca. Sem simular systemd do host
por comandos Docker privilegiados.

### P7 — Corte local controlado e observação

- [x] Com execução operacional autorizada, obter baseline atual,
  backup privado e release/Compose/config anterior; confirmar que não havia
  trabalho ativo (nenhum drain era necessário).
- [x] Instalar o controller com configuração host-owned privada e lock `flock`
  próprio; confirmar início on-demand sem alterar política de boot.
- [x] Instalar candidata explícita pela operação OCI existente, preservando HOME,
  paths, projetos, Journal opt-in, MCPs, startup policy e credenciais por referência.
- [x] Coordenar a troca de dono, ativar caminho direto e reiniciar somente o
  necessário. Conservar executor VCS se houver consumidores; não desligar unit
  compartilhada apenas porque seu nome contém Docker/executor.
- [x] Confirmar versão, Engine, acesso do shell, saúde, todos os MCPs habilitados,
  TUI reaberta e ausência de recursos órfãos.
- [x] Revalidar os casos `dirty` de ponta a ponta no backend instalado.
- [x] Confirmado que não houve mudança de boot; se uma mudança futura exigir
  reboot real, combinar janela com Bill e registrar essa prova separadamente.
- [x] Sem falha pós-corte que exigisse rollback; release e backup anterior
  verificados e preservados para recuperação.

**Saída:** acesso Docker direto instalado e saúde do agente/MCP comprovada, sem
alteração de outros produtos ou perda de estado. O controller e seus bindings
host-owned estão instalados; a imagem exata qualificada está ativa. A atualização
autônoma por pedido durável continua distinta deste corte local.

### P8 — Consolidação e retirada do legado Docker

- [x] Atualizar ADRs, runtime/runbook, README do pacote, AGENTS, skill
  `mcp-docker-workflow` e instruções geradas pelas fontes autoritativas.
- [x] Atualizar descritores/fontes de capabilities e regenerar documentação; não
  editar documentos gerados diretamente. Atualizar SDK somente se API pública mudar.
- [x] Remover responsabilidades Docker sem consumidores e fallback operacional:
  `image_build`/`image_remove` não são registrados nos runners e o deployment
  usa acesso direto. A bridge permanece para VCS, policy, manutenção tipada e
  leitura/reconciliação de chamadas/recibos históricos; o suporte de rollback
  legado no código permanece compatível, sem ser selecionado pela configuração
  qualificada. Nenhum consumidor ativo depende da mediação Docker.
  preservar recibos e caminho VCS. Se houver delta de código após qualificação,
  repetir apenas os checks afetados e implantar artefato final correspondente.
- [x] Vincular C12 e o estado final à identidade exata do último artefato instalado;
  revalidar os critérios afetados e a compatibilidade do rollback após qualquer
  alteração posterior a P7, antes de declarar o corte concluído.
- [x] Conciliar issues 0030/0034 e referências F5/F6 com resultados e limites;
  não encerrar fases gerais ou reabrir issues resolvidas sem regressão concreta.
- [x] Completar matriz de aceite e registro de execução; commit/push quando
  solicitados, preservando hooks e sem force-push.

**Saída:** um caminho Docker geral, documentação coerente e estado final sem
dependência operacional involuntária do executor Docker antigo.

## 6. Mapa inicial de arquivos e contratos

| Área | Alvos a confirmar em P0 | Check proporcional |
| --- | --- | --- |
| Distribuição OCI | `positronic/Dockerfile`, `positronic/build/`, `positronic/scripts/positronic-docker-build.py` | Build record, ferramentas/plugins, bibliotecas e scan do delta |
| Deployment | `positronic/compose/`, scripts reais de operação e units identificadas em P0 | Compose renderizado, mounts/GID, startup/stop e rollback |
| Lifecycle | `packages/positronic-mcp-docker/src/{execution,managed,bridge,executor}.ts` | Testes de ownership e integração Engine real |
| Jobs e descoberta | `maintenance.ts`, `runtime-client.ts`, schemas e registros de tools/Context Sources consumidores | Compatibilidade de recibos, diagnóstico, legado/V2 e capacidade direta |
| VCS/policy | `vcs*.ts`, `runtime-policy*.ts`, consumidores host | Sem regressão de grants, secrets, status e publicação |
| Harnesses | Notes/Weather e build canônico core, nos roots registrados | Candidatas/fixtures exatas e evidências recuperáveis |
| Documentação | ADRs, F5/F6, issues, runtime, README, AGENTS, templates/geradores | Links, geração e instruções correspondentes ao implantado |

Usar `positronic/scripts/positronic-fork.py` para patches auditados. Mudanças em
fontes incorporadas exigem catálogo regenerado, ADR da família e verificações
de fronteira; preservar uma identidade Effect e lock domain. Executar testes e
`bun typecheck` dos pacotes afetados a partir dos respectivos diretórios. Mudança
de Protocol/HttpApi exige `bun run generate` em `packages/client`; nunca editar
`src/generated` ou `src/generated-effect` diretamente.

## 7. Matriz de aceite

| ID | Critério | Evidência necessária |
| --- | --- | --- |
| C1 | Ferramentas fixadas funcionam no runtime não-root | Build record e versões de CLI/Buildx/Compose na candidata |
| C2 | Agente e gestor usam Engine/builder previstos | IDs/config efetiva, API e store observados; conflito diagnosticado |
| C3 | Socket funciona sem privilégios adicionais amplos | Deployment renderizado, UID/GID/grupos e casos ausente/negado/recriado |
| C4 | Arquivos/temporários são coerentes entre namespaces | Harness com bind mount, escrita e cleanup verificados no host/Engine |
| C5 | Rede e recursos de containers irmãos são explícitos | Fixture HTTP/stdio e inspeção dos limites dos workloads |
| C6 | Operação Docker geral independe de recipe | Shell real executa build/run/inspect/logs/exec/Compose e remoção própria |
| C7 | Ownership e locks compartilhados são recuperáveis entre namespaces | Testes de escritores concorrentes, crash, registros legados, PID/namespace e drift |
| C8 | MCP e outros produtos são preservados | Baseline/pós-corte, handshake + tool segura, CIDs alheios preservados |
| C9 | Conformance Notes/Weather é comprovada | Harness versionado + image ID + exit code + saída segura + MCP real |
| C10 | Contratos remanescentes e VCS continuam válidos; tools obsoletas retiradas | Recibos antigos legíveis, jobs reconciliados, substitutos qualificados e regressões VCS |
| C11 | Atualização sobrevive à parada do agente | Sessão solicitante liberada, admissão/drain, pedido/status durável, concorrência, versão ativa e rollback independente |
| C12 | Deployment real usa o artefato final qualificado | Identidade final instalada, checks afetados, saúde, TUI nova, restart/recreate e rollback/backup conferidos |
| C13 | Documentação e legado convergem | Fontes/geração atualizadas; nenhum consumidor Docker preso à ponte antiga |

Cada linha exige resultado e referência na §9. Checks históricos são reutilizáveis
somente para artefatos/ambientes equivalentes; novo cliente/backend/namespace
invalida as provas pertinentes. Não repetir auditorias globais para aceite.

### Registro final P8 — consolidação, 2026-11-11

A imagem operacional permanece exatamente a qualificada em P7: image ID
`sha256:ebc4a863949c494b20550f631311c23248215ce125a1c681edd7499d2fbbd066`,
versão `0.1.0-dev.b2654909819f.dirty.069cfd2d951b`. O config efetivo ativo é
identificado por SHA-256
`72b59fa7400972ea8476f0cb5b30d2749c0953d8eb18b6f880dff95118f63aac`; release
atual `sha256:00e6ebb5365167ff1c358514c73ad0d8d170a82aa90fb270ef7459706601d393`.
Snapshot/backup e as imagens anterior/intermediária estão preservados conforme
o registro P7. Nenhum código de runtime, configuração do deployment ou artefato
OCI mudou nesta etapa; portanto a evidência C12 de P7 continua aplicável.

ADR 0055, runtime, README raiz e do pacote, AGENTS e skill agora descrevem o
socket direto como caminho operacional, a ausência do socket nos MCPs e os
limites restantes F5.0/F6.0. A fonte do descritor foi atualizada e
`bun scripts/generate-capabilities-docs.ts` regenerou a documentação. Issues
0030/0034 e ADRs históricas são conciliadas por adendo abaixo: mantêm evidências
originais, mas não afirmam que o executor Docker antigo ainda seja requisito.
O corte local está concluído; atualização geral instalável, App Store e evolução
do mecanismo autônomo seguem fora deste plano.

Verificação desta consolidação: gerador de capabilities executado e seu modo
`--check` passou; `git diff --check` passou. Não houve teste, build, scan ou
mutação operacional, pois só documentação/fontes geradas de documentação
mudaram. Nenhum commit/push foi solicitado nesta instrução.

## 8. Rollback e condições de interrupção

Antes do corte, preservar imagem por identidade, build record, Compose efetivo,
settings, units e backup privado do estado relevante. Guardar inventário de
execuções e uma forma de restaurar owner/backend anterior sem dupla autoridade.

Se saúde, identidade, MCP ou recovery falhar: impedir novas admissões pelo
mecanismo existente; parar a candidata/reconciliador de forma coordenada; observar
e limpar somente execuções comprovadamente próprias; restaurar release/config
anterior e backend correspondente; iniciar autoridade anterior; conferir saúde,
MCPs e estado. Restaurar snapshot de estado apenas quando necessário e compatível,
sem sobrescrever trabalho admitido depois do backup. Uma alteração de schema deve
ter leitura reversa ou export/migração de retorno ensaiada antes de P7.

Engine indisponível, dono ambíguo, divergência de HOME/Engine, sessão/job ativo sem
drain ou backup inutilizável impedem o corte. Manter o estado recuperável e
informar a ação exata quando houver intervenção manual indispensável. Não fazer
cleanup global para "destravar". Preservar release anterior até provar o corte
final e seu rollback; desativar ponte não apaga dados/recibos/credenciais.

## 9. Registro de execução

### P7 — corte local controlado e observação, 2026-11-11

Bill autorizou executar P7. O baseline foi capturado antes da troca: serviço
Compose e executor ativos, Engine `29.9.2`, seis MCPs habilitados e prontos,
sessões ativas/busy zero, nenhuma entrada V2 pendente e nenhum job
ativo/incerto. O executor compartilhado atendia VCS/policy/manutenção e foi
mantido ativo. A release anterior, Compose, deployment/configuração, executor,
units e drop-ins foram copiados para o backup privado
`backups/p7-precut-20261111` (14 arquivos); o manifesto `SHA256SUMS` foi
verificado após o corte, sem copiar valores de secrets.

A candidata limpa foi construída com Bun 1.3.14 pinado. Imagem OCI:
`sha256:f5206091fa2c6cf5f42fb74e5969af3b0098bb62e168fe411375a7e43f5b3415`,
versão `0.1.0-dev.a3f7c1e99ea9`; build record SHA-256
`455f9ca3758cde6a328e5f0681ff5f4115fd48b15e9b8e2023956f73e50a3d02`.
O smoke da imagem, a fixture contra o digest exato e a suíte de instalação do
controller passaram. A configuração Compose validada usa backend direto por
socket Unix somente no agente; reconciler não recebe socket nem backend
Docker. HOME, projetos, Journal opt-in, referências a credenciais, restart
policy e serviços foram preservados. O scan Trivy 0.76.1/DB de 2026-11-11
retornou 119 HIGH e zero CRITICAL; os dois findings Buildx
`CVE-2026-41567`/`CVE-2026-42306` aceitos por Bill continuam idênticos aos
binários corrigidos já avaliados. Os outros três CVEs alvo estão ausentes. O
scan antigo comparável tinha 121 HIGH; detalhes e hashes estão no diretório
privado `evidence/` do deployment, não em um relatório paralelo.

O Compose efetivo foi substituído atomicamente e validado; somente
`positronic-docker.service` foi reiniciado. O agente está saudável na imagem
exata, executa como UID/GID `1000:1000` com grupo Docker `966`, alcança o
Engine `29.9.2`, Buildx `v0.39.0` e Compose `v5.7.1`. O bootcheck listou os
seis MCPs prontos; sessão/status respondeu HTTP 200 com zero sessões ativas ou
ocupadas, entrada V2 pendente zero e recibos sem mudança. A TUI foi aberta pelo
launcher usual e mostrou a versão nova e seis MCPs; o container temporário da
verificação foi removido. A unit do executor continuou ativa sem restart e o
processo executor em uso corresponde ao executável instalado; os caminhos VCS,
policy e manutenção foram preservados. Não houve mudança de boot nem reboot.
Rollback não foi necessário.

**Limites ainda abertos:** o instalador P6 exige config host-owned completa,
ledger, chave pública e inventário restaurável; nenhum desses artefatos estava
configurado no deployment ativo. Por isso a unit
`positronic-update-controller.service` não foi instalada nem ativada, e não se
declara atualização autônoma operacional. A revalidação de ponta a ponta dos
casos `dirty` sobre o backend recém-instalado também permanece pendente; a
fixture Docker e as provas anteriores do executor não substituem essa prova.
O corte de acesso Docker está aplicado e saudável, mas P7 só será encerrada
após essas duas qualificações. Nenhum outro produto foi alterado.

### P6/C11 — consolidação das evidências, 2026-11-11

As fixtures integradas e a matriz de failpoints registradas em
[POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md §13](./POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md#13-status-e-histórico)
foram consolidadas contra C11.1–C11.7 e I1–I11. A matriz percorreu 21
fronteiras em duas passagens; a fixture V2 manteve entrada pendente durante o
mesmo ciclo, e a recuperação manual restaurou e reconciliou a release anterior.
Os testes integrados finais afetados passaram: controller/ledger/barreira,
instalador e fixture de sessão com rollback (40 asserções), além dos testes
focados do ledger/barreira (29 testes, 230 asserções). C11 fica concluída no
escopo das integrações e superfícies enumeradas, sem alegar execução autônoma
em produção. P6 não instala a unit; P7 deve instalá-la e ligar o disparo depois
que existir configuração host-owned completa e validada.

O build limpo e a revisão de artefatos finais necessários a P6.1 foram feitos
na preparação P7 abaixo; os limites da configuração operacional permanecem
explícitos nesta seção.

### P7 — avaliação técnica dos findings de cliente, 2026-11-11

Bill pediu a avaliação técnica para decidir quais findings corrigir ou aceitar.
O artefato avaliado é exclusivamente a candidata
`sha256:3529ff90c62b3c5e071204e62ad24be29d3774622fec9bba628a417fc44c888a`, com
scan Trivy 0.76.1/DB de 2026-11-11 registrado abaixo. O scan aponta 124
ocorrências HIGH/zero CRITICAL, com repetição por pacote; são cinco CVEs únicos
em quatro componentes encontrados nos plugins incluídos.

| CVE / componente no binário | Impacto e condição descritos pela fonte | Reachability nesta imagem | Sugestão e esforço |
| --- | --- | --- |
| CVE-2026-41567 — Buildx inclui `github.com/docker/docker v28.5.2+incompatible` | Código arbitrário com privilégios do daemon ao enviar archive gzip/xz a container cuja imagem contém binário de descompressão malicioso. Requer imagem não confiável e upload comprimido. | Advisory e Go vuln DB localizam o código vulnerável em `Daemon.containerExtractToDir`, código interno de daemon. A ocorrência no Buildx pode ser dependência/metadata sem o símbolo de daemon linkado ou chamado. Não há prova de reachability do cliente neste registro; também não há VEX provando `not_affected`. Engine host observado é 29.9.2, acima da fix 29.5.1, o que mitiga o daemon instalado, mas não resolve a identidade do pacote no Buildx. [GHSA-x86f-5xw2-fm2r](https://github.com/advisories/GHSA-x86f-5xw2-fm2r), [GO-2026-5746](https://pkg.go.dev/vuln/GO-2026-5746) | Primeiro executar análise de símbolos e call graph e produzir VEX `not_affected` se os símbolos daemon não estiverem no binário. Se houver código aplicável, usar Buildx cuja dependência migre para a linha Moby corrigida; atualização ou patch local exigem validar compatibility e provenance. **Médio** para a análise/VEX; **alto** para corrigir código/dependência sem release upstream aplicável. |
| CVE-2026-42306 — Buildx inclui `github.com/docker/docker v28.5.2+incompatible` | Corrida em `docker cp` permite a container malicioso redirecionar bind mount e sobrescrever arquivo do host ou causar DoS; Engine corrigido desde 29.5.1. | Advisory cobre Engine e o pacote `github.com/docker/docker/daemon`; scan só identificou o módulo no executável Buildx. Sem análise de símbolos/call graph do Buildx, reachability não demonstrada. Engine 29.9.2 mitiga o serviço efetivo do daemon, não fecha automaticamente o finding do plugin. [GHSA-rg2x-37c3-w2rh](https://github.com/moby/moby/security/advisories/GHSA-rg2x-37c3-w2rh) | Seguir a mesma verificação de símbolos/VEX de CVE-2026-41567. Se o daemon code estiver ausente do Buildx, registrar justificativa e vínculo com o Engine corrigido; se presente, atualizar/migrar o módulo e retestar Buildx. **Médio** para análise/VEX; **alto** para mudança de dependência/código não fornecida pelo upstream atual. |
| CVE-2026-17106 — Buildx inclui `github.com/moby/go-archive v0.2.0` | Extração de tar com links pode escapar do diretório de destino e sobrescrever arquivos acessíveis ao extrator. Advisory afeta `Unpack`, `Untar` e `ApplyLayer`; fix listada 0.3.0. | As rotinas são de uma biblioteca usada por tooling de imagem, então há plausibilidade maior de reachability que nos findings daemon. Falta provar quais símbolos estão no Buildx e se algum fluxo alcançável processa archive não confiável. Scanner não fornece call graph nem prova de exploit. [GHSA-hfg8-hc9c-6c3h](https://github.com/moby/go-archive/security/advisories/GHSA-hfg8-hc9c-6c3h) | Atualizar/reconstruir Buildx com `moby/go-archive >=0.3.0`; validar se release oficial já contém a versão, senão aplicar bump controlado no source/dependency graph do Buildx e testar operações archive/build. **Médio** se houver release compatível; **alto** se exigir patch/fork e manutenção própria. |
| CVE-2026-78661 — Buildx `x/net v0.59.0` e Compose `x/net v0.60.0` | DoS de CPU/memória por parsing HTML com muitos segmentos de texto curtos; corrigido em `x/net v0.62.0`. | Go vuln DB lista símbolos concretos `html.Parse`, `ParseFragment` e variantes antes de 0.62.0. Se chamados por fluxo que aceita HTML, conteúdo remoto ou metadados controlados, entrada pode disparar custo quadrático. Falta call graph e análise das entradas usadas por Buildx/Compose; impacto descrito é indisponibilidade do cliente, não execução no host. [GO-2026-6860](https://pkg.go.dev/vuln/GO-2026-6860) | Atualizar ambos os plugins para versões que contenham `x/net >=0.62.0` e verificar checksum, conformance de Compose/Buildx e scan da nova imagem. **Médio**: bump/release pinada, rebuild e qualificação dos fluxos Docker. |
| CVE-2026-78669 — Buildx `x/net v0.59.0` | DoS de CPU no cliente/servidor HTTP/2 por peer malicioso abrindo streams e enviando frames SETTINGS pequenos; fix Go listada `x/net v0.60.0`. | Go vuln DB lista APIs `net/http` afetadas. Buildx fala com registries/BuildKit; se conexão afetada negociar HTTP/2 com endpoint controlável/comprometido, o cenário cliente é plausível. O scan não revela negociação, caminho invocado nem entrada de rede alcançável. Compose em `x/net v0.60.0` não aparece afetado por este CVE, consistente com a versão corrigida indicada. [GO-2026-6611](https://pkg.go.dev/vuln/GO-2026-6611) | Atualizar Buildx para incluir ao menos `x/net v0.60.0`; preferir `>=0.62.0` junto com CVE-2026-78661, depois testar registry/BuildKit, HTTP/2 e fazer novo scan. **Médio**: atualizar e qualificar o plugin. |

**Parecer técnico:** `41567` e `42306` são fortes candidatos a fingerprint de
dependência de daemon no executável cliente; para marcá-los como não alcançáveis
é necessária prova de ausência de símbolos/caminhos relevantes no Buildx ou VEX
fundamentado. `17106` deve ser tratado como risco de escrita arbitrária se o
Buildx extrair archive controlável, até análise de call graph e inputs. `78661`
e `78669` são DoS condicionados a parsing HTML ou HTTP/2 em fluxos alcançáveis;
atualizar ambos os plugins para `x/net >=0.62.0` é a resolução direta para os
dois findings. A estabilidade, checksum e conformance das releases candidatas
precisam ser verificados antes de trocar os pins.

**Decisão de Bill, registrada em 2026-11-11:** corrigir CVE-2026-17106 usando
`moby/go-archive >=0.3.0` e CVE-2026-78661/CVE-2026-78669 atualizando Buildx e
Compose para builds com `golang.org/x/net >=0.62.0`; os três permanecem gates de
P7 até a mudança ser implementada, testada, reconstruída e reescaneada. Aceitar
como risco residual CVE-2026-41567 e CVE-2026-42306 no plugin Buildx enquanto
não existir release upstream aplicável que corrija ou remova o código do módulo
`github.com/docker/docker` identificado pelo scanner. A busca consultada mostra
Buildx v0.37.2 como release estável e v0.39.0-rc1 como prerelease; as versões
estáveis consultadas não demonstram correção dessas dependências. O advisory
indica que o daemon é corrigido a partir de 29.5.1; o Engine local 29.9.2 atende
essa versão, mas isso não elimina os findings no binário cliente. Manter a
aceitação limitada a esses dois findings/esse artefato; rever quando upstream
publicar release aplicável, se o binário ou Engine mudar, ou surgir prova de
reachability do código vulnerável. Fontes da decisão: [GHSA-41567](https://github.com/advisories/GHSA-x86f-5xw2-fm2r),
[GHSA-42306](https://github.com/moby/moby/security/advisories/GHSA-rg2x-37c3-w2rh),
[releases do Buildx](https://github.com/docker/buildx/releases).

Após solicitação de concluir P7, foi tentada a matriz integrada de failpoints
de C11 com `positronic/scripts/positronic-p6-failpoint-matrix.sh`. A primeira
tentativa dentro do sandbox foi interrompida após a fixture falhar ao remover
drop-ins temporários em `/run/user/1000` (`EROFS`). Fora do sandbox, com a
execução autorizada para usar Docker e systemd do usuário, `before-preflight`
passou (46 asserções). A matriz completa foi interrompida durante a segunda
fronteira, `after-preflight`, antes de produzir resultado; portanto ela não
fecha C11. Uma unit temporária `positronic-p6-host-executor-*` que sobreviveu à
interrupção foi identificada pelo caminho em `/run/user/1000`, parada e seus
arquivos exatos removidos. A consulta final não encontrou units ou containers
`positronic-p6-*`; as units de produção Docker e executor permaneceram ativas.

Revisão dos cinco findings apenas dos plugins Docker na candidata: Buildx
inclui `github.com/docker/docker v28.5.2`, `moby/go-archive v0.2.0` e
`golang.org/x/net v0.59.0`; Compose inclui `golang.org/x/net v0.60.0`. A base
atualizada associa a eles CVE-2026-41567, CVE-2026-42306, CVE-2026-17106,
CVE-2026-78661 e CVE-2026-78669. O advisory primário de CVE-2026-41567 descreve
execução de código no host ao enviar archive comprimido para container de imagem
maliciosa; a imagem deve ser não confiável e o archive deve ser comprimido. Isso
é relevante ao agente com autoridade sobre o Engine e não pode ser descartado
como não alcançável. A advisory lista `github.com/docker/docker` até 28.5.2
afetado sem versão corrigida; `go-archive` requer 0.3.0 e `x/net` requer 0.62.0
ou 0.60.0 conforme finding. Buildx 0.39.0 consultado estava em RC; Compose 5.7.0
era a release estável consultada, e o scan nela ainda registra `x/net v0.60.0`.
Fontes: [GHSA-x86f-5xw2-fm2r](https://github.com/advisories/GHSA-x86f-5xw2-fm2r),
[releases do Buildx](https://github.com/docker/buildx/releases) e
[releases do Compose](https://github.com/docker/compose/releases). Os findings
dos dois primeiros CVEs permanecem no módulo cliente; o aceite de risco residual
de Bill está registrado acima e limitado a eles. A advisory de Engine não prova
alcançabilidade pelo binário cliente, nem remove os findings do scanner.

### P7 — correções dos plugins Docker e revalidação inicial, 2026-11-11

Bill autorizou corrigir CVE-2026-17106, CVE-2026-78661 e CVE-2026-78669,
mantendo o aceite residual já registrado para CVE-2026-41567 e CVE-2026-42306
enquanto não houver release upstream aplicável. A checagem das releases
primárias encontrou Buildx 0.39.0 e Compose 5.7.1: Buildx já inclui
`golang.org/x/net v0.62.0`, mas ainda fixa `moby/go-archive v0.2.0`; Compose
5.7.1 já fixa `moby/go-archive v0.3.3`, mas usa `x/net v0.60.0`. Foram
compilados os fontes oficiais dessas releases, aplicando somente os bumps
necessários no grafo Go: Buildx 0.39.0 para `go-archive v0.3.3` e `x/net
v0.62.0`; Compose 5.7.1 para `x/net v0.62.0`. Os commits verificados no build
foram Buildx `360040a78d6113dc84e5d4dcdf0f438e1be7a41f` e Compose
`fb1fd129f86828359335477f82821525201d4a8c`. Toolchain: imagem oficial
`golang:1.27.4-bookworm`, linux/amd64,
`sha256:fb7cceb528b47141eccd9b60bf3cbd27d5ef5f8cf5b7d338bec866da495b50dc`.
O Buildx resultante mantém `github.com/docker/docker v28.5.2+incompatible`; os
dois CVEs aceitos não foram apresentados como corrigidos.

Candidata de trabalho gerada pelo build canônico com `--allow-dirty` a partir
do commit `ffc647471a58c448d67df0e7294b79bb29849772`, tag
`positronic:dev-ffc647471a58-dirty-a9589cd5cd58`, image ID
`sha256:4258c26975a12245dacab72224c9ebdd9dc1b74ef8798d11ba4301374ecc1c71`.
O registro, logs, inspeção e patch estão em
`/tmp/positronic-cve-fixes-20261111-r2/`. `docker buildx version` confirmou
0.39.0 e a revisão exata; `docker compose version` confirmou 5.7.1. Trivy
0.76.1 com DB `UpdatedAt=2026-11-11T19:04:54Z` detectou 119 ocorrências HIGH,
zero CRITICAL e 36 CVEs únicos. No artefato, o scan não lista
CVE-2026-17106/CVE-2026-78661/CVE-2026-78669; lista apenas
CVE-2026-41567/CVE-2026-42306 dentre estes cinco, em `github.com/docker/docker
v28.5.2+incompatible`. SBOM CycloneDX registra Buildx e Compose em
`golang.org/x/net v0.62.0` e `github.com/moby/go-archive v0.3.3`.
`positronic/tests/docker-smoke.py` passou 20/20 checks; nenhum check falhou.

Essa candidata é de trabalho porque as fontes e este plano ainda estão
modificados no checkout. Ela comprova compilação, identificação e scan das
alterações, mas não substitui o build limpo final nem a qualificação integrada
de C11/P7. Não houve instalação, promoção, restart, backup, lock de ownership,
alteração de HOME/Compose/grants ou corte. C11 continua aberta: matriz completa
e prova V2 no mesmo ciclo ainda pendentes, assim como a qualificação final dos
artefatos host. A imagem canônica final deve repetir scan com DB vigente e
confirmar a mesma disposição dos cinco CVEs antes do baseline/corte.

**P7 não concluída.** C11 segue aberta: matriz interrompida e prova de entrada
V2 pendente no mesmo ciclo de corte ainda sem evidência integrada, além da
qualificação dos artefatos host finais. Os findings dos plugins têm agora
correções compiladas e verificadas nesta candidata de trabalho e aceite explícito
para os dois findings restantes, mas precisam ser reconfirmados no build limpo
final. Assim não foram obtidos backup, lock de ownership, baseline completa de
sessões/jobs, nem iniciada a troca. O deployment de produção, HOME, Compose e
grants não foram alterados.

### P7 — preparação e gates pré-corte, 2026-11-11

Bill solicitou executar P7. O Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`
respondeu na versão 29.9.2; as units `positronic-docker.service` e
`positronic-docker-executor.service` estavam ativas, o servidor da imagem
`sha256:12eb906d8bf68bcf6802354190d60af668db4c5e73217fdd53d32c18105b3bf2`
estava healthy e os seis containers MCP Positronic estavam em execução. Esta
leitura parcial não prova handshake, ausência de sessões/jobs ativos ou drain.

A build canônica limpa do commit `ffc647471a58c448d67df0e7294b79bb29849772`
produziu `positronic:dev-ffc647471a58`, versão `0.1.0-dev.ffc647471a58`, image ID
`sha256:3529ff90c62b3c5e071204e62ad24be29d3774622fec9bba628a417fc44c888a`
e build record SHA-256 `09278f7b3835ae100374bd0be87ee58c8d4ce2d5690cedc74c429766c9030610`.
`python3 positronic/tests/docker-smoke.py` passou na imagem exata; resultados em
`/tmp/positronic-p7-smoke-ffc647471a`. O build record, log, manifesto, scan e
SBOM estão em `/tmp/positronic-p7-ffc647471a-20261111`; são evidências
temporárias, não backup nem release instalada. O manifesto não vincula um
executável host candidato. O smoke não comprova atualização ou rollback P6.

Trivy 0.76.1, DB atualizado em 2026-11-11 19:04 UTC, comparou as imagens por
ID, sem supressões: candidata 124 ocorrências HIGH, zero CRITICAL, 39 CVEs
distintos; instalada 121 HIGH, zero CRITICAL, 37 CVEs distintos. Comparando
pacote/versão/CVE, há seis combinações somente na candidata, nos plugins Docker:
duas em `github.com/docker/docker`, uma em `moby/go-archive` e três em
`golang.org/x/net`; há quatro combinações somente na instalada. A contagem não
demonstra explorabilidade. Scan candidato SHA-256
`73dda5a66f2075ff07d11eae1b528fd44b0f80f43fc51412744e6df79b05e77f`;
scan instalado em `/tmp/positronic-p7-installed-scan.json`, SHA-256
`96d8f7560bd22f8e13c5da0c6579f47d603369add6248404331b27cc070b7dba`;
SBOM SHA-256 `ca7b9fc77c86ba418e8ca2e217c658a8a9eec9e5f75775f56be9346bc34367dc`.
Falta disposição técnica dos achados e do risco residual para esta imagem.

**Sem corte:** C11/P6 ainda requer a consolidação e qualificação descritas em
§8.1 do plano P6, inclusive artefatos finais do controller/executor; a build
nova e o smoke não substituem essas provas. Falta também baseline completa e
imediata, backup e lock de ownership. Nenhuma unit foi parada ou reiniciada,
nenhum deployment, HOME ou configuração foi alterado e nenhuma verificação
pós-corte foi alegada. As duas units continuaram ativas após as verificações.

**Consolidação P6, 2026-11-11:** os incrementos P6.0–P6.7 têm provas no
escopo das fixtures, inclusive matriz em duas passagens e recuperação manual.
C11/P6 permanecem abertos até mapear as evidências aos critérios, avaliar o
impacto das alterações posteriores ao build limpo e registrar os artefatos e
checks ainda necessários. O [plano P6, §8.1](POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md#81-pendências-para-encerrar-p6)
contém as ações; P7 mantém a instalação e o corte real.

**P6.7, 2026-11-11:** recuperação manual e reconciliação explícitas foram
implementadas e ensaiadas em fixture, incluindo saída de `needs-manual-recovery`
e liberação da barreira; o [runbook P6](../../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md)
descreve as restrições e o [plano P6](POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md#13-status-e-histórico)
registra as evidências. P6.7/C11.6 estão concluídos no escopo ensaiado; o
aceite global C11 permanece em avaliação. Nenhuma instalação ou alteração no
deployment em operação foi realizada.

### P7 — diagnóstico dos gates restantes, 2026-11-11

**Diagnóstico anterior, supersedido pelo registro de conclusão abaixo.**

Bill solicitou revalidar `dirty` no backend instalado e preparar a configuração
host-owned para ativar o controller. A imagem efetiva é
`sha256:f5206091fa2c6cf5f42fb74e5969af3b0098bb62e168fe411375a7e43f5b3415`
(`0.1.0-dev.a3f7c1e99ea9`); o executor host continua ativo com o executável
qualificado em P5 (`34e5d41ddc0b947edb1e3378e6e32d8bb8ef350edf8e0b7eb5aa33fc9e5d7b84`).
A unit `positronic-update-controller.service` não existe.

A configuração Compose instalada lista `agent-server` e `mcp-reconciler`, mas
nenhum deles declara `POSITRONIC_UPDATE_BARRIER_DIR` ou monta um diretório de
barreira comum. A unit do executor tampouco declara
`POSITRONIC_DEPLOYMENT_LEDGER_DIR`, `POSITRONIC_DEPLOYMENT_PUBLIC_KEY_FILE` ou
`POSITRONIC_DEPLOYMENT_CONTROLLER_UNIT`. O `ENTRYPOINT` da imagem é
`/opt/positronic/bin/positronic`; `positronic/runtime/entrypoint.ts` transfere
execução diretamente ao OpenCode e não invoca
`positronic-deployment-authority-launch.py`. Logo, além do config schema v2,
faltam os bindings operacionais da barreira, do transporte do executor e da
autoridade Ed25519 do processo de sessão. Instalar/ativar apenas a unit do
controller deixaria a proteção de admissão e a autorização indisponíveis.

Foi tentada uma fixture descartável em `/tmp` com a imagem instalada e o
executável instalado, mantendo o serviço real intocado. A CLI da imagem encerrou
no preflight com `cannot access a required path or secret`, antes de submeter o
primeiro job; nenhum recibo `dirty` foi produzido e nenhum build de teste pode
ser alegado. A fixture não usou os projetos de trabalho nem alterou as units,
Compose, policies ou HOME de produção. A pasta de origem temporária foi
restaurada/removida. O fluxo `dirty` pós-corte continua aberto.

**Pendências identificadas naquela observação e resolvidas no registro abaixo:** fechar o
preflight isolado com o seed/config mínimo aceito pela CLI instalada; rodar os
três jobs em Engine real isolado e remover apenas as imagens identificadas nos
recibos; acrescentar bindings de barreira a todos os serviços Compose e
bindings ledger/chave/unit ao executor; prover a autoridade Ed25519 ao processo
do agente por FD; então capturar/inventariar a configuração efetiva, gerar e
validar o config v2, instalar a unit e ligar o wake. A implementação da
autoridade no processo OCI exige um novo artefato de imagem, que deverá ser
construído e qualificado antes de qualquer restart operacional. Até esses
passos, não há instalação, ativação ou declaração de conclusão da P7.

### P7 — fixture, bindings e imagem qualificada, 2026-11-11 (conclusão)

Este registro supersede o diagnóstico provisório acima. O preflight da fixture
foi corrigido para usar o HOME/container layout, secrets e `TMPDIR` esperados
pela CLI instalada. Com Engine real isolado e o executor host instalado
(`sha256:118a8a94415471238deb7b5b07c41384b1614cb8ec3ffff76bf13d27c699c20d`),
os três casos terminaram com recibos: exclusão do `AGENTS.md` excluído pelo
`.dockerignore` (`dirty=false`), alteração do `Dockerfile` (`dirty=true`) e
exclusão de payload rastreado (`dirty=true`). Recursos da fixture e imagens
foram removidos pelos IDs registrados; o resumo sanitizado permanece em `/tmp`.

O launcher C entrega a chave por descritor, valida arquivo privado regular e
preserva PID no `exec`; testes do launcher e do renderer passaram. O renderer
agora aceita mounts de socket/TMP já presentes quando source e target coincidem,
recusando duplicatas conflitantes. O validador Compose identificou uma
sobreposição quando a barreira ficava sob o bind amplo de `/home/bill`; ela foi
realocada para `/var/tmp/positronic-update-barrier` (0700, proprietária do
usuário). A chave Ed25519 host-owned fica em diretório privado 0700; a pública
vai ao controller e a privada é montada somente read-only no `agent-server`.
Os dois serviços compartilham a barreira. O executor tem drop-in separado com
ledger, chave pública e nome da unit; os drop-ins de VCS e policy foram
preservados.

Imagem final construída com `positronic/scripts/positronic-docker-build.py
--allow-dirty`, Bun 1.3.14: `sha256:ebc4a863949c494b20550f631311c23248215ce125a1c681edd7499d2fbbd066`,
tag `positronic:dev-b2654909819f-dirty-069cfd2d951b`, source tree
`069cfd2d951b20851f1c54f432eba2294e80ecb11293bcbf492aac75ec94a0c8`, build
record `sha256:592f4414aa7a50b916846b92be01adebb8a47ac2bace0aa1f687b9c5f3919aae`.
O smoke executou contra esse digest e passou, incluindo launcher/FD, health,
seed, configuração estrita, secrets e recriação do runtime. É uma imagem de
trabalho `dirty`, não release limpa. O primeiro candidato P7 (digest
`sha256:7115e1eac4fe4cede6b8a75fcbc22b6a170ad8103f70e3ff410c6ab6fc466d4b`)
foi substituído após o hook de push apontar uma guarda de tipo no entrypoint;
o typecheck passou após mover a guarda e o smoke foi repetido no digest final.

O config host v2 passou `--check-config`; o controller foi instalado pela
sequência dry-run/apply, com helper Bun 1.3.14 (`sha256:4619381411eaa2ce7db7269a4a9c5bb6eec5cb397022c10655c6556e79d51514`)
e unit `positronic-update-controller.service`. Snapshot da release anterior
capturado antes do corte: release hash
`sha256:1f31af5315f2c296b9ed18e02661caaff747d7480a92372796eb75e9db30fe51`,
config hash
`sha256:05a69c7d70a998d360c6cb065e20cf54028984daf866c36e62d5104118c6b5c9`.
Backup privado dos arquivos efetivos: `.../backups/p7-prebindings-20261111`.
O controller foi acordado por systemd sem pedido pendente e terminou com status
0; a unit permanece disponível para wake on-demand e não foi habilitada para
boot. O lock próprio é aplicado por `flock` na unit.

Após cada corte, o snapshot ativo do controller foi atualizado sem sobrescrever
os snapshots anteriores. A configuração atual aponta para
`.../update-controller/snapshots-final-20261111`. Identidade da release atual:
`sha256:00e6ebb5365167ff1c358514c73ad0d8d170a82aa90fb270ef7459706601d393`;
config hash
`sha256:72b59fa7400972ea8476f0cb5b30d2749c0953d8eb18b6f880dff95118f63aac`.
As tags `positronic-update-retained/p7:previous`,
`positronic-update-retained/p7:qualified-20261111` e
`positronic-update-retained/p7:final-20261111` preservam as imagens anterior,
intermediária e ativa.

Após confirmar zero sessões e nenhum estado de job pendente, o corte foi feito
com a nova imagem. A unit `positronic-docker.service` completou bootcheck e
listou prontos os seis MCPs habilitados: AgentMail, Calendar, Deep Research,
Notes, Weather e OSM. O agente ficou healthy em
`0.1.0-dev.b2654909819f.dirty.069cfd2d951b`; endpoint de sessões retornou HTTP
200 e zero entradas. O mount da chave foi observado como `RW=false`, o caminho
da chave foi removido do ambiente do container e o launcher self-test provou
descritor privado no mesmo PID. A imagem anterior e seus metadados continuam no
backup e a referência de retenção foi criada pelo snapshot.

Para testes manuais, o endpoint local do agente Docker é `http://localhost:4196`.
O comando host `positronic` continua apontando para a instalação nativa; este
corte não migrou o launcher nem o HOME do operador.

Verificações: `bun typecheck` em `packages/opencode`; teste C do launcher;
fixture do renderer; smoke Docker no digest final; três casos `dirty`; config do
controller; bootcheck operacional e `git diff --check`, todos aprovados. Nenhum
teste executado da raiz. A implementação/corte P7 está concluída; P8 e o fluxo
futuro de atualização autônoma por pedido durável permanecem fora deste registro.

### P6 — implementação inicial do ledger, 2026-11-10 (incompleta)

Foi iniciado `packages/positronic-mcp-docker/src/update-ledger.ts`: registro
host privado com alvo e hashes explícitos, lock `flock`, persistência atômica
com `fsync` de arquivo e diretório, ID estável, retry idêntico, conflito para
parâmetros divergentes ou outro pedido e falha fechada diante de ledger inválido.
`test/update-ledger.test.ts` verifica persistência, resposta perdida, disputa
entre processos e corrupção; os testes passaram 2/2. O único estado implementado
é `awaiting-barrier`: este componente ainda não está exposto na bridge nem
executa troca, drain, reconciliação, liberação ou rollback.

O estudo da admissão mostrou que `SessionV2.prompt` publica o evento durável
antes de chamar `SessionExecution.wake`; o coordenador é process-local e ainda
não oferece barreira de admissão persistente. Logo não é seguro acionar o
rollout apenas com um arquivo de lock ou com a lista momentânea de sessões:
prompts/cron poderiam disputar a troca e o turno solicitante poderia continuar
ativo. É necessário integrar serialização/barreira com todos os ingressos e
ownership real, depois a operação tipada, serviço host independente, verificação
de identidade/saúde e recuperação por intenção. Nenhum item P6 foi marcado como
concluído; testes com quedas por transição, drain/jobs, rollback e versão em
execução continuam necessários. Não houve implantação ou mutação operacional.

O catálogo foi regenerado para as fontes P5/P6 e o adendo da família MCP foi
atualizado; `check:arch`, testes do pacote (12/12), `bun typecheck` e
`git diff --check` passaram. O build canônico `--allow-dirty` gerou candidata
de trabalho `sha256:92e1280093e6b9ec3ef37dd62740717ab90cd7d9e49252a97103422feb88409f`,
versão `0.1.0-dev.a022f3223da1.dirty.ebfca93a8866`, com build record e log em
`/tmp/positronic-p6-final-work-20261110/`. A versão respondeu no container e
o executável host extraído da imagem tem SHA-256
`118a8a94415471238deb7b5b07c41384b1614cb8ec3ffff76bf13d27c699c20d`;
ele não integra o ledger ainda. A imagem não foi instalada, não é release
limpa e não prova troca nem identidade do executor em execução. Uma primeira
candidata foi invalidada por alterações de fonte durante o build. Revalidar
o artefato final após os deltas remanescentes.

### P5 — conformance e cadeia de imagens, 2026-11-10 (parcial)

As provas abaixo foram executadas no Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`,
builder `default` com driver `docker`, sem alterar pins, registry ou HOME real.
As evidências locais de harness estão em `/tmp/positronic-p5-x3qrfhge/`; esse
diretório temporário não é arquivo permanente de release. Os dois harnesses
stdio também passaram executados dentro da candidata P2/P3
`sha256:5872eb99f69b139de9100db3d6e90da541f284b931e67628f448567af8ccdb09`,
com socket Unix direto, UID não-root e grupo do socket. Esta é candidata de
trabalho anterior a P4, não o agente atualmente instalado.

- **Notes:** harness `b8e9f72831209e3da45b33b889889742dc462397c05b2e5aa0215fae68c355eb`
  da revisão `f26970d6738e84fdb3a6abeb90a22ebb86b5c5e5`, exit 0, UID 65532,
  `initialize`/`tools/list` com 12 tools contra a imagem
  `sha256:0c8fdf7500c2ec989adbfcf512cded3575032f6cd9540e62570e99b782e614d6`.
  O vault era vazio e descartável, não o vault real. O teste versionado
  `tests/integration/mcp-local-image-smoke/run-issue-0017.ts` (SHA-256
  `92bd8aa064d5b738f3928a2b55cbfa1a6569ca0d3de372550a3b3f9201b44dc0`)
  usou a mesma imagem e HOME isolado: gestor real, handshake e chamada segura
  `notes_get_status` passaram, com zero containers/executions da fixture ao final.
  O recibo anterior do job `9611052434b01420acf374086a571ffc056ef26ea7f5e9d7ce2bcdcaec366b99`
  registra scan/SBOM e gate sem findings para essa imagem; os hashes estão no
  [registro Notes](../../../../../percival-notes-mcp/docs/issues/2026-11-09-notes-nfb-remediation-image-cycle.md).
- **Weather:** imagem efetivamente testada
  `sha256:e1b73fa5bb9b124e420ad03c77ab8ff23b698e9b7e8ab8849e2bc386f369921f`,
  label de fonte `48a14467126eb54cd552e6ba40fe0920246f0402`; harness da revisão
  `9f7b2a6a57e445bf9c98102fc5dc67202f4327c2`, SHA-256
  `ac762ece55fb8035fa80bbfff7da356bc6312f8bd1abbe3b07cc52f019846622`,
  exit 0, UID 999 e nove tools. O smoke versionado SHA-256
  `7b31ba7983704a17c890d10e84839f727c46c1ec9533a11b58445ac6d1fa8661`
  foi copiado para fixture, adaptando apenas nomes exclusivos e porta dinâmica
  loopback; cópia SHA-256 `0f650b801769584a1ef11abda6360bda0ad02680e95586eebc54315847573e33`,
  exit 0 para stdio, HTTP/401, HTTP-loopback, manifesto e label com nove tools.
  O [registro de segurança Weather](../../../../../percival-weather-mcp/docs/security/README.md)
  vincula a essa imagem scan com zero findings e hashes do relatório/SBOM.
  A candidata antiga `sha256:40fa10ff…` da issue 0030 não está no Engine e foi
  substituída por inconsistência de licença; não se atribui a ela este resultado.
- **Cadeia:** `POSITRONIC_TEST_DOCKER=1 bun test test/image-reference.test.ts`
  passou 9/9, incluindo build real produtor → consumidor em snapshot novo,
  identidade verificada, manifesto distinto do config digest e referência local
  consumível. O teste usa scanner de fixture: comprova a cadeia e não substitui
  scan/SBOM/gates reais dos produtos. Sua fonte SHA-256 é
  `8e786d2e29f29ae78c2bba08cb12251deb6dcfcebe2d523f09988db21bfe3cfc`.
- **Dirty:** `bun test test/maintenance.test.ts` passou 10/10 no backend do
  checkout, com `AGENTS.md` rastreado mas excluído resultando `false`, alteração
  e exclusão de input rastreado resultando `true`. `bun typecheck` passou no
  pacote. O teste usa Docker/scanner de fixture: não comprova o binário host
  instalado. A diferença de hash registrada em P0 permanece; falta implantar o
  backend corrigido pelo fluxo P6/P7 e obter recibo real limpo e provas de
  alteração/deleção. Nenhuma atualização operacional foi autorizada por P5.

Saída direta e logs são evidência vinculada, não autorização de pin. Permanecem
abertas as issues 0030/0034, a prova do backend efetivamente atualizado e as
demais condições de P6–P8. Os critérios históricos que exigiam recipe de
verificação obrigatória cedem à ADR 0055: harness pelo shell, imagem exata,
exit/diagnóstico, vínculo recuperável de fonte e resultado, gates e promoção
explícita são a evidência equivalente; não se declara uma fase de executor
inexistente nem se encerra issue por presença de CLI.

### P2/P3 — conclusão em fixtures, 2026-11-10

Este registro descreve a situação ao término dessas provas; os registros P4–P7
posteriores atualizam o andamento e não alteram a identidade da candidata aqui.

Bill autorizou executar P3 e concluir P2. O escopo permanece em preparação e
fixtures; as units e o HOME operacionais não foram trocados. P2 integra a
configuração versionada de deployment/launcher e a ensaia em unit exclusiva;
a instalação dessa configuração no deployment real pertence à P7. A prova do
gestor no mesmo Engine pertence à P3 e foi concluída nesta rodada, sem criar
uma dependência circular para a infraestrutura de P2.

**Implementação.** `positronic-docker-access.py` gera Compose completo e unit
candidata e oferece `render`, `run`, `unit` e `attach`. A unit gerada usa esse
mesmo launcher em start/stop; emitir a unit não a instala ou habilita. Origem
real do socket, endpoint do cliente host e mount interno convergem; conflito
com contexto/endpoint falha explicitamente. Só o agente recebe socket e grupo;
o reconciliador permanece HTTP. O entrypoint conserva o TMPDIR explícito,
validado como path absoluto, em vez de sobrescrevê-lo pelo tmp privado.

O gestor seleciona `POSITRONIC_MCP_DOCKER_BACKEND=direct` com Unix DOCKER_HOST
único; a bridge permanece para VCS/policy/manutenção. Sem seleção explícita,
conserva o backend anterior. `registry.flock`, o lock do backend por HOME e o
lease de cada run usam flock no descritor do processo (Bun FFI/libc glibc), sem
processo auxiliar ou unlink para liberar exclusão. O schema v2 conserva
Engine, HOME/contexto/server, CID, namespace PID, boot/PID/start, nonce por
processo, instância OCI verificada no Engine e device/inode do lease. O lease
liberado pelo kernel prova o fim da posse entre namespaces; recovery não infere
morte por PID OCI. Saves sincronizam o arquivo e o diretório do registro.
V1 sem namespace, lock legado e identidade/lease/HOME/Engine ambíguos são
preservados; aquisição recusa ownership ambíguo. Create incerto conserva
recibo/tombstone e não é reenviado automaticamente. ADRs 0042/0046 e README do
pacote registram o contrato; os protocolos de serve.lock e VCS/policy permanecem.

**Candidata identificada.** Build canônico de trabalho, exit 0:
`python3 positronic/scripts/positronic-docker-build.py --allow-dirty --output
/tmp/positronic-p23-build-20261110`. Imagem
`sha256:5872eb99f69b139de9100db3d6e90da541f284b931e67628f448567af8ccdb09`,
tag `positronic:dev-799933260beb-dirty-1327043cca41`, Bun 1.3.14. Build record,
inputs/patch e log estão nesse diretório. É candidata dirty, não release de corte.
Os 5.125 inputs de runtime (`/src/` e `positronic/runtime/`) do build record
foram comparados ao checkout após os testes e permaneceram idênticos. Helpers,
testes e documentação evoluíram depois do snapshot; não atribuir à imagem o
estado final de todos esses arquivos. Segurança/release final continuam em P7;
os achados HIGH de P1 não foram aprovados ou encerrados por estes smokes.

**Provas executadas (exit 0):**

- `docker-access-fixture.py`: projeto exclusivo `positronic-p2-74d6136efb8f`,
  mesma imagem P1 e ferramentas já identificadas; build/base local/Buildx,
  Compose interno, run/inspect/logs/exec/stop/rm, HTTP/stdin, leitura/escrita em
  bind e volume, UID/GID, rootfs e recriação. Sibling com 128 MiB, 0,5 CPU e 64
  PIDs inspecionados; nenhum socket repassado. Ausência/tipo/negação/contexto e
  troca simulada de socket foram recusados. Cleanup dirigido e conferido.
- `docker-daemon-restart.py --output /tmp/positronic-p23-vm-final
  --kernel-release 7.2.11-arch1-1`: QEMU/TCG sem rede, sem daemon/container
  privilegiado no host. Rootfs de ferramentas local `docker:27.5.1-dind` foi
  usado somente como base da VM; daemon/containerd/runc foram substituídos pelos
  binários locais identificados em `inputs.json`, e a CLI veio da P1 por hash.
  O Engine real da VM foi iniciado, parado e reiniciado; seu ID
  `dd0add16-4e50-4952-8dd3-0bc52aaa0e5c` persistiu, o
  socket mudou de inode/GID 966→967, o grupo antigo perdeu acesso e um cliente
  não-root recriado com o novo grupo voltou ao mesmo Engine. `serial.log`
  contém `VM_RESTART_PASS` sem marcadores de falha. Rootfs/initramfs da VM
  foram removidos após registrar hashes, preservando inputs/log. Nenhum restart do Engine
  operacional foi feito. Esta prova usa live-restore desativado e store local;
  outras variantes exigem qualificação própria.
- Smoke MCP adversarial no host (Bun 1.4.4) e dentro da P1 (Bun 1.3.14, fonte
  montada read-only): handshake/tools/list/ping reais, EOF ignorado, erro de
  listagem, deadlines initialize/call, cancelamento antes de CID, SIGKILL da
  CLI e do owner, concorrência de runs, Engine errado/indisponível, recovery e
  cleanup. Fixture adaptada aos labels de auditoria atuais e tag exclusiva.
- `mcp-oci-fixture.py`: `positronic-p3-99caeb8c25db`, duas instâncias OCI com
  namespaces diferentes e PIDs coincidentes; dono ativo preservado, drift por
  rm direto observado, SIGKILL recuperado por outra instância, HOME/Engine
  estrangeiros e identidade incompleta preservados. Lock OCI bloqueou escritor
  host, manteve inode e foi liberado por SIGKILL. Create real teve somente a
  resposta da CLI atrasada até o deadline: registro cleanup-pending foi
  recuperado por labels/CID sem replay. Containers alheios mantiveram StartedAt.
- `docker-deployment-fixture.py --image <image ID acima> --mcp`: unit systemd
  exclusiva `positronic-p2-unit-41cd6d466da1`, credencial sintética e HOME/projeto
  exclusivos. Configuração pelo
  gestor/HTTP API, ativação Global, reconciliação pelo companion sem TUI,
  registro v2 com o mesmo Engine da CLI, transição Global→Local por preview/CAS
  e reconciliação do projeto. SIGKILL/restart do servidor e recriação graciosa
  renovaram ownership. TUI anexada em PTY abriu a tela MCP, mostrou a fixture e
  saiu com código 0; o comando atual é `/mcp-navigator`. `/mcp` é prefixo
  ambíguo que pode selecionar `/mcps`, não um alias exato; ajustar guias em P8.
  Unit e attach usam o mesmo renderer; TMPDIR efetivo do servidor foi conferido.
  Stop, ausência de registros/containers próprios e remoção da rede foram
  verificados no cleanup. Evidência ANSI privada em
  `/tmp/positronic-p2-unit-41cd6d466da1-mcp.ansi`. A conferência final no Engine
  não encontrou containers de fixture P2/P3 remanescentes.
- Suíte do pacote: 120 pass, 1 skip, 0 fail; cinco novas regressões de seleção
  de backend passaram depois, incluindo preservação da ponte VCS e recusa de
  conflitos. Subconjunto OCI no Bun pinado: 44 pass. Typecheck do pacote,
  catálogo/verify, check:arch e diff --check passaram. Checks históricos só
  foram reutilizados para inputs não afetados.

**Limites e continuidade.** P2 e P3 estão concluídas para o alvo rootful Linux
qualificado em fixtures/candidata. C2–C7 têm as provas acima; preservação de
outros deployments foi conferida, e C8 operacional será repetido no corte P7.
A unit real, imagem instalada, bridge host e seis MCPs operacionais continuam
anteriores. P4–P8, conformance real Notes/Weather, redução das tools/ponte,
atualização autônoma, release limpa, segurança final e corte permanecem abertos.
Rollback v1 exige drain de runs v2 e parada coordenada de todos os escritores;
não iniciar escritor legado ao lado do novo. Crash/restart do servidor manteve
CID; recriação ensaiada foi graciosa. Preservar o protocolo de serve.lock e
tratar uma autoridade serve legada/ambígua no cutover/controlador, sem apagá-la
por comparação de PID entre namespaces ou timeout.

O problema histórico de `install-local` (saída de versão em vez de instalação
JSON) reapareceu na preparação da fixture. A instalação foi exercitada pela
API administrativa existente, que é a superfície da TUI; não foi corrigido
esse comando nem alterado o contrato público para fechar esta etapa. Os
primeiros ensaios ajustaram a fixture (stderr da ajuda, bootstrap/leitura nova
do token e nome/case do comando de terminal). Não são evidência de falha
remanescente do lifecycle; os ensaios finais acima passaram.

### P4 — descoberta, ferramentas e redução da ponte, 2026-11-10

Registro do estado na conclusão de P4; P5 e P6 avançaram posteriormente, como
descrito nos respectivos registros desta seção.

**Contrato de descoberta.** `runtime_capabilities` e o Context Source dinâmico
compartilham a projeção `dockerDirect`: configuração `DOCKER_HOST` Unix,
presença do cliente `docker` no PATH e conflitos com `DOCKER_CONTEXT`, TLS ou
endpoint não-Unix. A projeção não expõe valores de ambiente, não abre conexão e
marca Engine, Buildx e Compose como `not-probed`; uma tarefa que precise de
estado atual deve pedir ao shell uma observação apropriada. Contexto/grants de
recipes continuam delimitando operações gerenciadas, mas sua ausência não é
interpretada como ausência do Docker direto. Uma operação shell não gera recibo
nem passa scan/SBOM ou autorização.

**Redução de tools.** `image_build` e `image_remove` foram removidas do registro
legado (`ToolRegistry`) e do registro V2. `image_scan`, `image_job` e
`image_authorize` permanecem registradas onde já eram expostas. Mantive os
schemas e a execução interna das operações antigas para decodificar chamadas
persistidas e recuperar seus request IDs/recibos; não são anunciadas como novas
tools. A projeção de grants usa `managedSubmit`/`managedRemove` internamente e
preserva os campos `build`/`remove` da resposta HTTP existente. O CLI
`positronic mcp maintenance` continua sendo a interface tipada para submit,
scan, status, cancel, authorize e remoção managed com o request ID estável;
remover a bridge host ainda não é seguro porque ela também serve VCS, policy e
esses recibos. A retirada do decoder/API antigo fica condicionada ao drain das
chamadas/jobs históricos e ao fim da janela de rollback em P8.

**Consumidores e sessões/jobs.** P0 registrou zero sessões ativas e zero jobs
queued/running na fotografia de 2026-11-10 08:20–08:25 BRT. P4 só alterou o
checkout, não o processo/imagem instalado; nenhum job real foi cancelado,
reconciliado ou migrado. Antes do corte P7, repetir a consulta de sessões e
jobs conforme a exigência do plano, porque a fotografia não é atual nem vale
como prova de ociosidade no corte. Chamadas antigas já persistidas continuam
decodificáveis e recuperáveis pelo request ID.

**Verificação.** `bun test test/runtime-tools.test.ts
test/runtime-tools-v2.test.ts test/tool/registry.test.ts` de
`packages/opencode`: 23 pass, 0 fail; cobre endpoint ausente/Unix/conflituoso,
runners legado/V2 sem as duas tools, receipts históricos, status/cancelamento,
recovery e policy. `bun test test/backend.test.ts` em
`packages/positronic-mcp-docker`: 5 pass, 0 fail; seleção direta preserva a
bridge autenticada para VCS e configurações inválidas falham fechado.
`bun typecheck` de `packages/opencode`, `bun run docs:capabilities:check`,
`python3 positronic/scripts/positronic-fork.py verify`, `bun run check:arch`
e `git diff --check` passaram. O catálogo de patches foi regenerado para as
famílias afetadas (0038/0039/0042/0044). A resposta HTTP pública manteve seus nomes
de campos; não houve mudança de Protocol/HttpApi nem necessidade de regenerar o
cliente.

**Limite.** P4 qualifica o contrato no código e em testes, não a nova imagem nem
o deployment. O runtime instalado ainda não anuncia Docker direto; P7 continua
responsável por instalar o artefato final, revalidar grants/jobs e observar o
comportamento operacional. P5 continua necessário para provar que builds
diretos cobrem harnesses e cadeia real sem confundir CLI com recibo gerenciado.

### P2 — execução inicial, 2026-11-10 (parcial naquele momento)

A instrução de Bill autoriza a execução da P2; nenhum corte foi solicitado nesta
etapa. `positronic/scripts/positronic-docker-access.py` renderiza uma cópia privada
JSON do Compose efetivo: preserva os serviços existentes, acrescenta somente ao
agente socket existente (bind sem criação da origem), GID suplementar, endpoint
único e diretório temporário privado no mesmo path. Rejeita contexto/endpoint
conflitante, origem ausente ou não socket e diretório não privado. O launcher
valida socket, GID, device/inode e path antes de invocar Compose; em mudança,
exige renderizar novamente e recriar o agente. O arquivo é criado com modo 0600.
Este é um **candidato versionado**, ainda não integrado à unit/launcher instalados;
o wrapper não monitora continuamente um container já iniciado. Após reinício do
daemon que substitua o socket, a operação suportada exige nova renderização e
recriação; não presumir que bind antigo acompanha novo inode.

`python3 positronic/tests/docker-access-fixture.py`, exit 0, usou imagem P1
`sha256:da929c5fdbe1bb9c7096b09e645c370c6d2213ca183736c21b884f706a69ff20`,
Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, builder `default` driver Docker,
UID/GID do operador, rootfs read-only e GID suplementar do socket. Projeto
exclusivo `positronic-p2-ad0db1b4088e`: CLI no agente executou Buildx com base
local por tag resolvida ao image ID acima, run, inspect, logs, exec, stop e
remoção seletiva; Compose interno, rede DNS de fixture, volume, HTTP, stdin,
binds e leitura/escrita entre namespaces funcionaram. `up --force-recreate`
produziu nova instância com acesso ao mesmo Engine. HOME da fixture precisa ser
gravável para estado local do Buildx; foi usado diretório privado compartilhado.
A execução sem grupo recebeu `permission denied` sem chmod do socket. Origens
inexistente e arquivo regular, conflito de contexto e troca de inode de socket
Unix descartável foram recusados. Após confirmar Engine, cleanup removeu somente
os recursos exclusivos/rotulados da fixture e verificou ausência de recursos
rotulados. O Compose real foi renderizado em diretório temporário e validado com
`docker compose config --quiet`, sem aplicá-lo. `git diff --check` passou.

**Pendências:** integrar o launcher versionado ao mecanismo autoritativo de boot e
attach durante a transição, coordenado com P3/P6; provar que gestor e CLI usam o
mesmo Engine depois da migração, e exercitar restart real do daemon/socket em
ambiente isolado equivalente. A substituição simulada prova a recusa do launcher,
não o comportamento completo do daemon real. C2–C6 têm evidência parcial de
fixture, não aceite do deployment final. Nenhum serviço real, HOME, bridge ou
socket foi alterado; não iniciar a stack candidata com HOME real antes de P3.

Bill solicitou atualizar este documento e commitar o conjunto de alterações da
P2. Este registro mantém a etapa parcial: os checks de fixture já aprovados são
reutilizados, pois scripts e inputs não mudaram desde a execução acima. O commit
inclui este plano, o launcher candidato e a fixture; não inclui instalação ou
publicação remota.

### P1 — candidata de trabalho, 2026-11-10

Build canônico `python3 positronic/scripts/positronic-docker-build.py --allow-dirty
--output /tmp/positronic-p1-20261110`, exit 0, sem instalação. Candidata image ID
`sha256:da929c5fdbe1bb9c7096b09e645c370c6d2213ca183736c21b884f706a69ff20`,
tag `positronic:dev-3914d080610a-dirty-9ecbd366da98`; build record, inputs,
patch e log em `/tmp/positronic-p1-20261110/`. É build **dirty de trabalho**,
não release ou artefato de corte. Build OCI manteve Bun 1.3.14 e snapshot
Debian `20261102T000000Z`. Fonte fixada no Dockerfile e build record:
`docker.io/library/docker:29.9.2-cli@sha256:5e6baf67325a79f64ed3bed6863954d5e05d0f3d4e57cbdb14809346814bbfdb`
(índice; manifesto linux/amd64 `sha256:98776017a505b6d89c0adff8c63b0d8701ca10280c41315dbb0638fe3b5cf6e5`).
Binários copiados para localização global, com hashes também em
`/opt/positronic/build/docker-tools.sha256` da imagem:

| Componente | Versão | SHA-256 |
| --- | --- | --- |
| Docker CLI | 29.9.2 | `6c71cfe71faff949a602946a4df4799b563232e79d0b8b6fd343d0ef081c9621` |
| Buildx | 0.38.1 | `e25d5cd675092bb5d1d03632fdc46cdf3fede7b514dc5f023a105e00d3ce5ad4` |
| Compose | 5.6.1 | `47737f4236e6d3ccea7291995203f8f018058783b4c3a9469119811a0b5db8c0` |

Adicionados Python 3.13.5, curl 8.14.1 e `flock` util-linux 2.41.5 pelos
pacotes do snapshot, para harnesses e coordenação. Inventário e hashes dos
índices Debian estão em `/opt/positronic/build/`; os três binários Docker são
estáticos (`ldd`: not a dynamic executable); bibliotecas runtime existentes
foram verificadas sem `not found`. Verificação em container descartável com
`--read-only --network none --cap-drop ALL --user 10001:10001`,
`HOME=/unwritable`, sem socket: versões e três hashes corretos, exit 0.
`positronic/tests/docker-smoke.py` passou 20 checks, inclusive servidor healthy,
UID, seed, shell, upgrade bloqueado e restart, exit 0; nenhum container de fixture
`positronic-f3a` permaneceu. Relatório em `smoke/smoke.json` no diretório acima.
Não foi testado acesso ao Engine pelo agente; isso pertence à P2.

Trivy 0.76.1, DB de 2026-11-10 10:23 UTC, scan offline por image ID e SBOM
CycloneDX (453 componentes) em `trivy-high-critical.json` e `sbom.cdx.json` no
mesmo diretório: **107 ocorrências HIGH, zero CRITICAL**, sem supressões. A
comparação no mesmo DB com a imagem instalada (`trivy-installed-high-critical.json`)
encontrou 75 HIGH; 32 ocorrências adicionais por pacote/versão/CVE, incluindo
25 em pacotes Debian novos e 7 em dependências Go dos plugins (5 Buildx, 2
Compose). São ocorrências por pacote, não 32 CVEs distintos. O scan aponta fixes
para algumas dependências Go e nenhuma versão corrigida Debian para os achados
adicionais de Python/curl; não foi feita análise de explorabilidade. Isso **não
é aprovação de segurança** nem libera P7: investigar/mitigar os achados afetados
e registrar decisão de risco específica antes de implantação. Repetir scan no
artefato final com DB vigente. C1 tem prova funcional nesta candidata; C12 e a
qualificação de segurança do artefato final permanecem abertos.

O primeiro build parou no `verify`: o commit anterior `a644307f` não havia
regenerado o catálogo. `positronic-fork.py catalog` atualizou exclusivamente
os hashes e patch da família 0042 para `maintenance.ts` e seu teste; ADR 0042
registra a correção anterior. `positronic-fork.py verify` e `bun run check:arch`
passaram; `git diff --check` passou. Nenhuma fonte de runtime do executor foi
alterada nesta etapa. `docker-smoke.py` foi atualizado para esperar a CLI sem
socket, mantendo os demais controles.

### P0 — baseline e decisões, 2026-11-10

Consulta somente de leitura, aproximadamente 08:20–08:25 BRT; é uma fotografia,
não autorização nem garantia de que o sistema permanecerá ocioso. Checkout
`3914d080610aadce4b976ad5e2c30c7152957990`, com edição prévia deste plano.
Não houve build, restart, mutação de estado operacional ou teste de harness.

**Deployment observado.** `positronic-docker.service` active/exited e
`positronic-docker-executor.service` active/running. Compose efetivo e operação:
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/{compose.json,operate.py}`;
launcher usa o deployment instalado. Servidor `positronic-agent-server-1`
saudável e reconciliador `positronic-mcp-reconciler-1`, ambos image ID
`sha256:12eb906d8bf68bcf6802354190d60af668db4c5e73217fdd53d32c18105b3bf2`,
versão `0.1.0-dev.c9ba26df0227.dirty.0e47ae1d1c50`, usuário `1000:1000`,
rede `positronic_default`, rootfs read-only. Build record persistente em
`real-fa4c69797ff0/evidence/issue-0033-build-record.json`; executor host SHA-256
`34e5d41ddc0b947edb1e3378e6e32d8bb8ef350edf8e0b7eb5aa33fc9e5d7b84`.
HOME persistente `/home/bill/.positronic`, projetos `/home/bill/Projects`,
HOME do processo em `real-fa4c69797ff0/process-home`, bridge read-only em
`/run/positronic-executor`, porta do servidor `127.0.0.1:4196`; Journal opt-in
está configurado. Montagens adicionais correspondem às fixtures F3 existentes.
Não copiar conteúdo de secrets. `operate.py` oferece preparo, start, attach,
backup e rollback histórico para nativo, mas não é controlador de rollout
autônomo; seu backup assume servidor nativo e não deve ser usado cegamente.

Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, Docker cliente/servidor
29.9.2, API 1.56, store containerd snapshotter `overlayfs`, root
`/var/lib/docker`. Socket real `/run/docker.sock`, root:GID 966, modo 0660;
`/var/run/docker.sock` aponta para ele. O host tem Buildx v0.38.1 e Compose
v5.6.1; builder `default`, driver `docker`, está ativo; `desktop-linux` falha
por socket ausente e não é alvo. Socket não está montado no agente atual.
O servidor reportou health verdadeiro e a versão acima; `/api/session/active`
e `/session/status` tinham zero entradas. API de MCP informou `ready` tanto
no status quanto no runtime para agentmail, khan-calendar, deep-research,
notes, weather e osm, todos globais. Dos 38 recibos de manutenção lidos, 23
estavam `succeeded`, 15 `failed`, nenhum `queued` ou `running`; não se infere
atividade VCS a partir disso. Inventário `docker ps` mostrou também oito
containers Percival/nanobot alheios, que devem ser preservados. Repetir baseline
e consultar VCS/jobs e sessões imediatamente antes de qualquer corte.

**Inputs de build e harness.** O build canônico é
`positronic/scripts/positronic-docker-build.py`: verifica catálogo, registra
inputs/patches, usa `docker buildx build --load` linux/amd64 e
`positronic/Dockerfile`, com Bun OCI 1.3.14 e bases por digest; build limpa
é exigida para aceitação, `--allow-dirty` produz somente build de trabalho.
Notes: `/home/bill/Projects/percival-notes-mcp/scripts/docker-ci-conformance.py`,
checkout `f26970d6738e84fdb3a6abeb90a22ebb86b5c5e5`, SHA-256 do arquivo
`b8e9f72831209e3da45b33b889889742dc462397c05b2e5aa0215fae68c355eb`.
Weather: `/home/bill/Projects/percival-weather-mcp/scripts/docker-ci-conformance.py`,
checkout `9f7b2a6a57e445bf9c98102fc5dc67202f4327c2`, SHA-256
`ac762ece55fb8035fa80bbfff7da356bc6312f8bd1abbe3b07cc52f019846622`;
`scripts/smoke-container.sh` SHA-256
`7b31ba7983704a17c890d10e84839f727c46c1ec9533a11b58445ac6d1fa8661`.
Os harnesses usam Python 3, Docker e opcionalmente Compose, imagem explícita,
UID, mounts/env e stdio; o smoke Weather também exige bash, curl, Python,
HTTP e inspeção de metadata/manifesto. Usa nomes fixos `pw-http`/`pw-loopback`
e porta 8080: adaptar a fixture para nomes/porta exclusivos e cleanup por CID
antes de executar; loopback do agente não é loopback do host. Notes deve usar
vault de fixture, nunca vault real. Registrar hashes novamente na execução.
0030/0034 continuam abertas: acesso direto não é prova de conformance ou rollout.
`maintenance.ts` atual corresponde ao commit da correção `a644307f`, SHA-256
`7e32f077715795c0dcc37461635df8f93c1b560a5410e415b32866e7fe83c2fe`;
o build record do executor instalado registra para esse input
`705d66cc262296c443c90f035eeb608308190734cc17bcfcef4908500b0e57f0`.
A proveniência confirma diferença, não comprova a correção no binário: tratá-la
como não qualificada e provar em P5 no backend efetivamente atualizado, inclusive
exclusão esperada e alteração/deleção real, com recibo de build limpo.

**Endpoint, builder e identidade.** P1/P2 usarão um único endpoint configurado
no deployment: `DOCKER_HOST=unix:///var/run/docker.sock`, sem `DOCKER_CONTEXT`
concorrente; CLI, gestor e build canônico recebem esse endpoint e identificam o
Engine observado. Builder `default` do driver `docker`, selecionado explicitamente
nas invocações de build e validado contra o mesmo Engine/store; não depender de
contexto ou seleção persistente no HOME. O GID suplementar é obtido do socket
real no start, com validação de tipo/permissão e bind sem criar source; falhar
fechado se o socket for recriado com GID diferente até recriar o agente com o
novo GID. Plugins instalados em diretório global da imagem, não no HOME mutável.
Paths compartilhados têm o mesmo nome absoluto nos dois namespaces; temporários
para binds ficam em diretório privado compartilhado, não no `/tmp` isolado.

O desenho inicial de P0 previa registro de execução v2 com run UUID, hash
HOME/contexto, ID Engine,
CID completo e labels, boot, identidade de instância OCI (CID do agente e nonce
de processo), namespace PID, PID e start time no próprio namespace. Para owner
host, manter machine/boot/PID/start; nunca comparar PID de namespaces diferentes.
Liveness OCI usa inspeção do Engine e identidade da instância; container ativo
com processo de ownership não demonstravelmente morto é ambíguo e preservado.
Ausência de Engine, divergência de HOME/Engine, informação incompleta ou CID
incerto também preserva. A leitura v1 permanece; v1 host só é recuperado quando
a morte for comprovada no namespace correto, v1 sem namespace verificável é
ambíguo. Na implementação P3, todos os registros v1 são tratados como ambíguos,
pois não contêm namespace nem lease verificável; ver registro P2/P3 acima.
Migração reversível conserva registros e labels legados; rollback precisa
ler v2 ou ocorrer após drain/remoção comprovada de todas as execuções v2 próprias.

**Locks e transição.** `managed.ts` protege registry/config/activation/backups e
`capabilities.lock` com `mcp/registry.lock` criado exclusivamente e PID local;
host e OCI podem compartilhar a HOME. Substituir por arquivo de inode estável
com `flock` exclusivo, nunca remover/recriar inode para liberar; processo mantém
descritor aberto e kernel libera em crash. Todas as versões escritoras devem usar
o mesmo lock antes de coexistir. O lock novo não exclui o antigo: corte exige
parar/drain de todos os escritores legados, inclusive executor e reconciliador,
verificar `registry.lock` legado e preservar qualquer owner vivo ou ambíguo;
somente um lock legado comprovadamente órfão pode ser removido sob controle de
cutover. Não iniciar escritor legado ao lado de novo; rollback repete quiescência
antes de retornar. `execution.ts` grava `mcp/executions/<run>/owner.json` e CID;
ownership exige coordenação exclusiva do backend em P3. `executor.lock` da unit,
`vcs.ts` (`owner.lock`, locks por ref) e `runtime-policy.ts` (`writer.lock`)
usam flock host e permanecem host-side; maintenance serializa jobs em memória e
grava recibos em stateDirectory privado, portanto exige um único executor e drain
antes de trocar. `runtime/serve.lock` guarda ownership do servidor; manter seu
protocolo, sem apagar por timeout. Locks de memória compartilhados só entram no
corte se um novo escritor host/OCI for introduzido; não alterar seus contratos.

**Atualização P6: contrato a implementar.** Criar controlador host estreito,
associado ao deployment systemd existente e exposto via operação tipada na bridge;
não executar shell host arbitrário. Ele recebe ID estável, sessão solicitante,
alvo e build record explícitos e hashes da configuração/release anterior. Status
e ledger privados persistem no host; o controlador é independente do ciclo do
agente, com lock exclusivo por deployment e unit de execução própria; preservar
unit VCS/policy e suas credenciais. Build canônico pode ocorrer antes do pedido;
rollout aceita somente artefato já identificado e verificável. `operate.py` e
Compose atuais são referência de settings, não fluxo de atualização pronto.

1. `admitted`: validar e persistir ID + parâmetros/hash atomicamente antes de
   responder; mesmo ID e parâmetros retorna status, mesmo ID divergente falha;
   outro pedido concorrente recebe conflito sem efeitos. Não prometer conclusão
   até persistir. Persistir barreira de admissão junto à aceitação no storage da
   autoridade de sessão; a mesma transação/serialização deve impedir corrida com
   prompts, cron e outros ingressos. Sem essa barreira comprovada, não trocar.
2. `releasing`: devolver ID à tool e permitir que o turno solicitante finalize;
   confirmar pelo coordenador que perdeu ownership ativo. Admitidos anteriores
   seguem duráveis; drenar execução e jobs existentes sem iniciar novos efeitos
   fora do contrato. Inputs pendentes não precisam ser executados: permanecem
   persistidos e são retomados somente após liberação da barreira. Timeout ou
   drain impossível cancela antes da troca e reabre admissões sem perder inputs.
3. `drained` → `switching`: sob lock, confirmar barreira, saúde, ausência de
   owners/jobs ativos, backup e identidade; gravar intenção durável antes de cada
   efeito. Desativar reconciliação antiga, parar stack e trocar artefato/config
   explícitos coordenando systemd. Nunca restaurar snapshot por cima de inputs
   admitidos após backup.
4. `verifying` → `succeeded`: iniciar candidata, verificar identidade, health e
   MCPs necessários; persistir sucesso antes de liberar barreira e retomar inputs.
   Em erro, `rolling_back` → `rolled_back` restaura artefato/config anteriores,
   verifica saúde e só então reabre admissões. Se restauração não puder ser
   comprovada, `needs_manual_recovery` mantém barreira e instruções concretas.

Cada transição e intenção usa gravação atômica durável; após crash o controlador
reabre ledger e lock, observa systemd/Compose, image ID e saúde e reconcilia o
efeito antes de decidir continuar ou rollback. Efeito incerto nunca é reenviado
às cegas. Se servidor cair antes de confirmar liberação da solicitante, preservar
inputs e reconciliar ownership após restart; não assumir que o turno terminou.
Implementação precisa estabelecer a ordenação transacional entre ledger host e
barreira da sessão, com protocolo recuperável para falha entre ambos; fixtures
de P6 devem forçar falhas em cada fronteira e provar ausência de dupla execução.

**Mapa de migração.** Em cada linha, o backend anterior é a bridge/executor
host atual; a troca segue P1/P2 → P3 → P4 → provas pré-corte P5/P6 → P7,
incluindo a confirmação no backend instalado → P8.

| Consumidor e arquivos | Alvo | Prova | Retorno |
| --- | --- | --- | --- |
| Shell, build e Compose: Dockerfile, build script, Compose/launcher | CLI direta e Engine/builder acima | P2/C1–C6, base local → consumidor | imagem e Compose anteriores |
| MCP: `execution.ts`, `managed.ts`, `bridge.ts`, `executor.ts`, reconciler | lifecycle direto e registros/locks v2 | P3/C7–C8, crash e coexistência | drain v2 e owner/bridge anteriores |
| `image_build`, `image_remove`, tools e contratos legado/V2 | shell Docker geral; CLI tipada para recibos/gates e remoção managed | P4/C10, jobs/recibos e proteção seletiva | preservar decoder/API histórico até drenar chamadas; retirar código no P8 |
| `image_scan`, `image_authorize`, `image_job`, `maintenance.ts`, `runtime-client.ts` | pipeline tipado host enquanto necessário; leitura histórica | P4/P5/C10, scan e jobs incertos | executor/policy e recibos anteriores |
| `runtime_capabilities`, Context Sources e `packages/opencode/src/positronic/runtime` | descoberta direta e contratos remanescentes | P4 legado/V2 e contexto dinâmico | projeção anterior junto ao backend anterior |
| VCS/policy: `vcs*.ts`, `runtime-policy*.ts`, executor e unit | host preservado, sem copiar chaves | P4 regressão grants, status e publicação autorizada | binário/unit/policy anteriores |
| Atualização: `operate.py`, unit, Session V2/admissão | controlador host e ledger acima | P6/C11, falhas, concorrência e rollback | controlador restaura release anterior; falha ambígua bloqueia |
| Notes/Weather harness e build canônico | execução direta em fixture e evidência identificada | P5/C9 e `dirty` | manter imagens/pins anteriores, sem promoção automática |

| Etapa | Estado | Evidência / pendência |
| --- | --- | --- |
| Decisão/documentação | Concluída nesta rodada | ADR 0055 aceita; plano criado; commit/push registrados pela publicação Git |
| Revisão do plano | Concluída | Incluídos locks entre namespaces, drain da sessão solicitante, qualificação do artefato final e retirada planejada de `image_build`/`image_remove` com preservação dos contratos remanescentes. Nenhuma mudança de runtime ou implantação. |
| P0 | Concluída | Baseline e desenho acima; fotografia de leitura, sem alterações operacionais. Pendências e provas de implementação permanecem nas etapas seguintes. |
| P1 | Concluída para candidata de trabalho | Imagem, ferramentas, smoke e scan acima; findings HIGH exigem tratamento/decisão antes de implantação. |
| P2 | Concluída em fixture | Unit/launcher versionados e ensaiados, paths/rede/volumes/limites e restart real em VM acima; instalação operacional na P7. |
| P3 | Concluída em fixture/candidata | Backend direto, registros v2/locks, namespaces, create incerto, recovery, reconciliação Global/Local e TUI acima. |
| P4 | Concluída no código, ainda não implantada | Descoberta direta e runners reduzidos; ponte VCS/policy/manutenção preservada; ver registro acima. |
| P5 | Concluída para o executor host instalado | Conformance Notes/Weather e cadeia passaram em fixture; após substituição do executor, os três casos `dirty` passaram com recibos reais usando o mesmo executável. Mudança posterior de backend exige revalidação em P7. |
| P6 | Concluída no escopo integrado | C11.1–C11.7 e I1–I11 consolidadas no plano P6; a unit/controller permanece sem instalação até a configuração host-owned de P7. |
| P7 | Corte local aplicado e qualificado | Imagem `sha256:ebc4a863949c494b20550f631311c23248215ce125a1c681edd7499d2fbbd066` ativa; baseline/backup e snapshots preservados; seis MCPs prontos; fluxo `dirty` revalidado no executor instalado; unit/controller host-owned instalado e wake sem trabalho terminou com status 0. |
| P8 | Concluída | Documentação e capabilities sincronizadas; identidade C12 mantida sem alteração de runtime desde P7. |

Verificação documental desta rodada: links locais da nova ADR e deste plano,
presença das etapas P0–P8 e critérios C1–C13 conferidos; `git diff --check` passou.
Nenhum teste/build de runtime é necessário para este delta documental. Os hooks
existentes de publicação Git devem ser preservados.

Ao executar, adicionar aqui por etapa: commit, ambiente, inputs, imagem/build
record, comandos relevantes sem secrets, checks/exit codes, recursos de fixture,
cleanup, estado implantado e critérios atendidos. Não criar relatório paralelo.

### P7 — tentativa de baseline e gate de corte, 2026-11-10

Consulta live somente de leitura às 13:13 UTC (10:13 BRT). O checkout estava
limpo antes deste registro. `systemctl --user show` confirmou
`positronic-docker.service` enabled/active/exited,
`positronic-docker-executor.service` enabled/active/running (PID 2996) e
`positronic-broker-native.service` disabled/inactive/dead. O launcher instalado
respondeu `0.1.0-dev.c9ba26df0227.dirty.0e47ae1d1c50`; o container
`positronic-agent-server-1`, imagem
`sha256:12eb906d8bf68bcf6802354190d60af668db4c5e73217fdd53d32c18105b3bf2`,
estava `healthy` e rodando há três horas. Engine ID
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, Docker 29.9.2, root `/var/lib/docker`,
driver `overlayfs`.

O inventário mostrou seis MCPs Positronic em execução (AgentMail, Calendar,
Deep Research, Notes, Weather e OSM), o reconciliador Positronic, dois serviços
Nanobot/Percival e seis containers MCP Percival alheios. Todos os containers
listados estavam rodando havia aproximadamente três horas; nenhum foi alterado.
Uma consulta auxiliar `positronic mcp --help` criou um container `run` efêmero,
que não apareceu no inventário live seguinte. Nenhum backup de estado ou release
foi criado, pois os gates impediram começar a janela de corte.

Não foi possível confirmar ociosidade: o script temporário de consulta P6 citado
no histórico (`/tmp/positronic-p6-live-session-status.py`) não está presente, e
o barramento de usuário e o socket Docker não ficaram acessíveis pelo sandbox
nas consultas subsequentes. A consulta Docker somente de leitura aprovada fora
do sandbox confirmou o inventário acima. Sessões e jobs VCS/manutenção atuais
permanecem desconhecidos; a fotografia P0 de 08:20–08:25 não substitui baseline
imediatamente anterior ao corte.

**Corte não executado.** A etapa requer provas pré-corte P5/C9, P6/C11 concluído e
baseline sem sessões/jobs ativos ou drain comprovado. P5 ainda tem a prova
`dirty` pendente. P6 ainda implementa apenas o estado `awaiting-barrier`, sem
barreira de admissão, controlador independente, integração bridge, drain,
verificação de saúde ou rollback comprovado. A candidata P1 também tem 107
achados HIGH (32 ocorrências adicionais ante a imagem instalada, incluindo
pacotes Debian e plugins Go); o registro P1 exige análise/mitigação ou decisão
de risco antes de implantação. Portanto não houve backup, parada, troca de
imagem/configuração, restart/recreate, alteração de grants nem rollback.

Estado final observado: deployment anterior permanece ativo, TUI/launcher e
MCPs sem mutação deliberada, e executor host VCS/policy preservado. P7 fica
iniciada, mas bloqueada nos gates técnicos listados; retomar após completar as
provas pré-corte de P5 e P6 e fazer nova leitura de sessões, jobs e saúde.

### P5–P7 — revalidação dos gates, 2026-11-10

Bill solicitou concluir P5/C9, P6/C11 e depois executar P7. Foi relido o
contrato das units operacionais e executado `bun test test/maintenance.test.ts`
em `packages/positronic-mcp-docker`: 10/10 passaram, incluindo `AGENTS.md`
excluído com dirty=false e alteração/deleção de input rastreado com dirty=true.
Isso revalida a fonte no checkout; não comprova o executor host instalado. As
evidências de C9 (Notes/Weather) permanecem conforme os harnesses reais acima;
P5 ainda depende de provar o backend instalado com essa correção `dirty`.

As units lidas foram `/home/bill/.config/systemd/user/positronic-docker.service`
e `positronic-docker-executor.service`. A unit do agente inicia o Compose
autoritativo `real-fa4c69797ff0/compose.json` e pára a stack em `ExecStop`; os
containers atuais têm `restart: unless-stopped`. A unit do executor mantém o
mesmo executável e lock para MCP, VCS e policy. Portanto, uma unit/Compose antiga
pode reativar a release anterior e o executor compartilhado não pode ser
desativado no corte. A candidata de trabalho mais recente continua
`sha256:92e1280093e6b9ec3ef37dd62740717ab90cd7d9e49252a97103422feb88409f`;
não foi modificada nem implantada nesta rodada.

**Análise dos findings P1; sem aceite residual.** O JSON Trivy da candidata
anterior foi gerado em 2026-11-10 08:28 BRT, DB Trivy 0.76.1, sobre o artefato
exato já registrado. As 107 ocorrências HIGH representam 34 CVEs distintos.
A análise identificou correções publicadas para APT (`3.0.4`) e zlib
(`1:1.3.dfsg+really1.3.1-1+deb13u1`); a snapshot usada, `20261102T000000Z`,
antecede ambas. O arquivo de snapshot foi avançado para `20261110T000000Z` para
a próxima candidata; build e scan ainda não confirmam o resultado. Fontes:
[Debian tracker APT](https://security-tracker.debian.org/tracker/source-package/apt)
e [DSA 6613-1 zlib](https://lists.debian.org/debian-security-announce/2026/msg00532.html).

O Compose bundled foi atualizado no Dockerfile para a release oficial 5.7.0,
com SHA-256 `7758048ad38e580f22559603312874fec8bb638d021a9e64182385fc17cc12a2`.
A release registra `golang.org/x/net` 0.60.0 e Go 1.26.10; isso cobre o finding
HTTP/2 corrigido em 0.60.0, mas não prova a correção do finding `x/net/html`,
que pede 0.62.0. Fonte: [release oficial Compose 5.7.0](https://github.com/docker/compose/releases/tag/v5.7.0).

Os dois findings do módulo `github.com/docker/docker v28.5.2` referem-se a
comportamentos do daemon em `docker cp`/upload de arquivo; isso não basta para
demonstrar que o binário cliente executa o código vulnerável. O Engine observado
é 29.9.2; as notas oficiais marcam CVE-2026-41567 e CVE-2026-42306 corrigidas
desde 29.5.1. VEX/reachability no cliente ainda deve ser anexado ao scan final.
Fonte: [notas oficiais do Engine 29](https://docs.docker.com/engine/release-notes/29/).

Buildx 0.38.1 mantém findings para `moby/go-archive` 0.2.0 e `x/net` 0.58/0.59;
a release Buildx 0.39.0 ainda não estava publicada no upstream consultado (URL
oficial retornou 404 em 2026-11-10). `krb5` permanece sem pacote corrigido no
tracker; os títulos tratam de caminhos KDC/kadmind e a aplicabilidade aos
binários instalados ainda precisa ser verificada. O parecer técnico permanece
**não liberar o corte** até construir e escanear a candidata atualizada,
comprovar reachability/ausência de componentes ou obter versão corrigida para
Buildx e fechar os findings Debian restantes. Fontes: [Buildx releases](https://github.com/docker/buildx/releases)
e [Debian tracker krb5](https://security-tracker.debian.org/tracker/source-package/krb5).

P6/C11 segue sem barreira, controlador, drain e rollback integrados. P7 não foi
executada: sem esses gates, scan atualizado e baseline atual de sessões/jobs não
há corte seguro. Nenhum estado operacional foi alterado.

### P5–P7 — candidata limpa, scan atual e baseline live, 2026-11-10

Em resposta ao pedido de continuar as etapas pendentes, foi construído o commit
limpo `9d5383f82679125f891903ae4214dcf4736bdefd` com a snapshot Debian
`20261110T000000Z`. A candidata não implantada tem versão
`0.1.0-dev.9d5383f82679` e image ID
`sha256:087e8b8abf7d2ca69c32f6380e039efe1e2bd82bde1d9c135cad2f2b5831ac88`.
Build record, log, inspect, scan/SBOM e smoke estão em
`/tmp/positronic-p5-pending-20261110/`. `positronic/tests/docker-smoke.py`
passou 19 checks na imagem exata, incluindo saúde, usuário não-root, runtime
read-only, reinício com HOME descartável e integridade SQLite; isso valida a
candidata local, não sua instalação nem o fluxo de atualização.

Trivy 0.76.1, DB existente de 2026-11-10 10:23 UTC, scan por image ID e sem
supressões: 102 ocorrências HIGH, zero CRITICAL, 31 CVEs distintos. No mesmo
DB, a imagem instalada `sha256:12eb906d8bf68bcf6802354190d60af668db4c5e73217fdd53d32c18105b3bf2`
tem 75 ocorrências HIGH e 24 CVEs distintos. A candidata tem 27 ocorrências e
7 CVEs distintos a mais; o avanço da snapshot removeu os findings anteriores
de APT e zlib, mas outros achados Debian permanecem sem fix na suite Trixie,
além de findings nos plugins Docker. A imagem permanece **não liberada**.
O relatório final registra `moby/go-archive` 0.2.0 e `golang.org/x/net`
0.59.0 no Buildx e `x/net` 0.60.0 no Compose 5.7.0; o finding HTML exige 0.62.0
e o Buildx 0.38.2 consultado não publica atualização dessas dependências.
O tracker Debian consultado ainda lista CVEs HIGH de util-linux e Python como
vulneráveis em Trixie, sem fix publicado: [tracker util-linux](https://security-tracker.debian.org/tracker/source-package/util-linux),
[tracker Python 3.13](https://security-tracker.debian.org/tracker/source-package/python3.13)
e [tracker curl](https://security-tracker.debian.org/tracker/source-package/curl).
As vulnerabilidades de clientes Docker também requerem análise de reachability;
não foram descartadas por VEX.

Baseline somente de leitura obtido antes de qualquer corte: endpoint autenticado
`session/status` retornou zero sessões busy e nenhuma sessão registrada; os
receipts privados do executor mostraram 15 jobs failed e 23 succeeded, sem
estados queued/running. As units `positronic-docker.service` e
`positronic-docker-executor.service` estão active/enabled; a unit nativa está
disabled; o servidor continua saudável na imagem anterior, com seis MCPs
Positronic e outros produtos ainda ativos. Esse baseline é pontual e deve ser
repetido após P6, durante a janela do corte.

**Resultado:** P5 segue parcial porque faltam provas com recibos reais dos casos
`dirty`/alteração/deleção no candidato e no backend host instalado; C9 possui
evidência de conformance indicada acima, sujeita à revalidação dos deltas
afetados no artefato final. P6/C11 segue
sem barreira de admissão, controlador host independente, integração bridge,
drain, troca, health check e rollback exercitado. P7 continua sem corte: os
findings HIGH da candidata não têm disposição técnica completa nem aceite
residual, e o baseline não substitui os gates de P5/P6. Nenhum backup, stop,
recreate, alteração de HOME/config/grants, restart ou rollback foi executado.

### P5 — redução da superfície da candidata, 2026-11-10

O Dockerfile deixou de instalar diretamente Python, curl e util-linux no runtime;
o Compose fixado e verificado por SHA-256 é baixado no estágio de build. O
fixture de acesso usa Bun para HTTP e aceita seleção explícita da imagem do
agente. Essas alterações seguem o contrato de runtime que mantém toolchains de
projeto externos à imagem. Alguns pacotes dessas famílias ainda entram como
dependências transitivas.

A build local com alterações não commitadas produziu a candidata
`sha256:8c3bd15a7df000044d14fafb99d63f6136bc82692e19a53bf0cedac9448e213e`;
build record, scan e SBOM estão em `/tmp/positronic-p5-minimal-20261110/`.
O smoke passou 19 checks. O fixture de acesso passou com essa imagem como
agente, exercitando Engine, Buildx, Compose, rede, volumes, HTTP, recriação e
cleanup; a base do workload de teste foi a imagem local anterior do fixture.
Trivy, com o mesmo DB registrado acima, apontou 78 ocorrências HIGH, zero
CRITICAL e 26 CVEs distintos. O SBOM contém 557 componentes. Os findings ainda
precisam de disposição técnica antes do corte.

O executável compilado extraído da candidata anterior `sha256:087e8b8abf7d2ca69c32f6380e039efe1e2bd82bde1d9c135cad2f2b5831ac88`
foi exercitado com repositório temporário e executáveis Docker/Trivy de fixture:
exclusão esperada produziu `dirty=false`, enquanto alteração e deleção rastreadas
produziram `dirty=true`. Isso amplia a evidência da correção, mas não comprova
o backend host instalado; o último item de P5 permanece aberto. P6, P7 e P8
permanecem abertos pelos motivos registrados acima. A candidata mínima ainda
não foi implantada.

### Revisão do plano contra o checkout, 2026-11-10

Conferidos o Dockerfile, o renderer de deployment, os registros de tools,
`execution.ts`, `managed.ts` e `update-ledger.ts`. O ledger continua isolado e
limitado a `awaiting-barrier`; a recuperação v1 permanece conservadora. O plano
agora distingue a prova do executável candidato antes do corte da confirmação
do backend instalado durante P7, eliminando a dependência circular entre P5 e
P7. Também distingue o estado atual dos registros históricos de P1–P4 e não
trata a remoção dos runners no checkout como qualificação operacional da troca.
Revisão apenas documental: nenhuma inspeção live, teste de runtime ou mutação
do deployment foi executada nesta revisão.

### P5/P6 — prova do backend candidato e mapa de admissão, 2026-11-10

Bill autorizou executar P5, P6 e P7 em ordem conveniente. Para a parte pré-corte
de P5, `/tmp/positronic-p5-real-fixture.py` (SHA-256
`c5990d6f509fcb11d78c407c710669684b81c8d191f39a19c0658d994cd3d337`)
extraiu da candidata `sha256:8c3bd15a7df000044d14fafb99d63f6136bc82692e19a53bf0cedac9448e213e`
o executor compilado SHA-256
`118a8a94415471238deb7b5b07c41384b1614cb8ec3ffff76bf13d27c699c20d`.
Em HOME, repositório Git, policy, socket e state privados descartáveis, ele
executou builds pelo Engine real, com Buildx, Trivy 0.76.1 e recibos reais:
`AGENTS.md` rastreado e excluído produziu `dirty=false`; alteração e deleção
de input rastreado produziram `dirty=true`. Os três jobs concluíram com scan e
SBOM, sem findings na imagem de fixture `FROM scratch`. Os recibos, hashes de
scan/SBOM e resumo estão em `/tmp/positronic-p5-real-ac6ukufy/`; esse diretório
temporário não é evidência permanente de release. As três tags exclusivas foram
removidas após a prova. Uma primeira execução detectou os valores esperados,
mas seu Dockerfile copiava o arquivo deletado e o terceiro build falhou; as
tags próprias dessa tentativa também foram removidas. A repetição corrigiu o
Dockerfile e passou os três casos. Nenhum pin ou estado operacional foi mudado.
O resultado qualifica somente o executável identificado; não prova o executor
instalado nem substitui scan e disposição de risco da imagem final do agente.

A análise inicial de P6 confirmou duas famílias de ingresso: `SessionV2.prompt`
admite a entrada durável e chama `SessionExecution.wake`, enquanto as rotas
legadas usam `SessionPrompt.prompt` e `promptAsync`; o dispatcher de schedules
usa `promptIfIdle` e também `loop` para entrega já registrada. Shell, comandos,
retomadas e demais ingressos precisam ser mapeados igualmente. A barreira deve
coordenar ambas as famílias e seus runners, não apenas consultar `active` do
coordenador V2, que é uma fotografia process-local. Ledger host e barreira de
sessão ainda não estão integrados; não há controlador nem rollback testado.
P6/C11 continua aberta e P7 não foi executada. Antes do corte continuam
necessários os demais checks pré-corte, a análise de risco do artefato final e
uma nova baseline de trabalho ativo; confirmação `dirty` no backend instalado
permanece parte de P7.

### P6 — mapa adicional dos pontos de admissão, 2026-11-10

O rastreamento no checkout identificou pontos que precisam compartilhar a
barreira antes de qualquer troca: `SessionV2.prompt` persiste via
`SessionInput.admit` e depois faz `wake`; `resume` inicia execução diretamente.
No caminho legado, `SessionPrompt.prompt` grava a mensagem antes de chamar
`loop`; `promptIfIdle`, `loop` e `shell` usam entradas distintas de
`SessionRunState`. A rota de resumo cria a compactação antes de `loop` e a
rota `promptAsync` devolve resposta enquanto o prompt roda em background.
Comandos, subtarefas, GitHub handler, schedules e heartbeat também alcançam
esses caminhos. Schedule pode retomar uma mensagem já registrada por `loop`;
heartbeat reivindica um run antes de `promptIfIdle` e executa tarefas dentro
do callback de admissão. Uma barreira apenas em HTTP ou no conjunto `active`
V2 deixaria janelas sem proteção; a integração deve preservar o tratamento dos
claims e a recuperação dos inputs já persistidos.

Em `packages/positronic-mcp-docker`, `bun test test/update-ledger.test.ts
test/maintenance.test.ts` passou com Bun 1.4.4: 12 testes, zero falhas. Isso
revalida somente os contratos existentes do ledger isolado e da manutenção;
não demonstra barreira, controlador, rollout ou rollback. Não houve alteração
de código, imagem ou deployment nesta verificação; P6 e P7 continuam abertas.

### P6 — transições duráveis do ledger, 2026-11-10 (parcial)

O ledger isolado passou a registrar transições condicionais sob o lock de
deployment, manter o histórico de pedidos terminais e permitir um novo pedido
após cancelamento, sucesso ou rollback registrado. Pedidos com resultado
ambíguo permanecem ativos e bloqueiam novos pedidos. O mesmo ID e parâmetros
reconcilia o registro anterior; uma transição repetida retorna o estado já
gravado, enquanto concorrência ou mudança de estado incompatível falha.
Leitura de ledger antigo em `awaiting-barrier` foi preservada. A escrita segue
atômica, com sync do arquivo e diretório; nenhum efeito de deployment é exposto.

Os testes cobrem retry, reinício da leitura, histórico, concorrência e bloqueio
para recuperação manual. A mudança ainda **não** integra barreira, transporte,
controlador nem prova de efeitos, e não qualifica P6/C11 nem permite P7. O
catálogo de fontes foi regenerado e a ADR 0055 atualizada para explicitar esse
limite. A candidata identificada em P5 não inclui esta alteração; qualquer
artefato final deverá ser construído e qualificado conforme seus inputs.

### P5 — prova do executável host atualmente instalado, 2026-11-10

O executável apontado pela unit `positronic-docker-executor.service` tem
SHA-256 `34e5d41ddc0b947edb1e3378e6e32d8bb8ef350edf8e0b7eb5aa33fc9e5d7b84`.
Foi executado esse mesmo arquivo em processo separado, com HOME, policy,
socket, repositório e state descartáveis, pelo Engine real
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`. A fixture
`/tmp/positronic-p5-installed-fixture.py` tem SHA-256
`764b0b8dac4cfba96b4b649b00dcd3c804e6474de8998fabac051023eac2627e`.
Não foi submetido trabalho ao serviço de produção nem modificado seu estado.

Os três jobs reais concluíram com sucesso, porém seus recibos registraram
`dirty=true` em todos os casos: arquivo `AGENTS.md` rastreado e excluído
**falhou** (esperado `false`), input rastreado alterado passou (esperado
`true`) e input rastreado deletado passou (esperado `true`). Resumo e recibos
estão em `/tmp/positronic-p5-real-u906tpbo/`; as três tags exclusivas foram
removidas e sua ausência foi confirmada. A unit permaneceu ativa com o mesmo
MainPID 3456. A primeira tentativa, no sandbox, falhou ao criar socket Unix
com `EPERM`; a prova concluída foi executada fora do sandbox com autorização.

Este resultado identifica uma regressão no backend atual e não é confirmação
após troca. O executável candidato anteriormente qualificado é outro artefato;
instalá-lo seria uma mudança operacional, ainda condicionada ao protocolo e
provas P6 e ao corte P7 deste plano. A caixa de confirmação pós-troca da P5
permanece aberta até repetir os três casos no backend efetivamente instalado
depois desse corte.

### P5 — correção instalada e confirmação dos recibos, 2026-11-10

Bill solicitou corrigir a falha e concluir P5. A correção de comparação de
snapshot já estava na fonte desde `a644307fc2`; foi instalado na unit host o
executável candidato já qualificado em fixture, SHA-256
`118a8a94415471238deb7b5b07c41384b1614cb8ec3ffff76bf13d27c699c20d`.
O servidor/agente permanece na imagem anterior; esta atualização pontual do
executor não é o corte P7. Backup privado do executável anterior:
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/executor-before-p5-20261110T170711Z`.

Antes da troca, health estava normal, sem sessões V2 ou legadas ativas e sem
jobs de manutenção ou VCS em andamento. `bun test test/executor.test.ts
test/vcs.test.ts test/maintenance.test.ts` passou: 31 testes. A primeira
tentativa reiniciou o executor, e systemd também parou a stack por dependência.
Um erro na checagem de `is-active` do script acionou restauração do binário
anterior mas impediu reinício automático da stack; a unit foi iniciada e
verificada manualmente. O script foi corrigido e a segunda tentativa concluiu.

Após a troca, o processo filho efetivo da unit foi identificado via `/proc` e
seu hash coincide com o arquivo instalado. As operações somente de leitura
`capabilities` e `vcs-capabilities` responderam pela ponte de produção. Health
passou, as duas units ficaram ativas e os seis MCPs habilitados foram reportados
prontos pelo bootcheck. Sessões e jobs continuaram sem atividade pendente.

O arquivo instalado foi executado em processo separado com HOME, policy,
socket, repositório e state descartáveis; não se alterou a policy do serviço
de produção para acomodar a fixture. Os três builds no Engine real retornaram
`succeeded` com recibos: exclusão `dirty=false`, alteração `dirty=true`,
deleção `dirty=true`. O resumo e os recibos estão em
`/tmp/positronic-p5-real-mg2ge341/`; tags exclusivas foram removidas e sua
ausência confirmada. Portanto a prova cobre o mesmo binário que atende a unit,
embora os três jobs tenham usado uma instância isolada, não o socket de produção.
P5 fica concluída nessa identidade. Se P7 substituir o backend, repetir a prova
afetada no artefato instalado naquele corte; P6 e P7 continuam abertas.

### P6 — núcleo experimental de reconciliação, 2026-11-10

O núcleo `update-controller.ts` usa o ledger e um lock independente para
coordenar preflight, barreira, drain, troca, verificação e rollback através de
um contrato de driver. Persiste a intenção antes da troca e, após perda de
resposta ou reinício, observa a release em vez de reenviar a operação. Uma
restauração ambígua permanece em recuperação manual com o pedido ativo. A
barreira do driver deve ser durável, idempotente e associada ao ID do pedido.
O ledger agora permite localizar o pedido ativo após reinício.

Os testes exercitam o núcleo com arquivos temporários: sucesso, resposta perdida,
preflight recusado, drain ocupado, candidata sem saúde, rollback e falha de
restauração. Eles não usam a autoridade real de sessões, systemd ou Engine.
Ainda faltam a integração transacional da barreira aos ingressos V1/V2 e jobs,
driver host real, transporte tipado, unit independente, recuperação automática
de efeitos intermediários e provas com build/versões reais. O controlador não
está exposto ao agente nem implantado; portanto P6/C11 permanece aberta.

### P6 — exclusão durante finalização, 2026-11-10 (parcial)

A revisão identificou uma corrida: o ledger liberava o pedido ativo antes da
remoção da barreira, permitindo outro pedido durante a finalização. Os estados
duráveis `finalizing-success`, `finalizing-rollback` e
`finalizing-cancellation` mantêm a exclusão até a liberação idempotente ser
confirmada. Após falha nessa liberação, outro controlador retoma a finalização;
um teste verifica a falha, rejeição de concorrente e retomada. Os testes do
ledger e controlador passaram (10 testes) e o typecheck do pacote passou.
Isso corrige somente o núcleo experimental: a interface de atualização definida
em P0 permanece incompleta, pois ainda não há barreira integrada, transporte,
driver de deployment e preservação de settings comprovada.

### P6 — primitiva experimental de barreira, 2026-11-10 (parcial)

`update-barrier.ts` serializa instalação e admissão por lock de arquivo e mantém
um registro privado durável associado ao pedido. Leases `flock` compartilhados
permanecem durante o trabalho; o drain exige a barreira pertencente ao pedido e
lock exclusivo sem espera. A morte de um processo libera seu lease no kernel,
sem remover a barreira. A fixture cobre conflito de IDs, corrida entre admissão
e instalação, morte de processo e controlador aguardando lease real. Passaram
14 testes do ledger/controlador/barreira e o typecheck do pacote.

Esta primitiva **não está integrada** às admissões V1/V2, runners, schedules,
heartbeat ou jobs; não é evidência de drain real. Não há transporte tipado,
unit de controle nem driver de deployment completo. Portanto o item principal
de P6 continua aberto e nenhuma troca operacional foi executada.

### P6.1 — build e inventário completo concluídos, 2026-11-11

P6.1 concluída com manifesto v2 de múltiplas units/drop-ins e artefatos,
comparação da configuração efetiva, recuperação em fixture com interrupção e
candidata limpa da revisão de código `786173f34018`. O registro técnico único,
comandos, resultados e identidades dos artefatos estão no
[plano P6, §13](./POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md#13-status-e-histórico).
P6.4 foi concluída para o ciclo provado com SQLite e restart do controller; os
limites e evidências estão no mesmo registro. Naquele momento P6.6–P6.7/C11
estavam abertos; o registro de consolidação acima descreve o progresso posterior.
P7 não foi executada e o deployment em operação foi preservado.

### Incidente de startup — recuperação de leases OCI, 2026-11-13

O deployment Docker real entrou em loop porque `execution.ts` comparava o
`st_dev` observado dentro de um namespace OCI recriado com o device number
persistido no lease anterior. O inode permanecia estável, mas o device number
mudava legitimamente no bind mount; os seis registros `cleanup-pending` eram
classificados como ambíguos e o agente recusava iniciar. A recuperação agora
exige o inode e aceita remapeamento de device somente para leases OCI; leases
host continuam exigindo ambos.

Durante a validação também foi identificado que a imagem Khan aprovada roda
como não-root, mas não tinha `/app/.local` gravável. O comando Docker gerenciado
passa a fornecer um tmpfs privado nesse caminho, sem alterar o usuário do
container ou a persistência dos bind mounts.

`packages/positronic-mcp-docker` passou em 43 testes focados e `bun typecheck`.
A candidata foi construída com `positronic-docker-build.py --allow-dirty`,
imagem `sha256:26180269dc9166fd3ae3b962e9d5667393079ad0e4879f512a0c764503429f49`,
versão `0.1.0-dev.f09a5cdfbbfc.dirty.d027147f21d6` e registro em
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/evidence/repair-build-record.json`.
O corte preservou rollback em
`.../backups/repair-20261113T1127Z`; bootcheck, health, os seis MCPs e o
launcher `positronic --help/--version` passaram após a instalação.
