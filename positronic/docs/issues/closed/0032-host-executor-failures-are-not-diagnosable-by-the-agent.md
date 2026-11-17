# Issue 0032 — Falhas do executor host não são diagnosticáveis pelo agente: stderr descartado, erro VCS genérico e policy fora do alcance

> **Revisão de 2026-11-17:** issue encerrada no escopo e na implantação históricos registrados abaixo. Pela [ADR 0057](../../decisions/0057-native-agent-runtime.md), o alvo do agente é nativo; a integração nativa e a distribuição geral não foram qualificadas por este encerramento. MCPs continuam em Docker. Critérios e alternativas anteriores que conflitem com a resolução registrada são histórico.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida** — implementação/implantação da 0032 e prova Notes concluídas; evidência final conciliada em 2026-11-09 |
| Severidade | **Média-alta** — não quebra o produto, mas torna o operador elo obrigatório em toda build e toda publicação, e impede o agente de distinguir, corrigir ou evenciar a falha que o próprio executor produziu |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-08, durante o encerramento das pendências de `docs/issues` do `percival-notes-mcp` |
| Origem | Sessão `ses_e43c860fdffec81YCrFTQdhHVL`, projeto `percival-notes-mcp` (`AlonMeve_StUpcz46A8kbnoYYNk4hdkShmbnNq1comg`) |
| Componentes | [packages/positronic-mcp-docker/src/maintenance.ts](../../../../packages/positronic-mcp-docker/src/maintenance.ts) (fases de execução, derivação de receita), [packages/positronic-mcp-docker/src/vcs.ts](../../../../packages/positronic-mcp-docker/src/vcs.ts) (publicação, validação de origem), implantação do executor (localização da policy) |
| Relações | [0030](./0030-host-executor-cannot-verify-the-built-container-runtime.md) — mesmo padrão de fase ausente no executor; [0028](./0028-oci-agent-cannot-maintain-container-image-lifecycle.md) — a capacidade de manutenção por receita; [0031](./0031-agent-cannot-publish-to-remote-vcs.md) — mesma fronteira agente↔host, agora com causa não observável |

## Resumo

