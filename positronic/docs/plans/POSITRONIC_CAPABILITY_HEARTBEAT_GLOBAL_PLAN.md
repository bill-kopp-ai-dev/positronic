# POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN

> **Status:** Implementado em 2026-10-03. GH6 concluído com testes focados, typecheck, documentação gerada e smoke de disparo/reinício em `POSITRONIC_HOME` temporário. A checagem de workspace usou query remota simulada; não foi iniciado um host remoto separado.
> **Data da revisão:** 2026-10-03
> **Owner:** `@positronic/heartbeat`, `packages/opencode` e `@opencode-ai/tui`
> **Escopo:** uma definição de heartbeat por `POSITRONIC_HOME`, executada pelo `opencode serve`.
> **Decisões relacionadas:** [0003](../decisions/0003-server-mode.md), [0006](../decisions/0006-permissive-default.md), [0011](../decisions/0011-policy-hierarchy.md), [0017](../decisions/0017-global-agent-runtime.md) e [0019](../decisions/0019-heartbeat.md).
> **Planos relacionados:** [heartbeat v1](./POSITRONIC_CAPABILITY_HEARTBEAT_PLAN.md), [presets](./POSITRONIC_CAPABILITY_HEARTBEAT_PRESETS_PLAN.md) e [schedule workshop](./POSITRONIC_CAPABILITY_SCHEDULE_WORKSHOP_PLAN.md).

## 0. Decisão e limites

Substituir o heartbeat configurado por sessão por **um heartbeat opt-in por `POSITRONIC_HOME`**. Ele continua acordando no loop do servidor e usa um contexto de execução interno e durável do agente, independente das sessões de conversa abertas pelo operador. O operador pode configurar, consultar, pausar, retomar e remover essa única definição pela TUI, CLI, slash command ou HTTP.

Uma definição v1 por sessão **não vira** uma definição global automaticamente. O v2 começa desconfigurado até um novo `set`, evitando que um prompt feito para determinada sessão passe a atuar sobre todas as sessões. Os arquivos e as linhas SQLite v1 permanecem intactos e fora das consultas v2, para permitir inspeção ou recuperação manual. A documentação de migração deve explicar a mudança e a remoção da API v1.

`@positronic/global-agent` fornece identidade e contexto, mas **não executa turnos nem registra tools**. `@positronic/schedule` também não despacha turnos. A execução precisa de integração explícita em `packages/opencode`; nenhuma lista de tools fictícias ou dispatcher de schedules faz parte deste plano.

### Resultado para o usuário

| Situação | Comportamento v2 |
|---|---|
| Abrir `/heartbeat-monitor` ou a aba Heartbeats de `/schedule-workshop` sem sessão selecionada | Consultar a mesma definição global; mostrar presets `o` e `e` quando vazia |
| Fechar ou arquivar uma conversa | O heartbeat e seu contexto de execução interno continuam disponíveis |
| Abrir várias conversas ou projetos | Há uma única janela de disparo por `POSITRONIC_HOME`; o turno não é injetado nessas conversas |
| Reiniciar `opencode serve` | Recuperar a definição, o histórico e a sessão interna; preservar a regra de no máximo uma admissão por janela |
| Haver apenas configurações v1 | Mostrar estado v2 vazio e orientar reconfiguração explícita |

## 1. Baseline verificado no checkout

