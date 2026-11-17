# Issue 0033 — A imagem construída pelo executor não é consumível por outro build: sai sem tag e o recibo só expõe o digest de configuração

> **Revisão de 2026-11-17:** issue encerrada no escopo e na implantação históricos registrados abaixo. Pela [ADR 0057](../../decisions/0057-native-agent-runtime.md), o alvo do agente é nativo; a integração nativa e a distribuição geral não foram qualificadas por este encerramento. MCPs continuam em Docker. Critérios e alternativas anteriores que conflitem com a resolução registrada são histórico.

| Campo | Valor |
| --- | --- |
| Status | **Resolvida em 2026-11-09** — nome/manifesto verificados, localBases e remoção durável implementados; cadeia Notes offline qualificada pelo executor e smoke funcional no agente concluído |
| Severidade | **Média** — não afeta o candidato pinado nem o runtime em uso; bloqueia o objetivo de build sem egress, torna o agente dependente do host em qualquer fluxo de imagem base e degrada a proveniência F3 de imagens construídas localmente |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-09, durante o ciclo de build sem egress do `percival-notes-mcp` |
| Origem | Sessão `ses_e43c860fdffec81YCrFTQdhHVL`, projeto `percival-notes-mcp` (`AlonMeve_StUpcz46A8kbnoYYNk4hdkShmbnNq1comg`) |
| Componentes | [packages/positronic-mcp-docker/src/maintenance.ts](../../../../packages/positronic-mcp-docker/src/maintenance.ts) (comando de build e `imageId`), [packages/positronic-mcp-docker/src/diagnostics.ts](../../../../packages/positronic-mcp-docker/src/diagnostics.ts) (classificação do stderr), [packages/positronic-mcp-docker/src/managed.ts](../../../../packages/positronic-mcp-docker/src/managed.ts) (operações de servidor, sem rename nem tag) |
| Relações | [0032](./0032-host-executor-failures-are-not-diagnosable-by-the-agent.md) — mesmo par agente↔host; o item de diagnóstico daquela issue foi parcialmente resolvido por `4ef530f64f`, que é o que tornou esta falha observável em vez de opaca; [0030](./0030-host-executor-cannot-verify-the-built-container-runtime.md) — o executor constrói mas não inspeciona o resultado; [0028](./0028-oci-agent-cannot-maintain-container-image-lifecycle.md) — a capacidade de manutenção por receita; [0031](./0031-agent-cannot-publish-to-remote-vcs.md) — mesma fronteira, agora numa operação de imagem |

## Resumo

Implementação, qualificação e registro técnico concluídos em 2026-11-09:
[referências consumíveis para imagens construídas pelo executor](../../plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md).
P0–P6/C1–C7 comprovados. As seções seguintes preservam o diagnóstico de abertura.
No Engine atual, iidfile/`.Id` podem retornar manifesto; `configDigest` e
`manifestDigest` agora são observados separadamente.

O executor constrói a imagem e devolve um identificador que **não serve para
consumir essa imagem**:

- o build sai com `--output type=docker,rewrite-timestamp=true`, **sem `name=`**,
  e portanto o `docker` exporter carrega a imagem no store do host **sem nome de
  repositório** (imagem pendurada);
- o recibo expõe `job.imageId`, que é o conteúdo do `--iidfile`, ou seja o
  **digest de configuração** da imagem, não o digest de manifesto;
- o digest de configuração não é um endereço de conteúdo referenciável: o
  BuildKit trata `FROM sha256:<config-digest>` como referência de registry
  (`docker.io/library/sha256:…`) e a build falha a puxar;
- nenhuma operação do gestor ou do executor **nomeia** uma imagem construída:
  as operações de manutenção são `submit`, `scan`, `status`, `cancel`,
  `authorize` e `remove`, e as de servidor não incluem rename nem tag.

Resultado: qualquer fluxo em que um build consome a saída de outro build —
imagens base, variante offline, cadeia de estágios — exige um passo de host
(`docker tag`) que o agente não pode executar, porque o container do agente não
tem socket nem CLI de Docker e o executor não expõe a operação. O objetivo de
build sem egress do `percival-notes-mcp` fica bloqueado exatamente nesse
passo, e a evidência F3 de uma imagem construída localmente fica reduzida ao
digest de configuração, que é um identificador mais fraco e não serve para
puxar a imagem.

