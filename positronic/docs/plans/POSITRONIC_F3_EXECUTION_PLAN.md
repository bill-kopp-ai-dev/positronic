# Plano F3 — Installer, Release, Marketplace, Remote Clients

- **Status:** distribuição/operacionalização pendentes; pré-requisitos de runtime e templates entregues parcialmente
- **Date:** 2026-09-18
- **Revisão:** 2026-10-17 — incorporação dos aceites R9, R10, R11.4, R12 e R13.1 em F3.0; [auditoria de desenvolvimento de 2026-10-12](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md)
- **Phase:** F3
- **Depends:** implementação F2 entregue; aceites operacionais F2 ainda
  pendentes e devem ser registrados antes do release

## Goal

Transformar `alternative-positronic` de um fork funcional em um **produto distribuível**: instalável headless em NAS/VPS, com pipeline de release, ecossistema de skills/MCPs, e capacidade de acesso remoto.

## Filosofia

- **Distribuição self-hosted first** — single-binary, single-binary install, sem dependências externas obrigatórias
- **Boot integration nativo** — `systemd --user` é o caminho recomendado (não Docker)
- **Provenance verificável** — sigstore/cosign em tudo publicado
- **Marketplace opt-in** — skills/MCPs de terceiros nunca auto-instalam
- **Docs user-facing ≠ docs de arquitetura** — separar público de dev

## Cherry-pick map

F3 pode reusar o upstream onde houver contrato compatível; a presença de
um script ou workflow upstream **não** equivale a release Positronic.

| Componente | Fonte | Status |
|---|---|---|
| Install script | `source/opencode/install` | upstream presente; customização Positronic pendente |
| Binary build (Bun compile) | ferramentas de build upstream | estudar reuso; sem artefatos Positronic publicados |
| Web, desktop, ACP, Slack | superfícies upstream | existem no fork; não demonstram features Positronic nos clientes |
| Marketplace / registry | próprio | não entregue |
| Remote TUI client | reuso de transporte/API upstream, se compatível | cliente e smoke pendentes |
| systemd `--user` | próprio, sobre `opencode serve` | não entregue |

## Pré-requisitos existentes e limites

- `positronic/share/templates/{identity,project,global-skills}/` já
  contém AGENTS/SOUL/USER, PROJECT/policy/project.json, `skill-creator`
  e `project-bootstrap`. O
  [`positronic-dev.sh`](../../scripts/positronic-dev.sh) isola XDG/TMPDIR,
  prepara o HOME e semeia skills ausentes durante **desenvolvimento**.
- `@positronic/projects` já implementa scaffold a partir dos templates,
  Git init, flags `--skip-git`, `--skip-bootstrap` e
  `--bootstrap-only`, clone e exclusão; a
  [criação interativa](./closed/POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md)
  é trabalho paralelo entregue. Estes itens não dependem de reimplementação
  pelo instalador, mas seus smokes pós-instalação continuam abertos.
- `@positronic/global-agent` já gerencia identidade e tokens com hash,
  rate limit e auditoria; o servidor possui auth HTTP e WebSocket upstream.
  Ainda falta comprovar uma experiência TUI remota e recursos Web/Mobile
  Positronic. Ver [plano do HOME](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md).
- O caminho MCP vigente é o [broker local](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md)
  da [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md).
  O antigo [F5 Catalog/Gateway](./closed/POSITRONIC_F5_MCP_CATALOG_REFACTOR.md)
  está arquivado; catálogo público futuro é uma proposta de **distribuição**,
  não um pré-requisito para o runtime MCP local.

## Entregas F3

### F3.1 — Installer

**Estado em 2026-10-12:** upstream `install` disponível, ainda com
`APP=opencode` e URLs `opencode.ai`; não há instalador Positronic
distribuível nem smoke pós-instalação. Os itens abaixo são critérios
propostos, não comandos disponíveis hoje. O binário do fork ainda se
chama `opencode` (ADR 0003); antes de anunciar comandos
`alternative-positronic`, decidir se serão aliases/wrappers ou atualizar
os exemplos para o binário entregue.

