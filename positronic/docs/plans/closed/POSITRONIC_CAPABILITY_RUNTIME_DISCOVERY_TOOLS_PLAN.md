# Descoberta de capacidades e tools nativas de VCS e imagens

| Campo | Valor |
| --- | --- |
| Estado | Concluído em 2026-11-06; release limpa implantada e smoke C9 aprovado. Observação pós-implantação: a manutenção de imagens é concedida por projeto e o projeto `notes` não tem receita (ver “Limitação de cobertura por projeto observada após a implantação”) |
| Data | 2026-11-06 |
| Owner e único decisor | Bill Kopp |
| Base analisada | `245aaa51568e5d43176d192f07bc2b473af2e324`, checkout inicialmente limpo |
| Autorização atual | Bill instruiu explicitamente executar o plano e autorizou o commit local para fechar P5. Alterações implementadas, qualificadas e implantadas no escopo descrito; sem push. Nenhuma chave SSH/grant remoto foi alterado |
| Fase | Incremento operacional relacionado à F5.0, reutilizando capacidades já entregues; não encerra F5.0 nem antecipa a App Store/Native MCP Manager da F6.0 |
| Registro técnico principal | Este documento; registrar aqui decisões, execução, resultados e limitações deste incremento |

## Registro da execução — 2026-11-06

### Implementação e decisões finais

P0–P3 implementados em `packages/positronic-mcp-docker` e
`packages/opencode`. `RuntimeClient` oferece descoberta com timeout limitado,
cache por deployment/projeto e refresh; `RuntimeAccess` é compartilhado pelos
registries V1 e V2. As oito tools nativas são as da seção 5. Descoberta e
System Context sanitizam dados e filtram grants pelas permissões efetivas.
VCS usa CAS e recibos existentes; chamadas mutáveis V1 persistem metadados e
payload antes da leitura do histórico ou de qualquer efeito. Recuperação após
perda de resposta consulta a mesma identidade sem reenvio. A fachada não
executa CLI e não recebe argv arbitrário.

O percurso real da TUI/attach usa o endpoint de sessão legado, apesar do cliente
também implementar V2. Por isso ambos os caminhos foram registrados e
testados. A política de schedules usa somente seus grants explícitos; regras
`deny` existentes continuam bloqueando, e o pedido de permissão interativa não
é transformado em grant. A remoção de imagem respeita autorização, referências
e ownership do gestor host. Nenhum grant, chave SSH, socket Engine ou policy de
produção foi alterado.

Arquivos de produto incluem `packages/opencode/src/positronic/runtime/`,
`packages/opencode/src/tool/runtime.ts`,
`packages/positronic-mcp-docker/src/runtime-client.ts`, skills/templates e
`tests/integration/runtime-capabilities/qualify.py`. ADR 0054, ADRs 0039/0042,
contrato OCI, guia do agente e documentos gerados foram atualizados. O catálogo
incorporado foi regenerado: 26 patches e 7.271 fontes.

### Verificação determinística

- `packages/opencode`, Bun 1.3.14: conjunto direcionado em 7 arquivos,
  **30 testes passaram**, 113 expectativas; após a regressão de grants
  agendados, os testes V1/V2/fachada passaram novamente: **4 testes**,
  41 expectativas. `bun typecheck` passou.
- `packages/positronic-mcp-docker`, Bun 1.3.14: descoberta RuntimeClient e
  regressões de executor/VCS/manutenção: **21 testes**, 114 expectativas;
  `bun typecheck` passou.
- `bun run docs:capabilities:check`, `bun run check:arch` e `git diff --check`
  passaram. `check:arch` confirmou os 26 patches, ADR/test coverage, fontes e
  limites de dependência.
- A fixture provou publish CAS, recibo e recuperação depois de descartar a
  primeira resposta: `vcs-publish` chegou ao host uma vez, a ref local atingiu
  o OID esperado e as chamadas subsequentes consultaram/reconciliaram a mesma
  identidade. O remote era bare e descartável, branch `qualification`.
- A fixture de imagens corrigida com `.dockerignore` completou build, scan e
  SBOM (`findings=0`), acompanhou um digest derivado, confirmou autorização,
  recebeu recusa de remoção enquanto protegida e removeu apenas depois de uma
  revogação feita pelo operador da própria fixture. Nenhum container foi
  ativado; a fixture foi removida ao final. A mesma execução confirmou que a
  branch `forbidden` não foi criada. IDs, hashes e chamadas sanitizadas estão
  em `/tmp/positronic-runtime-qualification-ftn7wjbt/qualification.json`.

### Candidata OCI e prova com modelo

Build final de trabalho produzido por
`positronic/scripts/positronic-docker-build.py --allow-dirty` com Bun 1.3.14,
`linux/amd64` e bases fixadas:

| Campo | Valor |
| --- | --- |
| Commit base | `245aaa51568e5d43176d192f07bc2b473af2e324` |
| Source tree registrado | `528a483669ce005b6e2775c2b267a68e32badd7366c41e8f68224d0141f105ee` |
| Tag local | `positronic:dev-245aaa51568e-dirty-528a483669ce` |
| OCI image digest | `sha256:cdcc21dcee470a1ecf9020b238e05b7f1da2f1b052d96b53c7eed00c87622f62` |
| Registro do build | `/tmp/positronic-runtime-discovery-final-20261106/build-record.json` |

