# Remoção da criação e da edição de grants na TUI Schedule Workshop

- **Status:** arquivado (2026-10-17); implementação 100% entregue; smoke UX manual consolidado como **R10** em [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r10-smoke-operacional-ponta-a-ponta-dos-3-planos-de-schedule)
- **Data:** 2026-10-04 (criação) → 2026-10-17 (arquivamento)
- **Escopo:** TUI `packages/tui`, template do slash `/schedule-workshop` e testes associados
- **Namespace:** `experimental.positronic.schedule.*` (inalterado)
- **Plano pai:** [Schedule Workshop](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md)
- **Contratos vigentes:** [ADR 0010](../decisions/0010-schedules.md), [ADR 0011](../decisions/0011-policy-hierarchy.md) e [capability schedule](../../../../docs/reference/capabilities/schedule.md)

> **Nota de arquivamento (2026-10-17):** auditoria cruzada confirmou que
> SC0, SC1, SC2 e SC3 foram entregues:
>
> - **SC0:** `bindings.ts:22` não tem mais `n → create`; `browse.tsx`
>   removido "Press n"; `api.ts` sem `schedulesApi.create/.authorize`;
>   `types.ts` sem `CreateInput`; `actions.ts` removido
>   (sem `timingFor`/`collectGrants`/`createDraft` em `schedules/*.ts`).
> - **SC1:** `Mode = "...grants-view"` em
>   [`types.ts:45`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/types.ts);
>   `grants-view.tsx` implementado;
>   `bindings.ts:15-20` só tem `escape`/`ctrl+c`/`q` em
>   `grants-view`; `layout.tsx:105-120` (open/cancel) +
>   `layout.tsx:379-391` (Match).
> - **SC2:** footer atualizado (`bindings.ts:32` `a view stored grants`),
>   help/help-card sem `n create` (`layout.tsx:333` aponta para CLI),
>   empty state atualizado, template do slash `/schedule-workshop.txt`
>   cita `positronic schedule add` e `/schedule-add`.
> - **SC3:** 13 testes do `schedule-workshop.test.tsx` passam (80 expect):
>   inclui stored grants panel + loading/error, refetch ignora troca de
>   seleção, grants key sem seleção inerte, footer/help/help-card, retry
>   com confirmação quando `uncertain`.
>
> Smoke UX manual consolidado em **R10** (junto com `ISSUE_0008` e
> `SCHEDULE_PREAPPROVAL`) porque compartilham fixture-base.

## §0. Decisão e motivo

A aba **Schedules** da TUI `/schedule-workshop` oferece hoje `n` para criar uma schedule e `a` para editar grants. Ambos abrem uma sequência longa de prompts modais. A criação ainda sugere `notify_only` como trigger inicial, embora o [runtime](../../../source/opencode/packages/opencode/src/schedule/runtime.ts) só execute `wake_session`: `notify_only` e `run_skill` terminam com status `skipped` por falta de adaptador. O operador pode concluir o wizard acreditando que a automação será executada.

Remover as duas mutações da TUI. `n` deixa de existir; `a` passa a abrir um painel de leitura dos grants salvos e a indicar o comando de edição no CLI. O CLI `positronic schedule add`, o slash conversacional `/schedule-add`, a capability de criação e o HTTP `POST /experimental/positronic/schedule` continuam disponíveis. O CLI `positronic schedule authorize` e o HTTP `PUT /experimental/positronic/schedule/:name/authorization` também continuam disponíveis. Esta mudança não implementa adaptadores de runtime nem altera schedules persistidas.

O painel deve chamar os itens de **grants salvos**, sem afirmar que estão ativos: o runtime só os aplica quando o fingerprint de autorização corresponde à revisão atual da schedule. Ver [authorization.ts](../../../source/opencode/packages/positronic-schedule/src/authorization.ts) e [store.ts](../../../source/opencode/packages/positronic-schedule/src/store.ts).

## §1. Baseline verificada