- [`schema.ts`](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts) define `VERSION = 1`; `Definition`, `Run` e `SetInput` incluem `sessionID`. O intervalo mínimo é 60 segundos.
- [`paths.ts`](../../../source/opencode/packages/positronic-heartbeat/src/paths.ts) usa `$POSITRONIC_HOME/heartbeats/sessions/{sessionID}.md` e `$POSITRONIC_HOME/heartbeats/heartbeats.sqlite`.
- [`store.ts`](../../../source/opencode/packages/positronic-heartbeat/src/store.ts) cria `heartbeat_sessions` e `heartbeat_runs`, ambos indexados por sessão. `recover()` percorre `sessions/*.md` e reconstrói o índice. O frontmatter é um subconjunto próprio de YAML: linhas `chave: JSON.stringify(valor)`, com `schema_version` em snake case.
- [`service.ts`](../../../source/opencode/packages/positronic-heartbeat/src/service.ts) é um adaptador do `HeartbeatStore`. Não há `HeartbeatService` de classe nem `tick()` nesse pacote.
- [`runtime.ts`](../../../source/opencode/packages/opencode/src/heartbeat/runtime.ts) já faz polling a cada cinco segundos e é montado em [`server.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/server.ts). [`session-adapter.ts`](../../../source/opencode/packages/opencode/src/heartbeat/session-adapter.ts) valida a sessão configurada e chama `SessionPrompt.promptIfIdle` dentro de `InstanceStore.provide`.
- A API HTTP está dividida entre [`groups/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) e [`handlers/positronic.ts`](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts). O grupo aplica `WorkspaceRoutingMiddleware` e `InstanceContextMiddleware`; o roteamento pode encaminhar pedidos a outro workspace.
- O [`CLI`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-heartbeat.ts), os templates [`/heartbeat`](../../../source/opencode/packages/opencode/src/command/template/positronic/heartbeat.txt) e [`/hb`](../../../source/opencode/packages/opencode/src/command/template/positronic/hb.txt), e as descrições de [`command/index.ts`](../../../source/opencode/packages/opencode/src/command/index.ts) ainda exigem `--session` ou anunciam escopo de sessão.
- [`GlobalAgent.context()`](../../../source/opencode/packages/positronic-global-agent/src/service.ts) produz contexto para sessões comuns; quando há exatamente um projeto aberto, acrescenta a cápsula desse projeto. O turno global precisa de contexto explicitamente global para não herdar por acidente um projeto ativo.
- A TUI em [`heartbeat/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/heartbeat/layout.tsx) lê `sessionID` da rota. [`schedules/layout.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/schedules/layout.tsx) monta esse conteúdo na aba Heartbeats. A rota é registrada em [`routes.tsx`](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx).

## 2. Contrato de dados e compatibilidade

### 2.1 Definição e histórico v2

```text
Definition {
  schemaVersion: 2
  id: "hb_global"
  everyMs: inteiro >= 60_000
  prompt: string de 1 a 8_000 caracteres
  enabled: boolean
  revision: inteiro >= 1
  createdAt, updatedAt: timestamp
}
SetInput { everyMs, prompt }
Run {
  id, heartbeatID: "hb_global", executionSessionID: string | null,
  revision, scheduledFor, reservedAt, enteredAt, finishedAt,
  status, detail
}
```

`executionSessionID` identifica a conversa **interna** usada pelo turno; não é uma sessão selecionada pelo usuário. É nulo apenas se uma falha for registrada antes de obter a sessão interna. `WithNextRun` continua contendo `{ heartbeat, nextRunAt, lastRunAt }`. As razões de `HeartbeatError` e os limites de entrada permanecem os atuais.

O único arquivo de definição v2 é `$POSITRONIC_HOME/heartbeats/heartbeat.md`. O parser e o formatter devem validar o frontmatter v2, escrever atomicamente com permissões `0700` no diretório e `0600` no arquivo, e tratar um arquivo global inválido como `corrupt-definition` sem sobrescrevê-lo. `paths.ts` pode manter `sessions()` e `definition(home, sessionID)` somente como helpers de leitura/diagnóstico legado.

### 2.2 SQLite sem migração destrutiva

Manter `heartbeats.sqlite` e **criar tabelas v2 separadas**, por exemplo `heartbeat_global_state` e `heartbeat_global_runs`. A primeira tem uma única chave `hb_global`, hash da definição, próxima janela, último run e `execution_session_id` opcional. A segunda guarda histórico v2 e uma restrição de uma execução `reserved` ou `running` por heartbeat. As tabelas `heartbeat_sessions` e `heartbeat_runs` v1 não são alteradas, truncadas ou consultadas pelo runtime v2.

Evitar `ALTER TABLE ... ADD COLUMN scope` seguido de `DELETE WHERE scope != 'global'`: a tabela atual não possui `scope`, e um default global classificaria incorretamente linhas v1. Evitar também `INSERT ... VALUES (...)` sem colunas explícitas na nova tabela. Inicializar o schema em uma transação idempotente; a criação do índice v2 não deve depender da existência ou validade das definições v1.

