# Plano F5.0 — Release, IaC, Instalação, Operação, Remoto e Documentação

> **Superado para planejamento ativo:** este plano pressupõe agente OCI/Compose. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) adota agente nativo; consulte o plano ativo correspondente no diretório pai. Evidências e requisitos de MCP/Percival permanecem históricos ou sujeitos a reavaliação, sem mudança de infraestrutura.


> **Decisão de runtime de 2026-11-09:** a [ADR 0055](../../decisions/0055-trusted-host-docker-access.md)
> substitui as exigências deste plano de executor Docker exclusivo e ausência
> de socket irrestrito no agente. Bill aceitou CLI/Buildx/Compose na imagem e
> acesso administrativo ao Engine do host. A implementação segue o
> [plano de refatoração](../closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md), sem
> encerrar F5.0 ou autorizar instalação nesta rodada documental. Inventário MCP,
> proteção de dados, VCS host e demais contratos não conflitantes permanecem;
> a ponte atual só será retirada após migração qualificada dos consumidores.

> Atualização de 2026-11-02: a remediação corrente e suas decisões/evidências
> são mantidas no [Stage-2 S2-AP](../closed/2026-10-27-stage-2-remediation-plan.md).
> Docker Hub foi adiado; supervisor separado não bloqueia esta fase. Os aceites
> históricos deste documento não qualificam o novo artefato nem autorizam deploy
> ou reboot. N2 e demais operações nativas mantêm seu escopo próprio.


