# alternative-positronic — Agent Instructions

## Project identity

`alternative-positronic` é o fork **`<positronic>`**, baseado em `anomalyco/opencode`, que adiciona features para um OS agent dedicado, headless, permissivo. Inspirado pelo `positronic-dev` (projeto irmão construído do zero) mas implementado como fork real para reuso de updates upstream.

A tese central:

> Linux é o OS técnico. alternative-positronic é o ambiente operacional
> cognitivo do agente. O agente é a interface primária, persistindo entre
> múltiplos projetos, com journal, memory, goals, cron, MCPs Docker-izados
> e modo permissivo por padrão.

## Decisões vigentes (leia antes de implementar)

| # | Decisão | Implicação prática |
|---|---|---|
| [ADR 0001](./docs/decisions/0001-fork-strategy.md) | Cherry-pick modular + rebase opcional | Não criar cadência fixa de sync; usar `positronic/scripts/positronic-sync-upstream.sh` sob demanda |
| [ADR 0002](./docs/decisions/0002-graphify-from-start.md) | Graphify desde F0 | `@positronic/memory-graphify` referencia `Graphify-Labs/graphify`; SQLite + FTS5 só como fallback |
| [ADR 0003](./docs/decisions/0003-server-mode.md) | `opencode serve` extendido, sem daemon próprio | Adicionar rotas em `packages/server/`; não criar `positronicd` |
| [ADR 0004-ter](./docs/decisions/0004-ter-mcp-local-broker.md) | Broker MCP Positronic, imagens locais, classes Global/Local | Instalação desativada por padrão; Docker Engine/CLI sem `docker mcp`; gestão pela TUI. Substitui 0004-bis. |
| [ADR 0005](./docs/decisions/0005-project-organization.md) | Projetos em `$POSITRONIC_PROJECTS/Projects/<name>/` | Storage reusa SQLite upstream; journal em `$POSITRONIC_HOME/journals/<key>/` |
| [ADR 0006](./docs/decisions/0006-permissive-default.md) | Permissive default, `trust: "full"` por projeto | `policy.json` 4 níveis; audit log append-only |
| [ADR 0013](./docs/decisions/0013-skill-workshop.md) | Skill Workshop: staging area para skills autorais por agentes | `@positronic/skill-workshop`; `proposal.json` imutável; atomic approve/reject |
| [ADR 0018](./docs/decisions/0018-skill-management.md) | Skills management: hierarquia `/skill-*`, proteção assimétrica `--i-understand-this-is-global`, TUI robusta estilo `/projects` em `/skill-workshop` | `@positronic/skill-workshop/manage`; `assertGlobalMutationAcknowledged`; schema v2 compatível v1 |
| [ADR 0029](./docs/decisions/0029-process-exitcode-preservation.md) | Preservar o exit code não-zero atribuído por `FormatError`/`CliError`; usar `1` somente como fallback | Catch global do CLI não sobrescreve códigos específicos; sem tabela global de reasons |

## Status atual

- **Base entregue:** F1.1–F1.8, F2.1–F2.8 e o refactor histórico “Skills F4” (lacunas saneadas em 2026-09-22; ver `closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md` §13). Esse aceite não conclui a nova fase F4 de distribuição.
- **Entregue:** packages, CLI, HTTP V2, rotas TUI, broker MCP, Skills/Workshop, memória, Dream, Global Agent remoto e rebranding visual `<positronic>`, nos limites dos relatórios existentes.
- **F3.A local entregue (2026-10-19):** imagem `positronic:dev-07c54d5e6c7f`,
  seed/config/assets, health, TUI e smokes conforme o [relatório F3.A](./docs/reports/POSITRONIC_F3_DOCKER_2026-10-19.md).
  Origem ainda por gitlink; F3.8 exige revalidação. F3.4/F3.8/F3.0 seguem abertos.
