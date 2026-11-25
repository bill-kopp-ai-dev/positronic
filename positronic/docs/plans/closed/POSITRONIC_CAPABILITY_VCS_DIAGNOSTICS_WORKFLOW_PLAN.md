# Plano — VCS: requisitos de checks, diagnostico e fluxo de publicacao

> **Encerramento administrativo em 2026-11-17:** plano consolidado em [F5 — execução nativa](../04-POSITRONIC_F5_0_EXECUTION_PLAN.md). As pendências foram transferidas e não são declaradas concluídas; o histórico abaixo descreve o ambiente e os limites registrados à época.

> **Revisão 2026-11-17 — [ADR 0057](../../decisions/0057-native-agent-runtime.md):** P1–P5 e resultados históricos devem ser lidos pelos registros detalhados, não pelo status inicial antigo. Os itens abertos de P3/P4 e compatibilidade com executor antigo precisam ser conciliados; validar tools, CLI, policy, recibos e skills na integração nativa sem presumir que o executor possa ser removido. A implantação OCI passada não qualifica a nativa.


| Campo | Valor |
| --- | --- |
| Status | Implementação e implantação históricas parciais; lacunas P3/P4 e qualificação nativa pendentes |
| Data | 2026-11-12 |
| Owner e decisor | Bill Kopp |
| Origem | Incidente de publicacao do `percival-khan-calendar` nesta data; pedido de Bill para planejar melhorias de tools e skills |
| Capability | VCS host-mediated, descoberta runtime e administracao de policy |
| Base | [ADR 0054](../../decisions/0054-oci-mcp-executor.md), [ADR 0055](../../decisions/0055-trusted-host-docker-access.md), [plano 0031](./POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md), [plano 0032](./POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md) |
| Registro tecnico | Este plano; registrar aqui deltas, evidencias e limites durante a execucao |

## Execução vigente para o alvo nativo

- [ ] Conciliar os itens P3/P4 ainda abertos com as evidências P5 e o código; verificar preflight, diagnóstico seguro, recibos, policy e compatibilidade.
- [ ] Qualificar descoberta, tools, CLI e skills com processo nativo e executor existente; registrar os limites antes de modificar a ponte.

As seções anteriores ao redirecionamento arquitetural, inclusive checklists de implantação OCI, são mantidas abaixo como evidência histórica; somente requisitos compartilhados compatíveis com as etapas acima permanecem aplicáveis.

## 1. Objetivo e resultado esperado

Permitir ao agente identificar o requisito exato que impede uma publicacao,
escolher uma correcao fundamentada e concluir o push autorizado usando as tools
existentes. Acrescentar uma inspecao tipada quando as interfaces atuais nao
conseguem explicar o perfil de checks. Reduzir investigacao especulativa,
tentativas equivalentes e alteracoes de policy usadas como atalho.

Resultado esperado para o incidente de referencia: antes de criar um hook ou
repetir a publicacao, o agente consegue ver qual hook o perfil exige, quais
dependencias faltam e quais executaveis estao indisponiveis. Se a solucao
exigir mudar o perfil, distingue essa decisao de reparar os requisitos e
explica seu efeito persistente no projeto.

Este pedido autoriza a elaboracao do plano. Implementacao, commit/push,
upgrade de skills em HOME real e deployment permanecem proximas atividades,
dependentes do escopo solicitado por Bill. Nao ha aprovador adicional nem
necessidade de repetir uma decisao ja registrada para o mesmo escopo.

## 2. Incidente e limites da evidencia

### 2.1 Fatos observados na sessao

1. `vcs_status` conseguiu observar `refs/heads/main`; descoberta e grants
   estavam disponiveis. Nao houve evidencia de falha de autenticacao SSH.
2. A publicacao `4f14015ce7b8730e19033ca69869bf42c2eaa3e9f1239c67cdf0e25f11736e31`
   falhou nos checks com `hook-missing`, exigindo `.githooks/pre-push`.
3. Depois de adicionar o hook, a publicacao
   `91d39d25e784cda5227e5fa790da26fafb6f20176294cc69ac0fff9f22d3b78b`
   falhou com `dependency-unavailable`. O diagnostico nao identificou a
   dependencia nem distinguiu ausencia, permissao ou tipo de arquivo invalido.
4. `runtime_policy_get` mostrava `checksProfile: host-configured` e apenas
   `none` como alternativa selecionavel. Isso nao demonstrava que desativar
   os checks era a unica correcao tecnica possivel.
5. A publicacao terminou com sucesso depois da alteracao persistente para
   `checksProfile: none` somente no projeto Khan. Pedido de policy
   `10e41ae76b26041d8b6923ea19bebc3e5e4646240985432f20f8e13796da182f`;
   pedido de publicacao
   `f022bf1bc9e4972a3e87a24802a0bc188d41d91fdc7103108003df52d44cd381`.
   `vcs_operation` reportou `succeeded` e `vcs_status` confirmou o remoto em
   `7e60053cb089ddf6f9900dd1c1faa2018b7b8745`.
6. Esse resultado comprova publicacao sob o perfil `none`; nao comprova reparo
   do perfil anterior nem identifica sua dependencia ausente.

A alegacao posterior de que houve uma tentativa rejeitada por SHA abreviado
foi retirada por falta de registro que a sustentasse. O schema exige OIDs
completos, mas essa exigencia nao prova que aquele erro aconteceu. Os
234 testes locais e a cobertura de 86,96% foram relatados no trabalho anterior;
nao foram reexecutados nem auditados nesta etapa de planejamento.

### 2.2 Problemas a resolver

- **Produto:** diagnostico perde o contexto da dependencia que falhou;
  consulta administrativa remove todos os detalhes de checks, inclusive
  requisitos relativos que poderiam ser expostos com seguranca.
- **Fluxo do agente:** investigacao de binarios/logs, especulacao sobre
  ferramentas e repeticao de raciocinio nao produziram o dado necessario.
- **Decisao de policy:** um pedido de push nao deve ser interpretado como
  escolha automatica de desativar checks. Reutilizar uma escolha explicita
  existente; perguntar apenas pela decisao material ainda ausente.
