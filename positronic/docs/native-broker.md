# Broker nativo temporário — operação da issue 0015

> Documento histórico recuperado do commit `d63d22c515ca` em 2026-11-02.
> Os resultados abaixo conservam suas datas e não qualificam o código atual.
> Registro de execução concluída: [Stage-2](../../docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Build/instalação nativa: [instruções atuais](../../AGENTS.md#native-release-build-and-installation);
> build OCI: `python3 positronic/scripts/positronic-docker-build.py --output /tmp/<diretorio-unico>`
> no monorepo, sem submódulo; MCP: [contrato atual](../../packages/positronic-mcp-docker/README.md).


A [ADR 0046](decisions/0046-mcp-execution-ownership.md) registra a ponte
Linux nativa que foi a autoridade antes da migração local para Docker. Desde
2026-11-05, `positronic-docker.service` é a autoridade operacional desta
máquina e o `positronic-broker-native.service` está preservado, porém
desabilitado. Não inicie o broker nativo enquanto Docker estiver usando a
mesma HOME. O procedimento de retorno coordenado está no
[plano de migração](../../docs/plans/2026-11-04-native-to-docker-migration-plan.md).

Os comandos abaixo descrevem a instalação nativa preservada e só devem ser
usados depois do rollback controlado, quando a stack Docker tiver liberado o
estado.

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
`http://127.0.0.1:4096`, passando explicitamente `--dir` com o campo `home`
de `native.json`. Nesta instalação o default é `/home/bill/.positronic`,
independentemente do cwd do shell ou do serviço. `projects` define a base de
projetos, não o diretório do attach. `positronic /caminho/do/projeto` conecta
com esse diretório; caminhos relativos existentes são resolvidos no shell
chamador antes de mudar o cwd. A ação privada `attach` também aceita
`--dir=<diretório>`; opção vazia, repetida, negada ou diretório local inválido
falha no preflight. `positronic attach <url> --dir <destino>` usa o CLI upstream
e conserva suporte a diretórios remotos.

Fechar a TUI conserva o serviço e a instância compartilhada. Outros comandos CLI continuam
disponíveis; `positronic-server-cli` é o adapter fixado usado pelas skills.
Não há comando `serve status`: status pertence ao supervisor.

## Contextos temporários e attach de teste

Smokes usam HOME própria e diretório exclusivo. Depois de encerrar/aguardar
todos os clientes desse diretório, o driver solicita
`POST /instance/dispose?directory=<diretório-absoluto-codificado>` com Basic
auth em header, sem workspace ou header de diretório divergente. Aguarda
zero containers ativos/parados com labels de HOME/contexto e zero registros
de execução desse contexto. A resposta `true` sozinha não comprova cleanup.
Não consultar `/path` ou `/mcp` depois do descarte: a consulta recria a instância.

`tests/integration/mcp-local-image-smoke/lifecycle.ts` fornece
`disposeFixtureContext`, `contextInventory` e `assertContextClean`. O verificador
por contexto não executa recovery de outros contextos; registros inválidos ou
ilegíveis e Engine indisponível são falhas. O driver preserva manifesto e HOME
para diagnóstico, inclusive quando uma falha de teardown exige nova tentativa.
SIGKILL do próprio driver exige finalização externa usando esse manifesto.

```bash
# cwd: packages/positronic-mcp-docker; a release candidata deve existir
python3 ../../positronic/tests/native-attach-smoke.py \
  --release /tmp/positronic-native-candidate/release \
  --bun /caminho/absoluto/bun-1.3.14 --docker-context default
```

O smoke cria seis instalações sintéticas sem rede nem credenciais reais,
valida a TUI em PTY, observa o diretório HTTP e verifica isolamento de cleanup.
Reattach no mesmo contexto reutiliza o conjunto MCP. A remediação de um
contexto indevido no host usa o mesmo endpoint com alvo confirmado e sem
clientes que possam recriá-lo. Não usar restart como prova desse isolamento.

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

## Compose de referência e transição

[`core.compose.yml`](../compose/core.compose.yml) é a referência OCI F4.F3:
imagem local fixada/digest, `pull_policy: never`, bind somente loopback,
senha por secret, raiz read-only, UID 10001 e HOME nova provisionada.
Definir `POSITRONIC_IMAGE`, `POSITRONIC_OCI_HOME` e
`POSITRONIC_OCI_PASSWORD_FILE`; `POSITRONIC_HOST_PORT` default é 4096.
`docker compose ... stop agent` preserva os dados. Não usar `down -v`.

A fixture OCI usa outro endpoint/HOME. Nunca ativar OCI como segundo escritor
da HOME nativa. O core OCI não recebe Docker CLI/socket. O Compose de
referência descreve o contrato OCI; a implantação real acrescenta executor
host restrito por socket Unix/token, fora do agente, e reconciliação dos MCPs
habilitados. Essa qualificação local não conclui os gates gerais de
release/distribuição F5.0 nem App Store/Native MCP Manager F6.0. O runbook
operacional corrente está no README e no plano de migração.
