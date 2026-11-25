# Plano — Positronic Docker first e administração ampla do Engine host

> **Arquivo histórico:** conclusão registrada no escopo e ambiente da época. A [ADR 0057](../../decisions/0057-native-agent-runtime.md) define execução nativa como alvo; este registro não comprova qualificação nativa nem encerra pendências de outras issues.


| Campo                 | Valor                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| Status                | D0–D6 entregues nos limites registrados; Q1–Q6 concluídos localmente                                         |
| Revisão               | 2026-11-16, após validação pós-restart Q5 e consolidação do aceite Q6                                          |
| Owner e único decisor | Bill Kopp                                                                                                  |
| Decisão preservada    | Agente administrador confiável do Engine host, com Docker CLI/Buildx/Compose e socket direto              |
| Base                  | [ADR 0055](../../decisions/0055-trusted-host-docker-access.md)                                                 |
| Escopo                | Correções de runtime OCI e gestão MCP; não encerra F5.0/F6.0 gerais                                        |
| Registro técnico      | Este arquivo; baseline histórico em §8 e deltas anteriores em §9                                           |

**Estado vigente:** §12 registra as provas da instalação; §13 registra a decisão
do owner e o fechamento local. A release Q4 está instalada e passou a prova
V2 Notes, integração/retries e restart controlado Q5. Q1–Q6 estão concluídos
nos limites Docker first registrados aqui. A imagem anterior era a única base
operacional viável informada por Bill. Recuperar ou testar imagens
anteriores defeituosas deixa de ser requisito de fechamento deste plano. Isso não constitui prova de
rollback nem altera os contratos gerais do controller P6. As exigências
históricas conflitantes abaixo são superadas por §13 para esta qualificação.
O diagnóstico de §13.4 revelou a seleção de modelo deprecated; §13.5 e §13.6
registram correções, instalação e prova operacional Q3.

## 1. Objetivo e correção do planejamento

O objetivo operacional permanece: uma sessão do Positronic instalado consegue
administrar o Engine correto e adquirir os MCPs configurados, incluindo Deep
Research, com diagnóstico utilizável. Docker direto e aquisição de Deep Research
foram demonstrados em §12; faltam as provas específicas organizadas em §13.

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

A revisão inicial autorizou apenas a proposta. Posteriormente Bill autorizou
os testes operacionais registrados em §12. A solicitação atual autoriza revisar
os resultados, atualizar o plano e fazer commit da documentação; não executa
as novas etapas nem autoriza push. A decisão sobre imagens anteriores consta
em §13. As autorizações anteriores continuam válidas nos seus escopos.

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

A [ADR 0055](../../decisions/0055-trusted-host-docker-access.md) continua definindo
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
- [Incidente MCP/OOM](../deprecated/POSITRONIC_MCP_RECONNECT_OOM_RECOVERY_PLAN.md):
  reconexão, P3 e investigação do incidente, sem duplicar seu registro.
- [Workflow Docker/MCP](../06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md):
  distribuição da skill incorporada a D4, sem execução concorrente.
- [Controller existente](./POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md) e
  [runbook de recuperação](../../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md):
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

**Estado histórico anterior à execução D1–D6:** D1 tem correções commitadas no launcher e instalador
de placement (`84145d6db1`) e fixtures aprovadas, mas o caminho geral de upgrade
continua por concluir. D2 tem alteração local não commitada de `image_scan`, teste
e catálogo regenerado; é um delta parcial. Resultados anteriores constam em §9.
Não repetir suites de artefatos inalterados sem motivo.

## 5. Trilha D — entregas executáveis no checkout

Estados usados: `[x]` comprovado no escopo indicado; `[~]` delta parcial;
`[ ]` pendente. Uma etapa só termina com todos os seus itens e checks aplicáveis
concluídos. Falha de teste local exige correção ou registro explícito de bloqueio;
não pode ser reclassificada como dependência operacional para encerrar a etapa.

Os registros iniciais D1/D2 abaixo conservam o estado daquela execução; seus
complementos locais estão em §10–§11. As provas posteriores da instalação são
§12 e as pendências operacionais vigentes estão exclusivamente em Q1–Q6 de §13.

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

**Status: preparação e fixtures D5 executadas; V0–V3 seguem seus gates próprios.**
Em 2026-11-16, Q4 executou ambas as fixtures oficiais contra uma candidata
limpa em recursos exclusivos do Engine host. Isso acrescenta prova de Engine,
Buildx, Compose, systemd, attach, ownership e recuperação; não instala a
candidata Q4 nem substitui Q5. O gate de rollback/controller para imagens
anteriores foi retirado por Bill em §13.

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
  usam o controller e o [runbook P6](../../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md).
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
para `--mcp`, imagem local `alpine:3`. Na preparação original não foram
executadas contra daemon; ambas foram executadas em Q4 conforme o registro
abaixo. Essas evidências não substituem Q5.

#### Sequência preparada para V0–V3

Os comandos abaixo preservam o procedimento de build/corte preparado antes da
qualificação. Para a candidata já instalada, seguir Q1–Q6 de §13: não repetir
corte, build, captura de release anterior ou rollback para aceitação. O build e
preflight V0 passaram. Quando o procedimento de build/corte for aplicável a uma
atualização futura, obter os caminhos reais da unit/configuração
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
[runbook P6](../../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md), usando o mesmo request ID;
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
- [x] Registrar V0 concluída em 2026-11-15 e incorporar a execução parcial
  V1–V3 de §12. Build, corte manual, policy/skill, Docker direto, scan e
  aquisição MCP têm resultados registrados. Os critérios restantes são Q1–Q6
  de §13; rollback para imagens anteriores foi dispensado por Bill.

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

Esta trilha conserva a prova real de acesso Docker e gestão MCP. D5 forneceu os
comandos concretos; V0 foi executada em 2026-11-15. V1 está concluída; V2–V3
seguem parciais conforme §12; §13 revisa seus critérios para a candidata já
instalada e retira o rollback para imagens anteriores do fechamento. Não se presume que o controller esteja
alinhado; a nova release necessária ao defeito V2 segue Q3.c e §13.5. Uma dependência ausente
bloqueia apenas o item V dependente, com efeito e próximo passo registrados.

| Etapa | Pré-requisitos | Execução e critério de conclusão |
| --- | --- | --- |
| V0 — Build OCI | Implementação verificada, fontes commitadas para candidata de aceite, Engine/buildx e rede acessíveis | Build pelo script versionado em output exclusivo; conferir manifesto, commit/tree, imagem imutável e build record. Build dirty é só desenvolvimento |
| V1 — Confirmar instalação atual | V0 da candidata correspondente; acesso host para as verificações restantes | Reusar corte/saúde, policy e skill comprovados; identidade externa, units, Compose, build record e bootcheck confirmados em Q1. Preservar a imagem atual/configuração; rollback anterior dispensado por Bill (§13) |
| V2 — Provar fluxo na sessão | Candidata saudável e Engine identificado; API/provider e dependências específicas disponíveis | **Concluída localmente:** Docker direto/scan reusados; build gerenciado Q2, runner V2 Notes Q3 e integração/limite de retries Q4 comprovados. Evidências e limites em §13.4–§13.6 |
| V3 — Fechar Deep Research | Candidata/configuração relidas pelo gestor; dependências da operação específica satisfeitas | **Concluída localmente:** aquisição, imagem/CID/Engine/owner, cinco tools e seis MCPs ready reusados; bootcheck Q1, integração Q4, restart Q5, observação pós-restart e conferência visual concluídos. Evidências e limites em §13.6 |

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

## 12. Qualificação operacional restante — 2026-11-15, 20:56–21:18 UTC

Registro da execução pelo agente Positronic. Os resultados são preservados;
os critérios e próximos passos sobre rollback/controller foram revistos pela
decisão posterior de Bill em §13. A revisão documental não repetiu estas provas.

Bill autorizou os testes operacionais restantes, recursos descartáveis exclusivos
e atualização dos registros, sem exigir novo aceite entre verificações. Não houve
build da release, corte, restart, rollback, push, alteração de grants/policy ou
troca de imagem MCP. A sessão de origem foi
`ses_e1f06b895ffeTvn20I7zuITsG2`, runtime **legado**, agente `build`, modelo
`kimi-code-plan-global/k3.1-pro`, Location
`/home/bill/Projects/alternative-positronic`. Ela não foi classificada como V2.
O registro privado de intenções/resultados, sem prompts ou credenciais, está em
`/home/bill/.positronic/runtime/tmp/opencode/positronic-v2-23ffd732e807/intent.json`.

| Etapa | Resultado atual | Evidência e limite |
| --- | --- | --- |
| V1 | **Parcial** | Candidata saudável, policy loaded/persisted e skill atualizada comprovados. Recuperação independente bloqueada: controller/snapshot host não foram lidos nesta sessão e a imagem anterior `93f40474…` não existe mais no Engine |
| V2 | **Parcial** | Catálogo legado e Docker direto comprovados; scan gerenciado real concluído. Build gerenciado recusado por `policy-denied`; harness V2 chegou a `provider-step-failed` sem tool calls; fixtures oficiais D5 não executadas |
| V3 | **Parcial** | Deep Research adquirido pelo backend direto, seis MCPs `ready`, cinco tools e janela sem retries. Bootcheck host e restart controlado continuam pendentes; OOM e falha persistente não foram encerrados por inferência |