- **Relato:** distinguir erro de entrada, rejeicao anterior a admissao, job
  admitido que falhou e resultado remoto incerto; citar evidencia real.
- **Distribuicao:** o template de `vcs-publication` no checkout ja explica
  recibos duraveis de dry-run, mas a versao carregada nesta sessao nao tinha
  esse trecho. Verificar a versao instalada; nao presumir upgrade pelo seed.

## 3. Estado atual verificado no codigo

Todos os caminhos desta secao sao relativos a raiz do monorepo.

| Superficie | Arquivo(s) | Comportamento relevante |
| --- | --- | --- |
| Perfil e schemas VCS | `packages/positronic-mcp-docker/src/vcs-schema.ts` | `Checks` aceita `hook`, `bun`, `dependencies` ou `none`; OID aceita 40/64 caracteres hexadecimais |
| Execucao de checks | `packages/positronic-mcp-docker/src/vcs.ts` | Hook vem do commit alvo; dependencias sao abertas no root host com `O_DIRECTORY`/`O_NOFOLLOW`; Bun vem do perfil; o sandbox usa `/tools:/usr/bin`, sem rede |
| Perda de contexto | `vcs.ts`, bloco de abertura de dependencias | Um catch coletivo converte diferentes falhas em `dependency-unavailable` sem `expectedPath` |
| Diagnosticos publicos | `packages/positronic-mcp-docker/src/diagnostics.ts` | `Detail` ja possui `reason`, `stage`, `expectedPath`, `expectedReference`, exit e limites; nao possui detalhe tipado de requisito |
| Consulta de policy | `packages/positronic-mcp-docker/src/runtime-policy.ts` | Remove `values.checks` para proteger paths host; retorna identidade do perfil, origens, revisoes e nomes selecionaveis |
| Protocolo host | `packages/positronic-mcp-docker/src/executor.ts`, `vcs-client.ts` | Capabilities, observe, dry-run, publish, status e reconcile; nenhum endpoint especifico de inspecao de requisitos |
| Tools e recovery | `packages/opencode/src/positronic/runtime/{contracts,access,tools-v2}.ts`, `src/tool/{runtime,registry}.ts` | Contratos comuns, registros legado/V2, permissoes, handles duraveis e recuperacao |
| CLI | `packages/opencode/src/cli/cmd/{positronic-mcp-docker,mcp}.ts` | Fallback `positronic mcp vcs` sobre a mesma ponte |
| Skills | `positronic/share/templates/global-skills/{vcs-publication,runtime-policy-management}/SKILL.md` | Publicacao/recovery e administracao de policy ja separadas; detalhamento de diagnostico VCS precisa melhorar |
| Instalacao de skills | `packages/positronic-skill-workshop/src/seed-templates.ts` | Seed preserva arquivo existente; upgrade tem diff e aplicacao explicita pelo fluxo suportado |

`none` nao e um bypass irrestrito de Git: o backend ainda valida integridade,
ancestralidade, limites, FF e CAS. Ele recusa `core.hooksPath`, includes
incompativeis e `.git/hooks/pre-push` no checkout host. Um arquivo versionado
`.githooks/pre-push`, sozinho, nao e executado nesse perfil nem aciona essa
recusa. O diagnostico deve tornar essa diferenca compreensivel.

O plano 0032 ja entregou diagnosticos e administracao de policy. Este plano e
um incremento da mesma arquitetura; nao reabre o aceite anterior nem duplica
backend, daemon ou autoridade SSH. A ADR 0055 altera acesso Docker, nao elimina
o contrato VCS host-mediated.

## 4. Escopo e estrategia escolhida

### 4.1 Entregas

1. Enriquecer os diagnosticos das operacoes existentes com requisito e causa
   seguros, inclusive quando nenhuma inspecao previa foi feita.
2. Criar **uma** tool `vcs_preflight` de inspecao de requisitos, sem executar
   hooks, abrir SSH, escrever refs, instalar dependencias ou mudar policy.
3. Expor um resumo seguro do perfil efetivo e sua origem, reutilizando
   `runtime_policy_get` e descoberta; detalhes por alvo ficam no preflight.
4. Oferecer a mesma inspecao na CLI sobre um unico backend host.
5. Melhorar descricoes das tools e as duas skills existentes; distribuir a
   atualizacao sem sobrescrever personalizacoes silenciosamente.
6. Qualificar erro, correcao e publicacao em fixtures Git reais e registrar
   limites de qualquer verificacao posterior na instalacao.

### 4.2 Alternativas consideradas

| Alternativa | Avaliacao |
| --- | --- |
| Somente melhorar a skill | Ajuda a interpretacao; nao recupera informacao descartada pelo backend |
| Usar apenas `vcs_publish(dryRun=true)` | Reutilizar para executar validacao real quando necessario; hoje para no primeiro erro e pode executar checks caros |
| Colocar toda a inspecao em `runtime_policy_get` | Mistura administracao de policy com estado de arquivos/commit; consulta de configuracao nao deve executar hook nem sondar SSH |
| `vcs_preflight` + diagnosticos existentes | Recomendado: explicacao barata dos requisitos, separada da execucao de checks, com implementacao compartilhada |
| Novas tools de push, instalacao de dependencias ou SSH generico | Nao necessarias para este problema; aumentariam superficie sem resolver o contrato de checks |

### 4.3 Limites

Nao criar autodeteccao de linguagem que troque perfis silenciosamente, hook
generico de Python/Node, escrita livre da configuracao privada, instalacao
automatica de toolchain ou mecanismo que trate teste local como satisfacao
automatica de um check host. Provisionamento de dependencias e novos perfis
executaveis continuam separados da leitura de diagnostico.

Nao alterar agora a policy do Khan, remover/regravar seus commits ou repetir
seu push ja concluido. Se for decidido reparar e restaurar o perfil anterior,
isso tera escopo e evidencia proprios. Nao mudar defaults globais por causa de
um incidente em um projeto.

## 5. Contratos propostos

Os nomes abaixo sao proposta de implementacao; nao descrevem tools ja
disponiveis. Fechar schemas e limites em P0 antes de conectar as superficies.

