# Plano — Issue 0033: referências consumíveis para imagens construídas pelo executor

> **Arquivo histórico:** conclusão registrada no escopo e ambiente da época. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define execução nativa como alvo; este registro não comprova qualificação nativa nem encerra pendências de outras issues.


| Campo | Valor |
| --- | --- |
| Status | Concluído em 2026-11-09; P0–P6 e C1–C7 comprovados; qualificação funcional posterior pelo agente positronic registrada; issue 0033 resolvida |
| Data | 2026-11-09 |
| Owner e decisor | Bill Kopp |
| Origem | [Issue 0033](../../issues/closed/0033-executor-built-images-are-untagged-and-carry-only-the-config-digest.md) |
| Contrato vigente | [ADR 0054](../../decisions/0054-oci-mcp-executor.md) |
| Registro técnico | Este plano; resultados futuros devem ser registrados aqui, sem relatório paralelo |

## 1. Objetivo e autorização

Permitir que a saída de um build autorizado seja consumida por outro build do
executor usando `FROM <nome>@sha256:<manifesto>`, sem operação manual de host.
O recibo deve distinguir image ID, manifesto e referência local verificada,
vinculando-os ao contexto, à receita e ao scan/SBOM. Bases locais declaradas
devem produzir diagnóstico específico quando ausentes.

A solicitação inicial de Bill em 2026-11-09 autorizou analisar a issue e criar
este plano. Em seguida, Bill solicitou explicitamente executar o plano completo:
P0–P6, incluindo fixtures, candidata/implantação OCI local e qualificação da
cadeia Notes, preservando configuração efetiva e rollback. A execução abaixo
realiza esse escopo. Não houve commit/push, publicação de imagem ou promoção
do MCP Notes. A autorização foi registrada uma vez, sem aprovações repetidas
para cada schema, teste ou documento.

Não acrescentar registry, credenciais, push de imagens, shell/argv genérico,
socket Docker no agente, troca implícita de builder/store ou migração de HOME.
Não implementar a fase de verificação de runtime da 0030 nem encerrar F5.0/F6.0.

## 2. Evidência e relação com o trabalho recente

| Fonte | Resultado que deve ser preservado | Consequência para este plano |
| --- | --- | --- |
| [0028 e remediação 0026–0028](./POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md) | Build por receita, snapshot, scan/SBOM, autorização derivada, gestor com CAS, rollback e remoção seletiva implantados | Estender esse pipeline; não recriar a ponte nem repetir a campanha Weather |
| [Descoberta e tools](./POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md) | `image_build`, `image_job`, `image_scan`, `image_authorize`, `image_remove`, recuperação por request e CLI comum | Novos campos precisam atravessar schemas/projeções reais e runners legado/V2 |
| [Grants registrados](./POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md) | Identidade canônica, build genérico sem associação MCP, scan existente com vínculo ao projeto | Não usar nome do diretório/servidor como prova de ownership nem exigir MCP para uma base |
| [0031](./POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md) | Credenciais host, recibos recuperáveis, efeitos incertos sem reenvio automático | Reusar o padrão de recuperação; não ampliar a capacidade VCS |
| [0032](./POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md) | Diagnóstico seguro, receita efetiva e backend único de administração, implementados em `4ef530f64f` | Estender diagnóstico estruturado e projeção de receita; preservar revisão, refresh, permissões e redação de secrets |
| [0030](../../issues/closed/0030-host-executor-cannot-verify-the-built-container-runtime.md) | Ausência de harness de runtime no pipeline | Inspecionar identidade/descriptor não demonstra usuário efetivo, HTTP ou conformance do container; issue permanece independente |
| [Migração Docker](../../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md) | Agente OCI e executor host separados; nativo preservado para rollback | Qualificar ambos os lados da ponte implantada, sem aplicar o fluxo de instalação nativa |
| [Notes stage-2, §§8–9](../../../../../percival-notes-mcp/docs/plans/2026-10-27-stage-2-remediation-plan.md) | Base wheelhouse construída mas sem nome; sonda com base nomeada funciona; variante offline falha | Usar esse fluxo como reprodução final, sem confundir base intermediária com candidata de produto |

O registro Notes de 2026-11-09 é posterior à tentativa ainda pendente no plano
0032: documenta decisão de Bill por `network: default` somente em Notes, gate
`HIGH`/`CRITICAL`, build `11799cce7e34217065d6e888fa5febb85fab06764dcc1795cdc6164ab68094e7`
concluído, imagem `sha256:0001085057eb7bf00a8ad62fced40c6058bd64490f768294699b400105f1c056`,
scan/SBOM e smoke MCP. Trata-se de evidência documental do outro projeto, não
de inspeção live feita nesta análise. A seção 9 ainda descreve o descarte antigo
de stderr; o código atual contém `Diagnostics.capture`. Reconciliar a cronologia
e os recibos antes de atualizar o estado da 0032. Não restaurar automaticamente
`network: none` do registro anterior nem repetir o build com rede só para aceite.
O objetivo offline continua aberto e tem seus próprios critérios.

