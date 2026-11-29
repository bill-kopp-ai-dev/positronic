# Positronic

O Positronic é um ambiente para um agente persistente em Linux, com projetos, memória, journal, tarefas e ferramentas. Este repositório contém o produto `alternative-positronic`: um monorepo baseado no [OpenCode](https://github.com/anomalyco/opencode), com evolução própria e incorporação seletiva de mudanças upstream.

O servidor `opencode serve` é a autoridade das sessões; a TUI conecta-se ao servidor configurado. A execução nativa em máquinas locais e VPSs é a direção definida na [ADR 0057](positronic/docs/decisions/0057-native-agent-runtime.md). MCPs gerenciados e Percival continuam usando Docker. Uma instalação existente pode usar outra topologia: identifique launcher, serviço, versão e HOME antes de operá-la.

## O que há no checkout

O código inclui registro de projetos, sessões, journal, objetivos e tarefas agendadas, memória, skills e gerenciamento de servidores MCP. A TUI oferece rotas para esses fluxos; o [índice de capabilities](docs/reference/capabilities/README.md) e os documentos de cada componente descrevem suas interfaces. Disponibilidade em uma instalação depende da release, configuração, permissões e serviços ativos; a presença de código não comprova qualificação de distribuição geral.

Para o Journal Navigator, use `/journal-navigator` ou `/journal`; o [guia de manutenção](positronic/docs/guides/JOURNAL_MAINTENANCE.md#journal-navigator) descreve as teclas, permissões e condições de recuperação. Os [planos](positronic/docs/plans/README.md) e relatórios vinculados registram resultados e limites por ambiente e data.

A documentação pública do projeto está em [`docs/`](docs/README.md). Os registros de desenvolvimento do Positronic, incluindo ADRs, planos, relatórios e evidências, permanecem em [`positronic/docs/`](positronic/docs/README.md).

## Estrutura da documentação pública

```text
docs/
├── README.md
├── getting-started/       # requisitos, instalação e primeira sessão
├── concepts/
│   ├── architecture.md
│   └── security-and-trust.md
├── guides/
│   ├── configuration.md
│   └── mcp.md
├── reference/
│   ├── slash-commands.md
│   └── capabilities/
├── troubleshooting/       # a preparar
└── legacy/
    └── docker-p6-recovery.md
```

## Desenvolver

O projeto usa Bun **1.4.2** e um único lockfile para os workspaces. Consulte [CONTRIBUTING.md](CONTRIBUTING.md) para preparar o checkout, executar verificações e incorporar alterações do OpenCode. As instruções para agentes estão em [AGENTS.md](AGENTS.md).

## Instalação e operação

- [Guia nativo](positronic/docs/guides/native-broker.md) e [procedimento de release nativa](AGENTS.md#native-release-build-and-installation): para uma instalação confirmada como nativa.
- [Guia OCI](positronic/docs/guides/docker-runtime.md) e [procedimentos para instalações OCI existentes](AGENTS.md#existing-oci-deployments-and-docker-mcp-operations): para uma instalação que executa o agente em container. O [runbook P6](docs/legacy/docker-p6-recovery.md) cobre recuperação quando aplicável.
- [Segurança](SECURITY.md): fronteiras de confiança e situação do canal de divulgação.

As instruções de implantação pressupõem identificação da instalação e preservação de HOME, credenciais e recuperação. A qualificação de uma fixture ou de uma release datada não estabelece o estado atual de uma instalação.

## Repositório e origem

O código da aplicação e seus workspaces estão em `packages/`; documentação pública está em [`docs/`](docs/README.md), e registros de desenvolvimento em [`positronic/docs/`](positronic/docs/README.md). Suporte de build e runtime do fork fica em [`positronic/`](positronic/README.md). O catálogo em `positronic/upstream/` registra a base e os patches auditados; metadados upstream ficam em `vendor/opencode/`. A [ADR 0001](positronic/docs/decisions/0001-fork-strategy.md) explica a incorporação seletiva.

Os arquivos `README.*.md` herdados são traduções do material OpenCode, com comandos e links para aquele projeto. [README.br.md](README.br.md) identifica essa origem; a revisão do destino das traduções está no [Plano 14](positronic/docs/plans/closed/14-POSITRONIC_REPOSITORY_ORGANIZATION_PLAN.md).

Licença: [MIT](LICENSE); materiais incorporados conservam seus avisos e atribuição aplicáveis.
