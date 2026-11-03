# Stage-2 — Remediação do agente Positronic

**Data / revisão:** 2026-10-27 / 1.0; revisado em 2026-11-02 / 2.0; revisado em
2026-11-02 / 3.0; processo simplificado em 2026-11-02 / 3.1; auditoria contra
o checkout atual em 2026-11-02 / 4.0; decisões registradas em 2026-11-02 / 5.0;
modelo de confiança de A-007(a) registrado em 2026-11-02 / 5.1; política de
métodos e deadlines de A-007(c) registrada em 2026-11-02 / 5.2; execução técnica
em 2026-11-02 / 6.0 (resultados e pendências na seção 10); referência de VPS e
workload aprovada em 2026-11-02 / 6.1 (§9.1, D-S2-06); decisões sobre imagens
locais e remediação de findings aprovadas em 2026-11-02 / **6.2** (§9.2,
D-S2-07/08); execução de D-S2-07/D-S2-06 e requalificação da candidata em
2026-11-03 / **6.3** (§11).

**ID / estado:** S2-AP / **execução parcial**. A revisão 2.0 reconciliou o plano
com a execução do Percival (`/home/bill/Projects/nanobot`) e com o estado real do
código, sem executar ação de remediação. A revisão 3.0 registra a **execução
efetiva** de duas ações nesta revisão: **A-001** (restauração do corpus de ADRs e
documentos de suporte a partir do histórico) e **A-007(b)** (substituição integral
do Docker MCP Catalog pelo índice PBLabs local e byte-pinado). As demais ações
ficaram não executadas ou parciais naquele snapshot. **A revisão 6.0 executa
remediação de código/CI, qualificação OCI e inventários/scans. A revisão 6.3
(§11) implementa a autorização de imagens locais (D-S2-07) e os perfis de
recursos por container (D-S2-06), e requalifica a candidata; o plano continua
parcial por atualização de pins vulneráveis restantes e qualificação de
sizing.** As revisões 6.1/6.2 registram decisões de referência da VPS,
workload, autorização de imagens locais e correção de findings. A autorização
por image ID e os limites de recurso estão implementados; a atualização de pins
e a qualificação de sizing continuam pendentes. Não houve deploy, publicação
nem mutação de MCP de produção.

**Checkout executor:** `/home/bill/Projects/alternative-positronic`.
**HEAD da execução registrada na revisão 3.0:**
`595b631f90b39a72f158630e0f647014fd1c6703` (base); commit de implementação
`110628084a` (registrado na seção 6). **HEAD auditado nas revisões 4.0/5.0:**
`4f47de8eca4a5724ee4def493eaf3b4d1eebcb5a`. **HEAD da revisão 6.3:**
`31576d763dbbfa9acd7cc878833aedf4ba3c8b63`.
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

As revisões documentais 4.0/5.0/5.1/5.2 reconciliam o documento com o código no HEAD acima e registram
as decisões de escopo/política abaixo. Elas não executam backlog, build,
publicação, instalação ou alteração de runtime. Os registros da execução 3.0
abaixo permanecem como histórico daquela execução. O estado técnico vigente
passa a ser o da revisão 6.0 (§10), que substitui as pendências já executadas
sem transferir evidências entre artefatos.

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
F-001 P0 aberto até revisão técnica do delta e build canônico; imagem diagnóstica
não serve como candidata. A revisão técnica cabe ao agente conforme R-LEAN, sem
aceite pessoal duplicado. Nenhum aceite nativo/F5/F6 é reaberto ou fechado
automaticamente.

### 1.1. Reconciliação com a execução do Percival (2026-11-02)

A tabela conserva o contexto da reconciliação 2.0–5.2; a implementação corrente
e as evidências da execução 6.0 são as da seção 10 e da tabela de ações (§3).

O Percival (`/home/bill/Projects/nanobot`) executou o Stage-2 e **fixou decisões
e padrões de implementação** que este plano deve absorver. Eles são **contratos
externos e decisões de política**; a arquitetura interna do Percival **não** é
modelo a copiar, conforme já registrava a seção 5.1.

| Decisão/padrão do Percival | Origem | Situação no Positronic (verificada nesta revisão) |
|---|---|---|
| `server.json` externo + `pblabs.app.yaml` operacional versionada; destino `pblabs-mcp-index`; **Docker MCP Catalog fora** | `R-06`, C03 aprovado por Bill em 2026-10-29 (SHA IaC `bf9c2520`) | **Implementado na revisão 3.0 (substituição integral, não auxiliar).** O `adapter.ts` que consultava `docker mcp catalog list/show/pull` foi removido, junto de `projection.ts` e `store.ts`. O cliente novo (`packages/positronic-mcp-docker/src/pblabs-index.ts`) lê um checkout local byte-pinado do índice PBLabs, pelo contrato `POSITRONIC_MCP_INDEX_ROOT` / `POSITRONIC_MCP_INDEX_SHA256`, valida `pblabs.app.yaml` contra o schema `0.2` e `server.json` contra o schema externo `2025-12-11`, e **não busca URLs nem invoca Docker**. Decisão registrada na [ADR 0052](../../positronic/docs/decisions/0052-pblabs-mcp-index-as-metadata-source.md). A promoção depende da política de MCPs autorizados no gestor (A-007(a)/AP-4(a)) e da implementação de AP-4(d); não exige supervisor separado. |
| Fronteira Docker do Percival: só o executor tem acesso ao Engine | ADR C02 do Percival; escopo Positronic definido por D-S2-04 (§9) | **Modelo próprio decidido na revisão 5.1:** a VPS dedicada é ambiente de confiança do agente, que preserva capacidade administrativa e ciclo de vida completo dos MCPs. O gestor pode continuar in-process em `opencode serve`; um supervisor separado é evolução opcional. Implementar a política de MCPs autorizados no gestor com identidade fixada, hardening, auditoria e recuperação. Com shell e Engine acessíveis ao agente, essa política não constitui uma proibição incontornável no host. A separação do Percival não é requisito desta fase do Positronic. |
| `mounts` efetivo por perfil; default amplo só no broker Percival (`R-10`); apps de catálogo exigem perfil reduzido explícito | `R-10`, C03 | Parcialmente coerente: o schema do Positronic **exige** `mounts: Mount[]` explícito (sem `null`/Full) e o `network` é `none\|bridge\|host`. Porém `host` é aceito como valor de rede e o default observado é `bridge`. O default amplo de `R-10` **não** se aplica aqui — nem deve. |
| Métodos/deadlines/cancelamento (`R-09`) | `R-09`, C03; D-S2-05 (§9) | **Política decidida na revisão 5.2; implementação/qualificação pendentes.** Aproveitar tools, resources, templates e prompts dos MCPs autorizados quando houver suporte no cliente e capacidade negociada, respeitando escopo Global/Local e permissões configuradas. Definir tempo sem resposta/progresso e tempo total, com perfis por tipo de operação/servidor e exceções por ferramenta quando necessárias. O cliente já fornece `AbortSignal` e renova timeout com progresso em `callTool`; o SDK 1.29.0 tenta enviar `notifications/cancelled` em abort/timeout. Falta verificar ponta a ponta por transporte/método/MCP. A afirmação anterior de ausência de cancelamento era incompleta por não considerar a implementação no SDK. O código atual filtra tools via `allowedTools`; falta alinhar descoberta, acesso e auditoria das demais capacidades à política decidida. |
| Segredos por referência de arquivo (`*_FILE`), caminho só na configuração privada; o gestor não lê o conteúdo | ADR 0004-quater (accepted por Bill em 2026-10-31) | **Implementado** (`packages/positronic-mcp-docker/src/managed.ts`, commit `595b631f90`): `--secret-file NAME=/caminho`, mount somente-leitura em `/app/.secrets/<nome>`, `<NAME>_FILE` derivado, recusa de symlink/arquivo não regular. `env` literal é rejeitado quando há o mapping. **Divergência de forma:** o ADR do Positronic usa `/app/.secrets/<nome>`; o perfil ativo do Deep Research monta `/app/.env` — convenção herdada de outro produto. |
| Evidência: `capabilities.lock` derivado, sem segredos; aquisição com digest exato e política separada do catálogo | `docs/mcp-manager-contract.md` | **Implementação ausente; decisão registrada na revisão 5.0.** Será gerado lock sem segredos a partir da metadata aprovada, incluindo o snapshot do índice e o digest OCI exato; a instalação deverá consumir a identidade fixada, separando aprovação de metadata e aquisição. **Correção de uma leitura anterior:** o digest já é exigido como identidade na origem `pinned-image` — `validateSource` aceita `referencia@sha256:<64 hex>` e `checkImage` compara `actual.RepoDigests?.includes(source.reference)`. O que falta é o lock/policy executável e a fixação do digest como identidade no caminho `local-image` (hoje usa `sha256:<id>` local, sem `RepoDigest`). |
| Owner único: Bill decide; escopo por produto; sem transferência de arquitetura | `R-12` | Coerente. A-007 deve decidir **neste** produto, sem herdar o desenho do broker Percival. |

**Enquadramento vigente de A-007:** o executor já existe e a fonte do catálogo
foi substituída na revisão 3.0. A revisão 5.1 adota a VPS dedicada como ambiente
de confiança do agente: faltam a política de MCPs autorizados no gestor, sua
integração com lock/identidade fixada e a matriz de transporte/métodos. Separar
um supervisor é evolução opcional e não bloqueia esta fase. A ausência histórica
de ADRs em A-001 era de corpus; a restauração já foi executada.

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
(298 arquivos / 1801 chamadas encontradas na revisão 3.0; 1802 no checkout
auditado pela revisão 4.0 em `packages/opencode`), não marginal (§2, §3,
§5, §6).

