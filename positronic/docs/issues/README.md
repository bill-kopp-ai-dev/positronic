# Issues — acompanhamento e arquivo

Revisão documental de 2026-10-25. As atividades dos quatro registros que
estavam fora de `closed/` foram analisadas junto aos planos e relatórios
vinculados. O [plano consolidado de aceite nativo/MCP](../plans/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md)
passa a ordenar o trabalho restante e contém a matriz de origem/destino.

## Trabalho corrente

| Issue | Estado registrado | Próxima atividade / responsável |
| --- | --- | --- |
| [0015 — boot do broker e lifecycle MCP](./0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md) | Correções implantadas; aceite operacional em aberto | N1: agente reconcilia evidência W.b; N2: prepara baseline; N3: boot nativo com MCP em janela coordenada; N4: operador completa apenas os critérios humanos faltantes; N5: fechamento |

A 0015 continua aberta. Seu relatório inicial e a etapa 6 da 0023 repetiam
boot/W.b como pendências. O runbook e o smoke F3.0.1 declaram W.b 4/4,
enquanto o relatório 0017 distingue probe direta de aceite humano TUI.
N1 resolve essa divergência antes de programar repetição. Nenhum reboot,
teste de produto ou novo aceite foi executado nesta reorganização.

## Registros arquivados nesta revisão

| Registro | Resolução anterior | Destino das atividades |
| --- | --- | --- |
| [0023 — ciclo de vida da prova F4.0.2](./closed/0023-f402-cancelled-by-input-drift-and-reboot.md) | Resolvida em 22/10; auditoria, bundle e encerramento entregues | Plano individual também arquivado; etapa 6 absorvida por N1–N5, sem reabrir P1–P7 |
| [0024 — lifecycle na fixture TUI](./closed/0024-tui-route-tests-missing-plugin-lifecycle.md) | Resolvida em 22/10; fixture compartilhada e regressões aprovadas | Cobertura existente reutilizável; nenhum backlog de implementação desta issue |
| [0025 — PID reciclado em FileLock](./closed/0025-file-lock-pid-recycle-false-live-owner.md) | Resolvida e implantada em 23/10; ADR 0051 | Instalação é base de N2/N3; diagnóstico de lock órfão continua em F5.F5 |

O [plano 0015 já arquivado](../plans/closed/POSITRONIC_ISSUE_0015_BROKER_BOOT_AND_MCP_LIFECYCLE_PLAN.md)
preserva o desenho e a execução; seus aceites residuais passam ao consolidado.
O [plano 0023 arquivado](../plans/closed/POSITRONIC_ISSUE_0023_PROOF_LIFECYCLE_PLAN.md)
preserva as etapas 1–5 concluídas e a delegação da etapa 6.

## Demais registros históricos

Os demais documentos em [closed/](./closed/) conservam o status e os limites
registrados. Arquivamento não equivale a afirmar cobertura de todos os
cenários: as issues 0019–0022, por exemplo, registram diferimentos de F3.
Esta revisão não os transforma em testes executados nem cria uma nova
campanha para as atividades já encaminhadas aos planos de fase.

[F5.0](../plans/POSITRONIC_F5_0_EXECUTION_PLAN.md) mantém distribuição,
installer, doctor e aceites herdados; [F6.0](../plans/POSITRONIC_F6_0_EXECUTION_PLAN.md)
mantém catálogo/Manager/executor MCP OCI. O consolidado trata o aceite da
ponte nativa existente, com suas dependências e evidências separadas.

Convenção: manter incidentes em investigação/validação neste diretório;
arquivar em `closed/` quando resolvidos ou substituídos com encaminhamento
explícito. Preservar relato, adendos e evidências e atualizar os links ao mover.