## Mecanismo

### O build não nomeia a imagem

`maintenance.ts:941-953` executa:

```
docker buildx build --platform <recipe.platform> --network <recipe.network>
  --provenance=false --output type=docker,rewrite-timestamp=true
  --iidfile <dir>/image.id --file <recipe.dockerfile> … .
```

O exportador `type=docker` aceita `name=`; sem ele, a imagem entra no store sem
tag. Nada mais no executor a nomeia.

### O recibo só expõe o digest de configuração

`maintenance.ts:960`:

```ts
job.imageId = (await readFile(join(directory, "image.id"), "utf8")).trim()
```

O `--iidfile` recebe o **digest de configuração** (o id da imagem). A
validação de formato (`maintenance.ts:263`, `pinned = /^sha256:[a-f0-9]{64}$/`)
aceita-o, e o recibo o transporta como `imageId`. O digest de manifesto — o
endereço que `FROM <nome>@sha256:…` consome e que um registry publica — não é
lido em momento algum: não há `docker image inspect` nem `--metadata-file` do
buildx na fase de build. O resto do recibo observável é `contextSha256`,
`scanSha256`, `sbomSha256`, a versão do scanner, a base de vulnerabilidades, o
gate e a contagem de findings.

### A primitiva falta, o acesso não

O executor **já** executa comandos de imagem do Docker: `image_remove` corre
`docker image rm <imageId>` (`maintenance.ts:1107`). O que não existe é a
operação de *nomear* uma imagem, nem a leitura do digest de manifesto. A
fronteira de segurança não está em questão: o executor já tem o Engine e o
Agent não ganha nada que já não tivesse ao operar uma imagem autorizada.

### Por que o digest de configuração não é referência

Semântica de resolução do BuildKit, verificada por experimento neste ciclo:

| Referência no `FROM` | Resultado |
| --- | --- |
| `percival-notes-runtime:offline-base@sha256:1640d59c…` (imagem **com tag** no store) | resolve localmente; build e scan com 0 findings |
| `sha256:974c5ccc…` (digest de **configuração**, imagem sem tag) | tratada como referência de registry; falha `pull access denied` / `unauthorized` |

## Observação

Três builds de prova no host, todos pela receita `canonical` do
`percival-notes-mcp` (escopo do projeto, `network` e `timeoutMs` movidos
temporariamente e devolvidos depois; revisão de policy devolvida à
`6ee7fa43cd5e36486e820e19ffa2523062cd9e4131cbe9b36dce8f57b3428721`, idêntica à
anterior):

| Job | Conteúdo | Resultado |
| --- | --- | --- |
| `7c2791d4e30a21cc70ba2c02cc6bd8b7355bf3bb18aec4c38e2284f5ae2253cb` | base wheelhouse sobre a base de runtime | **succeeded**, 0 findings, gate vazio; `imageId` `sha256:974c5ccc88bd5211e65aee85bd489e2081db44e158744e01171d483b6db3a9aa`; `contextSha256` `124af663…`, `scanSha256` `2fd3a980…`, `sbomSha256` `94e01de4…` |
| `18015dfea4a5e868c1aa7768380885ff0fa5206940d327c2ae3e55b4369b6573` | sonda: `FROM percival-notes-runtime:offline-base@sha256:1640d59c…` | **succeeded**, 0 findings — prova que base local **tageada** resolve por digest de manifesto |
| `bc0bdfd91e4bbbf3ee823cbf4f3dc68f710c9513803019db5f92ee70b8866873` | variante offline, `--network none`, base wheelhouse por config digest | **phase-failed**, `diagnostic.reason` `registry-authentication`, `stderrBytes` 1550, `truncated` false |

O terceiro build é o caso que abre esta issue: a imagem da primeira linha
existe e está verificada, mas é **pendurada** no store do host, e por isso o
segundo build não a encontra.

Para destravar o objetivo offline hoje, o host teria de executar:

```
docker tag sha256:974c5ccc88bd5211e65aee85bd489e2081db44e158744e01171d483b6db3a9aa percival-notes-wheelhouse:offline-base
docker image inspect --format '{{json .Descriptor}}' percival-notes-wheelhouse:offline-base
```

O primeiro comando cria o nome; o segundo devolve o digest de manifesto para
fixar em `Dockerfile.offline`. É um passo de operador por base, e é exatamente
o tipo de passo que o executor deveria absorver.

## Consequências

1. **Autonomia quebrada no fluxo de imagem base.** O agente constrói, escaneia
   e evidencia a base, mas não a torna consumível; o objetivo de build sem
   egress do `percival-notes-mcp` (seção 8 do plano stage-2) fica a um passo
   de host de distância de ser executado e provado.
2. **Proveniência F3 assimétrica.** O candidato pinado é referenciado por
   digest de manifesto (o registry digest e o digest de manifesto da base
   tagueada do owner); as imagens construídas pelo executor só podem ser
   citadas pelo digest de configuração, que identifica a *configuração* da
   imagem, não o manifesto, e portanto não permite puxá-la nem satisfazer um
   `FROM …@sha256:`.
3. **Artefato referenciado pela evidência pode desaparecer.** Uma imagem sem
   tag é candidata natural a `docker image prune` no host. A evidência F3
   aponta para um identificador que o host pode remover sem qualquer ação do
   executor — o caminho sancionado para remover é `image_remove`, com recibo.
4. **Diagnóstico enganador.** A falha aparece como `registry-authentication`,
   que sugere credencial ou acesso a registry, quando a causa é uma imagem
   local sem nome. Quem lê o recibo concluíria que o problema é de rede ou de
   autenticação — e aclassified de stderr (`diagnostics.ts:56-68`) não tem uma
   classe para "base local ausente".

## Impacto

1. O objetivo de build sem egress, que é a decisão registrada do owner em
   2026-11-09, não fecha sem intervenção manual no host.
2. Todo fluxo de stages — base de runtime, base de wheelhouse, variante
   offline — reproduz o mesmo passo manual, para sempre, porque nada no
   produto impede que o próximo build consuma a saída do anterior.
3. A auditoria de imagens construídas localmente fica mais fraca do que a de
   imagens publicadas, sem que a diferença esteja registada em lado nenhum.
4. O agente volta a aparecer como elo obrigatório, agora num ponto que não é
   de segurança do host, mas de ergonomia da ferramenta.

## Caminhos possíveis

Bill é o único decisor; a escolha abaixo é dele.

1. **Nomear a saída do build.** A receita ganha um campo opcional `outputName`
   (ou o executor deriva um nome determinístico, por exemplo
   `positronic/<projeto>:<receita>-<commit curto>`) e o executor acrescenta
   `name=` ao exportador. O recibo passa a expor o nome sob o qual a imagem
   está disponível. Custo: um campo na receita, uma convenção de nomes, mais o
   `name=` no comando; **nenhum** poder novo — o executor já opera o Engine.
2. **Expor o digest de manifesto no recibo.** Depois do build, o executor lê o
   digest de manifesto da imagem (por exemplo `docker image inspect
   --format '{{.Descriptor.digest}}' <imageId>`, ou o `--metadata-file` do
   buildx) e regista-o no recibo como `manifestDigest`, ao lado de `imageId`.
   Custo: uma leitura extra e um campo no esquema do recibo; fecha a
   proveniência F3 e permite citar a imagem por manifesto.
3. **Operação de primeira classe para nomear uma imagem construída.** Uma
   `image_tag` no mesmo padrão de `image_authorize`/`image_remove`: o agente
   nomeia, por `imageId`, uma imagem que já construiu. Exige uma decisão
   explícita de fronteira, porque é escrita de metadados no store do host —
   ainda que não altere o conteúdo da imagem nem conceda acesso a registry.
4. **Base explícita na receita, validada antes do build.** A receita ganha
   `base` (nome + digest de manifesto), o executor verifica a presença no
   store local antes de construir e, se faltar, devolve uma classe nova de
   diagnóstico (`base-unavailable`) que nomeie a base ausente. Custo: campo na
   receita e uma classe em `diagnostics.ts`; transforma a falha ambígua em
   erro acionável e torna a proveniência da base explícita e conferível.
