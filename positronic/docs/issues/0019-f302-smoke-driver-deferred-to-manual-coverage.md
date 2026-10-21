# Issue 0019 — F3.0.2 smoke driver descontinuado; cobertura manual

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-10-21 UTC** — smoke integrado automatizado abre mão da execução encadeada A/B; cobertura unitária vigente é tratada como suficiente para critérios 1, 3, 4, 7; critérios 2, 5, 6 viram cobertura manual do operador |
| Severidade | Baixa — feature continua comprovada por testes unitários; só a evidência integrada encadeada é postergada |
| Componentes | `tests/integration/schedule-smoke/*`; `packages/positronic-schedule/test/dispatcher.test.ts`; `packages/positronic-policy-hierarchy/test/*`; `positronic/docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md` (F3.0.2); `positronic/docs/plans/POSITRONIC_F3_F302_OPERATOR_RUNBOOK.md` |
| Relação | Substitui o intento de "smoke integrado automatizado" da [Issue 0018](./0018-schedule-retry-acknowledged-declared-by-client-risks-forgery.md); é uma decisão **operacional** (escolha de cobertura), não arquitetural |

## Resumo

O F3.0.2 pedia um smoke integrado encadeado A/B com LLM real, com critérios
1–7. A preparação em 2026-10-20 e a revisão em 2026-10-21 mostraram três
bloqueios concretos que, somados, tornam o custo do smoke maior que o seu
valor:

1. **Stub ≠ LLM real.** Implementar o driver com LLM real exige plugin
   path (`.opencode/tool/`, não `plugin/`), `ctx.ask` na ferramenta
   (registry tools não passam pelo wrapper nativo de permission), e
   marcação por arquivo para confinamento (o processo do servidor não
   herda o ambiente do driver). Esses ajustes eram todos trabalho do
   próprio F3.0.2, sem reaproveitamento de código de produção.
2. **Trust mínimo por projeto sintético.** O
   `~/.positronic/policy.json` real está em `trust: full + default: allow`.
   Para que os critérios produzam `blocked` e `skipped`, o driver precisa
   injetar `trust: minimal` em cada projeto sintético — porém o `[Issue
   0008](./closed/0008-schedule-global-session-project-check.md)` registrou
   que o servidor só aceita `projectPath` registrado na primeira
   `POST /session?directory=<dir>`, o que ancora a /home/bill/Projects.
3. **Provider divergente do plano.** O plano F3.0.2 documenta MiniMax
   stub-style; o runbook exige MiniMax-M3 real. A divergência existe há
   uma semana e nunca foi resolvida em ata. Executar o driver real
   implica fechar essa divergência também, com um restart do
   `positronic-broker-native` para registrar a chave.