### 12.1. Preflight e identidade da instalação

| Item | Observação atual |
| --- | --- |
| Deployment Compose | `/home/bill/.local/share/positronic/docker-candidate/real-93f40474252a`, identificado pelos labels dos containers; os arquivos privados desse diretório não estão montados nesta sessão |
| Imagem servidor/reconciliador | `sha256:3f52aeb02c362c472b8ecf63ec02d158ea834efb2e7013f02e5e7f1400ec168e`, versão `0.1.0-dev.87e97929d4c1`, commit `87e97929d4c16b4b886de6ffde02a06533efc273` |
| CIDs | servidor `f1195d4e9f16b1e23ea63ed1e663913e4e8c99b58bf00fdd0d482f8ba3667820`, healthy/OOM=false; reconciliador `b70d463102e4d4ffd76808598f139d36bf65f497a89d0fde69734ea9620e1e89`, running/OOM=false |
| Build/install evidence | `/opt/positronic/build.json` SHA-256 `56bb96ee01f00bd92d26778d280c2cc99b06be650cbbf06536efe3dd33db8a91` e `/opt/positronic/bin/opencode` SHA-256 `960d8a879e4fc99ab7c558b8b65670a584405e90e0e7731e9fb1d50f6201cc2b`, idênticos nos dois serviços |
| Proveniência OCI | source tree `5384b7f9de1001e88381e0db04751d3512a6b79529e9b8ffacb65cdb90601962`, patch catalog `f2d48d9d56055786f790dbba4572c869e80d3ae54626788c21f78e4db31ddf99`, Bun `1.3.14`, `linux/amd64` |
| Engine | `unix:///var/run/docker.sock`, `omarchy-main`, ID `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, Docker/API `29.9.2`/`1.56`, overlayfs |
| Sessão/toolchain | UID/GID `1000:1000`, grupo suplementar `966`, socket `0660` root:966; Buildx `v0.39.0` (`360040a78d6113dc84e5d4dcdf0f438e1be7a41f`), Compose `v5.7.1`; preflight bash `tool_WysVGr0Rn9gcrv9rXbWwKRcu` |
| Backend/barreira | servidor e reconciliador com `DOCKER_HOST=unix:///var/run/docker.sock`, `POSITRONIC_MCP_DOCKER_BACKEND=direct`, grupo `966` e barreira `/var/tmp/positronic-update-barrier` |
| Trabalho ativo | `/api/session/active` retornou `{}`; `/session/status` retornou `{}` entre turnos. A sessão legada de qualificação mantém `leases.lock` ocupado; `barrier.json` está ausente. Nenhum restart/corte foi tentado |

O HEAD do checkout é `65cbd918b0`, posterior à imagem, e contém somente a
correção de launcher/TUI; ele não foi usado como identidade do servidor. A
imagem, versão, commit, source tree e hashes internos correspondem à candidata
V0/manualmente instalada `87e97929d4c1`. O diretório V0 com
`release.json`/`build-record.json` não está acessível nesta sessão, portanto o
digest externo `buildRecord` não foi recalculado; `build.json` não foi tratado
como substituto desse recibo. A prova de rollback baseada na imagem anterior
`93f40474…` deixou de ser aplicável porque ela foi removida. A evidência da
skill instalada antiga foi superada pela atualização abaixo.

`systemctl` não existe no container. Controller, unit, snapshot, inventário e
ledger host não foram inspecionados por mount de contorno. As tools de
deployment estão no catálogo, mas nenhum request foi inventado ou submetido.
`runtime_capabilities` reportou `requests=[]` para esta sessão; isso não foi
interpretado como inventário global. O scan terminou e a submissão de build
recusada não criou job.

### 12.2. V1 — policy, skill e recuperação

**Policy comprovada nesta instalação.** `runtime_capabilities`, call ID
`tool_hiAUhnZ8n9F6p1xqS4VGC9bY`, reportou `authorityConfigured=true` e tools de
policy utilizáveis. `runtime_policy_get`, call ID
`tool_RdbWSagOTB766d5MiWsg7ztt`, leu
`maintenance/project/percival-deep-research/canonical` com `state=applied` e
loaded=persisted=`09845563b49a68d7b3465c4fad7283da3b9e7b0cc971b9f86a4de8aef3536d2d`.
A leitura de `percival-notes-mcp/canonical`, call ID
`tool_P0f1JaKLEn6GZwu3z3KFzk59`, retornou a mesma revisão loaded/persisted e a
recipe `32bd91e8c9a521d96eb586b491ed0e8238c9567dbba0956c9f552a0f0d8eb5c5`.
Isso comprova consumo da autoridade pela interface, sem inferir sucesso de um
`docker attach` ou de um arquivo persistido. Nenhuma entrega one-shot foi
retransmitida.

**Skill comprovada nas três formas.** Fonte versionada e asset da release tinham
SHA-256 `14729fa937a93e7ec4ef66a99b69a275ecb56d5814c358e2565b43eac3476f48`;
`assets.json` declara o mesmo hash. A cópia instalada era a histórica conhecida
`532fa90dda0afcc87ea422b7176847a01b307b01526130e99f189b1d19e311ed`. O preview
retornou diff e esse hash esperado, sem customização divergente.
`SeedTemplates.upgradeSkill` aplicou uma única atualização com confirmação,
backup privado
`/home/bill/.positronic/global-skills/mcp-docker-workflow/SKILL.md.backup-1794776406462-79928b98-058f-4763-862f-843996ffc50d`
e modo preservado pelo mecanismo. A cópia instalada final tem o mesmo hash da
fonte/asset.

**Recuperação não comprovada.** A imagem anterior do agente
`sha256:93f40474252a5ce54785a55e4bff3a9fdb6dfb6ab7c85cc5657fc2a59e3e66cd`
retornou `No such image`. O baseline Deep Research `55e0cec2…` continua
presente, mas não é imagem de rollback do agente. Controller, helper/unit,
snapshot/inventário e caminho host de recuperação não foram validados. A sessão
ativa segura um lease, portanto não se provocou rollback, corte ou restart por
shell. O critério permanece **bloqueado/pendente**, não inferido do backup
histórico.

### 12.3. V2 — tools, Docker direto, harnesses e maintenance

O endpoint materializado `/experimental/tool`, para
`kimi-code-plan-global/k3.1-pro` e a Location desta sessão, retornou 36 tools,
incluindo `bash`, `image_scan`, `image_job`, `image_authorize`,
`runtime_capabilities`, `runtime_policy_get/update/operation`,
`deployment_submit` e `deployment_status`; `image_build` e `image_remove`
continuam ausentes. Além do catálogo, houve chamadas reais de `bash`, runtime e
policy. A consulta nativa `image_job` com o **job ID** de um recibo criado pela
CLI retornou `request-not-found`; o recibo autoritativo foi lido por
`maintenance status <jobID>`, sem repetir o efeito. Essa resposta não foi
tratada como inexistência do scan.

**Docker direto comprovado por equivalente operacional, não pelo harness D5.**
A fixture exclusiva `positronic-v2-23ffd732e807` usou a imagem da candidata como
base e staging acessível ao daemon em
`/home/bill/.positronic/runtime/tmp/opencode/positronic-v2-23ffd732e807`.
Com `DOCKER_CONTEXT=desktop-linux` divergente, `--host` explícito continuou no
Engine `3ff6ad9a…`. O build Buildx `--builder default --load --pull=false
--network none` produziu `sha256:e41ddeed9ad898ded19f7719593011200c56eac946706b218187958003d06040`,
com label exclusiva e proveniência da candidata. Foram observados inspect,
logs, exec, copy nos dois sentidos, bind bidirecional, rede `network-ok`,
Compose e stop/start do CID
`844219c43fa8c2d32d42b2af0f915d5b1433f48137ec01abf5f6d37ea5f964a7`.
Calls representativas: build `tool_GdkctHxwjBfqwmTONgrR2Ss7`, lifecycle
`tool_bemgB3iR7JVLeRvI3NhUKL2R`, cleanup `tool_caJ8obNpxRKzD2bH68kVy4TZ`.
Container, rede e imagem foram removidos somente após conferir nomes/labels;
não houve prune nem operação nos MCPs. Dois erros de configuração da própria
fixture (`FROM` por image ID e UID do bind) foram corrigidos sem efeito fora
dela.

As fixtures oficiais `docker-access-fixture.py` e
`docker-deployment-fixture.py` **não foram executadas**: os artefatos V0 e o
Compose de entrada não estão montados, e `systemd`/`systemctl` não existe no
container. O Python 3.11 do staging foi suficiente apenas para o harness de
sessão e as observações. O equivalente direto acima não foi renomeado como
execução oficial D5 nem como teste de systemd.