No checkout `c9ba26df02`, `maintenance.ts` usa exporter
`type=docker,rewrite-timestamp=true`, sem nome, lê somente `image.id` e inicia
scan pelo `imageId`. `Receipt` é estrito; `Job` e as projeções públicas precisam
ser atualizados juntos. `remove()` usa `docker image rm <imageId>` sem force:
adicionar tags muda as condições dessa operação, portanto não basta modificar
o argv de build. `RuntimeImageSchema.EffectiveRecipe` e `effectiveRecipe()`
também não representam dependências locais hoje.

## 3. Desenho e limites técnicos (contrato final na §7)

### 3.1. Nome automático reservado por job

Dar a toda nova saída um nome derivado pelo executor, por exemplo
`positronic-build/<hash-da-identidade-canônica>:<job-id-completo>`.
Usar identidade estável do projeto e ID completo do job, com gramática Docker
e limites de tamanho validados. Commit curto sozinho não distingue snapshots
dirty, receitas ou builds distintos. O nome é determinístico para o retry
exato e não é um alias móvel como `latest`.

Incorporar o nome ao exporter ou a `--tag`, conforme suporte comprovado na P0,
mantendo `rewrite-timestamp`, plataforma única e demais parâmetros canônicos.
Não aceitar nome arbitrário do modelo nem sobrescrever uma tag existente que
aponte a outro conteúdo. O namespace é reservado por contrato, não protegido
contra outros processos host do mesmo owner; sempre revalidar conteúdo.

Esta solução dispensa `outputName` configurável e `image_tag` genérico no
primeiro incremento. Jobs antigos permanecem consultáveis e removíveis pelas
regras existentes, mas não ganham identidade inventada. A prova pode reconstruir
a base pelo caminho novo; recuperar/taguear uma base histórica só deve entrar
se evitar um rebuild necessário e com contrato estreito próprio, sem edição
manual de store pelo agente.

### 3.2. Identidade observada, sem confundir manifesto e configuração

Preservar `imageId` com a semântica usada hoje pelo gestor. Acrescentar campos
aditivos: `imageName`, `manifestDigest`, `manifestMediaType`, `localReference`
e estado explícito da resolução. `localReference` será o nome com digest de
manifesto cuja resolução foi comprovada no store/builder suportados. Nunca
preencher `manifestDigest` copiando `imageId` apenas porque ambos têm formato
`sha256:`. Distinguir manifesto de plataforma e índice; o incremento continua
single-platform, sem introduzir builds multiarch.

Ler `--metadata-file` e inspecionar a saída efetivamente carregada com comandos
fixos do executor. Selecionar somente campos necessários: não transportar JSON
bruto, annotations, env, labels ou provenance potencialmente secretos. Cruzar
config digest, descriptor, plataforma e nome com o resultado do build e os
artefatos escaneados. Um digest do exporter não prova sozinho que o store o
preservou nem que o builder consegue consumi-lo. `RepoDigests` vazio em imagem
local não deve ser confundido com ausência de manifesto.

Na combinação suportada, sucesso completo de build novo exige identidade
consumível verificada. Descriptor ausente/inconsistente ou store incompatível
produzem estado/erro específico, com recibo da saída parcial; não declarar
`complete`, autorizar ou substituir identidade por valor estimado. Recibos
antigos e scan-only podem omitir os campos, com ausência explícita na interface.
Ter manifesto local não equivale a publicação ou possibilidade de pull remoto.

### 3.3. Bases locais explícitas e diagnóstico por evidência

Introduzir declaração estreita de dependências locais da receita. A proposta
é uma lista `localBases` de IDs de jobs produtores concluídos do mesmo projeto;
o executor deriva nome e digest desses recibos, sem duas fontes autoritativas
para a identidade. Integrar aos schemas da receita e configuração de projeto,
com origem/precedência explícitas como nos campos existentes. Não permitir que
um arquivo de projeto conceda acesso a imagens de outro projeto ou altere roots,
builder, credenciais ou argv. Compartilhamento entre projetos fica fora deste
incremento e exigiria grant host próprio.

Na admissão, resolver e congelar dependências, identidade canônica, plataforma
e recibos produtores; antes de iniciar o build, revalidar presença, associação,
gate exigido e correspondência de nome/manifesto/configuração no store usado
pelo builder. Preservar a evidência de dependências no recibo mesmo se o build
falhar. Referência ao job não autoriza um produtor que falhou ou foi interrompido.
Uma base report-only deve continuar identificada como tal; zero findings e gate
vazio não se tornam aprovação de um gate bloqueante. Definir em P0 como o gate
vigente valida o scan do produtor, sem invalidá-lo só porque o Dockerfile da
receita consumidora é outro.

