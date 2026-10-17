# F5 Docker MCP substrate contract — 2026-09-29

This record belongs to the F5 execution plan. It distinguishes documented
commands from commands actually verified on the target host.

| Environment | Result |
| --- | --- |
| Target host | Docker CLI 29.7.2, Docker MCP plugin v0.43.3 and Docker Desktop CLI plugin v0.4.4 are installed. The sandbox cannot access the Docker Desktop socket; read-only smoke commands were rerun with Docker access. |
| Docker Desktop | Docker Desktop is installed. The CLI plugin is v0.4.4 and currently reports `Status stopped`; `docker info` against the selected `desktop-linux` context nevertheless returned Engine 29.8.1. The CLI provides `status`, `version`, `logs`, `start`, `stop`, `restart`, `update`, `diagnose` and `kubernetes` on this Linux host. `engine` is absent. Desktop CLI remains optional for MCP. |
| Docker MCP plugin | `docker mcp feature ls` works. `dynamic-tools` and `mcp-oauth-dcr` are enabled; `tool-name-prefix` is disabled. Profiles work without a feature toggle on this host. The CLI command is `catalog list`, whereas `catalog server ls` keeps `ls`. `profile tools <id>` requires `--enable`, `--disable`, `--enable-all` or `--disable-all` and cannot be used as a read command. |
| F3 catalog | No published OCI reference, content digest or publication proof exists in this repository. F3 must supply all three before the custom catalog E2E. |

