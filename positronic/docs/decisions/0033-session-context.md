# ADR 0033 — Prompt e ciclo da sessão

> **Adendo E1, em implementação (2026-11-17):** a criação V2 admite uma
> verificação explícita `exact`: reutilização de ID compara os atributos com o
> evento original e rejeita conflito. Sem essa opção, preserva-se a adoção da
> sessão existente. A integração da TUI e a qualificação constam no Plano 1.
>
> **Adendo E4 (2026-11-19):** o runner V2 publica o evento durável
> `session.next.title.updated` na promoção do primeiro input elegível. O título
> é derivado localmente do texto do prompt — nunca raciocínio, output de tools
> ou secrets — com normalização e limite de 100 caracteres. O projetor só
> aplica o título enquanto ele ainda é o padrão de criação; rename manual
> prevalece em qualquer ordem e replay é idempotente. Filhos (`parentID`) não
> são titled. Falha de título é registrada e não bloqueia admissão nem o turno.
> `SessionInput.promoteSteers`/`promoteNextQueued` passam a devolver os inputs
> promovidos para que a derivação use exatamente o input promovido.

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Identidade, projeto ativo, recall e sinais de atividade precisam alcançar cada turno sem perder o contrato de admissão V2.

## Decision

Preservar os patches de prompt, system e processor e os contratos de sessão; a fachada concentra imports dos produtores próprios.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `session-context`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/opencode/test/session/system.test.ts`
- `packages/opencode/test/session/prompt.test.ts`
- `packages/core/test/session-runner.test.ts`
- `packages/core/test/session-create.test.ts`
- `packages/core/test/session-projector.test.ts`
- `packages/core/test/session-title.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Extrair a composição por turno para uma extensão pública upstream após provar equivalência.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — Stage-2 (2026-11-02)

A [ADR 0053](./0053-trusted-vps-mcp-policy.md) registra as decisões aprovadas
para VPS dedicada, identidade/lock, hardening e chamadas MCP. A execução, os
checks e os limites de qualificação ficam no plano Stage-2 ativo.

## Adendo — A-007 / E1 (2026-11-04)