## 2. Preparação da execução

- [x] Ler `AGENTS.md`, `positronic/AGENTS.md` e tracker vigente; reconciliar as
  referências F3.8/F5.0/F6.0/N2 e ADRs localmente excluídos com a evidência atual,
  sem restaurá-los ou apagá-los por suposição. Registrar responsável técnico
  por ação; não criar aprovação humana duplicada para decisões já autorizadas.
- [x] Registrar SHA/worktree e pins distintos de build OCI/nativo; confirmar
  causa no candidato com HOME/config sintéticos, sem inferência paga.
- [x] `R-04` define a ordem da auditoria do fork: restaurar primeiro as ADRs
  versionadas removidas e a política de imagem do histórico; só depois revisar
  o delta da família 0037 e das outras 14 famílias. Não desativar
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
    A revisão técnica do **delta** das 15 famílias permanece **pendente**;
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
- [x] **Cobertura de CI implementada na revisão 6.0.** A descrição abaixo é
  o baseline da lacuna; o workflow agora inclui o gestor e todos os arquivos
  da aplicação, em quatro shards. Execução remota segue em A-010.
  **Baseline (2026-11-02):** O único workflow,
  `.github/workflows/check.yml`, executa quatro suítes de teste:
  `packages/opencode-core`, `packages/runtime`, `packages/platform` e
  `positronic/tests/fork-patched.test.ts`. **Não executa as suítes** de
  `packages/opencode` (298 arquivos de teste, 1802 chamadas `test`/`it` — entre
  elas os 115 testes de config/CLI e os 6 de erro HTTP citados nas ações
  A-002/A-003) nem de `packages/positronic-mcp-docker` (3 arquivos de teste,
  59 declarações `test`/`it` após a revisão 3.0).
  **Precisão necessária:** isso **não** significa que o CI ignore esses
  packages — o passo `bun run typecheck` resolve para
  `positronic/scripts/positronic-typecheck.sh`, cujo `default_packages` inclui
  `packages/opencode` e `packages/positronic-mcp-docker`, de modo que o
  **typecheck** de ambos é coberto. O que falta é a **execução das suítes
  unitárias**, e a lacuna é de escala, não marginal. Contagem revalidada na
  revisão 4.0 por busca de chamadas nos arquivos `*.test.ts`: 298/1802 em
  `packages/opencode` e 3/59 em `packages/positronic-mcp-docker`. Os aceites locais de
  A-002/A-003 existem, mas não são protegidos por CI; fechar isso é
  pré-requisito de A-010.

## 3. Backlog integral e aceite por ação

O estado de cada ação está registrado na tabela. Caminhos/causas citados vêm do relatório e devem
ser confirmados no SHA executor. Prioridades de origem preservadas.

| Ação | Achado / P | Trabalho e áreas previstas | Dependência / dono | Aceite verificável | Estado desta execução |
|---|---|---|---|---|---|
| A-001 | F-001 / P0 | Restaurar ADRs e política de imagem do histórico; só então revisar o delta da família 0037 e regenerar catálogo com `positronic/scripts/positronic-fork.py` após correções auditadas | Responsável técnico; D-03; `R-04`; ADR 0044/F3.8/F5.F1 | `verify`, packaging e wrapper canônico passam; fontes restauradas, delta revisado, catálogo/build identificados; sem bypass diagnóstico | **Concluída tecnicamente no candidato local (§10).** Delta das famílias reconciliado, catálogo regenerado pelo fluxo suportado, verify/replay e regressões passam. Build canônico em checkout isolado limpo `32a01b6ca620f937ae093606acfeaaacf3c966cb`, Bun OCI 1.3.14, imagem `sha256:f97f79b8118e0469632c5019ddd3e31f7a7faf231ed6268df2aafdb1ce93f352`; 20 checks OCI passaram. F-001 não bloqueia mais o build local. Sem commit/push no checkout principal nem release/deploy; segurança é bloqueio separado A-005. |
| A-002 | F-002 / P0 | Remover conteúdo expandido de `JsonError`/formatação pública em config/parse/CLI e superfícies HTTP afetadas | Contrato de erro; F5.F5, famílias 0034/0037 | Canários env/file/inline ausentes em CLI/HTTP/logs para erros de parse; código/path/posição úteis, falha preservada e arquivo original intacto | **Aceite técnico local; proteção de CI implementada (§10).** Reutilizados testes de canários/config/CLI/HTTP verdes da suíte ampla; pacote agora consta do workflow. A execução GitHub do workflow novo permanece em A-010; não houve leitura de segredos reais. |
| A-003 | F-003 / P1 | DTO público/redaction para inspect/transições MCP e consumidores CLI/TUI; fingerprint/CAS privados preservados | Mapa de consumidores; C08/F6.2 | Basic/bearer/admin não recebem valores de env/secret; nomes/referências úteis; revisions e transições continuam válidas | **Concluída localmente (§10).** Matriz HTTP real confirma inspect redigido com Basic, bearer e credencial administrativa; preview exige credencial MCP e redige o env. 62 testes do gestor e regressões MCP passaram; revisão/CAS e projeções privadas preservados. Workflow inclui ambas as suítes; execução remota em A-010. |
| A-004 | F-004 / P1 | Investigar retry Schedule 500 e isolamento de AppRuntime/env/authorities em testes HTTP | Causa demonstrada antes de patch; F5.F1/família 0036 | Caso isolado e conjunto Schedule/Journal/Memory pertinente verdes; explicar divergência sem excluir testes/aumentar timeout como disfarce | **Aceite local preservado.** Fixtures de Schedule/LocalOperator e isolamento de HOME continuam no CI da aplicação; execução ampla não reabriu o contrato. Não equivale a nova operação em produção. |
| A-005 | F-005 / P2 | Triagem High por artefato com Trivy (`R-11`), SBOM runtime + inventário npm/Bun de build; corrigir inputs aplicáveis | Compatibilidade e decisão de postura; etapa 2 IaC/F5.F2; candidato canônico A-001 | Scan Trivy identificado por DB/data/SHA/image ID e SBOM build/runtime; cada finding corrigido ou decisão restrita, sem waiver genérico | **Parcial, com bloqueio de segurança (§11).** Candidato canônico escaneado com Trivy 0.76.1/DB 2026-11-03: Debian 0 Critical/51 High e npm incorporado 0 Critical/0 High (13 findings, todos Medium/Low). SBOM Debian, SBOM de 508 dependências incorporadas e inventário de 3189 entradas npm do lock gerados. D-S2-08 aplicada ao SDK MCP 1.32.1 e pacote 21.5.1 com patches portados e à snapshot Debian única de 2026-11-02; os Critical anteriores foram eliminados. **Restam 13 findings npm** (7 CVEs em 7 artefatos) e 285 dos 286 findings Debian sem correção upstream no Trixie; triagem por CVE/artefato e a decisão de pins remanescentes (Q-S2-04) continuam pendentes, sem waiver genérico ou promoção. |
| A-006 | F-006 / P2 | Documentar matriz de acesso de operadores cooperantes; tokens como credenciais de instalação, não identidades isoladas | D-02 já tomada; F5.F6/S2-C01 | Docs atuais e contrato declaram fronteira, segregação lógica por projeto e limite entre pessoas não confiáveis; nenhuma promessa de ACL por usuário | **Aceite local preservado e contrato reconciliado.** `docs/operator-model.md` explicita autoridade de instalação compartilhada e confiança da VPS dedicada; Basic/bearer não viram identidades individuais. A matriz HTTP de A-003 preserva o contrato; sem ampliar multi-tenancy. |
| A-007 | F-007 / P2 | Implementar a política de MCPs autorizados no gestor para VPS dedicada, consumir identidade fixada e qualificar executor/transporte | S2-C01/C03; C02 como referência do Percival; D-S2-01, D-S2-04 e D-S2-05; F6.2/F6.3; `R-06`, `R-09`, `R-10` | Ciclo de vida completo de MCPs autorizados com metadata aprovada, digest OCI/lock, hardening, auditoria, CAS/ownership e recuperação; positivos/negativos no gestor e suporte/limitações por transporte/método/deadline comprovados | **Parcial (§11).** (b) índice PBLabs preservado; (c) perfis de inatividade/tempo total, permissões de resources/templates/prompts, cancelamento cooperativo e auditoria de resultado incerto implementados; testes SDK em stdio/Streamable HTTP/SSE e smoke Docker passaram. (d) lock determinístico sem segredos e aquisição explícita por digest/plataforma implementados para OCI aprovado. **D-S2-07 implementada (§11):** autorização explícita por image ID completo para `local-image`, em registro separado do lock do índice, consumida e revalidada na instalação, atualização, ativação, restore, discovery, resolução e chamada; revogação possível sem a imagem no Engine. Nenhuma imagem existente herda aprovação. Supervisor separado não é gate. Índice real vazio não foi promovido. |
| A-008 | F-008 / P2 | Encadear fonte→build→release→instância; registrar candidato e preparar promoção separada | N2/F5; owner; etapas 2/3 IaC; `R-08` | Fonte/build identificados, pin aprovado, backup compatível e regressão no candidato; operação real em janela única datada e autorizada; instalada não é presumida igual ao checkout; rollout só com autorização | **Parcial (§11).** Candidato local liga fonte/versão/plataforma/image ID/catalog hash; smoke de recriação/SQLite/seed passou. Release, upgrade/rollback de instalação real e reconciliação dos MCPs de produção não foram executados. Segurança A-005 impede promoção; Docker Hub permanece adiado. |
| A-009 | F-009 / P2 | Corrigir runbooks/README Docker/layout/pins/fases e labels herdados | F5/F6 correntes e dois pins intencionais; F5.F7 | Paths/comandos conferidos em fixture, links válidos e metadata própria; histórico não rebatizado como execução atual | **Concluída no conjunto operacional auditado (§10).** Documentos operacionais ausentes recuperados do mesmo histórico autorizado, referências de caminhos corrigidas e contratos atuais ligados ao plano/ADR 0053. Zero links ausentes nos seis documentos vivos auditados. Runbooks restaurados datados como históricos; comandos vigentes seguem AGENTS/wrappers do monorepo. Não representa auditoria de todos os links dos relatórios arquivados. |
| A-010 | F-010 / P2 | Preparar CI protegido e qualificação local por release; publicação externa é fase posterior | Gates locais; etapa 2 IaC/F5.F1/F2 | Suítes afetadas executadas no CI; artefato local identificado por SHA/versão/plataforma/digest e qualificado. Pull anônimo e publicação não fazem parte desta fase | **Parcial (§10).** Workflow inclui testes do gestor e aplicação em quatro shards, sem pipeline Docker Hub. Todos os 300 arquivos existentes foram exercitados; 13 arquivos inicialmente falhos corrigidos e revalidados, mais três arquivos novos. Build OCI local qualificado. Execução GitHub/checks protegidos aguarda envio do código; nenhum push ou alteração remota de proteção foi realizado. |
| A-011 | F-011 / P2 | Incorporar hardening e limites compatíveis ao Compose de referência | Sizing/workload; F5.F3/F4; etapa 3 IaC | Compose validado, smoke e inspeção efetiva; recursos justificados, sem copiar limites de fixture como sizing final | **Parcial (§11).** Spawn e discovery aplicam cap-drop ALL/NNP, padrão de configuração none e host rejeitado; TUI/CLI/HTTP alinhados. Smoke Docker confirmou flags efetivas e init. **Perfis de recurso implementados (§11):** `memoryMiB`, `cpus`, `cpuShares`, `pidsLimit` e `readOnly` aplicados de forma idêntica em runtime e discovery, preservados em edições de setup, transições de escopo e backups; perfil omitido mantém o salvo e `{}` o limpa. Compose registra o perfil inicial de KVM 4 (`mem_limit: 5g`, `mem_reservation: 2g`, `memswap_limit: 5g`, `cpu_shares: 1024`) como ponto de partida, ainda não validado contra workload real. **Q-S2-03 resolvida por D-S2-06 (§9.1):** KVM 4 como referência, duas sessões ativas e uma operação local pesada por vez como meta de qualificação. Medir e ajustar o orçamento, qualificar os perfis sob carga e verificar a configuração efetiva continuam pendentes; as duas amostras do smoke não são sizing do workload real. |

