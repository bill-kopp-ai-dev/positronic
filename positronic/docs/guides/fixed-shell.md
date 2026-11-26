# Comando fixo de shell na agenda

Guia do operador para o checkout. A release instalada não foi reconstruída
por este contrato. A autorização está na
[ADR 0020](../decisions/0020-schedule-run-authorization.md). O ciclo do
processo está na [ADR 0058](../decisions/0058-v2-background-shell.md). O
alcance do usuário nativo, inclusive o Engine quando a
[ADR 0055](../decisions/0055-trusted-host-docker-access.md) se aplica, é o
do usuário do serviço. A aprovação não amplia esse usuário.

## Comando literal

A definição sem `action` continua prompt. A ação fixa é `action: shell` e
`trigger: fixed_shell`. O corpo Markdown fica vazio. O comando, o shell
absoluto, o projeto, a Location canônica, o diretório canônico e o prazo
ficam no frontmatter. Não há substituição a partir de evento, prompt ou
resposta do modelo.

O prazo `deadlineMs` vai de 1 a 1_800_000. É o prazo absoluto do supervisor,
no máximo 30 minutos. A espera inline da agenda é no máximo 2 s e não
substitui esse prazo.

Aprovar:

```sh
positronic schedule authorize <name> --approve-automation
```

Isso grava o fingerprint e a identidade `device:inode` do diretório. Não
exige grants de ferramenta de sessão. O estado fica `current`. Sem
fingerprint o estado é `grants-absent`. Fingerprint diferente é
`approval-stale`. Essa diferença aparece antes de qualquer spawn.

Revogar:

```sh
positronic schedule authorize <name> --revoke
```

Trocar comando, shell, projeto, Location, diretório ou prazo:

```sh
positronic schedule revise-shell <name> \
  --command '<literal>' \
  --shell /bin/sh \
  --project-key <key> \
  --project-path <path> \
  --location <location> \
  --directory <canonical-directory> \
  --deadline-ms <ms> \
  --confirm-invalidation
```

A revisão conserva o fingerprint anterior, limpa a identidade do diretório
e deixa a aprovação obsoleta. Confirmar a invalidação não aprova o comando
novo. Aprovar de novo exige outra chamada a `authorize --approve-automation`
depois de reler a definição.

O digest inclui `authorizationVersion: 3` e os campos de execução. Não
inclui o prompt nem o inode. Uma definição de prompt sem esses campos
conserva o digest v1. Trocar uma definição de prompt para shell recusa o
fingerprint antigo e não admite sessão.

## Política

Imediatamente antes do spawn a agenda relê a definição, a identidade do
diretório e a política. O gate efetivo é `schedule.trigger.fixed_shell` com
o nome da agenda. `deny` pula a ocorrência (`policy-deny`). `ask` bloqueia
(`policy-ask`). Diretório ilegível ou com outro inode pula a ocorrência e
não cria processo. Revogação entre a reserva e essa leitura bloqueia com
`grants-absent` e não cria processo.

## Cancelamento

O ID do job é o ID do run. O dono do recibo é a agenda e esse run. Cancelar
pelo processo que reservou o job:

```sh
positronic schedule cancel <name> <runID> --server <url do opencode serve>
```

O slot só fecha depois que o supervisor responde. Reserva ainda sem spawn
fecha como ocorrência pulada, sem processo. Job `running` continua pendente
até o término confirmado. Um cancelamento local, noutro processo, não é o
supervisor que reservou o ID.

## Incerteza

Os estados do recibo continuam `reserved`, `running`, `completed`, `error`,
`cancelled` e `uncertain`. Reserva sem spawn reabre como `reserved`. Um
`running` que este processo não lançou abre como `uncertain`, sem sinal ao
PID e sem segundo processo. Falha ao ler o recibo também deixa o run
`uncertain` e segura o slot. Ausência do arquivo continua sendo reserva sem
efeito.

Quando o estado é `uncertain`, a frase do operador é: "A execução pode ter
tido efeito e não será relançada."

Esse run bloqueia ocorrência nova da mesma agenda até
`reconcileShell` com o ID do run e o mesmo ID de job. Não há replay
automático. O histórico mostra sobreposição, revogação, prazo, código de
saída, recorte e essa frase. A saída no recibo está cortada em 8 MiB.

## Desligar

Pausar recusa ocorrência nova e conserva a definição Markdown e o histórico:

```sh
positronic schedule pause <name>
```

Job já reservado, `running` ou `uncertain` continua reconciliável e
cancelável. Pausar uma ação fixa não grava o marcador de invalidação dos
alvos V2 de prompt. Retomar não relança um ID incerto.

Apagar remove o Markdown e o índice da agenda. As linhas de histórico
permanecem. Apagar não é o cancelamento do processo.

## O que a fixture mediu

No checkout, com Bun 1.4.2, a suíte do dispatcher usou estes comandos
literais, shell `/bin/sh`, projeto `fixture` em `/projects/fixture` e prazo
de 60_000 ms, salvo o caso do prazo curto:

| Comando | O que fechou |
| --- | --- |
| `printf hi; exit 3` | Um `failed`, detalhe com `exit 3` e o texto `hi`. Um spawn. |
| `printf no` | Reserva sem `launchShell`. Reabertura fecha `skipped` com `shell reservation reconciled without effect` e o recibo continua `reserved`. |
| `sleep 30` | Fica `running`. Outro supervisor marca o recibo `uncertain` sem matar o PID. A agenda não abre outro spawn. `reconcileShell` com outro job falha. O ID certo conserva o run `uncertain`. |
| processo Node que grava um filho e espera | Prazo de 800 ms. O desfecho traz `deadline` e o filho não permanece. Um recibo por ID. |

A política injetada como recusa fecha `skipped` / `policy-deny` e não admite
prompt. A troca de uma definição de prompt para shell fica `approval-stale`
e o trigger de prompt não corre.

O digest de exemplo abaixo é da forma documentada, com `id` fixo
`sched_fixture`, `runAt` 1700000001000 e diretório
`/tmp/positronic-shell-fixture`. Um run real troca o `id` gerado e o
diretório, então o digest muda. A identidade `device:inode` não entra.

```text
a5c5a519ac9ff229a2931c7ed72007347352bcd223a2f2d466fc1dfa45e6425c
```

A suíte verde não qualifica a release instalada.
