# Issue 0006 — `/goal` workflow tem três fricções concretas que custaram ferramentas extra e leitura de fonte

| Campo | Valor |
| --- | --- |
| Status | **Resolvido** (2026-09-25) |
| Severidade | Média (antes da correção, diagnosticar a falha #2 exigia ler `source/opencode/packages/positronic-projects/src/registry.ts`) |
| Componente | `packages/opencode/src/command/template/positronic/goal.txt`, `packages/opencode/src/cli/cmd/positronic-goal.ts`, `packages/opencode/src/tool/goal_complete.ts`, `packages/positronic-projects/src/registry.ts` |
| Comportamento reproduzido em | CLI `positronic-dev.sh` (submódulo), sessão `ses_f25669c38ffeORi8ERDzV04Nel`, projeto `percival-agentmail-mcp`, objetivo de bump do SDK AgentMail 0.5.8 → 2.0.4 (concluído) |
| Aberto em | 2026-09-25 |
| Origem | operador invocou `/goal "atualizar versão da API do agentmail ..."` |

## TL;DR

Três fricções na execução de `/goal` durante uma sessão real:

1. **Launcher errado no primeiro comando.** O template instrui `opencode goal …`, mas o `<env>` da sessão indica `Positronic CLI: /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-dev.sh`. A regra "if Positronic CLI in `<env>` names a different executable, use that instead" está no template, mas é fácil de pular quando o exemplo canônico é `opencode`.
2. **`goal create` falha com "no open project" mesmo após `projects open` bem-sucedido.** Causa: `goal create` consulta `Projects.Service.opened()`, mas o handler CLI **não chama `projects.restore()`** antes — só `list` e `info` chamam. O mapa `openedProjects` da `RegistryImpl` é per-invocation e foi populado e perdido na invocação anterior de `projects open`. Tive que passar `percival-agentmail-mcp` como positional explícito para destravar.
3. **Primeira chamada de `goal_complete` rejeitada por JSON malformado.** O template da tool não tem um exemplo canônico canônico-válido de evidence, e meu array `criteria` continha `</item>` extras que bagunçaram o schema (`SchemaError(Missing key at ["evidence"]["checks"])`). Erro de validação no tool e a chamada precisa ser refeita.

Cada uma tem correção trivial em código. O conjunto aponta para um problema maior: as **instruções do template `/goal` precisam ser executáveis sem consultar `source/opencode/`**, e o estado em memória das CLIs Positronic não sobrevive entre invocações.

## Resolução implementada

- O template `/goal` manda ler `Positronic CLI:` antes de montar qualquer comando e usa `<CLI>` como placeholder, evitando copiar `opencode` quando o launcher da sessão é outro.
- `goal create` chama `Projects.Service.restore()` antes de consultar o projeto ativo. Um teste de subprocessos executa `projects create`, `projects open` e `goal create` em processos separados, sem positional de projeto, e confirma a associação correta.
- A descrição do parâmetro `evidence` da tool `goal_complete` e o template `/goal` contêm um exemplo JSON completo com `checks` no nível exigido pelo schema.
- `goal edit` não requer `restore()`: ele altera a goal persistida pelo ID da sessão e não consulta `Projects.Service.opened()`.

Verificação: `bun test test/cli/positronic-goal.test.ts test/tool/goal-tools.test.ts` (10 testes passaram) e `bun typecheck` em `packages/opencode` (passou).

## Sintomas observados

### Falha 1 — launcher errado

```text
$ opencode goal status --session ses_f25669c38ffeORi8ERDzV04Nel --format json
bash: opencode: comando não encontrado
```

Esperado (e correto depois de ler o `<env>`):

```bash
$ /home/bill/Projects/alternative-positronic/positronic/scripts/positronic-dev.sh goal status --session ses_f25669c38ffeORi8ERDzV04Nel --format json
no goal for this session
```

### Falha 2 — `goal create` recusa projeto ativo

```text
$ positronic-dev.sh goal status --session ses_f25669c38ffeORi8ERDzV04Nel --format json
no goal for this session

$ positronic-dev.sh projects open percival-agentmail-mcp
opened percival-agentmail-mcp

$ positronic-dev.sh projects list
NAME                    DISPLAY                 TRUST   OPEN  GIT  CREATED
──────────────────────────────────────────────────────────────────────────
cevap-unesp             cevap-unesp             minimal  no    yes   2026-09-23
percival-agentmail-mcp  Percival AgentMail MCP  full    yes   yes   2026-09-25
percival-weather-mcp    percival-weather-mcp    full    no    yes   2026-09-24

$ positronic-dev.sh goal create --session ses_f25669c38ffeORi8ERDzV04Nel \
    --objective "atualizar a versão da API do agentmail..."
invalid-input: no open project; open one with `/project-open <name>` before creating a goal
```

`projects list` mostra `percival-agentmail-mcp` como **open**, mas `goal create` rejeita imediatamente. Apenas passando o projeto explícito destrava:

```text
$ positronic-dev.sh goal create --session ses_f25669c38ffeORi8ERDzV04Nel \
    --objective "atualizar a versão da API do agentmail..." \
    percival-agentmail-mcp
created active goal for ses_f25669c38ffeORi8ERDzV04Nel
Session:   ses_f25669c38ffeORi8ERDzV04Nel
Project:   Percival AgentMail MCP (zAWGwWVlYdRn9_62RctiAmcR6o8ldV7GMGfX4XUCJWU)
Status:    active
```

### Falha 3 — evidence malformada

Tool `goal_complete` rejeitada por:

```text
SchemaError(Missing key at ["evidence"]["checks"])
```

Fechando aspas erradas no array `criteria` fez `checks` ser interpretado como parte de `criteria`, suprimindo o array `checks` esperado pelo schema.

## Causas raízes

### Falha 1 — acoplamento fraco entre template e `<env>`

Os templates do `opencode` eram canônicos (`opencode goal …`), mas toda sessão Positronic real expõe `Positronic CLI: <path>` no `<env>`. O template `/goal` precisava **lidar primeiro com `<env>`**, no mesmo template, antes de dar o comando. Na versão afetada, a instrução "if Positronic CLI in `<env>` names a different executable, use that instead" aparecia como uma cláusula; na prática o operador do template copiava o exemplo `opencode` sem ler a cláusula.

### Falha 2 — `goal create` não chamava `restore()`

Confirmado em [`packages/opencode/src/cli/cmd/positronic-goal.ts:52-76`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-goal.ts):

- `PositronicProjectsListCommand.handler` (linha 86) chama `yield* svc.restore()` antes de `svc.list()`.
- `PositronicProjectsInfoCommand.handler` (linha 133) chama `yield* svc.restore()` antes de `svc.info()`.
- `PositronicGoalCreateCommand.handler` (linha 61, antes da correção) **não chamava** — ia direto em `Goal.Service.create`, que delega a `Projects.Service.opened()`. Esse método ([`registry.ts:684-686`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-projects/src/registry.ts)) retorna `Array.from(this.openedProjects.values())`, e o mapa é populado apenas por `open()` (linha 587) ou `restore()` (linha 634). Como a CLI é uma invocação de subprocesso por comando, o estado em memória da invocação anterior (`projects open`) **se perdeu**.

O `state.json` em `~/.positronic/state.json` tinha a persistência correta (foi escrita por `open()` via `persistActiveProject` em [`registry.ts:324-329`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-projects/src/registry.ts)) — faltava o `goal create` carregá-lo.

### Falha 3 — schema da evidence não tem exemplo canônico

O schema `Goal.GoalEvidence` (em `packages/positronic-goal/src/schema.ts`) é estrito e exige `checks: [...]` no nível superior; o template da tool `goal_complete` renderiza placeholders inline que ficam ambíguos ao redor de arrays aninhados. Sem exemplo concreto no docstring da tool, é fácil parafrasear errado.

## Correções propostas

| # | Correção | Custo | Benefício |
|---|---|---|---|
| 1 | Refatorar o bloco inicial do template `/goal` para primeiro detectar o launcher pelo `<env>`, depois citar o exemplo canônico. | Trivial (template) | Reduz erro de copy-paste. |
| 2a | Adicionar `yield* projects.restore()` antes de `Goal.Service.create(...)` em `positronic-goal.ts:62-72` (handler e service). | ~3 LOC | Torna `/goal` consistente com `/projects-list` e `/projects-info`. |
| 2b | Alternativa: fazer `Projects.Service.opened()` chamar `restore()` lazy se o mapa estiver vazio e `state.json` apontar para um projeto válido. | ~10 LOC | Cobre outros handlers (e.g. `mcp-docker activate`, `journal write`) que tenham a mesma falha. |
| 3 | Embutir um exemplo completo e válido de `GoalEvidence` no docstring da tool `goal_complete` (`packages/positronic-*/...`) e na skill que monta templates. | Trivial (docs) | Reduz erro de schema. |

## Recomendação original (implementada)

Implementar 2a ou 2b em qualquer PR de manutenção do `positronic-goal` — a mudança é pequena e devolve a consistência entre handlers CLI que tocam `Projects.Service`. 1 e 3 são melhorias de template e podem entrar em commit dedicado de docs.

## Próximos passos

- [x] Restaurar o projeto ativo em `PositronicGoalCreateCommand` antes de criar a goal; `edit` não usa o estado de projetos abertos.
- [x] Cobrir o caso com teste de subprocessos reais (`projects open` seguido de `goal create` sem positional → sucesso).
- [x] Atualizar template `/goal` em `packages/opencode/src/command/template/positronic/` para ler o launcher do `<env>` primeiro.
- [x] Adicionar exemplo canônico de evidence na descrição do parâmetro da tool `goal_complete` e no template `/goal`.

## Quando reabrir

Se algum dos sinais a seguir aparecer, vale reabrir com novas evidências:

- Outro handler CLI Positronic (ex.: `journal`, `mcp-docker`, `schedule`) apresentar o mesmo padrão "consulta `Projects.opened()` sem `restore()`".
- O template `/goal` mudar mas a detecção de launcher pelo `<env>` não acompanhar.
- O schema `GoalEvidence` evoluir sem exemplo canônico atualizado no docstring da tool.
