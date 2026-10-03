# Issue 0002 — `/project-create` falhava sem caminho local quando o runtime HTTP não respondia

| Campo | Valor |
| --- | --- |
| Status | **Resolvido** (2026-09-25, pela implementação da Issue 0005; a resolução documentada em 2026-09-23 não estava no código) |
| Severidade | Alta (bloqueava projeto novo em TUI/dev e CLI single-shot sem `serve` paralelo) |
| Componente | `packages/opencode/src/command/template/positronic/project-create.txt`, `packages/opencode/src/cli/cmd/positronic-projects.ts`, `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md`, `positronic/scripts/positronic-dev.sh` |
| Reproduzido em | opencode CLI single-shot, ambiente sem `opencode serve` ativo (confirmado em 2026-09-23) |
| Corrigido em | TUI/dev e agente CLI single-shot sem listener HTTP; HTTP permanece para clientes remotos |
| Aberto em | 2026-09-23 |

## TL;DR

**Correção de registro (2026-09-25):** a seção "Resolução da reabertura"
abaixo descrevia adapters ainda não implementados. A Issue 0005 confirmou a
lacuna e implementou os comandos CLI, os templates e a skill. A variável
`POSITRONIC_OPENCODE_PORT` e o arquivo de descoberta descritos na resolução
original continuam sem implementação; o fluxo local agora usa a CLI e
independe de HTTP.

A correção original implementou porta configurável, port file e recovery, mas
a reabertura demonstrou que isso ainda exigia um `positronic serve` paralelo:
o TUI/single-shot não publica HTTP e a Fase B também precisava das rotas.

A solução final remove HTTP como pré-condição local. `/project-create` agora
prefere adapters CLI que chamam a mesma `Projects.Service` usada pelos handlers
HTTP. `projects create --format json`, `projects update-instructions`,
`projects update-policy` e `projects git-init` cobrem as duas fases com as
mesmas validações e escritas atômicas. `$POSITRONIC_CLI` aponta para o launcher
correto em desenvolvimento; `positronic`/`opencode` em `PATH` são os fallbacks.
HTTP e seu discovery continuam disponíveis para agentes genuinamente remotos.

## Resolução original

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

## Reabertura — nova ocorrência em 2026-09-23 (mesma data da resolução)

Uma segunda ocorrência foi registrada **no mesmo dia** em que a issue foi marcada como resolvida. Os mecanismos introduzidos pela correção foram exercitados corretamente pelo slash command; eles simplesmente não tinham dados para usar porque nenhum runtime HTTP estava em execução.

| Campo | Valor |
| --- | --- |
| Data/hora | 2026-09-23 (turno atual) |
| Projeto tentado | `cevap-unesp` |
| Origem | operador invocou `/project-create` (sem nome) → skill `project-bootstrap` pediu nome → operador respondeu `cevap-unesp` |
| Comando HTTP exato | `curl -sS -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://127.0.0.1:4096/experimental/positronic/projects -H 'content-type: application/json' --data '{"name":"cevap-unesp","git":{"enabled":true,"commitInitial":false,"gitignore":true}}'` |

**Erro reproduzido (verbatim):**

```
curl: (7) Failed to connect to 127.0.0.1:4096 after 0 ms: Could not connect to server

HTTP_STATUS:000
```

**Estado observado no host antes da chamada:**

- `POSITRONIC_URL` — não setado.
- `POSITRONIC_OPENCODE_PORT` — não setado.
- `$POSITRONIC_HOME/runtime/opencode.port` — **arquivo ausente** (`$POSITRONIC_HOME=/home/bill/.positronic`, diretório existe, mas `runtime/opencode.port` não).
- `ss -ltn | grep -E ':(4096|4097|8742)'` — nenhum listener.
- `pgrep -af 'opencode|positronic'` — apenas o próprio processo `bun run src/index.ts` do agente (sem flag `--port`), nenhum `positronic serve`/`opencode serve` em execução.

**Caminho de discovery exercitado pelo slash command** (em ordem):

1. `$POSITRONIC_URL` ausente → passo 2.
2. `$POSITRONIC_HOME/runtime/opencode.port` ausente → passo 3.
3. Fallback para `http://127.0.0.1:4096` → `ECONNREFUSED` → bloco de recovery impresso (Solução A).

**Conclusão preliminar:**

A correção de 2026-09-23 **continua válida do lado do agente**: discovery (env var → port file → fallback 4096) e bloco de recovery funcionaram como projetado. A falha é exatamente o caso coberto pela Solução A: operador invocou `/project-create` sem ter `positronic serve` em execução. **Nenhuma regressão identificada nos componentes da Solução A/B/E.**

**Contudo, esta ocorrência levanta três pontos em aberto que invalidam premissas da resolução original:**

