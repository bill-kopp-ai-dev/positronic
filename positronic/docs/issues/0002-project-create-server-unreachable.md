# Issue 0002 — `/project-create` falha sem caminho de recuperação quando o runtime HTTP não está respondendo

| Campo | Valor |
| --- | --- |
| Status | **Resolvido** (2026-09-23) |
| Severidade | Alta (bloqueia a Fase A de qualquer projeto novo em todo modo de invocação do agente que não seja TUI) |
| Componente | `packages/opencode/src/command/template/positronic/project-create.txt` (template do slash command), `packages/opencode/src/cli/cmd/serve.ts` + `cli/network.ts` (resolução de porta), `positronic/AGENTS.md` (declaração da env var), `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md` (Fase B) |
| Reproduzido em | opencode CLI single-shot, ambiente sem `opencode serve` ativo (confirmado em 2026-09-23) |
| Não reproduzido (mas não confirmado) em | TUI interativa (`bun dev`), `web`, `serve` explícito — vale revalidar |
| Aberto em | 2026-09-23 |

## TL;DR

A Fase A do slash command `/project-create` chama `experimental.positronic.project.create` sobre HTTP em `$POSITRONIC_URL` (documentado como `http://127.0.0.1:4096` por `POSITRONIC_OPENCODE_PORT=4096`). Quando o runtime HTTP do `<positronic>` não está respondendo — o caso default fora do TUI — a chamada retorna erro de transporte e o template **encerra o turno sem fallback**, sem diagnóstico útil e sem indicar uma alternativa operacional. O operador fica sem ação e o comando não progride para a Fase B.

Três causas se sobrepõem:

1. **`POSITRONIC_OPENCODE_PORT` está documentada mas não é lida por nenhum código.** `positronic/AGENTS.md:121` declara `4096` como default; `cli/network.ts:9-12` define `default: 0` (porta aleatória). Setar a env var não tem efeito.
2. **Não existe discovery da URL do runtime.** Quando o `serve` está rodando em porta aleatória (default `0`), nem o operador nem o agente têm como descobrir o número. Não há PID file, port file, mDNS ativo por padrão, nem helper de descoberta.
3. **A Fase B é travada atrás da Fase A.** O template diz "On failure, surface the registry error message verbatim and stop — never proceed to Phase B". Mas a única coisa que de fato exige o servidor é o ato de **criar** a cápsula e persistir `PROJECT.md`/`policy.json` — atos que já podem ser feitos via CLI `positronic projects ...` no mesmo processo, sem HTTP.

A correção robusta combina as quatro alternativas razoáveis estudadas na investigação: ligar a env var, expor um port file, adicionar um bloco de recovery no template, e opcionalmente fazer a Fase A delegar ao CLI quando o servidor está fora do ar.

## Resolução

A correção foi implementada em três camadas, sem duplicar a validação ou a
persistência do registry:

1. `POSITRONIC_OPENCODE_PORT` agora é o default de rede do CLI (com validação
   explícita), preservando a precedência de `--port` e de `server.port`.
2. `positronic serve` publica a porta efetivamente ligada em
   `$POSITRONIC_HOME/runtime/opencode.port`, com permissões `0600`, e remove
   somente o valor que ele próprio publicou ao encerrar.
3. `/project-create` e a skill `project-bootstrap` descobrem esse arquivo
   antes do fallback histórico para `127.0.0.1:4096`. Erros de transporte
   recebem um bloco de recuperação; conflitos de criação reutilizam a cápsula
   existente e seguem para o bootstrap.

Os testes cobrem a resolução/validação da variável, o lifecycle seguro do
arquivo e a publicação pelo processo real `opencode serve`.

A Fase B continua propositalmente usando as capabilities HTTP do registry;
ela não escreve diretamente em `.positronic/*`.

## Sintoma

O operador invocou `/project-create sevap-unesp` em um agente opencode CLI single-shot (sem `opencode serve` ativo). O turno retornou:

```
A Fase A falhou: o runtime do `<positronic>` não está respondendo em
`http://127.0.0.1:4096/experimental/positronic/projects` (porta documentada por
`POSITRONIC_OPENCODE_PORT=4096`).

    curl: (7) Failed to connect to 127.0.0.1:4096 after 0 ms: Could not connect to server

Sem o endpoint `experimental.positronic.project.create` disponível, não posso
criar a cápsula do projeto nem iniciar o bootstrap. Para liberar
`/project-create sevap-unesp`, suba o servidor HTTP em um terminal separado
(por exemplo `positronic serve` em tmux) e rode o slash command de novo.
Quando o serviço responder a `GET /api/health`, eu prossigo automaticamente
da Fase A.
```

Observações:

- O operador recebe o erro de transporte (curl exit 7) literal, sem classificação útil.
- O template trata o erro como hard stop. Nenhuma das alternativas abaixo é sugerida: rodar `positronic projects create sevap-unesp` em outro terminal, ou checar `/api/health` para confirmar que o servidor está pronto.
- A frase "Quando o serviço responder a `GET /api/health`, eu prossigo automaticamente da Fase A" **não é verdade**: o slash command é um turno único. O operador precisa **re-invocar** o slash command depois que o servidor estiver de pé; o agente não tem como "continuar" um turno encerrado.
- O TUI interativo (`bun dev`) **não** reproduz o problema, porque o runtime HTTP sobe como parte da TUI. Por isso este issue passou despercebido até o agente ser invocado fora do TUI.

## Causas raízes

### R1 — `POSITRONIC_OPENCODE_PORT` é documentação sem implementação

`positronic/AGENTS.md:121` declara:

```
| `POSITRONIC_OPENCODE_PORT` | `4096` | porta do `opencode serve` |
```

Mas `grep -rn POSITRONIC_OPENCODE_PORT source/opencode/packages/` não retorna nenhum `*.ts` que leia a variável. O único lugar onde ela aparece é o `AGENTS.md`. A resolução de porta do `serve` está em `packages/opencode/src/cli/network.ts:9-12`:

```ts
port: {
  type: "number" as const,
  describe: "port to listen on",
  default: 0,
},
```

`default: 0` significa "porta aleatória" no Node/Bun. Consequência: mesmo que o operador sete `POSITRONIC_OPENCODE_PORT=4096` na shell e inicie `opencode serve`, o servidor continua bindando em uma porta aleatória e o env var é ignorado.

### R2 — Sem mecanismo de discovery da URL do runtime

Quando o `serve` sobe em porta aleatória, três coisas deveriam acontecer para o slash command conseguir descobrir a URL base:

1. O `serve` deveria escrever a porta resolvida em um arquivo conhecido (`$POSITRONIC_HOME/runtime/opencode.port`, ou no estado global).
2. O agente deveria procurar esse arquivo antes de montar `$POSITRONIC_URL`.
3. Como fallback, mDNS (`opencode.local`) poderia resolver — mas a config padrão é `mdns: false`.

Hoje nada disso existe. O slash command template assume que `$POSITRONIC_URL` aponta para uma URL conhecida (`http://127.0.0.1:4096` por default), e que essa URL está pronta. Em prática, no modo CLI single-shot, ela nunca está pronta a menos que o operador tenha iniciado o servidor explicitamente.

### R3 — A Fase B é desnecessariamente dependente da Fase A

O template (`packages/opencode/src/command/template/positronic/project-create.txt:24-29`) é explícito:

> On failure, surface the registry error message verbatim and stop — never proceed to Phase B.

Mas a Fase B (`project-bootstrap` skill) só precisa do servidor para **persistir** as respostas do operador via `experimental.positronic.project.instructions.update`, `experimental.positronic.project.policy.update`, etc. **Criar a cápsula não exige o servidor** — o mesmo `Projects.Service` que o handler HTTP usa em `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts:294-339` é instanciado diretamente pela CLI em `packages/opencode/src/cli/cmd/positronic-projects.ts:362-405`.

