# ADR 0015 — Dream System

- **Status:** Accepted historicamente; global storage and coordinator contract superseded in part by [ADR 0022](./0022-global-memory-evidence.md)
- **Date:** 2026-09-19
- **Phase:** F2.4
- **Deciders:** operador + agente
- **Companions:** ADR 0002, ADR 0003, ADR 0013, ADR 0014

## Context

Memoria declarativa precisa ser consolidada sem interromper conversas. O Dream
System precisa resumir sessoes inativas, extrair entidades e relacoes, sinalizar
friccao recorrente ao Workshop e identificar temas em mais de um projeto.

## Decision

O Dream System e um servico do `opencode`, iniciado por instancia de projeto no
bootstrap existente. Seu fiber usa o escopo da instancia e e interrompido no
shutdown ou dispose, sem criar daemon ou processo paralelo.

- O intervalo vem de `experimental.positronic.memory.dream_interval_hours`, com
  default de seis horas.
- Sessoes inativas ha pelo menos uma hora sao consolidadas via modelo pequeno;
  se o modelo estiver indisponivel, a extracao local mantem o pipeline operante.
- Resumos e entidades sao escritos com `MemoryGraph`, portanto Graphify continua
  sendo o backend primario e SQLite permanece apenas fallback.
- Friccao repetida gera uma proposta `SKILL.md` em staging do `dream-system`;
  nenhuma skill e promovida sem aprovacao humana.
- Entidades presentes em dois ou mais project keys sao persistidas como sugestao
  global. A promocao de memoria continua explicita para o operador.
- Status e checkpoint ficam em `$POSITRONIC_HOME/dream/`, e sao expostos por
  `opencode dream status` e `GET /experimental/positronic/dream/status` para a
  superficie TUI `/dream status`.

## Consequences

- Consolidacao nao bloqueia startup, prompts ou shutdown.
- Falhas de LLM degradam para extracao local e ficam visiveis no status.
- O estado de checkpoint evita reconsolidar sessoes a cada ciclo; `dream run
  --force` permite revisao manual.

## Alternatives Considered

- Daemon dedicado: rejeitado pelo ADR 0003.
- Auto-promover skill ao detectar friccao: rejeitado pelo gate humano do ADR
  0013.
- Depender exclusivamente do LLM: rejeitado para manter consolidacao disponivel
  offline ou durante falhas de provider.

## Complemento de 2026-10-12

A [ADR 0021](./0021-memory-dream-runtime.md) define as revisões contextuais,
idempotência do staging, worker Dream v2, TUI via servidor e recall opcional
autorizados no plano Memory + Dream. Prevalece nos contratos que complementa.

## Revisão Memory Navigator

Os contratos de storage local, retirada do escopo global e operações por
geração são definidos pela revisão MN0 da [ADR 0021](./0021-memory-dream-runtime.md).
O estado/checkpoint em `$POSITRONIC_HOME/dream` descrito acima é legado; o
estado atual acompanha a geração Memory do projeto em
`<projectRoot>/.positronic/memory`. A preferência Dream é local ao projeto,
default true, e o operador altera pelo `/memory-navigator` com CAS. O ciclo
continua scoped às instâncias abertas e ao intervalo relativo configurado.

## Contrato global aprovado — MG0 (2026-10-13)

A [ADR 0022](./0022-global-memory-evidence.md) substitui o contrato de
particionamento, autoridade, proveniencia e storage. Dream usa um coordenador
por HOME e fontes autorizadas; os registros acima preservam a descricao e as
evidencias do runtime anterior. O corte e a matriz de validacao MG6 estao
concluidos.
