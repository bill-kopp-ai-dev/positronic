# Plano — Positronic Docker first e administração ampla do Engine host

| Campo | Valor |
| --- | --- |
| Status | D0 e D3 verificados no checkout; D1/D2 com deltas parciais. Implantação e resultado operacional não concluídos |
| Revisão | 2026-11-15, solicitada por Bill após os bloqueios de execução |
| Owner e único decisor | Bill Kopp |
| Decisão preservada | Agente administrador confiável do Engine host, com Docker CLI/Buildx/Compose e socket direto |
| Base | [ADR 0055](../decisions/0055-trusted-host-docker-access.md) |
| Escopo | Correções de runtime OCI e gestão MCP; não encerra F5.0/F6.0 gerais |
| Registro técnico | Este arquivo; baseline histórico em §8 e deltas anteriores em §9 |

## 1. Objetivo e correção do planejamento

O objetivo operacional permanece: uma sessão do Positronic instalado consegue
administrar o Engine correto e adquirir os MCPs configurados, incluindo Deep
Research, com diagnóstico e recuperação utilizáveis. Esse resultado ainda não
foi demonstrado na instalação atual.

O plano anterior colocou implementação, implantação e provas no ambiente real
na mesma etapa. Exigiu também interfaces ausentes na release como condição para
avançar na implementação que deveria corrigir essas ausências. O encerramento
prematuro de D2 foi falha de execução do agente: havia trabalho independente no
repositório além da inclusão de `image_scan`.

Esta revisão propõe duas trilhas, com conclusões distintas:

- **D0–D6: implementação verificável no checkout.** Entregas em arquivos
  versionados, testes do código efetivo e ferramentas de operação. Cada etapa
  tem conclusão própria, sem exigir acesso à instalação para comprová-la.
- **V0–V3: qualificação operacional.** Build OCI real, instalação, sessão
  instalada e recuperação de Deep Research. Executar quando os acessos e
  interfaces necessários estiverem disponíveis. Não são pré-requisitos para
  concluir a implementação; permanecem necessários para declarar o objetivo
  operacional entregue.

A solicitação atual autoriza revisar e propor o plano. Não inicia sua nova
implementação nem autoriza instalação, restart, publicação ou alteração de HOME.
As decisões e autorizações anteriores continuam válidas em seus escopos; não se
pede nova aprovação para trabalho já autorizado.

## 2. Capacidade de execução e tratamento de limites

O workspace permite alterações no repositório e em `/tmp`. As execuções
anteriores comprovaram testes de pacotes, typecheck e fixtures Python locais.
Não comprovaram acesso utilizável ao socket/systemd para concluir D1, drain V2
na release ou leitura da policy carregada do executor. São limites observados,
não prova de impossibilidade permanente. Não repetir consultas ao host apenas
para revisar este documento.

| Dependência anterior | Tratamento executável proposto | Limite da evidência |
| --- | --- | --- |
| Socket Docker e user bus systemd do host | Gerar configuração e testar renderer/launcher em diretórios temporários; reservar efeitos reais para V0/V1 | Fixture não prova conectividade ou serviço instalado |
| Provider externo, quota e sessão V2 que não drenou | Exercitar runner real com provider de teste determinístico e capturar seu request de tools; sessão nova na qualificação | Teste local não prova execução da release instalada |
| Endpoint público de wake/resume ausente | Não depender dele nem criar recovery de provider neste plano; preservar a admissão antiga sem reenvio | Sessão diagnóstica histórica continua sem execução observada |
| Policy indisponível no servidor | Corrigir entrega suportada da autoridade para manutenção; testar interface e revisões em ambiente isolado | Arquivo persistido não comprova estado carregado no serviço atual |
| Allowlist estática da ponte bloqueando acquire | Selecionar o backend direto já existente no gestor/reconciliador e testar essa seleção | Não é necessário ampliar a ponte de acquire para liberar a rota direta |
| Scan/build e provenance reais | Testar semântica, transporte e reconciliação localmente; executar scanner/build reais apenas em V2 | IDs e recibos sintéticos de teste nunca viram prova operacional |
| Skill instalada divergente | Entregar atualização com preview/diff e preservação de customizações em HOME temporário | Não altera a skill da instalação atual |
| Corte e restart do próprio servidor | Preparar operação host-owned e rollback pelo fluxo existente | Socket Docker não concede acesso ao systemd host |

Uma falha de sandbox/rede em comando necessário deve usar o mecanismo de
escalonamento suportado, quando disponível, conforme as instruções da sessão.
Não usar container privilegiado, mount geral do host ou edição de estado privado
para contornar uma negativa. Se o acesso continuar indisponível, registrar o
comando, o erro sanitizado e a dependência exata; prosseguir com as entregas D
que não dependem dele. Não reenviar ações com efeito incerto.

Intervenção externa, quando indispensável, limita-se à operação que requer o
acesso ausente. Antes de solicitá-la, preparar e testar o procedimento, com
entradas concretas, preflight, resultado esperado e rollback. Não transferir
implementação, diagnóstico ou uma lista aberta de tarefas ao owner. Se a
instalação não tiver caminho suportado utilizável, V1 fica bloqueada com essa
razão; não inventar um comando de implantação.

## 3. Contratos preservados e escopo reduzido

A [ADR 0055](../decisions/0055-trusted-host-docker-access.md) continua definindo
acesso amplo ao Engine configurado: shell Docker geral sem recipe por projeto,
CLI/Buildx/Compose, socket Unix e grupo suplementar adequado. Preservar UID/GID,
HOME, secrets, pins/CAS, ownership e dados. MCPs comuns não recebem o socket.
Contexto global do operador não seleciona o Engine do deployment.

O gestor MCP continua autoridade de imagem/configuração e lifecycle. Sua rota
direta não depende de atualizar a allowlist estática da ponte. A ponte permanece
para VCS, manutenção tipada, policy e consumidores históricos que precisarem
dela. Não criar outro executor, segundo owner ou controller concorrente.

Manutenção tipada conserva IDs estáveis e reconciliação: scan de imagem exata
não é build, recibo de scan-only não habilita `authorizeImage`, e autorização
local não significa atualização da allowlist estática de acquire. CLI geral
não fabrica recibo gerenciado. Publicação e remoção material dependem da intenção
correspondente na tarefa; acesso administrativo não é ordem para executá-las.

O catálogo respeita permissões efetivas por agente/sessão/Location. Corrigir
exposição não significa remover denies de outros perfis. Descoberta distingue
suporte, interface oferecida, permissão, configuração/autoridade e saúde não
verificada. Histórico da sessão não é inventário global do owner.

Ficam fora da trilha D: retomada de provider após crash, novo protocolo de
wake/resume, inventário administrativo global novo, reconciliação adicional da
allowlist estática de acquire e ampliação da atualização autônoma. Se a rota
direta ou o controller existente revelarem um defeito necessário ao objetivo,
corrigir o delta identificado e testá-lo; não antecipar uma reimplementação.

Reusar os registros e contratos relacionados:

- [Refatoração Docker anterior](./POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md):
  endpoint, toolchain, ownership e qualificações históricas.
- [Incidente MCP/OOM](./POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md):
  reconexão, P3 e investigação do incidente, sem duplicar seu registro.
- [Workflow Docker/MCP](./POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md):
  distribuição da skill incorporada a D4, sem execução concorrente.
- [Controller existente](./POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md) e
  [runbook de recuperação](./POSITRONIC_P6_RECOVERY_RUNBOOK.md):
  caminho de implantação/rollback a preparar em D5 e executar em V1.

## 4. Evidência existente e migração das pendências

Reusar o baseline de §8, sem tratá-lo como snapshot atual. D0 produziu o mapa de
regressões, mas não concluiu as duas provas operacionais antigas. Elas não serão
marcadas como realizadas nesta revisão.

| Item do plano anterior | Destino na revisão |
| --- | --- |
| D0: catálogo V2 entregue ao provider instalado | D2 testa o request no runner local; V2 observa a release, com sessão nova e prazo limitado |
| D0: policy loaded/persisted do processo atual | D2 implementa/testa autoridade e leitura de manutenção; V2 verifica revisões reais. Projeção estática de acquire deixa de bloquear a rota direta |
| D1: endpoint, gerador, launcher e units | D1 implementa e verifica configuração; V1 aplica e observa o serviço |
| D1: rede, build, staging e Compose na sessão | Harness em D5; execução real em V2 |
| D2: paridade, CLI, descoberta e pedidos | D2 implementa/testa; V2 qualifica scan/build reais |
| D3: aquisição, recovery e contenção de retries | D3 testa seleção/lifecycle; V2/V3 observam a instalação |
| D4: template e upgrade da skill instalada | D4 entrega atualização testada; V1/V2 aplicam e conferem conteúdo |
| D5: build, corte e rollback reais | D5 prepara ferramentas; V0/V1 executam |
| D6: fechamento Deep Research | V3; D6 passa a fechar somente a entrega da implementação |

**Estado reaproveitável:** D1 tem correções commitadas no launcher e instalador
de placement (`84145d6db1`) e fixtures aprovadas, mas o caminho geral de upgrade
continua por concluir. D2 tem alteração local não commitada de `image_scan`, teste
e catálogo regenerado; é um delta parcial. Resultados anteriores constam em §9.
Não repetir suites de artefatos inalterados sem motivo.

## 5. Trilha D — entregas executáveis no checkout

Estados usados: `[x]` comprovado no escopo indicado; `[~]` delta parcial;
`[ ]` pendente. Uma etapa só termina com todos os seus itens e checks aplicáveis
concluídos. Falha de teste local exige correção ou registro explícito de bloqueio;
não pode ser reclassificada como dependência operacional para encerrar a etapa.

### D0 — Consolidar o diagnóstico existente

- [x] Preservar o baseline, a recusa concreta `policy-denied`, as divergências
  e os limites de observação em §8.
- [x] Mapear as pendências antigas para entregas D ou verificações V em §4.

**Conclusão proposta:** diagnóstico suficiente para implementar. Não declara
catálogo V2 live, leitura da policy carregada ou recovery realizados.

