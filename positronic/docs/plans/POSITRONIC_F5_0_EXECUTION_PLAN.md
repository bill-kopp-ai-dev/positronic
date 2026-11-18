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

## Comandos de projetos — issues 0035 e 0036

As correções e fixtures históricas estão no [registro encerrado](./closed/POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md). As issues permanecem abertas até evidência por critério; o encerramento do plano anterior apenas transfere sua execução.

- [ ] Verificar `/projects-list` com entrada vazia e rejeição de `*`, flags e argumentos; comprovar registry autoritativo e apresentação de cápsulas ilegíveis.
- [ ] Verificar `/project-open` por nome, chave e caminho; inexistência, indisponibilidade e erro de transporte; autorização do operador e negação de origem não autorizada.
- [ ] Distinguir seleção persistida, projeto por sessão e destino Home; confirmar que falha de Journal não mascara abertura nem produz escrita indevida.
- [ ] Qualificar parser e fluxos na TUI da release nativa, saúde e MCPs; identificar build, launcher, serviço e HOME. Registrar fixtures e resultados por issue, além de rollback antes de qualquer transição autorizada. Fechar cada issue somente com seus critérios demonstrados.

## Diagnóstico e publicação VCS

O [registro encerrado](./closed/POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md) preserva implementação e resultados históricos, inclusive limites P3/P4 e P5 no ambiente então testado. A transferência não declara paridade nativa nem dispensa lacunas pertinentes.

- [ ] Conciliar P3/P4 com código e evidências existentes, reutilizando testes válidos; cobrir lacunas pertinentes de preflight: permissão negada pelo UID efetivo, Bun ausente, timeout/resposta truncada, vazamento de descritores, compatibilidade com executor antigo real e ausência de rede quando exigida pelo contrato. Registrar teste ou justificativa para cada item.
- [ ] Exercitar roteiro conversacional em fixture com tools reais: diagnóstico antes de correção, preservação de checks e recovery pelo pedido original; registrar resultado e limites, sem publicar ou repetir operação real sem pedido.
- [ ] Qualificar descoberta, tools, CLI, skills, policy e recibos com processo nativo e executor existente; verificar distribuição/upgrade em HOME isolado e preservar grants, credenciais e compatibilidade antes de qualquer mudança na ponte. Registrar identidade da release e evidências separadas de fixture e instalação.