Conferir que as referências locais externas usadas no Dockerfile congelado
correspondem às bases declaradas. Considerar `ARG` em `FROM`, múltiplos estágios,
`scratch` e `COPY --from` externo; não apresentar uma regex de `FROM` como parser
completo. Usar resolução/parser compatível ou restringir explicitamente a forma
aceita nesse modo, recusando casos não comprováveis com erro específico.
Projetos sem `localBases` preservam o comportamento normal de bases remotas.

Base declarada ausente ou divergente falha antes do build com motivo
`base-unavailable` e referência segura derivada de recibo autorizado. Separar
Engine inacessível, store/builder incompatível e acesso negado; não chamar todos
esses casos de base ausente. Preservar a classificação `registry-authentication`
para falhas de registry e o fallback seguro da 0032. Não inferir base local
ausente só pelo texto `pull access denied`, nem retornar stderr arbitrário.

`--network none` controla os comandos `RUN`, não todo o tráfego do builder.
Fetch de frontend, resolução de base e cache podem usar rede separadamente.
A prova offline precisa observar/bloquear egress desses caminhos na fixture,
com frontend e insumos já disponíveis, sem alterar rede global do host.
Um driver isolado pode não enxergar o store do Engine: nesse caso anunciar
incompatibilidade, sem pull de fallback ou troca silenciosa de driver. Suporte
geral a outros drivers/stores é expansão futura; ausência de suporte ao ambiente
atual impede declarar esta issue resolvida.

### 3.4. Ownership, retenção, falhas e remoção

Nomear a imagem é uma nova escrita de metadados host e pode colidir ou alterar
retenção. Registrar essa revisão na ADR 0054, apesar de o executor já acessar
Engine. O poder proposto fica limitado às próprias saídas admitidas, com
permissões/grants de build existentes; não inclui retag de imagens alheias.
Nome não autoriza execução pelo gestor nem promoção de MCP.

Persistir intent do nome antes do efeito, depois a identidade observada. Em
perda de resposta/restart, consultar e reconciliar o efeito daquele job; nunca
reconstruir ou sobrescrever tag automaticamente. Falha de scan, cancelamento
ou queda após carregar a imagem devem deixar saída parcial identificável para
inspeção/limpeza autorizada, sem autorização derivada de job incompleto.

Registrar dependências entre jobs e proteger bases usadas por consumidores
admitidos/ativos, além das referências e autorizações já protegidas. Retenção
histórica de recibo não é lease eterno: documentar quando a dependência está
protegida e quando a limpeza explícita é permitida. Se uma base for removida
posteriormente, a próxima tentativa deve diagnosticar a ausência; não apagar
o vínculo histórico. Tags protegem do prune de imagens penduradas, não de toda
ação externa de limpeza; não prometer retenção absoluta.

Adaptar `image_remove` para remover apenas a referência própria verificada e,
quando seguro, a imagem correspondente, sem force/prune. Conteúdo idêntico
pode ter múltiplas tags/jobs: distinguir retirada de tag própria de remoção
efetiva do conteúdo, preservar referências alheias e retornar resultado honesto.
Persistir recibo do pedido/resultado com image ID, nome e manifesto, recuperável
sem repetir efeito incerto; consultar estado antes de resolver retry. Revalidar
grants e proteções sob a serialização existente. O caminho legado continua
sem enfraquecer as proteções por não ter nome/manifesto.

## 4. Execução