`recover()` lê **apenas** `heartbeat.md` e as tabelas v2. Ele reconcilia o índice com o arquivo, encerra runs interrompidos e preserva a semântica v1 de janela *at most once*: uma reserva não admitida pode ser reembolsada; um turno já admitido não é reinjetado após crash. `clear()` remove a definição e o índice ativo, mas mantém histórico segundo a retenção atual. Definir tratamento para uma sessão interna ausente ou arquivada: recriá-la antes do próximo claim, sem reativar uma definição pausada.

Na primeira inicialização, detectar a presença de definições v1 **sem parseá-las como v2** e emitir um aviso único por processo com o caminho legado e a necessidade de novo `set`. Não renomear arquivos, não apagar linhas e não afirmar que houve migração de configurações. A v1 e a v2 podem coexistir no mesmo diretório e banco enquanto apenas o runtime v2 está ativo.

## 3. Execução global no servidor

O polling permanece em `packages/opencode/src/heartbeat/runtime.ts`, iniciado uma vez por processo servidor. Trocar `session-adapter.ts` por um adaptador global que use `InstanceStore.provide({ directory: paths.home }, ...)` ou outra localização global explícita e estável. O `POSITRONIC_HOME` deve existir antes de criar a instância. Não usar o diretório da requisição HTTP, o projeto aberto ou a sessão que abriu a TUI como localização de execução.

O adaptador precisa criar ou reencontrar **uma sessão interna durável**, marcada com metadado exclusivo do heartbeat global. Persistir seu ID no estado v2 e validar a marca e o diretório antes de reutilizá-lo. Na falha entre a criação da sessão e a gravação do ID, procurar a sessão marcada e reconciliar duplicatas, evitando um novo contexto em cada reinício. A sessão interna pode ser visível no inventário de sessões; a interface deve identificá-la como execução do heartbeat e impedir que um usuário a confunda com a conversa ativa.

Usar a admissão serializada existente (`SessionStatus`, `SessionRunState`, `SessionPrompt.promptIfIdle`) sob as permissões normais dessa sessão interna. Preservar a ordem: verificar sessão e disponibilidade, `claimDue()`, admitir o prompt, `markEntered()`, depois `completeRun()`; em corrida de ocupação, reembolsar a reserva. Preservar o timeout, o cancelamento apenas do turno que o heartbeat iniciou e o tratamento de crash do adaptador v1. Falha de localização ou do modelo deve produzir histórico/erro visível e não pausar silenciosamente uma definição atualizada depois do claim. A concorrência permitida para o heartbeat global é 1.

O prompt é uma instrução periódica no contexto **global** do agente. Adaptar a fonte [`system-context/positronic.ts`](../../../source/opencode/packages/opencode/src/system-context/positronic.ts) ou `GlobalAgent.context()` para que a sessão interna receba identidade, instruções globais e metadados de projetos, sem cápsula ou journal de um projeto escolhido apenas por haver um projeto aberto. Não injetar snapshots de todas as sessões no prompt. Para o agente poder avaliar trabalho pendente, garantir acesso de leitura à lista de sessões e aos schedules relevantes por APIs/tools reais do host, com limites de paginação e escopo de autorização definidos; inspecionar o registro atual e acrescentar as tools que faltarem, em vez de supor que `@positronic/global-agent` já as registre. Ações em uma sessão ou projeto específico devem passar pelas permissões existentes e validar o alvo. Nenhuma resposta é entregue automaticamente às outras sessões ou a canais externos.

## 4. Superfícies públicas

### 4.1 HTTP e roteamento

| Método | Path | Resposta |
|---|---|---|
| `GET` | `/experimental/positronic/heartbeat` | `{ heartbeat: WithNextRun | null }` |
| `PUT` | `/experimental/positronic/heartbeat` | `WithNextRun`; body `{ everyMs, prompt }` |
| `POST` | `/experimental/positronic/heartbeat/pause` | `WithNextRun` |
| `POST` | `/experimental/positronic/heartbeat/resume` | `WithNextRun` |
| `DELETE` | `/experimental/positronic/heartbeat` | `{ cleared: boolean }` |
| `GET` | `/experimental/positronic/heartbeat/history?limit=N` | `{ runs: Run[] }` |

