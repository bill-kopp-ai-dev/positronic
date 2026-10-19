# Plano F5 — MCP App Store aberta (catálogo, executor, Native MCP Manager)

- **Status:** plano novo extraído de F3.D (MCP App Store aberta); substitui a versão arquivada [`POSITRONIC_F5_MCP_CATALOG_REFACTOR.md`](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md), preservando-a como histórico de migração/Gateway
- **Date:** 2026-10-19
- **Revisão:** 2026-10-19 — primeira versão; conteúdo extraído de `POSITRONIC_F3_EXECUTION_PLAN.md` (revisão de 19/10/2026) sem reescrita substancial
- **Phase:** F5
- **Depends:** F3 (Dockerização, identidade/HOME, fork patched) e F4 (release pipeline, IaC, instalação/atualização) concluídos; o executor host restrito de F5 depende do deploy de F4.F4
- **Insumo principal:** [`PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md`](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md) — Parte II (MCP App Store) e a arquitetura do **Native MCP Manager** como único dono do lifecycle dos MCPs. F5 é a tradução dessa parte do guia para o escopo Positronic.

## Goal

Operar a **MCP App Store aberta** do Positronic com:

1. um **catálogo público** (`positronic-mcp-index`) em GitHub, com fichas Markdown e manifests versionados;
2. **manifests estruturados** (`positronic.app.yaml`, `catalog.json`, `app.json`) que identificam servidores, origens, versões aprovadas, digests e requisitos;
3. **imagens OCI** próprias publicadas no Docker Hub e MCPs comunitários homologados a partir do registry original;
4. o **Native MCP Manager** do Positronic como única superfície de produto para pesquisar, inspecionar, instalar, configurar, habilitar, atualizar e remover MCPs;
5. um **executor host restrito** (Trusted Docker executor) que media `install/update/remove` sem expor `docker.sock` irrestrito ao LLM nem ao container do agente.

A Fase 5 **não cria** marketplace com pagamento, UI web da loja, mirror
automático de terceiros, backend de billing/auth, dependência de Docker MCP
Catalog oficial nem WUD como gerente de MCPs. F5 preserva a **ADR 0004-ter**
(broker Positronic local com Docker Engine/CLI, inventário/perfis v2, imagem
local fixa e `--pull=never`) e **adiciona** a parte de distribuição aberta.

