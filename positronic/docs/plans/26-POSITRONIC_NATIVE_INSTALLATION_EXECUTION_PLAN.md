# Plano 26 — Instalação guiada do Positronic na máquina do usuário

**Aberto.** Preparar e qualificar a distribuição pública da CLI e da TUI
nativas para Linux x86-64, macOS Apple Silicon e Windows x64. A pessoa chega
pelo botão Download da página do produto, copia o comando da sua plataforma
e instala uma versão explícita pelo terminal. O pacote e o script guiado
são assets da mesma release no GitHub Releases.
[Plano 01 da IaC](../../../../positronic-bean-IaC/docs/plans/01-positronic-instalacao-maquina-usuario.md) ·
[Decisão de distribuição nativa](../../../../positronic-bean-IaC/docs/decisions/2026-11-24-positronic-native-distribution.md) ·
[ADR 0057](../decisions/0057-native-agent-runtime.md)

## Objetivo e escopo

Entregar um artefato verificável por sistema e arquitetura, um instalador
guiado e o procedimento manual equivalente. Manter uma autoridade
`opencode serve` por HOME, com a TUI conectada ao servidor da instalação.
Estado, banco, configuração, projetos e credenciais ficam fora do arquivo
de distribuição. O perfil `standalone` é o padrão para instalação nova e
funciona sem Docker. O perfil `docker` só é oferecido no alvo em que o
Engine de containers Linux estiver qualificado.
[ADR 0057](../decisions/0057-native-agent-runtime.md) ·
[Primeira sessão](../../../docs/getting-started/first-session.md)

As fases 0 a 5 são executadas em `alternative-positronic`. A fase 6 trata
da página do agente no checkout indicado naquela seção. O Plano 01 da IaC
define a entrega entre projetos. Este plano registra a implementação e
as evidências de qualificação do produto.

## Baseline e dependências

| Superfície | Evidência existente | Entrega do Plano 26 |
| --- | --- | --- |
| Build Linux | O build exige Linux x86-64 com AVX2 e Bun 1.4.2. Produz `release/build.json` e `build-record.json` a partir do checkout e do lockfile. O instalador recusa artefatos com `dirty`. [Build nativo](../../scripts/positronic-native-build.py) | Empacotar o arquivo final instalável e verificar sua identidade, incluindo a distinção entre o hash do executável e o do arquivo distribuído. |
| Instalação Linux | O procedimento local exige glibc, Python 3.11+, OpenSSL 3, Git, ripgrep e `systemd` de usuário. O instalador grava a configuração da conta, launcher e unit. `--start` verifica a saúde da autoridade. [Requisitos](../../../docs/getting-started/requirements.md) · [Instalador](../../scripts/positronic-native-install.py) | Reusar o instalador no percurso guiado e no manual, com preflight e instruções para requisitos ausentes. |
| Upgrade e recuperação | O instalador Linux já usa lock por conta, backup, marcador de instalação pendente e recuperação em caso de falha. [Instalador](../../scripts/positronic-native-install.py) · [Plano 3](closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md) | Qualificar o upgrade do pacote distribuído, registrar `deployment.lock` depois da ativação e cobrir falhas de retomada. |
| CI e publicação | `check.yml` executa verificações do fork em Ubuntu. O `install` da raiz atende ao OpenCode upstream. [CI atual](../../../.github/workflows/check.yml) · [Instalador upstream](../../../install) | Criar a matriz de release do Positronic e os assets guiados em `positronic/scripts/`. Confirmar repositório, workflow e tag de confiança antes da publicação. |
| macOS e Windows | O build e a supervisão de referência acima são Linux. O Plano 4 registra a distribuição geral como pendente. [Plano 4](closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md) | Implementar e verificar pacote, instalação, supervisão, primeiro turno e recuperação nos sistemas anunciados. |

