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

Positronic é um agente persistente para Linux, feito para equipes de pesquisa e desenvolvimento. Ele reúne projetos, ferramentas autorizadas, procedimentos reutilizáveis e o registro do trabalho. A decisão científica continua com quem conduz a pesquisa.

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

O guia de build e instalação nativa visa Linux x86-64. Servidores MCP gerenciados rodam em Docker. Uma instalação nativa pode operar sem Docker quando não há dependência de MCP em Docker nem estado pendente de propriedade Docker. A disponibilidade de cada recurso depende da versão instalada, da configuração e das permissões.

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

## Começar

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

A **0.1.1** é o primeiro alvo de lançamento público. As notas descrevem as mudanças preparadas, o estado da qualificação e a relação com o OpenCode. O fork mantém um commit fixo do OpenCode e aplica backports seletivos. O OpenCode v2.4.1 foi a referência da avaliação de refatoração de novembro. A publicação do artefato final 0.1.1 continua pendente. [Notas da versão](docs/reference/realease/0.1.1.md)

## Desenvolvimento

O monorepo guarda a aplicação e os workspaces em `packages/`. O suporte de build e runtime fica em `positronic/`, os registros de desenvolvimento em `positronic/docs/` e a proveniência do upstream em `positronic/upstream/`. Use Bun **1.4.2** no trabalho sobre este checkout.

[Contribuição](CONTRIBUTING.md) · [Instruções para agentes](AGENTS.md) · [Guia de testes](TEST-GUIDE.md)

<details>
<summary>Como ler as figuras</summary>

<br>

O banner, os ícones e os cartões largos são arte de marca e desenhos conceituais do sistema visual do Positronic. O terminal e o Journal Navigator são capturas da interface em desenvolvimento.

Os cartões conceituais se identificam como conceituais. Eles descrevem uma forma pretendida para o trabalho. O comportamento de uma instalação é o comportamento daquela versão, daquela configuração e daquelas permissões. O [guia de arquitetura](docs/concepts/architecture.md) e a [referência de capacidades](docs/reference/capabilities/README.md) são o lugar para conferir um contrato.

</details>