**Scan gerenciado comprovado.** Antes dos efeitos foram registrados
`scanRequestId=c3ce377fed2549ce8e38eb31b5e41e36d17266d95829219b4fcaafa490f32d55`
e `buildRequestId=d9ef336c8ecfbf8447264785c063ea517fa7edf4593cfb2d85bc4b06cdaebe35`,
origem `ses_e1f06b895ffeTvn20I7zuITsG2`, projeto/recipe
`percival-notes-mcp/canonical`, associação verificada `notes` e imagem exata
`sha256:0cfdc0fdd78f4c86614b80174746c936e7d470b649d7dfd8017747353059fb78`.
O submit do scan usou call `tool_uOH80lRQLORGFuzxDIHbZi7T` e produziu job
`b1946bfe56754491f78efc69e72909152fc327237550f3c06fb46ce44ea24c8a`; o status
usou call `tool_6wl8MWpGwE4AxVPUTN9PhMTO`. Estado terminal `succeeded`, fase
`complete`, Trivy `0.76.1`, scanner SHA-256
`462313653d791815d2f34ab7e2c7cfeb8aaf1a2da13703e269e4eafee537c9ab`, gate
HIGH/CRITICAL com zero findings, scan SHA-256
`f6d560dcbe2313194c45dd2cab85a75a3777d96c3b33a3beaef342f765b62e2e` e SBOM
SHA-256 `04a65ba995a0f53d1be29d55cf33e81087d88d9707a57cdb5ce2c31883bd3410`.
Não se chamou authorize a partir desse scan-only.

**Build gerenciado bloqueado.** A submissão separada, call
`tool_mRajntEVumFscIRBg3CmLZDX`, retornou `policy-denied` antes de fornecer job
ID. A reconciliação do request original, call
`tool_kj1udx1lSJfgyBXCdgh6QiK6`, retornou `job-not-found`. Não houve retry,
outro projeto, mudança de policy ou associação inventada. A dependência
concreta é reconciliar a autorização efetiva de `submit` no executor; o scan e
o Docker direto permanecem válidos independentemente.

**Runner V2 parcial.** Uma única execução do harness versionado usou call
`tool_AxKbjtnLP08v26NS7l5xTNRh`, prazo 120 s e evidência
`v2-session.jsonl`. Foram persistidos antes dos POSTs:
`ses_d59b2944dd3af3edb789badec3369eb4ea` e
`msg_d59b2944dd3af3edb789badec3369eb4ea`. A sequência avançou por admissão,
promoção e `session.next.step.started`, com assistant message
`msg_1e10dd27b001Ux4RB3716BQY4a`, e terminou `session.next.step.failed`,
`error=unknown`, sem call IDs de tools. A Location criada pelo harness foi
global `/home/bill/.positronic`; `/api/session/active` terminou `{}`. Não houve
segundo POST, wake ou nova sessão. Assim, execução de provider foi observada,
mas entrega do catálogo V2 e tools ao provider permanece **não comprovada**.

### 12.4. V3 — Deep Research e retries

O gestor Positronic releu `deep-research` revisão 27, configuration ID
`19ade361-1b7b-4c68-8fc3-bcdfb92b7811`, config revisão 1, imagem
`sha256:3c8f1c6956158b6cb1069eb8994abbebde276dddb45eafd8b3523ceed50e24c2`,
rede bridge, mount RO apenas de `/app/.env` e cinco tools:
`research_deep`, `research_get_context`, `research_get_sources`,
`research_quick_search`, `research_write_report`. A autorização local revisão
26 continua válida; o baseline `55e0cec2…` está disponível. A stack Percival
`percival-mcp-deep-research`, imagem `52dc1bed…`, não foi operada.

A API da instalação reporta os seis MCPs `ready`: agentmail, khan-calendar,
deep-research, notes, weather e osm. Na Location global, owner/run
`9b001004-5bfe-4de4-a99c-fe1a3ffdf93b`, CID
`5ebc9134a113524d07e4f876e957291cc1df99b68d4f7bdb4e1837d5cfaeb8a3`; na
Location desta sessão, owner/run
`d4bf271d-e3e0-4d49-9b92-8c1fce147955`, CID
`4a32a9c756ead0c81581120e152848add08a7f41e26aa7c913078988e7ddc1c8`.
Ambos apontam para a imagem/configuração acima, Engine `3ff6ad9a…`, owner nonce
`1857b2c1-33aa-49d1-896a-288579a93e37`, instance do servidor `f1195d4e…` e
estado `acquired`; não há socket Docker montado no MCP. A existência das duas
Locations não foi confundida com containers Percival.

O readiness atual comprova handshake na instalação; a descoberta/conformance
histórica da **mesma imagem** continua aplicável: initialize/tools-list com as
cinco tools e uma única quick search real com cinco resultados e envelope
sanitizado. Nenhuma nova chamada paga foi necessária. O MCP tem
`HostConfig.Memory=0`, `NanoCpus=0`, rootfs RW; o agente conserva limite de
5 GiB e rootfs RO. Esses valores descrevem a configuração atual, não uma
recomendação de alteração.

Janela limitada de `2026-11-15T21:15:09.471885Z` a
`2026-11-15T21:15:41.499184Z` (32,027 s), call
`tool_jeELp0fNF2LB901LuFegQLeZ`: zero eventos/tentativas Deep Research, zero
bytes novos no audit (612.535.230 bytes antes/depois), com amostra máxima de
1 MiB do fim. O agente variou de 1,848 para 1,825 GiB, 222 para 220 PIDs;
reconciliador 12,63 para 12,88 MiB; Deep Research global 191,1 MiB e da
Location 137,2 MiB, todos OOM=false. Isso não prova a causa do OOM nem
contenção sob falha persistente.

O bootcheck não foi executado porque o launcher exige os arquivos privados do
deployment e Python/systemd host; nenhum restart foi feito com a sessão ativa.
P3/P4/P5 do incidente permanecem parciais nos seus próprios critérios.

### 12.5. Próximas ações mínimas e procedimentos host-dependent

**Sequência histórica da sessão de qualificação.** Para a próxima execução,
seguir Q1–Q6 de §13. Em particular, o item 2 abaixo não é mais um gate de
rollback, e as causas sugeridas nos itens 4–5 ainda precisam de diagnóstico.

1. **Bootcheck, sem interromper esta sessão:** no host, executar o launcher
   instalado, que valida versão/health e exige `ready` em todos os ativados:

   ```sh
   /usr/bin/python3 /home/bill/.local/share/positronic/docker-candidate/real-93f40474252a/positronic-docker-launch.py \
     --deployment /home/bill/.local/share/positronic/docker-candidate/real-93f40474252a bootcheck
   ```

2. **Controller/rollback:** obter `CONFIG` de
   `POSITRONIC_UPDATE_CONTROLLER_CONFIG` em
   `systemctl --user cat positronic-update-controller.service`, então executar
   somente a inspeção do runbook P6:

   ```sh
   jq '{ledgerDirectory,barrierDirectory,snapshotDirectory,composeFile,projectDirectory,docker,socket,target,targetUnit,controllerUnit,services,releaseServices,restoreTargets}' "$CONFIG"
   systemctl --user status positronic-update-controller.service positronic-docker.service --no-pager
   ```

   Correlacionar ledger/intents/barreira/snapshot com a imagem ativa. Para
   fechar V1 é indispensável um snapshot/inventário compatível e uma imagem
   anterior íntegra realmente retida; `93f40474…` está ausente. Não iniciar o
   controller com inventário divergente nem usar o backup histórico como prova.
   Somente depois dessa reconciliação utilizar o fluxo host-owned e o mesmo
   request ID de qualquer pedido existente.

3. **Restart controlado:** somente após encerrar esta sessão/TUI e confirmar
   `leases.lock` livre, executar no host
   `systemctl --user restart positronic-docker.service`, repetir o bootcheck do
   item 1, conferir imagem/Engine/health/seis MCPs e abrir nova TUI com
   `positronic`. Se houver pedido/barreira ativa, seguir o runbook P6 em vez de
   restart genérico. Não é uma ação a executar durante esta sessão.

4. **Maintenance:** reconciliar pela interface suportada a autorização efetiva
   de `maintenance submit` para `percival-notes-mcp/canonical`. Se a intenção for
   retomada depois da correção, conservar `buildRequestId=d9ef336c…` e consultar
   o pedido original antes de qualquer chamada; não criar outro build para
   investigar a recusa. Não alterar policy apenas para produzir aceite.

5. **V2:** diagnosticar a configuração de provider/modelo da Location global e
   o `provider-step-failed` persistido. Não repetir a admissão atual nem emitir
   wake. Somente uma nova execução deliberada, após corrigir a causa, poderá
   comprovar tools V2 com novos IDs persistidos e prazo limitado.

A qualificação operacional **não está encerrada**. OOM, DR-BATCH-01, sessões
históricas, P0/P3/P4/P5/P5.1/P6 do incidente e F5/F6 gerais permanecem nos
seus próprios critérios.

## 13. Revisão dos achados e sequência de fechamento — 2026-11-15

### 13.1. Decisão do owner: imagem atual como base viável