- **Install script** reusado do upstream OpenCode, customizado para nosso fork:
  - `$ curl -fsSL https://alternative-positronic.dev/install | bash`
  - Detecta arquitetura (linux-x64, linux-arm64, darwin-arm64, etc.)
  - Resolve PATH (XDG-compliant)
  - Não inclui GUI (deskitless)
- **Package managers**: `npm i -g @alternative-positronic/cli`, `brew install`, `paru -S alternative-positronic-bin`
- **Verificação do ambiente**: detecta se Docker daemon disponível, warns se ausente, sugere instalação
- **Smoke test pos-install**: roda `alternative-positronic --version` e `--check`
- **Persistencia global (contrato obrigatorio)**: `$HOME/.positronic` no
  HOME do usuario alvo; preservar `POSITRONIC_HOME` absoluto explicito.
  Antes de iniciar o binario, definir XDG_DATA_HOME, XDG_CONFIG_HOME,
  XDG_STATE_HOME, XDG_CACHE_HOME e TMPDIR sob
  `$POSITRONIC_HOME/runtime/{data,config,state,cache,tmp}`, como o lancador dev.
  Nao instalar dados em `~/home/.positronic` nem no HOME de root. Manter
  capsulas/indices nos projetos e journals separados por projectKey.
  Nao sobrescrever identidade existente. Ver
  [plano do agente global](./closed/POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md).
- **Scaffolding de `$HOME/.positronic` (F3.1.scaffold)** — tarefa
  obrigatoria do instalador, executada apos deteccao de PATH e antes do
  primeiro `--check`:
  1. Resolve `$POSITRONIC_HOME` com `resolvePositronicPaths({ HOME: targetUserHome })`
     exatamente como o runtime faz. Nao aceitar `~$USER`, `~/home`,
     `$SUDO_USER` nem `$HOME` do instalador; usar `getent passwd $TARGET_USER`
     ou equivalente POSIX.
  2. Cria a arvore abaixo com `mkdir(..., { recursive: true, mode: 0o700 })`
     e **somente** quando os arquivos nao existem (idempotente; nunca
     sobrescrever identidade existente):
     ```
     $POSITRONIC_HOME/
     ├── AGENTS.md                   <- copiado de templates/identity/AGENTS.md
     ├── identity/
     │   ├── SOUL.md                 <- copiado de templates/identity/SOUL.md
     │   ├── USER.md                 <- copiado de templates/identity/USER.md
     │   └── versions/                (mkdir vazio, mode 0o700)
     ├── policy.json                 <- default global do runtime, se ausente
     ├── journals/global/             (mkdir, mode 0o700; JOURNAL.md criado
     │                                 na primeira escrita pelo agent runtime)
     └── global-skills/
         ├── skill-creator/
         │   └── SKILL.md             <- template de criação de skills
         └── project-bootstrap/
             └── SKILL.md             <- template do bootstrap interativo
     ```
  3. Define ownership ao `$TARGET_USER:$TARGET_GROUP` quando rodando com
     `sudo` (uid/gid vindos do passwd entry, nao de `$SUDO_UID`).
  4. Copia os templates do repo de distribuicao na ordem `AGENTS.md`,
     `SOUL.md`, `USER.md`, `global-skills/skill-creator/SKILL.md`,
     `global-skills/project-bootstrap/SKILL.md`: os tres
     primeiros vêm de `positronic/share/templates/identity/*.md` e as
     duas skills vêm de
     `positronic/share/templates/global-skills/<name>/SKILL.md`.
     Cada copia acontece somente se o destino ainda nao existe. Falha de copia
     nao deve abortar o install: registrar warning e seguir para o operador
  popular manualmente. `policy.json` nao e copiado de um template de projeto:
  criar o default global canonico somente quando ausente, preservando qualquer
  policy existente byte a byte.
  5. Re-executa o install: nenhum dos arquivos acima deve ser sobrescrito
     (atributo `--preserve=timestamps,mode`; documentado no `doctor`).
  6. Validacao pos-install (smoke obrigatorio no Definition of Done):
     ```bash
     export HOME="$(mktemp -d)"
     curl -fsSL https://alternative-positronic.dev/install | bash
     test -f "$HOME/.positronic/AGENTS.md"
     test -f "$HOME/.positronic/identity/SOUL.md"
     test -f "$HOME/.positronic/identity/USER.md"
     test -f "$HOME/.positronic/policy.json"
     test -f "$HOME/.positronic/global-skills/skill-creator/SKILL.md"
     test -f "$HOME/.positronic/global-skills/project-bootstrap/SKILL.md"
     test -d "$HOME/.positronic/identity/versions"
     test -d "$HOME/.positronic/journals/global"
     test -d "$HOME/.positronic/global-skills"
     test "$(stat -c '%a' "$HOME/.positronic")" = 700
     test "$(stat -c '%a' "$HOME/.positronic/identity")" = 700
     test "$(stat -c '%a' "$HOME/.positronic/AGENTS.md")" = 600
     test "$(stat -c '%a' "$HOME/.positronic/policy.json")" = 600
     # Re-executar install: nenhum dos arquivos foi sobrescrito
     EXPECTED_SHA="$(sha256sum "$HOME/.positronic/AGENTS.md" | cut -d' ' -f1)"
     EXPECTED_POLICY_SHA="$(sha256sum "$HOME/.positronic/policy.json" | cut -d' ' -f1)"
     curl -fsSL https://alternative-positronic.dev/install | bash
     [ "$(sha256sum "$HOME/.positronic/AGENTS.md" | cut -d' ' -f1)" = "$EXPECTED_SHA" ]
     [ "$(sha256sum "$HOME/.positronic/policy.json" | cut -d' ' -f1)" = "$EXPECTED_POLICY_SHA" ]
     ```