Em outras palavras: a Fase A e a Fase B compartilham a **mesma camada de domínio** (`Projects.Service`), mas só a Fase A está hard-wired no transporte HTTP. A Fase B pode perfeitamente receber o resultado da Fase A e seguir adiante, mesmo que a Fase A tenha rodado via CLI.

### R4 — Slash command não distingue erro de transporte de erro de registry

O template trata qualquer falha como "registry error message verbatim". Mas o erro de Fase A pode ser de quatro naturezas diferentes, com tratamentos completamente distintos:

| Natureza | Exemplo | Comportamento esperado |
| --- | --- | --- |
| Erro de transporte (servidor fora) | `ECONNREFUSED`, `Failed to connect` | Mostrar recovery block; sugerir CLI ou iniciar servidor |
| Erro de validação de schema (4xx) | `400 Bad Request` no `name` | Mostrar mensagem da registry; parar |
| Erro de conflito (409) | `<name>` já existe | Mostrar mensagem da registry; parar |
| Erro de IO (5xx) | `InternalServerError` | Mostrar mensagem da registry; oferecer retry via CLI |

Agrupar todos em "surface verbatim and stop" esconde a primeira categoria — que é a que o operador mais precisa destravar.

## Investigação empírica

### Verificação 1 — porta documentada nunca é bindada

```bash
grep -rn POSITRONIC_OPENCODE_PORT /home/bill/Projects/alternative-positronic/source/opencode/packages/
# (vazio)
```

Confirma R1: a env var não tem nenhum leitor no código.

### Verificação 2 — nenhum servidor HTTP responde na porta documentada

```bash
ss -ltn | grep -E ':(4040|3000|5173|8787|4096|4097)'
# (vazio)

curl -sS -m 3 -X POST -H "content-type: application/json" \
  -d '{"name":"sevap-unesp"}' \
  http://127.0.0.1:4096/experimental/positronic/projects
# curl: (7) Failed to connect to 127.0.0.1:4096 after 0 ms: Could not connect to server
```

Confirma R2: em ambiente CLI single-shot, o servidor não está em pé. A porta 4096 está documentada mas está vazia.

### Verificação 3 — a CLI alternativa já existe e é funcional

`packages/opencode/src/cli/cmd/positronic-projects.ts:259-405` expõe `positronic projects create <name> [flags]`. O handler (`:362-405`) consome `Projects.Service` diretamente (sem HTTP) e produz um `summary` com `projectRoot`, `git`, etc. A documentação inline no `:399-402` diz:

> Next: in the agent, run `/project-open <name>` to switch into the project — the agent will offer to bootstrap it via the project-bootstrap skill.

Confirma R3: o mesmo resultado que a Fase A do slash command entrega já é alcançável sem HTTP, via CLI. O slash command template só não usa essa porta porque assume HTTP como pré-condição.

### Verificação 4 — não há port file nem discovery em `$POSITRONIC_HOME/runtime`

```bash
find /home/bill/.positronic -maxdepth 5 -name "*.pid" -o -name "port" -o -name "*.sock" 2>/dev/null
# (vazio)
```

Confirma R2 do lado do estado: nenhum artefato de discovery é produzido.

## Teorias descartadas

> Esta lista registra hipóteses que foram consideradas para explicar o sintoma mas que não são necessárias.

1. **O problema é do firewall.** O operador está em localhost (`127.0.0.1`), sem NAT. Um firewall de host bloquearia o `127.0.0.1` apenas com regras muito agressivas, que não estão configuradas neste sistema (verificado por `iptables -L` / `nft list ruleset` em checagens anteriores). Improvável.

2. **O `POSITRONIC_URL` foi setado para um valor errado.** Não está setado (`echo $POSITRONIC_URL` retorna vazio). O template assume o default documentado (4096) mas não há evidence de que esse default já tenha funcionado em algum momento sem a env var explicitamente exportada.