Atualizar **paths, schemas, identificadores `experimental.positronic.heartbeat.*`, descrições e handlers** em `groups/positronic.ts` e `handlers/positronic.ts`; remover `params: SessionIDPath` dos seis endpoints. O `GET` vazio retorna `null`; `pause` e `resume` sem definição retornam 404. Preservar o mapeamento de `asHeartbeatError`: `invalid-input` 400, `missing` 404, `busy` 409, outros 500. Não criar endpoint `/refresh`.

O grupo HTTP inteiro aplica middleware de workspace. Incluir o prefixo global `/experimental/positronic/heartbeat` nas regras locais de [`server/shared/workspace-routing.ts`](../../../source/opencode/packages/opencode/src/server/shared/workspace-routing.ts) **antes** do planejamento de proxy remoto, ou isolar estes endpoints em um grupo de controle equivalente. A política deve cobrir GET, PUT, POST e DELETE, com ou sem `?workspace=`/`?directory=`. Essas dicas de workspace não podem selecionar outro `POSITRONIC_HOME`; rejeitá-las claramente ou ignorá-las de modo consistente. Remover do roteador a extração de `sessionID` do antigo path de heartbeat. Preservar a autenticação HTTP existente; remover apenas a validação `session.directory === instance.directory` específica da v1.

Após mudar o `HttpApi` público, seguir [`source/opencode/AGENTS.md`](../../../source/opencode/AGENTS.md): gerar o cliente a partir de `packages/client` com `bun run generate`; não editar código gerado manualmente. Atualizar consumidores e exemplos dos paths v1. Registrar que a API `/heartbeat/session/:sessionID` deixa de existir na v2, com orientação para configurar a definição global.

### 4.2 CLI e comandos conversacionais

Atualizar `opencode heartbeat {set,status,pause,resume,clear,history}` para operar o service global sem `--session`, sem consultar `Session.Service` e sem depender de `process.cwd()`. O texto em formato table deve dizer “Global” ou “Agent”, não “Session”. Preservar JSON com `{ heartbeat: null }` no status vazio e `{ runs: [...] }` no histórico. Os templates `/heartbeat` e `/hb` e suas descrições em `command/index.ts` precisam chamar a nova sintaxe e deixar explícito que o comando opera o host local; o slash command continua exigindo uma sessão conversacional para ser invocado, mas **não configura essa sessão**.

### 4.3 TUI

`HeartbeatContent` deixa de ler `api.route.current.params.sessionID`; seus fetches e mutações usam o path global. O estado vazio carrega e oferece `s`, `o` e `e` mesmo sem conversa ativa. Manter os presets OpenClaw 30m e Hermes 15m e o pré-preenchimento dos dialogs. Os comandos de pausa, retomada, remoção, histórico e F5 usam a mesma definição em `/heartbeat-monitor` e na aba Heartbeats de `/schedule-workshop`.

Preservar o gate de `active` para evitar atalhos da aba Heartbeats quando a aba Schedules ou a ajuda estiverem em primeiro plano. Não trocar `active={tab() === "heartbeats" && mode() === "browse"}` por um gate que ignore `mode()`; o diálogo já é controlado por `dialogOpen` e `onDialogChange`. `routes.tsx` pode deixar de passar `sessionID` especificamente na rota `/heartbeat-monitor`, mas deve preservar `returnRoute` e o comportamento das demais rotas. A alteração do keymap deve refletir apenas o estado vazio/carregado.

## 5. Incrementos de implementação

### GH0 — Decisão e contrato

- Atualizar a [ADR 0019](../decisions/0019-heartbeat.md) **antes da implementação**, pois sua decisão atual é explicitamente por sessão e adia o agente global. Registrar v1 como histórico, a sessão interna, a incompatibilidade deliberada das configurações antigas e a regra de entrega. Alinhar a ADR 0017 se o contexto global precisar de novo contrato.
- Definir os schemas v2 de `Definition`, `Run`, `SetInput` e `WithNextRun`, sem `sessionID` público. Documentar o namespace `experimental.positronic.heartbeat.*`.

### GH1 — Persistência

- Adicionar `definitionGlobal(home)`; manter acesso legado apenas para diagnóstico.
- Implementar parse/format v2 e as tabelas globais isoladas no mesmo SQLite. Atualizar `set/get/pause/resume/clear/history/due/claimDue/markEntered/refundClaim/skipAndPauseDue/completeRun/recover` para chave global e serialização de claims.
- Cobrir v1 coexistente, arquivo v2 corrupto, concorrência de `set`/`claimDue`, recuperação de runs, retenção, permissões de arquivo e idempotência de inicialização.