### 3.1. Retornos exigidos pelos servidores MCP

| ID complementar | Trabalho sob o gestor Positronic | Origem / aceite | Estado desta execução |
|---|---|---|---|
| S2-AP-X01 | Padronizar hardening e inventário no spawn do gestor, com perfil por componente; reconciliação operacional separada pelo owner | Notes A-003, Research A-004/A-009, OSM A-013 e Weather LIFE-01: image ID/revision do candidato, init único, RO/cap-drop/NNP e mounts efetivos; revisão/CAS e dados preservados; responder a cada plano | **Parcial (§10).** Flags cap-drop ALL/NNP e init confirmados em Docker real sob HOME sintética; autorização/revisão/ownership preservados e cleanup sem sobras. Rootfs RO geral não foi imposto a MCPs sem qualificação; recurso por componente e reconciliação de containers reais continuam pendentes. Nenhum dos seis MCPs de produção foi reiniciado. |

Essa subtarefa complementa A-007/A-008/A-011, sem aumentar as 11 ações de origem.
Não usar comandos ou registry Percival para operar recursos Positronic. O owner
confirma o runtime atual antes de qualquer troca; observações de 2026-10-27 não
são inventário permanente nem autorização de restart.

## 4. Sequência dos lotes

1. **AP-1 — Confidencialidade e regressão:** A-002/A-003/A-004. Reproduzir e testar
   cada superfície; projeto/CAS/auth process-global são áreas de regressão.
   **AP-1 está satisfeito localmente na revisão 6.0**, incluindo a matriz HTTP
   Basic/bearer/admin e a configuração de ambas as suítes no workflow. A execução
   remota dos novos checks continua pendente em A-010.
2. **AP-2 — Build suportado e contrato:** A-001 após revisão técnica do delta e correções
   aprovadas; A-006/A-009; A-011 após sizing mínimo. Atualizar catálogo pelo fluxo
   suportado se a fonte incorporada mudar, não por edição avulsa de generated state.
   **A-001 foi qualificada localmente na revisão 6.0.** O candidato canônico
   está identificado e passou verify/replay, build/packaging e smoke OCI. A-005
   agora possui scans/SBOMs reais, com findings que bloqueiam promoção. A-009
   reconciliou os documentos operacionais; A-011 aguarda medição/qualificação do
   workload aprovado em D-S2-06 (§9.1).

3. **AP-3 — Qualificação e integração:** A-005/A-010; A-007 após contratos;
   A-008 e S2-AP-X01 preparam e recebem operação autorizada em janela própria.
   **A-007 segue o modelo de VPS dedicada** (D-S2-04, seção 9): implementar a
   política de MCPs autorizados no gestor, consumir a identidade fixada no lock
   e declarar a matriz de deadline por método. A fonte PBLabs já foi substituída.
4. **AP-4 — Gestão autorizada de MCPs e metadata.** Executar os contratos
   próprios do Positronic: (a) formalizar a VPS dedicada como ambiente de confiança
   do agente e implementar a política de MCPs autorizados no gestor, preservando
   sua capacidade administrativa e o ciclo de vida completo dos contêineres;
   identidade fixada, hardening, auditoria e recuperação são os controles da fase.
   O gestor pode continuar integrado a `opencode serve`. Extração de supervisor
   fica como evolução por organização, confiabilidade ou novos requisitos de
   isolamento; (b) manter a fonte PBLabs com schemas versionados, já implementada;
   (c) implementar D-S2-05: aproveitar capacidades suportadas e negociadas dos
   MCPs autorizados, alinhar descoberta/acesso/permissões/auditoria e definir
   tempo sem resposta/progresso e tempo total por perfis configuráveis. Propagar
   interrupções com cancelamento cooperativo, reconciliar resultado incerto de
   mutações antes de repetir e recuperar a chamada/conexão de forma localizada.
   Registrar suporte e limitações por transporte/método (`R-09`);
   (d) gerar `capabilities.lock` sem segredos, com snapshot do índice e digest OCI
   exato, e fazer a instalação consumir essa identidade; aprovação de metadata
   permanece separada da aquisição (D-S2-01).
   - **Estado na revisão 6.3:** (b)/(c) implementadas e verificadas na fatia
     sintética; lock/aquisição OCI de (d) implementados. D-S2-07 (§9.2) foi
     implementada: a autorização explícita por image ID completo do caminho
     local está registrada, consumida e revalidada pelo gestor (§11).
     D-S2-08 (§9.2) parcialmente aplicada ao SDK MCP, ao pacote `pacote` e à
     snapshot Debian; os pins npm remanescentes dependem de Q-S2-04 (§11.3).
     Ausência de supervisor separado não bloqueia a fase.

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
  A lacuna é de escala: no checkout auditado pela revisão 4.0 há 298 arquivos de
  teste e 1802 chamadas `test`/`it` em `packages/opencode`, mais 3 arquivos e 59
  chamadas em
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
- `R-09`: declarar suporte/limitações de cancelamento e deadline por transporte
  e método. D-S2-05 (revisão 5.2) decide ampliar o uso das capacidades suportadas
  dos MCPs autorizados, com perfis de tempo e cancelamento cooperativo. O cliente
  já passa sinal de interrupção a `callTool` e o SDK tenta notificar cancelamento;
  faltam a matriz e a qualificação ponta a ponta, incluindo limitações reais de
  cada servidor, sem exigir que todos consigam cancelar toda operação.
- `R-10`: o default amplo de mounts é **do broker Percival** e não se transfere.
  O schema do Positronic já exige `mounts` explícito; o que precisa de decisão é
  o default de `network` e a remoção de `host` como valor aceito.
- `R-12`: Bill é o owner/decisor final dos projetos PBLabs; decisões
  registradas uma vez, sem handoffs redundantes.
- `R-11`: Trivy é o scanner padrão, com execução local autônoma permitida em
  candidatos identificados, sem Docker socket montado para escanear.

**Padrões de implementação a consultar.** O broker do Percival é um serviço
separado com acesso Docker próprio. Na revisão 5.1, D-S2-04 define o modelo do
Positronic: VPS dedicada, agente com capacidade administrativa e gestor autorizado
que pode permanecer integrado. A restrição anterior de impedir o processo do
agente de alcançar o Engine é substituída nesta fase por essa decisão. O desenho
do Percival continua como referência opcional para uma evolução futura.

**Evidências que o Percival produziu e que valem como referência de qualidade:**
o aceite funcional do Deep Research nos dois agentes (imagem `52dc1bed…`, ID real
`a675e787-8bc5-4a3c-9e7e-c34d36a65780` no Positronic) provou que **o gestor
Positronic opera um MCP real**: `update-image` com CAS, reaplicação de
configuração, `discover` de cinco tools e chamada de tool pelo agente. Ou seja,
existe evidência funcional do caminho gerenciado neste produto — que **não**
qualifica `V-PILOT` do Stage-2, não fecha A-007 (política no gestor, lock e matriz
de métodos seguem pendentes) e não substitui a prova por prompts no loop do agente com os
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
no `check.yml` (o typecheck de ambos já roda); a lacuna, no HEAD auditado pela
revisão 4.0, abrange 298 arquivos / 1802 chamadas `test`/`it` e 3 arquivos / 59
chamadas, respectivamente.
Pré-requisito de A-010. (d) **S2-AP-X01** — implementar hardening no spawn,
rejeitar `network: host` no schema salvo requisito concreto e definir sizing a
partir do workload. (e) **Reconciliação
do tracker F*/N*** e a revalidação da seção 9 do relatório da IaC, dependentes
de autorização do owner.

