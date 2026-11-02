# Roteiro W.d/F3.0.2 — Smoke integrado de schedules

> Documento de orientação para o capítulo F3.0.2 do plano F3
> ([plano de execução F3](./POSITRONIC_F3_EXECUTION_PLAN.md#f302--smoke-integrado-de-schedules-antigo-r10)).
> **Capítulo fechado sem cobertura nesta sessão** (Issue 0020,
> 2026-10-21 UTC). Critérios 1, 3, 4 e 7 cobertos pela suíte
> unitária vigente; critérios 2, 5 e 6 diferidos sem cobertura.
> Não há corrida encadeada A/B nem fixture a executar.

> **Modo de operação:** *Inform-only*. Este documento é histórico
> desde 2026-10-21 UTC (Issue 0020): não há ações a executar.
> Anexos passados (gate humano W.d, parada por `Ctrl+C`,
> sanitização do audit) estão preservados como referência, não como
> roteiro operacional.

> **📌 Revisão de 2026-10-20 — quatro desvios autorizados (D7–D10).**
>
> **Nota de fechamento 2026-10-21 UTC.** Os desvios **D7 e D10 estão
> resolvidos** ([Issue 0018](../issues/0018-schedule-retry-acknowledged-declared-by-client-risks-forgery.md)):
> o handler HTTP
> ([positronic.ts:388-401](../../../packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts#L388-L401))
> deriva `acknowledgedBy` do principal autenticado (`LocalOperator`,
> bearer token identificado, basic auth) e o `store.ts` decodifica a
> linha contra `Schema.decodeUnknownSync(AuditEvent)`. O placeholder
> `"operator:tui"` permanece apenas como fallback do CLI legado.
> As entradas abaixo refletem o estado no dia do smoke.
> A preparação do smoke registrou conflitos com o texto original do
> capítulo. O operador autorizou em 2026-10-20:
>
> - **D7** — `acknowledgedBy: "operator:tui"` é gravado como
>   **declaração livre do cliente**. O caminho autenticado (operator-id
>   ou assinatura) é trabalho de F4 e está registrado na
>   [Issue 0018](../issues/0018-schedule-retry-acknowledged-declared-by-client-risks-forgery.md).
> - **D8** — o par B exercita a ferramenta local **`fixture_writes_md`**
>   no lugar do `notes_write` MCP (que continua fora de combate pela
>   [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md)).
> - **D9** — `$POSITRONIC_HOME` **real** (não temporário). Backup de
>   `~/.positronic/schedules/` antes do driver.
> - **D10** — a linha `schedule.retry-acknowledged` vai para o
>   `$POSITRONIC_HOME/logs/audit.jsonl` como **JSON cru** (sem schema
>   `AuditEvent`).
>
> As decisões D7–D10 **prevalecem** sobre o texto original do capítulo
> F3.0.2 em qualquer conflito. Leia a §0.1 antes de executar.

---

## 0. Pré-condições (verificação, não setup)

Com o driver automatizado descontinuado (Issue 0019) e o teste
inteiro "diferido sem cobertura" (Issue 0020, 2026-10-21 UTC),
**não há setup a fazer**. Esta seção existe apenas para
atestar que o estado atual do HOME não impede um re-trabalho
posterior caso F4 decida retomar o F3.0.2.

| Verificação | Comando / Estado esperado | Estado em 2026-10-21 UTC |
|---|---|---|
| HOME real intacto | `stat ~/.positronic` responde; `~/.positronic/schedules/` existe | ☑ |
| Audit existente | `ls ~/.positronic/logs/audit.jsonl` existe | ☑ |
| Backup `pre-f302` preservado | `ls ~/.positronic/schedules.pre-f302-672c7876/` (3 schedules antigos) | ☑ — remoção é decisão do operador |
| Diretório de efeitos F3.0.2 | `ls ~/.positronic-reports/f3-0-2-*` | **ausente** — teardown na Issue 0019 |
| Schedules `f302-*` | `sqlite3 ~/.positronic/schedules/schedules.sqlite "SELECT name FROM schedules WHERE name LIKE 'f302-%'"` | **ausentes** — não foram criados; ver §1 e Issue 0020 |
| Provider MiniMax-M3 | `MINIMAX_API_KEY` em `~/.config/positronic/native.json` (`environment`) e provider carregado | não registrado — só validado em 2026-10-20 |

> **Regra geral (atualizada 2026-10-21 UTC):**
> Se o teste exige trabalho adicional para ser executado, **abandone
> o teste** (Issue 0020). Não foi o que o operador pediu nesta
> sessão: §1 declara quais critérios ficam cobertos e §3 deixa de
> existir.
> Se F4 reabrir a discussão, este §0 volta a ser setup — não
> referência histórica.

## 0.1 Decisões do operador sobre este percurso (2026-10-20)

Quatro desvios em relação ao texto original do capítulo F3.0.2 foram
autorizados explicitamente pelo operador. **Vigem sobre o texto original
deste roteiro.**

| # | Desvio | Decisão (estado em 2026-10-21 UTC) |
|---|---|---|
| **D7** | `acknowledgedBy` propagado pelo handler HTTP, derivado do principal autenticado do servidor. O placeholder `"operator:tui"` é apenas fallback do CLI legado. | **Resolvido** em 2026-10-21 UTC — caminho B autenticado (`LocalOperator`, bearer identificado, basic auth). [Issue 0018](../issues/0018-schedule-retry-acknowledged-declared-by-client-risks-forgery.md) fechada |
| **D8** | Par B exercita `fixture_writes_md` (ferramenta local registrada no driver) em vez de `notes_write` MCP. | Mantido por isolamento — substituição local; `notes_write` real (já disponível após [Issue 0017](../issues/0017-mcp-container-missing-after-scope-transition-leaves-ui-ready.md)) continua fora do critério 2 do F3.0.2 |
| **D9** | `$POSITRONIC_HOME` **real** (escritas em `~/.positronic/schedules/`, `~/.positronic/logs/audit.jsonl`, `~/.positronic-reports/f3-0-2-effects-<rand>/`) | Mantido — backup prévio de `schedules/` é pré-condição |
| **D10** | Linha `schedule.retry-acknowledged` validada contra `Schema.decodeUnknownSync(AuditEvent)`. | **Resolvido** em 2026-10-21 UTC — acoplamento fraco eliminado; [Issue 0018](../issues/0018-schedule-retry-acknowledged-declared-by-client-risks-forgery.md) fechada |

### D11 — O servidor `opencode serve` é o dispatcher (2026-10-20)

Registrado na sessão preparatória do F3.0.2 antes da
[Issue 0019](../issues/0019-f302-smoke-driver-deferred-to-manual-coverage.md).
Deixou de ser operacional: o driver não foi construído e
`tests/integration/schedule-smoke/` foi removido. Mantido aqui para
que F4 não reabra a discussão do `Dispatcher.makeDispatcher` no
driver.

### Regra — stub × LLM real é P0 (2026-10-21)

> **Se o operador pediu driver com LLM real e o subagente (ou um
> turno anterior) entregou `trigger: (s) => Effect.succeed({status:
> "succeeded", detail: "stub ..."})`, trate como P0. Descarte o stub
> do subagente sem executar. Registre o stub descartado como Issue
> nova antes de continuar.**

Aplicável em F3.x e em qualquer F4 subsequente em que um driver de
smoke deva fazer chamadas reais de LLM/Provider.

### D12 — divergência plano × runbook sobre provider (2026-10-21)

Plano §F3.0.2 pede "trigger-stub in-process" (decisão #1); runbook §0
exige "MiniMax-M3 real". Os dois documentos nunca foram
reconciliados. Esta Issue 0019 fecha a divergência por descontinuação
do F3.0.2 como smoke automatizado; plano e runbook precisarão ser
alinhados em F4 com a decisão explícita.

---

## 1. Cobertura residual (2026-10-21 UTC)

O F3.0.2 está **diferido sem cobertura** (Issue 0020). Esta seção é
a única verdade sobre o que está coberto hoje.

| Critério | Coberto por | Notas |
|---|---|---|
| **1** — A bloqueia sem grant; TUI/audit mostram IDs | [`packages/positronic-schedule/test/dispatcher.test.ts`](../../../packages/positronic-schedule/test/dispatcher.test.ts) (`keeps policy-blocked once runs retryable`) | OK, sem ressalva |
| **3** — B recebe grant próprio + `deny` → `skipped` | mesma suíte + `policy-decision.test.ts` | OK |
| **4** — Editar prompt exige `invalidate <name>` | teste `updatePrompt strips grants silently` ([Issue 0014](./closed/0014-schedule-update-prompt-strips-grants-silently.md)) + invariante `setGrants` | OK |
| **7** — Outra sessão → `skipped`; sem `projectPath` → `blocked`; audit sanitizado | suíte `positronic-policy-hierarchy` (audit JSONL append-only) | OK |
| **2** — Grant de A com comando exato confinado, retry preservando `runID` | **diferido sem cobertura** | exige criar `f302-sched-A`, escolher comando confinado, orquestrar retry — trabalho rejeitado pela regra |
| **5** — `once` × retry com `retry-possible-duplicate` | **diferido sem cobertura** | exige criar `f302-once-retry` e intervir na TUI — trabalho rejeitado pela regra |
| **6** — TUI `a`, `Shift+R`, `x` | **diferido sem cobertura** | gate humano W.d; execução manual rejeitada pela regra |

A regra "se exige trabalho adicional, abandone" é normativa: não há
plano implícito de retomar 2/5/6 quando o operador tiver tempo. Se o
capítulo voltar, F4 traz rationale nova — não herda este defer.

---

## 2. Critério 6 — diferido sem cobertura

> **Este capítulo está fechado sem cobertura nesta sessão** (Issue 0020).
> A regra "se exige trabalho adicional, abandone" venceu sobre a
> execução manual do critério 6. As instruções abaixo ficam preservadas
> como referência histórica para F4, se F4 decidir reabrir o
> capítulo.

**Esta seção, antes, não podia ser preenchida pelo agente.** O
operador devia:

1. Abrir a TUI MCP/Schedules e localizar a definição A
   (`f302-sched-A` no nome) na aba `Schedule`.
2. Pressionar `a` e capturar a tela: grants armazenados em modo
   somente leitura.
3. Com a definição B visível, preparar um cenário `uncertain`:
   - Pausar o dispatcher (cron do HOME real);
   - Provocar uma falha transitória;
   - Conferir que o status do run vira `uncertain` na TUI.
4. Pressionar `Shift+R` no run `uncertain`, digitar exatamente
   `retry-possible-duplicate` quando a UI pedir. Capturar o
   `acknowledgedBy` da linha (esperado: `operator:basic:<user>`).
5. Pressionar `x` em uma definição de teste, digitar o `id`
   literal quando a UI pedir.

Como o critério 6 (e os 2, 5 acima) está **diferido sem cobertura**,
**nada disso é para ser executado nesta sessão.** Se F4 reabrir o
capítulo, restaura este §2 do histórico do git como ponto de partida
— mas o rationale precisa ser revisto, não herdado.

---

## 3. Critérios 2 e 5 — diferidos sem cobertura

> **Esta seção foi removida em 2026-10-21 UTC** (Issue 0020). O
> conteúdo que existia aqui (procedimento manual de ~10 min para
> critérios 2 e 5) requeria: criar os schedules `f302-sched-A` e
> `f302-once-retry` no `~/.positronic/schedules.db`, escolher um
> comando exato confinado (não documentado em lugar algum), e
> intervir na TUI para o critério 5. A regra "se exige trabalho
> adicional, abandone" venceu — assim como todos os caminhos
> manuais do F3.0.2 (Issue 0019, Issue 0020).
>
> O histórico deste §3 vive no commit `21377b8919` se a discussão
> precisar ser reaberta em F4.

---

## 4. Critério 7 — audit sanitizado

Critério 7 (audit sanitizado: ausência de prompt, email, credenciais
em `$POSITRONIC_HOME/logs/audit.jsonl`) está **coberto pela suíte
unitária vigente** em
[`packages/positronic-policy-hierarchy/test/store.test.ts`](../../../packages/positronic-policy-hierarchy/test/store.test.ts)
(audit JSONL append-only, sem campos sensíveis no schema).

Não há auditoria adicional a executar nesta sessão.

---

## 5. Parada e escalonamento

Como o F3.0.2 está fechado sem cobertura nesta sessão, esta seção
preserva apenas o que continua relevante.

| Sintoma | Ação |
|---|---|
| Linha `schedule.retry-acknowledged` sem `acknowledgedBy` principal (apenas fallback `operator:tui`) | Reportar `[audit-not-authenticated]`. Handler HTTP do broker perdeu o derivador de principal — Issue 0018 deve ser reaberta. |
| `notes_write` MCP pedido em qualquer capítulo de F3.x | Reportar `[scope-creep-d8]`. Por D8 foi substituído por `fixture_writes_md`; uso fora desse padrão é regressão. |
| Schedules `f302-*` aparecem no `~/.positronic/schedules.db` | Reportar `[f302-orphan]`. Schedules com nomes `f302-*` foram descontinuados e não devem ser criados em F4 sem rationale nova (Issue 0020). |

> **Não há §5 "Após concluir"** porque não há ensaio a concluir.
> O backup `~/.positronic/schedules.pre-f302-672c7876/` permanece
> no disco como referência e **só é removido em decisão explícita
> do operador** (Issue 0019).

---

**Esse roteiro está fechado sem cobertura nesta sessão.**
O F3.0.2 do plano F3 é diferido sem cobertura (Issue 0020). O
driver automatizado foi descontinuado (Issue 0019). Não há
"parte 2/2" — não há fixture `bun tests/integration/schedule-smoke/…`,
e não há nada para o operador executar destas instruções.
A próxima vez que este capítulo puder voltar a ser executado, ela
traz rationale novo em F4 — não herda este defer.
