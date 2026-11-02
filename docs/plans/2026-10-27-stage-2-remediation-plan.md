# Stage-2 — Remediação do agente Positronic

**Data / revisão:** 2026-10-27 / 1.0; revisado em 2026-11-02 / 2.0; revisado em
2026-11-02 / 3.0; processo simplificado em 2026-11-02 / 3.1.

**ID / estado:** S2-AP / **execução parcial**. A revisão 2.0 reconciliou o plano
com a execução do Percival (`/home/bill/Projects/nanobot`) e com o estado real do
código, sem executar ação de remediação. A revisão 3.0 registra a **execução
efetiva** de duas ações nesta revisão: **A-001** (restauração do corpus de ADRs e
documentos de suporte a partir do histórico) e **A-007(b)** (substituição integral
do Docker MCP Catalog pelo índice PBLabs local e byte-pinado). As demais ações
continuam **não executadas** ou parciais, e nenhum gate novo foi aprovado.

**Checkout executor:** `/home/bill/Projects/alternative-positronic`.
**HEAD de referência desta revisão:** `595b631f90b39a72f158630e0f647014fd1c6703`
(base); commit de implementação `110628084a` (registrado na seção 6).
**Responsável / autoridade:** Bill Kopp (`bill.kopp.dev@gmail.com`), unico owner
das aplicacoes e da IaC, unico colaborador humano, decisor e signatario da
Positronic Bean Labs. Website: `labs.positronicbean.com`, em desenvolvimento.
Agentes prestam apoio tecnico nos lotes autorizados, sem aprovadores adicionais.

### Diretriz vigente — processo enxuto (revisao 3.1)

Aplica-se R-LEAN da revisao 2.4 do
[coordenador](../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md)
e a politica dos `AGENTS.md`. Esta diretriz substitui exigencias processuais
antigas abaixo, preservando fatos historicos e criterios tecnicos:

- Uma instrucao de Bill autoriza o escopo solicitado entre os checkouts afetados;
  nao exigir PR, assinatura, handoff ou novo aceite por ADR, teste ou comando.
  Nova consulta apenas para escopo/risco nao aceitos ou dado essencial ausente.
- A-001/D-03/R-04: a revisao do delta das 15 familias cabe ao agente tecnico;
  nao depende de revisao pessoal adicional de Bill. Preservar `verify`, catalogo
  pelo fluxo suportado e build canonico; nenhum build foi executado nesta revisao.
- Validar o delta, reusar resultados validos do mesmo artefato/ambiente equivalente
  e repetir somente checks invalidados. V-* sao dimensoes tecnicas, nao aceites
  humanos separados; ausencia de RepoDigest/publicacao nao bloqueia V-BUILD local.
- Reconciliar tracker e atualizar documentos pertinentes autonomamente dentro do
  lote autorizado. As secoes 6/7 sao um fechamento: registro principal aqui e
  resumo/referencia no coordenador, sem pacote duplicado ou revalidacao obrigatoria
  do relatorio historico. Sincronizacao pendente nao reabre resultado tecnico.
- Defaults suportados, uma fonte por setting e overrides necessarios; nao criar
  confirmacoes repetidas para configuracao comum. Preservar CAS, secrets, dados,
  ownership e controles de ampliacao de privilegios.
- Autorizacao operacional pode cobrir um lote completo e seus alvos, sem janela
  apenas cerimonial ou novo aceite por comando. Se faltar interface ou intervencao
  manual, parar e informar Bill com a acao exata. Nao operar recursos Percival
  pelo gestor Positronic, nem migrar HOME implicitamente.

Esta revisao e apenas documental, com commit/push em `main` solicitados por Bill;
nao autoriza implementar o backlog, publicar imagens, instalar ou reiniciar runtime.
Os estados da execucao 3.0 abaixo nao foram promovidos por esta simplificacao.

## 1. Objetivo e fontes

