# Plano — Refatoração do acesso administrativo ao Docker do host

| Campo | Valor |
| --- | --- |
| Status | Planejado; decisão arquitetural aceita; implementação e implantação não iniciadas |
| Data | 2026-11-09 |
| Owner e decisor | Bill Kopp |
| Decisão vigente | [ADR 0055](../decisions/0055-trusted-host-docker-access.md) |
| Fase | Runtime OCI/operação F5.0 e integração MCP F6.0, sem depender da App Store |
| Origem | Discussão de Bill sobre as limitações Docker recorrentes e [issue 0034](../issues/0034-agent-cannot-run-approved-docker-operations-through-native-tools.md) |
| Registro técnico | Este plano; registrar aqui implementação, comandos relevantes, artefatos, resultados e pendências |

## 1. Objetivo, autorização e precedência

Entregar Docker CLI, Buildx e Compose na imagem do Positronic, conectados ao
Engine do host pelo socket Unix. O agente deve executar scripts e operações
Docker gerais pelo shell, sem exigir uma nova operação tipada para cada tarefa.
O ciclo deve cobrir desenvolvimento, build, scan/SBOM quando exigidos, execução
de harnesses, promoção gerenciada, diagnóstico, atualização e rollback.

Bill aceitou expressamente o Positronic como administrador confiável do Docker
do host, incluindo as consequências do acesso a um Engine rootful. Essa decisão
não exige nova aceitação por pacote, comando ordinário ou etapa. A solicitação
atual autoriza criar o plano, atualizar decisões/documentação relacionada e
fazer commit/push em `main`. Não solicita executar o refactor ou instalar uma
release nesta rodada. Uma futura instrução de execução definirá seu escopo
operacional, reutilizando a decisão arquitetural já tomada.

A ADR 0055 substitui a exclusividade do executor Docker na ADR 0054, a proibição
de socket no Compose da ADR 0046 e os trechos conflitantes de F5.0/F6.0 e das
issues 0030/0034. Registros antigos continuam como evidência do que foi entregue,
sem transformar restrições históricas em bloqueios para esta arquitetura.

## 2. Diagnóstico e evidências de partida

| Fonte | Resultado observado no código ou registro | Ação neste ciclo |
| --- | --- | --- |
| `positronic/Dockerfile` | Runtime não incorpora Docker CLI/Buildx/Compose; build compila executor host | Incorporar ferramentas fixadas, sem copiar binários do host |
| [ADR 0054](../decisions/0054-oci-mcp-executor.md) | Engine atrás de socket privado autenticado e operações enumeradas | Retirar essa exclusividade; preservar capacidades e evidências úteis |
| `packages/positronic-mcp-docker/src/executor.ts` | Dispatcher permite maintenance-submit/scan/status/cancel/authorize/remove | Não expandir o dispatcher para toda operação Docker nova |
| [0028](../issues/closed/0028-oci-agent-cannot-maintain-container-image-lifecycle.md) | Pipeline de manutenção implantado, autonomia geral incompleta | Preservar scan/SBOM, snapshots, resultados recuperáveis e autorização gerenciada |
| [0030](../issues/0030-host-executor-cannot-verify-the-built-container-runtime.md) | Harness de runtime fora do pipeline | Rodar harness real pela via direta e associar evidência à imagem |
| [0032](./POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md) | Diagnóstico/policy implementados | Reusar evidência válida; manter erros acionáveis e proteção de secrets |
| [0033](./POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md) | Nome, manifesto e referência local verificada entregues | Preservar distinção image ID/manifesto e interoperabilidade de bases |
| [0034](../issues/0034-agent-cannot-run-approved-docker-operations-through-native-tools.md) | Conformance e atualização do executor continuam manuais | Provar os dois fluxos, sem novo catálogo obrigatório de comandos |
| `execution.ts` / [ADR 0046](../decisions/0046-mcp-execution-ownership.md) | Recovery usa machine/boot/PID/start e `/proc` | Adaptar namespaces antes de migrar ownership para OCI |
| [Migração local](../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md) | Stack Docker + executor host, HOME existente e nativo preservado | Descobrir deployment efetivo; não confundir Compose de referência com instalação |

Esta tabela é levantamento documental, não inspeção live nesta rodada. P0 deve
confirmar versões, pendências e consumidores na instalação real.

## 3. Escopo e contratos de implementação

### 3.1. Endpoint, identidade e ferramentas

