# Estratégia de distribuição nativa do Positronic em Linux, macOS e Windows

**24 de novembro de 2026** · Positronic Bean Labs · Referência para F5.0 e para a revisão da IaC

A primeira release estável multiplataforma do `<positronic>_` terá como alvos Linux x86‑64, macOS Apple Silicon e Windows x64. A entrega inicial é a CLI/TUI nativa, com uma versão do produto e um pacote por sistema e arquitetura. O agente roda na conta do usuário e mantém um servidor local compartilhado pelos clientes da mesma instalação. A distribuição do aplicativo gráfico fica para depois da homologação desse runtime. A direção nativa segue a ADR 0057. O Percival usa Docker Compose, e os servidores MCP continuam como imagens OCI com lifecycle próprio. [ADR 0057](../decisions/0057-native-agent-runtime.md) · [F5.0](../plans/closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md)

## Modelo de distribuição do OpenCode

O OpenCode publica binários de terminal por plataforma no GitHub Releases e oferece canais de instalação como npm e Homebrew. A release v2.4.1 contém arquivos para Linux, macOS e Windows, instaladores gráficos e um manifesto de checksums. Sua CLI encontra ou inicia um servidor compartilhado na conta do usuário. O workflow público separa build, assinatura e publicação. O Positronic pode adotar essa estrutura com GitHub Actions e GitHub Releases e adicionar canais de instalação conforme a demanda. [Instalação do OpenCode](https://opencode.ai/docs/) · [Release v2.4.1](https://github.com/anomalyco/opencode/releases/tag/v2.4.1) · [Servidor compartilhado](https://opencode.ai/docs/cli/#background-service) · [Workflow de release](https://github.com/anomalyco/opencode/blob/dev/.github/workflows/release.yml)

O build incorporado no fork já enumera Linux, macOS e Windows em x64 e ARM64, com variantes x64 sem AVX2 e variantes Linux musl. A base do fork está fixada no catálogo de patches. O empacotamento nativo do Positronic usa esse build para produzir apenas o pacote Linux x86‑64 com glibc e AVX2. A matriz inicial deve partir do build incorporado e testar os binários do próprio fork em cada sistema. [Catálogo de patches](../../upstream/patches.json) · [Matriz herdada](../../../packages/opencode/script/build.ts) · [Build nativo do Positronic](../../scripts/positronic-native-build.py)

| Sistema | Alvo inicial | Artefato | Supervisão do agente |
| --- | --- | --- | --- |
| Linux | x86‑64 com glibc, AVX2 e systemd | `.tar.gz` com binário, assets e instalador | Unit systemd de usuário. Boot sem login quando configurado. |
| macOS | Apple Silicon arm64 | Pacote CLI com binário arm64, assets e assinatura Developer ID, submetido à notarização | Servidor por usuário sob demanda. `launchd` para início opcional no login. |
| Windows | x64, com Windows 11 como primeiro ambiente de homologação | `.zip` com `positronic.exe` assinado e os assets necessários | Servidor por usuário sob demanda. Tarefa agendada opcional no login. |

Mac Intel, Windows ARM64, Linux ARM64, Linux musl e x64 sem AVX2 podem seguir em incrementos conforme a demanda e a disponibilidade de ambientes de teste. A versão mínima de cada sistema e as dependências de runtime entram na matriz publicada depois de verificadas em instalação limpa. A arquitetura do agente e a arquitetura das imagens MCP são campos independentes.

## Linux

### Base existente

O pacote local inclui executável compilado, assets, configuração de referência, seed, wrapper e unit `positronic-broker-native.service`. O instalador verifica a integridade do pacote e a exclusividade do HOME. Em um upgrade, conserva a referência à release anterior e faz backup do SQLite. O launcher abre a TUI no host e usa `opencode serve` como autoridade. O health autenticado verifica o servidor, e a prontidão MCP tem diagnóstico próprio. O build registra dependências como Python, glibc, OpenSSL, Git, ripgrep e as bibliotecas nativas usadas pela TUI e pela busca. [Build nativo](../../scripts/positronic-native-build.py) · [Instalador](../../scripts/positronic-native-install.py) · [Guia do serviço nativo](../../../docs/guides/native-broker.md)

Na instalação de 23/11, a release `0.1.0-native.ca37a60ee1c6.c0c9cd3754c3` respondeu ao health e foi exibida na TUI. AgentMail, Deep Research, Weather e OSM estavam prontos. Notes e Khan Calendar estavam em `not-started`. Esse registro serve como referência para o desktop e delimita o que a primeira candidata de distribuição ainda precisa demonstrar. [Registro da instalação de 23/11](../plans/closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md)

O turno novo na TUI instalada, que ficou em aberto nesse registro, foi qualificado em 24/11 na release `0.1.0-native.2740b3136177.aa9cb39e1b95`. A lista de sessões V2 com a ordenação corrigida e o corpo ao vivo sem repetição de trechos se confirmam no produto instalado.

### Empacotamento e operação

- Montar o `.tar.gz` a partir do diretório gerado pelo build nativo e incluir o instalador e seus módulos. Inventariar as dependências e validar a versão mínima de glibc em um host limpo. O Bun fixado é uma dependência de build. Confirmar no teste instalado quais ferramentas são necessárias em runtime.
- Reusar o instalador e a unit para desktop e VPS. Manter a configuração persistente fora do pacote, preservar a política de boot em upgrades e oferecer início sem login quando configurado. Para a VPS, OpenTofu provisiona o host e cloud-init ou a automação operacional chama o instalador com uma versão explícita.
- Usar os perfis nativos existentes como referência. O perfil `standalone` é para um HOME sem dependências ou registros de MCP Docker. O perfil Docker identifica o Engine e tem readiness própria para as Locations configuradas. Exercitar reconciliação, desligamento e recuperação com o perfil de execução que a distribuição declarar. [Perfis nativos](../decisions/0057-native-agent-runtime.md#integração-docker-no-linux)
- Considerar `.deb` ou `PKGBUILD` depois da primeira release. Esses formatos podem reutilizar o mesmo artefato e manter o instalador do produto como autoridade sobre a ativação e a recuperação. [Debian Policy](https://www.debian.org/doc/debian-policy/ch-binary) · [Manual do PKGBUILD](https://man.archlinux.org/man/PKGBUILD.5)

### Aceite Linux

Instalar a candidata em desktop e VPS de referência, iniciar a TUI e executar um turno completo. Confirmar persistência após fechar a TUI, reiniciar o serviço e reiniciar a VPS se houver configuração de boot. Para o perfil Docker, testar uma chamada MCP com a identidade do Engine correta, recuperação após interrupção e coexistência com containers do Percival. Exercitar upgrade preservando sessões e projetos e recuperar o estado após uma falha de ativação. As evidências de uso de memória e correção funcional da instalação pertencem aos planos que acompanham a versão testada. [Plano do runtime nativo](../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md)

## macOS

### Empacotamento e operação

- Começar por Apple Silicon. Usar o alvo herdado `darwin-arm64` e compilar em runner macOS. Verificar o carregamento das dependências nativas da TUI e da busca, o SQLite do sistema e a execução de ferramentas da conta. Publicar um pacote de terminal com binário, assets e instrução de instalação verificável. Assinar com Developer ID e validar a distribuição notarizada em um Mac limpo. [Distribuição direta no macOS](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution)
- Implementar a resolução dos diretórios de configuração, estado e cache para a conta do usuário. Portar a identificação do processo e a recuperação de locks, hoje apoiadas em `/proc`, e usar o ambiente do usuário para Git, shell e ferramentas locais. Confirmar acesso aos diretórios de projeto com as permissões normais do macOS.
- Iniciar o servidor sob demanda e reconectar a TUI à mesma instância. Adotar `launchd` para a opção de iniciar no login, incluindo start, stop, logs e recuperação após falha. Registrar as condições em que tarefas e heartbeats executam quando a TUI fecha e quando o usuário encerra a sessão. [Service Management](https://developer.apple.com/documentation/servicemanagement/)
- Adicionar um tap Homebrew depois de estabilizar o pacote e o upgrade. O tap deve apontar para o artefato já publicado e verificado. Um DMG para a interface Electron é uma entrega posterior com identidade e notarização próprias.

### MCPs no Docker Desktop

Testar o Engine efetivo e seu contexto no Docker Desktop. O daemon Linux roda em uma VM, e os diretórios montados dependem do compartilhamento e das permissões no macOS. O código de lifecycle que hoje depende de mecanismos Linux precisa de uma implementação compatível no desktop ou de um executor homologado com a mesma semântica de ownership. Começar com um MCP simples em `linux/arm64` e validar sua resolução pelo catálogo, startup, chamada de ferramenta, operação com arquivos compartilhados e limpeza. Quando houver suporte a um MCP somente `linux/amd64` por emulação, registrar esse perfil e sua evidência explicitamente. [Permissões do Docker Desktop no Mac](https://docs.docker.com/desktop/setup/install/mac-permission-requirements/) · [Imagens multiarch](https://docs.docker.com/build/building/multi-platform/)

### Aceite macOS

Em um Mac Apple Silicon limpo, instalar o pacote publicado, validar a assinatura e a execução sob Gatekeeper, executar um turno em um projeto com espaços ou caracteres acentuados no caminho e reabrir a TUI na mesma instância. Verificar credenciais, logs, exclusividade do estado, tarefas em segundo plano e retorno após falha de upgrade. Se o perfil de início no login for oferecido, validar um novo login. Anunciar gestão Docker MCP quando os caminhos declarados do perfil passarem na homologação. [Notarização de software macOS](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)

## Windows

### Empacotamento e operação

- Começar pelo alvo `win32/x64` e gerar o pacote em runner Windows. Publicar um `.zip` com `positronic.exe`, assets e instrução para usar a CLI no PowerShell. Assinar os executáveis distribuídos. Na instalação, verificar o SHA‑256 do `.zip` baixado e a assinatura dos executáveis extraídos. Evoluir para um instalador por usuário quando a instalação, a troca de versão e a remoção com dados preservados estiverem estáveis. WinGet pode ser um canal adicional da PBLabs para o mesmo artefato. [Assinatura no Windows](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control) · [WinGet](https://learn.microsoft.com/en-us/windows/package-manager/winget/)
- Portar a inicialização e a supervisão para processos Windows. Verificar identidade do processo, exclusividade e recuperação de locks, ACLs de credenciais, tratamento de arquivos em uso e encerramento da árvore de subprocessos. Resolver configuração e estado nos diretórios da conta e testar paths com espaços, Unicode e letras de unidade. O launcher do perfil nativo Windows executa o agente como processo Windows.
- Usar o servidor compartilhado por usuário como padrão, sob demanda. Quando necessário, oferecer início no login com uma tarefa da mesma conta, com diagnóstico e parada acessíveis. Qualificar execução sem login se ela for oferecida como requisito operacional distinto. [Gatilho de login do Agendador de Tarefas](https://learn.microsoft.com/en-us/windows/win32/taskschd/logon-trigger-example--scripting-)
- Testar o terminal com PowerShell e as ferramentas de projeto instaladas pelo usuário. O adaptador do host precisa lidar com quoting e variáveis de ambiente do Windows. Portar ferramentas exclusivas da ponte Linux apenas quando fizerem parte do suporte anunciado.

### MCPs no Docker Desktop

Validar Docker Desktop em modo de containers Linux. O agente permanece no Windows e o Engine pode usar um backend Linux como WSL 2. O executor precisa identificar o Engine correto, operar com o transporte suportado pela instalação e tratar mounts de caminhos Windows com as permissões efetivas. O backend direto de hoje requer `unix://`, então o suporte depende de adaptar e testar esse contrato. Começar com um MCP `linux/amd64` e exercitar handshake, secrets por referência, timeout e recuperação após restart do Engine. [Backend WSL 2 do Docker Desktop](https://docs.docker.com/desktop/features/wsl/) · [Backend direto atual](../../../packages/positronic-mcp-docker/src/bridge.ts)

### Aceite Windows

Em uma máquina Windows x64 limpa, instalar a candidata, validar a assinatura, abrir a TUI no PowerShell, acessar um projeto local e concluir um turno. Fechar e reabrir a TUI e verificar que sessões e tarefas continuam sob a mesma instância. Exercitar primeiro start, falha de start, upgrade com arquivos em uso, rollback e preservação dos dados. Se o perfil de início no login for oferecido, validar a tarefa com a conta alvo. Homologar o perfil Docker com o Docker Desktop real antes de incluí-lo na matriz de suporte.

## Contratos compartilhados de release e IaC

### Release do produto

- **Versionamento e procedência.** Usar uma tag explícita para identificar a revisão fonte e gerar um pacote por alvo em GitHub Actions. Registrar SO, arquitetura, requisitos, commit e SHA‑256 do arquivo distribuído. Calcular o hash do pacote final, depois das assinaturas de plataforma aplicáveis, e atestar esse mesmo arquivo. O fluxo de instalação verifica o hash e a procedência contra o repositório, workflow e tag esperados antes de extrair ou executar o pacote. As ferramentas de build podem seguir a matriz do upstream, com publicação e credenciais em jobs de release separados. [Atestações do GitHub](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)
- **Identidade e canais.** Em 24/11, `alternative-positronic` era privado e a listagem de releases estava vazia. Definir a fonte pública antes de publicar. As opções são tornar o repositório público após revisão de conteúdo e histórico ou publicar uma árvore auditada em repositório público e gerar o pacote a partir dela. O checkout privado pode continuar servindo à qualificação interna. O instalador herdado e o feed do Electron ainda apontam para o OpenCode. Usar identidade e origem próprias para o Positronic e verificar instalação lado a lado com o upstream. [Instalador herdado](../../../install) · [Identidade e feed do Electron](../../../packages/desktop/electron-builder.config.ts)
- **Downloads e atualizações.** Começar com instalação manual de uma versão explícita e atualização iniciada pelo operador. Quando houver Homebrew, npm ou WinGet, cada canal aponta para o pacote correspondente à mesma versão. Para uso em IaC, fixar versão, arquitetura e hash. Testar a transação entre detectar a versão, verificar o pacote, drenar trabalho, criar backup, ativar e confirmar health. Manter o registro anterior em caso de falha e validar a compatibilidade da release anterior com escritas posteriores antes de reabri-las. Gravar o lock de deployment atomicamente após validar o serviço, sob exclusão mútua da instalação.
- **Estado e supervisão.** O serviço e os clientes devem usar a mesma configuração efetiva e uma única autoridade por HOME. Guardar sessões, projetos, journal, memória, inventário e referências de credenciais fora dos artefatos. Manter o servidor local em loopback por padrão e preservar as garantias de autenticação, exclusão mútua, shutdown e recuperação. Verificar saúde do servidor, capacidade de abrir um turno e prontidão MCP como sinais distintos. Para o desktop Electron, adaptar a conexão ao servidor compartilhado antes de publicar o instalador gráfico. [ADR do modo servidor](../decisions/0003-server-mode.md) · [Processo do desktop herdado](../../../packages/desktop/src/main/server.ts)

### Gestão dos MCPs

Os seis manifests em `pblabs-mcp-index/servers/`, de AgentMail, Deep Research, Khan Calendar, Notes, OSM e Weather, declaram `stdio` e `linux/amd64`. O cliente do índice e o schema de `capabilities.lock` ainda fixam `linux/amd64`. Para adicionar `linux/arm64`, o gestor precisa escolher a variante para o Engine efetivo e registrar plataforma e digest resolvidos. A CLI/TUI de macOS e Windows pode ser homologada com Docker ausente. A gestão Docker MCP entra na matriz de cada sistema depois dos testes instalados desse perfil. O cliente herdado também tem código para MCP remoto por Streamable HTTP, que pode atender servidores disponibilizados com esse transporte. Um servidor `stdio` exige uma ponte compatível para ser oferecido como remoto. [Cliente MCP remoto](../../../packages/opencode/src/mcp/index.ts) · [Cliente do índice](../../../packages/positronic-mcp-docker/src/pblabs-index.ts) · [Lock do catálogo](../../../packages/positronic-mcp-docker/src/capabilities-lock.ts)

O acesso administrativo direto ao Engine no host confiável de Bill está registrado na ADR 0055. O perfil aberto com MCPs deve qualificar uma fronteira de execução restrita conforme o contrato IaC, com operações semânticas permitidas, Engine identificado, escopo de montagem e secrets explícitos e ownership por instalação. Preservar a separação entre lifecycle do agente, lifecycle do Percival e lifecycle de cada MCP. Em cada ambiente oferecido, verificar aquisição por digest, `initialize`, `tools/list`, chamada segura, reconexão e recuperação sem afetar containers alheios. [ADR 0055](../decisions/0055-trusted-host-docker-access.md) · [ADR de ownership MCP](../decisions/0046-mcp-execution-ownership.md) · [Plano F6.0](../plans/05-POSITRONIC_F6_0_EXECUTION_PLAN.md)

### Divisão do trabalho e sequência

| Área | Entrega | Critério de aceite |
| --- | --- | --- |
| **F5.0 e P0-B** | O produto gera e empacota Linux x86‑64, macOS ARM64 e Windows x64. O pipeline valida os artefatos e publica a versão quando selecionada para distribuição. | Artefatos identificados por versão, revisão e hash. Download e verificação em ambiente limpo. Instalação e smoke com o pacote exato de cada alvo. |
| **F5.0 e P0-C** | A IaC referencia a release verificada e delega a ativação ao instalador do produto. OpenTofu provisiona a VPS Linux de referência. | Instalação limpa, reexecução, inicialização, persistência, upgrade e recuperação comprovados nos perfis oferecidos. Registro ativo só avança após o aceite técnico da candidata. |
| **Plano 3 e P0-F** | Qualificar a integração nativa do gestor MCP e do executor sob política local em cada ambiente Docker oferecido. | Lifecycle e ownership comprovados com Engine e protocolo reais nos ambientes anunciados. |
| **F6.0** | Evoluir a descoberta e a gestão via catálogo, com plataforma, versão e digest homologados. | O cliente seleciona o artefato aprovado para o Engine, e o inventário registra a identidade resolvida. |
| **Aplicativo gráfico e canais adicionais** | O produto adapta o Electron incorporado, o feed e a identidade de instalação. Canais adicionais consomem os artefatos publicados. | TUI e desktop abrem a mesma autoridade, atualizações preservam estado, assinatura válida e instalação coexistente com OpenCode. |

O primeiro incremento de implementação é gerar **uma candidata por alvo a partir do mesmo commit** e ensaiar sua instalação em CI, com estado e credenciais de teste isolados. Começar pela CLI/TUI e pelo servidor compartilhado. A CI atual do fork usa Ubuntu. Acrescentar runners macOS e Windows para os testes do pacote final e usar hosts descartáveis adequados para comportamentos que dependam de login, reboot ou Docker Desktop. Registrar a evidência de distribuição por versão e ambiente em F5.0. Referenciar o Plano 3 para a qualificação do runtime e da integração MCP e F6.0 para as novas operações de catálogo e gestão. [CI do fork](../../../.github/workflows/check.yml) · [Plano F5.0](../plans/closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md) · [Plano 3](../plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md)

Na IaC, usar o relatório para revisar as etapas 2 e 3 de `docs/plans/2026-10-26-iac-v1-general-plan.md` e os contratos de release e deployment do agente. O bootstrap implementado em `docs/deployment-bundle-v1.md` é o contrato do Percival. Reaproveitar seus princípios de aquisição, integridade e procedência como referência para um contrato de pacote nativo. O workflow do Positronic pertence ao repositório do produto. A especificação do host de referência e os registros de implantação pertencem à IaC.