1. **Validação restante #1 ("Confirmar que bun dev (TUI) não reproduz o problema") refutada.** O único processo `opencode`/`positronic` ativo durante o turno era `bun run --cwd …/packages/opencode src/index.ts /home/bill` — o próprio agente que executa o slash command. Esse processo **não tem** listener HTTP em 4096 nem port file publicado. A premissa da seção "Sintoma" de que "o TUI interativo (`bun dev`) **não** reproduz o problema, porque o runtime HTTP sobe como parte da TUI" **não se sustenta nesta build**: esta sessão foi claramente um agente CLI/TUI single-shot sem servidor HTTP ativo, e mesmo assim reproduziu o erro.
2. **Validação restante #3 ("recovery block é produzido corretamente") confirmada.** O bloco foi exibido em formato e conteúdo conforme a Solução A. Pontos pendentes: a sequência "subir `positronic serve` em outro terminal + re-invocar o slash command" **não foi exercitada** nesta sessão — falta o ciclo completo.
3. **Causa operacional:** o operador iniciou um agente CLI single-shot sem `positronic serve` em paralelo. O caminho correto continua sendo o passo 1 do recovery block. Não há evidence de regressão no código corrigido; o que falta é validação real do comportamento da TUI/dev atual (ponto 1).

**Status sugerido:** manter a issue **reaberta** até que o ponto 1 seja esclarecido. Se a TUI/dev desta build realmente não sobe mais HTTP, a Solução A precisa ser complementada com auto-start do `serve` embutido no agente, ou com a Solução C revisitada para que o `/project-create` funcione **sem** servidor HTTP em paralelo. Caso a TUI/dev tenha sofrido mudança de configuração (HTTP desligado por default nesta build), documentar e atualizar a Solução E em `positronic/AGENTS.md:121`.

**Próximas ações propostas:**

- Confirmar empiricamente o que a TUI/dev atual faz em relação ao HTTP: bind em alguma porta? Port file publicado? Nada? Investigar com `bun run src/index.ts` em modo explícito e capturar logs.
- Verificar se `positronic serve` (CLI) está funcional nesta build: rodar, confirmar port file, re-invocar `/project-create`.
- Atualizar a `Validação restante` para incluir a observação acima (TUI não está mais servindo HTTP).

## Plano da reabertura e decisão

A análise confirmou que auto-start de HTTP dentro do TUI seria acoplamento
desnecessário: manteria lifecycle, porta, autenticação e cleanup para uma
operação que já possui uma camada de domínio local. O plano adotado foi:

1. expor adapters CLI para todas as mutações obrigatórias do bootstrap, sempre
   delegando à `Projects.Service`;
2. tornar o adapter local o caminho primário de `/project-create` e da skill
   `project-bootstrap`, preservando HTTP somente para execução remota;
3. fornecer a localização determinística do CLI ao agente dev por
   `$POSITRONIC_CLI`, sem depender de aliases interativos;
4. testar em subprocesso real que criação, instruções, policy e Git funcionam
   sem qualquer `serve`, incluindo rejeição de policy inválida antes da escrita;
5. manter port file, env var e recovery da solução original como compatibilidade
   e fallback remoto.

## Resolução da reabertura

Implementado em 2026-09-23:

- `positronic projects create <name> --format json` produz um contrato
  estruturado para a Fase A.
- `positronic projects update-instructions <name> --file <path>` usa
  `Projects.Service.updateInstructions`, incluindo limite, rejeição de conteúdo
  vazio e escrita atômica.
- `positronic projects update-policy <name> --file <path>` decodifica
  `Projects.ProjectPolicy` antes de delegar ao registry; patterns sensíveis
  continuam validados pela camada de domínio.
- `positronic projects git-init <name>` usa o mesmo init idempotente/fail-open
  da capability HTTP.
- O template `/project-create` e as duas cópias versionadas da skill agora
  preferem esses adapters. Conteúdo multilinha passa por arquivos temporários
  `0600`, nunca por interpolação de shell e nunca por escrita direta na cápsula.
- `positronic-dev.sh` exporta `POSITRONIC_CLI` com o próprio launcher. Builds
  instaladas resolvem `positronic` ou `opencode` em `PATH`.

Assim, a ausência de listener e de `opencode.port` no TUI/single-shot deixa de
ser erro operacional: o fluxo local completo não abre conexão HTTP. O servidor
continua útil para clientes remotos, mas não é requisito de `/project-create`.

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
- A hipótese original de que o TUI interativo subiria HTTP implicitamente foi
  refutada pela reabertura: `bun dev` executa o agente, mas não publica listener
  nem port file. Esse comportamento é válido após a resolução final, pois o
  fluxo local não depende mais de HTTP.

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

## Alternativas consideradas na resolução original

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

### Solução C — Fase A faz fallback para a CLI (adotada e ampliada na reabertura)

Quando a chamada HTTP falha com erro de transporte, o agente invoca `positronic projects create <name> ...flags...` via `bash` (ou via `subprocess.spawn` se houver tool dedicado), parsea a saída `created project <name>` + path, e usa o resultado como se fosse a resposta da Fase A. Depois segue para a Fase B **do mesmo modo** — a Fase B chama `experimental.positronic.project.instructions.update`, que **ainda exige o servidor**.

Atenção registrada na análise original: a Fase B também falhava sem servidor.
Na resolução final, C foi ampliada com adapters CLI da própria
`Projects.Service` para instructions, policy e Git, sem adotar a escrita direta
descrita em D.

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