| Etapa | Trabalho e evidência esperada | Estado |
| --- | --- | --- |
| P0 — contrato e reprodução | Fixture descartável com a combinação de Engine/Buildx/driver/store do deployment; reproduzir saída sem nome, conferir iidfile, metadata e descriptor; provar nome+manifesto consumidos pelo segundo build. Fixar schemas, resolução de bases, compatibilidade e remoção antes de implementar | Concluída |
| P1 — executor | Intent/nome reservado, exporter, metadata/inspect limitados, identidade cruzada, dependências congeladas, preflight e diagnósticos. Snapshot/scan/SBOM continuam vinculados ao mesmo conteúdo; registrar efeitos parciais e recovery | Concluída |
| P2 — superfícies | Propagar schemas por executor, `runtime-client.ts`, `runtime-image-schema.ts`, CLI, `runtime/access.ts`, contratos/descoberta e tools legado/V2. Expor suporte e ausência em executores/recibos antigos; conservar requestId e filtros de sessão/projeto | Concluída |
| P3 — lifecycle | Adaptar remoção e recibo durável, tags compartilhadas, proteção de dependências ativas e reconciliação sem efeitos duplicados. Preservar autorização/promoção e CAS do gestor | Concluída |
| P4 — testes e documentação | Executar matriz abaixo; atualizar ADR 0054, [capability MCP](../../capabilities/mcp-docker.md), [runtime OCI](../../guides/docker-runtime.md), runbook de manutenção e orientação distribuída onde o contrato mudar. Registrar resultados neste plano | Concluída |
| P5 — qualificação OCI | Quando autorizada, construir e implantar candidata identificada pelo fluxo Docker vigente, compatibilizar executor e agente e provar cadeia produtor→consumidor por tools do agente implantado. Confrontar health/MCP com baseline e preservar rollback | Concluída |
| P6 — caso Notes e fechamento | Quando autorizado, executar a cadeia offline Notes, vincular recibos e manifesto à evidência F3 no projeto e reconciliar pendência documental da 0032. Fechar 0033 somente com todos os critérios comprovados | Concluída |

P0 é prova restrita de identidade/build, não a implementação do harness de
runtime da 0030. P1–P4 podem avançar sem mutar deployment; P5/P6 são operações
distintas de publicar commits ou promover imagens de produto. Para a cadeia
Notes, preparar/ativar a receita variante somente no escopo autorizado, com
revisão e consulta do valor aplicado pelo backend da 0032. Não perpetuar uma
troca manual de JSON nem relaxar defaults ou gates globais.

A implantação deve reler a configuração Docker atual, versão, saúde, MCPs e
sessões trabalhando; preservar HOME, projetos, Journal opt-in, serviços e
recursos alheios. Registrar fonte/árvore, build record, imagem/digest e hash do
executor. Coordenar versões da ponte, invalidar descoberta e verificar tools
após a atualização. Preparar restauração da imagem/executor/policy anteriores;
não apagar bases ou recibos para fazer rollback. Não presumir que o checkout
ou a TUI já aberta corresponde à candidata implantada.

## 5. Verificações proporcionais

| Camada | Casos necessários |
| --- | --- |
| Identidade real | Nome e manifesto distintos do config ID quando aplicável; metadata/store consistentes; plataforma/media type corretos; consumidor por `nome@manifesto` sem `docker tag` manual |
| Resolução | Base declarada presente, ausente, nome reapontado, manifesto divergente, produtor de outro projeto/falho, gate insuficiente, Engine indisponível e builder sem acesso ao store; diagnóstico não inventa autenticação/localidade |
| Offline | Produtor preparado; consumidor com `RUN` sem rede; controle/observação de egress da fixture inclusive resolução/frontend/cache. Cache não pode mascarar o consumo da base: provar com consumidor novo ou cache isolado |
| Contratos | Recibos antigos/scan-only, executor antigo, schema estrito e campos preservados até `image_job`/CLI; descoberta informa suporte real; permissões legado/V2 e schedules continuam aplicadas |
| Concorrência/recovery | Retry exato, conflito de request, queda antes/depois do load/persistência, perda de resposta, cancelamento, falha de scan e reinício; sem segundo build ou overwrite automático |
| Remoção | Tag própria, duas tags/jobs do mesmo conteúdo, imagem em uso/autorizada, dependência ativa, tag alheia, job antigo e resultado incerto. Conferir conteúdo remanescente e recibo fiel, sem force/prune |
| Dados seguros | Metadata malformada/excessiva, diagnostics com valores sintéticos secretos/controles e referências não autorizadas; nenhum JSON bruto, path privado, env ou saída arbitrária cruza a ponte |

Priorizar testes do executor com processos reais e uma fixture Docker
produtor/consumidor; stubs de argv não provam resolução do BuildKit. Rodar testes
e `bun typecheck` dos pacotes afetados a partir de seus diretórios. Ao mudar
fontes incorporadas, usar `positronic-fork.py`, regenerar catálogo e executar
`check:arch`; atualizar ADR da família 0054. Se houver mudança pública de
Protocol/Server HttpApi, gerar Client por `bun run generate` em
`packages/client`, nunca editar gerados diretamente. Conferir documentação de
capabilities e `git diff --check`. Reusar resultados válidos da 0028/0031/0032;
não repetir auditoria global nem smoke Weather sem delta que os invalide.

## 6. Critérios de conclusão

- [x] C1 — Todo build novo concluído retorna `imageId`, nome, manifesto e
      referência local verificados, com contexto/receita/scan/SBOM associados;
      ausência em legado é explícita.
- [x] C2 — Segundo build pelo agente OCI implantado consome `FROM nome@manifesto`
      produzido pelo executor, sem passo manual de host ou registry.
