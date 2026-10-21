# Plano F4.0 — Reconciliação com a IaC reformulada e prova do agente em container persistente

- **Status:** plano novo; reconciliação do core com a estratégia Docker-first PBLabs e primeira prova de execução do agente a partir de imagem OCI em host persistente
- **Date:** 2026-10-21
- **Revisão:** 2026-10-21 — criação inicial. Subfases F4.0.1 (reconciliação) e F4.0.2 (prova em container persistente), sequência F4.0.1 → F4.0.2. Identificador **F4.0** adotado na renumeração em cascata da série de fases (F4.0 → F5.0 → F6.0)
- **Phase:** F4.0
- **Depends:** imagem dockerizada e contratos de paths/HOME entregues por F3.A; fork patched monorepático de F3.8; ponte MCP nativa opt-in de ADR 0046 já validada no host; ADRs vigentes
- **Blocks:** F5.F2 (IaC + Docker Hub) e F5.F3 (modo serviço/boot) **não** dependem desta fase para prosseguirem documentalmente, mas **F5.F4 (instalação) e G-R7/G-R15 não podem ser aceitos antes do gate G-4.0-B**, porque o `deployment.lock`, a persistência do HOME e a prova pós-reboot são pré-requisitos de um installer auditável
- **Insumo de referência (produto irmão):** a implementação Docker do **Percival** (nanobot) em [`/home/bill/Projects/nanobot/`](file:///home/bill/Projects/nanobot/) — especialmente [`Dockerfile`](file:///home/bill/Projects/nanobot/Dockerfile), [`entrypoint.sh`](file:///home/bill/Projects/nanobot/entrypoint.sh), [`docker-compose.yml`](file:///home/bill/Projects/nanobot/docker-compose.yml), [`docker-compose.mcp-broker.yml`](file:///home/bill/Projects/nanobot/docker-compose.mcp-broker.yml), [`scripts/percival-docker-build.py`](file:///home/bill/Projects/nanobot/scripts/percival-docker-build.py), [`docs/Decisions/2026-10-09-docker-image-posture-policy.md`](file:///home/bill/Projects/nanobot/docs/Decisions/2026-10-09-docker-image-posture-policy.md), [`docs/Decisions/2026-10-09-docker-standardization.md`](file:///home/bill/Projects/nanobot/docs/Decisions/2026-10-09-docker-standardization.md), [`docs/operations/mcp-docker-local-runbook.md`](file:///home/bill/Projects/nanobot/docs/operations/mcp-docker-local-runbook.md), [`docs/mcp-docker-f5-runbook.md`](file:///home/bill/Projects/nanobot/docs/mcp-docker-f5-runbook.md), [`docs/issues/2026-10-10-mcp-docker-reconcile-exited-after-poweroff.md`](file:///home/bill/Projects/nanobot/docs/issues/2026-10-10-mcp-docker-reconcile-exited-after-poweroff.md) e [`docs/issues/2026-10-10-mcp-docker-post-shutdown-recovery-plan.md`](file:///home/bill/Projects/nanobot/docs/issues/2026-10-10-mcp-docker-post-shutdown-recovery-plan.md)
- **Insumo de estratégia (PBLabs):** [`/home/bill/Downloads/positronic-bean-IaC/`](file:///home/bill/Downloads/positronic-bean-IaC/) — em particular o guia de implementação Docker-first v1.0, a estratégia v2.0 e o runbook de recuperação pós-shutdown do sibling

> **Nota de nomenclatura (renumeração em cascata).** Com a abertura desta
> fase, a série de fases foi renumerada para eliminar colisões com o histórico
> do plano F3: **F4.0** (esta fase) → **F5.0** (o antigo plano F4) → **F6.0**
> (o antigo plano F5). O identificador **F4** estava livre, mas foi reservado a
> esta fase porque F3.1–F3.8 já significaram "distribuição, remoto, doc site e
> operações" no [plano F3
> arquivado](./closed/POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md) — hoje
> respectivamente F5.F6, F5.F7 e F5.F5. Cada plano preserva o esquema interno de
> suas subfases; só o número da fase muda. F4.0 é uma **fase de reconciliação e
> prova**, não um plano de capability: ela não altera os ADRs, apenas os aplica.

## Goal

Duas frentes encadeadas, na ordem indicada:

**Frente 1 — Reconciliação.** Fazer um inventário verificável do core
Positronic tal como existe hoje (imagem, entrypoint, paths, HOME, compose,
unidades systemd, secrets) contra os contratos já decididos pela reformulação
PBLabs e pelas ADRs vigentes, e fechar os desvios que impedem o core de rodar
como container persistente. A renconciliação é **descritiva primeiro** (o que
existe, o que está errado) e **corrige só os desvios que bloqueiam a prova**,
sem reescrever o que F3.A já entregou e está correto.

**Frente 2 — Prova em container persistente.** Rodar de fato o agente
`<positronic>` a partir de uma imagem OCI em uma máquina de testes Linux,
com estado durável apontando para o diretório de persistência já existente
(`/home/bill/.positronic`), e **sobriver a um poweroff + reboot real**, provando
que o lifecycle boot-persistente funciona fora de um fixture descartável.

### O que a prova tem de ser (e o que não é)

A prova **não** é um smoke descartável. Um smoke com fixture temporária já foi
feito por F3.A (`positronic:dev-07c54d5e6c7f`, ver
[`reports/POSITRONIC_F3_DOCKER_2026-10-19.md`](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md)).
O que F3.A **não** provou e F4.0 tem de provar:

1. o agente sobe a partir da imagem **em um host real**, consumindo o estado
   durável do operador;
2. o container **sobe sozinho no boot da máquina**, sem login do operador e sem
   `docker compose up` manual;
3. o container **sobrevive a um poweroff + reboot** e volta em estado
   consistente (claims, journals, operações, checkpoints preservados);
4. um ciclo **stop/start e um ciclo de upgrade** de imagem são exercitados sem
   perder o estado durável.

### Decisões de escopo tomadas com o operador

| Decisão | Escolha | Justificativa |
|---|---|---|
| Identificador da fase | **F4.0** | Toda a série F3.1–F3.8 já estava em uso no plano F3 arquivado; a renumeração em cascata (F4.0 → F5.0 → F6.0) elimina a colisão e preserva o histórico |
| Mecanismo de boot | **unit `systemd` de sistema + `sudo`** | Mais robusto para boot frio e independente de login; `docker.service` habilitado é pré-requisito explícito, exatamente a lição do Percival (ver [`mcp-docker-f5-runbook.md:26-37`](file:///home/bill/Projects/nanobot/docs/mcp-docker-f5-runbook.md#L26-L37)) |
| Escopo da IaC aqui | **mínimo, local ao repositório do agente** | O repositório `positronic-iac` (estrutura do guia v1.0, `bootstrap/`, `schemas/`, `publish-image.yml`) é entrega de F5.F2; F4.0 só entrega o mínimo de provisioning + unit de boot para viabilizar a prova. Ver "Out of scope" |
| Persistência | **reaproveitar `/home/bill/.positronic`** | O agente em container deve consumir os dados já implementados e usados pelo agente local; nenhum HOME novo, nenhuma migração de dados. Idêntico ao padrão do Percival (`~/.nanobot` montado no container) |

## Precedência das decisões e resultado da auditoria

Aplicam-se as revisões normativas de cada ADR e as substituições explícitas,
conforme matriz em
[`POSITRONIC_F3_EXECUTION_PLAN.md`](./closed/POSITRONIC_F3_EXECUTION_PLAN.md#precedência-das-decisões-e-resultado-da-auditoria).
Os pontos com impacto específico em F4.0:

| Decisão | Contrato vigente e impacto em F4.0 |
|---|---|
| [0001](../decisions/0001-fork-strategy.md) | Release não agenda rebase; origem é a árvore fixada. A imagem de F4.0 é a candidata do fork patched (F3.8), sem estouro de camada. |
| [0003](../decisions/0003-server-mode.md) | `opencode serve` é a autoridade do agente. F4.0 **não** cria `positronicd`/daemon/PID/socket próprios; o lifecycle é `docker compose` + unit de boot. |
| [0004-ter](../decisions/0004-ter-mcp-local-broker.md) | Broker Positronic local é a autoridade dos MCPs instalados. F4.0 não toca o broker nem o ownership MCP; a prova de boot do core não prova disponibilidade MCP. |
| [0017](../decisions/0017-global-agent-runtime.md) | `LocalOperator` é in-process e não é concedido por HTTP/bearer/localhost. A prova de boot confirma o servidor sobe e adota o HOME; ela **não** exercita o Harness remoto. |
| [0029](../decisions/0029-process-exitcode-preservation.md) | Launcher/installer/scripts preservam exit code específico não-zero. Scripts de F4.0 respeitam a tabela do entrypoint (69 upgrade interno, 73 seed, 78 preflight). |
| [0046](../decisions/0046-mcp-execution-ownership.md) | Lifecycle MCP com ownership/CID no host atual via ponte **opt-in** `systemd --user`. F4.0 opera o **core**; a ponte MCP existente **não** é movida para dentro do container, e `docker.sock` **não** é exposto ao container do agente. |

### O que a ADR 0046 proíbe e por que isso importa aqui

A ADR 0046 autoriza a ponte MCP nativa como **exceção temporária ao host atual**,
com Compose seguindo o contrato OCI canônico e **sem** receber socket Docker
("Compose segue o contrato canônico OCI e não recebe socket Docker"). F4.0 não
move a ponte para dentro do container: o core OCI sobe, serve o agente e
demonstra boot-persistência; o broker MCP continua como está (host-side,
opt-in), e a decorência de um eventual MCP dentro do core OCI é explicitamente
**prova de F6.3**, não de F4.0.

## Inventário da renconciliação (estado de partida auditado)

O inventário abaixo é **verificado em disco** (arquivo:linha), não prescrito.
Ele separa o que **existe** do que está **ausente** do que está **aspiracional**
(diz o plano mas não está no código).

### O que já existe e está correto (não redesenhar)

| Item | Evidência | Veredito |
|---|---|---|
| Dockerfile do agente, multi-stage, bases fixadas por digest SHA256 | [`positronic/Dockerfile:1`]](../../Dockerfile#L1), [`:51`]](../../Dockerfile#L51) | **correto**, padrão equivalente ao Percival |
| Usuário final não-root UID/GID 10001:10001, HOME 0700 `/home/positronic` | [`Dockerfile:55-56`]](../../Dockerfile#L55-L56), [`:92`]](../../Dockerfile#L92) | **correto** |
| Secrets por arquivo em `/run/secrets`, validados com `O_NOFOLLOW` | [`Dockerfile:90`]](../../Dockerfile#L90), [`runtime/common.ts:3-19`]](../../runtime/common.ts#L3-L19) | **correto**, mais estrito que o padrão comum |
| XDG/TMPDIR sob `$POSITRONIC_HOME/runtime/...`, `umask(0o077)` | [`Dockerfile:83-90`]](../../Dockerfile#L83-L90), [`entrypoint.ts:26-33`]](../../runtime/entrypoint.ts#L26-L33), [`:85`]](../../runtime/entrypoint.ts#L85) | **correto** |
| Preflight de paths/seed/legados com exit codes específicos | [`entrypoint.ts:80-122`]](../../runtime/entrypoint.ts#L80-L122), [`common.ts`]](../../runtime/common.ts) | **correto** |
| `HEALTHCHECK` real por `/opt/positronic/bin/positronic-healthcheck`, embutido na imagem | [`Dockerfile:93`](../../Dockerfile#L93) | **correto**; o healthcheck é do próprio agente e não depende de serviço auxiliar |
| `ENTRYPOINT` = `positronic`, `CMD ["server"]` | [`Dockerfile:94-95`]](../../Dockerfile#L94-L95) | **correto**; `server` é alias de wrapper para `serve` (ver "Desvio D1") |
| Build script canônico, SemVer + SHA completo + recusa de dirty + `--platform linux/amd64`, evidência fora do contexto | [`scripts/positronic-docker-build.py:17-74`]](../../scripts/positronic-docker-build.py#L17-L74) | **correto**, equivalente ao `percival-docker-build.py` |
| Compose de referência com `read_only`, `cap_drop: ALL`, `init`, `restart: unless-stopped`, porta loopback, HOME bind-mount e secret | [`compose/core.compose.yml`]](../../compose/core.compose.yml) | **parcial**, ver desvios D2/D3/D4 |
| Wrapper que traduz `server`→`serve --hostname 0.0.0.0 --port $POSITRONIC_SERVER_PORT` | [`entrypoint.ts:54-63`]](../../runtime/entrypoint.ts#L54-L63), [`:124-131`]](../../runtime/entrypoint.ts#L124-L131) | **correto**, ver desvio D1 |
| Ponte MCP nativa com unit `systemd --user`, linger, `RestartPreventExitStatus=78` | [`systemd/positronic-broker-native.service`]](../../systemd/positronic-broker-native.service), validado em [`reports/POSITRONIC_ISSUE_0015_2026-10-20.md`](../reports/POSITRONIC_ISSUE_0015_2026-10-20.md) | **correto** (é ADR 0046), **não** toca o core OCI |

### Desvios que bloqueiam a prova (a reconciliação a fechar)

| ID | Desvio | Evidência | Gravidade | Correção em F4.0 |
|---|---|---|---|---|
| **D1** | `command: [server]` é um **alias de wrapper**; o subcomando real do core é `serve` | [`core.compose.yml:12`]](../../compose/core.compose.yml#L12) vs [`runtime/entrypoint.ts:54`]](../../runtime/entrypoint.ts#L54) | Baixa (funciona), mas **confunde as camadas** | Manter `server` como contrato **público e documentado** do entrypoint da imagem, e registrar explicitamente a tradução interna `server→serve`. Não trocar; apenas documentar. |
| **D2** | `security_opt: no-new-privileges:true` **ausente** no compose, embora o guia e o padrão Percival o exijam e o Dockerfile já rode não-root | [`core.compose.yml`]](../../compose/core.compose.yml) vs [`nanobot/docker-compose.yml:32`](file:///home/bill/Projects/nanobot/docker-compose.yml#L32) | Média | Adicionar `security_opt: ["no-new-privileges:true"]`. Reforça o `cap_drop: ALL` já presente. |
| **D3** | `pull_policy: never` + `POSITRONIC_IMAGE` por ID local impede **pull por digest** e deixa o compose travado na máquina de teste | [`core.compose.yml:6-7`]](../../compose/core.compose.yml#L6-L7) | Média | No override local de teste, permitir `pull_policy` explícito e imagem por **digest** da candidata local construída. Manter `never` no compose canônico de F5.F2 (registry é entrega de F5.F2). |
| **D4** | Compose não declara **rede** nem isolamento de egress; sem `networks` explícito o Compose cria rede default com bridge do host | [`core.compose.yml`]](../../compose/core.compose.yml) | Baixa (o bind de porta já é loopback) | Declarar rede explícita do core (`core`) no override local, para não depender da default e permitir endurecimento posterior de egress. |
| **D5** | **Não existe** unit de boot para o core OCI. A única unit versionada é a ponte MCP nativa (`WantedBy=default.target`), que **não** supervisiona o Compose | [`systemd/positronic-broker-native.service`]](../../systemd/positronic-broker-native.service), [ADR 0046](../decisions/0046-mcp-execution-ownership.md) | **Alta — bloqueia a prova** | Criar unit **system-level** (`Type=oneshot`, `RemainAfterExit`) que habilite `docker.service` e faça `docker compose up -d agent`, com dependência de `docker.service`. Ver F4.0.2. |
| **D6** | **Não existe** `publish-image.yml`; a imagem nunca vai a registry; builds são só locais `positronic:dev-*` | [`scripts/positronic-docker-build.py:53`]](../../scripts/positronic-docker-build.py#L53) | Alta para F5.0, **não bloqueia** a prova | **Fora de escopo de F4.0** (é F5.F2). A prova usa imagem **local por digest**, coerente com a forma como o host de teste opera hoje. |
| **D7** | **Não existe** `positronic-iac/`; não há `install.sh`, `preflight.sh`, `deploy-core.sh`, `update-core.sh`, `recover-core.sh`, `deployment.lock` | Prescrição em [F5.0 §F5.F2/F5.F4](./POSITRONIC_F5_0_EXECUTION_PLAN.md#L375-L432); **ausente em disco** | Alta para F5.0, **não bloqueia** a prova | **Fora de escopo de F4.0** (é F5.F2/F5.F4). F4.0 entrega o **mínimo** de provisioning (um script de setup e a unit de boot) para a prova, não o installer completo. |

### O que NÃO se reconcilia aqui (delimitado a F5.0/F6.0)

- **Publicação em registry / `release-manifest.json` / pull anônimo**: F5.F2.
- **`positronic-iac` completo** (`bootstrap/`, `scripts/`, `schemas/`, CI): F5.F2.
- **Installer completo + `deployment.lock` + `recover-core.sh`**: F5.F4.
- **Trusted Docker executor e MCP dentro do core OCI**: F6.3 (com ADR própria).
- **`capabilities.lock` do Native MCP Manager**: F6.0.
- **Doctor, backup/restore, audit com rotação**: F5.F5.

## F4.0.1 — Reconciliação

**Objetivo:** produzir o inventário verificável (o inventário desta seção é a
linha de base) e corrigir **apenas** D1–D4 e os bloqueios de D5 necessários à
prova, sem reescrever o que F3.A entregou. D6/D7 ficam registrados como dívida
para F4.

**Trabalho:**

1. **Fixar a linha de base com evidência.** Registrar, para a candidata escolhida,
   `docker image inspect` (Id, labels OCI, User, Architecture), o `version --json`
   (que prova `commit`/`version` casando com as labels), o `docker compose config`
  renderizado do override local, e o `docker info` (Engine version, context,
   storage driver). Isso fixa identidade e contexto de execução, sem ler valores
   de secrets.
2. **Corrigir D2 e D4 no override local.** Adicionar `security_opt:
   no-new-privileges:true` e uma rede `core` explícita ao compose que será usado
   na máquina de teste. Manter `read_only`, `cap_drop: ALL`, `init`, `restart:
   unless-stopped`, porta loopback e secret.
3. **Resolver D3 no override local.** Definir `POSITRONIC_IMAGE` (ou equivalente)
   por **digest** da candidata construída por `positronic-docker-build.py`, e
   permitir `pull_policy` explícito. Registrar onde o digest fica anotado.
4. **Documentar D1.** Registrar na documentação de runtime que `server` é o
   contrato público do entrypoint e que internamente traduz para `serve
   --hostname 0.0.0.0 --port $POSITRONIC_SERVER_PORT`, para que ninguém leia
   `command: [server]` e conclua que existe um subcomando `server` no core.
5. **Inventariar o estado durável existente.** Registrar a estrutura real de
   `/home/bill/.positronic` (subdiretórios e ownership), incluindo `identity/`,
   `journals/`, `journal-state/`, `memory/`, `mcp/`, `runtime/{data,config,state,cache,tmp}`,
   `global-skills/`, `policy.json` e `state.json`, e confirmar que a instalação
   nativa segue intocada. Isto é insumo direto do gate G-4.0-B.
6. **Decidir a política de porta e acesso.** O compose publica
   `127.0.0.1:$POSITRONIC_HOST_PORT:4096`; registrar que o acesso é loopback e que
   o processo nativo (ADR 0046) pode continuar ocupando a mesma porta somente se
   não houver colisão — se houver, definir a política de coexistência (parar o
   nativo, ou portas distintas). **Esta é a única decisão de produto que o
   operador precisa tomar na execução de F4.0.2.**

**Critério de saída:** inventário com evidência anexada; D2 e D4 corrigidos no
compose da máquina de teste; D3 resolvido por digest; D1 documentado; estrutura
de `/home/bill/.positronic` inventariada; política de porta decidida.

**DoD de F4.0.1:**

- [ ] Evidência de identidade da candidata anexada (image inspect + `version --json`
      coerentes, User 10001, arch amd64, snapshot Debian registrado).
- [ ] `docker compose config` do override local renderiza com
      `security_opt no-new-privileges:true`, rede `core` explícita, `read_only`,
      `cap_drop ALL`, `init`, `restart: unless-stopped`, porta loopback, HOME
      bind-mount e secret.
- [ ] Imagem referenciada por **digest**; `POSITRONIC_IMAGE` (ou equivalente)
      apontando para a candidata construída, não para `:latest`/`:dev` solto.
- [ ] `docker.sock` **ausente** de todas as mounts do core OCI.
- [ ] Documentação de runtime registra `server`→`serve` como tradução interna.
- [ ] Inventário de `/home/bill/.positronic` anexado; instalação nativa
      confirmada intocada.
- [ ] Política de porta/reboot decidida e anotada.

## F4.0.2 — Prova do agente em container persistente (com boot)

**Objetivo:** rodar o agente a partir da imagem OCI na máquina de testes,
consumindo `/home/bill/.positronic` como estado durável, com o container
subindo sozinho no boot e sobrevivendo a um **poweroff + reboot real**, e provar
os quatro pontos da seção "O que a prova tem de ser".

**Por que uma unit system-level (e não `systemd --user`):** o requisito é o
container subir **junto com a máquina**, independente de login. `systemd --user`
depende de linger e da sessão do operador; a unit de sistema não. Além disso, a
lição do sibling é explícita: habilitar **apenas** `docker.socket` deixa o daemon
parado até um cliente conectar, e containers com `restart: unless-stopped` não
se recuperam sozinhos — é preciso `docker.service` habilitado (ver
[`nanobot/docs/mcp-docker-f5-runbook.md:26-37`](file:///home/bill/Projects/nanobot/docs/mcp-docker-f5-runbook.md#L26-L37)).

> **Conflito a resolver em F5.F3.** O plano [F5.0](./POSITRONIC_F5_0_EXECUTION_PLAN.md)
> (§F5.F3) ainda prescreve unit **`systemd --user` opcional** com os mesmos
> valores (`Type=oneshot`, `RemainAfterExit=yes`, `Restart=no`,
> `ExecStart=… up -d agent`). F4.0 entrega a variante **system-level** porque ela
> é a que satisfaz "subir junto com a máquina" sem depender de login. F5.F3
> precisa **assumir esta decisão** (ou documentar por que a mantém diferente)
> quando for executada; as duas não podem coexistir como alternativas
> equivalentes sem decisão explícita.

**Unidade de boot (a entrega central desta subfase):**

- Ficheiro versionado em `positronic/systemd/positronic-core.service`, com
  `Type=oneshot`, `RemainAfterExit=yes`, `Restart=no`.
- `After=`/`Wants=` `docker.service`; `ExecStartPre` verifica `docker.service`
  ativo (falha cedo e observável se o daemon não estiver habilitado).
- `ExecStart` executa `docker compose -f .../core.compose.yml up -d agent`
  apontando para o override local e o `.env` da máquina de teste;
  `ExecStop` faz `stop agent` (sem `down -v`, sem remover volumes).
- `ExecStartPost` faz uma espera de readiness (o healthcheck da imagem já cobre
  isso; a unit só orquestra).
- **O `docker.service` é habilitado pelo operador com `sudo systemctl enable
  docker.service`**, e a unit registra essa pré-condição. F4.0 **não** altera a
  política de boot do host além de documentar/habilitar o daemon explicitamente;
  se a policy do host proibir, a prova registra a limitação e o gate fica
  parcial.

**Provas a executar (na ordem):**

| # | Prova | Como | Sinal de sucesso |
|---|---|---|---|
| P1 | Subir o core em modo serviço | `docker compose … up -d agent` (via unit ou manual equivalente) | container `running`, health `healthy` |
| P2 | Agente responde autenticado | `positronic version`/`health` via wrapper, e um comando do servidor com o secret do arquivo | resposta do processo **como UID 10001** |
| P3 | Estado durável é o do operador | o `HOME` montado é `/home/bill/.positronic`; spot-check de `identity/`, um journal e `memory/` antes e depois | conteúdo idêntico; nada re-semeado por cima |
| P4 | Ciclo stop/start | `docker compose stop agent` → `start` | volta `healthy` sem perder estado |
| P5 | **Boot da máquina** | **poweroff/reboot real** da máquina de testes | ao voltar, o core está `healthy` **sem ninguém executar `compose up`** |
| P6 | Persistência pós-reboot | repetir spot-check de P3 após o reboot | claims/journals/operations/checkpoints preservados |
| P7 | Upgrade de imagem | subir uma candidata diferente por digest e reexecutar | estado durável preservado; sem `docker.sock` exposto |

**Cuidados obrigatórios (herdados do sibling e do ADR):**

- **Nunca** `docker compose down -v`, `docker system prune`, `prune --volumes`, nem
  remoção por lista de imagens; rollback é `down` sem `-v` + `up` com a imagem
  anterior retida.
- **Nunca** usar `:dev` como identidade de execução; a prova referencia digest.
- O bind do HOME preserva ownership do host (UID 1000 do operador), **não** o
  UID 10001 da imagem; o entrypoint **não** faz `chown` do bind (ao contrário do
  Percival, que faz `chown` no entrypoint). Consequência: o processo roda como
  10001 e precisa poder ler/gravar o HOME montado — **isto é a principal
  incerteza técnica de F4.0.2** e precisa ser resolvida na execução (ver "Risco
  R4.0-1").
  **Precedente do sibling:** o Percival não roda o container com o UID da
  imagem; seu compose fixa `user: "${NANOBOT_UID:-1000}:${NANOBOT_GID:-1000}"`
  ([`docker-compose.yml:9`](file:///home/bill/Projects/nanobot/docker-compose.yml#L9)),
  ou seja, roda com o UID do operador. Essa é a opção (a) de R4.0-1 e deve ser
  avaliada antes de qualquer `chown` dirigido.
- Não mover a ponte MCP (ADR 0046) para dentro do container; MCP dentro do core
  OCI é F6.3.
- Um único init: o compose já tem `init: true`; **não** adicionar `tini` na imagem.

**Critério de saída:** P1–P7 executados na máquina de testes; relatório de
execução com digest da candidata, timestamps, resultado de cada prova e
observação pós-reboot arquivado.

**DoD de F4.0.2:**

- [ ] `positronic-core.service` versionada (system-level, `oneshot`,
      `RemainAfterExit`, `After/Wants docker.service`).
- [ ] `docker.service` habilitado no host de teste; registrado como
      pré-condição (sem `sudo systemctl enable` automatizado pelo repositório).
- [ ] P1: core sobe e fica `healthy`.
- [ ] P2: agente responde autenticado como UID 10001.
- [ ] P3: estado durável é o do operador (`/home/bill/.positronic`), sem
      re-semeadura por cima; spot-check antes/depois anexado.
- [ ] P4: ciclo stop/start preserva estado.
- [ ] **P5: reboot real da máquina; core volta `healthy` sem intervenção
      manual.**
- [ ] P6: persistência pós-reboot confirmada (claims/journals/operations/
      checkpoints).
- [ ] P7: upgrade por digest preserva o estado durável.
- [ ] Em todas as provas: `docker.sock` ausente do core; init único; sem
      `down -v`/prune.
- [ ] Relatório de execução arquivado com digest, timestamps e resultado de P1–P7.

## Definição de pronto (F4.0 inteira)

- [ ] F4.0.1 e F4.0.2 fechadas com os DoD acima.
- [ ] Evidências (inventário, compose renderizado, digest, relatório de reboot)
      arquivadas em `reports/POSITRONIC_F40_<data>.md`.
- [ ] ADRs atualizados apenas se a execução exigir (ex.: uma decisão nova sobre a
      coexistência porta/instalação nativa gera ADR; caso contrário, nenhuma
      criação de ADR é necessária).
- [ ] Nenhuma entrega de F5.F2/F5.F4/F6.3 foi antecipada sem registrar isso
      explicitamente.

## Gates

### G-4.0-A — Reconciliação fechada

Aprovado quando o inventário está com evidência, D2/D4 corrigidos, D3 por digest,
D1 documentado, o HOME real está inventariado e a política de porta está
decidida. **Sem este gate, F4.0.2 não começa.**

### G-4.0-B — Prova persistente (o gate que destrava F5.F4)

Aprovado quando **P1–P7** passam na máquina de testes, com reboot real, e o
relatório está arquivado. Este gate é a evidência de que core OCI + HOME durável
+ boot são coerentes; **F5.F4 (installer, `deployment.lock`) e os gates G-R7/G-R15
do plano F5.0** dependem dele, porque não faz sentido aceitar um installer sobre
uma topologia de boot que não foi provada. Sem este gate, F5.F2 e F5.F3 podem
avançar documentalmente, mas nenhum installer deve ser aceito como auditável.

## Riscos e controles

| Risco | Prob./Impacto | Controle |
|---|---|---|
| **R4.0-1 — Ownership do bind do HOME** (processo roda como 10001; HOME do host é do operador 1000) | Alta / **Alta** | Resolver explicitamente na execução: verificar se 10001 consegue ler/gravar o bind. Se não, decidir entre (a) rodar o container com o UID do operador, ou (b) ACL no diretório, ou (c) ajustar ownership de forma dirigida **apenas** nos diretórios de estado — nunca `chmod 0777`, nunca `chown -R` indiscriminado. Registrar a decisão. |
| **R4.0-2 — Colisão de porta com a instalação nativa** | Média / Média | Política de porta decidida em F4.0.1 antes de subir; parar o nativo ou usar porta distinta. Não deixar `docker compose up` falhando silenciosamente. |
| **R4.0-3 — `docker.service` não habilitado no boot** (a lição do sibling: `docker.socket` sozinho não basta) | Média / **Alta** | Unit declara `After/Wants docker.service`; `ExecStartPre` verifica daemon ativo e falha cedo; habilitação é pré-condição registrada. |
| **R4.0-4 — Colisão entre a unit nova e a ponte MCP (ADR 0046) na hora do boot** | Média / Média | As duas units são distintas e de escopos distintos (core vs ponte MCP); conferir ordem (`After=`) e que a porta não colida. Se colidir, parar o nativo antes de subir o core. |
| **R4.0-5 — Regressão de estado por re-semeadura** (o entrypoint semeia templates e pode tocar arquivos existentes) | Média / **Alta** | Backup de `/home/bill/.positronic` antes da primeira subida; `noclobber` já é garantido pelo código de seed; P3 compara antes/depois; em caso de dano, restaurar do backup (é o mesmo procedimento que ADR 0046 prescreve). |
| **R4.0-6 — Escopo creep: começar a construir o `positronic-iac`/installer dentro de F4.0** | Média / Média | "Out of scope" é explícito; F4.0 entrega o **mínimo** de provisioning (um script de setup + a unit). O installer completo é F5.F4. |
| **R4.0-7 — Confundir `positronic:dev-*` (tag local) com identidade de release** | Baixa / Média | A prova referencia **digest**; a tag `dev-*` fica só como alias de desenvolvimento, coerente com a política de imutabilidade do sibling. |
| **R4.0-8 — O reboot real exigir janela do operador** (interrompe outros produtos do host) | Alta / Baixa | Agendar a janela de reboot com o operador; se não for possível, registrar o gate como parcial (P5/P6 pendentes) em vez de declarar sucesso. |

## Dependências, responsabilidades e evidências

| Etapa | Depende de | Responsável primário | Risco principal | Evidência para avançar |
|---|---|---|---|---|
| F4.0.1 | F3.A, F3.8, ADR 0046 | agente + operador | não destravar a prova por decisões pendentes | inventário + compose renderizado + digest |
| Decisão de porta/persistência | F4.0.1 | **operador** | colisão com o nativo | decisão anotada no relatório |
| F4.0.2 P1–P4 | G-4.0-A | agente | ownership do bind (R4.0-1) | container `healthy` + estado preservado |
| F4.0.2 P5–P6 (reboot) | P1–P4 + janela do operador | **operador** (executa o reboot) | daemon não habilitado (R4.0-3) | relatório pós-reboot |
| F4.0.2 P7 (upgrade) | P5–P6 | agente | perda de estado no upgrade | estado preservado por digest novo |
| G-4.0-B | F4.0.2 completa | agente + operador | gate parcial sem reboot | relatório `POSITRONIC_F40_<data>.md` |

## Critérios globais de conclusão

- O agente **sobe a partir da imagem OCI** em host real, consumindo o estado
  durável do operador, sem depender de instalação nativa para existir.
- O container **sobe sozinho no boot da máquina**, sem login e sem `compose up`
  manual.
- O container **sobrevive a um poweroff + reboot** e volta consistente.
- Stop/start e upgrade por digest preservam o estado.
- A fronteira de privilégio se mantém: `docker.sock` fora do core; MCP segue na
  ponte ADR 0046 ou, quando trazido para o core, por F6.3.
- Cada prova tem evidência anexada e datada; nada é aceito por "deve funcionar".

## Out of scope

- Publicação em registry, `release-manifest.json`, pull anônimo, `publish-image.yml` → **F5.F2**.
- Repositório `positronic-iac` completo (`bootstrap/`, `scripts/`, `schemas/`, CI) → **F5.F2**.
- `install.sh`/`update-core.sh`/`recover-core.sh`/`preflight.sh` completos e `deployment.lock` → **F5.F4**.
- Doctor, backup/restore, audit com rotação → **F5.F5**.
- Catálogo MCP, `capabilities.lock`, Native MCP Manager, **Trusted Docker executor** e MCP dentro do core OCI → **F5**.
- Mudança na ponte MCP nativa (ADR 0046) ou promoção da ponte a caminho canônico.
- Criação de `positronicd`/daemon/PID/socket próprios (proibido por ADR 0003).
- Multi-arquitetura (`linux/arm64`) e macOS nativo.

## Referências

- [Plano F5.0 — Release, IaC, Instalação, Operação, Remoto e Documentação](./POSITRONIC_F5_0_EXECUTION_PLAN.md)
- [Plano F6.0 — MCP App Store aberta](./POSITRONIC_F6_0_EXECUTION_PLAN.md)
- [Plano F3 (arquivado — referência da matriz de precedência)](./closed/POSITRONIC_F3_EXECUTION_PLAN.md)
- [ADR 0001 — Fork strategy](../decisions/0001-fork-strategy.md)
- [ADR 0003 — Server mode](../decisions/0003-server-mode.md)
- [ADR 0004-ter — MCP local broker](../decisions/0004-ter-mcp-local-broker.md)
- [ADR 0017 — Global agent runtime](../decisions/0017-global-agent-runtime.md)
- [ADR 0029 — Exit code preservation](../decisions/0029-process-exitcode-preservation.md)
- [ADR 0046 — MCP execution ownership / native boot bridge](../decisions/0046-mcp-execution-ownership.md)
- [Dockerfile do agente]](../../Dockerfile)
- [Compose de referência do core]](../../compose/core.compose.yml)
- [Wrapper de runtime / entrypoint]](../../runtime/entrypoint.ts)
- [Contratos de runtime (secrets, porta, providers)]](../../runtime/common.ts)
- [Build script canônico da imagem]](../../scripts/positronic-docker-build.py)
- [Smoke F3.A (referência; fixture descartável)]](../../tests/docker-smoke.py)
- [Relatório F3.A — Dockerização](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md)
- [Relatório issue 0015 — ponte MCP nativa validada](../reports/POSITRONIC_ISSUE_0015_2026-10-20.md)
- [Dockerfile do sibling Percival (referência de padrão)](file:///home/bill/Projects/nanobot/Dockerfile)
- [Compose do sibling Percival (referência de padrão)](file:///home/bill/Projects/nanobot/docker-compose.yml)
- [Compose do broker MCP do sibling (mediação de `docker.sock`)](file:///home/bill/Projects/nanobot/docker-compose.mcp-broker.yml)
- [Build script do sibling (identidade de imagem)](file:///home/bill/Projects/nanobot/scripts/percival-docker-build.py)
- [Política de imagem do sibling (SBOM/scan/waiver)](file:///home/bill/Projects/nanobot/docs/Decisions/2026-10-09-docker-image-posture-policy.md)
- [Runbook do sibling — `docker.service` em boot](file:///home/bill/Projects/nanobot/docs/mcp-docker-f5-runbook.md)
- [Issue do sibling — containers parados após poweroff](file:///home/bill/Projects/nanobot/docs/issues/2026-10-10-mcp-docker-reconcile-exited-after-poweroff.md)
- [Guia PBLabs — implementação Docker-first v1.0](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_Open_IaC_DockerHub_Implementation_Guide_v1.0.md)
- [Estratégia PBLabs — distribuição v2.0](file:///home/bill/Downloads/positronic-bean-IaC/PBLabs_MCP_Distribution_Services_Strategy_v2.0.md)

## Histórico de revisões

| Data | Mudança |
|---|---|
| 2026-10-21 | Criação inicial como F3.6, renumerada para **F4.0** na mesma data após verificação de que a série F3.1–F3.8 já estava integralmente em uso no plano F3 arquivado. Cascata: **F4.0** (esta fase) → **F5.0** (antigo F4) → **F6.0** (antigo F5); documentos em `plans/closed/` e `reports/` preservam a numeração histórica. Conteúdo: F4.0.1 (reconciliação: inventário + desvios D1–D7, corrigindo D1–D4) e F4.0.2 (prova em container persistente, unit **system-level**, reboot real, P1–P7). Persistência reaproveita `/home/bill/.positronic` (padrão do sibling `~/.nanobot`). Escopo da IaC limitado ao mínimo; `positronic-iac` completo, publicação, installer e executor MCP permanecem F5.0/F6.0. Sem execução de build/runtime nesta revisão. |