- Distribuir cliente, Buildx e Compose com versões, hashes/origens e licenças
  registrados no build; verificar arquitetura, bibliotecas e descoberta dos
  plugins sob o UID/HOME efetivo. Não adicionar daemon Docker ao runtime.
- Derivar o endpoint efetivo da instalação. Suportar inicialmente socket Unix
  local rootful Linux; usar uma única configuração autoritativa, projetada para
  shell, gestor e jobs. Validar precedência de `DOCKER_HOST`, `DOCKER_CONTEXT`,
  flags e configuração Buildx; conflito deve ser explícito, sem fallback mudo.
- Confirmar Engine ID, API negociada, plataforma, driver/store e builder. Um
  builder remoto/isolado não deve ser presumido equivalente ao store do host.
- Resolver GID numérico do socket no deployment e usar grupo suplementar.
  Preservar UID/GID e não exigir conta/grupo com nome igual dentro da imagem.
- Não usar `--privileged`, `pid: host`, chmod amplo, socket TCP aberto, mount de
  `/` ou `/var/lib/docker`. Não distribuir o socket aos MCPs por omissão.
- Tratar socket ausente, inacessível, endpoint errado e plugin ausente como
  diagnósticos distintos. Recriação do socket após restart do daemon pode exigir
  recriar o agente; provar e documentar o comportamento suportado.

### 3.2. Filesystem, ferramentas de projeto e rede

- Conservar paths absolutos dos projetos, estado e referências de secrets já
  autorizados. Não migrar HOME, copiar credenciais ou mudar donos recursivamente.
- Criar diretório privado de trabalho temporário compartilhado no mesmo path
  absoluto no host/agente, com subdiretório por execução, ownership e cleanup
  dirigido. Não compartilhar `/tmp` inteiro nem presumir que o `/tmp` privado
  do agente possa ser bind-mounted pelo daemon.
- Revisar harnesses que usam `mktemp`, `tempfile`, mounts relativos, `PWD` e
  Compose interpolation. Builds enviam contexto pelo cliente; bind mounts de
  runtime são resolvidos no host. Não tratar os dois casos como equivalentes.
- Levantar Python, shell, scanners, credential helpers e demais dependências
  reais de Notes, Weather e build do core. Definir quais entram na imagem e
  quais rodam em containers de ferramentas fixados; não montar toolchain host.
- Fixar redes e endereços de testes. Preferir rede de fixture com nomes DNS
  explícitos ou acesso suportado ao host para portas publicadas. Não mudar MCPs
  para `network: host` como correção genérica. Tratar proxy/DNS separadamente.
- Declarar limites de recursos nos workloads lançados: limites do container do
  agente não limitam automaticamente containers irmãos criados no Engine.

### 3.3. MCP, ownership e recuperação

- Manter `opencode serve`, inventário/perfis v2, Global/Local, revisões/CAS,
  pins imutáveis, instalação desativada e gates de tools. CLI não promove pin.
- A via direta deve preservar create antes de attach, cancelamento, drenagem de
  streams, cleanup por CID/labels e resultado incerto sem retry automático.
- Introduzir identidade suficiente para distinguir processo/namespace OCI de
  dono host legado. Escolher schema compatível em P0/P3 e testar sua migração;
  não usar PID visto no container como prova de morte de um processo host.
- Identificar instância OCI por identidade verificável no Engine e geração de
  processo/execução; falha de inspeção ou namespace desconhecido é ambígua.
  Não adotar recursos apenas por nome/imagem. Não usar `pid: host` para evitar
  implementar identidade. Não expor machine-id artificial como equivalência.
- Garantir exclusão entre donos antigos e novos por HOME/Engine; impedir
  reconciliação concorrente da mesma execução durante o corte e rollback.
- Administração direta pode causar drift; o gestor detecta CID ausente, geração
  divergente e configuração inconsistente e reconcilia apenas recursos próprios.
  Não criar um segundo inventário nem editar registros MCP à mão.

### 3.4. Tools tipadas, evidências e executor remanescente

- Shell com Docker completo é o caminho geral. Tools tipadas existentes são
  conveniência e evidência, não requisito para cada nova operação Docker.
- Preservar contratos públicos e recibos já produzidos. Avaliar reuso do pipeline
  existente em execução local, evitando duplicar build/scan em dois backends
  novos. Mudanças de backend devem declarar proveniência, capacidades e versão.
