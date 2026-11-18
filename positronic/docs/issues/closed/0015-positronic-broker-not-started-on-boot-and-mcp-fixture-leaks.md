# Issue 0015 — Broker Positronic não inicializa junto com a máquina; inicialização manual vaza containers das imagens Percival

> **Encerrada em 2026-11-08:** Bill decidiu substituir o aceite operacional
> nativo pela implantação Docker. As correções de lifecycle foram registradas
> no [relatório 0015](../../reports/POSITRONIC_ISSUE_0015_2026-10-20.md); a
> [migração Docker](../../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md)
> registra boot real e MCPs prontos. O [plano consolidado arquivado](../../plans/closed/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md)
> registra os limites: não foi executada a prova de boot nativo N3 nem
> comprovado W.b humano 4/4. O aceite herdado F3.0.1 permanece em F5.0.
> O texto abaixo preserva o histórico e seus estados na época. A issue havia
> sido removida do checkout; este histórico foi recuperado de `0abfb28ec8^`.

> **Acompanhamento consolidado — 2026-10-25:** permanece em validação.
> O [plano de aceite nativo/MCP](../../plans/closed/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md)
> substitui o acompanhamento residual dos planos 0015 e 0023. N1 reconcilia
> a divergência entre W.b declarado aprovado no runbook/smoke e a ressalva
> de probe direta no relatório 0017; N2–N5 ordenam baseline, boot com MCP,
> eventual complemento humano e fechamento. Os relatos e checklists abaixo
> preservam sua data; nenhuma pendência foi aceita por esta reorganização.

| Campo | Valor |
| --- | --- |
| Status | **Em validação** — correções implementadas, ponte nativa implantada e regressões exercitadas em 2026-10-20. Reboot real e percurso humano W.b pendentes; ver adendo de execução ao final |
| Severidade | Alta — bloqueia o aceite W.b/F3.0.1 (smoke supervisionado dos quatro servidores MCP via TUI Positronic) e qualquer uso supervisionado que pressuponha o broker autoritativo. Risco colateral: criação de containers Percival duplicados a cada inicialização ad-hoc, fora do escopo do `inventory/profile v2` |
| Componentes | `positronic/scripts/positronic-dev.sh`; `positronic/Dockerfile` (ENTRYPOINT/CMD); ausência de `positronic/docker-compose.yml` ou unit systemd; ausência de autostart em `~/.config/hypr/autostart.lua`; runtime Docker do operador (`/home/bill/Projects/nanobot/docker-compose.yml` é o paralelismo funcional) |
| Comportamento reproduzido em | Host Omarchy do operador, sessão gráfica Hyprland ativa em 2026-10-20; `ps -ef | grep -E 'opencode serve|positronic serve|positronic-dev\.sh'` → vazio após reboot matinal; `ss -ltn | grep -E ':4096|:12790'` → vazio; apenas `127.0.0.1:18790` (nanobot Percival) e `127.0.0.1:8765` (gateway WebSocket) estavam em escuta. HOME `~/.positronic` está consistente: o último `audit.jsonl` registrado em 2026-10-17T19:38 (F2.8), runtime/bin sem alteração desde 2026-09-24, nenhum lock stale |
| Aberto em | 2026-10-20 |
| Origem | Operador iniciou o roteiro [`POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md`](../../plans/closed/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md) para validar F3.0.1; antes de tocar na TUI MCP pediu que o agente (a) executasse as cinco pré-condições da seção 0 e (b) implantasse a imagem `positronic:dev-b1b3eed535b8` porque ela deveria estar rodando. As pré-condições revelaram que (i) o broker Positronic não estava ativo e (ii) a inicialização manual produziu, em paralelo, **uma duplicata das quatro imagens Percival usadas por F3.0.1** (`agentmail`, `khan-calendar`, `deep-research`, `notes`) mais `osm` e `weather`. Esse conjunto é uma issue composta porque a causa raiz (deploy/autostart) é distinta do efeito colateral (multiplicação de containers) |

## TL;DR

