# Issue 0005 — `/projects-clone` + `project-bootstrap` ainda exigem servidor HTTP que o TUI não monta; a resolução de 0002 não foi implementada no código atual

| Campo | Valor |
| --- | --- |
| Status | **Resolvido** (2026-09-25) — clone e bootstrap locais operam via CLI sem servidor HTTP |
| Severidade | Alta (recurrence do mesmo sintoma; bloqueia Fase B do clone sem spawn manual de `positronic serve`) |
| Componente | `packages/opencode/src/cli/cmd/positronic-projects.ts`, `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md`, `positronic/share/templates/global-skills/project-bootstrap/SKILL.md`, `packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`, `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts` |
| Reproduzido em | TUI single-shot (`bun run --cwd …/packages/opencode src/index.ts /home/bill`), sem `positronic serve` em paralelo, sem `POSITRONIC_URL` exportado |
| Aberto em | 2026-09-25 |
| Origem | operador invocou `/projects-clone git@github.com:bill-kopp-ai-dev/percival-agentmail-mcp.git` em uma sessão TUI |
| Relacionado a | [Issue 0002](./0002-project-create-server-unreachable.md) ("Resolvido" em 2026-09-23, mas a implementação documentada não chegou ao código desta build), ADR 0003 (server mode) |

## TL;DR

**Resolução (2026-09-25):** a CLI passou a oferecer `clone-analyze`,
`update-instructions`, `update-policy` e `git-init`, além de saída JSON para
`create` e `clone`. Os adapters de escrita usam `Projects.Service`, validam
conteúdo e policy e preservam escrita atômica. Os templates `/projects-clone`
e `/project-create` e as duas cópias versionadas da skill priorizam a CLI
local. Para cápsulas existentes, clientes remotos podem usar as rotas HTTP
de info e arquivo. O fallback remoto da skill agora documenta a leitura do
`mtime` e o campo `expectedMtime` na escrita. O servidor atual não expõe
create, clone nem clone-analyze por HTTP; essas operações exigem CLI no host.
Teste de subprocesso real, sem `serve`: clone local seguido de atualização do
brief, e create → instruções → rejeição de policy inválida → policy válida →
git-init idempotente → info. Os dois cenários passaram.

`POSITRONIC_OPENCODE_PORT` e o port file continuam pendentes para discovery
remoto; `positronic/AGENTS.md` agora descreve o comportamento real. Auto-start
de HTTP no TUI e montagem das rotas no listener TUI permanecem alternativas
de médio prazo, sem necessidade para o fluxo local resolvido aqui.

A mesma classe de falha da Issue 0002 voltou a ocorrer no `/projects-clone` de 2026-09-25. A Fase A (clone via CLI in-process) funcionou. A Fase B (`project-bootstrap`) tentou persistir o brief através dos endpoints HTTP `experimental.positronic.project.file.write` e `experimental.positronic.project.instructions.update`, **mas esses endpoints não estavam montados** na instância TUI rodando em `127.0.0.1:33799` — só o `positronic serve` standalone os expõe. A correção documentada em 0002 (CLI adapters para `update-instructions`, `update-policy`, `git-init`) **não foi implementada** no código atual: `positronic projects --help` continua expondo apenas os 7 subcomandos originais. Tive que subir um `positronic serve` em background, descobrir via `400 BadRequest` que `file.write` exige `expectedMtime`, buscar o mtime na tree, escrever via HTTP, e encerrar o servidor. Cada um desses passos é trabalho que devia ter sido coberto pela resolução de 0002 — e não foi.

## Sintoma

Operador invocou `/projects-clone git@github.com:bill-kopp-ai-dev/percival-agentmail-mcp.git` em uma sessão TUI do opencode (`bun run --cwd …/packages/opencode src/index.ts /home/bill`). Após Fase A bem-sucedida via CLI, a Fase B tentou persistir o brief (`PROJECT.md` + `project.json`) usando os endpoints HTTP do registry. As primeiras tentativas:

```bash
$ curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:33799/experimental/positronic/projects/percival-agentmail-mcp
404

$ curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:33799/experimental/positronic/projects/percival-agentmail-mcp/tree
404

$ curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Content-Type: application/json" \
       -d '{"path":".positronic/PROJECT.md","content":"…"}' \
       http://127.0.0.1:33799/experimental/positronic/projects/percival-agentmail-mcp/file
404
```

Estado observado no host antes da subida do `serve`:

- `POSITRONIC_URL` — não setado.
- `POSITRONIC_OPENCODE_PORT` — não setado; `default: 0` em [`packages/opencode/src/cli/network.ts:9-12`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/network.ts) ignora a env var.
- `$POSITRONIC_HOME/runtime/opencode.port` — ausente.
- `ss -ltn` na sessão: apenas `127.0.0.1:33799` (o próprio TUI), `127.0.0.1:631` (CUPS), DNS — **nenhum listener nas portas documentadas (4096)**.
- `positronic projects --help` (comando que o agente tem à disposição in-process) — apenas 7 subcomandos: `list, info, open, close, delete, create, clone`. **Não há `update-instructions`, `update-policy` ou `git-init`**.

## Causas raízes

### R1 — As rotas `experimental.positronic.*` não estão anexadas ao TUI