### D1 — Configuração única e operação do deployment

**Entradas:** D0 e correções parciais em §9. Não depende de Docker/systemd live.

- [~] Resolver endpoint pelo renderer versionado, unit e launcher; o instalador
  de placement continua sem ser um caminho geral de upgrade. A renderização
  agora aplica socket/GID/backend aos serviços `agent-server` e `mcp-reconciler`
  e verifica Engine ID esperado quando configurado.
- [x] Preservar placement/TLS, HOME, overrides, ponte remanescente e backup no
  renderer; explicitar socket/grupo/backend direto do servidor e reconciliador,
  com staging absoluto compartilhado. TUI não recebe socket, staging nem
  autoridade do servidor.
- [~] Fixtures validam geração, conflito de contexto/configuração, Engine ID,
  unit start/stop e launcher `--version`. O fixture de deployment tentou criar
  unit transitória mas o ambiente negou o user bus systemd; attach e upgrade de
  fixture placement existente sem socket/backend ainda precisam de prova local.

**Arquivos de partida:** `positronic/scripts/positronic-docker-access.py`,
`positronic-docker-launch.py`, `positronic-docker-placement-install.py` e seus
consumidores. Reusar `positronic/tests/docker-access-config-test.py` e
`docker-launch-engine-test.py`; estender testes onde a regressão não está coberta.

**Estado:** parcial. Renderer, launch version, configuração direta do servidor/
reconciliador e fronteira TUI têm provas locais. Upgrade geral e argv de attach
continuam pendentes; o fixture integrado de deployment não passou do acesso ao
user bus systemd (`Operation not permitted`). Nenhuma instalação live foi feita.

### D2 — Tools, CLI, descoberta e autoridade utilizáveis

**Entradas:** D0; integração final com D1. Não depende da sessão diagnóstica antiga.

- [x] Completar paridade administrativa legado/V2: `bash`, `image_scan`,
  `image_job`, `image_authorize`, runtime/policy e deployment conforme o
  contrato existente. Exercitar filtros de modelo, code mode quando aplicável,
  permissões e Location. Documentar diferenças deliberadas; não recriar
  `image_build`/`image_remove`.
- [x] Testar o request efetivamente entregue ao provider no runner local,
  usando implementação real do runner e provider determinístico no limite de
  teste. Conferir tools e exclusões por perfil; teste de array builtin sozinho
  não basta. Não usar provider pago.
- [x] Reusar a CLI `mcp maintenance` existente. Entregar caminho host versionado
  que use a release Docker correspondente, sem cair no binário nativo antigo.
  Testar help e dispatch de submit/scan/status/cancel/authorize, flags obrigatórias,
  falhas e consulta anterior. Não inventar identidade de sessão para contornar
  o contrato; origem e IDs devem vir de contexto suportado.
- [~] Corrigir descoberta para anunciar somente interfaces realmente
  materializadas no runner/CLI correspondente. Separar permissão, autoridade,
  configuração e saúde desconhecida; rotular recuperação como limitada à sessão,
  sem prometer listagem global de jobs.
- [x] Integrar a entrega da autoridade de manutenção pelo launcher suportado,
  sem compartilhar chave privada em mounts do agente. Testar ausência de
  autoridade e leitura de revisões loaded/persisted pela interface em fixture
  isolada. Não exigir projeção da allowlist estática para adquirir pelo direto.
- [x] Testar IDs estáveis, resposta perdida, consulta sem reenvio do efeito,
  scan-only inelegível para autorização e separação entre build e scan exato.
  Recibos de fixture permanecem exclusivamente nos testes.

**Arquivos de partida:** `packages/opencode/src/tool/registry.ts`,
`src/positronic/runtime/{tools-v2,access,contracts,policy-authority}.ts`,
`src/cli/cmd/positronic-mcp-docker.ts`, relativos a `packages/opencode`;
`packages/positronic-mcp-docker/src/{runtime-policy,maintenance,executor}.ts`;
launcher de policy em `positronic/scripts/positronic-policy-authority-launch.py`.

**Conclusão:** runner, descoberta e CLI concordam nos testes; manutenção tem
semântica e autoridade verificadas localmente. Não declara scan real nem
catálogo da release instalada comprovados.

### D3 — Aquisição direta e recuperação consistente

**Entradas:** D1/D2 para configuração integrada; testes de lifecycle podem começar
antes. Não depende da policy carregada no executor antigo.

- [x] Testar seleção direta no gestor e reconciliador com a mesma configuração
  de Engine; preservar ponte de manutenção/VCS/policy sem fallback silencioso
  para outro Engine ou para acquire legado.
- [x] Exercitar o fluxo suportado de autorização local, pin/configuração, CAS,
  discovery e aquisição com identidade consistente. Cobrir imagem ausente,
  revisão obsoleta, perfil alterado e cancelamento.
- [x] Testar ownership e recovery em namespace OCI: dono vivo, morto e ambíguo,
  sem usar `/proc` do container para declarar morto um PID host. Preservar
  recursos alheios e evitar dois donos da mesma execução.
- [x] Reusar/corrigir testes de coalescência, cleanup e retry limitado já
  existentes. Consulta de status não pode provocar tempestade de aquisições.

**Base de testes:** `packages/positronic-mcp-docker/test/{execution,managed,executor}.test.ts`
e `packages/opencode/test/mcp/location-tools-managed.test.ts`, mais os testes
MCP afetados pelas correções do incidente. Usar processos e transportes locais
reais onde possível; substituir apenas a fronteira indisponível do daemon.

**Conclusão:** seleção e invariantes de lifecycle demonstradas pelos testes.
Containers reais, handshake e contenção de retries da release pertencem a V2/V3.

**Registro D3 — 2026-11-15.** O recovery direto agora consulta somente o Engine
fixado no registro da execução; deixou de comparar com o contexto Docker global
do processo. Assim, outro contexto global não bloqueia a recuperação do daemon
do deployment, e falha/mismatch do Engine fixado continua ambíguo, sem fallback.
`leaseOwnerState` explicita a classificação live/dead/ambiguous: flock ocupado
só é `live` para nonce, PID e inode do owner atual; OCI tolera remapeamento do
device, exige o mesmo inode, e lease livre sem identidade suficiente permanece
ambíguo. Nenhuma inferência de morte usa `/proc/<pid>` host a partir do OCI.

Cobertura local: renderer entrega `DOCKER_HOST` e backend `direct` iguais a
`agent-server` e `mcp-reconciler`; teste do backend preserva a ponte para outras
capabilities e rejeita configuração inválida. Testes de gestor cobrem pin e
autorização por image ID/CAS, imagem ausente, perfil draft/divergente, revisão
obsoleta e transição recuperável. Testes MCP cobrem scopes/Location, aquisição,
cancelamento, falha persistente sem retry em leituras/eventos e reconnect
explícito único. Novo teste executa recovery em processo separado com flock real
e Docker fixture: o contexto global responde com Engine diferente, mas todas as
chamadas e cleanup permanecem no endpoint/Engine registrados; o lease é removido
após reconciliação do recurso gerenciado. Os testes de classe cobrem owner vivo,
morto e ambíguo, incluindo PID host stale sem consultar `/proc`.

Verificações executadas: em `packages/positronic-mcp-docker`, `bun typecheck`,
`bun test test/execution.test.ts test/backend.test.ts test/managed.test.ts test/executor.test.ts`
(53 testes); em `packages/opencode`,
`bun test test/mcp/location-tools-managed.test.ts` (15 testes); no root,
`python3 positronic/tests/docker-access-config-test.py` e `git diff --check`.
O daemon foi substituído apenas na fronteira Docker local; não houve aquisição
de container real nem observação da release instalada. A contenção operacional
de retries, handshake e preservação do Engine/deployment atual permanecem em
V2/V3.

### D4 — Instruções e atualização da skill

**Entradas:** contratos finais D1–D3. Não altera o HOME do operador.

- [x] Corrigir `positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md`,
  inclusive o parágrafo contraditório sobre recipes; orientar shell direto,
  manutenção opcional, seleção de Engine e reconciliação.
- [x] Entregar preview/diff e aplicação suportada para a skill instalada,
  com backup e detecção de mudanças desde o preview. Preservar customizações:
  conflito gera diagnóstico/diff, sem sobrescrita silenciosa.
- [x] Testar em HOME temporário seed novo, conteúdo antigo conhecido, conteúdo
  customizado e reaplicação. Reusar o mecanismo de gestão/seed existente.
- [x] Atualizar documentação de capability e ADR da família afetada quando
  o contrato mudar; distinguir fonte, asset empacotado e cópia instalada.

**Conclusão:** instrução e atualização reproduzíveis em fixtures, sem afirmar
que a skill do serviço foi atualizada.

**Registro D4 — 2026-11-15.** A skill agora define Docker CLI/Buildx/Compose
no Engine selecionado como fluxo geral; recipe/receita é exigida apenas pelo
pipeline de maintenance gerenciada. Orienta inspeção do contexto/endpoint,
sem troca ou fallback silencioso, seleção consistente do Engine e reconciliação
de efeitos incertos por identidade original. O fluxo de seed continua não
destrutivo. `SeedTemplates.upgradeDiff` retorna diff e SHA-256 da cópia
observada; `upgradeSkill` só aplica com confirmação e hash esperado, recusa
preview obsoleto e guarda backup privado antes da substituição. A skill foi
adicionada ao asset do pacote. Fonte versionada, asset empacotado e cópia
instalada no HOME são explicitamente distintos; não houve mutação do HOME do
operador nem afirmação de atualização da cópia em execução.

Verificação executada: em `packages/positronic-skill-workshop`,
`bun test test/seed-templates.test.ts` (15 testes, 77 assertions) cobre seed
novo, asset idêntico à fonte, template histórico corrigido, customização,
preview/hash obsoleto, backup, reapply e seed não destrutivo. Também passaram
`bun typecheck` no mesmo pacote, `bun run docs:capabilities:check` na raiz,
`python3 positronic/scripts/positronic-fork.py catalog` e `git diff --check`.
O primeiro `positronic-fork.py verify` detectou o asset ainda não rastreado;
após adicioná-lo ao índice, a validação será repetida.

