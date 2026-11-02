# Execução do bench MCP Percival — 2026-09-30

## Resultado

O bench foi concluído com quatro manifests F2.1 ativos em
`/home/bill/Projects/alternative-positronic`. Uma sessão Positronic real
carregou os quatro servidores e executou `mail_get_status`, `khan_get_status`,
`research_quick_search` e `notes_get_status`; as quatro chamadas retornaram
`PASS`. Nenhum segredo, conteúdo de email ou texto privado de notas foi copiado
para o repositório ou para este relatório.

- Projeto: `/home/bill/Projects/alternative-positronic`; base usada no início
  do bench: `9ae066266b1210ef527d9c36d3299e71b364bb16`.
- `POSITRONIC_HOME`: `/home/bill/.positronic`.
- Docker Engine `29.7.2`; Docker MCP `v0.43.3`.
- Registry OCI local: container `positronic-percival-registry`, publicado em
  `127.0.0.1:5000`, com volume persistente e reinício `unless-stopped`.
- Registry F2.1: `/home/bill/.positronic/mcp/registry.json`, modo `0600`.
- Ativação F2.1: `.positronic/mcp.json`, modo `0600`, com `agentmail`,
  `deep-research`, `khan-calendar` e `notes`.
- Backup do estado anterior:
  `/home/bill/.positronic/mcp/backups/percival-bench-20260930T182817Z/`.
  Registry e ativação não existiam antes do bench.

## Imagens publicadas

| Servidor | Commit/contexto | Referência imutável | `pull`/`inspect`/broker |
|---|---|---|---|
| AgentMail 0.4.0 | `e03781bd839c1ef05331aa8e6db80125eb634854`, limpo | `localhost:5000/percival/agentmail@sha256:bd583630a82b15edd2c6368defe32e44c58e5420de1868a0d7cc22b9b06e7dc7` | passou |
| Khan Calendar 0.4.0 | `9fd14517e22be4c405eb8b6c0bb501a6770f2470`; somente estado `.positronic/` preexistente não rastreado | `localhost:5000/percival/khan-calendar@sha256:a0284727fc585a4fdb922c7f2964efa1b0288b2c0089388b91befcad168df9cc` | passou |
| Deep Research 3.0.1 | `28e1c3d`, correção publicada em `origin/main` | `localhost:5000/percival/deep-research@sha256:2bf079048db67bca9f8d90b08ab5dd24fa609e60b68d4c21ab9269afe918e7fe` | passou |
| Notes 0.1.5 | `4db7ddb4d4a0195e6b05765ec65227a248aa0fd0`, limpo | `localhost:5000/percival/notes@sha256:0ff1e88776a8ec8ec24305e1b8f59206e560e4a07268a2ca56b1316fd07bce20` | passou |

O `docker pull` e o `docker image inspect` usaram cada referência acima. O
comando `positronic mcp-docker pull <id>` também resolveu os quatro digests.

## Credenciais e dados

- AgentMail: `/home/bill/.positronic/mcp/secrets/agentmail.env` montado em
  `/app/.env:ro`, modo `0600`, rede `bridge`.
- Deep Research: `/home/bill/.positronic/mcp/secrets/deep-research.env` montado
  em `/app/.env:ro`, modo `0600`, rede `bridge`. `RETRIEVER=duckduckgo` foi
  tornado explícito porque o default do `gpt-researcher` é diferente quando a
  variável não existe.
- Khan: `/home/bill/.positronic/mcp/data/khan-calendar` montado em `/data`, modo
  `0700`, rede `none`, gravável pelo UID `1000`.
- Notes: `/home/bill/.positronic/mcp/data/notes-vault` montado em `/vault`,
  proprietário UID `65532`, grupo local do operador e modo `0770`, rede `none`.
  Dentro da imagem, `Path('/vault').is_mount()` e acesso `rwx` retornaram
  verdadeiro.

## Correções no Deep Research