- `runtime_capabilities` deve distinguir acesso Docker direto, plugins, Engine
  observado, pipeline tipado e ponte VCS. Não anunciar execução qualificada
  somente porque há socket/CLI. Usar projeções sem secrets e sem probes caros
  a cada turno; seguir a arquitetura de System Context já vigente.
- Preservar diagnóstico, image ID versus manifesto, contexto de fonte, scan/SBOM,
  remoção seletiva, operações recuperáveis e reconciliação de resultados incertos.
  Build direto não recebe recibo de job tipado inventado.
- Registrar conformance com commit/hash do harness, imagem exata, invocação
  sem secrets, ambiente relevante, exit code e saída limitada/redigida. Gate
  reprovado impede qualificação gerenciada; passar um harness não promove MCP.
- Ponte VCS, SSH e seus grants continuam host-side. Não copiar chaves para
  permitir Docker. Desativar somente as responsabilidades Docker sem consumidores;
  se a mesma unit ainda serve VCS, conservar ou separar esse papel explicitamente.

### 3.5. Atualização, reinício e rollback

- Atualização deve continuar após parar o agente que a solicitou. Reusar o fluxo
  host-owned existente ou um helper de escopo estreito, disparável pelo agente,
  sem shell host genérico, novo daemon de agente ou acesso privilegiado improvisado.
- O mecanismo deve construir/receber artefato explícito do core usando
  `positronic/Dockerfile` e build record, verificar identidade e versão, obter
  lock, drenar sessões/jobs, preservar configuração e guardar release anterior.
- A interface precisa de ID durável/status consultável após reconexão, proteção
  contra retry de efeito incerto, validação de alvo e rollback independente do
  agente novo. Definir transporte e integração systemd em P6; Docker socket
  sozinho não chama `systemctl --user` nem substitui essa integração.
- Manter startup policy, units e HOME configurados; não ativar linger ou serviço
  nativo. Não permitir que restart policy ou reconciliador antigos revertam o
  corte. Não atualizar enquanto houver sessão/job ativo sem drenagem suportada.

## 4. Fora do corte inicial

Não inclui DinD, migração para rootless, Docker Desktop, Engines remotos,
provisionamento de VPS/VM, App Store, publicação em registry, alteração de
credenciais VCS, daemon próprio ou reescrita de Session V2. Sem prune global,
adoção de containers Percival, acesso ao vault Notes real em testes, migração de
HOME ou relaxamento automático do perfil dos MCPs. Nenhuma promessa de isolamento
do host contra um administrador com acesso pleno ao Engine.

## 5. Etapas e entregáveis

Ordem: P0 define os inputs de P1/P2/P3; P2 depende da candidata P1; P4 depende
da migração de ownership P3. P5 e a prova integrada de P6 usam a candidata que
incorpora P1–P4. P7 exige P5/P6 e C1–C11 atendidos; P8 consolida o artefato final.
Implementar código de etapas independentes não dispensa essa ordem de provas.

### P0 — Baseline e desenho de transição

- [ ] Inspecionar deployment efetivo e scripts de operação; registrar imagem,
  versão, Engine/API, socket/GID, builder/store, UID/GID, paths e redes sem secrets.
- [ ] Mapear consumidores Docker/VCS/policy da ponte, units/reconciliadores,
  sessões/jobs ativos e baseline de saúde e MCPs habilitados.
- [ ] Mapear dependências dos harnesses e do build canônico; reler pendências
  0030/0034 e correção `dirty` em código e binário efetivamente instalado.
- [ ] Definir configuração única de endpoint/builder, esquema de identidade OCI,
  compatibilidade de registros e mecanismo de atualização que será usado em P6.
- [ ] Registrar mapa consumidor → backend anterior → backend alvo → teste →
  rollback, com arquivos/pacotes realmente afetados e ordem de migração.

**Saída:** baseline e decisões técnicas concretas neste plano. Não reabrir a
aceitação de confiança; levar a Bill apenas nova mudança material de escopo.

### P1 — Imagem com ferramentas Docker

- [ ] Alterar Dockerfile/build inputs para incluir CLI, Buildx e Compose fixados;
  manter o Bun pinado pelo build OCI, sem adotar pin nativo por analogia.
- [ ] Incluir dependências necessárias aos fluxos escolhidos em P0; verificar
  plugins com HOME personalizado, rootfs read-only e usuário não-root.