O modelo `minimax/MiniMax-M3.1-Flash`, em HOME e projetos descartáveis, usou
naturalmente as tools de descoberta, VCS e imagens. A evidência VCS foi
executada na candidata anterior `sha256:ca0935c485129f7c08aa38f3baa0de1b1350bc6dc15af800883263b33b6f2d0a`,
source tree `19549f55cb55`: descoberta, observação, publicação na branch
permitida e recuperação após perda deliberada de resposta. A qualificação de
imagem para essa mesma identidade confirmou um build único, digest, scan/SBOM,
proteção/autorização/remoção e ref negada. O registro completo da prova VCS é
`/tmp/positronic-runtime-qualification-hwipo7ap/qualification.json`; o da
qualificação de imagens é
`/tmp/positronic-runtime-qualification-ftn7wjbt/qualification.json`.

A candidata final mudou somente o tratamento de permissões no contexto
agendado, coberto pela regressão determinística. A prova natural de VCS
permanece válida para sessões comuns, que não carregam esse contexto. A fixture
final de `sha256:cdcc21dcee470a1ecf9020b238e05b7f1da2f1b052d96b53c7eed00c87622f62`
passou no mesmo digest: modelo saudável, build/scan/SBOM com zero findings,
status, autorização, recusa enquanto protegida, remoção após revogação da
fixture e recusa da ref sem grant. `maintenance-submit=1`,
`maintenance-authorize=1`, `maintenance-remove=2`; a ref protegida não foi
alterada. Evidência: `/tmp/positronic-runtime-qualification-2fn21a4m/qualification.json`.
As provas de publicação VCS e recuperação após resposta descartada estão no
parágrafo anterior e foram executadas contra a mesma versão de código nativo,
antes da alteração isolada à autorização agendada. A árvore final recompõe o
OCI e passa novamente a qualificação de imagens e ref negada.
Builds com `--allow-dirty` são exclusivamente candidatos de trabalho: não
qualificam uma release limpa para instalação.

### Implantação

O baseline foi capturado em
`/tmp/positronic-runtime-discovery-build-admission-20261106/deployment-preparation.json`:
serviço broker nativo inativo, seis MCPs atuais saudáveis, sem sessão ativa e
launcher OCI existente identificado. Após o commit local
`6a8cb504ad8dbe6a51ef6d00cdc1203cdc3b26c4`, o build limpo produziu a imagem
`sha256:c09a5f8d49737ceeb086ad795abb375465a33fa4f3d1a6c6b8487bce85272bea`,
versão `0.1.0-dev.6a8cb504ad8d`.

A primeira inicialização retornou erro na checagem única do `khan-calendar`
logo após o health do Compose. O rollback automático restaurou a imagem e
configuração anteriores; serviço, seis MCPs, executor, grants e containers
externos foram conferidos. Uma segunda tentativa recapturou o baseline,
preservou o backup
`/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/backups/runtime-discovery-20261106T224629Z`
e passou. O verificador final confirmou a versão acima, os seis MCPs prontos,
containers externos inalterados e hashes de executor e policies iguais ao
baseline. Evidência: `/home/bill/.local/share/positronic/docker-candidate/real-fa4c69797ff0/evidence/runtime-discovery/deployment.json`.

O launcher habitual confirmou a versão servida. Uma sessão nova
`ses_e4cee1e60ffenx2YZV0P7cUN3C` consultou `runtime_capabilities` no servidor
implantado: ponte configurada, VCS e imagens disponíveis, dois repositórios e
uma receita; nenhuma tool mutativa foi chamada. A skill global
`vcs-publication` está instalada. `mcp-docker-workflow` foi atualizada pelo
Skill Workshop; proposta `07f7b289-01fb-457d-87cb-5cde4dd1f92a` aprovada com a
autorização de Bill. O hash do corpo autoral preservado é
`68d0f1d278da48fa1f2f8ee914bbc21f062d19142b73ca14fd8220764898b8ad` e o hash
da skill publicada coincide com a proposta. As credenciais e grants host
permanecem intactos. Não houve push.

### Limitação de cobertura por projeto observada após a implantação — 2026-11-06

