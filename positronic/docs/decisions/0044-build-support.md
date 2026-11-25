# ADR 0044 — Build, workspaces e suporte

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) estabelece builds e releases nativas para o agente como alvo. Registros e pins OCI abaixo documentam a implementação anterior. O monorepo, catálogo, procedência, lock e contratos compartilhados permanecem.

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Packaging OCI, lock, scripts, drivers e configuração precisam operar sem submódulo.

## Decision

Incorporar suporte upstream, unificar catálogo e lockfile, preservar metadados
originais em `vendor/opencode` e adaptar scripts e procedência OCI para o
monorepo. Regenerar e verificar o catálogo após mudanças em fontes incorporadas.
Nos backports da [ADR 0001](./0001-fork-strategy.md), a base fixada continua sendo
a referência. Dependências, lockfile e build são revalidados conforme o impacto
do delta.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `build-support`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `positronic/tests/fork-patched.test.ts`
- `positronic/tests/seed_test.py`
- `positronic/tests/docker-smoke.py`
- `packages/opencode/test/git/git.test.ts`
- `packages/opencode/test/project/worktree.test.ts`
- `packages/schema/test/event-manifest.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Eliminar diffs de tooling por adoção de ferramentas públicas equivalentes; retirar arquivos auxiliares só após auditoria de consumidores.

## Consequences and alternatives

A revisão de release do produto considera o catálogo e os patches mantidos
por mais de seis meses. Uma migração integral qualifica em conjunto a base,
as ferramentas, a identidade Effect e os artefatos afetados. O runtime
preserva a autoridade de `opencode serve`, o storage, as políticas e os
defaults opt-in.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — issue 0015 (2026-10-20)

A [ADR 0046](0046-mcp-execution-ownership.md) orienta fixtures com cleanup
verificado no Engine e ponte nativa fixada por hash. Os drivers sintéticos
exercitam SIGKILL, deadlines, concorrência e recuperação; o Compose OCI
continua sem executor MCP. Build nativo e instalação são opt-in, com backup
e sem migração de HOME. Resultados no relatório da issue 0015.

## Adendo — fixture da issue 0017

A fixture Docker MCP inclui recusa sintética antes do handshake com stderr
acima de 64 KiB e segredo descartável. O driver da issue 0017 usa HOME isolada,
Engine real, imagem Notes fixada e handlers HTTP de produção; espera cleanup
assíncrono por contexto antes de contar sobras. Builds nativos são preparados
em checkout isolado, preservando mudanças concorrentes do workspace.

## Adendo — prova persistente (2026-10-22)

A [ADR 0048](./0048-proof-lifecycle.md) define bundle Git e configuração por
tentativa para o harness F4.0. A unit deixa de depender do checkout mutável;
revisão do helper e revisão da imagem são registradas separadamente. Não há
alteração de fontes incorporadas, dependências, catálogo ou lock nesta correção.

## Adendo — Stage-2 (2026-11-02)

O CI executa a suíte do gestor MCP e todos os arquivos de teste da aplicação.
A aplicação usa subprocessos por arquivo, quatro em paralelo, para isolar
serviços globais e env de fixtures. Cada processo tem deadline de 120s; falha
ou timeout faz a suíte falhar. Nenhum teste é omitido por filtro de remediação.
Os resultados e as correções estão no plano Stage-2, sem aceite por suposição.

O verify também aceita reversão exata para a base upstream fixada: bytes e modo
são conferidos contra `git archive` da base, mesmo que o source-map histórico
registre o fork anterior. Arquivos exclusivos do fork continuam exigindo hash
histórico ou patch auditado. Regressão com repositório Git sintético prova aceite
da reversão e rejeição de alteração/remoção não catalogada; nenhum hash é relaxado.

D-S2-08 autoriza remediação dos pins vulneráveis: snapshot Debian único em
`positronic/build/debian-snapshot.txt`, upgrade dos pacotes herdados em ambas as
stages, lock npm atualizado e patches locais portados para MCP SDK 1.32.1 e
pacote 21.5.1. Effect permanece fixado. Desde 2026-11-22, checkout, CI,
imagem OCI, controlador de update e release nativa usam um único Bun, 1.4.2.
Registros anteriores conservam a versão com que foram executados.
Build/SBOM/scan e limitações dos findings remanescentes ficam no plano Stage-2.

## Adendo — pins e compatibilidade Stage-2 (2026-11-03)

D-S2-08 também cobre o delta de Q-S2-04: `glob 14` e `minimatch 11`, com
overrides globais suportados pelo Bun 1.3.14. As versões diretas usam o catálogo
da raiz. Patches mínimos em `babel-plugin-module-resolver`, `dir-compare`,
`@electron/asar` e `rimraf` adaptam exports nomeados e a API Promise de glob;
não restauram as implementações vulneráveis. A regressão
`positronic/tests/dependency-compat.test.ts` exercita os consumidores instalados
com arquivos reais, incluindo seleção e preservação de arquivos no rimraf.
Pins, builds e scans identificados permanecem registrados no plano Stage-2.

Os logs do CI `41544874786` expuseram concorrência multiplicada: cada arquivo
podia iniciar até vinte testes concorrentes, cada qual com um servidor CLI.
O runner mantém quatro arquivos e limita a concorrência interna do Bun a um;
o deadline de arquivo passa a 300s para acomodar os dois testes Journal de 120s
mais teardown. Falhas agora incluem exit/signal. O typecheck limita Turbo a duas
tasks para evitar disputar memória entre os maiores consumidores no runner.

## Adendo — falhas remotas Stage-2 (2026-11-03, revisão 6.10)

O run `41693001778`, no SHA `a9f2ab1fbbb3983689d8b290a7048eececedebb1`,
mostrou que `bun --cwd positronic/tests test ...` ainda pode resolver o script
da raiz, pois esse diretório não é um package. O workflow executa esses arquivos
a partir de `packages/opencode`, mantendo o guard da raiz. O runner isola
arquivos CLI em lotes individuais e limita os demais a quatro ou ao número de
CPUs disponíveis. Os deadlines e todos os testes são preservados.

O provider-utils fixado pode envolver um timeout do corpo SSE em `APICallError`
quando o primeiro evento ainda não chegou. A normalização reconhece somente
as causas tipadas `HeaderTimeoutError` e `ResponseStreamError`, preservando
mensagem, metadado e retry do mesmo timeout que ocorre após o primeiro evento.
Uma regressão determinística cobre ambos os wrappers; o teste de stream aceita
os dois caminhos do SDK e exige a classificação retryable do produto. Não há
retry genérico para erros HTTP 200 ou causas arbitrárias.

O plano Stage-2 §15 registra as verificações e o CI ainda pendente para o delta.
Uma imagem produzida antes desta alteração continua identificada como evidência
histórica; não representa automaticamente o runtime corrigido.

## Adendo — Stage-2 A-005 (2026-11-03)

O runtime sanitiza stdout/stderr de subprocessos Git antes de expor mensagens
de falha de Git e worktree. A imagem remove permissão de execução dos
interpretadores Perl em `/usr/bin`, mantendo os pacotes Perl porque Git depende
deles; também desabilita o binário dash e aponta `/bin/sh` para Bash em modo
POSIX. O build verifica que Git inicia, `perl -e` e `dash` não executam e `/bin/sh`
usa Bash. Essas medidas são qualificadas no plano Stage-2 e protegidas pelo
catálogo `build-support`; não removem os pacotes da SBOM.

O GNU tar 1.35 do snapshot recebe o backport mínimo de
`positronic/build/tar-cve-2026-5704.patch`, compila para `/opt/positronic/bin/tar`
e o binário vulnerável `/usr/bin/tar` perde execução. O build aplica o patch,
compila, registra ELF/ldd e verifica que somente o binário corrigido executa.

## Adendo — ADR 0055 no gerador de capabilities (2026-11-10)

O gerador de documentação resolve o slug de cada ADR citado pelos descritores
de capability. A nova [ADR 0055](./0055-trusted-host-docker-access.md) foi
incluída nesse mapa para que descoberta/runtime referenciem a decisão vigente;
docs gerados são atualizados pelo gerador oficial. Catálogo e verify registram
o ajuste na família `build-support`.

## Adendo — documentação de capabilities e alvo nativo (2026-11-17)

O gerador de capabilities distingue a implantação Docker existente do alvo
nativo definido pela [ADR 0057](./0057-native-agent-runtime.md). A documentação
de MCP preserva os contratos do gestor e da ponte, com integração nativa ainda
pendente de qualificação. O catálogo registra a alteração do gerador na família
`build-support`; a alteração é documental e não modifica o runtime.

## Adendo — identificação de conta ChatGPT nos erros

O executor HTTP trata `chatgpt-account-id` como dado sensível nos cabeçalhos
e nos valores refletidos em erros do provider, junto das credenciais existentes.
A fixture do runner OAuth e o teste do executor verificam a redação.

## Adendo — E1/E4: contrato de criação e evento de título (2026-11-19)

A superfície `/api/session` aceita `exact` opcional e declara `ConflictError`
para criação divergente; o handler traduz o erro de domínio na fronteira HTTP.
O inventário público de eventos recebe `session.next.title.updated`, durable e
versionado, com o manifesto de eventos atualizado no mesmo passo. As fontes
incorporadas dessa família são `packages/protocol/src/groups/session.ts`,
`packages/schema/src/session-event.ts`, `packages/schema/test/event-manifest.test.ts`
e os artefatos gerados de `packages/client`.

O contrato derivado é gerado, nunca editado à mão: `bun run generate` em
`packages/client` e o SDK legado por `packages/sdk/js/script/build.ts`. O
manifesto de eventos é a asserção de contagem do inventário; qualquer evento
novo ou removido exige realinhá-lo. O catálogo de patches foi regenerado pela
base fixada e verificado por replay, sem conflitos.

## Adendo — diffs por arquivo com orçamento de bytes (2026-11-21)

A geração de diffs do caminho legado V1 em
`packages/opencode/src/snapshot/index.ts` separa metadados da materialização.
Status, contagens e tamanho dos blobs vêm de `--name-status`, `--numstat` e
`git cat-file --batch-check`, que respondem metadado sem abrir conteúdo. O
lote deixou de ser definido por contagem de arquivos e passou a ser limitado
por bytes (4 MiB por lote, 2 lotes concorrentes), com leitura progressiva da
saída do `git cat-file --batch`: um blob por vez, liberado antes do seguinte.

A prévia de apresentação usa contexto finito (3 linhas por hunk), de modo que
o patch segue a mudança e não o tamanho do arquivo. Um arquivo acima do
orçamento por arquivo (1 MiB por lado) não entra no lote — o lote não é
ampliado para acomodá-lo — e é emitido com status, contagens e a marca
`limited` de `FileDiff.Info`, sem patch. O diff completo de um arquivo é
lido sob demanda por `Snapshot.diffFile`, com contexto mais largo (1000
linhas) e orçamento próprio (8 MiB por lado).

O snapshot continua sendo a fonte da restauração: `revert` e `restore` usam
os objetos do Git, e o patch de apresentação não participa disso. Ordem,
contagens e tratamento de binários são preservados.

A regressão está em `packages/opencode/test/snapshot/snapshot-preview.test.ts`;
a medição e os limites estão no
[plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — leitura de branch sem watcher ativo

O estado do watcher serve à emissão de eventos, não é a autoridade para
leituras de branch. `Vcs.branch()` e a comparação que decide se há diff
contra a branch padrão consultam o Git diretamente, inclusive depois de
uma janela sem assinantes. Ver [ADR 0032](0032-context-extension.md).


## Adendo — fontes de navegação de capabilities (2026-11-25)

O gerador de capabilities passa a distinguir a direção nativa e a evidência
OCI datada da identidade de uma instalação atual. O catálogo registra o diff
de `scripts/generate-capabilities-docs.ts`; a saída é regenerada a partir da
fonte. A mudança documental não altera runtime ou contratos de deployment.

## Adendo — revisão do Plano 14

A descrição gerada de MCP aponta para a qualificação nativa datada e para
os limites da ponte registrados no Plano 3. O gerador continua na família
`build-support`; a referência à instalação exige identificação operacional.
