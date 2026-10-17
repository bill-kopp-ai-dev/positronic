# Plano F3 — Installer, Release, Marketplace, Remote Clients

- **Status:** distribuição/operacionalização pendentes; inspeção do código identificou lacunas de empacotamento, configuração, privacidade MCP e retenção Journal
- **Date:** 2026-09-18
- **Revisão:** 2026-10-17 — decisões, 50 documentos arquivados e código do fork `83ac953e4599944b195feb43cb4f57d80467eb8f` confrontados; aceites F3.0/F3A/F3B preservados
- **Phase:** F3
- **Depends:** implementação F2/F4 e follow-ups disponíveis; aceites operacionais herdados e gates de produção ainda condicionam o release

## Goal

Transformar `alternative-positronic` em produto self-hosted distribuível para
um operador por instalação: instalação headless, serviço opcional, release
verificável, acesso remoto e distribuição de skills/MCPs compatíveis com os
contratos atuais.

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

- **Self-hosted, um operador:** binário headless e launcher com assets versionados.
  Docker Engine/CLI é requisito dos MCPs em containers; provider/modelo é
  requisito dos fluxos LLM. A instalação básica não promete eliminar essas
  dependências opcionais nem instala/configura Docker ou editor automaticamente.
- **Serviço opcional:** `systemd --user` supervisiona o servidor em Linux.
  Suporte a binário macOS não implica unit systemd ou serviço macOS já aceito.
- **Proveniência:** assinatura, checksums e SBOM fazem parte da proposta de
  release; publicação e verificação reais continuam pendentes.
- **Opt-in:** distribuir templates não habilita MCP, Heartbeat, Dream, recall,
  Journal OKF, `journalize-dream` ou tarefas de manutenção.