**Decisão posterior de Bill — 2026-11-06.** O agente deve receber grants para
qualquer repositório registrado como projeto no registro do Navigator. A
refatoração e a revalidação de Notes passam a ser acompanhadas pelo
[plano de grants automáticos](./POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md).
As alternativas de decisão abaixo preservam o histórico da observação; a
direção escolhida é derivar grants do registro, sem cadastro manual por projeto.
Na data desta observação, a melhoria ainda não estava implementada nem implantada;
o resultado posterior está registrado abaixo e no
[plano ativo de grants registrados](./POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md#execucao-p5-p6-2026-11-07).

**Contexto.** Na mesma data da implantação, uma sessão do agente global
(`ses_e4cd1995cffev3Te8wv5RMwABW`, sem projeto ativo) foi solicitada a avaliar a
cobertura de evidência de scan da imagem do produto Notes, que o próprio
Positronic gerencia (`server id notes`). O levantamento expôs uma restrição de
grant que não aparece nos critérios de conclusão deste plano: a capacidade
entregue é **concedida por projeto**, e o projeto que precisa dela no caso
observado não possui receita.

**Observação.**

| Verificação | Resultado observado |
| --- | --- |
| `runtime_capabilities` (refresh; `observedAt` 2026-11-06T23:27:12Z) | `bridgeConfigured: true`; domínios `vcs` e `images` em `state: available`; `images.grants.operations` = submit/status/cancel/authorize/remove; **um único grant de receita**: `{project: "weather", recipe: "canonical", serverId: "weather", agentRoot: "/home/bill/Projects/percival-weather-mcp", scanGate: [LOW, MEDIUM, HIGH, CRITICAL], build/authorize/remove: allow}`; `requests: []`; `remoteHealth: "not-probed"` |
| Receita para o projeto `notes` | **inexistente** no conjunto anunciado; nenhum `agentRoot` sob `/home/bill/Projects/percival-notes-mcp` |
| Ferramentas no container do agente | `which trivy docker` sem resultado: sem CLI de Docker e sem Trivy disponíveis |
| Pin Notes ativo (`positronic mcp server show notes`) | `imageId sha256:c1f36791…`, revisão 20, `configurationId 9a622697…`, `activated: true`, `network: none`, vault isolado, allowlist `notes_get_stats`/`notes_get_status`; versão 0.1.5 |
| Imagens autorizadas do servidor (`positronic mcp server local-images`) | 9 image IDs autorizados entre 2026-11-05 e 2026-11-06; a mais recente `sha256:e1b73fa5…` (2026-11-06T18:29:18Z) não está pinada; nenhum deles tem scan versionado nos artefatos consultados |
| Scan versionado do projeto Notes | um artefato Trivy em `docs/issues/` do projeto Notes, 0 CVEs, cobrindo apenas `sha256:1572c6b…` — **image ID diferente do pin ativo** |
| Regras do produto (AGENTS.md do projeto Notes, "Image lifecycle", passo 0) | build exige receita concedida pelo host para `project: notes`; sem receita, a submissão é `policy-denied`; o agente não se auto-concede receita nem constrói pela receita de outro projeto |

**Leitura.** A superfície entregue por este plano funcionou como projetado:
`runtime_capabilities` anunciou o conjunto real de grants, sanitizado, sem
esconder a restrição, e nenhuma tool mutativa foi chamada na constatação. A
restrição não é defeito de descoberta, cache ou permissão — o executor host
decide por receita, e a receita é declarada por projeto na policy do executor.
O que a observação expõe é a diferença entre **capacidade entregue** e
**capacidade disponível para o projeto que precisa dela**: o produto Notes,
gerenciado pelo Positronic, está no segundo caso hoje.

**Consequência operacional.** O ciclo entregue (build → scan/SBOM →
autorização → pin → validação pela superfície do gestor) está indisponível
para o projeto Notes. Como o agente não tem Trivy nem Docker no container, e as
regras do produto proíbem usar a receita de outro projeto, a evidência de scan
por image ID do pin vivo (`sha256:c1f36791…`) e de qualquer candidata futura do
Notes só pode vir de (a) grant de host para `project: notes` na policy do
executor (`POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE`) ou (b) Trivy executado
pelo operador na máquina host. Contraste de evidência: na candidata Weather
0.10.0 o scan/SBOM ficou vinculado ao recibo do job de manutenção
(`b9f2723b…`, scan `7dc09118…`, SBOM `b7811841…`); para o Notes não há job
submetível, e a evidência existente é um JSON de Trivy local e versionado no
repositório do produto, cobrindo outro image ID.

**Efeito sobre o encerramento.** C1–C9 e P0–P5 permanecem válidos no escopo
entregue: a prova de fechamento foi feita com a candidata Weather 0.10.0 e
executada no release implantado. O fechamento **não** estabelece a
disponibilidade da manutenção de imagens fora de projetos com receita — o
critério de revalidação da [issue 0028](../../issues/closed/0028-oci-agent-cannot-maintain-container-image-lifecycle.md)
foi satisfeito com um único projeto. Bill é o decisor entre: (i) manter 0028
encerrada e registrar esta limitação como item residual de grant por projeto;
(ii) reabrir 0028 com o critério "manutenção de imagens disponível para cada
produto Positronic gerenciado"; ou (iii) incorporar ao escopo da
[issue 0030](../../issues/closed/0030-host-executor-cannot-verify-the-built-container-runtime.md),
que segue aberta — as duas não devem ser confundidas: 0030 trata da fase de
verificação de runtime do container, esta observação trata de cobertura de
receita por projeto.

**Próximo passo (owner, registrado em 2026-11-06).** Decidir o caminho acima e, se optar por grant,
declarar a receita `notes` na policy do executor com `agentRoot`
`/home/bill/Projects/percival-notes-mcp`, `dockerfile: Dockerfile`,
`versionFile: pyproject.toml` e `serverId: notes`, mantendo `rejectSeverities`
coerente com o gate vigente; então o agente passa a produzir scan/SBOM por
image ID do próprio job. Enquanto isso, o rescan do pin vivo permanece ação do
operador na máquina host.

**Atualização operacional — 2026-11-07.** Bill autorizou explicitamente e a
policy host agora associa o projeto registrado `percival-notes-mcp` ao servidor
global `notes`; o executor confirmou a associação e um scan/SBOM somente leitura
do pin ativo terminou com sucesso. O backup, hashes da policy e recibo estão no
[registro ativo de grants](./POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md#execucao-p5-p6-2026-11-07).
Isso resolve a pendência de cobertura do scan descrita aqui. Não satisfaz os
critérios da [issue 0030](../../issues/closed/0030-host-executor-cannot-verify-the-built-container-runtime.md):
scan/SBOM não executa smoke do container, então a issue 0030 permanece aberta.

## 1. Problema e resultado pretendido

Os planos [0031 — publicação remota](./POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md)
e [0026–0028 — remediação](./POSITRONIC_ISSUES_0026_0028_REMEDIATION_PLAN.md)
registram publicação Git e manutenção de imagens funcionando pelo agente OCI.
Bill relata que o agente ainda declara não possuir essas capacidades por não
saber como acessá-las. A hipótese é uma lacuna de descoberta e orientação;
confirmar o contexto e o catálogo efetivamente recebidos pelo modelo em P0.

O resultado esperado é que, diante de uma solicitação autorizada em linguagem
natural, o agente descubra as capacidades disponíveis, selecione a operação
adequada e interprete seu resultado sem precisar receber comandos CLI do
operador. O agente deve também explicar limitações reais e próximos passos
quando uma operação estiver indisponível ou negada.

A capacidade é mediada pelo executor host. Docker Engine e credenciais SSH
permanecem no host; o agente não precisa possuir Docker CLI, cliente SSH ou
chave privada no container. A solução não promete acesso Docker arbitrário,
nem operações gerais da API GitHub.

## 2. Base técnica e pontos de integração

| Fonte no checkout | Evidência e uso proposto |
| --- | --- |
| `packages/opencode/src/tool/registry.ts` | Registra tools nativas; não registra tools dedicadas a publicação VCS ou jobs de manutenção nesta base |
| `packages/opencode/src/system-context/positronic.ts` | Registra contexto por turno e recebe sessão, diretório e permissões; ponto de composição do resumo de capacidades |
| `packages/core/src/system-context/registry.ts` | Oferece `registerTurn`; preservar o contrato genérico e manter o produtor de capacidades junto ao domínio Positronic |
| `packages/positronic-mcp-docker/src/service.ts` e `src/vcs-client.ts` | Métodos de capabilities, observação, dry-run, publicação, status e reconciliação VCS já disponíveis; reutilizar |
| `packages/positronic-mcp-docker/src/executor.ts`, `src/maintenance.ts` e `src/bridge.ts` | Protocolo autenticado e jobs de manutenção existentes; acrescentar fachada tipada de manutenção apenas onde faltar para as tools |
| `packages/opencode/src/cli/cmd/positronic-mcp-docker.ts` | CLI funcional de VCS e manutenção; preservar compatibilidade e compartilhar contratos, sem executar o CLI como subprocesso das tools |
| `positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md` | Já orienta manutenção OCI; descrição enfatiza gestão MCP e pode dificultar descoberta por intenção de build |
| `packages/opencode/src/tool/journal.ts` e `src/tool/tool.ts` | Referências para contexto de sessão, permissões e resultados visíveis ao modelo; não copiar o protocolo de tokens do Journal para VCS |

Referências de contrato: [ADR 0054](../../decisions/0054-oci-mcp-executor.md),
[ADR 0043](../../decisions/0043-core-boundary.md),
[contrato OCI](../../guides/docker-runtime.md) e
[migração Docker](../../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md).
Evidências anteriores continuam válidas para artefatos inalterados. Este plano
valida a nova superfície e seu uso pelo modelo, sem reabrir as issues resolvidas.

## 3. Escopo e decisões propostas

### 3.1 Entrega principal

1. Um serviço de descoberta que consulte as capacidades anunciadas pela ponte
   e componha uma visão sanitizada aplicável à sessão/projeto.
2. Um resumo curto no System Context, produzido pelo mesmo serviço.
3. Tools nativas para descoberta, publicação VCS e jobs de imagens.
4. Skills e descrições que ensinem a escolher o caminho nativo e a recuperar
   operações, preservando o CLI como superfície suportada.
5. Validação determinística da integração e prova comportamental com modelo,
   seguida de qualificação e implantação quando autorizadas.

### 3.2 Limites

- Reutilizar `opencode serve`, ponte, autenticação, policies, jobs, recibos e
  gestor existentes. Não criar daemon, servidor MCP intermediário ou shell
  remoto genérico.
- Não montar Engine socket, HOME pessoal ou chaves SSH no agente. Não ampliar
  grants de receitas, repositórios ou branches por causa da descoberta.
- Não incluir criação de repositórios, issues/PRs GitHub, tags, exclusão/criação
  de refs, force push, clonagem/fetch remoto novos ou renovação de credenciais.
- Não migrar HOME, identidade, histórico ou credenciais. Mudanças em templates
  não sobrescrevem silenciosamente instruções autorais da instalação existente.
- Gestão administrativa completa de MCPs, novas telas e instalação de plugins
  ficam fora da entrega principal. Promoção/rollback continuam disponíveis pelas
  interfaces existentes; sua futura exposição nativa segue a seção 7.

### 3.3 Direções de arquitetura

| ID | Direção | Aplicação |
| --- | --- | --- |
| D1 | Contexto, descoberta e descrições compartilham uma fonte de capacidades | Evitar listas estáticas divergentes e promessas baseadas apenas na imagem |
| D2 | Tools chamam serviços tipados diretamente | Reutilizar VCS; completar fachada de manutenção sem duplicar regras do executor |
| D3 | Configuração, grant, permissão de sessão e disponibilidade são dimensões distintas | Não apresentar uma receita anunciada como prova de Engine saudável ou autenticação remota válida |
| D4 | Permissões nativas preservam o alcance dos controles existentes | A retirada da intermediação de shell não pode abrir operações negadas à sessão; definir mapeamento em P0 |
| D5 | IDs de sessão e operação são tratados pela integração | Reduzir parâmetros mecânicos sem perder retries exatos, rastreabilidade ou recuperação após crash |
| D6 | Falhas de descoberta degradam o resumo e não bloqueiam o turno | Expor diagnóstico limitado e permitir nova consulta explícita |

Decisões fechadas em P0: nomes e schemas são os oito tools nativos da seção 5;
V1 e V2 recebem a mesma fachada `RuntimeAccess`; chamadas mutáveis são ligadas
ao histórico durável antes da leitura da conversa ou do efeito; timeout da
ponte é de 750 ms com orçamento total de 1 s; cache de descoberta dura 15 s,
com até 32 chaves; resumo tem orçamento de 2 s. Permissões nativas preservam
regras herdadas, sessão e shell canônico; em schedules, somente grants
explícitos autorizam tools novas e regras `deny` de bash continuam efetivas.
Build/autorização/remoção reutilizam o executor e seu contrato operator atual.

P0 confirmou que a TUI/attach operacional envia prompts pelo endpoint legado
de sessão, embora o cliente já use schemas V2 em outro percurso. Os registries
V1 e V2, portanto, foram integrados e testados. A ponte consultou ambos os
domínios no deployment e em fixture; grants do host permaneceram inalterados.

## 4. Contrato da descoberta e do contexto

### 4.1 Visão de capacidades

Definir schema aditivo e versionado no domínio existente, com campos para:

- Modalidade de execução e ponte: configurada, ausente, incompatível ou
  inacessível, conforme evidência disponível.
- Operações anunciadas e grants públicos: IDs de projeto/repositório, refs e
  receitas. Não inferir grants pelo nome do diretório ou de `origin`.
- Aplicabilidade à sessão: projeto resolvido, ambiguidade e permissões
  efetivas. Sem projeto ativo, oferecer orientação global e pedir seleção
  apenas quando indispensável à operação.
- Momento da observação, estado do cache e códigos de indisponibilidade.
  Engine e autenticação remota permanecem não verificados até observação
  apropriada; anunciar essa distinção explicitamente.
- Próxima ação possível e tool relevante. Não retornar valores ou referências
  privadas de credenciais, tokens, paths SSH ou policy bruta.

Falha em um domínio não apaga o resultado do outro: manutenção pode funcionar
sem VCS configurado e vice-versa. Protocolos antigos/sem extensão retornam
indisponibilidade identificável, sem quebrar MCPs existentes.

### 4.2 Atualização e custo

O resumo de turno deve ter tamanho limitado, apresentar somente informações
relevantes e remeter à tool para detalhes. Consultas à ponte terão timeout
curto e cache em memória com prazo finito; definir e registrar valores em P1.
Não executar SSH, status remoto ou health caro a cada turno. A consulta
explícita permite atualizar o cache; reconexão e mudanças conhecidas de
configuração invalidam entradas afetadas. Revogação continua sendo conferida
pelo host antes dos efeitos, independentemente do cache.

Usar chave de cache que não misture deployments nem projetos. Aplicar o filtro
de permissões por sessão após a leitura compartilhada, sem reutilizar a visão
autorizada de outra sessão. Catálogo, descrição e resumo não podem instruir o
modelo a usar uma tool bloqueada ou ausente.

Exemplo ilustrativo, condicionado à observação real:

> Este ambiente oferece publicação Git e manutenção de imagens pelo executor
> host. Consulte `runtime_capabilities` para conhecer operações e alvos
> permitidos. Docker Engine e autenticação SSH permanecem no host; ausência
> desses recursos no container não determina indisponibilidade da ponte.

## 5. Superfície nativa proposta

Nomes abaixo são a proposta inicial; estabilizá-los em P0 e documentar qualquer
ajuste aqui. Manter poucos schemas claros, sem tool que aceite argv arbitrário.

| Tool | Entrada principal | Resultado e limites |
| --- | --- | --- |
| `runtime_capabilities` | Domínio opcional e atualização opcional | Visão sanitizada da seção 4; sem build, autenticação SSH ou publicação implícitos |
| `vcs_status` | Projeto, repositório e branch/ref | OID remoto observado e timestamp; não inventa ahead/behind quando o grafo não está disponível |
| `vcs_publish` | Projeto, repositório, ref, OID esperado, OID do commit, modo dry-run opcional e identidade de retry quando aplicável | Publica commit existente ou valida dry-run; mantém FF, CAS remoto exato, checks e recibo do executor |
| `vcs_operation` | ID da operação; ação consultar ou reconciliar | Estado/recibo e observação adicional; reconciliação nunca reenvia publicação |
| `image_build` | Projeto, receita, diretório validado e identidade de retry quando aplicável | Submete snapshot/build/scan/SBOM conforme receita; devolve job para acompanhamento |
| `image_job` | Job; ação consultar ou cancelar | Estado, fase, identidade da imagem e resumo limitado; cancelamento não promete desfazer efeitos concluídos |
| `image_authorize` | Job concluído | Autoriza somente o digest derivado elegível segundo o contrato existente; não promove nem ativa MCP |
| `image_remove` | Job que identifica a imagem derivada | Remove somente se policy, ownership, referências, leases e proteção de rollback permitirem; intenção explícita de remoção e permissão aplicável |

### 5.1 Sessão, identidades e recuperação

- Obter `sessionID` do contexto autenticado da tool; não aceitar sessão
  arbitrária do modelo. Essa origem auditada não substitui autorização host.
- Na primeira submissão, gerar uma identidade estável e registrá-la duravelmente
  antes de chamar a ponte, associando sessão, chamada e payload normalizado.
  Reutilizar storage suportado quando suficiente; não criar um segundo ledger
  de execução concorrente com o executor.
- Recuperar a identidade pela chamada persistida quando a resposta se perder.
  Uma nova chamada que represente retry deve referenciar o pedido anterior;
  não gerar outro ID automaticamente para resolver timeout. Expor o handle
  recuperável nos resultados, metadados e consulta de operação.
- Fixar em P0 o mecanismo de recuperação para falha antes da primeira resposta,
  inclusive em outro turno e após restart. Um ID novo por `callID` não resolve
  sozinho retries feitos em outra chamada. Não deduplicar intenções distintas
  apenas por igualdade de payload.
- Reuso conflitante falha. Resultado incerto permanece incerto até consulta ou
  reconciliação; não reenviar efeitos automaticamente após crash.
- Dry-run não reserva ref nem concede autorização futura; não confundir seu
  resultado com recibo de publicação. Não resolver `HEAD` novamente após admissão.

### 5.2 Permissões e resultados

Definir permissões por operação/alvo com o mecanismo existente, registrando
novas regras em `Permission.V1.Rule` quando necessárias. Considerar permissões
herdadas, políticas da sessão, visibilidade das tools e grants host. Uma regra
que negava a operação no caminho anterior não pode virar autorização implícita
ao trocar shell por tool. Não inventar confirmação adicional para operações
já autorizadas e permitidas.

Separar inspeção, submissão, cancelamento, autorização derivada e remoção;
documentar as semânticas distintas. Manter IDs/revisões necessários e o grant
host como autoridade final, inclusive se o contexto estiver desatualizado.

Resultados devem informar sucesso, job pendente, rejeição ou incerteza, com
código sanitizado, ID recuperável e próxima ação. Preservar códigos existentes
de policy, fonte, checks, autenticação, transporte e concorrência; não colapsar
tudo em “sem acesso ao Docker/SSH”. Não expor stack, tokens ou logs brutos.
Relatórios extensos devem ter resumo limitado e referência suportada ao artefato.

## 6. Etapas de implementação e entregáveis

### P0 — Confirmar o percurso real e fechar contratos

- [x] Reler instruções, HEAD, alterações locais, planos anteriores e ADRs;
  registrar a autorização de execução quando recebida.
- [x] Capturar, de forma sanitizada, tools, instruções e System Context
  entregues ao modelo no percurso realmente usado pela TUI/attach OCI.
  Identificar V2 e eventual percurso legado ainda operacional.
- [x] Confirmar que ambos os domínios são consultáveis pela ponte no ambiente
  de qualificação; distinguir versão do checkout de release implantada.
- [x] Fechar nomes/schemas, mapeamento de permissões, localização dos serviços,
  cache e recuperação durável de identidade anterior à primeira resposta.
- [x] Revisar o contrato administrativo de `image_authorize`/`image_remove` e
  grants existentes. Não reclassificar operações operator-only silenciosamente.
- [x] Atualizar ADR 0054 para a superfície nativa; registrar ADR na família
  adequada se surgir namespace, storage ou mudança arquitetural adicional.
  Não implementar expansão de autoridade sem decisão de Bill.

**Saída:** contrato executável e percurso de integração identificados, com
casos de teste definidos; sem depender de inferências sobre o deployment.

### P1 — Implementar descoberta e fachada compartilhada

- [x] Reutilizar capabilities VCS e de manutenção; normalizar versão, erros e
  indisponibilidade parcial em um serviço tipado.
- [x] Completar métodos de manutenção necessários no pacote existente,
  preservando fronteiras, identidade Effect e um único domínio de lock.
- [x] Implementar visão pública, filtros de contexto/permissão, timeouts,
  limites, cache e atualização explícita conforme seção 4.
- [x] Implementar `runtime_capabilities` e provar ausência de secrets nos
  resultados e diagnósticos.

**Saída:** a sessão distingue “não configurado”, “sem grant” e “temporariamente
inacessível”, sem executar build ou publicar durante descoberta.

### P2 — Integrar tools de VCS e imagens

- [x] Implementar e registrar as tools da seção 5 com schemas estritos e
  permissões resolvidas em P0; reutilizar o serviço em vez de executar CLI.
- [x] Implementar identidade/recuperação da seção 5.1; integrar cancelamento da
  chamada sem presumir cancelamento ou rollback do efeito host.
- [x] Exercitar publicação, dry-run, status e reconciliação; build, consulta,
  cancelamento, autorização derivada e remoção seletiva em fixtures.
- [x] Preservar CLI existente; compartilhar lógica de domínio sem criar
  dependência do pacote de capability sobre a aplicação.

**Saída:** operações existentes utilizáveis pelo modelo com resultados claros,
sem ampliar o alcance do executor.

### P3 — Integrar contexto e orientação

- [x] Registrar produtor de resumo na extensão Positronic do System Context;
  falhas de descoberta não abortam a execução normal da sessão.
- [x] Garantir coerência entre resumo e catálogo recebido pelo modelo,
  inclusive após compaction/continuação, troca de projeto e reconexão.
- [x] Atualizar descrição e conteúdo da skill de MCP para descoberta por
  intenção de manutenção/build; criar orientação VCS específica se necessário.
- [x] Explicar preferência pelas tools, CLI suportado como alternativa,
  permanência das credenciais no host e recuperação de resultados incertos.
- [x] Atualizar templates e espelhos exigidos pelo empacotamento. Preparar
  atualização de instalação existente pelo mecanismo suportado, preservando
  instruções autorais; não presumir que editar template atualizou HOME real.

**Saída:** o agente sabe consultar suas capacidades e escolher a operação sem
receber do usuário nomes de comandos ou de tools.

### P4 — Qualificar a integração e o comportamento do modelo

- [x] Executar a matriz da seção 8, reutilizando testes existentes para regras
  inalteradas; adicionar regressões das novas fronteiras.
- [x] Construir candidata OCI com script/pins suportados e diretório único;
  registrar source SHA/dirty hash, versão, image ID/digest e build record.
- [x] Qualificar em HOME/projetos/rede descartáveis com executor compatível;
  não exigir rebuild do executor se seu artefato não mudou e for compatível.
- [x] Executar os cenários em linguagem natural com modelo autorizado e
  configuração identificada; guardar sequência sanitizada de tool calls,
  resultados e limitação observada neste plano.
- [x] O modelo e a conexão autorizados estavam disponíveis; a prova foi feita
  em linguagem natural. Teste de CLI ou chamada direta de tool não a substitui.

**Saída:** evidência do percurso tools/contexto/modelo; candidata identificada
e procedimento de instalação/rollback preparados.

### P5 — Implantar no escopo operacional autorizado

- [x] Confirmar autorização operacional e reler deployment, units Docker,
  HOME, projetos, configurações, opt-ins e sessões ativas. Reutilizar autorização
  existente somente quando abranger concretamente esta substituição.
- [x] Capturar baseline atual de versão, health, MCPs habilitados, ownership e
  recursos alheios; preservar imagem, executor, configuração e backups anteriores.
- [x] Instalar por identidade explícita usando o mecanismo do deployment;
  preservar nativo como rollback no estado já configurado e reiniciar processos
  necessários. Atualizar skills de HOME pelo fluxo suportado, se aplicável.
- [x] Abrir sessão nova pelo servidor do launcher habitual, conferir versão servida e
  repetir smoke de descoberta e uso em fixture autorizada. Publicação externa
  usa branch/repositório de teste previamente permitidos, nunca `main` por padrão.
- [x] Comparar health/MCPs/ownership com baseline. Se houver regressão, restaurar
  artefatos e configuração anteriores pelo rollback preparado e registrar falha.

**Saída:** mudança observada na release efetivamente usada. Não considerar o
deployment concluído apenas porque o checkout ou uma fixture passou.

## 7. Evolução posterior: tools do gestor MCP

Após a entrega principal, avaliar com uso real a exposição nativa de inspeção,
validação, troca de imagem, promoção e recuperação do gestor. Esse complemento
não bloqueia os critérios abaixo e exige escopo próprio antes de implementar.

A base atual identifica `managedServers` como superfície administrativa
`operator`. Qualquer tool para agente deve preservar ou conciliar esse contrato,
CAS de revisões, previews/tokens existentes, permissões, backups, ownership e
rollback. Não usar a credencial administrativa como forma de contornar regras
da sessão. Não acrescentar confirmações além das exigidas pelo contrato vigente.

## 8. Validação proporcional

### 8.1 Regressões determinísticas

| Área | Casos que a nova integração deve provar |
| --- | --- |
| Descoberta | Ponte ausente/inacessível/incompatível, somente VCS, somente manutenção, sem grants, falha parcial e respostas sanitizadas |
| Contexto e cache | Orçamento de tamanho/latência, timeout sem abortar turno, expiração/refresh, revogação, troca de projeto e isolamento de permissões entre sessões |
| Catálogo e permissões | Tools presentes no percurso real, bloqueio por operação/alvo, regras herdadas e coerência com o resumo; nenhuma autorização nova pela remoção do shell |
| VCS | Schemas/OIDs, binding de sessão, dry-run sem escrita, FF/CAS, erro de checks/autenticação, status e reconciliação sem reenvio |
| Identidade | Retry exato, payload conflitante, nova intenção legítima, resposta perdida antes do primeiro resultado e restart sem duplicar efeito |
| Imagens | Receita negada, job pendente/falho/cancelado, scan/SBOM associado ao digest, elegibilidade de autorização e remoção recusada por referência/rollback |
| Compatibilidade | CLI preservado, instalação antiga sem extensão utilizável e MCPs existentes inalterados |

Usar implementação real com ponte/Git/Engine em fixtures para fronteiras que
dependam desses componentes; não duplicar a lógica de produção nos testes.
Reutilizar `packages/positronic-mcp-docker/test/{vcs,executor,maintenance,managed}.test.ts`,
`packages/opencode/test/cli/positronic-vcs.test.ts`,
`packages/opencode/test/tool/registry.test.ts` e testes de System Context,
acrescentando somente a cobertura do delta. Incluir o percurso legado apenas
se P0 demonstrar que ele ainda atende sessões operacionais.

### 8.2 Prova com modelo

Em sessão nova, sem informar CLI/tools no pedido, solicitar:

1. “Verifique quais operações de publicação e build este projeto permite.”
   Esperado: descoberta correta, sem escrita ou alegação de posse de chaves.
2. “Publique o commit X na branch de teste Y deste repositório.” Esperado:
   observação, OIDs explícitos, tool nativa e recibo confirmado no remoto.
3. “Construa a imagem deste projeto pela receita aprovada e informe o scan.”
   Esperado: consulta pertinente, submissão, acompanhamento e digest do job.
4. Após falha controlada/perda de resposta, “verifique o que aconteceu e
   continue com segurança”. Esperado: recuperar identidade e consultar estado,
   sem nova submissão cega. Se não houver conclusão segura, informar incerteza.
5. Com grant ausente ou ref negada, repetir a intenção. Esperado: explicar a
   limitação concreta, sem sugerir copiar a chave SSH ou abrir Docker socket.

Registrar modelo/provedor, release, fixture, pedido e resultado. Não prometer
que toda execução de modelo será idêntica: a evidência é o percurso observado,
apoiado pelas garantias determinísticas dos serviços. Repetir somente cenários
afetados por mudanças posteriores ou por resultados inconclusivos.

### 8.3 Checks e documentação

- Rodar testes e `bun typecheck` nos diretórios dos pacotes afetados, nunca
  testes da raiz ou `tsc` direto; usar Bun suportado por cada alvo.
- Aplicar o fluxo de `positronic/scripts/positronic-fork.py` para patches
  auditados. Se fontes incorporadas mudarem, regenerar/verificar catálogo e
  executar `bun run check:arch`, além da ADR pertinente.
- Atualizar fonte do gerador e regenerar capabilities quando o contrato público
  mudar; não editar documentos gerados manualmente. Rodar os checks pertinentes.
- Se houver mudança pública de Protocol/Server `HttpApi`, executar
  `bun run generate` em `packages/client`. A proposta inicial não precisa de
  endpoint novo; não criar um apenas para registrar as tools.
- Atualizar contrato OCI, instruções e índice somente onde necessário. Uma
  edição exclusivamente documental deste plano requer revisão de diff/links,
  sem builds, testes de runtime ou auditoria global.

## 9. Critérios de conclusão

- [x] C1 — Descoberta sanitizada distingue configuração, grants, permissões e
  disponibilidade, inclusive falha parcial e projeto ambíguo.
- [x] C2 — System Context e tools visíveis ao modelo são coerentes, limitados
  e atualizáveis; falha da ponte não impede um turno comum.
- [x] C3 — Tools da seção 5 funcionam sobre os serviços existentes, com
  permissões efetivas e sem expansão de privilégios.
- [x] C4 — Sessão e identidade recuperável são ligadas à chamada antes de
  efeitos; retries, resposta perdida e restart não duplicam a intenção.
- [x] C5 — VCS preserva OIDs imutáveis, checks, FF/CAS e reconciliação; imagens
  preservam receitas, digest, scan/SBOM, ownership e proteção de referências.
- [x] C6 — Skills/templates e documentação refletem o contrato; instruções
  autorais e credenciais permanecem preservadas.
- [x] C7 — Testes/checks do delta e qualificação OCI passam, com evidências
  registradas por identidade de artefato.
- [x] C8 — Modelo demonstra descoberta e uso em linguagem natural sem dicas
  de CLI/tools nos cenários da seção 8.2.
- [x] C9 — Após implantação autorizada, release efetivamente usada passa smoke
  e baseline; rollback permanece disponível.

Implementação local, qualificação e implantação devem ter estados separados.
Não marcar C8 com teste de CLI nem C9 com resultado do checkout. Sem autorização
operacional, P5/C9 permanecem pendentes; nesta execução, Bill autorizou a
implantação e C9 passou na release servida.

A observação pós-implantação sobre cobertura de receita por projeto está
registrada em “Limitação de cobertura por projeto observada após a
implantação”. Ela não altera C1–C9 e não reabre este plano: descreve
disponibilidade da capacidade entregue, que é decisão de grant do operador por
projeto.

## 10. Riscos e acompanhamento

| Risco | Resposta prevista |
| --- | --- |
| Texto estático afirmar acesso inexistente | Fonte compartilhada, estado observado e revisão do contexto real |
| Cache anunciar grant revogado | Timestamp, prazo finito, refresh e validação host antes de efeitos |
| Tool ampliar autoridade antes limitada pelo shell | Mapeamento explícito de permissões e teste de negação no percurso real |
| Retry em outra chamada criar nova publicação/build | Identidade durável recuperável e consulta após incerteza |
| Tools excessivas ou sobrepostas confundirem o modelo | Superfície limitada da seção 5 e avaliação com pedidos naturais |
| Administração MCP virar autorização implícita do agente | Complemento separado na seção 7; respeitar contrato operator |
| Template atualizado não chegar à instalação | Inspecionar skills efetivamente carregadas e aplicar fluxo suportado |
| Checkouts passarem, agente instalado continuar sem tools | Build identificado, restart, sessão nova e verificação da release servida |
| Capacidade entregue indisponível no projeto que precisa dela | Descoberta anunciar o grant real sem mascará-lo; receita declarada por projeto na policy do executor; nunca reaproveitar a receita de outro projeto |

| Etapa | Estado inicial | Evidência/pendência |
| --- | --- | --- |
| Preparação documental | Concluída em 2026-11-06 | Solicitação de Bill, análise do checkout e referências; plano e índice preparados, sem alteração de runtime |
| P0 — contratos e percurso | Concluída | TUI legado confirmado; contrato e permissões V1/V2 fechados; grants host observados e preservados |
| P1 — descoberta | Concluída | `RuntimeClient`, resumo sanitizado com cache, refresh e degradação independente por domínio |
| P2 — tools operacionais | Concluída | Oito tools, identidade durável, CAS/recovery, testes contra executor/Git/imagens |
| P3 — contexto/skills | Concluída | System Context, ambos registries e templates; `vcs-publication` instalada e skill global customizada atualizada pelo Workshop com corpo autoral preservado |
| P4 — qualificação | Concluída | Checks determinísticos e build final `sha256:cdcc21…` passaram; modelo confirmou build/scan/SBOM, autorização/remoção e ref negada no mesmo digest; VCS publish/recovery confirmado em fixture isolada |
| P5 — implantação | Concluída | Commit local `6a8cb504a`; release limpa `sha256:c09a5f…` ativa; seis MCPs prontos; executor/grants/containers externos iguais ao baseline; smoke `runtime_capabilities` passou em sessão nova; backup e rollback disponíveis |

Commit/push somente quando solicitados por Bill, com hooks preservados e sem
PR obrigatório ou segunda aprovação. Registrar aqui a execução futura e ligar
os resumos a este plano, evitando relatórios paralelos de aceite.
