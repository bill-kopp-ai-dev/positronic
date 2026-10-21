# Roteiro W.d/F3.0.2 — Smoke integrado de schedules

> Documento de orientação para o gate humano W.d do plano F3.0.2
> ([plano de execução F3](./POSITRONIC_F3_EXECUTION_PLAN.md#f302--smoke-integrado-de-schedules-antigo-r10)).
> Cobre os critérios 1–7 do capítulo F3.0.2 com **uma única corrida
> encadeada A/B** em HOME real (D9), `projectPath` e `trust: minimal`.

> **Modo de operação:** *Stop and Inform*. O operador é o único
> responsável pelos critérios 6 (TUI) e pela confirmação de cada
> autorização; o agente permanece passivo enquanto este roteiro é
> executado.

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

## 0. Pré-condições (antes de tocar no driver)

| Verificação | Comando / Estado esperado | Estado |
|---|---|---|
| HOME real intacto | `stat ~/.positronic` responde; `~/.positronic/schedules/` existe (pode estar vazio) | ☑ |
| Backup de `schedules/` | `cp -a ~/.positronic/schedules ~/.positronic/schedules.pre-f302-<rand>` antes do driver | **executar agora** |
| Audit existente | `ls ~/.positronic/logs/audit.jsonl` existe; sanitização feita pelo driver | ☑ |
| Diretório de efeitos | `mkdir -p ~/.positronic-reports/f3-0-2-effects-<rand>/` (descartável) | **executar agora** |
| Provider autorizado | `openai-compatible` com `MiniMax-M3` (`MINIMAX_API_KEY` em `<.env>` da fixture, **não versionar**) | **decisão #1 do plano F3.0.2, autorizada em 2026-10-19** |
| SDK JS experimental | regenerado, conforme AGENTS.md, antes de tocar em `clients` (não exercitado pelo F3.0.2) | n/a |

> **Regra geral:** se qualquer pré-condição falhar, **pare e reporte**
> (W.d não autoriza efeitos secundários fora do esperado).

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

## 1. Drivers automatizados

**Status (2026-10-21 UTC):** o driver automatizado do F3.0.2 foi
descontinuado. Esta seção está mantida como referência para F4 e
detalha **quais critérios ficam cobertos pela suíte unitária vigente**
e **quais migram para cobertura manual do operador** (P3). Veja a
[Issue 0019](../issues/0019-f302-smoke-driver-deferred-to-manual-coverage.md).

- **1.** A bloqueia sem grant; TUI e audit mostram bloqueio + IDs
  `scheduleID`/`runID`. → Coberto por
  [`packages/positronic-schedule/test/dispatcher.test.ts`](../../../packages/positronic-schedule/test/dispatcher.test.ts)
  (`keeps policy-blocked once runs retryable`).
- **3.** B recebe grant próprio; regra `deny` no projeto a bloqueia
  como `skipped` terminal. → Coberto pela mesma suíte +
  [`policy-decision.test.ts`](../../../packages/positronic-schedule/test/policy-decision.test.ts).
- **4.** Editar o prompt de A exige `invalidate <name>`. → Coberto
  pelo teste `updatePrompt strips grants silently`
  ([Issue 0014](./closed/0014-schedule-update-prompt-strips-grants-silently.md))
  e a invariante `setGrants` em store.
- **7.** Outra sessão → `skipped`; sem `projectPath` → `blocked`;
  audit sanitizado. → Coberto pelos testes da suíte
  [`positronic-policy-hierarchy`](../../../packages/positronic-policy-hierarchy/src/store.ts)
  (audit JSONL append-only).
- **2, 5.** Grant de A (comando exato confinado, retry preservando
  `runID`); `once` × retry com confirmação `retry-possible-duplicate` →
  **Cobertura manual do operador** (P3). Procedimento em §3 abaixo.
- **6.** TUI `a`, `Shift+R`, `x` → gate humano W.d do §6 abaixo.

---

## 2. Critério 6 — gate humano TUI

Esta seção **não pode ser preenchida pelo agente**. O operador deve:

1. Abrir a TUI MCP/Schedules e localizar a definição A
   (`f302-sched-A` no nome) na aba `Schedule`.
2. Pressionar `a` e capturar a tela: grants armazenados em modo
   somente leitura. Colar no relatório.
3. Com a definição B visível, preparar um cenário `uncertain`:
   - Pausar o dispatcher (cron do HOME real);
   - Provocar uma falha transitória (simulada por mudança de
     provider ou por remoção temporária do `permission.deny` no
     `.positronic/policy.json` do projeto sintético);
   - Conferir que o status do run vira `uncertain` na TUI.
4. Pressionar `Shift+R` no run `uncertain`, digitar exatamente
   `retry-possible-duplicate` quando a UI pedir. Capturar:
   - o prompt da TUI (texto literal);
   - a linha gravada em `~/.positronic/logs/audit.jsonl`
     (sanitizar paths antes de colar);
   - o `runID` preservado entre tentativas;
   - o `acknowledgedBy` da linha (esperado: `operator:basic:<user>`
     se o operador entrou com Basic auth).
5. Pressionar `x` em uma definição de teste (não em `f302-sched-A`
   nem em `f302-sched-B`), digitar o `id` literal quando a UI
   pedir. Capturar o diálogo de confirmação.

> **STOP AND INFORM.** O critério 6 só fecha com o seu console.
> O driver foi descontinuado (Issue 0019); agora **nada** de 1–5/7
> é automatizado. Tudo é manual, e o operador segue este runbook
> como roteiro.

---

## 3. Critérios 2 e 5 — cobertura manual do operador (P3)

Com o driver automatizado descontinuado (Issue 0019), os critérios
que dependiam de LLM real ficam como procedimento manual de ~10
minutos. Esta seção **não pode ser automatizada** — o operador
executa sob demanda, contra o `~/.positronic` real.

### 3.1 Critério 2 — grant de A + retry preservando `runID`

1. O schedule `f302-sched-A` já está no `schedules.db` real (recorde:
   backup `~/.positronic/schedules.pre-f302-672c7876/` contém o
   estado anterior; em 2026-10-20 foi recriado com `grants: []`).
   Confirme com `sqlite3 ~/.positronic/schedules.db "SELECT name,
   cron FROM schedules"`.
2. Conceda grant via TUI ou HTTP:
   `POST /positronic/schedule/f302-sched-A/grant` com
   `[{permission: "bash", pattern: "<comando-exato-confinado>"}]`.
   O `comando-exato-confinado` é o registrado em §0.1.2 (decorado
   em §4 abaixo).
3. Acompanhe o tick de 5 s na TUI; o run deve aparecer
   `succeeded` com `runID` fixo. Capture a linha em
   `~/.positronic/logs/audit.jsonl`.
4. Tentativa do mesmo comando fora do pattern (ex.: `bash`,
   redirecionador) **deve** ser bloqueada como `approval-mismatch`
   com `runID` idêntico ao anterior (não é um novo run).
5. Editar o prompt via `updatePrompt` deve pedir
   `invalidate f302-sched-A` e o run seguinte é bloqueado por
   `approval-stale`. Capture a linha.

### 3.2 Critério 5 — `once` × retry com `retry-possible-duplicate`

1. Dispense o schedule `f302-once-retry` (já no store).
2. Acione-o uma vez; observe o primeiro run `uncertain` na TUI.
3. `Shift+R`; quando a UI pedir a confirmação, digite
   exatamente `retry-possible-duplicate`. Capture:
   - a linha `schedule.retry-acknowledged` em `audit.jsonl`;
   - o campo `acknowledgedBy` real (esperado:
     `operator:basic:<user>` ou `operator:token:<id>`);
   - o `runID` preservado entre tentativas.

### 3.3 Saída do procedimento

Anexar ao relatório da Issue 0019 (ou abrir uma Issue 0020 quando
esta for fechada) os artefatos:

- contagens por `result` em `audit.jsonl` filtradas por
  `metadata.scheduleID` (`sqlite3 ... -A column` ou
  [`jq`](https://jqlang.org/) com `select(.metadata.scheduleID)`);
- amostra de linhas de `schedule.retry-acknowledged` com
  `acknowledgedBy` visível;
- capturas de tela da TUI.

---

## 4. Critério 7 — audit sanitizado

O critério 7 (audit sanitizado, ausência de prompt/email/credenciais)
**ainda é verificável manualmente** e segue a mesma forma de antes:

- contagens por `result` para `experimental.positronic.schedule.*`
  (paralelo aos eventos de `audit.jsonl`);
- caminho do arquivo privado de audit recortado da janela do
  smoke (modo `0600`, paths de host redatados);
- lista nominal de schedules criados durante o ensaio;
- linhas de `audit.jsonl` no formato literal — sem prompt, email
  ou credenciais no caminho.

---

## 4. Critérios de parada e escalonamento

| Sintoma | Ação |
|---|---|
| Driver falha em setup de HOME real (lock stale, permissões) | Pare. Reportar `[setup-failed]`. Não destravar HOME à força. |
| Linha `schedule.retry-acknowledged` não aparece após `retryRunWithAcknowledgement(true)` | Reportar `[audit-not-written]`. Não gravar à mão. Verifique se o handler HTTP do broker foi atualizado (Issue 0018) e se o principal autenticado é derivado corretamente. |
| Cliente TUI declarar `acknowledgedBy` divergente do principal derivado do servidor | Reportar `[tui-acknowledgedBy-divergente]`. Cliente deve propagar `undefined` para deixar o servidor decidir; nunca declarar identidade própria. |
| `notes_write` MCP pedido em qualquer lugar deste roteiro | Reportar `[scope-creep-d8]`. Por D8 ele foi substituído por `fixture_writes_md`. |

---

## 5. Após concluir

1. Sem **`Ctrl+C`** ou reinício do serviço `positronic-broker-native`.
2. Salvar `~/.positronic-reports/f3-0-2-effects-<rand>/` em modo `0700`
   (`chmod 700`); anexar referência no relatório.
3. Atualizar o cabeçalho do relatório substituindo "stub" pelo
   resultado real (`aprovado-com-ressalvas` ou `aprovado`, definido
   após o critério 6).
4. Fornecer o relatório preenchido ao agente para o commit/push
   (você autoriza).

> **⚠️ STOP AND INFORM antes de encerrar (D9).** O driver mutou
> `~/.positronic/schedules/`. O backup `~/.positronic/schedules.pre-f302-<rand>`
> permanece até você confirmar que o estado resultante é aceitável.
> O agente **não** remove o backup nem força o estado anterior.

---

**Esse roteiro é parte 1/2 do F3.0.2.** A parte 2 é a fixture
agent-driven `bun tests/integration/schedule-smoke/run-f3-0-2.ts`
executada pelo agente quando autorizado.