O commit `28e1c3d` carrega `/app/.env` com `override=False` antes dos imports que
constroem o snapshot de configurações. Arquivo ausente é um no-op e variáveis já
presentes no processo continuam com prioridade. O pacote `ddgs` foi adicionado
porque `gpt-researcher 0.15.1` o exige para o retriever DuckDuckGo; a dependência
antiga `duckduckgo-search` sozinha causava erro em runtime.

Verificações no repositório:

- `uv run pytest -q`: `412 passed, 4 skipped`.
- Ruff lint e format dos arquivos alterados: passou.
- Container sem `/app/.env`: passou.
- Container com arquivo montado e variável de processo preexistente: arquivo
  carregado e precedência preservada.
- Busca pública `research_quick_search`: resultado não vazio após a correção.

## MCP e tools descobertas

- AgentMail, 24 tools: `mail_get_inbox_info`, `mail_update_inbox`,
  `mail_list_inbox_events`, `mail_send_email`, `mail_list_messages`,
  `mail_read_message`, `mail_reply_to_message`, `mail_reply_all_message`,
  `mail_forward_message`, `mail_update_message`, `mail_delete_message`,
  `mail_get_attachment`, `mail_list_threads`, `mail_get_thread`,
  `mail_update_thread`, `mail_delete_thread`, `mail_mark_thread_read`,
  `mail_create_draft`, `mail_list_drafts`, `mail_get_draft`,
  `mail_update_draft`, `mail_send_draft`, `mail_get_status` e
  `mail_get_version`.
- Khan Calendar, 12 tools: `khan_list_events`, `khan_search_events`,
  `khan_create_event`, `khan_update_event`, `khan_delete_event`,
  `khan_delete_event_safe`, `khan_get_event`, `khan_view_agenda`,
  `khan_view_calendar`, `khan_get_status`, `khan_list_calendars` e
  `khan_export_ics`.
- Deep Research, 5 tools: `research_deep`, `research_get_context`,
  `research_get_sources`, `research_quick_search` e `research_write_report`.
- Notes, 12 tools: `notes_read`, `notes_write`, `notes_glob`, `notes_mkdir`,
  `notes_rm`, `notes_rmdir`, `notes_search`, `notes_list_tags`,
  `notes_get_backlinks`, `notes_read_multiple`, `notes_get_stats` e
  `notes_get_status`.

Todos os quatro passaram por `initialize`, `tools/list` e chamada real. AgentMail
também validou as credenciais contra a API. Khan executou `khal 0.14.0` e um ciclo
criar/ler/remover evento no calendário isolado. Notes executou escrita, reinício,
leitura e limpeza no vault final. O smoke oficial `tests/smoke_stdio.py` passou as
12 tools, resource, prompts, persistência, ripgrep, envelope e traversal usando o
digest publicado.

## Integração e observação operacional

Uma execução `positronic run --dir /home/bill/Projects/alternative-positronic`
invocou uma tool de cada servidor e recebeu quatro resultados `PASS`. Os
containers stdio terminaram ao encerrar os clientes, como esperado.

O comando informativo `positronic mcp list` ainda mostra “No MCP servers
configured”: a renderização enumera apenas `cfg.mcp`, enquanto os manifests F2.1
são acrescentados em `MCP.state` por `activeConfigs`. Isso não impediu a sessão
real de conectar ou invocar as tools. A correção dessa listagem é uma pendência de
observabilidade separada.

## Rollback

Desativar apenas os IDs adicionados pelo bench:

```bash
positronic mcp-docker deactivate /home/bill/Projects/alternative-positronic agentmail
positronic mcp-docker deactivate /home/bill/Projects/alternative-positronic khan-calendar
positronic mcp-docker deactivate /home/bill/Projects/alternative-positronic deep-research
positronic mcp-docker deactivate /home/bill/Projects/alternative-positronic notes
```

Como o registry e a ativação eram ausentes antes do bench, depois de desativar os
quatro IDs os arquivos vazios podem ser removidos com base no registro do backup.
O registry OCI local deve permanecer disponível enquanto essas referências forem
usadas. Nenhum profile F5 ou digest de catálogo fictício foi criado; a migração
F5 ainda precisa de catálogo OCI real, equivalência de mounts/rede/secrets e
validação das tools acima.