O [contrato Stage-2 §29](../plans/closed/2026-10-27-stage-2-remediation-plan.md#29-a-007-e1--contrato-e-composição-da-integração-v2-2026-11-04)
preserva admissão, coordenador process-local e um `llm.stream` por turno.
Resultados MCP, inclusive `isError`, devem atravessar settlement, publicação e
replay sem perder conteúdo estruturado ou anexos suportados. O schema durável
já admite conteúdo e estrutura no estado de erro; a publicação e a projeção
atuais ainda precisam preservá-los. Não há novo loop de execução, retry de
efeito incerto ou autorização pelo registro. Implementação e provas são E2–E4.


## Adendo — A-007 / E2 (2026-11-04)

Implementação entregue conforme E1: extensão canônica Location-scoped,
composição com o gestor compartilhado da aplicação, chamada protegida e
preservação de erros no histórico durável. A evidência focal usa MCP stdio real
e provedor simulado; a matriz E3 e a prova com LLM real E4 permanecem pendentes.
Contrato aplicado, arquivos e limites no [Stage-2 §30](../plans/closed/2026-10-27-stage-2-remediation-plan.md#30-a-007-e2--descoberta-e-execução-mcp-no-v2-2026-11-04).

## Adendo — issue 0035 (2026-11-13)

O roteamento de comandos de sessão rejeita argumentos não vazios em
`/projects-list` antes de construir ou enviar o prompt. A integração
autoritativa e a distinção de origem para abertura continuam pendentes no
[plano 0035](../plans/deprecated/POSITRONIC_ISSUE_0035_PROJECT_SLASH_REGISTRY_PLAN.md).

## Adendo — placement transacional de sessão (2026-11-14)

O core passa a possuir a operação genérica `SessionPlacement.transition`.
Ela recebe uma seleção opaca já resolvida pelo adapter, localização, `projectID`,
subpath, `requestID` estável e revisão esperada; não importa `Projects`, não
aceita IDs upstream fornecidos como prova pelo cliente e não conhece policy de
capsule. O adapter Positronic resolve e valida capsule/worktree com
`ProjectV2` antes da chamada e a revalida sob a exclusão imediatamente antes
do commit.

A implementação persistirá um evento versionado `PlacementChanged` e
projeções aditivas de vínculo, revisão e recibo. Uma transação atualiza a
localização, `projectID`, vínculo, revisão e reset de epoch; o recibo é
indexado por `(sessionID, requestID)` e armazena hash do payload canônico.
Retry com o mesmo hash devolve o mesmo resultado antes da comparação de
revisão; mesmo request ID com outro payload ou revisão obsoleta conflita.
Ausência de projeção significa sessão legada, não migração automática.

`SessionPlacementGuard` será process-global e por sessionID. Sob uma ordem
única `SessionAdmission` → guard, ele reserva admissão/início e término de
drain e serializa o commit da transição. A troca recusa sessão ativa, inbox
pendente e revert staged; não mantém o lock durante execução de modelo. Após
uma troca, snapshots de arquivos e forks não podem restaurar a localização
anterior sem validação de compatibilidade. O Journal é posterior ao commit:
falha nele retorna aviso parcial e nunca desfaz placement confirmado. O recibo
é um `JournalEntry:SessionPlacement` criado exclusivamente pelo servidor após o
commit: sua delegação runtime é limitada a sessão, request ID, revisão e target,
e o bundle aceita somente esse tipo canônico. Ele exige os grants vigentes de
leitura, proveniência e append; ausência deles resulta em `not-configured` e
falha posterior em `journal-failure-after-open`, sem alterar a seleção.

As fontes incorporadas previstas pertencem às famílias já auditadas:
`packages/core/src/session/{placement-guard,projector,sql,store,execution/*}`
e `packages/schema/src/session-event.ts` em `session-context`; os adapters
`packages/opencode/src/positronic/project-context.ts`, routes/handlers e
testes HTTP em `http-sdk`. Ao alterar qualquer fonte incorporada, P2 deve
regenerar `positronic/upstream/patches.json` e patches com
`python3 positronic/scripts/positronic-fork.py catalog`, e verificar com o
mesmo script; este adendo, por ser somente decisão, não altera o catálogo.

## Adendo — OAuth ChatGPT no runner V2

As conexões OpenAI criadas pelos métodos OAuth ChatGPT usam a rota Responses
do Codex, com o token e o identificador de conta no cabeçalho e sem aceitar
um endpoint de catálogo alternativo. O corpo usa instruções separadas,
`store: false` e o modelo selecionado. Chaves API e outros providers mantêm
suas rotas existentes. O plano 7 registra a qualificação e seus limites.

## Adendo — falha de preparação do turno V2

Antes de iniciar um step, a falha de preparação publica o evento durável
`session.next.preparation.failed` com os IDs dos inputs admitidos envolvidos,
código e mensagem sanitizada. A projeção disponibiliza o resultado para leitura
e replay sem enviá-lo como contexto ao modelo. A admissão, promoção e o retry
exato mantêm seus contratos; a apresentação pela TUI é qualificada em E7 no
plano da issue 0041.

## Adendo — projeção leve da listagem de sessões (2026-11-20)

A listagem de sessões passa a projetar no SQL apenas as colunas que a lista
consome. A linha completa deixa de ser lida e decodificada para ter o payload
removido depois: `summary_diffs` (os patches do resumo) e o payload de `revert`
(o diff guardado de uma sessão com revert pendente) ficam com o caminho de
detalhe e com as rotas que os exigem. A projeção preserva as contagens do
resumo (`additions`, `deletions`, `files`), a ordenação por `time_updated` e
`id`, os filtros, o escopo por workspace e a paginação.

A listagem V2 (`SessionV2.list`) deixa de ler as colunas que a info projetada
nunca consome (`summary_*`, `metadata`, `permission`, `share_url`, `slug`,
`version`, `placement_*`). A info projetada é a mesma, portanto o contrato
público V2 não muda. O `revert` continua na listagem V2 porque integra o
schema `SessionV2.Info`; o recorte do payload de `revert` para essa listagem
permanece pendente e não é decidido aqui.

O caminho de detalhe (`Session.get`) e a resposta legada da listagem continuam
disponíveis: no V1 a projeção leve é opt-in e a listagem padrão não muda. Os
testes do pacote opencode cobrem a igualdade de IDs, ordem e paginação entre as
projeções, a ausência do payload pesado na projeção leve e a presença do
payload original no detalhe.

## Adendo — filtro de tipos na origem do fluxo de eventos da sessão (2026-11-21)

A visão pública de eventos da sessão (`session.events`) passa a pedir ao
serviço de eventos apenas os tipos duráveis do manifesto da sessão, e a
leitura aplica o filtro no SQL em vez de descartar eventos depois de
materializá-los. A visão fica alinhada à consulta já paginada
`session.history`, que usa o mesmo manifesto.

A retomada passa a acompanhar o progresso real da consulta: com filtro na
origem, as sequências não são contíguas e o cursor do consumidor é a última
sequência entregue, nunca um número assumido. A ordem, o opt-in e a revisão
pública permanecem os mesmos; a mudança é do caminho de leitura.

Detalhes e medição estão no [plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — leitura V1 do contexto encerrada na fronteira de compactação (2026-11-21)

A construção do contexto de uma sessão no V1 deixa de ler o histórico
inteiro. `MessageV2.readCompacted` percorre as páginas da mensagem mais
recente à mais antiga, com a ordenação e o cursor da consulta V1, e interrompe
na fronteira de compactação: depois do resumo concluído e da cauda retida
exigida, as páginas anteriores não são lidas e suas partes não são
hidratadas. O estado do filtro atravessa as páginas; uma solicitação de
compactação sem resumo concluído não é fronteira e a sessão continua sendo
lida por inteiro.

O contexto entregue ao modelo não muda: mesmos IDs, mesma ordem cronológica,
mesmo conteúdo e o mesmo fallback quando não há compactação válida. A mudança
é do caminho de leitura e vale para o consumo de contexto; os leitores que
pedem o histórico completo (`MessageV2.stream`, `Session.messages`,
`MessageV2.page`) continuam lendo a sessão inteira. O SQLite histórico, o
esquema do banco e o fluxo de execução V2 não mudam.

A regressão está em `packages/opencode/test/session/messages-pagination.test.ts`
(bloco `MessageV2.readCompacted`); a medição e os limites estão no
[plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — contexto V2 preparado sem cópias integrais (2026-11-21)

A preparação do contexto de um turno V2 deixa de materializar a sessão inteira
três vezes. `SessionHistory.openReader` abre um leitor sobre a janela projetada
da sessão e fixa, ao abrir, a fronteira de compactação e a sequência superior;
`SessionHistory.forEachEntryPage` percorre essa janela por sequência, em
páginas, e `SessionRunnerContext.build` transforma cada página em mensagens de
provider e a libera antes da página seguinte. O histórico bruto, o histórico
decodificado e a representação do provider deixam de coexistir: só as
mensagens de provider acumulam, porque o request final precisa delas.

A seleção visível é a mesma da leitura única que a fase substitui: a
fronteira de compactação e a época do contexto continuam decidindo o que
entra, inclusive as atualizações de contexto que a época exige antes da
fronteira. A sequência superior fixada na abertura do leitor faz a janela
consistente enquanto o turno corre: mensagens escritas durante o turno não
entram no contexto.

O request é dimensionado antes de ser montado
(`SessionCompaction.estimateRequest`): o valor é o mesmo de
`Token.estimate(JSON.stringify({system, messages, tools}))`, mas um elemento por
vez, sem serializar o request inteiro como uma segunda cópia do contexto. O
request que seria compactado não é montado: a compactação lê a mesma janela
pelo mesmo leitor, e o turno recomeça com o contexto compactado. A releitura da
projeção a cada continuação, a sequência de tools, a semântica de steering e a
chamada única a `llm.stream(request)` por turno de provider permanecem.

A regressão está em `packages/core/test/session-runner-context.test.ts` e no
caso `compacts and continues after a tool with the same context selection and
request order` de `packages/core/test/session-runner.test.ts`; a medição e os
limites estão no
[plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — resumo do turno lido pelas mensagens do turno (2026-11-21)

A geração do resumo V1 não hidrata mais a sessão inteira. `MessageV2.get`
lê a mensagem do turno e `MessageV2.children` lê os filhos pelo `parentID` com
consulta no SQL, de modo que as partes das demais mensagens da sessão não são
decodificadas. O par de snapshots que delimita a mudança vem dessas
mensagens, e não de uma varredura da sessão.

`SessionSummary.summarize` e `SessionSummary.diff` passam a usar essa
leitura. `SessionSummary.diff` aceita o campo opcional `file`: sem ele
devolve a prévia guardada no resumo da mensagem; com ele recalcula o diff
detalhado de um arquivo a partir do par de snapshots do turno, sem
materializar os demais arquivos da mudança.

A ordem, as contagens e o par de snapshots são os mesmos. A regressão está
em `packages/opencode/test/session/summary-turn.test.ts`; a medição e os
limites estão no
[plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — teto de settlement da ferramenta local (2026-11-24)

Uma chamada de ferramenta local que nunca retorna precisa falhar de forma
durável, com `finish` `error` e `time.completed`, para o drain liberar a
admissão do prompt seguinte. O teto é de 2 minutos, o mesmo da ferramenta de
shell, e essa é a invariável de produção.

O fixture nativo precisa da mesma falha em segundos para reproduzir a
condição inicial da issue 0043. `toolSettlementTimeout()`, em
`packages/core/src/session/runner/llm.ts`, resolve o teto no momento do uso e
lê `POSITRONIC_FIXTURE_TOOL_SETTLEMENT_TIMEOUT_MS`. O valor só encurta o
teto; qualquer valor fora do intervalo de 1 ms a menos de 120.000 ms mantém
os 2 minutos. A invariável vale em qualquer ambiente e a variável não é um
ajuste de runtime suportado: produção não a define e ela não consta do
contrato de variáveis de ambiente.

A regressão está em `packages/core/test/session-runner.test.ts`, nos casos
`keeps the settlement ceiling when the fixture override is out of range` e
`fails a read that never returns at the fixture settlement ceiling`. A
fonte incorporada mudou, então `positronic/upstream/patches.json` e os
patches foram regenerados com
`python3 positronic/scripts/positronic-fork.py catalog` e verificados com o
mesmo script. A execução e os limites estão no
[plano 11](../plans/closed/11-POSITRONIC_ISSUE_0043_TOOL_TURN_AND_SESSION_LIST_PLAN.md).

## Adendo — admissão durante execução (2026-11-25)

O drain mantém ownership process-local da sessão, mas segura o guard de
placement apenas enquanto lê a Location. Admissão e mudança de placement
continuam serializadas pelo mesmo guard; o coordenador ativo e o inbox pendente
impedem a mudança de placement. A seleção de inputs para preparação e promoção
usa um único corte. A distinção de origem e a elegibilidade de agendas ainda
dependem do trabalho registrado na [Fase 2 do plano 15](../plans/15-POSITRONIC_SCHEDULE_V2_TARGETS_PLAN.md).
