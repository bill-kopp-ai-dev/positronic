# Stage-2 — Remediação do agente Positronic

> A operação local nativo→Docker e sua prova após reboot são registradas no
> [plano de migração de 2026-11-04](.././2026-11-04-native-to-docker-migration-plan.md).
> Este plano Stage-2 continua sendo o registro de remediação/qualificação de
> código e imagens; o registro de migração não reabre nem duplica seus gates.
> A revisão de 2026-11-05 também reconcilia os estados operacionais locais e os
> nomes/identidades das imagens com o corte Docker concluído (§36).

**Data / revisão:** 2026-10-27 / 1.0; revisado em 2026-11-02 / 2.0; revisado em
2026-11-02 / 3.0; processo simplificado em 2026-11-02 / 3.1; auditoria contra
o checkout atual em 2026-11-02 / 4.0; decisões registradas em 2026-11-02 / 5.0;
modelo de confiança de A-007(a) registrado em 2026-11-02 / 5.1; política de
métodos e deadlines de A-007(c) registrada em 2026-11-02 / 5.2; execução técnica
em 2026-11-02 / 6.0 (resultados e pendências na seção 10); referência de VPS e
workload aprovada em 2026-11-02 / 6.1 (§9.1, D-S2-06); decisões sobre imagens
locais e remediação de findings aprovadas em 2026-11-02 / **6.2** (§9.2,
D-S2-07/08); execução de D-S2-07/D-S2-06 e requalificação da candidata em
2026-11-03 / 6.3 (§11); revisão documental contra código e evidências locais
em 2026-11-03 / 6.4 (§12); remediação npm, ajustes de CI e qualificação
local em 2026-11-03 / 6.5 (§13), com execução pausada por Bill; retomada em
2026-11-03 / 6.6 (§14), com triagem de aplicabilidade e qualificação MCP;
estratégia de CI remoto e exceção de proteção de branch alinhadas ao Percival em
2026-11-03 / 6.7 (§14.4); fluxo de triagem e decisões de risco de A-005
esclarecidos em 2026-11-03 / 6.8 (§14.1); escopo VPS/KVM 4 revisto e
credenciais/teste AgentMail registrados em 2026-11-03 / 6.9 (§14.5); execução
local, correções do CI, imagens MCP e novo build de trabalho em
2026-11-03 / 6.10 (§15); CI remoto validado no SHA enviado e A-010 concluída em
2026-11-03 / 6.11 (§16); triagem técnica prioritária de A-005 retomada em
2026-11-03 / 6.12 (§17); execução de decisões Bill e remediações A-005 em 2026-11-03 / 6.15 (§§19.2–20); backport GNU tar e requalificação A-005 em 2026-11-03 / 6.16 (§§19.2–20); revisão contra o HEAD atual em 2026-11-04 / 6.17 (§21); build limpo e qualificação A-005 do HEAD em 2026-11-04 / 6.18 (§22); disposições finais e fechamento A-005 em 2026-11-04 / 6.19 (§23); consulta ao CI remoto em 2026-11-04 / 6.20 (§24); execução A-007 em 2026-11-04 / 6.21 (§25); revisão contra o HEAD atual em 2026-11-04 / **6.22** (§26); reconciliação do código, da instalação Docker e da limpeza de imagens em 2026-11-05 / **6.23** (§36).

Reconciliação documental em 2026-11-08 / **6.24** (§6); encerramento do plano por decisão de Bill em 2026-11-08 / **6.25** (§38).

**ID / estado:** S2-AP / **concluído e arquivado em 2026-11-08**, por instrução de Bill. A revisão 6.25 (§38) define o estado final; as revisões anteriores preservam seus snapshots. A revisão 2.0 reconciliou o plano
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
por image ID e os limites de recurso estão implementados. **Na revisão 6.5,
os 13 findings npm foram eliminados; permanecem 286 ocorrências Debian abertas,
sem versão corrigida indicada, e a qualificação de sizing.** O Notes real foi
exercitado somente em container descartável com vault sintético naquela revisão.
**A revisão 6.6 amplia o ensaio aos seis MCPs em fixtures isoladas:** Notes,
Weather e OSM preservaram a conexão em cinco interrupções cada; Khan Calendar
e Deep Research falharam no reuso após cancelamento, e AgentMail não inicia sem
credenciais. A triagem Debian distingue 31 ocorrências por componente ausente,
2 por arquitetura diferente, 36 com pré-condições privilegiadas bloqueadas no
perfil verificado e 217 ainda sem conclusão de aplicabilidade/risco. Não houve
deploy, publicação nem mutação dos MCPs de produção.
**Saldo registrado na revisão 6.10 (§15):** Calendar/Research corrigidos em imagens
locais de qualificação; continuidade 25/25 em cada um; AgentMail autenticado e
um único email de teste aceito pela API. Research também qualificado com
worker real e upstream sintético, incluindo cancelamento, timeout e prazo total.
Novo build de trabalho `4073b4c79281`, com 20 checks OCI e scan identificado;
zero findings npm, 286 Debian. O CI do HEAD observado na revisão 6.10 falhou;
as correções locais aguardavam execução remota no SHA que as incorporasse. Na
revisão 6.11 (§16), o CI do commit enviado passou integralmente. A revisão 6.12
(§17) confirmou nas fontes primárias as pré-condições e versões afetadas dos
sete IDs High prioritários, e cruzou a condição do CVE de FTS5 com o schema e
as consultas reais do produto. Isso melhora o estado das provas, mas não fecha
nenhuma ocorrência: faltam excluir ou provar caminhos de chamada em vários
consumidores, e as demais ocorrências seguem em triagem. O plano permanece
parcial.

**Checkout executor:** `/home/bill/Projects/alternative-positronic`.
**HEAD da execução registrada na revisão 3.0:**
`595b631f90b39a72f158630e0f647014fd1c6703` (base); commit de implementação
`110628084a` (registrado na seção 6). **HEAD auditado nas revisões 4.0/5.0:**
`4f47de8eca4a5724ee4def493eaf3b4d1eebcb5a`. **HEAD da revisão 6.3:**
`31576d763dbbfa9acd7cc878833aedf4ba3c8b63`.
**HEAD auditado na revisão 6.4:** `a8e50fbf34eb7eee591540e2d815530562e18b39`;
worktree limpo antes desta edição. Desde a candidata 6.3, somente este plano
recebeu alterações naquele snapshot. **Execução 6.5:** base `a8e50fbf34`,
código/lock/catálogo alterados; candidata construída no snapshot isolado limpo
`41a3974d698ddf648d16c54c483a0b3f5a16d4c3` (§13). Esse SHA identifica
a fonte da imagem, não um commit previamente existente em `main`. Bill
solicitou registrar as alterações deste lote em um commit e pausar a execução;
push não foi solicitado.
**Retomada 6.6:** `HEAD = 007b0ac2625f5640601e0412e9ada1488a47b90b`, worktree
inicial limpo. A instrução de Bill para seguir o plano revoga a pausa para este
escopo. A candidata OCI 6.5 permanece inalterada; não houve novo build nem push.
**Execução 6.10:** base `a9f2ab1fbbb3983689d8b290a7048eececedebb1`, com este
plano já modificado no início. A instrução atual de Bill autoriza retomar o
backlog local, preservando §14.5. O novo build é de trabalho, com delta e
source-tree registrados; não equivale a uma release de fonte limpa (§15.3).
**Responsável / autoridade:** Bill Kopp (`bill.kopp.dev@gmail.com`), unico owner
das aplicacoes e da IaC, unico colaborador humano, decisor e signatario da
Positronic Bean Labs. Website: `labs.positronicbean.com`, em desenvolvimento.
Agentes prestam apoio tecnico nos lotes autorizados, sem aprovadores adicionais.

### Diretriz vigente — processo enxuto (revisao 3.1)

Aplica-se R-LEAN da revisao 2.4 do
[coordenador](../../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md)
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
está consolidado em §3/§14 (revisão 6.6); §§10–13 conservam as execuções e
identidades de suas candidatas, sem transferir evidências entre artefatos.

## 1. Objetivo e fontes

