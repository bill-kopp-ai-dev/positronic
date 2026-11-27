# Plano 20 — Correções de uso diário da TUI

**Planejado.** Corrigir rascunho, colagem, rolagem, permissões, navegação e diálogos da TUI de tela cheia. Usar o OpenCode v2.4.1 em `6f0514052a3c859894ad01bb14cc14dda1e44b96` como referência de comportamento. [Avaliação comparativa](../reports/POSITRONIC_OPENCODE_FEATURE_EVALUATION_2026-11-25.md#avaliação-comparativa-da-tui)

## Dependências e contrato

- Iniciar compositor e rolagem sobre a base qualificada pelo [Plano 21 — OpenTUI 0.9.9](21-POSITRONIC_OPENTUI_UPGRADE_PLAN.md). Fazer primeiro a restauração de rascunho, depois undo/cópia e posições de menções em lote próprio. Diálogos, busca por ID e reprodução de `/models` podem avançar em paralelo à migração. Revalidar os fluxos afetados após a integração.
- Usar `opencode serve` como autoridade para sessão, Location e permissões. O compositor normal já envia a `POST /api/session/:sessionID/prompt` com `resume: true`. O shell interativo, os comandos slash do servidor e a interrupção atual passam pela API legada. Preservar esses caminhos e a reconciliação das mensagens durante as correções de interface. [Compositor](../../../packages/tui/src/component/prompt/index.tsx) · [Rota de sessão](../../../packages/tui/src/routes/session/index.tsx)
- Preservar configuração, tema, atalhos, slots de plugins, indicador de projeto e navegação de volta das rotas próprias. Usar defaults compatíveis com configurações existentes.
- Tratar texto, anexos e menções como partes do rascunho. Reter os dados necessários para rascunho e undo. A colagem cujo marcador foi removido ou alterado fica fora do próximo envio.

[ADR 0001 — Incorporação seletiva](../decisions/0001-fork-strategy.md) · [ADR 0040 — Extensões da TUI](../decisions/0040-tui-capabilities.md) · [ADR 0049 — Indicador de projeto](../decisions/0049-tui-project-indicator.md)

## Implementação

### 1. Preservar rascunho, colagem e posição de leitura

1. A posição de navegação hoje é compartilhada no provider de histórico, a volta ao índice zero devolve um prompt vazio e `move` pode recusar texto fora do histórico. Dar ao compositor a posição e a captura do rascunho, mantendo o repositório JSONL compartilhado. No primeiro passo aceito a partir do rascunho, capturar texto, partes, cursor e modo normal ou shell. Restaurar a captura ao voltar à posição mais recente. Definir o retorno após editar uma entrada recuperada e reiniciar a navegação em envio bem-sucedido, limpeza explícita ou troca da identidade do compositor. Usar as regras de borda do editor e verificar também um rascunho não vazio que coincida com uma entrada do histórico.
2. Separar o manejo de undo e cópia do caminho de envio. Recuperar o conteúdo colado quando o undo recuperar seu marcador rastreado. A cópia expande somente os marcadores contidos na seleção. Conferir se deslocamentos recebidos na restauração de menções estão em índices de texto ou células do terminal e converter na fronteira do editor. Exercitar tabulações, caracteres largos, emoji e menções repetidas. Preservar o tratamento de anexos e o snapshot do prompt capturado antes de operações assíncronas.
3. Adicionar preferência de rolagem ao enviar na sessão aberta. Manter o salto ao fim como padrão. Com `keep`, conservar a âncora durante o envio e o streaming quando a leitura estiver acima do fim e seguir o fluxo quando já estiver no fim. Cobrir o `on_submit` do slot `session_prompt` e o `onSubmit` do compositor padrão. Conferir a interação com `stickyScroll`, carregamento de páginas anteriores, troca de sessão e salto explícito para o fim.
4. No fluxo de envio normal, associar o rascunho submetido ao message ID antes da chamada. Hoje, o fluxo da home pode reaproveitar seu ID reservado, mas um novo envio na sessão aberta gera outro ID mesmo após mostrar a mensagem de retry do mesmo prompt. Em caso de resposta perdida, reconciliar a mesma tentativa com o mesmo ID e payload antes de limpar o rascunho ou mudar a rolagem. Uma edição do payload inicia outra intenção depois de reconciliar a anterior. Reusar a proteção atual contra envios simultâneos.

[Histórico local](../../../packages/tui/src/prompt/history.tsx) · [Compositor](../../../packages/tui/src/component/prompt/index.tsx) · [Plano 13 — Colagem](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução) · [Restauração upstream](https://github.com/anomalyco/opencode/blob/6f0514052a3c859894ad01bb14cc14dda1e44b96/packages/tui/test/prompt/history-composer.test.tsx) · [PR #63989](https://github.com/anomalyco/opencode/pull/63989) · [PR #61460](https://github.com/anomalyco/opencode/pull/61460)

### 2. Exibir permissões na sessão filha e facilitar a navegação

1. A rota hoje agrega pedidos da raiz e das filhas diretas presentes no sync e devolve uma lista vazia em uma filha. Exibir o pedido da filha em foco acima de seu rodapé e preservar o agregado na raiz. Resolver os vínculos e reconciliar pedidos pendentes com as operações de leitura legada e V2 já existentes, inclusive ao abrir depois do evento ou reconectar. Identificar cada pedido por geração, sessão dona, request ID e escopo de origem. Reutilizar a resposta correspondente, tratar um pedido resolvido em outra TUI e restaurar foco segundo a pilha de diálogos. Preservar a precedência sobre perguntas e o rodapé de navegação das filhas. Exercitar permissões reais fora do piloto delegado do Plano 19 quando necessário. A política dessa delegação bloqueia `ask` no teto de autoridade.
2. No seletor, manter busca por título, fixados e escopo de projeto. Reconhecer IDs completos aceitos pelo servidor, inclusive os IDs determinísticos de filhas da agenda. Conferir o escopo escaneado pelo seletor no momento da consulta usando projeto, Location e workspace autoritativos antes de exibir ou navegar. Um `session.get` por ID pode encontrar um registro fora da listagem do projeto. Aplicar as regras de destino também a respostas atrasadas, sessões arquivadas ou removidas e referências oferecidas pelos Planos 23 e 24. Reusar a entrada normal de navegação.
3. Tratar referências em mensagens em uma entrega opcional. Começar com uma ação explícita no menu da mensagem usando a mesma resolução por ID. Verificar o hook de Markdown do OpenTUI `0.9.9` antes de incluir o clique no texto. Preservar seleção, cópia e texto de código mesmo quando houver um ID válido no trecho.

[Chat](../../../packages/tui/src/routes/session/index.tsx) · [Sync e permissões](../../../packages/tui/src/context/sync.tsx) · [Seletor de sessões](../../../packages/tui/src/component/dialog-session-list.tsx) · [PR #64343](https://github.com/anomalyco/opencode/pull/64343) · [PR #62262](https://github.com/anomalyco/opencode/pull/62262)

### 3. Ajustar diálogos e verificar o seletor de modelos

1. Usar os componentes de diálogos comuns para acrescentar botão de envio visível e acionável, rodapé compacto e fixo em listas longas e destaque de erro para ação destrutiva. Aplicar o mínimo de mudanças no tema para representar esses estados. Verificar teclado e mouse, foco, atalhos personalizados, modo claro e escuro, listas de alturas diferentes e ausência de envio duplicado em formulário ocupado.
2. Reproduzir `/models` com um provider configurado, catálogo V2 elegível na Location e inventário legado vazio. A ação `/models` já está registrada e as opções vêm de `local.model.list()`. O indicador legado `useConnected` controla ações, favoritos, agrupamento e sugestões dentro do diálogo. Corrigir essa decisão no seletor conforme a elegibilidade da Location. Revalidar na Location de destino e preservar as distinções entre catálogo carregando, nenhum modelo elegível e provider a configurar. Cobrir favoritos e recentes fora do catálogo, modelos desativados ou deprecados e API incompatível.

[Diálogo de prompt](../../../packages/tui/src/ui/dialog-prompt.tsx) · [Diálogo de seleção](../../../packages/tui/src/ui/dialog-select.tsx) · [Seletor de modelos](../../../packages/tui/src/component/dialog-model.tsx) · [Indicador legado](../../../packages/tui/src/component/use-connected.tsx) · [PR #64944](https://github.com/anomalyco/opencode/pull/64944) · [PR #64983](https://github.com/anomalyco/opencode/pull/64983) · [PR #64936](https://github.com/anomalyco/opencode/pull/64936) · [PR #65793](https://github.com/anomalyco/opencode/pull/65793)

## Verificação e recuperação

- Qualificar cada lote em `packages/tui` com Bun `1.4.2`, testes focados e `bun typecheck`. Reusar as regressões de colagem, histórico, preparação de prompt, diálogos, escopo da sessão, streaming, catálogo por Location, tema e plugins.
- Exercitar troca de projeto, respostas atrasadas, filho e neto quando o vínculo existir e duas TUIs tentando responder ao mesmo pedido. Verificar foco, seleção e comportamento de rolagem em terminal estreito e largo. Aplicar o [procedimento de instalação e verificação da TUI nativa](../../../AGENTS.md#native-release-build-and-installation) quando a release instalada fizer parte do escopo.
- Aplicar os [contratos de procedência e geração de cliente](README.md#contratos-e-verificações-em-comum) aos deltas correspondentes.

## Registro de execução

Pendente. Registrar por lote a origem, defaults, cenários verificados e limites. Reusar os 40 testes registrados na avaliação comparativa como evidência dos fluxos cobertos na base anterior e revalidar o que a migração ou o porte afetarem. Acompanhar os [planos complementares da TUI no índice](README.md#planos-da-tui).
