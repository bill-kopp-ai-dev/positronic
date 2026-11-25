# Plano F4.0 — Reconciliação com a IaC reformulada e prova do agente em container persistente

- **Status:** **arquivado em 2026-10-22.** F4.0.1 e F4.0.2 concluídas; G-4.0-A e G-4.0-B fechados. A tentativa de 21/10 foi encerrada como terminal e a autoridade devolvida ao agente nativo sob a [ADR 0048](../../decisions/0048-proof-lifecycle.md); P1–P7 permanecem **aceites históricos**, não disponibilidade do core OCI. Este plano é preservado para a numeração histórica.
- **Date:** 2026-10-21
- **Revisão:** 2026-10-22 — encerrada e arquivada; P1–P7 e G-4.0-B mantidos como aceite histórico, devolução ao nativo observada e reconciliada. Relatório final [POSITRONIC_F40_2026-10-21](../../reports/POSITRONIC_F40_2026-10-21.md) com adendo de 22/10.
- **Phase:** F4.0
- **Depends:** imagem dockerizada e contratos de paths/HOME entregues por F3.A; fork patched no monorepo de F3.8; ponte MCP nativa opt-in de ADR 0046 já validada no host; ADRs vigentes
- **Blocks:** F5.F2 (IaC + Docker Hub) e F5.F3 (modo serviço/boot) **não** dependem desta fase para prosseguirem documentalmente, mas **F5.F4 (instalação) e G-R7/G-R15 não podem ser aceitos antes do gate G-4.0-B**, porque a persistência do HOME e a prova pós-reboot são pré-requisitos de um installer auditável; `deployment.lock` é entregue somente em F5.F4
- **Insumo de referência (produto irmão):** a implementação Docker do **Percival** (nanobot) em [`/home/bill/Projects/nanobot/`](file:///home/bill/Projects/nanobot/) — especialmente [`Dockerfile`](file:///home/bill/Projects/nanobot/Dockerfile), [`entrypoint.sh`](file:///home/bill/Projects/nanobot/entrypoint.sh), [`docker-compose.yml`](file:///home/bill/Projects/nanobot/docker-compose.yml), [`docker-compose.mcp-broker.yml`](file:///home/bill/Projects/nanobot/docker-compose.mcp-broker.yml), [`scripts/percival-docker-build.py`](file:///home/bill/Projects/nanobot/scripts/percival-docker-build.py), [`docs/Decisions/2026-10-09-docker-image-posture-policy.md`](file:///home/bill/Projects/nanobot/docs/Decisions/2026-10-09-docker-image-posture-policy.md), [`docs/Decisions/2026-10-09-docker-standardization.md`](file:///home/bill/Projects/nanobot/docs/Decisions/2026-10-09-docker-standardization.md), [`docs/operations/mcp-docker-local-runbook.md`](file:///home/bill/Projects/nanobot/docs/operations/mcp-docker-local-runbook.md), [`docs/mcp-docker-f5-runbook.md`](file:///home/bill/Projects/nanobot/docs/mcp-docker-f5-runbook.md), [`docs/issues/2026-10-10-mcp-docker-reconcile-exited-after-poweroff.md`](file:///home/bill/Projects/nanobot/docs/issues/2026-10-10-mcp-docker-reconcile-exited-after-poweroff.md) e [`docs/issues/2026-10-10-mcp-docker-post-shutdown-recovery-plan.md`](file:///home/bill/Projects/nanobot/docs/issues/2026-10-10-mcp-docker-post-shutdown-recovery-plan.md)
- **Insumo de estratégia (PBLabs):** [`/home/bill/Downloads/positronic-bean-IaC/`](file:///home/bill/Downloads/positronic-bean-IaC/) — em particular o guia de implementação Docker-first v1.0, a estratégia v2.0 e o runbook de recuperação pós-shutdown do sibling

> **Nota de nomenclatura (renumeração em cascata).** Com a abertura desta
> fase, a série de fases foi renumerada para eliminar colisões com o histórico
> do plano F3: **F4.0** (esta fase) → **F5.0** (o antigo plano F4) → **F6.0**
> (o antigo plano F5). F3.1–F3.8 já estavam em uso no [plano F3
> arquivado](./POSITRONIC_F3_EXECUTION_PLAN_v2026-10-19.md);
> publicação, instalação, operações, remoto e site agora pertencem a
> F5.F1–F5.F7. “Skills F4” e “F5 Catalog/Gateway” nos arquivos históricos
> conservam seus significados originais. F4.0 é uma **fase de reconciliação e
> prova**, não um plano de capability: ela não altera os ADRs, apenas os aplica.

## Goal

Duas frentes encadeadas, na ordem indicada:

**Frente 1 — Reconciliação.** Fazer um inventário verificável do core
Positronic tal como existe hoje (imagem, entrypoint, paths, HOME, compose,
unidades systemd, secrets) contra os contratos já decididos pela reformulação
PBLabs e pelas ADRs vigentes, e fechar os desvios que impedem o core de rodar
como container persistente. A reconciliação é **descritiva primeiro** (o que
existe, o que está errado) e **corrige só os desvios que bloqueiam a prova**,
sem reescrever o que F3.A já entregou e está correto.

**Frente 2 — Prova em container persistente.** Rodar de fato o agente
`<positronic>` a partir de uma imagem OCI em uma máquina de testes Linux,
com estado durável apontando para o diretório de persistência já existente
(`/home/bill/.positronic`), e **sobreviver a um poweroff + reboot real**, provando
que o lifecycle boot-persistente funciona fora de um fixture descartável.

### O que a prova tem de ser (e o que não é)

A prova **não** é um smoke descartável. Um smoke com fixture temporária já foi
feito por F3.A (`positronic:dev-07c54d5e6c7f`, ver
[`reports/POSITRONIC_F3_DOCKER_2026-10-19.md`](../../reports/POSITRONIC_F3_DOCKER_2026-10-19.md)).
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
| Escopo da IaC aqui | **mínimo, local ao repositório do agente** | F5.F2 entrega estrutura/schemas/Compose/CI da IaC e `publish-image.yml` no repositório do agente; bootstrap/installer completos são F5.F4; F4.0 só entrega o mínimo de provisioning + unit de boot para viabilizar a prova. Ver "Out of scope" |
| Persistência | **reaproveitar `/home/bill/.positronic`** | O agente em container deve consumir os dados já implementados e usados pelo agente local; nenhum HOME novo, nenhuma migração de dados. Idêntico ao padrão do Percival (`~/.nanobot` montado no container) |

## Precedência das decisões e resultado da auditoria

Aplicam-se as revisões normativas de cada ADR e as substituições explícitas,
conforme matriz em
[`POSITRONIC_F3_EXECUTION_PLAN.md`](./POSITRONIC_F3_EXECUTION_PLAN.md#precedência-das-decisões-e-resultado-da-auditoria).
Os pontos com impacto específico em F4.0:

| Decisão | Contrato vigente e impacto em F4.0 |
|---|---|
| [0001](../../decisions/0001-fork-strategy.md) | Release não agenda rebase; origem é a árvore fixada. A imagem de F4.0 é a candidata do fork patched (F3.8), sem estouro de camada. |
| [0003](../../decisions/0003-server-mode.md) | `opencode serve` é a autoridade do agente. F4.0 **não** cria `positronicd`/daemon/PID/socket próprios; o lifecycle é `docker compose` + unit de boot. |
| [0004-ter](../../decisions/0004-ter-mcp-local-broker.md) | Broker Positronic local é a autoridade dos MCPs instalados. F4.0 não toca o broker nem o ownership MCP; a prova de boot do core não prova disponibilidade MCP. |
| [0017](../../decisions/0017-global-agent-runtime.md) | `LocalOperator` é in-process e não é concedido por HTTP/bearer/localhost. A prova de boot confirma o servidor sobe e adota o HOME; ela **não** exercita o Harness remoto. |
| [0029](../../decisions/0029-process-exitcode-preservation.md) | Launcher/installer/scripts preservam exit code específico não-zero. Scripts de F4.0 respeitam a tabela do entrypoint (69 upgrade interno, 73 seed, 78 preflight). |
| [0046](../../decisions/0046-mcp-execution-ownership.md) | Lifecycle MCP com ownership/CID no host atual via ponte **opt-in** `systemd --user`. F4.0 opera o **core**; a ponte MCP existente **não** é movida para dentro do container, e `docker.sock` **não** é exposto ao container do agente. |

### O que a ADR 0046 proíbe e por que isso importa aqui

A ADR 0046 autoriza a ponte MCP nativa como **exceção temporária ao host atual**,
com Compose seguindo o contrato OCI canônico e **sem** receber socket Docker
("Compose segue o contrato canônico OCI e não recebe socket Docker"). F4.0 não
move a ponte para dentro do container: o core OCI sobe, serve o agente e
demonstra boot-persistência; a ponte MCP permanece host-side e opt-in,
pausada durante a prova quando usa o mesmo HOME. Invocação MCP pelo core OCI depende da
**prova de F6.3**, não de F4.0.

## Inventário da reconciliação (estado de partida auditado)

O inventário abaixo é **verificado em disco** (arquivo:linha), não prescrito.
Ele separa o que **existe** do que está **ausente** do que está **aspiracional**
(diz o plano mas não está no código).

### O que já existe e está correto (não redesenhar)

| Item | Evidência | Veredito |
|---|---|---|
| Dockerfile do agente, multi-stage, bases fixadas por digest SHA256 | [`positronic/Dockerfile:1`](../../../Dockerfile#L1), [`:51`](../../../Dockerfile#L51) | **correto**, padrão equivalente ao Percival |
| Usuário final não-root UID/GID 10001:10001, HOME 0700 `/home/positronic` | [`Dockerfile:55-56`](../../../Dockerfile#L55-L56), [`:92`](../../../Dockerfile#L92) | **correto** |
| Secrets por arquivo em `/run/secrets`, validados com `O_NOFOLLOW` | [`Dockerfile:90`](../../../Dockerfile#L90), [`runtime/common.ts:3-19`](../../../runtime/common.ts#L3-L19) | **correto**, mais estrito que o padrão comum |
| XDG/TMPDIR sob `$POSITRONIC_HOME/runtime/...`, `umask(0o077)` | [`Dockerfile:83-90`](../../../Dockerfile#L83-L90), [`entrypoint.ts:26-33`](../../../runtime/entrypoint.ts#L26-L33), [`:85`](../../../runtime/entrypoint.ts#L85) | **correto** |
| Preflight de paths/seed/legados com exit codes específicos | [`entrypoint.ts:80-122`](../../../runtime/entrypoint.ts#L80-L122), [`common.ts`](../../../runtime/common.ts) | **correto** |
| `HEALTHCHECK` real por `/opt/positronic/bin/positronic-healthcheck`, embutido na imagem | [`Dockerfile:93`](../../../Dockerfile#L93) | **correto**; o healthcheck é do próprio agente e não depende de serviço auxiliar |
| `ENTRYPOINT` = `positronic`, `CMD ["server"]` | [`Dockerfile:94-95`](../../../Dockerfile#L94-L95) | **correto**; `server` é alias de wrapper para `serve` (ver "Desvio D1") |
| Build script canônico, SemVer + SHA completo + recusa de dirty + `--platform linux/amd64`, evidência fora do contexto | [`scripts/positronic-docker-build.py:17-74`](../../../scripts/positronic-docker-build.py#L17-L74) | **correto**, equivalente ao `percival-docker-build.py` |
| Compose de referência com `read_only`, `cap_drop: ALL`, `init`, `restart: unless-stopped`, porta loopback, HOME bind-mount e secret | [`compose/core.compose.yml`](../../../compose/core.compose.yml) | **parcial**, ver desvios D2/D3/D4 |
| Wrapper que traduz `server`→`serve --hostname 0.0.0.0 --port $POSITRONIC_SERVER_PORT` | [`entrypoint.ts:54-63`](../../../runtime/entrypoint.ts#L54-L63), [`:124-131`](../../../runtime/entrypoint.ts#L124-L131) | **correto**, ver desvio D1 |
| Ponte MCP nativa com unit `systemd --user`, linger, `RestartPreventExitStatus=78` | [`systemd/positronic-broker-native.service`](../../../systemd/positronic-broker-native.service), validado em [`reports/POSITRONIC_ISSUE_0015_2026-10-20.md`](../../reports/POSITRONIC_ISSUE_0015_2026-10-20.md) | **correto** (é ADR 0046), **não** toca o core OCI |

### Desvios e pendências de distribuição

| ID | Desvio | Evidência | Gravidade | Correção em F4.0 |
|---|---|---|---|---|
| **D1** | `command: [server]` é um **alias de wrapper**; o subcomando real do core é `serve` | [`core.compose.yml:12`](../../../compose/core.compose.yml#L12) vs [`runtime/entrypoint.ts:54`](../../../runtime/entrypoint.ts#L54) | Baixa (funciona), mas **confunde as camadas** | Manter `server` como contrato **público e documentado** do entrypoint da imagem, e registrar explicitamente a tradução interna `server→serve`. Não trocar; apenas documentar. |
| **D2** | `security_opt: no-new-privileges:true` **ausente** no compose, embora o guia e o padrão Percival o exijam e o Dockerfile já rode não-root | [`core.compose.yml`](../../../compose/core.compose.yml) vs [`nanobot/docker-compose.yml:32`](file:///home/bill/Projects/nanobot/docker-compose.yml#L32) | Média | Adicionar `security_opt: ["no-new-privileges:true"]`. Reforça o `cap_drop: ALL` já presente. |
| **D3** | Identidade local da candidata precisa ser fixada; o build local não garante `RepoDigests` | [`core.compose.yml:6-7`](../../../compose/core.compose.yml#L6-L7), [`positronic-docker-build.py`](../../../scripts/positronic-docker-build.py) | Média | Usar o `Id` completo `sha256:…` de `docker image inspect` e manter `pull_policy: never`. Digest de manifesto OCI `repo@sha256:…` só existe após publicação/importação correspondente; obtenção explícita da imagem precede o start. Não é necessário publicar em registry para F4.0. |
| **D4** | Compose não declara **rede** nem isolamento de egress; sem `networks` explícito o Compose cria rede default com bridge do host | [`core.compose.yml`](../../../compose/core.compose.yml) | Baixa (o bind de porta já é loopback) | Declarar rede explícita do core (`core`) no override local, para identificar a topologia. Uma bridge nomeada não restringe egress; qualquer restrição exige política própria. |
| **D5** | **Não existe** unit de boot para o core OCI. A única unit versionada é a ponte MCP nativa (`WantedBy=default.target`), que **não** supervisiona o Compose | [`systemd/positronic-broker-native.service`](../../../systemd/positronic-broker-native.service), [ADR 0046](../../decisions/0046-mcp-execution-ownership.md) | **Alta — bloqueia a prova** | Criar unit **system-level** (`Type=oneshot`, `RemainAfterExit`) que dependa de `docker.service` habilitado pelo operador e faça `docker compose up -d agent`, com dependência de `docker.service`. Ver F4.0.2. |
| **D6** | **Não existe** `publish-image.yml`; a imagem nunca vai a registry; builds são só locais `positronic:dev-*` | [`scripts/positronic-docker-build.py:53`](../../../scripts/positronic-docker-build.py#L53) | Alta para F5.0, **não bloqueia** a prova | **Fora de escopo de F4.0** (é F5.F2). A prova usa imagem **local por ID imutável**, coerente com a forma como o host de teste opera hoje. |
| **D7** | **Não existe** `positronic-iac/`; não há `install.sh`, `preflight.sh`, `deploy-core.sh`, `update-core.sh`, `recover-core.sh`, `deployment.lock` | Prescrição em [F5.0 §F5.F2/F5.F4](../deprecated/04-POSITRONIC_F5_0_EXECUTION_PLAN.md#f5f4--instalação-e-atualização); **ausente em disco** | Alta para F5.0, **não bloqueia** a prova | **Fora de escopo de F4.0** (é F5.F2/F5.F4). F4.0 entrega o **mínimo** de provisioning (um script de setup e a unit de boot) para a prova, não o installer completo. |

### O que NÃO se reconcilia aqui (delimitado a F5.0/F6.0)

- **Publicação em registry / `release-manifest.json` / pull anônimo**: F5.F2.
- **`positronic-iac`**: estrutura/schemas/Compose/CI em F5.F2; bootstrap e scripts de instalação em F5.F4.
- **Installer completo + `deployment.lock` + `recover-core.sh`**: F5.F4.
- **Trusted Docker executor e MCP dentro do core OCI**: F6.3 (com ADR própria).
- **`capabilities.lock` do Native MCP Manager**: F6.0.
- **Doctor, backup/restore, audit com rotação**: F5.F5.

## F4.0.1 — Reconciliação

> **Execução em 2026-10-21:** candidata limpa construída por ID local,
> D1–D4 resolvidos e overlay/fixture validados com UID/GID 1000:1000 e paths
> preservados. Após pausar a ponte nativa e seis containers do Percival com
> mounts RW sobre o estado, o corte ficou sem bloqueios. Backup, restauração,
> SQLite e core healthy sobre a cópia foram verificados;
> **G-4.0-A fechado**. [Relatório e anexos](../../reports/POSITRONIC_F4_0_1_RECONCILIATION_2026-10-21.md).

**Objetivo:** produzir o inventário verificável (o inventário desta seção é a
linha de base), resolver D1–D4 e os bloqueios de HOME/ownership/coexistência
abaixo. D5 é entregue em F4.0.2; D6/D7 pertencem a F5.F2/F5.F4.

**Trabalho:**

1. **Fixar a linha de base com evidência.** Registrar, para a candidata escolhida,
   `docker image inspect` (Id, labels OCI, User, Architecture), o `version --json`
   (que prova `commit`/`version` casando com as labels), o `docker compose config`
   renderizado e sanitizado do override local, e o `docker info` (Engine version, context,
   storage driver). Isso fixa identidade e contexto de execução, sem ler valores
   de secrets.
2. **Corrigir D2 e D4 no override local.** Adicionar `security_opt:
   no-new-privileges:true` e uma rede `core` explícita ao compose que será usado
   na máquina de teste. Manter `read_only`, `cap_drop: ALL`, `init`, `restart:
   unless-stopped`, porta loopback e secret.
3. **Resolver D3 no override local.** Definir `POSITRONIC_IMAGE` (ou equivalente)
   pelo **ID local completo** da candidata construída por `positronic-docker-build.py`,
   mantendo `pull_policy: never`. Registrar ID, labels, versão e evidência de build;
   não confundir esse ID com digest de manifesto de registry.
4. **Documentar D1.** Registrar na documentação de runtime que `server` é o
   contrato público do entrypoint e que internamente traduz para `serve
   --hostname 0.0.0.0 --port $POSITRONIC_SERVER_PORT`, para que ninguém leia
   `command: [server]` e conclua que existe um subcomando `server` no core.
5. **Inventariar o estado durável existente.** Registrar a estrutura real de
   `/home/bill/.positronic` (subdiretórios e ownership), incluindo `identity/`,
   `journals/`, `journal-state/`, `memory/`, `mcp/`, `runtime/{data,config,state,cache,tmp}`,
   `global-skills/`, `policy.json` e `state.json`, e registrar configuração, versão e estado de boot da instalação nativa
   para recuperação. O inventário não modifica o HOME. Isto é insumo do gate G-4.0-B.
6. **Fixar o mapeamento de HOME/paths e UID/GID.** O Compose atual monta um
   HOME inteiro em `/home/positronic`; `/home/bill/.positronic` é a raiz de
   estado, não um HOME inteiro. Montá-la nesse destino criaria um segundo
   nível `.positronic`. O override deve montar a raiz no `POSITRONIC_HOME`
   efetivo e preparar o HOME do processo com ownership compatível. Registrar
   origem/destino, `HOME`, `POSITRONIC_HOME`, `POSITRONIC_PROJECTS`, cwd e cada
   raiz de projetos necessária. Preservar paths canônicos persistidos e
   identidades/grants: se a troca de `/home/bill` por `/home/positronic` os
   invalidar, preservar os paths originais no container ou bloquear a prova;
   não regravar IDs nem importar estado automaticamente. Montar só as raízes
   aprovadas para a prova, sem inferir acesso a todo o HOME pessoal.
   O seed exige UID **e GID** iguais aos efetivos e modos seguros; ACL de
   acesso não substitui esse requisito. Para preservar ownership do estado,
   avaliar primeiro `user: "<UID>:<GID>"` do operador e preparar também o HOME
   do processo e secrets para essa identidade. UID 10001:10001 é o default
   da imagem, não um requisito universal do override. Validar o seed nessa
   configuração em fixture antes de tocar o estado real.
7. **Definir exclusividade e acesso.** Registrar porta loopback distinta
   quando necessário e parar todos os writers nativos do HOME compartilhado,
   incluindo a ponte ADR 0046. Impedir seu retorno automático durante a prova
   e o reboot, preservando configuração para retomada. Portas distintas não
   tornam seguros dois servidores sobre o mesmo estado. Conferir G2 e o
   preflight de legados/config efetiva antes do primeiro start; incompatibilidade
   bloqueia a prova, sem renomear arquivos para contornar o entrypoint.
8. **Preparar a janela e a recuperação.** Registrar autorização de mounts,
   identidade efetiva, parada/retomada nativa e poweroff com o operador. Com
   writers parados, criar e verificar backup consistente dos domínios que a
   candidata possa alterar, incluindo SQLite/sidecars e estado fora de
   `.positronic` quando pertinente. Documentar recuperação compatível antes
   de P1/P7. Esse procedimento mínimo usa os contratos existentes e não
   substitui o backup/restore integral de F5.F5.

**Critério de saída:** inventário com evidência anexada; D2 e D4 corrigidos no
compose da máquina de teste; D3 fixado por ID local; D1 documentado; HOME/paths,
UID/GID, exclusividade, compatibilidade, backup e janela definidos.

**DoD de F4.0.1:**

- [x] Evidência de identidade da candidata anexada (image inspect + `version --json`
      coerentes, User padrão 10001:10001 e UID/GID efetivo do override, arch amd64,
      snapshot Debian registrado).
- [x] `docker compose config` do override local renderiza com
      `security_opt no-new-privileges:true`, rede `core` explícita, `read_only`,
      `cap_drop ALL`, `init`, `restart: unless-stopped`, porta loopback, HOME
      bind-mount e secret.
- [x] Imagem referenciada pelo **ID local completo**; `pull_policy: never`;
      tag `dev-*` usada só como alias e evidência de build preservada.
- [x] `docker.sock` **ausente** de todas as mounts do core OCI.
- [x] Documentação de runtime registra `server`→`serve` como tradução interna.
- [x] Inventário anexado; mapeamento HOME/estado/projetos e UID/GID validado
      em fixture, preservando paths/identidades e os requisitos do seed.
- [x] Compatibilidade atual e status do G2 histórico conferidos; exclusividade
      dos writers demonstrada no corte, backup restaurável verificado, retomada
      nativa documentada e janela de poweroff condicionada a comando explícito.
      O G2 de F3.0.5 permanece diferido sob ADR 0047 e não é declarado fechado.

### Ponto de retomada — F4.0.1

A candidata é `positronic:dev-27ca3d0fa0e6`, fixada pelo ID local
`sha256:86a81e1f1ac5ff632ea0cf23ad70793d3cfdcd789211c16afd235c5edd21a8f0`.
O Engine de sistema está `enabled/active`, conforme saída do operador.
A ponte nativa estava `enabled/failed`, com `ExecMainStatus=78` e linger
habilitado. A pausa e a retomada foram executadas pelo operador; agora está
`enabled/running`. Gateway, broker e quatro MCPs Percival também foram
restaurados; gateway e broker estão saudáveis.

O operador autorizou montar somente `cevap-unesp` como projeto, em modo
somente leitura e no path original. HOME, estado e cwd são preservados em
`/home/bill/...`, com UID/GID efetivos 1000:1000. A fixture sintética, backup
do estado durável, restauração e ensaio sobre a cópia passaram.

Resultado da pausa, corte estável, archive, restauração e validação da
candidata sobre a cópia constam no relatório e nos anexos sanitizados.
Os descendentes de `runtime/tmp` e `runtime/cache` ficaram fora do archive e
foram preservados na origem. A ponte foi retomada após a prova sobre a cópia;
como ela voltou antes de F4.0.2, será necessário pausar novamente e obter um
corte/backup atualizado imediatamente antes dessa etapa.
O gate histórico G2 de F3.0.5 permanece diferido sob ADR 0047;
esta verificação não representa seu fechamento.

A janela de poweroff da futura F4.0.2 foi definida com o operador: somente
após comando explícito seu e após fixture, backup e recuperação verificados.
Detalhes, autorizações, configuração local e retomada nativa constam no
[relatório F4.0.1](../../reports/POSITRONIC_F4_0_1_RECONCILIATION_2026-10-21.md).

## F4.0.2 — Prova do agente em container persistente (com boot)

> **Estado em 2026-10-21:** preparação do host e P1–P4 passaram. P5 exige
> poweroff/religamento reais e aguarda comando explícito do operador; P6–P7
> ainda não foram executados. O agente e a unit estão healthy/ativos.
> [Roteiro](../../guides/deprecated/f40-core-host-proof.md) e
> [relatório de execução](../../reports/POSITRONIC_F40_2026-10-21.md).

**Objetivo:** rodar o agente a partir da imagem OCI na máquina de testes,
consumindo `/home/bill/.positronic` como estado durável, com o container
subindo sozinho no boot e sobrevivendo a um **poweroff + reboot real**, e provar
os quatro pontos da seção "O que a prova tem de ser".

**Por que uma unit system-level (e não `systemd --user`):** o requisito é o
container subir **junto com a máquina**, independente de login. `systemd --user`
com linger também pode operar sem login, mas depende dessa configuração.
A referência desta prova usa unit de sistema e Engine local de sistema. Além disso, a
lição do sibling é explícita: habilitar **apenas** `docker.socket` deixa o daemon
parado até um cliente conectar, e containers com `restart: unless-stopped` não
se recuperam sozinhos — é preciso `docker.service` habilitado (ver
[`nanobot/docs/mcp-docker-f5-runbook.md:26-37`](file:///home/bill/Projects/nanobot/docs/mcp-docker-f5-runbook.md#L26-L37)).

> **Continuidade com F5.F3.** A distribuição incorpora a unit de sistema
> provada aqui e adapta paths/configuração para a IaC instalada. Ativação de
> boot é opt-in. A ponte MCP nativa `systemd --user` da ADR 0046 é outro
> serviço e não supervisiona o core OCI.

**Unidade de boot (a entrega central desta subfase):**

- Ficheiro versionado em `positronic/systemd/positronic-core.service`, com
  `Type=oneshot`, `RemainAfterExit=yes`, `Restart=no`.
- `WantedBy=multi-user.target`, `After=`/`Requires=` `docker.service` e
  `RequiresMountsFor=` para os binds/configuração da prova. Fixar CLI, projeto
  Compose, arquivos base/override/`--env-file` e Engine/contexto local de sistema;
  não herdar Docker Desktop ou o contexto do shell do operador.
  `ExecStartPre` verifica daemon ativo; habilitação é verificada separadamente
  no setup, pois estar ativo não prova estar habilitado no boot.
- `ExecStart` executa `docker compose -f .../core.compose.yml up -d agent`
  apontando para o override local e o `.env` da máquina de teste;
  `ExecStop` faz `stop agent` (sem `down -v`, sem remover volumes).
- `ExecStartPost` aguarda `healthy` com timeout e propaga falha; `up -d`
  sozinho não prova readiness. Start/stop/status manuais usam a mesma unit
  e os mesmos parâmetros Compose para conservar o estado do supervisor.
- A unit do core também deve ser habilitada em `multi-user.target`; habilitar
  só o daemon não instala essa integração. Registrar o estado das duas units.
- **O `docker.service` é habilitado pelo operador com `sudo systemctl enable
  docker.service`**, e a unit registra essa pré-condição. F4.0 **não** altera a
  política de boot do host além de documentar/habilitar o daemon explicitamente;
  se a policy do host proibir, a prova registra a limitação e o gate fica
  parcial.

**Provas a executar (na ordem):**

| # | Prova | Como | Sinal de sucesso |
|---|---|---|---|
| P1 | Subir o core em modo serviço | `docker compose … up -d agent` (via unit ou manual equivalente) | container `running`, health `healthy` |
| P2 | Agente responde autenticado | `positronic version --json`, probe `/opt/positronic/bin/positronic-healthcheck` e request autenticado a `/global/health`; inspecionar UID/GID do servidor | versão/labels coerentes, health autenticado e identidade efetiva aprovada; `version` sozinho não prova servidor ativo |
| P3 | Estado durável é o do operador | a raiz de estado montada corresponde a `/home/bill/.positronic`; conferir mapeamento, identidade, journal e arquivos Memory offline | arquivos preexistentes preservados; novas escritas esperadas inventariadas; sem consulta/ativação Memory em Docker |
| P4 | Ciclo stop/start | `systemctl stop positronic-core` → `start` usando a unit configurada | volta `healthy` sem perder estado |
| P5 | **Boot da máquina** | **poweroff real seguido de religamento** na janela autorizada; reboot adicional pode complementar | ao voltar, o core está `healthy` **sem ninguém executar `compose up`** |
| P6 | Persistência pós-reboot | repetir spot-check de P3 após o reboot | claims/journals/operations/checkpoints preservados |
| P7 | Upgrade de imagem | backup consistente, segunda candidata compatível por ID local e revalidação; registrar também caminho de recuperação | estado durável preservado; sem `docker.sock` exposto |

**Cuidados obrigatórios (herdados do sibling e do ADR):**

- **Nunca** `docker compose down -v`, `docker system prune`, `prune --volumes`, nem
  remoção por lista de imagens. Reter a imagem anterior; recuperação troca a
  imagem e só restaura dados quando o runbook compatível o exigir. Trocar
  a imagem sozinho não desfaz seed, schema ou escritas posteriores.
- **Nunca** usar tag mutável como identidade de execução; a prova fixa o ID local.
- O bind do HOME preserva ownership do host (UID 1000 do operador), **não** o
  UID 10001 padrão da imagem; o entrypoint **não** faz `chown` do bind.
  O UID/GID efetivo deve coincidir com o ownership exigido pelo seed; a
  decisão de F4.0.1 precisa estar validada antes desta subfase (R4.0-1).
  **Precedente do sibling:** o Percival não roda o container com o UID da
  imagem; seu compose fixa `user: "${NANOBOT_UID:-1000}:${NANOBOT_GID:-1000}"`
  ([`docker-compose.yml:9`](file:///home/bill/Projects/nanobot/docker-compose.yml#L9)),
  ou seja, roda com o UID do operador. Essa alternativa de R4.0-1 deve ser
  avaliada antes de qualquer `chown` dirigido.
- Não mover a ponte MCP (ADR 0046) para dentro do container; MCP dentro do core
  OCI é F6.3.
- Um único init: o compose já tem `init: true`; **não** adicionar `tini` na imagem.

**Critério de saída:** P1–P7 executados na máquina de testes; relatório de
execução com IDs das candidatas, timestamps, resultado de cada prova e
observação pós-reboot arquivado.

**DoD de F4.0.2:**

- [x] `positronic-core.service` implementada no repositório (system-level, `oneshot`,
      `RemainAfterExit`, `After/Requires docker.service`, `WantedBy=multi-user.target`).
- [x] `docker.service` e unit core habilitados no host de teste; registrado como
      pré-condição (sem `sudo systemctl enable` automatizado pelo repositório).
- [x] P1: core sobe e fica `healthy`.
- [x] P2: agente responde autenticado com UID/GID efetivo aprovado em F4.0.1.
- [x] P3: estado durável é o do operador (`/home/bill/.positronic`), sem
      re-semeadura por cima; spot-check antes/depois anexado.
- [x] P4: ciclo stop/start preserva estado.
- [x] **P5: poweroff e religamento reais; core volta `healthy` sem intervenção
      manual.**
- [x] P6: persistência pós-reboot confirmada (claims/journals/operations/
      checkpoints).
- [x] P7: upgrade por ID local preserva o estado durável; recuperação documentada.
- [x] Nas provas executadas: `docker.sock` ausente do core; init único; sem
      `down -v`/prune.
- [x] Relatório de execução arquivado com IDs de imagem, timestamps e resultado de P1–P7.

## Definição de pronto (F4.0 inteira)

- [x] F4.0.1 e F4.0.2 fechadas com os DoD acima.
- [x] Evidências (inventário, Compose renderizado sanitizado, IDs de imagem, relatório de boot frio)
      arquivadas em `reports/POSITRONIC_F40_<data>.md`.
- [x] ADRs atualizados apenas se a execução exigir (ex.: uma decisão nova sobre a
      coexistência porta/instalação nativa gera ADR; caso contrário, nenhuma
      criação de ADR é necessária).
- [x] Nenhuma entrega de F5.F2/F5.F4/F6.3 foi antecipada sem registrar isso
      explicitamente.

## Gates

### G-4.0-A — Reconciliação fechada

Aprovado quando o inventário está com evidência, D2/D4 corrigidos, D3 por ID local,
D1 documentado, HOME/paths/UID/GID validados e compatibilidade, exclusividade,
backup e janela definidos. **Sem este gate, F4.0.2 não começa.**

### G-4.0-B — Prova persistente (o gate que destrava F5.F4)

Aprovado quando **P1–P7** passam na máquina de testes, com poweroff e religamento reais, e o
relatório está arquivado. Este gate é a evidência de que core OCI + HOME durável
+ boot são coerentes; **F5.F4 (installer, `deployment.lock`) e os gates G-R7/G-R15
do plano F5.0** dependem dele, porque não faz sentido aceitar um installer sobre
uma topologia de boot que não foi provada. Sem este gate, F5.F2 e F5.F3 podem
avançar documentalmente, mas nenhum installer deve ser aceito como auditável.
**Status: aprovado em 2026-10-21**, com P1–P7 e relatório [F4.0.2](../../reports/POSITRONIC_F40_2026-10-21.md).

> **Adendo 2026-10-22 — aceite histórico, não disponibilidade.** A
> [auditoria da issue 0023](../../reports/POSITRONIC_ISSUE_0023_2026-10-22.md)
> recalculou os archives e confirmou a cadeia de boot/checkpoints. O atestado
> humano de poweroff que sustenta P5 mantém-se válido; um boot posterior não o
> substitui. A tentativa foi encerrada como `completed` com
> `authority: native` e o host reconciliado por observação, sem repetir
> stop/start. Portanto: **este gate libera documentalmente F5.F4/G-R7/G-R15, mas
> não concede disponibilidade do core OCI, não reabre W.b da issue 0015 e não
> autoriza reutilizar unit, env ou corte desta tentativa.** Ver
> [ADR 0048](../../decisions/0048-proof-lifecycle.md) e o adendo de uso em
> [F5.0](../deprecated/04-POSITRONIC_F5_0_EXECUTION_PLAN.md#adendo--uso-do-aceite-histórico-f40-2026-10-22).

## Riscos e controles

| Risco | Prob./Impacto | Controle |
|---|---|---|
| **R4.0-1 — Ownership e paths do bind** (imagem default 10001; estado pertence ao operador) | Alta / **Alta** | Resolver em F4.0.1: alinhar UID/GID efetivo ao ownership do estado e preparar o HOME do processo; validar seed e paths canônicos em fixture. ACL não satisfaz as verificações de owner/group do seed. Não alterar ownership do estado existente sem decisão explícita; nunca `chmod 0777` ou `chown -R` indiscriminado. |
| **R4.0-2 — Writers concorrentes e colisão de porta** | Média / Média | Parar writers nativos e impedir retorno no boot durante toda a prova. Registrar portas; porta distinta não autoriza compartilhar estado entre servidores ativos. |
| **R4.0-3 — `docker.service` não habilitado no boot** (a lição do sibling: `docker.socket` sozinho não basta) | Média / **Alta** | Unit declara `After/Requires docker.service`; setup verifica habilitação e contexto/Engine de sistema; readiness tem timeout. |
| **R4.0-4 — Colisão entre a unit nova e a ponte MCP (ADR 0046) na hora do boot** | Média / Média | Parar a ponte nativa e impedir seu autostart durante a prova; não conectar o broker nativo ao core OCI nem deixar dois writers no mesmo HOME. |
| **R4.0-5 — Regressão de estado por re-semeadura** (o entrypoint semeia templates e pode tocar arquivos existentes) | Média / **Alta** | Backup de `/home/bill/.positronic` antes da primeira subida; `noclobber` já é garantido pelo código de seed; P3 compara antes/depois; em caso de dano, restaurar do backup (é o mesmo procedimento que ADR 0046 prescreve). |
| **R4.0-6 — Escopo creep: começar a construir o `positronic-iac`/installer dentro de F4.0** | Média / Média | "Out of scope" é explícito; F4.0 entrega o **mínimo** de provisioning (um script de setup + a unit). O installer completo é F5.F4. |
| **R4.0-7 — Confundir `positronic:dev-*` (tag local) com identidade de release** | Baixa / Média | A prova referencia **ID local completo**; a tag `dev-*` fica só como alias de desenvolvimento, coerente com a política de imutabilidade do sibling. |
| **R4.0-8 — O reboot real exigir janela do operador** (interrompe outros produtos do host) | Alta / Baixa | Agendar a janela de reboot com o operador; se não for possível, registrar o gate como parcial (P5/P6 pendentes) em vez de declarar sucesso. |

## Dependências, responsabilidades e evidências

| Etapa | Depende de | Responsável primário | Risco principal | Evidência para avançar |
|---|---|---|---|---|
| F4.0.1 | F3.A, F3.8, ADR 0046 | agente + operador | não destravar a prova por decisões pendentes | inventário + Compose sanitizado + ID local |
| Decisão de paths/UID/GID, exclusividade e janela | F4.0.1 | **operador** | colisão com o nativo | decisão anotada no relatório |
| F4.0.2 P1–P4 | G-4.0-A | agente | ownership do bind (R4.0-1) | container `healthy` + estado preservado |
| F4.0.2 P5–P6 (reboot) | P1–P4 + janela do operador | **operador** (executa o reboot) | daemon não habilitado (R4.0-3) | relatório pós-reboot |
| F4.0.2 P7 (upgrade) | P5–P6 | agente | perda de estado no upgrade | estado preservado por ID local novo |
| G-4.0-B | F4.0.2 completa | agente + operador | gate parcial sem reboot | relatório `POSITRONIC_F40_<data>.md` |

## Critérios globais de conclusão

- O agente **sobe a partir da imagem OCI** em host real, consumindo o estado
  durável do operador, sem depender de instalação nativa para existir.
- O container **sobe sozinho no boot da máquina**, sem login e sem `compose up`
  manual.
- O container **sobrevive a um poweroff + reboot** e volta consistente.
- Stop/start e upgrade por ID local preservam o estado.
- A fronteira de privilégio se mantém: `docker.sock` fora do core; invocação
  MCP pelo core OCI depende de F6.3. A ponte nativa é retomada somente após
  parar o core se ambos usam o mesmo HOME.
- Cada prova tem evidência anexada e datada; nada é aceito por "deve funcionar".

> **Estado em 2026-10-22, após encerramento.** Os critérios acima descrevem o
> que a tentativa de 21/10 demonstrou **naquele corte**, não a topologia
> vigente. O core OCI não é a autoridade actual: a **ponte nativa**
> (`positronic-broker-native.service`) arrancou sozinha no boot de 2026-10-22
> (`Result=success`, `NRestarts=0`, health autenticado em `127.0.0.1:4096`),
> e o `positronic-core.service` foi desabilitado e removido de
> `/etc/systemd/system`. Convivência entre os dois autores do mesmo HOME é
> vedada pela [ADR 0046](../../decisions/0046-mcp-execution-ownership.md); o
> runtime OCI como autoridade permanente é responsabilidade do installer
> F5.0 ([F5.F4](../deprecated/04-POSITRONIC_F5_0_EXECUTION_PLAN.md)) e do executor MCP em
> [F6.0](../deprecated/05-POSITRONIC_F6_0_EXECUTION_PLAN.md).

## Out of scope

- Publicação em registry, `release-manifest.json`, pull anônimo, `publish-image.yml` → **F5.F2**.
- Repositório `positronic-iac`: estrutura/schemas/Compose/CI → **F5.F2**; bootstrap e scripts completos → **F5.F4**.
- `install.sh`/`update-core.sh`/`recover-core.sh`/`preflight.sh` completos e `deployment.lock` → **F5.F4**.
- Doctor, backup/restore, audit com rotação → **F5.F5**.
- Catálogo MCP, `capabilities.lock`, Native MCP Manager, **Trusted Docker executor** e invocação MCP pelo core OCI → **F6.0**.
- Exercício de Memory/Docker com volume → pós-primeira-estável (ADR 0022);
  comparar arquivos offline nesta prova não homologa esse runtime.
- Mudança na ponte MCP nativa (ADR 0046) ou promoção da ponte a caminho canônico.
- Criação de `positronicd`/daemon/PID/socket próprios (proibido por ADR 0003).
- Multi-arquitetura (`linux/arm64`) e macOS nativo.

## Referências

- [Plano F5.0 — Release, IaC, Instalação, Operação, Remoto e Documentação](../deprecated/04-POSITRONIC_F5_0_EXECUTION_PLAN.md)
- [Plano F6.0 — MCP App Store aberta](../deprecated/05-POSITRONIC_F6_0_EXECUTION_PLAN.md)
- [Plano F3 (arquivado — referência da matriz de precedência)](./POSITRONIC_F3_EXECUTION_PLAN.md)
- [ADR 0001 — Fork strategy](../../decisions/0001-fork-strategy.md)
- [ADR 0003 — Server mode](../../decisions/0003-server-mode.md)
- [ADR 0004-ter — MCP local broker](../../decisions/0004-ter-mcp-local-broker.md)
- [ADR 0017 — Global agent runtime](../../decisions/0017-global-agent-runtime.md)
- [ADR 0029 — Exit code preservation](../../decisions/0029-process-exitcode-preservation.md)
- [ADR 0046 — MCP execution ownership / native boot bridge](../../decisions/0046-mcp-execution-ownership.md)
- [Dockerfile do agente](../../../Dockerfile)
- [Compose de referência do core](../../../compose/core.compose.yml)
- [Wrapper de runtime / entrypoint](../../../runtime/entrypoint.ts)
- [Contratos de runtime (secrets, porta, providers)](../../../runtime/common.ts)
- [Build script canônico da imagem](../../../scripts/positronic-docker-build.py)
- [Smoke F3.A (referência; fixture descartável)](../../../tests/docker-smoke.py)
- [Relatório F3.A — Dockerização](../../reports/POSITRONIC_F3_DOCKER_2026-10-19.md)
- [Relatório issue 0015 — ponte MCP nativa validada](../../reports/POSITRONIC_ISSUE_0015_2026-10-20.md)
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
| 2026-10-21 | F4.0.2 iniciada: unit de sistema e helpers locais de corte/backup/restore/fixture, preservação offline, boot e upgrade implementados; testes locais e `systemd-analyze verify` passaram. Runtime real depende do terminal do operador; P1–P7 e G-4.0-B permanecem abertos. |
| 2026-10-21 | F4.0.2 preparação do host concluída: `resume-prepare` revalidou archives por extração limpa no host, reaproveitou o `quick_check` associado ao mesmo hash, confirmou fixture healthy e origem sem delta bloqueante. Ponte nativa mantida `inactive/disabled` sob hold; seis containers autorizados parados; core ainda não instalado/iniciado. Próximo passo: `setup`; P1–P7 e G-4.0-B continuam abertos. |
| 2026-10-21 | Primeira subida da unit: preflight passou e o core ficou healthy, mas `ExecStartPost` falhou porque `docker top -eo uid,gid,comm` não incluía o PID requerido pela API Docker. Core parado; observação pós-execução passou (zero mudanças inesperadas no estado; HOME sem delta). Corrigido para `pid,uid,gid,comm`, novo hash fixado com recibo privado e preflight passou. Unit continua habilitada/failed até reset + nova partida; P1–P7 e G-4.0-B abertos. |
| 2026-10-21 | Após restart, `ready` passou; `before-boot` encontrou comparação de IDs curtos de `docker ps -q` contra IDs completos do Compose. Corrigido para `docker ps --no-trunc -q`; observação pós-start passou, hash fixado com recibo privado e `preflight` passou com o core ativo. `before-boot` ainda precisa ser repetido no terminal para P1–P4; P5–P7 e G-4.0-B permanecem abertos. |
| 2026-10-21 | `before-boot` passou P1–P4: health autenticado, versão/UID/GID/mounts/socket, preservação do estado sem deltas inesperados e ciclo stop/start; HOME sem alterações. Unit `active (exited)`, agente healthy. P5 requer comando explícito para poweroff; P6/P7 e G-4.0-B abertos. |
| 2026-10-21 | F4.0.1 concluída: após bloquear a ponte nativa e parar seis containers Percival com mounts RW sobre o HOME, a quiescência passou; backup durável e restore por hash/bytes/ownership/modos/symlinks verificados; 14 SQLite passaram `quick_check`; core candidate ficou healthy sobre cópia com projeto aprovado somente leitura e preservou journals, estado, policy e payloads de identidade. Compatibilidade atual e status do G2 diferido conferidos. G-4.0-A fechado; G-4.0-B aberto. Poweroff permanece sujeito a comando explícito. |
| 2026-10-21 | Pós-prova: operador retomou a ponte nativa (`enabled/running`); gateway/broker Percival voltaram `healthy` e os quatro MCPs originais foram restaurados. Como houve retomada de writers depois do snapshot, F4.0.2 exige novo corte e backup. |
| 2026-10-21 | Revisão conjunta dos três planos: boot de sistema incorporado em F5.F3; `deployment.lock` mantido em F5.F4; ID local distinto de digest OCI; HOME/paths/UID/GID e seed conferidos no código; writers exclusivos, compatibilidade/G2, backup e recuperação anteriores à prova. Memory/Docker não homologada por comparação offline. Links e numeração corrigidos; nenhum runtime executado ou gate fechado. |
| 2026-10-21 | Pós-boot: operador confirmou poweroff completo e religamento físico. O observador registrou novo boot, ativação da unit antes de `multi-user.target`, container healthy/autenticado antes da observação e nenhum start pelo observador. P5 passou. P6 passou: zero adições/remoções/diferenças inesperadas; sete mudanças somente em heartbeats, logs, WAL/SHM, dispatcher e schedules; identity, journals, journal-state, memory, MCP, skills, policy, state, agents e goals preservados. Evidência privada em `~/.local/share/positronic/f40/proof-20261021T213615359124Z/{p5-observed.json,p6-summary.json,post-boot.json}`. |
| 2026-10-21 | P7: primeira candidata foi rejeitada antes de tocar o estado porque o worktree herdou `umask 077` e empacotou `entrypoint.ts` como `0600`. Reconstruída em worktree temporário com modos Git; candidata limpa `sha256:2a85d512b0d8fd848fa2edb3a009b45b2ed0c04a9c08ca2ac116c0f21495b55b`, commit `f699f311d224dd2ad7cccf8a6c1191cf196d2888`, `entrypoint.ts` `0644`. Tentativa de upgrade parou ao solicitar `sudo` interativo, antes de criar backup ou parar o core; core antigo continua healthy, Compose segue no ID antigo e writers nativos permanecem pausados. P7 e G-4.0-B abertos; executar no terminal do operador conforme relatório F4.0.2. |
| 2026-10-21 | P7 passou no terminal do operador: backup pré-upgrade de state/HOME criado e restore validado; fixture candidata healthy; Compose trocado para `sha256:2a85d512b0d8fd848fa2edb3a009b45b2ed0c04a9c08ca2ac116c0f21495b55b`. Core final healthy/autenticado, UID/GID aprovados, mounts corretos e `docker.sock` ausente. Comparação: zero adições/remoções/diferenças inesperadas, cinco alterações operacionais e HOME sem delta; imagem anterior `sha256:86a81e1f1ac5ff632ea0cf23ad70793d3cfdcd789211c16afd235c5edd21a8f0` retida. Recuperação documentada no runbook. G-4.0-B aprovado; F4.0.2 concluída. Corrigido pós-prova o `umask` de `build-upgrade`, que havia tornado o entrypoint da primeira candidata ilegível. |
| 2026-10-21 | Criação inicial como F3.6, renumerada para **F4.0** na mesma data após verificação de que a série F3.1–F3.8 já estava integralmente em uso no plano F3 arquivado. Cascata: **F4.0** (esta fase) → **F5.0** (antigo F4) → **F6.0** (antigo F5); documentos em `plans/closed/` e `reports/` preservam a numeração histórica. Conteúdo: F4.0.1 (reconciliação: inventário + desvios D1–D7, corrigindo D1–D4) e F4.0.2 (prova em container persistente, unit **system-level**, reboot real, P1–P7). Persistência reaproveita `/home/bill/.positronic` (padrão do sibling `~/.nanobot`). Escopo da IaC limitado ao mínimo; `positronic-iac` completo, publicação, installer e executor MCP permanecem F5.0/F6.0. Sem execução de build/runtime nesta revisão. |
| 2026-10-22 | Issue 0023 e [ADR 0048](../../decisions/0048-proof-lifecycle.md) introduziram o ciclo de vida de tentativa (selo imutável por commit, bundle confiado, encerramento terminal). A tentativa de 21/10 foi encerrada como `completed` com `authority: native` e o host reconciliado por observação; a auditoria recalculou os quatro archives sem divergência. G-4.0-B e P1–P7 permanecem **aceites históricos**, não disponibilidade do core OCI nem reutilizáveis por F5.F4. Reboot real de 2026-10-22 validou em boot real a correção de ordenação da [ponte nativa](../../../systemd/positronic-broker-native.service) (`After=docker.service`): arrancou 5 s antes do `docker.service` e ainda assim reportou `Result=success`, `NRestarts=0`. O `positronic-core.service` foi desabilitado e removido de `/etc/systemd/system`; a ponte nativa é a autoridade actual. Corrigida a leitura anterior de que o relatório `POSITRONIC_F40_2026-10-21.md` não existia: existe e contém o adendo de 22/10. Plano arquivado em `closed/`; F5.0/F6.0 seguem activos. |

## Adendo — auditoria e ciclo de vida (2026-10-22)

A [issue 0023](../../issues/closed/0023-f402-cancelled-by-input-drift-and-reboot.md)
distingue G-4.0-B histórico do preflight operacional. A auditoria confirmou
P1–P7, cadeia de boot/InvocationID, atestado humano e hashes atuais dos quatro
archives contra os recibos. Não houve nova extração. O aceite permanece
histórico; a topologia local foi devolvida ao nativo e não permite continuar
o corte antigo. Não repetir F4.0.2 apenas para regularizar seu ponteiro.

A [ADR 0048](../../decisions/0048-proof-lifecycle.md) e o [runbook revisado](../../guides/deprecated/f40-core-host-proof.md)
fixam bundle por commit, baseline da tentativa, transição de upgrade sem
alterar a preparação original e encerramento com handoff verificável. Nova
homologação exige outro bundle/corte e janela operacional. Estado atual,
testes e classificação final estão no [relatório 0023](../../reports/POSITRONIC_ISSUE_0023_2026-10-22.md).
Boot nativo com MCP e W.b continuam pertencendo à issue 0015.

### Topologia verificada em 2026-10-22

O que a [ADR 0048](../../decisions/0048-proof-lifecycle.md) não fixa é o estado
efectivo do host depois do encerramento. Registado aqui para que o arquivo não
seja lido como uma topologia ainda em vigor:

- **Autoridade vigente:** `positronic-broker-native.service` (`enabled`,
  `active (running)`, `Result=success`, `NRestarts=0`), servindo em
  `127.0.0.1:4096` com health autenticado. Arrancou no boot de 2026-10-22
  **5 s antes** do `docker.service` e mesmo assim passou o preflight — é a
  validação em frio da correcção `After=docker.service` +
  `TimeoutExpired` contabilizado como Engine em subida. Sem o hold de prova
  (drop-in `90-f40-proof.conf` ausente).
- **Unit OCI:** `positronic-core.service` desabilitada e removida de
  `/etc/systemd/system`; o container `positronic-core-agent-1` foi removido. As
  imagens candidatas (`2a85d512…`, `86a81e1f…`) e o template versionado
  [`positronic-core.service`](../../../systemd/positronic-core.service) preservam-se
  para F5.F4.
- **MCPs:** seis `positronic-mcp-*` reconstruídos pelo broker após o reboot
  (IDs novos a cada arranque — execução efémera por chamada), a par dos seis
  `percival-mcp-*` do gateway Nanobot. A de-duplicação entre os dois brokers
  está por decidir; ver
  [análise](../../reports/POSITRONIC_MCP_DUPLICATION_ANALYSIS_2026-10-22.md).
- **Bloqueio estrutural para MCP no core OCI:** inalterado — sem
  `docker.sock`, `read_only` e `cap_drop: ALL`, o core não pode gerir MCPs;
  depende de [F6.3](../deprecated/05-POSITRONIC_F6_0_EXECUTION_PLAN.md).