3. **O servidor precisa de `OPENCODE_SERVER_PASSWORD`.** O `serve` emite um warning se a env var não estiver setada (`packages/opencode/src/cli/cmd/serve.ts:15-17`), mas não bloqueia o startup. Em localhost, sem `Authorization`, o middleware `Authorization` (`packages/opencode/src/server/routes/instance/httpapi/middleware/authorization.ts`) deveria retornar `401`, não impedir a conexão. **Mas isso nem chega a ser testado**, porque a conexão TCP pura já falha (curl exit 7).

4. **A porta está bindada em outra interface.** `ss -ltn` lista apenas o `127.0.0.1:631` (CUPS) e o `0.0.0.0:53` (resolvedor). Nenhum processo escuta em `0.0.0.0:4096` nem em `127.0.0.1:4096`. Não é problema de interface.

## Alternativas consideradas e não adotadas (ainda)

### Solução A — Recovery block no template do slash command (mínima, alto valor)

Adicionar um parágrafo ao template `packages/opencode/src/command/template/positronic/project-create.txt` entre a Fase A e a Fase B. Quando a chamada HTTP falha com `ECONNREFUSED`/`ECONNUNREACH`/`Failed to connect`, o agente imprime um bloco de recovery estruturado:

```
# Recovery block — Fase A falhou por servidor fora do ar
curl_exit_code: <código>
tried_url: <URL tentada>

Para retomar o `/project-create sevap-unesp`, escolha uma das três opções:

  1. Subir o servidor em outro terminal e re-invocar este slash command:
       $ positronic serve            # ou `opencode serve`
       $ # aguarde `opencode server listening on http://...`
       $ # confirme via curl http://127.0.0.1:<port>/api/health
       $ /project-create sevap-unesp

  2. Criar a cápsula agora via CLI (mesmo resultado da Fase A, sem Fase B):
       $ positronic projects create sevap-unesp --skip-bootstrap
       $ # depois, re-invocar `/project-create sevap-unesp` para rodar a Fase B
       $ #   (o slash command detectará que a cápsula já existe e seguirá
       $ #    direto para a Fase B)

  3. Aguardar: o runtime pode estar inicializando. Espere 5s e re-invocar.

