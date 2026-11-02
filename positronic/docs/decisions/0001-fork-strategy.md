# ADR 0001 — Fork strategy (cherry-pick modular + rebase opcional)

- **Status:** Accepted (F0)
- **Date:** 2026-09-18
- **Phase:** F0
- **Deciders:** operador + agente
- **Companions:** [`docs/research/OPENCODE_FORKS_RESEARCH.md`](../research/OPENCODE_FORKS_RESEARCH.md) (mapa de forks maduros para reuso)

## F3.8 — atualização do layout (2026-10-19)

A estratégia de cherry-pick sob demanda continua vigente. O layout/branches
descritos abaixo são históricos: o produto atual usa `main`, workspaces
incorporados na raiz e catálogo por SHA em `positronic/upstream/patches.json`.
O histórico original permanece alcançável pelos pais Git do corte. O ensaio
de sync faz fetch e cherry-pick em checkout descartável e reaplica os patches;
não rebasa/promove automaticamente o produto. A fronteira é regida pelos
ADRs 0031–0045, especialmente 0043/0044. Sem submódulo no runtime/build.

## Context

`alternative-positronic` é um fork real do OpenCode (`anomalyco/opencode`) com features adicionais inspiradas no `positronic-dev` (projeto interno, F2 em andamento). Diferente do positronic-dev — que constrói tudo do zero — nosso fork **reusa o máximo possível do upstream e dos forks/plugins maduros** identificados no survey inicial.

Precisamos decidir:

1. Como sincronizar com `upstream/dev` sem destruir nosso trabalho
2. Como integrar código de forks externos (cherry-pick de commits isolados OU embeddings)
3. Como garantir compatibilidade com o ecossistema de plugins npm do OpenCode

## Decision

### 1. Branches

| Branch | Tracking | Função |
|---|---|---|
| `positronic/dev` | `upstream/dev` | desenvolvimento ativo; recebe rebase |
| `positronic/main` | `positronic/dev` | release estável |

Branch base inicial: `upstream/dev`. Não criamos `positronic/main` à frente de `positronic/dev`.

### 2. Sincronização upstream — rebase opcional, cherry-pick sob demanda

- **Sem cadência fixa** — sem cron job de rebase automático
- **Rebase manual** via `scripts/sync-upstream.sh` quando necessário:
  - `git fetch upstream && git rebase upstream/dev`
  - Roda `bun run check` automaticamente
  - Se verde → fast-forward `positronic/main`
  - Se vermelho → branch de adaptação manual, **não força merge**
- **Cherry-pick sob demanda** — `scripts/cherry-pick.sh <commit>` quando uma feature/bugfix do upstream é útil. Sem pressão.

### 3. Reuso de forks externos — duas estratégias

**Estratégia A (preferida para código maduro): embed no core**

- Fork/plugin npm já maduro (`prevalentWare/opencode-goal-plugin`, `jdormit/opencode-tasks`) → incorporamos como código próprio em nossos pacotes `@positronic/*`
- Mantemos **atribuição** clara no header dos arquivos adaptados
- Compatibilidade com versões externas é **não garantida** (nós divergimos propositalmente)

**Estratégia B (compatibilidade pura): manter como plugin opcional**

- Se o fork/plugin externo funciona bem como plugin OpenCode e queremos manter compat com seu ecossistema → deixamos como `plugin` opcional em `opencode.jsonc`
- Sem embed no core

**Decisão por feature:**

| Feature | Estratégia | Pacote |
|---|---|---|
| `/goal` | A — embed (reuso profundo de código) | `@positronic/goal` |
| Cron / scheduler | A — embed (markdown files + bun:sqlite) | `@positronic/schedule` |
| Memory + dream | A — embed (patterns do cyxcode) | `@positronic/memory-graphify` |
| Resident daemon | A — embed (patterns do GateClaw) | `@positronic/global-agent` |
| MCP Docker | A — embed (escrita própria) | `@positronic/mcp-docker` |
| Project registry | A — embed (escrita própria) | `@positronic/projects` |
| Journal | A — embed (escrita própria) | `@positronic/journal` |
| Policy hierarchy | A — embed (escrita própria) | `@positronic/policy-hierarchy` |

### 4. Flag `experimental.positronic` no `opencode.jsonc`

```jsonc
{
  "experimental": {
    "positronic": {
      "enabled": true,
      "projects_root": "$POSITRONIC_PROJECTS",
      "home": "$POSITRONIC_HOME",
      "trust_default": true,
      "mcp_docker_broker": "auto",
      "memory": {
        "backend": "graphify",
        "dream_interval_hours": 6
      }
    }
  }
}
```

Por quê: mantém compatibilidade com `opencode serve` puro (sem flag) + habilita features quando flag presente. Cada pacote `@positronic/*` lê a flag no seu `init()`.

### 5. Compatibilidade com plugins externos

- Nosso core é OpenCode upstream — **zero patches em `packages/opencode/`, `packages/server/`, `packages/tui/`, `packages/core/` até F0**
- Adições ficam em **`source/opencode/packages/positronic-*/`** (novos packages) ou **patcheamento mínimo via `patches/`**
- `experimental.positronic` flag **não desabilita** plugins externos; apenas ativa os nossos
- Plugins npm externos (`@prevalentware/opencode-goal-plugin` etc.) continuam funcionando

## Consequences

**Positivas**
- Updates do OpenCode fluem sem merge hell (sem patches no core)
- Reuso de forks maduros economiza semanas de implementação por feature
- Compatibilidade com ecossistema npm de plugins preservada
- Cherry-pick sob demanda = menos trabalho de manutenção

**Negativas**
- Rebase ocasional pode quebrar scripts nossos que assumem paths específicos do upstream
- Embed em vez de plugin = perdemos updates automáticos dos forks externos (mitigação: monitorar releases manualmente)
- Dois namespaces (`@opencode-ai/*` upstream + `@positronic/*` nosso) podem confundir contributors

## Alternatives Considered

- **Rebase automático semanal** — rejeitado: força cadência fixa e gera ruído
- **Merge em vez de rebase** — rejeitado: preserva histórico mas dificulta leitura de diff
- **Vendor tudo como submodules git** — rejeitado: complexo demais para um fork de manutenção
- **Manter como plugins puros (sem embed)** — rejeitado: perderíamos customizações profundas que queremos (ex: nossa semântica de `/goal` com Plan-mode safety)

## References

- [`docs/research/OPENCODE_FORKS_RESEARCH.md`](../research/OPENCODE_FORKS_RESEARCH.md) — survey de forks maduros
- positronic-dev `AGENTS.md` §"Reuse policy" — inspiração para ordem de reuso
- OpenCode upstream `AGENTS.md` — convenções de estilo preservadas
- OpenClaw architecture — inspiração para daemon patterns