- **Próximas fases:** [F3](./docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md) — reestruturação/fork patched, imagem Docker, seed/HOME, skills locais e aceites herdados; [F4](./docs/plans/POSITRONIC_F4_EXECUTION_PLAN.md) — release/IaC/install/upgrade, operações, remoto, site e G-R7/G-R15; [F5](./docs/plans/POSITRONIC_F5_EXECUTION_PLAN.md) — MCP App Store, Native MCP Manager e executor restrito. F3 independe do installer de F4; F4 independe do executor de F5.
- **Em execução:** capability MCP sob a [ADR 0004-ter](./docs/decisions/0004-ter-mcp-local-broker.md) e o [plano MCP](./docs/plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md): imagens locais, inventário v2, classes Global/Local e gestão pela TUI. O plano F5 Docker MCP Catalog/Gateway é histórico e não define o runtime do agente.
- **TUI MCP:** `/mcp` organiza Overview, Installed, Global, Local e Discover; `mcp server` oferece gestão CLI. Catalogs/Profiles F5 permanecem como superfícies arquivadas de leitura, fora do caminho de invocação.

## Workflow do agente

### Antes de implementar features grandes

1. Identifique em qual fase a feature vive (F1–F5), usando os planos ativos; “Skills F4” e “F5 Catalog/Gateway” arquivados são registros históricos distintos
2. Revise os ADRs vigentes para ver se conflita
3. Se houver conflito, escreva/atualize um ADR antes de implementar
4. Busque forks/plugins maduros em [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md)
5. Importe código maduro quando viável (com atribuição)
6. Planeje verificação (tests + manual smoke)

### Estilo de código

**Reusa convenções upstream** (`AGENTS.md` em `source/opencode/`):

- TypeScript strict
- Effect-based services
- Bun runtime
- Drizzle ORM + SQLite
- Solid + OpenTUI para UI
- Zero `try/catch` (use `Effect.try` / `Effect.catch`)
- Sem aliases em imports
- Sem `any`
- Namespace exports (`export * as Foo from "./foo"`)

**Convenções nossas** (diferenças do upstream):

- Packages em `source/opencode/packages/positronic-*/` (não `packages/opencode-*/`)
- Naming: `@positronic/<feature>` para todos
- Toda capability nova: prefix `experimental.positronic.<namespace>.*`
- Toda permission nova: registrada em `Permission.V1.Rule`
- Commit: conventional commits com scope `positronic-<pkg>` quando relevante

### Testes

- Não rodar tests da raiz (rule do upstream)
- Rodar tests por package: `bun test packages/positronic-goals/test/`
- Integration tests em `tests/integration/`
- Architecture check: `bun run check:arch` antes de commit (quando implementado em F1)

### Reuso antes da implementação

Para cada feature, nesta ordem:

1. Existe no upstream? → reusa via `@opencode-ai/*`
2. Existe em fork/plugin maduro? → ver [`docs/research/OPENCODE_FORKS_RESEARCH.md`](./docs/research/OPENCODE_FORKS_RESEARCH.md); embed com atribuição
3. Existe em positronic-dev? → ver [`docs/reference/positronic-dev-notes.md`](./docs/reference/positronic-dev-notes.md); adaptar conceito (não código)
4. Não existe em nenhum lugar? → implementar, mas com ADR assinado

### Sync com upstream

- **Manual, sob demanda.** Sem cron job.
- Quando: bugfix crítico no upstream, feature interessante, antes de release
- Comando: `./positronic/scripts/positronic-sync-upstream.sh`
- Conflitos: resolvidos em branch `positronic/sync/<date>`, merge via PR

## Estrutura do repositório

```
alternative-positronic/
├── .github/workflows/               # CI sanity (root)
├── LICENSE                          # MIT
├── package.json                     # workspaces apontam para source/opencode/packages/*
├── source/opencode/                 # fork tracking (anomalyco/opencode) — git isolado
│   ├── AGENTS.md                    # convenções upstream
│   ├── packages/positronic-*        # 11 packages Positronic F1/F2 + upstream
│   ├── packages/opencode/           # CLI + servidor V2
│   └── ...
└── positronic/                      # voz Positronic (este repo)
    ├── AGENTS.md                    # este arquivo
    ├── README.md
    ├── opencode.example.jsonc       # template de config permissivo
    ├── docs/
    │   ├── ARCHITECTURE.md          # topologia (v0.2)
    │   ├── decisions/               # ADRs 0001-0017
    │   ├── plans/                   # planos F0–F3
    │   ├── capabilities/            # contratos de capability F1
    │   ├── reference/               # positronic-dev-notes
    │   └── research/                # OPENCODE_FORKS_RESEARCH
    └── scripts/                     # positronic-setup-fork.sh, -sync-upstream.sh, etc.
```