O monorepo Positronic **produz uma imagem Docker** (entrega F3.A registrada em
[`POSITRONIC_F3_DOCKER_2026-10-19.md`](../../reports/POSITRONIC_F3_DOCKER_2026-10-19.md))
mas **não entrega** um caminho para essa imagem **ser executada de forma
autoritativa**. O paralelismo em `/home/bill/Projects/nanobot/docker-compose.yml`
sobrevive ao boot via Docker (política `restart: unless-stopped`); o Positronic
não tem nem compose, nem unit systemd, nem entrada Hyprland, nem wrapper no
shell do operador. O resultado prático é:

1. toda reinicialização da máquina deixa o operador sem o broker Positronic,
   quebrando qualquer aceite que dependa dele (F3.0.1 e F5.0.x);
2. ao tentar suprir a lacuna manualmente, o operador (ou um agente) precisa
   recriar **todas** as dependências do runtime, e o caminho hoje usado
   produz containers extras a partir das mesmas imagens Percival — duplicatas
   sem `imageId` próprio, sem nome fixo, sem participação no inventário do
   broker v2, e expostas como HTTP em portas que não casam com o
   `localhost:5000/percival/...` esperado pelo plano F3.0.1.

A correção desta issue não está dentro do escopo de F3.0.1 e exige decisão do
operador sobre o caminho de deploy (systemd user service, `docker compose` no
monorepo, ou adiamento para F5.0 quando o installer oficial chegar).

## Sintomas e limites da investigação

### 1 — O Positronic não está rodando mesmo após a ordem do operador

Antes da inicialização manual:

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Processos Positronic | `pgrep -fa 'opencode serve\|positronic serve\|positronic-dev\.sh'` | vazio |
| Portas TUI/SDK | `ss -ltn` filtrado `4096`, `12790`, `5050` | vazio |
| Containers usando `positronic:*` | `docker ps -a --filter ancestor=positronic:dev-` | nenhum |
| Imagens prontas | `docker image ls \| grep '^positronic '` | 8 imagens presentes, mais recente `positronic:dev-b1b3eed535b8` (14 h) |
| HOME consistente | `ls ~/.positronic/mcp/registry.lock` | ausente |

A imagem existe; o host tem Docker ativo; o HOME não está corrompido. O motivo
de não existir um container é simplesmente **não haver nada que o inicie**.

Confirmação cruzada no autostart:

- `~/.config/hypr/autostart.lua` contém apenas o template Omarchy
  (`-- o.launch_on_start("my-service")`), nenhuma referência a
  `positronic`, `nanobot` ou MCP.
- `systemctl --user list-unit-files --state=enabled` lista 14 serviços
  ativos, todos Omarchy / Bluetooth / Pipewire; nenhum para Positronic.
- `/etc/systemd/system/{positronic,nanobot}*.service` e
  `/usr/lib/systemd/system/{positronic,nanobot}*.service` → inexistentes.
- Nenhuma entrada em `~/.bashrc`, `~/.zshrc`, `~/.profile` ou `/etc/rc.local`.

### 2 — O paralelismo com o nanobot é a evidência do gap

`/home/bill/Projects/nanobot/docker-compose.yml` mantém o broker Percival
em pé desde 2026-10-12 (8 d) através de:

```yaml
restart: unless-stopped
ports:
  - "127.0.0.1:18790:18790"
healthcheck:
  test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:18790/health', timeout=3)"]
  interval: 30s
  timeout: 5s
  retries: 3
```

O daemon Docker garante a sobrevivência via `unless-stopped` mesmo sem
systemd; o operador não precisa fazer mais nada após o boot. **Esse
mecanismo equivalente não existe para o Positronic** e o plano F3.A
documenta a imagem pronta mas não o serviço de runtime. O alvo correto
para o runtime pertence à fase F5.0 ([release/IaC/install/upgrade](../../plans/deprecated/04-POSITRONIC_F5_0_EXECUTION_PLAN.md)).

### 3 — A inicialização manual multiplicou containers Percival

Após o operador informar "inicializei o Positronic manualmente para os
testes", o `docker ps -a` mostrou **13 containers** Percival rodando
simultaneamente, contra 6 que o compose `nanobot` mantém originalmente:

| Imagem | Compose original | Containers avulsos criados na inicialização manual | Total |
| --- | --- | --- | --- |
| `sha256:e104ac754951` (AgentMail) | `percival-mcp-agentmail` | `stoic_bhabha`, `infallible_zhukovsky` | 3 |
| `sha256:55cd5a038d22` (Khan) | `percival-mcp-khan-calendar` | `hopeful_johnson`, `sad_hamilton` | 3 |
| `sha256:265891c14514` (Deep Research) | `percival-mcp-deep-research` | `modest_bardeen`, `elated_shtern` | 3 |
| `sha256:ef4082ef1390` (Notes) | `percival-mcp-notes` | `gracious_lovelace`, `quizzical_burnell` | 3 |
| `sha256:e75fdd4abc8a` (Weather) | `percival-mcp-weather` | `keen_banzai`, `recursing_ride` | 3 |
| `sha256:67f8ada63989` (OSM) | `percival-mcp-osm` | `bold_curie`, `great_blackwell` | 3 |

Cada container avulso foi lançado com nome aleatório do Docker (não fixado
em compose), expondo HTTP em `8000/tcp` ou `8080/tcp` **sem bind ao host** —
não estão acessíveis como `localhost:5000/percival/...`. **Dois pontos
importantes:**

- o **registry v2 do broker Positronic** (`~/.positronic/mcp/registry.json`)
  já registra os mesmos 4 IDs F3.0.1 com `imageId` apontando para essas
  imagens em escopo `global, activated: true, revision ≥ 8`. Esses
  registros referenciam o `imageId` (digest imutável), portanto os
  containers duplicados **não quebram o schema** do registry — eles
  apenas disputam portas e visibilidade local;
