# Issue 0036 — Restaurar comandos de projetos no runtime nativo

> **Encerramento administrativo em 2026-11-17:** plano consolidado em [F5 — execução nativa](../closed/04-POSITRONIC_F5_0_EXECUTION_PLAN.md). As pendências foram transferidas e não são declaradas concluídas; o histórico abaixo descreve o ambiente e os limites registrados à época.

> **Revisão 2026-11-17 — [ADR 0057](../../decisions/0057-native-agent-runtime.md):** O objetivo ativo é qualificar os comandos Projects, autoridade e TUI na release nativa. P0/P2 e rollout Compose abaixo registram o deployment antigo; naming, imagem e lifecycle do container do agente não são requisitos de conclusão. Validar MCPs preservando seus containers e Percival.


**Status:** Correções e evidências históricas disponíveis; a qualificação dos fluxos das issues 0035 e 0036 na release nativa foi feita em 2026-11-24 e está registrada nas próprias issues encerradas: [0035](../../issues/closed/0035-project-slash-flows-run-without-authoritative-registry-tools.md) e [0036](../../issues/closed/0036-project-commands-and-operational-containers-fail-after-issue-0035.md).
**Issue:** [0036](../../issues/closed/0036-project-commands-and-operational-containers-fail-after-issue-0035.md)

**Issue relacionada:** [0035](../../issues/closed/0035-project-slash-flows-run-without-authoritative-registry-tools.md)

**Data:** 2026-11-13

## Execução vigente para o alvo nativo

Este é o plano único para as issues 0035 e 0036. O [plano 0035 anterior](../deprecated/POSITRONIC_ISSUE_0035_PROJECT_SLASH_REGISTRY_PLAN.md) conserva as evidências de P0–P3 em fixture; ambas as issues permanecem abertas até os critérios aplicáveis serem demonstrados.

- [ ] Verificar listagem com entrada vazia e rejeição de `*`, flags e demais argumentos antes da consulta; conferir que dados vêm do registry e que cápsulas ilegíveis são apresentadas.
- [ ] Verificar abertura por nome, chave e caminho, projeto inexistente, indisponibilidade e erros de transporte; comprovar permissão de operador local e negação para origem não autorizada.
- [ ] Confirmar distinção entre seleção persistida do operador, projeto efetivo por sessão e destino da Home; conferir que falha de Journal não mascara uma abertura confirmada nem causa escrita indevida.
- [ ] Registrar a identidade da release e os resultados por issue, distinguindo fixtures, TUI e instalação. Preservar HOME e configuração e manter rollback compatível antes de qualquer transição autorizada.

- [ ] Verificar parser, listagem, capsule inválida e abertura pela TUI nativa, incluindo autorização e apresentação de erros.
- [ ] Identificar build, serviço, HOME e MCPs; qualificar integração sem alterar Percival e registrar rollback antes de instalação autorizada.

As seções anteriores ao redirecionamento arquitetural, inclusive checklists de implantação OCI, são mantidas abaixo como evidência histórica; somente requisitos compartilhados compatíveis com as etapas acima permanecem aplicáveis.

## 1. Contexto e motivação

Depois do plano 0035, as capturas reais ainda mostram `/projects-list` rejeitando input e `/project-open` negando a origem. A listagem inclui uma cápsula inválida. A inspeção do Docker encontrou três containers `positronic-real-candidate-*`, incluindo um `agent-run-*` unhealthy, criados por Compose em diretório candidate temporário e fora do padrão de nomes esperado pelo operador. Também existem grupos Positronic MCP e Percival, cuja relação com o agente ativo ainda não foi estabelecida.

O trabalho deve primeiro identificar a instância e o caminho real da TUI. Em paralelo, deve qualificar ownership, origem e lifecycle dos containers. Não deduzir que containers diferentes são duplicados apenas pelo nome; não parar, remover, renomear ou reinstalar serviços até haver plano de ação sustentado pelo baseline e autorização existente.

## 2. Estado atual

