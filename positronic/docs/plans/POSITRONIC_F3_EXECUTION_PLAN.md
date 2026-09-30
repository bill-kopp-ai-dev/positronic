# Plano F3 — Installer, Release, Marketplace, Remote Clients

- **Status:** esboço (pós-F2)
- **Date:** 2026-09-18
- **Phase:** F3
- **Depends:** F2 completa

## Goal

Transformar `alternative-positronic` de um fork funcional em um **produto distribuível**: instalável headless em NAS/VPS, com pipeline de release, ecossistema de skills/MCPs, e capacidade de acesso remoto.

## Filosofia

- **Distribuição self-hosted first** — single-binary, single-binary install, sem dependências externas obrigatórias
- **Boot integration nativo** — `systemd --user` é o caminho recomendado (não Docker)
- **Provenance verificável** — sigstore/cosign em tudo publicado
- **Marketplace opt-in** — skills/MCPs de terceiros nunca auto-instalam
- **Docs user-facing ≠ docs de arquitetura** — separar público de dev

## Cherry-pick map

F3 reusa muito do upstream OpenCode — eles já têm installer, build pipeline, etc.

## Cherry-pick map

F3 reusa muito do upstream OpenCode — eles já têm installer, build pipeline, etc.

| Componente | Fonte | Status |
|---|---|---|
| Install script | OpenCode upstream `install` | reusar |
| Binary build (Bun compile) | OpenCode upstream `script/build.ts` | reusar |
| `opencode web` (browser UI) | OpenCode upstream | já existe |
| `opencode desktop` (Electron) | OpenCode upstream | já existe |
| `opencode acp` (agent protocol) | OpenCode upstream | já existe |
| `opencode slack` | OpenCode upstream `packages/slack` | já existe |
| Marketplace / registry | próprio (ou Graphify-Labs como referência) | F3 |
| Remote TUI client | próprio (over WebSocket) | F3 |
| systemd `--user` integration | próprio (relies on `opencode serve`) | F3 |

## Entregas F3