Reusar a qualificação Linux registrada no Plano 3 quando artefato,
configuração e ambiente forem equivalentes. A [revisão da primeira versão](25-POSITRONIC_FIRST_RELEASE_CODE_REVIEW_PLAN.md)
registra o delta de código e seus limites. A cobertura de fixture e a prova
da release instalada são registradas com o respectivo ambiente.

### Limites do trabalho

- O ciclo de instalação, configuração e supervisão de MCPs pertence ao
  [Plano 5 do produto](05-POSITRONIC_F6_0_EXECUTION_PLAN.md) e ao Plano 05
  da IaC. Aqui o perfil `docker` cobre a seleção e o preflight do Engine
  no alvo suportado. A instalação do daemon fica com o operador.
- O [Plano 07 da IaC](../../../../positronic-bean-IaC/docs/plans/07-positronic-vps.md)
  pode consumir o modo Linux com flags após sua qualificação. A VPS, a
  migração de instalação OCI e a mudança de HOME de um deployment existente
  têm procedimentos próprios.
- A primeira distribuição é por arquivo direto e script de terminal.
  Instalador gráfico, Homebrew, npm, WinGet, AUR e mise ficam para depois
  da homologação dos arquivos diretos. Imagens Docker seguem o escopo de
  Percival e MCPs.

## Implementação por fases

Começar com uma candidata Linux em conta de ensaio. Preparar o pacote e
o workflow nas fases 1 e 2. Exercitar o instalador, a supervisão e a
recuperação nas fases 3 a 5 antes de promover a candidata. Completar a
verificação da fase 2 com o download público do arquivo homologado. Linux
pode chegar à página primeiro. O fechamento abrange os três alvos e o
diálogo correspondente.

### Fase 0 — Fixar a baseline e a fonte de distribuição

- [ ] Registrar SHA do checkout limpo, versão de Bun, SO e arquitetura do
  runner e os resultados do Plano 3 reutilizáveis. Distinguir o artefato
  anterior que será usado no ensaio de upgrade da candidata que será
  construída.
- [ ] Registrar o repositório público, o workflow e a tag de confiança
  selecionados para GitHub Releases. Definir como a identidade da release
  vincula a tag, o commit do código, a versão reportada pelo executável
  e os hashes dos assets. Ensaios locais seguem usando um diretório de
  candidata explicitamente identificado enquanto essa fonte está pendente.
- [ ] Identificar ambientes de ensaio por alvo, com conta descartável e
  supervisor real. No Linux, um novo `--home` na conta de operação
  compartilha o launcher e a unit da conta, por isso o ensaio limpo usa
  outra conta.

**Critério de conclusão.** A baseline, a origem pretendida e os ambientes
estão identificados. Pendências de publicação ficam registradas junto com
os ensaios locais que podem avançar.

### Fase 1 — Fechar o contrato do arquivo por alvo

- [ ] Reusar o [build Linux](../../scripts/positronic-native-build.py) e o
  [verificador de inventário](../../scripts/positronic_native_package.py).
  Empacotar executável, assets, instalador e componentes de execução
  necessários. Conferir no pacote extraído os imports do instalador e as
  ferramentas exigidas na máquina do usuário. Registrar se cada dependência
  vem no pacote ou é pré-requisito do host.
- [ ] Produzir os equivalentes para macOS arm64 e Windows x64 a partir do
  mesmo commit. Registrar por alvo o nome do arquivo, conteúdo e modo de
  verificação. Manter em `build.json` a versão, o commit, a plataforma e os
  requisitos de runtime.
- [ ] Distinguir o inventário interno da release e o SHA-256 do arquivo
  final publicado. Calcular o hash do arquivo após a assinatura ou
  notarização que altere os bytes. Recusar checkout sujo para produção
  e marcar como candidata local o pacote limpo usado em ensaio sem
  publicação.
