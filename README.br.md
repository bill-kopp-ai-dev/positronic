<p align="center">
  <img src="docs/assets/readme/banner.webp" width="880" alt="Positronic. More science. Less busywork. Connected scientific intelligence.">
</p>

<p align="center">
  <a href="README.md">English</a>
  &nbsp;·&nbsp;
  <strong>Português</strong>
  &nbsp;·&nbsp;
  <a href="README.es.md">Español</a>
  &nbsp;·&nbsp;
  <a href="docs/README.md">Documentação</a>
  &nbsp;·&nbsp;
  <a href="LICENSE">MIT</a>
</p>

Positronic é um agente persistente para equipes de pesquisa e desenvolvimento. Ele reúne projetos, ferramentas autorizadas, procedimentos reutilizáveis e o registro do trabalho. A decisão científica continua com quem conduz a pesquisa.

A interface de terminal se conecta ao `opencode serve` configurado. Esse servidor é a autoridade das sessões e dos serviços Positronic. A tela abaixo é uma captura de desenvolvimento, pronta para receber um pedido.

<p align="center">
  <img src="docs/assets/readme/launcher.webp" width="880" alt="Terminal do Positronic com o campo de pedido vazio.">
</p>

## Feito para o trabalho deixar de se espalhar

Documentos, dados, scripts, protocolos e decisões de um laboratório costumam viver separados. O Positronic é a camada operacional que os coloca no contexto de um projeto, com uma pessoa nos dois extremos: a equipe define os limites e a equipe revisa o resultado.

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-connections.png" width="84" alt="Três nós conectados."><br><br>
      <strong>Capacidade</strong><br>
      <sub>Projetos, arquivos e as ferramentas que a equipe autoriza compartilham o mesmo contexto de trabalho.</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-modularity.png" width="84" alt="Uma grade de módulos com um nó em foco."><br><br>
      <strong>Método</strong><br>
      <sub>Procedimentos reutilizáveis são skills. Uma skill proposta espera revisão humana.</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/assets/readme/icon-knowledge.png" width="84" alt="Um grafo de conhecimento pequeno."><br><br>
      <strong>Continuidade</strong><br>
      <sub>O journal registra o trabalho. A memória global guarda evidência autorizada, com escopo e proveniência.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/readme/fragmentado.webp" width="880" alt="Desenho conceitual: recursos de P&D dispersos ao lado dos mesmos recursos ligados pelo contexto do projeto, com revisão humana.">
</p>

<p align="center"><sub>Desenho conceitual. É uma proposta de coordenação. Não é uma captura da aplicação.</sub></p>

## O que este repositório contém

