# Smoke operacional de schedules — 2026-10-17

## Revisões e ambiente

- Superproject antes deste relatório: `72f85f28955c81ef55a17433ecc6f9d2958046ec`.
- Submódulo `source/opencode`: `c6f802eb51b8e28e344d9d76eaaa68f365eef89f`.
- Servidor real `opencode serve`, HOME/config/state isolados em `/tmp/positronic-r10-20261017`.
- Provider: mock local OpenAI-compatible determinístico. Nenhum provider remoto, credencial ou custo externo.
- Ferramenta: `bash` real do host; efeito observado em `marker.txt` dentro da fixture temporária.
- Sessões globais com schedules vinculados por `projectPath` explícito, salvo o controle sem `projectPath`.
- A revisão acima é a base dos fontes usados no smoke; há alterações locais
  não commitadas no submódulo e neste relatório.

## Observações operacionais

| Cenário | Evidência | Resultado |
|---|---|---|
| Sessão `global` + `projectPath` + ferramenta real | Schedule `d8539965-50f4-4753-a91f-a5df4f29ef70`, run `95698efa-ad6d-4a42-a523-d2cbd25b560b`; `bash` autorizado e marcador escrito | Passou; `succeeded` acompanhado de efeito externo |
| Schedule sem grants | `r10-recurring`, run `858db825-730e-48d8-bd7d-1885be9a6193` | `blocked`, `grants-absent` |
| Reaprovação e retry de bloqueado | Mesmo run `858db825-730e-48d8-bd7d-1885be9a6193`, tentativa 2 | `succeeded`; identidade preservada e marcador observado |
| Editar prompt e próxima ocorrência | `r10-recurring`, run `b1b9af74-9d74-4c56-986a-843b68bca40d` | Edição confirmou `invalidate r10-recurring`; aprovação ficou `approval-stale`; ocorrência bloqueou com esse motivo |
| Outra sessão de projeto | `r10-other-project` | `skipped` porque a sessão alvo pertencia a outro projeto |
| Schedule global sem `projectPath` | `r10-no-project-path` | `blocked`, `grants-absent` |
| `deny` do projeto sobre grant | Policy deny foi gravada antes do restart do servidor; schedule `fe23bd00-a432-4ba0-b0ff-c3d72759cc8c`, run `fe41ad31-1426-40f8-9d33-85ecafb5fbce` | Passou: `skipped`, `tool permission bash was denied`; audit `action: deny`, `scope: project`; marcador não mudou |
| TUI `a`, edição e exclusão | `/schedule-workshop`: `a` abriu grants salvos somente para leitura; edição com `invalidate r10-probe` mostrou `approval-stale`; `x` exigiu `delete r10-probe` e removeu a definição mantendo o histórico | Passaram nessa schedule descartável |
| Retry `Shift+R` no TUI | Schedule global sem `projectPath` `aec5a0c9-f1d7-4291-a84d-0d6f0e54e7b0`, run `86177a93-7976-4a46-a4a2-e79d86bdcece` | Passou pela TUI; mesma identidade, tentativa 2 `succeeded`; marcador chegou a 3 linhas |
| Efeito seguido por falha e resultado incerto | `r10-uncertain-fixed`, schedule `622dfc69-a605-4216-bafc-6481097fc0be`, run `231095ab-fb48-4359-9491-e624d9a54155` | Após o `bash` autorizado escrever o marcador, falha do provider levou a `uncertain`; retry HTTP com `confirmPossibleDuplicate: true` preservou o run, chegou à tentativa 2 e terminou `succeeded`. Marcador permaneceu em 2 linhas |
| Confirmação de possível duplicidade na TUI | Schedule `r10-uncertain-tui` `789fa47a-d424-4127-9e43-32a2a637aebe`, run `0101449f-9713-4c06-849a-df3e1d0b857d` | Passou: TUI mostrou o diálogo, aceitou `retry-possible-duplicate`, preservou o runID e concluiu tentativa 2 como `succeeded`; marcador permaneceu em 4 linhas |
| Pattern diferente do grant | Antes da correção, run `c87a04f6-6cf7-4ac2-852d-ed084172fc53` terminou `succeeded`, audit mostrou `scope: inherited`, e o marcador cresceu apesar do grant para outro comando. Depois da correção, run `85bce644-12eb-4e7d-a500-1a4718427861` | A reprodução inicial revelou allow herdado do agente; após a correção, o run bloqueou (`tool permission bash was not preapproved`), audit `action: ask`, `scope: schedule`, marcador inalterado |
| Chamada manual na mesma sessão depois de grants de schedule | Sessão global `ses_eb4c91143ffeYpx2e7kPXZlhwX`; marcador foi de 6 para 7 linhas; audit da chamada sem `scheduleID`/`scheduleRunID` | O turno manual foi autorizado por `scope: inherited`, sem contexto de schedule. Isso comprova que não usou o grant da agenda, mas a policy própria da sessão já permitia Bash; não comprova bloqueio manual sob policy restritiva |

