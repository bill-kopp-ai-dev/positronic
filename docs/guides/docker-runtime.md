# Imagem OCI local — F3.A

> **Direção atual:** a [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo. Este documento conserva histórico OCI e
> informações para instalações Docker existentes; não é
> o procedimento de uma instalação nativa. A integração e a recuperação têm
> limites registrados nos planos e nas evidências por ambiente. Servidores MCP e Percival
> continuam em Docker; a IaC do agente será revista após a refatoração.
>
> Na implantação Docker qualificada, a [ADR 0055](../../positronic/docs/decisions/0055-trusted-host-docker-access.md)
> autoriza acesso administrativo direto ao Engine. Identifique a implantação
> efetiva antes de operar; evidências históricas constam no [plano](../../positronic/docs/plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md).

> `image_build` e `image_remove` foram retirados dos runners do agente.
> Docker geral é executado pelo shell; `positronic mcp maintenance` continua
> sendo a via tipada
> para recibos, scan/SBOM, autorização e remoção managed.

> Contrato da imagem OCI de referência e registro histórico F3.A/F4.0.
> A migração operacional inicial de 2026-11-05 está no
> [plano de migração nativo→Docker](../../positronic/docs/plans/closed/2026-11-04-native-to-docker-migration-plan.md);
> o corte de acesso direto atual está registrado na P7 acima.
> Qualificação e remediação de código Stage-2 estão registradas no
> [plano Stage-2](../../positronic/docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Build/instalação nativa: [instruções atuais](../../AGENTS.md#native-release-build-and-installation);
> build OCI: `python3 positronic/scripts/positronic-docker-build.py --output /tmp/<../diretorio-unico>`
> no monorepo, sem submódulo; MCP: [contrato atual](../../packages/positronic-mcp-docker/README.md).

Publicação VCS do agente é uma concessão host independente das receitas de
imagens: `positronic mcp vcs`, sob `POSITRONIC_EXECUTOR_VCS_POLICY_FILE`.
Chaves SSH permanecem no host e hooks rodam em snapshot isolado sem secrets.
Contrato/configuração em [MCP README](../../packages/positronic-mcp-docker/README.md#host-vcs-publication-0031),
fronteira na ADR 0054 e qualificação no [plano 0031](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md).
Não habilitar ou declarar implantação com base apenas na presença do código.

Na versão implementada no checkout, consulte `runtime_capabilities` para o
projeto e o suporte do executor antes de usar `vcs_preflight` ou
`positronic mcp vcs preflight`. A leitura autorizada por projeto/repositório/ref
inspeciona o hook no commit alvo e dependências no host, sem executar checks,
sondar o remoto, reservar ref ou alterar policy. `requirementsState: ready`
significa apenas requisitos observados disponíveis. `blocked` identifica os
requisitos conhecidos; `unknown` indica inspeção incompleta. Executor antigo
pode não oferecer a operação; ausência de campos em recibos antigos é normal.
`runtime_policy_get` apresenta `checksSummary` seguro e alternativas
selecionáveis; não altera o perfil. Uma mudança de perfil exige decisão própria.
Após perda de resposta de uma operação durável, consulte `vcs_operation` com
o pedido original antes de considerar qualquer nova tentativa. A qualificação
local e seus limites estão no [plano VCS](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md).


Na implementação histórica descrita no plano 0033, saídas de `image_build` recebem nome reservado, manifesto e referência
local verificada. `localBases` declara jobs produtores do mesmo projeto;
remoção tem recibo durável e separa tag retirada de conteúdo remanescente.
Implantar executor e agente compatíveis; executores antigos não anunciam esse
suporte. Store/driver, restrições e qualificação estão no
[plano 0033](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md).
Não interpretar `--network none` de RUN como isolamento de toda a build.

Na candidata histórica F3.A de 2026-10-19, `linux/amd64`, UID/GID
`10001:10001` e Bun `1.3.14` eram os parâmetros registrados, com origem no
gitlink `source/opencode`. F3.8 revalidou o layout monorepo posteriormente;
o build atual usa Bun 1.4.2 e a origem e o registro exigidos pelo script.
[Relatório histórico](../../positronic/docs/reports/POSITRONIC_F3_DOCKER_2026-10-19.md).

## Build e procedência

```bash
python3 positronic/scripts/positronic-docker-build.py --output "/tmp/positronic-oci-$(date -u +%Y%m%dT%H%M%SZ)"
```

Na versão histórica F3.A, o script inicializava o submódulo pelo gitlink e
exigia HEAD alinhado e worktrees limpos. Executava `docker buildx build --platform
linux/amd64 --load -f positronic/Dockerfile -t positronic:dev-<../commit> .`
com versão/commit/fork/hash das fontes explícitos. Não usa `update --remote`.
Docker Engine/buildx e Python 3 eram ferramentas do host de build. O monorepo
atual não usa submódulo; consulte o script e as instruções de release vigentes
para qualquer operação autorizada na implantação Docker ainda existente.

`--allow-dirty` produz somente build de trabalho, com `dirty`/hash na tag
e versão. Guarda patches binários, hashes dos arquivos novos e status fora
do contexto. A saída contém `build-record.json`, `build.log`, patches/status
e `image-inspect.json`. Publicação e manifesto de release pertencem a F4.

O agente recebeu em 2026-11-06 descoberta dinâmica e tools nativas para as
concessões do executor host. A lista histórica era `runtime_capabilities`,
`vcs_status`, `vcs_publish`, `vcs_operation`, `image_build`, `image_scan`,
`image_job`, `image_authorize` e `image_remove`; P4 removeu `image_build` e
`image_remove` dos runners de código, ainda sem instalar essa versão.
Configuração da ponte, grants, permissões da sessão e saúde remota são estados
distintos; Docker Engine e chaves SSH continuam no host. Não é necessário
montar socket Engine ou copiar chaves para o container. A CLI continua
suportada. Uma resposta perdida é recuperada pelo requestId da chamada
persistida, sem reenviar publicação/build automaticamente. Contrato, provas e
estado de implantação estão no [plano de descoberta](../../positronic/docs/plans/closed/POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md).
Nas operações registradas, selecione explicitamente o projeto para consultar
capabilities, sobretudo em sessão global. O registro do projeto resolve o root
host e seu escopo de permissão; a receita resolve separadamente o root OCI de
execução. Repositório, receita e diretório ativo não são fallbacks para a
identidade do projeto.
`build/origin.json` fixa a base upstream observada; o script verifica sua
ancestralidade e registra SHA-256 do delta base→fork, além dos hashes dos
patches de dependências. Isso não substitui o catálogo/auditoria de F3.8.

As [bases](../../positronic/docs/reports/docker-bases.md) são fixadas por digest amd64. Pacotes adicionais
vêm do snapshot Debian assinado fixado em `positronic/build/debian-snapshot.txt`;
o build atualiza também os pacotes herdados da base. Versões instaladas e hashes
dos índices ficam em `/opt/positronic/build/`. O lock é instalado com
`--frozen-lockfile --ignore-scripts` e conferido antes/depois. Não se executam
Husky, downloads Electron/node-gyp ou postinstall: os pacotes fixados já
fornecem as bibliotecas nativas selecionadas, auditadas com ELF/ldd no build
e contra as bibliotecas do runtime. O build upstream usa `--skip-install`.

O snapshot público de [models.dev](https://models.dev/api.json), obtido em
2026-10-19, está em `positronic/build/models.dev.json.gz`, com gzip sem
timestamp. SHA-256 descomprimido:
`77882dd4f156383142829de36a27736f14cd26f9ab982438dc2c1f232d9db1e5`.
O build lê esse arquivo. O runtime mantém o refresh upstream do catálogo;
`OPENCODE_DISABLE_MODELS_FETCH=true` o desativa, como nas fixtures.

A versão é `0.1.0-dev.<../commit>`; o canal compilado `positronic-oci` bloqueia
upgrades automáticos, CLI e HTTP independentemente de overrides de env.
Para contornar a colisão de chunks observada no Bun 1.3.14, o build OCI
desativa code splitting; workers continuam embutidos. A Web UI upstream
não é embutida: TUI e APIs HTTP são as superfícies homologadas.

Inputs fixados não constituem promessa de identidade bit a bit. Timestamps
de camadas/atestados BuildKit e metadados do compilador podem variar; o
registro identifica o image ID efetivo. Endereços ASLR de `ldd` são normalizados.

## Entrypoints e execução

| Após o nome da imagem | Comportamento |
|---|---|
| Ausente, `server`, `serve` ou `cli serve` | Serviço autenticado, `0.0.0.0:4096` |
| `run [argumentos]` | TUI; não é o comando upstream de prompts |
| `version [--json]` | Metadados; sem seed/import do core e sem HOME gravável |
| `projects ...`, `skill ...`, demais comandos | Encaminhamento ao CLI com argumentos/status preservados |
| `cli run ...` | Comando upstream de prompts |

`execve` preserva terminal, sinais e status. Usar `--init` para coleta de
filhos. SIGTERM no serviço fecha listener e instâncias; prazo ensaiado de
10s. Health só se aplica ao serviço; CLI/TUI usam `--no-healthcheck`.
Erros do wrapper: upgrade `69`, seed `73`, preflight `78`. Códigos do core,
inclusive `2`/`4`, são preservados; configuração inválida falha no leitor
estrito real, sem fallback para defaults.

`server` é o contrato público do entrypoint da imagem, usado também por
`command: [server]` no Compose. O wrapper traduz esse alias internamente para
`serve --hostname 0.0.0.0 --port "$POSITRONIC_SERVER_PORT"`; `server` não é
um subcomando próprio do core upstream.

```bash
docker run --rm --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges:true --network none \
  positronic:dev-<../commit> version --json

docker run --rm -it --init --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges:true --no-healthcheck \
  --mount type=bind,src=/srv/positronic/home,dst=/home/positronic \
  positronic:dev-<../commit> run

docker run -d --name positronic --init --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  --mount type=bind,src=/srv/positronic/home,dst=/home/positronic \
  --mount type=bind,src=/srv/positronic/secrets/server_password,dst=/run/secrets/server_password,readonly \
  positronic:dev-<../commit> server
```

Os exemplos pressupõem HOME **novo e preparado**, dono 10001:10001, modo
0700, e secrets legíveis por esse usuário, modo 0400/0600. O entrypoint
diagnostica ownership/modos incompatíveis sem corrigi-los. HOME legado
exige preflight/G2; instalação/Compose/backup são F4. Nenhum exemplo publica
portas. Para acesso pelo host, a opção explícita
`--publish 127.0.0.1:4096:4096` expõe somente loopback.

O agente inclui Docker CLI/Buildx/Compose e recebe o socket Unix do Engine na
instalação qualificada, conforme a ADR 0055. MCPs gerenciados continuam sem o
socket; o executor host autenticado permanece para VCS, policy e manutenção
tipada. Isso qualifica esta instalação local, mas não conclui a distribuição
geral F5.0 nem a App Store/Native MCP Manager F6.0.
Shell, Git, CA, ripgrep, libc/libstdc++/libgcc e libcrypto
são dependências da imagem; Python, Node/npm e toolchains de projetos
externos não integram o runtime homologado.

## HOME, seed e assets

HOME default `/home/positronic`; raiz `$HOME/.positronic`; projetos
`$HOME/Projects/<../nome>`. Overrides absolutos HOME/`POSITRONIC_HOME`/
`POSITRONIC_PROJECTS` exigem mounts e ownership próprios. O último é o
**pai** de `Projects`. XDG data/config/state/cache e TMPDIR são definidos
em `$POSITRONIC_HOME/runtime/{data,config,state,cache,tmp}` antes do core.
`EDITOR`/`VISUAL` e XDG originais (`POSITRONIC_EDITOR_XDG_*`) são preservados.
Produto imutável: `/opt/positronic`. Logs operacionais: stdout/stderr;
logs/audits de arquivo permanecem nos paths canônicos do HOME, incluindo
`runtime/data/opencode/log/` e `.positronic/logs/audit.jsonl`.

Para a prova F4.0, `compose/core.host-test.override.yml` substitui a mount
da referência por um HOME de processo preparado, mais a raiz de estado no
destino `/home/bill/.positronic`. Preserva `HOME=/home/bill`,
`POSITRONIC_PROJECTS=/home/bill` e cwd `/home/bill`, com UID/GID efetivos
1000:1000. O projeto autorizado `cevap-unesp` é uma mount separada somente
leitura; o HOME pessoal completo não é montado. A referência canônica
continua usando HOME novo com o UID/GID padrão da imagem.

O overlay requer suporte do Compose à tag `!override`; sua renderização
foi verificada na versão local. A configuração privada da máquina fica em
`/home/bill/.local/share/positronic/f40/compose.env`, com imagem fixada pelo
ID local completo e porta do host 14096. Para conferir o resultado:

```bash
docker compose --env-file /home/bill/.local/share/positronic/f40/compose.env \
  -f positronic/compose/core.compose.yml \
  -f positronic/compose/core.host-test.override.yml config
```

O gate histórico G-4.0-A exigia exclusividade, backup e recuperação verificados
antes do primeiro start com o estado real. O relatório F4.0.1 anteriormente
referenciado não está disponível neste checkout; consulte o [plano F4 arquivado](../../positronic/docs/plans/closed/POSITRONIC_F4_0_EXECUTION_PLAN.md)
para o registro disponível, sem presumir que substitua o relatório ausente.

`assets.json` enumera origens/destinos/hashes. O launcher verifica todos
antes de semear identidade, policy, skills e config. O helper C/Linux usa
descritores retidos dos ancestrais, `openat`/`mkdirat` com `O_NOFOLLOW`,
validação de UID/GID/modos, temporário 0600, SHA-256/fsync e `linkat`
exclusivo. Diretórios novos são 0700. Personalizações seguras preservam
bytes/modos/ownership/mtime. Symlinks, tipos inseguros e troca de ancestral
recusam o start. Atomicidade é por arquivo; reexecução completa ausentes.
Temporários de uma execução interrompida não são removidos por varredura.

O helper usa libc/OpenSSL libcrypto sem privilégios adicionais. `seedSkill`
da imagem usa o mesmo helper via `POSITRONIC_SEED_HELPER`. O launcher dev
e o fallback de seed de fontes ficam fora desta homologação.

Config efetivo: `runtime/config/opencode/opencode.jsonc`, preservado se
existente. Arquivos alternativos `config`, `config.json` ou `opencode.json`
geram diagnóstico de consolidação explícita; o seed não muda sua precedência.
O JSONC revisado só anuncia leitores reais. Recall/Dream, Heartbeat, MCP,
Journal OKF e manutenção permanecem desligados/opt-in. Seed não fabrica
Memory, ACL, revisões, índices, outbox, notas ou `JOURNAL.md`.

Templates de projeto usam `POSITRONIC_PROJECT_TEMPLATES_DIR` absoluto,
incluindo `.gitignore` e `AGENTS.template.md`. Espelhos de skills precisam
coincidir com `share/templates`; assets vazios/ausentes/corrompidos falham.
Scaffold/Git/bootstrap reusam `@positronic/projects`: `--skip-bootstrap`,
`--bootstrap-only`, `--skip-git`, commit opt-in e flags de autor/branch.
`--bootstrap-only` orienta `/project-create` sem sessão/LLM.

## Secrets, providers e health

`POSITRONIC_SERVER_PASSWORD_FILE` default `/run/secrets/server_password`
é lido por wrapper/probe. O wrapper entrega a senha ao leitor real
`OPENCODE_SERVER_PASSWORD`; usuário default `opencode`, override
`OPENCODE_SERVER_USERNAME`. Senha não vazia é obrigatória no serviço.
Para somente env, configurar explicitamente `POSITRONIC_SERVER_PASSWORD_FILE=""`.
Arquivo/env divergentes são recusados. O leitor remove um LF/CRLF terminal,
recusa symlinks, tipos especiais, mais de 16 KiB e quebras internas. Não
coloca credenciais em argv, imagem, logs ou registro de build.

`POSITRONIC_SERVER_PORT` controla servidor e probe, default 4096, intervalo
1–65535. Flags CLI que alterem host/porta/mDNS são recusadas no serviço.
O probe consulta apenas `127.0.0.1:<../porta>/global/health` com Basic, timeout
2s, sem redirects/retries e resposta até 16 KiB. Exige 200, `healthy: true`
e versão não vazia. HEALTHCHECK: intervalo 30s, timeout 5s, start-period 60s,
três falhas. Não faz seed nem inicia servidor; não atesta inferência,
Memory, MCP ou autoridade administrativa.

Para inferência, montar `/run/secrets/inference_api_key` somente leitura e
selecionar `POSITRONIC_INFERENCE_PROVIDER`. Override do arquivo:
`POSITRONIC_INFERENCE_API_KEY_FILE`. O wrapper implementa o mapeamento;
não presume suporte automático upstream a `*_FILE`:

| Provider | Env do leitor real |
|---|---|
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `google` | `GOOGLE_GENERATIVE_AI_API_KEY` |
| `groq` | `GROQ_API_KEY` |
| `openrouter` | `OPENROUTER_API_KEY` |

Provider desconhecido ou arquivo/env conflitantes recusam o start. Modelo
e opções usam configuração/TUI existentes; `cli run --model <../provider>/<../modelo>`
é o fluxo upstream. Secrets sintéticos foram verificados pelos cinco leitores
em `providers list`, sem inferência. Outros providers/channels mantêm sua
configuração própria, sem ativação pelo packaging. O canal de distribuição
`positronic-oci` recebe atualização externa por imagem/digest.

## Reproduzir os checks

```bash
python3 positronic/tests/seed_test.py
python3 positronic/tests/docker-smoke.py positronic:dev-<../commit> --output /tmp/f3a-docker
python3 positronic/tests/tui-smoke.py positronic:dev-<../commit> --output /tmp/f3a-tui
python3 positronic/tests/native-smoke.py positronic:dev-<../commit> \
  --bun /path/to/bun-1.4.2 --output /tmp/f3a-native
./positronic/scripts/positronic-typecheck.sh
```

O teste C exige compilador/headers libcrypto no host. Drivers Docker criam
fixtures novas em `/tmp`, preparam seu ownership e encerram containers.
O smoke nativo extrai o produto da imagem e usa processos separados/HOMEs
novos para Graphify/SQLite. Fixtures ficam como evidência. Nenhum HOME real
é utilizado. Memory com volume Docker continua diferida pela ADR 0022. Para
operar, atualizar ou retornar a instalação local, use o runbook do README e
o plano de migração; estes exemplos descrevem contratos de imagem/fixture,
não comandos de operação daquela instalação.

### Manutenção autorizada de imagens

O caminho tipado `positronic mcp maintenance` (ADR 0054) permanece disponível
independentemente do acesso geral ao Engine pelo shell. O executor anuncia receitas host;
submissão devolve job consultável e recibo por snapshot/digest. O arquivo
`POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE` e estado privado dos jobs ficam
fora dos binds do agente. Instalações anteriores continuam sem manutenção até
configuração deliberada. O template host continua restringindo execução das
imagens derivadas. Scan report-only não concede aceite de segurança;
promoção, teste funcional e rollback permanecem operações do gestor.
`maintenance scan` aceita um image ID somente quando um servidor managed o
associa ao projeto ou um recibo de build do mesmo projeto comprova sua origem;
gera scan/SBOM próprio sem reconstrução e não autoriza a imagem.

### Diagnóstico e configuração do executor pela conversa (0032)

Use `runtime_capabilities` para alvos e disponibilidade. `image_job` retorna
fase/exit e `diagnostic` tipado quando há falha; `unclassified` significa que a
saída privada não tem classificação publicável. O motivo reconhecido é uma
interpretação da saída e não prova, sozinho, a causa. `effectiveRecipe` mostra
rede/plataforma/gate/limites e Dockerfile/contexto relativos; no job é o snapshot
da admissão. Ausência desses campos em recibo antigo é esperada. Para VCS,
`vcs_operation` recupera também dry-runs. Na CLI, status aceita `--job` ou
`--project`, `--repository`, `--session` e `--request-id`; esses seletores não
concedem nova autoridade de publicação.

Para configurar, peça ao agente a mudança e o projeto. Ele consulta
`runtime_policy_get`, aplica o delta com `runtime_policy_update` e verifica
revisões carregada/persistida. `runtime_policy_operation` consulta o pedido
original após perda de resposta. `reset` volta à herança; campos da configuração
do projeto são indicados pela origem e seguem o fluxo dessa configuração.
O escopo `defaults` é global e precisa corresponder ao pedido. A skill
`runtime-policy-management` é distribuída por seed sem sobrescrever versões
personalizadas. A CLI `positronic mcp policy get|update|status --authorization -`
recebe o mesmo envelope assinado por stdin; não lê/escreve policy host nem
transforma `--session` em autorização. `delivery: cli` na tool de atualização
prepara o envelope por 60 segundos sem realizar a escrita.

O deployment precisa configurar a autoridade administrativa uma vez. No host,
defina `POSITRONIC_EXECUTOR_POLICY_ADMIN_DIRECTORY` fora de HOME/projetos/binds e
`POSITRONIC_EXECUTOR_POLICY_AUTHORITY_PUBLIC_KEY_FILE` para a chave pública
Ed25519 do servidor. Os paths de policy continuam nas variáveis
`POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE` e
`POSITRONIC_EXECUTOR_VCS_POLICY_FILE`. O servidor confiável recebe a chave privada
por descriptor exclusivo de startup. Não monte a chave no container e não
coloque seu valor em env/argv. O helper host suporta:

```sh
python3 positronic/scripts/positronic-policy-authority-launch.py \
  --key /caminho/privado/authority.pem -- /caminho/release/opencode serve
```

Para OCI, o orquestrador entrega a chave por stdin exclusivo ao lançamento do
servidor e define `POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD=0` **dentro** do container.
O helper tem `--stdin` para encaminhar um frame com tamanho e chave a esse comando;
a leitura é limitada a 4096 bytes e não aguarda EOF do Docker attach. Docker CLI não
propaga automaticamente variáveis host: a configuração explícita do container
deve fornecer o número do descriptor. Esse stdin é de credencial, não TTY nem
entrada de conversa, e deve alcançar o processo do servidor sem leitores
intermediários. A aplicação consome/fecha o descriptor e remove a variável;
o consumo também exige o PID do servidor informado pelo launcher. O entrypoint
OCI vincula esse PID antes de seu exec; ambiente numérico residual não consome
stdin de subprocessos de tools, que não recebem a chave. A chave pública fixada no executor
deve corresponder. O helper não gera chaves nem altera o deployment existente.

Somente após configurar essa fronteira, instalar o artefato e reiniciar o
servidor/executor pelo fluxo de implantação é que a funcionalidade fica disponível
na instalação. Esse restart de implantação é distinto de mudar uma policy:
atualizações normais usam recarga, sem restart. Autoridade ausente ou executor
antigo retorna indisponibilidade, sem fallback para editar arquivo host.

O ledger administrativo aceita até 128 pedidos/backups; lotação recusa novas
admissões. Arquivamento host precisa preservar identidade/recuperação e não é
feito automaticamente. `recovery-pending` exige consulta e diagnóstico: não
reenvie a escrita nem restaure backup externo. Rollback usa `rollbackOf` da mesma
sessão/escopo e revisão atual. Jobs em andamento mantêm evidências e revalidam a
concessão antes do próximo efeito. Atualização de policy não publica, constrói,
autoriza digest ou promove imagem por implicação. Evidências e pendências ficam
no [plano 0032](../../positronic/docs/plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md).


Para reinício automático OCI, o executor pode receber
`POSITRONIC_EXECUTOR_POLICY_AUTHORITY_CONTAINER` e
`POSITRONIC_EXECUTOR_POLICY_AUTHORITY_PRIVATE_KEY_FILE`. Esta chave e a pública
ficam dentro do bundle `POSITRONIC_EXECUTOR_POLICY_ADMIN_DIRECTORY` privado
(0700, arquivos 0600), fora de mounts do agente. Configure `stdin_open: true`,
TTY desligado e `POSITRONIC_RUNTIME_POLICY_AUTHORITY_FD=0` somente no servidor,
com a imagem que anuncia `io.positronic.policy-authority=ed25519-fd-v1`.
O renderer versionado `positronic-docker-access.py --policy-authority-delivery`
gera e valida esses bindings e registra `x-positronic-policy-authority` com
serviço/container OCI, entrega `host-executor-attach-once` e
`privateKeyMount: false`. Configure
`POSITRONIC_EXECUTOR_POLICY_AUTHORITY_CONTAINER` com o container registrado
nesse bloco; o executor obtém a chave privada somente do bundle host. O
renderer recusa divergência entre o bloco, env, stdin, TTY e label da imagem.
Reconciliador e tools de shell não recebem a autoridade. O executor entrega o
frame por attach restrito, sem proxy de sinais, uma única vez por ID/StartedAt;
health e uma tool autenticada confirmam o consumo. A chave não é montada e a
ponte não tem operação de leitura/entrega de credencial. O código compilado
consome a autoridade antes de plugins ou prompts.

`authority-delivery.json` registra intent antes do envio. Após queda incerta,
não retransmita ao mesmo boot: confira ledger/health e, sem sessão ativa,
reinicie o core pelo serviço suportado para obter novo StartedAt. Se houver
`authority-delivery.json.tmp`, pare o executor, preserve/inspecione o arquivo e
resolva o intent antes de novo boot; não o remova com serviço escrevendo. Essa
recuperação não equivale a repetir uma atualização de policy.
