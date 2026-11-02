# Execução — UX do Memory Navigator

Data: 2026-10-13. Plano:
[Memory Navigator UX](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_UX_PLAN.md).

## Entrega

O Navigator abre em List com status compacto e um preview de fontes/relações.
O estado sem grafo destaca a criação de memória; grafo vazio e busca sem
resultados possuem mensagens e ações distintas. `i` reúne cobertura, datas,
backend, seleção de fontes, limites e diagnóstico da última operação.

`v` alterna para Graph, centrado no nó selecionado, sem repetir a lista inteira.
↑↓ muda o centro. Em terminais com menos de 100 colunas ou 30 linhas, as
relações aparecem em texto. O diagrama tem largura limitada e rótulos com
reticências; foi removida a indicação de um atalho `n` inexistente.

Enter/Tab abre inspeção na área principal. Tab alterna Content/Sources/Technical;
as abas também respondem a cliques. Conteúdo e relações por nomes ficam em
Content, contribuições citadas em Sources, IDs/revisões/metadados em Technical.
Esc volta à navegação antes de fechar a rota. Rótulos consideram largura real
das células e preservam grafemas Unicode. A seleção permanece ao alternar
List/Graph ou atualizar a mesma revisão; filtros/páginas/revisões novas
reiniciam a navegação para evitar exibir evidência antiga.

O rodapé muda por tela/tamanho, `x` limpa filtros, e ajuda abre como leitura,
sem confirmação. Confirmações apresentam fontes e orçamento em blocos curtos,
com duração em minutos/segundos e limites por análise. PgUp/PgDn permite revisar
texto extenso em terminais pequenos. Fingerprints permanecem no protocolo;
delete/rebuild mantêm frases exatas e validação da revisão/seleção/budget.
Archive aparece na recuperação e na ajuda administrativa.

## Arquivos principais

- `packages/tui/src/feature-plugins/positronic/memory/workspace.tsx`: navegação,
  estados, status, informações, ajuda e confirmações globais.
- `memory/detail.tsx`: inspeção progressiva e contribuições citadas.
- `memory/presentation.ts`, `memory/layout.ts`, `memory/diagram.tsx`:
  rótulos, datas/duração e diagrama.
- `memory/dialogs.tsx`: revisão com rolagem por teclado e espaço reservado
  para o formulário de confirmação.
- `packages/tui/test/feature-plugins/positronic/memory-workspace.test.tsx`:
  regressões e capturas; `test/fixture/memory-remote-smoke.tsx`: smoke HTTP
  atualizado para a nova navegação.

Os caminhos acima são relativos a `source/opencode`.

## Validação

No pacote `source/opencode/packages/tui`:

```text
bun typecheck
  passou

bun test test/feature-plugins/positronic/memory-workspace.test.tsx test/feature-plugins/positronic/memory-flows.test.tsx test/feature-plugins/positronic/memory-context.test.tsx test/feature-plugins/positronic/memory-api.test.ts --only-failures
  40 testes passaram, 0 falhas
```

Os testes verificam abertura sem mutação, confirmação/CAS, retomada,
polling/refresh, filtros autorizados, revogação/descarte de respostas atrasadas,
seleção, List/Graph, Esc, abas, ajuda, limpeza de filtros, Unicode e rolagem
de confirmação. Foram revisadas capturas em 80×24, 120×24, 120×40 e 140×60.

No pacote `source/opencode/packages/opencode`, com HOME e projetos em `/tmp`
e backend SQLite:

```text
bun test test/server/httpapi-positronic-memory.test.ts -t 'global status opens|authenticated remote Navigator' --timeout 30000 --only-failures
  2 testes passaram, 0 falhas
```

Esse smoke abre um servidor real, publica um grafo sintético pelo protocolo
global e renderiza a TUI por transporte HTTP autenticado. Exercita status,
lista, filtro de origem, busca, Graph compacto, retorno a List, refresh e
abort no fechamento. Não inicia operações a partir da navegação. A primeira
tentativa foi bloqueada pelo sandbox ao abrir o listener; a execução com
permissão adicional passou.

## Evidências e limites

As capturas estão em [memory-navigator-ux-2026-10-13](./memory-navigator-ux-2026-10-13/):

- `list-*`, `graph-*`, `content-*`, `absent-*`: quatro tamanhos de terminal.
- `sources-140x60.txt`, `technical-140x60.txt`, `info-120x40.txt`,
  `help-120x40.txt`: informação sob demanda.
- `create-review-80x24.txt`, `rebuild-review-80x24.txt`: revisão de operações;
  os controles genéricos de dialog são substituídos por fixtures nesse teste.
- `http-wide.txt`, `http-narrow.txt`, `http-info.txt`: transporte real autenticado.

A validação usa o renderer OpenTUI e entradas de teclado automatizadas.
As capturas textuais não demonstram cores/transparência nem substituem a
sessão manual do operador. O smoke adicional usa SQLite; não foi repetida a
matriz Graphify nem feito consumo de LLM pago. Contratos e storage não mudaram.

Implementação e documentação concluídas no workspace, sem commit/push.