**Estado da sincronização.** O bloco acima foi aplicado ao coordenador: a linha
S2-AP da seção 3 e uma entrada na tabela da seção 7 do plano geral foram
atualizadas com este retorno, no repositório da IaC (commit `f94867f`, revisão
2.2 do coordenador). O plano da IaC mantém a distinção entre o aceite funcional
do Deep Research (já registrado no coordenador), a permanência de `V-PILOT` em
aberto e a não conclusão das etapas 2–5.

## 8. Auditoria contra o checkout — revisão 4.0 (2026-11-02)

Esta seção registra a comparação feita no HEAD
`4f47de8eca4a5724ee4def493eaf3b4d1eebcb5a`. A revisão foi de leitura e edição
deste plano; não foram executados testes, builds, comandos de runtime, nem leitura
de estado em `$HOME`. As observações de containers e do índice em §§5/7.1 são
snapshots de 2026-11-02, não afirmações revalidadas nesta revisão.
O enquadramento de A-007(a) abaixo descreve a revisão 4.0; foi substituído por
D-S2-04 na revisão 5.1 (§9). A leitura de cancelamento de A-007(c) foi corrigida
na revisão 5.2 para incluir o comportamento do SDK, conforme D-S2-05 (§9).

### Achados corrigidos

- **Fronteira do executor e autenticação:** o texto da revisão 3.0 dizia que não
  havia allowlist de operações nem autenticação. O código atual discrimina as
  ações de gestão HTTP; os argumentos de `docker` são montados como argv fixo;
  `requireMcpOperator` protege comandos mutantes e transições com token de
  instalação, e a middleware aplica a mesma credencial ao endpoint de comando.
  O problema real permanece: o gestor e o executor Docker estão no mesmo
  processo `opencode serve`, portanto essa autenticação não cria isolamento entre
  o processo que serve o LLM e um executor separado. As afirmações sobre a
  permissão `bash` efetiva e o `PATH` do deployment não são dedutíveis apenas do
  código-fonte; exigem inspeção da configuração daquele deployment.
- **Token MCP:** a credencial não é por operador. O arquivo é criado com modo
  `0600`, mas a validação aceita qualquer modo sem permissão de grupo/outros,
  exige arquivo regular e ownership do UID do processo. O gate vale para os
  comandos e transições protegidos, não transforma os tokens Basic/Bearer do
  modelo geral em identidades individuais.
- **Cobertura CI:** continua sendo uma lacuna confirmada. Há apenas
  `.github/workflows/check.yml`; ele roda testes de `opencode-core`, `runtime`,
  `platform` e `fork-patched`, mas não as suítes de `packages/opencode` nem de
  `packages/positronic-mcp-docker`. O script chamado pelo typecheck inclui ambos
  os pacotes, então o typecheck deles está coberto. No HEAD auditado, os arquivos
  `*.test.ts` têm 298 arquivos/1802 chamadas `test` ou `it` em `packages/opencode`
  e 3 arquivos/59 chamadas em `packages/positronic-mcp-docker`. A contagem anterior
  (298/1801 e 4/53) fica preservada apenas como snapshot histórico da revisão 3.0.
- **A-001 e governança:** a revisão técnica do delta das 15 famílias ainda está
  pendente, mas a diretriz vigente atribui essa revisão ao agente técnico; não é
  uma aprovação pessoal adicional do owner. As referências atuais a “delta do
  owner” na tabela de estado foram ajustadas. A identificação do candidato de
  build e a reconciliação do tracker F*/N* também continuam pendentes.

### Estado atual confirmado no código

- A-007(b) segue implementada: o cliente do índice lê um checkout local com
  snapshot SHA-256 fixado, valida catálogo, schemas e manifests, e não faz fetch
  nem chama Docker. O `server.json` do app aprovado precisa declarar uma única
  imagem OCI com digest de repositório exato. A aprovação de metadata não puxa
  imagem. Isso não equivale a `capabilities.lock`; busca no código atual não
  encontrou esse artefato derivado.
- A-007(a) segue aberta pela ausência de fronteira de processo, mesmo com ações
  tipadas e autenticação HTTP. A-007(c) segue aberta: há timeout de servidor com
  fallback global, sem contrato por método; o cliente expõe resources, templates
  e prompts, mas `allowedTools` só filtra tools; não foi encontrada emissão de
  `notifications/cancelled` no `packages/opencode`.
- A-005, A-008 e A-010 permanecem abertas conforme os registros disponíveis;
  esta auditoria não produziu candidato, scan, release ou gate novo. O estado das
  11 ações não muda com a revisão documental: 2 aceites locais integrais, 6 ações
  parciais e 3 abertas, conforme a execução 3.0.

Essas correções substituem as afirmações atuais conflitantes das seções 1.1, 2,
3 e 5; detalhes em §§6/7 que descrevem a execução 3.0 ficam preservados como
histórico datado.

## 9. Decisões de escopo e implementação — revisões 5.0–6.1 (2026-11-02)

Decisões registradas por Bill; valem para este plano e não precisam de nova
aprovação para serem implementadas. A coluna técnica abaixo descreve o momento
do registro 5.2; sua implementação efetiva na revisão 6.0 está em §3/§10.
Aceitar uma política não equivale a executar código, build ou operação.
A seção 9.1 acrescenta a decisão D-S2-06 aprovada na revisão 6.1.

| ID | Decisão | Efeito no plano | Estado técnico |
|---|---|---|---|
| D-S2-01 / A-007(d) | Gerar `capabilities.lock` sem segredos a partir da metadata aprovada. Registrar o snapshot do índice e o digest OCI exato; fazer a instalação consumir essa identidade fixada. Manter aprovação de metadata separada da aquisição. | A política de aquisição e identidade fica decidida; a promoção continua bloqueada até implementar o lock e o consumo obrigatório pela instalação. | Pendente: desenhar schema mínimo, gerar lock, validar digest/snapshot e integrar o install sem puxar imagem durante a aprovação de metadata. |
| D-S2-02 / A-011 / S2-AP-X01 | Aplicar `cap_drop: ALL` e `no-new-privileges` por padrão; usar `network: none` por padrão, `bridge` quando necessário e rejeitar `host` sem requisito concreto. Dimensionar CPU e memória com base no workload Positronic, sem copiar valores do Percival. | Política de rede e hardening está decidida. Os limites de recurso continuam sendo uma entrada técnica a determinar com evidência de workload; a decisão não autoriza inventar sizing. | Pendente: implementar flags no spawn, rejeitar `host` no schema/validação, inspecionar configuração efetiva e medir workload para definir limites de CPU/memória. |
| D-S2-03 / A-010 | Publicar a imagem no Docker Hub fora do escopo desta fase; implementar isso em fase posterior. | Removidos do escopo atual: publicação/push ao Docker Hub, escolha de namespace/visibilidade e pull anônimo. A-010 permanece aberta apenas para CI protegido, execução das suítes afetadas e qualificação local do build. | Adiado: não criar pipeline Docker Hub nem tratar ausência de publicação como bloqueio dos gates locais desta fase. |
| D-S2-04 / A-007(a) | Formalizar a VPS dedicada como ambiente de confiança do agente e preservar sua capacidade administrativa e o ciclo de vida completo dos contêineres MCP. Implementar no gestor a política de MCPs autorizados com identidade fixada, hardening, auditoria e recuperação. | O gestor pode permanecer in-process em `opencode serve`, com acesso ao Engine. Supervisor separado é evolução opcional por organização, confiabilidade ou novos requisitos de isolamento e não bloqueia esta fase. Substitui neste plano a exigência anterior de isolamento obrigatório do executor e de retirar o acesso Docker do processo do agente. | Decisão aceita; implementação/verificação da política no gestor pendente. A autorização se aplica ao caminho gerenciado, sem promessa de impedir ações administrativas diretas no host. Manter CAS, ownership, proteção de dados e salvaguardas de operações destrutivas. |
| D-S2-05 / A-007(c) | Ampliar a capacidade do agente com comportamento previsível: aproveitar os recursos dos MCPs autorizados, definir quanto tempo cada operação pode levar e permitir interromper uma chamada sem desorganizar o servidor ou perder o controle do resultado. | Seguir o modelo de confiança de D-S2-04: habilitar capacidades suportadas e negociadas, respeitar escopo/permissões, usar perfis de tempo configuráveis e cancelamento cooperativo; preservar continuidade do servidor e reconciliar resultados incertos. | Decisão aceita; implementação e qualificação ponta a ponta por transporte/método/MCP pendentes. As primitivas de abort/progresso/cancelamento do SDK já existem; não considerar a notificação como garantia de interrupção ou reversão. |

As decisões D-S2-01 e D-S2-02 substituem a necessidade de escolher essas políticas
mais tarde, mas não fecham A-007(d) ou A-011 até que a implementação e as
verificações técnicas passem. D-S2-03 reduz o escopo de A-010; não remove a
execução de testes no CI nem a qualificação local.

