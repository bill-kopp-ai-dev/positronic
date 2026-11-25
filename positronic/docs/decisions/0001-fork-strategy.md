# ADR 0001 — Evolução do fork e incorporação seletiva do OpenCode

- **Status:** Aceita, política atualizada em 2026-11-25
- **Date:** 2026-09-18
- **Phase:** F0
- **Decisor:** Bill Kopp
- **Companions:** [`docs/research/OPENCODE_FORKS_RESEARCH.md`](../research/OPENCODE_FORKS_RESEARCH.md) (mapa de forks maduros para reuso)

## Decisão vigente (2026-11-25)

Bill Kopp aprovou avaliar ponto a ponto as mudanças das releases do OpenCode
e incorporar as que atendam a uma necessidade do Positronic. O produto evolui
em `main` sobre a base fixada por SHA em [`patches.json`](../../upstream/patches.json).
Cada release upstream é uma fonte de candidatos. A triagem é sob demanda,
guiada pelo valor de uma correção ou funcionalidade e pelo custo de integrar
e manter a mudança.

A avaliação de novembro comparou o checkout `0caaefa9ab` e a base
`3dd1b30539` com o OpenCode 1.19.6 e 2.4.1. Entre 245 caminhos de workspaces
centrais modificados pelo Positronic, 40 também mudaram na 1.19.6. Na 2.4.1,
83 mudaram no mesmo caminho e 161 saíram do caminho original. A contagem
mede sobreposição de arquivos. O custo de um salto integral decorre também
dos contratos de sessão e persistência, providers, MCP, protocolo e TUI,
além da mudança de Bun e Effect.
[Comparação com 1.19.6](https://github.com/anomalyco/opencode/compare/3dd1b3053979971d8eb03ef37b29de07b892d95c...v1.19.6)
· [Comparação com 2.4.1](https://github.com/anomalyco/opencode/compare/3dd1b3053979971d8eb03ef37b29de07b892d95c...v2.4.1)

### Incorporação de uma mudança

1. Consulte as [releases do OpenCode](https://github.com/anomalyco/opencode/releases),
   localize os commits de origem e verifique se a base incorporada já cobre o
   comportamento. Compare a utilidade para o produto, os contratos afetados,
   as dependências necessárias e o custo de manutenção. Quando houver uma
   correção equivalente na linha 1.19.x, examine-a primeiro pela proximidade
   com a base atual.
2. Faça cherry-pick quando o commit for autocontido e compatível. Quando
   depender de uma reorganização do upstream ou de contratos diferentes,
   porte apenas a lógica necessária para o Positronic. Adie o candidato
   quando o benefício não justificar o custo. Preserve atribuição e registre
   release ou ref de origem, SHA completo, comportamento adotado, adaptações
   e verificações no registro técnico do trabalho.
3. Valide o delta em checkout isolado com regressões dos consumidores e
   contratos afetados. Use fixtures de dados existentes quando a mudança
   atingir persistência, sessão ou recuperação. Preserve a identidade Effect
   e o domínio de lock. Para fontes incorporadas, regenere e verifique o
   catálogo e mantenha a referência à ADR da família. Atualize versão e
   changelog da fachada ou dos adapters quando o contrato que exportam mudar.

Para ensaiar um commit individual com o catálogo atual, use
`positronic/scripts/positronic-sync-upstream.sh --commit <SHA-upstream> --directory <diretório-vazio>`.
O SHA precisa ser resolvível no checkout de origem. O comando faz fetch e
cherry-pick do commit em um checkout descartável e reaplica os patches do
Positronic. Os checks comportamentais são executados à parte. O ensaio e o
backport ordinário mantêm a base auditada, e `replay` reproduz essa base com
o catálogo.

### Migração integral da base

Uma nova base pode ser avaliada como migração explícita quando um benefício
relevante exigir o conjunto de mudanças upstream ou quando várias melhorias
prioritárias dependerem da mesma arquitetura. A decisão deve considerar o
custo de porte, qualificação e manutenção. Se autorizada, fixe o SHA
candidato, mapeie os contratos e valide em ambiente isolado o runtime,
sessões e estado persistido, providers, MCP, protocolo, clientes e TUI na
medida do impacto. Exercite a recuperação da versão anterior antes de uma
transição operacional. A migração tem escopo próprio e preserva a autoridade
de `opencode serve` e as regras de autorização sobre o HOME.

## Histórico da decisão

As seções a seguir registram o desenho de F0 e o ensaio isolado de F3.8.
A política vigente está na decisão de 2026-11-25 acima.

### F3.8 — atualização do layout (2026-10-19)

A estratégia de cherry-pick sob demanda continua vigente. O layout/branches
descritos abaixo são históricos: o produto atual usa `main`, workspaces
incorporados na raiz e catálogo por SHA em `positronic/upstream/patches.json`.
O histórico original permanece alcançável pelos pais Git do corte. O ensaio
de sync faz fetch e cherry-pick em checkout descartável e reaplica os patches;
não rebasa/promove automaticamente o produto. A fronteira é regida pelos
ADRs 0031–0045, especialmente 0043/0044. Sem submódulo no runtime/build.

### Contexto original de F0

`alternative-positronic` é um fork real do OpenCode (`anomalyco/opencode`) com features adicionais inspiradas no `positronic-dev` (projeto interno, F2 em andamento). Diferente do positronic-dev — que constrói tudo do zero — nosso fork **reusa o máximo possível do upstream e dos forks/plugins maduros** identificados no survey inicial.

Precisamos decidir:

1. Como sincronizar com `upstream/dev` sem destruir nosso trabalho
2. Como integrar código de forks externos (cherry-pick de commits isolados OU embeddings)
3. Como garantir compatibilidade com o ecossistema de plugins npm do OpenCode

### Decisão original de F0

#### 1. Branches

| Branch | Tracking | Função |
|---|---|---|
| `positronic/dev` | `upstream/dev` | desenvolvimento ativo; recebe rebase |
| `positronic/main` | `positronic/dev` | release estável |

Branch base inicial: `upstream/dev`. Não criamos `positronic/main` à frente de `positronic/dev`.

#### 2. Sincronização upstream — rebase opcional, cherry-pick sob demanda

- **Sem cadência fixa** — sem cron job de rebase automático
- **Rebase manual** via `scripts/sync-upstream.sh` quando necessário:
  - `git fetch upstream && git rebase upstream/dev`
  - Roda `bun run check` automaticamente
  - Se verde → fast-forward `positronic/main`
  - Se vermelho → branch de adaptação manual, **não força merge**
- **Cherry-pick sob demanda** — `scripts/cherry-pick.sh <commit>` quando uma feature/bugfix do upstream é útil. Sem pressão.

#### 3. Reuso de forks externos — duas estratégias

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

#### 4. Flag `experimental.positronic` no `opencode.jsonc`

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

#### 5. Compatibilidade com plugins externos

- Nosso core é OpenCode upstream — **zero patches em `packages/opencode/`, `packages/server/`, `packages/tui/`, `packages/core/` até F0**
- Adições ficam em **`source/opencode/packages/positronic-*/`** (novos packages) ou **patcheamento mínimo via `patches/`**
- `experimental.positronic` flag **não desabilita** plugins externos; apenas ativa os nossos
- Plugins npm externos (`@prevalentware/opencode-goal-plugin` etc.) continuam funcionando

### Consequências previstas em F0

**Positivas**
- Updates do OpenCode fluem sem merge hell (sem patches no core)
- Reuso de forks maduros economiza semanas de implementação por feature
- Compatibilidade com ecossistema npm de plugins preservada
- Cherry-pick sob demanda = menos trabalho de manutenção

**Negativas**
- Rebase ocasional pode quebrar scripts nossos que assumem paths específicos do upstream
- Embed em vez de plugin = perdemos updates automáticos dos forks externos (mitigação: monitorar releases manualmente)
- Dois namespaces (`@opencode-ai/*` upstream + `@positronic/*` nosso) podem confundir contributors

### Alternativas consideradas em F0

- **Rebase automático semanal** — rejeitado: força cadência fixa e gera ruído
- **Merge em vez de rebase** — rejeitado: preserva histórico mas dificulta leitura de diff
- **Vendor tudo como submodules git** — rejeitado: complexo demais para um fork de manutenção
- **Manter como plugins puros (sem embed)** — rejeitado: perderíamos customizações profundas que queremos (ex: nossa semântica de `/goal` com Plan-mode safety)

### Referências de F0

- [`docs/research/OPENCODE_FORKS_RESEARCH.md`](../research/OPENCODE_FORKS_RESEARCH.md) — survey de forks maduros
- positronic-dev `AGENTS.md` §"Reuse policy" — inspiração para ordem de reuso
- OpenCode upstream `AGENTS.md` — convenções de estilo preservadas
- OpenClaw architecture — inspiração para daemon patterns