Encerramento e conciliação no [plano 0032](../../plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md#conciliação-e-encerramento--2026-11-09),
com registro técnico da execução atual no [plano 0033](../../plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md).
O diagnóstico abaixo é histórico; a 0030 permanece independente.

Três bloqueios surgiram no mesmo ciclo, todos com a mesma raiz: **o executor
host executa a operação, mas o seu resultado observável não chega ao agente de
forma acionável**.

1. A fase de build **descarta o stderr** e o recibo carrega apenas
   `phase-failed` com o exit code. O primeiro build executado por esta receita
   para um projeto registado falhou, e o agente não consegue distinguir entre
   rede bloqueada, builder ausente, base indisponível ou erro no Dockerfile.
2. O publicador VCS converte **qualquer erro não tipificado** em
   `source-invalid`, um código genérico que não indica qual validação falhou —
   e o `requestId` devolvido pela ferramenta não é o `jobId` do recibo, então o
   agente nem consegue ir buscar o recibo. A causa do caso observado foi
   apurada por experimento: o grant exige `.githooks/pre-push` na árvore do
   commit alvo, o ficheiro ausente levanta `ENOENT` num `realpath()` e o erro
   não tipificado vira `source-invalid`.
3. Os arquivos de policy do executor ficam **fora de qualquer caminho montado no
   container do agente**. O agente não pode ler a receita efetiva, não pode
   observar o `network`/gate em uso e não pode aplicar a mudança que o
   operador autoriza — nem com o token de operador do gestor.

O agente executou tudo o que é executável a partir do container (scan, SBOM,
autorização, evidência, correções de código e documentação). O que resta exige
o host, e a informação para agir no host não chega ao agente.

## Bloco 1 — A fase de build descarta o stderr

### Mecanismo

`maintenance.ts:634-668` executa cada fase como processo filho e captura apenas
`stdout`:

```ts
stdio: ["ignore", "pipe", "pipe"],
...
child.stdout!.on("data", (chunk: Buffer) => { /* acumulado só quando há artefato */ })
child.stderr!.resume()
...
if (!acceptedExitCodes.includes(code) || size > 64 * 1024 * 1024 || this.active?.cancelled)
  throw new Error("phase-failed")
```

O `stderr` é drenado e descartado. O comando de build é
(`maintenance.ts:843-860`):

```
docker buildx build --platform <recipe.platform> --network <recipe.network>
  --provenance=false --output type=docker,rewrite-timestamp=true
  --iidfile <dir>/image.id --file <recipe.dockerfile> --build-arg … .
```

### Observação

Cinco jobs de build para a receita `canonical` do `percival-notes-mcp`
terminaram na fase `build` com exit 1, em 9–12 s cada, sem nenhum log:

| Job | Início | Commit | `contextSha256` (prefixo) |
| --- | --- | --- | --- |
| `1c7c4614f7067ed0c8a7d516fd576d0b816140724fd85ae70fb7dae5c7121e08` | 2026-11-08T18:04:31Z | `b0b25cf` | `fa0041c7…` |
| `1e94c5a9d118a599b1aca8cec7672686a401c564003eca5999df9c036b7a7873` | 2026-11-08T18:11:01Z | `b0b25cf` | `fa0041c7…` |
| `b645c43fae9521b12b57588a7cd25191875ee84df7ded7521364c35f1aa30b4e` | 2026-11-08T18:43:30Z | `d64676f` | `8a582c9d…` |
| `10ad237f95828bb85ea7fc75a4537f1ab568aa2a706db41827cb62a68fc6f453` | 2026-11-08T18:46:32Z | `d64676f` | `8a582c9d…` |
| `ad5502d4c2edd822e3858b18ee4b30f76ed07a4a47ec3d6ea67e9a391363f194` | 2026-11-08T18:55:02Z | `3d21205` | `bda089cc…` |

`--print-logs` e `--log-level DEBUG` não produzem nada além do próprio log do
CLI. O `recipeSha256` permaneceu `b98957d6bf0d146a9e53cfc9d12217455ee183f56f70d3e5a8731f140d8194a7`
em todas as tentativas: a receita é resolvida no carregamento da policy
(`maintenance.ts:105-142`, `loadPolicy`), e `network`, `rejectSeverities`,
`timeoutMs`, `maxFiles` e `maxBytes` vêm **apenas** dos defaults
`registeredProjects` do arquivo de policy. O único override do lado do projeto
é `operations.image.{dockerfile,context,platform}` em
`.positronic/project.json` (`maintenance.ts:105-108`), e ele também só entra em
vigor com um restart do executor.

### O que foi descartado como causa

- **Não é o Engine.** A fase `engine` (`docker info`) termina com exit 0 em
  todos os jobs, e o `engineSha256` é constante
  (`57ae74da2442b4382413e691d56abf49617d4e6eb1e5fac298b973fbd263c43f`).
- **Não é o scanner.** O `scan` da **mesma receita** e do **mesmo host**
  concluiu com sucesso (recibo `02b5f0ff4d0f420ba362242b0a23021971c5e1231bb25ea1d51d653cc5c97e14`,
  Trivy 0.76.1, base de 2026-11-07, 0 findings, gate vazio).
- **Não é disco.** 147 GB livres (69 % de uso) no volume do host.
- **Não é ausência das bases.** O inventário do host contém
  `debian:4cee6ff3…` e `python:2b4f19da…`, os digests fixados no `Dockerfile`.
- **Não é regressão do produto.** A receita `canonical` deste projeto foi
  registada em 2026-11-07 e **nunca executou um build** pelo executor: a
  operação de imagem exercitada até aqui foi apenas o scan do pin. Esta é a
  primeira build por esse caminho.

### Consequência

O agente não pode corrigir o que não consegue ver. O único caminho disponível é
pedir ao operador que rode o comando à mão no host, o que devolve
exatamente o passo manual que o executor deveria absorver.

### Experimento prepared e por que não decidiu

Um `Dockerfile.probe` sem rede (`FROM scratch`) com o override
`operations.image.dockerfile` permitiria separar "buildx/Engine" de "passos de
rede do Dockerfile". O `recipeSha256` permaneceu idêntico com o override
aplicado, confirmando que a receita é resolvida no carregamento da policy: o
experimento exige restart do executor, que o agente não pode provocar. O probe
foi removido do repositório do produto (`3d21205`, `d6753b8`) e o procedimento
ficou registrado na nota de evidência do candidato.

## Bloco 2 — `source-invalid` não diz o que falhou

### Mecanismo

`vcs.ts:500-520` (dry-run) e `vcs.ts:573-575` (publicação) convergem para:

```ts
throw cause instanceof VcsError ? cause : new VcsError("source-invalid")
```

`source-invalid` é o código de fallback para **qualquer** erro não tipificado
no caminho de congelamento da fonte (`vcs.ts:590-670`): `lstat` do `hostRoot`
inexistente (`vcs.ts:972-988`), cópia de objetos com layout inesperado
(`vcs.ts:1018-1036`), `git cat-file`, `git fsck --strict`, `git merge-base
--is-ancestor`, `git rev-list`, `git pack-objects` ou `git index-pack --strict`
com saída não zero.

### Observação

- `vcs_status` funciona: remoto `refs/heads/main` = `68af31ed1d7cce051470e96d3e770861e1870260`.
- `publish` falha com `source-invalid` para o commit alvo **e** para um dry-run
  sem efeito (alvo igual ao remoto), o que descarta divergência de remoto.
- O `requestId` devolvido pela ferramenta (`b6b20f33…`, `b9efff9e…`) não é
  consultável: `vcs_operation` com ele responde `request-not-found`, e o
  dry-run não expõe o `jobId` do recibo. O agente não tem como buscar o recibo
  que poderia conter o detalhe.

### Causa raiz apurada por experimento

O grant VCS dos projetos registados usa
`checks: { type: "hook", hook: ".githooks/pre-push", bun, dependencies }`, e o
publicador resolve o hook no **checkout congelado do commit alvo**
(`vcs.ts:671-679`):

```ts
const hook = join(checks, profile.hook)
if ((await realpath(hook)) !== hook || !(await lstat(hook)).isFile())
  throw new VcsError("checks-failed")
```

`realpath()` num ficheiro inexistente levanta `ENOENT` — um erro **não
tipificado** — que o `catch` do dry-run converte em `source-invalid`
(`vcs.ts:518`). O repositório `alternative-positronic` tem `.githooks/pre-push`
na árvore; o `percival-notes-mcp` não tem nenhum hook.

Experimento (2026-11-08, commits de probe revertidos depois):

| Estado do `percival-notes-mcp` | Dry-run de `publish` |
| --- | --- |
| Sem `.githooks/pre-push` | `source-invalid` |
| Com `.githooks/pre-push` (probe trivial) | **`checks-failed`** — o código de erro avança, confirmando a causa |
| Com hook + `node_modules/` de exemplo | `checks-failed` — o gate seguinte (caminhos de dependência, `bun` ou o sandbox `bwrap`) rejeita o projeto |

O `dry-run` do `alternative-positronic` — repositório que tem o hook — é
**válido** (`valid: true`, `checksSha256` `4c27f4e1…`) para um commit local
ainda não publicado. Portanto o caminho de publicação funciona; o que falha é
o **perfil do grant** derivado para o `percival-notes-mcp`, que espera um hook
e um conjunto de dependências que o produto Python não tem.

### Validações replicadas pelo agente, todas aprovadas

| Validação do publicador | Resultado local |
| --- | --- |
| `sourceRoot`: caminho canônico, `uid`, modo sem escrita de grupo/outros | aprovado (`0700`, uid do agente) |
| `.git`, `.git/objects`, `.git/objects/info` como diretórios reais | aprovado |
| Ausência de `alternates`, `http-alternates`, `commondir`, `shallow` | aprovado |
| Cópia congelada: `cat-file -e <alvo>^{commit}` | exit 0 |
| Cópia congelada: `fsck --strict --no-reflogs --no-dangling <alvo>` | exit 0 |
| `merge-base --is-ancestor <remoto> <alvo>` | exit 0 |
| `rev-list --reverse <remoto>..<alvo>` | exit 0 |
| `core.hooksPath` / `include.path` ausentes e sem hook `pre-push` (ramo `checks: none`) | aprovado |

### Consequência

O repositório, os commits e o remoto estão íntegros; a falha é do **perfil do
grant** do `percival-notes-mcp` (hook ausente na árvore e dependências de um
perfil	modelado para o monorepo do Positronic). O agente não pode corrigir a
parte do grant — está fora do seu alcance — e não pode saber qual parte da
suas correções é a que falha, porque o código de erro não progride: o mesmo
`source-invalid` cobre tudo.

Há dois caminhos de correção, ambos com decisão do owner:

- **(a) `checks: none` para o `percival-notes-mcp`**, como já configurado para
  o `weather` no registro de implantação do plano 0031. Exige uma linha na
  policy VCS do host; o publicador passa a exigir apenas que o repositório
  **não** tenha `core.hooksPath`, `include.path` nem hook `pre-push` — condição
  que o repositório já cumpre e que o agente replicou localmente.
- **(b) um `.githooks/pre-push` real no produto**, executando a suíte
  canônica, mais um grant com `bun` e `dependencies` adequados ao projeto
  Python. Existe aqui uma questão de segurança a decidir: o hook é lido do
  **commit alvo**, ou seja, é gravável pelo agente — a proteção atual é o
  sandbox (`bwrap --unshare-all --cap-drop ALL`, sem rede, sem credencial),
  não a autoria do hook. O plano 0031 registra a intenção de "preservar os
  checks existentes sem executar código gravável pelo agente num processo com
  credenciais do host"; com a implementação atual, essa intenção só se sustenta
  para hooks que o agente não escreva.

## Bloco 3 — A policy do executor está fora do alcance do agente

### Mecanismo

`loadPolicy` exige que o arquivo de policy esteja sob o `HOME` do executor
(`maintenance.ts:73-77`, `vcs.ts` equivalente), e a implantação guarda
`vcs-policy.json`, a policy de manutenção e o `vcs-state` **ao lado da
implantação, fora de `HOME`/`Projects`/bridge montados** (registro de conclusão
do plano 0031).

No container do agente:

- `POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE` e
  `POSITRONIC_EXECUTOR_VCS_POLICY_FILE` não estão no ambiente;
- o único volume do agente é `/home/bill/.positronic`,
  `/home/bill/Projects` e `/home/bill/.positronic-reports`; o diretório da
  implantação do executor não está montado;
- o token de operador do gestor (cabeçalho `x-positronic-operator`, usado por
  `/opt/positronic/runtime/mcp-reconcile.ts`) abre a API do gestor, mas ela
  não expõe leitura nem escrita de policy: as rotas disponíveis são
  `install`, `activate`, `image`, `metadata`, `save-config`, `forget-config`,
  `delete`, `restore`, `recover-transition`, `discover`, `browse-path`,
  `reconnect`.

### Consequência

Três coisas que o operador autorizou por escrito ficam impossíveis de executar
pelo agente:

1. **Fixar a severidade de rejeição** do gate de scan. A receita está com
   `scanGate: report-only` (`rejectSeverities: []`), então "scan limpo" é
   evidência, não gate. A projeção de capabilities expõe `scanGate`, mas a
   receita efetiva não expõe `network`, `platform`, `timeoutMs`, `maxFiles`,
   `maxBytes` nem o `dockerfile`/`context` resolvidos.
2. **Corrigir o `--network` da build** (e verificar se é `none`), que só muda
   com restart do executor.
3. **Diagnosticar o build**, porque nem o `stderr` nem a receita efetiva chegam
   ao agente.

## Impacto

1. **Autonomia quebrada exatamente no que foi autorizado.** O operador
   autorizou todas as ações; o agente executou as alcançáveis e entregou as
   demais como pendências de host sem causa observável.
2. **Falha sem causa observável é pior que falha com causa.** Uma receita que
   nunca executou build falhou na primeira tentativa e o sistema não consegue
   dizer por quê — o mesmo desenho que abriu 0030 e 0031 volta a aparecer.
3. **Gate de segurança degradado para report-only.** O `scanGate` continua
   vazio porque o agente não alcança a policy, e a decisão registrada de usar
   o scan do host como gate de builder fica sem teeth.
4. **Auditoria incompleta.** O recibo prova o que foi feito, não o que falhou:
   nem o motivo da falha de build, nem o `jobId` consultável de VCS, nem a
   receita efetiva em uso.
5. **Risco de repetição.** Sem o stderr, a próxima falha de build pode ser
   atribuída ao produto em vez do host — o inverso do que a evidência
   sustenta.

## Caminhos possíveis

Bill é o único decisor; a escolha abaixo é dele.

1. **Diagnóstico no executor, sem novo privilege.** O recibo da fase de build
   carrega o stderr da fase, limitado e redigido (por exemplo, as últimas
   linhas de erro do `docker buildx`, sem variáveis de ambiente), e o publicador
   VCS distingue as etapas (`source-root`, `object-copy`, `cat-file`, `fsck`,
   `ancestor`, `checks`) em vez de colapsar tudo em `source-invalid`. Fecha o
   diagnóstico para todos os projetos, sem ampliar a fronteira de segurança:
   o conteúdo já existe no host e passa a ser observável por quem autorizou a
   operação. Custo: alteração no executor, nova imagem do agente.
2. **Receita efetiva observável.** A projeção de capabilities e o recibo
   passam a expor os campos que determinam o resultado (`network`, `platform`,
   `rejectSeverities`, `timeoutMs`, `maxFiles`, `maxBytes`, `dockerfile` e
   `context` resolvidos), de modo que o agente possa dizer "o build correu com
   `--network none`" sem depender de um restart. Custo: superfície de leitura
   maior, ainda sem qualquer poder de escrita.
3. **Policy aplicável por comando.** Um caminho suportado e auditado
   (`positronic mcp maintenance policy set --project … --reject-severities
   HIGH,CRITICAL`, com validação de posse e registro), para que a decisão
   registrada pelo owner seja executável pelo agente sem edição manual de
   arquivo fora do seu alcance. Custo: novo poder de escrita no host —
   exige revisão explícita da fronteira.
4. **Manutenção manual pelo operador, com procedimento escrito.** O operador
   executa o `docker buildx build` da receita no host, captura o stderr e
   aplica a policy; o agente registra o resultado como evidência e continua o
   ciclo (scan, autorização, pin, validação). Custo: uma sessão com Docker no
   host por ciclo; não fecha a lacuna para o próximo agente.
5. **Correção do grant VCS do `percival-notes-mcp`** — decidir entre
   `checks: none` (como o `weather`) e um `.githooks/pre-push` real com
   `dependencies` adequados ao projeto Python. É uma linha de policy ou um
   ficheiro no produto, mais a decisão de segurança sobre hooks graváveis
   pelo agente. Custo: baixo se for `checks: none`; exige coordenação
   repo↔policy se for hook.
6. **Rejeitada: encaminhar argv livre ao executor.** Romperia a fronteira que a
   ponte existe para preservar. Registrada para deixar a decisão explícita.

## Critérios de resolução

- [ ] O recibo de um job de build que falha traz a causa da fase que falhou,
      em forma limitada e redigida, e `phase-failed` deixa de ser a única
      informação disponível.
- [ ] A publicação VCS distingue, no erro, qual validação de origem falhou, e
      o `requestId` devolvido à ferramenta é consultável pelo agente para
      obter o recibo correspondente.
- [ ] Um hook ausente no commit alvo produz `checks-failed` — com indicação
      do caminho esperado — em vez do genérico `source-invalid`.
- [ ] O grant VCS do `percival-notes-mcp` está resolvido: `checks: none` com o
      repositório sem hook, ou um `.githooks/pre-push` real com dependências
      compatíveis, e a decisão sobre hooks graváveis pelo agente está
      registrada.
- [ ] A receita efetiva do projeto é observável pelo agente (`network`,
      `platform`, severidades de rejeição, limites e caminhos resolvidos), sem
      depender de reiniciar o executor.
- [ ] Existe um caminho suportado para o agente aplicar uma mudança de policy
      autorizada pelo owner — ou a decisão explícita de que a policy permanece
      escrita exclusivamente pelo operador, com o procedimento registrado.
- [ ] Um build da receita `canonical` do `percival-notes-mcp` executa até
      `complete` com scan e SBOM, e o recibo é referenciado na evidência F3 do
      produto.
- [ ] ADR, runbook e a documentação de capabilities refletem a decisão, com a
      revisão da fronteira de segurança explicitada.
