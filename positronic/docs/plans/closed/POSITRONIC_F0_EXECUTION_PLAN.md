# Plano F0 — Skeleton + Sync Infra + Cherry-Pick Modular

> **Registro histórico.** A [ADR 0001 vigente](../../decisions/0001-fork-strategy.md)
> orienta a incorporação seletiva do OpenCode no monorepo atual.

- **Status:** entregue em 2026-09-18; baseline histórico, não retrato do fork atual
- **Date:** 2026-09-18
- **Revisão:** 2026-10-12 — [estado atual do desenvolvimento](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md)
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

## Estrutura prevista na F0 (histórica)

O desenho inicial colocava `docs/` e `scripts/` na raiz e previa um fork
local-only. O checkout atual usa `positronic/{docs,scripts,share}/` para a
voz do produto e `source/opencode/` como submódulo do fork; as raízes
`README.md`, `LICENSE`, `opencode.jsonc` e `.github/workflows/check.yml`
continuam no superprojeto. Os scripts se chamam
`positronic/scripts/positronic-{setup-fork,sync-upstream,cherry-pick,check-fork}.sh`.
O mapa de pacotes acima é uma hipótese de origem/reuso, não uma lista de
cherry-picks efetivamente realizados. A [arquitetura](../ARCHITECTURE.md)
e o [relatório de estado](../reports/POSITRONIC_DEVELOPMENT_STATUS_2026-10-12.md)
descrevem as entregas posteriores.

---

## Etapas

### Etapa 1 — Init do fork (local-only)

**Output histórico:** `source/opencode/` apontando para `upstream` remoto +
branches locais criados. A sequência abaixo registra a proposta de bootstrap
da F0; **não deve ser repetida** sobre um checkout com submódulo e trabalho próprio.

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

**Definition of Done histórico:** conferir as branches e a igualdade com
`upstream/dev` no snapshot inicial, conforme
[`POSITRONIC_F0_VALIDATION.md`](./POSITRONIC_F0_VALIDATION.md). A igualdade
não é invariante depois da adição de código próprio.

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
- `docs/architecture/ARCHITECTURE.md` (v0.1)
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

**Output:** Documento de validação em
`positronic/docs/plans/closed/POSITRONIC_F0_VALIDATION.md`.

```bash
# Comandos da F0, não reexecutar o bootstrap de branch no checkout atual.
./positronic/scripts/positronic-sync-upstream.sh --dry-run
./positronic/scripts/positronic-check-fork.sh
```

---

## Definition of Done (F0 completa)

- [x] Branches `positronic/dev` e `positronic/main` criados em `source/opencode`
- [x] 6 ADRs draftados e revisados pelo operador
- [x] `AGENTS.md` + `docs/architecture/ARCHITECTURE.md` + 4 plans (F0-F3) + `reference/positronic-dev-notes.md` prontos
- [x] 4 scripts (`setup-fork`, `sync-upstream`, `cherry-pick`, `check-fork`) testáveis
- [x] `opencode.jsonc` ajustado com bloco `experimental.positronic`
- [x] `LICENSE = MIT`
- [x] CI sanity (`check.yml`) com drift alert
- [x] Fork idêntico ao upstream no snapshot de validação da F0 (não atualmente)
- [x] `docs/research/OPENCODE_FORKS_RESEARCH.md` mapeia forks maduros
- [x] Planos F1, F2, F3 esboçados com critérios de aceite + cherry-pick map
- [x] `docs/plans/closed/POSITRONIC_F0_VALIDATION.md` registra execução

> Nota de revisão: `bun run check` e os testes focados continuam gates
úteis, mas "fork idêntico ao upstream" deixou de ser um critério aplicável
após F1. A decisão MCP original da ADR 0004 evoluiu para a
[ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md); o F5
Catalog/Gateway está arquivado. Isso não reabre a F0.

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