Bill informou que as imagens testadas antes da atual estavam defeituosas e que
a atual é a única imagem viável disponível. Determinou que o plano fosse
atualizado sem preocupação com rollback para essas versões. A base operacional
deste fechamento é, portanto, `0.1.0-dev.87e97929d4c1`, digest
`sha256:3f52aeb02c362c472b8ecf63ec02d158ea834efb2e7013f02e5e7f1400ec168e`,
no Engine `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, conforme §12.

**Consequência para o aceite local:** recuperar, reconstruir, reter ou testar
`93f40474…` ou outra imagem anterior defeituosa não é mais pré-requisito de
V1–V3. A ausência de rollback anterior fica registrada como limitação aceita,
sem pendência impeditiva neste plano. Não procurar outra release antiga apenas
para satisfazer o gate retirado. Preservar a imagem atual, seus artefatos e a
configuração vigente como base para reinicialização e diagnóstico.

Isso não declara o controller/snapshot reconciliado, nem rollback testado.
Qualificação de promoção/rollback pelo controller permanece no plano P6, fora
deste fechamento local. Seus controles continuam obrigatórios quando esse
fluxo for utilizado; a decisão não autoriza contorná-los. Pedido/barreira
existente ou divergência que afete a segurança de um restart deve ser
reconciliado pelo procedimento suportado antes dessa operação.

Esta revisão e seu commit são documentais. As etapas abaixo descrevem o
trabalho restante; nenhum teste, restart, implantação ou mudança de policy foi
executado nesta revisão.

### 13.2. Achados aceitos e limites corrigidos

| Achado de §12 | Interpretação e efeito no plano |
| --- | --- |
| Policy utilizável e loaded=persisted; skill fonte/asset/instalada iguais | Provas de V1 satisfeitas. Não repetir entrega one-shot nem upgrade da skill inalterada |
| Docker direto completo e scan Notes terminal com scan/SBOM | Provas operacionais reutilizáveis de V2; o build direto não substitui build gerenciado. As fixtures D5 não foram executadas e suas lacunas precisam de mapeamento em Q4 |
| `maintenance submit` retornou `policy-denied` | Causa esclarecida em §13.4: omissão de `--directory`, com cwd diferente de `agentRoot`. Nova intenção com diretório correto concluiu o build; Q2 fechado sem mudança de grants/policy |
| `image_job` recebeu job ID de uma operação criada pela CLI | Uso incompatível com o contrato da tool: ela procura um `requestId` no histórico de chamadas runtime da sessão. `request-not-found` não invalida o scan; a consulta pela CLI ao job correto permanece válida |
| Harness V2 chegou a `step.started` e depois `step.failed`, erro inicialmente desconhecido | §13.4 identificou HTTP 410 `ModelDeprecated`: catálogo/resolver selecionaram `opencode/crouton-alpha-free` apesar de `status=deprecated`. Defeito confirmado; entrega/execução de tools continua sem prova funcional |
| Deep Research direto, cinco tools e seis MCPs ready | Aquisição e prontidão observadas. Reusar conformance funcional da mesma imagem; não repetir chamada paga apenas por aceite |
| Janela de 32,027 s sem eventos novos ou aumento de memória observado | Evidência limitada ao intervalo saudável. Não prova contenção sob falha persistente nem causa do OOM |
| Controller/snapshot inacessíveis no OCI | Limite real daquela sessão. Ler no host apenas o necessário à identidade, barreira e reinicialização; qualificação de rollback foi retirada deste plano |

Referências de implementação para o diagnóstico de §13.4:
`packages/positronic-mcp-docker/src/maintenance.ts` (admissão de build),
`packages/opencode/src/positronic/runtime/{contracts,access}.ts` (identidades e
histórico de pedidos) e `positronic/scripts/positronic-docker-session-proof.py`
(limites da observação de provider).

### 13.3. Etapas restantes Q1–Q6

Ordem prática atual: Q1–Q3 concluídos; Q4 completa as lacunas de integração;
Q5 verifica restart da release final em janela coordenada e a nova TUI; Q6
consolida o resultado.
Cada bloqueio conserva causa e próximo passo concretos. Não repetir suites,
builds ou efeitos cujo resultado continue válido. Uma necessidade de correção
de código deve ser delimitada pelo diagnóstico, com checks do delta e os
contratos de catálogo/proveniência do repositório.

#### Q1 — Confirmar baseline no host e bootcheck (V1/V3)

- [x] Ler unit/drop-ins e Compose efetivos no host, selecionando campos sem
  secrets; conferir endpoint/Engine, imagem atual de servidor/reconciliador,
  launcher e binds de HOME/projetos/ponte. Correlacionar os artefatos V0 da
  candidata atual com o build record externo, cujo hash não foi recalculado
  pelo OCI em §12.1. Não reconstruir a release apenas para essa conferência.
- [x] Executar o bootcheck de leitura pelo comando de §12.5 item 1 e registrar
  a versão e os seis MCPs habilitados. A saída JSON foi retornada sem erro;
  falha exige diagnóstico do componente indicado, sem repetir corte ou assumir
  falha da imagem inteira.
- [x] Preservar referência ao digest atual e às configurações/artefatos para
  reinicializar a mesma release. Conferir pedido/barreira e ownership antes de
  planejar Q5; não exigir snapshot de uma release anterior defeituosa.

**Conclusão:** Q1/V1 concluído para a candidata instalada: bootcheck, unit,
Compose, Engine, imagem, build record e referências de configuração foram
correlacionados. A configuração host-owned do controller foi alinhada com a
Compose atual e o controller permanece `inactive` por desenho, pronto para ser
acionado sob demanda. O executor em `real-c97b2ffa6d3a` é a ponte host
compartilhada e continua sendo referenciada pela Compose atual. O restart
controlado subsequente liberou leases antigas e o servidor readquiriu seis
leases MCP atuais. O restart valida a base instalada, mas não conclui Q5 para
a candidata corrigida de Q3.c. Rollback para imagens anteriores defeituosas
permanece dispensado.

#### Q2 — Diagnosticar e concluir build gerenciado (V2)

- [x] Correlacionar a recusa ao request original completo
  `d9ef336c8ecfbf8447264785c063ea517fa7edf4593cfb2d85bc4b06cdaebe35` e à
  origem de §12.3, usando recibos/interfaces e logs sanitizados disponíveis.
  `job-not-found` isolado não autoriza repetir efeito incerto.
- [x] Comparar os argumentos originais, especialmente `--directory` ou cwd
  efetivo da CLI, com projeto/recipe/`agentRoot`, `buildAvailable` e grants
  anunciados. Determinar a verificação concreta que recusou a admissão antes
  de propor mudança de policy. Não trocar projeto para escapar da recusa.
- [x] Corrigir somente a causa demonstrada pelo caminho suportado. Após
  estabelecer se houve admissão, definir retry com payload idêntico ou nova
  intenção se o payload precisar mudar; preservar a relação entre IDs e não
  reutilizar um ID com conteúdo conflitante. Uma nova decisão de grant/recipe
  só é necessária se houver expansão real do escopo autorizado.
- [x] Executar um build gerenciado elegível e acompanhar seu job até estado
  terminal, conferindo imagem, scan, SBOM e provenance. Manter separado do
  scan-only concluído de §12.3, sem autorizar ou promover imagens por teste.

**Conclusão:** Q2 concluído em 2026-11-15, conforme §13.4: argumento
`--directory` corrigido, novo request ID relacionado ao pedido recusado, build
gerenciado real concluído, com origem, IDs e recibo verificáveis. A recusa
isolada não satisfaria este critério.

#### Q3 — Diagnosticar runner V2 e provar tools (V2)

- [x] Inspecionar eventos e erro completo sanitizado da sessão
  `ses_d59b2944dd3af3edb789badec3369eb4ea`, mensagem
  `msg_d59b2944dd3af3edb789badec3369eb4ea` e assistant message de §12.3.
  Correlacionar com logs da release, Location global, agente/modelo e resolução
  de provider. Não reenviar prompt histórico nem emitir wake para diagnóstico.
- [x] Distinguir resolução/configuração, credenciais por referência,
  adaptação do request/tools, transporte e erro de execução conforme as
  evidências. `provider-step-failed` genérico não determina sozinho a causa.
- [x] **Q3.a — Corrigir elegibilidade:** excluir modelos deprecated da seleção
  automática e do default efetivo; rejeitar seleção explícita indisponível com
  erro claro, sem trocar silenciosamente a escolha da sessão. Detalhes em §13.5.
- [x] **Q3.b — Validar o delta:** testar catálogo/resolver reais para seleção
  automática, default deprecated, seleção explícita e ausência de elegíveis;
  rodar checks de pacote e procedência aplicáveis, conforme §6 e §13.5.
- [x] **Q3.c — Preparar e instalar candidata corrigida:** build OCI versionado,
  fontes commitadas, output exclusivo e identidade verificável. Preservar a
  base `87e97929d4c1`; aplicar a nova release em janela coordenada pelo caminho
  suportado, sem restaurar imagens anteriores defeituosas. Conferir o delta
  de identidade/saúde/Engine de Q1 após a instalação, conforme §13.5.
- [x] **Q3.d — Provar tools V2:** na release corrigida, executar uma única
  sessão nova pelo harness, com IDs persistidos antes dos POSTs, prazo limitado
  e sem repetição de efeito incerto. Observar resposta e leitura inofensiva de
  Notes, além da evidência do catálogo materializado/enviado e das exclusões
  efetivas por perfil/Location. Não reenviar as duas sessões V2 falhas.

**Critério de conclusão:** correção de elegibilidade validada e runner V2 com
tools oferecidas/utilizadas na candidata instalada. Catálogo legado e testes
de provider determinístico continuam válidos nos seus escopos, sem substituir
esta prova operacional.

**Conclusão atualizada:** Q3 concluído conforme §13.6. A seleção automática,
default e seleção explícita foram corrigidos/testados; a candidata limpa foi
instalada pelo controller e uma sessão V2 usou Notes com sucesso. As falhas e
rollbacks de requests anteriores são preservados como diagnóstico, sem novos
retries desses IDs.

#### Q4 — Completar integração e contenção de retries (V2/V3)

- [x] Mapear as verificações das fixtures oficiais D5 contra §12.3, separando
  o que já está comprovado das lacunas de systemd, Engine alternativo,
  aquisição/recovery e falha persistente. Executar no host somente os cenários
  restantes, em deployment/recursos exclusivos, com a candidata correta.
- [x] Comprovar seleção consistente de Engine e recusa segura de divergência,
  ownership/cleanup e limite de tentativas sob falha MCP controlada em fixture
  isolada. Leituras/status/eventos não devem provocar novas aquisições. Não
  induzir falha no Deep Research operacional para reproduzir tempestade.
- [x] Registrar intervalo, tentativas, eventos e recursos; remover apenas os
  recursos exclusivos criados e identificados. Não repetir o scan Notes nem
  chamadas pagas. Se um cenário equivalente substituir fixture oficial,
  explicitar a cobertura e o resultado, sem declarar execução do script.

**Conclusão — 2026-11-16.** Build limpo em clone temporário no commit
`bd0fc500bba673b81e7a6c3ae2f9fec691523078`, release
`0.1.0-dev.bd0fc500bba6`, imagem
`sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`,
build record `sha256:8d86a5bccdb036338567dd9a2c26c7c0b7539cf843ba1c3cb76ed862e05d2a08`.
O preflight D5 passou no Engine
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`.
`docker-access-fixture.py` passou build/run/inspect/logs/exec, Buildx, Compose,
stdin, rede, binds, recreate e recusa de divergência. A fixture oficial
`docker-deployment-fixture.py --mcp` passou unit transitória systemd, health,
TUI `/mcp-navigator`, handshake, aquisição, Global→Local, SIGKILL/restart e
recreate com ownership novo no mesmo Engine.