The [Docker CLI guide](https://docs.docker.com/ai/mcp-catalog-and-toolkit/cli/)
documents catalog and profile workflows; the installed plugin's own `--help`
was used as the command contract for `catalog list/show/pull/server ls/server inspect`,
`profile create/list/show/server add/server remove/tools`, and
`gateway run --profile <id>`. The [Docker profiles guide](https://docs.docker.com/ai/mcp-catalog-and-toolkit/profiles/)
and [mcp-gateway profile reference](https://github.com/docker/mcp-gateway/blob/main/docs/profiles.md)
show `--format json` for profile inspection and document per-tool enable and
disable. Host smoke confirmed that `profile show --format json` contains
`version`, `id`, `name`, `servers`, and `secrets`. `catalog list/show --format
json` reports `ref` and a bare 64-character hexadecimal `digest`, which the
Positronic state stores as `sha256:<hex>`.

Two uniquely named empty profiles and one empty local catalog were created,
read and removed during the first smoke test. `catalog list --format json` and
`profile list --format json` returned `[]` before the test. A second smoke
pulled the public Docker catalog, copied it to a temporary `:v1` reference,
created a temporary profile with `duckduckgo`, then removed the profile and
both catalog references. No existing profile or catalog was changed.

`catalog server inspect --format json` returned `type: image`, an image pinned
by `@sha256`, and `snapshot.server` with the server name, image and tool names.
Adding the server to a profile initially produced `tools: null`, which enables
all its tools. `profile tools <id> --disable-all duckduckgo` changed this to
`[]`; `--enable duckduckgo.search` changed it to `["search"]`. A dry run of
`gateway run --profile <id>` verified and pulled the pinned image, listed one
server tool, then exited without opening the MCP transport. It also exposed
eight internal tools because `dynamic-tools` is enabled globally, including
`mcp-add`, `mcp-config-set` and `mcp-activate-profile`. A real `docker mcp
tools ls --gateway-arg=--profile=<id>` showed those tools alongside `search`.
The Positronic agent gate must exclude all internal tools and reject tool-name
collisions before enabling F5 Gateway injection. The smoke did not invoke the
server tool or prove the full agent gate.

The public catalog JSON exceeded the adapter's initial 64 KiB output limit;
short Docker commands now have a bounded 1 MiB limit. Digest verification
still uses `catalog show <ref> --format json --yq .digest`
and compares the 64-character value to the recorded `sha256:<hex>` identity.
The read-only `mcp profile validate <project>` command passed against the
temporary catalog and image. That temporary project used only `/tmp` state.

The new `mcp profile reconcile <project>` command was then run on the same
temporary specification. It created
`positronic-13196b2ee36df06fd931-54691a7850a4`, stored an ownership marker
and audit records (`started`, `committed`), and a second run returned the same
profile with a `verified` audit record. Docker reported `tools: ["search"]`.
`gateway run --profile <id> --dry-run` verified the image and listed the one
server tool. The generated profile, both catalog references and `/tmp` project
state were removed after the test. This is a reconciliation smoke, not a
test of agent discovery or invocation.

The Gateway can aggregate tools from several servers. A tool name alone does
not prove its server or OCI origin. The Positronic gate must compare a
verified catalog entry, Docker profile membership and tool ownership before
publishing or calling a tool. If any mapping is ambiguous, deny it. The
current F2.1 integration still injects legacy manifest commands; F5 Gateway
injection and agent invocation are not enabled by this record.

[Docker Desktop CLI reference](https://docs.docker.com/desktop/features/desktop-cli/)
is the source for the optional Desktop matrix in the F5 plan. Only commands
present in the installed binary may be wrapped. No Desktop mutation is
available over HTTP without server-enforced administrative authentication.

## Etapas pendentes

1. **F3:** publicar o catálogo Positronic como artefato OCI versionado,
   registrar sua referência, digest e prova de publicação. O smoke com o
   catálogo público não substitui esse E2E.
2. **F5.1/F5.2:** acionar a reconciliação a partir da ativação v2 e definir o
   ciclo de vida dos profiles antigos. A reconciliação atual é manual, usa
   nomes derivados do conteúdo, revalida o catálogo e a especificação antes
   de gravar o marcador, e preserva o marcador anterior quando falha. Ainda
   é preciso definir recuperação de locks órfãos, profiles criados quando o
   processo termina abruptamente e falhas de auditoria após o marcador.
3. **F5.3:** injetar um Gateway `stdio` por projeto em `activeConfigs` e
   implementar no código o gate de descoberta e chamada. Ele deve comprovar
   catálogo, servidor, ferramenta habilitada, ativação e política vigente;
   deve excluir as ferramentas internas `mcp-*` e `code-mode`, negar origem
   ambígua e auditar permissões, negativas e falhas. O fluxo legado F2.1
   continua ativo até essa troca.
4. **F5.4/F5.5:** completar CLI, TUI e HTTP de leitura; expor mutações HTTP
   somente com autenticação administrativa aplicada no servidor. Implementar
   o adapter Desktop opcional com detecção de comandos e versão, autorização
   própria e degradação quando ausente.
5. **F5.6:** migrar manifests e ativações v1, cobrir rollback e remoção
   controlada do broker antigo, finalizar métricas e documentação de
   capabilities. O gerador de documentação ainda falha por anotações
   preexistentes ausentes em `positronic-projects/src/registry.ts`.

## Próximos passos recomendados

1. Concluir primeiro o contrato de ownership e o gate F5.3, com testes para
   mudança de política entre descoberta e chamada, colisões de nomes,
   ferramentas internas, catálogo mutável, servidor remoto e falha de audit.
   Somente então habilitar a entrada Gateway para o agente.
2. Integrar ativação v2 e reconciliação em uma operação do operador; registrar
   recuperação explícita de profile órfão e lock após falha do processo.
   Testar cancelamento e quedas em cada etapa da escrita do marcador.
3. Publicar o catálogo F3 e executar um E2E com ferramenta real via Gateway
   `stdio`, incluindo host sem Desktop CLI e verificação de política no
   momento da chamada. Usar o digest publicado, não uma tag mutável, como
   evidência de identidade.
4. Depois do gate e do E2E, completar as superfícies CLI/TUI/HTTP, a
   migração v1 e a geração de documentação; revisar os critérios de aceite
   do plano F5 antes de declarar a fase concluída.