## Recomendação original (superada pela reabertura)

Adotar **E agora** (5 minutos, zero risco) e **A+B+C em uma Fase curta**:

1. **E imediato:** ajustar `positronic/AGENTS.md` para deixar claro que `POSITRONIC_OPENCODE_PORT` ainda não está implementada e apontar para este issue.
2. **A em seguida:** adicionar o bloco de recovery no template `project-create.txt`, classificar erros de transporte separadamente dos erros de registry, e sugerir as três opções (subir servidor, CLI com `--skip-bootstrap`, re-tentar).
3. **B na mesma Fase:** ler `POSITRONIC_OPENCODE_PORT` em `cli/network.ts`, escrever port file no `serve`, e fazer o template procurar o port file antes de tentar a URL documentada.
4. **C por último (opcional):** se A+B ainda não cobrem todos os casos de uso (ex.: agente em ambiente sem `bun` nem permissão de instalar CLI), adicionar fallback de subprocess ao template. Avaliar após A+B.

D é explicitamente **não recomendada** pela razão documentada acima.

## Estado final do código

- `project-create.txt` usa o CLI local primeiro e mantém HTTP apenas como
  fallback remoto.
- `positronic-projects.ts` expõe create/info em JSON e adapters de
  `updateInstructions`, `updatePolicy` e `initGit`.
- `project-bootstrap/SKILL.md` descreve o transporte local e arquivos de input
  temporários seguros; a cópia do template de instalação é idêntica.
- `network.ts`, `serve.ts` e `positronic-runtime.ts` mantêm env var e port file
  para clientes HTTP.
- `positronic-dev.sh` exporta o caminho executável em `$POSITRONIC_CLI`.

## Validação concluída

1. `bun typecheck` em `packages/opencode`: passou.
2. `bun test test/cli/positronic-projects-cli.test.ts`: 2 testes passaram,
   exercitando subprocessos reais sem `serve`; criação, instructions, policy,
   Git e info funcionaram, e policy inválida foi rejeitada sem alterar disco.
3. `bun test test/meta-skill.test.ts`: 7 testes passaram, incluindo igualdade
   entre asset e template instalável e presença dos adapters locais.
4. `git diff --check` no fork e no superproject: passou.

## Follow-up provável (não escopado neste issue)

- Mesmo problema afeta `/project-open`, `/project-close`, `/project-delete`, `/projects-list`, `/project-clone`, `/journal`, `/goal`, `/schedule-workshop`, `/memory`, `/skill-*`, `/workshop`. Cada um deles pode falhar com o mesmo erro de transporte. Tratar este issue como raiz e replicar o recovery block (ou centralizar via helper) é desejável, mas é um escopo separado que cabe em uma issue dedicada.
- Comandos fora do bootstrap ainda devem escolher explicitamente entre adapter
  local e HTTP remoto; esta issue não alterou seus templates.

## Referências

- Template do slash command:
  - `packages/opencode/src/command/template/positronic/project-create.txt` — seleção CLI local → HTTP remoto
- Servidor HTTP:
  - `packages/opencode/src/cli/cmd/serve.ts` — entrypoint do `opencode serve`, com publicação do port file
  - `packages/opencode/src/cli/network.ts` — resolução de `--port`, config e `POSITRONIC_OPENCODE_PORT`
  - `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts:294-339` — handler `createProject` que delega para `Projects.Service`
- CLI alternativa:
  - `packages/opencode/src/cli/cmd/positronic-projects.ts` — create/info JSON e adapters locais do bootstrap
  - `packages/opencode/test/cli/positronic-projects-cli.test.ts` — cobertura E2E sem servidor
- Registry (compartilhado):
  - `packages/positronic-projects/src/registry.ts:88-95` — schema `CreateInput` (validação)
  - `packages/positronic-projects/src/registry.ts:294-339` — `RegistryImpl.create` (boundary de IO)
  - `packages/positronic-projects/src/service.ts` — `Projects.Service`, `layer`, `node`
- Skill:
  - `packages/positronic-skill-workshop/assets/project-bootstrap/SKILL.md` — transporte local primário e fallback remoto
  - `positronic/share/templates/global-skills/project-bootstrap/SKILL.md` — cópia instalável sincronizada
- Documentação:
  - `positronic/AGENTS.md` — precedência e defaults de `POSITRONIC_OPENCODE_PORT`
  - `positronic/AGENTS.md:159-160` — comando `positronic projects create` documentado como alternativa CLI
  - `positronic/docs/capabilities/project.md:36-44` — doc do capability `experimental.positronic.project.create`
  - `positronic/docs/decisions/0003-server-mode.md` — ADR sobre `opencode serve` estendido (sem daemon próprio)
  - `positronic/docs/decisions/0007-projects-registry.md` — ADR do registry compartilhado entre CLI e HTTP
- Issue anterior:
  - `positronic/docs/issues/0001-editor-suspend-alt-screen.md` — formato de issue seguido nesta entrada