### 5.1 `vcs_preflight`

Entrada: `project`, `repository`, `ref`, `targetOid` e `expectedRemoteOid`,
com seletores anunciados e OIDs completos. Nao aceita paths, remote URL,
shell, argv, perfil alternativo ou comando fornecido pelo modelo. O expected
OID e contexto do pedido, nao uma observacao remota feita pelo preflight.

Saida estruturada, versionada e limitada:

- `selection`, OIDs fixados e `observedAt`;
- `mode: requirements-only`, `remoteHealth: not-probed`,
  `executesChecks: false`, `reservesRef: false`;
- `effectiveChecks`: tipo, identidade do perfil, origem e fingerprint seguro
  dos requisitos; incluir revisao efetiva opaca quando disponivel;
- `requirements[]`: identificador estavel dentro do perfil, papel
  (`hook`, `dependency-directory`, `runtime`, `sandbox` ou `git-config`),
  local de verificacao (`target-commit` ou `host`), estado e causa tipada;
- para o hook/dependencia: apenas path relativo autorizado e normalizado;
  para Bun, Git e bwrap: nome logico e estado, sem path host absoluto;
- ambiente fixo do check em formato declarativo: rede desabilitada,
  PATH do sandbox e dependencias read-only; sem remote URL ou env privado;
- `requirementsState: ready|blocked|unknown`, contagens e `truncated`;
- proximos passos enumerados, por exemplo `add-required-hook`,
  `provision-host-dependency`, `repair-host-runtime`, `review-hook-config`,
  `request-profile-decision`. Sem comandos executaveis vindos de logs.

Semantica essencial:

1. Inspecionar o hook no **commit alvo**, incluindo modo Git e tipo. Nao
   considerar um hook nao commitado como presente no alvo. Usar leitura Git
   isolada e validada, sem carregar config/hooks do checkout do projeto.
2. Inspecionar dependencias/runtime no **host** com as mesmas regras de
   resolucao, symlink, ownership aplicavel e abertura do executor. Arquivo
   presente no container nao demonstra que esteja disponivel para o check.
3. Retornar todos os bloqueios observados dentro do limite, inclusive
   dependencia ausente mesmo quando o hook tambem estiver ausente.
4. `ready` significa somente requisitos inspecionados disponiveis. Nao
   comprova fsck completo, FF, sucesso do hook, autenticacao, rede remota ou
   publicabilidade. `unknown` nao pode ser promovido a sucesso.
5. Consulta nao cria job de publicacao nem recibo de efeito. Pode ser
   repetida apos perda de resposta; nao usa `retryOf`/`newIntent`. O registro
   normal da chamada continua sujeito a autorizacao e limites.
6. Publicacao/dry-run revalidam a configuracao e os recursos no momento de
   uso. O resultado nao e um ticket de aprovacao e nao elimina protecoes
   contra mudanca de arquivos ou policy entre inspecao e execucao.

Limites iniciais: ate 64 requisitos detalhados e 32 KiB de resposta codificada,
paths de ate 240 caracteres, timeout de inspecao de ate 5 s e leitura limitada
dos objetos Git necessarios. Se o perfil exceder o limite ou a verificacao
nao terminar, informar itens nao avaliados e `unknown`, salvo bloqueio ja
observado (`blocked`). Nao marcar `ready` com requisitos omitidos. Ajustar
esses numeros somente com evidencia de fixture e sem ampliar logs privados.

### 5.2 Diagnosticos de falhas existentes

Manter `code: checks-failed` e os reasons atuais para compatibilidade.
Adicionar detalhe opcional de requisito, com categoria, identificador, causa
enumerada e path relativo seguro quando permitido. Reusar `expectedPath`
quando couber, sem sobrecarregar campo com path absoluto ou texto de erro.

Mapear apenas causas comprovaveis: `missing`, `not-directory`,
`not-regular-file`, `not-executable`, `permission-denied`, `symlink-rejected`,
`path-mismatch`, `unclassified`. Nao inferir causas a partir de texto livre
de hooks. Quando nao for possivel distinguir bwrap de falha interna do hook,
preservar `sandbox-or-check-failed` com exit/timeout/overflow observados.

Preservar fechamento de todos os file descriptors mesmo quando uma dependencia
posterior falhar. A mesma classificacao deve alimentar preflight, dry-run e
publicacao, evitando implementacoes divergentes de validacao.

### 5.3 Configuracao, descoberta e compatibilidade

- Acrescentar projecao opcional `checksSummary` a consulta VCS: tipo, perfil
  efetivo, origem, hook relativo seguro, numero de dependencias e runtime
  logico. Nao realizar probes de arquivos/SSH dentro dessa consulta.
- Separar **perfil efetivo** de **perfis selecionaveis**. `host-configured`
  e identidade de fallback, nao necessariamente nome aceito em `set`.
  Voltar a heranca usa `reset: [checksProfile]`, quando esse e o nivel correto.
- Descoberta anuncia suporte a `preflight`, detalhes de diagnostico e permissao
  efetiva, sem executar a inspecao a cada turno. Reusar paginacao/cache atuais.
- Executor antigo: ausencia explicita de capacidade/detalhe, sem inventar
  requisitos. Usar diagnosticos existentes e dry-run somente quando util.
- Leitura de recibos antigos continua valida; ausencia de novo campo significa
  desconhecido. Campos opcionais nao devem desaparecer nas projecoes.
- Fingerprint deve representar apenas a projecao segura; nunca publicar hash
  novo de policy inteira, path de segredo ou material de autenticacao.

### 5.4 Permissoes e fronteira host

Registrar `vcs_preflight` nos mecanismos existentes com recurso
`projeto/repositorio/ref`, regras legado/V2 e comportamento de schedules.
Conceder publicacao nao implica conceder alteracao administrativa de policy.
O host revalida grant e seletores; uma identidade de repo nao redireciona root.

Nao expor token, chave, socket SSH, known_hosts, roots absolutos, policy
integral, remote com credencial ou stdout/stderr de hooks. Projetos alheios nao
recebem requisitos. Paths relativos tambem precisam de projecao segura:
rejeitar escape, controles e symlinks; quando nao representavel, devolver
identificador opaco e causa limitada, sem o texto original.