No audit isolado, os eventos filtrados das execuções registram
`permission`, `pattern`, `action`, `scope`, `scheduleID`, `scheduleRunID` e
IDs de sessão/call. O trecho de `bash` não inclui prompt, e-mail ou credenciais.
O registro `deny` e o `ask` de pattern incompatível foram verificados com seus
IDs. Os campos de prompt, e-mail e credencial não aparecem nesses eventos.

## Diagnóstico da suíte HTTP combinada

Comandos executados em `source/opencode/packages/opencode`:

```text
bun test test/server/httpapi-positronic-harness.test.ts test/server/httpapi-positronic-schedule.test.ts test/journal-bridge-g2.test.ts test/cli/error.test.ts
  24 pass, 2 fail, 175 expect

bun test --max-concurrency=1 test/server/httpapi-positronic-harness.test.ts test/server/httpapi-positronic-schedule.test.ts test/journal-bridge-g2.test.ts test/cli/error.test.ts
  24 pass, 2 fail, 175 expect

bun test --max-concurrency=1 test/journal-bridge-g2.test.ts test/server/httpapi-positronic-schedule.test.ts
  10 pass, 2 fail, 81 expect

bun test --max-concurrency=1 test/server/httpapi-positronic-schedule.test.ts
  7 pass, 0 fail, 55 expect

bun test test/server/httpapi-positronic-harness.test.ts test/server/httpapi-positronic-schedule.test.ts test/journal-bridge-g2.test.ts test/cli/error.test.ts
  26 pass, 0 fail, 177 expect

bun test --max-concurrency=1 test/server/httpapi-positronic-harness.test.ts test/server/httpapi-positronic-schedule.test.ts test/journal-bridge-g2.test.ts test/cli/error.test.ts
  26 pass, 0 fail, 177 expect
```

As duas falhas históricas foram resolvidas; o mesmo comando combinado passou
com e sem `--max-concurrency=1`.

Diagnóstico no código: `packages/positronic-policy-hierarchy/src/service.ts`
exportava `layer` já construído por `makeLayer(Paths.resolvePositronicPaths())`.
`journal-bridge-g2.test.ts` importa `Policy` no topo; o teste HTTP de schedule
só depois troca `process.env.POSITRONIC_HOME`. A camada singleton retinha o
path anterior. `layer` agora resolve os paths ao ser construído, depois da
configuração do teste. Também se descobriu no smoke que um allow herdado do
agente podia autorizar um pattern fora dos grants da schedule. Em contexto de
schedule, a hierarquia agora ignora allows herdados/de sessão, mantém seus
denies e exige grant correspondente ou allow persistido de policy. Trigger
`schedule.trigger.*` conserva o contrato de trust full.

Verificação do package `packages/positronic-schedule`:

```text
bun test test/
34 pass, 0 fail, 106 expect
```

Verificação do package `packages/positronic-policy-hierarchy`:

```text
bun test test/
10 pass, 0 fail, 21 expect
```

## Pendências para fechar R10

- Executar os seis cenários encadeados em uma única agenda A/B, sob
  `trust: minimal`, incluindo uma chamada manual cuja policy própria não
  autorize a ferramenta, e revisar a auditoria final sanitizada antes de
  marcar R10 concluído. A chamada manual observada usou `scope: inherited`
  por permissão própria da sessão; não herdou `scheduleID`/`scheduleRunID`.
