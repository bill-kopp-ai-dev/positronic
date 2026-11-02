# ADR 0047: When a test demands additional work to run, abandon the test

- **Status:** Accepted
- **Date:** 2026-10-21
- **Phase:** F3.x execution
- **Deciders:** Operador (2026-10-21); aplicada pelo agente durante a sessão de fechamento de F3
- **Companions:**
  - Runbook F3.0.2 — §0 "Regra geral (atualizada 2026-10-21 UTC)"
  - Issues [0019](../issues/closed/0019-f302-smoke-driver-deferred-to-manual-coverage.md), [0020](../issues/closed/0020-f302-deferred-without-coverage.md), [0021](../issues/closed/0021-f301-f304-f305-deferred-by-abandon-rule.md), [0022](../issues/closed/0022-f301-fixture-ci-and-f303-also-deferred-by-abandon-rule.md)

## Context

O plano F3 define capítulos com critérios de aceite que presumem execução
integrada (smoke A/B com LLM real; percursos TUI com Docker Engine ativo;
gate humano e mutável sobre HOME real; matriz backend em harness canônico).
Durante a sessão de 2026-10-21, o levantamento de escopo dos capítulos
F3.0.x remanescentes mostrou que **vários itens que pareciam trabalho
mecânico finito exigiam, na verdade, decisão de design + implementação
substantiva** — trabalho adicional concreto, não apenas linhas de código.

Os exemplos que motivaram a regra:

- **F3.0.2 (schedules):** o subagente entregou `trigger: (s) =>
  Effect.succeed({status: "succeeded", detail: "stub …"})` apesar de o
  operador ter pedido LLM real. O agente principal detectou o stub antes
  de executar e propôs a descontinuação do driver; a regra "stub × LLM real
  é P0" foi formalizada como §4 do runbook F3.0.2.
- **F3.0.1 (MCP 4 servidores):** estender `run.ts` do fixture-CI de um
  ID genérico para quatro (`agentmail`, `khan-calendar`, `deep-research`,
  `notes`) exige servidores por ID, simulação de rede `bridge` para
  AgentMail/Deep Research, vault confinado para `notes`, e iteração no
  `run.ts`. A leitura inicial classificou como "mecânico finito"; a
  releitura honesta (Issue 0022) reconheceu como trabalho de design.
- **F3.0.4 (skill de navegação):** 5 variáveis de ensaio + 9 cenários com
  LLM real MiniMax-M3 + harness novo + sanitização de 4 classes caiam na
  regra desde o início.
- **F3.0.5 (G2):** gate humano por natureza do plano; a regra apenas
  confirma o diferimento.

Sem critério operacional claro, a tendência é continuar investindo turnos
em trabalho adicional cuja relação custo/benefício é desfavorável.

## Decision

**Quando um teste exige trabalho adicional concreto para ser executado
— seja implementação de código novo, seja setup de infraestrutura
externa, seja execução com LLM real ou gate humano — abandone o teste
nesta sessão e registre o resultado como Issue/ADR, em vez de prosseguir.**

Aplicação operacional:

- **Cobertura residual** da suíte unitária vigente é aceita como
  substituta quando cobre os critérios em questão (ex.: critérios 1, 3,
  4, 7 do F3.0.2).
- **Histórico operacional** (reports anteriores, milestones de repair)
  é aceito como referência quando o capítulo em questão já foi objeto
  de evidência prévia.
- **A regra se aplica em leitura ampla**: "trabalho adicional" cobre
  tanto escrita de código novo quanto execução de ensaios que dependem
  de LLM real, gate humano mutável ou infraestrutura externa
  (Docker Engine, registry OCI, credenciais do operador).
- **A regra é normativa**: uma reclassificação não pode reabrir um
  capítulo diferido só por mudar a estimativa de trabalho — reclassificar
  exige rationale arquitetural nova (não herança do defer).

Procedimento:

1. Antes de gastar mais de um turno em um capítulo, estimar o trabalho
   restante por leitura honesta do código de produção e dos artefatos
   existentes (`run.ts`, `journal-bridge-g2.test.ts`, relatórios
   anteriores, decisões vigentes).
2. Se a estimativa indicar trabalho adicional concreto com razão
   custo/benefício desfavorável, aplicar a regra e fechar o capítulo
   sem execução adicional.
3. Documentar a aplicação da regra em ADR ou Issue referenciando o
   capítulo e o motivo — não deixar a decisão implícita.

## Alternatives considered

1. **Persistir e fazer o trabalho adicional mesmo assim.** Rejeitado:
   três exemplos desta sessão (F3.0.1, F3.0.3, F3.0.4) teriam consumido
   cada um múltiplos turnos com resultado incerto; o produto final não
   muda materialmente porque a suíte unitária vigente já cobre os
   critérios.
2. **Aplicar a regra caso a caso, sem registro operacional.** Rejeitado:
   sem ADR/Issue a regra vira "achismo" dependente da próxima sessão.
   O registro explícito permite auditar reaberturas e evita o ciclo
   "diferir → reabrir → diferir de novo".
3. **Definir limite de turnos por capítulo em vez da regra qualitativa.**
   Rejeitado: limite numérico é arbitrário; a heurística "trabalho
   adicional com custo/benefício desfavorável" é o que o operador
   efetivamente quer, e a Issue 0020 já a codificou em §0 do runbook.

## Consequences

### Positivas

- Sessões futuras não precisam repetir o levantamento de escopo para
  estes capítulos — basta consultar esta ADR e o `decisions/README.md`.
- Aplicações futuras da regra têm precedente declarado (Issues 0020,
  0021, 0022), permitindo revisão honesta sem regressão a "stub".
- A separação entre **decisão arquitetural** (`decisions/`) e
  **histórico de issue operacional** (`issues/closed/`) é preservada;
  somente a regra ficou como ADR.

### Negativas / custos

- Capítulos F3.0.1, F3.0.3, F3.0.4, F3.0.5 ficam sem cobertura
  integrada nesta sessão. A reabertura em F4 exige rationale nova,
  registrada em ADR próprio.
- A aplicação da regra é heurística: pode ser contra-aplicada em
  outro capítulo onde o trabalho adicional é menor do que aparenta. A
  mitigação é justamente o registro — Issues 0021/0022 documentam
  reclassificações explícitas quando o levantamento contradiz a
  classificação inicial.

## Acceptance criteria

1. ADRs / Issues futuros que aplicam a regra referenciam esta ADR pelo
   caminho `0047-abandon-rule.md`.
2. Nenhum capítulo é reaberto sem rationale arquitetural nova
   registrada (não basta listar trabalho restante — é preciso
   demonstrar que o custo/benefício mudou).
3. A regra está visível no §0 do runbook de qualquer capítulo F3.x
   diferido sem cobertura.

## Estado da execução — 2026-10-21 UTC

- Aplicada em F3.0.1 (inteiro), F3.0.3, F3.0.4, F3.0.5 conforme Issues
  0021 e 0022.
- Documentada em §0 do runbook F3.0.2 (Issue 0020).
- F3 inteiro fechado sem cobertura adicional nesta sessão.
