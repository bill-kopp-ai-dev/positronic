# Journal — execução J-18

Data: 2026-10-15. Escopo autorizado: **J-18 — Layout, Lista e Registro** do
[plano Journal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md).

## Entrega

`/journal-navigator` abre a rota `journal-navigator`. `/journal` e a grafia
`/journal` é alias de `/journal-navigator` (um único comando da palette);
`positronic.journal.open` continua atendendo o shim/configuração existente.
O retorno à sessão/rota de origem é preservado. `/journal-read` e
`/journal-add` continuam pertencendo aos comandos conversacionais.

O antigo `JournalView` foi substituído pelo módulo
`source/opencode/packages/tui/src/feature-plugins/positronic/journal/`:

| Item | Implementação/evidência |
|---|---|
| J-18.1 | API, estado de navegação, apresentação sanitizada e workspace; Frame existente ganhou opção compacta, preservando os defaults dos demais consumidores |
| J-18.2 | `api.request` autenticado; apenas `GET /experimental/positronic/journal/:target/notes`, `/notes/search` e `/notes/:noteId`; decodificação pelos schemas compartilhados `Note.Page`/`Note.Detail`, importados pelo subpath de schemas |
| J-18.3 | Registro da rota e dos três slashes, sem template concorrente; shim e retorno testados pelo renderer |
| J-18.4 | Páginas de 50; Active, Cold, Protected, Pending Review e Archived no servidor; busca incremental com debounce de 250 ms; seleção por noteId, cancelamento e identidade de request; cursor stale reinicia a geração e procura a seleção; janela de linhas e cache limitado |
| J-18.5 | Loading, empty, erro, forbidden, corrupt, legacy, disabled/unavailable e sync/index pending explícitos; detalhe apresenta noteId/revision completos, body e documento OKF autorizado |
| J-18.6 | Leitura depende das APIs/schema de J-1/J-6; nenhuma execução de writer Dream/Heartbeat ou manutenção é necessária para abrir notas existentes |

O alvo inicial é o `projectKey` fornecido pela rota de origem ou `global`.
`p` permite informar `global` ou a chave/nome de projeto, resolvidos pelo
servidor. Falta de autorização não faz fallback para outro journal.

Com >=120 colunas, a lista ocupa 32–40 colunas e o detalhe usa o restante.
Abaixo de 120, lista e detalhe alternam no mesmo espaço. Frame compacto,
janela de linhas e scroll do detalhe preservam a área útil em alturas de
20/24 linhas. `Enter`, Tab/Shift+Tab e Esc controlam foco/retorno; `n`/`b`
paginam, Home reinicia, F5 atualiza e `?` abre ajuda.

Conteúdo Markdown e documento OKF são exibidos como texto inerte, com
sanitização de ANSI/OSC e controles C0/C1. Links não executam ações.
O módulo não chama editor, shell, LLM ou endpoints mutantes.

## Limites do cliente

- Uma página de até 50 summaries e um detalhe por vez; o corpus não é acumulado.
- Até 32 cursores de histórico, cada um limitado a 1024 caracteres; Home permite recomeçar a paginação.
- Até 256 KiB por resposta, inclusive erros; respostas inválidas não expõem o payload em mensagens de diagnóstico.
- A lista renderiza somente uma janela de linhas ajustada à altura disponível.
- Refresh/cursor stale podem percorrer páginas para reencontrar o noteId selecionado, mantendo uma página por vez; novos requests cancelam essa procura.
- Resize preserva seleção/filtro/retorno. Refresh recusado remove os dados anteriores; respostas atrasadas são descartadas mesmo se o transporte ignorar AbortSignal.

## Verificação

Executado em `source/opencode/packages/tui`:

```sh
bun test test/feature-plugins/positronic/journal-route.test.tsx test/feature-plugins/positronic/journal-navigation.test.tsx test/feature-plugins/positronic/journal-workspace.test.tsx --timeout 30000 --only-failures
bun typecheck
```

Resultado: **20 testes passaram, 118 expectativas**, sem falhas nas três
suítes Journal; typecheck do pacote passou.

Cobertura: registro único/aliases/shim, API de notas em rota real, filtros
server-side e busca fora da primeira página, página substituída sem acumular
corpus, recuperação de cursor stale por refresh e paginação, seleção por
identidade, respostas fora de ordem em lista/detalhe, cancelamento ao sair,
revogação, schemas/limites, sanitização, loading/empty e estados de erro.
Renderer terminal nas dimensões **60x20, 80x24, 100x24, 120x36 e 140x60**,
com Unicode, resize, inputs capturando atalhos, conteúdo longo e mouse.
O servidor fake representa 2000 notas; a busca retorna nota fora da página
inicial e o cliente mantém sua janela limitada.

Também executada a suíte ampla:

```sh
bun test test/feature-plugins/positronic/ --timeout 30000 --only-failures
```

Essa execução teve **356 passes e uma falha preexistente em Schedules**
(antes da adição do teste Journal de conteúdo longo/mouse). O teste
`schedule detail shows stale approval and the reauthorization step` espera
`positronic schedule authorize mail`; `schedules/detail.tsx` atualmente
apresenta uma orientação genérica de reautorização. A falha foi reproduzida
isoladamente com `-t`; o teste renderiza `ScheduleDetail` diretamente e os
arquivos envolvidos não foram alterados por J-18. Os 44 snapshots da suíte
ampla passaram. Nenhum snapshot existente foi regravado.

## Continuidade

J-19 (ações), J-20 (saúde) e J-21/G5 (validação completa, inclusive servidor
remoto autenticado) continuam pendentes. O aceite desta etapa usa API fake e
renderer OpenTUI; não constitui piloto operacional em HOME real. Nenhum dado
real de journal, gate de conversão ou automação foi alterado.
