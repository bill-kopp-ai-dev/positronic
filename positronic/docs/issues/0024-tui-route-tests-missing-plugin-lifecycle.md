# Issue 0024 — Testes de rota da TUI Positronic quebrados por stub incompleto de `TuiPluginApi`

| Campo | Valor |
| --- | --- |
| Status | **Aberta** — 9 falhas pré-existentes em `packages/tui`, causa única identificada |
| Severidade | Média — não há regressão de produto; a suíte não pode ser usada como sinal de verde e novos testes de rota nascem quebrados |
| Componentes | `packages/tui/src/feature-plugins/positronic/routes.tsx`; 7 arquivos de teste em `packages/tui/test/feature-plugins/positronic/`; `packages/plugin/src/tui.ts` (`TuiLifecycle`) |
| Origem | Commit `260cc0e7b4 feat(tui): add active project indicator`, que passou a construir `TuiPluginApi` dentro do plugin de rotas |
| Evidência | `bun test` em `packages/tui` → `706 pass`, `9 fail`; erro único `TypeError: undefined is not an object (evaluating 'api.lifecycle.signal')` em [routes.tsx:128](../../../packages/tui/src/feature-plugins/positronic/routes.tsx#L128) |
| Relação | [0023](./0023-f402-cancelled-by-input-drift-and-reboot.md) (independente), [ADR 0049](../decisions/0049-tui-project-indicator.md) (origem), [ADR 0050](../decisions/0050-slash-command-surface.md) (documentou a pendência) |

## TL;DR

O commit `260cc0e7b4` passou a construir o indicador de projeto dentro do
plugin de rotas. Isso faz o plugin depender de `api.lifecycle.signal`, campo
que passou a ser lido **durante o registro** — antes de qualquer comando ser
executado. Sete arquivos de teste constroem `TuiPluginApi` por coerção de
tipo (`as unknown as TuiPluginApi`) com stubs parciais; como o typecheck não
acessa `api.lifecycle`, os stubs compilam limpos e explodem em runtime.

## Diagnóstico

`registerProjectIndicator` é chamado em [routes.tsx:128](../../../packages/tui/src/feature-plugins/positronic/routes.tsx#L128),
dentro de `tui(api)`. Ele recebe `signal: api.lifecycle.signal` e registra
`api.lifecycle.onDispose(indicator.dispose)`. A leitura é eager:

```ts
const indicator = createProjectIndicator({
  request: (path, init) => api.request(path, init),
  signal: api.lifecycle.signal,          // <- launch
  ...
})
api.lifecycle.onDispose(indicator.dispose)
```

Antes do commit, `routes.tsx` não tocava em `lifecycle`, e os stubs
existentes bastavam. Nenhum dos sete testes foi atualizado junto.

### Arquivos afetados

Todos importam `../../src/feature-plugins/positronic/routes` e chamam
`plugin.tui(api, undefined, {})`:

| Arquivo | Testes que falham |
| --- | --- |
| [agent-harness-route.test.ts](../../../packages/tui/test/feature-plugins/positronic/agent-harness-route.test.ts) | 1 |
| [goals-route.test.ts](../../../packages/tui/test/feature-plugins/positronic/goals-route.test.ts) | 3 |
| [heartbeat-route.test.ts](../../../packages/tui/test/feature-plugins/positronic/heartbeat-route.test.ts) | 1 |
| [journal-route.test.tsx](../../../packages/tui/test/feature-plugins/positronic/journal-route.test.tsx) | 2 |
| [projects-route.test.ts](../../../packages/tui/test/feature-plugins/positronic/projects-route.test.ts) | 1 |
| [schedule-workshop.test.tsx](../../../packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx) | 1 |

O oitavo arquivo, [mcp-route.test.ts](../../../packages/tui/test/feature-plugins/positronic/mcp-route.test.ts),
já declara `lifecycle` e **passa** — é a referência do formato correto.

### Contrato real

```ts
// packages/plugin/src/tui.ts:525
export type TuiLifecycle = {
  readonly signal: AbortSignal
  onDispose: (fn: TuiDispose) => () => void
}
```

## Impacto

1. **A suíte não é sinal de verde.** `bun test` em `packages/tui` sai não-zero
   mesmo com o código correto, o que treina o operador a ignorar a falha.
2. **Testes novos já nascem quebrados.** Qualquer teste de rota escrito hoje
   copia um stub que não compila, mas explode — a armadilha se repete.
3. **Sem cobertura de regressão real.** As 9 falhas mascaram qualquer falha
   nova de registro de rota ou keybind.

Não há impacto em runtime: `TuiPluginApi` real sempre fornece `lifecycle`
([tui.ts:632](../../../packages/plugin/src/tui.ts#L632)), e o serviço está no ar
com 6/6 MCPs conectados. O defeito é exclusivamente de fixture.

## Solução proposta

Extrair um único construtor de stub em `test/feature-plugins/positronic/` e
convertê-lo em helper compartilhado, seguindo o padrão de
[journal-fixtures.ts](../../../packages/tui/test/feature-plugins/positronic/journal-fixtures.ts):

```ts
export function stubPluginApi(overrides?: Partial<Record<keyof TuiPluginApi, unknown>>) {
  const disposers: (() => void)[] = []
  return {
    api: {
      lifecycle: {
        signal: new AbortController().signal,
        onDispose: (fn: () => void) => {
          disposers.push(fn)
          return () => {}
        },
      },
      // ...demais defaults
      ...overrides,
    } as unknown as TuiPluginApi,
    disposers,
  }
}
```

Com `onDispose` coletando os descritores, os testes passam a poder afirmar
que `indicator.dispose` foi registrado — o que hoje **não é verificado por
nenhum teste**.

Adicionalmente, e independente do helper:

- **Proteger o contrato no tipo.** `TuiPluginApi.lifecycle` deve ser lido com
  encadeamento opcional apenas se o tipo permitir `undefined`; hoje é
  obrigatório, e o typecheck está correto. A defesa real é o helper.
- **Considerar um guard no build de teste.** Se o padrão se repetir, um
  `beforeEach` que faça `expect(api.lifecycle).toBeDefined()` não ajuda; o que
  ajuda é o helper único, porque o próximo teste copia o helper, não o stub.

### Escopo

Não inclui corrigir o keymap duplicado `positronic.projects.view.refresh`
em [bindings.ts:61-62](../../../packages/tui/src/feature-plugins/positronic/projects/bindings.ts#L61-L62)
— defeito distinto, pré-existente e sem relação com `lifecycle`.

## Critérios de aceitação

- [ ] `bun test` em `packages/tui` sai zero, com `9 fail` → `0 fail`.
- [ ] Os 7 arquivos importam o helper; nenhum declara `lifecycle` inline.
- [ ] `mcp-route.test.ts` passa a usar o mesmo helper.
- [ ] Ao menos um teste afirma que `indicator.dispose` foi registrado via
      `onDispose` — hoje essa linha nunca é exercitada.
- [ ] Nenhum arquivo de `src/` é alterado; a correção é só de fixture.
- [ ] `positronic-fork.py verify` continua com 26 patches.

## Riscos

Baixo. Helper novo em `test/` não toca código de produção. O único risco é
introduzir estado compartilhado entre testes — `_disposers` deve ser local à
instância, nunca um singleton de módulo.