A release 0.1.1 instala em Linux x86-64 com glibc e AVX2, em macOS Apple Silicon e em Windows x64. [Instalar](#instalar) registra a evidência de cada sistema. Servidores MCP gerenciados rodam em Docker. Uma instalação nativa pode operar sem Docker quando não há dependência de MCP em Docker nem estado pendente de propriedade Docker. A disponibilidade de cada recurso depende da versão instalada, da configuração e das permissões.

- **Projetos e identidade.** Um registro e um navegador escolhem o projeto da sessão. Instruções globais e a cápsula do projeto carregam contexto e política.
- **Journal, memória e Dream.** O journal registra notas. A memória global guarda e recupera evidência. Dream é a consolidação opcional de fontes autorizadas.
- **Objetivos e rotinas.** Um objetivo pertence a uma sessão. Agendamentos persistem trabalho para mais tarde. O heartbeat, opcional, repete uma instrução na própria sessão global.
- **Skills.** O Skill Workshop deixa mudanças em revisão até um operador publicá-las.
- **Ferramentas conectadas.** Servidores MCP gerenciados expõem ferramentas por um catálogo e um ciclo de vida, com controles separados para operações no host e para política.

<p align="center">
  <img src="docs/assets/readme/journal.webp" width="880" alt="Journal Navigator com a lista de notas e o conteúdo da nota selecionada.">
</p>

<p align="center"><sub>Journal Navigator em uma versão de desenvolvimento. O que uma instalação retém depende da configuração. A tela não estabelece auditoria externa.</sub></p>

A documentação de referência está em inglês. [Projetos](docs/reference/capabilities/projects/README.md) · [Journal, memória e Dream](docs/reference/capabilities/memory/README.md) · [Objetivos, agendamentos e heartbeat](docs/reference/capabilities/automation/README.md) · [Skills](docs/reference/capabilities/skills/README.md) · [Runtime e MCP](docs/reference/capabilities/runtime/README.md)

## A forma do trabalho

A equipe define o contexto. Os módulos ajudam a organizar a execução. Cientistas validam. O desenho é a arquitetura conceitual do produto. O [guia de arquitetura](docs/concepts/architecture.md) descreve o sistema em execução, em inglês.

<p align="center">
  <img src="docs/assets/readme/arquitetura.webp" width="880" alt="Arquitetura conceitual: a equipe define limites, apps, skills e memória contribuem para uma saída documentada, e a equipe revisa a decisão.">
</p>

Uma skill segue um caminho explícito. Proposta, revisão humana, verificação prevista, aprovação humana e uso condicionado. Os gates do desenho descrevem a governança pretendida.

<p align="center">
  <img src="docs/assets/readme/skills.webp" width="880" alt="Caminho conceitual de uma skill, da proposta à revisão humana, ao teste previsto, à aprovação humana e ao uso condicionado.">
</p>

Um resultado que vale guardar pode ser seguido da fonte, passando pela ferramenta e pelo método, até os parâmetros, a saída documentada e a leitura humana. O registro efetivo depende do fluxo e da implantação.

<p align="center">
  <img src="docs/assets/readme/rigor.webp" width="880" alt="Fluxo conceitual de rastreabilidade, da fonte e do método aos parâmetros, à saída documentada e à revisão humana.">
</p>

## Em várias áreas da ciência

O mesmo agente pode ser dirigido a trabalhos científicos diferentes. Estas marcas são exemplos. Não formam um catálogo publicado de aplicativos.

<table>
  <tr>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-literature.png" width="84" alt="Dois documentos ligados por um nó."><br><br>
      <strong>Literatura</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-data.png" width="84" alt="Um campo de dados com uma tendência."><br><br>
      <strong>Dados</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-planning.png" width="84" alt="Uma grade de planejamento."><br><br>
      <strong>Experimentos</strong>
    </td>
    <td width="25%" align="center">
      <img src="docs/assets/readme/icon-modeling.png" width="84" alt="Um modelo ligado a um registro."><br><br>
      <strong>Modelagem</strong>
    </td>
  </tr>
</table>

## Nas máquinas da equipe

A distribuição pública é gratuita, sob a [licença MIT](LICENSE). Provedores de modelo, infraestrutura e serviços opcionais podem ter custo próprio. O lugar em que os arquivos ficam e o lugar em que o modelo os processa são escolhas separadas. Um modelo local ou privado, quando configurado, mantém o conteúdo científico fora de um provedor externo. Um provedor remoto recebe o que precisa para executar.

Leia o [modelo de operação e confiança](docs/concepts/security-and-trust.md) antes de expor o servidor ou conceder acesso.

## Instalar

A release **0.1.1** está publicada em [v0.1.1](https://github.com/p-bean-labs/positronic/releases/tag/v0.1.1). A tag é imutável e aponta para o commit `1c9188cdbf16a866d991eff0de95ebc681261a0d`. Commits posteriores ficam fora desta release.

Baixe o instalador dessa tag, confira o SHA-256 e só então execute. O script mostra o alvo, a versão, o commit e o hash do arquivo, confere o arquivo e então inicia o instalador empacotado. `sh ./positronic-install --describe` no Linux ou no macOS, e `.\install.ps1 -Describe` no Windows, mostra essa identidade e para antes do download.

No Linux, extrair o arquivo exige Python 3.11.4 ou mais novo, além de Git, ripgrep, glibc, AVX2 e OpenSSL 3 (`libcrypto.so.3`). No macOS e no Windows, o mínimo é Python 3.11 ou mais novo, com Git e ripgrep. A primeira checagem do script pede Python 3.11 ou mais novo. No Linux, a extração em seguida exige 3.11.4.

Uma instalação nova usa o perfil `standalone`, a porta de loopback 4096 e a pasta da conta como pai de `Projects/`. Enter aceita cada padrão. O início no login é uma escolha à parte. No Linux, manter o serviço fora da sessão de login, o lingering, também é uma escolha à parte. O perfil `standalone` não sobe o Docker.

A remoção conserva a pasta do agente, o banco, o histórico, a configuração, os backups e os projetos. Apagar esse estado conservado usa o arquivo `uninstall` da mesma tag e exige a palavra `PURGE` no prompt.

### Linux x86-64

```sh
curl -fsSL --output positronic-install \
  https://github.com/p-bean-labs/positronic/releases/download/v0.1.1/install
printf '%s  %s\n' 73f91d56402e7932741a79d3fbf5e4d72ce1a1ad71c9fdd6db300c9d110a459b positronic-install | sha256sum -c -
sh ./positronic-install
```

O arquivo desta release é `positronic-0.1.1-linux-x86_64.tar.gz`, SHA-256 `2974ad5d8e49d9aed8e20fd75a2fb7779739b681bc83ad414f41f04034210a17`.

### macOS Apple Silicon

```sh
curl -fsSL --output positronic-install \
  https://github.com/p-bean-labs/positronic/releases/download/v0.1.1/install
printf '%s  %s\n' 73f91d56402e7932741a79d3fbf5e4d72ce1a1ad71c9fdd6db300c9d110a459b positronic-install | shasum -a 256 -c -
sh ./positronic-install
```

O arquivo é `positronic-0.1.1-macos-arm64.pkg`, SHA-256 `9e2568b873953266f139029e08129718377cdd2dad4cb4fcb2b43c1ea6180cf5`. O pacote segue sem assinatura de Developer ID e sem notarização. O instalador aceita Apple Silicon e recusa outra arquitetura de Mac.

### Windows x64

```powershell
Invoke-WebRequest -Uri https://github.com/p-bean-labs/positronic/releases/download/v0.1.1/install.ps1 -OutFile install.ps1
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath .\install.ps1).Hash
if ($hash -ne '4AF242654E8ADC23815711B15A3F025A7516D04E2919D5B235B40DA28258F1B8') { throw 'SHA-256 mismatch' }
powershell -NoProfile -File .\install.ps1
```

O arquivo é `positronic-0.1.1-windows-x64.zip`, SHA-256 `6f3b91db71b482ee75bae39c3b75b5e945098056fb945d83e300989ba7f82986`. O executável segue sem assinatura Authenticode. A política local do PowerShell pode bloquear o script.

### Evidência da 0.1.1

A qualificação interativa destes arquivos publicados continua aberta nos três sistemas. A tabela separa a evidência automatizada deste commit das provas que ainda pedem uma pessoa na máquina.

| Sistema | Exercitado no commit `1c9188cd` | Em aberto |
| --- | --- | --- |
| Linux x86-64, glibc e AVX2 | A matriz da release, no Ubuntu 24.04, construiu este arquivo e conferiu a identidade: versão, commit, inventário, bibliotecas embutidas e a versão do executável. O verify-download do Linux conferiu a atestação, os hashes e o instalador com `--verify-only`. Esse job não percorreu o ciclo instalado. A remoção empacotada deste tar passou num host Linux. O download público coincidiu com a tag. | Uma sessão guiada nestes bytes, com partida adiada, início no login e um primeiro turno no terminal. Essa sessão existe para o commit `a7cab5a4ba`, numa máquina virtual Ubuntu 24.04.5. |
| macOS Apple Silicon | A mesma matriz, num runner macOS 15 arm64, percorreu o instalador guiado, a prontidão, a sessão instalada, a parada, a reinstalação, a remoção e o purge. | Gatekeeper, um download pelo navegador e o LaunchAgent depois de sair da conta e entrar de novo. |
| Windows x64 | A mesma matriz, num runner Windows Server 2025, percorreu esse ciclo guiado e registrou a recusa com `ExecutionPolicy Restricted`. | Uma sessão interativa no Windows 11: SmartScreen, a marca de navegador `Zone.Identifier` e a tarefa de logon depois de entrar de novo. |

O build a partir do código e o procedimento manual do arquivo estão no [guia de instalação](docs/getting-started/installation.md). Leia os [requisitos](docs/getting-started/requirements.md) antes de instalar.

## Começar

- [Instalar a release 0.1.1](#instalar)
- [Requisitos](docs/getting-started/requirements.md)
- [Build e instalação a partir do código](docs/getting-started/installation.md)
- [Primeira sessão](docs/getting-started/first-session.md)
- [Configurar o agente](docs/guides/configuration.md)
- [Segurança e confiança](docs/concepts/security-and-trust.md)

## Documentação e versão

- [Documentação pública](docs/README.md)
- [Inventário de interfaces](docs/reference/inventory.md)
- [Capacidades por domínio](docs/reference/capabilities/README.md)
- [Comandos da TUI](docs/reference/slash-commands.md), [CLI](docs/reference/cli.md) e [APIs HTTP](docs/reference/api.md)
- [Recuperação OCI legada](docs/legacy/docker-p6-recovery.md)

A **0.1.1** é a release publicada, commit `1c9188cdbf16a866d991eff0de95ebc681261a0d`. A [seção de instalação](#instalar) registra quais sistemas exercitaram estes arquivos. As notas descrevem as mudanças preparadas para esta versão e a relação com o OpenCode. O fork mantém um commit fixo do OpenCode e aplica backports seletivos. O OpenCode v2.4.1 foi a referência da avaliação de refatoração de novembro. [Notas da versão](docs/reference/realease/0.1.1.md)

## Desenvolvimento

O monorepo guarda a aplicação e os workspaces em `packages/`. O suporte de build e runtime fica em `positronic/`, os registros de desenvolvimento em `positronic/docs/` e a proveniência do upstream em `positronic/upstream/`. Use Bun **1.4.2** no trabalho sobre este checkout.

[Contribuição](CONTRIBUTING.md) · [Instruções para agentes](AGENTS.md) · [Guia de testes](TEST-GUIDE.md)

<details>
<summary>Como ler as figuras</summary>

<br>

O banner, os ícones e os cartões largos são arte de marca e desenhos conceituais do sistema visual do Positronic. O terminal e o Journal Navigator são capturas da interface em desenvolvimento.

Os cartões conceituais se identificam como conceituais. Eles descrevem uma forma pretendida para o trabalho. O comportamento de uma instalação é o comportamento daquela versão, daquela configuração e daquelas permissões. O [guia de arquitetura](docs/concepts/architecture.md) e a [referência de capacidades](docs/reference/capabilities/README.md) são o lugar para conferir um contrato.

</details>