- **Diretorio de projetos (contrato obrigatorio)**: sem override,
  `projects create <nome>` deve criar `$HOME/Projects/<nome>` no HOME do
  usuario alvo, usando o resolver compartilhado do runtime. Nao usar HOME
  do instalador/root, cwd, prefixo de instalacao ou estado XDG como base.
  Nao exportar `POSITRONIC_PROJECTS=$HOME/Projects`: a variavel representa
  o pai de `Projects/`. Deixa-la ausente ou usar `$HOME`; preservar overrides
  explicitos do operador. Ver [plano de paths](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md).
- **Aceite F3A — resolver padrão de projetos (`project.*`, antigo R7)**:
  este smoke faz parte do Definition of Done do installer F3 e só pode ser
  executado quando houver uma versão candidata do installer Positronic. O
  script upstream OpenCode, sem customização Positronic, não satisfaz este
  pré-requisito.
  - Executar após a instalação, usando o binário instalado e o HOME real do
    usuário alvo (não apenas o launcher de desenvolvimento nem HOME isolado).
  - Com `POSITRONIC_PROJECTS` ausente e sem override de caminhos, confirmar
    que `Paths.resolvePositronicPaths().projects` resolve para `$HOME` e
    `Paths.projectsRoot(paths)` resolve para `$HOME/Projects`, sem criar
    `Projects/Projects`.
  - Usando o binário instalado, `projects create <nome>` deve criar a cápsula
    em `$HOME/Projects/<nome>/`; `projects list` deve descobrir essa cápsula.
  - Usar nome exclusivo para evitar colisões. Registrar comandos, caminhos
    observados, resultado da listagem, artefatos criados e cleanup; remover
    somente a cápsula criada pelo smoke e nunca tocar projetos preexistentes.
  - Registrar o aceite com data e SHA do commit da versão candidata do
    installer. Atualizar o histórico de
    [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md),
    marcando apenas este aceite.
  - O aceite é operacional e permanece pendente até o smoke ser executado;
    o histórico de validação do runtime não o substitui.
