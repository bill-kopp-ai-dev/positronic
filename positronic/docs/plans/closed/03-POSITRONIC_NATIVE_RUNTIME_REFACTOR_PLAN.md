# Plano de refatoração do runtime nativo do Positronic

> **Encerramento administrativo — 2026-11-24:** encerrado por decisão explícita do operador Bill Kopp. Este registro arquivado preserva resultados, critérios não atendidos e limites; o encerramento não afirma conclusão técnica nem qualificação que não tenha sido demonstrada.

**Versão 0.6 · Candidata nativa qualificada em fixture; corte operacional ensaiado e retornado por pressão de memória.**
As etapas 1 a 5 foram concluídas. A etapa 6 confirmou que a candidata não pode
permanecer como autoridade neste host até remediação do consumo instalado; a
autoridade OCI foi restaurada sem perda do estado pós-corte.
[ADR 0057](../../decisions/0057-native-agent-runtime.md) ·
[Reavaliação de 17/11, contexto histórico](../../reports/POSITRONIC_NATIVE_RUNTIME_REASSESSMENT_2026-11-17.md) ·
[F5.0 — Release e operação nativa](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md)

## Objetivo e escopo

Instalar um release verificável no Linux e executar `opencode serve` sob
systemd e a TUI diretamente no host. O launcher habitual `positronic` conecta
a TUI à autoridade configurada, que continua responsável pelas sessões, pelo
inventário e pelas capacidades persistentes quando o terminal fecha. Usar
Linux x64 com systemd como primeiro alvo de qualificação, pois esse é o
artefato produzido pelo build atual. Suporte a arm64, outras plataformas e
distribuição geral pertencem a F5.0. [ADR 0003](../../decisions/0003-server-mode.md) ·
[Build nativo](../../../scripts/positronic-native-build.py)

Preservar contratos de sessão V1/V2, APIs, persistência, permissões e
capabilities. MCPs gerenciados e Percival continuam em Docker. A ponte host
continua atendendo VCS, policy e manutenção tipada durante a qualificação.
O Docker do agente fica disponível para a instalação atual e para o retorno
ensaiado. F5.0 trata da distribuição geral e da revisão posterior da IaC do
agente. O corte usa os dados existentes conforme a autorização operacional
aplicável e preserva uma única autoridade por HOME.
[ADR 0054](../../decisions/0054-oci-mcp-executor.md) ·
[ADR 0055](../../decisions/0055-trusted-host-docker-access.md) ·
[ADR 0057](../../decisions/0057-native-agent-runtime.md)

## Evidências recebidas dos Planos 1 e 2