### D5 — Preparar qualificação e operação reproduzíveis

**Status: preparação concluída; V0 executada; V1 implantada manualmente, mas
qualificação V1 incompleta; V2–V3 pendentes.** O build e preflight V0 passaram
em 2026-11-15. A atualização operacional abaixo registra o corte manual
explicitamente autorizado, sem declarar provados o rollback pelo controller,
o consumo da autoridade de policy ou os fluxos V2/V3.

- [x] Preflight versionado e somente de leitura com modos `fixture` e
  `installation`, Compose JSON, release, socket e Engine explícitos. Valida
  manifesto/build record e retorna resultado `passed`, `failed` ou `blocked`;
  falha ou bloqueio tem saída não zero. Passar no preflight não prova operação.
- [x] `docker-access-fixture.py` cobre Engine, build, staging, rede e Compose;
  `docker-deployment-fixture.py --mcp` cobre aquisição direta e ownership. Ambos
  exigem Compose de entrada com imagem igual à candidata, mas criam deployment
  descartável próprio; não iniciam o Compose de entrada. Recursos usam nomes e
  labels exclusivos, cleanup é limitado à execução e não há prune global.
  Engine divergente ou modificado bloqueia a limpeza e preserva evidências.
- [x] `positronic-docker-session-proof.py` cria sessão identificada nova pela
  API V2, registra antes dos POSTs IDs de sessão/mensagem em JSONL privado e
  exclusivo, observa com prazo e tentativas limitados e captura IDs de tool e
  de request, inclusive a derivação do runtime. Não grava conteúdo nem secrets,
  não segue redirects e não repete POST ou wake. `observed` confirma apenas uma
  etapa seguida de inatividade; falha de tool retorna não zero e não comprova
  os resultados específicos de V2/V3.
- [x] `positronic-docker-cutover-plan.py` prepara pedido privado e exclusivo,
  conferindo release, configuração, socket, alvo e digests da release anterior;
  não submete o pedido. Geração/configuração do controller e da unit foram
  exercitadas em diretórios temporários com Bun 1.3.14; o corte e a recuperação
  usam o controller e o [runbook P6](POSITRONIC_P6_RECOVERY_RUNBOOK.md).
- [x] Checks locais cobrem timeout, indisponibilidade, IDs, ausência de retry,
  identidade divergente, manifesto alterado, configuração/artefatos inválidos,
  geração da unit e cleanup após falhas injetadas. Esses checks não substituem
  provas com daemon ou sistema de usuário real na instalação.

**Inventário:** build OCI `positronic-docker-build.py`; renderer e unit
`positronic-docker-access.py`; launcher/bootcheck `positronic-docker-launch.py`;
controller `positronic-update-controller-{build,install}.py`; fixtures
`docker-access-fixture.py`, `docker-deployment-fixture.py`,
`docker-access-config-test.py` e `docker-build-manifest-test.py`. As duas
primeiras fixtures requerem Docker real; a segunda requer systemd de usuário e,
para `--mcp`, imagem local `alpine:3`. Não foram executadas contra daemon aqui.

#### Sequência preparada para V0–V3

Os comandos abaixo são o procedimento operacional reproduzível; o build e
preflight V0 passaram. Para V1–V3, obter os caminhos reais da unit/configuração
host, sem imprimir credenciais: `CONTROLLER_CONFIG`,
`DEPLOYMENT_DIR`, `COMPOSE_JSON`, `SOCKET`, `ENGINE_ID`, `SERVER_URL`,
`PASSWORD_FILE`, `SERVER_CA`, `BUN_1314` e diretório privado exclusivo `EVIDENCE_DIR`.
`BUILD_DIR` deve ser o `candidateDirectory` da configuração do controller,
fora do checkout e vazio para o build. O Compose JSON de candidata deve ter
`name` e `services.agent-server.image` igual ao `imageId` imutável da release.
Usar URL cujo hostname corresponda ao certificado e CA da instalação. Confirmar
que config, socket, Engine, permissões, secrets e instância pertencem
à mesma instalação. Consultar sessões/jobs, ledger, barreira e serviço antes
de qualquer efeito; não iniciar outro controller nem repetir pedido incerto.

**V0 — build e preflight:** com checkout limpo e Engine/buildx/rede disponíveis:

```sh
python3 positronic/scripts/positronic-docker-build.py --output "$BUILD_DIR"
python3 positronic/scripts/positronic-docker-qualification.py --mode installation --socket "$SOCKET" --engine "$ENGINE_ID" --deployment "$COMPOSE_JSON" --release "$BUILD_DIR"
```

Se o alvo for executor, acrescentar `--host-executor "$EXECUTOR"` ao build.
Conferir release, build record, commit/tree e imagem; um build dirty não é aceite.
Pré-requisito do controller é a imagem local e seus labels de procedência.

**V1 — candidato e recuperação:** a unit existente e a configuração devem ser
validadas, com Bun 1.3.14 e helper correspondente. A validação de instalação em
fixture temporária usa `positronic-update-controller-install.py --dry-run` com
`--home`, `--bun`, `--release`, `--config`, `--helper-directory` e
`--unit-directory`; não aplicar esse plano sobre instalação existente. Se o
helper precisar ser construído, usar:

```sh
python3 positronic/scripts/positronic-update-controller-build.py --bun "$BUN_1314" --output "$CONTROLLER_RELEASE"
```

Após verificar `previousSources`, snapshot e inventário no controller, capturar
uma única vez o estado anterior saudável; este comando **retém imagem e grava
snapshot**, portanto pertence a V1 e requer ambiente/escopo operacional:

```sh
POSITRONIC_UPDATE_CONTROLLER_CONFIG="$CONTROLLER_CONFIG" "$BUN_1314" packages/positronic-mcp-docker/src/update-previous-main.ts > "$EVIDENCE_DIR/previous.json"
python3 positronic/scripts/positronic-docker-cutover-plan.py --config "$CONTROLLER_CONFIG" --release "$BUILD_DIR" --previous "$EVIDENCE_DIR/previous.json" --socket "$SOCKET" --engine "$ENGINE_ID" --target agent --output "$EVIDENCE_DIR/cutover.json"
python3 positronic/scripts/positronic-docker-session-proof.py --url "$SERVER_URL" --password-file "$PASSWORD_FILE" --ca-file "$SERVER_CA" --evidence "$EVIDENCE_DIR/cutover-session.jsonl" --prompt "$(jq -r .prompt "$EVIDENCE_DIR/cutover.json")"
```

Inspecionar o pedido e autorização antes da sessão. A chamada efetiva é
`deployment_submit`, uma única vez; guardar session/message/call/request IDs do
JSONL e do ledger. A troca pode encerrar a própria conexão; um resultado
incerto exige observar o mesmo pedido, nunca reenviar. Confirmar estado terminal,
identidade, Engine, saúde, barreira, HOME, bridge e skill. Se necessário, seguir
as condições e os comandos `--manual-restore` e `--manual-reconcile` do
[runbook P6](POSITRONIC_P6_RECOVERY_RUNBOOK.md), usando o mesmo request ID;
restauração incerta não é repetida. O controller exige pré-configuração válida
para captura anterior e autoridade de deployment; a ausência bloqueia V1.

**V2 — fixtures e sessão:** em Engine selecionado, após V1 e com dependências
locais, executar as fixtures isoladas e observar uma sessão nova:

```sh
python3 positronic/tests/docker-access-fixture.py --socket "$SOCKET" --engine "$ENGINE_ID" --release "$BUILD_DIR" --deployment "$COMPOSE_JSON"
python3 positronic/tests/docker-deployment-fixture.py --socket "$SOCKET" --engine "$ENGINE_ID" --release "$BUILD_DIR" --deployment "$COMPOSE_JSON" --mcp
python3 positronic/scripts/positronic-docker-session-proof.py --url "$SERVER_URL" --password-file "$PASSWORD_FILE" --ca-file "$SERVER_CA" --evidence "$EVIDENCE_DIR/session.jsonl" --prompt 'Informe o Engine, a disponibilidade das tools e seus IDs de chamada, sem executar efeitos.'
```

Comparar IDs, outputs e catálogo com a candidata. Uma etapa observada não prova
as operações requeridas. Para o scan separado do build gerenciado, selecionar
`PROJECT`, `RECIPE` e `SCAN_IMAGE_ID` pelos grants, associação da imagem e
receitas reais; definir `SESSION_ID` pela evidência e `SCAN_REQUEST_ID` e
`BUILD_REQUEST_ID` novos e distintos antes da primeira chamada. Com
`AGENT_CONTAINER` resolvido no Engine escolhido:

```sh
docker --host "unix://$SOCKET" exec "$AGENT_CONTAINER" positronic mcp maintenance capabilities --project "$PROJECT"
docker --host "unix://$SOCKET" exec "$AGENT_CONTAINER" positronic mcp maintenance scan --project "$PROJECT" --recipe "$RECIPE" --image-id "$SCAN_IMAGE_ID" --session "$SESSION_ID" --request-id "$SCAN_REQUEST_ID"
docker --host "unix://$SOCKET" exec "$AGENT_CONTAINER" positronic mcp maintenance status "$SCAN_JOB_ID"
# Após o scan terminar e conferir seu recibo:
docker --host "unix://$SOCKET" exec "$AGENT_CONTAINER" positronic mcp maintenance submit --project "$PROJECT" --recipe "$RECIPE" --session "$SESSION_ID" --request-id "$BUILD_REQUEST_ID"
docker --host "unix://$SOCKET" exec "$AGENT_CONTAINER" positronic mcp maintenance status "$BUILD_JOB_ID"
```