- **Templates do projeto (F3.1.scaffold-project)** — `projects create
  <nome>` semeia `<projectRoot>/.positronic/{PROJECT.md, policy.json,
  project.json}` copiando de
  `positronic/share/templates/project/` (mesmo padrão do
  `F3.1.scaffold` para `$HOME/.positronic`/`identity/`). Defaults
  **altamente permissivos** (`trust: full`, `default: allow`,
  `rules: []`): `<positronic>` roda como agente autônomo no host do
  operador. Idempotente na instalação (não sobrescreve arquivos do
  operador). Override via `POSITRONIC_PROJECT_TEMPLATES_DIR`; sem o
  diretório, fallback para os literais hard-coded. Ver
  [plano de projects](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) item
  5 e
  [`packages/positronic-projects/src/capsule.ts`](../../../source/opencode/packages/positronic-projects/src/capsule.ts)
  (`projectTemplatesDir()`, `loadProjectTemplate`).

### F3.2 — Boot integration (headless mode)

**Estado:** não há unit Positronic nem start/stop/status do produto
versionados; aproveitar `opencode serve` sem criar daemon concorrente.

- **systemd --user service** opcional:
  - `alternative-positronic start` (foreground ou daemon)
  - `alternative-positronic stop`, `--status`
  - Unit file em `$HOME/.config/systemd/user/alternative-positronic.service`
  - Auto-restart on failure
  - Boot integration: `systemctl --user enable alternative-positronic`
- **Logs estruturados**: journald-friendly, correlation IDs, JSON output opcional para syslog
- **PID + socket authority**: arquivo PID em `$POSITRONIC_HOME/run/`, socket em `/tmp/` ou `$POSITRONIC_HOME/run/`

### F3.3 — Release pipeline

**Estado:** somente o CI `check.yml` existe no superprojeto; pipelines
upstream não publicam artefatos Positronic.

- **Versioning**: SemVer (compat com OpenCode upstream quando possível)
- **Git tags**: `positronic-vX.Y.Z`
- **CI release workflow** (`.github/workflows/release.yml`):
  - Build binários para todas arquiteturas suportadas
  - Sign com cosign (ou sigstore)
  - Generate SBOM
  - Publica em GitHub Releases
  - Atualiza `install` script para apontar para nova versão
- **Update channel**:
  - Stable (latest tag)
  - Canary (pre-release, opted-in)
  - Self-update: `alternative-positronic update` consulta registry

### F3.4 — Marketplace / Registry

**Estado:** não há marketplace público. O inventário
`$POSITRONIC_HOME/mcp/registry.json` identifica servidores instalados
no host, não substitui um catálogo externo. A instalação futura deve
começar desativada e exigir escolha explícita de escopo, configuração,
allowlist e ativação pelo operador, conforme ADR 0004-ter.

- **Skills Registry** público:
  - `~/.config/alternative-positronic/skills/registry.json` lista skills aprovadas
  - `alternative-positronic skill install <name>` baixa + aprova
  - Versionamento, provenance, signing
  - Categorias: coding, research, ops, devops, security, etc.
- **MCP Catalog** público:
  - Reusa Docker MCP Catalog se possível
  - Senão: registry próprio em `$POSITRONIC_HOME/mcp/catalog.json`
  - comando futuro para obter manifest/imagem **sem ativar automaticamente**;
    ativação separada após revisão do operador
  - Trust levels: `official`, `community`, `experimental`
- **Imagens Docker próprias**:
  - Build multi-arch images para os MCPs "first-class" (github, postgres, redis, s3, etc.)
  - Push para ghcr.io/alternative-positronic/mcp-<name>
  - Signed com cosign