O `list-error` permaneceu `degraded / connection-failed` por 51 s. Dez leituras
somente de status/inventário observaram quatro eventos `create`: a reconexão
explícita e no máximo três retries automáticos. O reconciliador agora limita
cada par MCP/Location a três retries automáticos até status `ready`. A fixture
restaurou o servidor sintético; unit, containers, rede e imagem exclusivos foram
removidos e a verificação posterior não encontrou `positronic-p2-*`. Nenhuma
falha foi induzida no Deep Research ativo; não houve scan Notes, provider pago,
restart ou instalação da candidata Q4.

As fixtures inicialmente revelaram `FROM sha256:<image-id>` inválido no Buildx
e ausência de canal TLS/placement no teste de attach. Foram corrigidas com tag
temporária verificada pelo digest e chaves/certificados efêmeros privados; as
execuções finais passaram. A candidata Q4 não foi instalada: o servidor
operacional permaneceu healthy no digest Q3 `sha256:baf11249…`, Engine idêntico,
service `active/exited`, `Result=success`. Causa do OOM permanece no incidente.

#### Q5 — Restart controlado da release final qualificada (V3)

- [x] Coordenar uma janela no host: verificar sessões/drains legados e V2,
  jobs, leases, pedidos/barreira e recursos afetados. Fechar a TUI solicitante
  e confirmar liberação efetiva; fechar a janela por si só não prova drain.
- [x] Sem trabalho afetado nem pedido/barreira pendente, executar
  `systemctl --user restart positronic-docker.service` no host. Havendo estado
  incerto, reconciliá-lo pelo fluxo suportado antes do restart.
- [x] Repetir bootcheck e confirmar o mesmo digest/Engine, serviço saudável,
  seis MCPs ready, identidade/ownership e acesso direto preservados. Abrir nova
  TUI com `positronic`, conferir funcionamento e observar audit/recursos em
  janela delimitada. Em falha, diagnosticar e recuperar a mesma base atual;
  não restaurar automaticamente versões antigas defeituosas.

O digest preservado no restart é o da release Q4 instalada após Q3.c,
registrado abaixo antes da operação. A referência `87e97929d4c1` permanece
como baseline histórico e imagem viável preservada; não exigir que a release
corrigida tenha seu digest.

**Estado:** restart, verificações operacionais e conferência visual concluídos;
Q5 concluída conforme evidências abaixo.

**Q5 — execução no host, 2026-11-16.** Após Q4, por instrução de Bill, a
imagem qualificada `sha256:50e78aa50b3591f826ff67d2d35a7270cf95f495f0a64efb96d396dd8ba6d09f`
(`0.1.0-dev.bd0fc500bba6`, build record
`sha256:8d86a5bccdb036338567dd9a2c26c7c0b7539cf843ba1c3cb76ed862e05d2a08`)
foi selecionada para servidor, reconciliador e TUI; arquivos host anteriores
foram preservados em cópias `before-q4-q4-promotion-20261116`. A promoção
incluiu um restart anterior à verificação coordenada; ele não constitui a
prova de janela Q5. A afirmação de Q4 sobre a candidata não instalada descreve
o estado no fechamento daquela etapa.

Após a TUI de diagnóstico ser fechada, `/session/status` e
`/api/session/active` retornaram vazios e o inbox V2 tinha zero entradas não
promovidas. O ledger do controller continha apenas estados terminais, sem
`barrier.json` nem locks ativos de barreira/controller. Os 12 MCPs anteriores
pertenciam ao mesmo owner em duas Locations, HOME global e projeto; não foram
tratados como órfãos. O label `com.docker.compose.image` apontava para
`sha256:cf3a0cdd…`, cujo significado não foi determinado; a imagem efetiva
e a seleção Compose correspondiam à Q4. A configuração do controller ainda
referencia a candidata Q3 e não representa uma promoção Q4 pelo controller.

O restart coordenado terminou com `active/exited`, `Result=success`; bootcheck
reportou a versão Q4 e seis MCPs ready. O Engine permaneceu
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, inclusive via Docker direto no servidor;
servidor e reconciliador executam o digest Q4, servidor healthy e sem OOM.
Os seis MCPs globais recuperados têm o mesmo owner novo e o ID do servidor
atual; as instâncias anteriores não apareceram em execução após o restart.
Naquele momento, validação interativa da nova TUI e observação delimitada de
audit/recursos permaneciam pendentes.

**Q5 — validação pós-restart pelo agente, relatada por Bill.** Sessão
`ses_e1b981030ffeLHJLk7iU1Tabnb`, janela informada
`2026-11-16T12:50:12Z–12:58:00Z`, Location do projeto. O agente reportou
cliente, servidor e reconciliador na release Q4, mesmo digest e Engine,
chamadas shell de leitura concluídas e resposta produzida pela nova TUI.
O inventário confirmou seis servidores ativados; a prontidão via bootcheck
foi comprovada no host, não inferida apenas de `activated=true`.

Conforme o relatório, três snapshots em observação de 60 s mostraram servidor
healthy, `RestartCount=0` e `OOMKilled=false` para servidor/reconciliador;
memória do servidor entre 1,86 e 1,89 GiB de 5 GiB, reconciliador entre 12 e
13 MiB de 256 MiB. Eventos observados foram healthchecks com exit 0, sem
die/restart/OOM nem erros novos nos logs consultados. A tabela compartilhada
detalha apenas S1; os resultados de S2/S3 são reportados no resumo do agente.
Os 12 containers MCP correspondem às Locations global e projeto, mesmo owner
e instance, sem novos containers no intervalo. O intervalo saudável não
determina a causa do OOM nem substitui a fixture de falha Q4.

HTTP host-only e systemd estavam inacessíveis naquela sessão; verificações
host anteriores permanecem válidas em seus escopos. A divergência do label
Compose permanece documentada, sem falha operacional demonstrada. Não há
evidência nova que exija alteração de código, imagem ou repetição dos testes.
Bill confirmou que a conferência visual passou: navegação, renderização,
envio do prompt e exibição da resposta funcionaram na TUI nova. **Q5
concluída.** Q5 foi encerrada conforme as evidências acima; Q6 consolida o
aceite local abaixo.

#### Q6 — Consolidar o aceite local

- [x] Conferir Q1–Q5 e atualizar V1–V3 com evidência, limites e referências aos
  resultados existentes. Item retirado por decisão do owner não conta como
  teste executado. Atualizar o plano do incidente somente no recorte satisfeito.
- [x] Encerrar este plano quando os critérios revistos estiverem comprovados,
  sem exigir imagens anteriores, qualificação geral do controller ou outro
  ciclo de instalação apenas por aceite. A substituição necessária para corrigir
  Q3 é prevista em Q3.c. Bloqueio em Q1–Q5 mantém aberto o item correspondente.
- [x] Preservar investigação causal de OOM/DR-BATCH-01, reconciliação de sessões
  históricas, limpeza P5.1 e fases F5/F6 nos respectivos planos. Não adicionar
  esses escopos como novos gates deste fechamento Docker first.

