# Issue 0021 — F3.0.1-parte-TUI, F3.0.4 e F3.0.5 diferidos pela regra "se o teste exige trabalho adicional, abandone"

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-10-21 UTC** — três capítulos (parcial de F3.0.1, total F3.0.4, total F3.0.5) fechados sem cobertura nesta sessão |
| Severidade | Baixa — capítulos cobertos pela suíte unitária vigente + por ensaios históricos referenciados; nenhum trabalho novo exigido pela sessão atual |
| Componentes | `positronic/docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md` (F3.0.1, F3.0.4, F3.0.5); indireto em `tests/integration/mcp-local-image-smoke/run.ts` e `TEST-GUIDE.md` |
| Relação | Aplica a [Issue 0020](./0020-f302-deferred-without-coverage.md) aos capítulos restantes do plano F3. Segue a regra operacionalizada nessa mesma sessão — "se o teste exige trabalho adicional para ser executado, abandone o teste" |

## Resumo

A regra registrada em [Issue 0020 §0 do runbook](./0020-f302-deferred-without-coverage.md)
("se o teste exige trabalho adicional para ser executado, **abandone**
o teste") foi aplicada, nesta Issue, aos capítulos remanescentes do
plano F3, capítulo por capítulo. O veredito:

| Capítulo | Veredito | Razão |
|---|---|---|
| **F3.0.1 — parte fixture CI** | Mantido como trabalho da sessão | Trabalho mecânico finito: estender `tests/integration/mcp-local-image-smoke/run.ts` para os 4 IDs e escrever seção do `TEST-GUIDE.md`. Sem LLM, sem decisão humana nova |
| **F3.0.1 — parte TUI Percival + relatório** | Diferido sem cobertura | Exige Docker Engine ativo, revisão humana de allowlists e percurso manual por 4 servidores. Cai na regra |
| **F3.0.2** | Fechado em 2026-10-21 UTC (Issue 0020) | — |
| **F3.0.3 — Journal Stage II** | Mantido como trabalho da sessão | §1333 do plano é explícito: "execução em fixture e correções mecânicas são do agente; não há decisão humana pendente". Trabalho mecânico finito |
| **F3.0.4 — Skill de navegação** | Diferido sem cobertura | 5 variáveis de ensaio + 9 cenários com LLM real MiniMax-M3 + harness novo + sanitização de 4 classes. Cai na regra |
| **F3.0.5 — Gate G2** | Diferido sem cobertura | Gate humano e mutável por natureza (linha 1515 do plano). 9 passos incluindo 6 invariantes de rollback em HOME real. A regra confirma |

A leitura aplicada é **ampla**: "trabalho adicional" cobre tanto
escrita de código novo quanto execução de ensaios que dependem de
LLM real, gate humano ou infraestrutura externa (Docker).

## Consequências

### 1. F3.0.1 dividido em duas partes

A lista de "Trabalho restante" do F3.0.1 foi dividida explicitamente
no plano:

- **Mantida como trabalho da sessão** (parte fixture CI): 2 itens sobre
  extensão do `run.ts` e seção do `TEST-GUIDE.md`.
- **Diferida sem cobertura** (parte TUI Percival + relatório): 2 itens
  marcados com `[~]` e riscados, com referência a esta Issue.

A divisão importa porque **TUI Percival e relatório com IDs reais de
imagens exigem infraestrutura externa e decisão humana por etapa**.
A parte fixture CI é trabalho mecânico do agente e permanece na
pauta desta sessão.

### 2. F3.0.4 marcado como diferido

Cobertura unitária vigente cobre critérios 1–8 do SW3.1 (declarados
em [F3.0.4 §1 do plano](./0020-f302-deferred-without-coverage.md),
"Já comprovado"). A [avaliação de 2026-10-17](../reports/POSITRONIC_MEMORY_NAVIGATOR_SMOKE_2026-10-17.md)
é referência histórica, **não** cobertura desta sessão. A
combinação de trabalho adicional (5 variáveis + 9 cenários +
sanitização) é o que determina o deferimento, **não** a existência
de cobertura prévia.

### 3. F3.0.5 marcado como diferido (gate humano)

A natureza humana de G2 já justificaria o deferimento. A regra
nova confirma o veredito e elimina qualquer pressão para automação
desta sessão. Os marcos históricos (117 entradas importadas em
2026-10-15; 115/115 revisões reparadas em 2026-10-16) permanecem
como referência factual.

### 4. F3.0.3 mantido como trabalho da sessão

Execução **não é o mesmo que** escrever código novo. O §1333 do
plano é a definição formal de quem faz o quê: "agente em fixture
sintética, sem decisão humana, sem HOME/corpus real". Isso torna o
F3.0.3 elegível para execução automática; não é trabalho
adicional no sentido da regra nova.

> Atenção: **manter como trabalho da sessão** significa que F3.0.3
> ainda **não foi executado** nesta sessão. Foi feita a análise de
> elegibilidade; a execução propriamente dita (adaptar harness,
> rodar matriz, gerar relatório) é trabalho de outro turno. Esta
> Issue não comete o trabalho — apenas preserva-o como elegível.

### 5. Sem reorganização do plano além do cabeçalho dos capítulos

Editei apenas o cabeçalho dos capítulos §F3.0.1, §F3.0.4 e §F3.0.5,
mais a lista de "Trabalho restante" do §F3.0.1. A regulação das
**responsabilidades** dos capítulos já era explícita no plano e
permanece intocada.

## Critérios de aceitação

1. Cabeçalho de §F3.0.1 indica a divisão: parte fixture CI mantida,
   parte TUI Percival diferida com link a esta Issue.
2. Lista "Trabalho restante" do §F3.0.1 separa os itens em dois
   grupos e marca os diferidos com `[~]`.
3. Cabeçalho de §F3.0.4 marca "diferido sem cobertura".
4. Cabeçalho de §F3.0.5 marca "diferido sem cobertura" e explica o
   duplo motivo (humano + regra).
5. Cabeçalho de §F3.0.3 marca "mantido como trabalho da sessão" e
   justifica pelo §1333.
6. Nenhuma linha de Fixture CI F3.0.1 é removida.

## Estado da execução — 2026-10-21 UTC

- Aplicação da regra registrada no plano §F3.0.1, §F3.0.4 e §F3.0.5.
- F3.0.1-parte-TUI, F3.0.4 e F3.0.5 diferidos sem cobertura.
- F3.0.1-parte-fixture-CI e F3.0.3 marcados como trabalho da sessão
  (elegíveis, não executados).
- Nenhum arquivo fora do plano (runbook, código, fixture) foi tocado
  nesta Issue.

## Não-objetivos desta Issue

- Não executar F3.0.1-parte-fixture-CI nem F3.0.3 — esta Issue
  apenas preserva a elegibilidade.
- Não reabrir F3.0.4 nem F3.0.5 com rationale novo. Reabertura em F4
  exige decisão explícita e rationale separado.
- Não reduzir escopo de nenhum capítulo por motivos alheios à regra
  (ex.: não remover SW3.1 por "ser muito detalhe"). A regra corta
  **execução**, não desenho.