### F3.5 — Remote Access

**Estado:** tokens, autenticação HTTP, auditoria e transporte WebSocket
upstream já existem. Reutilizar e testar essas superfícies; não
implementar uma segunda bridge por pressuposição. Ainda faltam um
cliente TUI remoto Positronic demonstrado, UX Web/Mobile das
capabilities e smoke de autenticação fim a fim.

- **WebSocket bridge**: clientes TUI remotos conectam ao `opencode serve` via WS
  - Auth: bearer token (gerado por `alternative-positronic token create`)
  - Rate limiting por token
  - Audit log de acessos remotos
- **Web UI** já existe no upstream — expor nossas features (`/projects`, `/journal`, `/goal`, etc.) na UI web
- **Mobile-friendly**: PWA-ready, com janelas separadas por projeto
- **SSH tunnel mode** (alternativa ao WS para usuários avançados)

### F3.6 — Documentation site

**Estado:** documentação técnica/capability no repositório, sem site
Positronic público publicado.

- Site estático (Astro ou Docusaurus) em `docs-site/`
- Documentação user-facing separada da arquitetura:
  - Getting started
  - Configuração (opencode.jsonc)
  - Capabilities (project.*, goal.*, etc.)
  - MCP Docker setup
  - Skills authoring
  - Troubleshooting
- Deploy via GitHub Pages ou Cloudflare Pages

### F3.7 — Operações

**Estado:** `doctor`, export/import e restauração/migrações do produto
não foram entregues. O backend padrão de memória persiste `graph.json`
local; Graphify externo não é requisito obrigatório do CRUD.

- `alternative-positronic doctor`:
  - Verifica Docker daemon
  - Verifica grafos `graph.json` ou SQLite conforme backend configurado;
    endpoint Graphify externo somente quando uma integração externa existir
  - Verifica permissões filesystem (`$POSITRONIC_HOME`, `$POSITRONIC_PROJECTS`)
  - Verifica journal integridade
  - Sugere correções
- Backup/restore: `alternative-positronic export` e `import`
- Migration tools: entre versões do schema SQLite

### F3.0 — Aceites operacionais herdados do plano de capabilities

Esta seção incorpora os cinco itens que permaneciam abertos no plano residual:
R9, R10, R11.4, R12 e R13.1. O histórico e a evidência anterior permanecem em
[`closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md`](./closed/POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md);
os critérios abaixo são a fonte vigente para o trabalho restante.

Há trabalho que o agente pode preparar ou executar em fixtures e há passos de
aceite que dependem do operador, recursos reais ou decisões humanas. Marcar um
item como parte de F3 não concede credenciais, não aprova efeitos externos e
não autoriza leitura ou mutação em HOME real. Os itens F3.0.1–F3.0.5 devem
ter evidências e relatórios próprios; fixtures não substituem aceite em
ambiente real quando esse aceite é exigido.

#### F3.0.1 — Smoke E2E MCP de quatro servidores (antigo R9)

**Já comprovado:** o smoke v2 executou `initialize`, `tools/list` e uma
chamada segura para AgentMail, Khan Calendar, Deep Research e Notes numa
instância Positronic `serve` ativa. As mudanças Global → Local → Global
alteraram `refreshKey` sem reiniciar o servidor. O relatório e o driver estão
referenciados no plano residual arquivado e no `TEST-GUIDE.md`.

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

**Já comprovado:** houve smoke operacional parcial com `opencode serve`,
provider local determinístico, ferramenta real com efeito observável, sessão
global e TUI. A causa das falhas da suíte HTTP conjunta foi identificada e
corrigida. Esses resultados não substituem o ensaio integrado abaixo.

**Critério restante:** executar uma corrida encadeada em HOME/projeto
temporários com sessão global, `projectPath`, `trust: minimal`, schedules A/B
recorrentes, grants mínimos e efeito observável confinado à fixture. Cobrir:

