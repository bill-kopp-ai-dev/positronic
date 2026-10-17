# ADR 0016 — Memory Explorer (`@positronic/memory-explorer`)

- **Status:** Superseded para a superfície TUI humana pela ADR 0021 e para autorização/projeção global pela ADR 0022; o serviço read-only permanece
- **Date:** 2026-09-19
- **Phase:** F2.5
- **Deciders:** operador + agente
- **Companions:** ADR 0002, ADR 0003, ADR 0014

## Context

Memory Graphify armazena grafos declarativos isolados, mas o operador precisa
inspecionar relacoes, pesquisar fatos e levar um no selecionado para uma
conversa sem transformar toda memoria em contexto automatico.

## Decision

`@positronic/memory-explorer` e uma camada read-only sobre `MemoryGraph`. Ela
monta views de grafo, lista e timeline por contexto, expande vizinhos apenas
entre nos retornados no mesmo contexto e produz um payload limitado e explicito
para "Ask agent about this node".

A rota built-in da TUI e `/memory`, representada internamente pela rota plugin
`memory`. Ela abre no contexto do projeto atual e permite alternar global,
projeto e sessao. A leitura e local nesta etapa; a ponte TUI/Web unificada fica
para F2.6, conforme ADR 0003.

## Consequences

- Nenhum segundo storage, daemon ou capability de escrita e introduzido.
- Busca e timeline preservam o contrato do backend Graphify ou SQLite.
- O agente recebe memoria somente quando o operador seleciona `a`, como prompt
  inicial editavel, em vez de injecao implicita em todas as conversas.
- Expansao ignora arestas dangling, portanto a view nunca atravessa contextos.

## Alternatives Considered

- Ler `graph.json` diretamente na TUI: rejeitado, pois pularia o fallback
  SQLite e duplicaria regras de isolamento.
- Injetar memoria em todo system prompt: rejeitado por ampliar contexto e
  tornar a proveniencia implicita.
- Adiar toda a TUI para F2.6: rejeitado, pois F2.5 exige exploracao local
  navegavel e F2.6 so substitui o transporte.

## References

- ADR 0002
- ADR 0003
- ADR 0014
- Plano F2, secao F2.5

## Complemento de 2026-10-12

A [ADR 0021](./0021-memory-dream-runtime.md) define as revisões contextuais,
idempotência do staging, worker Dream v2, TUI via servidor e recall opcional
autorizados no plano Memory + Dream. Prevalece nos contratos que complementa.

## Revisão Memory Navigator

Os contratos de storage local, retirada do escopo global e operações por
geração são definidos pela revisão MN0 da [ADR 0021](./0021-memory-dream-runtime.md).
A rota `/memory`, as abas de Dream/Sugestões e a leitura local desta TUI foram
removidas em MN5. `/memory-navigator` é a única entrada humana; usa HTTP do
servidor para status/grafo e oferece operações de grafo e o toggle Dream. O
pacote `@positronic/memory-explorer` continua fornecendo o view-model bounded no
servidor, sem ser dependência da TUI.

### Seleção inicial do Navigator (2026-10-13)

O Navigator consulta o registry autenticado antes de buscar status/grafo.
Seleciona o único projeto aberto; na ausência de aberto, usa o único projeto
registrado. Sem candidato inequívoco, solicita seleção humana. `p` continua
disponível e não altera o projeto aberto no registry. Cada seleção usa a raiz
registrada como `directory` e possui lifecycle próprio para cancelar status,
grafo e polling anteriores. O servidor mantém a autoridade sobre isolamento
e permissões; abrir a tela não cria grafo nem inicia análise LLM.

Implementação e evidências: seção 17 do
[plano do Navigator](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).

## Contrato global aprovado — MG0 (2026-10-13)

A [ADR 0022](./0022-global-memory-evidence.md) define a autoridade e a
proveniencia globais. O service read-only permanece; Navigator consulta e filtra
o grafo global por evidencias autorizadas. Os registros acima preservam a
descricao e as evidencias do runtime anterior. O corte e a matriz de validacao
MG6 estao concluidos.