## Variáveis de ambiente

| Nome | Default | Função |
|---|---|---|
| `POSITRONIC_HOME` | `$HOME/.positronic` | raiz do estado global |
| `POSITRONIC_PROJECTS` | `$HOME` | pai do registry; resultado `$HOME/Projects/<name>` em dev e prod |
| `POSITRONIC_OPENCODE_PORT` | sem efeito nesta build | variável histórica ainda sem leitor; `opencode serve` usa `--port`, `server.port` ou porta aleatória (`0`) |
| `GRAPHIFY_MAX_CONTEXTS` | `16` | contextos simultâneos no Graphify |
| `GRAPHIFY_ENDPOINT` | `http://localhost:8742` | endpoint do Graphify |
| `OPENCODE_PROJECT` | n/a | fallback de contexto Positronic: nome/key/path; sessão > env > state (ADR 0007 §6) |
| `EXPERIMENTAL_POSITRONIC` | `true` | força ativação sem checar flag no config |

Dev e prod compartilham `$HOME/.positronic`: `AGENTS.md` global na raiz,
SOUL/USER em `identity/` e journals em `journals/global/` ou por projectKey.
O lancador dev versionado e `scripts/positronic-dev.sh`; o comando local
deve delegar a ele. Estado upstream fica em `$POSITRONIC_HOME/runtime/`.
Capsulas continuam nos projetos. Memoria segue a ADR 0022: storage global em
`$POSITRONIC_HOME/memory`, sem discovery/importacao dos grafos experimentais locais.
HTTP, CLI, tools, recall e Navigator usam o contrato global com autorizacao por
evidencia; requests mutantes antigos sao recusados. Dream usa um coordenador por
HOME. MG6 validou Graphify/SQLite, inicializacao limpa, restart e superficies;
resultados e a falha TUI preexistente estao no relatorio MG6. Validacao Docker
com volume fica para depois da primeira versao estavel. Nao mover bancos ou
identidade existentes automaticamente. Contexto global e relido mesmo sem
projeto ativo.

## Comandos úteis

```bash
# Setup inicial (uma vez)
./positronic/scripts/positronic-setup-fork.sh

# Sync upstream (sob demanda)
./positronic/scripts/positronic-sync-upstream.sh

# Cherry-pick de commit específico do upstream
./positronic/scripts/positronic-cherry-pick.sh <commit-sha>

# Diff stats vs upstream
./positronic/scripts/positronic-check-fork.sh

# Validar fork idêntico
cd source/opencode && bun install && bun run check

# Typecheck focado no escopo Positronic (recomendado)
./positronic/scripts/positronic-typecheck.sh
# Aceita pacotes extras via env: POSITRONIC_TYPECHECK_PACKAGES="packages/foo"

# Alias recomendado (adicione a ~/.bashrc ou ~/.zshrc):
alias positronic='opencode'
# A partir daí, `positronic projects ...`, `positronic journal ...`,
# `positronic serve ...` e (após F2.7) `positronic` para subir a TUI.
```

### Hook pre-push e typecheck

O hook `source/opencode/.husky/pre-push` versionado chama `bun typecheck`,
que expande para `bun turbo typecheck` em todos os workspaces do fork
(40+ pacotes, ~2.4 GB de `node_modules`, incluindo `console`, `enterprise`,
`app`, `desktop` que não tocamos no Positronic). Em commits pequenos isso:

- fica lento e infla caches que não aproveitamos;
- pode falhar por SIGSEGV em workspaces não relacionados (já observado em
  `@opencode-ai/console-function`).

Para contornar, versionamos:

- `positronic/scripts/positronic-typecheck.sh` — wrapper que roda
  `bun turbo typecheck --filter=...` apenas em `packages/tui`,
  `packages/opencode` e nos 11 packages `@positronic/*`. Se o turbo for
  morto por sinal (137/139), faz fallback para `bun typecheck` por
  pacote. Cache hit é reutilizado entre execuções.
- O wrapper também executa `bun typecheck` no package OCI em
  `positronic/runtime/`, cobrindo launcher, probe, build helpers e fixture do probe.
