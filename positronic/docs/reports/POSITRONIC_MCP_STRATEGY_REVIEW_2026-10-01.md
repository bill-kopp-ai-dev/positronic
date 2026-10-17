# Relatório de análise estratégica — MCP Docker: F2.1 vs F5 (Docker MCP Toolkit)

- **Data:** 2026-10-01
- **Autor:** análise técnica a pedido do operador
- **Escopo:** avaliar a decisão arquitetural de migrar o runtime de servidores MCP do broker próprio Positronic (F2.1) para o Docker MCP Catalog / Gateway / Toolkit (F5), em função do estado real do projeto, dos artefatos entregues e das dependências ainda em aberto.
- **Status:** relatório de análise, sem decisão vinculante. Recomendações ao final.
- **Documentos relacionados:**
  - [Plano F5 — Refatoração do MCP Docker para Docker MCP Catalog e Gateway](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md)
  - [Guia de migração F2.1 → F5 (preflight)](../plans/closed/POSITRONIC_F5_MIGRATION.md)
  - [Contrato do substrato F5 verificado em 2026-09-29](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md)
  - [Plano MCP Percival Bench — quatro servidores no Positronic](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md)
  - [Execução do Percival Bench](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md)
  - [Plano F5.13 — MCP TUI Surface](../plans/closed/POSITRONIC_MCP_TUI_SURFACE.md)
  - [ADR 0004 — MCP Docker via direct docker run (no Docker MCP Gateway)](../decisions/0004-mcp-docker-direct.md) (Superseded)
  - [ADR 0004-bis — MCP Docker Catalog](../decisions/0004-bis-mcp-docker-catalog.md) (Accepted em F5)
  - Pacote `positronic-mcp-docker`: [`schema.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/schema.ts), [`store.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/store.ts), [`service.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts), [`broker.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/broker.ts), [`adapter.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/adapter.ts), [`paths.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/paths.ts), [`projection.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/projection.ts)
  - Integração MCP upstream: [`packages/opencode/src/mcp/index.ts`](../../../source/opencode/packages/opencode/src/mcp/index.ts)
  - CLI: [`packages/opencode/src/cli/cmd/positronic-mcp-docker.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-mcp-docker.ts)

---

## 1. Sumário executivo

A estratégia atual (F5) substitui um broker próprio, testado em produção por quatro servidores reais (Percival Bench), por uma camada fina sobre `docker mcp` (CLI + Gateway + Catalog oficial da Docker), motivada pelo [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md). A escolha foi **arquiteturalmente razoável** e coerente com as tendências de supply chain para servidores MCP, mas **não foi concluída conforme o próprio DoD do plano**:

- F5.1/F5.2 (adapter, schemas v2, reconcile manual) e F5.4 (CLI read-only) estão **entregues**;
- F5.13 (TUI read-only `/mcp` e três aliases) está **entregue**;
- **F5.3 (gate do agente) e F5.5 (auditoria durável da invocação) não foram entregues**;
- **F3 (publicação do catálogo OCI `positronic-mcp-catalog`) não foi entregue**;
- A migração F2.1 → F5 está **explicitamente bloqueada** ([POSITRONIC_F5_MIGRATION.md](../plans/closed/POSITRONIC_F5_MIGRATION.md) §8);
- O agente continua consumindo MCP via F2.1 em produção.

A F5 trocou **controle certo** (credenciais segregáveis, pin de digest, ciclo de vida auditável, smoke real validado) por **alavancagem condicional** (catálogo público OCI, OAuth integrado,Gateway mantido pelo vendor) que ainda não se materializou em capacidade de invocação. O trade-off é defensável em tese, mas caro no estágio atual do projeto.

A recomendação principal — explicitada na §6 — é **pausar o investimento incremental em F5 (F5.3+), estabilizar F2.1 como caminho de produção do agente, e abrir uma ADR-0004-ter que descreva o port do subconjunto F5 que é independente de Toolkit (definitions v2, separação definição/ativação, reconcile idempotente por hash) para dentro do broker próprio**. A Opção A desta relatório corresponde a essa recomendação; B e C são alternativas que o operador deve considerar.

---

## 2. Análise do problema

### 2.1 O que o Positronic realmente precisa de um runtime MCP

A partir dos documentos canônicos, o runtime de servidores MCP no Positronic precisa satisfazer, em ordem de criticidade:

1. **Descoberta de tools agent-allowed** com gate que filtra tools internas acidentais (ex.: `mcp-add`, `mcp-config-set`, `mcp-activate-profile` expostas por `dynamic-tools` no Gateway), exige origem verificável e tool explicitamente habilitada ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §97-103](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L97-L103)).
2. **Chamada de tools** com gate aplicado **na fronteira MCP usada pelo agente, antes de registrar ferramentas e novamente antes de cada chamada** ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §101](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L101)).
3. **Modelo "global vs local"** com definição separada de ativação, local vencendo em colisão, e ativação por projeto materializada em um profile imutável por hash de conteúdo ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §89-95](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L89-L95)).
4. **Credenciais segregáveis por projeto** — separadas do mecanismo Docker quando este as compartilha ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §95](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L95), [POSITRONIC_MCP_PERCIVAL_BENCH.md §46-55](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L46-L55)).
5. **Pin de digest verificável** — para servidores locais, validar o digest da imagem antes da ativação; rejeitar tag mutável onde pin for obrigatório ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §103](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L103), [POSITRONIC_F5_SUBSTRATE_CONTRACT.md §32-44](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L32-L44)).
6. **Auditoria durável** — registro antes da decisão e depois do resultado, com falha de auditoria negando a operação ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §107](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L107)).
7. **Independência de Desktop** — operar em hosts headless, CI, rootless, sem obrigar Docker Desktop ([ADR 0004 §35-46](../decisions/0004-mcp-docker-direct.md#L35-L46)).
8. **Migração reversível** a partir do F2.1 sem perda de configuração ([POSITRONIC_F5_MIGRATION.md §1-6](../plans/closed/POSITRONIC_F5_MIGRATION.md#L1-L6)).

### 2.2 Estado verificado em 2026-09-29 e 2026-09-30

O [POSITRONIC_F5_SUBSTRATE_CONTRACT.md](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md) registra o que está provado no host alvo:

| Item | Estado verificado |
|---|---|
| Docker CLI 29.7.2, plugin `docker-mcp` v0.43.3, Desktop CLI v0.4.4 instalados | ✅ confirmado |
| `docker mcp catalog list/show/pull/server ls/server inspect` e `profile create/list/show/server add/server remove/tools` | ✅ funcionam |
| `gateway run --profile <id> --dry-run` valida imagem e lista tools | ✅ confirmado |
| `gateway run --profile <id>` em modo real injeta tools internas (`dynamic-tools`) | ⚠️ confirmado — exige gate adicional (F5.3) ainda não escrito |
| Catálogo público Docker disponível para inspeção | ✅ |
| Catálogo OCI Positronic publicado (`positronic-mcp-catalog`) | ❌ **inexistente**; F3 não entregou |
| `mcp profile reconcile <project>` cria profile Docker imutável por hash, com marker de ownership | ✅ confirmado em smoke |
| `mcp profile reconcile` acionado por ativação v2 automaticamente | ❌ **não** — pendente F5.1/F5.2 |
| `activeConfigs(projectPath)` em [`packages/opencode/src/mcp/index.ts`](../../../source/opencode/packages/opencode/src/mcp/index.ts) injeta Gateway ao agente | ❌ **não** — segue caminho F2.1 |
| Migração F2.1 → F5 executável end-to-end | ❌ **explicitamente bloqueada** até equivalência comprovada |

Ou seja: **o caminho quente do agente em produção em 2026-10-01 ainda é o F2.1**. O F5 construiu uma superfície de inspeção e reconciliação manual, mas não injetou nada novo no agente.

### 2.3 As duas implementações lado a lado

#### F2.1 — `@positronic/mcp-docker` (broker próprio)

- Manifesto Positronic com `runtime.type: "container"`, `runtime.image: "<ref>@sha256:<digest>"` (digest **obrigatório**, sem `:latest`) ([ADR 0004 §54-82](../decisions/0004-mcp-docker-direct.md#L54-L82)).
- `ContainerBroker` é o único caller de `docker run/stop/rm` no sistema ([ADR 0004 §28-34](../decisions/0004-mcp-docker-direct.md#L28-L34), [`broker.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/broker.ts)).
- `activeConfigs(projectPath)` em [`service.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts) lê `registry.json` global e `mcp.json` per-project e injeta comandos `docker run --rm --interactive` no cliente MCP ([POSITRONIC_MCP_PERCIVAL_BENCH.md §6-10](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L6-L10)).
- Schema validado por `validateManifest` ([`schema.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/schema.ts)).
- Lock de ativação via criação de diretório (não `flock`); fragilidade conhecida ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §54](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L54), [POSITRONIC_MCP_PERCIVAL_BENCH.md §104](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L104)).
- Smoke real validado com quatro servidores (AgentMail, Khan, Deep Research, Notes) em [`POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md`](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md), todos com `scope: "project"` ([POSITRONIC_MCP_PERCIVAL_BENCH.md §18-23](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L18-L23)).
- Credenciais segregáveis: cada manifest monta seu próprio arquivo de segredos em modo `0600` no diretório `$POSITRONIC_HOME/mcp/secrets/<server>.env`, com UID/GID controlado por imagem e mount bind ([POSITRONIC_MCP_PERCIVAL_BENCH.md §46-55](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L46-L55)).

#### F5 — `docker mcp` CLI + Gateway

- Catálogo OCI público Docker disponível para inspeção; custom catalog exigindo F3 ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §69](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L69)).
- Profiles gerenciados pela Docker, em namespace do host; reconciliação imutável por hash de conteúdo com marker de ownership ([POSITRONIC_F5_SUBSTRATE_CONTRACT.md §53-61](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L53-L61)).
- Credenciais OAuth são estado do Docker, **compartilhadas entre profiles** ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §95](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L95), [ADR 0004-bis §33](../decisions/0004-bis-mcp-docker-catalog.md#L33)).
- Plugin `docker-mcp` standalone instalável em `~/.docker/cli-plugins/docker-mcp` para hosts sem Desktop ([ADR 0004-bis §31](../decisions/0004-bis-mcp-docker-catalog.md#L31)).
- Catálogo público contém servidores remotos sem imagem local para validar; tag `:latest` **não** equivale a digest fixo ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §62](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L62)).
- `dynamic-tools` (habilitado por default no host) expõe tools internas (`mcp-add`, `mcp-config-set`, `mcp-activate-profile`) que **contornariam** o gate se não fossem filtradas explicitamente ([POSITRONIC_F5_SUBSTRATE_CONTRACT.md §37-44](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L37-L44), [POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §101](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L101)).
- Não há `--label` no Gateway nem composição de múltiplos profiles em um único processo ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §61](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L61)).
- TUI read-only `/mcp` (+ aliases `/mcp-catalogs`, `/mcp-profiles`, `/mcp-legacy`) implementada em [POSITRONIC_MCP_TUI_SURFACE.md](../plans/closed/POSITRONIC_MCP_TUI_SURFACE.md).

### 2.4 Modelo "global vs local" — onde cada estratégia mora

O [POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §89-95](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L89-L95) define o modelo de forma precisa:

| Conceito | Global (user-scoped) | Local (project-scoped) |
|---|---|---|
| Definição | `$POSITRONIC_HOME/mcp/profiles/<name>.json` | `<projectPath>/.positronic/mcp/profiles/<name>.json` |
| Ativação | `$POSITRONIC_HOME/mcp/activation.json` | `<projectPath>/.positronic/mcp.json` (`schemaVersion: 2`, entradas `{scope, name}`) |

Pontos críticos:
- Definição global **não** é ativada automaticamente para todos os projetos — ativação é decisão separada.
- Esses arquivos são **especificações Positronic**, não profiles Docker.
- Composição por projeto: global + local, **local vence** em colisão pelo identificador lógico do servidor.
- A composição é materializada como **um profile Docker gerado por projeto** via `profile.reconcile` (idempotente, sob lock).
- Em falha, preserva último estado válido e registra erro; o lock cobre leitura + reconciliação + gravação ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §93](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L93)).
- Profile Docker e credenciais OAuth são estado do Docker; OAuth compartilhada entre profiles.