**Fechamento local — 2026-11-16.** Q1–Q5 foram conferidos contra os registros
operacionais deste plano. V1 está satisfeito no escopo revisto, sem exigir
rollback de releases antigas defeituosas; V2 foi satisfeito por Q2–Q4; V3 foi
satisfeito por Q1, Q4 e Q5, incluindo readiness, restart na mesma identidade,
observação delimitada e conferência visual da TUI por Bill. Q1–Q5 permanecem
com seus limites explícitos: o label Compose `sha256:cf3a0cdd…` segue sem
explicação, e a janela saudável não demonstra causa do OOM. A imagem Q4 e o
Engine identificados em Q4/Q5 são a base aceita localmente.

**Plano encerrado para o escopo Docker first local**; isto não encerra P5/P5.1/P6
do plano de incidente, não qualifica genericamente o controller/rollback e não
fecha F5.0/F6.0. Investigação causal do OOM/DR-BATCH-01, reconciliação de
sessões históricas e limpeza de imagens permanecem nos respectivos planos.
Não foram executados novos testes, build, scan, restart ou alteração de runtime
em Q6; a consolidação é documental e reutiliza as evidências Q1–Q5.

### 13.4. Execução Q1–Q3 — 2026-11-15, 21:53–22:22 UTC

Sessão de diagnóstico: `ses_e1f06b895ffeTvn20I7zuITsG2`, runtime legado,
`/home/bill/Projects/alternative-positronic`. Plano verificado em
`938b20bc16decd86fabe1a15ad3d9be6068c86c6`; imagem operacional continuou
`0.1.0-dev.87e97929d4c1`,
`sha256:3f52aeb02c362c472b8ecf63ec02d158ea834efb2e7013f02e5e7f1400ec168e`,
Engine ID `3ff6ad9a-7b61-4001-847a-8bffd1742cc7`. Evidência sanitizada e IDs
estão em
`/home/bill/.positronic/runtime/tmp/opencode/positronic-q1-q3-938b20bc16/`;
nenhum prompt/resposta privada ou segredo foi copiado ao plano.

#### Fechamento Q1 — verificação no host

Verificação somente de leitura executada após o bootcheck. `docker info`
confirmou Engine `omarchy-main`, ID
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, versão `29.9.2`. O servidor
`positronic-agent-server-1` está `healthy`, `OOMKilled=false`, usando a imagem
`sha256:3f52aeb02c362c472b8ecf63ec02d158ea834efb2e7013f02e5e7f1400ec168e`;
`positronic-mcp-reconciler-1` e a TUI também usam esse digest. O digest e a
versão correspondem a `deployment.json`; `compose.json` fixa o mesmo digest,
Engine ID e socket. Os seis MCPs esperados estão presentes no deployment.

A unit `positronic-docker.service` não tem drop-ins e usa esse Compose; seu
último `ExecStart` e `ExecStartPost` terminaram com status 0, e o serviço está
`active (exited)`. `positronic-docker-executor.service` está ativo, com três
drop-ins de VCS, autoridade de policy e deployment. O build record tem hash
`sha256:1d5c2a7dcf2edce42660f419f7284e664e85cedc6fc0529731f8caa9bd1c70ad`, igual
ao `buildRecord` da seleção da release; registra commit
`87e97929d4c16b4b886de6ffde02a06533efc273`, tree
`5384b7f9de1001e88381e0db04751d3512a6b79529e9b8ffacb65cdb90601962`, tag
`positronic:dev-87e97929d4c1` e build limpo `linux/amd64`.

O controller de update está `inactive (dead)` e não há processo seu. A unit
apontava para configuração da Compose em `real-fa4c69797ff0`; o executor e seus
drop-ins apontam para `real-c97b2ffa6d3a`, que é a ponte host compartilhada
montada pela Compose ativa. Não foi encontrado lock ativo em `barrier.lock`,
`leases.lock` ou no lock do controller. Na atualização seguinte, a configuração
host-owned foi corrigida e o controller validou a Compose atual. O restart e a
readquisição de leases estão registrados abaixo; o controller não foi iniciado
continuamente, pois sua ativação é sob demanda.

#### Correção do controller e renovação de leases — 2026-11-15

A configuração ativa da unit do controller ficava em
`real-fa4c69797ff0/update-controller/host.json`; a instalação/helper nessa raiz
é o control plane host-owned e não precisa residir junto da imagem do agente.
A configuração antiga apontava para `real-fa4c69797ff0/compose.json`, embora a
unit `positronic-docker.service` e a candidata ativa usem
`real-93f40474252a/compose.json`. O executor em `real-c97b2ffa6d3a` permaneceu
intocado porque é a ponte compartilhada que o Compose atual monta.

Foi gerada uma configuração validada contra a deployment ativa: candidate e
fontes de release em `real-93f40474252a/evidence`, Compose e projeto nessa raiz,
inventário da unit atual, chave pública/ledger host-owned preservados e novo
diretório privado de snapshot. `update-previous-main.ts` capturou a configuração
efetiva e a imagem saudável `sha256:3f52aeb02c362c472b8ecf63ec02d158ea834efb2e7013f02e5e7f1400ec168e`
sob a referência `positronic-update-retained/docker-first:87e97929d4c1`. O
snapshot produziu release `sha256:f01fea93940997fb1cd2ab5612ad7575934ba6117ab833ed16b0014cc6ee60b9`
e config `sha256:8fd8ff3bda464b637eef86da5b6fe8e3dfa70fab37b84bc7c80e768dd6f005b4`.
A nova configuração substituiu atomicamente a antiga; a anterior foi preservada
em `host.json.before-docker-first-20261115`. O helper instalado passou
`--check-config` com o caminho definitivo.

Antes do restart, a API `/session/status` retornou `{}` e não havia lock ativo
da barreira/controller. `systemctl --user restart positronic-docker.service`
terminou com sucesso. O bootcheck retornou a mesma versão
`0.1.0-dev.87e97929d4c1` e os seis MCPs habilitados; o Engine continuou
`3ff6ad9a-7b61-4001-847a-8bffd1742cc7`, servidor `healthy`, sem OOM. O processo
`opencode serve` anterior (`929609`) encerrou e o novo processo (`1621088`)
adquiriu seis leases MCP novos; os doze locks antigos deixaram de existir.

**Resolução:** a configuração apontada pela unit agora corresponde à Compose
ativa. `inactive (dead)` é o estado normal do controller independente até um
pedido autorizado acioná-lo. A reinicialização liberou e readquiriu leases na
release atual; ela não substitui Q5 após a instalação da candidata de Q3.c nem
inclui uma nova TUI manual. Nenhum restart contínuo do controller, alteração
de policy ou mudança no executor foi feito.

#### Atualização Q1 — bootcheck no host

Após a sessão acima, Bill executou no host o comando de bootcheck de §12.5
item 1, para o deployment `real-93f40474252a`. O launcher retornou:

```json
{"version":"0.1.0-dev.87e97929d4c1","enabledMcpServers":["agentmail","khan-calendar","deep-research","notes","weather","osm"]}
```

A saída veio sem mensagem de erro e reporta a mesma versão candidata mais os
seis MCPs esperados. O código de saída não foi informado separadamente. Isso
fecha o subitem de bootcheck; não comprova por si só saúde detalhada, identidade
Engine/digest, units/drop-ins, Compose efetivo nem build record externo. Q1
continua parcial até essas verificações restantes. Nenhum restart, corte ou
rollback foi relatado.

#### Q1 — Baseline atual e limite host-only

- O preflight novo confirmou Docker `29.9.2`, API `1.56`, Engine
  `omarchy-main`/`3ff6ad9a…`, imagem e versão de referência exatas. Servidor CID
  `f1195d4e9f16b1e23ea63ed1e663913e4e8c99b58bf00fdd0d482f8ba3667820` está
  `healthy`, `OOMKilled=false`; reconciliador
  `b70d463102e4d4ffd76808598f139d36bf65f497a89d0fde69734ea9620e1e89` está
  `running`, `OOMKilled=false`, ambos na imagem candidata.
- `/opt/positronic/build.json` continua com SHA-256
  `56bb96ee01f00bd92d26778d280c2cc99b06be650cbbf06536efe3dd33db8a91` e o
  binário instalado com SHA-256
  `960d8a879e4fc99ab7c558b8b65670a584405e90e0e7731e9fb1d50f6201cc2b`.
  Os seis MCPs retornaram `connected` pela API; isso não substitui o bootcheck.
- `docker inspect` identificou o Compose host por label em
  `/home/bill/.local/share/positronic/docker-candidate/real-93f40474252a/compose.json`.
  O arquivo, o launcher host, `/usr/bin/python3` e `/usr/bin/systemctl` não
  existem nesta sessão; não foram criados mounts. O `leases.lock` existe e a
  sessão chamadora aparece `busy`; não se executou bootcheck, restart ou corte.
- **Q1 parcial.** A identidade da imagem está confirmada; unit/drop-ins, conteúdo
  do Compose, build record externo e bootcheck dependem do host. Ação concreta
  pendente: no host, executar o launcher de §12.5 item 1 com o deployment
  `real-93f40474252a` e registrar exit code, versão, saúde e seis MCPs.

#### Q2 — Causa da recusa e build gerenciado

A chamada anterior `tool_mRajntEVumFscIRBg3CmLZDX` executou:

```sh
positronic mcp maintenance submit --project percival-notes-mcp --recipe canonical \
  --session ses_e1f06b895ffeTvn20I7zuITsG2 \
  --request-id d9ef336c8ecfbf8447264785c063ea517fa7edf4593cfb2d85bc4b06cdaebe35
```

