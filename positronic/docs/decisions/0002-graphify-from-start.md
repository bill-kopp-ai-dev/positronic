# ADR 0002 — Graphify from the start (diverges from positronic-dev ADR 0030)

- **Status:** Accepted (F0)
- **Date:** 2026-09-18
- **Phase:** F0
- **Deciders:** operador + agente
- **Companions:** [ADR 0001](./0001-fork-strategy.md) (reuso modular), positronic-dev [ADR 0030](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0030-memory-boundaries.md) (referência)

## Context

A memória declarativa do agente precisa de um backend de grafo. Existem dois caminhos:

1. **Graphify** (`Graphify-Labs/graphify`, Apache-2.0/MIT) — backend nativo, suporta MCP + multi-context (`GRAPHIFY_MAX_CONTEXTS`)
2. **SQLite + FTS5 local** — backend caseiro, mais simples, sem dependência externa

O **positronic-dev decidiu DEFER Graphify** (ADR 0030) por estas razões:
- Identidade upstream não confirmada à época
- Graphify não estava mirrored em `sources/`
- Docker MCP Catalog (ADR 0032) cobre muitos usos via MCPs (Notion, Linear, GitHub)
- SQLite local satisfaz o gate F2 a fraction do custo de integração

**Alternativa-positronic decide diferente**: Graphify desde o início.

## Decision

### 1. ADOPT Graphify as F2 graph backend

`alternative-positronic` adota `Graphify-Labs/graphify` desde a fase de design da memória (F2.3), não F3 tardio como positronic-dev.

**Razões:**
1. **Identidade upstream já confirmada** — Apache-2.0/MIT, repo público, ativo (positronic-dev não tinha essa confirmação em F0)
2. **GRAPHIFY_MAX_CONTEXTS** suporta multi-projeto nativamente — encaixa direto no nosso modelo de "1 graph por projeto"
3. **MCP-native** — Graphify expõe tools via MCP, integrando naturalmente com nosso `@positronic/mcp-docker`
4. **Mais maduro** que reinventar traversal/embedding em SQLite — equipe pequena não deve manter algoritmo de grafo

### 2. Interface `MemoryGraph` (compat com positronic-dev)

```ts
interface MemoryGraph {
  retrieve(q: RetrievalQuery): Effect<MemoryNode[]>
  upsert(node: MemoryNode): Effect<MemoryNode>
  delete(id: NodeId): Effect<void>
  traverse(start: NodeId, opts: TraversalOptions): Effect<MemoryEdge[]>
}

interface RetrievalQuery {
  scope: "global" | "project" | "session"
  projectKey?: string
  text?: string
  kinds?: MemoryNodeKind[]
  limit?: number
}
```

`GraphifyAdapter` implementa `MemoryGraph` traduzindo para chamadas Graphify.

### 3. Dream System — em cima de Graphify

Background loop (a cada N horas):
1. Summarize sessions antigos do projeto
2. Extrai entidades + relações via LLM
3. **Escreve no Graphify** (não em SQLite)
4. Detecta fricção repetida → sinaliza skill workshop
5. Detecta padrões cross-project → sugere promoção a global

### 4. FTS5 local como fallback

Se Graphify indisponível (não instalado, falha de startup), cair para SQLite + FTS5 local com **mesma interface `MemoryGraph`**. Graceful degradation.

```ts
type MemoryBackend =
  | { kind: "graphify", endpoint: string, apiKey?: string }
  | { kind: "sqlite", path: string }   // fallback
```

Config em `experimental.positronic.memory.backend = "graphify" | "sqlite"`.

### 5. Storage

| Escopo | Localização Graphify |
|---|---|
| Global | 1 context, key = `"global"` |
| Por projeto | 1 context, key = `<projectKey>` |
| Por sessão | ephemerally merged no context do projeto |

Graphify storage é gerenciado pelo próprio Graphify (não escrevemos SQLite paralelo). Apenas metadados de index ficam em SQLite do projeto.

## Consequences

**Positivas**
- Memória declarativa rica desde F2.3 (não F3)
- MCP-native integra com nosso broker de MCP Docker
- Multi-projeto nativo via `GRAPHIFY_MAX_CONTEXTS`
- Não reinventamos traversal/embedding

**Negativas**
- Dependency externa — se Graphify quebrar ou descontinuar, precisamos migrar (mitigação: interface `MemoryGraph` permite trocar backend)
- Runtime adicional (Graphify roda como processo/servidor)
- Mais complexo de instalar/configurar que SQLite

**Risco operacional**
- Graphify é projeto ativo mas single-team — bus-factor não-zero
- Mitigação: manter fallback SQLite sempre funcional

## Alternatives Considered

- **SQLite + FTS5 first, Graphify later** (positronic-dev) — rejeitado: rework inevitável quando migrar para Graphify
- **Vector store puro (Pinecone, Weaviate)** — rejeitado: over-engineering para multi-projeto single-machine
- **Custom graph in SQLite (positronic-dev ADR 0030 §2)** — rejeitado: reinventa traversal sem ganho
- **Knowledge graph no LLM context (sem persistência)** — rejeitado: não resolve memory entre sessões

## References

- positronic-dev [ADR 0030](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/decisions/0030-memory-boundaries.md) — divergimos propositalmente
- positronic-dev [`docs/research/deep-research-report.md`](https://github.com/bill-kopp-ai-dev/positronic-dev/blob/main/positronic/docs/research/deep-research-report.md) §Graphify
- [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) — Apache-2.0/MIT
- positronic-dev §13 Memory and Graphify — modelo de domínio preservado