- [ ] Registrar versões, hashes/procedência, bibliotecas e SBOM/scan afetados.
  Não reutilizar aprovação de segurança de outra imagem como aprovação da nova.

**Saída:** candidata identificada por image ID/digest e build record, ainda sem
corte no deployment real; `docker --version`, `buildx version` e `compose version`.

### P2 — Deployment, paths e rede em fixture

- [ ] Atualizar Compose/deployment autoritativo e launcher para socket/GID,
  endpoint, paths compartilhados e área temporária; parametrizar sem duplicação.
- [ ] Validar socket como socket existente; impedir criação acidental de diretório
  por bind source ausente. Provar erro de permissão sem chmod amplo.
- [ ] Provar build, run, inspect, logs, exec, stop, remoção seletiva, rede, volume,
  Buildx com base local e Compose em projeto de fixture isolado.
- [ ] Provar escrita/leitura da fixture nos dois namespaces e teste HTTP/stdin;
  verificar rootfs, UID/GID e comportamento de recriação do socket/daemon.

**Saída:** acesso completo funcional e infraestrutura de testes correta. Todos os
recursos de fixture recebem identidade exclusiva e cleanup verifica o Engine.

### P3 — Lifecycle MCP e ownership OCI

- [ ] Implementar identidade, leitura de registros legados e recovery compatíveis.
- [ ] Migrar aquisição/attach/observe/close/recovery para via direta, inicialmente
  em fixture; garantir um dono por execução e sem concorrência com executor host.
- [ ] Exercitar EOF, cancelamento, timeout/create incerto, SIGKILL, PID reutilizado,
  namespace diferente, Engine indisponível e restart/recreate do agente.
- [ ] Preservar dono vivo/ambíguo, outro HOME/Engine e containers Percival; detectar
  drift causado por stop/rm direto de uma fixture pertencente ao próprio gestor.
- [ ] Testar reconexão de contextos habilitados sem TUI e `/mcp` com geração atual.

**Saída:** lifecycle qualificado antes de retirar a mediação Docker operacional.

### P4 — Descoberta, ferramentas e redução da ponte

- [ ] Projetar capacidades Docker diretas em legado/V2 e contexto dinâmico;
  remover instruções que tratam ausência de recipes como ausência de capacidade.
- [ ] Preservar APIs/recibos e escolher reuso dos jobs tipados para execução local
  quando aplicável; testar erro, cancelamento, status e reconciliação.
- [ ] Preservar pipeline VCS host e seus testes; confirmar que desligar mediação
  Docker não interrompe publicação e consulta autorizadas.
- [ ] Marcar/remover código e configuração obsoletos somente após mapear todos os
  consumidores. Registrar prazo/condição de retirada do fallback temporário.

**Saída:** operação geral pelo shell sem recipes obrigatórias e sem regressão dos
contratos úteis da ponte. Não exigir tools novas para espelhar todo Docker CLI.

### P5 — Conformance e cadeia real de imagens

- [ ] Em fixture Notes F3, executar o harness real contra image ID exato, incluindo
  UID e stdio `initialize`/`tools/list`, e chamada MCP segura pelo gestor.
- [ ] Executar harness Weather com stdio, HTTP, HTTP-loopback, UID, manifesto e
  metadata efetivamente embutidos, conforme os critérios atuais do projeto.
- [ ] Provar cadeia base local → imagem consumidora com o builder selecionado;
  preservar distinção entre config digest, manifesto e referência consumível.
- [ ] Vincular resultados à fonte/harness/imagem e manter scan/SBOM e gates que
  o projeto requer; saída direta não é autorização implícita de pin.
- [ ] Confirmar correção `dirty` no backend ainda usado, distinguindo exclusão
  esperada de alteração/deleção real, sem repetir campanhas não afetadas.

**Saída:** provas que faltavam às issues 0030/0034. Atualizar critérios obsoletos
de recipe obrigatória para evidência equivalente na arquitetura direta; manter
abertas as pendências sem resultado, sem encerrar issues por disponibilidade de CLI.

### P6 — Atualização autônoma com rollback

- [ ] Implementar/reusar a interface de atualização definida em P0, com alvo
  explícito, IDs duráveis, status, lock, drain e preservação de settings.
- [ ] Exercitar build canônico do core e atualização do componente host que ainda
  existir; verificar hashes/versões efetivamente em execução após reinício.
