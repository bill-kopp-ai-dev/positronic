# Plano F6.0 — MCP App Store aberta (catálogo, executor, Native MCP Manager)

> **Superado para planejamento ativo:** este plano pressupõe agente OCI/Compose. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) adota agente nativo; consulte o plano ativo correspondente no diretório pai. Evidências e requisitos de MCP/Percival permanecem históricos ou sujeitos a reavaliação, sem mudança de infraestrutura.


> **Decisão de runtime de 2026-11-09:** a [ADR 0055](../../decisions/0055-trusted-host-docker-access.md)
> substitui a exigência de Trusted Docker executor exclusivo sem socket Engine
> no agente, inclusive nos trechos F6.3 abaixo. O agente OCI é administrador
> confiável do Docker do host; gestor, inventário, pins e gates de tools
> permanecem. O [plano de refatoração](../closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md)
> qualifica CLI/socket, ownership e migração antes da retirada da ponte Docker.
> Essa entrega não depende da App Store, não encerra F6.0 e ainda não foi implantada.

> Atualização de 2026-11-02: a remediação corrente e suas decisões/evidências
> são mantidas no [Stage-2 S2-AP](../../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Docker Hub foi adiado; supervisor separado não bloqueia esta fase. Os aceites
> históricos deste documento não qualificam o novo artefato nem autorizam deploy
> ou reboot. N2 e demais operações nativas mantêm seu escopo próprio.


- **Status:** plano ativo da MCP App Store extraída de F3.D; o [F5 Catalog/Gateway arquivado](../closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) é histórico já substituído pela ADR 0004-ter, sem reativação de migração/Gateway
- **Date:** 2026-10-19
- **Revisão:** 2026-10-21 — revisão conjunta F4.0/F5.0/F6.0: dependências do Manager/executor, responsáveis por IaC/backup, metadados de export e critérios de catálogo reconciliados; nenhum aceite fechado
- **Phase:** F6.0
- **Ambiente de execução (revisão 2026-10-25):** CI, fixtures e host local do executor. Provisionamento, deploy e testes do agente em VPS estão excluídos das atividades e dos aceites desta fase.
- **Depends:** integração/release de F6.0 requerem F3/F5.0 concluídos e deployment F5.F4. Preparação de catálogo/schema/ADR pode ocorrer antes; o executor é entrega de F6.3, usando os scripts de F5.0 como base
- **Insumo principal:** [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](../../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) — Parte II (MCP App Store) e a arquitetura do **Native MCP Manager + Trusted Docker executor** como únicos donos do lifecycle dos MCPs; complementado por [`PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md), [`iac-docker-first-strategy_v2.0_dockerhub.md`](file:///home/bill/Downloads/positronic-bean-IaC/iac-docker-first-strategy_v2.0_dockerhub.md) e [`stack_v0.3_dockerhub.md`](file:///home/bill/Downloads/positronic-bean-IaC/stack_v0.3_dockerhub.md). F6.0 é a tradução dessa parte do guia para o escopo Positronic dentro do **Serviço Público (P0)**.

## Goal

Operar a **MCP App Store aberta** do Positronic dentro do **Serviço Público
(P0)** do canal aberto da PBLabs, com:

1. um **catálogo público** (`positronic-mcp-index`) em GitHub, com fichas Markdown e manifests versionados;
2. **manifests estruturados** do **contrato MCP App** — `server.json` (padrão MCP) + **extensão PBLabs** `positronic.app.yaml` (extensão operacional) + `catalog.yaml` (índice humano/curado) + `catalog.json`/`app.json` (derivados por CI) — que identificam servidores, origens, versões aprovadas, digests e requisitos;
3. **imagens OCI** próprias publicadas no **Docker Hub** e MCPs comunitários homologados a partir do **registry original** (sem mirror obrigatório);
4. o **Native MCP Manager** do Positronic como única superfície de produto para pesquisar, inspecionar, instalar, configurar, habilitar, atualizar e remover MCPs;
5. um **Trusted Docker executor** (decidido por **ADR específica em F6.3**) que media `install/instantiate/start/stop/update/remove/inspect/list/open_stdio/close_stdio` como superfície **semanticamente limitada** e auditável, sem expor `docker.sock` irrestrito ao LLM nem ao container do agente.

Limites do canal público reafirmados pela estratégia
[`PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md):
**sem backend próprio**, **sem cobrança**, **sem autenticação comercial**,
**sem dependência obrigatória do Docker MCP Catalog nem de Cloudflare Pages**;
**GitHub Pages permanece opcional** para servir `catalog.json`/`app.json`
por HTTPS estável. F6.1 pode consumi-lo de **JSON raw** de commit pinado
caso Pages ainda não tenha sido ativado. O **escopo Premium (P1)** usa
GCP Cloud Run + Firestore + Artifact Registry e está fora deste plano;
**Custom (P2)** é entrega segregada por contrato, fora de catálogos
centrais.

A F6.0 **não cria** marketplace com pagamento, UI web da loja, mirror
automático de terceiros, backend de billing/auth, dependência de Docker MCP
Catalog oficial nem WUD como gerente de MCPs. WUD, quando adotado, **fica
restrito ao `core`** (Compose / `deployment.lock`) — **nunca** observa
containers MCP. F6.0 preserva a **ADR 0004-ter** (broker Positronic local
com Docker Engine/CLI, inventário/perfis v2, imagem local fixa e
`--pull=never`) e **adiciona** a parte de distribuição aberta.

Esta revisão é documental. Resultados de testes/smokes citados são históricos;
os relatórios e snapshots remanescentes em
[`reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md`](../../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
e [`reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md`](../../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
permanecem como evidência. Os achados C08/C09/C19/C20 são do snapshot de 17/10; esta revisão
confere seus contratos e dependências com F4.0/F5.0, sem executar runtime
ou declarar as correções implementadas.

## Precedência das decisões e resultado da auditoria

Aplicam-se as revisões normativas de cada ADR e as substituições explícitas,
conforme matriz em
[`POSITRONIC_F3_EXECUTION_PLAN.md`](../closed/POSITRONIC_F3_EXECUTION_PLAN.md#precedência-das-decisões-e-resultado-da-auditoria).
Os pontos com impacto específico em F6.0:

| Decisão | Contrato vigente e impacto em F6.0 |
|---|---|
| [0001](../../decisions/0001-fork-strategy.md) | Catálogo de MCPs próprios segue o mesmo controle de origem que o resto do Positronic; sem rebranding de terceiros. |
| [0003](../../decisions/0003-server-mode.md) | `opencode serve` é a autoridade do agente. O **Trusted Docker executor** de F6.3 só medeia Docker/sessões autorizadas, com ADR própria; não cria outro daemon de agente nem concorre com `positronicd` (que continua proibido). |
| [0004-ter](../../decisions/0004-ter-mcp-local-broker.md) | Broker Positronic com inventário/perfis v2, imagem local fixa e `--pull=never`; instalação desativada. F6.0 **adiciona** o Native MCP Manager e o Trusted Docker executor; **não** substitui o broker. O inventário local permanece autoridade dentro do Manager. |
| [0006](../../decisions/0006-permissive-default.md), [0011](../../decisions/0011-policy-hierarchy.md) | `deny` explícito prevalece; audit append-only sem payloads/segredos; rotação/retenção do audit é entrega de F5.F5. |
| [0017](../../decisions/0017-global-agent-runtime.md) | `LocalOperator` continua exclusivo in-process; admin MCP usa `x-positronic-operator`, não LocalOperator. |
| [0029](../../decisions/0029-process-exitcode-preservation.md) | Códigos de saída específicos preservados no Manager/executor; rollback explícito do CI não é garantia. |
| [0046](../../decisions/0046-mcp-execution-ownership.md) | Superfície `MCP host-bound` atual (issue 0015); F6.3 generaliza para OCI por **ADR específica** (protocolo, autenticação, paths/mounts, recovery, transporte), sem assumir a equivalência entre os dois modos. |
| [0004-ter](../../decisions/0004-ter-mcp-local-broker.md) e achado C09 | Snapshots MCP copiam configuração privada e podem conter credenciais; não incluem imagens ou conteúdo dos mounts. F5.F5 cobre backup operacional. Não atribuir a eles ACL/intents/outbox do Journal. |

Notas adicionais da reformulação PBLabs (`positronic-bean-IaC`):

- **Docker Hub** é o **registry oficial principal** das imagens PBLabs (agentes e MCPs); GHCR permanece apenas como upstream alternativo homologado, sem mirror obrigatório.
- **WUD fica restrito ao `core`** quando adotado; nunca observa containers MCP.
- **Trusted Docker executor** é a única superfície para operações Docker de MCPs, auditável e sem `docker.sock` irrestrito; ADR específica de protocolo/autenticação/paths/mounts precede a implementação.
- **Contrato MCP App** (`server.json` + `positronic.app.yaml` + `catalog.yaml`/`catalog.json`/`app.json`) define identidade, runtime, compatibilidade, permissões declaradas (não impostas) e proveniência.
- **`positronic-mcp-index` é o catálogo oficial de referência** da PBLabs para o **Serviço Público (P0)**; Premium/Custom são P1/P2 fora do escopo de F6.0.

## Filosofia e limites da MCP App Store

Esta seção reflete o alinhamento da F6.0 com a Parte II do guia PBLabs e
com a estratégia `PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`. As
decisões ainda pendentes (nome/identidade dos MCPs próprios, schema final
da extensão PBLabs, origem/digest, curadoria, **ADR** do Trusted Docker
executor, transporte `stdio` confiável) **permanecem pendentes** até
homologação; placeholders `<NAMESPACE>` permanecem válidos como tal.

- **Sem backend próprio:** não há API proprietária, banco de marketplace,
  login PBLabs nem cobrança. O **canal oficial** é o **Docker Hub público**
  + GitHub (catálogo); **GitHub Pages é publicação HTTPS opcional** de
  `catalog.json`/`app.json`. Para a PoC inicial, o consumo pode usar
  **JSON raw de commit pinado** sem tratar o endpoint Pages como definitivo.
- **Catálogo é apenas catálogo:** GitHub descreve, valida e publica
  `catalog.json`/`app.json`; o Docker Hub armazena imagens; o **Native MCP
  Manager** é o único dono do lifecycle dos MCPs que ele instala. **WUD,
  se usado, fica restrito ao `core` (agente)** — nunca aos MCPs. Dois
  gerenciadores disputando o mesmo container MCP é proibido.
- **Compatibilidade com broker local:** o inventário em
  `$POSITRONIC_HOME/mcp/registry.json` (ADR 0004-ter) **permanece** como
  autoridade local dentro do Manager. F6.0 **adiciona** distribuição e um
  adaptador para o executor; o broker mantém o controle de execução e o
  `mcp/registry.json` continua identificando `enabled: false` para
  uma instalação nova.
- **Fronteira de privilégios:** o **Trusted Docker executor** é
  semanticamente limitado
  (`install/instantiate/start/stop/update/remove/inspect/list/open_stdio/
  close_stdio`) e **não** é uma API genérica de operações Docker. A
  escolha concreta (daemon host, broker local por Unix socket autenticado,
  helper privilegiado, ...) é um **gap de engenharia P0** do guia
  e entra como ADR específica antes da implementação (F6.3). Nenhuma
  declaração do catálogo ou pedido do LLM concede privilégios; o
  executor só opera containers vinculados à instalação autorizada.
- **Transporte:** começar com `stdio` exercitado em prova ponta a ponta
  real; F6.0 não afirma suporte automático do Docker Engine ao contrato
  MCP. `http`/`sse` ficam fora de escopo até ADR e prova próprias.
- **Proveniência:** checksums, SBOM, provenance e `release-manifest.json`
  vêm de F5.F2; assinatura/cosign depende da estratégia ainda aberta.
  Não anunciar assinatura verificada enquanto ela não estiver
  implementada e exercitada.
- **Opt-in:** distribuir imagens/templates MCP não habilita nenhuma
  instalação por default; toda instalação inicia desativada; ativação
  requer gates de scope, configuração, presença da imagem e allowlist.

## Reuso e pré-requisitos existentes

| Componente | Fonte disponível | Trabalho de F6.0 |
|---|---|---|
| Broker MCP v2 | [`@positronic/mcp-docker`](../../../../packages/positronic-mcp-docker) (path atual do monorepo pós-F3.8) e [plano MCP](../closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | Usar o package portado por F3.8; ativação e inventário continuam nos serviços do broker |
| Catálogo arquivado | [`closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md`](../closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) | Histórico de Gateway/migração; preservado como referência, não como gate do broker local |
| Editor guiado de setup | [`closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md`](../closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) | Reusado para obter imagens distribuídas; download não dispensa configuração |
| Imagem dockerizada | [Plano F3](../closed/POSITRONIC_F3_EXECUTION_PLAN.md) (F3.A) | Imagem Positronic serve como runtime do Manager; o container do agente é o que hospeda o broker |
| Contrato MCP App | [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) §§12–§14 + [`PBLabs_MCP_Distribution_Services_Strategy_v2.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md) §6 | Adotar `server.json` (padrão MCP) + extensão PBLabs `positronic.app.yaml` + `catalog.yaml`/`catalog.json`/`app.json`; validar contra JSON Schema antes de publicar |
| Trusted Docker executor | [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) §14 + ADR a fechar em F6.3 | ADR específica: protocolo, autenticação, paths/mounts, recovery; superfície semanticamente limitada; sem `docker.sock` irrestrito |
| IaC e lock | [Plano F5.0](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md) (F5.F2/F5.F4) | Reusar o workflow nas imagens MCP e ampliar a IaC em F6.0. `deployment.lock` continua exclusivo do core; MCPs usam inventário/perfis e export `capabilities.lock`. `positronic-iac` é a derivação Positronic do `pblabs-iac` proposto pelo guia até homologação do nome público |
| Multi-produto (Percival) | [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) §5 + §15 | F6.0 foca Positronic; coexistência/multi-produto com `percival.override.yml` permanece fora deste escopo (ADR própria na organização PBLabs) |

## Base entregue conforme os planos executados

A matriz completa da [revisão](../../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
detalha o status de cada plano arquivado. Para F6.0, valem em particular:

- [MCP v2](../closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — broker/administração v2,
  configuração guiada, preview/apply/recovery/refreshKey e quatro servidores
  chamados em smoke v2. F3.0.1: fixture CI e percurso completo pela TUI real;
  **catálogo público** ativo em F6.0.
- [Transições MCP](../closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) —
  ampliação/redução de scope com revisão, confirmação tipada, idempotência e
  snapshots/journal de transição (ADR 0004-ter). F6.0 preserva essas garantias.
- [Editor guiado de setup](../closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) —
  descoberta de tools via rascunho de rede/mounts, seleção explícita e
  salvamento sem tools como `pending-tools`. F6.0 reusa o fluxo ao obter imagens
  distribuídas.
- [HOME/Harness](../closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) e
  [Harness funcional/visual](../closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) —
  identidade/contexto, editor CAS/snapshots, leitura/busca e smoke em processos
  loopback separados. F6.0 não toca o Harness.

O [rascunho histórico F5 Catalog/Gateway arquivado](../closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) trata
de migração/Gateway e **não** é gate do broker local; F6.0 o preserva apenas
como histórico. A revisão do código (C08/C09) já sinalizou que a prévia MCP
inclui `ServerConfig.env` e que snapshots podem conter credenciais; F6.0
revalida as correções locais de F3 e a proteção operacional de F5.0 na nova
superfície, sem tratar isso como código já corrigido nesta revisão.

## Estado real do código e lacunas a tratar em F6.0

A inspeção estática registrada em
[`reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md`](../../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
permanece como snapshot e fonte de cada achado. Esta tabela diferencia
requisito normativo de garantia já implementada, com foco em F6.0.

| Achados | Estado observado | Consequência para execução de F6.0 |
|---|---|---|
| C08/C09 | No snapshot, prévia MCP inclui `ServerConfig.env` e snapshots podem conter segredos | F3 é dono da correção local/CAS; F5.0 protege backup; F6.0 demonstra que o novo Manager/executor mantém a redaction e as permissões |
| C14–C16 | Rotas/comandos e parte do refactor Skills já existem; bootstrap-only só orienta o operador | Publicar nomes reais e distinguir CLI headless de fluxo conversacional; aplicar ao catálogo MCP |
| C19/C20 | TUI/MCP/Harness usam autoridades distintas; `LocalOperator` continua exclusivo in-process | Admin MCP via `x-positronic-operator`; sem inferir LocalOperator de bearer/Basic |

Na execução, conferir quais achados do snapshot permanecem na candidata,
corrigir os abertos e revalidar os já tratados. Esta revisão altera o plano. Os ADRs não são relaxados para acomodar C08/C09.
As marcas de implementação anterior significam presença de mecanismos, sem
certificar conformidade integral nesses pontos.

## Entregas F6.0

A F6.0 é organizada em **três subfases** alinhadas à MCP App Store aberta.
Cada subfase tem escopo próprio, critério de saída próprio e DoD próprio, e
F6.0 só encerra com as três fechadas.

| Subfase | Objetivo | Critério de saída |
|---|---|---|
| **F6.1 — Catálogo público (`positronic-mcp-index`)** | Repositório GitHub público com `catalog.yaml`, schema versionado, validadores, `catalog.json`/`app.json` derivados por CI, GitHub Pages opcional | Catálogo público com dois MCPs próprios e um MCP comunitário curado, validado por CI |
| **F6.2 — Native MCP Manager** | Superfície semântica §14.1 do guia, autorização, consentimento, gravação de `capabilities.lock`, integração com broker v2 | Manager instalado; `search/inspect/install/configure/enable/disable/check_updates/request_update/remove` exercitados ponta a ponta |
| **F6.3 — Executor host restrito (Trusted Docker) + transporte `stdio`** | Trusted Docker executor com API semanticamente limitada; `stdio` ponta a ponta; ADR de protocolo/autenticação/paths/mounts **antes** da implementação, declarando a relação com a ADR 0046 | ADR aprovada; executor validado; `install/instantiate/start/stop/update/remove` mediados sem `docker.sock` irrestrito; `stdio` demonstrado por testes com handshake real |

A preparação do catálogo/schema (F6.1) e da ADR do executor (F6.3) pode
ocorrer em paralelo a F3/F5.0, sem anunciar instalação integrada. O catálogo
fecha com imagens verificadas e smokes isolados; não exige o executor.
A ADR do Trusted Docker executor **antecede** qualquer integração F6.2/F6.3
no deployment. Após a ADR, construir uma prova vertical F6.3 com o broker
e um MCP; então integrar a superfície F6.2 e completar os ensaios de
ambos no deployment. F6.2/F6.3 podem evoluir juntos; seu aceite final
usa o mesmo conjunto de revisões/digests. Nenhuma etapa exige que a
seguinte já esteja fechada.
G-R7/G-R15 são entradas aceitas em F5.0; repetir apenas se a nova release
alterar seus contratos. A integração e a release F6.0 exigem F3/F5.0 fechados.

### F6.1 — Catálogo público (`positronic-mcp-index`)

**Objetivo:** publicar o **catálogo aberto** da MCP App Store do Positronic:
repositório GitHub público, schema versionado, validadores, `catalog.json`/
`app.json` derivados por CI e GitHub Pages opcional. F6.1 **não** introduz
backend, billing, autenticação comercial ou rating público; é apenas índice
público de MCPs próprios e curados.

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
automatizados, hospedagem SaaS de MCPs nem backend de banco. O executor
no host da instalação continua no escopo de F6.3. Estar no
Docker MCP Catalog oficial é **opcional**; não é pré-requisito.

**Repositório do índice (adaptação do §11.1):**

```text
positronic-mcp-index/
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
├── catalog.yaml
├── schemas/
│   └── positronic-mcp-app.schema.json   # JSON Schema da extensão PBLabs
├── servers/
│   ├── <primeiro>/
│   │   ├── README.md                    # ficha humana completa
│   │   ├── server.json                  # padrão MCP, quando aplicável
│   │   └── positronic.app.yaml          # extensão PBLabs (runtime/compat/segurança)
│   └── <segundo>/
│       ├── README.md
│       ├── server.json
│       └── positronic.app.yaml
├── public/
│   ├── .nojekyll
│   ├── catalog.json                     # gerado por CI
│   └── apps/<id>/app.json               # gerado por CI
├── scripts/
│   ├── validate.py
│   ├── generate_catalog.py
│   └── verify_oci.py
└── .github/workflows/
    ├── validate-catalog.yml
    └── publish-pages.yml
```

**Contrato MCP App.** Cada entrada combina `server.json` (padrão MCP,
quando existente para MCPs próprios) com a extensão PBLabs
`positronic.app.yaml`. Para MCPs comunitários, **referenciar** o
`server.json` original do upstream quando houver, sem criar um
arquivo falsamente atribuído ao publicador.

**Schema interno `positronic.app.yaml` (adaptação do §12.2):**

```yaml
schema_version: "0.1"
id: positronic.<id>
mcp_name: <server.json name>
version: 1.0.0
publisher: positronic
source_class: official

distribution:
  registry: docker.io                 # registry oficial principal PBLabs
  image: docker.io/<NAMESPACE>/<repo>
  tag: 1.0.0
  digest: "sha256:<DIGEST_REAL_VERIFICADO>"

runtime:
  transport: stdio
  startup: on-demand

compatibility:
  products: [positronic]             # até homologação multi-produto (Percival)
  platforms: [linux/amd64]

resources:
  memory_mb: 512
  cpus: 0.5

configuration:
  required_secrets: []                # somente nomes, sem valores
  writable_data: false

security:
  needs_network: true                 # descreve, não configura firewall
  requested_mounts: []

review:
  status: approved
  last_reviewed: "<DATA_REAL_DA_REVISAO>"   # ISO date homologada
```

`<NAMESPACE>` permanece placeholder até homologação da organização
Docker Hub controladora. `needs_network` **descreve** uma necessidade;
não configura firewall nem impõe autorização. Entrada comunitária usa
`source_class: community` e a imagem upstream real, **sem rebranding**.
Validadores recusam placeholders, IDs duplicados, digests/imagens/plataformas
inconsistentes e entradas não homologadas; fixar commit/release do índice
e origem na instalação. `review.status: approved` registra a curadoria do
índice, sem aprovar grants, rede, mounts ou secrets no host do operador.
GitHub Pages é opcional; consumo inicial pode usar JSON raw de commit fixo,
sem tratar URLs GitHub `blob` como endpoints JSON.

**Out of scope em F6.1:** marketplace com pagamento; UI web da loja;
mirror automático de terceiros em `docker.io/<NAMESPACE>/*`; WUD como
gerente de MCPs; `linux/arm64`; backend de billing/auth; Docker MCP
Catalog oficial como pré-requisito; modalidades Premium (P1) e Custom (P2).

**Critério de saída:** repositório público `positronic-mcp-index` com
README, política de curadoria, schema versionado, validadores, dois
MCPs próprios e um MCP comunitário curado; `catalog.json`/`app.json`
gerados por CI.

**DoD de F6.1:**

- [ ] Repositório público `positronic-mcp-index` com README, CONTRIBUTING,
      SECURITY, `catalog.yaml`, `schemas/positronic-mcp-app.schema.json`,
      `servers/<id>/README.md` e `servers/<id>/positronic.app.yaml`;
      `server.json` quando existente/aplicável, preservando a autoria upstream
      para entradas comunitárias, conforme o contrato acima.
- [ ] `<NAMESPACE>` homologado antes de qualquer publicação (fase P0-A do
      guia); nenhuma identidade inventada para substituir o placeholder.
- [ ] Scripts `validate.py`, `generate_catalog.py`, `verify_oci.py`
      exercitam o schema e geram `public/catalog.json` e
      `public/apps/<id>/app.json` por CI.
- [ ] Workflow `validate-catalog.yml` obrigatório; `publish-pages.yml`
      configurado somente se Pages for habilitado. Sem Pages, JSON de
      release/commit fixo tem URL operacional documentada.
- [ ] Pelo menos **dois MCPs próprios** com `positronic.app.yaml` válidos
      e imagens publicadas no Docker Hub com pull anônimo + handshake/teste
      real em host descartável pelo broker/cliente MCP, sem exigir o
      executor F6.3. F6.0 reutiliza o workflow de F5.F2 nesses repositórios;
      o ensaio instalado completo pertence a F6.2/F6.3.
- [ ] Pelo menos **um MCP comunitário** com `source_class: community` e
      `image` apontando para o registry original, sem rebranding nem
      mirror Positronic; digest/plataforma e handshake real de baixo risco
      verificados em host descartável, com evidência de curadoria.
- [ ] Placeholders e metadados inconsistentes recusados; revisão do índice,
      imagem/digest/plataforma e evidência de curadoria rastreáveis.

### F6.2 — Native MCP Manager

**Objetivo:** entregar a **superfície de produto** que pesquisa, inspeciona,
instala, configura, habilita, desabilita, atualiza e remove MCPs. O Native
MCP Manager é o **único dono do lifecycle** dos MCPs que ele instala; o
broker v2 (ADR 0004-ter) integra esse Manager e conserva autorização,
configuração, ativação e controle das sessões MCP; o catálogo não introduz
um segundo controlador de containers ou um segundo estado `enabled`.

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

**Dono do lifecycle e fonte de verdade:**

Native MCP Manager é o nome da superfície de produto que compõe catálogo, os
serviços do broker v2 e o adaptador de execução restrito. O broker integra
esse Manager e conserva autorização, configuração, ativação e controle das
sessões MCP; o catálogo não introduz um segundo controlador de containers
ou um segundo estado `enabled`. CLI, TUI e HTTP passam pelos mesmos
serviços e revisões.

| Responsabilidade | Autoridade |
|---|---|
| Curadoria e releases disponíveis | Catálogo versionado; descoberta não altera o inventário |
| Instalações, scopes, perfis, allowlists e ativação | Inventário/perfis v2 e serviços do broker existentes |
| Associação app/release do catálogo → instalação local | Metadados privados vinculados ao ID/revisão do inventário; formato e recuperação definidos antes de implementar |
| Pull/inspeção e operações Docker autorizadas | Executor restrito chamado pelo broker; não decide grants ou ativação |
| Sessão stdio/handshake/cancelamento/restart | Broker via adaptador do executor; nenhum `docker run` concorrente pelo catálogo |
| `capabilities.lock` | Export consistente do estado do broker e revisões observadas; não é outra fonte de ativação |

A tabela acima é a separação de ownership da §32 da estratégia
Docker-first: cada ciclo tem um dono e um conjunto de alterações. O
Manager **não** toca no Compose do core, e WUD — se adotado — permanece
restrito ao core e nunca
torna-se dono de um container MCP gerenciado.

Fluxo de integração: selecionar app/digest → revisar requisitos e política
local → executor obtém/verifica imagem → serviço existente registra
instalação v2 desativada e associação de origem → configuração/descoberta
de tools/allowlist → ativação explícita → broker invoca a imagem local com
`--pull=never` pelo executor. Falhas não publicam um registro ativado ou
uma versão parcialmente atualizada. Update/remove usam o mesmo ID,
revisões, idempotência e recuperação; remoção interrompe a sessão e remove
o container gerenciado, preservando dados montados, credenciais e imagens
compartilhadas. Excluir esses dados exige ação e confirmação próprias.

Ordem de entrega: catálogo/schema e a superfície do Manager podem ser
preparados antes do fechamento de F6.3. O `install` integrado só é
exercitado após a ADR e a prova vertical do executor restrito; não exige
que todos os aceites F6.3 já estejam concluídos. F6.2/F6.3 fecham sobre a
mesma candidata, sem caminho Docker genérico provisório (P0-F do guia).

**`capabilities.lock` (adaptação do §14.5):**

Exemplo de export após ativação explícita; uma instalação nova começa
com `enabled: false` e não herda a aprovação local deste exemplo.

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
    catalog_revision: <COMMIT_DO_INDICE_VERIFICADO>
    installation_id: <ID_LOCAL_DA_INSTALACAO>
    inventory_revision: <REVISAO_OBSERVADA_DO_INVENTARIO>
    profile_revision: <REVISAO_OBSERVADA_DO_PERFIL>
```

O estado operacional pode exigir um banco/arquivo local ao agente;
`capabilities.lock` é export auditável e reconciliável. **Não** inclui
valores de secrets, tokens de registry ou configurações privadas.
Sua exportação registra a revisão do inventário/perfis usada; divergência
com o estado atual exige diagnóstico/revalidação. Recuperar o export não
ativa servidores nem substitui a recuperação privada da ADR 0004-ter.

**Compatibilidade com a ADR 0004-ter (MCP local broker):**

O inventário em `$POSITRONIC_HOME/mcp/registry.json` e seus perfis v2
(ADR 0004-ter) continuam como autoridade local dentro do Manager. F6.0
adiciona distribuição e um adaptador para o executor; o broker mantém
o controle de execução. A ativação
local continua exigindo: scope Global/Local, configuração por projeto,
presença da imagem e allowlist; toda instalação inicia desativada;
TUI é a interface primária; HTTP mutante exige credencial administrativa
distinta do bearer remoto. Snapshots continuam privados (C09); a omissão
de `env` inline na prévia HTTP exige a correção C08 antes de seu aceite.

**Out of scope em F6.2:** marketplace com pagamento; UI web da loja;
mirror automático de terceiros em `docker.io/<NAMESPACE>/*`; WUD como
gerente de MCPs; `linux/arm64`; backend de billing/auth; Docker MCP
Catalog oficial como pré-requisito; modalidades **Premium (P1)** e
**Custom (P2)** da estratégia de distribuição — F6.0 cobre apenas o
**Serviço Público (P0)**.

**Critério de saída:** Native MCP Manager expõe a superfície de §14.1;
`install/update/remove` mediados pelo executor; `capabilities.lock`
persistido; `enable/disable` não criam controladores concorrentes; broker
v2 integra o Manager como autoridade local; o Manager (nome de package a
definir) é exercitado via TUI real e CLI headless; nenhum `docker run`
concorrente ao broker; nenhuma ativação implícita por instalação.

**DoD de F6.2:**

- [ ] Native MCP Manager instalado dentro do container do agente
      (imagem Positronic) com a superfície de §14.1 implementada:
      `search_mcp_apps`, `get_mcp_app`, `list_installed_mcp_apps`,
      `inspect_mcp_requirements`, `install_mcp_app`, `configure_mcp_app`,
      `enable_mcp_app`, `disable_mcp_app`, `get_mcp_app_status`,
      `check_mcp_updates`, `request_mcp_update` e `remove_mcp_app`.
- [ ] Separação entre autorização do usuário, contexto LLM, validação
      de catálogo e operações confiáveis no Docker Engine. O LLM pode
      propor pedidos sem adquirir credencial administrativa ou acesso
      direto/genérico ao executor; autorização local é revalidada.
- [ ] Integração com o broker v2 (ADR 0004-ter): inventário/perfis v2
      continuam autoridade local; `capabilities.lock` é export auditável
      consistente com o estado do broker, sem secrets, tokens de registry
      ou configurações privadas.
- [ ] Toda instalação inicia desativada; ativação requer scope
      Global/Local, configuração por projeto, presença da imagem e
      allowlist; TUI é a interface primária; HTTP mutante exige
      credencial administrativa distinta do bearer remoto.
- [ ] `update`/`remove` usam o mesmo ID, revisões, idempotência e
      recuperação; remoção interrompe a sessão, remove o container
      gerenciado e preserva dados montados, credenciais e imagens
      compartilhadas; excluir esses dados exige ação e confirmação
      próprias.
- [ ] Exercitação ponta a ponta via TUI real e CLI headless em smoke
      v2 com pelo menos dois MCPs próprios e um comunitário, cobrindo
      `install/configure/enable/disable/check_updates/request_update/remove`.
- [ ] Update real para segundo digest homologado e falha de update
      ensaiados; rollback preserva dados/revisões e revalida grants e
      allowlist. `capabilities.lock` é reconstruído do estado confirmado,
      sem ativar servidor por importar um export antigo.
- [ ] Correção C08 de F3 revalidada em TUI/HTTP/CLI: prévias públicas
      omitem valores de credenciais/`env` em todos os casos, preservando
      o fingerprint/CAS privado. A proteção não depende do conteúdo de
      um snapshot nem é dispensada por token administrativo.

### F6.3 — Executor host restrito + transporte `stdio`

**Objetivo:** entregar o **Trusted Docker executor** — fronteira de
privilégio listada como *gap P0 prioritário* no guia de implementação
(§0.3) e exigida pela §14.3 — que media o lifecycle dos containers MCP
**sem expor `docker.sock` irrestrito ao LLM nem ao container do agente**,
com `stdio` ponta a ponta exercitado em prova real. A ADR de protocolo,
autenticação, paths e mounts é **pré-requisito de implementação**, não
artefato paralelo: nenhum código do executor começa antes da aprovação.
F6.3 **não** afirma suporte automático do Docker Engine ao contrato MCP;
o transporte começa com `stdio` validado e os demais transportes (HTTP,
SSE) ficam fora de escopo até ADR e prova próprias.

**Executor host restrito (adaptação do §14.3 e da North Star §53):**

A superfície é semanticamente limitada e não é um wrapper genérico do
Docker CLI/Engine. O vocabulário abaixo é a superfície canônica do plano
(`install/instantiate/start/stop/update/remove/inspect/list/open_stdio/
close_stdio`), que cobre o ciclo de ownership da §32 da estratégia
Docker-first (`install/configure/start/stop/update/remove/rollback`)
acrescentando as operações de inspeção e de sessão exigidas pelo
broker:

```text
install(installation_id, approved_manifest_id, digest, policy_revision)
instantiate(installation_id, profile_revision)   # materializa container MCP
start(installation_id)
stop(installation_id)
update(installation_id, new_digest, policy_revision)
remove(installation_id)  # preserva dados, credenciais e imagens
inspect(installation_id) -> runtime metadata (sem segredos)
list(scope) -> instalações visíveis ao chamador autorizado
open_stdio(installation_id, profile_revision) -> session_handle
close_stdio(session_handle)
```

Assinaturas acima são propostas a fechar na ADR. `instantiate` e `start`
são separados de propósito: o ciclo MCP gerenciado é do **Native MCP
Manager** e o Compose do core nunca participa dele. Cada operação é vinculada
ao ID local da instalação, revisão de perfil/política e ownership do
container; um ID de app do catálogo sozinho não identifica instalações
com scopes/projetos diferentes. Abrir/fechar sessão só inicia ou encerra o
entrypoint MCP homologado para esse registro. O canal transporta bytes
stdin/stdout/stderr com limites, cancelamento e timeout; não aceita
comando shell, `docker exec` genérico ou IDs de containers de outro dono.
Remoção de dados persistentes fica fora dessa API inicial e requer ação
operador-only com confirmação própria.
O contrato também preserva descoberta de tools por rascunho: uma sessão
temporária de setup exige credencial administrativa e política validada,
permite initialize/tools-list e não concede invocação de tools ao LLM nem
ativa a instalação. Vincular o propósito/revisão ao handle e fechar a
sessão ao terminar a descoberta ou invalidar o rascunho.

A escolha concreta entre daemon host, broker local por Unix socket
autenticado, helper privilegiado ou solução equivalente é **gap de
engenharia P0** do guia e exige ADR específica de protocolo,
autenticação, paths e mounts **antes** da implementação.
A ADR explicita a extensão da 0004-ter, provisionamento/rotação de
credenciais do helper, boot/shutdown, recovery e protocolo de sessão.
O helper valida por conta própria identidade do chamador e a política
local aprovada, digest, paths canônicos, mounts, secrets e limites.
Receber um objeto chamado `validated_runtime_policy` não comprova
autorização. Nenhuma declaração do catálogo ou pedido do LLM concede
privilégios; o helper só opera containers vinculados à instalação autorizada.

**Restrições obrigatórias do executor:**

- API semanticamente limitada ao lifecycle e sessões acima; nenhuma operação
  Docker arbitrária (`run`, `exec`, `pull` sem digest validado,
  `rm`/`stop` sobre containers sem ownership comprovado ou sem autorização
  para a operação semântica `remove`/`stop` correspondente).
- Install/update obtêm a imagem por digest aprovado em operação separada.
  Abrir sessão exige imagem local inspecionada e usa `--pull=never`, sem
  pull implícito durante invocação; nenhuma tag mutável aceita em runtime.
- `docker.sock` **não** é exposto ao container do agente nem ao LLM;
  a mediação é por superfície autenticada (helper privilegiado, broker
  subsystem ou equivalente decidido por ADR).
- Argumentos de runtime derivados exclusivamente de
  `validated_runtime_policy` (memória, cpus, mounts aprovados,
  capabilities e network mode), revalidados no executor. Secrets entram
  por referências privadas resolvidas no host; valores não entram em
  manifests, prévias ou exports. Perfis existentes com env inline continuam
  privados, sujeitos à compatibilidade definida pela ADR, sem vazamento.
- Logs e audit sem payloads nem segredos (ADR 0006/0011); toda
  operação do executor grava entrada append-only com
  IDs da instalação/manifesto, digest, revisão/hash da política e resultado,
  sem serializar perfis privados ou o conteúdo da política de execução.
- Falha de validação, autenticação ou digest não publica estado
  ativado nem versão parcialmente atualizada; recuperação idempotente.

**Transporte `stdio` (adaptação do §14.4):**

- Containers MCP lançados pelo executor são invocados pelo broker por
  um canal stdio mediado e autenticado; handshake exercitado em prova ponta a ponta
  real (não stub) com pelo menos dois MCPs próprios.
- Manter um container `running` **não** realiza handshake MCP: a prova
  exige `initialize` + `tools/list` (e ao menos uma chamada de baixo
  risco) atravessando a ponte de sessão, com limpeza de processos e
  tratamento de stderr explicitamente.
- Cancelamento, restart, timeout, backpressure e encerramento de sessão
  exercitados, incluindo disable, transição de scope e crash do core/helper.
  Revogação/deny são rechecados no broker por chamada; nenhuma sessão
  órfã ou execução concorrente substitui esse controle.
- Suporte a `http`/`sse` fora de escopo até ADR e prova próprias.

**Compatibilidade com a ADR 0004-ter:**

- Imagem local fixa e `--pull=never` preservados; o executor usa o
  digest do catálogo e o broker mantém o controle da sessão.
- Sessão MCP iniciada pelo executor via broker; nenhum caminho paralelo
  de execução fora do broker.
- Remoção de imagem Positronic-base ou imagens compartilhadas exige
  confirmação explícita; nada é removido por padrão.

**Distinção obrigatória entre ADR 0046 e F6.3:**

- A ADR 0046 cobre a execução MCP **host-bound** no host atual
  (processo, ownership e CID no host). F6.3 **generaliza a fronteira
  para OCI**, mas **não assume equivalência** entre os dois modos: são
  superfícies distintas, com contratos de autorização, paths e recovery
  próprios.
- A generalização **não** é uma extensão silenciosa da 0046. Ela exige
  ADR própria que declare explicitamente a relação com a 0046 e o que
  muda quando o processo deixa de rodar no host do operador.
- Até essa ADR ser aprovada e implementada, o comportamento continua o
  da 0046 e novas instalações permanecem marcadas
  `enabled: false` em `mcp/registry.json`. Instalar, descobrir catálogo ou
  importar export nunca ativa; após F6.2/F6.3, somente `enable` explícito
  e autorizado pode mudar esse estado pelos serviços do broker.
- `install` bem-sucedido do executor **não** implica ativação: ativação
  é decisão do Native MCP Manager (F6.2) contra o broker local.

**Out of scope em F6.3:** UI web da loja; `docker.sock` exposto ao
container do agente ou ao LLM; wrapper genérico do Docker CLI/Engine;
transportes `http`/`sse`; `linux/arm64`; assinatura/cosign automática;
mirror Positronic de imagens comunitárias; WUD como gerente de MCPs;
WUD como dono de containers MCP gerenciados (§32 da estratégia
Docker-first);
modalidades Premium (P1) e Custom (P2).

**Critério de saída:** executor validado com ADR de protocolo/
autenticação/paths/mounts aprovada e implementada; `install/instantiate/
start/stop/update/remove` mediados sem `docker.sock` irrestrito;
`stdio` demonstrado por testes ponta a ponta com handshake real; audit
append-only exercitado sem payloads.

**DoD de F6.3:**

- [ ] ADR específica do executor **aprovada antes da implementação**:
      protocolo, autenticação, instalação, boot/shutdown, recuperação,
      transporte `stdio` e mapeamento de paths core↔host. Mounts
      validados no host do executor; um path do container core não é
      automaticamente um path autorizado no host.
- [ ] ADR de paths/mounts declara o **escopo de acesso do core ao host**
      como escolha explícita e versionada do operador — mínima, por projeto
      ou acesso integral — e define o que cada escopo enxerga, o que é
      legível vs gravável e o mapeamento core↔host. O escopo não altera os
      invariantes de hardening (`read_only`, `cap_drop: ALL`,
      `no-new-privileges`, sem `docker.sock`). Cada opção tem seus limites
      declarados na ADR, sem ampliar acesso por omissão. Ver
      [Escopo de acesso do core ao host](#riscos--pendências).
- [ ] ADR declara a relação com a [ADR 0046](../../decisions/0046-mcp-execution-ownership.md)
      de forma explícita: o que muda quando o MCP deixa de rodar no host
      do operador, o que permanece igual e quais invariantes (ownership,
      `--pull=never`, digest fixo, controle de sessão no broker)
      sobrevivem à generalização OCI.
- [ ] Executor restrito medeia `install/instantiate/start/stop/update/
      remove` apenas com digest aprovado e política local validada;
      obtenção da imagem é separada da ativação. Invocação usa imagem
      inspecionada e `--pull=never`, sem buscar imagem ausente
      implicitamente.
- [ ] Executor **não** cria nem gerencia containers do core; o Compose
      continua sendo o único dono do core e o Native MCP Manager o único
      dono dos containers MCP gerenciados. Nenhum caminho deixa dois
      donos para o mesmo container.
- [ ] `docker.sock` não exposto ao container do agente nem ao LLM; a
      mediação é por superfície autenticada decidida pela ADR.
- [ ] Argumentos de runtime derivados exclusivamente de
      política aprovada e revalidada no executor; secrets privados,
      capabilities e resource limits respeitados. Pedido forjado ou
      acesso a instalação/mount/container de outro dono é recusado.
- [ ] Transporte `stdio` ponta a ponta demonstrado em testes com
      handshake real (`initialize` + `tools/list` + chamada de baixo
      risco), cancelamento, restart e timeout para pelo menos
      dois MCPs próprios. Um container `running` sem handshake não conta
      como prova.
- [ ] Canal de sessão autenticado por instalação/revisão, com limites,
      backpressure e fechamento seguro em disable, mudança de scope e
      crash; chamadas continuam sujeitas ao gate do broker.
- [ ] Audit append-only exercitado para todas as operações do
      executor, sem payloads nem segredos; `capabilities.lock`
      reconciliado após cada `install/update/remove`.
- [ ] Imagem Positronic-base e imagens compartilhadas preservadas por
      padrão; remoção exige confirmação explícita; nenhum wrapper
      genérico do Docker CLI/Engine é introduzido.
- [ ] Integração com a IaC de F5.F2/F5.F4 exercitada no deployment de
      referência: bootstrap, update e recuperação do executor cobertos
      por extensões entregues em F6.0 aos scripts de F5.F4. Coordenar sessões,
      inventário/perfis, metadados de origem e export com backup/restore
      de F5.F5; rollback não reativa MCP ou restaura grants obsoletos.

## Definition of Done (F6.0)

Checklist de aceite de produto. Contratos aprovados e código prévio não
transformam distribuição/smoke pendentes em entrega. Presença de mecanismos
não certifica conformidade integral; as lacunas C08/C09/C19/C20 também
precisam ser tratadas nos aceites correspondentes.

**Base entregue reconhecida nos planos executados:**

- [x] Broker MCP v2, setup guiado e transições implementados; quatro
      servidores chamados no smoke v2, percurso TUI ainda em F3.0.1.
- [x] Editor guiado de setup descobre tools e salva sem tools como
      `pending-tools`; browser de paths opera no host do broker.
- [x] Transições MCP têm revisões, snapshots de configuração e journal
      de transição. Mounts e imagens não integram esses snapshots (C09).

C08 continua sendo requisito de correção em F3 e revalidação em F6.0; este
registro documental não o marca como implementado. ACL/intents/outbox do
Journal não são mecanismos de snapshot MCP.

**MCP App Store (por subfase):**

- [ ] **F6.1 — Catálogo público.** Repositório público `positronic-mcp-index`
      com README, CONTRIBUTING, SECURITY, `catalog.yaml`, schema versionado,
      validadores e CI que gera `catalog.json`/`app.json`. Pelo menos dois
      MCPs próprios com imagens no Docker Hub e pelo menos um MCP
      comunitário curado, sem rebranding e sem mirror Positronic.
- [ ] **F6.2 — Native MCP Manager.** Superfície semântica §14.1 implementada
      com autorização, consentimento e gravação de `capabilities.lock`.
      Integração com broker v2 (ADR 0004-ter): inventário/perfis v2 como
      autoridade local; ativação requer scope, configuração, imagem e
      allowlist. C08 aplicada.
- [ ] **F6.3 — Executor host restrito + transporte `stdio`.** ADR aprovada
      **antes** da implementação e com relação explícita com a ADR 0046;
      executor restrito com API semanticamente limitada; `docker.sock` não
      exposto ao agente/LLM; `install/instantiate/start/stop/update/remove`
      mediados e `list`/`inspect` por escopo do chamador; `stdio` ponta a
      ponta com handshake real; audit append-only sem payloads; integração
      com a IaC de F5.F2/F5.F4 exercitada.
- [ ] Snapshots privados com permissões restritas (C09); prévias públicas
      omitem valores de credenciais/`env` e preservam CAS privado (C08).
- [ ] Admin MCP via `x-positronic-operator`; `LocalOperator` continua
      exclusivo do canal confiável in-process (C19).

**Contratos de produto:**

- [ ] MCP App Store aberta, sem backend próprio, sem cobrança, sem
      autenticação comercial. `positronic-mcp-index` é o catálogo oficial
      de referência; MCPs próprios no Docker Hub; MCPs comunitários no
      registry original.
- [ ] `catalog.json`/`app.json` servidos por **HTTPS estável** —
      GitHub Pages quando habilitado; endpoint ausente degrada de forma
      controlada (cache + erro claro) sem apagar nem desativar MCP
      já instalado.
- [ ] F3 (Dockerização) e F5.0 (release/install) fechados antes do release
      da MCP App Store. F6.0 publica seus MCPs e uma nova candidata core
      com Manager/adaptador, reutilizando o workflow de F5.F2. IaC de
      F5.F2/F5.F4 recebe extensões versionadas para o helper; install/update/
      recover e gates afetados são revalidados antes de promover o novo
      digest. Não injetar código na imagem estável de F5.0 em execução.
- [ ] `capabilities.lock` consistente com o estado do broker; divergência
      exige diagnóstico/revalidação; export não ativa servidores.

**Aceites herdados:**

- [ ] **F3.0.1 / R9 — MCP:** fixture sem credenciais, TUI dos quatro
      servidores, allowlists revisadas e `TEST-GUIDE.md` com evidências
      sanitizadas.
- [ ] Gates técnicos herdados: `./positronic/scripts/positronic-typecheck.sh`
      e `bun run docs:capabilities:check` aprovados na implementação
      candidata; não substituem os aceites operacionais acima.

## Sequência e decisões ainda abertas

A F6.0 prepara catálogo e contrato do executor antes da integração.
A ordem acompanha as fases P0-A…P0-H do guia de implementação (v1.0),
com P0-F (executor + MCP Manager) como fase que só fecha a experiência
first-class:

1. **P0-A / F6.1 — Identidade e catálogo (`positronic-mcp-index`).**
   Homologar `<NAMESPACE>` (GitHub e Docker Hub) e as políticas
   completas antes de qualquer publicação. Depois: publicar o repositório,
   schema e validadores; publicar dois MCPs próprios no Docker Hub
   (consumindo o `publish-image.yml` de F5.F2) e curar um MCP comunitário.
2. **P0-F / F6.3 — Contrato e prova vertical.** Homologar ADR de protocolo,
   autenticação, sessões, paths/mounts e recovery, **declarando a relação
   com a ADR 0046**; implementar executor restrito e demonstrar um MCP
   real via broker no deployment de F5.0.
3. **F6.2/F6.3 — Integração e aceites finais.** Completar a superfície
   §14.1 na nova imagem core, os percursos TUI/CLI e `capabilities.lock`;
   revalidar C08/C09 e stdio com os MCPs próprios/comunitário. Publicar
   a nova candidata e o bundle IaC, validar upgrade/rollback e promover
   pelo fluxo de F5.F2 após os gates desta release.
4. **P0-H — Falha, segurança e recuperação.** Cenários de registry
   indisponível, release com probe malsucedido, limites de pull do Docker
   Hub (limites vigentes para clientes anônimos) e tentativa de operação
   Docker arbitrária a partir de prompt ou manifest.

Os aceites de F3/F5.0 são entradas com revisão identificada; repetir os
afetados, incluindo G-R7/G-R15 se houver impacto, na nova candidata F6.0.
`deployment.lock` continua registrando somente a imagem core aplicada;
MCPs pertencem ao broker e seu export `capabilities.lock`. O bootstrap do
helper é parte da IaC ampliada em F6.0, sem assumir executor já entregue
em F4.0 ou F5.0.

A ordem não autoriza operação em HOME real nem efeitos externos.
Permanecem em aberto: `<NAMESPACE>` real de GitHub/Docker Hub (até a
homologação, é placeholder `<NAMESPACE>` e nenhum namespace é inventado);
nome/identidade dos MCPs próprios; schema final
(`positronic-mcp-app.schema.json`); origem/digest exatos; curadoria
dos MCPs comunitários; protocolo do executor (decidido por ADR em F6.3);
relação explícita entre a ADR 0046 e o executor OCI; transporte `stdio`
confiável; estratégia de assinatura; URLs definitivas do índice;
`linux/arm64`. Resolver essas escolhas no planejamento de execução; não
substituir os contratos vigentes por conveniência do release.

## Riscos / Pendências

- **Transporte MCP em containers:** o cliente MCP espera um processo/sessão
  com `stdin/stdout`. Manter um container `running` não realiza o handshake
  MCP; é preciso uma ponte de sessão confiável. F6.3 entrega `stdio` em
  prova real; HTTP/SSE ficam fora de escopo.
- **Fronteira de privilégios:** expor `docker.sock` ao LLM ou ao container
  do agente é vetado pela arquitetura. A escolha concreta do executor
  (daemon host, broker local autenticado, helper privilegiado) é **gap de
  engenharia P0** e exige ADR. Nenhum código do executor antes da ADR.
- **ADR 0046 → OCI:** generalizar a execução MCP de host-bound para OCI é
  mudança de fronteira de autorização, não extensão mecânica. A ADR de
  F6.3 precisa declarar o que muda; sem ela, instalações novas seguem
  `enabled: false` e vale o comportamento host-bound vigente.
- **Escopo de acesso do core ao host (lacuna conhecida, operador 2026-10-22):**
  o plano **não** prevê montar o HOME inteiro do operador no core. O Compose
  do core é hoje o dono do container e a montagem é a declarada em
  `core.compose.yml` + `core.host-test.override.yml`: um process HOME
  próprio, `$POSITRONIC_HOME` e o(s) projeto(s) aprovado(s) — este último
  `read_only`. O `probe()` da prova F4.0 valida os mounts **exatos** e
  falha se divergirem, e a ADR 0046/ADR 0003 mantêm o Compose como único dono
  do core. Montar a pasta home inteira é, portanto, **outro pedido, com outra
  decisão** — não uma linha de compose. Na instalação local, a escolha do
  **escopo de acesso** deve ser uma
  decisão explícita e versionada, não implícita: mínima (mounts aprovados),
  por projeto, ou **acesso integral ao host**. Os invariantes de
  `read_only`, `cap_drop: ALL`, `no-new-privileges` e a não exposição de
  `docker.sock` continuam obrigatórios em qualquer escopo; «acesso integral»
  amplia **quais caminhos** o core enxerga, **não** os privilégios do
  container. O mapeamento core↔host, o que é legível vs gravável e a
  aprovação do operador por escopo pertencem à ADR de paths/mounts de F6.3
  (ver [DoD F6.3](#f63--executor-host-restrito--transporte-stdio)) e à
  IaC ampliada de F5.F2/F5.F4 — não a esta revisão. Registado aqui como
  pendência de âmbito para o planeamento de F6.3, sem criar identidade,
  caminho canónico ou escopo novo por conta própria.
- **Pull limits do Docker Hub:** os limites vigentes de pulls anônimos
  afetam bootstrap e updates nas instalações locais; conferir a política do registry na
  execução, sem fixar no installer os números do guia de referência. Mitigação:
  preservar imagens locais, evitar pulls em loop, retry com backoff para
  HTTP 429 e permitir uso de digest já presente. Não trocar
  silenciosamente uma imagem aprovada por fallback de outro registry.
- **Endpoint público do catálogo:** GitHub Pages é **opcional** no
  protótipo. Endpoint ausente não pode apagar nem desativar MCP já
  instalado; degrada para cache + erro claro.
- **Snapshots e credenciais:** snapshots podem conter `ServerConfig.env`
  com segredos inline (C09). Tratamento continua em F5.F5; F6.0 herda como
  conformidade transversal.
- **Mirror e rebranding:** MCPs comunitários devem manter a imagem e a
  origem upstream; F6.0 não publica mirror Positronic.
- **WUD como gerente de MCPs:** se usado, fica restrito a `core` (agente);
  nunca aos MCPs. Não se presume rollback transacional nem atualização
  correta de lockfiles sem implementação e testes específicos.
- **Multi-produto e Percival:** o guia descreve dois agentes (Percival e
  Positronic). F6.0 cobre apenas Positronic; `percival.override.yml` e
  qualquer artefato compartilhado entre produtos ficam fora do escopo até
  decisão própria.

## Maturity Levels

A F6.0 não introduz um nível de maturidade próprio; ela adiciona uma
**superfície de ecossistema** ao nível "Compartilhamento de catálogo" já
documentado em [F5.0](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md#maturity-levels).

## Out of Scope (Não F6.0)

- Multi-tenancy e cloud control plane.
- Marketplace com pagamentos e skills runtime privacy tiers.
- Docker MCP Catalog oficial como pré-requisito.
- UI web da loja (`positronic-mcp-index` expõe apenas `catalog.json`/
  `app.json` via GitHub Pages opcional).
- Mirror automático de MCPs de terceiros em `docker.io/<NAMESPACE>/*`.
- Backend de billing/auth ou login PBLabs.
- WUD como gerente de MCPs ou como dono de containers MCP gerenciados.
- Transportes MCP `http`/`sse` (F6.0 entrega `stdio`; demais exigem ADR e
  prova próprias).
- `linux/arm64` antes de smoke real.
- Modalidades de distribuição **Premium (P1)** e **Custom (P2)** da
  estratégia v2.0 — F6.0 cobre apenas o **Serviço Público (P0)**.
- Cobertura do segundo agente do guia (Percival) e do override
  `percival.override.yml`; nenhum artefato compartilhado entre produtos
  é criado sem decisão própria.
- Assinatura/cosign automática e estratégia definitiva de assinatura.
- Implementação Web/PWA Positronic, que também está fora da release F5.0.

## Histórico desta revisão

| Data | Escopo | Resultado |
|---|---|---|
| 2026-10-25 | Retirada de deploy e testes em VPS | Executor, paths/mounts e bootstrap validados em CI/fixtures/host local; removidas premissas de VPS do DoD e dos riscos correntes. Mantidos contratos de autorização e hardening. Deploy/testes do agente em VPS não participam das atividades, dependências ou aceites desta fase. Revisão documental, sem execução operacional. |
| 2026-10-21 | Revisão conjunta F4.0/F5.0/F6.0 | IaC referenciada em F5.F2/F5.F4 e backup em F5.F5; `install` integrado depende da ADR/prova vertical do executor; `server.json` condicional e autoria upstream preservados; export identifica instalação/revisões; `stop` autorizado distinguido de remoção arbitrária; ativação explícita distinta de instalação; limites de registry tratados como política a conferir. Nenhum runtime executado ou gate fechado. |
| 2026-10-21 | Alinhamento com a estratégia de IaC reformulada (`/home/bill/Downloads/positronic-bean-IaC`) | Docker Hub como registry principal declarado; GitHub/GitHub Actions como fonte e canal de release; GitHub Pages explicitamente **opcional** para `catalog.json`/`app.json`, com aceite de degradação controlada quando o endpoint falta. F6.0 limitado ao **Serviço Público (P0)**; Premium (P1) e Custom (P2) movidas para Out of Scope. Contrato MCP App consolidado (`server.json` + `positronic.app.yaml` + `catalog.yaml`/`catalog.json`/`app.json`). F6.3: superfície canônica do executor (`install/instantiate/start/stop/update/remove/inspect/list/open_stdio/close_stdio`), declarada como extensão do ciclo de ownership da §32; ADR passa a ser pré-requisito explícito de implementação; prova `stdio` exige `initialize` + `tools/list` + chamada de baixo risco (container `running` não conta); novo bloco "Distinção obrigatória entre ADR 0046 e F6.3" impede tratar host-bound e OCI como equivalentes e mantém `enabled: false` em `mcp/registry.json`. F6.2: tabela de ownership referenciada à §32 e ordem de entrega alinhada a P0-F. Sequência remapeada para P0-A/P0-F/P0-H com homologação de `<NAMESPACE>` antes de qualquer publicação. Riscos novos: pull limits do Docker Hub, endpoint público do catálogo, ADR 0046→OCI e multi-produto/Percival. Nenhuma execução de build/runtime. |
| 2026-10-19 | Extração de F6.0 a partir de F3.D (revisão de 19/10/2026) | Plano novo com 3 subfases (F6.1 catálogo, F6.2 Native MCP Manager, F6.3 executor host restrito + `stdio`); F3.D → F6.0; ADR 0004-ter preservada como autoridade local; broker v2 integra o Manager. Conteúdo migrado sem reescrita substancial. Sem execução de build/runtime. |
| 2026-10-19 | Revisão conjunta da divisão F3/F5.0/F6.0 | DoD F6.1 limitado a catálogo/imagens verificadas; executor deixou de ser pré-requisito do catálogo. ADR/prova vertical antecedem integração Manager/executor. Canal stdio por instalação/revisão, validação independente de política e remoção preservando dados explicitados. Check C08 indevidamente marcado como entregue removido e snapshots MCP distinguidos de Journal. Nova candidata core e extensões IaC entregues por F6.0, com gates afetados revalidados. Revisão documental, sem execução de runtime ou fechamento de gates. |
| 2026-10-22 | Escopo de acesso do core ao host | Registada a lacuna de que o plano não prevê montar o HOME inteiro no core, apesar do alvo VPS. Acrescentado aos Riscos/Pendências e como item do DoD de F6.3: a escolha de escopo de acesso (mínima, por projeto ou integral) passa a ser decisão explícita e versionada do operador, declarada na ADR de paths/mounts. Hardening (`read_only`, `cap_drop: ALL`, `no-new-privileges`, sem `docker.sock`) explícito como invariante em qualquer escopo. Revisão documental; nenhum runtime, mount ou escopo novo executado. |

## References

- [Guia PBLabs — IaC aberta com Docker Hub](../../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md)
  — Parte II (MCP App Store), insumo das três subfases. §0.3 registra o
  Trusted Docker executor como *gap P0 prioritário*; §14.1 define a
  superfície semântica do Manager, §14.3 a fronteira de privilégio,
  §14.4 o transporte; §15.2 documenta os limites de pull anônimo do
  Docker Hub; §16.1/§16.2 e §17 definem os cenários de prova, o DoD da
  loja e as fases P0-A…P0-H. Cópia de trabalho em
  [`positronic-bean-IaC/`](file:///home/bill/Downloads/positronic-bean-IaC/).
- [Estratégia PBLabs — Distribuição de agentes e MCPs v2.0](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md)
  — modalidades **P0 (Serviço Público) / P1 (Premium) / P2 (Custom)**;
  F6.0 cobre apenas P0.
- [PBLabs — Docker-First IaC Strategy v2.0](file:///home/bill/Downloads/positronic-bean-IaC/iac-docker-first-strategy_v2.0_dockerhub.md)
  — §32 (ownership sem disputa: quem altera o quê em cada ciclo), §53
  (North Star de segurança: pedido semântico → Manager → fronteira
  confiável → Docker Engine) e a separação core/MCPs.
- [AGENTS PBLabs — IaC e Docker Hub](file:///home/bill/Downloads/positronic-bean-IaC/AGENTS.md)
  — regras invariantes: Docker Hub como registry oficial das imagens
  abertas, GitHub como fonte e GitHub Actions como canal de release,
  GitHub Pages **opcional**, WUD restrito ao core, e a regra "descoberta
  não é autorização".
- [Plano F3 — Reestruturação, Dockerização, Identidade/HOME, Fork patched](../closed/POSITRONIC_F3_EXECUTION_PLAN.md)
  — fase predecessora que entrega imagem dockerizada, contratos de
  paths/HOME e F3.8. A integração/release F6.0 requer F3/F5.0; preparação de
  schema/ADR pode anteceder esse fechamento.
- [Plano F5.0 — Release, IaC, Instalação, Operação, Remoto e Documentação](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md)
  — fase predecessora que entrega `positronic-iac/`, `publish-image.yml`
  e `deployment.lock` consumidos por F6.0.
- [ADR 0004-ter — MCP local broker](../../decisions/0004-ter-mcp-local-broker.md)
  — autoridade local preservada; F6.0 adiciona distribuição aberta, não
  substitui o broker.
- [ADR 0046 — MCP execution ownership](../../decisions/0046-mcp-execution-ownership.md)
  — superfície `host-bound` vigente; F6.3 generaliza a fronteira para OCI
  por ADR própria, sem assumir equivalência entre os dois modos.
- [Catálogo histórico F5 arquivado](../closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md)
  — histórico de migração/Gateway; preservado como referência, não como
  gate do broker local.
- [Plano MCP v2](../closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e
  [transições](../closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) —
  broker/administração v2, configuração guiada, preview/apply/recovery/
  refreshKey e quatro servidores no smoke v2.
- [Editor guiado de setup MCP](../closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) —
  descoberta de tools e salvamento sem tools como `pending-tools`; reusado por F6.0.
- [HOME/Harness](../closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) —
  identidade/contexto e autoridade do canal local; `LocalOperator`
  continua exclusivo in-process.
- [Inspeção do código atual](../../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
  — snapshot, fontes e 23 achados de consistência (C08/C09/C19/C20 são
  os mais relevantes para F6.0).
