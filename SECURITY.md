# Segurança do Positronic

O Positronic executa tarefas com as permissões e credenciais disponibilizadas ao agente. O operador é responsável por escolher o ambiente, os acessos e os servidores externos que autoriza. As permissões e políticas do produto governam operações, mas não constituem por si só uma barreira de isolamento do sistema.

## Fronteiras de confiança

- O servidor `opencode serve` dá acesso às interfaces do agente. Proteja seu endereço e credenciais conforme o ambiente; no checkout, o servidor alerta quando `OPENCODE_SERVER_PASSWORD` não está definido. Consulte os [guias nativo](positronic/docs/guides/native-broker.md) e [OCI](positronic/docs/guides/docker-runtime.md) para a instalação aplicável.
- Acesso administrativo ao Docker Engine rootful pode conferir poderes equivalentes a root no host, inclusive quando o agente roda em container. Esse modelo e seus limites estão na [ADR 0055](positronic/docs/decisions/0055-trusted-host-docker-access.md); MCPs comuns não recebem o socket por consequência dessa autorização.
- Servidores MCP e provedores de modelo são componentes externos configurados pelo operador. Avalie sua origem, permissões, dados enviados e credenciais. O contrato de referências a arquivos de secrets MCP está na [ADR 0004-quater](positronic/docs/decisions/0004-quater-mcp-secret-file-references.md).
- Proteja o HOME do agente, backups, arquivos de configuração e credenciais. As instruções de operação e recuperação devem corresponder à instalação identificada; consulte o [README](README.md#instalação-e-operação).

## Divulgação de problemas

O canal oficial e o escopo público de suporte para relatos de segurança do Positronic ainda não foram definidos. Essa decisão está registrada no [Plano 14](positronic/docs/plans/closed/14-POSITRONIC_REPOSITORY_ORGANIZATION_PLAN.md#4-decisões-de-produto-e-trabalho-que-pode-avançar). Os canais do OpenCode atendem ao projeto upstream e não são o canal do Positronic.
