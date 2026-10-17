# Plan — Capability residuals: `project.*` + `skill.*` (F1.x / F4.x)

- **Status:** rascunho (consolidação pós-auditoria 2026-10-17)
- **Date:** 2026-10-17
- **Owner:** `@positronic/projects` + `@positronic/skill-workshop` + colaboradores por item
- **Capability namespaces:**
  - `experimental.positronic.project.*`
  - `experimental.positronic.skill.*` (`workshop.*` + `manage.*`)
- **ADRs vigentes:**
  [0004-ter — MCP local broker](../decisions/0004-ter-mcp-local-broker.md),
  [0007 — Projects registry](../decisions/0007-projects-registry.md),
  [0018 — Skill management](../decisions/0018-skill-management.md),
  [0013 — Skill workshop](../decisions/0013-skill-workshop.md)
- **Capability documents:**
  [`../capabilities/mcp-docker.md`](../capabilities/mcp-docker.md),
  [`../capabilities/project.md`](../capabilities/project.md),
  [`../capabilities/skill-workshop.md`](../capabilities/skill-workshop.md),
  [`../capabilities/skill-manage.md`](../capabilities/skill-manage.md),
  [`../capabilities/skills.md`](../capabilities/skills.md)
- **Planos de origem (arquivados em `closed/`):**
  - [PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) — itens 3 e 4
  - [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) — HTTP gaps (R3-R6)
  - [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) — smoke F3 (R7)
  - [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) — arquivado sem delegação (100% implementado)
  - [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — ADR 0019 (R8)
  - [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — aceite operacional (R9)
  - [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) — `tools/list` 3 servidores + reconexão (R9)

## Contexto e motivação

Auditoria cruzada realizada em 2026-10-17 contra o código real do submódulo
(`positronic-projects/` com 125 testes verdes, `positronic-global-agent/`,
`positronic-mcp-docker/`, `positronic-skill-workshop/` com 40 testes
verdes, `packages/opencode/test/server/positronic-skill.test.ts` com 25
pass / 59 expect, `packages/tui/test/.../skills-wireframes.test.tsx` com
17 pass / 17 snapshots) consolidou o status de **6 planos**:

| Plano de origem | Estado pós-auditoria |
|---|---|
| [PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) | 2 de 4 itens resolvidos (duplicata `/projects`, persistência `state.json`); itens 3 e 4 ainda em aberto → **delegados aqui** |
| [PROJECTS_DELETE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) | 100% implementado; arquivado em 2026-10-17 |
| [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) | ~85% implementado; gaps HTTP documentados → **delegados aqui** |
| [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) | Runtime concluído; smoke pós-instalador delegado ao F3 → **delegado aqui** |
| [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) | 100% implementado; smoke de descoberta coberto por `test/cli/acp/skills.test.ts`. Arquivado em 2026-10-17 **sem delegação**. |
| [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) | F4 concluído; 8 gaps saneados em 2026-09-22; 4 "Próximas etapas" revisadas: 3 resolvidas, 1 backlog (ADR 0019 — `process.exitCode` preservation) → **delegado aqui** |
| [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) | v2 concluída; E0-E4 entregues (managed/HTTP/TUI 28+14+2 testes verdes, 4 endpoints `preview-apply` tipados); 1 item genuíno (aceite operacional ponta a ponta dos 4 servidores pela TUI real) → **delegado aqui** |
| [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) | implementação concluída; mecanismo `refreshKey` de atualização sem reinício implementado; 1 item genuíno (`tools/list` para AgentMail/Deep Research/Notes + reconexão em sessão ativa) → **delegado aqui** |

Os cinco planos com pendências remanescentes foram arquivados em
`closed/` para reduzir ruído na raiz de `plans/`. Este plano concentra
os **9 itens em aberto** que sobraram da auditoria, com priorização
sugerida.

## Escopo

### Dentro

1. Reconciliação com `Project.Service` upstream (PROJECTS_PLAN item 3)
2. Capability `experimental.positronic.project.list.orphans` (PROJECTS_PLAN item 4)
3. Endpoint HTTP `POST /experimental/positronic/projects/clone` (PROJECTS_CLONE_PLAN gap 1)
4. Endpoint HTTP `POST /experimental/positronic/projects/clone/analyze` (PROJECTS_CLONE_PLAN gap 2)
5. Handler HTTP para `clone` em `httpapi/handlers/positronic.ts` (PROJECTS_CLONE_PLAN gap 3)
6. Smoke test HTTP de `clone` (PROJECTS_CLONE_PLAN gap 4)
7. Smoke pós-instalador do resolver padrão (PROJECTS_DEFAULT_PATH, delegado ao F3)
8. ADR 0019 — `process.exitCode` preservation como efeito da `FormatError` global (SKILLS_REFACTOR_EXECUTION_PLAN §"Próximas etapas" item 2)
9. Smoke E2E MCP dos 4 servidores do Percival Bench em sessão Positronic ativa (consolidado dos itens em aberto de MCP_PLAN §8 e MCP_SCOPE_TRANSITION_PLAN §7)

### Fora

- Itens já concluídos nos planos de origem (itens 1 e 2 do PROJECTS_PLAN, todos os itens do PROJECTS_DELETE_PLAN, todos os componentes já entregues do PROJECTS_CLONE_PLAN, ISSUE_0011 inteiro, 8 gaps saneados do SKILLS_REFACTOR_EXECUTION_PLAN).
- Implementação do installer F3 em si (pertence ao [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)).
- Smoke de "carga via LLM stub" do ISSUE_0011 (P3 backlog, não genuinamente em aberto — teste determinístico já cobre).
- Smoke de `tools/list` para Khan Calendar do SCOPE_TRANSITION_PLAN §6 (já executado em 2026-10-02).

## Itens em aberto

### R1. Reconciliação com `Project.Service` upstream

**Origem:** PROJECTS_PLAN §"Mudanças propostas" item 3.
**Prioridade:** P3 (backlog). Complexidade média-alta, depende de upstream.

**Problema:** quando uma sessão V2 abre um worktree, o `Project.Service`
upstream marca um projeto diferente do que o registry positronic tem como
ativo. Hoje não há reconciliação: estado persistido (`state.json`) e
`OPENCODE_PROJECT` podem divergir.

**Pendências atuais:**

- [ ] Identificar o hook upstream correto (`SessionV2.start`,
      `Project.bootstrap`, ou outro) — código upstream vive em
      `source/opencode/packages/opencode/src/project/project.ts` e
      `source/opencode/packages/opencode/src/session/prompt.ts`.
- [ ] Decidir a precedência final (sessão V2 > `OPENCODE_PROJECT` >
      estado persistido > nada) e documentar na ADR 0007 §6.
- [ ] Implementar reconciliação no `RegistryImpl` (novo método ou
      extensão de `restore()`) ou num hook de eventos do Global Agent.
- [ ] Atualizar ADR 0007 §6 com a precedência final.
- [ ] Testes de integração: abrir worktree via sessão V2, validar que
      `RegistryImpl.opened()` reflete a escolha upstream.

**Critério de aceite:**

- Sessão V2 abre worktree → `RegistryImpl.opened()` retorna
  `[<worktree>]`.
- `OPENCODE_PROJECT` apontando para path diferente do estado
  persistido → `RegistryImpl.opened()` retorna `[<OPENCODE_PROJECT>]`.
- Estado persistido sozinho → `RegistryImpl.opened()` retorna
  `[<state.json.activeProjectPath>]`.

**O que precisamos para fechar:**

1. Investigar `SessionV2.start` e `Project.bootstrap` para identificar
   o hook correto.
2. Decidir local da reconciliação: `RegistryImpl` (mais coeso) ou
   `GlobalAgent.context()` (já invoca `restore()`).
3. Implementar conforme a decisão, com testes de integração.
4. Atualizar ADR 0007 §6 (precedência documentada).

**Recomendação:** abrir item de backlog em F1.x. Sem bloqueios novos,
mas sem owner. Vincular ao trabalho de F3 (installer) ou a um
subprojeto de "session/positronic integration".

---

### R2. Capability `experimental.positronic.project.list.orphans`

**Origem:** PROJECTS_PLAN §"Mudanças propostas" item 4.
**Prioridade:** P2. Trabalho pequeno (~50 linhas + testes).

**Problema:** capsules inválidas (path órfão, JSON corrompido) ficam
invisíveis para o operador. Hoje o `list()` reporta-as inline via
`issue` no `ProjectListItem` (vide `positronic-projects/src/registry.ts`
linhas 373-380), mas não há um comando dedicado para varrer e listar.

**Pendências atuais:**

- [ ] Decidir: implementar método dedicado `orphans()` ou apenas
      documentar o uso do `list().filter(item => item.issue)` na
      capability doc?
- [ ] Se decidido implementar método: adicionar
      `orphans(): Effect<readonly {projectRoot, issue}[]>` à
      `Interface` e `RegistryImpl`.
- [ ] Adicionar CLI `opencode projects orphans`.
- [ ] (Opcional) slash command `/projects-orphans` com sugestão de
      `projects delete <name>` para limpeza.
- [ ] Atualizar `@example` no TSDoc e regenerar
      `docs/capabilities/project.md`.
- [ ] Testes em `registry.test.ts`.

**Critério de aceite:**

- `opencode projects orphans` retorna lista de paths em
  `$POSITRONIC_PROJECTS/Projects/` que não têm capsule válida.
- Saída inclui `{ projectRoot, issue }` por item.
- Cap doc `experimental.positronic.project.list.orphans` regenerada.

**O que precisamos para fechar:**

1. Decisão sobre escopo (método dedicado vs filtro).
2. Implementação do método (se decidido).
3. CLI + (opcional) slash.
4. Regeneração da cap doc.
5. Testes.

**Recomendação:** implementar método dedicado. O custo é pequeno e
habilita uso futuro em `projects delete` para bulk cleanup.

---

### R3. Endpoint HTTP `POST /experimental/positronic/projects/clone`

**Origem:** PROJECTS_CLONE_PLAN §"API contract" + §"Status atual e gaps em aberto" item 1.
**Prioridade:** P1. Parity HTTP — bloqueia clients remotos.

**Problema:** o CLI chama `RegistryImpl.clone()` diretamente, mas
clients remotos (TUI server-mode, integrações externas) não têm como
invocar `clone` por HTTP. O `httpapi/groups/positronic.ts` já tem
parity para `delete`, `tree`, `file`, `open`, `close`, mas falta
`clone`.

**Pendências atuais:**

- [ ] Adicionar schema `CloneProjectInput = CloneInput` (já existe em
      `positronic-projects/src/clone.ts`) e `CloneProjectResponse =
      ProjectSummary` ao
      `httpapi/groups/positronic.ts`.
- [ ] Adicionar `PositronicPaths.cloneProject: "/experimental/positronic/projects/clone"`.
- [ ] Adicionar `HttpApiEndpoint.post("cloneProject", ...)` ao grupo
      positronic.
- [ ] Mapear errors: `invalid-url` → 400, `git-missing` → 503,
      `already-exists` → 409, `clone-failed`/`checkout-failed` →
      500, `io` → 500.
- [ ] Anotação OpenAPI com `identifier:
      experimental.positronic.project.clone`.

**Critério de aceite:**

- `POST /experimental/positronic/projects/clone` com body
  `CloneInput` retorna `ProjectSummary` em sucesso.
- Erro `already-exists` retorna 409.
- Cap doc `experimental.positronic.project.clone` regenerada.

**O que precisamos para fechar:**

1. Adicionar schema e endpoint no grupo positronic.
2. Mirror do handler em `httpapi/handlers/positronic.ts`
   (item R5).
3. Smoke test HTTP (item R6).

**Recomendação:** executar junto com R4-R6 num PR único. Estimativa:
~80 linhas + handler + teste.

---

### R4. Endpoint HTTP `POST /experimental/positronic/projects/clone/analyze`

**Origem:** PROJECTS_CLONE_PLAN §"New read-only capability" + §"Status atual e gaps em aberto" item 2.
**Prioridade:** P1. Parity HTTP.

**Problema:** mesma lacuna de R3, mas para o método read-only
`analyzeClone`. Usado pela skill `project-bootstrap` para pre-fill de
questions 5-6.

**Pendências atuais:**

- [ ] Adicionar schema `CloneAnalyzeInput = { projectRoot: string }` e
      `CloneAnalyzeResponse = CloneAnalysis` ao
      `httpapi/groups/positronic.ts`.
- [ ] Adicionar `PositronicPaths.cloneProjectAnalyze: "/experimental/positronic/projects/clone/analyze"`.
- [ ] Adicionar `HttpApiEndpoint.post("cloneProjectAnalyze", ...)`.
- [ ] Anotação OpenAPI com `identifier:
      experimental.positronic.project.clone.analyze`.

**Critério de aceite:**

- `POST /experimental/positronic/projects/clone/analyze` com body
  `{ projectRoot }` retorna `CloneAnalysis`.
- Erro de I/O retorna 500.

**O que precisamos para fechar:** análogo a R3, mas trivial (sem
network, sem mutação).

---

### R5. Handler HTTP em `httpapi/handlers/positronic.ts`

**Origem:** PROJECTS_CLONE_PLAN §"Status atual e gaps em aberto" item 3.
**Prioridade:** P1. Mirror do handler.

**Problema:** os endpoints R3 e R4 precisam de handlers que invoquem
`RegistryImpl.clone()` e `RegistryImpl.analyzeClone()`. Hoje não há
handler correspondente em
`source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`.

**Pendências atuais:**

- [ ] Adicionar handler `cloneProject(input: CloneInput)` que:
      1. `yield* Projects.Service` para obter o registry.
      2. `yield* registry.clone(input)`.
      3. Mapear `CloneError` para HTTP status conforme R3.
      4. Retornar `ProjectSummary`.
- [ ] Adicionar handler `cloneProjectAnalyze(input:
      CloneAnalyzeInput)` análogo.

**Critério de aceite:** handlers compilam e respondem corretamente
(vide smoke test R6).

**O que precisamos para fechar:** implementar conforme schema dos
endpoints R3 e R4.

---

### R6. Smoke test HTTP de `clone` e `clone.analyze`

**Origem:** PROJECTS_CLONE_PLAN §"Status atual e gaps em aberto" item 4.
**Prioridade:** P1. Cobertura de teste.

**Problema:** não há teste HTTP para os novos endpoints. Outros
endpoints positronic têm cobertura em
`packages/opencode/test/server/httpapi-positronic-*.test.ts` (ex.:
`httpapi-positronic-schedule.test.ts`).

**Pendências atuais:**

- [ ] Criar
      `packages/opencode/test/server/httpapi-positronic-projects-clone.test.ts`.
- [ ] Casos de teste:
      - `POST /clone` com URL válida → 200 + `ProjectSummary`.
      - `POST /clone` com `already-exists` → 409.
      - `POST /clone` com URL inválida → 400.
      - `POST /clone/analyze` em path existente → 200 + `CloneAnalysis`.
      - `POST /clone/analyze` em path inexistente → 404 ou 500.

**Critério de aceite:** 5 casos passam em `bun test`.

**O que precisamos para fechar:** arquivo de teste + casos. Estimativa:
~150 linhas.

---

### R7. Smoke pós-instalador do resolver padrão (delegado ao F3)

**Origem:** PROJECTS_DEFAULT_PATH_PLAN §"Histórico" — última linha
pendente.
**Prioridade:** P3. Depende do installer F3.

**Problema:** o runtime do resolver padrão (`$HOME/Projects` em dev e
prod) foi validado em HOME real (vide histórico do plano), mas o
installer F3 que cria HOME de usuário alvo e invoca `paths.projects`
em produção ainda não foi implementado.

**Pendências atuais:**

- [ ] Aguardar entrega do installer F3
      ([POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md)).
- [ ] Rodar smoke pós-install em HOME de usuário alvo:
      - `paths.projects` retorna `$HOME` (sem `Projects/Projects`).
      - `projects create` cria capsula em `$HOME/Projects/<name>/`.
      - `projects list` descobre capsula criada.
- [ ] Atualizar histórico do `POSITRONIC_DEFAULT_PATH_PLAN.md`
      (arquivado em `closed/`) marcando como concluído.

**Critério de aceite:** smoke pós-instalador documentado com data e
commit hash, em HOME de usuário real (não isolado).

**O que precisamos para fechar:**

1. F3 entregar installer (escopo fora deste plano).
2. Smoke executado contra HOME real.
3. Histórico atualizado.

**Recomendação:** nenhuma ação aqui agora. Depende exclusivamente do
F3.

---

### R8. ADR 0019 — `process.exitCode` preservation como efeito da `FormatError` global

**Origem:** SKILLS_REFACTOR_EXECUTION_PLAN §"Próximas etapas" item 2
(2026-09-22 saneamento). Bug latente descoberto e corrigido durante o
saneamento da F4: o catch global em `packages/opencode/src/index.ts`
sobrescrevia `process.exitCode = 1` sempre, perdendo o `exitCode`
específico do `CliError` (incluindo o `4` para
`forbidden-global-action`). A correção foi aplicada localmente ao
index.ts, mas não foi formalizada como decisão de design
cross-cutting.

**Prioridade:** P3 (backlog editorial). Decisão arquitetural,
sem bloqueio.

**Problema:** cada handler CLI precisa agora lembrar de preservar o
exit code produzido por `FormatError`/`CliError`. Sem uma ADR que
formalize o contrato, novos endpoints podem reintroduzir o bug.

**Pendências atuais:**

- [ ] Redigir proposta de ADR 0019 no formato canônico do projeto
      (Status, Date, Deciders, Context, Decision, Alternatives
      Considered, Consequences). Estrutura conforme
      `positronic/docs/decisions/0018-skill-management.md`.
- [ ] Documentar o contrato: "toda chamada que produza um erro via
      `FormatError` deve preservar `process.exitCode` em vez de
      sobrescrever para `1`".
- [ ] Validar a proposta com o histórico do bug (commit do saneamento
      2026-09-22 + antes/depois do catch em `index.ts`).
- [ ] Indexar ADR 0019 em `positronic/AGENTS.md` (se aprovada).
- [ ] Considerar smoke test automatizado em
      `packages/opencode/test/cli/exit-code-preservation.test.ts`
      que valide que `forbidden-global-action` → `exit 4`,
      `invalid-input` → `exit 2`, etc.

**Critério de aceite:**

- ADR 0019 criada em `positronic/docs/decisions/0019-process-exitcode-preservation.md`.
- ADR referenciada no AGENTS.md (se aprovada).
- Teste automatizado cobrindo pelo menos 3 exit codes específicos
  (`forbidden-global-action`, `invalid-input`, `not-found`).

**O que precisamos para fechar:**

1. Investigar `FormatError` em `packages/opencode/src/cli/format-error.ts`
   (ou equivalente) para entender o contrato atual.
2. Investigar o catch global em `packages/opencode/src/index.ts`
   linhas que hoje preservam o exit code (a correção do saneamento).
3. Redigir ADR 0019.
4. (Opcional) adicionar teste automatizado.

**Recomendação:** backlog. Vincular ao trabalho de F3 (release
pipeline) ou a um subprojeto de "polish & robustness". Não bloqueia
nenhuma capability.

---

### R9. Smoke E2E MCP dos 4 servidores do Percival Bench em sessão Positronic ativa

**Origem:** MCP_PLAN §8 ("Pendente para aceite operacional") +
MCP_SCOPE_TRANSITION_PLAN §7 (item `[ ]`: "Confirmar `tools/list`
para os quatro servidores e atualização da sessão MCP ativa sem
reinício").

**Consolidação:** este item unifica dois itens em aberto que tratam
do mesmo gap operacional sob ângulos complementares (TUI ponta a
ponta + `tools/list` para 3 servidores restantes + reconexão em
sessão Positronic ativa). Khan Calendar já foi validado em 2026-10-02
(vide [SCOPE_TRANSITION_PLAN §6](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md#execução-em-2026-10-02)).

**Prioridade:** P3. Depende de credenciais privadas, mounts reais
e operador humano em sessão Positronic.

**Estado da implementação (auditoria 2026-10-17):**

- ✅ Mecanismo de "atualização sem reinício" implementado via
  `LocalMcpConfig.refreshKey` (derivado de
  `revision:configurationId:config.revision`), consumido pelo
  upstream para invalidação de cache. Verificado em
  `positronic-mcp-docker/src/service.ts:17` e
  `positronic-mcp-docker/src/managed.ts:554`.
- ✅ Testes automatizados cobrem 28 cenários em `managed.test.ts`
  (incluindo perfis divergentes, mounts, fingerprint obsoleto,
  idempotência, recovery), 14 cenários HTTP em
  `httpapi-positronic-mcp.test.ts` (read-only contract) e 2 cenários
  TUI em `mcp-{managed-api,route}.test.ts`.
- ✅ `tools/list` para Khan Calendar validado em smoke isolado de
  2026-10-02 (vide [SCOPE_TRANSITION_PLAN §6](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md)).
- ❌ `tools/list` para AgentMail, Deep Research e Notes não foi
  executado (requerem credenciais privadas e mount de dados,
  respectivamente).
- ❌ Reconexão em sessão Positronic ativa não foi exercitada com
  os 4 servidores do bench.
- ❌ Smoke ponta a ponta via TUI real (instalação → ativação →
  edição → Global/Local → exclusão) para os 4 servidores não foi
  registrado.
- ❌ `tests/smoke_stdio.py` (script usado no Percival Bench
  original) foi removido do repositório.

**Pendências atuais:**

- [ ] Restaurar `tests/smoke_stdio.py` (ou equivalente Bun/Effet)
      em `tests/integration/mcp-bench/` parametrizável por imagem.
- [ ] Adicionar fixture Docker que constrói AgentMail, Deep
      Research e Notes sem credenciais reais (ex.: stubs de vault e
      fixtures de rede).
- [ ] Registrar no `TEST-GUIDE.md` seção `MCP F5.4 E2E (4
      servidores)`, conforme padrão do `TEST-GUIDE.md §Gestão de Skills
      (F4)`.
- [ ] Executar smoke completo (initialize, `tools/list`, chamada
      real) para os 4 servidores.
- [ ] Exercitar sessão Positronic ativa: abrir sessão, instalar
      servidor, chamar tool, mudar escopo, validar que tool fica
      disponível/inacessível sem reinício (validar mudança de
      `refreshKey` no `LocalMcpConfig` retornado).
- [ ] Percorrer TUI real para cada servidor: instalação, edição
      de mounts/tools, atribuição Global/Local, exclusão.

**Critério de aceite:**

- Smoke completo registrado em `TEST-GUIDE.md` com data, commit
  hash e IDs de imagem utilizados.
- `tests/smoke_stdio.py` (ou equivalente) restaurado e rodando
  verde para os 4 servidores.
- TUI real exercitada para os 4 servidores; allowlists revisadas
  antes da ativação.
- Mudança de escopo em sessão ativa (sem reinício) comprovada para
  pelo menos Khan Calendar e Notes.

**O que precisamos para fechar:**

1. **Restaurar script de smoke** (Bun/Effet) parametrizável por
   imagem. Reusar o script do Percival original
   ([POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md §"Smoke
   oficial"](./closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md))
   como ponto de partida.
2. **Criar fixtures de vault/rede** que evitem credenciais reais
   em CI. Para AgentMail, stub de IMAP. Para Deep Research, stub
   de provider HTTP. Para Notes, diretório de vault com conteúdo
   fictício.
3. **Documentar em `TEST-GUIDE.md`** a seção `MCP F5.4 E2E (4
   servidores)` com referência ao plano pai e ao item R9.
4. **Executar manualmente** (operador + docker daemon ativo):
   - Para cada servidor: `install-local`, `configure`,
     `discover-tools`, revisar allowlist, `activate`.
   - Em sessão Positronic ativa: trocar escopo Global↔Local e
     observar mudança de `refreshKey` e re-disponibilidade de
     tools sem reinício.
   - Para cada servidor: `delete` com confirmação tipada.

**Recomendação:** P3 genuíno, sem owner atual. Depende de:

- disponibilidade de imagens locais v2 dos 4 servidores (o
  Percival Bench original usava registry OCI local;
  re-publicação ou migração para `local-image` precisa ser
  validada);
- fixtures que permitam automação sem credenciais reais;
- tempo de operador + docker daemon ativo.

Vincular a um subprojeto de "MCP acceptance testing" ou ao gate
operacional do F3 (se algum). Pode também aguardar demanda real:
se nenhum operador usar MCP antes do F3 fechar, R9 pode ficar em
backlog por mais tempo.

---

## Definition of Done

- [ ] R1 implementado com testes e ADR 0007 §6 atualizada.
- [ ] R2 implementado com CLI + (opcional) slash + testes.
- [ ] R3 implementado (endpoint HTTP `cloneProject`).
- [ ] R4 implementado (endpoint HTTP `cloneProjectAnalyze`).
- [ ] R5 implementado (handlers).
- [ ] R6 implementado (smoke tests HTTP).
- [ ] R7 marcado como concluído no histórico do plano de origem após
      smoke pós-instalador do F3.
- [ ] R8 (ADR 0019) redigida, referenciada no AGENTS.md e (se
      aprovada) com teste de exit codes.
- [ ] R9 (smoke E2E MCP 4 servidores) registrado em `TEST-GUIDE.md`
      com data, commit hash e IDs de imagem; `tools/list` validado
      para os 4; reconexão em sessão ativa comprovada para pelo
      menos Khan Calendar e Notes.
- [ ] `./positronic/scripts/positronic-typecheck.sh` passa.
- [ ] `bun run docs:capabilities:check` passa sem drift.
- [ ] Cap doc regenerada com os novos capabilities
      (`experimental.positronic.project.list.orphans` quando R2
      implementar, sem novas tags para R3/R4 porque já existem).
- [ ] Smoke manual do cenário end-to-end concluído e registrado
      como comentário neste plan (com data e commit hash).

> Itens R1-R9 continuam `[ ]` aguardando owner + data alvo. Promover
> para `[x]` somente após commit de entrega específico.
> Última auditoria: 2026-10-17.

## Priorização sugerida

| Item | Esforço | Risco | Bloco | Recomendação |
|---|---|---|---|---|
| R3-R6 (parity HTTP clone) | ~3h | baixo | clients remotos | **Próximo PR** |
| R2 (`orphans()`) | ~1h | baixo | nenhum | Em paralelo |
| R1 (reconciliação upstream) | ~1-2 dias | médio | depende de upstream | Backlog F1.x |
| R7 (smoke F3) | ~30min | baixo | installer F3 | Aguardar F3 |
| R8 (ADR 0019) | ~2-4h | baixo | nenhum | Backlog editorial |
| R9 (smoke E2E MCP 4) | ~4-8h + docker daemon | médio | credenciais + sessão | Backlog F5.5 / demanda real |

## Rollback / plano B

- R3-R6 (HTTP clone): revert do PR. Não há impacto em runtime
  porque o CLI continua funcional independente do HTTP.
- R2 (`orphans()`): idem — método aditivo, sem breaking change.
- R1 (reconciliação): fallback para o estado atual (registry lê
  `state.json` no boot, ignora sessão V2). Rollback = não chamar o
  hook de sessão.
- R8 (ADR 0019): nenhuma mudança de código; rollback trivial.
- R9 (smoke E2E MCP): rollback trivial; smoke não introduz
  código novo, apenas exercita fluxos existentes. Se algum smoke
  revelar regressão, a regressão já existia e o smoke atuou como
  detector.

## Status atual e histórico

- **2026-10-17** — Plano criado. Consolida os 7 itens em aberto
  remanescentes da auditoria dos 4 planos da capability `project.*`.
  Os planos de origem
  ([PROJECTS_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md),
  [PROJECTS_CLONE_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md),
  [PROJECTS_DEFAULT_PATH_PLAN](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md))
  foram arquivados em `closed/`. Os 2 itens já resolvidos do
  PROJECTS_PLAN (duplicata `/projects`, persistência `state.json`)
  foram marcados `[x]` no plano arquivado.
- **2026-10-17 (segunda janela)** — Expansão do plano para agregar
  Skills. Arquivados:
  [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md)
  (100% implementado) e
  [SKILLS_REFACTOR_EXECUTION_PLAN](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md)
  (F4 concluído, único gap genuíno: ADR 0019 — `process.exitCode`
  preservation — agora item R8).
- **2026-10-17 (terceira janela)** — Expansão do plano para agregar
  MCP. Arquivados:
  [MCP_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md)
  (v2 concluída; aceite operacional pendente) e
  [MCP_SCOPE_TRANSITION_PLAN](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md)
  (implementação concluída; `tools/list` AgentMail/Deep
  Research/Notes + reconexão em sessão ativa pendente).
  Itens consolidados como **R9** (smoke E2E MCP dos 4 servidores do
  Percival Bench em sessão Positronic ativa). Plano agregador agora
  cobre **9 itens em aberto** distribuídos por 3 capabilities
  (`project.*` R1-R7, `skill.*` R8, `mcp.*` R9).

## Referências cruzadas

- [PROJECTS_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_PLAN.md) — plano guarda-chuva original (itens 1 e 2 concluídos; itens 3 e 4 delegados aqui).
- [PROJECTS_DELETE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DELETE_PLAN.md) — 100% implementado.
- [PROJECTS_CLONE_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_CLONE_PLAN.md) — ~85% implementado; gaps HTTP e de tooling delegados aqui.
- [PROJECTS_DEFAULT_PATH_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_PROJECTS_DEFAULT_PATH_PLAN.md) — runtime concluído; smoke F3 delegado aqui.
- [ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN (arquivado)](./closed/POSITRONIC_ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md) — 100% implementado, sem delegação.
- [SKILLS_REFACTOR_EXECUTION_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_SKILLS_REFACTOR_EXECUTION_PLAN.md) — F4 concluído; ADR 0019 delegado aqui.
- [MCP_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) — v2 concluída (managed/HTTP/TUI); aceite operacional delegado aqui.
- [MCP_SCOPE_TRANSITION_PLAN (arquivado)](./closed/POSITRONIC_CAPABILITY_MCP_SCOPE_TRANSITION_PLAN.md) — implementação concluída (`refreshKey` mechanism); `tools/list` 3 servidores + reconexão delegados aqui.
- [POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION (arquivado)](./closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md) — baseline histórica do smoke oficial dos 4 servidores (registry OCI local); base para restaurar `tests/smoke_stdio.py` (R9).
- [POSITRONIC_F3_EXECUTION_PLAN.md](./POSITRONIC_F3_EXECUTION_PLAN.md) — dependência do item R7.
- [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md) — ADR vigente (MCP v2 broker local).
- [ADR 0007](../decisions/0007-projects-registry.md) — ADR vigente (atualizada em 2026-10-17 com persistência `state.json`).
- [ADR 0018](../decisions/0018-skill-management.md) — ADR vigente (skills F4).
- [ADR 0013](../decisions/0013-skill-workshop.md) — ADR vigente (skill workshop base).
- [capabilities/mcp-docker.md](../capabilities/mcp-docker.md) — capability document regenerável (MCP v2).
- [capabilities/project.md](../capabilities/project.md) — capability document regenerável.
- [capabilities/skill-workshop.md](../capabilities/skill-workshop.md) e [capabilities/skill-manage.md](../capabilities/skill-manage.md) — capability documents regeneráveis (F4).
- [capabilities/skills.md](../capabilities/skills.md) — visão geral manual (F4).