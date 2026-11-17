# Plano F5.0 — Release e operação nativa do Positronic

**Status:** planejamento; implementação e qualificação da transição pendentes. A [ADR 0057](../decisions/0057-native-agent-runtime.md) é a autoridade. O [plano anterior](./deprecated/POSITRONIC_F5_0_EXECUTION_PLAN.md) preserva os requisitos e evidências históricos; seus gates de imagem/Compose para o agente não são critérios atuais. A instalação Docker existente permanece operacional até transição autorizada.

## Entregas e critérios

- [ ] Inventariar os consumidores de runtime, identidade, sessão V1/V2, TUI, projetos, journal, memória, tools, credenciais, MCP e ponte host; distinguir código disponível de suporte nativo comprovado. Preservar `opencode serve` como autoridade e um único owner por HOME.
- [ ] Definir e implementar instalação e distribuição nativas reproduzíveis, versões e upgrades, a partir de `positronic/scripts/positronic-native-build.py` e `positronic-native-install.py`. Qualificar dependências, assets, identidade de build, plataformas e arquitetura efetivamente suportadas; não presumir paridade com o build OCI.
- [ ] Qualificar launcher, serviço Linux e boot configurado, saúde, logs, limites de recursos e diagnóstico de falhas, além de TUI e attach locais/remotos conforme contratos efetivos. Preservar configuração e credenciais; não expor endpoints desnecessariamente.
- [ ] Preservar MCPs em Docker: validar Engine selecionado, ownership e conexões, permissões, recibos e integração da ponte VCS/policy/manutenção antes de substituí-la. Percival segue independente.
- [ ] Exercitar sessões V1/V2, seleção de projeto, Journal, memória, tools e recuperação com fixtures; integrar as issues abertas e seus planos. OOM e desempenho exigem medições próprias; execução nativa não é prova de correção.
- [ ] Planejar transição com inventário de sessões, jobs, leases e entradas pendentes, backup consistente, compatibilidade de dados após escrita e retorno ensaiado. Instalação, migração de HOME e restart requerem autorização operacional no momento apropriado.
- [ ] Reavaliar requisitos remotos, documentação, suporte e distribuição do plano histórico, vinculando cada requisito aceito à implementação e evidência correspondente. Não declarar F5 concluída por uma instalação local.

A IaC existente continua para Percival e MCPs. A estratégia IaC específica do agente será revista após a refatoração, sem impor uma nova arquitetura nesta etapa.
