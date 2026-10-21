#!/bin/sh
#
# MCP stdio stub para a fixture F3.0.1 (e a fiação legada usada por run.ts).
# A tool anunciada em `tools/list` e respondida em `tools/call` é selecionada
# via `$POSITRONIC_FIXTURE_TOOL` lida do ambiente do container. Esse env é
# propagado pelo `ServerConfig.env` configurado pelo driver sem credenciais
# reais, preservando a fronteira F3.0.1: nenhum segredo, nenhuma rede, nenhum
# ID de produção. A lógica abaixo cobre os quatro IDs exigidos pela
# fixture (`agentmail`, `khan-calendar`, `deep-research`, `notes`).
#
# Conjunto de tools reconhecidas e respostas determinísticas:
#   ping                       -> "pong"
#   mail_get_status            -> "agentmail-fixture-ok"
#   khan_get_status            -> "khan-calendar-fixture-ok"
#   notes_get_status           -> "notes-fixture-ok"
#
# Ferramenta não mapeada cai na resposta "pong", preservando compatibilidade
# com a fixture histórica e fornecendo um stub visivelmente fora do catálogo.

# Adversarial modes exercise the real Engine without credentials or networks.
if [ "$POSITRONIC_FIXTURE_MODE" = "stderr-exit" ]; then
  head -c 65536 /dev/zero | tr '\000' x >&2
  printf 'private-token=%s\n' "$POSITRONIC_FIXTURE_SECRET" >&2
  printf 'the configured vault path is not readable and writable by the container user\n' >&2
  exit 1
fi
if [ "$POSITRONIC_FIXTURE_MODE" = "ignore-eof" ] || [ "$POSITRONIC_FIXTURE_MODE" = "initialize-hang" ]; then
  trap '' TERM
fi
case "$POSITRONIC_FIXTURE_TOOL" in
  ping)                TOOL="ping";                 RESULT="pong" ;;
  mail_get_status)     TOOL="mail_get_status";      RESULT="agentmail-fixture-ok" ;;
  khan_get_status)     TOOL="khan_get_status";      RESULT="khan-calendar-fixture-ok" ;;
  notes_get_status)    TOOL="notes_get_status";     RESULT="notes-fixture-ok" ;;
  *)
    if [ -z "$POSITRONIC_FIXTURE_TOOL" ]; then
      TOOL="ping"; RESULT="pong"
    else
      TOOL="$POSITRONIC_FIXTURE_TOOL"; RESULT="pong"
    fi
    ;;
esac

while IFS= read -r line; do
  id=$(printf '%s' "$line" | sed -n 's/.*"id":\([0-9][0-9]*\).*/\1/p')
  case "$line" in
    *'"method":"initialize"'*)
      [ "$POSITRONIC_FIXTURE_MODE" = "initialize-hang" ] && continue
      printf '{"jsonrpc":"2.0","id":%s,"result":{"protocolVersion":"2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"positronic-local-smoke","version":"1.0.0"}}}\n' "$id"
      ;;
    *'"method":"tools/list"'*)
      if [ "$POSITRONIC_FIXTURE_MODE" = "list-error" ]; then
        printf '{"jsonrpc":"2.0","id":%s,"error":{"code":-32603,"message":"synthetic list failure"}}\n' "$id"
        continue
      fi
      printf '{"jsonrpc":"2.0","id":%s,"result":{"tools":[{"name":"%s","description":"Local smoke tool","inputSchema":{"type":"object","properties":{}}}]}}\n' "$id" "$TOOL"
      ;;
    *'"method":"tools/call"'*)
      [ "$POSITRONIC_FIXTURE_MODE" = "call-hang" ] && continue
      printf '{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":"%s"}]}}\n' "$id" "$RESULT"
      ;;
  esac
done
if [ "$POSITRONIC_FIXTURE_MODE" = "ignore-eof" ] || [ "$POSITRONIC_FIXTURE_MODE" = "initialize-hang" ]; then
  while :; do sleep 1; done
fi
