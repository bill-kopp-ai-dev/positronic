# Plano F3 — Reestruturação, Dockerização, Identidade/HOME, Fork patched

- **Status:** F3.P concluída em 2026-10-19 com [baselines e contratos registrados](../reports/POSITRONIC_F3_BASELINE_2026-10-19.md); F3.A concluída em 2026-10-19 com [relatório de Dockerização](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md); F3.4 concluída em 2026-10-19 com [relatório de Skills registry](../reports/POSITRONIC_F3_SKILLS_REGISTRY_2026-10-19.md). F3.8 concluída em 2026-10-19 com [relatório do fork patched](../reports/POSITRONIC_F38_FORK_PATCHED_2026-10-19.md). F3.0 continua aberta. F3 cobre pré-condições (F3.P), Dockerização (F3.A), gerência local de skills (F3.4), reestruturação interna (F3.8), identidade/HOME e aceites herdados (F3.0). IaC, instalação/atualização, operação, remoto, doc site e MCP App Store pertencem a [F4](./POSITRONIC_F4_EXECUTION_PLAN.md) e [F5](./POSITRONIC_F5_EXECUTION_PLAN.md)
- **Date:** 2026-09-18 (original) / 2026-10-19 (divisão em F3/F4/F5) / 2026-10-19 (decisões de execução registradas)
- **Revisão:** 2026-10-19 — pré-condições e ondas reconciliadas com D1–D4, build local separado da publicação, fronteira de workspaces esclarecida e validações tornadas verificáveis. [Relatório desta revisão](../reports/POSITRONIC_F3_PLAN_REVIEW_2026-10-19.md). Versão anterior preservada em [`closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md`](./closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md); nenhum aceite operacional novo. Decisões do operador preservadas em [D1–D4](#decisões-de-execução-registradas-em-2026-10-19)
- **Phase:** F3
- **Depends:** F1/F2, refactor de skills historicamente chamado F4 e follow-ups disponíveis. A nova fase F4 de distribuição e a fase F5 de catálogo não são pré-requisitos de F3
- **Insumo principal:** [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) — guia aprovado em 19/10/2026; F3 absorve as seções de runtime/packaging/Docker-first; F4 cobre a publicação e instalação; F5 cobre a MCP App Store

## Goal

Fechar a **fronteira interna** do Positronic para que o produto seja distribuível como imagem OCI canônica:

1. tornar o `<positronic>` um **projeto estruturalmente independente** do `source/opencode` via fork patched (F3.8), com patches mínimos, auditados e versionados;
2. entregar uma **imagem OCI candidata local** (F3.A), base da imagem oficial publicada por F4, com Dockerfile, entrypoints, healthcheck, labels OCI, paths de runtime persistentes e contrato de HOME/UID/GID/XDG;
3. preservar a **gerência local de skills** (F3.4) como fluxo interno (não distribuição), com staging, aprovação global/local, edição CAS e separação de comandos;
4. preservar os contratos da base entregue e executar os **aceites herdados** F3.0 com relatórios próprios. Os gates pós-instalação G-R7/G-R15 pertencem a F4.F4 e usam a imagem resultante de F3.

F3 **não** trata de release pipeline, IaC, instalação/upgrade, operação, remoto, doc site (F4) nem MCP App Store (F5). O objetivo aqui é entregar a **imagem dockerizada** com a fronteira interna bem definida, deixando que F4 e F5 cuidem da distribuição e do ecossistema.

**Numeração:** “Skills F4” nos registros arquivados designa o refactor de
skills já entregue. “F5 Catalog/Gateway” designa a proposta histórica
substituída pela ADR 0004-ter. As fases ativas F4 (distribuição) e F5
(MCP App Store) são os planos novos, sem mudança retroativa desses aceites.

As revisões anteriores à execução de F3.P são documentais. Os resultados de
checks locais novos estão no [baseline de 19/10](../reports/POSITRONIC_F3_BASELINE_2026-10-19.md);
os testes/smokes das entregas herdadas citados abaixo são históricos. A
[revisão dos planos arquivados](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
e a [inspeção do código](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
permanecem como evidência, com snapshot
`d4769a17baa93ababd7635641f7e1442dfbc5169` (superprojeto) e
`83ac953e4599944b195feb43cb4f57d80467eb8f` (fork `source/opencode`).

## Precedência das decisões e resultado da auditoria

Aplicam-se as revisões normativas de cada ADR e as substituições explícitas.
Exemplos e estados históricos nos ADRs iniciais não restauram contratos já
substituídos. F3 distribui os contratos vigentes; mudar autoridade, storage,
política ou dependência significativa exige decisão antes de implementar.

| Decisões auditadas | Contrato vigente e impacto em F3 |
|---|---|
| [0001](../decisions/0001-fork-strategy.md) | Sync/cherry-pick upstream manual sob demanda, com atribuição no reuso. Release não agenda rebase nem confunde artefato upstream com Positronic. |
| [0002](../decisions/0002-graphify-from-start.md), [0014](../decisions/0014-memory-graphify.md), [0021](../decisions/0021-memory-dream-runtime.md), [0022](../decisions/0022-global-memory-evidence.md) | Graphify default local e SQLite explícito, sem failover. Um storage global em `$POSITRONIC_HOME/memory`; grafos experimentais não são importados. O desenho inicial por projeto e o servidor Graphify obrigatório são históricos. |
| [0003](../decisions/0003-server-mode.md) | `opencode serve` é a autoridade. Na imagem, Docker supervisiona esse processo; a integração de boot/Compose é F4.F3. TUI usa HTTP/SSE e transportes existentes. Sem daemon, socket ou bridge novos por pressuposição. |
| [0004](../decisions/0004-mcp-docker-direct.md) → [0004-bis](../decisions/0004-bis-mcp-docker-catalog.md) → [0004-ter](../decisions/0004-ter-mcp-local-broker.md) | Prevalece o broker Positronic com Docker Engine/CLI, inventário/perfis v2, imagem local fixa e `--pull=never`. Instalação desativada; catálogo OCI/Gateway não integra o runtime. **A MCP App Store aberta é entrega de F5**, não de F3. |
| [0005](../decisions/0005-project-organization.md), [0007 §6](../decisions/0007-projects-registry.md#6-active-project-tracking) | Projetos em `$POSITRONIC_PROJECTS/Projects/<name>`; default do pai é `$HOME`. Identidade por path canônico. Sessão > env válido > seleção persistida; global explícito ignora fallbacks. Seleção não concede acesso. |
| [0006](../decisions/0006-permissive-default.md), [0011](../decisions/0011-policy-hierarchy.md) | Policy persistida permissiva quando ausente; `deny` explícito prevalece, inclusive sobre `trust: full` e grants. Ações operator-only mantêm gates próprios. Audit append-only, sem payloads/segredos. Rotação/retenção do audit ainda requer entrega (F4). |
| [0008](../decisions/0008-journal.md), [0023](../decisions/0023-journal-okf-foundation.md) | Journal OKF opt-in, notas individuais e estado ACL/revisão server-owned separado. Sem leitor/escritor v1 nem conversão automática. Instalador não cria `JOURNAL.md`; release sobre HOME legado depende de G2. |
| [0009](../decisions/0009-goals.md) | Goal durável por sessão, conclusão com evidência. `/goal` exige orçamento humano de tokens/turnos; `/goal-workshop` administra lifecycle. Instalar/iniciar serviço não retoma execução por si só. |
| [0010](../decisions/0010-schedules.md), [0020](../decisions/0020-schedule-run-authorization.md) | Schedules dependem do servidor, grants limitados à revisão/run, `deny` prioritário e retry explícito. `succeeded` confirma fim do turno, sem provar efeito externo. `run_skill`/`notify_only` não têm adaptador de runtime aceito nessas decisões. |
| [0012](../decisions/0012-global-agent.md), [0017](../decisions/0017-global-agent-runtime.md) | HOME único dev/prod, estado upstream isolado e identidade relida por turno. Remoto usa bearer hash/revogação, HTTP/SSE e ticket PTY. Harness mutável exige `LocalOperator` in-process; HTTP/bearer/localhost não o concedem. |
| [0013](../decisions/0013-skill-workshop.md), [0018](../decisions/0018-skill-management.md) | Skills autorais/obtidas para publicação passam pela revisão do Workshop. Destinos canônicos global/local; mutação global exige acknowledgement no service. Descobrir skill não registra slash command. Marketplace não aprova automaticamente. |
| [0015](../decisions/0015-dream-system.md), [0016](../decisions/0016-memory-explorer.md), [0021](../decisions/0021-memory-dream-runtime.md), [0022](../decisions/0022-global-memory-evidence.md) | Dream coordenado por HOME, inicialmente desligado, fontes e budgets explícitos; recall opt-in. `/memory-navigator` via servidor, projeção autorizada por evidência antes de busca/contagem/travessia. |
| [0019](../decisions/0019-heartbeat.md) | Um Heartbeat global opt-in por HOME, sessão interna durável e sem entrega automática a outras conversas. v1 preservada sem conversão/execução; turno admitido não é reinjetado após crash. |
| [0024](../decisions/0024-journal-memory-source.md) | Journal canônico projeta `Origin.file` por `(bundleId, noteId)` via adaptador/outbox do servidor. Commit, índice e Memory são estados distintos; `unavailable`/diagnóstico não significam fila ativa ou sincronização. |
| [0025](../decisions/0025-dream-journal-dispatch.md), [0026](../decisions/0026-journal-maintenance-policy.md), [0027](../decisions/0027-journal-cadence-disk.md), [0028](../decisions/0028-journal-operational-contract.md) | Handoff/manutenção opt-in no Heartbeat existente, delegação revogável, conteúdo factual agêntico e compactação reversível. Reforço não muda importance/decay; grau desconhecido não é zero; limiar automático de grau positivo continua sem aprovação. |
| [0029](../decisions/0029-process-exitcode-preservation.md) | Launcher, instalador e CLI preservam exit code específico não-zero; fallback 1 somente quando ausente/zero. Sem tabela global de reasons. |
| [0030](../decisions/0030-journal-retention-and-purge-policy.md) | Retenção Journal indefinida por classe; purge físico rejeitado. R13.2/R13.4 decididos, sem habilitar GC/TTL/VACUUM/pruning ou quota conjunta Memory. R13.1/G2 permanece aberto. |

HOME e storage são resolvidos no servidor. A exceção local de importação das
117 entradas na ADR 0023 não é política de migração, seed ou descarte para
outras instalações.

## Filosofia e limites de F3

Esta seção é a porção de Filosofia que cabe a F3 (Dockerização e
reestruturação interna). As decisões de Filosofia para distribuição e
operação estão em [F4](./POSITRONIC_F4_EXECUTION_PLAN.md#filosofia-e-limites-de-distribuição)
e para MCP App Store em [F5](./POSITRONIC_F5_EXECUTION_PLAN.md#filosofia-e-limites-da-mcp-app-store).
As decisões ainda pendentes no guia PBLabs (namespace Docker Hub, entrypoints
definitivos, transporte MCP em container, executor Docker confiável) **permanecem
pendentes** até homologação.

- **Docker-first:** Positronic é distribuído como **imagem OCI oficial**
  publicada no Docker Hub, com tag SemVer e digest `sha256` verificável.
  O código-fonte no GitHub é fonte de build, não artefato de produção.
  A VPS do operador **não** faz `git clone && bun install` como estratégia
  padrão; ela faz `docker pull` por digest. **F3 entrega a imagem;
  F4 entrega o pipeline de release e a instalação.**
- **Self-hosted, um operador:** uma instalação Positronic é **single-tenant**
  por host, ainda que multiusuário/multiprojeto dentro dela. A separação
  Percival × Positronic do guia não se aplica diretamente: Positronic cobre
  o caso multiusuário; um produto "Percival" não é objetivo desta fase.
- **Fork patched é estratégia, não destino:** o OpenCode deixa de ser
  workspace de release e vira pacote versionado, com patches mínimos,
  auditados e com critério de saída (subir PR upstream ou migrar para o
  nosso lado). Detalhes em F3.8.
- **systemd × Docker:** o antigo F3.2 migrou para F4.F3, com supervisão via
  Docker Compose/Docker daemon; uma unit `systemd --user` pode opcionalmente
  supervisionar `docker compose up -d`, mas o lifecycle canônico é o
  Compose, não um daemon Positronic próprio. O processo supervisionado é
  o container do agente; não criar `positronicd` ou fork de daemon.
- **Opt-in:** distribuir templates/imagens não habilita MCP, Heartbeat, Dream,
  recall, Journal OKF, `journalize-dream` ou tarefas de manutenção.
- **Preservação:** instalação/atualização por digest; o upgrade não migra nem
  reinicializa estado incompatível. Backup/restore tem aceite próprio e não
  depende do installer.

## Reuso e pré-requisitos existentes

| Componente | Fonte disponível | Trabalho de F3 |
|---|---|---|
| Installer/build | `install` e build Bun upstream | Reusar build, empacotar templates/launcher e gerar imagem local em F3.A; URLs, publicação e installer são F4 |
| Templates/projetos | `positronic/share/templates/{identity,project,global-skills}` e `@positronic/projects` | Empacotar scaffold/Git init/bootstrap existentes e validar na imagem local; pós-install em F4.F4 |
| Launcher | [`positronic-dev.sh`](../../scripts/positronic-dev.sh) | Reusar resolução/isolar estado; launcher dev não substitui installer |
| Auth/harness/attach | `@positronic/global-agent`, servidor e `attach <url>` | Preservar autoridade; integrar bearer no cliente existente e comprovar cross-host (F4.F6) |
| MCP | [plano MCP](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | Distribuir broker v2; [F5 (MCP App Store aberta)](./POSITRONIC_F5_EXECUTION_PLAN.md) é a fase ativa |
| Web/desktop/ACP/Slack | Superfícies upstream | Presença não comprova UX das capabilities Positronic |
| Marketplace/site/serviço | Propostas F3/F4 | F4.F7 publica doc site; F5 opera a MCP App Store |

## Base entregue conforme os planos executados

Os 50 documentos de `closed/` incluem planos executados, relatórios, contratos
substituídos e propostas preservadas. Para status, usar o fechamento posterior
explícito; para contrato, aplicar os ADRs vigentes. A matriz completa da
[revisão](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md) registra
cada arquivo. F3 incorpora as entregas abaixo e valida sua distribuição.

| Área e origem | Já entregue | Trabalho restante em F3 |
|---|---|---|
| [F0](./closed/POSITRONIC_F0_EXECUTION_PLAN.md), [F1](./closed/POSITRONIC_F1_EXECUTION_PLAN.md), [F2](./closed/POSITRONIC_F2_EXECUTION_PLAN.md) | Scripts/CI sanity, capabilities, integração V2 de policy/contexto/goals/schedules e rebranding visual | Build local próprio; release em F4; não refazer bootstrap do fork nem integração V2 |
| [Projetos](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md), [clone](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md), [delete](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) e [residual R1/R2/R3′](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) | Persistência e seleção por sessão, `projects orphans`, clone/analyze com paridade HTTP e confinamento, delete, scaffold/Git/bootstrap | Empacotar e exercer com a candidata; G-R7 mantém aceite pós-install |
| [Skills F4](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md), [renomeação](./closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md), [visual](./closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md), [issue 0011](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | Gestão/service/CLI/HTTP/TUI, staging, confirmação global, editor, visual e separação skills/comandos; aprovação global/local já exercitada | Regressão/empacotamento local de skills; R12 é avaliação da workflow skill, sem marketplace público de skills |
| [Goal Workshop](./closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) | Oito épicos e hotfixes HTTP create/edit, CLI e fallback; lifecycle por sessão | Preservar UX/contrato na candidata local; instalação em F4; sem nova implementação de Workshop |
| [Schedule Workshop](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md), [preapproval](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md), [remoção do wizard](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Edição de prompt/histórico, grants por run e painel somente leitura; criação/grants mutantes retirados da TUI | F3.0.2: um ensaio integrado A/B; não reintroduzir `n create`/`a authorize` |
| [Heartbeat global](./closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md) | GH0–GH6, definição v2, sessão interna, CLI/HTTP/TUI e presets; disparo/restart em HOME temporário | Preservar opt-in e regressão local; serviço instalado/cross-host em F4 |
| [Memory global](./closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md) e [UX](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md) | MG0–MG6, Graphify/SQLite, fontes/autorização, Dream/recall, Navigator global, create vazio e UX | Compatibilidade/smoke nativo da candidata e F3.0.4; remoto em F4.F6; Marco B de arquivos gerais é separado |
| [Journal](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md), [J-16](./closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md), [recovery](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | J-1–J-21 técnicos, autoridade OKF, outbox/worker/reautorização, tarefas privadas, Navigator/saúde e atualização `pending → synced` | Composição integrada F3.0.3, G2/F3.0.5 e recuperação integral; não recriar outbox/worker |
| [Categorias Journal/R14](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | Menu `m`/`MOVE`, Restore-first, seis mutações em fixture, cobertura adversarial e regressão TUI completa aceitos | Distribuir e preservar os fluxos; R14 não retorna ao backlog |
| [Repair da importação](./closed/POSITRONIC_JOURNAL_IMPORT_MEMORY_REPAIR_PLAN.md) | 115 revisões publicadas/synced em 16/10; duas fontes suprimidas e documentos canônicos preservados | G2 continua aberto: esse resultado local não demonstra backup legado/rollback nem o estado atual |
| [MCP v2](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md), [transições](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md), [editor](./closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) | Broker/administração v2, configuração guiada, preview/apply/recovery/refreshKey e quatro servidores chamados em smoke v2 | F3.0.1: fixture CI e percurso completo pela TUI real; **catálogo público** ativo em [F5](./POSITRONIC_F5_EXECUTION_PLAN.md) |
| [HOME](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md), [Harness funcional](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) e [visual](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_VISUAL_REFACTOR_PLAN.md) | Identidade/contexto, editor CAS/snapshots, leitura/busca e smoke em processos loopback separados | G-R15 em F4.F4 mantém aceite pós-install; F4.F6 cuida de cross-host; não reimplementar Harness |

Os cabeçalhos antigos de clone (~85%) e delete (proposta) e as caixas antigas
de reconciliação/orphans foram superados por R1/R2/R3′. O
[rascunho funcional do Skills Navigator](./closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
não tem fechamento integral. A inspeção encontrou coleções/seleções separadas,
releitura após 409 e estratégias distintas reload/keep-draft já implementadas
em `skills/layout.tsx`; não são placeholders. A rota pública atual é
`/skill-workshop`, com apresentação Skills Navigator; `/skills-navigator`
não está registrado. Isso não comprova todos os épicos do rascunho. Seu
polimento não vira requisito F3 por estar arquivado. A separação skill/comando
da issue 0011 está concluída, sem novo gate de LLM controlado; a avaliação
semântica pertinente já está em R12.

**Limites de validação herdados:** MG6 registrou interrupção do smoke
`tests/integration/memory-dream-smoke/run.ts` com Bun 1.4.2, quando o projeto
fixava 1.3.14. A inspeção atual encontrou também contratos pré-MG nesse driver:
`ref.context.scope=project`, payloads de escrita antigos e CLI sem
`--target global`/`--origin-scope`. Primeiro atualizar a fixture para contratos
globais v3 e grants por evidência; depois executar com Bun fixado na candidata
e registrar versão/revisão/resultado. Só trocar Bun não basta.
Docker/volume permanece após a primeira estável. A falha antiga da asserção
Schedule foi corrigida no Harness; R14 registrou depois 676 pass, 1 skip e
0 falhas na TUI completa. R10 corrigiu o isolamento HTTP de policy/schedule.
Esses resultados são baselines históricos, sem exceção permanente para falhas
da candidata nem soma das contagens de execuções diferentes.

## Estado real do código e lacunas a tratar

Snapshot histórico de 17/10: superprojeto `d4769a17baa93ababd7635641f7e1442dfbc5169`, fork
`83ac953e4599944b195feb43cb4f57d80467eb8f`, sem modificações locais no fork.
As fontes de cada achado estão no [relatório de código](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md).
Esta tabela diferencia requisito normativo de garantia já implementada.
O HEAD do superprojeto consultado nesta revisão é
`a511b19ca2719375a4a64e8c8ba98235b720be6e`; seu gitlink e o HEAD do fork
coincidem com `83ac953e4599944b195feb43cb4f57d80467eb8f`. Esses SHAs são
evidência da inspeção, não pins obrigatórios para builds futuros (P0.3).

| Achados | Estado observado | Consequência para execução de F3 |
|---|---|---|
| C01/C19/C20 | `attach <url>` existe com Basic; middleware aceita bearer, mas attach não o configura. Harness/MCP usam autoridades distintas | Adaptar cliente/auth e provar cross-host (F4.F6); não construir nova bridge |
| C02/C22 | Installer/build/upgrade e atualização automática ainda usam identidade/canais OpenCode | F3.A identifica a candidata e bloqueia auto-update e upgrades internos CLI/HTTP na imagem; F4.F1 entrega canais e pipeline de release próprios |
| C03–C05 | Launcher dev não semeia identidade; seed não garante criação exclusiva nem preservação de symlinks; assets dependem do checkout | Implementar seed e resolução de assets no artefato instalado (F3.A + F4.F4); não certificar via `--version` |
| C06/C07 | Memory lê configuração global XDG; `OPENCODE_CONFIG` configura outro fluxo. Template JSONC contém comentários/campos históricos | Instalar config global efetiva e revisar exemplos conforme leitores reais (F3.A) |
| C08/C09 | Prévia MCP inclui `ServerConfig.env`; snapshots copiam configs que podem conter segredos inline | F3 corrige a projeção pública sem quebrar CAS/fingerprint e preserva snapshots privados; F4.F5 cobre backup e F5 revalida o novo transporte |
| C10/C11 | Journal filtra terminais expirados em novas escritas; diagnóstico ainda diz `retention-policy-required` | F3 corrige runtime/schema para cumprir ADR 0030 antes dos aceites Journal; F4.F5 verifica a distribuição. Purge continua rejeitado |
| C12 | Smoke Memory/Dream usa contrato antigo | F3 atualiza a fixture aos contratos globais e executa com Bun fixado; F4 repete os cenários aplicáveis à candidata |
| C13 | Driver Percival está no fork; driver pós-install G-R15 ainda não existe | F3.8 preserva e adapta o driver ao novo layout; F4.F4 cria o driver G-R15 |
| C14–C16 | Rotas/comandos e parte do refactor Skills já existem; bootstrap-only só orienta o operador | Publicar nomes reais e distinguir CLI headless de fluxo conversacional (F3.A) |
| C17/C18/C23 | Export/import upstream são de sessão; backup Journal é de legado; repair escreve auditoria até em dry-run; logs têm dois destinos | Implementar doctor/backup integral com escopo explícito e leitura realmente sem efeitos (F4.F5) |
| C21 | CI sanity absorve falhas de format/lint/typecheck e não inicializa submódulo explicitamente; checks da raiz são informativos | Construir gates de release com gitlink fixo e falhas propagadas (F4.F1) |

As correções de runtime identificadas são trabalho restante da candidata;
esta revisão altera o plano. Os ADRs não são relaxados para acomodar C08/C10.
As marcas de implementação anterior significam presença de mecanismos, sem
certificar conformidade integral nesses pontos.

## Entregas F3

A Fase 3 é organizada em **cinco subfases** que cabem à **fronteira
interna** do Positronic: resolução de pendências anteriores (F3.P),
reestruturação fork patched (F3.8), Dockerização (F3.A), gerência local
de skills (F3.4) e os aceites herdados (F3.0). A distribuição está em
[F4](./POSITRONIC_F4_EXECUTION_PLAN.md) e a MCP App Store está em
[F5](./POSITRONIC_F5_EXECUTION_PLAN.md).

| Subfase | Objetivo | Critério de saída |
|---|---|---|
| **F3.P — Pendências prévias** | Fixar origem/toolchain/bases, desenhar probe/seed/config e correções MCP/Journal, registrar baselines; distinguir bloqueios de build dos gates posteriores | Pré-condições de build registradas; ADRs F3.8 e provider F3.0.4 continuam com gates próprios; namespace público é F4.F2 |
| **F3.A — Dockerização** | Imagem OCI local: Dockerfile, entrypoints, healthcheck, labels OCI, paths persistentes e seed/config/assets | `positronic:dev-<revisão>` builda de fontes fixadas e roda sem checkout; após F3.8, a origem é o monorepo |
| **F3.4 — Skills registry** | Gerência local de skills (não distribuição): staging, aprovação global/local, edição CAS, separação de comandos | Skills autorais/obtidas continuam passando pelo Workshop; catálogo MCP migrou para F5 |
| **F3.8 — Fork patched** | Auditoria de todos os workspaces afetados, catálogo de patches e ADRs com numeração confirmada, fases RP0–RP4 | Runtime e dependências locais no monorepo, submódulo removido; no sync de aceite, ajustes manuais ≤ 5 arquivos de integração |
| **F3.0 — Aceites herdados** | F3.0.1 (MCP), F3.0.2 (Schedules), F3.0.3 (Journal Stage II), F3.0.4 (Memory), F3.0.5 (G2) | Cada item tem relatório próprio com data, revisões e evidências sanitizadas; G-R7/G-R15 são de F4.F4 |

**Encadeamento:** F3.A pode produzir uma imagem provisória do gitlink
fixado; F3.8 usa esse build/smoke local para reorganizar as fontes e então
revalida F3.A/F3.0 na revisão final. F3.8 não exige installer, CI de
publicação ou pacote em registry público. A saída de F3 é uma imagem local
e um registro de build (commit, base upstream, patches, Bun e contrato),
que F4.F1/F4.F2 incorporam ao manifesto de release e à publicação.
G-R7/G-R15, operações, remoto, site e catálogo têm aceite nas fases
sucessoras; não são checkboxes para encerrar F3.

Antes de F5, o core Docker funciona sem acesso ao Docker Engine do host:
MCP gerenciado nesse deployment fica indisponível/desativado até o executor
restrito. F3.0.1 valida o broker existente em host com Docker CLI/Engine,
sem montar o socket no core. F5 deve repetir os percursos afetados pelo
novo adaptador e não usar esse resultado em host como prova containerizada.

<a id="f3p--pendências-de-resolução-anterior-a-f3a"></a>

### F3.P — Pré-condições e preparação da execução

**Objetivo:** preparar a primeira onda F3.A sem antecipar publicação F4,
auditoria F3.8 ou autorizações de F3.0. F3.P distingue decisões anteriores
ao build de implementação e validação que só podem terminar em F3.A.
Não constitui aceite operacional. D1–D4 continuam vigentes: F3.P prepara
F3.A e a preparação read-only de G2 pode ocorrer em paralelo (D4).

**Estado:** preparação concluída em 2026-10-19, conforme o
[relatório de execução e rastreabilidade por item](../reports/POSITRONIC_F3_BASELINE_2026-10-19.md).
Implementação/homologação de F3.A e os gates posteriores continuam abertos.
A tabela anterior continha 15 linhas,
com P3.4 duplicando P1.4; P3.4 fica absorvido por P1.4. Os IDs são
preservados para rastreabilidade. Decisões técnicas rotineiras cabem ao
agente dentro dos contratos vigentes; os gates humanos são os de F3.0.

Os documentos de preparação citados abaixo foram criados nesta execução;
seus desenhos não atestam implementação do runtime. `reports/` e
`decisions/` nesta seção são relativos a `positronic/docs/`.

| ID | Pendência e evidência exigida | Gate / responsável |
|---|---|---|
| **P0.1** | Namespace Docker Hub: registrar a pendência em [`positronic/docs/registry-namespace.md`](../registry-namespace.md); usar tag local `positronic:dev-<revisão>` sem alegar posse de namespace público. **Resolvido em F3.P em 2026-10-19**: conta `pbeanlabs` criada em <https://app.docker.com/accounts/pbeanlabs>, 2FA TOTP ativo, email `p.bean.labs@gmail.com` verificado. PAT diferido para F4.F2 conforme §3 do documento de governança | **F4.F2** (pull sanity, primeiro push, homologação); imagens com prefixo `pbeanlabs/` permanecem vedadas em F3 |
| **P0.2** | Definir bases build/runtime compatíveis com Bun, ABI/libc e dependências nativas para `linux/amd64`; fixar referências por digest e registrar em `positronic/docs/docker-bases.md` | Antes do build F3.A; agente seleciona e verifica, F3.A homologa |
| **P0.3** | Registrar em `positronic/docs/build-origin.md` a revisão candidata do superprojeto e seu gitlink; comparar com HEAD/estado do fork. SHAs da auditoria são históricos; mudanças C03–C12 exigirão novas revisões | Antes de cada build; agente verifica alinhamento e registra commits ou diff identificável de builds de trabalho; aceite final exige fontes commitadas, sem alterações não registradas |
| **P0.4** | Auditoria e ADRs dos patches: confirmar inventário e próxima numeração livre; 0031–0041 são propostas, sem obrigação de produzir exatamente 11 ADRs antes da auditoria | Entrada de **F3.8**, antes de RP0; diferido por D3, não bloqueia F3.A |
| **P1.1** | Desenhar probe do servidor existente `GET /global/health`, com endereço/porta explícitos, timeout e autenticação efetiva; registrar comando e limites em `positronic/docs/docker-bases.md`. O handler atual responde `{ healthy: true, version }`; não atesta providers, Memory ou MCP | Desenho antes do build; implementação/healthcheck e falhas reais em F3.A. `version` não é probe de serviço; `serve --health` não existe no snapshot |
| **P1.2** | Fixar Bun conforme `package.json#packageManager` (`bun@1.3.14` no snapshot); conferir `bun --version`, lockfile e instalação congelada. `bun.lock`/`bunfig.toml` não substituem a versão declarada do runtime | Antes do build/baselines; agente registra toolchain em `positronic/docs/build-origin.md`; F4 consome o mesmo pin em CI |
| **P1.3** | Desenhar seed exclusivo, publicação atômica e tratamento de symlinks nos arquivos **e diretórios ancestrais**, modos/ownership e concorrência; registrar em `positronic/docs/seed-contract.md` | Desenho antes do build; correção C03/C04 e testes em F3.A. `O_EXCL`/`O_NOFOLLOW` na folha sozinhos não provam todo o contrato |
| **P1.4** | Auditar C07: conferir leitores reais, remover/documentar campos ilustrativos e planejar config global efetiva C06; registrar em `reports/POSITRONIC_OPENCODE_EXAMPLE_AUDIT_<data>.md` | Auditoria antes do build; JSONC/seed/config corrigidos e exercitados em F3.A; absorve **P3.4** |
| **P2.1** | Registrar em `positronic/docs/mcp-redaction.md` a separação entre projeção pública sem credenciais e dados privados de transição/snapshot. Omitir valores de `env` e outros campos capazes de conter credenciais; manter fingerprint sobre os dados privados completos | Desenho em F3.P; correção C08/C09 obrigatória antes de F3.0.1, com contrato HTTP/SDK/TUI consistente |
| **P2.2** | Registrar em `positronic/docs/journal-retention-runtime.md` **ambas** as correções: remover coleta implícita por expiração C10 e atualizar schema/diagnóstico C11 à ADR 0030; distinguir expiração de handle, retenção e limites de admissão | Desenho em F3.P; implementar e validar antes de F3.0.3 e da parte mutável/aceite F3.0.5; retenção/purge já decididos, sem nova escolha entre cumprir C10 ou C11 |
| **P2.3** | Preparar fixture/driver de F3.0.4 sem provider real; registrar escolha/autorização de provider/modelo quando houver | Somente execução supervisionada de **F3.0.4** depende do operador; não bloqueia F3.A |
| **P3.1** | Baseline de typecheck: da raiz do superprojeto, `./positronic/scripts/positronic-typecheck.sh`; registrar revisão, Bun, escopo e resultado | F3.P; falha recebe diagnóstico/dono e deve ser resolvida antes do aceite afetado; baseline não concede exceção |
| **P3.2** | Baseline documental: em `source/opencode`, `bun run docs:capabilities:check`; esse script não existe no `package.json` da raiz do superprojeto | F3.P; registrar resultado e tratar falhas antes do aceite final |
| **P3.3** | `git submodule status`, `git ls-tree HEAD source/opencode`, HEAD e status do fork; confirmar checkout inicializado e alinhado ao gitlink candidato | Antes do build, em conjunto com P0.3; após RP4, verificar a origem no monorepo |

**Encadeamento:**

```text
F3.P (origem/toolchain/bases e desenho)
  └─► F3.A provisória ─► F3.4 ─► F3.8 (auditoria + RP0–RP4)
                                    └─► rebuild F3.A/F3.4 + F3.0 final
D4: inventário read-only + proposta G2 em paralelo à primeira onda
Gates posteriores: P0.4 → F3.8; P2.3 → F3.0.4; P0.1 → F4.F2
```

Correções C08–C11 e preparação C12 podem avançar em paralelo, mas precedem
os aceites afetados; seus resultados devem integrar as fontes finais. Smokes
antecipados são baselines e precisam de revalidação se o corte F3.8 os afetar.

**Critério de saída / DoD de F3.P:**

- [x] P0.2/P0.3/P1.1–P1.4 com desenho, fontes e pins registrados nos
      documentos indicados; P3.1–P3.3 com resultados em
      `reports/POSITRONIC_F3_BASELINE_<data>.md`.
- [x] P2.1/P2.2 têm desenho de conformidade e critérios de regressão;
      implementar/testar permanece nos gates F3 correspondentes.
- [x] Falhas de baseline têm diagnóstico e dono; aprovação dos checks
      e smokes permanece obrigatória no aceite da candidata final.
- [x] P0.1/P0.4/P2.3 explicitamente diferidos ao gate correto; não
      exigir namespace público, todos os ADRs ou LLM real para iniciar F3.A.
- [x] P3.4 absorvido por P1.4, sem checklist duplicado.
- [x] D4 tem trilha paralela de preparação, sem escrita no HOME real.

**Evidências de saída (19/10):** [origem/Bun](../build-origin.md),
[bases/probe](../docker-bases.md), [seed](../seed-contract.md),
[auditoria JSONC](../reports/POSITRONIC_OPENCODE_EXAMPLE_AUDIT_2026-10-19.md),
[projeção MCP](../mcp-redaction.md), [retenção Journal](../journal-retention-runtime.md),
[fixture R12](../f3-memory-navigation-fixture.md) e
[inventário/proposta G2](../reports/POSITRONIC_F3_G2_PREPARATION_2026-10-19.md).
Typecheck: 13/13 tarefas em cache, exit 0; capabilities check: exit 0;
instalação congelada com scripts ignorados: exit 0, lock inalterado.
Bun temporário 1.3.14; Bun instalado do operador 1.4.2 preservado.
P0.4 fica em F3.8 (próximo ID observado 0031, reconfirmar antes da auditoria);
P2.3 aguarda provider/modelo/autorização em F3.0.4; homologação pública
P0.1 fica em F4.F2. Nenhum build ou smoke do produto foi executado.

**Limites:** F3.P permite inspeção, documentos e checks locais de baseline
(com seus caches/arquivos temporários), sem build da imagem nem execução de
smokes do produto. Validação do probe e seed ocorre em F3.A. Nenhuma
publicação, instalação, escrita em HOME real ou autorização de provider LLM
é concedida. Os ADRs vigentes e os relatórios históricos C01–C23 são
preservados; decisões novas ou divergentes seguem o gate de ADR aplicável.

### F3.A — Dockerização

**Estado:** concluída em 2026-10-19 com a candidata local
`positronic:dev-07c54d5e6c7f`, conforme o
[relatório e evidências F3.A](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md).
Origem provisória por gitlink; a revisão final de F3.8 exige revalidação.

**Objetivo:** entregar uma **imagem OCI candidata local** que forneça o
artefato canônico para a publicação F4. O guia PBLabs exige Dockerfile próprio, build reproduzível,
entrypoint documentado e labels OCI de procedência (§2.1, §2.2, §6.1). O
acoplamento interno via fork patched é trabalho de F3.8; F3.A muda a
unidade distribuível de binário local para **imagem OCI**.

**Base verificada:** o build atual produz `bin/opencode` e define
`OPENCODE_VERSION`/`OPENCODE_CHANNEL`; o package é `1.18.31`, a raiz
informa `0.1.0` e a execução de fonte usa `InstallationVersion=local`
(C22). O `positronic-dev.sh` é wrapper de checkout/Bun, não uma imagem
de release.

**Origem e contexto de build:** até o corte de F3.8, o runtime é compilado
do fork patched em `source/opencode`, no gitlink exato do superprojeto.
O build local inicializa esse submódulo, verifica seu SHA e prepara o contexto de
build a partir da raiz, incluindo workspaces/lockfile do fork e templates
de `positronic/share/`. A etapa de build usa essas fontes; a etapa runtime
copia somente executáveis, assets e dependências de execução homologadas,
sem metadados Git ou dependência de checkout no host instalado. Após F3.8,
o commit do monorepo, a base upstream e a lista de patches substituem o
gitlink como origem; o manifesto de release identifica qual layout e
revisão efetivamente construíram a imagem. Em F3, esses dados ficam no
registro de build local; o manifesto publicado só é entregue por F4.F2.
Instalar dependências com lockfile congelado e registrar versão de Bun,
bases por digest, arquitetura, argumentos e hashes dos assets/patches.
Bases fixas sozinhas não provam build reproduzível: dependências e downloads
do build precisam de versão/checksum ou embed, sem resolução silenciosa de
`latest`. Se não houver identidade bit a bit, registrar a variação e seu
motivo em vez de declarar essa garantia.

**Ajustes no código e no packaging (guias §1, §2.1, §2.2):**

1. Definir um **entrypoint de produção** que mantenha o processo vivo
   enquanto o modo serviço assim exigir e responda a `SIGTERM` com
   shutdown limpo. O entrypoint deve distinguir `run` (TUI interativa),
   `server` (`opencode serve`) e `version`; definir e documentar o default
   sem subcomando. `run` é modo do wrapper para abrir a TUI, não o comando
   upstream `opencode run`, que executa prompts. Encaminhar os demais
   comandos CLI sem perder argumentos ou códigos de saída.
   O doctor integral é F4.F5; o health de F3 usa um probe mínimo concreto.
2. Definir paths oficiais para configuração, projetos, memória, cache e
   logs, lidos a partir de variáveis de ambiente/mounts e não de paths
   internos da imagem. Eliminar escrita obrigatória em paths efêmeros;
   cada diretório durável deve estar no HOME persistente ou em mount
   declarado. Temporários/cache têm paths explícitos; o smoke confere
   que não há estado durável perdido na camada gravável do container.
3. Expor **health/readiness** real e testável para o modo serviço, sem
   inventar um endpoint. Reusar `GET /global/health` para disponibilidade
   HTTP do servidor; definir hostname/porta estáveis no modo `server`
   (o upstream usa `127.0.0.1`/porta `0` por default), autenticação,
   timeouts e código não-zero em falha. Documentar que esse health não
   atesta inferência nem disponibilidade de Memory/MCP. O probe não pode
   iniciar outro servidor, fazer seed ou mutar estado.
4. Implementar `version --json` no wrapper com `name`, `version`, `commit`,
   `runtime` e revisão do contrato; manter coerência com labels OCI e
   registro de build. Esse comando não faz seed nem importa runtime com
   efeitos de inicialização; deve funcionar sem HOME gravável.
5. Preservar a separação de dados **globais da instalação** e
   **por projeto/usuário**; homologar permissões e isolamento no contexto
   containerizado.
6. No Dockerfile, fixar **imagem-base por digest**, declarar
   `.dockerignore`, instalar dependências em uma fase de build e
   executar a aplicação em fase enxuta, com `USER 10001:10001` (não-root)
   e homologar execução com `--cap-drop=ALL`. `cap_drop: ALL` é opção
   do Compose entregue por F4, não propriedade gravada na imagem.
7. Documentar as integrações com provedores de inferência e channels sem
   armazenar credenciais no Dockerfile. Segredos entram por
   `--mount` somente leitura/`/run/secrets/...` no smoke local e por
   `secrets:` em F4, nunca na imagem. Montar um arquivo não configura um
   provider: definir como o wrapper/adaptador entrega a credencial ao
   leitor real, com configuração explícita por provider, sem pressupor
   suporte automático a variáveis `*_FILE` nem imprimir valores.
8. Reusar `@positronic/projects` (scaffold, Git init, bootstrap) e os
   templates de identidade/projeto/skills; nada disso é reescrito por
   F3.A, apenas movido para o layout da imagem.
9. Bloquear na imagem os caminhos de upgrade interno automático,
   CLI explícito e HTTP `/global/upgrade` que ainda apontam a OpenCode
   (C02/C22). A flag de auto-update não cobre os outros caminhos.
   Verificar recusa sem download/substituição do runtime; F4.F1 entrega
   os canais próprios e a atualização continua sendo externa por digest.

**Contrato de paths da imagem, a homologar em F3.A:** a referência usa um
único bind mount do HOME persistente. Isso adapta os paths ilustrativos
`/workspace`, `/memory` e `/config` do guia aos leitores reais do produto,
preservando o resolver env/HOME e o storage global da ADR 0022.

| Dado | Path no container | Path no host de referência |
|---|---|---|
| HOME do usuário de execução | `/home/positronic` | `/srv/positronic/home` |
| Raiz Positronic (`$HOME/.positronic` por default) | `/home/positronic/.positronic` | `/srv/positronic/home/.positronic` |
| Projetos (`POSITRONIC_PROJECTS` ausente) | `/home/positronic/Projects/<nome>` | `/srv/positronic/home/Projects/<nome>` |
| Identidade, policy, skills, journals, estado/ACL/outbox/backups e inventário MCP | Subdiretórios canônicos de `$POSITRONIC_HOME` | Mesmos subdiretórios dentro de `home/.positronic/` |
| Memory global e seu audit | `$POSITRONIC_HOME/memory/` | `home/.positronic/memory/` |
| Bases XDG data/config/state/cache e TMPDIR | `$POSITRONIC_HOME/runtime/{data,config,state,cache,tmp}/`; leitores upstream acrescentam `opencode/` | `home/.positronic/runtime/{data,config,state,cache,tmp}/` e subdiretórios correspondentes |
| Config global efetiva | `$POSITRONIC_HOME/runtime/config/opencode/opencode.jsonc` | Mesmo path relativo dentro de `home/.positronic/` |
| Audit Policy/Tokens/MCP | `$POSITRONIC_HOME/logs/audit.jsonl` | `home/.positronic/logs/audit.jsonl` |
| Segredos de inferência | `/run/secrets/inference_api_key`, somente leitura | `/srv/positronic/secrets/inference_api_key` |
| Locks de deployment e backups coordenados pelo host | Fora do container core | `/srv/positronic/{deployment,backups}/` |

O launcher resolve os paths e define os XDG e TMPDIR antes de importar o runtime. O default
preserva `POSITRONIC_HOME` e `POSITRONIC_PROJECTS` ausentes; overrides
absolutos do operador exigem mounts e ownership correspondentes validados
no preflight. Não criar dois storages Memory ou copiar estado existente
para satisfazer esse layout. Dados existentes só entram mediante seleção
explícita do HOME persistente e gates de compatibilidade aplicáveis. O
installer prepara novos destinos para UID/GID 10001:10001 com modos
0700/0600; incompatibilidades em destinos preexistentes são diagnosticadas,
sem `chown`/`chmod` recursivo silencioso. `/opt/positronic` contém o produto
imutável; logs operacionais usam stdout/stderr. Qualquer escrita restante
fora do HOME ou de um mount declarado bloqueia a homologação do contrato.

<a id="seed-home"></a>

**Seed, configuração e assets (C03–C07):** o entrypoint da imagem prepara
o estado abaixo em HOME novo; F3 testa em fixture e F4.F4 revalida na
instalação persistente. `positronic-dev.sh` não substitui esse entrypoint.

```text
$POSITRONIC_HOME/                       # default $HOME/.positronic
├── AGENTS.md                           # template identity/AGENTS.md
├── identity/{SOUL.md,USER.md,versions/}
├── policy.json                         # permissiva somente se ausente
├── journals/global/                    # sem JOURNAL.md legado
├── global-skills/<name>/SKILL.md        # conjunto versionado da imagem
└── runtime/{data,config,state,cache,tmp}/
```

Diretórios novos usam 0700 e arquivos privados novos 0600, com ownership
do alvo. O seed cria ausentes de forma exclusiva/noclobber, tratando
concorrência e symlinks sem seguir/redirecionar escrita para destinos
preexistentes. Não sobrescrever bytes ou alterar modos/ownership de
personalizações; conflitos e seed incompleto geram diagnóstico e falha
discriminável. Os helpers atuais `seedSkill` e launcher usam
check-then-write/chmod; precisam de correção C04 antes desse aceite.
Policy ausente recebe `trust: full`/`default: allow` (ADRs 0006/0011),
sem bypass de deny ou gates próprios.

Definir XDG_DATA_HOME, XDG_CONFIG_HOME, XDG_STATE_HOME, XDG_CACHE_HOME e
TMPDIR em `runtime/{data,config,state,cache,tmp}` antes de importar o
runtime. Instalar configuração global efetiva em
`runtime/config/opencode/opencode.jsonc`, preservando arquivo existente.
Memory usa `getGlobalStrict()`; apontar apenas `OPENCODE_CONFIG` não
configura backend/recall globais. Corrigir o JSONC: não anunciar leitores
inexistentes para `home`, `projects_root`, `trust_default`,
`auto_append_on_completion` ou `no_progress_threshold`. Dream global vem
dos settings CAS; recall vem da config global, ambos desligados por default.
Preservar VISUAL/EDITOR e overrides XDG do editor externo do Harness.

Empacotar e resolver templates/espelhos/assets fora do checkout, incluindo
`skill-creator`, `project-bootstrap`, `memory-navigation-workflow`,
`.gitignore`, `AGENTS.template.md` e o conteúdo de `/project-create`.
O manifesto de templates da revisão define o conjunto, sem contagem fixa.
Arquivos ausentes não podem virar instruções vazias silenciosamente;
`--version` sozinho não comprova discovery ou bootstrap (C05).

Reusar scaffold/Git de `@positronic/projects` e o override absoluto
`POSITRONIC_PROJECT_TEMPLATES_DIR`: `PROJECT.md`, `policy.json` e
`project.json`; não recriar cápsulas no entrypoint. Preservar
`--skip-bootstrap`/`--bootstrap-only` mutuamente exclusivos, `--skip-git`,
`--git-commit`, `--git-author-name`, `--git-author-email` e `--git-branch`.
Git init é default fail-open, commit inicial opt-in, sem alterar
`~/.gitconfig`. `--bootstrap-only` orienta o slash, sem iniciar sessão/LLM.

Seed não fabrica ACL/revisões/índices/Memory/outbox, não cria `JOURNAL.md`
e não habilita `POSITRONIC_JOURNAL_OKF`. Notas e arquivo Journal pertencem
ao runtime autorizado, com `journal-state/` e `journal-backups/` separados
do bundle. HOME legado exige preflight/G2, sem fallback v1 ou migração.
Validar reexecução/concorrência/overrides, symlinks, bytes/modos/ownership,
conteúdo carregado sem checkout e saída do launcher. Fixture OKF opt-in
confere contexto V1/V2 pelo provider autorizado em execução **nativa**,
sem tail direto de notas. Os cenários que exercem Memory com volume não
entram no smoke Docker de F3 (ADR 0022).

**Dockerfile de produção (estrutura a implementar, §2.2):**

```dockerfile
# MODELO: definir bases, dependências e comandos reais de build/runtime.
FROM <BUILD_BASE_POR_DIGEST> AS build

WORKDIR /opt/positronic

# Contexto da raiz com gitlink inicializado e verificado pelo build local.
# Após RP4, adaptar COPY/workspaces à origem no monorepo.
COPY source/opencode/ ./source/opencode/
COPY positronic/share/ ./positronic/share/
# Instalar com o lockfile do fork e compilar com Bun fixado.
# RUN <COMANDO_REAL_QUE_GERA_ARTEFATOS_EM_/out>

FROM <RUNTIME_BASE_POR_DIGEST> AS runtime
# Provisionar a conta 10001:10001 e dependências de runtime homologadas.
COPY --from=build /out/ /opt/positronic/
ENV HOME=/home/positronic
WORKDIR /home/positronic
USER 10001:10001

LABEL org.opencontainers.image.source="<GITHUB_REPOSITORY_URL>"
LABEL org.opencontainers.image.description="Positronic open source agent"
LABEL org.opencontainers.image.licenses="MIT"

ENTRYPOINT ["<ENTRYPOINT_REAL>"]
```

**Contrato da imagem (PBLabs Agent Runtime Contract v0.1, §1.3):**

| Requisito | Critério verificável |
|---|---|
| Imagem | Candidata local `positronic:dev-<revisão>`, image ID `sha256`, procedência registrada; namespace Docker Hub, SemVer de release e digest de registry homologados em F4.F2 |
| Arquitetura | `linux/amd64` homologada; `arm64` após smoke real |
| Processo | `ENTRYPOINT/CMD` documentado, `PID 1` gerenciado, shutdown limpo em `SIGTERM` |
| Usuário | Não-root (`10001:10001`) obrigatório na candidata homologada |
| Filesystem | HOME persistente em `/home/positronic`, paths canônicos conforme tabela acima e secrets somente leitura em `/run/secrets/...` |
| Secrets | Fora da imagem, do Git, dos logs e dos manifests públicos |
| Rede | Sem `ports:` por padrão; ingress só quando necessário |
| Saúde | Em `server`, `docker image inspect` confirma o comando; `docker inspect` do container mostra `healthy` e uma falha induzida mostra `unhealthy`. Modos CLI/TUI não são atestados por esse healthcheck |
| Update | Core atualizado por operação externa, com digest e política documentados |
| MCP | Broker preservado; execução no core Docker só após executor/Manager de F5, com aceite próprio |
| Segurança | Sem `/var/run/docker.sock` no container do agente |

**Out of scope em F3.A:** IaC de publicação e install/upgrade (F4),
MCP App Store (F5), Marketplace de skills (já tratado nas ADRs
0013/0018 — F3.A não cria nem substitui esse fluxo).

**Critério de saída:** imagem Positronic `positronic:dev-<revisão>` constrói,
sobe via `docker run`, responde a `version`/health em `linux/amd64` e
executa sem checkout no host. O build registra SHA do superprojeto/gitlink
ou a origem substituta após F3.8; a imagem runtime contém os artefatos
compilados e assets necessários.

**DoD de F3.A:**

- [x] `Dockerfile` por produto (positronic) em `positronic/Dockerfile`,
      com `BASE` por digest, multi-stage e `USER` não-root.
- [x] `.dockerignore` ajustada; build local `docker buildx build
      --platform linux/amd64 --load -f positronic/Dockerfile
      -t positronic:dev-<revisão> .` da raiz conclui sem warnings críticos.
      `.dockerignore` na raiz do contexto ou `positronic/Dockerfile.dockerignore`
      exclui `.git`, `node_modules`, estado, credenciais e backups, preservando
      lockfiles, patches e assets necessários. Não copiar segredos para camadas.
- [x] Entry points `run`/`server`/`version` documentados e
      exercitados em `docker run`.
- [x] Probe HTTP do modo `server` demonstra `healthy` e `unhealthy` em
      containers de fixture, com auth configurada e sem vazar credenciais;
      inspecionar apenas a configuração do healthcheck não fecha o aceite.
- [x] Labels OCI `org.opencontainers.image.{source,revision,version,licenses}`
      presentes e verificáveis no build local via `docker image inspect`;
      inspeção do registry ocorre em F4.F2.
- [x] `version --json` retorna `name`, `version`, `commit`, `runtime` e
      revisão do contrato coerentes com labels/registro, sem escrita no HOME.
- [x] Sem socket/API do Docker Engine no core; smoke usa `--cap-drop=ALL`,
      usuário 10001:10001 e `--init` ou tratamento equivalente de filhos/sinais.
- [x] TUI via `docker run -it` e servidor via `docker run` sem TTY funcionam;
      `SIGTERM` encerra no prazo documentado, sem órfãos nem corrupção na
      fixture, preservando exit codes de subcomandos. Compose/boot são F4.F3.
- [x] Origem do runtime e contexto de build identificados; nenhum checkout
      é necessário para executar a imagem instalada.
- [x] Contrato de HOME/paths/XDG/UID/GID homologado; seed/configuração e
      arquivos de fixture persistem após recriar o container. Registrar
      separadamente o aceite Memory/Docker ainda diferido pela ADR 0022.
- [x] Seed exclusivo, config global efetiva, assets/scaffold e
      preservação de preexistentes demonstrados conforme contrato acima;
      C03–C07 tratados na imagem, sem depender do installer de F4.
- [x] Auto-update e upgrades internos CLI/HTTP recusados na imagem sem
      baixar/executar instaladores upstream; atualização externa é F4.
- [x] Leitor de secrets por provider demonstrado em fixture sem credenciais
      reais; inferência real usa autorização quando exigida, sem virar
      dependência do health ou do comando `version`.
- [x] Shell e Git homologados na imagem, com execução de comando local e
      criação de projeto/Git reais em fixture sob UID/GID de produção;
      registrar dependências de runtime incluídas e limitações, sem usar
      apenas `version`/health como prova das ferramentas essenciais.

### F3.4 — Skills registry (gerência local)

**Estado:** concluída em 2026-10-19; evidências e limites estão no
[relatório F3.4](../reports/POSITRONIC_F3_SKILLS_REGISTRY_2026-10-19.md).
A parte **MCP** deste plano foi migrada para [F5](./POSITRONIC_F5_EXECUTION_PLAN.md)
(MCP App Store aberta, com catálogo GitHub, imagens no Docker Hub e
Native MCP Manager). Esta seção F3.4 preserva apenas a parte de
**Skills** como gerência **local** (não distribuição).

**Skills:** usar destinos canônicos `$POSITRONIC_HOME/global-skills/` e
`<projectRoot>/.positronic/skills/`. O legado `$POSITRONIC_HOME/skills/` é apenas leitura
compatível; não introduzir registry de aprovadas em `~/.config/alternative-positronic`.
Download/validação de assinatura não equivale a aprovação: encaminhar material
para revisão/publicação pelo Workshop. Atualização/exclusão global exige
proposta e acknowledgement exato/flag `--i-understand-this-is-global` no
service; preservam-se as operações locais diretas da ADR 0018. Reusar
`skill`/`skill-workshop`; um eventual `skill install` precisa de contrato
explícito. Não criar slash commands só por descobrir `SKILL.md`.

As hipóteses de migrador `skills/ → global-skills/`, flag experimental e
abertura de sessão por CLI/TUI no plano antigo de renomeação são planos B ou
escopos diferidos, sem entrega/necessidade ratificada para F3. Preservar leitura
legada e seed de ausentes. Da mesma forma, o migrador MCP v1 foi removido após
a reinstalação limpa; referências a `mcp server migrate` no preflight F5 são
históricas e não devem ser distribuídas como procedimento de upgrade.
**Toda referência a catálogo MCP no F3.4 antigo é apenas referência
histórica; o escopo ativo de MCP está em [F5](./POSITRONIC_F5_EXECUTION_PLAN.md).**

**Out of scope em F3.4:** marketplace de skills público, aprovação automática,
download remoto, mirror Positronic. Skills continuam sendo gerenciadas
localmente. F5 entrega distribuição MCP (catálogo, executor, `stdio`);
distribuição pública de skills continua fora do escopo desses planos.

**Critério de saída:** skills autorais/obtidas continuam passando pelo
Workshop; staging, aprovação global/local, edição CAS, separação de
comandos e descoberta não viram slash commands implícitos.

**DoD de F3.4:**

- [x] Destinos canônicos `$POSITRONIC_HOME/global-skills/` e
      `<projectRoot>/.positronic/skills/` respeitados; legado
      `$POSITRONIC_HOME/skills/` apenas leitura compatível.
- [x] Mutação global exige acknowledgement exato ou flag
      `--i-understand-this-is-global`; operações locais da ADR 0018
      preservadas.
- [x] `skill install` (se entregue) com contrato explícito; sem registrar
      slash commands só por descobrir `SKILL.md`.
- [x] Sem registry de aprovadas em `~/.config/alternative-positronic`;
      `skill-workshop` permanece como revisão.

### F3.8 — Reestruturação para independência (fork patched)

**Estado:** concluída localmente em 2026-10-19, RP0–RP4. A
[auditoria](./POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md) foi produzida antes
de RP0 e confirmou todos os workspaces/diffs. O [relatório de execução](../reports/POSITRONIC_F38_FORK_PATCHED_2026-10-19.md)
registra 26 patches, 15 ADRs, fachada/adapters, clone independente, sync real
em 105,320 segundos sem conflitos/ajustes manuais e candidata OCI final
`positronic:dev-b1b3eed535b8`. O [catálogo final](../../upstream/patches.json)
substitui o inventário preliminar abaixo como fonte das contagens atuais.
`opencode serve` conserva autoridade/contratos e não houve migração de HOME.
O produto mantém a base upstream original; o bump do ensaio não foi promovido.

**Contexto:** o superprojeto abriga o `source/opencode` como submódulo
operando como core do produto. A densidade de patches Positronic nesse
submódulo e a quantidade de capabilities próprias justificam tornar o
`<positronic>` um projeto independente que ainda aproveita melhorias
upstream. A escolha desta fase é a estratégia **fork patched**: manter uma
versão do OpenCode dentro do monorepo Positronic, com diffs mínimos,
versionados e auditáveis, e fronteira runtime explícita.

**Objetivo:** preparar a estrutura de código para que a adaptação manual
de uma atualização upstream fique concentrada em pontos de integração
catalogados. O runtime usa também `core`, `server`, `tui`, `llm`, `schema`,
`plugin`, SDK e outros workspaces: independência do submódulo não implica
que todos esses componentes caibam em `packages/opencode/` nem elimina
regressões por mudanças de contrato upstream.

**Layout e direção de dependências, a confirmar na auditoria antes de RP0:**

- `packages/opencode/` contém a aplicação CLI/servidor patched, preservando
  inicialmente seu nome técnico `opencode`; não é o pacote adaptador.
- `packages/opencode-core/` publica localmente `@positronic/opencode-core`,
  uma fachada explícita para os internals upstream usados por Positronic.
  Depende dos workspaces upstream necessários, sem importar a aplicação
  `opencode` nem capabilities `@positronic/*`.
- Os workspaces `packages/positronic-*` consomem a fachada e os contratos
  públicos preservados; a aplicação compõe esses services. Não criar
  ciclo aplicação → capability → fachada → aplicação.
- Workspaces upstream necessários são incorporados ao monorepo com
  nomes técnicos, exports, dependências nativas e licenças preservados.
  A auditoria define a lista transitiva, lockfile e base upstream por SHA;
  não presumir que só o diretório `packages/opencode/` basta para o build.

A fachada não torna APIs internas upstream estáveis por si só. Ela fixa
os exports consumidos, concentra adaptação e mantém uma única identidade
dos services/Context/Layer do Effect. O mesmo vale para locks: wrappers ou
substituições mantêm paths, protocolo entre processos e exclusão mútua dos
writers existentes, sem criar um segundo domínio de locks.

**F3.8.1 — Fronteira de patches catalogada**

A lista preliminar abaixo identifica famílias de patches de integração;
a auditoria de F3.8 deve comparar **todos** os workspaces e arquivos de
build/test/config alterados à base upstream identificada, confirmando a
cobertura e os números/paths na candidata. Contagens abaixo são do snapshot,
não limites normativos. Cada família confirmada recebe ADR com justificativa,
caminho de eliminação e teste de regressão. Numerar após o próximo ADR livre
em `decisions/`; 0031–0041 são reservas ilustrativas, não ADRs já escritos.

| ADR proposto | Assunto do patch | Justificativa resumida | Caminho de eliminação |
|---|---|---|---|
| 0031 | Composição do `AppLayer` em [`packages/opencode/src/effect/app-runtime.ts`](../../../packages/opencode/src/effect/app-runtime.ts) (registro de 15 `LayerNode` Positronic) | Sem gancho upstream para auto-registro de services próprios; composição fica em `LayerNode.group` | PR upstream com `LayerNode` dinâmico; enquanto isso, manter patch isolado em `positronic-runtime-nodes.ts` |
| 0032 | Extensão de `SystemContext` em [`packages/opencode/src/system-context/positronic.ts`](../../../packages/opencode/src/system-context/positronic.ts) (3 chaves: `session-activity`, `memory-recall`, `global-agent`) | `SystemContextExtension` é o ponto oficial, mas precisa de glue code para mapear `PositronicContext` | Reduzir para um único helper `registerTurn` nosso; manter só o "ponto de entrada" no upstream |
| 0033 | Bloco `<env>` e `<positronic_active_project>` em [`packages/opencode/src/session/system.ts`](../../../packages/opencode/src/session/system.ts) (system prompt por turno) | Composição do array de blocos do system prompt precisa de injeção Positronic | Mover composição para o adapter em `positronic/system-context/`, deixando `session/system.ts` intocado |
| 0034 | Delegação de decisão em [`packages/opencode/src/permission/index.ts`](../../../packages/opencode/src/permission/index.ts) (`Policy.authorize` recebe `inheritedRules`+`scheduleAuthorization`) | `Permission.ask` upstream delega ao nosso `Policy` via service injection | PR upstream com `Permission.Decider` opcional; enquanto isso, manter patch encapsulado em uma função pequena |
| 0035 | `Dream` consolidado como `@opencode/Dream` em [`packages/opencode/src/dream.ts`](../../../packages/opencode/src/dream.ts) | Dream é feature Positronic publicada no namespace Effect do OpenCode | Manter; é o tipo de patch que tende a ficar |
| 0036 | Dispatcher em [`packages/opencode/src/schedule/runtime.ts`](../../../packages/opencode/src/schedule/runtime.ts) (`wake_session` via `instances.load`+`prompts.promptIfIdle`) | Trigger de schedules precisa compor runtime do OpenCode | PR upstream com hook `Session.promptExternal`; enquanto isso, manter |
| 0037 | 14 comandos CLI Positronic em [`packages/opencode/src/cli/cmd/positronic-*.ts`](../../../packages/opencode/src/cli/cmd) + 24 templates `Positronic.*` em [`command/index.ts`](../../../packages/opencode/src/command/index.ts) | Comandos Positronic não cabem no registry upstream | Mover para `apps/cli/positronic/`, expostos via sub-comando ou plugin |
| 0038 | Rotas HTTP `/experimental/positronic/*` em [`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](../../../packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) e arquivos correlatos | Rotas Positronic não cabem no registry upstream | Mover para `apps/server/experimental/positronic/`, mesclando no `InstanceHttpApi` por composição |
| 0039 | Tools `journal_*` e `memory_*` em [`packages/opencode/src/tool/`](../../../packages/opencode/src/tool) (5+3 tools inteiramente nossas) | Tools são produto Positronic | Mover para `apps/server/tools/positronic/`, registradas via `ToolRegistry` dinâmico |
| 0040 | TUI: 2 plugins builtin em [`packages/tui/src/feature-plugins/builtins.ts`](../../../packages/tui/src/feature-plugins/builtins.ts) + 9 keybinds em [`packages/tui/src/config/keybind.ts`](../../../packages/tui/src/config/keybind.ts) | Plugins TUI Positronic são auto-contidos em `packages/tui/src/feature-plugins/positronic/`; restam 2 registros e 1 arquivo de config | Subir PR upstream com API de "feature plugin path"; manter 2 registros enquanto não houver suporte |
| 0041 | Identidade visual em [`packages/tui/src/attention.ts`](../../../packages/tui/src/attention.ts) e [`packages/tui/src/app.tsx`](../../../packages/tui/src/app.tsx) (`<positronic>`) | Branding | Avaliar configuração upstream de branding; manter patch isolado enquanto não houver suporte, sem presumir que `tui.json` aceite esses campos |

Os caminhos de eliminação são hipóteses a validar; referências a hooks,
registro dinâmico ou configuração não comprovam que essas APIs existam
no upstream atual. PRs upstream são opções, sem dependência de aceite externo.

**F3.8.2 — Fronteira de tipos/utilitários a estabilizar**

A lista preliminar mapeia símbolos `@opencode-ai/*` que os packages
`@positronic/*` e os patches importam. `@opencode-ai/plugin/tui` é o
contrato público de plugin aqui identificado; os demais exports precisam
de verificação de suporte/estabilidade, mesmo quando resolvem no workspace.
Esta lista orienta a decisão "reembalar ou adaptar" de F3.8 e não substitui
o inventário transitivo de dependências.

| Símbolo upstream | Consumers | Natureza | Decisão F3.8 |
|---|---|---|---|
| `@opencode-ai/core/fs-util` (`FSUtil`) | projects, global-agent, goal e glue code da aplicação, incluindo system-context | utilitário FS assíncrono (Effect) | reembalar (`@positronic/opencode-core`) |
| `@opencode-ai/core/effect/app-node` (`makeGlobalNode`) | services Positronic (confirmar consumers na auditoria) | fábrica de `LayerNode` global | adaptar via `packages/runtime/`, preservando tags e composição upstream; não criar grafo paralelo |
| `@opencode-ai/core/file-lock` (`FileLock`) | journal, memory-graphify, global-agent, skill-workshop | lock por arquivo | adaptar via `packages/platform/`, preservando protocolo e interoperabilidade; substituir implementação somente se justificado e testado |
| `@opencode-ai/core/util/wildcard` (`Wildcard`) | policy-hierarchy | match de permissões `*`/`?` | reembalar |
| `@opencode-ai/core/system-context`, `extension`, `Key` | system-context/positronic (patch) | registry de chaves de contexto | reembalar |
| `@opencode-ai/core/project` (`ProjectV2`) | system-context/positronic, schedule/runtime, session/system | resolver de projeto canônico | reembalar (cuidado: contrato deprecável) |
| `@opencode-ai/core/v1/permission` (`PermissionV1`) | session/system, tool/memory | tipos de permissão | reembalar |
| `@opencode-ai/core/location`, `location-services`, `Reference` | session/system | resolução de paths por instância | reembalar |
| `@opencode-ai/core/session/store`, `schema` | dream, maintenance-runtime, dream-journal | transcrições v2 | reembalar (risco: contrato evolui) |
| `@opencode-ai/llm` (`LLMEvent`) | dream | tipos de LLM stream | reembalar |
| `@opencode-ai/plugin/tui` (`TuiPlugin`, `TuiPluginApi`) | TUI plugins | API pública de plugin TUI | manter como está (já é contrato público) |
| `@opencode-ai/schema/legacy-event` (`LegacyEvent`) | command/index | tipo de evento interno | preservar export no workspace incorporado e cobrir compatibilidade; não presumir estabilidade pública |

**F3.8.3 — Critérios e fases da reestruturação**

A estratégia escolhida é o **fork patched**. F3.A pode compilar uma imagem
provisória do gitlink fixo para validar o packaging; F3.8 reorganiza as
fontes e conserva o contrato da imagem. As fases abaixo começam com o
desenho e o build/smoke local disponíveis, sem depender do installer de F4.
Durante a extração, cada build registra a revisão das fontes e a lista de
patches consumidas. O corte final substitui a origem por submódulo pelo
monorepo e exige rebuild e repetição dos aceites afetados antes da estável.
As etapas internas RP0–RP4 abaixo têm numeração própria, distinta das
fases do produto F0–F5 e das subfases F3.A/F3.4/F3.8/F3.0.

| Fase | Conteúdo | Pré-requisito | Saída |
|---|---|---|---|
| **RP0** | Mover `packages/positronic-*` para workspaces da raiz, atualizar consumers e impedir cópias/nomes duplicados. Referências transitórias a workspaces upstream em `source/opencode` são explícitas até RP1; cada etapa mantém build funcional. | Auditoria/layout e ADRs pertinentes versionados, conforme D3. | Capabilities fora do submódulo; independência completa só após RP1/RP4. |
| **RP1** | Incorporar aplicação `packages/opencode/` e workspaces upstream transitivos; criar a fachada distinta `packages/opencode-core/` (`@positronic/opencode-core`), adapters e lockfile da raiz. Eliminar dependências de workspace no submódulo. | RP0 concluído. | Build funcional e fachada versionada/empacotável localmente; publicação pública não é gate de F3. |
| **RP2** | Isolar/catalogar todos os patches confirmados pela auditoria nos workspaces afetados, incluindo aplicação, TUI e suporte. Separar arquivos próprios de alterações upstream para reaplicação inequívoca. | RP1 concluído. | Base upstream por SHA, patches/diffs e ADRs correspondentes; regressão verde. |
| **RP3** | Em checkout/branch descartável do layout resultante, integrar commit upstream real por SHA, reaplicar patches e medir ajustes, conflitos, tempo e regressões. | RP2 concluído. | Ensaio real de sync registrado; não promover automaticamente o bump ao produto. |
| **RP4** | Retirar gitlink e entrada `.gitmodules` de `source/opencode` após verificar que fontes, histórico/base, atribuição e alterações locais foram preservados. Atualizar scripts, docs, hooks e workflows que usavam o layout antigo. | RP3 validada e build sem dependência do submódulo. | Monorepo autocontido, rebuild e aceites afetados repetidos; nenhum dado de HOME movido. |

**Critérios de saída da estratégia "fork patched":**

1. No sync de aceite RP3, ajustes manuais de reaplicação dos patches tocam
   ≤ 5 arquivos de integração upstream. Registrar arquivos e conflitos;
   os diffs originais do upstream não entram nessa contagem. A meta é
   reavaliada a cada bump, sem prometer esse limite para qualquer revisão.
2. Ciclo completo de `fetch + integração + reaplicar patches + typecheck + tests`
   em ≤ 1 dia útil (≤ 8 horas de trabalho ativo, com tempo decorrido também
   registrado). Usar cherry-pick ou rebase conforme ADR 0001; registrar SHAs
   inicial/upstream/resultante e a seleção do commit, sem ensaio vazio ou
   commit já integrado. Justificar a representatividade para a fronteira
   runtime; atualização apenas documental não atesta essa fronteira.
   Falha da meta mantém RP3 aberto para reduzir o
   acoplamento ou revisar explicitamente o critério; não fecha por ressalva.
3. Cada patch tem pelo menos um teste que falha se o patch for removido.
4. 100% dos patches têm ADR ativo em `decisions/` com caminho de eliminação
   registrado.
5. Lista de patches com mais de 6 meses é revista a cada release Positronic;
   para cada patch é registrada a decisão "manter", "mover" ou "subir PR
   upstream".

**Recuperação da reestruturação:** antes de RP4, preservar referências Git
da base e do fork patched e confirmar que nenhuma alteração local foi
perdida. Conduzir etapas em commits/checkout isolado; se build, contratos
ou sync falharem, manter a última candidata funcional e corrigir antes
do corte. Reverter a estrutura não exige mover, converter ou restaurar
dados do HOME. A revisão de ADRs/AGENTS/scripts que descrevem o layout
vigente acompanha RP4; decisões de storage/autoridade continuam preservadas.

**F3.8.4 — Out of Scope de F3.8**

- Reescrita do runtime OpenCode em runtime próprio. Esse é o destino
  estratégico de longo prazo, mas não é trabalho desta fase.
- Reorganização das capabilities Positronic já fechadas (Projetos, Skills,
  Goals, Schedules, Heartbeat, Memory, Journal, MCP, HOME, Agent Harness).
  F3.8 preserva os contratos e a precedência de ADRs dessas capabilities.
- Mudança do prefixo HTTP `/experimental/positronic/`. Qualquer alteração é
  release maior.
- Remoção do launcher `positronic-dev.sh`. Ele continua como fluxo dev,
  adaptado ao novo layout; dev/prod compartilham o mesmo HOME canônico
  salvo override explícito, sem presumir um HOME dev separado.
- Reativação de `opencode upgrade`/auto-update na imagem. F3.A bloqueia
  upgrades internos; F4.F1 entrega canais e distribuição, com atualização
  do core por operação externa.

**F3.8.5 — Riscos específicos de F3.8**

| Risco | Mitigação |
|---|---|
| Acúmulo de patches sem ADR | Gate de "todo patch novo exige ADR próprio" no checklist de PR |
| Submódulo ainda é risco operacional | Até o corte RP4, builds registram gitlink/fontes e patches exatos; a imagem publicada contém seus artefatos, sem depender do checkout instalado. RP4 troca a origem pelo monorepo e revalida a candidata |
| Reembalagem de `@opencode-ai/core` torna-se dependência mal-comportada | Disciplina de versionamento próprio: cada bump do OpenCode gera versão `@positronic/opencode-core` com changelog, testada em CI antes de promote |
| Patches em `permission/index.ts` e `session/system.ts` exigem revalidação a cada bump | Testes de regressão obrigatórios em RP2; bloqueia release Positronic se falharem |
| Reorganização colide com packaging/checks | F3.8 usa build local de F3.A e revalida imagem, scripts, drivers e SDK no novo layout; installer e publicação continuam em F4 |
| `[R-Alt-15] Remoto:` validação cross-host ainda pendente | Não é tocado por F3.8; F4.F6 mantém cronograma |

**F3.8.6 — Definition of Done de F3.8**

- [x] Auditoria da candidata produzida e versionada, com escopo/revisão e
      inventário de patches/dependências confirmando F3.8.1/F3.8.2; o
      draft ausente não é usado como evidência de auditoria já executada.
- [x] ADRs das famílias confirmadas (0031–0041 são propostas) escritos com
      justificativa, diff mínimo, teste de regressão e caminho de eliminação.
- [x] Capabilities movidas para a raiz em RP0; dependências transitórias
      no submódulo eliminadas em RP1 e independência final comprovada em RP4.
- [x] Pacote `@positronic/opencode-core` reembalando os símbolos de
      F3.8.2 marcados "reembalar", versionado, empacotável e consumido
      pelos workspaces locais, com changelog.
- [x] Adapters de `FileLock` e `makeGlobalNode` em `packages/platform/` e
      `packages/runtime/`, com testes de interoperabilidade entre processos,
      identidade dos services e composição com o runtime upstream.
- [x] Um sync upstream real executado e medido, com relatório em
      `reports/POSITRONIC_F38_UPSTREAM_SYNC_<data>.md`.
- [x] Lista de patches vigente revisada; patches com mais de 6 meses
      recebem decisão registrada.
- [x] `source/opencode` deixa de ser submódulo; aplicação em
      `packages/opencode/`, fachada em `packages/opencode-core/` e todos
      os workspaces transitivos têm fonte no monorepo, sem duplicatas (RP4).
- [x] Registro de build identifica a nova origem do runtime; imagem
      reconstruída e aceites locais afetados repetidos na revisão final.
      F4 consome essa origem no manifesto e executa G-R7/G-R15.
- [x] Workspaces, imports, locks, typecheck, drivers de integração,
      scripts de sync/build, geração SDK e checks documentais adaptados
      ao monorepo; comandos atuais documentados e exercitados sem o
      diretório `source/opencode`. Paths do snapshot anterior são históricos.
- [x] Validação V2, `bun run docs:capabilities:check` e typecheck de todos
      os workspaces Positronic/CLI/TUI e adapters alterados passam no novo
      layout; incluir dependências upstream modificadas e consumidores SDK.
- [x] A reestruturação não altera contratos vigentes: `opencode serve`
      continua autoridade, audit append-only preservado, OKF/Heartbeat/Dream
      continuam opt-in, Journal/Memory não migram automaticamente.

### F3.0 — Aceites operacionais herdados do plano de capabilities

Esta seção incorpora os cinco itens que permaneciam abertos no plano residual:
R9, R10, R11.4, R12 e R13.1. O histórico e a evidência anterior permanecem em
[`closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md`](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md);
os critérios abaixo são a fonte vigente para o trabalho restante.

R1/R2/R3′ (projetos), R8 (exit codes), R11.1–R11.3 (Stage II mecânica/HTTP),
R14 (categorias), R13.3 (importação local) e R13.2/R13.4 (decisões de retenção)
têm fechamento documentado e não são trabalho novo desta seção. Limites do
smoke MG6/Bun pertencem à validação da candidata, sem reabrir MG0–MG6.

Há trabalho que o agente pode preparar ou executar em fixtures e há passos de
aceite que dependem do operador, recursos reais ou decisões humanas. Marcar um
item como parte de F3 não concede credenciais, não aprova efeitos externos e
não autoriza leitura ou mutação em HOME real. Os itens F3.0.1–F3.0.5 devem
ter evidências e relatórios próprios; fixtures não substituem aceite em
ambiente real quando esse aceite é exigido.

**F3.0.1 — Smoke E2E MCP de quatro servidores (antigo R9)**

**Origem:** [broker v2](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e
[transições](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md),
atualizados pelo R9 do residual. O [bench de 30/09](./closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md)
usa F2.1/v1 e serve apenas como histórico.

**Já comprovado:** o smoke v2 executou `initialize`, `tools/list` e uma
chamada segura para AgentMail, Khan Calendar, Deep Research e Notes numa
instância Positronic `serve` ativa. As mudanças Global → Local → Global
alteraram `refreshKey` sem reiniciar o servidor. O relatório e o driver estão
referenciados no plano residual arquivado e no `TEST-GUIDE.md`.
Reusar `source/opencode/tests/integration/mcp-local-image-smoke/percival-v2.ts`
(path relativo ao superprojeto; conferir cwd do driver no fork); o editor de
setup e a recuperação de snapshots v2 já estão implementados. O runtime usa
as imagens locais atuais, sem exigir o registry OCI privado do bench antigo.

**Trabalho restante:**

- [ ] Criar fixture CI sem credenciais para AgentMail, Deep Research e Notes.
      Conferir o transporte usado pela imagem AgentMail e os providers/retriever
      HTTP de Deep Research; não pressupor IMAP. Usar vault fictício e
      descartável para Notes. Separar claramente fixture de CI do smoke com
      imagens/configurações reais.
- [ ] Incluir Khan Calendar na matriz local sem credenciais, com workspace
      sintético e `KHAN_WORKSPACE_DIR` confinado à fixture; registrar cobertura
      individual dos quatro servidores. A fixture deve ser executável
      localmente; integração ao pipeline de release pertence a F4.F1.
- [ ] Com Docker Engine ativo, percorrer pela TUI real cada servidor:
      `install-local`, `configure`, `discover-tools`, revisar allowlist antes
      de ativar, `activate`, alternar Global ↔ Local numa sessão Positronic
      ativa, verificar tools disponíveis e chamadas sem reiniciar e executar
      `delete` com confirmação tipada.
- [ ] Registrar em `TEST-GUIDE.md` data, revisões e IDs das imagens, resultados
      por servidor, transições de escopo e exclusões tipadas. Não registrar
      credenciais ou conteúdo privado.

**Responsabilidades:** fixture e documentação podem ser preparadas pelo
agente. O percurso TUI requer operador, Docker Engine e revisão humana das
allowlists/configurações antes da ativação.

**F3.0.2 — Smoke integrado de schedules (antigo R10)**

**Origem:** [issue 0008](./closed/POSITRONIC_ISSUE_0008_GLOBAL_SESSION_SCHEDULE_PLAN.md),
[preapproval](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md) e
[remoção do wizard/grants mutantes](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md).

**Já comprovado:** houve smoke operacional parcial com `opencode serve`,
provider local determinístico, ferramenta real com efeito observável, sessão
global e TUI. A causa das falhas da suíte HTTP conjunta foi identificada e
corrigida (paths de Policy resolvidos ao montar a camada, com 26/26 na suíte
composta). Bloqueio/retry, invalidação, `deny`, controles de escopo e UX foram
exercitados em execuções distintas no
[smoke parcial](../reports/POSITRONIC_SCHEDULE_SMOKE_2026-10-17.md).
A chamada manual então observada já era permitida pela policy própria da
sessão: prova ausência do contexto de grants, sem provar bloqueio manual.
Resta uma única corrida encadeada A/B.

**Critério restante:** executar uma corrida encadeada em HOME/projeto
temporários com sessão global, `projectPath`, `trust: minimal`, schedules A/B
recorrentes, grants mínimos e efeito observável confinado à fixture. Cobrir:

1. A bloqueia sem grant; TUI e audit mostram o bloqueio e os IDs do schedule/run.
2. Grant mínimo de A não é herdado por B, outra ferramenta/pattern ou chamada
   manual sob policy própria restritiva; retomar A por retry explícito
   preservando `runID`, conferir efeito e `succeeded` antes de editar A.
3. B recebe grant próprio que permita passar pelo trigger, mas regra `deny`
   da ferramenta no projeto a bloqueia como `skipped` terminal; verificar
   evento de audit com scope e IDs. B não é elegível para retry de bloqueio.
4. Editar o prompt de A exige confirmação `invalidate`; aprovação antiga fica
   obsoleta e bloqueia a execução.
5. Remover o deny; observar uma nova ocorrência recorrente de A bloqueada
   por `approval-stale` antes de reaprovar grants da definição atual.
   Inspecionar fingerprint `current`, guardar o run bloqueado para retry e
   pausar ocorrências extras. Não esperar uma segunda ocorrência de `once`;
   usar agenda separada para seu controle de retry.
6. Na TUI, `a` mostra grants armazenados em modo somente leitura; `Shift+R`
   retoma run bloqueado preservando ID; `x` exige confirmação tipada para
   excluir. Exercitar separadamente estado `uncertain`, inspecionar o efeito
   e obter confirmação `retry-possible-duplicate` se o operador decidir
   repetir. Preservar `runID` e registrar a possível duplicação; não confundir
   essa decisão com retry de bloqueio pré-dispatch nem fazer replay automático.
7. Confirmar os controles de outra sessão → `skipped`, schedule sem
   `projectPath` → `blocked`, e ausência de prompt, email ou credenciais no
   `audit.jsonl` sanitizado.

Usar fixture/driver reutilizável e registrar provider utilizado, revisão-base,
IDs de schedule/run, efeitos, auditoria e limites. O relatório deve atualizar
as pendências dos três planos de origem. Não presumir avaliação semântica do
LLM a partir de um provider determinístico.

**Responsabilidades:** o agente pode preparar fixture, driver, relatório e
executar o ensaio com efeitos locais descartáveis. O operador deve acompanhar
o fluxo TUI e autorizar o provider e os efeitos escolhidos para o ensaio.

**F3.0.3 — Pipeline integrada Stage II do Journal (antigo R11.4)**

**Origem:** [Stage II](./closed/POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md),
com fechamentos posteriores R11.1–R11.3 no residual e no
[relatório de reconciliação](../reports/POSITRONIC_STAGE_II_RECONCILE_2026-10-17.md).

**Já comprovado:** restore preserva identidade/evidência na ausência de
mudança material; recovery mecânico SQLite após retract sem ACK preservou
suporte independente; HTTP autenticado exerceu ACL, dry-run, apply,
reaplicação e drift. Cinco entradas/replay 3→1→5→2→4 passaram com adapters
Graphify/SQLite injetados. Esses marcos estão fechados. A
[correção de recovery](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md)
também entregou worker/reautorização/diagnósticos; falta comprovar a composição
completa da pipeline de conversão, não implementar esses mecanismos novamente.

**Critério restante:** numa fixture sintética revisada, executar inventário →
backup → conversão → verificação/dry-run → apply → bridge/replay em SQLite,
com cinco entradas e replay na ordem 3→1→5→2→4. Repetir os contratos
pertinentes em Graphify. A corrida deve usar `MemoryAccess` e o worker de
recovery de produção; o harness atual injeta o adapter de bridge e não fecha
esse critério.

Registrar identidade por entrada e demonstrar que reorder/replay da mesma
revisão não cria observação nova. Relatar dispatch, recovery, resultado final,
comandos e limites em `reports/POSITRONIC_STAGE_II_RECONCILE_<data>.md`.
Fixtures sintéticas não dependem de R13.1 nem autorizam acesso ao HOME do
operador.

**Responsabilidades:** execução em fixture e correções mecânicas são do
agente; não há decisão humana pendente para o ensaio sintético, desde que
nenhum HOME/corpus real seja usado.

**F3.0.4 — Avaliação supervisionada da skill de navegação (antigo R12)**

**Origem:** [workflow skill, SW3.1](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md).
Template, instruções globais/locais, assets, seed, descoberta em dois projetos
e adaptação à Memory global já foram entregues. A
[separação skills/comandos](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md)
está fechada sem delegação: R12 avalia uso pelo agente, sem reabrir essa issue.

**Bloqueio humano:** escolher/autorizar um provider e modelo LLM real e
disponibilizar a configuração efetiva para a fixture. A tentativa anterior
não iniciou uma sessão LLM e não encontrou provider utilizável.

Com essa configuração, usar HOME temporário e o mesmo grafo Memory global nos
projetos A/B. Preparar nó factual, relação, Dream, journal e arquivo atual
contraditório com proveniência e grants controlados. Executar os oito cenários
do plano de origem: retomada com justificativa; discovery e carregamento da
skill; leitura/navegação/journal conforme necessário; distinção entre
histórico e estado atual; tarefa simples sem consulta compulsória; negação
explícita sem bypass; nenhuma escrita/rebuild/delete; e repetição em B sem
vazamento de evidências de A negadas, inclusive por busca, ID, contagem,
travessia ou proveniência. Trocar projeto/diretório não altera storage nem
concede/revoga grants.

Publicar transcripts sanitizados, provider/modelo, conteúdo/revisão da skill,
resultado individual dos cenários e limites em
`reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_<data>.md`.

**Responsabilidades:** o agente pode preparar fixture, harness e relatório;
a escolha e autorização do provider/modelo dependem do operador. A avaliação
não deve consultar dados do HOME real.

**F3.0.5 — Gate G2 de Journal em HOME real (antigo R13.1)**

**Origem:** [Journal principal](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md)
e R13.1 do residual. Este é um gate humano e mutável.

A importação local de 15/10 preservou 117 entradas e removeu quatro arquivos
legados sem backup. O [repair de 16/10](./closed/POSITRONIC_JOURNAL_IMPORT_MEMORY_REPAIR_PLAN.md)
projetou 115/115 revisões ativas (`sent`, `published = 1`, `synced`) e preservou
duas supressões, sem mudar as revisões projetadas; os 117 documentos foram
conferidos contra o estado atual. Portanto, a descrição antiga de todas as
notas sem projeção foi superada. Isso não demonstra rollback nem o estado do
HOME na data de um futuro aceite.

O preflight posterior de metadados não verificou pausa, projeção Memory atual
ou snapshots externos. Os snapshots técnicos do repair contêm IDs/revisões,
sem corpos; não repõem o backup legado ausente. A divergência histórica de
hash de uma nota `cold`, anterior ao repair e fora do lote, continua como
exceção documentada, sem autorização para reativá-la. Não repetir conversão
ou backfill já concluídos, nem simular rollback sem fonte/backup verificável.

**Antes de qualquer escrita:** o agente prepara um plano de recuperação
revisado a partir de inspeção read-only, com HOME/alvo exatos, ações, fontes e
destinos de backup, estado de pausa, corte coordenado, replay, validação de
Memory, rollback que preserve notas posteriores ao corte, critérios de parada
e cleanup. O operador revisa o plano e autoriza explicitamente cada alvo e
ação mutável. A autorização por si só não fecha G2.

O inventário read-only de D4 não chama inicialização/seed, rotinas que
criem locks/índices nem `projection-repair --dry-run`: este último grava
snapshot de auditoria (C18). Registrar metadados sanitizados fora do HOME
alvo. Preparar e ensaiar recuperação em cópia isolada antes da operação
real; a cópia não fecha sozinha G2. A revisão editorial das notas exigida
pelo rollout integra a revisão humana do alvo, sem tratar o repair como
aprovação do conteúdo.

**Critério de aceite após autorização:** executar e documentar para o alvo
autorizado o corte coordenado, replay/integração Memory nos backends
pertinentes e rollback demonstrado, com backup verificável e preservação de
notas posteriores ao corte. Se não for possível demonstrar recuperação
segura, manter G2 aberto e não mutar o HOME.

**Responsabilidades:** preparar inventário read-only e proposta de recuperação
é trabalho do agente. Autorizar o alvo/ações e decidir se aceita os riscos é
responsabilidade do operador; execução mutável só ocorre dentro do escopo
explicitamente autorizado.

## Definition of Done (F3)

Checklist de aceite de produto. Contratos aprovados e código prévio não
transformam distribuição/smoke pendentes em entrega. As marcas de base entregue
abaixo remetem aos registros anteriores; os aceites F3 continuam abertos.
Presença de mecanismos não certifica conformidade integral: as lacunas da
inspeção C01–C23 também precisam ser tratadas nos aceites correspondentes.

**Base entregue reconhecida nos planos executados:**

- [x] Templates de identidade/projeto/skills e seed dev versionados.
- [x] Scaffold, Git init e bootstrap de `projects create`, clone e delete no código.
- [x] Reconciliação de contexto e `projects orphans` concluídos em R1/R2;
      paridade HTTP clone/analyze e confinamento concluídos em R3′.
- [x] Skills F4, aprovação global/local, gestão, visual e separação de
      comandos/discovery entregues; polimento do rascunho Navigator não é
      inferido desse aceite.
- [x] Goal Workshop e integração HTTP/CLI de create/edit/lifecycle entregues.
- [x] Heartbeat v2 global e presets entregues, disparo/restart em HOME isolado.
- [x] Schedule Workshop/grants por run/painel de leitura entregues; smoke
      parcial existente, corrida integrada ainda em F3.0.2.
- [x] Memory global MG0–MG6, Graphify/SQLite, Navigator/UX e workflow skill
      entregues nos limites registrados; avaliação semântica em F3.0.4.
- [x] Journal OKF e recovery/diagnósticos implementados; G5 e movimentação
      de categorias/R14 aceitos em fixture, sem liberação de produção.
- [x] Importação local das 117 e projeção de 115 revisões documentadas;
      duas supressões preservadas, sem fechamento de G2/rollback.
- [x] Broker MCP v2, setup guiado e transições implementados; quatro
      servidores chamados no smoke v2, percurso TUI ainda em F3.0.1.
- [x] Agent Harness funcional/visual, editor e CAS entregues; smoke em
      processos separados loopback, com identidade real preservada.
- [x] Regressão subprocesso dos códigos de saída entregue em R8.
- [x] Identidade e bearer implementados no servidor; cross-host ainda sem aceite.

**Dockerização e reestruturação interna (por subfase):**

As cinco subfases F3.P/F3.A/F3.4/F3.8/F3.0 têm critérios próprios. O
resumo abaixo é o **aceite de fechamento de F3**; F3.P é preparação,
as quatro ondas seguintes entregam e validam a candidata final.

- [x] **F3.P — Pré-condições.** Desenho/pins e baselines registrados;
      pendências e autorizações diferidas têm gate/dono explícitos.
- [x] **F3.A — Dockerização.** Imagem `positronic:dev-<revisão>` builda em
      `linux/amd64`, sobe via `docker run`, responde a `version`/health,
      tem `USER` não-root, smoke com `--cap-drop=ALL`, labels OCI e healthcheck
      real. Seed/assets e config global efetiva ajustados (C03–C07).
      Origem do runtime e contexto de build identificados; nenhum
      checkout é necessário para executar a imagem. Upgrades internos
      upstream bloqueados (C02/C22); publicação/installer são F4.
      Aceite local em 2026-10-19: [relatório F3.A](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md);
      F3.8 revalida a origem/layout final.
- [x] **F3.4 — Skills registry.** Skills autorais/obtidas continuam
      passando pelo Workshop; staging, aprovação global/local, edição
      CAS, separação de comandos e descoberta não viram slash commands
      implícitos. Catálogo público MCP migrou para F5. Implementação e
      limite de leitura do diretório legado: [relatório F3.4](../reports/POSITRONIC_F3_SKILLS_REGISTRY_2026-10-19.md).
- [x] **F3.8 — Fork patched.** Capabilities movidas para a raiz (RP0);
      aplicação, workspaces transitivos e fachada `@positronic/opencode-core`
      independentes do submódulo (RP1); patches catalogados com ADRs de
      numeração confirmada e aplicados (RP2);
      um sync upstream real executado e medido (RP3); submódulo
      removido (RP4). No sync de aceite, ajustes manuais ≤ 5 arquivos;
      ciclo ≤ 1 dia útil; 100% dos patches com ADR.
- [ ] **F3.0 — Aceites herdados.** F3.0.1 (MCP), F3.0.2 (Schedules),
      F3.0.3 (Journal Stage II), F3.0.4 (Memory), F3.0.5 (G2) com
      relatórios próprios, evidências sanitizadas e provider/modelo
      real autorizado quando aplicável.

**Contratos locais para fechar F3:**

- [ ] Opt-ins preservados: MCP desativado, Heartbeat não configurado,
      Dream/recall desligados e OKF/manutenção sem ativação pelo seed.
- [ ] CLI/HTTP/TUI e serviços preservam deny, operator-only, CAS,
      acknowledgement global e grants de schedule-run na regressão local.
- [ ] C08 corrigida: prévias públicas omitem credenciais, incluindo valores
      de `env`, e mantêm vínculo privado com fingerprint/CAS. Snapshots
      privados podem conter segredos, sem mounts/imagens por inferência (C09).
      Regressão usa segredos sintéticos, verifica serialização/erros/logs
      públicos, conflito por mudança só no valor privado e apply/recovery
      exatos. Omitir segredos da projeção não pode removê-los dos dados
      privados efetivos de apply.
- [ ] C10/C11 corrigidas: sem coleta implícita de operações terminais;
      expiração de handle separada de retenção, schema/diagnóstico atuais,
      limites de admissão preservados e purge desabilitado (ADR 0030).
      Regressão avança o relógio além do expiry, executa escrita/manutenção/
      restore e restart, confere retenção/idempotência/recovery e recusa
      por limite sem descarte. Atualizar consumidores e docs geradas de C11.
- [ ] C12 atualizado e smoke Memory/Dream executado com Bun fixado,
      contratos globais v3 e grants por evidência; Docker/volume permanece
      no aceite separado da ADR 0022.
- [x] Skills F3.4 preservam revisão e acknowledgement global; decisões de
      reestruturação registradas em ADR antes de alterar contratos.

G-R7/G-R15, doctor integral/backup/audit operacional e remoto são aceites
exclusivos de F4; catálogo/executor são de F5. F3 preserva os contratos e
as evidências locais sem declarar essas entregas sucessoras concluídas.

**Aceites herdados:**

- [ ] **F3.0.1 / R9 — MCP:** fixture sem credenciais, TUI dos quatro servidores,
      allowlists revisadas e `TEST-GUIDE.md` com evidências sanitizadas.
- [ ] **F3.0.2 / R10 — Schedules:** corrida integrada, relatório e três planos
      de origem atualizados com os critérios comprovados.
- [ ] **F3.0.3 / R11.4 — Journal:** cinco entradas e replay 3→1→5→2→4 com
      MemoryAccess/worker de produção em SQLite e Graphify, com relatório.
- [ ] **F3.0.4 / R12 — Memory navigation:** provider/modelo real autorizado,
      oito cenários, transcripts sanitizados e relatório.
- [ ] **F3.0.5 / R13.1 — G2:** plano/ações autorizados, backup verificável,
      corte/replay/Memory e rollback que preserve notas posteriores.
- [ ] Gates técnicos herdados: `./positronic/scripts/positronic-typecheck.sh`
      (raiz do superprojeto) e `bun run docs:capabilities:check` (cwd
      `source/opencode` antes de RP4; raiz do monorepo depois da adaptação)
      aprovados na implementação candidata;
      não substituem os aceites operacionais acima.
      Regeneração de contratos alterados cobre o SDK JS experimental;
      ausência de diff em `packages/client` não dispensa seus consumidores.

**Ambiente e validade das evidências:**

| Aceite | Ambiente | Limite |
|---|---|---|
| F3.A/F3.4 | Imagem local, HOME/projetos sintéticos persistentes, UID/GID de produção | Recriar container confere seed/config/skills/scaffold e arquivos de fixture; não homologa Memory/volume nem invocação MCP no core |
| C08/C09 e F3.0.1 | Host com CLI/Engine Docker; configs sintéticas para regressão, recursos reais somente no percurso autorizado | Não montar socket nem credenciais Docker no core; transporte containerizado permanece F5 |
| C10–C12, F3.0.2–F3.0.4 | Build nativo das mesmas fontes finais, HOME/projetos temporários; SQLite/Graphify quando exigidos | Não usar esses resultados como aceite Memory/Docker; provider real somente em F3.0.4 ou ensaio explicitamente autorizado |
| Preparação D4 / F3.0.5 | Inspeção read-only; depois, alvo real e ações especificamente autorizados | G2 continua aberto até backup/corte/replay/rollback demonstrados; nenhuma escrita é autorizada por esta revisão |

Cada relatório registra revisão das fontes, toolchain, ambiente, comando,
resultado e limites; evidência anterior a uma mudança material precisa ser
repetida nos cenários afetados. F3 permanece aberto enquanto faltar qualquer
aceite obrigatório, inclusive gates humanos. A espera por autorização não
impede preparação independente nem autoriza declarar a fase concluída.

<a id="f3a--f3-acceptance-gate-do-resolver-padrão-project-antigo-r7"></a>
<a id="gate-r7"></a>

### G-R7 — Gate delegado de Projects

Definição e execução canônicas em [F4 — G-R7](./POSITRONIC_F4_EXECUTION_PLAN.md#gate-r7).
O installer é F4.F4; o smoke local de F3 prepara o fluxo, sem fechar o gate
pós-instalação ou exigir installer para encerrar F3.

<a id="f3b--f3-acceptance-gate-do-agente-global-agent-antigo-r15"></a>
<a id="gate-r15"></a>

### G-R15 — Gate delegado do agente global

Definição e dez observações canônicas em [F4 — G-R15](./POSITRONIC_F4_EXECUTION_PLAN.md#gate-r15).
O aceite instalado pertence a F4.F4; F3 entrega seed/config/assets e
validação local. Não há um segundo checklist independente deste gate em F3.

## Sequência e decisões ainda abertas

A Fase 3 tem **preparação F3.P e quatro ondas de implementação/aceite**.
F3.P resolve os requisitos anteriores ao build; não altera D1, que escolhe
F3.A como primeira onda. O inventário read-only e a proposta de recuperação
G2 de D4 acompanham essa onda em paralelo; a parte mutável continua
dependente de autorização específica.

1. **F3.A — Dockerização.** Construir o `positronic/Dockerfile`, ajustar
   entrypoints, healthcheck e labels OCI; produzir a imagem
   `positronic:dev-<revisão>` por build local e validar `version`/health em
   `linux/amd64`. Ajustes C03–C05 (seed/assets) e C06/C07 (config global)
   entram aqui, junto ao bloqueio de upgrades internos C02/C22. Reusar
   `@positronic/projects` e os templates de
   identidade/projeto/skills. Compilar do gitlink fixo até F3.8 e copiar
   somente artefatos/assets para a imagem runtime. Homologar HOME
   persistente, paths canônicos/XDG e UID/GID.
2. **F3.4 — Skills registry.** Preservar gerência local de skills
   (staging, aprovação global/local, edição CAS, separação de comandos);
   nenhuma entrega de catálogo público (migrou para F5).
3. **F3.8 — Fork patched.** Produzir a auditoria diferida por D3 antes
   de RP0; confirmar ADRs e layout. Mover capabilities (RP0), incorporar
   aplicação/dependências e fachada `@positronic/opencode-core` (RP1),
   isolar patches confirmados (RP2), validar sync upstream (RP3) e remover
   o submódulo (RP4). Registrar origem e revalidar imagem/F3.4 após o corte.
   Publicação do `release-manifest.json` é F4.F2; installer não é
   pré-requisito desta onda.
4. **F3.0 — Aceites herdados.** F3.0.1 (MCP), F3.0.2 (Schedules),
   F3.0.3 (Journal Stage II), F3.0.4 (Memory), F3.0.5 (G2) com
   relatórios próprios e autorizações pertinentes. G-R7/G-R15 ficam
   inteiramente em F4.F4; os links de F3 preservam a rastreabilidade.

C08/C09 precedem F3.0.1, C10/C11 precedem F3.0.3 e a parte mutável de
F3.0.5; C12 é corrigido e executado antes de encerrar a regressão Memory.
Essa preparação pode ocorrer antes/durante F3.8, com revalidação na origem
final. P0.4 e P2.3 só bloqueiam seus gates específicos, não a primeira onda.

`F4` (release/install) e `F5` (MCP App Store) são fases subsequentes. F3
**não** depende de F4/F5 para fechar; F4 depende de F3, e F5 depende de
F3 e F4.

A ordem não autoriza operação em HOME real nem efeitos externos.
As pendências têm donos e momentos distintos:

- **F3.P/F3.A:** pins de bases/Bun/fontes, desenho e homologação dos
  entrypoints, probe, seed, contrato HOME/paths e leitura efetiva de secrets.
- **F3.8:** auditoria, ADRs dos patches, dependências transitivas e sync medido.
- **F3.0:** revisão de allowlists/TUI, provider/modelo real de R12 e plano/
  autorização específicos de G2, conforme responsabilidades de cada item.
- **F4.F1/F4.F2:** namespace real Docker Hub, assinatura, `linux/arm64` e
  schemas de publicação; não bloqueiam a candidata local F3.
- **F5:** executor/integração Docker do broker, transporte `stdio` confiável,
  schemas e URLs definitivas do índice MCP.

Não substituir contratos vigentes por conveniência do release nem transformar
pendências de fases sucessoras em pré-condições do build local.

<a id="decisões-de-execução-registradas-em-2026-10-19"></a>

## Decisões de execução registradas em 2026-10-19

Esta seção registra, sem reabrir os ADRs vigentes, as escolhas feitas pelo
operador em 2026-10-19 antes do início da execução de F3. Elas **não
substituem os contratos vigentes** (ADRs 0001–0030; 0031–0041 são propostas
de numeração, sem arquivos existentes no snapshot) nem antecipam F4/F5; cada item aponta para a cláusula do
plano que ele resolve ou para o trabalho que ele libera. Reversões devem ser
registradas em revisão posterior desta seção.

| # | Decisão | Consequência para F3 | Origem no plano |
|---|---|---|---|
| **D1 — Onda inicial** | A primeira onda de implementação é **F3.A — Dockerização**, preparada por F3.P | Produzir `positronic/Dockerfile` + `.dockerignore`, entrypoints `run`/`server`/`version`, healthcheck real, labels OCI, paths/HOME/UID/GID e seed/config corrigidos (C03–C07). F3.4, F3.8 e os aceites finais F3.0 são posteriores; a preparação read-only de G2 acompanha a primeira onda (D4). | §"Sequência e decisões ainda abertas" e §F3.A |
| **D2 — Lacunas C08/C09/C10/C11** | Tratar como **correções obrigatórias em F3**, antes dos aceites | C08/C09 (prévia MCP e snapshots com `env`): omitir credenciais inline na prévia pública, preservar CAS/fingerprint e o vínculo de snapshots privados. C10/C11 (Journal): corrigir `BundleJournalStore` para não coletar operações expiradas em novas escritas e alinhar o diagnóstico `retention-policy-required` à ADR 0030. Nenhuma exceção permanente. | §F3.0 (C08/C09/C10/C11) e revisão do código de 2026-10-17 |
| **D3 — Draft de auditoria F3.8** | Diferido na decisão inicial; **cumprido em F3.8** em 2026-10-19 | Auditoria `POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md` produzida e versionada antes de RP0. Evidências no relatório F3.8. | §F3.8.1/F3.8.6 e nota sobre o draft ausente |
| **D4 — Escopo de F3.0.5 (G2)** | **Incluir na primeira onda**, mas apenas no limite permitido pelo plano: inventário read-only e plano de recuperação proposto | A parte mutável (corte coordenado, replay/integração Memory, rollback com backup verificável) continua exigindo autorização explícita por alvo e ação do operador antes de qualquer escrita. Sem autorização, G2 permanece aberto. | §F3.0.5 |
| **D5 — Repositório público vs pessoal** | `bill-kopp-ai-dev/alternative-positronic` é **work-in-progress** (força-push permitida, preserva C01–C23); `p-bean-labs/positronic` é **release** (força-push vedada, nasce limpa) | Clonagem manual do operador **entre F3.A e F4.F2**, a partir do commit do superprojeto que produziu a **primeira imagem OCI candidata local** homologada, com `source/opencode` no gitlink homologado em F3.8. Repo da org começa **privado** até o primeiro `git tag vX.Y.Z` em F4.F1. Repo pessoal vira **read-only** após a clonagem, preservando relatórios históricos. **Sem fork**, **sem mirror**, **sem transferência** via GitHub; apenas `git clone --no-local` + `git push` inicial. Slug `pbeanlabs` no Docker Hub (vide [registry-namespace.md](../registry-namespace.md)) e slug `p-bean-labs/positronic` no GitHub compartilham a raiz por convenção e são identificadores independentes. | Novo; detalhe em [`positronic/docs/repository-fork-strategy.md`](../repository-fork-strategy.md) |

**Itens explicitamente fora do escopo desta execução:**

- Publicação em Docker Hub, `release-manifest.json`, assinatura e `linux/arm64`
  → continuam F4.F1–F4.F2.
- Transporte `stdio` confiável, executor host restrito, catálogo MCP aberto →
  continuam F5.
- Instalação/upgrade, IaC, operações, remoto, doc site → continuam F4.
- Gates pós-instalação **G-R7** e **G-R15** → continuam F4.F4; os links
  preservados em F3 mantêm a rastreabilidade, mas não fecham nada.
- Décisão sobre o namespace real do Docker Hub, schemas PBLabs finais e URLs
  definitivas do índice → permanecem pendentes até homologação da publicação
  candidata de F4.F2.

**Rastreabilidade:** estas decisões foram registradas em conversa com o
operador em 2026-10-19 antes do início da execução e ficam vinculadas a esta
revisão. Mudanças devem atualizar esta tabela e a linha correspondente do
histórico no final do plano.

## Riscos / Pendências

- **R-Alt-12 — Build multiplataforma:** compilação Bun e assets precisam de
  smoke por arquitetura; usar runners nativos quando cross-compile falhar.
- **R-Alt-13 — Assinatura:** identidade/chaves e verificação do consumidor
  ainda precisam de definição e evidência na publicação real.
- **R-Alt-14 — Supply chain:** assinatura não aprova comportamento de skill
  nem configuração/allowlist MCP; revisão e gates continuam independentes.
- **R-Alt-15 — Remoto:** validar auth/revogação/rate limit e autoridade dos
  canais no transporte existente, inclusive cross-host e reconnect (F4.F6).
- **Estado incompatível/rollback:** ausência de backup legado no piloto das
  117 impede presumir reversibilidade. G2 não pode ser fechado por seed ou
  simples troca de binário.
- **Capacidade:** retain-all pode saturar; archive/compactação/backup não
  garantem redução de bytes. Sem purge ou quota conjunta por inferência.

## Maturity Levels

Todos os níveis preservam os mesmos gates de autoridade e estado.
Definição completa em [F4](./POSITRONIC_F4_EXECUTION_PLAN.md#maturity-levels);
F3 não introduz nível novo.

## Out of Scope (Não F3)

- Multi-tenancy e cloud control plane.
- Marketplace com pagamentos e skills runtime privacy tiers.
- Cross-machine session migration e web push notifications.
- Daemon/bridge paralelos para a autoridade do agente e dependência
  obrigatória de Docker MCP Gateway. O executor host restrito de F5 é
  helper de infraestrutura, sujeito à sua ADR; não substitui `opencode serve`.
- Migração automática de Journal/Heartbeat v1 ou grafos experimentais locais.
- Retomada da migração/Gateway F5 arquivados ou indexação geral de arquivos do Marco B
  sem plano/aceite próprios; épicos não aceitos do rascunho Skills Navigator.
- Purge físico Journal, TTL/GC implícito, fórmula de importance/decay ou
  limiar automático de grau positivo sem nova decisão.
- Validação Memory em Docker com volume antes da primeira estável (ADR 0022).
- Release pipeline, IaC, instalação/upgrade, operação, remoto, doc site (F4).
- MCP App Store aberta, catálogo público, Native MCP Manager, executor host
  restrito (F5).

## Histórico desta revisão

| Data | Escopo | Resultado |
|---|---|---|
| 2026-10-17 | Auditoria do plano contra todas as decisões 0001–0030 e variantes 0004 | Precedência rastreada; installer, serviço, release, skills/MCP, remoto, operações e DoD alinhados. F3.0/F3A/F3B preservados sem novo aceite. R13.2/R13.4 reconhecidos como decididos pela ADR 0030. Propostas de distribuição explicitadas sem ratificação presumida. |
| 2026-10-17 | Revisão contra os 50 documentos em `plans/closed/` | Base entregue e fechamentos residuais reconhecidos; repair de 115 notas incorporado sem fechar G2; aceites restantes detalhados com fontes; empacotamento de assets, SDK experimental, regressão da candidata/Bun e limites de planos históricos/draft explicitados. [Matriz completa](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md). Sem nova execução operacional. |
| 2026-10-17 | Inspeção do estado real do código | 23 achados C01–C23 com fontes; comandos/rotas/paths, seed/config/assets, upgrade/CI, backup/audit e drivers corrigidos no plano. Lacunas MCP e retenção Journal permanecem como trabalho obrigatório de conformidade. [Relatório](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md). Sem execução de testes/runtime nem alteração de código. |
| 2026-10-19 | Reestruturação da Fase 3 conforme guia PBLabs | Plano reescrito em quatro subfases alinhadas aos quatro objetivos do [guia PBLabs](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md): **F3.A** (projeto independente + Dockerização), **F3.B** (IaC + Docker Hub), **F3.C** (instalação/atualização), **F3.D** (MCP App Store). F3.1–F3.7 originais renomeados como continuidades; F3.8, F3.0, F3A e F3B preservados. Lacunas C01–C23 redistribuídas pelas subfases; CI/upgrade (C02/C21), seed/assets (C03–C05) e config global (C06/C07) entram em F3.A; MCP `env`/snapshots (C08/C09) e Journal retenção (C10/C11) permanecem como trabalho de conformidade. Sequência de execução reescrita em quatro ondas. Sem execução de build/runtime. |
| 2026-10-19 | Incorporação da revisão de execução | Removido o ciclo de gates; F3.A/F3.B fecham com candidatas e a estável espera o aceite global. Gates herdados renomeados G-R7/G-R15, com âncoras antigas preservadas. Contrato proposto de HOME persistente, XDG, mounts e UID/GID alinhado aos smokes instalados. Origem de build pelo gitlink até F3.8 explicitada; imagem runtime dispensa checkout. CI publica `release-manifest.json`; installer grava `deployment.lock` local após validação. Scripts/workflows têm dono por subfase/repositório. Broker v2 integra o Native MCP Manager com inventário único e executor restrito sujeito a ADR. Nenhum aceite operacional fechado; sem execução de build/runtime. |
| 2026-10-19 | Divisão de F3 em F3/F4/F5 | Plano dividido em três fases: **F3** (reestruturação interna + Dockerização + Skills local + fork patched + F3.0), **F4** (release + IaC + install/upgrade + operação + remoto + doc site) e **F5** (MCP App Store aberta). A versão anterior (2312 linhas) foi arquivada em [`closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md`](./closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md). F3.B → F4.F2; F3.C → F4.F4; F3.2 → F4.F3; F3.3 → F4.F1; F3.5 → F4.F6; F3.6 → F4.F7; F3.7 → F4.F5; F3.D → F5. Gate F3B/R15 → F4 G-R15. Conteúdo migrado sem reescrita substancial. Sem execução de build/runtime. |
| 2026-10-19 | Revisão conjunta da divisão F3/F4/F5 | Removidas dependências de installer/publicação F4 e de entregas F5. Seed/config/assets C03–C07 restaurados; correções locais C08–C12 com dono F3. G-R7/G-R15 delegados integralmente a F4.F4 com âncoras preservadas. RP0–RP4 usam build e pacote locais, portam checks/drivers/SDK e medem um sync identificado. DoD local separado dos aceites sucessores; registros históricos preservados. Revisão documental, sem execução de runtime ou fechamento de gates. |
| 2026-10-19 | Decisões de execução registradas | Adicionada a seção ["Decisões de execução registradas em 2026-10-19"](#decisões-de-execução-registradas-em-2026-10-19) com quatro decisões do operador (D1 onda inicial = F3.A; D2 correções obrigatórias C08/C09/C10/C11; D3 draft de auditoria F3.8 diferido; D4 escopo de F3.0.5 com parte mutável ainda exigindo autorização). Itens explicitamente fora do escopo da execução listados (publicação/registry, `linux/arm64`, assinatura, executor F5, F4 e gates pós-instalação). Sem execução de build/runtime; cabeçalho do plano atualizado. |
| 2026-10-19 | Adição da subfase F3.P (pendências prévias) | Levantamento do operador identificou 14 pendências (P0/P1/P2/P3) antes do primeiro `docker build` de F3.A. Adicionada a seção ["F3.P — Resolução de pendências anteriores a F3"](#f3p--pendências-de-resolução-anterior-a-f3a) com tabela de itens, encadeamento `F3.P → F3.A → F3.4 → F3.8 → F3.0`, critério de saída, out of scope e DoD. Tabela "Entregas F3" passa de quatro para cinco subfases. P0.1–P3 (14 itens) endereçados via arquivos em `positronic/docs/` e `reports/POSITRONIC_F3_BASELINE_<data>.md`. Sem modificação de ADRs vigentes; sem execução de build/runtime. |
| 2026-10-19 | Revisão criteriosa contra plano, decisões e código | [20 grupos de achados](../reports/POSITRONIC_F3_PLAN_REVIEW_2026-10-19.md) corrigidos: F3.P/D1–D4 reconciliados; tabela anterior tinha 15 linhas, com P3.4 duplicado agora absorvido por P1.4; namespace/publicação diferidos a F4; origem/Bun/cwd de checks corrigidos; health, entrypoints, secrets, seed e Docker verificáveis; upgrades internos bloqueados na candidata; fachada/workspaces/locks e etapas RP0–RP4 esclarecidos; regressões MCP/Journal, ambientes e critérios de fechamento alinhados. Revisão documental, sem implementação, execução de smokes ou fechamento de aceites. |
| 2026-10-19 | Decisão D5 — estratégia de repositório público vs pessoal | Adicionada linha **D5** à tabela de decisões: `bill-kopp-ai-dev/alternative-positronic` permanece WIP do operador (preserva C01–C23); `p-bean-labs/positronic` será criado **limpo** via `git clone --no-local` + `git push` (sem fork/mirror/transfer) entre F3.A e F4.F2, começa privado até o primeiro `git tag vX.Y.Z` em F4.F1. Documento de governança em [`positronic/docs/repository-fork-strategy.md`](../repository-fork-strategy.md) com receita de clonagem, dependências, anti-padrões e separação explícita entre o slug Docker Hub `pbeanlabs/positronic` e o slug GitHub `p-bean-labs/positronic`. Sem execução de build/runtime; sem modificação de ADRs vigentes. |
| 2026-10-19 | Execução F3.P — pré-condições e preparação | Concluídos desenho/pins de bases amd64, origem/Bun 1.3.14, probe/seed/config, projeção MCP e retenção Journal; fixture estática R12 e metadados/proposta G2 preparados. Instalação congelada sem scripts, typecheck 13/13 em cache e check documental passaram; gitlink/HEAD alinhados, fork limpo. [Baseline e anexos](../reports/POSITRONIC_F3_BASELINE_2026-10-19.md). P0.4/P2.3/publicação P0.1 mantêm seus gates. Sem imagem, smokes, inferência, escrita no HOME real, commit/push ou novo aceite operacional. |

| 2026-10-19 | Execução F3.A — Dockerização | Candidata local `positronic:dev-07c54d5e6c7f` construída de fontes limpas e gitlink fixo, com OCI/USER/health, seed exclusivo, config/assets e upgrades internos bloqueados. Vinte grupos Docker, TUI/Harness, backends em processos nativos e regressões focadas passaram. [Relatório e anexos](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md). Commits locais para procedência; nenhuma publicação, inferência real ou escrita no HOME do operador. F3.4/F3.8/F3.0 e gates F4/F5 permanecem próprios. |
| 2026-10-19 | Execução F3.8 — fork patched | Auditoria completa, ADRs 0031–0045, workspaces incorporados e fachada/adapters. Histórico original preservado como pai Git; gitlink retirado após sync real com zero ajustes manuais. Clone independente, 22 typechecks, regressões e candidata OCI `positronic:dev-b1b3eed535b8` passaram. [Relatório](../reports/POSITRONIC_F38_FORK_PATCHED_2026-10-19.md). F3.0/F4/F5 mantêm gates próprios; nenhum HOME real migrado ou push/publicação executado. |

## References

- [Guia PBLabs — IaC aberta com Docker Hub](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md)
  — insumo da reestruturação F3.A–F3.D original e da divisão em F3/F4/F5.
- [Plano F4 — Release, IaC, Instalação, Operação, Remoto e Documentação](./POSITRONIC_F4_EXECUTION_PLAN.md)
  — fase sucessora; absorve F3.B (IaC), F3.C (install/update), F3.2 (boot),
  F3.3 (release pipeline), F3.5 (remoto), F3.6 (doc site), F3.7 (operações)
  e os gates G-R7/G-R15.
- [Plano F5 — MCP App Store aberta](./POSITRONIC_F5_EXECUTION_PLAN.md) — fase
  sucessora; absorve F3.D (MCP App Store) com catálogo público, Native MCP
  Manager, executor host restrito e transporte `stdio`.
- [Índice das decisões](../decisions/README.md) e matriz de precedência acima.
- [Revisão dos 50 documentos arquivados](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
  — evidências de execução, conflitos de status, entregas reutilizáveis e limites.
- [Inspeção do código atual](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
  — snapshot do superprojeto/fork, fontes e 23 achados de consistência.
- [Revisão criteriosa de 19/10](../reports/POSITRONIC_F3_PLAN_REVIEW_2026-10-19.md)
  — inconsistências corrigidas, fontes consultadas e limites desta revisão.
- [Plano residual arquivado](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md)
  — origem dos cinco aceites F3.0.
- [Contrato operacional Journal](../JOURNAL_MAINTENANCE.md) e
  [plano Journal](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — gates,
  autoridade, recovery e limites de produção.
- [Plano de HOME global](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md)
  e [paths de projetos](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md)
  — gate G-R7.
- Upstream local `install` e ferramentas de build — fontes
  de reuso, sem presumir publicação/compatibilidade Positronic.
