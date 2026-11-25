# Registros de desenvolvimento do Positronic

Esta árvore registra o desenvolvimento do Positronic, incluindo ADRs, planos, relatórios, issues e evidências datadas. Para a documentação pública do projeto, comece pelo [índice em `docs/`](../../docs/README.md). A [apresentação do produto](../../README.md) descreve o checkout e sua relação com o OpenCode.

## Conhecer e desenvolver

- [Arquitetura](../../docs/architecture/ARCHITECTURE.md): componentes, fronteiras e direção de runtime.
- [Desenvolvimento](../../CONTRIBUTING.md), [instruções do monorepo](../../AGENTS.md) e [instruções do projeto](../AGENTS.md): preparação, verificações e regras de alteração.
- [Inventário de organização](reference/REPOSITORY_ORGANIZATION_INVENTORY.md): arquivos, consumidores conhecidos e pendências do Plano 14.
- [Estratégia de fork](decisions/0001-fork-strategy.md): avaliação seletiva de mudanças OpenCode por SHA.
- [Vocabulário de sessões V2](../../CONTEXT.md) e [guia de testes](../../TEST-GUIDE.md): contratos de contexto e roteiros classificados por finalidade.

## Operar e recuperar

Identifique a instalação antes de escolher um procedimento. A [ADR 0057](decisions/0057-native-agent-runtime.md) define execução nativa como direção; uma evidência datada não identifica o processo atualmente em execução. MCPs gerenciados e Percival continuam em Docker.

- Para release nativa confirmada: [procedimento de build e instalação](../../AGENTS.md#native-release-build-and-installation) e [guia nativo](../../docs/guides/native-broker.md).
- Para instalação OCI existente: [procedimento OCI](../../AGENTS.md#existing-oci-deployments-and-docker-mcp-operations), [guia OCI](../../docs/guides/docker-runtime.md) e, quando aplicável, [recuperação P6](../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md).
- Para fronteiras e relatos de segurança: [SECURITY.md](../../SECURITY.md).

## Contratos, decisões e evidências

- [Capabilities](../../docs/capabilities/README.md): contratos gerados; documentação TUI acompanha os feature plugins em `packages/tui`.
- [ADRs](decisions/README.md): decisões e supersessões; o código e os testes descrevem o comportamento do checkout.
- [Planos](plans/README.md): trabalho ativo, encerramentos, limites e links para issues e resultados. `closed/` pode indicar encerramento administrativo; `deprecated/` indica substituição.
- [Issues](issues/), [relatórios](reports/) e [pesquisas](research/): problemas e evidências com data e ambiente.
- [Registros históricos](plans/README.md): planos e evidências datados, incluindo [Stage-2](plans/closed/2026-10-27-stage-2-remediation-plan.md) e a [migração OCI de 2026-11-05](plans/closed/2026-11-04-native-to-docker-migration-plan.md).

Uma ADR registra a decisão; código e testes são fonte para o comportamento do checkout; resultados de fixture e release pertencem a planos e relatórios identificados; o estado de uma implantação exige inspeção do serviço, executável, versão, HOME e Engine quando aplicável.