D-S2-04 encerra a decisão de arquitetura de A-007(a), mantendo pendente a entrega
verificável da política de MCPs autorizados no gestor. Os bloqueios por ausência
de fronteira de processo descritos nas revisões 2.0–4.0, inclusive nos snapshots
das seções 6–8, ficam superados por essa decisão. Os demais controles e gates
técnicos permanecem exigidos; a decisão não registra implantação nem resultado
de teste novo.

A implementação de D-S2-05 segue estes critérios:

- Disponibilizar tools, resources, resource templates e prompts dos servidores
  autorizados quando o cliente implementar o recurso e o servidor negociar a
  capacidade, respeitando escopo Global/Local e permissões configuradas.
  Restrições adicionais são configuráveis por servidor conforme a necessidade;
  a fase não adota bloqueio geral de resources/prompts nem exige cobertura de
  todas as extensões MCP. Alinhar descoberta, acesso e auditoria dessas capacidades.
- Separar tempo sem resposta/progresso e tempo total da chamada. Usar defaults por
  tipo de operação, perfis por servidor e exceções por ferramenta quando houver
  necessidade concreta. Os valores serão definidos na implementação com base nas
  operações dos MCPs, sem impor um limite curto universal a pesquisas demoradas.
- Propagar interrupções e tentar cancelamento cooperativo onde suportado,
  registrando a tentativa e as limitações. Uma notificação enviada não comprova
  interrupção do trabalho nem desfaz seus efeitos. Documentar a matriz de suporte
  por transporte/método, sem prometer cancelamento geral.
- Tratar timeout/interrupção de operação mutante como resultado potencialmente
  incerto. Consultar o estado ou usar mecanismo de idempotência do servidor antes
  de repetir uma operação que possa duplicar efeitos.
- Recuperar chamadas/conexões de forma localizada. O timeout de uma chamada não
  deve, por padrão, derrubar o contêiner inteiro nem interromper trabalhos alheios.

**Correção factual da revisão 5.2:** em
[`catalog.ts`](../../packages/opencode/src/mcp/catalog.ts), `convertTool` passa
`options.abortSignal` e `resetTimeoutOnProgress: true` a `client.callTool`, com
callback de progresso. O SDK MCP fixado em `1.29.0` implementa a tentativa de envio
de `notifications/cancelled` em abort/timeout da requisição. Essa leitura estática
corrige a conclusão anterior de ausência do recurso no produto; a confirmação de
entrega e comportamento do MCP real exige qualificação ponta a ponta. Os registros
das revisões anteriores ficam preservados como histórico dessa leitura incompleta.
A revisão 5.2 registra a decisão e a correção documental, sem novo teste ou
alteração de código/runtime.

### 9.1. D-S2-06 — VPS e workload de referência (revisão 6.1)