5. **Rejeitadas.** Publicar a base num registry (exige credencial e um
   registry do owner, fora do escopo); editar o store de Docker a partir do
   container do agente (não há socket nem CLI, e contornaria o executor e a
   sua auditoria).

As opções 1 e 2 são complementares e, juntas, resolvem o caso observado: 1 dá o
nome, 2 dá o endereço de manifesto, e a referência `nome@sha256:manifesto`
passa a resolver como na sonda `18015dfe`. A opção 4 fecha o diagnóstico, que
hoje é enganador.

## Critérios de resolução

- [x] O recibo de um build bem-sucedido expõe o **digest de manifesto** da
      imagem e o **nome** sob o qual ela está disponível no store do host.
- [x] Uma imagem construída pelo executor é consumível por um build posterior
      (`FROM <nome>@sha256:<manifesto>`) sem qualquer passo de operador.
- [x] Um build cuja base não existe no store local falha com uma classe
      específica (`base-unavailable`) que nomeie a base ausente, e não com
      `registry-authentication`.
- [x] A evidência F3 de uma imagem construída localmente pode citar o digest de
      manifesto, e não apenas o digest de configuração.
- [x] O caminho de remoção de imagem construída continua sendo o sancionado
      (`image_remove`, com recibo), e o recibo identifica a imagem por nome e
      por digest de manifesto.
- [x] ADR, runbook e a documentação de capabilities refletem a decisão, com a
      revisão da fronteira de segurança explicitada.

## Limites desta issue

- Não é uma issue do `percival-notes-mcp`: o produto está correto e o seu
  plano não muda por causa disto. O que muda é o tempo até o build offline
  fechar.
- Não pede acesso a registry, credencial nova, nem alteração do store de
  Docker fora do executor.
- Não reabre 0032: o diagnóstico por classe de stderr existe desde
  `4ef530f64f` e foi o que permitiu isolar esta causa; o que falta aqui é a
  primitiva de nomeação e o digest de manifesto.

## Qualificação funcional posterior no agente positronic

Depois da cadeia P6 documentada no [plano de correção](../../plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md),
Bill informou uma nova execução do agente `positronic` usando a receita
`canonical`. O agente reconstruiu runtime (`bbda217d…`, manifesto
`acd98ac4…`), wheelhouse (`fd234fc2…`, `6b121102…`) e offline com
`--network none` (`06e98ea0…`, `6c1640ce…`). Os três recibos reportam
`imageResolution: verified`; Trivy 0.76.1 impôs o gate bloqueante
HIGH/CRITICAL e encontrou zero findings. Não houve tag manual.

O smoke da imagem offline passou em status, stats, write, read do marcador,
search, rm e glob vazio. O segundo build offline do mesmo conteúdo devolveu o
mesmo image ID e `contextSha256` `ab88bb56…`. Isso demonstra repetibilidade
para aquela variante; o manifesto difere do ensaio P6 porque a variante
anterior não criava `/vault`. O agente identificou e corrigiu em `e6a8005`
três defeitos da fixture: o script de verificação do wheelhouse não entrava no
contexto, `python3.12` não era copiado para runtime, e `/vault` não tinha
titularidade `65532:65532`.

A Notes ficou na revisão 22 com a imagem offline, allowlist mínima, rede
`none` e vault da fixture F3. A publicação Notes foi registrada no commit
`0a44d1c` (job `a005b01f…`, receipt `4ae3214c…`). O candidato offline, a
evidência R-05 e a seção do tracker foram registrados no commit local
`5564354` de `pblabs-mcp-index`, sem remote. A suíte reportada passou com 71
testes e 7 skips.

O agente confirmou que a autorização precisa ocorrer antes de restaurar a
policy: `grant()` compara o digest atual da receita com `recipeSha256` do job.
A ordem funcional é build → autorização → pin → validação → restauração;
restaurar antes do grant resulta em `policy-denied`. Ao final, a policy foi
restaurada à revisão `6ee7fa43…`, com `network: default`, sem `localBases` e
`persistedRevision == loadedRevision`. Esses resultados ampliam a evidência de
qualificação; não indicam publicação remota do índice.
