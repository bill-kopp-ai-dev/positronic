# Schedule: automações pré-aprovadas e recuperação de bloqueios

- **Status:** arquivado (2026-10-17); 5 épicos 100% entregues; smoke operacional consolidado como **R10** em [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r10-smoke-operacional-ponta-a-ponta-dos-3-planos-de-schedule) (consolidada também com `ISSUE_0008_GLOBAL_SESSION_SCHEDULE` e `SCHEDULE_WORKSHOP_TUI_CREATE_REMOVAL`)
- **Data:** 2026-10-04 (criação) → 2026-10-17 (arquivamento)
- **Capability:** `experimental.positronic.schedule.*` e autorizações de tools
- **Decisões relacionadas:** [ADR 0010 — Schedules](../decisions/0010-schedules.md), [ADR 0011 — Policy Hierarchy](../decisions/0011-policy-hierarchy.md), [ADR 0006 — Permissive Default](../decisions/0006-permissive-default.md)
- **Modelo aprovado:** [ADR 0020 — Schedule run authorization](../decisions/0020-schedule-run-authorization.md)
- **Contrato atual:** [schedule.md](../../../../docs/reference/capabilities/schedule.md), [policy.md](../../../../docs/reference/capabilities/policy.md)
- **Issue de referência:** [0007 — schedule wake session not firing](../issues/closed/0007-schedule-wake-session-not-firing.md)

> **Nota de arquivamento (2026-10-17):** auditoria cruzada confirmou
> que todos os épicos 1-5 foram entregues e validados:
>
> - **Épico 1 (modelo de autorização):** `authorization.ts:4-22`
>   define `authorizationFingerprint` sobre `id`, `name`, `kind`,
>   `trigger`, `prompt`, `cron`, `intervalMs`, `runAt`, `projectKey`,
>   `projectPath`, `sessionID`, `skill`, `grants`; `authorizationState`
>   retorna `current` / `approval-stale` / `grants-absent`.
> - **Épico 2 (autorização limitada ao run):** `runtime.ts:117-123`
>   provê `ScheduleAuthorization` Effect service por run (não
>   persistente); `policy-decision.test.ts` cobre `ask`/`allow`/`deny`
>   com schedule ID + run ID.
> - **Épico 3 (consentimento informado):** `layout.tsx:150-198` exige
>   `invalidate <name>` quando prompt muda com grant atual; CLI e HTTP
>   (`scheduleAuthorization` endpoint) seguem o mesmo contrato.
> - **Épico 4 (bloqueio recuperável + retry):** `runtime.ts:124-132`
>   converte `ask` em `blocked` e `deny` em terminal `skipped` (visível
>   em TUI como `runs: blocked, awaiting approval`); `retryBlocked()`
>   em `layout.tsx:122-148` exige `retry-possible-duplicate` quando
>   `uncertain`, preservando o mesmo `runID`.
> - **Épico 5 (contratos, migração, doc):** capability
>   `experimental.positronic.schedule.*` regenerada; ADR 0010, ADR 0011
>   e ADR 0020 vigentes; `schedule.md` lista `authorization`,
>   `audit`, `update-prompt`, `authorization` como surface
>   autorizada.
>
> **Testes verdes:** 34 pass / 106 expect no package
> `positronic-schedule` (plano declarava 31), 7 pass / 55 expect no
> `httpapi-positronic-schedule.test.ts`, 13 pass / 80 expect no
> `schedule-workshop.test.tsx`. Typecheck escopado passa. Audit sem
> payload conferido no teste "project deny blocks a scheduled tool in
> a global session" (`httpapi-positronic-schedule.test.ts:308`).
>
> **R10** consolida o smoke operacional holístico dos 6 cenários
> encadeados da seção 5, junto com o ISSUE_0008 (smoke externo) e o
> CREATE_REMOVAL (smoke UX TUI).

## 1. Contexto e motivação

O dispatcher integrado em `opencode serve` entrega triggers `wake_session`,
mas uma decisão de policy `ask` é tratada como `skipped`. Em execução
agendada não existe operador presente para responder ao pedido. A ocorrência
é consumida e o histórico não oferece uma ação para retomar o trabalho após a
policy ser ajustada.

