# Plano F3 — Reestruturação, Dockerização, IaC, Instalação e MCP App Store

> **Registro histórico.** O desenho de sync abaixo pertence a esta revisão
> de F3. A [ADR 0001 vigente](../../decisions/0001-fork-strategy.md) descreve
> a incorporação seletiva do OpenCode.

- **Status:** plano revisado após o alinhamento PBLabs; quatro subfases com dependências, contratos propostos e responsabilidades explícitos, sem aceites operacionais novos
- **Date:** 2026-09-18 (original) / 2026-10-19 (revisão F3.A–F3.D)
- **Revisão:** 2026-10-19 — incorporada a revisão de dependências, persistência, build, locks, lifecycle MCP e responsabilidades; auditoria de código de 17/10 preservada no snapshot `83ac953e4599944b195feb43cb4f57d80467eb8f`; aceites F3.0/G-R7/G-R15 continuam abertos
- **Phase:** F3
- **Depends:** implementação F2/F4 e follow-ups disponíveis; aceites operacionais herdados e gates de produção ainda condicionam o release
- **Insumo principal:** [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) — guia aprovado em 19/10/2026 que fixa Docker Hub como registry público principal, GitHub como fonte de curadoria/IaC e **Native MCP Manager** como único dono do lifecycle dos MCPs que controla. Este plano é a tradução desse guia para o escopo Positronic.

## Goal

Transformar `<positronic>` em um **projeto independente** que:

1. tenha runtime próprio dockerizado e publicável;
2. seja implantável por uma **infraestrutura como código** (IaC) que publica imagens no Docker Hub;
3. seja distribuído por um **sistema de instalação e atualização** baseado em Docker Compose + scripts auditáveis;
4. exponha um **catálogo aberto (MCP App Store)** operado por um Native MCP Manager, sem backend proprietário.

A Fase 3 deixa de ser uma fase de "installer local + systemd + marketplace
postergado" e passa a ser uma fase de **produto Docker-first distribuído por
imagens OCI**, com catálogo e instalação auditáveis.