Tratar os 11 achados da **seção 6** do
[relatório Positronic](../../../../positronic-bean-IaC/docs/reports/2026-10-27-alternative-positronic-iac-readiness-report.md#6-achados-issues-e-inconsistências),
com as ações/aceites das seções 7 e 9: 11 ações (2 P0, 2 P1, 7 P2).
Baseline do diagnóstico e HEAD na emissão: `e869d8d185515937efad0388f1f03a3d1fba7142`;
há exclusões documentais preexistentes em `positronic/docs`, inclusive planos/ADRs.
O destino deste novo plano é `docs/plans/`, conforme solicitação do operador;
as referências F5.0/F6.0 são históricas, a reconciliar antes da execução.

[Coordenador stage-2](../../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md)
— retorno S2-AP, seções 3 e 7. Consultar também a
[consolidação](../../../../positronic-bean-IaC/docs/reports/2026-10-26-stage-1-consolidated-readiness-report.md)
e [D-01..D-06](../../../../positronic-bean-IaC/docs/decisions/2026-10-27-iac-stage-1-scope-and-pilot-decisions.md).

Emissão inicial documental; execução local parcial registrada na seção 6.
Preservar `opencode serve` como autoridade, catálogo auditado por SHA,
CAS privado e fronteiras de packages. Não ampliar multi-tenancy: **D-02** aceita
operadores cooperantes, sem isolamento entre tokens da instalação. **D-03** mantém
F-001 P0 aberto até revisão técnica do delta e build canônico; imagem diagnóstica
não serve como candidata. A revisão técnica cabe ao agente conforme R-LEAN, sem
aceite pessoal duplicado. Nenhum aceite nativo/F5/F6 é reaberto ou fechado
automaticamente.

### 1.1. Reconciliação com a execução do Percival (2026-11-02)

A tabela foi atualizada contra o código na revisão 6.4. O contexto externo
continua datado das revisões 2.0–5.2; não houve nova auditoria do Percival ou
do índice real. Evidências de execução estão em §§10/11; pendências em §12.

O Percival (`/home/bill/Projects/nanobot`) executou o Stage-2 e **fixou decisões
e padrões de implementação** que este plano deve absorver. Eles são **contratos
externos e decisões de política**; a arquitetura interna do Percival **não** é
modelo a copiar, conforme já registrava a seção 5.1.

| Decisão/padrão do Percival | Origem | Situação no Positronic (verificada nesta revisão) |
|---|---|---|
| `server.json` externo + `pblabs.app.yaml` operacional versionada; destino `pblabs-mcp-index`; **Docker MCP Catalog fora** | `R-06`, C03 aprovado por Bill em 2026-10-29 (SHA IaC `bf9c2520`) | **Implementado na revisão 3.0 (substituição integral, não auxiliar).** O `adapter.ts` que consultava `docker mcp catalog list/show/pull` foi removido, junto de `projection.ts` e `store.ts`. O cliente novo (`packages/positronic-mcp-docker/src/pblabs-index.ts`) lê um checkout local byte-pinado do índice PBLabs, pelo contrato `POSITRONIC_MCP_INDEX_ROOT` / `POSITRONIC_MCP_INDEX_SHA256`, valida `pblabs.app.yaml` contra o schema `0.2` e `server.json` contra o schema externo `2025-12-11`, e **não busca URLs nem invoca Docker**. Decisão registrada na [ADR 0052](../../../positronic/docs/decisions/0052-pblabs-mcp-index-as-metadata-source.md). Política de autorização e lock/aquisição já implementados (§§10/11); promoção ainda depende de segurança e qualificação operacional. Não exige supervisor separado. |
| Fronteira Docker do Percival: só o executor tem acesso ao Engine | ADR C02 do Percival; escopo Positronic definido por D-S2-04 (§9) | **Implementado no caminho gerenciado (§§10–12):** gestor in-process com política de identidade, hardening, auditoria e recuperação. A VPS dedicada permanece ambiente de confiança do agente; supervisor separado é opcional. Qualificação e reconciliação dos MCPs reais continuam pendentes; a política não impede administração direta no host. |
| `mounts` efetivo por perfil; default amplo só no broker Percival (`R-10`) | `R-10`, C03 | **Alinhado ao contrato próprio:** mounts explícitos; rede `none` por padrão nas superfícies de configuração, `bridge` explícita e `host` rejeitado no schema e no comando Docker. Perfis de recurso opcionais aplicados em runtime e discovery. Ver `schema.ts`, `managed.ts` e `container-resources.ts`. |
| Métodos/deadlines/cancelamento (`R-09`) | `R-09`, C03; D-S2-05 (§9) | **Implementado e qualificado com fixtures (§10):** perfis discovery/read/tool e por ferramenta, timer total independente, permissões e gates de resources/templates/prompts, cancelamento cooperativo e resultado incerto. SDK atual `1.32.1`. Testes cobrem cancelamento/reuso de tools em stdio, Streamable HTTP e SSE; isso não equivale à matriz completa por método em cada MCP real. |
| Segredos por referência de arquivo (`*_FILE`), caminho só na configuração privada; o gestor não lê o conteúdo | ADR 0004-quater (accepted por Bill em 2026-10-31) | **Implementado** (`packages/positronic-mcp-docker/src/managed.ts`, commit `595b631f90`): `--secret-file NAME=/caminho`, mount somente-leitura em `/app/.secrets/<nome>`, `<NAME>_FILE` derivado, recusa de symlink/arquivo não regular. `env` literal é rejeitado quando há o mapping. **Divergência de forma:** o ADR do Positronic usa `/app/.secrets/<nome>`; o perfil ativo do Deep Research monta `/app/.env` — convenção herdada de outro produto. |
| Evidência: `capabilities.lock` derivado, sem segredos; aquisição com digest exato e política separada do catálogo | `docs/mcp-manager-contract.md`; D-S2-01/07 | **Implementado (§§10/11):** `capabilities-lock.ts`, `PblabsIndex.lock()` e `ManagedServers.acquire()` separam metadata de aquisição por digest/plataforma. `checkImage()` exige autorização e confere identidade no Engine. `local-image` usa image ID completo autorizado em registro separado; não exige RepoDigest fictício. Falta qualificação operacional com os alvos reais. |
| Owner único: Bill decide; escopo por produto; sem transferência de arquitetura | `R-12` | Coerente. A-007 deve decidir **neste** produto, sem herdar o desenho do broker Percival. |

**Enquadramento vigente de A-007:** índice, política de identidade OCI/local,
lock, hardening, perfis de tempo e permissões estão implementados. A ação
permanece parcial pela qualificação dos MCPs reais e sua reconciliação
operacional, incluindo limitações por método/transporte. Separar supervisor
não é gate; a restauração do corpus de A-001 também já foi executada.

**Correções de leitura das revisões 2.0–4.0 (histórico).** Cinco afirmações da primeira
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
    `positronic/docs/reports/build-origin.md`. Verificação de integridade byte a byte
    contra o commit de origem: **120 de 121 idênticos**, 1 modificado
    (`positronic/docs/decisions/README.md`, índice de ADRs) e 0 ausentes; a
    segunda divergência é `positronic/docs/reports/build-origin.md`, corrigida apenas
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
    Na revisão 3.0, a revisão técnica do **delta** ainda estava pendente.
    Foi concluída na revisão 6.0 (§10); A-001 tem aceite técnico local.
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
  na [ADR 0052](../../../positronic/docs/decisions/0052-pblabs-mcp-index-as-metadata-source.md)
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
| A-001 | F-001 / P0 | Restaurar ADRs e política de imagem do histórico; só então revisar o delta da família 0037 e regenerar catálogo com `positronic/scripts/positronic-fork.py` após correções auditadas | Responsável técnico; D-03; `R-04`; ADR 0044/F3.8/F5.F1 | `verify`, packaging e wrapper canônico passam; fontes restauradas, delta revisado, catálogo/build identificados; sem bypass diagnóstico | **Concluída tecnicamente nos candidatos locais (§§10/11).** Delta das famílias reconciliado, catálogo regenerado pelo fluxo suportado, verify/replay e regressões passam. Build canônico em checkout isolado limpo `32a01b6ca620f937ae093606acfeaaacf3c966cb`, Bun OCI 1.3.14, imagem `sha256:f97f79b8118e0469632c5019ddd3e31f7a7faf231ed6268df2aafdb1ce93f352`; 20 checks OCI passaram. F-001 não bloqueia mais o build local. A candidata vigente é o snapshot isolado `41a3974d698d`, identificado em §13.3. Implementação commitada; estado remoto consultado em §13.4. Sem release/deploy; segurança é bloqueio separado A-005. |
| A-002 | F-002 / P0 | Remover conteúdo expandido de `JsonError`/formatação pública em config/parse/CLI e superfícies HTTP afetadas | Contrato de erro; F5.F5, famílias 0034/0037 | Canários env/file/inline ausentes em CLI/HTTP/logs para erros de parse; código/path/posição úteis, falha preservada e arquivo original intacto | **Aceite técnico local; cobertura no workflow implementada (§10).** Reutilizados testes de canários/config/CLI/HTTP verdes da suíte ampla; pacote consta do workflow. O CI remoto terminou verde para o SHA e run registrados em §24; não houve leitura de segredos reais. |
| A-003 | F-003 / P1 | DTO público/redaction para inspect/transições MCP e consumidores CLI/TUI; fingerprint/CAS privados preservados | Mapa de consumidores; C08/F6.2 | Basic/bearer/admin não recebem valores de env/secret; nomes/referências úteis; revisions e transições continuam válidas | **Concluída localmente (§10).** Matriz HTTP real confirma inspect redigido com Basic, bearer e credencial administrativa; preview exige credencial MCP e redige o env. 62 testes do gestor e regressões MCP passaram; revisão/CAS e projeções privadas preservados. O workflow inclui ambas as suítes e o CI remoto passou para o SHA registrado em §24. |
| A-004 | F-004 / P1 | Investigar retry Schedule 500 e isolamento de AppRuntime/env/authorities em testes HTTP | Causa demonstrada antes de patch; F5.F1/família 0036 | Caso isolado e conjunto Schedule/Journal/Memory pertinente verdes; explicar divergência sem excluir testes/aumentar timeout como disfarce | **Aceite local preservado.** Fixtures de Schedule/LocalOperator e isolamento de HOME continuam no CI da aplicação; execução ampla não reabriu o contrato. Não equivale a nova operação em produção. |
| A-005 | F-005 / P2 | Triagem High por artefato com Trivy (`R-11`), SBOM runtime + inventário npm/Bun de build; corrigir inputs aplicáveis | Compatibilidade e decisão de postura; etapa 2 IaC/F5.F2; candidato canônico A-001 | Scan Trivy identificado por DB/data/SHA/image ID e SBOM build/runtime; cada finding corrigido ou decisão restrita, sem waiver genérico | **Concluída tecnicamente para a candidata local e o perfil Docker registrado (§23).** Build limpo de `59454d1372597e64b6350b94ebe883aac0e4e92a`, image ID `sha256:3fdd6a8b9cdf261093ca7f0c7c822895dd9f6584ff733ca49982f3488119117a`; Trivy atualizado 285 ocorrências/153 IDs (52 High, 101 Medium, 125 Low, 7 Unknown), smoke 20/20, SBOM runtime/aplicação e inventário de build vinculados ao artefato; Trivy npm sem findings. Mitigações de shell/Git, Perl/dash, TLS 1.2 e tar patchado confirmadas. Bill registrou aceitação individual dos 11 riscos previamente aceitos e dos seis CVEs GnuTLS para este image ID; quatro findings High de `util-linux` têm pré-condições bloqueadas pelo perfil efetivo, comprovado por probe direto. Os demais findings mantêm as avaliações e condições específicas de §14.1/§19.2; não há waiver por severidade ou pacote. A candidata A-005 `3fdd6a8b9cdf` não é a imagem promovida pela migração (`fa4c69797ff0`); Bill confirmou em 2026-11-08 que a imagem implantada já foi avaliada e determinou o fechamento de A-005 (§38). A avaliação anterior permanece identificada pelo seu próprio image ID. |
| A-006 | F-006 / P2 | Documentar matriz de acesso de operadores cooperantes; tokens como credenciais de instalação, não identidades isoladas | D-02 já tomada; F5.F6/S2-C01 | Docs atuais e contrato declaram fronteira, segregação lógica por projeto e limite entre pessoas não confiáveis; nenhuma promessa de ACL por usuário | **Aceite local preservado e contrato reconciliado.** `docs/operator-model.md` explicita autoridade de instalação compartilhada e confiança da VPS dedicada; Basic/bearer não viram identidades individuais. A matriz HTTP de A-003 preserva o contrato; sem ampliar multi-tenancy. |
| A-007 | F-007 / P2 | Implementar a política de MCPs autorizados no gestor para VPS dedicada, consumir identidade fixada e qualificar executor/transporte | S2-C01/C03; C02 como referência do Percival; D-S2-01, D-S2-04 e D-S2-05; F6.2/F6.3; `R-06`, `R-09`, `R-10` | Ciclo de vida completo de MCPs autorizados com metadata aprovada, digest OCI/lock, hardening, auditoria, CAS/ownership e recuperação; positivos/negativos no gestor e suporte/limitações por transporte/método/deadline comprovados | **Estado histórico (parcial em §11).** (b) índice PBLabs preservado; (c) perfis de inatividade/tempo total, permissões de resources/templates/prompts, cancelamento cooperativo e auditoria de resultado incerto implementados; testes SDK em stdio/Streamable HTTP/SSE e smoke Docker passaram. (d) lock determinístico sem segredos e aquisição explícita por digest/plataforma implementados para OCI aprovado. **D-S2-07 implementada (§11):** autorização explícita por image ID completo para `local-image`, em registro separado do lock do índice, consumida e revalidada na instalação, atualização, ativação, restore, discovery, resolução e chamada; revogação possível sem a imagem no Engine. Nenhuma imagem existente herda aprovação. Supervisor separado não é gate. Índice real vazio não foi promovido. **Revisão 6.6 (§14.2):** seis imagens exercitadas em fixtures stdio: Notes/Weather/OSM preservaram conexão em cinco aborts após envio cada; Calendar e Research perderam conexão após cancelamento; AgentMail sem credenciais não iniciou. Perfil efetivo, permissões, auditoria e cleanup verificados nos métodos atingidos. Continuidade das duas imagens, AgentMail autenticado, cancelamento de trabalho prolongado e carga continuam pendentes. Revisão 6.9 (§14.5): referência de credenciais existente verificada; teste autorizado para um único destinatário, ainda não executado. **Revisão 6.10 (§15.1/15.2):** imagens derivadas locais corrigem a corrida MCP 1.30.0 e o retry HTTP de envio AgentMail; Calendar/Research preservam conexão em 25/25 interrupções cada. AgentMail autenticou e enviou um único email autorizado, aceito pela API. Worker Research real concluiu e foi interrompido/encerrado em fixtures; não se qualifica Session com LLM nem instalação de produção. **Revisão 6.21 (§25):** correções incorporadas localmente aos builds dos três MCPs e ao envio AgentMail; três estágios builder e regressões passaram. Corrigida e revalidada a sequência dos testes sintéticos de cancelamento. **Fechamento técnico (§§28–33):** implementação do gestor e integração Session V2 qualificadas localmente; evidências, identidades e limites de métodos/transportes reconciliados. A-007 concluída tecnicamente no escopo descrito em §33; a migração posterior implantou essa linha de código na candidata Docker e confirmou os seis MCPs habilitados prontos após reboot (§36), sem nova prova LLM por servidor. |
| A-008 | F-008 / P2 | Encadear fonte, build e instância local; registrar a candidata e a promoção | N2; `R-08` | Fonte, build e imagem identificados; promoção local registrada | **Concluída no escopo local:** a candidata Docker foi promovida em 2026-11-05; a cadeia fonte→build→image ID→runtime está registrada no plano de migração (§36). |
| A-009 | F-009 / P2 | Corrigir runbooks/README Docker/layout/pins/fases e labels herdados | F5/F6 correntes e dois pins intencionais; F5.F7 | Paths/comandos conferidos em fixture, links válidos e metadata própria; histórico não rebatizado como execução atual | **Concluída no conjunto operacional auditado (§10).** Documentos operacionais ausentes recuperados do mesmo histórico autorizado, referências de caminhos corrigidas e contratos atuais ligados ao plano/ADR 0053. Zero links ausentes nos seis documentos vivos auditados. Runbooks restaurados datados como históricos; comandos vigentes seguem AGENTS/wrappers do monorepo. Não representa auditoria de todos os links dos relatórios arquivados. |
| A-010 | F-010 / P2 | Preparar CI remoto e qualificação local por release; publicação externa é fase posterior | Gates locais; etapa 2 IaC/F5.F1/F2 | Suítes afetadas executadas no CI e ligadas ao SHA; exceção para branch protection registrada; artefato local identificado por SHA/versão/plataforma/digest e qualificado. Pull anônimo e publicação não fazem parte desta fase | **CI remoto verde para `2e359d2d2386141fefc2654fe5dedf4e4f1173d4` na segunda tentativa (§24).** O shard 3/4 falhou na primeira tentativa e passou na repetição; a causa da falha inicial não foi identificada. A qualificação OCI e seus limites constam de §§22–23. |
| A-011 | F-011 / P2 | Incorporar hardening e limites compatíveis ao Compose de referência e ao gestor local | Perfis de recursos | Compose validado e perfil efetivo inspecionado nas qualificações registradas | **Concluída no escopo local:** hardening, rede e perfis opcionais de recursos implementados no spawn e discovery (§§3.1, 11, 14–15, 36). |

### 3.1. Retornos exigidos pelos servidores MCP

| ID complementar | Trabalho sob o gestor Positronic | Origem / aceite | Estado desta execução |
|---|---|---|---|
| S2-AP-X01 | Padronizar hardening e inventário no spawn do gestor, com perfil por componente | Notes A-003, Research A-004/A-009, OSM A-013 e Weather LIFE-01 | **Concluída no escopo local:** hardening, autorização, revisão, ownership e perfis exercitados em fixtures; os seis MCPs habilitados estavam prontos após a migração (§36). |

Essa subtarefa complementa A-007/A-008/A-011, sem aumentar as 11 ações de origem.
Não usar comandos ou registry Percival para operar recursos Positronic. O owner
confirma o runtime atual antes de qualquer troca; observações de 2026-10-27 não
são inventário permanente nem autorização de restart.

**Conciliação final:** A-005 foi encerrada mediante confirmação de Bill de que a imagem implantada foi avaliada; A-007 e A-008 estão concluídas no escopo local. A-010 tem CI remoto verde para o SHA registrado; A-011/X01 têm implementação local concluída. As tarefas documentais da seção 6 foram concluídas (§38).

## 4. Sequência dos lotes

As descrições abaixo preservam o histórico dos lotes; o estado final é o da seção 38.

1. **AP-1 — Confidencialidade e regressão:** A-002/A-003/A-004. Reproduzir e testar
   cada superfície; projeto/CAS/auth process-global são áreas de regressão.
   **AP-1 está satisfeito localmente na revisão 6.0**, incluindo a matriz HTTP
   Basic/bearer/admin e a configuração de ambas as suítes no workflow. O CI
   remoto para o SHA consultado terminou verde (§24).
2. **AP-2 — Build suportado e contrato:** A-001 após revisão técnica do delta e correções
   aprovadas; A-006/A-009; A-011 após sizing mínimo. Atualizar catálogo pelo fluxo
   suportado se a fonte incorporada mudar, não por edição avulsa de generated state.
   **A-001 foi qualificada localmente na revisão 6.0.** O candidato canônico
   está identificado e passou verify/replay, build/packaging e smoke OCI. A-005
   possui scan/SBOM e disposição de risco vinculados ao digest `3fdd6a8b9cdf`;
   essa disposição não migra para outro image ID. A candidata Docker local
   `fa4c69797ff0` foi promovida sob autorização e registro próprios na migração;
   isso não equivale a release geral. A-009
   reconciliou os documentos operacionais; a medição no KVM 4 aprovado em
   D-S2-06 (§9.1) foi retirada do escopo ativo por Bill em §14.5.

3. **AP-3 — Qualificação e integração:** A-005/A-010; A-007 após contratos;
   A-008 e reconciliação de produção ficam fora do escopo enquanto envolverem
   distribuição ou operação em VPS, conforme decisão de Bill em §14.5.
   **Estado atual:** A-007 foi fechada tecnicamente em §§29–33 e seu código está
   na candidata Docker local (§36); A-008 teve a promoção local concluída, mas
   permanece parcial para distribuição geral e rollback ensaiado.
4. **AP-4 — Gestão autorizada de MCPs e metadata. Estado atual:** os contratos
   Positronic de metadata PBLabs, autorização por image ID, lock/aquisição OCI,
   perfis de recursos, hardening do spawn, deadlines, cancelamento cooperativo,
   auditoria e ciclo de vida gerenciado estão implementados nas superfícies e
   limites qualificados em §§11, 14–15 e 28–33. A integração Session V2 e a
   prova LLM/MCP real estão em §§29–33. A implantação desta máquina e o estado
   atual dos MCPs estão em §36. D-S2-08 e os findings A-005 foram reavaliados
   por digest em §§22–23; as disposições do digest `3fdd6a8b9cdf` não valem para
   `fa4c69797ff0`. O índice PBLabs vazio continua sem release instalável; não
   há publicação de catálogo. A medição/sizing KVM 4 e a reconciliação na VPS
   permanecem fora do escopo ativo (§14.5). Supervisor separado continua uma
   decisão de evolução, não um gate para o escopo local concluído.

`R-03` remove a exigência de estimar esforço, custo ou prazo por lote. Contratos
mínimos podem ser revisados em paralelo; não bloquear proteção de segredos por
ausência do índice.
Publicação/instalação nativa/migração de HOME e runtime real são decisões próprias.

## 5. Qualificação técnica no projeto

Checklist reconciliado nas revisões 6.4 e 6.23. Resultados locais são
reutilizados das execuções identificadas em §§10/11 e 29–33; o runtime e a
TUI pós-reboot são referenciados à migração (§36). Esta revisão documental não
repetiu suítes, build ou scan.

- [x] Regressões locais com canários sintéticos e erros sanitizados registradas
  em §10; testes presentes em config/CLI/HTTP e matriz MCP Basic/bearer/admin.
- [x] Testes e typechecks pertinentes executados nos packages, checks de
  arquitetura/capabilities/catálogo e limites da suíte ampla registrados em §10.
  Novos deltas devem repetir apenas as verificações afetadas.
- [x] **Build canônico local:** A-001 satisfeita, candidata `41a3974d698d`
  identificada, snapshot isolado limpo, catálogo conferido e smoke 20/20 (§13.3).
  Ausência de RepoDigest/publicação não bloqueia `V-BUILD` local. A disposição
  de A-005 em §23 se aplica ao digest `3fdd6a8b9cdf`; a promoção local do digest
  diferente `fa4c69797ff0` está registrada na migração (§36). Distribuição
  geral e deploy em VPS continuam fora do escopo ativo de A-008 (§14.5).
- [x] **TUI interativa pelo launcher `positronic`:** após o reboot real,
  Bill confirmou que o launcher criou o container cliente e abriu a TUI Docker
  `<positronic>`, oferecendo continuar a sessão existente. Registro e limites
  na [migração, etapa 4](../2026-11-04-native-to-docker-migration-plan.md#4-tornar-a-implantação-docker-permanente-e-iniciar-no-boot).
- [x] DTO público e revisão/CAS cobertos pela implementação e matriz HTTP
  registradas em §10. Gerados seguem seus geradores; código inalterado desde §11.
- [x] **Runtime vigente conferido na migração (2026-11-05):** agente Docker
  aprovado por digest, reconciliador, executor e seis MCPs prontos/conectados
  após reboot real. O serviço nativo está `disabled`/`inactive`; o launcher
  habitual abre a TUI Docker. A observação de 2026-11-02 abaixo permanece apenas
  como baseline histórica; detalhes e identidades estão na
  [migração](../2026-11-04-native-to-docker-migration-plan.md).
- [x] **Cobertura declarada no workflow:** `.github/workflows/check.yml` inclui
  gestor e aplicação em quatro shards; `script/test-isolated.ts` descobre os
  303 arquivos `*.test.ts`/`*.test.tsx` atuais e os executa em processos separados,
  até quatro por shard, um teste concorrente por processo e deadline de arquivo
  de 300s na revisão 6.5 (§13.2). O script isola processos;
  HOME sintética é responsabilidade das fixtures/preload dos testes.
- [x] **Execução remota e política de branch (A-010):** CI remoto consultado para
  `2e359d2d2386141fefc2654fe5dedf4e4f1173d4`; o run 41832672354 terminou verde
  após a repetição do shard 3/4 (§24). A estratégia dispensa proteção automática
  de branch e usa resultados consultados pela GitHub CLI autenticada (§14.4).
  A causa da falha na primeira tentativa não foi identificada; o resultado final
  satisfaz o gate para esse SHA e não há falha a investigar enquanto não se repetir.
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
  **Ressalva histórica da revisão 3.0:** a suíte ampla de `packages/opencode` apresentava falhas
  **preexistentes e não relacionadas** (TUI/attention/branding), isoladas por
  baseline no HEAD antes e depois da mudança e por reversão temporária dos
  arquivos MCP alterados; nenhum arquivo de TUI/attention foi tocado por esta
  revisão.

Limitação aceita D-02 é documentação concluída, não isolamento implementado.
O gate de CI remoto de A-010 tem evidência verde para o SHA registrado em §24;
a prova interativa da TUI foi concluída na migração (§36). Publicação Docker Hub
permanece fora do escopo desta fase (D-S2-03).
Projeto com transferência pendente deve ser relatado como parcial.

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

Registro histórico anterior à execução 6.0. Pendências de implementação abaixo
foram substituídas por §§3/12; o estado externo não foi reinspecionado.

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

- [x] Atualizar cada A-* e S2-AP-X01 com resultado, tracker F*/N* reconciliado,
  SHA inicial/final, ambiente, testes/evidências locais e cenários `V-*` afetados.
  **Parcial em 2026-11-02:** a coluna "Estado desta execução" da seção 3 e a
  S2-AP-X01 da seção 3.1 foram reconciliadas com o estado real do código; o
  tracker F*/N* permanece sem reconciliação e o item fica aberto.
  **Revisão 3.0:** a coluna foi reconciliada novamente com o estado **após a
  execução** — A-001 (corpus restaurado, delta ainda pendente), A-007 (parcial:
  (b) executada, (a)/(c) abertas) e as referências de A-003/A-008/A-009 foram
  atualizadas. O tracker F*/N* **continua sem reconciliação** e o item permanece
  aberto.
- **Reconciliação final em 2026-11-08:** a matriz abaixo vincula os 11 achados
  Positronic do tracker `S2-AP` aos A-* deste plano e às referências de evidência
  por ação. SHA/build, ambiente, verificações e limites permanecem nas linhas da
  seção 3 e nas seções citadas; o corte operacional está em §36. O baseline de
  diagnóstico é `e869d8d185515937efad0388f1f03a3d1fba7142`. As qualificações de
  A-001/A-005/A-007/A-010 têm identidades próprias nos §§3, 22–25 e 28–33; não
  são transferidas entre candidatos. `N2` mapeia a proveniência/promoção de
  A-008: a promoção Docker local foi concluída em §36.

| Tracker Positronic | Ação | Fase / gate associado | Estado reconciliado e evidência principal |
|---|---|---|---|
| `S2-AP/F-001` | A-001 | F3.8 / F5.F1 | Concluída tecnicamente para build local; catálogo/verify/build nos §§10–13 e CI/artefato no §24. Sem release geral. |
| `S2-AP/F-002` | A-002 | F5.F5 | Aceite local e CI preservados (§§3, 10, 24); sem leitura de segredos reais. |
| `S2-AP/F-003` | A-003 | C08 / F6.2 | Redaction e CAS verificadas localmente (§§3, 10, 24); não amplia identidade entre operadores. |
| `S2-AP/F-004` | A-004 | F5.F1 / família 0036 | Fixtures e isolamento continuam no CI; causa do 500 de produção não foi inferida (§§3, 10, 24). |
| `S2-AP/F-005` | A-005 | F5.F2 | Concluída: evidência da candidata em §§22–23; Bill confirmou que o digest implantado foi avaliado (§38). |
| `S2-AP/F-006` | A-006 | D-S2-02 / F5.F6 | Modelo de operadores cooperantes documentado e aceito (§3); sem ACL por usuário. |
| `S2-AP/F-007` | A-007 | S2-C01/C03 / F6.2/F6.3 | Concluída tecnicamente no escopo local qualificado (§§28–33); implantação Docker e seis MCPs prontos após reboot em §36, sem ampliar a prova LLM. |
| `S2-AP/F-008` | A-008 | `N2` | Concluída no escopo local: promoção e proveniência registradas em §36. |
| `S2-AP/F-009` | A-009 | F5.F7 | Concluída no conjunto operacional auditado, com limites de escopo registrados (§3, §10). |
| `S2-AP/F-010` | A-010 | F5.F1/F5.F2 | CI remoto passou no SHA registrado em §24; publicação, pull anônimo e distribuição não demonstrados. |
| `S2-AP/F-011` | A-011 | F5.F3/F5.F4 | Implementação e runtime local reconciliados (§§3, 36). |
| `S2-AP-X01` | A-007/A-008/A-011 | Hardening MCP / N2 | Implementação local, ownership e pins reconciliados (§§3.1, 36); seis MCPs prontos. Não é achado F adicional. |

- [x] Registrar decisões e riscos remanescentes; acrescentar nova revalidação à
  seção 9 do relatório IaC quando autorizado, preservando baseline e evidência.
  **Pendente em 2026-11-02:** a revisão 2.0 foi documental e não modificou o
  relatório de readiness; nenhum gate foi fechado por ela.
  **Revisão 3.0:** a decisão de substituição integral do Docker MCP Catalog foi
  registrada em **ADR 0052** (aceita para implementação em 2026-11-02, supersede
  a ADR `0004-bis`). O relatório de readiness da IaC **não** foi modificado —
  a revalidação da seção 9 depende de autorização do owner. Nenhum gate foi
  fechado por esta revisão.
  **Revisão 6.24 (2026-11-08):** a seção 37 registra a revalidação e sincronização
  do relatório em 2026-11-05. Esta atualização documental complementar reconcilia
  F-001–F-011, `N2`/A-008, o estado pós-migração e os riscos remanescentes. A
  disposição A-005 permanece restrita a `sha256:3fdd6a8b9cdf…`; nenhum scan ou
  aceite foi atribuído ao digest implantado `sha256:fa4c69797ff0…`. O delta no
  checkout IaC foi atualizado após a permissão explícita para escrita fora da raiz deste workspace.

| Data / owner | Ações / achados | SHA inicial → final | Mudança / evidências locais | Resultado / V-* / pendências |
|---|---|---|---|---|
| 2026-10-28 / executor Positronic; revisão Bill pendente | A-004/A-006 verificadas localmente; A-002/A-003 parciais; A-009 parcial; demais abertas | HEAD inicial `d63d22c515ca4527c25115841981fd2a87d3db8c` → commit que registra esta execução | `packages/opencode`: 115 testes de config/CLI + 6 HTTP de erro, typecheck; Schedule/Journal/Memory: 30/0, 226 assertions; `positronic-mcp-docker`: 29 testes e typecheck; Compose config válido; `positronic-fork.py verify` e `bun run check:arch` falham por ADR 0031 ausente no worktree | 2/11 aceites integrais locais; A-002/A-003 têm verificação HTTP/auth final pendente; `V-BUILD` aberto; sem imagem, publicação, runtime ou gates externos |
| 2026-11-02 / revisão documental por `bill` + agente Positronic; sem mutação de runtime | Revisão do plano contra a execução do Percival e o estado real do código. Nenhuma ação de remediação executada; apenas leitura de código, de docs e observação read-only do runtime local | HEAD do checkout `595b631f90b39a72f158630e0f647014fd1c6703`, worktree com **apenas** este plano modificado e não commitado (base da execução de 2026-10-28: `d63d22c515ca4527c25115841981fd2a87d3db8c`) | Confirmado: `verify` falha na **primeira** família (`Missing ADR or regression test: runtime-composition`) e `positronic/docs/decisions/` contém só `0004-quater` (41 IDs de ADR referenciados no repositório, só `0004` presente, 40 ausentes); `positronic/docs/plans/` é diretório vazio sem arquivo versionado, com 24 links quebrados em 7 documentos; `check.yml` é o único workflow e não roda as suítes de teste de `packages/opencode` (298 arquivos / 1801 declarações `test`/`it`) nem de `packages/positronic-mcp-docker` (4 arquivos / 53 declarações), embora o typecheck de ambos rode via `positronic/scripts/positronic-typecheck.sh`; `managed.ts:662` não emite `--cap-drop`/`--security-opt`; `adapter.ts` consulta `docker mcp catalog`; executor `McpDocker` roda in-process em `opencode serve`; `docker` no `PATH` do processo do agente e `permission.bash = allow`. Runtime read-only: 6 contêineres Positronic `running`, registry `schemaVersion 2` com 6 servidores globais, revision 22 no Deep Research com imagem `52dc1bed…` | Revisão de plano **2.0**; contagem de aceites **inalterada** (2/11 integrais locais, A-002/A-003 parciais, A-004/A-006 verificadas, A-009/A-011 parciais, A-001/A-005/A-007/A-008/A-010 abertas). A-001 e A-007 **reenquadradas**; AP-4 criada. `V-BUILD`/`V-RUN`/`V-CONFIG`/`V-DATA` sem aprovação nova; `V-MCP`/`V-FUNC`/`V-PILOT`/`V-REUSE` não são aceites deste relatório. Sem imagem, publicação, digest, promoção ou deploy |
| 2026-11-02 / execução técnica por agente Positronic, sob aprovação do owner; sem mutação de runtime | **A-001** — restauração do corpus de ADRs e documentos de suporte a partir do histórico Git; **A-007(b)** — substituição integral do Docker MCP Catalog pelo índice PBLabs local e byte-pinado | HEAD base `595b631f90b39a72f158630e0f647014fd1c6703` → `110628084a` (commit de implementação) | **A-001:** 121 documentos restaurados de `d63d22c515ca4527c25115841981fd2a87d3db8c` sob `positronic/docs/decisions/` e `positronic/docs/plans/` (66 caminhos, 61 em `plans/closed/`) + `positronic/docs/reports/build-origin.md`; verificação byte a byte **120/121 idênticos**, 1 modificado (índice de ADRs), 0 ausentes; nenhuma ADR recriada; `source-map.json` sem as 5 entradas obsoletas dos arquivos removidos (precedente ADR 0050); catálogo de patches **regenerado** pelo fluxo suportado; `bun run check:arch` passa (`Verified 26 patches, ADR/test coverage, sources and dependency boundary`); 24 links quebrados para `positronic/docs/plans/` reparados (`broken->plans=0`, `broken->decisions=0`). **A-007(b):** `adapter.ts` (com `docker mcp catalog list/show/pull`), `projection.ts` e `store.ts` removidos; novo cliente `pblabs-index.ts` com contrato `POSITRONIC_MCP_INDEX_ROOT`/`POSITRONIC_MCP_INDEX_SHA256`, validação de `pblabs.app.yaml` (schema 0.2) e `server.json` (schema 2025-12-11), 23 testes determinísticos; CLI e HTTP migrados para `index list\|show\|verify\|snapshot`; 9 rotas legadas removidas; ADR 0052 criada; docs de capabilities regeneradas. **Verificações:** typecheck 22/22; `packages/positronic-mcp-docker` 59/0; HTTP de índice 3/0; MCP em `packages/opencode` 65/0 (62 em `test/mcp` + 3 em `httpapi-positronic-mcp`); `fork-patched` 17/0 (executado do diretório permitido); `check:arch` verde; `docs:capabilities:check` sem drift; `git diff --check` limpo nos arquivos alterados (os avisos restantes são do corpus restaurado byte a byte e dos patches gerados) | Revisão de plano **3.0**. **A-001** passa de "bloqueada" a corpus restaurado com delta do owner e candidato de build **pendentes**. **A-007** passa a **parcial**: (b) executada; **(a) fronteira de privilégio** e **(c) matriz de deadlines** **abertas**; `capabilities.lock`/política de aquisição (AP-4(d)) **ausentes**. **Nenhum gate novo aprovado**: `V-BUILD`/`V-RUN`/`V-CONFIG`/`V-DATA` seguem não aprovados; `V-MCP`/`V-FUNC`/`V-PILOT`/`V-REUSE` inalterados. **Sem imagem construída, publicada ou promovida; sem container mutado; nenhuma promoção de app permitida** — o índice real continua com `entries: []` |

## 7. Fechamento — resumo no coordenador

Para novos lotes, basta atualizar S2-AP na secao 3 do coordenador com resumo e
referencia ao registro da secao 6. Entrada adicional na secao 7 e opcional para
decisao ou marco novo; nao duplicar o retorno completo. O fechamento tecnico nao
depende de nova assinatura nem de sincronizacao entre checkouts. Os checkboxes
abaixo registram o retorno historico da revisao 3.0, ja realizado.

- [x] Reler o [stage-2 geral](../../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md),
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
[stage-2 geral](../../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md),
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
  `plans/closed/`) e `positronic/docs/reports/build-origin.md`, com verificação byte a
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
| D-S2-03 / A-010 | Publicar a imagem no Docker Hub fora do escopo desta fase; implementar isso em fase posterior. | Removidos do escopo atual: publicação/push ao Docker Hub, escolha de namespace/visibilidade e pull anônimo. A-010 permanece aberta para execução e reconciliação das suítes afetadas no CI remoto e qualificação local do build; proteção automática de branch foi dispensada por Bill (§14.4). | Adiado: não criar pipeline Docker Hub nem tratar ausência de publicação como bloqueio dos gates locais desta fase. |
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
[`catalog.ts`](../../../packages/opencode/src/mcp/catalog.ts), `convertTool` passa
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
  de repetir. Matriz e limites na [documentação do pacote](../../../packages/positronic-mcp-docker/README.md).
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

A [ADR 0053](../../../positronic/docs/decisions/0053-trusted-vps-mcp-policy.md)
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

> Registro da execução e candidata 6.3. Correções documentais, contagem de CVEs
> e estado Git conferidos posteriormente estão em §12.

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

**npm — findings remanescentes (13 ocorrências, 8 CVEs, 7 pacotes).** Todos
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

O estado Git citado originalmente nesta seção estava incorreto: na revisão
documental 6.4, a referência local `origin/main` já aponta para `b8f1d34c4e` e
os dois commits à frente dela são `31576d763d` e `a8e50fbf34` (§12). Isso não
comprova execução do GitHub. O registro de execução não relata publicação,
promoção, instalação nativa ou alteração de proteção remota; o índice real
não recebeu entrada nem promoção. Docker Hub segue fora desta fase.

## 12. Revisão contra o código — revisão 6.4 (2026-11-03)

> Snapshot documental anterior à execução 6.5. Pendências e candidata vigentes
> estão na §13; os resultados abaixo preservam os limites daquela revisão.

Bill solicitou revisar o plano contra o estado real do código. Esta revisão
altera somente este documento. Base: `a8e50fbf34eb7eee591540e2d815530562e18b39`,
worktree inicialmente limpo. `git diff 31576d763dbb HEAD` contém somente este
plano: a fonte de produto e o catálogo permanecem iguais aos da candidata 6.3.
Não houve execução de backlog, build, novo scan, testes, push ou operação de
runtime. As evidências de execução anteriores são reutilizadas com seus limites.

### 12.1. Confronto por ação

Caminhos relativos à raiz; os testes citados foram inspecionados, não reexecutados.

| Ação | Evidência no checkout / bundle local | Conclusão e trabalho restante |
|---|---|---|
| A-001 | Corpus e famílias restaurados; `positronic/upstream/patches.json` tem SHA-256 `4989f6bb27c971ee3f16cb8ea4c1189618647756bf332ce9c47c5fffd32197f1`, igual ao `build-record.json` da candidata 6.3. Registro indica `dirty: false`, fonte `31576d763dbb` e image ID de §11.2; `smoke/smoke.json` contém 20 resultados `pass`. | Aceite técnico local preservado. A afirmação antiga de `V-BUILD` bloqueado por A-001 foi removida do checklist vigente. |
| A-002 | `packages/opencode/src/config/parse.ts` constrói `JsonError` com path e código/linha/coluna, sem incluir texto expandido; testes em `test/config/config.test.ts`, `test/cli/error.test.ts` e `test/server/httpapi-error-middleware.test.ts` cobrem canários. | Aceite local preservado; não inferir execução remota dos testes. |
| A-003 | `redactConfig`/`redactTransitionPreview` em `packages/positronic-mcp-docker/src/managed.ts`; consumidor `packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts`; `test/server/httpapi-mcp-redaction.test.ts` exercita Basic, bearer e credencial administrativa. | Aceite local preservado; não confundir DTO público com configuração privada usada pelo runtime. |
| A-004 | `packages/opencode/test/server/httpapi-positronic-schedule.test.ts` usa `ServerAuth.LocalOperator`, limpa instâncias/banco e cobre retry; workflow executa cada arquivo em processo próprio. | Aceite local anterior preservado, sem nova reprodução do incidente. |
| A-005 | Pins SDK `1.32.1`/`pacote 21.5.1`; snapshot Debian `20261102T000000Z`; scan/SBOM e image ID históricos em §§15/19. | Parcial e bloqueando promoção. §19 contém triagem das 217 ocorrências; §20 registra 11 aceites de Bill no digest anterior; o reuso no novo digest aguarda confirmação. Build, smoke 20/20, Trivy e SBOM locais concluídos. Shell/Git neutralizam controles; Perl e dash não executam no candidato. CVE-2026-5704 e GnuTLS/TLS mantêm A-005 aberta; sem promoção. |
| A-006 | `docs/operator-model.md` e ADR 0053 descrevem operadores cooperantes, autoridade compartilhada e VPS de confiança, sem ACL por pessoa. | Aceite documental preservado. |
| A-007 | `pblabs-index.ts`, `capabilities-lock.ts`, `local-image-authorization.ts`, `managed.ts` e `request-policy.ts`; integração em `packages/opencode/src/mcp/{index,request,catalog}.ts`; testes do gestor e `test/mcp/{request,cancellation-transports}.test.ts`. | Política implementada para OCI e imagens locais. Parcial por qualificação operacional dos MCPs reais; testes de cancelamento de tools nos três transportes não provam todas as combinações de método/servidor. **Revisão 6.10 (§15.1/15.2):** imagens derivadas locais corrigem a corrida MCP 1.30.0 e o retry HTTP de envio AgentMail; Calendar/Research preservam conexão em 25/25 interrupções cada. AgentMail autenticou e enviou um único email autorizado, aceito pela API. Worker Research real concluiu e foi interrompido/encerrado em fixtures; não se qualifica Session com LLM nem instalação de produção. |
| A-008 | Fonte/build/image ID e smoke de recriação/SQLite identificados em §11.2. | Parcial: falta cadeia até instância real, upgrade/rollback e reconciliação autorizados. A-005 impede promoção. **Revisão 6.10 (§15.3):** build local de trabalho `4073b4c79281`, com source-tree, identidade/scan e 20 checks OCI; não é release limpa nem instalação. |
| A-009 | Contratos atuais em `docs/operator-model.md`, `packages/positronic-mcp-docker/README.md`, ADRs 0052/0053 e instruções de build/instalação do `AGENTS.md`. | Aceite anterior limitado ao conjunto operacional auditado; este plano agora distingue snapshots e pendências atuais. Não houve auditoria global de links arquivados. |
| A-010 | `.github/workflows/check.yml` chama suíte do gestor e `packages/opencode/script/test-isolated.ts`, em quatro shards; descoberta atual: 303 arquivos. `contents: read` e pin Bun `1.3.14` presentes. | Parcial: YAML implementado, resultados do GitHub/checks protegidos não comprovados. Corrigida a afirmação de que o workflow ainda aguardaria seu primeiro envio. **Revisão 6.10 (§15.2):** HEAD remoto `a9f2ab1fbbb3983689d8b290a7048eececedebb1`, run `41693001778` falho em três jobs. Comandos/carga CLI e normalização do timeout corrigidos e verificados localmente; CI do delta ainda pendente. |
| A-011 / X01 | `container-resources.ts` converte memória/CPU/PIDs/RO em argv; `managed.ts` usa o mesmo comando em runtime/discovery. `positronic/compose/core.compose.yml` define hardening e orçamento inicial 5g/2g/5g/1024. | Parcial: implementação pronta, sizing e inspeção sob carga real pendentes. MCPs externos não são abrangidos pelo limite de memória do core; contar todas as instâncias conforme §9.1. |

### 12.2. Correções factuais e limites da evidência

- **Git:** `HEAD = a8e50fbf34`, referência local `origin/main = b8f1d34c4e`;
  os dois commits à frente são `31576d763d` e `a8e50fbf34`. Não foi feito fetch
  nem consulta ao GitHub; isso descreve referências locais, não o estado remoto
  em tempo real ou sucesso do CI.
- **npm:** leitura de `application-trivy.json` confirma 13 ocorrências,
  **8 CVEs distintos**, 7 nomes de pacote, 6 Medium e 7 Low; SBOM com 508
  componentes. O texto anterior dizia 7 CVEs, mas `postcss-selector-parser`
  possui dois. Corrigidos §3 e §11.3.
- **Debian:** `trivy.json` confirma 286 ocorrências (154 IDs distintos):
  0 Critical, 51 High, 98 Medium, 125 Low e 12 Unknown. A classificação
  de 285 findings como sem correção em §11.3 é a triagem histórica daquela
  execução; não foi revalidada contra o tracker atual nesta revisão.
- **Integridade:** o catálogo do checkout coincide com o hash registrado no
  build. O bundle existe em `/home/bill/positronic-evidence/oci-31576d763dbb/`,
  mas continua sem `evidence-sha256.json`. Não houve nova leitura/hash de todo
  o tar nem confirmação da imagem no Engine; não declarar integridade integral
  do bundle apenas por haver arquivos e um build record.

### 12.3. Próximos passos e estado consolidado

Continuam **seis ações com aceite técnico local** (A-001/002/003/004/006/009)
e **cinco parciais** (A-005/007/008/010/011), além de S2-AP-X01 parcial.
As pendências atuais são:

1. **A-005:** resolver Q-S2-04 registrada em §11.3 e concluir a triagem restrita
   por CVE/artefato. Atualizar inputs pertinentes e requalificar com build,
   SBOMs/scans e manifesto de hashes da candidata resultante. Nenhuma decisão
   de aplicabilidade ou dispensa foi criada por esta revisão documental.
2. **A-010:** verificar execução GitHub para o SHA pertinente e os checks
   protegidos; enviar o delta 6.3 quando houver instrução de push. Não repetir
   testes locais inalterados apenas para substituir a evidência remota ausente.
3. **A-007/A-011/X01:** qualificar perfis e métodos nos MCPs reais com a carga
   D-S2-06, registrar suporte/limitações e medir todas as instâncias efetivas.
   Implementação de configuração não é sizing nem prova de cancelamento real.
4. **A-008/X01:** após segurança e qualificação, preparar promoção e operação
   autorizada, preservando HOME, dados, identidade, backup e rollback. Atualizar
   os retornos dos planos dependentes com os resultados efetivamente obtidos.

Validação documental: conferência das referências de código/evidência desta
seção e `git diff --check`. Não requer build ou nova suíte para este delta.

## 13. Execução e pausa — revisão 6.5 (2026-11-03)

Bill autorizou seguir a execução do plano e, em seguida, solicitou **pausar,
revisar este registro e commitar as alterações realizadas**. Esta seção registra
o ponto de retomada. Base do checkout principal: `a8e50fbf34eb7eee591540e2d815530562e18b39`;
a revisão documental 6.4 estava no worktree e foi preservada. O commit de
fechamento reúne essa revisão e o código deste lote. Não houve push, publicação,
instalação nativa, deploy, restart dos seis MCPs ativos ou alteração de HOME de
produção. A execução permanece pausada após esse commit.

### 13.1. A-005 — pins corrigidos e Q-S2-04

A escolha técnica foi corrigir todos os pacotes e adaptar os consumidores
incompatíveis, dentro da autorização D-S2-08. A preferência foi consultada de
forma opcional, sem resposta recebida antes da pausa; não se registra nova
decisão de risco nem aprovação humana por ausência de resposta.

| Pacote | Pin efetivo novo | Aplicação |
|---|---|---|
| `@ai-sdk/provider-utils` | `4.0.51` | Override global consolida as cópias vulneráveis da linha 4. |
| `@babel/core` | `7.29.6` | Override global. |
| `@opentelemetry/core` | `2.8.0` | Override global. |
| `diff` | `8.0.3` | Catálogo da raiz; outras linhas já corrigidas preservadas. |
| `glob` | `14.0.3` | Catálogo e override global suportado pelo Bun. |
| `minimatch` | `11.0.3` | Catálogo e override global; sem cópias antigas no lock final. |
| `postcss-selector-parser` | `7.1.6` | Override global. |

Patches mínimos em `babel-plugin-module-resolver 5.0.2`, `dir-compare 4.2.0`,
`@electron/asar 3.4.1` e `rimraf 2.6.3` adaptam exports nomeados e Promise de
glob. A regressão `positronic/tests/dependency-compat.test.ts` exercita os
consumidores instalados com arquivos reais, incluindo seleção e preservação de
arquivos no rimraf. ADR 0044 atualizada e catálogo regenerado pelo fluxo
`positronic-fork.py catalog`; nenhum hash foi relaxado. Bun OCI `1.3.14`, Bun
nativo `1.4.2`, SDK MCP `1.32.1`, pacote `21.5.1`, Effect e snapshot Debian
`20261102T000000Z` preservados.

O primeiro ensaio com `minimatch 11.0.4` foi recusado no build pela política de
idade mínima de três dias. Escolheu-se `11.0.3`, publicada em 2026-10-28,
sem retirar a salvaguarda. Uma resolução incremental havia retido cópias
transitivas `11.0.4`; o lock foi reconciliado a partir do lock-base, preservando
os pins alheios à remediação. A candidata final contém somente `11.0.3`.
Q-S2-04 deixa de ser uma pendência técnica; a segurança Debian continua aberta.

Fontes de correção consultadas: advisories oficiais de
[glob](https://github.com/isaacs/node-glob/security/advisories/GHSA-3g3m-2fjr-6pw4),
[minimatch](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249),
[provider-utils](https://github.com/advisories/GHSA-866g-f22w-33x8),
[OpenTelemetry](https://github.com/advisories/GHSA-8988-4f7v-96qf),
[diff](https://github.com/advisories/GHSA-73rr-hh4g-fpgx) e
[PostCSS](https://github.com/advisories/GHSA-rj75-hqrm-r3gf), além dos pins e
referências do scan anterior. A prova de eliminação é o scan da imagem abaixo.

### 13.2. A-010 — correções e verificações locais

O runner conserva quatro arquivos simultâneos, mas passa `--max-concurrency 1`
a cada processo Bun: antes, cada arquivo podia iniciar até vinte testes
concorrentes, inclusive vários servidores CLI completos. O deadline de arquivo
passa de 120s para 300s, pois a integração Journal contém dois testes sequenciais
de até 120s cada, além do teardown. O ensaio local desse arquivo levou 122,94s;
o limite anterior encerrava o processo antes do prazo permitido pelos testes.
Falhas agora mostram exit/signal. O typecheck Turbo limita a concorrência a duas
tasks; o workflow da aplicação admite 20 minutos e inclui a nova regressão de
dependências. Nenhum teste foi excluído para obter verde.

| Verificação | Resultado / limite |
|---|---|
| Aplicação, runner completo | **303 arquivos, 3893 testes passando, 0 falhas, 22 skips existentes**; logs individuais preservados. |
| Typechecks do runtime e 22 packages | **22/22 tasks**, com o novo limite de concorrência. |
| Gestor MCP | **65 testes, 0 falhas**, 325 assertions. |
| Catálogo e compatibilidade de dependências | **22 testes, 0 falhas** (18 do fork e 4 novos); `verify` passa com 26 patches. |
| Regressões afetadas no pin final | **588 testes, 0 falhas**, em glob/wildcard/tool glob/provider transform. |
| CLI subprocesso no pin final | **13 testes, 0 falhas**; inclui modelo inexistente sem aguardar o timeout. |
| Build/instalação de dependências | Instalação frozen/ignore-scripts passa; lock final igual ao incorporado no build. |
| Documentação de capabilities | Check sem drift. |

**Limite de identidade dos testes:** a suíte ampla e as 22 tasks foram executadas
com o pin intermediário `minimatch 11.0.4`. Depois da correção de idade mínima,
`11.0.3` recebeu as regressões afetadas acima, compatibilidade, typecheck de Core
e smoke canônico OCI. Resultados inalterados foram reutilizados; não declarar
uma segunda execução dos 303 arquivos com o pin final. O produto, lock, patches,
catálogo e inputs de build do checkout principal foram comparados com o snapshot
qualificado e coincidem. Alterações posteriores desta revisão são documentais.

### 13.3. Candidata e segurança verificadas

| Campo | Identidade / resultado |
|---|---|
| Fonte limpa isolada | `41a3974d698ddf648d16c54c483a0b3f5a16d4c3`, sobre a base principal `a8e50fbf34`; snapshot de qualificação, não publicação em `main`. |
| Versão / plataforma | `0.1.0-dev.41a3974d698d`, `linux/amd64`, Bun `1.3.14`. |
| Source tree | `d53bad483f15d49bfe6d312a23fce8021b0eb11e38a21662288c6cb449400a35`. |
| Catálogo SHA-256 | `b364a6f51cb52e09cbd359e97e40e240e3b4b1fe4e267cf8d80b600dfa6c15ec`. |
| Tag local / ID retornado pelo Engine | `positronic:dev-41a3974d698d`; `sha256:57997897995e31148f911c33e8e65597bff44f9bf7bff80d622c149e1e3e2b55` (descriptor do índice OCI no Engine containerd). |
| Config ID / ImageID do scanner | `sha256:36cc990d8765d67ecfa3876dd57d54cc38392a5992c5625b6a9272421ec92280`. Hash da configuração no tar igual ao ImageID do scan; RootFS igual ao inspect do Engine e layers do manifest presentes. |
| Smoke canônico | **20/20**: autenticação, UID, RO/cap-drop, seed, CLI, PTY, Git, assets, SQLite, recriação e ausência de escrita fora da HOME sintética. |
| Scanner / DB | Trivy `0.76.1`, DB v2 atualizada em `2026-11-03T07:14:02.629452927Z`, baixada em `2026-11-03T13:44:59.489739422Z`. Scan do tar sem socket Docker montado. |
| SBOM npm / inventário | **491 componentes** entre os inputs do compilador; **2670 identidades npm distintas** no lock completo. Inventário de inputs conservador, sem afirmação de reachability ou VEX. |
| npm | **0 findings**; as 13 ocorrências / 8 CVEs anteriores foram eliminadas. |
| Debian (114 pacotes) | **286 ocorrências / 154 CVEs**: 0 Critical, 51 High, 102 Medium, 125 Low, 8 Unknown; nenhuma versão corrigida indicada. A nova DB reclassificou quatro Unknown como Medium. |

**Triagem Debian atualizada:** `debian-triage.json` vincula cada ocorrência à
imagem, CVE, pacote binário, versão, pacote-fonte e entrada do
[Debian Security Tracker](https://security-tracker.debian.org/tracker/data/json).
O mapeamento por fonte correta encontrou **286/286 abertas no Trixie, em 29
pacotes-fonte**, corrigindo a classificação anterior de uma ocorrência como
resolvida por lookup de outro pacote-fonte. Isso comprova a situação no tracker,
sem demonstrar não aplicabilidade nem aceitar risco. A-005 continua bloqueando
promoção até triagem de aplicabilidade e decisão restrita por CVE/artefato.
Não foi emitido waiver, VEX ou assinatura em nome de Bill.

**Bundle persistido:** `/home/bill/positronic-evidence/oci-41a3974d698d-stage2-6.5/`.
Contém build record/log, tar/inspect, SBOMs/scans, metafile/lock, triagem e snapshot
do tracker, metadata da DB, logs de testes, qualificação Notes e
`candidate.bundle` para recuperar os commits isolados a partir de `a8e50fbf34`.
`artifact-identity.json` registra a ligação entre Engine, tar e scan.
`evidence-sha256.json` cobre **342 arquivos**; SHA-256 do manifesto:
`4ad2da60b6a0e961f348fa31001087122de7e7d9088d471c7860238836ed9ca4`.
O bundle da candidata anterior não foi modificado nem promovido.

### 13.4. A-010 — estado remoto confirmado

Consulta autenticada via `gh` confirmou `main` remoto em
`b8f1d34c4ef7fd2356cb934970dd67f28130e7f1`, sem proteção. O último
[run 41544874786](https://github.com/bill-kopp-ai-dev/alternative-positronic/actions/runs/41544874786)
terminou com falha: três shards da aplicação falharam e um passou; o job monorepo
foi interrompido com shutdown do runner durante typecheck. Não há prova de que
essa interrupção tenha sido causada por falta de memória.
Os logs remotos orientaram os ajustes e as reproduções locais de §13.2.

Os endpoints de proteção de branch e rulesets retornaram **403**, informando
que o repositório privado exige GitHub Pro para o recurso. Nenhuma alteração de
assinatura, visibilidade ou proteção foi feita. A decisão posterior de Bill
para seguir a estratégia do Percival está registrada em §14.4; este registro
histórico não é alterado retroativamente.

### 13.5. A-007/A-011/X01 — Notes real e baseline operacional

O workflow MCP do repositório foi seguido. O ensaio usou o gestor atual,
SDK e `McpRequest.request`, autorizando o image ID somente no registro de uma
**HOME sintética**, com vault vazio próprio; não autorizou nem reconfigurou
instalações de produção. Imagem Notes:
`sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050`.

**12 checks passaram em stdio:** identidade de comando runtime/discovery,
initialize, tools/list, tools/call `notes_get_status`, resources/list,
resources/templates/list (lista vazia), resources/read `notes://guide/okf-v0.2`,
prompts/list, prompts/get `notes_create_concept`, hardening/recursos efetivos no
Engine, rejeição de chamada com sinal previamente abortado e reuso da conexão.
Resources/read e prompts/get passaram pela autorização do gestor. O servidor
anunciou tools/resources/prompts; não foram criadas notas nem usados dados reais.
Cleanup confirmado sem container da fixture restante.

Perfil ensaiado: `memoryMiB: 256`, `cpus: 0.5`, `cpuShares: 256`, `pidsLimit: 64`,
`readOnly: true`, rede `none`, mount RW somente no vault sintético, cap-drop ALL
e NNP. A amostra final foi **50,29 MiB, 4 PIDs, CPU 0%**. É uma amostra ociosa
após chamadas seguras, não sizing do workload KVM 4. Não prova cancelamento em
voo, deadline total sob progresso contínuo no Notes, outros transportes ou os
outros cinco MCPs. As provas sintéticas anteriores mantêm seu escopo próprio.

**Produção observada somente para baseline:** seis containers Positronic,
imagens coerentes com o registry, todos sem cap-drop/NNP e sem limites de
memória/CPU/PIDs. Estatísticas ociosas e configuração efetiva estão em
`mcp-runtime-baseline.json` e `mcp-runtime-stats.jsonl`. Esse resultado confirma
que código implementado não equivale a configuração já implantada. Nenhum
container ativo, segredo, vault real ou registro Percival foi alterado.

### 13.6. Ponto de retomada após a pausa

Saldo preservado: **6 ações com aceite técnico local**
(A-001/002/003/004/006/009), **5 parciais** (A-005/007/008/010/011), além de X01
parcial. Os avanços de A-005, A-007, A-010 e A-011 não fecham os gates restantes.

1. **Segurança Debian:** concluir aplicabilidade das 286 ocorrências vinculadas
   à nova imagem e decisões restritas de risco; não promover pela simples
   ausência de pin corrigido ou por npm ter zerado.
2. **CI remoto:** quando solicitado, enviar o commit e conferir o run do SHA
   efetivo. Resolver a limitação de proteção por Pro ou exceção explícita;
   nenhuma opção foi aprovada por silêncio.
3. **Qualificação MCP/workload:** completar os cinco MCPs restantes, métodos,
   cancelamento em voo/limitações e cenários D-S2-06 na referência KVM 4.
   O perfil Notes é evidência de compatibilidade da fixture, não limite final.
4. **Operação e retornos:** após segurança/qualificação e dentro do escopo
   operacional, preparar upgrade/rollback e reconciliação com backup, identidade
   e dados preservados; atualizar os planos dependentes com resultados reais.

A revisão e o commit pedidos para esta pausa não autorizam retomar a execução,
fazer push ou operar produção. Validação deste fechamento é documental; os
resultados válidos acima são reutilizados, sem novos builds ou scans.

## 14. Retomada e qualificação — revisão 6.6 (2026-11-03)

Bill solicitou seguir a execução deste plano, encerrando a pausa de §13. A base
é `007b0ac2625f5640601e0412e9ada1488a47b90b`, inicialmente limpa. Este lote
acrescenta o harness operacional
[`mcp-profile-qualification.ts`](../../../positronic/tests/mcp-profile-qualification.ts)
e este registro; não altera código do produto, lock, catálogo, pins ou inputs
OCI. As evidências de build/scan/smoke 6.5 são reutilizadas para o mesmo artefato;
não se declara novo build, scan ou suíte ampla. Não houve commit, push, release,
instalação nativa, deploy, restart de produção ou uso de credenciais reais.

### 14.1. A-005 — aplicabilidade vinculada ao artefato

A candidata continua `41a3974d698d`, Engine ID
`sha256:57997897995e31148f911c33e8e65597bff44f9bf7bff80d622c149e1e3e2b55`,
config ID do scanner
`sha256:36cc990d8765d67ecfa3876dd57d54cc38392a5992c5625b6a9272421ec92280`.
Os hashes de `trivy.json`, `debian-triage.json`, `image-inspect.json` e
`artifact-identity.json` foram conferidos contra o manifesto 6.5. A inspeção nova
executou somente esta imagem, sem rede, como UID 10001, rootfs RO, cap-drop ALL
e NNP; enumerou arquivos/pacotes, `/proc/self/status`, fstab e dependências ELF.
Não revalidou todo o tar nem substituiu os 342 hashes do bundle anterior.

`debian-applicability.json` preserva **286/286 ocorrências, 154 IDs, 29 fontes**,
com pacote/versão, ambas as identidades OCI, avaliação, fundamento, evidência e
URL por ocorrência. O programa confere a cobertura exata contra o scan e falha
se um componente declarado ausente aparecer ou as pré-condições diferirem.

| Avaliação técnica | Ocorrências / IDs distintos | Resultado e limite |
|---|---|---|
| Componente específico ausente | **31 / 17**; 3 High, 14 Medium, 14 Low | CLIs curl, bzip2recover, attr/acl; homed/oomd/journald; nghttpx; componentes KDC/admin Kerberos; nops/mdb_load; nscd e plugin DIGEST-MD5 não estão na enumeração. A conclusão se restringe aos CVEs/componentes enumerados no JSON, não à família inteira de bibliotecas. |
| Arquitetura diferente | **2 / 1**, Low | `CVE-2026-97399` trata do caminho Power8; a candidata é amd64. |
| Pré-condições privilegiadas bloqueadas no perfil | **36 / 4**, High | `CVE-2026-76642`, `CVE-2026-78408`, `CVE-2026-78409`, `CVE-2026-78410`: mount/nsenter exigem condições ausentes no UID 10001, capabilities efetivas e bounding zeradas, NNP=1 e fstab sem entradas. Não é correção do código nem conclusão sobre host/root irrestrito. |
| Caminho de execução e risco ainda pendentes | **217 / 132**; 12 High, 88 Medium, 109 Low, 8 Unknown | Há orientação por domínio e referência individual ao gatilho do scan; não há prova de ausência de chamada nem dispensa. Inclui bibliotecas efetivamente usadas por ferramentas do agente. |

As avaliações de ausência foram confrontadas com fontes primárias, incluindo
[curl CLI](https://curl.se/docs/CVE-2026-12064.html),
[systemd-homed](https://security-tracker.debian.org/tracker/CVE-2026-16742),
[nghttpx](https://security-tracker.debian.org/tracker/CVE-2026-58055),
[mdb_load](https://security-tracker.debian.org/tracker/CVE-2026-22185) e
[Power8](https://security-tracker.debian.org/tracker/CVE-2026-97399).
As demais referências específicas estão no JSON. Não foram transformadas em
VEX, waiver ou aceite de risco. O scan permanece com **286 ocorrências**;
**A-005 continua impedindo promoção**.

**Presença de caminhos relevantes confirmada:** `infocmp` existe; `cp`/`tar`
carregam libacl; `git-http-push` carrega libexpat e libcurl-GnuTLS;
`git-remote-http` carrega libcurl-GnuTLS, GSS/Kerberos e LDAP. Portanto ausência
do executável curl ou do servidor LDAP não elimina os CVEs de suas bibliotecas.
Archive::Tar também está instalado. Os 12 High restantes requerem análise
restrita dos 7 IDs de acl, curl, expat (2), Perl, SQLite e ncurses.

**Cobertura de componentes embutidos:** a sonda do `/usr/local/bin/bun` da imagem
identificou SQLite **3.53.0**, com FTS5 habilitado. Isso é distinto do pacote
Debian libsqlite3 e não está qualificado por “zero findings npm”. O core importa
`bun:sqlite`; o schema FTS5 encontrado em `positronic-memory-graphify` usa o
detalhamento padrão, sem `detail=none`. O
[CVE-2026-119373](https://security-tracker.debian.org/tracker/CVE-2026-119373)
exige uma combinação específica de tabela, rowids e consulta; não foi executado
exploit nem demonstrada essa cadeia nas APIs do produto. A versão observada e
os consumidores exigem ampliar o inventário/triagem de SQLite embutido, sem
transferir a versão do binário Bun para todos os add-ons ou declarar
explorabilidade automática. Uma consulta somente em memória ao Bun 1.4.4 já
instalado mostrou SQLite 3.53.4/FTS5; subir a versão por número, sem conferir a
biblioteca e o patch efetivos, não comprovaria correção. Nenhum pin foi alterado.

**Sequência de fechamento de A-005 (revisão 6.8).** Não é necessária uma decisão
de risco antes da triagem. Para cada CVE encontrado no artefato identificado,
primeiro registrar presença e versão do componente, caminho vulnerável,
pré-condições do ataque, evidência de uso/exposição e controles efetivos no
perfil pretendido. Priorizar os 12 High restantes e ampliar a análise para o
SQLite embutido no Bun; concluir também as demais 217 ocorrências ainda sem
disposição.

Depois da análise, dispor cada CVE para esta identidade de imagem por uma destas
vias: (1) corrigir o input vulnerável, reconstruir e repetir SBOM/inventário e
scan; (2) demonstrar que o CVE não se aplica ao artefato, mantendo a evidência
específica; ou (3) se ainda aplicável e não corrigido, apresentar o risco
residual a Bill para decisão explícita de aceitar ou rejeitar. Aceite não pode
ser inferido do silêncio nem estendido a outros CVEs ou imagens. A aceitação e
as conclusões formais de aplicabilidade devem seguir R-07: VEX por CVE vinculado
ao image ID exato e assinado pelo owner. Decisão técnica de não aplicabilidade
não é aceite de risco.

As 36 ocorrências cujas pré-condições são bloqueadas pelo hardening só podem
receber essa conclusão enquanto o perfil efetivo da candidata mantiver UID não
privilegiado, capabilities removidas, NNP e demais condições verificadas; isso
não cobre operação como root ou fora desse perfil. Qualquer mudança no artefato
exige revalidar a identidade e as disposições correspondentes. A-005 fecha após
todo o scan ter disposição documentada, as correções aplicáveis serem
requalificadas e os VEX/aceites de owner necessários estarem registrados. Até
lá, a candidata não pode ser promovida.

### 14.2. A-007/A-011/X01 — matriz real em fixtures isoladas

Foi aplicada a skill
[`mcp-docker-workflow`](../../../positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md).
O harness usa `ManagedServers`, `ManagedStdioTransport`, `McpCatalog.callTool`
com auditoria de resultado e o SDK **1.32.1 da aplicação**, Bun **1.3.14**.
Cada ensaio cria HOME/registro/autorização por image ID próprios e diretório de
dados sintéticos; não copia o registro nem os secrets de produção. Todos usam
rede none, rootfs RO, cap-drop ALL, NNP, 0,5 CPU, shares 256, 64 PIDs e limite
de memória sem swap adicional. Runtime e discovery têm comandos idênticos.

| MCP / image ID (prefixo; integral no bundle) | Métodos seguros exercitados em stdio | Interrupção após envio e conexão | Memória ociosa / teto ensaiado |
|---|---|---|---|
| Notes / `c1f36791f649` | Initialize, quatro lists, resource estático, prompt, `notes_get_status` | **5/5** reusos passaram | 49,48 MiB / 256 MiB |
| Weather / `680872039a8f` | Initialize, quatro lists, resource estático, prompt, `weather_get_status` | **5/5** reusos passaram | 52,99 MiB / 256 MiB |
| OSM / `805b81ae60cb` | Initialize, quatro lists, resource estático, prompt, `osm_get_status` | **5/5** reusos passaram | 53,38 MiB / 256 MiB |
| Khan Calendar / `e67abbecf0be` | Initialize, quatro lists, resource estático, prompt, `khan_get_status` | **4/5** reusos; perda da conexão na quinta tentativa | 66,10 MiB / 256 MiB |
| Deep Research / `52dc1bed7a89` | Initialize, quatro lists, prompt e erro esperado de `research_get_context` para UUID inexistente | **0/1**; perda da conexão após a primeira interrupção | 138,40 MiB / 768 MiB |
| AgentMail / `636909633313` | Startup recusado sem credenciais; nenhum método MCP qualificado | Não exercitado | Sem amostra |

“Quatro lists” significa tools, resources, resource templates e prompts; listas
vazias contam somente como resposta válida do método. Não foram lidos os
templates `research://{topic}`, que iniciariam trabalho de pesquisa. O erro de
sessão inexistente do Research verifica contrato de erro, não inferência ou
pesquisa bem-sucedida. O OSM exigiu `USER_AGENT`/`FROM_HEADER` públicos explícitos;
seu cache permaneceu sintético. Nenhum email, nota real ou evento foi criado.

**Falha de cancelamento registrada:** as imagens Khan Calendar e Deep Research
perdem a conexão em uma corrida entre resposta e `notifications/cancelled`.
O trace contém somente direção, tempo, IDs e métodos. No Calendar, o stderr
mostra `AssertionError: Request already responded to` no SDK Python dentro de
FastMCP 3.4.11; no Research, a aplicação encerra com erro de TaskGroup, sem
expor a mesma causa interna. A falha é intermitente: ensaios preliminares
também mostraram um reuso bem-sucedido; ele não invalida as reproduções negativas.
No harness final/SDK 1.32.1, Calendar falhou na quinta interrupção e Research
na primeira. O audit registrou resultados **uncertain** e falha de lifecycle,
preservando o contrato do produto; não há qualificação de continuidade nessas
duas imagens. Reparo/rebuild e novo ensaio dos MCPs afetados permanecem necessários
para garantir continuidade após cancelamento; não foi suprimida a notificação.

Nos três servidores que responderam, os cinco aborts comprovam rejeição no
cliente e reuso naquela amostra, **não** parada do handler, rollback, cancelamento
de trabalho prolongado ou total deadline sob progresso contínuo. SSE e HTTP
mantêm somente a evidência sintética anterior; não foram qualificados nestes
MCPs. As amostras de memória foram colhidas após métodos seguros e antes dos
aborts, não medem pico ou o workload D-S2-06. Não se somam esses tetos de fixture
como orçamento final do deployment.

Todos os ensaios, inclusive os negativos, confirmaram cleanup pelo ownership do
gestor e ausência de containers da fixture. A observação final preserva os seis
nomes/imagens de produção vistos no início, todos em execução; nenhum comando
do lote os reconfigurou, parou ou substituiu. Ensaios preliminares com SDK
1.32.2 hoisted na raiz foram excluídos da matriz final; a resolução do harness
foi corrigida para o SDK do package e o typecheck focal passou.

### 14.3. Evidência, validação e próximos passos

Bundle deste lote:
`/home/bill/positronic-evidence/oci-41a3974d698d-stage2-6.6/`.
O manifesto `evidence-sha256.json` cobre **34 arquivos**, incluindo seis
resultados com o mesmo hash de harness, traces sem payload, logs exclusivamente
sintéticos, audits das fixtures, sonda/inspeção do core, triagem e seus programas.
SHA-256 do manifesto:
`d58ec186f8d4c34e354279c635c5311bf94ef44a5c6255b6755f469b669decf2`.
Não inclui as HOMEs/credenciais geradas nem duplica tar, scan ou tracker do bundle
6.5. Harness SHA-256:
`9ba3e95acc183ef539eb3fb45b3a97189c3a910a9adb2f2613e6b2029735d1f6`.

Validação: ensaios reais acima; typecheck focal via `bun typecheck --project`
executado de `packages/opencode`, com a configuração preservada no bundle;
conferência de cobertura/hashes da triagem e `git diff --check`. Nenhuma fonte
incorporada ou fronteira de dependência do produto mudou; não se exige regenerar
catálogo, ADR ou imagem para acrescentar o harness de qualificação.

O saldo permanece **6 ações com aceite técnico local**, **5 parciais** e X01
parcial. Pendências concretas:

1. **A-005:** executar a triagem técnica antes de solicitar decisões de risco;
   concluir os 217 casos sem disposição, incluindo as bibliotecas embutidas,
   começando por SQLite. Só apresentar a Bill os riscos aplicáveis que não forem
   corrigidos, por CVE e image ID, conforme §14.1. Os 36 casos condicionados ao
   hardening não são dispensa para host/root. Não promover por npm zerado ou pela
   classificação técnica dos outros 33 casos.
2. **A-007:** corrigir/requalificar a continuidade de Calendar/Research após
   cancelamento; qualificar AgentMail em fixture isolada usando as referências de
   credenciais verificadas e, conforme autorização de Bill, enviar um único email
   de teste para `bill.kopp.dev@gmail.com` (§14.5). A configuração de produção
   não deve ser ampliada para habilitar envio.
3. **A-011/X01:** perfis e hardening estão implementados; qualificação de sizing
   no KVM 4 e deploy/reconciliação em VPS foram retirados do escopo atual por
   Bill. Não solicitar acesso nem executar essas operações (§14.5).
4. **A-010:** enviar o SHA pertinente quando solicitado e conferir pela GitHub
   CLI o run, SHA completo, conclusão e resultado de todos os jobs aplicáveis.
   A proteção automática de branch foi dispensada por Bill em §14.4, conforme a
   estratégia do Percival; isso não dispensa a execução nem a análise do CI.
5. **A-008:** promoção, instalação, upgrade/rollback e reconciliação em VPS estão
   fora do escopo atual. Preservar o registro da candidata e não executar deploy;
   retomar essa etapa somente se o escopo for reaberto por Bill (§14.5).

O coordenador IaC recebe somente resumo e link a esta seção; seus registros
preexistentes e os retornos dos outros projetos devem ser preservados.

### 14.4. A-010 — estratégia de CI remoto e GitHub CLI (revisão 6.7)

Bill determinou seguir para o Positronic a estratégia usada no projeto Percival:
manter `main` sem proteção automática de branch, sem habilitar GitHub Pro, e usar
o resultado do GitHub Actions como evidência técnica ligada ao SHA avaliado. A
exceção à proteção automática fica explicitamente registrada para A-010. O CI
continua obrigatório como verificação; um run falho, cancelado, incompleto ou de
outro SHA não fecha o gate.

A verificação remota será operada pela GitHub CLI (`gh`): após o push autorizado
do commit pertinente, consultar os runs do workflow `check`, acompanhar a
conclusão e registrar o SHA completo, URL/ID do run, conclusão e estado de cada
job aplicável. A branch protection não é pré-requisito para essa execução ou
para a leitura dos resultados.

Bill informou que a GitHub CLI está instalada, autenticada e disponível para uso
com acesso ao repositório. A autenticação foi confirmada nesta revisão com
`GH_CONFIG_DIR=/home/bill/.config/gh gh auth status`, para a conta
`bill-kopp-ai-dev`, com escopo `repo`. O contexto padrão de configuração do
ambiente reporta token inválido; usar `GH_CONFIG_DIR=/home/bill/.config/gh` nas
chamadas `gh` deste checkout. O token não foi registrado nem copiado. A
autenticação disponível não altera os gates de A-005, A-007, A-008 ou A-011.

Esta revisão registra a estratégia e confirma o acesso à CLI; não executou
push nem workflow remoto. O SHA pertinente e seu resultado de CI continuam
pendentes em A-010.

### 14.5. Escopo VPS e credenciais AgentMail (revisão 6.9)

**VPS, A-008, A-011 e S2-AP-X01.** Por decisão de Bill, deploy em VPS está
totalmente fora do escopo desta execução. Não acessar nem implantar no KVM 4;
remover do backlog ativo a medição do workload nessa máquina, promoção/upgrade/
rollback de uma instalação em VPS e reconciliação dos containers de produção
nessa VPS. A referência técnica e o perfil inicial de KVM 4 em §9.1 permanecem
como dados de planejamento; não são autorização nem pendência desta execução.
A-011 mantém os hardening e perfis já implementados. Sizing que dependa da VPS e
as operações reais associadas ficam diferidos, sem bloquear o trabalho local
restante. Reabrir essa frente exige mudança explícita de escopo.

**AgentMail, A-007.** A verificação local encontrou
`/home/bill/.positronic/mcp/secrets/agentmail.env` como arquivo regular,
proprietário `bill`, modo `0600`; as variáveis `AGENTMAIL_API_KEY` e
`AGENTMAIL_INBOX_ID` estão presentes e não vazias. A configuração gerenciada do
AgentMail aponta para esse arquivo, montado read-only em `/app/.env`. Nenhum
valor secreto foi lido para a resposta, copiado ou registrado no plano. Isso
confirma a presença/configuração das credenciais, mas ainda não comprova que a
autenticação remota seja válida.

A instalação global atual está ativada, mas seu allowlist contém somente
`mail_get_inbox_info`, `mail_get_draft`, `mail_get_version`, `mail_get_thread` e
`mail_get_status`; não autoriza envio. Bill autorizou usar
`bill.kopp.dev@gmail.com` — endereço que declarou ser seu — como único
destinatário de um email de teste da qualificação AgentMail com o agente. Para
executá-lo, usar fixture isolada com HOME/registry próprios, montar o arquivo de
credenciais existente somente para leitura e habilitar a ferramenta de envio
apenas nessa fixture. Não ampliar o allowlist da instalação global nem enviar
para outros destinatários. Confirmar o resultado do envio sem registrar chaves,
conteúdo de credenciais ou dados desnecessários da mensagem. O teste autenticado
e o envio ainda estão pendentes; a autorização do destinatário não significa que
tenham sido executados.

## 15. Execução local — revisão 6.10 (2026-11-03)

Bill solicitou seguir a execução do plano. A base observada foi
`a9f2ab1fbbb3983689d8b290a7048eececedebb1`, já presente em `origin/main`;
somente este plano estava modificado no início. A execução mantém a retirada
de VPS/KVM 4 de §14.5 e a autorização de um único email a Bill. Não houve
commit, push, publicação, instalação/restart nativo ou alteração de instalação
MCP existente neste lote. Todos os novos containers foram fixtures próprias.

### 15.1. A-007 — reparos e qualificação MCP

A inspeção do SDK Python **MCP 1.30.0** nas imagens confirmou a corrida de
[RequestResponder](https://github.com/modelcontextprotocol/python-sdk/issues/2416):
`cancel()` pode completar a requisição antes de `respond()`, cujo assert encerra
o servidor; o caminho inverso também pode produzir resposta terminal duplicada.
Foram construídas três imagens derivadas, offline, sem atualizar dependências.
O patch torna ambos os caminhos terminais idempotentes. Não suprime a
notificação de cancelamento nem promete rollback de operações.

Fontes reproduzíveis em
[`positronic/tests/fixtures/mcp-stage2`](../../../positronic/tests/fixtures/mcp-stage2/README.md).
O reparo exige versão 1.30.0 e correspondência única dos trechos afetados;
`/stage2-patch.json` registra os hashes antes/depois. Os demais labels OCI
herdados descrevem a imagem-pai, não uma release nova desses projetos.

| MCP | Imagem-pai | Imagem de qualificação, ID completo |
|---|---|---|
| Khan Calendar | `e67abbecf0be` | `sha256:84c8fcd4e2ceff427b14f6117f89e70c95a43c084e370795f3be99491b1f1604` |
| Deep Research | `52dc1bed7a89` | `sha256:f3e6faea36085f5a772c5159a9a524d4cc976dd6ea1ed5085bf9911f9fa43444` |
| AgentMail | `636909633313` | `sha256:31c2a13a9070e0c1ed5a87262e8dd5f9af5287123153666609cfc1a3e3e2174c` |

Os IDs completos dos pais, inspect e hashes dos patches estão em
`mcp-images.json` no bundle de §15.5. A autorização dessas imagens existe
somente nos registros das fixtures. Não houve atualização dos repositórios
fonte dos MCPs, distribuição das derivadas ou troca de imagens em produção.

**Negativos e positivos:** `check.py` reproduziu o assert na imagem Calendar
original. Na corrigida, passaram as três sequências: cancel→respond,
respond→cancel e cancel→cancel, com uma única resposta terminal e atendimento
da próxima requisição na mesma sessão real do SDK. Pelo harness Positronic,
Calendar e Research corrigidos passaram **25/25 interrupções após envio e
reusos cada**, incluindo initialize, lists, prompt e resource estático quando
oferecido. As evidências Notes/Weather/OSM de §14.2 continuam válidas para suas
imagens inalteradas. Não se reexecutaram essas qualificações sem delta.

**AgentMail autenticado e envio:** o arquivo de credenciais existente foi
montado read-only na fixture; seu conteúdo e o stderr autenticado não foram
persistidos. A leitura `mail_get_inbox_info` confirmou autenticação. O ensaio
passou pelo `ManagedServers`, transporte gerenciado e `McpCatalog.callTool`
da aplicação, com SDK JS **1.32.1** e Bun **1.3.14**.

A inspeção encontrou retry automático no SDK HTTP de AgentMail, apesar da
ferramenta não usar seu decorator de retry. `check_send.py`, com servidor HTTP
503 local e dados sintéticos, confirmou **três POSTs na imagem original** e
**um POST na corrigida**. A derivada desabilita retries especificamente no
`mail_send_email`; outros métodos não receberam alteração nessa política.

A fixture verificou o reparo por hash antes de montar credenciais/habilitar
envio e gravou um journal exclusivo antes do despacho. Foi feita **uma chamada
de envio**, para **`bill.kopp.dev@gmail.com`**, assunto
**“Positronic Stage-2 — teste autorizado do AgentMail”**, sem anexos, cc ou bcc.
A API devolveu `message_id`/`thread_id`, preservados no journal privado do bundle.
Esse resultado comprova aceitação pela API, sem confirmar entrega no Gmail.
Nenhuma tentativa posterior de envio foi feita; os ensaios seguintes foram de
leitura. O allowlist global de produção continua com os cinco métodos de leitura
registrados em §14.5. Não repetir o email em outro diretório de evidência.

AgentMail preservou a conexão nos **5/5 aborts de `mail_get_version`** do ensaio
com envio, e todas as fixtures atingidas confirmaram cleanup. Essa prova não
cancela um envio real: a ferramenta de envio não foi abortada. O harness final
valida arquivo regular, não symlink, owner corrente e permissões privadas antes
de usar a referência. Não houve Session com inferência de um LLM neste lote;
a evidência cobre o caminho MCP de produção invocado pelo harness, com essa
limitação explícita.

**Research com trabalho real e serviços externos simulados:** o worker real
da imagem executou o pipeline contra HTTP OpenAI/search/HTML sintético em outro
container. Não foram usadas chaves de inferência reais. O primeiro ensaio no
host falhou por falta de conectividade bridge→host, confirmada em sonda isolada;
foi substituído por comunicação entre containers, sem abrir portas no host.
Esses negativos são diagnóstico, não aceite funcional.

| Cenário stdio/Research | Resultado |
|---|---|
| Conclusão acima de 30s | **48,417s** para `research_deep`; contexto, fontes e relatório válidos; resource `research://fixture%20research` consumiu cache sem repetir inferência. Dois POSTs de inferência no total, zero embeddings. |
| Cancelamento após alcançar o upstream | **12,675s** até a interrupção do cliente; worker observado antes e nenhum worker após cleanup; leitura subsequente passou. |
| Timeout interno, limite 12s | **12,075s**; erro de limite interno, worker encerrado e conexão reutilizável. |
| Prazo total do cliente, com progresso | **30,033s**, apesar de notificações periódicas de progresso; cliente rejeitou, worker foi encerrado e leitura subsequente passou. |

O perfil efetivo continuou rootfs RO, cap-drop ALL, NNP, 0,5 CPU, shares 256 e
64 PIDs. Calendar/AgentMail usam teto ensaiado de 256 MiB e Research de 768 MiB;
a rede bridge foi habilitada apenas onde autenticação/upstream local exigiam.
Isso não é orçamento de produção nem sizing de VPS. HTTP/SSE nos servidores
reais permanecem sem qualificação própria; os testes sintéticos anteriores dos
transportes mantêm apenas seu escopo documentado. Cancelamento observado do
worker não comprova reversão de efeitos externos.

### 15.2. A-010 — CI remoto observado e correções locais

A GitHub CLI confirmou `main` sem branch protection no SHA
`a9f2ab1fbbb3983689d8b290a7048eececedebb1`. O workflow
[check, run 41693001778](https://github.com/bill-kopp-ai-dev/alternative-positronic/actions/runs/41693001778)
terminou com **failure**:

| Job | Resultado observado |
|---|---|
| Monorepo sources and runtime boundary | Falhou em Boundary regressions; gestor MCP e status do fork ficaram skipped. Catálogo, documentação e typecheck passaram antes da falha. |
| Application regressions (0/4) | Falhou em ACP lifecycle e Journal. |
| Application regressions (1/4) | Falhou em ACP prompt content e provider header-timeout. |
| Application regressions (2/4), (3/4) | Success em ambos. |

Os logs mostraram que `bun --cwd positronic/tests test ...` resolve o script
`test` da raiz, pois o diretório não é package. O workflow agora executa esses
testes a partir de `packages/opencode`, preservando o guard da raiz.

O runner agora executa arquivos CLI em lotes individuais e limita os demais a
quatro ou ao número de CPUs disponíveis. Mantém concorrência interna um,
deadlines, sharding e todos os arquivos de teste. Os timeouts de startup/EOF
vistos no CI são compatíveis com disputa de recursos; o novo run ainda precisa
confirmar o efeito no runner hospedado. Nenhum timeout foi ampliado neste lote.

O erro SSE revelou também um caminho real de compatibilidade: provider-utils
pode envolver o timeout antes do primeiro evento em `APICallError`, marcado
não retryable. `ProviderError.parseAPICallError` agora reconhece somente as
causas tipadas de timeout conhecidas e preserva sua mensagem/metadado/retry.
Duas regressões determinísticas cobrem os wrappers; o teste SSE exige o mesmo
contrato nos dois caminhos. A ADR 0044 e o catálogo da família build-support
foram atualizados pelo fluxo suportado. Não se trocou pin ou lock.

A-010 permanece parcial: os resultados remotos acima são do SHA anterior ao
delta local. Não houve push nem novo run deste lote.

### 15.3. A-008 — build de trabalho e qualificação OCI local

Como houve alteração de runtime, foi produzido novo artefato pelo wrapper
canônico, com `--allow-dirty` e provenance completa. Essa opção identifica um
**build de trabalho**, não uma release/candidata aceita de fonte limpa.

| Identidade | Valor |
|---|---|
| Base Git | `a9f2ab1fbbb3983689d8b290a7048eececedebb1` mais patch local/inputs registrados |
| Source-tree | `7d6fb3502723` (hash integral no build record) |
| Tag local | `positronic:dev-a9f2ab1fbbb3-dirty-7d6fb3502723` |
| Engine image ID | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| Config ID / scan ImageID | `sha256:d756ab81b9a68c182f77137c4fa81f65e5c4d551088877a33193fe1a50573889` |
| Runtime / plataforma | Bun 1.3.14 / linux/amd64; pins Debian e npm preservados |
| Provas | Hash da configuração no tar igual ao ImageID do scan; RootFS igual ao Engine; layers presentes; **20 checks OCI passaram**, incluindo recriação, SQLite, seed, ownership e ausência de escrita fora do HOME da fixture |

O tar e os metadados de build estão no bundle, com o patch e hashes dos inputs.
Não se instalou esse artefato, nem se alterou o binário nativo em execução.
A candidata de fonte limpa de §13 continua como registro histórico separado.

### 15.4. A-005 — scan atual e ampliação da triagem

Trivy **0.76.1**, DB atualizada em **2026-11-03T19:16:30Z**, baixada em
**2026-11-03T20:53:10Z**, scan offline sobre o tar exato de §15.3. Há SBOM OCI e
SBOM do executável ligada ao image ID/source-tree, com **491 componentes npm**;
o inventário de build mantém **2670 identidades**. O lock e as identidades npm
coincidem com §13, e o novo scan npm registra **zero findings**.

Debian permanece com **286 ocorrências / 154 IDs**: **0 Critical, 51 High,
102 Medium, 126 Low e 7 Unknown**. Os mesmos CVEs/pacotes/versões de §14 estão
presentes. A única mudança de severidade na nova DB é
`CVE-2026-119377`, de Unknown para Low, em `libsqlite3-0`.

A sonda na nova imagem revalidou UID 10001, capabilities efetivas/bounding
zeradas, NNP, fstab e ausência dos componentes específicos. As classificações
técnicas foram recalculadas para a identidade nova: **31 por componente ausente,
2 por arquitetura, 36 condicionadas ao hardening, 217 ainda sem disposição**.
Nenhuma dessas classificações virou VEX ou aceite de risco. Foram conferidos
hashes idênticos de dez componentes relevantes entre as duas imagens, incluindo
Bun, SQLite Debian, Expat, ACL, libcurl e ferramentas relacionadas.

A análise dos **sete IDs High que compõem 12 ocorrências** agora registra as
pré-condições e a prova ainda necessária, sem inferir explorabilidade só pela
presença do pacote:

| CVE / domínio | Condição que ainda precisa ser rastreada ou corrigida |
|---|---|
| [CVE-2026-54369 / ACL](https://security-tracker.debian.org/tracker/CVE-2026-54369) | Chamador de API de pathname em caminho controlado por atacante; cp/tar carregam libacl. O perfil sem root não prova segurança de toda operação sobre caminhos/dados acessíveis. |
| [CVE-2026-8458 / libcurl](https://curl.se/docs/CVE-2026-8458.html) | Reuso Negotiate no mesmo host/porta/credenciais com serviços diferentes. Git carrega libcurl/GSS; ainda falta provar ou excluir a seleção de serviços nos consumidores suportados. |
| [CVE-2026-117610 / Expat](https://security-tracker.debian.org/tracker/CVE-2026-117610) | Subparser de entidade externa e primeiro chunk vazio não final. Linkage do Git WebDAV não comprova que esse subparser seja usado. |
| [CVE-2026-118370 / Expat](https://security-tracker.debian.org/tracker/CVE-2026-118370) | XML de múltiplos GiB e mais de 2^30 atributos. Exige verificar limites por consumidor; UID não privilegiado não corrige corrupção de memória. |
| [CVE-2026-9538 / Perl](https://security-tracker.debian.org/tracker/CVE-2026-9538) | Archive::Tar lê tamanho exagerado de entrada em archive não confiável; o módulo e Perl estão disponíveis a subprocessos. |
| [CVE-2025-69720 / ncurses](https://security-tracker.debian.org/tracker/CVE-2025-69720) | Parser de terminfo do `infocmp`, presente; falta restringir/provar os inputs efetivos. Não generalizar o bug para toda operação de libtinfo. |
| [CVE-2026-119373 / SQLite](https://security-tracker.debian.org/tracker/CVE-2026-119373) | FTS5 `detail=none`, rowids negativos e prefix MATCH. O schema de memória usa detail padrão e inserts vinculados; isso não cobre toda admissão de databases/SQL por consumidores ou shell. |

O inventário distingue por medição **Bun/SQLite 3.53.0**, source ID
`4525003a53a7fc63ca75c59b22c79608659ca12f0131f52c18637f829977f20b`, de
**libsqlite3 Debian 3.46.1**. Ambos habilitam FTS5. Bun também habilita
FTS3/FTS3_PARENTHESIS e R-Tree, mas **não ENABLE_SESSION**; a biblioteca Debian
habilita SESSION. Isso sustenta uma avaliação restrita de ausência da extensão
no Bun para `CVE-2026-119379`, `CVE-2026-50812` e `CVE-2026-50813`, mantendo os
findings Debian separados. Os demais IDs SQLite conhecidos exigem revisão de
versão/patch/caminho. Não se executou exploit ou database malicioso.

`high-review.json` projeta os 14 IDs SQLite do scan para investigação do
componente embutido, com fontes e limites; não é inventário exaustivo de novos
advisories nem prova da versão de SQLite eventualmente estática nos quatro
add-ons nativos. Seus hashes/ldd continuam inventariados separadamente.
**A-005 segue aberta; não há decisão de risco a pedir antes de concluir as provas
pendentes, nem autorização para promover este build.**

### 15.5. Evidências e verificações

Bundle: `/home/bill/positronic-evidence/oci-a9f2ab1fbbb3-stage2-6.10/`.
O manifesto `evidence-sha256.json` identifica os arquivos de build/scan/smoke,
qualificações, fontes retidas das provas aceitas, traces sem payload, auditorias e logs do
CI. Exclui todas as HOMEs/registries das fixtures, arquivos de credenciais e
cache da DB; preserva os metadados e o hash da DB usada.
São **130 arquivos**, SHA-256 do manifesto:
`309ad01057b2a84e93d3ad39f8ee574d80d8762cc063d40e664b3aa41b497d99`.

Verificações locais afetadas: **51 testes provider/sessão, 7 ACP, 2 Journal,
22 fork/dependências, todos passando**; typecheck de `packages/opencode` e do
harness focal passou; verify/arquitetura passou com 26 patches. O novo smoke OCI
passou 20 checks. A suíte ampla anterior é reutilizada somente para os inputs
inalterados; não se declara execução ampla nova nem CI verde para o delta.
Os avisos de whitespace no diff dos patches gerados são linhas de contexto do
formato de patch, sem whitespace novo nas fontes editadas.

### 15.6. Saldo ao final da execução local

Na revisão 6.10 havia **seis ações com aceite técnico local e cinco parciais**. As falhas
reproduzidas de continuidade Calendar/Research foram corrigidas **nas derivadas
identificadas**, e o requisito de credenciais/envio AgentMail foi exercitado no
caminho MCP descrito. Isso não promove as imagens nem fecha toda A-007.

1. **A-005:** concluir os caminhos/provas das 217 ocorrências ainda sem
   disposição, incluindo inventário/aplicabilidade das bibliotecas embutidas.
   Só então apresentar riscos aplicáveis não corrigidos a Bill por CVE/artefato,
   conforme §14.1. Reutilizar a equivalência verificada quando válida; revalidar
   o que mudar. Nenhum waiver geral.
2. **A-007:** consolidar as correções nas fontes/releases dos MCPs antes de
   qualquer distribuição, qualificar a integração de Session/LLM e manter explícitas as limitações dos
   transportes reais.
   O email autorizado já foi enviado e não deve ser repetido. Nenhuma instalação
   global recebe habilitação de envio ou nova imagem por consequência do teste.
3. **A-008/A-011/X01:** preservar a provenance e os perfis locais. Deploy,
   upgrade/rollback, reconciliação e sizing no KVM 4/VPS seguem fora do escopo
   atual, sem solicitação de acesso ou pendência operacional dessa VPS.

## 16. Fechamento de A-010 — CI remoto no SHA enviado (2026-11-03)

Após o push autorizado do commit `97b3b58211a7089131b9124dfcf2f96aca4008bb`,
a GitHub CLI autenticada confirmou o run [41719342785](https://github.com/bill-kopp-ai-dev/alternative-positronic/actions/runs/41719342785)
do workflow `check`, evento `push`, no mesmo SHA completo. O run concluiu em
`success` em 2026-11-03 às 21:21:45 UTC.

| Job aplicável | Resultado |
|---|---|
| Monorepo sources and runtime boundary | success |
| Application regressions (0/4) | success |
| Application regressions (1/4) | success |
| Application regressions (2/4) | success |
| Application regressions (3/4) | success |

Os cinco jobs aplicáveis passaram. Junto à exceção documentada de branch
protection (§14.4) e à identidade/qualificação local registrada em §15.3, isso
fecha **A-010 para este delta**. Não implica publicação, pull anônimo, release
limpa ou promoção. O saldo passa a **sete ações com aceite técnico local e
quatro parciais**: A-005, A-007, A-008 e A-011; X01 mantém as limitações de
escopo descritas em §14.5.

## 17. Retomada da triagem técnica A-005 (2026-11-03)

Bill autorizou seguir a recomendação de concluir a triagem das **217 ocorrências
sem disposição**. A base técnica continua sendo o scan offline do artefato de
trabalho identificado em §15.3: Engine ID
`sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`,
config/scan ID
`sha256:d756ab81b9a68c182f77137c4fa81f65e5c4d551088877a33193fe1a50573889`.
Não se reaproveita disposição entre IDs de imagem. A pesquisa abaixo não alterou
o artefato, os pins, a DB de Trivy, nem criou VEX ou aceite.

### 17.1. Sete IDs High / 12 ocorrências

As fontes primárias foram conferidas contra as versões registradas no scan.
Elas confirmam que os gatilhos descritos são reais para as versões presentes;
logo, a triagem não pode encerrá-los apenas por severidade baixa, tamanho do
input ou hardening. O valor `HIGH` abaixo é o do scan Trivy deste artefato; o
advisory do curl, por exemplo, classifica CVE-2026-8458 como Low, diferença que
não altera as pré-condições técnicas nem autoriza descartá-lo.

| CVE / ocorrências | Confirmação nas fontes primárias e evidência do artefato | Estado técnico após esta revisão |
|---|---|---|
| CVE-2026-54369 / ACL — 1 | O tracker Debian descreve traversal por symlink nas funções pathname de libacl e informa `acl 2.3.2-2` vulnerável em Trixie; o artefato contém `libacl1 2.3.2-2+b1`, e cp/tar carregam libacl. | O perfil sem root bloqueia a escalada a root prevista no advisory; ainda não demonstra que operações same-UID com caminhos controlados sejam seguras nem exclui consumidores privilegiados em outros perfis. Mantido condicional e sem disposição. |
| CVE-2026-8458 / libcurl — 1 | O advisory curl limita a condição a Negotiate, mesmo host/porta/credenciais e conexão viva; afeta até 8.20.0, com correção em 8.14.2 na série 8.14. A imagem contém libcurl-GnuTLS `8.14.1-2+deb13u7`, carregada pelos helpers HTTP do Git. | Não foi demonstrado que todos os consumidores/configurações Git e shell excluam Negotiate ou nomes de serviço distintos. Mantido condicional; a diferença de severidade upstream não encerra o finding Trivy. |
| CVE-2026-117610 / Expat — 1 | O tracker Debian confirma o crash em subparser de entidade externa ao receber input inicial vazio não final; Expat `2.9.0-1~deb13u1` é vulnerável. O helper Git WebDAV carrega libexpat. | A linkage não demonstra que esse helper configura external-entity subparser, e ainda faltam traçar consumidores XML e chunking. Mantido condicional. |
| CVE-2026-118370 / Expat — 1 | O tracker Debian confirma overflow com documento de múltiplos GiB e mais de 2^30 atributos; a mesma versão instalada é vulnerável. | Não há limite de memória/input por consumidor comprovado no artefato; o perfil de qualificação observado não basta para provar esse limite. Mantido condicional. |
| CVE-2026-9538 / Perl — 4 | O tracker Debian descreve alocação sem limite em `Archive::Tar` com tamanho declarado no header; `5.40.1-6+deb13u1` é vulnerável e o módulo existe na imagem. | Não se encontrou prova de limite/rejeição de archive em todo consumidor suportado. GNU tar não é a implementação atingida, mas isso não exclui chamadas ao módulo Perl. Mantido condicional. |
| CVE-2025-69720 / ncurses — 3 | O tracker Debian restringe o overflow ao CLI `infocmp`; a versão Trixie `6.5+20250216-2` está vulnerável e `/usr/bin/infocmp` existe na imagem. | Não foi possível excluir invocação com terminfo controlado no shell/projetos. A conclusão não se estende a toda operação de libtinfo, mas o finding permanece sem disposição. |
| CVE-2026-119373 / SQLite — 1 Debian | O tracker Debian exige FTS5 `detail=none`, rowids negativos e prefix MATCH; a libsqlite Debian `3.46.1-7+deb13u2` está vulnerável e FTS5 está habilitado. | O schema do produto inspecionado cria FTS5 com detalhe padrão, grava por parâmetros e não executa `MATCH` nesse caminho. Isso não cobre a biblioteca Debian em outros consumidores ou uso direto pelo shell; mantido condicional. |

As verificações de código para SQLite foram feitas em
`packages/positronic-memory-graphify/src/sqlite-adapter.ts`: o schema não usa
`detail=none`; os pontos de escrita em `memory_node_fts` usam statements
preparados. Nenhuma consulta FTS5 `MATCH` aparece no caminho de runtime
auditado. Isso é evidência de não alcance da combinação exigida no schema atual,
mas não é conclusão para bancos externos, scripts do usuário ou a biblioteca
Debian em consumidores ainda não identificados.

O inventário `sqlite-embedded.json` continua separado do finding Debian: Bun
1.3.14 carrega SQLite 3.53.0 com FTS5; o código do produto usa `bun:sqlite`.
Os mesmos limites de schema/query foram observados para o caminho de memória,
mas não se atribui a versão do Bun a add-ons nativos nem se presume que os
demais CVEs SQLite afetem aquela build. Os 14 IDs SQLite do scan Debian ainda
precisam ser comparados individualmente com o SQLite embutido e os add-ons.

### 17.2. Primeira amostra de severidade menor — 10 IDs / 13 ocorrências

Foram também conferidos os avisos Debian para Coreutils, Dash, Diffutils e Git,
com versões e descrições do scan. A amostra mostra por que o status textual do
scanner/tracker precisa ser reconciliado com o gatilho do CVE, pacote binário e
caminho real. Os casos abaixo seguem sem disposição até a verificação do
consumidor e do comportamento do runtime.

| IDs / ocorrências | Condição técnica observada no advisory | Evidência ou lacuna no artefato |
|---|---|---|
| CVE-2017-18018 / Coreutils — 1 | Advisory descreve `chown`/`chgrp` recursivo `-R -L` até a versão 8.29; tracker Debian marca `9.7-3` vulnerável, classifica como unimportant e anota neutralização pelo kernel. | Artefato tem Coreutils `9.7-3`, acima da faixa textual; é necessário reconciliar o status Debian com o upstream e com o kernel do perfil antes de classificar. |
| CVE-2025-5278, CVE-2026-56391, CVE-2026-56392 / Coreutils — 3 | Respectivamente `sort` com chave tradicional e dados crafted; `uniq -w` com input multibyte; `unexpand -t` com tab stop grande. Trixie `9.7-3` permanece vulnerável no tracker para os três. | São ferramentas no ambiente; argumentos e dados podem vir do projeto/agente. Não há remoção dessas ferramentas nem prova de que todos os chamadores excluem os gatilhos. |
| CVE-2026-102473, CVE-2026-102474 / Dash — 2 | O primeiro requer build sem `fnmatch` libc e padrão de glob com backtracking; o segundo fornece escape Unicode específico a `printf`/`echo %b`. Trixie `0.5.12-12` está vulnerável no tracker. | Dash é `/bin/sh`; o estado de build do `fnmatch` ainda precisa de prova. O segundo gatilho pode ser enviado em argumento/script. Nenhum foi descartado. |
| CVE-2026-53910 / Diffutils — 1 | Overflow em `diff3` com mapeamento de linhas e output crafted; o próprio advisory registra que os mantenedores contestam impacto além de crash. | A ferramenta existe; falta ligar ou excluir chamadas em merge/execução de shell e avaliar o modo de geração do diff. Mantido aberto. |
| CVE-2018-1000021, CVE-2022-24975, CVE-2024-52005 / Git — 6 (`git` e `git-man`) | Os avisos descrevem, respectivamente, mensagens ANSI de servidor antigo, semântica/documentação de `--mirror` disputada, e sideband ANSI em operações remotas. Debian marca Trixie `2.47.3-0+deb13u1` vulnerável/unimportant nos três. | Os avisos envolvem terminal e interação com repositórios remotos, usos suportados pelo shell. Para CVE-2018-1000021, a faixa textual upstream termina em 2.15.1, mas o tracker atual ainda marca Trixie vulnerável; essa divergência requer análise do consumidor/terminal. As ocorrências `git-man` também precisam ser reavaliadas contra o conteúdo de documentação e a regra de mapeamento do scanner. |

Fontes primárias: [tracker CVE-2017-18018](https://security-tracker.debian.org/tracker/CVE-2017-18018),
[CVE-2025-5278](https://security-tracker.debian.org/tracker/CVE-2025-5278),
[CVE-2026-56391](https://security-tracker.debian.org/tracker/CVE-2026-56391),
[CVE-2026-56392](https://security-tracker.debian.org/tracker/CVE-2026-56392),
[CVE-2026-102473](https://security-tracker.debian.org/tracker/CVE-2026-102473),
[CVE-2026-102474](https://security-tracker.debian.org/tracker/CVE-2026-102474),
[CVE-2026-53910](https://security-tracker.debian.org/tracker/CVE-2026-53910),
[CVE-2018-1000021](https://security-tracker.debian.org/tracker/CVE-2018-1000021),
[CVE-2022-24975](https://security-tracker.debian.org/tracker/CVE-2022-24975) e
[CVE-2024-52005](https://security-tracker.debian.org/tracker/CVE-2024-52005).

### 17.3. Resultado (registro histórico da revisão 6.12)

Esta rodada conferiu 17 IDs (os sete High e dez da amostra seguinte), totalizando
25 ocorrências; **não converteu nenhuma em `not affected` nem em risco aceito**.
O inventário de execução confirma caminhos relevantes em alguns componentes,
mas os caminhos exatos, limites por consumidor e exposição do shell seguem em
aberto. Permanecem **217 ocorrências / 132 IDs sem disposição** no scan; essa
contagem não diminuiu. As ocorrências `git-man` duplicadas estão incluídas até
concluir a correspondência pacote/conteúdo. Não foi solicitada decisão de risco,
pois ainda não há lista técnica final de riscos aplicáveis e não corrigidos.

**Atualização da revisão 6.14 (§19):** a triagem por caminho agora enumera os
132 IDs únicos que compõem as 217 ocorrências pendentes, com não aplicabilidade
técnica restrita ao consumidor observado e os riscos condicionais separados.
O JSON original continua preservado com `ownerDisposition=not-recorded`; nenhum
VEX/aceite foi gravado. Os próximos passos não são outra varredura geral: Bill
decide os CVEs da tabela §19.2 que quer manter, ou indica que devem ser
removidos/restringidos para remediação; em seguida registrar as disposições e
requalificar qualquer imagem alterada.

## 18. Reconciliação do tracker Debian — A-005 (2026-11-03)

Para decidir se um rebuild Trixie resolveria o bloqueio sem alterar a base,
reconciliei cada par CVE/source package das **286 ocorrências / 154 IDs** do
artefato §15.3 contra o snapshot local do Debian Security Tracker
(`/home/bill/positronic-evidence/debian-security-tracker.json`, SHA-256
`2a1657cb284989a2c0af34f21aac534cf29bf289a3b12bd88d7b05dd24707fda`).
O inventário de entrada é o `debian-applicability.json` do bundle 6.10 (SHA-256
`6065167e031be912c6434c56beb3605c5a6f8c8ffd824ed41740d6f01481402e`).
Resultado: os **154/154 IDs constam como `open` em Trixie**, sem `fixed_version`
registrada para essa release. No `forky`, 61 constam como `resolved` e 93 como
`open`; trocar a release-base, por si só, também não zeraria os findings e
exigiria nova qualificação completa de compatibilidade e do artefato. A consulta
é restrita ao snapshot do tracker datado de 2026-11-02; as fontes primárias
consultadas nesta retomada confirmaram, por exemplo, que ACL 2.4.0 e Perl
5.42.3 corrigem CVEs relevantes, mas Trixie permanece vulnerável/postponed
([Debian ACL](https://security-tracker.debian.org/tracker/CVE-2026-54369),
[Debian Perl](https://security-tracker.debian.org/tracker/CVE-2026-9538)).

**Resultado operacional:** não há atualização de pacote Trixie apontada pelo
tracker para esses 154 IDs; não alterei pin/snapshot ou imagem por uma atualização
sem correção identificada. As 31 avaliações de componente ausente, 2 de
arquitetura e 36 condicionadas ao perfil continuam limitadas às provas já
descritas em §14.1; não as converti em VEX nem aceite de risco. Para os 217
registros restantes, a triagem de paths de chamada pode reduzir a lista a
findings demonstravelmente inalcançáveis e identificar os aplicáveis, mas não
pode declarar risco residual aceito em nome do owner. **A-005 permanece aberta**
até (a) corrigir findings aplicáveis quando houver correção compatível ou
mitigação técnica comprovável, e (b) registrar uma disposição específica de
Bill para qualquer risco residual aplicável, por CVE e image ID; não há waiver
genérico. Nenhuma promoção foi realizada.

## 19. Triagem de caminhos de execução — A-005 (2026-11-03)

Esta triagem está vinculada somente à imagem de trabalho de §15.3:
`sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`
(config ID `sha256:d756ab81b9a68c182f77137c4fa81f65e5c4d551088877a33193fe1a50573889`).
O inventário continua sendo o `debian-applicability.json` do bundle 6.10; esta
seção registra evidência adicional, sem reescrever o scan nem afirmar correção.
Reconsultei também o Debian Security Tracker atual em
`2026-11-03` local / `2026-11-04T00:35Z` UTC; SHA-256 do JSON baixado para
conferência: `b988723f65331355720fb768cc57522a7031d6f8b8d48f56bf76b022fc175504`.
Os **154 pares únicos CVE/source package** do scan continuam `open` em Trixie,
sem `fixed_version`. A atualização confirma §18, mas não substitui a triagem de
caminhos abaixo. As entradas do tracker para [Expat](https://security-tracker.debian.org/tracker/source-package/expat),
[GnuTLS](https://security-tracker.debian.org/tracker/source-package/gnutls28),
[Perl](https://security-tracker.debian.org/tracker/source-package/perl) e
[tar](https://security-tracker.debian.org/tracker/source-package/tar) confirmam
que os CVEs ainda abertos não têm pacote corrigido em Trixie.

### 19.1. Não aplicabilidade sustentada pelo caminho observado

| CVE(s) | Conclusão técnica para a imagem identificada | Evidência/limite |
|---|---|---|
| `CVE-2017-18018`, `CVE-2018-1000021`, `CVE-2018-20796`, `CVE-2019-9192`, `CVE-2022-0563`, `CVE-2005-2541`, `CVE-2018-5709`, `CVE-2024-26458`, `CVE-2024-26461` | Não afetado pela versão instalada | As descrições limitam esses defeitos às versões anteriores às instaladas ou a versões exatas anteriores: coreutils 9.7, Git 2.47.3, glibc 2.41, util-linux 2.41.5, tar 1.35 e krb5 1.21.3. O rótulo `open` do tracker não estende a faixa afetada. |
| `CVE-2022-24975` | Não é vulnerabilidade de código no artefato | O apontamento é documentação de `--mirror` e disponibilidade de conteúdo removido; foi contestado como comportamento intencional do Git. Não identifica gatilho de execução vulnerável na imagem. |
| `CVE-2026-12064`, `CVE-2026-86410`, `CVE-2026-92390` | Não afetado: binário curl ausente | A imagem não contém a CLI curl. Git chama libcurl diretamente, sem executar o código específico da CLI descrito nesses CVEs. |
| `CVE-2025-10966`, `CVE-2025-15079`, `CVE-2025-15224`, `CVE-2026-87865`, `CVE-2026-9547` | Não afetado no consumidor Git | O helper Git limita libcurl a HTTP/HTTPS/FTP/FTPS; não habilita SFTP/SCP/libssh, wolfSSH ou callback `CURLOPT_SSH_KEYFUNCTION`. libcurl está ligado ao backend GnuTLS. |
| `CVE-2025-14017`, `CVE-2026-13608` | Não afetado no consumidor Git | Git não habilita LDAP/LDAPS nos helpers HTTP; a presença de libldap não constitui um servidor LDAP nem caminho SASL LDAP. |
| `CVE-2026-10536`, `CVE-2026-107929`, `CVE-2026-18924`, `CVE-2026-9080`, `CVE-2026-92391` | Não afetado no consumidor Git | A revisão do Git 2.47.3 não encontrou stream dependencies, callback de socket/event, handle share para HTTP/2 server push, pausa em callback de socket ou construção MIME via API. O helper usa a interface easy do libcurl. |
| `CVE-2026-80229`, `CVE-2026-82208`, `CVE-2026-87866` | Não afetado: backend TLS diferente | libcurl instalado usa GnuTLS, não OpenSSL 3 provider ou wolfSSL, exigidos por esses CVEs. |
| `CVE-2026-86409`, `CVE-2026-87862`, `CVE-2026-87863`, `CVE-2026-87864`, `CVE-2026-92389`, `CVE-2026-9545` | Não afetado no helper Git | Git não configura AWS SigV4, HSTS, `CURLOPT_CRLF` ou TFTP/IMAP/POP/SMTP; limita HTTP a 1.1/2, sem HTTP/3 early data. |
| `CVE-2026-8458` | Não afetado no consumidor Git observado | Git define autenticação Negotiate possível, mas não configura nomes de serviço GSS distintos; a condição do CVE exige reutilização entre serviços diferentes. Não há servidor GSS acceptor no artefato. |
| `CVE-2026-117610` | Não afetado no parser Git observado | O CVE exige subparser de entidade externa e chunk inicial vazio não-final. A revisão de `http-push.c` não encontrou criação/configuração de parser de entidade externa nem reset do parser. |
| `TEMP-0841856-B18BAF` | Não afetado no perfil de execução | O tracker descreve escalada para outro usuário por bash; no perfil não há caller privilegiado de bash, UID é 10001 e NNP bloqueia a concessão de privilégio por setuid. |
| `CVE-2026-119371`, `CVE-2026-119372`, `CVE-2026-119373`, `CVE-2026-119374`, `CVE-2026-119375`, `CVE-2026-119376`, `CVE-2026-119377`, `CVE-2026-119378`, `CVE-2026-119379`, `CVE-2026-119591`, `CVE-2026-50812`, `CVE-2026-50813`, `CVE-2025-70873`, `CVE-2021-45346` | Não afetado pelo caminho de banco do produto | Bun inclui SQLite 3.53.0; não há add-on `.node`/`.so` com SQLite nem link do executável a `libsqlite3-0`. O produto usa suas tabelas próprias, FTS5 em detalhe padrão e parâmetros vinculados; não cria FTS3/RTree/SESSION, não usa extensão ZIP, nem as consultas/padrões de rowid, MATCH, authorizer, substr ou changeset descritos. `CVE-2021-45346` também é anterior à versão Debian instalada. Isso não cobre scripts SQL arbitrários invocados manualmente no shell. |
| `CVE-2026-97399` | Não afetado: arquitetura | Imagem `linux/amd64`; o caminho afetado é a otimização Power8. |
| `CVE-2026-107928`, `CVE-2026-92388` | Não afetado no helper Git | Os gatilhos são WebSocket GnuTLS e FTP wildcard `LIST` com reutilização/clone de handle. Git não habilita WebSocket nem emite wildcards FTP nesse helper. |
| `CVE-2011-3374`, `CVE-2013-4392`, `CVE-2023-31437`, `CVE-2023-31438`, `CVE-2023-31439`, `CVE-2026-15059`, `CVE-2026-16742`, `CVE-2026-40228` | Não afetado: componentes/serviços ausentes do caminho | `apt-key` não é chamado pelo runtime; não há daemon/binary systemd-homed, oomd ou journald na imagem. `libsystemd` transitiva não executa os serviços descritos. Rootfs read-only e UID 10001 permanecem parte do perfil. |
| `CVE-2015-3276`, `CVE-2017-14159`, `CVE-2017-17740`, `CVE-2020-15719`, `CVE-2026-22185` | Não afetado no caminho LDAP | `slapd`, `mdb_load` e módulos de servidor não estão presentes; Git/libcurl não habilita LDAP/LDAPS. Não há consumidor cliente OpenLDAP TLS no caminho Positronic identificado. |
| `CVE-2018-5709`, `CVE-2026-107708`, `CVE-2026-107778`, `CVE-2026-11850` | Não afetado: serviços Kerberos ausentes | KDC/kadmind e backend LDAP KDB não estão presentes; Git usa cliente GSS, não as rotinas KDC, banco Kerberos ou `gss_accept_sec_context` de serviço acceptor descritas. |
| `CVE-2026-13757`, `CVE-2026-18938` | Não afetado: canal RPC indisponível | A imagem não executa servidor/socket RPC p11-kit nem consumidor desse canal; `CVE-2026-18938` também é restrito a 32 bits e o artefato é amd64. |
| `CVE-2026-58055` | Não afetado: executável específico ausente | O finding é de `nghttpx` proxy; a imagem não contém `nghttpx`. libnghttp2 cliente não executa o caminho do proxy. |
| `CVE-2026-54411` | Não afetado no fluxo de autenticação do produto | O runtime não chama `pam_userdb`; autenticação Positronic Basic/Bearer não usa PAM. Não há serviço de login de rede. |
| `CVE-2007-5686`, `CVE-2024-56433`, `TEMP-0628843-DBAD28`, `TEMP-0517018-A83CE6` | Não afetado no perfil observado | Não há `sshd`/uso de `btmp`; shadow-utils está em 4.17.4 (fora da faixa até 4.17.0); a conclusão do TEMP de `su` fica bloqueada por UID 10001/NNP; TEMP sysvinit é caminho de instalador, não runtime. |
| `CVE-2026-54369`, `CVE-2026-54370`, `CVE-2026-54371`, `CVE-2026-42250`, `CVE-2026-107161` | Não afetado no caminho privilegiado/plugin descrito | Nenhum caller ACL executa como root; CLI `getfacl`/`setfacl`/`chacl`, `getfattr`/`setfattr`, `bzip2recover` e plugin DIGEST-MD5 ausentes. `CVE-2026-54369` é especificamente escalada via caller privilegiado; o processo observado não tem essa autoridade. |
| `CVE-2026-102010`, `CVE-2026-114690`, `CVE-2026-114691`, `CVE-2026-115455`, `CVE-2026-95619` | Não afetado: libstdc++ não está no runtime do produto | Não há `.node`/`.so` C++ em `/opt/positronic`; executáveis Positronic/Git/Bun não carregam libstdc++. O único consumidor instalado observado é apt, que não é invocado pelo serviço e não altera rootfs read-only. |
| `CVE-2010-4756`, `CVE-2019-1010022`, `CVE-2019-1010023`, `CVE-2019-1010024`, `CVE-2019-1010025`, `CVE-2026-19499`, `CVE-2026-19542`, `CVE-2026-5435`, `CVE-2026-6238`, `CVE-2026-6368`, `CVE-2026-6791`, `CVE-2026-84243`, `CVE-2026-89092` | Não afetado pelo consumidor nativo observado | Não foi observada importação/chamada de `glob`, `strfmon`, `tdelete`, `ns_printrr`/`fp_nquery`, `wordexp` ou gettext no executável Positronic; glibc `nscd` não está instalado. Os quatro CVEs 2019 são disputed/upstream tratados como não problema de segurança. |
| `CVE-2026-18374` | Gatilho não controlado por arquivo/projeto | `fopen` está importada, mas os modos observados são constantes do programa; nenhum dado de projeto define a extensão `,ccs=`. |
| `CVE-2026-86805`, `CVE-2026-95818` | Não afetado: execução AT_SECURE/setuid bloqueada | O ataque requer programa setuid/setgid em execução segura com RPATH `$ORIGIN`; NNP=1 impede ganho de privilégio por bits setuid no perfil qualificado. |
| `CVE-2026-27171`, `CVE-2026-85091` | Não afetado pelos consumidores zlib observados | `libz` é carregada, mas não foram encontradas chamadas a `crc32_combine64`/`crc32_combine_gen64` nem sequência não bloqueante `gzwrite`/`gzprintf` nos consumidores distribuídos. O shell pode executar código externo/manual, que não é o caminho do produto. |
| `CVE-2026-113351` | Não afetado no parser Git observado | A condição exige `XML_ParserReset`; não há chamada a reset no `http-push.c` revisado. |
| `CVE-2026-92388` | Não afetado no helper Git | Além de ser FTP wildcard, o código Git usa URLs de transferência determinadas e não configura lista wildcard/reutilização do handle na forma exigida pelo CVE. |

Fontes do Git verificadas: Debian `1:2.47.3-0+deb13u1`, [`http.c`](https://sources.debian.org/src/git/1%3A2.47.3-0%2Bdeb13u1/http.c/), [`remote-curl.c`](https://sources.debian.org/src/git/1%3A2.47.3-0%2Bdeb13u1/remote-curl.c/) e [`http-push.c`](https://sources.debian.org/src/git/1%3A2.47.3-0%2Bdeb13u1/http-push.c/). As conclusões ficam limitadas às implementações e configurações observadas; não são aceite nem VEX assinado.

### 19.2. Riscos residuais identificados

| CVE(s)                                                                                                                                                                                                                                                                                                  | Caminho e gatilho                                                                                                                                                                                                                                                                                                                                                        | Disposição técnica                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CVE-2024-52005` | Mensagem sideband de servidor Git remoto pode conter controles ANSI que Git exibe no terminal. Git é usado com repositórios externos. | Corrigido no produto: a saída de todos os subprocessos do ShellTool é escapada antes de preview, metadata e arquivo de truncamento; mensagens de erro Git/worktree/clone também escapam controles C0/C1. Requalificado no candidato `sha256:6aa582793f942747ef9cd27fbcdccfd51baed29e9bae6935c314bc7d9fd77942`; teste focado e smoke OCI passaram (§20.1). |
| `CVE-2026-118370` | `git-http-push` existe e carrega Expat. Resposta XML de servidor WebDAV hostil com mais de 2^30 atributos pode causar corrupção/crash; exige XML multi-GB. Não é chamado pelo clone Positronic, mas pode ser invocado pelo shell. | Aceite explícito do owner para este CVE no image ID `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; decisão registrada em §20. Não aplicar a outros IDs/imagens. |
| `CVE-2025-66382`, `CVE-2026-115506` | `git-http-push` parseia XML remoto com Expat. Documento de ~2 MiB para slow parse ou DTD/entidades crafted pode consumir CPU; a aplicação não chama esse modo no clone normal, mas o shell permite uso manual. | Aceite explícito do owner para este CVE no image ID `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; decisão registrada em §20. Não aplicar a outros IDs/imagens. |
| `CVE-2011-3389`, `CVE-2026-67693`, `CVE-2026-88647`, `CVE-2026-88648`, `CVE-2026-95184`, `CVE-2026-95209`, `CVE-2026-95210` | GnuTLS está carregada por libcurl e Git usa TLS com servidores remotos. Os CVEs abrangem BEAST em protocolo legado e validação/hostname/usages de certificados. A versão scanner `3.8.9-3+deb13u4` consta vulnerável no tracker Trixie atual; o caminho TLS existe. | `CVE-2011-3389` mitigado no candidato §20.1: Git foi configurado no sistema para TLS 1.2 mínimo e o valor efetivo foi verificado no container. Os seis CVEs de validação GnuTLS permanecem sem correção upstream reconhecida (Debian tracker os marca como não issues de segurança); sem aceitar esses riscos, A-005 não fecha até backport/mitigação alternativa ou decisão explícita do owner. |
| `CVE-2026-9538` | Perl/`Archive::Tar` está instalado e alcançável pelo shell; tar com tamanho declarado multi-GB pode esgotar memória. Código Positronic não importa `Archive::Tar`. | Restrição confirmada no candidato §20.1: intérpretes Perl em `/usr/bin` não têm bit executável. A SBOM/Trivy ainda identifica os pacotes vulneráveis, mas a execução direta está bloqueada no runtime qualificado. |
| `CVE-2025-6141`, `CVE-2025-69720` | ncurses é afetado na versão instalada; `infocmp` existe. Entradas terminfo hostis podem alcançar o parser se um comando as processar. Não há essa chamada no código Positronic. | Aceite explícito do owner para este CVE no image ID `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; decisão registrada em §20. Não aplicar a outros IDs/imagens. |
| `CVE-2026-102473`, `CVE-2026-102474` | `/bin/sh` aponta para dash; dash foi construído sem libc `fnmatch`. O entrypoint executa somente script fixo; `printf`/`echo %b` e padrões de workspace são alcançáveis apenas se scripts/comandos controlados forem executados. Shell tool normalmente inicia Bash, mas comandos/scripts podem invocar `/bin/sh`. | Restrição confirmada no candidato §20.1: `dash` não executa e `/bin/sh` resolve a Bash em modo POSIX. O smoke OCI de 20 checks passou; o scanner continua registrando o pacote, sem afirmar correção da versão. |
| `CVE-2025-5278`, `CVE-2026-56391`, `CVE-2026-56392` | `sort`, `uniq -w` e `unexpand -t` estão disponíveis ao shell e requerem input/opções construídos. Sem chamada direta encontrada no produto. | Aceite explícito do owner para este CVE no image ID `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; decisão registrada em §20. Não aplicar a outros IDs/imagens. |
| `CVE-2026-53910` | `diff3` está disponível; requer diff/output crafted. Sem chamada direta encontrada no produto; Git pode executar fluxos de merge distintos. | Aceite explícito do owner para este CVE no image ID `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; decisão registrada em §20. Não aplicar a outros IDs/imagens. |
| `CVE-2011-4116`, `CVE-2026-15534`, `CVE-2026-82560` | Perl está disponível. O gatilho exige scripts Perl chamando File::Temp com symlinks, regex com sujeito/padrão muito grande ou formatação POD hostil. Código Positronic não usa Perl, mas shell pode executar scripts de projeto. | Restrição confirmada no candidato §20.1: binários Perl em `/usr/bin` sem bit executável; pacote mantido por dependência do Git. Os CVEs ficam condicionais à execução direta do interpretador, bloqueada neste perfil. |
| `CVE-2026-5704`, `CVE-2026-18477`, `CVE-2026-18508`, `TEMP-0290435-0B57B5` | `tar` está disponível. Os gatilhos são arquivo especialmente construído; restauração incremental `X`; flag `--one-top-level`; e helper `rmt`, respectivamente. Não achei uso Positronic de `--incremental`, `--one-top-level` ou `rmt`; `tar` ainda pode ser chamado pelo shell. | `CVE-2026-5704` aplica-se ao caminho automatizado de extração de release e foi mitigado no candidato §20.1: o backport Debian proposto foi aplicado ao GNU tar 1.35 instalado em `/opt/positronic/bin/tar`; `/usr/bin/tar` perdeu execução e o PATH prioriza o binário corrigido. Fixture oficial do patch passou em listagem e extração. O Trivy ainda detecta a versão vulnerável do pacote Debian sem executável, por isso o finding permanece visível no scan. `CVE-2026-18477` (restore incremental `X`), `CVE-2026-18508` (`--one-top-level`) e `TEMP-0290435-0B57B5` (`rmt`) têm seus gatilhos ausentes nas invocações automáticas observadas e ficam condicionais à invocação manual. |
| `CVE-2026-8926` | Git sempre define `CURLOPT_NETRC=OPTIONAL`. O CVE exige `.netrc`, URL com usuário sem senha e credencial diferente para o mesmo host. | Aceite explícito do owner para este CVE no image ID `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; decisão registrada em §20. Não aplicar a outros IDs/imagens. |
| `CVE-2026-11856`, `CVE-2026-19931`, `CVE-2026-8932`, `CVE-2026-9079`, `CVE-2026-86414`, `CVE-2026-80230`, `CVE-2026-80255`, `CVE-2026-82209`, `CVE-2026-92386`, `CVE-2026-92387`, `CVE-2026-94266` | CVEs libcurl com gatilho de Digest entre origins, Negotiate e credenciais vazias, mudança de mTLS, proxy auth, TLS verify desligado com pin, cookie jar/cookies/libpsl, FTP, ou consulta de effective URL com credenciais. Git usa libcurl; várias combinações exigem configuração explícita e FTP é uso manual (wrapper de clone aceita HTTP/S, SSH, git:// e file://). | Combinações de libcurl condicionais mantidas bloqueadas por default conforme decisão do owner. Ausência da CLI curl não é usada para descartar esses IDs; qualquer mudança de configuração reabre a qualificação por CVE/image ID. |
| `CVE-2026-77117`, `CVE-2026-80489`, `CVE-2026-8674` | libc está carregada. Os dois conversores exigem SHIFT_JISX0213/EUC_JISX0213 com buffer dividido; o último exige `resolv.conf`/`LOCALDOMAIN` com search domain longo. Esses não são valores vindos do conteúdo comum de projeto, mas podem vir da configuração local do executor/host. | Condicionais à configuração externa. Manter charset e resolver controlados; alteração hostil reabre a qualificação para este image ID. |
| `CVE-2026-3184` | `login -h` altera o host fornecido antes de passá-lo a PAM_RHOST. A imagem não expõe serviço de login remoto e Positronic não chama `login`; o binário só seria alcançado por invocação manual no shell. | Aceite explícito do owner para este CVE no image ID `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; decisão registrada em §20. Não aplicar a outros IDs/imagens. |

As disposições registradas não mudam a classificação do scanner. Aceites por Bill estão enumerados em §20. CVE-2026-9538 e os findings ncurses permanecem identificados como riscos do pacote mesmo com aceites/resolução de exposição; não devem ser ocultados como “não afetados”.

### 19.3. Fechamento e decisão do owner

Das 217 ocorrências pendentes, 146 ocorrências / 89 IDs foram tecnicamente
classificadas como não aplicáveis ao caminho de produto observado; 71 ocorrências
/ 43 IDs permaneceram aplicáveis ou condicionais. As anotações de Bill na tabela
§19.2 foram convertidas em disposições por CVE, limitadas ao artefato
`sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`.
As decisões de aceite estão registradas individualmente em §20. Elas não alteram
o `ownerDisposition=not-recorded` no bundle externo, que está fora deste
workspace; não é necessário gerar VEX ou assinatura criptográfica para registrar
a decisão de projeto, salvo contrato de distribuição que exija isso.

O candidato requalificado em §20.1 confirma a neutralização da saída e as
restrições de Perl/dash; o backport GNU tar passou seu fixture de regressão e o
smoke OCI passou. Trivy ainda reporta o pacote Debian `tar` vulnerável, mas seu
executável foi desativado e o PATH executa o binário patchado. A-005 permanece
aberta pelos seis CVEs de validação de certificado GnuTLS sem correção upstream
reconhecida e porque os 11 aceites abaixo continuam limitados ao digest
anterior. CVE-2011-3389 foi mitigado com TLS 1.2 mínimo efetivo verificado no
candidato. A confirmação de Bill sobre reaplicar os 11 aceites ao novo digest
está pendente. Nenhuma imagem foi promovida.


## 20. Decisões explícitas de risco residual — A-005 (2026-11-03)

Bill decidiu explicitamente aceitar os CVEs abaixo, cada decisão limitada ao
artefato `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`.
O registro é a decisão de projeto do owner e não altera outros image IDs. O
bundle externo de findings permanece intocado; este plano é o registro técnico
ativo conforme AGENTS.md. Não se exige VEX nem assinatura criptográfica para
esta decisão salvo contrato de distribuição que venha a exigir.

| CVE | Decisão do owner | Artefato |
|---|---|---|
| `CVE-2026-118370` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2025-66382` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2026-115506` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2025-6141` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2025-69720` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2025-5278` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2026-56391` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2026-56392` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2026-53910` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2026-8926` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |
| `CVE-2026-3184` | Aceitar risco residual | `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df` |

Os seis CVEs GnuTLS `CVE-2026-67693`, `CVE-2026-88647`, `CVE-2026-88648`,
`CVE-2026-95184`, `CVE-2026-95209` e `CVE-2026-95210` não foram aceitos: a
consulta atual do Debian Tracker mostra que versões recentes continuam
vulneráveis e que GnuTLS upstream não os considera issues de segurança. `CVE-2011-3389`
foi mitigado com TLS mínimo efetivo 1.2 no candidato §20.1. O backport de
`CVE-2026-5704` agora está integrado à imagem candidata descrita em §20.1; o
scanner continua mostrando o pacote Debian sem executável. `CVE-2026-102473/102474`
estão mitigados no runtime candidato pelo bloqueio de dash e uso de Bash POSIX.
Os demais riscos não aceitos seguem as condições e reaberturas por configuração
indicadas na tabela §19.2.

### Resultado desta execução

- `packages/opencode/src/tool/shell.ts` escapa C0/C1 de cada chunk antes de
  preview, metadata e arquivo truncado; Git/worktree/clone também escapam stderr.
  O teste de shell passou; os 26 testes de clone passaram; `bun typecheck` do
  OpenCode e do pacote projects passou.
- O Dockerfile remove execução de Perl e dash; `/bin/sh` aponta para Bash POSIX.
  O smoke OCI passou em 20/20 checks. Probe confirmou Git funcional e Perl/dash
  retornando permissão negada.
- `positronic-fork.py catalog` regenerou o catálogo e `verify` passou (26 patches,
  7.240 fontes geridas).

| Artefato qualificado | Resultado |
|---|---|
| Build local | Tag `positronic:dev-fab0fd0bff93-dirty-a869d8896287`; commit `fab0fd0bff93a35a1775e4ac4beb22497da5f66a`; source-tree `a869d8896287c65e79d42cd4edccb115e87e27c3febb739e0027ad84e74c1f70`; image ID `sha256:3b04c56f010ab3338e3981512c3845fa80b86f3b190845e5bb44e18445292abf`. |
| Trivy OS | Trivy 0.76.1; DB `UpdatedAt=2026-11-03T19:16:30Z`, baixada `2026-11-04T01:49:33Z`; scan offline do tar exato, SHA-256 `fbd578e86472357c5a9f545281e8a568f786f2426408f9ff1214931b2247c904`; 286 ocorrências / 154 IDs: 0 Critical, 51 High, 102 Medium, 126 Low, 7 Unknown. |
| Aplicação/SBOM | 491 componentes npm no SBOM vinculado ao novo image ID; 3.034 identidades no inventário completo do lock; scan Trivy sem findings npm. Syft runtime SBOM: 4.676 componentes. |
| Identidade das evidências | Bundle `/tmp/positronic-a005-20261103-r2/`; tar `fbd578e86472357c5a9f545281e8a568f786f2426408f9ff1214931b2247c904`; Trivy OS `319e585a5fb9a6907675dde8fdfeabba3df2d29c9a2da661ee4ca8164c45b60e`; Syft `fb1e90d47ddf0b5427ab677f718234690d6b2883adfb93752d54d2a7dff774ec`; aplicação SBOM `74b93f5dbbdf4bdf367a55b76a2cfa359cecc1857be9a71e2a7fa2865f9d2579`; Trivy npm `35515ea47b97052a49943e6e496ba5c8db21178d14faba51f76f2b4799214fc7`; inventário do lock `e9c0749eb3e0bfb69bcff6b079723bf17aa2c419dd70bf3863b0480cac4aa669`. Build é dirty e local, sem release/publicação/deploy. |

### 20.1. Requalificação técnica após o backport de GNU tar (2026-11-03)

O build local atual integra o patch Debian para GNU tar CVE-2026-5704 e configura
Git para exigir TLS 1.2 ou superior (`http.sslVersion=tlsv1.2` no gitconfig
system); o valor efetivo foi conferido dentro da imagem. O
executável `tar` compilado do source Trixie recebe o patch em
`positronic/build/tar-cve-2026-5704.patch` (SHA-256
`1ecc94c524a65ab9daec90401bfeb670dca87aed28e8174117ef293dda29d5de`), é
instalado em `/opt/positronic/bin/tar`, e `/usr/bin/tar` perde permissão de
execução. O PATH da imagem prioriza `/opt/positronic/bin`. O teste de regressão
`extrac26.at` foi executado com o fixture upstream: listagem e extração
retornaram somente `carrier_entry` e `marker.txt`. O smoke OCI existente passou
20/20 checks. Isso comprova a mitigação no caminho executável, mas não remove o
registro do pacote Debian do inventário; Trivy continua reportando seu `tar`
1.35+dfsg-3.1 como afetado por CVE-2026-5704.

| Evidência do candidato atual | Resultado |
|---|---|
| Build local | Tag `positronic:dev-fab0fd0bff93-dirty-4ddb8936a8c1`; commit `fab0fd0bff93a35a1775e4ac4beb22497da5f66a`; source-tree `4ddb8936a8c160574bc3344edcfcf0baec8fc084cd3a8336e4eb12125f0ed285`; image ID `sha256:6aa582793f942747ef9cd27fbcdccfd51baed29e9bae6935c314bc7d9fd77942`. Build record SHA-256 `cc578e0400f740132b388429ba37c580379e4a6ce2b5776e769cbffa9c513577`. |
| Build artifact | OCI image tar `/tmp/positronic-a005-20261103-r3h/candidate.tar`, SHA-256 `219b01040f88ce2016aa8f3cba8928df3c055b8da73c5505c4bc15a97f9d2011`. |
| Trivy OS | Trivy 0.76.1; DB `UpdatedAt=2026-11-03T19:16:30Z`; offline scan do tar acima, JSON SHA-256 `380e43d919393cb463e3761152f1ea032a8cd4755446fe9aca59b25965be06fb`; 286 ocorrências / 154 IDs: 0 Critical, 51 High, 102 Medium, 126 Low, 7 Unknown. CVE-2026-5704 aparece no pacote Debian `tar` 1.35+dfsg-3.1, cujo `/usr/bin/tar` não é executável; o caminho efetivo resolve para o binário patchado. |
| Smoke OCI | 20/20 checks passaram; JSON de resultado SHA-256 `71eaab6e89154e2659665fe00d9757c0aa24f2d5f8a967affc74ba2c17768ed0`. |
| Identidade e escopo | Imagem local dirty; catálogo verificado (26 patches, 7.240 fontes geridas). Sem release, publicação ou deploy. As 11 decisões de aceite registradas acima continuam restritas ao image ID anterior, `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`; não foram transferidas automaticamente para este digest. |

A-005 permanece aberta pelos seis CVEs GnuTLS não aceitos e porque as decisões
de aceitação do novo digest não foram registradas. A resposta de Bill sobre
reaplicar os mesmos 11 aceites está pendente; não há aceite para os riscos
GnuTLS.

A candidata continua sem promoção. O aceite registrado em §20 permanece no
image ID antigo até Bill confirmar se transfere os mesmos 11 CVEs para o digest
novo. O backport tar e a política mínima TLS foram requalificados; A-005 não
está fechada enquanto os riscos GnuTLS permanecerem sem correção ou decisão
explícita do owner.

## 21. Revisão contra o HEAD atual — revisão 6.17 (2026-11-04)

Bill solicitou confrontar este plano com o código atual. Checkout:
`HEAD = 59454d1372597e64b6350b94ebe883aac0e4e92a`, `main` e referência local
`origin/main` no mesmo SHA; worktree inicialmente limpo. Esta revisão inspecionou
os arquivos e o histórico Git, sem executar testes, build, scan ou consulta ao
GitHub Actions. `git diff --check` passou para esta edição documental. Os
resultados de runtime e dos artefatos das revisões anteriores permanecem
restritos aos hashes e ambientes onde foram obtidos.

### 21.1. Confronto com o código

| Área | Estado observado no HEAD | Efeito no plano |
|---|---|---|
| Remediação A-005 | `packages/opencode/src/tool/shell.ts` escapa controles C0/C1 antes de expor chunks do subprocesso; `packages/opencode/src/git/index.ts`, `src/worktree/index.ts`, `positronic-projects/src/clone.ts` e `src/git.ts` também escapam mensagens Git. `positronic/Dockerfile` desativa os executáveis Perl, dash e tar Debian, aponta `/bin/sh` para Bash POSIX, fixa TLS mínimo do Git em 1.2 e instala `/opt/positronic/bin/tar` construído com o patch versionado `positronic/build/tar-cve-2026-5704.patch`. | Build limpo e smoke do HEAD concluídos em §22. A imagem confirmou essas mitigações no runtime. Os seis CVEs GnuTLS não são resolvidos pela configuração TLS 1.2. |
| Proveniência da imagem | §20.1 registra uma imagem dirty baseada no commit `fab0fd0bff93`, com source-tree `4ddb8936…` e image ID `sha256:6aa582793f942747ef9cd27fbcdccfd51baed29e9bae6935c314bc7d9fd77942`. A execução §22 construiu o HEAD `59454d1372597e64b6350b94ebe883aac0e4e92a` em clone isolado limpo, source-tree `af947d0bfee338c504a11cdea2163c33612ee961084d62945abb514484112504` e image ID `sha256:3fdd6a8b9cdf261093ca7f0c7c822895dd9f6584ff733ca49982f3488119117a`. | A evidência de §22 está vinculada ao novo image ID e não substitui nem herda decisões do digest antigo. O bundle está em `/tmp/positronic-stage2-a005-20261104-evidence-retry/`. |
| CI A-010 | `.github/workflows/check.yml` mantém o workflow `check`, permissões `contents: read`, Bun `1.3.14`, testes do gestor e quatro shards da aplicação. §16 comprova sucesso remoto no SHA `97b3b58211a7089131b9124dfcf2f96aca4008bb`, anterior ao HEAD. | A-010 está concluída para o delta daquele SHA. Esta revisão não consultou execução remota para `59454d1372`; a situação do run atual fica sem verificação aqui. O status local `origin/main` igual a HEAD não prova resultado de CI. |
| A-007 / A-011 | A autorização por image ID, lock, políticas e recursos de container referenciados nas seções anteriores seguem presentes no checkout; nenhum delta novo nessas superfícies foi identificado nesta comparação. | Sem alteração de estado: A-007 continua parcial pela qualificação operacional dos MCPs e cobertura de métodos/transporte; A-011/X01 seguem sem sizing de workload real. O acesso à VPS e sizing operacional continuam fora do escopo conforme §14.5. |

### 21.2. Estado consolidado na revisão 6.17 (snapshot histórico)

- A-001/002/003/004/006/009 mantêm os aceites técnicos locais registrados.
- A-005 permanecia parcial naquele snapshot, antes das disposições finais de §23.
  Os 11 aceites de risco continuam vinculados somente ao image ID
  `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`;
  não há transferência para `sha256:3fdd6a8b9cdf261093ca7f0c7c822895dd9f6584ff733ca49982f3488119117a`. Os seis CVEs GnuTLS permanecem sem disposição; não promover nem publicar.
- A-007 permanecia parcial naquele snapshot, antes do fechamento E1–E5 em §33; A-008 permanece
  parcial, sem promoção/instalação/reconciliação de runtime. A-010 tem CI
  comprovado para `97b3b58211a7`, mas não foi revalidada remotamente para o HEAD
  atual nesta revisão. A-011/X01 continuam sem prova de sizing de workload; o
  trabalho na VPS permanece retirado do escopo ativo por §14.5.
- A qualificação de imagem em §22 passou o smoke OCI 20/20, os scans OS/npm e
  a verificação direta das mitigações do runtime. Nenhum teste de pacote foi
  reexecutado nesta ação. Permanecem as disposições de risco por digest; esta
  execução não autoriza promoção, release ou deploy.
- Os estados de A-005, A-007 e A-010 neste snapshot foram superados pelos
  resultados posteriores de §§23, 24 e 33, respectivamente.

## 22. Build limpo e qualificação A-005 do HEAD (2026-11-04)

Execução autorizada por Bill para avançar A-005. O checkout principal manteve
intacta a revisão documental não commitada; o build foi feito em clone isolado
limpo de `HEAD 59454d1372597e64b6350b94ebe883aac0e4e92a`. `positronic-fork.py
verify` passou com 26 patches. O build usa Bun OCI 1.3.14 e plataforma
`linux/amd64`; o primeiro download de dois tarballs npm falhou e a repetição
concluiu com lockfile congelado e íntegro (`bun.lock: OK`, 4.601 pacotes).

| Evidência | Resultado |
|---|---|
| Proveniência | Tag local `positronic:dev-59454d137259`; image ID `sha256:3fdd6a8b9cdf261093ca7f0c7c822895dd9f6584ff733ca49982f3488119117a`; source-tree `af947d0bfee338c504a11cdea2163c33612ee961084d62945abb514484112504`; patch catalog `e4ddfbe3858fe9fc7dda957843fc13cda830afa253671b1ae816ab4df23d8754`; build record SHA-256 `dd988ea6fcdc0c0ffb360ee3e330e1a74b6f89923f1df5938ee56d93048e4b47`. |
| Identidade do artefato | OCI tar `/tmp/positronic-stage2-a005-20261104-evidence-retry/candidate.tar`, SHA-256 `d3dfa621a8ff7936692bc9cc09d46f9112353e1109f1083714cbb846adc06bbf`; labels e revision conferem com HEAD; imagem local, sem release/publicação/deploy. |
| Smoke OCI | `positronic/tests/docker-smoke.py`: **20/20 checks** passaram; arquivo `smoke/smoke.json`, SHA-256 `ae75fc8f4ac6aba797e41b016d21b004acb18ed7c9b4a861bf1cffa5d17caba5`. Inclui read-only, `cap-drop=ALL`, rede sem acesso, UID 10001, saúde autenticada, seed, scaffold/Git/PTY, assets/config, recuperação, SQLite e ausência de escrita fora da HOME sintética. |
| Mitigações runtime | Probe direto passou: Git exige `http.sslVersion=tlsv1.2`; `tar` resolve a `/opt/positronic/bin/tar`; `/usr/bin/tar`, Perl e dash retornam acesso negado; `/bin/sh` executa Bash em modo POSIX. O build confirmou tar GNU 1.35 patchado. |
| Trivy OS | Trivy `0.76.1`; DB version 2, `UpdatedAt=2026-11-04T07:16:25.226375897Z`, download `2026-11-04T11:16:58.868667897Z`, `NextUpdate=2026-11-05T07:16:25Z`. Scan JSON SHA-256 `dde55aaa144d14ff4edf907d0af6fcd3034bd3ed1d3966671813c03acf9ebd15`: 285 ocorrências / 153 IDs únicos; 0 Critical, 52 High, 101 Medium, 125 Low, 7 Unknown. Cinco dos seis CVEs GnuTLS aparecem como affected em `libgnutls30t64 3.8.9-3+deb13u4`; `CVE-2026-95209` não foi emitido pelo scan, embora o [Debian Tracker](https://security-tracker.debian.org/tracker/source-package/gnutls28) continue marcando-o como vulnerable. Não tratar ausência do Trivy como correção. |
| SBOM runtime | Trivy CycloneDX do mesmo OCI tar: 115 componentes; SHA-256 `989a8bea65493f610dd705abf5ef177a90e5e990fb175e93fa6a168674447fcc`. |
| SBOM de aplicação e dependências de build | `stage2-sbom.ts` usou o metafile extraído da imagem e o `bun.lock` do clone que produziu o artefato. SBOM CycloneDX: 491 componentes embutidos, SHA-256 `f2c461effa0cd259d94c711f70e890a19116f2a0ab58d8862f2c606044596030`; inventário total lock/Bun: 3.034 pacotes, SHA-256 `6b3ffd295ed436cc5c8760415eceb925d194f14e809c4f356a6968ba56d5048f`. Scan Trivy do SBOM npm: zero findings, JSON SHA-256 `ab25fdf75a5384a23c1a06e68a685cba4750bfe5906edc5db103ab48c3d39b12`. |
| Estado das decisões no momento da qualificação | Os 11 aceites permaneciam vinculados ao digest antigo e os seis CVEs GnuTLS ainda não tinham disposição. Esse foi o estado antes da decisão posterior de Bill; §23 registra os aceites agora vinculados a este image ID. |

Bundle completo de evidências: `/tmp/positronic-stage2-a005-20261104-evidence-retry/`.

## 23. Disposições finais e fechamento de A-005 (2026-11-04)

Bill aceitou todas as recomendações apresentadas para concluir A-005, incluindo
as pendências técnicas. Esta instrução do owner autoriza registrar as decisões
abaixo para a candidata exata de §22. O registro é restrito a esse artefato e
ao perfil Docker descrito aqui; não autoriza publicação, promoção, release,
instalação ou deploy. Este plano continua sendo o registro técnico ativo; não
foi alterado bundle externo nem criado waiver global, VEX ou assinatura fora
do contrato existente.

### 23.1. Aceites de risco limitados ao artefato

Bill aceitou individualmente os 11 riscos cuja disposição anterior estava
limitada ao digest `sha256:4073b4c7928198a579043123cab595528a4601486f5ed67a59d3942b9d7066df`.
Esta é a transferência explícita para o image ID da candidata §22, não uma
herança automática entre imagens.

| CVE | Caminho já triado em §19.2 | Decisão para a candidata §22 |
|---|---|---|
| `CVE-2026-118370` | Expat em `git-http-push`; XML WebDAV de mais de 2^30 atributos pode causar corrupção/crash. | Aceitar o risco residual para image ID `sha256:3fdd6a8b9cdf261093ca7f0c7c822895dd9f6584ff733ca49982f3488119117a`. |
| `CVE-2025-66382` | Expat no helper HTTP de Git; XML remoto pode provocar consumo de CPU (slow parse). | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2026-115506` | Expat no helper HTTP de Git; DTD/entidades em XML remoto podem provocar consumo de CPU. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2025-6141` | `infocmp`/ncurses pode processar entrada terminfo hostil. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2025-69720` | `infocmp`/ncurses pode processar entrada terminfo hostil. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2025-5278` | `sort` com chave tradicional e dados crafted. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2026-56391` | `uniq -w` com input multibyte. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2026-56392` | `unexpand -t` com tab stop grande. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2026-53910` | `diff3` com mapeamento/output crafted. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2026-8926` | `.netrc` junto a URL com usuário sem senha e credencial diferente para o mesmo host. | Aceitar o risco residual para o mesmo image ID. |
| `CVE-2026-3184` | `login -h` altera o hostname passado a PAM_RHOST; serviço de login não é exposto. | Aceitar o risco residual para o mesmo image ID. |

Também foram aceitos individualmente os seis CVEs ainda marcados vulneráveis
para `gnutls28` no Trixie: `CVE-2026-67693`, `CVE-2026-88647`,
`CVE-2026-88648`, `CVE-2026-95184`, `CVE-2026-95209` e `CVE-2026-95210`,
limitados ao mesmo image ID. Cinco aparecem no Trivy; `CVE-2026-95209` não
aparece no relatório, e sua ausência não foi tratada como correção. O Tracker
Debian classifica esses itens como unimportant, ainda marca a versão Trixie
vulnerável e registra que upstream não os considera issues de segurança; para
`CVE-2026-95209`, a descrição também diz que a classificação é disputada. A
conclusão não presume que o risco seja inexistente: o candidato carrega GnuTLS
por libcurl e Git realiza conexões TLS remotas. `http.sslVersion=tlsv1.2`
continua mitigando `CVE-2011-3389`, mas não corrige os defeitos de validação de
certificados/hostname desses seis itens.

| CVE GnuTLS | Disposição |
|---|---|
| [`CVE-2026-67693`](https://security-tracker.debian.org/tracker/CVE-2026-67693) | Aceitar risco residual no image ID `sha256:3fdd6a8b9cdf261093ca7f0c7c822895dd9f6584ff733ca49982f3488119117a`. |
| [`CVE-2026-88647`](https://security-tracker.debian.org/tracker/CVE-2026-88647) | Aceitar risco residual no mesmo image ID; o finding descreve bypass de verificação de hostname. |
| [`CVE-2026-88648`](https://security-tracker.debian.org/tracker/CVE-2026-88648) | Aceitar risco residual no mesmo image ID. |
| [`CVE-2026-95184`](https://security-tracker.debian.org/tracker/CVE-2026-95184) | Aceitar risco residual no mesmo image ID. |
| [`CVE-2026-95209`](https://security-tracker.debian.org/tracker/CVE-2026-95209) | Aceitar risco residual no mesmo image ID; não consta no Trivy, permanece vulnerable no Tracker e é disputado. |
| [`CVE-2026-95210`](https://security-tracker.debian.org/tracker/CVE-2026-95210) | Aceitar risco residual no mesmo image ID. |

A alternativa técnica considerada foi substituir o Git Debian e seu backend
libcurl-GnuTLS por uma compilação controlada de Git com libcurl-OpenSSL. O
`git` Debian instalado depende de `libcurl3t64-gnutls`; uma troca simples de
pacote não altera essa linkage. O download dos índices de fonte `deb-src` do
snapshot fixado não concluiu no probe de viabilidade, então não foi criado nem
qualificado um Git customizado. Essa não é uma declaração de impossibilidade:
é uma alternativa de manutenção própria e regressão separada, que não foi
escolhida para este artefato após a aceitação explícita do risco residual.

### 23.2. Findings reconciliados e perfil de contenção

O scan §22 tem 153 IDs CVE distintos. A reconciliação de cobertura confirmou
que todos aparecem na análise por componente/caminho em §14.1/§19.2. Os quatro
findings High de `util-linux` agrupados em §14.1 ficam aqui vinculados às
condições verificadas no image ID atual:

| CVE | Pré-condição do advisory | Contenção efetiva no perfil qualificado |
|---|---|---|
| [`CVE-2026-76642`](https://security-tracker.debian.org/tracker/CVE-2026-76642) | Falha do mount helper seguida de hooks privilegiados `X-mount.idmap`/`X-mount.owner` em filesystem pré-existente. | Usuário 10001 sem capabilities; NNP bloqueia elevação por SUID; fstab sem entradas ativas. |
| [`CVE-2026-78408`](https://security-tracker.debian.org/tracker/CVE-2026-78408) | Um operador privilegiado usa `nsenter --join-cgroup` contra target controlado; o descritor privilegiado de `cgroup.procs` sobrevive ao `execve`. | O processo da imagem não tem UID/capabilities para executar a etapa privilegiada; NNP impede escalada por SUID no container. Não cobre ferramentas vulneráveis executadas no host fora do container. |
| [`CVE-2026-78409`](https://security-tracker.debian.org/tracker/CVE-2026-78409) | Entrada de fstab autoriza `X-mount.subdir` em kernel 6.15+, permitindo traversal de symlink intermediário. | Fstab sem entradas ativas, rootfs read-only, capabilities zeradas; tentativa de mount no probe foi recusada. |
| [`CVE-2026-78410`](https://security-tracker.debian.org/tracker/CVE-2026-78410) | Entrada fstab de restricted bind mount usa source/ancestral substituível e opções que alteram owner/group/mode através de mount SUID. | Fstab sem entradas ativas, rootfs read-only, usuário 10001, NNP e capabilities zeradas. |

Probe executado na candidata de §22 com `--read-only --cap-drop=ALL
--security-opt=no-new-privileges:true --network none`: `id` confirmou UID/GID
10001; `/proc/self/status` mostrou `CapPrm=0`, `CapEff=0`, `CapBnd=0` e
`NoNewPrivs=1`; `/etc/fstab` tinha zero entradas ativas e o `mount` de teste
falhou sem privilégio. Saída salva em
`/tmp/positronic-stage2-a005-20261104-evidence-retry/hardening-probe.txt`,
SHA-256 `24c68a20814ada63f74460198ecb8a36162225594613385a4d6abbb5d0d3e8aa`.
Os quatro findings ficam **tecnicamente contidos, não
corrigidos nem aceitos como risco geral**. Essa conclusão só vale enquanto o
perfil for mantido. O Compose canônico já declara `read_only`, `cap_drop: ALL`
e `no-new-privileges:true`; o executor MCP gerenciado aplica cap-drop e NNP.
Os exemplos de execução direta em `positronic/docs/guides/docker-runtime.md` foram
atualizados para incluir NNP. Remover qualquer uma dessas restrições, executar
como root ou adicionar mount/fstab privilegiado invalida esta disposição.

### 23.3. Resultado e limite de fechamento

- Os 11 aceites anteriores foram transferidos explicitamente; os seis CVEs
  GnuTLS receberam aceites individuais para o image ID §22; os quatro High de
  `util-linux` foram qualificados sob o perfil restrito; as demais conclusões
  permanecem nos grupos e condições específicos de §14.1/§19.2. Não há waiver
  geral nem alteração nas classificações do Trivy.
- A candidata não mudou durante este fechamento: seus artefatos, SBOMs, scan e
  smoke 20/20 continuam os de §22. O novo probe e os dados Debian Tracker foram
  anexados a esta decisão; não houve rebuild porque não foi alterado código nem
  conteúdo da imagem. A única alteração adicional de produto é documentação do
  perfil no runbook de runtime.
- A-005 está **fechada para o artefato local e seu perfil de execução declarado**.
  Isso não fecha A-008, não constitui aprovação de publicação nem autoriza
  promoção, release, instalação ou deploy. Qualquer nova imagem, mudança de
  backend TLS ou relaxamento do hardening exige reabrir as disposições aplicáveis
  e vincular a evidência ao novo image ID.

## 24. Consulta do CI remoto de A-010 (2026-11-04)

A GitHub CLI confirmou que `main` remoto apontava para
`2e359d2d2386141fefc2654fe5dedf4e4f1173d4`. O [run 41832672354](https://github.com/bill-kopp-ai-dev/alternative-positronic/actions/runs/41832672354)
do workflow `check`, disparado por push nesse SHA, terminou em **failure**.
Os jobs `Monorepo sources and runtime boundary` e `Application regressions`
0/4, 1/4 e 2/4 passaram; o [shard 3/4](https://github.com/bill-kopp-ai-dev/alternative-positronic/actions/runs/41832672354/job/126583531008)
falhou após verificar 75 arquivos, com um arquivo falho.

Em `test/cli/positronic-memory-cli.test.ts:71`, o teste de mutações antigas
esperava um código de saída diferente de zero e recebeu zero para um dos quatro
comandos exercitados. O log não identifica qual comando da lista produziu esse
resultado; a causa e eventual intermitência ainda não foram estabelecidas.
O sucesso anterior em §16 permanece válido para seu SHA.

Na segunda tentativa do mesmo run e SHA, o shard 3/4 passou em 2026-11-04
às 13:24:50 UTC; os quatro jobs que já haviam passado foram preservados, e o
run terminou em **success**. O teste do arquivo também passou localmente nos
dois backends com Bun 1.3.14 (2/2), e com Bun 1.4.4 (2/2). A repetição
comprova CI verde para o SHA enviado, mas não estabelece a causa da primeira
falha nem uma correção definitiva: não houve mudança de código. Se voltar a
ocorrer, identificar o comando e capturar suas saídas antes de atribuir a causa.

## 25. A-007 — consolidação e revisão da qualificação (2026-11-04)

Bill autorizou executar as ações técnicas de A-007. Esta execução preserva o
escopo de §14.5: sem envio adicional de email, publicação, instalação, alteração
em produção ou acesso à VPS. As alterações nos quatro checkouts estão locais,
sem commit.

### 25.1. Correções nas fontes dos MCPs

- **AgentMail**, base `e64190350a456e788bb9c7c7684751cd3a65f20c`: o handler
  `mail_send_email` desativa o retry do SDK para aquela chamada. Antes da
  correção, uma regressão com cliente SDK real e HTTP 503 simulado observou
  **três POSTs**; após, um POST. O teste antigo com SDK simulado não detectava
  o retry interno. Em checkout isolado, a suíte offline passou **247 testes**, com
  uma integração live ignorada; lint e formatação passaram. O check HTTP local
  existente também passou no estágio builder, sem credenciais.
- **Calendar**, base `d7d9c04f4485eec2f3c0dff64ae66d453586413d`, e
  **Research**, base `2bdd23c92d52dab82ca9ebddfe5b462b736dea44`: os Dockerfiles
  aplicam no build o reparo de cancelamento de §15.1. O mesmo reparo foi
  incluído no build AgentMail. Os scripts exigem MCP Python `1.30.0` e trechos
  únicos, falhando se a dependência divergir; o patch é aplicado à dependência
  no build da imagem, não à `.venv` do host. O issue upstream
  [python-sdk #2416](https://github.com/modelcontextprotocol/python-sdk/issues/2416)
  estava aberto nesta consulta.
- Cada build executa o teste real do SDK para `cancel→respond`,
  `respond→cancel` e `cancel→cancel`, exigindo resposta terminal única e
  continuidade de uma segunda requisição. Os três estágios **builder**
  passaram esses três casos. Lint/formatação dos scripts passaram; testes
  Docker focais passaram no Calendar (**4**) e Research (**37**, um aviso de
  depreciação). Essas verificações não qualificam uma imagem final nem sua
  distribuição. A tentativa de build completo do AgentMail foi interrompida
  após lentidão nos downloads do snapshot Debian; não gerou candidato final.

### 25.2. Correção da prova de cancelamento no Positronic

A execução focal inicial dos testes de `request.test.ts` e
`cancellation-transports.test.ts` revelou que a asserção Bun
`expect(call).rejects.toThrow(...)` aguardava a falha **antes** da linha que
abortava a chamada. Os testes podiam então observar o timeout de 5 segundos,
sem comprovar a interrupção pretendida; dois falharam no timeout padrão.
A sequência agora captura a rejeição sem bloquear, aguarda o início, aborta e
só então verifica erro, resultado incerto e reutilização. Com Bun 1.3.14,
**6/6** passaram, inclusive stdio, Streamable HTTP e SSE; o caso in-memory
concluiu em aproximadamente 20 ms. A evidência histórica daqueles testes
sintéticos deve ser lida com esta correção. O harness das imagens em §15.1 usa
uma captura não bloqueante antes de abortar e não compartilha essa sequência.
Catálogo regenerado, `positronic-fork.py verify` e typecheck de `packages/opencode`
passaram; ADR 0042 inclui os testes na lista de regressão.

### 25.3. Research em HTTP e SSE

A imagem derivada de §15.1 `sha256:f3e6faea36085f5a772c5159a9a524d4cc976dd6ea1ed5085bf9911f9fa43444`
foi iniciada em dois containers descartáveis com chave sintética, portas
publicadas somente em loopback e perfil RO/cap-drop/NNP. Com Bun 1.3.14 e SDK
JS 1.32.1 da aplicação, **Streamable HTTP e SSE** passaram initialize,
`tools/list` (5), `resources/list` (vazia), `resources/templates/list` (1),
`prompts/list` (4) e `research_get_context` com UUID inexistente, retornando o
erro esperado. A [sonda](../../../positronic/tests/fixtures/mcp-stage2/research-http-probe.mjs)
não executa pesquisa, cancelamento, autenticação ou o transporte gerenciado de
stdio. As duas fixtures foram encerradas; os resultados se aplicam à imagem
derivada identificada, não a um build final novo.

### 25.4. Saldo

A-007 continua parcial. Falta concluir builds finais e sua qualificação por
identidade, ampliar a matriz dos servidores reais e executar a prova de Session
com LLM. O runner de Session V2 usa o registro em `packages/core` e ainda marca
resolução de ferramentas MCP como pendente; a integração MCP existente em
`packages/opencode/src/session/tools.ts` não comprova integração automática no
runner V2. Não confundir testes com provedor simulado ou harness direto com
inferência real. O índice real não foi promovido e as imagens em execução não
foram trocadas. As evidências anteriores de §15.1 permanecem vinculadas às
suas imagens derivadas, não aos novos estágios builder.

## 26. Revisão contra o HEAD atual — revisão 6.22 (2026-11-04)

Bill solicitou nova revisão do plano contra o estado real do código. Checkout
inspecionado: `HEAD = f84ccadb44f7e04c59d6825c765379f0c69d2c98`, branch `main`;
worktree inicialmente limpo. Esta revisão foi somente documental: leitura do
código e dos testes existentes, sem execução de testes, build, scan ou consulta
ao CI remoto. Não altera as evidências históricas, que continuam limitadas aos
SHAs e artefatos indicados nas seções de origem.

### 26.1. Confronto de A-007 com o código

| Superfície | Estado observado no HEAD | Efeito no plano |
|---|---|---|
| Runner Session V2 | `packages/core/src/session/runner/llm.ts` materializa definições por `ToolRegistry.Service`, executa chamadas locais e persiste resultados; o checklist ainda deixa pendente a resolução de ferramentas filtradas por política, incluindo MCP. | §25.4 está correto ao dizer que o runner V2 ainda não integra ferramentas MCP automaticamente. A-007 segue parcial nessa frente; a presença do MCP na sessão V1 não prova integração no V2. |
| Requests MCP | `packages/opencode/src/mcp/request.ts` combina deadline total, timeout de inatividade e `AbortSignal`; `src/mcp/catalog.ts` e `src/mcp/index.ts` aplicam isso a chamadas e operações de descoberta. `packages/positronic-mcp-docker/src/request-policy.ts` calcula os perfis de deadline. | Prazos e propagação de cancelamento estão implementados nas superfícies citadas. Isso não prova que cada servidor real respeite cancelamento nem que efeitos remotos sejam revertidos; a matriz operacional pendente em A-007 continua necessária. |
| Gestão de MCP | `packages/opencode/src/mcp/index.ts` conecta descoberta e invocação ao catálogo/configuração; `packages/positronic-mcp-docker/src/managed.ts` mantém autorização, configuração e limites por servidor. | As seções anteriores sobre política e execução gerenciada continuam coerentes com o código. A qualificação de imagens finais identificadas continua pendente conforme §25. |
| Testes de cancelamento | O commit atual é `test(mcp): verify cancellation and record qualification`; §25.2/§25.3 registram os testes focais de transporte e a sonda direta HTTP/SSE. | Esses testes sustentam apenas os transportes e fixtures explicitamente exercitados. Não ampliam a conclusão para todos os métodos MCP nem para chamada de ferramenta iniciada por Session V2/LLM real. |

### 26.2. Estado consolidado na revisão 6.22 (snapshot histórico)

- A-007 permanecia parcial naquele snapshot: prazos e cancelamento estavam implementados nas
  superfícies V1/gerenciadas citadas, mas faltam qualificação dos builds finais,
  cobertura dos métodos/transporte dos servidores reais e integração/qualificação
  de MCP no runner Session V2 com chamada de LLM.
- A-011/X01 permanecem sem sizing por workload real, conforme §21 e §14.5.
- A revisão não encontrou base no código para promover o índice real, trocar
  imagens em execução ou declarar A-007 concluída. Os limites de escopo e as
  disposições de A-005 permanecem inalterados.
- Esse retrato antecede a conclusão de A-007 em §33 e o fechamento de A-005
  em §23; os estados atuais são os registrados nessas seções posteriores.

## 27. Retomada A-007 — builds identificados e integração V2 pendente (2026-11-04)

Bill autorizou prosseguir com a qualificação A-007. Os três checkouts de MCP
foram encontrados limpos nos SHAs abaixo, cada um contendo o reparo de
cancelamento no Dockerfile/build. Nenhuma alteração foi feita nesses repositórios.

| MCP | SHA-fonte | Resultado desta retomada |
|---|---|---|
| Khan Calendar | `731a43572210bce9fee4c3373f9c3ffd8fb54087` | Build completo da imagem local `positronic-stage2-a007-calendar:f84ccadb-731a435`, identidade OCI `sha256:7b0176b5d17cd3979f424e10136b52df405f7ab4f1786453c03ac5525c0dc667`. Os três testes do SDK executados no estágio builder passaram: `cancel→respond`, `respond→cancel` e `cancel→cancel`, cada um com resposta terminal única e próxima requisição atendida. A matriz de runtime desta identidade ainda não foi executada. |
| Deep Research | `b082c1de42b4aafa8cf7f93bbc34390b8dae0c88` | Build iniciado; cancelamento passou os três casos no builder, mas o estágio runtime ficou sem avanço ao baixar pacotes do snapshot Debian, incluindo `libncursesw6`. Build interrompido durante a espera, sem imagem candidata final; falha de pacote não confirmada neste build. |
| AgentMail | `d3cfc6deb56b3c3a0cdd26431c33eb7c17c5ef79` | Build iniciado; cancelamento passou os três casos no builder, mas o estágio runtime falhou ao baixar pacotes do snapshot Debian. Retry fora do sandbox recebeu `HTTP 503 TooManyRequests — No healthy backends` para vários pacotes, incluindo `libncursesw6`; sem imagem candidata final. |

As tags locais antigas `positronic-stage2-a007-{calendar,research,agentmail}:verified`
não são usadas como evidência desta retomada: não foram produzidas pelos builds
acima. A nova imagem Calendar permanece apenas local; não foi promovida,
publicada ou instalada. As falhas de download não foram contornadas alterando
snapshot, versão de pacote ou fonte.

### 27.1. Saldo e próximo trabalho

- **Builds finais:** Calendar tem identidade, mas ainda requer prova de runtime
  e matriz real. Research e AgentMail requerem conclusão de build e qualificação
  do respectivo artefato.
- **Cobertura real:** manter a matriz de §14.2/§15.1 como evidência histórica
  limitada às identidades originais/derivadas ali indicadas. Ampliar métodos e
  transportes nos novos candidatos (incluindo execução, erro seguro e
  cancelamento/reuso onde o servidor suportar), vinculando cada resultado ao
  digest exato. Não repetir envio de email real; validar AgentMail com operações
  seguras de leitura e servidor HTTP sintético para o caso de retry.
- **Session V2:** continua sem adapter MCP registrado no `ToolRegistry.Service`.
  O registro atual materializa tools locais; `packages/opencode/src/session/tools.ts`
  resolve MCP somente no fluxo V1. Ainda é necessária uma integração V2 que
  preserve schema, autorização por servidor/ferramenta, deadline/cancelamento e
  a fronteira Core → Server, seguida de teste do fluxo Session V2 até a chamada
  MCP. A prova solicitada com LLM real ainda não foi executada.
- **Limites:** nenhuma alteração em serviço ativo, índice real, instalação,
  publicação ou VPS. A-007 permanece parcial.

## 28. A-007 — builds finais e qualificação adicional (2026-11-04)

Bill autorizou continuar A-007. Os builds canônicos com os Dockerfiles dos
checkouts identificados em §27 terminaram após nova tentativa do snapshot:

| Servidor | Image ID local | Qualificação desta execução |
|---|---|---|
| Calendar | `sha256:7b0176b5d17cd3979f424e10136b52df405f7ab4f1786453c03ac5525c0dc667` | Em stdio gerenciado, 25 abortos após envio com reuso, leitura de resource e obtenção de prompt; em outra fixture, criação, busca, leitura, prévia e exclusão de evento sintético, com verificação de ausência. Evidências `/tmp/positronic-a007-current/khan-calendar-8tF5yP/` e `khan-calendar-lOFVJV/`. |
| Research | `sha256:3a24a0d428f76454b580a9f8ecb5d2e1bd724ff15b6c7e7cb1d7ae5d00906114` | Stdio gerenciado: pesquisa completa com upstream sintético, getters, relatório e resource template em cache; outra execução interrompeu worker real, verificou encerramento e reuso. Cada uma incluiu cinco abortos/reusos. Evidências `deep-research-cG0HrU/` e `deep-research-SByHwc/` em `/tmp/positronic-a007-current/`. Sondas diretas Streamable HTTP e SSE listaram 5 tools, 0 resources, 1 template e 4 prompts, e receberam erro esperado para pesquisa inexistente; não provaram pesquisa ou cancelamento por HTTP/SSE. |
| AgentMail | `sha256:9ae2e789f19b99b8c04784351bc2eb8a859bfdc644878387e248a313e27c8e56` | Stdio gerenciado, leitura autenticada sem registrar conteúdo e cinco abortos/reusos; nenhum email enviado. Evidência `/tmp/positronic-a007-current/agentmail-VrOnrQ/`. |

As três execuções verificaram identidade do Engine, perfil de hardening e
limpeza dos containers próprios. O harness usou Bun 1.4.4 e SDK MCP 1.32.1;
os resultados não alegam equivalência com outra versão de Bun. As duas
primeiras tentativas dos builds falharam por 504 no `libtcl8.6`; o pacote de
mesma versão obtido do espelho Debian coincidiu com o SHA-256 do índice
assinado do snapshot. Builds diagnósticos com Dockerfiles temporariamente
alterados foram executados; **os IDs acima são dos builds posteriores com os
Dockerfiles originais**, nos quais o próprio snapshot voltou a servir o pacote.
As tentativas Calendar anteriores à correção da fixture falharam por expressão
de data inválida e por uma expectativa errada do texto de exclusão; não são
falhas atribuídas ao servidor.

Os cenários adicionais de prazo total e timeout interno do Research também
passaram, incluindo encerramento do worker e reuso, nas evidências
`deep-research-q4mcLh/` e `deep-research-mXcJqA/`. Na imagem final AgentMail,
`check_send.py` usou o SDK real e servidor HTTP 503 em loopback dentro de um
container sem rede: observou exatamente um POST, sem retry nem envio externo.
O `bun typecheck` de `packages/opencode`, `positronic-fork.py verify` e
`git diff --check` passaram nesta execução.

**Saldo:** a integração MCP com o registro canônico do Session V2 e sua prova
de chamada via LLM real continuam pendentes; os resultados acima não as
demonstram. Não houve promoção, instalação, alteração de serviço ou envio de
email. Resultados de cancelamento rápido comprovam interrupção do cliente e
reuso, não rollback de efeitos remotos.

O [plano detalhado de fechamento A-007](../2026-11-04-a007-mcp-session-v2-plan.md)
organiza essas pendências, suas dependências e critérios de conclusão; este
plano Stage-2 permanece o registro técnico principal dos resultados.

Na análise da integração, o gestor existente usa `InstanceRef` e estado por
diretório, enquanto o runner V2 resolve serviços por `Location`; uma ponte deve
preservar esse contexto e atualizar as ferramentas ao longo da vida da
Location, sem registrar snapshots obsoletos. Uma experiência com
`SchemaRepresentation.fromJsonSchemaDocument` preservou a representação
`additionalProperties: false`, mas `Schema.is` aceitou propriedade adicional;
portanto essa conversão, isoladamente, não comprova validação fiel dos schemas
MCP. Há entradas de provedores configuradas no runtime, sem confirmação nesta
execução de que estejam válidas para uma inferência real.

## 29. A-007 E1 — contrato e composição da integração V2 (2026-11-04)

**Resultado:** E1 concluída como desenho técnico para E2. Bill autorizou a
etapa na conversa; não há decisão adicional do operador. Inspeção sobre
`HEAD f9f9817a62babb200798835d9f98bf62751ad08b`, Bun disponível `1.4.4`.
Já havia alterações no plano principal e em
`positronic/tests/mcp-profile-qualification.ts`, além do plano detalhado não
rastreado; foram preservadas. Esta etapa altera documentação e sua geração,
sem implementar a ponte, executar inferência ou tocar serviços/instalações.

### 29.1. Pontos reais de composição e ownership

| Ponto inspecionado | Contrato escolhido |
|---|---|
| `packages/opencode/src/cli/cmd/serve.ts` → `src/server/server.ts` → `src/server/routes/instance/httpapi/server.ts:createRoutes` | Este é o servidor do produto. Compor a ponte no `buildLocationServiceMap` de `createRoutes`, preservando as extensões atuais de System Context, Memory e Journal. O listener e o web handler desse módulo devem usar a mesma fábrica de composição. |
| `packages/server/src/location.ts` e `src/middleware/session-location.ts` | Requests resolvem `Location.Ref`; requests de sessão usam a localização persistida da sessão. A ponte não usa cwd, header ou projeto ativo de outra sessão para substituir essa localização. |
| `packages/core/src/location-services.ts:buildLocationServiceMap` e `location.ts` | Há um conjunto de serviços por `Location.Ref`, com TTL ocioso de 60 minutos. `Location.Service.directory` é o diretório da Location; `project.directory` não o substitui. O fechamento da Location encerra suas inscrições e listeners. |
| `packages/core/src/session/execution/local.ts` | O coordenador permanece process-global, por Session ID; resolve `session.location` no início do drain e usa o mapa dono. Nenhum serviço MCP ou registry passa a ser construído por sessão. |
| `packages/opencode/src/project/instance-store.ts`, `effect/instance-state.ts` e `mcp/index.ts` | `InstanceStore.load({ directory })` deduplica bootstrap por diretório. `MCP.Service` contém `InstanceState`, cujo cache por diretório possui clientes e finalizadores. Reutilizar esses serviços efetivos, sem criar outro runtime, cache ou cliente para V2. |
| `packages/server/src/routes.ts`, `packages/sdk-next/src/opencode.ts` e CLI debug V2 | São composições genéricas sem gestor MCP da aplicação. A extensão Core tem default vazio; esses caminhos não prometem MCP gerenciado Positronic. Não importar a aplicação no Server/Core para lhes atribuir esse suporte. Qualquer consumidor Positronic que passe a executar V2 fora de `createRoutes` deve reutilizar a fábrica da ponte. |

A implementação será uma ponte em `packages/opencode/src/mcp/location-tools.ts`.
A composição externa de `createRoutes` captura **os objetos efetivos** de
`MCP.Service` e `InstanceStore.Service` já fornecidos pelo grafo da aplicação,
usando `Layer.unwrap`/`Effect.gen`, e passa esses objetos à fábrica da extensão
de Location. A fábrica não declara dependências que reconstruam `MCP.node` ou
o bootstrap V1 dentro do mapa. Isso é necessário porque `MCP.node` hoje não é
um nó global etiquetado: simplesmente adicioná-lo às dependências de cada
Location não constitui prova de compartilhamento. Reutilizar também o mapa
único na composição de `SessionV2` e `SessionExecutionLocal`.

Em cada refresh/chamada, a ponte obtém o contexto carregado pelo
`InstanceStore.load({ directory: location.directory })` e fornece `InstanceRef`
explicitamente aos efeitos do gestor. Não sintetiza `InstanceContext`, não usa
`LocalContext` ambiente e não conserva um contexto antigo após reload. O serviço
e os clientes continuam pertencendo à instância; fechar a ponte não chama
`disposeDirectory` nem fecha clientes compartilhados com V1. Reload/dispose da
instância invalida a geração observada pela ponte; o próximo uso carrega o
contexto corrente. Como o cache legado ignora workspace na chave, uma Location
com `workspaceID` explícito fica sem MCP e recebe diagnóstico de placement não
suportado. Não a encaminhar silenciosamente ao diretório local. Duas Locations
implícitas de diretórios distintos não compartilham estado local.

### 29.2. Inscrição, atualização e nomes

Introduzir no Core uma extensão genérica de inscrição
`ToolRegistrationExtension.Service`, Location-scoped, com default vazio.
Seu `install(registrar)` recebe a capacidade de inscrição canônica e retorna
um efeito `refresh`; instalação e inscrições usam o scope dono da Location.
O registro chama `install` uma vez e aguarda `refresh` **antes de capturar**
cada materialização. A implementação da aplicação depende de Location e
PermissionV2 e captura os serviços V1 fornecidos acima; não depende do registry.
Esse sentido de dependências evita ciclo: registry → extensão → serviços da
Location/gestor; o registrar é entregue na instalação. Não adicionar executor,
callback de autorização ou tipo executável alternativo ao registro.

A ponte serializa reconciliações por Location e cria child scopes por inscrição.
A API de inscrição ganha uma opção explícita de exclusividade: uma inscrição
exclusiva recusa um nome já ocupado, inclusive por ApplicationTools; enquanto
ela existir, outra inscrição do mesmo nome também falha, sem sobrescrevê-la.
Fechar seu scope libera somente a própria inscrição/reserva. O comportamento
atual latest-active e Location > application continua para inscrições
ordinárias; MCP usa exclusividade. A verificação de conflitos precisa ser
atômica entre registros locais e de aplicação, inclusive Locations já abertas
quando uma aplicação tenta registrar o mesmo nome. Não implementar isso apenas
como consulta seguida de `register`.

O gestor deverá expor snapshot nativo **antes** do `Record` sanitizado de
`MCP.tools()`: identidade original de servidor/tool, definição copiada, cliente,
geração de conexão/catálogo/configuração e política efetiva. O `Record` atual
pode perder colisões e não serve como origem desse snapshot. V1 mantém sua
interface; o novo snapshot e a invocação protegida pertencem ao mesmo gestor.

Nome V2: `mcp_` + primeiros 60 hexadecimais do SHA-256 de
`JSON.stringify([nomeOriginalServidor, nomeOriginalTool])` em UTF-8. São 64
caracteres aceitos por `Tool.validateName`, independentes de ordem, sanitização
ou reconexão. A descrição inclui os nomes originais. O mapeamento reverso é
guardado pela ponte; colisão de hash ou duplicata da identidade original
invalida os itens envolvidos com diagnóstico explícito. Colisão com outro
produtor recusa a inscrição MCP sem ocultar a tool existente. Os nomes V1
`servidor_tool` não são aliases V2; permissões usam o nome V2 anunciado, e as
allowlists gerenciadas continuam usando os nomes originais.

| Mudança | Efeito requerido |
|---|---|
| Snapshot inicial/adicionar | Validar schemas e identidade, criar `Tool.make` e inscrever no child scope antes de anunciar. |
| Snapshot equivalente | Conservar valor e identidade da inscrição; não invalidar chamadas apenas por consultar novamente. |
| Definição, política, configuração, cliente ou geração alterados | Invalidar a geração anterior, fechar seu scope e inscrever um novo valor; substituição sem janela parcialmente visível na captura de materialização. |
| Remoção, disable, desconexão, perda de autorização ou inventário indisponível | Retirar imediatamente o item observado; na dúvida, catálogo vazio para a origem afetada, com diagnóstico. Não conservar snapshot antigo como autorização. |
| Reativação/reconexão | Nova geração e nova inscrição, mesmo que nome/schema coincidam; materialização anterior permanece obsoleta. |
| Fechamento da Location | Interromper listener/refresh e fechar scopes filhos; não finalizar o gestor compartilhado. |

`ToolsChanged` serve como sinal para reconciliação, com filtro pelo diretório
da instância. Não é a única prova de frescor: hoje nem toda mutação gerenciada
emite esse evento. Refresh obrigatório antes de materializar e validação no
leaf cobrem essas mudanças. Assinar antes do snapshot inicial e serializar os
eventos concorrentes evita perder atualização durante a instalação. O gestor
precisa incrementar a geração em todas as transições relevantes, inclusive
`tools/list_changed`, replace/dispose e falha da conexão.

O registry já rejeita identidade diferente no início de settlement como
`Stale tool call`. Isso permanece. O executor ainda deve reconsultar o gestor:
uma mudança pode ocorrer depois da materialização, durante permission ask ou
após o registry capturar o leaf. Divergência de geração nunca troca para outro
cliente nem repete a chamada; falha explicitamente antes do envio. Chamadas já
enviadas seguem cancelamento/auditoria, sem promessa de rollback.

### 29.3. Schema fiel e fronteira canônica

Usar um validador JSON Schema na aplicação, com Ajv `8.20.0` e ajv-formats
`3.0.1`, versões já no lock e em `@positronic/mcp-docker`; dependências diretas
devem ser declaradas no pacote que as importar em E2. Core não depende de Ajv
ou do SDK MCP. Compilar por definição/geração com cache isolado, evitando que
`$id` igual entre servidores reutilize o schema de outro. Não usar somente
`SchemaRepresentation.fromJsonSchemaDocument` nem o overload dinâmico do
`Tool` de LLM, que não é a representação executável canônica do Core.

O contrato do adaptador é um par inseparável: JSON Schema anunciado, preservado
sem endurecer `additionalProperties`, e codec Effect que valida o valor bruto
com aquele mesmo schema antes de executar. Para não depender de round-trip
incompleto JSON Schema → Effect → JSON Schema, estender `Tool.make` com uma
opção de representação externa de schema associada ao codec de input (e ao
schema estruturado quando houver). Essa opção só muda a derivação da definição;
settlement continua decodificando pelo codec. Não aceitar modo dinâmico que
apenas anuncie schema e use `Schema.Unknown` sem validação.

- Suportar draft-07 e 2020-12 por compiladores separados; schema sem `$schema`
  usa 2020-12. Rejeitar dialeto desconhecido ou mistura incompatível.
- Validar obrigatórios, tipos, enums, limites, arrays, `additionalProperties`
  booleano/schema, `patternProperties`, `allOf`/`anyOf`/`oneOf`/`not`,
  condicionais e `unevaluatedProperties` no dialeto correspondente. Propriedades
  extras permitidas são preservadas; propriedades proibidas falham.
- Resolver `$ref` local, `$defs`/`definitions` e recursão suportada pelo
  compilador, sem fetch. Referências externas, inclusive arquivos, ficam fora
  do suporte inicial. Formatos reconhecidos são validados; formato, keyword
  assertiva, vocabulário obrigatório ou referência sem suporte causam recusa
  explícita da ferramenta, não degradação silenciosa. Anotações sem efeito
  assertivo podem ser preservadas sem execução.
- Desativar coerção, defaults, remoção de propriedades, compilação assíncrona
  com carregamento externo e validadores assíncronos. Falha de compilação
  remove só as tools afetadas e registra diagnóstico sem payload privado.
- Preservar `outputSchema`; validar `structuredContent` de sucesso antes de
  aceitá-lo. Se houver schema, ausência ou resultado incompatível é falha de
  contrato, sem retry. Em `isError: true`, não exigir schema de sucesso.
  O fallback tolerante de `McpCatalog` que descarta `outputSchema` não pode
  qualificar uma tool V2: obter a definição íntegra ou não anunciá-la.

Fixtures E3 devem comparar o JSON Schema efetivamente anunciado e o codec
executado, incluindo campos extras e `$ref` composto; o êxito de compilação não
prova fidelidade do caminho todo. Projeções específicas de provider não podem
relaxar o validador de execução ou alegar suporte a schema que não representam.

### 29.4. Autorização, execução e deadlines

Sequência do leaf: decodificação canônica → verificar geração/contexto corrente
→ `PermissionV2.assert` → revalidar geração e autorização gerenciada → enviar
uma única chamada pelo caminho `McpCatalog.callTool`/`McpRequest.request`.
`PermissionV2` recebe `sessionID`, `agent`, action igual ao nome V2, resource
`*` e source `{ type: "tool", messageID: assistantMessageID, callID: toolCallID }`;
metadata identifica servidor/tool originais sem incluir argumentos secretos.
Filtragem do registry continua sendo apenas visibilidade. No contrato V2 atual,
PermissionV2 resolve a sessão, o agente e regras salvas do projeto; não inventar
uma `session.permission` V1 nem regras fornecidas pelo chamador.

A operação protegida do gestor compara o token da geração atual com o
capturado, confirmação de conexão e presença da tool; aplica a autorização
`managedServers.authorize(directory, servidor, tool)` imediatamente antes do
envio. A checagem final não conserva o semáforo do catálogo durante a chamada
remota. Configurações MCP estáticas continuam no caminho existente, sem ganhar
identidade gerenciada ou aprovação implícita. A ponte não amplia `allowedTools`,
escopo Global/Local, permissões de resources ou autorizações de imagens.

O sinal de interrupção de Effect é transmitido como AbortSignal ao SDK. Antes
do envio, aborto não inicia operação; depois, é cancelamento cooperativo.
Usar os perfis atuais `idleMs`/`totalMs` e exceções por tool, com timer total
independente. Reutilizar `recordCallResult` para succeeded/failed/uncertain;
falha de validação de resposta após envio também precisa de auditoria fiel ao
efeito possível, mesmo quando o SDK já recebeu resposta. Não registrar sucesso
antes da validação final da resposta. Interrupções/defeitos não viram sucesso
ou erro ordinário por `catchCause`; finalização deve preservar a causa e a
auditoria. Nenhum retry automático após efeito possível.

### 29.5. Conteúdo, erros e persistência

Retorno do leaf é um envelope validado com `isError`, `content`,
`structuredContent` e metadata MCP suportada. `Tool.make` projeta esse envelope
para a saída canônica: `structured` conserva o envelope, e `content` contém a
projeção para o modelo. O schema de saída anunciado pelo Core descreve esse
envelope, com o `outputSchema` original do MCP aplicado ao campo
`structuredContent` de sucesso; não anunciar o schema do payload como se
descrevesse o envelope inteiro. Resultados de erro usam o ramo de erro, sem
exigir o payload de sucesso. Texto preserva ordem; imagens e blobs de resource
embutidos, com MIME e base64 válidos, usam conteúdo `file` inline. Texto de
resource embutido preserva URI/MIME junto ao texto. Audio inline pode usar o
mesmo `file` se o caminho do modelo suportar esse MIME; caso contrário há
diagnóstico explícito e preservação no envelope, sem alegar reprodução.
`resource_link` preserva URI/nome/MIME como referência e texto identificável,
sem fetch automático. URI remota ou `file://` nunca é tratada como bytes de
anexo. Variantes desconhecidas, base64 inválido ou MIME não representável geram
erro explícito de projeção, preservando os dados seguros no envelope limitado;
não repetir a operação remota. Sem auto-read de resources, prompts ou templates
como novas tools nesta integração de `tools/call`.

Há uma lacuna concreta: `Tool.make` só produz saída de sucesso; o registry
descarta `output` para result de erro, `publish-llm-event.ts:settledOutput`
reduz erro a mensagem. `to-llm-message.ts` já projeta erro, content e structured,
mas recebe esses dois últimos vazios quando a publicação os perdeu.
E2 deve estender a projeção canônica com indicador de erro opcional (default
sucesso), mantendo **um** tipo `Tool.make`. O registry limita e retém conteúdo
e estrutura também em erro, e retorna `result.type = error` junto à saída
limitada. A publicação deve persistir ambos em `ToolStateError`, que já possui
`content` e `structured`; preservar a projeção existente do histórico e provar
que o modelo recebe o erro com seu conteúdo e estrutura. Erros sem payload
seguem o comportamento atual. Não serializar todo o payload em `ToolFailure.message`
para contornar limites ou declarar sucesso com `isError: true` escondido.

`ToolOutputStore.bound` continua sendo a única fronteira genérica de tamanho e
retenção; envelope, textos, estrutura e anexos de erro também passam por ela.
Limites de captura/transporte são separados e devem indicar perda de conteúdo.
Não criar outputPaths no adaptador nem executar fetch arbitrário para projetar
anexos. Se uma mudança atingir Protocol/HttpApi ou schemas públicos gerados,
executar `bun run generate` em `packages/client`, sem editar gerados.

### 29.6. Entregas seguintes e validação de E1

E2 altera a composição da aplicação, o snapshot/chamada protegida do gestor,
a extensão/inscrições do Core, a projeção canônica de resultado e seu caminho
durável. Deve atualizar as fachadas necessárias e preservar a mesma identidade
Effect/lock. E3 prova identidade do gestor compartilhado entre V1/V2, isolamento
de diretórios, workspace explícito recusado, reload/dispose, ausência de ciclo,
colisões de ambos os lados, mudanças durante permission ask, schemas e erros
com estrutura/anexos, além dos cenários do plano detalhado. Testes sintéticos
não substituem a inferência real de E4.

Decisão vinculada às ADRs 0042 (MCP), 0032 (Location/registro) e 0033 (sessão).
Documentação de capacidades regenerada pela fonte do gerador, com estado V2
explicitamente pendente; não há capability ou permissão nova registrada nesta
etapa.

Validação desta etapa, com Bun `1.4.4`: geração e
`bun scripts/generate-capabilities-docs.ts --check` passaram;
`python3 positronic/scripts/positronic-fork.py catalog` regenerou a família
build-support pelo delta do gerador; `bun run check:arch` (que executa
`positronic-fork.py verify`) passou com 26 patches, cobertura ADR/testes,
fontes e fronteiras; `git diff --check` passou. Os novos links locais foram
verificados. A checagem ampla encontrou referências históricas preexistentes
nas ADRs para planos F3.8 fora do caminho atual; não são links introduzidos por
E1 e não foram usados como evidência desta etapa. Não houve teste de runtime, typecheck, build ou
scan: o delta é documental, com uma entrada textual no gerador. E2–E5 e A-007
permanecem pendentes nos limites já registrados.


## 30. A-007 E2 — descoberta e execução MCP no V2 (2026-11-04)

Bill autorizou executar E2 nesta sessão. A implementação segue o contrato de
§29: `createRoutes` captura o gestor MCP e o InstanceStore efetivos e fornece
`McpLocationTools` à extensão de inscrição da Location. O mapa compartilhado
continua sendo usado por SessionV2 e SessionExecutionLocal. O Core possui
extensão vazia por default; consumidores genéricos não ganham dependência da
aplicação. Nenhuma instalação, serviço ativo ou configuração do operador foi
alterada.

### 30.1. Implementação

- `mcp/location-tools.ts`: carrega a instância pelo diretório da Location,
  fornece InstanceRef explicitamente, recusa workspace explícito e reconcilia
  snapshots antes de materializar. Eventos de catálogo agendam refresh no scope
  dono; um semáforo serializa reconciliações. Scopes filhos pertencem somente
  às inscrições e não fecham clientes V1 compartilhados.
- `MCP.snapshot` preserva nomes originais antes da sanitização V1, copia as
  definições e fornece geração por cliente, lista e configuração/política.
  `callProtected` refaz snapshot, compara geração, autoriza a operação gerenciada
  e verifica cliente/lista/conexão antes do envio. Desconexão, substituição e
  falha de atualização de catálogo invalidam inscrições. Nomes V2 seguem SHA-256
  conforme §29; duplicatas e colisões são recusadas com diagnóstico.
- `ToolRegistrationExtension` entrega o registrar e um refresh ao registro;
  reservas de nomes são compartilhadas com ApplicationTools e atômicas no
  processo. MCP usa exclusividade por Location; inscrições ordinárias mantêm
  precedência e restauração após encerramento do scope.
- Ajv 8.20.0 e ajv-formats 3.0.1 são dependências diretas da aplicação, no mesmo
  lock. Validação não coage, remove campos ou aplica defaults; preserva o schema
  anunciado, referências locais, composição e propriedades extras. Dialetos
  desconhecidos, referências externas, schemas assíncronos e identidades `$id`
  aninhadas são recusados explicitamente. Definições degradadas pelo fallback
  tolerante V1 não são anunciadas ao V2. O schema estruturado de sucesso é
  validado antes de registrar sucesso; o schema do envelope conserva referências
  locais sob sua nova raiz.
- O leaf aplica PermissionV2 com identidade canônica da chamada e delega ao
  gestor a autorização por servidor/ferramenta. A chamada usa AbortSignal e
  deadlines existentes. A auditoria distingue succeeded/failed/uncertain;
  falhas de resposta ou projeção após envio não provocam retry e preservam o
  envelope disponível com diagnóstico de projeção.
- `Tool.make` aceita representação externa de schema associada ao codec e
  projeção opcional de erro. O registro limita também resultados de erro e
  conserva conteúdo/estrutura. Os eventos Failed e o estado durável de erro
  receberam campos opcionais compatíveis para conteúdo, estrutura e caminhos
  de retenção. O publisher e o updater os preservam; o runner já recarrega o
  histórico e mantém um stream por turno. O cliente foi regenerado pelo gerador.
- Texto, resource_link e resources de texto têm projeção explícita; imagens e
  blobs inline validam MIME/base64. Áudio permanece no envelope com diagnóstico
  textual, sem afirmar reprodução. Não há fetch implícito de URIs.

### 30.2. Evidência focal e limites

`packages/opencode/test/mcp/location-tools.test.ts` inicia um servidor MCP stdio
real de fixture, com dados sintéticos. Exercita descoberta e chamada pelo
registro canônico V2, sucesso, erro com structuredContent, argumentos inválidos,
origem PermissionV2, coexistência com tools V1 e chamada obsoleta após disconnect.
Também admite um prompt durável e executa o SessionRunnerLLM real com provedor
simulado: a chamada MCP é projetada no banco, seu erro e conteúdo estruturado
reaparecem no histórico do segundo turno, com exatamente dois streams para dois
turnos. A fixture usa um seam de PermissionV2 para observar a origem; não prova
a matriz de decisões de política. O servidor filho e os recursos temporários
são encerrados pelo scope da fixture.

Com Bun 1.4.4: 27 testes de MCP passaram (location-tools, catalog e lifecycle),
e 123 testes de Core passaram (application-tools, session-runner-tool-registry,
session-runner-tool-events, session-tool-progress e session-runner).
A instalação com lock congelado confirmou as dependências sem alterar o lock.
E3 permanece responsável pela matriz completa de isolamento, revogação durante
permission ask, colisões, cancelamento e deadlines; E4 pela inferência real.
E2 não qualifica todos os servidores ou transportes e não encerra A-007.

Checks finais: `bun typecheck` passou nos diretórios de core, schema, client e
opencode; `bun run generate` em client regenerou os tipos públicos. O gerador
de capabilities e seu `--check` passaram; `positronic-fork.py catalog` e
`bun run check:arch` passaram com 26 patches e cobertura ADR/testes. O check de
whitespace das fontes passou; os `.patch` gerados preservam linhas de contexto
vazias do formato unified diff, excluídas desse check de whitespace. Os três
testes existentes de cancelamento cooperativo stdio/HTTP/SSE também passaram;
eles qualificam o caminho MCP existente, sem substituir a matriz V2 de E3.
As mudanças preexistentes em §28 e em `mcp-profile-qualification.ts` foram
preservadas. Bill autorizou posteriormente o commit e o push de E2 para `main`;
as alterações preexistentes continuam fora desse commit.

## 31. A-007 E3 — regressões automatizadas (2026-11-04)

Bill autorizou executar E3 nesta sessão. Base: `dd2bb13f124f2d7c122ae72f2095d1aaf875654d`
mais o delta de trabalho desta etapa, sem commit ou push solicitado para E3.
As fixtures usam HOME, projetos, bancos, portas locais e processos temporários;
nenhuma instalação, configuração MCP existente ou serviço ativo foi alterado.

### 31.1. Matriz e método

| Área | Evidência automatizada e alcance |
|---|---|
| Registro e contexto | `location-tools-regressions.test.ts`: duas Locations executam concorrentemente pelo mesmo gestor e ApplicationTools, com respostas e contadores distintos; disconnect de uma não contamina a outra. Notificações atualizam/removem/restauram inscrições e invalidam materializações antigas. Colisões de sanitização V1 mantêm nomes V2 distintos; duplicatas e reservas de nomes falham sem sobrescrever tools. Reload/dispose invalidam chamadas antigas; finalizar uma Location preserva o cliente compartilhado. Workspace explícito é recusado. |
| Schema | `location-tools-schema.test.ts` e regressões de integração: obrigatórios, tipos, propriedades extras, referências locais, composição, `unevaluatedProperties`, formatos e tuplas draft-07. Definição anunciada coincide com a entrada; argumentos inválidos não chegam ao servidor. Validação não altera argumentos nem aplica defaults. Dialetos, referências externas, vocabulários obrigatórios e construções não suportadas são recusados. Fallback tolerante incompleto e tools que exigem tasks não são anunciados. O envelope mantém referências e dialeto da saída. |
| Política e identidade | PermissionV2 real com agente e sessão em banco: deny bloqueia e ask aguarda aceite; origem contém sessão, message/call IDs e servidor/tool. Interromper durante ask limpa a pendência sem envio. Inventário ManagedServers real cobre Global/Local em duas Locations, ferramenta removida da allowlist, servidor desativado e identidade revogada durante ask. Uma barreira após a autorização real permite revogar antes de seu retorno; a chamada também é bloqueada nesse intervalo. Contadores de operação permanecem em zero para os casos negados. |
| Resultado e persistência | `location-tools.test.ts`: MCP stdio real, admissão durável e SessionRunnerLLM real com provedor simulado. Sucesso, erro e anexos são projetados no banco e reaparecem no pedido do segundo turno: exatamente dois streams para dois turnos. Erros preservam `isError` e structuredContent; imagem e blob inline conservam MIME/base64. Há execução V1 real pelo mesmo cliente. A integração HTTP cobre links, resources de texto/blob, imagem, áudio preservado com diagnóstico textual e erro de projeção sem retry. |
| Interrupção e deadlines | Registro V2 com stdio real e inventário/auditoria reais: cancelamento após envio, inatividade e prazo total com progresso periódico. O servidor observa cancelamento, há um único resultado incerto auditado e o mesmo cliente executa a chamada seguinte. O cenário com progresso verifica duração compatível com o prazo total, superior ao idle. HTTP real também recebe interrupção pelo V2 e permite reuso. Os testes existentes de transporte exercitam cancelamento cooperativo stdio/HTTP/SSE; SSE aqui é evidência do caminho MCP compartilhado, não de uma sessão V2 completa nesse transporte. |

Fixtures novas: `packages/opencode/test/fixture/mcp-v2.ts` e
`mcp-v2-controlled-stdio.ts`. A primeira compõe registros por Location com
escopos/memoização independentes, preservando os serviços globais explicitamente
compartilhados. A fixture gerenciada usa inventário, configuração, permissões,
identidade e auditoria reais, mas substitui a inspeção da imagem por uma
identidade sintética e troca o comando OCI por um servidor stdio filho. Portanto,
não qualifica Docker, uma imagem real nem os efeitos remotos de um MCP publicado.
Os scopes encerram processos e listeners próprios e removem os diretórios
temporários; interrupção não é apresentada como rollback do efeito remoto.

### 31.2. Defeitos encontrados e corrigidos

1. O SDK `Client.callTool` aplicava o schema de sucesso ao structuredContent de
   erro e descartava o envelope; uma saída inválida também se perdia antes da
   validação V2. O caminho V2 usa o request tipado do mesmo cliente/transporte,
   valida o envelope e aplica seu validador de sucesso somente quando não há
   `isError`. Preserva o envelope disponível e o diagnóstico de resultado
   incerto quando a validação/projeção falha. V1 conserva `Client.callTool`.
   Tasks obrigatórias são recusadas antes da inscrição e também no dispatcher.
2. Uma revogação concluída enquanto a autorização gerenciada aguardava I/O
   podia passar pela checagem final baseada só em cliente/lista/conexão. A nova
   observação após a autorização compara novamente a geração/identidade antes
   do envio. A regressão falhou com sucesso indevido antes da correção e passou
   com zero operações MCP depois dela. Isso não promete atomicidade com uma
   revogação concorrente posterior à última observação nem rollback remoto.
3. O envelope realocava referências, mas perdia o dialeto draft-07 da saída;
   uma tupla válida nesse dialeto se tornava inválida no schema anunciado.
   Agora o envelope conserva `$schema`; o teste confirma definição e execução.

Não há nova arquitetura de execução, identidade ou permissão. A ADR 0042,
o registro da família MCP no catálogo e a capability gerada apontam para esta
evidência. Não houve mudança de Protocol/HttpApi ou schema público, portanto não
foi necessária regeneração do cliente.

### 31.3. Validação e limites

Com Bun `1.4.4`, SDK MCP `1.32.1`, Ajv `8.20.0` e Effect `4.0.0-beta.83`:

- **74 testes MCP passaram**, em `packages/opencode`: `bun test --timeout 30000
  test/mcp/location-tools.test.ts test/mcp/location-tools-regressions.test.ts
  test/mcp/location-tools-managed.test.ts test/mcp/location-tools-schema.test.ts
  test/mcp/catalog.test.ts test/mcp/lifecycle.test.ts test/mcp/request.test.ts
  test/mcp/cancellation-transports.test.ts`. Após fortalecer as asserções de
  concorrência, auditoria, prazo total e coexistência V1, os 29 testes dos três
  arquivos de integração afetados passaram novamente; não são somados em dobro.
- **134 testes Core passaram**, em `packages/core`: `bun test --timeout 30000
  test/application-tools.test.ts test/session-runner-tool-registry.test.ts
  test/session-runner-tool-events.test.ts test/session-tool-progress.test.ts
  test/session-runner.test.ts test/permission.test.ts`. Total: **208 testes
  distintos**, sem falhas no conjunto final.
- `bun typecheck` passou em `packages/opencode`, único pacote com fontes
  alteradas; as fontes Core/Schema/Client permanecem iguais às verificadas em E2.
- A geração e `bun scripts/generate-capabilities-docs.ts --check` passaram.
  `python3 positronic/scripts/positronic-fork.py catalog` regenerou os patches;
  `bun run check:arch` executou `positronic-fork.py verify` e passou com 26 patches,
  cobertura ADR/testes, fontes e fronteiras. `git diff --check` passou nas fontes
  e documentos; os `.patch` gerados mantêm as linhas de contexto vazias próprias
  do unified diff e foram excluídos somente desse check de whitespace.

O provedor de modelo é simulado e a sequência de chamadas é determinística;
nenhum resultado desta seção comprova inferência real. E4 conserva a prova com
provedor e imagem reais; E5 registra a conciliação final de A-007 em §33. Não se
reexecutaram builds/scans de imagens inalteradas. As alterações preexistentes
em §28 e `mcp-profile-qualification.ts` foram preservadas.


## 32. A-007 E4 — LLM real e MCP real (2026-11-04)

Bill autorizou executar E4 nesta conversa. **Resultado: E4 concluída.** Base
`c48e02cfab2eb36b26f06a9aabaf5bb90f25969f` mais a correção FastMCP abaixo;
os hashes das fontes efetivamente executadas estão em
[`proof.json`](../../evidence/2026-11-04-a007-e4/proof.json). As alterações
preexistentes deste plano e de `mcp-profile-qualification.ts` foram preservadas.

### 32.1. Identidade e percurso observado

| Campo | Evidência |
|---|---|
| Ambiente | Bun 1.4.4, checkout local, `opencode serve` real via `bun run ./src/index.ts serve --hostname 127.0.0.1 --port 43791`, em `packages/opencode`; HOME Positronic, XDG, projeto, banco e dados MCP exclusivos em `/tmp/positronic-a007-e4/attempt-2/`. |
| MCP | Calendar `sha256:7b0176b5d17cd3979f424e10136b52df405f7ab4f1786453c03ac5525c0dc667`, já qualificado em §28; nova instância `e4-calendar`, stdio gerenciado, rede `none`, mount temporário `/fixture`, RO, cap-drop ALL, NNP e limites de 256 MiB / 0,5 CPU / 64 PIDs no perfil. Sem novo build/scan. |
| Modelo | Provedor real `minimax`, modelo `MiniMax-M2.5`, API Anthropic configurada pelo catálogo existente. Chave existente lida em memória e passada no ambiente do subprocesso; sem copiar valores para configuração, logs ou evidências. Não exercita OAuth OpenAI. |
| Sessão | `ses_e57c24785ffeZmErOjzOwPNult`, criada por `POST /api/session` com Location explícita e modelo selecionado; prompt admitido por `POST /api/session/{id}/prompt`, sem substituir o runner nem o cliente LLM. |
| Chamada | O provedor emitiu `call_function_2ynzqudd5foi_1`, nome canônico `mcp_cf2cb5437123dc3b592b096be52131ba7b7277e5c7479977a04feea086f8`, correspondente a `e4-calendar/khan_get_status`, argumentos `{}`. Exatamente uma chamada MCP e nenhum outro tool na sessão bem-sucedida. |
| Execução | Auditoria real do gestor: `allowed` em `20:26:21.604Z`, `succeeded` em `20:26:21.638Z`; resposta `Percival Khan Calendar Server operational`, workspace `/fixture`, dados/configuração presentes e lock enabled. `isError: false`, conteúdo textual e `structuredContent.result` preservados. |
| Continuação | Dois turnos reais: primeiro concluiu com `tool-calls`; segundo com `stop` e texto resumindo o estado efetivamente retornado. |
| Durabilidade | Após encerrar o servidor, nova conexão SQLite somente leitura confirmou uma entrada admitida/promovida, 3 mensagens e 13 eventos da mesma sessão, incluindo ID da chamada e resultado. Exportações não sensíveis preservadas no workspace. |
| Limpeza | Processo próprio encerrado via SIGTERM e aguardado; consulta Docker por label `io.positronic.server-name=e4-calendar` não retornou containers, inclusive parados. Os diretórios temporários de evidência permanecem, sem processo/execução ativa. |

O perfil da prova bem-sucedida usa `permission: { "*": "deny", "mcp_*": "allow" }`
no arquivo global isolado lido pelo V2 e no config da aplicação. Há uma única
ferramenta autorizada no perfil MCP. Nenhum evento de calendário foi criado;
a ferramenta consultou apenas o estado sintético da instância descartável.
A prova usa a quota real do provedor; o campo de custo projetado não constitui
medição ou confirmação de cobrança.

### 32.2. Incompatibilidade encontrada e corrigida

A primeira tentativa, em `/tmp/positronic-a007-e4/`, confirmou acesso ao modelo,
mas falhou como prova MCP: o schema real trazia `x-fastmcp-wrap-result: true` e
o Ajv strict rejeitou o keyword, omitindo a ferramenta. O modelo tentou
comandos de inspeção locais até a sessão ser interrompida; a inspeção das dez
chamadas confirmou leitura de arquivos sintéticos, harness/config sem valores
de credenciais e sondas HTTP locais. Não houve leitura de arquivo de auth,
envio de email ou operação MCP. A configuração indicada apenas por
`OPENCODE_CONFIG` não havia aplicado o limite de turnos às configurações
Location-scoped do V2; a repetição gravou o arquivo global isolado efetivamente
lido por ambos e restringiu as permissões. Essa tentativa não conta como aceite.

Inspeção do código FastMCP dentro da própria imagem confirmou que o keyword
booleano sinaliza o envelope já descrito por `properties`/`required`. O Ajv
agora reconhece somente essa anotação, sem relaxar strict ou retirar a
validação do envelope. Regressões em draft-07 e 2020-12 verificam resultado
válido, tipo incorreto, envelope ausente e anotação de tipo inválido; a
recusa de keywords desconhecidos permanece coberta. A prova real repetida
validou o conteúdo estruturado envelopado sem remover a anotação anunciada.

### 32.3. Artefatos, checks e limites

Evidências preservadas em [`docs/evidence/2026-11-04-a007-e4/`](../../evidence/2026-11-04-a007-e4/):
`proof.json` contém identidades, checks e hashes SHA-256; `context.json` e
`history.json` registram a sessão HTTP; `durable-*` são exportações do banco
reaberto após shutdown; `mcp-audit.json` contém os registros do servidor
isolado. `setup.ts` e `run.py` preservam os scripts exatos da execução
bem-sucedida, com paths desta fixture; não são comandos para reusar o mesmo
inventário sem preparar um novo diretório. Nenhum valor de credencial foi
preservado.

Checks: 20 testes focais passaram em `location-tools.test.ts` e
`location-tools-schema.test.ts` (90 assertions), e `bun typecheck` de
`packages/opencode` passou. Geração e check de capabilities passaram; catálogo regenerado e
`bun run check:arch` verificou 26 patches, cobertura ADR/testes, fontes e
fronteiras. `git diff --check` passou nas fontes/documentos (patches gerados
excluídos pelas linhas de contexto do formato unified). Verificação dos hashes
preservados e comparação com os valores de credenciais existentes confirmaram
a integridade dos artefatos e a ausência desses valores nas evidências.

A prova qualifica uma ferramenta segura de status da identidade Calendar
acima por stdio gerenciado com MiniMax-M2.5. Não amplia a qualificação para
outras ferramentas, imagens, transportes HTTP/SSE, autenticação OAuth, dados
reais ou deploy. O fechamento e a conciliação final constam de §33.

## 33. A-007 E5 — conciliação e fechamento (2026-11-04)

Bill autorizou executar E5 nesta conversa. **A-007 está concluída
tecnicamente para a implementação e qualificação local previstas neste plano.**
O aceite original pedia ciclo de vida do MCP autorizado, identidade fixada,
hardening/auditoria/ownership e recuperação, além de limites de suporte por
método, transporte e prazo. A implementação do gestor e seus registros
anteriores (§§11, 14–15 e 25) cobrem a política e a execução gerenciada; §§28,
30–32 acrescentam os builds identificados, integração canônica Session V2,
regressões e uma prova ponta a ponta com LLM e MCP reais. E5 reconcilia esses
resultados sem ampliar a alegação para combinações não exercitadas.

### 33.1. Cobertura reconciliada

| Superfície | Evidência mantida | Conclusão e limite |
|---|---|---|
| Gestor, autorização e identidade | Implementação e qualificações registradas em §§11, 14–15 e 25; testes gerenciados em §31. | Identidade por image ID, revisão/CAS, ativação/revogação, permissões e auditoria são verificadas nos caminhos registrados. Fixtures de ciclo de vida não significam operação em instalação ou VPS. |
| Integração Session V2 | E2 em §30, regressões em §31 e sessão real em §32. | Descoberta e execução usam ToolRegistry por Location; atualização, remoção, desconexão, colisões, chamada obsoleta/não autorizada, schema, resultado e continuação durável têm regressões. MiniMax-M2.5 chamou somente `khan_get_status` na imagem Calendar identificada em §32, por stdio gerenciado. |
| Métodos MCP | §§28, 30–32: `initialize`, listagens de tools/resources/templates/prompts, chamadas de tools, leitura de resources, obtenção de prompts, erros, envelopes estruturados, conteúdo e prazos/cancelamento nos casos descritos. | A cobertura é a dos métodos e cenários explicitamente registrados; não é uma matriz cartesiana de todo método por servidor. Interrupção ou resposta perdida não prova rollback de efeitos remotos. |
| Stdio | Builds finais e workloads identificados em §28; MCP stdio real em fixtures V2 (§§30–31); chamada com LLM real (§32). | Workloads reais incluem Calendar, Research e AgentMail nos métodos ali enumerados. A prova LLM real cobre uma chamada segura de status do Calendar; não qualifica por inferência todas as imagens ou ferramentas. |
| Streamable HTTP e SSE | Testes sintéticos do caminho compartilhado e de cancelamento cooperativo em §§14, 30–31; sondas Research de §28 listaram capabilities e receberam erro esperado para pesquisa inexistente. | As sondas de §28 não executaram pesquisa completa nem cancelamento do Research por HTTP/SSE. Esses transportes têm evidência de protocolo/cancelamento nos testes indicados, não a prova de workload completo do Research nem uma Session V2 com LLM real. |
| Artefatos e checks | Evidências detalhadas de §28 estavam acessíveis em `/tmp/positronic-a007-current/` nesta conciliação; fontes e regressões E2/E3 permanecem no checkout. A prova durável E4 está em [`docs/evidence/2026-11-04-a007-e4/`](../../evidence/2026-11-04-a007-e4/). | Os hashes SHA-256 dos artefatos E4 foram recalculados e conferem com `proof.json`; identidade do código e da imagem consta da prova. Resultados e métodos E2/E3 estão resumidos neste plano e reproduzíveis pelos testes versionados. Não foi necessário copiar o diretório temporário inteiro nem repetir builds/scans. |

### 33.2. Estado final e fronteiras

E1–E5 e os critérios do plano A-007 estão satisfeitos com as limitações acima
declaradas. Permanecem fora da alegação: chamada de LLM em HTTP/SSE; pesquisa
completa ou cancelamento do Research por esses transportes; prova LLM para cada
imagem/ferramenta; OAuth, uso de dados reais, sizing/carga de produção,
publicação, instalação ou deploy. Isso não é pendência para o aceite local de
A-007, mas também não constitui evidência dessas capacidades.

Foram reutilizados os resultados vinculados aos image IDs completos de §28,
§31 e §32; nenhum build ou scan de imagem inalterada foi repetido. Checks de
implementação e regressão permanecem nos §§30–32: 208 testes E3, 20 testes
focais E4 (90 assertions), `bun typecheck` em `packages/opencode`, geração e
check de capabilities, catálogo e `bun run check:arch` com 26 patches. A
verificação documental final executou `git diff --check`; não foi necessário
rodar testes para esta conciliação documental.

## 34. Inventário e limpeza inicial de imagens locais (2026-11-04)

Bill solicitou identificar imagens de agentes e servidores MCP e remover versões
antigas. No Docker Engine do contexto `default`, havia 95 imagens, 15 containers
(14 ativos) e 39,93 GB em imagens. O contexto `desktop-linux` não estava
acessível: socket ausente. O inventário abaixo é limitado ao Engine ativo.

A limpeza removeu 10 builds antigos `positronic:dev-*` sem container e nove
imagens intermediárias ou diagnósticas A-007 (`builder`, `verified` e
`mirror`). A candidata A-005 `3fdd6a8b9cdf` e as candidatas A-007 Calendar
`7b0176b5d17c`, Research `3a24a0d428f7` e AgentMail `9ae2e789f19b` foram
preservadas. O Engine passou a mostrar 76 imagens e 29,49 GB; esses valores
não medem isoladamente o espaço físico recuperado, pois camadas e cache são
compartilhados. Os 14 containers ativos continuaram em execução e o gateway e
broker Percival permaneceram healthy; não houve prova de handshake MCP após a
limpeza. Naquele momento, a imagem Positronic `132758eee31d` estava vinculada a
um container em estado `created`; a remoção posterior consta em §35.

O inventário Positronic ativo fixa, por image ID: AgentMail `636909633313`,
Calendar `e67abbecf0be`, Research `52dc1bed7a89`, Notes `c1f36791f649`,
Weather `680872039a8f` e OSM `805b81ae60cb`. Percival executa Research
`52dc1bed7a89`, AgentMail `ccf56dbe83f9`, Calendar `0c4d7b334fc5`, Notes
`c1f36791f649`, Weather `680872039a8f`, OSM `67cbd63c83a2`, broker
`eb5ce9ef51ed` e gateway `d96a060e2c24`. Os prefixos acima são abreviações
para leitura, não autorização de identidade.

A limpeza ainda não é completa: existem outras imagens históricas e fixtures
Percival/Stage-2, além das versões antigas fixadas em instalações ativas.
Data de criação não basta para determinar equivalência, uso em configurações ou
rollback. Nenhuma instalação, configuração ou container foi atualizado ou
reiniciado; a troca para candidatas novas exige reconciliação e autorização
operacional apropriada antes da remoção das imagens fixadas.

## 35. Deploy local Percival e MCPs (2026-11-04)

Bill autorizou atualizar o agente Percival e os MCPs em ambos os gestores; a
imagem do agente Positronic fica para outra etapa. `vibrant_margulis` foi
identificado como container `created` que nunca iniciou, sem mounts/volumes,
usando a imagem histórica `132758eee31d` (§11); ambos foram removidos. A
candidata Positronic `3fdd6a8b9cdf` foi preservada.

O checkout Percival limpo `2e7d7f748a41944cfbc17d0a728f520bc9e7696e`
produziu gateway `sha256:c84f8845dee3e3de88d5909b919be29da2e5a9bfccf710da30f3ed758d87685d`
e broker `sha256:e0d330368596ae302f2e1c64f9ab36b344992d163315d751f3cfdb313af908b5`.
Builds, labels e plataforma foram verificados; gateway CLI e import do broker
passaram offline. Compose recriou ambos com o perfil existente e override em
`~/.config/percival/compose-local-images.yaml`. Health Docker, GET `/health`
(no namespace do gateway) e `nanobot mcp-docker doctor` passaram. Imagens
anteriores `d96a060e2c24` e `eb5ce9ef51ed` e overrides anteriores foram
preservados para rollback. Health/doctor não provam chamada MCP pelo agente.

No Positronic, pins e configurações foram atualizados pelo CLI e a descoberta
confirmou as ferramentas, preservando a configuração anterior em backups privados
sob `/tmp/positronic-deploy-20261104/backups/` e as imagens anteriores no Engine:

| MCP | Novo image ID | Estado observado |
|---|---|---|
| AgentMail | `sha256:49112692cbdc13103f8338899f18eb17bdd0a43b68b141ba8a2110aea098a83d` | Container em execução; descoberta passou. Fixture offline sem credenciais falhou porque o startup exige API; com configuração sintética e rede nenhuma, a verificação de API não pode concluir. |
| Khan Calendar | `sha256:7363f2322dd274ae0a9c71d837b6b4ba6dc88d26704715b74be8737f99a2511d` | Container em execução; descoberta e qualificação isolada passaram, incluindo `khan_get_status` sintético. |
| Deep Research | `sha256:55e0cec23cf185fd753e2023d7f608eb381107d97458eb4294a7c68d9dec8990` | Container em execução; descoberta e qualificação isolada passaram com upstream sintético limitado. |
| OSM | `sha256:67cbd63c83a231e5a98cb9a12ae28de115a8685dc906ba2d9eb320270d2ae5ff` | Pin e descoberta atualizados; container antigo ainda observado. Imagem já validada no Percival, porém OCI revision `unknown`. `OSM_EXPOSED_TOOLS` foi configurado para preservar as 11 tools anteriores; descoberta confirmou todas. Não afirmar reconexão até observar o novo ID. |

A nova build limpa OSM `9b8dc4b` não concluiu: o snapshot Debian retornou 504,
seguido de falha na localização das versões fixadas. O primeiro build também
falhou porque o helper genérico não passou `SOURCE_DATE_EPOCH`; retry passou o
valor derivado do commit e chegou à falha externa. Notes e Weather mantiveram
os pins existentes, pois nenhuma mudança posterior de código do servidor foi
identificada no confronto local. As atualizações de AgentMail, Khan e Research
no Percival ainda dependem da interface autenticada e elevada do próprio manager;
nenhuma edição manual de estado ou contorno da autenticação foi feito. As
qualificações anteriores de §28 referem-se a outros image IDs e não foram
atribuídas automaticamente às novas imagens.

## 36. Revisão do código e estado operacional após migração — 2026-11-05

Esta revisão reconcilia as fotografias e os registros operacionais posteriores
com o código e com as decisões de A-005/A-007/A-008/A-011. A autoridade para o
estado operacional é o [plano de migração nativo→Docker](../2026-11-04-native-to-docker-migration-plan.md);
esta seção resume os efeitos relevantes para Stage-2. As §§34–35 permanecem
como inventários e snapshots datados de 2026-11-04, não como estado atual.
Esta revisão é documental: não repetiu build, testes, scan ou operação do runtime.

### 36.1. Código de MCP no Session V2

O código atual mantém a integração implementada e qualificada em §§29–33.
[`packages/opencode/src/mcp/location-tools.ts`](../../../packages/opencode/src/mcp/location-tools.ts)
fornece `ToolRegistrationExtension` como nó por `Location`; usa snapshot do MCP,
atualiza inscrições ao receber `MCP.ToolsChanged`, elimina colisões ambíguas e
fecha inscrições cuja geração mudou. A chamada revalida a geração, aplica
`PermissionV2`, chama `mcp.callProtected` com os argumentos validados e preserva
resultado/erro MCP no formato canônico. A composição continua na rota HTTP em
[`server.ts`](../../../packages/opencode/src/server/routes/instance/httpapi/server.ts).
Isso confirma que a integração A-007 está no código entregue pela imagem Docker.

O corte operacional não acrescentou uma chamada MCP iniciada por LLM no
container: health/bootcheck comprovaram agente e MCPs prontos, e o teste de Bill
comprovou o launcher/TUI e a oferta de continuar uma sessão. A evidência de
execução Session V2→LLM→MCP continua sendo a chamada segura
`khan_get_status` registrada em §32, com seus limites de servidor, transporte e
imagem. Não atribuir uma qualificação LLM por servidor a partir do estado
`ready`.

### 36.2. Instalação Docker, identidades e nomes

A implantação promovida sem rebuild usa a candidata aprovada
`0.1.0-dev.89a09675190e.dirty.371d790c8d88`, image ID
`sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760`.
Após reboot real, `positronic-docker.service` e
`positronic-docker-executor.service` estavam ativos; o bootcheck reportou os
seis MCPs habilitados prontos/conectados. O nativo
`positronic-broker-native.service` ficou `disabled`/`inactive`, preservado para
retorno. O comando `positronic` abriu a TUI Docker após o reboot, conforme a
confirmação de Bill.

Os nomes Compose são `positronic-agent-server-1` e
`positronic-mcp-reconciler-1`, com serviços `agent-server` e `mcp-reconciler`;
o executor permanece uma unit systemd separada. Os image IDs dos seis MCPs
ativos são os mesmos pins mantidos no corte descrito no plano de migração:

| MCP habilitado | Image ID ativo |
|---|---|
| AgentMail | `sha256:49112692cbdc13103f8338899f18eb17bdd0a43b68b141ba8a2110aea098a83d` |
| Khan Calendar | `sha256:7363f2322dd274ae0a9c71d837b6b4ba6dc88d26704715b74be8737f99a2511d` |
| Deep Research | `sha256:55e0cec23cf185fd753e2023d7f608eb381107d97458eb4294a7c68d9dec8990` |
| Notes | `sha256:c1f36791f649c50c74c7f90e02708d1f415b114500bcfcfc5bb0626a2a6ac050` |
| Weather | `sha256:680872039a8f530f7feb53610478087c5271d5a5aec451c1f668f799e0e8a0ee` |
| OSM | `sha256:67cbd63c83a231e5a98cb9a12ae28de115a8685dc906ba2d9eb320270d2ae5ff` |

### 36.3. Auditoria de imagens e estado das ações

A limpeza de 2026-11-05 removeu 33 imagens sem containers dependentes:
seis builds/candidatas antigas do agente Positronic e 27 imagens MCP de teste
ou obsoletas. A única imagem do agente mantida é o digest aprovado acima; as
seis imagens MCP da tabela foram preservadas. Imagens ainda usadas por
containers Nanobot/Percival, os containers desses produtos, volumes e cache
BuildKit não foram removidos. O pós-check encontrou 52 imagens, 12 em uso e
16 containers ativos; bootcheck continuou verde. O inventário detalhado e a
lista de imagens Percival preservadas constam do plano de migração.

Estados reconciliados: A-007 está fechada para o contrato/evidência local (§33)
e o código correspondente está na implantação Docker; a prontidão dos seis
MCPs não estende a prova LLM. A-008 teve a promoção local desta candidata
concluída, mas continua parcial para release geral, upgrade distribuído e
rollback ensaiado. A-005 permanece fechada apenas para seu digest e perfil
`3fdd6a8b9cdf` (§23); suas disposições não foram copiadas para o digest
implantado `fa4c69797ff0`. A-011 e X01 estão operacionais localmente quanto a
boot/health/conectividade, sem sizing de workload ou qualificação da VPS; esses
últimos continuam fora do escopo ativo por §14.5.

O [plano A-007](../2026-11-04-a007-mcp-session-v2-plan.md) foi atualizado para
explicitar que o caminho MCP V2 está no runtime Docker e que a migração não
substitui nem amplia a prova LLM real de E4.

## 37. Sincronização do retorno com o coordenador IaC — 2026-11-05

O retorno S2-AP foi reconciliado nos documentos do workspace
`positronic-bean-IaC`: a linha executiva do
[coordenador Stage-2](../../../../positronic-bean-IaC/docs/plans/2026-10-27-iac-v1-stage-2-remediation-plan.md),
o status/M1 do [plano geral v1](../../../../positronic-bean-IaC/docs/plans/2026-10-26-iac-v1-general-plan.md)
e a linha nova de revalidação do [relatório de prontidão](../../../../positronic-bean-IaC/docs/reports/2026-10-27-alternative-positronic-iac-readiness-report.md#9-revalidação-após-correções).

A sincronização distingue os resultados e gates: A-007 está fechada para a
integração MCP Session V2 no escopo qualificado; a instalação Docker local foi
confirmada após reboot com os seis MCPs prontos e o launcher habitual; a prova
LLM real permanece limitada à chamada Calendar `khan_get_status`. A migração
local não substitui o piloto D-01 Percival+Notes, não fecha M1–M5, não publica
release e não qualifica a VPS. A-005 continua ligada ao digest avaliado; A-008
permanece parcial para distribuição geral e A-011/X01 não têm sizing VPS.

Os documentos IaC são resumos e apontam para este plano e o plano de migração
como registros técnicos principais; nenhum build, teste, scan ou runtime foi
repetido nesta sincronização documental.

## 38. Encerramento S2-AP — 2026-11-08

Bill confirmou que a imagem implantada `sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760` já foi avaliada e determinou o fechamento de A-005. O registro anterior de scan e aceites em §§22–23 permanece vinculado à candidata `sha256:3fdd6a8b9cdf261093ca7f0c7c822895dd9f6584ff733ca49982f3488119117a`; esta confirmação não acrescenta detalhes ou evidências de scan à avaliação da imagem implantada.

As tarefas documentais da seção 6 estão concluídas. O tracker S2-AP está reconciliado com A-001–A-011 e X01, e o relatório de prontidão IaC recebeu revalidação. A promoção local e os resultados técnicos são preservados nos registros anteriores.

Por decisão de Bill, distribuição, release, upgrade, rollback distribuído e sizing de VPS foram retirados do escopo e dos critérios de conclusão deste plano. **S2-AP está concluído e arquivado.** As seções anteriores preservam a história de cada revisão e não constituem pendências deste encerramento.
