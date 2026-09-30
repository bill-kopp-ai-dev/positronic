# Execução do bench MCP Percival — 2026-09-30

## Estado do inventário

- Projeto: `/home/bill/Projects/alternative-positronic`; commit `cc312c86739e776e563cbbd1b2d78fbb8d38a678`. O plano do bench já estava modificado antes desta execução e foi preservado.
- `POSITRONIC_HOME` efetivo do launcher: `/home/bill/.positronic`; `positronic mcp-docker registry --format=json` retornou `[]`. Não havia `mcp/registry.json` nem `.positronic/mcp.json` no projeto.
- Docker Engine `29.7.2`; Docker MCP `v0.43.3`. O daemon está acessível com permissão elevada.
- `positronic/opencode.example.jsonc` não declara IDs MCP que colidam com os quatro IDs pretendidos.

| Servidor | Commit local | Versão | Estado do checkout |
|---|---|---|---|
| AgentMail | `e03781b` | `0.4.0` | limpo; `.env` privado presente, sem autorização de uso neste bench |
| Khan Calendar | `9fd1451` | `0.4.0` | `.positronic/policy.json` e `.positronic/project.json` não rastreados |
| Deep Research | `5b68148` | `3.0.1` | `.positronic/` e `AGENTS.md` não rastreados; nenhum `.env` local |
| Notes | `4db7ddb` | `0.1.5` | limpo |

As quatro imagens possuem tags e digests locais, mas não havia container de registry OCI local em execução no momento do inventário. `docker pull percival-notes-mcp@sha256:0e71715bef0f7d92251024eb1e686577c4fd5ed35daf87b873f5d44539a3c52c` falhou com `pull access denied`; portanto esse digest local não satisfaz a referência executável exigida pelo plano. Não foi gravado manifest com esse digest.

## Gate pendente

- Indicar credenciais de **teste** autorizadas para AgentMail e Deep Research, por caminho de arquivo, sem copiar segredos ao relatório. O `.env` encontrado no checkout do AgentMail não foi usado.
- Escolher registry OCI para publicação por digest; registry local é viável se puder permanecer acessível durante o bench.
- Criar e validar diretórios isolados de calendário e vault; ainda não existem os caminhos exemplificados no plano.

O gate da Fase 0 impede build, publicação, edição do registry e ativação enquanto esses itens não estiverem resolvidos. Nenhum servidor foi ativado; não há estado MCP anterior a restaurar. A migração F5 permanece separada, sem profile ou digest de catálogo inventado.