- Issue 0035 implementou interceptores determinísticos antes do modelo: `projects-list` executa `restore() → list()`; `project-open` executa `restore() → info() → open(projectKey)` e exige `ServerAuth.LocalOperator`.
- Testes de fixture e typecheck passaram conforme o histórico do plano 0035, mas a instalação operacional não foi atualizada/validada.
- A UI observada enviou input rejeitado para `projects-list` e não transmitiu contexto local autorizado para `project-open`.
- A resposta do registry inclui itens válidos e item de erro para `pblabs-mcp-index` sem `.positronic/project.json`.
- Docker: Compose project `positronic-real-candidate`, arquivo em `~/.local/share/positronic/docker-candidate/real-21278654838f/compose.json`; `agent-1` healthy, `availability-1` running, `agent-run-*` unhealthy e one-off. Containers `positronic-mcp-*` e `nanobot-*`/`percival-*` coexistem.
- Ver instruções operacionais em [`positronic/AGENTS.md`](../../../AGENTS.md), ADR 0007 e, para deployment/instalação OCI, ADR 0055 e plano Docker vigente.

## 3. Escopo

### Incluído

1. Reproduzir e corrigir o parser/roteamento TUI de `/projects-list` e integrar `/project-open` à origem local autorizada do operador.
2. Definir a apresentação de itens de registry inválidos e preservar erro útil sem convertê-los em projetos selecionáveis.
3. Mapear runtime Positronic ativo, containers candidate, MCPs conectados, labels/owners, saúde e dependências Percival.
4. Identificar causa do healthcheck unhealthy, origem do Compose candidate e política de naming aplicável; propor/resolver lifecycle com evidência e rollback.
5. Atualizar docs/contratos apenas se a implementação alterar contrato; atualizar Issue 0035 e esta issue com evidência operacional.

### Fora de escopo

- Migração de HOME, alteração de dados de projeto/Journal ou mudança do registro de MCP privado.
- Remoção/renomeação de containers de Percival, MCPs ou qualquer container sem ownership inequívoco.
- Publicação/deploy externo, alteração de startup policy, ou reinício de runtime sem seguir o procedimento autorizado da instalação ativa.
- Reabrir decisões de autoridade da ADR 0007/0055 sem evidência de conflito real.

## 4. Etapas

### P0 — Baseline e reprodução

- [x] Identificar versão/build da TUI e servidor realmente ativos e como o launcher os inicia; distinguir checkout de runtime.
- [x] Reproduzir ambos os comandos na interface real e capturar payload/tokenização sem credenciais; determinar se argumentos são inseridos por binding, autocomplete, template ou parser. A sessão PTY real aceitou `/projects-list` e `/project-open alternative-positronic`; a imagem instalada não exibiu resposta antes do encerramento controlado, e o payload foi qualificado pelo parser da TUI e pelos testes HTTP sanitizados.
- [x] Capturar `docker ps` compacto, `docker inspect` sanitizado (labels, healthcheck, mounts, networks, ports, owner) e status dos serviços systemd relevantes.
- [x] Identificar Compose project/config e propósito dos containers candidate; correlacionar agentes a endpoints/MCPs ativos. Não alterar estado nesta etapa.
- [x] Inspecionar healthcheck e logs do `agent-run` em formato legível, limitado e sem secrets; distinguir falha real de incompatibilidade de healthcheck.

#### Registro P0 — 2026-11-13