- do ponto de vista do [`POSITRONIC_F3_EXECUTION_PLAN.md`](../../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f301--smoke-e2e-mcp-de-quatro-servidores-antigo-r9),
  a inicialização manual **estourou a fronteira de transporte único stdio**
  (decisão #1) ao expor HTTP paralelo; **a fronteira fixture × CI (decisão
  #3) também foi violada** ao criar containers fora do `localhost:5000/percival/...`
  esperado; **a integração com CI/release (decisão #4)** continua fora de
  escopo mas a duplicação observada sugere que ela está pressionada.

### 4 — O Positronic ainda assim não aparece nos containers

`docker ps -a | grep -i positronic` continua vazio. A inicialização do
operador **não usou o container `positronic:dev-*`** — provavelmente foi
um `opencode serve` direto no host, sem preservar a HOME
`/home/positronic` que a imagem prepara. Isso é coerente com o gateway
nanobot estar com o `PID` exposto via `127.0.0.1:18790` (visível na porta)
e o Positronic não estar em porta nenhuma (`ss -ltn` pós-inicialização
manual mostra as mesmas portas do item 1).

### 5 — Limites do que esta issue não cobre

Esta issue **não** cobre:

- correção do broker Percival / nanobot (instrumentação, recursos, política
  de restart);
- mutação do registry v2 do broker Positronic
  (`~/.positronic/mcp/registry.json`), que continua com a configuração
  histórica do relatório
  [POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md](../../plans/closed/POSITRONIC_MCP_PERCIVAL_BENCH_EXECUTION.md);
- decisões de armazenamento de credenciais ou paths HOME (`POSITRONIC_HOME`,
  mounts) — isso é governado por [ADR 0005](../../decisions/0005-project-organization.md)
  e [ADR 0012](../../decisions/0012-global-agent.md);
- o aceite W.b/F3.0.1 em si — uma decisão do operador é necessária antes de
  retomar o roteiro.

## Hipóteses consideradas (não eliminadas por falta de evidência controlada)

1. **Plano F3.A entregou só a imagem**; o serviço de runtime pertence a F5.0
   e ainda não foi codificado nem instalado. **A confirmar** revisando o
   branch atual e os ADRs de F5.0.
2. **Houve regressão em um wrapper de runtime** (e.g. um unit `positronic-server.service`
   que existia e foi removido acidentalmente). **A confirmar** via `git log -p
   --all -- ~/.config/systemd/user/positronic*` antes da issue ser fechada.
3. **A HOME travada por lock** impede o `opencode serve` de subir. **Refutada**:
   `~/.positronic/mcp/registry.lock` está ausente; `audit.jsonl` sem progresso
   não implica lock, apenas inatividade.
4. **A inicialização manual usou `positronic-dev.sh serve` ad-hoc** sem
   daemonização. **Plausível** — explicaria por que o Positronic não aparece
   no `ss` (terminal preso) enquanto nanobot aparece (compose).

## Anexos coletados em 2026-10-20 (apenas estrutura, sem payloads)

| Item | Fonte |
| --- | --- |
| `docker info` | `29.7.2 · Omarchy · default-runtime=runc` |
| Imagens Positronic disponíveis | 8 (`positronic:dev-b1b3eed535b8` é a mais recente, 14 h) |
| Imagens Percival disponíveis | 8 (incl. as 4 de F3.0.1) |
| Containers pré-inicialização | 7 (compose nanobot + 6 `percival-mcp-*`) |
| Containers pós-inicialização manual | 13 (soma das 6 originais mais 7 avulsos) |
| HOME `~/.positronic` | consistente; `audit.jsonl` 41 MB, último write 2026-10-17T19:38 |
| Locks stale | `registry.lock` ausente; `journal-state/pause.lock` ausente |
| Autostart Hyprland | `autostart.lua` vazio (template Omarchy sem overrides) |
| Systemd user | 14 serviços ativos (todos Omarchy / Bluetooth / Pipewire) |

## Escopo da correção proposta (a confirmar com o operador)

1. **Definir o caminho de runtime do Positronic.** Candidatos a avaliar
   (nenhum foi implementado ainda):
   - `positronic/docker-compose.yml` com `restart: unless-stopped`,
     `127.0.0.1:4096:4096`, healthcheck `GET /global/health`,
     bind-mount de `/home/bill/.positronic` em
     `/home/positronic/.positronic`, `POSItroNIC_HOME=/home/positronic`,
     `EXPERIMENTAL_POSITRONIC=true`;
   - unit `positronic-server.service` no escopo `~/.config/systemd/user/`,
     habilitada via `omarchy-systemd-user-autostart` ou similar;
   - entrada em `~/.config/hypr/autostart.lua`
     invocando `positronic-dev.sh serve` em background com `loginctl`-aware
     semantic.
2. **Bloquear containers Percival avulsos como modo de suprir o broker.**
   Adicionar convenção explícita: para inicializar dependências
   suplementares, usar `docker compose -f <repo>/docker-compose.yml up -d`,
   nunca `docker run` ad-hoc. Documentar em
   [TEST-GUIDE.md — Smoke Percival MCP v2 do Percival (R9)](../../../../TEST-GUIDE.md).
3. **Auditoria de `~/.positronic/mcp/registry.json`** para confirmar que os
   IDs duplicados em containers avulsos não corromperam a configuração
   autoritativa — apenas leitura, sem mutação.
4. **Plano de remediação dos containers avulsos**: documentação da
   duplicação observada, decisão sobre `docker rm`/`docker stop` antes de
   retomar F3.0.1, e atualização de [`POSITRONIC_F3_DOCKER_2026-10-19.md`](../../reports/POSITRONIC_F3_DOCKER_2026-10-19.md)
   referenciando a evidência.

A ordem das etapas exige ADR (mudança de storage/política: ainda que
mínima, ela cruza fronteiras com [ADR 0003](../../decisions/0003-server-mode.md),
[ADR 0005](../../decisions/0005-project-organization.md) e [ADR 0017](../../decisions/0017-global-agent-runtime.md)),
e não é trabalho de uma única issue. Esta issue **abre apenas o registro
do estado atual**; cada item acima vira uma issue específica no momento
em que o operador autorizar.

## Critérios originais (histórico; substituídos pelo adendo de execução)

- [ ] Reprodução controlada (em ambiente isolado) confirmando que, após o
      reboot e sem ação manual, **nenhum** processo Positronic (`opencode serve`,
      `positronic serve` ou container usando `positronic:*`) está em execução,
      enquanto o `nanobot-nanobot-gateway-1` permanece `Up (healthy)`.
- [ ] Identificação do caminho de runtime (uma das três opções acima) e ADR
      ratificando a escolha.
- [ ] Implementação mínima mantendo `restart: unless-stopped` (ou equivalente
      systemd) e healthcheck equivalente a `nanobot`.
- [ ] Remediação dos 7 containers avulsos Percival criados na inicialização
      manual: documento de execução, decisão do operador, hash e timestamp
      registrados.
- [ ] Smoke de validação: após o reboot, `ss -ltn | grep -E ':(4096|12790)'`
      deve incluir a porta Positronic; `--health` (ou `GET /global/health`)
      responde 200; o Positronic TUI continua abrindo com `Ctrl+Shift+M`;
      nenhuma regressão no smoke Percival v2 existente.

## Comandos de validação

```bash
# Estado do host
docker info --format '{{.ServerVersion}}'
docker image ls --format '{{.Repository}}:{{.Tag}}' | grep '^positronic '

# Runtime Positronic (espera não vazio após correção)
pgrep -fa 'opencode serve|positronic serve|positronic-dev\.sh|positronic.*server'
ss -ltn | grep -E ':(4096|12790|5050)'

# Containers relacionados ao Positronic (espera ≥ 1 após correção)
docker ps -a --format '{{.ID}} {{.Image}} {{.Names}} {{.Status}}' \
  | grep -E 'positronic|positr'

# Auditoria read-only dos avulsos (preserva histórico para ADR)
docker ps -a --filter ancestor=localhost:5000/percival  # se aplicável
docker ps -a --filter ancestor=sha256:e104ac754951 --format '{{.Names}} {{.CreatedAt}} {{.Status}}'
docker ps -a --filter ancestor=sha256:55cd5a038d22 --format '{{.Names}} {{.CreatedAt}} {{.Status}}'
docker ps -a --filter ancestor=sha256:265891c14514 --format '{{.Names}} {{.CreatedAt}} {{.Status}}'
docker ps -a --filter ancestor=sha256:ef4082ef1390 --format '{{.Names}} {{.CreatedAt}} {{.Status}}'

# HOME Positronic (não deve estar corrompido)
ls -la ~/.positronic/mcp/registry.lock 2>&1
ls -la ~/.positronic/runtime/config/opencode

# Autostart
cat ~/.config/hypr/autostart.lua
systemctl --user list-unit-files --state=enabled | grep -E 'positronic|nano'

# Health do broker quando ativo
curl -fsS http://127.0.0.1:4096/global/health
```

## Referências

- Plano F3 atual: [`POSITRONIC_F3_EXECUTION_PLAN.md`](../../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md)
  (em particular § "Filosofia e limites de F3", "Reuso e pré-requisitos
  existentes" e "F3.0 — Aceites operacionais herdados do plano de capabilities",
  que é a parte que motivou esta issue).
- Roteiro W.b em curso:
  [`POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md`](../../plans/closed/POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md)
  e o relatório stub
  [`POSITRONIC_F3_MCP_SMOKE_2026-10-20.md`](https://github.com/bill-kopp-ai-dev/alternative-positronic/blob/d63d22c515ca4527c25115841981fd2a87d3db8c/positronic/docs/reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md).
- Entrega F3.A documentada: [`POSITRONIC_F3_DOCKER_2026-10-19.md`](../../reports/POSITRONIC_F3_DOCKER_2026-10-19.md)
  e revalidação F3.8: [`POSITRONIC_F38_FORK_PATCHED_2026-10-19.md`](../../reports/POSITRONIC_F38_FORK_PATCHED_2026-10-19.md).
- ADRs correlatos: [`0003-server-mode.md`](../../decisions/0003-server-mode.md)
  (`opencode serve` é a autoridade), [`0005-project-organization.md`](../../decisions/0005-project-organization.md)
  (HOME canônica), [`0012-global-agent.md`](../../decisions/0012-global-agent.md)
  e [`0017-global-agent-runtime.md`](../../decisions/0017-global-agent-runtime.md)
  (HOME único dev/prod, isolamento upstream), [`0029-process-exitcode-preservation.md`](../../decisions/0029-process-exitcode-preservation.md)
  (preservar exit codes quando o wrapper envolver o runtime).
- Paralelismo funcional: `/home/bill/Projects/nanobot/docker-compose.yml`
  (`restart: unless-stopped`, `127.0.0.1:18790`, healthcheck `urllib /health`).
- Capability alvo: [`POSITRONIC_CAPABILITY_MCP_PLAN.md`](../../plans/closed/POSITRONIC_CAPABILITY_MCP_PLAN.md)
  (broker MCP v2) e decisões
  [`0004-ter-mcp-local-broker.md`](../../decisions/0004-ter-mcp-local-broker.md)
  e [`0003-server-mode.md`](../../decisions/0003-server-mode.md) que mantêm o
  `opencode serve` como autoridade.

## Histórico

| Data | Evento |
| --- | --- |
| 2026-10-20 | Agente executou as cinco pré-condições da seção 0 do runbook F3.0.1 e constatou broker ausente. Relatório de investigação apresentado ao operador. |
| 2026-10-20 | Operador informou inicialização manual do Positronic; agente reexecutou as pré-condições e detectou a duplicação dos 6 IDs Percival em 7 containers avulsos. |
| 2026-10-20 | Operador decidiu converter o conjunto em issue aberta; agente redigiu este registro com base no que foi observado, sem mutação da HOME, do registry v2 ou dos containers existentes. |

## Adendo de execução — 2026-10-20

O operador autorizou executar o [plano 0015](../../plans/closed/POSITRONIC_ISSUE_0015_BROKER_BOOT_AND_MCP_LIFECYCLE_PLAN.md).
A [ADR 0046](../../decisions/0046-mcp-execution-ownership.md) define ownership
MCP e a ponte nativa temporária; o [relatório](../../reports/POSITRONIC_ISSUE_0015_2026-10-20.md)
contém artefatos, verificações, backup, rollout e limites.

O repro sintético confirmou container vivo após SIGKILL do CLI Docker no
transporte anterior. A correção cria ownership privado antes de create,
confere CID/labels no Engine ao encerrar e recupera donos mortos após crash.
Descoberta HTTP/CLI, refresh e fixtures usam o mesmo mecanismo. Comandos
desejados continuam estáveis; execuções simultâneas da mesma imagem podem ser
legítimas e têm dono/contexto identificáveis.

A amostra atual não continha os nomes históricos. A soma original de treze
containers/sete avulsos é incompatível com a tabela que lista doze extras.
EXPOSE não comprova HTTP nem publicação de porta. SHA da imagem não é
identidade de runtime e imagem local não exige registry privado. Os seis
containers fixos são geridos pelo broker nanobot, sem restart individual;
foram preservados, junto com gateway/broker. Não houve limpeza por imagem,
prefixo Percival, ausência de label ou prune.

A ponte supervisiona `opencode serve` nativo, com binário fixado por hash,
HOME/UID atuais, senha privada, lock de autoridade e linger. O comando
`positronic` conecta por attach. O Compose de referência foi testado em HOME
nova UID 10001; MCP dentro do core OCI continua aguardando F6.0.

Critérios efetivos desta correção:

- [x] Reproduzir a lacuna de cleanup em isolamento; histórico inconclusivo não
  é apresentado como atribuição comprovada dos avulsos.
- [x] ADR define runtime temporário, ownership e ausência de migração de HOME.
- [x] Implementar cleanup/recuperação compartilhados e provar zero sobras nas
  fixtures, com preservação de clientes/containers alheios.
- [x] Fixture F3.0.1: três runs sequenciais e duas concorrentes, quatro IDs por run.
- [x] Smoke real Percival v2: quatro IDs, três calls e duas transições por servidor.
- [x] Preparar e instalar supervisão nativa com autenticação, backup e boot opt-in.
- [x] Registrar ausência atual dos avulsos históricos; remediação não aplicável
  nesta amostra, sem inventar remoção de sete ou doze containers.
- [ ] Após reboot coordenado, sem login gráfico, uma autoridade responde no
  endpoint esperado e executa MCP conforme gates vigentes.
- [ ] Operador completa percurso TUI W.b/F3.0.1 e anexa sua evidência humana.

O primeiro critério original descrevia **ausência** após boot; isso é
baseline do defeito. O aceite corrigido exige **presença** após boot. Health
do core OCI e habilitação de unit/linger não substituem essa evidência.

## Adendo — relação com a issue 0023 (2026-10-22)

A [correção 0023](0023-f402-cancelled-by-input-drift-and-reboot.md) preserva
o aceite histórico OCI F4.0 e formaliza encerramento/devolução ao nativo.
O preflight OCI não precisa passar enquanto o nativo opera fora da prova.
A observação atual de health, enabled e linger não fecha os dois critérios
operacionais acima. Boot coordenado sem login com calls MCP e evidência
humana W.b continuam pendentes de janela/atuação do operador; não exigem
reabrir F4.0.2 nem antecipar o executor OCI F6.0.