- **Preservação:** seed somente de ausentes; update não migra nem reinicializa
  estado incompatível. Backup/restore tem aceite próprio.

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
| [Projetos](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md), [clone](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md), [delete](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) e [residual R1/R2/R3′](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) | Persistência e seleção por sessão, `projects orphans`, clone/analyze com paridade HTTP e confinamento, delete, scaffold/Git/bootstrap | Empacotar e exercer com a candidata; F3A mantém aceite pós-install |
| [Skills F4](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md), [renomeação](./closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md), [visual](./closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md), [issue 0011](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | Gestão/service/CLI/HTTP/TUI, staging, confirmação global, editor, visual e separação skills/comandos; aprovação global/local já exercitada | Distribuição/marketplace e regressão da candidata; R12 é avaliação da workflow skill |
| [Goal Workshop](./closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) | Oito épicos e hotfixes HTTP create/edit, CLI e fallback; lifecycle por sessão | Preservar UX/contrato e validar instalação; sem nova implementação de Workshop |
| [Schedule Workshop](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md), [preapproval](./closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md), [remoção do wizard](./closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Edição de prompt/histórico, grants por run e painel somente leitura; criação/grants mutantes retirados da TUI | F3.0.2: um ensaio integrado A/B; não reintroduzir `n create`/`a authorize` |
| [Heartbeat global](./closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md) | GH0–GH6, definição v2, sessão interna, CLI/HTTP/TUI e presets; disparo/restart em HOME temporário | Preservar opt-in, testar serviço instalado e limites cross-host |
| [Memory global](./closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md) e [UX](./closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md) | MG0–MG6, Graphify/SQLite, fontes/autorização, Dream/recall, Navigator global, create vazio e UX | Compatibilidade/smoke da candidata, remoto real e F3.0.4; Marco B de arquivos gerais é separado |
| [Journal](./closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md), [J-16](./closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md), [recovery](./closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | J-1–J-21 técnicos, autoridade OKF, outbox/worker/reautorização, tarefas privadas, Navigator/saúde e atualização `pending → synced` | Composição integrada F3.0.3, G2/F3.0.5 e recuperação integral; não recriar outbox/worker |
| [Categorias Journal/R14](./closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | Menu `m`/`MOVE`, Restore-first, seis mutações em fixture, cobertura adversarial e regressão TUI completa aceitos | Distribuir e preservar os fluxos; R14 não retorna ao backlog |
| [Repair da importação](./closed/POSITRONIC_JOURNAL_IMPORT_MEMORY_REPAIR_PLAN.md) | 115 revisões publicadas/synced em 16/10; duas fontes suprimidas e documentos canônicos preservados | G2 continua aberto: esse resultado local não demonstra backup legado/rollback nem o estado atual |
| [MCP v2](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md), [transições](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md), [editor](./closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) | Broker/administração v2, configuração guiada, preview/apply/recovery/refreshKey e quatro servidores chamados em smoke v2 | F3.0.1: fixture CI e percurso completo pela TUI real; catálogo público continua proposta |
| [HOME](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md), [Harness funcional](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) e [visual](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_VISUAL_REFACTOR_PLAN.md) | Identidade/contexto, editor CAS/snapshots, leitura/busca e smoke em processos loopback separados | F3B com launcher instalado e TUI cross-host; não reimplementar Harness |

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
| C12/C13 | Smoke Memory/Dream tem contrato antigo; driver Percival está dentro do fork; driver pós-install F3B ainda não existe | Atualizar fixture, corrigir paths/cwd e criar driver F3B como entrega |
| C14–C16 | Rotas/comandos e parte do refactor Skills já existem; bootstrap-only só orienta o operador | Publicar nomes reais e distinguir CLI headless de fluxo conversacional |
| C17/C18/C23 | Export/import upstream são de sessão; backup Journal é de legado; repair escreve auditoria até em dry-run; logs têm dois destinos | Implementar doctor/backup integral com escopo explícito e leitura realmente sem efeitos |
| C21 | CI sanity absorve falhas de format/lint/typecheck e não inicializa submódulo explicitamente; checks da raiz são informativos | Construir gates de release com gitlink fixo e falhas propagadas |

As correções de runtime identificadas são trabalho restante da candidata;
esta revisão altera o plano. Os ADRs não são relaxados para acomodar C08/C10.
As marcas de implementação anterior significam presença de mecanismos, sem
certificar conformidade integral nesses pontos.

## Entregas F3

### F3.1 — Installer

**Estado documental:** não há instalador Positronic distribuível aceito.
URLs, nomes de pacotes e comandos de instalação/update/doctor são propostas,
não interfaces já publicadas. Fechar nome público, canal e arquitetura de
empacotamento antes de divulgar exemplos executáveis. Os ADRs usam `opencode`
e `positronic`; não pressupor um binário `alternative-positronic` entregue.

**Base verificada:** `packages/opencode/package.json` expõe somente o binário
`opencode`; `positronic-dev.sh` é wrapper de checkout/Bun. Ele prepara raízes,
XDG, policy e skills, mas não copia AGENTS/SOUL/USER nem cria `identity/versions`.
O seed global de identidade abaixo continua sendo entrega F3.1 (C03).

- Adaptar o installer/build upstream para a release Positronic, com validação
  de plataforma, arquitetura, checksum e assinatura antes da execução.
  Candidatos: linux-x64, linux-arm64, darwin-arm64 e darwin-x64; suporte depende
  de artefato e smoke próprios. npm/Homebrew/AUR são canais a definir.
- Resolver PATH e instalar binário, launcher, configuração e templates da
  mesma release, sem depender de um checkout de desenvolvimento.
- Resolver HOME do usuário alvo explicitamente; no fluxo normal usar o usuário
  corrente, e no fluxo privilegiado resolver a conta/uid/gid do alvo sem
  semear o HOME de root por acidente. Em fixtures, aceitar HOME temporário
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
- [F3A](#f3a--f3-acceptance-gate-do-resolver-padrão-project-antigo-r7) e
  [F3B](#f3b--f3-acceptance-gate-do-agente-global-agent-antigo-r15) exigem
  installer candidato, binário instalado, data/SHA e HOME real autorizado.
  Smokes temporários não fecham esses gates. Registrar artefatos/cleanup e
  preservar projetos, identidade e estado preexistentes.

### F3.2 — Boot integration (headless mode)

**Estado:** unit/start/stop/status do produto ainda sem aceite de distribuição.

- Unit `systemd --user` opcional em `$HOME/.config/systemd/user/`, com
  `ExecStart` usando o launcher instalado e `opencode serve` existente,
  configuração/environment do usuário alvo e restart em falha.
- Start/stop/status devem delegar ao gerenciador de serviço. Nome da unit e
  sintaxe pública serão definidos com F3.1. O processo supervisionado é o
  servidor; não criar `positronicd`, fork de daemon, PID/socket próprios.
- Boot sem login exige documentar/verificar linger quando aplicável. Ativar
  serviço/boot é opção explícita do operador. macOS/ambientes sem systemd
  precisam de procedimento foreground documentado; serviço nativo é proposta.
- Endpoint/porta devem ser explícitos no deployment e refletir flags/config
  reais, sem assumir `POSITRONIC_OPENCODE_PORT` como leitor de runtime.
- Logs compatíveis com journald e diagnósticos sanitizados. Reinício conserva
  claims, operações e checkpoints, sem reinjetar Heartbeat admitido ou repetir
  efeito ambíguo de schedule. Iniciar serviço não concede grants nem opt-ins.

### F3.3 — Release pipeline

**Estado:** CI/build upstream não comprova release Positronic publicada.

O build atual produz `bin/opencode`, define `OPENCODE_VERSION`/`OPENCODE_CHANNEL`
e publica tags `vX.Y.Z`; a versão do package é `1.18.31`, enquanto a raiz
Positronic informa `0.1.0` e a execução de fonte usa `InstallationVersion=local`.
O workflow upstream restringe jobs a `anomalyco/opencode`. F3 precisa definir
versão/canal/artefatos Positronic no build, sem inferi-los do rebranding visual
ou de um desses números isoladamente (C22).

- Proposta: SemVer, tags `positronic-vX.Y.Z`, workflow de release, artefatos
  por plataforma, checksums, assinatura verificável e SBOM. Registrar SHA do
  superprojeto e gitlink exato de `source/opencode`; build não usa branch
  flutuante nem dispara sync upstream automático (ADR 0001).
- Publicar binários, launcher, templates e configuração como conjunto
  compatível. Canary exige opt-in; URLs, registry,
  identidade de assinatura e mecanismo de self-update permanecem a definir.
- Tratar `opencode upgrade [target]` e a atualização automática já presentes:
  consultam/instalam OpenCode upstream, inclusive `opencode-ai` e
  `anomalyco/opencode`. Redirecionar para distribuição Positronic ou recusar
  esses caminhos antes do release. `autoupdate: false` ou
  `OPENCODE_DISABLE_AUTOUPDATE` contém o caminho automático, sem bloquear o
  comando explícito; tratar ambos é critério de aceite (C02).
- Preparar checkout com submódulos e gitlink exato, e propagar falhas dos
  comandos reais. O `check.yml` atual não inicializa submódulo explicitamente
  e absorve erros de format/lint/typecheck com `|| echo`; scripts de checks
  na raiz só imprimem mensagens. Nenhum desses caminhos comprova validação
  de release. Executar gates no cwd do fork/package e sem fallback que
  transforme falha em sucesso (C21).
- Update faz preflight de schema/configuração e gates; incompatibilidade não
  dispara conversão, reset, importação ou exclusão. Para Journal legado,
  documentar permanência na release anterior até o corte G2 autorizado.
- Validar assinatura/checksum também no consumo. Documentar rollback com
  estado compatível e backup verificável; trocar binário não desfaz seed,
  notas novas, outbox ou schemas. Preservar exit codes da CLI empacotada.
- Fixar a versão de Bun pelo manifesto/lockfile da revisão de build. A
  regressão subprocesso de exit codes já foi entregue em R8; o novo aceite
  verifica o executável/launcher empacotado. Não exigir um novo formatter.
- Se mudar contrato HTTP, regenerar pelo fluxo oficial também o SDK JS
  experimental consumido pelas TUIs. Os planos Harness/Memory registram
  `packages/client` sem diff mesmo quando `packages/sdk/js/src/v2/gen`
  mudou; executar apenas o primeiro gerador não comprova esses consumidores.

### F3.4 — Marketplace / Registry

**Estado:** distribuição pública ainda é proposta F3. O formato, os canais,
nomes e metas quantitativas não foram ratificados pelos ADRs. Os contratos
abaixo limitam qualquer implementação futura.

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

Catálogo OCI Positronic, reuso do Docker Catalog, imagens oficiais próprias,
trust labels e números mínimos de itens são decisões de distribuição em
aberto. Não exigir o catálogo F5 arquivado como gate do broker local. Uma
proposta futura deve fixar formato, versão/digest, origem verificável,
assinatura e revisão do operador antes de entrar no DoD obrigatório.

As hipóteses de migrador `skills/ → global-skills/`, flag experimental e
abertura de sessão por CLI/TUI no plano antigo de renomeação são planos B ou
escopos diferidos, sem entrega/necessidade ratificada para F3. Preservar leitura
legada e seed de ausentes. Da mesma forma, o migrador MCP v1 foi removido após
a reinstalação limpa; referências a `mcp server migrate` no preflight F5 são
históricas e não devem ser distribuídas como procedimento de upgrade.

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

**Distribuição e instalação:**

- [ ] Nome/comandos/canais e matriz de plataformas definidos; binários,
      launcher, configuração e templates publicados da mesma revisão.
- [ ] Installer validado em Arch/Omarchy, Ubuntu LTS e plataformas macOS
      declaradas suportadas, com execução headless e sem checkout dev.
      A validação Memory em Docker com volume fica após a primeira estável
      (ADR 0022); não é gate desta release.
- [ ] Seed 0700/0600 e ownership corretos; reexecução preserva arquivos,
      symlinks e personalizações, com diagnóstico de seed incompleto.
- [ ] Identidade global semeada e assets carregados fora do checkout;
      configuração efetivamente lida por `getGlobalStrict` contém os valores
      pretendidos, sem depender de campos JSON sem leitor (C03–C07).
- [ ] Paths/HOME/overrides/XDG e projeto default sem `Projects/Projects`
      confirmados em HOME temporário; sem migração/importação automática.
- [ ] Projetos usam templates/override e flags existentes de bootstrap/Git;
      diretório preexistente é recusado. `/project-create` exercitado com a
      skill aprovada `project-bootstrap`, sem recriar comando por discovery.
      Assets `.gitignore`/`AGENTS.template.md` e conteúdo embarcado seguem a
      mesma revisão; Git não cria commit inicial sem opt-in.
- [ ] F3A registrado com data/SHA do installer candidato, binário instalado,
      HOME real autorizado, discovery e cleanup restrito à cápsula de fixture.
- [ ] F3B registrado com data/SHA, 10 pontos de aceite e preservação do HOME.
- [ ] Contexto global e por sessão V1/V2, hot reload de identidade, seleção
      concorrente/worktree/clone e provider Journal autorizado demonstrados
      pós-install, sem inferir grants da seleção de projeto.
- [ ] Launcher/CLI empacotados preservam códigos específicos: ação global
      recusada 4, validação explícita 2 e fallback 1 (ADR 0029).
- [ ] Unit systemd user, foreground e start/stop/status documentados e
      exercitados; restart não repete turnos/efeitos ambíguos.
- [ ] CI por tag publica artefatos, checksums, assinatura e SBOM; consumo
      verifica proveniência; versão registra superprojeto/gitlink fixos.
- [ ] Upgrade explícito e automático usam a distribuição Positronic ou ficam
      bloqueados; nenhum caminho substitui a candidata por OpenCode upstream.
      CI inicializa o gitlink fixo e propaga falhas dos gates reais (C02/C21).
- [ ] Driver Memory/Dream atualizado para contratos globais v3 e flags atuais
      antes da repetição com a versão Bun fixada pela candidata, superando
      também o incidente Bun 1.4.2 de MG6 (C12); comando, versão,
      SHA e resultado registrados. Regressões atuais não recebem dispensa
      baseada nas falhas Schedule já corrigidas em Harness/R10/R14.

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

- [ ] Escopo de F3.4 ratificado antes de assumir catálogo público, imagens
      oficiais ou metas numéricas como obrigação. Distribuição mantém
      staging/aprovação de skills e broker MCP v2 desativado na instalação.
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

### F3A — F3 Acceptance Gate do resolver padrão (`project.*`, antigo R7)

Este aceite integra o DoD do installer F3. Sua execução depende de uma
versão candidata do installer Positronic e ocorre antes de declarar F3
concluída. Complementa os contratos de paths/projetos da seção F3.1.

**Contrato de F3.1:** usar o HOME do alvo e o resolver compartilhado, sem
overrides no smoke default. Nome exclusivo, binário instalado, registro de
artefatos e cleanup sem alterar projetos preexistentes.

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

### F3B — F3 Acceptance Gate do agente global (`agent.*`, antigo R15)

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
  Caminho proposto: `source/opencode/packages/opencode/scripts/global-agent-home-post-install.ts`,
  executável pelo package `opencode`. Esse arquivo ainda não existe no
  snapshot auditado; não há comando de execução pronto para reutilizar (C13).
- HOME real do usuário alvo acessível para o smoke; registrar antes da
  execução os arquivos e revisões que precisam permanecer intactos.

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

1. Preparar F3.0 em fixtures e especificar empacotamento/canais; gates humanos
   permanecem condicionados aos recursos/autorizações descritos. Reusar a base
   entregue e os drivers existentes; não executar o roadmap histórico novamente.
2. Entregar installer candidato F3.1 e serviço F3.2; executar smokes isolados
   e depois F3A/F3B com os alvos autorizados.
3. Fechar aceites operacionais e recuperação necessários ao escopo de produção;
   corrigir as lacunas de código aplicáveis e atualizar o driver Memory/Dream
   para contratos globais antes de validar a candidata com Bun fixado.
   Publicar pelo pipeline F3.3 com evidência dos gates pertinentes.
4. Entregar cliente/site/operação e o escopo de ecossistema ratificado.

A ordem não autoriza operação em HOME real nem efeitos externos. Permanecem
em aberto: nome/canais/domínio públicos; matriz definitiva de suporte;
identidade de assinatura/update; formato e metas do marketplace; escopo de
paridade Web/PWA e serviço macOS. As antigas cotas de cinco skills e três MCPs,
publicação obrigatória de catálogo OCI e nomes npm/Homebrew/AUR são propostas,
sem decisão ratificada. Resolver essas escolhas no planejamento de execução;
não substituir os contratos vigentes por conveniência do installer.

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
- Daemon/bridge paralelos e dependência obrigatória de Docker MCP Gateway.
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

## References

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
  — aceites pós-install F3A/F3B.
- Upstream local `source/opencode/install` e ferramentas de build — fontes
  de reuso, sem presumir publicação/compatibilidade Positronic.