Autorizar apenas `schedule.trigger.wake_session` também não descreve quais
tools ou efeitos externos o prompt poderá solicitar. A solução precisa
permitir consentimento prévio, limitado a uma automação concreta, preservar a
precedência de `deny` e deixar um histórico claro da decisão e do resultado.

## 2. Estado atual

- A definição persistida inclui nome, prompt, trigger, sessão e horário; não
  inclui uma declaração de ações externas autorizadas.
- `gateTrigger` consulta `schedule.trigger.<trigger>` usando o nome do schedule
  como pattern. `ask` não é permitido pelo dispatcher e termina como
  `skipped`.
- O store registra `running`, `succeeded`, `failed` e `skipped`. `claimDue`
  avança a próxima ocorrência antes do dispatch; `running()` só recupera runs
  interrompidos nesse estado.
- A policy já dá precedência a `deny` explícito sobre `allow`; `trust` aceita
  `full`, `minimal` e `default`. Não existe modo `standard`.
- A tela `/schedule-workshop` reúne criação, definição e histórico. CLI e HTTP
  também criam schedules.
- `succeeded` do schedule indica que o turno da sessão terminou, não que cada
  ação externa pedida pelo prompt foi concluída com sucesso.

## 3. Escopo

### Inclui

- Uma declaração explícita e revisável de ações autorizadas para cada
  automação, restrita ao schedule e ao run correspondente.
- Apresentar ao operador as ações e os limites da autorização antes de salvar
  ou ativar o schedule.
- Propagar o contexto de autorização do run aos checks de permission das tools
  usadas durante o turno, sem transformar grants em regras amplas do projeto.
- Tornar decisões `ask` de dispatch um estado recuperável e visível, com retry
  explícito após o operador corrigir a policy.
- Auditar início, bloqueio, retry, decisões de tool relevantes e conclusão do
  run, sem registrar payloads ou segredos.
- Expor o estado e a recuperação em schedule workshop, CLI e HTTP conforme os
  contratos atuais exigirem.

### Fora de escopo

- Elevar `trust` global ou do projeto para contornar confirmação.
- Inferir permissões executáveis automaticamente a partir do texto do prompt.
  Sugestões do agente podem ajudar a revisão, mas o operador concede cada
  autorização.
- Implementar adaptadores de trigger `run_skill` e `notify_only`.
- Garantir sucesso semântico de tarefas externas apenas porque o turno do
  agente terminou; isso exige resultados explícitos das tools.
- Permitir que uma autorização de schedule se sobreponha a `deny` explícito,
  gates operator-only ou controles próprios de MCP.

## 4. Mudanças propostas

### Épico 1 — Fechar o modelo de autorização (ADR antes da implementação)

- [x] Definir um manifesto de grants por schedule com permission e pattern
  específicos, validado e armazenado junto à definição canônica.
- [x] Vincular o grant à identidade e revisão da definição (incluindo prompt,
  projeto e destino). Alterar prompt, sessão, projeto ou grants invalida a
  aprovação anterior e exige nova confirmação.
- [x] Definir representação legível para ações comuns, como enviar email a
  destinatários aprovados, mantendo a autorização final baseada nas
  permissions/patterns efetivamente verificadas pelas tools.
- [x] Para tools que só verificam pattern `*`, deixar explícito na revisão que
  o grant é para todas as chamadas daquela tool; não prometer limite por
  destinatário enquanto o contrato da tool não expuser esse dado.
- [x] Definir a fronteira do grant no runtime: somente chamadas originadas
  daquele schedule run herdam as autorizações; chamadas manuais na mesma
  sessão não as herdam.
- [x] Preservar `deny > allow > ask > inherit`, gates operator-only e gates
  próprios de MCP. Um grant do schedule nunca converte um `deny` em `allow`.
- [x] Registrar a decisão em ADR complementar se o modelo
  alterar os contratos de policy de forma estrutural.