[`packages/opencode/src/server/routes/instance/httpapi/api.ts:62-79`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/api.ts) define `InstanceHttpApi = HttpApi.make("opencode-instance").addHttpApi(PositronicApi)…` — `PositronicApi` é montado aqui. Mas o processo que serve essa árvore é o `opencode serve` standalone (CLI em [`packages/opencode/src/cli/cmd/serve.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/serve.ts)); o TUI (`bun run src/index.ts`) é uma instância interativa que não instancia `HttpApiBuilder`. Consequência: o TUI não tem listener HTTP nenhum; só o `serve` independente expõe essas rotas. O slash command `/projects-clone` herdou a suposição errônea de que o TUI serviria HTTP implicitamente — premissa refutada pela reabertura de 0002 e confirmada novamente aqui.

### R2 — A "resolução" de 0002 não foi implementada no código atual

A seção "Resolução da reabertura" da Issue 0002 documenta:

> Implementado em 2026-09-23:
> - `positronic projects create <name> --format json` produz um contrato estruturado para a Fase A.
> - `positronic projects update-instructions <name> --file <path>` usa `Projects.Service.updateInstructions`…
> - `positronic projects update-policy <name> --file <path>` decodifica `Projects.ProjectPolicy`…
> - `positronic projects git-init <name>` usa o mesmo init idempotente…

Verificação no código atual:

```bash
$ positronic projects --help
…
opencode projects list           list discovered projects
opencode projects info <name>    show project details
opencode projects open <name>    mark project as active in this session
opencode projects close [name]   deactivate a named project or the current active project
opencode projects delete <name>  permanently delete a project directory and all of its contents
opencode projects create [name]  create a new project capsule under $POSITRONIC_PROJECTS/Projects
opencode projects clone <url>    clone a remote git repository into a new Positronic project capsule
```

```bash
$ grep -E "update-instructions|update-policy|updateInstructions|updatePolicy|git-init|gitInit" \
       /home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-projects.ts
(sem matches)
```

```bash
$ ls /home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/test/cli/positronic-projects-cli.test.ts
ls: cannot access '…': No such file or directory
```

Conclusão: a documentação de 0002 descreve uma entrega que nunca chegou ao `positronic-projects.ts`. Os adapters de domínio (`Capsule.updateInstructions`, `Capsule.updatePolicy` em [`packages/positronic-projects/src/capsule.ts:339-368`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-projects/src/capsule.ts)) existem e têm cobertura em `packages/positronic-projects/test/capsule.test.ts`, mas nenhum wrapper CLI foi escrito. A skill `project-bootstrap` (tanto a versão em `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md` quanto a versão instalada em `~/.positronic/global-skills/project-bootstrap/SKILL.md`) continua requerendo exclusivamente `experimental.positronic.project.instructions.update` por HTTP. A correção de 0002 ficou no papel.

### R3 — `experimental.positronic.project.file.write` exige `expectedMtime` e isso só é descoberto via 400

[`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts) declara:

```ts
payload: { path: string; content: string; expectedMtime: number }
```

…mas nem o slash command nem a skill documentam a necessidade de `expectedMtime`, nem expõem um helper para obtê-lo. Resultado concreto deste turno: a primeira tentativa de escrita via `file.write` retornou `{"name":"BadRequest","data":{"message":"Missing key\n  at [\"expectedMtime\"]","kind":"Payload"}}` — precisei fazer uma chamada extra ao `tree` endpoint, parsear `nodes[i].mtime`, e re-tentar. Duas round-trips que podiam ser uma.

### R4 — `POSITRONIC_OPENCODE_PORT` ainda é documentação sem leitor (mesma R1 da Issue 0002)

Mesma R1 de 0002, ainda válida:

```bash
$ grep -rn POSITRONIC_OPENCODE_PORT /home/bill/Projects/alternative-positronic/source/opencode/packages/
(sem matches em *.ts)
```

A env var aparece em `positronic/AGENTS.md:121` como default `4096`, mas `packages/opencode/src/cli/network.ts:9-12` define `default: 0` ("porta aleatória"). Resultado: `positronic serve` continua bindando em porta aleatória, e o agente não tem como descobrir qual é. A Issue 0002 propôs port file + leitura no template — a correção também não chegou ao código.

### R5 — Slash command não distingue modo TUI de modo `serve`

O template `/projects-clone` (assim como `/project-create`) trata o endpoint HTTP como pré-condição. Em uma sessão TUI interativa, **não há** HTTP para tratar. O template precisaria detectar o modo (variável `OPENCODE_PID` está no `<env>` desta sessão, indicando TUI) e escolher o caminho:

1. TUI single-shot → invocar CLI adapter local (R2, ainda não existe) ou subir `positronic serve` no mesmo processo (auto-start).
2. Standalone `serve` já no ar → usar HTTP normalmente.
3. Cliente remoto genuíno → manter HTTP como única opção.

Hoje as três caem no mesmo caminho (HTTP), e o caminho 1 falha.

## Investigação empírica

### Verificação 1 — TUI não serve rotas `experimental.positronic.*`

```bash
$ ss -ltn | grep -E ':(33799|4096|4097)'
LISTEN 0      4096       127.0.0.1:33799      0.0.0.0:*

$ for p in /experimental/positronic/projects/percival-agentmail-mcp \
          /experimental/positronic/projects/percival-agentmail-mcp/tree \
          /experimental/positronic/projects/percival-agentmail-mcp/file; do
      printf "%-70s " "$p"
      curl -s -o /dev/null -w "%{http_code}\n" "http://127.0.0.1:33799$p"
  done
/experimental/positronic/projects/percival-agentmail-mcp               404
/experimental/positronic/projects/percival-agentmail-mcp/tree          404
/experimental/positronic/projects/percival-agentmail-mcp/file          404
```

Confirma R1: o listener do TUI responde com 404 para todas as rotas Positronic.

### Verificação 2 — Standalone `positronic serve` expõe corretamente

```bash
$ nohup positronic serve --port 4096 --hostname 127.0.0.1 >/tmp/serve.log 2>&1 &
$ sleep 4
$ curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:4096/experimental/positronic/projects/percival-agentmail-mcp
200
```

Confirma que o caminho HTTP **funciona** quando o `serve` está no ar — só que precisa ser iniciado manualmente.

### Verificação 3 — CLI não tem adapters para instruções / policy / git-init

```bash
$ positronic projects --help 2>&1 | grep -E "^\s+opencode projects"
opencode projects list           list discovered projects
opencode projects info <name>    show project details
opencode projects open <name>    mark project as active in this session
opencode projects close [name]   deactivate a named project or the current active project
opencode projects delete <name>  permanently delete a project directory and all of its contents
opencode projects create [name]  create a new project capsule under $POSITRONIC_PROJECTS/Projects
opencode projects clone <url>    clone a remote git repository into a new Positronic project capsule

$ grep -nE "updateInstructions|updatePolicy|gitInit|update-instructions|update-policy|git-init" \
       /home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-projects.ts
(sem matches)
```

Confirma R2: a entrega prometida por 0002 não existe.

### Verificação 4 — Skill instalada e asset divergem, e nenhum menciona CLI adapters

```bash
$ diff -q /home/bill/.positronic/global-skills/project-bootstrap/SKILL.md \
          /home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md
Files …/SKILL.md and …/SKILL.md differ

$ grep -E "CLI adapter|positronic projects update-|use CLI first" \
       /home/bill/.positronic/global-skills/project-bootstrap/SKILL.md
(sem matches)
```

A skill instalada (a que carreguei via `skill project-bootstrap` neste turno) continua exigindo os endpoints HTTP. O asset diverge da versão instalada — drift entre instalação e source.

### Verificação 5 — `POSITRONIC_OPENCODE_PORT` continua sem leitor

```bash
$ grep -rn POSITRONIC_OPENCODE_PORT /home/bill/Projects/alternative-positronic/source/opencode/packages/ \
       --include="*.ts"
(sem matches)
```

Confirma R4: nenhuma das camadas do opencode/positronic-packages lê essa env var. A documentação em `positronic/AGENTS.md:121` é falsa.

## Teorias descartadas

1. **O problema é de firewall.** 127.0.0.1, sem NAT. `curl` chega ao listener do TUI (que responde 404). Improvável.
2. **A Fase A também falhou.** Não — `positronic projects clone` rodou in-process e clonou corretamente em `/home/bill/Projects/percival-agentmail-mcp` (HEAD `ece2d34`). O problema é exclusivo da persistência da Fase B.
3. **O `file.write` está autenticado e a sessão perdeu o token.** O middleware `Authorization` retornaria 401, não 404. A ausência completa de rota (404 antes do middleware) indica que o handler nem está registrado no TUI.
4. **Basta mudar o template do slash command para iniciar o `serve` automaticamente** — possível, mas é a Solução A abaixo. Vale considerar, mas tem custo de lifecycle (porta, cleanup, autenticação).

## Estado de outras issues que tocam este problema

| Issue | Status | Relevância para 0005 |
| --- | --- | --- |
| [0002](./0002-project-create-server-unreachable.md) | "Resolvido" em 2026-09-23 | A "resolução" não foi implementada. Reabrir. |
| [0001](./0001-editor-suspend-alt-screen.md) | Independente | Não relacionada. |
| [0003](./0003-goal-execution-monitoring-orphans.md) | Independente | Não relacionada. |
| [0004](./0004-project-scope-no-new-tool.md) | Decidido | Referência útil: a decisão de preferir `workdir=` em vez de tool nova é o mesmo padrão (não duplicar infra do shell). |

## Alternativas consideradas

### Solução A — Auto-start do `positronic serve` dentro do lifecycle do TUI

Quando o TUI inicializa, instanciar um `Server` (mesma factory do `serve.ts`) em background dentro do mesmo processo, registrar port file em `$POSITRONIC_HOME/runtime/opencode.port`, expor `$POSITRONIC_URL` ao `<env>` via `system.ts`. Cleanup no shutdown do TUI.

**Prós**: aproveita a infraestrutura já escrita. Single-process — sem dependência externa. Reativa a Solução B de 0002 (port file).
**Contras**: aumenta superfície de processo único (concorrência, port allocation, SIGTERM handling). Conflita com `positronic serve` se o operador já tiver um rodando. Precisa de flag para desligar (`OPENCODE_DISABLE_EMBEDDED_SERVE=1`).

### Solução B — Implementar os CLI adapters documentados por 0002 (recomendada, curta)

Adicionar em `packages/opencode/src/cli/cmd/positronic-projects.ts`:

```ts
.positive("update-instructions", "Update PROJECT.md atomically (used by project-bootstrap)", …)
.positive("update-policy", "Update policy.json atomically (used by project-bootstrap)", …)
.positive("git-init", "Idempotent git initialization (used by project-bootstrap)", …)
```

Cada um delega para `Projects.Service.updateInstructions` / `updatePolicy` / `initGit` (já em [`packages/positronic-projects/src/service.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-projects/src/service.ts)). Atualizar a skill `project-bootstrap` para preferir esses adapters. Restaurar o teste `positronic-projects-cli.test.ts` prometido por 0002.

**Prós**: mesma camada de domínio do HTTP, mas em subprocesso. Custo estimado: ~200 linhas de CLI + 1 arquivo de teste + skill update. Elimina a dependência de servidor para `/projects-clone` em TUI.
**Contras**: ainda exige que o agente saiba chamar a CLI via `bash` — sem atalho interno.

### Solução C — Montar `PositronicApi` no listener do TUI

Investigar se o TUI já tem um listener HTTP interno (para event stream); se sim, anexar o mesmo `InstanceHttpApi` do `serve.ts` a esse listener.

**Prós**: reuso direto — a API HTTP vira primeira-classe para todos os fluxos, não só remotos. Resolve R5 de uma vez.
**Contras**: pode não existir um listener interno no TUI (precisa investigar). Aumenta superfície de auth no TUI (que hoje é local-only). Risco de regressão no event stream.

### Solução D — Documentar `expectedMtime` e fornecer helper

Atualizar a skill `project-bootstrap` com:

```md
1. Antes de chamar `file.write`, faça `experimental.positronic.project.tree?path=.positronic/PROJECT.md` para obter `mtime`.
2. Inclua esse `mtime` em `expectedMtime` do payload.
3. Em caso de 409 (mtime mudou), refaça a leitura e re-tente.
```

**Prós**: trabalho de documentação e skill, zero código. Resolve R3 isoladamente.
**Contras**: não resolve R1/R2/R5 — ainda exige `serve` no ar. Band-aid.

### Solução E — Detectar modo no template do slash command

Atualizar `/projects-clone` (e `/project-create`) para detectar TUI vs standalone e escolher o caminho (auto-start, CLI adapter, ou HTTP). Requer combinar com A ou B para que o caminho TUI funcione.

**Prós**: reduz surpresa para o operador.
**Contras**: requer A ou B como pré-requisito.

## Recomendação

Implementar **B** (curto prazo, ~200 LOC + skill update + teste) para cumprir o que 0002 prometeu, e **A** (médio prazo, quando o operador passar a depender mais do TUI para fluxos remotos) como solução de longo prazo. **C** fica como alternativa se A provar pesado demais. **D** deve acompanhar B como polimento da skill.

1. **Curto prazo (esta issue):**
   - [x] Implementar `positronic projects update-instructions <name> --file <path>` em `positronic-projects.ts`, delegando a `Projects.Service.updateInstructions`.
   - [x] Implementar `positronic projects update-policy <name> --file <path>`, com decodificação de `ProjectPolicy` antes da escrita (validation rigorosa).
   - [x] Implementar `positronic projects git-init <name>`, idempotente (sem erro se `.git/` já existe).
   - [x] Atualizar a skill `project-bootstrap` (asset + instalada) para preferir esses adapters como caminho primário, com HTTP como fallback remoto.
   - [x] Atualizar `/projects-clone` template para detectar `OPENCODE_PID` no `<env>` (indica TUI) e usar CLI adapters; caso contrário, HTTP.
   - [x] Adicionar teste `positronic-projects-cli.test.ts` (subprocesso real, sem `serve`), cobrindo create + update-instructions + update-policy + git-init + info.
   - [x] Documentar `expectedMtime` em D (skill polish).
2. **Médio prazo:**
   - [ ] Implementar Solução A se houver demanda do operador.
   - [ ] Avaliar Solução C se A provar instável.
3. **Imediato (5 min):**
   - [x] Corrigir o registro de 0002 e vincular a resolução efetiva a esta issue.
   - [x] Atualizar `positronic/AGENTS.md` para deixar claro que `POSITRONIC_OPENCODE_PORT` ainda não funciona.

## Workaround aplicado neste turno (2026-09-25)

Como a Issue 0002 já estava marcada como resolvida e eu precisava entregar valor agora, o caminho escolhido foi:

1. Surface o problema para o operador via `question` e esperar aprovação.
2. `nohup positronic serve --port 4096` em background.
3. Esperar ~4s pelo log "listening on http://127.0.0.1:4096".
4. `curl /experimental/positronic/projects/percival-agentmail-mcp/tree?maxDepth=3` para extrair `mtime` de `.positronic/PROJECT.md` e `.positronic/project.json`.
5. `curl POST /experimental/positronic/projects/percival-agentmail-mcp/file` com `{path, content, expectedMtime}` para cada arquivo.
6. `kill <serve-pid>` para encerrar.

Funcionou, mas custou ~6 tool calls e ~10 segundos a mais do que a versão adapter-CLI custaria. Mais importante: foi necessário porque **nenhuma das alternativas B/C/D existia na build atual** — exatamente o cenário que 0002 dizia estar coberto.

## Follow-up provável (não escopado nesta issue)

- O mesmo problema afeta `/project-create`, `/project-open`, `/project-close`, `/project-delete`, `/journal`, `/goal`, `/schedule-workshop`, `/memory`, `/skill-*`, `/workshop`. Tratar esta issue como raiz e replicar o workaround (ou centralizar via helper compartilhado `Projects.Service`) é desejável, mas é escopo separado.
- Se Solução A for implementada, o TUI carrega HTTP como parte do seu lifecycle; convém revalidar que `Authorization` middleware (`packages/opencode/src/server/routes/instance/httpapi/middleware/authorization.ts`) continua adequado em modo local.

## Referências

- Esta issue:
  - `positronic/docs/issues/0005-projects-clone-bootstrap-still-needs-http.md` (este arquivo)
- Issue reaberta:
  - [Issue 0002](./0002-project-create-server-unreachable.md) — "Resolvido" mas a implementação não chegou ao código
- Componentes:
  - [`packages/opencode/src/cli/cmd/positronic-projects.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/cmd/positronic-projects.ts) — CLI expõe apenas 7 subcomandos; sem `update-instructions` / `update-policy` / `git-init`
  - [`packages/positronic-projects/src/service.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-projects/src/service.ts) — adapters de domínio disponíveis, mas não wrapped em CLI
  - [`packages/positronic-projects/src/capsule.ts:339-368`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/positronic-projects/src/capsule.ts) — `updateInstructions` / `updatePolicy` prontos, com cobertura em `test/capsule.test.ts`
  - [`packages/opencode/src/server/routes/instance/httpapi/api.ts:62-79`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/api.ts) — `PositronicApi` anexado ao `InstanceHttpApi`
  - [`packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts) — rotas Positronic
  - [`packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts) — `file.write` exige `expectedMtime`
  - [`packages/opencode/src/cli/network.ts:9-12`](file:///home/bill/Projects/alternative-positronic/source/opencode/packages/opencode/src/cli/network.ts) — `default: 0` ignora `POSITRONIC_OPENCODE_PORT`
- Skills:
  - `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md` (asset)
  - `~/.positronic/global-skills/project-bootstrap/SKILL.md` (instalada; diverge do asset)
- Documentação:
  - `positronic/AGENTS.md:121` — tabela de env vars; `POSITRONIC_OPENCODE_PORT` declarada mas sem leitor
- ADRs relacionados:
  - [ADR 0003](./decisions/0003-server-mode.md) — `opencode serve` estendido, sem daemon próprio
  - [ADR 0007](./decisions/0007-projects-registry.md) — registry compartilhado entre CLI e HTTP
- Commits da resolução original de 0002 (revisão):
  - `61added5c fix(positronic): recover project creation without fixed server` (2026-09-23) — tocou só docs + skill + dev script, não a CLI
  - `a8fd00bcc fix(positronic): use local adapters for project bootstrap` (2026-09-23) — mesmo diff, sem CLI