| Arquivo | Estado atual | Trabalho |
|---|---|---|
| [layout.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx) | `create()` usa `createDraft`, `sessionID()`, `timingFor()`, `editSchedulePrompt()` e `collectGrants()`; `authorize()` também usa `collectGrants()`; `filterList()` e `retryBlocked()` usam `ask()` e o modo `dialog`. | Remover só os fluxos de criação/autorização e auxiliares que ficarem sem uso. Preservar filtro, retry, edição, pausa, retomada e exclusão. |
| [bindings.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/bindings.ts) | `n → create`, `a → authorize`; `dialog` e `edit` desativam bindings; delete e help têm bindings próprios. | Remover `n`; trocar `a → grants`; acrescentar bindings exclusivos do painel. |
| [types.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/types.ts) e [api.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/api.ts) | `CreateInput` é usado tanto no layout quanto em `schedulesApi.create`. `schedulesApi.authorize` também existe. | Remover os dois métodos de mutação do **cliente da TUI**; então remover `CreateInput`. Manter os métodos de leitura e as demais mutações do cliente. Isto não remove endpoints HTTP. |
| [actions.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/actions.ts) | `timingFor()` só é usado pelo wizard de criação e por seu teste. | Remover o módulo e seu teste após remover o wizard. |
| [confirm.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/confirm.tsx) e [edit.ts](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/edit.ts) | `ask()` continua em filtro e retry; o editor continua em `edit()`. | Preservar ambos. |
| [browse.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/browse.tsx) | Empty state instrui a pressionar `n`. | Apontar para um comando de criação válido. |
| [schedule-workshop.txt](../../../source/opencode/packages/opencode/src/command/template/positronic/schedule-workshop.txt) | Orienta abrir a TUI e cita `/schedule-add` para mutações do agente. | Esclarecer que a criação na TUI foi removida e citar CLI e `/schedule-add`. |
| [schedule-workshop.test.tsx](../../../source/opencode/packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx) | Testa `a → authorize`, `timingFor()` e o método `schedulesApi.authorize`. | Atualizar testes conforme as remoções; preservar a cobertura de `retry` e dos modos existentes. |

O baseline foi conferido em 2026-10-04. Evitar números de linha como instrução de implementação, pois mudam durante o refactor.

## §2. Contrato após a mudança

### §2.1 Superfícies

| Superfície | Comportamento |
|---|---|
| TUI, aba Schedules | `n` sem binding nem action; `a` abre painel de grants salvos, sem input e sem mutação. Editar prompt (`e`), pausar (`p`), retomar (`r`), retry (`Shift+R`) e excluir (`x`) permanecem. |
| TUI, aba Heartbeats | Sem mudança. Seus bindings e modos próprios continuam funcionando. |
| Slash `/schedule-workshop` | Continua apenas orientando a abrir a TUI; seu texto cita `/schedule-add` para criação pelo agente e `positronic schedule add` para criação no terminal. |
| Slash `/schedule-add` | Continua criando pela capability `experimental.positronic.schedule.create`. Não depende do CLI nem da action `n`. |
| CLI | `positronic schedule add` e `positronic schedule authorize` permanecem. `--approve-automation` só é exigido quando `--grant` é passado. `--revoke` é uma operação separada. |
| HTTP e runtime | Endpoints e adaptadores permanecem. Apenas `wake_session` tem adaptador de execução no runtime atual. |

Os comandos abaixo são modelos de sintaxe. Substituir os campos entre `<...>` por valores reais (sem digitar os sinais `<` e `>`), fornecer uma sessão existente e revisar o escopo antes de criar uma schedule executável:

```text
positronic schedule add <name> --interval=60 --trigger=wake_session --session=<session-id> --prompt='Revisar pendências'
positronic schedule authorize <name> --grant permission=pattern --approve-automation
positronic schedule authorize <name> --revoke
```

`--interval` recebe **segundos** no CLI; o campo `intervalMs` da API usa milissegundos. Não usar `notify_only` em exemplos de verificação de execução, pois seu run será registrado como `skipped`.

### §2.2 Máquina de estados e painel de grants

Adicionar `"grants-view"` ao tipo `Mode`. Preservar `"dialog"`: `filterList()` e `retryBlocked()` ainda o usam enquanto o `DialogPrompt` ocupa o foco. `scheduleBindings("dialog", ...)` deve continuar retornando `[]`.

`scheduleBindings("grants-view", "schedules")` retorna somente `escape,ctrl+c,q → cancelGrantsView`. Este branch deve ficar antes do branch genérico de browse. `openGrantsView()` exige uma schedule selecionada e ausência de mutação pendente; sem seleção, `a` não abre um painel vazio. `cancelGrantsView()` volta a `browse`. Enquanto o painel estiver aberto, ignorar clique de seleção na lista ou fechá-lo antes de trocar a seleção, para que nome e grants não se refiram a schedules diferentes.

