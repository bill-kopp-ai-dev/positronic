# Bases e probe da candidata local F3

> Documento histórico recuperado do commit `d63d22c515ca` em 2026-11-02.
> Os resultados abaixo conservam suas datas e não qualificam o código atual.
> A [ADR 0057](../decisions/0057-native-agent-runtime.md) define o agente nativo
> como alvo. Estes pins pertencem à candidata OCI histórica e não definem o
> build nativo nem as imagens dos servidores MCP ou do Percival.
> Registro de execução concluída: [Stage-2](../../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Build/instalação nativa: [instruções atuais](../../../AGENTS.md#native-release-build-and-installation);
> O pin vigente de Bun, desde 2026-11-22, é 1.4.2 no `Dockerfile`. A tabela abaixo registra a candidata de 2026-10-19.
> build OCI: `python3 positronic/scripts/positronic-docker-build.py --output /tmp/<../diretorio-unico>`
> no monorepo, sem submódulo; MCP: [contrato atual](../../../packages/positronic-mcp-docker/README.md).


Decisão técnica de preparação, 2026-10-19 (P0.2/P1.1). Implementação e
homologação: [runtime OCI](../guides/docker-runtime.md) e [relatório F3.A](./POSITRONIC_F3_DOCKER_2026-10-19.md). Plataforma inicial:
`linux/amd64`. Na preparação F3.P, os pins foram consultados no registry
oficial com `docker buildx imagetools inspect`, sem executar camadas/containers.
A homologação posterior de F3.A está no relatório vinculado acima.

| Estágio | Referência exata do manifest amd64 |
|---|---|
| Build | `docker.io/oven/bun:1.3.14-debian@sha256:431b37ce1acfed987e4f5b6c86a9f210ff63285a912fc5f21e18aeac0cb067ef` |
| Runtime | `docker.io/oven/bun:1.3.14-slim@sha256:621f249399228db47cf34611ee662585e77e015250ed29d5d0932b2d3282f0b0` |

Os índices multiarch observados foram, respectivamente,
`sha256:9dba1a1b43ce28c9d7931bfc4eb00feb63b0114720a0277a8f939ae4dfc9db6f`
e `sha256:d56a2534ffd262e92c12fd3249d3924d296d97086da773f821d7d0477435ea04`.
Usar os manifests amd64 acima em F3.A; arm64 permanece em F4.

Os Dockerfiles oficiais da [variante Debian](https://github.com/oven-sh/bun/blob/bun-v1.3.14/dockerhub/debian/Dockerfile)
e da [variante slim](https://github.com/oven-sh/bun/blob/bun-v1.3.14/dockerhub/debian-slim/Dockerfile)
usam Debian trixie e glibc. A configuração OCI inspecionada confirma
Linux/amd64 e a revisão Bun `0d9b296af33f2b851fcbf4df3e9ec89751734ba4`.
A escolha de uma família libc comum reduz a diferença de ABI; a
compatibilidade final dos módulos nativos continua sujeita ao build/smoke.
Não misturar artefatos musl/Alpine. Não usar a conta `bun` 1000:1000 da base:
F3.A cria e seleciona `positronic` 10001:10001.

## Dependências e homologação F3.A

- Build: Bun fixado, Git, certificados CA, shell e ferramentas de build
  necessárias aos módulos nativos (`python3`, compilador C/C++, make,
  conforme os scripts efetivamente executados). A base Debian Bun não
  promete conter essas ferramentas no estágio final da imagem oficial.
- Runtime: Bun para wrapper/probe, executável compilado e assets empacotados;
  shell, Git para scaffold, CA para HTTPS, bibliotecas ELF exigidas por
  OpenTUI/PTY/watcher/FFF e demais módulos efetivamente incluídos.
  SQLite do Bun não exige presumir um servidor SQLite externo.
- Antes da homologação, registrar `readelf`/`ldd` do executável e de cada
  `.node`/`.so`, resolver todos os SONAMEs no runtime e conferir arquitetura.
  PTY/TUI, Git e encerramento por SIGTERM recebem smoke próprio em F3.A.
- Fixar versões e snapshot do repositório Debian para pacotes adicionais,
  registrando hashes/lista instalada; não usar `apt upgrade` ou downloads
  `latest`. As versões finais desses pacotes são saída do build F3.A,
  não um resultado presumido desta inspeção de manifests.
- Na candidata F3.A, Docker CLI/socket não eram montados no core. A política
  posterior de acesso ao Engine está na [ADR 0055](../decisions/0055-trusted-host-docker-access.md).

## Probe desenhado

Reusar os handlers/grupos `packages/opencode/src/server/routes/instance/httpapi/{handlers,groups}/global.ts`.
Contrato atual: `GET /global/health` retorna HTTP 200 e JSON
`{ "healthy": true, "version": "..." }`. O middleware de autorização
protege essa API; as exceções de UI não incluem essa rota.

Modo serviço proposto: `server` executa `opencode serve --hostname 0.0.0.0
--port 4096`; o probe interno consulta apenas `http://127.0.0.1:4096/global/health`.
Override de porta deve alterar servidor e probe juntos, com validação
1–65535, sem aceitar URLs arbitrárias. Default do wrapper sem subcomando:
`server`; `run` abre a TUI e `version` é independente de seed/runtime.

Comando a implementar em F3.A:

```text
/opt/positronic/bin/positronic-healthcheck
```

O helper usa o Bun fixado, sem importar módulos de inicialização do produto:

1. Ler `/run/secrets/server_password` (regular, somente leitura, legível por
   10001); o entrypoint entrega os mesmos bytes ao leitor real
   `OPENCODE_SERVER_PASSWORD`. Usuário `OPENCODE_SERVER_USERNAME`, default
   `opencode`. Não presumir suporte upstream a `*_FILE`. Se arquivo e env
   conflitarem, recusar inicialização; nunca imprimir os valores.
2. Exigir senha não vazia no modo serviço da candidata; enviar Basic em
   header, construído em memória, sem credencial em URL/argv/log. Não usar
   bearer de usuário ou token administrativo MCP no healthcheck.
3. Executar um GET com `AbortSignal.timeout(2000)`, `redirect: "error"`,
   sem retry interno. Exigir HTTP 200, JSON válido, `healthy === true` e
   `version` string não vazia. Resposta limitada a 16 KiB; sair com 0
   somente nessa condição, com 1 nas falhas; saída sanitizada.
4. HEALTHCHECK proposto: intervalo 30s, timeout externo 5s, start-period
   60s, retries 3. O limite externo cobre leitura de arquivo/processo.

Servidor parado, porta errada, timeout, 401/senha errada, redirect e JSON
inválido devem falhar em F3.A; o caso autenticado deve passar. Conferir
bytes/mtime do HOME antes/depois: o probe não faz seed nem inicia servidor.
Health só atesta disponibilidade HTTP; não prova inferência, Memory, MCP,
autoridade `LocalOperator` ou prontidão de todos os subsistemas.

Credenciais de inferência ficam em mount separado. F3.A deve mapear cada
provider explicitamente para seu leitor real e testar com segredo sintético;
nenhuma autorização de provider/modelo real decorre do healthcheck.
