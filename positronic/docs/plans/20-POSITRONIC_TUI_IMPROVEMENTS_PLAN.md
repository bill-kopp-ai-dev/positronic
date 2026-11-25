# Plano 20 — Melhorias da TUI do Positronic

**Planejado.** Iniciar após a implementação dos Planos 15–19, incluindo o destino agendado em sessão filha. Incorporar à TUI de tela cheia as melhorias selecionadas na avaliação do OpenCode v2.4.1 em `6f0514052a3c859894ad01bb14cc14dda1e44b96`. Começar pelas correções de compositor, rolagem, diálogos e permissões. Em seguida, pilotar o histórico com atividades expansíveis. Integrar o painel e as abas conforme o estado disponível no servidor e a medição de retenção. [Ordem de execução](README.md#ordem-de-execução-e-integração) · [Avaliação comparativa](../reports/POSITRONIC_OPENCODE_FEATURE_EVALUATION_2026-11-25.md#avaliação-comparativa-da-tui) · [Release upstream](https://github.com/anomalyco/opencode/releases/tag/v2.4.1)

## Contrato

- `opencode serve` é a autoridade para sessão, Location, permissões, entradas admitidas e jobs. Usar as projeções e operações existentes do cliente e preservar a reconciliação entre legado e V2. Consultas de navegação, abas e painel só leem estado. Uma ação de resposta ou cancelamento usa a identidade e o endpoint do item original.
- Usar os componentes, a configuração, o tema e os atalhos atuais de `packages/tui`. Preservar os slots dos plugins, o indicador de projeto e a navegação de volta das rotas próprias. A configuração e o estado novo da TUI têm defaults compatíveis com os arquivos existentes. O porte usa o OpenTUI `0.4.5` e Bun `1.4.2` do checkout.
- Tratar texto, anexos e menções como partes do rascunho. Trocar de rota ou projeto encerra a navegação de histórico daquela instância do compositor. Reter somente os dados necessários para o rascunho e o undo da edição. Preservar a garantia de que uma colagem cujo marcador foi removido ou alterado fica fora do próximo envio.
- A visualização agrupada é optante e preserva o histórico e a exportação, as âncoras de mensagem e a indicação de trabalho que exige ação. As abas também começam optantes. Gravar referências de navegação leves e manter a transcrição completa sob demanda na sessão em foco.

[ADR 0001 — Incorporação seletiva](../decisions/0001-fork-strategy.md) · [ADR 0040 — Extensões da TUI](../decisions/0040-tui-capabilities.md) · [ADR 0049 — Indicador de projeto](../decisions/0049-tui-project-indicator.md)

## Análise e sequência de execução

O plano reúne melhorias com benefícios distintos. Restauração de rascunho, posição de leitura, permissões visíveis em sessões filhas, busca por ID e ajustes de diálogos corrigem atritos em fluxos já existentes. O agrupamento expansível pode tornar históricos longos mais fáceis de percorrer, desde que erros, pedidos de permissão, saídas e âncoras continuem acessíveis. Painel de atividades e abas ajudam a acompanhar trabalho concorrente, mas só serão confiáveis quando as fontes do servidor fornecerem estados consultáveis e autoritativos.

O painel usa estado publicado pelos planos de inbox, shell e subagentes. As abas usam metadados de navegação e carregam a transcrição da sessão em foco. Para agrupamento e abas, manter os pilotos optantes e registrar o impacto na latência, renderização e memória antes de propor mudança de padrão.

Usar OpenCode v2.4.1 como referência de comportamento e adaptar aos componentes atuais da TUI Positronic. O checkout fixa OpenTUI `0.4.5` e a versão avaliada usa `0.9.4`, com diferenças de API.

## Implementação

### 1. Preservar rascunho, colagem e posição de leitura

1. Na primeira passagem do rascunho para uma entrada do histórico, capturar texto, partes, posição do cursor e modo normal ou shell no compositor que iniciou a navegação. Ao avançar além da entrada mais recente, restaurar o rascunho e sua seleção de modo. Limpar a captura ao enviar, limpar explicitamente ou trocar a identidade do compositor. Manter o formato JSONL existente.
2. Separar o manejo de undo e cópia do caminho de envio. Recuperar o conteúdo colado quando o undo recuperar seu marcador rastreado. A cópia expande somente os marcadores contidos na seleção. Conferir se deslocamentos recebidos na restauração de menções estão em índices de texto ou células do terminal e converter na fronteira do editor. Exercitar tabulações, caracteres largos, emoji e menções repetidas. Preservar o tratamento de anexos e o snapshot do prompt capturado antes de operações assíncronas.
3. Adicionar preferência de rolagem ao enviar na sessão aberta. Manter o salto ao fim como padrão. Com `keep`, conservar a âncora de leitura durante o envio e a chegada de atualizações. A opção só afeta o envio em uma sessão existente. Entrar em outra sessão e saltar explicitamente ao fim mantêm o comportamento de navegação atual.

[Histórico local](../../../packages/tui/src/prompt/history.tsx) · [Compositor](../../../packages/tui/src/component/prompt/index.tsx) · [Plano 13 — Colagem](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução) · [Restauração upstream](https://github.com/anomalyco/opencode/blob/6f0514052a3c859894ad01bb14cc14dda1e44b96/packages/tui/test/prompt/history-composer.test.tsx) · [PR #63989](https://github.com/anomalyco/opencode/pull/63989) · [PR #61460](https://github.com/anomalyco/opencode/pull/61460)

### 2. Exibir permissões na sessão filha e facilitar a navegação

1. Usar o estado de pedidos da sessão filha em foco e manter o agregado na raiz, com identificação da sessão dona em cada pedido. Resolver a família a partir dos vínculos disponíveis no servidor. Priorizar a permissão onde o compositor estaria visível. Restaurar seu foco ao resolver ou trocar de sessão de acordo com a pilha de diálogos. Reutilizar o envio legado ou V2 correspondente ao pedido.
2. No seletor, manter busca por título, fixados e escopo de projeto. Quando a consulta tiver o formato de um ID exato de sessão, resolver o destino pelo caminho de leitura autorizado e oferecer a filha elegível no mesmo escopo. Validar a resposta contra o destino atual antes de renderizar ou abrir, incluindo respostas atrasadas, ID ausente e destinos não acessíveis. O acionamento mantém a mesma entrada de navegação das outras sessões.
3. Tratar referências em mensagens em uma entrega opcional. Começar com uma ação explícita no menu da mensagem usando a mesma resolução por ID. Medir a compatibilidade do link inline com o renderer atual antes de incluir o clique no texto. Preservar seleção, cópia e texto de código mesmo quando houver um ID válido no trecho.

[Chat](../../../packages/tui/src/routes/session/index.tsx) · [Sync e permissões](../../../packages/tui/src/context/sync.tsx) · [Seletor de sessões](../../../packages/tui/src/component/dialog-session-list.tsx) · [PR #64343](https://github.com/anomalyco/opencode/pull/64343) · [PR #62262](https://github.com/anomalyco/opencode/pull/62262)

### 3. Ajustar diálogos e verificar o seletor de modelos

1. Usar os componentes de diálogos comuns para acrescentar botão de envio visível e acionável, rodapé compacto e fixo em listas longas e destaque de erro para ação destrutiva. Aplicar o mínimo de mudanças no tema para representar esses estados. Verificar teclado e mouse, foco, atalhos personalizados, modo claro e escuro, listas de alturas diferentes e ausência de envio duplicado em formulário ocupado.
2. Reproduzir `/models` com um provider configurado, catálogo V2 elegível na Location e inventário legado sem conexão. Conferir seleção, agrupamento, favoritos e recentes. Se alguma ação ou modelo elegível faltar, derivar a disponibilidade no seletor a partir do catálogo efetivo, preservando o convite de configuração quando aplicável. Revalidar na Location de destino e seguir filtrando modelos desativados, deprecados ou com API incompatível.

[Diálogo de prompt](../../../packages/tui/src/ui/dialog-prompt.tsx) · [Diálogo de seleção](../../../packages/tui/src/ui/dialog-select.tsx) · [Seletor de modelos](../../../packages/tui/src/component/dialog-model.tsx) · [PR #64944](https://github.com/anomalyco/opencode/pull/64944) · [PR #64983](https://github.com/anomalyco/opencode/pull/64983) · [PR #64936](https://github.com/anomalyco/opencode/pull/64936) · [PR #65793](https://github.com/anomalyco/opencode/pull/65793)

### 4. Pilotar atividades expansíveis no histórico

1. Capturar o baseline antes do agrupamento com um roteiro de histórico longo, paginação, streaming e trocas de sessão. Medir latência de abertura e rolagem, pico e retenção da TUI e contagem de requisições. Reusar as fixtures e a metodologia aplicáveis dos Planos 8 e 12.
2. Agrupar sequências contíguas de ferramentas e raciocínio a partir das partes reconciliadas. Usar identidade de sessão, mensagem e parte para manter âncoras e a expansão estáveis durante streaming, paginação e re-renderização. Observar os limites de mensagem, resposta, conteúdo em texto, compactação e revert. Reutilizar renderizadores atuais para as partes abertas.
3. Expor o resumo como preferência da TUI. Mostrar estado do grupo, falha e ação pendente mesmo quando fechado. Manter acesso ao detalhe e às saídas limitadas e preservar exportação, cópia, navegação por mensagem e preferência de raciocínio. Verificar mensagens históricas sem `time.completed` segundo a limitação registrada no Plano 13. Qualificar o piloto em terminal estreito e largo e com histórico misto. Usar os resultados de leitura e memória para decidir sobre o padrão.

[Agrupamento upstream](https://github.com/anomalyco/opencode/pull/63207) · [Fixtures da TUI](../../../packages/tui/test/fixture/plan12-qualification.test.tsx) · [Plano 8 — Fase 15](closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-15--qualificação-integrada-da-tui-e-perfil-de-retenção)

### 5. Integrar o painel aos estados V2

1. Usar o rodapé e um seletor acessível por teclado para abrir a atividade da sessão e indicar itens que precisam de atenção. Prototipar navegação, seleção e estados em fixture. A fila consulta o inbox e usa os recibos do Plano 15 para identificar entregas de agenda. Shell e subagentes usam os contratos dos Planos 17 e 19. Ocorrências de comando fixo são consultadas pelo histórico de agenda no Plano 18, com a identidade emitida pelo servidor.
2. Mostrar entradas realmente pendentes no inbox e distinguir promoção, execução e resultado. Separar trabalho em andamento, aguardando intervenção, concluído, falho, cancelado e incerto conforme a fonte. Substituir o rótulo inferido pela posição das mensagens quando o contrato autoritativo estiver disponível. Mostrar falhas e motivos em forma limitada e sem segredos. Mostrar seções apenas com capacidades oferecidas ou atividade consultável.
3. Abrir a sessão filha ou o detalhe do job com sessão dona e Location corretas. Encaminhar cancelamento somente quando houver uma operação suportada para o item. Após perda de conexão, reidratar o estado e reconciliar a operação em aberto pelo ID antes de nova tentativa. Em vez de indicar conclusão pelo fechamento do painel ou pela ausência temporária de um item, manter o último estado confirmado identificável até reconciliar.

[Plano 15 — Agenda e inbox](15-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md) · [Plano 17 — Shell](17-POSITRONIC_V2_BACKGROUND_SHELL_PLAN.md) · [Plano 18 — Comandos fixos](18-POSITRONIC_SCHEDULE_FIXED_SHELL_PLAN.md) · [Plano 19 — Subagentes](19-POSITRONIC_V2_BACKGROUND_SUBAGENTS_PLAN.md) · [PR #64972](https://github.com/anomalyco/opencode/pull/64972)

### 6. Pilotar abas com retenção limitada

1. Pilotar uma barra de abas optante com estado leve por escopo de projeto e consulta de metadados. Começar com o layout que cabe junto do indicador de projeto e do compositor. Selecionar, fechar, reencontrar a sessão e sinalizar atividade, pedido pendente ou resultado não lido usando estado suportado. Toda mudança de foco preserva o destino da rota e a identidade efetiva da sessão.
2. Carregar a transcrição somente quando a aba entrar em foco. Liberar a retenção adicional e as assinaturas quando a aba ficar em segundo plano, fechar ou quando a TUI for desmontada. Reutilizar limites e cache do sync, conforme a medição. Se duas TUIs compartilham estado de abas, tratar fechamento concorrente e seleção do vizinho sem reabrir a aba removida. Se cada TUI mantém sua própria lista, verificar isolamento e que fechar uma aba só muda a navegação do cliente.
3. Comparar com o baseline com uma sessão e com várias, alternando entre projetos. Exercitar detach, reconexão, troca rápida, sessão excluída ou arquivada e pressão de memória. Registrar limites e decidir sobre persistência e layout adicional com base no piloto.

[Controlador upstream](https://github.com/anomalyco/opencode/blob/6f0514052a3c859894ad01bb14cc14dda1e44b96/packages/tui/src/context/session-tabs.tsx) · [PR #64261](https://github.com/anomalyco/opencode/pull/64261) · [Sync local](../../../packages/tui/src/context/sync.tsx)

## Verificação e recuperação

- Depois do início do plano, qualificar as etapas 1–3 como entregas independentes. A etapa 4 requer o próprio baseline. A etapa 5 qualifica a leitura e as operações expostas por cada fonte V2. A etapa 6 depende da medição de retenção.
- Rodar testes focados e `bun typecheck` em `packages/tui`. Reusar as regressões de colagem, histórico, preparação de prompt, diálogos, escopo da sessão, streaming, catálogo por Location, notificações, tema e plugins. Acrescentar casos de comportamento novo em fixture, incluindo atraso de eventos, filho e neto, resposta simultânea de duas TUIs, troca de projeto e reconexão. Verificar abertura de detalhes, foco, paginação e seleção em terminal estreito e largo.
- Para agrupamento e abas, comparar roteiro, dados, terminal e runtime equivalentes. Registrar latência de hidratação e de troca de sessão, tempos de renderização ou rolagem, consumo de memória da TUI e do servidor separadamente, retenção após fechar e volume de requisições. Reusar evidência equivalente da Fase 15 do Plano 8 e registrar os limites de generalização. Os dois pilotos continuam opcionais enquanto a medição ou o comportamento esperado estiver pendente.
- Ao incorporar código, fixar SHA completo de origem por recorte, ensaiar conforme a ADR 0001 e regenerar/verificar o catálogo da família `tui-capabilities`. Rodar a verificação de arquitetura quando aplicável. Se um contrato do servidor ou protocolo mudar, registrá-lo no plano que o possui e executar a geração de cliente aplicável.
- Verificar o retorno pela configuração para histórico detalhado e navegação sem abas. Desabilitar a apresentação de uma seção do painel preserva o estado das operações no servidor e as vias de consulta ou cancelamento já suportadas. Se uma release nativa entrar no escopo, identificar a instalação e exercitar os fluxos alterados em uma nova TUI com o procedimento do AGENTS.md.

## Registro de execução

Pendente. Registrar por entrega os SHAs, preferências e defaults, cenários verificados, resultados de fixture, medidas de latência e retenção e limites de qualificação. A avaliação comparativa já registrou 40 testes da TUI atual. Reusar essa evidência como baseline dos fluxos cobertos.
