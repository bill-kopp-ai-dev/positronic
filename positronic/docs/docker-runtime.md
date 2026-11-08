# Imagem OCI local — F3.A

> Contrato da imagem OCI de referência e registro histórico F3.A/F4.0.
> A implantação operacional local atual foi promovida em 2026-11-05 e está no
> [plano de migração nativo→Docker](../../docs/plans/2026-11-04-native-to-docker-migration-plan.md).
> Qualificação e remediação de código Stage-2 estão registradas no
> [plano Stage-2](../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Build/instalação nativa: [instruções atuais](../../AGENTS.md#native-release-build-and-installation);
> build OCI: `python3 positronic/scripts/positronic-docker-build.py --output /tmp/<diretorio-unico>`
> no monorepo, sem submódulo; MCP: [contrato atual](../../packages/positronic-mcp-docker/README.md).

Publicação VCS do agente é uma concessão host independente das receitas de
imagens: `positronic mcp vcs`, sob `POSITRONIC_EXECUTOR_VCS_POLICY_FILE`.
Chaves SSH permanecem no host e hooks rodam em snapshot isolado sem secrets.
Contrato/configuração em [MCP README](../../packages/positronic-mcp-docker/README.md#host-vcs-publication-0031),
fronteira na ADR 0054 e qualificação no [plano 0031](./plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md).
Não habilitar ou declarar implantação com base apenas na presença do código.


Candidata `linux/amd64`, UID/GID `10001:10001`, Bun `1.3.14`, sem checkout
no runtime. A origem ainda é o gitlink de `source/opencode`; F3.8 revalida
o layout. [Relatório](./reports/POSITRONIC_F3_DOCKER_2026-10-19.md).

## Build e procedência

```bash
python3 positronic/scripts/positronic-docker-build.py --output /tmp/positronic-build
```

O script inicializa o submódulo pelo gitlink se necessário, exige HEAD
alinhado e worktrees limpos. Executa `docker buildx build --platform
linux/amd64 --load -f positronic/Dockerfile -t positronic:dev-<commit> .`
com versão/commit/fork/hash das fontes explícitos. Não usa `update --remote`.
Docker Engine/buildx e Python 3 são ferramentas do host de build.

`--allow-dirty` produz somente build de trabalho, com `dirty`/hash na tag
e versão. Guarda patches binários, hashes dos arquivos novos e status fora
do contexto. A saída contém `build-record.json`, `build.log`, patches/status
e `image-inspect.json`. Publicação e manifesto de release pertencem a F4.

O agente recebe descoberta dinâmica e tools nativas para as concessões do
executor host: `runtime_capabilities`, `vcs_status`, `vcs_publish`,
`vcs_operation`, `image_build`, `image_scan`, `image_job`, `image_authorize` e `image_remove`.
Configuração da ponte, grants, permissões da sessão e saúde remota são estados
distintos; Docker Engine e chaves SSH continuam no host. Não é necessário
montar socket Engine ou copiar chaves para o container. A CLI continua
suportada. Uma resposta perdida é recuperada pelo requestId da chamada
persistida, sem reenviar publicação/build automaticamente. Contrato, provas e
estado de implantação estão no [plano de descoberta](./plans/closed/POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md).
Nas operações registradas, selecione explicitamente o projeto para consultar
capabilities, sobretudo em sessão global. O registro do projeto resolve o root
host e seu escopo de permissão; a receita resolve separadamente o root OCI de
execução. Repositório, receita e diretório ativo não são fallbacks para a
identidade do projeto.
`build/origin.json` fixa a base upstream observada; o script verifica sua
ancestralidade e registra SHA-256 do delta base→fork, além dos hashes dos
patches de dependências. Isso não substitui o catálogo/auditoria de F3.8.

As [bases](./docker-bases.md) são fixadas por digest amd64. Pacotes adicionais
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

A versão é `0.1.0-dev.<commit>`; o canal compilado `positronic-oci` bloqueia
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
  positronic:dev-<commit> version --json

docker run --rm -it --init --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges:true --no-healthcheck \
  --mount type=bind,src=/srv/positronic/home,dst=/home/positronic \
  positronic:dev-<commit> run

docker run -d --name positronic --init --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  --mount type=bind,src=/srv/positronic/home,dst=/home/positronic \
  --mount type=bind,src=/srv/positronic/secrets/server_password,dst=/run/secrets/server_password,readonly \
  positronic:dev-<commit> server
```

Os exemplos pressupõem HOME **novo e preparado**, dono 10001:10001, modo
0700, e secrets legíveis por esse usuário, modo 0400/0600. O entrypoint
diagnostica ownership/modos incompatíveis sem corrigi-los. HOME legado
exige preflight/G2; instalação/Compose/backup são F4. Nenhum exemplo publica
portas. Para acesso pelo host, a opção explícita
`--publish 127.0.0.1:4096:4096` expõe somente loopback.

O core não contém Docker CLI e não recebe socket/API do Engine. Na implantação
local descrita no plano de migração, MCP gerenciado usa o executor host
restrito, autenticado por socket Unix/token e limitado por policy externa; o
Engine não é montado no agente. Isso qualifica esta implantação local, mas não
conclui a distribuição geral F5.0 nem a App Store/Native MCP Manager F6.0.
Shell, Git, CA, ripgrep, libc/libstdc++/libgcc e libcrypto
são dependências da imagem; Python, Node/npm e toolchains de projetos
externos não integram o runtime homologado.

## HOME, seed e assets

HOME default `/home/positronic`; raiz `$HOME/.positronic`; projetos
`$HOME/Projects/<nome>`. Overrides absolutos HOME/`POSITRONIC_HOME`/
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

O gate G-4.0-A exige exclusividade, backup e recuperação verificados antes
do primeiro start com o estado real. Evidências e procedimento de retomada
estão no [relatório F4.0.1](./reports/POSITRONIC_F4_0_1_RECONCILIATION_2026-10-21.md).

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
O probe consulta apenas `127.0.0.1:<porta>/global/health` com Basic, timeout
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
e opções usam configuração/TUI existentes; `cli run --model <provider>/<modelo>`
é o fluxo upstream. Secrets sintéticos foram verificados pelos cinco leitores
em `providers list`, sem inferência. Outros providers/channels mantêm sua
configuração própria, sem ativação pelo packaging. O canal de distribuição
`positronic-oci` recebe atualização externa por imagem/digest.

## Reproduzir os checks

```bash
python3 positronic/tests/seed_test.py
python3 positronic/tests/docker-smoke.py positronic:dev-<commit> --output /tmp/f3a-docker
python3 positronic/tests/tui-smoke.py positronic:dev-<commit> --output /tmp/f3a-tui
python3 positronic/tests/native-smoke.py positronic:dev-<commit> \
  --bun /path/to/bun-1.3.14 --output /tmp/f3a-native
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

A ausência de Docker CLI/Engine no core não impede o caminho suportado
`positronic mcp maintenance` (ADR 0054). O executor anuncia receitas host;
submissão devolve job consultável e recibo por snapshot/digest. O arquivo
`POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE` e estado privado dos jobs ficam
fora dos binds do agente. Instalações anteriores continuam sem manutenção até
configuração deliberada. O template host continua restringindo execução das
imagens derivadas. Scan report-only não concede aceite de segurança;
promoção, teste funcional e rollback permanecem operações do gestor.
`maintenance scan` aceita um image ID somente quando um servidor managed o
associa ao projeto ou um recibo de build do mesmo projeto comprova sua origem;
gera scan/SBOM próprio sem reconstrução e não autoriza a imagem.
