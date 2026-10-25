# Issue 0024 — Testes de rota da TUI Positronic quebrados por stub incompleto de `TuiPluginApi`

> **Arquivada em 2026-10-25:** correção de fixture concluída em 22/10;
> propostas e resultados abaixo são históricos. Sua cobertura é base reutilizável
> do [plano consolidado](../../plans/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md),
> sem nova atividade de implementação desta issue.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-10-22** — fixture compartilhada; `718 pass`, `1 skip`, `0 fail` em `packages/tui` |
| Severidade | Média — não há regressão de produto; a suíte não pode ser usada como sinal de verde e novos testes de rota nascem quebrados |
| Componentes | `packages/tui/src/feature-plugins/positronic/routes.tsx`; 7 arquivos de teste em `packages/tui/test/feature-plugins/positronic/`; `packages/plugin/src/tui.ts` (`TuiLifecycle`) |
| Origem | Commit `260cc0e7b4 feat(tui): add active project indicator`, que passou a construir `TuiPluginApi` dentro do plugin de rotas |
| Evidência | `bun test` em `packages/tui` → `706 pass`, `9 fail`; erro único `TypeError: undefined is not an object (evaluating 'api.lifecycle.signal')` em [routes.tsx:128](../../../../packages/tui/src/feature-plugins/positronic/routes.tsx#L128) |
| Relação | [0023](0023-f402-cancelled-by-input-drift-and-reboot.md) (independente), [ADR 0049](../../decisions/0049-tui-project-indicator.md) (origem), [ADR 0050](../../decisions/0050-slash-command-surface.md) (documentou a pendência) |

## TL;DR

O commit `260cc0e7b4` passou a construir o indicador de projeto dentro do
plugin de rotas. Isso faz o plugin depender de `api.lifecycle.signal`, campo
que passou a ser lido **durante o registro** — antes de qualquer comando ser
executado. Seis arquivos de teste construíam `TuiPluginApi` por coerção de
tipo (`as unknown as TuiPluginApi`) com stubs parciais sem lifecycle;
a coerção ocultava a ausência do campo obrigatório e os testes falhavam em
runtime. Os seis arquivos e a referência MCP agora usam o mesmo helper.

## Diagnóstico

`registerProjectIndicator` é chamado em [routes.tsx:128](../../../../packages/tui/src/feature-plugins/positronic/routes.tsx#L128),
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
existentes bastavam. Os seis arquivos abaixo somavam nove testes com falha.

### Arquivos afetados

Todos importam `../../src/feature-plugins/positronic/routes` e chamam
`plugin.tui(api, undefined, {})`:

| Arquivo | Testes que falham |
| --- | --- |
| [agent-harness-route.test.ts](../../../../packages/tui/test/feature-plugins/positronic/agent-harness-route.test.ts) | 1 |
| [goals-route.test.ts](../../../../packages/tui/test/feature-plugins/positronic/goals-route.test.ts) | 3 |
| [heartbeat-route.test.ts](../../../../packages/tui/test/feature-plugins/positronic/heartbeat-route.test.ts) | 1 |
| [journal-route.test.tsx](../../../../packages/tui/test/feature-plugins/positronic/journal-route.test.tsx) | 2 |
| [projects-route.test.ts](../../../../packages/tui/test/feature-plugins/positronic/projects-route.test.ts) | 1 |
| [schedule-workshop.test.tsx](../../../../packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx) | 1 |

O sétimo arquivo, [mcp-route.test.ts](../../../../packages/tui/test/feature-plugins/positronic/mcp-route.test.ts),
já declarava `lifecycle` e passava. Também foi migrado para o helper.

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
   copia um stub que compila, mas explode — a armadilha se repete.
3. **Sem cobertura de regressão real.** As 9 falhas mascaram qualquer falha
   nova de registro de rota ou keybind.

Não há impacto em runtime: `TuiPluginApi` real sempre fornece `lifecycle`
([tui.ts:632](../../../../packages/plugin/src/tui.ts#L632)), e o serviço está no ar
com 6/6 MCPs conectados. O defeito é exclusivamente de fixture.

## Solução proposta

Extrair um único construtor de stub em `test/feature-plugins/positronic/` e
convertê-lo em helper compartilhado, seguindo o padrão de
[journal-fixtures.ts](../../../../packages/tui/test/feature-plugins/positronic/journal-fixtures.ts):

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
em [bindings.ts:61-62](../../../../packages/tui/src/feature-plugins/positronic/projects/bindings.ts#L61-L62)
— defeito distinto, pré-existente e sem relação com `lifecycle`.

## Critérios de aceitação

- [x] `bun test` em `packages/tui` sai zero, com `9 fail` → `0 fail`.
- [x] Os 7 arquivos importam o helper; nenhum declara `lifecycle` inline.
- [x] `mcp-route.test.ts` passa a usar o mesmo helper.
- [x] Ao menos um teste afirma que `indicator.dispose` foi registrado via
      `onDispose` e que sua execução cancela a requisição do indicador.
- [x] Nenhum arquivo de `src/` é alterado; a correção é só de fixture.
- [x] `positronic-fork.py verify` continua com 26 patches.

## Resolução e validação — 2026-10-22

O helper [plugin-api-fixtures.ts](../../../../packages/tui/test/feature-plugins/positronic/plugin-api-fixtures.ts)
fornece `lifecycle` tipado pelo contrato público, `slots`, `request` com
`Response.json({ projects: [] })` e defaults de registro. Os overrides não
substituem o lifecycle. Cada instância possui seu próprio controller e lista
de callbacks; `await using` aborta o lifecycle e aguarda os descartes no fim
do teste. Os Harnesses de Journal completam a mesma instância com a UI e o
keymap reais, e seu teste HTTP inclui o GET inicial do indicador.

Os três testes em [plugin-api-fixtures.test.ts](../../../../packages/tui/test/feature-plugins/positronic/plugin-api-fixtures.test.ts)
cobrem o callback registrado pelo plugin real, seu cancelamento de uma
requisição em andamento sem abortar o lifecycle, isolamento entre instâncias,
remoção de callbacks e descarte assíncrono executado uma única vez.

| Verificação | Resultado |
| --- | --- |
| Reprodução antes da correção, sete arquivos de rota | `15 pass`, `9 fail` — ausência de `api.lifecycle.signal` |
| Sete arquivos de rota + regressão da fixture | `27 pass`, `0 fail` |
| `bun test` em `packages/tui`, Bun 1.4.2 | `718 pass`, `1 skip`, `0 fail`; 719 testes, 106 arquivos, 93 snapshots |
| `bun typecheck` em `packages/tui` | Exit code 0 |
| `python3 positronic/scripts/positronic-fork.py catalog` | 26 patches; alteração na família `tui-capabilities` |
| `python3 positronic/scripts/positronic-fork.py verify` | Exit code 0; 26 patches, ADR/testes, fontes e fronteiras verificados |

O teste ignorado é `DiffViewerFileTree > renders sorted hierarchical file rows`.
A [ADR 0040](../../decisions/0040-tui-capabilities.md) registra o contrato da
fixture e a cobertura da família. A correção não exige build ou instalação
nativa, pois modifica somente testes e metadados/documentação de auditoria.

## Riscos

Baixo. Helper novo em `test/` não toca código de produção. O único risco é
introduzir estado compartilhado entre testes — `_disposers` deve ser local à
instância, nunca um singleton de módulo.