O `workdir` era `/home/bill/Projects/alternative-positronic`; o argumento
`--directory` foi omitido e a CLI o define como `process.cwd()`. Assim,
`input.directory` não era o `agentRoot`
`/home/bill/Projects/percival-notes-mcp`. Na revisão instalada, a receita só é
selecionada quando projeto, recipe e `agentRoot === input.directory` coincidem
(`packages/positronic-mcp-docker/src/maintenance.ts`, `admit`, linhas 649–652).
Falha nessa validação retorna `policy-denied` antes de inserir/persistir o job
(linhas 653–672). Logo, a recusa foi causada pelo argumento/cwd, não por falta
de grant. O executor anunciou `buildAvailable=true`, `managedSubmit=allow`,
associação `notes` verificada e recipe hash
`32bd91e8c9a521d96eb586b491ed0e8238c9567dbba0956c9f552a0f0d8eb5c5`; a policy
loaded/persisted segue em `09845563b49a68d7b3465c4fad7283da3b9e7b0cc971b9f86a4de8aef3536d2d`.
O histórico da chamada mostra `policy-denied`; logs separados do executor não
estavam expostos. `job-not-found` isolado e `runtime_capabilities.requests=[]`
não foram usados como prova global; a validação anterior à persistência explica
por que este payload não gerou job.

Com a relação ao request anterior registrada, foi criada uma intenção distinta
e persistida antes da submissão: request
`a320bd538e35d9ec5996e079382d96efd7665b107c21bf99daec1d90b1634461`, projeto
`percival-notes-mcp`, recipe `canonical`, origem da sessão atual
`ses_e1f06b895ffeTvn20I7zuITsG2`, `--directory` e cwd
`/home/bill/Projects/percival-notes-mcp`. O job
`c65ff1cead583b8ae2cd960b94fb657c994500e3f53765372efa293df6205eb2` terminou
`succeeded`/`complete` em `2026-11-15T22:05:54.446Z`, sem retry:

```sh
positronic mcp maintenance submit --project percival-notes-mcp --recipe canonical \
  --session ses_e1f06b895ffeTvn20I7zuITsG2 \
  --request-id a320bd538e35d9ec5996e079382d96efd7665b107c21bf99daec1d90b1634461 \
  --directory /home/bill/Projects/percival-notes-mcp
```

| Evidência | Resultado |
| --- | --- |
| Commit / dirty | `db40fbd5fa5913b5a62f2302a1c1a87a79d1099f`, `dirty=false` |
| Contexto | `b1552612534a9d1ee8c5a35977080ca31d7cfba5b69e8a6c339cb34671d3f605` |
| Imagem / config / manifest | image ID e manifest digest `sha256:09a6942d23de87e9f66f3dbee30901154a7cdab705df813de0100047fb169aa6`; config digest `sha256:a8e957db24c39a1c190ad0c669cda809148b89f6bcd5247e8c0d0a62258c0997` |
| Engine | SHA-256 `57ae74da2442b4382413e691d56abf49617d4e6eb1e5fac298b973fbd263c43f` |
| Scan | Trivy `0.76.1`, scanner SHA-256 `6062abc5deec36ab9b39707b24be97876c337c02ea94d383452712d82969f5b5`; gate HIGH/CRITICAL, zero findings; scan SHA-256 `1412d9210bd3ea4507f6c9a46d3c02e90c7d41bd737c5edaf65f030568aab0ae` |
| SBOM | SHA-256 `0c0038d43627ec27893a90fc9bb06bfb81291d2d7a57543b1943a140469d6e9c` |

A imagem final não foi autorizada nem promovida. **Q2 concluído.** A causa foi
argumento incorreto `--directory` por cwd; não há evidência de defeito no
pipeline de build nem necessidade de mudar grants/policy.

#### Q3 — Causa da falha V2 e nova prova

Os eventos persistidos da sessão anterior `ses_d59b2944dd3af3edb789badec3369eb4ea`
e mensagem `msg_d59b2944dd3af3edb789badec3369eb4ea` mostram agente `build`,
modelo `opencode/crouton-alpha-free`, seguido de HTTP 410 com
`ModelDeprecated: Model crouton-alpha-free has been deprecated`. A API do
provider respondeu explicitamente; isso demonstra resolução de modelo incorreta
e resposta do provider, não falha de credencial nem transporte. Nenhuma tool foi
chamada.

Antes da única nova sessão, a Location global não tinha `model` explícito no
config V2 `runtime/config/opencode/opencode.jsonc` nem na sessão. O histórico
legado está em `runtime/state/opencode/model.json` (não em
`runtime/state/model.json`) e seus modelos recentes não incluem Crouton; ele não
é a fonte do catálogo V2. A rota legada `/provider` anunciava `big-pickle`, mas
também não é o catálogo usado pelo V2. As rotas V2 `/api/provider` e `/api/model`
mostraram dois providers (`minimax`, `opencode`) e 59 modelos; o catálogo marca
`opencode/crouton-alpha-free` como `status=deprecated` e `enabled=true`, API AISDK
OpenAI e toolcall=true, embora o endpoint upstream o rejeite. O model
`minimax/MiniMax-M3.1-Flash` aparece com `status=active`, enabled e toolcall.

A causa da seleção está demonstrada na implementação da mesma release:
`packages/core/src/catalog.ts` filtra provider disponível e `model.enabled`, mas
não exclui `status=deprecated`; `Catalog.model.default()` aceita default
deprecated quando enabled. `packages/core/src/session/runner/model.ts`
`SessionRunnerModel.resolve()` escolhe o primeiro model suportado sem rejeitar
esse status. Sem model configurado, os modelos mais recentes `native` não são
suportados por esse runner e o model AISDK mais recente elegível pela lógica
atual é `crouton-alpha-free`. O schema V2 expõe status em
`packages/schema/src/model.ts`, mas essa informação não é aplicada na seleção.
Isso explica a divergência com o endpoint legado e o HTTP 410: o catálogo mantém
o model deprecated enabled e o resolver ignora seu status. Não há evidência de
problema de credencial/transporte. A intenção da nova prova registrou uma leitura
inofensiva `notes_notes_get_status`, sem persistir o texto do prompt. O harness
versionado (`positronic-docker-session-proof.py`, SHA-256
`8246e5d0088a50eb1f2a58698a9c30f3eff50c06e4a47d4b32d884c2812d2a27`) escreveu
IDs antes dos POSTs e executou **uma única vez**, com deadline 120 s:

| Identidade | Resultado |
| --- | --- |
| Sessão / mensagem | `ses_d5119140cf207be18fda1cee705cff1225` / `msg_d5119140cf207be18fda1cee705cff1225` |
| Assistant message | `msg_1e14475b3001UV1Q4B9vihq93b` |
| Eventos | prompt admitido e prompted; step iniciou com `opencode/crouton-alpha-free`; step falhou |
| Erro sanitizado | HTTP 410 `ModelDeprecated`, modelo `crouton-alpha-free` deprecated |
| Tools / requests | zero tool calls; zero request IDs de manutenção; nenhum retry ou wake |

O motivo imediato de ambas as falhas V2 está demonstrado: o V2 Catalog informa
`status=deprecated` mas também `enabled=true` para o model; `Catalog.model` e
`SessionRunnerModel` não filtram esse status na seleção/default. O request
chegou ao provider e recebeu HTTP 410, antes de qualquer tool call. Isto é
defeito de elegibilidade/resolução no código da release combinado à entrada de
catálogo ainda habilitada, não correção simples de cwd nem falha demonstrada de
credencial/transporte. O body de toolcall não foi exercitado com um model que
complete um turno, portanto a adaptação de tools continua sem prova funcional.

**Q3 permanece aberto.** Não iniciar outra sessão nesta execução. A correção
mínima é fazer o catálogo/resolver deixar de oferecer models retirados e escolher
um modelo V2 disponível que suporte tools; como alternativa de configuração,
definir explicitamente o default V2 para `minimax/MiniMax-M3.1-Flash`, que consta
no catálogo atual como enabled/toolcall e usa a integração disponível. Nenhuma
configuração ou código foi alterado nesta execução. Depois da correção
autorizada, executar uma única sessão harness para comprovar a chamada de Notes.

Na conclusão daquela sessão de diagnóstico, Q1 ainda dependia do host; Q2 estava
concluído e Q3 diagnosticado, mas sem prova funcional das tools. Não houve alteração de código,
grants/policy, credenciais ou deployment, restart, instalação, commit ou push.
Q4–Q6 não foram executados.

### 13.5. Correção de elegibilidade V2 e candidata seguinte

**Estado:** o plano abaixo foi executado. Q3 está concluído conforme §13.6;
este registro preserva os contratos e a justificativa que orientaram a correção.

**Conclusão da revisão original:** Q2 estava concluído sem alteração de grants/policy ou
código de maintenance. Q3 identificou defeito no código do catálogo/resolver:
`enabled=true` e suporte de API são usados para seleção sem excluir
`status=deprecated`. O HTTP 410 `ModelDeprecated` explica a falha imediata
observada; não há evidência de falha de credencial/transporte como causa dessa
resposta. Outros problemas de adaptação de tools ainda não foram exercitados
com um turno bem-sucedido. Naquela revisão, Q1 e Q4–Q6 ainda estavam pendentes;
Q1 foi posteriormente concluído conforme o registro de fechamento host em §13.4.