Os critérios 1, 3, 4 e 7 já têm cobertura unitária vigente em
[`packages/positronic-schedule/test/dispatcher.test.ts`](file:///../../packages/positronic-schedule/test/dispatcher.test.ts)
(`does not automatically replay an uncertain once delivery` e `keeps
policy-blocked once runs retryable`) e em
[`packages/positronic-policy-hierarchy`](file:///../../packages/positronic-policy-hierarchy/src/store.ts)
para o audit JSONL append-only. A corrida encadeada A/B cobre critérios
2 e 5 com ~3 turnos de MiniMax-M3 por critério; o critério 6 é o gate
humano TUI (`a`, `Shift+R`, `x` com confirmação `retry-possible-duplicate`)
e é executado em ~30 segundos pelo operador.

**Decisão do operador (2026-10-21 UTC).** "Vamos seguir com essa opção:
'Descontinuar o F3.0.2 e marcar como P3 de cobertura manual.'"

## Consequências

### 1. O que fica em pé

- **§0.1.1 do runbook.** As pré-condições (HOME, audit, backup, locks,
  provider MiniMax validado) já foram satisfeitas em 2026-10-20 e
  continuam valendo.
- **`D7–D11` do runbook.** Permanece o registro das decisões já
  formalizadas (incluindo D11 — "servidor é o dispatcher"). Mesmo que
  o driver não rode, o D11 evita que um futuro turno reabra a
  discussão do `Dispatcher.makeDispatcher` no driver.
- **Cobertura unitária vigente.** A suíte
  `packages/positronic-schedule/test` e a suíte
  `packages/positronic-policy-hierarchy/test` permanecem como cobertura
  canônica do desenho.

### 2. O que sai do disco

- `tests/integration/schedule-smoke/.env` — contém
  `MINIMAX_API_KEY` real (chave de 125 caracteres).
- `tests/integration/schedule-smoke/run-f3-0-2.ts` — placeholder
  deliberado com `Criterion1BlockedWithoutGrant` quebrado por design
  e o resto stub. Removido.
- `tests/integration/schedule-smoke/fixture.ts`,
  `plugin-source.ts`, `tsconfig.driver-check.json` — removidos.
- `~/.positronic-reports/f3-0-2-effects-672c7876/` — diretório de
  efeitos vazio (não recebeu nenhum arquivo durante a preparação).
- `~/.positronic/schedules.pre-f302-672c7876/` — backup de 3 schedules
  mantido até o §5 do runbook; depois, remoção.

### 3. O que vira cobertura manual do operador (P3)

Os critérios do plano que exigiam LLM real ou TUI humana passam a ser
um procedimento de ~10 minutos que o operador executa sob demanda:

- **Critério 2.** Conceder grant `bash` ao schedule `f302-sched-A` (já
  criado em 2026-10-20); disparar retry via `Shift+R` na TUI; confirmar
  que `effects/bash.txt` surge com `runID` preservado; editar o prompt;
  observar `approval-stale`.
- **Critério 5.** Para o schedule `f302-once-retry`, executar a
  sequência `once` × retry com confirmação `retry-possible-duplicate`;
  conferir `operator:basic:<username>` (basic auth) ou
  `operator:token:<tokenID>` (bearer) como `acknowledgedBy` real.
- **Critério 6.** TUI `a`, `Shift+R`, `x` em três schedules distintas;
  confirmar que `retry-possible-duplicate` só aparece em
  `uncertain`, e nunca em `blocked` pré-dispatch (regra #2 do plano,
  D7, ambos vigentes).

### 4. Regra operacional registrada

> **Se o operador pediu driver com LLM real e o subagente entregou
> stub, trate como P0 e descarte o stub do subagente. Não execute o
> arquivo. Registre o stub descartado como Issue nova antes de
> continuar.**
>
> Aplicável em F3.x e em qualquer F4 subsequente em que um driver de
> smoke deva fazer chamadas reais de LLM/Provider.

A regra existe porque o subagente desta sessão entregou
[run-f3-0-2.ts](../../../../tests/integration/schedule-smoke/run-f3-0-2.ts)
com `trigger: (schedule) => Effect.succeed({status: "succeeded",
detail: stub})` apesar do operador ter explicitamente escolhido
"Usar MiniMax real". A detecção tardia é o que fez esta Issue 0019
ser necessária — em outras preparações, o erro seria o mesmo: stub em
vez de provider real, custo de execução menor, evidência inventada.

### 5. Pendências de baixo risco

- **D12 — divergência plano × runbook sobre MiniMax stub vs. real.**
  Deve ser registrado no plano (§F3.0.2) antes da próxima F4, para que
  o plano e o runbook voltem a falar a mesma língua. Sem D12
  registrado, o risco de reabrir a mesma divergência em F4 é
  substancial.
- **§1 do runbook ("componentes vivos verificados").** O plano
  referenda F3.0.2 como evidência obrigatória. Com F3.0.2 virando P3,
  o plano precisa de uma nova ata explicando que essa evidência é
  coberta por testes unitários mais a cobertura manual do operador.
  Esse trabalho é a edição do plano (§F3.0.2, §Justificativa) e não
  foi feito nesta Issue; segue para o próximo turno.

## Critérios de aceitação

1. Nenhum arquivo de `tests/integration/schedule-smoke/*` permanece no
   repo (exceto `README` que já não existia; e o `.gitignore` cobrindo).
2. `~/.positronic-reports/f3-0-2-effects-672c7876/` é removido pelo
   procedimento de teardown.
3. `~/.positronic/schedules.pre-f302-672c7876/` permanece pelo
   §5 do runbook e é restaurado apenas por decisão do operador.
4. A regra stub-LLM-real é referenciada no runbook em §0.x
   ("desvios conhecidos") e na capa do plano §F3.0.2
   ("Justificativa da escolha atual"), com link para esta Issue.
5. D12 é registrado no §0.x do runbook; o plano §F3.0.2 menciona a
   divergência sem tentar resolvê-la.

## Estado da execução — 2026-10-21 UTC

- Subagente entregou stub; foi detectado e descartado sem execução.
- Issue 0018 fechada em 2026-10-21 UTC (caminho B autenticado);
  D10 eliminado.
- D7 e D11 formalizados no runbook antes desta Issue.
- Decisão do operador de descontinuar o F3.0.2 registrada e o
  teardown em curso.
- Remoções programadas: diretório de efeitos, schedules backup ao §5,
  artefatos em `tests/integration/schedule-smoke/` (verificados nesta
  sessão).
- Relatório `positronic/docs/reports/POSITRONIC_F3_SCHEDULE_SMOKE_2026-10-20.md`
  **não** é gerado, pois não houve execução — registro desta decisão
  (este Issue) é a evidência.