Os comandos `status` usam `SCAN_JOB_ID` e `BUILD_JOB_ID` dos respectivos
recibos, não os request IDs. Não executar o segundo submit enquanto o primeiro
estiver ativo. Executar somente os efeitos aplicáveis e autorizados; conferir
imagem, scanner,
SBOM, resultados e provenance dos recibos. Após resposta incerta, consultar o
ID original sem repetir scan ou submit. Falta de provider, recipe/associação,
daemon ou resultado sem drain é bloqueio, não sucesso nem motivo para reenviar.

**V3 — observação da instalação:** identificar `AGENT_CONTAINER` pelo Compose
e `DEEP_RESEARCH_ID` no inventário da instalação, sem alterar registros:

```sh
docker --host "unix://$SOCKET" exec "$AGENT_CONTAINER" positronic mcp server list
docker --host "unix://$SOCKET" exec "$AGENT_CONTAINER" positronic mcp server show "$DEEP_RESEARCH_ID"
python3 positronic/scripts/positronic-docker-launch.py --deployment "$DEPLOYMENT_DIR" bootcheck
```

Conferir aquisição direta, imagem/CID/Engine/owner, cinco tools e seis MCPs
ready; observar audit/retries e executar restart controlado apenas na V3
operacional autorizada. Se não houver prova funcional válida, realizar a única
quick search prevista em §7, aguardando resposta e reconciliando efeito incerto.

#### Verificação local

Em 2026-11-15 passaram `docker-qualification-test.py` (6 testes),
`docker-cutover-plan-test.py` (4), `docker-session-proof-test.py` (4),
`docker-fixture-guard-test.py` (2, incluindo falha e cleanup simulado),
`docker-build-manifest-test.py` (2), `docker-access-config-test.py` e
`update-controller-install-test.py` (1, Bun 1.3.14; build, dry-run, validações
e apply apenas em diretório temporário). O Bun foi obtido do registro npm e
verificado pelo SHA-512 publicado no metadata de 1.3.14. O uso de Docker, systemd
e provider reais continua na trilha V; nenhum resultado fixture vale como
prova da instalação.

### D6 — Fechar a entrega de implementação

- [x] Conferir D1–D5 e os respectivos arquivos, resultados e limites nos
  registros das etapas e em §8–§9. D1 tem upgrade de fixture e attach local
  comprovados; falta a prova integrada de systemd/Engine alternativo. D2 tem
  dispatcher OCI, IDs estáveis, resposta perdida, reconciliação sem reenvio,
  inelegibilidade scan-only e separação de build/scan comprovados em fixture;
  falta observá-los na release instalada. D3 e D4 estão concluídas no checkout;
  D5 preparou fixtures, prova de sessão,
  geração/configuração temporária do controller e sequência de corte/rollback.
- [x] Reusar os checks já registrados para deltas D1–D5 inalterados. D6 altera
  apenas documentação; `git diff --check` e verificação de links locais são os
  checks aplicáveis conforme §6. Nenhuma falha nova foi introduzida.
- [x] Manter o plano do incidente ligado e aberto: P0/P3/P4/P5/P5.1/P6 e a
  investigação da causa de OOM conservam seus próprios critérios. Os testes
  locais deste plano não os encerram.
- [x] Registrar V0 concluída em 2026-11-15 e V1–V3 não executadas. Build,
  preflight e boot isolado da candidata passaram; o corte ficou bloqueado pela
  divergência do controller e do snapshot em relação ao serviço ativo. Os
  critérios restantes continuam em §5 D5: corte/recuperação V1; sessão,
  fixtures e scan/build com IDs próprios V2; bootcheck, MCPs e observação V3.

**Conclusão:** implementação entregue e verificada no checkout. O objetivo
operacional só será entregue quando V0–V3 tiverem as provas aplicáveis.

**Registro D6 — 2026-11-15 (estado inicial, supersedido pela atualização operacional abaixo).** O checkout contém os deltas D1–D5 e os resultados
locais descritos acima. D1 ainda depende da prova systemd/Engine e D2 da release
instalada; D3/D4 concluídas e D5 concluída como preparação. A execução parcial
registrada ao fim deste plano concluiu build, preflight e smoke isolado; não houve corte,
restart, rollback, provider real ou qualificação da instalação. V1 permanece
bloqueada até alinhar controller, snapshot e barreira com o serviço ativo. A
sequência concreta, parâmetros e critérios de bloqueio estão em §5 D5 e §7. O
plano do incidente continua sendo a autoridade para reconciliação da sessão OOM,
P3 operacional, reintegração e limpeza seletiva.

## 6. Verificação proporcional e ordem de execução

Ordem proposta: D1 → D2 → D3 → D4 → D5 → D6. Não esperar acesso ao host para
implementar. Não reconstruir imagem nem repetir auditoria global a cada etapa.

| Delta | Checks locais, nos diretórios indicados |
| --- | --- |
| Renderer/launcher/upgrade D1 | Fixtures Python de configuração/Engine e novo caso de upgrade; validar preservação e argv, sem daemon real |
| Tools/CLI/descoberta D2 | Em `packages/opencode`: testes afetados de registry, `runtime-tools*`, CLI, policy/authority e integração do request do runner; `bun typecheck` |
| Runner/Core alterado | Em `packages/core`: testes afetados de runner/tool registry e `bun typecheck`; não alterar o Core apenas para criar uma suíte paralela |
| Manutenção/policy/lifecycle D2/D3 | Em `packages/positronic-mcp-docker`: testes afetados de maintenance/runtime-policy/executor/execution/managed e `bun typecheck` |
| Skill/seed D4 | Fixtures de atualização em HOME temporário; `positronic/tests/seed_test.py` se o seed mudar |
| Harness/manifesto D5 | Testar preflight, erros/timeout e manifesto sem Docker; cenários com daemon pertencem à trilha V |
| Fontes incorporadas | Fluxo `positronic-fork.py`, catálogo, ADR da família e verify/check de arquitetura conforme instruções do repositório |
| HttpApi/Protocol públicos | Gerar client em `packages/client` somente se o contrato público mudar |
| Apenas documentação | `git diff --check` e links locais afetados |

Para Bun, testes e `bun typecheck` sempre partem do pacote correspondente. Usar
as versões fixadas pelo caminho de build relevante: OCI segue seu Dockerfile/
script, não a versão do build nativo. Não atualizar pins por conveniência.
Reusar os resultados de §9 para artefatos/inputs inalterados; mudanças invalidam
somente as verificações afetadas. Fixtures podem usar IDs de teste explícitos;
esses IDs nunca entram no registro como identidades operacionais.

## 7. Trilha V — qualificação operacional condicionada ao ambiente

Esta trilha conserva a prova real exigida pela ADR. D5 forneceu os comandos
concretos; V0 foi executada em 2026-11-15. V1–V3 continuam pendentes e não se
presume que o controller esteja alinhado. Uma dependência ausente bloqueia
apenas o item V dependente, com efeito e próximo passo registrados.

| Etapa | Pré-requisitos | Execução e critério de conclusão |
| --- | --- | --- |
| V0 — Build OCI | Implementação verificada, fontes commitadas para candidata de aceite, Engine/buildx e rede acessíveis | Build pelo script versionado em output exclusivo; conferir manifesto, commit/tree, imagem imutável e build record. Build dirty é só desenvolvimento |
| V1 — Instalar candidata | V0; deployment/controller suportado e acesso necessário; sessões/jobs reconciliados | Preflight, backup e corte pelo fluxo existente; preservar HOME/configuração/ponte; conferir release, Engine, serviço e rollback independente. Aplicar upgrade da skill com preview e preservação |
| V2 — Provar fluxo na sessão | V1; API/provider e dependências do harness disponíveis | Sessão nova: Engine/CLI/plugins, staging, rede/build/Compose e tools efetivas; CLI e descoberta coerentes; scan real da imagem exata separado de build gerenciado, com IDs/provenance e reconciliação reais |
| V3 — Fechar Deep Research | V2; candidata/configuração relidas pelo gestor | Adquirir pelo direto com imagem/CID/Engine/owner corretos, cinco tools e seis MCPs ready; bootcheck completo; observar retries/audit e restart controlado; registrar resultado no plano do incidente |

Na V2, a prova local de tools em D2 não dispensa observar o catálogo da release
executada. Se o provider não executar, registrar a lacuna sem insistência ou
substituir por fonte/fixture. Não reenviar a admissão histórica de §8.3.

Na V3, reusar conformance válida da mesma imagem e não repetir build/scan ou
chamada paga só por aceitação. Se faltar chamada funcional, usar uma única quick
search autorizada, aguardar resposta antes de fechar stdin e reconciliar
resultado incerto antes de retry. Preservar a stack Percival independente.

A matriz real fica limitada ao delta: contexto externo não muda o Engine;
container/Compose exclusivos demonstram inspect/logs/exec/copy e lifecycle;
staging/rede demonstram os paths do daemon; maintenance separa scan/build;
aquisição demonstra CAS/owner; falha persistente demonstra tentativas limitadas.
Não testar todas as operações da API Docker para provar presença do socket.
Push real e destruição de dados não são testes de aceitação genéricos.

**Fechamentos distintos:** D6 permite declarar “implementado e testado no
checkout”. Somente V0–V3 aprovadas permitem declarar “implantado e qualificado
na instalação”. Se a trilha V ficar bloqueada, o objetivo operacional permanece
aberto, mesmo com a implementação concluída. Não encerrar automaticamente F5/F6,
OOM, P0 ou DR-BATCH-01.

## 8. Registro D0 — baseline real de 2026-11-15

Registro histórico preservado. As recomendações e referências D0–D6 abaixo
correspondem à versão anterior do plano; §4–§7 definem seu destino nesta proposta,
inclusive a retirada de wake/resume como dependência de D2.

Bill solicitou executar D0 e fazer commit das alterações. Essa instrução
autoriza o diagnóstico deste registro, incluindo as consultas na sessão real;
não houve implementação de D1–D6, build, scan, promoção, restart ou alteração de
policy/configuração. Os quatro documentos de planejamento já estavam
modificados/criados ao início e integram o mesmo commit. Não foi solicitado push.

### 8.1. Identidade e infraestrutura observadas