CLI proposta: `positronic mcp vcs preflight --project <p> --repository <r>
--branch <ref> --commit <oid> --expected-remote <oid>` sobre o mesmo schema e
backend. Compartilhar autorizacao aplicavel e nao criar bypass pelo shell.

## 6. Workflow e skills

Atualizar `vcs-publication` e `runtime-policy-management` existentes, sem criar
uma terceira skill com responsabilidades sobrepostas.

Fluxo recomendado:

1. Descobrir projeto/repo/ref exatos e recuperar pedidos anteriores relevantes.
   Se ha efeito incerto, consultar/reconciliar o pedido antes de nova intencao.
2. Inspecionar estado local e commits incluidos; resolver target imutavel com
   OID completo. Nao publicar arquivos ainda nao commitados nem incluir
   alteracoes alheias silenciosamente.
3. Consultar requisitos/policy quando o perfil for desconhecido, tiver mudado
   ou existir falha de checks. Usar preflight; nao torna-lo ritual obrigatorio
   em toda publicacao quando ja existe evidencia valida dos mesmos requisitos.
4. Corrigir a causa observada no escopo autorizado. Dependencia host ausente
   nao se resolve criando diretorios vazios por tentativa. Hook novo precisa
   corresponder a toolchain/sandbox exigidos, nao apenas existir no commit.
5. Se a correcao exigir escolha de perfil, explicar alcance persistente e
   consequencia. Reutilizar decisao de Bill ja registrada; se faltar essa
   escolha, perguntar uma vez e seguir com trabalho independente possivel.
   Pedido de push ou preferencia por menos burocracia nao e escolha de `none`.
6. Executar dry-run apenas quando necessario para retirar uma incerteza real.
   Dry-run executa checks, tem recibo proprio e nao reserva ref. Nao repetir
   equivalente apenas como nova aceitacao; publicacao mantem revalidacoes.
7. Observar remoto com `vcs_status`, fixar expected OID e publicar. Uma
   mudanca de ref exige revisar o novo estado, nao substituir o expected
   silenciosamente ou usar force.
8. Consultar `vcs_operation` ate resultado terminal ou incerteza explicita.
   Relatar target, resultado, mudancas de policy e limites reais da evidencia.
   `origin/main` local pode estar desatualizado apos push pelo host; isso nao
   invalida um remoto confirmado e nao exige outro push.

Incluir tabela curta por erro: entrada invalida (corrigir sem inventar job),
`hook-missing`, `dependency-unavailable`, `executable-unavailable`, conflito
de ref, erro de autenticacao/transporte, timeout e resultado incerto. Para
falha terminal conhecida, nova tentativa exige causa corrigida ou nova decisao;
para resultado incerto, nova chamada nao e recuperacao.

Instrucoes devem desencorajar extracao de binarios, busca indiscriminada em
bancos/logs privados e repeticao especulativa quando ha uma lacuna de produto.
Se o diagnostico nao existir, registrar exatamente o dado faltante e a acao
host necessaria, sem prometer descobrir o que a interface nao oferece.

## 7. Etapas de implementacao

### P0 — Fechar contrato e fixtures de regressao

- [x] Reproduzir hook ausente seguido de dependencia ausente em fixture Git
  local, sem GitHub ou policy de projeto real.
- [x] Definir schemas de preflight, resumo e detalhe opcional; confirmar
  limites, classificacao, permissoes e compatibilidade com executor antigo.
- [x] Escolher ponto de compartilhamento entre inspecao e execucao, sem mover
  ownership/validacao para a skill ou para o cliente.
- [x] Registrar o incremento de contrato na familia da ADR 0054, preservando
  a substituicao parcial pela ADR 0055. Nao criar novo namespace administrativo.

**Saida:** fixture demonstra a perda atual de informacao; contratos revisados
tecnicamente e checklist de testes pronto. Isso nao e aceite humano adicional.

Registro P0 (2026-11-12): schemas conceituais, limites de exposição e
compatibilidade estão nas seções 5.1–5.4; a decisão arquitetural foi registrada
na extensão da ADR 0054 acima. Inspeção e execução compartilharão validadores
host em `packages/positronic-mcp-docker`, com transporte/admissão separados.
Permissão será a regra VCS existente por projeto/repositório/ref; nenhum grant
administrativo novo. Fixture Git local já cobre hook ausente e recibo durável
(`test/vcs.test.ts`, “missing project hook…”); a sequência adicional hook
ausente → dependência ausente ainda precisa ser implementada junto ao backend
em P1, pois hoje não há contrato/API para expressá-la. Portanto a saída P0 e
os contratos estão fechados, mas a cobertura de regressão dessa sequência fica
pendente da implementação que a torna observável.

### P1 — Backend host e diagnostico preciso

- [x] Alterar `diagnostics.ts`, `vcs-schema.ts` e `vcs.ts`: classificacao por
  requisito, inspecao segura, limpeza de handles e erro preciso na publicacao.
- [x] Implementar preflight sem executar codigo do repo; inspecionar hook do
  alvo e requisitos host independentemente, dentro dos limites definidos.
- [x] Acrescentar resumo seguro em `runtime-policy.ts` e schema correspondente;
  manter regras de precedencia, revisao e escrita sem mudancas implicitas.
- [x] Conectar operacao `vcs-preflight` em `executor.ts` e `vcs-client.ts`,
  anunciar suporte e preservar erros/recibos antigos.

**Saida:** uma consulta identifica simultaneamente hook e dependencia ausentes;
publicacao sem preflight tambem preserva o requisito que falhou.