- [ ] Provar em fixture sucesso, falha de preflight, sessão/job ativo, queda de
  conexão, candidato sem saúde e rollback concluído pelo controlador independente.
- [ ] Garantir que retry consulta/reconcilia o pedido anterior e que nenhuma unit
  reativa release antiga durante o corte. Documentar recuperação manual exata
  para falha do controlador, sem torná-la requisito de cada atualização normal.

**Saída:** agente consegue solicitar e acompanhar atualização sem copiar comandos
para Bill, mesmo sendo interrompido durante a troca. Sem simular systemd do host
por comandos Docker privilegiados.

### P7 — Corte local controlado e observação

- [ ] Quando a execução operacional estiver autorizada, obter baseline atual,
  backup privado e release/Compose/config anterior; garantir ausência de trabalho
  ativo ou concluir drain e adquirir lock de ownership.
- [ ] Instalar candidata explícita pela operação OCI existente, preservando HOME,
  paths, projetos, Journal opt-in, MCPs, startup policy e credenciais por referência.
- [ ] Coordenar a troca de dono, ativar caminho direto e reiniciar somente o
  necessário. Conservar executor VCS se houver consumidores; não desligar unit
  compartilhada apenas porque seu nome contém Docker/executor.
- [ ] Confirmar versão, Engine, acesso do shell, saúde, todos os MCPs habilitados,
  TUI reaberta e ausência de recursos órfãos. Validar stop/start e recriação.
- [ ] Se mudança de boot exigir reboot real, combinar janela com Bill; registrar
  essa prova separadamente e não alegar que restart a substitui.
- [ ] Em falha, aplicar rollback da §8 e registrar estado final real.

**Saída:** versão implantada e fluxo real de agente comprovados, sem alteração de
outros produtos ou perda de estado. Não confundir versão do checkout com instalada.

### P8 — Consolidação e retirada do legado Docker

- [ ] Atualizar ADRs, runtime/runbook, README do pacote, AGENTS, skill
  `mcp-docker-workflow` e instruções geradas pelas fontes autoritativas.
- [ ] Atualizar descritores/fontes de capabilities e regenerar documentação; não
  editar documentos gerados diretamente. Atualizar SDK somente se API pública mudar.
- [ ] Remover responsabilidades Docker sem consumidores e fallback já dispensável;
  preservar recibos e caminho VCS. Se houver delta de código após qualificação,
  repetir apenas os checks afetados e implantar artefato final correspondente.
- [ ] Conciliar issues 0030/0034 e referências F5/F6 com resultados e limites;
  não encerrar fases gerais ou reabrir issues resolvidas sem regressão concreta.
- [ ] Completar matriz de aceite e registro de execução; commit/push quando
  solicitados, preservando hooks e sem force-push.

**Saída:** um caminho Docker geral, documentação coerente e estado final sem
dependência operacional involuntária do executor Docker antigo.

## 6. Mapa inicial de arquivos e contratos

| Área | Alvos a confirmar em P0 | Check proporcional |
| --- | --- | --- |
| Distribuição OCI | `positronic/Dockerfile`, `positronic/build/`, `positronic/scripts/positronic-docker-build.py` | Build record, ferramentas/plugins, bibliotecas e scan do delta |
| Deployment | `positronic/compose/`, scripts reais de operação e units identificadas em P0 | Compose renderizado, mounts/GID, startup/stop e rollback |
| Lifecycle | `packages/positronic-mcp-docker/src/{execution,managed,bridge,executor}.ts` | Testes de ownership e integração Engine real |
| Jobs e descoberta | `maintenance.ts`, `runtime-client.ts`, schemas e registros de tools/Context Sources consumidores | Compatibilidade de recibos, diagnóstico, legado/V2 e capacidade direta |
| VCS/policy | `vcs*.ts`, `runtime-policy*.ts`, consumidores host | Sem regressão de grants, secrets, status e publicação |
| Harnesses | Notes/Weather e build canônico core, nos roots registrados | Candidatas/fixtures exatas e evidências recuperáveis |
| Documentação | ADRs, F5/F6, issues, runtime, README, AGENTS, templates/geradores | Links, geração e instruções correspondentes ao implantado |

