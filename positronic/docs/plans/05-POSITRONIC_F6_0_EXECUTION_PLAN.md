# Plano F6.0 — Catálogo e gestão de servidores MCP

**Status:** planejamento. Sob a [ADR 0057](../decisions/0057-native-agent-runtime.md), o agente executa no host e MCPs permanecem Dockerizados. O [plano histórico](./deprecated/POSITRONIC_F6_0_EXECUTION_PLAN.md) conserva o desenho anterior e os requisitos a reavaliar.

A integração da release nativa com Engine, lifecycle, ponte existente, readiness, isolamento e reconexão foi tratada no [Plano 3, etapa 4](./closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md), encerrado administrativamente com pendências registradas. O [registro anterior](./deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md) permanece histórico. A investigação causal de OOM está registrada no [Plano 2](./closed/02-POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md), também encerrado administrativamente sem determinar a causa. F6 continua ativo e deve considerar esses limites.

## Entregas próprias de F6

- [ ] Reavaliar requisitos de catálogo público, metadados, curadoria e distribuição do plano histórico; definir schema, proveniência, pins e validações antes de publicação. Distinguir suporte existente de interface efetivamente oferecida.
- [ ] Definir e implementar o gestor e catálogo para as capacidades novas aceitas, reutilizando inventário, autorização e interfaces `/mcp` e `positronic mcp server` quando adequados. Preservar isolamento de Location, ownership, grants, recibos, credenciais e a distinção entre build, scan, autorização e ativação.
- [ ] Qualificar as funcionalidades novas de descoberta, configuração e distribuição com fixtures isoladas e a release suportada; registrar resultados e limites por plataforma. Preservar imagens, configuração, dados e owners de outros serviços. Publicação e mudanças em ambientes operacionais exigem escopo autorizado.