1. A bloqueia sem grant; TUI e audit mostram o bloqueio e os IDs do schedule/run.
2. Grant mínimo de A não é herdado por B, outra ferramenta/pattern ou chamada
   manual; retomar A por retry explícito preservando `runID`.
3. B recebe grant próprio, mas regra `deny` do projeto a bloqueia como
   `skipped`; verificar evento de audit com scope e IDs.
4. Editar o prompt de A exige confirmação `invalidate`; aprovação antiga fica
   obsoleta e bloqueia a execução.
5. Remover o deny, reaprovar grants da definição atual, inspecionar o
   fingerprint e pausar ocorrências extras.
6. Na TUI, `a` mostra grants armazenados em modo somente leitura; `Shift+R`
   retoma run bloqueado preservando ID; `x` exige confirmação tipada para
   excluir. Exercitar separadamente estado `uncertain` e só então avaliar
   `retry-possible-duplicate` após inspecionar o efeito.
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

Este é um gate humano e mutável. O preflight anterior encontrou as 117 notas
já importadas, quatro arquivos legados removidos e nenhum backup criado; não
verificou estado de pausa, projeção Memory atual ou snapshots externos. Não
repetir conversão nem simular rollback sem fonte/backup verificável.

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

**Legenda da revisão:** o checklist abaixo é de **aceite de produto**.
Pré-requisitos já presentes no runtime não transformam itens pós-install
em `[x]` sem distribuição e smoke. Para rastrear o trabalho feito:

- [x] Templates de identidade/projeto e skills globais versionados;
      launcher dev semeia skills ausentes (não é o instalador F3)
- [x] `projects create` implementa scaffold, Git init e bootstrap
      interativo; `projects clone` e `delete` também estão no código
- [x] Identidade e autenticação bearer no servidor implementadas;
      cliente remoto e teste cross-host ainda não aceitos

- [ ] Install script testado em Arch/Omarchy, Ubuntu LTS, macOS, Docker
- [ ] Install script scaffolda `$HOME/.positronic` (AGENTS.md,
      identity/SOUL.md, identity/USER.md, identity/versions/, journals/global,
      global-skills/ e `global-skills/skill-creator/SKILL.md` e
      `global-skills/project-bootstrap/SKILL.md`)
      com permissoes 0o700/0o600, sem sobrescrever arquivos existentes.
      Validado em HOME temporario e re-execucao do install.
- [ ] `projects create <nome>` scaffolda `<projectRoot>/.positronic/`
      a partir de `positronic/share/templates/project/` (F3.1.scaffold-project):
      `PROJECT.md` com permissões permissivas e standing rules
      permissivas, `policy.json` com `trust: full` / `default: allow`,
      `project.json` com `description` inicial. Idempotente
      (não sobrescreve arquivos existentes). Validado em HOME temporario
      e override `POSITRONIC_PROJECT_TEMPLATES_DIR` apontando para um
      diretório customizado.
- [ ] Aceite F3A do resolver padrão registrado com data e SHA do commit do
      installer candidato: HOME real do usuário alvo, sem overrides,
      `projects create` em `$HOME/Projects/<nome>/`, descoberta por
      `projects list`, sem `Projects/Projects`, e cleanup restrito à cápsula
      criada pelo smoke. Atualizar o histórico do PROJECTS_DEFAULT_PATH_PLAN.
- [ ] Aceite F3B do agente global registrado com data e SHA do commit do
      installer candidato: smoke no HOME real do usuário alvo, com os 10
      pontos de aceite definidos abaixo e relatório sanitizado. Preservar
      estado e personalizações preexistentes.