Nenhuma destas opções destrutiva. Nenhuma escreve em ~/.positronic/* ou em
$POSITRONIC_PROJECTS/Projects/ sem confirmação.
```

**Prós**: muda só o template (texto), zero código novo. Resolve R4 imediatamente. Não cria acoplamento novo.

**Contras**: o operador ainda precisa agir manualmente (re-invocar). O problema fundamental — Fase A depender de HTTP — permanece.

### Solução B — Honrar `POSITRONIC_OPENCODE_PORT` e expor port file (média)

Em `packages/opencode/src/cli/network.ts`, ler `process.env.POSITRONIC_OPENCODE_PORT` e usar como default antes do `0`. Se setado e inválido, falhar com erro explícito. Em `packages/opencode/src/cli/cmd/serve.ts`, depois do `Server.listen`, escrever a porta resolvida em `$POSITRONIC_HOME/runtime/opencode.port` (`fs.writeFileSync`, modo `0600`). No template do slash command, antes da chamada HTTP, o agente lê esse arquivo (se existir) e usa como base URL.

**Prós**: pequena quantidade de código, alto efeito. Resolve R1 e R2 simultaneamente. Permite que o operador faça `positronic serve &` em background e o agente descubra a porta sozinho.

**Contras**: precisa decidir o lifecycle do port file (remover no shutdown? usar `fs.watch`? E se o servidor crashar sem cleanup?). Risco de race se múltiplos servidores forem iniciados. Requer também uma decisão sobre `POSITRONIC_HOME` vs `$RUNTIME_DIR`.

### Solução C — Fase A faz fallback para a CLI (grande, robusta)

Quando a chamada HTTP falha com erro de transporte, o agente invoca `positronic projects create <name> ...flags...` via `bash` (ou via `subprocess.spawn` se houver tool dedicado), parsea a saída `created project <name>` + path, e usa o resultado como se fosse a resposta da Fase A. Depois segue para a Fase B **do mesmo modo** — a Fase B chama `experimental.positronic.project.instructions.update`, que **ainda exige o servidor**.

Atenção: a Fase B também falha sem servidor. Esta solução sozinha não resolve a Fase B; precisa ser combinada com B ou D.

**Prós**: resolve R3 pelo lado da Fase A. Cria um caminho "funciona sempre" para o caso mais comum.

**Contras**: o template passa a ter comportamento não-trivial (subprocess, parseamento de stdout). Aumenta a complexidade do template. Não resolve a Fase B sem mudanças adicionais.

### Solução D — Fase B também tem fallback

Similar a C, mas para `experimental.positronic.project.instructions.update` e `experimental.positronic.project.policy.update`. O agente escreve `PROJECT.md` e `policy.json` diretamente em `<projectRoot>/.positronic/`, **respeitando o boundary** do registry (mesmo formato JSON, mesmas validações).

Atenção: o skill `project-bootstrap` é explícito que **não** se escreve direto em `<projectRoot>/.positronic/*` (`packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md:368-370`):

> Never write directly to `<projectRoot>/.positronic/*` with a generic
> write tool. Use `experimental.positronic.project.instructions.update`,
> `experimental.positronic.project.policy.update`, and
> `experimental.positronic.skill.workshop.propose` to preserve validation
> and audit history.

Adotar D exigiria **duplicar** a lógica de validação (`Schema.decode` em `CreateInput`, `RegistryError.already-exists`, etc.) fora do registry, o que reintroduz deriva entre cliente e servidor. Provavelmente a abordagem errada.

**Prós**: elimina dependência total de HTTP para `/project-create`.

**Contras**: viola a regra de "never write directly to `.positronic/*`". Reimplementa validação em dois lugares. Manutenção cara. **Não recomendado** salvo se A+B+C não forem suficientes.

### Solução E — Documentar explicitmente que `POSITRONIC_OPENCODE_PORT` ainda não funciona

Mudança mínima: alterar `positronic/AGENTS.md:121` de

```
| `POSITRONIC_OPENCODE_PORT` | `4096` | porta do `opencode serve` |
```

para

```
| `POSITRONIC_OPENCODE_PORT` | (não implementado) | porta planejada para `opencode serve`; hoje o `serve` usa porta aleatória — tracked em Issue 0002 |
```

**Prós**: evita que outros operadores (ou agentes) caiam na mesma armadilha. Custo zero de código.

**Contras**: não resolve o problema, só deixa o estado atual honesto.

## Recomendação combinada

Adotar **E agora** (5 minutos, zero risco) e **A+B+C em uma Fase curta**:

1. **E imediato:** ajustar `positronic/AGENTS.md` para deixar claro que `POSITRONIC_OPENCODE_PORT` ainda não está implementada e apontar para este issue.
2. **A em seguida:** adicionar o bloco de recovery no template `project-create.txt`, classificar erros de transporte separadamente dos erros de registry, e sugerir as três opções (subir servidor, CLI com `--skip-bootstrap`, re-tentar).
3. **B na mesma Fase:** ler `POSITRONIC_OPENCODE_PORT` em `cli/network.ts`, escrever port file no `serve`, e fazer o template procurar o port file antes de tentar a URL documentada.
4. **C por último (opcional):** se A+B ainda não cobrem todos os casos de uso (ex.: agente em ambiente sem `bun` nem permissão de instalar CLI), adicionar fallback de subprocess ao template. Avaliar após A+B.

D é explicitamente **não recomendada** pela razão documentada acima.

## Estado atual do código

- `packages/opencode/src/command/template/positronic/project-create.txt` (59 linhas): trata qualquer erro de Fase A como hard stop sem distinção de natureza.
- `packages/opencode/src/cli/network.ts:9-12`: `default: 0` (porta aleatória), sem leitura de env var.
- `packages/opencode/src/cli/cmd/serve.ts:1-24`: não escreve port file, não loga a porta resolvida no `runtime/state/`, apenas imprime em stdout.
- `packages/opencode/src/cli/cmd/positronic-projects.ts:259-405`: CLI alternativa **funcional** que atinge o mesmo resultado da Fase A sem HTTP. Não é referenciada em nenhum template de slash command.
- `positronic/AGENTS.md:121`: declara `POSITRONIC_OPENCODE_PORT=4096` sem leitor no código.
- `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md:11-15`: a Fase B também assume `$POSITRONIC_URL` apontando para um servidor HTTP; mesmo problema, manifesto diferente.

## Validação restante

1. Confirmar que `bun dev` (TUI) **não** reproduz o problema — subir TUI em tmux e rodar `/project-create foo`, verificar que a Fase A passa direto.
2. Confirmar que `opencode serve` em porta aleatória pode ser descoberto via port file (solução B): rodar `POSITRONIC_OPENCODE_PORT=5050 positronic serve`, verificar se o arquivo `~/.positronic/runtime/opencode.port` aparece com `5050`.
3. Confirmar que o recovery block (solução A) é produzido corretamente quando o slash command é re-invocado sem servidor — esperar erro `ECONNREFUSED`, ver o bloco formatado.
4. Confirmar que a CLI alternativa (`positronic projects create sevap-unesp --skip-bootstrap`) cria a cápsula sem HTTP, e que `/project-create sevap-unesp` subsequente detecta a cápsula existente e segue para a Fase B sem tentar recriar.
5. Reabrir este issue se algum dos itens acima revelar uma lacuna adicional.

## Follow-up provável (não escopado neste issue)

- Mesmo problema afeta `/project-open`, `/project-close`, `/project-delete`, `/projects-list`, `/projects-clone`, `/journal`, `/goal`, `/schedule`, `/memory`, `/skill-*`, `/workshop`. Cada um deles pode falhar com o mesmo erro de transporte. Tratar este issue como raiz e replicar o recovery block (ou centralizar via helper) é desejável, mas é um escopo separado que cabe em uma issue dedicada.
- A Fase B (`project-bootstrap` skill) precisa do servidor HTTP para `instructions.update`/`policy.update`/`git.init`. Se a Fase A passar a ter fallback via CLI, a Fase B ainda trava sem servidor. Talvez a solução de longo prazo seja fazer a Fase B também usar o port file / fallback CLI.

## Referências

- Template do slash command:
  - `packages/opencode/src/command/template/positronic/project-create.txt` — definição literal do template, 59 linhas, sem fallback
- Servidor HTTP:
  - `packages/opencode/src/cli/cmd/serve.ts` — entrypoint do `opencode serve`, sem port file
  - `packages/opencode/src/cli/network.ts` — defaults de `--port`/`--hostname`, default `0`
  - `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts:294-339` — handler `createProject` que delega para `Projects.Service`
- CLI alternativa:
  - `packages/opencode/src/cli/cmd/positronic-projects.ts:259-405` — `positronic projects create`, mesmo `Projects.Service`, sem HTTP
- Registry (compartilhado):
  - `packages/positronic-projects/src/registry.ts:88-95` — schema `CreateInput` (validação)
  - `packages/positronic-projects/src/registry.ts:294-339` — `RegistryImpl.create` (boundary de IO)
  - `packages/positronic-projects/src/service.ts` — `Projects.Service`, `layer`, `node`
- Skill:
  - `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md:11-15` — `$POSITRONIC_URL` e default
  - `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md:368-370` — proibição de escrita direta em `.positronic/*`
- Documentação:
  - `positronic/AGENTS.md:121` — `POSITRONIC_OPENCODE_PORT=4096` declarada mas não lida
  - `positronic/AGENTS.md:159-160` — comando `positronic projects create` documentado como alternativa CLI
  - `positronic/docs/capabilities/project.md:36-44` — doc do capability `experimental.positronic.project.create`
  - `positronic/docs/decisions/0003-server-mode.md` — ADR sobre `opencode serve` estendido (sem daemon próprio)
  - `positronic/docs/decisions/0007-projects-registry.md` — ADR do registry compartilhado entre CLI e HTTP
- Issue anterior:
  - `positronic/docs/issues/0001-editor-suspend-alt-screen.md` — formato de issue seguido nesta entrada