- [ ] Conferir `positronic --version`, arquitetura e bibliotecas no
  artefato extraído em cada alvo, com as dependências anunciadas.
  Documentar o procedimento manual passo a passo no
  [guia de instalação](../../../docs/getting-started/installation.md).

**Critério de conclusão.** Cada alvo tem arquivo identificável, inventário,
SHA-256 externo, comando de verificação e instruções de instalação manual.
O arquivo de produção é rastreável ao mesmo commit da matriz.

### Fase 2 — Montar o workflow e verificar a release

- [ ] Acrescentar o workflow de release à CI do produto. Reusar os checks
  Linux pertinentes e rodar pacote e smoke do artefato nos runners de macOS
  e Windows. Manter as permissões de publicação no job autorizado e as
  credenciais de assinatura fora de execuções de PR.
- [ ] Assinar e notarizar o pacote macOS e aplicar Authenticode ao executável
  Windows. Verificar as assinaturas nos alvos. O download de produção exige
  a procedência da release e o hash do arquivo final antes da extração.
- [ ] Publicar `install` e `install.ps1` como assets da release
  versionada, cada um com seu SHA-256. Fixar no bootstrap o vínculo com a
  versão, o commit e a identidade dos pacotes que ele pode instalar, a
  partir do registro de release verificado. O script deve apresentar esses
  dados antes de baixar o arquivo do agente.
- [ ] Publicar a versão selecionada por Bill no repositório confirmado.
  Verificar de um ambiente limpo o download da URL de versão, a origem,
  os hashes e a assinatura aplicável. Exercitar um hash incorreto para
  o script e outro para o pacote, com recusa antes da execução ou extração
  correspondente.

**Critério de conclusão.** O arquivo baixado do GitHub Releases é o mesmo
que foi verificado na matriz. A release disponibiliza as duas entradas
guiadas e os hashes dos assets associados aos alvos publicados.

### Fase 3 — Implementar o instalador guiado

| Entrada do produto | Alvos | Integração |
| --- | --- | --- |
| `positronic/scripts/install` | Linux x86-64 e macOS arm64 | Shell. No Linux, invoca o instalador nativo com `--release`, `--home`, `--projects`, `--profile` e as escolhas de serviço. |
| `positronic/scripts/install.ps1` | Windows x64 | PowerShell. Usa o pacote e o supervisor por usuário do alvo. |

- [ ] Detectar SO, arquitetura e pré-requisitos na máquina. Mostrar a
  matriz publicada em caso de alvo incompatível. Exibir a versão, o
  commit e o SHA-256 do arquivo selecionado antes do download.
- [ ] Verificar registros de instalação da conta antes de escolher HOME.
  Para uma conta nova, oferecer diretório de estado privado e vazio
  sob o HOME do usuário, conforme o guia Linux (`~/.positronic-new` no
  exemplo vigente), HOME da conta como pai de `Projects/`,
  `standalone` e porta `4096`. Usar permissões privadas apropriadas ao
  sistema. Em uma conta já instalada, reaproveitar os valores
  registrados pelo caminho de upgrade qualificado ou encerrar com a
  instrução aplicável.
- [ ] Solicitar perfil, diretório pai dos projetos, porta e opções de
  partida. Expor padrões no terminal e aceitar Enter para usá-los.
  Início no login e execução sem sessão são opt-in. No Linux,
  informar que `--enable` também inicia a unit.
- [ ] No perfil `docker`, verificar CLI, Engine e modo de containers Linux.
  No Linux, preservar as opções `--docker-context`, `--docker-host` e
  `--docker-engine` e a identidade do Engine de uma instalação existente.
  Em macOS e Windows, verificar o perfil aplicável do Docker Desktop.
  Quando faltar um pré-requisito, indicar o passo necessário e retornar
  código diferente de zero.
- [ ] Baixar o pacote versionado depois das escolhas. Verificar procedência,
  SHA-256 e assinatura aplicável antes de extrair ou executar. Passar
  o diretório verificado ao instalador do alvo. A configuração do
  provedor acontece na primeira sessão, em `positronic` → `/connect`.
