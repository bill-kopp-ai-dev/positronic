# Plano 9 — Restaurar o primeiro turno da TUI nativa

**Correção implantada e confirmada.** Ao enviar o primeiro prompt pela Home, a resposta
deve aparecer em streaming na mesma TUI. A candidata perdeu a sessão do
store ao reaplicar a lista em cache depois da hidratação. A contraprova
preservou a sessão ao registrar sua revisão na hidratação.
[Issue 0042](../issues/0042-native-tui-first-chat-turn-does-not-render-after-event-stream-rework.md) ·
[Diagnóstico e evidências no Plano 3](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#diagnóstico-da-issue-0042)

## 1. Corrigir a sincronização

- [x] Em `sync.session.sync()`, registrar a revisão da sessão quando a
  hidratação por ID inserir a entrada no store. Reusar `markSessionChanged`
  e a comparação de revisões em `applySessionList()` para que uma lista
  anterior preserve a entrada mesmo se o título chegar depois. Manter a
  precedência de eventos mais recentes e o comportamento de remoção,
  filtros e workspace. Preservar os limites SSE de `377db37e5e`.
  [Store da TUI](../../../packages/tui/src/context/sync.tsx#L1068)
- [x] Registrar a regra na ADR 0040, regenerar o catálogo com
  `python3 positronic/scripts/positronic-fork.py catalog` e rodar
  `bun run check:arch`. [ADR 0040](../decisions/0040-tui-capabilities.md)

## 2. Confirmar a correção

- [x] Incluir um caso determinístico na suíte de sincronização existente.
  Preencher o cache com uma lista vazia, hidratar a sessão por ID e chamar
  `sync.session.load()` antes de qualquer evento de título. Confirmar que
  `sync.session.get(id)` mantém a sessão. Em `packages/tui`, rodar
  `bun test test/cli/cmd/tui/sync.test.tsx` e `bun typecheck`.
  [Suíte de sincronização](../../../packages/tui/test/cli/cmd/tui/sync.test.tsx)
- [x] Gerar uma build nativa isolada com o Bun pinado pelo script de build
  e rodar uma vez `python3 positronic/tests/native-tui-chat-fixture.py --release <diretório>`
  com provedor simulado. Exigir saída 0 e os marcadores parcial e final de
  Alpha na primeira TUI, antes da reabertura. Reusar o diagnóstico já
  registrado. [Fixture de chat](../../tests/native-tui-chat-fixture.py)

## 3. Registrar e entregar

- [x] Registrar neste plano o commit ou a identidade da build e os
  resultados dos checks. A confirmação em fixture conclui a correção no
  checkout. Quando houver autorização para instalar, seguir o Plano 3 e
  confirmar versão, serviço, health, readiness MCP e um primeiro turno
  curto em uma TUI nova. [Procedimento de release nativa](./03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#6-executar-a-transição-autorizada-e-documentar-operação)

### Resultado

- A suíte de sincronização passou com 10 testes. `bun typecheck` em
  `packages/tui` e `bun run check:arch` também passaram.
- Build de desenvolvimento `0.1.0-native.da8926f63d13.dirty.d85cffbb5d76`,
  gerada com Bun 1.4.2. SHA-256 do executável
  `0a3c8ae00ef961fec5d6fe1783c2b50b8747a1c79009976796c53fe0ff84a871`.
  Registro em `/tmp/positronic-issue0042-20261122T020902Z/release/build.json`.
- O fixture saiu com código 0 e registrou `qualified`, sem falhas. A primeira
  TUI exibiu `alpha-chunk-b8c0049f0a12d061` antes de o provedor simulado liberar
  o restante e exibiu `alpha-final-b8c0049f0a12d061` antes da reabertura.
  Evidência em `/tmp/positronic-native-tui-chat-h13jnrvq/result.json`.

### Implantação local

- Release nativa `0.1.0-native.8302bcd1704c.34eae2253b1c`, construída com
  Bun 1.4.2 a partir do commit isolado `8302bcd1704c25970198ef7b2ce6da5f50f5366c`.
  Pacote `9ce35b77de93577ab90e5edb374c57d7ba7411939d8606cd71cb3d60579520c5`.
  Backup do instalador em `/home/bill/.local/state/positronic/backups/native-rofs0fcl`.
- Antes da troca, o servidor anterior voltou a responder após o start com
  o executor disponível. As APIs de sessão legada e V2 não indicaram trabalho
  ativo. A nova release iniciou no mesmo HOME, com o mesmo banco e opt-in
  do Journal. Versão do launcher e health conferem. Quatro MCPs ficaram
  prontos, com `notes` e `khan-calendar` em `not-started`, como antes.
- Uma TUI nova, aberta pelo launcher instalado, exibiu a resposta
  `I42OKbb4f2f2c` no primeiro turno com Kimi For Coding. O texto foi
  confirmado no evento durável e na tela reconstruída a partir do registro
  da PTY em `/tmp/positronic-0042-deploy.4Lt0yW/smoke.ansi`.
- Bill confirmou a correção no terminal. A captura local de 2026-11-21
  às 23:17:17 mostra o prompt `ping`, a resposta `pong ✅` e quatro
  MCPs conectados.
- A recusa de conexão após boot ocorreu porque o preflight do servidor falhou
  antes de abrir o listener. A ordem de prontidão do executor continua em
  investigação no Plano 3.