Esta revisão é documental. Resultados de testes/smokes citados são históricos;
os relatórios e snapshots remanescentes em
[`reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md`](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
e [`reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md`](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
permanecem como evidência. A inspeção de código não foi refeita após a divisão.

## Precedência das decisões e resultado da auditoria

Aplicam-se as revisões normativas de cada ADR e as substituições explícitas,
conforme matriz em
[`POSITRONIC_F3_EXECUTION_PLAN.md`](./POSITRONIC_F3_EXECUTION_PLAN.md#precedência-das-decisões-e-resultado-da-auditoria).
Os pontos com impacto específico em F5:

| Decisão | Contrato vigente e impacto em F5 |
|---|---|
| [0001](../decisions/0001-fork-strategy.md) | Catálogo de MCPs próprios segue o mesmo controle de origem que o resto do Positronic; sem rebranding de terceiros. |
| [0003](../decisions/0003-server-mode.md) | `opencode serve` é a autoridade. F5 não introduz daemon/bridge paralelos. |
| [0004-ter](../decisions/0004-ter-mcp-local-broker.md) | Broker Positronic com inventário/perfis v2, imagem local fixa e `--pull=never`; instalação desativada. F5 **adiciona** o Native MCP Manager e o executor host; **não** substitui o broker. |
| [0006](../decisions/0006-permissive-default.md), [0011](../decisions/0011-policy-hierarchy.md) | `deny` explícito prevalece; audit append-only sem payloads/segredos; rotação/retenção do audit é entrega de F4.F5. |
| [0017](../decisions/0017-global-agent-runtime.md) | `LocalOperator` continua exclusivo in-process; admin MCP usa `x-positronic-operator`, não LocalOperator. |
| [0028](../decisions/0028-journal-operational-contract.md), [0030](../decisions/0030-journal-retention-and-purge-policy.md) | Snapshots privados podem conter credenciais (C09); tratamento continua em F4.F5. |

## Filosofia e limites da MCP App Store

Esta seção reflete o alinhamento da Fase 5 com a Parte II do guia PBLabs. As
decisões ainda pendentes (nome/identidade dos MCPs próprios, schema final,
origem/digest, curadoria, protocolo do executor) **permanecem pendentes** até
homologação.

- **Sem backend próprio:** não há API proprietária, banco de marketplace,
  login PBLabs nem cobrança. O canal oficial é o Docker Hub público;
  GitHub Pages é publicação HTTPS opcional do `catalog.json`/`app.json`.
- **Catálogo é apenas catálogo:** GitHub descreve, valida e publica
  `catalog.json`/`app.json`; o Docker Hub armazena imagens; o **Native MCP
  Manager** é o único dono do lifecycle dos MCPs que ele instala. WUD, se
  usado, fica restrito a `core` (agente), nunca aos MCPs.
- **Compatibilidade com broker local:** o inventário em
  `$POSITRONIC_HOME/mcp/registry.json` (ADR 0004-ter) **permanece** como
  autoridade local dentro do Manager. F5 **adiciona** distribuição e um
  adaptador para o executor; o broker mantém o controle de execução.
- **Fronteira de privilégios:** o executor host é semanticamente limitado
  (`install(approved_manifest_id, digest, validated_runtime_policy)`) e
  não uma API genérica de operações Docker. A escolha concreta entre daemon
  host, broker local por Unix socket autenticado, helper privilegiado ou
  solução equivalente é **gap de engenharia P0** do guia e entra como
  aceite específico desta fase.
- **Transporte:** começar com `stdio` exercitado em prova ponta a ponta real;
  F5 não afirma suporte automático do Docker Engine ao contrato MCP.
- **Proveniência:** checksums, SBOM, provenance e `release-manifest.json`
  vêm de F4.F2; assinatura/cosign depende da estratégia ainda aberta. Não
  anunciar assinatura verificada enquanto ela não estiver implementada e
  exercitada.
- **Opt-in:** distribuir imagens/templates MCP não habilita nenhuma
  instalação por default; toda instalação inicia desativada; ativação
  requer gates de scope, configuração, presença da imagem e allowlist.

## Reuso e pré-requisitos existentes

| Componente | Fonte disponível | Trabalho de F5 |
|---|---|---|
| Broker MCP v2 | [`positronic-mcp-docker`](../capabilities/positronic-mcp-docker/) e plano [`closed/POSITRONIC_CAPABILITY_MCP_PLAN.md`](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | Integração com Native MCP Manager como autoridade local; ativação permanece via serviços do broker |
| Catálogo arquivado | [`closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md`](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) | Histórico de Gateway/migração; preservado como referência, não como gate do broker local |
| Editor guiado de setup | [`closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md`](./closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) | Reusado para obter imagens distribuídas; download não dispensa configuração |
| Imagem dockerizada | [Plano F3](./POSITRONIC_F3_EXECUTION_PLAN.md) (F3.A) | Imagem Positronic serve como runtime do Manager; o container do agente é o que hospeda o broker |
| IaC e lock | [Plano F4](./POSITRONIC_F4_EXECUTION_PLAN.md) (F4.F2/F4.F4) | Workflow `publish-image.yml`, `positronic-iac/` e `deployment.lock` exercitados para MCPs próprios e `positronic-mcp-index` |

## Base entregue conforme os planos executados

A matriz completa da [revisão](../reports/POSITRONIC_F3_CLOSED_PLANS_REVIEW_2026-10-17.md)
detalha o status de cada plano arquivado. Para F5, valem em particular:

- [MCP v2](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — broker/administração v2,
  configuração guiada, preview/apply/recovery/refreshKey e quatro servidores
  chamados em smoke v2. F3.0.1: fixture CI e percurso completo pela TUI real;
  **catálogo público** ativo em F5.
- [Transições MCP](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) —
  ampliação/redução de scope com revisão, confirmação tipada, idempotência e
  snapshots/journal de transição (ADR 0004-ter). F5 preserva essas garantias.
- [Editor guiado de setup](./closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) —
  descobrimento de tools via rascunho de rede/mounts, seleção explícita e
  salvamento sem tools como `pending-tools`. F5 reusa o fluxo ao obter imagens
  distribuídas.
- [HOME/Harness](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) e
  [Harness funcional/visual](./closed/POSITRONIC_CAPABILITY_AGENT_HARNESS_TUI_REFACTOR_PLAN.md) —
  identidade/contexto, editor CAS/snapshots, leitura/busca e smoke em processos
  loopback separados. F5 não toca o Harness.

O [rascunho F5 arquivado](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) trata
de migração/Gateway e **não** é gate do broker local; F5 o preserva apenas
como histórico. A revisão do código (C08/C09) já sinalizou que a prévia MCP
inclui `ServerConfig.env` e que snapshots podem conter credenciais; F5
herda essas correções como trabalho de conformidade transversal a F3/F4/F5.

## Estado real do código e lacunas a tratar em F5

A inspeção estática registrada em
[`reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md`](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
permanece como snapshot e fonte de cada achado. Esta tabela diferencia
requisito normativo de garantia já implementada, com foco em F5.

| Achados | Estado observado | Consequência para execução de F5 |
|---|---|---|
| C08/C09 | Prévia MCP inclui `ServerConfig.env`; snapshots copiam configs que podem conter segredos inline | Corrigir prévia conforme ADR 0004-ter e tratar snapshots como privados; não prometer ausência de credenciais neles |
| C14–C16 | Rotas/comandos e parte do refactor Skills já existem; bootstrap-only só orienta o operador | Publicar nomes reais e distinguir CLI headless de fluxo conversacional; aplicar ao catálogo MCP |
| C19/C20 | TUI/MCP/Harness usam autoridades distintas; `LocalOperator` continua exclusivo in-process | Admin MCP via `x-positronic-operator`; sem inferir LocalOperator de bearer/Basic |

As correções de runtime identificadas são trabalho restante da candidata;
esta revisão altera o plano. Os ADRs não são relaxados para acomodar C08/C09.
As marcas de implementação anterior significam presença de mecanismos, sem
certificar conformidade integral nesses pontos.

## Entregas F5

A Fase 5 é organizada em **três subfases** alinhadas à MCP App Store aberta.
Cada subfase tem escopo próprio, critério de saída próprio e DoD próprio, e
F5 só encerra com as três fechadas.

| Subfase | Objetivo | Critério de saída |
|---|---|---|
| **F5.1 — Catálogo público (`positronic-mcp-index`)** | Repositório GitHub público com `catalog.yaml`, schema versionado, validadores, `catalog.json`/`app.json` derivados por CI, GitHub Pages opcional | Catálogo público com dois MCPs próprios e um MCP comunitário curado, validado por CI |
| **F5.2 — Native MCP Manager** | Superfície semântica §14.1 do guia, autorização, consentimento, gravação de `capabilities.lock`, integração com broker v2 | Manager instalado; `search/inspect/install/configure/enable/disable/check_updates/request_update/remove` exercitados ponta a ponta |
| **F5.3 — Executor host restrito + transporte `stdio`** | Trusted Docker executor com API semanticamente limitada; `stdio` ponta a ponta; ADR de protocolo/autenticação/paths/mounts | Executor validado; `install/update/remove` mediados sem `docker.sock` irrestrito; `stdio` demonstrado por testes |

A ordem recomendada é **F5.1 → F5.2 → F5.3**. **F5.1** pode paralelizar com
F3.A (Dockerfile) e F4.F2 (publish-image.yml) desde que o schema esteja
homologado. **F5.3** depende de F4.F4 (instalação/upgrade) e exige ADR de
protocolo/autenticação **antes** de implementação. **F3** (aceites herdados)
e os gates **G-R7/G-R15** continuam ativos.

### F5.1 — Catálogo público (`positronic-mcp-index`)

**Objetivo:** publicar o **catálogo aberto** da MCP App Store do Positronic:
repositório GitHub público, schema versionado, validadores, `catalog.json`/
`app.json` derivados por CI e GitHub Pages opcional. F5.1 **não** introduz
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

**Out of scope em F5.1:** marketplace com pagamento; UI web da loja;
mirror automático de terceiros em `docker.io/<NAMESPACE>/*`; WUD como
gerente de MCPs; `linux/arm64`; backend de billing/auth; Docker MCP
Catalog oficial como pré-requisito.

**Critério de saída:** repositório público `positronic-mcp-index` com
README, política de curadoria, schema versionado, validadores, dois
MCPs próprios e um MCP comunitário curado; `catalog.json`/`app.json`
gerados por CI.

**DoD de F5.1:**

- [ ] ADR específica do executor aprovada antes da implementação:
      protocolo, autenticação, instalação, boot/shutdown, recuperação,
      transporte `stdio` e mapeamento de paths core↔host. Mounts
      validados no host do executor; um path do container core não é
      automaticamente um path autorizado no host.
- [ ] Executor restrito medeia `install/update/remove` apenas com
      digest validado pelo catálogo; nenhuma tag mutável; `--pull=never`
      quando a imagem já existe.
- [ ] `docker.sock` não exposto ao container do agente nem ao LLM; a
      mediação é por superfície autenticada decidida pela ADR.
- [ ] Argumentos de runtime derivados exclusivamente de
      `validated_runtime_policy`; env sem segredos inline; capabilities
      e resource limits respeitados.
- [ ] Transporte `stdio` ponta a ponta demonstrado em testes com
      handshake real, cancelamento, restart e timeout para pelo menos
      dois MCPs próprios.
- [ ] Audit append-only exercitado para todas as operações do
      executor, sem payloads nem segredos; `capabilities.lock` reconciliado
      após cada `install/update/remove`.
- [ ] Imagem Positronic-base e imagens compartilhadas preservadas por
      padrão; remoção exige confirmação explícita; nenhum wrapper
      genérico do Docker CLI/Engine é introduzido.
- [ ] Integração com a IaC de F4.F4 exercitada no deployment de
      referência: bootstrap, update e recuperação do executor cobertos
      pelos scripts de F4.F4 e registrados no relatório da release.
- [ ] Repositório público `positronic-mcp-index` com README, CONTRIBUTING,
      SECURITY, `catalog.yaml`, `schemas/positronic-mcp-app.schema.json`,
      `servers/<id>/README.md` e `servers/<id>/positronic.app.yaml`.
- [ ] Scripts `validate.py`, `generate_catalog.py`, `verify_oci.py`
      exercitam o schema e geram `public/catalog.json` e
      `public/apps/<id>/app.json` por CI.
- [ ] Workflows `validate-catalog.yml` e `publish-pages.yml`
      presentes; GitHub Pages opcional configurado.
- [ ] Pelo menos **dois MCPs próprios** com `positronic.app.yaml` válidos
      e imagens publicadas no Docker Hub com pull anônimo + handshake/teste
      real (publicação em F4.F2 com `publish-image.yml`).
- [ ] Pelo menos **um MCP comunitário** com `source_class: community` e
      `image` apontando para o registry original, sem rebranding nem
      mirror Positronic.

### F5.2 — Native MCP Manager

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

Fluxo de integração: selecionar app/digest → revisar requisitos e política
local → executor obtém/verifica imagem → serviço existente registra
instalação v2 desativada e associação de origem → configuração/descoberta
de tools/allowlist → ativação explícita → broker invoca a imagem local com
`--pull=never` pelo executor. Falhas não publicam um registro ativado ou
uma versão parcialmente atualizada. Update/remove usam o mesmo ID,
revisões, idempotência e recuperação; remoção interrompe a sessão e remove
o container gerenciado, preservando dados montados, credenciais e imagens
compartilhadas. Excluir esses dados exige ação e confirmação próprias.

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
(ADR 0004-ter) continuam como autoridade local dentro do Manager. F5
adiciona distribuição e um adaptador para o executor; o broker mantém
o controle de execução. A ativação
local continua exigindo: scope Global/Local, configuração por projeto,
presença da imagem e allowlist; toda instalação inicia desativada;
TUI é a interface primária; HTTP mutante exige credencial administrativa
distinta do bearer remoto. Snapshots continuam privados (C09); a omissão
de `env` inline na prévia HTTP exige a correção C08 antes de seu aceite.

**Out of scope em F5.2:** marketplace com pagamento; UI web da loja;
mirror automático de terceiros em `docker.io/<NAMESPACE>/*`; WUD como
gerente de MCPs; `linux/arm64`; backend de billing/auth; Docker MCP
Catalog oficial como pré-requisito.

**Critério de saída:** Native MCP Manager expõe a superfície de §14.1;
`install/update/remove` mediados pelo executor; `capabilities.lock`
persistido; `enable/disable` não criam controladores concorrentes; broker
v2 integra o Manager como autoridade local; `positronic-mcp-manager`
instalado e exercitado via TUI real e CLI headless; nenhum `docker run`
concorrente ao broker; nenhuma ativação implícita por instalação.

**DoD de F5.2:**

- [ ] Native MCP Manager instalado dentro do container do agente
      (imagem Positronic) com a superfície de §14.1 implementada:
      `search_mcp_apps`, `get_mcp_app`, `list_installed_mcp_apps`,
      `inspect_mcp_requirements`, `install_mcp_app`, `configure_mcp_app`,
      `enable_mcp_app`, `disable_mcp_app`, `get_mcp_app_status`,
      `check_mcp_updates`, `request_mcp_update` e `remove_mcp_app`.
- [ ] Separação entre autorização do usuário, contexto LLM, validação
      de catálogo e operações confiáveis no Docker Engine; nenhuma
      chamada que dependa de privilégio é exposta ao LLM.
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
- [ ] Correção C08 aplicada: a prévia HTTP do MCP omite `env` inline
      quando o snapshot contém credenciais; conformidade com ADR 0004-ter.

### F5.3 — Executor host restrito + transporte `stdio`

**Objetivo:** entregar o **Trusted Docker executor** que media
`install/update/remove` sem expor `docker.sock` irrestrito ao LLM nem ao
container do agente, com `stdio` ponta a ponta exercitado em prova real.
F5.3 **não** afirma suporte automático do Docker Engine ao contrato MCP;
o transporte começa com `stdio` validado e os demais transportes (HTTP,
SSE) ficam fora de escopo até ADR e prova próprias.

**Executor host restrito (adaptação do §15.1):**

A superfície é semanticamente limitada e não é um wrapper genérico do
Docker CLI/Engine:

```text
install(approved_manifest_id, digest, validated_runtime_policy)
update(approved_manifest_id, new_digest, validated_runtime_policy)
remove(approved_manifest_id, keep_data: bool)
inspect(approved_manifest_id) -> runtime metadata (sem segredos)
```

A escolha concreta entre daemon host, broker local por Unix socket
autenticado, helper privilegiado ou solução equivalente é **gap de
engenharia P0** do guia e exige ADR específica de protocolo,
autenticação, paths e mounts **antes** da implementação.

**Restrições obrigatórias do executor:**

- API semanticamente limitada aos verbos acima; nenhuma operação
  Docker arbitrária (`run`, `exec`, `pull` sem digest validado,
  `rm`/`stop` fora do escopo de um `remove` aprovado).
- Imagem obtida por digest validado contra o catálogo; `--pull=never`
  quando a imagem já existe localmente; nenhuma tag mutável aceita em
  runtime.
- `docker.sock` **não** é exposto ao container do agente nem ao LLM;
  a mediação é por superfície autenticada (helper privilegiado, broker
  subsystem ou equivalente decidido por ADR).
- Argumentos de runtime derivados exclusivamente de
  `validated_runtime_policy` (memória, cpus, mounts aprovados,
  capabilities, network mode, env sem segredos inline).
- Logs e audit sem payloads nem segredos (ADR 0006/0011); toda
  operação do executor grava entrada append-only com
  `approved_manifest_id`, digest, política aplicada e resultado.
- Falha de validação, autenticação ou digest não publica estado
  ativado nem versão parcialmente atualizada; recuperação idempotente.

**Transporte `stdio` (adaptação do §15.2):**

- Containers MCP lançados pelo executor são invocados pelo agente via
  `stdio` no contrato MCP; handshake exercitado em prova ponta a ponta
  real (não stub) com pelo menos dois MCPs próprios.
- Cancelamento, restart e timeout exercitados; nenhum `docker run`
  concorrente ao broker.
- Suporte a `http`/`sse` fora de escopo até ADR e prova próprias.

**Compatibilidade com a ADR 0004-ter:**

- Imagem local fixa e `--pull=never` preservados; o executor usa o
  digest do catálogo e o broker mantém o controle da sessão.
- Sessão MCP iniciada pelo executor via broker; nenhum caminho paralelo
  de execução fora do broker.
- Remoção de imagem Positronic-base ou imagens compartilhadas exige
  confirmação explícita; nada é removido por padrão.

**Out of scope em F5.3:** UI web da loja; `docker.sock` exposto ao
container do agente ou ao LLM; wrapper genérico do Docker CLI/Engine;
transportes `http`/`sse`; `linux/arm64`; assinatura/cosign automática;
mirror Positronic de imagens comunitárias; WUD como gerente de MCPs.

**Critério de saída:** executor validado com ADR de protocolo/
autenticação/paths/mounts aprovada e implementada; `install/update/
remove` mediados sem `docker.sock` irrestrito; `stdio` demonstrado por
testes ponta a ponta com handshake real; audit append-only exercitado
sem payloads.

**DoD de F5.3:**

- [ ] ADR específica do executor aprovada antes da implementação:
      protocolo, autenticação, instalação, boot/shutdown, recuperação,
      transporte `stdio` e mapeamento de paths core↔host. Mounts
      validados no host do executor; um path do container core não é
      automaticamente um path autorizado no host.
- [ ] Executor restrito medeia `install/update/remove` apenas com
      digest validado pelo catálogo; nenhuma tag mutável; `--pull=never`
      quando a imagem já existe.
- [ ] `docker.sock` não exposto ao container do agente nem ao LLM; a
      mediação é por superfície autenticada decidida pela ADR.
- [ ] Argumentos de runtime derivados exclusivamente de
      `validated_runtime_policy`; env sem segredos inline; capabilities
      e resource limits respeitados.
- [ ] Transporte `stdio` ponta a ponta demonstrado em testes com
      handshake real, cancelamento, restart e timeout para pelo menos
      dois MCPs próprios.
- [ ] Audit append-only exercitado para todas as operações do
      executor, sem payloads nem segredos; `capabilities.lock`
      reconciliado após cada `install/update/remove`.
- [ ] Imagem Positronic-base e imagens compartilhadas preservadas por
      padrão; remoção exige confirmação explícita; nenhum wrapper
      genérico do Docker CLI/Engine é introduzido.
- [ ] Integração com a IaC de F4.F4 exercitada no deployment de
      referência: bootstrap, update e recuperação do executor cobertos
      pelos scripts de F4.F4 e registrados no relatório da release.

## Definition of Done (F5)

Checklist de aceite de produto. Contratos aprovados e código prévio não
transformam distribuição/smoke pendentes em entrega. Presença de mecanismos
não certifica conformidade integral; as lacunas C08/C09/C19/C20 também
precisam ser tratadas nos aceites correspondentes.

**Base entregue reconhecida nos planos executados:**

- [x] Broker MCP v2, setup guiado e transições implementados; quatro
      servidores chamados no smoke v2, percurso TUI ainda em F3.0.1.
- [x] Editor guiado de setup descobre tools e salva sem tools como
      `pending-tools`; browser de paths opera no host do broker.
- [x] Snapshots de MCP preservam dados; revisão, ACL, intents e outbox
      já existem (lacuna C09 documentada para tratamento).
- [x] Correção C08 (prévia MCP sem `env` inline) é requisito de aceite
      transversal; F5 herda como trabalho de conformidade.

**MCP App Store (por subfase):**

- [ ] **F5.1 — Catálogo público.** Repositório público `positronic-mcp-index`
      com README, CONTRIBUTING, SECURITY, `catalog.yaml`, schema versionado,
      validadores e CI que gera `catalog.json`/`app.json`. Pelo menos dois
      MCPs próprios com imagens no Docker Hub e pelo menos um MCP
      comunitário curado, sem rebranding e sem mirror Positronic.
- [ ] **F5.2 — Native MCP Manager.** Superfície semântica §14.1 implementada
      com autorização, consentimento e gravação de `capabilities.lock`.
      Integração com broker v2 (ADR 0004-ter): inventário/perfis v2 como
      autoridade local; ativação requer scope, configuração, imagem e
      allowlist. C08 aplicada.
- [ ] **F5.3 — Executor host restrito + transporte `stdio`.** ADR aprovada
      antes da implementação; executor restrito com API semanticamente
      limitada; `docker.sock` não exposto ao agente/LLM; `install/update/
      remove` mediados; `stdio` ponta a ponta com handshake real;
      audit append-only sem payloads; integração com a IaC de F4.F4
      exercitada.
- [ ] Snapshots e prévias MCP tratadas como privadas (C08/C09); nenhum
      `env` inline em prévia pública; snapshots com permissões restritas.
- [ ] Admin MCP via `x-positronic-operator`; `LocalOperator` continua
      exclusivo do canal confiável in-process (C19).

**Contratos de produto:**

- [ ] MCP App Store aberta, sem backend próprio, sem cobrança, sem
      autenticação comercial. `positronic-mcp-index` é o único catálogo
      público; MCPs próprios no Docker Hub; MCPs comunitários no
      registry original.
- [ ] F3 (Dockerização) e F4 (release/install) fechados antes do release
      da MCP App Store. F4.F2 publica os MCPs próprios com
      `publish-image.yml`; F4.F4 provê o `deployment.lock` e o `home/`
      persistente; F5 só opera sobre esses artefatos.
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

A Fase 5 é executada em **três ondas alinhadas às três subfases**:

1. **F5.1 — Catálogo público (`positronic-mcp-index`).** Publicar o
   repositório, schema e validadores; publicar dois MCPs próprios no
   Docker Hub (consumindo o `publish-image.yml` de F4.F2) e curar um
   MCP comunitário.
2. **F5.2 — Native MCP Manager.** Implementar a superfície §14.1 dentro
   do container do agente (imagem Positronic); integrar com broker v2
   (ADR 0004-ter); gravar `capabilities.lock`; aplicar correção C08.
3. **F5.3 — Executor host restrito + transporte `stdio`.** Homologar
   ADR de protocolo/autenticação/paths/mounts; implementar executor
   semanticamente limitado; `install/update/remove` mediados; `stdio`
   ponta a ponta em prova real; integração com a IaC de F4.F4.

`F3` (aceites herdados) e os gates `G-R7`/`G-R15` continuam ativos
durante toda a Fase 5. F5 consome `release-manifest.json` e o
`deployment.lock` de F4; o catálogo público é opcionalmente publicado
em GitHub Pages.

A ordem não autoriza operação em HOME real nem efeitos externos.
Permanecem em aberto: nome/identidade dos MCPs próprios; schema final
(`positronic-mcp-app.schema.json`); origem/digest exatos; curadoria
dos MCPs comunitários; protocolo do executor (decidido por ADR em F5.3);
transporte `stdio` confiável; estratégia de assinatura; URLs definitivas
do índice; `linux/arm64`. Resolver essas escolhas no planejamento de
execução; não substituir os contratos vigentes por conveniência do
release.

## Riscos / Pendências

- **Transporte MCP em containers:** o cliente MCP espera um processo/sessão
  com `stdin/stdout`. Manter um container `running` não realiza o handshake
  MCP; é preciso uma ponte de sessão confiável. F5.3 entrega `stdio` em
  prova real; HTTP/SSE ficam fora de escopo.
- **Fronteira de privilégios:** expor `docker.sock` ao LLM ou ao container
  do agente é vetado pela arquitetura. A escolha concreta do executor
  (daemon host, broker local autenticado, helper privilegiado) é **gap de
  engenharia P0** e exige ADR.
- **Snapshots e credenciais:** snapshots podem conter `ServerConfig.env`
  com segredos inline (C09). Tratamento continua em F4.F5; F5 herda como
  conformidade transversal.
- **Mirror e rebranding:** MCPs comunitários devem manter a imagem e a
  origem upstream; F5 não publica mirror Positronic.
- **WUD como gerente de MCPs:** se usado, fica restrito a `core` (agente);
  nunca aos MCPs.

## Maturity Levels

A Fase 5 não introduz um nível de maturidade próprio; ela adiciona uma
**superfície de ecossistema** ao nível "Compartilhamento de catálogo" já
documentado em [F4](./POSITRONIC_F4_EXECUTION_PLAN.md#maturity-levels).

| Nível | O que inclui | Quem usa |
|---|---|---|
| **Self-hosted personal** | F3.1 + F3.2 + F3.7 e gates aplicáveis | Operador solo, host/NAS local |
| **Power-user self-hosted** | + F3.3 + F3.5, incluindo túnel SSH | Operador técnico, VPS |
| **Compartilhamento de catálogo** | + F3.4 + F3.6 + **F5 (MCP App Store aberta)** | Um operador por instalação, distribuição pública de MCPs |

## Out of Scope (Não F5)

- Multi-tenancy e cloud control plane.
- Marketplace com pagamentos e skills runtime privacy tiers.
- Docker MCP Catalog oficial como pré-requisito.
- UI web da loja (`positronic-mcp-index` expõe apenas `catalog.json`/
  `app.json` via GitHub Pages opcional).
- Mirror automático de MCPs de terceiros em `docker.io/<NAMESPACE>/*`.
- Backend de billing/auth ou login PBLabs.
- WUD como gerente de MCPs.
- Transportes MCP `http`/`sse` (F5 entrega `stdio`; demais exigem ADR e
  prova próprias).
- `linux/arm64` antes de smoke real.
- Web/PWA Positronic (escopo de F4.F6).

## Histórico desta revisão

| Data | Escopo | Resultado |
|---|---|---|
| 2026-10-19 | Extração de F5 a partir de F3.D (revisão de 19/10/2026) | Plano novo com 3 subfases (F5.1 catálogo, F5.2 Native MCP Manager, F5.3 executor host restrito + `stdio`); F3.D → F5; ADR 0004-ter preservada como autoridade local; broker v2 integra o Manager. Conteúdo migrado sem reescrita substancial. Sem execução de build/runtime. |

## References

- [Guia PBLabs — IaC aberta com Docker Hub](../reports/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md)
  — Parte II (MCP App Store), insumo das três subfases.
- [Plano F3 — Reestruturação, Dockerização, Identidade/HOME, Fork patched](./POSITRONIC_F3_EXECUTION_PLAN.md)
  — fase predecessora que entrega imagem dockerizada, contratos de
  paths/HOME e F3.8 (fork patched). F5 só roda após F3 e F4 fechados.
- [Plano F4 — Release, IaC, Instalação, Operação, Remoto e Documentação](./POSITRONIC_F4_EXECUTION_PLAN.md)
  — fase predecessora que entrega `positronic-iac/`, `publish-image.yml`
  e `deployment.lock` consumidos por F5.
- [ADR 0004-ter — MCP local broker](../decisions/0004-ter-mcp-local-broker.md)
  — autoridade local preservada; F5 adiciona distribuição aberta, não
  substitui o broker.
- [Catálogo F5 arquivado](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md)
  — histórico de migração/Gateway; preservado como referência, não como
  gate do broker local.
- [Plano MCP v2](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e
  [transições](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) —
  broker/administração v2, configuração guiada, preview/apply/recovery/
  refreshKey e quatro servidores no smoke v2.
- [Editor guiado de setup MCP](./closed/POSITRONIC_MCP_SETUP_EDITOR_UX_PLAN.md) —
  descobrimento de tools e salvamento sem `pending-tools`; reusado por F5.
- [HOME/Harness](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md) —
  identidade/contexto e autoridade do canal local; `LocalOperator`
  continua exclusivo in-process.
- [Inspeção do código atual](../reports/POSITRONIC_F3_CODE_REVIEW_2026-10-17.md)
  — snapshot, fontes e 23 achados de consistência (C08/C09/C19/C20 são
  os mais relevantes para F5).