- [ ] Usar o mesmo preflight e a mesma verificação de artefato no modo
  guiado e no modo Linux com flags. Na ausência de terminal, o modo
  guiado encerra com instrução explícita.

**Critério de conclusão.** O fluxo padrão inicia a instalação nova no
alvo, e a validação aponta a causa de cada recusa antes de aplicar
mudanças à conta. O modo com flags reproduz as escolhas sob as mesmas
verificações.

### Fase 4 — Supervisionar e qualificar a instalação

| Alvo | Supervisor | Prova específica |
| --- | --- | --- |
| Linux x86-64 com glibc e AVX2 | `systemd --user`, com a unit `positronic-broker-native.service` | Conferir a unit, a porta e a verificação autenticada já usada pelo instalador. Exercitar `--start`, `--enable` e `--linger` conforme as opções escolhidas. |
| macOS Apple Silicon | LaunchAgent de usuário | Verificar partida, execução em segundo plano e reconexão da TUI depois de fechar e reabrir o cliente. Exercitar início no login quando selecionado. |
| Windows 11 x64 | Servidor por usuário sob demanda, com tarefa no logon optante | Verificar partida, reconexão, tarefa quando selecionada e persistência no caminho de estado efetivo em disco. |

- [ ] Conferir a versão instalada com o registro de build e usar uma
  checagem de prontidão da autoridade, além do estado do supervisor.
  Se a pessoa adiar a partida, registrar a preparação e completar
  a ativação após o primeiro start saudável.
- [ ] Abrir a TUI, conectar ao servidor selecionado, executar um primeiro
  turno no perfil `standalone` sem Docker, fechar e reabrir a TUI e
  confirmar persistência da sessão. Conferir a separação entre projetos
  e a autoridade única por HOME.
- [ ] Quando houver Percival no mesmo host de ensaio, conferir que o
  instalador do Positronic preserva `~/.percival` e as portas
  `18790` e `8765`. Exercitar ausência de Engine em `docker` e a
  instalação `standalone` na mesma matriz de alvos.

**Critério de conclusão.** A instalação limpa do arquivo exato atinge
prontidão, atende à primeira sessão e sobrevive à reabertura da TUI nos
três sistemas. As opções de supervisão anunciadas têm prova no sistema
correspondente.

### Fase 5 — Upgrade, reexecução e recuperação

- [ ] Serializar a instalação, a ativação e o upgrade por conta. Reusar o
  lock e os mecanismos de recuperação do Linux. Preservar HOME, banco,
  configuração, credenciais por referência e política de partida quando
  a instalação registrada for atualizada.
- [ ] Gravar `deployment.lock` atomicamente após ativação saudável, com
  versão, revisão, SO, arquitetura e SHA-256 do arquivo final. Integrar
  a gravação à transação de instalação e verificar que uma instalação
  só preparada ou uma ativação falha conserva o lock ativo anterior.
  A reexecução da mesma release mantém os dados e escolhas existentes.
- [ ] Exercitar upgrade com atividade reconciliada, backup consistente
  do banco e pacote anterior disponível. Simular falha de prontidão e
  interrupção durante instalação. Restabelecer o serviço anterior com
  dados compatíveis, restaurando o backup quando a migração impedir
  reuso do banco. Conferir a TUI, o banco e a identidade ativa depois da
  recuperação.
- [ ] Exercitar conta com instalação registrada, HOME divergente e
  tentativas concorrentes. Reusar os cenários de integridade e estado
  existentes no [teste do instalador](../../tests/native-install-test.py)
  e no [teste de lock](../../tests/native-lock-test.py). Usar a
  [fixture de chat](../../tests/native-tui-chat-fixture.py) onde ela
  cobre o fluxo afetado. Registrar a prova instalada por plataforma.

