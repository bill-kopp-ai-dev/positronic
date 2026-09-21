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
| [ADR 0004](./docs/decisions/0004-mcp-docker-direct.md) | MCP Docker via broker próprio, sem Gateway | `@positronic/mcp-docker` com `Container Broker`; manifest JSON próprio |
| [ADR 0005](./docs/decisions/0005-project-organization.md) | Projetos em `$POSITRONIC_PROJECTS/Projects/<name>/` | Storage reusa SQLite upstream; journal em `$POSITRONIC_HOME/journals/<key>/` |
| [ADR 0006](./docs/decisions/0006-permissive-default.md) | Permissive default, `trust: "full"` por projeto | `policy.json` 4 níveis; audit log append-only |

## Status atual

- **Fase:** F2 concluída; F3 planejada
- **Entregue:** F1.1--F1.8 e F2.1--F2.8 — 11 packages, CLI, HTTP V2, rotas TUI, MCP Docker, Workshop, memória, Dream, Global Agent remoto e rebranding visual `<positronic>`
- **Próxima etapa:** F3 — installer, systemd user, release pipeline, marketplace e clientes remotos (ver `POSITRONIC_F3_EXECUTION_PLAN.md`)

## Workflow do agente

### Antes de implementar features grandes

1. Identifique em qual fase a feature vive (F1, F2, F3)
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
| `POSITRONIC_OPENCODE_PORT` | `4096` | porta do `opencode serve` |
| `GRAPHIFY_MAX_CONTEXTS` | `16` | contextos simultâneos no Graphify |
| `GRAPHIFY_ENDPOINT` | `http://localhost:8742` | endpoint do Graphify |
| `OPENCODE_PROJECT` | n/a | projeto ativo na sessão |
| `EXPERIMENTAL_POSITRONIC` | `true` | força ativação sem checar flag no config |

Dev e prod compartilham `$HOME/.positronic`: `AGENTS.md` global na raiz,
SOUL/USER em `identity/` e journals em `journals/global/` ou por projectKey.
O lancador dev versionado e `scripts/positronic-dev.sh`; o comando local
deve delegar a ele. Estado upstream fica em `$POSITRONIC_HOME/runtime/`.
Capsulas/indices continuam nos projetos. Nao mover bancos ou identidade
existentes automaticamente. Contexto global e relido mesmo sem projeto ativo.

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
| F3 | Installer, systemd --user, release pipeline, skills/MCP marketplace, remote clients, documentation site |

Não antecipe features de fase posterior sem alinhamento explícito.