Criar `grants-view.tsx` como painel inline de leitura, seguindo o padrão visual de [confirm-delete.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/confirm-delete.tsx), com largura adaptável ao terminal. Conteúdo:

1. Nome da schedule e título **Stored grants**.
2. Lista `permission → pattern`, ou **No grants stored.** quando vazia.
3. Aviso breve: grants salvos só autorizam runs quando a revisão da schedule ainda corresponde à aprovação; o painel não calcula nem promete esse estado. Uma mudança manual na definição pode invalidá-los.
4. Comandos de CLI para aprovar/substituir a lista e para revogar. Quebrar as linhas longas para caber no painel; `--grant` é repetível e `--revoke` não pode ser combinado com grants.
5. Indicação `Esc / Ctrl+C / q close`.

Reusar o resource `read` de `layout.tsx`, que já faz `GET` da schedule selecionada. Ao abrir o painel, chamar `refetchRead()` para mostrar o estado atual. Renderizar nesta ordem: carregamento; erro de leitura; resposta cujo `read().schedule.name` corresponde ao nome selecionado; grants ou estado vazio. Não exibir grants da resposta anterior durante uma troca de seleção. Uma falha de leitura deve mostrar o erro e manter o painel fechável; nunca converter erro em “No grants stored”. `Frame.status` pode dizer `Viewing grants for <name>` depois da leitura, mas não “Approved” sem validação do fingerprint.

### §2.3 Textos e navegação

- Empty state: diferenciar lista vazia de filtro sem resultados, se o componente receber essa informação; em ambos os casos apontar para `positronic schedule add <name> ...`. Não manter `Press n`.
- Footer de Schedules em browse: remover `n create` e indicar `a stored grants`. Footer em `grants-view`: apenas `esc/ctrl+c/q close`. Manter o footer de confirmação de delete. No help, remover `n create` e descrever `a view stored grants`.
- `Frame.keymap` e `Frame.status` devem respeitar primeiro os modos de painel (`confirm-delete`, `grants-view`, `help`), depois a aba. A aba Heartbeats não deve herdar o footer do painel de grants.
- O template `/schedule-workshop` deve dizer que a **TUI** não cria schedules. Preservar a orientação atual de palette/keybind e a observação de que o slash não navega diretamente à rota TUI.

## §3. Implementação incremental

### SC0 — Remover o wizard e limpar código sem uso

1. Em `layout.tsx`, remover `create()`, `authorize()`, `collectGrants()`, `createDraft`, `sessionID()` e as actions `create` e `authorize`. Remover apenas imports que ficarem sem uso. `ask()`, `editSchedulePrompt()` e os estados `dialog`/`edit` permanecem.
2. Em `api.ts`, remover `schedulesApi.create` e `schedulesApi.authorize`; são métodos locais da TUI. Em `types.ts`, remover `CreateInput` depois de eliminar essas referências. Remover `actions.ts` quando `timingFor()` deixar de ser usado.
3. Em `bindings.ts`, remover `n`. Em `browse.tsx`, remover a instrução `Press n`.

### SC1 — Acrescentar leitura de grants

1. Adicionar `grants-view` ao `Mode` e criar `grants-view.tsx` conforme §2.2.
2. Em `layout.tsx`, adicionar `openGrantsView`/`cancelGrantsView`, action `grants`, tratamento de seleção enquanto o painel estiver aberto e `<Match>` específico antes do detail normal. O painel só pode receber dados da schedule cujo nome coincide com a seleção atual.
3. Em `bindings.ts`, mapear `a → grants` só no browse da aba Schedules e mapear as teclas de fechamento no novo modo. Preservar `dialog`, `edit`, `help` e `confirm-delete`.

### SC2 — Alinhar textos

Atualizar footer, status, help, empty state e template do slash conforme §2.3. Manter explícito que a leitura na TUI não altera grants.

### SC3 — Cobertura e revisão