Esta revisão compara o plano com as decisões e os registros de execução do
repositório. Resultados de testes/smokes citados são históricos; esta rodada
é documental. A matriz dos 50 arquivos, divergências e limites está na
[revisão dos planos arquivados](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md).
A inspeção estática subsequente está na
[revisão do código](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md), com
snapshot, fontes e achados C01–C23. Ela corrige as inferências documentais
abaixo sem executar build/smokes ou alterar runtime. As evidências anteriores permanecem na
[auditoria de desenvolvimento](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md)
e nos planos/relatórios de cada capability.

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
| [0004](../decisions/0004-mcp-docker-direct.md) → [0004-bis](../decisions/0004-bis-mcp-docker-catalog.md) → [0004-ter](../decisions/0004-ter-mcp-local-broker.md) | Prevalece o broker Positronic com Docker Engine/CLI, inventário/perfis v2, imagem local fixa e `--pull=never`. Instalação desativada; catálogo OCI/Gateway não integra o runtime. |
| [0005](../decisions/0005-project-organization.md), [0007 §6](../decisions/0007-projects-registry.md#6-active-project-tracking) | Projetos em `$POSITRONIC_PROJECTS/Projects/<name>`; default do pai é `$HOME`. Identidade por path canônico. Sessão > env válido > seleção persistida; global explícito ignora fallbacks. Seleção não concede acesso. |
| [0006](../decisions/0006-permissive-default.md), [0011](../decisions/0011-policy-hierarchy.md) | Policy persistida permissiva quando ausente; `deny` explícito prevalece, inclusive sobre `trust: full` e grants. Ações operator-only mantêm gates próprios. Audit append-only, sem payloads/segredos. Rotação/retenção do audit ainda requer entrega F3. |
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

## Filosofia e limites de distribuição

Esta seção reflete o alinhamento com o guia PBLabs. As decisões ainda
pendentes no guia (namespace Docker Hub, entrypoints definitivos, transporte
MCP em container, executor Docker confiável, etc.) **permanecem pendentes
aqui** até homologação.

- **Docker-first:** Positronic é distribuído como **imagem OCI oficial**
  publicada no Docker Hub, com tag SemVer e digest `sha256` verificável.
  O código-fonte no GitHub é fonte de build, não artefato de produção.
  A VPS do operador **não** faz `git clone && bun install` como estratégia
  padrão; ela faz `docker pull` por digest.
- **Self-hosted, um operador:** uma instalação Positronic é **single-tenant**
  por host, ainda que multiusuário/multiprojeto dentro dela. A separação
  Percival × Positronic do guia não se aplica diretamente: Positronic cobre
  o caso multiusuário; um produto "Percival" não é objetivo desta fase.
- **MCP App Store é apenas catálogo:** GitHub descreve, valida e publica
  `catalog.json`/`app.json`; o Docker Hub armazena imagens; o **Native MCP
  Manager** é o único dono do lifecycle dos MCPs que ele instala. WUD, se
  usado, fica restrito a `core` (agente), nunca aos MCPs.
- **Sem backend próprio:** não há API proprietária, banco de marketplace,
  login PBLabs nem cobrança. O canal oficial é o Docker Hub público; GitHub
  Pages é opcional para o `catalog.json`.
- **Proveniência:** checksums, SBOM, provenance e manifesto rastreável são
  entregas do CI de F3.B; assinatura/cosign e sua verificação no consumo
  dependem da estratégia ainda aberta. Não anunciar assinatura verificada
  enquanto ela não estiver implementada e exercitada.
- **Opt-in:** distribuir templates/imagens não habilita MCP, Heartbeat, Dream,
  recall, Journal OKF, `journalize-dream` ou tarefas de manutenção.
- **Preservação:** instalação/atualização por digest; o upgrade não migra nem
  reinicializa estado incompatível. Backup/restore tem aceite próprio e não
  depende do installer.
- **systemd × Docker:** F3.2 (systemd) é substituído por supervisão via
  Docker Compose/Docker daemon; uma unit `systemd --user` pode opcionalmente
  supervisionar `docker compose up -d`, mas o lifecycle canônico é o
  Compose, não um daemon Positronic próprio. O processo supervisionado é
  o container do agente; não criar `positronicd` ou fork de daemon.

## Reuso e pré-requisitos existentes

| Componente | Fonte disponível | Trabalho de F3 |
|---|---|---|
| Installer/build | `source/opencode/install` e build Bun upstream | Adaptar empacotamento, URLs, templates e launcher; publicar artefatos Positronic |
| Templates/projetos | `positronic/share/templates/{identity,project,global-skills}` e `@positronic/projects` | Empacotar scaffold/Git init/bootstrap existentes e validar pós-install |
| Launcher | [`positronic-dev.sh`](../../scripts/positronic-dev.sh) | Reusar resolução/isolar estado; launcher dev não substitui installer |
| Auth/harness/attach | `@positronic/global-agent`, servidor e `attach <url>` | Preservar autoridade; integrar bearer no cliente existente e comprovar cross-host |
| MCP | [plano MCP](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | Distribuir broker v2; [F5 Catalog/Gateway](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) é histórico |
| Web/desktop/ACP/Slack | Superfícies upstream | Presença não comprova UX das capabilities Positronic |
| Marketplace/site/serviço | Propostas F3 | Definir e entregar distribuição compatível com ADRs |

## Base entregue conforme os planos executados

Os 50 documentos de `closed/` incluem planos executados, relatórios, contratos
substituídos e propostas preservadas. Para status, usar o fechamento posterior
explícito; para contrato, aplicar os ADRs vigentes. A matriz completa da
[revisão](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md) registra cada
arquivo. F3 incorpora as entregas abaixo e valida sua distribuição.

| Área e origem | Já entregue | Trabalho restante em F3 |
|---|---|---|
| [F0](./closed/POSITRONIC_F0_EXECUTION_PLAN.md), [F1](./closed/POSITRONIC_F1_EXECUTION_PLAN.md), [F2](./closed/POSITRONIC_F2_EXECUTION_PLAN.md) | Scripts/CI sanity, capabilities, integração V2 de policy/contexto/goals/schedules e rebranding visual | Build/release próprios; não refazer bootstrap do fork nem integração V2 |
| [Projetos](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md), [clone](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md), [delete](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) e [residual R1/R2/R3′](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) | Persistência e seleção por sessão, `projects orphans`, clone/analyze com paridade HTTP e confinamento, delete, scaffold/Git/bootstrap | Empacotar e exercer com a candidata; G-R7 mantém aceite pós-install |
| [Skills F4](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md), [renomeação](./closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md), [visual](./closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md), [issue 0011](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | Gestão/service/CLI/HTTP/TUI, staging, confirmação global, editor, visual e separação skills/comandos; aprovação global/local já exercitada | Distribuição/marketplace e regressão da candidata; R12 é avaliação da workflow skill |
| [Goal Workshop](./closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) | Oito épicos e hotfixes HTTP create/edit, CLI e fallback; lifecycle por sessão | Preservar UX/contrato e validar instalação; sem nova implementação de Workshop |
| [Schedule Workshop](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md), [preapproval](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md), [remoção do wizard](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Edição de prompt/histórico, grants por run e painel somente leitura; criação/grants mutantes retirados da TUI | F3.0.2: um ensaio integrado A/B; não reintroduzir `n create`/`a authorize` |
| [Heartbeat global](./closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md) | GH0–GH6, definição v2, sessão interna, CLI/HTTP/TUI e presets; disparo/restart em HOME temporário | Preservar opt-in, testar serviço instalado e limites cross-host |
| [Memory global](./closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md) e [UX](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md) | MG0–MG6, Graphify/SQLite, fontes/autorização, Dream/recall, Navigator global, create vazio e UX | Compatibilidade/smoke da candidata, remoto real e F3.0.4; Marco B de arquivos gerais é separado |
| [Journal](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md), [J-16](./closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md), [recovery](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | J-1–J-21 técnicos, autoridade OKF, outbox/worker/reautorização, tarefas privadas, Navigator/saúde e atualização `pending → synced` | Composição integrada F3.0.3, G2/F3.0.5 e recuperação integral; não recriar outbox/worker |
| [Categorias Journal/R14](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | Menu `m`/`MOVE`, Restore-first, seis mutações em fixture, cobertura adversarial e regressão TUI completa aceitos | Distribuir e preservar os fluxos; R14 não retorna ao backlog |
| [Repair da importação](./closed/POSITRONIC_JOURNAL_IMPORT_MEMORY_REPAIR_PLAN.md) | 115 revisões publicadas/synced em 16/10; duas fontes suprimidas e documentos canônicos preservados | G2 continua aberto: esse resultado local não demonstra backup legado/rollback nem o estado atual |
| [MCP v2](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md), [transições](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md), [editor](./closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) | Broker/administração v2, configuração guiada, preview/apply/recovery/refreshKey e quatro servidores chamados em smoke v2 | F3.0.1: fixture CI e percurso completo pela TUI real; catálogo público continua proposta |
| [HOME](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md), [Harness funcional](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) e [visual](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_VISUAL_REFACTOR_PLAN.md) | Identidade/contexto, editor CAS/snapshots, leitura/busca e smoke em processos loopback separados | G-R15 com launcher instalado e TUI cross-host; não reimplementar Harness |

Os cabeçalhos antigos de clone (~85%) e delete (proposta) e as caixas antigas
de reconciliação/orphans foram superados por R1/R2/R3′. O
[rascunho funcional do Skills Navigator](./closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
não tem fechamento integral. A inspeção encontrou coleções/seleções separadas,
releitura após 409 e estratégias distintas reload/keep-draft já implementadas
em `skills/layout.tsx`; não são placeholders. A rota pública atual é
`/skill-workshop`, com apresentação Skills Navigator; `/skills-navigator`
não está registrado. Isso não comprova todos os épicos do rascunho. Seu
polimento não vira requisito F3 por estar
arquivado. A separação skill/comando da issue 0011 está concluída, sem novo
gate de LLM controlado; a avaliação semântica pertinente já está em R12.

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
| C01/C19/C20 | `attach <url>` existe com Basic; middleware aceita bearer, mas attach não o configura. Harness/MCP usam autoridades distintas | Adaptar cliente/auth e provar cross-host; não construir nova bridge |
| C02/C22 | Installer/build/upgrade e atualização automática ainda usam identidade/canais OpenCode | Tratar caminhos explícito e automático antes de distribuir; ausência de pipeline Positronic continua pendente |
| C03–C05 | Launcher dev não semeia identidade; seed não garante criação exclusiva nem preservação de symlinks; assets dependem do checkout | Implementar seed e resolução de assets no artefato instalado; não certificar via `--version` |
| C06/C07 | Memory lê configuração global XDG; `OPENCODE_CONFIG` configura outro fluxo. Template JSONC contém comentários/campos históricos | Instalar config global efetiva e revisar exemplos conforme leitores reais |
| C08/C09 | Prévia MCP inclui `ServerConfig.env`; snapshots copiam configs que podem conter segredos inline | Corrigir prévia conforme ADR 0004-ter e tratar snapshots como privados; não prometer ausência de credenciais neles |
| C10/C11 | Journal filtra terminais expirados em novas escritas; diagnóstico ainda diz `retention-policy-required` | Adequar código/contrato à ADR 0030 antes de anunciar retenção indefinida. Purge continua rejeitado |
| C12/C13 | Smoke Memory/Dream tem contrato antigo; driver Percival está dentro do fork; driver pós-install G-R15 ainda não existe | Atualizar fixture, corrigir paths/cwd e criar driver G-R15 como entrega |
| C14–C16 | Rotas/comandos e parte do refactor Skills já existem; bootstrap-only só orienta o operador | Publicar nomes reais e distinguir CLI headless de fluxo conversacional |
| C17/C18/C23 | Export/import upstream são de sessão; backup Journal é de legado; repair escreve auditoria até em dry-run; logs têm dois destinos | Implementar doctor/backup integral com escopo explícito e leitura realmente sem efeitos |
| C21 | CI sanity absorve falhas de format/lint/typecheck e não inicializa submódulo explicitamente; checks da raiz são informativos | Construir gates de release com gitlink fixo e falhas propagadas |

As correções de runtime identificadas são trabalho restante da candidata;
esta revisão altera o plano. Os ADRs não são relaxados para acomodar C08/C10.
As marcas de implementação anterior significam presença de mecanismos, sem
certificar conformidade integral nesses pontos.

## Entregas F3

A Fase 3 é dividida em **quatro subfases** alinhadas aos quatro objetivos
práticos do guia PBLabs. Cada subfase tem **escopo próprio, critério de
saída próprio e DoD próprio**, e o plano encerra apenas com as quatro
fechadas.

| Subfase | Objetivo | Insumo principal no guia | Critério de saída |
|---|---|---|---|
| **F3.A** | Tornar o `<positronic>` independente do checkout para distribuição, com runtime dockerizado publicável como imagem OCI oficial | §1–4 do guia | Imagem builda a partir de fontes fixadas, sobe e responde a `version`/health em `linux/amd64`; execução instalada dispensa checkout e submódulos |
| **F3.B** | Criar a **IaC aberta** (`pblabs-iac`-like) e o CI/CD de publicação no Docker Hub | §5–6 do guia | Workflow publica candidata por tag+digest, valida pull anônimo e produz `release-manifest.json` |
| **F3.C** | Disponibilizar um **sistema de instalação e atualização** auditável, baseado em Docker Compose + scripts | §7 do guia | `install.sh` instala o core em host limpo por digest, `update-core.sh` faz upgrade controlado e `recover-core.sh` restaura o estado anterior |
| **F3.D** | Operar a **MCP App Store** aberta (catálogo GitHub + Native MCP Manager) | §9–16 do guia | Catálogo público, dois MCPs próprios e um curado funcionando via MCP Manager, sem Docker socket irrestrito no agente |

A ordem é **F3.A → F3.B → F3.C**, com **F3.D** podendo começar após
F3.B e fechar após validar sua integração com o deployment de F3.C.
G-R7 e G-R15 são os nomes vigentes dos gates antes chamados F3A e F3B;
os identificadores com ponto, F3.A e F3.B, designam apenas subfases.

| Marco | Dependência para fechar | Evidência produzida |
|---|---|---|
| F3.A | Build e smoke locais em fixture, fontes e contrato de paths fixados | Imagem candidata local; sem depender do installer |
| F3.B | F3.A e correções de conformidade exigidas antes da publicação | Candidata publicada, manifesto de release e smoke CI descartável |
| F3.C | Candidata verificada de F3.B; G-R7 e G-R15 executados com o installer candidato | Instalação persistente, upgrade/recuperação e dois gates pós-instalação |
| F3.D | Catálogo/imagens verificadas e integração com F3.C | Lifecycle MCP e transporte exercitados no deployment instalado |
| F3.8 | Installer candidato de F3.C disponível; seus ADRs e fases próprios | Reestruturação validada e nova origem de build rastreável |
| Release estável / encerramento F3 | F3.A–F3.D, F3.8, continuidades e aceites F3.0/gates aplicáveis ao produto anunciado | Aceite global do DoD na revisão/digest finais |

F3.A/F3.B podem fechar tecnicamente com candidatas, antes de G-R7/G-R15.
F3.8 começa após disponibilizar o installer candidato, sem exigir que
F3.C ou o aceite global já estejam fechados. Se a reestruturação ou outra
correção alterar a candidata, repetir os aceites afetados na nova revisão e
digest. Publicar uma candidata não anuncia os gates restantes como aceitos.

### F3.A — Projeto independente + Dockerização

**Objetivo:** tornar `<positronic>` um projeto independente do
`source/opencode` para fins de **distribuição** (o acoplamento interno via
fork patched é trabalho de F3.8), e entregar uma **imagem OCI oficial** que
seja o artefato canônico de release. O guia PBLabs exige que cada agente
tenha Dockerfile próprio, build reproduzível, entrypoint documentado e
labels OCI de procedência (§2.1, §2.2, §6.1).

**Base verificada:** o build atual produz `bin/opencode` e define
`OPENCODE_VERSION`/`OPENCODE_CHANNEL`; o package é `1.18.31`, a raiz
informa `0.1.0` e a execução de fonte usa `InstallationVersion=local`
(C22). O `positronic-dev.sh` é wrapper de checkout/Bun, não uma imagem
de release. A unidade distribuível hoje é o binário a partir de
`packages/opencode`; F3.A muda essa unidade para **imagem OCI**.

**Origem e contexto de build:** até o corte de F3.8, o runtime é compilado
do fork patched em `source/opencode`, no gitlink exato do superprojeto.
O CI inicializa esse submódulo, verifica seu SHA e prepara o contexto de
build a partir da raiz, incluindo workspaces/lockfile do fork e templates
de `positronic/share/`. A etapa de build usa essas fontes; a etapa runtime
copia somente executáveis, assets e dependências de execução homologadas,
sem metadados Git ou dependência de checkout no host instalado. Não buscar
branch flutuante nem substituir esse fork por um pacote OpenCode upstream.
Após F3.8, registrar o commit do monorepo, a base upstream e a lista de
patches que substituem o gitlink como origem do runtime. O manifesto de
release identifica qual layout e revisão efetivamente construíram a imagem.

**Ajustes no código e no packaging (guias §1, §2.1, §2.2):**

1. Definir um **entrypoint de produção** que mantenha o processo vivo
   enquanto o modo serviço assim exigir e responda a `SIGTERM` com
   shutdown limpo. O entrypoint deve distinguir `run` (TUI interativa),
   `server` (`opencode serve`), `doctor` e `version` quando o operador
   invocar a imagem sem subcomando.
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

O launcher define os XDG e TMPDIR antes de importar o runtime (F3.1).
O default preserva `POSITRONIC_HOME` e `POSITRONIC_PROJECTS` ausentes;
overrides absolutos do operador exigem mounts e ownership correspondentes
validados no preflight. Não criar dois storages Memory ou copiar estado
existente para satisfazer esse layout. Dados existentes só entram mediante
seleção explícita do HOME persistente e gates de compatibilidade aplicáveis.
O installer prepara novos destinos para UID/GID 10001:10001 com modos
0700/0600; incompatibilidades em destinos preexistentes são diagnosticadas,
sem `chown`/`chmod` recursivo silencioso. `/opt/positronic` contém o produto
imutável; logs operacionais usam stdout/stderr. Qualquer escrita restante
fora do HOME ou de um mount declarado bloqueia a homologação do contrato.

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
| MCP | Native MCP Manager first-class (F3.D) |
| Segurança | Sem `/var/run/docker.sock` no container do agente |

**Out of scope em F3.A:** IaC de publicação (F3.B), instalação/upgrade
(F3.C), MCP App Store (F3.D), Marketplace de skills (já tratado nas ADRs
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
- [ ] Entry points `run`/`server`/`doctor`/`version` documentados e
      exercitados em `docker run`.
- [ ] Healthcheck real (chamando `doctor` ou endpoint do `opencode serve`)
      passa em `docker inspect`.
- [ ] Labels OCI `org.opencontainers.image.{source,revision,version,licenses}`
      presentes e verificáveis via `docker buildx imagetools inspect`.
- [ ] `version --json` retorna `name`, `version`, `commit`, `runtime`.
- [ ] Sem `/var/run/docker.sock` no container; `cap_drop: ALL` aplicado.
- [ ] Tipo de execução preservado: TUI via `docker run -it`, daemon via
      `docker compose up -d`; não criar `positronicd` próprio.
- [ ] Origem do runtime e contexto de build identificados; nenhum checkout
      é necessário para executar a imagem instalada.
- [ ] Contrato de HOME/paths/XDG/UID/GID homologado; seed/configuração e
      arquivos de fixture persistem após recriar o container. Registrar
      separadamente o aceite Memory/Docker ainda diferido pela ADR 0022.

### F3.B — IaC aberta e publicação no Docker Hub

**Objetivo:** criar a estrutura de **infraestrutura como código** que
publica imagens Positronic no **Docker Hub** como registry público
principal, com CI/CD, manifesto de release e capacidade de reproduzir
builds. O guia PBLabs §§5–6 detalham a estrutura `pblabs-iac`-like e o
workflow por repositório. F3.B publica a candidata e os metadados que
F3.C consome para implantar e gravar seu lock local. Esta subfase
não provisiona VPS ou Cloudflare; o escopo é a publicação e o smoke de
referência em ambiente descartável.

**Repositórios oficiais propostos (adaptação do §5.1):**

```text
GitHub organization (proposta)
├── positronic                    -> docker.io/<NAMESPACE>/positronic
├── positronic-iac                -> bootstrap/Compose/scripts (referência)
├── mcp-<primeiro>                -> docker.io/<NAMESPACE>/mcp-<primeiro>
├── mcp-<segundo>                 -> docker.io/<NAMESPACE>/mcp-<segundo>
└── positronic-mcp-index          -> catálogo/“loja” MCP
```

**Estrutura final proposta (`positronic-iac`, adaptação do §5.2):** os
arquivos marcados F3.C são entregues nessa subfase; sua ausência em F3.B
não impede o fechamento da publicação candidata.

```text
positronic-iac/
├── README.md
├── docs/
│   ├── agent-runtime-contract.md
│   ├── release-runbook.md
│   ├── deployment-runbook.md
│   └── security-model.md
├── bootstrap/                   # F3.C
│   ├── install.sh
│   ├── common.sh
│   └── uninstall.sh
├── compose/
│   ├── core.compose.yml
│   ├── positronic.override.yml
│   └── examples/
├── scripts/
│   ├── preflight.sh             # F3.C
│   ├── build-local.sh           # F3.B
│   ├── smoke-agent.sh           # F3.B; F3.C amplia com estado instalado
│   ├── verify-image.sh          # F3.B; F3.C consome o mesmo verificador
│   ├── deploy-core.sh           # F3.C
│   ├── update-core.sh           # F3.C
│   └── recover-core.sh          # F3.C
├── schemas/
│   ├── deployment.schema.json
│   ├── deployment-lock.schema.json
│   └── release-manifest.schema.json
├── tests/
│   ├── compose/
│   └── integration/
├── examples/
│   ├── deployment.yaml
│   └── .env.example
└── .github/workflows/
    ├── validate-iac.yml
    └── integration-test.yml
```

`positronic-iac` é o **orquestrador local da referência**, não uma cópia
do código do agente. O Dockerfile de produção fica em `positronic/`;
este repositório pode chamá-lo durante desenvolvimento/testes com paths
controlados.

| Entrega | Dono e localização | Uso posterior |
|---|---|---|
| Build/publicação de imagem e `release-manifest.json` | F3.B, `.github/workflows/publish-image.yml` no repositório do agente e em cada `mcp-*` de F3.D | IaC consome imagem/digest e manifesto publicado |
| Schemas, Compose de referência, build-local/smoke-agent/verify-image | F3.B, `positronic-iac/` | F3.C integra os mesmos arquivos ao installer |
| Bootstrap, preflight, deploy/update/recover e lock instalado | F3.C, `positronic-iac/bootstrap/` e `positronic-iac/scripts/` | Operação local da instalação |
| Validação da IaC e smoke Compose | F3.B, `positronic-iac/.github/workflows/validate-iac.yml` e `integration-test.yml` | F3.C amplia a integração para install/update/recover |

O workflow de publicação pertence ao repositório que contém o Dockerfile.
O CI da IaC valida e exercita o deployment; não publica uma segunda cópia
da imagem do agente. F3.B não depende de publicar os MCPs de F3.D.

**Pipeline de release (adaptação do §6.1):**

```text
PR -> lint/unit tests -> build sem push -> smoke/supply-chain checks
    -> revisão e merge
    -> tag positronic-vX.Y.Z-rc.N aprovada
    -> build/publish docker.io/<NAMESPACE>/positronic:X.Y.Z-rc.N
    -> capture digest OCI
    -> preparar manifesto provisório local com o digest esperado
    -> verificação anônima em ambiente limpo
    -> smoke de referência com Compose em fixture descartável
    -> health/readiness e persistência
    -> publicar release-manifest.json com status candidate-verified
    -> F3.C consome a candidata e valida o deployment instalado
    -> gates globais da F3 passam na revisão/digest finais
    -> promover o digest validado para X.Y.Z e publicar manifesto estável
```

F3.B fecha com a candidata verificada. A primeira tag estável só é
anunciada após o aceite global de F3; a promoção usa o digest validado.
Se houver rebuild ou alteração de conteúdo, emitir nova candidata e
repetir os aceites afetados antes da promoção.
A versão do produto/labels é fixada no build; `rc.N` identifica a
candidatura no manifesto/tag de staging. Promover não altera o conteúdo
da imagem. O verificador do CI aceita o manifesto provisório/digest
esperado como entrada; só o manifesto com checks concluídos é publicado
como `candidate-verified` e aceito pelo installer para os ensaios de F3.C.

**Workflow-base (modelo, §6.2):**

- `actions/checkout@v4`, `docker/setup-buildx-action@v3`,
  `docker/login-action@v3` (PAT com escopo mínimo).
- `docker/metadata-action@v5` gerando tags SemVer e labels OCI.
- `docker/build-push-action@v6` com `push: true`, `platforms: linux/amd64`,
  `sbom: true`, `provenance: mode=max`.
- Reportar `${{ steps.publish.outputs.digest }}` no log do job.

**Manifesto de release e estado implantado (§4.3):**

`release-manifest.json` é um artefato versionado e publicado pelo CI de
F3.B, validado por `schemas/release-manifest.schema.json`. Identifica
versão, imagem, digest OCI, plataforma, SHA do superprojeto, gitlink do
runtime (ou origem após F3.8), revisão do contrato, resultados dos checks
e referências a checksums/SBOM/provenance. É publicado para a candidata
verificada e depois para a promoção estável; não contém estado de um host.

`deployment.yaml` expressa a intenção local. `deployment.lock` abaixo
registra o estado efetivamente aplicado **em cada instalação**, por F3.C:

```yaml
schema_version: "0.1"
product:
  id: positronic
  image: docker.io/<NAMESPACE>/positronic
  version: 1.0.0
  digest: "sha256:<DIGEST_OBTIDO_DO_REGISTRY>"
  platform: linux/amd64
  status: verified
```

`deploy-core.sh`/`update-core.sh` atualizam `deployment.lock` atomicamente
somente depois de pull, start, readiness e persistência validados no host
alvo. Essas operações e a recuperação compartilham um lock de exclusão
mútua. O CI não sobrescreve locks de instalações; F3.C pode exercitar
locks descartáveis em integração. O `capabilities.lock` pertence ao Native
MCP Manager (F3.D), não ao Compose ou ao WUD.

**Verificação independente (adaptação do §6.4):**

```bash
export DOCKER_CONFIG="$(mktemp -d)"
docker pull docker.io/<NAMESPACE>/positronic:1.0.0
docker buildx imagetools inspect docker.io/<NAMESPACE>/positronic:1.0.0
```

Um pull autenticado **não** comprova visibilidade pública. O teste
precisa ocorrer sem credenciais Docker Hub e sem cache relevante.

**Credenciais e governança (§6.3):**

- Confirmar posse real do namespace Docker Hub e da organização GitHub
  antes de fixar nomes.
- Repositórios Docker Hub públicos; PAT de publicação com escopo mínimo.
- Não repointar tags `X.Y.Z` estáveis; instalar por digest.
- Não expor secrets a PRs de fork ou jobs sem aprovação.
- Registrar commit, versão, imagem, digest, plataforma, data e resultado
  de testes em `reports/POSITRONIC_F3B_RELEASE_<data>.md`.

**Out of scope em F3.B:** provisionamento de VPS/Cloudflare (referência
de OpenTofu fica como nota, não como entrega); assinatura/cosign real
(proposta, sem bloquear F3.B); `linux/arm64` antes de smoke real.

**Critério de saída:** workflow publica candidata Positronic por tag SemVer
no Docker Hub, captura digest OCI, valida pull anônimo e publica
`release-manifest.json`; a referência `positronic-iac` reproduz o smoke
Compose em fixture descartável. O lock instalado é aceite de F3.C.

**DoD de F3.B:**

- [ ] `.github/workflows/publish-image.yml` no repositório Positronic
      com tags SemVer de candidata, labels OCI, SBOM e provenance;
      reutilizado nos repositórios `mcp-*` durante F3.D.
- [ ] `release-manifest.json` publicado e validado pelo schema, com
      origem de build e checks rastreáveis; nenhum lock de instalação
      é escrito pelo workflow de publicação.
- [ ] Pull anônimo por tag **e** por digest executado em ambiente limpo
      (`DOCKER_CONFIG=$(mktemp -d)`).
- [ ] Schemas `deployment.schema.json` e `deployment-lock.schema.json`
      validam exemplos em fixture; locks reais são gravados apenas em F3.C.
- [ ] `positronic-iac/compose/core.compose.yml` +
      `positronic.override.yml` rodam em `linux/amd64` com `cap_drop: ALL`,
      `no-new-privileges`, sem `/var/run/docker.sock`.
- [ ] `scripts/{build-local,smoke-agent,verify-image}.sh`
      executam em CI e localmente.
- [ ] Relatório `reports/POSITRONIC_F3B_RELEASE_<data>.md` com commit,
      versão, imagem, digest, plataforma e resultado dos smokes.
- [ ] `arm64` permanece **fora** do escopo de release até smoke real;
      README do workflow declara isso.

### F3.C — Instalação e atualização

**Objetivo:** disponibilizar um **sistema de instalação e atualização**
auditável, baseado em Docker Compose + scripts shell revisáveis, que
instala o core Positronic em host Linux limpo por digest e faz upgrade
controlado. O guia PBLabs §7 fixa o fluxo de bootstrap de um comando,
mas com etapas auditáveis; o bootstrap é **opcional** e sempre
acompanhado de procedimento manual.

**Fluxo de bootstrap (adaptação do §7.1):**

```text
operador baixa/revisão install.sh
  -> verifica sistema, arquitetura, recursos, Docker/Compose
  -> instala Docker, se autorizado pela policy do host
  -> configura /srv/positronic com permissões seguras
  -> obtém deployment bundle versionado do GitHub
  -> valida checksums/revisão/assinatura quando aplicável
  -> lê release-manifest.json verificado e seleciona candidata/release e arquitetura
  -> valida HOME persistente, paths, UID/GID e compatibilidade do estado
  -> coleta configuração sem enviar segredos a serviços externos
  -> docker compose config + pull + up -d
  -> readiness e persistência
  -> deployment.lock + logs mínimos
```

**Layout do host de referência (adaptação do §4.1):**

```text
/srv/positronic/
├── compose/                     # core e overrides aprovados
├── deployment/
│   ├── deployment.yaml          # intenção, sem credenciais
│   ├── deployment.lock          # imagem core aplicada e aprovada
│   ├── deployment.lock.previous # último estado verificado para recuperação
│   ├── release-manifest.json    # cópia do manifesto selecionado, produzido pelo CI
│   └── capabilities.lock        # export do MCP Manager (F3.D)
├── home/                        # HOME persistente da instalação; UID/GID 10001:10001
│   ├── Projects/                # projetos/cápsulas, sem override do resolver
│   └── .positronic/
│       ├── identity/            # identidade e versões; AGENTS/policy na raiz
│       ├── global-skills/
│       ├── journals/
│       ├── journal-state/
│       ├── journal-backups/
│       ├── mcp/
│       ├── memory/              # storage global e audit Memory
│       ├── logs/                # audit Policy/Tokens/MCP
│       └── runtime/             # data/config/state/cache/tmp; sessões upstream
├── secrets/                     # somente host; permissões restritas
├── logs/                        # logs mínimos de install/deploy/update do host
└── backups/
```

`home/` é o HOME real e durável do usuário de execução da instalação de
referência. Esse alvo é registrado pelo installer e autorizado para os
gates G-R7/G-R15; não é um HOME de fixture temporária. A montagem preserva
o conteúdo relativo ao HOME e os paths de runtime permanecem estáveis
entre recriações do container. Usar um HOME pessoal preexistente exige
seleção explícita, compatibilidade de UID/GID e preflight dos paths
canônicos/identidades de projeto; um bind mount não migra IDs ou grants.

**Compose do core (adaptação do §3.2):**

```yaml
name: positronic-core

services:
  agent:
    image: ${POSITRONIC_AGENT_IMAGE:?Informe a imagem por digest}
    user: "10001:10001"
    environment:
      HOME: /home/positronic
    # POSITRONIC_HOME/PROJECTS ausentes: usar os defaults do resolver.
    # O entrypoint define XDG/TMPDIR antes de carregar o runtime.
    init: true
    restart: unless-stopped
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    volumes:
      - ../home:/home/positronic
    secrets:
      - inference_api_key
    networks:
      - core
    # healthcheck chama probe REAL do produto (F3.A).

secrets:
  inference_api_key:
    file: ../secrets/inference_api_key

networks:
  core:
    driver: bridge
```

`POSITRONIC_AGENT_IMAGE` é definida pela automação local após verificar o
digest do manifesto selecionado; não depende de `latest`. O bind mount
segue o contrato de paths homologado em F3.A e cobre todo o estado do
agente, incluindo journals, runtime/XDG, Memory, inventário MCP e audits.
O preflight verifica acesso do UID/GID e leitura protegida do secret;
o Compose sozinho não configura os SDKs de inferência. `cap_drop: ALL`
e `no-new-privileges` são submetidos a smoke real. A rede `bridge` não
garante restrição de egress; firewall pertence à infraestrutura.

**Atualização do core (adaptação do §7.3):**

```text
Docker Hub publica release
  -> tooling externo lê metadados aprovados
  -> verifica política/versionamento/migrações
  -> adquire lock local de operação e preserva deployment.lock anterior
  -> cria backup consistente dos dados que possam ser alterados
  -> docker compose pull + recreate apenas do core
  -> readiness + testes de estado
  -> sucesso: grava deployment.lock
  -> falha: recuperação/rollback explícito
```

O próprio agente pode expor `check_agent_update()` e
`request_agent_update()`, mas **não substitui diretamente** o container
que o executa. WUD é opcional e restrito aos serviços core, se validado.
**Não presumir** rollback transacional do WUD ou do Docker Hub. Migrações
persistentes exigem runbook de dados separado.

**Responsabilidades dos scripts:** F3.C entrega os scripts de instalação e
operação e integra os três helpers de F3.B, sem duplicá-los.

| Path em `positronic-iac/` | Dono | Função |
|---|---|---|
| `scripts/preflight.sh` | F3.C | Detecta SO, arch, recursos, Docker/Compose, HOME, UID/GID, mounts e compatibilidade |
| `bootstrap/install.sh` | F3.C | Bootstrap de um comando (opcional) + procedimento manual documentado |
| `bootstrap/uninstall.sh` | F3.C | Remove o core; preserva `home/`, secrets, backups, logs e registros de deployment |
| `scripts/build-local.sh` | F3.B | Build local a partir da origem fixada, reutilizado no desenvolvimento |
| `scripts/smoke-agent.sh` | F3.B → F3.C | Smoke descartável ampliado para readiness e preservação do estado instalado |
| `scripts/verify-image.sh` | F3.B | Pull anônimo por tag+digest, inspeção e comparação com `release-manifest.json`; F3.C reutiliza o verificador |
| `scripts/deploy-core.sh` | F3.C | Lock local + `compose config/pull/up` + readiness/persistência + gravação atômica de `deployment.lock` |
| `scripts/update-core.sh` | F3.C | Verifica manifesto, preserva lock anterior, coordena backup, recria core e valida resultado |
| `scripts/recover-core.sh` | F3.C | Recupera digest/configuração anteriores sob o mesmo lock; restaura dados quando exigido pelo runbook e valida persistência |

**OpenTofu de referência (nota, não entrega):** o guia PBLabs separa
OpenTofu (provedor: VPS/DNS/rede) de cloud-init/scripts (contas/SSH/
firewall/Docker/Compose) e de MCP Manager (F3.D). F3.C **não** provisiona
VPS; deixa referência de OpenTofu no `positronic-iac/opentofu/` apenas
como material futuro.

**Códigos de saída (ADR 0029):** launcher/installer/CLI preservam exit
code específico não-zero; fallback 1 somente quando ausente/zero. Sem
tabela global de reasons. Scripts shell devem retornar códigos
discrimináveis (pré-requisito faltando × release não aprovada ×
pull falhou × healthcheck falhou × rollback executado).

**Out of scope em F3.C:** provisionamento VPS/Cloudflare; assinatura/cosign
real até ratificação da estratégia (sem bloquear F3.C); `linux/arm64`; macOS
nativo (Docker Desktop continua sendo pré-requisito do operador);
remoto (F3.5). Backup/restore integral do produto é entrega de F3.7.

**Critério de saída:** `install.sh` instala Positronic em host Linux
limpo por digest; `update-core.sh` faz upgrade controlado de uma versão
para outra; `recover-core.sh` restaura o estado anterior após falha de
upgrade; tudo isso documentado e exercitado.

**DoD de F3.C:**

- [ ] `install.sh` auditável, idempotente, com preflight, manual e
      automático (opt-in).
- [ ] `update-core.sh` e `recover-core.sh` exercitam upgrade e rollback
      em CI ou em VPS de referência, com relatório.
- [ ] `deployment.lock` é gravado atomicamente somente após readiness e
      persistência validadas no alvo. O anterior permanece disponível;
      rollback republica o estado anterior somente após sua validação.
      Falha de recuperação conserva a evidência e reporta estado degradado.
- [ ] Install/update/recover serializam alterações por lock local; CI de
      publicação produz apenas o manifesto, sem mutar estado instalado.
- [ ] HOME persistente, UID/GID, XDG e mounts conferidos; recriar o core
      preserva seed, sessões, journals, inventário e arquivos de fixture.
- [ ] G-R7 e G-R15 passam no HOME durável autorizado com a candidata
      instalada, com preservação e mapeamento host/container registrados.
- [ ] Pull rate limit do Docker Hub tratado com retries/backoff e
      cache local de imagens já obtidas.
- [ ] `linux/amd64` é a única arquitetura de release de F3.C; `arm64`
      declarado como proposta.
- [ ] Códigos de saída específicos preservados em todos os scripts
      (ADR 0029).
- [ ] Sem dependência de checkout de desenvolvimento: o host de
      referência instala exclusivamente a partir do Docker Hub.
- [ ] Relatório `reports/POSITRONIC_F3C_INSTALL_<data>.md` com SHA do
      installer, digest aplicado, resultado dos smokes e preservation
      do HOME/seeds.

### F3.D — MCP App Store aberta

**Objetivo:** operar a **MCP App Store** aberta descrita na Parte II do
guia PBLabs, com catálogo GitHub (`positronic-mcp-index`), imagens
próprias no Docker Hub, MCPs curados e o **Native MCP Manager** do
Positronic como único dono do lifecycle dos MCPs que ele instala.

**Definição do produto (adaptação do §9.1):**

A **Positronic MCP App Store** do MVP é o conjunto de:

1. **GitHub `positronic-mcp-index`:** índice público humano, com fichas
   Markdown completas.
2. **Manifests estruturados:** identificação de servidores, tools/casos
   de uso, origens, versões aprovadas, digests e requisitos.
3. **`catalog.json` e `app.json`:** arquivos públicos legíveis por
   máquinas, gerados por CI; GitHub Pages é publicação HTTPS opcional.
4. **Imagens OCI:** MCPs próprios no Docker Hub; MCPs da comunidade
   mantidos em seu registry original homologado.
5. **Native MCP Manager:** experiência de pesquisar, inspecionar,
   instalar, configurar, habilitar, atualizar e remover MCPs.

A loja não contém contas, pagamento, rating público, reviews
automatizados, execução remota de MCPs nem backend de banco. Estar no
Docker MCP Catalog oficial é **opcional**; não é pré-requisito.

**Repositório do índice (adaptação do §11.1):**

```text
positronic-mcp-index/
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
├── catalog.yaml
├── schemas/
│   └── positronic-mcp-app.schema.json
├── servers/
│   ├── <primeiro>/
│   │   ├── README.md
│   │   └── positronic.app.yaml
│   └── <segundo>/
│       ├── README.md
│       └── positronic.app.yaml
├── public/
│   ├── .nojekyll
│   ├── catalog.json
│   └── apps/<id>/app.json
├── scripts/
│   ├── validate.py
│   ├── generate_catalog.py
│   └── verify_oci.py
└── .github/workflows/
    ├── validate-catalog.yml
    └── publish-pages.yml
```

**Schema interno `positronic.app.yaml` (adaptação do §12.2):**

```yaml
schema_version: "0.1"
id: positronic.<id>
mcp_name: <server.json name>
version: 1.0.0
publisher: positronic
source_class: official

distribution:
  registry: docker.io
  image: docker.io/<NAMESPACE>/<repo>
  tag: 1.0.0
  digest: "sha256:<DIGEST_REAL_VERIFICADO>"

runtime:
  transport: stdio
  startup: on-demand

compatibility:
  products: [positronic]
  platforms: [linux/amd64]

resources:
  memory_mb: 512
  cpus: 0.5

configuration:
  required_secrets: []
  writable_data: false

security:
  needs_network: true
  requested_mounts: []

review:
  status: approved
  last_reviewed: "<DATA_REAL_DA_REVISAO>"
```

`needs_network` **descreve** uma necessidade; não configura firewall nem
impõe autorização. Entrada comunitária usa `source_class: community` e a
imagem upstream real, sem rebranding.

**Native MCP Manager — superfície semântica (adaptação do §14.1):**

```text
search_mcp_apps(query)
get_mcp_app(id)
list_installed_mcp_apps()
inspect_mcp_requirements(id, version)
install_mcp_app(id, approved_version)
configure_mcp_app(id, config_references)
enable_mcp_app(id)
disable_mcp_app(id)
get_mcp_app_status(id)
check_mcp_updates()
request_mcp_update(id)
remove_mcp_app(id)
```

Esses nomes são **propostas de API**, não funções já existentes. A
implementação precisa separar autorização do usuário, contexto LLM,
validação de catálogo e operações confiáveis no Docker Engine.

**Dono do lifecycle e fonte de verdade:** Native MCP Manager é o nome da
superfície de produto que compõe catálogo, os serviços do broker v2 e o
adaptador de execução restrito. O broker integra esse Manager e conserva
autorização, configuração, ativação e controle das sessões MCP; o catálogo
não introduz um segundo controlador de containers ou um segundo estado
`enabled`. CLI, TUI e HTTP passam pelos mesmos serviços e revisões.

| Responsabilidade | Autoridade |
|---|---|
| Curadoria e releases disponíveis | Catálogo versionado; descoberta não altera o inventário |
| Instalações, scopes, perfis, allowlists e ativação | Inventário/perfis v2 e serviços do broker existentes |
| Associação app/release do catálogo → instalação local | Metadados privados vinculados ao ID/revisão do inventário; formato e recuperação definidos antes de implementar |
| Pull/inspeção e operações Docker autorizadas | Executor restrito chamado pelo broker; não decide grants ou ativação |
| Sessão stdio/handshake/cancelamento/restart | Broker via adaptador do executor; nenhum `docker run` concorrente pelo catálogo |
| `capabilities.lock` | Export consistente do estado do broker e revisões observadas; não é outra fonte de ativação |

Fluxo de integração: selecionar app/digest → revisar requisitos e política
local → executor obtém/verifica imagem → serviço existente registra
instalação v2 desativada e associação de origem → configuração/descoberta
de tools/allowlist → ativação explícita → broker invoca a imagem local com
`--pull=never` pelo executor. Falhas não publicam um registro ativado ou
uma versão parcialmente atualizada. Update/remove usam o mesmo ID,
revisões, idempotência e recuperação; remoção interrompe a sessão e remove
o container gerenciado, preservando dados montados, credenciais e imagens
compartilhadas. Excluir esses dados exige ação e confirmação próprias.

**Fronteira de privilégios (decisão crítica, §14.3):**

**Não expor `docker.sock` irrestrito ao LLM ou ao container que executa
ferramentas arbitrárias do agente.** Arquitetura-alvo:

```text
Agent / LLM untrusted request
   |
   v
Native MCP Manager / broker v2: IDs, revisões, política, consentimento
   |
   v
Trusted Docker executor (host): API restrita e autenticada
   |
   +-- valida imagem/digest e capabilities permitidas
   +-- aplica rede/volumes/secrets/resource limits
   +-- cria/remove/supervisiona container MCP autorizado
   |
   v
Docker Engine -> isolated MCP container
```

O executor precisa de uma interface **semanticamente limitada**
(`install(approved_manifest_id, digest, validated_runtime_policy)`) e não
de uma API genérica de operações Docker. A escolha concreta entre daemon
host, broker local por Unix socket autenticado, helper privilegiado ou
solução equivalente é **gap de engenharia P0** do guia e entra como
aceite específico desta subfase.

Antes de implementar, registrar em ADR o protocolo, autenticação, instalação,
boot/shutdown e recuperação do executor, o transporte stdio e o mapeamento
de paths entre core e host Docker. Mounts são validados no host do executor;
um path do container core não é automaticamente um path autorizado no host.
A ADR deve explicitar a extensão da 0004-ter e a separação entre a autoridade
do agente (`opencode serve`) e esse helper de infraestrutura. O catálogo e
os requests do agente não podem fornecer comandos Docker livres.

**Transporte MCP em containers (§14.4):**

- **stdio:** o cliente MCP espera um processo/sessão com `stdin/stdout`.
  Se o servidor roda em container isolado, o runtime deve criar uma
  **ponte de sessão** confiável entre o cliente e o processo no
  container. Apenas manter um container `running` não realiza o
  handshake MCP.
- **Streamable HTTP:** o manager sobe um serviço em rede interna
  aprovada e fornece ao MCP client endpoint e identidade/autenticação
  adequadas; sem `ports:` publicadas desnecessariamente.

Recomendação P0 do guia: começar com **um** transporte exercitado em
prova ponta a ponta real. F3.D implementa `stdio` como primeira
fronteira, sem afirmar suporte automático do Docker Engine ao
contrato MCP.

**`capabilities.lock` (adaptação do §14.5):**

```yaml
schema_version: "0.1"
installed_mcp_apps:
  - id: positronic.<id>
    source_catalog: positronic-public
    owner: native-mcp-manager
    image: docker.io/<NAMESPACE>/<repo>
    version: 1.0.0
    digest: "sha256:<DIGEST_VERIFICADO>"
    platform: linux/amd64
    enabled: true
    review_status: approved
```

O estado operacional pode exigir um banco/arquivo local ao agente;
`capabilities.lock` é export auditável e reconciliável. **Não** inclui
valores de secrets, tokens de registry ou configurações privadas.
Sua exportação registra a revisão do inventário/perfis usada; divergência
com o estado atual exige diagnóstico/revalidação. Recuperar o export não
ativa servidores nem substitui a recuperação privada da ADR 0004-ter.

**Compatibilidade com a ADR 0004-ter (MCP local broker):**

O inventário em `$POSITRONIC_HOME/mcp/registry.json` e seus perfis v2
(ADR 0004-ter) continuam como autoridade local dentro do Manager. F3.D
adiciona distribuição e um adaptador para o executor; o broker mantém
o controle de execução. A ativação
local continua exigindo: scope Global/Local, configuração por projeto,
presença da imagem e allowlist; toda instalação inicia desativada;
TUI é a interface primária; HTTP mutante exige credencial administrativa
distinta do bearer remoto. Snapshots continuam privados (C09); a omissão
de `env` inline na prévia HTTP exige a correção C08 antes de seu aceite.

**Out of scope em F3.D:** marketplace com pagamento; UI web da loja;
mirror automático de terceiros em `docker.io/<NAMESPACE>/*`; WUD como
gerente de MCPs; `linux/arm64`; backend de billing/auth; Docker MCP
Catalog oficial como pré-requisito.

**Critério de saída:** dois MCPs próprios publicados e testados via
`positronic-mcp-index` + um MCP comunitário curado e instalado a partir
do registry original; tudo descoberto/instalado/configurado/removido
via Native MCP Manager, sem Docker socket irrestrito no agente.

**DoD de F3.D:**

- [ ] Repositório público `positronic-mcp-index` com README, política
      de curadoria e fichas por MCP.
- [ ] Schema versionado, validadores, `catalog.yaml` e
      `catalog.json`/`app.json` derivados por CI.
- [ ] Pelo menos **dois MCPs próprios** publicados no Docker Hub com
      pull anônimo e MCP handshake/teste real.
- [ ] Pelo menos **um MCP comunitário** curado e instalado a partir
      do registry original (sem espelho Positronic).
- [ ] Native MCP Manager do Positronic implementa a superfície
      semântica de §14.1, com autorização, consentimento e gravação de
      `capabilities.lock`.
- [ ] ADR do executor/transporte/paths aprovada antes da implementação;
      bootstrap e recuperação do helper integrados à IaC de F3.C.
- [ ] Instalação de catálogo cria registro v2 desativado e associação de
      origem; ativação/update/remove usam os serviços/revisões do broker.
      CLI/TUI/HTTP e restart não criam controladores ou estados concorrentes.
- [ ] Fronteira confiável de Docker validada: nenhuma operação Docker
      arbitrária a partir de prompt ou manifest; executor restrito
      medeia `install/update/remove`.
- [ ] Transporte MCP `stdio` demonstrado por testes ponta a ponta, sem
      assumir suporte automático do Docker Engine.
- [ ] `capabilities.lock` persistido e recuperação/rollback ensaiados.
- [ ] Recuperação revalida inventário/perfis/imagem e preserva dados; export
      divergente não ativa MCP. Mounts são autorizados no host do executor.
- [ ] Sem autenticação comercial, API própria, banco ou registry
      proprietário para a loja aberta.

### F3.1 — Distribuição, identidade e HOME (continuidades pós-F3.A–F3.D)

Esta seção preserva as continuidades que **não** foram absorvidas pelas
quatro subfases F3.A–F3.D e que continuam regendo o release:

- **Identidade, AGENTS/SOUL/USER, `policy.json` permissivo, skills globais
  e `runtime/{data,config,state,cache,tmp}/`** — cobertos pelo seed
  global obrigatório descrito em **F3.A** (HOME persistente e paths
  canônicos sob `$POSITRONIC_HOME`) e **F3.B** (templates na imagem
  publicada no Docker Hub). As regras de noclobber, modos 0700/0600 e
  ownership do alvo, originalmente em F3.1.scaffold, continuam válidas
  e **não** são regredidas pela reestruturação.
- **Projetos, scaffold e Git init** — reuso de `@positronic/projects` e
  `positronic/share/templates/project/` permanece obrigatório; o
  `projects create --bootstrap-only` continua apenas orientando o
  operador, e `/project-create` continua dependendo do conteúdo
  empacotado na imagem. O critério de aceite G-R7 (resolver padrão
  `$HOME/Projects`) e G-R15 (agente global pós-instalação) **permanecem
  ativos** e fecham em **F3.C**, com a candidata instalada de F3.B.
- **Lacunas C01–C23 do relatório de código** — o trabalho de corrigi-las
  é transversal às quatro subfases. Em particular:
  - C02/C22 (canais/identidade OpenCode nas rotas de upgrade): o
    caminho explícito e automático de upgrade é **F3.C**; o
    redirecionamento/recusa de `opencode upgrade` para OpenCode
    upstream é obrigatório **antes** do primeiro release de F3.B.
  - C03–C05 (seed/preservação/assets): o seed global obrigatório e a
    resolução de assets dentro da imagem são entregues por **F3.A** e
    **F3.B**; o `positronic-dev.sh` continua sendo fluxo dev e não
    substitui o artefato publicado.
  - C06/C07 (config global XDG, JSONC enganoso): a revisão da
    configuração distribuída entra em **F3.A** (config efetiva lida
    por `getGlobalStrict`); o JSONC distribuído é atualizado **antes**
    do release de F3.B.
  - C08/C09 (MCP `env` em prévia e snapshots): preservados em **F3.D**
    e na ADR 0004-ter; corrigir a prévia HTTP para omitir valores de `env`
    inline antes do aceite e manter snapshots privados.
  - C10/C11 (Journal retenção e diagnóstico): a retenção indefinida da
    ADR 0030 precisa ser refletida no código **antes** de qualquer
    release de F3.B.
  - C12 (smoke Memory/Dream): atualizar a fixture aos contratos globais
    antes de executá-la com o Bun fixado na validação da candidata.
  - C13 (path Percival/driver pós-instalação): preservar o cwd correto
    do driver histórico; o novo driver G-R15 é entregue na IaC de
    **F3.C** e exercita a imagem instalada sem usar a CLI do checkout.
  - C14–C16 (rotas/comandos e bootstrap-only): a publicação dos nomes
    reais e a separação CLI headless × fluxo conversacional entram
    em **F3.A** (entrypoints) e **F3.C** (instalação).
  - C17/C18/C23 (export/import, repair, audit): o backup/restore
    integral é entrega **F3.7** (continua F3.7 — Operações); o
    `doctor` e a rotação/retenção do audit também.
  - C21 (CI sanity absorvendo falhas): o CI do release de **F3.B**
    deve propagar falhas de gates reais, sem `|| echo`; o
    submódulo é tratado pela reestruturação de F3.A e F3.8.
- **Journal OKF, ACL, revisão, índices e Memory** — continuam
  regidos pelos ADRs atuais; as correções C10/C11 cumprem esses contratos
  antes da publicação e não introduzem migração ou purge. O
  opt-in `$POSITRONIC_JOURNAL_OKF=1` continua sendo decisão
  humana, não default de release. HOME legado continua exigindo
  G2 antes do corte.

**Estado documental:** não há instalador Positronic distribuível aceito
até a entrega de F3.C.
URLs, nomes de pacotes e comandos de instalação/update/doctor são propostas,
não interfaces já publicadas. Fechar nome público, canal e arquitetura de
empacotamento antes de divulgar exemplos executáveis. Os ADRs usam `opencode`
e `positronic`; não pressupor um binário `alternative-positronic` entregue.

**Base verificada:** `packages/opencode/package.json` expõe somente o binário
`opencode`; `positronic-dev.sh` é wrapper de checkout/Bun. Ele prepara raízes,
XDG, policy e skills, mas não copia AGENTS/SOUL/USER nem cria `identity/versions`.
O seed global de identidade abaixo continua sendo entrega F3.1 (C03).

- Adaptar build e launcher upstream para a imagem Positronic, com validação
  de plataforma, digest/checksums e assinatura quando homologada. A release
  F3 é `linux/amd64`; artefatos nativos, npm/Homebrew/AUR e outras plataformas
  permanecem propostas com aceites próprios.
- O launcher host documentado por F3.C invoca `docker compose run/exec`
  ou `attach` conforme o modo; executável do agente, configuração e templates
  pertencem à mesma release. O installer não instala Bun ou a CLI do checkout.
- Resolver HOME do usuário alvo explicitamente; no fluxo normal usar o usuário
  de execução da instalação; no fluxo privilegiado resolver conta/uid/gid e
  o bind mount de F3.A/F3.C sem semear o HOME de root por acidente. O HOME
  persistente do serviço é um alvo válido; fixtures usam HOME temporário
  explícito. Preservar `POSITRONIC_HOME` absoluto e `POSITRONIC_PROJECTS`
  explícitos com os mesmos validadores de `resolvePositronicPaths`.
- Antes de carregar o runtime, definir XDG_DATA_HOME, XDG_CONFIG_HOME,
  XDG_STATE_HOME, XDG_CACHE_HOME e TMPDIR em
  `$POSITRONIC_HOME/runtime/{data,config,state,cache,tmp}`. Preservar o contrato
  de VISUAL/EDITOR e overrides XDG do editor externo do Agent Harness.
- Instalar a configuração global efetiva em
  `$POSITRONIC_HOME/runtime/config/opencode/opencode.jsonc` (ou outro arquivo
  global realmente lido por `Config.loadGlobal`), preservando configurações
  existentes. `MemoryRuntime` lê `getGlobalStrict()`, que não carrega o
  `OPENCODE_CONFIG` usado pelo launcher dev no fluxo por instância. Validar
  backend/recall efetivos; apontar apenas para `opencode.example.jsonc` não
  atende esse requisito (C06).
- Revisar o JSONC distribuído: hoje seus comentários dizem que `memory.backend`
  é ignorado, embora o runtime global o leia. Não atribuir efeito operacional
  a `home`, `projects_root`, `trust_default`, `auto_append_on_completion` ou
  `no_progress_threshold` só porque o schema preserva campos JSON. Paths vêm
  do resolver env/HOME, policy do documento próprio, e Dream global de settings
  CAS, não de `dream.enabled` ilustrativo (C07).
- Usar configuração Positronic versionada e policy global persistida quando
  ausente: `trust: full`, `default: allow`, conforme ADRs 0006/0011. Não
  substituir policy existente nem tratar permissividade como bypass de gates.
- Preservar status de saída do binário no launcher e nas verificações
  pós-install (ADR 0029); `--version` e checagens usarão a CLI efetivamente
  entregue, sem presumir um `--check` ainda inexistente.

**F3.1.scaffold — seed global obrigatório:**

```text
$POSITRONIC_HOME/                       # default $HOME/.positronic
├── AGENTS.md                           # templates/identity/AGENTS.md
├── identity/
│   ├── SOUL.md                         # templates/identity/SOUL.md
│   ├── USER.md                         # templates/identity/USER.md
│   └── versions/
├── policy.json                         # default global permissivo, se ausente
├── journals/global/                    # sem JOURNAL.md legado
├── global-skills/<name>/               # conjunto versionado da release
│   └── SKILL.md
└── runtime/{data,config,state,cache,tmp}/
```

Novos diretórios usam 0700 e arquivos privados 0600, com ownership do alvo.
Copiar ausentes com criação exclusiva/noclobber; não substituir arquivos ou
symlinks preexistentes nem mudar permissões de personalizações silenciosamente.
Conflitos/falhas devem ser diagnosticados; seed incompleto não satisfaz aceite.
O conjunto de skills vem dos templates da release, incluindo `skill-creator`
e `project-bootstrap`, sem fixar a contagem histórica em 12. Assets oficiais
empacotados não tornam downloads/propostas futuras aprovados.

No snapshot auditado há **nove** templates globais e **sete** espelhos em
`packages/positronic-skill-workshop/assets/`, todos os sete idênticos aos
respectivos templates. O launcher copia SKILL.md ausente via check-then-install
e altera o modo de diretórios existentes; o helper `seedSkill` também usa
read-then-write/chmod. Eles não implementam ainda a preservação/noclobber
exigida acima. F3 deve tratar concorrência e symlinks sem sobrescrever
personalizações; não reutilizar esses helpers como prova dessa garantia (C04).

`meta-skill.ts`/`bundledContent` leem arquivos relativos a `import.meta.dir`;
`projectTemplatesDir()` procura checkout ou `POSITRONIC_PROJECT_TEMPLATES_DIR`.
O build Bun não embute/copia explicitamente esses assets. F3 deve fornecer
resolução no layout instalado ou embed e conferir o conteúdo carregado fora
do checkout. Hoje asset ausente pode virar string vazia/fallback; um binário
que responde `--version` ainda pode perder bootstrap/instruções locais (C05).

Journal OKF cria notas em `journals/<key|global>/notes/` e arquivo em
`_archive/YYYYMM/` pelo runtime autorizado, mantendo `journal-state/` e
`journal-backups/` fora do bundle. Não fabricar ACL, revisão aceita, índices,
Memory ou intenções pelo installer. Não exportar `POSITRONIC_JOURNAL_OKF=1`
por default nem replicar o opt-in específico do HOME de testes da ADR 0023.
HOME legado exige preflight e G2 antes do corte; não oferecer fallback v1.

**Validação pós-install:** HOME temporário, reexecução, override explícito,
preservação byte a byte dos preexistentes, modos/ownership dos novos arquivos,
assets/configuração sem checkout, status de saída e diagnóstico de seed
incompleto. Em fixture OKF explicitamente habilitada, compor nota por sessão
agêntica autorizada e conferir contexto V1/V2 via provider, sem escrita humana
direta ou leitura por tail de arquivo.

**Diretório e templates de projetos (F3.1.scaffold-project):**

- Sem override, `projects create <nome>` usa `$HOME/Projects/<nome>`. A variável
  `POSITRONIC_PROJECTS` representa o pai de `Projects/`; não exportar
  `$HOME/Projects` como novo default. Preservar o override do operador.
- Reusar scaffold existente em `@positronic/projects`, a partir de
  `positronic/share/templates/project/`, e o override
  `POSITRONIC_PROJECT_TEMPLATES_DIR`: `PROJECT.md`, `policy.json` e
  `project.json`, com defaults permissivos. Reusar Git init fail-open,
  bootstrap interativo e flags existentes; não reimplementar no installer.
  Preservar `--skip-bootstrap`/`--bootstrap-only` mutuamente exclusivos e
  `--skip-git`, `--git-commit`, `--git-author-name`, `--git-author-email`,
  `--git-branch`, com `.gitignore` baseline. Aceites de origem:
  [bootstrap interativo](./closed/POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md)
  e [Git init](./closed/POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md).
  Incluir `.gitignore` e `AGENTS.template.md`/assets de bootstrap existentes
  no conjunto distribuído; o fluxo condicional de instruções locais da
  [workflow skill](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md)
  já foi entregue. Git init é default, commit inicial opt-in, sem alterar
  `~/.gitconfig` do operador.
  `projects create --bootstrap-only` hoje apenas imprime orientação para o
  slash; não cria sessão nem inicia LLM. O bootstrap conversacional depende
  de `/project-create` com seu conteúdo empacotado (C16).
- Seed da instalação é idempotente. `projects create` continua recusando
  diretórios existentes; reexecutar installer não sobrescreve repositórios.
- Contexto pós-install respeita ADR 0007 §6: capsule da sessão, env válido,
  seleção persistida, ou nenhum; contexto global explícito ignora fallbacks.
  Sessões concorrentes mantêm snapshots próprios. Worktree exige vínculo Git
  inequívoco; clone com mesmo ID upstream não recebe identidade da capsule.
  Mudar seleção não cria grants Journal/Memory.
- Incluir os métodos e superfícies já fechados no residual: `orphans()`,
  `projects orphans`, `POST /experimental/positronic/projects/clone` e
  `/clone/analyze`. Análise remota permanece confinada aos filhos diretos
  válidos de `Projects/`; não transformar paridade HTTP existente em nova
  implementação F3.
- [G-R7](#gate-r7) e
  [G-R15](#gate-r15) exigem
  installer candidato, binário instalado, data/SHA e HOME real autorizado.
  Smokes temporários não fecham esses gates. Registrar artefatos/cleanup e
  preservar projetos, identidade e estado preexistentes.

### F3.2 — Boot integration (modo serviço)

**Estado:** unit/start/stop/status do produto ainda sem aceite de distribuição
até a entrega de F3.C. A supervisão canônica passa a ser **Docker Compose /
Docker daemon**, não systemd direto; uma unit `systemd --user` pode
opcionalmente supervisionar `docker compose up -d`, mas o lifecycle
oficial é o Compose.

- Unit `systemd --user` **opcional** em `$HOME/.config/systemd/user/`,
  com `ExecStart` chamando `docker compose -f /srv/positronic/compose/core.compose.yml
  up agent`. O processo supervisionado pelo daemon Docker é o container
  do agente; o unit é apenas um wrapper do Compose.
- Start/stop/status delegam ao `docker compose`. O nome da unit e a
  sintaxe pública são definidos em **F3.C**; `positronicd`/fork de
  daemon/PID/socket próprios continuam **proibidos**.
- Boot sem login: `loginctl enable-linger` quando aplicável, documentado
  em F3.C. Ativar o serviço/boot é opção explícita do operador; macOS
  usa Docker Desktop + Compose em foreground, sem serviço nativo.
- Endpoint/porta explícitos no deployment (Compose `ports:`/`expose`),
  refletindo flags/config reais. Sem assumir `POSITRONIC_OPENCODE_PORT`
  como leitor de runtime.
- Logs via `docker compose logs`; reinício conserva claims, operações e
  checkpoints, sem reinjetar Heartbeat admitido nem repetir efeito
  ambíguo de schedule. Iniciar o serviço não concede grants nem
  opt-ins.

### F3.3 — Release pipeline (versão/canal/upgrade)

**Estado:** o pipeline canônico de release passa a ser o de **F3.B** —
imagens OCI publicadas no Docker Hub por digest, com `deployment.lock`
e verificação anônima. Esta seção F3.3 preserva o que **não** foi
absorvido por F3.B: versionamento SemVer, redirecionamento do
`opencode upgrade`/auto-update, propagação de falhas de gates reais
e preservação de exit codes (ADR 0029).

- SemVer, tags Git `positronic-vX.Y.Z[-rc.N]` e tags OCI `X.Y.Z[-rc.N]`,
  workflow de release em **F3.B**;
  registrar SHA do superprojeto e gitlink exato de `source/opencode`
  enquanto essa for a origem; após F3.8, registrar commit do monorepo,
  base upstream e patches consumidos. Build não usa branch flutuante nem dispara
  sync upstream automático (ADR 0001).
- Tratar `opencode upgrade [target]` e a atualização automática já
  presentes: consultam/instalam OpenCode upstream, inclusive
  `opencode-ai` e `anomalyco/opencode`. Redirecionar para a
  distribuição Positronic (Docker Hub) ou recusar esses caminhos
  antes do release. `autoupdate: false` ou `OPENCODE_DISABLE_AUTOUPDATE`
  contém o caminho automático, sem bloquear o comando explícito;
  tratar ambos é critério de aceite (C02).
- Preparar checkout com submódulos e gitlink exato, e propagar
  falhas dos comandos reais; após F3.8, usar a origem substituta registrada
  no manifesto. O `check.yml` atual não inicializa
  submódulo explicitamente e absorve erros de format/lint/typecheck
  com `|| echo`; scripts de checks na raiz só imprimem mensagens.
  Nenhum desses caminhos comprova validação de release. Executar
  gates no cwd do fork/package e sem fallback que transforme falha
  em sucesso (C21). A imagem de release é construída em **F3.A** e
  publicada em **F3.B**.
- Update faz preflight de schema/configuração e gates;
  incompatibilidade não dispara conversão, reset, importação ou
  exclusão. Para Journal legado, documentar permanência na release
  anterior até o corte G2 autorizado. A sequência operacional
  (pull por digest, backup, `recreate`, smoke, rollback) está em
  **F3.C**; F3.3 preserva apenas a regra de não migrar
  automaticamente.
- Validar digest/checksums também no consumo e assinatura quando homologada.
  Documentar rollback
  com estado compatível e backup verificável; trocar imagem não
  desfaz seed, notas novas, outbox ou schemas. Preservar exit codes
  da CLI empacotada (ADR 0029); os scripts de F3.C retornam códigos
  específicos discrimináveis.
- Fixar a versão de Bun pelo manifesto/lockfile da revisão de
  build. A regressão subprocesso de exit codes já foi entregue em
  R8; o novo aceite verifica o executável dentro da imagem
  publicada em F3.B, não a CLI do checkout.
- Se mudar contrato HTTP, regenerar pelo fluxo oficial também o
  SDK JS experimental consumido pelas TUIs. Os planos Harness/Memory
  registram `packages/client` sem diff mesmo quando
  `packages/sdk/js/src/v2/gen` mudou; executar apenas o primeiro
  gerador não comprova esses consumidores.

### F3.4 — Skills registry e loja MCP (fronteira com F3.D)

**Estado:** a parte **MCP** deste plano foi migrada para **F3.D** (MCP
App Store aberta, com catálogo GitHub, imagens no Docker Hub e
Native MCP Manager). Esta seção F3.4 preserva apenas a parte de
**Skills** e a continuidade de fronteira.

**Skills:** usar destinos canônicos `$POSITRONIC_HOME/global-skills/` e
`<projectRoot>/.positronic/skills/`. O legado `HOME/skills` é apenas leitura
compatível; não introduzir registry de aprovadas em `~/.config/alternative-positronic`.
Download/validação de assinatura não equivale a aprovação: encaminhar material
para revisão/publicação pelo Workshop. Atualização/exclusão global exige
proposta e acknowledgement exato/flag `--i-understand-this-is-global` no
service; preservam-se as operações locais diretas da ADR 0018. Reusar
`skill`/`skill-workshop`; um eventual `skill install` precisa de contrato
explícito. Não criar slash commands só por descobrir `SKILL.md`.

**MCPs:** `$POSITRONIC_HOME/mcp/registry.json` é inventário local v2, não
catálogo público. Se houver distribuição externa, obter/verificar manifest e
imagem deve ser ação separada da ativação. Broker continua com imagem local
por ID completo `sha256:…` ou referência OCI por digest já presente, inspeção e
`docker run --pull=never`. Pull/build/discovery por repositório são trabalho
futuro de distribuição, sem ativação implícita ou dependência de `docker mcp`.

O editor guiado de setup já descobre tools usando rascunho de rede/mounts,
permite seleção explícita e salva sem tools como `pending-tools`. O browser
de paths opera no host do broker e devolve nomes/tipos, sem conteúdo. Reusar
esse fluxo ao obter imagens distribuídas; download não dispensa configuração.

Toda instalação inicia desativada. Scope Global/Local, configuração por
projeto, presença da imagem e allowlist são gates independentes. TUI é a
interface primária; HTTP mutante exige credencial administrativa distinta do
bearer remoto. Transições usam prévia por revisão, confirmação tipada ao
ampliar alcance, idempotência e snapshots/journal de transição da ADR 0004-ter.
Restore revalida revisão, projetos e imagem. Snapshots não incluem os conteúdos
dos mounts nem imagens e não são coletados automaticamente. **Correção C09:**
os arquivos de configuração são copiados integralmente; `ServerConfig.env` pode conter
segredos inline, portanto snapshots podem conter credenciais e devem continuar
privados. Conteúdos dos diretórios montados não são copiados por esse mecanismo.

**Lacuna C08:** `previewTransition` e o schema HTTP de prévia atualmente
retornam configurações completas de origem/destino, incluindo `env`. A garantia
da ADR 0004-ter de não incluir credenciais na prévia ainda não está satisfeita
para valores inline. Corrigir a projeção pública preservando o vínculo privado
do fingerprint/CAS e verificar TUI/HTTP/CLI antes do aceite; não declarar a
prévia sanitizada só porque existe token administrativo.

O catálogo público e o mínimo de dois MCPs próprios/um comunitário são
entregas ativas de **F3.D**. Identidade dos MCPs, schema final, origem/digest,
curadoria e protocolo do executor precisam ser fixados antes de implementar
e publicar esses itens. Assinatura segue a estratégia de distribuição
homologada. O catálogo F5 arquivado não é gate do broker local.

As hipóteses de migrador `skills/ → global-skills/`, flag experimental e
abertura de sessão por CLI/TUI no plano antigo de renomeação são planos B ou
escopos diferidos, sem entrega/necessidade ratificada para F3. Preservar leitura
legada e seed de ausentes. Da mesma forma, o migrador MCP v1 foi removido após
a reinstalação limpa; referências a `mcp server migrate` no preflight F5 são
históricas e não devem ser distribuídas como procedimento de upgrade.
**Toda referência a catálogo MCP no F3.4 antigo é apenas referência
histórica; o escopo ativo de MCP está em F3.D.**

### F3.5 — Remote Access

**Estado real:** `opencode attach <url>` já abre TUI remota, oferece diretório,
sessão/continue/fork e modo mini. Usa apenas Basic com
`--password`/`--username` ou env equivalentes; não há opção bearer/header nesse
entrypoint. A parte pendente é integrar bearer ao cliente existente e validar
capabilities/cross-host, além do escopo Web/PWA. HTTP aceitar bearer não prova
que `attach` já o envia (C01).

- Reusar HTTP/SSE e ticket PTY existentes de `opencode serve` (ADR 0017).
  Ticket é emitido por request autenticado; bearer reutilizável não vai na
  URL WebSocket. Não construir outra bridge para conectar a TUI.
- Tokens criados/listados/revogados localmente; segredo exibido uma vez,
  hash em `identity/tokens.json`. Validar limite de 120 requests/minuto por
  token, revogação e audit sem payloads/segredos; limite é process-local.
  Hoje o middleware responde 401 também para `rate_limited`; não prometer
  429 sem alterar/validar o contrato (C20).
- `LocalOperator` só vem do canal confiável in-process. Bearer, Basic,
  localhost ou credencial MCP não permitem editar AGENTS/SOUL/USER pelo
  Harness. Leitura remota conserva autenticação atual e `editable=false`;
  quando não há senha nem tokens ativos, a ADR 0017 admite leitura anônima.
  Deployment remoto deve configurar e comprovar autenticação antes da exposição.
- MCP administrativo usa `x-positronic-operator`, validado contra
  `$POSITRONIC_HOME/mcp/operator.token`. A TUI tenta o arquivo no HOME local
  do cliente e pode solicitar token guardado na sessão; isso não o transforma
  em bearer nem em `LocalOperator`. Documentar provisionamento explícito para
  essa administração e manter recusa sem a credencial própria (C19).
- Documentar conexões por cliente: Journal CLI usa `--server` ou
  `POSITRONIC_SERVER_URL`, com `POSITRONIC_TOKEN`/Basic; não presumir que
  `POSITRONIC_URL`, porta fixa ou o HOME do cliente selecionem o servidor.
- Demonstrar TUI cross-host e reconnect; SSH tunnel pode transportar o
  endpoint existente. Web/PWA Positronic exige implementação/aceite das
  capabilities; suporte upstream não comprova paridade.
  Harness e Memory já têm ensaios cliente/servidor autenticados em processos
  e HOMEs distintos no mesmo host. Reusar essa cobertura e demonstrar a
  conexão entre hosts; não rotular loopback ou query remota simulada do
  Heartbeat como cross-host.
- Preservar `api.request` com directory codificado, contexto explícito,
  autenticação e cancelamento, entregue na correção de contexto MN. Heartbeat
  continua no HOME do servidor de controle; Goal usa autoridade da sessão.
- Toda view/operação passa pela autorização do servidor: seleção de projeto
  ou filtro não amplia grants, nem muda storage Memory global.

### F3.6 — Documentation site

Proposta de site estático público; ferramenta, domínio e hosting a definir.
Publicar getting started, configuração, comandos realmente entregues, paths,
policies/gates, operação do serviço, MCP Engine/CLI, revisão de skills,
clientes remotos e troubleshooting. Documentar Navigator Memory/Journal,
Agent Harness, Goals, Schedules e Heartbeat globais com estados e limites.

Manuais devem distinguir opt-in, commit canônico, índice e projeção Memory,
recovery/retry, retenção sem purge e ausência de migração automática. Usar o
[contrato Journal](../JOURNAL_MAINTENANCE.md) e capability docs vigentes;
exemplos históricos de `JOURNAL.md`, `/memory`, Heartbeat por sessão ou
aprovação automática não são instruções de produto.

Reusar os manuais e contratos gerados já entregues. A rota Skills atual é
`/skill-workshop`, título Skills Navigator; `/skills-navigator` de alguns
planos não está registrado. Projects usa `/projects-navigator`, Journal
`/journal-navigator` e alias `/journal`, Goals `/goal-workshop`, Schedules
`/schedule-workshop`, Heartbeat `/heartbeat-monitor`, MCP `/mcp`, identidade
`/agent-harness` e Memory `/memory-navigator` pelo plugin próprio (C14).
Os exemplos devem manter esses nomes até mudança explícita na candidata.
Não anunciar indexação geral de repositórios:
o Marco B de fontes de arquivo da Memory continua separado da integração
Journal `Origin.file` já entregue.

### F3.7 — Operações

**Estado:** doctor e backup/restore integral do produto continuam pendentes.
Primitivas privadas existentes não demonstram recuperação integral aceita.

**Reuso obrigatório:** existem helpers programáticos de inventário/export e
backup de Journal legado (`Inventory.scan/exportScan/exportBackup`), reconcile,
estatísticas/disco, operações e `projection-repair` local do operador; tarefas
Heartbeat têm status/configuração/pausa. `Inventory.exportBackup` comprime o
arquivo legado inventariado, sem capturar todo OKF/ACL/outbox. Os comandos
`opencode export/import` já existem para sessão JSON, sem backup integral do
produto. F3 deve compor recuperação por domínio, sem anunciar uma CLI genérica
de backup Journal a partir desses helpers (C17).

`projection-repair` só opera global, aceita limite 1–115 e é dry-run por default,
mas até esse dry-run grava snapshot técnico privado. Ele não é leitura pura,
importador genérico ou recurso remoto/agêntico; doctor não deve chamá-lo por
inferência. A issue 0013 está implementada e não exige outro reconciliador ou
reenfileiramento em reads (C18).

- **Doctor:** diagnóstico inicialmente read-only de paths/modos, configuração,
  backend global/gerações, estado Journal/outbox/índice, quota/cobertura,
  dependências MCP e auth. Ausência de Memory não cria grafo; formato
  incompatível bloqueia uso com diagnóstico, sem reparo/reset automático.
  Graphify CRUD usa arquivo local; testar endpoint externo só se houver
  integração externa configurada. Informar Docker ausente como dependência
  da capability, sem tornar o core inutilizável.
- **Backup/restore:** cópia consistente/privada com hashes e manifests,
  preservando sessões upstream, identidade/versões/policy, goals, definições
  e histórico schedules/Heartbeat/tarefas, skills/staging, inventário/perfis/
  transições MCP, notas/arquivos Journal, ACL/revisões/intents/outbox e
  gerações/settings/coordinator/ledgers Memory. Preservar referências a
  capsules e SQLite/sidecars pertinentes, sem presumir um banco único.
  Mounts, imagens, credenciais externas e snapshots do host precisam de
  inventário/procedimento explícito; backup do estado não os inclui por inferência.
- O restore preserva backend/schema e gerações correspondentes. A interface
  comum Graphify/SQLite e os testes em ambos não comprovam conversão entre
  backends; portabilidade que exija conversão precisa de procedimento e
  aceite próprios, sem usar failover ou importação experimental.
- Coordenar pausa/writers/locks e leases dos donos dos storages antes de
  capturar/restaurar. Verificar hashes, colisões, ACL atual, ordenação/replay
  e não duplicação antes de retomar. Copiar Markdown sozinho não restaura
  autoridade. Demonstrar restauração integral no gate G6, conforme ADR 0028.
- **Capacidade/retenção:** ADR 0030 retém indefinidamente notas e fontes de
  compactação, estado/manifestos/revisões/tombstones/outbox e backups/
  inventários. Sem purge, TTL, GC, VACUUM ou pruning implícito. Saturação
  recusa crescimento e pede revisão de capacidade/exportação. Journal:
  16 MiB por bundle incluindo estado, 64 MiB nas raízes gerenciadas, reserva
  mínima de 64 KiB; Memory/SQLite compartilhado observados separadamente.
  Coleta futura pertence ao dono do storage e exige decisão/gates próprios.
- **Automações e manutenção:** preservar os opt-ins independentes de
  Heartbeat, Dream, `journalize-dream`, manutenção e compactação. Dream global
  inicia desligado, intervalo de seis horas e budgets por autorização de até
  dez lotes, 200 análises e 30 minutos; recall também inicia desligado.
  No Heartbeat existente, os defaults das tarefas são 30 minutos, um dia e
  sete dias, respectivamente, sem novo timer/sessão. Configurar uma tarefa
  não habilita Dream nem altera prompt/cadência/enabled do Heartbeat.
  Pause/reconfiguração revoga workers anteriores, sem desfazer commits.
  Compactação semanal produz `pending-agent`: síntese exige agente autorizado,
  fontes duráveis e revisão semântica. Candidatura por idade exige mais de seis
  meses desde atualização material; grau zero só vale com cobertura completa
  autorizada. Não inventar limiar para grau positivo ou fórmula de decay.
- **Audit:** entregar proposta e verificação de rotação/retenção do log
  append-only prevista na ADR 0011; não confundir esse trabalho com licença
  para coletar estado Journal ou gerações Memory.
  Policy/Tokens/MCP escrevem em `$POSITRONIC_HOME/logs/audit.jsonl`; Memory
  também tem `$POSITRONIC_HOME/memory/audit.jsonl`. Inventariar os dois destinos
  e seus writers, sem deduzir cobertura de toda capability da existência do
  arquivo. O broker já chama authorize/recordCallResult com eventos de decisão
  e resultado; a integração existe e o aceite deve exercitá-la (C23).
- **Migrações:** domínio/schema têm donos próprios; não criar migração SQLite
  genérica que apague estado ou altere tabelas de outros domínios. Preservar
  v1 Heartbeat sem executar/converter; não importar grafos experimentais.

**Lacuna C10 — retenção ainda não cumprida pelo código:** em novas escritas,
restore e manutenção, `BundleJournalStore` filtra `state.operations` para
conservar somente `prepared` ou `expiresAt > now`. Terminais expirados são
removidos implicitamente; isso contraria a retenção indefinida de estado de
operações da ADR 0030. Corrigir esse comportamento antes de anunciar a garantia,
mantendo expiração dos handles separada de coleta e respeitando o limite de
admissões. Esta revisão não autoriza descarte para contornar saturação.

**Lacuna C11 — diagnóstico/schema histórico:** `repoMaintenance` já retorna
`purgeEnabled: false`, mas `policyStatus` é fixo em
`retention-policy-required`. Alinhar DTO/consumidores à política já ratificada,
sem habilitar purge nem tratar a alteração documental como correção entregue.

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

#### F3.8.1 — Fronteira de patches catalogada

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

#### F3.8.2 — Fronteira de tipos/utilitários a estabilizar

A lista preliminar mapeia os símbolos `@opencode-ai/*` que os packages
`@positronic/*` e os patches importam. Apenas `@opencode-ai/plugin/tui` é
público; o resto são internals do OpenCode. Esta lista orienta a decisão
"reembalar ou substituir" de F3.8.3.

| Símbolo upstream | Consumers | Natureza | Decisão F3.8.3 |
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

#### F3.8.3 — Critérios e fases da reestruturação

A estratégia escolhida é o **fork patched**. F3.A/F3.B inicialmente compilam
o fork no gitlink fixo e distribuem seu executável dentro da imagem OCI;
F3.8 reorganiza as fontes e conserva esse contrato de distribuição. As
fases abaixo começam após disponibilizar o installer candidato de F3.C,
sem exigir o fechamento de G-R7/G-R15 ou de F3.C para iniciar.
Durante a extração, cada build registra a revisão das fontes e a lista de
patches consumidas. O corte final substitui a origem por submódulo pelo
monorepo e exige rebuild e repetição dos aceites afetados antes da estável.
As etapas internas RP0–RP4 abaixo têm numeração própria, distinta das
fases do produto F0–F4 e das subfases F3.A–F3.D.

| Fase | Conteúdo | Pré-requisito | Saída |
|---|---|---|---|
| **RP0** | Mover os packages `@positronic/*` para fora do submódulo (workspaces na raiz). Submódulo `source/opencode` permanece como **fonte de patches**, não como workspace do produto. | Aceitação do desenho de monorepo independente. | Workspaces Positronic independentes. |
| **RP1** | Criar pacote `packages/opencode/` que reembala OpenCode upstream como dependência nossa com versionamento próprio (`@positronic/opencode-core`). | RP0 concluído. | Wrapper npm publicável, sem submódulo. |
| **RP2** | Aplicar os patches do F3.8.1 em `packages/opencode/`, com a numeração ADR de F3.8.1. Cada ADR inclui: justificativa, diff mínimo, teste de regressão, caminho de eliminação. | RP1 concluído. | Lista de patches numerada e versionada. |
| **RP3** | Validar uma atualização upstream simulada: `git fetch upstream && rebase` reaplicando os patches. Medir tempo, conflitos e cobertura de testes. | RP2 concluído. | Métrica de "tempo de sync" registrada. |
| **RP4** | Substituir o submódulo por um fork Positronic próprio no nosso monorepo. A partir daqui, o upstream entra via cherry-pick ou rebase, não mais como submódulo. | RP3 validada. | Submódulo removido. |

**Critérios de saída da estratégia "fork patched":**

1. Cada sync contra upstream modifica ≤ 5 arquivos de `packages/opencode/`,
   excluindo `positronic/`.
2. Ciclo completo de `fetch + rebase + reaplicar patches + typecheck + tests`
   em ≤ 1 dia útil.
3. Cada patch tem pelo menos um teste que falha se o patch for removido.
4. 100% dos patches têm ADR ativo em `decisions/` com caminho de eliminação
   registrado.
5. Lista de patches com mais de 6 meses é revista a cada release Positronic;
   para cada patch é registrada a decisão "manter", "mover" ou "subir PR
   upstream".

#### F3.8.4 — Out of Scope de F3.8

- Reescrita do runtime OpenCode em runtime próprio. Esse é o destino
  estratégico de longo prazo, mas não é trabalho desta fase.
- Reorganização das capabilities Positronic já fechadas (Projetos, Skills,
  Goals, Schedules, Heartbeat, Memory, Journal, MCP, HOME, Agent Harness).
  F3.8 preserva os contratos e a precedência de ADRs dessas capabilities.
- Mudança do prefixo HTTP `/experimental/positronic/`. Qualquer alteração é
  release maior.
- Remoção do launcher `positronic-dev.sh`. Ele opera em HOME de
  desenvolvimento e continua sendo fluxo dev; F3.1 publica o launcher de
  produção.
- Reativação de `opencode upgrade`/auto-update apontando para upstream
  Positronic. Esse é trabalho de F3.3 (release pipeline), não desta fase.

#### F3.8.5 — Riscos específicos de F3.8

| Risco | Mitigação |
|---|---|
| Acúmulo de patches sem ADR | Gate de "todo patch novo exige ADR próprio" no checklist de PR |
| Submódulo ainda é risco operacional | Até o corte RP4, builds registram gitlink/fontes e patches exatos; a imagem publicada contém seus artefatos, sem depender do checkout instalado. RP4 troca a origem pelo monorepo e revalida a candidata |
| Reembalagem de `@opencode-ai/core` torna-se dependência mal-comportada | Disciplina de versionamento próprio: cada bump do OpenCode gera versão `@positronic/opencode-core` com changelog, testada em CI antes de promote |
| Patches em `permission/index.ts` e `session/system.ts` exigem revalidação a cada bump | Testes de regressão obrigatórios em RP2; bloqueia release Positronic se falharem |
| Reorganização colide com DoD de F3.1/F3.2/F3.3 | F3.8 só inicia após a entrega do installer candidato; F3.8 não reintroduz daemon, socket ou bridge novos |
| `[R-Alt-15] Remoto:` validação cross-host ainda pendente | Não é tocado por F3.8; F3.5 mantém cronograma |

#### F3.8.6 — Definition of Done de F3.8

- [ ] Auditoria da candidata produzida e versionada, com escopo/revisão e
      inventário de patches/dependências confirmando F3.8.1/F3.8.2; o
      draft ausente não é usado como evidência de auditoria já executada.
- [ ] ADRs 0031–0041 (ou numeração equivalente confirmada) escritos com
      justificativa, diff mínimo, teste de regressão e caminho de eliminação.
- [ ] Workspaces Positronic independentes do submódulo (RP0).
- [ ] Pacote `@positronic/opencode-core` reembalando os símbolos de
      F3.8.2 marcados "reembalar", publicado com versão e changelog.
- [ ] Substituições próprias de `FileLock` e `makeGlobalNode` em
      `packages/platform/` e `packages/runtime/`, com cobertura de testes.
- [ ] Um sync upstream real executado e medido, com relatório em
      `reports/POSITRONIC_F38_UPSTREAM_SYNC_<data>.md`.
- [ ] Lista de patches vigente revisada; patches com mais de 6 meses
      recebem decisão registrada.
- [ ] `source/opencode` deixado de ser submódulo: fork Positronic
      `packages/opencode/` é a fonte única de runtime (RP4).
- [ ] Build/CI e `release-manifest.json` identificam a nova origem do
      runtime; imagem reconstruída e aceites afetados repetidos na revisão
      e digest finais, incluindo G-R7/G-R15 quando houver impacto.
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

#### F3.0.1 — Smoke E2E MCP de quatro servidores (antigo R9)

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

#### F3.0.2 — Smoke integrado de schedules (antigo R10)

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

#### F3.0.3 — Pipeline integrada Stage II do Journal (antigo R11.4)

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

#### F3.0.4 — Avaliação supervisionada da skill de navegação (antigo R12)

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

#### F3.0.5 — Gate G2 de Journal em HOME real (antigo R13.1)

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

**Distribuição e instalação (por subfase):**

As quatro subfases F3.A–F3.D têm DoD detalhado dentro de cada seção. O
resumo abaixo é o **aceite global de release** que combina os quatro.

- [ ] **F3.A — Projeto independente + Dockerização.** Imagem
      `positronic:<dev>` builda em `linux/amd64`, sobe via `docker run`,
      responde a `version`/health, tem `USER` não-root, `cap_drop: ALL`,
      labels OCI e healthcheck real. Seed/assets e config global
      efetiva ajustados (C03–C07).
- [ ] **F3.B — IaC + publicação no Docker Hub.** Repositório
      `positronic-iac` com `compose/`, `bootstrap/`, `scripts/`,
      `schemas/` e `.github/workflows/{validate-iac,integration-test}.yml`,
      respeitando os arquivos entregues apenas em F3.C. Publicação em
      `.github/workflows/publish-image.yml` no repositório do agente.
      Candidata publicada por tag SemVer + digest; pull anônimo por tag
      e digest em ambiente limpo; `release-manifest.json` publicado pelo CI.
      Canais de upgrade OpenCode redirecionados/recusados (C02/C22). CI
      propaga falhas de gates reais (C21).
- [ ] **F3.C — Instalação e atualização.** `install.sh` instala o core
      em host Linux limpo por digest; `update-core.sh` faz upgrade
      controlado entre versões; `recover-core.sh` restaura o estado
      anterior. `deployment.lock` é gravado somente após readiness
      e persistência validadas no host, com escrita atômica e exclusão
      mútua entre deploy/update/recover. HOME/paths/UID/GID do contrato
      homologados; G-R7/G-R15 passam com o installer candidato.
      Códigos de saída específicos preservados (ADR 0029).
      Relatório `reports/POSITRONIC_F3C_INSTALL_<data>.md` arquivado.
- [ ] **F3.D — MCP App Store aberta.** `positronic-mcp-index` com
      catálogo, schema e JSONs gerados por CI; dois MCPs próprios
      publicados e testados; um MCP comunitário curado a partir do
      registry original. Native MCP Manager do Positronic implementa
      a superfície semântica de §14.1, sem Docker socket irrestrito,
      com `capabilities.lock` persistido e rollback ensaiado. Transporte
      `stdio` demonstrado por testes ponta a ponta. Broker v2 integra o
      Manager como autoridade local; executor restrito e integração de
      inventário/origem documentados em ADR e exercitados no deployment.
- [ ] **F3.8 — Reestruturação do fork patched.** Corte para o monorepo,
      nova origem de build registrada e imagem/aceites afetados revalidados.
- [ ] **Continuidades (F3.1–F3.7).** Identidade/HOME, boot, release
      pipeline, skills registry, remote access, doc site e operações
      preservam o que não foi absorvido pelas subfases; lacunas C01–C23
      tratadas nas respectivas subfases.
- [ ] G-R7 registrado com data/SHA, HOME real autorizado, discovery e
      cleanup restrito à cápsula de fixture.
- [ ] G-R15 registrado com data/SHA, 10 pontos de aceite e preservação do
      HOME.

**Contratos operacionais:**

- [ ] Defaults/opt-ins preservados: MCP desativado, Heartbeat não configurado,
      Dream/recall desligados e OKF/manutenção não ativados pelo installer.
- [ ] CLI/HTTP/TUI distribuídos mantêm `deny`, operator-only, CAS,
      acknowledgement global e limites de grants, incluindo schedule-run.
- [ ] TUI remoto cross-host via transporte existente, autenticação/revogação,
      rate limit/audit e ticket PTY demonstrados; Harness não recebe
      LocalOperator por HTTP. Web/PWA tem aceite próprio para o escopo entregue.
- [ ] Cliente remoto integra o método de autenticação anunciado; status real
      do rate limit documentado. Administração MCP exige sua credencial
      própria, sem inferir autoridade de bearer/Basic (C01/C19/C20).
- [ ] Prévias públicas MCP omitem valores de credenciais, incluindo `env`;
      snapshots privados são tratados como potencialmente secretos (C08/C09).
- [ ] Cobertura operacional de audit das invocações `mcp.*`/`memory.*`
      confirmada com cenários da candidata, conforme aceite original F2;
      registrar decisões/resultados sem payloads/segredos e sem inferir
      cobertura integral de tags TSDoc ou da auditoria bearer.
- [ ] Doctor read-only reporta incompatibilidade, projeção/filas, dependências
      e capacidade sem criar/reparar storage automaticamente.
- [ ] Backup/restore integral consistente demonstrado, incluindo ACL,
      revisões, intenções/outbox, gerações e checkpoints; G6 registrado sem
      reabrir purge ou retenção já decididos na ADR 0030.
- [ ] Journal preserva retenção indefinida/quotas atuais, fontes arquivadas e
      intenções; nenhuma coleta física ou quota conjunta Memory é introduzida.
- [ ] Removida a coleta implícita de operações terminais expiradas; diagnóstico
      e schema de manutenção refletem a ADR 0030, sem habilitar purge (C10/C11).
- [ ] Rotação/retenção do audit entregue com contrato e evidência próprios.
- [ ] Gates Journal G2 e os pertinentes de writers/gestão G3/G4 e recuperação
      G6 têm evidência explícita antes de anunciar uso em produção das
      superfícies correspondentes. Não inferir liberação de um gate de outro.

**Ecossistema e documentação:**

- [ ] Escopo de skills F3.4 e contratos de catálogo/executor de F3.D
      homologados antes da implementação. As metas MCP são as de F3.D.
      Distribuição mantém staging/aprovação de skills e instalações MCP v2
      desativadas por padrão.
- [ ] Site publicado com comandos, opt-ins, paths e procedimentos aceitos.
      Rotas conferidas na build candidata, sem indexação geral de arquivos
      anunciada a partir do Marco B ainda separado.
- [ ] Decisões novas ou alterações de contratos registradas em ADR; entregas
      que só cumprem ADR vigente não exigem ADR redundante. Confirmar próximo
      número livre antes de alocar.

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

### G-R7 — Aceite pós-instalação do resolver padrão (`project.*`, antigo F3A/R7)

Este aceite integra o DoD do installer F3. Sua execução depende de uma
versão candidata do installer Positronic e ocorre antes de declarar F3
concluída. Complementa os contratos de paths/projetos da seção F3.1.

**Contrato de F3.1:** usar o HOME do alvo e o resolver compartilhado, sem
overrides no smoke default. Nome exclusivo, binário instalado, registro de
artefatos e cleanup sem alterar projetos preexistentes.

Na referência Docker, o alvo é o HOME persistente da instalação:
`/srv/positronic/home` no host, montado em `/home/positronic`. Executar a
CLI da imagem instalada via launcher/Compose e registrar esse mapeamento,
UID/GID, digest e SHA do installer. `~` e `$HOME` nos critérios se referem
ao HOME do processo instalado. HOME temporário serve apenas para ensaiar
o driver; não fecha este gate.

Com `POSITRONIC_PROJECTS` ausente, confirmar que
`Paths.resolvePositronicPaths().projects` é `$HOME` e
`Paths.projectsRoot(paths)` é `$HOME/Projects`. Criar uma cápsula de nome
exclusivo com o binário instalado, confirmar localização e discovery por
`projects list`, sem `Projects/Projects`. Registrar comandos e resultados.

**Origem:** [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md)
§“Histórico” — última linha pendente; rastreado anteriormente como R7 no
[plano residual](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md).

**Critério de aceite:** smoke pós-instalação executado no HOME real do
usuário alvo, com resolver, criação e discovery confirmados; evidência
registrada com data e commit hash do installer; histórico do plano de origem
atualizado somente para este aceite.

**Efeitos e controle:** `projects create` escreve uma cápsula e pode
inicializar Git em `$HOME/Projects/<nome>`. Usar nome exclusivo, registrar
artefatos e limpar apenas a cápsula criada pelo smoke, sem remover ou alterar
projetos preexistentes.

<a id="f3b--f3-acceptance-gate-do-agente-global-agent-antigo-r15"></a>
<a id="gate-r15"></a>

### G-R15 — Aceite pós-instalação do agente global (`agent.*`, antigo F3B/R15)

Este aceite integra o Definition of Done do installer F3. Sua execução depende
de uma versão candidata do installer Positronic e ocorre antes de declarar F3
concluída. Usar a versão instalada do launcher e o HOME real do usuário alvo;
`positronic-dev.sh` e um HOME temporário não substituem este gate.

**Origem:** [GLOBAL_AGENT_HOME_PLAN](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md)
§“Compatibilidade” e antigo R15 do
[plano residual](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md).

**Pré-requisitos:**

- Versão candidata identificada pelo SHA do commit do installer.
- Criar harness ou driver reutilizável para instalação autorizada, TUI,
  contexto, estrutura final, identidade e preservação de arquivos preexistentes.
  Entrega de F3.C: `positronic-iac/tests/integration/global-agent-home-post-install.*`,
  com runtime/comando documentados e execução contra a imagem instalada.
  O caminho antes proposto no fork não existe no snapshot auditado (C13)
  e deixa de ser o alvo deste driver.
- HOME real do usuário alvo acessível para o smoke; registrar antes da
  execução os arquivos e revisões que precisam permanecer intactos.

No deployment Docker, aplicar o mesmo mapeamento de HOME persistente,
UID/GID e identificação da imagem de G-R7. O launcher instalado acessa a
CLI/TUI dessa imagem; não executar a fonte do checkout para satisfazer os
critérios. Preservação é conferida no bind mount real da instalação.

**Pontos de aceite do smoke pós-instalação:**

1. `~/.positronic/AGENTS.md` é semeado do template em destino novo; arquivo
   preexistente permanece byte a byte igual.
2. `~/.positronic/identity/SOUL.md` e `USER.md` são semeados quando ausentes;
   personalizações existentes permanecem intactas.
3. `~/.positronic/policy.json` é instalado com `noclobber`, sem sobrescrever
   a policy do operador.
4. Skills do conjunto versionado de templates da release são
   semeadas sem overwrite; arquivos novos ficam em modo 0600 e diretórios em
   modo 0700. Conferir a presença de `memory-navigation-workflow`,
   `project-bootstrap`, `skill-creator` e das skills operacionais incluídas
   no manifesto da candidata; seed não as converte em slash commands.
5. `~/.positronic/runtime/{data,config,state,cache,tmp}/` é criado e isolado.
6. A TUI abre e o prompt legado recebe
   `<positronic_global_agent>...</positronic_global_agent>` em cada turno.
7. System Context V2 também recebe a injeção; observar payload/provider na
   fixture, sem pressupor endpoint de debug inexistente.
8. Com autenticação remota configurada para o smoke, uma API protegida sem
   autenticação retorna 401; HTTP autenticado sem `LocalOperator` retorna 403
   nas escritas de SOUL/harness. Leitura remota informa `editable=false`. Registrar também
   o comportamento sem senha/tokens da ADR 0017, que admite leitura anônima,
   sem anunciá-lo como proteção remota ativa. Somente canal local confiável
   in-process recebe `LocalOperator`; localhost e bearer não o concedem.
   Exceções de UI pública não são a API protegida deste critério (C19).
9. O estado antigo em `~/.local/share/positronic` permanece intocado.
10. `POSITRONIC_HOME=$HOME/.local/share/positronic` seleciona o estado antigo;
    verificar compatibilidade antes do uso e documentar rollback. O override
    não desfaz seed, não migra dados e não garante leitura de layouts Journal/
    Memory legados pela build atual.

**Critério de aceite:**

- Relatório em
  `positronic/docs/reports/POSITRONIC_GLOBAL_AGENT_HOME_SMOKE_2026-MM-DD.md`,
  com data, SHA do commit do installer, 10 observações e estrutura final de
  `~/.positronic` sanitizada.
- Os 10 pontos acima estão confirmados; eventual falha fica descrita como
  bloqueio, sem marcar o gate como aceito.
- §“Compatibilidade” do plano de origem registra o smoke e remete ao relatório.
- Validação V2 e `bun run docs:capabilities:check` continuam verdes; typecheck
  escopado de `positronic-global-agent` e `positronic-projects` passa.

**Journal neste gate:** qualquer histórico injetado usa provider autorizado
por ator/sessão, com limite de 8 KiB UTF-8 após escape XML; sem provider não
há histórico. Não criar nem ler `JOURNAL.md` para satisfazer o smoke. Fixture
OKF exige opt-in explícito e não fecha G2.

**Efeitos e controle:** instalação e seed escrevem em HOME; o teste também
exerce escrita local de identidade. Antes do smoke, preservar bytes/revisões
preexistentes, definir cleanup explícito e usar identidade própria para cada
escrita de fixture. Override `POSITRONIC_HOME` seleciona outro estado; não
migra nem desfaz alterações. Falhas podem estar no launcher ou no runtime.

## Sequência e decisões de distribuição ainda abertas

A Fase 3 é executada em **quatro ondas alinhadas às quatro subfases**:

1. **F3.A — Projeto independente + Dockerização.** Construir o
   `positronic/Dockerfile`, ajustar entrypoints, healthcheck e labels
   OCI; produzir a imagem `positronic:<dev>` por build local e validar
   `version`/health em `linux/amd64`. Ajustes C03–C05 (seed/assets) e
   C06/C07 (config global) entram aqui. Reusar `@positronic/projects`
   e os templates de identidade/projeto/skills. Compilar do gitlink fixo
   até F3.8 e copiar somente artefatos/assets para a imagem runtime.
   Homologar HOME persistente, paths canônicos/XDG e UID/GID.
2. **F3.B — IaC + publicação no Docker Hub.** Criar o repositório
   `positronic-iac` com `compose/`, `bootstrap/`, `scripts/`,
   `schemas/` e os workflows de validação/integração da IaC; o workflow
   `.github/workflows/publish-image.yml` pertence ao repositório do agente.
   Publicar candidata no Docker Hub por tag SemVer + digest, validar pull
   anônimo e publicar `release-manifest.json` em CI. Corrigir C02/C22
   (canais/upgrade) **antes** desta release. Esta onda **não**
   provisiona VPS/Cloudflare; a referência OpenTofu fica em
   `positronic-iac/opentofu/` como material futuro.
3. **F3.C — Instalação e atualização.** Publicar `bootstrap/{install,uninstall}.sh`
   e `scripts/{preflight,deploy-core,update-core,recover-core}.sh`;
   integrar os helpers build/smoke/verificação entregues em F3.B.
   Exercitar install/update/recover em host Linux limpo por digest
   com relatório `reports/POSITRONIC_F3C_INSTALL_<data>.md`. Esta onda
   consome a candidata publicada por F3.B e grava o lock local após
   validação no host. Executar G-R7/G-R15 no HOME durável autorizado.
4. **F3.D — MCP App Store aberta.** Criar o `positronic-mcp-index`,
   publicar dois MCPs próprios no Docker Hub, curar um MCP
   comunitário e compor o Native MCP Manager com os serviços do broker
   v2 e a superfície semântica de §14.1 do guia. Antes de implementar,
   homologar ADR do executor/transporte e sua integração com F3.C.
   Validar a fronteira Docker e `stdio` ponta a ponta no deployment.

`F3.0` (aceites herdados), `F3.8` (reestruturação fork patched) e os
gates `G-R7`/`G-R15` seguem o encadeamento da tabela em “Entregas F3”.
F3.8 começa com o installer candidato disponível; a release estável espera
o aceite global na origem de runtime e digest finais. As
continuidades F3.1–F3.7 (identidade/HOME, boot, release pipeline,
skills registry, remote access, doc site, operações) preservam o que
**não** foi absorvido pelas subfases.

A ordem não autoriza operação em HOME real nem efeitos externos.
Permanecem em aberto (do guia PBLabs, ainda não ratificados):
namespace real do Docker Hub; homologação dos entrypoints e do contrato
de HOME/paths proposto em F3.A; runtime
broker do Docker; transporte `stdio` confiável; schemas PBLabs;
estratégia de assinatura; URLs definitivas do índice;
`linux/arm64`. Resolver essas escolhas no planejamento de execução;
não substituir os contratos vigentes por conveniência do release.

## Riscos / Pendências

- **R-Alt-12 — Build multiplataforma:** compilação Bun e assets precisam de
  smoke por arquitetura; usar runners nativos quando cross-compile falhar.
- **R-Alt-13 — Assinatura:** identidade/chaves e verificação do consumidor
  ainda precisam de definição e evidência na publicação real.
- **R-Alt-14 — Supply chain:** assinatura não aprova comportamento de skill
  nem configuração/allowlist MCP; revisão e gates continuam independentes.
- **R-Alt-15 — Remoto:** validar auth/revogação/rate limit e autoridade dos
  canais no transporte existente, inclusive cross-host e reconnect.
- **Estado incompatível/rollback:** ausência de backup legado no piloto das
  117 impede presumir reversibilidade. G2 não pode ser fechado por seed ou
  simples troca de binário.
- **Capacidade:** retain-all pode saturar; archive/compactação/backup não
  garantem redução de bytes. Sem purge ou quota conjunta por inferência.

## Maturity Levels

Todos os níveis preservam os mesmos gates de autoridade e estado.

| Nível | O que inclui | Quem usa |
|---|---|---|
| **Self-hosted personal** | F3.1 + F3.2 + F3.7 e gates aplicáveis | Operador solo, host/NAS local |
| **Power-user self-hosted** | + F3.3 + F3.5, incluindo túnel SSH | Operador técnico, VPS |
| **Compartilhamento de catálogo** | + escopo ratificado F3.4 + F3.6 | Um operador por instalação, distribuição pública |

## Out of Scope (Não F3)

- Multi-tenancy e cloud control plane.
- Marketplace com pagamentos e skills runtime privacy tiers.
- Cross-machine session migration e web push notifications.
- Daemon/bridge paralelos para a autoridade do agente e dependência
  obrigatória de Docker MCP Gateway. O executor host restrito de F3.D é
  helper de infraestrutura, sujeito à sua ADR; não substitui `opencode serve`.
- Migração automática de Journal/Heartbeat v1 ou grafos experimentais locais.
- Retomada da migração/Gateway F5 ou indexação geral de arquivos do Marco B
  sem plano/aceite próprios; épicos não aceitos do rascunho Skills Navigator.
- Purge físico Journal, TTL/GC implícito, fórmula de importance/decay ou
  limiar automático de grau positivo sem nova decisão.
- Validação Memory em Docker com volume antes da primeira estável (ADR 0022).

## Histórico desta revisão

| Data | Escopo | Resultado |
|---|---|---|
| 2026-10-17 | Auditoria do plano contra todas as decisões 0001–0030 e variantes 0004 | Precedência rastreada; installer, serviço, release, skills/MCP, remoto, operações e DoD alinhados. F3.0/F3A/F3B preservados sem novo aceite. R13.2/R13.4 reconhecidos como decididos pela ADR 0030. Propostas de distribuição explicitadas sem ratificação presumida. |
| 2026-10-17 | Revisão contra os 50 documentos em `plans/closed/` | Base entregue e fechamentos residuais reconhecidos; repair de 115 notas incorporado sem fechar G2; aceites restantes detalhados com fontes; empacotamento de assets, SDK experimental, regressão da candidata/Bun e limites de planos históricos/draft explicitados. [Matriz completa](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md). Sem nova execução operacional. |
| 2026-10-17 | Inspeção do estado real do código | 23 achados C01–C23 com fontes; comandos/rotas/paths, seed/config/assets, upgrade/CI, backup/audit e drivers corrigidos no plano. Lacunas MCP e retenção Journal permanecem como trabalho obrigatório de conformidade. [Relatório](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md). Sem execução de testes/runtime nem alteração de código. |
| 2026-10-19 | Reestruturação da Fase 3 conforme guia PBLabs | Plano reescrito em quatro subfases alinhadas aos quatro objetivos do [guia PBLabs](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md): **F3.A** (projeto independente + Dockerização), **F3.B** (IaC + Docker Hub), **F3.C** (instalação/atualização), **F3.D** (MCP App Store). F3.1–F3.7 originais renomeados como continuidades; F3.8, F3.0, F3A e F3B preservados. Lacunas C01–C23 redistribuídas pelas subfases; CI/upgrade (C02/C21), seed/assets (C03–C05) e config global (C06/C07) entram em F3.A; MCP `env`/snapshots (C08/C09) e Journal retenção (C10/C11) permanecem como trabalho de conformidade. Sequência de execução reescrita em quatro ondas. Sem execução de build/runtime. |
| 2026-10-19 | Incorporação da revisão de execução | Removido o ciclo de gates; F3.A/F3.B fecham com candidatas e a estável espera o aceite global. Gates herdados renomeados G-R7/G-R15, com âncoras antigas preservadas. Contrato proposto de HOME persistente, XDG, mounts e UID/GID alinhado aos smokes instalados. Origem de build pelo gitlink até F3.8 explicitada; imagem runtime dispensa checkout. CI publica `release-manifest.json`; installer grava `deployment.lock` local após validação. Scripts/workflows têm dono por subfase/repositório. Broker v2 integra o Native MCP Manager com inventário único e executor restrito sujeito a ADR. Nenhum aceite operacional fechado; sem execução de build/runtime. |

## References

- [Guia PBLabs — IaC aberta com Docker Hub](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md)
  — insumo da reestruturação F3.A–F3.D.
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
  — aceites pós-install G-R7/G-R15.
- Upstream local `source/opencode/install` e ferramentas de build — fontes
  de reuso, sem presumir publicação/compatibilidade Positronic.