### Épico 2 — Autorização limitada ao run

- [x] Estender schemas e persistência do schedule para o manifesto aprovado,
  com migração compatível com definições e bancos existentes.
- [x] Criar um contexto de execução confiável, associado ao `runID`, e
  propagá-lo ao dispatcher e à fronteira real de autorização de tools.
- [x] Verificar que a autorização de schedule não é enviada como regra
  persistente do projeto nem como regra de sessão genérica.
- [x] Auditar grant utilizado e decisões de autorização com schedule ID, run
  ID, permission, pattern redigido quando necessário e resultado.
- [x] Tratar erro de leitura, grant inválido ou divergência de fingerprint
  como bloqueio fechado; nunca ampliar permissão por fallback.

### Épico 3 — Criação com consentimento informado

- [x] Na `/schedule-workshop`, adicionar uma etapa de revisão que mostre
  trigger, prompt, projeto/sessão e ações externas declaradas, com escopo e
  frequência da automação.
- [x] Exigir confirmação explícita para ativar grants. A opção sem grants
  continua disponível e deixa claras as ações que poderão ficar aguardando
  policy/operator.
- [x] Permitir revisar ou revogar grants depois da criação; qualquer alteração
  de prompt ou destino exige revisão e nova confirmação.
- [x] Alinhar CLI e HTTP ao mesmo contrato: exibir grants antes da confirmação
  ou exigir uma flag/operação explícita de aprovação, sem conceder por
  omissão.
- [x] Exibir no detalhe do schedule quais grants estão ativos e a revisão da
  definição à qual pertencem.

### Épico 4 — Bloqueio recuperável e retry seguro

- [x] Distinguir `ask`/aprovação ausente de `deny` explícito: o primeiro cria
  um run `blocked` (ou estado equivalente); `deny` explícito fica terminal e
  visível como negado.
- [x] Preservar runs bloqueados no histórico mesmo quando `once` já não tem
  próxima ocorrência. O dispatcher deve reencontrar apenas runs retryáveis.
- [x] Adicionar operação autenticada de retry por run após ajuste de policy ou
  grants, sem criar outro run nem perder a ligação à ocorrência original.
- [x] Tornar o bloqueio visível na listagem, detalhe e histórico; indicar
  schedule, horário, motivo e ação para retomar.
- [x] Garantir idempotência de entrega/retry usando o `runID`. Não repetir
  automaticamente um run cujo efeito externo possa ter ocorrido sem resultado
  confirmado; esse caso requer estado/decisão explícita do operador.
- [x] Auditar bloqueio, retry solicitado, resultado do retry e transições de
  estado.

### Épico 5 — Contratos, migração e documentação

- [x] Atualizar capability schedule, capability policy, ADR 0010 e ADR 0011.
- [x] Atualizar CLI, API HTTP/OpenAPI, TUI e slash workflow com semântica
  consistente.
- [x] Definir comportamento de compatibilidade para schedules existentes:
  nenhuma autorização externa implícita; schedules sem manifesto mantêm a
  policy atual e podem ficar bloqueados até revisão explícita.
- [x] Atualizar a issue 0007 com o resultado operacional já entregue e
  referenciar esta melhoria sem confundir o bug original de dispatcher com a
  nova lacuna de autorização/recuperação.

## 5. Plano de testes

### Testes automatizados planejados

Em `source/opencode`:

```bash
bun test packages/positronic-schedule/test/
bun test packages/core/test/policy.test.ts
bun test packages/opencode/test/server/httpapi-positronic-schedule.test.ts
bun test packages/tui/test/feature-plugins/positronic/schedule-workshop.test.tsx
```

Também executar o typecheck escopado Positronic e verificar migração/geração
de OpenAPI conforme os scripts vigentes do repositório.

**Resultado em 2026-10-04:** 31 testes do package `positronic-schedule`, 9
testes de `positronic-policy-hierarchy`, 4 testes HTTP de schedule e 9 testes
da TUI passaram. `bun typecheck` no package `positronic-schedule`,
`./positronic/scripts/positronic-typecheck.sh`, `bun run generate` no package
client, `bun run docs:capabilities:check` e `git diff --check` passaram. O
cenário operacional manual da seção abaixo ainda precisa ser executado com um
schedule real e operador presente.