Registro P1 (2026-11-12): `Publisher.preflight` aceita somente selecao e OIDs
completos; valida grant/ref e formato sem observar o remote. Para perfil `hook`,
copia objetos locais para um bare temporario, consulta o hook no tree do commit
alvo e inspeciona dependencias do host com o mesmo `openDependency` usado pelo
freeze de publicacao. Nenhum hook e executado, recibo/ref/config/policy nao e
escrito e temporarios sao removidos. Saida tipada anuncia `requirements-only`,
`remoteHealth: not-probed`, `executesChecks: false`, limites de requisitos,
estado/contagens, ambiente declarativo e passos seguintes. A operacao foi
conectada ao executor e cliente; capacidades anunciam `preflight`. Diagnosticos
de hook, dependencia e Bun em dry-run/publicacao carregam categoria, id e causa
enumerada mantendo `checks-failed` e reasons existentes. `runtime_policy_get`
ganhou `checksSummary` sem paths absolutos ou detalhe integral de checks.
O exame Git tem deadline de 5 s e limita a copia privada a 32 MiB e 2.048
arquivos; exceder limites resulta em `unknown` para o requisito do alvo.

Verificacao P1: `bun typecheck` em `packages/positronic-mcp-docker` passou;
`bun test test/vcs.test.ts test/runtime-policy.test.ts` passou (28 testes, 160
assertions). A fixture combinada confirma dois bloqueios no mesmo preflight,
sem recibo e sem mudanca remota; outra confirma que dry-run sem preflight
preserva o identificador e causa da dependencia ausente. Limites: preflight usa
apenas objetos Git ja presentes no host e nao valida fsck completo, FF,
autenticacao, remote ou resultado do hook. CLI, tools/permissoes e distribuicao
permanecem para P2/P3.

### P2 — Tools, permissoes, descoberta e CLI

- [x] Atualizar `contracts.ts`, `access.ts`, `tools-v2.ts`, `src/tool/runtime.ts`
  e `src/tool/registry.ts` nos registros reais, incluindo regras aplicaveis.
- [x] Propagar os novos campos pelos schemas de entrada/saida sem descartes;
  manter separacao entre chamada de leitura e pedido duravel de efeito.
- [x] Implementar subcomando CLI sobre o mesmo cliente/backend; impedir
  argumentos de transporte ou execucao arbitrarios.
- [x] Confirmar comportamento em sessao global com projeto explicito,
  projeto ativo diferente, permissao negada e schedule restrito.

**Saida:** tools legado/V2 e CLI fornecem a mesma inspecao autorizada; nenhum
caminho novo publica, executa hook ou altera policy.

Registro P2 (2026-11-12): `vcs_preflight` esta registrado nas tools legado e V2,
com schemas compartilhados e permissao propria sobre projeto/repositorio/ref,
mais a regra shell correspondente. Discovery anuncia suporte do host e a
decisao de permissao por ref; leitura nao integra a lista de pedidos duraveis.
O CLI `positronic mcp vcs preflight` valida os OIDs e usa o mesmo cliente host;
rejeita argumentos arbitrarios de transporte e identidade de pedido. Como nos
demais comandos VCS, o acesso CLI depende da fronteira shell e do grant host.
`runtime_policy_get` e recibos preservam os novos campos pelos schemas da P1.

Verificacao P2: Bun 1.4.4; suite de runtime legado/V2 e policy passou (11 testes,
110 assertions); CLI VCS com executor autenticado passou (1 teste, 15 assertions).
`bun typecheck` em `packages/opencode` passou.
A fixture de acesso exercita diretorios de sessao distintos com projeto explicito,
negacao da permissao e schedule sem grant; V2 confirma filtragem e negacao de
schedule, legado confirma leitura sem admissao duravel. Catalogo incorporado foi
regenerado; `positronic-fork.py verify` e `bun run check:arch` passaram. A
validacao usa fixtures locais e nao implica instalacao ou deploy.

### P3 — Skills, instrucoes e distribuicao

- [x] Atualizar templates de `vcs-publication` e `runtime-policy-management`
  com o fluxo da secao 6 e exemplos baseados em fixtures, nao paths reais.
- [x] Atualizar descricoes curtas das tools e contexto runtime pertinente.
- [x] Sincronizar assets espelhados realmente existentes, inclusive
  `packages/positronic-skill-workshop/assets/runtime-policy-management/SKILL.md`;
  conferir caminho de empacotamento do template VCS antes de criar copias.
- [x] Validar seed/upgrade em HOME isolado: instalacao nova recebe versao
  atual, upgrade mostra diff, personalizacao e arquivo existente sao preservados.
- [ ] Exercitar roteiro conversacional com tools reais de fixture: diagnostico
  antes da correcao, nenhuma reducao automatica de checks e recovery correto.
  Nao usar teste de string literal da skill como prova de comportamento. Bill
  informou que fara essa prova diretamente atraves do agente de IA; o resultado
  ainda nao foi registrado.

**Saida:** orientacao descreve contratos disponiveis e chega ao agente; nao ha
tool ficticia apresentada como instalada nem upgrade presumido pelo seed.

Registro P3 (2026-11-12): templates descrevem diagnostico, perfil e recovery;
descricoes e contexto condicionam preflight a suporte e permissao. O asset
espelhado de policy foi sincronizado. VCS nao tem espelho no Skill Workshop:
`positronic/build/package.ts` inclui todos os templates e o seed OCI usa o
manifesto; o seed dev tambem percorre todos os templates. Nao foi criada copia
redundante. `seedAll`/`upgradeAll` do Skill Workshop listam policy, mas nao VCS;
para VCS a fixture exercita `seedSkill` e `upgradeSkill` com o template
distribuido explicitamente. Isto nao comprova uma interface de upgrade em lote
para VCS nem atualiza uma instalacao existente.

Verificacao P3: Bun 1.4.4; `test/seed-templates.test.ts` passou (13 testes,
58 assertions), `positronic/tests/seed_test.py` passou (10 testes),
`test/skill/command.test.ts` passou (2 testes, 58 assertions), e
`test/runtime-tools.test.ts` passou (3 testes, 55 assertions). Typecheck de
`packages/positronic-skill-workshop` e `packages/opencode` passou; catalogo foi
regenerado e `bun run check:arch` e `git diff --check` passaram. A fixture
usa executor autenticado e Git local: diagnostica dois bloqueios antes de
qualquer efeito, preserva perfil hook e ref, e exercita recuperacao pelo pedido
original. Isso e roteiro deterministico por tools, nao evidencia de uma
conversa executada por LLM; Bill fara essa prova diretamente atraves do agente
de IA, e o ultimo item permanece pendente ate seu resultado ser registrado.
Discovery e carregamento das duas skills foram exercitados nas localizacoes
global de teste e de projeto; nao houve verificacao de sessao implantada.