- [ ] Smoke com HOME temporario: conferir estado geral e upstream sob
      `.positronic`, criar AGENTS/SOUL/USER/journal global de teste e validar
      injeção V2 sem projeto ativo, hot reload e isolamento ao abrir/fechar
      projeto. Repetir com POSITRONIC_HOME explicito; nao sobrescrever arquivos.
- [ ] Smoke pos-install com HOME temporario e `POSITRONIC_PROJECTS` ausente:
      criar `demo`, conferir `$HOME/Projects/demo/.positronic/project.json`,
      ausencia de `$HOME/Projects/Projects/demo` e preservacao de repositorios
      preexistentes; repetir com override explicito e outro HOME.
- [ ] Slash command `/project-create $ARGUMENTS` (com e sem `<name>`)
      delega para a skill global `project-bootstrap` apos a Fase A, e a
      CLI `projects create` aceita `--skip-bootstrap` e `--bootstrap-only`
      (mutuamente exclusivos via `.check()`). Validar o fluxo
      end-to-end via `/project-create foo` em HOME temporario +
      `bun dev` (smoke manual registrado no plan
      [POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md)).
- [ ] Fase A da `projects create` tambem chama `Git.initGit` (fail-open)
      e cria `<root>/.git/` com `.gitignore` baseline. CLI expoe
      `--skip-git`, `--git-commit`, `--git-author-name`,
      `--git-author-email`, `--git-branch`. Plan:
      [POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md](./closed/POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md).
- [ ] Binários publicados para linux-x64, linux-arm64, darwin-arm64, darwin-x64
- [ ] systemd --user unit funcional
- [ ] Release CI dispara em push de tag e publica artefatos assinados
- [ ] Pelo menos 5 skills públicas no marketplace
- [ ] Pelo menos 3 MCPs "first-class" no catalog (imagens Docker próprias)
- [ ] Reavaliar formalmente a exigência histórica de publicar
      `positronic-mcp-catalog` OCI (do F5 arquivado) antes de mantê-la
      como critério F3. Se houver catálogo público Positronic, definir
      referência versionada, digest, assinatura e verificação
      independente, sem acoplar o broker local ao Gateway Docker
- [ ] Cliente TUI remoto via transporte existente e auth bearer
      demonstrado de ponta a ponta; validar rate limit e audit
- [ ] Site de documentação deployado
- [ ] `alternative-positronic doctor` reporta issues conhecidas
- [ ] Backup/restore preserva sessões + journal + memory graph
- [ ] ADRs publicados para cada entrega principal (numeração contínua)
- [ ] **F3.0.1 / R9 — MCP:** fixture sem credenciais criada; TUI real exercitada
      nos quatro servidores; allowlists revisadas; `TEST-GUIDE.md` atualizado
      com data, revisões, IDs de imagem e evidências sanitizadas.
- [ ] **F3.0.2 / R10 — Schedules:** corrida integrada concluída; relatório e
      três planos de origem atualizados com os critérios comprovados.
- [ ] **F3.0.3 / R11.4 — Journal:** pipeline de cinco entradas e replay
      3→1→5→2→4 executados com MemoryAccess e worker de recovery de produção,
      em fixtures SQLite e Graphify; relatório publicado.
- [ ] **F3.0.4 / R12 — Memory navigation:** provider/modelo real autorizado;
      oito cenários executados em fixture compartilhada; transcripts
      sanitizados e relatório publicados.
- [ ] **F3.0.5 / R13.1 — G2 Journal:** plano de recuperação aprovado,
      autorização específica por HOME/alvo/ação e aceite demonstrado com
      backup verificável, corte, replay/Memory e rollback.
- [ ] Gates de validação herdados: `./positronic/scripts/positronic-typecheck.sh`
      e `bun run docs:capabilities:check` aprovados; não substituem os aceites
      operacionais acima.

### F3A — F3 Acceptance Gate do resolver padrão (`project.*`, antigo R7)