O checkout iniciou em `main`, dois commits à frente de `origin/main`, HEAD
`351e173382ec43a402950c4be5f02b0100fabe65`, Git tree
`39cdf1f84b06d2dff1da4393e970ac4bdd0a2b24`, com alterações apenas nos quatro
documentos deste ciclo. A release executada **não é HEAD**:

| Artefato | Identidade observada |
| --- | --- |
| Deployment ativo | `/home/bill/.local/share/positronic/docker-candidate/real-93f40474252a` |
| Imagem de servidor, reconciliador e TUI | `sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd` |
| Versão HTTP e CLI OCI | `0.1.0-dev.2818c8529be0` |
| Commit da release | `2818c8529be0daf718cb01933a3892270613444b` |
| Source tree da release | `6be506eef84bbb229bd9cffb25cc141723462436ddb88335675d62ab1987aaa7` (identificador do build; não confundir com Git tree de HEAD) |
| Build record referido por `deployment.json` | `sha256:37ff7bcd0484186babb48f1de91347e508014732b78523f60bd2663ed9ae2921` |
| `/opt/positronic/build.json` | SHA-256 `f26e69cfc8c2ab6855c82a98efb425358eef98fa9a0ee6da88b9e189c6a756a8`; Bun `1.3.14`, `linux/amd64`, mesmo commit/source tree |
| `/opt/positronic/bin/opencode` | SHA-256 `3f9f0f2058f8c2ae98b379e89a1d52aba4c93ec7f340337390ee1287dc049c08` |
| Executor host configurado e cópia OCI | SHA-256 `f0fb49116e05b49e82e27d4c4400676af8f032b7f9fbdd4178caf5daae51f525` |
| Diretório da ponte host | `/home/bill/.local/share/positronic/docker-candidate/real-c97b2ffa6d3a` (distinto do deployment atual) |
| Launcher host `~/.local/bin/positronic` | Wrapper Python para o deployment atual; SHA-256 `f5252210dd5f7ce98e8edc8494cda77ba458a4eb19a03857b254ddd25b3eb0ed` |
| `positronic-server-cli` host | Wrapper da instalação **nativa** `native/7f787351fe8db107`; versão `0.1.0-native.fa1da06fd1a7.dirty.61e2d07ff646`; wrapper SHA-256 `23f7ad61ae3f8422b17f388326070fe56c0f021da7c2535e8a9a03c2dbed646c` |

O Engine consultado explicitamente com `docker --context default` é
`omarchy-main`, ID `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, Docker `29.9.2`,
API `1.56` (mínima `1.40`), `linux/amd64`, driver `overlayfs` sobre
`io.containerd.snapshotter.v1`. `buildx ls` observou builder `default`, driver
`docker`, nó `default` em execução; o builder `desktop-linux` estava inativo.
O contexto global continua `desktop-linux`, socket
`unix:///home/bill/.docker/desktop/docker.sock`; ele não foi alterado.
O socket do Engine pretendido é `/var/run/docker.sock`, UID `0`, GID `966`,
modo `0660`, conferidos fora do namespace do sandbox do Codex. O operador tem
UID/GID `1000:1000` e grupos `966`/`998`; os processos OCI têm somente `1000`.

| Unit | Estado observado e configuração relevante |
| --- | --- |
| `positronic-docker.service` | `activating/start-post`; Compose do deployment atual; `ExecStartPre=docker info` e Compose sem seleção explícita de Engine; bootcheck aguarda os seis MCPs |
| `positronic-docker-executor.service` | `active/running`; `flock` → executor no diretório `real-c97b2ffa6d3a`; `DOCKER_CONTEXT=default`; drop-ins VCS, policy e deployment preservados |
| `positronic-broker-native.service` | `inactive/dead` |
| `positronic-update-controller.service` | `inactive/dead`, último `ExecMainStatus=0`; não foi disparada |

Os três serviços Compose usam `1000:1000`; servidor e TUI têm `group_add=[]`.
Servidor e reconciliador têm rootfs read-only, HOME de processo em
`<deployment>/process-home` montado em `/home/bill`, e os binds existentes de
`/home/bill/.positronic`, `/home/bill/Projects` e vault Notes de fixture no
mesmo path absoluto. A ponte é montada RO em `/run/positronic-executor`.
`TMPDIR=/home/bill/.positronic/runtime/tmp` é compartilhado pelo bind de HOME;
o `/tmp` privado não foi usado como origem de bind Docker. TLS e senha ficam
em mounts de arquivos RO, sem valores neste registro. A porta é
`127.0.0.1:4196:4096`, com HTTPS e CA do placement verificadas pela consulta.

**Ausentes no Compose e container atuais:** bind do socket Docker,
`DOCKER_HOST`, `DOCKER_CONTEXT`, `POSITRONIC_MCP_DOCKER_BACKEND`, grupo `966`,
barreira de atualização e mount da autoridade de deployment. O
`compose-source.json` também não contém socket/backend direto. O launcher
instalado usa `--placement-only`; esse modo do renderer preserva o backend
existente e pula a adição de endpoint, socket e grupo. Ele não recupera a
configuração direta perdida. Não foi atribuída a perda a um commit específico
sem evidência do procedimento que produziu esse Compose.

### 8.2. Health, inventário e prova na sessão

Consultas autenticadas com a CA do deployment: `/global/health`,
`/api/session/active`, `/session/status`, `/experimental/positronic/mcp/installed`,
`/config`, `/agent`, `/api/agent` e catálogos `/experimental/tool`.
Health retornou `healthy=true` na versão acima. Não havia drain V2 ativo.
O status legado inicialmente mostrou `ses_ea6b920d8ffevhkZXO1qigyp20` em
retry de provider, tentativa 5, por limite do plano de tokens; na releitura
retornou `{}`. Não foi interrompida, retomada ou reenviada nenhuma sessão
existente. A ausência de entradas V2 não foi tratada como prova de ausência de
trabalho legado.

| MCP global ativado | Revisão do servidor | Runtime observado |
| --- | --- | --- |
| `agentmail` | 20 | ready |
| `khan-calendar` | 15 | ready |
| `deep-research` | 27 | degraded; `connection-failed`, `execution-acquire-failed (acquire)` |
| `notes` | 26 | ready |
| `weather` | 9 | ready |
| `osm` | 6 | ready |

O campo de configuração `statuses.deep-research=ready` indica elegibilidade
do perfil; **não** substitui `runtime.deep-research=degraded`. Existem cinco
containers MCP Positronic persistentes e nenhum de Deep Research. Containers
Percival/Nanobot independentes permaneceram em execução e não foram operados.

`opencode mcp server show deep-research` releu configuração revisão `1`,
configuration ID `19ade361-1b7b-4c68-8fc3-bcdfb92b7811`, rede `bridge`, um
mount RO do arquivo de segredo já existente em `/app/.env`, três nomes de
variáveis por referência e as cinco tools esperadas. `server local-images`
retornou revisão `26`, com candidata e baseline autorizadas. A candidata é
`sha256:3c8f1c6956158b6cb1069eb8994abbebde276dddb45eafd8b3523ceed50e24c2`;
o baseline preservado é
`sha256:55e0cec23cf185fd753e2023d7f608eb381107d97458eb4294a7c68d9dec8990`.
Ambos existem no Engine `default`, confirmados por ID completo. As labels da
candidata indicam versão `3.0.1` e commit
`64e005491f63a907005276726a9fe64635023264`. Nenhum rebuild ou smoke pago foi
repetido. A conformance histórica continua com seus limites, inclusive a
resposta perdida por fechamento de stdin; D0 não a transforma em duas chamadas
funcionais comprovadas.

Foi criada somente a sessão diagnóstica
`ses_e20723101ffeL2rVpj5p6cNPMp`, agente `build`, no HOME Positronic. Pelo
endpoint suportado `/session/:id/shell`, os comandos foram persistidos como
chamadas `bash` reais, sem provider nessa primeira sequência:

| Comando na sessão | Resultado |
| --- | --- |
| `id` | UID/GID `1000:1000`, somente grupo `1000` |
| `docker version` | Cliente `29.9.2`, API `1.56`; falha de conexão: socket inexistente |
| `docker info` | Lista cliente/plugins; Engine inacessível pelo mesmo socket |
| `docker buildx version` | `v0.39.0`, commit `360040a78d6113dc84e5d4dcdf0f438e1be7a41f` |
| `docker compose version` | `v5.7.1` |
| `docker image inspect <ID completo da candidata> --format '{{.Id}}'` | Falha de conexão, não ausência da imagem no Engine host |

O `docker version` está no message ID `msg_1df8dd024001vbKdXML4eBrNgB`, call ID
`01M7FRVM1609N1V4M59755BA5W`; a inspeção está em
`msg_1df8dd387001sMknb02pms2YnX`, call ID `01M7FRVMWDE79H46F9RFWC1W12`.
O estado `completed` desses shell parts indica término da chamada; a saída
mostra a falha Docker. A API não forneceu exit code nesses parts, portanto
não foi inventado um código.

### 8.3. Tools, permissões, CLI e instruções

No provider legado da mesma sessão, duas leituras reais foram executadas em
`msg_1df8f20bd001brpy6wDfPXNClN`:

- `runtime_capabilities`, call ID `call_765f58a5d370445889c4b6041e61c051`,
  com projeto explícito e refresh, observado em `2026-11-15T14:14:47.682Z`:
  `dockerDirect.state=unconfigured`, `client=present`, `endpoint=unset`,
  `bridgeConfigured=true`, manutenção/VCS anunciadas disponíveis e
  `policy.authorityConfigured=false`.
- `runtime_policy_get`, call ID `call_5b0072d366fe430296cccc8e5f1c36a0`,
  selection `maintenance/project/percival-deep-research/canonical`:
  retornou `policy-unavailable`, sem visão de revisões loaded/persisted.

