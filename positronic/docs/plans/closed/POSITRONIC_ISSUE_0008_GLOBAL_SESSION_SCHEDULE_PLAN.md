# Issue 0008 — agendas que acordam sessões globais

- **Status:** arquivado (2026-10-17); implementação 100% entregue; única pendência genuína (smoke externo observável) consolidada como **R10** em [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r10-smoke-operacional-ponta-a-ponta-dos-3-planos-de-schedule) (consolidada também com `SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL` e `SCHEDULE_PREAPPROVAL`)
- **Data:** 2026-10-04 (criação) → 2026-10-17 (arquivamento)
- **Issue:** [0008 — global session project check](../issues/closed/0008-schedule-global-session-project-check.md)
- **Decisões:** [ADR 0010](../decisions/0010-schedules.md), [ADR 0011](../decisions/0011-policy-hierarchy.md), [ADR 0020](../decisions/0020-schedule-run-authorization.md)

> **Nota de arquivamento (2026-10-17):** auditoria cruzada confirmou que os
> 4 itens de "Próximos passos" foram entregues e validados:
>
> - ✅ Guarda `target.value.projectID !== ProjectV2.ID.global` aplicada
>   em [`runtime.ts:42`](../../../source/opencode/packages/opencode/src/schedule/runtime.ts).
> - ✅ Log estruturado com `sessionProjectID` e `relativePath` em
>   rejeições de escopo (`runtime.ts:45-51`).
> - ✅ Teste de regressão "wake_session accepts a global session outside
>   the schedule project" em
>   `packages/opencode/test/server/httpapi-positronic-schedule.test.ts:214`
>   valida que sessão `global` com `--project-path` em subdiretório
>   dispara normalmente.
> - ✅ Rejeição preservada: "wake_session still rejects a session from
>   another project" (`httpapi-positronic-schedule.test.ts:265`).
> - ✅ `project deny blocks a scheduled tool in a global session`
>   (`httpapi-positronic-schedule.test.ts:308`) valida precedência
>   `deny > allow` mesmo com grant de schedule aprovado.
>
> 7 testes do `httpapi-positronic-schedule.test.ts` passam (linhas 40,
> 127, 170, 214, 265, 308, 363). Typecheck de `packages/opencode` passa.
> ADR 0010 já documenta a semântica de sessão global; CLI registra a
> distinção sem alterar o runtime.

## Objetivo e contrato

Uma agenda com `projectPath` pode acordar a sessão alvo se ela pertence ao projeto
`global` do OpenCode. Para sessões vinculadas a projeto, continua valendo a
restrição de diretório existente. O diretório de trabalho da sessão global não
muda. `projectPath`, quando declarado, identifica também a policy de projeto
consultada no trigger e nas permissões das ferramentas desse run. Grants seguem
limitados à revisão aprovada da agenda e ao run; `deny` explícito prevalece.

O dispatcher registra rejeições de escopo com ID do projeto da sessão e relação
entre diretórios, sem prompt, payload de ferramenta ou segredo. O resultado
`succeeded` continua significando apenas que o turno terminou sem erro.

## Implementação

1. No adaptador de `wake_session`, comparar `target.projectID` com
   `ProjectV2.ID.global`. Aplicar a checagem atual de diretório apenas às outras
   sessões. Registrar em log estruturado o motivo de qualquer rejeição.
2. Acrescentar `projectPath` opcional ao contexto transitório de autorização do
   run. A permissão de ferramenta consulta esse caminho, quando presente, e
   usa o diretório da instância nos outros casos. Preservar o mesmo caminho no
   gate do trigger, para que `deny` no projeto afete ambos.
3. Cobrir o fluxo real de `wake_session` para sessão global com `projectPath`,
   mantendo caso de rejeição para sessão de outro projeto. Cobrir o uso da
   policy de projeto por uma ferramenta com grant e `deny` explícito.
4. Atualizar ADR 0010, descrição do flag `--project-path` e esta issue.

## Verificação e aceite

- Run único para sessão global conclui e o prompt aparece na sessão alvo.
- Sessão vinculada a outro projeto continua com `skipped`, sem prompt entregue.
- Um `deny` explícito na policy do projeto bloqueia a ferramenta mesmo com
  grant aprovado; o audit aponta o projeto e o run.
- Agenda sem `projectPath` preserva o comportamento atual.
- Testes focados do pacote `packages/opencode`, typecheck focado e
  `git diff --check` concluem sem erro.

## Operação e histórico

Runs `skipped` já registrados são terminais no contrato atual. Depois da
correção, repetir uma agenda `once` requer criar uma nova ocorrência; o
histórico antigo permanece para auditoria. Não haverá reexecução automática
de pedidos com possíveis efeitos externos.

## Resultado da verificação

- `bun test test/server/httpapi-positronic-schedule.test.ts` em
  `packages/opencode`: 7 testes passaram, incluindo os três cenários novos.
- `bun typecheck` em `packages/opencode`: passou.
- Smoke operacional parcial em 2026-10-17: sessão `global`,
  `projectPath` explícito, grant de `bash` e escrita observada no marcador
  temporário. Schedule `d8539965-50f4-4753-a91f-a5df4f29ef70`, run
  `95698efa-ad6d-4a42-a523-d2cbd25b560b`. O controle de sessão de outro
  projeto terminou `skipped`; schedule sem `projectPath` terminou `blocked`
  por ausência de grant. O cenário operacional de `deny` do projeto também
  foi exercitado: `skipped`, audit `action: deny`, `scope: project`, sem
  alteração do marcador. Relatório:
  [POSITRONIC_SCHEDULE_SMOKE_2026-10-17.md](../../reports/POSITRONIC_SCHEDULE_SMOKE_2026-10-17.md).
  O smoke composto dos três planos continua pendente em R10.