**Contrato de Q3.a:** preservar o inventário consultável dos modelos para
diagnóstico, mas impedir que um modelo deprecated seja considerado disponível
para seleção automática ou retornado como default efetivo. O resolver deve
respeitar a mesma elegibilidade e o suporte de API. Seleção explícita de modelo
indisponível deve falhar com erro claro antes de chamar o provider, sem trocar
silenciosamente de modelo/provider. Sem modelo elegível, retornar erro local
de indisponibilidade; não insistir no modelo retirado. Preservar as permissões,
configurações e a ordenação existente entre candidatos elegíveis, sem fixar um
provider/modelo novo no código.

Arquivos de partida: `packages/core/src/catalog.ts` e
`packages/core/src/session/runner/model.ts`. Revisar os consumidores afetados
de disponibilidade/default para manter semântica consistente; não transformar
este delta numa reimplementação do catálogo ou dos adapters. Aplicar o fluxo
de patches auditados e ADR da família apropriada às fontes incorporadas,
regenerando o catálogo conforme as instruções do repositório.

**Checks de Q3.b:** usar os serviços reais e a suíte existente de Core, sem
provider externo pago. Cobrir, no mínimo:

- modelo deprecated mais recente não vence a seleção automática;
- default deprecated não é retornado como default utilizável, inclusive quando
  `enabled=true`; um candidato elegível respeita as regras de fallback existentes;
- seleção explícita deprecated/desabilitada falha antes de request externo,
  sem troca silenciosa, e seleção explícita elegível continua funcionando;
- ausência de elegíveis retorna erro local, sem chamada de provider;
- seleção automática preserva o filtro de API suportada pelo runner.

Executar testes afetados e `bun typecheck` de `packages/core`; outros pacotes,
catálogo/verify e arquitetura entram conforme o delta real (§6). Reutilizar
testes inalterados; não repetir build/scan Notes ou auditoria global.

**Q3.c justifica uma imagem nova:** scripts host ou alterações apenas no
checkout não mudam o catálogo/resolver embarcado em `87e97929d4c1`. Após a
correção e checks, construir pelo `positronic-docker-build.py`, com output
exclusivo, checkout limpo e fontes commitadas para a candidata de aceite.
Registrar commit/tree, manifesto/build record, versão e image ID imutável.
Conferir release e preflight antes de qualquer instalação; preservar a imagem
atual/configuração como base viável. Aplicar pelo procedimento suportado em
janela sem trabalho afetado, com HOME, secrets, MCPs e Engine preservados.
Não iniciar controller com inventário divergente nem criar corte improvisado
para contornar seus controles. O resultado da instalação suportada está em
§13.6; releases históricas anteriores não foram restauradas.

Após a substituição, atualizar a identidade em Q1 e comprovar que a nova imagem
está de fato executando antes de Q3.d. Revalidar somente o que a troca invalidar:
saúde/bootcheck, interfaces afetadas e configuração/policy/MCPs preservadas;
provas inalteradas de maintenance, scan, skill e Docker direto não precisam de
novos efeitos. Q5 comprovará restart da release final.

**Alternativa de configuração tem alcance limitado:**
`minimax/MiniMax-M3.1-Flash` foi anunciado ativo e com tools no catálogo observado
em §13.4 e foi fixado somente para a prova operacional de §13.6. Isso não altera
o default do produto; as regras de seleção automática foram validadas
separadamente nos testes de Q3.b.

**Prova operacional Q3.d:** concluída na release corrigida; modelo/provider,
evento, call ID, resultado e término estão em §13.6. As sessões históricas que
receberam HTTP 410 e os requests terminais rolled-back não foram reenviados.

**Verificação da revisão documental original:** `git diff --check` passou; 17
links locais dos dois planos foram conferidos. A execução posterior e os novos
artefatos estão registrados em §13.6.

### 13.6. Execução Q3 — candidata instalada e prova Notes — 2026-11-15

**Q3.a/b — elegibilidade e checks.** Commit `ba1c2c2aa1`
(`fix(core): exclude deprecated models from V2 selection`) aplica o contrato de
§13.5 e [ADR 0056](../../decisions/0056-v2-model-eligibility.md): o inventário
continua consultável, `available/default` excluem deprecated e uma seleção
explícita indisponível falha antes do provider. Testes focados de Core passaram
(35 testes, 65 assertions) e `bun typecheck` passou. A suíte de
`packages/positronic-mcp-docker` e `bun typecheck` também passaram para a
correção de perfis (1 teste, 8 expectativas); `positronic-fork.py catalog` e
`verify` foram executados com a família MCP/ADR atualizada.

**Defeitos de integração revelados pelo primeiro cutover.** A primeira tool
falhou antes de chegar ao controller porque o Compose de attach não carregava
a autoridade de deployment. Commit `d8a5241a9b` corrige o launcher e os testes
do Engine. A chave privada permaneceu host-owned e o Compose a recebeu somente
em mount read-only. O request `aa2de33c…` chegou ao controller, mas terminou
`rolled-back`: a validação do arquivo Compose bruto rejeitava o serviço `tui`,
que só participa do profile `interactive`. A solicitação seguinte,
`6f3cbfa8…`, também terminou `rolled-back`: o helper host instalado ainda
executava a validação anterior mesmo com o código corrigido na candidata.
O ledger do executor e o controller foram alinhados; o helper atualizado foi
buildado de fonte limpa no commit `326e8b87c3c3`, hash
`sha256:395caff817cd75d2169cc7efca07ff6269cb2d0d156bfd24501accb5285c1c5d`,
instalado atomicamente com backup e validado por `--check-config`.

O defeito de validação perfilada foi corrigido em `9f29cfca8` e catalogado com
ADR 0042/família MCP no commit `326e8b87c`. Serviços extras só são aceitos fora
do inventário ativo quando declaram profiles explícitos e válidos; extras sem
profile continuam sendo recusados. O `docker-launch-engine-test.py` também
revelou que o bootcheck comparava a versão servida com `deployment.json`, ainda
apontando para a imagem base. Commit `b5d219290` faz o launcher obter a versão
do label OCI da imagem `agent-server` selecionada pelo Compose; a regressão com
metadado intencionalmente obsoleto passou.

**Q3.c — candidata e deployment.** Build limpo no commit
`326e8b87c3c34524ad2bd2fbf756d67fca0a1801`, source tree
`3ada7b9c2bbabd611795dd67ecd4992a846210873fdec37eaa10d7160c9f908f`:

| Artefato | Identidade |
| --- | --- |
| Versão | `0.1.0-dev.326e8b87c3c3` |
| Imagem | `sha256:baf11249b9c00e13e7be79c1d0da41f992cbb5c36fe05771783bbc640d7565ad` |
| Build record | `sha256:5b88e2d6520f7dc1eefef4d3c8e0bcd61493d916a7e7d93dd4be350fc5ef9895` |
| Engine | `3ff6ad9a-7b61-4001-847a-8bffd1742cc7` |

A única submissão final foi `17e060bb61122070b8fd744db4bc9c2497bff60520148b30ee90521c4d1015c7`,
request `agent`, estado terminal `succeeded`; não foi reenviada. O service
restart inicialmente encontrou a versão obsoleta em `deployment.json`; após a
correção host do launcher, `positronic-docker.service` ficou `active/exited`,
`Result=success`. A imagem `agent-server` em execução corresponde ao digest
acima, está healthy e o bootcheck retornou os seis MCPs: agentmail,
khan-calendar, deep-research, notes, weather e osm. O request final não usou
as imagens anteriores defeituosas; elas não foram restauradas.

**Q3.d — prova V2.** O harness criou uma sessão nova e fixou
`minimax/MiniMax-M3.1-Flash`, ativo e com suporte a tools no catálogo observado.
Sessão `ses_d526de6d3218c03f0c3b1c695403a4f19f`, mensagem
`msg_d526de6d3218c03f0c3b1c695403a4f19f`, call ID
`chatcmpl-tool-ac8716794695f027`; uma tool Notes retornou
“Percival Notes MCP Server operational. Version: 0.1.5. Root: vault”. A sessão
terminou `idle-after-step`, sem request de deployment, e `/api/session/active`
retornou vazio. Evidência privada:
`/home/bill/.positronic/runtime/tmp/opencode/positronic-q3-v2-notes-326e8b87c3c3.jsonl`.
O bootcheck final repetiu a mesma versão e os mesmos seis MCPs.

**Q3 concluído.** As falhas terminais anteriores e suas causas foram retidas
no ledger; nenhum request incerto foi repetido. O snapshot
`snapshots-q3-v2-final4-20261115` ainda descreve a release anterior e a versão
anterior do launcher. Antes de qualquer próximo cutover, recapturar baseline,
atualizar `previousSources`/imagem retida para esta release e verificar a
identidade do launcher. Q5 permanece aberto até reabrir a TUI instalada e
verificar o fluxo interativo após o restart. Naquele registro, Q4 e Q6 ainda
estavam pendentes; Q4 foi concluído depois conforme a seção Q4 abaixo, e Q6
permanece pendente.
