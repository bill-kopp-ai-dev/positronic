# Plano F0 — Skeleton + Sync Infra + Cherry-Pick Modular

- **Status:** entregue (local, 2026-09-18)
- **Date:** 2026-09-18
- **Phase:** F0 (preparação + baseline engenharia)
- **Depends:** N/A
- **Output:** Fork sincronizado com upstream + ADRs assinados + scripts de sync funcionais + docs fundacionais + cherry-pick map para F1/F2
- **Validation:** ver [`POSITRONIC_F0_VALIDATION.md`](./POSITRONIC_F0_VALIDATION.md)

---

## Filosofia

Fork tracking do OpenCode (`anomalyco/opencode` → `upstream/dev`). **Cherry-pick modular de forks/plugins maduros** identificados em [`docs/research/OPENCODE_FORKS_RESEARCH.md`](../research/OPENCODE_FORKS_RESEARCH.md) em vez de reinventar features.

**Princípios:**
1. **Reuso antes da implementação** — para cada feature, primeiro busca fork/plugin maduro
2. **Compat com plugins externos** — forks npm (`prevalentWare/opencode-goal-plugin`, `jdormit/opencode-tasks`, `code3hr/cyxcode` patterns) continuam funcionando porque nosso core é o OpenCode
3. **Sincronização leve** — cherry-pick sob demanda, sem cadência fixa
4. **Pouco código próprio na F0** — só infra de sync + docs fundacionais

---

## Cherry-Pick Map (referência para F1/F2)

| Nosso pacote | Fork/plugin fonte | Fase |
|---|---|---|
| `@positronic/projects` | próprio (ADR 0007 positronic-dev) | F1 |
| `@positronic/journal` | próprio (ADR 0010 positronic-dev) | F1 |
| `@positronic/goal` | `prevalentWare/opencode-goal-plugin` (385⭐ MIT) + `william-ricchiuti` (261⭐ MIT) | F1 |
| `@positronic/schedule` | `jdormit/opencode-tasks` (6⭐ MIT) + `EmilioEsposito/opencode-routines` | F1 |
| `@positronic/policy-hierarchy` | próprio (estende `Permission` do OpenCode upstream) | F1 |
| `@positronic/global-agent` (skeleton) | inspiração `ai-joe-git/GateClaw` (11⭐ MIT) — SOUL.md + metadata | F1 |
| `@positronic/global-agent` (completo) | mesma fonte + daemon TUI/Web/mobile unificado | F2 |
| `@positronic/skill-workshop` | próprio (estende `skill` discovery do OpenCode) | F2 |
| `@positronic/mcp-docker` | próprio (com `Docker` SDK + positronic-dev ADR 0032) | F2 |
| `@positronic/memory-graphify` | `code3hr/cyxcode` (19⭐ MIT) — patterns de `/remember`, `/dream`, recall | F2 |
| `@positronic/memory-explorer` | próprio (TUI route) | F2 |

---

## Estrutura final do repositório

```
/home/positronic/Projects/alternative-positronic/
├── source/opencode/                    # fork tracking (anomalyco/opencode)
│   ├── packages/                       # monorepo upstream (~30 packages)
│   ├── AGENTS.md                       # upstream style guide (preservado)
│   └── ...
├── docs/
│   ├── ARCHITECTURE.md                 # v0.1 — topologia, ownership, storage
│   ├── decisions/
│   │   ├── README.md
│   │   ├── 0001-fork-strategy.md
│   │   ├── 0002-graphify-from-start.md
│   │   ├── 0003-server-mode.md
│   │   ├── 0004-mcp-docker-direct.md
│   │   ├── 0005-project-organization.md
│   │   └── 0006-permissive-default.md
│   ├── plans/
│   │   ├── README.md
│   │   ├── POSITRONIC_F0_EXECUTION_PLAN.md
│   │   ├── POSITRONIC_F0_VALIDATION.md
│   │   ├── POSITRONIC_F1_EXECUTION_PLAN.md
│   │   ├── POSITRONIC_F2_EXECUTION_PLAN.md
│   │   └── POSITRONIC_F3_EXECUTION_PLAN.md
│   ├── research/
│   │   └── OPENCODE_FORKS_RESEARCH.md
│   ├── reference/
│   │   └── positronic-dev-notes.md
│   └── capabilities/                   # populado em F1
│       └── README.md
├── scripts/
│   ├── setup-fork.sh                   # bootstrap local (idempotente)
│   ├── sync-upstream.sh                # rebase + check (sob demanda)
│   ├── cherry-pick.sh                  # wrapper para cherry-pick + check
│   └── check-fork.sh                   # diff stats vs upstream
├── .github/workflows/
│   └── check.yml                       # bun run check no fork
├── AGENTS.md                           # convenções + ADRs + workflow
├── README.md
├── LICENSE                             # MIT
├── opencode.jsonc                      # config permissivo + experimental.positronic
├── .gitignore
└── package.json                        # workspaces override
```

---

## Etapas

### Etapa 1 — Init do fork (local-only)

**Output:** `source/opencode/` apontando para `upstream` remoto + branches locais criados.

```bash
cd /home/positronic/Projects/alternative-positronic/source/opencode

# Validar estado
git status
git branch -a | head -20
git remote -v

# Se já tem clone do upstream:
git remote rename origin upstream
# Adicionar origin remoto só quando você criar fork no GitHub
# (decisão: local-only nesta fase)

# Criar branches
git checkout -b positronic/dev upstream/dev
git checkout -b positronic/main upstream/dev   # mesmo ponto inicial
git checkout positronic/dev
```