- `.githooks/pre-push` — hook local no repo raiz que valida a versão do
  bun (mesma checagem do hook upstream) e delega para o wrapper.

**Ativação local (uma vez por checkout):**

```bash
git config core.hooksPath .githooks
```

A configuração fica no `.git/config` local e não afeta outros clones.
**Bypass de emergência:** `git push --no-verify`.

Quando o upstream alterar `source/opencode/.husky/pre-push`, reaplique a
ativação local — o hook do submódulo continua valendo para pushes feitos
de dentro de `source/opencode/`, mas o push do repo raiz usa o hook em
`.githooks/pre-push` por causa do `core.hooksPath`.

## Publicando em um fork remoto (mais tarde)

O repositório já está publicado em [`bill-kopp-ai-dev/alternative-positronic`](https://github.com/bill-kopp-ai-dev/alternative-positronic) com layout de submódulo:

- `main` carrega a voz Positronic + `.gitmodules` apontando o submódulo para
  `fork-tracking-main` no mesmo repo.
- `fork-tracking-main` carrega o fork tracking de `anomalyco/opencode` com os
  11 packages F1/F2 e o CLI/server V2.

Fluxo de publicação:

```bash
# 1. Editar este repo (positronic/, docs/, scripts/, raiz)
git add -A
git commit -m "..."
git push origin main

# 2. Editar o fork tracking (source/opencode/)
cd source/opencode
git checkout main && git add -p
git commit -m "..."
git push origin main:fork-tracking-main

# 3. Bumpar a referência do submódulo do repo raiz
cd ../..
git submodule update --remote source/opencode
git commit -am "chore(repo): bump source/opencode submodule"
git push origin main
```

### Armadilhas conhecidas do `git push` neste repo (2026-09-22)

Este repositório usa um layout de **monorepo via submódulo com URL compartilhada**: o superproject (`positronic/`, docs, raiz) e o submódulo (`source/opencode/`) apontam para o **mesmo** remote `github.com:bill-kopp-ai-dev/alternative-positronic.git`, mas vivem em **branches diferentes** do mesmo repo (`main` para o superproject, `fork-tracking-main` para o submódulo). O `.gitmodules` amarra o submódulo ao branch `fork-tracking-main`.

Consequência prática: a mesma URL remota serve dois repositórios lógicos. Um push errado feito **do diretório errado** pode sobrescrever o branch errado — e a diferença só é visível se você inspecionar o SHA resultante com `git ls-tree`.

Erros reais observados durante a auditoria da TUI v1:

1. **Confundir o cwd no push.** O terminal `RunCommand` reseta `cwd` para a raiz do projeto entre comandos. Se você fizer `git push origin main:fork-tracking-main` de dentro do **superproject**, o SHA empurrado é um commit do superproject (commits tipo `chore(positronic): …`), e o branch `fork-tracking-main` no remoto fica apontando para um commit que **não é código TUI** — quebra `git submodule update --remote` para qualquer outro operador. Sempre confirme o `pwd` (`git rev-parse --show-toplevel`) antes de um push de fork-tracking-main.

2. **`--force-with-lease` sem refspec explícita rejeita silenciosamente.** Ao usar `git push --no-verify --force-with-lease origin main:fork-tracking-main`, o lease é verificado no branch `main` local, mas o push é para `fork-tracking-main`. Se `origin/main` não mudou mas o remote `fork-tracking-main` mudou, o lease **passa** mas o push é **rejeitado pelo servidor** porque o remote ref avançou. Sintoma: "Everything up-to-date" sem nenhuma referência ao SHA que deveria ter sido empurrado. Use **sempre** a forma explícita:
   ```bash
   git push --no-verify --force-with-lease=refs/heads/fork-tracking-main \
       origin main:fork-tracking-main
   ```
   A refspec explícita amarra o lease à ref certa e o push prossegue.

3. **Fetch do branch do submódulo precisa ser feito em **ambos** os repositórios.** Quando o branch `fork-tracking-main` no remoto é atualizado, tanto o superproject quanto o submodule precisam rodar `git fetch origin fork-tracking-main` para que suas refs `origin/fork-tracking-main` locais fiquem em dia. Esquecer o fetch no superproject deixa a ref local defasada e o `git log origin/fork-tracking-main -3` reporta o SHA errado (você pode pensar que o push falhou quando na verdade ele só não foi atualizado localmente).

4. **Verificação pós-push nunca deve ser só "git log local".** Após empurrar o submódulo, faça **explicitamente**:
   ```bash
   git ls-remote origin fork-tracking-main
   git -C source/opencode log --oneline origin/fork-tracking-main -3
   ```
   Compare os três SHAs (HEAD local, origin/fork-tracking-main local, origin/fork-tracking-main remoto). Os três devem ser idênticos. Se não forem, algo ficou fora de sincronia.

5. **Sinal de "push perdido" mais comum:** você rodou `git push --no-verify origin main:fork-tracking-main` e o terminal voltou rápido demais, sem progresso ou mensagem de erro detalhada. Em setups onde `core.hooksPath` aponta para `.githooks/pre-push` e o hook falha silenciosamente, o push é abortado mas **a saída do hook não aparece**. Antes de declarar sucesso, sempre confira `git ls-remote origin <branch>`.

**Receita canônica de push para este repo** (a mesma do fluxo acima, com hardening):

```bash
# Confirmar o cwd
git rev-parse --show-toplevel    # deve ser o superproject

# 1. Push do superproject → main
git push origin main

# 2. Push do submodule → fork-tracking-main
cd source/opencode
git rev-parse --show-toplevel    # deve ser o submódulo, não o superproject
git fetch origin fork-tracking-main
git push --no-verify --force-with-lease=refs/heads/fork-tracking-main \
    origin main:fork-tracking-main

# 3. Verificação obrigatória em ambos os lados
git ls-remote origin fork-tracking-main
git log --oneline -1 origin/fork-tracking-main
# SHA local do HEAD deve ser igual ao SHA remoto
test "$(git rev-parse HEAD)" = "$(git ls-remote origin fork-tracking-main | awk '{print $1}')" \
    && echo "submodule push OK" || echo "submodule push BROKEN"

# 4. Bump do gitlink no superproject
cd ../..
git add source/opencode
git commit -m "chore(repo): bump submodule to $(cd source/opencode && git rev-parse --short HEAD)"
git push origin main

# 5. Verificação final
git ls-remote origin main
git log --oneline -1 origin/main
```

Se qualquer um dos `test … = …` falhar, **não prosseguir**. Investigar com `git ls-remote origin` antes de tentar `--force`, e revisar os passos 1–2 antes de reempurrar.

**Quando considerar publicar:**
- F1 funcional (Packages `@positronic/*` básicos rodando)
- Quando quiser CI em GitHub Actions
- Quando quiser compartilhar com colaboradores
- Quando quiser abrir PR para upstream (raro — nossas features são opinionated)

## Quando NÃO criar ADR

- Adicionar uma capability trivial (sempre que possível, reusa namespace existente)
- Corrigir typo em código
- Atualizar versão de dep (sem mudança semântica)
- Adicionar test case

## Quando criar/atualizar ADR

- Adicionar namespace de capability novo (`docker.*`, `git.*`, etc.)
- Mudar schema de storage
- Mudar política default
- Introduzir dep externa significativa
- Divergir de uma decisão anterior (Superseded)

## Limites de Fase (não implementar antes)

| Fase | Features permitidas |
|---|---|
| F0 | Setup, ADRs, scripts sync, docs fundacionais, **zero código de runtime** ✅ entregue |
| F1 | `@positronic/projects`, `@positronic/journal`, `@positronic/goal`, `@positronic/schedule`, `@positronic/policy-hierarchy`, `@positronic/global-agent` (skeleton) |
| F2 | `@positronic/mcp-docker`, `@positronic/skill-workshop`, `@positronic/memory-graphify`, `@positronic/memory-explorer` |
| F3 | Reestruturação fork patched, imagem Docker/seed/HOME, gerência local de skills, correções de runtime/fixtures C08–C12 e aceites herdados F3.0 |
| F4 | Release/IaC/install/upgrade, boot Compose, operações/doctor/backup/audit, remoto, site, G-R7/G-R15; sem dependência do catálogo/executor F5 |
| F5 | MCP App Store aberta, catálogo/imagens curadas, Native MCP Manager e executor host restrito/stdio, com ADR antes da implementação |

Não antecipe features de fase posterior sem alinhamento explícito.
