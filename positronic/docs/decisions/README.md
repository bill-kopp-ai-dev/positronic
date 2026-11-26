# Decisões Arquiteturais — alternative-positronic

| # | Título | Status | Data | Fase |
|---|---|---|---|---|
| [0001](./0001-fork-strategy.md) | Evolução do fork e incorporação seletiva do OpenCode | Aceita, atualizada em 2026-11-25 | 2026-09-18 | F0 / manutenção |
| [0002](./0002-graphify-from-start.md) | Graphify from the start (diverges from positronic-dev ADR 0030) | Accepted | 2026-09-18 | F0 |
| [0003](./0003-server-mode.md) | Server mode over separate daemon | Accepted | 2026-09-18 | F0 |
| [0004](./deprecated/0004-mcp-docker-direct.md) | MCP Docker via direct docker run (no Gateway) | Superseded; ver 0004-ter | 2026-09-18 | F0 |
| [0005](./0005-project-organization.md) | Project organization (directory convention) | Accepted; Memory/Journal layout updated by 0022/0023 | 2026-09-18 | F0 |
| [0006](./0006-permissive-default.md) | Permissive default mode | Accepted | 2026-09-18 | F0 |
| [0007](./0007-projects-registry.md) | Projects registry (`@positronic/projects`) | Accepted | 2026-09-18 | F1 |
| [0008](./0008-journal.md) | Journal (`@positronic/journal`) | Legacy accepted; partially superseded by 0023 in private OKF | 2026-09-18 | F1 |
| [0009](./0009-goals.md) | Goals (`@positronic/goal`) | Accepted | 2026-09-18 | F1 |
| [0010](./0010-schedules.md) | Schedules (`@positronic/schedule`) | Accepted | 2026-09-18 | F1 |
| [0011](./0011-policy-hierarchy.md) | Policy hierarchy (`@positronic/policy-hierarchy`) | Accepted | 2026-09-18 | F1 |
| [0012](./0012-global-agent.md) | Global Agent skeleton (`@positronic/global-agent`) | Accepted | 2026-09-18 | F1 |
| [0013](./0013-skill-workshop.md) | Skills Workshop (`@positronic/skill-workshop`) | Accepted | 2026-09-19 | F2 |
| [0014](./0014-memory-graphify.md) | Memory Graphify (`@positronic/memory-graphify`) | Accepted historically; global storage contract in 0022 | 2026-09-19 | F2 |
| [0015](./0015-dream-system.md) | Dream System | Accepted historically; global runtime contract in 0022 | 2026-09-19 | F2 |
| [0016](./0016-memory-explorer.md) | Memory Explorer (`@positronic/memory-explorer`) | Service retained; global human TUI contract in 0022 | 2026-09-19 | F2 |
| [0017](./0017-global-agent-runtime.md) | Global Agent runtime remoto (`@positronic/global-agent`) | Accepted | 2026-09-19 | F2 |
| [0018](./0018-skill-management.md) | Skill management | Accepted | 2026-09-22 | F4 |
| [0019](./0019-heartbeat.md) | Heartbeat de sessão | Accepted | 2026-10-03 | HB0–HB4 |
| [0020](./0020-schedule-run-authorization.md) | Autorização limitada ao run de schedule | Accepted; ação fixa no checkout em 2026-11-26 | 2026-10-04 | F1 follow-up |
| [0021](./0021-memory-dream-runtime.md) | Memory contextual, Dream durável e recall opcional | Historical contract; global storage/surfaces superseded by 0022 | 2026-10-12 | F2 follow-up |
| [0022](./0022-global-memory-evidence.md) | Memoria global com evidencias e suportes autorizados | Accepted; MG0–MG6 cut validated | 2026-10-13 | F2 follow-up |
| [0023](./0023-journal-okf-foundation.md) | Fundação privada Journal OKF: contratos, ACL e recovery | Accepted para G0/E1 e J-1; corte em G2 | 2026-10-14 | Journal G0/G1 |
| [0024](./0024-journal-memory-source.md) | Journal como fonte de evidência na Memory global | Accepted para contrato do adaptador; publicação em G2 | 2026-10-14 | Journal J-7 |
| [0025](./0025-dream-journal-dispatch.md) | Handoff Dream e dispatcher Journal no Heartbeat | Accepted para J-10 privado opt-in | 2026-10-14 | Journal J-10 |
| [0026](./0026-journal-maintenance-policy.md) | Políticas de manutenção do Journal: expurgo, reinforce e compactação | Accepted; retenção final complementada pela ADR 0030; limiar de conexões positivas pendente | 2026-10-14 | Journal J-15/J-16/J-17 |
| [0027](./0027-journal-cadence-disk.md) | Cadências, delegação e disco do Journal | Accepted para J-16 privado opt-in; quota Memory observada e retenção conservadora | 2026-10-15 | Journal J-16 |
| [0028](./0028-journal-operational-contract.md) | Contrato operacional de manutenção do Journal | Accepted para J-17 privado; gates de produção preservados; retenção definida pela ADR 0030 | 2026-10-15 | Journal J-17 |
| [0029](./0029-process-exitcode-preservation.md) | Preservação do exit code através do formatador global do CLI | Accepted | 2026-10-17 | F0 |
| [0030](./0030-journal-retention-and-purge-policy.md) | Retenção Journal sem purge físico | Accepted | 2026-10-17 | Journal R13.2/R13.4 |