**Definition of Done:**
- [ ] Branch `positronic/dev` existe e aponta para `upstream/dev`
- [ ] Branch `positronic/main` existe
- [ ] `git log --oneline -5` em `positronic/dev` idêntico ao `upstream/dev`

### Etapa 2 — ADRs (sequencial, revisar entre cada)

**Output:** 6 ADRs draftados + revisados pelo operador antes de avançar.

Cada ADR segue o template positronic-dev:
- Status, Date, Phase, Deciders, Companions
- Context, Decision, Consequences
- Negatives explicitados

**Sequência:**
1. `0001-fork-strategy.md` — estratégia cherry-pick + rebase opcional
2. `0002-graphify-from-start.md` — diverge do positronic-dev (que DEFERIU)
3. `0003-server-mode.md` — usa `opencode serve`, sem daemon próprio
4. `0004-mcp-docker-direct.md` — docker run via broker (sem Gateway intermediário)
5. `0005-project-organization.md` — convenção de diretórios
6. `0006-permissive-default.md` — `permission.edit/bash = "allow"`

### Etapa 3 — Documentos fundacionais

**Output:**
- `AGENTS.md` (convenções + ADR index + workflow)
- `docs/ARCHITECTURE.md` (v0.1)
- `docs/plans/POSITRONIC_F1_PLAN.md` (esboço)
- `docs/plans/POSITRONIC_F2_PLAN.md` (esboço)
- `docs/reference/positronic-dev-notes.md`

### Etapa 4 — Sync infra (scripts)

**Output:** 4 scripts testáveis e idempotentes.

- `scripts/setup-fork.sh` — bootstrap (cria branches + remote rename se aplicável)
- `scripts/sync-upstream.sh` — `git fetch upstream && git rebase upstream/dev` + `bun run check`
- `scripts/cherry-pick.sh` — wrapper que valida commit + roda check após pick
- `scripts/check-fork.sh` — diff stats: quantos commits próprios vs upstream

### Etapa 5 — Configuração

**Output:**
- `opencode.jsonc` (raiz) — `permission` permissiva + `experimental.positronic` block
- `package.json` (raiz) — workspaces (manter upstream + sem alterações)
- `.gitignore` (raiz) — outputs locais
- `.github/workflows/check.yml` — CI sanity

### Etapa 6 — Validação

**Output:** Documento de validação em `docs/plans/POSITRONIC_F0_VALIDATION.md`.

```bash
cd /home/positronic/Projects/alternative-positronic/source/opencode
bun install
bun run check                   # deve passar idêntico ao upstream
./scripts/sync-upstream.sh --dry-run   # simula sem aplicar
./scripts/check-fork.sh          # mostra diff
```

---

## Definition of Done (F0 completa)

- [x] Branches `positronic/dev` e `positronic/main` criados em `source/opencode`
- [x] 6 ADRs draftados e revisados pelo operador
- [x] `AGENTS.md` + `docs/ARCHITECTURE.md` + 4 plans (F0-F3) + `reference/positronic-dev-notes.md` prontos
- [x] 4 scripts (`setup-fork`, `sync-upstream`, `cherry-pick`, `check-fork`) testáveis
- [x] `opencode.jsonc` ajustado com bloco `experimental.positronic`
- [x] `LICENSE = MIT`
- [x] CI sanity (`check.yml`) com drift alert
- [x] Fork idêntico ao upstream (0 commits próprios, 0 drift)
- [x] `docs/research/OPENCODE_FORKS_RESEARCH.md` mapeia forks maduros
- [x] Planos F1, F2, F3 esboçados com critérios de aceite + cherry-pick map
- [x] `docs/plans/POSITRONIC_F0_VALIDATION.md` registra execução

> Nota: `bun run check` em `source/opencode/` deve passar 1:1 (fork idêntico ao upstream no momento). Será executado em F1 quando modificarmos código próprio.

---

## Riscos / Pendências Externas

- **R-Alt-01** — Versão exata do `Graphify-Labs/graphify` (Apache-2.0/MIT confirmado; runtime TBD)
- **R-Alt-02** — Compatibilidade com plugins npm externos após fork: **baixo risco** (core OpenCode preservado)
- **R-Alt-03** — Manter cherry-pick dos plugins `prevalentWare`, `jdormit`, `EmilioEsposito` como opção OU como inspiração para nossos pacotes próprios
- **R-Alt-04** — Convenções de naming dos pacotes `@positronic/*` vs `@opencode-ai/*` (decidido: namespace separado em workspace à parte)

---

## Sequência de Execução Recomendada

1. ✅ Validar setup do fork (Etapa 1)
2. ✅ ADR 0001 — fork-strategy
3. ✅ ADR 0002 — graphify-from-start
4. ✅ ADR 0003 — server-mode
5. ✅ ADR 0004 — mcp-docker-direct
6. ✅ ADR 0005 — project-organization
7. ✅ ADR 0006 — permissive-default
8. ✅ Documentos fundacionais (Etapa 3)
9. ✅ Scripts de sync (Etapa 4)
10. ✅ Configuração (Etapa 5)
11. ✅ Validação (Etapa 6)

Cada ADR será entregue separadamente para revisão antes de avançar.
