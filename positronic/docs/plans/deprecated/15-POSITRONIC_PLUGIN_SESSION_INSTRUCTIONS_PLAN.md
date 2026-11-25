# Plano 15 — Instruções persistentes de sessão para plugins


**ENCERRADO POR DECISÃO EM 2026-11-25 — NÃO EXECUTAR.** Ainda não há decisão de implementar. O plano descreve uma capacidade para um plugin V2 instalar, consultar e remover instruções por chave durante uma sessão longa. A alteração valeria na próxima montagem de contexto, inclusive após restart, revert ou compactação. Edição de instruções dispensaria uma entrada no inbox e um turno próprio.

## Avaliação de relevância

- **Benefício esperado:** permitir que um plugin forneça contexto específico e persistente à sessão, orientando o agente sobre o uso daquela integração sem depender apenas de instruções globais. A melhoria prática depende de existirem plugins V2 no uso real que precisem manter esse tipo de orientação e de demonstrar redução de erros ou melhor uso da integração.
- **Uso atual:** a inspeção do código identificou APIs e infraestrutura de plugins, plugins internos de provedores/configuração e extensões da TUI. Não foi identificado um catálogo de plugins externos ativos do agente. Plugins de provedor e extensões da TUI não são, por si, casos de uso para instruções persistentes de sessão.
- **Dependências:** nenhum outro plano precisa concluir o Plano 15. O Plano 24 cita mudança de instruções durante sumarização como cenário de teste, mas pode avançar sem esta implementação; esse cenário específico ficará fora da cobertura se o Plano 15 não for implementado.
- **Segurança:** a feature não aumenta a segurança do código nem torna plugins mais confiáveis. Seu limite de segurança é controlar quem pode consultar e alterar as próprias instruções, respeitando identidade do plugin, sessão, Location e precedência do `SystemContext`. Isso não constitui sandbox contra código de plugin hostil executado no mesmo processo.
- **Decisão pendente:** reavaliar a implementação quando houver um plugin V2 concreto que necessite manter instruções próprias entre turnos. Até lá, manter o plano em avaliação, sem tratar suas entregas como requisito para outros planos.

O upstream expôs entradas já implementadas no seu core. O checkout oferece `SystemContext` e `SessionContextEpoch`, e o porte precisa implementar a fonte persistente e sua ligação ao host V2. [OpenCode PR #56550](https://github.com/anomalyco/opencode/pull/56550) · [SHA 6c74e11e9579](https://github.com/anomalyco/opencode/commit/6c74e11e957979879cb25f9031e60eb035a4cff9) · [ADR 0033](../../decisions/0033-session-context.md)

## Contrato

- Identificar uma entrada por sessão, identidade estável do plugin e chave. Vincular a identidade ao contexto emitido pelo host e validar a sessão e sua Location em cada operação, inclusive quando o plugin informar seu ID. Definir limites de chave, tamanho individual e total por sessão. Ordenar deterministicamente as entradas.
- Expor `put/list/remove` com o mesmo comportamento nas APIs Effect e Promise. Um `put` idêntico e um `remove` de chave ausente são idempotentes. Definir ordenação de escritas concorrentes e revisão retornada sem expor entradas de outros plugins.
- Definir autoridade e precedência no `SystemContext`. Conteúdo de plugin permanece identificado pela sua origem e respeita a hierarquia de instruções. O delta produzido por atualizar ou remover uma entrada deve substituir sua versão anterior para o modelo, inclusive quando a baseline anterior estiver no histórico.
- Revert modifica histórico. As entradas representam o estado atual da configuração da sessão. Sessão nova ou filha começa vazia. A remoção de sessão segue a mesma política de retenção do restante do estado V2.

## Implementação

1. Reproduzir em fixture a montagem do request V2 e verificar qual endpoint e host de plugins serão usados no piloto. Comparar o porte com a origem e registrar o contrato de autoridade, persistência e retenção na ADR 0033 ou em ADR associada.
2. Adicionar armazenamento versionado no domínio de sessão. Usar migração aditiva, atualizações atômicas e integridade por Session ID. Cobrir banco existente, reinício durante atualização e limpeza de sessão conforme seu lifecycle.
3. Registrar a fonte tipada no contexto, com leitura consistente por turno. Integrar atualização incremental e reconstrução de baseline pelo caminho existente. Incluir versão da fonte no snapshot e tratar estado histórico sem entradas. Verificar o prefixo estável do request quando as entradas não mudam.
4. Ligar a API ao host e aos dois contextos de plugin. Exercitar um plugin de fixture pelas interfaces públicas, inclusive handles obsoletos e acesso indevido. Documentar identidade, escopo, limites e exemplos.

[Host V2](../../../../packages/core/src/plugin/host.ts) · [API Effect](../../../../packages/plugin/src/v2/effect/context.ts) · [API Promise](../../../../packages/plugin/src/v2/promise/context.ts) · [Época de contexto](../../../../packages/core/src/session/context-epoch.ts) · [Histórico](../../../../packages/core/src/session/history.ts)

## Verificação e recuperação

- Capturar o request real do runner antes e depois de `put`, alteração e `remove`. Repetir com a mesma sessão após compactação, revert e restart. Testar isolamento entre plugins e sessões, escrita concorrente, limite e ausência de mudança durante turno já montado.
- Contar entradas `session_input` e chamadas ao modelo em torno das escritas. As duas contagens permanecem iguais até uma entrada de sessão legítima. Exercitar a atualização incremental e confirmar que a instrução anterior perdeu vigência.
- Testes focados em `core` e nos consumidores de `plugin`, com regressões de `session-runner-context.test.ts`, `session-history.test.ts` e `session-compaction.test.ts`. Antes do piloto, exercitar desativação da integração e retorno à leitura anterior preservando entradas e histórico.

## Registro de execução

Pendente. Registrar plugin e endpoint do piloto, migração, autoridade, requests observados e procedimentos de desativação.
