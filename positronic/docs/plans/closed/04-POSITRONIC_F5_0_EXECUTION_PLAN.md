# Plano F5.0 — Distribuição e operação do Positronic

> **Encerramento administrativo — 2026-11-24:** encerrado por decisão explícita do operador Bill Kopp. Este registro arquivado preserva resultados, critérios não atendidos e limites; o encerramento não afirma conclusão técnica nem qualificação que não tenha sido demonstrada.

**Status:** planejamento. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define o runtime nativo; o [plano histórico](../deprecated/POSITRONIC_F5_0_EXECUTION_PLAN.md) preserva requisitos e evidências anteriores.

A implementação e qualificação local de build, instalação, serviço, ponte, recuperação e eventual transição pertencem ao [Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md). Ele também absorve as lacunas VCS; as issues de comandos de projeto foram transferidas ao [Plano 1](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md). Consumir os resultados existentes, sem repetir entregas ou testes para encerrar F5.

## Entregas próprias de F5

- [ ] Após a qualificação local do Plano 3, reavaliar os requisitos históricos de distribuição geral, plataformas e arquiteturas, versões e upgrades, suporte, documentação, operação e attach remoto. Identificar o que está implementado, os requisitos aplicáveis e as lacunas com evidência; não inferir suporte geral a partir de Linux x64 local.
- [ ] Implementar e qualificar as lacunas aceitas de distribuição e operação para os ambientes efetivamente oferecidos; registrar limites, procedimento de instalação/upgrade/recuperação, identidade dos artefatos e evidências correspondentes. Reutilizar testes válidos dos Planos 1–3.
- [ ] Reavaliar a IaC específica do agente após a refatoração. A IaC de Percival e MCPs mantém seus próprios contratos. Concluir F5 somente quando os requisitos de distribuição aceitos e sua evidência estiverem atendidos.
