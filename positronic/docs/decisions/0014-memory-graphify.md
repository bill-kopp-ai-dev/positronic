# ADR 0014 — Memory Graphify (`@positronic/memory-graphify`)

- **Status:** Accepted historicamente; storage/authority contract superseded in part by [ADR 0022](./0022-global-memory-evidence.md)
- **Date:** 2026-09-19
- **Phase:** F2.3
- **Deciders:** operador + agente
- **Companions:** ADR 0002 (Graphify from the start), ADR 0003 (server mode), ADR 0005 (project organization)

## Context

O Graphify atual exporta e serve grafos em `graph.json` por CLI/MCP. Ele nao
oferece uma API CRUD de memoria arbitraria. O contrato Positronic exige
`retrieve`, `upsert`, `delete` e `traverse`, com isolamento global, por projeto
e por sessao, sem introduzir um segundo daemon.

## Decision

`@positronic/memory-graphify` grava o formato `graph.json` do Graphify em:

```text
$POSITRONIC_HOME/memory/graphify/global/graph.json
$POSITRONIC_HOME/memory/graphify/<project-key>/graph.json
```

Os grafos usam `nodes` e `links` compativeis com o formato node-link do
Graphify. Cada node registra `scope`, `projectKey`, `sessionID`, `kind`,
conteudo, metadados e timestamps. Arestas sao declaradas pelo node de origem.
Memoria de sessao fica no grafo de seu projeto e e filtrada por `sessionID`; ela
nao consome um contexto Graphify adicional.

`GRAPHIFY_MAX_CONTEXTS` e `experimental.positronic.memory.graphify_max_contexts`
limitam grafos nao globais e usam default 16. A configuracao seleciona
`experimental.positronic.memory.backend = "graphify" | "sqlite"`.

SQLite com FTS5 fica em `$POSITRONIC_HOME/memory.sqlite` como fallback com o
mesmo contrato. O backend Graphify nao mantem uma copia SQLite paralela.

## Consequences

- A memoria permanece local, atomica e diretamente servivel pelo MCP Graphify.
- O contrato CRUD fica estavel apesar de o Graphify nao oferecer escrita MCP.
- O fallback preserva busca textual e traversal sem depender de processo externo.
- Recall automatico, consolidacao e Dream System continuam fora desta etapa.

## Alternatives Considered

- Chamar uma API HTTP Graphify: rejeitada, pois o upstream expoe MCP Streamable
  HTTP, nao CRUD de nodes de memoria.
- Criar daemon Positronic de memoria: rejeitada pelo ADR 0003.
- Espelhar todo grafo Graphify em SQLite: rejeitada pelo ADR 0002.

## References

- ADR 0002
- [Graphify `graph.json` exporter](https://github.com/Graphify-Labs/graphify)
- Plano F2, secao F2.3

## Complemento de 2026-10-12

A [ADR 0021](./0021-memory-dream-runtime.md) define as revisões contextuais,
idempotência do staging, worker Dream v2, TUI via servidor e recall opcional
autorizados no plano Memory + Dream. Prevalece nos contratos que complementa.

## Revisão Memory Navigator

Os contratos de storage local, retirada do escopo global e operações por
geração são definidos pela revisão MN0 da [ADR 0021](./0021-memory-dream-runtime.md).
Os caminhos em `$POSITRONIC_HOME` acima são históricos; o runtime atual persiste
Memory/Dream em `<projectRoot>/.positronic/memory`, sem armazenamento global ou
migração automática. Graphify continua default e SQLite continua escolha
explícita. A TUI humana usa `/memory-navigator` via HTTP, conforme MN5; não abre
um adapter local no processo cliente.

## Contrato global aprovado — MG0 (2026-10-13)

A [ADR 0022](./0022-global-memory-evidence.md) substitui o contrato de
particionamento, autoridade, proveniencia e storage. O runtime atual usa storage
global por HOME; os registros acima preservam a descricao e as evidencias do
runtime anterior. O corte e a matriz de validacao MG6 estao concluidos.