| Superfície | Evidência e filtro |
| --- | --- |
| Legado, catálogo instalado para `openai/gpt-6-luna` | `bash`, `image_job`, `image_authorize`, runtime/policy/VCS e deployment presentes; `image_scan`, `image_build`, `image_remove` ausentes |
| Causa de `image_scan` no legado | `packages/opencode/src/tool/registry.ts` inicializa a tool, mas omite `tool.image_scan` de `builtin`; mesmo código no commit da release e em HEAD |
| Filtro de modelo legado | `gpt-*` seleciona `apply_patch` e retira `edit`/`write`; websearch depende de provider/flags e não apareceu no catálogo materializado. Nenhum desses filtros explica `image_scan` |
| Perfil administrativo observado | `/config`, `/agent` e `/api/agent` permitem `bash` para `build`; não há deny de imagem nesse perfil. `external_directory=ask` permanece. Não foi encontrada regra de shell que explique o socket ausente |
| Code mode | Não habilitado na configuração observada; `execute` ausente. Não explica as tools administrativas omitidas |
| V2 em fonte | `packages/opencode/src/positronic/runtime/tools-v2.ts` registra `image_scan`, `image_job`, `image_authorize`; `packages/core/src/tool/builtins.ts` inclui Bash. Materialização em `tool/registry.ts` do Core remove tools com deny total por ação; não aplica o filtro GPT do legado |
| Deployment tools V2 em fonte | Não registradas em `RuntimeToolsV2`, apesar de existirem no catálogo legado; verificar paridade em D2 conforme o contrato necessário |
| CLI host nativa antiga | `positronic-server-cli mcp --help` não contém `maintenance`, `vcs` ou `policy` |
| CLI OCI atual | `/opt/positronic/bin/opencode mcp --help` contém `maintenance`, `vcs`, `policy`; `mcp maintenance capabilities` funciona na ponte. Não existe executável chamado `positronic-server-cli` na imagem |

**Limite V2:** OpenAPI da release anuncia `POST /api/session/{sessionID}/prompt`
como admissão durável com agendamento automático, exceto quando `resume=false`;
o payload aceita `resume`. Não há endpoint público `resume`/`wake` para sessão.
A execução inicial foi admitida como message ID
`msg_1df94567f001cvb3INMPLdykEg`, admittedSeq `76`, e promovida no seq `77`.
O histórico após 77 permaneceu vazio e `/api/session/active` permaneceu vazio.
Uma repetição idempotente com o mesmo ID/conteúdo retornou o mesmo seq 76; uma
segunda reconciliação com `resume=true` também retornou a mesma admissão, sem
atividade ou eventos posteriores. Assim, não houve execução V2 observável nem
catálogo recebido pelo provider. O endpoint OpenAPI `POST .../wait` retornou
503; a implementação correspondente em HEAD declara `wait` indisponível. A
causa da falha de agendamento na release permanece sem diagnóstico pela API.
Não se enviou outro prompt com novo ID, pois isso poderia drenar tanto a entrada
original quanto uma duplicata. D2 deve resolver/expor resume observável antes
de repetir esse ensaio; a fonte de `RuntimeToolsV2` não é prova live.

| Skill `mcp-docker-workflow` | SHA-256 |
| --- | --- |
| Fonte versionada e asset da imagem | `6f976b05a67453733c95848caf7ea08f25bf97f738a3d365947e89e63cac91a2` |
| Instalada em `$POSITRONIC_HOME/global-skills/mcp-docker-workflow/SKILL.md` | `532fa90dda0afcc87ea422b7176847a01b307b01526130e99f189b1d19e311ed` |

O asset foi conferido em
`/opt/positronic/share/templates/global-skills/mcp-docker-workflow/SKILL.md`
e no manifesto `assets.json`. A instalada ainda orienta `image_build` e
`image_remove`, removidas, e afirma que CLI/socket não precisam existir.
`sha256sum` e diff reproduzidos em 2026-11-15 confirmam que fonte e asset têm
hash `6f976b05…`, enquanto a instalada tem `532fa90d…`. As diferenças efetivas
na instalada são: recomenda `image_build` para build/scan/SBOM tipado; trata
`image_remove` como remoção administrativa; condiciona build genérico a
projeto/receita host e afirma que o container do agente não precisa de CLI nem
socket. A fonte orienta Docker direto via shell para candidatos locais, separa
isso do pipeline gerenciado e da autorização de imagens, e exige verificar o
Engine/Buildx quando necessário. Portanto a cópia instalada direciona o agente
para tools ausentes e oculta a via direta autorizada; ela não explica, por si,
os filtros do catálogo.
O seed preserva arquivos existentes (`positronic/runtime/seed.c`), portanto
trocar a imagem não atualiza essa cópia. O próprio template atual conserva no
fim o parágrafo legado “Somente receitas host anunciadas podem construir”,
em conflito com sua introdução Docker direto. D4 deve corrigir o texto e
oferecer upgrade com diff, preservando customizações. D0 não sobrescreveu a skill.

### 8.4. Aquisição: decisão concreta e limite da policy

`opencode mcp server preview deep-research percival-deep-research` retornou
`available=true`, refresh key `27:19ade361-1b7b-4c68-8fc3-bcdfb92b7811:1`,
comando Docker com candidata pinada, rede/mount/env por referência preservados
e cinco tools. `bridge.dockerEnabled()` escolhe ponte quando há socket de
executor e `POSITRONIC_MCP_DOCKER_BACKEND` não é `direct`; esse é o ambiente
efetivamente observado. A presença do Docker CLI não muda essa seleção.

Uma única aquisição diagnóstica adicional usou esse comando exato, retornado
pelo gestor, e o projeto registrado, pelo protocolo autenticado `acquire` da
ponte existente. O token foi lido por referência sem aparecer em argv/saída.
Resposta: **`{"ok":false,"code":"policy-denied"}`**. Não foi criado lease/CID
ou container nessa chamada. A API de runtime reduz essa causa a
`execution-acquire-failed (acquire)`.

No dispatcher de `packages/positronic-mcp-docker/src/executor.ts`, essa recusa
vem depois de encontrar o comando no perfil efetivo: exige correspondência
exata em `options.commands` ou `maintenance.allows(...)`. A descoberta live
de `percival-deep-research/canonical` mostrou `association=not-configured`,
sem `serverId`; o fallback `allows` procura uma receita associada ao ID
`deep-research`. Logo esse fallback não atende o perfil atual. A receita
anunciada é genérica, `network=none`, report-only, timeout `120000`, hash
`6d280a491c59a6659270cd88650a2dfcf6f69077e14b0b6b8a1ac8c28745dab2`.

O arquivo **persistido** `executor-policy.json` indicado pela unit contém
o template Deep Research com baseline `sha256:55e0cec2…`, não a candidata.
Isso é evidência de configuração persistida, **não** prova independente do
array carregado em memória: o executor carrega `commands` no startup e não
expõe sua projeção/revisão no endpoint `capabilities`. A resposta efetiva
`policy-denied` prova que o comando atual não passou naquele processo.

A leitura suportada de policy foi tentada pela tool real e ficou indisponível
por falta de autoridade no servidor. O Compose não entrega a autoridade de
policy ao processo atual; `policy-authority.ts` requer o descritor vinculado ao
PID do launcher. Os drop-ins host anunciam a autoridade, mas não substituem
sua entrega ao servidor. Não foi usado bootstrap manual, assinatura fabricada,
edição de arquivo privado ou inferência pelo digest persistido. Permanecem
abertas as revisões loaded/persisted por interface e, para o array estático de
aquisição, sua observabilidade administrativa. Essa é uma lacuna de
observabilidade/autoridade do deployment, não uma policy cujo conteúdo possa
ser inferido do arquivo persistido. A falha anterior em acquire continua sem
lease/CID; não foi feita nova aquisição porque não há leitura suportada da
policy efetiva e o audit D0 já registrara 208 tentativas em um minuto.

`MaintenanceJobs.authorizeImage` exige build concluído, hashes scan/SBOM e
associação de servidor; rejeita scan-only e termina em
`managed.authorizeLocalImage`. Não reescreve `options.commands`. `allows`
aceita saída de build elegível somente sob receita/perfil associados. Portanto
um novo scan ou uma autorização local repetida não corrige o diagnóstico
observado. D3 deve qualificar a seleção direta já existente; se a ponte
continuar adquirindo MCPs, precisa de reconciliação suportada própria.

### 8.5. Ponte remanescente, audit e pedidos

| Consumidor atual | Backend observado | Implicação para o corte futuro |
| --- | --- | --- |
| Servidor MCP, reconciliador e CLI de gestão | Ponte host para acquire/attach/close, recuperação e consultas Docker | Migrar juntos ao direto em D3, com exclusão e ownership; não deixar dois donos |
| Shell da sessão | Docker CLI OCI, socket ausente | D1 deve entregar endpoint/grupo/bind a partir de configuração única |
| `runtime_capabilities`, `image_job`, `image_authorize`, CLI maintenance e futuro `image_scan` legado | Ponte de manutenção | Preservar recibos e reconciliação, mesmo após migração de aquisição |
| VCS, preflight/publicação, status/reconciliação | Ponte host com grants e SSH host-side | Manter a unit e contratos VCS; nenhum push foi feito |
| Policy get/update/status | Ponte anuncia suporte; servidor sem autoridade | D2 deve restaurar entrega suportada da autoridade e visão loaded/persisted |
| Deployment submit/status/reconcile | Transporte host e controller existentes; servidor sem bindings de autoridade/barreira | Revalidar integração antes de atualização, sem disparar controller em D0 |

Não há interface administrativa global de listagem de jobs nesse CLI; a
descoberta recupera chamadas da própria sessão. `requests=[]` na sessão D0
não significa ausência de jobs de outras sessões. Foi feito inventário somente
de metadados nos diretórios de recibos apontados pelas configurações host:

- Imagens: `~/.local/share/positronic/docker-maintenance`, 46 recibos,
  27 `succeeded`, 19 `failed`; nenhum `queued`, `running` ou `interrupted`.
- VCS: `.../real-fa4c69797ff0/vcs-state`, 94 recibos, 84 `succeeded`,
  10 `failed`; nenhum estado não terminal encontrado.
