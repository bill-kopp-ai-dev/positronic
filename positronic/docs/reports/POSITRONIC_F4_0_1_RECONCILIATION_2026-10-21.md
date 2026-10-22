# F4.0.1 — Reconciliação

- **Data:** 2026-10-21
- **Estado:** F4.0.1 concluída; backup durável, restauração e core saudável sobre cópia verificados. G-4.0-A fechado; G-4.0-B aberto e F4.0.2 aguarda comando explícito para sua janela de poweroff.
- **Plano:** [F4.0.1](../plans/closed/POSITRONIC_F4_0_EXECUTION_PLAN.md#f401--reconciliação) (arquivado em 22/10/2026).
- **Anexos sanitizados:** [f401-2026-10-21](./f401-2026-10-21/). Backups e manifests com nomes privados ficam fora do Git.

## Candidata e desvios D1–D4

| Item | Resultado e evidência |
|---|---|
| Imagem | ID local `sha256:86a81e1f1ac5ff632ea0cf23ad70793d3cfdcd789211c16afd235c5edd21a8f0`; alias `positronic:dev-27ca3d0fa0e6`. Não é uma declaração de publicação em registry. |
| Origem | Commit `27ca3d0fa0e6bc29083688fac18a3d8608b8e066`, worktree limpo, `dirty: false`, build canônico `positronic-docker-build.py`. [Proveniência](./f401-2026-10-21/build-record.json.gz), [log](./f401-2026-10-21/build.log.gz). |
| Identidade | [Image inspect](./f401-2026-10-21/image-inspect.json) e [version --json](./f401-2026-10-21/version.json.gz) coincidem em commit/versão; arquitetura `amd64`, usuário padrão `10001:10001`, efetivo no overlay `1000:1000`. [Resumo](./f401-2026-10-21/candidate.json). |
| Debian | Snapshot `20261018T000000Z`; bases fixadas por digest na proveniência, [pacotes](./f401-2026-10-21/debian-runtime-packages.tsv) e [índices](./f401-2026-10-21/debian-runtime-indices.sha256) extraídos da imagem. |
| D1 | `server` documentado como contrato público do entrypoint; traduz internamente para `serve --hostname 0.0.0.0 --port $POSITRONIC_SERVER_PORT`. |
| D2/D4 | [Overlay de host](../../compose/core.host-test.override.yml) adiciona `no-new-privileges:true` e rede explícita `core` / `positronic-f40-core`. A bridge nomeada não restringe egress. O Compose canônico permanece como referência de HOME novo. |
| D3 | [Compose real renderizado](./f401-2026-10-21/compose.json) usa o ID completo acima e `pull_policy: never`. Configuração local privada: `/home/bill/.local/share/positronic/f40/compose.env`. |

O primeiro build de HEAD falhou porque sete fontes da correção já commitada
da issue 0018 (`583d34e687`) não estavam refletidas no catálogo. A revisão
confirmou exatamente esses sete deltas; o commit `27ca3d0fa` atualiza os
patches e hashes, sem alterar lógica de produção. O verificador passou
com 26 patches e a imagem foi construída em worktree isolado limpo.

O Engine do contexto `default` está acessível por comandos Docker diretos:
versão `29.9.1`, driver `overlayfs`. [Evidência](./f401-2026-10-21/docker-info.json).
O operador confirmou no terminal que `docker.service` está `enabled/active`
e `Linger=yes`. O socket ausente de Docker Desktop não bloqueia este
deployment. O barramento systemd segue indisponível para os comandos desta
sessão; operações da unit são executadas pelo operador com script revisável.

## HOME, paths e autorização

| Domínio | Origem no host | Destino no container | Acesso |
|---|---|---|---|
| HOME do processo | `/home/bill/.local/share/positronic/f40/process-home` | `/home/bill` | RW; preparado `1000:1000`, `0700` |
| Estado durável | `/home/bill/.positronic` | `/home/bill/.positronic` | RW somente na futura F4.0.2, com exclusividade |
| Projeto autorizado | `/home/bill/Projects/cevap-unesp` | mesmo path | somente leitura; autorizado explicitamente pelo operador nesta sessão |
| Senha existente | `/home/bill/.config/positronic/server-password` | `/run/secrets/server_password` | secret somente leitura; arquivo `1000:1000`, `0600`; valor não registrado |

`HOME=/home/bill`, `POSITRONIC_HOME=/home/bill/.positronic`,
`POSITRONIC_PROJECTS=/home/bill`, cwd `/home/bill`. XDG data/config/state/cache
e TMPDIR usam a raiz de estado conforme o wrapper. O pai `Projects` do
HOME preparado só expõe a raiz aprovada. Não se monta o HOME pessoal inteiro.
Estado, identidades, paths persistidos e grants não são reescritos.

A porta escolhida é `127.0.0.1:14096 → 4096`, distinta da porta nativa
`4096`. O Compose renderizado conserva `read_only`, `cap_drop ALL`,
`init`, `restart: unless-stopped`, secret e ausência de `docker.sock`.
O overlay usa `!override` para substituir integralmente a mount de HOME
da referência; a versão local do Compose aceita e renderiza essa sintaxe.

O operador confirmou que a janela de poweroff de **F4.0.2** só começa após
um comando explícito seu, com fixture, backup e recuperação verificados.
Esta execução de F4.0.1 não autoriza disparar o poweroff.

## Inventário e compatibilidade

A raiz de estado é `1000:1000`, modo `0700`. Estão presentes
`identity/`, `journals/`, `journal-state/`, `memory/`, `mcp/`,
`runtime/{data,config,state,cache,tmp}`, `global-skills/`,
`policy.json` e `state.json`, além de `agents/`, `dream/`,
`goals/`, `heartbeats/`, `logs/` e `schedules/`. Os diretórios
principais são `0700`; policy/state são `0600`. Não houve alteração
de ownership nem conteúdo desse HOME.

`state.json` aponta para `/home/bill/Projects/cevap-unesp`, preservado
pelo mapeamento. Há uma exceção de ownership em `mcp/data/notes-vault`
(observada como `65534:1000`, `0770` nesta sessão); o seed não
percorre esse domínio e a prova do core não invoca MCP. A restauração
do backup deve preservar os proprietários originais, sem `chown -R`.

O [preflight somente leitura](./f401-2026-10-21/preflight-readonly.json)
não encontrou os legados bloqueados pelo entrypoint
(`JOURNAL.md`, `journals/global/JOURNAL.md`) nem os arquivos alternativos
`runtime/config/opencode/{config,config.json,opencode.json}`.
Todos os destinos de seed já existentes têm tipo, UID/GID e modos seguros.
Apenas a configuração canônica `opencode.jsonc` está ausente: seu seed tem
o mesmo SHA256 do arquivo efetivo da instalação nativa,
`positronic/opencode.example.jsonc`. Essa criação futura deve ser coberta
pelo backup. `POSITRONIC_JOURNAL_OKF=1` mantém o opt-in nativo existente.

O G2 histórico de F3.0.5 foi diferido sob ADR 0047. A reconciliação atual
não fecha esse aceite nem reconstrói arquivos legados removidos em outubro.
Ela verifica compatibilidade atual, quiescência, backup do corte atual e
recuperação em cópia; não faz importação, conversão ou backfill.

## Validação em fixture

[Resultado](./f401-2026-10-21/fixture-result.json) e
[Compose da fixture](./f401-2026-10-21/fixture-compose.json):

- Estado e projeto sintéticos, imagem real por ID, UID/GID `1000:1000`.
- Servidor saudável antes/depois de reinício; 14 assets semeados com ownership/modos corretos.
- Personalização e modo `0400` preservados; ausência de segundo nível `.positronic`.
- Escrita no projeto recusada com `EROFS`; root somente leitura e sem socket Docker.
- Container e rede removidos após a validação.
- Nove testes existentes do helper de seed passaram na primeira execução; não houve alteração no helper C.

O helper de snapshot também capturou e restaurou o estado sintético:
bytes, estrutura, UID/GID, modos e symlinks coincidiram, e três bancos
SQLite restaurados passaram em `quick_check`.

Depois do corte real, a candidata foi iniciada sobre a restauração privada do
estado durável, com HOME separado, secret sintético e rede interna sem egress.
O servidor ficou `healthy` como UID/GID `1000:1000`, usando o path original do
projeto aprovado em bind somente leitura. `read_only`, `cap_drop ALL`,
`no-new-privileges`, ausência de `docker.sock`, porta loopback e política de
restart `no` foram conferidos no container. Container e rede foram removidos.
O entrypoint criou na cópia o `runtime/config/opencode/opencode.jsonc` ausente
com seed esperado e artefatos de execução em logs, audit, heartbeat, schedules
e SQLite/WAL. Nenhum arquivo/payload de identidade, journal, estado, policy,
Memory ou MCP mudou; apenas o diretório vazio `identity/versions` foi criado.
Os 14 SQLite válidos passaram `quick_check` novamente após a prova. O diff
sanitizado registra sete caminhos adicionados e sete alterados, todos na cópia.

O conteúdo durável real permaneceu igual ao manifesto do corte após a validação.
O archive e os manifests completos ficam somente no diretório privado
`~/.local/share/positronic/f40/backups/20261021T210426Z`; no Git estão apenas
resumos sanitizados, sem nomes de arquivos privados nem conteúdo do HOME.

## Exclusividade, backup e recuperação

A instalação nativa tem versão
`0.1.0-native.e287dd106740.2d13d3da10b7`, configuração em
`~/.config/positronic/native.json`, binário fixado por SHA256 na release
`~/.local/share/positronic/native/8c69843b390cf26d/` e porta `4096`.
O hash do binário e o ID do Engine fixado coincidem com os atuais.
O operador observou a ponte `enabled`, `failed`, `ExecMainStatus=78`.
[Evidência inicial](./f401-2026-10-21/host-observed.json). Não se atribui
causa definitiva à falha apenas pelo código de preflight.

O [script de host](./f401-2026-10-21/host-pause.py) salva a configuração
original e o estado de boot em diretório privado, desabilita/para a ponte
e acrescenta somente um drop-in reversível `90-f40-proof.conf`.
O operador executou a pausa. A primeira quiescência apontou quatro MCPs
Percival com bind RW de `/`, logo acessíveis a `/home/bill/.positronic`;
com autorização do operador, também foram parados o gateway e o broker do Percival
para impedir novas chamadas que recriassem os MCPs. Depois disso, a varredura
encontrou zero processos bloqueantes, zero erros de inspeção e zero containers
RW sobrepostos. Os seis containers foram confirmados `exited`; os quatro MCPs
têm restart policy `no`.
Enquanto existe `~/.local/share/positronic/f40/native-writers-paused`,
a condição do drop-in impede retorno da ponte inclusive após reboot.
O script identifica processos locais relevantes, descritores graváveis
e mounts Docker RW que se sobreponham ao estado; bloqueios impedem o corte.

O [helper de snapshot](./f401-2026-10-21/snapshot.ts) deve executar com
a origem montada **somente leitura**, sem rede nem socket Docker, guardando
archive/manifests privados fora do HOME alvo. Inclui SQLite e sidecars,
identidade, journals, Memory, MCP, config, policy e demais domínios duráveis.
Exclui somente descendentes de `runtime/tmp` e `runtime/cache`,
preservando esses diretórios e mantendo os dados originais no local.
Esses descendentes são descartáveis no contrato XDG; não são apresentados
como parte do backup. O HOME preparado fora de `.positronic` também
precisa de baseline para recuperação.

A captura real contém 9.764 entradas, incluindo 7.981 arquivos e 6.948.812.364
bytes lógicos. Os manifests anteriores e posteriores coincidiram; o SHA256 do
archive é `eea3099f4de8fea1d60f1a250b0a813294537d5482651cb2d3545fd16b40e681`.
A extração em diretório isolado coincidiu em bytes, estrutura, owner, group,
modos e symlinks; os 14 bancos SQLite válidos passaram `quick_check` (dois
arquivos vazios foram preservados). Uma nova comparação confirmou que a origem
permaneceu inalterada. O baseline privado do HOME preparado tem três diretórios
e nenhum arquivo. Nenhum SQLite da origem foi aberto, reparado ou migrado.

O preflight presente e o status do G2 histórico foram conferidos. Não há
`JOURNAL.md` legado ou config alternativo bloqueador; a configuração canônica
ausente foi criada somente na cópia. O aceite F3.0.5/G2 permanece diferido sob
ADR 0047 e não é reivindicado por esta fase.

Para retomar a instalação nativa, parar/remover antes qualquer core OCI que
monte o estado RW e executar `host-pause.py resume` no terminal do operador.
Ele confere exclusividade, remove somente seu drop-in/hold, recupera a
habilitação anterior e inicia a ponte. Se a ponte voltar a falhar em
preflight, investigar o diagnóstico preservado antes de alterar seu config.

Se houver dano após F4.0.2, manter todos os writers parados, preservar o estado
pós-falha em outro corte e validar a extração do backup em diretório novo.
Comparar/delimitar os domínios afetados e reconciliar qualquer delta antes
de uma restauração no alvo. Não sobrescrever automaticamente todo o HOME
com snapshot anterior. Se a instalação nativa for retomada antes da prova,
será necessário outro corte e backup após pausar novamente.

**Estado operacional após a prova:** o operador executou `host-pause.py resume`;
a unit nativa voltou `enabled/running`. Gateway e broker Percival foram
restaurados e estão `healthy`; os quatro MCPs Percival originais também estão
em execução. A retomada da ponte iniciou ainda seis containers MCP Positronic.
[Resumo sanitizado](./f401-2026-10-21/host-restoration.json). Como writers
foram retomados após o snapshot, F4.0.2 precisa repetir pausa, corte e backup
imediatamente antes da primeira escrita no estado real.

G-4.0-A foi fechado após as verificações acima. G-4.0-B segue aberto; não houve
core OCI sobre o estado real, unit system-level de boot, poweroff ou reboot.