Usar `positronic/scripts/positronic-fork.py` para patches auditados. Mudanças em
fontes incorporadas exigem catálogo regenerado, ADR da família e verificações
de fronteira; preservar uma identidade Effect e lock domain. Executar testes e
`bun typecheck` dos pacotes afetados a partir dos respectivos diretórios. Mudança
de Protocol/HttpApi exige `bun run generate` em `packages/client`; nunca editar
`src/generated` ou `src/generated-effect` diretamente.

## 7. Matriz de aceite

| ID | Critério | Evidência necessária |
| --- | --- | --- |
| C1 | Ferramentas fixadas funcionam no runtime não-root | Build record e versões de CLI/Buildx/Compose na candidata |
| C2 | Agente e gestor usam Engine/builder previstos | IDs/config efetiva, API e store observados; conflito diagnosticado |
| C3 | Socket funciona sem privilégios adicionais amplos | Deployment renderizado, UID/GID/grupos e casos ausente/negado/recriado |
| C4 | Arquivos/temporários são coerentes entre namespaces | Harness com bind mount, escrita e cleanup verificados no host/Engine |
| C5 | Rede e recursos de containers irmãos são explícitos | Fixture HTTP/stdio e inspeção dos limites dos workloads |
| C6 | Operação Docker geral independe de recipe | Shell real executa build/run/inspect/logs/exec/Compose e remoção própria |
| C7 | Ownership direto é recuperável e não confunde namespaces | Testes adversariais de crash, registros legados, PID/namespace e drift |
| C8 | MCP e outros produtos são preservados | Baseline/pós-corte, handshake + tool segura, CIDs alheios preservados |
| C9 | Conformance Notes/Weather é comprovada | Harness versionado + image ID + exit code + saída segura + MCP real |
| C10 | Contratos tipados e VCS continuam válidos | Recibos antigos legíveis, resultados incertos reconciliados, regressões VCS |
| C11 | Atualização sobrevive à parada do agente | Pedido/status durável, versão ativa e teste de rollback independente |
| C12 | Deployment real usa a candidata qualificada | Identidade instalada, saúde, TUI nova, restart/recreate e backup conferidos |
| C13 | Documentação e legado convergem | Fontes/geração atualizadas; nenhum consumidor Docker preso à ponte antiga |

Cada linha exige resultado e referência na §9. Checks históricos são reutilizáveis
somente para artefatos/ambientes equivalentes; novo cliente/backend/namespace
invalida as provas pertinentes. Não repetir auditorias globais para aceite.

## 8. Rollback e condições de interrupção

Antes do corte, preservar imagem por identidade, build record, Compose efetivo,
settings, units e backup privado do estado relevante. Guardar inventário de
execuções e uma forma de restaurar owner/backend anterior sem dupla autoridade.

Se saúde, identidade, MCP ou recovery falhar: impedir novas admissões pelo
mecanismo existente; parar a candidata/reconciliador de forma coordenada; observar
e limpar somente execuções comprovadamente próprias; restaurar release/config
anterior e backend correspondente; iniciar autoridade anterior; conferir saúde,
MCPs e estado. Restaurar snapshot de estado apenas quando necessário e compatível,
sem sobrescrever trabalho admitido depois do backup. Uma alteração de schema deve
ter leitura reversa ou export/migração de retorno ensaiada antes de P7.

Engine indisponível, dono ambíguo, divergência de HOME/Engine, sessão/job ativo sem
drain ou backup inutilizável impedem o corte. Manter o estado recuperável e
informar a ação exata quando houver intervenção manual indispensável. Não fazer
cleanup global para "destravar". Preservar release anterior até provar o corte
final e seu rollback; desativar ponte não apaga dados/recibos/credenciais.

## 9. Registro de execução

| Etapa | Estado | Evidência / pendência |
| --- | --- | --- |
| Decisão/documentação | Concluída nesta rodada | ADR 0055 aceita; plano criado; commit/push registrados pela publicação Git |
| P0–P8 | Não iniciadas | Implementação, fixtures, build, instalação e provas aguardam instrução de execução |

Verificação documental desta rodada: links locais da nova ADR e deste plano,
presença das etapas P0–P8 e critérios C1–C13 conferidos; `git diff --check` passou.
Nenhum teste/build de runtime é necessário para este delta documental. Os hooks
existentes de publicação Git devem ser preservados.

Ao executar, adicionar aqui por etapa: commit, ambiente, inputs, imagem/build
record, comandos relevantes sem secrets, checks/exit codes, recursos de fixture,
cleanup, estado implantado e critérios atendidos. Não criar relatório paralelo.