### F3.1 — Installer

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
  [plano do agente global](./POSITRONIC_CAPABILITY_GLOBAL_AGENT_HOME_PLAN.md).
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
     ├── journals/global/             (mkdir, mode 0o700; JOURNAL.md criado
     │                                 na primeira escrita pelo agent runtime)
     └── global-skills/
         └── skill-creator/
             └── SKILL.md             <- copiado de templates/global-skills/
                                         skill-creator/SKILL.md se ausente;
                                         workflow para criar Global/Local Skills
     ```
  3. Define ownership ao `$TARGET_USER:$TARGET_GROUP` quando rodando com
     `sudo` (uid/gid vindos do passwd entry, nao de `$SUDO_UID`).
  4. Copia os templates do repo de distribuicao na ordem `AGENTS.md`,
     `SOUL.md`, `USER.md`, `global-skills/skill-creator/SKILL.md`: os tres
     primeiros vem de `share/positronic/templates/identity/*.md` e a
     workflow skill vem de
     `share/positronic/templates/global-skills/skill-creator/SKILL.md`.
     Cada copia acontece somente se o destino ainda nao existe. Falha de copia
     nao deve abortar o install: registrar warning e seguir para o operador
     popular manualmente.
  5. Re-executa o install: nenhum dos arquivos acima deve ser sobrescrito
     (atributo `--preserve=timestamps,mode`; documentado no `doctor`).
  6. Validacao pos-install (smoke obrigatorio no Definition of Done):
     ```bash
     HOME=$(mktemp -d)
     curl -fsSL https://alternative-positronic.dev/install | bash
     test -f "$HOME/.positronic/AGENTS.md"
     test -f "$HOME/.positronic/identity/SOUL.md"
     test -f "$HOME/.positronic/identity/USER.md"
     test -f "$HOME/.positronic/global-skills/skill-creator/SKILL.md"
     test -d "$HOME/.positronic/identity/versions"
     test -d "$HOME/.positronic/journals/global"
     test -d "$HOME/.positronic/global-skills"
     stat -c '%a' "$HOME/.positronic" "$HOME/.positronic/identity" | grep -q 700
     stat -c '%a' "$HOME/.positronic/AGENTS.md" | grep -q 600
     # Re-executar install: nenhum dos arquivos foi sobrescrito
     curl -fsSL https://alternative-positronic.dev/install | bash
     [ "$(sha256sum "$HOME/.positronic/AGENTS.md" | cut -d' ' -f1)" = "$EXPECTED_SHA" ]
     ```
- **Diretorio de projetos (contrato obrigatorio)**: sem override,
  `projects create <nome>` deve criar `$HOME/Projects/<nome>` no HOME do
  usuario alvo, usando o resolver compartilhado do runtime. Nao usar HOME
  do instalador/root, cwd, prefixo de instalacao ou estado XDG como base.
  Nao exportar `POSITRONIC_PROJECTS=$HOME/Projects`: a variavel representa
  o pai de `Projects/`. Deixa-la ausente ou usar `$HOME`; preservar overrides
  explicitos do operador. Ver [plano de paths](./POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md).
- **Templates do projeto (F3.1.scaffold-project)** — `projects create
  <nome>` semeia `<projectRoot>/.positronic/{PROJECT.md, policy.json,
  project.json}` copiando de
  `share/positronic/templates/project/` (mesmo padrão do
  `F3.1.scaffold` para `$HOME/.positronic`/`identity/`). Defaults
  **altamente permissivos** (`trust: full`, `default: allow`,
  `rules: []`): `<positronic>` roda como agente autônomo no host do
  operador. Idempotente na instalação (não sobrescreve arquivos do
  operador). Override via `POSITRONIC_PROJECT_TEMPLATES_DIR`; sem o
  diretório, fallback para os literais hard-coded. Ver
  [plano de projects](./POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) item
  5 e
  [`packages/positronic-projects/src/capsule.ts`](../../source/opencode/packages/positronic-projects/src/capsule.ts)
  (`projectTemplatesDir()`, `loadProjectTemplate`).

### F3.2 — Boot integration (headless mode)

- **systemd --user service** opcional:
  - `alternative-positronic start` (foreground ou daemon)
  - `alternative-positronic stop`, `--status`
  - Unit file em `$HOME/.config/systemd/user/alternative-positronic.service`
  - Auto-restart on failure
  - Boot integration: `systemctl --user enable alternative-positronic`
- **Logs estruturados**: journald-friendly, correlation IDs, JSON output opcional para syslog
- **PID + socket authority**: arquivo PID em `$POSITRONIC_HOME/run/`, socket em `/tmp/` ou `$POSITRONIC_HOME/run/`

### F3.3 — Release pipeline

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

- **Skills Registry** público:
  - `~/.config/alternative-positronic/skills/registry.json` lista skills aprovadas
  - `alternative-positronic skill install <name>` baixa + aprova
  - Versionamento, provenance, signing
  - Categorias: coding, research, ops, devops, security, etc.
- **MCP Catalog** público:
  - Reusa Docker MCP Catalog se possível
  - Senão: registry próprio em `$POSITRONIC_HOME/mcp/catalog.json`
  - `alternative-positronic mcp install <name>` baixa manifest + pull image + ativa
  - Trust levels: `official`, `community`, `experimental`
- **Imagens Docker próprias**:
  - Build multi-arch images para os MCPs "first-class" (github, postgres, redis, s3, etc.)
  - Push para ghcr.io/alternative-positronic/mcp-<name>
  - Signed com cosign

### F3.5 — Remote Access

- **WebSocket bridge**: clientes TUI remotos conectam ao `opencode serve` via WS
  - Auth: bearer token (gerado por `alternative-positronic token create`)
  - Rate limiting por token
  - Audit log de acessos remotos
- **Web UI** já existe no upstream — expor nossas features (`/projects`, `/journal`, `/goal`, etc.) na UI web
- **Mobile-friendly**: PWA-ready, com janelas separadas por projeto
- **SSH tunnel mode** (alternativa ao WS para usuários avançados)

### F3.6 — Documentation site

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

- `alternative-positronic doctor`:
  - Verifica Docker daemon
  - Verifica Graphify endpoint
  - Verifica permissões filesystem (`$POSITRONIC_HOME`, `$POSITRONIC_PROJECTS`)
  - Verifica journal integridade
  - Sugere correções
- Backup/restore: `alternative-positronic export` e `import`
- Migration tools: entre versões do schema SQLite

## Definition of Done (F3)

- [ ] Install script testado em Arch/Omarchy, Ubuntu LTS, macOS, Docker
- [ ] Install script scaffolda `$HOME/.positronic` (AGENTS.md,
      identity/SOUL.md, identity/USER.md, identity/versions/, journals/global,
      global-skills/ e `global-skills/skill-creator/SKILL.md` e
      `global-skills/project-bootstrap/SKILL.md`)
      com permissoes 0o700/0o600, sem sobrescrever arquivos existentes.
      Validado em HOME temporario e re-execucao do install.
- [ ] `projects create <nome>` scaffolda `<projectRoot>/.positronic/`
      a partir de `share/positronic/templates/project/` (F3.1.scaffold-project):
      `PROJECT.md` com permissões permissivas e standing rules
      permissivas, `policy.json` com `trust: full` / `default: allow`,
      `project.json` com `description` inicial. Idempotente
      (não sobrescreve arquivos existentes). Validado em HOME temporario
      e override `POSITRONIC_PROJECT_TEMPLATES_DIR` apontando para um
      diretório customizado.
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
      [POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md](./POSITRONIC_CAPABILITY_PROJECTS_INTERACTIVE_PLAN.md)).
- [ ] Fase A da `projects create` tambem chama `Git.initGit` (fail-open)
      e cria `<root>/.git/` com `.gitignore` baseline. CLI expoe
      `--skip-git`, `--git-commit`, `--git-author-name`,
      `--git-author-email`, `--git-branch`. Plan:
      [POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md](./POSITRONIC_CAPABILITY_PROJECTS_GIT_INIT_PLAN.md).
- [ ] Binários publicados para linux-x64, linux-arm64, darwin-arm64, darwin-x64
- [ ] systemd --user unit funcional
- [ ] Release CI dispara em push de tag e publica artefatos assinados
- [ ] Pelo menos 5 skills públicas no marketplace
- [ ] Pelo menos 3 MCPs "first-class" no catalog (imagens Docker próprias)
- [ ] Publicar `positronic-mcp-catalog` como artefato OCI em referência versionada
      (sem `:latest`), registrar o digest do conteúdo e um procedimento de
      verificação independente. O E2E F5 só pode usar a referência publicada,
      depois de ativação manual de cada servidor pelo operador.
- [ ] WebSocket bridge funcional com auth bearer
- [ ] Site de documentação deployado
- [ ] `alternative-positronic doctor` reporta issues conhecidas
- [ ] Backup/restore preserva sessões + journal + memory graph
- [ ] ADRs publicados para cada entrega principal (numeração contínua)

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
| **Multi-operator** | + F3.4 + F3.5 (full WebSocket) + F3.6 | pequena equipe, sharing de skills/MCPs |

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