Este modelo é genuinamente bom. O ponto crítico é que ele **não depende do Toolkit** — depende apenas do formato de arquivos Positronic e do conceito de "compor ativações em um plano imutável por hash". O Toolkit é apenas o executor desse plano. Trocar o executor não precisa invalidar o modelo.

---

## 3. Comparação entre estratégias

### 3.1 Matriz objetiva

| Critério | F2.1 (broker próprio) | F5 (Docker MCP Toolkit) | Híbrido proposto (Opção B) |
|---|---|---|---|
| Tamanho de código auditável | Médio (broker + manifests ~600 linhas em [`positronic-mcp-docker`](../../../source/opencode/packages/positronic-mcp-docker/src)) | Pequeno (wrapper fino sobre `docker mcp` CLI) | Médio — internaliza o subconjunto bom do F5 (definitions v2, reconcile, hash) |
| Dependência externa | Nenhuma além do Docker engine | Docker CLI + plugin `docker-mcp` (Desktop 4.62+/4.63+) | Nenhuma além do Docker engine |
| Compatibilidade rootless | ✅ nativa | ⚠️ via plugin standalone; Desktop não | ✅ nativa |
| Pin de digest verificável | ✅ obrigatório por design ([ADR 0004 §82](../decisions/0004-mcp-docker-direct.md#L82)) | ⚠️ parcial — Gateway aceita tag mutável; requer validação externa ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §62,103](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L62)) | ✅ herdado do F2.1 |
| Credenciais segregáveis por projeto | ✅ bind-mount de `secrets/*.env` modo `0600` ([POSITRONIC_MCP_PERCIVAL_BENCH.md §48](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L48)) | ❌ OAuth compartilhada entre profiles ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §95](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L95)) | ✅ preservado do F2.1 |
| Controle do ciclo de vida de containers | ✅ broker é único caller de `docker run/stop/rm` ([ADR 0004 §28-34](../decisions/0004-mcp-docker-direct.md#L28-L34)) | ❌ Gateway gerencia ciclo; labels Positronic não garantidas ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §87](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L87)) | ✅ preservado do F2.1 |
| Catálogo versionado e assinável | ❌ registry JSON próprio, sem OCI | ✅ catálogo OCI Docker público + custom | ⚠️ registry Positronic, com publicação OCI opcional |
| Risco de supply chain | Médio — dependemos de pin local | Baixo para imagens Docker-assinadas; alto para terceiros sem assinatura ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §62](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L62)) | Médio — depende de pin local |
| Compatibilidade com OpenCode upstream | ✅ via `activeConfigs` em [`packages/opencode/src/mcp/index.ts`](../../../source/opencode/packages/opencode/src/mcp/index.ts) | ✅ injeção via Gateway `stdio` | ✅ idem F2.1 |
| Complexidade para o operador | Baixa — manifests JSON + `mcp activate/deactivate` | Média — profiles + activation + reconcile + trustedCatalogs policy | Baixa — idem F2.1 com activation v2 |
| Risco de breaking change por vendor | N/A | Real — versão fixa e teste de contrato necessários ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §156](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L156)) | N/A |
| Smoke real com invocação | ✅ 4 servidores validados no Percival Bench | ❌ agent gate não escrito; `gateway run --dry-run` exercita só handshake | ✅ herdado do F2.1 |
| Estado de produção em 2026-10-01 | ✅ em uso pelo agente | ❌ read-only diagnostic; sem injeção ao agente | n/a |