- Deployment: ledger configurado `.../real-c97b2ffa6d3a/update-controller/ledger`
  sem pedidos JSON encontrados. A unit controller não foi iniciada.

Essas contagens são um snapshot de arquivos de recibo, não uma nova API nem
garantia de quiescência para um corte posterior. O único recibo de imagem do
projeto Deep Research encontrado foi relido também pela CLI suportada
`mcp maintenance status`:
`9a2d2c8808dc531ec4a3d0062264d9b16c91123c61a74d03290c8d6b24a7f107`,
sessão origem `ses_e2343746bffe4054vyfcheIXII`, estado `failed`, fase `build`,
`phase-failed`, exit code `1`, terminado `2026-11-15T01:19:36.623Z`, sem
image ID e `imageResolution=unverified`. Não é recibo da candidata atual;
nenhum submit, scan, cancel, authorize ou retry foi enviado em D0.

O audit documentado em `$POSITRONIC_HOME/logs/audit.jsonl` foi apenas lido,
sem copiar seu conteúdo bruto. Às `14:16:36Z`, tinha `597510484` bytes e
40958 eventos lifecycle de Deep Research acumulados. Uma amostra limitada ao
último MiB registrou, de `14:15:56.881Z` a `14:16:56.750Z`, **415 eventos**
de Deep Research: 208 `started`, 207 `failed`, 208 attempt IDs distintos.
As falhas repetem `stage=acquire`, `code=execution-acquire-failed`.
Isso comprova tempestade de aquisição naquele intervalo, não sua causa de OOM.

O delta entre commit instalado e HEAD contém as correções de
`packages/opencode/src/mcp/index.ts`, `location-tools.ts` e
`managed-stdio.ts` (coalescência de refresh, eventos por mudança real, bloqueio
de retry por leitura e cleanup de aquisição rejeitada). Elas **não estão na
imagem instalada**. D5 deve implantar e observar as correções do plano do
incidente; a evidência de testes do checkout não prova contenção no runtime atual.

### 8.6. Mapa de divergências e próximo delta mínimo

| Domínio / causa localizada | Arquivo ou artefato afetado | Correção mínima a executar na etapa própria |
| --- | --- | --- |
| Infraestrutura: Compose atual perdeu acesso direto; placement-only conserva a ponte | `compose-source.json`/`compose.json` do deployment; `positronic-docker-access.py`, instalador e launcher | D1: gerar deployment com socket, GID `966`, endpoint e backend explícitos para servidor/reconciliador, preservando placement, HOME e overrides |
| Infraestrutura: comandos host dependem do contexto global | Unit Docker e `positronic-docker-launch.py` (`--version`, up/down/bootcheck/attach) | D1/P4 do incidente: resolver Engine pelo deployment e verificar ID, sem alterar contexto global |
| Exposição: `image_scan` inicializada mas omitida do catálogo legado | `packages/opencode/src/tool/registry.ts` | D2: incluir no catálogo real e cobrir paridade; não recriar `image_build` |
| Exposição: CLI host é nativa antiga; CLI OCI já tem maintenance | Wrapper `~/.local/bin/positronic-server-cli`, entrada OCI `positronic cli`/`bin/opencode` | D2: fornecer caminho host compatível com a release Docker e qualificar help/operações; não diagnosticar toda a imagem como sem CLI |
| Exposição: anúncio de permissões/receita não garante tool/interface disponível | `positronic/runtime/access.ts`, catálogos e CLI | D2: distinguir suporte, interface, permissão, autoridade e saúde; completar a prova V2 sem reenviar o prompt admitido |
| Autorização: ponte recusa candidata; receita genérica sem associação não atende `allows` | Deployment/backend, `bridge.ts`, `executor.ts`, `maintenance.ts` | D3: gestor e reconciliador pelo direto já implementado; se necessário manter aquisição na ponte, reconciliar política por interface e provar carregamento |
| Autorização/observabilidade: servidor sem signer; array estático sem projeção administrativa | Bindings do launcher de policy, `policy-authority.ts`, `runtime-policy.ts`/executor | D2/D3: restaurar autoridade pelo fluxo suportado e ler revisões; não usar arquivo persistido como prova de memória |
| Distribuição: skill instalada antiga e parágrafo contraditório no template | `global-skills/mcp-docker-workflow`, template e `seed.c` | D4: corrigir instruções e oferecer upgrade com diff, preservando customizações |
| Runtime: tempestade de retries; correções recentes fora da imagem | Imagem `93f40474252a…` vs HEAD, três arquivos MCP acima | D5: build/corte do delta autorizado posteriormente e observação; não atribuir ausência de storm ao checkout |
| Atualização: controller existe, servidor sem bindings atuais | Compose e configuração de autoridade/barreira do controller | D5: reler snapshot/configuração e integrar fluxo existente antes do corte, preservando rollback independente |

**Verificações e limites:** consultas Docker/HTTP/CLI e chamadas reais acima;
comparação do commit instalado com HEAD, hashes da skill e metadados de
recibos/audit. Alterações desta tarefa são documentais; não exigem rebuild,
typecheck ou testes de pacotes. `git diff --check` e resolução dos links locais
novos são os checks do commit. A varredura dos quatro documentos encontrou um
link histórico externo já ausente no plano anterior, para
`percival-notes-mcp/docs/issues/2026-11-09-notes-nfb-remediation-image-cycle.md`;
isso não foi tratado como falha introduzida por D0. Nenhuma fonte incorporada foi
editada; não se regenerou catálogo/SDK nem se criou ADR adicional. Continuam
abertos os dois itens parciais de D0: catálogo efetivamente entregue no runner
V2 e leitura de policy loaded/persisted pela interface. O mapa de causas está
entregue; essas ausências devem orientar D2/D3, sem apresentá-las como provas
concluídas. Não houve mudança de deployment a reverter; as imagens, os dados,
as configurações e as opções de rollback existentes foram preservados.

## 9. Registro dos deltas D1/D2 anteriores à revisão

Os registros abaixo conservam resultados e limitações anteriores. As referências
às etapas e pendências descrevem o plano então executado; o escopo ativo de cada
etapa passa a ser o de §5, com provas operacionais em §7. Os resultados não foram
reexecutados na revisão documental.

**Registro parcial D1 — 2026-11-15.** A unit instalada em
`~/.config/systemd/user/positronic-docker.service` chama `docker info` e
`docker compose up/down` sem `--host`; o contexto global permanece
`desktop-linux`, enquanto o deployment configura `unix:///var/run/docker.sock`.
Isto reproduz a divergência de Engine prevista em P4. A correção do launcher
versionado fixa o endpoint do serviço para `positronic --version`; o instalador
de placement aplica o endpoint único às chamadas de validação Compose e às linhas
Docker da unit e falha se não encontra os três comandos esperados. A fixture
`positronic/tests/docker-launch-engine-test.py` passou com contexto externo
conflitante; `positronic/tests/docker-access-config-test.py` também passou.

O Engine configurado respondeu Docker 29.9.2, Engine ID
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, storage `overlayfs`; builder `default`
estava ativo. `desktop-linux` aparece como Engine/builder separado. O sandbox não
consegue abrir o socket para consulta de containers nem conectar ao user bus
systemd, portanto não foi possível promover unit ou verificar start/stop/attach
no serviço live. Não houve build, criação de recursos, mudança de contexto global,
restart ou alteração do Engine `desktop-linux`. A prova de rede, staging e Compose
pela sessão Positronic permanece em aberto; host CLI não substitui essa evidência.

**Execução D1 — 2026-11-15.** O renderer `positronic-docker-access.py` agora
trata `agent-server` e `mcp-reconciler` como consumidores do mesmo endpoint,
socket, GID suplementar, staging absoluto e backend `direct`; serviços ausentes
podem ser omitidos em fixtures menores, enquanto nomes fornecidos explicitamente
precisam existir. Os binds do socket desativam criação implícita do host path.
Quando `--expected-engine-id` é fornecido, render e operação consultam o Engine
específico e recusam divergência; a identidade segue para a unit gerada. O TUI
retira `DOCKER_HOST`, `TMPDIR`, socket e segredos. O launcher limpa o contexto
Docker externo e herda o endpoint declarado pelo deployment no attach; `--version`
já o fixa diretamente.

Passaram `python3 positronic/tests/docker-access-config-test.py` e
`python3 positronic/tests/docker-launch-engine-test.py`, incluindo conflito de
contexto, endpoint por serviço, preservação do modo placement, Engine ID e argv
de start/stop/versão. `git diff --check` passou. Também foi tentado
`python3 positronic/tests/docker-deployment-fixture.py`; a fixture falhou ao
iniciar sua unit transitória porque o user bus systemd retornou
`Operation not permitted`. Não houve instalação nem mutação de serviço
operacional. Continua faltando um caminho versionado de upgrade geral e prova
de upgrade de fixture placement sem socket/backend, além de exercitar argv do
attach com contexto conflitante.

**Registro parcial D2.** A lista builtin legada inicializava `image_scan` mas
não a incluía entre as tools oferecidas; o registro agora a inclui ao lado de
`image_job` e `image_authorize`. Em `packages/opencode`, os testes de registry
e runtime V2 passaram (20 testes), assim como `bun typecheck`. O catálogo da
família 0039 foi regenerado e `positronic-fork.py verify` passou. CLI na imagem,
descoberta efetiva, scan/submissão reais e reconciliação de pedidos permanecem
pendentes; nenhuma operação de manutenção foi enviada.

## 10. Registro desta revisão

Em 2026-11-15, Bill solicitou uma proposta que o agente pudesse executar.
Reescritas §1–§7 com entregas locais e qualificação operacional separadas;
preservados integralmente os dados do baseline D0 e os registros parciais D1/D2.
Conferidos os sete links locais e os principais caminhos de implementação;
`git diff --check` passou. Revisão documental, sem execução das novas etapas,
testes de runtime, build ou implantação.

### Complemento local D1/P4 — 2026-11-15

