# Broker nativo temporário — operação da issue 0015

A [ADR 0046](decisions/0046-mcp-execution-ownership.md) autoriza a ponte
Linux nativa até o executor F5. `opencode serve` continua sendo a autoridade;
systemd supervisiona um binário identificado por hash. A HOME existente fica
no mesmo UID, com configuração, inventário e opt-ins preservados.

## Operação

```bash
systemctl --user status positronic-broker-native.service
systemctl --user start positronic-broker-native.service
systemctl --user restart positronic-broker-native.service
systemctl --user stop positronic-broker-native.service
journalctl --user -u positronic-broker-native.service --since today
loginctl show-user "$USER" -p Linger
```

O comando cotidiano `positronic` abre a TUI por `attach` a
`http://127.0.0.1:4096`. `positronic /caminho/do/projeto` conecta com esse
diretório. Fechar a TUI conserva o serviço. Outros comandos CLI continuam
disponíveis; `positronic-server-cli` é o adapter fixado usado pelas skills.
Não há comando `serve status`: status pertence ao supervisor.

Probe autenticado, sem senha no argv:

```bash
python3 "$(jq -r .release ~/.config/positronic/native.json)/positronic-serve-native.py" \
  ~/.config/positronic/native.json health
```

`native.json` e `server-password` são privados, modo 0600. A senha Basic auth
protege o servidor; o token `mcp/operator.token` autoriza gestão MCP e continua
separado. A TUI local lê esse token pelo fluxo existente. Nenhuma credencial
concede `LocalOperator` do Harness. Não publicar senha ou token em logs/URL.

Start verifica hash, UID/modos, Engine/contexto fixados e porta disponível.
O core adquire `runtime/serve.lock` pelo FileLock compartilhado, inclusive
quando outra instância tenta usar uma porta diferente. Registros MCP de donos
mortos são conciliados antes do listen; situação ambígua impede readiness.
O wrapper não semeia política/config nem habilita capabilities. Journal OKF
no host atual conserva o opt-in que já existia no launcher anterior.

`Restart=on-failure` cobre saída/crash do processo. O probe de start comprova
readiness autenticado. Um processo travado ainda vivo exige diagnóstico e
restart operacional; health não é watchdog. O prazo de stop é 60 segundos,
com encerramento do CLI e cleanup dirigido de cada execução. ExecStopPost
reconcilia ownership após saída, inclusive SIGKILL.

## Diagnóstico de cleanup

```bash
positronic-server-cli mcp server recover-runs
```

Os registros privados estão em `$POSITRONIC_HOME/mcp/executions/<UUID>/`.
Eles contêm Engine, CID e identidade Linux do dono, sem env/perfis. Donos
vivos e ambíguos são preservados. `cleanup-pending` exige conferir Engine e
ownership; não apagar o registro para esconder uma falha. Um create sem CID
confirmado deixa tombstone conservador, pois a requisição pode chegar tarde
ao daemon. Não há coleta por imagem/prefixo Percival nem `docker prune`.

## Build e instalação explícita

Executar os checks/catálogo antes de construir. A ferramenta usa Bun 1.3.14,
snapshot models.dev do repo e `--skip-install`; produz log, manifesto de
inputs, versão, binário, assets e SHA-256 fora do checkout:

```bash
python3 positronic/scripts/positronic-native-build.py \
  --bun /caminho/absoluto/bun-1.3.14 --output /tmp/positronic-native-candidate
```

Após smokes isolados, a instalação opt-in é explícita:

```bash
python3 positronic/scripts/positronic-native-install.py \
  --release /tmp/positronic-native-candidate/release \
  --home "$HOME/.positronic" --projects "$HOME" \
  --opencode-config /caminho/absoluto/config-efetiva.jsonc \
  --enable --linger
```

`--journal-okf` só preserva um opt-in previamente autorizado. A ferramenta
recusa HOME com dono vivo, registra backup privado dos domínios afetados e
usa backup SQLite com `integrity_check`, incluindo WAL pelo protocolo SQLite.
Caches/browser/downloads temporários não integram esse backup de rollout;
o backup integral/G2 tem aceite separado. O artefato fica em
`~/.local/share/positronic/native/<hash>/`; nenhum checkout mutável é executado.
A configuração efetiva continua no path explicitamente escolhido.

## Rollback e aceites pendentes

Parar/desabilitar a unit e conferir zero containers próprios. O diretório
privado de backup registrado no relatório contém launcher anterior, unit e
config anteriores quando existentes, cópias dos domínios afetados e
`deployment.json` com o estado anterior de linger. Restaurar esses arquivos
com o serviço parado, fazer daemon-reload e usar o artefato anterior quando
houver. Nunca copiar SQLite por cima de escritores ativos. Não há remoção
automática dos dados criados pelo runtime.

Linger só deve ser retirado se foi introduzido exclusivamente por esta
instalação e nenhum outro serviço agora depende dele. Reboot real é uma
janela coordenada, pois interrompe os demais produtos do host. Habilitação,
start e restart não substituem evidência pós-reboot nem o percurso humano
W.b/F3.0.1. Resultados estão no [relatório](reports/POSITRONIC_ISSUE_0015_2026-10-20.md).

## Compose canônico

[`core.compose.yml`](../compose/core.compose.yml) é a referência OCI F4.F3:
imagem local fixada/digest, `pull_policy: never`, bind somente loopback,
senha por secret, raiz read-only, UID 10001 e HOME nova provisionada.
Definir `POSITRONIC_IMAGE`, `POSITRONIC_OCI_HOME` e
`POSITRONIC_OCI_PASSWORD_FILE`; `POSITRONIC_HOST_PORT` default é 4096.
`docker compose ... stop agent` preserva os dados. Não usar `down -v`.

A fixture OCI usa outro endpoint/HOME. Nunca ativar OCI como segundo escritor
da HOME nativa. O core OCI não recebe Docker CLI/socket: MCP aguarda F5.
A retirada da ponte exige executor homologado, compatibilidade da HOME e
rollback ensaiado. Compose não encerra os gates F4/F5 por consequência.