**Decisão aprovada por Bill em 2026-11-02; resolve Q-S2-03.** Adotar a VPS
Hostinger KVM 4 dedicada ao Positronic como máquina de referência: **4 vCPUs,
16 GB de RAM, 200 GB NVMe e 16 TB de transferência**, conforme a
[oferta consultada](https://www.hostinger.com/br/servidor-vps/). Usar modelos
por API como hipótese inicial. A meta é qualificar **duas sessões ativas e uma
operação local pesada por vez**, preservando capacidade administrativa,
responsividade e recuperação. Essa meta orienta o ensaio; não comprova capacidade
nem implementa um bloqueio de sessões ou um controle de concorrência.

**Orçamento inicial de memória, sujeito a medição e ajuste:**

| Componente | Orçamento de partida | Carga incluída |
|---|---|---|
| Linux, Docker e serviços operacionais | Cerca de 2 GiB | Administração, logs e monitoramento |
| Core Positronic | Até 3 GiB | Sessões, contexto, streaming, memória e coordenação |
| Conjunto de MCPs ativos | Até 5 GiB no total | Perfis e limites individuais por servidor |
| Trabalho local temporário | Até 2 GiB | Um build, indexação ou processamento adicional |
| Folga | Restante efetivamente disponível | Picos, cache e recuperação |

Esses valores são hipóteses de planejamento, não consumos medidos, reservas
garantidas ou limites finais. Ajustar à RAM efetivamente disponível no Linux,
distinguindo GB anunciados de GiB. Contabilizar cada processo no componente em
que executa: comandos dentro do container do core compartilham seu limite;
MCPs em outros containers têm orçamento próprio. Não contar a mesma memória
como capacidade independente em duas linhas.

**CPU:** priorizar o core durante disputa e controlar trabalhos pesados,
com pesos relativos e tetos onde necessários, sem reservar rigidamente uma CPU.
Pesos não garantem capacidade exclusiva; quotas limitam uso. A
[documentação Docker](https://docs.docker.com/engine/containers/resource_constraints/)
define essa distinção. Buscar inicialmente média prolongada abaixo de cerca de
**40–50% da capacidade total da VPS**, admitindo picos maiores. É um alvo
conservador de qualificação, não um limite fixo já aplicado.

A [política de créditos da Hostinger](https://www.hostinger.com/support/how-cpu-credits-work-on-hostinger-vps/)
consultada apresenta patamar de 60% (equivalente a 2,4 vCPUs no KVM 4) e cerca de
três horas a uso máximo com saldo cheio, mas contém divergências entre fórmulas
e percentuais de redução. Confirmar os parâmetros efetivos da instância antes
de estabelecer garantias. Medir consumo sustentado e comportamento sob redução
de capacidade, além dos picos; builds, browsers e indexação prolongados devem
entrar nesse ensaio.

**Cenários de qualificação:**

| Perfil | Carga | Resultado a observar |
|---|---|---|
| Uso cotidiano | Uma sessão ativa, MCPs habituais e manutenção em background | Consumo normal, incluindo cold start e sessão longa |
| Concorrência | Duas sessões ativas e chamadas MCP simultâneas | Responsividade, latência e crescimento de memória |
| Trabalho intensivo | Sessão interativa durante um build, browser ou indexação | Controle e recuperação durante carga pesada |

Incluir período prolongado para observar créditos de CPU, throttling, latência,
picos de memória/OOM e crescimento de disco. Dimensionar MCPs individualmente
e conferir o total das instâncias efetivas por projetos/conexões, não apenas a
quantidade de servidores instalados. Eventual controle de concorrência deve
atuar sobre trabalhos pesados, preservando administração e recuperação.

Os 200 GB de disco atendem conjuntamente imagens Docker, projetos, dependências,
bancos, journals e backups locais. Medir crescimento e definir retenção de logs,
caches e imagens, preservando dados e versões necessárias para rollback.

**Efeito no plano:** A-011 e S2-AP-X01 passam da escolha do workload à sua
medição, ajuste de perfis/limites, implementação e inspeção efetiva. Registrar os
resultados técnicos neste plano. A aprovação desta referência não fecha os
aceites técnicos nem registra provisionamento, implantação ou mutação de runtime.

### 9.2. Decisões de autorização local e segurança — revisão 6.2

**D-S2-07 / A-007(a),(d) — imagens locais.** Bill aprovou autorização explícita
por image ID completo para imagens que não tenham metadata aprovada no índice.
Essa autorização deve ser registrada separadamente do `capabilities.lock` do
índice e vinculada à identidade integral da imagem; não autoriza automaticamente
outras imagens locais nem altera a separação entre aprovação de metadata e
aquisição. O gestor deve exigir e verificar a autorização em instalação,
atualização e demais caminhos gerenciados de lifecycle. A decisão encerra
Q-S2-01. **Implementada na revisão 6.3 (§11):** schema do registro, persistência
em `$POSITRONIC_HOME/mcp/local-image-authorizations.json` separado do
`capabilities.lock`, validação por image ID canônico `sha256:<64 hex>`, CAS por
revisão, permissão `0600`, falha fechada diante de registro corrompido e
revogação possível mesmo sem a imagem presente no Engine. A identidade é
relida antes das mutações, com CAS, ownership, auditoria e recuperação
preservados; nenhuma imagem existente herda aprovação.

**D-S2-08 / A-005 — remediação do scan.** Bill aprovou atualizar os pins Debian
e npm afetados pelos findings e requalificar a candidata. O scan registrado na
seção 10 reportou 2 Critical e 130 High somados entre Debian e dependências npm
incorporadas; os próximos pins devem ser escolhidos a partir dos advisories e da
compatibilidade do candidato, sem presumir que repuxar o mesmo tag corrige o
artefato. Portar os patches locais afetados, incluindo a integração do SDK MCP,
e repetir build, inventários/SBOMs e scan identificados por versão do scanner,
DB, SHA e image ID. Cada finding remanescente exige triagem por aplicabilidade e
decisão restrita ao CVE/artefato. A decisão encerra Q-S2-02, mas A-005 continua
bloqueando promoção até que correções e requalificação passem. Não há waiver
genérico, VEX, publicação ou promoção aprovada por esta decisão.

Q-S2-01 e Q-S2-02 deixam de ser bloqueios de decisão. Suas linhas históricas na
seção 10.5 apontam para D-S2-07/08; implementação e qualificação permanecem
gates técnicos de A-007 e A-005.

## 10. Execução técnica — revisão 6.0 (2026-11-02)

> Esta seção preserva o registro datado da revisão 6.0. O estado técnico vigente
> — autorização de imagens locais, perfis de recurso e candidata requalificada —
> está na **§11**; os números de scan abaixo são os da candidata
> `32a01b6ca620` e não descrevem a candidata atual.

Bill autorizou executar este plano e apresentar decisões bloqueadoras no chat.
A execução partiu de `4f47de8eca4a5724ee4def493eaf3b4d1eebcb5a`, preservando a
edição documental 5.2 e `.obsidian/` preexistentes. O responsável técnico é o
agente executor, sob as decisões de Bill. Não foram usados subagentes.

**Estado das 11 ações:** seis com aceite técnico local (A-001/002/003/004/006/009)
e cinco parciais (A-005/007/008/010/011). Isso não declara release, implantação,
fechamento de F5/F6/N2, execução do novo workflow no GitHub ou aceite do piloto.
As seções 6–8 e os totais anteriores preservam os snapshots históricos.

### 10.1. Código e contratos executados

- `capabilities-lock.ts`/índice/gestor/CLI: lock derivado determinístico com
  snapshot, hashes de metadata, plataforma e digest OCI; sem env, nomes de
  segredos ou caminhos privados. `index lock` não puxa imagens; `server acquire`
  puxa explicitamente por digest/plataforma. `install-index` inicia desativado.
  Instalação/update/restore/resolução/chamada do caminho OCI exigem identidade
  presente no lock e confirmada pelo Engine. Revogação é rechecável no runtime.
  A política do caminho legado de imagens locais está definida por D-S2-07
  (§9.2) e **implementada na revisão 6.3** (§11): o registro de autorização por
  image ID completo é exigido e revalidado em instalação, atualização, ativação,
  restore, discovery, resolução e chamada, com CAS por revisão e revogação
  possível sem a imagem no Engine.
- Gestor/CLI/HTTP/TUI: `--cap-drop=ALL`,
  `--security-opt=no-new-privileges:true`, rede `none` por padrão e `bridge`
  explícita; `host` rejeitado. Corrigido foco inicial da TUI para localizar
  `source:0` por identidade, removendo índice fixo que dependia da opção host.
- MCP: perfis `requestPolicy.discovery/read/tool/tools.<nome>` com `idleMs` e
  `totalMs`; defaults 30s/120s, 60s/300s e 300s/3600s respectivamente. Prazo
  total tem timer próprio, inclusive paginação; progresso só renova inatividade.
  Exceções por ferramenta e timeout legado são respeitados. As duas superfícies
  de tool, tradicional e Code Mode, compartilham implementação e audit.
- Resources/templates/prompts negociados ficam disponíveis por padrão;
  `permissions` pode restringir URI, uriTemplate e nome. Listagem/acesso
  rechecados com os gates de ativação/escopo. Perfil pode disponibilizar apenas
  resources/prompts sem liberar tools. Cancelamento é cooperativo; falha de
  resposta de tool potencialmente mutante gera resultado `uncertain`, sem retry
  automático ou parada geral do container. Reconciliar estado/idempotência antes
  de repetir. Matriz e limites na [documentação do pacote](../../packages/positronic-mcp-docker/README.md).
- CI: suíte do gestor adicionada; aplicação em quatro shards cobrindo todos os
  arquivos, quatro subprocessos por shard e deadline de processo de 120s.
  Isolamento impede compartilhar env, serviços globais e HOME entre arquivos.
  O workflow usa `contents: read`. Não foram adicionados filtros para ocultar
  falhas ou novos skips.
- Correções reveladas pela suíte: preservação explícita 0700/0600 em cópia de
  gerações de Memory no Bun 1.3.14; JSON do CLI não duplica erro de stream e
  resposta HTTP; cliente de plugin usa a autoridade do listener existente,
  evitando inicializar o plugin de novo em outra árvore de serviços. Nome do
  serviço comercial upstream OpenCode Go preservado. Fixtures corrigidas para
  os contratos de branding/auth/Journal e LocationServiceMap já existentes;
  teste de privacidade não confunde dígitos ocasionais de hashes com contadores
  privados de Dream.
- `verify` corrigido para aceitar uma reversão **exata** ao upstream fixado,
  conferindo bytes/modo contra `git archive`, mesmo que o source-map histórico
  guarde a versão do fork. Arquivos exclusivos do fork mantêm hash histórico ou
  patch obrigatório. Regressão com repositório Git real comprova aceite da
  reversão e rejeição de bytes alterados/remoção. Não houve edição avulsa de hash
  ou desativação de verify. Catálogo regenerado pelo comando suportado.

A [ADR 0053](../../positronic/docs/decisions/0053-trusted-vps-mcp-policy.md)
registra os contratos aprovados; adendos nas famílias afetadas e documentação
regenerada acompanham o delta. `bun run generate` foi executado em
`packages/client`; não produziu diferença em cliente gerado. Nenhuma dependência,
lock, pin Bun ou domínio/identidade Effect foi alterado neste lote.

### 10.2. Revisão das famílias e documentação

A revisão usa o catálogo por SHA, o delta corrente e as regressões pertinentes;
conserva evidências válidas das famílias sem mudança. Não repete uma aprovação
humana por família. O replay foi executado em checkout descartável, sem conflito
ou ajuste manual. F3.8/F5/F6 e N2 receberam referência ao registro corrente,
conservando seus aceites históricos e limites operacionais.

| Famílias | Verificação/reconciliação nesta execução |
|---|---|
| 0031 runtime-composition; 0032 context-extension | Composição sem daemon novo, dependências por localização e callbacks preservados; regressões da aplicação e 97 testes Core. |
| 0033 session-context; 0034 policy-delegation | Gates de sessão/ativação/escopo preservados, deadlines comuns, canários e autenticação cobertos; fixtures ligam LocationServiceMap explicitamente. |
| 0035 dream-memory; 0036 scheduled-dispatch | Cópia privada corrigida; 14 testes de storage/operações passaram. Schedule/Heartbeat mantêm contratos e fixtures existentes, sem mudança de agendamento em produção. |
| 0037 cli-commands; 0038 http-sdk | CLI lock/acquire/install-index/update por digest; schema/handlers de rede/perfis; matriz real Basic/bearer/admin e geração do cliente. |
| 0039 agent-tools; 0040 tui-capabilities | Code Mode compartilha deadline/audit; rede host removida da TUI, foco corrigido e 4 testes do editor passando. |
| 0041 branding; 0042 mcp-skills | Marca do produto nas fixtures, marca comercial upstream preservada; metadados/lock/gates/cancelamento e hardening verificados. |
| 0043 core-boundary | Fachada/adapters preservam fábricas/tags e lock; regressões 1+1+9 verdes, typecheck de 22 pacotes. |
| 0044 build-support; 0045 documentation-assets | Wrapper canônico, packaging/ELF/metafile, verify/replay, runner CI e documentos operacionais conferidos; 18 regressões do fork. |

A-009 recuperou 21 documentos de suporte do mesmo commit histórico autorizado
`d63d22c515ca4527c25115841981fd2a87d3db8c`: runbooks de Journal/native/OCI,
referências/research, relatórios datados e documentos TUI diretamente referidos.
Relatórios conservam bytes/datas de origem; cinco documentos operacionais
receberam aviso histórico e link ao procedimento atual. Corrigidos caminhos nos
READMEs de Skills/Projects e licença. A checagem dos seis documentos vivos
`TEST-GUIDE.md`, `positronic/AGENTS.md`, `positronic/README.md`, `build-origin.md`,
`capabilities/skills.md` e README de Projects encontrou **zero destinos locais
inexistentes**. Isso não converte relatórios históricos em evidência do artefato
novo nem exige restaurar todo o acervo documental apagado.

### 10.3. Evidências e identidade do artefato

Candidata de qualificação criada em checkout isolado limpo; o commit da fixture
não é commit/push no checkout principal nem aprovação adicional do owner:

| Campo | Identidade / resultado |
|---|---|
| Fonte candidata | `32a01b6ca620f937ae093606acfeaaacf3c966cb`, baseada em `4f47de8eca4a5724ee4def493eaf3b4d1eebcb5a` mais o delta autorizado; checkout `/tmp/positronic-stage2-candidate-p73g5g1r`. |
| Versão / plataforma / Bun | `0.1.0-dev.32a01b6ca620`, `linux/amd64`, Bun `1.3.14`. Pin nativo `1.4.2` preservado; não houve build/instalação nativa. |
| Source tree | `c7076d9080e3899b0577cd958e71497d7ec5ed50aff0174393ff01269f626d23`. |
| Catálogo do build | SHA-256 `f39cd7c3c08c553acdc656c0674bb790c545400fd7a7fcd65d5aeb189a45ea0b`. |
| Image ID / tag local | `sha256:f97f79b8118e0469632c5019ddd3e31f7a7faf231ed6268df2aafdb1ce93f352`; `positronic:dev-32a01b6ca620`. Sem publicação/RepoDigest de distribuição. |
| Fluxo | `python3 positronic/scripts/positronic-docker-build.py --output /tmp/positronic-stage2-oci-32a01b6ca620`, sem `--allow-dirty` e sem bypass; verify, packaging/ELF/native audit e smoke do binário passaram. |
| Bundle de evidência | `/tmp/positronic-stage2-oci-32a01b6ca620/`: build-record, inspect, image tar, metafile, scans, SBOMs, smoke e `evidence-sha256.json`. Patch da fonte: `/tmp/positronic-stage2-source.patch`. |

Após o build, a ferramenta de inventário/SBOM, a permissão somente-leitura do
workflow e a documentação receberam delta;
não mudou o código de produto incorporado no executável. A imagem e seus scans
continuam ligados somente ao candidato acima; não são resultado de um commit
futuro em `main`. Os arquivos em `/tmp` são evidência local, não distribuição
publicada nem retenção externa garantida.

| Check | Resultado e limite |
|---|---|
| Aplicação ampla | 300 arquivos existentes executados isoladamente com Bun 1.3.14: 3845 pass, 15 fail, 22 skip no primeiro passe, agrupados em 13 arquivos falhos. Esses 13 foram corrigidos e revalidados por testes pertinentes; três arquivos novos acrescentam políticas/cancelamento/transporte/matriz HTTP. Os skips já existiam; não foram criados para a remediação. Não se apresenta o primeiro passe como suíte verde. |
| Regressões após correções | 57 testes em 6 arquivos (attention/Journal CLI/permissões/plugin/Dream/UI); help 1; erro JSON 1; plugin/listener 1; retry/snapshot 61; Skill 2; Task 22; Memory 14. Todos passaram. Resultados reutilizados dos arquivos inalterados, sem novo passe integral redundante. |
| MCP | 62/62 no gestor/índice/execution; 85 testes MCP/Code Mode passaram no lote de 86, cuja falha de fixture HTTP foi corrigida e passou separadamente (1/1, 24 asserts). Testes novos incluem timer total com progresso e cancelamento com SDK real. |
| Transportes e Docker | stdio, Streamable HTTP e SSE: 3/3 com cancelamento entregue e conexão reutilizada. Smoke do gestor em Docker com imagem sintética: handshake/cancelamento/reuso; CapDrop ALL, NNP, network none, Init true, `recovery: []`; imagem/container/HOME sintéticos removidos. Isso não qualifica a semântica dos MCPs de produção. |
| OCI | 20/20 checks do smoke canônico: versão/labels/UID, saúde autenticada, seed/arquivos, scaffold/Git/PTY, assets/skills/config, limites de erro, mappings sintéticos, stop/recriação, SQLite e probe. Sem inferência paga. |
| Arquitetura | verify verde, 26 patches; replay sem conflitos/ajustes manuais; 18/18 regressões do fork; Core 97/97; fachada/runtime/platform 1/1/9; TUI editor 4/4. |
| Tipos/docs | 22/22 typechecks (12 resultados equivalentes reutilizados por cache); geração/check de capabilities; cliente gerado sem delta. Inventário SBOM executado contra o metafile real e lock do build; lock divergente recusado sem sobrescrever evidência. |

### 10.4. Segurança e recursos — resultados que impedem promoção

Trivy `0.76.1`, DB atualizada `2026-11-02T19:15:11.074748541Z`, download
`2026-11-02T22:58:04.518556177Z`, próximo update `2026-11-03T19:15:11.074748061Z`.
Scanner sobre tar local, **sem montar socket Docker**; todas as severidades.

| Escopo | Critical | High | Medium | Low | Unknown |
|---|---:|---:|---:|---:|---:|
| Debian da imagem (114 pacotes) | 1 | 95 | 138 | 137 | 15 |
| npm efetivamente incorporado (506 componentes) | 1 | 35 | 27 | 9 | 0 |

São ocorrências por pacote/versão, não CVEs únicos. O scan de imagem não reconhece
as bibliotecas JavaScript dentro do executável Bun e reportou zero arquivos de
linguagem; isso **não** foi tratado como zero vulnerabilidades npm. O SBOM da
aplicação foi derivado do metafile extraído da imagem, com cada versão resolvida
exatamente no `bun.lock` do build (hash conferido), e escaneado separadamente.
`build-dependency-inventory.json` cobre 3184 entradas npm do lock, inclusive as
não incorporadas; não é prova de que todas estejam no runtime. Código interno,
componentes embutidos no próprio Bun e alcance de cada finding exigem triagem;
o SBOM não substitui análise de aplicabilidade.

- Critical Debian: `CVE-2026-111497`, `libbrotli1 1.1.0-2+b7`; correção indicada
  `1.1.0-2+deb13u1`, confirmada no
  [Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2026-111497).
- Critical npm: `CVE-2026-59873`, `tar 7.5.15`; scanner indica `7.5.19` para esse
  CVE, e `7.5.21` para cobrir também os outros High observados nesse pacote.
- Entre os High npm, o SDK MCP `1.29.0` exige correções indicadas até `1.32.0`;
  seu patch local precisa ser portado e os transportes requalificados. Outros
  pacotes incluem brace-expansion, browserslist, fast-uri, fastify, find-my-way,
  ip-address, js-yaml e pacote. Inventário/IDs/versões estão nos scans anexos ao
  bundle local; não foi aplicado um override genérico nem removido finding.

**A-005 não está encerrada.** Não há VEX, waiver genérico, troca de base/pin,
assinatura, release ou promoção autorizada por este resultado. D-S2-08 (§9.2)
define atualizar pins e fazer triagem restrita dos achados remanescentes; a
execução e requalificação continuam pendentes.

A medição de recurso capturou duas amostras úteis durante parte do smoke:
343,4/341,1 MiB, CPU 99,04%/10,17%, 16 processos; a amostra de container parado
não entra no sizing. É um baseline sintético sem inferência e sem workload MCP
real, não um percentil de produção. O Compose não recebeu CPU/memória inventados
com base nessas duas amostras. Posteriormente, D-S2-06 (§9.1, revisão 6.1)
resolveu Q-S2-03 e definiu a carga a medir/qualificar.

### 10.5. Decisões pendentes apresentadas no chat

| ID | Dúvida que bloqueia | Sugestão técnica | Efeito enquanto não houver resposta |
|---|---|---|---|
| Q-S2-01 — resolvida na revisão 6.2 | Como autorizar imagens locais que não possuem metadata aprovada no índice? | **D-S2-07 (§9.2) aprovada:** autorização local explícita por image ID completo, registrada separadamente do lock do índice. | Escolha de política encerrada. Implementar registro, validação e consumo da autorização nos caminhos de instalação/atualização do gestor, como parte de A-007; não presumir autorização de imagens existentes. |
| Q-S2-02 — resolvida na revisão 6.2 | Quais novos pins adotar para corrigir os findings de Debian/npm e como tratar os remanescentes? R-08 exige pin aprovado. | **D-S2-08 (§9.2) aprovada:** atualizar pins Debian/npm, portar patches afetados e requalificar com triagem dos findings restantes por artefato. | Escolha da estratégia encerrada. Candidata vulnerável continua sem promoção até atualização, scan/SBOM identificados e requalificação em A-005. |
| Q-S2-03 — resolvida na revisão 6.1 | Qual concorrência/workload inicial deve fundamentar CPU e memória do Compose? | **D-S2-06 (§9.1) aprovada:** KVM 4 dedicado (4 vCPUs, 16 GB RAM, 200 GB NVMe, 16 TB de transferência), modelos por API, meta de duas sessões ativas e uma operação local pesada por vez; orçamento inicial e três perfis de qualificação definidos. | Escolha de máquina/workload encerrada. Medições, ajuste e aplicação dos limites continuam pendentes em A-011/S2-AP-X01; valores de partida não são sizing comprovado. |
| Q-S2-04 — **pendente na revisão 6.3** | Como corrigir `glob` e `minimatch` nos 13 findings npm remanescentes, dado que o Bun 1.3.14 só aplica `overrides` global e não há backport na major corrente? | **Três opções registradas na §11.3:** (A) subir para `glob 14`/`minimatch 11` com patch local de `babel-plugin-module-resolver` e retrabalho dos consumidores build-only; (B) manter as versões e registrar decisão de aplicabilidade por CVE/artefato; (C) corrigir os cinco artefatos sem consumidor quebrado e triar `glob`/`minimatch`. | Decisão de pins em aberto. A-005 continua bloqueando promoção; os 13 findings npm e os 286 Debian permanecem registrados, sem waiver genérico, VEX ou promoção. |

O envio do código e a execução dos checks no GitHub permanecem pendentes em
A-010. Não houve commit/push no checkout principal nem alteração remota de
proteções. A-008/S2-AP-X01 ainda precisam de qualificação/reconciliação operacional
após resolver segurança e política; nenhuma HOME, serviço nativo, segredo ou
container de produção foi alterado. O core OCI conserva seu contrato sem
CLI/socket Docker; o smoke do gestor foi executado no host com HOME sintética.
O índice real não recebeu entrada/promoção. Docker Hub segue fora desta fase.

**Fechamento documental da revisão 6.0:** o coordenador S2-AP (§3/§7) e a seção 9
do diagnóstico da IaC receberam resumo e referência a este registro, preservando
as linhas dos outros projetos e o baseline histórico. Checks finais: verify e
capability docs verdes, 18 regressões do fork verdes e YAML/matriz CI válidos;
`git diff --check` passou nos arquivos fonte/documentação, excluindo patches
gerados que preservam whitespace do formato diff. Consultas de cleanup não
encontraram containers das duas fixtures Docker. Naquele momento não houve
commit/push no checkout principal nem na IaC; o snapshot Git de qualificação
permanecia isolado. O estado vigente de push e artefato é o da §11.4.

## 11. Execução técnica — revisão 6.3 (2026-11-03)

Esta revisão implementa D-S2-07 (A-007(a),(d)) e D-S2-06 (A-011), aplica
parcialmente D-S2-08 (A-005) e requalifica a candidata OCI. O responsável
técnico é o agente executor, sob as decisões de Bill. Não houve publicação,
promoção, instalação nativa, mutação de HOME ou de container de produção, e
nenhum serviço remoto foi reiniciado.

### 11.1. Implementação

- **D-S2-07 — autorização de imagens locais.** `packages/positronic-mcp-docker/src/local-image-authorization.ts`
  define o registro (versão de schema, revisão e lista de image IDs canônicos
  `sha256:<64 hex>`). `managed.ts` persiste em
  `$POSITRONIC_HOME/mcp/local-image-authorizations.json`, separado do
  `capabilities.lock` do índice, com CAS por revisão, permissão `0600` e falha
  fechada diante de registro corrompido. Instalação, atualização, ativação,
  restore, discovery, resolução e chamada revalidam a autorização; a revogação
  funciona mesmo sem a imagem presente no Engine e bloqueia usos posteriores
  sem derrubar requisições em voo. Nenhuma imagem existente herda aprovação.
- **D-S2-06 — perfis de recurso por container.** `packages/positronic-mcp-docker/src/container-resources.ts`
  define `memoryMiB`, `cpus`, `cpuShares`, `pidsLimit` e `readOnly`, convertidos
  em argumentos Docker idênticos em runtime e em discovery. Perfil omitido
  preserva o salvo e `{}` o limpa; o perfil atravessa setup, transições de
  escopo e backups. O Compose registra o ponto de partida de KVM 4
  (`mem_limit: 5g`, `mem_reservation: 2g`, `memswap_limit: 5g`,
  `cpu_shares: 1024`), ainda sem validação sob carga real.
- **D-S2-08 (parcial) — pins auditados.** SDK MCP `1.32.1` e pacote `pacote`
  `21.5.1`, ambos com patches locais portados e renomeados no catálogo; snapshot
  Debian única e versionada (`20261102T000000Z`) lida pelo build, com pacotes
  herdados atualizados nos dois estágios. Bun OCI `1.3.14`, Bun nativo `1.4.2` e
  Effect permanecem fixados. Catálogo do fork regenerado pelo fluxo suportado.

### 11.2. Candidata requalificada e evidências

| Campo | Identidade / resultado |
|---|---|
| Commit de implementação | `31576d763dbbfa9acd7cc878833aedf4ba3c8b63` (`feat(mcp): authorize local images and bound container resources`), sobre `b8f1d34c4ef7fd2356cb934970dd67f28130e7f1`. |
| Fonte candidata | `31576d763dbbfa9acd7cc878833aedf4ba3c8b63`; worktree limpo (`dirty: false`) no build canônico. |
| Versão / plataforma / Bun | `0.1.0-dev.31576d763dbb`, `linux/amd64`, Bun `1.3.14`. Pin nativo `1.4.2` preservado; não houve build/instalação nativa. |
| Source tree | `cd8e65f62a09928764c51be489590403c2ea6e2ad8c07a184b4909d0cbf3c172`. |
| Catálogo do build | SHA-256 `4989f6bb27c971ee3f16cb8ea4c1189618647756bf332ce9c47c5fffd32197f1`. |
| Image ID / tag local | `sha256:132758eee31d328e12998c4471808b32c80b80365ac3a0a1efc410b39e1ebf68`; `positronic:dev-31576d763dbb`. Sem publicação/RepoDigest de distribuição. |
| Snapshot Debian | `20261102T000000Z` (Debian 13.7), aplicada nos estágios build e runtime. |
| Bundle de evidência | `/home/bill/positronic-evidence/oci-31576d763dbb/`: `build-record.json`, `build.log`, `driver.log`, `image-inspect.json`, `image.tar`, `metafile.json`, `application-sbom.cdx.json`, `application-trivy.json`, `build-dependency-inventory.json`, `trivy.json`, `sbom.cdx.json`, `smoke/smoke.json` e `smoke.log`. **Lacuna:** o bundle não contém `evidence-sha256.json`, presente no da revisão 6.0; deve ser gerado antes de qualquer promoção. |
| Smoke | 20/20 checks do smoke canônico, incluindo runtime read-only, UID 10001, `cap-drop=ALL`, rede `none`, HOME sintética, autenticação, seed, scaffold, Git, PTY, skills, comandos, SQLite, recuperação e ausência de escrita fora da HOME. |

### 11.3. Segurança — resultado do scan da candidata requalificada

Trivy `0.76.1`, DB v2 baixada em `2026-11-03T00:45:14Z` (próximo update
`2026-11-03T19:15:11Z`), todas as severidades, scanner sobre tar local **sem
montar socket Docker**.

| Escopo | Critical | High | Medium | Low | Unknown | Total |
|---|---:|---:|---:|---:|---:|---:|
| Debian da imagem (114 pacotes, debian 13.7) | 0 | 51 | 98 | 125 | 12 | 286 |
| npm efetivamente incorporado (508 componentes) | 0 | 0 | 6 | 7 | 0 | 13 |

Comparação com a candidata da revisão 6.0 (`32a01b6ca620`): o Critical Debian
`CVE-2026-111497` (`libbrotli1`) e o Critical npm `CVE-2026-59873` (`tar 7.5.15`)
foram eliminados pela snapshot Debian de 2026-11-02 e pelos pins do SDK MCP
`1.32.1` e do `pacote 21.5.1` com patches portados; os High npm caíram de 35
para 0. São ocorrências por pacote/versão, não CVEs únicos.

**Debian — triagem por origem.** Dos 286 findings, **285 permanecem `open` no
Debian Security Tracker para o Trixie**, ou seja, não existe correção upstream
publicada; a versão instalada é a mais recente disponível na snapshot. Um único
finding LOW (`CVE-2011-3389`, `libgnutls30t64`) aparece como resolvido por
mapeamento de pacote-fonte para `bouncycastle`, sem relação com o runtime. Não
há pin Debian aplicável a 285 dos 286 findings; a decisão por artefato fica
registrada aqui e na evidência local.

**npm — findings remanescentes (13 ocorrências, 7 CVEs, 7 artefatos).** Todos
aparecem entre os inputs do metafile do bundle, ou seja, **incorporados no
executável**, e não são classificáveis como build-only sem decisão de
aplicabilidade por CVE/artefato:

| Sev | CVE | Artefato | Versão | Correção indicada |
|---|---|---|---|---|
| LOW | CVE-2026-8769 | `@ai-sdk/provider-utils` | 4.0.21 / 4.0.23 / 4.0.27 / 4.0.32 | 4.0.33+ |
| LOW | CVE-2026-49356 | `@babel/core` | 7.28.0 | 7.29.6 |
| MEDIUM | CVE-2026-54285 | `@opentelemetry/core` | 2.6.1 | 2.8.0 |
| LOW | CVE-2026-24001 | `diff` | 8.0.2 | 8.0.3+ |
| MEDIUM | CVE-2026-118773 | `glob` | 13.0.5 / 9.3.5 | 14.0.2+ |
| MEDIUM | CVE-2026-118764 | `minimatch` | 10.2.5 / 8.0.7 | 11.0.1+ |
| MEDIUM + LOW | CVE-2026-104844 / CVE-2026-9358 | `postcss-selector-parser` | 7.1.1 | 7.1.6 |

O `build-dependency-inventory.json` cobre 3189 entradas npm do lock, inclusive
as não incorporadas; não é prova de que todas estejam no runtime.

**Restrição técnica apurada para a remediação restante.** Verificada com o Bun
canônico `1.3.14`: (i) `overrides` **global** é aplicado, mas `overrides`
aninhado por dependente é ignorado (`warn: Bun currently does not support nested
"overrides"`), e nem `resolutions` nem chaves por versão
(`"minimatch@10.2.5"`) têm efeito; (ii) a correção de `CVE-2026-118773` só
existe na linha `glob 14.x` — `13.0.6` não a contém — e a de `CVE-2026-118764`
só na linha `minimatch 11.x` — `10.2.6` não a contém, sem backport na major
corrente; (iii) `glob 14` removeu o export default (`default` indefinido,
`__esModule: true`), o que quebra `babel-plugin-module-resolver` 5.0.2/5.0.3,
que consome `glob.default.hasMagic`/`glob.default.sync`; (iv) `minimatch 11` não
é mais chamável, e `dir-compare` e `filelist` obtêm `undefined` via
`__importDefault(require("minimatch"))`; (v) `glob 13` referencia `makeRe` e
`.AST` do `minimatch`, removidos na linha 11, logo `glob 13` com `minimatch 11`
é incompatível — o par coerente é `glob 14` com `minimatch 11`. Consequência
prática: um override global alcança também consumidores build-only
(`@electron/asar`, `rimraf@2`, `dir-compare`, `filelist`, `editorconfig`,
`@npmcli/*`), e não apenas as cópias alcançadas no runtime.

**Q-S2-04 — decisão pendente (A-005).** Como aplicar a correção de `glob` e
`minimatch` dado que o Bun 1.3.14 só permite override global: (A) subir para
`glob 14` / `minimatch 11` com patch local de `babel-plugin-module-resolver` e
retrabalhar os consumidores build-only; (B) manter as versões atuais e registrar
decisão de aplicabilidade por CVE/artefato; (C) corrigir os cinco artefatos
sem consumidor quebrado (`@ai-sdk/provider-utils`, `@babel/core`,
`@opentelemetry/core`, `diff`, `postcss-selector-parser`) e triar
`glob`/`minimatch`. **A-005 permanece bloqueando promoção** até a decisão e a
requalificação; não há waiver genérico, VEX, publicação ou promoção aprovada.

### 11.4. Estado das 11 ações e pendências

Seis ações com aceite técnico local (A-001/002/003/004/006/009) e cinco
parciais (A-005/007/008/010/011). Nesta revisão, A-007 ganhou a autorização
por image ID, A-011 ganhou os perfis de recurso e A-005 eliminou os Critical e
os High npm, sem fechar a ação. Continuam pendentes: a decisão de pins de
Q-S2-04 e a requalificação correspondente (A-005), a qualificação dos perfis de
recurso com workload real de KVM 4 (A-011), a execução das suítes no GitHub e
os checks protegidos (A-010), a promoção com operação em janela autorizada
(A-008) e a reconciliação operacional dos MCPs (S2-AP-X01).

O `main` local contém dois commits à frente de `origin/main`
(`b8f1d34c4e` e `31576d763d`); **não houve push**, publicação, promoção,
instalação nativa ou alteração de proteção remota. O índice real não recebeu
entrada nem promoção; Docker Hub segue fora desta fase.