| [0031](./0031-runtime-composition.md) | Composição do runtime | Accepted | 2026-10-19 | F3.8 |
| [0032](./0032-context-extension.md) | Contexto e serviços por localização | Accepted | 2026-10-19 | F3.8 |
| [0033](./0033-session-context.md) | Prompt e ciclo da sessão | Accepted | 2026-10-19 | F3.8 |
| [0034](./0034-policy-delegation.md) | Autorização e configuração | Accepted | 2026-10-19 | F3.8 |
| [0035](./0035-dream-memory.md) | Dream, memória e Journal | Accepted | 2026-10-19 | F3.8 |
| [0036](./0036-scheduled-dispatch.md) | Schedules, Heartbeat e Goals | Accepted | 2026-10-19 | F3.8 |
| [0037](./0037-cli-commands.md) | Comandos CLI e templates | Accepted | 2026-10-19 | F3.8 |
| [0038](./0038-http-sdk.md) | HTTP V2 e SDK | Accepted | 2026-10-19 | F3.8 |
| [0039](./0039-agent-tools.md) | Tools Positronic | Accepted | 2026-10-19 | F3.8 |
| [0040](./0040-tui-capabilities.md) | Capacidades e extensões TUI | Accepted | 2026-10-19 | F3.8 |
| [0041](./0041-branding.md) | Identidade visual Positronic | Accepted | 2026-10-19 | F3.8 |
| [0042](./0042-mcp-skills.md) | MCP e descoberta de skills | Accepted | 2026-10-19 | F3.8 |
| [0043](./0043-core-boundary.md) | Fachada, adapters e locks | Accepted | 2026-10-19 | F3.8 |
| [0044](./0044-build-support.md) | Build, workspaces e suporte | Accepted | 2026-10-19 | F3.8 |
| [0045](./0045-documentation-assets.md) | Documentação e assets incorporados | Accepted | 2026-10-19 | F3.8 |

| [0046](./0046-mcp-execution-ownership.md) | Ownership MCP e serviço nativo | Accepted; alvo nativo atualizado por 0057 | 2026-10-20 | F3/F4 |

| [0047](./0047-abandon-rule.md) | Quando um teste exige trabalho adicional, abandone | Accepted | 2026-10-21 | F3.x |

| [0048](./deprecated/0048-proof-lifecycle.md) | Ciclo de vida e inputs da prova persistente | Histórica; prova OCI arquivada, ver 0057 | 2026-10-22 | F4/F5 |

| [0049](./0049-tui-project-indicator.md) | Projeto selecionado e identidade nos footers da TUI | Accepted | 2026-10-22 | F3.x |

| [0050](./0050-slash-command-surface.md) | Superfície de comandos slash | Accepted | 2026-10-22 | F3.x |
| [0051](./0051-file-lock-process-identity.md) | Identidade de processo no FileLock | Accepted | 2026-10-23 | core-boundary |
| [0052](./0052-pblabs-mcp-index-as-metadata-source.md) | Índice PBLabs de MCPs como fonte canônica de metadados | Accepted | 2026-11-02 | Stage-2 R-06 |

| [0053](./0053-trusted-vps-mcp-policy.md) | VPS dedicada, lock e política de MCPs | Accepted | 2026-11-02 | Stage-2 |
| [0054](./0054-oci-mcp-executor.md) | Executor MCP restrito para o agente OCI | Contratos tipados preservados; alvo OCI substituído por 0057 | 2026-11-05 | F5/F6 local |
| [0055](./0055-trusted-host-docker-access.md) | Positronic OCI como administrador confiável do Docker do host | Acesso ao Engine preservado; alvo OCI substituído por 0057 | 2026-11-09 | F5/F6 runtime |
| [0056](./0056-v2-model-eligibility.md) | Elegibilidade de modelos no runner V2 | Accepted | 2026-11-15 | F3 |

| [0057](./0057-native-agent-runtime.md) | Execução nativa do agente Positronic | Accepted; refatoração e transição pendentes | 2026-11-17 | Runtime |
| [0058](./0058-v2-background-shell.md) | Supervisor do shell V2 em segundo plano | Accepted no checkout; release instalada não qualificada | 2026-11-26 | Runtime |
| [0059](./0059-v2-session-delegation.md) | Delegação de subagentes da Session V2 | Accepted no checkout; release instalada não qualificada | 2026-11-26 | Runtime |

A ADR 0057 estabelece a direção nativa do agente. A ADR 0058 registra o
supervisor do shell que continua depois da espera interativa. A ADR 0055 preserva a
autorização de administração do Engine e a ADR 0054 os contratos tipados
ainda utilizados. MCPs e Percival continuam no escopo Docker próprio. O
deployment existente permanece sujeito aos seus procedimentos até o corte.

Decisões inteiramente substituídas e decisões restritas a provas históricas ficam em [deprecated](./deprecated/). Redirecionamentos preservam links antigos.

## Convenções

Cada ADR segue:
- **Status:** `Proposed` / `Accepted` / `Superseded by ADR NNNN` / `Deprecated`
- **Date:** ISO 8601
- **Phase:** F0 / F1 / F2 / F3
- **Deciders:** Bill Kopp, único owner e decisor; agentes prestam apoio técnico
- **Companions:** ADRs relacionadas (positronic-dev ou próprias)

Estrutura: Context → Decision → Consequences → Alternatives Considered → References.

## Numeração

Próximo ADR livre: `0059`. Confirmar novamente os arquivos antes de alocar.
