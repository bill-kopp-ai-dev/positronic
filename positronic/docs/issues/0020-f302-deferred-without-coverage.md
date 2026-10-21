# Issue 0020 — F3.0.2 fechado sem cobertura nesta sessão

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-10-21 UTC** — capítulo fechado sem cobertura automatizada nem manual; regra "se o teste exige trabalho adicional, abandone" registrada como normativa |
| Severidade | Baixa — feature comprovada por testes unitários vigentes para os critérios 1, 3, 4 e 7; critérios 2, 5 e 6 sem cobertura nesta sessão |
| Componentes | `positronic/docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md` (§F3.0.2); `positronic/docs/plans/POSITRONIC_F3_F302_OPERATOR_RUNBOOK.md` |
| Relação | Complementa a [Issue 0019](./0019-f302-smoke-driver-deferred-to-manual-coverage.md): 0019 removeu o driver automatizado; 0020 fecha o capítulo por completo incluindo a cobertura manual |

## Resumo

A [Issue 0019](./0019-f302-smoke-driver-deferred-to-manual-coverage.md)
descontinuou o driver automatizado e propôs manter **critérios 2, 5 e 6
como cobertura manual "P3"**, que o operador poderia executar sob
demanda. A verificação em 2026-10-21 UTC mostrou que mesmo essa
cobertura manual exige trabalho adicional concreto:

- criar `f302-sched-A`, `f302-sched-B`, `f302-once-retry` no
  `~/.positronic/schedules.db` (não foram criados em 2026-10-20; o §3.1
  do runbook afirmava o contrário em erro);
- escolher um **comando exato confinado** para o critério 2
  (não documentado em nenhum plano, runbook ou history);
- intervir na TUI para os critérios 5 e 6 sob demanda.

A regra de trabalho do operador em 2026-10-21 UTC foi explícita:
**se um teste exige muito trabalho adicional para ser executado, abandone
o teste**. Aplicada de forma honesta, essa regra fecha o capítulo
inteiro, não só a parte automatizada.

## Consequências

### 1. Capítulo fechado sem cobertura (não "P3")

A [Issue 0019](./0019-f302-smoke-driver-deferred-to-manual-coverage.md)
tratou §3 como cobertura manual P3. A presente Issue 0020 corrige isso:

- **Critérios 1, 3, 4, 7:** cobertos por suíte unitária vigente —
  referência no runbook §1 e no plano §F3.0.2.
- **Critérios 2, 5, 6:** **diferidos sem cobertura**. Não há `§3`
  operacional no runbook; apenas nota de remoção com referência ao
  histórico de git (`commit 21377b8919`).

A diferença importa: **P3** implica execução sob demanda; **diferido
sem cobertura** implica fechamento explícito deste capítulo.

### 2. Regra registrada como normativa no runbook

§0 do runbook passa a registrar a regra como ponto de partida, não
como nota de rodapé:

> **Regra geral (2026-10-21 UTC):** se o teste exige trabalho
> adicional para ser executado, **abandone o teste**. Não há plano
> implícito de retomar 2/5/6 quando o operador tiver tempo.

Esta frase aparece como **diretriz de §0** e não como adendo. F4
precisa de rationale novo para reabrir, não herda rationale aqui.

### 3. Texto contraditório eliminado

A revisão do runbook antes desta Issue revelou erros textuais
produzidos em sessões anteriores (2026-10-20 e 2026-10-21):

- §0 mandava **"executar agora"** o backup de `~/.positronic/schedules/`
  e o diretório de efeitos — desnecessário no estado atual.
- §3.1 afirmava que `f302-sched-A` já estava em `schedules.db` com
  `grants: []`, mas `sqlite3 ~/.positronic/schedules/schedules.sqlite
  "SELECT * FROM schedules WHERE name LIKE 'f302-%'"` retorna vazio.
- §3.1 citava um `<comando-exato-confinado>` "registrado em §0.1.2
  (decorado em §4 abaixo)" — seção não existente no runbook.
- §5 falava em **"driver mutou `~/.positronic/schedules/`"** e exigia
  controle do usuário antes de remover o backup — driver não rodou.
- Coda final dizia **"Esse roteiro é parte 1/2 do F3.0.2. A parte 2 é
  a fixture agent-driven `bun tests/integration/schedule-smoke/run-f3-0-2.ts`"** —
  arquivo removido em 2026-10-21.

Todos esses problemas foram corrigidos no runbook nesta Issue.

### 4. Plano §F3.0.2 alinhado

- Cabeçalho do plano §F3.0.2 ganha caixa "diferido sem cobertura nesta
  sessão" com link para esta Issue. Sai a marca "P3 (cobertura manual)".
- A diferença "P3" × "diferido sem cobertura" é explícita.

### 5. Conflito runbook × plano marcado para F4

D12 (divergência plano × runbook sobre provider stub vs. real, ver
[Issue 0019](./0019-f302-smoke-driver-deferred-to-manual-coverage.md))
permanece registrado. Esta Issue 0020 não tenta fechar D12 — apenas
torna explícito que **o F3.0.2 não vai consumir mais turnos** desta
sessão.

## Critérios de aceitação

1. Nenhuma linha do runbook §3 menciona trabalho manual pendente; a
   seção traz apenas uma nota de remoção com referência ao commit.
2. §0 do runbook registra a regra como normativa, não como nota.
3. §1 do runbook explicita que 2/5/6 estão **diferidos sem cobertura**
   (não "P3").
4. Cabeçalho do plano §F3.0.2 marca "diferido sem cobertura nesta
   sessão" e aponta para esta Issue.
5. Nenhum arquivo de fixture F3.0.2 reintroduzido no repositório.
6. Schedules `f302-*` ausentes do `~/.positronic/schedules.db`.

## Estado da execução — 2026-10-21 UTC

- Runbook §0/§1/§2/§3/§4/§5/coda reescritos de forma coerente.
- Plano §F3.0.2 com cabeçalho atualizado.
- Nenhuma execução de driver ou de ensaio manual nesta Issue.
- Backup `~/.positronic/schedules.pre-f302-672c7876/` permanece.
- Aplicação não alterada — somente Markdown (runbook, plano) + a
  presente Issue.

## Não-objetivos desta Issue

- Não reabrir D7, D8, D9 ou D10 (já resolvidos ou mantidos pela
  Issue 0018).
- Não propor refazer F3.0.2 com custo menor; o custo eliminado
  foi exatamente o pedido do operador.
- Não substituir a suíte unitária vigente por algo novo — os testes
  que cobrem 1, 3, 4 e 7 já são canônicos.