A fixture de configuração agora também atualiza uma Compose legado, sem socket
nem backend direto, pelo caminho `--placement-only`. Ela comprova que a
atualização cria somente o canal de placement/TUI e preserva a ausência de
socket e de backend direto no servidor. A fixture do launcher passou a iniciar
um endpoint HTTPS temporário autenticado pela CA de placement e prova que
`attach` valida saúde/versão antes de chamar o renderer, preserva `--dir` do
projeto e não usa o contexto Docker global. A prova de `--version` continua
fixando explicitamente o endpoint da deployment diante de contexto conflitante.

`docker-access-config-test.py`, `docker-launch-engine-test.py` e
`docker-cli-dispatch-test.py` passaram. Não houve unit real, user bus systemd,
Engine real, instalação ou restart; a prova integrada de start/stop do systemd
permanece na trilha operacional.

## 11. Execução D2 — 2026-11-15

O delta existente já registra `image_scan` no catálogo legado e os testes V2
de materialização cobrem `image_scan`, `image_job`, `image_authorize`, exclusões
`image_build`/`image_remove` e denies explícitos. Nesta execução, a descoberta
passou a reportar `policy.tools=[]` quando o signer não está configurado,
mantendo `authorityConfigured=false`; isso evita anunciar as operações como
utilizáveis no estado observado.

Foi criado `positronic/scripts/positronic-docker-cli.py` como caminho host
versionado para a CLI OCI. Ele exige um deployment com serviço `agent-server`
e imagem fixada por digest e encaminha a ação para
`/opt/positronic/bin/positronic cli mcp maintenance` dentro desse serviço.
Argumentos de identidade são fornecidos pelo chamador e encaminhados sem
alteração; o dispatcher não sintetiza sessão nem request ID. A fixture com
Docker falso passou para `scan`, verificando Compose, serviço, executável e
preservação integral de projeto, imagem, sessão e request ID. `--help` também
foi conferido.

Em `packages/opencode`, passaram os testes afetados de registry/runtime V2
(20 testes) e `bun typecheck`. A fixture Python do dispatcher passou e
`git diff --check` passou.

### Complemento D2 — 2026-11-15

`RuntimeToolsV2` agora registra `deployment_submit` e `deployment_status` com o
mesmo contrato durável de `RuntimeAccess`; os testes verificam a indisponibilidade
explícita sem autoridade e o status/recibo do request. O teste
`runtime-tools-v2-runner.test.ts` executa o `SessionRunnerLLM` real em duas
sessões com provider determinístico, captura os requests enviados e comprova
tools V2 e exclusões por perfil, incluindo `image_build`/`image_remove` e denies
de deployment/scan.

O renderer Compose versionado agora aceita `--policy-authority-delivery`, emite
os bindings OCI de descriptor/stdin/TTY/label e registra serviço e nome do
container esperado pelo executor. O validador exige correspondência integral e
rejeita mounts conhecidos da chave privada. A chave continua no bundle privado
do host e a entrega one-shot existente usa attach restrito; nenhum valor ou
arquivo privado é passado ao agente. A documentação operacional descreve o
contrato e como alinhar `POSITRONIC_EXECUTOR_POLICY_AUTHORITY_CONTAINER`.

### Fechamento local de dispatcher e reconciliação D2 — 2026-11-15

`docker-cli-dispatch-test.py` agora exercita `capabilities`, `submit`, `scan`,
`status`, `cancel` e `authorize`, além de `--help`, diretório ausente e imagem
sem digest. Cada dispatch é executado dentro do serviço da release selecionada
e encaminha sem síntese os argumentos de sessão, request e job; a validação
obrigatória de flags ocorre na CLI OCI antes de consultar o executor. O teste
de subprocess rejeita `submit` e `scan` incompletos mesmo sem bridge disponível.
Os testes de `MaintenanceJobs` cobrem retry idempotente por request ID, conflito
de payload, persistência após restart, scan de imagem exata e a recusa de
autorizar ou remover trabalho scan-only. `UpdateLedger` cobre disputa entre
processos, resposta perdida recuperada do disco e bloqueio de recuperação
ambígua, sem submeter um segundo efeito.

Verificações desta execução: `bun typecheck` e testes de runner/runtime V2 em
`packages/opencode`; testes de bootstrap de policy em
`packages/positronic-mcp-docker`; fixture do renderer Compose em Python; e
`git diff --check`. Os testes comprovam wiring/contratos em fixtures locais,
não consumo por um servidor OCI instalado. Permanecem fora desta execução a
qualificação operacional da release, alterações de deployment e ações reais de
build/scan/policy. A qualificação continua na V2; os itens locais de dispatcher
e reconciliação de D2 estão concluídos.

## Registro operacional parcial — 2026-11-15

Inventário no Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`: 14 containers
ativos, nenhum encerrado. `positronic-agent-server-1` estava saudável no digest
`sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd`;
os outros ativos pertenciam a MCPs Positronic/Percival e ao gateway, sem
evidência de defeito que justificasse remoção. As tags Positronic sem container
foram preservadas por não estarem classificadas como descartáveis/fora de
rollback. Nenhum container ativo ou imagem anterior foi removido.

V0 passou pelo fluxo versionado em checkout limpo, após regenerar e verificar o
catálogo de patches pendente do commit anterior. Release construída:
`positronic:dev-04609a742280`, digest
`sha256:16afb0ced1d14877de3e7f2b9fd74d4b0fbe790e03ae099e244122275ed1ea7c`,
commit `04609a742280493bb5bb9d93c54f91f91b69cfce`; manifesto e build record
estão em `/tmp/positronic-agent-release-20261115T190000Z`. O preflight oficial
validou Engine, Compose ativo e manifesto. `version` passou; um servidor
descartável sem rede, com HOME em tmpfs e senha fictícia, iniciou e passou o
healthcheck. O container de smoke foi removido automaticamente. Não houve scan
Trivy/SBOM nem provider real.

V1 não foi iniciada. `positronic-docker.service` usa Compose em `real-93f…`, mas
`positronic-update-controller.service` aponta para `real-fa4…`; o executor
anuncia ledger/chave pública compartilhados, porém o snapshot/artefatos do
controller ainda descrevem a release `sha256:ebc4a863…` de 2026-11-11, enquanto
o serviço executa `sha256:93f40474…`. O Compose ativo também não configura a
barreira de atualização no servidor. Portanto o snapshot não prova rollback do
estado atual e a exclusão de ingressos durante o corte não está demonstrada.
Não se alterou Compose, serviço, HOME ou containers operacionais; a candidata
foi preservada localmente para reconciliar o controller/snapshot e repetir V1.

## Atualização operacional — 2026-11-15

Por autorização explícita do owner para testar a candidata mesmo sem rollback
confiável, foi feito corte manual fora do fluxo de promoção/recuperação do
controller. A imagem `positronic:dev-87e97929d4c1`, commit
`87e97929d4c16b4b886de6ffde02a06533efc273`, está implantada com digest
`sha256:3f52aeb02c362c472b8ecf63ec02d158ea834efb2e7013f02e5e7f1400ec168e`.
O backup privado do Compose/deployment anterior foi preservado em
`/home/bill/.local/share/positronic/docker-candidate/real-93f40474252a/evidence/manual-cutover-87e97929d4c1`;
ele não equivale a uma recuperação testada pelo controller.

`positronic-docker.service` iniciou com sucesso e seu bootcheck reportou a
versão `0.1.0-dev.87e97929d4c1` e seis MCPs habilitados. O container do servidor
está `healthy`, o reconciler está em execução e ambos usam o digest acima. A
auditoria confirmou o Engine configurado e o acesso direto ao socket; não há
mount da chave privada da autoridade no container. As imagens e containers de
outros projetos foram preservados, pois não havia evidência para classificá-los
como defeituosos ou descartáveis. A imagem anterior do agente, digest
`sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd`,
falhou no bootcheck anterior, não era usada por nenhum container após o corte e
foi removida; nenhum container ativo de outro projeto foi removido.

**Limites da prova:** a unit do executor segue ativa, mas mantém um processo
`docker attach` conectado ao novo container por mais de cinco minutos. A
autoridade de policy é entregue por esse canal de startup, portanto não se
considera provado que o runtime consumiu e fechou o FD; nenhuma retransmissão ou
interrupção foi tentada, para evitar duplicar uma entrega incerta. Também não
foram executados provider real, build/scan de imagem operacional, sessão V2,
reconciliação de deployment nem rollback. Assim, V1 tem corte e saúde inicial
observados, mas permanece incompleta; V2 e V3 seguem pendentes. Reconciliar o
executor/entrega de policy e demonstrar recuperação independente antes de
classificar a instalação como qualificada.

### Correção do attach TUI — 2026-11-15

O primeiro attach da imagem `87e97929d4c1` falhou com `EACCES` ao criar
`/home/positronic/.positronic/runtime/tmp/opencode`. A imagem mantém um
`TMPDIR` padrão nesse caminho; a configuração TUI omitia a variável, o que
preservava o default da imagem apesar de usar o UID e HOME do operador. A
primeira correção para `/tmp` revelou que o serviço TUI herda `read_only: true`.
O renderer agora fixa `TMPDIR=/tmp` e monta ali um tmpfs do container
(`exec,nosuid,nodev`, modo `1777`, limite de 256 MiB), permitindo mapear a
biblioteca nativa temporária do OpenTUI. O launcher regenera o
Compose a partir do source antes de cada attach, evitando reutilizar um TUI
renderizado com configuração antiga. O servidor e seus dados persistentes não
foram alterados.

Os testes `docker-access-config-test.py` e `docker-launch-engine-test.py`
passaram, incluindo a renderização com `TMPDIR` e tmpfs. As versões corrigidas
dos dois scripts foram instaladas no deployment ativo e `/home/bill/.local/bin/positronic --help`
completou o attach sem erro e mostrou a ajuda do CLI. Um teste interativo abriu
a tela inicial `<positronic>`, exibiu os seis MCPs e encerrou com Ctrl-C/exit 0;
nenhum prompt foi enviado, portanto não criou trabalho de provider. As alterações
de fonte e este registro ainda aguardam commit.