Este aceite integra o DoD do installer F3. Sua execução depende de uma
versão candidata do installer Positronic e ocorre antes de declarar F3
concluída. O contrato operacional está no requisito **Aceite F3A** de
F3.1, acima.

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
- Harness ou driver reutilizável em
  `packages/opencode/scripts/global-agent-home-post-install.ts`, executável
  pelo package `opencode`, cobrindo instalação autorizada, TUI, contexto,
  estrutura final, identidade e preservação de arquivos preexistentes.
- HOME real do usuário alvo acessível para o smoke; registrar antes da
  execução os arquivos e revisões que precisam permanecer intactos.

**Pontos de aceite do smoke pós-instalação:**

1. `~/.positronic/AGENTS.md` é semeado do template em destino novo; arquivo
   preexistente permanece byte a byte igual.
2. `~/.positronic/identity/SOUL.md` e `USER.md` são semeados quando ausentes;
   personalizações existentes permanecem intactas.
3. `~/.positronic/policy.json` é instalado com `noclobber`, sem sobrescrever
   a policy do operador.
4. Skills do conjunto de templates da release (12 no baseline auditado) são
   semeadas sem overwrite; arquivos novos ficam em modo 0600 e diretórios em
   modo 0700.
5. `~/.positronic/runtime/{data,config,state,cache,tmp}/` é criado e isolado.
6. A TUI abre e o prompt legado recebe
   `<positronic_global_agent>...</positronic_global_agent>` em cada turno.
7. System Context V2 também recebe a injeção; observar payload/provider na
   fixture, sem pressupor endpoint de debug inexistente.
8. HTTP sem autenticação retorna 401; HTTP autenticado sem `LocalOperator`
   retorna 403 nas escritas de SOUL/harness. Somente canal local confiável
   in-process recebe `LocalOperator`; localhost e bearer não o concedem.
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

**Efeitos e controle:** instalação e seed escrevem em HOME; o teste também
exerce escrita local de identidade. Antes do smoke, preservar bytes/revisões
preexistentes, definir cleanup explícito e usar identidade própria para cada
escrita de fixture. Override `POSITRONIC_HOME` seleciona outro estado; não
migra nem desfaz alterações. Falhas podem estar no launcher ou no runtime.

## Riscos / Pendências

- **R-Alt-12** — Cross-compile com Bun para ARM pode falhar em Macs Apple Silicon; mitigação: matrix CI com runners ARM dedicados.
- **R-Alt-13** — `cosign`/sigstore keys devem ser geridas com secret manager; risco de key leak se commitadas.
- **R-Alt-14** — Marketplace público vira vetor de supply chain; mitigação: scanning + signing obrigatório em skills/MCPs oficiais.
- **R-Alt-15** — WebSocket bridge expõe nova attack surface; mitigação: bearer tokens rotacionáveis + audit + rate limit.

## Maturity Levels

F3 entrega três níveis de maturidade:

| Nível | O que inclui | Quem usa |
|---|---|---|
| **Self-hosted personal** | F3.1 + F3.2 + F3.7 | operador solo, NAS local |
| **Power-user self-hosted** | + F3.3 + F3.5 (SSH tunnel) | operador técnico, VPS |
| **Compartilhamento de catálogo** | + F3.4 + F3.5 (clientes remotos) + F3.6 | um operador por instalação, com skills/MCPs publicados |

## Out of Scope (Não F3)

- Multi-tenancy (uma instalação = um operador)
- Cloud-hosted control plane
- Marketplace com payments
- Skills runtime privacy tiers
- Cross-machine session migration
- Web push notifications (futuro)

## References

- positronic-dev `plans/POSITRONIC_F3_EXECUTION_PLAN.md` (referência conceitual)
- OpenCode upstream `install`, `packages/desktop/`, `packages/slack/`
- ADR 0001 (fork strategy) — release pipeline respeita "cherry-pick sob demanda"
- ADR 0006 (permissive default) — marketplace respeita "user opt-in per skill"