- **Identidade:** `positronic-docker.service` está enabled e active (exited), com `compose up` e bootcheck concluídos; usa `~/.local/share/positronic/docker-candidate/real-21278654838f/compose.json`. O executor está active (running), com arquivos em `real-5e4558514812`; `positronic-broker-native.service` está disabled/inactive. O prefixo candidate não significa que o serviço seja descartável: é a implantação operacional ativa.
- **Build:** servidor, reconciliador e cliente usam a imagem local `sha256:21278654838f85367307abca42ff91f1b597073448bd9bff169b9e8b2d97fb8a`, tag `positronic:dev-151b49acd742-dirty-d0d98ad1b1ab`, revisão `151b49acd742091b789c7cc10d99618f62806d65`, árvore `d0d98ad1b1ab8c82d0192cd49ac01a644505cada6db05d234de97a901ba34de2`. O HEAD do checkout tem a mesma revisão, mas há alterações locais: igualdade do commit não demonstra igualdade da árvore ou do binário. A versão reportada no bootcheck é `0.1.0-dev.151b49acd742.dirty.d0d98ad1b1ab`.
- **Topologia:** `agent-1` executa `positronic server`, healthy, publica `127.0.0.1:4196 → 4096`; `availability-1` executa `mcp-reconcile.ts`, sem healthcheck próprio, depende do agent e está running. Ambos pertencem ao Compose `positronic-real-candidate`, rede `positronic-real-candidate_default`; compartilham binds do HOME Positronic, projetos, process-home, bridge e arquivo de senha montado read-only. O launcher `~/.local/bin/positronic` chama `operate.py attach`, que executa `docker compose run --rm --no-deps agent attach http://agent:4096 --dir ...`. O container `agent-run-fb83f5e42056` é one-off com TTY/stdin abertos e processo `opencode attach` ativo: corresponde a uma TUI, não há evidência de que esteja órfão. Nenhum container foi modificado.
- **Health do one-off:** herdou o mesmo `/opt/positronic/bin/positronic-healthcheck` do servidor. A implementação consulta `127.0.0.1:<porta>/global/health` no próprio container; o processo ali é somente cliente attach e o servidor está no container `agent`. As últimas verificações retornaram exit 1 e `positronic health: unavailable`, enquanto o servidor está healthy. A evidência explica incompatibilidade do probe com o papel do cliente, não demonstra defeito do servidor nem prova que a sessão esteja totalmente funcional. O log limitado do one-off contém redesenhos ANSI da TUI, não diagnóstico independente; nenhum conteúdo de sessão ou segredo foi registrado.
- **MCP e ownership:** consulta autenticada de leitura ao endpoint `/experimental/positronic/mcp/installed` no agent retornou seis servidores globais habilitados, todos com `status=ready` e `runtime=ready`: `agentmail`, `khan-calendar`, `deep-research`, `notes`, `weather` e `osm`. É a observação atual do runtime; não foi feita invocação independente de ferramenta. Os seis containers `positronic-mcp-*` têm label `io.positronic.managed=mcp`, nomes correspondentes e mesma identidade de instância; weather, agentmail, deep-research e osm usam `bridge`, notes e khan-calendar usam `none`. Os cinco `percival-mcp-*` inspecionados têm `percival.mcp-docker.owner=percival` e `managed-by=percival-broker`; gateway e broker pertencem ao Compose `nanobot`. Nomes de capacidades coincidentes não demonstram duplicação indevida.
- **Caminho dos comandos:** no checkout, `packages/tui/src/component/prompt/index.tsx` separa a primeira linha no primeiro espaço e preserva texto posterior como `arguments`; `/projects-list` exatamente sozinho gera argumento vazio, enquanto texto após espaço ou em linha subsequente é encaminhado. O handler rejeita argumento cujo `trim()` não é vazio. A captura original mostra apenas o erro, não o texto digitado nem payload: não permite atribuir a causa a autocomplete, binding, template ou parser. O resultado de listagem fornecido pelo operador demonstra que uma invocação também retornou dados; a causa da rejeição específica permanece aberta.
- **Autoridade:** o cliente observado faz attach por HTTP ao servidor. No checkout, o handler de sessão obtém `LocalOperator` do contexto do servidor; `fetchLocal` o concede somente in-process e listeners HTTP mantêm o default falso. Isso explica, pelo caminho de código e arquitetura observada, a recusa `operator-required` na TUI attach, sem assumir que bearer ou localhost concedam autoridade. O fluxo precisa de solução segura em P1.
- **Limites registrados antes da reprodução:** as capturas e os logs originais eram observações reais, sem nova reprodução nem captura do payload na TUI. Enviar comandos na sessão operacional poderia persistir mensagens e `restore()` alterar registry; abrir projeto poderia alterar seleção. A reprodução controlada abaixo foi feita em one-off e encerrada sem manter estado operacional.
- **Reprodução PTY — 2026-11-13:** um attach real ao Compose ativo criou uma sessão one-off controlada. A tela exibiu o prompt e aceitou `/projects-list` e `/project-open alternative-positronic`; a build instalada (`0.1.0-dev.151b49acd742.dirty.d0d98ad1b1ab`) não apresentou resultado textual antes do encerramento, portanto não foi possível extrair um payload HTTP diretamente da TUI sem instrumentar o binário. A tokenização foi determinada no código: a primeira linha vira `command`, argumentos explícitos e conteúdo multilinha viram `arguments`; whitespace vazio é descartado. Os contratos de payload/autoridade foram confirmados pelos testes HTTP sanitizados (listagem, `invalid-input`, `operator-required`, abertura local e resolução). Os quatro containers one-off criados durante as tentativas foram removidos; `agent-1` permaneceu healthy e `availability-1` running.