1. Atualizar o teste de bindings: `n` ausente; `a → grants`; `grants-view` só fecha; `dialog` e `edit` sem bindings; heartbeat sem actions de schedule; `confirm-delete` preservado.
2. Remover os testes exclusivos de `timingFor()` e `schedulesApi.authorize` junto com os métodos removidos. Preservar o teste de `schedulesApi.retry` e seu `confirmPossibleDuplicate`.
3. Adicionar testes de render do painel com grants, sem grants, carregamento/erro e tentativa de trocar a seleção por clique enquanto o painel está aberto; em cada caso garantir ausência de `PUT .../authorization`. Testar que `a` sem seleção não abre o painel e que `Esc` volta a browse.
4. Rodar `bun typecheck` em `source/opencode/packages/tui` e `source/opencode/packages/opencode` (o template do slash mudou neste último). Rodar o teste focado em `packages/tui`; se o template tiver teste próprio, executar esse teste no package correspondente. Os packages `positronic-schedule` e `positronic-heartbeat` não são alterados por este plano.
5. Smoke manual pendente em ambiente de desenvolvimento com dados descartáveis: TUI sem `n`, `a` read-only, fechamento por `Esc`/`Ctrl+C`/`q`, filtro `/`, retry `Shift+R` com confirmação quando `uncertain`, delete e edição ainda acessíveis. Verificar `/schedule-add` e o CLI com entrada válida separadamente, sem assumir que `notify_only` executa. Os testes automatizados do painel e os typechecks foram executados durante a implementação.

Os testes foram executados de dentro do package, sem rodar testes da raiz do submódulo. A implementação não inclui commit, push nem atualização do gitlink do superprojeto. Antes de publicar, revisar o diff e os SHAs do submódulo.

## §4. Critérios de aceite

- [x] A TUI não registra nem mostra a action de criação `n`, nem oferece edição de grants em `a`.
- [x] O cliente da TUI não contém `schedulesApi.create`/`authorize`; `CreateInput`, `timingFor()` e auxiliares exclusivos do wizard foram removidos. HTTP, CLI, capability e slash `/schedule-add` seguem disponíveis.
- [x] `a` sem seleção é inofensivo; com seleção, mostra somente grants da mesma schedule e indica que a aprovação pode estar desatualizada.
- [x] Painel mostra carregamento e erro com clareza, não confunde erro com lista vazia e fecha por `Esc`, `Ctrl+C` ou `q`.
- [x] Footer, help, empty state e slash apontam para vias reais de criação e edição.
- [x] Filtro e retry continuam usando `dialog`; edição, pausa, retomada, exclusão e Heartbeats não regridem.
- [x] Teste focado e typecheck dos packages alterados passam.
- [ ] Smoke manual confirma os fluxos operacionais acima. → **delegado para [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r10-smoke-operacional-ponta-a-ponta-dos-3-planos-de-schedule) item R10.**

## §5. Riscos e limites

| Risco | Tratamento |
|---|---|
| Operador acostumado a `n` perde o atalho | Empty state, help e slash mostram `positronic schedule add`; `/schedule-add` continua disponível ao agente. |
| Lista de grants é tomada como autorização vigente | Painel usa “Stored grants”, explica o fingerprint e evita o rótulo “approved”. Uma auditoria completa do estado de autorização exigiria lógica compartilhada ou status do servidor, fora deste refactor. |
| Resource de detalhe mostra dados de outra seleção ou dados antigos | Refetch ao abrir, conferir nome da resposta e impedir troca de seleção durante o painel. |
| Runtime ainda marca `notify_only`/`run_skill` como `skipped` | Documentar claramente; criar adaptadores fica para trabalho separado. |
| CLI e `/schedule-add` ainda aceitam triggers sem adaptador | A remoção elimina o default enganoso da TUI, mas não resolve essa limitação nas outras superfícies. Não afirmar que uma schedule com esses triggers executará até existir adaptador. |
| Atalhos modais capturam teclas indevidas | Manter `dialog`/`edit` sem bindings e limitar `grants-view` às teclas de fechamento. |

## §6. Referências

- [Plano pai do Schedule Workshop](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md)
- [Plano de preapproval](./POSITRONIC_CAPABILITY_SCHEDULE_PREAPPROVAL_PLAN.md)
- [ADR 0010 — Schedules](../decisions/0010-schedules.md)
- [ADR 0011 — Policy hierarchy](../decisions/0011-policy-hierarchy.md)
- [Capability schedule](../../../../docs/reference/capabilities/schedule.md)
