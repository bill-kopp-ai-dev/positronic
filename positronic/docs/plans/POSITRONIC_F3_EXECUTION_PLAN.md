# Plano F3 — Reestruturação, Dockerização, Identidade/HOME, Fork patched

- **Status:** plano enxuto após divisão; F3 agora cobre reestruturação interna (F3.8), Dockerização (F3.A), gerência local de skills (F3.4), identidade/HOME e os aceites herdados. As subfases IaC, instalação/atualização, operação, remoto, doc site e MCP App Store migraram para [F4](./POSITRONIC_F4_EXECUTION_PLAN.md) e [F5](./POSITRONIC_F5_EXECUTION_PLAN.md)
- **Date:** 2026-09-18 (original) / 2026-10-19 (divisão em F3/F4/F5) / 2026-10-19 (decisões de execução registradas)
- **Revisão:** 2026-10-19 — revisão conjunta F3/F4/F5: dependências sem ciclos, seed/config/assets restaurados e aceites com dono único. Versão anterior preservada em [`closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md`](./closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md); nenhum aceite operacional novo. Decisões de execução (onda inicial, correções CXX, draft de auditoria F3.8 e escopo de F3.0.5) registradas em [§"Decisões de execução registradas em 2026-10-19"](#decisões-de-execução-registradas-em-2026-10-19)
- **Phase:** F3
- **Depends:** F1/F2, refactor de skills historicamente chamado F4 e follow-ups disponíveis. A nova fase F4 de distribuição e a fase F5 de catálogo não são pré-requisitos de F3
- **Insumo principal:** [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) — guia aprovado em 19/10/2026; F3 absorve as seções de runtime/packaging/Docker-first; F4 cobre a publicação e instalação; F5 cobre a MCP App Store

## Goal

Fechar a **fronteira interna** do Positronic para que o produto seja distribuível como imagem OCI canônica:

1. tornar o `<positronic>` um **projeto estruturalmente independente** do `source/opencode` via fork patched (F3.8), com patches mínimos, auditados e versionados;
2. entregar uma **imagem OCI oficial** (F3.A) com Dockerfile, entrypoints, healthcheck, labels OCI, paths de runtime persistentes e contrato de HOME/UID/GID/XDG;
3. preservar a **gerência local de skills** (F3.4) como fluxo interno (não distribuição), com staging, aprovação global/local, edição CAS e separação de comandos;
4. preservar os contratos da base entregue e executar os **aceites herdados** F3.0 com relatórios próprios. Os gates pós-instalação G-R7/G-R15 pertencem a F4.F4 e usam a imagem resultante de F3.

F3 **não** trata de release pipeline, IaC, instalação/upgrade, operação, remoto, doc site (F4) nem MCP App Store (F5). O objetivo aqui é entregar a **imagem dockerizada** com a fronteira interna bem definida, deixando que F4 e F5 cuidem da distribuição e do ecossistema.

**Numeração:** “Skills F4” nos registros arquivados designa o refactor de
skills já entregue. “F5 Catalog/Gateway” designa a proposta histórica
substituída pela ADR 0004-ter. As fases ativas F4 (distribuição) e F5
(MCP App Store) são os planos novos, sem mudança retroativa desses aceites.

Esta revisão é documental. Resultados de testes/smokes citados são históricos; a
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
| [0003](../decisions/0003-server-mode.md) | `opencode serve` é a autoridade. systemd supervisiona esse processo; TUI usa HTTP/SSE e transportes existentes. Sem daemon, socket ou bridge novos por pressuposição. |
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
| Installer/build | `source/opencode/install` e build Bun upstream | Adaptar empacotamento, URLs, templates e launcher; publicar artefatos Positronic (entrega de F3.A; publicação e instalação em F4) |
| Templates/projetos | `positronic/share/templates/{identity,project,global-skills}` e `@positronic/projects` | Empacotar scaffold/Git init/bootstrap existentes e validar pós-install |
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
| [F0](./closed/POSITRONIC_F0_EXECUTION_PLAN.md), [F1](./closed/POSITRONIC_F1_EXECUTION_PLAN.md), [F2](./closed/POSITRONIC_F2_EXECUTION_PLAN.md) | Scripts/CI sanity, capabilities, integração V2 de policy/contexto/goals/schedules e rebranding visual | Build/release próprios; não refazer bootstrap do fork nem integração V2 |
| [Projetos](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md), [clone](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md), [delete](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) e [residual R1/R2/R3′](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) | Persistência e seleção por sessão, `projects orphans`, clone/analyze com paridade HTTP e confinamento, delete, scaffold/Git/bootstrap | Empacotar e exercer com a candidata; G-R7 mantém aceite pós-install |
| [Skills F4](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md), [renomeação](./closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md), [visual](./closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md), [issue 0011](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | Gestão/service/CLI/HTTP/TUI, staging, confirmação global, editor, visual e separação skills/comandos; aprovação global/local já exercitada | Regressão/empacotamento local de skills; R12 é avaliação da workflow skill, sem marketplace público de skills |
| [Goal Workshop](./closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) | Oito épicos e hotfixes HTTP create/edit, CLI e fallback; lifecycle por sessão | Preservar UX/contrato e validar instalação; sem nova implementação de Workshop |
| [Schedule Workshop](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md), [preapproval](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md), [remoção do wizard](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Edição de prompt/histórico, grants por run e painel somente leitura; criação/grants mutantes retirados da TUI | F3.0.2: um ensaio integrado A/B; não reintroduzir `n create`/`a authorize` |
| [Heartbeat global](./closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md) | GH0–GH6, definição v2, sessão interna, CLI/HTTP/TUI e presets; disparo/restart em HOME temporário | Preservar opt-in, testar serviço instalado e limites cross-host |
| [Memory global](./closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md) e [UX](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md) | MG0–MG6, Graphify/SQLite, fontes/autorização, Dream/recall, Navigator global, create vazio e UX | Compatibilidade/smoke da candidata, remoto real e F3.0.4; Marco B de arquivos gerais é separado |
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

Snapshot: superprojeto `d4769a17baa93ababd7635641f7e1442dfbc5169`, fork
`83ac953e4599944b195feb43cb4f57d80467eb8f`, sem modificações locais no fork.
As fontes de cada achado estão no [relatório de código](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md).
Esta tabela diferencia requisito normativo de garantia já implementada.

| Achados | Estado observado | Consequência para execução de F3 |
|---|---|---|
| C01/C19/C20 | `attach <url>` existe com Basic; middleware aceita bearer, mas attach não o configura. Harness/MCP usam autoridades distintas | Adaptar cliente/auth e provar cross-host (F4.F6); não construir nova bridge |
| C02/C22 | Installer/build/upgrade e atualização automática ainda usam identidade/canais OpenCode | Tratar caminhos explícito e automático antes de distribuir (F4.F1); ausência de pipeline Positronic continua pendente |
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
| **F3.P — Pendências prévias** | Resolver P0/P1/P2/P3 antes do primeiro `docker build`: namespace, bases, gitlink, ADRs 0031–0041 (quando aplicável), probe, Bun, seed, revisão C07/MCP/Journal, baselines e submódulo | Decisões registradas em `positronic/docs/{registry-namespace,docker-bases,build-origin,seed-contract,mcp-redaction,journal-retention-runtime}.md`; baselines em `reports/POSITRONIC_F3_BASELINE_<data>.md` |
| **F3.A — Dockerização** | Imagem OCI local: Dockerfile, entrypoints, healthcheck, labels OCI, paths persistentes e seed/config/assets | `positronic:<dev>` builda de fontes fixadas e roda sem checkout; após F3.8, a origem é o monorepo |
| **F3.4 — Skills registry** | Gerência local de skills (não distribuição): staging, aprovação global/local, edição CAS, separação de comandos | Skills autorais/obtidas continuam passando pelo Workshop; catálogo MCP migrou para F5 |
| **F3.8 — Fork patched** | Catálogo de patches, ADRs propostos 0031–0041, fases RP0–RP4 | Runtime no monorepo e submódulo removido; no sync de aceite, ajustes manuais ≤ 5 arquivos de integração |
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

### F3.P — Resolução de pendências anteriores a F3

**Objetivo:** fechar pré-condições **antes** de começar a F3.A, sem
reabrir ADRs vigentes nem introduzir trabalho de F3.8/F4/F5. Esta seção
foi adicionada em 2026-10-19 em resposta ao levantamento de pendências
do operador; o fechamento dessas condições não comprova nenhum aceite
operacional de F3.A/F3.0 — é apenas um gate documental.

**Estado:** nenhum item abaixo está fechado. As decisões que ainda
exigem input do operador estão marcadas como **(decisão do operador)**.

| # | Pendência | Tipo | Origem | Pré-resolução com SD |
|---|---|---|---|---|
| **P0.1** | Namespace Docker Hub (`docker.io/<NAMESPACE>/positronic`) | Decisão | §"Sequência e decisões ainda abertas" e DoD F3.A (label OCI) | Definir namespace definitivo e registrar em `positronic/docs/registry-namespace.md` |
| **P0.2** | Bases build/runtime por digest (`BUILD_BASE_POR_DIGEST`, `RUNTIME_BASE_POR_DIGEST`) | Decisão | DoD F3.A "fixar imagem-base por digest" | Definir base OS + versão + digest (Debian/Ubuntu/Alpine) e registrar em `positronic/docs/docker-bases.md` |
| **P0.3** | Origem de build até F3.8 (gitlink fixado) | Decisão | Plano: "Compilar do gitlink fixo até F3.8" | Confirmar SHAs `83ac953e4599944b195feb43cb4f57d80467eb8f` (fork) e `d4769a17baa93ababd7635641f7e1442dfbc5169` (superprojeto) ou bumpar; registrar em `positronic/docs/build-origin.md` |
| **P0.4** | ADRs 0031–0041 dos patches do fork (F3.8) | Documental | F3.8.1/F3.8.6: "ADRs 0031–0041 escritos com justificativa, diff mínimo, teste de regressão e caminho de eliminação" | Escrever os 11 ADRs propostos em `decisions/` antes de iniciar F3.8 (não bloqueia F3.A) |
| **P1.1** | Probe mínimo real de health/readiness | Técnica | DoD F3.A "Probe mínimo real de health/readiness passa em `docker inspect`" | Definir comando do healthcheck (ex.: `version --json`, `opencode serve --health`, ou wrapper) e validar manualmente |
| **P1.2** | Versão Bun a fixar | Técnica | Plano: "Versão Bun fixado pelo manifesto/lockfile" | Capturar versão atual em `source/opencode/bun.lock` / `bunfig.toml` e fixar no Dockerfile + CI |
| **P1.3** | Estratégia do seed exclusivo (C03/C04) | Técnica | Achados C03/C04: `positronic-dev.sh` e `seed-templates.ts` violam o contrato de criação exclusiva | Definir contrato (ex.: `O_EXCL \| O_NOFOLLOW`, noclobber atômico, casos de teste para symlinks/modos/ownership) em `positronic/docs/seed-contract.md` |
| **P1.4** | Revisão C07 do `opencode.example.jsonc` | Técnica | C07: "Revisar config distribuída conforme leitores reais; não prometer migração/fallback/ativação por campo apenas aceito no JSON" | Auditar campos ilustrativos não lidos e remover ou documentar |
| **P2.1** | Forma da correção C08/C09 (MCP `env`) | Técnica | Inspeção: `ManagedServers.previewTransition`/`applyTransition` expõem `env` com credenciais inline | Decidir redação: (a) omitir `env` na prévia pública; (b) `publicRedacted`/`privateRedacted`; (c) novo tipo sem `env`. Registrar em `positronic/docs/mcp-redaction.md` |
| **P2.2** | Forma da correção C10/C11 (Journal) | Técnica | Inspeção: `BundleJournalStore` coleta terminais expirados; `note.ts` mantém literal `retention-policy-required` | Decidir: (a) corrigir `precollect` para não coletar expirados; (b) atualizar literal `retention-policy-required` à ADR 0030; (c) ambos. Registrar em `positronic/docs/journal-retention-runtime.md` |
| **P2.3** | F3.0.4 (Memory navigator) — provider/modelo | Decisão | F3.0.4: "Bloqueio humano: escolher/autorizar um provider e modelo LLM real" | Confirmar se a fixture/driver entra na F3.A ou só após autorização explícita |
| **P3.1** | Baseline de typecheck | Técnica | DoD local: `positronic-typecheck.sh` | Rodar em branco e registrar SHA/resultado em `reports/POSITRONIC_F3_BASELINE_<data>.md` |
| **P3.2** | Baseline `docs:capabilities:check` | Técnica | DoD local: `bun run docs:capabilities:check` | Rodar em branco e registrar SHA/resultado |
| **P3.3** | Status do submódulo | Técnica | AGENTS.md: "monorepo via submódulo com URL compartilhada" | Rodar `git submodule status` e confirmar paridade dos SHAs do P0.3 |
| **P3.4** | `opencode.example.jsonc` revisado | Técnica | C07 (vinculado a P1.4) | Resultado do P1.4 alimenta a imagem |

**Encadeamento:**

```text
F3.P ──► F3.A ──► F3.4 ──► F3.8 ──► F3.0
  ▲        ▲        ▲        ▲
  │        │        │        └─ RP0–RP4 usam o build local de F3.A
  │        │        └─ F3.4 reusa a imagem e o seed de F3.A
  │        └─ F3.A compila do gitlink fixado (P0.3) com Bun fixado (P1.2)
  └─ P0/P1/P2 resolvidos antes do primeiro `docker build`
```

**Critério de saída de F3.P:** todos os itens P0.1, P0.2, P0.3, P1.1,
P1.2, P1.3, P1.4, P2.1, P2.2, P3.1, P3.2, P3.3 resolvidos ou com
decisão registrada. P0.4 e P2.3 podem ficar pendentes desde que isso não
bloqueie a onda subsequente (P0.4 só bloqueia F3.8; P2.3 só bloqueia a
execução supervisionada de F3.0.4).

**Out of scope em F3.P:** qualquer execução de build/runtime, publicação,
instalação, escrita em HOME real, autorização de provider LLM ou
modificação de ADRs vigentes.

**DoD de F3.P:**

- [ ] P0.1, P0.2, P0.3 com decisão registrada nos arquivos
      `positronic/docs/registry-namespace.md`,
      `positronic/docs/docker-bases.md` e `positronic/docs/build-origin.md`.
- [ ] P0.4 não bloqueia F3.A; nota explícita em F3.P quando entrar em F3.8.
- [ ] P1.1, P1.2, P1.3 com decisão registrada nos arquivos
      `positronic/docs/docker-bases.md`,
      `positronic/docs/seed-contract.md`.
- [ ] P1.4 com revisão C07 registrada em `reports/POSITRONIC_OPENCODE_EXAMPLE_AUDIT_<data>.md`.
- [ ] P2.1 com decisão registrada em `positronic/docs/mcp-redaction.md`.
- [ ] P2.2 com decisão registrada em `positronic/docs/journal-retention-runtime.md`.
- [ ] P2.3 com nota explícita sobre o gate humano (autorização por alvo).
- [ ] P3.1, P3.2, P3.3 com baseline registrado em `reports/POSITRONIC_F3_BASELINE_<data>.md`.
- [ ] P3.4 consumido do resultado P1.4.
- [ ] Sem modificação de ADRs 0001–0030 nem dos snapshots C01–C23
      além de comentários ou referências cruzadas.

### F3.A — Dockerização

**Objetivo:** entregar uma **imagem OCI oficial** que seja o artefato canônico
de release. O guia PBLabs exige Dockerfile próprio, build reproduzível,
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
O CI inicializa esse submódulo, verifica seu SHA e prepara o contexto de
build a partir da raiz, incluindo workspaces/lockfile do fork e templates
de `positronic/share/`. A etapa de build usa essas fontes; a etapa runtime
copia somente executáveis, assets e dependências de execução homologadas,
sem metadados Git ou dependência de checkout no host instalado. Após F3.8,
o commit do monorepo, a base upstream e a lista de patches substituem o
gitlink como origem; o manifesto de release identifica qual layout e
revisão efetivamente construíram a imagem. Em F3, esses dados ficam no
registro de build local; o manifesto publicado só é entregue por F4.F2.

**Ajustes no código e no packaging (guias §1, §2.1, §2.2):**

1. Definir um **entrypoint de produção** que mantenha o processo vivo
   enquanto o modo serviço assim exigir e responda a `SIGTERM` com
   shutdown limpo. O entrypoint deve distinguir `run` (TUI interativa),
   `server` (`opencode serve`) e `version`; definir o default sem subcomando.
   O doctor integral é F4.F5; o health de F3 usa um probe mínimo concreto.
2. Definir paths oficiais para configuração, projetos, memória, cache e
   logs, lidos a partir de variáveis de ambiente/mounts e não de paths
   internos da imagem. Eliminar escrita obrigatória em paths efêmeros;
   cada diretório gravável deve ser declarado e montado externamente.
3. Expor **health/readiness** real e testável para o modo serviço, sem
   presumir um endpoint HTTP genérico. O healthcheck deve chamar um
   probe concreto do produto.
4. Tornar versão, commit de origem e revisão do contrato consultáveis via
   `version --json` ou labels OCI (`org.opencontainers.image.source`,
   `org.opencontainers.image.revision`, `org.opencontainers.image.version`).
5. Preservar a separação de dados **globais da instalação** e
   **por projeto/usuário**; homologar permissões e isolamento no contexto
   containerizado.
6. No Dockerfile, fixar **imagem-base por digest**, declarar
   `.dockerignore`, instalar dependências em uma fase de build e
   executar a aplicação em fase enxuta, com `USER 10001:10001` (não-root)
   e `cap_drop: ALL` no Compose.
7. Documentar as integrações com provedores de inferência e channels sem
   armazenar credenciais no Dockerfile. Segredos entram por
   `secrets:`/`/run/secrets/...` e nunca na imagem.
8. Reusar `@positronic/projects` (scaffold, Git init, bootstrap) e os
   templates de identidade/projeto/skills; nada disso é reescrito por
   F3.A, apenas movido para o layout da imagem.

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
| XDG data/config/state/cache e tmp | `$POSITRONIC_HOME/runtime/{data,config,state,cache,tmp}/` | `home/.positronic/runtime/{data,config,state,cache,tmp}/` |
| Config global efetiva | `$POSITRONIC_HOME/runtime/config/opencode/opencode.jsonc` | Mesmo path relativo dentro de `home/.positronic/` |
| Audit Policy/Tokens/MCP | `$POSITRONIC_HOME/logs/audit.jsonl` | `home/.positronic/logs/audit.jsonl` |
| Segredos de inferência | `/run/secrets/inference_api_key`, somente leitura | `/srv/positronic/secrets/inference_api_key` |
| Locks de deployment e backups coordenados pelo host | Fora do container core | `/srv/positronic/{deployment,backups}/` |

O launcher define os XDG e TMPDIR antes de importar o runtime. O default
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
confere contexto V1/V2 pelo provider autorizado, sem tail direto de notas.

**Dockerfile de produção (estrutura a implementar, §2.2):**

```dockerfile
# MODELO: definir bases, dependências e comandos reais de build/runtime.
FROM <BUILD_BASE_POR_DIGEST> AS build

WORKDIR /opt/positronic

# Contexto da raiz com gitlink inicializado e verificado pelo CI.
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
| Imagem | OCI oficial, namespace Docker Hub controlado, SemVer e digest `sha256` |
| Arquitetura | `linux/amd64` homologada; `arm64` após smoke real |
| Processo | `ENTRYPOINT/CMD` documentado, `PID 1` gerenciado, shutdown limpo em `SIGTERM` |
| Usuário | Não-root (`10001:10001`) quando viável |
| Filesystem | HOME persistente em `/home/positronic`, paths canônicos conforme tabela acima e secrets somente leitura em `/run/secrets/...` |
| Secrets | Fora da imagem, do Git, dos logs e dos manifests públicos |
| Rede | Sem `ports:` por padrão; ingress só quando necessário |
| Saúde | Probe real e testável; `docker inspect` mostra o comando do healthcheck |
| Update | Core atualizado por operação externa, com digest e política documentados |
| MCP | Broker preservado; execução no core Docker só após executor/Manager de F5, com aceite próprio |
| Segurança | Sem `/var/run/docker.sock` no container do agente |

**Out of scope em F3.A:** IaC de publicação e install/upgrade (F4),
MCP App Store (F5), Marketplace de skills (já tratado nas ADRs
0013/0018 — F3.A não cria nem substitui esse fluxo).

**Critério de saída:** imagem Positronic `positronic:<VERSION>` constrói,
sobe via `docker run`, responde a `version`/health em `linux/amd64` e
executa sem checkout no host. O build registra SHA do superprojeto/gitlink
ou a origem substituta após F3.8; a imagem runtime contém os artefatos
compilados e assets necessários.

**DoD de F3.A:**

- [ ] `Dockerfile` por produto (positronic) em `positronic/Dockerfile`,
      com `BASE` por digest, multi-stage e `USER` não-root.
- [ ] `.dockerignore` ajustada; build local `docker buildx build
      --platform linux/amd64` conclui sem warnings críticos.
- [ ] Entry points `run`/`server`/`version` documentados e
      exercitados em `docker run`.
- [ ] Probe mínimo real de health/readiness passa em `docker inspect`,
      sem depender do doctor integral de F4.F5.
- [ ] Labels OCI `org.opencontainers.image.{source,revision,version,licenses}`
      presentes e verificáveis no build local via `docker image inspect`;
      inspeção do registry ocorre em F4.F2.
- [ ] `version --json` retorna `name`, `version`, `commit`, `runtime`.
- [ ] Sem `/var/run/docker.sock` no container; `cap_drop: ALL` aplicado.
- [ ] Tipo de execução preservado: TUI via `docker run -it`, daemon via
      `docker compose up -d`; não criar `positronicd` próprio.
- [ ] Origem do runtime e contexto de build identificados; nenhum checkout
      é necessário para executar a imagem instalada.
- [ ] Contrato de HOME/paths/XDG/UID/GID homologado; seed/configuração e
      arquivos de fixture persistem após recriar o container. Registrar
      separadamente o aceite Memory/Docker ainda diferido pela ADR 0022.
- [ ] Seed exclusivo, config global efetiva, assets/scaffold e
      preservação de preexistentes demonstrados conforme contrato acima;
      C03–C07 tratados na imagem, sem depender do installer de F4.
- [ ] Shell e Git homologados na imagem, com execução de comando local e
      criação de projeto/Git reais em fixture sob UID/GID de produção;
      registrar dependências de runtime incluídas e limitações, sem usar
      apenas `version`/health como prova das ferramentas essenciais.

### F3.4 — Skills registry (gerência local)

**Estado:** a parte **MCP** deste plano foi migrada para [F5](./POSITRONIC_F5_EXECUTION_PLAN.md)
(MCP App Store aberta, com catálogo GitHub, imagens no Docker Hub e
Native MCP Manager). Esta seção F3.4 preserva apenas a parte de
**Skills** como gerência **local** (não distribuição).

**Skills:** usar destinos canônicos `$POSITRONIC_HOME/global-skills/` e
`<projectRoot>/.positronic/skills/`. O legado `HOME/skills` é apenas leitura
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

- [ ] Destinos canônicos `$POSITRONIC_HOME/global-skills/` e
      `<projectRoot>/.positronic/skills/` respeitados; legado
      `HOME/skills` apenas leitura compatível.
- [ ] Mutação global exige acknowledgement exato ou flag
      `--i-understand-this-is-global`; operações locais da ADR 0018
      preservadas.
- [ ] `skill install` (se entregue) com contrato explícito; sem registrar
      slash commands só por descobrir `SKILL.md`.
- [ ] Sem registry de aprovadas em `~/.config/alternative-positronic`;
      `skill-workshop` permanece como revisão.

### F3.8 — Reestruturação para independência (fork patched)

**Estado:** reestruturação planejada, sem entrega executada. F3.8.1/F3.8.2
registram o inventário preliminar a confirmar. A referência anterior ao
draft `POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md` não tem arquivo no checkout
revisado; produzir e versionar a auditoria antes de usá-la como evidência.
Aplicam-se os ADRs vigentes; `opencode serve` conserva a autoridade e o
estado é preservado. Até o corte, a origem é o gitlink fixo; depois, o
monorepo/base upstream/patches registrados no manifesto de release.

**Contexto:** o superprojeto abriga o `source/opencode` como submódulo
operando como core do produto. A densidade de patches Positronic nesse
submódulo e a quantidade de capabilities próprias justificam tornar o
`<positronic>` um projeto independente que ainda aproveita melhorias
upstream. A escolha desta fase é a estratégia **fork patched**: manter uma
versão do OpenCode dentro do monorepo Positronic, com diffs mínimos,
versionados e auditáveis, e fronteira runtime explícita.

**Objetivo:** preparar a estrutura de código para que uma atualização
upstream de OpenCode toque apenas arquivos pontuais do pacote
`packages/opencode/`, sem se propagar para as capabilities Positronic e sem
bloquear release Positronic.

**F3.8.1 — Fronteira de patches catalogada**

A lista preliminar abaixo identifica pontos onde o OpenCode
`packages/opencode/` precisa de patch para hospedar capacidades Positronic;
a auditoria de F3.8 confirma sua completude na candidata.
Cada item vira um ADR individual com justificativa, caminho de eliminação e
teste de regressão. Os ADRs devem ser numerados após 0030, conferindo o
próximo livre na matriz `decisions/`.

| ADR proposto | Assunto do patch | Justificativa resumida | Caminho de eliminação |
|---|---|---|---|
| 0031 | Composição do `AppLayer` em [`packages/opencode/src/effect/app-runtime.ts`](../../../source/opencode/packages/opencode/src/effect/app-runtime.ts) (registro de 15 `LayerNode` Positronic) | Sem gancho upstream para auto-registro de services próprios; composição fica em `LayerNode.group` | PR upstream com `LayerNode` dinâmico; enquanto isso, manter patch isolado em `positronic-runtime-nodes.ts` |
| 0032 | Extensão de `SystemContext` em [`packages/opencode/src/system-context/positronic.ts`](../../../source/opencode/packages/opencode/src/system-context/positronic.ts) (3 chaves: `session-activity`, `memory-recall`, `global-agent`) | `SystemContextExtension` é o ponto oficial, mas precisa de glue code para mapear `PositronicContext` | Reduzir para um único helper `registerTurn` nosso; manter só o "ponto de entrada" no upstream |
| 0033 | Bloco `<env>` e `<positronic_active_project>` em [`packages/opencode/src/session/system.ts`](../../../source/opencode/packages/opencode/src/session/system.ts) (system prompt por turno) | Composição do array de blocos do system prompt precisa de injeção Positronic | Mover composição para o adapter em `positronic/system-context/`, deixando `session/system.ts` intocado |
| 0034 | Delegação de decisão em [`packages/opencode/src/permission/index.ts`](../../../source/opencode/packages/opencode/src/permission/index.ts) (`Policy.authorize` recebe `inheritedRules`+`scheduleAuthorization`) | `Permission.ask` upstream delega ao nosso `Policy` via service injection | PR upstream com `Permission.Decider` opcional; enquanto isso, manter patch encapsulado em uma função pequena |
| 0035 | `Dream` consolidado como `@opencode/Dream` em [`packages/opencode/src/dream.ts`](../../../source/opencode/packages/opencode/src/dream.ts) | Dream é feature Positronic publicada no namespace Effect do OpenCode | Manter; é o tipo de patch que tende a ficar |
| 0036 | Dispatcher em [`packages/opencode/src/schedule/runtime.ts`](../../../source/opencode/packages/opencode/src/schedule/runtime.ts) (`wake_session` via `instances.load`+`prompts.promptIfIdle`) | Trigger de schedules precisa compor runtime do OpenCode | PR upstream com hook `Session.promptExternal`; enquanto isso, manter |
| 0037 | 14 comandos CLI Positronic em [`packages/opencode/src/cli/cmd/positronic-*.ts`](../../../source/opencode/packages/opencode/src/cli/cmd) + 24 templates `Positronic.*` em [`command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts) | Comandos Positronic não cabem no registry upstream | Mover para `apps/cli/positronic/`, expostos via sub-comando ou plugin |
| 0038 | Rotas HTTP `/experimental/positronic/*` em [`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) e arquivos correlatos | Rotas Positronic não cabem no registry upstream | Mover para `apps/server/experimental/positronic/`, mesclando no `InstanceHttpApi` por composição |
| 0039 | Tools `journal_*` e `memory_*` em [`packages/opencode/src/tool/`](../../../source/opencode/packages/opencode/src/tool) (5+3 tools inteiramente nossas) | Tools são produto Positronic | Mover para `apps/server/tools/positronic/`, registradas via `ToolRegistry` dinâmico |
| 0040 | TUI: 2 plugins builtin em [`packages/tui/src/feature-plugins/builtins.ts`](../../../source/opencode/packages/tui/src/feature-plugins/builtins.ts) + 9 keybinds em [`packages/tui/src/config/keybind.ts`](../../../source/opencode/packages/tui/src/config/keybind.ts) | Plugins TUI Positronic são auto-contidos em `packages/tui/src/feature-plugins/positronic/`; restam 2 registros e 1 arquivo de config | Subir PR upstream com API de "feature plugin path"; manter 2 registros enquanto não houver suporte |
| 0041 | Identidade visual em [`packages/tui/src/attention.ts`](../../../source/opencode/packages/tui/src/attention.ts) e [`packages/tui/src/app.tsx`](../../../source/opencode/packages/tui/src/app.tsx) (`<positronic>`) | Branding | Substituir por `tui.json` runtime config; trivial |

**F3.8.2 — Fronteira de tipos/utilitários a estabilizar**

A lista preliminar mapeia os símbolos `@opencode-ai/*` que os packages
`@positronic/*` e os patches importam. Apenas `@opencode-ai/plugin/tui` é
público; o resto são internals do OpenCode. Esta lista orienta a decisão
"reembalar ou substituir" de F3.8.

| Símbolo upstream | Consumers | Natureza | Decisão F3.8 |
|---|---|---|---|
| `@opencode-ai/core/fs-util` (`FSUtil`) | projects, global-agent, goal, mcp-docker, dream, journal, schedule, policy-hierarchy, memory-graphify, system | utilitário FS assíncrono (Effect) | reembalar (`@positronic/opencode-core`) |
| `@opencode-ai/core/effect/app-node` (`makeGlobalNode`) | 11 packages Positronic | fábrica de `LayerNode` global | substituir (próprio em `packages/runtime/`) |
| `@opencode-ai/core/file-lock` (`FileLock`) | journal, memory-graphify, global-agent, skill-workshop | lock por arquivo | substituir (próprio em `packages/platform/file-lock`) |
| `@opencode-ai/core/util/wildcard` (`Wildcard`) | policy-hierarchy | match de permissões `*`/`?` | reembalar |
| `@opencode-ai/core/system-context`, `extension`, `Key` | system-context/positronic (patch) | registry de chaves de contexto | reembalar |
| `@opencode-ai/core/project` (`ProjectV2`) | system-context/positronic, schedule/runtime, session/system | resolver de projeto canônico | reembalar (cuidado: contrato deprecável) |
| `@opencode-ai/core/v1/permission` (`PermissionV1`) | session/system, tool/memory | tipos de permissão | reembalar |
| `@opencode-ai/core/location`, `location-services`, `Reference` | session/system | resolução de paths por instância | reembalar |
| `@opencode-ai/core/session/store`, `schema` | dream, maintenance-runtime, dream-journal | transcrições v2 | reembalar (risco: contrato evolui) |
| `@opencode-ai/llm` (`LLMEvent`) | dream | tipos de LLM stream | reembalar |
| `@opencode-ai/plugin/tui` (`TuiPlugin`, `TuiPluginApi`) | TUI plugins | API pública de plugin TUI | manter como está (já é contrato público) |
| `@opencode-ai/schema/legacy-event` (`LegacyEvent`) | command/index | tipo de evento | manter como está |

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
| **RP0** | Mover os packages `@positronic/*` para fora do submódulo (workspaces na raiz). Submódulo `source/opencode` permanece como **fonte de patches**, não como workspace do produto. | Aceitação do desenho de monorepo independente. | Workspaces Positronic independentes. |
| **RP1** | Criar pacote `packages/opencode/` que reembala OpenCode upstream como dependência nossa com versionamento próprio (`@positronic/opencode-core`). | RP0 concluído. | Pacote versionado e empacotável localmente; publicação pública não é gate de F3. |
| **RP2** | Aplicar os patches do F3.8.1 em `packages/opencode/`, com a numeração ADR de F3.8.1. Cada ADR inclui: justificativa, diff mínimo, teste de regressão, caminho de eliminação. | RP1 concluído. | Lista de patches numerada e versionada. |
| **RP3** | Integrar um commit upstream real identificado por SHA em checkout/branch descartável; reaplicar patches e medir ajustes, conflitos, tempo e regressões. | RP2 concluído. | Ensaio real de sync registrado, sem promover automaticamente esse bump ao produto. |
| **RP4** | Substituir o submódulo por um fork Positronic próprio no nosso monorepo. A partir daqui, o upstream entra via cherry-pick ou rebase, não mais como submódulo. | RP3 validada. | Submódulo removido. |

**Critérios de saída da estratégia "fork patched":**

1. No sync de aceite RP3, ajustes manuais de reaplicação dos patches tocam
   ≤ 5 arquivos de integração upstream. Registrar arquivos e conflitos;
   os diffs originais do upstream não entram nessa contagem. A meta é
   reavaliada a cada bump, sem prometer esse limite para qualquer revisão.
2. Ciclo completo de `fetch + rebase + reaplicar patches + typecheck + tests`
   em ≤ 1 dia útil.
3. Cada patch tem pelo menos um teste que falha se o patch for removido.
4. 100% dos patches têm ADR ativo em `decisions/` com caminho de eliminação
   registrado.
5. Lista de patches com mais de 6 meses é revista a cada release Positronic;
   para cada patch é registrada a decisão "manter", "mover" ou "subir PR
   upstream".

**F3.8.4 — Out of Scope de F3.8**

- Reescrita do runtime OpenCode em runtime próprio. Esse é o destino
  estratégico de longo prazo, mas não é trabalho desta fase.
- Reorganização das capabilities Positronic já fechadas (Projetos, Skills,
  Goals, Schedules, Heartbeat, Memory, Journal, MCP, HOME, Agent Harness).
  F3.8 preserva os contratos e a precedência de ADRs dessas capabilities.
- Mudança do prefixo HTTP `/experimental/positronic/`. Qualquer alteração é
  release maior.
- Remoção do launcher `positronic-dev.sh`. Ele opera em HOME de
  desenvolvimento e continua sendo fluxo dev.
- Reativação de `opencode upgrade`/auto-update apontando para upstream
  Positronic. Esse é trabalho de F4.F1 (release pipeline), não desta fase.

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

- [ ] Auditoria da candidata produzida e versionada, com escopo/revisão e
      inventário de patches/dependências confirmando F3.8.1/F3.8.2; o
      draft ausente não é usado como evidência de auditoria já executada.
- [ ] ADRs 0031–0041 (ou numeração equivalente confirmada) escritos com
      justificativa, diff mínimo, teste de regressão e caminho de eliminação.
- [ ] Workspaces Positronic independentes do submódulo (RP0).
- [ ] Pacote `@positronic/opencode-core` reembalando os símbolos de
      F3.8.2 marcados "reembalar", versionado, empacotável e consumido
      pelos workspaces locais, com changelog.
- [ ] Substituições próprias de `FileLock` e `makeGlobalNode` em
      `packages/platform/` e `packages/runtime/`, com cobertura de testes.
- [ ] Um sync upstream real executado e medido, com relatório em
      `reports/POSITRONIC_F38_UPSTREAM_SYNC_<data>.md`.
- [ ] Lista de patches vigente revisada; patches com mais de 6 meses
      recebem decisão registrada.
- [ ] `source/opencode` deixado de ser submódulo: fork Positronic
      `packages/opencode/` é a fonte única de runtime (RP4).
- [ ] Registro de build identifica a nova origem do runtime; imagem
      reconstruída e aceites locais afetados repetidos na revisão final.
      F4 consome essa origem no manifesto e executa G-R7/G-R15.
- [ ] Workspaces, imports, locks, typecheck, drivers de integração,
      scripts de sync/build, geração SDK e checks documentais adaptados
      ao monorepo; comandos atuais documentados e exercitados sem o
      diretório `source/opencode`. Paths do snapshot anterior são históricos.
- [ ] Validação V2 e `bun run docs:capabilities:check` continuam verdes;
      typecheck escopado de `positronic-global-agent` e `positronic-projects`
      passa.
- [ ] A reestruturação não altera contratos vigentes: `opencode serve`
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

As subfases F3.A/F3.4/F3.8/F3.0 têm DoD detalhado dentro de cada seção. O
resumo abaixo é o **aceite de fechamento de F3** que combina as quatro
subfases desta fase.

- [ ] **F3.A — Dockerização.** Imagem `positronic:<dev>` builda em
      `linux/amd64`, sobe via `docker run`, responde a `version`/health,
      tem `USER` não-root, `cap_drop: ALL`, labels OCI e healthcheck
      real. Seed/assets e config global efetiva ajustados (C03–C07).
      Origem do runtime e contexto de build identificados; nenhum
      checkout é necessário para executar a imagem instalada.
- [ ] **F3.4 — Skills registry.** Skills autorais/obtidas continuam
      passando pelo Workshop; staging, aprovação global/local, edição
      CAS, separação de comandos e descoberta não viram slash commands
      implícitos. Catálogo público MCP migrou para F5.
- [ ] **F3.8 — Fork patched.** Workspaces Positronic independentes do
      submódulo (RP0); pacote `@positronic/opencode-core` empacotado localmente
      (RP1); patches catalogados (ADRs 0031–0041) e aplicados (RP2);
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
- [ ] C10/C11 corrigidas: sem coleta implícita de operações terminais;
      expiração de handle separada de retenção, schema/diagnóstico atuais,
      limites de admissão preservados e purge desabilitado (ADR 0030).
- [ ] C12 atualizado e smoke Memory/Dream executado com Bun fixado,
      contratos globais v3 e grants por evidência; Docker/volume permanece
      no aceite separado da ADR 0022.
- [ ] Skills F3.4 preservam revisão e acknowledgement global; decisões de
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
      e `bun run docs:capabilities:check` aprovados na implementação candidata;
      não substituem os aceites operacionais acima.
      Regeneração de contratos alterados cobre o SDK JS experimental;
      ausência de diff em `packages/client` não dispensa seus consumidores.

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

A Fase 3 é executada em **quatro ondas alinhadas às quatro subfases**:

1. **F3.A — Dockerização.** Construir o `positronic/Dockerfile`, ajustar
   entrypoints, healthcheck e labels OCI; produzir a imagem
   `positronic:<dev>` por build local e validar `version`/health em
   `linux/amd64`. Ajustes C03–C05 (seed/assets) e C06/C07 (config global)
   entram aqui. Reusar `@positronic/projects` e os templates de
   identidade/projeto/skills. Compilar do gitlink fixo até F3.8 e copiar
   somente artefatos/assets para a imagem runtime. Homologar HOME
   persistente, paths canônicos/XDG e UID/GID.
2. **F3.4 — Skills registry.** Preservar gerência local de skills
   (staging, aprovação global/local, edição CAS, separação de comandos);
   nenhuma entrega de catálogo público (migrou para F5).
3. **F3.8 — Fork patched.** Workspaces independentes (RP0), pacote
   `@positronic/opencode-core` (RP1), aplicação dos patches 0031–0041
   (RP2), validação de sync upstream (RP3) e remoção do submódulo (RP4).
   Build local registra a origem e revalida a imagem após o corte.
   Publicação do `release-manifest.json` é F4.F2; installer não é
   pré-requisito desta onda.
4. **F3.0 — Aceites herdados.** F3.0.1 (MCP), F3.0.2 (Schedules),
   F3.0.3 (Journal Stage II), F3.0.4 (Memory), F3.0.5 (G2) com
   relatórios próprios e autorizações pertinentes. G-R7/G-R15 ficam
   inteiramente em F4.F4; os links de F3 preservam a rastreabilidade.

`F4` (release/install) e `F5` (MCP App Store) são fases subsequentes. F3
**não** depende de F4/F5 para fechar; F4 depende de F3, e F5 depende de
F3 e F4.

A ordem não autoriza operação em HOME real nem efeitos externos.
Permanecem em aberto (do guia PBLabs, ainda não ratificados):
namespace real do Docker Hub; homologação dos entrypoints e do contrato
de HOME/paths proposto em F3.A; runtime broker do Docker; transporte
`stdio` confiável; schemas PBLabs; estratégia de assinatura; URLs
definitivas do índice; `linux/arm64`. Resolver essas escolhas no
planejamento de execução; não substituir os contratos vigentes por
conveniência do release.

<a id="decisões-de-execução-registradas-em-2026-10-19"></a>

## Decisões de execução registradas em 2026-10-19

Esta seção registra, sem reabrir os ADRs vigentes, as escolhas feitas pelo
operador em 2026-10-19 antes do início da execução de F3. Elas **não
substituem os contratos vigentes** (ADRs 0001–0030, ADRs propostos 0031–0041
ainda em rascunho) nem antecipam F4/F5; cada item aponta para a cláusula do
plano que ele resolve ou para o trabalho que ele libera. Reversões devem ser
registradas em revisão posterior desta seção.

| # | Decisão | Consequência para F3 | Origem no plano |
|---|---|---|---|
| **D1 — Onda inicial** | A execução começa por **F3.A — Dockerização** | Produzir `positronic/Dockerfile` + `.dockerignore`, entrypoints `run`/`server`/`version`, healthcheck real, labels OCI, paths/HOME/UID/GID e seed/config corrigidos (C03–C07). F3.4, F3.8 e F3.0 viram ondas subsequentes e reusam o build local. | §"Sequência e decisões ainda abertas" (1/4) e §F3.A |
| **D2 — Lacunas C08/C09/C10/C11** | Tratar como **correções obrigatórias em F3**, antes dos aceites | C08/C09 (prévia MCP e snapshots com `env`): omitir credenciais inline na prévia pública, preservar CAS/fingerprint e o vínculo de snapshots privados. C10/C11 (Journal): corrigir `BundleJournalStore` para não coletar operações expiradas em novas escritas e alinhar o diagnóstico `retention-policy-required` à ADR 0030. Nenhuma exceção permanente. | §F3.0 (C08/C09/C10/C11) e revisão do código de 2026-10-17 |
| **D3 — Draft de auditoria F3.8** | **Não tocar agora**; produzir/consumir quando entrarmos em F3.8 | RP0/RP1 continuam aguardando o draft `POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md`. Não usar documento inexistente como evidência. | §F3.8.1/F3.8.6 e nota sobre o draft ausente |
| **D4 — Escopo de F3.0.5 (G2)** | **Incluir na primeira onda**, mas apenas no limite permitido pelo plano: inventário read-only e plano de recuperação proposto | A parte mutável (corte coordenado, replay/integração Memory, rollback com backup verificável) continua exigindo autorização explícita por alvo e ação do operador antes de qualquer escrita. Sem autorização, G2 permanece aberto. | §F3.0.5 |

**Itens explicitamente fora do escopo desta execução:**

- Publicação em Docker Hub, `release-manifest.json`, assinatura e `linux/arm64`
  → continuam F4.1–F4.2.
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
- [Plano residual arquivado](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md)
  — origem dos cinco aceites F3.0.
- [Contrato operacional Journal](../JOURNAL_MAINTENANCE.md) e
  [plano Journal](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — gates,
  autoridade, recovery e limites de produção.
- [Plano de HOME global](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md)
  e [paths de projetos](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md)
  — gate G-R7.
- Upstream local `source/opencode/install` e ferramentas de build — fontes
  de reuso, sem presumir publicação/compatibilidade Positronic.