| Etapa | Resultado reutilizável e alcance |
| --- | --- |
| Plano 1, E0–E4 e E6 | Correções e qualificação funcional em fixtures. `7392cde2d0` contém o delta funcional e `82f88e1446` consolida E6, ADRs e catálogo. Reusar os checks registrados, inclusive o baseline das falhas preexistentes. E5 (launcher e recovery) e E7 (qualificação instalada) são executadas neste plano. [E6 e E7](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md#e6--consolidar-regressões-e-preparar-candidata) |
| Plano 2, M0 | Build Linux x64 limpo de `173d68728c14`, versão `0.1.0-native.173d68728c14.4c2af80a291d`, Bun 1.4.2 e binário SHA-256 `e0fcfa442cfb…`. O delta de `82f88e1446` até o checkout revisado está no Plano 2. O artefato M0 foi executado por `opencode serve` direto, com provider determinístico, HOME e XDG isolados e sem MCP Docker. Reusar o artefato verificado e a fixture para a referência de execução direta. [Identidade e limites de M0](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md#m0--preparar-o-processo-nativo) |
| Plano 2, M1–M3 | Carga sintética com patamar limitado após aquecimento e sem crescimento sustentado por ciclo. M2 encerrou sem mudança de código. M3 mediu pico de 805 MiB no cgroup do servidor e cerca de 370 MiB de RSS na TUI anexada, com testes de 4 GiB e 2 GiB sem swap. O orçamento do serviço decidido por Bill é de 5 GiB sem swap. A causa dos OOMs históricos permanece indeterminada e a evidência instalada da 0037 está pendente. [Resultados, decisão e limites de M3](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md#m3--qualificar-memória-e-entregar-a-evidência-ao-plano-3) |

Reusar E6 e M0–M3 para caminhos e ambientes equivalentes. O candidato de
instalação deve incorporar as mudanças deste plano e ter identidade própria
quando algum input do release mudar. A etapa 5 mede o delta material do
artefato, da unit e do perfil com MCP e estado representativos. A etapa 6
verifica o deployment instalado sob uso real.

**Lacuna residual da 0039.** O checkout atual propaga falha da leitura V2
e já navega páginas anteriores de V2. Completar a paginação legada e mista
com janela limitada foi transferido para a
[fase 5 do Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-5--reduzir-o-bootstrap-da-tui).
A verificação da reabertura na release instalada continua aqui (E7),
reutilizando a evidência funcional aplicável.

## Pontos de partida no código

| Camada | Implementação atual e ajuste previsto |
| --- | --- |
| Release | O [build nativo](../../../scripts/positronic-native-build.py) usa Bun 1.4.2 e chama o [build incorporado](../../../../packages/opencode/script/build.ts) com `--single --skip-install --skip-embed-web-ui`, usando dependências já instaladas. Copia o binário Linux x64, assets, configuração, wrapper e unit. Registra commit, digest de inputs, versão e hash do binário. |
| Instalação | O [instalador](../../../scripts/positronic-native-install.py) pressupõe HOME privado e configuração existentes, fixa porta 4096 e deriva o Engine do contexto Docker corrente. Faz cópia do SQLite pelo protocolo de backup, copia o release e pode criar a credencial antes de validar Docker e todos os paths. Ativa configuração, wrappers e unit em gravações separadas. |
| Execução e TUI | O [wrapper](../../../scripts/positronic-serve-native.py) fixa XDG sob o HOME do Positronic, remove `DOCKER_HOST`, exporta `DOCKER_CONTEXT` e exige Engine no preflight de `serve`. O health aceita qualquer versão saudável autenticada. O preflight retorna 78 também em falhas transitórias do Engine, e a [unit](../../../systemd/positronic-broker-native.service) exclui 78 do restart. Ela tem `ExecStopPost` para recovery MCP e ainda carece dos limites de memória definidos em M3. [Lock e recuperação antes do listen](../../../../packages/opencode/src/cli/cmd/serve.ts) |
| Estado e bootstrap | O [entrypoint OCI](../../../runtime/entrypoint.ts) verifica hashes dos assets, preserva seeds existentes e exige configuração global. O leitor do core valida a configuração. O [caminho do SQLite](../../../../packages/core/src/database/database.ts) depende do XDG, do canal compilado e dos overrides `OPENCODE_DB`/`OPENCODE_DISABLE_CHANNEL_DB`. |
| MCP e ponte host | O [backend MCP](../../../../packages/positronic-mcp-docker/src/bridge.ts) delega à ponte por padrão se seu socket estiver configurado. O backend direto explícito exige `DOCKER_HOST` Unix e ausência de `DOCKER_CONTEXT`. O [reconciliador OCI](../../../runtime/mcp-reconcile.ts) consulta periodicamente o estado e solicita reconnect para servidores ativados no HOME e nas raízes de projetos permitidas de MCPs locais. Saúde HTTP tem verificação própria. |
| Operador e policy | O [listener HTTP](../../../../packages/opencode/src/server/server.ts) não atribui `LocalOperator` ao cliente loopback. O [attach](../../../../packages/opencode/src/cli/cmd/attach.ts) oferece cliente de placement assinado quando configurado sobre TLS. A [descoberta de runtime](../../../../packages/opencode/src/positronic/runtime/access.ts) também distingue conexão à ponte da autoridade de assinatura de policy. |

## Sequência de execução

### 1. Confirmar implantação e consolidar a baseline

- [x] Receber a candidata funcional E6, a fixture M0 e a evidência de
  memória M0–M3. O hash do binário M0 retido confere com o de
  `release/build.json`, que registra a revisão e a versão acima.
- [x] Antes de preparar o corte, correlacionar launcher, units e drop-ins,
  Compose efetivo, imagem por ID, versão servida, build record, Engine e
  supervisor efetivos. Inventariar HOME, UID/GID e permissões, roots de
  projetos, configuração e referências de secrets, XDG e arquivo de banco
  efetivo, mounts, serviços auxiliares e artefatos de retorno. Usar o último
  registro OCI para orientar a inspeção e verificar o estado corrente.
- [x] Reusar a fixture M0 para execução direta e preparar ambientes de
  instalação com conta/configuração, paths, unidade, porta e credenciais
  isolados. Para upgrade e retorno, usar cópia consistente e representativa
  do estado autorizado, com mounts e referências de teste.

**Baseline parcial — 2026-11-18.** Inspeção de leitura no host `omarchy-main`;
nenhum serviço operacional foi parado ou alterado. O launcher
`~/.local/bin/positronic` delega ao deployment OCI
`~/.local/share/positronic/docker-candidate/real-93f40474252a` e seu Compose.
`positronic-docker.service` está enabled e active/exited, com `up --wait` e
bootcheck bem-sucedidos; `positronic-docker-executor.service` está enabled e
active/running, com drop-ins de VCS, policy e deployment e executor em
`real-c97b2ffa6d3a`. O controller está inativo; a unit nativa está disabled e
inactive. O perfil Compose `interactive` acrescenta a TUI a `agent-server` e
`mcp-reconciler`.

- Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, Docker 29.9.2, contexto
  `default`, socket `unix:///var/run/docker.sock`. Servidor healthy e
  reconciliador running usam a imagem
  `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`,
  label de commit `bd0fc500bba673b81e7a6c3ae2f9fec691523078` e tree
  `25be27d2fa832592c9d5301a572360a74e8af344774cdf02f81842034046e8dc`.
  Bootcheck confirmou `0.1.0-dev.bd0fc500bba6` e os seis MCPs habilitados:
  agentmail, khan-calendar, deep-research, notes, weather e osm; seus
  containers estavam em execução. A verificação não repetiu handshake ou
  chamada de tool. Servidor e reconciliador têm restart Docker `no`; a unit
  supervisiona a composição, enquanto o executor tem serviço próprio.
- O build record da imagem é identificado no registro Q4 pelo SHA-256
  `8d86a5bccdb036338567dd9a2c26c7c0b7539cf843ba1c3cb76ed862e05d2a08`,
  mas o arquivo exato não foi localizado. O `evidence/release.json` junto
  ao deployment descreve a versão anterior `87e97929d4c1`, não a imagem
  ativa. Não usá-lo como identidade de retorno. A imagem ativa está retida
  no Engine; localizar ou recuperar o record, capturar a configuração atual
  como referência de retorno e ensaiar recuperação permanecem pendentes.
  [Q4 e origem](./POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md#q4--completar-integração-e-contenção-de-retries-v2v3) ·
  [Limite da procedência](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
- O servidor executa como UID/GID 1000:1000, com grupo suplementar 966 para
  o socket; HOME `/home/bill/.positronic` pertence a 1000:1000 e tem modo
  0700. Projetos estão em `/home/bill/Projects`, com
  `POSITRONIC_PROJECTS=/home/bill`; Journal OKF está habilitado. XDG usa
  `~/.positronic/runtime/{data,config,cache,state}`. Os descritores do
  servidor confirmaram `data/opencode/opencode-positronic-oci.db` e seus
  arquivos WAL/SHM; o banco pertence a 1000:1000 e tem modo 0600. A config
  efetiva aponta para `Projects/alternative-positronic/positronic/opencode.example.jsonc`.
  O servidor expõe 4096 no container somente em `127.0.0.1:4196` no host,
  com TLS e senha por arquivo. Backend MCP é `direct` com `DOCKER_HOST` no
  socket Unix; a ponte tipada usa socket/token montados read-only.
- Os mounts efetivos incluem HOME, Projects, process-home e tmp do runtime,
  socket Docker, barrier e vault de Notes; CA, chaves/certificados de
  placement, senha e autoridade de deployment são referências de arquivos,
  sem registrar seus conteúdos. Preservar os caminhos e permissões efetivos
  na preparação do retorno e verificar os demais secrets por referência no
  inventário MCP antes do corte.

**Fixture preparada.** `/tmp/positronic-plan3-baseline-b6if_ciq` (0700)
contém perfis `clean` e `upgrade`, árvores de conta, HOME, projetos,
configuração, credenciais de teste e portas distintas. O perfil de upgrade
usa backup SQLite do banco sintético pristine M0 e projetos sintéticos M0;
nenhum dado operacional foi copiado. A execução direta do binário M0 nesse
perfil respondeu `healthy: true` e versão
`0.1.0-native.173d68728c14.4c2af80a291d`, depois foi encerrada. Os caminhos
em `/tmp` são temporários; as portas devem ser conferidas novamente no uso.
A árvore de conta da etapa 1 é apenas staging. O ensaio da etapa 2
usa conta temporária e um supervisor separado para injetar falhas. A fixture sintética é a referência de instalação limpa e de upgrade
sem Docker; o snapshot operacional serve à leitura/migração isolada. O backup
coordenado do estado inteiro continua sendo uma ação do corte, como previsto
na etapa 6, e não é pré-requisito para encerrar esta baseline.

**Complemento da baseline — 2026-11-18.** A busca por `build-record.json`,
`release.json` e arquivos de record nos diretórios temporários e de deployment
não encontrou o record pelo hash histórico. O commit também não está no banco
Git deste checkout. O `build.json` dentro da imagem confirma versão, commit e
source tree observados; ele não substitui o record externo nem recupera sua
procedência. Manter a imagem ativa e seu ID exato como referência, sem
reescrever o manifesto antigo. O bootcheck após a coleta continuou saudável,
com a mesma versão e os mesmos seis MCPs.

Foi criada uma cópia online pelo protocolo SQLite, incluindo WAL confirmado,
do banco operacional em
`~/.local/state/positronic/plan3-baseline-20261118/opencode-positronic-oci.db`. A cópia terminou às 22:47:40 UTC, tem 3.021.598.720 bytes,
SHA-256 `e360998daf642aa352f9d95e91f78d2e4ffa32d979929dd1619d62c6dcc4e79a`
e passou `PRAGMA quick_check`. O diretório pertence ao UID 1000, modo 0700;
o banco tem modo 0600 e está protegido por `.gitignore` local. **Contém dados
operacionais privados**: não adicionar ao Git nem conectar a serviços ou
credenciais reais. É um snapshot consistente do banco, não um snapshot
coordenado dos demais domínios, mounts, configurações e registros MCP. Ele
serve para preparar testes de leitura/migração sob isolamento; o ensaio
completo de upgrade e retorno ainda exige estado e referências de teste
coerentes, bem como o backup operacional coordenado no corte.

O harness privado `run-isolated.sh` nesse diretório usa Bubblewrap com
namespaces de usuário, PID e rede, HOME real e `/run` ocultos, raiz somente
de leitura, fixture sintética gravável e snapshot montado somente para
leitura. A prova verificou HOME e socket Docker operacionais ausentes,
snapshot não gravável e conta de fixture gravável. O acesso a namespaces
exigiu execução fora do sandbox da sessão. A etapa 2 reutilizou essa contenção para abrir uma cópia gravável,
com instalação limpa e transações exercitadas em outra fixture. A procedência externa perdida está registrada com sua limitação; a
identidade observável da imagem, o banco efetivo e a configuração de retorno
foram consolidados. A cópia coordenada e a prova de retorno pertencem às
etapas 5 e 6, quando haverá candidata e janela de corte. A etapa 1 está
concluída nesse alcance.

### 2. Produzir o release e tornar a instalação recuperável

- [x] Usar `positronic-native-build.py` com o Bun fixado pelo script, lockfile
  do monorepo e diretório de saída novo fora do checkout. Para qualificação,
  partir de fontes commitadas e limpas, com dependências instaladas pelo
  lockfile congelado antes do build. Registrar commit, digest de inputs,
  versão, arquitetura, Bun, requisitos do host e hashes do binário e dos
  arquivos empacotados. Validar o binário no Linux x64 alvo, incluindo
  requisitos de CPU/libc, bibliotecas nativas usadas pela TUI e pela busca,
  Git e ferramentas exigidas pelo perfil.
- [x] Preservar a identidade do banco no upgrade e no retorno. O canal atual
  `positronic-oci` seleciona `opencode-positronic-oci.db` no XDG da fixture
  M0. Conferir o arquivo efetivo da instalação anterior e da candidata,
  incluindo overrides e paths de bind. Se o canal mudar, conservar a
  seleção do banco existente por configuração suportada. Exercitar a
  abertura do snapshot, suas migrações e a leitura das sessões esperadas
  antes de abrir o estado operacional. Banco ausente ou inesperado em
  upgrade interrompe a ativação antes de iniciar um banco novo.
- [x] Evoluir `positronic-native-install.py` para validar pacote, paths,
  configuração, UID, permissões, autoridade, porta e requisitos do perfil
  antes de gravar estado do deployment. Preparar pacote, configuração,
  launcher, CLI e unit em staging. Identificar o pacote pelos artefatos
  completos para distinguir releases que compartilham o binário. Publicar
  atomicamente a referência do release quando possível. Serializar
  instalações concorrentes e restaurar o conjunto anterior se a ativação,
  o reload ou o start solicitado falhar. Em retry, verificar pacote, estado e
  backup antes de reutilizar um destino. Preservar a política de boot e o
  estado anteriores, incluindo unit, drop-ins e enable/linger.
- [x] Semear identidade, templates, skills e configuração inicial de forma
  idempotente em HOME vazio, com criação protegida contra redirecionamento
  de paths e arquivos parciais. Em upgrade, preservar arquivos
  personalizados, Journal OKF já configurado, credenciais e referências
  existentes. Validar a configuração no leitor real. Manter os valores
  do deployment em uma configuração por instalação, com defaults
  documentados e overrides explícitos. Atualizar skills instaladas pelo
  fluxo de preview/diff, hash esperado e backup quando aplicável.
  [Plano da skill Docker/MCP](../06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md)

**Execução da etapa 2 — 2026-11-18**

- A candidata Linux x86_64 `0.1.0-native.a8b97fba73df.60832d4b5796` saiu
  de `a8b97fba73dfa32e7633aa10a149d88d5bc9ead8`, com árvore limpa,
  Bun 1.4.2 e `bun install --frozen-lockfile`. O diretório temporário
  `/tmp/positronic-stage2-a8b97fba7` contém `release/build.json` com 24
  hashes de artefatos e `build-record.json` com todos os inputs. Digest dos
  inputs `60832d4b579681a26ce41139444254a9b788165adfdccd35dc3f37ce990f70d5`.
  SHA-256 do binário `e6bbbc5632572d284c9a42c7e7eadde4a48a72b326a73f4d19cd4d859ae1f39d`.
  Identidade do pacote `9af9df9bbe73f5534a8ccbbc0e06241e850ba81701c8b9522d2806782cf98b40`.
  SHA-256 do record `6722e747255001e541f54fe6939cb36265875a2f93201ecd1fe9f30bf58df6a3`.
- O host Linux x64 com AVX2 e glibc 2.44 executou o seed, o servidor, a
  CLI e a TUI em PTY. `readelf` identificou os maiores símbolos glibc
  requeridos pelo executável (2.17), helper de seed (2.34), OpenTUI (2.17)
  e FFF (2.30). O helper usa `libcrypto.so.3`. O ensaio abriu a TUI, fez
  busca de conteúdo via ripgrep e busca de arquivo via FFF em projeto
  Git, e verificou o mapeamento das bibliotecas OpenTUI e FFF nos
  processos. O inventário registra Python 3.11+, Git, ripgrep e as
  ferramentas do systemd. A análise estática da unit passou.
- O wrapper fixa `OPENCODE_DB` no arquivo escolhido. Após inicializar o
  banco limpo pelo leitor real, a instalação exige o mesmo caminho em
  próximos starts. No upgrade legado, o operador informa explicitamente
  o arquivo efetivo. O `positronic db path` da fixture retornou
  `runtime/data/opencode/opencode-positronic-oci.db` sob o HOME selecionado.
  O mesmo caminho relativo no HOME operacional foi confirmado na etapa 1.
  Uma cópia gravável do snapshot passou pelo caminho de abertura e
  migrações da candidata em Bubblewrap, com o original somente para
  leitura, rede isolada e HOME e sockets operacionais ocultos. A candidata
  leu os 153 IDs esperados, o `quick_check` passou e o executável extraído
  da imagem OCI ativa `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`
  leu os mesmos IDs após a candidata. Essa prova cobre o banco, e o
  ensaio de retorno operacional do deployment inteiro segue na etapa 6.
- O ensaio sintético verificou seed seguro, configuração pelo leitor
  real, recusa de symlink e de pacote adulterado, preservação de skill
  personalizada, Journal OKF, credencial e drop-in. Um pacote com binário
  idêntico e assets distintos recebeu outro ID. Falhas de reload e start
  injetadas restauraram launcher, CLI, unit, configuração e banco. O
  retry validou o pacote e criou novo backup. Banco esperado ausente
  interrompeu o ensaio antes de criar outro. Passaram também os testes de
  lock e attach. [Ensaio de instalação](../../../tests/native-install-test.py) ·
  [Uso e recuperação](../../../../docs/guides/native-broker.md#instalação-qualificada-na-etapa-2)
- O supervisor da fixture chamou o processo real e o health, simulando
  as operações systemd para injetar falhas. O systemd efetivo, boot,
  drop-ins operacionais e integração Docker/MCP pertencem às etapas 3 e
  4. Em um ensaio de diagnóstico houve aviso do OpenCode sobre a tentativa
  de obter a versão local de `@opencode-ai/plugin`; a configuração e a
  TUI seguiram operacionais. Fluxos com plugins externos ficaram fora
  deste ensaio. O deployment operacional continuou em OCI.

### 3. Consolidar servidor, supervisão e launcher

- [x] Adaptar `positronic-serve-native.py` e a unit existente ao release
  nativo. Servir em loopback autenticado por padrão, com porta e paths
  configurados, credencial privada e `serve.lock` como autoridade por HOME.
  Fazer o health exigir a versão esperada e correlacionar o listener com
  processo, unit e lock do HOME na qualificação. Tratar conexão recusada,
  timeout, falha de autenticação ou de TLS, versão divergente e erro de
  configuração com diagnóstico sanitizado e exit code não zero, sem restart
  implícito. Preservar o `--dir` padrão, paths relativos ao chamador, flags,
  passthrough da CLI e seus exit codes. A invocação interativa conecta à
  autoridade existente.
  [ADR 0051 — Identidade do processo no lock](../../decisions/0051-file-lock-process-identity.md)
- [x] Qualificar a autorização de placement para a TUI anexada ao serviço.
  Reusar o canal de operador suportado ou implementar transporte local
  equivalente com a mesma fronteira de autorização. Validar o par
  launcher/servidor real com `/project-open` e Enter no Navigator,
  incluindo negação de mutação por uma chamada HTTP com apenas Basic auth.
  Preservar autenticação, isolamento por sessão e escopo dos grants. Se
  reutilizar placement assinado, alinhar URL, TLS pinado e credenciais da TUI
  no attach e no health conforme o perfil. Restringir a entrega da credencial
  ao launcher do operador e verificar os acessos do UID do serviço.
  [Attach de placement](../../../../packages/opencode/src/cli/placement-attach.ts) ·
  [Autoridade de placement](../../../../packages/opencode/src/server/placement-authority.ts)
- [x] Validar boot sem login para a configuração de serviço escolhida,
  parada graciosa, recuperação após saída inesperada e rotina de restart
  limitada. Diferenciar falhas transitórias de preflight, como Engine em
  inicialização quando requerido, de conflitos de identidade/configuração.
  Testar em fixture saída inesperada, stop deliberado, porta ocupada e HOME
  já possuído. Verificar a recuperação de runs MCP no start/stop conforme
  o perfil e comprovar que o restart preserva inbox e histórico sem
  reexecutar inputs, provider ou tools de resultado incerto. Usar os logs
  do serviço para diagnóstico, com configuração e credenciais protegidas.
- [x] Qualificar o serviço com o UID e o ambiente de boot reais. O processo
  nativo herda o acesso desse usuário aos arquivos, rede e credenciais.
  Verificar acessos aos projetos e aos arquivos de secrets referenciados,
  permissões efetivas e ambiente de provider fora da sessão gráfica.
  Aplicar ao serviço `MemoryMax=5G` e `MemorySwapMax=0` conforme decisão de
  M3. Confirmar os limites no cgroup efetivo incluindo subprocessos, com
  orçamento separado para a TUI (referência de 1 GiB em M3) e medição dos
  MCPs nos próprios cgroups. Evidência de pressão no perfil final
  aciona a investigação do Plano 2. Exposição e attach remoto seguem F5.0.


**Resultado da etapa 3 — 2026-11-18.** Release limpa
`0.1.0-native.412f382cd4cf.0fdf00301dc8` (Bun 1.4.2), em
`/tmp/positronic-stage3-412f382cd-final/release`. SHA-256 do executável
`da1c95acf9adb2ec894276e3857f337063f7f2c03cd04c1eec362085f6578796`;
build record `34aad91068d5a09f27782f4e94432ce09da1f6e38b69a20db5cdb2a5c691288e`.

- O instalador entrega TLS autenticado em `127.0.0.1`, senha e PEMs 0600.
  Health confirma versão e relaciona o listener Linux ao PID, executável
  e identidade de boot/start do `serve.lock`. O ensaio correlacionou o
  mesmo PID ao `MainPID` e cgroup da unit. O launcher preserva attach por
  cwd do chamador, HOME padrão, flags e passthrough da CLI.
- O servidor recebeu certificado, chave TLS e chave pública de placement.
  A chave de assinatura foi entregue à TUI pelo launcher. O mesmo UID lê
  os arquivos privados da conta, portanto a entrega por processo não é
  isolamento contra outro processo do mesmo UID. A fixture em PTY usou
  Enter no Navigator e `/project-open` para alternar a sessão entre dois
  projetos Git. Basic auth sem assinatura recebeu 403 e a sessão de
  controle preservou seu diretório. O resolvedor upstream continua usando
  o diretório raiz para projetos sem Git, fora da prova desta etapa.
- Em systemd de usuário no host, porta ocupada e HOME já possuído foram
  recusados. Recusa da conexão, timeout, TLS, senha errada e versão
  divergente foram distinguidos. Após `SIGKILL`, o supervisor registrou
  uma nova partida e recuperou a autoridade. Stop deliberado liberou o
  lock sem reabrir o listener. A fixture manteve uma chamada V1 em aberto
  no provider de loopback durante o crash. O provider confirmou o uso da
  chave sintética lida por referência de arquivo e recebeu uma única
  requisição. O inbox V2 pendente e o histórico permaneceram iguais no
  SQLite. Sete testes de admissão e tools V2 e oito testes de ownership
  MCP passaram. Na preparação do teste, uma sonda anterior selecionou
  o endpoint padrão com chave e texto sintéticos e recebeu 401. A
  prova final selecionou explicitamente o provider local.
- Em boot frio da VM Arch x86_64, sem interface de rede externa, o logind
  iniciou `user@1000.service` via linger e a unit habilitada ficou saudável
  com zero sessões de login. A VM forneceu `XDG_RUNTIME_DIR` no manager
  de usuário, pois a imagem mínima não incluía a pilha PAM do host. A
  prova ficou em `/tmp/positronic-stage3-boot-fds_vg6e/serial-5.log`.
- No host, uma unit de teste no UID/GID 1000:1000, grupo Docker 966 e sem
  variáveis gráficas confirmou acesso aos projetos, ao arquivo privado de
  credenciais do provider e aos seis arquivos referenciados pelo Compose.
  No cgroup do servidor, `memory.max=5368709120` e `memory.swap.max=0`.
  A TUI ficou fora desse cgroup e registrou pico RSS de 395.876 KiB,
  abaixo da referência de 1 GiB. No Engine
  configurado, os seis MCPs operacionais estavam em cgroups distintos,
  usando 21.177.224 bytes no total no instante da leitura. No perfil
  Docker, dois runs órfãos exclusivos da fixture com CID conhecido foram
  recuperados, um antes do listen e outro no stop. O perfil standalone
  usa a mesma supervisão e dispensa a recuperação Docker no stop.

A implantação operacional segue em OCI. A qualificação do socket direto,
da ponte host e dos MCPs configurados com seus próprios secrets continua
na etapa 4. O corte e o retorno do deployment continuam na etapa 6.
[Ensaio de supervisão](../../../tests/native_supervision.py) ·
[Operação nativa](../../../../docs/guides/native-broker.md)

### 4. Integrar MCP Docker e ponte host

- [x] Para instalações com MCPs Docker, fixar o endpoint Unix e a identidade
  esperada do Engine na configuração do deployment. Configurar
  `DOCKER_HOST=unix:///…` e `POSITRONIC_MCP_DOCKER_BACKEND=direct` no agente
  quando ele usar Docker direto e a ponte tipada. Verificar CLI, acesso do
  UID, backend e Engine efetivos para o agente, o reconciliador e o executor.
  Usar o mesmo Engine e o builder previsto para jobs que o exigem. Rejeitar
  contexto/TLS conflitantes ou daemon divergente sem alterar o contexto
  global. Preservar as permissões do socket e manter os MCPs sem acesso a
  ele. [ADR 0046](../../decisions/0046-mcp-execution-ownership.md) ·
  [ADR 0055](../../decisions/0055-trusted-host-docker-access.md)
- [x] Qualificar um HOME limpo sem MCPs Docker nem registros de execução
  pendentes em host sem CLI/Engine, com build, instalação, health, TUI e
  sessão funcionando pelo caminho nativo. Tornar condicionais os requisitos
  Docker do instalador, wrapper e unit, inclusive o recovery na saída.
  Em instalação que depende de Docker, diagnosticar Engine indisponível
  e conservar a proteção contra ownership ambíguo ou cleanup pendente.
  Confirmar que um registro existente impede tratar o HOME como livre de
  dependências só porque nenhum servidor está ativado. A prontidão HTTP e
  a prontidão MCP devem ser observáveis individualmente.
- [x] Preservar imagens e autorizações, inventário, perfis, secrets por
  referência, volumes, grants e escopos Global/Local. Levar a reconciliação
  de boot ao serviço ou a um auxiliar nativo supervisionado, reaproveitando
  o fluxo de lifecycle existente. Verificar readiness antes do primeiro
  attach, handshake e chamada segura nas Locations Global/Local aplicáveis.
  Testar reconnect limitado e falha persistente em fixture, medir recursos
  durante falha e após reconexão e distinguir falha de provider, servidor MCP
  e consumo de memória. Leituras de status e eventos preservam o caráter
  observacional. Recovery valida Engine, CID, owner e Location. Preservar
  owners vivos ou ambíguos e reconciliar registros OCI pelo caminho
  suportado antes da troca de backend.
  [Consolidação de reconexão](../deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md#consolidação-desta-revisão--2026-11-16) ·
  [Recovery de execuções](../../../../packages/positronic-mcp-docker/src/execution.ts) ·
  [F6.0 — Catálogo MCP](../05-POSITRONIC_F6_0_EXECUTION_PLAN.md)
- [x] Qualificar primeiro o executor host existente com o processo nativo,
  usando socket/token privados e seleção explícita do backend Docker.
  Qualificar `runtime_capabilities`, tools e CLI de VCS,
  `runtime_policy_*` e manutenção de imagens com grants, revisões,
  credenciais, jobs e recibos. Para policy, validar entrega privada da
  autoridade ao processo servidor e verificação pelo executor, incluindo
  revisão efetivamente carregada. O launcher de policy já aceita entregar a
  chave por descritor a um processo nativo. Verificar também o acesso ao
  arquivo de origem, considerando o UID efetivo do serviço e do shell do
  agente. Preservar o escopo da autoridade e evitar a propagação da chave
  à TUI e a ferramentas. Exercitar filtragem efetiva nos runners aplicáveis
  e recuperação pelo pedido original após perda de resposta. Manter
  distinguíveis Docker direto, build e scan/SBOM
  gerenciados, autorização de imagem e promoção de servidor. Revisar a oferta
  de tools do controller OCI no nativo e manter pedidos já registrados
  recuperáveis pelo caminho suportado.
  [Launcher de policy](../../../scripts/positronic-policy-authority-launch.py) ·
  [Contrato da ponte](../../decisions/0054-oci-mcp-executor.md) ·
  [Lacunas VCS](#41-lacunas-de-diagnóstico-e-publicação-vcs)

### 4.1 Lacunas de diagnóstico e publicação VCS

- [x] Cruzar as lacunas P3/P4 com o resultado OCI de P5 e o código. Cobrir
  preflight, diagnóstico sanitizado, tools/CLI e skills com o executor
  selecionado para a instalação. Verificar a degradação sem preflight quando
  um executor legado fizer parte do deployment ou do retorno. Exercitar
  recuperação de pedido incerto com fixture ou remoto local. Preservar
  grants, recibos e credenciais. Publicação externa segue autorização própria.
  [Registro VCS e lacunas transferidas](./POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md#execução-vigente-para-o-alvo-nativo)

#### Resultado da etapa 4 em 2026-11-18

A candidata de fixture é `0.1.0-native.36b33a5874b4.d96fb328754e`, Bun
1.4.2. SHA-256 do binário
`096b626f633d572489d9dc867a510aae897f0c1a71ae7f4d8bb37a9b17a7cff9`
e do build record
`43f4262d026cdabf3962a3f182a41c756cba7c4f96af1edd7af89971c2157f54`.
Artefatos em `/tmp/positronic-stage4-36b33a587`. O deployment observado
continua OCI. O HOME de fixture e seus containers são independentes.

- **Engine e perfis.** O servidor, o reconciliador supervisionado e o
  executor resolveram `unix:///var/run/docker.sock`, Engine
  `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`. O builder `default` executava
  com driver `docker`. Contexto/TLS conflitantes e ID divergente deram
  saída 78. O socket ausente deu 75. Nenhum MCP montou o socket.
  `native-install-test.py --supervision --without-docker` provou instalação,
  health, TUI e sessão com Docker fora de `PATH` e endpoint ausente.
  O guest da etapa 3 fornece a prova complementar de boot sem Engine
  instalado. `native-attach-test.py` provou a recusa de execução pendente
  sem registro de servidor ativo.
- **MCP observado.** Três conexões Docker em dois contextos responderam ao
  handshake antes do attach. O MCP Local só foi oferecido no projeto e
  `weather_get_status` retornou no Global e no Local em sessões do release
  instalado com provider sintético. Um mount ausente manteve a prontidão em
  `degraded`, com HTTP saudável. O boot limitou as tentativas por servidor e
  Location. Restaurar o mount e usar o comando tipado deixou ambos os
  contextos prontos. Uma leitura de prontidão preservou os CIDs.
  O cgroup do serviço usou 412 MiB durante a falha e 450 MiB após o
  reconnect, com picos acumulados de 731 e 850 MiB antes das chamadas ao
  provider. Os três MCPs prontos ficaram entre 51 e 55 MiB cada. As
  medições são pontuais. A prova de ownership e cleanup reutiliza a etapa 3
  e os testes de recuperação direta. Registros OCI exigem o reconciliador
  OCI antes do corte real.
- **Ponte e VCS.** A fixture usou o próprio binário de executor do deployment
  atual, em novo processo, com socket, token e policies exclusivos.
  `mcp vcs capabilities` anunciou `status`, `publish`, `dry-run` e
  `preflight`. O servidor instalado executou `runtime_capabilities`.
  Em checkout, os testes de integração do runtime exercitaram executor real,
  CAS em Git local, recibos, recovery após resposta perdida e jobs de imagem
  existentes. VCS verificou target imutável, dois bloqueios no preflight,
  revalidação, grants, diagnóstico sanitizado e consulta do pedido original.
  O executor de implantação e retorno já suporta preflight; a arquitetura
  mantém dry-run com diagnóstico quando o preflight estiver indisponível.
  A evidência de timeout e truncamento cobre a classificação no adaptador.
  O seed verificou as skills atuais de VCS e policy e o upgrade preserva
  a cópia customizada. A prova de P5 do OCI segue válida para seu ambiente.
  Nenhuma publicação externa foi usada.
- **Autoridade e controller.** O launcher entrega a autoridade de policy ao
  servidor por descritor, consumido antes da inicialização de ferramentas.
  Com UID compartilhado, o shell pode ler a chave de origem se souber seu
  caminho. A chave é opcional e permanece fora do HOME Positronic e da
  árvore de projetos. A sessão instalada recebeu `permission-denied`
  com uma cápsula inválida. Com projeto registrado, `runtime_policy_get`
  confirmou assinatura aceita pelo executor e `loadedRevision` igual a
  `persistedRevision` no estado `applied`. As suítes de policy cobriram CAS,
  refresh e recuperação pelo pedido original nos runners. As definições de deployment permanecem no
  catálogo, mas sem autoridade de deployment OCI no perfil nativo suas
  chamadas retornam `deployment-unavailable`. Pedidos anteriores continuam
  pelo ledger e pela [recuperação P6](../../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md).
  O caminho de build gerenciado continua separado de scan/SBOM,
  autorização e promoção. O ensaio instalado não refez build e scan de
  imagens operacionais.
- **Checks.** 92 testes passaram nas suítes focadas de executor, backend,
  ownership, maintenance, VCS, diagnóstico, runtime tools legado/V2, CLI,
  policy e seed. O launcher passou 10 testes Python. A prova instalada
  sem Docker no PATH terminou com pico da TUI de 392736 kB. A verificação
  da candidata de corte com configuração representativa segue na etapa 5.

### 5. Qualificar a candidata e preparar retorno

#### Resultado da etapa 5 em 2026-11-18

A candidata verificável é
`0.1.0-native.d08d347e4f2a.f6e043024e1e`, construída de
`d08d347e4f2a7766f36610e03646ee010723419c` com Bun 1.4.2. O binário tem
SHA-256 `4a9c639b88e187eab520a3f9a1b24ae6697af8bd646671ece218c4141d5454ee`;
o build record tem SHA-256
`2400b7dd8630dbbac420a04278a21025da4877fdf36955fb59e33a7cfabf86f2`.
Os artefatos permanecem em `/tmp/positronic-stage5-d08d347e4f2a`.

- **Histórico V2.** A sincronização só conclui após validar ambas as projeções.
  Falha V2 conserva a janela confirmada e deixa o retry refazer a leitura. O
  adaptador recupera texto de usuário, texto e reasoning de assistente, e
  `session.first` segue o cursor V2 para a página anterior, trocando a janela
  limitada de 100 mensagens. Dez testes de sync e `bun typecheck` em
  `packages/tui` passaram.
- **Instalação e fluxos.** `native-install-test.py` passou com seed limpo,
  TUI/PTY, busca, upgrade, falhas injetadas de reload/start, restauração e
  retry. A variante supervisionada sem Docker passou no systemd do usuário,
  com launcher instalado, TUI em PTY, Navigator/Enter, `/project-open`,
  isolamento de sessão, crash/restart e stop. A TUI atingiu VmHWM de 394716
  kB. Attach (10) e lock também passaram.
- **Memória e MCP.** A fixture Docker abriu Global e Local, executou chamadas
  seguras, degradou com mount ausente e voltou a `ready` por reconnect. Os
  três MCPs usaram 52,75--52,94 MiB cada. O cgroup do serviço mediu
  427700224 bytes antes e 453255168 depois do reconnect; seus picos foram
  755261440 e 828436480 bytes. Não houve OOM ou crescimento sustentado na
  atividade, attach/detach e reconexão desta fixture.
- **Retorno.** Em Bubblewrap, sem rede, HOME real ou `/run` do operador, a
  candidata leu as 153 sessões da cópia SQLite e `quick_check` retornou `ok`.
  O executável OCI retido `0.1.0-dev.bd0fc500bba6` leu a mesma cópia depois da
  candidata. Uma escrita efêmera pela candidata foi aceita e o binário OCI
  continuou lendo a base. A prova cobre o banco; o backup coordenado completo
  continua obrigatório na etapa 6.

- [x] Antes de congelar a candidata, corrigir o caminho residual da 0039.
  Preservar histórico já confirmado e permitir retry quando a leitura V2
  falhar. Permitir navegar além da janela inicial pelos cursores das
  projeções, mantendo ordem, deduplicação e limite de cache conforme E2.
  Verificar as regressões focadas antes da prova pela TUI instalada.
- [x] Instalar a candidata verificável em fixture, cobrindo instalação limpa,
  upgrade, retry após falha parcial e os perfis aplicáveis com e sem Docker.
  Executar a TUI pelo launcher instalado com provider determinístico e
  estado isolado. Usar os fluxos abaixo para suprir as lacunas de E7 e
  repetir na release operacional somente a verificação instalada pertinente.

  | Issues | Verificação na TUI da candidata |
  | --- | --- |
  | [0035](../../issues/closed/0035-project-slash-flows-run-without-authoritative-registry-tools.md) e [0036](../../issues/closed/0036-project-commands-and-operational-containers-fail-after-issue-0035.md) | Digitar `/projects-list` e `/project-open` no Prompt real. Conferir listagem do registry, rejeição de argumentos inválidos, abertura pela identidade do operador e erro acionável quando o destino ou serviço estiver indisponível. |
  | [0038](../../issues/closed/0038-projects-navigator-operator-open-misleading-on-fresh-home.md) | Abrir Home sem destino com seleção global anterior, inspecionar e usar Enter. Confirmar destino, placement e efeito global autorizado, inclusive após reabrir a TUI e com outra sessão em projeto diferente. |
  | [0039](../../issues/closed/0039-session-list-v2-history-and-titles.md) | Reabrir pelo `/sessions` sessões V2, V1 e mistas. Conferir página anterior além das primeiras 100 mensagens, retry após falha isolada da consulta V2, título local e persistência de rename manual. Usar sessões de teste e o endpoint real e reusar a cobertura de E6 para os casos equivalentes. |
  | [0040](../../issues/closed/0040-new-session-reuses-previous-home-session.md) | Enviar prompts em ciclos de `/new` e `/clear`, com troca de modelo e destino nos cenários de E1. Correlacionar IDs, placement, inputs e histórico, inclusive após reabrir. Exercitar resposta incerta e retry em fixture, com identidade estável para o mesmo pedido. |
- [x] Medir o delta de memória no artefato e cgroup finais com MCP ativo
  quando previsto. Reutilizar a coleta e os cenários de M3. Incluir árvore e
  histórico representativos, ciclos de atividade, attach/detach, repouso e
  reconexão pertinente. Registrar pressão/OOM, pico, patamar e tendência
  após os ciclos, com TUI e MCPs contabilizados separadamente. Avançar
  quando houver margem e nenhuma evidência de crescimento sustentado sob
  carga representativa. Estender a observação ou retomar M2 diante de
  tendência inconclusiva ou pressão observada.
- [x] Ensaiar o retorno OCI em fixture a partir de backup consistente,
  incluindo SQLite/WAL, artefatos de deployment e estado dos serviços
  auxiliares. Testar também a release anterior sobre a cópia com escritas
  feitas pela candidata. Se houver incompatibilidade, demonstrar restore e
  delimitar as escritas posteriores que seriam perdidas. Verificar versão,
  TUI, sessões, MCP e ownership no retorno. Se a imagem ou outro artefato de
  retorno estiver indisponível, obter e qualificar o substituto antes do corte.

### 6. Executar a transição autorizada e documentar operação

#### Resultado da etapa 6 em 2026-11-18 — retorno preventivo

A janela autorizada foi executada no host `omarchy-main`. A autoridade OCI
`0.1.0-dev.bd0fc500bba6` foi drenada: não havia `session_input` com
`promoted_seq` nulo, controller/barreira estavam livres e não havia writer do
backend MCP. A unit OCI foi desabilitada e parada, mantendo o executor tipado
ativo. Antes da instalação, foram preservados em diretório privado o backup
SQLite consistente (SHA-256 `2e3322f32b4af57fec16edadac2dbd6ba8f2bd6a5e2bdd869abcd48595b1fbfd),
o arquivo de retorno de units, launcher, Compose, executor, policy e controller
(SHA-256 `eeb18dba40ac1df175b16493d22b24fdc3c3b74bf8ac0a0b572b6d7a6b0faa0f`)
e a imagem OCI `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`.
O arquivo exclui somente sockets Unix transitórios e caches descartáveis.

A instalação transacional da candidata `0.1.0-native.d08d347e4f2a.f6e043024e1e`
selecionou explicitamente o banco existente, Engine, executor e chave de policy.
A unit nativa iniciou saudável, serviu em `127.0.0.1:4096`, preservou 153 sessões
e os seis MCPs em `ready`; a TUI abriu em PTY e leu sessão preservada sem enviar
prompt. VCS, policy e manutenção responderam; `Linger=yes` está configurado.

Após o attach, o cgroup nativo alcançou `MemoryPeak=5368709120` (5 GiB, igual ao
`MemoryMax`) e permaneceu em `MemoryCurrent=5183217664` bytes. Não houve OOM nem
warning no journal, mas este patamar é pressão persistente e acionou o retorno.
A unit nativa foi parada/desabilitada. O banco passou de 153 sessões/22233 mensagens
para 153/22235; as duas mensagens pós-corte foram preservadas, sem restaurar SQLite.
Foram restaurados somente launcher, units e artefatos OCI. Docker e executor voltaram
enabled/active; nativo ficou disabled/inactive; bootcheck OCI, seis MCPs e
`integrity_check` retornaram saudáveis.

**Conclusão:** a transição nativa não está aprovada e este plano não é fechado.
Diagnosticar e corrigir o crescimento instalado é pré-requisito de nova janela;
imagem OCI, backup e artefatos antigos permanecem como recuperação.

#### Reteste após limpeza do temporário — 2026-11-18

Bill autorizou nova tentativa de migração, teste do launcher e remoção dos
containers/imagens OCI obsoletos. Antes do corte, o banco selecionado passou
`quick_check`, não havia `session_input` pendente, os processos VCS recentes
estavam em estado terminal `succeeded` e não havia TUI local. A imagem OCI
`sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`
e o backup transacional do instalador foram preservados.

A candidata instalada `0.1.0-native.d08d347e4f2a.f6e043024e1e` iniciou no
mesmo HOME e banco, com unit habilitada e `Linger=yes`. A composição OCI foi
parada, removendo os containers `positronic-agent-server-1` e
`positronic-mcp-reconciler-1`; os seis containers MCP separados continuaram
ativos e foram adquiridos pela candidata. `positronic --version` retornou a
versão nativa e `positronic` abriu a TUI, que mostrou os seis MCPs prontos.

O cgroup começou em aproximadamente 0,64 GB (0,60 GiB). Durante a abertura da TUI,
subiu para 3,15 GB (2,94 GiB) em cerca de um minuto. Depois de fechar a TUI sem enviar
prompt, continuou crescendo: `MemoryCurrent=5.110.382.592` bytes e
`MemoryPeak=5.368.709.120` bytes, igual ao `MemoryMax=5G`. Não houve OOM nem
restart, mas a pressão repetiu o limite da primeira tentativa; portanto o
retorno preventivo foi executado conforme o critério da etapa 6. A unit nativa
foi parada/desabilitada, launcher e CLI OCI foram restaurados do backup
transacional, e a composição Docker foi reativada. O SQLite não foi revertido:
os writes posteriores ao corte foram preservados.

O operador não digitou prompt durante o attach, mas o log registrou uma
execução da sessão interna de heartbeat e uma chamada ao provider nesse
intervalo. A linha `session` identifica o título global de heartbeat, e não
havia `session_input` pendente. A coincidência temporal impede atribuir o pico
somente ao attach; a próxima investigação deve separar o heartbeat agendado
do bootstrap/TUI. Nenhum conteúdo de conversa foi consultado ou repetido.

O bootcheck final confirmou `0.1.0-dev.bd0fc500bba6` e os seis MCPs em
`ready`; OCI está ativo/habilitado e o nativo inativo/desabilitado. O comando
`positronic` voltou a reportar a versão OCI. A auditoria local encontrou a
imagem do agente OCI ainda em uso como retorno, sem outra imagem de agente
Positronic sem referência. As imagens `positronic-build/*` são imagens de
MCP Notes e Khan Calendar usadas pelos containers ativos; não são builds do
agente obsoletos. Nenhuma imagem foi removida. A remoção dos containers foi
revertida junto com o corte, e a limpeza das imagens fica pendente até a
qualificação nativa superar a pressão de memória observada.

#### Auditoria do HOME após os ciclos de refatoração em 2026-11-18

A autoridade continuava sendo o OCI `0.1.0-dev.bd0fc500bba6`, com servidor e
executor habilitados/ativos e a unit nativa desabilitada/inativa. O HOME
observado foi `/home/bill/.positronic`; o banco selecionado pelo servidor era
`runtime/data/opencode/opencode-positronic-oci.db`. O projeto ativo existia,
as 22 chaves de `journals` correspondiam às 22 de `journal-state`, os JSONs
funcionais eram válidos e não havia link quebrado fora do temporário. O
`quick_check` passou no banco OpenCode ativo, schedules, heartbeats, Memory,
índice global do Journal e outbox; o banco ativo não tinha violações de chave
estrangeira nem `session_input` pendente.

O HOME ocupava aproximadamente 65 GiB lógicos. Destes, 47 GiB estavam em
`runtime/tmp`, com 6.690 entradas imediatas acumuladas desde setembro. O
inventário incluía 4.582 fixtures `nanobot-weixin-test-*`, 464 fixtures de MCP
gerenciado e 44 GiB sob `tmp/opencode`, principalmente checkouts de auditoria,
ambientes Python e caches/relatórios Trivy. Nenhum arquivo desse temporário
estava aberto pelo servidor ou reconciliador, não havia TUI ativa nem processo
de provider/tool, e o controller estava inativo. Servidor e executor foram
parados, somente o conteúdo de `runtime/tmp` foi removido com a imagem OCI
retida e os serviços foram reativados. Também foram removidos os arquivos
legados vazios `runtime/schedules.sqlite` e `schedules.db`; o store vigente
continua em `schedules/schedules.sqlite`.

Após a correção, a árvore caiu para aproximadamente 18 GiB lógicos. O Btrfs
usa compressão zstd e não havia arquivo apagado ainda aberto, portanto a
variação física de `df` é menor que a redução lógica. O bootcheck suportado
confirmou a versão OCI e os seis MCPs ativados em `ready`; os seis registros de
ownership ficaram `acquired`, em um Engine e uma instância. Servidor e executor
voltaram ativos, o servidor mediu 498 MiB e o reconciliador 11,91 MiB na amostra
pós-start, sem warning no journal. Os bancos permaneceram íntegros e as duas
mensagens acrescentadas no restart pertenciam ao heartbeat global interno.

Não foram removidos caches reconstruíveis ainda úteis (7,2 GiB), o audit log
append-only (3.433.210 linhas/709.987.307 bytes), backups, dados MCP ou bancos
com conteúdo. O `opencode-local.db` inativo tem 6.703.673.344 bytes, 111
sessões e `quick_check=ok`; ele permanece como estado histórico, separado do
banco OCI selecionado. O `opencode.db` antigo e o backup `schedules.pre-f302-*`
também foram preservados.

Na amostra anterior à manutenção, o banco OCI ativo tinha 450.027 eventos. A
tabela `event` ocupava
2.508.263.424 bytes; 341.212 eventos `message.part.updated.1` somam
2.095.418.328 caracteres de JSON, e um agregado sozinho soma 616.120.569
caracteres. Não há corrupção demonstrada e não foi feita compactação destrutiva:
o log durável e suas projeções exigem contrato próprio de retenção/migração. O
volume é uma incompatibilidade prática a considerar no diagnóstico da 0037 e
em qualquer caminho que materialize históricos extensos, mas esta auditoria
não atribui a ele, isoladamente, os 5 GiB observados no corte. A remediação de
memória e a prova instalada continuam sendo o bloqueio para nova transição.

#### Correção do launcher após remoção do OCI — 2026-11-19

Após a decisão de Bill de manter somente a release nativa no ambiente de
teste, `positronic` ainda apontava para o launcher Docker da implantação
`real-93f40474252a`. Como a imagem OCI havia sido removida, a inspeção de
`sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`
falhava antes do attach. A unit Docker do agente estava inativa/desabilitada;
`positronic-docker-executor.service` permaneceu ativo para os MCPs.

A unit nativa já estava habilitada, mas não iniciava porque
`runtime/serve.lock/owner.json` identificava PID 7 no host
`positronic-real-candidate`, incompatível com o host atual. PID 7 não existia
no host e a unit nativa estava parada. O registro foi preservado por rename em
`runtime/serve.lock.stale-positronic-real-candidate-20261119`; o instalador
suportado reinstalou a mesma release
`0.1.0-native.d08d347e4f2a.f6e043024e1e`, atualizou o launcher/CLI e iniciou a
unit, mantendo HOME, projeto, configuração, banco, perfil Docker e opt-in
Journal existentes.

Verificação no host: `positronic --version` retornou a versão nativa, health
autenticado retornou `healthy: true` para o PID 63271, a unit nativa ficou
ativa/habilitada e `positronic-docker.service` inativa/desabilitada. Os
containers MCP existentes foram preservados. A readiness nativa ficou
`degraded`: agentmail, deep-research, weather e osm `ready`; notes e
khan-calendar `not-started`. Bill abriu a TUI, mas os testes de chat falharam;
a [Issue 0041](../../issues/closed/0041-native-tui-chat-provider-requests-fail.md)
registra a investigação. Isso não demonstra estabilidade de memória sob uso.

#### Boot com falha de preflight e linha de base de memória — 2026-11-19/20

Após o reboot das 22:37, a unit nativa subiu `failed` com `status=78` e
permaneceu assim até um `restart` explícito. A cronologia sustenta uma
provável corrida de prontidão: `positronic-broker-native.service` iniciou às
22:38:06 e exige o socket privado do executor, criado às 22:38:10 pela
`positronic-docker-executor.service`. A exceção específica não foi capturada
naquele boot. A unit usa `RestartPreventExitStatus=78` e não retentou.
Em verificação posterior, com o socket disponível, o preflight alcançou
o `execve`. **Pendência do Plano 3:** assegurar a prontidão do socket no
perfil que exige o executor, sem torná-lo dependência do perfil sem Docker.

**Resolvida em 2026-11-22.** No boot das 18:34 a unit nativa saiu com
`status=78` antes de o executor criar o socket (18:34:47) e, por
`RestartPreventExitStatus=78`, ficou parada; `positronic` respondia
`loopback connection refused`. O preflight de `serve` agora espera até 25 s
pelo socket privado e, se ele continuar ausente, termina com `status=75`
para o systemd tentar de novo. Socket existente que não seja privado
continua `status=78`. O perfil `standalone` não espera esse socket. A mesma
correção está no launcher da release instalada
`0.1.0-native.c0567c0734ca.34a13d608df1`. O próximo boot real ainda não foi
executado.

Com a autoridade restaurada (`restart` às 23:10:57, `MainPID` 64008,
`NRestarts`=0, health saudável, MCPs em `degraded` com `notes` e
`khan-calendar` `not-started`), a medição do consumo de memória instalado
correu no [Plano 2, §8](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md).
Achado principal: o cgroup do servidor carregou cerca de **3.240 MiB de
`file` antes de qualquer TUI**, com `anon` em ~640 MiB, e parte de `file`
recuou em repouso. O volume do SQLite justifica investigá-lo, mas não
atribui o cache ao banco, nem caracteriza por si só o corte de 18/11.

**Abertura da TUI reproduziu o contato com o limite.** Com uma TUI anexada
e um turno de prompt bem-sucedido, o cgroup passou de 3.136 para
**5.120 MiB** em ~20 s, com `memory.peak` = `memory.max` + 4.096 bytes,
`memory.events.max` = 1.582, `oom`=0 e `oom_kill`=0. `file` dominou o
aumento. A árvore da Location é candidata à poda, mas os contadores
cumulativos por thread não identificam a origem do pico nem explicam o
OOM de 17/11. O [Plano 2, §8](./02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md)
preserva as medições. A remediação no código e a medição sem MCPs estão
no [Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md); este plano
qualifica a candidata na instalação e no perfil operacional aplicável.
Na etapa 6, reusar os resultados da Fase 15 do Plano 8 para cargas
equivalentes e observar os tetos e a retenção durante o uso prolongado
da instalação. Confirmar na release instalada apenas as lacunas de TUI
aplicáveis ao perfil operacional; não repetir a rodada em fixture.

#### Diagnóstico preliminar do chat na TUI nativa — 2026-11-19

Bill abriu a TUI pelo launcher nativo e relatou que o chat não respondia. A
unit permaneceu ativa e health autenticado saudável para a release
`0.1.0-native.d08d347e4f2a.f6e043024e1e`. A sessão recente `ping`
(`ses_238eadb86fd946e28ae6c54742f0dbc1`) foi admitida e promovida duas vezes
no inbox V2; ambas as mensagens terminaram sem tokens ou custo. O log registra
`ModelUnavailableError` para `openai/gpt-6-luna` nas duas tentativas. Nenhum
prompt foi reemitido durante este diagnóstico.

O runtime lista credenciais OAuth OpenAI e API MiniMax, e a CLI inclui
`openai/gpt-6-luna` no inventário de modelos; isso não prova que o modelo seja
utilizável pelo endpoint/autorização atuais. `api.openai.com` resolve no host,
mas `api.minimax.io` não resolveu na consulta. No mesmo intervalo, a sessão
interna de heartbeat tentou MiniMax e falhou com `getaddrinfo ETIMEOUT`.
Portanto, o erro do chat está no caminho de resolução/disponibilidade do
modelo configurado; o fallback/heartbeat também é afetado por DNS do MiniMax.
A causa específica da indisponibilidade OpenAI ainda requer validação
direcionada de modelo/autorização, sem chamada de provider neste lote.

Readiness MCP continuou degradada, com quatro servidores `ready` e
`khan-calendar`/`notes` `not-started`; isso pode afetar tools, mas não explica
o erro de resolução do modelo antes da geração. O cgroup marcou
4.773.016.576 bytes de `memory.current` de 5 GiB (`memory.peak`
4.865.347.584); `memory.events` não registrou `oom`/`oom_kill`, e PSI de 10 s
estava em zero. A pressão de memória é um risco operacional paralelo, sem
evidência de que tenha causado estas falhas de modelo. Nenhum serviço,
configuração, sessão ou MCP foi alterado nesta rodada.

#### Rodada ampliada e verificação de rede do chat — 2026-11-19

A TUI permaneceu ativa e conectada ao servidor local `127.0.0.1:4096`. No
banco, as três mensagens de assistente da sessão de teste mais recente foram
registradas como `minimax/MiniMax-M3`; nenhuma mensagem recente foi marcada
como Moonshot ou Kimi. A sessão OpenAI anterior foi registrada como
`openai/gpt-6-luna` e falhou em resolução local do modelo. Esses dados não
confirmam que a TUI enviou a troca para os outros providers relatados por
Bill; a possibilidade de divergência entre seleção visível e provider
persistido permanece aberta.

GETs sem autenticação aos endpoints MiniMax, Moonshot e Kimi completaram DNS,
TCP e TLS e retornaram HTTP 401 esperado sem credencial. Isso demonstra
alcance de rede do host no momento da consulta, mas não valida as chaves nem o
transporte usado pelo processo nativo. O timeout DNS anterior de
`api.minimax.io` foi uma observação temporal, não evidência de indisponibilidade
contínua. O mapeamento de erro em
`packages/llm/src/route/executor.ts` transforma causas que não reconhece como
`HttpClientError` em `HTTP transport failed`, sem expor a causa original no
log; a causa do erro MiniMax segue indeterminada. A [Issue 0041](../../issues/closed/0041-native-tui-chat-provider-requests-fail.md)
consolida a evidência, a auditoria do HOME e os critérios de resolução. A
correção e a validação instalada do chat seguem como prioridade máxima no
[Plano 7](./07-POSITRONIC_ISSUE_0041_NATIVE_TUI_CHAT_PLAN.md).

#### Atualização da candidata do chat — 2026-11-19

O Plano 7 instalou a release nativa `0.1.0-native.5bf0d8810f14.dc9b3b0bb8c1`
para qualificar a persistência de troca de modelo. A ativação preservou HOME,
banco, sessões, perfil Docker e readiness MCP; health autenticado permaneceu
saudável. A nova TUI admitiu e promoveu o input com o modelo OpenAI escolhido,
mas não alcançou executor, provider ou renderização. A qualificação de chat
permanece bloqueada pela causa anterior à execução, registrada na Issue 0041
e no Plano 7 E5; não repetir providers até classificá-la. O cgroup voltou a
tocar o limite de 5 GiB sem OOM, risco paralelo da Issue 0037, sem atribuição
causal à mudança de TUI.

- [x] Identificar a release de retorno, configuração e janela de mudança.
  Suspender novas admissões e reconciliar drenos V1 e V2, entradas pendentes,
  jobs, leases, pedidos do controller e barreiras. Resolver ou preservar
  efeitos pendentes pelo fluxo que os admitiu. Parar a autoridade OCI e os
  auxiliares que escrevem no HOME ou reconciliam MCPs para ela, impedindo
  reativação automática durante o corte. Manter o executor necessário aos
  contratos tipados e verificar que não há jobs escrevendo no estado a copiar.
  Confirmar liberação do HOME e dos recursos do agente e criar backup
  consistente antes de abrir o estado com o serviço nativo.
  [Recuperação da instalação OCI, quando aplicável](../../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md)
- [x] Ativar o release verificado, abrir uma nova TUI e conferir versão,
  unit, HOME/SQLite, Engine, sessões, projetos e readiness MCP contra a
  baseline. Verificar os fluxos instalados de E5/E7 com dados de teste
  isolados e conferir leitura do estado preservado. Exercitar o uso
  representativo incluindo Journal, memória, tools VCS/policy/manutenção
  e MCP conforme o perfil, reutilizando as provas de conformidade válidas.
  Verificar o boot sem login quando configurado. Registrar comportamento
  sob carga real e após sair da TUI com observação proporcional à tendência
  e ao risco residual de M3. Perda de integridade, falha de prontidão,
  pressão persistente/OOM ou regressão bloqueante aciona o procedimento de
  retorno ensaiado, respeitando o estado escrito após o corte.
- [x] Atualizar instruções de instalação, upgrade, diagnóstico e retorno
  com o procedimento qualificado. Inventariar consumidores de Compose,
  empacotamento OCI, reconciliador e controller antigos e registrar as
  condições para sua retirada. A retirada depende do fim de seus usos e
  da janela de recuperação. Usar o resultado para a revisão posterior da
  IaC do agente. [Guia do serviço nativo](../../../../docs/guides/native-broker.md)

#### Atualização da release nativa — 2026-11-21

O comando `positronic` do terminal passou a servir a release
`0.1.0-native.cb95b292f2cb.cfd80a298154` (commit `cb95b292f2`, árvore
limpa, Bun 1.4.2, lockfile `bf908800…`), construída em
`~/.local/state/positronic/builds/native-20261121T234001Z` e instalada
pelo procedimento de release nativa. A release anterior
(`0.1.0-native.35115026bcf3.d07e68e02eff`, commit `35115026bc`) foi
preservada em `~/.local/share/positronic/native/dd4b8758…`, com backup de
configuração, unit, wrappers e banco em
`~/.local/state/positronic/backups/native-6hkjh64c`.

O instalador preservou HOME, projetos, banco SQLite, porta 4096, perfil
Docker, Engine `3ff6ad9a-…`, ponte e chave de política, e a opted-in de
Journal (`POSITRONIC_JOURNAL_OKF=1`, via `--journal-okf`). A verificação
pós-instalação: health responde `healthy` com a nova versão e PID novo;
readiness MCP idêntico à baseline (`degraded`, os mesmos `khan-calendar`
e `notes` `not-started`, quatro `ready`); Engine inalterado; a TUI aberta
por `positronic` em PTY renderizou a nova versão, o seletor de modelo e o
indicador de 4 MCPs, sem processo residual. O `degraded` de readiness é
estado pré-existente da baseline, não regressão.

**Limite relevante.** O delta entre a release anterior e esta são as
correções `dda1a91432` (bound de assinantes de evento por bytes de
payload) e `377db37e5e` (bound do stream global legado e recuperação de
estado V1), ambas posteriores à candidata qualificada na Fase 15 do
[Plano 8](./08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md) — a candidata
medida na 15.4 é byte a byte igual à release anterior. A série de memória
da Fase 15 **não** qualifica esta release; a re-medição fica pendente
neste plano, junto com a origem do excesso de `file` já delimitada pela
15.5.

#### Diagnóstico da issue 0042

A instalação de `0.1.0-native.cb95b292f2cb.cfd80a298154` passou nos checks
iniciais de health, MCP e abertura do TUI. O primeiro chat ficou em branco,
o que motivou o rollback para `0.1.0-native.35115026bcf3.d07e68e02eff`.
O bisect e o retorno operacional estão registrados na
[issue 0042](../../issues/closed/0042-native-tui-first-chat-turn-does-not-render-after-event-stream-rework.md).

A fixture com provedor simulado confirmou uma corrida na sincronização da
lista de sessões, introduzida em `4b5e218155`. Após hidratar a sessão por ID,
[a rota chama `sync.session.load()`](../../../../packages/tui/src/routes/session/index.tsx#L313).
[`loadSessionList()`](../../../../packages/tui/src/context/sync.tsx#L419) reaplica
a lista em cache, capturada na Home antes de a sessão existir.
[`applySessionList()`](../../../../packages/tui/src/context/sync.tsx#L348)
preserva entradas com revisão posterior à captura. Com a candidata,
a hidratação já tinha inserido a sessão, e nenhuma revisão tinha sido
registrada para ela. O cache vazio substituiu `store.session`.
O evento `session.next.title.updated` chegou ao store depois da remoção
e só atualiza uma entrada existente.
[`<Show when={session()}>`](../../../../packages/tui/src/routes/session/index.tsx#L1183)
ocultou o chat enquanto os eventos de texto continuavam preenchendo o store
de mensagens. Ao reabrir, a hidratação leu o turno completo do servidor
e a lista nova já continha a sessão.

Na candidata, a rota observou a sessão aos 1.446 ms após `server.connected`,
aplicou o cache aos 1.454 ms e perdeu a sessão aos 1.456 ms. O título foi
aplicado aos 1.474 ms e o primeiro delta aos 1.509 ms, com a sessão
ausente na rota. O mesmo processo aplicou `text.ended` e continuou
recebendo heartbeats. O iterador só terminou após o abort de encerramento
da primeira TUI. No controle com o servidor anterior, o título marcou a
revisão 47 ms antes da reaplicação do cache, preservando a sessão.

A contraprova usou o mesmo servidor da candidata e uma variante temporária
da TUI que marcou a revisão ao hidratar a sessão. O título ainda chegou
depois do cache, a sessão permaneceu visível e a fixture passou inteira,
incluindo os marcadores parcial e final de Alpha no primeiro processo.
O controle anterior também passou com a mesma TUI instrumentada e a
proteção desligada. Os códigos de saída foram 1 na candidata, 0 no
controle e 0 na contraprova. A instrumentação foi compilada com Bun 1.4.2 em
cópia isolada. Os logs `issue0042-tui.log`, `issue0042-proxy.log` e o
`result.json` de cada rodada estão sob `/tmp/positronic-0042.aKzfS1`,
nos diretórios de fixture `aqv5_kob` (candidata), `hbwpj339` (controle) e
`ii5d00xs` (contraprova), todos com prefixo
`positronic-native-tui-chat-`.

A reescrita SSE em `377db37e5e` é o gatilho identificado pelo bisect. A
instrumentação identifica a ordem de aplicação no cliente. A origem da
diferença de temporização no transporte continua em aberto. A correção
da TUI e os checks de confirmação seguem no
[Plano 9](./09-POSITRONIC_ISSUE_0042_NATIVE_TUI_FIRST_TURN_PLAN.md).

## Verificação e encerramento

Reusar [testes de attach](../../../tests/native-attach-test.py),
[smoke PTY/MCP](../../../tests/native-attach-smoke.py),
[testes de lock](../../../tests/native-lock-test.py) e
[testes de seed](../../../tests/seed_test.py) conforme o delta. Os testes de
attach cobrem argumentos, preflight e restauração de configuração/launcher
em fixture, e o smoke usa PTY e Docker. Completar a prova do instalador,
da unit e dos fluxos reais nas etapas 3–5. O
[smoke histórico de configuração de Memory](../../../tests/native-smoke.py)
usa o artefato OCI extraído. Exercitar o contrato de configuração pelo
artefato nativo e usar M3 como referência de consumo de memória. Usar os
testes existentes de [execução MCP](../../../../packages/positronic-mcp-docker/test/execution.test.ts),
[backend](../../../../packages/positronic-mcp-docker/test/backend.test.ts),
[lifecycle no servidor](../../../../packages/opencode/test/mcp/lifecycle.test.ts)
e [isolamento por Location](../../../../packages/opencode/test/mcp/location-tools-managed.test.ts).
Executar testes e `bun typecheck` nos pacotes afetados. Para mudanças em
fontes incorporadas, seguir o catálogo de patches e a ADR da família
aplicável. [Instruções do monorepo](../../../AGENTS.md)

Registrar neste plano os resultados relevantes com identidade do artefato,
perfil e alcance da evidência. A qualificação local termina com a candidata
verificada em instalação isolada, incluindo supervisão, fluxos de operador,
MCP/ponte conforme o perfil, memória e retorno. A transição termina com a
verificação do release efetivamente instalado e da autoridade nativa após o
corte autorizado. Referenciar a evidência instalada nas issues 0035/0036 e
0038–0040 para resolver os critérios demonstrados. Para a 0037, registrar
launcher, recuperação e estabilidade instalada pelos critérios aplicáveis.
Manter abertos os critérios causais ou de correção de memória que ainda
careçam de evidência. F5.0 e F6.0 mantêm suas entregas próprias.