### P4 — Integracao, documentacao e fechamento tecnico

- [ ] Executar matriz da secao 8 e checks pertinentes ao delta; registrar
  comandos, runtime, resultados e arquivos modificados neste plano.
- [x] Atualizar [capability MCP Docker](../../../../docs/capabilities/mcp-docker.md),
  [runbook runtime](../../../../docs/guides/docker-runtime.md), ADR e instrucoes que realmente mudarem.
- [x] Para fontes incorporadas, usar `positronic-fork.py`, regenerar catalogo
  e verificar fronteiras. Se alterar Protocol/Server HttpApi, regenerar Client
  pelo fluxo suportado; nao editar arquivos gerados diretamente.
- [x] Registrar criterio por criterio; nao confundir testes de fixture,
  comportamento de LLM e disponibilidade na instalacao corrente.

Registro P4 (2026-11-12): integracao local e documentacao atualizadas; a ADR
0054 ja registra o contrato, sem nova alteracao arquitetural. A capability e
gerada a partir de `scripts/generate-capabilities-docs.ts`; o runbook explica
discovery, limites, compatibilidade, policy e recovery. Novos casos em
`packages/positronic-mcp-docker/test/vcs.test.ts` verificam hook ausente no
target apesar de presente no working tree, marcador nao executado, remocao de
dependencia apos preflight e recusa posterior, configuracao de hook no perfil
`none`, dependencias arquivo/symlink e Bun nao executavel. Nao houve mudanca em
Protocol/Server HttpApi. Catalogo e patch incorporado regenerados.

Matriz da secao 8: as fixtures existentes e P4 cobrem bloqueios simultaneos,
origem target/host, ausencia de recibo e mudanca de ref, perfil `none`, stderr
e segredo sintetico, revalidacao de dependencia/grant, autorizacao e recovery,
CLI/tools, seed/upgrade e discovery isolados. Nao estao demonstrados por teste
especifico de preflight: permissao de filesystem negada por UID efetivo,
Bun ausente, timeout/corte de resposta e vazamento de descritores, executor
antigo real, ou ausencia de conexao de rede observada por instrumento. As
fixtures de execucao cobrem limites de objetos, seguranca de symlink, CAS,
restart e saida nao confiavel; nao sao prova equivalente desses casos no
preflight. O roteiro deterministico nao comprova comportamento conversacional:
Bill executara essa prova diretamente pelo agente. Portanto a matriz integral e
o primeiro item P4 permanecem abertos ate preencher essas lacunas.

Verificacao P4: Bun 1.4.4; `bun test test/vcs.test.ts test/diagnostics.test.ts
test/runtime-policy.test.ts test/executor.test.ts --timeout 30000` passou
(33 testes, 180 assertions antes dos casos adicionais); `bun test
test/vcs.test.ts --timeout 30000` passou apos o delta (23 testes, 121
assertions). Em `packages/opencode`, suites de runtime da secao 8 passaram
(11 testes, 114 assertions), assim como suites CLI (3 testes, 24 assertions).
`bun typecheck` em `packages/positronic-mcp-docker`, `positronic-fork.py
catalog`, `bun run check:arch` (inclui `verify`), `bun run
docs:capabilities:check` e `git diff --check` passaram. Reutilizam-se os
resultados P2/P3 para codigo e ambientes inalterados. Alteracoes desta etapa:
teste VCS, gerador e capability MCP, runbook, este plano e catalogo/patch
incorporado. Nao houve instalacao, deploy, publicacao ou alteracao de policy.

| Criterio | Evidencia e limite |
| --- | --- |
| C1 | Fixture confirma identificador, path relativo e causa `missing`; outras causas de permissao seguem lacuna da matriz. |
| C2 | Dois bloqueios e separacao de checks confirmados; timeout e truncamento de preflight ainda nao exercitados. |
| C3 | Target versus working tree e dependencia removida apos preflight confirmados em fixture. |
| C4 | Dry-run sem preflight e recovery apos restart cobertos; executor antigo real permanece pendente. |
| C5 | Backend e autorizacao exercitados por tools/CLI em fixtures; sem prova instrumentada de ausencia de rede. |
| C6 | Resumo, alternativas e perfil `none` cobertos em fixtures; nenhuma alteracao automatica de policy. |
| C7 | Templates e roteiro deterministico cobertos; comportamento em conversa com LLM depende da prova que Bill executara. |
| C8 | Seed, upgrade explicito e discovery em HOME isolado cobertos conforme limites P3; instalacao atual nao verificada. |
| C9 | Checks executados acima passaram; matriz integral ainda tem lacunas identificadas. |
| C10 | Codigo e distribuicao no checkout qualificados localmente; deploy e verificacao operacional pertencem a P5, sem repeticao do push Khan. |

### P5 — Implantacao e verificacao operacional, quando solicitadas

- [x] Construir candidata pelo fluxo Docker canonico e registrar identidade
  da imagem, fonte, executor e compatibilidade de protocolo.
- [x] Atualizar agente/executor com baseline, backup e rollback existentes;
  nao reiniciar a propria sessao de trabalho sem coordenar o handoff.
- [x] Atualizar skills instaladas pelo fluxo suportado e confirmar conteudo
  efetivamente carregado em nova sessao com o launcher `positronic`.
- [x] Verificar uma inspecao real autorizada e um dry-run somente se necessario.
  Sob o perfil atual `none`, nao afirmar ter diagnosticado o antigo perfil hook.
- [ ] Publicacao real de um commit novo depende de pedido de push; nao criar
  commit vazio, ref temporaria remota ou reenvio do Khan para fabricar evidencia.