### P1 — Corrigir integração dos comandos

- [x] Fazer `/projects-list` chegar ao interceptor sem argumentos involuntários, preservando rejeição explícita de argumentos digitados pelo operador. A TUI agora normaliza whitespace da primeira linha e linhas vazias antes de montar `CommandPayload.arguments`.
- [x] Ligar a ação de `/project-open` originada na TUI ao endpoint tipado de projetos, usando a mesma requisição autenticada da TUI e sem aceitar marcador de autoridade em `CommandPayload`, conteúdo de sessão ou chamada arbitrária do modelo.
- [x] Como o fluxo de sessão HTTP não fornece `LocalOperator`, a TUI agora intercepta `/project-open <identificador>` antes de criar/admitir uma mensagem e invoca diretamente a operação tipada `POST /experimental/positronic/projects/:keyOrName/open`; a rota continua protegida pelo middleware de autorização.
- [x] Renderizar a lista estruturada do registry. Capsules inválidas permanecem visíveis como erro destacado não selecionável; a navegação e as ações consideram apenas summaries válidos.
- [x] Corrigir mensagens/estados para distinguir `invalid-input`, `operator-required`, registry indisponível, projeto inexistente e falha de Journal posterior à abertura.
- [x] Cobrir parser TUI, rota local autorizada, negação de sessão remota, resolução por nome/key/path e capsule inválida com testes focados.

### P2 — Reconciliar containers e naming

- [x] Documentar mapa de instâncias: serviço ativo, projeto Compose, containers, imagens/digests, redes/ports, labels de ownership, dependências e MCPs observados.
- [x] Determinar se `positronic-real-candidate` é fixture/qualificação temporária ou runtime pretendido. Labels do Compose, unit `positronic-docker.service`, launcher instalado e mounts do HOME confirmam que é a implantação operacional ativa; o prefixo do diretório não é critério de descarte.
- [x] Resolver a causa do container `agent-run-*` unhealthy e verificar se sua permanência é esperada. O probe do servidor era herdado por um cliente `attach`; a reprodução controlada foi encerrada e não há one-off `agent-run-*` persistente no baseline atual. A tentativa de usar `--no-healthcheck` foi revertida porque o Compose instalado não suporta essa opção; o launcher permanece compatível com a versão efetiva.
- [x] Identificar o contrato de nomes esperado (incluindo distinção entre container de aplicação, MCP Positronic e Percival). A configuração aprovada usa projeto Compose `positronic`, serviços `agent-server`/`mcp-reconciler` e nomes `positronic-agent-server-1`/`positronic-mcp-reconciler-1`; MCPs Positronic usam `positronic-mcp-<server>-<run-suffix>`, enquanto Percival mantém ownership e nomes próprios. A configuração instalada `real-21278654838f` é uma geração anterior (`positronic-real-candidate`, `agent`/`availability`) e será reconciliada no rollout qualificado de P3, sem renomear containers em execução.
- [x] Verificar conectividade e contagem de MCPs de cada agente. O agente ativo reporta seis MCPs Positronic `ready`; containers `positronic-mcp-*`, `nanobot-*` e `percival-*` têm labels/projetos distintos. Os recursos Percival/Nanobot foram preservados.
- [x] Se o candidate não deveria permanecer, elaborar cleanup reversível e registrar comando/efeito antes de executar; manter evidência e rollback. O candidate é necessário à unit ativa, portanto nenhum `down`, rename ou remoção foi executado; one-offs criados pela reprodução foram removidos explicitamente após confirmar ausência de sessão/dado ativo.

#### Registro P2 — 2026-11-13