### GH2 — Runtime global

- Integrar a sessão interna marcada e durável, a localização em `POSITRONIC_HOME`, o contexto global, a consulta limitada de sessões/schedules e a admissão pelo runner existente. Definir e registrar explicitamente qualquer tool de consulta ausente.
- Testar reinício, sessão interna removida, ocupação concorrente, timeout, falha de criação e mudança de revisão durante a execução. Confirmar que outra sessão não recebe o turno.

### GH3 — HTTP e CLI

- Atualizar os seis contratos e handlers HTTP, roteamento local, extração de sessão do roteador e autenticação preservada.
- Atualizar CLI, templates `/heartbeat`/`/hb`, descrições e exemplos. Gerar o cliente conforme instrução do submódulo.
- Exercitar requests com workspace remoto selecionado para comprovar que a gestão atinge o `POSITRONIC_HOME` do servidor de controle.

### GH4 — TUI

- Remover a dependência de sessão em `heartbeat/layout.tsx`; manter o gate de aba/modo no workshop.
- Verificar rota dedicada, aba Heartbeats, presets, estados vazio/erro/carregando e histórico sem sessão ativa.

### GH5 — Documentação e migração operacional

- Atualizar o plano v1 e o plano de presets apenas nas referências que descreverem v1 como estado atual; preservar o histórico das entregas.
- Documentar os caminhos legados, a reconfiguração explícita e a remoção da API por sessão. Incluir instruções de inspeção/backup sem exclusão automática.

### GH6 — Verificação integrada

- Rodar testes focados nos diretórios dos pacotes modificados, nunca da raiz de `source/opencode`, e `bun typecheck` a partir de cada pacote conforme `source/opencode/AGENTS.md`. Rodar também `./positronic/scripts/positronic-typecheck.sh` e os hooks exigidos pelo fluxo de publicação.
- Fazer smoke em um `POSITRONIC_HOME` temporário: configurar pela TUI sem sessão ativa, observar `heartbeat.md`, esperar uma janela curta, confirmar um único run e a sessão interna; reiniciar o servidor e confirmar recuperação. Repetir com v1 coexistente e com `?workspace=` remoto.

## 6. Critérios de aceite

- [x] Há no máximo uma definição habilitada e um claim ativo por `POSITRONIC_HOME`; nada dispara antes do primeiro `set` v2.
- [x] V1 permanece no disco e SQLite, não é executada nem convertida automaticamente; o operador recebe orientação clara para reconfigurar.
- [x] Um run executa na sessão interna estável, com contexto e permissões globais, sem depender de sessão ou projeto aberto e sem enviar resposta a outras conversas.
- [x] Reinício mantém definição, histórico e regra *at most once*; falhas e arquivo corrompido são visíveis sem perda silenciosa de dados.
- [x] CLI, `/heartbeat`, `/hb`, seis endpoints HTTP, `/heartbeat-monitor` e a aba Heartbeats operam a mesma definição global.
- [x] Uma query de workspace remoto na TUI não desloca a operação global para outro host (checado na camada HTTP com `workspace=ws_missing`).
- [x] ADR 0019, documentação, testes focados, geração de cliente e typecheck refletem o contrato final.

## 7. Riscos e decisões explícitas

| Risco | Tratamento |
|---|---|
| Prompts v1 feitos para uma conversa atuarem globalmente | Sem conversão automática; novo `set` explícito |
| Duplicação da sessão interna após crash na criação | Metadado exclusivo, busca e reconciliação antes de criar outra |
| Contexto do único projeto aberto contaminar o turno global | Fonte de contexto global explícita para a sessão interna |
| Proxy por `?workspace=` encaminhar comandos globais | Regra de controle local para todo o prefixo HTTP e teste de roteamento remoto |
| Reserva e admissão competirem com pausa, clear ou restart | Transações e revisão verificadas antes de admitir; histórico terminal na recuperação |
| CLI local editar estado enquanto o servidor está ativo | SQLite com transações e busy timeout; `set`/`claimDue` serializados |
| Remoção da API e sintaxe v1 quebrar clientes | Documentar a mudança e atualizar clientes e templates gerados na mesma entrega |