Registro P5 (2026-11-12): Bill solicitou a implantacao e fara depois a prova
conversacional. Build canonico limpo do commit
`cd429ea3d714bed3e458ee07a22ca0f45b86637e`, Bun OCI 1.3.14, produziu a
candidata `sha256:dc68701e87017443325e4aa3b416edfa6008a8975de92850276ba1883339ee5e`,
versao `0.1.0-dev.cd429ea3d714`; evidencias e manifesto em
`/tmp/positronic-vcs-p5-20261112-release`. O executor extraido da imagem e o
artefato do manifesto coincidem no SHA-256
`57af0805637f6e9389bd8328197c5671b180d2594d5b981b8243a9862a6bfb62`.
O smoke `python3 positronic/tests/docker-smoke.py --output
/tmp/positronic-vcs-p5-smoke-final <image-id>` passou sobre o digest final.
Primeira tentativa falhou ao extrair `drizzle-kit` do npm; repeticao limpa
com lockfile inalterado passou. O protocolo VCS continua na versao 1; o
executor efetivamente instalado anuncia apenas `status`, `publish` e `dry-run`,
sem `preflight`, de modo que o rollout exige atualizar ambos.

Baseline: agente e executor ativos, imagem anterior
`sha256:ebc4a863949c494b20550f631311c23248215ce125a1c681edd7499d2fbbd066`,
health OK, seis MCPs prontos no bootcheck, consultas de sessao ativa e status
vazias no instante observado. As duas skills instaladas estao anteriores aos
templates e nao foram sobrescritas. O controlador instalado usa alvo `agent`,
aponta para `/tmp/positronic-runtime-bun1314`, ausente, e o snapshot instalado
contem somente o inventario do agente. Alem disso, o SHA do executor rodando
e do arquivo instalado e `118a8a94415471238deb7b5b07c41384b1614cb8ec3ffff76bf13d27c699c20d`,
enquanto `deployment.json` registra outro digest. Essas divergencias exigem
reconciliar a identidade e provisionar/qualificar o controlador e inventario
para o executor antes do corte, com backup e rollback correspondentes; a
consulta momentanea de sessoes nao substitui barreira e drain. Nenhum servico,
skill, policy ou deployment foi alterado. A candidata e temporaria, nao esta
implantada; P5 permanece aberta e as lacunas P3/P4 continuam registradas acima.

Fechamento P5 (2026-11-12): o corte foi concluido no deployment de teste
existente, preservando a topologia operacional do Compose e os drop-ins do
executor. Backup completo dos arquivos de deployment, unit, drop-ins, executor,
policies e skills foi criado em
`/home/bill/.local/state/positronic/backups/p5-cutover-20261112T1819Z`.
O Compose ativo foi promovido para a imagem
`sha256:dc68701e87017443325e4aa3b416edfa6008a8975de92850276ba1883339ee5e`,
versao `0.1.0-dev.cd429ea3d714`, e o executor ativo foi substituido pelo
artefato SHA-256
`57af0805637f6e9389bd8328197c5671b180d2594d5b981b8243a9862a6bfb62`.
Os servicos `positronic-docker-executor.service` e `positronic-docker.service`
ficaram ativos; o container `positronic-agent-server-1` ficou saudavel e o
endpoint `/global/health` devolveu a versao candidata. O bootcheck confirmou
os seis MCPs ativados. `mcp vcs capabilities` anunciou V1 com `status`,
`publish`, `dry-run` e `preflight`; a inspeção real de
`alternative-positronic/alternative-positronic@main` devolveu o OID remoto
`460bd71631ab09d562262de5f49caa9322790d56`. As skills
`vcs-publication` e `runtime-policy-management` foram atualizadas pelo
`SeedTemplates.upgradeSkill` com confirmação explícita e a API de skills do
agente recém-iniciado as descobriu no escopo global. A prova conversacional
com LLM permanece deliberadamente para Bill.

P5 encerrada para implantação e verificação operacional do ambiente de teste.

**Ordem/recursos:** P0 → P1 → P2 → P3/P4 → P5. Executa o agente no checkout e
em fixtures locais; Bill e o unico decisor para escolhas ainda ausentes e
operacoes externas. Lotes sugeridos: backend/contrato, interfaces/skills,
qualificacao/rollout. Estimativa de prazo sera feita apos P0; nao ha compra,
servico externo ou nova infraestrutura prevista. Falha de compatibilidade
host bloqueia rollout, mas nao a implementacao/testes locais independentes.

## 8. Validacao proporcional

### 8.1 Matriz minima

| Grupo | Cenarios e resultado esperado |
| --- | --- |
| Requisitos | Hook ausente no alvo mas presente no working tree; dependencia ausente; dois bloqueios na mesma resposta; dependencia arquivo/symlink/sem permissao; Bun ausente/invalido; causa exata sem path absoluto |
| Origem dos arquivos | Hook lido do target; dependencia lida do host; nao confundir presenca no container; objetos/config malformados nao executam codigo |
| Sem efeitos | Hook de fixture com marcador nunca executado pelo preflight; nenhuma conexao ao remote, escrita de ref, config, policy ou instalacao de ferramenta |
| Perfil `none` | Sem checks executaveis; distinguir hook versionado inerte de `core.hooksPath`/hook local/includes recusados; nenhuma troca automatica de perfil |
| Seguranca/limites | Escape e controles em paths, saida maliciosa de hook, segredo sintetico, resposta truncada, timeout e FD leak; dados privados nunca expostos; incompleto nunca `ready` |
| Concorrencia | Dependencia ou policy muda entre preflight e execucao: execucao revalida e falha corretamente; fingerprint anterior nao concede passagem |
| Compatibilidade | Executor antigo, recibo sem novos campos e perfil host-default nao selecionavel; `unknown` explicito, sem fallback mutante |
| Autorizacao | Global com projeto explicito; projeto/repo/ref alheios; legado/V2/CLI; schedule negado; leitura nao concede administracao |
| Publicacao/recovery | Erro antes/depois da admissao, dry-run duravel, ref remota alterada, timeout com resposta perdida, consulta apos restart; nenhum push duplicado |
| Orientacao | Agente identifica bloqueio, usa dado retornado, pergunta apenas decisao de perfil ausente e nao inventa falha de SHA/SSH; evidencia conversacional distinta de teste unitario |
| Distribuicao | Seed novo, arquivo existente personalizado, diff de upgrade e descoberta em sessoes global/projeto; template != instalacao ate leitura verificada |