Casos essenciais:

- Grant aprovado só vale para o schedule, run, revisão, projeto e patterns
  aprovados; não vale para uma chamada manual da mesma sessão.
- `deny` em qualquer scope continua bloqueando mesmo com grant do schedule.
- `ask` no trigger persiste como bloqueado; depois da autorização explícita,
  retry continua o mesmo run e a mesma ocorrência.
- `once` bloqueado permanece recuperável após o horário; cron/interval não
  criam retries duplicados da mesma ocorrência.
- Mudança no prompt, destino, projeto ou grants invalida aprovação anterior.
- Falha ambígua após possível efeito externo não dispara retry automático.
- Instalação e banco legados carregam schedules sem grants sem conceder
  permissões novas.
- Histórico e audit registram transições e decisões sem payload de prompt,
  conteúdo de email ou credenciais.

### Cenário manual planejado

1. Criar schedule de email com `trust: minimal`; conferir revisão das ações,
   destinatário e frequência antes de confirmar.
2. Disparar sem grant e confirmar estado bloqueado visível, com opção de
   ajustar policy e retomar.
3. Aprovar somente a ação/endereço necessário; confirmar que outra tool,
   outro destinatário, outro schedule e uma chamada manual continuam sujeitos
   à policy normal.
4. Adicionar `deny` explícito e confirmar que retry continua bloqueado.
5. Alterar prompt ou destino e confirmar que é necessária nova aprovação.
6. Conferir histórico e audit desde o bloqueio até o resultado final.

## 6. Definition of Done

- [x] Aprovação prévia explícita, estreita e vinculada à revisão do schedule.
- [x] O contexto aprovado chega à autorização das tools somente no run
  correspondente; nenhum grant vira trust amplo de projeto/sessão.
- [x] `deny` explícito e gates operator-only nunca são enfraquecidos.
- [x] `ask` resulta em estado bloqueado observável e recuperável; `deny` é
  distinguível e auditado.
- [x] Retry é explícito, mantém identidade do run e não duplica efeitos
  ambíguos.
- [x] CLI, TUI, API, docs e migrações concordam sobre o contrato.
- [x] Testes automatizados, typecheck escopado e geração/verificação de docs
  passam.
- [ ] Smoke manual operacional da seção 5 passa. → **delegado para [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r10-smoke-operacional-ponta-a-ponta-dos-3-planos-de-schedule) item R10.**
- [x] Issue 0007 e este plano registram a implementação e resultados; commits
  serão vinculados quando forem criados.

## 7. Rollback / plano B

- Definições antigas sem grants permanecem válidas e não recebem permissões
  implícitas.
- Se a propagação segura do contexto ao permission runtime não puder ser
  concluída nesta entrega, não implementar grants parciais: manter bloqueio
  visível e retry manual, registrando a limitação.
- Se a migração de estado bloquear inicialização, manter backup e caminho de
  leitura compatível; rollback não deve converter grants em regras globais ou
  remover histórico.
- Como alternativa operacional, manter envio manual para tarefas externas
  até a autorização por run estar ponta a ponta.

## 8. Status e histórico

- **2026-10-04 — rascunho para aprovação:** escopo levantado a partir do caso
  em que `wake_session` foi skipped por `trust: minimal`; nenhum código de
  runtime alterado nesta etapa.
- **2026-10-04 — modelo fechado:** ADR 0020 define grants por permission/pattern,
  aprovação vinculada à revisão da definição, contexto Effect limitado ao run,
  bloqueio para `ask`, deny terminal e retry explícito sem replay ambíguo.
- **2026-10-04 — implementação concluída:** grants revision-bound, contexto
  runtime por run, histórico/auditoria, bloqueio e retry expostos em CLI/HTTP/TUI;
  testes automatizados e typechecks escopados passaram. Smoke operacional real
  segue pendente.