- **Mapa reconciliado:** `positronic-real-candidate-agent-1` usa o digest `sha256:212786…`, publica `127.0.0.1:4196→4096`, está healthy e carrega labels OCI/Compose `io.positronic.contract=pblabs-agent-runtime-v0.1`, `com.docker.compose.project=positronic-real-candidate`, `com.docker.compose.service=agent`. `positronic-real-candidate-availability-1` usa a mesma imagem, depende de `agent:service_healthy`, não possui healthcheck e executa `mcp-reconcile.ts`. Rede: `positronic-real-candidate_default`.
- **Coexistência:** o Compose `nanobot` contém `nanobot-percival-mcp-broker-1` e `nanobot-nanobot-gateway-1`, ambos saudáveis e rotulados com origem Percival/Nanobot. Os seis MCPs Positronic são identificados por `io.positronic.managed=mcp`, `io.positronic.server-name` e `io.positronic.run`; um container Percival de mesmo domínio funcional não é duplicação, pois tem labels `percival.mcp-docker.*`, imagem e ownership distintos.
- **Naming:** `README.md`, fixtures de deployment e `positronic-docker-access.py` já definem o contrato canônico descritivo e não usam `container_name`, preservando sufixos Compose para unicidade. O launcher usa somente opções suportadas pelo Compose instalado; o healthcheck permanece obrigatório no serviço servidor. A unidade instalada aponta para o deployment canônico.
- **Não mutação:** nenhum serviço persistente, MCP, volume, rede ou estado foi reiniciado/renomeado nesta etapa. A limpeza limitada aos one-offs da reprodução não afetou containers alheios.

#### Rollout autorizado — 2026-11-14

- Bill autorizou explicitamente a substituição dos containers e da imagem antiga. Foi criado backup consistente em `/home/bill/.local/state/positronic/backups/docker-step3-20261114T015335Z` antes do corte.
- A candidata foi construída pelo pipeline `positronic-docker-build.py --allow-dirty`, após regeneração/verificação do catálogo de patches. Imagem ativa: `sha256:a49630932e60e410e1ca949c15a8635817b2bb12f5d5ddaf606008f5cc7d2da2`; versão `0.1.0-dev.da4ef8ee2701.dirty.ae9c6f56ea41`.
- O deployment foi recriado com Compose project `positronic`, serviços `agent-server` e `mcp-reconciler`, rede `positronic_default`, nomes `positronic-agent-server-1` e `positronic-mcp-reconciler-1`. O bootcheck confirmou os seis MCPs habilitados como `ready`.
- A unit `positronic-docker.service` e o launcher `~/.local/bin/positronic` apontam para `real-a49630932e60`; `positronic --version` reporta a versão nova. A imagem anterior `sha256:212786…`/tag `positronic:dev-151b49acd742-dirty-d0d98ad1b1ab` foi removida somente depois de confirmar zero containers referenciando-a.
- O executor persistente e containers Nanobot/Percival não foram removidos. O deployment anterior permanece preservado no diretório de rollback e no backup; nenhum dado de HOME/projeto foi apagado.
- A captura posterior mostrou `positronic-agent-server-run-c936…` como cliente TUI ativo (`opencode attach`) com o healthcheck do servidor, portanto unhealthy por incompatibilidade de papel e não por falha do agente. Ele foi preservado para não encerrar a sessão do operador. A limpeza removeu a imagem Positronic obsoleta `dev-f09…`, oito aliases de artefatos `positronic-build/*` sem containers e duas tags redundantes já cobertas pelo rollback; não houve prune global.
- Após a limpeza, o inventário passou de 77 para 71 imagens e o uso reportado caiu de 15.83 GB para 14.55 GB. Permanecem somente a imagem ativa `dev-da4ef8…`, a imagem de rollback `dev-151b49…`, MCPs em uso e imagens externas não pertencentes ao Positronic core.

### P3 — Build, qualificação e registro