**Critério de conclusão.** Reexecução, upgrade bem-sucedido e retorno após
falha preservam estado e identidade verificáveis. O lock registra a
release após o sucesso da ativação.

### Fase 6 — Publicar o comando na página do agente

Executar no projeto da página em
`/home/bill/Projects/pblabs-landing-pages/positronic`. Esta fase depende do
pacote e do instalador publicados e verificados para o alvo, e da
autorização de Bill para substituir o aviso de pré-lançamento.
[Etapa 6 do Plano 01](../../../../positronic-bean-IaC/docs/plans/01-positronic-instalacao-maquina-usuario.md#6-publicar-o-comando-na-página)

- [ ] Atualizar `src/components/sections/DownloadDialog.astro` para abrir
  pelo botão Download de `/ptbr`. Cada aba publicada mostra o alvo,
  a versão, o commit, o SHA-256 do pacote, o SHA-256 do script e
  o comando selecionável com controle de cópia. A sugestão por user
  agent só destaca uma aba. O instalador decide se a máquina é elegível.
- [ ] Usar no comando a URL versionada do asset. Em Linux e macOS,
  baixar `install` e conferir o hash com a ferramenta do sistema antes
  de chamar o shell. Em Windows, aplicar `Get-FileHash` ao
  `install.ps1` antes de executar em PowerShell. Alvo pendente aparece
  identificado e sem comando. Nenhuma aba acompanha uma tag móvel.
- [ ] Alinhar `content/positronic/ptbr.md` e a FAQ em
  `src/data/positronic/faq.ts` ao que a página já oferece. Enquanto
  valer o pré-lançamento, apresentar o estado de pré-lançamento.
  Na promoção da release, orientar a abrir o diálogo, copiar e executar
  o comando no terminal. Conservar a validade das instruções copiadas
  anteriormente para suas respectivas versões.
- [ ] Em `/ptbr`, percorrer as abas com teclado, copiar o comando de cada
  alvo publicado e verificar que ele baixa e valida o script daquela
  release. Conferir na página o vínculo entre versão, commit, os dois
  hashes e os assets realmente publicados.

**Critério de conclusão.** O diálogo oferece o comando apenas para alvos
qualificados, e a pessoa consegue transferi-lo da página para o terminal
usando teclado. A primeira promoção pode incluir apenas Linux.

## Critérios de conclusão do plano

- [ ] Releases nativas verificadas para Linux x86-64, macOS Apple Silicon e
  Windows x64, com instalação guiada e manual pelo arquivo publicado.
- [ ] Primeiro turno em `standalone`, start e reconexão comprovados nos
  três alvos. O perfil `docker` aparece nos alvos em que passou o
  preflight com o Engine real.
- [ ] Exercícios de recusa cobrem hash incorreto do script e do pacote,
  alvo incompatível, Engine ausente em `docker`, falta de terminal no
  modo guiado e instalação existente sem upgrade qualificado.
- [ ] Instalação, repetição, upgrade e recuperação preservam o estado
  necessário e mantêm `deployment.lock` coerente com a autoridade ativa.
- [ ] `/ptbr` mostra os comandos versionados correspondentes à matriz
  publicada, com a trilha da release qualificada registrada neste plano.

## Registro de execução

**Abertura em 2026-12-06.** Baseline documental do checkout
`6bca78f34215`. A implementação das fases, a fonte pública da release e a
homologação dos arquivos de distribuição estão pendentes. Os resultados
históricos mantêm o alcance indicado na baseline.

Registrar cada resultado na fase correspondente, com revisão, versão,
plataforma, perfil, candidatos de origem e destino quando houver upgrade,
hash do arquivo, comando de ensaio, resultado e pendência observada. Para o
primeiro turno, registrar o resultado sem prompts, credenciais ou dados
da sessão. O Plano 01 da IaC recebe o ponteiro da evidência relevante.