- [x] C3 — Base local declarada ausente resulta em `base-unavailable` com
      referência segura; outras falhas mantêm classificação correta.
- [x] C4 — Evidência F3 Notes cita manifesto e cadeia de recibos do build novo;
      sucesso offline é comprovado com controle de egress além de `RUN`.
- [x] C5 — `image_remove` mantém ownership/proteções, resultado durável com
      nome/manifesto e recuperação sem repetição; tags/dependências não quebram
      limpeza seletiva nem removem recursos alheios.
- [x] C6 — Falhas parciais, restart, retries, versões antigas e projeções CLI/
      tools passam nas verificações afetadas; não há ampliação de privilégios.
- [x] C7 — ADR, capability e runbook atualizados; deployment identificado e
      saudável contra baseline, rollback preservado. 0030 continua independente;
      0032 só muda de estado após conciliar sua evidência específica.

## 7. Contrato fixado na P0

Engine 29.9.2, Buildx 0.38.1, driver `docker`/builder `default`, snapshotter
containerd. Nome completo: `docker.io/positronic-build/<sha256(projectKey)>:<jobID>`.
O exporter preserva `rewrite-timestamp=true`; `--tag` e `--metadata-file` são
aditivos. Nesta combinação `iidfile`/`.Id` retornam o **manifesto**, não a
configuração: `imageId` conserva a identidade observada no Engine, e
`configDigest` é campo separado. Metadata pode omitir `containerimage.config.digest`;
o descriptor carregado fornece `config.digest`. Cruzar metadata, iid, descriptor,
plataforma, nome e inspeção da referência com digest; índice/multiarch não é
aceito. Outras combinações sem essas provas falham explicitamente.

`localBases` contém até 16 jobs do mesmo projeto canônico. Para receita estática,
`runtime_policy_update`/CLI assinado administra esse campo no escopo do projeto,
com revisão/readback/reset; o campo não pode virar default global. Em projeto
dinâmico, configuração do projeto tem precedência e bloqueia override duplicado. O scan produtor deve
ter imposto todos os níveis exigidos pelo consumidor; gate vazio só satisfaz
consumidor report-only. A identidade/gate/hash de scan/SBOM ficam congelados no
recibo. Não se exige igualdade do Dockerfile produtor/consumidor. Modo local
aceita FROM literal, aliases e índices anteriores em COPY, continuação padrão
e ARG após FROM para metadados; outras bases externas precisam ser literais e
fixadas por manifesto. Expansão em FROM/COPY, frontend externo/alternativo,
heredoc, ADD, ONBUILD (incluindo instruções herdadas de bases locais) e RUN mounts/flags são recusados com `local-base-invalid`.
`BUILDKIT_SYNTAX` também é recusado nesse modo. Isso é uma restrição explícita,
não um parser Dockerfile geral nem uma promessa de isolamento de egress.

Remoção tem intent/resultado no recibo do job e é serializada com admissões e
autorizações. `referenceRemoved` e `contentRemoved` são separados; retirar tag
não declara que o conteúdo compartilhado desapareceu. Intent pendente/incerto
só é observado, sem repetir `image rm`. Recibos históricos não são leases de
bases; consumidores admitidos/ativos e proteções do gestor impedem remoção.
Registros antigos continuam consultáveis/removíveis; `imageResolution: legacy`
indica a ausência de prova nova, e scan-only usa `not-applicable`.

## 8. Registro técnico e referências externas

| Data | Registro |
| --- | --- |
| 2026-11-09 | Bill solicitou análise e criação do plano. Lidos AGENTS raiz/Positronic, issue 0033, issues relacionadas, planos 0026–0028/0031/0032/grants/descoberta, ADR 0054, contratos e pipeline atuais, migração e registro Notes §§8–9. Checkout inicial limpo em `c9ba26df02`; nenhuma operação de runtime executada. |
| 2026-11-09 | Recomendados nome reservado automático, manifesto observado, dependências locais explícitas e adaptação da remoção. Riscos a provar: driver/store, diferença entre digest exportado e carregado, egress fora de RUN e persistência de efeitos parciais. Escolhas propostas não registradas como decisão já aprovada de Bill. |

| 2026-11-09 | Bill solicitou executar este plano. Autorização registrada na §1 para P0–P6, sem commit/push ou promoção de Notes. P0: fixture `/tmp/positronic-0033-p0-20261109`, manifesto `922b46c8…`, config `04858fce…`, segundo build novo por nome@manifesto com sucesso. Revelada diferença real de semântica de `.Id` no Engine 29; contrato fixado acima. |
| 2026-11-09 | P1–P3 implementadas no checkout: nome/metadata/inspeção restrita, bases congeladas/preflight, projeções e remoção durável. Fixture real de `Maintenance` passou com dois builds/remoção pelo código novo; scanner dessa fixture é sintético (prova de identidade/lifecycle, não CVEs). Qualificação com scan real e egress controlado permanece pendente. |

