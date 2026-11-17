# Plans — alternative-positronic

## Índice vigente — revisão de 2026-11-17

A [ADR 0057](../decisions/0057-native-agent-runtime.md) define agente nativo; MCPs e Percival permanecem em Docker. O deployment Docker existente é operacional até a transição. As tabelas históricas abaixo preservam nomenclatura e estados da época, não prevalecem sobre este índice.

| Plano ativo | Situação |
|---|---|
| [F5 — release nativa](./POSITRONIC_F5_0_EXECUTION_PLAN.md) | Planejamento; transição, instalação e qualificação pendentes; IaC do agente será revista depois. |
| [F6 — gestão MCP](./POSITRONIC_F6_0_EXECUTION_PLAN.md) | Planejamento da integração nativa com MCPs Docker. |
| [Issues 0035](./POSITRONIC_ISSUE_0035_PROJECT_SLASH_REGISTRY_PLAN.md) e [0036](./POSITRONIC_ISSUE_0036_PROJECT_COMMANDS_AND_RUNTIME_PLAN.md) | Correções parciais/fixtures; verificação na release nativa pendente. |
| [Estabilização 0037–0040](./POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) e [memória 0037](./POSITRONIC_ISSUE_0037_MEMORY_REMEDIATION_PLAN.md) | Implementação e diagnóstico/qualificação nativos pendentes. |
| [Reconexão MCP e OOM](./POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md) | Evidência Docker histórica; limites e integração nativa pendentes. |
| [VCS e diagnóstico](./POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md) | Implementações e testes parciais; conciliar pendências e qualificar integração nativa. |
| [Skill Docker/MCP](./POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | Atualização e distribuição para host nativo pendentes. |
| [Runbook P6](./POSITRONIC_P6_RECOVERY_RUNBOOK.md) | Apenas para recuperação da instalação Docker existente, quando aplicável. |

Os registros concluídos estão em [closed](./closed/); os planos F5/F6 anteriores, cujo desenho pressupunha agente OCI, estão em [deprecated](./deprecated/). Conclusão histórica não comprova qualificação nativa. O índice abaixo é histórico.

## Índice histórico


| Plano | Status | Fase |
|---|---|---|
| [Issue 0035 — fluxos slash de projetos e registry](./POSITRONIC_ISSUE_0035_PROJECT_SLASH_REGISTRY_PLAN.md) | P0–P3 verificadas em fixture isolada em 2026-11-13; instalação operacional pendente | Qualificação da release instalada de Projects |
| [VCS — requisitos de checks, diagnostico e fluxo de publicacao](./POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md) | planejado em 2026-11-12; implementacao nao iniciada | Inspecao sem efeitos, diagnostico acionavel, tools/CLI e skills de publicacao/policy |
| [Workflow skill para Docker direto e MCP Positronic](./POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md) | planejado em 2026-11-13; template e skill instalada ainda não atualizados | Fonte versionada, build/scan/SBOM direto, autorização local, pin CAS e distribuição da Global Skill |
| [Acesso administrativo ao Docker do host](./closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md) | planejado; ADR 0055 aceita em 2026-11-09; implementação/implantação não iniciadas | CLI/Buildx/Compose e socket direto, ownership OCI, conformance, redução da ponte e atualização com rollback |
| [Issue 0033 — referências de imagens construídas](./closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md) | concluído em 2026-11-09; P0–P6, implantação OCI e prova offline Notes concluídas | Nome reservado, manifesto verificado, consumo por builds seguintes, diagnóstico de bases locais e remoção seletiva |
| [Issue 0032 — diagnóstico do executor host](./closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md) | concluído; evidência Notes conciliada em 2026-11-09 no plano 0033 | Diagnóstico de builds e VCS, receita efetiva e administração de policy pelo agente |
| [Remediação das issues 0026–0028](./closed/POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md) | concluído e arquivado em 2026-11-08; 0026, 0027 e 0028 resolvidas; incidente da prova registrado e projeção retraída | Journal: qualidade/proveniência e erros; manutenção de imagens pelo agente OCI |
| [Issue 0031 — publicação de código pelo agente OCI](./closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md) | arquivado em 2026-11-08; C1–C9 atendidos, issue resolvida e implantação OCI verificada | Publicação de commits em repositório remoto allowlisted, sem credencial no container |
| [Stage-2 S2-AP](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md) | concluído e arquivado em 2026-11-08; registro técnico principal | remediação de código/CI/MCP e qualificação local |
| [POSITRONIC_F0_EXECUTION_PLAN.md](./closed/POSITRONIC_F0_EXECUTION_PLAN.md) | entregue | F0 — Skeleton + Sync Infra |
| [POSITRONIC_F1_EXECUTION_PLAN.md](./closed/POSITRONIC_F1_EXECUTION_PLAN.md) | concluído (F1.1--F1.8); pendências delegadas para [planos específicos](#plans-por-capability) | F1 — Projects + Journal + Goals + Schedules + Permissive |
| [POSITRONIC_F2_EXECUTION_PLAN.md](./closed/POSITRONIC_F2_EXECUTION_PLAN.md) | implementação concluída; pendências delegadas para [MCP plan](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md), [Schedule Preapproval](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) e F3.5 | F2 — MCP Docker + Skills Workshop + Memory Graphify + TUI |
| [POSITRONIC_F3_EXECUTION_PLAN.md](./closed/POSITRONIC_F3_EXECUTION_PLAN.md) | enxuto após divisão em 19/10/2026; cobre F3.0 (aceites herdados), F3.8 (fork patched), F3.A (Dockerização) e F3.4 (Skills local); referência arquivada em [closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md](./closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md) | F3 — Reestruturação, Dockerização, Identidade/HOME, Fork patched |
| [POSITRONIC_F4_0_EXECUTION_PLAN.md](./closed/POSITRONIC_F4_0_EXECUTION_PLAN.md) | arquivado em 22/10/2026; novo em 21/10/2026; reconciliação do core com a estratégia IaC reformulada (F4.0.1) e prova do agente em container persistente com boot real (F4.0.2) concluída, com `positronic-broker-native.service` como autoridade corrente | F4.0 — Reconciliação e prova do agente em container persistente |
| [POSITRONIC_F5_0_EXECUTION_PLAN.md](./deprecated/POSITRONIC_F5_0_EXECUTION_PLAN.md) | novo em 19/10/2026 como F4; renumerado para F5.0 em 21/10/2026; absorve release pipeline (F3.3), boot (F3.2), install/upgrade (F3.C), operação (F3.7), remoto (F3.5) e doc site (F3.6) | F5.0 — Release, IaC, Instalação, Operação, Remoto e Documentação |
| [POSITRONIC_F6_0_EXECUTION_PLAN.md](./deprecated/POSITRONIC_F6_0_EXECUTION_PLAN.md) | novo em 19/10/2026 como F5; renumerado para F6.0 em 21/10/2026; absorve MCP App Store aberta (F3.D); referência arquivada em [closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) | F6.0 — MCP App Store aberta |
| [POSITRONIC_F5_MCP_CATALOG_REFACTOR.md](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) | histórico; substituído pela capability MCP com broker Positronic e pelo F6.0 atual | arquivado |
| [POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md](./closed/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md) | encerrado em 2026-11-08 como substituído pela operação Docker; limites da prova nativa e de W.b preservados | Aceite operacional nativo/MCP |
| [POSITRONIC_ISSUE_0023_PROOF_LIFECYCLE_PLAN.md](./closed/POSITRONIC_ISSUE_0023_PROOF_LIFECYCLE_PLAN.md) | arquivado em 25/10/2026; issue resolvida em 22/10, etapas 1–5 concluídas; etapa 6 absorvida pelo plano consolidado | Manutenção F4.0 — histórico |

Reorganização das issues em 25/10/2026: ver [índice de issues](../issues/)
e a matriz de atividades do plano consolidado. As issues resolvidas 0023,
0024 e 0025 foram arquivadas. Em 2026-11-08, a 0015 foi encerrada
com os limites registrados no plano consolidado arquivado.

Escopo de execução revisto em 25/10/2026: o plano consolidado e os planos
F5.0/F6.0 usam CI, fixtures e hosts locais. Provisionamento, deploy e testes
do agente em VPS estão excluídos das atividades e dos aceites atuais.

## Plans por capability

Melhorias, refactors e novos comportamentos de uma capability específica
vivem em **plans individuais**, ao lado dos F-plans, no formato
`POSITRONIC_CAPABILITY_<NAME>_PLAN.md`. Eles existem para dar
rastreabilidade por feature sem poluir o plano de fase.

| Plan | Capability | Status |
|---|---|---|
| [Grants automáticos para projetos registrados](./closed/POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md) | Registro do Projects como fonte dos grants VCS/imagens; defaults host, resolução canônica e scan de imagem existente | arquivado em 2026-11-08; P0–P6 e C1–C17 concluídos, qualificados e implantados; Notes e outros projetos verificados |
| [Descoberta de capacidades e tools nativas](./closed/POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md) | Contexto dinâmico, descoberta, tools VCS e manutenção de imagens sobre o executor host existente | arquivado em 2026-11-08; P1–P5 concluídos e release implantada; cobertura por projeto foi ampliada e qualificada no plano de grants registrados |
| [POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md](./closed/POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md) | `experimental.positronic.memory.*` + `experimental.positronic.dream.*`: plano histórico; superfície e storage atualizados pelo plano Memory Navigator | histórico; supersedido nos pontos conflitantes |
| [POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md) | `experimental.positronic.memory.*` + `experimental.positronic.dream.*`: storage local, operações de grafo, HTTP e `/memory-navigator` | MN0–MN6 concluídos; issue 0012 corrigida no workspace; evidências e limites registrados |
| [POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md) | `/memory-navigator`: status compacto, List/Graph, inspeção progressiva, confirmações e responsividade | implementado; validação registrada no relatório de execução |
| [POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) | `agent.identity.read`: persistencia e contexto global | arquivado em 2026-10-17; runtime final + identity + harness + templates + `positronic-dev.sh` + HOME real + cap doc 100% entregues; 42 testes verdes / 234 expect / 0 fail no package `positronic-global-agent`. Único item genuíno (smoke pós-instalador F3 do agente global em HOME real) delegado para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R15 |
| [POSITRONIC_CAPABILITY_JOURNAL_PLAN.md](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) | `experimental.positronic.project.journal.note.*`: bundle OKF, bridge Memory, writers, manutenção e `/journal-navigator` | arquivado em 2026-10-17; 21 épicos J-1..J-21 entregues; G5 validado em HOME isolado (renderer OpenTUI + HttpApi TCP autenticado); 263 testes verdes / 1.488 expectativas / 37 snapshots. 4 gates humanos (G2 HOME real + ADR 0029 purge + revisão humana das 117 entradas + política quota+retensão Memory) delegados para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R13 |
| [POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md) | Plano detalhado da etapa II do Journal: bridge Memory + outbox/recovery (J-7.1/2/4/6/7), arquivar/restaurar (J-7.3), inventário do legado (J-8.1), reconciliação idempotente (J-8.3/4) e aceite G2 em fixture (J-5.5) | arquivado em 2026-10-17; Bridge mínima (A) + outbox/recovery (C/D) + lifecycle (E) + inventário dry-run (F/G) + fixture pipeline (H) entregues em fixture. Itens genuínos (restore com nova `evidenceID` + recovery retract após archive + `Reconciliation.apply` fora de dry-run + pipeline integrado em ordem 3→1→5→2→4) delegados para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R11 |
| [POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md](./closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md) | Relatório de execução da J-16 (cadências, política e disco); Heartbeat singleton, TaskStore compartilhado, memory-maintenance/-care globais, quotas e `retain-all-until-policy` | entregue |
| [POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | `/journal-navigator`: menu `m` com composição cliente, filtros sobrepostos, proteção/revisões preservadas e Restore com releitura e confirmação por etapa; sem nova API | arquivado em 2026-10-17; runtime implementado (P.1..P.4 + T.1..T.10 + D.1..D.5); 144 testes do package + 24 HTTP testes + 58 testes TUI focados (25 snapshots em 5 resoluções) verdes. 5 itens genuínos (D.6 + regressão TUI completa + verificações globais + cobertura adversarial §6.2 + cobertura visual §6.3) delegados para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R14 |
| [POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | Issue 0013: corrigir a ponte Journal↔Memory, diagnósticos aditivo, claim restrito, atualização Navigator sem F6.0, composição por revisão, ADR 0024 com indisponibilidade/recuperação | arquivado em 2026-10-17; 100% implementado (P1-P6 [x]); 263 testes verdes / 1.488 expectativas / 37 snapshots. **0 itens genuínos em aberto** (limit documentado é caminho de HOME real do operador; sem item R — análogo a `ISSUE_0011`) |
| [POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md) | Skill global `memory-navigation-workflow`: orientar agente a consultar/gravar conhecimento persistido do projeto com isolamento, proveniência e verificação atual | arquivado em 2026-10-17; SW0/SW1/SW2/SW4 entregues; SW3 parcial (seed em HOME + descoberta testada em 2 projetos + tool sem slash automático); SKILL deployada em `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md` (0600, 5.9KB). SW3.1 (avaliação supervisionada com agente) delegado para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R12 |
| [POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_UX_PLAN.md](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_UX_PLAN.md) | `/journal-navigator`: layout adaptável, lista legível, conteúdo primeiro, mover guiado e saúde organizada; [execução e evidências](./closed/POSITRONIC_JOURNAL_NAVIGATOR_UX_EXECUTION_REPORT.md) | implementado e validado |
| [POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) | `/agent-harness`: AGENTS/SOUL/USER, editor externo, CAS, snapshots e autoridade local | implementado, validado em fixture e publicado |
| [POSITRONIC_CAPABILITY_AGENT_HARNESS_VISUAL_REFACTOR_PLAN.md](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_VISUAL_REFACTOR_PLAN.md) | `/agent-harness`: leitura Markdown, layout adaptável, índice, busca e ações visíveis | implementado e validado no workspace |
| [POSITRONIC_CAPABILITY_PROJECTS_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) | `experimental.positronic.project.*` | arquivado em 2026-10-17; itens 1–4 concluídos; reconciliação upstream e `orphans()` verificados no [plano residual consolidado](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) |
| [POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) | `project.create`: padrao `$HOME/Projects` em dev e prod | arquivado em 2026-10-17; runtime concluído; smoke pós-instalador F3A movido para o DoD de [POSITRONIC_F3_EXECUTION_PLAN](closed/POSITRONIC_F3_EXECUTION_PLAN.md) |
| [POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) | `experimental.positronic.project.delete`: remoção física do diretório com guard rail "fechado primeiro", tecla `Shift+D` na TUI, `confirm-delete`, slash `/project-delete`, CLI `projects delete`, HTTP `DELETE …/delete` | arquivado em 2026-10-17: 100% implementado (audit cruzado confirmou Registry/HTTP/CLI/slash/TUI/tests) |
| [POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) | `experimental.positronic.project.clone`: clone de repositório remoto com capsule sobreposta, fail-closed, opcional commit bootstrap, `analyzeClone` read-only para pre-fill do `project-bootstrap` | arquivado em 2026-10-17; registry/CLI/slash concluídos; gaps HTTP foram consolidados como R3' e implementados no [plano residual](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) |
| Pendências Projects R1–R3' (consolidadas) | `experimental.positronic.project.*`: reconciliação upstream, `orphans()` e paridade HTTP de clone | R1, R2 e R3' concluídos; smoke pós-instalador foi incorporado ao DoD F3, conforme o [plano residual consolidado](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) |
| [POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md) | Issue 0008: `wake_session` é pulado quando `projectPath` da agenda difere do diretório de uma sessão `global`. Implementação 100% entregue (`runtime.ts:42` libera sessão global, log estruturado, 3 cenários HTTP de regressão: global-aceita, outro-rejeita, deny-projeto) | arquivado em 2026-10-17; 7 testes HTTP verdes (`httpapi-positronic-schedule.test.ts`); item genuíno (smoke com ferramenta externa observável) delegado para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R10 |
| [POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Remoção da criação e edição de grants na TUI `/schedule-workshop`. Implementação 100% entregue (`bindings.ts` sem `n`, `a → grants`, modo `grants-view` + painel `grants-view.tsx`, footer/help alinhados) | arquivado em 2026-10-17; SC0-SC3 entregues; 13 testes TUI verdes (`schedule-workshop.test.tsx`); item genuíno (smoke UX manual com `a` read-only + edição + retry + delete na TUI real) delegado para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R10 |
| [POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) | `experimental.positronic.schedule.*`: grants pré-aprovados por automação, contexto limitado ao run e recuperação auditada de bloqueios | arquivado em 2026-10-17; 5 épicos 100% entregues (fingerprint revision-bound, contexto Effect por run, `blocked` recuperável, retry explícito por `runID`, audit sem payload); 34 testes do package `positronic-schedule` + 7 HTTP + 13 TUI verdes; item genuíno (smoke holístico dos 6 cenários encadeados) delegado para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R10 |
| [POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md](./closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md) | `experimental.positronic.skill.workshop.*`: renomear para `skill-workshop`, batizar Global/Local Skills, fluxo humano de criação com meta-skill `skill-creator` | concluído |
| Rascunho de refatoração Skills (excluído) | `experimental.positronic.skill.*` (F5.0): workflow skills, classes Global/Local, hierarquia `/skill-*` e TUI `/skill-workshop` | rascunho duplicado, excluído em 2026-10-17; decisões incorporadas ao [plano de execução arquivado](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) |
| [POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) | Plano de execução da F5.0: 7 épicos (slash+CLI, services+flag, TUI, rotas HTTP, componentes, ADR+docs, README) | arquivado em 2026-10-17; F5.0 concluído; 8 gaps saneados em 2026-09-22; 3 das 4 "Próximas etapas" resolvidas; ADR 0029 (process.exitCode preservation) aceita em R8 do [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) |
| [POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | Issue 0011: descoberta/instalação/aprovação de SKILL.md não deve registrar comando humano; skills continuam acessíveis via Skill.Service, listagem HTTP, contexto `available_skills` e tool `skill` | arquivado em 2026-10-17; 100% implementado (separação verificada via `command/index.ts` + ACP; smoke de descoberta coberto por `test/cli/acp/skills.test.ts` com LLM stub) |
| [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) | Agregação multi-capability das pendências remanescentes: `project.*` (R1-R7), `skill.*` (R8, R12), `mcp.*` (R9), `schedule.*` (R10), Journal (R11, R13), Navigator (R14) e aceite F3B (`agent.*`, R15) | F3A (antigo R7) movida para o DoD de [POSITRONIC_F3_EXECUTION_PLAN](closed/POSITRONIC_F3_EXECUTION_PLAN.md); R2 e R3' implementados; demais itens continuam rastreados neste plano |
| [POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md](./closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md) | `/skills-navigator`: refatoração dedicada (3 abas principais + 3 sub-tabs detail, edição via `$EDITOR`, ConflictView e chrome contextual). | rascunho v2 (superado pelo F5.0 entregue em `/skill-workshop`) |
| [POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md](./closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md) | `/skill-workshop`: refinamento visual da Skills Navigator, alinhado ao chrome, densidade, rows, tabs e cards do `/projects-navigator` | concluído em 2026-09-24 |
| [POSITRONIC_CAPABILITY_MCP_PLAN.md](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | `experimental.positronic.mcp.*`: broker Positronic, imagens locais, servidores Globais/Locais e gestão completa pela TUI | arquivado em 2026-10-17; E0-E4 entregues (broker v2, 28 servidores managed, 4 endpoints HTTP tipados, refreshKey, TUI `/mcp` + feature flags, uninstall v1); testes verdes (28+14+2); item genuíno restante (smoke E2E 4 servidores do Percival Bench) delegado para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R9 |
| [POSITRONIC_MCP_CONTAINER_NAMING_PLAN.md](./closed/POSITRONIC_MCP_CONTAINER_NAMING_PLAN.md) | Nomes Docker legíveis por `server.id`, preservando UUID/CID/labels como identidade de ownership | concluído e arquivado em 2026-10-20; testes, typecheck e smoke Docker aprovados |
| [POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) | `experimental.positronic.mcp.*`: transições Global/Local guiadas, seleção amigável de projetos e aplicação segura pelo backend | arquivado em 2026-10-17; DoD 100% entregue (serverId reconciliação + 4 endpoints + fingerprint check + tipados OpenAPI); item genuíno (smoke operacional do bench) delegado para [CAPABILITIES_RESIDUAL_PLAN](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) R9 |
| [POSITRONIC_MCP_TUI_SURFACE.md](closed/POSITRONIC_MCP_TUI_SURFACE.md) | histórico da TUI read-only F6.4 | arquivado |
| [POSITRONIC_CAPABILITY_TUI_PROJECT_INDICATOR_PLAN.md](./closed/POSITRONIC_CAPABILITY_TUI_PROJECT_INDICATOR_PLAN.md) | `experimental.positronic.project.opened` (consulta existente): indicador do projeto ativo nas telas Home e Chat e branding `<positronic>_` no rodapé; ADR de apresentação + catálogo na família existente | concluído e arquivado em 2026-11-08; implementação e testes registrados; aceite visual confirmado pelo operador |

Convenção para criar um plan individual:

- Melhorias independentes podem usar o sufixo `<NAME>_<MELHORIA>`, com um
  arquivo por implementacao, como `PROJECTS_DEFAULT_PATH`.
- **Nome do arquivo:** `POSITRONIC_CAPABILITY_<NAME>_PLAN.md`, onde
  `<NAME>` é o namespace em MAIÚSCULAS (ex.: `PROJECTS`, `JOURNAL`,
  `GOAL`, `SCHEDULE`, `POLICY`, `MCP`, `WORKSHOP`, `MEMORY`, `DREAM`,
  `AGENT`).
- **Estrutura mínima** (ver template em qualquer plan já criado):
  1. Contexto e motivação
  2. Estado atual (links para a capability em
     `../capabilities/<namespace>.md` e a ADR vigente)
  3. Escopo (o que entra / o que fica fora)
  4. Mudanças propostas (lista numerada, cada item vinculado a uma ADR
     ou a um item do checklist)
  5. Plano de testes (comandos exatos + cenário manual)
  6. Definition of Done
  7. Rollback / plano B
  8. Status atual e histórico de mudanças
- **Status:** o plan passa por `rascunho → em aprovação → em execução →
  concluído`. Status é atualizado pelo agente ao final de cada item da
  checklist, com data e commit hash.
- **Quem cria:** o agente, **antes** de tocar código de uma capability
  nova ou modificação estrutural de uma existente.
- **Quem consome:** o operador (para priorização) e o próprio agente
  (como checklist de execução).
- **Relação com F-plans:** os F-plans (F0–F3) continuam existindo e
  descrevem fases inteiras. Os plans por capability são **filhos** dessas
  fases e podem ser concluídos fora de ordem, desde que mantenhamos a
  invariante "código alterado → plan individual correspondente já
  existia ou foi atualizado no mesmo PR".

## Cobertura completa

As quatro fases juntas cobrem o projeto todo:

```
F0 → F1 → F2 → F3
 │
 │     └─ Features funcionais (Projects, Journal, Goals, Schedules, Policy,
 │        MCP Docker, Skills Workshop, Memory Graphify, TUI Routes)
 │
 └── Release & distribuição (Installer, systemd, CI release, marketplace,
     remote access, documentation, operations)
```

| F0 | F1 | F2 | F3 |
|---|---|---|---|
| Fork config | Functional | Robust | Distributable |
| Sync scripts | Working | Hardened | Public |
| ADRs | +TUI working | +Memory full | +Marketplace |
| Docs fundacionais | +User manual | +Operator manual | +Public site |

## Convenções

- Cada F-plan tem **Definition of Done** explícita
- **Cherry-pick map** aponta para forks maduros a reusar
- Status atualizado pelo agente ao final de cada etapa
- ADRs criados durante o plan ganham numeração sequencial em `docs/decisions/`
- Toda alteração de comportamento em uma capability gera ou atualiza o
  plan individual correspondente em **antes** do código ser tocado
