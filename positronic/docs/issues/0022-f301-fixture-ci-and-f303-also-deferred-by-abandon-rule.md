# Issue 0022 — F3.0.1-parte-fixture-CI e F3.0.3 também diferidos pela regra; F3 encerrado nesta sessão

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-10-21 UTC** — duas classificações erradas da [Issue 0021](./0021-f301-f304-f305-deferred-by-abandon-rule.md) corrigidas; F3 inteiro fechado sem mais execução nesta sessão |
| Severidade | Baixa — capítulos cobertos pela suíte unitária vigente + por ensaios históricos referenciados; sem trabalho adicional exigido |
| Componentes | `positronic/docs/plans/POSITRONIC_F3_EXECUTION_PLAN.md` (F3.0.1, F3.0.3); indireto em `tests/integration/mcp-local-image-smoke/run.ts`, `TEST-GUIDE.md`, `packages/opencode/test/journal-bridge-g2.test.ts` |
| Relação | Corrige [Issue 0021](./0021-f301-f304-f305-deferred-by-abandon-rule.md) e fecha F3 completamente, seguindo a mesma regra registrada em [Issue 0020](./0020-f302-deferred-without-coverage.md) ("se o teste exige trabalho adicional, abandone") |

## Resumo

Ao tentar executar F3.0.1-parte-fixture-CI ("estender
`tests/integration/mcp-local-image-smoke/run.ts` para os 4 IDs:
`agentmail`, `khan-calendar`, `deep-research`, `notes`"), o
levantamento de escopo mostrou que a [Issue 0021](./0021-f301-f304-f305-deferred-by-abandon-rule.md)
classificou o item errado: **"manter como trabalho da sessão"** foi
leitura superficial. Aplicada a regra com o mesmo rigor da Issue 0020,
a parte fixture CI **também cai no abandon-rule**. O mesmo aplica ao
F3.0.3, que a Issue 0021 manteve sem ter medido de fato o trabalho de
adaptação de harness requerido.

### Diagnóstico da classificação errônea da Issue 0021

O item de "Trabalho restante" do F3.0.1 diz, em sua forma resumida no
plano:

> Estender `tests/integration/mcp-local-image-smoke/run.ts` para os
> quatro IDs (`agentmail`, `khan-calendar`, `deep-research`, `notes`)
> via manifestos locais `local-image` e tools `*_get_status`; vault
> do `notes` em diretório temporário e descartável; `KHAN_WORKSPACE_DIR`
> confinado à fixture; nenhum segredo copiado para o repositório.

Ao ler o `run.ts` atual, vi que **ele cobre um único ID genérico**
(`local_smoke`) servindo um único tool (`ping` via `server.sh`). A
"extensão" para 4 IDs exige **decisões de design e implementação
substantiva** que vão muito além de modificar `run.ts`:

1. **Servidores por ID.** Criar `agentmail_get_status.sh`,
   `khan-calendar_get_status.sh`, `deep-research_get_status.sh`,
   `notes_get_status.sh` ou parametrizar o `server.sh`. Cada ID tem
   fronteiras diferentes (rede `none` para Khan; bridge simulado para
   AgentMail/Deep Research; vault confinado para Notes). **Trabalho
   novo, não extensão.**
2. **"Rede bridge" simulada** para `agentmail` e `deep-research`. O
   plano §1030 diz que APIs externas "são chamadas **dentro do
   container** via rede `bridge`". Sem rede real, isso exige **outro
   container** na fixture simulando o serviço externo — exige
   desenho de topo Docker compose mínimo e foge do
   "build single-image with `server.sh`".
3. **Vault do `notes`** ainda não existe na fixture; precisa ser criado
   com path confinado dentro do HOME temp.
4. **Reescrita do `run.ts`** para iterar sobre os 4 IDs em vez de um
   único, com hooks de setup/teardown específicos por servidor.
5. **Seção do `TEST-GUIDE.md`**, com o conteúdo alinhado à fixture
   final (que ainda não foi desenhada).

Cada item sozinho é finito, mas somados são **trabalho de design e
código substantivamente maior** do que a leitura "15–30 min" da Issue
0021 sugeria.

### O mesmo aplica a F3.0.3 (Journal Stage II)

A [Issue 0021](./0021-f301-f304-f305-deferred-by-abandon-rule.md)
manteve F3.0.3 com base no §1333 do plano, que diz que "execução em
fixture e correções mecânicas são do agente; não há decisão humana
pendente". O texto é sedutor, mas o **conteúdo do critério restante**
(§1333 do plano) é:

> numa fixture sintética revisada em HOME temporário, executar
> inventário → backup → conversão → verificação/dry-run → apply →
> bridge/replay em SQLite, com cinco entradas na ordem 3→1→5→2→4,
> usando `MemoryAccess` real e o worker de recovery de produção.

A "execução" em si é mecânica, mas a **adaptação do harness** (a
questão real da Issue 0021) é:

- `JournalAccess` e `MemoryAccess` reais com camada de produção
  injetada — exige leitura cuidadosa de
  [`packages/opencode/src/positronic/journal/access.ts`](file:///home/bill/Projects/alternative-positronic/packages/opencode/src/positronic/journal/access.ts)
  e de [`packages/opencode/src/positronic/memory/access.ts`](file:///home/bill/Projects/alternative-positronic/packages/opencode/src/positronic/memory/access.ts)
  para entender quais layers montar e como. **Trabalho de leitura e
  design, não execução de comandos.**
- Worker de recovery de produção exercitado em `commit/replay` e
  publicação nos dois backends.
- Idempotência de replay verificada em `before/after` por entrada.
- Relatório `POSITRONIC_F3_STAGE_II_RECONCILE_2026-10-21.md` com
  contagens, idempotência, hashes dos testes, **sem payload de
  journal nem credenciais**.

A Issue 0021 prometeu "executar a matriz SQLite/Graphify definida no
harness; não há variável seletora de backend já disponível no teste
atual" — isso é o **contrário** do que a regra nova pediria. Não
há variável seletora porque ainda não foi implementada; implementar
significa trabalho adicional.

## Consequências

### 1. F3.0.1 inteiro (fixture CI + TUI Percival) diferido sem cobertura

A divisão que a Issue 0021 introduziu ("parte fixture CI mantida, parte
TUI Percival diferida") foi desfeita nesta Issue 0022:

- F3.0.1-parte-TUI já estava diferida (Issue 0021).
- F3.0.1-parte-fixture-CI agora também está diferida. As razões são
  técnicas (servidores por ID, bridge simulado, vault de `notes`),
  não de princípio — segue a mesma regra.

A frase da Issue 0021, "a parte fixture CI permanece como trabalho do
agente nesta sessão", é **revogada**.

### 2. F3.0.3 diferido sem cobertura

A frase da Issue 0021, F3.0.3 "**mantido** como trabalho da sessão
(... §1333 do plano é explícito ...)", é **revogada**. O mesmo
critério que diferenciou F3.0.3 do F3.0.2-stub (presença de texto
"trabalho do agente") não sobrevive ao teste de "trabalho adicional
concreto para executar".

A "execução" mecânica que sobraria é adapt-hararness → rodar 5
entradas → gerar relatório. Cada uma exige leitura de código de
produção e desenho de invariantes. A regra aplica.

### 3. F3 inteiro fechado sem execução nesta sessão

| Capítulo | Estado final |
|---|---|
| F3.0.1 | diferido sem cobertura (Issue 0021, revogado pela 0022) |
| F3.0.2 | fechado sem cobertura (Issue 0020) |
| F3.0.3 | diferido sem cobertura (Issue 0022) |
| F3.0.4 | diferido sem cobertura (Issue 0021) |
| F3.0.5 | diferido sem cobertura (Issue 0021) |

### 4. Cabeçalho dos capítulos atualizado no plano

A redação do plano §F3.0.1 e §F3.0.3 muda de "mantido como trabalho da
sessão" para "diferido sem cobertura" (mantendo o link para a Issue
0021 e adicionando link para esta 0022 onde for relevante). Sem
reabrir F3.0.4 e F3.0.5.

### 5. Por que isso é importante

A Issue 0021 cometeu o mesmo erro que o subagente em 2026-10-20:
classificou como "trabalho mecânico finito" itens cujo conteúdo real
exige trabalho de design. A diferença entre F3.0.2-stub (uma linha
`Effect.succeed` por turno) e F3.0.1-parte-fixture-CI (5 decisões de
design em 4 servidores diferentes) **não é trivial**. A regra nova não
faz distinção entre esses dois itens — mas a Issue 0021 sim, e essa
distinção não sobrevive à releitura do `run.ts`.

A correção honesta (esta Issue) fecha F3 inteiro em vez de continuar
abrindo exceções a cada item.

## Critérios de aceitação

1. Plano §F3.0.1 não tem mais referência a "mantido como trabalho da
   sessão"; o cabeçalho é "diferido sem cobertura".
2. Plano §F3.0.3 não tem mais "mantido como trabalho da sessão"; o
   cabeçalho é "diferido sem cobertura".
3. Plano §F3.0.1 "Trabalho restante" — os 2 itens "Mantido" (linhas
   inicias) são movidos para a seção "Diferido" do mesmo capítulo
   (junto com os itens `[~]` que já existiam).
4. Nenhuma referência textual "manter como trabalho da sessão" para
   F3.0.3 ou F3.0.1-parte-fixture-CI.
5. Issue 0021 não é apagada — fica como histórico da primeira
   tentativa de classificação, agora revogada.

## Estado da execução — 2026-10-21 UTC

- Recuo explícito das classificações da Issue 0021.
- Plano §F3.0.1 e §F3.0.3 ajustados para "diferido sem cobertura".
- F3 fechado sem mais execução nesta sessão.
- Aplicação não alterada — apenas Markdown e nova Issue.

## Não-objetivos

- Não reabrir nenhum capítulo F3.x com rationale novo.
- Não propor economia de escopo via simplificação (ex.: "manter só
  AgentMail"). A regra corta **execução**, não desenho.
- Não criar artifact residual no `tests/integration/mcp-local-image-smoke/`
  (já existe; não vou modificá-lo).