Usar repositorios Git e arquivos reais temporarios; remote bare local e ponte
autenticada de fixture. Para permissao de filesystem, executar com UID que
realmente observe a restricao ou registrar skip justificado. Testes com
subprocessos devem ter timeout explicito e verificar limpeza.

### 8.2 Comandos previstos

Executar dos diretorios indicados; nao rodar testes ou typecheck da raiz.
Usar Bun suportado pelo checkout e registrar `bun --version` na execucao.
Adicionar casos aos testes existentes; novos arquivos somente quando melhorarem
o isolamento de uma unidade real de comportamento.

Em `packages/positronic-mcp-docker`:

```sh
bun test test/vcs.test.ts test/diagnostics.test.ts test/runtime-policy.test.ts test/executor.test.ts --timeout 30000
bun typecheck
```

Em `packages/opencode`:

```sh
bun test test/runtime-tools.test.ts test/runtime-tools-legacy.test.ts test/runtime-tools-v2.test.ts test/runtime-policy-tools.test.ts --timeout 30000
bun test test/cli/positronic-vcs.test.ts test/cli/positronic-policy.test.ts --timeout 60000
bun typecheck
```

Em `packages/positronic-skill-workshop`:

```sh
bun test test/seed-templates.test.ts
bun typecheck
```

Da raiz, somente quando o delta correspondente exigir:

```sh
python3 positronic/scripts/positronic-fork.py catalog
python3 positronic/scripts/positronic-fork.py verify
bun run check:arch
bun run docs:capabilities:check
git diff --check
```

Esses comandos sao plano de verificacao da implementacao, nao resultados
obtidos nesta tarefa documental. Reusar evidencias equivalentes validas e
ampliar suites somente por mudanca, falha ou risco concreto nao resolvido.

## 9. Definition of Done

- [ ] C1: erro de dependencia informa papel/path relativo seguro e causa
  observada; nenhuma inferencia indevida de autenticacao ou linguagem.
- [ ] C2: preflight retorna todos os bloqueios dentro do limite e distingue
  requisitos disponiveis de checks realmente executados.
- [ ] C3: hook do target e dependencia host nao sao confundidos com working
  tree/ambiente OCI; a execucao posterior revalida ambos.
- [ ] C4: publicacao/dry-run sem preflight recebem o mesmo detalhe diagnostico;
  recibos anteriores, recovery e identidade continuam corretos.
- [ ] C5: tools legado/V2 e CLI compartilham backend, schemas e autorizacao;
  leitura nao executa codigo do repo nem concede novos privilegios.
- [ ] C6: perfil efetivo/origem e alternativas selecionaveis sao claros;
  `none` nao e recomendado automaticamente por falta de outro nome no catalogo.
- [ ] C7: skill distingue reparo, mudanca de policy e publicacao; reutiliza
  escolhas existentes e solicita apenas decisao material ausente.
- [ ] C8: skill instalada/atualizada e descoberta sao verificadas em HOME
  isolado; upgrade real, se feito, preserva personalizacoes.
- [ ] C9: testes afetados, tipos e verificacoes de catalogo/docs aplicaveis
  passam; comandos e limites sao registrados uma vez neste plano.
- [ ] C10: fechamento informa separadamente implementacao, distribuicao,
  deployment e verificacao operacional. Push do Khan nao e repetido como prova.

## 10. Riscos, rollback e decisoes pendentes

| Risco | Controle e recuperacao |
| --- | --- |
| Expor configuracao privada | Projecao tipada com nomes logicos/paths relativos; segredo sintetico nos testes; retirar campos novos se a representacao nao for segura |
| Falso positivo de prontidao | Nome `requirements-only`, estados explicitos e revalidacao; nao transformar preflight em aceite |
| Duplicar custo dos checks | Preflight nao roda hook; dry-run opcional; reutilizar evidencia sem retirar checks obrigatorios do host |
| Desativar checks por conveniencia | Skills/descriptions separam decisao administrativa; nenhuma escrita automatica no preflight; testes do roteiro cobrem ausencia de decisao |
| Upgrade parcial agente/executor | Feature detection, campos opcionais e indisponibilidade explicita; rollback conjunto conforme build record |
| Skill antiga continuar ativa | Conferir conteudo instalado/carregado; seed nao sobrescreve; upgrade pelo fluxo suportado |

Rollback de codigo usa o artefato anterior pelo mecanismo de deployment
existente; como a mudanca e aditiva, nao requer migrar bancos ou apagar recibos.
Desabilitar registro de `vcs_preflight` em agente incompativel conserva as
operacoes antigas. Rollback de skill usa snapshot/upgrade suportado, preservando
edicoes do operador. Nao usar rollback de codigo para alterar policy de projeto.

Se uma alteracao de policy vier a ser solicitada, registrar revisao anterior,
delta e recibo; retorno a heranca/rollback segue CAS e escopo da ferramenta.
Nao restaurar o Khan para `host-configured` por implicacao deste plano.

**Decisoes tecnicas a fechar em P0:** estrutura final do detalhe opcional,
permissao canonica da nova leitura e integracao do resumo aos schemas de
resposta. **Escolhas do operador ainda nao feitas:** iniciar implementacao,
implantar/atualizar HOME real e eventual reparo/restauracao do perfil Khan.
Nao e necessario decidir essas operacoes para concluir o documento.

## 11. Registro de trabalho

| Data | Registro |
| --- | --- |
| 2026-11-12 | Plano criado a pedido de Bill. Lidos AGENTS da raiz e de `positronic`, indice de planos, plano 0032, contrato ADR 0054 e fontes VCS/policy/tools/skills. Confirmada a perda do requisito no catch coletivo e a ocultacao intencional dos detalhes de checks na leitura de policy. Checkout inicialmente limpo em `main`. Alteracoes limitadas a este plano e seu indice; nenhuma tool/runtime/policy/skill instalada foi modificada. |
| 2026-11-12 | Revisao documental concluida: links locais conferidos, caminhos de testes e assets consultados, `git diff --check` sem problemas no indice e verificacao `--no-index --check` sem diagnosticos de whitespace no plano novo. Testes de runtime nao executados nesta alteracao documental. |
