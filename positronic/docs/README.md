# Documentação do Positronic

A [ADR 0057](decisions/0057-native-agent-runtime.md) define o agente nativo em máquina local ou VPS como alvo. A refatoração e a transição ainda estão pendentes; a instalação Docker existente continua operacional até o corte autorizado. MCPs e Percival permanecem em Docker, e a IaC do agente será revista após a refatoração.

Correções e funcionalidades do OpenCode são avaliadas uma a uma sobre a
base fixada do Positronic. A política de backports e de migração integral
está na [ADR 0001](decisions/0001-fork-strategy.md).

| Diretório | Conteúdo |
|---|---|
| [architecture](architecture/ARCHITECTURE.md) | Visão arquitetural e direção de runtime. |
| [capabilities](capabilities/README.md) | Contratos e superfícies das capacidades. |
| [decisions](decisions/README.md) | ADRs e decisões substituídas. |
| [guides](guides/) | Procedimentos operacionais, incluindo o ambiente Docker existente e referências nativas históricas. |
| [issues](issues/) | Problemas abertos e registros encerrados ou substituídos. |
| [plans](plans/README.md) | Planos ativos e arquivos de planos concluídos ou substituídos. |
| [reference](reference/) | Pesquisa histórica, notas de referência e materiais de interface. |
| [reports](reports/) | Evidências e resultados datados, inclusive registros históricos de builds OCI. |

Planos `closed` registram conclusão ou encerramento administrativo no escopo indicado; `deprecated` identifica material substituído. Evidências históricas não comprovam a qualificação da futura instalação nativa. As instruções operacionais e de build aplicáveis estão no [AGENTS.md da raiz](../../AGENTS.md).