Documentação primária consultada em 2026-11-09:

- [Buildx build: metadata-file, network e exporters](https://docs.docker.com/reference/cli/docker/buildx/build/): distingue config digest e descriptor no exemplo de metadata; `--network` se aplica a `RUN`. Não prova suporte do deployment específico.
- [Exporters OCI/Docker](https://docs.docker.com/build/exporters/oci-docker/): documenta nomes de saída e formatos; qualificar os parâmetros na versão real, sem mudar exporter por pressuposto.
- [Drivers do Buildx](https://docs.docker.com/build/builders/drivers/): drivers diferem no carregamento/store; a cadeia local precisa de prova na combinação suportada.

### Verificação e implantação desta execução

- Pacote MCP: `bun typecheck` e suíte com 117 passed/1 skip; depois da extensão
  de policy, 27 passed/1 skip no Bun OCI 1.3.14 para os quatro arquivos afetados.
  Fixture Docker real: 9 passed, incluindo produtor/consumidor/remoção.
- Projects: typecheck e 145 passed; aplicação: typecheck e 7 testes de tools
  legado/V2/permissões/recovery passaram. Client regenerado pelo comando
  canônico, sem delta gerado. `check:arch`, catálogo auditado e capabilities
  passaram. Casos de localBases/policy/reset e proteção de dependência ativa
  cobertos nos testes novos.
- Espelho de skill sincronizado com o template, validado pelo empacotamento e
  12 testes de seed no Bun OCI. A suíte completa de Workshop mostrou três
  falhas preexistentes de diretório `SKILL.md` em aprovação de `release-notes`
  (37 passaram); reproduzidas em Bun 1.4.4 e 1.3.14. Store e esses testes são
  idênticos a HEAD e não usam a skill alterada; não foram corrigidos fora do
  escopo. A prova específica dos assets passou.
- Notes antes da fixture: `uv run pytest -q`: 73 passed, 4 skipped. Checkout
  limpo em `245963760a0820ab90688765253267e294899ab5`; código do produto
  preservado. Dockerfiles de bases/variante são snapshots temporários da raiz,
  conforme a receita estática existente, com restauro entre etapas. Nenhum
  retag manual de base é usado.
- Candidata local de trabalho, não release: imagem
  `sha256:12eb906d8bf68bcf6802354190d60af668db4c5e73217fdd53d32c18105b3bf2`,
  versão `0.1.0-dev.c9ba26df0227.dirty.0e47ae1d1c50`, árvore
  `0e47ae1d1c50afd44366f452e228952d637e66b5723d4859de2e059e8c0964ee`.
  Build record: `/tmp/positronic-0033-oci-release-20261109T133000Z/build-record.json`;
  cópia persistente em `docker-candidate/real-fa4c69797ff0/evidence/issue-0033-build-record.json`.
  Executor `34e5d41ddc0b947edb1e3378e6e32d8bb8ef350edf8e0b7eb5aa33fc9e5d7b84`.
  Primeira build exploratória foi superada pela integração de policy; a segunda
  parou por espelho de skill divergente e não foi implantada. Os checks não
  foram contornados. Artefatos finais têm todos os inputs runtime conferidos
  contra o checkout; edições documentais posteriores não mudam essa identidade.
- Backup consistente em
  `/home/bill/.local/state/positronic/backups/issue-0033-20261109T125502Z`:
  artefatos/config/policy/recibos afetados e banco da autoridade OCI validado por
  SQLite quick_check; HOME inteira/caches não foram migrados ou copiados. Após a
  atualização, API saudável, zero sessões, seis MCPs ready, inventário/pins e
  containers alheios idênticos ao baseline. Startup policy, Journal e credenciais
  preservados. Procedimento de restauração preparado antes da troca.
- Agente V2 real (`MiniMax-M3.1-Flash`) usou runtime_capabilities, policy
  get/update/readback, image_build e image_job: runtime job `7cde7705…`,
  manifesto `acd98ac4…`, config `5392929f…`; wheelhouse job `fbf58677…`,
  manifesto `6b121102…`, config `df0b02cf…`. Ambos completos, scan Trivy 0.76.1,
  gate HIGH/CRITICAL e zero findings; wheelhouse congela o recibo runtime.
  Ajustes foram feitos pelo backend assinado, com revisão e sem relaxar o gate.
- Daemon Docker 29.9.2 descartável com network none, store containerd e tabela
  de rotas vazia. Build scratch passou; resolução externa negativa falhou
  como esperado. Essa fixture controla egress fora de RUN sem modificar a rede
  do host. Prova Notes com as bases novas e contexto exato passou conforme abaixo.

### Cadeia Notes e prova offline final — P6

Todos os jobs abaixo foram admitidos uma única vez por `image_build` em sessões
V2 reais do agente implantado; `image_job` exibiu a identidade verificada.
Receita `canonical`, `linux/amd64`, commit `245963760a0820ab90688765253267e294899ab5`,
snapshot dirty intencional do Dockerfile de fixture; código de Notes preservado.
Os três scans usaram Trivy 0.76.1 e impuseram HIGH/CRITICAL com zero findings.
`imageId` coincide com o manifesto observado neste Engine, sem alterar o campo
configDigest. Nenhuma imagem foi publicada, autorizada ou pinada pelo ensaio.

| Etapa | Job | Manifesto / imageId | Config digest | Scan SHA-256 | SBOM SHA-256 |
| --- | --- | --- | --- | --- | --- |
| runtime | `7cde77058751cbea7c5520a36188a7e054381e6f53413a6586d21a4af97fbbe6` | `sha256:acd98ac4e2e9309526b05125ab4f73776e29e981c282315928091662cde5fd67` | `sha256:5392929f6ae83d7b8d728c5155e38948c51808881c3b147abd6be702578da92a` | `975bd2c252102a8c7936f3e3dc06ac08dac817f525a543f449bcf3b5387c8f28` | `727147d4074e062f1c5ee424f50d3d6708595141e196b517883d0002091ffd7a` |
| wheelhouse | `fbf58677fa9afff22400c4022d0e91f759d078be4e7e5186d062ecae58897825` | `sha256:6b121102248681eb12761956d4efc87e5f7a3b65e951d9d1bd4e5db9a6d3a58c` | `sha256:df0b02cf75e45293fa2f10bddaea16651a98c60c192afcc727b21a18d9f4e700` | `2fd70687aaea57f7206992db7efdd6420a80e1578626569ab86a4b854ecfb196` | `4192b9db381e34b969c45e9738fa105d9a29cb185fdfbc5c172550b673756df9` |
| offline | `9ea5a1b33ec353d1054fb41513621aa8bd13c002c16992dc4034605783c6a86e` | `sha256:7b6a283b11c23ffff60e595dd490f2a3f00e75027e8e91a484cd59e17328f2c3` | `sha256:5f68a182bc5725e1914023a459bb75175559e6f60c87b419e4f93e0c5f6124f2` | `6fc2a16d0cd9bd7221be7851339c00497f6c88f8a858d6533e0c1fd0491e0afe` | `636338d62999b87d85740322fc80fcf5247715327f1e4b130616629f157b6afd` |

O nome é `docker.io/positronic-build/e3c0ebddd73c4cdd0650740249dcca7429cf40d7bfa225cc56be1fd5d7b8b7a0:<job>`;
cada recibo contém o `localReference` exato `nome@manifesto`. Wheelhouse declara
a base runtime; a variante declara ambas. Os parâmetros foram aplicados por
policy get/update/readback assinados, sem editar JSON host. Requests de build:
runtime `3d6aa90a3c8c7d8c47e7a9a81204eed87cb69547edaaf30b87ae62cc5b9ab3e1`,
wheelhouse `d4f07865a62aef042d5a8a14a7207f09312b96526172ab82a135551bc0ab6196`,
offline `fd1537d966af4a974c7143c279a1ec0c1813ba0a8224c833a5d3a153eb389017`.

A contraprova carregou as duas bases **com os nomes originais**, sem retag, em
DinD oficial Docker 29.9.2 (`docker@sha256:9e79b879b177fbd72c34376a3dd3d91747da5db49e1f560f76aea59561471977`),
driver docker/store containerd. NetworkMode none, tabela de rotas vazia e controle
negativo de resolução externa falho. Contexto reconstruído de `manifest.json`,
com cada arquivo/hash e modo de snapshot conferidos; SHA-256 do contexto
`aabfd4ebb2b4c61f5a3a5f8bc68169230a694c1d44ff39736de01b70bb4bc1c1`.
Build com `--no-cache`, frontend interno, sem fontes externas na variante e
`--network none` passou: manifesto isolado
`sha256:2d64bec6222997f133cbc8d98fbbfb44338a1eeb89ef04ba39f0e4fe77509e94`.
Essa imagem isolada é outra execução, não o artefato host `7b6a283b…`; não se
alega reprodução bit a bit ou scan da imagem isolada por equivalência.

Dockerfile original restaurado byte a byte. Policy voltou à revisão exata
`6ee7fa43cd5e36486e820e19ffa2523062cd9e4131cbe9b36dce8f57b3428721`:
network default, timeout 120000, gate HIGH/CRITICAL, sem localBases persistido.
O readback foi feito por tool; request de restauração
`fca1f1b88a4fe0857a78698646ded462d4ac2beed564fa34c3345066c3ac81fd`.
A variante offline versionada conserva seu placeholder/inatividade; a fixture
qualificada e as duas bases ficam identificadas para o próximo trabalho Notes.
O pin Notes `0001085057eb…`, os seis MCPs ready e containers alheios foram
conferidos contra baseline após a restauração. Vault não foi usado.

Recibos originais, scan/SBOM e manifestos permanecem no store host
`/home/bill/.local/share/positronic/docker-maintenance/<job>/`. Provas, mensagens
privadas das tools, Dockerfiles gerados e procedimentos estão preservados em
`/home/bill/.local/share/positronic/issues/0033/qualification-20261109/`.
O build record final tem cópia persistente no deployment. A restauração preparada
preserva HOME atual; recibos novos incompatíveis com o executor anterior são
arquivados, sem apagar imagens nem repetir efeitos. Não foi necessário rollback.

A [evidência F3 Notes](../../../../../percival-notes-mcp/docs/issues/2026-10-10-f3-status.md)
e o [plano Notes §10](../../../../../percival-notes-mcp/docs/plans/2026-10-27-stage-2-remediation-plan.md#10-qualificação-da-cadeia-offline-pelo-executor-0033--2026-11-09)
referenciam manifesto/cadeia e este registro. A pendência documental 0032 foi
conciliada com o recibo real anterior `11799cce…` (network default, complete,
scan/SBOM, gate HIGH/CRITICAL e zero findings) e sua nota F3 existente; não se
repetiu aquele build para aceitação. A 0032 foi encerrada em seu escopo.
A issue 0030 e a qualificação funcional da variante Notes permanecem distintas.


### Encerramento operacional

Evidência privada copiada para o diretório persistente acima, com scripts de
restauração e build record. Daemon isolado e volume anônimo removidos sem force;
retiradas somente as tags exatas das fixtures scratch e da candidata OCI
exploratória, após conferir IDs e ausência de containers. Bases/candidata Notes,
imagem OCI atual e versão anterior de rollback preservadas. `positronic
--version` confirmou a versão implantada. Checagens finais de catálogo,
capabilities, links e whitespace passaram. Não houve commit/push nesta execução.

### Qualificação funcional posterior pelo agente positronic

Registro adicional fornecido por Bill após o fechamento P6. O agente
`positronic` reconstruiu a cadeia pela receita `canonical` e pelo executor,
sem tag manual. Os três recibos reportam `imageResolution: verified`, Trivy
0.76.1, gate bloqueante HIGH/CRITICAL e zero findings:

| Etapa | Job | Manifesto / `imageId` |
| --- | --- | --- |
| runtime | `bbda217d…` | `sha256:acd98ac4…` |
| wheelhouse | `fd234fc2…` | `sha256:6b121102…` |
| offline (`--network none`) | `06e98ea0…` | `sha256:6c1640ce…` |

O relato confirma que runtime e wheelhouse têm os mesmos digests de base da
cadeia independente registrada na P6. Um segundo build offline do mesmo
conteúdo devolveu o mesmo image ID e `contextSha256` `ab88bb56…`; essa é uma
prova de repetibilidade dentro desta variante, não uma afirmação de que ela
deve ter o mesmo digest da variante P6, que divergia por não criar `/vault`.
Os três defeitos da variante funcional identificados pelo agente — script de
verificação do wheelhouse fora do contexto, `python3.12` ausente no estágio de
runtime e `/vault` sem titularidade `65532:65532` — foram corrigidos em
`e6a8005`.

O smoke funcional completo na imagem offline passou: status, stats, write,
read do marcador, search, rm e glob vazio. A Notes está na revisão 22, com
imagem `sha256:6c1640ce…`, allowlist mínima, rede `none` e vault da fixture F3.
O job/recibo da publicação Notes são `a005b01f…` / `4ae3214c…`, commit
`0a44d1c`. O candidato offline e a evidência R-05 mais a seção do tracker foram
registrados localmente em `pblabs-mcp-index`, commit `5564354`, sem remote.
O relato informa 71 testes aprovados e 7 ignorados.

O agente também confirmou o contrato temporal de autorização: `grant()` exige
que o digest da receita da policy permaneça igual a `recipeSha256` do job.
Logo, a sequência comprovada é build → autorização → pin → validação →
restauração da policy; restaurá-la antes da autorização resulta em
`policy-denied`. Após a operação, a policy retornou à revisão exata
`6ee7fa43…` (`network: default`, sem `localBases`) e
`persistedRevision == loadedRevision`. Esta execução amplia a qualificação
funcional registrada neste plano; não altera o escopo de publicação remota,
que não ocorreu.