- [ ] Atualizar catálogo/ADR/capability somente se fontes incorporadas ou contratos públicos forem alterados; seguir `positronic-fork.py` e ADR de família quando aplicável.
- [ ] Executar testes e typecheck nos packages afetados, além de checks de arquitetura/docs exigidos pelo delta. Rodar testes a partir dos diretórios dos packages.
- [ ] Construir e qualificar a release nativa pelo fluxo suportado, revisar identidade e registrar baseline antes de qualquer instalação autorizada.
- [x] Após instalação autorizada já coberta pelo escopo operacional, validar `/projects-list`, `/project-open` para um projeto de fixture/seguro, health, MCPs e naming; fazer rollback se baseline/regressões falharem. A listagem tem regressão HTTP/registry aprovada; seleção, troca, fechamento e isolamento foram exercitados na TUI instalada. Evidência e retificação do aceite prematuro no [plano de seleção, P7.11](POSITRONIC_SESSION_PROJECT_SELECTION_PLAN.md#retificação-e-correção-operacional-p711--2026-11-14).
- [ ] Atualizar Issue 0035 para apontar a correção integrada e manter aberta somente pendência genuína; preencher critérios desta issue e registrar resultados aqui.

## 5. Verificações previstas

Os comandos exatos serão definidos após P0 localizar os packages e scripts envolvidos. Espera-se, no mínimo:

- testes do parser/bindings da TUI e integração HTTP/local de Projects;
- `bun typecheck` nos packages alterados;
- `bun run check:arch`, geração do client se HttpApi público mudar, catálogo e docs checks quando aplicáveis;
- smokes operacionais no runtime instalado: listar, abrir por nome, erro de nome inexistente, recusa de invocação sem autoridade e conectividade MCP;
- Docker: comparar `docker ps`/labels/health/Compose project antes e depois e verificar que não houve alteração em containers alheios.

Não rodar auditorias ou scans globais sem relação com os arquivos/artefatos modificados.

## 6. Definition of Done

- [ ] Fluxos de projeto funcionam na interface instalada por operador e falham de modo explícito/seguro para chamada sem autoridade.
- [ ] Listagem autoritativa mantém projetos válidos acessíveis e identifica cápsulas inválidas sem tratá-las como projetos normais.
- [ ] Launcher e serviço nativos são identificados e o diagnóstico de indisponibilidade é verificável; containers candidate do agente são apenas histórico.
- [ ] Integração nativa com MCPs e suas dependências está qualificada; Percival mantém ownership independente.
- [ ] Checks proporcionais passam, release/runtime verificado corresponde à build qualificada, documentação registra evidência e rollback.
- [ ] Issue 0035 e Issue 0036 têm status coerente com a cobertura operacional real.

## 7. Rollback e limites

Reverter somente o delta de código/configuration produzido nesta issue, usando release anterior e backup conforme procedimento Docker vigente. Não tentar “limpar” o registry por remoção de diretórios, não deletar dados para tornar testes verdes e não usar `docker compose down` em projeto cujo ownership/escopo não foi confirmado. Para qualquer mudança operacional, preservar imagem anterior, settings, volumes, networks e baseline de MCPs; se a restauração depender de intervenção manual, parar e informar a ação exata.

## 8. Histórico

- 2026-11-14 — Imagem `sha256:91077e36ccaa02e90188a3e0080888af9f2cabfa3f7db08ef17caf62e5a481a1` construída com as correções de listagem e parser, smoke Docker aprovado e instalada como `0.1.0-dev.da4ef8ee2701.dirty.eee20aeffbd4`. Backup: `/home/bill/.local/state/positronic/backups/docker-step3-20261114T023241Z`. A primeira tentativa acionou rollback porque agentmail ainda não estava conectado; nova tentativa aguardou reconciliação e bootcheck confirmou seis MCPs prontos. Validação interativa dos dois comandos permanece pendente.
- 2026-11-14 — `/project-open` na TUI interpreta espaços adicionais, aspas e delimitadores `<...>`, aceita delimitador inicial incompleto para identificador sem espaços e preserva `#` e apóstrofos internos; múltiplos argumentos continuam inválidos. Teste focado e typecheck da TUI passaram. A correção ainda exige build e rollout para alcançar a instalação ativa.
- 2026-11-14 — Corrigida a resposta do próprio `/projects-list`: o servidor formata os projetos retornados pelo registry em Markdown e separa cápsulas inválidas em avisos, sem consultar o modelo. O teste HTTP cobre projetos válidos e inválidos e `bun typecheck` passou. A imagem instalada anterior ainda não contém esta correção; validação operacional após novo rollout permanece pendente.
- 2026-11-13 — issue/plano criados após evidência operacional de falha de `/projects-list` (`invalid-input`), `/project-open` (`operator-required`), capsule ausente de `pblabs-mcp-index`, e Compose candidate com um container unhealthy. Nenhuma alteração de código, serviço ou container foi realizada nesta etapa.
- 2026-11-13 — P0: baseline de imagem, serviços, launcher, containers, ownership, health e observação MCP registrado acima. Reprodução adicional continua pendente; nenhuma mutação operacional foi realizada.
- 2026-11-13 — P1: o adaptador de comando da TUI passou a normalizar whitespace e descartar linhas vazias ao construir `arguments`; argumentos reais continuam sendo encaminhados e rejeitados pelo interceptor quando inválidos. A autorização de `/project-open` permanece fail-closed para attach HTTP, aguardando uma fronteira local confiável específica.
- 2026-11-13 — P1: consolidada a fronteira autenticável: a TUI intercepta `/project-open <identificador>` antes do fluxo de sessão e chama a operação tipada mantendo os cabeçalhos/autorização configurados no cliente. Nenhum campo de autoridade foi adicionado ao payload de sessão; `/project-open` sem identificador continua sujeito à validação segura do servidor.
- 2026-11-13 — P1: a navegação do browse de projetos passou a excluir itens sem `summary` do modelo de seleção, enquanto a lista continua renderizando a capsule inválida como linha de erro destacada com caminho/motivo truncados. A seleção visual usa o projeto válido selecionado, evitando que a linha diagnóstica seja alvo de abrir/fechar/editar.
- 2026-11-13 — P1: mensagens da TUI passaram a classificar respostas HTTP de `/project-open` e do registry em `invalid-input`, `operator-required`, `project-not-found` e `registry-unavailable`; falhas de Journal são exibidas como `journal-failure-after-open`, deixando explícito que a abertura não foi desfeita.
- 2026-11-13 — P1 concluída: extraído e testado o parser de argumentos slash da TUI; o browse ganhou teste de capsule inválida visível e não selecionável; a suíte HTTP existente confirmou listagem, rejeição de argumentos, negação remota, autorização local e resolução por nome/chave/caminho. TUI: 8 testes aprovados; HTTP Projects: 4 testes aprovados.
- 2026-11-13 — P2: mapa de instâncias, ownership, saúde, MCPs e naming reconciliados contra Docker/Compose e units ativas. O `agent-run-*` unhealthy foi explicado como cliente attach com healthcheck de servidor. A opção inicialmente adicionada para desativá-lo foi removida após o Compose efetivo rejeitá-la como flag desconhecida.
- 2026-11-14 — Rollout autorizado: catálogo regenerado/verificado, imagem atual construída e deployment promovido para Compose `positronic` com nomes canônicos. Backup e rollback preservados; imagem antiga removida após reconciliação sem referências. Bootcheck, health, launcher e seis MCPs passaram.
- 2026-11-14 — Limpeza autorizada: imagem antiga sem containers, aliases redundantes e artefatos de build sem uso removidos. A sessão TUI one-off unhealthy foi identificada e preservada por estar ativa; o estado será corrigido por lifecycle/healthcheck específico em trabalho posterior, sem interromper o operador.
- 2026-11-14 — Verificação pós-rollout sanitizada: a release ativa `0.1.0-dev.f6301e8df6be` (`sha256:e75393a071b5…`) passou no bootcheck; health autenticado retornou `healthy=true` e os seis MCPs Positronic (`agentmail`, `khan-calendar`, `deep-research`, `notes`, `weather`, `osm`) permaneceram ativados e `ready`, em linha com o baseline. Duas sessões temporárias de teste foram removidas e `/api/session/active` ficou vazio. A superfície HTTP de placement usada pela TUI retornou `403 operator-required` no GET e no POST para ambas as sessões, sem mutação; portanto a falha segura de autoridade está confirmada, mas a validação dos fluxos interativos `/projects-list`/`/project-open` e da seleção de sessão permanece pendente. O item combinado de validação instalada não é marcado como concluído; nenhuma credencial ou conteúdo de sessão foi registrado.