### 3.2 Análise qualitativa

#### Pontos fortes da F5

1. **Alinhamento com ecossistema oficial.** Quando o Docker MCP Toolkit amadurecer (e a documentação sugere que está amadurecendo), o Positronic herda correções, novos transports (SSE, streaming HTTP), OAuth providers e ferramentas de inspeção sem custo de manutenção ([ADR 0004-bis §53](../decisions/0004-bis-mcp-docker-catalog.md#L53)).
2. **Catálogo público versionado por digest** é o caminho certo para supply chain de MCP servers — quem assina são os mantenedores upstream, não nós.
3. **`profile.reconcile` idempotente com hash de conteúdo + marker de ownership** é genuinamente bom e elimina toda uma classe de bugs (estado intermediário inconsistente).
4. **Separação definição × ativação × composição** é um modelo mais limpo que o F2.1, que misturava `registry.json` e `mcp.json` no mesmo arquivo.
5. **CLI read-only** (`catalog list/show`, `profile list/show/preview`, `profile validate`) fornece uma superfície de inspeção padronizada que existe em F2.1 só via `positronic mcp-docker registry --format=json`.
6. **TUI read-only** (F5.13) entrega navegação visual que o F2.1 nunca teve, com aliases `/mcp-catalogs`, `/mcp-profiles`, `/mcp-legacy` preservando a visão F2.1 durante a janela de migração.

#### Pontos fracos da F5 (que doem agora)

1. **Credenciais OAuth compartilhadas entre profiles** ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §95](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L95)). Isso é uma regressão real contra a segregação por projeto que o [POSITRONIC_MCP_PERCIVAL_BENCH.md §46-55](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L46-L55) provou ser viável e necessária.
2. **Dependência de Docker Desktop 4.62+ / 4.63+** ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §60](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L60)). Para um agente "OS-level" rodando em hosts heterogêneos (CI, headless, laptops com setups diferentes), isso é uma porta que se abriu — exatamente o motivo pelo qual o [ADR 0004 §35-46](../decisions/0004-mcp-docker-direct.md#L35-L46) original rejeitava o Gateway.
3. **Plugin `docker-mcp` separado do Engine**, com inconsistências já documentadas entre `docker mcp catalog list` e `ls` ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §32](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L32)). Acoplamento à qualidade da CLI.
4. **Tag `:latest` não equivale a digest fixo** ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §62](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L62)). Vocês herdaram o problema clássico de supply chain que iam resolver.
5. **Sem `--label` no Gateway, sem combinação de múltiplos profiles num processo** ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §61](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L61)). Limitações que vocês documentaram e seguiram.
6. **`dynamic-tools` expõe tools internas** ([POSITRONIC_F5_SUBSTRATE_CONTRACT.md §37-44](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L37-L44)) — exigiu gate adicional (F5.3) que ainda não existe. Até esse gate ser escrito, o Positronic **não pode injetar o Gateway no agente** sob pena de expor `mcp-add`, `mcp-config-set`, `mcp-activate-profile`.
7. **Catálogo público contém servidores remotos sem imagem local para validar** ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §62](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L62)). Política separada ainda não decidida.
8. **Migração F2.1 → F5 explicitamente bloqueada** ([POSITRONIC_F5_MIGRATION.md §8](../plans/closed/POSITRONIC_F5_MIGRATION.md#L8)). Vocês estão pagando o custo do F5 sem poder desligar o F2.1.
9. **Catálogo Positronic (`positronic-mcp-catalog`) não publicado** — F3 não entregou a referência OCI, o content digest, nem prova de publicação ([POSITRONIC_F5_SUBSTRATE_CONTRACT.md §11](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L11)).

#### Pontos fortes da F2.1

1. **Smoke real validado em produção** com quatro servidores heterogêneos (AgentMail, Khan, Deep Research, Notes), exercitando `initialize`, `tools/list` e chamada real de cada um ([POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md)).
2. **Broker é o único caller de `docker run/stop/rm`** no sistema ([ADR 0004 §28-34](../decisions/0004-mcp-docker-direct.md#L28-L34)) — superfície auditável mínima.
3. **Manifests JSON** com digest pin obrigatório, validado por `validateManifest` ([`schema.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/schema.ts)).
4. **Credenciais segregáveis por projeto** via bind-mount de `secrets/*.env` em modo `0600` ([POSITRONIC_MCP_PERCIVAL_BENCH.md §48](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L48)).
5. **Compatibilidade rootless** ([ADR 0004 §50](../decisions/0004-mcp-docker-direct.md#L50)).
6. **Compatibilidade com qualquer Docker host** ([ADR 0004 §45](../decisions/0004-mcp-docker-direct.md#L45)).
7. **Manifests são inspeção**: você sempre sabe exatamente quais containers estão rodando, com quais mounts, networks e secrets.

#### Pontos fracos da F2.1

1. **Reimplementa ciclo de containers** que `docker` CLI já faz ([ADR 0004-bis §30](../decisions/0004-bis-mcp-docker-catalog.md#L30)).
2. **Sem build provenance / SBOM assinados** ([ADR 0004-bis §22](../decisions/0004-bis-mcp-docker-catalog.md#L22)).
3. **Sem OAuth flow integrado** ([ADR 0004-bis §23](../decisions/0004-bis-mcp-docker-catalog.md#L23)).
4. **Sem custom catalogs via OCI registry** ([ADR 0004-bis §24](../decisions/0004-bis-mcp-docker-catalog.md#L24)).
5. **Lock via criação de diretório**, não `flock` ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §54](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L54)).
6. **Modelo "registry + activation" mistura definição e ativação** num mesmo arquivo — menos limpo que a separação definição × ativação × composição da F5.
7. **Capacidades operacionais** (ativar, desativar, inspecionar, atualizar) cobertas de forma mais simples — sem TUI read-only dedicada.

### 3.3 O sinal mais importante do plano F5

Releitura literal de [POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §199](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L199):

> *"A entrega está concluída quando os critérios acima passarem, os ADRs e skills refletirem o comportamento implementado e o guia permitir migrar sem perda de configuração."*

E de [POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §71](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L71):

> *"Não presumir que o Gateway oferece controle individual dos containers, labels customizadas, digest pinning ou isolamento de credenciais por projeto. Cada garantia só entra no DoD quando houver mecanismo comprovado e teste correspondente; quando o Gateway não a oferecer, a ação sensível falha fechada ou recebe uma exceção explícita do operador registrada na política."*

A F5 escreveu seu próprio critério de DoD honesto e **ele está falhando**. F5.3, F5.5 e F5.6 não foram entregues. A migração F2.1→F5 está bloqueada. Isso não é vergonha — é o ponto de decisão: fechar (Opção C) ou reconhecer que o F3 que motivou F5 não chegou (Opções A e B).

---

## 4. Pontos críticos identificados na implementação atual

Com base em leitura direta do código e dos planos:

### 4.1 `positronic-mcp-docker/src/broker.ts` é o coração do F2.1

Vide [`broker.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/broker.ts). Implementa o contrato `ContainerBroker` declarado em [ADR 0004 §86-98](../decisions/0004-mcp-docker-direct.md#L86-L98). É o único caminho que invoca `docker` no fork — uma propriedade importante de segurança que se perde no Gateway.

### 4.2 `activeConfigs` é o ponto de injeção

[`packages/opencode/src/mcp/index.ts`](../../../source/opencode/packages/opencode/src/mcp/index.ts) consome `activeConfigs(projectPath)` (definido em [`service.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts)) e injeta as entradas MCP no cliente MCP do OpenCode. Este é o **ponto exato** que precisaria ser bifurcado para alternar entre F2.1 (broker) e F5 (Gateway `docker mcp gateway run --profile <id>`).

### 4.3 TUI F5.13 é read-only e não toca o agente

A [POSITRONIC_MCP_TUI_SURFACE.md](../plans/closed/POSITRONIC_MCP_TUI_SURFACE.md) entrega `/mcp` + aliases read-only. As 4 seções (overview, catalogs, profiles, legacy) leem HTTP endpoints (`mcpStatus`, `mcpCatalogs`, `mcpCatalogShow`, `mcpProfileList`, etc.) que não disparam mutação Docker. Isso é correto como superfície diagnóstica e **não conflita** com qualquer uma das três opções deste relatório.

### 4.4 O "Legacy F2.1" sobrevive na TUI

A seção `/mcp-legacy` da TUI preserva a visão F2.1 (`registry.json`, `manifests`, `containers` broker-owned) — explicitamente para a janela de migração ([POSITRONIC_MCP_TUI_SURFACE.md](../plans/closed/POSITRONIC_MCP_TUI_SURFACE.md)). Isso é evidência direta de que **F2.1 não foi desligado**.

### 4.5 O `validateManifest` é o validator do F2.1

[`schema.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/schema.ts) contém `validateManifest` que rejeita `secrets` não vazios e não possui campo `env` ([POSITRONIC_MCP_PERCIVAL_BENCH.md §48](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L48)). Para F5, "permanece somente para F2.1; o novo formato precisa de validador próprio" ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §103](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L103)). Esse validador próprio ainda não foi escrito.

### 4.6 `policy.mcp.trustedCatalogs` é a versão Positronic de opt-in

[`@positronic/policy-hierarchy`](../decisions/0011-policy-hierarchy.md) define `policy.mcp.trustedCatalogs` como lista de catálogos com referência exata (digest se suportado, ou versão + digest de conteúdo após pull) ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §99](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L99)). Default `[]`. Esta camada é genuinamente independente do Toolkit — pode ser portada para qualquer executor.

### 4.7 `reconcile` como conceito, não como comando Docker

O `reconcile` da F5 ([POSITRONIC_F5_SUBSTRATE_CONTRACT.md §53-61](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L53-L61)) calcula hash de conteúdo, aplica `--disable-all`, valida o JSON resultante, escreve marker de ownership. **Nenhuma dessas etapas é exclusiva do Toolkit** — são etapas de uma transformação determinística de um plano de composição em um estado Docker. O Toolkit é apenas um alvo onde o estado final é materializado.

---

## 5. Três opções de reconciliação

### 5.1 Opção A — Pausar F5 e estabilizar F2.1 como caminho de produção

**Premissa:** F3 não chegou; F5.3+ tem dependências abertas; o agente continua em F2.1.

**Ações concretas:**

1. **Congelar F5.1/F5.2/F5.4/F5.13 como superfície read-only diagnóstica.** Não regridem; continuam disponíveis para inspeção.
2. **Não iniciar F5.3, F5.5, F5.6** enquanto F3 não entregar artefato OCI publicado, content digest e prova de publicação.
3. **Estabilizar F2.1** com correções conhecidas:
   - Substituir lock via criação de diretório por `flock` em [`store.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/store.ts) e [`service.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts).
   - Validar UID/GID do mount para secrets no broker (gate de leitura explícito, não contorno de permissão) ([POSITRONIC_MCP_PERCIVAL_BENCH.md §55](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md#L55)).
   - Generalizar separação definição × ativação em **definitions v2** (abaixo).
4. **Portar o subconjunto F5 que é independente de Toolkit** (definitions v2, schemaVersion 2, perfis Positronic em `mcp/profiles/<name>.json`, `reconcile` idempotente por hash, `policy.mcp.trustedCatalogs`) para dentro do broker F2.1.
5. **Manter `validateManifest` F2.1** como validador de entrada; coexistir com novo validador v2 quando a migração estiver comprovada.
6. **A TUI F5.13 permanece read-only** e serve como superfície de inspeção do estado v2.

**Resultado:** o agente continua com invocação F2.1 (que funciona). Operador ganha `reconcile` idempotente e definitions v2. Nenhuma dependência de Toolkit. Credenciais permanecem segregáveis.

**Quando reverter para Opção C:** quando F3 entregar catálogo OCI real e assinado, e houver capacidade de fechar F5.3 (gate do agente) sem reescrever o que F2.1 já faz.

### 5.2 Opção B — Cortar Toolkit, internalizar executor F5

**Premissa:** F5 vale o modelo, mas o Toolkit não vale a dependência. Portar o subconjunto F5 para dentro do broker F2.1.

**Ações concretas:**

1. **ADR-0004-ter** revogando o 0004-bis, com justificativa registrada (F3 não chegou; credenciais compartilhadas; dependência de versão de Desktop; custo de manter gate contra `dynamic-tools`).
2. **Portar para `positronic-mcp-docker`:**
   - Definitions v2 em `$POSITRONIC_HOME/mcp/profiles/<name>.json` e `<projectPath>/.positronic/mcp/profiles/<name>.json` (já são arquivos Positronic, sem dependência do Toolkit).
   - `activation.json` global e `<projectPath>/.positronic/mcp.json` com `schemaVersion: 2` e entradas `{scope, name}` (idem).
   - Composição "global + local, local vence" (lógica pura, sem Docker).
   - `reconcile` como transformação determinística: plano de composição → hash de conteúdo → conjunto imutável de containers (imagem, mounts, env, network) materializado via `docker run` direto.
   - `policy.mcp.trustedCatalogs` versionada ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §99](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L99)).
3. **Descontinuar `McpDockerService` como wrapper de `docker mcp` CLI** ([`adapter.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/adapter.ts)) e [`DockerMcpAdapter`](../../../source/opencode/packages/positronic-mcp-docker/src/adapter.ts).
4. **Reescrever o adapter** para falar com o broker Positronic direto, expondo as mesmas 9 capabilities atuais (`mcp.catalog.list/show/verify/servers`, `mcp.server.inspect`, `mcp.profile.list/show/preview/reconcile`) sem dependência do plugin `docker-mcp`.
5. **TUI F5.13 read-only permanece**, mas com backend broker.
6. **Migração dos manifests F2.1 existentes** preservada (Percival Bench continua válido).

**Resultado:** o agente continua em F2.1, mas com definitions v2 e reconcile. Credenciais permanecem segregáveis. Catálogo OCI do Toolkit é descartado; substituído por catálogo Positronic (filesystem local + OCI opcional).

**Risco residual:** "reinventar a roda" do catálogo. Mitigação: catálogo Positronic local cobre o caso comum; publicação OCI opcional quando F3 chegar.

### 5.3 Opção C — Forçar F5.3 + F5.5 com F3 mínimo

**Premissa:** F5 é o caminho certo; vale o investimento de fechar o que falta.

**Ações concretas:**

1. **F3 (mínimo):** publicar `positronic-mcp-catalog` como artefato OCI, com referência e content digest. Sem isso, E2E de catálogo customizado não fecha ([POSITRONIC_F5_SUBSTRATE_CONTRACT.md §11](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L11)).
2. **F5.3:** gate de descoberta e chamada. Excluir tools internas (`mcp-add`, `mcp-config-set`, `mcp-activate-profile`) do agente; comparar entrada do catálogo, membership no profile e tool ownership antes de publicar/callar ([POSITRONIC_F5_SUBSTRATE_CONTRACT.md §40-44](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md#L40-L44)).
3. **F5.5:** auditoria durável da invocação, gravada **antes** da decisão e **depois** do resultado; falha de auditoria nega a operação ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §107](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L107)).
4. **F5.6:** validador próprio para entradas de catálogo v2 (substituir `validateManifest` F2.1).
5. **Ativar reconciliação a partir de ativação v2** (acionar `reconcile` quando uma entrada é gravada em `mcp.json`).
6. **Migração F2.1 → F5** com equivalência comprovada: digest, mounts, rede, secrets; rollback documentado ([POSITRONIC_F5_MIGRATION.md §1-6](../plans/closed/POSITRONIC_F5_MIGRATION.md#L1-L6)).

**Resultado:** F5 concluído conforme DoD. Agente passa a consumir via Gateway.

**Risco:** aceitação de que o Toolkit **vai** entregar o que promete, e que vocês topam viver com credenciais compartilhadas e ausência de labels. Risco de breaking change por vendor é real ([POSITRONIC_F5_MCP_CATALOG_REFACTOR.md §156](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md#L156)).

---

## 6. Recomendação

**Recomendo Opção A como default, com Opção B como desvio natural se F3 continuar sem entregar OCI em 2026-Q4.**

A Opção A é a que melhor respeita o DoD que vocês mesmos escreveram: *"a entrega está concluída quando os critérios acima passarem"* — e F5 não passa hoje. Estabilizar F2.1 não é retrocesso; é reconhecimento de que F5 é uma **aposta de longo prazo** que precisa de F3 antes de virar caminho quente.

A Opção B é a evolução natural da Opção A: quando o operador decidir que F3 está atrasado demais, o port para o broker é viável porque o modelo bom do F5 é independente do Toolkit. Definitions v2, ativação `{scope, name}`, `reconcile` por hash, `policy.mcp.trustedCatalogs` — tudo isso vive em arquivos Positronic e pode ser materializado em qualquer executor.

A Opção C é defensável **se e somente se** F3 entregar artefato OCI publicado, content digest e prova de publicação **antes do início de F5.3**. Sem isso, F5.3 não pode ser exercitado end-to-end e vocês ficam com gate escrito mas não provado — mesmo problema que já tiveram.

Em todas as três opções, a **TUI F5.13 permanece como superfície read-only útil** e não precisa ser reescrita. A camada HTTP/TUI é ortogonal ao executor.

### Próximos passos concretos (na ordem de execução sugerida)

1. **Decisão registrada em ADR-0004-ter** (ou atualização do 0004-bis se a escolha for Opção C).
2. **Plano de execução do port F5 → F2.1** com escopo claro: definitions v2, activation v2, reconcile por hash, trustedCatalogs policy. Sem dependência de Toolkit.
3. **Critérios de aceite** explícitos e testáveis (mesmo padrão do Percival Bench).
4. **Smoke real** com, no mínimo, 2 dos 4 servidores Percival para validar o port.
5. **Documentação dos templates** `mcp-docker-workflow` e `docker-desktop` atualizada conforme a decisão.

---

## 7. Apêndice — referências cruzadas

### 7.1 Documentos primários

- [POSITRONIC_F5_MCP_CATALOG_REFACTOR.md](../plans/closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md) — plano F5, com DoD, modelo global/local, superfície proposta e registro de execução.
- [POSITRONIC_F5_MIGRATION.md](../plans/closed/POSITRONIC_F5_MIGRATION.md) — guia de migração F2.1 → F5 com preflight explícito.
- [POSITRONIC_F5_SUBSTRATE_CONTRACT.md](../plans/closed/POSITRONIC_F5_SUBSTRATE_CONTRACT.md) — registro do substrato Docker verificado em 2026-09-29.
- [POSITRONIC_MCP_PERCIVAL_BENCH.md](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH.md) e [POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md](../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md) — smoke real com 4 servidores, único end-to-end comprovado.
- [POSITRONIC_MCP_TUI_SURFACE.md](../plans/closed/POSITRONIC_MCP_TUI_SURFACE.md) — superfície TUI read-only `/mcp` e aliases.
- [POSITRONIC_F3_EXECUTION_PLAN.md](../plans/POSITRONIC_F3_EXECUTION_PLAN.md) — plano F3 do marketplace, com dependência OCI que não foi entregue.

### 7.2 Decisões arquiteturais

- [ADR 0004](../decisions/0004-mcp-docker-direct.md) — broker próprio, F0.
- [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md) — Toolkit, F5. Superseded proposto pela Opção A/B.
- [ADR 0005](../decisions/0005-project-organization.md) — organização per-project.
- [ADR 0006](../decisions/0006-permissive-default.md) — permissividade por default, com §5 sobre MCP.
- [ADR 0011](../decisions/0011-policy-hierarchy.md) — hierarquia de política, base de `policy.mcp.trustedCatalogs`.

### 7.3 Código do fork

- Pacote F2.1/F5:
  - [`positronic-mcp-docker/src/schema.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/schema.ts) — `validateManifest`, schemas v1 e v2.
  - [`positronic-mcp-docker/src/store.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/store.ts) — registry, activation, lock (atualmente via diretório).
  - [`positronic-mcp-docker/src/service.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/service.ts) — `activeConfigs`, capabilities experimentais.
  - [`positronic-mcp-docker/src/broker.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/broker.ts) — `ContainerBroker`, único caller de `docker run/stop/rm`.
  - [`positronic-mcp-docker/src/adapter.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/adapter.ts) — `DockerMcpAdapter`, wrapper sobre `docker mcp` CLI.
  - [`positronic-mcp-docker/src/paths.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/paths.ts) — `profilePath`, `activationPath`, `managedProfilePath`, `reconcileLockPath`.
  - [`positronic-mcp-docker/src/projection.ts`](../../../source/opencode/packages/positronic-mcp-docker/src/projection.ts) — `projectProfile`, projection da composição.
- Integração:
  - [`packages/opencode/src/mcp/index.ts`](../../../source/opencode/packages/opencode/src/mcp/index.ts) — ponto de injeção das configs MCP no cliente OpenCode.
  - [`packages/opencode/src/cli/cmd/positronic-mcp-docker.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-mcp-docker.ts) — CLI do operador.
- TUI:
  - [`packages/tui/src/feature-plugins/positronic/mcp/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/mcp/layout.tsx) — 4 seções + help overlay (read-only).
  - [`packages/tui/src/feature-plugins/positronic/mcp/actions.ts`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/mcp/actions.ts) — `mcpActions` com reconcile desabilitado e hint de CLI.
  - [`packages/tui/src/feature-plugins/positronic/mcp/routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/mcp/routes.tsx) — 4 aliases + helper `openMcp`.

### 7.4 Capacidades e templates

- [`positronic/docs/capabilities/mcp-docker.md`](../capabilities/mcp-docker.md) — capability canônica da área.
- Templates em [`positronic/share/templates/global-skills/`](../../share/templates/global-skills/) — `mcp-docker-workflow` e `docker-desktop`, ainda marcados como pendentes de atualização pelo plano F5 §65.