- **Status:** plano ativo de release/IaC/instalação/operação do Positronic; revisão 2026-10-21 alinhada à estratégia PBLabs reformulada (`positronic-bean-IaC`)
- **Date:** 2026-10-19
- **Revisão:** 2026-10-21 — revisão conjunta F4.0/F5.0/F6.0: G-4.0-B explícito, boot de sistema incorporado de F4.0, build/release/Compose compatíveis com o runtime e numeração reconciliada; nenhum aceite fechado
- **Phase:** F5.0
- **Ambiente de execução (revisão 2026-10-25):** CI, fixtures e hosts locais. Provisionamento, deploy e testes do agente em VPS estão excluídos das atividades e dos aceites desta fase. As provas cross-host de F5.F6 usam hosts na rede local; nenhuma entrega depende de VPS.
- **Depends:** runtime/build de F3.A e F3.8 para preparação/publicação candidata; aceites F3.0 para promoção estável. G-4.0-B de [F4.0](../closed/POSITRONIC_F4_0_EXECUTION_PLAN.md) (arquivada em 22/10/2026) foi satisfeito com o bridge nativo `positronic-broker-native.service`, antes do aceite de F5.F4/G-R7/G-R15. Preparação de F5.F2/F5.F3 pode avançar; ADRs vigentes. F6.0 não é pré-requisito de F5.0
- **Insumo principal:** [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](../../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) — guia aprovado em 19/10/2026 e mantido em [`/home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md), complementado por [`PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md), [`iac-docker-first-strategy_v2.0_dockerhub.md`](file:///home/bill/Downloads/positronic-bean-IaC/iac-docker-first-strategy_v2.0_dockerhub.md) e [`stack_v0.3_dockerhub.md`](file:///home/bill/Downloads/positronic-bean-IaC/stack_v0.3_dockerhub.md) — fixam Docker Hub como registry público principal, GitHub como fonte de curadoria/IaC, três modalidades de entrega (Público / Premium / Custom), Native MCP Manager + Trusted Docker executor como única superfície para MCPs, e o contrato MCP App (`server.json` + `positronic.app.yaml` + `catalog.yaml`/`catalog.json`/`app.json`). F5.0 é a tradução operacional dessa estratégia para o escopo **Positronic**, depois que F3 entrega a imagem dockerizada e os contratos de paths/HOME.

## Goal

Distribuir, instalar, atualizar, operar e documentar o Positronic dentro do
**Serviço Público (P0)** do canal aberto da PBLabs, com:

1. um **pipeline de release** próprio (SemVer, candidato verificado, manifesto rastreável) que publica a imagem OCI construída em F3.A no Docker Hub;
2. uma **IaC aberta** versionada na organização PBLabs — o repositório público proposto pelo guia v1.0 chama-se `pblabs-iac` (foco multi-produto: Percival + Positronic); para a entrega exclusiva de Positronic, F5.F2 utiliza o repositório `positronic-iac` como **fork/derivação** e o declara como `positronic-iac` até homologação do nome público. A estrutura de Compose, scripts, schemas e CI é a mesma do `pblabs-iac`, sem copiar o código dos agentes;
3. um **sistema de instalação/atualização** auditável em host Linux limpo, baseado em Docker Compose + scripts, com `deployment.lock` atômico, exclusão mútua entre deploy/update/recover e exit codes específicos (ADR 0029);
4. **operação** read-only de doctor, backup/restore integral e audit com rotação/retenção;
5. **remoto** (TUI cross-host, `attach`, bearer) e **site de documentação** público.

Limites do canal público (P0) reafirmados pela
[`PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md):
**sem backend próprio**, **sem cobrança**, **sem autenticação comercial**,
**sem dependência obrigatória do Docker MCP Catalog nem de Cloudflare Pages**;
**GitHub Pages permanece opcional** para servir `catalog.json`/`app.json`
por HTTPS estável (escopo F6.0); o **`positronic-mcp-index` é o catálogo
oficial de referência** quando F6.0 estiver ativo.

A F5.0 **não cria `positronicd` nem daemon próprio**: o lifecycle canônico
do **core** é o Compose/Docker daemon, integrado ao boot Linux por unit
de sistema provada em F4.0. Ativação do boot é opt-in.
A autoridade do produto continua sendo `opencode serve` (ADR 0003); F5.0 só
opera em torno dela. O **lifecycle dos MCPs** (escopo F6.0) é de
responsabilidade exclusiva do **Native MCP Manager + Trusted Docker executor
(superfície semanticamente limitada)**, sem `docker.sock` irrestrito no LLM.

Esta é a nova fase F5.0 de distribuição; o refactor histórico “Skills F4”
já entregue permanece como evidência arquivada. F3 entrega um build local
independente de installer; F5.0 publica/reconstrói a candidata a partir da
origem fixada e repete os aceites afetados por suas correções.

Esta revisão é documental. Resultados de testes/smokes citados são históricos; os
relatórios e snapshots remanescentes em
[`reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md`](../../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
e [`reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md`](../../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
permanecem como evidência. Os achados C01–C23 descrevem o snapshot de 17/10; não representam
necessariamente o monorepo atual. Esta revisão confere os contratos de
Compose/entrypoint/build e os planos, sem executar runtime ou fechar gates.

## Precedência das decisões e resultado da auditoria

Aplicam-se as revisões normativas de cada ADR e as substituições explícitas,
conforme matriz em
[`POSITRONIC_F3_EXECUTION_PLAN.md`](../closed/POSITRONIC_F3_EXECUTION_PLAN.md#precedência-das-decisões-e-resultado-da-auditoria).
Os pontos com impacto específico em F5.0:

| Decisão | Contrato vigente e impacto em F5.0 |
|---|---|
| [0001](../../decisions/0001-fork-strategy.md) | Release não agenda rebase nem confunde artefato upstream com Positronic; após F3.8, a origem é o commit do monorepo, base upstream e catálogo de patches. Gitlink só identifica builds históricos. |
| [0003](../../decisions/0003-server-mode.md) | `opencode serve` é a autoridade. F5.0 não cria `positronicd`/fork de daemon/PID/socket próprios. |
| [0004-ter](../../decisions/0004-ter-mcp-local-broker.md) | Broker Positronic local permanece **autoridade local dos MCPs instalados**; o Native MCP Manager (F6.0) integra esse broker; `capabilities.lock` é reconciliável com o estado do broker, sem secrets nem tokens de registry. |
| [0011](../../decisions/0011-policy-hierarchy.md) | Audit append-only sem payloads/segredos; rotação/retenção do audit é entrega de F5.F5. |
| [0017](../../decisions/0017-global-agent-runtime.md) | Harness mutável exige `LocalOperator` in-process; HTTP/bearer/localhost não o concedem. Cross-host e rate limit precisam de validação. |
| [0021](../../decisions/0021-memory-dream-runtime.md), [0022](../../decisions/0022-global-memory-evidence.md) | Graphify default local e SQLite explícito, sem failover. Backup/restore integral preserva o backend/schema em uso. |
| [0028](../../decisions/0028-journal-operational-contract.md), [0030](../../decisions/0030-journal-retention-and-purge-policy.md) | Retenção indefinida; restore não migra; `purge` continua rejeitado. Doctor/backup tratam storage por domínio. |
| [0029](../../decisions/0029-process-exitcode-preservation.md) | Launcher/installer/CLI/scripts preservam exit code específico não-zero; sem tabela global de reasons. |
| [0046](../../decisions/0046-mcp-execution-ownership.md) | Lifecycle MCP com ownership/CID no host atual; F5.0 apenas garante a integração OCI do core e referencia o executor **host-bound**; **não** generaliza para OCI sem decisão de F6.3. |

Notas adicionais da reformulação PBLabs (positronic-bean-IaC) impactando F5.0:

- **Docker Hub** é o **registry oficial principal** das imagens públicas PBLabs (agentes e MCPs); GHCR/Cloudflare Pages não são obrigatórios. Pull anônimo por tag+digest é o teste mínimo de publicação.
- **Dois ciclos distintos** — `core` (Compose + `deployment.lock`) e `MCPs` (`capabilities.lock`) — sem overlap. WUD é opcional, restrito ao **core**, nunca ao `Native MCP Manager`.
- **Trusted Docker executor** (Positronic + Percival) — `install/instantiate/start/stop/update/remove/inspect/list/open_stdio/close_stdio` — é a **única superfície** para MCPs; nenhum socket Docker irrestrito no LLM.
- **Contrato MCP App** (`server.json` padrão MCP + extensão PBLabs `positronic.app.yaml` + `catalog.yaml`/`catalog.json`/`app.json`) define identidade, runtime, compatibilidade, permissões e proveniência. F6.0 adota como contrato de catálogo.

## Filosofia e limites de distribuição

Esta seção é a continuação operacional da Filosofia registrada em F3 e
reafirmada pela reformulação PBLabs (`positronic-bean-IaC`). As decisões
ainda pendentes no guia (namespace real Docker Hub, organização GitHub
efetiva, entrypoints/paths definitivos, transporte MCP em container,
ADR do Trusted Docker executor, contrato MCP App definitivos)
**permanecem pendentes até homologação**; placeholders `<NAMESPACE>`
permanecem válidos como tal e não devem ser tratados como URL real.

- **Docker-first:** Positronic é distribuído como **imagem OCI oficial**
  publicada no **Docker Hub**, com tag SemVer e digest `sha256` verificável.
  O código-fonte no GitHub é fonte de build, não artefato de produção.
  A instalação no host local consome a imagem publicada por digest.
- **Dois ciclos, dois locks:** o **core** (Positronic + serviços de
  infraestrutura) vive em Docker Compose e seu estado é `deployment.lock`;
  os **MCPs** vivem sob o **Native MCP Manager** e seu estado é
  `capabilities.lock`. Os dois ciclos **não disputam ownership**: WUD é
  opcional e restrito ao **core**, nunca aos MCPs. O `positronicd` próprio
  continua proibido (ADR 0003).
- **Fronteira de privilégio Docker:** o `Native MCP Manager` é a única
  superfície de produto para MCPs; as operações Docker
  (`install/instantiate/start/stop/update/remove/inspect/list/open_stdio/
  close_stdio`) passam por um **Trusted Docker executor** autenticado,
  semanticamente limitado e auditável. `docker.sock` **não** é exposto
  ao container do agente nem ao LLM. A escolha concreta do executor é
  um **gap de engenharia P0** resolvido por ADR em F6.3. **Não** generalizar
  essa fronteira do host (ADR 0046) para OCI sem decisão explícita de F6.3.
- **Self-hosted, um operador:** uma instalação Positronic é single-tenant
  por host, ainda que multiusuário/multiprojeto dentro dela.
- **Proveniência:** checksums, SBOM, provenance e `release-manifest.json`
  são entregas do CI de F5.F2; assinatura/cosign e sua verificação no
  consumo dependem da estratégia ainda aberta. Não anunciar assinatura
  verificada enquanto ela não estiver implementada e exercitada.
- **Três modalidades (PBLabs):** F5.0 cobre apenas o **Serviço Público
  (P0)** — Docker Hub + GitHub + GitHub Pages opcional para `catalog.json`
  em F6.0. Premium (P1, GCP/Cloud Run/Firestore/Artifact Registry) e Custom
  (P2, segregado por contrato) **não** pertencem ao escopo desta fase.
- **Opt-in:** distribuir templates/imagens não habilita MCP, Heartbeat,
  Dream, recall, Journal OKF, `journalize-dream` ou tarefas de manutenção.
- **Preservação:** instalação/atualização por digest; o upgrade não migra
  nem reinicializa estado incompatível. Backup/restore tem aceite próprio e
  não depende do installer.
- **systemd × Docker:** F5.F3 incorpora a unit de sistema validada em F4.0
  para integrar `docker compose up -d` ao boot Linux, com Docker Engine
  local de sistema. O Docker supervisiona o container; a unit só integra
  boot/start/stop. Não há daemon Positronic próprio.
- **Single-tenant × multihost:** a fase cobre single-host. Remoto (F5.F6)
  conecta clientes ao mesmo host; não é replicação/migração entre hosts.
- **Sem backend próprio, sem cobrança, sem autenticação comercial** no
  canal público. Pull rate limit do Docker Hub tratado com retry/backoff
  e cache local; fallback de registry é decisão futura, não promessa.

**Suporte por capability:** F5.0 instala o core sem socket Docker no agente.
Administração/configuração MCP preservam os gates existentes, mas invocação
MCP pelo core containerizado depende do executor de F6.0; o smoke em host
F3.0.1 não certifica esse transporte. Doctor e documentação informam essa
indisponibilidade sem desabilitar o restante do core.
Memory/Docker com volume mantém o aceite pós-primeira-estável da ADR 0022:
F5.0 não anuncia essa combinação como homologada com base nos smokes nativos.
Backup/restore de Memory é validado por domínio em fixture nativa/offline;
o aceite de runtime com volume é separado. Se a primeira estável exigir
essa paridade, revisar a decisão e o gate antes de implementar/validar,
sem inferir autorização desta divisão documental.

## Reuso e pré-requisitos existentes

| Componente | Fonte disponível | Trabalho de F5.0 |
|---|---|---|
| Installer/build | `install` e build Bun upstream | Adaptar empacotamento, URLs, templates e launcher; publicar artefatos Positronic |
| Templates/projetos | `positronic/share/templates/{identity,project,global-skills}` e `@positronic/projects` | Empacotar scaffold/Git init/bootstrap existentes e validar pós-install |
| Launcher | [`positronic-dev.sh`](../../../scripts/positronic-dev.sh) | Reusar resolução/isolar estado; launcher dev não substitui installer |
| Auth/harness/attach | `@positronic/global-agent`, servidor e `attach <url>` | Preservar autoridade; integrar bearer no cliente existente e comprovar cross-host |
| IaC aberta / `positronic-iac` | [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) §5–§7 + [`iac-docker-first-strategy_v2.0_dockerhub.md`](file:///home/bill/Downloads/positronic-bean-IaC/iac-docker-first-strategy_v2.0_dockerhub.md) | `positronic-iac` é **fork/derivação** do `pblabs-iac` proposta pelo guia público; F5.F2 mantém o nome enquanto a nomenclatura pública não é homologada. Estrutura adaptada ao escopo local: Compose, bootstrap, scripts, schemas, CI |
| MCP | [plano MCP](../closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) + contrato MCP App do [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) §9–§14 | Distribuir broker v2; [F5 Catalog/Gateway](../closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) é histórico; **F6.0 (MCP App Store aberta + Native MCP Manager + Trusted Docker executor)** é a fase ativa |
| Web/desktop/ACP/Slack | Superfícies upstream | Presença não comprova UX das capabilities Positronic |
| Marketplace/site/serviço | [`PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md) (Público / Premium / Custom) | F5.0 cobre apenas o **Serviço Público (P0)**; Premium/Custom são P1/P2 fora de escopo |

## Base entregue conforme os planos executados

Os 50 documentos de `closed/` incluem planos executados, relatórios, contratos
substituídos e propostas preservadas. Para status, usar o fechamento posterior
explícito; para contrato, aplicar os ADRs vigentes. A matriz completa da
[revisão](../../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md) registra
cada arquivo. F5.0 herda as entregas abaixo e valida sua distribuição.

| Área e origem | Já entregue | Trabalho restante em F5.0 |
|---|---|---|
| [F0](../closed/POSITRONIC_F0_EXECUTION_PLAN.md), [F1](../closed/POSITRONIC_F1_EXECUTION_PLAN.md), [F2](../closed/POSITRONIC_F2_EXECUTION_PLAN.md) | Scripts/CI sanity, capabilities, integração V2 de policy/contexto/goals/schedules e rebranding visual | Build/release próprios; não refazer bootstrap do fork nem integração V2 |
| [Projetos](../closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md), [clone](../closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md), [delete](../closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) e [residual R1/R2/R3′](../closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md) | Persistência e seleção por sessão, `projects orphans`, clone/analyze com paridade HTTP e confinamento, delete, scaffold/Git/bootstrap | Empacotar e exercer com a candidata; G-R7 mantém aceite pós-install |
| [Skills F4](../closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md), [renomeação](../closed/POSITRONIC_CAPABILITY_WORKSHOP_RENAMING_GLOBAL_LOCAL_SKILLS_PLAN.md), [visual](../closed/POSITRONIC_CAPABILITY_SKILL_WORKSHOP_VISUAL_REFACTOR_PLAN.md), [issue 0011](../closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | Gestão/service/CLI/HTTP/TUI, staging, confirmação global, editor, visual e separação skills/comandos; aprovação global/local já exercitada | Regressão/empacotamento local de skills; R12 é avaliação da workflow skill, sem marketplace público de skills |
| [Goal Workshop](../closed/POSITRONIC_CAPABILITY_GOAL_WORKSHOP_REFACTOR_PLAN.md) | Oito épicos e hotfixes HTTP create/edit, CLI e fallback; lifecycle por sessão | Preservar UX/contrato e validar instalação; sem nova implementação de Workshop |
| [Schedule Workshop](../closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md), [preapproval](../closed/POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md), [remoção do wizard](../closed/POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL_PLAN.md) | Edição de prompt/histórico, grants por run e painel somente leitura; criação/grants mutantes retirados da TUI | F3.0.2: um ensaio integrado A/B; não reintroduzir `n create`/`a authorize` |
| [Heartbeat global](../closed/POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md) | GH0–GH6, definição v2, sessão interna, CLI/HTTP/TUI e presets; disparo/restart em HOME temporário | Preservar opt-in, testar serviço instalado e limites cross-host |
| [Memory global](../closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md) e [UX](../closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md) | MG0–MG6, Graphify/SQLite, fontes/autorização, Dream/recall, Navigator global, create vazio e UX | Compatibilidade/smoke da candidata, remoto real e F3.0.4; Marco B de arquivos gerais é separado |
| [Journal](../closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md), [J-16](../closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md), [recovery](../closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md) | J-1–J-21 técnicos, autoridade OKF, outbox/worker/reautorização, tarefas privadas, Navigator/saúde e atualização `pending → synced` | Composição integrada F3.0.3, G2/F3.0.5 e recuperação integral; não recriar outbox/worker |
| [Categorias Journal/R14](../closed/POSITRONIC_CAPABILITY_JOURNAL_NAVIGATOR_CATEGORY_MOVE_PLAN.md) | Menu `m`/`MOVE`, Restore-first, seis mutações em fixture, cobertura adversarial e regressão TUI completa aceitos | Distribuir e preservar os fluxos; R14 não retorna ao backlog |
| [Repair da importação](../closed/POSITRONIC_JOURNAL_IMPORT_MEMORY_REPAIR_PLAN.md) | 115 revisões publicadas/synced em 16/10; duas fontes suprimidas e documentos canônicos preservados | G2 continua aberto: esse resultado local não demonstra backup legado/rollback nem o estado atual |
| [MCP v2](../closed/POSITRONIC_CAPABILITY_MCP_PLAN.md), [transições](../closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md), [editor](../closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) | Broker/administração v2, configuração guiada, preview/apply/recovery/refreshKey e quatro servidores chamados em smoke v2 | F3.0.1: fixture CI e percurso completo pela TUI real; **catálogo público** ativo em [F6.0](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md) |
| [HOME](../closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md), [Harness funcional](../closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) e [visual](../closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_VISUAL_REFACTOR_PLAN.md) | Identidade/contexto, editor CAS/snapshots, leitura/busca e smoke em processos loopback separados | G-R15 com launcher instalado e TUI cross-host; não reimplementar Harness |

Os cabeçalhos antigos de clone (~85%) e delete (proposta) e as caixas antigas
de reconciliação/orphans foram superados por R1/R2/R3′. O
[rascunho funcional do Skills Navigator](../closed/POSITRONIC_CAPABILITY_SKILLS_NAVIGATOR_REFACTOR_PLAN.md)
não tem fechamento integral. A inspeção encontrou coleções/seleções separadas,
releitura após 409 e estratégias distintas reload/keep-draft já implementadas
em `skills/layout.tsx`; não são placeholders. A rota pública atual é
`/skill-workshop`, com apresentação Skills Navigator; `/skills-navigator`
não está registrado. Isso não comprova todos os épicos do rascunho. Seu
polimento não vira requisito F5.0 por estar arquivado. A separação skill/comando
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

## Estado real do código e lacunas a tratar em F5.0

A inspeção estática registrada em
[`reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md`](../../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
permanece como snapshot e fonte de cada achado. Esta tabela diferencia
requisito normativo de garantia já implementada, com foco em F5.0.

| Achados | Estado observado | Consequência para execução de F5.0 |
|---|---|---|
| C01/C19/C20 | `attach <url>` existe com Basic; middleware aceita bearer, mas attach não o configura. Harness/MCP usam autoridades distintas | Adaptar cliente/auth e provar cross-host; não construir nova bridge |
| C02/C22 | Installer/build/upgrade e atualização automática ainda usam identidade/canais OpenCode | Tratar caminhos explícito e automático antes de distribuir; ausência de pipeline Positronic continua pendente (F5.F1/F5.F2) |
| C08/C09 | Prévia MCP inclui `ServerConfig.env`; snapshots podem conter segredos inline | F3 corrige prévia/CAS e proteção local; F5.0 verifica na candidata e inclui snapshots privados no backup operacional |
| C-novo (F5.0) | `positronic-iac` público proposto pela PBLabs é `pblabs-iac`; manter o nome atual exige nota explícita e ajustamento quando o nome público for homologado | F5.F2 mantém `positronic-iac` como derivação documentada; nome público será revisado na homologação |
| C-novo (F5.0) | Faltava separação explícita `core` × `MCPs` com dois locks e dois ciclos; WUD podia ser confundido como gerente de MCPs | F5.0 separa os dois ciclos, restringe WUD ao `core` e reserva o Native MCP Manager (F6.0) para MCPs |
| C-novo (F5.0) | Não havia superfície semanticamente limitada para Docker no agente | F5.0 cita o **Trusted Docker executor** (gap P0, decidido em F6.3 por ADR) como única superfície; `docker.sock` continua proibido no container do agente (ADR 0046) |
| C10/C11 | Journal filtra terminais expirados; diagnóstico histórico | Correções de runtime/schema são F3; F5.F5 verifica retenção na candidata sem habilitar purge |
| C12/C13 | Driver Memory antigo; paths Percival no fork; G-R15 ainda inexistente | Consumir fixture global/path portados em F3; F5.F4 cria drivers pós-instalação G-R7/G-R15 |
| C14–C16 | Rotas/comandos e parte do refactor Skills já existem; bootstrap-only só orienta o operador | Publicar nomes reais e distinguir CLI headless de fluxo conversacional |
| C17/C18/C23 | Export/import upstream são de sessão; backup Journal é de legado; repair escreve auditoria até em dry-run; logs têm dois destinos | Implementar doctor/backup integral com escopo explícito e leitura realmente sem efeitos |
| C21 | CI sanity absorve falhas de format/lint/typecheck e não inicializa submódulo explicitamente; checks da raiz são informativos | Verificar o CI atual após F3.8 e construir gates pela origem fixa do monorepo, com falhas propagadas; submódulo é histórico |

Na execução, conferir quais achados do snapshot permanecem na candidata,
corrigir os abertos e revalidar os já tratados. Esta revisão altera o plano. Os ADRs não são relaxados para acomodar C08/C10.
As marcas de implementação anterior significam presença de mecanismos, sem
certificar conformidade integral nesses pontos.

## Entregas F5.0

A F5.0 é organizada em **sete subfases** alinhadas à operação de
distribuição. Cada subfase tem escopo próprio, critério de saída próprio e
DoD próprio, e F5.0 só encerra com as sete fechadas.

| Subfase | Objetivo | Critério de saída |
|---|---|---|
| **F5.F1 — Release pipeline** | SemVer, canais, contrato do manifesto, upgrade/auto-update e checks | Política e contenção dos canais upstream exercitadas na imagem local; publicação é F5.F2 e promoção é o aceite global |
| **F5.F2 — IaC + Docker Hub** | Repositório `positronic-iac`; publish-image.yml; pull anônimo; smoke Compose em fixture | Workflow publica candidata; pull anônimo por tag+digest em ambiente limpo; `release-manifest.json` no CI |
| **F5.F3 — Modo serviço (boot)** | Compose/Docker e unit de sistema derivada de F4.0, ativação opt-in | Start/stop/status e boot sem login provados na IaC instalada; sem `positronicd` |
| **F5.F4 — Instalação e atualização** | `install.sh`, `update-core.sh`, `recover-core.sh`, `preflight.sh`, `deploy-core.sh`; `deployment.lock` atômico | Install/update/recover exercitados em host Linux limpo; G-R7/G-R15 passam; relatório arquivado |
| **F5.F5 — Operações** | Doctor read-only; backup/restore integral; audit com rotação/retenção | Doctor reporta sem criar storage; backup/restore integral demonstrado; audit rotaciona |
| **F5.F6 — Remoto** | TUI cross-host; bearer; `attach <url>`; rate limit documentado; `x-positronic-operator` para admin MCP | TUI cross-host e reconnect exercitados; admin MCP exige credencial própria; sem bridge nova |
| **F5.F7 — Site de documentação** | Site estático público; getting started; comandos, opt-ins, paths, policies/gates; Navigator/Harness/Journal/Goals/Schedules/Heartbeat; MCP Engine/CLI; skills; clientes remotos; troubleshooting | Site publicado com rotas conferidas na build candidata |

A ordem de preparação é **F5.F1 → F5.F2 → instalação candidata F5.F4**.
Boot, operações, remoto e documentação podem evoluir em paralelo sobre
essa candidata. O fechamento segue os gates próprios, sem exigir que
G-R7/G-R15 ou a promoção estável já tenham ocorrido para publicar uma RC.

| Marco | Pré-requisito de aceite |
|---|---|
| F5.F1 | Origem/build local de F3 e correções de canais/CI exercitadas |
| F5.F2 | F5.F1; candidata publicada, manifesto e smoke CI descartável |
| F5.F3 | Compose/installer candidato e contrato de F4.0 disponíveis; boot/start/stop/restart e readiness exercitados na IaC |
| F5.F5 | Candidata e contratos de storage de F3; doctor/backup/restore/audit próprios, sem exigir F5.F4 fechado |
| F5.F4 | G-4.0-B, F5.F2/F5.F3, ferramentas de recuperação de F5.F5 para o estado coberto, install/update/recover e G-R7/G-R15 |
| F5.F6 | Candidata instalada e auth configurada; dois hosts e reconnect |
| F5.F7 | Interfaces da candidata conferidas e documentação publicada |
| Promoção estável / F5.0 | Sete subfases aceitas, gates aplicáveis e evidências na revisão/digest finais |

G-R7/G-R15 têm definição única neste plano e fecham com F5.F4. Os
relatórios F3.0 são entradas de F3, revalidadas se a candidata os afetar.
F6.0 consome a infraestrutura pronta e entrega seu próprio executor;
nenhum gate de catálogo, Manager ou executor bloqueia F5.0.

### F5.F1 — Release pipeline (versão/canal/upgrade)

**Objetivo:** definir e entregar a política de release Positronic: SemVer,
tags, `release-manifest.json`, redirecionamento de `opencode upgrade`/
auto-update, propagação de falhas de gates reais e preservação de exit codes.

**Estado:** o pipeline canônico de release é o de **F5.F2** (imagens OCI
publicadas no Docker Hub por digest, com `release-manifest.json` e
verificação anônima). Esta subfase F5.F1 preserva o que **não** é absorvido
por F5.F2: versionamento SemVer, redirecionamento do `opencode upgrade`/
auto-update, propagação de falhas de gates reais e preservação de exit codes
(ADR 0029).

- SemVer, tags Git `positronic-vX.Y.Z[-rc.N]` e tags OCI `X.Y.Z[-rc.N]`,
  workflow de release em **F5.F2**; registrar commit do monorepo, base upstream
  e patches consumidos após F3.8. Gitlink identifica somente os builds
  históricos anteriores ao corte. Build não usa
  branch flutuante nem dispara sync upstream automático (ADR 0001).
- Tratar `opencode upgrade [target]` e a atualização automática já
  presentes: consultam/instalam OpenCode upstream, inclusive
  `opencode-ai` e `anomalyco/opencode`. Redirecionar para a
  distribuição Positronic (Docker Hub) ou recusar esses caminhos
  antes do release. `autoupdate: false` ou `OPENCODE_DISABLE_AUTOUPDATE`
  contém o caminho automático, sem bloquear o comando explícito;
  tratar ambos é critério de aceite (C02).
- Preparar checkout da origem exata registrada no build/manifesto e propagar
  falhas dos comandos reais. Submódulos só se aplicam a builds anteriores
  ao corte F3.8. O `check.yml` do snapshot não inicializa submódulo explicitamente
  e absorve erros de format/lint/typecheck com `|| echo`; scripts de
  checks na raiz só imprimem mensagens. Nenhum desses caminhos comprova
  validação de release. Executar gates no cwd dos packages do layout atual e sem
  fallback que transforme falha em sucesso (C21). A imagem de release é
  construída em **F3.A** e publicada em **F5.F2**.
- Update faz preflight de schema/configuração e gates;
  incompatibilidade não dispara conversão, reset, importação ou
  exclusão. Para Journal legado, documentar permanência na release
  anterior até o corte G2 autorizado. A sequência operacional
  (pull por digest, backup, `recreate`, smoke, rollback) está em
  **F5.F4**; F5.F1 preserva apenas a regra de não migrar
  automaticamente.
- Validar digest/checksums também no consumo e assinatura quando homologada.
  Documentar rollback com estado compatível e backup verificável; trocar
  imagem não desfaz seed, notas novas, outbox ou schemas. Preservar exit
  codes da CLI empacotada (ADR 0029); os scripts de F5.F4 retornam códigos
  específicos discrimináveis.
- Adaptar o build canônico para release: o script local de F3.A gera
  `-dev.<sha>` e tag `dev-*`; esse comportamento não publica versão estável.
  O modo de release deve receber e validar `X.Y.Z`, preservando origem
  limpa, labels/metadados coerentes e a política de promoção sem rebuild
  descrita em F5.F2. Não renomear uma imagem `-dev` como release estável.
- Fixar a versão de Bun pelo `packageManager` e manifesto/lockfile da revisão de
  build. A regressão subprocesso de exit codes já foi entregue em
  R8; F5.F1 exercita o executável na imagem local e F5.F2 repete a
  verificação na imagem publicada, sem usar a CLI do checkout como prova.
- Se mudar contrato HTTP, regenerar pelo fluxo oficial também o
  SDK JS experimental consumido pelas TUIs. Os planos Harness/Memory
  registram `packages/client` sem diff mesmo quando
  `packages/sdk/js/src/v2/gen` mudou; executar apenas o primeiro
  gerador não comprova esses consumidores.

**Out of scope em F5.F1:** provisionamento de VPS/Cloudflare; assinatura
real até ratificação da estratégia (sem bloquear F5.F1); `linux/arm64`;
macOS nativo (Docker Desktop continua sendo pré-requisito do operador).

**Critério de saída:** SemVer, tags, redirecionamento de upgrade e
auto-update e propagação de falhas implementados, exercitados e
documentados; `release-manifest.json` referenciado em F5.F2.

**DoD de F5.F1:**

- [ ] SemVer, tags Git `positronic-vX.Y.Z[-rc.N]` e tags OCI `X.Y.Z[-rc.N]`
      fixadas; origem do monorepo/base upstream/patches registrada.
- [ ] `opencode upgrade [target]` e auto-update redirecionados/recusados;
      `autoupdate: false`/`OPENCODE_DISABLE_AUTOUPDATE` contêm o caminho
      automático; comando explícito também tem recusa/redirecionamento
      próprio (C02).
- [ ] CI propaga falhas de gates reais, sem `|| echo`; origem fixada e
      scripts/checks adaptados ao layout pós-F3.8 (C21).
- [ ] Bun fixado pelo `packageManager`/manifesto da revisão e dependências pelo
      lockfile; modo de build de release sem `-dev`, labels/metadados coerentes
      e exit codes preservados (ADR 0029).
- [ ] Contrato HTTP regenerado cobre SDK JS experimental consumido pelas TUIs.

### F5.F2 — IaC aberta e publicação no Docker Hub

**Objetivo:** criar a estrutura de **infraestrutura como código** que
publica imagens Positronic no **Docker Hub** como registry público
principal, com CI/CD, manifesto de release e capacidade de reproduzir
builds. O guia PBLabs
[`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md)
§§5–§6 detalham a estrutura `pblabs-iac` e o workflow por repositório.
F5.F2 publica a candidata e os metadados que F5.F4 consome para
implantar e gravar seu lock local. Esta subfase **não** provisiona VPS
ou Cloudflare; o escopo é a publicação e o smoke de referência em
ambiente descartável.

**Relação com o nome público da PBLabs.** O guia v1.0 §5.1 propõe o
repositório público da organização PBLabs como `pblabs-iac` (multi-produto:
Percival + Positronic). F5.F2 entrega a derivação **`positronic-iac`**,
**herdando a mesma estrutura** (Compose, scripts, schemas, CI) e mantendo
o nome atual até homologação do nome público pela organização. A
homologação é registrada com ADR e atualiza esta seção; enquanto isso,
a nomenclatura do plano **não é tratada como decisão de rename**.

**Repositórios oficiais propostos (adaptação do §5.1 do guia):**

```text
GitHub organization (proposta, namespaces até homologação)
├── positronic                    -> docker.io/<NAMESPACE>/positronic
├── positronic-iac                -> bootstrap/Compose/scripts (derivação de pblabs-iac)
├── mcp-<primeiro>                -> docker.io/<NAMESPACE>/mcp-<primeiro>
├── mcp-<segundo>                 -> docker.io/<NAMESPACE>/mcp-<segundo>
└── positronic-mcp-index          -> catálogo/“loja” MCP (escopo F6.0)
```

`<NAMESPACE>` é placeholder válido; **não** publicar com nome
presumido até confirmação da organização e namespace Docker Hub
efetivamente controlados. Esta nota permanece até homologação.

**Estrutura final proposta (`positronic-iac`, adaptação do §5.2):** os
arquivos marcados F5.F4 são entregues nessa subfase; sua ausência em F5.F2
não impede o fechamento da publicação candidata.

```text
positronic-iac/
├── README.md
├── docs/
│   ├── agent-runtime-contract.md
│   ├── release-runbook.md
│   ├── deployment-runbook.md
│   └── security-model.md
├── bootstrap/                   # F5.F4
│   ├── install.sh
│   ├── common.sh
│   └── uninstall.sh
├── systemd/                     # template F5.F3, derivado de F4.0
│   └── positronic-core.service
├── compose/
│   ├── core.compose.yml
│   ├── positronic.override.yml
│   └── examples/
├── scripts/
│   ├── preflight.sh             # F5.F4
│   ├── build-local.sh           # F5.F2
│   ├── smoke-agent.sh           # F5.F2; F5.F4 amplia com estado instalado
│   ├── verify-image.sh          # F5.F2; F5.F4 consome o mesmo verificador
│   ├── deploy-core.sh           # F5.F4
│   ├── update-core.sh           # F5.F4
│   └── recover-core.sh          # F5.F4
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
| Build/publicação de imagem e `release-manifest.json` | F5.F2, `.github/workflows/publish-image.yml` no repositório do agente e em cada `mcp-*` de F6.0 | IaC consome imagem/digest e manifesto publicado |
| Schemas, Compose de referência, build-local/smoke-agent/verify-image | F5.F2, `positronic-iac/` | F5.F4 integra os mesmos arquivos ao installer |
| Bootstrap, preflight, deploy/update/recover e lock instalado | F5.F4, `positronic-iac/bootstrap/` e `positronic-iac/scripts/` | Operação local da instalação |
| Validação da IaC e smoke Compose | F5.F2, `positronic-iac/.github/workflows/validate-iac.yml` e `integration-test.yml` | F5.F4 amplia a integração para install/update/recover |

O workflow de publicação pertence ao repositório que contém o Dockerfile.
O CI da IaC valida e exercita o deployment; não publica uma segunda cópia
da imagem do agente. F5.F2 não depende de publicar os MCPs de F6.0; esses repositórios
recebem o workflow durante F6.1.

**Pipeline de release (adaptação do §6.1 do guia):**

```text
PR -> lint/unit tests -> build sem push -> smoke/supply-chain checks
    -> revisão e merge
    -> tag positronic-vX.Y.Z-rc.N aprovada
    -> build/publish docker.io/<NAMESPACE>/positronic:X.Y.Z-rc.N
    -> capture digest OCI
    -> preparar manifesto provisório local com o digest esperado
    -> verificação anônima em ambiente limpo (DOCKER_CONFIG=$(mktemp -d))
    -> smoke de referência com Compose em fixture descartável
    -> health/readiness e persistência
    -> publicar release-manifest.json com status candidate-verified
    -> F5.F4 consome a candidata e valida o deployment instalado
    -> gates globais de F5.0 passam na revisão/digest finais
    -> promover o digest validado para X.Y.Z e publicar manifesto estável
```

F5.F2 fecha com a candidata verificada. A primeira tag estável só é
anunciada após o aceite global de F5.0; a promoção usa o digest validado.
Se houver rebuild ou alteração de conteúdo, emitir nova candidata e
repetir os aceites afetados antes da promoção.
A versão embutida do produto e a label `org.opencontainers.image.version`
são fixadas em `X.Y.Z` no build de release; `rc.N` identifica a candidatura
no manifesto e nas tags Git/OCI de staging. O manifesto distingue
`product_version: X.Y.Z`, `candidate: rc.N` e o status da validação.
A configuração do workflow deve impedir que `metadata-action` sobrescreva
a label com `X.Y.Z-rc.N`. Se a política exigir `rc.N` embutido no binário,
a promoção exigirá rebuild e nova validação, alterando este contrato antes
da execução. Promover não altera o conteúdo
da imagem. O verificador do CI aceita o manifesto provisório/digest
esperado como entrada; só o manifesto com checks concluídos é publicado
como `candidate-verified` e aceito pelo installer para os ensaios de F5.F4.

**Workflow-base (modelo, §6.2 do guia):**

- `actions/checkout@v4`, `docker/setup-buildx-action@v3`,
  `docker/login-action@v3` (PAT com escopo mínimo; OAT/OIDC só após
  validação de plano e capacidade).
- `docker/metadata-action@v5` gerando tags SemVer e labels OCI.
- `docker/build-push-action@v6` com `push: true`, `platforms: linux/amd64`,
  `sbom: true`, `provenance: mode=max`.
- Reportar `${{ steps.publish.outputs.digest }}` no log do job.
- **`DOCKER_CONFIG=$(mktemp -d)`** no job de **verificação independente**
  para pull **anônimo** por tag e por digest. Pull autenticado
  **não** comprova visibilidade pública (cf. §7.4 de
  [`PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md)).

**Manifesto de release e estado implantado (§4.3 do guia):**

`release-manifest.json` é um artefato versionado e publicado pelo CI de
F5.F2, validado por `schemas/release-manifest.schema.json`. Identifica
versão, imagem, digest OCI, plataforma, SHA do monorepo, base upstream e
lista de patches homologadas em F3.8, revisão do contrato, resultados dos checks
e referências a checksums/SBOM/provenance. É publicado para a candidata
verificada e depois para a promoção estável; não contém estado de um host.

`deployment.yaml` expressa a intenção local. `deployment.lock` abaixo
registra o estado efetivamente aplicado **em cada instalação**, por F5.F4
(reservado ao **core** — escopo de F5.0):

```yaml
schema_version: "0.1"
product:
  id: positronic
  image: docker.io/<NAMESPACE>/positronic
  version: 1.0.0
  digest: "sha256:<DIGEST_OBTIDO_DO_REGISTRY>"
  platform: linux/amd64
  status: verified
  source_revision: <commit-do-monorepo>
  base_upstream: <commit-upstream>
  patches: <lista-de-patches-aplicados-em-F3.8>
  review: <referência-ao-relatório-F5F2>
```

`deploy-core.sh`/`update-core.sh` atualizam `deployment.lock` atomicamente
somente depois de pull, start, readiness e persistência validados no host
alvo. Essas operações e a recuperação compartilham um lock de exclusão
mútua. O CI **não** sobrescreve locks de instalações; F5.F4 pode exercitar
locks descartáveis em integração.

**Separação de ciclos (core × MCPs):**

- `deployment.lock` é exclusivo do **core** (Compose / deploy tooling).
- `capabilities.lock` pertence ao **Native MCP Manager** (F6.0) e nunca é
  gravado pelo Compose, pelo WUD ou pelo CI de publicação.
- WUD é opcional e restrito ao **core**; nunca observa containers MCP.

**Verificação independente (adaptação do §6.4 do guia):**

```bash
export DOCKER_CONFIG="$(mktemp -d)"
docker pull docker.io/<NAMESPACE>/positronic:X.Y.Z-rc.N
docker pull docker.io/<NAMESPACE>/positronic@sha256:<DIGEST_ESPERADO>
docker buildx imagetools inspect docker.io/<NAMESPACE>/positronic:X.Y.Z-rc.N
```

Um pull autenticado **não** comprova visibilidade pública. O teste
precisa ocorrer sem credenciais Docker Hub e sem cache relevante; verificar
que tag e digest esperado resolvem o mesmo artefato/plataforma. O exemplo
é um template: substituir placeholders antes de executar e repetir a
verificação para a tag estável na promoção.

**Credenciais e governança (§6.3 do guia):**

- Confirmar posse real do namespace Docker Hub e da organização GitHub
  antes de fixar nomes.
- Repositórios Docker Hub públicos; PAT de publicação com escopo mínimo
  (evolução para OAT/OIDC condicionada à habilitação efetiva da
  organização/namespace).
- Não repointar tags `X.Y.Z` estáveis; instalar por digest.
- Não expor secrets a PRs de fork ou jobs sem aprovação.
- Registrar commit, versão, imagem, digest, plataforma, data e resultado
  de testes em `reports/POSITRONIC_F5F2_RELEASE_<data>.md`.
- Pull rate limit do Docker Hub tratado com retry/backoff e cache local;
  trocar de artefato silenciosamente é **proibido**.

**Out of scope em F5.F2:** provisionamento, deploy e testes em VPS/Cloudflare;
assinatura/cosign real
(proposta, sem bloquear F5.F2); `linux/arm64` antes de smoke real;
escolha concreta do Trusted Docker executor (escopo F6.3).

**Critério de saída:** workflow publica candidata Positronic por tag SemVer
no Docker Hub, captura digest OCI, valida pull anônimo e publica
`release-manifest.json`; a referência `positronic-iac` reproduz o smoke
Compose em fixture descartável. O lock instalado é aceite de F5.F4.

**DoD de F5.F2:**

- [ ] `.github/workflows/publish-image.yml` no repositório Positronic
      com tags SemVer de candidata, labels OCI, SBOM e provenance;
      reutilizado nos repositórios `mcp-*` durante F6.1.
- [ ] `release-manifest.json` publicado e validado pelo schema, com
      origem de build e checks rastreáveis; nenhum lock de instalação
      é escrito pelo workflow de publicação.
- [ ] Pull anônimo por tag **e** por digest executado em ambiente limpo
      (`DOCKER_CONFIG=$(mktemp -d)`).
- [ ] Schemas `deployment.schema.json`, `deployment-lock.schema.json`
      e `release-manifest.schema.json` validam exemplos em fixture;
      locks reais são gravados apenas em F5.F4.
- [ ] `positronic-iac/compose/core.compose.yml` +
      `positronic.override.yml` rodam em `linux/amd64` com `cap_drop: ALL`,
      `no-new-privileges`, sem `/var/run/docker.sock`.
- [ ] `scripts/{build-local,smoke-agent,verify-image}.sh`
      executam em CI e localmente.
- [ ] `positronic-iac/` mantém a mesma estrutura do `pblabs-iac`
      proposto pelo guia (§5.2) até homologação do nome público;
      README de `positronic-iac` declara a derivação.
- [ ] Relatório `reports/POSITRONIC_F5F2_RELEASE_<data>.md` com commit,
      versão, imagem, digest, plataforma e resultado dos smokes.
- [ ] `arm64` permanece **fora** do escopo de release até smoke real;
      README do workflow declara isso.
- [ ] Nenhum container MCP é declarado em `core.compose.yml`;
      MCPs pertencem ao Native MCP Manager (F6.0) e seu
      `capabilities.lock`.

### F5.F3 — Boot integration (modo serviço)

**Base:** a [ADR 0046](../../decisions/0046-mcp-execution-ownership.md)
entrega uma ponte MCP nativa temporária `systemd --user`, opt-in, no host
atual. A [F4.0](../closed/POSITRONIC_F4_0_EXECUTION_PLAN.md) foi arquivada em
22/10/2026 com o `positronic-broker-native.service` (`systemd --user`,
`Wants/After=docker.service`) como autoridade corrente e boot frio validado;
a unit do core OCI foi desabilitada e removida. F5.F3 incorpora a unit nativa
validada na IaC instalada, sem criar uma alternativa equivalente `--user` por
omissão.

**Estado:** o aceite de distribuição permanece aberto. A preparação usa
Compose/installer candidato; o fechamento é entrada de F5.F4, sem exigir
F5.F4 previamente fechado.

- Template da unit de sistema derivado de `positronic-core.service` de F4.0,
  com `Type=oneshot`, `RemainAfterExit=yes`, `Restart=no`,
  `WantedBy=multi-user.target`, `After/Requires=docker.service` e dependências
  dos mounts. `ExecStart` chama `docker compose … up -d agent`, `ExecStop`
  chama `stop agent`; parâmetros, projeto Compose, `--env-file` e Engine
  local de sistema são explícitos. Não herdar contexto Docker Desktop.
- `ExecStartPost` aguarda readiness com timeout e propaga falha.
  Docker usa `restart: unless-stopped`; a unit integra boot/start/stop,
  sem `Restart=always` em torno de um comando que retorna após iniciar.
  Não remover volumes ao parar. Status informa tanto unit quanto
  container/health, pois uma unit `active (exited)` não prova saúde.
- A interface instalada de start/stop usa a mesma unit quando ativada,
  que delega ao Compose. Logs usam `docker compose logs`.
  `positronicd`/fork de daemon/PID/socket próprios continuam proibidos.
- Boot sem login exige `docker.service` e unit core habilitados com
  autorização explícita do operador. Conferir ambos; `docker.socket`
  sozinho não satisfaz a referência. A opção de não ativar boot é documentada,
  mas a aceitação da integração exige ensaio de poweroff/religamento na IaC.
  A ponte nativa não pode voltar no boot sobre o mesmo estado durante o ensaio.
- Endpoint/porta loopback explícitos, refletindo flags/config reais.
  Sem assumir `POSITRONIC_OPENCODE_PORT` como leitor de runtime.
- Reinício conserva claims, operações e checkpoints, sem reinjetar Heartbeat
  admitido nem repetir efeito ambíguo de schedule. Iniciar o serviço não
  concede grants nem opt-ins. Reusar G-4.0-B como base e revalidar mudanças
  de unit, mounts, identidade e configuração na candidata instalada.

**Out of scope em F5.F3:** provisionamento VPS/Cloudflare; assinatura/cosign;
`linux/arm64`; serviço nativo macOS; remoto (F5.F6). Docker Desktop/macOS
não recebe aceite de boot Linux por equivalência. Backup/restore integral
é entrega de F5.F5.

**Critério de saída:** start/stop/status, readiness e boot frio da IaC
instalada exercitados com unit de sistema e Docker Engine, sem `positronicd`.

**DoD de F5.F3:**

- [ ] Unit de sistema entregue como template da IaC, incorporando F4.0;
      paths, projeto Compose, arquivos e Engine/contexto explícitos.
- [ ] Start/stop/status e logs conferidos; status distingue unit de health;
      readiness tem timeout e falha observável.
- [ ] Reinício conserva claims, operações e checkpoints, sem Heartbeat
      duplo nem efeito ambíguo de schedule.
- [ ] Habilitação opt-in de `docker.service` e core documentada; boot frio
      sem login/intervenção manual demonstrado na referência instalada.
- [ ] Sem dois servidores escritores do mesmo HOME, `positronicd`, fork de
      daemon, PID ou socket próprios.

### F5.F4 — Instalação e atualização

**Objetivo:** disponibilizar um **sistema de instalação e atualização**
auditável, baseado em Docker Compose + scripts shell revisáveis, que
instala o core Positronic em host Linux limpo por digest e faz upgrade
controlado. O guia PBLabs §7 fixa o fluxo de bootstrap de um comando,
mas com etapas auditáveis; o bootstrap é **opcional** e sempre
acompanhado de procedimento manual.

**Seed instalado:** consumir o entrypoint e o [contrato de seed de
F3.A](../closed/POSITRONIC_F3_EXECUTION_PLAN.md#seed-home), incluindo exclusividade,
concorrência/symlinks, modos/ownership e config global efetiva. O installer
prepara o HOME/mount e executa a imagem; não mantém uma segunda cópia dos
templates nem sobrescreve estado para corrigir seed incompleto.
C03–C07 são revalidados na candidata, além dos dez pontos de G-R15.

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
  -> valida Compose; obtém imagem explicitamente por digest; up -d sem pull implícito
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
│   └── capabilities.lock        # export do MCP Manager (F6.0)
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
    command: ["server"]  # modo não interativo do entrypoint homologado em F3.A
    pull_policy: never  # imagem obtida/verificada explicitamente antes do start
    user: "10001:10001"
    environment:
      HOME: /home/positronic
      POSITRONIC_SERVER_PORT: "4096"
      POSITRONIC_SERVER_PASSWORD_FILE: /run/secrets/server_password
      POSITRONIC_INFERENCE_PROVIDER: ${POSITRONIC_INFERENCE_PROVIDER:?Selecione provider suportado}
      POSITRONIC_INFERENCE_API_KEY_FILE: /run/secrets/inference_api_key
    # POSITRONIC_HOME/PROJECTS ausentes: usar os defaults do resolver.
    # O entrypoint define XDG/TMPDIR antes de carregar o runtime.
    init: true
    read_only: true
    restart: unless-stopped
    stop_grace_period: 60s
    ports:
      - "127.0.0.1:${POSITRONIC_HOST_PORT:-4096}:4096"
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    volumes:
      - ../home:/home/positronic
    secrets:
      - server_password
      - inference_api_key
    networks:
      - core
    # healthcheck chama probe REAL do produto (F3.A).

secrets:
  server_password:
    file: ../secrets/server_password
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
a senha do servidor é obrigatória nesse entrypoint. O exemplo configura
um provider suportado pelo mapeamento de F3.A; usar secrets por arquivo
não configura outros providers por inferência. Adaptar nomes/paths ao
contrato efetivo e validar o probe autenticado de F3.A. `cap_drop: ALL`
e `no-new-privileges` são submetidos a smoke real. A rede `bridge` não
garante restrição de egress; firewall pertence à infraestrutura.

**Atualização do core (adaptação do §7.3):**

```text
Docker Hub publica release
  -> tooling externo lê metadados aprovados
  -> verifica política/versionamento/migrações
  -> adquire lock local de operação e preserva deployment.lock anterior
  -> cria backup consistente dos dados que possam ser alterados
  -> obtém/verifica imagem por digest; recreate apenas do core, sem pull implícito
  -> readiness + testes de estado
  -> sucesso: grava deployment.lock
  -> falha: recuperação/rollback explícito
```

O próprio agente pode expor `check_agent_update()` e
`request_agent_update()`, mas **não substitui diretamente** o container
que o executa. WUD é opcional e restrito aos serviços core, se validado.
**Não presumir** rollback transacional do WUD ou do Docker Hub. WUD não
pode recriar o core por fora do lock local, verificação por digest, backup,
readiness e gravação de `deployment.lock`; até haver integração validada
com esse fluxo, limitar seu uso a observação/notificação. Migrações
persistentes exigem runbook de dados separado.

O primeiro install pode ser ensaiado enquanto F5.F5 é desenvolvido. Antes
de update/recover sobre estado existente, os helpers de F5.F5 devem
demonstrar pausa dos writers, backup consistente e restauração para os
domínios envolvidos. Não fechar o aceite de upgrade/rollback apenas
trocando o digest se a candidata escreveu dados ou seed. Incompatibilidade
recusa a atualização; falha sem recuperação segura preserva evidências,
mantém o serviço parado quando necessário e exige o runbook aprovado,
sem reset automático ou perda de notas posteriores.

**Responsabilidades dos scripts:** F5.F4 entrega os scripts de instalação e
operação e integra os três helpers de F5.F2, sem duplicá-los.

| Path em `positronic-iac/` | Dono | Função |
|---|---|---|
| `scripts/preflight.sh` | F5.F4 | Detecta SO, arch, recursos, Docker/Compose, HOME, UID/GID, mounts e compatibilidade |
| `bootstrap/install.sh` | F5.F4 | Bootstrap de um comando (opcional) + procedimento manual documentado |
| `bootstrap/uninstall.sh` | F5.F4 | Remove o core; preserva `home/`, secrets, backups, logs e registros de deployment |
| `scripts/build-local.sh` | F5.F2 | Build local a partir da origem fixada, reutilizado no desenvolvimento |
| `scripts/smoke-agent.sh` | F5.F2 → F5.F4 | Smoke descartável ampliado para readiness e preservação do estado instalado |
| `scripts/verify-image.sh` | F5.F2 | Pull anônimo por tag+digest, inspeção e comparação com `release-manifest.json`; F5.F4 reutiliza o verificador |
| `scripts/deploy-core.sh` | F5.F4 | Lock local + Compose validado + obtenção/verificação por digest + `up` sem pull implícito + readiness/persistência + gravação atômica de `deployment.lock` |
| `scripts/update-core.sh` | F5.F4 | Verifica manifesto, preserva lock anterior, coordena backup, recria core e valida resultado |
| `scripts/recover-core.sh` | F5.F4 | Recupera digest/configuração anteriores sob o mesmo lock; restaura dados quando exigido pelo runbook e valida persistência |

**Códigos de saída (ADR 0029):** launcher/installer/CLI preservam exit
code específico não-zero; fallback 1 somente quando ausente/zero. Sem
tabela global de reasons. Scripts shell devem retornar códigos
discrimináveis (pré-requisito faltando × release não aprovada ×
pull falhou × healthcheck falhou × rollback executado).

**Out of scope em F5.F4:** provisionamento VPS/Cloudflare; assinatura/cosign
real até ratificação da estratégia (sem bloquear F5.F4); `linux/arm64`; macOS
nativo (Docker Desktop continua sendo pré-requisito do operador);
remoto (F5.F6). Backup/restore integral do produto é entrega de F5.F5.

**Critério de saída:** `install.sh` instala Positronic em host Linux
limpo por digest; `update-core.sh` faz upgrade controlado de uma versão
para outra; `recover-core.sh` restaura o estado anterior após falha de
upgrade; tudo isso documentado e exercitado.

**DoD de F5.F4:**

- [ ] G-4.0-B aceito e referenciado; integração de boot F5.F3 validada
      na IaC candidata. G-R7/G-R15 não substituem a prova persistente de F4.0.
- [ ] `install.sh` auditável, idempotente, com preflight, manual e
      automático (opt-in).
- [ ] `update-core.sh` e `recover-core.sh` exercitam upgrade e rollback
      em CI ou em fixture local descartável, com relatório.
- [ ] `deployment.lock` é gravado atomicamente somente após readiness e
      persistência validadas no alvo. O anterior permanece disponível;
      rollback republica o estado anterior somente após sua validação.
      Falha de recuperação conserva a evidência e reporta estado degradado.
- [ ] Install/update/recover serializam alterações por lock local; CI de
      publicação produz apenas o manifesto, sem mutar estado instalado.
- [ ] HOME persistente, UID/GID, XDG e mounts conferidos; recriar o core
      preserva seed, sessões, journals, inventário e arquivos de fixture.
- [ ] Exclusividade/symlinks, modos/ownership, assets sem checkout,
      configuração global Memory/recall e saída do seed revalidados;
      contrato de F3.A consumido sem implementação duplicada.
- [ ] G-R7 e G-R15 passam no HOME durável autorizado com a candidata
      instalada, com preservação e mapeamento host/container registrados.
- [ ] Pull rate limit do Docker Hub tratado com retries/backoff e
      cache local de imagens já obtidas.
- [ ] `linux/amd64` é a única arquitetura de release de F5.F4; `arm64`
      declarado como proposta.
- [ ] Códigos de saída específicos preservados em todos os scripts
      (ADR 0029).
- [ ] Sem dependência de checkout de desenvolvimento: o host de
      referência obtém o runtime OCI no Docker Hub e o bundle verificado
      de scripts/configuração no GitHub; não compila código no host.
- [ ] Relatório `reports/POSITRONIC_F5F4_INSTALL_<data>.md` com SHA do
      installer, digest aplicado, resultado dos smokes e preservação
      do HOME/seeds.

### F5.F5 — Operações (doctor, backup/restore, audit)

**Estado:** doctor e backup/restore integral do produto continuam pendentes.
Primitivas privadas existentes não demonstram recuperação integral aceita.

**Reuso obrigatório:** existem helpers programáticos de inventário/export e
backup de Journal legado (`Inventory.scan/exportScan/exportBackup`), reconcile,
estatísticas/disco, operações e `projection-repair` local do operador; tarefas
Heartbeat têm status/configuração/pausa. `Inventory.exportBackup` comprime o
arquivo legado inventariado, sem capturar todo OKF/ACL/outbox. Os comandos
`opencode export/import` já existem para sessão JSON, sem backup integral do
produto. F5.0 deve compor recuperação por domínio, sem anunciar uma CLI genérica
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
- **Diagnóstico de locks (encaminhamento da issue 0025):** o doctor read-only
  deve distinguir dono vivo, substituído e não verificável usando o contrato
  da [ADR 0051](../../decisions/0051-file-lock-process-identity.md), sem remover
  locks, migrar registros ou iniciar recovery. A correção estrutural da
  [issue 0025](../../issues/closed/0025-file-lock-pid-recycle-false-live-owner.md)
  já foi entregue; esta superfície continua sendo trabalho de F5.F5.
- **Backup/restore:** cópia consistente/privada com hashes e manifests,
  preservando sessões upstream, identidade/versões/policy, goals, definições
  e histórico schedules/Heartbeat/tarefas, skills/staging, inventário/perfis/
  transições MCP, notas/arquivos Journal, ACL/revisões/intents/outbox e
  gerações/settings/coordinator/ledgers Memory. Preservar referências a
  cápsulas e SQLite/sidecars pertinentes, sem presumir um banco único.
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

**Verificação C10 — correção de runtime prevista em F3:** no snapshot, em novas escritas,
restore e manutenção, `BundleJournalStore` filtra `state.operations` para
conservar somente `prepared` ou `expiresAt > now`. Terminais expirados são
removidos implicitamente; isso contraria a retenção indefinida de estado de
operações da ADR 0030. Corrigir esse comportamento antes de anunciar a garantia,
mantendo expiração dos handles separada de coleta e respeitando o limite de
admissões. Esta revisão não autoriza descarte para contornar saturação.

**Verificação C11 — correção de diagnóstico/schema prevista em F3:** no snapshot, `repoMaintenance` retorna
`purgeEnabled: false`, mas `policyStatus` é fixo em
`retention-policy-required`. Alinhar DTO/consumidores à política já ratificada,
sem habilitar purge nem tratar a alteração documental como correção entregue.

**Out of scope em F5.F5:** provisionamento VPS/Cloudflare; assinatura;
`linux/arm64`; macOS nativo; remoto (F5.F6); backup de credenciais
externas, imagens Docker e snapshots de host (precisam de procedimento
próprio).

**Critério de saída:** doctor reporta inconsistência sem criar storage;
backup/restore integral preserva todos os domínios; audit rotaciona
conforme ADR 0011.

**DoD de F5.F5:**

- [ ] Doctor read-only de paths/modos, configuração, backend, Journal/outbox,
      quota/cobertura, dependências MCP e auth. Sem criar/reparar storage
      automaticamente (C17).
- [ ] Backup/restore integral consistente, com hashes, manifests e
      cobertura de todos os domínios (sessões, identidade, policy, goals,
      schedules, Heartbeat, skills, MCP, Journal ACL/revisões/intents/outbox,
      Memory gerações/settings/coordinator/ledgers) (C17/C18).
- [ ] Retenção indefinida preservada; purga continua rejeitada (ADR 0030).
      Correções C10/C11 de F3 verificadas na candidata sem habilitar
      purge.
- [ ] Audit append-only com rotação/retenção exercitada para
      `Policy/Tokens/MCP` e Memory (ADR 0011, C23).
- [ ] Opt-ins independentes preservados (Heartbeat, Dream, recall, OKF,
      manutenção, compactação); sem timer/sessão novos.

### F5.F6 — Remote Access

**Snapshot de 17/10:** `opencode attach <url>` já abre TUI remota, oferece diretório,
sessão/continue/fork e modo mini. Usa apenas Basic com
`--password`/`--username` ou env equivalentes; não há opção bearer/header nesse
entrypoint. A parte pendente é integrar bearer ao cliente existente e validar
capabilities/cross-host. Web/PWA fica fora desta entrega. HTTP aceitar
bearer não prova que `attach` já o envia (C01).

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
  Conexões entre hosts na rede local devem configurar e comprovar autenticação.
- MCP administrativo usa `x-positronic-operator`, validado contra
  `$POSITRONIC_HOME/mcp/operator.token`. A TUI tenta o arquivo no HOME local
  do cliente e pode solicitar token guardado na sessão; isso não o transforma
  em bearer nem em `LocalOperator`. Documentar provisionamento explícito para
  essa administração e manter recusa sem a credencial própria (C19).
- Documentar conexões por cliente: Journal CLI usa `--server` ou
  `POSITRONIC_SERVER_URL`, com `POSITRONIC_TOKEN`/Basic; não presumir que
  `POSITRONIC_URL`, porta fixa ou o HOME do cliente selecionem o servidor.
- Demonstrar TUI cross-host e reconnect entre hosts na rede local; SSH tunnel pode transportar o
  endpoint existente. Web/PWA Positronic exige implementação/aceite das
  capabilities; suporte upstream não comprova paridade.
  Harness e Memory já têm ensaios cliente/servidor autenticados em processos
  e HOMEs distintos no mesmo host. Reusar essa cobertura e demonstrar a
  conexão entre hosts locais; não rotular loopback ou query remota simulada do
  Heartbeat como cross-host.
- Preservar `api.request` com directory codificado, contexto explícito,
  autenticação e cancelamento, entregue na correção de contexto MN. Heartbeat
  continua no HOME do servidor de controle; Goal usa autoridade da sessão.
- Toda view/operação passa pela autorização do servidor: seleção de projeto
  ou filtro não amplia grants, nem muda storage Memory global.

**Out of scope em F5.F6:** Web/PWA Positronic como entrega de release (fica
proposta futura); multi-host/migração; replicação.

**Critério de saída:** TUI cross-host e reconnect exercitados; admin MCP
exige `x-positronic-operator`; `attach <url>` envia bearer/header; rate
limit e audit demonstrados; sem bridge nova.

**DoD de F5.F6:**

- [ ] `opencode attach <url>` envia bearer/header configurável e o servidor
      aceita; sem construir bridge nova (C01).
- [ ] Tokens criados/listados/revogados localmente; segredo exibido uma vez;
      hash em `identity/tokens.json`; audit sem payloads/segredos (C20).
- [ ] `LocalOperator` continua exclusivo do canal confiável in-process;
      HTTP/bearer/localhost/credencial MCP não o concedem (C19).
- [ ] `x-positronic-operator` para admin MCP; sem credencial própria, recusa
      é a resposta. TUI procura `$POSITRONIC_HOME/mcp/operator.token` ou
      solicita token guardado na sessão.
- [ ] TUI cross-host e reconnect demonstrados entre hosts na rede local (não loopback);
      SSH tunnel opcional exercitado.
- [ ] Rate limit documentado (status real: hoje 401 também para
      `rate_limited`; alterar contrato antes de prometer 429).
- [ ] Documentação declara Web/PWA fora do aceite de F5.0; presença do cliente
      upstream não é anunciada como paridade Positronic.

### F5.F7 — Site de documentação

Proposta de site estático público; ferramenta, domínio e hosting a definir.
Publicar getting started, configuração, comandos realmente entregues, paths,
policies/gates, operação do serviço, MCP Engine/CLI, revisão de skills,
clientes remotos e troubleshooting. Documentar Navigator Memory/Journal,
Agent Harness, Goals, Schedules e Heartbeat globais com estados e limites.

Manuais devem distinguir opt-in, commit canônico, índice e projeção Memory,
recovery/retry, retenção sem purge e ausência de migração automática. Usar o
[contrato Journal](../../../../docs/guides/JOURNAL_MAINTENANCE.md) e capability docs vigentes;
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

**Out of scope em F5.F7:** implementação de Web app/PWA; docs de F6.0 (MCP App Store
fica em `positronic-mcp-index`).

**Critério de saída:** site publicado com rotas conferidas na build
candidata, sem anunciar indexação geral de repositórios.

**DoD de F5.F7:**

- [ ] Getting started, configuração, comandos, paths, policies/gates,
      operação do serviço, MCP Engine/CLI, skills, clientes remotos e
      troubleshooting publicados.
- [ ] Rotas conferidas: `/skill-workshop`, `/projects-navigator`,
      `/journal-navigator` (e alias `/journal`), `/goal-workshop`,
      `/schedule-workshop`, `/heartbeat-monitor`, `/mcp`, `/agent-harness`,
      `/memory-navigator` (C14).
- [ ] Manuais distinguem opt-in, retenção sem purge, ausência de migração
      automática e o Marco B de arquivos gerais separado.
- [ ] Sem indexação geral de repositórios anunciada.

## Definition of Done (F5.0)

Checklist de aceite de produto. Contratos aprovados e código prévio não
transformam distribuição/smoke pendentes em entrega. As marcas de base entregue
abaixo remetem aos registros anteriores; os aceites F5.0 continuam abertos.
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

As sete subfases F5.F1–F5.F7 têm DoD detalhado dentro de cada seção. O
resumo abaixo é o **aceite global de release** que combina as sete.

- [ ] **F5.F1 — Release pipeline.** SemVer, tags Git e OCI, manifesto
      definido para publicação F5.F2, upgrade/auto-update redirecionados/
      recusados, CI propaga falhas reais (C02/C21), Bun fixado, exit codes
      preservados (ADR 0029), SDK JS regenerado.
- [ ] **F5.F2 — IaC + Docker Hub.** Repositório `positronic-iac` com
      `compose/`, `bootstrap/`, `scripts/`, `schemas/` e
      `.github/workflows/{validate-iac,integration-test}.yml`,
      respeitando os arquivos entregues apenas em F5.F4. Publicação em
      `.github/workflows/publish-image.yml` no repositório do agente.
      Candidata publicada por tag SemVer + digest; pull anônimo por tag
      e digest em ambiente limpo; `release-manifest.json` publicado pelo CI.
- [ ] **F5.F3 — Modo serviço.** Unit de sistema derivada de F4.0 integra
      Compose ao boot Linux, com ativação opt-in; start/stop/status, readiness
      e boot frio exercitados; sem daemon/PID/socket próprios.
- [ ] **F5.F4 — Instalação e atualização.** `install.sh` instala o core
      em host Linux limpo por digest; `update-core.sh` faz upgrade
      controlado entre versões; `recover-core.sh` restaura o estado
      anterior. `deployment.lock` é gravado atomicamente somente após
      readiness e persistência validadas no host, com exclusão mútua
      entre deploy/update/recover. HOME/paths/UID/GID do contrato
      homologados; G-4.0-B aceito e G-R7/G-R15 passam com a candidata. Códigos de saída
      específicos preservados (ADR 0029). Relatório
      `reports/POSITRONIC_F5F4_INSTALL_<data>.md` arquivado.
- [ ] **F5.F5 — Operações.** Doctor read-only, sem criar storage; backup/
      restore integral consistente; audit rotaciona (ADR 0011); opt-ins
      independentes preservados. Correções C10/C11 de F3 verificadas; C17/C18/C23
      endereçadas.
- [ ] **F5.F6 — Remoto.** `attach <url>` envia bearer/header; tokens
      criados/listados/revogados; `x-positronic-operator` para admin MCP;
      `LocalOperator` continua exclusivo in-process; TUI cross-host e
      reconnect demonstrados; rate limit documentado (C01/C19/C20).
- [ ] **F5.F7 — Site de documentação.** Site publicado com rotas
      conferidas (`/skill-workshop`, `/projects-navigator`,
      `/journal-navigator`, `/goal-workshop`, `/schedule-workshop`,
      `/heartbeat-monitor`, `/mcp`, `/agent-harness`, `/memory-navigator`);
      sem indexação geral de repositórios anunciada.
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
      LocalOperator por HTTP. Web/PWA Positronic permanece fora do aceite de F5.0.
- [ ] Cliente remoto integra o método de autenticação anunciado; status real
      do rate limit documentado. Administração MCP exige sua credencial
      própria, sem inferir autoridade de bearer/Basic (C01/C19/C20).
- [ ] Prévias públicas MCP omitem valores de credenciais, incluindo `env`;
      snapshots privados são tratados como potencialmente secretos (C08/C09).
- [ ] Cobertura operacional de audit das invocações `mcp.*`/`memory.*`
      confirmada com cenários da candidata, conforme aceite original F2;
      registrar decisões/resultados sem payloads/segredos e sem inferir
      cobertura integral de tags TSDoc ou da auditoria bearer. Identificar
      backend/host usado: o broker MCP em host e a Memory nativa/offline
      não certificam essas capabilities no core Docker. A nova integração
      MCP é exercitada em F6.0; Memory/Docker segue ADR 0022.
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

- [ ] Skills locais de F3.4 mantêm staging/aprovação e acknowledgement;
      documentação distingue essas operações da loja MCP de F6.0.
      Homologação de catálogo/executor não é requisito de fechamento de F5.0.
- [ ] Site publicado com comandos, opt-ins, paths e procedimentos aceitos.
      Rotas conferidas na build candidata, sem indexação geral de arquivos
      anunciada a partir do Marco B ainda separado.
- [ ] Decisões novas ou alterações de contratos registradas em ADR; entregas
      que só cumprem ADR vigente não exigem ADR redundante. Confirmar próximo
      número livre antes de alocar.

**Aceites herdados:**

- [ ] **F3.0.1 / R9 — MCP:** fixture sem credenciais, TUI dos quatro servidores,
      allowlists revisadas e `TEST-GUIDE.md` com evidências sanitizadas.
      A [reconciliação W.b](../closed/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md)
      distingue as três chamadas do smoke da probe direta de Notes; o aceite
      humano 4/4 permanece sem comprovação. O plano nativo foi substituído
      pela operação Docker; seus testes não qualificam boot nativo, CI,
      distribuição ou installer.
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

Este aceite integra o DoD do installer F5.F4. Sua execução depende de
G-4.0-B aceito e de uma versão candidata do installer Positronic. Ocorre
antes de declarar F5.0 concluída. Complementa os contratos de paths/projetos do F3.A.

**Contrato de paths:** usar o HOME do alvo e o resolver compartilhado, sem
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

**Origem:** [PROJECTS_DEFAULT_PATH_PLAN](../closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md)
§“Histórico” — última linha pendente; rastreado anteriormente como R7 no
[plano residual](../closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md).

**Critério de aceite:** smoke pós-instalação executado no HOME real do
usuário alvo, com resolver, criação e discovery confirmados; evidência
registrada com data e commit hash do installer; histórico do plano de origem
atualizado somente para este aceite.

**Efeitos e controle:** `projects create` escreve uma cápsula e pode
inicializar Git em `$HOME/Projects/<nome>`. Usar nome exclusivo, registrar
artefatos e limpar apenas a cápsula criada pelo smoke, sem remover ou alterar
projetos preexistentes.

<a id="f4b--f4-acceptance-gate-do-agente-global-agent-antigo-r15"></a>
<a id="gate-r15-f4"></a>
<a id="gate-r15"></a>

### G-R15 — Aceite pós-instalação do agente global (`agent.*`, antigo F3B/R15)

Este aceite integra o Definition of Done do installer F5.F4. Sua execução depende
de G-4.0-B aceito e de uma versão candidata do installer Positronic. Ocorre
antes de declarar F5.0 concluída. Usar a versão instalada do launcher e o HOME real do usuário alvo;
`positronic-dev.sh` e um HOME temporário não substituem este gate.

**Origem:** [GLOBAL_AGENT_HOME_PLAN](../closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md)
§“Compatibilidade” e antigo R15 do
[plano residual](../closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md).

**Pré-requisitos:**

- Versão candidata identificada pelo SHA do commit do installer.
- Criar harness ou driver reutilizável para instalação autorizada, TUI,
  contexto, estrutura final, identidade e preservação de arquivos preexistentes.
  Entrega de F5.F4: `positronic-iac/tests/integration/global-agent-home-post-install.*`,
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
8. Com autenticação HTTP configurada para o smoke local, uma API protegida sem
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

A F5.0 é executada em **sete ondas alinhadas às sete subfases**:

1. **F5.F1 — Release pipeline.** SemVer, tags, manifesto, redirecionamento
   de upgrade/auto-update, propagação de falhas reais.
2. **F5.F2 — IaC + publicação no Docker Hub.** Repositório `positronic-iac`
   com `compose/`, `bootstrap/`, `scripts/`, `schemas/` e
   `.github/workflows/{validate-iac,integration-test}.yml`; o workflow
   `.github/workflows/publish-image.yml` pertence ao repositório do agente.
   Publicar candidata no Docker Hub por tag SemVer + digest, validar pull
   anônimo e publicar `release-manifest.json` em CI. Corrigir C02/C22
   (canais/upgrade) **antes** desta release. Validar a candidata em CI
   e fixture local descartável.
3. **F5.F4 — Instalação e atualização.** Publicar `bootstrap/{install,uninstall}.sh`
   e `scripts/{preflight,deploy-core,update-core,recover-core}.sh`;
   integrar os helpers build/smoke/verificação entregues em F5.F2.
   Exercitar install/update/recover em host Linux limpo por digest
   com relatório `reports/POSITRONIC_F5F4_INSTALL_<data>.md`. Esta onda
   consome a candidata publicada por F5.F2 e grava o lock local após
   validação no host. Executar G-R7/G-R15 no HOME durável autorizado.
4. **F5.F3 — Modo serviço.** Incorporar a unit de sistema de F4.0 na IaC;
   conferir start/stop/status/readiness e boot frio antes de fechar F5.F4.
5. **F5.F5 — Operações.** Doctor read-only, backup/restore integral,
   audit com rotação/retenção; lacunas C10/C11 corrigidas.
6. **F5.F6 — Remoto.** `attach <url>` com bearer/header, tokens,
   `x-positronic-operator`, TUI cross-host e rate limit documentado.
7. **F5.F7 — Site de documentação.** Site estático com rotas conferidas.

F3 entrega o runtime e os aceites locais; F3.8 precede a publicação candidata
e F3.0 precede a promoção estável. G-4.0-B precede o aceite de F5.F4/G-R7/G-R15.
A ordem das ondas é de preparação: F5.F3/F5.F5 podem avançar enquanto F5.F4
é ensaiada, mas seus aceites necessários precedem o fechamento do installer.
Antes do ensaio final
de update/recover, completar os helpers F5.F5 necessários; a instalação
limpa pode ser preparada em paralelo. Após os sete aceites, promover o
digest verificado para estável, sem rebuild ou pré-requisito de F6.0.
F6.0 reutiliza o manifesto e a IaC para entregar seu próprio executor/Manager.

A ordem não autoriza operação em HOME real nem efeitos externos.
Permanecem em aberto (do guia PBLabs e da reformulação `positronic-bean-IaC`,
ainda não ratificados) e devem ser resolvidos no planejamento de execução
— não substituídos por conveniência do release:
namespace real do Docker Hub; nome definitivo da organização e organização
GitHub (`io.github.*`, source labels, Pages URL); nome público do
repositório IaC (`pblabs-iac` vs `positronic-iac`); adaptação dos paths da
IaC ao contrato de HOME/entrypoint já homologado em F3.A/F3.8 e à prova de F4.0; **ADR do Trusted
Docker executor** (gap P0, decidido em F6.3); transporte `stdio` confiável;
schemas do contrato MCP App (`server.json` + extensão PBLabs
`positronic.app.yaml`); estratégia de assinatura; URLs definitivas do
índice e do GitHub Pages quando ativado; `linux/arm64`. Decisões de
namespace não devem ser tomadas como release até homologação pela
organização controladora do Docker Hub e GitHub.

Os ajustes de 2026-10-21 **não** reabrem pendências já fechadas nem
substituem contratos vigentes. Em particular, o foco Positronic
preserva a coexistência com Percival **fora do escopo** de F5.0 — uma
unificação multi-produto exige ADR própria na organização PBLabs.

## Riscos / Pendências

- **R-Alt-12 — Build multiplataforma:** compilação Bun e assets precisam de
  smoke por arquitetura; usar runners nativos quando cross-compile falhar.
- **R-Alt-13 — Assinatura:** identidade/chaves e verificação do consumidor
  ainda precisam de definição e evidência na publicação real.
- **R-Alt-14 — Supply chain:** assinatura não aprova comportamento de skill
  nem configuração/allowlist MCP; revisão e gates continuam independentes.
- **R-Alt-15 — Remoto:** validar auth/revogação/rate limit e autoridade dos
  canais no transporte existente, inclusive cross-host e reconnect.
- **R-Alt-16 — Fronteira de privilégio Docker:** o **Trusted Docker
  executor** é a única superfície para MCPs; ADR (F6.3) precisa fechar
  protocolo, autenticação, paths/mounts e audit antes da implementação.
  ADR 0046 cobre o **host atual**; estender para OCI exige nova decisão.
- **R-Alt-17 — Disputa de ownership do container MCP:** WUD, Compose e MCP
  Manager **não** podem disputar o mesmo container. F5.0 separa explicitamente
  os dois ciclos; WUD fica restrito ao `core`.
- **R-Alt-18 — Pull rate limit do Docker Hub:** conferir limites vigentes
  na execução; não fixar no installer os números do guia de referência.
  Tratar com retry/backoff e cache local.
  Trocar artefato silenciosamente é proibido.
- **R-Alt-19 — Multi-produto (Percival × Positronic):** F5.0 entrega apenas
  a derivação `positronic-iac` para Positronic; não pressupõe um stack
  multi-produto já existente. Decisões de unificação exigem ADR multi-produto
  na organização PBLabs e saem deste escopo.
- **Estado incompatível/rollback:** ausência de backup legado no piloto das
  117 impede presumir reversibilidade. G2 não pode ser fechado por seed ou
  simples troca de binário.
- **Capacidade:** retain-all pode saturar; archive/compactação/backup não
  garantem redução de bytes. Sem purge ou quota conjunta por inferência.

## Maturity Levels

Todos os níveis preservam os mesmos gates de autoridade e estado.

| Nível | O que inclui | Quem usa |
|---|---|---|
| **Self-hosted personal** | F3 + F4.0 + F5.F1–F5.F5 e gates aplicáveis | Operador solo, host/NAS local |
| **Power-user self-hosted** | + F5.F6/F5.F7, incluindo acesso autenticado na rede local | Operador técnico, hosts locais |
| **Compartilhamento de catálogo** | + F6.0 (catálogo, Manager e executor aceitos) | Um operador por instalação, distribuição pública de MCPs |

Os níveis descrevem conjuntos de funcionalidades; a promoção estável de
F5.0 continua exigindo as sete subfases. Suporte a MCP no core Docker e a
Memory/Docker respeita os aceites específicos descritos acima.

## Out of Scope (Não F5.0)

- Multi-tenancy e cloud control plane.
- Marketplace com pagamentos e skills runtime privacy tiers.
- Cross-machine session migration e web push notifications.
- Daemon/bridge paralelos para a autoridade do agente e dependência
  obrigatória de Docker MCP Gateway. **Trusted Docker executor** e
  **Native MCP Manager** pertencem a [F6.0](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md);
  a superfície `MCP host-bound` vigente (ADR 0046) **não** é generalizada
  para OCI sem decisão explícita de F6.3.
- Migração automática de Journal/Heartbeat v1 ou grafos experimentais locais.
- Retomada da migração/Gateway F5 arquivados ou indexação geral de arquivos do Marco B
  sem plano/aceite próprios; épicos não aceitos do rascunho Skills Navigator.
- Purge físico Journal, TTL/GC implícito, fórmula de importance/decay ou
  limiar automático de grau positivo sem nova decisão.
- Validação Memory em Docker com volume antes da primeira estável (ADR 0022).
- Web/PWA Positronic como entrega de release (fica proposta futura em F5.F6).
- Catálogo público de MCPs e a App Store aberta (escopo ativo em
  [F6.0](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md)).
- **Serviço Premium (P1, GCP/Cloud Run/Firestore/Artifact Registry)** e
  **Custom (P2, segregado por contrato)**: só o **Serviço Público (P0)**
  pertence ao escopo F5.0.
- **Coexistência/multi-produto Percival × Positronic** com override dedicado
  para Percival em `positronic-iac`: ADR própria na organização PBLabs;
  fora deste escopo.
- **Generalização da fronteira de privilégio Docker (ADR 0046) para OCI**:
  escopo F6.3, com ADR específica de protocolo/autenticação/paths/mounts.

## Histórico desta revisão

| Data | Escopo | Resultado |
|---|---|---|
| 2026-10-25 | Retirada de deploy e testes em VPS | Upgrade/rollback passam a ser exercitados em CI ou fixture local; removidas referências de entrega futura OpenTofu e premissas de instalação em VPS. F5.F6 valida acesso entre hosts na rede local. Deploy/testes em VPS não participam das atividades, dependências ou aceites desta fase. Revisão documental, sem execução operacional. |
| 2026-10-21 | Revisão conjunta F4.0/F5.0/F6.0 | G-4.0-B explicitado no installer/G-R7/G-R15; unit de sistema de F4.0 incorporada em F5.F3; preparação de RC distinta da promoção; build de release distinto de `-dev` e política de labels/promoção explícita; Compose com senha obrigatória, provider por arquivo, porta loopback e obtenção por digest; numeração, fases responsáveis e referências históricas corrigidas. Nenhum runtime executado ou gate fechado. |
| 2026-10-21 | Alinhamento à reformulação PBLabs (`positronic-bean-IaC`) | Docker Hub reafirmado como registry público; separação de ciclos `core`/`MCPs` com dois locks; `positronic-iac` mantido como derivação do `pblabs-iac` com nota de homologação; referência ao Trusted Docker executor (gap P0 decidido em F6.3) e ao contrato MCP App; três modalidades (Público / Premium / Custom) registradas, com Premium e Custom fora do escopo F5.0; placeholders `<NAMESPACE>` preservados até homologação; coexistência Percival × Positronic preservada como fora do escopo. Sem mudança de aceite, sem execução de runtime. |
| 2026-10-19 | Extração de F5.0 a partir de F3 (revisão de 19/10/2026) | Plano novo com 7 subfases (F5.F1–F5.F7); F3.B (IaC) → F5.F2; F3.C (install/update) → F5.F4; F3.2/F3.3 (boot/release) → F5.F3/F5.F1; F3.5/F3.6/F3.7 (remoto/doc/operações) → F5.F6/F5.F7/F5.F5; gate F3B/R15 → G-R15. Conteúdo migrado sem reescrita substancial. Sem execução de build/runtime. |
| 2026-10-19 | Revisão conjunta da divisão F3/F5.0/F6.0 | Publicação RC não depende de G-R7/G-R15 ou da promoção estável. Gates instalados têm definição única em F5.F4; helpers de recuperação F5.F5 precedem o aceite final de update/recover. Seed de F3 consumido sem duplicação; correções C08–C12 revalidadas. Unit opcional oneshot evita loop de compose up -d. F6.0 entrega seu executor; Memory/Docker conserva o gate da ADR 0022. Maturidade e referências renumeradas. Revisão documental, sem execução de runtime ou fechamento de gates. |

## References

- [Guia PBLabs — IaC aberta com Docker Hub](../../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md)
  — fonte primária de F5.F1/F5.F2/F5.F4; cópia local em
  [`positronic-bean-IaC/`](file:///home/bill/Downloads/positronic-bean-IaC/).
- [Estratégia PBLabs — Distribuição de agentes e MCPs v2.0](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md)
  — três modalidades (Público / Premium / Custom), precedência sobre
  referências históricas.
- [PBLabs — Docker-First IaC Strategy v2.0](file:///home/bill/Downloads/positronic-bean-IaC/iac-docker-first-strategy_v2.0_dockerhub.md)
  — precedência, locks, separação de ciclos e ownership por ciclo (§32).
- [PBLabs — Reference Stack v0.3](file:///home/bill/Downloads/positronic-bean-IaC/stack_v0.3_dockerhub.md)
  — capacidades, isolamento, ownership e ausência de backend próprio no P0.
- [AGENTS PBLabs — IaC e Docker Hub](file:///home/bill/Downloads/positronic-bean-IaC/AGENTS.md)
  — regras invariantes: Docker Hub como registry oficial, GitHub como
  fonte, GitHub Pages opcional e WUD restrito ao core.
- [Plano F3 — Reestruturação, Dockerização, Identidade/HOME, Fork patched](../closed/POSITRONIC_F3_EXECUTION_PLAN.md)
  — fase predecessora que entrega imagem dockerizada, contratos de paths/HOME
  e F3.8 (fork patched). Publicação candidata usa F3.A/F3.8; promoção
  estável exige também os aceites F3.0.
- [Plano F4.0 — Reconciliação e prova persistente](../closed/POSITRONIC_F4_0_EXECUTION_PLAN.md)
  — arquivado em 22/10/2026 com G-4.0-B satisfeito pelo bridge nativo
  `positronic-broker-native.service`; essa unit é a referência incorporada
  em F5.F3.
- [Plano F6.0 — MCP App Store aberta](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md)
  — fase sucessora que reusa manifesto/IaC; entrega o **Native MCP Manager**
  e o **Trusted Docker executor** (gap P0 decidido por ADR em F6.3).
- [ADR 0004-ter — MCP local broker](../../decisions/0004-ter-mcp-local-broker.md)
  — autoridade local preservada; F6.0 integra via Manager, sem substituí-la.
- [ADR 0046 — MCP execution ownership](../../decisions/0046-mcp-execution-ownership.md)
  — superfície `host-bound` atual; generalização para OCI é F6.3.
- [Índice das decisões](../../decisions/README.md) e matriz de precedência em F3.
- [Revisão dos 50 documentos arquivados](../../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
  — evidências de execução, conflitos de status, entregas reutilizáveis e limites.
- [Inspeção do código atual](../../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
  — snapshot do superprojeto/fork, fontes e 23 achados de consistência.
- [Plano residual arquivado](../closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md)
  — origem dos cinco aceites F3.0.
- [Contrato operacional Journal](../../../../docs/guides/JOURNAL_MAINTENANCE.md) e
  [plano Journal](../closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md) — gates,
  autoridade, recovery e limites de produção.
- [Plano de HOME global](../closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md)
  e [paths de projetos](../closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md)
  — gates G-R15 e G-R7, respectivamente, com aceite instalado em F5.F4.
- Upstream local `install` e ferramentas de build — fontes
  de reuso, sem presumir publicação/compatibilidade Positronic.

## Adendo — uso do aceite histórico F4.0 (2026-10-22)

A [auditoria 0023](../../reports/POSITRONIC_ISSUE_0023_2026-10-22.md) preserva
G-4.0-B como evidência histórica, sem conceder aceite novo ao installer ou
G-R7/G-R15. A prova local não é uma autoridade OCI permanente. F5.F3/F5.F4
devem manter configuração de instalação própria; não reutilizar ponteiro,
env, unit ou corte de uma tentativa F4.0 encerrada. Aplicar a distinção entre
proveniência do helper e da imagem da [ADR 0048](../../decisions/0048-proof-lifecycle.md),
revalidando mudanças na candidata conforme os gates originais de F5.0.
