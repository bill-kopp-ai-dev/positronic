# Plano 20 — Migração para OpenTUI 0.9.9

**Planejado.** Atualizar o renderer do Positronic de OpenTUI `0.4.5` para `0.9.9` e verificar a TUI existente com Bun `1.4.2`. A série `0.9` muda o parser de entrada e o renderer Markdown. A `0.9.9` corrige uma falha em listas Markdown durante o streaming presente na `0.9.4` usada pelo OpenCode avaliado. [OpenTUI 0.9.0](https://opentui.com/docs/releases/0.9.0/) · [OpenTUI 0.9.9](https://opentui.com/docs/releases/0.9.9/) · [Avaliação comparativa](../reports/POSITRONIC_OPENCODE_FEATURE_EVALUATION_2026-11-25.md#avaliação-comparativa-da-tui)

## Dependências e escopo

A migração pode começar independentemente da qualificação pendente dos Planos 15–19. Este é o primeiro plano na [ordem de execução da TUI](README.md#ordem-de-execução-e-integração). A base qualificada sustenta todas as fases do Plano 21 e a integração visual dos pilotos 22–24. Fixar a comparação entre `0.4.5` e `0.9.9` no mesmo checkout e no mesmo servidor de fixture. Os resultados de agenda, goal, delegação e shell nos planos produtores continuam sendo a referência para as operações do servidor. Preservar a base OpenCode, a identidade Effect, Bun 1.4.2 e os contratos de sessão e dados do operador. [Ordem e dependências](README.md#ordem-de-execução-e-integração)

## Implementação por fases

Executar as fases 1 a 5 em ordem. Registrar a baseline antes de alterar as dependências, verificar a resolução antes de adaptar a TUI e confirmar a paridade no checkout antes de compilar a candidata. Usar a mesma fixture na comparação. Iniciar o [Plano 20, Fase 1](21-POSITRONIC_TUI_IMPROVEMENTS_PLAN.md#fase-1--rascunho-e-histórico) após concluir a Fase 5.

### Fase 1 — Baseline e compatibilidade do Solid

- [x] Em checkout isolado, confirmar Bun `1.4.2` e conferir os peers publicados para `0.9.9`. O catálogo fixa Solid em `1.9.10` com patch local. Se o peer da versão exigir `^1.9.12`, preparar o alinhamento do pin para a Fase 2. Exercitar na baseline os dois comportamentos do patch separadamente, a primeira computação durante transição e o descarte reentrante de owners e cleanups. Verificar os consumidores do Solid no catálogo compartilhado. [Catálogo](../../../package.json) · [Patch local do Solid](../../../patches/solid-js@1.9.10.patch) · [Requisitos documentados](https://opentui.com/docs/getting-started/runtime-support/#package-requirements)

**Critérios de conclusão**

- [x] Registrar a revisão, o cenário de fixture e os resultados na base 0.4.5 antes de comparar com a candidata.
- [x] Registrar os resultados dos dois cenários do patch e os consumidores que precisam ser verificados na candidata.

**Registro — 2026-11-26.** Baseline executada no worktree descartável
`/tmp/positronic-opentui-baseline-20693cb`, na revisão
`20693cb868ca16b6d0064dc1c02901e8b07dd479`, com Bun `1.4.2`. O catálogo
resolve `@opentui/core`, `@opentui/keymap` e `@opentui/solid` em `0.4.5`, e
`solid-js` em `1.9.10` pelo patch local. A metadata publicada de
`@opentui/solid@0.9.9` declara o peer `solid-js ^1.9.12`; portanto a Fase 2
deve elevar o pin de catálogo para uma versão que satisfaça esse intervalo e
reavaliar a necessidade do patch `1.9.10`, antes de atualizar o lockfile.

A fixture `packages/app/test-browser/solid-runtime.test.ts` executou separadamente a
primeira computação de um memo dentro de `startTransition` e o descarte
reentrante de owner e cleanup; ambas passaram na baseline. A fixture de TUI
`test/fixture/plan12-qualification.test.tsx` também passou (abertura/limpeza
de projeto e streaming Markdown simulado). Na candidata, repetir essas duas
fixtures com a mesma árvore e verificar os consumidores do catálogo:
`packages/app`, `cli`, `console/app`, `console/mail`, `console/support`,
`desktop`, `enterprise`, `opencode`, `session-ui`, `stats/app`, `storybook`,
`tui`, `ui` e `web`; `packages/ui` também declara `solid-js ^1.9.0` em
devDependencies. O manifest de fornecedor permanece apenas como referência
de procedência, não como consumidor de runtime do produto.

### Fase 2 — Dependências e lockfile

- [x] Rodar `bun run upgrade-opentui 0.9.9` para alinhar `@opentui/core`, `@opentui/keymap` e `@opentui/solid`. O script chama `bun install` e ajusta referências antigas do spinner no lockfile. Comparar os cenários do patch na versão candidata de Solid antes de fechar o lockfile e registrar a decisão sobre o patch e o efeito sobre os consumidores. Conferir a resolução única, compatibilidade real de `opentui-spinner`, os peers de `@opencode-ai/plugin` e a instalação congelada numa árvore limpa. [Script de atualização](../../../script/upgrade-opentui.ts) · [Manifest do plugin](../../../packages/plugin/package.json)

**Critérios de conclusão**

- [x] Conferir o diff de manifesto e lockfile e registrar os resultados da instalação congelada, da resolução dos peers e do teste do spinner.

**Registro — 2026-11-26.** `bun run upgrade-opentui 0.9.9` atualizou o
catálogo e os peers opcionais de `@opencode-ai/plugin` para `0.9.9`, e gerou
um lockfile sem referências a OpenTUI `0.4.5`. A resolução é única para
`@opentui/core`, `keymap` e `solid` em `0.9.9`; Solid foi elevado para
`1.9.16`, que satisfaz `^1.9.12`. A primeira computação durante uma transição
passa sem patch, mas os seis bundles ainda falham no descarte reentrante sem
ele. O patch local foi, portanto, rebaseado como
`patches/solid-js@1.9.16.patch` e cobre apenas a limpeza de owners e
cleanups; a suíte `solid-runtime.test.ts` passou com os sete cenários.

`bun install --frozen-lockfile` não alterou a árvore. `opentui-spinner@0.0.7`
continua com peers declarados para OpenTUI `^0.3.4`, mas é o release publicado
mais recente e seu carregamento efetivo com `@opentui/solid@0.9.9` confirmou
`extend`, `getComponentCatalogue` e `opentui-spinner/solid`. O peer permanece
uma incompatibilidade declarada a reavaliar na Fase 3, junto da adaptação do
registro do spinner; não houve duplicação de OpenTUI nem de Solid.

### Fase 3 — Adaptação da TUI e dos plugins

- [x] Adaptar as chamadas afetadas do renderer, editor, keymap, ScrollBox e plugins. Remover `internalBlockMode` do streaming e do Agent Harness. Portar `renderNode` para `renderBlock` no Journal e no Agent Harness, verificando blocos nativos, seleção e estilo de links. Conferir `RenderContext`, slots e carregamento de plugins do Positronic. [Mudanças no Markdown](https://opentui.com/docs/releases/0.9.0/#breaking-changes) · [Streaming](../../../packages/tui/src/routes/session/streaming-part.tsx) · [Journal](../../../packages/tui/src/feature-plugins/positronic/journal/reading.tsx) · [Agent Harness](../../../packages/tui/src/feature-plugins/positronic/agent-harness/tabs.tsx) · [ADR 0040](../decisions/0040-tui-capabilities.md)

**Critérios de conclusão**

- [x] Verificar listas Markdown durante streaming, seleção e links também no Journal e Agent Harness, com os slots e plugins ativos.

**Registro — 2026-11-26.** A adaptação removeu `internalBlockMode`, trocou
`renderNode` por `renderBlock` e adicionou `inlineHook` ao Journal para manter
links inertes também nas células de tabelas nativas. O streaming mostra texto
simples enquanto cresce e Markdown final após o encerramento; a expectativa
não depende mais do `CodeRenderable` intermediário removido pelo renderer
novo. Agent Harness preserva blocos, seleção e estilo de links, e Journal
preserva seleção com links inertes. Os estilos de sintaxe agora pertencem ao
`nativeScene`; as prévias dos plugins criam e descartam estilos nesse owner.
O editor passou a pedir renderização diretamente, pois a API de layout não
expõe mais `markDirty`.

`bun typecheck` passou em `packages/tui` e `packages/plugin`. Passaram as
fixtures de streaming, wireframes do Agent Harness, UX e rota do Journal, e
slots/runtime de plugins; os snapshots foram atualizados para a largura e a
rolagem do OpenTUI `0.9.9`. A fixture `app-lifecycle.test.tsx` ainda expõe um
timeout no despacho de `app.exit` com o renderer de teste `0.9.9`; os cenários
de SIGHUP e falha de bootstrap passam. Reavaliar esse limite na Fase 4 junto
da paridade geral da TUI.

## Fase 4 — Paridade no checkout

- [ ] Rodar testes e `bun typecheck` nos packages afetados a partir de seus diretórios. Reusar fixtures de colagem, histórico, carregamento e streaming V2, permissões, tema e plugins. Conferir as leituras do Schedule Workshop e do Goal Workshop com os contratos já entregues e exercitar teclado, mouse, seleção, caracteres largos, rolagem, listas em streaming, Journal e Agent Harness. Comparar falhas de servidor com a mesma fixture na base anterior para atribuir regressões ao delta correto. [Workshop de agenda](../../../packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx) · [Workshop de goal](../../../packages/tui/test/feature-plugins/positronic/goals-render.test.tsx)

## Fase 5 — Qualificação da candidata e recuperação

- [ ] Compilar uma candidata nativa de fontes limpas com o script do produto em diretório novo e abrir o executável gerado com HOME e servidor de fixture, fora da árvore de dependências. Confirmar resolução de `libopentui.so`, worker e assets de Tree-sitter no executável, inclusive com o diretório temporário do launcher. Verificar o caminho de empacotamento OCI se o delta afetar o executável ou seus assets compartilhados com a imagem.
- [ ] Registrar revisão, lockfile, artefato, ambiente e resultado. Tratar incompatibilidades de contrato nas ADRs aplicáveis. [Build do executável](../../../packages/opencode/script/build.ts) · [Build nativa](../../scripts/positronic-native-build.py) · [Dockerfile](../../Dockerfile)
- [ ] Aplicar as verificações de [procedência e arquitetura](README.md#contratos-e-verificações-em-comum) ao delta. Quando a instalação estiver no escopo, verificar a TUI reaberta e a recuperação pela release anterior segundo o [procedimento nativo](../../../AGENTS.md#native-release-build-and-installation).

## Registro de execução

Decisão de planejamento: OpenTUI `0.9.9` é o alvo. Registrar a versão resolvida de Solid, a disposição do patch, as adaptações, os resultados de paridade e os limites do ensaio. Implementação e qualificação pendentes.

Marcar cada caixa após verificar o item. Registrar abaixo da fase a revisão avaliada, o ambiente, a evidência e as pendências observadas.