Tratar os 11 achados da **seção 6** do
[relatório Positronic](../../../positronic-bean-IaC/docs/reports/2026-10-27-alternative-positronic-iac-readiness-report.md#6-achados-issues-e-inconsistências),
com as ações/aceites das seções 7 e 9: 11 ações (2 P0, 2 P1, 7 P2).
Baseline do diagnóstico e HEAD na emissão: `e869d8d185515937efad0388f1f03a3d1fba7142`;
há exclusões documentais preexistentes em `positronic/docs`, inclusive planos/ADRs.
O destino deste novo plano é `docs/plans/`, conforme solicitação do operador;
as referências F5.0/F6.0 são históricas, a reconciliar antes da execução.

[Coordenador stage-2](../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md)
— retorno S2-AP, seções 3 e 7. Consultar também a
[consolidação](../../../positronic-bean-IaC/docs/reports/2026-10-26-stage-1-consolidated-readiness-report.md)
e [D-01..D-06](../../../positronic-bean-IaC/docs/decisions/2026-10-27-iac-stage-1-scope-and-pilot-decisions.md).

Emissão inicial documental; execução local parcial registrada na seção 6.
Preservar `opencode serve` como autoridade, catálogo auditado por SHA,
CAS privado e fronteiras de packages. Não ampliar multi-tenancy: **D-02** aceita
operadores cooperantes, sem isolamento entre tokens da instalação. **D-03** mantém
F-001 P0 aberto até revisão do owner e build canônico; imagem diagnóstica não serve
como candidata. Nenhum aceite nativo/F5/F6 é reaberto ou fechado automaticamente.

### 1.1. Reconciliação com a execução do Percival (2026-11-02)

O Percival (`/home/bill/Projects/nanobot`) executou o Stage-2 e **fixou decisões
e padrões de implementação** que este plano deve absorver. Eles são **contratos
externos e decisões de política**; a arquitetura interna do Percival **não** é
modelo a copiar, conforme já registrava a seção 5.1.

| Decisão/padrão do Percival | Origem | Situação no Positronic (verificada nesta revisão) |
|---|---|---|
| `server.json` externo + `pblabs.app.yaml` operacional versionada; destino `pblabs-mcp-index`; **Docker MCP Catalog fora** | `R-06`, C03 aprovado por Bill em 2026-10-29 (SHA IaC `bf9c2520`) | **Implementado na revisão 3.0 (substituição integral, não auxiliar).** O `adapter.ts` que consultava `docker mcp catalog list/show/pull` foi removido, junto de `projection.ts` e `store.ts`. O cliente novo (`packages/positronic-mcp-docker/src/pblabs-index.ts`) lê um checkout local byte-pinado do índice PBLabs, pelo contrato `POSITRONIC_MCP_INDEX_ROOT` / `POSITRONIC_MCP_INDEX_SHA256`, valida `pblabs.app.yaml` contra o schema `0.2` e `server.json` contra o schema externo `2025-12-11`, e **não busca URLs nem invoca Docker**. Decisão registrada na [ADR 0052](../../positronic/docs/decisions/0052-pblabs-mcp-index-as-metadata-source.md). A promoção de app continua bloqueada por A-007(a)/AP-4(a) e AP-4(d). |
| Fronteira Docker: **só o executor tem acesso ao Engine**, com allowlist de operações tipadas; o processo do LLM não tem Docker | ADR C02 (aprovado em conteúdo, `docs/decisions/` na IaC) | **Divergente e mais grave.** O `McpDocker` roda **in-process** em `opencode serve` (`packages/opencode/src/server/routes/instance/httpapi/server.ts:59`), o mesmo processo que serve o LLM, e invoca `docker` via `Bun.spawn` (`managed.ts:662`). Não há processo/serviço separado, allowlist de operações nem token de autenticação entre executor e agente. O `bash` está liberado (`"permission": {"bash": "allow"}`) e o binário `docker` está no `PATH` do processo do agente. |
| `mounts` efetivo por perfil; default amplo só no broker Percival (`R-10`); apps de catálogo exigem perfil reduzido explícito | `R-10`, C03 | Parcialmente coerente: o schema do Positronic **exige** `mounts: Mount[]` explícito (sem `null`/Full) e o `network` é `none\|bridge\|host`. Porém `host` é aceito como valor de rede e o default observado é `bridge`. O default amplo de `R-10` **não** se aplica aqui — nem deve. |
| Deadline por transporte/método; sem obrigação geral de cancelamento (`R-09`) | `R-09`, C03 | **Matriz ausente, mas com suporte de primitivas maior do que se supunha.** O cliente MCP usa um timeout único e configurável (`mcp.timeout` por servidor, `experimental.mcp_timeout` como fallback, `DEFAULT_TIMEOUT = 30_000` em `packages/opencode/src/mcp/catalog.ts:11`), resolvido por `requestTimeout` (`packages/opencode/src/mcp/index.ts:824`). **Não há deadline por método nem contrato declarado de cancelamento** — e `notifications/cancelled` não é emitido em lugar algum do `packages/opencode`. **Correção de uma leitura anterior:** o cliente MCP **expõe** `resources/list`, `resources/templates/list` e `prompts/list` (`McpCatalog.resources`/`resourceTemplates`/`prompts`, consumidos por `MCP.resources`/`MCP.resourceTemplates`/`MCP.prompts`), e o transporte gerenciado (`ManagedStdioTransport`) é um `Transport` do SDK completo. O que falta é o **allowlist** de recursos/prompts por servidor gerido — o `allowedTools` filtra apenas tools, e `effective()` só exige `allowedTools.length > 0` — e a **filtração** desses primitivos no caminho gerenciado, que hoje passa por `collectFromConnected` sem equivalente do filtro de tools. |
| Segredos por referência de arquivo (`*_FILE`), caminho só na configuração privada; o gestor não lê o conteúdo | ADR 0004-quater (accepted por Bill em 2026-10-31) | **Implementado** (`packages/positronic-mcp-docker/src/managed.ts`, commit `595b631f90`): `--secret-file NAME=/caminho`, mount somente-leitura em `/app/.secrets/<nome>`, `<NAME>_FILE` derivado, recusa de symlink/arquivo não regular. `env` literal é rejeitado quando há o mapping. **Divergência de forma:** o ADR do Positronic usa `/app/.secrets/<nome>`; o perfil ativo do Deep Research monta `/app/.env` — convenção herdada de outro produto. |
| Evidência: `capabilities.lock` derivado, sem segredos; aquisição com digest exato e política separada do catálogo | `docs/mcp-manager-contract.md` | **Parcialmente ausente.** Não há `capabilities.lock` derivado nem política de aquisição independente do catálogo. **Correção de uma leitura anterior:** o digest **é** exigido como identidade quando a origem é `pinned-image` — `validateSource` aceita `referencia@sha256:<64 hex>` (`managed.ts:810`, `pinnedPattern`) e `checkImage` compara `actual.RepoDigests?.includes(source.reference)` (`managed.ts:712`). O que falta é a separação entre **aprovação de metadata** e **aquisição**, e a fixação do digest como identidade de instalação no caminho `local-image` (que aceita apenas `sha256:<id>` de imagem local, sem `RepoDigest`). |
| Owner único: Bill decide; escopo por produto; sem transferência de arquitetura | `R-12` | Coerente. A-007 deve decidir **neste** produto, sem herdar o desenho do broker Percival. |

**O que muda de fato no plano:** A-007 deixa de ser "definir executor e
transporte" e passa a ser "**fechar a fronteira de privilégio** e **trocar a
fonte do catálogo**", porque o executor já existe e é funcional — o que falta é
a separação exigida pelo C02 e a troca do Docker MCP Catalog pelo índice PBLabs.
A-001 muda de escala: a ausência de ADRs é de **corpus**, não do arquivo 0031.

**Correções de leitura aplicadas nesta revisão.** Cinco afirmações da primeira
passagem não se sustentaram contra o código e foram corrigidas acima: (i) o
comando `positronic mcp server configure` documentado no guia **está correto**
(A-009); (ii) há **dois** pins de Bun neste repositório, não três — o `1.4.4`
pertence ao TUI do Percival (A-009); (iii) o cliente MCP **expõe**
`resources`, `resourceTemplates` e `prompts`, e o digest `sha256` **é**
exigido na origem `pinned-image` — o que falta é o *allowlist* dessas primitivas
no caminho gerido e a separação entre aprovação de metadata e aquisição
(§1.1, A-007, AP-4); (iv) o CI **não executa as suítes** de `packages/opencode`
nem de `packages/positronic-mcp-docker`, mas **cobre o typecheck** de ambos
via `positronic/scripts/positronic-typecheck.sh` — a afirmação original
"não cobre" era ampla demais (§2, A-002, A-003, A-010, §5, §6, §7.1); (v) a
contagem de ADRs ausentes é **41 IDs referenciados / 40 ausentes**, não 42 — o
excedente era um número de *issue*; e a lacuna de testes é de **escala**
(298 arquivos / 1801 declarações em `packages/opencode`), não marginal (§2, §3,
§5, §6).

## 2. Preparação da execução

- [ ] Ler `AGENTS.md`, `positronic/AGENTS.md` e tracker vigente; reconciliar com
  bill as referências F3.8/F5.0/F6.0/N2 e ADRs localmente excluídos, sem restaurá-los
  ou apagá-los por suposição. Registrar um owner de implementação por ação.
- [ ] Registrar SHA/worktree e pins distintos de build OCI/nativo; confirmar
  causa no candidato com HOME/config sintéticos, sem inferência paga.
- [x] `R-04` define a ordem da auditoria do fork: restaurar primeiro as ADRs
  versionadas removidas e a política de imagem do histórico; só depois revisar
  o delta da família 0037 e das outras 14 famílias com o owner. Não desativar
  `verify` nem alterar hashes só para obter verde.
  - **Verificado na revisão 2.0 (2026-11-02, estado anterior à restauração):** a
    ausência é de **corpus**, não do arquivo 0031.
    Em `positronic/docs/decisions/` existia **apenas** `0004-quater-mcp-secret-file-references.md`.
    As 15 famílias de `positronic/upstream/families.json` apontavam para ADRs
    `0031`–`0045`, **todas ausentes**; o `positronic-fork.py verify` falhava já na
    **primeira** família com `Missing ADR or regression test: runtime-composition`.
    Referências a ADRs ausentes também existiam fora do `AGENTS.md`: `positronic/README.md`
    (0001), `positronic/AGENTS.md` (14 IDs, 13 ausentes) e `TEST-GUIDE.md` (0018, 0023);
    ao todo, **41** IDs de ADR eram referenciados no repositório e só `0004` existia —
    40 ausentes. (Contagem por padrão `0NNN-<slug>` em Markdown e em
    `families.json`; números de *issue* como `0015`/`0016` não são ADRs e foram
    excluídos.)
    `positronic/docs/plans/` existia como diretório **vazio, sem arquivo versionado**,
    e **7 documentos** do repositório tinham **24 links quebrados** para ele
    (`positronic/README.md`, `positronic/AGENTS.md`, `TEST-GUIDE.md` e quatro READMEs
    de pacote). Os testes de regressão das 15 famílias, ao contrário, existiam.
    A restauração era, portanto, um corpus inteiro a recuperar com o owner — não um
    arquivo isolado — e o gate de `check:arch` permanecia vermelho por construção
    até que isso fosse resolvido.
  - **Executado na revisão 3.0 (2026-11-02).** O corpus foi **recuperado do
    histórico Git** no commit aprovado `d63d22c515ca4527c25115841981fd2a87d3db8c`
    — 121 documentos sob `positronic/docs/decisions/` e `positronic/docs/plans/`
    (66 caminhos de plano, sendo 61 sob `plans/closed/`), mais
    `positronic/docs/build-origin.md`. Verificação de integridade byte a byte
    contra o commit de origem: **120 de 121 idênticos**, 1 modificado
    (`positronic/docs/decisions/README.md`, índice de ADRs) e 0 ausentes; a
    segunda divergência é `positronic/docs/build-origin.md`, corrigida apenas
    no **caminho do link** para o plano restaurado. Nenhuma ADR foi recriada.
    O `verify` deixou de falhar na primeira família e hoje reporta
    `Verified 26 patches, ADR/test coverage, sources and dependency boundary`.
    A entrada obsoleta do `source-map.json` para os cinco arquivos do fork
    removidos (`adapter.ts`, `projection.ts`, `store.ts` e dois testes) foi
    eliminada, aplicando o precedente da ADR 0050 — arquivo adicionado pelo
    fork e depois removido não gera diff contra a base upstream, logo não é
    representável no catálogo de patches. Nenhum hash de `verify` foi alterado
    para obter verde: o catálogo foi **regenerado** pelo fluxo suportado.
    Os 24 links quebrados para `positronic/docs/plans/` foram reparados nos
    documentos vivos, apontando para o corpus restaurado; restam links
    quebrados para documentos **removidos** pela grande exclusão documental
    anterior, fora do escopo desta restauração (item registrado em A-009).
    A revisão do **delta** das 15 famílias pelo owner permanece **pendente**;
    o que está fechado aqui é a restauração do corpus e a identificação do
    candidato.
- [x] Decisões do operador de 2026-10-28/29 aplicáveis a este plano:
  `R-10` supersede `R-02` somente para o broker Percival: seu default é amplo
  conforme B14/B22/B23–B25, com mounts explícitos por perfil. Isso não decide o
  default/policy do executor próprio Positronic, que deve continuar explicitamente
  definido e testado no seu contrato; `R-03` remove dimensionamento de esforço, custo
  e prazo; `R-04` fixa restauração antes da revisão do delta; `R-05` fixa o
  tracker F3 canônico em `pblabs-mcp-index`, uma seção por imagem publicada e
  checkouts por link; `R-06` adota o schema externo de `server.json`,
  `pblabs.app.yaml` como extensão operacional versionada e exclui dependência
  do Docker MCP Catalog; `R-07` exige VEX por CVE ligado ao image ID e assinado
  pelo owner, com CVEs da imagem base tratados por herança; `R-08` requer pin
  aprovado e operação em janela única datada; `R-09` define a matriz de
  cancelamento/deadline por transporte, método e deadline, permitindo declarar
  limitações sem obrigar implementação geral de cancelamento. S2-C04 foi aceito
  e o harness comum foi demonstrado em Notes e Weather; isso não qualifica a
  implementação ou o transporte MCP próprios do Positronic.
- [x] `R-11` (2026-10-29): Trivy é o scanner padrão e está disponível no sistema;
  o agente pode executá-lo autonomamente quando necessário em candidatos locais,
  cobrindo todas as severidades e registrando versão, DB, SHA e image ID. Não
  montar Docker socket para escanear.
  O resultado local não substitui CI nem autoriza VEX, release ou promoção.
- [x] **Conflito resolvido na revisão 3.0 (2026-11-02).** `R-06` fixa
  `pblabs-mcp-index` como destino dos manifests e **exclui** o Docker MCP Catalog;
  o `AGENTS.md` do workspace distingue explicitamente o Docker MCP Catalog do
  Docker Hub e o trata como opcional. O código do Positronic **consultava o
  Docker MCP Catalog** (`adapter.ts`: `docker mcp catalog list/show/pull`).
  A-007(b) precisava decidir a fonte do catálogo antes de qualquer promoção:
  manter o catálogo da Docker apenas como fonte de *descoberta* ou substituí-lo
  integralmente. **Decidido e implementado: substituição integral**, registrada
  na [ADR 0052](../../positronic/docs/decisions/0052-pblabs-mcp-index-as-metadata-source.md)
  (aceita para implementação em 2026-11-02, supersede a ADR `0004-bis` e
  alinha-se às ADRs `0004-ter` e `0004-quater`). O `adapter.ts`, o
  `projection.ts` e o `store.ts` foram removidos; o cliente novo
  (`packages/positronic-mcp-docker/src/pblabs-index.ts`) lê um checkout local
  byte-pinado do índice PBLabs e **não** busca URLs nem invoca Docker. O
  caminho gerenciado (`managed.ts`) continua usando o Docker Engine, mas sem
  `docker mcp` e sem Docker MCP Catalog. Nenhuma entrada do Docker MCP Catalog
  é tratada como metadata aprovada — o catálogo da Docker saiu do caminho
  operacional por completo.
- [ ] **Cobertura de CI a corrigir (2026-11-02).** O único workflow,
  `.github/workflows/check.yml`, executa quatro suítes de teste:
  `packages/opencode-core`, `packages/runtime`, `packages/platform` e
  `positronic/tests/fork-patched.test.ts`. **Não executa as suítes** de
  `packages/opencode` (298 arquivos de teste, 1801 declarações `test`/`it` — entre
  elas os 115 testes de config/CLI e os 6 de erro HTTP citados nas ações
  A-002/A-003) nem de `packages/positronic-mcp-docker` (3 arquivos de teste,
  59 declarações `test`/`it` após a revisão 3.0).
  **Precisão necessária:** isso **não** significa que o CI ignore esses
  packages — o passo `bun run typecheck` resolve para
  `positronic/scripts/positronic-typecheck.sh`, cujo `default_packages` inclui
  `packages/opencode` e `packages/positronic-mcp-docker`, de modo que o
  **typecheck** de ambos é coberto. O que falta é a **execução das suítes
  unitárias**, e a lacuna é de escala, não marginal. Os aceites locais de
  A-002/A-003 existem, mas não são protegidos por CI; fechar isso é
  pré-requisito de A-010.

## 3. Backlog integral e aceite por ação

O estado de cada ação está registrado na tabela. Caminhos/causas citados vêm do relatório e devem
ser confirmados no SHA executor. Prioridades de origem preservadas.

| Ação | Achado / P | Trabalho e áreas previstas | Dependência / dono | Aceite verificável | Estado desta execução |
|---|---|---|---|---|---|
| A-001 | F-001 / P0 | Restaurar ADRs e política de imagem do histórico; só então revisar o delta da família 0037 e regenerar catálogo com `positronic/scripts/positronic-fork.py` após correções auditadas | Owner do fork; D-03; `R-04`; ADR 0044/F3.8/F5.F1 | `verify`, packaging e wrapper canônico passam; fontes restauradas, delta revisado, catálogo/build identificados; sem bypass diagnóstico | **Corpus restaurado na revisão 3.0; revisão do delta e candidato de build ainda pendentes.** O corpus foi **recuperado do histórico Git** no commit aprovado `d63d22c515ca4527c25115841981fd2a87d3db8c`: 121 documentos sob `positronic/docs/decisions/` e `positronic/docs/plans/` (66 caminhos, 61 sob `plans/closed/`) mais `positronic/docs/build-origin.md`, com verificação byte a byte de **120/121 idênticos** ao commit de origem (1 modificado: o índice de ADRs; a 2ª divergência é apenas o caminho de link em `build-origin.md`). **Nenhuma ADR foi recriada.** O `verify` deixou de falhar na primeira família — `bun run check:arch` hoje reporta `Verified 26 patches, ADR/test coverage, sources and dependency boundary` — e o catálogo foi **regenerado** pelo fluxo suportado (nenhum hash foi editado para obter verde). As entradas obsoletas do `source-map.json` para os cinco arquivos do fork removidos foram eliminadas, aplicando o precedente da ADR 0050. Os 24 links quebrados para `positronic/docs/plans/` foram reparados nos documentos vivos. **Pendentes:** revisão do delta das 15 famílias pelo owner, identificação do candidato de build e a reconciliação do tracker F*/N*. `V-BUILD` permanece **não aprovado**: nada foi construído, publicado ou promovido. |
| A-002 | F-002 / P0 | Remover conteúdo expandido de `JsonError`/formatação pública em config/parse/CLI e superfícies HTTP afetadas | Contrato de erro; F5.F5, famílias 0034/0037 | Canários env/file/inline ausentes em CLI/HTTP/logs para erros de parse; código/path/posição úteis, falha preservada e arquivo original intacto | Implementada localmente; 115 testes de config/CLI, 6 testes HTTP de erro e typecheck de `packages/opencode` passam; canário cobre parser, CLI e serialização HTTP. **Ressalva de 2026-11-02:** a suíte de `packages/opencode` **não é executada** por `check.yml` (apenas o typecheck do package roda, via `positronic/scripts/positronic-typecheck.sh`) — o aceite existe localmente, mas não é protegido por CI. |
| A-003 | F-003 / P1 | DTO público/redaction para inspect/transições MCP e consumidores CLI/TUI; fingerprint/CAS privados preservados | Mapa de consumidores; C08/F6.2 | Basic/bearer/admin não recebem valores de env/secret; nomes/referências úteis; revisions e transições continuam válidas | Implementada localmente em inspect/configure/previews HTTP e CLI; typecheck do package passa; matriz HTTP Basic/bearer/admin **pendente**. **Ressalva de 2026-11-02:** o pacote `packages/positronic-mcp-docker` passou a ter 3 arquivos de teste (`execution`, `index`, `managed`) com **59** declarações `test`/`it` após a revisão 3.0 — `adapter.test.ts` e `service.test.ts` foram removidos por testarem a API removida do Docker MCP Catalog, e `index.test.ts` (23 testes) cobre o contrato novo do índice PBLabs — e sua suíte **também não é executada** por `check.yml` (apenas o typecheck do package roda). Há redaction em `Managed.redactConfig`, confirmado no código. |
| A-004 | F-004 / P1 | Investigar retry Schedule 500 e isolamento de AppRuntime/env/authorities em testes HTTP | Causa demonstrada antes de patch; F5.F1/família 0036 | Caso isolado e conjunto Schedule/Journal/Memory pertinente verdes; explicar divergência sem excluir testes/aumentar timeout como disfarce | Verificada localmente: a chamada de teste não fornecia `ServerAuth.LocalOperator`; a suíte também trocava HOME após o `AppRuntime` global inicializar. Fixture usa o HOME sintético comum e autoridade local explícita; conjunto 30/0. Sem regressão observada desde então. |
| A-005 | F-005 / P2 | Triagem High por artefato com Trivy (`R-11`), SBOM runtime + inventário npm/Bun de build; corrigir inputs aplicáveis | Compatibilidade e decisão de postura; etapa 2 IaC/F5.F2; candidato canônico A-001 | Scan Trivy identificado por DB/data/SHA/image ID e SBOM build/runtime; cada finding corrigido ou decisão restrita, sem waiver genérico | Aberta; depende de candidato canônico A-001. `R-11` já habilita execução autônoma de scan local, sem socket Docker montado. Nenhum scan do artefato Positronic registrado até 2026-11-02. |
| A-006 | F-006 / P2 | Documentar matriz de acesso de operadores cooperantes; tokens como credenciais de instalação, não identidades isoladas | D-02 já tomada; F5.F6/S2-C01 | Docs atuais e contrato declaram fronteira, segregação lógica por projeto e limite entre pessoas não confiáveis; nenhuma promessa de ACL por usuário | Verificada localmente em `docs/operator-model.md` e README; revisão cruzada do contrato S2-C01 pendente. **Fortalecimento observado em 2026-11-02:** as ações de operador MCP exigem header `x-positronic-operator` comparado com `timingSafeEqual` contra `~/.positronic/mcp/operator.token` (modo `0600`, dono = UID do processo) — mais estrito que o modelo geral de operadores; registrar isso no contrato. |
| A-007 | F-007 / P2 | Usar os formatos de metadata decididos e definir por ADR o executor/transporte antes de implementar F6.3 | S2-C01/C02/C03; F6.2/F6.3; etapas 4/5 IaC; `R-10`, `R-06` e `R-09` | `server.json` conforme schema externo versionado, extensão `pblabs.app.yaml` e destino `pblabs-mcp-index`; cliente real→executor restrito→MCP com positivos/negativos e recurso alheio preservado; bridge homologada; registrar suporte/limitações por transporte/método/deadline; sem CLI/socket Docker irrestritos no core | **Parcial — (b) executada na revisão 3.0; (a) e (c) abertas.** O executor **existe e é funcional**: `@positronic/mcp-docker` (`managed.ts`) implementa install/activate/deactivate/delete/restore/update-image/discover/authorize/audit/recoverTransition, com escopo global/local, `allowedTools` por servidor e ownership por `io.positronic.*` labels; o transporte gerenciado é um `Transport` do SDK completo (`ManagedStdioTransport`), com bridge stdio, drenagem de stderr e auditoria de lifecycle por estágio. **(b) Fonte do catálogo — IMPLEMENTADA:** o Docker MCP Catalog saiu do caminho operacional por **substituição integral** (ADR 0052). `adapter.ts` (que executava `docker mcp catalog list/show/pull`), `projection.ts` e `store.ts` foram removidos; o cliente novo (`pblabs-index.ts`) lê um checkout local byte-pinado do índice PBLabs, valida `pblabs.app.yaml` contra o schema `0.2` e `server.json` contra o schema externo `2025-12-11`, e **não busca URLs nem invoca Docker**; a aprovação de metadata é **read-only** e separada da aquisição do artefato, e o digest OCI exato do `server.json` é a identidade canônica instalável. As superfícies CLI e HTTP passam a `index list\|show\|verify\|snapshot`, e as nove rotas legadas de catálogo/perfil foram removidas. **(a) Fronteira de privilégio — ABERTA:** o executor roda in-process em `opencode serve`, o mesmo processo que serve o LLM, e chama `docker` via `Bun.spawn` (`managed.ts:662`), sem processo separado, allowlist de operações ou autenticação; o `bash` está `allow` e `docker` está no `PATH` do agente, contrariando a invariante do `AGENTS.md` do workspace. **(c) Matriz de deadline e de primitivas por método (`R-09`) — ABERTA:** há timeout único e configurável, sem deadline por método, sem `notifications/cancelled` e sem allowlist de `resources`/`prompts` por servidor gerido (o `allowedTools` cobre apenas tools). `R-10` não autoriza acesso amplo no Positronic, e o default amplo do broker Percival **não** se transfere. |
| A-008 | F-008 / P2 | Encadear fonte→build→release→instância; registrar candidato e preparar promoção separada | N2/F5; owner; etapas 2/3 IaC; `R-08` | Fonte/build identificados, pin aprovado, backup compatível e regressão no candidato; operação real em janela única datada e autorizada; instalada não é presumida igual ao checkout; rollout só com autorização | Política de pin/janela decidida; candidato e agendamento/autorização operacional ainda necessários. **Nota de 2026-11-02:** existe build local reproduzível (`positronic/scripts/positronic-docker-build.py`, `buildx --platform linux/amd64 --load`, tag `positronic:dev-<commit12>`), que **recusa worktree sujo** sem `--allow-dirty` e exige `positronic-fork.py verify` como pré-condição. **Revisão 3.0:** a pré-condição `verify` deixou de falhar com a restauração do corpus de A-001, mas o build canônico **não foi executado** nesta revisão — o candidato continua **não identificado** e, portanto, `V-BUILD` segue **não aprovado**. Não há caminho de publicação (`--push`) nem registry alvo. |
| A-009 | F-009 / P2 | Corrigir runbooks/README Docker/layout/pins/fases e labels herdados | F5/F6 correntes e dois pins intencionais; F5.F7 | Paths/comandos conferidos em fixture, links válidos e metadata própria; histórico não rebatizado como execução atual | Parcial: README e guia de testes atualizados; auditoria completa de links e instruções legadas pendente. **Verificado em 2026-11-02, com correção de uma leitura anterior:** (a) o comando do guia `positronic mcp server configure <id> <revision>` está **correto** — o launcher `~/.local/bin/positronic` encaminha para `opencode` e a subárvore `mcp server configure` existe em `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts:186`; confirmado por `positronic mcp server --help` no runtime instalado. (b) **Dois** pins de Bun, não três: `1.3.14` (Dockerfile, `positronic-docker-build.py`, `check.yml`, `packages/stats/server/Dockerfile`) e `1.4.2` (`positronic-native-build.py`); o `1.4.4` pertence ao TUI do **Percival**, não a este repositório. **Revisão 3.0:** os **24 links quebrados** para `positronic/docs/plans/` foram reparados nos documentos vivos, apontando para o corpus restaurado (a auditoria reporta `broken->plans=0` e `broken->decisions=0`). Restam links quebrados para documentos removidos pela grande exclusão documental anterior — fora do escopo desta restauração — e cerca de dez links com deriva de profundidade cujo alvo existe. A auditoria completa de links e instruções legadas permanece **aberta**. |
| A-010 | F-010 / P2 | Preparar pipeline protegido e qualificação por release no produto | Namespace e publicação aprovada, gates locais; etapa 2 IaC/F5.F1/F2 | Manifesto/SHA/versão/plataforma/digest OCI reais, CI protegido, pull anônimo e smoke do mesmo artefato; build local não fecha gate externo | Aberta; gates de A-001, namespace e aprovação de publicação pendentes. **Reforço de 2026-11-02:** o único workflow do repositório é `check.yml`, que não publica nada e não executa as suítes de teste de `packages/opencode` nem de `packages/positronic-mcp-docker` (embora o typecheck de ambos rode); corrigir essa lacuna é pré-requisito deste gate. |
| A-011 | F-011 / P2 | Incorporar NNP e limites compatíveis ao Compose de referência | Sizing/workload com owner; F5.F3/F4; etapa 3 IaC | Compose validado, smoke e inspeção efetiva; recursos justificados, sem copiar limites de fixture como sizing final | Parcial: `positronic/compose/core.compose.yml` tem `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges`, bind só em loopback, Docker secret para a senha e **nenhum** socket Docker; o contêiner roda como UID/GID `10001` sem `cap_add`. **Faltam os limites** de CPU/memória, que aguardam sizing do owner — divergindo do `docker-compose.yml` do Percival, que já fixa `cpus: 1` / `memory: 1G`. |

### 3.1. Retornos exigidos pelos servidores MCP

| ID complementar | Trabalho sob o gestor Positronic | Origem / aceite | Estado desta execução |
|---|---|---|---|
| S2-AP-X01 | Padronizar hardening e inventário no spawn do gestor, com perfil por componente; reconciliação operacional separada pelo owner | Notes A-003, Research A-004/A-009, OSM A-013 e Weather LIFE-01: image ID/revision do candidato, init único, RO/cap-drop/NNP e mounts efetivos; revisão/CAS e dados preservados; responder a cada plano | **Parcial, com achado contrário ao esperado.** A observação read-only do runtime em 2026-11-02 mostra os 6 contêineres geridos pelo Positronic ativos (`agentmail`, `deep-research`, `khan-calendar`, `notes`, `osm`, `weather`), todos `running`, com labels `io.positronic.managed=mcp`, `io.positronic.home`, `io.positronic.server`, `io.positronic.run` e `io.positronic.server-name`. **RO/cap-drop/NNP não são aplicados pelo gestor**: `CapDrop=null`, `SecurityOpt=null` nos contêineres Positronic, contra `CapDrop=["ALL"]` e `no-new-privileges` no contêiner do Deep Research gerido pelo **broker do Percival**. O `docker run` do gestor (`managed.ts:662`) emite `--pull=never --rm --init --interactive`, labels e `--mount`, mas **não** `--cap-drop` nem `--security-opt`. O init único e a identidade de execução existem via `execution.ts` (record `owner.json` com `machine`/`boot`/`pid`/`start`, recuperação por `recover()`), com `CleanupPending` explícito. Rede efetiva: `bridge` em agentmail/deep-research/osm/weather e `none` em khan-calendar/notes — decisão por perfil, não default único. Mounts: RO em agentmail/deep-research, RW em khan-calendar/notes, nenhum em osm/weather. O hardening de runtime do gestor, a política de `network` (`host` hoje é aceito no schema) e a reconciliação por plano MCP permanecem **pendentes**. |

Essa subtarefa complementa A-007/A-008/A-011, sem aumentar as 11 ações de origem.
Não usar comandos ou registry Percival para operar recursos Positronic. O owner
confirma o runtime atual antes de qualquer troca; observações de 2026-10-27 não
são inventário permanente nem autorização de restart.

## 4. Sequência dos lotes

1. **AP-1 — Confidencialidade e regressão:** A-002/A-003/A-004. Reproduzir e testar
   cada superfície; projeto/CAS/auth process-global são áreas de regressão.
   **Em 2026-11-02, AP-1 está localmente satisfeito**, com a ressalva de que as
   suítes que o evidenciam **não rodam no CI** — corrigir a cobertura de
   `check.yml` é parte de AP-1, não de AP-3.
2. **AP-2 — Build suportado e contrato:** A-001 após revisão do owner e correções
   aprovadas; A-006/A-009; A-011 após sizing mínimo. Atualizar catálogo pelo fluxo
   suportado se a fonte incorporada mudar, não por edição avulsa de generated state.
   **A-001 é o caminho crítico real:** sem o corpus de ADRs, `positronic-fork.py
   verify` falha, `check:arch` falha e `positronic-docker-build.py` recusa build
   por exigir o verify — bloqueando `V-BUILD` e, por dependência, A-005, A-008 e
   A-010. A-009 ganhou um item concreto (24 links quebrados para
   `positronic/docs/plans/` em 7 documentos) e A-011 ganhou o dimensionamento de
   recursos.
3. **AP-3 — Qualificação e integração:** A-005/A-010; A-007 após ADR/contratos;
   A-008 e S2-AP-X01 preparam e recebem operação do dono em janela própria.
   **A-007 foi reenquadrada e ganhou escopo concreto** (seção 3): fechar a
   fronteira de privilégio, trocar a fonte do catálogo para o índice PBLabs e
   declarar a matriz de deadline por método.
4. **AP-4 — Fronteira de privilégio e metadata (2026-11-02, derivado da
   execução do Percival).** Decidir e implementar, neste produto: (a) separação do
   executor de Docker do processo que serve o LLM, com allowlist de operações
   tipadas e autenticação entre as partes, conforme o ADR C02 **sem** herdar a
   implementação do broker do Percival; (b) substituição do Docker MCP Catalog
   pelo índice `pblabs-mcp-index`, com `server.json` e `pblabs.app.yaml`
   validados por schema versionado; (c) matriz de deadline/suporte por
   transporte e método (`R-09`), incluindo `notifications/cancelled` e
   allowlist de `resources`/`prompts` por servidor gerido, hoje ausentes — o
   `allowedTools` filtra apenas tools; (d) `capabilities.lock` derivado, sem
   segredos, e política de aquisição separada da aprovação de metadata, com o
   digest `sha256` como identidade de instalação. Nenhuma promoção de app é
   permitida antes de (b) e (d).
   - **Estado na revisão 3.0: (b) EXECUTADA**, com substituição integral e não
     auxiliar — ADR 0052, cliente local byte-pinado
     (`POSITRONIC_MCP_INDEX_ROOT` / `POSITRONIC_MCP_INDEX_SHA256`), validação
     por schema (`pblabs.app.yaml` 0.2 e `server.json` 2025-12-11), separação
     read-only entre aprovação de metadata e aquisição, digest OCI exato como
     identidade canônica e as surfaces CLI/HTTP migradas para
     `index list|show|verify|snapshot`. **(a), (c) e (d) permanecem ABERTAS**:
     a fronteira de privilégio não foi fechada, a matriz de deadlines não foi
     declarada e não há `capabilities.lock` derivado. A promoção de app segue
     **bloqueada** por (a)/(d).

`R-03` remove a exigência de estimar esforço, custo ou prazo por lote. Contratos
mínimos podem ser revisados em paralelo; não bloquear proteção de segredos por
ausência do índice.
Publicação/instalação nativa/migração de HOME e runtime real são decisões próprias.

## 5. Qualificação técnica no projeto

- [ ] Regressões reproduzem os casos observados, inclusive canários sintéticos;
  resultados e comandos sanitizados, sem dumps de config/credenciais.
- [ ] Rodar `bun test` e `bun typecheck` **nos packages afetados**, nunca testes da
  raiz; checks de arquitetura/capabilities/catálogo aplicáveis conforme projeto.
  Usar pins de toolchain do produto e wrappers canônicos.
- [ ] Build canônico só aprovado com A-001 fechado; imagem direta diagnóstica não
  substitui esse aceite. Reconciliar `V-BUILD`, `V-RUN`, `V-CONFIG`, `V-DATA` e
  limites `V-MCP`/`V-FUNC`/`V-PILOT`/`V-REUSE` do relatório de agente.
  **Verificado em 2026-11-02:** o script canônico já exige `verify` como
  pré-condição e recusa worktree sujo sem `--allow-dirty`; o `--load` produz
  apenas tag local `positronic:dev-<commit12>`, sem digest de registry. Não
  existe `RepoDigest` nem publicação — `V-BUILD` segue **não aprovado**, por
  dependência direta de A-001.
- [ ] Provas de TUI interativa usam o launcher **`positronic`**. Checkout não é
  release instalada; nenhuma reinstalação/restart acompanha implicitamente teste.
- [ ] DTO/schema público e consumidores são coordenados; SDKs gerados somente
  pelos geradores suportados se afetados, com revalidação do CAS.
- [ ] **Evidência de runtime é read-only e datada (2026-11-02).** A observação do
  runtime Positronic (6 contêineres geridos, registry `schemaVersion 2` com 6
  servidores globais ativados) foi feita por `docker ps`/`docker inspect` e leitura
  de `~/.positronic/mcp/{registry.json,servers/*.json}`, sem mutação. Ela
  **comprova o estado observado**, não o candidato que o produziu: os image IDs
  ativos (`52dc1bed…` no Deep Research, `636909633313…` no AgentMail e outros)
  são installs locais, sem `RepoDigest` nem vínculo a um release. Nenhuma
  evidência de runtime deve ser reportada como resultado de build ou de promoção.
- [ ] **Cobertura de CI como gate próprio (2026-11-02).** `check.yml` é o único
  workflow e não executa as **suítes de teste** de `packages/opencode` nem de
  `packages/positronic-mcp-docker` — o **typecheck** de ambos já é coberto pelo
  passo `bun run typecheck`, que resolve para
  `positronic/scripts/positronic-typecheck.sh` (`default_packages` inclui ambos).
  A lacuna é de escala: 298 arquivos de teste e 1801 declarações `test`/`it` em
  `packages/opencode`, mais 4 arquivos e 53 declarações em
  `packages/positronic-mcp-docker`, rodam apenas localmente. Enquanto as suítes
  que evidenciam A-002/A-003 não rodarem no CI, os aceites locais dessas ações
  não podem sustentar o gate de A-010.
- [x] **Verificações executadas na revisão 3.0 (2026-11-02).** Typecheck da raiz
  (`bun run typecheck`): **22/22 tasks com sucesso**. Suíte do pacote
  `packages/positronic-mcp-docker`: **59 testes, 0 falhas** (5 `execution`,
  23 `index`, 31 `managed`). Teste HTTP focado das rotas de índice: **3 testes,
  0 falhas**. Suíte de MCP em `packages/opencode`: **65 testes, 0 falhas**.
  Regressão do fork (`positronic/tests/fork-patched.test.ts`, executada a partir
  do diretório permitido pelo guard da raiz): **17 testes, 0 falhas**. Auditoria
  do fork (`bun run check:arch`): `Verified 26 patches, ADR/test coverage,
  sources and dependency boundary`. Documentação de capabilities
  (`bun run docs:capabilities:check`): **sem drift**. `git diff --check`: limpo nos
  arquivos alterados por esta revisão; os avisos de whitespace do conjunto
  completo estão **apenas** nos documentos restaurados byte a byte (ex.: linha em
  branco no EOF de `POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md`, **idêntica** ao
  commit de origem) e nos patches **gerados** (conteúdo upstream preservado —
  editá-los quebraria os checksums verificados pelo `verify`).
  **Ressalva de escopo:** a suíte ampla de `packages/opencode` apresenta falhas
  **preexistentes e não relacionadas** (TUI/attention/branding), isoladas por
  baseline no HEAD antes e depois da mudança e por reversão temporária dos
  arquivos MCP alterados; nenhum arquivo de TUI/attention foi tocado por esta
  revisão.

Limitação aceita D-02 é documentação concluída, não isolamento implementado.
Gates dependentes de publicação/execução externa continuam abertos até evidência;
projeto com transferência pendente deve ser relatado como parcial.

### 5.1. Harmonização com IaC — 2026-10-31

- A convenção de ownership `R-12` do coordenador IaC consolida Bill como owner
  e decisor final dos projetos PBLabs abrangidos, sem criar aprovações duplicadas.
  Isso não substitui os critérios técnicos nem autoriza publicação, instalação
  ou mudança de runtime não solicitada.
- `R-10` define o default amplo de mounts somente para o broker Percival;
  `mounts=[]` continua significando nenhum bind. Não transferir esse default para
  o broker Positronic. A arquitetura e a ADR C02 do Percival também não comprovam
  o executor, o transporte ou a fronteira Docker próprios deste produto; A-007
  continua exigindo evidência Positronic. O smoke DinD Percival+Notes não é prova
  nem autorização para piloto Positronic.
- O harness comum `pblabs-mcp-stdio/v1` está implementado em
  `../../../positronic-bean-IaC/scripts/mcp_stdio_conformance.py` e foi exercitado
  em Notes e Weather. Seu escopo é identidade/versão, `initialize`, `tools/list`,
  stdout de protocolo, UID opcional e encerramento; não substitui CI, testes
  funcionais, transporte HTTP ou a qualificação Positronic. A-007 e os gates do
  produto permanecem conforme seus critérios.
- A ação A-011 do plano IaC, sobre aquisição/provenance do bundle, é específica
  ao bootstrap Percival e ainda depende de release/atestação reais; não
  representa implementação do bootstrap ou release Positronic. VEX continua
  vinculado ao CVE e ao candidato/image ID revisados, com assinatura do owner
  por CVE para promoção no índice; nenhum resultado local se transfere a outro
  artefato.

### 5.2. Reconciliação com a execução do Percival — 2026-11-02

O que a execução do Percival mudou para este produto, e o que **não** muda:

**Contratos externos a absorver (já decididos, não reabrir).**

- `R-06`: `server.json` conforme schema externo versionado e `pblabs.app.yaml`
  como extensão operacional; destino `pblabs-mcp-index`; **Docker MCP Catalog
  fora**. O C03 foi aprovado em conteúdo por Bill em 2026-10-29 (SHA IaC
  `bf9c25201453f1f9c89b9a49030def4b2a053599`) e não precisa de nova revisão de
  conteúdo. **Na revisão 3.0 essa violação foi eliminada**: o Docker MCP Catalog
  saiu do caminho operacional por substituição integral (ADR 0052, §1.1 e §3).
- `R-09`: suporte/limitação de cancelamento e deadline declarados por
  transporte, método e deadline; sem obrigação geral de cancelamento. Falta a
  matriz neste produto: há timeout único, sem deadline por método e sem
  `notifications/cancelled` emitido.
- `R-10`: o default amplo de mounts é **do broker Percival** e não se transfere.
  O schema do Positronic já exige `mounts` explícito; o que precisa de decisão é
  o default de `network` e a remoção de `host` como valor aceito.
- `R-12`: Bill é o owner/decisor final dos projetos PBLabs; decisões
  registradas uma vez, sem handoffs redundantes.
- `R-11`: Trivy é o scanner padrão, com execução local autônoma permitida em
  candidatos identificados, sem Docker socket montado para escanear.

**Padrões de implementação a consultar, não a copiar.** O broker do Percival é
um serviço separado, com socket Docker próprio, allowlist de operações e de
métodos MCP, autenticação por token, bind em loopback e namespaces de rede
próprios. Esse desenho resolve o problema que o Positronic tem (executor in-process
no processo do LLM), mas **é solução do Percival**: a decisão de arquitetura do
Positronic, o formato da allowlist e o transporte entre as partes são decisão
própria, a tomar neste produto e a registrar em ADR local. O que **não** é
opcional é a propriedade: o processo que serve o LLM não deve alcançar o Engine
Docker.

**Evidências que o Percival produziu e que valem como referência de qualidade:**
o aceite funcional do Deep Research nos dois agentes (imagem `52dc1bed…`, ID real
`a675e787-8bc5-4a3c-9e7e-c34d36a65780` no Positronic) provou que **o gestor
Positronic opera um MCP real**: `update-image` com CAS, reaplicação de
configuração, `discover` de cinco tools e chamada de tool pelo agente. Ou seja,
existe evidência funcional do caminho gerenciado neste produto — que **não**
qualifica `V-PILOT` do Stage-2, não fecha A-007 (fronteira e catálogo seguem
abertos) e não substitui a prova por prompts no loop do agente com os
image IDs exatos. Esse resultado **não** transfere para `V-REUSE` nem para
qualquer outro MCP sem ensaio próprio.

**Onde o Percival ainda está aberto e, portanto, não é referência de cierre:**
o `V-PILOT` por prompts do Notes nunca foi aceito; o issue de observabilidade da
WebUI (rota de snapshot MCP Docker) segue **aberto**, com causa indeterminada;
o catálogo `pblabs-mcp-index` tem `entries: []`, ou seja, **não há release
instalável** em nenhum produto; e o contrato de runtime do Percival divergiu do
código quanto ao drain do broker — o que lessona que contrato e implementação
precisam de reconciliação explícita, não só de escrita inicial. O Positronic
deve registrar contrato de runtime e de manager próprios, com o mesmo cuidado
de manutenção.

## 6. Fechamento — registro tecnico principal

Para novos lotes, registrar uma vez o delta, revisao/artefato, checks pertinentes
e pendencias. Os itens e tabelas abaixo preservam o historico de 3.0, nao exigem
pacote adicional de evidencia ou autorizacao separada para atualizacao documental.

- [ ] Atualizar cada A-* e S2-AP-X01 com resultado, tracker F*/N* reconciliado,
  SHA inicial/final, ambiente, testes/evidências locais e cenários `V-*` afetados.
  **Parcial em 2026-11-02:** a coluna "Estado desta execução" da seção 3 e a
  S2-AP-X01 da seção 3.1 foram reconciliadas com o estado real do código; o
  tracker F*/N* permanece sem reconciliação e o item fica aberto.
  **Revisão 3.0:** a coluna foi reconciliada novamente com o estado **após a
  execução** — A-001 (corpus restaurado, delta ainda pendente), A-007 (parcial:
  (b) executada, (a)/(c) abertas) e as referências de A-003/A-008/A-009 foram
  atualizadas. O tracker F*/N* **continua sem reconciliação** e o item permanece
  aberto.
- [ ] Registrar decisões e riscos remanescentes; acrescentar nova revalidação à
  seção 9 do relatório IaC quando autorizado, preservando baseline e evidência.
  **Pendente em 2026-11-02:** a revisão 2.0 foi documental e não modificou o
  relatório de readiness; nenhum gate foi fechado por ela.
  **Revisão 3.0:** a decisão de substituição integral do Docker MCP Catalog foi
  registrada em **ADR 0052** (aceita para implementação em 2026-11-02, supersede
  a ADR `0004-bis`). O relatório de readiness da IaC **não** foi modificado —
  a revalidação da seção 9 depende de autorização do owner. Nenhum gate foi
  fechado por esta revisão.

| Data / owner | Ações / achados | SHA inicial → final | Mudança / evidências locais | Resultado / V-* / pendências |
|---|---|---|---|---|
| 2026-10-28 / executor Positronic; revisão Bill pendente | A-004/A-006 verificadas localmente; A-002/A-003 parciais; A-009 parcial; demais abertas | HEAD inicial `d63d22c515ca4527c25115841981fd2a87d3db8c` → commit que registra esta execução | `packages/opencode`: 115 testes de config/CLI + 6 HTTP de erro, typecheck; Schedule/Journal/Memory: 30/0, 226 assertions; `positronic-mcp-docker`: 29 testes e typecheck; Compose config válido; `positronic-fork.py verify` e `bun run check:arch` falham por ADR 0031 ausente no worktree | 2/11 aceites integrais locais; A-002/A-003 têm verificação HTTP/auth final pendente; `V-BUILD` aberto; sem imagem, publicação, runtime ou gates externos |
| 2026-11-02 / revisão documental por `bill` + agente Positronic; sem mutação de runtime | Revisão do plano contra a execução do Percival e o estado real do código. Nenhuma ação de remediação executada; apenas leitura de código, de docs e observação read-only do runtime local | HEAD do checkout `595b631f90b39a72f158630e0f647014fd1c6703`, worktree com **apenas** este plano modificado e não commitado (base da execução de 2026-10-28: `d63d22c515ca4527c25115841981fd2a87d3db8c`) | Confirmado: `verify` falha na **primeira** família (`Missing ADR or regression test: runtime-composition`) e `positronic/docs/decisions/` contém só `0004-quater` (41 IDs de ADR referenciados no repositório, só `0004` presente, 40 ausentes); `positronic/docs/plans/` é diretório vazio sem arquivo versionado, com 24 links quebrados em 7 documentos; `check.yml` é o único workflow e não roda as suítes de teste de `packages/opencode` (298 arquivos / 1801 declarações `test`/`it`) nem de `packages/positronic-mcp-docker` (4 arquivos / 53 declarações), embora o typecheck de ambos rode via `positronic/scripts/positronic-typecheck.sh`; `managed.ts:662` não emite `--cap-drop`/`--security-opt`; `adapter.ts` consulta `docker mcp catalog`; executor `McpDocker` roda in-process em `opencode serve`; `docker` no `PATH` do processo do agente e `permission.bash = allow`. Runtime read-only: 6 contêineres Positronic `running`, registry `schemaVersion 2` com 6 servidores globais, revision 22 no Deep Research com imagem `52dc1bed…` | Revisão de plano **2.0**; contagem de aceites **inalterada** (2/11 integrais locais, A-002/A-003 parciais, A-004/A-006 verificadas, A-009/A-011 parciais, A-001/A-005/A-007/A-008/A-010 abertas). A-001 e A-007 **reenquadradas**; AP-4 criada. `V-BUILD`/`V-RUN`/`V-CONFIG`/`V-DATA` sem aprovação nova; `V-MCP`/`V-FUNC`/`V-PILOT`/`V-REUSE` não são aceites deste relatório. Sem imagem, publicação, digest, promoção ou deploy |
| 2026-11-02 / execução técnica por agente Positronic, sob aprovação do owner; sem mutação de runtime | **A-001** — restauração do corpus de ADRs e documentos de suporte a partir do histórico Git; **A-007(b)** — substituição integral do Docker MCP Catalog pelo índice PBLabs local e byte-pinado | HEAD base `595b631f90b39a72f158630e0f647014fd1c6703` → `110628084a` (commit de implementação) | **A-001:** 121 documentos restaurados de `d63d22c515ca4527c25115841981fd2a87d3db8c` sob `positronic/docs/decisions/` e `positronic/docs/plans/` (66 caminhos, 61 em `plans/closed/`) + `positronic/docs/build-origin.md`; verificação byte a byte **120/121 idênticos**, 1 modificado (índice de ADRs), 0 ausentes; nenhuma ADR recriada; `source-map.json` sem as 5 entradas obsoletas dos arquivos removidos (precedente ADR 0050); catálogo de patches **regenerado** pelo fluxo suportado; `bun run check:arch` passa (`Verified 26 patches, ADR/test coverage, sources and dependency boundary`); 24 links quebrados para `positronic/docs/plans/` reparados (`broken->plans=0`, `broken->decisions=0`). **A-007(b):** `adapter.ts` (com `docker mcp catalog list/show/pull`), `projection.ts` e `store.ts` removidos; novo cliente `pblabs-index.ts` com contrato `POSITRONIC_MCP_INDEX_ROOT`/`POSITRONIC_MCP_INDEX_SHA256`, validação de `pblabs.app.yaml` (schema 0.2) e `server.json` (schema 2025-12-11), 23 testes determinísticos; CLI e HTTP migrados para `index list\|show\|verify\|snapshot`; 9 rotas legadas removidas; ADR 0052 criada; docs de capabilities regeneradas. **Verificações:** typecheck 22/22; `packages/positronic-mcp-docker` 59/0; HTTP de índice 3/0; MCP em `packages/opencode` 65/0 (62 em `test/mcp` + 3 em `httpapi-positronic-mcp`); `fork-patched` 17/0 (executado do diretório permitido); `check:arch` verde; `docs:capabilities:check` sem drift; `git diff --check` limpo nos arquivos alterados (os avisos restantes são do corpus restaurado byte a byte e dos patches gerados) | Revisão de plano **3.0**. **A-001** passa de "bloqueada" a corpus restaurado com delta do owner e candidato de build **pendentes**. **A-007** passa a **parcial**: (b) executada; **(a) fronteira de privilégio** e **(c) matriz de deadlines** **abertas**; `capabilities.lock`/política de aquisição (AP-4(d)) **ausentes**. **Nenhum gate novo aprovado**: `V-BUILD`/`V-RUN`/`V-CONFIG`/`V-DATA` seguem não aprovados; `V-MCP`/`V-FUNC`/`V-PILOT`/`V-REUSE` inalterados. **Sem imagem construída, publicada ou promovida; sem container mutado; nenhuma promoção de app permitida** — o índice real continua com `entries: []` |

## 7. Fechamento — resumo no coordenador

Para novos lotes, basta atualizar S2-AP na secao 3 do coordenador com resumo e
referencia ao registro da secao 6. Entrada adicional na secao 7 e opcional para
decisao ou marco novo; nao duplicar o retorno completo. O fechamento tecnico nao
depende de nova assinatura nem de sincronizacao entre checkouts. Os checkboxes
abaixo registram o retorno historico da revisao 3.0, ja realizado.

- [x] Reler o [stage-2 geral](../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md),
  atualizar **S2-AP na seção 3** e adicionar retorno na **seção 7**: contagem de
  ações verificadas/abertas, SHA/evidências, aceites locais/externos e bloqueios.
- [x] Indicar impacto sobre M1 e etapas 2–5 do plano geral; preservar outros
  retornos. Concluído exige aceites e retorno efetivo; transferência/decisão de
  risco não pode ser apresentada como correção técnica executada.

### 7.1. Retorno da revisão 3.0 — execução efetiva de A-001 e A-007(b)

Esta revisão **não** foi apenas documental: duas ações de remediação foram
executadas no checkout Positronic — **A-001** (restauração do corpus de ADRs e
documentos de suporte a partir do histórico Git) e **A-007(b)** (substituição
integral do Docker MCP Catalog pelo índice PBLabs local e byte-pinado), com
decisão registrada na ADR 0052. Nenhum container foi mutado, nenhuma imagem foi
construída, publicada ou promovida, e **nenhum gate novo foi aprovado**. O
retorno abaixo substitui o registro de 2026-10-30 na linha S2-AP da seção 3 e
acrescenta uma entrada na tabela da seção 7 do
[stage-2 geral](../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md),
preservando intactas as linhas dos demais projetos.

**Contagem de ações — enquadramento corrigido pela execução.** 2/11 com aceite
integral local (A-004, A-006); **6/11 parciais** (A-001, A-002, A-003, A-007,
A-009, A-011); **3/11 abertas** (A-005, A-008, A-010). A-001 saiu de "bloqueada"
para **parcial**: o corpus foi restaurado, mas a revisão do delta pelo owner e a
identificação do candidato de build permanecem pendentes. A-007 saiu de
"aberta" para **parcial**: o item **(b)** — fonte do catálogo — foi executado
integralmente; **(a) fronteira de privilégio** e **(c) matriz de deadlines por
método** permanecem abertos, e `capabilities.lock`/política de aquisição
(AP-4(d)) seguem ausentes. S2-AP-X01 permanece parcial, com o achado contrário
ao esperado de que o gestor Positronic **não** aplica `--cap-drop` nem
`no-new-privileges` aos contêineres que gerencia.

**SHA e evidência.** Base da execução `595b631f90b39a72f158630e0f647014fd1c6703`;
commit de implementação `110628084a` (registrado na tabela da seção 6).
Evidência de implementação: typecheck da raiz **22/22**; suíte do pacote
`packages/positronic-mcp-docker` **59/59** (incluindo 23 testes novos do
índice); HTTP de índice **3/3**; MCP em `packages/opencode` **65/65** (62 em
  `test/mcp` + 3 em `httpapi-positronic-mcp`); regressão
do fork **17/17** (executada do diretório permitido pelo guard da raiz);
`bun run check:arch` **verde** (`Verified 26 patches, ADR/test coverage, sources
and dependency boundary`); `bun run docs:capabilities:check` **sem drift**;
`git diff --check` **limpo**. A evidência de runtime é read-only e datada de
2026-11-02 (6 contêineres geridos Positronic, registry `schemaVersion 2` com 6
servidores globais) e **não** é resultado de build, release ou promoção.

**O que a execução efetivamente mudou (e o que não).**

- **A-001 — corpus restaurado do histórico**, no commit aprovado
  `d63d22c515ca4527c25115841981fd2a87d3db8c`: 121 documentos sob
  `positronic/docs/decisions/` e `positronic/docs/plans/` (66 caminhos, 61 sob
  `plans/closed/`) e `positronic/docs/build-origin.md`, com verificação byte a
  byte de **120/121 idênticos** ao commit de origem e **nenhuma ADR recriada**.
  O `verify`, que falhava na primeira família, hoje passa; o catálogo de
  patches foi **regenerado** pelo fluxo suportado, sem edição de hash.
- **A-007(b) — Docker MCP Catalog fora do caminho operacional**, por
  substituição integral: `adapter.ts` (com `docker mcp catalog list/show/pull`),
  `projection.ts` e `store.ts` removidos; cliente novo `pblabs-index.ts` com
  contrato `POSITRONIC_MCP_INDEX_ROOT`/`POSITRONIC_MCP_INDEX_SHA256`, leitura
  de checkout local byte-pinado, validação por schema (`pblabs.app.yaml` 0.2 e
  `server.json` 2025-12-11), **sem busca de URLs e sem invocação de Docker**;
  aprovação de metadata **read-only** e **separada** da aquisição do artefato;
  digest OCI exato do `server.json` como identidade canônica instalável; CLI e
  HTTP migrados para `index list|show|verify|snapshot`, com as 9 rotas legadas
  de catálogo/perfil removidas.
- **O que NÃO mudou:** o executor continua **in-process** no processo que serve
  o LLM, usando o Docker Engine via `Bun.spawn`; o caminho gerenciado **não**
  usa `docker mcp` nem o Docker MCP Catalog, mas a **fronteira de privilégio
  (AP-4(a)) continua aberta**; não há `capabilities.lock` derivado
  (AP-4(d)); o `pblabs-mcp-index` real segue com `entries: []`, ou seja,
  **não há release instalável** em nenhum produto.

**Impacto sobre M1 e etapas 2–5 do plano geral.**

| Marco | Impacto desta revisão |
|---|---|
| M1 | **Ainda não satisfeito, mas com um item fechado.** A fonte de metadata está resolvida e implementada (A-007(b)): o caminho de invocação do Positronic não consulta mais o Docker MCP Catalog e não invoca `docker mcp`. Permanece aberta a **fronteira de privilégio** (AP-4(a)) e a matriz de deadlines (AP-4(c)), o que impede o aceite de M1. O aceite funcional do Deep Research prova o caminho gerenciado, não a fronteira de privilégio. |
| Etapa 2 | Nada liberado. `V-BUILD` segue não aprovado: o build canônico **não foi executado** nesta revisão (o candidato não foi identificado), sem `RepoDigest`, sem publicação. A pré-condição `verify`, antes bloqueada por A-001, hoje passa. |
| Etapa 3 | Nada liberado. O bootstrap/instalador Positronic continua dependente de release aprovada. |
| Etapa 4 | Nada liberado. `pblabs-mcp-index` segue com `entries: []`; nenhuma promoção de app é permitida antes de AP-4(a) e AP-4(d). A **fonte** de metadata está pronta para receber entradas assim que existirem releases homologadas. |
| Etapa 5 | Nada liberado. A integração do manager depende de AP-4(a)/(d); o hardening de runtime do gestor (S2-AP-X01) permanece pendente. |

**Bloqueios para o próximo ciclo.** (a) **A-001 (restante)** — revisão do delta
das 15 famílias pelo owner e identificação do candidato de build; `V-BUILD`
depende disso. (b) **A-007/AP-4(a)(c)(d)** — fechar a fronteira de privilégio
(executor separado do processo do LLM, com allowlist de operações tipadas e
autenticação), declarar a matriz de deadline/suporte por transporte e método,
e produzir `capabilities.lock` derivado com política de aquisição por digest
exato, separada da aprovação de metadata. (c) **Cobertura de CI** — execução
das suítes de teste de `packages/opencode` e `packages/positronic-mcp-docker`
no `check.yml` (o typecheck de ambos já roda); a lacuna abrange 298 arquivos /
1801 declarações `test`/`it` e 3 arquivos / 59 declarações, respectivamente.
Pré-requisito de A-010. (d) **S2-AP-X01** — hardening do spawn do gestor e
decisão sobre `network: host` como valor aceito no schema. (e) **Reconciliação
do tracker F*/N*** e a revalidação da seção 9 do relatório da IaC, dependentes
de autorização do owner.

**Estado da sincronização.** O bloco acima foi aplicado ao coordenador: a linha
S2-AP da seção 3 e uma entrada na tabela da seção 7 do plano geral foram
atualizadas com este retorno, no repositório da IaC (commit `f94867f`, revisão
2.2 do coordenador). O plano da IaC mantém a distinção entre o aceite funcional
do Deep Research (já registrado no coordenador), a permanência de `V-PILOT` em
aberto e a não conclusão das etapas 2–5.
