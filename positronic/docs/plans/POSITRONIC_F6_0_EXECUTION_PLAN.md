# Plano F6.0 — Catálogo e gestão de servidores MCP

**Status:** planejamento; catálogo e integração nativa não qualificados. Sob a [ADR 0057](../decisions/0057-native-agent-runtime.md), o agente deverá executar no host e os servidores MCP permanecem Dockerizados. O [plano anterior](./deprecated/POSITRONIC_F6_0_EXECUTION_PLAN.md) registra o desenho OCI histórico e requisitos a reavaliar; não estabelece container para o agente.

## Entregas e critérios

- [ ] Reavaliar os requisitos de catálogo público, metadados, curadoria e distribuição do plano histórico; definir schema, proveniência, pins e validações antes de publicar. Separar suporte existente de funcionalidade efetivamente oferecida.
- [ ] Definir o gestor MCP para o processo nativo, reutilizando inventário, autorização e interfaces `/mcp` e `positronic mcp server` existentes quando adequados. Validar Engine, identidade, ownership, reconexão limitada e isolamento por Location; servidores MCP não recebem socket do Engine.
- [ ] Mapear consumidores da ponte de VCS, policy e manutenção e preservar grants, recibos, compatibilidade e credenciais até integração nativa qualificada. Build, scan, autorização e ativação de imagem são operações distintas.
- [ ] Qualificar descoberta, configuração, ativação, handshake e chamada segura em fixtures isoladas; distinguir falha de modelo/provider de falha MCP. Preservar imagens, configuração, dados e owners de outros serviços.
- [ ] Integrar com a release nativa de [F5.0](./POSITRONIC_F5_0_EXECUTION_PLAN.md) e registrar resultados e limitações por plataforma. Catálogo, distribuição e testes de MCP não concluem F5 nem alteram IaC de Percival.

## Reconexão e recuperação MCP

O [registro anterior de reconexão e OOM](./deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md) contém evidências do deployment Docker e pendências não encerradas. F6 absorve apenas sua integração MCP:

- [ ] Em fixtures isoladas, testar reconexão limitada com falha persistente e recuperação, leituras de status/eventos sem aquisição, identidade do Engine e isolamento de ownership por Location; preservar owners vivos e estados ambíguos.
- [ ] Medir recursos sob falha e após reconexão na integração nativa; registrar limites da prova, sem reproduzir chamadas de provider com resultado incerto nem executar limpeza histórica de imagens.
- [ ] Qualificar readiness por handshake e chamada segura, mantendo separados problema de provider, servidor MCP e consumo de memória. A investigação causal de OOM pertence ao [plano 0037](./POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md).
