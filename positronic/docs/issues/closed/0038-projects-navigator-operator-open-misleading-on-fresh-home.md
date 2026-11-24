# Issue 0038 — Navigator apresenta projeto como aberto enquanto a Home está sem destino

> **Encerramento administrativo — 2026-11-24:** Issue arquivada em `closed` por decisão do operador, Bill Kopp, junto dos planos relacionados. Este arquivamento não declara os critérios técnicos abaixo cumpridos; preserve o status e as pendências descritos neste registro.

> **Revisão de 2026-11-17 — direção nativa ([ADR 0057](../../decisions/0057-native-agent-runtime.md)):** A divergência entre destino Home e estado do registry é independente do empacotamento; confirmar o comportamento da release nativa. A implementação e a qualificação ainda estão pendentes.

| Campo | Valor |
| --- | --- |
| Status | **Aberta — investigação inicial** |
| Severidade | **Média** — estado ambíguo induz o operador a acreditar que há projeto selecionado |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-17 |
| Componentes | TUI Home, Projects Navigator, seleção global do operador e destino da próxima sessão |
| Execução | [Plano 1 — Estabilização funcional, encerrado administrativamente](../../plans/closed/01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md) |
| Relações | [Plano de seleção por sessão](../../plans/closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md); [ADR 0049](../../decisions/0049-tui-project-indicator.md) |

## Observação e reprodução

Bill iniciou `positronic` e forneceu a sequência em `/home/bill/Pictures/Screenshots/1.png` a `7.png`. A Home apresenta `no project` em `1.png`. Ao abrir `/projects-navigator` (`2.png`), o Navigator apresenta **Percival OSM** em `OPERATOR OPEN (1)`, com `operator open` e `operator opened` no detalhe (`3.png` e `4.png`). Ainda não há marcador `[destination]`. Após Enter no projeto, `[destination]` aparece (`5.png`); ao sair do Navigator, a Home passa a mostrar Percival OSM e seu caminho (`6.png` e `7.png`). A versão visível é `0.1.0-dev.bd0fc500bba6`; não foi identificada nesta investigação a imagem ou o commit completos da instalação.

Para reproduzir a condição indicada, partir de uma seleção global do operador previamente persistida, iniciar uma nova TUI na Home sem destino e abrir o Navigator. Comparar os indicadores antes e depois de Enter. As capturas comprovam a sequência visual, mas não mostram por si só a origem ou o valor do estado persistido naquele momento.

## Diagnóstico inicial

Há duas autoridades distintas. A Home mantém localmente o destino para a próxima sessão; uma nova Home pode não ter destino mesmo quando existe seleção global anterior. No checkout, `RegistryImpl.open()` persiste `activeProjectPath`, `restore()` pode restaurá-lo, e `summaryFor()` deriva `open` da lista de projetos abertos do registry (`packages/positronic-projects/src/registry.ts`). O Navigator agrupa `summary.open` em `OPERATOR OPEN` e apresenta o estado correspondente no detalhe (`packages/tui/src/feature-plugins/positronic/projects/browse.tsx` e `detail.tsx`). O marcador `[destination]` é separado desse estado.

Esse caminho explica como a divergência pode ocorrer; a leitura estática não comprova que o valor persistido de Percival OSM foi a origem exata do caso capturado. Também não demonstra que uma sessão foi criada, que o projeto foi carregado na conversa, ou que o placement mudou antes de Enter. O defeito reportado é a apresentação que sugere abertura atual apesar de a Home não ter destino. Confirmar a origem dos dados e o ciclo de vida na release instalada antes de atribuir causa operacional definitiva.

O [plano de seleção por sessão](../../plans/closed/POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md) registra a decisão posterior de que Enter no Navigator também abre o projeto global do operador; a [ADR 0049](../../decisions/0049-tui-project-indicator.md) distingue esse estado do destino Home e da seleção da conversa. A solução deve reconciliar a expectativa relatada com esse contrato e com a persistência usada por outros consumidores, sem presumir que apagar o estado global seja seguro.

## Impacto e critérios de resolução

- [ ] Determinar com fixture isolada e, quando apropriado, na release instalada por que uma nova Home sem destino apresenta uma entrada em `OPERATOR OPEN`; distinguir estado persistido, destino e seleção efetiva da sessão.
- [ ] Tornar inequívoco para o operador qual projeto está efetivamente selecionado na Home ou na conversa e o significado e a persistência de qualquer estado global exibido; não apresentar uma seleção anterior como destino atual.
- [ ] Validar a semântica desejada de abertura global, início e fechamento da TUI com os contratos existentes, preservando seleção de outras sessões e consumidores do registry. Não limpar ou migrar estado operacional por inferência.
- [ ] Cobrir Home recém-aberta com estado global anterior e sem destino; inspeção sem Enter; Enter e retorno à Home; fechamento/reabertura; projeto diferente e sessão existente, inclusive casos de erro ou indisponibilidade relevantes.
- [ ] Verificar o fluxo na release instalada quando uma correção for autorizada e implantada, identificando a release e o deployment efetivos. As capturas e a análise acima não substituem essa verificação.

Esta issue registra investigação e encaminhamento; não autoriza implementação, instalação ou alteração de estado operacional.
